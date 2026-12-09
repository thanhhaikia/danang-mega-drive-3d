import { mergeStaticMeshes } from '../render/staticMerge.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as CANNON from 'cannon-es';
import {
  addSmoothRampBox,
  BRIDGE_DECK_Y,
  COLLISION_GROUPS,
  createNeonSignTexture,
  DEOLE_WAYPOINTS,
  GARAGE_NORTH_POS,
  GARAGE_POS,
  getHanRiverEdges,
  PROTOTYPE_HEIST_POS,
  TOLL_BOOTH_POS,
} from './mergedMapBuilder.js';
import { loadFerrariModel } from '../vehicle/multiSurfaceCar.js';

export const SONG_HAN_SWING_S = 7; // seconds for the swing span to turn 90°

// Dragon water jet: launch velocity (m/s), gravity (m/s²) and time in the air until it meets the deck
const DRAGON_BODY_R = 1.85;
// Underside of the dragon's body above the deck at its troughs: the height of the plinth it rests on
const DRAGON_BODY_CLEARANCE = 0.75;
export const WATER_JET_V0 = { x: 22, y: 12 };
export const WATER_JET_G = 14;
export const WATER_JET_FLIGHT_S = 2.4;

/** Where water that left `mouth` t seconds ago is now. */
export function waterJetPoint(mouth, t) {
  return new THREE.Vector3(mouth.x + WATER_JET_V0.x * t, mouth.y + WATER_JET_V0.y * t - 0.5 * WATER_JET_G * t * t, mouth.z);
}

export class LandmarksAndDams {
  constructor(mapBuilder) {
    this.map = mapBuilder;
    this.scene = mapBuilder.scene;
    this.world = mapBuilder.world;
    this.groundMat = mapBuilder.groundMaterial;

    this.dynamicProps = [];
    this.tollBroken = false;

    // Dragon Bridge state (Fire + Water Show!)
    this.dragonLedMat = null;
    this.dragonFireLight = null;
    this.dragonFireParticles = [];
    this.dragonFireActiveTime = 0;
    this.onDragonFireCallback = null;

    // Dragon Water Spray / Spillway state (KeyG)
    this.spillwayOpen = false;
    this.spillwayParticles = [];
    this.spillwayMistMesh = null;
    this.onSpillwayChanged = null;

    // Song Han Swing Bridge state (KeyB)
    this.swingSpanGroup = null;
    this.swingSpanBody = null;
    this.songHanBaseYaw = Math.atan2(62, 458); // exact real ENE azimuth!
    this.songHanOpen = false;
    this.songHanHold = 0;
    this.songHanAngle = 0;
    this.swingWarningLights = [];

    // Garages & Supercar Marina Showroom
    this.garageRings = [];
    this.prototypeCarGroup = null;
    this.prototypeRing = null;
    this.heistCompleted = false;

    this.onTollSmash = null;
    this.onPrototypeHeist = null;

    const group = this.map.horizonGroup;
    const before = new Set(group.children);
    this._buildRiverSafetyCurbs();
    this._buildDragonBridgeRealGPS();
    this._buildSongHanBridgeRealGPS();
    this._buildTranThiLySailBridgeRealGPS();
    this._buildAdminCenterRealGPS();
    this._buildSonTraCoastalPass();
    this._buildMarinaAndTollPlaza();
    this._buildGarages();
    // Moving parts keep their own meshes; the rest becomes one mesh per material per cell
    for (const o of [this.swingSpanGroup, this.prototypeRing, this.prototypeCarGroup, this.spillwayMistMesh, ...this.garageRings]) {
      if (o) o.userData.dynamic = true;
    }
    mergeStaticMeshes(group.children.filter((c) => !before.has(c)), group);
  }

  _buildRiverSafetyCurbs() {
    // Low riverside promenade railings along Bach Dang (West) & Tran Hung Dao (East), leaving wide openings at the 3 bridges
    const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
    const bridgeGapsZ = [-1228, -8, 1192];
    const zSteps = 44;
    const zMin = -2600;
    const zMax = 2400;

    for (let i = 0; i < zSteps; i++) {
      const z0 = zMin + (i / zSteps) * (zMax - zMin);
      const z1 = zMin + ((i + 1) / zSteps) * (zMax - zMin);
      const zm = (z0 + z1) * 0.5;
      if (bridgeGapsZ.some((bz) => Math.abs(zm - bz) < 85)) continue;

      const [w0, e0] = getHanRiverEdges(z0);
      const [w1, e1] = getHanRiverEdges(z1);

      for (const [xA, xB] of [
        [w0 - 2, w1 - 2],
        [e0 + 2, e1 + 2],
      ]) {
        const dx = xB - xA;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const yaw = Math.atan2(-dz, dx);
        const cx = (xA + xB) * 0.5;
        const cz = (z0 + z1) * 0.5;

        this.map.addStaticBox(cx, 0.45, cz, len * 0.5, 0.5, 0.45, COLLISION_GROUPS.WALL, 0, yaw);
        const curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.85, 0.8), railMat);
        curb.position.set(cx, 0.42, cz);
        curb.rotation.y = yaw;
        this.map.horizonGroup.add(curb);
      }
    }
  }

  _buildDragonBridgeRealGPS() {
    // Exact OSM GPS span: West (-360, 6) -> (-290, 3.5) -> East (370, -18) -> (440, -20.5)
    const g = this.map.horizonGroup;
    const yDeck = BRIDGE_DECK_Y;
    const halfW = 13.5;
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.4 });

    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -360, 0, 6, -290, yDeck, 3.5, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -290, yDeck, 3.5, 370, yDeck, -18, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, 370, yDeck, -18, 440, 0, -20.5, halfW, railMat);

    // River concrete piers
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
    for (const t of [0.18, 0.38, 0.62, 0.82]) {
      const px = -290 + (370 - -290) * t;
      const pz = 3.5 + (-18 - 3.5) * t;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 22), pierMat);
      pier.position.set(px, 0.4, pz);
      g.add(pier);
    }

    // Iconic 666m Golden Steel Undulating Dragon Arches along real bridge azimuth!
    this.dragonLedMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.9,
      metalness: 0.55,
      roughness: 0.25,
    });

    // The body stands on the deck: every trough rests on a plinth in the median, and the last
    // rise carries the neck up into the head instead of diving back to the road
    const pts = [];
    const archWaves = 4.5;
    const lastTrough = (archWaves - 0.5) / archWaves;
    const headLift = 11.5;
    // 90 steps put a point exactly on every trough (t = k / 4.5)
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      const neck = t > lastTrough;
      const x = -275 + t * 633;
      const zBase = 3.0 + t * -20.6;
      const wave = Math.sin(t * Math.PI * archWaves);
      // Rounded at the bottom, so the tube lies on the plinth rather than touching it at a cusp
      const rise = Math.sqrt(wave * wave + 0.0144) - 0.12;
      const wy = yDeck + DRAGON_BODY_CLEARANCE + DRAGON_BODY_R + (rise / 0.887) * (neck ? headLift - DRAGON_BODY_CLEARANCE - DRAGON_BODY_R : 18.0);
      const wz = zBase + (neck ? 0 : wave * 2.8);
      pts.push(new THREE.Vector3(x, wy, wz));
    }
    // Where the dragon meets the deck, for the grounding check
    this.dragonStruts = [];
    this.dragonPlinths = [];
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
    const bridgeYaw = Math.atan2(21.5, 660);
    for (let k = 0; k <= archWaves - 0.5; k++) {
      const t = k / archWaves;
      const px = -275 + t * 633;
      const pz = 3.0 + t * -20.6;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5, DRAGON_BODY_CLEARANCE + 0.1, 2), plinthMat);
      plinth.position.set(px, yDeck + (DRAGON_BODY_CLEARANCE + 0.1) / 2, pz);
      plinth.rotation.y = bridgeYaw;
      this.dragonPlinths.push({ x: px, z: pz });
      g.add(plinth);
      this.map.addStaticBox(px, yDeck + DRAGON_BODY_CLEARANCE / 2, pz, 2.5, DRAGON_BODY_CLEARANCE / 2, 1, COLLISION_GROUPS.WALL, 0, bridgeYaw);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const bodyTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 220, DRAGON_BODY_R, 10, false), this.dragonLedMat);
    bodyTube.castShadow = true;
    g.add(bodyTube);

    // Vertical arch hangers down to median
    for (let i = 4; i < pts.length - 4; i += 4) {
      const p = pts[i];
      if (p.y - yDeck < 4) continue; // the body itself is on its plinth here
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, p.y - yDeck, 6), this.dragonLedMat);
      strut.position.set(p.x, (p.y + yDeck) * 0.5, p.z);
      this.dragonStruts.push({ x: p.x, z: p.z, top: p.y });
      g.add(strut);
    }

    // Dragon Head on East End (x = +358, z = -17.6) facing East toward Võ Văn Kiệt & Biển Mỹ Khê
    const head = new THREE.Group();
    head.position.set(358, yDeck + headLift, -17.6);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(3.6, 10.5, 6), this.dragonLedMat);
    snout.rotation.z = -Math.PI / 2;
    snout.position.x = 3.8;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.4, 4.4), this.dragonLedMat);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.8, 5.5, 5), this.dragonLedMat);
    hornL.position.set(-2.2, 3.6, -1.6);
    hornL.rotation.z = 0.5;
    const hornR = hornL.clone();
    hornR.position.z = 1.6;
    head.add(snout, crest, hornL, hornR);
    g.add(head);

    this.dragonFireLight = new THREE.PointLight(0xff5500, 0, 110, 1.4);
    // Tip of the snout: fire and water both leave from here
    this.dragonMouth = new THREE.Vector3(367.6, yDeck + 11.5, -17.6);
    this.dragonFireLight.position.set(372, yDeck + 14, -18);
    g.add(this.dragonFireLight);

    const fireGeo = new THREE.SphereGeometry(1.3, 7, 7);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff4d00 : 0xffb800,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      const m = new THREE.Mesh(fireGeo, mat);
      m.visible = false;
      m.frustumCulled = false; // the plume must not vanish as the camera turns
      this.scene.add(m);
      this.dragonFireParticles.push({ mesh: m, life: 0, maxLife: 1, vel: new THREE.Vector3() });
    }

    // Water Mist Show Particles (KeyG: Cầu Rồng Phun Nước!)
    const dropGeo = new THREE.SphereGeometry(0.6, 6, 6);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(
        dropGeo,
        new THREE.MeshBasicMaterial({ color: 0xbfe3fb, transparent: true, opacity: 0, depthWrite: false, fog: false })
      );
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.spillwayParticles.push({ mesh: m, life: 0, maxLife: 1, vel: new THREE.Vector3() });
    }

    // The jet itself: a tube along the ballistic path out of the mouth, so the arc reads as one stream
    const jetPts = [];
    for (let i = 0; i <= 24; i++) jetPts.push(waterJetPoint(this.dragonMouth, (i / 24) * WATER_JET_FLIGHT_S));
    const jetCurve = new THREE.CatmullRomCurve3(jetPts);
    const jetGeo = new THREE.TubeGeometry(jetCurve, 48, 1, 10, false);
    const jp = jetGeo.attributes.position;
    const jc = new THREE.Vector3();
    for (let i = 0; i < jp.count; i++) {
      // 0.45 m at the mouth, 1.5 m where it lands
      const t = Math.floor(i / 11) / 48;
      jetCurve.getPoint(t, jc);
      const r = 0.45 + t * 1.05;
      jp.setXYZ(i, jc.x + (jp.getX(i) - jc.x) * r, jc.y + (jp.getY(i) - jc.y) * r, jc.z + (jp.getZ(i) - jc.z) * r);
    }
    this.waterJet = new THREE.Mesh(
      jetGeo,
      new THREE.MeshBasicMaterial({ color: 0xd6efff, transparent: true, opacity: 0.78, depthWrite: false, fog: false })
    );
    this.waterJet.visible = false;
    this.waterJet.frustumCulled = false;
    this.scene.add(this.waterJet);

    this.spillwayMistMesh = new THREE.Mesh(
      new THREE.BoxGeometry(110, 8, 34),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, depthWrite: false })
    );
    this.spillwayMistMesh.position.set(400, yDeck + 3.8, -19);
    this.spillwayMistMesh.visible = false;
    g.add(this.spillwayMistMesh);

    // Dragon tail on the west end: a tapering curl ending in a fin fan
    const tailPts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      tailPts.push(new THREE.Vector3(-275 - t * 17, yDeck + DRAGON_BODY_CLEARANCE + DRAGON_BODY_R + Math.sin(t * Math.PI * 0.85) * 8.5, 3.0 + Math.sin(t * Math.PI) * 1.6));
    }
    const tailCurve = new THREE.CatmullRomCurve3(tailPts);
    const tailGeo = new THREE.TubeGeometry(tailCurve, 24, 1.85, 10, false);
    const tp = tailGeo.attributes.position;
    const centre = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) {
      const t = Math.floor(i / 11) / 24;
      tailCurve.getPoint(t, centre);
      const k = 1 - t * 0.72;
      tp.setXYZ(i, centre.x + (tp.getX(i) - centre.x) * k, centre.y + (tp.getY(i) - centre.y) * k, centre.z + (tp.getZ(i) - centre.z) * k);
    }
    tailGeo.computeVertexNormals();
    const tail = new THREE.Mesh(tailGeo, this.dragonLedMat);
    tail.castShadow = true;
    g.add(tail);
    const tailEnd = tailPts[tailPts.length - 1];
    for (const [pitch, len] of [[0.25, 7.5], [0.75, 6.2], [-0.3, 6.2], [1.25, 4.6], [-0.85, 4.6]]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.9, len, 4), this.dragonLedMat);
      fin.scale.z = 0.3;
      fin.position.set(tailEnd.x - Math.cos(pitch) * len * 0.5, tailEnd.y + Math.sin(pitch) * len * 0.5, tailEnd.z);
      fin.rotation.z = Math.PI / 2 + pitch;
      g.add(fin);
    }

    // Street lamps on both parapets, every 33 m of the level span
    const lampCount = 21;
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 8.5, 6);
    poleGeo.translate(0, 4.25, 0);
    const headGeo = new THREE.BoxGeometry(0.5, 0.18, 1.9);
    const poles = new THREE.InstancedMesh(poleGeo, railMat, lampCount * 2);
    this.bridgeLampMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffd9a0, emissiveIntensity: 0.4 });
    const lampHeads = new THREE.InstancedMesh(headGeo, this.bridgeLampMat, lampCount * 2);
    const lampYaw = Math.atan2(21.5, 660);
    const dummy = new THREE.Object3D();
    dummy.rotation.y = lampYaw;
    for (let i = 0; i < lampCount; i++) {
      const t = i / (lampCount - 1);
      const cx = -290 + 660 * t;
      const cz = 3.5 - 21.5 * t;
      for (const side of [-1, 1]) {
        const n = i * 2 + (side > 0 ? 1 : 0);
        const off = side * (halfW - 0.45);
        dummy.position.set(cx + Math.sin(lampYaw) * off, yDeck, cz + Math.cos(lampYaw) * off);
        dummy.updateMatrix();
        poles.setMatrixAt(n, dummy.matrix);
        dummy.position.set(cx + Math.sin(lampYaw) * (off - side * 0.8), yDeck + 8.5, cz + Math.cos(lampYaw) * (off - side * 0.8));
        dummy.updateMatrix();
        lampHeads.setMatrixAt(n, dummy.matrix);
      }
    }
    g.add(poles, lampHeads);
  }

  _buildSongHanBridgeRealGPS() {
    // Exact OSM GPS span: (-325,0,-1188) -> (-260,4.4,-1197) -> (198,4.4,-1259) -> (262,0,-1267)
    const g = this.map.horizonGroup;
    const yDeck = BRIDGE_DECK_Y;
    const halfW = 10.5;
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });

    // West ramp & fixed West span up to (-70, -1222.7)
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -325, 0, -1188, -260, yDeck, -1197, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -260, yDeck, -1197, -70, yDeck, -1222.7, halfW, railMat);

    // Fixed East span from (+8, -1233.3) to (+198, -1259) & East ramp
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, 8, yDeck, -1233.3, 198, yDeck, -1259, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, 198, yDeck, -1259, 262, 0, -1267, halfW, railMat);

    // Central Cable-Stayed Swing Span centered at (-31, yDeck, -1228), length 79m!
    const pivotX = -31;
    const pivotZ = -1228;
    this.swingSpanGroup = new THREE.Group();
    this.swingSpanGroup.position.set(pivotX, yDeck - 0.625, pivotZ);
    this.swingSpanGroup.rotation.y = this.songHanBaseYaw;

    const swingDeck = new THREE.Mesh(new THREE.BoxGeometry(79, 1.25, halfW * 2), this.map.roadMat);
    this.swingSpanGroup.add(swingDeck);

    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    for (const pz of [-halfW + 0.8, halfW - 0.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 30, 1.6), pylonMat);
      leg.position.set(0, 14.5, pz);
      this.swingSpanGroup.add(leg);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, halfW * 2), pylonMat);
    cross.position.set(0, 27.5, 0);
    this.swingSpanGroup.add(cross);

    const cableMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const dir of [-1, 1]) {
      for (let k = 1; k <= 5; k++) {
        for (const pz of [-halfW + 0.8, halfW - 0.8]) {
          const geo = new THREE.TubeGeometry(
            new THREE.LineCurve3(new THREE.Vector3(0, 26.5, pz), new THREE.Vector3(dir * k * 7.2, 0.8, pz)),
            4,
            0.12,
            4,
            false
          );
          this.swingSpanGroup.add(new THREE.Mesh(geo, cableMat));
        }
      }
    }
    g.add(this.swingSpanGroup);
    this.swingSpanBody = this.map.addStaticBox(
      pivotX,
      yDeck - 0.625,
      pivotZ,
      39.5,
      0.625,
      halfW,
      COLLISION_GROUPS.GROUND,
      0,
      this.songHanBaseYaw
    );

  }

  _buildTranThiLySailBridgeRealGPS() {
    // Exact OSM GPS span: (-160,0,1254) -> (-92,4.6,1244) -> (595,4.6,1147) -> (665,0,1137)
    const g = this.map.horizonGroup;
    const yDeck = 4.6;
    const halfW = 13.0;
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });

    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -160, 0, 1254, -92, yDeck, 1244, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, -92, yDeck, 1244, 595, yDeck, 1147, halfW, railMat);
    addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, 595, yDeck, 1147, 665, 0, 1137, halfW, railMat);

    // Single 118 m pylon on the median, leaning 12° west (away from the main span), held by 12 stay
    // cables in the centre plane: 9 fanning over the main span, 3 back stays
    const sailGroup = new THREE.Group();
    sailGroup.position.set(245, yDeck, 1196);
    sailGroup.rotation.y = Math.atan2(97, 687);

    const TILT = 0.21;
    const PYLON_H = 118;
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.45 });
    const pylonGeo = new THREE.CylinderGeometry(0.75, 1.1, PYLON_H, 10);
    pylonGeo.scale(2.4, 1, 1); // slender across the deck, deep along it
    pylonGeo.translate(0, PYLON_H / 2, 0);
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.rotation.z = TILT;
    sailGroup.add(pylon);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6, 0.9, 2), railMat);
    plinth.position.y = 0.45;
    sailGroup.add(plinth);
    this.map.addStaticBox(245, yDeck + 1.5, 1196, 3, 1.5, 1, COLLISION_GROUPS.WALL, 0, sailGroup.rotation.y);

    const at = (h) => new THREE.Vector3(-Math.sin(TILT) * h, Math.cos(TILT) * h, 0);
    const stays = [];
    const stay = (h, deckX) => {
      const geo = new THREE.TubeGeometry(new THREE.LineCurve3(at(h), new THREE.Vector3(deckX, 0.3, 0)), 1, 0.24, 5, false);
      stays.push(geo);
    };
    for (let i = 0; i < 9; i++) stay(52 + i * 7.6, 34 + i * 20);
    for (let i = 0; i < 3; i++) stay(74 + i * 19, -(48 + i * 22));
    this.tranThiLyStays = stays.length;
    sailGroup.add(new THREE.Mesh(mergeGeometries(stays), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5 })));
    g.add(sailGroup);

  }

  _buildAdminCenterRealGPS() {
    // Exact GPS of Trung tâm Hành chính Đà Nẵng: (-336, 0, -1836), height 166.8m!
    const g = this.map.horizonGroup;
    const admin = new THREE.Group();
    admin.position.set(-336, 0, -1836);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.85,
      clearcoat: 1.0,
    });
    const d1 = new THREE.Mesh(new THREE.CylinderGeometry(24, 21, 38, 24), glassMat);
    d1.position.y = 19;
    const d2 = new THREE.Mesh(new THREE.CylinderGeometry(22, 24, 68, 24), glassMat);
    d2.position.y = 72;
    const d3 = new THREE.Mesh(new THREE.CylinderGeometry(11, 22, 56, 24), glassMat);
    d3.position.y = 134;
    admin.add(d1, d2, d3);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    for (let y = 20; y <= 155; y += 18) {
      const r = y < 105 ? 24.2 : 22 - ((y - 105) / 56) * 10.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35, 6, 24), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      admin.add(ring);
    }
    g.add(admin);
    this.map.addStaticBox(-336, 40, -1836, 22, 40, 22, COLLISION_GROUPS.WALL);
  }

  _buildSonTraCoastalPass() {
    const g = this.map.horizonGroup;
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.65 });
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x1e3a28, roughness: 0.94 });

    for (let i = 0; i < DEOLE_WAYPOINTS.length - 1; i++) {
      const a = DEOLE_WAYPOINTS[i];
      const b = DEOLE_WAYPOINTS[i + 1];
      addSmoothRampBox(this.world, g, this.groundMat, this.map.roadMat, a.x, a.y, a.z, b.x, b.y, b.z, 9.5, railMat);

      const my = (a.y + b.y) * 0.5;
      if (my > 1.5) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(22, my, 18), cliffMat);
        pillar.position.set((a.x + b.x) * 0.5, my * 0.5 - 0.8, (a.z + b.z) * 0.5);
        g.add(pillar);
      }
    }
    for (let i = 1; i < DEOLE_WAYPOINTS.length - 1; i++) {
      const p = DEOLE_WAYPOINTS[i];
      this.map.addStaticBox(p.x, p.y - 0.625, p.z, 11.5, 0.625, 11.5, COLLISION_GROUPS.GROUND);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(23, 1.25, 23), this.map.roadMat);
      pad.position.set(p.x, p.y - 0.625, p.z);
      g.add(pad);
    }
  }

  _buildMarinaAndTollPlaza() {
    const g = this.map.horizonGroup;

    // Cá Chép Hóa Rồng Marina Supercar Turntable (East Bank Tran Hung Dao)
    this.prototypeRing = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.8, 28),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide })
    );
    this.prototypeRing.rotation.x = -Math.PI / 2;
    this.prototypeRing.position.set(PROTOTYPE_HEIST_POS.x, 0.1, PROTOTYPE_HEIST_POS.z);
    g.add(this.prototypeRing);

    this.prototypeCarGroup = new THREE.Group();
    this.prototypeCarGroup.position.set(PROTOTYPE_HEIST_POS.x, 0.12, PROTOTYPE_HEIST_POS.z);
    loadFerrariModel()
      .then((gltf) => {
        const showcaseCar = gltf.scene.children[0].clone(true);
        const goldPaint = new THREE.MeshPhysicalMaterial({
          color: 0xfacc15,
          metalness: 0.9,
          roughness: 0.14,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
        });
        const body = showcaseCar.getObjectByName('body');
        if (body) body.material = goldPaint;
        this.prototypeCarGroup.add(showcaseCar);
      })
      .catch(() => {});
    g.add(this.prototypeCarGroup);

    // Breakable Airport Check Gate Arms on Nguyễn Văn Linh
    const armGeo = new THREE.BoxGeometry(0.28, 0.28, 7.5);
    const armMat = new THREE.MeshStandardMaterial({ color: 0xef4444 });
    for (const dz of [-4.5, 4.5]) {
      const body = new CANNON.Body({
        mass: 10,
        material: this.groundMat,
        collisionFilterGroup: COLLISION_GROUPS.PROP,
        collisionFilterMask: COLLISION_GROUPS.GROUND | COLLISION_GROUPS.VEHICLE,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.16, 0.16, 3.7)));
      body.position.set(TOLL_BOOTH_POS.x, 1.25, TOLL_BOOTH_POS.z + dz);
      body.sleep();
      this.world.addBody(body);

      const mesh = new THREE.Mesh(armGeo, armMat);
      this.scene.add(mesh);
      this.dynamicProps.push({ body, mesh });
      // The arm rests on a post at its outer end
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.1, 0.3), armMat);
      post.position.set(TOLL_BOOTH_POS.x, 0.55, TOLL_BOOTH_POS.z + dz + Math.sign(dz) * 3.6);
      g.add(post);

      body.addEventListener('collide', (e) => {
        if (!this.tollBroken && e.body && e.body.mass > 800) {
          this.tollBroken = true;
          if (this.onTollSmash) this.onTollSmash();
        }
      });
    }
  }

  _buildGarages() {
    for (const gp of [GARAGE_POS, GARAGE_NORTH_POS]) {
      const archMat = new THREE.MeshStandardMaterial({ color: 0x064e3b, emissive: 0x10b981, emissiveIntensity: 0.65 });
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6, 1.2), archMat);
      l.position.set(gp.x - 6, 3, gp.z);
      const r = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6, 1.2), archMat);
      r.position.set(gp.x + 6, 3, gp.z);
      const top = new THREE.Mesh(new THREE.BoxGeometry(14, 1.6, 1.4), archMat);
      top.position.set(gp.x, 6.4, gp.z);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(13, 3.0),
        new THREE.MeshBasicMaterial({ map: createNeonSignTexture('GARA ĐỘ XE • XÓA SAO', '#042f2e', '#34d399'), side: THREE.DoubleSide })
      );
      sign.position.set(gp.x, 8.4, gp.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.2, 5.2, 24),
        new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(gp.x, 0.1, gp.z);
      this.map.horizonGroup.add(l, r, top, sign, ring);
      this.garageRings.push(ring);
    }
  }

  /** Key B: the swing span turns 90° and stays there until asked to close again. */
  triggerSongHanBridge(forceState = null) {
    this.songHanOpen = forceState !== null ? forceState : !this.songHanOpen;
    this.songHanHold = 0;
    return this.songHanOpen;
  }

  /** Reset: fire and water off at once, the next automatic show starts from a full timer. */
  stopDragonShows() {
    this.dragonFireActiveTime = 0;
    this.dragonFireLight.intensity = 0;
    for (const p of [...this.dragonFireParticles, ...this.spillwayParticles]) {
      p.life = 0;
      p.mesh.visible = false;
    }
    if (this.spillwayOpen) this.triggerSpillway(false);
  }

  triggerDragonFire() {
    this.dragonFireActiveTime = 3.0;
    if (this.onDragonFireCallback) this.onDragonFireCallback();
  }

  triggerSpillway(forceState = null) {
    this.spillwayOpen = forceState !== null ? forceState : !this.spillwayOpen;
    if (this.onSpillwayChanged) this.onSpillwayChanged(this.spillwayOpen);
    return this.spillwayOpen;
  }

  /** True while the span is open or turning either way: nothing may drive onto it. */
  isSongHanOpen() {
    return this.songHanOpen || this.songHanAngle > 0.002;
  }

  isSpillwayOpen() {
    return this.spillwayOpen;
  }

  getDamDistance(pos) {
    return Math.hypot(pos.x - 358, pos.z + 18);
  }

  update(dt, elapsed, playerPos) {
    if (this.dragonLedMat) {
      const hue = 0.09 + 0.05 * Math.sin(elapsed * 0.65);
      const night = this.map.atmosphere === 'night';
      // Gold by day and by night: after dark the whole body glows instead of cycling colours
      this.dragonLedMat.emissive.setHSL(night ? 0.115 + 0.012 * Math.sin(elapsed * 0.65) : ((hue % 1) + 1) % 1, 0.95, 0.54);
      this.dragonLedMat.emissiveIntensity = night ? 2.6 + 0.3 * Math.sin(elapsed * 1.3) : 0.45;
      if (this.bridgeLampMat) this.bridgeLampMat.emissiveIntensity = this.map.atmosphere === 'night' ? 2.4 : 0.15;
    }

    // Dragon fire: only when asked for (key F), never on its own
    if (this.dragonFireActiveTime > 0) {
      this.dragonFireActiveTime -= dt;
      this.dragonFireLight.intensity = 65 + Math.sin(elapsed * 42) * 26;
      let lit = 0;
      for (const p of this.dragonFireParticles) {
        if (p.life <= 0) {
          p.mesh.visible = true;
          p.life = 1.5 + Math.random() * 0.5;
          p.maxLife = p.life;
          p.mesh.position.copy(this.dragonMouth);
          p.mesh.position.z += (Math.random() - 0.5) * 1.6;
          // Out of the mouth and up: the plume clears the arches, so it shows from the west ramp
          p.vel.set(18 + Math.random() * 10, 17 + Math.random() * 9, (Math.random() - 0.5) * 5);
          if (++lit >= 2) break;
        }
      }
    } else {
      this.dragonFireLight.intensity = Math.max(0, this.dragonFireLight.intensity - dt * 120);
    }

    for (const p of this.dragonFireParticles) {
      if (p.life > 0) {
        p.life -= dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const norm = Math.max(0, p.life / p.maxLife);
        p.mesh.scale.setScalar(1 + (1 - norm) * 8.5);
        p.mesh.material.opacity = Math.min(1, norm * 1.6) * 0.9;
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    // Dragon water jet: off until key G turns it on
    if (this.spillwayOpen) {
      // Drops leave at a steady rate that keeps the whole pool spread along the jet, whatever the frame time
      const rate = this.spillwayParticles.length / WATER_JET_FLIGHT_S;
      this.waterEmit = Math.min((this.waterEmit ?? 0) + dt * rate, this.spillwayParticles.length);
      for (const sp of this.spillwayParticles) {
        if (this.waterEmit < 1) break;
        if (sp.life > 0) continue;
        this.waterEmit -= 1;
        sp.mesh.visible = true;
        sp.maxLife = WATER_JET_FLIGHT_S;
        // A drop owed from earlier in this frame starts that far along the curve
        sp.life = WATER_JET_FLIGHT_S - this.waterEmit / rate;
        // Drops ride the same parabola as the jet; `vel` is how fast each one drifts off its axis
        sp.vel.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5);
      }
      this.waterJet.visible = true;
      this.spillwayMistMesh.visible = true;
      this.spillwayMistMesh.material.opacity = Math.min(0.1, this.spillwayMistMesh.material.opacity + dt * 0.15);
    } else if (this.spillwayMistMesh.visible || this.waterJet.visible) {
      this.waterJet.visible = false;
      this.spillwayMistMesh.material.opacity = Math.max(0, this.spillwayMistMesh.material.opacity - dt * 0.15);
      if (this.spillwayMistMesh.material.opacity <= 0.01) this.spillwayMistMesh.visible = false;
    }

    for (const sp of this.spillwayParticles) {
      if (sp.life > 0) {
        sp.life -= dt;
        const age = sp.maxLife - sp.life;
        sp.mesh.position.copy(waterJetPoint(this.dragonMouth, age)).addScaledVector(sp.vel, age);
        const norm = Math.max(0, sp.life / sp.maxLife);
        sp.mesh.scale.setScalar(1.0 + (1 - norm) * 2.2);
        sp.mesh.material.opacity = 0.35 + norm * 0.5;
        if (sp.life <= 0) sp.mesh.visible = false;
      }
    }

    // Song Han Swing Bridge
    // Constant rate: 90° in SONG_HAN_SWING_S. Opening waits (at most 8 s) for traffic to leave the span.
    const targetAngle = this.songHanOpen ? Math.PI / 2 : 0;
    if (this.songHanOpen && this.songHanAngle === 0 && this.songHanHold < 8 && this.isSwingSpanOccupied?.()) {
      this.songHanHold += dt;
    } else {
      const stepAngle = (Math.PI / 2 / SONG_HAN_SWING_S) * dt;
      this.songHanAngle += Math.max(-stepAngle, Math.min(stepAngle, targetAngle - this.songHanAngle));
    }

    if (this.swingSpanGroup && this.swingSpanBody) {
      const totalYaw = this.songHanBaseYaw + this.songHanAngle;
      this.swingSpanGroup.rotation.y = totalYaw;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, totalYaw, 0));
      this.swingSpanBody.quaternion.set(q.x, q.y, q.z, q.w);
    }

    for (const ring of this.garageRings) {
      ring.rotation.z = elapsed * 1.4;
    }
    if (!this.heistCompleted && this.prototypeCarGroup) {
      this.prototypeCarGroup.rotation.y = elapsed * 0.9;
      this.prototypeRing.rotation.z = -elapsed * 1.8;
      const heistDist = playerPos ? Math.hypot(playerPos.x - PROTOTYPE_HEIST_POS.x, playerPos.z - PROTOTYPE_HEIST_POS.z) : 0;
      // The showcase car is 700k triangles: not worth drawing from across the city
      this.prototypeCarGroup.visible = heistDist < 220;
      if (playerPos && heistDist < 7.5) {
        this.heistCompleted = true;
        this.prototypeCarGroup.visible = false;
        if (this.onPrototypeHeist) this.onPrototypeHeist();
      }
    }

    for (const prop of this.dynamicProps) {
      prop.mesh.position.copy(prop.body.position);
      prop.mesh.quaternion.copy(prop.body.quaternion);
    }
  }
}
