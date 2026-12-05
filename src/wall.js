"use strict";
// Minimum wall thickness by ray casting (Moller-Trumbore) with a uniform grid.

const { sub, cross, dot, faceNormal } = require("./mesh");

const OFFSET = 1e-4; // mm, the start point moves this far inside the surface
const EPS = 1e-12;

// Distance t > 0 to the hit, or null. Both sides of the triangle count.
function rayTriangle(orig, d, a, b, c) {
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < EPS) return null; // the ray is parallel to the triangle
  const inv = 1 / det;
  const s = sub(orig, a);
  const u = dot(s, p) * inv;
  if (u < 0 || u > 1) return null;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < 0 || u + v > 1) return null;
  const t = dot(e2, q) * inv;
  return t > EPS ? t : null;
}

// Cell range of a box, for the three axes.
function cellRange(points, cell) {
  const lo = [0, 1, 2].map((k) => Math.floor(Math.min(...points.map((p) => p[k])) / cell));
  const hi = [0, 1, 2].map((k) => Math.floor(Math.max(...points.map((p) => p[k])) / cell));
  return { lo, hi };
}

function* cellKeys({ lo, hi }) {
  for (let x = lo[0]; x <= hi[0]; x++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let z = lo[2]; z <= hi[2]; z++) yield `${x},${y},${z}`;
}

// Uniform grid of cell size `cell`. Each triangle goes in every cell its box touches.
class Grid {
  constructor(verts, faces, cell) {
    this.cell = cell;
    this.cells = new Map();
    faces.forEach((face, fi) => {
      for (const key of cellKeys(cellRange(face.map((i) => verts[i]), cell))) {
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(fi);
      }
    });
  }

  // Triangle indexes in the cells that the segment p-q can touch.
  candidates(p, q) {
    const found = new Set();
    for (const key of cellKeys(cellRange([p, q], this.cell)))
      for (const fi of this.cells.get(key) ?? []) found.add(fi);
    return found;
  }
}

// Smallest hit distance within `limit` over the candidate faces, or null.
function nearestHit(orig, d, verts, faces, candidates, limit) {
  let best = null;
  for (const fi of candidates) {
    const [a, b, c] = faces[fi].map((i) => verts[i]);
    const t = rayTriangle(orig, d, a, b, c);
    if (t !== null && t <= limit && (best === null || t < best)) best = t;
  }
  return best;
}

// Start point and direction for the ray of one face, or null for a zero-area face.
function sampleRay(verts, face) {
  const n = faceNormal(verts, face);
  if (n === null) return null;
  const [a, b, c] = face.map((i) => verts[i]);
  const centroid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
  const d = n.map((x) => -x);
  return { orig: centroid.map((x, k) => x + OFFSET * d[k]), d };
}

// Thinnest wall found as { thickness, face }, or { thickness: null, face: null }.
// A ray with no hit within L = 2 * warnWall counts as thick enough.
function minWall(verts, faces, warnWall, samples) {
  const limit = 2 * warnWall;
  const grid = new Grid(verts, faces, limit);
  const stride = Math.max(1, Math.ceil(faces.length / samples));
  let best = null;
  let bestFace = null;
  for (let fi = 0; fi < faces.length; fi += stride) {
    const ray = sampleRay(verts, faces[fi]);
    if (ray === null) continue;
    const end = ray.orig.map((x, k) => x + limit * ray.d[k]);
    const t = nearestHit(ray.orig, ray.d, verts, faces, grid.candidates(ray.orig, end), limit);
    if (t === null) continue;
    const thick = t + OFFSET; // distance from the surface, not from the start point
    if (best === null || thick < best) {
      best = thick;
      bestFace = fi;
    }
  }
  return { thickness: best, face: bestFace };
}

module.exports = { rayTriangle, Grid, nearestHit, sampleRay, minWall };
