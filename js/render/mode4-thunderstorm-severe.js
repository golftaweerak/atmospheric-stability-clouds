/**
 * Mode 4 Full Interactive 3D Renderer (v2)
 *   4A: 3-Stage Single-Cell Thunderstorm, Charge Separation, Fractal Lightning & Distance
 *   4B: 3D Supercell, Vertical Wind Shear, Mesocyclone & Bent/Roping Tornado Vortex (EF0-EF5)
 * Shares single WebGL2 context via stability-diorama-engine.js.
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO quadraticCurveTo, ZERO Emoji.
 */

import {
  computeThunderstormStage,
  computeLightningDistance,
  computeTornadoShearState
} from '../core/physics-thunderstorm-severe.js?v=46';
import { getCleanLabelColors, flushCleanLabels, getSoftCloudStamp, drawSoftCloudBank } from './backdrop.js?v=46';
import {
  renderThunderstormDiorama3D,
  renderTornadoDiorama3D
} from '../../share/realworld/stability-diorama-engine.js?v=13';

function render4AThunderstorm(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const st = computeThunderstormStage(state.stormStage);
  const lt = computeLightningDistance({ delaySec: state.lightningDelaySec, airTempC: state.surfaceTempC });
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.28;

  const dioRect = { x: x + 6, y: y + 24, w: w - 12, h: Math.max(120, h - 54) };
  const dio = opts.preferDiagram2D ? { rendered: false } : renderThunderstormDiorama3D(ctx, dioRect, st, lt, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });

  const queue = [
    { text: narrow ? `${st.nameTh.split(' (')[0]} • ↑${st.updraftMs}/↓${st.downdraftMs} m/s` : `${st.nameTh} • ลมขึ้น ${st.updraftMs} / ลมลง ${st.downdraftMs} m/s`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 8.6 : 11.2, tier: 'primary' } },
    { text: narrow ? `ฟ้าผ่า Δt ${lt.delaySec}s ≈ ${lt.distanceKm} km` : `ระยะฟ้าผ่า Δt = ${lt.delaySec} s ≈ ${lt.distanceKm} km (vₛ=${lt.soundSpeedMs} m/s) • ${lt.hazardTh}`, sx: x + w * 0.5, sy: y + h - 14, priority: 1, opts: { fontSize: narrow ? 8.6 : 10.2, tier: 'primary', color: isDark ? '#f8fafc' : '#0f172a', haloColor: isDark ? 'rgba(6,11,25,0.92)' : 'rgba(248,250,252,0.92)', haloWidth: 3.6 } }
  ];

  if (dio.rendered) {
    const a = dio.anchors;
    if (st.id === 'mature') {
      if (a.anvil?.visible) queue.push({ text: 'ยอดทั่ง Anvil (ผลึกน้ำแข็ง)', sx: a.anvil.sx, sy: a.anvil.sy, priority: 2, opts: { fontSize: 9.4, tier: 'secondary' } });
      if (a.posCharge?.visible) queue.push({ text: '+ +', sx: a.posCharge.sx, sy: a.posCharge.sy, priority: 1, opts: { color: '#fca5a5', fontSize: 11.5, weight: '700', tier: 'primary' } });
      if (a.negCharge?.visible) queue.push({ text: '− −', sx: a.negCharge.sx, sy: a.negCharge.sy, priority: 1, opts: { color: '#7dd3fc', fontSize: 11.5, weight: '700', tier: 'primary' } });
      if (a.groundPos?.visible) queue.push({ text: '+ พื้นเหนี่ยวนำ', sx: a.groundPos.sx, sy: a.groundPos.sy, priority: 2, opts: { color: '#fde047', fontSize: 9.2, tier: 'secondary' } });
      if (a.gustFront?.visible) queue.push({ text: 'ลมกระโชก (Gust Front)', sx: a.gustFront.sx, sy: a.gustFront.sy, priority: 2, opts: { color: '#7dd3fc', fontSize: 9.2, tier: 'secondary' } });
    }
    if (st.updraftMs > 2 && a.updraft?.visible) {
      queue.push({ text: 'ลมไหลขึ้น (Updraft)', sx: a.updraft.sx, sy: a.updraft.sy, priority: 1, opts: { color: '#fb923c', fontSize: 9.4, weight: '600', tier: 'primary' } });
    }
    if (st.downdraftMs > 0 && a.downdraft?.visible) {
      queue.push({ text: 'ลมไหลลง (Downdraft)', sx: a.downdraft.sx, sy: a.downdraft.sy, priority: 1, opts: { color: '#38bdf8', fontSize: 9.4, weight: '600', tier: 'primary' } });
    }
  } else {
    // Graceful Node 2D fallback (zero flat discs, zero roundRect)
    const cx = x + w * 0.5;
    const gY = y + h - 42;
    drawSoftCloudBank(ctx, cx, gY - 46, Math.min(240, w * 0.56), st.id === 'mature' ? 140 : 95, isDark, 0.88);
    ctx.fillStyle = isDark ? '#064e3b' : '#059669';
    ctx.fillRect(x + 12, gY, w - 24, 16);
  }

  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 2 }, { isDark, palette: pal, minGap: 5, dropSecondary: narrow });
  return { st, lt, droppedLabels: 0, pillRects: 0 };
}

function render4BTornado(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const tn = computeTornadoShearState({ windShearMsPerKm: state.windShearMsPerKm, capeJKg: state.tornadoCapeJKg });
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.35;

  const dioRect = { x: x + 6, y: y + 22, w: w - 12, h: Math.max(120, h - 46) };
  const dio = opts.preferDiagram2D ? { rendered: false } : renderTornadoDiorama3D(ctx, dioRect, tn, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });

  const queue = [
    { text: narrow ? `เฉือน ${tn.windShearMsPerKm} • ${tn.efScale} (${tn.windKmh} km/h)` : `ลมเฉือน ${tn.windShearMsPerKm} m/s/km • CAPE ${tn.capeJKg} J/kg • ${tn.efScale} (${tn.windKmh} km/h)`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 8.6 : 11.2, tier: 'primary' } },
    { text: tn.damageTh, sx: x + w * 0.5, sy: y + h - 12, priority: 1, opts: { fontSize: narrow ? 8.4 : 10.2, tier: 'primary' } }
  ];

  if (dio.rendered) {
    const a = dio.anchors;
    if (a.lowShear?.visible) queue.push({ text: 'ลมเฉือนผิวพื้น', sx: a.lowShear.sx, sy: a.lowShear.sy, priority: 2, opts: { color: '#7dd3fc', fontSize: 9.2, tier: 'secondary' } });
    if (a.highShear?.visible) queue.push({ text: 'ลมเฉือนระดับบน', sx: a.highShear.sx, sy: a.highShear.sy, priority: 2, opts: { color: '#fde047', fontSize: 9.2, tier: 'secondary' } });
    if (tn.mesocycloneActive) {
      if (a.wallCloud?.visible) queue.push({ text: 'เมฆผนัง (Wall Cloud)', sx: a.wallCloud.sx, sy: a.wallCloud.sy, priority: 2, opts: { fontSize: 9.2, tier: 'secondary' } });
      if (a.mesocyclone?.visible) queue.push({ text: 'เมโซไซโคลน', sx: a.mesocyclone.sx, sy: a.mesocyclone.sy, priority: 1, opts: { color: '#fb923c', fontSize: 9.6, weight: '600', tier: 'primary' } });
      if (a.funnel?.visible) queue.push({ text: `งวงทอร์นาโด (${tn.efScale})`, sx: a.funnel.sx, sy: a.funnel.sy, priority: 1, opts: { fontSize: 9.6, weight: '600', tier: 'primary' } });
      if (a.debris?.visible) queue.push({ text: 'ฝุ่นเศษซาก', sx: a.debris.sx, sy: a.debris.sy, priority: 2, opts: { fontSize: 9.0, tier: 'secondary' } });
    }
  } else {
    // Graceful Node 2D fallback (layered bent puffs, zero rigid cone)
    const cx = x + w * 0.5;
    const gY = y + h - 42;
    const stamp = getSoftCloudStamp();
    drawSoftCloudBank(ctx, cx, y + 96, Math.min(240, w * 0.54), 62, isDark, 0.90);
    if (tn.mesocycloneActive) {
      for (let i = 0; i < 16; i += 1) {
        const t = i / 15;
        const fx = cx + Math.sin(t * Math.PI * 1.4) * 18;
        const fy = gY - t * (gY - (y + 92));
        const r = 10 + Math.pow(t, 1.6) * 28;
        ctx.fillStyle = isDark ? 'rgba(148,163,184,0.48)' : 'rgba(71,85,105,0.45)';
        if (stamp && typeof ctx.drawImage === 'function') ctx.drawImage(stamp, fx - r, fy - r * 0.6, r * 2, r * 1.2);
        else { ctx.beginPath(); ctx.ellipse(fx, fy, r, r * 0.5, 0, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    ctx.fillStyle = isDark ? '#064e3b' : '#059669';
    ctx.fillRect(x + 12, gY, w - 24, 16);
  }

  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 2 }, { isDark, palette: pal, minGap: 5, dropSecondary: narrow });
  return { tn, droppedLabels: 0, pillRects: 0 };
}

export function renderMode4ThunderstormSevere(ctx, stageRect, state, timeSec = 0, opts = {}) {
  if (state.mode4SubView === '4B') {
    return render4BTornado(ctx, stageRect, state, timeSec, opts);
  }
  return render4AThunderstorm(ctx, stageRect, state, timeSec, opts);
}
