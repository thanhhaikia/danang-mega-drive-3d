import * as THREE from 'three';

const VARIANTS = 24;
const SHOP_VARIANTS = 20; // the rest are plain homes with a gate
const ATLAS_COLS = 12;
const ATLAS_ROWS = VARIANTS / ATLAS_COLS;
const ATLAS_FLOORS = 5;
const FLOOR_H = 3.4;
const GRID = 2;

const SHOP_SIGNS = [
  ['TẠP HÓA', '#1d4ed8', '#ffffff'],
  ['CÀ PHÊ', '#7c2d12', '#fde68a'],
  ['PHỞ BÒ', '#b91c1c', '#fef08a'],
  ['SỬA XE', '#facc15', '#b91c1c'],
  ['NHA KHOA', '#0e7490', '#ffffff'],
  ['MỲ QUẢNG', '#15803d', '#fef9c3'],
  ['ĐIỆN THOẠI', '#dc2626', '#ffffff'],
  ['TIỆM VÀNG', '#fbbf24', '#991b1b'],
  ['HẢI SẢN', '#0369a1', '#fef08a'],
  ['BÁNH MÌ', '#f59e0b', '#7f1d1d'],
  ['BÚN CHẢ CÁ', '#be123c', '#ffffff'],
  ['NHÀ THUỐC', '#15803d', '#ffffff'],
  ['THỜI TRANG', '#db2777', '#ffffff'],
  ['CƠM TẤM', '#ea580c', '#fff7ed'],
  ['TRÀ SỮA', '#7e22ce', '#fde68a'],
  ['CẮT TÓC', '#0f172a', '#f8fafc'],
  ['GIẶT ỦI', '#0284c7', '#ffffff'],
  ['PHOTOCOPY', '#f8fafc', '#b91c1c'],
  ['VẬT LIỆU XD', '#374151', '#fde047'],
  ['KARAOKE', '#4c1d95', '#f0abfc'],
];
// Painted plaster colours common on Đà Nẵng tube houses
const WALL_TINTS = [
  [0.9, 0.87, 0.78],
  [0.95, 0.84, 0.55],
  [0.86, 0.88, 0.88],
  [0.66, 0.8, 0.86],
  [0.92, 0.7, 0.58],
  [0.7, 0.84, 0.68],
  [0.8, 0.72, 0.62],
  [0.93, 0.9, 0.8],
  [0.86, 0.62, 0.5],
  [0.6, 0.74, 0.78],
];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Atlas of tube-house fronts: shop floor at the bottom, balconies and shuttered doors above. */
function createTubeHouseAtlas() {
  const W = 256;
  const FH = 204;
  const canvas = document.createElement('canvas');
  const H = FH * ATLAS_FLOORS + 4;
  canvas.width = W * ATLAS_COLS;
  canvas.height = H * ATLAS_ROWS;
  const ctx = canvas.getContext('2d');
  const rand = rng(2024);

  for (let v = 0; v < VARIANTS; v++) {
    const x0 = (v % ATLAS_COLS) * W;
    ctx.save();
    ctx.translate(0, (ATLAS_ROWS - 1 - Math.floor(v / ATLAS_COLS)) * H);
    ctx.beginPath();
    ctx.rect(x0, 0, W, H);
    ctx.clip();
    ctx.fillStyle = '#e6e2d8';
    ctx.fillRect(x0, 0, W, H);
    // Trowelled plaster grain
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,54,46,0.06)';
      ctx.fillRect(x0 + rand() * W, rand() * H, 1 + rand() * 3, 1 + rand() * 2);
    }
    // Rain streaks and grime on old plaster
    for (let i = 0; i < 46; i++) {
      const sx = x0 + rand() * W;
      const sy = rand() * H;
      const g = ctx.createLinearGradient(0, sy, 0, sy + 40 + rand() * 120);
      g.addColorStop(0, `rgba(70,66,58,${0.05 + rand() * 0.1})`);
      g.addColorStop(1, 'rgba(70,66,58,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx, sy, 2 + rand() * 7, 160);
    }

    for (let f = 1; f < ATLAS_FLOORS; f++) {
      const yb = H - f * FH; // floor line
      const style = (v + f) % 3;
      // Opening: sliding glass doors or two shuttered windows
      if (style !== 2) {
        const ow = 150 + (v % 3) * 16;
        const ox = x0 + (W - ow) / 2;
        ctx.fillStyle = '#3d2f25';
        ctx.fillRect(ox - 5, yb - 158, ow + 10, 158);
        const glass = ctx.createLinearGradient(0, yb - 154, 0, yb);
        glass.addColorStop(0, '#31465a');
        glass.addColorStop(1, '#141c24');
        ctx.fillStyle = glass;
        ctx.fillRect(ox, yb - 153, ow, 153);
        ctx.fillStyle = style === 0 ? '#e9e6df' : '#5b4636';
        for (let k = 0; k <= 4; k++) ctx.fillRect(ox + (ow * k) / 4 - 2, yb - 153, 4, 153);
        ctx.fillRect(ox, yb - 112, ow, 3);
        // Curtain behind some panes
        if (rand() < 0.6) {
          ctx.fillStyle = 'rgba(226,214,190,0.55)';
          ctx.fillRect(ox + 4, yb - 150, ow * 0.24, 147);
        }
      } else {
        for (const wx of [x0 + 34, x0 + 146]) {
          ctx.fillStyle = '#e9e6df';
          ctx.fillRect(wx - 5, yb - 150, 86, 112);
          ctx.fillStyle = '#1b2733';
          ctx.fillRect(wx, yb - 145, 76, 102);
          ctx.fillStyle = v % 2 ? '#3f6f5a' : '#6b4f3a';
          ctx.fillRect(wx, yb - 145, 20, 102);
          ctx.fillRect(wx + 56, yb - 145, 20, 102);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          for (let l = 0; l < 12; l++) ctx.fillRect(wx, yb - 143 + l * 8.4, 76, 1.5);
        }
      }
      // Balcony slab, railing and shadow under the slab
      ctx.fillStyle = '#8f8b83';
      ctx.fillRect(x0, yb - 6, W, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x0, yb + 4, W, 9);
      if ((v + f) % 4 === 0) {
        ctx.fillStyle = '#e4e0d6';
        ctx.fillRect(x0 + 8, yb - 62, W - 16, 56);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(x0 + 8, yb - 62, W - 16, 4);
      } else {
        ctx.fillStyle = v % 2 ? '#2b2b2b' : '#d9d9d9';
        ctx.fillRect(x0 + 8, yb - 64, W - 16, 4);
        ctx.fillRect(x0 + 8, yb - 12, W - 16, 3);
        for (let bx = x0 + 10; bx < x0 + W - 8; bx += 9) ctx.fillRect(bx, yb - 62, 2, 54);
      }
      // Potted plants, drying laundry, air conditioner
      if (rand() < 0.7) {
        for (let k = 0; k < 3; k++) {
          const px = x0 + 24 + rand() * (W - 48);
          ctx.fillStyle = '#8a5a3c';
          ctx.fillRect(px - 7, yb - 22, 14, 14);
          ctx.fillStyle = ['#2f6b2a', '#3f8f38', '#27551f'][k % 3];
          ctx.beginPath();
          ctx.arc(px, yb - 34, 13 + rand() * 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (rand() < 0.55) {
        ctx.fillStyle = '#e8e8e6';
        ctx.fillRect(x0 + 192, yb - 196, 50, 30);
        ctx.fillStyle = '#9aa0a6';
        ctx.fillRect(x0 + 196, yb - 190, 42, 3);
        ctx.fillRect(x0 + 196, yb - 182, 42, 3);
      }
    }

    // Ground floor: signboard, awning shadow and a roller shutter / glass front / folding gate
    const gy = H - FH;
    const isShop = v < SHOP_VARIANTS;
    if (isShop) {
      const [label, bg, fg] = SHOP_SIGNS[v];
      ctx.fillStyle = bg;
      ctx.fillRect(x0 + 6, gy + 8, W - 12, 44);
      ctx.fillStyle = fg;
      ctx.font = 'bold 30px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x0 + W / 2, gy + 31, W - 30);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x0 + 6, gy + 52, W - 12, 8);
    }
    const oy = gy + 60;
    const oh = H - oy - 4;
    if (!isShop) {
      // Home: wooden double door, barred window and a sliding steel gate
      ctx.fillStyle = v % 2 ? '#5a3d2b' : '#3b4a57';
      ctx.fillRect(x0 + 22, oy + 6, 96, oh - 6);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x0 + 69, oy + 6, 2, oh - 6);
      ctx.fillRect(x0 + 30, oy + 16, 32, oh - 34);
      ctx.fillRect(x0 + 78, oy + 16, 32, oh - 34);
      ctx.fillStyle = '#1b2733';
      ctx.fillRect(x0 + 146, oy + 14, 86, 78);
      ctx.strokeStyle = '#cfd3d6';
      ctx.lineWidth = 2;
      for (let bx = x0 + 150; bx < x0 + 232; bx += 10) {
        ctx.beginPath();
        ctx.moveTo(bx, oy + 14);
        ctx.lineTo(bx, oy + 92);
        ctx.stroke();
      }
      ctx.fillStyle = '#b9b5ac';
      ctx.fillRect(x0 + 140, oy + 92, 98, 6);
    } else if (v % 3 === 0) {
      ctx.fillStyle = '#9aa1a6';
      ctx.fillRect(x0 + 16, oy, W - 32, oh);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let l = 0; l < oh; l += 7) ctx.fillRect(x0 + 16, oy + l, W - 32, 2);
    } else if (v % 3 === 1) {
      const g = ctx.createLinearGradient(0, oy, 0, oy + oh);
      g.addColorStop(0, '#22303c');
      g.addColorStop(1, '#0d1217');
      ctx.fillStyle = g;
      ctx.fillRect(x0 + 16, oy, W - 32, oh);
      ctx.fillStyle = '#d7d7d2';
      for (let k = 0; k <= 3; k++) ctx.fillRect(x0 + 16 + ((W - 32) * k) / 3 - 2, oy, 4, oh);
      ctx.fillStyle = 'rgba(255,220,150,0.16)';
      ctx.fillRect(x0 + 22, oy + 30, W - 44, 56);
    } else {
      ctx.fillStyle = '#12161a';
      ctx.fillRect(x0 + 16, oy, W - 32, oh);
      ctx.strokeStyle = '#6f7478';
      ctx.lineWidth = 2;
      for (let bx = x0 + 18; bx < x0 + W - 16; bx += 12) {
        ctx.beginPath();
        ctx.moveTo(bx, oy);
        ctx.lineTo(bx, oy + oh);
        ctx.stroke();
      }
    }
    // Recessed opening: shadow under the lintel and down both jambs
    const lintel = ctx.createLinearGradient(0, oy, 0, oy + 26);
    lintel.addColorStop(0, 'rgba(0,0,0,0.55)');
    lintel.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lintel;
    ctx.fillRect(x0 + 16, oy, W - 32, 26);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x0 + 16, oy, 5, oh);
    ctx.fillRect(x0 + W - 21, oy, 5, oh);
    ctx.fillStyle = '#6f6c66';
    ctx.fillRect(x0, H - 4, W, 4);
    // Party-wall edge so neighbours read as separate houses
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x0, 0, 2, H);
    ctx.fillRect(x0 + W - 2, 0, 2, H);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Fills the street frontage with Vietnamese tube houses (nhà ống) wherever the OSM extract has no
 * building: 4–6 m wide lots, 1–5 floors, painted plaster, shop fronts, balconies and roof tanks.
 */
export class RealRowHouses {
  constructor(map, net, osmBuildings, spawns = []) {
    this.map = map;
    this.net = net;
    this.occupied = new Set();
    this.bufs = new Map();
    this._markOsmBuildings(osmBuildings);
    // Keep fast-travel arrival points clear
    for (const spawn of spawns) {
      for (let x = spawn.x - 10; x <= spawn.x + 10; x += GRID) {
        for (let z = spawn.z - 10; z <= spawn.z + 10; z += GRID) this.occupied.add(this._key(x, z));
      }
    }
    // No house on a car park
    for (const l of net.parkingLots ?? []) {
      for (let t = -3; t <= l.len + 3; t += GRID * 0.5) {
        for (let n = -1; n <= l.depth + 3; n += GRID * 0.5) {
          this.occupied.add(this._key(l.x + l.tx * t + l.nx * n, l.z + l.tz * t + l.nz * n));
        }
      }
    }
    this.lots = []; // every generated house: footprint frame, size and whether it is a shop
    const rand = rng(977);
    for (const f of net.frontages) this._buildFrontage(f, rand);
    this._buildMeshes();
  }

  _key(x, z) {
    return Math.floor(x / GRID) * 100003 + Math.floor(z / GRID);
  }

  _markOsmBuildings(buildings) {
    for (const b of buildings) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of b.p) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      // Rasterise the footprint (plus its outline) rather than its bounding box
      const pts = b.p;
      for (let x = minX; x <= maxX + GRID; x += GRID) {
        for (let z = minZ; z <= maxZ + GRID; z += GRID) {
          let inside = false;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const [xi, zi] = pts[i];
            const [xj, zj] = pts[j];
            if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
          }
          if (inside) this.occupied.add(this._key(x, z));
        }
      }
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[(i + 1) % pts.length];
        const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (GRID * 0.5)) || 1;
        for (let k = 0; k <= steps; k++) {
          this.occupied.add(this._key(x0 + ((x1 - x0) * k) / steps, z0 + ((z1 - z0) * k) / steps));
        }
      }
    }
  }

  /** Lattice of points covering the lot; null if any is taken, on a road or outside the land. */
  _claim(road, ax, az, tx, tz, ox, oz, width, depth) {
    const cells = [];
    // Inset from the party walls so terraced neighbours do not block each other
    const inset = GRID * 0.75;
    const stepU = (width - inset * 2) / Math.ceil((width - inset * 2) / (GRID * 0.8));
    for (let u = inset; u <= width - inset + 0.01; u += stepU) {
      for (let d = 0.4; d <= depth + 0.01; d += GRID * 0.8) {
        const x = ax + tx * u + ox * d;
        const z = az + tz * u + oz * d;
        const key = this._key(x, z);
        if (this.occupied.has(key)) return null;
        if (this.net.roadAt(x, z, road, 2.6)) return null;
        cells.push(key);
      }
    }
    // The whole footprint outline, party-wall corners included, must stay off every carriageway
    // (its own street too), so the collider never reaches past the facade into the road
    for (const u of [0, width / 2, width]) {
      for (const d of [0, depth / 2, depth]) {
        if (this.net.roadAt(ax + tx * u + ox * d, az + tz * u + oz * d, null, 0.3)) return null;
      }
    }
    // Lots are a few metres wide, so the corners and centre are enough to stay off water and sand
    for (const [u, d] of [[0, 0], [width, 0], [0, depth], [width, depth], [width / 2, depth / 2]]) {
      const surface = this.map.getSurfaceType(ax + tx * u + ox * d, az + tz * u + oz * d);
      if (surface !== 'UrbanHighwayAsphalt') return null;
    }
    return cells;
  }

  _buildFrontage(f, rand) {
    const pts = f.pts;
    let i = 0;
    let t = 0; // metres into segment i
    const segLen = (k) => Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].z - pts[k].z);
    const at = (k, d) => {
      const l = segLen(k) || 1;
      const a = pts[k];
      const b = pts[k + 1];
      const u = d / l;
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, ox: a.ox + (b.ox - a.ox) * u, oz: a.oz + (b.oz - a.oz) * u };
    };
    t = 1.5;
    while (i < pts.length - 1) {
      const width = 4.2 + rand() * 2.2;
      // Advance `width` metres along the polyline
      const start = at(i, t);
      let j = i;
      let d = t + width;
      while (j < pts.length - 1 && d > segLen(j)) {
        d -= segLen(j);
        j++;
      }
      if (j >= pts.length - 1) break;
      const end = at(j, d);
      i = j;
      t = d;
      const chord = Math.hypot(end.x - start.x, end.z - start.z);
      if (chord < width * 0.9) continue; // bend too sharp for a straight facade
      // Local frame: t runs along the facade, o = (-tz, tx) points away from the road
      let from = start;
      let tx = (end.x - start.x) / chord;
      let tz = (end.z - start.z) / chord;
      if (-tz * start.ox + tx * start.oz < 0) {
        from = end;
        tx = -tx;
        tz = -tz;
      }
      const ox = -tz;
      const oz = tx;
      if (rand() < 0.06) continue; // alley / empty lot
      const setback = 0.5 + (rand() < 0.2 ? rand() * 2.5 : 0);
      const ax = from.x + ox * setback;
      const az = from.z + oz * setback;
      let depth = 9 + rand() * 6;
      let cells = this._claim(f.road, ax, az, tx, tz, ox, oz, chord, depth);
      if (!cells) {
        depth = 5.5;
        cells = this._claim(f.road, ax, az, tx, tz, ox, oz, chord, depth);
      }
      if (!cells) continue;
      for (const c of cells) this.occupied.add(c);
      const r = rand();
      const floors = f.rank >= 2 ? (r < 0.15 ? 2 : r < 0.55 ? 3 : r < 0.88 ? 4 : 5) : r < 0.2 ? 1 : r < 0.6 ? 2 : r < 0.9 ? 3 : 4;
      this._emitHouse(ax, az, tx, tz, ox, oz, chord, depth, floors, f.rank, rand);
    }
  }

  _buf(kind, x, z) {
    const key = `${Math.floor(x / 900)}_${Math.floor(z / 900)}|${kind}`;
    let b = this.bufs.get(key);
    if (!b) this.bufs.set(key, (b = { kind, x, z, pos: [], nrm: [], uv: [], col: [] }));
    return b;
  }

  _quad(b, p0, p1, p2, p3, n, c, uv = null) {
    // p0,p1 bottom (left, right as seen from outside); p2,p3 top (right, left)
    b.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let k = 0; k < 6; k++) {
      b.nrm.push(n[0], n[1], n[2]);
      b.col.push(c[0], c[1], c[2]);
    }
    if (uv) b.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]);
  }

  _box(b, ax, az, tx, tz, ox, oz, w, d, y0, y1, c, top = c) {
    const P = (u, v, y) => [ax + tx * u + ox * v, y, az + tz * u + oz * v];
    this._quad(b, P(w, 0, y0), P(0, 0, y0), P(0, 0, y1), P(w, 0, y1), [-ox, 0, -oz], c);
    this._quad(b, P(0, d, y0), P(w, d, y0), P(w, d, y1), P(0, d, y1), [ox, 0, oz], c);
    this._quad(b, P(0, 0, y0), P(0, d, y0), P(0, d, y1), P(0, 0, y1), [-tx, 0, -tz], c);
    this._quad(b, P(w, d, y0), P(w, 0, y0), P(w, 0, y1), P(w, d, y1), [tx, 0, tz], c);
    this._quad(b, P(0, 0, y1), P(0, d, y1), P(w, d, y1), P(w, 0, y1), [0, 1, 0], top);
  }

  _emitHouse(ax, az, tx, tz, ox, oz, w, d, floors, rank, rand) {
    const h = floors * FLOOR_H;
    const tint = WALL_TINTS[Math.floor(rand() * WALL_TINTS.length)];
    const shade = 0.74 + rand() * 0.16;
    const wall = [tint[0] * shade, tint[1] * shade, tint[2] * shade];
    const side = [wall[0] * 0.8, wall[1] * 0.8, wall[2] * 0.79];
    const roofKind = rand();
    const roof = roofKind < 0.45 ? [0.5, 0.5, 0.49] : roofKind < 0.75 ? [0.58, 0.3, 0.22] : [0.3, 0.42, 0.55];
    const plain = this._buf('plain', ax, az);
    const P = (u, v, y) => [ax + tx * u + ox * v, y, az + tz * u + oz * v];

    // Body (sides, back, roof) in plain plaster; the street face carries the facade atlas
    this._quad(plain, P(0, d, 0), P(w, d, 0), P(w, d, h), P(0, d, h), [ox, 0, oz], side);
    this._quad(plain, P(0, 0, 0), P(0, d, 0), P(0, d, h), P(0, 0, h), [-tx, 0, -tz], side);
    this._quad(plain, P(w, d, 0), P(w, 0, 0), P(w, 0, h), P(w, d, h), [tx, 0, tz], side);
    this._quad(plain, P(0, 0, h), P(0, d, h), P(w, d, h), P(w, 0, h), [0, 1, 0], roof);

    const shop = rand() < (rank >= 2 ? 0.85 : 0.3);
    let variant = shop
      ? Math.floor(rand() * SHOP_VARIANTS)
      : SHOP_VARIANTS + Math.floor(rand() * (VARIANTS - SHOP_VARIANTS));
    // Neighbours never share a front; shop types also differ from the two houses before
    if (variant === this._prevVariant || (shop && variant === this._prevVariant2)) {
      const base = shop ? 0 : SHOP_VARIANTS;
      const span = shop ? SHOP_VARIANTS : VARIANTS - SHOP_VARIANTS;
      for (let k = 1; k < span; k++) {
        const alt = base + ((variant - base + k) % span);
        if (alt !== this._prevVariant && alt !== this._prevVariant2) {
          variant = alt;
          break;
        }
      }
    }
    this._prevVariant2 = this._prevVariant;
    this._prevVariant = variant;
    this.lots.push({ ax, az, tx, tz, ox, oz, w, d, h, shop, rank });
    const col = variant % ATLAS_COLS;
    const row = Math.floor(variant / ATLAS_COLS);
    const u0 = (col + 0.004) / ATLAS_COLS;
    const u1 = (col + 0.996) / ATLAS_COLS;
    this._quad(
      this._buf('facade', ax, az),
      P(w, 0, 0), P(0, 0, 0), P(0, 0, h), P(w, 0, h),
      [-ox, 0, -oz],
      wall,
      [u0, (row + 0.001) / ATLAS_ROWS, u1, (row + floors / ATLAS_FLOORS) / ATLAS_ROWS]
    );

    // Parapet, projecting balcony slabs and a rooftop stair room / inox water tank
    this._box(plain, ax - ox * 0.12, az - oz * 0.12, tx, tz, ox, oz, w, 0.3, h, h + 0.75, wall, side);
    for (let f = 1; f < floors; f++) {
      this._box(plain, ax - ox * 0.7, az - oz * 0.7, tx, tz, ox, oz, w, 0.7, f * FLOOR_H - 0.1, f * FLOOR_H + 0.06, [0.62, 0.61, 0.58]);
    }
    if (rand() < 0.5) {
      const bx = ax + ox * d * 0.55;
      const bz = az + oz * d * 0.55;
      this._box(plain, bx, bz, tx, tz, ox, oz, w * 0.55, 3.2, h, h + 2.5, side, roof);
    }
    if (rand() < 0.6) {
      const kx = ax + tx * w * 0.65 + ox * d * 0.3;
      const kz = az + tz * w * 0.65 + oz * d * 0.3;
      this._box(plain, kx, kz, tx, tz, ox, oz, 1.0, 1.5, h + 0.5, h + 1.5, [0.78, 0.8, 0.82]);
    }
  }

  _buildMeshes() {
    const facadeMat = new THREE.MeshStandardMaterial({
      map: createTubeHouseAtlas(),
      vertexColors: true,
      roughness: 0.9,
      envMapIntensity: 0.4,
    });
    const plainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, envMapIntensity: 0.4 });
    let count = 0;
    for (const b of this.bufs.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      if (b.kind === 'facade') {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        count += b.pos.length / 18;
      }
      const mesh = new THREE.Mesh(geo, b.kind === 'facade' ? facadeMat : plainMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.map.getChunkGroup(b.x, b.z).add(mesh);
    }
    this.houseCount = count;
    this.bufs = null;
    this.occupied = null;
  }
}
