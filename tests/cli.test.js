"use strict";
// Exit codes, options, input errors, and files.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { run, spawnCli, tempDir, read } = require("./helpers");

const OK = "samples/grip_ok.stl";

test("exit 0 when every file is PASS or PASS WITH NOTES", () => {
  assert.equal(run(["check", OK, "samples/grip_notes.stl", "--profile", "utensil-grip"]).code, 0);
});

test("exit 1 when one file fails", () => {
  assert.equal(run(["check", "samples", "--profile", "utensil-grip"]).code, 1);
});

test("exit 2 for an unknown profile", () => {
  const r = run(["check", OK, "--profile", "no-such"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /^error: unknown profile 'no-such' \(known: braille-label, general, key-turner/);
});

test("exit 2 for a bad bed value", () => {
  for (const bed of ["big", "1x2", "0x1x1", "-1x2x3", "1x2x3x4", ""]) {
    assert.equal(run(["check", OK, "--profile", "general", "--bed", bed]).code, 2, bed);
  }
});

test("exit 2 when a file is missing", () => {
  const r = run(["check", "samples/missing.stl", "--profile", "general"]);
  assert.equal(r.code, 2);
  assert.equal(r.stderr, "error: no such file or folder: samples/missing.stl\n");
});

test("exit 2 for a missing option, wrong option, wrong command, and no command", () => {
  assert.equal(run(["check", OK]).code, 2);
  assert.equal(run(["check", "--profile", "general"]).code, 2);
  assert.equal(run(["check", OK, "--profile", "general", "--nope"]).code, 2);
  assert.equal(run(["check", OK, "--profile"]).code, 2);
  assert.equal(run(["check", OK, "--profile", "general", "--format", "xml"]).code, 2);
  assert.equal(run(["profiles", "extra"]).code, 2);
  assert.equal(run(["generate"]).code, 2);
  assert.equal(run(["bogus"]).code, 2);
  assert.equal(run([]).code, 2);
});

test("exit 2 for an HTML request (not part of this port)", () => {
  const r = run(["check", OK, "--profile", "general", "--format", "html"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /html/);
});

test("exit 2 for a profile file that is missing or is not JSON", () => {
  const dir = tempDir();
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, "{not json");
  assert.equal(run(["profiles", "--profiles", path.join(dir, "none.json")]).code, 2);
  const r = run(["check", OK, "--profile", "x", "--profiles", bad]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /^error: cannot read profile file: /);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a profile error stops the run with exit 2 and the rule ID", () => {
  const r = run(["check", OK, "--profile", "x", "--profiles", "golden/inputs/profiles_bad_pro001.json"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /PRO001/);
});

test("an empty file gives MESH001 and exit 1", () => {
  const r = run(["check", "golden/inputs/empty.stl", "--profile", "general", "--format", "json"]);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).files[0].findings[0].id, "MESH001");
});

test("a folder with no STL file gives exit 2", () => {
  const dir = tempDir();
  const r = run(["check", dir, "--profile", "general"]);
  assert.equal(r.code, 2);
  assert.equal(r.stderr, "error: no STL files found\n");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("options also work as --name=value and -ofile", () => {
  const dir = tempDir();
  const out = path.join(dir, "r.json");
  const r = run(["check", OK, "--profile=general", "--format=json", `-o${out}`]);
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).summary.pass, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("folder input is sorted by name and not recursive", () => {
  const dir = tempDir();
  fs.mkdirSync(path.join(dir, "sub"));
  fs.copyFileSync(path.join("samples", "grip_ok.stl"), path.join(dir, "b.STL"));
  fs.copyFileSync(path.join("samples", "grip_ok.stl"), path.join(dir, "a.stl"));
  fs.copyFileSync(path.join("samples", "grip_ok.stl"), path.join(dir, "sub", "c.stl"));
  fs.writeFileSync(path.join(dir, "note.txt"), "x");
  const r = run(["check", dir, "--profile", "utensil-grip", "--format", "json"]);
  const files = JSON.parse(r.stdout).files.map((f) => path.basename(f.file));
  assert.deepEqual(files, ["a.stl", "b.STL"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("-o writes the report file and prints the path and the summary", () => {
  const dir = tempDir();
  const out = path.join(dir, "deep", "r.json");
  const r = run(["check", "samples", "--profile", "utensil-grip", "--format", "json", "-o", out]);
  assert.equal(r.code, 1);
  assert.equal(r.stdout, `wrote ${out}\n10 file(s): 1 PASS, 2 PASS WITH NOTES, 7 FAIL\n`);
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.deepEqual(data.summary, { pass: 1, notes: 2, fail: 7 });
  assert.equal(data.files.length, 10);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the JSON report has the same top-level keys and key order as the original", () => {
  const r = run(["check", "samples/grip_thin.stl", "--profile", "general", "--format", "json"]);
  const data = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(data), ["files", "summary"]);
  assert.deepEqual(Object.keys(data.summary), ["pass", "notes", "fail"]);
  assert.match(r.stdout, /"min_wall_mm": 0.7983,/);
});

test("the input file is not changed", () => {
  const before = fs.readFileSync("samples/grip_open.stl");
  run(["check", "samples/grip_open.stl", "--profile", "utensil-grip"]);
  assert.deepEqual(fs.readFileSync("samples/grip_open.stl"), before);
});

test("the help text exits 0", () => {
  assert.equal(run(["--help"]).code, 0);
});

test("demo exits 0, writes 10 samples, and prints the summary", () => {
  const work = tempDir();
  const r = spawnCli(["demo"], work);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trimEnd().split("\n").pop(), "10 file(s): 1 PASS, 2 PASS WITH NOTES, 7 FAIL");
  assert.equal(fs.readdirSync(path.join(work, "demo-out")).length, 10);
  fs.rmSync(work, { recursive: true, force: true });
});

test("generate writes the samples with the same triangles as samples/", () => {
  const dir = tempDir();
  const r = run(["generate", dir]);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trimEnd().split("\n").length, 10);
  const { readStl } = require("../src/stl");
  for (const name of fs.readdirSync("samples")) {
    assert.deepEqual(readStl(path.join(dir, name)), readStl(path.join("samples", name)), name);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the profiles table matches the original text", () => {
  assert.equal(run(["profiles"]).stdout, read("golden", "profiles_builtin", "stdout.txt"));
});
