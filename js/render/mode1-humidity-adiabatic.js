/**
 * Mode 1 Renderer — 1A: Saturation Vapor Pressure & Dew Point Chamber | 1B: 3D Adiabatic Parcel & LCL
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO Emoji.
 */

import { computeHumidityState, computeAdiabaticAscent, computeSaturationVaporPressureHpa } from '../core/physics-humidity-adiabatic.js?v=2';
import { getCleanLabelColors, flushCleanLabels, drawSoftCloudBank } from './backdrop.js?v=2';
import { renderAdiabaticParcelDiorama3D } from '../../share/realworld/stability-diorama-engine.js?v=10';

const VAPOR_N = 64;
const vaporSeed = new Float32Array(VAPOR_N * 2);
for (let i = 0; i < VAPOR_N; i += 1) {
  vaporSeed[i * 2] = (i * 0.6180339887) % 1;
  vaporSeed[i * 2 + 1] = (i * 0.7548776662) % 1;
}

function render1AHumidityChamber(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const hum = computeHumidityState({ tempC: state.tempC, rhPct: state.rhPct });
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.3;

  const chBox = narrow
    ? { x: x + 16, y: y + 26, w: w - 32, h: Math.max(120, h * 0.56) }
    : { x: x + 24, y: y + 32, w: w * 0.52, h: Math.max(150, h - 68) };
  const curveBox = narrow
    ? { x: x + 16, y: chBox.y + chBox.h + 26, w: w - 32, h: Math.max(76, h - chBox.h - 68) }
    : { x: chBox.x + chBox.w + 26, y: y + 32, w: x + w - (chBox.x + chBox.w + 50), h: Math.max(150, h - 68) };

  // Left: Glass saturation chamber with water pool & Halton Float32Array vapor molecules
  const waterY = chBox.y + chBox.h * 0.76;
  const wg = ctx.createLinearGradient(0, waterY, 0, chBox.y + chBox.h);
  wg.addColorStop(0, isDark ? '#0ea5e9' : '#38bdf8');
  wg.addColorStop(1, isDark ? '#082f49' : '#0369a1');
  ctx.fillStyle = wg;
  ctx.fillRect(chBox.x + 2, waterY, chBox.w - 4, chBox.y + chBox.h - waterY - 2);

  // Subtle specular glass highlight
  const gg = ctx.createLinearGradient(chBox.x, 0, chBox.x + 20, 0);
  gg.addColorStop(0, isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.45)');
  gg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gg;
  ctx.fillRect(chBox.x + 2, chBox.y + 2, 18, chBox.h - 4);

  // Active vapor molecules scale with eHpa
  const nActive = Math.max(10, Math.round((hum.rhPct / 100) * VAPOR_N));
  for (let i = 0; i < nActive; i += 1) {
    const px = chBox.x + 12 + ((vaporSeed[i * 2] + Math.sin(anim * 1.4 + i) * 0.04 + 1) % 1) * (chBox.w - 24);
    const py = chBox.y + 16 + ((vaporSeed[i * 2 + 1] + anim * (0.14 + (hum.tempC / 60) * 0.22)) % 1) * (waterY - chBox.y - 24);
    ctx.fillStyle = hum.isSaturated ? '#38bdf8' : '#7dd3fc';
    ctx.beginPath();
    ctx.arc(px, py, hum.isSaturated ? 3.8 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // CCN condensation droplets when saturated (RH >= 99.5%)
  if (hum.isSaturated) {
    const nDrops = 14;
    for (let i = 0; i < nDrops; i += 1) {
      const dx = chBox.x + 24 + ((i * 0.6180339887) % 1) * (chBox.w - 48);
      const dy = chBox.y + 24 + ((i * 0.7548776662) % 1) * (waterY - chBox.y - 54);
      ctx.fillStyle = isDark ? 'rgba(224,242,254,0.88)' : 'rgba(2,132,199,0.72)';
      ctx.beginPath();
      ctx.arc(dx, dy, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
    drawSoftCloudBank(ctx, chBox.x + chBox.w * 0.5, chBox.y + 58, chBox.w * 0.56, 46, isDark, 0.72);
  }

  // Chamber outline
  ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.52)' : 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(chBox.x, chBox.y, chBox.w, chBox.h);

  // Right: Magnus saturation curve e_s(T) with live (T, e) & Td horizontal projection
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.52)' : 'rgba(248,250,252,0.78)';
  ctx.fillRect(curveBox.x, curveBox.y, curveBox.w, curveBox.h);
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(curveBox.x, curveBox.y, curveBox.w, curveBox.h);

  const pxOfT = (t) => curveBox.x + 28 + ((t + 10) / 60) * (curveBox.w - 40);
  const pyOfE = (e) => curveBox.y + curveBox.h - 22 - (Math.min(130, e) / 130) * (curveBox.h - 38);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let t = -10; t <= 48; t += 2) {
    const px = pxOfT(t);
    const py = pyOfE(computeSaturationVaporPressureHpa(t));
    if (t === -10) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  const curX = pxOfT(hum.tempC);
  const curY = pyOfE(hum.eHpa);
  const tdX = pxOfT(hum.dewPointC);
  // Horizontal dashed line showing cooling at constant e to reach dew point Td
  ctx.save();
  ctx.strokeStyle = '#fbbf24';
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(curX, curY); ctx.lineTo(tdX, curY); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.arc(curX, curY, 5.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.arc(tdX, curY, 4.2, 0, Math.PI * 2); ctx.fill();

  const queue = [
    { text: `ความชื้นสัมพัทธ์ ${hum.rhPct}% • T = ${hum.tempC}°C • Td = ${hum.dewPointC}°C • LCL ≈ ${hum.lclKm} km`, sx: x + w * 0.5, sy: y + 14, priority: 1, opts: { fontSize: narrow ? 9.2 : 11.4, tier: 'primary' } },
    { text: `e = ${hum.eHpa} hPa / eₛ = ${hum.esHpa} hPa`, sx: chBox.x + chBox.w * 0.5, sy: waterY + 20, priority: 1, opts: { color: '#f8fafc', haloColor: 'rgba(6,11,25,0.85)', fontSize: 10.2, tier: 'primary' } },
    { text: 'เส้นโค้ง Magnus eₛ(T)', sx: curveBox.x + curveBox.w * 0.5, sy: curveBox.y + 12, priority: 1, opts: { fontSize: 10, tier: 'primary' } },
    { text: 'Td', sx: tdX, sy: curY - 11, priority: 1, opts: { color: isDark ? '#fde047' : '#b45309', fontSize: 9.5, weight: '700', tier: 'primary' } }
  ];
  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 4, dropSecondary: narrow });
  return { hum, droppedLabels: 0, pillRects: 0 };
}

function render1BAdiabaticParcel(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const ad = computeAdiabaticAscent(state);
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.2;

  const dioRect = { x: x + 6, y: y + 20, w: w - 12, h: Math.max(100, h - 38) };
  const dio = renderAdiabaticParcelDiorama3D(ctx, dioRect, ad, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });
  if (dio.rendered) {
    const a = dio.anchors;
    const queue = [
      { text: `ก้อนอากาศสูง ${ad.parcelAltKm} km • Tก้อน ${ad.parcelTempC}°C • V/V₀ = ${ad.volumeRatio}× (${ad.isSaturated ? 'SALR' : 'DALR'})`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 9.0 : 11.2, tier: 'primary' } },
      { text: `LCL ${ad.lclKm} km`, sx: a.lcl.sx, sy: a.lcl.sy, priority: 1, opts: { color: isDark ? '#7dd3fc' : '#0369a1', fontSize: 10, weight: '600', align: 'left', tier: 'primary' } },
      { text: `${ad.parcelTempC}°C`, sx: a.parcel.sx + 22, sy: a.parcel.sy, priority: 1, opts: { color: ad.isSaturated ? '#38bdf8' : '#fb923c', fontSize: 10.5, weight: '700', align: 'left', tier: 'primary' } }
    ];
    if (ad.parcelAltKm >= ad.lclKm - 0.1 && a.cloudTop?.visible) {
      queue.push({ text: 'ฐานเมฆควบแน่น', sx: a.cloudTop.sx, sy: a.cloudTop.sy, priority: 2, opts: { fontSize: 9.5, tier: 'secondary' } });
    }
    flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 5, dropSecondary: narrow });
    return { ad, droppedLabels: 0, pillRects: 0 };
  }

  // Graceful Node 2D fallback
  const groundY = y + h * 0.84;
  const topY = y + 36;
  const lclY = groundY - (ad.lclKm / 6.0) * (groundY - topY);
  const pY = groundY - (ad.parcelAltKm / 6.0) * (groundY - topY);
  ctx.strokeStyle = '#38bdf8';
  ctx.beginPath(); ctx.moveTo(x + 24, lclY); ctx.lineTo(x + w - 24, lclY); ctx.stroke();
  if (ad.isSaturated) drawSoftCloudBank(ctx, x + w * 0.5, lclY, 120, 48, isDark, 0.8);
  ctx.fillStyle = ad.isSaturated ? '#38bdf8' : '#f59e0b';
  ctx.beginPath(); ctx.arc(x + w * 0.5, pY, 16 * Math.min(1.5, Math.cbrt(ad.volumeRatio)), 0, Math.PI * 2); ctx.fill();
  flushCleanLabels(ctx, [
    { text: `LCL ${ad.lclKm} km • Tก้อน ${ad.parcelTempC}°C (${ad.isSaturated ? 'SALR' : 'DALR'})`, sx: x + w * 0.5, sy: y + 14, priority: 1, opts: { fontSize: 11, tier: 'primary' } }
  ], { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 4 });
  return { ad, droppedLabels: 0, pillRects: 0 };
}

export function renderMode1HumidityAdiabatic(ctx, stageRect, state, timeSec, opts = {}) {
  if (state.mode1SubView === '1B') {
    return render1BAdiabaticParcel(ctx, stageRect, state, timeSec, opts);
  }
  return render1AHumidityChamber(ctx, stageRect, state, timeSec, opts);
}
