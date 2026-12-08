import * as CANNON from 'cannon-es';

const CELL = 48;

/**
 * Static box colliders for dense street detail (houses, kerbs, tree trunks, poles).
 * Only the cells around the player are in the physics world at any time.
 */
export class ProximityColliders {
  constructor(world, material) {
    this.world = world;
    this.material = material;
    this.cells = new Map();
    this.active = new Map();
    this.lastX = Infinity;
    this.lastZ = Infinity;
  }

  /** Box of half extents (hx, hy, hz) standing on `y0`, its local X axis turned by `yaw` about Y. */
  add(x, z, yaw, hx, hy, hz, group, y0 = 0) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = { boxes: [], bodies: null }));
    cell.boxes.push(x, y0 + hy, z, yaw, hx, hy, hz, group);
  }

  _bodies(cell) {
    if (cell.bodies) return cell.bodies;
    cell.bodies = [];
    const b = cell.boxes;
    for (let i = 0; i < b.length; i += 8) {
      const body = new CANNON.Body({
        mass: 0,
        material: this.material,
        collisionFilterGroup: b[i + 7],
        collisionFilterMask: -1,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(b[i + 4], b[i + 5], b[i + 6])));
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
