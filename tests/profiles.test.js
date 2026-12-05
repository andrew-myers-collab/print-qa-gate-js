"use strict";
// Profile rules PRO001 to PRO004.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const profiles = require("../src/profiles");

const good = {
  name: "x", description: "d", max_size: [10, 20, 5], min_size: [1, 1, 1],
  min_wall: 1, warn_wall: 2, max_shells: 1,
};
const code = (p) => {
  try {
    profiles.validate(p);
  } catch (err) {
    return err.code;
  }
  return null;
};

test("built-in profiles load in file order", () => {
  const profs = profiles.load();
  assert.deepEqual([...profs.keys()], ["utensil-grip", "key-turner", "braille-label", "wheelchair-clamp", "general"]);
  assert.deepEqual(profs.get("utensil-grip").max_size, [160, 60, 60]);
  assert.equal(profs.get("utensil-grip").wall_samples, 2000);
});

test("a good profile is accepted and its sizes are sorted large to small", () => {
  assert.equal(code(good), null);
  assert.deepEqual(profiles.validate(good).max_size, [20, 10, 5]);
});

test("PRO001 fires for each missing field", () => {
  for (const key of Object.keys(good)) {
    const p = { ...good };
    delete p[key];
    assert.equal(code(p), "PRO001", key);
  }
});

test("PRO002 fires on a wrong type or range", () => {
  assert.equal(code({ ...good, name: "" }), "PRO002");
  assert.equal(code({ ...good, description: 5 }), "PRO002");
  assert.equal(code({ ...good, max_size: [1, 2] }), "PRO002");
  assert.equal(code({ ...good, min_size: [1, 2, 0] }), "PRO002");
  assert.equal(code({ ...good, min_wall: 0 }), "PRO002");
  assert.equal(code({ ...good, warn_wall: "2" }), "PRO002");
  assert.equal(code({ ...good, max_shells: 0 }), "PRO002");
  assert.equal(code({ ...good, wall_samples: 0 }), "PRO002");
  assert.equal(code("text"), "PRO002");
});

test("PRO002 fires on a float written for an integer field", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pqg-"));
  const file = path.join(dir, "p.json");
  const write = (shells) => fs.writeFileSync(file, JSON.stringify([good]).replace('"max_shells":1', `"max_shells":${shells}`));
  write("2");
  assert.equal(profiles.load(file).get("x").max_shells, 2);
  write("2.0");
  assert.throws(() => profiles.load(file), (err) => err.code === "PRO002");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("PRO003 fires when a minimum size is above the maximum", () => {
  assert.equal(code({ ...good, min_size: [1, 1, 21] }), "PRO003");
  assert.equal(code({ ...good, min_size: [1, 1, 20] }), null);
});

test("PRO004 fires when warn_wall is below min_wall", () => {
  assert.equal(code({ ...good, warn_wall: 0.5 }), "PRO004");
  assert.equal(code({ ...good, warn_wall: 1 }), null);
});
