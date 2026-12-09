import { getHanRiverEdges } from '../world/mergedMapBuilder.js';

const SNAP = 1.5; // road ends closer than this are one junction
const MAX_SNAP_DIST = 150;
const MIN_SPACING = 16;
const BRIDGE_GAP_WEIGHT = 3; // cost per metre of a straight bridge run, against 1 on a main street

class MinHeap {
  constructor() {
    this.items = [];
  }
  push(cost, node) {
    const a = this.items;
    a.push([cost, node]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

/**
 * Turns the coarse traffic loops (a handful of landmarks joined by straight lines, which cut
 * through city blocks) into routes that follow the real street network.
 */
export class TrafficRoutes {
  /** `isBlocked(x, z)` tells whether a spot is inside a house, tree or pole. */
  constructor(net, isBlocked = () => false) {
    this.isBlocked = isBlocked;
    this.blockedLegs = 0;
    this.nodes = []; // { x, z, halfW, paired, rank, edges: [[node, cost]] }
    const byKey = new Map();
    const nodeAt = (x, z, road) => {
      const key = `${Math.round(x / SNAP)},${Math.round(z / SNAP)}`;
      let id = byKey.get(key);
      if (id === undefined) {
        id = this.nodes.length;
        byKey.set(key, id);
        this.nodes.push({ x, z, halfW: road.halfW, paired: Boolean(road.paired), rank: road.rank, edges: [], back: [] });
      } else if (road.rank > this.nodes[id].rank) {
        Object.assign(this.nodes[id], { halfW: road.halfW, paired: Boolean(road.paired), rank: road.rank });
      }
      return id;
    };
    for (const road of net.roads) {
      if (road.rank < 1 || !road.pts || road.pts.length < 2) continue;
      // Wide streets are cheaper per metre so through traffic keeps to the main roads
      const weight = road.rank >= 3 ? 1 : road.rank === 2 ? 1.35 : 2.4;
      let prev = nodeAt(road.pts[0][0], road.pts[0][1], road);
      for (let i = 1; i < road.pts.length; i++) {
        const cur = nodeAt(road.pts[i][0], road.pts[i][1], road);
        if (cur === prev) continue;
        const a = this.nodes[prev];
        const b = this.nodes[cur];
        const cost = Math.hypot(b.x - a.x, b.z - a.z) * weight;
        a.edges.push([cur, cost]);
        b.back.push([prev, cost]);
        // Each carriageway of a divided road is one-way
        if (!road.paired) {
          b.edges.push([prev, cost]);
          a.back.push([cur, cost]);
        }
        prev = cur;
      }
    }
  }

  _nearest(x, z, minRank) {
    let best = -1;
    let bestD = MAX_SNAP_DIST;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.rank < minRank || n.edges.length === 0) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  _nearestReachable(from, x, z, maxDist = 80) {
    const { dist } = this._search(from, -1);
    let best = -1;
    let bestD = maxDist;
    for (const id of dist.keys()) {
      const n = this.nodes[id];
      const d = Math.hypot(n.x - x, n.z - z);
      if (n.rank >= 2 && d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  /** Dijkstra from `from` along `edges` (or `back` for "who can reach me"). */
  _search(from, to, dir = 'edges') {
    const dist = new Map([[from, 0]]);
    const prev = new Map();
    const heap = new MinHeap();
    heap.push(0, from);
    while (heap.size) {
      const [cost, node] = heap.pop();
      if (node === to) break;
      if (cost > dist.get(node)) continue;
      for (const [next, w] of this.nodes[node][dir]) {
        const c = cost + w;
        if (c < (dist.get(next) ?? Infinity)) {
          dist.set(next, c);
          prev.set(next, node);
          heap.push(c, next);
        }
      }
    }
    return { dist, prev };
  }

  _trace(prev, from, to) {
    const path = [to];
    while (path[0] !== from) path.unshift(prev.get(path[0]));
    return path;
  }

  _path(from, to) {
    if (from === to) return [from];
    const { prev } = this._search(from, to);
    return prev.has(to) ? this._trace(prev, from, to) : null;
  }

  /**
   * Leg across the Han river: streets to the bridge head, straight over the deck, streets again.
   * The bridge heads are the bank nodes nearest the landmark line whose connection is clear.
   */
  _bridge(from, to, ax, az, bx, bz, len) {
    let enter = null;
    let exit = null;
    for (let d = 0; d <= len; d += 4) {
      const x = ax + ((bx - ax) * d) / len;
      const z = az + ((bz - az) * d) / len;
      const [west, east] = getHanRiverEdges(z);
      if (x > west && x < east) {
        if (!enter) enter = [x, z];
        exit = [x, z];
      }
    }
    if (!enter) return null;
    const fwd = this._search(from, -1);
    const back = this._search(to, -1, 'back');
    const near = (dist, [x, z]) => {
      const list = [];
      for (const id of dist.keys()) {
        const n = this.nodes[id];
        const d = Math.hypot(n.x - x, n.z - z);
        if (d < 200 && n.rank >= 2) list.push([d, id]);
      }
      return list.sort((p, q) => p[0] - q[0]).slice(0, 30);
    };
    let best = null;
    for (const [du, u] of near(fwd.dist, enter)) {
      for (const [dv, v] of near(back.dist, exit)) {
        const p = this.nodes[u];
        const q = this.nodes[v];
        const gap = Math.hypot(q.x - p.x, q.z - p.z);
        // The straight run is off the street network: the street is followed as far as it goes,
        // so the deck starts at the bridge head and not out on the median of the approach road
        const score = du + dv + BRIDGE_GAP_WEIGHT * gap;
        if (best && score >= best[0]) continue;
        let clear = true;
        for (let d = 2; clear && d < gap; d += 2) clear = !this.isBlocked(p.x + ((q.x - p.x) * d) / gap, p.z + ((q.z - p.z) * d) / gap);
        if (clear) best = [score, u, v, gap];
      }
    }
    if (!best) return null;
    const [, u, v, gap] = best;
    const point = (id) => [this.nodes[id].x, this.nodes[id].z, this.nodes[id].halfW, this.nodes[id].paired];
    const out = this._trace(fwd.prev, from, u).map(point);
    const p = this.nodes[u];
    const q = this.nodes[v];
    // Evenly spaced deck points so vehicles hold a straight line across
    const steps = Math.ceil(gap / 60);
    for (let k = 1; k < steps; k++) out.push([p.x + ((q.x - p.x) * k) / steps, p.z + ((q.z - p.z) * k) / steps, 6, false]);
    out.push(...this._trace(back.prev, to, v).reverse().slice(0, -1).map(point));
    return out;
  }

  /**
   * Closed route through the loop's landmarks in the given order: [[x, z, halfW, paired], ...].
   * Legs the street data cannot connect (the Han river bridges are missing from it) are driven
   * straight between the two landmarks; `this.blockedLegs` counts those that touch an obstacle.
   */
  route(loop) {
    const stops = loop.map(([x, z]) => {
      const main = this._nearest(x, z, 2);
      return main >= 0 ? main : this._nearest(x, z, 1);
    });
    const pts = [];
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      let leg = stops[i] >= 0 && stops[j] >= 0 ? this._path(stops[i], stops[j]) : null;
      if (!leg && stops[i] >= 0 && j !== 0) {
        // The landmark's nearest node can sit on the other carriageway of a divided road, which
        // this direction never reaches: the leg ends at the nearest node it does reach instead
        const alt = this._nearestReachable(stops[i], loop[j][0], loop[j][1]);
        if (alt >= 0) {
          stops[j] = alt;
          leg = this._path(stops[i], alt);
        }
      }
      if (leg) {
        for (const id of leg.slice(0, -1)) {
          const n = this.nodes[id];
          pts.push([n.x, n.z, n.halfW, n.paired]);
        }
        continue;
      }
      const [ax, az] = loop[i];
      const [bx, bz] = loop[j];
      const len = Math.hypot(bx - ax, bz - az);
      const bridged = stops[i] >= 0 && stops[j] >= 0 ? this._bridge(stops[i], stops[j], ax, az, bx, bz, len) : null;
      if (bridged) {
        pts.push(...bridged);
        continue;
      }
      let clear = true;
      for (let d = 0; clear && d <= len; d += 2) clear = !this.isBlocked(ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len);
      if (!clear) this.blockedLegs++;
      const steps = Math.ceil(len / 60);
      for (let k = 0; k < steps; k++) pts.push([ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps, 6, false]);
    }
    const out = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_SPACING) continue;
      out.push(p);
    }
    while (out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < MIN_SPACING) out.pop();
    return out;
  }
}
