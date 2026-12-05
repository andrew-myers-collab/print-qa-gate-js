"use strict";
// Mesh health: weld, edges, orientation, volume, shells, degenerate faces.

const { roundHalfEven } = require("./format");

const WELD = 1e-5; // weld grid in mm
const MIN_AREA = 1e-9; // mm2

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a) => Math.sqrt(dot(a, a));

// Merge corners on a 1e-5 mm grid. Return { verts, faces }.
function weld(tris) {
  const index = new Map();
  const verts = [];
  const faces = tris.map((tri) =>
    tri.map((v) => {
      const key = v.map((c) => roundHalfEven(c / WELD)).join(",");
      if (!index.has(key)) {
        index.set(key, verts.length);
        verts.push([...v]);
      }
      return index.get(key);
    }));
  return { verts, faces };
}

// Unit normal from the winding order, or null for a zero-area face.
function faceNormal(verts, face) {
  const [a, b, c] = face.map((i) => verts[i]);
  const n = cross(sub(b, a), sub(c, a));
  const size = length(n);
  return size > 0 ? n.map((x) => x / size) : null;
}

class UnionFind {
  constructor(n) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }

  find(i) {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }

  union(i, j) {
    this.parent[this.find(i)] = this.find(j);
  }
}

// Return the mesh facts that the checks need.
function analyze(tris) {
  const { verts, faces } = weld(tris);
  const edges = new Map(); // "lo,hi" -> { uses, forward, backward, faces }
  let degenerate = 0;
  faces.forEach((face, fi) => {
    const [a, b, c] = face.map((i) => verts[i]);
    const area = length(cross(sub(b, a), sub(c, a))) / 2;
    const real = new Set(face).size === 3;
    if (!real || area < MIN_AREA) degenerate++;
    if (!real) return; // a face with two equal corners has no real edges
    for (let i = 0; i < 3; i++) {
      const p = face[i];
      const q = face[(i + 1) % 3];
      const key = Math.min(p, q) + "," + Math.max(p, q);
      if (!edges.has(key)) edges.set(key, { uses: 0, forward: 0, backward: 0, faces: [] });
      const e = edges.get(key);
      e.uses++;
      if (p < q) e.forward++;
      else e.backward++;
      e.faces.push(fi);
    }
  });

  const all = [...edges.values()];
  const openEdges = all.filter((e) => e.uses === 1).length;
  const nonmanifold = all.filter((e) => e.uses >= 3).length;
  const conflicts = all.filter((e) => e.forward > 1 || e.backward > 1).length;

  const uf = new UnionFind(faces.length);
  for (const e of all) for (const other of e.faces.slice(1)) uf.union(e.faces[0], other);
  const roots = new Set();
  faces.forEach((f, fi) => {
    if (new Set(f).size === 3) roots.add(uf.find(fi));
  });

  let volume = 0;
  for (const face of faces) {
    const [a, b, c] = face.map((i) => verts[i]);
    volume += dot(a, cross(b, c));
  }
  volume /= 6;

  const lo = [0, 1, 2].map((k) => verts.reduce((m, v) => Math.min(m, v[k]), Infinity));
  const hi = [0, 1, 2].map((k) => verts.reduce((m, v) => Math.max(m, v[k]), -Infinity));
  return {
    verts, faces,
    openEdges, nonmanifoldEdges: nonmanifold, conflictEdges: conflicts, degenerate,
    volume, shells: roots.size,
    bbox: [...lo, ...hi],
    size: [0, 1, 2].map((k) => hi[k] - lo[k]),
  };
}

module.exports = { sub, cross, dot, length, weld, faceNormal, analyze };
