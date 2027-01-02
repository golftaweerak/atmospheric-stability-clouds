/**
 * Mode 1 Renderer — 1A: Saturation Vapor Pressure & Dew Point Chamber | 1B: 3D Adiabatic Parcel & LCL
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO Emoji.
 */

import { computeHumidityState, computeAdiabaticAscent, computeSaturationVaporPressureHpa } from '../core/physics-humidity-adiabatic.js?v=47';
import { getCleanLabelColors, flushCleanLabels, drawSoftCloudBank, getSoftCloudStamp } from './backdrop.js?v=47';
import { renderAdiabaticParcelDiorama3D } from '../../share/realworld/stability-diorama-engine.js?v=13';

const VAPOR_N = 64;
const vaporSeed = new Float32Array(VAPOR_N * 2);
for (let i = 0; i < VAPOR_N; i += 1) {
  vaporSeed[i * 2] = (i * 0.6180339887) % 1;
  vaporSeed[i * 2 + 1] = (i * 0.7548776662) % 1;
}

function drawSpecularBead(ctx, x, y, r, isDark) {
  // Contact shadow
  ctx.fillStyle = isDark ? 'rgba(2,6,23,0.42)' : 'rgba(15,23,42,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + r * 0.85, r * 0.85, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  // Translucent shaded water bead
  const bg = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.12, x, y, r);
  bg.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  bg.addColorStop(0.28, 'rgba(186,230,253,0.88)');
  bg.addColorStop(0.75, 'rgba(14,165,233,0.72)');
  bg.addColorStop(1.0, 'rgba(3,105,161,0.85)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // Crisp top-left specular glint
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.beginPath();
  ctx.arc(x - r * 0.30, y - r * 0.30, Math.max(1.0, r * 0.24), 0, Math.PI * 2);
  ctx.fill();
}

function render1AHumidityChamber(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const stamp = getSoftCloudStamp();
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

  // Left: Realistic scientific glass vessel with brushed chilled mirror plate & water pool
  const wallBg = ctx.createLinearGradient(chBox.x, chBox.y, chBox.x + chBox.w, chBox.y + chBox.h);
  if (isDark) {
    wallBg.addColorStop(0.0, 'rgba(15,23,42,0.72)');
    wallBg.addColorStop(0.5, 'rgba(12,42,68,0.52)');
    wallBg.addColorStop(1.0, 'rgba(8,22,40,0.78)');
  } else {
    wallBg.addColorStop(0.0, 'rgba(241,245,249,0.92)');
    wallBg.addColorStop(0.5, 'rgba(224,242,254,0.72)');
    wallBg.addColorStop(1.0, 'rgba(203,213,225,0.68)');
  }
  ctx.fillStyle = wallBg;
  ctx.fillRect(chBox.x, chBox.y, chBox.w, chBox.h);

  // Chilled vertical mirror/condensation plate on right interior wall
  const plateW = Math.min(26, chBox.w * 0.09);
  const plateX = chBox.x + chBox.w - plateW - 8;
  const plateGrad = ctx.createLinearGradient(plateX, 0, plateX + plateW, 0);
  plateGrad.addColorStop(0.0, isDark ? '#334155' : '#94a3b8');
  plateGrad.addColorStop(0.45, isDark ? '#94a3b8' : '#e2e8f0');
  plateGrad.addColorStop(1.0, isDark ? '#1e293b' : '#64748b');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(plateX, chBox.y + 12, plateW, chBox.h * 0.68);

  const waterY = chBox.y + chBox.h * 0.76;
  const wg = ctx.createLinearGradient(0, waterY, 0, chBox.y + chBox.h);
  wg.addColorStop(0, isDark ? '#0ea5e9' : '#38bdf8');
  wg.addColorStop(1, isDark ? '#082f49' : '#0369a1');
  ctx.fillStyle = wg;
  ctx.fillRect(chBox.x + 2, waterY, chBox.w - 4, chBox.y + chBox.h - waterY - 2);

  // Shimmering water meniscus highlight line
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(186,230,253,0.68)' : 'rgba(255,255,255,0.86)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const wx = chBox.x + 4 + (i / 24) * (chBox.w - 8);
    const wy = waterY + Math.sin(i * 0.65 + anim * 2.2) * 1.8;
    if (i === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
  }
  ctx.stroke();
  ctx.restore();

  // Subtle multi-pass glass cylinder rim reflections
  const gg = ctx.createLinearGradient(chBox.x, 0, chBox.x + 24, 0);
  gg.addColorStop(0, isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.62)');
  gg.addColorStop(0.55, isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.18)');
  gg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gg;
  ctx.fillRect(chBox.x + 2, chBox.y + 2, 24, chBox.h - 4);

  // Progressive soft saturation mist as RH approaches 100%
  if (hum.rhPct >= 86) {
    const mistAlpha = Math.min(0.68, ((hum.rhPct - 86) / 14) * 0.65);
    if (stamp && typeof ctx.drawImage === 'function') {
      ctx.save();
      for (let i = 0; i < 8; i += 1) {
        const mx = chBox.x + 36 + ((i * 0.618) % 1) * (chBox.w - 90);
        const my = chBox.y + 32 + ((i * 0.382) % 1) * (waterY - chBox.y - 60);
        ctx.globalAlpha = mistAlpha * (0.45 + (i % 3) * 0.14);
        ctx.drawImage(stamp, mx - 48, my - 26, 96, 52);
      }
      ctx.restore();
    }
  }

  // Active Halton-distributed vapor molecules scale with RH
  const nActive = Math.max(10, Math.round((hum.rhPct / 100) * VAPOR_N));
  for (let i = 0; i < nActive; i += 1) {
    const px = chBox.x + 16 + ((vaporSeed[i * 2] + Math.sin(anim * 1.4 + i) * 0.04 + 1) % 1) * (plateX - chBox.x - 24);
    const py = chBox.y + 18 + ((vaporSeed[i * 2 + 1] + anim * (0.14 + (hum.tempC / 60) * 0.22)) % 1) * (waterY - chBox.y - 26);
    ctx.fillStyle = hum.isSaturated ? 'rgba(186,230,253,0.92)' : 'rgba(125,211,252,0.82)';
    ctx.beginPath();
    ctx.arc(px, py, hum.isSaturated ? 3.2 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Realistic 3D-shaded specular dew beads on chilled mirror plate & front glass when T <= Td (RH >= 98%)
  if (hum.isSaturated || hum.rhPct >= 97) {
    for (let i = 0; i < 9; i += 1) {
      const bx = plateX + 4 + ((i * 0.618) % 1) * Math.max(6, plateW - 8);
      const by = chBox.y + 24 + (i / 8) * (chBox.h * 0.56);
      drawSpecularBead(ctx, bx, by, 3.6 + (i % 3) * 1.2, isDark);
    }
    for (let i = 0; i < 6; i += 1) {
      const bx = chBox.x + 32 + ((i * 0.53) % 1) * (plateX - chBox.x - 64);
      const by = chBox.y + 30 + ((i * 0.71) % 1) * (waterY - chBox.y - 68);
      drawSpecularBead(ctx, bx, by, 4.4 + (i % 2) * 1.3, isDark);
    }
    drawSoftCloudBank(ctx, chBox.x + chBox.w * 0.45, chBox.y + 52, chBox.w * 0.48, 36, isDark, 0.52);
  }

  // Chamber outline
  ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.56)' : 'rgba(15,23,42,0.48)';
  ctx.lineWidth = 2;
  ctx.strokeRect(chBox.x, chBox.y, chBox.w, chBox.h);

  // Right: Magnus saturation curve e_s(T) with live (T, e), Td arrow & vapor deficit
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.58)' : 'rgba(248,250,252,0.84)';
  ctx.fillRect(curveBox.x, curveBox.y, curveBox.w, curveBox.h);

  const mPlot = {
    x: curveBox.x + 30,
    y: curveBox.y + 20,
    w: Math.max(40, curveBox.w - 44),
    h: Math.max(40, curveBox.h - 44)
  };
  const pxOfT = (t) => mPlot.x + ((t + 10) / 60) * mPlot.w;
  const pyOfE = (e) => mPlot.y + mPlot.h - (Math.min(130, e) / 130) * mPlot.h;

  const curX = pxOfT(hum.tempC);
  const curY = pyOfE(hum.eHpa);
  const satY = pyOfE(hum.esHpa);
  const tdX = pxOfT(hum.dewPointC);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(mPlot.x, mPlot.y);
  ctx.lineTo(mPlot.x + mPlot.w, mPlot.y);
  ctx.lineTo(mPlot.x + mPlot.w, mPlot.y + mPlot.h);
  ctx.lineTo(mPlot.x, mPlot.y + mPlot.h);
  ctx.closePath();
  ctx.clip();

  // Subtle horizontal gridlines
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.10)';
  ctx.lineWidth = 0.8;
  for (const eTick of [30, 60, 90, 120]) {
    const gy = pyOfE(eTick);
    ctx.beginPath(); ctx.moveTo(mPlot.x, gy); ctx.lineTo(mPlot.x + mPlot.w, gy); ctx.stroke();
  }

  // Shaded supersaturation zone above Magnus curve
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(56,189,248,0.12)' : 'rgba(2,132,199,0.10)';
  ctx.beginPath();
  ctx.moveTo(pxOfT(-10), pyOfE(130));
  ctx.lineTo(pxOfT(48), pyOfE(130));
  for (let t = 48; t >= -10; t -= 2) {
    ctx.lineTo(pxOfT(t), pyOfE(computeSaturationVaporPressureHpa(t)));
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let t = -10; t <= 48; t += 2) {
    const px = pxOfT(t);
    const py = pyOfE(computeSaturationVaporPressureHpa(t));
    if (t === -10) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Vertical vapor-pressure deficit (es - e) segment
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(248,113,113,0.68)' : 'rgba(220,38,38,0.62)';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(curX, curY); ctx.lineTo(curX, satY); ctx.stroke();
  ctx.restore();

  // Horizontal dashed cooling line T -> Td at constant e
  ctx.save();
  ctx.strokeStyle = '#fbbf24';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(curX, curY); ctx.lineTo(tdX, curY); ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.arc(curX, curY, 5.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.arc(tdX, curY, 4.4, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(curveBox.x, curveBox.y, curveBox.w, curveBox.h);

  // Numeric X/Y ticks on stage-side Magnus mini-plot
  ctx.save();
  ctx.font = '600 8.5px Sarabun, sans-serif';
  ctx.fillStyle = isDark ? '#94a3b8' : '#334155';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const eTick of [30, 60, 90, 120]) {
    ctx.fillText(`${eTick}`, mPlot.x - 4, pyOfE(eTick));
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tTick of [0, 20, 40]) {
    ctx.fillText(`${tTick}°`, pxOfT(tTick), mPlot.y + mPlot.h + 2);
  }
  ctx.restore();

  const tdClampedY = Math.max(mPlot.y + 8, Math.min(mPlot.y + mPlot.h - 8, curY - 11));
  const tdLabel = tdX < mPlot.x + 4
    ? {
        text: `← Td (${hum.dewPointC}°C)`,
        sx: mPlot.x + 6,
        sy: tdClampedY,
        priority: 1,
        opts: { color: isDark ? '#fde047' : '#b45309', fontSize: 9.5, weight: '700', align: 'left', tier: 'primary' }
      }
    : {
        text: 'Td',
        sx: Math.max(mPlot.x + 8, Math.min(mPlot.x + mPlot.w - 8, tdX)),
        sy: tdClampedY,
        priority: 1,
        opts: { color: isDark ? '#fde047' : '#b45309', fontSize: 9.5, weight: '700', tier: 'primary' }
      };

  const queue = [
    { text: `ความชื้นสัมพัทธ์ ${hum.rhPct}% • T = ${hum.tempC}°C • Td = ${hum.dewPointC}°C • LCL ≈ ${hum.lclKm} km`, sx: x + w * 0.5, sy: y + 14, priority: 1, opts: { fontSize: narrow ? 9.2 : 11.4, tier: 'primary' } },
    { text: `e = ${hum.eHpa} hPa / eₛ = ${hum.esHpa} hPa`, sx: chBox.x + chBox.w * 0.5, sy: waterY + 20, priority: 1, opts: { color: '#f8fafc', haloColor: 'rgba(6,11,25,0.85)', fontSize: 10.2, tier: 'primary' } },
    { text: 'แผ่นกระจกเย็น', sx: chBox.x + chBox.w - 10, sy: chBox.y + 12, priority: 2, opts: { fontSize: 8.4, align: 'right', tier: 'secondary' } },
    { text: 'เส้นโค้ง Magnus eₛ(T)', sx: curveBox.x + curveBox.w * 0.5, sy: curveBox.y + 12, priority: 1, opts: { fontSize: 10, tier: 'primary' } },
    tdLabel,
    {
      text: 'T',
      sx: Math.abs(curX - tdX) < 18
        ? Math.min(mPlot.x + mPlot.w - 8, curX + 10)
        : Math.max(mPlot.x + 8, Math.min(mPlot.x + mPlot.w - 8, curX)),
      sy: tdClampedY,
      priority: 1,
      opts: { fontSize: 9.8, color: '#f97316', align: Math.abs(curX - tdX) < 18 ? 'left' : 'center', tier: 'primary' }
    }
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
  const dio = opts.preferDiagram2D ? { rendered: false } : renderAdiabaticParcelDiorama3D(ctx, dioRect, ad, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });
  if (dio.rendered) {
    const a = dio.anchors;
    const queue = [
      { text: `ก้อนอากาศสูง ${ad.parcelAltKm} km • T ก้อนอากาศ ${ad.parcelTempC}°C • V/V₀ = ${ad.volumeRatio}× (${ad.isSaturated ? 'SALR' : 'DALR'})`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 9.0 : 11.2, tier: 'primary' } },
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
    { text: `LCL ${ad.lclKm} km • T ก้อนอากาศ ${ad.parcelTempC}°C (${ad.isSaturated ? 'SALR' : 'DALR'})`, sx: x + w * 0.5, sy: y + 14, priority: 1, opts: { fontSize: 11, tier: 'primary' } }
  ], { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 4 });
  return { ad, droppedLabels: 0, pillRects: 0 };
}

export function renderMode1HumidityAdiabatic(ctx, stageRect, state, timeSec, opts = {}) {
  if (state.mode1SubView === '1B') {
    return render1BAdiabaticParcel(ctx, stageRect, state, timeSec, opts);
  }
  return render1AHumidityChamber(ctx, stageRect, state, timeSec, opts);
}
