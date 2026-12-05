"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { main } = require("../src/cli");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "bin", "cli.js");

// Run main() in this process. Paths are relative to the project folder.
function run(argv) {
  const prev = process.cwd();
  process.chdir(ROOT);
  let stdout = "";
  let stderr = "";
  try {
    const code = main(argv, { stdout: (t) => { stdout += t; }, stderr: (t) => { stderr += t; } });
    return { code, stdout, stderr };
  } finally {
    process.chdir(prev);
  }
}

// Run bin/cli.js as a child process.
function spawnCli(argv, cwd = ROOT) {
  const p = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: "utf8" });
  return { code: p.status, stdout: p.stdout, stderr: p.stderr };
}

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "pqg-"));
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8").replace(/\r\n/g, "\n");
const slashes = (text) => text.replace(/\\/g, "/");

module.exports = { ROOT, run, spawnCli, tempDir, read, slashes };
