"use strict";
// Synthetic sample meshes (all sizes in mm).

const fs = require("node:fs");
const path = require("node:path");
const stl = require("./stl");

const SEGMENTS = 48;

// Hollow tube along Z with flat annular ends. Faces wind outward.
function tube(outerD, innerD, length, segments = SEGMENTS) {
  const ro = outerD / 2;
  const ri = innerD / 2;
  const ring = (r, z) => Array.from({ length: segments }, (_, i) =>
    [r * Math.cos(2 * Math.PI * i / segments), r * Math.sin(2 * Math.PI * i / segments), z]);
  const o0 = ring(ro, 0);
  const o1 = ring(ro, length);
  const i0 = ring(ri, 0);
  const i1 = ring(ri, length);
  const tris = [];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tris.push([o0[i], o0[j], o1[j]], [o0[i], o1[j], o1[i]]); // outer side
    tris.push([i0[i], i1[j], i0[j]], [i0[i], i1[i], i1[j]]); // inner side
    tris.push([o0[i], i0[i], i0[j]], [o0[i], i0[j], o0[j]]); // bottom end
    tris.push([o1[i], i1[j], i1[i]], [o1[i], o1[j], i1[j]]); // top end
  }
  return tris;
}

// Closed box with outward faces (12 triangles).
function box(x0, y0, z0, x1, y1, z1) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return quads.flatMap(([a, b, c, d]) => [[v[a], v[b], v[c]], [v[a], v[c], v[d]]]);
}

const flip = (tris) => tris.map(([a, b, c]) => [a, c, b]);
const scale = (tris, k) => tris.map((t) => t.map((p) => p.map((c) => c * k)));

// 20 mm cube with a two-sided fin on its top front edge. That edge has 4 faces.
function finCube() {
  const a = [0, 0, 20];
  const b = [20, 0, 20];
  const c = [10, 10, 30];
  return [...box(0, 0, 0, 20, 20, 20), [a, b, c], [a, c, b]];
}

// The sample files as { name, tris, binary }, in name order.
function sampleMeshes() {
  const gripOk = tube(30, 20, 100);
  return [
    { name: "grip_ok.stl", tris: gripOk, binary: true },
    { name: "grip_thin.stl", tris: tube(30, 28.4, 100), binary: true },
    { name: "grip_notes.stl", tris: tube(30, 25.6, 100), binary: true },
    { name: "grip_open.stl", tris: gripOk.slice(0, -1), binary: true },
    { name: "grip_inches.stl", tris: scale(gripOk, 1 / 25.4), binary: true },
    { name: "grip_huge.stl", tris: tube(30, 20, 400), binary: true },
    { name: "grip_flipped.stl", tris: flip(gripOk), binary: true },
    { name: "fin.stl", tris: finCube(), binary: true },
    { name: "two_parts.stl", tris: [...box(0, 0, 0, 20, 20, 60), ...box(30, 0, 0, 50, 20, 60)], binary: true },
    { name: "ascii_cube.stl", tris: box(0, 0, 0, 20, 20, 20), binary: false },
  ].sort((a, b) => (a.name < b.name ? -1 : 1));
}

// Write every sample into `folder`. Return the paths in name order.
function generate(folder) {
  fs.mkdirSync(folder, { recursive: true });
  return sampleMeshes().map(({ name, tris, binary }) => {
    const file = path.join(folder, name);
    if (binary) stl.writeBinary(file, tris);
    else stl.writeAscii(file, tris, "ascii_cube");
    return file;
  });
}

module.exports = { tube, box, flip, scale, finCube, sampleMeshes, generate };
