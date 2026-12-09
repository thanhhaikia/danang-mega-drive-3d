import * as THREE from 'three';
import { SignField } from './signField.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 300;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadTexture(url, srgb = true) {
  const tex = new THREE.TextureLoader().load(url);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function limb(from, to, r0, r1, radial = 7) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true);
  geo.translate(0, len / 2, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  geo.translate(from.x, from.y, from.z);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, (uv.getY(i) * len) / 1.6);
  return geo;
}

/**
 * Broadleaf tree: bark trunk with forking limbs and a crown of alpha-tested leaf-cluster cards.
 * Card normals point out of the crown and inner cards are darkened, so it shades like a real canopy.
 */
function buildTree(seed, { trunkH, trunkR, crownR, crownH, cards, cardSize, lean = 0.05 }) {
  const rand = rng(seed);
  const limbs = [];
  const top = new THREE.Vector3((rand() - 0.5) * lean * trunkH, trunkH, (rand() - 0.5) * lean * trunkH);
  const mid = new THREE.Vector3(top.x * 0.3, trunkH * 0.5, top.z * 0.3);
  limbs.push(limb(new THREE.Vector3(0, -0.1, 0), mid, trunkR, trunkR * 0.8, 9));
  limbs.push(limb(mid, top, trunkR * 0.8, trunkR * 0.62, 9));
  const centre = new THREE.Vector3(top.x, trunkH + crownH * 0.42, top.z);
  const forks = 4 + Math.floor(rand() * 2);
  for (let i = 0; i < forks; i++) {
    const a = (i / forks) * Math.PI * 2 + rand() * 0.6;
    const reach = crownR * (0.5 + rand() * 0.25);
    const end = new THREE.Vector3(
      top.x + Math.cos(a) * reach,
      trunkH + crownH * (0.35 + rand() * 0.3),
      top.z + Math.sin(a) * reach
    );
    const knee = new THREE.Vector3().lerpVectors(top, end, 0.5);
    knee.y += crownH * 0.06;
    limbs.push(limb(top, knee, trunkR * 0.5, trunkR * 0.3, 6));
    limbs.push(limb(knee, end, trunkR * 0.3, trunkR * 0.1, 5));
  }
  limbs.push(limb(top, new THREE.Vector3(top.x, trunkH + crownH * 0.7, top.z), trunkR * 0.55, trunkR * 0.12, 6));
  const trunkGeo = mergeGeometries(limbs);

  const pos = [];
  const nrm = [];
  const uv = [];
  const col = [];
  const idx = [];
  const p = new THREE.Vector3();
  const out = new THREE.Vector3();
  const up = new THREE.Vector3();
  const right = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let c = 0; c < cards; c++) {
    // Points spread through the outer shell of a flattened ellipsoid
    const theta = rand() * Math.PI * 2;
    const y = rand() * 1.5 - 0.5;
    const ring = Math.sqrt(Math.max(0, 1 - y * y * (y < 0 ? 2.5 : 1)));
    const depth = 0.55 + rand() * 0.45;
    out.set(Math.cos(theta) * ring, y, Math.sin(theta) * ring).normalize();
    p.set(out.x * crownR * depth, out.y * crownH * 0.5 * depth, out.z * crownR * depth).add(centre);
    // The card's twig base points back into the crown, its leaves fan outward
    up.copy(out).add(new THREE.Vector3(rand() - 0.5, rand() * 0.6, rand() - 0.5).multiplyScalar(0.9)).normalize();
    right.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(up).normalize();
    const size = cardSize * (0.75 + rand() * 0.5);
    n.copy(out).multiplyScalar(0.75).add(new THREE.Vector3(0, 0.55, 0)).normalize();
    const shade = 0.45 + 0.55 * depth * (0.72 + 0.28 * Math.max(0, out.y + 0.4));
    const base = pos.length / 3;
    for (const [sx, sy] of [[-0.5, -0.35], [0.5, -0.35], [0.5, 0.65], [-0.5, 0.65]]) {
      pos.push(p.x + right.x * sx * size + up.x * sy * size, p.y + right.y * sx * size + up.y * sy * size, p.z + right.z * sx * size + up.z * sy * size);
      nrm.push(n.x, n.y, n.z);
      uv.push(sx + 0.5, sy + 0.35);
      col.push(shade, shade, shade);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leafGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leafGeo.setIndex(idx);
  return { trunkGeo, leafGeo };
}

/** Clipped hedge: a dark core with leaf cards over it so it never looks hollow. */
function buildShrub(seed, w, h, d) {
  const core = new THREE.SphereGeometry(1, 8, 5);
  core.scale(w * 0.36, h * 0.42, d * 0.36);
  core.translate(0, h * 0.3, 0);
  const tree = buildTree(seed, { trunkH: h * 0.12, trunkR: 0.03, crownR: Math.max(w, d) * 0.5, crownH: h * 1.3, cards: 26, cardSize: h * 1.15, lean: 0 });
  const leaf = tree.leafGeo;
  const lp = leaf.attributes.position;
  const half = Math.max(w, d) * 0.5;
  for (let i = 0; i < lp.count; i++) lp.setXYZ(i, (lp.getX(i) * w * 0.5) / half, lp.getY(i), (lp.getZ(i) * d * 0.5) / half);
  return { coreGeo: core, leafGeo: leaf };
}

function buildLampGeometry(double) {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.07, 0.13, 9.2, 8);
  pole.translate(0, 4.6, 0);
  parts.push(pole);
  const base = new THREE.CylinderGeometry(0.2, 0.24, 0.5, 8);
  base.translate(0, 0.25, 0);
  parts.push(base);
  for (const dir of double ? [1, -1] : [1]) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 8.9, 0),
      new THREE.Vector3(0, 9.9, dir * 0.5),
      new THREE.Vector3(0, 9.75, dir * 2.1)
    );
    parts.push(new THREE.TubeGeometry(curve, 6, 0.05, 6));
    const head = new THREE.BoxGeometry(0.26, 0.11, 0.78);
    head.translate(0, 9.72, dir * 2.4);
    parts.push(head);
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

function buildLampGlowGeometry(double) {
  const parts = [];
  for (const dir of double ? [1, -1] : [1]) {
    const lens = new THREE.BoxGeometry(0.2, 0.03, 0.6);
    lens.translate(0, 9.65, dir * 2.42);
    parts.push(lens);
  }
  return mergeGeometries(parts);
}

/** Light thrown on the road by a lamp head: a disc fading from warm white to nothing at its rim. */
function buildLampPoolGeometry(double) {
  const parts = [];
  for (const dir of double ? [1, -1] : [1]) {
    const disc = new THREE.CircleGeometry(7.5, 14);
    disc.rotateX(-Math.PI / 2);
    disc.translate(0, -0.03, dir * 3.2);
    const col = new Float32Array(disc.attributes.position.count * 3);
    col.set([0.62, 0.52, 0.32]); // centre vertex; the rim stays black, which adds nothing
    disc.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(disc);
  }
  return mergeGeometries(parts);
}

/** Vietnamese spun-concrete utility pole with a steel cross-arm and insulators. */
function buildPoleGeometry() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.095, 0.17, 8.6, 8);
  pole.translate(0, 4.3, 0);
  parts.push(pole);
  for (const y of [8.25, 7.35]) {
    const arm = new THREE.BoxGeometry(0.07, 0.07, 1.5);
    arm.translate(0, y, 0);
    parts.push(arm);
    for (const z of [-0.65, 0, 0.65]) {
      const ins = new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6);
      ins.translate(0, y + 0.11, z);
      parts.push(ins);
    }
  }
  const box = new THREE.BoxGeometry(0.3, 0.42, 0.2);
  box.translate(0.2, 5.6, 0);
  parts.push(box);
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/**
 * Plants the street network: instanced broadleaf street trees, clipped median hedges, LED street
 * lamps and concrete utility poles with sagging overhead wires, bucketed in 300 m cells for culling.
 */
// Atlas tiles (4 x 4): sign faces, then grey backs by outline, then the post
const SIGN_TILES = {
  speed40: { front: 0, back: 8 },
  speed50: { front: 1, back: 8 },
  speed60: { front: 2, back: 8 },
  noStop: { front: 3, back: 8 },
  noPark: { front: 4, back: 8 },
  warnCross: { front: 5, back: 9 },
  warnPed: { front: 6, back: 9 },
  pedCross: { front: 7, back: 10 },
  speed90: { front: 12, back: 8 },
  parking: { front: 13, back: 10 },
};

function buildSignAtlas() {
  const T = 128;
  const c = document.createElement('canvas');
  c.width = c.height = T * 4;
  const ctx = c.getContext('2d');
  const tile = (i, draw) => {
    ctx.save();
    ctx.translate((i % 4) * T, Math.floor(i / 4) * T);
    draw();
    ctx.restore();
  };
  const disc = (fill, ring) => {
    ctx.beginPath();
    ctx.arc(64, 64, ring ? 53 : 59, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (ring) {
      ctx.lineWidth = 12;
      ctx.strokeStyle = ring;
      ctx.stroke();
    }
  };
  const triangle = (fill, ring) => {
    ctx.beginPath();
    ctx.moveTo(64, 10);
    ctx.lineTo(120, 112);
    ctx.lineTo(8, 112);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.fillStyle = fill;
    ctx.fill();
    if (ring) {
      ctx.lineWidth = 9;
      ctx.strokeStyle = ring;
      ctx.stroke();
    }
  };
  const walker = (x, y, k) => {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(x, y, 6 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6 * k;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(x, y + 8 * k);
    ctx.lineTo(x - 2 * k, y + 26 * k);
    ctx.lineTo(x - 12 * k, y + 42 * k);
    ctx.moveTo(x - 2 * k, y + 26 * k);
    ctx.lineTo(x + 10 * k, y + 42 * k);
    ctx.moveTo(x - 11 * k, y + 20 * k);
    ctx.lineTo(x, y + 12 * k);
    ctx.lineTo(x + 11 * k, y + 22 * k);
    ctx.stroke();
  };
  const speed = (text) => () => {
    disc('#ffffff', '#d7191c');
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 67);
  };
  const slash = (both) => () => {
    disc('#1d4ed8', '#d7191c');
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#d7191c';
    ctx.beginPath();
    ctx.moveTo(27, 27);
    ctx.lineTo(101, 101);
    if (both) {
      ctx.moveTo(101, 27);
      ctx.lineTo(27, 101);
    }
    ctx.stroke();
  };
  tile(0, speed('40'));
  tile(1, speed('50'));
  tile(2, speed('60'));
  tile(3, slash(true)); // P.130 cấm dừng và đỗ xe
  tile(4, slash(false)); // P.131a cấm đỗ xe
  tile(5, () => {
    triangle('#fbd116', '#d7191c'); // W.205 đường giao nhau
    ctx.fillStyle = '#111827';
    ctx.fillRect(58, 46, 12, 52);
    ctx.fillRect(40, 66, 48, 12);
  });
  tile(6, () => {
    triangle('#fbd116', '#d7191c'); // W.224 đường người đi bộ cắt ngang
    walker(66, 50, 1);
  });
  tile(7, () => {
    ctx.fillStyle = '#1d4ed8'; // I.423 đường người đi bộ sang ngang
    ctx.fillRect(6, 6, 116, 116);
    ctx.beginPath();
    ctx.moveTo(64, 18);
    ctx.lineTo(112, 108);
    ctx.lineTo(16, 108);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    walker(66, 50, 0.95);
  });
  tile(12, speed('90'));
  tile(13, () => {
    ctx.fillStyle = '#1d4ed8'; // I.408 nơi đỗ xe
    ctx.fillRect(6, 6, 116, 116);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 96px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 64, 70);
  });
  tile(8, () => disc('#8f969c'));
  tile(9, () => triangle('#8f969c'));
  tile(10, () => {
    ctx.fillStyle = '#8f969c';
    ctx.fillRect(6, 6, 116, 116);
  });
  tile(11, () => {
    ctx.fillStyle = '#a3aab0';
    ctx.fillRect(0, 0, T, T);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class RealStreetFurniture {
  constructor(streetscape, net) {
    this.streetscape = streetscape;
    this.group = streetscape.group;
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();

    const leafMap = loadTexture('/textures/leafcluster.png');
    this.leafMat = new THREE.MeshStandardMaterial({
      map: leafMap,
      alphaTest: 0.42,
      roughness: 0.82,
      vertexColors: true,
      envMapIntensity: 0.5,
    });
    this.barkMat = new THREE.MeshStandardMaterial({ map: loadTexture('/textures/bark_color.jpg'), roughness: 0.95 });
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x2c4a1f, roughness: 1 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.7, roughness: 0.45 });
    this.concreteMat = new THREE.MeshStandardMaterial({ color: 0xa9a7a0, roughness: 0.95 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
    // Night only: a warm pool on the road under each lamp. No real lights, one instanced draw per cell
    this.poolMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      visible: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this._plantTrees(net.treeSpots);
    this._plantHedges(net.shrubSpots);
    this._placeLamps(net.lampSpots);
    this._placePoles(net.poleRuns);
    this._placeSigns(net.signSpots);
  }

  /** Traffic signs: one instanced mesh per cell drawn from a single atlas (see SignField). */
  _placeSigns(spots) {
    const field = new SignField(this.group, this._cells(spots), buildSignAtlas(), SIGN_TILES);
    for (const mesh of field.meshes) this.streetscape.treeCells.push(mesh);
    this.streetscape.signField = field;
  }

  _cells(items) {
    const cells = new Map();
    for (const it of items) {
      const key = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(it);
    }
    return cells.values();
  }

  /** One InstancedMesh per geometry per cell; `place(item, dummy)` returns an optional tint. */
  _instance(items, layers, place, range, castShadow = true) {
    for (const list of this._cells(items)) {
      let cx = 0;
      let cz = 0;
      for (const it of list) {
        cx += it.x / list.length;
        cz += it.z / list.length;
      }
      for (const [geo, mat, tinted] of layers) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((it, i) => {
          const tint = place(it, this.dummy);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(i, this.dummy.matrix);
          if (tinted && tint) mesh.setColorAt(i, tint);
        });
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        mesh.userData.cx = cx;
        mesh.userData.cz = cz;
        mesh.userData.range = range;
        this.group.add(mesh);
        this.streetscape.treeCells.push(mesh);
      }
    }
  }

  _plantTrees(spots) {
    this._buildPlanters(spots);
    const species = {
      // Shade trees along avenues (bàng / sao đen scale), smaller alley trees, ornamental median trees
      street: [
        buildTree(11, { trunkH: 3.6, trunkR: 0.2, crownR: 3.3, crownH: 5.2, cards: 96, cardSize: 3.0 }),
        buildTree(23, { trunkH: 4.2, trunkR: 0.23, crownR: 3.7, crownH: 5.8, cards: 110, cardSize: 3.2 }),
      ],
      small: [buildTree(37, { trunkH: 2.5, trunkR: 0.12, crownR: 2.1, crownH: 3.4, cards: 56, cardSize: 2.1 })],
      median: [buildTree(53, { trunkH: 1.9, trunkR: 0.09, crownR: 1.5, crownH: 2.6, cards: 44, cardSize: 1.7, lean: 0 })],
    };
    for (const kind of Object.keys(species)) {
      species[kind].forEach((tree, v) => {
        const list = spots.filter((s) => s.kind === kind && Math.floor(s.seed * 97) % species[kind].length === v);
        this._instance(
          list,
          [
            [tree.trunkGeo, this.barkMat, false],
            [tree.leafGeo, this.leafMat, true],
          ],
          (s, d) => {
            const sc = 0.82 + s.seed * 0.4;
            d.position.set(s.x, kind === 'median' ? 0.24 : 0.14, s.z);
            d.rotation.set(0, s.seed * 61.7, 0);
            d.scale.set(sc, sc * (0.92 + ((s.seed * 7) % 1) * 0.2), sc);
            // Per-tree foliage tone: fresh green to deep green
            return this.color.setHSL(0.27 + ((s.seed * 13) % 1) * 0.05, 0.25, 0.78 + ((s.seed * 29) % 1) * 0.22);
          },
          460
        );
      });
    }
  }

  /** Square tree pits: a raised concrete rim around dark soil, aligned with the kerb. */
  _buildPlanters(spots) {
    const rim = new THREE.BoxGeometry(1, 0.1, 1);
    const soil = new THREE.BoxGeometry(0.8, 0.12, 0.8);
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
    this._instance(
      spots.filter((s) => s.kind !== 'median'),
      [
        [rim, this.concreteMat, false],
        [soil, soilMat, false],
      ],
      (s, d) => {
        const size = s.kind === 'street' ? 1.05 : 0.72;
        d.position.set(s.x, 0.19, s.z);
        d.rotation.set(0, s.yaw || 0, 0);
        d.scale.set(size, 1, size);
        return null;
      },
      160,
      false
    );
  }

  _plantHedges(spots) {
    const hedge = buildShrub(71, 1.0, 0.7, 1.0);
    this._instance(
      spots,
      [
        [hedge.coreGeo, this.coreMat, false],
        [hedge.leafGeo, this.leafMat, true],
      ],
      (s, d) => {
        d.position.set(s.x, 0.24, s.z);
        d.rotation.set(0, s.yaw, 0);
        d.scale.set(Math.max(1.6, s.len * 0.95), 1, 1);
        return this.color.setHSL(0.26, 0.3, 0.8);
      },
      300,
      false
    );
  }

  _placeLamps(spots) {
    for (const double of [false, true]) {
      this._instance(
        spots.filter((s) => s.double === double),
        [
          [buildLampGeometry(double), this.steelMat, false],
          [buildLampGlowGeometry(double), this.glowMat, false],
        ],
        (s, d) => {
          d.position.set(s.x, 0.14, s.z);
          d.rotation.set(0, s.yaw, 0);
          d.scale.setScalar(1);
        },
        520
      );
      this._instance(
        spots.filter((s) => s.double === double),
        [[buildLampPoolGeometry(double), this.poolMat, false]],
        (s, d) => {
          d.position.set(s.x, 0.14, s.z);
          d.rotation.set(0, s.yaw, 0);
          d.scale.setScalar(1);
        },
        330,
        false
      );
    }
  }

  _placePoles(runs) {
    const poles = [];
    const wires = new Map();
    for (const run of runs) {
      run.forEach(([x, z], i) => {
        const next = run[i + 1] || run[i - 1];
        const yaw = Math.atan2(-(next[1] - z), next[0] - x);
        poles.push({ x, z, yaw });
        if (i === run.length - 1) return;
        const [nx, nz] = run[i + 1];
        const span = Math.hypot(nx - x, nz - z);
        if (span > 60) return;
        const px = -(nz - z) / span;
        const pz = (nx - x) / span;
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        let buf = wires.get(key);
        if (!buf) wires.set(key, (buf = { pos: [], x, z }));
        for (const [y, off] of [[8.38, -0.65], [8.38, 0], [8.38, 0.65], [7.48, -0.65], [7.48, 0.65], [6.3, 0.1]]) {
          const sag = y < 7 ? 0.9 : 0.5;
          for (let k = 0; k < 6; k++) {
            for (const t of [k / 6, (k + 1) / 6]) {
              buf.pos.push(x + (nx - x) * t + px * off, y - sag * 4 * t * (1 - t), z + (nz - z) * t + pz * off);
            }
          }
        }
      });
    }
    this._instance(
      poles,
      [[buildPoleGeometry(), this.concreteMat, false]],
      (s, d) => {
        d.position.set(s.x, 0.14, s.z);
        d.rotation.set(0, s.yaw, 0);
        d.scale.setScalar(1);
      },
      460
    );
    const wireMat = new THREE.LineBasicMaterial({ color: 0x15181c });
    for (const buf of wires.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
      const lines = new THREE.LineSegments(geo, wireMat);
      lines.userData.cx = buf.x;
      lines.userData.cz = buf.z;
      lines.userData.range = 380;
      this.group.add(lines);
      this.streetscape.treeCells.push(lines);
    }
  }
}
