/**
 * Mode 2 Renderer — 2A: 4 Stability Regimes + Live T-z CAPE/CIN Sounding | 2B: 3D Inversion Basin & PM2.5
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO Emoji.
 */

import { computeStabilityProfile, computeInversionPm25State } from '../core/physics-stability-inversion.js?v=47';
import { getCleanLabelColors, flushCleanLabels, drawSoftCloudBank } from './backdrop.js?v=47';
import { renderStabilityParcelDiorama3D, renderInversionBasinDiorama3D } from '../../share/realworld/stability-diorama-engine.js?v=13';

function drawSoundingDiagram(ctx, box, stab, isDark) {
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.68)' : 'rgba(248,250,252,0.88)';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.32)' : 'rgba(15,23,42,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(box.x, box.y, box.w, box.h);

  const plot = {
    x: box.x + 26,
    y: box.y + 24,
    w: Math.max(80, box.w - 38),
    h: Math.max(60, box.h - 46)
  };
  const temps = stab.profile.flatMap((p) => [p.envTempC, p.parcelTempC]);
  const tMin = Math.floor(Math.min(-60, ...temps) / 10) * 10 - 5;
  const tMax = Math.ceil(Math.max(45, ...temps) / 10) * 10 + 5;
  const pxOfT = (t) => plot.x + ((t - tMin) / (tMax - tMin)) * plot.w;
  const pyOfZ = (z) => plot.y + plot.h - (z / 10.0) * plot.h;

  // Inner plot frame + subtle grid
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 1;
  for (const km of [2, 4, 6, 8]) {
    const gy = pyOfZ(km);
    ctx.beginPath(); ctx.moveTo(plot.x, gy); ctx.lineTo(plot.x + plot.w, gy); ctx.stroke();
  }
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.22)';
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);

  // Clip CAPE/CIN fill and ELR/parcel lines strictly inside inner plot rect
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(plot.x, plot.y);
  ctx.lineTo(plot.x + plot.w, plot.y);
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.closePath();
  ctx.clip();

  // Shade CAPE (Tp > Te, warm orange-red, up to EL) & CIN (Tp < Te, sky blue, strictly below LFC)
  const prof = stab.profile;
  for (let i = 0; i < prof.length - 1; i += 1) {
    const a = prof[i]; const b = prof[i + 1];
    const isPos = a.parcelTempC >= a.envTempC;
    const withinCape = isPos && stab.lfcKm !== null && (stab.elKm === null || a.altKm <= stab.elKm);
    const withinCin = !isPos && stab.lfcKm !== null && stab.cinJKg > 0 && a.altKm <= stab.lfcKm;
    if (withinCape || withinCin) {
      ctx.fillStyle = withinCape ? 'rgba(239, 68, 68, 0.24)' : 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.moveTo(pxOfT(a.envTempC), pyOfZ(a.altKm));
      ctx.lineTo(pxOfT(a.parcelTempC), pyOfZ(a.altKm));
      ctx.lineTo(pxOfT(b.parcelTempC), pyOfZ(b.altKm));
      ctx.lineTo(pxOfT(b.envTempC), pyOfZ(b.altKm));
      ctx.closePath();
      ctx.fill();
    }
  }

  // LCL horizontal line
  const lclY = pyOfZ(stab.lclKm);
  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(plot.x, lclY); ctx.lineTo(plot.x + plot.w, lclY); ctx.stroke();
  ctx.restore();

  // Environment ELR reference curve (dashed for colorblind safety)
  ctx.save();
  ctx.strokeStyle = isDark ? '#34d399' : '#059669';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  prof.forEach((p, i) => {
    const px = pxOfT(p.envTempC); const py = pyOfZ(p.altKm);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();

  // Parcel curve (DALR -> SALR, orange-red)
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  prof.forEach((p, i) => {
    const px = pxOfT(p.parcelTempC); const py = pyOfZ(p.altKm);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();

  // Crisp axis hints
  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
  ctx.font = '500 8.5px Sarabun, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('10', plot.x - 4, plot.y + 4);
  ctx.fillText('5', plot.x - 4, pyOfZ(5));
  ctx.fillText('0', plot.x - 4, plot.y + plot.h - 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(String(tMin), plot.x, plot.y + plot.h + 2);
  ctx.textAlign = 'center';
  ctx.fillText('0', pxOfT(0), plot.y + plot.h + 2);
  ctx.textAlign = 'right';
  ctx.fillText(`${tMax}°C`, plot.x + plot.w, plot.y + plot.h + 2);
  ctx.fillText('km', plot.x - 2, plot.y - 10);

  ctx.restore();
}

function render2AStability(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const stab = computeStabilityProfile(state);
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.2;

  const dioRect = narrow
    ? { x: x + 8, y: y + 20, w: w - 16, h: h * 0.44 }
    : { x: x + 10, y: y + 22, w: w * 0.50, h: Math.max(120, h - 38) };
  const chartBox = narrow
    ? { x: x + 14, y: dioRect.y + dioRect.h + 10, w: w - 28, h: Math.max(96, h - dioRect.h - 40) }
    : { x: dioRect.x + dioRect.w + 14, y: y + 24, w: x + w - (dioRect.x + dioRect.w + 26), h: Math.max(120, h - 42) };

  const dio = opts.preferDiagram2D ? { rendered: false } : renderStabilityParcelDiorama3D(ctx, dioRect, stab, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });
  if (!dio.rendered) {
    // Graceful 2D fallback in Node
    ctx.fillStyle = isDark ? 'rgba(9,17,30,0.45)' : 'rgba(224,242,254,0.65)';
    ctx.fillRect(dioRect.x, dioRect.y, dioRect.w, dioRect.h);
    drawSoftCloudBank(ctx, dioRect.x + dioRect.w * 0.5, dioRect.y + dioRect.h * 0.55, 110, stab.regime === 'absolute-stable' ? 28 : 68, isDark, 0.8);
  }

  drawSoundingDiagram(ctx, chartBox, stab, isDark);

  const queue = [
    { text: narrow ? `${stab.regimeTh.split(' (')[0]} • CAPE ${stab.capeJKg} J/kg` : `${stab.regimeTh} • CAPE ${stab.capeJKg} J/kg • CIN ${stab.cinJKg} J/kg`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 8.8 : 11.2, tier: 'primary' } },
    { text: narrow ? 'เส้นประ=ELR • ทึบ=ก้อนอากาศ' : 'กราฟ T–z (ประ=ELR, ทึบ=ก้อนอากาศ)', sx: chartBox.x + chartBox.w * 0.5, sy: chartBox.y + 11, priority: 1, opts: { fontSize: narrow ? 8.4 : 9.8, tier: 'primary' } },
    { text: `แดง = CAPE (${stab.capeJKg}) • ฟ้า = CIN (${stab.cinJKg})`, sx: chartBox.x + chartBox.w * 0.5, sy: chartBox.y + chartBox.h - 9, priority: 1, opts: { fontSize: narrow ? 8.4 : 9.4, tier: 'primary' } }
  ];
  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 4, dropSecondary: narrow });
  return { stab, droppedLabels: 0, pillRects: 0 };
}

function render2BInversion(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const inv = computeInversionPm25State(state);
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.2;

  const dioRect = { x: x + 8, y: y + 20, w: w - 16, h: Math.max(100, h - 38) };
  const dio = opts.preferDiagram2D ? { rendered: false } : renderInversionBasinDiorama3D(ctx, dioRect, inv, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });

  // Labeled T-z inversion nose inset in upper-right corner (zero pill-badge!)
  if (!narrow && w >= 600) {
    const ib = { x: x + w - 172, y: y + 32, w: 152, h: 122 };
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(9,17,30,0.78)' : 'rgba(248,250,252,0.92)';
    ctx.fillRect(ib.x, ib.y, ib.w, ib.h);
    ctx.strokeStyle = isDark ? 'rgba(251,191,36,0.45)' : 'rgba(180,83,9,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ib.x, ib.y, ib.w, ib.h);
    const ix = (t) => ib.x + 24 + ((Math.max(4, Math.min(34, t)) - 4) / 30) * (ib.w - 34);
    const iy = (m) => ib.y + ib.h - 18 - (m / 1600) * (ib.h - 38);
    // Dashed mixing height line
    const zmY = iy(Math.min(1600, inv.mixingHeightM));
    ctx.save(); ctx.strokeStyle = '#38bdf8'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(ib.x + 22, zmY); ctx.lineTo(ib.x + ib.w - 8, zmY); ctx.stroke(); ctx.restore();
    // Curve
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    inv.profile.forEach((p, i) => {
      if (i === 0) ctx.moveTo(ix(p.tempC), iy(p.altM)); else ctx.lineTo(ix(p.tempC), iy(p.altM));
    });
    ctx.stroke();
    ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
    ctx.font = '600 9px Sarabun, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('T–z ผกผัน (เส้นฟ้า = เพดานผสม)', ib.x + ib.w * 0.5, ib.y + 11);
    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.font = '500 8px Sarabun, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('1.6', ib.x + 19, ib.y + 24);
    ctx.fillText('0', ib.x + 19, ib.y + ib.h - 16);
    ctx.textAlign = 'center';
    ctx.fillText('T (°C)', ib.x + ib.w * 0.5, ib.y + ib.h - 5);
    ctx.restore();
  }

  const hh = String(Math.floor(inv.hourOfDay)).padStart(2, '0');
  const mm = String(Math.round((inv.hourOfDay - Math.floor(inv.hourOfDay)) * 60)).padStart(2, '0');
  const queue = [
    { text: `แอ่งอุณหภูมิผกผัน ${hh}:${mm} น. • PM2.5 = ${inv.pm25UgM3} µg/m³ • เพดานผสม ${inv.mixingHeightM} m`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 8.8 : 11.2, tier: 'primary' } }
  ];
  if (dio.rendered) {
    if (dio.anchors.lid?.visible) queue.push({ text: inv.inversionActive ? 'ฝาชีอุณหภูมิผกผัน (ELR < 0)' : 'เพดานอากาศเปิดกว้าง', sx: dio.anchors.lid.sx, sy: dio.anchors.lid.sy, priority: 1, opts: { color: inv.inversionActive ? '#fbbf24' : '#34d399', fontSize: 10, weight: '600', tier: 'primary' } });
    if (dio.anchors.city?.visible) queue.push({ text: 'เขตเมืองในแอ่ง', sx: dio.anchors.city.sx, sy: dio.anchors.city.sy, priority: 2, opts: { fontSize: 9.5, tier: 'secondary' } });
  }
  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 4 }, { isDark, palette: pal, minGap: 5, dropSecondary: narrow });
  return { inv, droppedLabels: 0, pillRects: 0 };
}

export function renderMode2StabilityInversion(ctx, stageRect, state, timeSec, opts = {}) {
  if (state.mode2SubView === '2B') {
    return render2BInversion(ctx, stageRect, state, timeSec, opts);
  }
  return render2AStability(ctx, stageRect, state, timeSec, opts);
}
