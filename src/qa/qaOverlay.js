/* global __APP_VERSION__, __APP_SHA__ */
import { worldToLatLng } from '../world/geo.js';

// Fixed test locations for keys 1-5 while the overlay is open: [x, z, yaw in degrees]
export const QA_SPOTS = [
  { key: 'Digit1', name: 'Phố nhà ống hẹp, vỉa hè, cây', x: -1140, z: 364, yawDeg: 3 },
  { key: 'Digit2', name: 'Ngã tư đông xe máy, người đi bộ', x: -355, z: -1184, yawDeg: 8 },
  { key: 'Digit3', name: 'QL1A: biển báo, lan can tôn sóng', x: -1385, z: 1855.5, yawDeg: 0 },
  { key: 'Digit4', name: 'Dải phân cách cứng', x: -562, z: 928, yawDeg: 93 },
  { key: 'Digit5', name: 'Điểm xuất phát (Cầu Rồng)', x: -415, z: 14, yawDeg: 2 },
];

export const APP_VERSION = __APP_VERSION__;
export const APP_SHA = __APP_SHA__;

/** F3 overlay: build id, frame and physics timings, draw calls, colliders, position. */
export class QaOverlay {
  constructor({ renderer, world, playerCar, mapBuilder, trafficSystem, streetscape, onTeleport, onMessage }) {
    this.streetscape = streetscape;
    this.renderer = renderer;
    this.world = world;
    this.playerCar = playerCar;
    this.mapBuilder = mapBuilder;
    this.trafficSystem = trafficSystem;
    this.onTeleport = onTeleport;
    this.onMessage = onMessage;
    this.visible = false;
    this.frameMs = 16.7;
    this.stepMs = 0;
    this.refresh = 0;
    this.stats = {};

    // The composer renders several passes per frame: count them all, reset once per frame
    renderer.info.autoReset = false;

    const el = document.createElement('pre');
    el.id = 'qa-overlay';
    el.style.cssText =
      'position:fixed;left:8px;top:130px;z-index:9999;margin:0;padding:8px 10px;display:none;' +
      'font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#d1fae5;background:rgba(2,6,23,.82);' +
      'border:1px solid #10b981;border-radius:6px;pointer-events:none;white-space:pre;user-select:text';
    document.body.appendChild(el);
    this.el = el;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggle();
        return;
      }
      if (!this.visible || e.ctrlKey || e.metaKey || e.altKey) return;
      const spot = QA_SPOTS.find((s) => s.key === e.code);
      if (spot) this.teleport(QA_SPOTS.indexOf(spot));
      if (e.code === 'KeyL') this.copyLocation();
    });
  }

  toggle(force) {
    this.visible = force ?? !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
    // The help card sits in the same corner; it gives way while the QA panel is up
    if (!document.getElementById('qa-hud-style')) {
      const style = document.createElement('style');
      style.id = 'qa-hud-style';
      style.textContent = 'body.qa-hud #help-card{display:none !important}';
      document.head.appendChild(style);
    }
    document.body.classList.toggle('qa-hud', this.visible);
    this.refresh = 0;
  }

  teleport(index) {
    const spot = QA_SPOTS[index];
    if (!spot) return;
    this.onTeleport?.(spot.x, spot.z, (spot.yawDeg * Math.PI) / 180);
    this.onMessage?.(`QA ${index + 1}: ${spot.name}`);
  }

  headingDeg() {
    const q = this.playerCar.chassisBody.quaternion;
    // Yaw of the chassis X axis, same convention as ?spawn=x,z,yawDeg
    const fx = 1 - 2 * (q.y * q.y + q.z * q.z);
    const fz = 2 * (q.x * q.z - q.w * q.y);
    return (Math.atan2(-fz, fx) * 180) / Math.PI;
  }

  locationString() {
    const p = this.playerCar.chassisBody.position;
    const yaw = this.headingDeg();
    return (
      `v${APP_VERSION}+${APP_SHA} x=${p.x.toFixed(2)} y=${p.y.toFixed(2)} z=${p.z.toFixed(2)} ` +
      `yaw=${yaw.toFixed(1)} speed=${this.playerCar.groundSpeedKmh.toFixed(1)}km/h ` +
      `?spawn=${p.x.toFixed(1)},${p.z.toFixed(1)},${yaw.toFixed(0)}`
    );
  }

  copyLocation() {
    const text = this.locationString();
    console.log(`[QA] ${text}`);
    const written = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
    written.then(
      () => this.onMessage?.('ĐÃ CHÉP TỌA ĐỘ: ' + text),
      () => this.onMessage?.('KHÔNG CHÉP ĐƯỢC, XEM CONSOLE: ' + text)
    );
    return text;
  }

  /** Call first thing in a frame, before anything renders. */
  frameStart() {
    const info = this.renderer.info;
    this.stats.calls = info.render.calls;
    this.stats.triangles = info.render.triangles;
    info.reset();
  }

  collectStats() {
    const col = this.mapBuilder.streetColliders;
    const { bodies: activeColliders, shapes: activeShapes } = col ? col.activeCounts() : { bodies: 0, shapes: 0 };
    const p = this.playerCar.chassisBody.position;
    return {
      version: APP_VERSION,
      sha: APP_SHA,
      fps: 1000 / this.frameMs,
      frameMs: this.frameMs,
      stepMs: this.stepMs,
      cpuMs: this.cpuMs ?? 0,
      subSteps: this.subSteps ?? 0,
      calls: this.stats.calls,
      triangles: this.stats.triangles,
      activeColliders,
      activeShapes,
      worldBodies: this.world.bodies.length,
      signsNear: this.streetscape.signField?.nearCount ?? 0,
      signsDown: this.streetscape.signField?.downCount ?? 0,
      traffic: this.trafficSystem.trafficPool.filter((u) => u.active).length,
      speedKmh: this.playerCar.groundSpeedKmh,
      x: p.x,
      y: p.y,
      z: p.z,
      yawDeg: this.headingDeg(),
      ...worldToLatLng(p.x, p.z),
      car: this.playerCar.currentBrand?.id,
      carModelReady: !!this.playerCar.modelReady,
      teleports: QA_SPOTS.map((q, i) => ({ ...q, key: i + 1 })),
    };
  }

  update(rawDt, stepMs, subSteps = 0, cpuMs = 0) {
    this.frameMs += (rawDt * 1000 - this.frameMs) * 0.08;
    this.cpuMs = (this.cpuMs ?? cpuMs) + (cpuMs - (this.cpuMs ?? cpuMs)) * 0.08;
    this.subSteps = subSteps;
    this.stepMs += (stepMs - this.stepMs) * 0.08;
    this.refresh -= rawDt;
    if (this.refresh > 0) return;
    this.refresh = 0.2;
    const s = this.collectStats();
    window.__QA_STATS__ = s; // plain JSON for headless test drivers
    if (!this.visible) return;
    this.el.textContent = [
      `Danang Mega Drive 3D v${s.version}+${s.sha}`,
      `FPS ${s.fps.toFixed(1)}   rAF ${s.frameMs.toFixed(1)} ms   CPU ${s.cpuMs.toFixed(1)} ms`,
      `vật lý ${s.stepMs.toFixed(2)} ms/lát   ${s.subSteps} bước 1/60 s mỗi khung`,
      `draw calls ${s.calls}   tam giác ${(s.triangles / 1000).toFixed(0)}k`,
      `collider gần xe ${s.activeColliders} (${s.activeShapes} khối)   tổng body ${s.worldBodies}`,
      `biển báo ≤45 m ${s.signsNear}   đã đổ ${s.signsDown}   xe AI ${s.traffic}`,
      `tốc độ ${s.speedKmh.toFixed(1)} km/h   hướng ${s.yawDeg.toFixed(1)}°`,
      `x ${s.x.toFixed(2)}   y ${s.y.toFixed(2)}   z ${s.z.toFixed(2)}   (1 đơn vị = 1 m)`,
      `${s.lat.toFixed(5)}°N  ${s.lng.toFixed(5)}°E`,
      `[1-5] dịch chuyển  [L] chép tọa độ  [F3] tắt`,
    ].join('\n');
  }
}
