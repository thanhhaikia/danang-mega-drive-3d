import * as CANNON from 'cannon-es';

const CELL = 24;
const MAX_SPAN = 6; // statics wider than this many cells are tested against every moving body
const OFFSET = 32768;

/**
 * Broadphase for a world of a few moving bodies among thousands of static ones.
 * Static bodies live in a uniform XZ grid and are never tested against each other; each moving
 * body is only paired with the statics in the cells under it and with the other moving bodies.
 */
export class GridBroadphase extends CANNON.Broadphase {
  constructor(world) {
    super();
    this.useBoundingBoxes = true;
    this.grid = new Map();
    this.entries = new Map(); // static body -> { cells, large, px, py, pz, qx, qy, qz, qw, seen }
    this.large = [];
    this.moving = [];
    this.pass = 0;
    this.stamp = 0;
    if (world) this.setWorld(world);
  }

  setWorld(world) {
    this.world = world;
  }

  _unindex(body, entry) {
    if (entry.large) {
      const i = this.large.indexOf(body);
      if (i >= 0) this.large.splice(i, 1);
    } else {
      for (const key of entry.cells) {
        const list = this.grid.get(key);
        const i = list.indexOf(body);
        if (i >= 0) list.splice(i, 1);
        if (!list.length) this.grid.delete(key);
      }
    }
  }

  _index(body, entry) {
    body.updateAABB();
    const { lowerBound: lo, upperBound: hi } = body.aabb;
    const i0 = Math.floor(lo.x / CELL);
    const i1 = Math.floor(hi.x / CELL);
    const j0 = Math.floor(lo.z / CELL);
    const j1 = Math.floor(hi.z / CELL);
    entry.cells.length = 0;
    entry.large = !(i1 - i0 < MAX_SPAN && j1 - j0 < MAX_SPAN); // also true for infinite planes (NaN)
    if (entry.large) {
      this.large.push(body);
    } else {
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const key = (i + OFFSET) * 65536 + (j + OFFSET);
          const list = this.grid.get(key);
          if (list) list.push(body);
          else this.grid.set(key, [body]);
          entry.cells.push(key);
        }
      }
    }
    const p = body.position;
    const q = body.quaternion;
    entry.px = p.x;
    entry.py = p.y;
    entry.pz = p.z;
    entry.qx = q.x;
    entry.qy = q.y;
    entry.qz = q.z;
    entry.qw = q.w;
  }

  /** Brings the grid in line with the world: new, moved and removed static bodies. */
  _sync(world) {
    const pass = ++this.pass;
    const moving = this.moving;
    moving.length = 0;
    for (const body of world.bodies) {
      if (body.type !== CANNON.Body.STATIC) {
        if (body.aabbNeedsUpdate) body.updateAABB();
        moving.push(body);
        continue;
      }
      let entry = this.entries.get(body);
      const p = body.position;
      const q = body.quaternion;
      if (!entry) {
        entry = { cells: [], large: false, seen: pass };
        this.entries.set(body, entry);
        this._index(body, entry);
      } else if (
        entry.px !== p.x || entry.py !== p.y || entry.pz !== p.z ||
        entry.qx !== q.x || entry.qy !== q.y || entry.qz !== q.z || entry.qw !== q.w
      ) {
        this._unindex(body, entry);
        this._index(body, entry);
      }
      entry.seen = pass;
    }
    if (this.entries.size + moving.length !== world.bodies.length) {
      for (const [body, entry] of this.entries) {
        if (entry.seen === pass) continue;
        this._unindex(body, entry);
        this.entries.delete(body);
      }
    }
  }

  /** Calls `visit(staticBody)` once for every indexed static whose cells touch the AABB. */
  _statics(aabb, visit) {
    const stamp = ++this.stamp;
    for (const body of this.large) visit(body);
    const i0 = Math.floor(aabb.lowerBound.x / CELL);
    const i1 = Math.floor(aabb.upperBound.x / CELL);
    const j0 = Math.floor(aabb.lowerBound.z / CELL);
    const j1 = Math.floor(aabb.upperBound.z / CELL);
    if (!((i1 - i0 + 1) * (j1 - j0 + 1) < 4096)) {
      for (const body of this.entries.keys()) visit(body);
      return;
    }
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.grid.get((i + OFFSET) * 65536 + (j + OFFSET));
        if (!list) continue;
        for (const body of list) {
          if (body._gridStamp === stamp) continue;
          body._gridStamp = stamp;
          visit(body);
        }
      }
    }
  }

  collisionPairs(world, pairs1, pairs2) {
    this._sync(world);
    const moving = this.moving;
    for (let a = 0; a < moving.length; a++) {
      const bi = moving[a];
      for (let b = a + 1; b < moving.length; b++) {
        const bj = moving[b];
        if (this.needBroadphaseCollision(bi, bj) && bi.aabb.overlaps(bj.aabb)) {
          pairs1.push(bi);
          pairs2.push(bj);
        }
      }
      if (bi.sleepState === CANNON.Body.SLEEPING || bi.type === CANNON.Body.KINEMATIC) continue;
      this._statics(bi.aabb, (bj) => {
        if (!this.needBroadphaseCollision(bi, bj)) return;
        if (bj.aabbNeedsUpdate) bj.updateAABB();
        if (bi.aabb.overlaps(bj.aabb)) {
          pairs1.push(bi);
          pairs2.push(bj);
        }
      });
    }
  }

  aabbQuery(world, aabb, result = []) {
    // Rays are cast many times per step; the grid only needs a new look when bodies came or went
    if (world.bodies.length !== this.entries.size + this.moving.length) this._sync(world);
    for (const body of this.moving) {
      if (body.aabbNeedsUpdate) body.updateAABB();
      if (body.aabb.overlaps(aabb)) result.push(body);
    }
    this._statics(aabb, (body) => {
      if (body.aabbNeedsUpdate) body.updateAABB();
      if (body.aabb.overlaps(aabb)) result.push(body);
    });
    return result;
  }
}
