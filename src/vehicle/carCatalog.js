import * as THREE from 'three';
import { assetUrl } from '../assetBase.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { simplifierReady, simplifyGeometry, triangleCount } from '../render/simplify.js';
import { VN_LINEUP, BASE_CATALOG_CODES } from './vietnamLineup.js';

export const CAR_BRANDS = [
  {
    id: 'bmw',
    brand: 'BMW',
    name: 'BMW M4 Competition Coupe',
    badge: 'ĐỨC • TWIN-TURBO I6',
    url: '/models/bmw_m4.glb',
    lengthMeters: 4.79,
    refSpan: 4.42,
    groundOffsetY: -0.68,
    mass: 1450,
    maxSpeed: 245,
    nitroSpeed: 285,
    torque: 10200,
    nitroTorque: 16200,
    defaultColor: 0x0284c7, // Marina Bay Blue
    plate: '43A - 886.88',
    frontHint: 'headlight',
    rearHint: 'tail',
    paintMatchers: ['material_692'],
    desc: 'Coupe thể thao Đức dẫn động cầu sau, bốc đầu nhanh và văng đuôi drift cực gắt.',
  },
  {
    id: 'mercedes',
    brand: 'Mercedes-Benz',
    name: 'Mercedes-AMG G63 V8 Biturbo',
    badge: 'ĐỨC • LUXURY SUV 4MATIC',
    url: '/models/mercedes_g63.glb',
    lengthMeters: 4.87,
    refSpan: 2.89,
    groundOffsetY: -0.69,
    mass: 1980,
    maxSpeed: 225,
    nitroSpeed: 265,
    torque: 13800,
    nitroTorque: 20500,
    defaultColor: 0x18181b, // Obsidian Black Metallic
    plate: '43A - 999.99',
    frontHint: '3DWheel Front L',
    rearHint: '3DWheel Rear L',
    paintMatchers: ['carpaint', 'mmat_carpaint'],
    desc: 'Ông vua địa hình hạng sang G-Class, đầm chắc, húc bay mọi chốt chặn cảnh sát.',
  },
  {
    id: 'mazda',
    brand: 'Mazda',
    name: 'Mazda 6 Signature (dáng Xiaomi SU7)',
    badge: 'NHẬT BẢN • SEDAN HẠNG D • THÂN XE TẠM',
    url: '/models/mazda_sport.glb',
    lengthMeters: 4.86,
    refSpan: 2.88,
    groundOffsetY: -0.68,
    mass: 1380,
    maxSpeed: 230,
    nitroSpeed: 270,
    torque: 9400,
    nitroTorque: 15200,
    defaultColor: 0xb91c1c, // Mazda Soul Red Crystal
    plate: '43A - 686.86',
    frontHint: '3DWheel Front L',
    rearHint: '3DWheel Rear L',
    paintMatchers: ['carpaint_su7_base', 'mat_carpaint_su7_base'],
    desc: 'Sedan hạng D của Mazda. Thân xe tạm: model 3D là Xiaomi SU7, chưa có model Mazda 6.',
  },
  {
    id: 'kia',
    brand: 'Kia',
    name: 'Kia K5 GT-Line Fastback',
    badge: 'HÀN QUỐC • TURBO SPORT',
    url: '/models/kia_k5.glb',
    lengthMeters: 4.78,
    refSpan: 2.80,
    groundOffsetY: -0.68,
    mass: 1360,
    maxSpeed: 228,
    nitroSpeed: 268,
    torque: 9200,
    nitroTorque: 14800,
    defaultColor: 0xf1f5f9, // Glacier Pearl White
    plate: '43A - 568.79',
    frontHint: '3DWheel Front L_47',
    rearHint: '3DWheel Rear L_697',
    paintMatchers: ['paint_material', 'coloured_material'],
    desc: 'Mẫu xe đường phố trẻ trung phổ biến tại Đà Nẵng, đánh lái nhẹ và linh hoạt trong phố.',
  },
  {
    id: 'ferrari',
    brand: 'Ferrari',
    name: 'Ferrari 458 Spider V8',
    badge: 'Ý • SUPERCAR MUI TRẦN',
    url: '/models/ferrari.glb',
    lengthMeters: 4.53,
    refSpan: 2.65,
    groundOffsetY: -0.68,
    mass: 1320,
    maxSpeed: 260,
    nitroSpeed: 300,
    torque: 10800,
    nitroTorque: 17000,
    defaultColor: 0xdc2626, // Rosso Corsa
    glassOpacity: 0.4, // open car: the driver has to show through the windscreen
    plate: '43A - 888.88',
    frontHint: 'wheel_fl',
    rearHint: 'wheel_rl',
    paintMatchers: ['body_color'],
    desc: 'Siêu xe mui trần động cơ V8 hút khí tự nhiên kéo tốc độ tối đa dọc biển Mỹ Khê.',
  },
  {
    id: 'csgt_police',
    brand: 'CSGT Việt Nam',
    name: 'Xe Tuần Tra Cảnh Sát Giao Thông',
    badge: 'BỘ CÔNG AN • ĐÈN ƯU TIÊN XANH-ĐỎ',
    bodyFrom: 'mazda3', // the original police GLB is truncated and cannot be decoded
    isPoliceCruiser: true,
    lengthMeters: 4.75,
    groundOffsetY: -0.68,
    mass: 1480,
    maxSpeed: 242,
    nitroSpeed: 285,
    torque: 10600,
    nitroTorque: 16800,
    defaultColor: 0xf8fafc,
    plate: '43A - 001.13',
    paintMatchers: [],
    desc: 'Xe tuần tra CSGT sơn trắng chuẩn Bộ Công An, tem sườn phản quang xanh-đỏ & thanh đèn LED chớp kép.',
  },
  {
    id: 'honda_sh',
    brand: 'Honda SH',
    name: 'Honda SH 160i ABS Thể Thao',
    badge: 'XE TAY GA • HONDA VIỆT NAM',
    isScooter: true,
    scooterVariant: 'honda_sh',
    lengthMeters: 2.09,
    groundOffsetY: -0.68,
    mass: 1450,
    maxSpeed: 138,
    nitroSpeed: 178,
    torque: 8600,
    nitroTorque: 13800,
    defaultColor: 0xf8fafc, // Pearl White SH
    plate: '43-C1 999.99',
    paintMatchers: [],
    desc: 'Vua tay ga bánh lớn 16-inch dáng cao sang trọng, dải LED ngực chữ V mạ crôm đặc trưng.',
  },
  {
    id: 'honda_lead',
    brand: 'Honda Lead',
    name: 'Honda Lead 125 SmartKey',
    badge: 'XE TAY GA • CỐP RỘNG ĐÔ THỊ',
    isScooter: true,
    scooterVariant: 'honda_lead',
    lengthMeters: 1.84,
    groundOffsetY: -0.68,
    mass: 1450,
    maxSpeed: 118,
    nitroSpeed: 155,
    torque: 7900,
    nitroTorque: 12600,
    defaultColor: 0x991b1b, // Deep Burgundy Red
    plate: '43-C1 568.79',
    paintMatchers: [],
    desc: 'Mẫu xe tay ga quốc dân thân sau bầu rộng, mặt nạ chữ V crôm lướt êm qua phố đông Đà Nẵng.',
  },
  {
    id: 'vespa',
    brand: 'Vespa',
    name: 'Vespa Primavera 150 ABS',
    badge: 'Ý • MONOCOQUE CỔ ĐIỂN',
    isScooter: true,
    scooterVariant: 'vespa',
    lengthMeters: 1.87,
    groundOffsetY: -0.68,
    mass: 1450,
    maxSpeed: 124,
    nitroSpeed: 162,
    torque: 8200,
    nitroTorque: 13000,
    defaultColor: 0x5eead4, // Italian Mint Teal
    plate: '43-C1 797.97',
    paintMatchers: [],
    desc: 'Tuyệt tác tay ga Ý thân ong bầu bĩnh, đèn pha tròn viền crôm, yên da nâu & cà-vạt trước.',
  },
  {
    id: 'vinfast',
    brand: 'VinFast',
    name: 'Xe Máy Điện VinFast Evo200 / Klara',
    badge: 'VIỆT NAM • XE MÁY ĐIỆN XANH',
    isScooter: true,
    scooterVariant: 'vinfast',
    lengthMeters: 1.86,
    groundOffsetY: -0.68,
    mass: 1450,
    maxSpeed: 115,
    nitroSpeed: 154,
    torque: 8400,
    nitroTorque: 13400,
    defaultColor: 0x0d9488, // VinFast Emerald Teal
    plate: '43-MĐ1 686.86',
    paintMatchers: [],
    desc: 'Xe máy điện thông minh Việt Nam với dải LED cánh chim chữ V phát sáng & động cơ hub không ống xả.',
  },
];

const BASE_GROUPS = { bmw: 'BMW', mazda: 'Mazda', kia: 'Kia', honda_sh: 'Xe máy', honda_lead: 'Xe máy', vespa: 'Xe máy', vinfast: 'Xe máy' };
for (const b of CAR_BRANDS) {
  b.group = BASE_GROUPS[b.id] || 'Khác';
  if (BASE_CATALOG_CODES[b.id]) b.code = BASE_CATALOG_CODES[b.id];
}
CAR_BRANDS.push(...VN_LINEUP);

export const CAR_PAINTS = [
  { name: 'Màu Hãng Mặc Định', hex: null },
  { name: 'Đỏ Pha Lê (Soul Red)', hex: 0xb91c1c },
  { name: 'Trắng Ngọc Trai (Pearl White)', hex: 0xf1f5f9 },
  { name: 'Đen Bóng (Obsidian Black)', hex: 0x141619 },
  { name: 'Xanh BMW Marina Blue', hex: 0x0284c7 },
  { name: 'Xám Xi Măng (Wolf Gray)', hex: 0x64748b },
  { name: 'Vàng Thể Thao (Giallo)', hex: 0xeab308 },
];

let sharedLoader = null;
const gltfCache = new Map();

function getGltfLoader() {
  if (!sharedLoader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/gltf/');
    sharedLoader = new GLTFLoader();
    sharedLoader.setDRACOLoader(draco);
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

let lineupManifest = null;
function getLineupManifest() {
  if (!lineupManifest) {
    lineupManifest = fetch(assetUrl('/models/lineup/manifest.json'))
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => ({ ids: new Set(m.available || []), overrides: m.overrides || {} }))
      .catch(() => ({ ids: new Set(), overrides: {} }));
  }
  return lineupManifest;
}

// Lineup entries without their own GLB borrow the closest realistic body, rescaled to the real length
function placeholderSpec(spec) {
  const base = CAR_BRANDS.find((b) => b.id === spec.fallbackId) || CAR_BRANDS[0];
  const k = spec.lengthMeters / base.lengthMeters;
  return {
    ...base,
    id: spec.id,
    brand: spec.brand,
    name: spec.name,
    lengthMeters: spec.lengthMeters,
    defaultColor: spec.defaultColor,
    plate: spec.plate,
    refSpan: base.refSpan ? base.refSpan * k : undefined,
    isPlaceholder: true,
  };
}

let lineupIdsLoaded = new Set();
getLineupManifest().then((m) => (lineupIdsLoaded = m.ids));
/** Sync check; the manifest is fetched at startup, long before the player opens the showroom. */
export function hasLineupModel(id) {
  return lineupIdsLoaded.has(id);
}

/** Resolves which GLB + normalization spec to use for a catalog entry. */
export async function loadCarModelForSpec(spec) {
  const manifest = await getLineupManifest();
  // `bodyFrom`: no GLB of its own yet, so it wears a sibling model of the same brand, rescaled
  const bodyId = manifest.ids.has(spec.id) ? spec.id : manifest.ids.has(spec.bodyFrom) ? spec.bodyFrom : null;
  if (bodyId) {
    const o = manifest.overrides[bodyId] || {};
    // Node hints and refSpan belong to the old body; the lineup GLB is scaled by its real length
    const own = {
      ...spec,
      url: `/models/lineup/${bodyId}.glb`,
      isPlaceholder: bodyId !== spec.id,
      refSpan: undefined,
      frontHint: undefined,
      rearHint: undefined,
      yawDeg: o.yawDeg || 0,
      paintMatchers: o.paint || spec.paintMatchers || [],
      hideMeshes: o.hide,
      hideMaterials: o.hideMaterials,
      glassMaterials: o.glass,
    };
    try {
      return { gltf: await loadCarGltf(own.url), spec: own };
    } catch (err) {
      console.warn('Lineup GLB failed, using placeholder body:', own.url, err);
    }
  }
  if (spec.url) return { gltf: await loadCarGltf(spec.url), spec };
  const fallback = placeholderSpec(spec);
  return { gltf: await loadCarGltf(fallback.url), spec: fallback };
}

export function loadCarGltf(url) {
  if (!gltfCache.has(url)) {
    const loader = getGltfLoader();
    gltfCache.set(
      url,
      new Promise((resolve, reject) => {
        loader.load(
          url,
          (gltf) => {
            stripEmbeddedLights(gltf.scene);
            simplifierReady.then(() => resolve(gltf));
          },
          undefined,
          reject
        );
      })
    );
  }
  return gltfCache.get(url);
}

// Sketchfab exports often ship studio Spot/Point lights; cloned per car they explode shader cost.
function stripEmbeddedLights(root) {
  const lights = [];
  root.traverse((o) => {
    if (o.isLight) lights.push(o);
  });
  for (const l of lights) l.parent?.remove(l);
}

const mergedGeometryCache = new Map();

function prepareForMerge(geo, matrix, needsColor) {
  const src = geo.index ? geo : geo.clone().setIndex([...Array(geo.attributes.position.count).keys()]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
  else {
    g.computeVertexNormals();
  }
  const count = src.attributes.position.count;
  g.setAttribute(
    'uv',
    src.attributes.uv ? src.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(count * 2), 2)
  );
  if (needsColor) {
    const c = src.attributes.color;
    if (c && c.itemSize === 3) g.setAttribute('color', c.clone());
    else {
      const arr = new Float32Array(count * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
  }
  for (const key of Object.keys(g.attributes)) {
    const a = g.attributes[key];
    if (a.normalized || !(a.array instanceof Float32Array)) {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) {
        for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
      }
      g.setAttribute(key, new THREE.BufferAttribute(f, a.itemSize));
    }
  }
  g.setIndex(Array.from(src.index.array));
  g.applyMatrix4(matrix);
  return g;
}

const lodGeometryCache = new Map();

/** Triangle budgets of an AI car: per-material meshes up close, one flat-coloured mesh beyond. */
export const AI_CAR_LOD = { nearTris: 70000, nearError: 0.006, farTris: 4000, farError: 0.05 };
// CSGT cruisers arrive several at a time right next to the player: a tighter near budget
export const POLICE_CAR_LOD = { nearTris: 26000, nearError: 0.012, farTris: 4000, farError: 0.05 };

const farLodMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
const averageColourCache = new WeakMap();

/** The colour a material shows from a distance: its tint times the mean of its texture. */
function averageColour(material) {
  const out = (material.color || new THREE.Color(0x808080)).clone();
  if (material.transparent && material.opacity < 0.9) return out.multiplyScalar(0.25); // glass reads dark
  const image = material.map?.image;
  if (!image || !image.width) return out;
  let mean = averageColourCache.get(image);
  if (!mean) {
    mean = new THREE.Color(1, 1, 1);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, 8, 8);
      const px = ctx.getImageData(0, 0, 8, 8).data;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < px.length; i += 4) {
        r += px[i];
        g += px[i + 1];
        b += px[i + 2];
      }
      mean.setRGB(r / 16320, g / 16320, b / 16320, THREE.SRGBColorSpace);
    } catch {
      // Texture cannot be read back (cross-origin or compressed): keep the tint alone
    }
    averageColourCache.set(image, mean);
  }
  return out.multiply(mean);
}

/** Position + normal copy of `geo` (index kept) painted one colour. */
function flatColoured(geo, colour) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position);
  g.setAttribute('normal', geo.attributes.normal);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = colour.r;
    arr[i * 3 + 1] = colour.g;
    arr[i * 3 + 2] = colour.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.setIndex(geo.index);
  return g;
}

/**
 * Collapses a normalized car (often 200-1200 Sketchfab sub-meshes) into one mesh per material.
 * Geometry is cached per `cacheKey` so every clone shares GPU buffers; drops draw calls ~50x.
 * With `lodBudget` (AI cars) it also builds the lighter near and far versions.
 */
// Plain untextured trim (dozens of materials per car) is drawn with three shared vertex-coloured
// materials instead of one draw call per source material
const FLAT_MATERIALS = {
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.3 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.2, roughness: 0.25 }),
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.65 }),
};

function flatClass(m) {
  if (!m.isMeshStandardMaterial || m.transparent || m.alphaTest > 0) return null;
  if (LOOK_MAPS.some((k) => m[k])) return null;
  if (m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0) return null;
  if ((m.transmission ?? 0) > 0) return null;
  return `${m.metalness > 0.6 ? 'metal' : m.roughness < 0.35 ? 'gloss' : 'matte'}${m.side === THREE.DoubleSide ? '2' : ''}`;
}

function flatMaterial(cls) {
  if (!FLAT_MATERIALS[cls]) {
    FLAT_MATERIALS[cls] = FLAT_MATERIALS[cls.slice(0, -1)].clone();
    FLAT_MATERIALS[cls].side = THREE.DoubleSide;
  }
  return FLAT_MATERIALS[cls];
}

const LOOK_MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap'];

/** Materials that render the same share one key, so a car with 80 near-identical trim materials is a handful of draw calls. */
function materialLookKey(m) {
  return [
    m.type,
    m.color?.getHexString(),
    m.emissive?.getHexString(),
    m.emissiveIntensity,
    Math.round((m.roughness ?? 0) * 20),
    Math.round((m.metalness ?? 0) * 20),
    m.transparent ? m.opacity.toFixed(2) : 1,
    m.alphaTest,
    m.side,
    m.vertexColors ? 'vc' : '',
    m.transmission ?? 0,
    m.clearcoat ?? 0,
    ...LOOK_MAPS.map((k) => m[k]?.source?.uuid ?? ''),
  ].join('|');
}

export function optimizeCarHolder(built, cacheKey, lodBudget = null) {
  const { holder, paintMaterials } = built;
  holder.updateMatrixWorld(true);
  const inv = holder.matrixWorld.clone().invert();
  const buckets = new Map();
  const keep = [];
  const shell = new THREE.Box3().setFromObject(holder);
  const box = new THREE.Box3();
  holder.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (!o.visible || Array.isArray(o.material)) {
      if (o.visible) keep.push(o);
      return;
    }
    const m = o.material;
    const paintIdx = paintMaterials.indexOf(m);
    // Glass and trim materials are rebuilt per instance: their merge key names the source material
    // Cabin parts (seats, dashboard, steering wheel) go in their own meshes so they can be
    // switched off once the car is too far away for them to show through the glass
    const cabin = paintIdx < 0 && !m.transparent && isInsideCabin(o, shell, box);
    const flat = paintIdx < 0 ? flatClass(m) : null;
    const key =
      (paintIdx >= 0 ? `paint:${m.name}` : flat ? `flat:${flat}` : (m.userData.mergeKey ?? materialLookKey(m))) +
      (cabin ? '|cabin' : '');
    if (!buckets.has(key)) buckets.set(key, { material: flat ? flatMaterial(flat) : m, meshes: [], cabin, flat: !!flat });
    buckets.get(key).meshes.push(o);
  });

  let cached = mergedGeometryCache.get(cacheKey);
  if (!cached) {
    cached = new Map();
    const rel = new THREE.Matrix4();
    for (const [key, b] of buckets) {
      const geos = b.meshes.map((o) => {
        rel.multiplyMatrices(inv, o.matrixWorld);
        const g = prepareForMerge(o.geometry, rel, !!b.material.vertexColors);
        if (b.flat) {
          const c = o.material.color;
          const col = g.attributes.color;
          const tinted = o.material.vertexColors && o.geometry.attributes.color?.itemSize === 3;
          for (let i = 0; i < col.count; i++) {
            if (tinted) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b);
            else col.setXYZ(i, c.r, c.g, c.b);
          }
        }
        return g;
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        cached.set(key, merged);
      }
    }
    mergedGeometryCache.set(cacheKey, cached);
  }

  // AI cars: a lighter copy of the per-material meshes for close range, and one vertex-coloured
  // mesh (a single draw call) for everything further away
  const lodKey = `${cacheKey}|${paintMaterials.map((m) => m.color.getHexString()).join()}`;
  let lod = lodGeometryCache.get(lodKey);
  if (lodBudget && !lod) {
    let total = 0;
    for (const geo of cached.values()) total += triangleCount(geo);
    const keepNear = Math.min(1, lodBudget.nearTris / total);
    const keepFar = Math.min(1, lodBudget.farTris / total);
    const near = new Map();
    const farParts = [];
    for (const [key, geo] of cached) {
      let nearGeo = geo;
      if (keepNear < 1) {
        const want = triangleCount(geo) * keepNear;
        nearGeo = simplifyGeometry(geo, want, lodBudget.nearError);
        // Models made of unwelded triangles do not collapse edge by edge: weld their vertices first
        if (triangleCount(nearGeo) > want * 1.5) nearGeo = simplifyGeometry(geo, want, lodBudget.nearError, false, true);
        if (triangleCount(nearGeo) > want * 1.5) nearGeo = simplifyGeometry(geo, want, lodBudget.nearError, true);
      }
      near.set(key, nearGeo);
      const material = buckets.get(key)?.material;
      if (!material || key.endsWith('|cabin')) continue;
      const light = simplifyGeometry(geo, triangleCount(geo) * keepFar, lodBudget.farError, true);
      if (buckets.get(key).flat && light.attributes.color) {
        // Already vertex-coloured: keep each part's own colour
        const g = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'color']) g.setAttribute(name, light.attributes[name]);
        g.setIndex(light.index);
        farParts.push(g);
      } else farParts.push(flatColoured(light, averageColour(material)));
    }
    const far = farParts.length ? mergeGeometries(farParts, false) : null;
    farParts.forEach((g) => g.dispose());
    far?.computeBoundingSphere();
    lod = { near, far };
    lodGeometryCache.set(lodKey, lod);
  }
  if (!lodBudget) lod = null;

  const optimized = new THREE.Group();
  const cabinMeshes = [];
  for (const [key, b] of buckets) {
    const geo = cached.get(key);
    if (!geo) {
      b.meshes.forEach((o) => keep.push(o));
      continue;
    }
    const mesh = new THREE.Mesh(lod ? lod.near.get(key) : geo, b.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    optimized.add(mesh);
    if (b.cabin) cabinMeshes.push(mesh);
  }
  const rel = new THREE.Matrix4();
  for (const o of keep) {
    rel.multiplyMatrices(inv, o.matrixWorld);
    const clone = new THREE.Mesh(o.geometry, o.material);
    clone.applyMatrix4(rel);
    clone.castShadow = true;
    optimized.add(clone);
  }
  const out = new THREE.Group();
  out.add(optimized);
  out.userData.cabinMeshes = cabinMeshes;
  out.userData.nearGroup = optimized;
  if (lod?.far) {
    const farMesh = new THREE.Mesh(lod.far, farLodMaterial);
    farMesh.castShadow = true;
    farMesh.visible = false;
    out.add(farMesh);
    out.userData.farMesh = farMesh;
  }
  return { ...built, holder: out };
}

const FOREIGN_PLATE = /(^|[^a-z])plates?([^a-z]|$)|licen[sc]e|manufacturerplate|platebolts/i;
const LAMP_GLASS = /light|lamp|head|tail|brake|projector|(^|[_ ])red|(^|[_ ])[lrd]_glass|emis/i;
const CABIN_TRIM = /seat|interior|leather|alcntr|alcantara|fabric|carpet|dash|_int\d*(_|$)/i;

/** True when the mesh lies wholly inside the passenger cell of a car whose bounds are `shell` (+X forward). */
function isInsideCabin(mesh, shell, box) {
  box.setFromObject(mesh);
  const sx = shell.max.x - shell.min.x;
  const sy = shell.max.y - shell.min.y;
  const sz = shell.max.z - shell.min.z;
  return (
    box.min.x > shell.min.x + sx * 0.2 &&
    box.max.x < shell.max.x - sx * 0.22 &&
    box.min.z > shell.min.z + sz * 0.1 &&
    box.max.z < shell.max.z - sz * 0.1 &&
    box.min.y > shell.min.y + sy * 0.22 &&
    box.max.y < shell.max.y - sy * 0.04
  );
}

/**
 * Normalizes any automotive GLTF scene so:
 *  - Forward axis points strictly along +X (matching cannon-es RaycastVehicle indexForwardAxis=0)
 *  - Overall vehicle length equals `spec.lengthMeters`
 *  - X and Z are centered at 0, and tire bottoms sit at `y = spec.groundOffsetY`
 *  - Paintable body materials are collected for instant runtime recoloring
 */
export function buildNormalizedCarInstance(gltf, spec) {
  const rootClone = gltf.scene.clone(true);
  rootClone.updateMatrixWorld(true);

  // 1. Determine intrinsic forward direction AND true wheelbase/lamp span from frontHint vs rearHint nodes
  let yawFix = 0;
  let measuredSpan = 0;
  const frontObj = spec.frontHint ? findNodeFuzzy(rootClone, spec.frontHint) : null;
  const rearObj = spec.rearHint ? findNodeFuzzy(rootClone, spec.rearHint) : null;

  if (frontObj && rearObj) {
    const fp = new THREE.Vector3();
    const rp = new THREE.Vector3();
    frontObj.getWorldPosition(fp);
    rearObj.getWorldPosition(rp);
    const fwd = fp.clone().sub(rp);
    measuredSpan = Math.hypot(fwd.x, fwd.z);
    if (measuredSpan > 0.01) {
      const currentYaw = Math.atan2(-fwd.z, fwd.x);
      yawFix = -currentYaw;
    }
  } else {
    const preBox = new THREE.Box3().setFromObject(rootClone);
    const preSize = preBox.getSize(new THREE.Vector3());
    if (preSize.z > preSize.x) yawFix = Math.PI / 2;
  }

  const orientGroup = new THREE.Group();
  orientGroup.rotation.y = yawFix + THREE.MathUtils.degToRad(spec.yawDeg || 0);
  orientGroup.add(rootClone);
  orientGroup.updateMatrixWorld(true);

  // 2. Scale using exact wheelbase/lamp refSpan so invisible Sketchfab floor planes never shrink the car!
  let scale = 1.0;
  if (measuredSpan > 0.05 && spec.refSpan) {
    scale = spec.refSpan / measuredSpan;
  } else {
    const box = new THREE.Box3().setFromObject(orientGroup);
    const size = box.getSize(new THREE.Vector3());
    scale = spec.lengthMeters / Math.max(0.1, size.x);
  }

  const normalizedHolder = new THREE.Group();

  // Hide any oversized Sketchfab studio floor / backdrop mesh (> 6.8m after true car scaling) & compute tight car bounds
  const carBox = new THREE.Box3();
  const meshBox = new THREE.Box3();
  const meshSize = new THREE.Vector3();
  const measureCar = () => {
    orientGroup.scale.setScalar(scale);
    orientGroup.updateMatrixWorld(true);
    carBox.makeEmpty();
    orientGroup.traverse((child) => {
      if (!child.isMesh) return;
      meshBox.setFromObject(child);
      meshBox.getSize(meshSize);
      child.userData.authoredVisible ??= child.visible;
      const isBackdrop = meshSize.x > 6.8 || meshSize.z > 6.8 || spec.hideMeshes?.some((h) => child.name.startsWith(h));
      child.visible = child.userData.authoredVisible && !isBackdrop;
      if (!isBackdrop) carBox.union(meshBox);
    });
  };
  measureCar();
  // Wheel-node spans are unreliable when wheel pivots are offset; trust the real body length instead
  const bodyLength = carBox.isEmpty() ? 0 : carBox.max.x - carBox.min.x;
  if (bodyLength > 0.1 && Math.abs(bodyLength / spec.lengthMeters - 1) > 0.2) {
    scale *= spec.lengthMeters / bodyLength;
    measureCar();
  }

  if (carBox.isEmpty()) {
    carBox.setFromObject(orientGroup);
  }
  const scaledCenter = carBox.getCenter(new THREE.Vector3());

  orientGroup.position.x -= scaledCenter.x;
  orientGroup.position.z -= scaledCenter.z;
  orientGroup.position.y += spec.groundOffsetY - carBox.min.y;
  normalizedHolder.add(orientGroup);

  // 3. Upgrade & collect paintable body materials + shadow flags
  const paintMaterials = [];
  const finalSize = carBox.getSize(new THREE.Vector3());

  const glassOpacity = spec.glassOpacity ?? 0.64;
  const restyled = new Map();
  let trimOnly = null;
  // Materials that mostly cover seats/interior trim are darkened wherever they appear (door cards, dashboard)
  const trimTris = new Map();
  normalizedHolder.updateMatrixWorld(true);
  const shellBox = new THREE.Box3().setFromObject(normalizedHolder);
  const probeBox = new THREE.Box3();
  const cabinMeshes = new Set();
  rootClone.traverse((child) => {
    if (!child.isMesh || Array.isArray(child.material) || !child.material) return;
    const m = child.material;
    const tris = (child.geometry.index ? child.geometry.index.count : child.geometry.attributes.position.count) / 3;
    const t = trimTris.get(m) || trimTris.set(m, [0, 0]).get(m);
    t[0] += tris;
    const inCabin = !m.transparent && !(m.transmission > 0) && isInsideCabin(child, shellBox, probeBox);
    if (inCabin) cabinMeshes.add(child);
    if (inCabin || CABIN_TRIM.test(child.name) || CABIN_TRIM.test(m.name || '')) t[1] += tris;
  });
  const cabinMaterials = new Set([...trimTris].filter(([, t]) => t[1] > t[0] * 0.5).map(([m]) => m));
  rootClone.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    // Number plates modelled on the source car (Texas, Philippine, dealer plates) make way for ours
    if (
      FOREIGN_PLATE.test(child.name) ||
      mats.some((m) => m && (FOREIGN_PLATE.test(m.name || '') || spec.hideMaterials?.includes(m.name)))
    ) {
      child.visible = false;
      return;
    }
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const matName = (m.name || '').toLowerCase();
      const meshName = (child.name || '').toLowerCase();
      if (spec.glassMaterials?.includes(m.name)) {
        // Windows and lamps share one texture whose alpha is the glass: smoke the clear parts,
        // leave the lamps as painted
        if (!restyled.has(m)) {
          const glass = m.clone();
          glass.transparent = true;
          glass.depthWrite = false;
          glass.roughness = 0.1;
          glass.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              diffuseColor.rgb = mix(vec3(0.04, 0.05, 0.07), diffuseColor.rgb, diffuseColor.a);
              diffuseColor.a = max(diffuseColor.a, ${glassOpacity.toFixed(2)});`
            );
          };
          glass.customProgramCacheKey = () => 'smoked-atlas-glass';
          glass.userData.mergeKey = `${m.uuid}|smoked`;
          restyled.set(m, glass);
        }
        return restyled.get(m);
      }
      // Some exports mark glass opaque and only keep its alpha: go by the name there
      const seeThrough = (m.opacity < 0.9 && (m.transparent || /glass|window|windshield/i.test(matName))) || m.transmission > 0;
      if (seeThrough && !LAMP_GLASS.test(matName) && !LAMP_GLASS.test(meshName)) {
        // Smoked window glass: hides most of the cabin and costs no transmission pass
        if (!restyled.has(m)) {
          const tint = new THREE.MeshStandardMaterial({
            color: 0x0a0d12,
            roughness: 0.08,
            metalness: 0.6,
            transparent: true,
            opacity: glassOpacity,
            depthWrite: false,
          });
          tint.name = m.name;
          tint.userData.mergeKey = `${m.uuid}|tint`;
          restyled.set(m, tint);
        }
        return restyled.get(m);
      }
      const trimNamed = cabinMeshes.has(child) || CABIN_TRIM.test(matName) || CABIN_TRIM.test(meshName);
      if (trimNamed || cabinMaterials.has(m)) {
        // Cream and red leather read as glowing blobs through the glass: charcoal instead.
        // A material mostly used on other parts (chrome, wheels) is only darkened on the trim itself
        const shared = cabinMaterials.has(m) ? restyled : (trimOnly ??= new Map());
        if (!shared.has(m)) {
          const dark = m.clone();
          const lum = dark.color.r * 0.3 + dark.color.g * 0.59 + dark.color.b * 0.11;
          if (lum > 0.035) dark.color.multiplyScalar(0.035 / lum);
          if (dark.emissive) dark.emissive.setScalar(0);
          dark.userData.mergeKey = `${m.uuid}|${shared === restyled ? 'dark' : 'trim'}`;
          shared.set(m, dark);
        }
        return shared.get(m);
      }
      const isPaint =
        spec.paintMatchers.some((pm) => matName.includes(pm)) ||
        (spec.id === 'ferrari' && meshName === 'body');

      if (isPaint) {
        const phys = new THREE.MeshPhysicalMaterial({
          color: spec.defaultColor,
          metalness: 0.78,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
        });
        phys.name = m.name;
        paintMaterials.push(phys);
        return phys;
      }
      return m;
    });

    child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0];
  });

  return {
    holder: normalizedHolder,
    paintMaterials,
    dimensions: finalSize,
  };
}

function findNodeFuzzy(root, targetName) {
  const exact = root.getObjectByName(targetName);
  if (exact) return exact;
  const lower = targetName.toLowerCase();
  let found = null;
  root.traverse((obj) => {
    if (!found && obj.name && obj.name.toLowerCase().includes(lower)) {
      found = obj;
    }
  });
  return found;
}
