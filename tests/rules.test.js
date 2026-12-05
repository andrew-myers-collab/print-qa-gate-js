"use strict";
// One test per rule ID group: the rule fires on a bad mesh and stays quiet on a good one.

const test = require("node:test");
const assert = require("node:assert/strict");
const checks = require("../src/checks");
const samples = require("../src/samples");
const profiles = require("../src/profiles");

const profs = profiles.load();
const grip = profs.get("utensil-grip");
const general = profs.get("general");
const ids = (rec) => rec.findings.map((f) => f.id);
const check = (tris, profile = grip, bed) => checks.checkTriangles("t.stl", tris, profile, bed);
// Round to float32 first, as the reader does for a binary STL file.
const f32 = (tris) => tris.map((t) => t.map((p) => p.map(Math.fround)));
const tube = (...args) => f32(samples.tube(...args));
const gripOk = tube(30, 20, 100);

test("clean tube has no finding and PASS", () => {
  const rec = check(gripOk);
  assert.deepEqual(ids(rec), []);
  assert.equal(rec.result, "PASS");
  assert.equal(rec.shells, 1);
});

test("MESH001 fires on zero triangles", () => {
  const rec = check([]);
  assert.deepEqual(ids(rec), ["MESH001"]);
  assert.equal(rec.findings[0].data, "the file has 0 triangles");
  assert.equal(rec.bbox, null);
  assert.equal(rec.result, "FAIL");
});

test("MESH002 fires on a missing face and not on a closed tube", () => {
  const rec = check(gripOk.slice(0, -1));
  assert.deepEqual(ids(rec), ["MESH002"]);
  assert.equal(rec.findings[0].data, "3 open edge(s)");
  assert.equal(rec.min_wall_mm, null); // the wall check is skipped
  assert.ok(!ids(check(gripOk)).includes("MESH002"));
});

test("MESH003 and MESH004 fire on the fin cube", () => {
  const rec = check(samples.finCube(), general);
  assert.deepEqual(ids(rec), ["MESH003", "MESH004"]);
  assert.equal(rec.findings[0].data, "1 edge(s) shared by 3 or more faces");
  assert.equal(rec.findings[1].data, "1 edge(s) walked the same way by two faces");
});

test("MESH005 fires on a face with two equal corners", () => {
  const cube = samples.box(0, 0, 0, 20, 20, 20);
  const rec = check([...cube, [[5, 5, 5], [5, 5, 5], [6, 5, 5]]], general);
  assert.deepEqual(ids(rec), ["MESH005"]);
  assert.equal(rec.findings[0].data, "1 face(s) with no area");
  assert.equal(rec.result, "PASS WITH NOTES");
});

test("MESH006 fires on an inside-out tube and not on the normal one", () => {
  const rec = check(samples.flip(gripOk));
  assert.deepEqual(ids(rec), ["MESH006"]);
  assert.match(rec.findings[0].data, /^volume -\d+\.\d mm3 \(below zero\)$/);
  assert.ok(!ids(check(gripOk)).includes("MESH006"));
});

test("SIZE001 and SIZE003 fire on a tube that is too long", () => {
  const rec = check(tube(30, 20, 400));
  assert.deepEqual(ids(rec), ["SIZE001", "SIZE003"]);
  assert.equal(rec.findings[0].data, "part 400.00 x 30.00 x 30.00 mm, profile max 160.00 x 60.00 x 60.00 mm");
  assert.equal(rec.findings[1].data, "part 400.00 x 30.00 x 30.00 mm, bed 200.00 x 200.00 x 200.00 mm");
});

test("SIZE003 follows the bed option and compares sorted sizes", () => {
  assert.ok(!ids(check(gripOk, grip, [30, 30, 100])).includes("SIZE003"));
  assert.ok(ids(check(gripOk, grip, [30, 30, 99])).includes("SIZE003"));
});

test("SIZE002 fires on a small cube and not on the general profile", () => {
  const cube = samples.box(0, 0, 0, 20, 20, 20);
  const rec = check(cube);
  assert.deepEqual(ids(rec), ["SIZE002"]);
  assert.equal(rec.findings[0].data, "part 20.00 x 20.00 x 20.00 mm, profile min 40.00 x 15.00 x 15.00 mm");
  assert.deepEqual(ids(check(cube, general)), []);
});

test("UNIT001 fires on a part in inches", () => {
  const rec = check(samples.scale(gripOk, 1 / 25.4));
  assert.deepEqual(ids(rec), ["SIZE002", "UNIT001", "WALL001"]);
  assert.equal(rec.findings[1].data, "times 25.4 the part is 100.00 x 30.00 x 30.00 mm");
});

test("WALL001 fires on a thin wall with the face and the limit", () => {
  const rec = check(tube(30, 28.4, 100));
  assert.deepEqual(ids(rec), ["WALL001"]);
  assert.equal(rec.findings[0].data, "min wall 0.80 mm at face 40 (limit 2.00 mm)");
  assert.equal(rec.result, "FAIL");
});

test("WALL002 fires between the limits and gives PASS WITH NOTES", () => {
  const rec = check(tube(30, 25.6, 100));
  assert.deepEqual(ids(rec), ["WALL002"]);
  assert.equal(rec.findings[0].data, "min wall 2.20 mm at face 0 (note below 2.40 mm)");
  assert.equal(rec.result, "PASS WITH NOTES");
});

test("min wall is a number for a thin part and null for a thick part", () => {
  assert.equal(check(gripOk).min_wall_mm, null); // walls of 5 mm are beyond 2 * warn_wall
  assert.equal(check(tube(30, 28.4, 100)).min_wall_mm, 0.7983);
  assert.equal(check(samples.box(0, 0, 0, 20, 20, 20), general).min_wall_mm, null);
});

test("SHELL001 fires on two bars and not when the profile allows them", () => {
  const two = [...samples.box(0, 0, 0, 20, 20, 60), ...samples.box(30, 0, 0, 50, 20, 60)];
  const rec = check(two);
  assert.deepEqual(ids(rec), ["SHELL001"]);
  assert.equal(rec.findings[0].data, "2 separate piece(s), profile allows 1");
  assert.deepEqual(ids(check(two, profs.get("wheelchair-clamp"))).includes("SHELL001"), false);
});

test("the result is FAIL for an error, PASS WITH NOTES for a warning, else PASS", () => {
  const f = (severity) => ({ severity });
  assert.equal(checks.decide([f("warning"), f("error")]), "FAIL");
  assert.equal(checks.decide([f("warning")]), "PASS WITH NOTES");
  assert.equal(checks.decide([]), "PASS");
});

test("bbox, size, and volume are rounded like the original", () => {
  const rec = check(samples.box(0, 0, 0, 20, 20, 20), general);
  assert.deepEqual(rec.bbox, [0, 0, 0, 20, 20, 20]);
  assert.deepEqual(rec.size, [20, 20, 20]);
  assert.equal(rec.volume_mm3, 8000);
  assert.equal(rec.triangles, 12);
});

test("findings keep the order of the original", () => {
  const rec = check(samples.scale(gripOk, 1 / 25.4));
  assert.deepEqual(Object.keys(rec), ["file", "result", "triangles", "bbox", "size",
    "volume_mm3", "shells", "min_wall_mm", "findings"]);
  assert.deepEqual(Object.keys(rec.findings[0]), ["id", "severity", "title", "meaning", "action", "data"]);
});
