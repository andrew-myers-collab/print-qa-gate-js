"use strict";
// STL reader and the number text helpers.

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseStl, StlError } = require("../src/stl");
const fmt = require("../src/format");

const ascii = (lines) => Buffer.from(lines.join("\n"), "latin1");

test("ASCII STL reads vertex lines in groups of 3", () => {
  const tris = parseStl(ascii(["solid t", "vertex 0 0 0", "VERTEX 1 0 0", "vertex 0 1e0 0", "endsolid t"]));
  assert.deepEqual(tris, [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]]);
});

test("binary STL is detected by file size 84 + 50 * count", () => {
  const buf = Buffer.alloc(84 + 50);
  buf.writeUInt32LE(1, 80);
  [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((v, k) => buf.writeFloatLE(v, 96 + 4 * k));
  assert.deepEqual(parseStl(buf), [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]]);
});

test("a truncated binary file is read as ASCII and gives no triangle", () => {
  const buf = Buffer.alloc(100);
  buf.writeUInt32LE(5, 80);
  assert.deepEqual(parseStl(buf), []);
});

test("a bad vertex line, a bad number, and an odd vertex count raise StlError", () => {
  assert.throws(() => parseStl(ascii(["vertex 1 2"])), (e) => e instanceof StlError && e.message === "bad vertex line: vertex 1 2");
  assert.throws(() => parseStl(ascii(["vertex 1 2 x"])), /bad number in vertex line: vertex 1 2 x/);
  assert.throws(() => parseStl(ascii(["vertex 1 2 3", "vertex 1 2 3"])), /vertex count 2 is not a multiple of 3/);
});

test("fixed rounds like Python and breaks an exact tie to the even digit", () => {
  assert.equal(fmt.fixed(2.675, 2), "2.67"); // the double is below 2.675
  assert.equal(fmt.fixed(0.125, 2), "0.12");
  assert.equal(fmt.fixed(0.375, 2), "0.38");
  assert.equal(fmt.fixed(-0.001, 2), "-0.00");
  assert.equal(fmt.fixed(-0, 2), "-0.00");
  assert.equal(fmt.fixed(5, 1), "5.0");
});

test("round, roundHalfEven, g, and repr match the Python text", () => {
  assert.equal(fmt.round(2.675, 2), 2.67);
  assert.equal(fmt.round(0.125, 2), 0.12);
  assert.ok(Object.is(fmt.round(-0.00001, 4), -0));
  assert.deepEqual([0.5, 1.5, 2.5, -0.5, 2.4, 2.6].map(fmt.roundHalfEven), [0, 2, 2, 0, 2, 3]);
  assert.deepEqual([0, 1, 2.4, 160, 0.8, 1e-5, 1234567, 0.0001, -1].map(fmt.g),
    ["0", "1", "2.4", "160", "0.8", "1e-05", "1.23457e+06", "0.0001", "-1"]);
  assert.deepEqual([20, 0, 0.5, 1e-5, 1e16, -0, 123456.789].map(fmt.repr),
    ["20.0", "0.0", "0.5", "1e-05", "1e+16", "-0.0", "123456.789"]);
});

test("parseFloatText accepts plain numbers only", () => {
  assert.equal(fmt.parseFloatText(" 1.5e2 "), 150);
  assert.equal(fmt.parseFloatText(".5"), 0.5);
  assert.equal(fmt.parseFloatText("abc"), null);
  assert.equal(fmt.parseFloatText("1,5"), null);
  assert.equal(fmt.parseFloatText("inf"), null);
});
