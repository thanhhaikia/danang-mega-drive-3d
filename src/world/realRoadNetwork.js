import * as THREE from 'three';
import { getPbrMaps, applyWorldSpaceUv } from '../render/realism.js';

import { planParkingLots, inLaybyGap } from './parkingLots.js';
const SIGN_KINDS = {
  1: ['speed40', 'warnPed', 'noPark', 'warnCross'],
  2: ['speed50', 'noPark', 'warnPed', 'noStop', 'warnCross', 'pedCross'],
  3: ['speed60', 'noStop', 'speed50', 'warnPed', 'noPark', 'warnCross', 'pedCross'],
};
const KERB_H = 0.16;
const MEDIAN_H = 0.22;
const CELL = 48;
export const STOP_LINE_GAP = 3.5; // m between the stop line and the zebra crossing
const RANK = {
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  trunk_link: 2,
  primary_link: 2,
  secondary_link: 2,
  residential: 1,
};
const SIDEWALK_W = { 5: 3.2, 4: 3.2, 3: 3.0, 2: 2.4, 1: 1.6 };

// QL1A (Núi Thành) is not in the OSM extract: two one-way carriageways with a grass median and guardrails
export const SYNTHETIC_ROADS = [
  { p: [[-1590, 1856.9], [-210, 1856.9]], w: 12.5, t: 'trunk', b: 0, n: 'QL1A', rural: true },
  { p: [[-210, 1843.1], [-1590, 1843.1]], w: 12.5, t: 'trunk', b: 0, n: 'QL1A', rural: true },
];

const normName = (n) => (n || '').replace(/^Đường\s+/i, '').trim().toLowerCase();

class Buf {
  constructor() {
    this.pos = [];
    this.nrm = [];
  }
  tri(a, b, c, n) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.nrm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  }
  /** Quad a-b-d-c (a,b on one edge; c,d on the other), wound to face `n`. */
  quad(a, b, c, d, n) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (facing >= 0) {
      this.tri(a, b, c, n);
      this.tri(b, d, c, n);
    } else {
      this.tri(a, c, b, n);
      this.tri(b, c, d, n);
    }
  }
  box(cx, cy, cz, hx, hy, hz, ux, uz) {
    // Upright box whose local x axis is (ux, uz)
    const vx = -uz, vz = ux;
    const P = (sx, sy, sz) => [cx + ux * hx * sx + vx * hz * sz, cy + hy * sy, cz + uz * hx * sx + vz * hz * sz];
    this.quad(P(-1, 1, -1), P(1, 1, -1), P(-1, 1, 1), P(1, 1, 1), [0, 1, 0]);
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(-1, 1, 1), P(1, 1, 1), [vx, 0, vz]);
    this.quad(P(-1, -1, -1), P(1, -1, -1), P(-1, 1, -1), P(1, 1, -1), [-vx, 0, -vz]);
    this.quad(P(1, -1, -1), P(1, -1, 1), P(1, 1, -1), P(1, 1, 1), [ux, 0, uz]);
    this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, -1), P(-1, 1, 1), [-ux, 0, -uz]);
  }
}

/**
 * Rebuilds the OSM street network as real streets: mitred asphalt ribbons, kerbs and paved
 * sidewalks cut at junctions, grass medians between dual carriageways, QCVN 41 lane paint,
 * zebra crossings and stop lines. Also returns where street trees, lamps and pedestrians belong.
 */
export class RealRoadNetwork {
  constructor(map, rawRoads, buildings = [], spawns = []) {
    this.map = map;
    this.roads = [];
    this.grid = new Map();
    this.bufs = new Map();
    this.treeSpots = []; // { x, z, kind: 'street' | 'median' | 'small' }
    this.lampSpots = []; // { x, z, yaw, double }
    this.walkRuns = []; // [[x, z], ...] continuous sidewalk centre lines
    this.shrubSpots = []; // median hedges { x, z, yaw, len }
    this.frontages = []; // back edge of each sidewalk run: { rank, pts: [{ x, z, ox, oz }] }
    this.poleRuns = []; // utility pole lines [[x, z], ...] joined by overhead wires
    this.signSpots = []; // roadside traffic signs: { x, z, fx, fz, kind } facing (fx, fz)
    this.slabs = []; // physics boxes for raised strips: [x, z, yaw, hx, hy, hz, isWall]

    this._prepare(rawRoads);
    this._detectDualCarriageways();
    for (const road of this.roads) this._buildStations(road);
    for (const road of this.roads) this._emitRoad(road);
    this.parkingLots = planParkingLots(this, buildings, spawns);
    this._buildMeshes();
  }

  // ---------- preparation ----------
  _prepare(rawRoads) {
    for (const r of rawRoads) {
      if (r.b) continue; // bridges are 3D decks built in LandmarksAndDams
      const pts = [];
      for (const p of r.p) {
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.3) pts.push([p[0], p[1]]);
      }
      if (pts.length < 2) continue;
      const rank = RANK[r.t] || 1;
      const road = {
        idx: this.roads.length,
        pts,
        type: r.t,
        isLink: r.t.endsWith('_link'),
        name: normName(r.n),
        rank,
        rural: Boolean(r.rural),
        halfW: r.w * 0.5,
        y: rank >= 4 ? 0.055 : 0.042,
        paired: false,
        medianSide: 0,
        gap: 0,
        segs: [],
        length: 0,
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const seg = { road, ax, az, bx, bz, dx: (bx - ax) / len, dz: (bz - az) / len, len, s0: road.length };
        road.length += len;
        road.segs.push(seg);
        this._indexSegment(seg);
      }
      this.roads.push(road);
    }
  }

  _indexSegment(seg) {
    const pad = 36;
    const x0 = Math.floor((Math.min(seg.ax, seg.bx) - pad) / CELL);
    const x1 = Math.floor((Math.max(seg.ax, seg.bx) + pad) / CELL);
    const z0 = Math.floor((Math.min(seg.az, seg.bz) - pad) / CELL);
    const z1 = Math.floor((Math.max(seg.az, seg.bz) + pad) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cx * 100000 + cz;
        let cell = this.grid.get(key);
        if (!cell) this.grid.set(key, (cell = []));
        cell.push(seg);
      }
    }
  }

  _cell(x, z) {
    return this.grid.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL));
  }

  /** The other road whose carriageway covers (x, z), if any. */
  roadAt(x, z, self = null, margin = 0, minRank = 0, skipLinks = false) {
    const cell = this._cell(x, z);
    if (!cell) return null;
    for (const s of cell) {
      const r = s.road;
      if (r === self || r.rank < minRank || (skipLinks && r.isLink)) continue;
      const px = x - s.ax;
      const pz = z - s.az;
      const t = px * s.dx + pz * s.dz;
      if (t < -0.5 || t > s.len + 0.5) continue;
      if (Math.abs(pz * s.dx - px * s.dz) < r.halfW + margin) return r;
    }
    return null;
  }

  /** Distance and side (+1 right, -1 left) of the opposite carriageway of the same street. */
  _partnerAt(road, x, z, dx, dz) {
    const cell = this._cell(x, z);
    if (!cell) return null;
    let best = null;
    for (const s of cell) {
      const r = s.road;
      if (r === road || r.name !== road.name || s.dx * dx + s.dz * dz > -0.8) continue;
      const px = x - s.ax;
      const pz = z - s.az;
      const t = px * s.dx + pz * s.dz;
      if (t < -1 || t > s.len + 1) continue;
      const qx = s.ax + s.dx * t - x;
      const qz = s.az + s.dz * t - z;
      const dist = Math.hypot(qx, qz);
      if (dist < 4 || dist > 34) continue;
      if (!best || dist < best.dist) best = { dist, side: Math.sign(qx * -dz + qz * dx) || 1 };
    }
    return best;
  }

  _detectDualCarriageways() {
    for (const road of this.roads) {
      if (road.rank < 2 || !road.name || road.isLink) continue;
      let covered = 0;
      let side = 0;
      const gaps = [];
      for (const s of road.segs) {
        const p = this._partnerAt(road, (s.ax + s.bx) / 2, (s.az + s.bz) / 2, s.dx, s.dz);
        if (!p) continue;
        covered += s.len;
        side += p.side * s.len;
        gaps.push(p.dist);
      }
      if (road.length < 12 || covered / road.length < 0.55) continue;
      gaps.sort((a, b) => a - b);
      road.paired = true;
      road.medianSide = side >= 0 ? 1 : -1;
      road.gap = gaps[gaps.length >> 1];
    }
    // Carriageway width follows the real gap between the two centre lines
    for (const road of this.roads) {
      if (road.paired) road.halfW = Math.min(road.halfW, Math.max(3.3, road.gap / 2 - 0.75));
    }
  }

  // ---------- stations ----------
  _buildStations(road) {
    const { pts, segs } = road;
    const st = [];
    const push = (x, z, nx, nz, tx, tz, s) => st.push({ x, z, nx, nz, tx, tz, s, gap: 0 });
    for (let i = 0; i < pts.length; i++) {
      const prev = segs[i - 1];
      const next = segs[i];
      const a = prev || next;
      const b = next || prev;
      // Mitre: right-hand normal of the averaged tangent, stretched so offset lines stay parallel
      let tx = a.dx + b.dx;
      let tz = a.dz + b.dz;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const cosHalf = Math.max(0.55, tx * a.dx + tz * a.dz);
      const s = next ? next.s0 : road.length;
      push(pts[i][0], pts[i][1], -tz / cosHalf, tx / cosHalf, tx, tz, s);

      if (!next) break;
      const coarse = Math.max(1, Math.ceil(next.len / 16));
      for (let c = 0; c < coarse; c++) {
        const t0 = c / coarse;
        const t1 = (c + 1) / coarse;
        const mx = next.ax + (next.bx - next.ax) * (t0 + t1) * 0.5;
        const mz = next.az + (next.bz - next.az) * (t0 + t1) * 0.5;
        const busy = this._nearOtherRoad(road, mx, mz, 30);
        const fine = busy ? Math.max(1, Math.ceil((next.len / coarse) / 3.5)) : 1;
        for (let f = 1; f <= fine; f++) {
          const t = t0 + ((t1 - t0) * f) / fine;
          if (t > 0.9999) break;
          push(
            next.ax + (next.bx - next.ax) * t,
            next.az + (next.bz - next.az) * t,
            -next.dz,
            next.dx,
            next.dx,
            next.dz,
            next.s0 + next.len * t
          );
        }
      }
    }
    if (road.paired) {
      for (const p of st) {
        const partner = this._partnerAt(road, p.x, p.z, p.tx, p.tz);
        p.gap = partner && partner.side === road.medianSide ? partner.dist : 0;
      }
    }
    road.st = st;
  }

  _nearOtherRoad(road, x, z, radius) {
    const cell = this._cell(x, z);
    if (!cell) return false;
    for (const s of cell) {
      if (s.road === road) continue;
      const px = x - s.ax;
      const pz = z - s.az;
      const t = Math.max(0, Math.min(s.len, px * s.dx + pz * s.dz));
      if (Math.hypot(px - s.dx * t, pz - s.dz * t) < radius) return true;
    }
    return false;
  }

  _pointAt(road, s) {
    const segs = road.segs;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    const g = segs[lo];
    const t = Math.max(0, Math.min(g.len, s - g.s0));
    return { x: g.ax + g.dx * t, z: g.az + g.dz * t, tx: g.dx, tz: g.dz, nx: -g.dz, nz: g.dx };
  }

  // ---------- geometry ----------
  _buf(mat, x, z) {
    const key = `${Math.floor(x / 900)}_${Math.floor(z / 900)}|${mat}`;
    let b = this.bufs.get(key);
    if (!b) {
      b = new Buf();
      b.mat = mat;
      b.x = x;
      b.z = z;
      this.bufs.set(key, b);
    }
    return b;
  }

  /** Ribbon between lateral offsets oA/oB (numbers or per-station functions) over station pairs. */
  _strip(road, mat, oA, yA, oB, yB, normal, keep = null) {
    const st = road.st;
    const fa = typeof oA === 'function' ? oA : () => oA;
    const fb = typeof oB === 'function' ? oB : () => oB;
    for (let k = 0; k < st.length - 1; k++) {
      if (keep && !keep[k]) continue;
      const a = st[k];
      const b = st[k + 1];
      const a0 = fa(a), a1 = fa(b), b0 = fb(a), b1 = fb(b);
      const pA0 = [a.x + a.nx * a0, yA, a.z + a.nz * a0];
      const pA1 = [b.x + b.nx * a1, yA, b.z + b.nz * a1];
      const pB0 = [a.x + a.nx * b0, yB, a.z + a.nz * b0];
      const pB1 = [b.x + b.nx * b1, yB, b.z + b.nz * b1];
      const n = normal === 'up' ? [0, 1, 0] : [(-a.tz - b.tz) * 0.5 * normal, 0, (a.tx + b.tx) * 0.5 * normal];
      this._buf(mat, (a.x + b.x) * 0.5, (a.z + b.z) * 0.5).quad(pA0, pA1, pB0, pB1, n);
    }
  }

  /** keep[k] = the piece between stations k and k+1 at lateral offset `o` is clear of other roads. */
  _clearPieces(road, o, margin, minRank = 0) {
    const st = road.st;
    const keep = new Array(st.length - 1);
    for (let k = 0; k < st.length - 1; k++) {
      const a = st[k];
      const b = st[k + 1];
      const x = (a.x + a.nx * o + b.x + b.nx * o) * 0.5;
      const z = (a.z + a.nz * o + b.z + b.nz * o) * 0.5;
      keep[k] = !this.roadAt(x, z, road, margin, minRank);
    }
    return keep;
  }

  _emitRoad(road) {
    const { halfW, y, st } = road;
    this._strip(road, 'road', -halfW, y, halfW, y, 'up');
    for (const end of [st[0], st[st.length - 1]]) this._disc(end.x, y, end.z, halfW);

    for (const side of [1, -1]) {
      if (road.paired && side === road.medianSide) this._emitMedian(road, side);
      else if (road.rural) this._emitShoulder(road, side);
      else this._emitSidewalk(road, side);
    }
    if (road.rank >= 2 && !road.isLink) {
      this._findCrossings(road);
      this._emitPaint(road);
    }
  }

  sidewalkWidth(road) {
    return SIDEWALK_W[road.rank];
  }

  _disc(x, y, z, r) {
    const buf = this._buf('road', x, z);
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      buf.tri(
        [x, y, z],
        [x + Math.sin(a0) * r, y, z + Math.cos(a0) * r],
        [x + Math.sin(a1) * r, y, z + Math.cos(a1) * r],
        [0, 1, 0]
      );
    }
  }

  /** Physics box under a raised strip between stations a and b, centred `o` off the road axis. */
  _slab(a, b, oA, oB, halfWidth, height, isWall = false) {
    const x0 = a.x + a.nx * oA;
    const z0 = a.z + a.nz * oA;
    const x1 = b.x + b.nx * oB;
    const z1 = b.z + b.nz * oB;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.05 || halfWidth < 0.05) return;
    this.slabs.push([(x0 + x1) * 0.5, (z0 + z1) * 0.5, Math.atan2(-(z1 - z0), x1 - x0), len * 0.5, height * 0.5, halfWidth, isWall]);
  }

  _emitSidewalk(road, side) {
    const { halfW, y, st } = road;
    const sw = SIDEWALK_W[road.rank];
    const keep = this._clearPieces(road, side * (halfW + sw * 0.5), 0.25);
    const e0 = side * halfW;
    const e1 = side * (halfW + 0.22);
    const e2 = side * (halfW + sw);
    this._strip(road, 'kerb', e0, y - 0.03, e0, KERB_H, -side, keep);
    this._strip(road, 'kerb', e0, KERB_H, e1, KERB_H, 'up', keep);
    this._strip(road, 'paving', e1, KERB_H, e2, KERB_H, 'up', keep);
    this._strip(road, 'kerb', e2, KERB_H, e2, 0, side, keep);
    for (let k = 0; k < keep.length; k++) {
      if (keep[k]) this._slab(st[k], st[k + 1], (e0 + e2) * 0.5, (e0 + e2) * 0.5, sw * 0.5, KERB_H);
    }

    // Unbroken stretches host street trees, lamps and pedestrians
    const treeGap = road.rank >= 2 ? 13 : 24;
    const lampGap = road.rank >= 3 ? 38 : 46;
    let run = [];
    let runStart = 0;
    const flush = () => {
      if (run.length >= 2 && st[run[run.length - 1]].s - st[run[0]].s > 24) {
        // Walking line in the open middle: >= 0.8 m past the tree planters, >= 1 m off the house fronts
        const planterEdge = road.rank >= 2 ? 0.62 + 0.525 : 0.45 + 0.36;
        const wall = sw + 0.5;
        const lo = planterEdge + 0.8;
        const hi = wall - 1.0;
        const centre = lo <= hi ? (lo + hi) * 0.5 : (planterEdge + wall) * 0.5;
        const o = side * (halfW + centre);
        const line = run.map((k) => [st[k].x + st[k].nx * o, st[k].z + st[k].nz * o]);
        // Never zero: the two walking directions must not share one line
        line.laneHalf = Math.min(0.38, Math.max(0.22, (hi - lo) * 0.5));
        this.walkRuns.push(line);
      }
      if (run.length >= 2 && !road.isLink) {
        const o = side * (halfW + sw);
        this.frontages.push({
          road,
          rank: road.rank,
          pts: run.map((k) => {
            const l = Math.hypot(st[k].nx, st[k].nz);
            return { x: st[k].x + st[k].nx * o, z: st[k].z + st[k].nz * o, ox: (side * st[k].nx) / l, oz: (side * st[k].nz) / l };
          }),
        });
      }
      // Concrete utility poles with overhead wires line one side of ordinary two-way streets
      if (run.length >= 2 && side === 1 && !road.paired && road.rank <= 3) {
        const o = side * (halfW + sw - 0.32);
        const poles = [];
        let next = st[run[0]].s + 6;
        for (let i = 1; i < run.length; i++) {
          const a = st[run[i - 1]];
          const b = st[run[i]];
          while (next <= b.s && b.s > a.s) {
            const t = (next - a.s) / (b.s - a.s);
            poles.push([
              a.x + (b.x - a.x) * t + (a.nx + (b.nx - a.nx) * t) * o,
              a.z + (b.z - a.z) * t + (a.nz + (b.nz - a.nz) * t) * o,
            ]);
            next += 38;
          }
        }
        if (poles.length >= 2) this.poleRuns.push(poles);
      }
      run = [];
    };
    for (let k = 0; k < keep.length; k++) {
      if (!keep[k]) {
        flush();
        continue;
      }
      if (run.length === 0) {
        run.push(k);
        runStart = st[k].s;
      }
      run.push(k + 1);
      const a = st[k];
      const b = st[k + 1];
      // Tree pits just behind the kerb, lamps between them
      const treeSlot = Math.floor((a.s + side * 3) / treeGap);
      if (Math.floor((b.s + side * 3) / treeGap) !== treeSlot && a.s - runStart > 5) {
        // Pit centre 0.6 m behind the kerb face, clear of the walking line further in
        const o = side * (halfW + (road.rank >= 2 ? 0.62 : 0.45));
        const hash = Math.abs(Math.sin(road.idx * 12.9898 + treeSlot * 78.233 + side) * 43758.5453) % 1;
        if (road.rank >= 2 || hash < 0.55) {
          this.treeSpots.push({
            x: b.x + b.nx * o,
            z: b.z + b.nz * o,
            kind: road.rank >= 2 ? 'street' : 'small',
            seed: hash,
            yaw: Math.atan2(b.nx, b.nz),
          });
        }
      }
      // QCVN 41 signs on the kerb line, facing the traffic that drives along this side
      const signGap = road.rank >= 2 ? 85 : 150;
      const signSlot = Math.floor((a.s + side * 17) / signGap);
      if (!road.isLink && Math.floor((b.s + side * 17) / signGap) !== signSlot && a.s - runStart > 8) {
        const o = side * (halfW + 0.5);
        const l = Math.hypot(b.nx, b.nz) || 1;
        const travel = road.paired ? 1 : side;
        const kinds = SIGN_KINDS[Math.min(road.rank, 3)];
        this.signSpots.push({
          x: b.x + b.nx * o,
          z: b.z + b.nz * o,
          fx: (-travel * b.nz) / l,
          fz: (travel * b.nx) / l,
          kind: kinds[(road.idx * 3 + signSlot * 5 + (side > 0 ? 0 : 2)) % kinds.length],
        });
      }
      if (road.rank >= 2 && !road.paired) {
        const phase = side > 0 ? 0 : lampGap * 0.5;
        const lampSlot = Math.floor((a.s + phase) / lampGap);
        if (Math.floor((b.s + phase) / lampGap) !== lampSlot) {
          const o = side * (halfW + 0.55);
          this.lampSpots.push({
            x: b.x + b.nx * o,
            z: b.z + b.nz * o,
            yaw: Math.atan2(-side * b.nx, -side * b.nz),
            double: false,
          });
        }
      }
    }
    flush();
  }

  _emitMedian(road, side) {
    const { halfW, y, st } = road;
    const keep = this._clearPieces(road, side * (halfW + 0.6), 0.2);
    const e0 = side * halfW;
    const e1 = side * (halfW + 0.25);
    const outer = (p) => side * (p.gap > 0 ? Math.max(halfW + 0.3, p.gap * 0.5 + 0.02) : halfW + 0.7);
    this._strip(road, 'kerbWhite', e0, y - 0.03, e0, MEDIAN_H, -side, keep);
    this._strip(road, 'kerbWhite', e0, MEDIAN_H, e1, MEDIAN_H, 'up', keep);
    this._strip(road, 'grass', e1, MEDIAN_H, outer, MEDIAN_H + 0.04, 'up', keep);
    this._strip(road, 'kerbWhite', outer, MEDIAN_H + 0.04, outer, 0, side, keep.map((v, k) => v && !st[k].gap));
    for (let k = 0; k < keep.length; k++) {
      if (!keep[k]) continue;
      const oA = outer(st[k]);
      const oB = outer(st[k + 1]);
      const halfWidth = Math.min(Math.abs(oA - e0), Math.abs(oB - e0)) * 0.5;
      this._slab(st[k], st[k + 1], (e0 + oA) * 0.5, (e0 + oB) * 0.5, halfWidth, MEDIAN_H);
    }

    // One of the two carriageways plants the shared median: lamps, hedges and small trees
    const head = st[st.length - 1];
    const owner = head.z - st[0].z > 0 || (head.z === st[0].z && head.x > st[0].x);
    if (!owner) return;
    for (let k = 0; k < keep.length; k++) {
      const a = st[k];
      const b = st[k + 1];
      if (!keep[k] || !a.gap || !b.gap) continue;
      const width = b.gap - 2 * halfW;
      const o = side * b.gap * 0.5;
      const x = b.x + b.nx * o;
      const z = b.z + b.nz * o;
      if (Math.floor(a.s / 36) !== Math.floor(b.s / 36)) {
        this.lampSpots.push({ x, z, yaw: Math.atan2(b.nx, b.nz), double: true });
      } else if (width > 1.6 && Math.floor((a.s + 9) / 18) !== Math.floor((b.s + 9) / 18)) {
        this.treeSpots.push({ x, z, kind: 'median', seed: (b.s * 0.137) % 1 });
      } else if (width > 0.9 && k % 2 === 0) {
        this.shrubSpots.push({ x, z, yaw: Math.atan2(-b.tz, b.tx), len: Math.min(6, b.s - a.s) });
      }
    }
  }

  /** Rural highway edge: grass shoulder and a W-beam guardrail on posts. */
  _emitShoulder(road, side) {
    const { halfW, y, st } = road;
    const keep = this._clearPieces(road, side * (halfW + 1.2), 0.3);
    // No shoulder or guardrail across the mouth of a rest stop
    for (let k = 0; k < keep.length; k++) {
      const mx = (st[k].x + st[k + 1].x) / 2 + st[k].nx * side * (halfW + 1.2);
      const mz = (st[k].z + st[k + 1].z) / 2 + st[k].nz * side * (halfW + 1.2);
      if (inLaybyGap(mx, mz)) keep[k] = false;
    }
    this._strip(road, 'grass', side * halfW, y - 0.02, side * (halfW + 2.6), 0.02, 'up', keep);
    const o = side * (halfW + 0.75);
    this._strip(road, 'rail', o, 0.78, side * (halfW + 0.68), 0.63, -side, keep);
    this._strip(road, 'rail', side * (halfW + 0.68), 0.63, o, 0.48, -side, keep);
    for (let k = 0; k < keep.length; k++) {
      if (!keep[k]) continue;
      const a = st[k];
      const b = st[k + 1];
      this._slab(a, b, o, o, 0.1, 0.8, true);
      // Highway signs stand behind the guardrail, facing oncoming traffic of this carriageway
      const signSlot = Math.floor((a.s + side * 30) / 170);
      if (Math.floor((b.s + side * 30) / 170) !== signSlot) {
        const so = side * (halfW + 1.5);
        const l = Math.hypot(b.nx, b.nz) || 1;
        this.signSpots.push({
          x: b.x + b.nx * so,
          z: b.z + b.nz * so,
          fx: -b.nz / l,
          fz: b.nx / l,
          kind: ['speed90', 'noStop', 'warnCross'][(signSlot + (side > 0 ? 0 : 1)) % 3],
        });
      }
      for (let s = Math.ceil(a.s / 4) * 4; s < b.s; s += 4) {
        const t = (s - a.s) / (b.s - a.s);
        const x = a.x + (b.x - a.x) * t + a.nx * (o + side * 0.08);
        const z = a.z + (b.z - a.z) * t + a.nz * (o + side * 0.08);
        this._buf('rail', x, z).box(x, 0.4, z, 0.07, 0.42, 0.05, a.tx, a.tz);
      }
    }
  }

  /** Direction of travel of the road under (x, z): unit tangent of its nearest segment, or null. */
  laneDirAt(x, z, minRank = 1) {
    const cell = this._cell(x, z);
    if (!cell) return null;
    for (const s of cell) {
      const r = s.road;
      if (r.rank < minRank) continue;
      const px = x - s.ax;
      const pz = z - s.az;
      const t = px * s.dx + pz * s.dz;
      if (t < -0.5 || t > s.len + 0.5) continue;
      if (Math.abs(pz * s.dx - px * s.dz) < r.halfW) return { road: r, dx: s.dx, dz: s.dz };
    }
    return null;
  }

  /**
   * Right-hand lane spots on the streets nearest (x, z), nearest street first. Each street is
   * walked outwards from its closest point in `step` m steps, so the caller can take the first free spot.
   */
  laneSpotsNear(x, z, { reach = Infinity, step = 5, span = 80, minRank = 1, streets = 5 } = {}) {
    const near = [];
    for (const road of this.roads) {
      if (road.rank < minRank || road.isLink || road.halfW < 2.6 || road.length < 14) continue;
      let best = null;
      for (const g of road.segs) {
        const t = Math.max(0, Math.min(g.len, (x - g.ax) * g.dx + (z - g.az) * g.dz));
        const d = Math.hypot(g.ax + g.dx * t - x, g.az + g.dz * t - z);
        if (!best || d < best.d) best = { d, s: g.s0 + t };
      }
      if (best && best.d < reach) near.push({ road, ...best });
    }
    near.sort((a, b) => a.d - b.d);
    const out = [];
    for (const { road, s } of near.slice(0, streets)) {
      // A one-way carriageway is driven down its middle, a two-way street right of its centre line
      const off = road.paired ? 0 : Math.max(1.0, Math.min(road.halfW * 0.5, 2.6));
      for (let k = 0; k * step <= span; k++) {
        for (const sign of k ? [1, -1] : [1]) {
          const at = s + sign * k * step;
          if (at < 6 || at > road.length - 6) continue;
          const p = this._pointAt(road, at);
          out.push({ x: p.x - p.tz * off, z: p.z + p.tx * off, tx: p.tx, tz: p.tz, road, off });
        }
      }
    }
    return out;
  }

  /**
   * Where traffic entering each junction has to wait: `STOP_LINE_GAP` before the zebra, facing
   * (dx, dz). `box` is the distance from the stop line to the far side of the junction.
   */
  stopGates() {
    const gates = [];
    for (const road of this.roads) {
      for (const c of road.crossings ?? []) {
        if (!c.entering && road.paired) continue; // one-way carriageway: nobody enters against it
        const dir = c.entering ? 1 : -1;
        const s = c.entering ? c.s0 - STOP_LINE_GAP : c.s1 + STOP_LINE_GAP;
        const p = this._pointAt(road, s);
        // The junction starts 1.5 m past the zebra; probe just inside it for the street being crossed
        const q = this._pointAt(road, c.entering ? c.s1 + 3.5 : c.s0 - 3.5);
        const other = this.roadAt(q.x, q.z, road, 0.3, 2);
        const across = other ? other.halfW * 2 : 10;
        gates.push({
          x: p.x,
          z: p.z,
          dx: p.tx * dir,
          dz: p.tz * dir,
          halfW: road.halfW,
          box: STOP_LINE_GAP + 3 + 1.5 + across + 1.5 + 3,
        });
      }
    }
    return gates;
  }

  /** Zebra crossings as kerb-to-kerb walking lines: ends 1 m onto each sidewalk, `tx, tz` the traffic direction. */
  zebraCrossings() {
    const out = [];
    for (const road of this.roads) {
      for (const c of road.crossings ?? []) {
        const p = this._pointAt(road, (c.s0 + c.s1) / 2);
        const r = road.halfW + 1;
        out.push({
          x0: p.x - p.nx * r,
          z0: p.z - p.nz * r,
          x1: p.x + p.nx * r,
          z1: p.z + p.nz * r,
          len: r * 2,
          halfW: road.halfW,
          tx: p.tx,
          tz: p.tz,
        });
      }
    }
    return out;
  }

  // ---------- paint ----------
  _findCrossings(road) {
    road.crossings = [];
    const st = road.st;
    let wasInside = Boolean(this.roadAt(st[0].x, st[0].z, road, 0.3, 2));
    for (let k = 1; k < st.length; k++) {
      const inside = Boolean(this.roadAt(st[k].x, st[k].z, road, 0.3, 2));
      if (inside !== wasInside) {
        const s = inside ? st[k - 1].s : st[k].s;
        // Zebra sits 1.5 m outside the junction box, 3 m deep
        const c0 = inside ? s - 4.5 : s + 1.5;
        if (c0 > 3 && c0 + 3 < road.length - 3) road.crossings.push({ s0: c0, s1: c0 + 3, entering: inside });
      }
      wasInside = inside;
    }
  }

  _paintQuad(road, mat, s0, s1, o0, o1) {
    const a = this._pointAt(road, s0);
    const b = this._pointAt(road, s1);
    const y = road.y + 0.014;
    this._buf(mat, a.x, a.z).quad(
      [a.x + a.nx * o0, y, a.z + a.nz * o0],
      [b.x + b.nx * o0, y, b.z + b.nz * o0],
      [a.x + a.nx * o1, y, a.z + a.nz * o1],
      [b.x + b.nx * o1, y, b.z + b.nz * o1],
      [0, 1, 0]
    );
  }

  _emitPaint(road) {
    const { halfW } = road;
    const nearCrossing = (s) => road.crossings.some((c) => s > c.s0 - STOP_LINE_GAP - 1.5 && s < c.s1 + STOP_LINE_GAP + 1.5);
    const clear = (s, o) => {
      if (nearCrossing(s)) return false;
      const p = this._pointAt(road, s);
      return !this.roadAt(p.x + p.nx * o, p.z + p.nz * o, road, 1.2);
    };
    const dashed = (o, mat, dash = 3, gap = 6) => {
      for (let s = 3; s + dash < road.length - 3; s += dash + gap) {
        if (clear(s + dash * 0.5, o)) this._paintQuad(road, mat, s, s + dash, o - 0.075, o + 0.075);
      }
    };
    const solid = (o, mat, w = 0.15) => {
      for (let s = 1; s < road.length - 1; s += 4) {
        const e = Math.min(road.length - 1, s + 4);
        if (clear((s + e) * 0.5, o)) this._paintQuad(road, mat, s, e, o - w * 0.5, o + w * 0.5);
      }
    };

    if (road.paired) {
      const lanes = Math.max(1, Math.round((halfW * 2) / 3.6));
      for (let l = 1; l < lanes; l++) dashed(-halfW + (l * halfW * 2) / lanes, 'paintWhite');
      solid(road.medianSide * (halfW - 0.35), 'paintWhite');
      solid(-road.medianSide * (halfW - 0.35), 'paintWhite');
    } else {
      const lanes = Math.max(1, Math.floor(halfW / 3.4));
      if (road.rank >= 4) {
        solid(-0.16, 'paintYellow');
        solid(0.16, 'paintYellow');
      } else if (road.rank === 3) {
        solid(0, 'paintYellow');
      } else {
        dashed(0, 'paintYellow', 3, 6);
      }
      for (let l = 1; l < lanes; l++) {
        dashed((l * halfW) / lanes, 'paintWhite');
        dashed((-l * halfW) / lanes, 'paintWhite');
      }
    }

    for (const c of road.crossings) {
      for (let o = -halfW + 0.5; o + 0.45 <= halfW - 0.4; o += 1.0) {
        this._paintQuad(road, 'paintWhite', c.s0, c.s1, o, o + 0.45);
      }
      // Stop line for the traffic that drives into the junction (right-hand traffic)
      const stopS = c.entering ? c.s0 - STOP_LINE_GAP - 0.3 : c.s1 + STOP_LINE_GAP;
      if (road.paired) {
        if (c.entering) this._paintQuad(road, 'paintWhite', stopS, stopS + 0.3, -halfW + 0.4, halfW - 0.4);
      } else if (c.entering) {
        this._paintQuad(road, 'paintWhite', stopS, stopS + 0.3, 0.2, halfW - 0.4);
      } else {
        this._paintQuad(road, 'paintWhite', stopS, stopS + 0.3, -halfW + 0.4, -0.2);
      }
    }
  }

  // ---------- meshes ----------
  _buildMeshes() {
    const pbr = (name, color, metersPerTile, extra = {}) =>
      applyWorldSpaceUv(
        new THREE.MeshStandardMaterial({ ...getPbrMaps(name), color, roughness: 1.0, ...extra }),
        metersPerTile
      );
    const paint = (color) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.62,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    const mats = {
      road: this.map.roadMat,
      kerb: pbr('concrete', 0xb9b9b4, 2.2),
      kerbWhite: pbr('concrete', 0xf1f1ec, 2.2),
      paving: pbr('paving', 0xc9c2b8, 2.4),
      grass: pbr('grass', 0x9cb868, 3.2),
      paintWhite: paint(0xe9e9e4),
      paintYellow: paint(0xe2b21c),
      rail: new THREE.MeshStandardMaterial({
        color: 0xb8bec4,
        metalness: 0.85,
        roughness: 0.42,
        side: THREE.DoubleSide,
      }),
    };
    this.materials = mats;
    for (const b of this.bufs.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
      const mesh = new THREE.Mesh(geo, mats[b.mat]);
      mesh.receiveShadow = !b.mat.startsWith('paint');
      mesh.castShadow = b.mat === 'rail';
      this.map.getChunkGroup(b.x, b.z).add(mesh);
    }
    this.bufs = null;
  }
}
