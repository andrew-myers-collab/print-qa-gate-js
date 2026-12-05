"use strict";
// Command line: check, profiles, generate, demo.

const fs = require("node:fs");
const path = require("node:path");
const checks = require("./checks");
const profiles = require("./profiles");
const report = require("./report");
const samples = require("./samples");
const { g, parseFloatText } = require("./format");

const EXIT_OK = 0;
const EXIT_FAIL = 1;
const EXIT_USAGE = 2;
const DEMO_DIR = "demo-out";
const DEMO_PROFILE = "utensil-grip";

class UsageError extends Error {}

const USAGE = `usage: printgate <command> [options]

commands:
  check PATH [PATH ...] --profile NAME [--profiles FILE] [--bed XxYxZ]
        [--format text|json] [-o FILE]   check STL files or folders
  profiles [--profiles FILE]             list profiles and their limits
  generate DIR                           write the synthetic samples
  demo                                   write samples to demo-out/ and check them
`;

function parseBed(text) {
  const vals = text.toLowerCase().split("x").map(parseFloatText);
  if (vals.length !== 3 || vals.some((v) => v === null || v <= 0)) {
    throw new UsageError("--bed must look like 200x200x200 (three positive numbers in mm)");
  }
  return vals;
}

// Expand folders to their *.stl files (not recursive, sorted by name).
function collect(paths) {
  const files = [];
  for (const p of paths) {
    const stat = fs.statSync(p, { throwIfNoEntry: false });
    if (stat?.isDirectory()) {
      const names = fs.readdirSync(p)
        .filter((n) => n.toLowerCase().endsWith(".stl") && fs.statSync(path.join(p, n)).isFile())
        .sort();
      files.push(...names.map((n) => path.join(p, n)));
    } else if (stat?.isFile()) {
      files.push(p);
    } else {
      throw new UsageError(`no such file or folder: ${p}`);
    }
  }
  if (files.length === 0) throw new UsageError("no STL files found");
  return files;
}

function loadProfiles(file) {
  try {
    return profiles.load(file);
  } catch (err) {
    if (err instanceof profiles.ProfileError) throw err;
    if (err instanceof SyntaxError || err.code) throw new UsageError(`cannot read profile file: ${err.message}`);
    throw err;
  }
}

function runCheck(io, opts) {
  const profs = loadProfiles(opts.profileFile);
  if (!profs.has(opts.profile)) {
    throw new UsageError(`unknown profile '${opts.profile}' (known: ${[...profs.keys()].sort().join(", ")})`);
  }
  const records = collect(opts.paths).map((f) => checks.checkFile(f, profs.get(opts.profile), opts.bed));
  const text = opts.format === "json" ? report.toJson(records) : report.toText(records);
  if (opts.out) {
    const folder = path.dirname(opts.out);
    if (folder !== ".") fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(opts.out, text, "utf8");
    io.stdout(`wrote ${opts.out}\n${report.summaryLine(records)}\n`);
  } else {
    io.stdout(text);
  }
  return records;
}

function profilesTable(file) {
  const rows = [["name", "max_size", "min_size", "min_wall", "warn_wall", "max_shells"]];
  for (const p of loadProfiles(file).values()) {
    rows.push([p.name, p.max_size.map(g).join(", "), p.min_size.map(g).join(", "),
      g(p.min_wall), g(p.warn_wall), String(p.max_shells)]);
  }
  const widths = rows[0].map((_, k) => Math.max(...rows.map((r) => r[k].length)));
  return rows.map((r) => r.map((c, k) => c.padEnd(widths[k])).join("  ").trimEnd()).join("\n") + "\n";
}

// Split argv into a command, positionals, and options. Throw UsageError on bad input.
function parseArgs(argv) {
  const OPTIONS = {
    check: { "--profile": "profile", "--profiles": "profileFile", "--bed": "bed", "--format": "format", "-o": "out" },
    profiles: { "--profiles": "profileFile" },
    generate: {},
    demo: {},
  };
  const [cmd, ...rest] = argv;
  if (cmd === undefined) throw new UsageError("the following arguments are required: cmd");
  if (!(cmd in OPTIONS)) throw new UsageError(`invalid choice: '${cmd}' (choose from check, profiles, generate, demo)`);
  const known = OPTIONS[cmd];
  const opts = { cmd, paths: [], bed: "200x200x200", format: "text" };
  for (let i = 0; i < rest.length; i++) {
    let tok = rest[i];
    let inline = null;
    if (tok.startsWith("--") && tok.includes("=")) {
      inline = tok.slice(tok.indexOf("=") + 1);
      tok = tok.slice(0, tok.indexOf("="));
    } else if (/^-o./.test(tok) && "-o" in known) {
      inline = tok.slice(2);
      tok = "-o";
    }
    if (tok in known) {
      const next = rest[i + 1];
      if (inline === null) {
        if (next === undefined || (next.startsWith("-") && next.length > 1 && !/^-\d*\.?\d+$/.test(next))) {
          throw new UsageError(`argument ${tok}: expected one argument`);
        }
        inline = next;
        i++;
      }
      opts[known[tok]] = inline;
    } else if (tok.startsWith("-") && tok.length > 1) {
      throw new UsageError(`unrecognized arguments: ${tok}`);
    } else {
      opts.paths.push(tok);
    }
  }
  if (cmd === "check") {
    if (opts.paths.length === 0) throw new UsageError("the following arguments are required: PATH");
    if (opts.profile === undefined) throw new UsageError("the following arguments are required: --profile");
    if (opts.format === "html") throw new UsageError("--format html is not part of this port (use text or json)");
    if (!["text", "json"].includes(opts.format)) {
      throw new UsageError(`argument --format: invalid choice: '${opts.format}' (choose from text, json)`);
    }
  } else if (cmd === "generate") {
    if (opts.paths.length !== 1) throw new UsageError("generate needs exactly one folder");
  } else if (opts.paths.length > 0) {
    throw new UsageError(`unrecognized arguments: ${opts.paths.join(" ")}`);
  }
  return opts;
}

// Run the tool. Return the exit code. `io` holds stdout and stderr writers.
function main(argv, io = { stdout: (t) => process.stdout.write(t), stderr: (t) => process.stderr.write(t) }) {
  if (argv.includes("-h") || argv.includes("--help")) {
    io.stdout(USAGE);
    return EXIT_OK;
  }
  try {
    const opts = parseArgs(argv);
    if (opts.cmd === "check") {
      const bed = parseBed(opts.bed);
      const records = runCheck(io, { ...opts, bed });
      return records.some((r) => r.result === "FAIL") ? EXIT_FAIL : EXIT_OK;
    }
    if (opts.cmd === "profiles") {
      io.stdout(profilesTable(opts.profileFile));
      return EXIT_OK;
    }
    if (opts.cmd === "generate") {
      for (const file of samples.generate(opts.paths[0])) io.stdout(`wrote ${file}\n`);
      return EXIT_OK;
    }
    // demo: the samples fail on purpose, so the demo itself exits 0.
    samples.generate(DEMO_DIR);
    runCheck(io, { paths: [DEMO_DIR], profile: DEMO_PROFILE, bed: checks.DEFAULT_BED, format: "text" });
    return EXIT_OK;
  } catch (err) {
    if (err instanceof UsageError || err instanceof profiles.ProfileError) {
      io.stderr(`error: ${err.message}\n`);
      return EXIT_USAGE;
    }
    throw err;
  }
}

module.exports = { main, parseBed, collect, parseArgs, profilesTable, EXIT_OK, EXIT_FAIL, EXIT_USAGE };
