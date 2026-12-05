"use strict";
// Each golden case holds the arguments, the exit code, and the output of the original tool.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawnCli, tempDir, read, slashes } = require("./helpers");

const cases = JSON.parse(read("golden", "cases.json"));

// Turn -0 into 0 so that two parsed reports compare by number value.
const unsign = (key, value) => (value === 0 ? 0 : value);

for (const c of cases) {
  test(`golden ${c.name}`, () => {
    const work = c.cwd === "temp" ? tempDir() : undefined;
    const got = spawnCli(c.args, work);
    if (work) fs.rmSync(work, { recursive: true, force: true });
    assert.equal(got.code, c.exit);
    const stdout = slashes(got.stdout.replace(/\r\n/g, "\n"));
    const stderr = slashes(got.stderr.replace(/\r\n/g, "\n"));
    assert.equal(stdout, c.stdout ? read("golden", c.stdout) : "");
    assert.equal(stderr, c.stderr ? read("golden", c.stderr) : "");
    if (c.stdout && c.stdout.endsWith(".json")) {
      const want = JSON.parse(read("golden", c.stdout), unsign);
      assert.deepEqual(JSON.parse(stdout, unsign), want);
    }
  });
}

test("golden cases: at least 3, with a clean, a defect, and an edge case", () => {
  assert.ok(cases.length >= 3);
  const names = cases.map((c) => c.name).join(" ");
  assert.match(names, /clean/);
  assert.match(names, /defects/);
  assert.match(names, /edge/);
});
