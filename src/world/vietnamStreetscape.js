import * as THREE from 'three';
import { RealStreetFurniture } from './realStreetFurniture.js';
import { getPbrMaps, applyWorldSpaceUv } from '../render/realism.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { COLLISION_GROUPS, createNeonSignTexture } from './mergedMapBuilder.js';
import { loadCarGltf } from '../vehicle/carCatalog.js';
import { mergeStaticMeshes } from '../render/staticMerge.js';
import { simplifyGeometry, triangleCount } from '../render/simplify.js';

function createCloudySkyTexture() {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  grad.addColorStop(0, '#2563eb');
  grad.addColorStop(0.42, '#60a5fa');
  grad.addColorStop(0.78, '#bae6fd');
  grad.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const seed = (n) => {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let i = 0; i < 165; i++) {
    const cx = seed(i * 3 + 1) * w;
    const cy = h * 0.10 + seed(i * 3 + 2) * (h * 0.42);
    const rx = 38 + seed(i * 3 + 3) * 115;
    const ry = rx * (0.32 + seed(i * 5) * 0.22);

    const sGrad = ctx.createRadialGradient(cx, cy + ry * 0.28, 4, cx, cy + ry * 0.28, rx);
    sGrad.addColorStop(0, 'rgba(148, 163, 184, 0.24)');
    sGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.25, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    const cGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx * 0.92);
    cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.80)');
    cGrad.addColorStop(0.55, 'rgba(248, 250, 252, 0.44)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.92, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLightGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.72)');
  g.addColorStop(0.62, 'rgba(255, 255, 255, 0.18)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function drawCountdownCanvas(ctx, secondsLeft, hexColor) {
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 118, 118);

  // Subtle LED dot-matrix background grid
  ctx.fillStyle = '#141b29';
  ctx.font = 'bold 74px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('88', 64, 68);

  const str = String(Math.max(1, Math.min(99, secondsLeft))).padStart(2, '0');
  ctx.shadowColor = hexColor;
  ctx.shadowBlur = 14;
  ctx.fillStyle = hexColor;
  ctx.fillText(str, 64, 68);
  ctx.shadowBlur = 0;
}

function createVietnamRoadSignTexture(kind = 'warning', customText = '60') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  if (kind === 'warning' || kind === 'ped_warn') {
    ctx.beginPath();
    ctx.moveTo(64, 10);
    ctx.lineTo(118, 112);
    ctx.lineTo(10, 112);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    if (kind === 'ped_warn') {
      ctx.beginPath();
      ctx.arc(64, 54, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(60, 62, 8, 22);
      ctx.fillRect(52, 84, 7, 16);
      ctx.fillRect(68, 84, 7, 16);
    } else {
      ctx.fillRect(58, 48, 12, 46);
      ctx.fillRect(42, 66, 44, 10);
    }
  } else if (kind === 'no_parking') {
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = '#1d4ed8';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(30, 30);
    ctx.lineTo(98, 98);
    ctx.moveTo(98, 30);
    ctx.lineTo(30, 98);
    ctx.lineWidth = 10;
    ctx.stroke();
  } else if (kind === 'ped_cross') {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(8, 8, 112, 112);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.strokeRect(12, 12, 104, 104);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(64, 22);
    ctx.lineTo(110, 104);
    ctx.lineTo(18, 104);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(64, 48, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(60, 56, 8, 22);
    ctx.fillRect(51, 77, 8, 18);
    ctx.fillRect(68, 77, 8, 18);
  } else {
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(customText, 64, 66);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBlueDirectionBoardTexture(line1, line2) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 27px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, 256, 76);
  ctx.font = 'bold 23px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(line2, 256, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMilestoneTexture(kmText = 'Km 985', destText = 'TAM KỲ 28') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 128, 76);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('QL 1A', 64, 48);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
  ctx.fillText(kmText, 64, 126);
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(destText, 64, 178);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoadPaintQL1ATexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.80)';
  ctx.font = 'bold 74px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('QL1A', 128, 370);
  ctx.fillRect(116, 120, 24, 155);
  ctx.beginPath();
  ctx.moveTo(128, 45);
  ctx.lineTo(182, 130);
  ctx.lineTo(74, 130);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sanitizeWalkClipRootMotion(clip) {
  const clonedClip = clip.clone();
  for (const track of clonedClip.tracks) {
    if (track.name.endsWith('.position')) {
      const vals = track.values;
      if (vals.length >= 6) {
        const dx = Math.abs(vals[vals.length - 3] - vals[0]);
        const dz = Math.abs(vals[vals.length - 1] - vals[2]);
        if (dx > 0.25 || dz > 0.25) {
          const x0 = vals[0];
          const z0 = vals[2];
          for (let i = 0; i < vals.length; i += 3) {
            vals[i] = x0;
            vals[i + 2] = z0;
          }
        }
      }
    }
  }
  return clonedClip;
}

/**
 * Builds a realistic Vietnamese Coastal Coconut Palm Tree ("Cây dừa biển Mỹ Khê / Bạch Đằng")
 * with curved segmented trunk, cluster of green coconuts, and 10 arched feathered palm fronds!
 */
function buildCoconutPalmTree(scale = 1.0) {
  const palm = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x786452, roughness: 0.92 });
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.55 });

  // Curved segmented trunk (7 stacked tapered segments curving gently!)
  let cx = 0;
  let cy = 0;
  for (let s = 0; s < 7; s++) {
    const segH = 0.92;
    const rBot = 0.22 - s * 0.014;
    const rTop = 0.205 - s * 0.014;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH, 8), trunkMat);
    const tilt = 0.06 + s * 0.018;
    seg.position.set(cx + Math.sin(tilt) * segH * 0.5, cy + segH * 0.5, 0);
    seg.rotation.z = -tilt;
    seg.castShadow = true;
    palm.add(seg);
    cx += Math.sin(tilt) * segH;
    cy += Math.cos(tilt) * segH * 0.98;
  }

  const crown = new THREE.Group();
  crown.position.set(cx, cy, 0);
  palm.add(crown);

  // Cluster of green coconuts under frond crown
  for (let c = 0; c < 5; c++) {
    const ang = (c / 5) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), coconutMat);
    nut.position.set(Math.cos(ang) * 0.16, -0.14, Math.sin(ang) * 0.16);
    crown.add(nut);
  }

  // 10 Arched Multi-Segment Palm Fronds radiating around the crown
  for (let f = 0; f < 10; f++) {
    const yaw = (f / 10) * Math.PI * 2 + (f % 2) * 0.15;
    const pitchBase = f % 2 === 0 ? 0.22 : -0.05;
    const frondPivot = new THREE.Group();
    frondPivot.rotation.y = yaw;
    crown.add(frondPivot);

    // 3-segment drooping arch per frond
    let fx = 0;
    let fy = 0;
    for (let k = 0; k < 3; k++) {
      const len = 0.92 - k * 0.12;
      const wid = k === 0 ? 0.44 : k === 1 ? 0.58 : 0.32;
      const pitch = pitchBase - k * 0.34;
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(len, wid), frondMat);
      blade.rotation.order = 'ZYX';
      blade.rotation.x = -Math.PI / 2 + 0.22;
      blade.rotation.z = pitch;
      blade.position.set(fx + Math.cos(pitch) * len * 0.5, fy + Math.sin(pitch) * len * 0.5, 0);
      blade.castShadow = true;
      frondPivot.add(blade);
      fx += Math.cos(pitch) * len * 0.95;
      fy += Math.sin(pitch) * len * 0.95;
    }
  }

  palm.scale.setScalar(scale);
  return palm;
}

export class VietnamStreetscape {
  constructor(mapBuilder) {
    this.map = mapBuilder;
    this.scene = mapBuilder.scene;
    this.group = mapBuilder.horizonGroup;

    this.skyDome = null;
    this.hasHdriSky = false;
    this.treeCells = [];
    this.pedDrawDistance = 110;
    this.pedDrawLimit = 14;
    this.trafficLights = [];
    this.pedestrians = [];
    this.glowTex = createLightGlowTexture();

    this._buildSkyDome();
    this._mergeBuilt(() => {
      this._buildAvenueMarkingsMediansAndLamps();
      this._buildTrafficLightsAtIntersections();
      this._buildLushRoadsideTreesAndPoles();
      this._buildVietnameseShophousesAndQL1AScene();
      this._buildHighwayDirectionSignsAndCrosswalks();
    });
    this._buildAnimatedPedestrians();
    mapBuilder.onRoadNetwork((net) => {
      this._mergeBuilt(() => {
        this.furniture = new RealStreetFurniture(this, net);
        this._buildDirectionBoards(net);
      });
      this._adoptSidewalkPaths(net.walkRuns);
      this._adoptZebraPaths(net.zebraCrossings());
    });
  }

  /** Runs `build`, then folds the static meshes it added to the group into one mesh per material per cell. */
  _mergeBuilt(build) {
    const before = new Set(this.group.children);
    build();
    mergeStaticMeshes(this.group.children.filter((c) => !before.has(c)), this.group);
  }

  _buildSkyDome() {
    const skyTex = createCloudySkyTexture();
    const skyGeo = new THREE.SphereGeometry(1750, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);
  }

  _buildAvenueMarkingsMediansAndLamps() {
    const grassVergeMat = applyWorldSpaceUv(
      new THREE.MeshStandardMaterial({ ...getPbrMaps('ground'), color: 0xc8d8b0, roughness: 1.0 }),
      5
    );
    for (const side of [-1, 1]) {
      const grass = new THREE.Mesh(new THREE.PlaneGeometry(1380, 95), grassVergeMat);
      grass.rotation.x = -Math.PI / 2;
      grass.position.set(-900, 0.02, 1850 + side * 60);
      grass.receiveShadow = true;
      this.group.add(grass);
    }

    const qlPaintTex = createRoadPaintQL1ATexture();
    for (const px of [-1371, -1295, -1080, -820, -560]) {
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 7.2),
        new THREE.MeshBasicMaterial({ map: qlPaintTex, transparent: true, depthWrite: false })
      );
      decal.rotation.order = 'YXZ';
      decal.rotation.x = -Math.PI / 2;
      decal.rotation.y = -Math.PI / 2;
      decal.position.set(px, 0.068, 1855.2);
      this.group.add(decal);
    }
  }

  /**
   * Authentic Đà Nẵng Galvanized Cantilever Traffic Lights ("Trụ cần vươn mạ kẽm"):
   *  - Tapered octagonal galvanized steel mast + diagonal truss brace + overhanging mast arm
   *  - QCVN 41 Signal head with white reflective border backing board & 3 curved sun-visor hoods
   *  - Live 2-digit 7-segment LED Countdown Timer ("Đồng hồ đếm ngược giây 16..01")
   *  - Lower pole-mounted repeater signal for motorcyclists + additive LED bloom sprite!
   */
  /**
   * Signal shown to traffic heading (dx, dz) at (x, z): 'G', 'Y' or 'R'; null where no light stands
   * within 45 m. The heads face the main street; the cross street gets the opposite phase.
   */
  signalFor(x, z, dx, dz, elapsed) {
    for (const tl of this.trafficLights) {
      if (Math.abs(tl.x - x) > 45 || Math.abs(tl.z - z) > 45) continue;
      const t = (elapsed + tl.phaseOffset) % 34;
      if (Math.abs(dx * tl.axisX + dz * tl.axisZ) > 0.7) return t < 16 ? 'G' : t < 19 ? 'Y' : 'R';
      return t < 20 ? 'R' : t < 31 ? 'G' : 'Y';
    }
    return null;
  }

  _buildTrafficLightsAtIntersections() {
    const spots = [
      // Cầu Rồng West Roundabout (right ahead of default spawn!)
      { x: -374, z: 24.5, yaw: Math.PI, phase: 0 },
      { x: -374, z: -6.5, yaw: 0, phase: 0 },
      // Cầu Rồng East Junction (Võ Văn Kiệt – Trần Hưng Đạo)
      { x: 452, z: -36.5, yaw: 0, phase: 12 },
      { x: 452, z: -4.5, yaw: Math.PI, phase: 12 },
      // Cầu Sông Hàn West (Lê Duẩn – Bạch Đằng)
      { x: -335, z: -1202, yaw: 0.13, phase: 6 },
      // Mỹ Khê Beach Junction (Võ Văn Kiệt – Võ Nguyên Giáp)
      { x: 1852, z: -105, yaw: 0, phase: 18 },
      // QL1A Núi Thành Junction (near Nhà nghỉ Thanh Thảo!)
      { x: -1222, z: 1865.2, yaw: Math.PI, phase: 4 },
      { x: -1222, z: 1834.8, yaw: 0, phase: 4 },
    ];

    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.78,
      roughness: 0.28,
    });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });
    const whiteBorderMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const visorHoodGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.28, 12, 1, true, -Math.PI * 0.5, Math.PI);
    visorHoodGeo.rotateZ(Math.PI / 2);

    spots.forEach((s) => {
      const tg = new THREE.Group();
      tg.position.set(s.x, 0, s.z);
      tg.rotation.y = s.yaw;

      // 1. Tapered Octagonal Galvanized Steel Mast + Base Flange + Diagonal Cantilever Arm
      const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.28, 8), galvSteelMat);
      baseFlange.position.y = 0.14;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 6.5, 8), galvSteelMat);
      mast.position.y = 3.25;
      mast.castShadow = true;

      const mastArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.2, 8), galvSteelMat);
      mastArm.rotation.x = Math.PI / 2;
      mastArm.position.set(0, 6.15, 3.0);

      // Diagonal steel tie-rod brace between upper mast and cantilever arm
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), galvSteelMat);
      brace.rotation.x = 0.95;
      brace.position.set(0, 5.35, 1.15);
      tg.add(baseFlange, mast, mastArm, brace);

      // 2. Main Overhanging 3-Aspect Horizontal/Vertical QCVN 41 Signal Head (at z = 5.1m out over lane!)
      const headZ = 4.9;
      const headY = 5.85;

      // White reflective backing plate + black signal box
      const backingPlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.56, 0.64), whiteBorderMat);
      backingPlate.position.set(0, headY, headZ);
      const signalBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.46, 0.54), housingMat);
      signalBox.position.set(0, headY, headZ);
      tg.add(backingPlate, signalBox);

      const redMat = new THREE.MeshBasicMaterial({ color: 0x3b0707 });
      const yellowMat = new THREE.MeshBasicMaterial({ color: 0x3b2a07 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

      const lensGeo = new THREE.CircleGeometry(0.165, 16);
      const lampYs = [headY + 0.45, headY, headY - 0.45];
      const lampMats = [redMat, yellowMat, greenMat];

      lampYs.forEach((ly, li) => {
        for (const faceDir of [-1, 1]) {
          const lens = new THREE.Mesh(lensGeo, lampMats[li]);
          lens.position.set(faceDir * 0.165, ly, headZ);
          lens.rotation.y = faceDir === -1 ? -Math.PI / 2 : Math.PI / 2;
          tg.add(lens);

          // Curved black sun-visor hood protruding over top half of each LED lamp!
          const hood = new THREE.Mesh(visorHoodGeo, housingMat);
          hood.position.set(faceDir * 0.25, ly + 0.02, headZ);
          if (faceDir === 1) hood.rotation.y = Math.PI;
          tg.add(hood);
        }
      });

      // Additive optical glow sprite that tracks the currently lit traffic lamp!
      const haloSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0x22c55e,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        })
      );
      haloSprite.scale.set(1.05, 1.05, 1);
      haloSprite.position.set(-0.22, headY - 0.45, headZ);
      tg.add(haloSprite);

      // 3. Live 2-Digit Digital LED Countdown Timer Box ("Đồng hồ đếm ngược giây Đà Nẵng") next to lamps!
      const cdCanvas = document.createElement('canvas');
      cdCanvas.width = 128;
      cdCanvas.height = 128;
      const cdCtx = cdCanvas.getContext('2d');
      drawCountdownCanvas(cdCtx, 16, '#22c55e');
      const cdTex = new THREE.CanvasTexture(cdCanvas);
      cdTex.colorSpace = THREE.SRGBColorSpace;
      const cdFaceMat = new THREE.MeshBasicMaterial({ map: cdTex });

      const cdBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.64, 0.58), housingMat);
      cdBox.position.set(0, headY + 0.12, headZ - 0.66);
      const cdBorder = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.66), whiteBorderMat);
      cdBorder.position.set(0, headY + 0.12, headZ - 0.66);
      tg.add(cdBox, cdBorder);

      for (const faceDir of [-1, 1]) {
        const cdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.54), cdFaceMat);
        cdScreen.position.set(faceDir * 0.145, headY + 0.12, headZ - 0.66);
        cdScreen.rotation.y = faceDir === -1 ? -Math.PI / 2 : Math.PI / 2;
        tg.add(cdScreen);
      }

      // 4. Lower Pole-Mounted Motorcycle Repeater Signal Head (at y = 2.65m on vertical mast!)
      const lowBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.86, 0.32), housingMat);
      lowBox.position.set(0, 2.65, 0.24);
      const lowBorder = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.92, 0.38), whiteBorderMat);
      lowBorder.position.set(0, 2.65, 0.24);
      tg.add(lowBox, lowBorder);
      [2.92, 2.65, 2.38].forEach((ly, li) => {
        for (const faceDir of [-1, 1]) {
          const smLens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 12), lampMats[li]);
          smLens.position.set(faceDir * 0.115, ly, 0.24);
          smLens.rotation.y = faceDir === -1 ? -Math.PI / 2 : Math.PI / 2;
          tg.add(smLens);
        }
      });

      this.group.add(tg);
      this.trafficLights.push({
        redMat,
        yellowMat,
        greenMat,
        haloSprite,
        headY,
        headZ,
        cdCtx,
        cdTex,
        lastSecondKey: '',
        phaseOffset: s.phase,
        x: s.x,
        z: s.z,
        axisX: Math.cos(s.yaw),
        axisZ: -Math.sin(s.yaw),
      });
    });
  }

  /**
   * Builds Real 3D Textured Tropical Banyan Street Trees (/models/banyan_tree.glb via InstancedMesh!),
   * Coastal Vietnamese Coconut Palms, Concrete Utility Poles, Overhead Cables & QCVN 41 Road Signs!
   */
  _buildLushRoadsideTreesAndPoles() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 });
    const utilPoleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b });

    const treeCoords = [];
    for (let x = -1500; x <= -280; x += 34) {
      treeCoords.push([x, 1830.5, 1.12], [x + 15, 1869.5, 1.04]);
    }

    // Lightweight fallback trees (hidden automatically the instant real 3D /models/banyan_tree.glb loads!)
    const fallbackTreeGroup = new THREE.Group();
    const dummy = new THREE.Object3D();
    const fbTrunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.34, 3.4, 7),
      trunkMat,
      treeCoords.length
    );
    const fbCanopy = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.5, 1),
      leafDarkMat,
      treeCoords.length
    );
    treeCoords.forEach(([tx, tz, sc], idx) => {
      dummy.position.set(tx, 1.7 * sc, tz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, idx * 1.1, 0);
      dummy.updateMatrix();
      fbTrunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx, 4.2 * sc, tz);
      dummy.updateMatrix();
      fbCanopy.setMatrixAt(idx, dummy.matrix);
    });
    fallbackTreeGroup.add(fbTrunks, fbCanopy);
    this.group.add(fallbackTreeGroup);

    // Stream Real 3D Textured Asian Banyan Street Tree (/models/banyan_tree.glb) as 1-Draw-Call InstancedMesh!
    loadCarGltf('/models/banyan_tree.glb')
      .then((gltf) => {
        let banyanMesh = null;
        gltf.scene.traverse((c) => {
          if (!banyanMesh && c.isMesh) banyanMesh = c;
        });
        if (!banyanMesh) return;

        const geo = banyanMesh.geometry.clone();
        banyanMesh.updateWorldMatrix(true, false);
        geo.applyMatrix4(banyanMesh.matrixWorld);
        geo.computeBoundingBox();
        const minY = geo.boundingBox.min.y;
        const rawH = Math.max(0.1, geo.boundingBox.max.y - minY);
        geo.translate(0, -minY, 0);

        // 80 m cells: the cells around the player draw the detailed tree, the rest a light one
        const lodGeometries = [simplifyGeometry(geo, 6000, 0.02), simplifyGeometry(geo, 1100, 0.2)];
        const cells = new Map();
        treeCoords.forEach((tc, idx) => {
          const key = `${Math.floor(tc[0] / 80)},${Math.floor(tc[1] / 80)}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push([tc, idx]);
        });
        for (const list of cells.values()) {
          const inst = new THREE.InstancedMesh(lodGeometries[1], banyanMesh.material, list.length);
          inst.userData.lodGeometries = lodGeometries;
          inst.userData.lodDist = 75;
          inst.userData.range = 420;
          inst.castShadow = true;
          inst.receiveShadow = true;
          let cx = 0;
          let cz = 0;
          list.forEach(([[tx, tz, sc], idx], k) => {
            const targetHeight = (6.2 + (idx % 3) * 0.7) * sc;
            const sFactor = targetHeight / rawH;
            dummy.position.set(tx, 0, tz);
            dummy.rotation.set(0, (idx * 2.39996) % (Math.PI * 2), 0);
            dummy.scale.set(sFactor, sFactor, sFactor);
            dummy.updateMatrix();
            inst.setMatrixAt(k, dummy.matrix);
            cx += tx / list.length;
            cz += tz / list.length;
          });
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.userData.cx = cx;
          inst.userData.cz = cz;
          this.group.add(inst);
          this.treeCells.push(inst);
        }
        this.group.remove(fallbackTreeGroup);
      })
      .catch(() => {});

    // Realistic Curved Vietnamese Coconut Palm Trees along Mỹ Khê Beach, Han River & QL1A Guesthouse Yard!
    const palmCoords = [
      // Biển Mỹ Khê / Võ Nguyên Giáp Boulevard
      [1874, -520, 1.1],
      [1880, -440, 1.05],
      [1886, -360, 1.15],
      [1892, -280, 1.0],
      [1898, -200, 1.12],
      [1904, -120, 1.08],
      [1912, -30, 1.1],
      // Bạch Đằng Han River Promenade & Cầu Rồng Approach
      [-382, -160, 1.0],
      [-382, -85, 1.06],
      [-382, 42, 1.02],
      [462, -46, 1.08],
      // QL1A Núi Thành – Nhà nghỉ Thanh Thảo yard & roadside!
      [-1302, 1871, 1.05],
      [-1268, 1871, 1.10],
      [-1422, 1872, 1.08],
    ];
    for (let i = 0; i < palmCoords.length; i++) {
      const [px, pz, pScale] = palmCoords[i];
      const palm = buildCoconutPalmTree(pScale);
      palm.position.set(px, 0, pz);
      palm.rotation.y = i * 1.45;
      this.group.add(palm);
    }

    // Concrete Utility Poles + Overhead Electric Wires + QCVN 41 Vietnamese Road Signs
    const warnMat = new THREE.MeshBasicMaterial({
      map: createVietnamRoadSignTexture('warning'),
      transparent: true,
      side: THREE.DoubleSide,
    });
    const speed60Mat = new THREE.MeshBasicMaterial({
      map: createVietnamRoadSignTexture('speed', '60'),
      transparent: true,
      side: THREE.DoubleSide,
    });
    const speed50Mat = new THREE.MeshBasicMaterial({
      map: createVietnamRoadSignTexture('speed', '50'),
      transparent: true,
      side: THREE.DoubleSide,
    });
    const noParkMat = new THREE.MeshBasicMaterial({
      map: createVietnamRoadSignTexture('no_parking'),
      transparent: true,
      side: THREE.DoubleSide,
    });
    const signMats = [warnMat, speed60Mat, noParkMat, speed50Mat];

    for (const [xStart, xEnd, zLine] of [
      [-1480, -300, 1866.5],
    ]) {
      let prevTop = null;
      let idx = 0;
      for (let px = xStart; px <= xEnd; px += 52) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 8.2, 0.24), utilPoleMat);
        pole.position.set(px, 4.1, zLine);
        const crossArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.8), utilPoleMat);
        crossArm.position.set(px, 7.8, zLine);
        this.group.add(pole, crossArm);

        const currTop = new THREE.Vector3(px, 7.85, zLine);
        if (prevTop) {
          const mid = prevTop.clone().lerp(currTop, 0.5);
          mid.y -= 0.45;
          const curve = new THREE.QuadraticBezierCurve3(prevTop, mid, currTop);
          const wireGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(8));
          this.group.add(new THREE.Line(wireGeo, wireMat));
        }
        prevTop = currTop;

        if (idx % 2 === 0) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 2.5, 6), utilPoleMat);
          post.position.set(px + 3.5, 1.25, zLine - 1.6);
          const board = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), signMats[(idx >> 1) % signMats.length]);
          board.position.set(px + 3.5, 2.42, zLine - 1.6);
          board.rotation.y = -Math.PI / 2;
          this.group.add(post, board);
        }
        idx++;
      }
    }
  }

  _buildVietnameseShophousesAndQL1AScene() {
    const plasterGray = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });
    const plasterCream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
    const plasterMint = new THREE.MeshStandardMaterial({ color: 0xd1fae5, roughness: 0.8 });
    const redTileRoofMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72 });
    const redBalusterMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 });
    const greenDoorMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.5 });
    const fenceWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const metalTankMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.15 });

    const ttGroup = new THREE.Group();
    ttGroup.position.set(-1285, 0, 1878);

    const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(24, 7.6, 10), plasterGray);
    mainBlock.position.y = 3.8;
    mainBlock.castShadow = true;
    ttGroup.add(mainBlock);

    const ttRoof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 3.0, 4), redTileRoofMat);
    ttRoof.rotation.y = Math.PI / 4;
    ttRoof.scale.set(2.25, 1, 1);
    ttRoof.position.set(0, 9.0, 0);
    ttGroup.add(ttRoof);

    const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.3, 1.8), fenceWhiteMat);
    balcSlab.position.set(0, 4.0, -5.6);
    const balcRail = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.85, 0.18), redBalusterMat);
    balcRail.position.set(0, 4.6, -6.4);
    ttGroup.add(balcSlab, balcRail);

    for (const wx of [-8, -2.6, 2.6, 8]) {
      const winUp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.1, 0.2), greenDoorMat);
      winUp.position.set(wx, 5.5, -5.02);
      const winLow = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 0.2), greenDoorMat);
      winLow.position.set(wx, 1.6, -5.02);
      ttGroup.add(winUp, winLow);
    }

    for (let fx = -11.5; fx <= 11.5; fx += 2.3) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.35, 0.28), fenceWhiteMat);
      post.position.set(fx, 0.68, -8.2);
      ttGroup.add(post);
    }
    const lowWall = new THREE.Mesh(new THREE.BoxGeometry(23.5, 0.45, 0.18), plasterGray);
    lowWall.position.set(0, 0.25, -8.2);
    ttGroup.add(lowWall);

    const ttSign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 2.1),
      new THREE.MeshBasicMaterial({
        map: createNeonSignTexture('NHÀ NGHỈ THANH THẢO • QL1A', '#7f1d1d', '#fef08a'),
        side: THREE.DoubleSide,
      })
    );
    ttSign.position.set(-8, 3.2, -8.3);
    ttGroup.add(ttSign);
    this.group.add(ttGroup);
    this.map.addStaticBox(-1285, 3.8, 1878, 12, 3.8, 5, COLLISION_GROUPS.WALL);

    const gateGroup = new THREE.Group();
    gateGroup.position.set(-1440, 0, 1882);
    for (const px of [-9, -3.5, 3.5, 9]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6.2, 1.6), plasterCream);
      col.position.set(px, 3.1, 0);
      gateGroup.add(col);
    }
    const gateBeam = new THREE.Mesh(new THREE.BoxGeometry(21, 1.6, 2.0), redBalusterMat);
    gateBeam.position.set(0, 6.6, 0);
    const gateRoof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.8, 4), redTileRoofMat);
    gateRoof.rotation.y = Math.PI / 4;
    gateRoof.scale.set(5.2, 1, 0.8);
    gateRoof.position.set(0, 8.2, 0);
    gateGroup.add(gateBeam, gateRoof);
    this.group.add(gateGroup);

    const shopLabels = ['CƠM BÌNH DÂN • PHỞ BÒ', 'SỬA XE HONDA • RỬA XE', 'CÀ PHÊ VÕNG • GIẢI KHÁT', 'TẠP HÓA VẬT LIỆU XD'];
    const mats = [plasterCream, plasterMint, plasterGray];
    for (let i = 0; i < 16; i++) {
      const hx = -1220 + i * 58;
      const hz = 1877 + (i % 2) * 3;
      const hw = 8.5 + (i % 3) * 2.5;
      const hh = i % 3 === 0 ? 7.2 : 4.4;
      const hd = 11;

      const house = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), mats[i % mats.length]);
      house.position.set(hx, hh * 0.5, hz);
      house.castShadow = true;
      this.group.add(house);

      if (i % 2 === 0) {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(hd * 0.72, 2.6, 4), redTileRoofMat);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(hw / hd, 1, 1);
        roof.position.set(hx, hh + 1.3, hz);
        this.group.add(roof);
      } else {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.8, 10), metalTankMat);
        tank.rotation.z = Math.PI / 2;
        tank.position.set(hx + 1.2, hh + 0.9, hz + 1.5);
        this.group.add(tank);
      }

      if (i % 4 === 1) {
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(5.5, 1.35),
          new THREE.MeshBasicMaterial({
            map: createNeonSignTexture(shopLabels[(i >> 2) % shopLabels.length], '#0f172a', '#38bdf8'),
            side: THREE.DoubleSide,
          })
        );
        sign.position.set(hx, 3.2, hz - hd * 0.5 - 0.2);
        this.group.add(sign);
      }
    }
  }

  /** Blue direction boards: built once the street data is in, so the post can stand on the sidewalk. */
  _buildDirectionBoards(net) {
    const { dirBoards, steelMat } = this._dirBoards;
    for (const b of dirBoards) {
      // The post stands behind the nearest kerb; the panel hangs towards the road on a gantry arm
      let px = b.x;
      let pz = b.z;
      if (net?.roadAt(px, pz)) {
        search: for (let r = 1; r <= 40; r += 0.5) {
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            const x = b.x + Math.cos(a) * r;
            const z = b.z + Math.sin(a) * r;
            if (net.roadAt(x, z) || net.roadAt(b.x + Math.cos(a) * (r + 0.9), b.z + Math.sin(a) * (r + 0.9))) continue;
            px = b.x + Math.cos(a) * (r + 0.6);
            pz = b.z + Math.sin(a) * (r + 0.6);
            break search;
          }
        }
      }
      const dist = Math.hypot(b.x - px, b.z - pz);
      const armLen = Math.min(6, dist);
      const ux = dist > 0 ? (b.x - px) / dist : 0;
      const uz = dist > 0 ? (b.z - pz) / dist : 0;
      const g = new THREE.Group();
      g.position.set(px, 0, pz);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 6.8, 10), steelMat);
      post.position.y = 3.4;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10), steelMat);
      base.position.y = 0.22;
      g.add(post, base);
      if (armLen > 0.5) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, armLen, 8), steelMat);
        arm.rotation.z = Math.PI / 2;
        arm.rotation.y = Math.atan2(-uz, ux);
        arm.position.set((ux * armLen) / 2, 6.6, (uz * armLen) / 2);
        g.add(arm);
      }
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.65),
        new THREE.MeshBasicMaterial({
          map: createBlueDirectionBoardTexture(b.l1, b.l2),
          side: THREE.DoubleSide,
        })
      );
      panel.rotation.y = b.yaw;
      panel.position.set(ux * armLen, 5.75, uz * armLen);
      g.add(panel);
      this.group.add(g);
      this.map.extraPosts.push([px, pz]);
    }
  }

  _buildHighwayDirectionSignsAndCrosswalks() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.32 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const pedSignMat = new THREE.MeshBasicMaterial({
      map: createVietnamRoadSignTexture('ped_cross'),
      side: THREE.DoubleSide,
    });

    const dirBoards = [
      {
        x: -395,
        z: 24.5,
        yaw: -Math.PI / 2,
        l1: '↑ CẦU RỒNG • BIỂN MỸ KHÊ',
        l2: '← BẠCH ĐẰNG  |  SÂN BAY ĐÀ NẴNG →',
      },
      {
        x: 468,
        z: -9,
        yaw: -Math.PI / 2,
        l1: '↑ VÕ VĂN KIỆT • BIỂN MỸ KHÊ 1.5KM',
        l2: '← CẦU SÔNG HÀN  |  CẦU TRẦN THỊ LÝ →',
      },
      {
        x: 1858,
        z: -115,
        yaw: -Math.PI / 2,
        l1: '← BÁN ĐẢO SƠN TRÀ • CHÙA LINH ỨNG',
        l2: 'VÕ NGUYÊN GIÁP • BÃI BIỂN MỸ KHÊ →',
      },
      {
        x: -1338,
        z: 1865.6,
        yaw: -Math.PI / 2,
        l1: '↑ QUỐC LỘ 1A • ĐỊA PHẬN NÚI THÀNH',
        l2: 'CHU LAI 6KM  •  TAM KỲ 28KM',
      },
      {
        x: -1160,
        z: 1835.8,
        yaw: Math.PI / 2,
        l1: '↑ QUỐC LỘ 1A • HƯỚNG VỀ TP. ĐÀ NẴNG',
        l2: 'NHÀ NGHỈ THANH THẢO • KHU ĐÔNG DÂN CƯ',
      },
    ];

    this._dirBoards = { dirBoards, steelMat };

    const milestoneBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
    const milestoneCapMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    let kmNum = 985;
    for (let mx = -1420; mx <= -380; mx += 160) {
      const mg = new THREE.Group();
      mg.position.set(mx, 0, 1864.0);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.92, 0.24), milestoneBodyMat);
      pillar.position.y = 0.46;
      const redCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.38, 10), milestoneCapMat);
      redCap.rotation.z = Math.PI / 2;
      redCap.position.y = 0.92;
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(0.36, 0.86),
        new THREE.MeshBasicMaterial({ map: createMilestoneTexture(`Km ${kmNum}`, 'CHU LAI 6') })
      );
      face.position.set(-0.20, 0.46, 0);
      face.rotation.y = -Math.PI / 2;
      mg.add(pillar, redCap, face);
      this.group.add(mg);
      kmNum++;
    }

    const crosswalks = [
      { x: -376, z: 9, widthZ: 24, yaw: 0 },
      { x: 454, z: -20, widthZ: 24, yaw: 0 },
      { x: -338, z: -1190, widthZ: 20, yaw: 0.12 },
      { x: 1856, z: -92, widthZ: 22, yaw: 0 },
      { x: -1224, z: 1850, widthZ: 24, yaw: 0 },
    ];

    for (const cw of crosswalks) {
      const cwg = new THREE.Group();
      cwg.position.set(cw.x, 0.069, cw.z);
      cwg.rotation.y = cw.yaw;

      // White Stop Line before crosswalk
      const stopLine = new THREE.Mesh(new THREE.PlaneGeometry(0.45, cw.widthZ), stripeMat);
      stopLine.rotation.x = -Math.PI / 2;
      stopLine.position.set(-2.6, 0, 0);
      cwg.add(stopLine);

      const count = Math.floor(cw.widthZ / 1.6);
      for (let i = 0; i < count; i++) {
        const sz = -cw.widthZ * 0.5 + 0.8 + i * 1.6;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.72), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(0, 0, sz);
        cwg.add(stripe);
      }

      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.4, 6), steelMat);
        post.position.set(-2.2 * side, 1.2, side * (cw.widthZ * 0.5 + 1.4));
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78), pedSignMat);
        sign.position.set(-2.2 * side, 2.25, side * (cw.widthZ * 0.5 + 1.4));
        sign.rotation.y = Math.PI / 2;
        cwg.add(post, sign);
      }
      this.group.add(cwg);
    }
  }

  /**
   * Builds 44 animated 3D Pedestrians upgraded automatically with Real Rigged 3D Textured Human GLBs
   * (/models/rider_man.glb & /models/walker_woman.glb playing mocap 'walk' AnimationMixer clips)!
   */
  _buildAnimatedPedestrians() {
    const shirtPalette = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xf8fafc, 0xec4899, 0x8b5cf6, 0x06b6d4];
    const pantsPalette = [0x1e293b, 0x0f172a, 0x334155, 0x1e3a5f, 0x44403c];
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe5b89b, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88 });

    const paths = [
      { x0: -510, z0: 27.5, x1: -374, z1: 23.5, count: 6 },
      { x0: -510, z0: -6.5, x1: -374, z1: -9.5, count: 5 },
      { x0: -386, z0: -260, x1: -386, z1: 95, count: 7 },
      { x0: 454, z0: -36.5, x1: 690, z1: -47.5, count: 5 },
      { x0: 454, z0: -4.5, x1: 690, z1: -15.5, count: 4 },
      { x0: -342, z0: -1310, x1: -342, z1: -1080, count: 4 },
      { x0: 1878, z0: -520, x1: 1915, z1: -160, count: 5 },
      { x0: -1450, z0: 1867.2, x1: -1140, z1: 1867.2, count: 5 },
      { x0: -1430, z0: 1832.8, x1: -1150, z1: 1832.8, count: 3 },
    ];

    let idx = 0;
    for (const p of paths) {
      for (let k = 0; k < p.count; k++) {
        const shirtMat = new THREE.MeshStandardMaterial({
          color: shirtPalette[idx % shirtPalette.length],
          roughness: 0.72,
        });
        const pantsMat = new THREE.MeshStandardMaterial({
          color: pantsPalette[idx % pantsPalette.length],
          roughness: 0.8,
        });

        const root = new THREE.Group();
        const fallbackBody = new THREE.Group();

        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.115, 0.38, 12), shirtMat);
        torso.scale.set(0.72, 1, 1.05);
        torso.position.y = 1.12;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.098, 10, 8), skinMat);
        head.position.y = 1.48;
        fallbackBody.add(torso, head);

        {
          const hair = new THREE.Mesh(
            new THREE.SphereGeometry(0.102, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
            hairMat
          );
          hair.position.y = 1.50;
          fallbackBody.add(hair);
        }

        const legGeo = new THREE.CapsuleGeometry(0.052, 0.44, 4, 6);
        legGeo.translate(0, -0.28, 0);
        const legL = new THREE.Mesh(legGeo, pantsMat);
        legL.position.set(0, 0.84, -0.085);
        const legR = new THREE.Mesh(legGeo, pantsMat);
        legR.position.set(0, 0.84, 0.085);

        const armGeo = new THREE.CapsuleGeometry(0.04, 0.34, 4, 6);
        armGeo.translate(0, -0.20, 0);
        const armL = new THREE.Mesh(armGeo, shirtMat);
        armL.position.set(0, 1.30, -0.18);
        const armR = new THREE.Mesh(armGeo, shirtMat);
        armR.position.set(0, 1.30, 0.18);

        fallbackBody.add(legL, legR, armL, armR);
        // Stand-in parts stay hidden: a walker is shown only once its rigged model is attached
        fallbackBody.visible = false;
        root.visible = false;
        root.add(fallbackBody);
        this.scene.add(root);

        const tStart = (k + 0.5) / p.count;
        const dir = idx % 2 === 0 ? 1 : -1;
        const speed = 1.15 + (idx % 4) * 0.16;
        const segLen = Math.hypot(p.x1 - p.x0, p.z1 - p.z0) || 1;

        this.pedestrians.push({
          id: idx,
          root,
          fallbackBody,
          mixer: null,
          legL,
          legR,
          armL,
          armR,
          x0: p.x0,
          z0: p.z0,
          x1: p.x1,
          z1: p.z1,
          segLen,
          t: tStart,
          dir,
          speed,
          phase: idx * 1.37,
        });
        idx++;
      }
    }

    // Realistic rigged adults (Microsoft Rocketbox, MIT) sharing one skeleton and two walk cycles
    const PEOPLE = ['woman_1', 'man_1', 'woman_2', 'man_2', 'woman_3', 'man_3', 'woman_4', 'man_4'];
    const urls = [...PEOPLE, 'walk_f', 'walk_m'].map((n) => `/models/people/${n}.glb`);
    Promise.all(urls.map((u) => loadCarGltf(u)))
      .then((gltfs) => {
        const walkClips = { woman: gltfs[PEOPLE.length].animations[0], man: gltfs[PEOPLE.length + 1].animations[0] };
        const templates = PEOPLE.map((name, i) => {
          const scene = gltfs[i].scene;
          scene.updateMatrixWorld(true);
          const names = new Set();
          scene.traverse((o) => names.add(o.name));
          // Keep only the tracks this character has bones for; pin the root so the walk stays in place
          const clip = sanitizeWalkClipRootMotion(walkClips[name.split('_')[0]]);
          clip.tracks = clip.tracks.filter((t) => names.has(t.name.slice(0, t.name.lastIndexOf('.'))));

          const toe = scene.getObjectByName('Bip01_L_Toe0');
          const foot = scene.getObjectByName('Bip01_L_Foot');
          let yawFix = 0;
          if (toe && foot) {
            const fwd = toe.getWorldPosition(new THREE.Vector3()).sub(foot.getWorldPosition(new THREE.Vector3()));
            if (Math.hypot(fwd.x, fwd.z) > 0.005) yawFix = -Math.atan2(-fwd.z, fwd.x);
          }
          const height = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).y || 1.75;
          // Walkers are never seen from closer than the kerb: a third of the triangles is enough
          scene.traverse((o) => {
            if (o.isMesh) o.geometry = simplifyGeometry(o.geometry, triangleCount(o.geometry) * 0.34, 0.01);
          });
          return { scene, clip, yawFix, height, woman: name.startsWith('woman') };
        });

        for (const ped of this.pedestrians) {
          const tpl = templates[ped.id % templates.length];
          const clonedChar = SkeletonUtils.clone(tpl.scene);
          clonedChar.traverse((c) => {
            if (c.isMesh) {
              c.castShadow = true;
              c.frustumCulled = false;
            }
          });

          const orient = new THREE.Group();
          orient.rotation.y = tpl.yawFix;
          const humanHeight = (tpl.woman ? 1.55 : 1.66) + ((ped.id * 7) % 5) * 0.02;
          orient.scale.setScalar(humanHeight / tpl.height);
          orient.add(clonedChar);

          ped.root.add(orient);
          ped.fallbackBody.visible = false;
          ped.ready = true;

          const mixer = new THREE.AnimationMixer(clonedChar);
          const action = mixer.clipAction(tpl.clip);
          action.timeScale = ped.speed * 0.72;
          action.play();
          mixer.setTime((ped.id * 0.43) % Math.max(0.5, tpl.clip.duration));
          ped.mixer = mixer;
        }
      })
      .catch((err) => console.warn('Pedestrian models failed to load', err));
  }

  /** Conical hats (nón lá) on any pedestrian; must stay 0. */
  countPedestrianConicalHats() {
    let hats = 0;
    for (const ped of this.pedestrians) {
      ped.root.traverse((o) => {
        if (o.isMesh && (o.geometry.type === 'ConeGeometry' || /non.?la|conical/i.test(o.name))) hats++;
      });
    }
    return hats;
  }

  /** Straight stretches of real sidewalk; city pedestrians are pooled onto the ones near the player. */
  _adoptSidewalkPaths(walkRuns) {
    this.pedPaths = [];
    for (const run of walkRuns) {
      let i = 0;
      while (i < run.length - 1) {
        let j = i + 1;
        while (j + 1 < run.length) {
          const [ax, az] = run[i];
          const [bx, bz] = run[j + 1];
          const len = Math.hypot(bx - ax, bz - az);
          let straight = len < 150;
          for (let k = i + 1; straight && k <= j; k++) {
            const off = Math.abs((run[k][0] - ax) * (bz - az) - (run[k][1] - az) * (bx - ax)) / len;
            if (off > 0.45) straight = false;
          }
          if (!straight) break;
          j++;
        }
        const len = Math.hypot(run[j][0] - run[i][0], run[j][1] - run[i][1]);
        if (len > 28) this.pedPaths.push({ x0: run[i][0], z0: run[i][1], x1: run[j][0], z1: run[j][1], len , laneHalf: run.laneHalf ?? 0.38 });
        i = j;
      }
    }
    for (const ped of this.pedestrians) {
      // Every walker joins the sidewalk pool; the old hand-placed routes crossed the carriageway
      ped.pooled = true;
      ped.parked = true;
      ped.root.visible = false;
    }
  }

  /**
   * Zebra crossings under a traffic light join the walking pool. A walker on one waits on the kerb
   * and steps off only while the traffic it crosses has red for the whole way over.
   */
  _adoptZebraPaths(zebras) {
    for (const z of zebras) {
      const mx = (z.x0 + z.x1) / 2;
      const mz = (z.z0 + z.z1) / 2;
      if (this.signalFor(mx, mz, z.tx, z.tz, 0) === null) continue;
      // Both kerb ends must be off every through carriageway, or walkers would wait in a crossing
      // street's lane. Slip roads are not checked: at the big junctions they hug every corner.
      const net = this.map.roadNetwork;
      if (net.roadAt(z.x0, z.z0, null, 0, 0, true) || net.roadAt(z.x1, z.z1, null, 0, 0, true)) continue;
      this.pedPaths.push({ ...z, laneHalf: 0.6, zebra: true });
    }
  }

  /** May a walker standing on the kerb of this zebra start across now? */
  _zebraWalk(ped, elapsed) {
    const mx = (ped.x0 + ped.x1) / 2;
    const mz = (ped.z0 + ped.z1) / 2;
    const z = ped.zebra;
    const need = (z.halfW * 2 + 1) / ped.speed;
    return (
      this.signalFor(mx, mz, z.tx, z.tz, elapsed) === 'R' &&
      this.signalFor(mx, mz, z.tx, z.tz, elapsed + need) === 'R'
    );
  }

  _relocatePedestrian(ped, nearby) {
    if (nearby.length === 0) {
      ped.parked = true;
      ped.root.visible = false;
      return;
    }
    const col = this.map.streetColliders;
    for (let attempt = 0; attempt < 6; attempt++) {
      // About one walker in eight heads for a signalled zebra when one is near
      const zebras = attempt === 0 && Math.random() < 0.12 ? nearby.filter((p) => p.zebra) : [];
      const pool = zebras.length ? zebras : nearby;
      const path = pool[Math.floor(Math.random() * pool.length)];
      if (path.clear === undefined) this._clearWalkway(path, col);
      if (!path.clear) continue;
      // On a zebra they start on a kerb, never in the middle of the road
      const t = path.zebra ? (Math.random() < 0.5 ? 0 : 1) : Math.random();
      const x = path.x0 + (path.x1 - path.x0) * t;
      const z = path.z0 + (path.z1 - path.z0) * t;
      // Keep walkers apart so they never stand inside one another
      const crowded = this.pedestrians.some(
        (other) =>
          other !== ped && !other.parked && Math.hypot(other.root.position.x - x, other.root.position.z - z) < 2.2
      );
      if (crowded) continue;
      ped.x0 = path.x0;
      ped.z0 = path.z0;
      ped.x1 = path.x1;
      ped.z1 = path.z1;
      ped.segLen = path.len;
      ped.laneHalf = path.laneHalf;
      ped.zebra = path.zebra ? path : null;
      ped.dir = path.zebra ? (t === 0 ? 1 : -1) : ped.dir;
      ped.t = t;
      ped.yOffset = 0.16;
      ped.parked = false;
      ped.root.position.set(x, 0, z);
      return;
    }
    ped.parked = true;
    ped.root.visible = false;
  }

  /**
   * Shifts a sidewalk path sideways until a 0.9 m wide walker lane along it misses every house,
   * trunk, pole and sign post and stays off the road; marks the path unusable when no such lane exists.
   */
  _clearWalkway(path, col) {
    path.clear = true;
    if (!col) return;
    const nx = -(path.z1 - path.z0) / path.len;
    const nz = (path.x1 - path.x0) / path.len;
    if (path.zebra) {
      // A zebra stays where it is painted: usable only if nothing stands on it or on its kerbs
      for (let d = 0; path.clear && d <= path.len; d += 0.5) {
        const u = d / path.len;
        if (col.wallHit(path.x0 + (path.x1 - path.x0) * u, path.z0 + (path.z1 - path.z0) * u, 1.0)) path.clear = false;
      }
      return;
    }
    const steps = Math.ceil(path.len / 0.8);
    const net = this.map.roadNetwork;
    for (const shift of [0, 0.4, -0.4, 0.8, -0.8]) {
      let free = true;
      for (let k = 0; free && k <= steps; k++) {
        const u = k / steps;
        const cx = path.x0 + (path.x1 - path.x0) * u;
        const cz = path.z0 + (path.z1 - path.z0) * u;
        free = !col.wallHit(cx + nx * shift, cz + nz * shift, 0.45);
        // Walkers use the two lanes 0.38 m either side of the line; neither may be on the carriageway
        for (const lane of [shift - 0.38, shift + 0.38]) {
          if (free && net?.roadAt(cx + nx * lane, cz + nz * lane)) free = false;
        }
      }
      if (!free) continue;
      path.x0 += nx * shift;
      path.z0 += nz * shift;
      path.x1 += nx * shift;
      path.z1 += nz * shift;
      return;
    }
    path.clear = false;
  }

  update(dt, elapsed, atmosphere, playerPos = null) {
    if (this.furniture) this.furniture.poolMat.visible = atmosphere === 'night';
    if (this.skyDome) {
      this.skyDome.visible = atmosphere === 'day' && !this.hasHdriSky;
      if (playerPos) {
        this.skyDome.position.set(playerPos.x, 0, playerPos.z);
      }
    }

    // Cycle Vietnamese traffic lights + live 2-digit LED countdown timer: Green (16s) -> Yellow (3s) -> Red (15s) = 34s
    for (const tl of this.trafficLights) {
      const t = (elapsed + tl.phaseOffset) % 34;
      let stateKey = 'G';
      let secLeft = 16;
      let hexStr = '#22c55e';
      let haloHex = 0x22c55e;
      let haloY = tl.headY - 0.45;

      if (t < 16) {
        stateKey = 'G';
        secLeft = Math.ceil(16 - t);
        hexStr = '#22c55e';
        haloHex = 0x22c55e;
        haloY = tl.headY - 0.45;
      } else if (t < 19) {
        stateKey = 'Y';
        secLeft = Math.ceil(19 - t);
        hexStr = '#facc15';
        haloHex = 0xfacc15;
        haloY = tl.headY;
      } else {
        stateKey = 'R';
        secLeft = Math.ceil(34 - t);
        hexStr = '#ff2a2a';
        haloHex = 0xff2222;
        haloY = tl.headY + 0.45;
      }

      tl.greenMat.color.setHex(stateKey === 'G' ? 0x22c55e : 0x072412);
      tl.yellowMat.color.setHex(stateKey === 'Y' ? 0xfacc15 : 0x292005);
      tl.redMat.color.setHex(stateKey === 'R' ? 0xff1e1e : 0x2b0707);

      tl.haloSprite.material.color.setHex(haloHex);
      tl.haloSprite.position.y = haloY;

      const cdKey = `${stateKey}${secLeft}`;
      if (tl.lastSecondKey !== cdKey) {
        tl.lastSecondKey = cdKey;
        drawCountdownCanvas(tl.cdCtx, secLeft, hexStr);
        tl.cdTex.needsUpdate = true;
      }
    }

    if (playerPos) {
      for (const cell of this.treeCells) {
        const d = Math.hypot(cell.userData.cx - playerPos.x, cell.userData.cz - playerPos.z);
        cell.visible = d < (cell.userData.range || 750);
        const lods = cell.userData.lodGeometries;
        if (lods && cell.visible) cell.geometry = lods[d < cell.userData.lodDist ? 0 : 1];
      }
    }

    // Update 3D Rigged GLB Pedestrians strolling along sidewalks & QL1A verges
    const nowMs = performance.now();
    const repool = playerPos && this.pedPaths?.length && nowMs - (this._lastPedPool || 0) > 1500;
    let nearbyPaths = null;
    if (repool) {
      this._lastPedPool = nowMs;
      nearbyPaths = this.pedPaths.filter((path) => {
        const d = Math.hypot((path.x0 + path.x1) * 0.5 - playerPos.x, (path.z0 + path.z1) * 0.5 - playerPos.z);
        return d > 14 && d < 95;
      });
    }
    if (repool) {
      // Only the nearest walkers are drawn: each one costs several draw calls
      const byDist = this.pedestrians.filter((p) => !p.parked && p.ready).sort((a, b) => (a.dist || 0) - (b.dist || 0));
      byDist.forEach((p, i) => (p.crowded = i >= this.pedDrawLimit));
    }
    for (const ped of this.pedestrians) {
      if (ped.pooled) {
        if (repool) {
          const far =
            ped.parked ||
            Math.hypot(ped.root.position.x - playerPos.x, ped.root.position.z - playerPos.z) > 125;
          if (far) this._relocatePedestrian(ped, nearbyPaths);
        }
        if (ped.parked) continue;
      }
      if (!ped.ready || !this.pedPaths) continue;
      // Nobody walks through the person in front: queue behind a slower walker on the same path
      let pace = ped.speed;
      for (const other of this.pedestrians) {
        if (other === ped || other.parked || !other.ready || other.dir !== ped.dir) continue;
        if (other.x0 !== ped.x0 || other.z0 !== ped.z0 || other.x1 !== ped.x1 || other.z1 !== ped.z1) continue;
        const gap = (other.t - ped.t) * ped.dir * ped.segLen;
        if (gap > 0 && gap < 1.4) pace = Math.min(pace, other.speed * (gap < 0.9 ? 0.5 : 1));
      }
      // Kerb of a zebra: wait for the walk phase. The kerb is the 1 m of sidewalk at each end.
      ped.waiting = false;
      if (ped.zebra) {
        const kerb = 1 / ped.segLen;
        const atStart = ped.dir > 0 ? ped.t <= kerb : ped.t >= 1 - kerb;
        if (atStart && !this._zebraWalk(ped, elapsed)) {
          ped.waiting = true;
          pace = 0;
        }
      }
      ped.t += (ped.dir * pace * dt) / ped.segLen;
      if (ped.t > 1) {
        ped.t = 1;
        ped.dir = -1;
      } else if (ped.t < 0) {
        ped.t = 0;
        ped.dir = 1;
      }

      // Walkers keep right, so the two directions on one sidewalk pass side by side
      const lane = ped.pooled ? ((ped.laneHalf ?? 0.38) * ped.dir) / ped.segLen : 0;
      const px = ped.x0 + (ped.x1 - ped.x0) * ped.t - (ped.z1 - ped.z0) * lane;
      const pz = ped.z0 + (ped.z1 - ped.z0) * ped.t + (ped.x1 - ped.x0) * lane;

      const dist = playerPos ? Math.hypot(px - playerPos.x, pz - playerPos.z) : 0;
      ped.dist = dist;
      if (dist > this.pedDrawDistance || ped.crowded) {
        ped.root.visible = false;
        continue;
      }
      ped.root.visible = true;

      const dx = (ped.x1 - ped.x0) * ped.dir;
      const dz = (ped.z1 - ped.z0) * ped.dir;
      const yaw = Math.atan2(-dz, dx);
      const groundY = this.map.getElevationAt(px, pz);

      // 0.16 m is the sidewalk; on the zebra itself the walker is down on the asphalt
      const onRoad = ped.zebra && Math.abs(ped.t - 0.5) * ped.segLen < ped.zebra.halfW;
      ped.root.position.set(px, groundY + (onRoad ? 0.02 : ped.yOffset || 0), pz);
      ped.root.rotation.y = yaw;

      if (ped.mixer) {
        if (!ped.waiting) ped.mixer.update(dt);
      } else {
        const swing = Math.sin(elapsed * (ped.speed * 4.4) + ped.phase) * 0.52;
        ped.legL.rotation.z = swing;
        ped.legR.rotation.z = -swing;
        ped.armL.rotation.z = -swing * 0.75;
        ped.armR.rotation.z = swing * 0.75;
      }
    }
  }
}
