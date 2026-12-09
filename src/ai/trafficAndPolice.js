import { attachVietnamPlates, fitPlateText, createDriverSilhouette, seatDriver, vietnamPlateNumber } from '../vehicle/carOccupants.js';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  COLLISION_GROUPS,
  DEOLE_WAYPOINTS,
  GARAGE_NORTH_POS,
  GARAGE_POS,
  getHanRiverEdges,
  SONG_HAN_PIVOT,
  WATER_LEVEL,
} from '../world/mergedMapBuilder.js';
import {
  createCarDriverFigure,
  createVietnameseScooterMesh,
} from '../vehicle/vietnamScooters.js';
import {
  buildNormalizedCarInstance,
  optimizeCarHolder,
  AI_CAR_LOD,
  POLICE_CAR_LOD,
  CAR_BRANDS,
  loadCarGltf,
  loadCarModelForSpec,
} from '../vehicle/carCatalog.js';
import { TrafficRoutes } from './trafficRoutes.js';

const AI_SOLID_RADIUS = 70; // AI vehicles collide with houses/trees/poles this close to the player
const STUCK_SPEED = 1.5 / 3.6;
const STUCK_TIME = 4.5;
const GATE_CELL = 40;
const GATE_BRAKE_M = 16; // AI starts braking for a stop line this far out
const SWING_HALF_SPAN = 41; // Cầu Sông Hàn swing span, measured from its pivot
const SWING_WAIT_OUTER = 78; // vehicles heading for the span hold inside this radius

// The Cầu Rồng legs run on the deck's own centreline, (-365, 6.2) to (435, -20.3): the dragon's
// plinths stand in the median between the two directions.
// Real Đà Nẵng GPS traffic loops + QL1A Núi Thành two-way highway corridor
const TRAFFIC_LOOPS = [
  // 0: Cầu Rồng <-> Trần Hưng Đạo <-> Cầu Sông Hàn <-> Bạch Đằng
  [
    [-365, 6.2],
    [435, -20.3],
    [265, -1264],
    [-325, -1188],
  ],
  // 1: Cầu Rồng <-> Võ Văn Kiệt <-> Võ Nguyên Giáp (Mỹ Khê) <-> Phạm Văn Đồng <-> Cầu Sông Hàn <-> Bạch Đằng
  [
    [-365, 6.2],
    [435, -20.3],
    [1860, -88],
    [1835, -1030],
    [262, -1266],
    [-325, -1188],
  ],
  // 2: Cầu Trần Thị Lý <-> Nguyễn Văn Thoại <-> Võ Nguyên Giáp <-> Võ Văn Kiệt <-> Cầu Rồng <-> Đường 2 Tháng 9
  [
    [-165, 1254],
    [665, 1136],
    [2210, 960],
    [1865, -88],
    [435, -20.3],
    [-365, 6.2],
    [-465, 680],
  ],
  // 3: Trục Nguyễn Văn Linh (Sân bay <-> Cầu Rồng <-> Hải Châu)
  [
    [-1360, 50],
    [-370, 12],
    [-345, -1180],
    [-940, -1105],
  ],
  // 4: Cung Đèo Bán Đảo Sơn Trà – Hoàng Sa (truck & touge loop)
  [
    ...DEOLE_WAYPOINTS.map((p) => [p.x, p.z]),
    [1840, -1760],
    [1860, -1030],
  ],
  // 5: Bạch Đằng <-> Trung Tâm Hành Chính <-> Lê Duẩn
  [
    [-330, -1690],
    [-325, -1188],
    [-375, -260],
    [-610, -580],
  ],
  // 6: QL1A Núi Thành – Nhà Nghỉ Thanh Thảo Two-Way Divided Highway
  [
    [-1495, 1856.0],
    [-325, 1856.0],
    [-325, 1844.0],
    [-1495, 1844.0],
  ],
];

// QL1A lanes, metres to the right of the traffic loop line of each carriageway
// Pursuit: centre-to-centre gap a cruiser keeps behind a car that stands still
export const SPAWN_CLEAR_RADIUS = 4;
const CSGT_STOP_GAP = 8;
const CSGT_BRAKE = 6; // m/s²
const CSGT_QUEUE_GAP = 7; // between two cruisers, centre to centre
const CSGT_QUEUE_LANE = 2.6; // half-width of the path a cruiser has to find clear
const CSGT_PIT_CLOSING = 4; // m/s
const CSGT_STANDING_SPEED = 1.5; // m/s
// Cầu Trần Thị Lý deck centre line between the two ramps, and lane centres right of it
const TTL_DECK = { ax: -160, az: 1254, bx: 665, bz: 1137, halfW: 13 };
const TTL_CAR_LANE = 4.6;
const TTL_MOTO_LANE = 9.4;
function onTranThiLyDeck(x, z) {
  const { ax, az, bx, bz, halfW } = TTL_DECK;
  const len = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  const t = (x - ax) * dx + (z - az) * dz;
  return t >= 0 && t <= len && Math.abs((x - ax) * -dz + (z - az) * dx) < halfW;
}
const QL1A_TURN_LEG = 200; // the short legs joining the two QL1A carriageways at the loop ends
const HW_LEFT_LANE = -3.2;
const HW_RIGHT_LANE = 0.9;
const HW_MOTO_LANE = 5.0;

let sharedSedanBodyGeo = null;
let sharedSedanCabinGeo = null;
let sharedWheelTireGeo = null;
let sharedWheelRimGeo = null;
let cachedCsgtSideTex = null;
let cachedCsgtHoodTex = null;
let cachedStrobeGlowTex = null;

function getStrobeGlowTexture() {
  if (!cachedStrobeGlowTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.24)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    cachedStrobeGlowTex = new THREE.CanvasTexture(c);
  }
  return cachedStrobeGlowTex;
}

function createPlateTexture(text = '43A-686.86', bg = '#f8fafc', fg = '#0f172a') {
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
  fitPlateText(ctx, text, 33, 222);
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Authentic Bộ Công An Việt Nam CSGT Reflective Ocean-Blue & Red-Gold Door Stripe:
 *   - Reflective Ocean Blue band (#1d4ed8) + Red/Yellow top trim
 *   - White reflective "CẢNH SÁT GIAO THÔNG" + "TRAFFIC [Phù hiệu CSGT] POLICE"
 */
function getCsgtSideLiveryTexture() {
  if (!cachedCsgtSideTex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 128);

    // Top Red & Gold trim + main Ocean Blue reflective CSGT band (per Ministry of Public Security regulation!)
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(6, 16, 500, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(6, 26, 500, 6);
    ctx.fillStyle = '#1e40af';
    ctx.fillRect(6, 32, 500, 58);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(6, 36, 500, 50);

    // CSGT Emblem Shield on front door section
    ctx.beginPath();
    ctx.arc(54, 61, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', 54, 68);

    // White reflective "CẢNH SÁT GIAO THÔNG"
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CẢNH SÁT GIAO THÔNG', 292, 68);

    // Lower door "TRAFFIC • POLICE" blue lettering on white body
    ctx.fillStyle = '#1e40af';
    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TRAFFIC  ★  POLICE', 292, 113);

    cachedCsgtSideTex = new THREE.CanvasTexture(c);
    cachedCsgtSideTex.colorSpace = THREE.SRGBColorSpace;
  }
  return cachedCsgtSideTex;
}

function getCsgtHoodTexture() {
  if (!cachedCsgtHoodTex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 160);

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(128, 12);
    ctx.lineTo(216, 44);
    ctx.lineTo(192, 140);
    ctx.lineTo(64, 140);
    ctx.lineTo(40, 44);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', 128, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CSGT', 128, 114);

    cachedCsgtHoodTex = new THREE.CanvasTexture(c);
    cachedCsgtHoodTex.colorSpace = THREE.SRGBColorSpace;
  }
  return cachedCsgtHoodTex;
}

function createBusLedTexture(text = 'ĐÀ NẴNG • NÚI THÀNH • TAM KỲ') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an authentic Vietnamese CSGT TBD-2000 Low-Profile Polycarbonate LED Roof Lightbar
 * whose rubber gutter feet sit at local y = 0 (so placing at exact raycasted roofY leaves ZERO gap!):
 *  - Matte black gutter-clamp feet & brushed aluminum rail
 *  - Chrome central slatted siren horn speaker ("Loa còi hú CSGT")
 *  - Translucent polycarbonate outer domes enclosing 8 internal Red & Blue LED reflector modules
 *  - Additive optical lens-flare corona sprites for realistic blinding strobe flashes
 */
export function createAuthenticCsgtLightbar(barSpanZ = 1.08) {
  const barGroup = new THREE.Group();

  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const aluMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.2 });
  const speakerMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.28 });

  const clearRedShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    clearcoat: 1.0,
  });
  const clearBlueShellMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    clearcoat: 1.0,
  });

  const redEmitterMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
  const blueEmitterMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // 1. Gutter-clamp rubber mounting feet touching roof sheet metal (y = -0.01..+0.04)
  const footOff = barSpanZ * 0.38;
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.07), rubberMat);
    foot.position.set(0, 0.016, side * footOff);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.14), rubberMat);
    strap.position.set(0, -0.005, side * (footOff + 0.05));
    strap.rotation.x = -side * 0.35;
    barGroup.add(foot, strap);
  }

  // 2. Slim brushed aluminum chassis base plate
  const baseRail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, barSpanZ), aluMat);
  baseRail.position.set(0, 0.046, 0);
  barGroup.add(baseRail);

  // 3. Central Chrome/Graphite Siren Speaker Pod
  const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.078, 0.18), speakerMat);
  speaker.position.set(0, 0.088, 0);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.246, 0.052, 0.14), aluMat);
  grille.position.set(0, 0.088, 0);
  barGroup.add(speaker, grille);

  // 4. Aerodynamic Curved Polycarbonate Outer Domes + 4 Internal LED Reflector Modules per wing!
  const wingLen = (barSpanZ - 0.20) * 0.5;
  const wingCenter = 0.10 + wingLen * 0.5;

  const domeGeo = new THREE.CapsuleGeometry(0.038, Math.max(0.12, wingLen - 0.08), 6, 12);
  domeGeo.rotateX(Math.PI / 2);
  domeGeo.scale(2.8, 0.95, 1.0);

  const redDome = new THREE.Mesh(domeGeo, clearRedShellMat);
  redDome.position.set(0, 0.088, -wingCenter);
  const blueDome = new THREE.Mesh(domeGeo, clearBlueShellMat);
  blueDome.position.set(0, 0.088, wingCenter);
  barGroup.add(redDome, blueDome);

  const podGeo = new THREE.BoxGeometry(0.14, 0.042, wingLen * 0.20);
  for (let k = 0; k < 4; k++) {
    const frac = -0.36 + k * 0.24;
    const rPod = new THREE.Mesh(podGeo, redEmitterMat);
    rPod.position.set(0, 0.088, -wingCenter + frac * wingLen);
    const bPod = new THREE.Mesh(podGeo, blueEmitterMat);
    bPod.position.set(0, 0.088, wingCenter + frac * wingLen);
    barGroup.add(rPod, bPod);
  }

  // 5. Additive Optical Strobe Corona Sprites (blinding camera-bloom look!)
  const glowTex = getStrobeGlowTexture();
  const redSpriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xff1a1a,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const blueSpriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x0099ff,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });

  const redFlare = new THREE.Sprite(redSpriteMat);
  redFlare.position.set(0, 0.11, -wingCenter);
  redFlare.scale.set(0.85, 0.55, 1);

  const blueFlare = new THREE.Sprite(blueSpriteMat);
  blueFlare.position.set(0, 0.11, wingCenter);
  blueFlare.scale.set(0.85, 0.55, 1);
  barGroup.add(redFlare, blueFlare);

  const lightBeacon = new THREE.PointLight(0x3b82f6, 0, 22, 1.6);
  lightBeacon.position.set(0, 0.35, 0);
  // Hidden lights are not counted by the renderer: a cruiser turning up must not change the
  // light count, which would recompile every lit shader in view
  lightBeacon.visible = false;
  barGroup.add(lightBeacon);

  return {
    barGroup,
    redEmitterMat,
    blueEmitterMat,
    redFlare,
    blueFlare,
    lightBeacon,
  };
}

/**
 * Raycasts onto any loaded 3D vehicle holder to clamp the CSGT roof lightbar, door stripes,
 * hood emblem, and blue 43A license plates with 0.000m surface precision (NO floating parts!).
 */
export function attachRaycastClampedCsgtKit(
  parentGroup,
  carHolder,
  unitIndex = 0,
  hasBuiltInLightbar = false
) {
  // Measure in the cruiser's own frame: the pool may already have moved it into the world
  const savedPos = parentGroup.position.clone();
  const savedQuat = parentGroup.quaternion.clone();
  parentGroup.position.set(0, 0, 0);
  parentGroup.quaternion.identity();
  parentGroup.updateMatrixWorld(true);
  const restorePose = () => {
    parentGroup.position.copy(savedPos);
    parentGroup.quaternion.copy(savedQuat);
    parentGroup.updateMatrixWorld(true);
  };
  const box = new THREE.Box3().setFromObject(carHolder);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const meshes = [];
  carHolder.traverse((c) => {
    if (c.isMesh && c.visible) meshes.push(c);
  });

  const raycaster = new THREE.Raycaster();
  const invParent = new THREE.Matrix4().copy(parentGroup.matrixWorld).invert();

  const raycastLocal = (lx, ly, lz, dx, dy, dz) => {
    const originWorld = new THREE.Vector3(lx, ly, lz).applyMatrix4(parentGroup.matrixWorld);
    const dirWorld = new THREE.Vector3(dx, dy, dz).transformDirection(parentGroup.matrixWorld).normalize();
    raycaster.set(originWorld, dirWorld);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      return hits[0].point.clone().applyMatrix4(invParent);
    }
    return null;
  };

  // 1. Exact Roof Height at roof center (x = center.x - 0.08, z = 0)
  const roofHit = raycastLocal(center.x - 0.08, box.max.y + 1.5, 0, 0, -1, 0);
  const exactRoofY = roofHit ? roofHit.y : box.max.y - 0.02;

  // 2. Exact Door Skin Z at waist height (y = box.min.y + size.y * 0.40)
  const doorSampleY = box.min.y + size.y * 0.40;
  const doorHitR = raycastLocal(center.x + 0.05, doorSampleY, box.max.z + 1.5, 0, 0, -1);
  const exactDoorZ = doorHitR ? Math.abs(doorHitR.z) : size.z * 0.47;

  // 3. Exact Front & Rear Bumper X at license plate height (y = box.min.y + size.y * 0.28)
  const bumperSampleY = box.min.y + size.y * 0.28;
  const frontHit = raycastLocal(box.max.x + 1.5, bumperSampleY, 0, -1, 0, 0);
  const rearHit = raycastLocal(box.min.x - 1.5, bumperSampleY, 0, 1, 0, 0);
  const exactFrontX = frontHit ? frontHit.x : box.max.x;
  const exactRearX = rearHit ? rearHit.x : box.min.x;

  // 4. Exact Hood Surface Y at front hood (x = box.max.x * 0.62)
  const hoodX = center.x + size.x * 0.30;
  const hoodHit = raycastLocal(hoodX, box.max.y + 1.0, 0, 0, -1, 0);
  const exactHoodY = hoodHit ? hoodHit.y : box.min.y + size.y * 0.56;

  const kitGroup = new THREE.Group();

  // Door "CẢNH SÁT GIAO THÔNG • TRAFFIC ★ POLICE" reflective stripes (flush 6mm off door skin!)
  const sideMat = new THREE.MeshBasicMaterial({
    map: getCsgtSideLiveryTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const decalLen = Math.min(2.05, size.x * 0.44);
  const decalL = new THREE.Mesh(new THREE.PlaneGeometry(decalLen, 0.38), sideMat);
  decalL.position.set(center.x + 0.04, doorSampleY, -(exactDoorZ + 0.006));
  decalL.rotation.y = Math.PI;
  const decalR = new THREE.Mesh(new THREE.PlaneGeometry(decalLen, 0.38), sideMat);
  decalR.position.set(center.x + 0.04, doorSampleY, exactDoorZ + 0.006);
  kitGroup.add(decalL, decalR);

  // Hood CSGT Shield Crest
  const hoodDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.46),
    new THREE.MeshBasicMaterial({
      map: getCsgtHoodTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  hoodDecal.rotation.order = 'YXZ';
  hoodDecal.rotation.y = Math.PI / 2;
  hoodDecal.rotation.x = -Math.PI / 2 + 0.14;
  hoodDecal.position.set(hoodX, exactHoodY + 0.008, 0);
  kitGroup.add(hoodDecal);

  // Blue Vietnamese Government CSGT License Plates ("43A-001.13") snapped flush onto bumpers!
  const plateStr = `43A-00${(unitIndex % 7) + 1}.${13 + unitIndex * 11}`;
  const bluePlateMat = new THREE.MeshBasicMaterial({
    map: createPlateTexture(plateStr, '#1d4ed8', '#ffffff'),
  });
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.11), bluePlateMat);
  rearPlate.position.set(exactRearX - 0.008, bumperSampleY, 0);
  rearPlate.rotation.y = -Math.PI / 2;
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.11), bluePlateMat);
  frontPlate.position.set(exactFrontX + 0.008, bumperSampleY, 0);
  frontPlate.rotation.y = Math.PI / 2;
  kitGroup.add(rearPlate, frontPlate);

  let lightRefs = null;
  if (!hasBuiltInLightbar) {
    const roofSpan = Math.min(1.12, size.z * 0.60);
    lightRefs = createAuthenticCsgtLightbar(roofSpan);
    lightRefs.barGroup.position.set(center.x - 0.08, exactRoofY - 0.005, 0);
    kitGroup.add(lightRefs.barGroup);
  }

  parentGroup.add(kitGroup);
  restorePose();
  return { kitGroup, lightRefs };
}

function getSharedCarGeometries() {
  if (!sharedSedanBodyGeo) {
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.05, 0.24);
    bodyShape.lineTo(-2.08, 0.58);
    bodyShape.quadraticCurveTo(-2.05, 0.82, -1.78, 0.86);
    bodyShape.lineTo(-1.32, 0.90);
    bodyShape.lineTo(-0.78, 1.34);
    bodyShape.quadraticCurveTo(-0.1, 1.40, 0.42, 1.35);
    bodyShape.lineTo(1.02, 0.88);
    bodyShape.quadraticCurveTo(1.62, 0.83, 1.98, 0.68);
    bodyShape.quadraticCurveTo(2.12, 0.52, 2.08, 0.24);
    bodyShape.lineTo(1.58, 0.22);
    bodyShape.absarc(1.24, 0.28, 0.37, 0, Math.PI, false);
    bodyShape.lineTo(-0.88, 0.22);
    bodyShape.absarc(-1.25, 0.28, 0.37, 0, Math.PI, false);
    bodyShape.lineTo(-2.05, 0.24);

    sharedSedanBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.10,
      bevelSegments: 3,
      curveSegments: 12,
    });
    sharedSedanBodyGeo.translate(0, 0, -0.78);
    sharedSedanBodyGeo.computeVertexNormals();

    const glassShape = new THREE.Shape();
    glassShape.moveTo(-1.22, 0.89);
    glassShape.lineTo(-0.74, 1.31);
    glassShape.quadraticCurveTo(-0.1, 1.36, 0.38, 1.31);
    glassShape.lineTo(0.95, 0.88);
    glassShape.closePath();

    sharedSedanCabinGeo = new THREE.ExtrudeGeometry(glassShape, {
      depth: 1.60,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    sharedSedanCabinGeo.translate(0, 0, -0.80);
    sharedSedanCabinGeo.computeVertexNormals();

    sharedWheelTireGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16);
    sharedWheelTireGeo.rotateX(Math.PI / 2);

    sharedWheelRimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.255, 10);
    sharedWheelRimGeo.rotateX(Math.PI / 2);
  }
  return {
    bodyGeo: sharedSedanBodyGeo,
    glassGeo: sharedSedanCabinGeo,
    tireGeo: sharedWheelTireGeo,
    rimGeo: sharedWheelRimGeo,
  };
}

const NEAR_LOD_M = 30;
const AI_GLASS_OPACITY = 0.85;

/** AI car level of detail: the full model within 30 m, a single flat-coloured mesh beyond. */
export function setCarLod(group, dist) {
  const lod = group.userData.lod;
  if (!lod?.farMesh) return;
  // 3 m of hysteresis so a car pacing the player at the threshold does not flicker
  const near = lod.near ? dist < NEAR_LOD_M + 3 : dist < NEAR_LOD_M;
  if (near === lod.near) return;
  lod.near = near;
  lod.nearGroup.visible = near;
  lod.farMesh.visible = !near;
}

export function createVehicleMesh(kind, colorHex, index = 0) {
  const group = new THREE.Group();

  // 1. Realistic 3D Vietnamese Scooters (Honda SH, Honda Lead, Vespa, VinFast Electric + Shipper Scooter GLB)
  if (kind === 'moto') {
    if (index % 5 === 4) {
      // Authentic Photorealistic Scanned Asian Delivery Scooter (/models/asian_scooter.glb) + Rider!
      const built = createVietnameseScooterMesh('honda_lead', colorHex, true, false, index);
      loadCarGltf('/models/asian_scooter.glb')
        .then((gltf) => {
          const sc = gltf.scene.clone(true);
          sc.rotation.y = Math.PI / 2;
          sc.scale.setScalar(1.86);
          sc.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(sc);
          const ctr = b.getCenter(new THREE.Vector3());
          sc.position.set(-ctr.x, -b.min.y, -ctr.z);
          // Hide base scooter shell, keep rider seated cleanly on scanned delivery scooter
          built.group.children.forEach((ch, ci) => {
            if (ci < 3) ch.visible = false;
          });
          built.group.add(sc);
        })
        .catch(() => {});
      group.add(built.group);
      return {
        group,
        frontWheel: built.frontWheel,
        rearWheel: built.rearWheel,
      };
    }

    const variants = ['honda_sh', 'honda_lead', 'vespa', 'vinfast'];
    const variant = variants[index % variants.length];
    const withPassenger = index % 2 === 0;
    const customCol = index < 4 ? null : colorHex;
    const built = createVietnameseScooterMesh(variant, customCol, true, withPassenger, index);
    group.add(built.group);
    return {
      group,
      frontWheel: built.frontWheel,
      rearWheel: built.rearWheel,
    };
  }

  // 2. Vietnamese Passenger Coach ("Xe Khách Phương Trang / Đà Nẵng - Tam Kỳ") with Driver & Passengers
  if (kind === 'bus') {
    const isFutaOrange = index % 2 === 0;
    const bodyCol = isFutaOrange ? 0xea580c : 0x0284c7;
    const busMat = new THREE.MeshPhysicalMaterial({
      color: bodyCol,
      metalness: 0.35,
      roughness: 0.25,
      clearcoat: 0.9,
    });
    const whiteStripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1526,
      metalness: 0.85,
      roughness: 0.08,
      transparent: true,
      opacity: 0.60,
      depthWrite: false,
    });

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.35, 2.38), busMat);
    lowerBody.position.set(0, 0.98, 0);
    lowerBody.castShadow = true;
    const beltStripe = new THREE.Mesh(new THREE.BoxGeometry(7.64, 0.28, 2.40), whiteStripeMat);
    beltStripe.position.set(0, 1.52, 0);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.34, 2.34), whiteStripeMat);
    roofCap.position.set(0, 2.74, 0);
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.45), whiteStripeMat);
    acPod.position.set(-0.4, 2.98, 0);
    const windowBand = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.96, 2.34), glassMat);
    windowBand.position.set(0, 2.12, 0);
    group.add(lowerBody, beltStripe, roofCap, acPod, windowBand);

    const driver = createCarDriverFigure(0xf8fafc);
    driver.position.set(3.05, 1.25, -0.68);
    group.add(driver);
    const passCols = [0xef4444, 0x38bdf8, 0xfacc15, 0x10b981, 0xf472b6, 0xe2e8f0];
    for (let p = 0; p < 6; p++) {
      const pax = createCarDriverFigure(passCols[p]);
      pax.position.set(1.8 - p * 0.95, 1.34, p % 2 === 0 ? -0.74 : 0.74);
      group.add(pax);
    }

    const ledBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.24),
      new THREE.MeshBasicMaterial({ map: createBusLedTexture() })
    );
    ledBoard.position.set(3.81, 2.52, 0);
    ledBoard.rotation.y = Math.PI / 2;
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 2.0), new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    hl.position.set(3.81, 0.68, 0);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 2.0), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    tl.position.set(-3.81, 0.78, 0);
    const busPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.13),
      new THREE.MeshBasicMaterial({ map: createPlateTexture('43B-028.89', '#facc15', '#0f172a') })
    );
    busPlate.position.set(-3.82, 0.52, 0);
    busPlate.rotation.y = -Math.PI / 2;
    group.add(ledBoard, hl, tl, busPlate);

    const wGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 14);
    wGeo.rotateX(Math.PI / 2);
    const rGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.32, 8);
    rGeo.rotateX(Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const rMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    for (const wx of [2.35, -2.15]) {
      for (const wz of [-1.08, 1.08]) {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(wx, 0.44, wz);
        const r = new THREE.Mesh(rGeo, rMat);
        r.position.set(wx, 0.44, wz);
        group.add(w, r);
      }
    }
    return { group };
  }

  // 3. Trucks & Container Semis
  if (kind === 'truck' || kind === 'semi') {
    const isSemi = kind === 'semi';
    const cabMat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      metalness: 0.45,
      roughness: 0.3,
      clearcoat: 0.7,
    });
    const cargoMat = new THREE.MeshStandardMaterial({ color: isSemi ? 0x1d4ed8 : 0x475569, roughness: 0.6 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x09111e,
      metalness: 0.85,
      roughness: 0.1,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.05, 2.0, 2.2), cabMat);
    cab.position.set(isSemi ? 2.6 : 1.7, 1.35, 0);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 1.98), glassMat);
    windshield.position.set(isSemi ? 3.62 : 2.72, 1.72, 0);
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(isSemi ? 5.8 : 4.2, isSemi ? 2.45 : 1.75, 2.3),
      cargoMat
    );
    cargo.position.set(isSemi ? -1.4 : -1.2, isSemi ? 1.58 : 1.22, 0);
    group.add(cab, windshield, cargo);

    const driver = createCarDriverFigure(0x0284c7);
    driver.position.set(isSemi ? 2.95 : 2.05, 1.28, -0.52);
    group.add(driver);

    const wGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14);
    wGeo.rotateX(Math.PI / 2);
    const rGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.32, 8);
    rGeo.rotateX(Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const rMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
    for (const wx of [2.5, 0.4, -2.5]) {
      for (const wz of [-1.05, 1.05]) {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(wx, 0.42, wz);
        const r = new THREE.Mesh(rGeo, rMat);
        r.position.set(wx, 0.42, wz);
        group.add(w, r);
      }
    }
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 1.7), new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    hl.position.set(isSemi ? 3.66 : 2.76, 0.75, 0);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 1.7), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    tl.position.set(isSemi ? -4.32 : -3.32, 0.75, 0);
    group.add(hl, tl);

    let hazardMat = null;
    if (kind === 'truck') {
      hazardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const haz = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 1.5), hazardMat);
      haz.position.set(1.7, 2.45, 0);
      group.add(haz);
    }
    return { group, hazardMat, paintMat: cabMat };
  }

  // 4. Realistic 3D Cars, Đà Nẵng Taxis, and Authentic Raycast-Clamped Vietnamese CSGT Police Cruisers!
  const isPolice = kind === 'police';
  const fallbackCarHolder = new THREE.Group();
  const { bodyGeo, glassGeo, tireGeo, rimGeo } = getSharedCarGeometries();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isPolice ? 0xf8fafc : colorHex,
    metalness: isPolice ? 0.35 : 0.72,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1628,
    metalness: 0.88,
    roughness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  fallbackCarHolder.add(bodyMesh, glassMesh);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 1.08), trimMat);
  grille.position.set(2.14, 0.44, 0);
  fallbackCarHolder.add(grille);

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.82 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.88, roughness: 0.18 });
  for (const [wx, wz] of [
    [1.24, -0.84],
    [1.24, 0.84],
    [-1.25, -0.84],
    [-1.25, 0.84],
  ]) {
    const tire = new THREE.Mesh(tireGeo, wheelMat);
    tire.position.set(wx, 0.33, wz);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.33, wz);
    fallbackCarHolder.add(tire, rim);
  }
  group.add(fallbackCarHolder);

  if (isPolice) {
    // Live mutable strobe references updated seamlessly once GLB swaps in!
    const initBar = createAuthenticCsgtLightbar(1.06);
    initBar.barGroup.position.set(-0.08, 1.38, 0);
    fallbackCarHolder.add(initBar.barGroup);

    const strobeCtrl = {
      redMat: initBar.redEmitterMat,
      blueMat: initBar.blueEmitterMat,
      redFlare: initBar.redFlare,
      blueFlare: initBar.blueFlare,
      lightBeacon: initBar.lightBeacon,
    };

    // 2/3 patrol sedans, 1/3 Mercedes G63 special patrol SUVs, both wearing the CSGT kit
    const patrolSpec = CAR_BRANDS.find((b) => b.id === (index % 3 !== 1 ? 'csgt_police' : 'mercedes')) || CAR_BRANDS[1];
    loadCarModelForSpec(patrolSpec)
      .then(({ gltf, spec: modelSpec }) => {
        const built = optimizeCarHolder(
          buildNormalizedCarInstance(gltf, { ...modelSpec, defaultColor: 0xf8fafc, groundOffsetY: 0.02, glassOpacity: AI_GLASS_OPACITY }),
          `${patrolSpec.id}|police`,
          POLICE_CAR_LOD
        );
        seatDriver(built.holder.userData.nearGroup, createDriverSilhouette(), patrolSpec);
        group.add(built.holder);
        group.remove(fallbackCarHolder);
        group.userData.lod = { ...built.holder.userData, near: null };
        setCarLod(group, 0);
        group.userData.modelReady = true;
        const { lightRefs } = attachRaycastClampedCsgtKit(group, built.holder, index, false);
        if (lightRefs) {
          strobeCtrl.redMat = lightRefs.redEmitterMat;
          strobeCtrl.blueMat = lightRefs.blueEmitterMat;
          strobeCtrl.redFlare = lightRefs.redFlare;
          strobeCtrl.blueFlare = lightRefs.blueFlare;
          strobeCtrl.lightBeacon = lightRefs.lightBeacon;
        }
      })
      .catch((err) => console.warn('Police model failed to load:', err));

    return { group, strobeCtrl };
  }

  // Civilian 3D Cars & Đà Nẵng Taxis (NO capsule poking through closed roof!)
  const civilianIds = ['kia', 'vf8', 'mazda', 'kia_morning', 'bmw', 'vf5', 'mazda_cx5', 'vf3', 'kia_seltos', 'vf6'];
  const chosenBrand = CAR_BRANDS.find((b) => b.id === civilianIds[index % civilianIds.length]);
  if (chosenBrand) {
    loadCarModelForSpec(chosenBrand)
      .then(({ gltf, spec: modelSpec }) => {
        const aiCarSpec = { ...modelSpec, defaultColor: colorHex, groundOffsetY: 0.02, glassOpacity: AI_GLASS_OPACITY };
        const built = optimizeCarHolder(buildNormalizedCarInstance(gltf, aiCarSpec), `${chosenBrand.id}|ai`, AI_CAR_LOD);
        // Close-range extras: a driver outline behind the dark glass and Đà Nẵng plates
        const near = built.holder.userData.nearGroup;
        seatDriver(near, createDriverSilhouette(), chosenBrand);
        attachVietnamPlates(near, vietnamPlateNumber(index + 1), {
          height: (chosenBrand.plateY ?? -0.15) - chosenBrand.groundOffsetY,
          groundY: aiCarSpec.groundOffsetY,
          frontHeight: chosenBrand.procedural === 'truck' ? 0.72 : null,
          scale: chosenBrand.plateScale ?? 1,
          tailLamps: chosenBrand.tailLamps,
        });
        group.add(built.holder);
        group.remove(fallbackCarHolder);
        group.userData.lod = { ...built.holder.userData, near: null };
        setCarLod(group, 0);

        // Raycast-clamped glowing TAXI roof sign on Mai Linh Green / Tiên Sa Yellow taxis!
        const isTaxi = colorHex === 0x16a34a || colorHex === 0xfacc15;
        if (isTaxi) {
          built.holder.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(built.holder);
          const taxiCrest = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.10, 0.54),
            new THREE.MeshBasicMaterial({ color: colorHex === 0x16a34a ? 0xfef08a : 0xffffff })
          );
          taxiCrest.position.set(0, b.max.y + 0.04, 0);
          group.add(taxiCrest);
        }
      })
      .catch(() => {});
  }

  return { group };
}

const POLICE_SPAWN_MIN = 75;
// After R: seconds of protection, and the radius inside which cruisers hold still
const RESET_GUARD_S = 3;
const RESET_GUARD_RADIUS = 25;
// Stars fade when the player stays clean
const WANTED_QUIET_S = 12;
const WANTED_STAR_S = 10;

export class TrafficAndPoliceSystem {
  constructor(mapBuilder, audio) {
    this.map = mapBuilder;
    this.scene = mapBuilder.scene;
    this.world = mapBuilder.world;
    // Car-on-car box contacts resolve inside the solver; clamp right after every substep so a light
    // touch cannot throw either car upwards or roll it before the next frame gets to damp it
    this.world.addEventListener('postStep', () => {
      // A shunted cruiser slides and turns but stays flat on its wheels
      for (const p of this.policePool) {
        if (!p.active || !(p.knockedTimer > 0)) continue;
        const q = p.body.quaternion;
        p.yaw = Math.atan2(2 * (q.w * q.y - q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
        q.setFromEuler(0, p.yaw, 0);
        p.body.angularVelocity.x = 0;
        p.body.angularVelocity.z = 0;
        // ...and on the ground: its wheels are never more than a hand above the road
        const ride = p.body.position.y - this.map.getElevationAt(p.body.position.x, p.body.position.z);
        if (ride > 0.2) {
          p.body.position.y -= ride - 0.2;
          if (p.body.velocity.y > 0) p.body.velocity.y = 0;
        }
      }
      // After R the cruisers around the player are parked, whatever runs into them
      if (this.resetGuard > 0) {
        for (const p of this.policePool) {
          if (!p.active || !p.held) continue;
          p.body.velocity.x = 0;
          p.body.velocity.z = 0;
        }
      }
      if (!(this.playerBumpTimer > 0)) {
        if (this.bumpRide != null) {
          this.bumpRide = null;
          for (const u of this.trafficPool) u.bumpRide = null;
          for (const u of this.policePool) u.bumpRide = null;
        }
        return;
      }
      const settle = (b) => {
        if (b.velocity.y > 0.6) b.velocity.y = 0.6;
        b.angularVelocity.x *= 0.5;
        b.angularVelocity.z *= 0.5;
      };
      // Overlapping boxes also separate upwards: neither car may climb onto the one it touched
      const hold = (b, owner) => {
        settle(b);
        const ride = b.position.y - this.map.getElevationAt(b.position.x, b.position.z);
        if (owner.bumpRide == null) owner.bumpRide = ride;
        else if (ride > owner.bumpRide + 0.12) {
          b.position.y -= ride - owner.bumpRide - 0.12;
          if (b.velocity.y > 0) b.velocity.y = 0;
        }
      };
      if (this.playerBody) hold(this.playerBody, this);
      for (const pool of [this.trafficPool, this.policePool]) {
        for (const u of pool) {
          if (u.active && u.knockedTimer > 0) hold(u.body, u);
          else u.bumpRide = null;
        }
      }
    });
    this.groundMaterial = mapBuilder.groundMaterial;
    this.audio = audio;

    this.qualityProfile = 'high';
    this.trafficPool = [];
    this.policePool = [];
    this.roadblockGroup = new THREE.Group();
    this.roadblockBodies = [];
    this.roadblockActiveKey = null;
    this.scene.add(this.roadblockGroup);

    this.heliLight = new THREE.SpotLight(0xe0f2fe, 0, 150, Math.PI / 7, 0.45, 1.2);
    this.heliLight.position.set(0, 68, 0);
    this.scene.add(this.heliLight, this.heliLight.target);
    this.heliDisc = new THREE.Mesh(
      new THREE.CircleGeometry(9.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.18, depthWrite: false })
    );
    this.heliDisc.rotation.x = -Math.PI / 2;
    this.heliDisc.visible = false;
    this.scene.add(this.heliDisc);

    this.wantedStars = 0;
    this.heatPoints = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this.quietTimer = 0;
    this.resetGuard = 0;
    this.playerPrevVel = new CANNON.Vec3();
    this.shovedTimer = 0;
    this.nearestPoliceDist = Infinity;
    this.cash = 0;
    this.recycleCursor = 0;
    this.recycleTimer = 0;

    this.routes = null; // per loop: { 1: forward route, -1: reverse route } along real streets
    this.stats = { frontBrakes: 0, avoidSteers: 0, stuckReversals: 0, stuckRespawns: 0, spawnRejected: 0, routedLoops: 0, policeSpawns: 0, policeSpawnBlocked: 0, boxHolds: 0, wrongWaySeconds: 0, wrongWayRespawns: 0 };

    this.onWantedChanged = null;
    this.onEventBanner = null;

    this._initPools();
  }

  _resolveNonOverlappingXZ(placedList, x, z, minSep = 13) {
    let cx = x;
    let cz = z;
    for (let attempt = 0; attempt < 18; attempt++) {
      const clash = placedList.some((p) => Math.hypot(p[0] - cx, p[1] - cz) < minSep);
      if (!clash) break;
      cx += 14.5 * Math.cos(attempt * 1.1);
      cz += 14.5 * Math.sin(attempt * 1.1);
    }
    placedList.push([cx, cz]);
    return [cx, cz];
  }

  _initPools() {
    const carColors = [0x16a34a, 0xfacc15, 0xf8fafc, 0xb91c1c, 0x0284c7, 0x94a3b8, 0x18181b];
    const motoColors = [0xf8fafc, 0x991b1b, 0x5eead4, 0x0d9488, 0xef4444, 0x0284c7, 0xfef08a];
    const placedXZ = [[-415, 14]];

    for (let i = 0; i < 58; i++) {
      let kind = 'car';
      let loopIdx = i % TRAFFIC_LOOPS.length;
      if (i >= 16 && i < 34) {
        kind = 'moto';
        loopIdx = i % TRAFFIC_LOOPS.length;
      } else if (i >= 34 && i < 38) {
        kind = 'bus';
        loopIdx = i % 2 === 0 ? 6 : 0;
      } else if (i >= 38 && i < 40) {
        kind = 'truck';
        loopIdx = i === 38 ? 4 : 6;
      } else if (i >= 42) {
        // Scooters outnumber cars on Vietnamese streets
        kind = 'moto';
      } else if (i >= 40) {
        kind = 'semi';
        loopIdx = i === 40 ? 6 : 2;
      }

      const loop = TRAFFIC_LOOPS[loopIdx];
      const dir = loopIdx === 6 ? 1 : i % 2 === 0 ? 1 : -1;
      const prevWpIdx = i % loop.length;
      const wpIdx = (prevWpIdx + dir + loop.length) % loop.length;
      const p0 = loop[prevWpIdx];
      const p1 = loop[wpIdx];

      const segDx = p1[0] - p0[0];
      const segDz = p1[1] - p0[1];
      const segLen = Math.hypot(segDx, segDz) || 1;
      const laneOffset =
        loopIdx === 6
          ? kind === 'moto'
            ? 2.4
            : -1.1
          : kind === 'moto'
            ? 5.0
            : 2.5;

      const t = 0.14 + ((i * 0.19) % 0.72);
      const rawX = p0[0] + segDx * t + (-segDz / segLen) * laneOffset;
      const rawZ = p0[1] + segDz * t + (segDx / segLen) * laneOffset;
      const [sx, sz] = this._resolveNonOverlappingXZ(placedXZ, rawX, rawZ, 13);
      const yaw = Math.atan2(-segDz, segDx);

      const color =
        kind === 'moto'
          ? motoColors[i % motoColors.length]
          : kind === 'truck'
            ? 0xf59e0b
            : kind === 'semi'
              ? 0xe2e8f0
              : carColors[i % carColors.length];

      const builtMesh = createVehicleMesh(kind, color, i);
      this.scene.add(builtMesh.group);

      const mass = kind === 'moto' ? 260 : kind === 'car' ? 1180 : 2900;
      const halfExt =
        kind === 'moto'
          ? new CANNON.Vec3(0.88, 0.48, 0.34)
          : kind === 'car'
            ? new CANNON.Vec3(2.05, 0.52, 0.90)
            : new CANNON.Vec3(3.6, 1.05, 1.18);

      const body = new CANNON.Body({
        mass,
        material: this.groundMaterial,
        collisionFilterGroup: COLLISION_GROUPS.VEHICLE,
        collisionFilterMask: COLLISION_GROUPS.VEHICLE,
        linearDamping: 0.3,
        angularDamping: 0.55,
      });
      body.addShape(new CANNON.Box(halfExt), new CANNON.Vec3(0, 0.65, 0));
      body.position.set(sx, this.map.getElevationAt(sx, sz) + 0.06, sz);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
      body.quaternion.set(q.x, q.y, q.z, q.w);
      this.world.addBody(body);

      const baseSpeed =
        kind === 'moto'
          ? 12.5 + (i % 4) * 1.6
          : kind === 'car'
            ? 13.5 + (i % 4) * 1.8
            : 10.2;

      const unit = {
        id: i,
        kind,
        active: true,
        mesh: builtMesh.group,
        hazardMat: builtMesh.hazardMat || null,
        frontWheel: builtMesh.frontWheel || null,
        rearWheel: builtMesh.rearWheel || null,
        body,
        loopIdx,
        prevWpIdx,
        wpIdx,
        dir,
        yaw,
        baseSpeed,
        currentSpeed: baseSpeed * 0.75,
        laneOffset,
        knockedTimer: 0,
      };
      body.addEventListener('collide', (e) => {
        const rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
        // While knocked the unit is a free rigid body. Without this the scripted velocity keeps
        // ramming the other car like an immovable object and flips it.
        if (e.body === this.playerBody) this.playerBumpTimer = 0.6;
        if (e.body && (e.body === this.playerBody || e.body.mass >= 1250)) {
          if (rel > 5.0) unit.knockedTimer = 1.8;
          else if (rel > 0.8) unit.knockedTimer = Math.max(unit.knockedTimer, 0.6);
        }
      });
      this.trafficPool.push(unit);
    }

    // 7 Authentic Vietnamese CSGT White Police Cruisers
    for (let i = 0; i < 7; i++) {
      const loopIdx = i === 2 ? 6 : i % TRAFFIC_LOOPS.length;
      const loop = TRAFFIC_LOOPS[loopIdx];
      const p0 = loop[0];
      const p1 = loop[1 % loop.length];
      const isActive = i < 3;

      const { group, strobeCtrl } = createVehicleMesh('police', 0xf8fafc, i);
      group.visible = isActive;
      this.scene.add(group);

      const body = new CANNON.Body({
        mass: 1520,
        material: this.groundMaterial,
        collisionFilterGroup: COLLISION_GROUPS.VEHICLE,
        collisionFilterMask: COLLISION_GROUPS.VEHICLE,
        linearDamping: 0.22,
        angularDamping: 0.5,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(2.05, 0.54, 0.92)), new CANNON.Vec3(0, 0.58, 0));

      let initYaw = 0;
      if (isActive) {
        const rawX = p0[0] + (p1[0] - p0[0]) * (0.28 + i * 0.18);
        const rawZ = p0[1] + (p1[1] - p0[1]) * (0.28 + i * 0.18);
        const [sx, sz] = this._resolveNonOverlappingXZ(placedXZ, rawX, rawZ, 14);
        initYaw = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);
        body.position.set(sx, this.map.getElevationAt(sx, sz) + 0.06, sz);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, initYaw, 0));
        body.quaternion.set(q.x, q.y, q.z, q.w);
      } else {
        body.position.set(-4200 - i * 40, -85, -4200 - i * 25);
        body.collisionResponse = false;
      }
      body.isCsgt = true;
      this.world.addBody(body);

      const pUnit = {
        id: i,
        kind: 'police',
        active: isActive,
        mesh: group,
        strobeCtrl,
        body,
        loopIdx,
        prevWpIdx: 0,
        wpIdx: 1,
        yaw: initYaw,
        currentSpeed: 12,
        knockedTimer: 0,
        pitSide: i % 2 === 0 ? 1 : -1,
      };

      body.addEventListener('collide', (e) => {
        const rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (e.body === this.playerBody) this.playerBumpTimer = 0.6;
        if (e.body && (e.body === this.playerBody || e.body.mass >= 1250)) {
          // Same as traffic: a cruiser that touches the player becomes a free rigid body for a
          // moment, so a PIT shoves the car instead of launching it
          if (rel > 7.5) pUnit.knockedTimer = 0.7;
          else if (rel > 0.8) pUnit.knockedTimer = Math.max(pUnit.knockedTimer, 0.4);
        }
      });
      this.policePool.push(pUnit);
    }

    // Tactical CSGT Roadblock pool
    const blockerGeo = new THREE.BoxGeometry(4.2, 1.15, 1.85);
    const blockerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        i < 2 ? blockerGeo : new THREE.BoxGeometry(2.8, 1.0, 0.6),
        i < 2 ? blockerMat : stripeMat
      );
      m.visible = false;
      this.roadblockGroup.add(m);

      const b = new CANNON.Body({
        mass: 0,
        collisionFilterGroup: COLLISION_GROUPS.WALL,
        collisionFilterMask: COLLISION_GROUPS.VEHICLE,
      });
      b.addShape(new CANNON.Box(i < 2 ? new CANNON.Vec3(2.1, 0.58, 0.92) : new CANNON.Vec3(1.4, 0.5, 0.3)));
      b.position.set(-4800 - i * 35, -95, -4800);
      b.collisionResponse = false;
      this.world.addBody(b);
      this.roadblockBodies.push({ mesh: m, body: b });
    }
  }

  /** Waypoints the unit follows: the street-following route when there is one, else the raw loop. */
  _loop(unit) {
    return this.routes?.[unit.loopIdx]?.[unit.kind === 'police' ? 1 : unit.dir] ?? TRAFFIC_LOOPS[unit.loopIdx];
  }

  /** Metres to the right of the route centre line this unit drives at. */
  _laneOffset(unit, wp) {
    if (wp.length < 3) return unit.laneOffset ?? (unit.loopIdx === 6 ? -1.2 : 2.4);
    const halfW = wp[2];
    const moto = unit.kind === 'moto';
    // Cầu Trần Thị Lý: 3 lanes each way either side of the pylon plinths on the centre line
    if (onTranThiLyDeck(wp[0], wp[1])) return moto ? TTL_MOTO_LANE : TTL_CAR_LANE;
    if (wp[3]) return moto ? halfW * 0.55 : -halfW * 0.15; // one-way carriageway
    return moto ? Math.max(1.2, Math.min(halfW - 0.9, 5.0)) : Math.max(1.0, Math.min(halfW * 0.5, 2.6));
  }

  /**
   * QL1A open road: cruise at 70–95 km/h by vehicle class, keep right, pull out to pass slower
   * traffic and move back over for anything faster coming up behind. Returns the speed and a
   * steering point 28 m ahead on the chosen lane.
   */
  _highwayDrive(u, from, dx, dz, segLen, playerCar, dt) {
    const pos = u.body.position;
    const moto = u.kind === 'moto';
    const cruise = (moto ? 70 + (u.id % 3) * 2 : u.kind === 'car' ? 78 + (u.id % 5) * 4.25 : 70 + (u.id % 3) * 4) / 3.6;
    const along = (pos.x - from[0]) * dx + (pos.z - from[1]) * dz;
    const lat = (pos.x - from[0]) * -dz + (pos.z - from[1]) * dx; // + is the right-hand side
    const LANE = moto ? [HW_MOTO_LANE, HW_MOTO_LANE] : [HW_RIGHT_LANE, HW_LEFT_LANE];
    if (u.hwLane === undefined) u.hwLane = moto || lat > (HW_RIGHT_LANE + HW_LEFT_LANE) / 2 ? 0 : 1;

    // Nearest vehicle ahead/behind in each lane of this carriageway: [gap, speed]
    const ahead = [[Infinity, 0], [Infinity, 0]];
    const behind = [[Infinity, 0], [Infinity, 0]];
    const see = (ox, oz, speed) => {
      const a = (ox - pos.x) * dx + (oz - pos.z) * dz;
      if (Math.abs(a) > 90) return;
      const l = (ox - from[0]) * -dz + (oz - from[1]) * dx;
      for (let k = 0; k < 2; k++) {
        if (Math.abs(l - LANE[k]) > 2.3) continue; // half a 4.1 m lane + what a car body overhangs
        if (a > 0 && a < ahead[k][0]) ahead[k] = [a, speed];
        if (a <= 0 && -a < behind[k][0]) behind[k] = [-a, speed];
      }
    };
    for (const pool of [this.trafficPool, this.policePool]) {
      for (const o of pool) {
        if (o === u || !o.active || Math.cos(o.yaw) * dx - Math.sin(o.yaw) * dz < 0.5) continue;
        see(o.body.position.x, o.body.position.z, o.currentSpeed ?? 0);
      }
    }
    const pv = playerCar.chassisBody.velocity;
    see(playerCar.chassisBody.position.x, playerCar.chassisBody.position.z, pv.x * dx + pv.z * dz);

    if (!moto) {
      u.hwHold = Math.max(0, (u.hwHold || 0) - dt);
      const roomIn = (k) => ahead[k][0] > 14 && behind[k][0] > 10 + Math.max(0, behind[k][1] - u.currentSpeed) * 1.5;
      if (u.hwHold === 0) {
        const slowAhead = ahead[0][0] < 55 && ahead[0][1] < cruise - 1.5;
        const pressed = behind[1][0] < 35 && behind[1][1] > u.currentSpeed + 1;
        if (u.hwLane === 0 && slowAhead && roomIn(1) && !(ahead[1][0] < 55 && ahead[1][1] < cruise - 1.5)) {
          u.hwLane = 1;
          u.hwHold = 2.5;
          this.stats.hwOvertakes = (this.stats.hwOvertakes || 0) + 1;
        } else if (u.hwLane === 1 && roomIn(0) && (pressed || !slowAhead)) {
          u.hwLane = 0;
          u.hwHold = 2.5;
          if (pressed) this.stats.hwYields = (this.stats.hwYields || 0) + 1;
        }
      }
    }
    const lane = LANE[u.hwLane];
    u.hwOffset = u.hwOffset === undefined ? lat : u.hwOffset + Math.sign(lane - u.hwOffset) * Math.min(Math.abs(lane - u.hwOffset), 1.7 * dt);

    // Hold a gap of 8 m + 0.7 s behind the vehicle ahead in the lane being driven
    let spd = cruise;
    let leaderSpeed = null;
    for (let k = 0; k < 2; k++) {
      if (Math.abs(u.hwOffset - LANE[k]) > 1.6 && Math.abs(lat - LANE[k]) > 1.6) continue;
      const [gap, speed] = ahead[k];
      if (gap === Infinity) continue;
      const want = Math.max(0, speed + (gap - 8 - 0.7 * u.currentSpeed) * 0.6);
      if (want < spd) {
        spd = want;
        leaderSpeed = speed;
      }
    }
    // Slow for the turn at the end of the carriageway
    spd = Math.min(spd, Math.max(7, (segLen - along) * 0.4));
    const reach = Math.min(along + 28, segLen);
    return {
      spd,
      leaderSpeed,
      tx: from[0] + dx * reach - dz * u.hwOffset,
      tz: from[1] + dz * reach + dx * u.hwOffset,
    };
  }

  _blocked(x, z, r) {
    return Boolean(this.map.streetColliders?.wallHit(x, z, r));
  }

  /** True when any of 15 points over a 4.8 × 2.1 m car body at (x, z, yaw) lies in a house, tree or pole footprint. */
  footprintBlocked(x, z, yaw) {
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    for (const a of [-2.4, -1.2, 0, 1.2, 2.4]) {
      for (const l of [-1.05, 0, 1.05]) {
        if (this._blocked(x + fx * a - fz * l, z + fz * a + fx * l, 0.15)) return true;
      }
    }
    return false;
  }

  /**
   * Clears a landing spot: AI traffic whose body is within `r` m of (x, z) is moved to a free spot
   * further along its route (or parked), cruisers are parked. Returns how many vehicles were moved.
   */
  clearAround(x, z, r) {
    let moved = 0;
    const near = (u) => u.active && Math.hypot(u.body.position.x - x, u.body.position.z - z) < r + 2.6;
    for (const u of this.trafficPool) {
      if (!near(u)) continue;
      moved++;
      if (!this._respawn(u, { x, z }) || near(u)) this._parkUnit(u, false);
    }
    for (const p of this.policePool) {
      if (!near(p)) continue;
      moved++;
      this._parkUnit(p, true);
    }
    return moved;
  }

  /**
   * Nearest traffic waypoint a rescued car can be put on: dry (above the water by 0.5 m), 1.5 m
   * clear of walls, trees and other vehicles. Returns null when nothing qualifies within reach.
   */
  nearestRescuePoint(pos, reach = 700) {
    const found = [];
    TRAFFIC_LOOPS.forEach((loop, idx) => {
      const pts = this.routes?.[idx]?.[1] ?? loop;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - pos.x, pts[i][1] - pos.z);
        if (d < reach) found.push({ d, pts, i });
      }
    });
    found.sort((a, b) => a.d - b.d);
    for (const { pts, i } of found) {
      const [x, z] = pts[i];
      const y = this.map.getElevationAt(x, z);
      if (y <= WATER_LEVEL + 0.5 || this.map.getSurfaceType(x, z) === 'Water') continue;
      // Never onto the Sông Hàn swing span: it may be turned away from the road
      if (Math.hypot(x - SONG_HAN_PIVOT.x, z - SONG_HAN_PIVOT.z) < SWING_HALF_SPAN + 6) continue;
      if (this._blocked(x, z, 1.5)) continue;
      const taken = [...this.trafficPool, ...this.policePool].some(
        (u) => u.active && Math.hypot(u.body.position.x - x, u.body.position.z - z) < 4.6 + 1.5
      );
      if (taken) continue;
      const n = pts[(i + 1) % pts.length];
      const yaw = Math.atan2(-(n[1] - z), n[0] - x);
      // The whole body, not only its centre, has to be out of every building
      if (this.footprintBlocked(x, z, yaw)) continue;
      return { x, y, z, yaw };
    }
    return null;
  }

  /**
   * Where a teleport to (x, z) really puts the car: the nearest free right-hand lane spot, facing
   * along the lane. Falls back to a traffic waypoint, then to the asked point itself.
   */
  snapToNearestRoadLane(x, z, { bounds = null, anchor = null } = {}) {
    // A region with bounds (Sơn Trà) keeps the car inside them: no fallback to a street outside
    const inside = (px, pz) => !bounds || ((bounds.minX === undefined || px > bounds.minX) && (bounds.maxZ === undefined || pz < bounds.maxZ));
    const free = (sx, sz) =>
      this.map.getElevationAt(sx, sz) > WATER_LEVEL + 0.5 &&
      this.map.getSurfaceType(sx, sz) !== 'Water' &&
      Math.hypot(sx - SONG_HAN_PIVOT.x, sz - SONG_HAN_PIVOT.z) > SWING_HALF_SPAN + 6 &&
      !this._blocked(sx, sz, 1.5) &&
      ![...this.trafficPool, ...this.policePool].some(
        (u) => u.active && Math.hypot(u.body.position.x - sx, u.body.position.z - sz) < 4.6 + 1.5
      );
    const spots = (this.map.roadNetwork?.laneSpotsNear(x, z) ?? []).filter((s) => inside(s.x, s.z));
    // First choice: an empty lane, nothing solid and no vehicle within SPAWN_CLEAR_RADIUS of the
    // spot. Where no lane is that open, the car footprint alone has to be free.
    for (const open of [true, false]) {
      for (const s of spots) {
        if (open && (this._blocked(s.x, s.z, SPAWN_CLEAR_RADIUS) || this.vehicleWithin(s.x, s.z, SPAWN_CLEAR_RADIUS))) continue;
        // The whole car footprint has to be free, not only its centre
        if (![-2.2, 0, 2.2].every((d) => free(s.x + s.tx * d, s.z + s.tz * d))) continue;
        // Not on a ramp: the parked car would roll away
        if (Math.abs(this.map.getElevationAt(s.x + s.tx * 2.2, s.z + s.tz * 2.2) - this.map.getElevationAt(s.x - s.tx * 2.2, s.z - s.tz * 2.2)) > 0.08) continue;
        return { clear: open, x: s.x, y: this.map.getElevationAt(s.x, s.z), z: s.z, yaw: Math.atan2(-s.tz, s.tx), source: 'lane', road: s.road.name, lane: s };
      }
    }
    const wp = this.nearestRescuePoint({ x, z }, 1500);
    if (wp && inside(wp.x, wp.z)) return { ...wp, source: 'waypoint' };
    if (anchor) return { x: anchor.x, y: this.map.getElevationAt(anchor.x, anchor.z), z: anchor.z, yaw: anchor.yaw ?? 0, source: 'anchor' };
    return { x, y: this.map.getElevationAt(x, z), z, yaw: 0, source: 'raw' };
  }

  /** True when any part of an active AI vehicle is within `r` of the point (bodies taken as 2.6 m circles). */
  vehicleWithin(x, z, r) {
    return [...this.trafficPool, ...this.policePool].some(
      (u) => u.active && Math.hypot(u.body.position.x - x, u.body.position.z - z) < r + 2.6
    );
  }

  /** Builds street-following routes once the road network and its colliders exist. */
  _adoptRoutes() {
    const col = this.map.streetColliders;
    const planner = new TrafficRoutes(
      this.map.roadNetwork,
      (x, z) => col.wallHit(x, z, 1.3) || this.map.getSurfaceType(x, z) !== 'UrbanHighwayAsphalt'
    );
    this.routes = TRAFFIC_LOOPS.map((loop, idx) => {
      // Sơn Trà pass and the QL1A corridor already follow their own road
      if (idx === 4 || idx === 6) return null;
      this.stats.routedLoops++;
      // The reverse route is stored back to front, so stepping the index by -1 drives it forwards
      return { 1: planner.route(loop), [-1]: planner.route([...loop].reverse()).reverse() };
    });
    this.stats.blockedLegs = planner.blockedLegs;
    // Junction stop lines, bucketed for the per-frame lookup
    this.gateGrid = new Map();
    for (const g of this.map.roadNetwork.stopGates()) {
      const key = Math.floor(g.x / GATE_CELL) * 100000 + Math.floor(g.z / GATE_CELL);
      if (!this.gateGrid.has(key)) this.gateGrid.set(key, []);
      this.gateGrid.get(key).push(g);
    }
    // Waypoint scan: metres of route centre line inside a house/tree/pole footprint, before and after
    const blockedMetres = (pts) => {
      let hit = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let d = 0; d < len; d += 2) {
          if (col.wallHit(a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len, 1.0)) hit += 2;
        }
      }
      return hit;
    };
    this.stats.waypointScan = { rawBlockedM: 0, routedBlockedM: 0 };
    TRAFFIC_LOOPS.forEach((loop, idx) => {
      this.stats.waypointScan.rawBlockedM += blockedMetres(loop);
      const routed = this.routes[idx];
      this.stats.waypointScan.routedBlockedM += routed
        ? (blockedMetres(routed[1]) + blockedMetres(routed[-1])) / 2
        : blockedMetres(loop);
    });
    for (const u of this.trafficPool) {
      if (u.active && !this._respawn(u, null)) this._parkUnit(u, false);
    }
    for (const p of this.policePool) {
      p.prevWpIdx = 0;
      p.wpIdx = 1;
    }
  }

  /**
   * Puts a traffic unit on a free stretch of its route: clear of houses, trees, poles and other
   * vehicles, and (when `playerPos` is given) 68 m to `maxDist` from the player. False if no spot is free.
   */
  _respawn(u, playerPos, maxDist = 265) {
    const inQL1A = playerPos ? playerPos.z > 1450 : u.loopIdx === 6;
    const loops = playerPos ? (inQL1A ? [6] : [0, 1, 2, 3, 5]) : [u.loopIdx];
    const candidates = [];
    for (const loopIdx of loops) {
      const dir = loopIdx === 6 ? 1 : u.id % 2 === 0 ? 1 : -1;
      const loop = this.routes?.[loopIdx]?.[dir] ?? TRAFFIC_LOOPS[loopIdx];
      for (let i = 0; i < loop.length; i++) {
        if (playerPos) {
          // Legs can be over a kilometre long (QL1A), so range is judged on the leg, not its ends
          const a = loop[i];
          const b = loop[(i + dir + loop.length) % loop.length];
          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const along = ((playerPos.x - a[0]) * dx + (playerPos.z - a[1]) * dz) / (dx * dx + dz * dz || 1);
          const c = Math.min(1, Math.max(0, along));
          const nearest = Math.hypot(a[0] + dx * c - playerPos.x, a[1] + dz * c - playerPos.z);
          const farthest = Math.max(
            Math.hypot(a[0] - playerPos.x, a[1] - playerPos.z),
            Math.hypot(b[0] - playerPos.x, b[1] - playerPos.z)
          );
          if (nearest > maxDist || farthest < 68) continue;
        }
        candidates.push([loopIdx, dir, i]);
      }
    }
    for (let attempt = 0; attempt < 10 && candidates.length; attempt++) {
      const [loopIdx, dir, prevWpIdx] = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
      const loop = this.routes?.[loopIdx]?.[dir] ?? TRAFFIC_LOOPS[loopIdx];
      const wpIdx = (prevWpIdx + dir + loop.length) % loop.length;
      const p0 = loop[prevWpIdx];
      const p1 = loop[wpIdx];
      const segDx = p1[0] - p0[0];
      const segDz = p1[1] - p0[1];
      const segLen = Math.hypot(segDx, segDz) || 1;
      if (loopIdx === 6 && segLen < QL1A_TURN_LEG) continue; // never placed across the QL1A median
      const probe = { kind: u.kind, loopIdx, laneOffset: loopIdx === 6 ? (u.kind === 'moto' ? 2.4 : -1.1) : u.kind === 'moto' ? 5.0 : 2.5 };
      const laneOff = this._laneOffset(probe, p1);
      let sx = 0;
      let sz = 0;
      let inRange = false;
      for (let pick = 0; pick < 12 && !inRange; pick++) {
        const t = 0.15 + Math.random() * 0.7;
        sx = p0[0] + segDx * t + (-segDz / segLen) * laneOff;
        sz = p0[1] + segDz * t + (segDx / segLen) * laneOff;
        const dPlayer = playerPos ? Math.hypot(sx - playerPos.x, sz - playerPos.z) : 100;
        inRange = dPlayer >= 68 && dPlayer <= maxDist;
      }
      if (!inRange) continue;
      const reach = u.kind === 'moto' ? 1.1 : u.kind === 'car' ? 2.3 : 3.8;
      const occupied =
        this._blocked(sx, sz, reach) ||
        this.trafficPool.some(
          (other) =>
            other !== u &&
            other.active &&
            Math.hypot(other.body.position.x - sx, other.body.position.z - sz) < 14
        ) ||
        this.policePool.some(
          (other) => other.active && Math.hypot(other.body.position.x - sx, other.body.position.z - sz) < 14
        );
      if (occupied) {
        this.stats.spawnRejected++;
        continue;
      }

      u.loopIdx = loopIdx;
      u.dir = dir;
      u.prevWpIdx = prevWpIdx;
      u.wpIdx = wpIdx;
      u.laneOffset = probe.laneOffset;
      u.yaw = Math.atan2(-segDz, segDx);
      u.currentSpeed = (loopIdx === 6 ? 20 : u.baseSpeed) * 0.85;
      u.hwLane = undefined;
      u.hwOffset = undefined;
      u.stuckTimer = 0;
      u.reverseTimer = 0;
      u.stuckCount = 0;
      u.knockedTimer = 0;
      const sy = this.map.getElevationAt(sx, sz) + 0.06;
      u.body.position.set(sx, sy, sz);
      u.body.velocity.set(0, 0, 0);
      u.body.angularVelocity.set(0, 0, 0);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, u.yaw, 0));
      u.body.quaternion.set(q.x, q.y, q.z, q.w);
      u.mesh.position.copy(u.body.position);
      u.mesh.quaternion.copy(u.body.quaternion);
      return true;
    }
    return false;
  }

  /**
   * What the unit sees ahead: 'clear', 'follow' (another vehicle in its lane), or a steering
   * correction in radians around a house/tree/pole; 'wall' when both sides are shut.
   */
  _lookAhead(u, playerPos) {
    const pos = u.body.position;
    const fx = Math.cos(u.yaw);
    const fz = -Math.sin(u.yaw);
    const width = u.kind === 'moto' ? 0.6 : u.kind === 'car' ? 1.25 : 1.6;
    const nose = u.kind === 'moto' ? 1.0 : u.kind === 'car' ? 2.2 : 3.8;

    for (const pool of [this.trafficPool, this.policePool]) {
      for (const other of pool) {
        if (other === u || !other.active) continue;
        const dx = other.body.position.x - pos.x;
        const dz = other.body.position.z - pos.z;
        const ahead = dx * fx + dz * fz;
        if (ahead < 0 || ahead > nose + 7.5) continue;
        // A motorbike held at a light queues behind whatever already waits there, across the
        // whole carriageway side: it does not filter past the cars to the front
        const queueing = u.kind === 'moto' && u.atLight && Math.abs(other.currentSpeed ?? 0) < 1.5 && Math.cos((other.yaw || 0) - u.yaw) > 0.7;
        if (Math.abs(dx * fz - dz * fx) >= (queueing ? 6.5 : width + 0.5)) continue;
        // Queueing behind traffic is a normal stop; nose to nose is a jam to recover from
        return Math.cos((other.yaw || 0) - u.yaw) > 0 ? 'follow' : 'wall';
      }
    }
    if (Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z) > AI_SOLID_RADIUS && !u.displaced) return 'clear';

    const hit = (yaw) => {
      const cx = Math.cos(yaw);
      const cz = -Math.sin(yaw);
      for (const dist of [nose + 1.2, nose + 3.6, nose + 6]) {
        if (this._blocked(pos.x + cx * dist, pos.z + cz * dist, width)) return true;
      }
      return false;
    };
    if (!hit(u.yaw)) return 'clear';
    for (const turn of [0.45, -0.45, 0.9, -0.9]) {
      if (!hit(u.yaw + turn)) return turn;
    }
    return 'wall';
  }

  _parkUnit(unit, isPolice = false) {
    unit.active = false;
    unit.mesh.visible = false;
    const base = isPolice ? -4200 : -3400;
    unit.body.position.set(base - unit.id * 30, -85, base - unit.id * 18);
    unit.body.velocity.set(0, 0, 0);
    unit.body.angularVelocity.set(0, 0, 0);
    unit.body.collisionResponse = false;
  }

  _activatePoliceUnit(unit, playerPos) {
    unit.active = true;
    unit.mesh.visible = true;
    unit.body.collisionResponse = true;
    unit.knockedTimer = 0;
    // A cruiser appears at least 75 m away, on ground its whole footprint fits on, clear of other cars
    let sx = 0;
    let sz = 0;
    let found = false;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const range = Math.max(POLICE_SPAWN_MIN, 115 + unit.id * 12 - attempt * 3) + (attempt % 4) * 14;
      sx = Math.max(-1800, Math.min(2150, playerPos.x + Math.cos(angle) * range));
      sz = Math.max(-2200, Math.min(1920, playerPos.z + Math.sin(angle) * range));
      const [rW, rE] = getHanRiverEdges(sz);
      if (sx > rW - 14 && sx < rE + 14) {
        sx = sx < (rW + rE) * 0.5 ? rW - 34 : rE + 34;
      }
      if (Math.hypot(sx - playerPos.x, sz - playerPos.z) < POLICE_SPAWN_MIN) continue;
      if (this._blocked(sx, sz, 2.6)) {
        this.stats.spawnRejected++;
        continue;
      }
      const taken = (other) =>
        other !== unit && other.active && Math.hypot(other.body.position.x - sx, other.body.position.z - sz) < 14;
      if (this.trafficPool.some(taken) || this.policePool.some(taken)) {
        this.stats.spawnRejected++;
        continue;
      }
      found = true;
      break;
    }
    // No free spot this frame: stay parked, the next frame samples again
    if (!found) {
      this._parkUnit(unit, true);
      return false;
    }
    const sy = this.map.getElevationAt(sx, sz) + 0.08;
    unit.body.position.set(sx, sy, sz);
    unit.body.velocity.set(0, 0, 0);
    unit.body.angularVelocity.set(0, 0, 0);
    unit.yaw = Math.atan2(-(playerPos.z - sz), playerPos.x - sx);
    unit.currentSpeed = 0;
    unit.body.quaternion.setFromEuler(0, unit.yaw, 0);
    unit.mesh.position.copy(unit.body.position);
    unit.mesh.quaternion.copy(unit.body.quaternion);
    const st = this.stats;
    st.policeSpawns++;
    st.policeSpawnMin = Math.min(st.policeSpawnMin ?? Infinity, Math.hypot(sx - playerPos.x, sz - playerPos.z));
    if (this._blocked(sx, sz, 2.6)) st.policeSpawnBlocked++;
    return true;
  }

  _recycleFarTrafficNearPlayer(playerPos) {
    if (this.trafficPool.length === 0) return;
    const u = this.trafficPool[this.recycleCursor];
    this.recycleCursor = (this.recycleCursor + 1) % this.trafficPool.length;
    if (!u.active || u.knockedTimer > 0) return;

    const curDist = Math.hypot(u.body.position.x - playerPos.x, u.body.position.z - playerPos.z);
    if (curDist < 330) return;

    this._respawn(u, playerPos);
  }

  setQualityProfile(profile) {
    this.qualityProfile = profile === 'mobile' ? 'mobile' : 'high';
    const maxTraffic = this.qualityProfile === 'high' ? 58 : 18;
    for (let i = 0; i < this.trafficPool.length; i++) {
      const u = this.trafficPool[i];
      const shouldActive = i < maxTraffic;
      if (shouldActive && !u.active) {
        u.active = true;
        u.mesh.visible = true;
        u.body.collisionResponse = true;
        if (!this._respawn(u, null)) {
          const p = this._loop(u)[u.wpIdx];
          u.body.position.set(p[0] + i * 2.5, this.map.getElevationAt(p[0], p[1]) + 0.1, p[1]);
          u.body.velocity.set(0, 0, 0);
        }
      } else if (!shouldActive && u.active) {
        this._parkUnit(u, false);
      }
    }
  }

  addHeat(amount, reasonText = '') {
    if (this.resetGuard > 0) return;
    const prevStars = this.wantedStars;
    this.heatPoints = Math.min(500, this.heatPoints + amount);
    this.quietTimer = 0;
    this.evadeTimer = 0;
    this.isEvading = false;

    const newStars = Math.min(5, Math.max(this.wantedStars, Math.ceil(this.heatPoints / 85)));
    if (newStars !== prevStars) {
      this.wantedStars = newStars;
      if (this.onWantedChanged) this.onWantedChanged(this.wantedStars, false);
      if (this.onEventBanner && reasonText) {
        this.onEventBanner(`CSGT TRUY NÃ ${this.wantedStars} SAO — ${reasonText}`, '#ef4444');
      }
    }
  }

  triggerPrototypeHeistWanted() {
    this.cash += 1000;
    this.heatPoints = Math.max(this.heatPoints, 255);
    this.wantedStars = Math.max(this.wantedStars, 3);
    this.quietTimer = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this.audio.playAlarmChime();
    if (this.onWantedChanged) this.onWantedChanged(this.wantedStars, false);
    if (this.onEventBanner) {
      this.onEventBanner('LẤY SIÊU XE MARINA! +$1,000 • CSGT TRUY NÃ 3 SAO!', '#f43f5e');
    }
  }

  triggerTollSmashWanted() {
    this.audio.playAlarmChime();
    this.addHeat(110, 'HÚC GÃY BARIE TRẠM KIỂM SOÁT!');
  }

  clearWanted(isGarage = false) {
    if (this.wantedStars === 0 && !isGarage) return;
    const prev = this.wantedStars;
    this.wantedStars = 0;
    this.heatPoints = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this._clearRoadblock();
    if (prev > 0) {
      this.cash += isGarage ? 0 : prev * 180;
      if (this.onWantedChanged) this.onWantedChanged(0, false);
      if (this.onEventBanner) {
        this.onEventBanner(
          isGarage ? 'ĐÃ SƠN XE & XÓA TRUY NÃ!' : `CẮT ĐUÔI CSGT THÀNH CÔNG! +$${prev * 180}`,
          '#10b981'
        );
      }
    }
  }

  /** After a teleport or car change: no wanted level, no reward, no cruiser left on the player's tail. */
  resetPursuit() {
    const prev = this.wantedStars;
    this.wantedStars = 0;
    this.heatPoints = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this.playerBumpTimer = 0;
    this._clearRoadblock();
    for (const p of this.policePool) if (p.active) this._parkUnit(p, true);
    if (prev > 0 && this.onWantedChanged) this.onWantedChanged(0, false);
  }

  /** R pressed: for a few seconds nearby cruisers hold still and nothing adds to the wanted level. */
  startResetGuard() {
    this.resetGuard = RESET_GUARD_S;
    this.playerBumpTimer = 0;
    const prev = this.wantedStars;
    this.wantedStars = 0;
    this.heatPoints = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this._clearRoadblock();
    if (prev > 0 && this.onWantedChanged) this.onWantedChanged(0, false);
  }

  onPlayerCollision(impactSpeed, hitBody) {
    if (this.resetGuard > 0) return;
    const hitPolice = this.policePool.some((p) => p.body === hitBody);
    const hitTraffic = this.trafficPool.some((t) => t.body === hitBody);
    // Being run into by another vehicle, or bounced by it into the next car or wall, is not the
    // player's offence: only the player's own speed towards what was hit counts
    if (this.shovedTimer > 0) {
      if (hitPolice || hitTraffic) this.shovedTimer = 1.5;
      return;
    }
    if (hitPolice || hitTraffic) {
      const dx = hitBody.position.x - this.playerBody.position.x;
      const dz = hitBody.position.z - this.playerBody.position.z;
      const closing = (this.playerPrevVel.x * dx + this.playerPrevVel.z * dz) / (Math.hypot(dx, dz) || 1);
      if (closing < 3) {
        // Only a vehicle that came at the player shoves it; a slow scrape excuses nothing later
        const incoming = -(hitBody.velocity.x * dx + hitBody.velocity.z * dz) / (Math.hypot(dx, dz) || 1);
        if (incoming > 1.5 || impactSpeed >= 6.0) this.shovedTimer = 1.5;
        return;
      }
      if (impactSpeed < 6.0) return;
      if (hitPolice) this.addHeat(95, 'VA CHẠM XE CẢNH SÁT GIAO THÔNG!');
      else this.addHeat(48, 'GÂY VA CHẠM GIAO THÔNG');
    } else if (impactSpeed > 19) {
      this.addHeat(22, 'PHÁ HOẠI CÔNG TRÌNH');
    }
  }

  _clearRoadblock() {
    this.roadblockActiveKey = null;
    for (let i = 0; i < this.roadblockBodies.length; i++) {
      const rb = this.roadblockBodies[i];
      rb.mesh.visible = false;
      rb.body.position.set(-4800 - i * 35, -95, -4800);
      rb.body.collisionResponse = false;
    }
  }

  _placeRoadblock(key, bx, by, bz, axisZ = false, label = '') {
    if (this.roadblockActiveKey === key) return;
    this.roadblockActiveKey = key;
    const offsets = axisZ
      ? [
          [-4.4, 0, Math.PI / 2 + 0.35],
          [4.4, 0, Math.PI / 2 - 0.35],
          [0, -2.5, Math.PI / 2],
          [0, 2.5, Math.PI / 2],
        ]
      : [
          [0, -4.4, 0.35],
          [0, 4.4, -0.35],
          [-2.6, 0, 0],
          [2.6, 0, 0],
        ];
    for (let i = 0; i < this.roadblockBodies.length; i++) {
      const rb = this.roadblockBodies[i];
      const [ox, oz, rot] = offsets[i];
      rb.mesh.visible = true;
      rb.mesh.position.set(bx + ox, by + 0.55, bz + oz);
      rb.mesh.rotation.set(0, rot, 0);
      rb.body.position.set(bx + ox, by + 0.55, bz + oz);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0));
      rb.body.quaternion.set(q.x, q.y, q.z, q.w);
      rb.body.collisionResponse = true;
    }
    if (this.onEventBanner && label) {
      this.onEventBanner(`CHỐT CHẶN CSGT: ${label}!`, '#f59e0b');
    }
  }

  _updateTacticalRoadblock(playerPos, playerVel) {
    if (this.wantedStars < 3) {
      if (this.roadblockActiveKey) this._clearRoadblock();
      return;
    }

    if (Math.abs(playerPos.z + 8) < 28 && playerPos.x > -350 && playerPos.x < 430 && Math.abs(playerVel.x) > 7) {
      const bx = playerVel.x > 0 ? 445 : -368;
      const bz = playerVel.x > 0 ? -21 : 6;
      if (Math.abs(playerPos.x - bx) > 35) {
        this._placeRoadblock(`dr_${bx}`, bx, 0, bz, false, 'ĐẦU CẦU RỒNG');
      }
      return;
    }
    if (Math.abs(playerPos.z + 1228) < 48 && playerPos.x > -320 && playerPos.x < 255 && Math.abs(playerVel.x) > 7) {
      const bx = playerVel.x > 0 ? 266 : -330;
      const bz = playerVel.x > 0 ? -1267 : -1188;
      if (Math.abs(playerPos.x - bx) > 35) {
        this._placeRoadblock(`sh_${bx}`, bx, 0, bz, false, 'ĐẦU CẦU SÔNG HÀN');
      }
      return;
    }
    if (Math.abs(playerPos.z - 1196) < 65 && playerPos.x > -155 && playerPos.x < 660 && Math.abs(playerVel.x) > 7) {
      const bx = playerVel.x > 0 ? 670 : -166;
      const bz = playerVel.x > 0 ? 1137 : 1255;
      if (Math.abs(playerPos.x - bx) > 35) {
        this._placeRoadblock(`ttl_${bx}`, bx, 0, bz, false, 'ĐẦU CẦU TRẦN THỊ LÝ');
      }
      return;
    }

    if (this.roadblockActiveKey) {
      const rbPos = this.roadblockBodies[0].body.position;
      if (Math.hypot(playerPos.x - rbPos.x, playerPos.z - rbPos.z) > 190) {
        this._clearRoadblock();
      }
    }
  }

  /**
   * Junction rule for unit `u` heading (fx, fz): the speed cap that brings it to rest on the stop
   * line ahead, or null when it may carry on. It waits on a red/yellow light and whenever it could
   * not clear the junction (a vehicle stopped just past the far side): never stop inside the box.
   */
  _junctionHold(u, fx, fz, elapsed) {
    if (!this.gateGrid) return null;
    const pos = u.body.position;
    const nose = u.kind === 'moto' ? 1.0 : u.kind === 'car' ? 2.2 : 3.8;
    const cx = Math.floor(pos.x / GATE_CELL);
    const cz = Math.floor(pos.z / GATE_CELL);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const cell = this.gateGrid.get(i * 100000 + j);
        if (!cell) continue;
        for (const g of cell) {
          if (g.dx * fx + g.dz * fz < 0.7) continue;
          const rx = g.x - pos.x;
          const rz = g.z - pos.z;
          const ahead = rx * g.dx + rz * g.dz - nose; // nose to stop line
          if (ahead < -0.8 || ahead > GATE_BRAKE_M) continue; // past the line: committed, clear the box
          if (Math.abs(rx * g.dz - rz * g.dx) > g.halfW + 0.5) continue;
          const signal = this.signalFor?.(g.x, g.z, g.dx, g.dz, elapsed);
          let hold = signal === 'R' || (signal === 'Y' && ahead > 2);
          if (!hold) {
            // Room on the far side? A stopped vehicle within two car lengths of the exit blocks it
            for (const pool of [this.trafficPool, this.policePool]) {
              for (const o of pool) {
                if (o === u || !o.active || Math.abs(o.currentSpeed ?? 0) > 1.5) continue;
                // Only a vehicle going my way sits in my exit: the oncoming queue waits at its own line there
                if (Math.cos(o.yaw) * g.dx - Math.sin(o.yaw) * g.dz < 0.3) continue;
                const ox = o.body.position.x - g.x;
                const oz = o.body.position.z - g.z;
                const along = ox * g.dx + oz * g.dz;
                if (along > g.box - 2 && along < g.box + nose * 2 + 6 && Math.abs(ox * g.dz - oz * g.dx) < g.halfW) hold = true;
              }
            }
            if (hold) this.stats.boxHolds += 1;
          }
          if (hold) return Math.max(0, ahead - 0.2) * 1.4;
        }
      }
    }
    return null;
  }

  /**
   * Cầu Sông Hàn swing span. `state`: 0 closed, 1 about to open (span still in line), 2 turned.
   * Vehicles heading for the span wait at its ends; those already on it drive off before it turns.
   */
  _bridgeHold(pos, yaw, state) {
    if (!state) return false;
    const dx = SONG_HAN_PIVOT.x - pos.x;
    const dz = SONG_HAN_PIVOT.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > SWING_WAIT_OUTER) return false;
    if (d < SWING_HALF_SPAN) return state === 2;
    return dx * Math.cos(yaw) - dz * Math.sin(yaw) > 0;
  }

  /** Any vehicle still on the swing span (the bridge waits for them before turning). */
  isSwingSpanOccupied() {
    for (const pool of [this.trafficPool, this.policePool]) {
      for (const u of pool) {
        // A vehicle still rolling up to the span end counts too: it may coast onto the deck
        const reach = SWING_HALF_SPAN + (Math.abs(u.currentSpeed ?? 0) > 0.5 ? 8 : 0);
        if (u.active && Math.hypot(u.body.position.x - SONG_HAN_PIVOT.x, u.body.position.z - SONG_HAN_PIVOT.z) < reach) return true;
      }
    }
    return false;
  }

  _steerTowards(unit, targetX, targetZ, targetSpeed, dt, isSongHanOpen, leanMoto = false) {
    const pos = unit.body.position;
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      const loop = this._loop(unit);
      const p = loop[unit.wpIdx % loop.length];
      unit.body.position.set(p[0], this.map.getElevationAt(p[0], p[1]) + 0.1, p[1]);
      unit.body.velocity.set(0, 0, 0);
      unit.yaw = 0;
      return;
    }

    const dx = targetX - pos.x;
    const dz = targetZ - pos.z;
    const desiredYaw = Math.atan2(-dz, dx);

    let diff = desiredYaw - (Number.isFinite(unit.yaw) ? unit.yaw : 0);
    diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

    const turnRate = unit.kind === 'moto' ? 4.8 : unit.kind === 'semi' || unit.kind === 'bus' ? 2.2 : 3.3;
    unit.yaw = (Number.isFinite(unit.yaw) ? unit.yaw : 0) + Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);

    let desiredSpd = targetSpeed;
    if (this._bridgeHold(pos, unit.yaw, isSongHanOpen)) desiredSpd = 0;

    unit.currentSpeed += (desiredSpd - unit.currentSpeed) * Math.min(1, dt * 3.6);
    const vx = Math.cos(unit.yaw) * unit.currentSpeed;
    const vz = -Math.sin(unit.yaw) * unit.currentSpeed;
    const groundY = this.map.getElevationAt(pos.x, pos.z);

    unit.body.velocity.set(vx, unit.body.velocity.y * 0.72 + (groundY - pos.y) * 9, vz);
    unit.body.angularVelocity.set(0, 0, 0);

    const lean = leanMoto ? Math.max(-0.34, Math.min(0.34, -diff * 0.5)) : 0;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, unit.yaw, 0, 'YXZ'));
    unit.body.quaternion.set(q.x, q.y, q.z, q.w);
  }

  update(dt, elapsed, playerCar, isSongHanOpen) {
    this.playerBody = playerCar.chassisBody;
    // Car-on-car contacts push sideways; overlapping boxes must not launch or roll the player
    if (this.playerBumpTimer > 0) {
      this.playerBumpTimer -= dt;
      const b = this.playerBody;
      if (b.velocity.y > 0.6) b.velocity.y = 0.6;
      b.angularVelocity.x *= 0.6;
      b.angularVelocity.z *= 0.6;
    }
    if (this.resetGuard > 0) this.resetGuard -= dt;
    this.playerPrevVel.copy(this.playerBody.velocity);
    if (this.shovedTimer > 0) this.shovedTimer -= dt;
    if (this.wantedStars > 0) {
      this.quietTimer += dt;
      if (this.quietTimer >= WANTED_QUIET_S + WANTED_STAR_S) {
        this.quietTimer = WANTED_QUIET_S;
        if (this.wantedStars > 1) {
          this.wantedStars--;
          // One star's worth of heat goes; what was earned towards the next star is kept
          this.heatPoints = Math.max(0, Math.min(this.heatPoints - 85, this.wantedStars * 85));
          if (this.onWantedChanged) this.onWantedChanged(this.wantedStars, this.isEvading);
          if (this.onEventBanner) this.onEventBanner(`TRUY NÃ GIẢM CÒN ${this.wantedStars} SAO`, '#10b981');
        } else {
          this.clearWanted(false);
        }
      }
    }
    const pPos = playerCar.chassisBody.position;
    const pVel = playerCar.chassisBody.velocity;
    const pVec = new THREE.Vector3(pPos.x, pPos.y, pPos.z);

    if (!this.routes && this.map.roadNetwork && this.map.streetColliders) this._adoptRoutes();

    this.recycleTimer += dt;
    if (this.recycleTimer >= 0.12) {
      this.recycleTimer = 0;
      this._recycleFarTrafficNearPlayer(pPos);
    }

    for (const gp of [GARAGE_POS, GARAGE_NORTH_POS]) {
      if (Math.hypot(pPos.x - gp.x, pPos.z - gp.z) < 6.5 && (this.wantedStars > 0 || playerCar.health < 95)) {
        playerCar.repairAndClear();
        this.clearWanted(true);
        this.audio.playStuntChime();
        break;
      }
    }

    const hazardBlink = Math.sin(elapsed * 7) > 0;

    const trafficDrawDist = this.qualityProfile === 'high' ? 460 : 280;
    for (const u of this.trafficPool) {
      if (!u.active) continue;
      u.mesh.visible =
        Math.hypot(u.body.position.x - pPos.x, u.body.position.z - pPos.z) < trafficDrawDist;

      if (u.hazardMat) {
        u.hazardMat.color.setHex(hazardBlink ? 0xf59e0b : 0x78350f);
      }

      if (u.knockedTimer > 0) {
        u.knockedTimer -= dt;
        u.displaced = true;
        u.body.collisionFilterMask = COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.WALL | COLLISION_GROUPS.GROUND;
        // A shunted car slides and spins; box-on-box contacts must not launch it
        if (u.body.velocity.y > 0.6) u.body.velocity.y = 0.6;
        u.body.angularVelocity.x *= 0.8;
        u.body.angularVelocity.z *= 0.8;
        u.mesh.position.copy(u.body.position);
        u.mesh.quaternion.copy(u.body.quaternion);
        continue;
      }

      const loop = this._loop(u);
      if (u.wpIdx >= loop.length || u.prevWpIdx >= loop.length) {
        u.prevWpIdx = 0;
        u.wpIdx = (u.dir + loop.length) % loop.length;
      }
      const wp = loop[u.wpIdx];
      const prevWp = loop[u.prevWpIdx];
      const pos = u.body.position;
      const segDx = wp[0] - prevWp[0];
      const segDz = wp[1] - prevWp[1];
      const segLen = Math.hypot(segDx, segDz) || 1;
      const laneOffset = this._laneOffset(u, wp);
      let tx = wp[0] + (-segDz / segLen) * laneOffset;
      let tz = wp[1] + (segDx / segLen) * laneOffset;

      if (Math.hypot(tx - pos.x, tz - pos.z) < 11.5) {
        u.prevWpIdx = u.wpIdx;
        u.wpIdx = (u.wpIdx + u.dir + loop.length) % loop.length;
        // QL1A: the carriageways are split by a median for their whole length, so a vehicle at the
        // end of one does not drive across to the other; it comes back on a free stretch of road
        if (u.loopIdx === 6) {
          const a = loop[u.prevWpIdx];
          const b = loop[u.wpIdx];
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) < QL1A_TURN_LEG) {
            if (!this._respawn(u, pPos)) this._parkUnit(u, false);
            continue;
          }
        }
      }

      let spd = u.baseSpeed;
      const highway = u.loopIdx === 6 && segLen > 200 ? this._highwayDrive(u, prevWp, segDx / segLen, segDz / segLen, segLen, playerCar, dt) : null;
      if (highway) ({ spd, tx, tz } = highway);
      else if (u.loopIdx === 6) spd = 7; // the turn between the two carriageways
      let validStop = this._bridgeHold(pos, u.yaw, isSongHanOpen);
      const dPlayer = Math.hypot(pPos.x - pos.x, pPos.z - pos.z);
      if (dPlayer < 17 && !highway) {
        const dot = ((pPos.x - pos.x) * Math.cos(u.yaw) + (pPos.z - pos.z) * -Math.sin(u.yaw)) / (dPlayer || 1);
        if (dot > 0.55) {
          spd = 0;
          validStop = true;
          if (playerCar.speedKmh > 45 && dPlayer < 14) this.audio.playHorn();
        }
      }

      // Near the player AI vehicles are solid against houses, trees, poles and guardrails
      const solid = dPlayer < AI_SOLID_RADIUS || u.displaced;
      u.body.collisionFilterMask = solid
        ? COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.WALL
        : COLLISION_GROUPS.VEHICLE;

      if (u.reverseTimer > 0) {
        // Stuck recovery: back out while turning away from the obstacle
        u.reverseTimer -= dt;
        u.yaw += u.reverseTurn * dt;
        spd = -3.2;
        tx = pos.x + Math.cos(u.yaw) * 10;
        tz = pos.z - Math.sin(u.yaw) * 10;
      } else {
        const ahead = this._lookAhead(u, pPos);
        if (ahead === 'follow') {
          // On the highway the gap is held by speed (see _highwayDrive); this close it only eases off harder
          spd = highway ? Math.min(spd, Math.max(0, (highway.leaderSpeed ?? 0) - 3)) : 0;
          validStop = true;
          this.stats.frontBrakes += dt;
        } else if (ahead === 'wall') {
          spd = 0;
          this.stats.frontBrakes += dt;
        } else if (ahead !== 'clear') {
          // Steer round the obstacle at reduced speed
          spd = Math.min(spd, 5.5);
          tx = pos.x + Math.cos(u.yaw + ahead) * 10;
          tz = pos.z - Math.sin(u.yaw + ahead) * 10;
          u.avoidTurn = ahead;
          this.stats.avoidSteers += dt;
        }

        const fx = Math.cos(u.yaw);
        const fz = -Math.sin(u.yaw);
        const cap = this._junctionHold(u, fx, fz, elapsed);
        u.atLight = cap !== null;
        if (cap !== null && cap < spd) {
          spd = cap;
          validStop = true;
        }
        // Against the lane (dot <= 0 with the route direction) for over a second: put it back on its lane
        const lane = this.map.roadNetwork?.laneDirAt(pos.x, pos.z, 2);
        const againstOneWay = Boolean(lane?.road.paired) && fx * lane.dx + fz * lane.dz < -0.3;
        if ((fx * segDx + fz * segDz <= 0 || againstOneWay) && ahead === 'clear') {
          u.wrongWayTimer = (u.wrongWayTimer || 0) + dt;
          this.stats.wrongWaySeconds += dt;
          if (u.wrongWayTimer > 1.2) {
            u.wrongWayTimer = 0;
            if (this._respawn(u, pPos) || this._respawn(u, pPos, Infinity)) {
              this.stats.wrongWayRespawns++;
              continue;
            }
          }
        } else u.wrongWayTimer = 0;

        // Stuck: wants to move but has not for 4.5 s (queues and red-light style stops excluded)
        const moved = Math.hypot(pos.x - (u.lastX ?? pos.x), pos.z - (u.lastZ ?? pos.z)) / dt;
        if (!validStop && moved < STUCK_SPEED) u.stuckTimer = (u.stuckTimer || 0) + dt;
        else if (moved > STUCK_SPEED * 2) {
          u.stuckTimer = 0;
          if (moved > 4) u.stuckCount = 0;
        }
        if (u.stuckTimer > STUCK_TIME) {
          u.stuckTimer = 0;
          u.stuckCount = (u.stuckCount || 0) + 1;
          const hidden = dPlayer > 60;
          if ((hidden || u.stuckCount > 2) && (this._respawn(u, pPos) || this._respawn(u, pPos, Infinity))) {
            this.stats.stuckRespawns++;
            u.displaced = false;
            continue;
          }
          u.reverseTimer = 1.6;
          u.reverseTurn = (u.avoidTurn || 0) >= 0 ? -0.7 : 0.7;
          this.stats.stuckReversals++;
        }
      }
      u.lastX = pos.x;
      u.lastZ = pos.z;
      // Shoved off its lane by the player: stay solid until back on the route
      if (u.displaced && Math.abs((pos.x - prevWp[0]) * segDz - (pos.z - prevWp[1]) * segDx) / segLen < (wp[2] ?? 8) + 1) {
        u.displaced = false;
      }

      this._steerTowards(u, tx, tz, spd, dt, isSongHanOpen, u.kind === 'moto');
      if (u.frontWheel && u.rearWheel) {
        const wheelSpin = (u.currentSpeed * dt) / 0.24;
        u.frontWheel.rotation.z -= wheelSpin;
        u.rearWheel.rotation.z -= wheelSpin;
      }
      u.mesh.position.copy(u.body.position);
      u.mesh.quaternion.copy(u.body.quaternion);
      setCarLod(u.mesh, Math.hypot(pPos.x - u.body.position.x, pPos.z - u.body.position.z));
    }

    // Active Vietnamese CSGT Police Cruisers with Dual-Burst Optical LED Strobe Pattern!
    const maxPoliceCap = this.qualityProfile === 'high' ? 7 : 4;
    const desiredPolice = this.wantedStars === 0 ? 3 : Math.min(maxPoliceCap, 2 + this.wantedStars);
    let minDist = Infinity;
    const chasing = this.wantedStars > 0;

    for (let i = 0; i < this.policePool.length; i++) {
      const p = this.policePool[i];
      if (i < desiredPolice && !p.active) {
        if (!this._activatePoliceUnit(p, pVec)) continue;
      } else if (i >= desiredPolice && p.active) {
        this._parkUnit(p, true);
        continue;
      }
      if (!p.active) continue;

      const distToPlayer = Math.hypot(pPos.x - p.body.position.x, pPos.z - p.body.position.z);
      if (distToPlayer < minDist) minDist = distToPlayer;

      if (!chasing && !(this.resetGuard > 0) && distToPlayer < 28 && playerCar.speedKmh > 125) {
        this.addHeat(90, 'CHẠY QUÁ TỐC ĐỘ QUA XE TUẦN TRA CSGT!');
      }

      p.held = this.resetGuard > 0 && distToPlayer < RESET_GUARD_RADIUS && (!chasing || p.knockedTimer > 0 || p.currentSpeed < 1.5);
      // A knocked cruiser needs the ground under it; a driven one follows the terrain itself
      p.body.collisionFilterMask =
        p.knockedTimer > 0 ? COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.GROUND | COLLISION_GROUPS.WALL : COLLISION_GROUPS.VEHICLE;
      if (p.knockedTimer > 0) {
        p.knockedTimer -= dt;
        if (p.body.velocity.y > 0.6) p.body.velocity.y = 0.6;

      } else if (!chasing) {
        setCarLod(p.mesh, distToPlayer);
        if (distToPlayer > 480) {
          p.loopIdx = pPos.z > 1450 ? 6 : i % 4;
          const lp = this._loop(p);
          p.prevWpIdx = 0;
          p.wpIdx = 1 % lp.length;
          const p0 = lp[0];
          const p1 = lp[p.wpIdx];
          const sx = p0[0] + (p1[0] - p0[0]) * 0.35;
          const sz = p0[1] + (p1[1] - p0[1]) * 0.35;
          if (Math.hypot(sx - pPos.x, sz - pPos.z) > 65) {
            p.body.position.set(sx, this.map.getElevationAt(sx, sz) + 0.08, sz);
            p.yaw = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);
          }
        }
        const loop = this._loop(p);
        if (p.wpIdx >= loop.length || p.prevWpIdx >= loop.length) {
          p.prevWpIdx = 0;
          p.wpIdx = 1;
        }
        const wp = loop[p.wpIdx];
        const prevWp = loop[p.prevWpIdx];
        const segDx = wp[0] - prevWp[0];
        const segDz = wp[1] - prevWp[1];
        const segLen = Math.hypot(segDx, segDz) || 1;
        const off = this._laneOffset(p, wp);
        const tx = wp[0] + (-segDz / segLen) * off;
        const tz = wp[1] + (segDx / segLen) * off;
        if (Math.hypot(tx - p.body.position.x, tz - p.body.position.z) < 11.5) {
          p.prevWpIdx = p.wpIdx;
          p.wpIdx = (p.wpIdx + 1) % loop.length;
        }
        // After R a patrol passing within 25 m pulls up as well
        if (p.held) p.currentSpeed *= Math.max(0, 1 - dt * 12);
        this._steerTowards(p, tx, tz, p.held ? 0 : 14, dt, isSongHanOpen, false);
      } else {
        if ((distToPlayer > 270 || p.body.position.y < -1.4) && !this._activatePoliceUnit(p, pVec)) continue;

        let aimX = pPos.x;
        let aimZ = pPos.z;
        if (this.wantedStars >= 3 && distToPlayer < 26) {
          aimX += p.pitSide * 1.4;
          aimZ += p.pitSide * 1.4;
        }

        const [pW, pE] = getHanRiverEdges(pPos.z);
        const [cW, cE] = getHanRiverEdges(p.body.position.z);
        const acrossHan =
          (p.body.position.x < cW && pPos.x > pE) || (p.body.position.x > cE && pPos.x < pW);
        if (acrossHan) {
          let bz = -8;
          let entryW = -360;
          let entryE = 440;
          if (Math.abs(pPos.z - 1196) < Math.abs(pPos.z + 8)) {
            bz = 1196;
            entryW = -165;
            entryE = 665;
          } else if (!isSongHanOpen && Math.abs(pPos.z + 1228) < Math.abs(pPos.z + 8)) {
            bz = -1228;
            entryW = -325;
            entryE = 262;
          }
          if (Math.abs(p.body.position.z - bz) > 35) {
            aimX = p.body.position.x < (cW + cE) * 0.5 ? entryW : entryE;
            aimZ = bz;
          } else {
            aimX = p.body.position.x < (cW + cE) * 0.5 ? entryE : entryW;
            aimZ = bz;
          }
        }

        const held = this.resetGuard > 0 && distToPlayer < RESET_GUARD_RADIUS;
        // Outside the radius a cruiser slows on the way in, so it is stopped when it gets there
        const approach = this.resetGuard > 0 ? Math.min(1, Math.max(0, (distToPlayer - RESET_GUARD_RADIUS) / 30)) : 1;
        let chaseSpeed = held ? 0 : (24 + this.wantedStars * 3.8) * approach;
        // A cruiser brakes at CSGT_BRAKE so that it has matched the speed of the car it follows
        // CSGT_STOP_GAP behind it: it stops short of a standing car, and reaches a moving one no more
        // than CSGT_PIT_CLOSING faster than it, which shoves but cannot roll it
        const playerSpeed = Math.hypot(pVel.x, pVel.z);
        const standing = playerSpeed < CSGT_STANDING_SPEED;
        const closing = Math.sqrt(2 * CSGT_BRAKE * Math.max(0, distToPlayer - CSGT_STOP_GAP));
        // Only the speed at which the car moves away from the cruiser raises the allowance: a car
        // coming at the cruiser must not make it charge
        const away = distToPlayer > 0.1 ? Math.max(0, (pVel.x * (pPos.x - p.body.position.x) + pVel.z * (pPos.z - p.body.position.z)) / distToPlayer) : 0;
        let cap = standing ? closing : away + CSGT_PIT_CLOSING + closing;
        // Cruisers queue behind the one in front instead of bumping it into the car they follow
        for (const q of this.policePool) {
          if (q === p || !q.active) continue;
          const qx = q.body.position.x - p.body.position.x;
          const qz = q.body.position.z - p.body.position.z;
          const dq = Math.hypot(qx, qz);
          // Only a cruiser in this one's path: ahead of it and within a car's width of its line
          if (dq > 30 || qx * Math.cos(p.yaw) - qz * Math.sin(p.yaw) <= 0) continue;
          if (Math.abs(qx * Math.sin(p.yaw) + qz * Math.cos(p.yaw)) > CSGT_QUEUE_LANE) continue;
          if (Math.hypot(pPos.x - q.body.position.x, pPos.z - q.body.position.z) >= distToPlayer) continue;
          cap = Math.min(cap, Math.max(0, q.currentSpeed) + Math.sqrt(2 * CSGT_BRAKE * Math.max(0, dq - CSGT_QUEUE_GAP)));
        }
        chaseSpeed = Math.min(chaseSpeed, cap);
        p.currentSpeed = Math.min(p.currentSpeed, cap);
        if (held) p.currentSpeed *= Math.max(0, 1 - dt * 12);
        this._steerTowards(p, aimX, aimZ, chaseSpeed, dt, isSongHanOpen, false);
        if (held && p.currentSpeed < 0.5) {
          p.body.velocity.x = 0;
          p.body.velocity.z = 0;
        }
      }

      // Authentic Dual-Burst Police LED Strobe (double-flash Red -> double-flash Blue!)
      const sc = p.strobeCtrl;
      if (sc) {
        const sub = ((elapsed + i * 0.21) * (chasing ? 15 : 6.5)) % 4;
        const redOn = sub < 0.65 || (sub > 0.95 && sub < 1.65);
        const blueOn = (sub > 2.0 && sub < 2.65) || (sub > 2.95 && sub < 3.65);

        sc.redMat.color.setHex(redOn ? 0xff1e1e : 0x520909);
        sc.blueMat.color.setHex(blueOn ? 0x38bdf8 : 0x0c2461);

        if (sc.redFlare) {
          sc.redFlare.visible = redOn && (chasing || distToPlayer < 160);
          sc.redFlare.material.opacity = chasing ? 0.95 : 0.65;
          sc.redFlare.scale.set(chasing ? 1.15 : 0.78, chasing ? 0.72 : 0.48, 1);
        }
        if (sc.blueFlare) {
          sc.blueFlare.visible = blueOn && (chasing || distToPlayer < 160);
          sc.blueFlare.material.opacity = chasing ? 0.95 : 0.65;
          sc.blueFlare.scale.set(chasing ? 1.15 : 0.78, chasing ? 0.72 : 0.48, 1);
        }
        if (sc.lightBeacon) {
          sc.lightBeacon.intensity = chasing && this.qualityProfile === 'high' && i < 2 ? 20 : 0;
          sc.lightBeacon.visible = sc.lightBeacon.intensity > 0;
          sc.lightBeacon.color.setHex(redOn ? 0xff2222 : 0x0088ff);
        }
      }

      p.mesh.position.copy(p.body.position);
      p.mesh.quaternion.copy(p.body.quaternion);
      setCarLod(p.mesh, distToPlayer);
      p.mesh.visible = distToPlayer < 450; // beyond the fog; the CSGT kit alone is 20 draw calls
    }

    this.nearestPoliceDist = minDist;
    this._updateTacticalRoadblock(pPos, pVel);

    if (this.wantedStars >= 4) {
      const sweepX = pPos.x + Math.sin(elapsed * 1.3) * 7;
      const sweepZ = pPos.z + Math.cos(elapsed * 1.1) * 7;
      this.heliLight.intensity = 95;
      this.heliLight.position.set(pPos.x - 12, 68, pPos.z - 10);
      this.heliLight.target.position.set(sweepX, 0, sweepZ);
      this.heliDisc.visible = true;
      this.heliDisc.position.set(sweepX, this.map.getElevationAt(sweepX, sweepZ) + 0.08, sweepZ);
    } else {
      this.heliLight.intensity = 0;
      this.heliDisc.visible = false;
    }

    if (this.wantedStars > 0) {
      const inAlley = this.map.isInNarrowAlley(pPos.x, pPos.z);
      const evadeThreshold = inAlley ? 75 : this.wantedStars >= 4 ? 160 : 125;
      if (this.nearestPoliceDist > evadeThreshold) {
        this.evadeTimer += dt * (inAlley ? 1.85 : 1.0);
        if (!this.isEvading) {
          this.isEvading = true;
          if (this.onWantedChanged) this.onWantedChanged(this.wantedStars, true);
        }
        if (this.evadeTimer >= 10.5) {
          this.clearWanted(false);
          this.audio.playStuntChime();
        }
      } else {
        this.evadeTimer = Math.max(0, this.evadeTimer - dt * 2);
        if (this.isEvading) {
          this.isEvading = false;
          if (this.onWantedChanged) this.onWantedChanged(this.wantedStars, false);
        }
      }
    }
  }

  getPolicePositions() {
    const out = [];
    for (const p of this.policePool) {
      if (p.active) out.push({ x: p.body.position.x, z: p.body.position.z });
    }
    return out;
  }
}
