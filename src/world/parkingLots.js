import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BAY_W = 2.6;
const BAY_D = 5.4;
const AISLE = 6;
const PAD_Y = 0.05;

// Places a car park belongs beside: markets, museum, station, hospital, beach, park, mall
const CITY_ANCHORS = [
  [-339, -834], [-1446, -766], [-492, 82], [-1518, -1176], [-1305, -1411],
  [1904, -420], [1912, -1626], [-451, 241], [1092, 2717], [-1318, 60],
];

// QL1A rest stops: [x of the upstream end, z of the carriageway edge, direction of travel, bays]
export const QL1A_LAYBYS = [
  { x: -850, z: 1856.9 + 6.25, dir: 1, bays: 14 },
  { x: -970, z: 1843.1 - 6.25, dir: -1, bays: 14 },
];

/** True inside the guardrail gap of a QL1A rest stop. */
export function inLaybyGap(x, z) {
  return QL1A_LAYBYS.some((l) => {
    const along = (x - l.x) * l.dir;
    return along > -3 && along < l.bays * BAY_W + 4 && Math.abs(z - l.z) < 4;
  });
}

/** True on a QL1A rest stop pad and its approach. */
export function inRestStop(x, z) {
  return QL1A_LAYBYS.some((l) => {
    const along = (x - l.x) * l.dir;
    const out = (z - l.z) * l.dir;
    return along > -9 && along < l.bays * BAY_W + 10 && out > -1 && out < AISLE + BAY_D + 3;
  });
}

const hash = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Car parks: an asphalt pad behind the sidewalk (or beside the QL1A shoulder) with one row of
 * marked bays square to the street, a blue P sign at the entrance and cars standing in the bays.
 * A lot is { x, z, tx, tz, nx, nz, len, depth, bays: [{ x, z, yaw, car }] } with (x, z) the corner
 * nearest the street on the upstream end, t along the street and n away from it.
 */
export function planParkingLots(net, buildings, spawns) {
  const map = net.map;
  const built = new Set();
  const key = (x, z) => Math.floor(x / 4) * 100003 + Math.floor(z / 4);
  for (const b of buildings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of b.p) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    for (let x = minX; x <= maxX + 4; x += 4) for (let z = minZ; z <= maxZ + 4; z += 4) built.add(key(x, z));
  }
  const lots = [];
  const make = (x, z, tx, tz, nx, nz, bays, id) => {
    const lot = { id, x, z, tx, tz, nx, nz, len: bays * BAY_W + 1, depth: AISLE + BAY_D, bays: [] };
    for (let i = 0; i < bays; i++) {
      const t = 0.5 + BAY_W * (i + 0.5);
      const n = AISLE + BAY_D * 0.5;
      lot.bays.push({
        x: x + tx * t + nx * n,
        z: z + tz * t + nz * n,
        yaw: Math.atan2(-nz, nx), // nose to the back of the bay
        car: hash(id + 1, i) < 0.68 ? Math.floor(hash(i, id + 7) * 1000) : -1,
      });
    }
    lots.push(lot);
    return lot;
  };
  const free = (x, z, tx, tz, nx, nz, len, own) => {
    for (let t = -1; t <= len + 1; t += 2) {
      for (let n = -0.5; n <= AISLE + BAY_D + 1; n += 2) {
        const px = x + tx * t + nx * n;
        const pz = z + tz * t + nz * n;
        // Clear of buildings and of every other street with its sidewalk
        if (built.has(key(px, pz)) || net.roadAt(px, pz, own, 4.5) || (n < 0 ? false : net.roadAt(px, pz, null, 0.2))) return false;
        if (map.getSurfaceType(px, pz) !== 'UrbanHighwayAsphalt' || Math.abs(map.getElevationAt(px, pz)) > 0.05) return false;
      }
    }
    if (spawns.some((s) => Math.hypot(s.x - x, s.z - z) < 45)) return false;
    return !lots.some((l) => Math.hypot(l.x - x, l.z - z) < 60);
  };

  CITY_ANCHORS.forEach(([ax, az], id) => {
    const bays = 10;
    const len = bays * BAY_W + 1;
    let best = null;
    for (const road of net.roads) {
      if (road.rank < 2 || road.rank > 3 || road.isLink || road.rural) continue;
      for (const g of road.segs) {
        if (g.len < len + 8) continue;
        const mx = (g.ax + g.bx) / 2;
        const mz = (g.az + g.bz) / 2;
        if (Math.hypot(mx - ax, mz - az) > 320 + g.len / 2) continue;
        for (const side of road.paired ? [-road.medianSide] : [1, -1]) {
          // Right-hand normal of the travel direction is (-dz, dx)
          const nx = -g.dz * side;
          const nz = g.dx * side;
          const inner = road.halfW + net.sidewalkWidth(road) + 0.25;
          for (let s = 4; s + len + 4 <= g.len; s += 6) {
            const x = g.ax + g.dx * s + nx * inner;
            const z = g.az + g.dz * s + nz * inner;
            const d = Math.hypot(x - ax, z - az);
            if (best && d >= best.d) continue;
            // The sidewalk in front must be whole: no side street opening onto this stretch
            let whole = true;
            for (let t = -2; t <= len + 2 && whole; t += 2) {
              whole = !net.roadAt(x + g.dx * t - nx * 1.2, z + g.dz * t - nz * 1.2, road, 0.5);
            }
            if (whole && free(x, z, g.dx, g.dz, nx, nz, len, road)) best = { d, x, z, tx: g.dx, tz: g.dz, nx, nz, road, side };
          }
        }
      }
    }
    if (!best || best.d > 320) return;
    const lot = make(best.x, best.z, best.tx, best.tz, best.nx, best.nz, bays, id);
    lot.road = best.road.name;
    // Upstream end for the traffic on this side of the street
    const travel = best.road.paired ? 1 : best.side;
    lot.sign = signAt(lot, travel > 0 ? -0.8 : lot.len + 0.8, -0.45, travel);
    lot.kerbside = net.sidewalkWidth(best.road) + 0.25;
  });

  QL1A_LAYBYS.forEach((l, i) => {
    const lot = make(l.x, l.z + l.dir * 0.2, l.dir, 0, 0, l.dir, l.bays, 100 + i);
    lot.road = 'QL1A';
    lot.rest = true;
    lot.sign = signAt(lot, -6, 1.2, 1);
    lot.kerbside = 0.2;
  });

  // Entrance: nothing planted on the kerb in front of the lot
  const inFront = (p) =>
    lots.some((l) => {
      const dx = p.x - l.x;
      const dz = p.z - l.z;
      const t = dx * l.tx + dz * l.tz;
      const n = dx * l.nx + dz * l.nz;
      return t > -1.5 && t < l.len + 1.5 && n > -l.kerbside - 0.6 && n < l.depth + 1;
    });
  net.treeSpots = net.treeSpots.filter((p) => !inFront(p));
  net.lampSpots = net.lampSpots.filter((p) => !inFront(p));
  net.signSpots = net.signSpots.filter((p) => !inFront(p));
  net.poleRuns = net.poleRuns
    .map((run) => run.filter(([x, z]) => !inFront({ x, z })))
    .filter((run) => run.length >= 2);
  for (const l of lots) net.signSpots.push(l.sign);

  for (const l of lots) emitLot(net, l);
  return lots;
}

function signAt(lot, t, n, travel) {
  return {
    x: lot.x + lot.tx * t + lot.nx * n,
    z: lot.z + lot.tz * t + lot.nz * n,
    // Read by drivers coming along the street towards the lot
    fx: -travel * lot.tx,
    fz: -travel * lot.tz,
    kind: 'parking',
  };
}

function emitLot(net, l) {
  const P = (t, n, y = PAD_Y) => [l.x + l.tx * t + l.nx * n, y, l.z + l.tz * t + l.nz * n];
  const quad = (mat, t0, t1, n0, n1, y) =>
    net._buf(mat, l.x, l.z).quad(P(t0, n0, y), P(t1, n0, y), P(t0, n1, y), P(t1, n1, y), [0, 1, 0]);
  quad('road', -0.5, l.len + 0.5, 0, l.depth + 0.4);
  // Driveway over the sidewalk at both ends, flush with the paving
  if (!l.rest) {
    for (const t0 of [0, l.len - 6]) quad('road', t0, t0 + 6, -l.kerbside - 0.05, 0.05, 0.172);
  } else quad('road', -6, l.len + 6, -0.6, 0.05);
  const y = PAD_Y + 0.012;
  for (let i = 0; i <= l.bays.length; i++) {
    const t = 0.5 + i * BAY_W;
    quad('paintWhite', t - 0.06, t + 0.06, AISLE, AISLE + BAY_D, y);
  }
  quad('paintWhite', 0.44, l.len - 0.44, AISLE + BAY_D - 0.06, AISLE + BAY_D + 0.06, y);
}

/** Low-poly saloon, 4.3 m long along +X, wheels on y = 0; vertex colours keep glass and tyres dark. */
function parkedCarGeometry() {
  const parts = [];
  const add = (geo, rgb) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const body = new THREE.BoxGeometry(4.3, 0.62, 1.76);
  body.translate(0, 0.66, 0);
  add(body, [1, 1, 1]);
  const cabin = new THREE.BoxGeometry(2.4, 0.5, 1.6);
  const cp = cabin.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    if (cp.getY(i) > 0) cp.setXYZ(i, cp.getX(i) * 0.72, cp.getY(i), cp.getZ(i) * 0.9);
  }
  cabin.translate(-0.25, 1.22, 0);
  add(cabin, [0.1, 0.13, 0.16]);
  const roof = new THREE.BoxGeometry(1.75, 0.05, 1.46);
  roof.translate(-0.25, 1.49, 0);
  add(roof, [1, 1, 1]);
  for (const x of [1.36, -1.36]) {
    for (const z of [0.8, -0.8]) {
      const w = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10);
      w.rotateX(Math.PI / 2);
      w.translate(x, 0.33, z);
      add(w, [0.05, 0.05, 0.05]);
    }
  }
  for (const [x, rgb] of [[2.16, [1.6, 1.6, 1.5]], [-2.16, [0.9, 0.08, 0.06]]]) {
    for (const z of [0.62, -0.62]) {
      const lamp = new THREE.BoxGeometry(0.04, 0.14, 0.4);
      lamp.translate(x, 0.78, z);
      add(lamp, rgb);
    }
  }
  return mergeGeometries(parts);
}

const CAR_PAINT = [0xf1f5f9, 0xe5e7eb, 0x9ca3af, 0x1f2937, 0x111827, 0x7f1d1d, 0x1e3a8a, 0xb45309, 0xf8fafc, 0x475569];

/** Every parked car in every lot as one instanced mesh. Returns { mesh, cars: [{ x, z, yaw }] }. */
export function buildParkedCars(lots, elevationAt) {
  const cars = [];
  for (const l of lots) for (const b of l.bays) if (b.car >= 0) cars.push(b);
  const mesh = new THREE.InstancedMesh(
    parkedCarGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
    cars.length
  );
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  cars.forEach((c, i) => {
    dummy.position.set(c.x, elevationAt(c.x, c.z) + PAD_Y, c.z);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setHex(CAR_PAINT[c.car % CAR_PAINT.length]));
  });
  mesh.castShadow = true;
  mesh.computeBoundingSphere();
  return { mesh, cars };
}
