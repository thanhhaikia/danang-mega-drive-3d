import * as THREE from 'three';

export const GROUND_GAP_M = 0.03;
const CELL = 8;
const Q = 0.02; // weld distance for splitting a merged mesh into its separate pieces

/** Split a geometry into pieces that share no vertex position; returns one local box per piece. */
function pieceBoxes(geometry) {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  const n = pos.count;
  geometry.computeBoundingBox();
  const { min } = geometry.boundingBox;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[b] = a;
  };
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key =
      (Math.round((pos.getX(i) - min.x) / Q) * 524288 + Math.round((pos.getZ(i) - min.z) / Q)) * 8192 +
      Math.round((pos.getY(i) - min.y) / Q);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, i);
    else union(first, i);
  }
  const tris = index ? index.count : n;
  for (let i = 0; i + 2 < tris; i += 3) {
    const a = index ? index.getX(i) : i;
    union(a, index ? index.getX(i + 1) : i + 1);
    union(a, index ? index.getX(i + 2) : i + 2);
  }
  const boxes = new Map();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    let box = boxes.get(root);
    if (!box) boxes.set(root, (box = new THREE.Box3()));
    box.expandByPoint(v.fromBufferAttribute(pos, i));
  }
  return [...boxes.values()];
}

/**
 * Every static piece of the world as a box; a piece is grounded when its underside is within
 * GROUND_GAP_M of the terrain, bridge deck or water under it, or when it touches a grounded piece.
 * Returns the pieces that are neither.
 */
export function runGroundingAudit(game, { waterLevel = -1.5, maxReport = 40 } = {}) {
  const { scene, mapBuilder, playerCar, trafficSystem, streetscape } = game;
  const skip = new Set([playerCar.chassisGroup]);
  for (const u of [...trafficSystem.trafficPool, ...trafficSystem.policePool]) skip.add(u.mesh);
  for (const p of streetscape.pedestrians ?? []) skip.add(p.root);

  scene.updateMatrixWorld(true);
  const items = [];
  const pieceCache = new Map();
  const m = new THREE.Matrix4();
  const label = (o) => {
    const chain = [];
    for (let a = o; a && a !== scene && chain.length < 3; a = a.parent) chain.push(a.name || a.type);
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const tag = mat?.name || (mat?.color ? '#' + mat.color.getHexString() : '');
    return `${chain.join('<')} [${o.geometry.type} ${tag}${mat?.map ? ' textured' : ''} ${o.geometry.attributes.position.count}v]`;
  };
  const walk = (o) => {
    if (skip.has(o) || o.userData.groundingExempt) return;
    if (o.isMesh && o.geometry?.attributes?.position && !o.isSkinnedMesh) {
      const what = label(o);
      if (o.isInstancedMesh) {
        o.geometry.computeBoundingBox();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          m.premultiply(o.matrixWorld);
          items.push({ box: o.geometry.boundingBox.clone().applyMatrix4(m), what });
        }
      } else {
        let local = pieceCache.get(o.geometry);
        if (!local) pieceCache.set(o.geometry, (local = pieceBoxes(o.geometry)));
        for (const b of local) items.push({ box: b.clone().applyMatrix4(o.matrixWorld), what });
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);

  const groundAt = (x, z) => Math.max(mapBuilder.getElevationAt(x, z), mapBuilder.getSurfaceType(x, z) === 'Water' ? waterLevel : -Infinity);
  const grid = new Map();
  const cellsOf = (b, fn) => {
    const x0 = Math.floor((b.min.x - GROUND_GAP_M) / CELL);
    const x1 = Math.floor((b.max.x + GROUND_GAP_M) / CELL);
    const z0 = Math.floor((b.min.z - GROUND_GAP_M) / CELL);
    const z1 = Math.floor((b.max.z + GROUND_GAP_M) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) fn(x * 100003 + z);
  };
  const queue = [];
  items.forEach((it, i) => {
    const b = it.box;
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    let ground = groundAt(cx, cz);
    for (const [x, z] of [
      [b.min.x, b.min.z],
      [b.min.x, b.max.z],
      [b.max.x, b.min.z],
      [b.max.x, b.max.z],
    ])
      ground = Math.max(ground, groundAt(x, z));
    it.gap = b.min.y - ground;
    it.ok = it.gap <= GROUND_GAP_M;
    // Terrain-sized pieces are the ground itself and would make every cell of the grid theirs
    it.huge = b.max.x - b.min.x > 1500 || b.max.z - b.min.z > 1500;
    if (it.ok) queue.push(i);
    if (!it.huge)
      cellsOf(b, (k) => {
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(i);
      });
  });
  const touches = (a, b) =>
    a.min.x <= b.max.x + GROUND_GAP_M &&
    a.max.x >= b.min.x - GROUND_GAP_M &&
    a.min.y <= b.max.y + GROUND_GAP_M &&
    a.max.y >= b.min.y - GROUND_GAP_M &&
    a.min.z <= b.max.z + GROUND_GAP_M &&
    a.max.z >= b.min.z - GROUND_GAP_M;
  while (queue.length) {
    const it = items[queue.pop()];
    if (it.huge) {
      for (let j = 0; j < items.length; j++) {
        const other = items[j];
        // A terrain-sized box says nothing about its inside: only what stands on its top counts
        if (!other.ok && Math.abs(other.box.min.y - it.box.max.y) <= GROUND_GAP_M && touches(it.box, other.box)) {
          other.ok = true;
          queue.push(j);
        }
      }
      continue;
    }
    cellsOf(it.box, (k) => {
      for (const j of grid.get(k) ?? []) {
        const other = items[j];
        if (!other.ok && touches(it.box, other.box)) {
          other.ok = true;
          queue.push(j);
        }
      }
    });
  }

  const floating = items.filter((it) => !it.ok);
  const kinds = new Map();
  for (const it of floating) {
    const k = kinds.get(it.what) ?? { what: it.what, count: 0, maxGap: 0 };
    k.count++;
    if (it.gap > k.maxGap) {
      k.maxGap = it.gap;
      k.at = [(it.box.min.x + it.box.max.x) / 2, it.box.min.y, (it.box.min.z + it.box.max.z) / 2].map((n) => +n.toFixed(1));
    }
    if (!k.size || it.gap === k.maxGap) k.size = it.box.getSize(new THREE.Vector3()).toArray().map((n) => +n.toFixed(2));
    (k.sample ??= []).length < 4 && k.sample.push([...it.box.min.toArray(), ...it.box.getSize(new THREE.Vector3()).toArray()].map((n) => +n.toFixed(2)));
    kinds.set(it.what, k);
  }
  return {
    limit: GROUND_GAP_M,
    pieces: items.length,
    grounded: items.length - floating.length,
    floating: floating.length,
    worstGap: +floating.reduce((w, it) => Math.max(w, it.gap), 0).toFixed(3),
    kinds: [...kinds.values()].sort((a, b) => b.count - a.count).slice(0, maxReport).map((k) => ({ ...k, maxGap: +k.maxGap.toFixed(3) })),
  };
}
