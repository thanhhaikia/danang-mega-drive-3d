import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

/** Resolves once the WASM simplifier can be called. */
export const simplifierReady = MeshoptSimplifier.supported ? MeshoptSimplifier.ready.catch(() => {}) : Promise.resolve();

let usable = false;
simplifierReady.then(() => (usable = MeshoptSimplifier.supported));

export function triangleCount(geo) {
  return (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
}

/**
 * Returns a geometry with at most about `targetTris` triangles that shares the vertex buffers of
 * `geo` (only the index is new, so skinning and UVs keep working). `maxError` is relative to the
 * mesh size. `sloppy` additionally welds vertices on a grid when edge collapses cannot reach
 * the target (distant LODs only).
 * Returns `geo` itself when it is already small enough or cannot be simplified.
 */
export function simplifyGeometry(geo, targetTris, maxError = 0.02, sloppy = false, weld = false) {
  const pos = geo.attributes.position;
  if (!usable || !geo.index || triangleCount(geo) <= targetTris) return geo;
  if (pos.isInterleavedBufferAttribute || !(pos.array instanceof Float32Array)) return geo;
  const src = geo.index.array instanceof Uint32Array ? geo.index.array : new Uint32Array(geo.index.array);
  const target = Math.max(3, Math.floor(targetTris) * 3);
  let index;
  if (weld) {
    const w = weldIndex(src, pos);
    if (w.index.length <= target) index = w.index;
    else [index] = MeshoptSimplifier.simplify(w.index, w.positions, 3, target, maxError);
    for (let i = 0; i < index.length; i++) index[i] = w.orig[index[i]];
  } else [index] = MeshoptSimplifier.simplify(src, pos.array, pos.itemSize, target, maxError);
  // Models made of thousands of loose parts cannot be collapsed edge by edge: weld them on a grid
  if (sloppy && index.length > target * 1.4) index = clusterIndex(index, pos, target);
  if (index.length >= geo.index.count) return geo;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) out.setAttribute(name, geo.attributes[name]);
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.boundingBox = geo.boundingBox;
  out.boundingSphere = geo.boundingSphere;
  return out;
}

/**
 * Welds vertices that share a position: returns the index over a compact position buffer, plus
 * `orig`, the source vertex each compact one stands for. Models exported with three private
 * vertices per triangle have no shared edges to collapse until this is done, and the simplifier
 * also refuses to move a vertex that has unused twins left in the buffer. The price is that a
 * welded corner takes the normal and UV of the first vertex found there.
 */
function weldIndex(index, pos) {
  const first = new Map();
  const a = pos.array;
  const n = pos.itemSize;
  const positions = [];
  const orig = [];
  const out = new Uint32Array(index.length);
  const tri = [0, 0, 0];
  let k = 0;
  for (let i = 0; i < index.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const v = index[i + e];
      const key = `${Math.round(a[v * n] * 1e4)},${Math.round(a[v * n + 1] * 1e4)},${Math.round(a[v * n + 2] * 1e4)}`;
      let r = first.get(key);
      if (r === undefined) {
        first.set(key, (r = orig.length));
        orig.push(v);
        positions.push(a[v * n], a[v * n + 1], a[v * n + 2]);
      }
      tri[e] = r;
    }
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue;
    out[k++] = tri[0];
    out[k++] = tri[1];
    out[k++] = tri[2];
  }
  return { index: out.slice(0, k), positions: new Float32Array(positions), orig };
}

/** Vertex clustering: snaps vertices to the finest grid that leaves about `target` indices. */
function clusterIndex(index, pos, target) {
  const box = new THREE.Box3().setFromBufferAttribute(pos);
  const size = box.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z) || 1;
  const run = (cell) => {
    const rep = new Map();
    const seen = new Set();
    const out = [];
    const cellOf = (v) => {
      const key =
        Math.floor((pos.getX(v) - box.min.x) / cell) * 2097152 * 1024 +
        Math.floor((pos.getY(v) - box.min.y) / cell) * 1048576 +
        Math.floor((pos.getZ(v) - box.min.z) / cell);
      let r = rep.get(key);
      if (r === undefined) rep.set(key, (r = v));
      return r;
    };
    for (let i = 0; i < index.length; i += 3) {
      const a = cellOf(index[i]);
      const b = cellOf(index[i + 1]);
      const c = cellOf(index[i + 2]);
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c);
      const hi = Math.max(a, b, c);
      const tri = `${lo},${a + b + c - lo - hi},${hi}`;
      if (seen.has(tri)) continue;
      seen.add(tri);
      out.push(a, b, c);
    }
    return out;
  };
  let lo = extent / 1024;
  let hi = extent / 8;
  let best = null;
  for (let i = 0; i < 9; i++) {
    const mid = Math.sqrt(lo * hi);
    const out = run(mid);
    if (out.length > target) lo = mid;
    else {
      hi = mid;
      best = out;
    }
  }
  return new Uint32Array(best || run(hi));
}
