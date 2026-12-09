import * as geo from './world/geo.js';
import './assetBase.js';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HdriEnvironment, PostFx, realismUniforms } from './render/realism.js';
import { MergedMapBuilder, REGIONS } from './world/mergedMapBuilder.js';
import { LandmarksAndDams } from './world/landmarksAndDams.js';
import { VietnamStreetscape } from './world/vietnamStreetscape.js';
import { MultiSurfaceCar } from './vehicle/multiSurfaceCar.js';
import { GridBroadphase } from './physics/gridBroadphase.js';
import { TrafficAndPoliceSystem } from './ai/trafficAndPolice.js';
import { WebAudioSynth } from './audio/webAudioSynth.js';
import { GpsMapAndTouchHUD } from './ui/gpsMapAndTouchHUD.js';
import { QaOverlay } from './qa/qaOverlay.js';
import { ditherFade } from './render/ditherFade.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 1.15;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.35, 2200);
const hdriEnv = new HdriEnvironment(renderer, scene);
const postFx = new PostFx(renderer, scene, camera);

const world = new CANNON.World({
  gravity: new CANNON.Vec3(0, -18, 0),
});
world.broadphase = new GridBroadphase(world);
world.defaultContactMaterial.friction = 0.25;
world.defaultContactMaterial.restitution = 0.15;

const groundMaterial = new CANNON.Material('ground');
const vehicleMaterial = new CANNON.Material('vehicle');
world.addContactMaterial(
  new CANNON.ContactMaterial(groundMaterial, vehicleMaterial, {
    friction: 0.2,
    restitution: 0.12,
  })
);

// Subsystems
const audio = new WebAudioSynth();
const mapBuilder = new MergedMapBuilder(scene, world, groundMaterial);
const landmarks = new LandmarksAndDams(mapBuilder);
const streetscape = new VietnamStreetscape(mapBuilder);
const trafficSystem = new TrafficAndPoliceSystem(mapBuilder, audio);
const playerCar = new MultiSurfaceCar(scene, world, vehicleMaterial, (impactSpeed, hitBody) => {
  audio.playImpact(Math.min(1, impactSpeed / 22));
  if (!playerCar.immune) trafficSystem.onPlayerCollision(impactSpeed, hitBody);
});

// 3D Sky Beacon for active GPS Destination
const gpsBeacon = new THREE.Mesh(
  new THREE.CylinderGeometry(4.0, 4.0, 220, 16, 1, true),
  new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
);
gpsBeacon.visible = false;
scene.add(gpsBeacon);

let activeGpsRegion = null;
let activeGpsPath = [];

// Ambient night drizzle around camera
const rainCount = 280;
const rainPositions = new Float32Array(rainCount * 3);
for (let i = 0; i < rainCount; i++) {
  rainPositions[i * 3] = (Math.random() - 0.5) * 70;
  rainPositions[i * 3 + 1] = Math.random() * 26;
  rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 70;
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rainPoints = new THREE.Points(
  rainGeo,
  new THREE.PointsMaterial({ color: 0x93c5fd, size: 0.22, transparent: true, opacity: 0.4 })
);
rainPoints.visible = false;
scene.add(rainPoints);

const hud = new GpsMapAndTouchHUD({
  onFirstInteraction: () => audio.unlock(),
  onSelectCarBrand: (brandId) => {
    const spec = playerCar.selectCarBrand(brandId);
    trafficSystem.resetPursuit();
    hud.showBanner(`ĐÃ CHỌN XE: ${spec.name} (${spec.plate})`, '#facc15');
  },
  onQualityChange: (profile) => applyQualityProfile(profile),
  onAtmosphereChange: (mode) => {
    mapBuilder.setAtmosphere(mode);
    applyRealisticAtmosphere(mode);
    rainPoints.visible = mode === 'night' && currentQuality === 'high';
  },
  onCyclePaint: () => {
    const paintName = playerCar.cyclePaintColor();
    hud.showBanner(`MÀU SƠN XE: ${paintName}`, '#facc15');
  },
  onToggleMute: () => {
    audio.unlock();
    return audio.toggleMute();
  },
  onCycleCamera: () => {
    const mode = playerCar.cycleCamera();
    hud.showBanner(['Góc nhìn Đuôi xe', 'Góc nhìn Rộng', 'Góc nhìn Nắp capo'][mode], '#38bdf8');
  },
  onToggleBridge: () => {
    const open = landmarks.triggerSongHanBridge();
    hud.showBanner(
      open ? 'CẦU SÔNG HÀN QUAY 90° MỞ NHỊP GIỮA – XE DỪNG CHỜ' : 'CẦU SÔNG HÀN ĐANG QUAY ĐÓNG NHỊP',
      '#f59e0b'
    );
  },
  onTriggerFire: () => {
    landmarks.triggerDragonFire();
    hud.showBanner('CẦU RỒNG PHUN LỬA!', '#fb923c');
  },
  onToggleSpillway: () => {
    const open = landmarks.triggerSpillway();
    hud.showBanner(
      open ? 'CẦU RỒNG ĐANG PHUN NƯỚC — MẶT CẦU ƯỚT TRƠN!' : 'ĐÃ TẮT PHUN NƯỚC CẦU RỒNG',
      '#2dd4bf'
    );
  },
  onResetCar: () => resetPlayerCar(),
  onSelectGpsRegion: (regionId) => {
    const region = REGIONS.find((r) => r.id === regionId);
    if (!region) return;
    activeGpsRegion = region;
    activeGpsPath = mapBuilder.computeGpsPath(playerCar.chassisBody.position, regionId);
    gpsBeacon.visible = true;
    gpsBeacon.position.set(region.spawn.x, 110, region.spawn.z);
    hud.showBanner(`GPS ĐÃ ĐẶT: ${region.name}`, '#22d3ee');
  },
  onFastTravelRegion: (regionId) => {
    const region = REGIONS.find((r) => r.id === regionId);
    if (!region) return;
    teleportPlayer(region.spawn.x, region.spawn.z, null, region);
    activeGpsRegion = null;
    activeGpsPath = [];
    gpsBeacon.visible = false;
    hud.showBanner(`ĐÃ DỊCH CHUYỂN TỚI: ${region.name}`, '#34d399');
  },
  onMapTeleport: (x, z, name) => {
    const spot = teleportPlayer(x, z);
    // The old route started where the car was
    activeGpsRegion = null;
    activeGpsPath = [];
    gpsBeacon.visible = false;
    hud.showBanner(`ĐÃ DỊCH CHUYỂN TỚI: ${name ?? spot.road ?? 'làn đường gần nhất'}`, '#34d399');
  },
  onClearGps: () => {
    activeGpsRegion = null;
    activeGpsPath = [];
    gpsBeacon.visible = false;
  },
});

/** The one reset path, for key R and the Reset button: car back on the road, wanted level 0, dragon fire/water off, 3 s of police hold. */
function resetPlayerCar() {
  const kind = playerCar.respawnNearestRoad();
  trafficSystem.clearAround(playerCar.chassisBody.position.x, playerCar.chassisBody.position.z, LANDING_CLEAR_RADIUS);
  trafficSystem.startResetGuard();
  landmarks.stopDragonShows();
  hud.showBanner(kind === 'anchor' ? 'ĐÃ ĐƯA XE VỀ ĐIỂM NEO AN TOÀN' : 'ĐÃ ĐƯA XE TRỞ LẠI ĐƯỜNG GẦN NHẤT', '#38bdf8');
}

function applyRealisticAtmosphere(mode) {
  playerCar.setHeadlights(mode !== 'day');
  hdriEnv.setAtmosphere(mode);
  postFx.setAtmosphere(mode);
  streetscape.hasHdriSky = hdriEnv.ready;
}
hdriEnv.onApplied = () => {
  streetscape.hasHdriSky = true;
};

let currentQuality = hud.qualityProfile;
function applyQualityProfile(profile) {
  currentQuality = profile;
  const high = profile === 'high';
  renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 2) : 1);
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.needsUpdate = true;
  mapBuilder.setQualityProfile(profile);
  trafficSystem.setQualityProfile(profile);
  mapBuilder.updateChunks(playerCar.chassisBody.position);
  rainPoints.visible = high && mapBuilder.atmosphere === 'night';
  postFx.enabled = high;
  postFx.setSize(window.innerWidth, window.innerHeight);
}
applyQualityProfile(currentQuality);
applyRealisticAtmosphere(mapBuilder.atmosphere || 'day');

landmarks.isSwingSpanOccupied = () => trafficSystem.isSwingSpanOccupied();
landmarks.onDragonFireCallback = () => audio.playDragonFire();
landmarks.onTollSmash = () => trafficSystem.triggerTollSmashWanted();
landmarks.onPrototypeHeist = () => {
  playerCar.upgradeToPrototype();
  hud.setSelectedCarBrand('ferrari');
  trafficSystem.triggerPrototypeHeistWanted();
};
landmarks.onSpillwayChanged = (open) => {
  if (open && landmarks.getDamDistance(playerCar.chassisBody.position) < 350) {
    hud.showBanner('CẦU RỒNG ĐANG PHUN NƯỚC MÙ SƯƠNG!', '#2dd4bf');
  }
};

trafficSystem.signalFor = (x, z, dx, dz, t) => streetscape.signalFor(x, z, dx, dz, t);
trafficSystem.onWantedChanged = (stars, evading) => hud.setWanted(stars, evading);
trafficSystem.onEventBanner = (msg, col) => hud.showBanner(msg, col);

playerCar.onStuntJump = (_jumpType, dist) => {
  trafficSystem.cash += 500;
  audio.playStuntChime();
  hud.showBanner(`CẦU SÔNG HÀN STUNT JUMP ${dist}m! +$500`, '#38bdf8');
};
playerCar.onTougeScore = (reward, combo) => {
  trafficSystem.cash += reward;
  audio.playStuntChime();
  hud.showBanner(`TOUGE DRIFT SƠN TRÀ x${combo}! +$${reward}`, '#c084fc');
};
playerCar.findRescuePoint = (pos) => trafficSystem.nearestRescuePoint(pos);
playerCar.onWaterRescue = (kind) => {
  hud.showBanner(kind === 'anchor' ? 'CỨU HỘ LẦN 2 TRONG 5 GIÂY — ĐƯA XE VỀ ĐIỂM NEO AN TOÀN' : 'RƠI XUỐNG SÔNG HÀN / BIỂN — ĐÃ CỨU HỘ LÊN ĐƯỜNG GẦN NHẤT!', '#f97316');
};

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  applyQualityProfile(currentQuality);
});

let driftRewardAccum = 0;
let chunkTimer = 0;
let lastRegionId = 'caurong';
let lastTime = performance.now();
let elapsed = 0;
const tmpFwd = new CANNON.Vec3();

let lastStepMs = 0;
let lastCpuMs = 0;
// Fixed physics timestep 1/60 s; at most 2 substeps per slice and 8 slices (0.267 s) per frame
const SIM_SLICE = 1 / 30;
const MAX_FRAME_CATCHUP = 8 * SIM_SLICE;
console.info(
  `[sim] 1 unit = 1 m | physics dt = 1/60 s | maxSubSteps = 2 per ${(SIM_SLICE * 1000).toFixed(1)} ms slice | catch-up <= ${MAX_FRAME_CATCHUP.toFixed(3)} s per frame`
);
let lastHudState = null;

/** One game tick without rendering: input, AI, physics. */
function simulate(rawDt, input) {
  // world.step runs at most two 1/60 s substeps, so game time may not run ahead of that
  const dt = Math.min(rawDt, 2 / 60) * playerCar.slowMoScale;
  elapsed += dt;
  realismUniforms.uRealTime.value = elapsed;

  const pPos = playerCar.chassisBody.position;
  const spillwayOpen = landmarks.isSpillwayOpen();
  const isSongHanOpen = landmarks.isSongHanOpen();
  const surface = mapBuilder.getSurfaceType(pPos.x, pPos.z, spillwayOpen);
  const region = mapBuilder.getRegionAt(pPos.x, pPos.z);

  if (region.id !== lastRegionId) {
    lastRegionId = region.id;
    hud.showBanner(`ĐANG VÀO: ${region.name}`, region.color);
  }

  chunkTimer += rawDt;
  if (chunkTimer >= 0.25) {
    chunkTimer = 0;
    mapBuilder.updateChunks(pPos);
    if (activeGpsRegion) {
      const distGoal = Math.hypot(pPos.x - activeGpsRegion.spawn.x, pPos.z - activeGpsRegion.spawn.z);
      if (distGoal < 42) {
        hud.showBanner(`ĐÃ TỚI ĐÍCH GPS: ${activeGpsRegion.name}!`, '#4ade80');
        activeGpsRegion = null;
        activeGpsPath = [];
        gpsBeacon.visible = false;
      }
    }
  }

  playerCar.update(dt, elapsed, input, surface, isSongHanOpen, region.id === 'sontra');
  mapBuilder.update(dt, elapsed, pPos);
  landmarks.update(dt, elapsed, pPos);
  streetscape.update(rawDt, elapsed, mapBuilder.atmosphere, pPos);
  trafficSystem.update(dt, elapsed, playerCar, landmarks.songHanAngle > 0.002 ? 2 : landmarks.songHanOpen ? 1 : 0);
  const stepStart = performance.now();
  world.step(1 / 60, Math.min(dt, 0.05), 2);
  streetscape.signField?.update(dt, playerCar.chassisBody);
  lastStepMs = performance.now() - stepStart;

  if (region.id !== 'sontra') {
    if (playerCar.driftIntensity > 0.45) {
      driftRewardAccum += dt * playerCar.speedKmh * 0.25;
    } else if (driftRewardAccum > 40) {
      const bonus = Math.round(driftRewardAccum / 10) * 10;
      trafficSystem.cash += bonus;
      hud.showBanner(`DRIFT ĐỈNH! +$${bonus}`, '#facc15');
      driftRewardAccum = 0;
    } else {
      driftRewardAccum = Math.max(0, driftRewardAccum - dt * 20);
    }
  }

  if (rainPoints.visible) {
    rainPoints.position.set(pPos.x, 0, pPos.z);
    const posArr = rainGeo.attributes.position.array;
    for (let i = 0; i < rainCount; i++) {
      posArr[i * 3 + 1] -= dt * 28;
      if (posArr[i * 3 + 1] < 0) posArr[i * 3 + 1] = 26;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  audio.update({
    speedKmh: playerCar.speedKmh,
    throttle: input.throttle,
    driftIntensity: playerCar.driftIntensity,
    nitroActive: playerCar.nitroActive,
    nearestPoliceDist: trafficSystem.nearestPoliceDist,
    wantedStars: trafficSystem.wantedStars,
    surfaceType: surface,
    damDist: landmarks.getDamDistance(pPos),
    spillwayOpen,
  });

  tmpFwd.set(1, 0, 0);
  playerCar.chassisBody.quaternion.vmult(tmpFwd, tmpFwd);
  const heading = Math.atan2(tmpFwd.z, tmpFwd.x);
  const reverse = tmpFwd.dot(playerCar.chassisBody.velocity) < -1.5;

  lastHudState = {
    speedKmh: playerCar.groundSpeedKmh,
    reverse,
    nitro: playerCar.nitro,
    health: playerCar.health,
    cash: trafficSystem.cash,
    regionName: region.name,
    surfaceType: surface,
    isSongHanOpen,
    isSpillwayOpen: spillwayOpen,
    tougeScore: playerCar.tougeScore,
    tougeCombo: playerCar.tougeCombo,
    wantedStars: trafficSystem.wantedStars,
    playerPos: pPos,
    playerHeading: heading,
    policePositions: trafficSystem.getPolicePositions(),
    gpsPath: activeGpsPath,
    heistCompleted: landmarks.heistCompleted,
    satelliteCanvas: mapBuilder.satelliteCanvas,
    gisRoads: mapBuilder.gisData ? mapBuilder.gisData.roads : null,
  };
}

// No AI vehicle within this many metres of where the car lands
const LANDING_CLEAR_RADIUS = 15;

/**
 * Every teleport lands here. GPS and map clicks give no heading and are snapped onto the nearest
 * free right-hand lane, facing along it; QA spots give their own heading and are used as measured.
 */
function teleportPlayer(x, z, yaw = null, region = null) {
  const spot =
    yaw === null
      ? trafficSystem.snapToNearestRoadLane(x, z, region?.bounds ? { bounds: region.bounds, anchor: region.spawn } : {})
      : { x, y: mapBuilder.getElevationAt(x, z), z, yaw, source: 'qa' };
  playerCar.teleportTo(spot.x, spot.y + 0.9, spot.z, spot.yaw);
  trafficSystem.clearAround(spot.x, spot.z, LANDING_CLEAR_RADIUS);
  trafficSystem.resetPursuit();
  mapBuilder.updateChunks(playerCar.chassisBody.position);
  mapBuilder.update(0, elapsed, playerCar.chassisBody.position);
  return spot;
}

playerCar.cameraBlocked = (x, z) => Boolean(mapBuilder.streetColliders?.wallHit(x, z, 0.3));

const qa = new QaOverlay({
  renderer,
  world,
  playerCar,
  mapBuilder,
  trafficSystem,
  streetscape,
  onTeleport: teleportPlayer,
  onMessage: (msg) => hud.showBanner(msg, '#34d399'),
});

function animate(now) {
  requestAnimationFrame(animate);
  if (window.__game.paused) {
    lastTime = now;
    return;
  }
  renderFrame(now);
}

// CSGT cruisers stay hidden until a pursuit starts. Once their models are in, draw them once in
// front of the camera through the real pipeline (same lights, fog and render targets), so their
// shaders, buffers and textures are ready before the first chase. The frame drawn right after
// in the same tick replaces the picture, so this pass never reaches the screen.
let policeWarm = false;
function prewarmPolice() {
  if (!trafficSystem.policePool.every((p) => p.mesh.userData.modelReady)) return;
  policeWarm = true;
  const ahead = camera.getWorldDirection(new THREE.Vector3());
  const saved = trafficSystem.policePool.map((p, k) => {
    const lod = p.mesh.userData.lod;
    const state = [p.mesh.visible, lod.nearGroup.visible, lod.farMesh?.visible, p.mesh.position.clone()];
    p.mesh.visible = lod.nearGroup.visible = true;
    if (lod.farMesh) lod.farMesh.visible = true;
    p.mesh.position.copy(camera.position).addScaledVector(ahead, 14 + k * 5);
    p.mesh.updateMatrixWorld(true);
    return state;
  });
  postFx.render(0);
  trafficSystem.policePool.forEach((p, k) => {
    const lod = p.mesh.userData.lod;
    [p.mesh.visible, lod.nearGroup.visible] = saved[k];
    if (lod.farMesh) lod.farMesh.visible = saved[k][2];
    p.mesh.position.copy(saved[k][3]);
  });
}

function renderFrame(now) {
  if (!policeWarm) prewarmPolice();
  const cpuStart = performance.now();
  const frameDt = Math.max(0.001, (now - lastTime) / 1000);
  lastTime = now;
  qa.frameStart();
  // Game time follows the clock down to 4 FPS: a slow frame is caught up in slices of at most
  // 1/30 s (two fixed 1/60 s physics substeps each) instead of being cut to 50 ms.
  const rawDt = Math.min(MAX_FRAME_CATCHUP, frameDt);
  const input = hud.getInput();
  let slices = 0;
  for (let left = rawDt; left > 1e-4; left -= SIM_SLICE, slices++) simulate(Math.min(left, SIM_SLICE), input);
  playerCar.updateCamera(camera, rawDt);
  hud.update(rawDt, lastHudState);
  qa.update(frameDt, lastStepMs, slices * 2, lastCpuMs);
  ditherFade.update(rawDt);
  postFx.render(rawDt);
  lastCpuMs = performance.now() - cpuStart;
}

hud.showBanner('ĐƯỜNG PHỐ 3D THỰC TẾ: NHẤN V CHỌN Ô TÔ / XE MÁY (SH, LEAD, VESPA, VINFAST) • NHẤN M ĐẾN QL1A NÚI THÀNH', '#facc15');
requestAnimationFrame(animate);

// Test hooks, in dev and in the static build:
//   ?spawn=x,z,yawDeg  ?cam=0..2  ?clean (no HUD)  ?qa (F3 overlay open)  ?low (low graphics)
window.__game = {
  ditherFade,
  THREE, renderer, scene, camera, world, playerCar, trafficSystem, mapBuilder, streetscape, landmarks, hud, hdriEnv, postFx, qa,
  simulate,
  /** Runs one full frame (simulation + render) `dt` seconds after the previous one; for headless profiling. */
  resetPlayerCar,
  teleportPlayer,
  geo,
  /** Fixed physics timing, for the scale log. */
  timing: { physicsDt: 1 / 60, maxSubSteps: 2, simSlice: SIM_SLICE, maxFrameCatchup: MAX_FRAME_CATCHUP },
  get policeWarm() {
    return policeWarm;
  },
  frame: (dt = 1 / 30) => renderFrame(lastTime + dt * 1000),
  paused: false,
  /** Headless physics smoke test (see scripts/physics-smoke.mjs). Rendering is paused while it runs. */
  async runGroundingAudit(options) {
    const { runGroundingAudit } = await import('./qa/groundingAudit.js');
    return runGroundingAudit(this, options);
  },
  async runPhysicsSmoke(options) {
    const { runPhysicsSmoke } = await import('./qa/physicsSmoke.js');
    this.paused = true;
    try {
      return await runPhysicsSmoke(this, options);
    } finally {
      this.paused = false;
    }
  },
};
const query = new URLSearchParams(location.search);
if (query.get('spawn')) {
  const [x, z, yawDeg = 0] = query.get('spawn').split(',').map(Number);
  teleportPlayer(x, z, THREE.MathUtils.degToRad(yawDeg));
}
if (query.get('cam')) playerCar.cameraMode = Number(query.get('cam'));
if (query.has('clean')) hud.root.style.display = 'none';
if (query.has('qa')) qa.toggle(true);
if (query.has('low')) {
  hud.qualityProfile = 'mobile';
  hud._refreshQualityButton();
  applyQualityProfile('mobile');
}
