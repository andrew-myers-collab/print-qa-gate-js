"use strict";
// Load and validate device profiles (rules PRO001..PRO004).

const fs = require("node:fs");
const path = require("node:path");
const { g } = require("./format");

const BUILTIN = path.join(__dirname, "profiles.json");
const REQUIRED = ["name", "description", "max_size", "min_size", "min_wall", "warn_wall", "max_shells"];
const DEFAULT_SAMPLES = 2000;

// A profile file fails validation. `code` is the PRO rule ID.
class ProfileError extends Error {
  constructor(code, text) {
    super(`[${code}] ${text}`);
    this.code = code;
  }
}

// A JSON number written with a dot or exponent. The original treats it as a float, not an integer.
class FloatLiteral {
  constructor(value) {
    this.value = value;
  }
}

const isNumber = (x) => typeof x === "number" || x instanceof FloatLiteral;
const isInt = (x) => typeof x === "number" && Number.isInteger(x);
const num = (x) => (x instanceof FloatLiteral ? x.value : x);
const isPlainObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x) && !(x instanceof FloatLiteral);

// Parse JSON and keep the float-or-integer form of each number (needs Node 22).
function parseJson(text) {
  return JSON.parse(text, (key, value, context) =>
    typeof value === "number" && /[.eE]/.test(context.source) ? new FloatLiteral(value) : value);
}

function triple(p, key) {
  const val = p[key];
  if (!(Array.isArray(val) && val.length === 3 && val.every((x) => isNumber(x) && num(x) > 0))) {
    throw new ProfileError("PRO002", `${p.name}: ${key} must be a list of 3 positive numbers`);
  }
  return val.map(num).sort((a, b) => b - a);
}

// Return a clean copy of one profile object, or throw ProfileError.
function validate(p) {
  if (!isPlainObject(p)) throw new ProfileError("PRO002", "each profile must be a JSON object");
  for (const key of REQUIRED) {
    if (!(key in p)) throw new ProfileError("PRO001", `${"name" in p ? p.name : "?"}: missing field '${key}'`);
  }
  if (typeof p.name !== "string" || p.name === "") throw new ProfileError("PRO002", "name must be non-empty text");
  if (typeof p.description !== "string") throw new ProfileError("PRO002", `${p.name}: description must be text`);
  const maxSize = triple(p, "max_size");
  const minSize = triple(p, "min_size");
  if (!(isNumber(p.min_wall) && num(p.min_wall) > 0)) {
    throw new ProfileError("PRO002", `${p.name}: min_wall must be a number > 0`);
  }
  if (!(isNumber(p.warn_wall) && num(p.warn_wall) > 0)) {
    throw new ProfileError("PRO002", `${p.name}: warn_wall must be a number > 0`);
  }
  if (!(isInt(p.max_shells) && p.max_shells >= 1)) {
    throw new ProfileError("PRO002", `${p.name}: max_shells must be an integer >= 1`);
  }
  const samples = "wall_samples" in p ? p.wall_samples : DEFAULT_SAMPLES;
  if (!(isInt(samples) && samples >= 1)) {
    throw new ProfileError("PRO002", `${p.name}: wall_samples must be an integer >= 1`);
  }
  for (let axis = 0; axis < 3; axis++) {
    if (minSize[axis] > maxSize[axis]) {
      throw new ProfileError("PRO003",
        `${p.name}: min_size ${g(minSize[axis])} > max_size ${g(maxSize[axis])} on sorted axis ${axis + 1}`);
    }
  }
  const minWall = num(p.min_wall);
  const warnWall = num(p.warn_wall);
  if (warnWall < minWall) {
    throw new ProfileError("PRO004", `${p.name}: warn_wall ${g(warnWall)} < min_wall ${g(minWall)}`);
  }
  return {
    name: p.name, description: p.description,
    max_size: maxSize, min_size: minSize,
    min_wall: minWall, warn_wall: warnWall,
    max_shells: p.max_shells, wall_samples: samples,
  };
}

// Load a profile file. Return a Map of name to profile. Throw ProfileError, or the read or JSON error.
function load(file = null) {
  const data = parseJson(fs.readFileSync(file || BUILTIN, "utf8"));
  const items = isPlainObject(data) ? data.profiles : data;
  if (!Array.isArray(items)) throw new ProfileError("PRO002", "the file must hold a list of profiles");
  const out = new Map();
  for (const item of items) {
    const prof = validate(item);
    out.set(prof.name, prof);
  }
  return out;
}

module.exports = { ProfileError, validate, load };
