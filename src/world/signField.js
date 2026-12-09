import * as THREE from 'three';

const GRID = 16;
const NEAR = 45; // signs counted as "near" on the QA HUD
const TEST_RADIUS = 12; // only signs this close to the player are tested against the chassis box
const BREAK_SPEED = 12 / 3.6; // m/s: from here up the sign is knocked over
const LEAN_ANGLE = 0.3; // below BREAK_SPEED the post only leans out of the way and springs back
const FULL_LOSS_SPEED = 15 / 3.6; // m/s: from here up the car loses the full 13 %
const RESTORE_DIST = 180;
const FALL_ANGLE = 1.42;

const tileOffset = (tile) => [(tile % 4) / 4, -Math.floor(tile / 4) / 4];

/** Sign face (front + grey back) on a galvanised post, built around the origin; the printed face looks along -Z. */
function signGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const part = [];
  const idx = [];
  const quad = (cx, cy, cz, rx, rz, nx, nz, hw, hh, u0, v0, du, dv, p) => {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(cx + rx * hw * a, cy + hh * b, cz + rz * hw * a);
      nor.push(nx, 0, nz);
      uv.push(u0 + (a + 1) * 0.5 * du, v0 + (b + 1) * 0.5 * dv);
      part.push(p);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // Faces use atlas tile 0 and are shifted to their own tile per instance
  quad(0, 2.35, 0.04, -1, 0, 0, -1, 0.36, 0.36, 0, 0.75, 0.25, 0.25, 0);
  quad(0, 2.35, 0.025, 1, 0, 0, 1, 0.36, 0.36, 0, 0.75, 0.25, 0.25, 1);
  for (const [px, pz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    quad(px * 0.035, 1.3, pz * 0.035, pz, -px, px, pz, 0.035, 1.3, 0.75, 0.25, 0.25, 0.25, 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  geo.setIndex(idx);
  return geo;
}

/**
 * Roadside traffic signs: one InstancedMesh per cell sharing one geometry and one atlas material.
 * Signs are not rigid bodies. Those within 45 m of the player are tested against the car: only those
 * within 12 m are tested against the car's oriented box: from 12 km/h up a sign is knocked flat and
 * the car loses 3–13 % of its speed; slower than that the post leans, shakes and springs back, and
 * the car is never stopped.
 */
export class SignField {
  constructor(group, cells, atlas, tiles) {
    this.signs = []; // { x, z, yaw, mesh, index, down, angle, fallX, fallZ }
    this.grid = new Map();
    this.falling = [];
    this.downed = new Set();
    this.leaning = new Set();
    this.clock = 0;
    this.nearCount = 0;
    this.meshes = [];
    this.onHit = null;

    const material = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.5, roughness: 0.55, metalness: 0.1 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute float aPart;\nattribute vec4 aTile;\n' +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n\tvMapUv += aPart < 0.5 ? aTile.xy : aPart < 1.5 ? aTile.zw : vec2(0.0);'
        );
    };
    const geometry = signGeometry();
    this.dummy = new THREE.Object3D();
    this.tilt = new THREE.Quaternion();
    this.axis = new THREE.Vector3();

    for (const list of cells) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      const tileAttr = new Float32Array(list.length * 4);
      let cx = 0;
      let cz = 0;
      list.forEach((s, i) => {
        cx += s.x / list.length;
        cz += s.z / list.length;
        const sign = { x: s.x, z: s.z, yaw: Math.atan2(-s.fx, -s.fz), mesh, index: i, down: false, angle: 0, fallX: 0, fallZ: 0 };
        this.signs.push(sign);
        const key = `${Math.floor(s.x / GRID)},${Math.floor(s.z / GRID)}`;
        const bucket = this.grid.get(key);
        if (bucket) bucket.push(sign);
        else this.grid.set(key, [sign]);
        this._place(sign);
        const tile = tiles[s.kind];
        tileAttr.set([...tileOffset(tile.front), ...tileOffset(tile.back)], i * 4);
      });
      mesh.geometry = geometry.clone();
      mesh.geometry.setAttribute('aTile', new THREE.InstancedBufferAttribute(tileAttr, 4));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.cx = cx;
      mesh.userData.cz = cz;
      mesh.userData.range = 220; // signs are small: drop them well before trees and lamps
      group.add(mesh);
      this.meshes.push(mesh);
    }
  }

  get downCount() {
    return this.downed.size;
  }

  _place(sign) {
    const d = this.dummy;
    d.position.set(sign.x, 0, sign.z);
    d.quaternion.setFromAxisAngle(this.axis.set(0, 1, 0), sign.yaw);
    if (sign.angle > 0) {
      // Tip the post over its foot towards (fallX, fallZ)
      this.tilt.setFromAxisAngle(this.axis.set(sign.fallZ, 0, -sign.fallX), sign.angle);
      d.quaternion.premultiply(this.tilt);
    }
    d.updateMatrix();
    sign.mesh.setMatrixAt(sign.index, d.matrix);
    sign.mesh.instanceMatrix.needsUpdate = true;
  }

  _knock(sign, dirX, dirZ) {
    sign.down = true;
    sign.fallX = dirX;
    sign.fallZ = dirZ;
    this.downed.add(sign);
    this.falling.push(sign);
  }

  /** Tests the player's chassis box against nearby posts and animates falling signs. */
  update(dt, chassisBody, halfLength = 2.3, halfWidth = 1.0) {
    const p = chassisBody.position;
    const v = chassisBody.velocity;
    const q = chassisBody.quaternion;
    // Chassis X axis on the ground plane
    let fx = 1 - 2 * (q.y * q.y + q.z * q.z);
    let fz = 2 * (q.x * q.z - q.w * q.y);
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;

    let near = 0;
    const gx = Math.floor(p.x / GRID);
    const gz = Math.floor(p.z / GRID);
    const reach = Math.ceil(NEAR / GRID);
    for (let i = gx - reach; i <= gx + reach; i++) {
      for (let j = gz - reach; j <= gz + reach; j++) {
        const bucket = this.grid.get(`${i},${j}`);
        if (!bucket) continue;
        for (const sign of bucket) {
          const dx = sign.x - p.x;
          const dz = sign.z - p.z;
          if (dx * dx + dz * dz > NEAR * NEAR) continue;
          near++;
          if (sign.down || p.y > 2.6 || dx * dx + dz * dz > TEST_RADIUS * TEST_RADIUS) continue;
          const along = dx * fx + dz * fz;
          const across = -dx * fz + dz * fx;
          if (Math.abs(along) >= halfLength + 0.06 || Math.abs(across) >= halfWidth + 0.06) continue;

          const speed = Math.hypot(v.x, v.z);
          if (speed >= BREAK_SPEED) {
            this.leaning.delete(sign);
          sign.touched = 0;
          sign.lean = 0;
            this._knock(sign, v.x / speed, v.z / speed);
            const keep = 0.97 - 0.1 * Math.min(1, speed / FULL_LOSS_SPEED);
            v.x *= keep;
            v.z *= keep;
            this.onHit?.(speed, true);
            continue;
          }
          // Light touch: the post gives way without holding the car
          if (!sign.touched) {
            const out = Math.hypot(dx, dz) || 1;
            sign.fallX = speed > 0.2 ? v.x / speed : dx / out;
            sign.fallZ = speed > 0.2 ? v.z / speed : dz / out;
            v.x *= 0.97;
            v.z *= 0.97;
            this.leaning.add(sign);
            this.onHit?.(speed, false);
          }
          sign.touched = 2;
        }
      }
    }
    this.nearCount = near;

    this.clock += dt;
    for (const sign of this.leaning) {
      // touched counts down from 2: still under the car this frame, then released
      sign.touched = Math.max(0, (sign.touched || 0) - 1);
      const target = sign.touched ? LEAN_ANGLE : 0;
      sign.lean = (sign.lean || 0) + (target - (sign.lean || 0)) * Math.min(1, dt * 9);
      sign.angle = Math.max(0, sign.lean + Math.sin(this.clock * 38) * 0.05 * (sign.lean / LEAN_ANGLE));
      if (!sign.touched && sign.lean < 0.01) {
        sign.lean = 0;
        sign.angle = 0;
        this.leaning.delete(sign);
      }
      this._place(sign);
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const sign = this.falling[i];
      sign.angle = Math.min(FALL_ANGLE, sign.angle + dt * 5.5);
      this._place(sign);
      if (sign.angle >= FALL_ANGLE) this.falling.splice(i, 1);
    }
    // Signs stand up again once the player is far away
    for (const sign of this.downed) {
      if (Math.abs(sign.x - p.x) < RESTORE_DIST && Math.abs(sign.z - p.z) < RESTORE_DIST) continue;
      if (this.falling.includes(sign)) continue;
      sign.down = false;
      sign.touched = 0;
      sign.lean = 0;
      sign.angle = 0;
      this._place(sign);
      this.downed.delete(sign);
    }
  }
}
