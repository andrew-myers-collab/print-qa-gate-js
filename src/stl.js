"use strict";
// Read and write STL files (binary and ASCII).

const fs = require("node:fs");
const { parseFloatText, g, repr } = require("./format");

class StlError extends Error {}

const HEADER = "printgate synthetic sample";

function parseBinary(buf, count) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const tris = [];
  for (let i = 0; i < count; i++) {
    const at = 84 + 50 * i + 12; // skip the stored normal
    const f = (k) => view.getFloat32(at + 4 * k, true);
    tris.push([[f(0), f(1), f(2)], [f(3), f(4), f(5)], [f(6), f(7), f(8)]]);
  }
  return tris;
}

// Text with every non-ASCII byte replaced, as a lenient ASCII decode.
function decodeAscii(buf) {
  return buf.toString("latin1").replace(/[\u0080-ÿ]/g, "�");
}

const SPACE = /[ \t\n\r\x0b\x0c\x1c-\x1f]+/;
const strip = (s) => s.replace(/^[ \t\n\r\x0b\x0c\x1c-\x1f]+|[ \t\n\r\x0b\x0c\x1c-\x1f]+$/g, "");

function parseAscii(buf) {
  const verts = [];
  for (const line of decodeAscii(buf).split(/\r\n|[\n\r\x0b\x0c\x1c-\x1e]/)) {
    const parts = strip(line).split(SPACE);
    if (parts[0].toLowerCase() !== "vertex") continue;
    const shown = strip(line).slice(0, 60);
    if (parts.length !== 4) throw new StlError("bad vertex line: " + shown);
    const nums = parts.slice(1).map(parseFloatText);
    if (nums.includes(null)) throw new StlError("bad number in vertex line: " + shown);
    verts.push(nums);
  }
  if (verts.length % 3) throw new StlError(`vertex count ${verts.length} is not a multiple of 3`);
  const tris = [];
  for (let i = 0; i < verts.length; i += 3) tris.push(verts.slice(i, i + 3));
  return tris;
}

// Binary STL when the size equals 84 + 50 * count; anything else is ASCII.
function parseStl(buf) {
  if (buf.length >= 84) {
    const count = buf.readUInt32LE(80);
    if (buf.length === 84 + 50 * count) return parseBinary(buf, count);
  }
  return parseAscii(buf);
}

function readStl(path) {
  let buf;
  try {
    buf = fs.readFileSync(path);
  } catch (err) {
    throw new StlError(err.message);
  }
  return parseStl(buf);
}

function unitNormal([a, b, c]) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const size = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
  return size ? n.map((x) => x / size) : [0, 0, 0];
}

function writeBinary(path, tris) {
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.fill(0x20, 0, 80);
  buf.write(HEADER, 0, "latin1");
  buf.writeUInt32LE(tris.length, 80);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.length);
  tris.forEach((tri, i) => {
    const values = [...unitNormal(tri), ...tri[0], ...tri[1], ...tri[2]];
    values.forEach((x, k) => view.setFloat32(84 + 50 * i + 4 * k, x, true));
  });
  fs.writeFileSync(path, buf);
}

function writeAscii(path, tris, name = "sample") {
  const lines = ["solid " + name];
  for (const tri of tris) {
    lines.push("  facet normal " + unitNormal(tri).map(g).join(" "));
    lines.push("    outer loop");
    for (const v of tri) lines.push("      vertex " + v.map(repr).join(" "));
    lines.push("    endloop", "  endfacet");
  }
  lines.push("endsolid " + name);
  fs.writeFileSync(path, lines.join("\n") + "\n", "ascii");
}

module.exports = { StlError, parseStl, readStl, writeBinary, writeAscii };
