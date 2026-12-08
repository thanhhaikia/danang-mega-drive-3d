import * as CANNON from 'cannon-es';

const CELL = 48;
const WALL_CELL = 16;
const STRIDE = 9;
const WALL_GROUP = 8;

/** Box whose two long top edges (along local X) are chamfered, so wheels and bumpers ride up a kerb. */
function bevelledSlab(hx, hy, hz, bevel) {
  const c = Math.min(bevel, hz * 0.8);
  const drop = Math.min(hy * 2 * 0.65, c * 0.7);
  const section = [
    [-hy, -hz],
    [-hy, hz],
    [hy - drop, hz],
    [hy, hz - c],
    [hy, -hz + c],
    [hy - drop, -hz],
  ];
  const vertices = [];
  for (const x of [-hx, hx]) for (const [y, z] of section) vertices.push(new CANNON.Vec3(x, y, z));
  const faces = [
    [0, 1, 2, 3, 4, 5], // -X cap
    [11, 10, 9, 8, 7, 6], // +X cap
  ];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    faces.push([i + 6, j + 6, j, i]);
  }
  return new CANNON.ConvexPolyhedron({ vertices, faces });
}

/**
 * Static colliders for dense street detail (houses, kerbs, tree trunks, poles).
 * Only the cells around the player are in the physics world at any time; a finer grid of the
 * solid (WALL) footprints answers "is this spot inside something" for spawning and AI steering.
 */
export class ProximityColliders {
  constructor(world, material) {
    this.world = world;
    this.material = material;
    this.cells = new Map();
    this.active = new Map();
    this.lastX = Infinity;
    this.lastZ = Infinity;
    this.walls = []; // flat [x, z, cos, sin, hx, hz] per solid footprint
    this.wallGrid = new Map();
  }

  /**
   * Box of half extents (hx, hy, hz) standing on `y0`, its local X axis turned by `yaw` about Y.
   * `bevel` > 0 chamfers the long top edges by that many metres.
   */
  add(x, z, yaw, hx, hy, hz, group, y0 = 0, bevel = 0) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = { boxes: [], bodies: null }));
    cell.boxes.push(x, y0 + hy, z, yaw, hx, hy, hz, group, bevel);
    if (group !== WALL_GROUP) return;

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const index = this.walls.length / 6;
    this.walls.push(x, z, cos, sin, hx, hz);
    const ex = Math.abs(cos) * hx + Math.abs(sin) * hz;
    const ez = Math.abs(sin) * hx + Math.abs(cos) * hz;
    this._index(index, x, z, ex, ez);
  }

  /** Thin obstacle (sign post) that blocks spawning but is not a rigid body. */
  addFootprint(x, z, r) {
    const index = this.walls.length / 6;
    this.walls.push(x, z, 1, 0, r, r);
    this._index(index, x, z, r, r);
  }

  _index(index, x, z, ex, ez) {
    for (let i = Math.floor((x - ex) / WALL_CELL); i <= Math.floor((x + ex) / WALL_CELL); i++) {
      for (let j = Math.floor((z - ez) / WALL_CELL); j <= Math.floor((z + ez) / WALL_CELL); j++) {
        const k = `${i},${j}`;
        const list = this.wallGrid.get(k);
        if (list) list.push(index);
        else this.wallGrid.set(k, [index]);
      }
    }
  }

  /** True when a circle of radius `r` at (x, z) overlaps a house, trunk, pole, lamp or guardrail. */
  wallHit(x, z, r = 0) {
    const w = this.walls;
    for (let i = Math.floor((x - r) / WALL_CELL); i <= Math.floor((x + r) / WALL_CELL); i++) {
      for (let j = Math.floor((z - r) / WALL_CELL); j <= Math.floor((z + r) / WALL_CELL); j++) {
        const list = this.wallGrid.get(`${i},${j}`);
        if (!list) continue;
        for (const index of list) {
          const o = index * 6;
          const dx = x - w[o];
          const dz = z - w[o + 1];
          // Into the box frame: local X = (cos, -sin), local Z = (sin, cos)
          const lx = dx * w[o + 2] - dz * w[o + 3];
          const lz = dx * w[o + 3] + dz * w[o + 2];
          const qx = Math.max(0, Math.abs(lx) - w[o + 4]);
          const qz = Math.max(0, Math.abs(lz) - w[o + 5]);
          if (qx * qx + qz * qz <= r * r) return true;
        }
      }
    }
    return false;
  }

  _bodies(cell) {
    if (cell.bodies) return cell.bodies;
    cell.bodies = [];
    const b = cell.boxes;
    for (let i = 0; i < b.length; i += STRIDE) {
      const body = new CANNON.Body({
        mass: 0,
        material: this.material,
        collisionFilterGroup: b[i + 7],
        collisionFilterMask: -1,
      });
      body.addShape(
        b[i + 8] > 0
          ? bevelledSlab(b[i + 4], b[i + 5], b[i + 6], b[i + 8])
          : new CANNON.Box(new CANNON.Vec3(b[i + 4], b[i + 5], b[i + 6]))
      );
      body.position.set(b[i], b[i + 1], b[i + 2]);
      body.quaternion.setFromEuler(0, b[i + 3], 0);
      cell.bodies.push(body);
    }
    return cell.bodies;
  }

  update(pos, radius = 2) {
    if (Math.abs(pos.x - this.lastX) < 8 && Math.abs(pos.z - this.lastZ) < 8) return;
    this.lastX = pos.x;
    this.lastZ = pos.z;
    const cx = Math.floor(pos.x / CELL);
    const cz = Math.floor(pos.z / CELL);
    const wanted = new Set();
    for (let i = cx - radius; i <= cx + radius; i++) {
      for (let j = cz - radius; j <= cz + radius; j++) wanted.add(`${i},${j}`);
    }
    for (const [key, cell] of this.active) {
      if (wanted.has(key)) continue;
      for (const body of cell.bodies) this.world.removeBody(body);
      this.active.delete(key);
    }
    for (const key of wanted) {
      const cell = this.cells.get(key);
      if (!cell || this.active.has(key)) continue;
      for (const body of this._bodies(cell)) this.world.addBody(body);
      this.active.set(key, cell);
    }
  }
}
