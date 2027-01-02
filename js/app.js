/**
 * Atmospheric Stability, Clouds & Severe Storms — Main App Controller (v2, Full 1A..4B)
 * Zero-Idle-GPU on-demand rAF, Shared WebGL2 context across 1B/2A/2B/4A/4B,
 * Contextual Sidebar (1A..4B), 8 Missions, 12 Scenarios, Split 50:50 & Offline PWA.
 */

import { computeHumidityState, computeAdiabaticAscent } from './core/physics-humidity-adiabatic.js?v=47';
import { computeStabilityProfile, computeInversionPm25State } from './core/physics-stability-inversion.js?v=47';
import { classifyPrecipitationProfile, getCloudsForLiftingMechanism, getLiftingMechanismInfo } from './core/physics-clouds-precip.js?v=47';
import { computeTornadoShearState } from './core/physics-thunderstorm-severe.js?v=47';
import { QUICK_SCENARIOS, GLOSSARY_TERMS, getActiveParamSubview, computeDynamicMechanismSummary } from './core/scenarios.js?v=47';
import { LAB_MISSIONS, evaluateMission, canUnlockMissionSolve } from './core/missions.js?v=47';
import { drawStaticBackdrop, getDefaultLayerVisibility } from './render/backdrop.js?v=47';
import { renderMode1HumidityAdiabatic } from './render/mode1-humidity-adiabatic.js?v=47';
import { renderMode2StabilityInversion } from './render/mode2-stability-inversion.js?v=47';
import { renderMode3CloudsPrecip, getLastCloudHitboxes } from './render/mode3-clouds-precip.js?v=47';
import { renderMode4ThunderstormSevere } from './render/mode4-thunderstorm-severe.js?v=47';
import { renderLiveCharts } from './render/charts.js?v=47';
import { syncRangeSliderFills } from '../share/aurora-sidebar.js?v=13';
import { renderOfflineStaticMath, renderOfflineMixedHtml, renderOfflineTexToHtml } from '../share/math-core.js?v=13';
import { disposeGlobeEngine } from '../share/realworld/globe-engine.js?v=13';
import { disposeStabilityDioramaEngine } from '../share/realworld/stability-diorama-engine.js?v=13';
import { onWebGLContextChange, registerDprSettleCallback } from '../share/realworld/diorama-core.js?v=13';
import {
  registerLabMissions,
  recordMissionComplete,
  markMissionAssisted,
  clearMissionAssisted,
  isMissionAssisted,
  recordSimInteract,
  bindSimInteractListeners
} from '../share/sim-gamification.js?v=13';

import { resetCanvasOverlayRects, measureStageHudAvoidRects } from '../share/canvas-labels.js?v=13';
import {
  parseSimBridgeParams,
  buildQuizEmbedUrl,
  stripEmbedParam,
  copyTextToClipboard,
  initBridgeMessenger
} from '../share/sim-bridge.js?v=13';

const LAB_KEY = 'atmospheric-stability-clouds';
const SC_BRIDGE_SCHEMA = {
  validModes: ['mode1', 'mode2', 'mode3', 'mode4', 'charts'],
  subMap: {
    '1A': { mode: 'mode1', subKey: 'mode1SubView' }, '1B': { mode: 'mode1', subKey: 'mode1SubView' },
    '2A': { mode: 'mode2', subKey: 'mode2SubView' }, '2B': { mode: 'mode2', subKey: 'mode2SubView' },
    '3A': { mode: 'mode3', subKey: 'mode3SubView' }, '3B': { mode: 'mode3', subKey: 'mode3SubView' },
    '4A': { mode: 'mode4', subKey: 'mode4SubView' }, '4B': { mode: 'mode4', subKey: 'mode4SubView' }
  },
  fields: [
    { key: 'tempC', stateKey: 'tempC', type: 'number', min: -10, max: 45 },
    { key: 'rhPct', stateKey: 'rhPct', type: 'number', min: 10, max: 100 },
    { key: 'surfaceTempC', stateKey: 'surfaceTempC', type: 'number', min: -5, max: 45 },
    { key: 'surfaceRhPct', stateKey: 'surfaceRhPct', type: 'number', min: 10, max: 100 },
    { key: 'parcelAltKm', stateKey: 'parcelAltKm', type: 'number', min: 0, max: 6 },
    { key: 'elrCPerKm', stateKey: 'elrCPerKm', type: 'number', min: 2, max: 13 },
    { key: 'hourOfDay', stateKey: 'hourOfDay', type: 'number', min: 0, max: 24 },
    { key: 'inversionStrengthC', stateKey: 'inversionStrengthC', type: 'number', min: 0, max: 12 },
    { key: 'windSpeedMs', stateKey: 'windSpeedMs', type: 'number', min: 0, max: 20 },
    { key: 'liftingMechanism', stateKey: 'liftingMechanism', type: 'enum', allowed: ['convection', 'orographic', 'frontal', 'convergence'] },
    { key: 'fogType', stateKey: 'fogType', type: 'enum', allowed: ['none', 'radiation', 'advection', 'upslope', 'steam'] },
    { key: 'selectedCloudCode', stateKey: 'selectedCloudCode', type: 'enum', allowed: ['Ci', 'Cs', 'Cc', 'As', 'Ac', 'Ns', 'Sc', 'St', 'Cu', 'Cb'] },
    { key: 'microMode', stateKey: 'microMode', type: 'enum', allowed: ['bergeron', 'collision'] },
    { key: 'stormStage', stateKey: 'stormStage', type: 'enum', allowed: ['cumulus', 'mature', 'dissipating'] },
    { key: 'tornadoCapeJKg', stateKey: 'tornadoCapeJKg', type: 'number', min: 0, max: 5000 }
  ]
};

const TIP_KEY = 'sc_tip_dismissed_v2';
const MISSIONS_DONE_KEY = 'sc_missions_done_v2';
const SHOW_ALL_KEY = 'sc_show_all_params_v1';
const SPEEDS = [0.5, 1, 2];

const PRECIP_PRESETS = {
  rain: { precipSurfaceT: 24, precipWarmMaxT: 18, precipWarmDepthKm: 2.2, precipUpdraftMs: 8 },
  snow: { precipSurfaceT: -3, precipWarmMaxT: -2, precipWarmDepthKm: 0.1, precipUpdraftMs: 4 },
  sleet: { precipSurfaceT: -2, precipWarmMaxT: 3, precipWarmDepthKm: 0.8, precipUpdraftMs: 4 },
  'freezing-rain': { precipSurfaceT: -1, precipWarmMaxT: 4, precipWarmDepthKm: 2.0, precipUpdraftMs: 4 },
  hail: { precipSurfaceT: 26, precipWarmMaxT: 18, precipWarmDepthKm: 2.0, precipUpdraftMs: 28 }
};

const SUB_VIEWS = {
  mode1: [
    { key: '1A', label: 'ความชื้น & จุดน้ำค้าง' },
    { key: '1B', label: 'อะเดียแบติก' }
  ],
  mode2: [
    { key: '2A', label: 'เสถียรภาพ & CAPE/CIN' },
    { key: '2B', label: 'อุณหภูมิผกผัน PM2.5' }
  ],
  mode3: [
    { key: '3A', label: 'เมฆ 10 สกุล & หมอก' },
    { key: '3B', label: 'เบอร์เจอรอง & ฝน' }
  ],
  mode4: [
    { key: '4A', label: 'พายุ & ฟ้าผ่า' },
    { key: '4B', label: 'ทอร์นาโด EF0–EF5' }
  ]
};

const DEFAULT_STATE = {
  activeMode: 'mode1',
  mode1SubView: '1A',
  mode2SubView: '2A',
  mode3SubView: '3A',
  mode4SubView: '4A',
  tempC: 30,
  rhPct: 68,
  surfaceTempC: 30,
  surfaceRhPct: 68,
  parcelAltKm: 2.2,
  elrCPerKm: 7.4,
  forcedLiftKm: 1.8,
  hourOfDay: 6.0,
  inversionStrengthC: 5.5,
  emissionIndex: 1.2,
  windSpeedMs: 1.2,
  liftingMechanism: 'convection',
  fogType: 'none',
  selectedCloudCode: 'Cb',
  microMode: 'bergeron',
  bergeronTempC: -12,
  precipSurfaceT: 22,
  precipWarmMaxT: 18,
  precipWarmDepthKm: 2.0,
  precipUpdraftMs: 8,
  stormStage: 'mature',
  lightningDelaySec: 4.5,
  windShearMsPerKm: 6.0,
  tornadoCapeJKg: 2200,
  playing: false,
  speedIdx: 1,
  splitActive: false,
  layers: {
    showSecondaryLabels: true,
    showMechBar: true
  }
};

function isDarkMode() {
  const root = document.documentElement;
  return root.classList.contains('dark') || root.getAttribute('data-color-mode') === 'dark';
}

function syncThemeColorMeta() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDarkMode() ? '#060b19' : '#f8fafc');
}

function fmtHour(h) {
  const norm = ((Number(h) % 24) + 24) % 24;
  const hh = String(Math.floor(norm)).padStart(2, '0');
  const mm = String(Math.round((norm - Math.floor(norm)) * 60)).padStart(2, '0');
  return `${hh}:${mm} น.`;
}

function defaultCam() {
  return {
    adYawDeg: -16, adPitchDeg: 18, adZoom: 1.0,
    stYawDeg: -12, stPitchDeg: 14, stZoom: 1.0,
    invYawDeg: -18, invPitchDeg: 24, invZoom: 1.0,
    caYawDeg: -10, caPitchDeg: 13, caZoom: 1.0,
    tsYawDeg: -18, tsPitchDeg: 15, tsZoom: 1.0,
    tnYawDeg: -20, tnPitchDeg: 14, tnZoom: 1.0
  };
}

export function initStabilityCloudsApp({ initAuroraSidebar, toggleColorMode }) {
  if (document.documentElement.getAttribute('data-theme') === 'night-vision') {
    document.documentElement.removeAttribute('data-theme');
  }

  const state = structuredClone(DEFAULT_STATE);
  Object.assign(state.layers, getDefaultLayerVisibility(window.innerWidth, window.innerHeight));
  state.layers.showMechBar = window.innerWidth >= 1100 && window.innerHeight > 540;

  const camera3d = defaultCam();

  let activeMissionId = null;
  let missionAttempts = 0;
  let missionHintViewed = false;
  let showAllParams = false;
  try { showAllParams = localStorage.getItem(SHOW_ALL_KEY) === '1'; } catch { /* ignore */ }
  const assistedDoneMissions = new Set();
  let completedMissions = new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(MISSIONS_DONE_KEY) || '[]');
    if (Array.isArray(raw)) completedMissions = new Set(raw);
  } catch { /* ignore */ }
  const saveMissions = () => {
    try { localStorage.setItem(MISSIONS_DONE_KEY, JSON.stringify([...completedMissions])); } catch { /* ignore */ }
  };

  initAuroraSidebar?.({
    sidebarId: 'controlSidebar',
    toggleBtnId: 'ggSidebarToggleBtn',
    closeBtnId: 'ggSidebarCloseBtn',
    defaultOpenDesktop: true,
    currentLab: 'atmospheric-stability-clouds'
  });
  registerLabMissions(LAB_KEY, LAB_MISSIONS.length);
  bindSimInteractListeners(LAB_KEY);
  syncThemeColorMeta();

  const collapseSidebarOnMobile = () => {
    if (window.innerWidth < 1100) {
      document.getElementById('ggSidebarCloseBtn')?.click();
    }
  };

  const canvas = document.getElementById('scCanvas');
  const ctx = canvas?.getContext('2d');
  const panelStage = document.getElementById('panelStage');
  const panelCharts = document.getElementById('panelCharts');
  const mechBar = document.getElementById('scMechanismBar');
  const missionHud = document.getElementById('scMissionHud');
  const tipEl = document.getElementById('scFirstTimeTip');
  const displayPop = document.getElementById('scDisplayPopover');
  const displayBtn = document.getElementById('scDisplayBtn');
  const splitBtn = document.getElementById('scSplitBtn');
  const playBtn = document.getElementById('scPlayBtn');
  const speedBtn = document.getElementById('scSpeedBtn');
  const dockStatus = document.getElementById('scDockStatus');

  let metrics = { width: 0, height: 0, dpr: 1, topSafe: 54, bottomSafe: 68 };
  let lastBottomOverlayH = 0;
  const invalidateMetrics = () => { metrics.width = 0; };

  const mechBarEl = document.getElementById('scMechanismBar');
  const mechToggleBtn = document.getElementById('scMechToggleBtn');
  const quickWrapEl = document.getElementById('scQuickWrap');
  const quickBarEl = document.getElementById('scQuickBar');
  const quickToggleBtn = document.getElementById('scQuickToggleBtn');
  const chartsSheetBtn = document.getElementById('scChartsSheetBtn');
  const sidebarEl = document.getElementById('controlSidebar');
  const isMobileSheetMode = () => window.innerWidth < 1100 && window.innerHeight > 540;
  const setSheetOpen = (open) => {
    if (!sidebarEl) return;
    if (open) {
      if (!sidebarEl.classList.contains('is-open')) document.getElementById('ggSidebarToggleBtn')?.click();
    } else if (sidebarEl.classList.contains('is-open')) {
      document.getElementById('ggSidebarCloseBtn')?.click();
    }
    quickToggleBtn?.setAttribute('aria-expanded', String(sidebarEl.classList.contains('is-open')));
    chartsSheetBtn?.setAttribute('aria-expanded', String(sidebarEl.classList.contains('is-open')));
  };
  let quickBarOpen = window.innerWidth < 1100 && window.innerHeight > 540;

  function renderQuickControls() {
    if (!quickWrapEl || !quickBarEl) return;
    const isMobileLike = window.innerWidth < 1100;
    const show = isMobileLike && (isMobileSheetMode() || quickBarOpen) && state.activeMode !== 'charts';
    quickWrapEl.hidden = !show;
    if (!isMobileSheetMode()) {
      quickToggleBtn?.setAttribute('aria-expanded', String(show));
    } else {
      quickToggleBtn?.setAttribute('aria-expanded', String(Boolean(sidebarEl?.classList.contains('is-open'))));
    }
    if (!show) return;

    const sv = currentSubViewKey();
    const sliderRow = (key, label, min, max, step, val, fmt) => (
      `<div class="sc-quick-slider"><label for="qq_${key}">${label}</label>` +
      `<input id="qq_${key}" type="range" data-qq-key="${key}" min="${min}" max="${max}" step="${step}" value="${val}">` +
      `<span class="sc-quick-val" id="qqv_${key}">${fmt(val)}</span></div>`
    );
    const chipRow = (items, dataAttr, activeVal) => (
      `<div class="sc-quick-row">${items.map(([v, lbl]) => (
        `<button type="button" class="sc-quick-btn${activeVal === v ? ' is-active' : ''}" ${dataAttr}="${v}">${lbl}</button>`
      )).join('')}</div>`
    );

    let html = '';
    if (sv === '1A') {
      html = sliderRow('tempC', 'อุณหภูมิ T', -10, 45, 1, state.tempC, (v) => `${v}°C`)
           + sliderRow('rhPct', 'ความชื้น RH', 10, 100, 1, state.rhPct, (v) => `${v}%`);
    } else if (sv === '1B') {
      html = sliderRow('parcelAltKm', 'ความสูงก้อน', 0, 6, 0.1, state.parcelAltKm, (v) => `${Number(v).toFixed(1)} km`)
           + sliderRow('surfaceTempC', 'T ผิวพื้น', 10, 42, 1, state.surfaceTempC, (v) => `${v}°C`);
    } else if (sv === '2A') {
      html = sliderRow('elrCPerKm', 'ELR', 2, 12, 0.1, state.elrCPerKm, (v) => `${Number(v).toFixed(1)}°C/km`)
           + sliderRow('forcedLiftKm', 'แรงยกบังคับ', 0, 5, 0.1, state.forcedLiftKm, (v) => `${Number(v).toFixed(1)} km`);
    } else if (sv === '2B') {
      html = sliderRow('hourOfDay', 'เวลา', 0, 24, 0.5, state.hourOfDay, (v) => fmtHour(v))
           + sliderRow('inversionStrengthC', 'ชั้นผกผัน', 1, 9, 0.5, state.inversionStrengthC, (v) => `${Number(v).toFixed(1)}°C`);
    } else if (sv === '3A') {
      const clouds = [['Ci','Ci'],['Cc','Cc'],['Cs','Cs'],['Ac','Ac'],['As','As'],['Ns','Ns'],['Sc','Sc'],['St','St'],['Cu','Cu'],['Cb','Cb']];
      const fogs = [['none','ไม่มีหมอก'],['radiation','แผ่รังสี'],['advection','ลมพา'],['upslope','ลาดเขา']];
      html = chipRow(clouds, 'data-qq-cloud', state.selectedCloudCode)
           + chipRow(fogs, 'data-qq-fog', state.fogType);
    } else if (sv === '3B') {
      const precips = [['rain','ฝน'],['snow','หิมะ'],['sleet','เม็ดน้ำแข็ง'],['freezing-rain','ฝนเยือกแข็ง'],['hail','ลูกเห็บ']];
      const micros = [['bergeron','เมฆเย็น (Bergeron)'],['warm','เมฆอุ่น']];
      html = chipRow(precips, 'data-qq-precip', '')
           + chipRow(micros, 'data-qq-micro', state.microMode);
    } else if (sv === '4A') {
      const stages = [['cumulus','ก่อตัว'],['mature','เจริญเต็มที่'],['dissipating','สลายตัว']];
      html = chipRow(stages, 'data-qq-stage', state.stormStage)
           + sliderRow('lightningDelaySec', 'หน่วงเสียง', 0, 25, 0.5, state.lightningDelaySec, (v) => `${Number(v).toFixed(1)} s`);
    } else if (sv === '4B') {
      html = sliderRow('windShearMsPerKm', 'ลมเฉือนแนวดิ่ง', 0, 14, 0.5, state.windShearMsPerKm, (v) => `${Number(v).toFixed(1)} m/s/km`)
           + sliderRow('tornadoCapeJKg', 'CAPE', 0, 4800, 100, state.tornadoCapeJKg, (v) => `${v} J/kg`);
    }
    quickBarEl.innerHTML = html;
    syncRangeSliderFills(quickBarEl);

    quickBarEl.querySelectorAll('input[data-qq-key]').forEach((inp) => {
      const key = inp.getAttribute('data-qq-key');
      inp.addEventListener('input', () => {
        state[key] = Number(inp.value);
        recordMissionAttempt();
        syncControlsFromState();
        const valEl = document.getElementById(`qqv_${key}`);
        if (valEl) {
          if (key === 'tempC' || key === 'surfaceTempC') valEl.textContent = `${state[key]}°C`;
          else if (key === 'rhPct') valEl.textContent = `${state[key]}%`;
          else if (key === 'parcelAltKm' || key === 'forcedLiftKm') valEl.textContent = `${Number(state[key]).toFixed(1)} km`;
          else if (key === 'elrCPerKm') valEl.textContent = `${Number(state[key]).toFixed(1)}°C/km`;
          else if (key === 'hourOfDay') valEl.textContent = fmtHour(state[key]);
          else if (key === 'inversionStrengthC') valEl.textContent = `${Number(state[key]).toFixed(1)}°C`;
          else if (key === 'lightningDelaySec') valEl.textContent = `${Number(state[key]).toFixed(1)} s`;
          else if (key === 'windShearMsPerKm') valEl.textContent = `${Number(state[key]).toFixed(1)} m/s/km`;
          else if (key === 'tornadoCapeJKg') valEl.textContent = `${state[key]} J/kg`;
        }
        drawCurrent();
        updateHudAndReadouts();
      });
    });
    quickBarEl.querySelectorAll('[data-qq-cloud]').forEach((b) => b.addEventListener('click', () => {
      state.selectedCloudCode = b.getAttribute('data-qq-cloud');
      recordMissionAttempt();
      syncControlsFromState(); renderQuickControls(); drawCurrent(); updateHudAndReadouts();
    }));
    quickBarEl.querySelectorAll('[data-qq-fog]').forEach((b) => b.addEventListener('click', () => {
      state.fogType = b.getAttribute('data-qq-fog');
      recordMissionAttempt();
      syncControlsFromState(); renderQuickControls(); drawCurrent(); updateHudAndReadouts();
    }));
    quickBarEl.querySelectorAll('[data-qq-precip]').forEach((b) => b.addEventListener('click', () => {
      const presetKey = b.getAttribute('data-qq-precip');
      const p = PRECIP_PRESETS[presetKey];
      if (!p) return;
      Object.assign(state, p);
      recordMissionAttempt();
      autoExpandAdvancedIfModified(p);
      if (presetKey === 'sleet' || presetKey === 'freezing-rain') {
        const adv3B = document.querySelector('[data-param-subview="3B"] details');
        if (adv3B) adv3B.open = true;
      }
      syncControlsFromState(); drawCurrent(); updateHudAndReadouts();
    }));
    quickBarEl.querySelectorAll('[data-qq-micro]').forEach((b) => b.addEventListener('click', () => {
      state.microMode = b.getAttribute('data-qq-micro');
      recordMissionAttempt();
      syncControlsFromState(); renderQuickControls(); drawCurrent(); updateHudAndReadouts();
    }));
    quickBarEl.querySelectorAll('[data-qq-stage]').forEach((b) => b.addEventListener('click', () => {
      state.stormStage = b.getAttribute('data-qq-stage');
      recordMissionAttempt();
      syncControlsFromState(); renderQuickControls(); drawCurrent(); updateHudAndReadouts();
    }));
  }

  quickToggleBtn?.addEventListener('click', () => {
    if (isMobileSheetMode()) {
      setSheetOpen(!sidebarEl?.classList.contains('is-open'));
      return;
    }
    quickBarOpen = !quickBarOpen;
    if (quickBarOpen && window.innerWidth < 1100 && state.layers.showMechBar) {
      state.layers.showMechBar = false;
      if (mechBarEl) {
        mechBarEl.hidden = true;
        mechBarEl.classList.remove('is-user-shown');
      }
      mechToggleBtn?.classList.remove('is-active');
      mechToggleBtn?.setAttribute('aria-pressed', 'false');
    }
    if (typeof syncMechToggleBtn === 'function') syncMechToggleBtn();
    renderQuickControls();
    invalidateMetrics();
    drawCurrent();
  });

  chartsSheetBtn?.addEventListener('click', () => setSheetOpen(true));

  function syncAdvancedDisclosure() {
    const chkAll = document.getElementById('chkShowAllParams');
    if (chkAll) chkAll.checked = showAllParams;
    const countDiff = (keys) => keys.filter((k) => String(state[k]) !== String(DEFAULT_STATE[k])).length;
    const groups = {
      '2A': countDiff(['surfaceRhPct', 'forcedLiftKm']),
      '2B': countDiff(['emissionIndex', 'windSpeedMs']),
      '3A': countDiff(['fogType']),
      '3B': countDiff(['precipSurfaceT', 'precipWarmMaxT', 'precipWarmDepthKm', 'precipUpdraftMs'])
    };
    document.querySelectorAll('.sc-advanced-details').forEach((det) => {
      const g = det.getAttribute('data-adv-group');
      const modified = groups[g] || 0;
      const badge = det.querySelector('.sc-adv-badge');
      if (badge) {
        badge.hidden = modified === 0;
        badge.textContent = `ปรับแล้ว ${modified}`;
      }
      if (showAllParams) det.open = true;
    });
  }

  function autoExpandAdvancedIfModified(patch = {}) {
    const groupMap = {
      '2A': ['surfaceRhPct', 'forcedLiftKm'],
      '2B': ['emissionIndex', 'windSpeedMs'],
      '3A': ['fogType'],
      '3B': ['precipSurfaceT', 'precipWarmMaxT', 'precipWarmDepthKm', 'precipUpdraftMs']
    };
    Object.entries(groupMap).forEach(([g, keys]) => {
      if (keys.some((k) => k in patch && String(patch[k]) !== String(DEFAULT_STATE[k]))) {
        const det = document.querySelector(`.sc-advanced-details[data-adv-group="${g}"]`);
        if (det) det.open = true;
      }
    });
  }

  function syncMissionSolveLock() {
    const solveBtn = document.getElementById('scMissionSolveBtn');
    if (!solveBtn) return;
    const unlocked = canUnlockMissionSolve({ attempts: missionAttempts, hintViewed: missionHintViewed });
    solveBtn.disabled = !unlocked;
    solveBtn.title = unlocked ? 'ตั้งค่าและแสดงคำอธิบายกลไก' : 'ลองปรับตัวแปรอย่างน้อย 1 ครั้ง หรือกดดูคำใบ้ก่อน';
  }

  function recordMissionAttempt() {
    if (!activeMissionId) return;
    missionAttempts += 1;
    syncMissionSolveLock();
  }

  // Mobile Bottom Sheet swipe-down-to-close
  if (sidebarEl) {
    const handleEl = sidebarEl.querySelector('.gg-sidebar-header');
    let sheetStartY = 0;
    let sheetDragY = 0;
    let sheetDragging = false;
    handleEl?.addEventListener('pointerdown', (e) => {
      if (!isMobileSheetMode() || !sidebarEl.classList.contains('is-open')) return;
      if (e.target.closest('button')) return;
      sheetDragging = true;
      sheetStartY = e.clientY;
      sheetDragY = 0;
      sidebarEl.classList.add('is-dragging-sheet');
      handleEl.setPointerCapture?.(e.pointerId);
    });
    handleEl?.addEventListener('pointermove', (e) => {
      if (!sheetDragging) return;
      sheetDragY = Math.max(0, e.clientY - sheetStartY);
      sidebarEl.style.setProperty('--sheet-drag-y', `${sheetDragY}px`);
    });
    const endSheetDrag = () => {
      if (!sheetDragging) return;
      sheetDragging = false;
      sidebarEl.classList.remove('is-dragging-sheet');
      sidebarEl.style.removeProperty('--sheet-drag-y');
      if (sheetDragY > 64) setSheetOpen(false);
      sheetDragY = 0;
    };
    handleEl?.addEventListener('pointerup', endSheetDrag);
    handleEl?.addEventListener('pointercancel', endSheetDrag);
  }

  document.getElementById('chkShowAllParams')?.addEventListener('change', (e) => {
    showAllParams = Boolean(e.target.checked);
    try { localStorage.setItem(SHOW_ALL_KEY, showAllParams ? '1' : '0'); } catch { /* ignore */ }
    if (!showAllParams) {
      document.querySelectorAll('.sc-advanced-details').forEach((det) => { det.open = false; });
    }
    syncAdvancedDisclosure();
  });

  // Offline Glossary Tooltip Popover
  const termPopover = document.getElementById('scTermPopover');
  const termPopoverTitle = document.getElementById('scTermPopoverTitle');
  const termPopoverBody = document.getElementById('scTermPopoverBody');
  let pinnedTermBtn = null;
  const hideTermPopover = () => {
    if (termPopover) termPopover.hidden = true;
    document.querySelectorAll('[data-term]').forEach((el) => el.setAttribute('aria-expanded', 'false'));
    pinnedTermBtn = null;
  };
  const showTermPopover = (btn, pin = false) => {
    const key = btn?.getAttribute('data-term');
    const entry = key ? GLOSSARY_TERMS[key] : null;
    if (!entry || !termPopover || !termPopoverTitle || !termPopoverBody) return;
    termPopoverTitle.innerHTML = renderOfflineMixedHtml(entry.titleTh);
    const fHtml = entry.formulaLatex ? `<div class="sc-term-formula">${renderOfflineTexToHtml(entry.formulaLatex, false)}</div>` : '';
    termPopoverBody.innerHTML = `${renderOfflineMixedHtml(entry.bodyTh)}${fHtml}`;
    termPopover.hidden = false;
    document.querySelectorAll('[data-term]').forEach((el) => el.setAttribute('aria-expanded', el === btn ? 'true' : 'false'));
    const br = btn.getBoundingClientRect();
    const pr = termPopover.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - pr.width - 12, br.left + br.width / 2 - pr.width / 2));
    const top = (br.bottom + pr.height + 12 <= window.innerHeight) ? br.bottom + 8 : Math.max(12, br.top - pr.height - 8);
    termPopover.style.left = `${Math.round(left)}px`;
    termPopover.style.top = `${Math.round(top)}px`;
    if (pin) pinnedTermBtn = btn;
  };
  document.querySelectorAll('[data-term]').forEach((btn) => {
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !pinnedTermBtn) showTermPopover(btn, false); });
    btn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinnedTermBtn) hideTermPopover(); });
    btn.addEventListener('focus', () => { if (!pinnedTermBtn) showTermPopover(btn, false); });
    btn.addEventListener('blur', () => { if (!pinnedTermBtn) hideTermPopover(); });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (pinnedTermBtn === btn) hideTermPopover();
      else showTermPopover(btn, true);
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (termPopover && !termPopover.hidden && !termPopover.contains(e.target) && !e.target.closest('[data-term]')) {
      hideTermPopover();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && termPopover && !termPopover.hidden) hideTermPopover();
  });

  const syncMechToggleBtn = () => {
    if (!mechToggleBtn) return;
    const isVisible = Boolean(
      mechBarEl &&
      !mechBarEl.hidden &&
      state.activeMode !== 'charts' &&
      !activeMissionId &&
      (window.innerWidth >= 1100 && window.innerHeight > 540 || mechBarEl.classList.contains('is-user-shown'))
    );
    mechToggleBtn.classList.toggle('is-active', isVisible);
    mechToggleBtn.setAttribute('aria-pressed', String(isVisible));
  };

  mechToggleBtn?.addEventListener('click', () => {
    const currentlyVisible = Boolean(
      mechBarEl &&
      !mechBarEl.hidden &&
      ((window.innerWidth >= 1100 && window.innerHeight > 540) || mechBarEl.classList.contains('is-user-shown'))
    );
    state.layers.showMechBar = !currentlyVisible;
    if (state.layers.showMechBar && window.innerWidth < 1100 && quickBarOpen) {
      quickBarOpen = false;
      renderQuickControls();
    }
    if (mechBarEl) {
      mechBarEl.hidden = !state.layers.showMechBar;
      mechBarEl.classList.toggle('is-user-shown', Boolean(state.layers.showMechBar && window.innerWidth < 1100));
    }
    syncMechToggleBtn();
    syncControlsFromState();
    invalidateMetrics();
    drawCurrent();
  });

  if (typeof window !== 'undefined' && mechBarEl) {
    syncMechToggleBtn();
    const curOverlayH = (missionHud && !missionHud.hidden ? Math.round(missionHud.getBoundingClientRect().height) : 0)
      + (mechBar && !mechBar.hidden ? Math.round(mechBar.getBoundingClientRect().height) : 0);
    if (Math.abs(curOverlayH - lastBottomOverlayH) >= 2) {
      lastBottomOverlayH = curOverlayH;
      invalidateMetrics();
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const nextOverlayH = (missionHud && !missionHud.hidden ? Math.round(missionHud.getBoundingClientRect().height) : 0)
          + (mechBar && !mechBar.hidden ? Math.round(mechBar.getBoundingClientRect().height) : 0);
        if (Math.abs(nextOverlayH - lastBottomOverlayH) >= 2) {
          lastBottomOverlayH = nextOverlayH;
          invalidateMetrics();
          drawCurrent();
        }
      });
    }
  }

  function ensureCanvasSize() {
    if (!canvas || !panelStage) return false;
    const r = panelStage.getBoundingClientRect();
    const w = Math.max(240, Math.round(r.width));
    const h = Math.max(200, Math.round(r.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const barEl = document.querySelector('.sc-stage-top');
    const barRect = barEl ? barEl.getBoundingClientRect() : null;
    const topSafe = barRect && barRect.height > 0 ? Math.max(54, Math.ceil(barRect.bottom - r.top + 8)) : 56;
    const isPortraitMobile = window.innerWidth < 1100 && window.innerHeight > 540;
    const isDesktop = window.innerWidth >= 1100 && window.innerHeight > 540;
    let bottomSafe = isPortraitMobile ? 124 : (window.innerHeight <= 540 ? 60 : 68);
    if (!isDesktop && quickWrapEl && !quickWrapEl.hidden) {
      const qh = Math.ceil(quickWrapEl.getBoundingClientRect().height || 66);
      bottomSafe = Math.max(bottomSafe, (isPortraitMobile ? 122 : 58) + qh + 8);
    }
    if (mechBar && !mechBar.hidden) {
      const mRect = mechBar.getBoundingClientRect();
      if (mRect.height > 0) {
        bottomSafe = Math.max(bottomSafe, Math.min(Math.round(h * 0.44), Math.ceil(r.bottom - mRect.top) + 18));
      }
    }
    if (missionHud && !missionHud.hidden) {
      const hRect = missionHud.getBoundingClientRect();
      if (hRect.height > 0) {
        bottomSafe = Math.max(bottomSafe, Math.min(Math.round(h * 0.44), Math.ceil(r.bottom - hRect.top) + 18));
      }
    }

    if (metrics.width !== w || metrics.height !== h || metrics.dpr !== dpr) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    metrics = { width: w, height: h, dpr, topSafe, bottomSafe };
    return true;
  }

  function currentSubViewKey() {
    return getActiveParamSubview(state);
  }

  function isOrbitActive() {
    const sv = currentSubViewKey();
    return sv === '1B' || sv === '2A' || sv === '2B' || sv === '3A' || sv === '4A' || sv === '4B';
  }

  function orbitKeys() {
    const sv = currentSubViewKey();
    if (sv === '1B') return ['adYawDeg', 'adPitchDeg', 'adZoom'];
    if (sv === '2A') return ['stYawDeg', 'stPitchDeg', 'stZoom'];
    if (sv === '2B') return ['invYawDeg', 'invPitchDeg', 'invZoom'];
    if (sv === '3A') return ['caYawDeg', 'caPitchDeg', 'caZoom'];
    if (sv === '4A') return ['tsYawDeg', 'tsPitchDeg', 'tsZoom'];
    if (sv === '4B') return ['tnYawDeg', 'tnPitchDeg', 'tnZoom'];
    return null;
  }

  let rafId = null;
  let lastTs = 0;
  let simTimeSec = 0;
  let lastHudTs = 0;

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function startLoop() {
    if (!state.playing || state.activeMode === 'charts' || document.hidden) {
      stopLoop();
      return;
    }
    if (rafId !== null) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(ts) {
    rafId = null;
    if (!state.playing || state.activeMode === 'charts' || document.hidden) return;
    const dtMs = ts - lastTs;
    if (dtMs < 15.5) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    lastTs = ts;
    simTimeSec += Math.min(0.08, dtMs / 1000) * SPEEDS[state.speedIdx];
    drawCurrent();
    if (ts - lastHudTs >= 80) {
      lastHudTs = ts;
      updateHudAndReadouts();
    }
    rafId = requestAnimationFrame(tick);
  }

  function setPlaying(next) {
    state.playing = Boolean(next);
    playBtn?.classList.toggle('is-playing', state.playing);
    playBtn?.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
    if (state.playing) startLoop();
    else stopLoop();
  }

  function drawCurrent() {
    if (state.activeMode === 'charts') {
      renderLiveCharts(state, isDarkMode());
      return;
    }
    if (!ctx || !canvas) return;
    const wrapEl = canvas.parentElement;
    const curRectW = wrapEl ? Math.round(wrapEl.getBoundingClientRect().width) : 0;
    if (metrics.width === 0 || (curRectW > 0 && Math.abs(curRectW - metrics.width) >= 2)) ensureCanvasSize();
    const { width, height, dpr, topSafe, bottomSafe } = metrics;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = isDarkMode();
    drawStaticBackdrop(ctx, width, height, isDark, dpr);

    const stageRect = {
      x: 0,
      y: topSafe,
      w: width,
      h: Math.max(120, height - topSafe - bottomSafe)
    };
    resetCanvasOverlayRects();
    const urlViewSc = (new URLSearchParams(window.location.search || '').get('view') || '').toLowerCase();
    const preferDiagram2D = document.documentElement.classList.contains('gg-embed-mode') && urlViewSc !== '3d';
    const hudAvoidRects = measureStageHudAvoidRects(canvas);
    const opts = { isDark, dpr, camera3d, showSecondaryLabels: state.layers.showSecondaryLabels, preferDiagram2D, avoidRects: hudAvoidRects };

    if (state.activeMode === 'mode1') {
      renderMode1HumidityAdiabatic(ctx, stageRect, state, simTimeSec, opts);
    } else if (state.activeMode === 'mode2') {
      renderMode2StabilityInversion(ctx, stageRect, state, simTimeSec, opts);
    } else if (state.activeMode === 'mode3') {
      renderMode3CloudsPrecip(ctx, stageRect, state, simTimeSec, opts);
    } else {
      renderMode4ThunderstormSevere(ctx, stageRect, state, simTimeSec, opts);
    }

    canvas.classList.toggle('is-grabbable', isOrbitActive());
    if (state.splitActive) {
      renderLiveCharts(state, isDark);
    }
  }

  function updateHudAndReadouts() {
    const sum = computeDynamicMechanismSummary(state);
    const mt = document.getElementById('scMechTitle');
    const mb = document.getElementById('scMechBody');
    if (mt) mt.textContent = sum.titleTh;
    if (mb) mb.textContent = sum.bodyTh;

    if (dockStatus) {
      const sv = currentSubViewKey();
      const compactDock = window.innerWidth < 900;
      if (sv === '1A') {
        const h = computeHumidityState({ tempC: state.tempC, rhPct: state.rhPct });
        dockStatus.textContent = compactDock ? `${h.rhPct}% • ${h.lclKm}km` : `RH ${h.rhPct}% • LCL ${h.lclKm} km`;
      } else if (sv === '1B') {
        const ad = computeAdiabaticAscent(state);
        dockStatus.textContent = compactDock ? `${ad.parcelAltKm}km • ${ad.parcelTempC}°` : `z ${ad.parcelAltKm} km • ${ad.parcelTempC}°C`;
      } else if (sv === '2A') {
        const st = computeStabilityProfile(state);
        dockStatus.textContent = compactDock ? `CAPE ${st.capeJKg}` : `CAPE ${st.capeJKg} J/kg`;
      } else if (sv === '2B') {
        const inv = computeInversionPm25State(state);
        dockStatus.textContent = compactDock ? `${Math.round(inv.pm25UgM3)} µg/m³` : `${fmtHour(inv.hourOfDay)} • ${inv.pm25UgM3} µg/m³`;
      } else if (sv === '3A') {
        dockStatus.textContent = `เมฆ ${state.selectedCloudCode || 'Cb'}`;
      } else if (sv === '3B') {
        const p = classifyPrecipitationProfile({
          surfaceTempC: state.precipSurfaceT,
          warmLayerMaxC: state.precipWarmMaxT,
          warmLayerDepthKm: state.precipWarmDepthKm,
          updraftMs: state.precipUpdraftMs
        });
        dockStatus.textContent = p.nameTh.split(' (')[0];
      } else if (sv === '4A') {
        dockStatus.textContent = `Δt ${Number(state.lightningDelaySec).toFixed(1)} s`;
      } else if (sv === '4B') {
        const tn = computeTornadoShearState({ windShearMsPerKm: state.windShearMsPerKm, capeJKg: state.tornadoCapeJKg });
        dockStatus.textContent = tn.mesocycloneActive
          ? (compactDock ? `${tn.efScale} • ${tn.windKmh}` : `${tn.efScale} • ${tn.windKmh} km/h`)
          : 'ไม่มีทอร์นาโด';
      } else {
        dockStatus.textContent = 'พร้อมใช้งาน';
      }
    }

    if (activeMissionId) {
      const ev = evaluateMission(activeMissionId, state);
      if (ev && missionHud) {
        const wasHidden = missionHud.hidden;
        missionHud.hidden = false;
        if (mechBar) mechBar.hidden = true;
        document.getElementById('scMissionHudTitle').textContent = ev.mission.titleTh;
        document.getElementById('scMissionHudBadge').textContent = `ขั้นตอนย่อย ${ev.passedCount}/${ev.totalCount}`;
        document.getElementById('scMissionHudGoal').textContent = ev.mission.goalTh;
        syncMissionSolveLock();
        const ul = document.getElementById('scMissionHudChecks');
        ul.innerHTML = ev.results.map((r) => `<li class="${r.pass ? 'is-pass' : ''}">${r.pass ? '[ผ่าน]' : '[รอ]'} ${r.label}</li>`).join('');
        if (ev.completed) {
          const solvedBySelf = !isMissionAssisted(LAB_KEY, ev.mission.id);
          if (!completedMissions.has(ev.mission.id) || (solvedBySelf && assistedDoneMissions.has(ev.mission.id))) {
            if (solvedBySelf) assistedDoneMissions.delete(ev.mission.id);
            else assistedDoneMissions.add(ev.mission.id);
            completedMissions.add(ev.mission.id);
            saveMissions();
            renderMissionList();
            recordMissionComplete(LAB_KEY, ev.mission.id, { solvedBySelf });
          }
        }
        if (wasHidden) invalidateMetrics();
      }
    } else if (mechBar) {
      const nextHidden = !state.layers.showMechBar || state.activeMode === 'charts';
      if (mechBar.hidden !== nextHidden) {
        mechBar.hidden = nextHidden;
        invalidateMetrics();
      }
    }
    syncMechToggleBtn();
    const curOverlayH = (missionHud && !missionHud.hidden ? Math.round(missionHud.getBoundingClientRect().height) : 0)
      + (mechBar && !mechBar.hidden ? Math.round(mechBar.getBoundingClientRect().height) : 0);
    if (Math.abs(curOverlayH - lastBottomOverlayH) >= 2) {
      lastBottomOverlayH = curOverlayH;
      invalidateMetrics();
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const nextOverlayH = (missionHud && !missionHud.hidden ? Math.round(missionHud.getBoundingClientRect().height) : 0)
          + (mechBar && !mechBar.hidden ? Math.round(mechBar.getBoundingClientRect().height) : 0);
        if (Math.abs(nextOverlayH - lastBottomOverlayH) >= 2) {
          lastBottomOverlayH = nextOverlayH;
          invalidateMetrics();
          drawCurrent();
        }
      });
    }
  }

  function renderSubViewBar() {
    const bar = document.getElementById('scSubViewBar');
    if (!bar) return;
    const list = SUB_VIEWS[state.activeMode] || [];
    bar.hidden = list.length === 0;
    const activeKey = currentSubViewKey();
    bar.innerHTML = list.map((item) => (
      `<button type="button" class="sc-chip-btn${item.key === activeKey ? ' is-active' : ''}" data-subview="${item.key}" aria-pressed="${item.key === activeKey ? 'true' : 'false'}">${item.label}</button>`
    )).join('');
    bar.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-subview');
        if (state.activeMode === 'mode1') state.mode1SubView = key;
        else if (state.activeMode === 'mode2') state.mode2SubView = key;
        else if (state.activeMode === 'mode3') state.mode3SubView = key;
        else if (state.activeMode === 'mode4') state.mode4SubView = key;
        renderSubViewBar();
        syncContextualSidebar();
        syncTip();
        invalidateMetrics();
        drawCurrent();
        updateHudAndReadouts();
      });
    });
  }

  function syncContextualSidebar() {
    const activeKey = currentSubViewKey();
    const chartKeys = new Set(['1A', '2A', '2B', '3B']);
    document.querySelectorAll('.sc-subview-group').forEach((el) => {
      const keys = (el.getAttribute('data-param-subview') || '').split(',');
      el.hidden = activeKey === 'charts' ? !keys.some((k) => chartKeys.has(k)) : !keys.includes(activeKey);
    });
  }

  function syncTip() {
    if (!tipEl) return;
    let dismissed = false;
    try { dismissed = Boolean(localStorage.getItem(TIP_KEY)); } catch { dismissed = false; }
    const sv = currentSubViewKey();
    const span = tipEl.querySelector('span');
    if (span) {
      span.textContent = sv === '3A'
        ? 'ลากหมุนดูระดับความสูง 0–12 km • คลิกที่เมฆเพื่อดูรายละเอียด'
        : 'ลากหมุนมุมมอง หรือปรับตัวแปรในแถบตั้งค่า';
    }
    tipEl.hidden = dismissed || Boolean(activeMissionId) || state.splitActive || state.activeMode === 'charts' || (!isOrbitActive() && sv !== '3A');
  }

  function syncControlsFromState() {
    const sv = (id, v, tid, txt) => {
      const el = document.getElementById(id); if (el) el.value = String(v);
      const t = document.getElementById(tid); if (t) t.textContent = txt;
    };
    sv('slTempC', state.tempC, 'slTempCVal', `${state.tempC}°C`);
    sv('slRhPct', state.rhPct, 'slRhPctVal', `${state.rhPct}%`);
    sv('slSurfTemp1B', state.surfaceTempC, 'slSurfTemp1BVal', `${state.surfaceTempC}°C`);
    sv('slSurfRh1B', state.surfaceRhPct, 'slSurfRh1BVal', `${state.surfaceRhPct}%`);
    sv('slParcelAlt', state.parcelAltKm, 'slParcelAltVal', `${Number(state.parcelAltKm).toFixed(1)} km`);
    sv('slSurfTemp2A', state.surfaceTempC, 'slSurfTemp2AVal', `${state.surfaceTempC}°C`);
    sv('slSurfRh2A', state.surfaceRhPct, 'slSurfRh2AVal', `${state.surfaceRhPct}%`);
    sv('slElr', state.elrCPerKm, 'slElrVal', `${Number(state.elrCPerKm).toFixed(1)}°C/km`);
    sv('slForcedLift', state.forcedLiftKm, 'slForcedLiftVal', `${Number(state.forcedLiftKm).toFixed(1)} km`);
    sv('slHour', state.hourOfDay, 'slHourVal', fmtHour(state.hourOfDay));
    sv('slInvStr', state.inversionStrengthC, 'slInvStrVal', `${Number(state.inversionStrengthC).toFixed(1)}°C`);
    sv('slEmission', state.emissionIndex, 'slEmissionVal', `${Number(state.emissionIndex).toFixed(1)}×`);
    sv('slWindBasin', state.windSpeedMs, 'slWindBasinVal', `${Number(state.windSpeedMs).toFixed(1)} m/s`);
    const liftEl = document.getElementById('selLifting'); if (liftEl) liftEl.value = state.liftingMechanism;
    const fogEl = document.getElementById('selFogType'); if (fogEl) fogEl.value = state.fogType;
    const clEl = document.getElementById('selCloudGenus'); if (clEl) clEl.value = state.selectedCloudCode;
    renderLiftingCloudsInfo();
    document.querySelectorAll('[data-micro-mode]').forEach((b) => {
      const act = b.getAttribute('data-micro-mode') === state.microMode;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    const bergEl = document.getElementById('slBergeronT');
    if (bergEl) bergEl.disabled = state.microMode === 'warm';
    const curPrecip = classifyPrecipitationProfile({
      surfaceTempC: state.precipSurfaceT,
      warmLayerMaxC: state.precipWarmMaxT,
      warmLayerDepthKm: state.precipWarmDepthKm,
      updraftMs: state.precipUpdraftMs
    });
    document.querySelectorAll('[data-precip-preset]').forEach((b) => {
      const act = b.getAttribute('data-precip-preset') === curPrecip.id;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    sv('slBergeronT', state.bergeronTempC, 'slBergeronTVal', `${state.bergeronTempC}°C`);
    sv('slPrecipSurfT', state.precipSurfaceT, 'slPrecipSurfTVal', `${state.precipSurfaceT}°C`);
    sv('slPrecipWarmT', state.precipWarmMaxT, 'slPrecipWarmTVal', `${state.precipWarmMaxT}°C`);
    sv('slPrecipDepth', state.precipWarmDepthKm, 'slPrecipDepthVal', `${Number(state.precipWarmDepthKm).toFixed(1)} km`);
    sv('slPrecipUpdraft', state.precipUpdraftMs, 'slPrecipUpdraftVal', `${state.precipUpdraftMs} m/s`);
    document.querySelectorAll('[data-storm-stage]').forEach((b) => {
      const act = b.getAttribute('data-storm-stage') === state.stormStage;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    sv('slLightningDelay', state.lightningDelaySec, 'slLightningDelayVal', `${Number(state.lightningDelaySec).toFixed(1)} s`);
    sv('slWindShear', state.windShearMsPerKm, 'slWindShearVal', `${Number(state.windShearMsPerKm).toFixed(1)} m/s/km`);
    sv('slTornadoCape', state.tornadoCapeJKg, 'slTornadoCapeVal', `${state.tornadoCapeJKg} J/kg`);
    for (const id of ['chkShowSecondary', 'popShowSecondary']) {
      const el = document.getElementById(id); if (el) el.checked = Boolean(state.layers.showSecondaryLabels);
    }
    for (const id of ['chkShowMechBar', 'popShowMechBar']) {
      const el = document.getElementById(id); if (el) el.checked = Boolean(state.layers.showMechBar);
    }
    syncMechToggleBtn();
    syncAdvancedDisclosure();
    syncRangeSliderFills(document);
    if (quickBarEl && !quickWrapEl?.hidden) {
      quickBarEl.querySelectorAll('input[data-qq-key]').forEach((inp) => {
        const key = inp.getAttribute('data-qq-key');
        if (key && key in state) inp.value = String(state[key]);
        const valEl = document.getElementById(`qqv_${key}`);
        if (valEl) {
          if (key === 'tempC' || key === 'surfaceTempC') valEl.textContent = `${state[key]}°C`;
          else if (key === 'rhPct') valEl.textContent = `${state[key]}%`;
          else if (key === 'parcelAltKm' || key === 'forcedLiftKm') valEl.textContent = `${Number(state[key]).toFixed(1)} km`;
          else if (key === 'elrCPerKm') valEl.textContent = `${Number(state[key]).toFixed(1)}°C/km`;
          else if (key === 'hourOfDay') valEl.textContent = fmtHour(state[key]);
          else if (key === 'inversionStrengthC') valEl.textContent = `${Number(state[key]).toFixed(1)}°C`;
          else if (key === 'lightningDelaySec') valEl.textContent = `${Number(state[key]).toFixed(1)} s`;
          else if (key === 'windShearMsPerKm') valEl.textContent = `${Number(state[key]).toFixed(1)} m/s/km`;
          else if (key === 'tornadoCapeJKg') valEl.textContent = `${state[key]} J/kg`;
        }
      });
    }
  }

  function switchMode(mode) {
    state.activeMode = mode;
    document.querySelectorAll('.tab-btn[data-mode]').forEach((b) => b.setAttribute('aria-selected', b.getAttribute('data-mode') === mode ? 'true' : 'false'));
    const isCharts = mode === 'charts';
    if (panelStage) panelStage.hidden = isCharts && !state.splitActive;
    if (panelCharts) panelCharts.hidden = !isCharts && !state.splitActive;
    if (isCharts) stopLoop();
    else startLoop();
    renderSubViewBar();
    syncContextualSidebar();
    renderQuickControls();
    syncTip();
    invalidateMetrics();
    drawCurrent();
    updateHudAndReadouts();
  }

  function applyPatch(patch) {
    Object.assign(state, patch);
    autoExpandAdvancedIfModified(patch);
    syncControlsFromState();
    switchMode(state.activeMode);
    collapseSidebarOnMobile();
  }

  function renderMissionList() {
    const progressEl = document.getElementById('scMissionProgress');
    if (progressEl) progressEl.textContent = `ภารกิจสำเร็จ ${completedMissions.size}/${LAB_MISSIONS.length}`;
    const el = document.getElementById('scMissionList');
    if (!el) return;
    el.innerHTML = LAB_MISSIONS.map((m) => (
      `<button type="button" class="sc-mission-btn${completedMissions.has(m.id) ? ' is-done' : ''}" data-mission-id="${m.id}">
        <strong>${completedMissions.has(m.id) ? '[สำเร็จ] ' : ''}${m.titleTh}</strong>
        <small>${m.goalTh}</small>
      </button>`
    )).join('');
    el.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMissionId = btn.getAttribute('data-mission-id');
        missionAttempts = 0;
        missionHintViewed = false;
        clearMissionAssisted(LAB_KEY, activeMissionId);
        const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
        const hintEl = document.getElementById('scMissionHudHint');
        if (hintEl) hintEl.hidden = true;
        const explainEl = document.getElementById('scMissionHudExplain');
        if (explainEl) explainEl.hidden = true;
        if (m) {
          state.activeMode = m.solvePatch.activeMode;
          if (m.solvePatch.mode1SubView) state.mode1SubView = m.solvePatch.mode1SubView;
          if (m.solvePatch.mode2SubView) state.mode2SubView = m.solvePatch.mode2SubView;
          if (m.solvePatch.mode3SubView) state.mode3SubView = m.solvePatch.mode3SubView;
          if (m.solvePatch.mode4SubView) state.mode4SubView = m.solvePatch.mode4SubView;
          autoExpandAdvancedIfModified(m.solvePatch);
          syncMissionSolveLock();
          syncControlsFromState();
          switchMode(state.activeMode);
          collapseSidebarOnMobile();
        }
      });
    });
  }

  function renderScenarioList() {
    const el = document.getElementById('scScenarioList');
    if (!el) return;
    el.innerHTML = QUICK_SCENARIOS.map((sc) => (
      `<button type="button" class="sc-preset-btn" data-sc-id="${sc.id}">
        <strong>${sc.titleTh}</strong>
        <small>${sc.descTh}</small>
      </button>`
    )).join('');
    el.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = QUICK_SCENARIOS.find((x) => x.id === btn.getAttribute('data-sc-id'));
        if (sc) applyPatch(sc.patch);
      });
    });
  }

  const bindRange = (id, key) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      state[key] = Number(e.target.value);
      recordMissionAttempt();
      syncControlsFromState();
      drawCurrent();
      updateHudAndReadouts();
    });
  };
  bindRange('slTempC', 'tempC');
  bindRange('slRhPct', 'rhPct');
  bindRange('slSurfTemp1B', 'surfaceTempC');
  bindRange('slSurfRh1B', 'surfaceRhPct');
  bindRange('slParcelAlt', 'parcelAltKm');
  bindRange('slSurfTemp2A', 'surfaceTempC');
  bindRange('slSurfRh2A', 'surfaceRhPct');
  bindRange('slElr', 'elrCPerKm');
  bindRange('slForcedLift', 'forcedLiftKm');
  bindRange('slHour', 'hourOfDay');
  bindRange('slInvStr', 'inversionStrengthC');
  bindRange('slEmission', 'emissionIndex');
  bindRange('slWindBasin', 'windSpeedMs');
  bindRange('slBergeronT', 'bergeronTempC');
  bindRange('slPrecipSurfT', 'precipSurfaceT');
  bindRange('slPrecipWarmT', 'precipWarmMaxT');
  bindRange('slPrecipDepth', 'precipWarmDepthKm');
  bindRange('slPrecipUpdraft', 'precipUpdraftMs');
  bindRange('slLightningDelay', 'lightningDelaySec');
  bindRange('slWindShear', 'windShearMsPerKm');
  bindRange('slTornadoCape', 'tornadoCapeJKg');

  function renderLiftingCloudsInfo() {
    const chipsEl = document.getElementById('scLiftCloudsChips');
    const descEl = document.getElementById('scLiftCloudsDesc');
    const info = getLiftingMechanismInfo(state.liftingMechanism);
    if (descEl) descEl.textContent = info.cloudSummaryTh || info.descTh || '';
    if (!chipsEl) return;
    chipsEl.innerHTML = info.cloudObjs.map((cl) => (
      `<button type="button" class="sc-lift-cloud-chip${cl.code === state.selectedCloudCode ? ' is-active' : ''}" data-lift-cloud="${cl.code}" aria-pressed="${cl.code === state.selectedCloudCode}">${cl.code}</button>`
    )).join('');
    chipsEl.querySelectorAll('[data-lift-cloud]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedCloudCode = btn.getAttribute('data-lift-cloud');
        const clEl = document.getElementById('selCloudGenus');
        if (clEl) clEl.value = state.selectedCloudCode;
        recordMissionAttempt();
        renderLiftingCloudsInfo();
        drawCurrent();
        updateHudAndReadouts();
      });
    });
  }

  document.getElementById('selLifting')?.addEventListener('change', (e) => {
    state.liftingMechanism = e.target.value;
    const validClouds = getCloudsForLiftingMechanism(state.liftingMechanism);
    if (validClouds.length && !validClouds.includes(state.selectedCloudCode)) {
      state.selectedCloudCode = validClouds[0];
      const clEl = document.getElementById('selCloudGenus');
      if (clEl) clEl.value = state.selectedCloudCode;
    }
    recordMissionAttempt();
    syncAdvancedDisclosure();
    renderLiftingCloudsInfo();
    drawCurrent();
    updateHudAndReadouts();
  });
  document.getElementById('selFogType')?.addEventListener('change', (e) => {
    state.fogType = e.target.value;
    recordMissionAttempt();
    syncAdvancedDisclosure();
    drawCurrent();
    updateHudAndReadouts();
  });
  document.getElementById('selCloudGenus')?.addEventListener('change', (e) => {
    state.selectedCloudCode = e.target.value;
    recordMissionAttempt();
    renderLiftingCloudsInfo();
    drawCurrent();
    updateHudAndReadouts();
  });

  document.querySelectorAll('[data-micro-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      state.microMode = b.getAttribute('data-micro-mode');
      recordMissionAttempt();
      syncControlsFromState();
      drawCurrent();
      updateHudAndReadouts();
    });
  });

  document.querySelectorAll('[data-precip-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const presetKey = b.getAttribute('data-precip-preset');
      const p = PRECIP_PRESETS[presetKey];
      if (!p) return;
      Object.assign(state, p);
      recordMissionAttempt();
      autoExpandAdvancedIfModified(p);
      if (presetKey === 'sleet' || presetKey === 'freezing-rain') {
        const adv3B = document.querySelector('[data-param-subview="3B"] details');
        if (adv3B) adv3B.open = true;
      }
      syncControlsFromState();
      drawCurrent();
      updateHudAndReadouts();
    });
  });

  document.querySelectorAll('[data-storm-stage]').forEach((b) => {
    b.addEventListener('click', () => {
      state.stormStage = b.getAttribute('data-storm-stage');
      recordMissionAttempt();
      syncControlsFromState();
      drawCurrent();
      updateHudAndReadouts();
    });
  });

  const resetBtnMap = {
    btnResetCam1B: { adYawDeg: -16, adPitchDeg: 18, adZoom: 1.0 },
    btnResetCam2A: { stYawDeg: -12, stPitchDeg: 14, stZoom: 1.0 },
    btnResetCam2B: { invYawDeg: -18, invPitchDeg: 24, invZoom: 1.0 },
    btnResetCam4A: { tsYawDeg: -18, tsPitchDeg: 15, tsZoom: 1.0 },
    btnResetCam4B: { tnYawDeg: -20, tnPitchDeg: 14, tnZoom: 1.0 }
  };
  for (const [id, patch] of Object.entries(resetBtnMap)) {
    document.getElementById(id)?.addEventListener('click', () => {
      Object.assign(camera3d, patch);
      drawCurrent();
    });
  }

  for (const id of ['chkShowSecondary', 'popShowSecondary']) {
    document.getElementById(id)?.addEventListener('change', (e) => {
      state.layers.showSecondaryLabels = Boolean(e.target.checked);
      syncControlsFromState();
      drawCurrent();
    });
  }
  for (const id of ['chkShowMechBar', 'popShowMechBar']) {
    document.getElementById(id)?.addEventListener('change', (e) => {
      const nextOn = Boolean(e.target.checked);
      state.layers.showMechBar = nextOn;
      if (nextOn && activeMissionId) {
        activeMissionId = null;
        if (missionHud) missionHud.hidden = true;
      }
      syncControlsFromState();
      updateHudAndReadouts();
      invalidateMetrics();
      drawCurrent();
    });
  }

  document.querySelectorAll('.tab-btn[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => switchMode(btn.getAttribute('data-mode')));
  });
  document.querySelectorAll('.sc-sb-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-sb-tab');
      document.querySelectorAll('.sc-sb-tab').forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('.sc-sb-pane').forEach((p) => {
        p.hidden = p.getAttribute('data-sb-pane') !== target;
      });
    });
  });

  document.getElementById('ggColorModeBtn')?.addEventListener('click', () => {
    toggleColorMode?.();
    syncThemeColorMeta();
    invalidateMetrics();
    drawCurrent();
  });

  displayBtn?.addEventListener('click', () => {
    if (!displayPop) return;
    const willOpen = displayPop.hidden;
    displayPop.hidden = !willOpen;
    displayBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });
  document.getElementById('scDisplayCloseBtn')?.addEventListener('click', () => {
    if (displayPop) displayPop.hidden = true;
    displayBtn?.setAttribute('aria-expanded', 'false');
  });

  const exitSplitMode = () => {
    if (!state.splitActive) return;
    state.splitActive = false;
    document.body.classList.remove('sc-split-active');
    splitBtn?.setAttribute('aria-pressed', 'false');
    if (panelCharts) panelCharts.hidden = state.activeMode !== 'charts';
    if (panelStage) panelStage.hidden = state.activeMode === 'charts';
    syncTip();
    invalidateMetrics();
    drawCurrent();
    updateHudAndReadouts();
  };

  splitBtn?.addEventListener('click', () => {
    state.splitActive = !state.splitActive;
    document.body.classList.toggle('sc-split-active', state.splitActive);
    splitBtn.setAttribute('aria-pressed', state.splitActive ? 'true' : 'false');
    if (state.splitActive && document.body.classList.contains('gg-sidebar-open')) {
      document.getElementById('ggSidebarCloseBtn')?.click();
    }
    if (panelCharts) panelCharts.hidden = !state.splitActive && state.activeMode !== 'charts';
    if (panelStage) panelStage.hidden = !state.splitActive && state.activeMode === 'charts';
    syncTip();
    invalidateMetrics();
    drawCurrent();
    updateHudAndReadouts();
  });

  document.getElementById('ggSidebarToggleBtn')?.addEventListener('click', () => {
    if (state.splitActive && window.innerWidth < 1440 && !document.body.classList.contains('gg-sidebar-open')) {
      // Wait a tick for aurora-sidebar toggle class to settle, or exit split proactively
      exitSplitMode();
    }
  });
  if (typeof MutationObserver === 'function') {
    const sbMo = new MutationObserver(() => {
      if (state.splitActive && window.innerWidth < 1440 && document.body.classList.contains('gg-sidebar-open')) {
        exitSplitMode();
      }
    });
    sbMo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  const narrowSplitMq = window.matchMedia?.('(max-width: 1099px)');
  const enforceSplitViewportGuard = () => {
    if ((narrowSplitMq ? narrowSplitMq.matches : window.innerWidth < 1100) && state.splitActive) {
      exitSplitMode();
    }
  };
  narrowSplitMq?.addEventListener?.('change', enforceSplitViewportGuard);
  if (typeof MutationObserver === 'function' && sidebarEl) {
    const syncSheetAria = () => {
      const open = sidebarEl.classList.contains('is-open');
      quickToggleBtn?.setAttribute('aria-expanded', String(open));
      chartsSheetBtn?.setAttribute('aria-expanded', String(open));
    };
    const sheetMo = new MutationObserver(syncSheetAria);
    sheetMo.observe(sidebarEl, { attributes: true, attributeFilter: ['class'] });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && displayPop && !displayPop.hidden) {
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (displayPop && !displayPop.hidden && !displayPop.contains(e.target) && !displayBtn?.contains(e.target)) {
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  document.getElementById('scMechCloseBtn')?.addEventListener('click', () => {
    state.layers.showMechBar = false;
    syncControlsFromState();
    updateHudAndReadouts();
    invalidateMetrics();
    drawCurrent();
  });

  document.getElementById('scMissionHudCloseBtn')?.addEventListener('click', () => {
    activeMissionId = null;
    if (missionHud) missionHud.hidden = true;
    updateHudAndReadouts();
    invalidateMetrics();
    drawCurrent();
  });
  document.getElementById('scMissionHintBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    const hEl = document.getElementById('scMissionHudHint');
    missionHintViewed = true;
    syncMissionSolveLock();
    if (m && hEl) { hEl.textContent = m.hintTh; hEl.hidden = false; invalidateMetrics(); drawCurrent(); }
  });
  document.getElementById('scMissionSolveBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    if (!m || !canUnlockMissionSolve({ attempts: missionAttempts, hintViewed: missionHintViewed })) return;
    const curEval = evaluateMission(activeMissionId, state);
    if (!curEval?.completed) markMissionAssisted(LAB_KEY, m.id);
    applyPatch(m.solvePatch);
    const explainEl = document.getElementById('scMissionHudExplain');
    if (explainEl && m.solveExplanationTh) {
      explainEl.textContent = m.solveExplanationTh;
      explainEl.hidden = false;
    }
  });

  document.getElementById('scTipCloseBtn')?.addEventListener('click', () => {
    try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ }
    if (tipEl) tipEl.hidden = true;
  });

  playBtn?.addEventListener('click', () => {
    const willPlay = !state.playing;
    setPlaying(willPlay);
    if (willPlay) recordSimInteract(LAB_KEY, 'run');
  });
  speedBtn?.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
  });
  document.getElementById('scResetBtn')?.addEventListener('click', () => {
    setPlaying(false);
    const keepMode = state.activeMode;
    const keepSub = {
      mode1SubView: state.mode1SubView,
      mode2SubView: state.mode2SubView,
      mode3SubView: state.mode3SubView,
      mode4SubView: state.mode4SubView
    };
    Object.assign(state, structuredClone(DEFAULT_STATE), { activeMode: keepMode }, keepSub);
    Object.assign(state.layers, getDefaultLayerVisibility(window.innerWidth, window.innerHeight));
    state.layers.showMechBar = window.innerWidth >= 1100 && window.innerHeight > 540;
    Object.assign(camera3d, defaultCam());
    simTimeSec = 0;
    activeMissionId = null;
    clearMissionAssisted(LAB_KEY);
    if (missionHud) missionHud.hidden = true;
    if (speedBtn) speedBtn.textContent = '1×';
    syncControlsFromState();
    switchMode(state.activeMode);
  });

  const guideDialog = document.getElementById('guideDialog');
  document.getElementById('openGuideBtn')?.addEventListener('click', () => guideDialog?.showModal?.());
  document.getElementById('closeGuideBtn')?.addEventListener('click', () => guideDialog?.close?.());

  // Canvas interactions: 3A cloud hit-testing + 3D orbit drag/wheel/keyboard
  if (canvas) {
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      if (isOrbitActive()) canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const keys = orbitKeys();
      if (!dragging || !keys) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 2 && !moved) {
        moved = true;
        try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ }
        if (tipEl) tipEl.hidden = true;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      camera3d[keys[0]] -= dx * 0.45;
      camera3d[keys[1]] = Math.max(4, Math.min(68, camera3d[keys[1]] + dy * 0.35));
      drawCurrent();
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (!moved && currentSubViewKey() === '3A') {
        const rect = canvas.getBoundingClientRect();
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const hit = getLastCloudHitboxes().find((b) => Math.hypot(lx - b.x, ly - b.y) <= b.r);
        if (hit) {
          state.selectedCloudCode = hit.code;
          syncControlsFromState();
          drawCurrent();
          updateHudAndReadouts();
        }
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', () => { dragging = false; });
    canvas.addEventListener('wheel', (e) => {
      const keys = orbitKeys();
      if (!keys) return;
      e.preventDefault();
      camera3d[keys[2]] = Math.max(0.7, Math.min(1.8, camera3d[keys[2]] + (e.deltaY > 0 ? -0.08 : 0.08)));
      drawCurrent();
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const keys = orbitKeys();
      if (!keys) return;
      let handled = true;
      if (e.key === 'ArrowLeft') camera3d[keys[0]] += 6;
      else if (e.key === 'ArrowRight') camera3d[keys[0]] -= 6;
      else if (e.key === 'ArrowUp') camera3d[keys[1]] = Math.min(68, camera3d[keys[1]] + 5);
      else if (e.key === 'ArrowDown') camera3d[keys[1]] = Math.max(4, camera3d[keys[1]] - 5);
      else if (e.key === '+' || e.key === '=') camera3d[keys[2]] = Math.min(1.8, camera3d[keys[2]] + 0.08);
      else if (e.key === '-' || e.key === '_') camera3d[keys[2]] = Math.max(0.7, camera3d[keys[2]] - 0.08);
      else handled = false;
      if (handled) {
        e.preventDefault();
        drawCurrent();
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (state.playing) startLoop();
  });

  window.addEventListener('resize', () => {
    enforceSplitViewportGuard();
    syncMechToggleBtn();
    invalidateMetrics();
    drawCurrent();
    updateHudAndReadouts();
  });

  onWebGLContextChange((ev) => {
  if (ev === 'restored') drawCurrent();
});
registerDprSettleCallback(() => drawCurrent());
window.addEventListener('pagehide', () => {
    stopLoop();
    disposeStabilityDioramaEngine();
    disposeGlobeEngine();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* ignore */ });
  }

  const scBridgeParsed = parseSimBridgeParams(window.location.search || '', SC_BRIDGE_SCHEMA);
  if (scBridgeParsed.isEmbed) document.documentElement.classList.add('gg-embed-mode');
  if (scBridgeParsed.patch.activeMode) state.activeMode = scBridgeParsed.patch.activeMode;
  for (const [k, v] of Object.entries(scBridgeParsed.patch)) {
    if (k !== 'viewMode' && k !== 'g' && k !== 'activeMode' && k in state) state[k] = v;
  }

  function bindCopyQuizLinkButton(btnId, buildUrlFn) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const url = buildUrlFn();
      const ok = await copyTextToClipboard(url);
      const span = btn.querySelector('span');
      const prev = span ? span.textContent : '';
      if (span) span.textContent = ok ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกไม่สำเร็จ';
      btn.setAttribute('data-copied', ok ? '1' : '0');
      window.setTimeout(() => {
        if (span) span.textContent = prev || 'คัดลอกลิงก์ฝังข้อสอบ';
        btn.removeAttribute('data-copied');
      }, 1800);
    });
  }
  function updateEmbedOpenFullHref(btnId) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const isEmbed = document.documentElement.classList.contains('gg-embed-mode');
    btn.hidden = !isEmbed;
    if (isEmbed) btn.href = stripEmbedParam(window.location.href);
  }

  bindCopyQuizLinkButton('scCopyQuizLinkBtn', () => buildQuizEmbedUrl(window.location.href, { mode: state.activeMode, sub: state[`${state.activeMode}SubView`] || '', selectedCloudCode: state.selectedCloudCode, fogType: state.fogType, stormStage: state.stormStage }));
  updateEmbedOpenFullHref('scEmbedOpenFullBtn');
  const scBridge = initBridgeMessenger({
    labSlug: LAB_KEY,
    onTheme({ colorMode }) {
      if (colorMode === 'light' || colorMode === 'dark') {
        document.documentElement.setAttribute('data-color-mode', colorMode);
        document.documentElement.classList.toggle('dark', colorMode === 'dark');
        drawCurrent();
      }
    }
  });
  renderMissionList();
  renderScenarioList();
  syncControlsFromState();
  updateHudAndReadouts();
  switchMode(state.activeMode);
  scBridge.notifyReady(state.activeMode);
  renderOfflineStaticMath(document);
  window.__scExportDiagramPng = () => {
    const isDarkWas = isDarkMode();
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-color-mode', 'light');
    invalidateMetrics();
    drawCurrent();
    const url = canvas ? canvas.toDataURL('image/png') : '';
    document.documentElement.classList.toggle('dark', isDarkWas);
    document.documentElement.setAttribute('data-color-mode', isDarkWas ? 'dark' : 'light');
    invalidateMetrics();
    drawCurrent();
    return url;
  };
  document.fonts?.ready?.then(() => drawCurrent()).catch(() => {});
  window.addEventListener('gg-fonts-ready', () => drawCurrent(), { once: true });
}
