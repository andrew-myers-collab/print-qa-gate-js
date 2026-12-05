"use strict";
// Text and JSON reports.

const { repr } = require("./format");

function summarize(records) {
  const count = (result) => records.filter((r) => r.result === result).length;
  return { pass: count("PASS"), notes: count("PASS WITH NOTES"), fail: count("FAIL") };
}

function summaryLine(records) {
  const s = summarize(records);
  return `${records.length} file(s): ${s.pass} PASS, ${s.notes} PASS WITH NOTES, ${s.fail} FAIL`;
}

function toText(records) {
  const lines = [];
  for (const r of records) {
    lines.push(`${r.file}: ${r.result}`);
    for (const f of r.findings) {
      lines.push(`  [${f.id} ${f.severity}] ${f.title}`);
      lines.push("  What it means: " + f.meaning);
      lines.push("  What to do: " + f.action);
      lines.push("  Data: " + f.data);
    }
    lines.push("");
  }
  lines.push(summaryLine(records));
  return lines.join("\n") + "\n";
}

// These fields are floats in the report. JSON.stringify would drop the ".0" of a whole number.
const FLOAT_KEYS = new Set(["bbox", "size", "volume_mm3", "min_wall_mm"]);

const quote = (s) => JSON.stringify(s).replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

// JSON text with 2-space indent, the same layout as the original.
function dump(value, level = 0, isFloat = false) {
  if (value === null) return "null";
  if (typeof value === "string") return quote(value);
  if (typeof value === "number") return isFloat ? repr(value) : String(value);
  const pad = "  ".repeat(level + 1);
  const end = "  ".repeat(level);
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return "[\n" + value.map((v) => pad + dump(v, level + 1, isFloat)).join(",\n") + "\n" + end + "]";
  }
  const keys = Object.keys(value);
  if (keys.length === 0) return "{}";
  const items = keys.map((k) => `${pad}${quote(k)}: ${dump(value[k], level + 1, FLOAT_KEYS.has(k))}`);
  return "{\n" + items.join(",\n") + "\n" + end + "}";
}

function toJson(records) {
  return dump({ files: records, summary: summarize(records) }) + "\n";
}

module.exports = { summarize, summaryLine, toText, toJson };
