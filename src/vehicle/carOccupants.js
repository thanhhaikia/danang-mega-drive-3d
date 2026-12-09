import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Seat position of the driver per body style, for a car facing +X (left-hand drive, so -Z).
 * `x`: metres ahead of the car centre for a 4.7 m car (scaled with length); trucks sit `fromNose`
 * metres behind the front bumper instead. `hip`: seat height above the ground. `recline` in radians.
 */
export const DRIVER_OFFSETS = {
  coupe: { x: -0.3, hip: 0.36, z: -0.36, recline: 0.4 },
  sedan: { x: -0.12, hip: 0.46, z: -0.37, recline: 0.3 },
  suv: { x: -0.06, hip: 0.66, z: -0.38, recline: 0.24 },
  truck: { fromNose: 1.3, hip: 1.02, z: -0.42, recline: 0.1 },
};

export function driverClassFor(spec, dimensions) {
  if (spec.procedural === 'truck' || /k200|truck|tải/i.test(`${spec.id} ${spec.name || ''}`)) return 'truck';
  if (dimensions.y > 1.58) return 'suv';
  return dimensions.y < 1.42 ? 'coupe' : 'sedan';
}

const UP = new THREE.Vector3(0, 1, 0);
const WHEEL_CENTRE = new THREE.Vector3(0.43, 0.37, 0);
const WHEEL_TILT = 0.42; // column angle above horizontal
const WHEEL_RADIUS = 0.17;

function painted(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

function limb(a, b, r0, r1, hex) {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, dir.length(), 8, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return painted(g, hex);
}

function blob(r, sx, sy, sz, x, y, z, hex, w = 10, h = 8) {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return painted(g, hex);
}

let bustMaterial = null;
const bustCache = new Map();

/**
 * Upper-body driver (about 1,000 triangles, one material) holding a steering wheel. The origin is
 * the hip point on the seat, +X forward. `userData.arms` (hands + wheel rim) turns with the steering.
 */
export function createDriverBust(recline = 0.3, shirt = 0x1f3a5f) {
  const key = `${recline}|${shirt}`;
  let geos = bustCache.get(key);
  if (!geos) {
    const skin = 0xd9a47c;
    const lean = new THREE.Matrix4().makeRotationZ(recline);
    const body = [];
    const torso = new THREE.CylinderGeometry(0.15, 0.125, 0.46, 12, 1, false);
    torso.scale(0.74, 1, 1.12);
    torso.translate(0, 0.27, 0);
    body.push(painted(torso, shirt));
    body.push(blob(0.1, 1.05, 0.62, 2.1, 0, 0.5, 0, shirt, 8, 6));
    const neck = new THREE.CylinderGeometry(0.045, 0.05, 0.09, 8, 1, true);
    neck.translate(0.01, 0.585, 0);
    body.push(painted(neck, skin));
    body.forEach((g) => g.applyMatrix4(lean));
    // The head stays upright whatever the seat-back angle
    const neckTop = new THREE.Vector3(0.01, 0.62, 0).applyMatrix4(lean);
    body.push(blob(0.096, 1, 1.14, 0.9, neckTop.x + 0.01, neckTop.y + 0.085, 0, skin, 12, 9));
    const hair = new THREE.SphereGeometry(0.101, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hair.scale(1.02, 1.12, 0.93);
    hair.rotateZ(0.22);
    hair.translate(neckTop.x, neckTop.y + 0.095, 0);
    body.push(painted(hair, 0x15171c));
    for (const z of [-0.09, 0.09]) {
      body.push(limb(new THREE.Vector3(-0.02, 0.07, z), new THREE.Vector3(0.4, 0.1, z * 1.25), 0.075, 0.058, 0x1b1f27));
    }

    const arms = [];
    const axis = new THREE.Vector3(-Math.cos(WHEEL_TILT), Math.sin(WHEEL_TILT), 0);
    const rim = new THREE.TorusGeometry(WHEEL_RADIUS, 0.014, 6, 20);
    rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis));
    arms.push(painted(rim, 0x0c0d0f));
    const spoke = new THREE.BoxGeometry(0.02, 0.03, WHEEL_RADIUS * 2);
    spoke.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis));
    arms.push(painted(spoke, 0x0c0d0f));
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(0, 0.5, side * 0.2).applyMatrix4(lean);
      // Hands at 9 and 3 o'clock, slightly above the hub
      const hand = new THREE.Vector3(0.012, 0.03, side * WHEEL_RADIUS);
      const elbow = shoulder.clone().lerp(hand.clone().add(WHEEL_CENTRE), 0.5);
      elbow.y -= 0.1;
      elbow.z += side * 0.05;
      elbow.sub(WHEEL_CENTRE);
      shoulder.sub(WHEEL_CENTRE);
      arms.push(limb(shoulder, elbow, 0.05, 0.042, shirt));
      arms.push(limb(elbow, hand, 0.04, 0.032, skin));
      arms.push(blob(0.04, 1, 1, 1, hand.x, hand.y, hand.z, skin, 8, 6));
    }
    geos = { body: mergeGeometries(body, false), arms: mergeGeometries(arms, false), axis };
    bustCache.set(key, geos);
  }
  bustMaterial ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.35 });
  const group = new THREE.Group();
  group.name = 'driver';
  const body = new THREE.Mesh(geos.body, bustMaterial);
  const arms = new THREE.Mesh(geos.arms, bustMaterial);
  arms.position.copy(WHEEL_CENTRE);
  group.add(body, arms);
  group.userData.arms = arms;
  group.userData.axis = geos.axis;
  return group;
}

/** Turns the driver's hands, wheel and shoulders with the front wheels (`steerAngle` in radians, + = left). */
export function steerDriver(driver, steerAngle) {
  if (!driver) return;
  const turn = THREE.MathUtils.clamp(steerAngle * 1.6, -0.5, 0.5);
  driver.userData.arms.quaternion.setFromAxisAngle(driver.userData.axis, turn);
  driver.children[0].rotation.x = -turn * 0.12;
}

/** Seats `driver` in a car whose normalised holder is `holder` (+X forward, any ground offset). */
export function seatDriver(holder, driver, spec, kind = null) {
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const cls = kind || driverClassFor(spec, size);
  const o = { ...DRIVER_OFFSETS[cls], ...(spec.driverOffset || {}) };
  const x = o.fromNose != null ? box.max.x - o.fromNose : (box.min.x + box.max.x) / 2 + o.x * (size.x / 4.7);
  // Keep the head under the roof lining
  const headroom = size.y - 0.1 - o.hip;
  const scale = THREE.MathUtils.clamp(headroom / 0.8, 0.78, 1);
  const hip = Math.min(o.hip, size.y - 0.1 - 0.8 * scale);
  driver.scale.setScalar(scale);
  driver.position.set(x, box.min.y + hip, o.z * Math.min(1.1, size.z / 1.85));
  holder.add(driver);
  return driver;
}

let silhouetteGeo = null;
let silhouetteMat = null;

/** Head-and-shoulders outline (about 100 triangles, one shared material) for AI cars behind dark glass. */
export function createDriverSilhouette() {
  if (!silhouetteGeo) {
    const parts = [
      new THREE.SphereGeometry(0.1, 7, 5).translate(-0.05, 0.62, 0),
      new THREE.BoxGeometry(0.16, 0.14, 0.44).translate(-0.04, 0.44, 0),
      new THREE.BoxGeometry(0.2, 0.34, 0.34).translate(-0.01, 0.2, 0),
    ].map((g) => g.toNonIndexed());
    parts.forEach((g) => g.deleteAttribute('uv'));
    silhouetteGeo = mergeGeometries(parts, false);
    silhouetteMat = new THREE.MeshLambertMaterial({ color: 0x1c1f26 });
  }
  const mesh = new THREE.Mesh(silhouetteGeo, silhouetteMat);
  mesh.name = 'driver';
  return mesh;
}

const plateTextures = new Map();

/**
 * Sets the plate font, shrunk until `text` is at most `maxWidth` px wide, so the first and last
 * characters stay inside the border whatever the plate says. Returns the width drawn.
 */
export function fitPlateText(ctx, text, size, maxWidth) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let width;
  for (let px = size; ; px--) {
    ctx.font = `bold ${px}px "Segoe UI", Arial, sans-serif`;
    width = ctx.measureText(text).width;
    if (width <= maxWidth || px <= 12) break;
  }
  return width;
}

export function vietnamPlateTexture(text, bg = '#f8fafc', fg = '#0f172a') {
  const key = `${text}|${bg}`;
  let tex = plateTextures.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = fg;
  fitPlateText(ctx, text, 34, 222);
  ctx.fillText(text, 128, 34);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  plateTextures.set(key, tex);
  return tex;
}

/** '43A - 123.45' for cars, '43C - 123.45' for trucks; stable for a given seed. */
export function vietnamPlateNumber(seed, truck = false) {
  const n = Math.abs(Math.floor(Math.sin(seed * 91.7 + 3.1) * 1e7));
  const a = String(100 + (n % 900));
  const b = String(Math.floor(n / 900) % 100).padStart(2, '0');
  return `${truck ? '43C' : '43A'} - ${a}.${b}`;
}

const raycaster = new THREE.Raycaster();

/**
 * Front and rear Vietnamese plates as one mesh, 2 cm proud of the bumper surface found by
 * raycasting `holder` (+X forward) at `height` metres above the car's lowest point.
 */
export function attachVietnamPlates(
  holder,
  text,
  { height = 0.54, scale = 1, bg, fg, frontHeight = null, frontScale = null, groundY = null, tailLamps = null } = {}
) {
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  // `groundY`: where the tyres stand. Some scans carry stray geometry far below the car, which
  // would otherwise drag the plates underground with the bounding box
  if (groundY !== null) box.min.y = groundY;
  const inv = holder.matrixWorld.clone().invert();
  const targets = [];
  holder.traverse((o) => {
    if (o.isMesh && o.visible && o.name !== 'driver') targets.push(o);
  });
  const zMid = (box.min.z + box.max.z) / 2;
  const depthAt = (dir, y, z) => {
    // dir +1: front bumper seen from ahead of the car
    const origin = new THREE.Vector3(dir > 0 ? box.max.x + 1 : box.min.x - 1, box.min.y + y, z);
    raycaster.set(origin.applyMatrix4(holder.matrixWorld), new THREE.Vector3(-dir, 0, 0).transformDirection(holder.matrixWorld));
    raycaster.far = 2.2;
    const hit = raycaster.intersectObjects(targets, false)[0];
    return hit ? hit.point.applyMatrix4(inv).x : null;
  };
  // Rays across the plate at its top, middle and bottom, middle value: a tow hook or badge in the centre would otherwise
  // leave the plate hanging in the air in front of the bumper
  const surface = (dir, y, halfW, halfH) => {
    const hits = [];
    for (const dy of [-halfH, 0, halfH]) {
      for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const x = depthAt(dir, y + dy, zMid + k * halfW);
        if (x != null) hits.push(x);
      }
    }
    if (!hits.length) return dir > 0 ? box.max.x : box.min.x;
    hits.sort((a, b) => a - b);
    const mid = hits[hits.length >> 1];
    // In front of every part of the bumper under the plate, or its edges sink into a curved one;
    // but no more than 6 cm past the middle value
    const outer = dir > 0 ? hits[hits.length - 1] : hits[0];
    return Math.abs(outer - mid) <= 0.06 ? outer : mid + dir * 0.06;
  };
  const parts = [];
  for (const dir of [1, -1]) {
    const k = dir > 0 ? (frontScale ?? scale) : scale;
    const w = 0.47 * k;
    const h = 0.115 * k;
    const y = dir > 0 ? (frontHeight ?? Math.min(height, 0.46)) : height;
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY((dir * Math.PI) / 2);
    g.translate(surface(dir, y, w * 0.5, h * 0.5) + dir * 0.02, box.min.y + y, zMid);
    parts.push(g);
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(parts, false),
    new THREE.MeshBasicMaterial({
      map: vietnamPlateTexture(text, bg, fg),
      // Wins the depth test against a plate baked into the body texture right behind it
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  mesh.name = 'vn-plate';
  holder.add(mesh);
  if (tailLamps) {
    // Lit lenses over tail lamps the model only has as dark paint: `y` above the ground, `z` off centre
    const lenses = [-1, 1].map((side) => {
      const z = zMid + side * tailLamps.z;
      const g = new THREE.PlaneGeometry(tailLamps.w, tailLamps.h);
      g.rotateY(-Math.PI / 2);
      g.translate((depthAt(-1, tailLamps.y, z) ?? box.min.x) - 0.012, box.min.y + tailLamps.y, z);
      return g;
    });
    const lamps = new THREE.Mesh(mergeGeometries(lenses, false), new THREE.MeshBasicMaterial({ color: 0xff2414 }));
    lamps.name = 'vn-tail-lamps';
    holder.add(lamps);
  }
  return mesh;
}
