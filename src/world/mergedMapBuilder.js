import { ditherFade } from '../render/ditherFade.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetUrl } from '../assetBase.js';
import { RealRoadNetwork, SYNTHETIC_ROADS } from './realRoadNetwork.js';
import { buildParkedCars } from './parkingLots.js';
import { RealRowHouses } from './realRowHouses.js';
import { ProximityColliders } from './proximityColliders.js';
import { getPbrMaps, getWaterNormalMap, applyWorldSpaceUv, applyGroundDetail } from '../render/realism.js';
import * as CANNON from 'cannon-es';

export const COLLISION_GROUPS = {
  GROUND: 1,
  VEHICLE: 2,
  PROP: 4,
  WALL: 8,
};

import { latLngToWorld, tileToLatLng } from './geo.js';
export const WATER_LEVEL = -1.5;
export const BRIDGE_DECK_Y = 4.4;

// Exact WGS84-projected metric coordinates (Origin 0,0 = Center of Cầu Rồng: 16.06110°N, 108.22745°E)
// The aerial mosaic is the 5 x 5 block of zoom-15 map tiles x 26233-26237, y 14900-14904; its world
// footprint comes from the same lat/lng mapping as everything else
const SAT_NW = latLngToWorld(...Object.values(tileToLatLng(26233, 14900, 15)));
const SAT_SE = latLngToWorld(...Object.values(tileToLatLng(26238, 14905, 15)));
export const SAT_BOUNDS = { minX: SAT_NW.x, minZ: SAT_NW.z, maxX: SAT_SE.x, maxZ: SAT_SE.z };

// Mỹ Khê GPS point: the one definition read by the region list (teleport, beacon, arrival check,
// minimap marker) and by the GPS road graph
export const MYKHE_SPAWN = Object.freeze({ x: 1907, y: 1.1, z: -420, yaw: 0.235 }); // nose square to the shoreline, sea ahead

export const REGIONS = [
  {
    id: 'caurong',
    name: 'Cầu Rồng • Nguyễn Văn Linh – Võ Văn Kiệt',
    shortName: '1. Cầu Rồng',
    color: '#facc15',
    center: { x: 40, z: -8 },
    spawn: { x: -415, y: 1.1, z: 14, yaw: 0.034 },
    desc: 'Trục đại lộ thực tế nối Sân bay qua Cầu Rồng 666m phun lửa thẳng ra biển Mỹ Khê.',
  },
  {
    id: 'songhan',
    name: 'Cầu Sông Hàn • Đường Bạch Đằng – Lê Duẩn',
    shortName: '2. Cầu Sông Hàn',
    color: '#38bdf8',
    center: { x: -35, z: -1227 },
    spawn: { x: -355, y: 1.1, z: -1184, yaw: 0.132 },
    desc: 'Cây cầu quay biểu tượng Đà Nẵng nối Lê Duẩn – Bạch Đằng sang Phạm Văn Đồng.',
  },
  {
    id: 'mykhe',
    name: 'Bãi Biển Mỹ Khê • Đại Lộ Võ Nguyên Giáp',
    shortName: '3. Biển Mỹ Khê',
    color: '#22d3ee',
    center: { x: 1960, z: -320 },
    spawn: MYKHE_SPAWN,
    desc: 'Cung đường biển Võ Nguyên Giáp chạy dọc dãy cao ốc Wyndham Soleil, Mường Thanh, Nobu.',
  },
  {
    id: 'hanhchinh',
    name: 'Trung Tâm Hành Chính • Novotel Bạch Đằng',
    shortName: '4. TT Hành Chính',
    color: '#60a5fa',
    center: { x: -336, z: -1836 },
    spawn: { x: -325, y: 1.1, z: -1650, yaw: 1.62 },
    desc: 'Tòa tháp bắp biểu tượng cao 167m và tổ hợp khách sạn ven bờ Tây Sông Hàn.',
  },
  {
    id: 'tranthily',
    name: 'Cầu Trần Thị Lý • Đường 2 Tháng 9 – Đảo Xanh',
    shortName: '5. Cầu Trần Thị Lý',
    color: '#fb7185',
    center: { x: 272, z: 1192 },
    spawn: { x: -185, y: 1.1, z: 1258, yaw: 0.14 },
    desc: 'Cầu dây văng trụ nghiêng cánh buồm đỏ-trắng nối đường 2 Tháng 9 sang Nguyễn Văn Thoại.',
  },
  {
    id: 'sanbay',
    name: 'Cửa Ngõ Sân Bay Quốc Tế • Nguyễn Văn Linh',
    shortName: '6. Trục Sân Bay',
    color: '#4ade80',
    center: { x: -1350, z: 48 },
    spawn: { x: -1320, y: 1.1, z: 46, yaw: 0.03 },
    desc: 'Đại lộ 6 làn Nguyễn Văn Linh kéo tốc độ tối đa từ Sân bay Đà Nẵng về Cầu Rồng.',
  },
  {
    id: 'sontra',
    name: 'Bán Đảo Sơn Trà • Đèo Ven Biển Hoàng Sa',
    shortName: '7. Đèo Sơn Trà',
    color: '#c084fc',
    center: { x: 1850, z: -2150 },
    spawn: { x: 1802.5, y: 1.1, z: -1720, yaw: 1.571 }, // dry street at the foot of the pass, heading north
    bounds: { minX: 1200, maxZ: -1000 }, // teleports stay on the peninsula
    desc: 'Cung đèo uốn lượn leo lên Bán đảo Sơn Trà – Chùa Linh Ứng ngắm toàn cảnh vịnh Đà Nẵng.',
  },
  {
    id: 'ql1a',
    name: 'QL1A Núi Thành • Nhà Nghỉ Thanh Thảo (Street View)',
    shortName: '8. QL1A Núi Thành',
    color: '#f97316',
    center: { x: -1285, z: 1850 },
    spawn: { x: -1385, y: 1.1, z: 1855.5, yaw: 0 },
    desc: 'Tái hiện cảnh thực tế Google Street View QL1A Núi Thành: dải phân cách cứng, cột điện, biển báo & nhà phố.',
  },
];

export const SONG_HAN_PIVOT = { x: -31, z: -1228 }; // centre of the Cầu Sông Hàn swing span
export const GARAGE_POS = { x: -395, z: -520 }; // Bạch Đằng Service Garage
export const GARAGE_NORTH_POS = { x: 1785, z: -115 }; // Võ Văn Kiệt - Mỹ Khê Showroom Garage
export const PROTOTYPE_HEIST_POS = { x: 520, z: -195 }; // Cá Chép Hóa Rồng / Marina Supercar Plaza
export const TOLL_BOOTH_POS = { x: -1120, z: 40 }; // Airport Toll / Check Plaza

// Sơn Trà Coastal Mountain Touge Pass waypoints (North of Hoàng Sa)
export const DEOLE_WAYPOINTS = [
  { x: 1830, y: 0, z: -1850 },
  { x: 1790, y: 8.5, z: -2060 },
  { x: 1960, y: 16.5, z: -2220 },
  { x: 1760, y: 22.0, z: -2390 },
  { x: 1940, y: 14.0, z: -2560 },
  { x: 1750, y: 0, z: -2720 },
];

// Real Han River curved channel envelope [westBankX, eastBankX] by Z coordinate
const HAN_RIVER_PROFILE = [
  [-2980, -340, 220],
  [-1850, -305, 195],
  [-1227, -262, 198], // Cầu Sông Hàn
  [-600, -325, 245],
  [-8, -300, 368], // Cầu Rồng
  [600, -260, 460],
  [1192, -92, 595], // Cầu Trần Thị Lý
  [2100, 50, 740],
  [2860, 140, 880],
];

export function getHanRiverEdges(z) {
  if (z <= HAN_RIVER_PROFILE[0][0]) return [HAN_RIVER_PROFILE[0][1], HAN_RIVER_PROFILE[0][2]];
  for (let i = 0; i < HAN_RIVER_PROFILE.length - 1; i++) {
    const a = HAN_RIVER_PROFILE[i];
    const b = HAN_RIVER_PROFILE[i + 1];
    if (z >= a[0] && z <= b[0]) {
      const t = (z - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  const last = HAN_RIVER_PROFILE[HAN_RIVER_PROFILE.length - 1];
  return [last[1], last[2]];
}

// Real My Khe Beach coastline X position as a function of Z
export function getMyKheSandStartX(z) {
  // Gently curves NNW -> SSE matching real Vo Nguyen Giap / My Khe Beach shoreline!
  // North of Phạm Văn Đồng beach the coast swings east into the Sơn Trà peninsula
  return 2025 + z * 0.24 + Math.max(0, -1480 - z) * 2.2;
}

export function addSmoothRampBox(
  world,
  parentGroup,
  groundMaterial,
  visualMat,
  x0,
  y0,
  z0,
  x1,
  y1,
  z1,
  halfWidth,
  railMat = null
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const horiz = Math.hypot(dx, dz);
  const length = Math.hypot(horiz, dy);
  if (length < 0.01) return null;

  const yaw = Math.atan2(-dz, dx);
  const pitch = Math.atan2(dy, horiz);
  const thickness = 1.25;

  const mx = (x0 + x1) * 0.5;
  const my = (y0 + y1) * 0.5;
  const mz = (z0 + z1) * 0.5;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const nx = -cosY * sinP;
  const ny = cosP;
  const nz = sinY * sinP;

  const cx = mx - nx * (thickness * 0.5);
  const cy = my - ny * (thickness * 0.5);
  const cz = mz - nz * (thickness * 0.5);

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YXZ'));

  const body = new CANNON.Body({
    mass: 0,
    material: groundMaterial,
    collisionFilterGroup: COLLISION_GROUPS.GROUND,
    collisionFilterMask: -1,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(length * 0.5, thickness * 0.5, halfWidth)));
  body.position.set(cx, cy, cz);
  body.quaternion.set(q.x, q.y, q.z, q.w);
  world.addBody(body);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, thickness, halfWidth * 2), visualMat);
  mesh.position.set(cx, cy, cz);
  mesh.quaternion.copy(q);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  parentGroup.add(mesh);

  if (railMat) {
    const rx = sinY;
    const rz = cosY;
    for (const side of [-1, 1]) {
      const offsetZ = side * (halfWidth + 0.45);
      const rcx = mx + rx * offsetZ + nx * 0.5;
      const rcy = my + ny * 0.5;
      const rcz = mz + rz * offsetZ + nz * 0.5;

      const railBody = new CANNON.Body({
        mass: 0,
        material: groundMaterial,
        collisionFilterGroup: COLLISION_GROUPS.WALL,
        collisionFilterMask: COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.PROP,
      });
      railBody.addShape(new CANNON.Box(new CANNON.Vec3(length * 0.5, 0.55, 0.35)));
      railBody.position.set(rcx, rcy, rcz);
      railBody.quaternion.set(q.x, q.y, q.z, q.w);
      world.addBody(railBody);

      const railMesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.95, 0.65), railMat);
      railMesh.position.set(rcx, rcy, rcz);
      railMesh.quaternion.copy(q);
      parentGroup.add(railMesh);
    }
  }

  return { body, mesh };
}

function createProceduralTextures() {
  // 1. Crisp High-Detail Asphalt Texture (even 1:1 UV repeat so zero streaking!)
  const size = 512;
  const aCol = document.createElement('canvas');
  aCol.width = size;
  aCol.height = size;
  const actx = aCol.getContext('2d');
  actx.fillStyle = '#252932';
  actx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const v = 30 + Math.floor(Math.random() * 26);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    actx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const asphaltColor = new THREE.CanvasTexture(aCol);
  asphaltColor.wrapS = THREE.RepeatWrapping;
  asphaltColor.wrapT = THREE.RepeatWrapping;
  asphaltColor.colorSpace = THREE.SRGBColorSpace;
  asphaltColor.repeat.set(4, 4);

  // 2. Realistic Architectural Building Facade Atlas (Daylight concrete/glass + lit night windows)
  const bCol = document.createElement('canvas');
  bCol.width = 256;
  bCol.height = 512;
  const bctx = bCol.getContext('2d');
  const bEm = document.createElement('canvas');
  bEm.width = 256;
  bEm.height = 512;
  const ectx = bEm.getContext('2d');
  // Roughness (G) / metalness (B) atlas aligned with the facade: matte plaster walls, glossy reflective glass
  const bRM = document.createElement('canvas');
  bRM.width = 256;
  bRM.height = 512;
  const rmctx = bRM.getContext('2d');
  rmctx.fillStyle = 'rgb(0,225,0)';
  rmctx.fillRect(0, 0, 256, 512);

  // Warm urban plaster/glass base so buildings look realistic in Daylight Google Maps mode!
  bctx.fillStyle = '#cbd5e1';
  bctx.fillRect(0, 0, 256, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 512);

  // Top band reserved for clean roof concrete/terracotta UV (v in [0.95..1.0])
  bctx.fillStyle = '#94a3b8';
  bctx.fillRect(0, 0, 256, 26);

  const palette = ['#ffd479', '#ffebb3', '#7dd3fc', '#fef08a', '#ffffff'];
  for (let r = 1; r < 18; r++) {
    // Horizontal floor slab line
    bctx.fillStyle = '#94a3b8';
    bctx.fillRect(0, r * 28, 256, 3);
    for (let c = 0; c < 8; c++) {
      const x = c * 32 + 4;
      const y = r * 28 + 5;
      // Tinted reflective window pane
      bctx.fillStyle = '#1e3a5f';
      bctx.fillRect(x, y, 24, 18);
      rmctx.fillStyle = 'rgb(0,18,235)';
      rmctx.fillRect(x, y, 24, 18);
      bctx.fillStyle = '#64748b';
      bctx.fillRect(x - 1, y + 18, 26, 2);
      if (Math.random() < 0.48) {
        const tint = palette[Math.floor(Math.random() * palette.length)];
        ectx.fillStyle = tint;
        ectx.fillRect(x + 2, y + 2, 20, 14);
      }
    }
  }
  const facadeMap = new THREE.CanvasTexture(bCol);
  facadeMap.wrapS = THREE.RepeatWrapping;
  facadeMap.wrapT = THREE.RepeatWrapping;
  facadeMap.colorSpace = THREE.SRGBColorSpace;

  const facadeRoughMetal = new THREE.CanvasTexture(bRM);
  facadeRoughMetal.wrapS = THREE.RepeatWrapping;
  facadeRoughMetal.wrapT = THREE.RepeatWrapping;

  const facadeEmissive = new THREE.CanvasTexture(bEm);
  facadeEmissive.wrapS = THREE.RepeatWrapping;
  facadeEmissive.wrapT = THREE.RepeatWrapping;
  facadeEmissive.colorSpace = THREE.SRGBColorSpace;

  // 3. Water normal ripple
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 256;
  wCanvas.height = 256;
  const wctx = wCanvas.getContext('2d');
  wctx.fillStyle = '#8080ff';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const r = 112 + Math.floor(Math.random() * 32);
    const g = 110 + Math.floor(Math.random() * 36);
    wctx.fillStyle = `rgba(${r},${g},255,0.35)`;
    wctx.fillRect(Math.random() * 256, Math.random() * 256, 18 + Math.random() * 44, 5);
  }
  const waterNormal = new THREE.CanvasTexture(wCanvas);
  waterNormal.wrapS = THREE.RepeatWrapping;
  waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(36, 36);

  return { asphaltColor, facadeMap, facadeEmissive, facadeRoughMetal, waterNormal };
}

export function createNeonSignTexture(label, bgColor = '#081226', textColor = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = textColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.font = 'bold 40px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = textColor;
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 256, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Real Đà Nẵng road graph nodes for GPS shortest-path routing
const GPS_NODES = {
  sanbay: { x: -1320, z: 46 },
  nvl_mid: { x: -820, z: 26 },
  caurong_w: { x: -355, z: 6 },
  caurong_e: { x: 435, z: -20 },
  vvk_mid: { x: 1150, z: -55 },
  mykhe_vvk: { x: 1860, z: -90 },
  mykhe_mid: { x: MYKHE_SPAWN.x, z: MYKHE_SPAWN.z },
  mykhe_pvd: { x: 1850, z: -1030 },
  mykhe_south: { x: 2150, z: 980 },
  songhan_w: { x: -315, z: -1188 },
  songhan_e: { x: 255, z: -1266 },
  hanhchinh: { x: -325, z: -1680 },
  bachdang_mid: { x: -375, z: -580 },
  tranhungdao_n: { x: 295, z: -620 },
  tranhungdao_s: { x: 480, z: 520 },
  b_2thang9: { x: -450, z: 620 },
  tranthily_w: { x: -165, z: 1255 },
  tranthily_e: { x: 660, z: 1138 },
  sontra_entry: { x: 1835, z: -1760 },
  ql1a_west: { x: -1350, z: 1850 },
  ql1a_east: { x: -350, z: 1850 },
};

const GPS_EDGES = [
  ['sanbay', 'nvl_mid'],
  ['nvl_mid', 'caurong_w'],
  ['caurong_w', 'caurong_e'],
  ['caurong_e', 'vvk_mid'],
  ['vvk_mid', 'mykhe_vvk'],
  ['mykhe_vvk', 'mykhe_mid'],
  ['mykhe_mid', 'mykhe_pvd'],
  ['mykhe_vvk', 'mykhe_south'],
  ['caurong_w', 'bachdang_mid'],
  ['bachdang_mid', 'songhan_w'],
  ['songhan_w', 'hanhchinh'],
  ['songhan_w', 'songhan_e'],
  ['songhan_e', 'mykhe_pvd'],
  ['songhan_e', 'tranhungdao_n'],
  ['tranhungdao_n', 'caurong_e'],
  ['caurong_e', 'tranhungdao_s'],
  ['tranhungdao_s', 'tranthily_e'],
  ['caurong_w', 'b_2thang9'],
  ['b_2thang9', 'tranthily_w'],
  ['tranthily_w', 'tranthily_e'],
  ['tranthily_e', 'mykhe_south'],
  ['mykhe_pvd', 'sontra_entry'],
  ['tranthily_w', 'ql1a_east'],
  ['ql1a_east', 'ql1a_west'],
];

const REGION_TARGET_NODE = {
  caurong: 'caurong_w',
  songhan: 'songhan_w',
  mykhe: 'mykhe_mid',
  hanhchinh: 'hanhchinh',
  tranthily: 'tranthily_w',
  sanbay: 'sanbay',
  sontra: 'sontra_entry',
  ql1a: 'ql1a_west',
};

export class MergedMapBuilder {
  constructor(scene, physicsWorld, groundMaterial) {
    this.scene = scene;
    this.world = physicsWorld;
    this.groundMaterial = groundMaterial;

    this.qualityProfile = 'high';
    this.atmosphere = 'day'; // Default to Daylight Google Maps Satellite view!
    this.textures = createProceduralTextures();

    this.chunks = new Map();
    this.horizonGroup = new THREE.Group();
    this.scene.add(this.horizonGroup);

    this.satelliteCanvas = null;
    this.satelliteReady = false;
    this.gisData = null;
    this.roadNetwork = null;
    this.extraPosts = []; // [x, z] of large sign posts added by the streetscape
    this._roadNetworkListeners = [];

    this.hemiLight = null;
    this.sunLight = null;
    this.roadMat = null;
    this.buildingMat = null;
    this.waterMat = null;
    this.groundMatVisual = null;

    this._buildLights();
    this._buildMaterials();
    this._buildBaseSatelliteTerrainAndWater();
    this.setAtmosphere('day');

    // Load offline stitched satellite tiles & 6,098 real OSM buildings + 1,063 real streets
    this._loadSatelliteMosaic();
    this._loadRealOsmGisGeometry();
  }

  /** Runs `cb(roadNetwork)` once the OSM street network has been built. */
  onRoadNetwork(cb) {
    if (this.roadNetwork) cb(this.roadNetwork);
    else this._roadNetworkListeners.push(cb);
  }

  getChunkGroup(x, z) {
    const cx = Math.floor(x / 900);
    const cz = Math.floor(z / 900);
    const key = `${cx}_${cz}`;
    if (!this.chunks.has(key)) {
      const g = new THREE.Group();
      g.userData = { cx: cx * 900 + 450, cz: cz * 900 + 450 };
      this.scene.add(g);
      this.chunks.set(key, g);
    }
    return this.chunks.get(key);
  }

  /** Kerbs, medians, guardrails, row houses, trunks and poles become solid around the player. */
  _buildStreetColliders() {
    const col = new ProximityColliders(this.world, this.groundMaterial);
    const net = this.roadNetwork;
    for (const [x, z, yaw, hx, hy, hz, isWall] of net.slabs) {
      // Kerbs and medians get chamfered edges so a car climbing at an angle is not kicked up
      col.add(x, z, yaw, hx, hy, hz, isWall ? COLLISION_GROUPS.WALL : COLLISION_GROUPS.GROUND, 0, isWall ? 0 : 0.14);
    }
    for (const lot of this.rowHouses.lots) {
      const x = lot.ax + lot.tx * lot.w * 0.5 + lot.ox * lot.d * 0.5;
      const z = lot.az + lot.tz * lot.w * 0.5 + lot.oz * lot.d * 0.5;
      col.add(x, z, Math.atan2(-lot.tz, lot.tx), lot.w * 0.5, lot.h * 0.5, lot.d * 0.5, COLLISION_GROUPS.WALL);
    }
    const TRUNK = { street: 0.2, small: 0.12, median: 0.09 };
    for (const t of net.treeSpots) col.add(t.x, t.z, 0, TRUNK[t.kind], 1.6, TRUNK[t.kind], COLLISION_GROUPS.WALL);
    for (const l of net.lampSpots) col.add(l.x, l.z, 0, 0.1, 3, 0.1, COLLISION_GROUPS.WALL);
    for (const [x, z] of this.extraPosts) col.add(x, z, 0, 0.16, 3.3, 0.16, COLLISION_GROUPS.WALL);
    for (const run of net.poleRuns) {
      for (const [x, z] of run) col.add(x, z, 0, 0.16, 4, 0.16, COLLISION_GROUPS.WALL);
    }
    for (const c of this.parkedCars.cars) col.add(c.x, c.z, c.yaw, 2.15, 0.7, 0.88, COLLISION_GROUPS.WALL);
    // Sign posts are not rigid bodies: SignField knocks them over when the player drives into one
    for (const sg of net.signSpots) col.addFootprint(sg.x, sg.z, 0.08);
    this.streetColliders = col;
  }

  addStaticBox(x, y, z, hx, hy, hz, group = COLLISION_GROUPS.GROUND, rotZ = 0, rotY = 0) {
    const body = new CANNON.Body({
      mass: 0,
      material: this.groundMaterial,
      collisionFilterGroup: group,
      collisionFilterMask: -1,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    body.position.set(x, y, z);
    if (rotZ !== 0 || rotY !== 0) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, rotZ));
      body.quaternion.set(q.x, q.y, q.z, q.w);
    }
    this.world.addBody(body);
    return body;
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 2.2);
    this.sunLight.position.set(220, 320, -180);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 850;
    // The light follows the player, so a tight frustum keeps ~9 cm shadow texels around the car
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight, this.sunLight.target);
  }

  _buildMaterials() {
    // Fine-grained CC0 asphalt (Poly Haven clean_asphalt) projected in world space, 2.4 m per tile (finer grain, less blotchy)
    this.roadMat = new THREE.MeshStandardMaterial({
      ...getPbrMaps('roadasphalt'),
      color: 0xd8d8d8,
      roughness: 1.0,
      metalness: 0.0,
      normalScale: new THREE.Vector2(0.6, 0.6),
      envMapIntensity: 0.35,
    });
    applyWorldSpaceUv(this.roadMat, 2.4);

    this.buildingMat = new THREE.MeshStandardMaterial({
      map: this.textures.facadeMap,
      emissiveMap: this.textures.facadeEmissive,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.0,
      roughnessMap: this.textures.facadeRoughMetal,
      metalnessMap: this.textures.facadeRoughMetal,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.15,
      vertexColors: true,
    });

    // Physically-based water: Fresnel reflections of the HDRI sky + flowing ripple normals
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b4f63,
      roughness: 0.05,
      metalness: 0.0,
      normalMap: getWaterNormalMap(1),
      normalScale: new THREE.Vector2(0.55, 0.55),
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.92,
    });
    applyWorldSpaceUv(this.waterMat, 38, [0.006, 0.004]);
  }

  _buildBaseSatelliteTerrainAndWater() {
    const w = SAT_BOUNDS.maxX - SAT_BOUNDS.minX; // 5876.31m
    const d = SAT_BOUNDS.maxZ - SAT_BOUNDS.minZ; // 5840.87m
    const cx = (SAT_BOUNDS.minX + SAT_BOUNDS.maxX) * 0.5;
    const cz = (SAT_BOUNDS.minZ + SAT_BOUNDS.maxZ) * 0.5;

    // Solid master physics ground slab across entire real Đà Nẵng area
    this.addStaticBox(cx, -1.0, cz, w * 0.5, 1.0, d * 0.5, COLLISION_GROUPS.GROUND);

    this.groundMatVisual = new THREE.MeshStandardMaterial({
      color: 0x2b362c,
      roughness: 0.95,
      metalness: 0.0,
    });
    applyGroundDetail(this.groundMatVisual, 'ground', 6, 0.7);
    const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.groundMatVisual);
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.set(cx, -0.02, cz);
    groundPlane.receiveShadow = true;
    this.horizonGroup.add(groundPlane);

    // Crisp paved asphalt bridgehead plazas connecting OSM avenues seamlessly onto the 3 Han River bridges
    for (const [ax, az, aw, ad, ayaw] of [
      [-430, 14, 175, 36, 0.034], // Cầu Rồng West (Nguyễn Văn Linh Roundabout)
      [510, -24, 175, 36, 0.034], // Cầu Rồng East (Võ Văn Kiệt)
      [-375, -1182, 130, 30, 0.132], // Cầu Sông Hàn West
      [310, -1272, 130, 30, 0.132], // Cầu Sông Hàn East
      [-210, 1260, 130, 34, 0.14], // Cầu Trần Thị Lý West
      [715, 1130, 130, 34, 0.14], // Cầu Trần Thị Lý East
    ]) {
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(aw, ad), this.roadMat);
      apron.rotation.order = 'YXZ';
      apron.rotation.x = -Math.PI / 2;
      apron.rotation.y = ayaw;
      apron.position.set(ax, 0.052, az);
      apron.receiveShadow = true;
      this.horizonGroup.add(apron);
    }

    // Build curved 3D Han River water ribbon following exact GPS riverbanks
    const riverPositions = [];
    const riverUvs = [];
    const riverIndices = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const z = SAT_BOUNDS.minZ + (i / steps) * (SAT_BOUNDS.maxZ - SAT_BOUNDS.minZ);
      const [wx, ex] = getHanRiverEdges(z);
      riverPositions.push(wx, 0.015, z, ex, 0.015, z);
      riverUvs.push(0, i * 0.5, 1, i * 0.5);
      if (i < steps) {
        const base = i * 2;
        riverIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPositions, 3));
    riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(riverUvs, 2));
    riverGeo.setIndex(riverIndices);
    riverGeo.computeVertexNormals();
    this.horizonGroup.add(new THREE.Mesh(riverGeo, this.waterMat));

    // Build curved East Sea water mesh along My Khe Beach coastline
    const seaPos = [];
    const seaUvs = [];
    const seaIdx = [];
    for (let i = 0; i <= steps; i++) {
      const z = SAT_BOUNDS.minZ + (i / steps) * (SAT_BOUNDS.maxZ - SAT_BOUNDS.minZ);
      const shoreX = getMyKheSandStartX(z) + 105;
      seaPos.push(shoreX, 0.015, z, SAT_BOUNDS.maxX + 600, 0.015, z);
      seaUvs.push(0, i * 0.5, 4, i * 0.5);
      if (i < steps) {
        const b = i * 2;
        seaIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const seaGeo = new THREE.BufferGeometry();
    seaGeo.setAttribute('position', new THREE.Float32BufferAttribute(seaPos, 3));
    seaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(seaUvs, 2));
    seaGeo.setIndex(seaIdx);
    seaGeo.computeVertexNormals();
    this.horizonGroup.add(new THREE.Mesh(seaGeo, this.waterMat));

    // Sơn Trà Mountain Peninsula 3D Terrain Silhouette in North-East (x ~ 2200, z ~ -2550)
    const mtnMat = new THREE.MeshStandardMaterial({
      ...getPbrMaps('ground'),
      color: 0x5d7a4c,
      roughness: 1.0,
    });
    applyWorldSpaceUv(mtnMat, 40);
    const sonTraPeaks = [
      [2150, -2550, 520, 290],
      [2650, -2450, 480, 340],
      [1650, -2680, 390, 210],
    ];
    for (const [mx, mz, mr, mh] of sonTraPeaks) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 9), mtnMat);
      cone.position.set(mx, mh * 0.46 - 8, mz);
      this.horizonGroup.add(cone);
    }

    // Coconut Palms along real Võ Nguyên Giáp / Mỹ Khê Beach
    // One every 19 m; position, lean and turn come from the index, so they are the same on every load
    const palmCount = 170;
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a644e, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.8, side: THREE.DoubleSide });
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 7.5, 6), trunkMat, palmCount);
    // Crown: 9 arching fronds, each a tapering strip folded along its midrib
    const fronds = [];
    for (let f = 0; f < 9; f++) {
      const len = 3.4 + (f % 3) * 0.35;
      const pos = [];
      const idx = [];
      const SEG = 5;
      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG;
        const r = len * t;
        const y = 0.9 * Math.sin(t * 2.2) - 1.5 * t * t + (f % 2) * 0.25;
        const half = 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1));
        pos.push(r, y - 0.18, -half, r, y, 0, r, y - 0.18, half);
        if (k < SEG) {
          const o = k * 3;
          idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.rotateY((f / 9) * Math.PI * 2 + (f % 2) * 0.2);
      g.computeVertexNormals();
      fronds.push(g);
    }
    const crowns = new THREE.InstancedMesh(mergeGeometries(fronds), leafMat, palmCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < palmCount; i++) {
      const pz = -1750 + i * 19;
      // Alternately on the green strip beside the road and on the edge of the sand
      const px = getMyKheSandStartX(pz) + (i % 2 ? 6 : -8) + ((i * 7) % 5) * 0.5;
      const ground = this.getElevationAt(px, pz);
      dummy.scale.setScalar(1);
      dummy.position.set(px, ground + 3.75, pz);
      dummy.rotation.set(0, i * 0.7, -0.06);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px + 0.22, ground + 7.4, pz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.setScalar(0.9 + ((i * 3) % 4) * 0.07);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }
    dummy.scale.setScalar(1);
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.horizonGroup.add(trunks, crowns);

    // Beach umbrellas planted in the sand between the promenade and the waterline
    const shade = new THREE.ConeGeometry(1.7, 0.75, 10, 1, true);
    shade.translate(0, 2.2, 0);
    const mast = new THREE.CylinderGeometry(0.035, 0.035, 2.6, 5);
    mast.translate(0, 1.2, 0);
    const umbrellaGeo = mergeGeometries([shade, mast]);
    this.beachUmbrellaSpots = [];
    for (let z = -1500; z <= 900; z += 13) {
      for (const row of [0, 1]) {
        const jitter = Math.sin(z * 12.9898 + row * 78.233) * 43758.5453;
        const r = jitter - Math.floor(jitter);
        this.beachUmbrellaSpots.push({ x: getMyKheSandStartX(z) + 26 + row * 17 + r * 5, z: z + row * 6.5 + r * 3, r });
      }
    }
    const umbrellaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    const umbrellas = new THREE.InstancedMesh(umbrellaGeo, umbrellaMat, this.beachUmbrellaSpots.length);
    const shadeColors = [0xef4444, 0x2563eb, 0xfacc15, 0xf8fafc, 0x10b981, 0xf97316];
    const tint = new THREE.Color();
    this.beachUmbrellaSpots.forEach((u, i) => {
      dummy.position.set(u.x, this.getElevationAt(u.x, u.z) - 0.35, u.z);
      dummy.rotation.set((u.r - 0.5) * 0.12, u.r * 6.28, (u.r - 0.5) * 0.1);
      dummy.updateMatrix();
      umbrellas.setMatrixAt(i, dummy.matrix);
      umbrellas.setColorAt(i, tint.setHex(shadeColors[Math.floor(u.r * 97) % shadeColors.length]));
    });
    umbrellas.computeBoundingSphere();
    this.horizonGroup.add(umbrellas);
  }

  async _loadSatelliteMosaic() {
    try {
      const res = await fetch(assetUrl('/gis/danang_satellite_meta.json'));
      const meta = await res.json();
      const canvas = document.createElement('canvas');
      canvas.width = meta.cols * 256;
      canvas.height = meta.rows * 256;
      const ctx = canvas.getContext('2d');

      await Promise.all(
        meta.tiles.map(
          (t) =>
            new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                ctx.drawImage(img, t.col * 256, t.row * 256, 256, 256);
                resolve();
              };
              img.onerror = () => resolve();
              img.src = assetUrl(t.url);
            })
        )
      );

      this.satelliteCanvas = canvas;
      this.satelliteReady = true;

      const satTex = new THREE.CanvasTexture(canvas);
      satTex.colorSpace = THREE.SRGBColorSpace;
      satTex.anisotropy = 8;
      this.groundMatVisual.color.setHex(0xffffff);
      this.groundMatVisual.map = satTex;
      this.groundMatVisual.needsUpdate = true;
    } catch (err) {
      console.warn('Satellite mosaic load warning:', err);
    }
  }

  async _loadRealOsmGisGeometry() {
    try {
      const res = await fetch(assetUrl('/gis/danang_real_gis.json'));
      const gis = await res.json();
      this.gisData = gis;
      this.roadNetwork = new RealRoadNetwork(this, gis.roads.concat(SYNTHETIC_ROADS), gis.buildings, REGIONS.map((r) => r.spawn));
      this.parkedCars = buildParkedCars(this.roadNetwork.parkingLots, (x, z) => this.getElevationAt(x, z));
      this.parkedCars.mesh.frustumCulled = false;
      this.horizonGroup.add(this.parkedCars.mesh);
      for (const cb of this._roadNetworkListeners) cb(this.roadNetwork);
      this._buildMergedRealBuildings(gis.buildings);
      this.rowHouses = new RealRowHouses(
        this,
        this.roadNetwork,
        gis.buildings,
        REGIONS.map((r) => r.spawn)
      );
      this._buildStreetColliders();
    } catch (err) {
      console.warn('Real OSM GIS load warning:', err);
    }
  }

  _buildMergedRealBuildings(buildings) {
    // Group 6,098 real OSM building polygons into 900m x 900m spatial chunk geometries (~18 draw calls total!)
    const buckets = new Map();

    // Architectural daylight tint palette (soft white, sand beige, sky glass, warm cream, light slate)
    const wallTints = [
      [0.95, 0.96, 0.98],
      [0.96, 0.92, 0.84],
      [0.82, 0.90, 0.98],
      [0.88, 0.90, 0.93],
      [0.95, 0.87, 0.82],
    ];
    const roofTints = [
      [0.72, 0.36, 0.26], // Vietnamese terracotta red tile roof for low-rise houses!
      [0.52, 0.57, 0.64], // Concrete roof for mid/high-rise towers
      [0.32, 0.48, 0.62], // Blue metal/glass roof
    ];

    let colliderCount = 0;

    buildings.forEach((b, idx) => {
      const pts = b.p;
      if (pts.length < 3) return;
      const h = b.h;

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;

      // Skip if directly overlapping the custom cylindrical Admin Center sculpture
      if (Math.hypot(cx + 336, cz + 1836) < 26) return;

      const key = `${Math.floor(cx / 900)}_${Math.floor(cz / 900)}`;
      if (!buckets.has(key)) {
        buckets.set(key, { cx, cz, pos: [], norm: [], uvs: [], col: [] });
      }
      const bk = buckets.get(key);

      // Ensure counter-clockwise / outward wall winding
      let signedArea = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[(i + 1) % pts.length];
        signedArea += x0 * z1 - x1 * z0;
      }
      const ordered = signedArea < 0 ? [...pts].reverse() : pts;

      const wt = wallTints[idx % wallTints.length];
      const rt = h < 18 ? roofTints[idx % 2 === 0 ? 0 : 1] : roofTints[1 + (idx % 2)];

      // Extrude walls
      const vTop = 0.92;
      const vScale = Math.max(0.12, Math.min(0.88, h / 62)) * vTop;
      for (let i = 0; i < ordered.length; i++) {
        const [x0, z0] = ordered[i];
        const [x1, z1] = ordered[(i + 1) % ordered.length];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) continue;

        const nx = dz / len;
        const nz = -dx / len;
        const u1 = Math.max(0.25, len / 18);

        bk.pos.push(
          x0, 0, z0, x1, 0, z1, x1, h, z1,
          x0, 0, z0, x1, h, z1, x0, h, z0
        );
        for (let k = 0; k < 6; k++) {
          bk.norm.push(nx, 0, nz);
          bk.col.push(wt[0], wt[1], wt[2]);
        }
        bk.uvs.push(0, 0.02, u1, 0.02, u1, vScale, 0, 0.02, u1, vScale, 0, vScale);
      }

      // Roof triangle fan from centroid
      for (let i = 0; i < ordered.length; i++) {
        const [x0, z0] = ordered[i];
        const [x1, z1] = ordered[(i + 1) % ordered.length];
        bk.pos.push(cx, h, cz, x1, h, z1, x0, h, z0);
        for (let k = 0; k < 3; k++) {
          bk.norm.push(0, 1, 0);
          bk.col.push(rt[0], rt[1], rt[2]);
          bk.uvs.push(0.05, 0.97); // clean solid roof band in texture
        }
      }

      // Add fast box physics collider for prominent high-rise/hotel buildings (h >= 24m)
      if (h >= 24 && colliderCount < 320) {
        const bw = Math.max(4, (maxX - minX) * 0.44);
        const bd = Math.max(4, (maxZ - minZ) * 0.44);
        this.addStaticBox(cx, h * 0.5, cz, bw, h * 0.5, bd, COLLISION_GROUPS.WALL);
        colliderCount++;
      }
    });

    for (const bk of buckets.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(bk.norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uvs, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(bk.col, 3));

      const mesh = new THREE.Mesh(geo, this.buildingMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.getChunkGroup(bk.cx, bk.cz).add(mesh);
    }
  }

  _pointToSegmentElevation(x, z, x0, y0, z0, x1, y1, z1, maxWidth) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len2 = dx * dx + dz * dz;
    if (len2 < 0.01) return null;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / len2));
    const px = x0 + t * dx;
    const pz = z0 + t * dz;
    if (Math.hypot(x - px, z - pz) <= maxWidth) {
      return y0 + t * (y1 - y0);
    }
    return null;
  }

  getElevationAt(x, z) {
    // 1. Cầu Rồng: (-360,0,6) -> (-290,4.4,3.5) -> (370,4.4,-18) -> (440,0,-20.5)
    for (const seg of [
      [-360, 0, 6, -290, BRIDGE_DECK_Y, 3.5, 16],
      [-290, BRIDGE_DECK_Y, 3.5, 370, BRIDGE_DECK_Y, -18, 16],
      [370, BRIDGE_DECK_Y, -18, 440, 0, -20.5, 16],
    ]) {
      const y = this._pointToSegmentElevation(x, z, ...seg);
      if (y !== null) return y;
    }

    // 2. Cầu Sông Hàn: (-325,0,-1188) -> (-260,4.4,-1197) -> (198,4.4,-1259) -> (262,0,-1267)
    for (const seg of [
      [-325, 0, -1188, -260, BRIDGE_DECK_Y, -1197, 15],
      [-260, BRIDGE_DECK_Y, -1197, 198, BRIDGE_DECK_Y, -1259, 15],
      [198, BRIDGE_DECK_Y, -1259, 262, 0, -1267, 15],
    ]) {
      const y = this._pointToSegmentElevation(x, z, ...seg);
      if (y !== null) return y;
    }

    // 3. Cầu Trần Thị Lý: (-160,0,1254) -> (-92,4.6,1244) -> (595,4.6,1147) -> (665,0,1137)
    for (const seg of [
      [-160, 0, 1254, -92, 4.6, 1244, 16],
      [-92, 4.6, 1244, 595, 4.6, 1147, 16],
      [595, 4.6, 1147, 665, 0, 1137, 16],
    ]) {
      const y = this._pointToSegmentElevation(x, z, ...seg);
      if (y !== null) return y;
    }

    // 4. Sơn Trà Coastal Mountain Pass
    if (x > 1650 && z < -1800) {
      for (let i = 0; i < DEOLE_WAYPOINTS.length - 1; i++) {
        const a = DEOLE_WAYPOINTS[i];
        const b = DEOLE_WAYPOINTS[i + 1];
        const y = this._pointToSegmentElevation(x, z, a.x, a.y, a.z, b.x, b.y, b.z, 18);
        if (y !== null) return y;
      }
    }
    return 0;
  }

  getSurfaceType(x, z, dragonMistActive = false) {
    // Check if on one of the 3 bridges first!
    const bridgeY = this.getElevationAt(x, z);
    if (bridgeY > 0.35) {
      if (x > 1650 && z < -1820) return 'MountainPassAsphalt';
      if (dragonMistActive && Math.abs(z) < 35 && Math.abs(x - 320) < 110) return 'SpillwayWet';
      return 'UrbanHighwayAsphalt';
    }

    // Check My Khe Beach sand & East Sea
    const sandX = getMyKheSandStartX(z);
    if (x > sandX + 105) return 'Water';
    if (x > sandX - 5) return 'CoastalSand';

    // Check Han River water channel (when not on elevated bridge!)
    const [wx, ex] = getHanRiverEdges(z);
    if (x > wx + 8 && x < ex - 8) return 'Water';

    return 'UrbanHighwayAsphalt';
  }

  getRegionAt(x, z) {
    let best = REGIONS[0];
    let bestD = Infinity;
    for (const r of REGIONS) {
      const d = Math.hypot(x - r.center.x, z - r.center.z);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  isInNarrowAlley(x, z) {
    // Dense real Hai Chau & Son Tra residential alley blocks
    return (x > -950 && x < -420 && Math.abs(z) > 90 && Math.abs(z) < 1050) || (x > 650 && x < 1650 && Math.abs(z) > 120);
  }

  computeGpsPath(fromPos, targetRegionId) {
    const targetNodeId = REGION_TARGET_NODE[targetRegionId];
    if (!targetNodeId || !GPS_NODES[targetNodeId]) return [];

    let startId = null;
    let bestD = Infinity;
    for (const [id, pt] of Object.entries(GPS_NODES)) {
      const d = Math.hypot(pt.x - fromPos.x, pt.z - fromPos.z);
      if (d < bestD) {
        bestD = d;
        startId = id;
      }
    }
    if (!startId) return [];

    const adj = {};
    for (const id of Object.keys(GPS_NODES)) adj[id] = [];
    for (const [a, b] of GPS_EDGES) {
      const w = Math.hypot(GPS_NODES[a].x - GPS_NODES[b].x, GPS_NODES[a].z - GPS_NODES[b].z);
      adj[a].push({ id: b, w });
      adj[b].push({ id: a, w });
    }

    const dist = {};
    const prev = {};
    const unvisited = new Set(Object.keys(GPS_NODES));
    for (const id of unvisited) dist[id] = Infinity;
    dist[startId] = 0;

    while (unvisited.size > 0) {
      let u = null;
      for (const id of unvisited) {
        if (u === null || dist[id] < dist[u]) u = id;
      }
      if (u === null || dist[u] === Infinity || u === targetNodeId) break;
      unvisited.delete(u);

      for (const edge of adj[u]) {
        if (!unvisited.has(edge.id)) continue;
        const alt = dist[u] + edge.w;
        if (alt < dist[edge.id]) {
          dist[edge.id] = alt;
          prev[edge.id] = u;
        }
      }
    }

    const path = [];
    let cur = targetNodeId;
    while (cur) {
      path.unshift({ x: GPS_NODES[cur].x, z: GPS_NODES[cur].z });
      cur = prev[cur];
    }
    // The route ends on the region's spawn point, the same one the beacon, arrival check and teleport use
    const goal = REGIONS.find((r) => r.id === targetRegionId)?.spawn;
    const last = path[path.length - 1];
    if (goal && last && Math.hypot(last.x - goal.x, last.z - goal.z) > 1) path.push({ x: goal.x, z: goal.z });
    return path;
  }

  setAtmosphere(mode) {
    this.atmosphere = ['day', 'sunset', 'night'].includes(mode) ? mode : 'day';
    if (this.atmosphere === 'day') {
      this.scene.background = new THREE.Color(0x60a5fa);
      this.scene.fog = new THREE.FogExp2(0xc8d6e2, 0.00022);
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x475569);
      this.hemiLight.intensity = 0.4;
      this.sunLight.color.setHex(0xfff1dc);
      this.sunLight.intensity = 3.1;
      if (this.buildingMat) this.buildingMat.emissiveIntensity = 0.04;
      if (this.waterMat) this.waterMat.color.setHex(0x0b4f63);
    } else if (this.atmosphere === 'sunset') {
      this.scene.background = new THREE.Color(0x3b1d36);
      this.scene.fog = new THREE.FogExp2(0x8a6a66, 0.00045);
      this.hemiLight.color.setHex(0xffb478);
      this.hemiLight.groundColor.setHex(0x281e32);
      this.hemiLight.intensity = 0.35;
      this.sunLight.color.setHex(0xff9e5e);
      this.sunLight.intensity = 2.6;
      if (this.buildingMat) this.buildingMat.emissiveIntensity = 0.35;
      if (this.waterMat) this.waterMat.color.setHex(0x1e3a5f);
    } else {
      this.scene.background = new THREE.Color(0x050814);
      this.scene.fog = new THREE.FogExp2(0x0a1222, 0.0007);
      this.hemiLight.color.setHex(0x5b7db1);
      this.hemiLight.groundColor.setHex(0x0b101d);
      this.hemiLight.intensity = 0.14;
      this.sunLight.color.setHex(0x8bb8ff);
      this.sunLight.intensity = 0.22;
      if (this.buildingMat) this.buildingMat.emissiveIntensity = 1.05;
      if (this.waterMat) this.waterMat.color.setHex(0x071a30);
    }
    return this.atmosphere;
  }

  setQualityProfile(profile) {
    this.qualityProfile = profile === 'mobile' ? 'mobile' : 'high';
    const high = this.qualityProfile === 'high';
    this.sunLight.castShadow = high;
  }

  updateChunks(playerPos) {
    const high = this.qualityProfile === 'high';
    for (const chunk of this.chunks.values()) {
      const u = chunk.userData;
      if (high) {
        this._showChunk(chunk, Math.hypot(u.cx - playerPos.x, u.cz - playerPos.z) <= 2200);
        continue;
      }
      // Low profile: measured to the nearest edge of what the tile really holds, so a tile whose
      // closest house is 800 m off is not drawn just because its centre is within range
      if (u.boxed !== chunk.children.length) {
        u.boxed = chunk.children.length;
        u.box = new THREE.Box3().setFromObject(chunk);
      }
      const dx = Math.max(u.box.min.x - playerPos.x, 0, playerPos.x - u.box.max.x);
      const dz = Math.max(u.box.min.z - playerPos.z, 0, playerPos.z - u.box.max.z);
      this._showChunk(chunk, Math.hypot(dx, dz) <= 620);
    }
  }

  /** A tile coming into range is dithered in rather than switched on. */
  _showChunk(chunk, visible) {
    if (visible && chunk.userData.shown !== true) ditherFade.appear(chunk);
    chunk.userData.shown = chunk.visible = visible;
  }

  update(dt, elapsed, playerPos) {
    if (playerPos) {
      this.streetColliders?.update(playerPos);
      this.sunLight.target.position.set(playerPos.x, 0, playerPos.z);
      if (this.atmosphere === 'day') {
        this.sunLight.position.set(playerPos.x + 180, 310, playerPos.z - 150);
      } else if (this.atmosphere === 'sunset') {
        this.sunLight.position.set(playerPos.x + 240, 88, playerPos.z - 140);
      } else {
        this.sunLight.position.set(playerPos.x - 140, 210, playerPos.z - 110);
      }
    }

    this.textures.waterNormal.offset.y = (elapsed * 0.04) % 1;
    this.textures.waterNormal.offset.x = Math.sin(elapsed * 0.3) * 0.025;
  }
}
