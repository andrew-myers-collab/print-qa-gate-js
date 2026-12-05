"use strict";
// Run every check on one file and decide the result.

const mesh = require("./mesh");
const stl = require("./stl");
const wall = require("./wall");
const { finding } = require("./messages");
const { fixed, round } = require("./format");

const INCH = 25.4;
const DEFAULT_BED = [200, 200, 200];

const fmt = (values) => values.map((v) => fixed(v, 2)).join(" x ");
const descending = (values) => [...values].sort((a, b) => b - a);

// FAIL if any error; PASS WITH NOTES if only warnings; else PASS.
function decide(findings) {
  if (findings.some((f) => f.severity === "error")) return "FAIL";
  if (findings.some((f) => f.severity === "warning")) return "PASS WITH NOTES";
  return "PASS";
}

function emptyRecord(path) {
  return {
    file: path, result: null, triangles: 0, bbox: null, size: null,
    volume_mm3: null, shells: null, min_wall_mm: null, findings: [],
  };
}

// Check a list of triangles. Return the record for the report.
function checkTriangles(path, tris, profile, bed = DEFAULT_BED) {
  const rec = emptyRecord(path);
  const out = rec.findings;
  rec.triangles = tris.length;
  if (tris.length === 0) {
    out.push(finding("MESH001", "the file has 0 triangles"));
    rec.result = decide(out);
    return rec;
  }

  const m = mesh.analyze(tris);
  rec.bbox = m.bbox.map((x) => round(x, 4));
  rec.size = m.size.map((x) => round(x, 4));
  rec.volume_mm3 = round(m.volume, 3);
  rec.shells = m.shells;

  if (m.openEdges) out.push(finding("MESH002", `${m.openEdges} open edge(s)`));
  if (m.nonmanifoldEdges) out.push(finding("MESH003", `${m.nonmanifoldEdges} edge(s) shared by 3 or more faces`));
  if (m.conflictEdges) out.push(finding("MESH004", `${m.conflictEdges} edge(s) walked the same way by two faces`));
  if (m.degenerate) out.push(finding("MESH005", `${m.degenerate} face(s) with no area`));
  const closed = !(m.openEdges || m.nonmanifoldEdges || m.conflictEdges);
  if (closed && m.volume < 0) out.push(finding("MESH006", `volume ${fixed(m.volume, 1)} mm3 (below zero)`));

  const size = descending(m.size);
  const { max_size: maxSize, min_size: minSize } = profile;
  const part = `part ${fmt(size)} mm`;
  if (size.some((s, k) => s > maxSize[k])) out.push(finding("SIZE001", `${part}, profile max ${fmt(maxSize)} mm`));
  if (size.some((s, k) => s < minSize[k])) out.push(finding("SIZE002", `${part}, profile min ${fmt(minSize)} mm`));
  const bedSorted = descending(bed);
  if (size.some((s, k) => s > bedSorted[k])) out.push(finding("SIZE003", `${part}, bed ${fmt(bedSorted)} mm`));
  const scaled = size.map((s) => s * INCH);
  if (scaled.every((s, k) => s <= maxSize[k]) && size[0] < minSize[0]) {
    out.push(finding("UNIT001", `times 25.4 the part is ${fmt(scaled)} mm`));
  }

  // The wall check has no meaning on an open or non-manifold mesh.
  if (!(m.openEdges || m.nonmanifoldEdges)) {
    const { thickness, face } = wall.minWall(m.verts, m.faces, profile.warn_wall, profile.wall_samples);
    rec.min_wall_mm = thickness === null ? null : round(thickness, 4);
    if (thickness !== null && thickness < profile.min_wall) {
      out.push(finding("WALL001", `min wall ${fixed(thickness, 2)} mm at face ${face} (limit ${fixed(profile.min_wall, 2)} mm)`));
    } else if (thickness !== null && thickness < profile.warn_wall) {
      out.push(finding("WALL002", `min wall ${fixed(thickness, 2)} mm at face ${face} (note below ${fixed(profile.warn_wall, 2)} mm)`));
    }
  }

  if (m.shells > profile.max_shells) {
    out.push(finding("SHELL001", `${m.shells} separate piece(s), profile allows ${profile.max_shells}`));
  }
  rec.result = decide(out);
  return rec;
}

// Read one STL file and check it. The file is never changed.
function checkFile(path, profile, bed = DEFAULT_BED) {
  let tris;
  try {
    tris = stl.readStl(path);
  } catch (err) {
    if (!(err instanceof stl.StlError)) throw err;
    const rec = emptyRecord(path);
    rec.findings.push(finding("MESH001", err.message));
    rec.result = decide(rec.findings);
    return rec;
  }
  return checkTriangles(path, tris, profile, bed);
}

module.exports = { INCH, DEFAULT_BED, decide, checkTriangles, checkFile };
