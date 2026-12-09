import {
  DEOLE_WAYPOINTS,
  GARAGE_NORTH_POS,
  GARAGE_POS,
  getHanRiverEdges,
  PROTOTYPE_HEIST_POS,
  REGIONS,
  SAT_BOUNDS,
} from '../world/mergedMapBuilder.js';
import { SURFACE_PROFILES } from '../vehicle/multiSurfaceCar.js';
import { CAR_BRANDS } from '../vehicle/carCatalog.js';
import { assetUrl } from '../assetBase.js';

// Real places and named streets (OpenStreetMap), shown on the GPS map and the minimap
let poiData = null;
fetch(assetUrl('/gis/danang_pois.json'))
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => (poiData = data))
  .catch(() => {});
const POI_COLORS = { bridge: '#facc15', road: '#fb923c', marketplace: '#f472b6', museum: '#c084fc', beach: '#38bdf8', airport: '#e2e8f0' };


export class GpsMapAndTouchHUD {
  constructor(callbacks) {
    this.cb = callbacks;
    this.keys = new Set();
    this.touchState = {
      left: false,
      right: false,
      gas: false,
      brake: false,
      drift: false,
      nitro: false,
    };

    const isTouchCapable =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 860;
    // A narrow desktop window is not a touch screen: the on-screen pad stays hidden until asked for
    this.touchVisible = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.qualityProfile = isTouchCapable ? 'mobile' : 'high';
    this.atmosphere = 'day';
    this.muted = false;
    this.helpVisible = !isTouchCapable;
    this.gpsModalOpen = false;
    this.carModalOpen = false;
    this.helpModalOpen = false;
    this.selectedBrandId = 'bmw';
    this.bannerTimer = 0;

    this._injectStyles();
    this._buildDom();
    this._bindKeyboard();
    this._bindTouchButtons();
    this.setTouchVisible(this.touchVisible);
  }

  _injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .hud-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
        z-index: 10;
      }
      .hud-root.modal-open { z-index: 10001; } /* above the F3 QA panel while a dialog is up */
      .hud-interactive { pointer-events: auto; }
      .hud-panel {
        background: rgba(8, 13, 26, 0.78);
        backdrop-filter: blur(8px);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      }
      .top-left-stack {
        position: absolute;
        top: 12px;
        left: 12px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        max-width: min(calc(56vw - 24px), 520px);
        pointer-events: none;
      }
      .top-left-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .hud-btn {
        background: rgba(15, 23, 42, 0.88);
        color: #e2e8f0;
        border: 1px solid rgba(56, 189, 248, 0.38);
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
      }
      .hud-btn:hover { background: rgba(30, 41, 59, 0.96); border-color: #38bdf8; }
      .hud-btn.active { background: rgba(14, 165, 233, 0.32); border-color: #38bdf8; color: #cffafe; }
      .hud-btn.accent-car {
        background: rgba(234, 179, 8, 0.24);
        border-color: #facc15;
        color: #fef08a;
      }

      .help-card {
        padding: 10px 13px;
        font-size: 12px;
        line-height: 1.5;
        color: #cbd5e1;
        max-width: 315px;
      }
      .help-card kbd {
        background: rgba(51, 65, 85, 0.88);
        padding: 1px 6px;
        border-radius: 4px;
        color: #f8fafc;
        font-weight: 700;
        font-size: 11px;
      }

      .top-right-gta {
        position: absolute;
        top: 12px;
        right: 12px;
        text-align: right;
        padding: 9px 13px;
        min-width: 185px;
        max-width: min(41vw, 330px);
      }
      .wanted-stars { font-size: 23px; letter-spacing: 3px; line-height: 1.1; }
      .star-off { color: rgba(148, 163, 184, 0.3); }
      .star-on { color: #facc15; text-shadow: 0 0 10px rgba(250, 204, 21, 0.85); }
      .wanted-evading .star-on { animation: pulseStar 0.55s infinite alternate; }
      @keyframes pulseStar { from { opacity: 1; } to { opacity: 0.2; } }
      .cash-text { font-size: 18px; font-weight: 800; color: #4ade80; margin-top: 2px; }
      .zone-text {
        font-size: 12px;
        color: #f1f5f9;
        font-weight: 700;
        margin-top: 3px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .badge-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; margin-top: 5px; }
      .status-pill {
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        background: rgba(56, 189, 248, 0.18);
        color: #cffafe;
      }
      .status-pill.open {
        background: rgba(245, 158, 11, 0.26);
        color: #fcd34d;
        border: 1px solid rgba(251, 191, 36, 0.5);
      }
      .status-pill.touge {
        background: rgba(192, 132, 252, 0.28);
        color: #e9d5ff;
        border: 1px solid rgba(192, 132, 252, 0.6);
      }

      .minimap-wrap {
        position: absolute;
        left: 14px;
        bottom: 14px;
        width: 172px;
        height: 172px;
        border-radius: 16px;
        overflow: hidden;
        border: 2px solid rgba(56, 189, 248, 0.65);
        background: rgba(6, 11, 22, 0.92);
        box-shadow: 0 8px 28px rgba(0,0,0,0.6);
        cursor: pointer;
      }
      .minimap-wrap.touch-shifted { bottom: 164px; width: 132px; height: 132px; }
      .minimap-hint {
        position: absolute;
        bottom: 4px;
        right: 6px;
        font-size: 9px;
        font-weight: 800;
        background: rgba(6, 11, 22, 0.78);
        padding: 1px 5px;
        border-radius: 4px;
        color: #cffafe;
        pointer-events: none;
      }

      .speed-cluster {
        position: absolute;
        right: 14px;
        bottom: 14px;
        padding: 11px 15px;
        min-width: 196px;
      }
      .speed-cluster.touch-shifted { bottom: 168px; min-width: 155px; padding: 9px 12px; }
      .car-model-chip {
        font-size: 11px;
        font-weight: 800;
        color: #fef08a;
        background: rgba(234, 179, 8, 0.18);
        border: 1px solid rgba(250, 204, 21, 0.4);
        border-radius: 6px;
        padding: 3px 7px;
        margin-bottom: 6px;
        cursor: pointer;
        text-align: center;
      }
      .speed-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
      .speed-num { font-size: 36px; font-weight: 900; font-variant-numeric: tabular-nums; line-height: 1; color: #f8fafc; }
      .speed-unit { font-size: 12px; color: #94a3b8; font-weight: 700; }
      .gear-badge { font-size: 15px; font-weight: 800; color: #67e8f9; padding: 2px 7px; border-radius: 6px; background: rgba(8, 47, 73, 0.85); text-shadow: 0 1px 2px #000; }
      .bar-label { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; color: #cbd5e1; margin-top: 7px; }
      .bar-track { width: 100%; height: 7px; border-radius: 999px; background: rgba(15, 23, 42, 0.9); overflow: hidden; margin-top: 3px; }
      .bar-fill-nitro { height: 100%; background: linear-gradient(90deg, #0ea5e9, #22d3ee, #fde047); transition: width 0.06s linear; }
      .bar-fill-hp { height: 100%; background: linear-gradient(90deg, #ef4444, #22c55e); transition: width 0.1s linear; }

      .event-banner {
        position: absolute;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        padding: 8px 18px;
        border-radius: 999px;
        background: rgba(9, 14, 28, 0.92);
        border: 1px solid rgba(250, 204, 21, 0.55);
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.4px;
        max-width: min(56vw, 620px);
        overflow: hidden;
        text-overflow: ellipsis;
        opacity: 0;
        transition: opacity 0.25s;
        white-space: nowrap;
        z-index: 15;
      }
      @media (max-width: 900px) {
        .hud-btn { padding: 4px 7px; font-size: 11px; }
        .event-banner { bottom: 196px; max-width: 88vw; font-size: 12px; }
      }

      .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(4, 8, 18, 0.86);
        backdrop-filter: blur(10px);
        display: none;
        align-items: center;
        justify-content: center;
        z-index: 30;
        padding: 16px;
        pointer-events: auto;
      }
      .modal-backdrop.open { display: flex; }

      .gps-dialog {
        width: min(1050px, 96vw);
        height: min(640px, 90vh);
        background: rgba(10, 16, 32, 0.97);
        border: 1px solid rgba(56, 189, 248, 0.45);
        border-radius: 16px;
        display: grid;
        grid-template-columns: 1.28fr 1fr;
        overflow: hidden;
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.75);
      }
      @media (max-width: 780px) {
        .gps-dialog { grid-template-columns: 1fr; grid-template-rows: 1fr 1.1fr; height: 92vh; }
      }
      .gps-map-pane {
        position: relative;
        background: #060b16;
        display: flex;
        align-items: center;
        justify-content: center;
        border-right: 1px solid rgba(148, 163, 184, 0.16);
      }
      .gps-sidebar { display: flex; flex-direction: column; padding: 14px; overflow: hidden; }
      .gps-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
      .gps-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding-right: 4px; }
      .region-item {
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 10px;
        padding: 9px 11px;
      }
      .region-title { font-size: 13px; font-weight: 800; color: #f8fafc; }
      .region-desc { font-size: 11px; color: #94a3b8; margin: 3px 0 7px; line-height: 1.35; }
      .region-actions { display: flex; gap: 6px; }
      .btn-gps-go {
        flex: 1; background: rgba(14, 165, 233, 0.22); border: 1px solid #38bdf8;
        color: #cffafe; border-radius: 7px; padding: 5px 8px; font-size: 11px; font-weight: 700; cursor: pointer;
      }
      .btn-tp-go {
        flex: 1; background: rgba(16, 185, 129, 0.22); border: 1px solid #34d399;
        color: #6ee7b7; border-radius: 7px; padding: 5px 8px; font-size: 11px; font-weight: 700; cursor: pointer;
      }

      .help-dialog {
        width: min(620px, 94vw);
        max-height: 86vh;
        overflow: auto;
        background: rgba(10, 16, 32, 0.97);
        border: 1px solid rgba(56, 189, 248, 0.5);
        border-radius: 16px;
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        color: #cbd5e1;
        font-size: 13px;
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.75);
      }
      .help-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 18px; line-height: 1.6; }
      .help-grid kbd {
        background: rgba(51, 65, 85, 0.88);
        padding: 1px 6px;
        border-radius: 4px;
        color: #f8fafc;
        font-weight: 700;
        font-size: 12px;
      }
      @media (max-width: 520px) { .help-grid { grid-template-columns: 1fr; } }
      .car-dialog {
        width: min(860px, 95vw);
        max-height: 88vh;
        background: rgba(10, 16, 32, 0.97);
        border: 1px solid rgba(250, 204, 21, 0.5);
        border-radius: 16px;
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.75);
      }
      .car-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(235px, 1fr));
        gap: 10px;
        overflow-y: auto;
      }
      .car-card {
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 12px;
        padding: 12px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
        transition: border-color 0.15s, transform 0.12s;
      }
      .car-card:hover { border-color: #38bdf8; transform: translateY(-2px); }
      .car-card.selected { border: 2px solid #facc15; background: rgba(30, 41, 59, 0.95); }
      .car-brand-tag { font-size: 10px; font-weight: 800; color: #67e8f9; letter-spacing: 0.6px; }
      .car-name-title { font-size: 15px; font-weight: 800; color: #f8fafc; margin-top: 2px; }
      .car-filter-bar { display: flex; flex-wrap: wrap; gap: 6px; }
      .car-specs-row { display: flex; justify-content: space-between; font-size: 11px; color: #fcd34d; font-weight: 700; }

      .touch-controls { position: absolute; inset: 0; pointer-events: none; display: none; }
      .touch-controls.active { display: block; }
      .touch-left-pad { position: absolute; left: 16px; bottom: 18px; display: flex; gap: 12px; pointer-events: auto; }
      .touch-right-pad { position: absolute; right: 16px; bottom: 18px; display: grid; grid-template-columns: repeat(2, 68px); gap: 10px; pointer-events: auto; }
      .t-btn {
        width: 72px; height: 72px; border-radius: 18px;
        border: 2px solid rgba(255, 255, 255, 0.28);
        background: rgba(15, 23, 42, 0.45);
        backdrop-filter: blur(4px);
        color: #f8fafc; font-size: 14px; font-weight: 800;
        display: flex; align-items: center; justify-content: center;
        touch-action: none;
      }
      .t-btn.pressed { background: rgba(56, 189, 248, 0.45); border-color: #38bdf8; transform: scale(0.95); }
      .t-btn.nitro-btn { border-color: rgba(34, 211, 238, 0.65); color: #67e8f9; }
      .t-btn.drift-btn { border-color: rgba(250, 204, 21, 0.65); color: #fde047; }
      .t-btn.gas-btn { border-color: rgba(74, 222, 128, 0.65); color: #86efac; }
      .t-btn.brake-btn { border-color: rgba(248, 113, 113, 0.65); color: #fca5a5; }
    `;
    document.head.appendChild(style);
  }

  _buildDom() {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    const regionHtml = REGIONS.map(
      (r) => `
      <div class="region-item">
        <div class="region-title" style="color:${r.color}">${r.shortName} — ${r.name}</div>
        <div class="region-desc">${r.desc}</div>
        <div class="region-actions">
          <button class="btn-gps-go" data-gps-region="${r.id}">Chỉ đường GPS</button>
          <button class="btn-tp-go" data-tp-region="${r.id}">Dịch chuyển nhanh</button>
        </div>
      </div>
    `
    ).join('');

    // Only cars with a body of their own are offered; a model wearing a sibling's rescaled body is not,
    // unless it was asked for by name (`inMenu`)
    const menuCars = CAR_BRANDS.filter((c) => !c.bodyFrom || c.isPoliceCruiser || c.inMenu);
    const carCardsHtml = menuCars.map(
      (c) => `
      <div class="car-card ${c.id === this.selectedBrandId ? 'selected' : ''}" data-select-car="${c.id}" data-car-group="${c.group}">
        <div>
          <div class="car-brand-tag">${c.code ? `MÃ ${c.code} • ` : ''}${c.badge}</div>
          <div class="car-name-title">${c.name}</div>
          <div class="region-desc">${c.desc}</div>
        </div>
        <div>
          <div class="car-specs-row">
            <span>Max: ${c.maxSpeed} km/h (NOS ${c.nitroSpeed})</span>
            <span>Biển: ${c.plate}</span>
          </div>
          <button class="btn-tp-go" style="width:100%; margin-top:7px;">Lái chiếc ${c.brand} này</button>
        </div>
      </div>
    `
    ).join('');

    const carGroups = ['Tất cả', ...new Set(menuCars.map((c) => c.group))];
    const carFilterHtml = carGroups
      .map((g, i) => `<button class="hud-btn ${i === 0 ? 'active' : ''}" data-car-filter="${g}">${g}</button>`)
      .join('');

    this.root.innerHTML = `
      <div class="top-left-stack">
        <div class="top-left-bar hud-interactive">
          <button id="btn-car" class="hud-btn accent-car">Chọn Ô Tô / Xe Máy (V)</button>
          <button id="btn-paint" class="hud-btn">Màu Sơn (P)</button>
          <button id="btn-gps" class="hud-btn active">Google Map GPS (M)</button>
          <button id="btn-atmo" class="hud-btn">Ban Ngày Vệ Tinh</button>
          <button id="btn-quality" class="hud-btn"></button>
          <button id="btn-mute" class="hud-btn">Âm thanh: BẬT</button>
          <button id="btn-cam" class="hud-btn">Cam (C)</button>
          <button id="btn-bridge" class="hud-btn">Cầu Sông Hàn (B)</button>
          <button id="btn-fire" class="hud-btn">Lửa Rồng (F)</button>
          <button id="btn-dam" class="hud-btn">Phun Nước (G)</button>
          <button id="btn-reset" class="hud-btn">Reset (R)</button>
          <button id="btn-touch-toggle" class="hud-btn">Cảm Ứng</button>
          <button id="btn-help" class="hud-btn">?</button>
        </div>

        <div id="help-card" class="hud-panel help-card hud-interactive">
          <div style="font-weight:800; color: #67e8f9; margin-bottom:4px;">ĐÀ NẴNG – QL1A 3D STREET VIEW & XE THỰC TẾ</div>
          <div><kbd>V</kbd> Chọn xe: <b>BMW, Mazda, Kia, Peugeot, VinFast VF, xe máy, xe tải</b></div>
          <div><kbd>M</kbd> Bản đồ Google Vệ Tinh & Dịch chuyển (có <b>8. QL1A Núi Thành</b>)</div>
          <div><kbd>W A S D</kbd> Lái · <kbd>Space</kbd> Drift · <kbd>Shift</kbd> Nitro · <kbd>P</kbd> Màu sơn</div>
          <div><kbd>B</kbd> Quay Cầu Sông Hàn · <kbd>F</kbd> Lửa Rồng · <kbd>G</kbd> Phun Nước · <kbd>C</kbd> Cam</div>
        </div>
      </div>

      <div class="hud-panel top-right-gta">
        <div id="wanted-stars" class="wanted-stars"></div>
        <div id="cash-text" class="cash-text">$0</div>
        <div id="zone-text" class="zone-text">Cầu Rồng • Đà Nẵng</div>
        <div class="badge-row">
          <span id="surface-badge" class="status-pill">NHỰA ĐÔ THỊ ĐÀ NẴNG</span>
          <span id="bridge-badge" class="status-pill">Cầu Sông Hàn: Đóng</span>
          <span id="dam-badge" class="status-pill">Phun Nước Rồng: Tắt</span>
          <span id="touge-pill" class="status-pill touge" style="display:none">TOUGE x1</span>
        </div>
      </div>

      <div id="event-banner" class="event-banner"></div>

      <div id="minimap-wrap" class="minimap-wrap hud-interactive" title="Nhấn để mở Bản đồ Vệ tinh GPS (M)">
        <canvas id="minimap-canvas" width="172" height="172"></canvas>
        <div class="minimap-hint">VỆ TINH • M</div>
      </div>

      <div id="speed-cluster" class="hud-panel speed-cluster hud-interactive">
        <div id="car-model-chip" class="car-model-chip" title="Nhấn để đổi xe (V)">BMW M4 Competition (Đổi xe: V)</div>
        <div class="speed-row">
          <div>
            <span id="speed-num" class="speed-num">0</span>
            <span class="speed-unit">KM/H</span>
          </div>
          <div id="gear-badge" class="gear-badge">D1</div>
        </div>
        <div class="bar-label"><span>NITRO</span><span id="nitro-pct">100%</span></div>
        <div class="bar-track"><div id="nitro-fill" class="bar-fill-nitro" style="width:100%"></div></div>
        <div class="bar-label"><span>ĐỘ BỀN XE</span><span id="hp-pct">100%</span></div>
        <div class="bar-track"><div id="hp-fill" class="bar-fill-hp" style="width:100%"></div></div>
      </div>

      <div id="gps-modal" class="modal-backdrop">
        <div class="gps-dialog">
          <div class="gps-map-pane">
            <canvas id="world-map-canvas" width="560" height="560" style="width:100%; height:100%; object-fit:contain;"></canvas>
          </div>
          <div class="gps-sidebar">
            <div class="gps-header">
              <div>
                <div style="font-size:15px; font-weight:800; color: #67e8f9;">BẢN ĐỒ VỆ TINH ĐÀ NẴNG (OSM + AERIAL GIS)</div>
                <div style="font-size:11px; color:#94a3b8;">6.098 tòa nhà thực tế & 1.063 tuyến đường đúng tọa độ GPS</div>
              </div>
              <div style="display:flex; gap:6px;">
                <button id="btn-clear-gps" class="hud-btn">Xóa GPS</button>
                <button id="btn-close-gps" class="hud-btn">Đóng (M)</button>
              </div>
            </div>
            <div id="region-list" class="gps-list">${regionHtml}</div>
          </div>
        </div>
      </div>

      <div id="help-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <div class="help-dialog">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <div id="help-title" style="font-size:17px; font-weight:900; color:#67e8f9;">HƯỚNG DẪN ĐIỀU KHIỂN</div>
            <button id="btn-close-help" class="hud-btn">Đóng (Esc)</button>
          </div>
          <div class="help-grid">
            <div><kbd>W</kbd> <kbd>↑</kbd> Ga</div><div><kbd>S</kbd> <kbd>↓</kbd> Phanh / lùi</div>
            <div><kbd>A</kbd> <kbd>D</kbd> Đánh lái</div><div><kbd>Space</kbd> Phanh tay / drift</div>
            <div><kbd>Shift</kbd> Nitro</div><div><kbd>R</kbd> Đưa xe về đường gần nhất</div>
            <div><kbd>V</kbd> Chọn ô tô / xe máy</div><div><kbd>P</kbd> Đổi màu sơn</div>
            <div><kbd>M</kbd> Bản đồ GPS, bấm để dịch chuyển</div><div><kbd>C</kbd> Đổi góc camera</div>
            <div><kbd>B</kbd> Quay Cầu Sông Hàn</div><div><kbd>F</kbd> Cầu Rồng phun lửa</div>
            <div><kbd>G</kbd> Cầu Rồng phun nước</div><div><kbd>F3</kbd> Bảng QA (FPS, draw calls)</div>
            <div><kbd>H</kbd> <kbd>?</kbd> Mở / đóng hướng dẫn</div><div><kbd>Esc</kbd> Đóng cửa sổ</div>
          </div>
        </div>
      </div>

      <div id="car-modal" class="modal-backdrop">
        <div class="car-dialog">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:17px; font-weight:900; color:#facc15;">SHOWROOM Ô TÔ & XE MÁY 3D THỰC TẾ</div>
              <div style="font-size:12px; color:#94a3b8;">Ô tô BMW, Mazda, Kia, Peugeot, ô tô điện VinFast VF 3 và VF 9, Mercedes, Ferrari, xe tải K200 & xe máy Việt Nam</div>
            </div>
            <button id="btn-close-car" class="hud-btn">Đóng (V)</button>
          </div>
          <div class="car-filter-bar">${carFilterHtml}</div>
          <div id="car-grid" class="car-grid">${carCardsHtml}</div>
        </div>
      </div>

      <div id="touch-controls" class="touch-controls">
        <div class="touch-left-pad">
          <button class="t-btn" data-control="left">◀</button>
          <button class="t-btn" data-control="right">▶</button>
        </div>
        <div class="touch-right-pad">
          <button class="t-btn drift-btn" data-control="drift">DRIFT</button>
          <button class="t-btn nitro-btn" data-control="nitro">NITRO</button>
          <button class="t-btn brake-btn" data-control="brake">PHANH</button>
          <button class="t-btn gas-btn" data-control="gas">GA ▲</button>
        </div>
      </div>
    `;

    document.body.appendChild(this.root);

    this.els = {
      btnCar: this.root.querySelector('#btn-car'),
      btnPaint: this.root.querySelector('#btn-paint'),
      btnGps: this.root.querySelector('#btn-gps'),
      btnAtmo: this.root.querySelector('#btn-atmo'),
      btnQuality: this.root.querySelector('#btn-quality'),
      btnMute: this.root.querySelector('#btn-mute'),
      btnCam: this.root.querySelector('#btn-cam'),
      btnBridge: this.root.querySelector('#btn-bridge'),
      btnFire: this.root.querySelector('#btn-fire'),
      btnDam: this.root.querySelector('#btn-dam'),
      btnReset: this.root.querySelector('#btn-reset'),
      btnTouchToggle: this.root.querySelector('#btn-touch-toggle'),
      btnHelp: this.root.querySelector('#btn-help'),
      helpCard: this.root.querySelector('#help-card'),
      wantedStars: this.root.querySelector('#wanted-stars'),
      cashText: this.root.querySelector('#cash-text'),
      zoneText: this.root.querySelector('#zone-text'),
      surfaceBadge: this.root.querySelector('#surface-badge'),
      bridgeBadge: this.root.querySelector('#bridge-badge'),
      damBadge: this.root.querySelector('#dam-badge'),
      tougePill: this.root.querySelector('#touge-pill'),
      eventBanner: this.root.querySelector('#event-banner'),
      minimapWrap: this.root.querySelector('#minimap-wrap'),
      minimapCanvas: this.root.querySelector('#minimap-canvas'),
      speedCluster: this.root.querySelector('#speed-cluster'),
      carModelChip: this.root.querySelector('#car-model-chip'),
      speedNum: this.root.querySelector('#speed-num'),
      gearBadge: this.root.querySelector('#gear-badge'),
      nitroPct: this.root.querySelector('#nitro-pct'),
      nitroFill: this.root.querySelector('#nitro-fill'),
      hpPct: this.root.querySelector('#hp-pct'),
      hpFill: this.root.querySelector('#hp-fill'),
      gpsModal: this.root.querySelector('#gps-modal'),
      worldMapCanvas: this.root.querySelector('#world-map-canvas'),
      btnClearGps: this.root.querySelector('#btn-clear-gps'),
      btnCloseGps: this.root.querySelector('#btn-close-gps'),
      carModal: this.root.querySelector('#car-modal'),
      helpModal: this.root.querySelector('#help-modal'),
      btnCloseHelp: this.root.querySelector('#btn-close-help'),
      btnCloseCar: this.root.querySelector('#btn-close-car'),
      touchControls: this.root.querySelector('#touch-controls'),
    };
    this.mapCtx = this.els.minimapCanvas.getContext('2d');
    this.worldMapCtx = this.els.worldMapCanvas.getContext('2d');

    this._refreshQualityButton();
    this.setWanted(0, false);

    this.els.btnCar.addEventListener('click', () => this.toggleCarModal());
    this.els.carModelChip.addEventListener('click', () => this.toggleCarModal());
    this.els.btnCloseCar.addEventListener('click', () => this.toggleCarModal(false));

    const filterBtns = this.root.querySelectorAll('[data-car-filter]');
    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = btn.getAttribute('data-car-filter');
        filterBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this.root.querySelectorAll('[data-car-group]').forEach((card) => {
          card.style.display = g === 'Tất cả' || card.getAttribute('data-car-group') === g ? '' : 'none';
        });
      });
    });

    this.root.querySelectorAll('[data-select-car]').forEach((card) => {
      card.addEventListener('click', () => {
        const brandId = card.getAttribute('data-select-car');
        this.setSelectedCarBrand(brandId);
        this.cb.onSelectCarBrand?.(brandId);
        this.toggleCarModal(false);
      });
    });

    this.els.btnQuality.addEventListener('click', () => {
      this.qualityProfile = this.qualityProfile === 'high' ? 'mobile' : 'high';
      this._refreshQualityButton();
      this.cb.onQualityChange?.(this.qualityProfile);
    });

    const atmoCycle = ['day', 'sunset', 'night'];
    const atmoLabels = {
      day: 'Ban Ngày Vệ Tinh',
      sunset: 'Hoàng Hôn Mỹ Khê',
      night: 'Đêm Neon Cầu Rồng',
    };
    this.els.btnAtmo.addEventListener('click', () => {
      const next = atmoCycle[(atmoCycle.indexOf(this.atmosphere) + 1) % atmoCycle.length];
      this.atmosphere = next;
      this.els.btnAtmo.textContent = atmoLabels[next];
      this.cb.onAtmosphereChange?.(this.atmosphere);
    });

    this.els.btnMute.addEventListener('click', () => {
      if (this.cb.onToggleMute) {
        this.muted = this.cb.onToggleMute();
        this.els.btnMute.textContent = this.muted ? 'Âm thanh: TẮT' : 'Âm thanh: BẬT';
      }
    });
    this.els.btnGps.addEventListener('click', () => this.toggleGpsModal());
    this.els.minimapWrap.addEventListener('click', () => this.toggleGpsModal());
    this.els.btnCloseGps.addEventListener('click', () => this.toggleGpsModal(false));
    // Click on the big map: teleport to that place, or to the named place within 14 px of the click
    this.els.worldMapCanvas.addEventListener('click', (e) => {
      if (!this.worldMapToWorld) return;
      const c = this.els.worldMapCanvas;
      const box = c.getBoundingClientRect();
      // object-fit: contain letterboxes the square canvas inside its pane
      const side = Math.min(box.width, box.height);
      const mx = ((e.clientX - box.left - (box.width - side) / 2) / side) * c.width;
      const mz = ((e.clientY - box.top - (box.height - side) / 2) / side) * c.height;
      if (mx < 0 || mz < 0 || mx > c.width || mz > c.height) return;
      const [wx, wz] = this.worldMapToWorld(mx, mz);
      const reach = (14 / side) * c.width * (this.worldMapToWorld(1, 0)[0] - this.worldMapToWorld(0, 0)[0]);
      let poi = null;
      for (const p of poiData?.pois ?? []) {
        const d = Math.hypot(p.x - wx, p.z - wz);
        if (d < reach && (!poi || d < poi.d)) poi = { ...p, d };
      }
      // A region dot under the cursor wins over a landmark near it
      const region = REGIONS.map((r) => ({ r, d: Math.hypot(r.spawn.x - wx, r.spawn.z - wz) }))
        .filter((o) => o.d < reach && (!poi || o.d <= poi.d))
        .sort((a, b) => a.d - b.d)[0]?.r;
      if (region) this.cb.onFastTravelRegion?.(region.id);
      else this.cb.onMapTeleport?.(poi ? poi.x : wx, poi ? poi.z : wz, poi?.name);
      this.toggleGpsModal(false);
    });
    this.els.btnClearGps.addEventListener('click', () => {
      this.cb.onClearGps?.();
      this.toggleGpsModal(false);
    });
    this.els.btnCam.addEventListener('click', () => this.cb.onCycleCamera?.());
    this.els.btnPaint.addEventListener('click', () => this.cb.onCyclePaint?.());
    this.els.btnBridge.addEventListener('click', () => this.cb.onToggleBridge?.());
    this.els.btnFire.addEventListener('click', () => this.cb.onTriggerFire?.());
    this.els.btnDam.addEventListener('click', () => this.cb.onToggleSpillway?.());
    this.els.btnReset.addEventListener('click', () => this.cb.onResetCar?.());
    this.els.btnTouchToggle.addEventListener('click', () => this.setTouchVisible(!this.touchVisible));
    this.els.btnHelp.addEventListener('click', () => this.toggleHelpModal());
    this.els.btnCloseHelp.addEventListener('click', () => this.toggleHelpModal(false));
    this.els.helpModal.addEventListener('click', (e) => {
      if (e.target === this.els.helpModal) this.toggleHelpModal(false);
    });

    this.root.querySelectorAll('[data-gps-region]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onSelectGpsRegion?.(btn.getAttribute('data-gps-region'));
        this.toggleGpsModal(false);
      });
    });
    this.root.querySelectorAll('[data-tp-region]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onFastTravelRegion?.(btn.getAttribute('data-tp-region'));
        this.toggleGpsModal(false);
      });
    });
  }

  setSelectedCarBrand(brandId) {
    this.selectedBrandId = brandId;
    const spec = CAR_BRANDS.find((c) => c.id === brandId) || CAR_BRANDS[0];
    this.els.carModelChip.textContent = `${spec.name} (Đổi: V)`;
    this.root.querySelectorAll('[data-select-car]').forEach((el) => {
      el.classList.toggle('selected', el.getAttribute('data-select-car') === brandId);
    });
  }

  toggleHelpModal(forceState = null) {
    if (this.gpsModalOpen) this.toggleGpsModal(false);
    if (this.carModalOpen) this.toggleCarModal(false);
    this.helpModalOpen = forceState !== null ? forceState : !this.helpModalOpen;
    this.els.helpModal.classList.toggle('open', this.helpModalOpen);
    if (this.helpModalOpen) this.keys.clear();
    this._syncModalLayer();
    return this.helpModalOpen;
  }

  _syncModalLayer() {
    this.root.classList.toggle('modal-open', this.helpModalOpen || this.gpsModalOpen || this.carModalOpen);
  }

  toggleGpsModal(forceState = null) {
    if (this.helpModalOpen) this.toggleHelpModal(false);
    if (this.carModalOpen) this.toggleCarModal(false);
    this.gpsModalOpen = forceState !== null ? forceState : !this.gpsModalOpen;
    this.els.gpsModal.classList.toggle('open', this.gpsModalOpen);
    this._syncModalLayer();
    if (this.gpsModalOpen) this.keys.clear();
    return this.gpsModalOpen;
  }

  toggleCarModal(forceState = null) {
    if (this.helpModalOpen) this.toggleHelpModal(false);
    if (this.gpsModalOpen) this.toggleGpsModal(false);
    this.carModalOpen = forceState !== null ? forceState : !this.carModalOpen;
    this.els.carModal.classList.toggle('open', this.carModalOpen);
    this._syncModalLayer();
    if (this.carModalOpen) this.keys.clear();
    return this.carModalOpen;
  }

  _refreshQualityButton() {
    const high = this.qualityProfile === 'high';
    this.els.btnQuality.textContent = high ? 'Đồ họa: Cao Cấp (PC)' : 'Đồ họa: Mượt 60 FPS (Mobile)';
    this.els.btnQuality.classList.toggle('active', high);
  }

  setTouchVisible(visible) {
    this.touchVisible = Boolean(visible);
    this.els.touchControls.classList.toggle('active', this.touchVisible);
    this.els.minimapWrap.classList.toggle('touch-shifted', this.touchVisible);
    this.els.speedCluster.classList.toggle('touch-shifted', this.touchVisible);
    this.els.btnTouchToggle.classList.toggle('active', this.touchVisible);
    if (this.touchVisible) {
      this.helpVisible = false;
      this.els.helpCard.style.display = 'none';
    }
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.cb.onFirstInteraction?.();
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'KeyM') this.toggleGpsModal();
        if (code === 'KeyV') this.toggleCarModal();
        if (code === 'Escape') {
          if (this.gpsModalOpen) this.toggleGpsModal(false);
          if (this.carModalOpen) this.toggleCarModal(false);
          if (this.helpModalOpen) this.toggleHelpModal(false);
        }
        if (code === 'KeyC') this.cb.onCycleCamera?.();
        if (code === 'KeyP') this.cb.onCyclePaint?.();
        if (code === 'KeyB') this.cb.onToggleBridge?.();
        if (code === 'KeyF') this.cb.onTriggerFire?.();
        if (code === 'KeyG') this.cb.onToggleSpillway?.();
        if (code === 'KeyR') this.cb.onResetCar?.();
        if (code === 'KeyH') this.toggleHelpModal();
      }
      if (!this.gpsModalOpen && !this.carModalOpen && !this.helpModalOpen) this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      Object.keys(this.touchState).forEach((k) => (this.touchState[k] = false));
    });
  }

  _bindTouchButtons() {
    const buttons = Array.from(this.root.querySelectorAll('.t-btn'));
    const activeTouches = new Map();
    const syncButtons = () => {
      Object.keys(this.touchState).forEach((k) => (this.touchState[k] = false));
      for (const btn of buttons) btn.classList.remove('pressed');
      for (const entry of activeTouches.values()) {
        this.touchState[entry.ctrl] = true;
        entry.btn.classList.add('pressed');
      }
    };
    const handleTouchList = (e) => {
      e.preventDefault();
      this.cb.onFirstInteraction?.();
      activeTouches.clear();
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        const el = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('.t-btn');
        if (el && el.dataset.control) {
          activeTouches.set(t.identifier, { ctrl: el.dataset.control, btn: el });
        }
      }
      syncButtons();
    };
    const zone = this.els.touchControls;
    zone.addEventListener('touchstart', handleTouchList, { passive: false });
    zone.addEventListener('touchmove', handleTouchList, { passive: false });
    zone.addEventListener('touchend', handleTouchList, { passive: false });
    zone.addEventListener('touchcancel', handleTouchList, { passive: false });

    for (const btn of buttons) {
      const ctrl = btn.dataset.control;
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.cb.onFirstInteraction?.();
        this.touchState[ctrl] = true;
        btn.classList.add('pressed');
      });
      const rel = () => {
        this.touchState[ctrl] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('mouseup', rel);
      btn.addEventListener('mouseleave', rel);
    }
  }

  getInput() {
    if (this.gpsModalOpen || this.carModalOpen || this.helpModalOpen) {
      return { throttle: 0, steer: 0, handbrake: true, nitro: false };
    }
    let throttle = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchState.gas) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchState.brake) throttle -= 1;

    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchState.left) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchState.right) steer -= 1;

    return {
      throttle,
      steer,
      handbrake: this.keys.has('Space') || this.touchState.drift,
      nitro: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchState.nitro,
    };
  }

  setWanted(stars, isEvading) {
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += `<span class="${i <= stars ? 'star-on' : 'star-off'}">★</span>`;
    }
    this.els.wantedStars.innerHTML = html;
    this.els.wantedStars.classList.toggle('wanted-evading', Boolean(isEvading && stars > 0));
  }

  showBanner(text, borderColor = '#facc15') {
    this.els.eventBanner.textContent = text;
    this.els.eventBanner.style.borderColor = borderColor;
    this.els.eventBanner.classList.add('visible');
    this.bannerTimer = 3.2;
  }

  update(dt, state) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.els.eventBanner.classList.remove('visible');
    }

    const spd = Math.round(state.speedKmh);
    this.els.speedNum.textContent = String(spd);
    let gear = 'D1';
    if (state.reverse) gear = 'R';
    else if (spd < 50) gear = 'D1';
    else if (spd < 95) gear = 'D2';
    else if (spd < 145) gear = 'D3';
    else if (spd < 195) gear = 'D4';
    else gear = 'D5';
    this.els.gearBadge.textContent = gear;

    this.els.nitroPct.textContent = `${Math.round(state.nitro)}%`;
    this.els.nitroFill.style.width = `${Math.round(state.nitro)}%`;
    this.els.hpPct.textContent = `${Math.round(state.health)}%`;
    this.els.hpFill.style.width = `${Math.round(state.health)}%`;

    this.els.cashText.textContent = `$${state.cash.toLocaleString('en-US')}`;
    this.els.zoneText.textContent = state.regionName;

    const prof = SURFACE_PROFILES[state.surfaceType] || SURFACE_PROFILES.UrbanHighwayAsphalt;
    this.els.surfaceBadge.textContent = prof.label;

    this.els.bridgeBadge.textContent = state.isSongHanOpen ? 'Cầu Sông Hàn: ĐANG MỞ' : 'Cầu Sông Hàn: Đóng';
    this.els.bridgeBadge.classList.toggle('open', state.isSongHanOpen);

    this.els.damBadge.textContent = state.isSpillwayOpen ? 'Phun Nước Rồng: ĐANG BẬT' : 'Phun Nước Rồng: Tắt';
    this.els.damBadge.classList.toggle('open', state.isSpillwayOpen);

    if (state.tougeScore > 15) {
      this.els.tougePill.style.display = 'inline-block';
      this.els.tougePill.textContent = `TOUGE ${Math.round(state.tougeScore)} x${state.tougeCombo}`;
    } else {
      this.els.tougePill.style.display = 'none';
    }

    this._renderMinimap(state);
    if (this.gpsModalOpen) {
      this._renderWorldMap(state);
    }
  }

  _drawMapScene(ctx, w, h, toMap, state, fullWorld = false) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, w, h);

    // Draw REAL Stitched Satellite Aerial Map of Đà Nẵng right inside Mini-Map & GPS Map!
    if (state.satelliteCanvas) {
      const [sx0, sz0] = toMap(SAT_BOUNDS.minX, SAT_BOUNDS.minZ);
      const [sx1, sz1] = toMap(SAT_BOUNDS.maxX, SAT_BOUNDS.maxZ);
      ctx.drawImage(state.satelliteCanvas, sx0, sz0, sx1 - sx0, sz1 - sz0);
      // Slight contrast scrim so road vectors & pins pop crisply over satellite imagery
      ctx.fillStyle = 'rgba(4, 9, 20, 0.24)';
      ctx.fillRect(0, 0, w, h);
    } else {
      // Fallback river silhouette before async tiles finish
      ctx.fillStyle = '#0c355c';
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const z = -2800 + i * 280;
        const [wx] = getHanRiverEdges(z);
        const [px, pz] = toMap(wx, z);
        if (i === 0) ctx.moveTo(px, pz);
        else ctx.lineTo(px, pz);
      }
      for (let i = 20; i >= 0; i--) {
        const z = -2800 + i * 280;
        const [, ex] = getHanRiverEdges(z);
        const [px, pz] = toMap(ex, z);
        ctx.lineTo(px, pz);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Overlay real OSM major road network
    if (state.gisRoads) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.lineWidth = fullWorld ? 1.4 : 1.8;
      ctx.beginPath();
      for (const r of state.gisRoads) {
        if (r.t !== 'trunk' && r.t !== 'primary' && r.t !== 'secondary') continue;
        r.p.forEach(([rx, rz], idx) => {
          const [mx, mz] = toMap(rx, rz);
          if (idx === 0) ctx.moveTo(mx, mz);
          else ctx.lineTo(mx, mz);
        });
      }
      ctx.stroke();
    }

    // Sơn Trà Coastal Pass
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    DEOLE_WAYPOINTS.forEach((p, idx) => {
      const [dx, dz] = toMap(p.x, p.z);
      if (idx === 0) ctx.moveTo(dx, dz);
      else ctx.lineTo(dx, dz);
    });
    ctx.stroke();

    // Iconic 3 Han River Bridges
    const drawSegment = (x0, z0, x1, z1, col, lw = 4.2) => {
      const [ax, az] = toMap(x0, z0);
      const [bx, bz] = toMap(x1, z1);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(ax, az);
      ctx.lineTo(bx, bz);
      ctx.stroke();
    };
    drawSegment(-360, 6, 440, -20.5, '#facc15', 4.5); // Cầu Rồng
    drawSegment(-325, -1188, 262, -1267, state.isSongHanOpen ? '#f97316' : '#38bdf8', 4.2); // Cầu Sông Hàn
    drawSegment(-160, 1254, 665, 1137, '#fb7185', 4.2); // Cầu Trần Thị Lý
    // QL1A Núi Thành corridor: dark casing, orange carriageway and a route shield
    {
      // The stitched aerial photo is of Đà Nẵng city; under the Núi Thành corridor it shows the wrong place
      const [gx0, gz0] = toMap(-1650, 1760);
      const [gx1, gz1] = toMap(-150, 1945);
      ctx.fillStyle = '#1f3d2a';
      ctx.fillRect(gx0, gz0, gx1 - gx0, gz1 - gz0);
    }
    drawSegment(-1550, 1852, -250, 1852, '#431407', 7);
    drawSegment(-1550, 1852, -250, 1852, '#fb923c', 4.4);
    {
      const [lx, lz] = toMap(-900, 1852);
      ctx.font = `800 ${fullWorld ? 11 : 10}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText('QL1A').width + 8;
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(lx - w / 2, lz - 15, w, 13);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('QL1A', lx, lz - 8);
    }

    if (poiData) {
      // Đường 2 Tháng 9 and other named streets from the POI file
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = fullWorld ? 2.4 : 3;
      ctx.beginPath();
      for (const road of poiData.roads) {
        road.points.forEach(([rx, rz], idx) => {
          const [mx, mz] = toMap(rx, rz);
          if (idx === 0) ctx.moveTo(mx, mz);
          else ctx.lineTo(mx, mz);
        });
      }
      ctx.stroke();
      ctx.font = `700 ${fullWorld ? 10 : 9}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const poi of poiData.pois) {
        const [mx, mz] = toMap(poi.x, poi.z);
        if (mx < -40 || mz < -10 || mx > w + 10 || mz > h + 10) continue;
        ctx.fillStyle = POI_COLORS[poi.kind] || '#4ade80';
        ctx.beginPath();
        ctx.arc(mx, mz, fullWorld ? 3 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        // Names only on the full map and for the nearest places on the minimap
        if (!fullWorld && Math.hypot(mx - w / 2, mz - h / 2) > w * 0.3) continue;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.strokeText(poi.name, mx + 6, mz);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(poi.name, mx + 6, mz);
      }
    }

    // Active GPS Route
    if (state.gpsPath && state.gpsPath.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = fullWorld ? 3.5 : 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      const [px, pz] = toMap(state.playerPos.x, state.playerPos.z);
      ctx.moveTo(px, pz);
      for (const pt of state.gpsPath) {
        const [gx, gz] = toMap(pt.x, pt.z);
        ctx.lineTo(gx, gz);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Garages & Marina Supercar Pin
    for (const gp of [GARAGE_POS, GARAGE_NORTH_POS]) {
      const [gx, gz] = toMap(gp.x, gp.z);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(gx, gz, fullWorld ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!state.heistCompleted) {
      const [hx, hz] = toMap(PROTOTYPE_HEIST_POS.x, PROTOTYPE_HEIST_POS.z);
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(hx, hz, fullWorld ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Region Labels on Full-Screen Satellite Map
    if (fullWorld) {
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      for (const r of REGIONS) {
        const [rx, rz] = toMap(r.spawn.x, r.spawn.z);
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(rx, rz, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.strokeText(r.shortName, rx, rz - 9);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(r.shortName, rx, rz - 9);
      }
    }

    // Police Dots
    const blink = Math.floor(performance.now() / 220) % 2 === 0;
    for (const p of state.policePositions) {
      const [px, py] = toMap(p.x, p.z);
      ctx.fillStyle = state.wantedStars > 0 ? (blink ? '#ef4444' : '#3b82f6') : '#60a5fa';
      ctx.beginPath();
      ctx.arc(px, py, fullWorld ? 4 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Arrow
    const [plx, ply] = toMap(state.playerPos.x, state.playerPos.z);
    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(state.playerHeading);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _renderMinimap(state) {
    const w = this.els.minimapCanvas.width;
    const h = this.els.minimapCanvas.height;
    const scale = 0.085;
    const toMap = (wx, wz) => [
      w * 0.5 + (wx - state.playerPos.x) * scale,
      h * 0.5 + (wz - state.playerPos.z) * scale,
    ];
    this._drawMapScene(this.mapCtx, w, h, toMap, state, false);
  }

  _renderWorldMap(state) {
    const w = this.els.worldMapCanvas.width;
    const h = this.els.worldMapCanvas.height;
    const spanX = SAT_BOUNDS.maxX - SAT_BOUNDS.minX;
    const spanZ = SAT_BOUNDS.maxZ - SAT_BOUNDS.minZ;
    const scale = Math.min(w / spanX, h / spanZ) * 0.96;
    const midX = (SAT_BOUNDS.minX + SAT_BOUNDS.maxX) * 0.5;
    const midZ = (SAT_BOUNDS.minZ + SAT_BOUNDS.maxZ) * 0.5;
    const toMap = (wx, wz) => [w * 0.5 + (wx - midX) * scale, h * 0.5 + (wz - midZ) * scale];
    this.worldMapToWorld = (mx, mz) => [midX + (mx - w * 0.5) / scale, midZ + (mz - h * 0.5) / scale];
    this._drawMapScene(this.worldMapCtx, w, h, toMap, state, true);
  }
}
