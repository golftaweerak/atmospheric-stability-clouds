/**
 * Mode 3 Full Interactive Renderer (v4)
 *   3A: WebGL2 3D Atmospheric Cloud Atlas Diorama (10 WMO Genera, 22° Solar Halo on Cs,
 *       4 Lifting Mechanisms & 3 Fog Types over continuous FBM coastline-valley-mountain)
 *   3B: Microphysics Microscope Lens (Cold Bergeron-Findeisen vs Warm Collision-Coalescence)
 *       + 0-6 km Vertical Thermal Profile & 5 Precipitation Types (Rain, Snow, Sleet, Freezing Rain, Hail)
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO quadraticCurveTo, ZERO Emoji.
 */

import {
  WMO_CLOUD_GENERA,
  LIFTING_MECHANISMS,
  FOG_TYPES,
  getCloudsForLiftingMechanism,
  computeBergeronState,
  computeBergeronCurve,
  classifyPrecipitationProfile
} from '../core/physics-clouds-precip.js?v=41';
import { getCleanLabelColors, flushCleanLabels, getSoftCloudStamp, drawSoftCloudBank } from './backdrop.js?v=41';
import { renderCloudAtlasDiorama3D } from '../../share/realworld/stability-diorama-engine.js?v=13';

const CLOUD_META = {
  Ci: { compTh: 'ผลึกน้ำแข็ง', altTh: '7.5–11.5 km', noteTh: 'ริ้วขนนกพลิ้ว บ่งชี้แนวปะทะอากาศกำลังมา' },
  Cc: { compTh: 'ผลึกน้ำแข็ง', altTh: '7.0–10.0 km', noteTh: 'ลอนเกล็ดปลาสีขาวขนาดเล็กเรียงตัวสม่ำเสมอ' },
  Cs: { compTh: 'ผลึกน้ำแข็ง', altTh: '6.5–10.5 km', noteTh: 'ม่านเมฆบางหักเหแสงเกิดวงแสงทรงกลด 22° Halo' },
  Ac: { compTh: 'หยดน้ำ + น้ำแข็ง', altTh: '3.0–5.5 km', noteTh: 'กลุ่มก้อนสีขาวเทาเป็นแผ่นลอน มีเงาใต้ฐานอ่อนๆ' },
  As: { compTh: 'หยดน้ำ + น้ำแข็ง', altTh: '2.5–5.8 km', noteTh: 'แผ่นเมฆหนาบดบังแสงแดดเป็นฝ้ามัว' },
  Ns: { compTh: 'หยดน้ำ + น้ำแข็ง', altTh: '0.6–4.5 km', noteTh: 'แผ่นเมฆหนาสีเทาเข้ม ทำให้ฝนตกพรำต่อเนื่องยาวนาน' },
  Sc: { compTh: 'หยดน้ำ', altTh: '0.8–2.0 km', noteTh: 'ก้อนเมฆเรียงเป็นลอนคลื่นระดับต่ำ มักไม่มีฝนหนัก' },
  St: { compTh: 'หยดน้ำ', altTh: '0.2–1.0 km', noteTh: 'แผ่นเมฆราบคลุมต่ำคล้ายหมอกลอยตัวเหนือพื้น' },
  Cu: { compTh: 'หยดน้ำ', altTh: '0.9–3.2 km', noteTh: 'ปุยก้อนฐานแบนยอดฟู เกิดจากการพาความร้อน' },
  Cb: { compTh: 'หยดน้ำ + ผลึกน้ำแข็ง', altTh: '0.8–12.0 km', noteTh: 'เมฆพายุสูงทะลุโทรโพพอส ยอดทั่งฟุ้งนุ่ม ฟ้าผ่าและลูกเห็บ' }
};

let lastCloudHitboxes = [];
export function getLastCloudHitboxes() {
  return lastCloudHitboxes;
}

const VAPOR_N = 48;
const vaporSeed = new Float32Array(VAPOR_N * 2);
const PRECIP_N = 52;
const precipSeed = new Float32Array(PRECIP_N * 2);
for (let i = 0; i < VAPOR_N; i += 1) {
  vaporSeed[i * 2] = (i * 0.6180339887) % 1;
  vaporSeed[i * 2 + 1] = (i * 0.7548776662) % 1;
}
for (let i = 0; i < PRECIP_N; i += 1) {
  precipSeed[i * 2] = (i * 0.6180339887) % 1;
  precipSeed[i * 2 + 1] = (i * 0.3819660113 + i * 0.17) % 1;
}

function drawArrow(ctx, x1, y1, x2, y2, color, lw = 2.0, head = 7) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(ang) * head * 0.45, y2 - Math.sin(ang) * head * 0.45);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang - 0.5) * head, y2 - Math.sin(ang - 0.5) * head);
  ctx.lineTo(x2 - Math.cos(ang + 0.5) * head, y2 - Math.sin(ang + 0.5) * head);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRainCurtain(ctx, cx, baseY, endY, width, count, color, alpha = 0.5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const u = count === 1 ? 0 : (i / (count - 1)) - 0.5;
    const rx = cx + u * width;
    const top = baseY + (i % 3) * 7;
    ctx.moveTo(rx, top);
    ctx.lineTo(rx - 4, endY);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHexSnowflake(ctx, cx, cy, r, color, lw = 1.5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    const ex = cx + Math.cos(a) * r;
    const ey = cy + Math.sin(a) * r;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    // Dendrite side barbs
    const bx = cx + Math.cos(a) * r * 0.58;
    const by = cy + Math.sin(a) * r * 0.58;
    const bl = r * 0.34;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.9) * bl, by + Math.sin(a + 0.9) * bl);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.9) * bl, by + Math.sin(a - 0.9) * bl);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPuffCluster(ctx, cx, cy, rx, ry, count, stamp, color, alpha) {
  ctx.save();
  if (stamp && typeof ctx.drawImage === 'function') {
    for (let i = 0; i < count; i += 1) {
      const ang = i * 2.3999632297;
      const rad = Math.sqrt((i + 0.4) / count);
      const px = cx + Math.cos(ang) * rad * rx;
      const py = cy + Math.sin(ang) * rad * ry;
      const sz = Math.max(16, (rx + ry) * (0.48 + (i % 3) * 0.10));
      ctx.globalAlpha = alpha * (0.55 + (1 - rad) * 0.45);
      ctx.drawImage(stamp, px - sz * 0.55, py - sz * 0.36, sz * 1.1, sz * 0.72);
    }
  } else {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWmoCloudRich(ctx, cl, cx, baseY, topY, slotW, groundY, isDark, isSelected, stamp) {
  const cw = Math.max(30, slotW * 0.96);
  const ch = Math.max(18, baseY - topY);
  const code = cl.code;
  ctx.save();

  if (isSelected) {
    const glow = ctx.createRadialGradient(cx, (baseY + topY) * 0.5, 6, cx, (baseY + topY) * 0.5, Math.max(cw * 0.7, ch * 0.65));
    glow.addColorStop(0, 'rgba(52, 211, 153, 0.30)');
    glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(cx, (baseY + topY) * 0.5, Math.max(cw * 0.72, 34), Math.max(ch * 0.65, 24), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (code === 'Ci') {
    ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.82)' : 'rgba(100,116,139,0.78)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const sy = topY + ch * (0.20 + i * 0.20);
      ctx.lineWidth = 2.0 - i * 0.25;
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.48 + i * 3, sy + 7);
      ctx.bezierCurveTo(cx - cw * 0.14, sy - 9, cx + cw * 0.20, sy + 6, cx + cw * 0.48, sy - 10);
      ctx.stroke();
    }
  } else if (code === 'Cc') {
    for (let r = 0; r < 2; r += 1) {
      for (let k = -2; k <= 2; k += 1) {
        const px = cx + k * cw * 0.18 + (r ? 4 : 0);
        const py = topY + ch * (0.32 + r * 0.28);
        drawPuffCluster(ctx, px, py, cw * 0.11, 5.5, 2, stamp, '#e2e8f0', 0.66);
      }
    }
  } else if (code === 'Cs') {
    // Thin icy veil + iconic 22 deg Solar Halo ring
    const vg = ctx.createLinearGradient(0, topY, 0, baseY);
    vg.addColorStop(0, isDark ? 'rgba(226,232,240,0.38)' : 'rgba(148,163,184,0.38)');
    vg.addColorStop(1, isDark ? 'rgba(203,213,225,0.06)' : 'rgba(148,163,184,0.08)');
    ctx.fillStyle = vg;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.56, baseY - ch * 0.16);
    ctx.bezierCurveTo(cx - cw * 0.22, topY + 2, cx + cw * 0.22, topY + 4, cx + cw * 0.56, baseY - ch * 0.20);
    ctx.lineTo(cx + cw * 0.48, baseY - ch * 0.02);
    ctx.lineTo(cx - cw * 0.48, baseY - ch * 0.02);
    ctx.closePath();
    ctx.fill();
    // Sun disc + 22 deg halo
    const hx = cx;
    const hy = (topY + baseY) * 0.46;
    const hr = Math.min(20, cw * 0.28);
    ctx.strokeStyle = isDark ? 'rgba(253, 224, 71, 0.56)' : 'rgba(217, 119, 6, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (code === 'Ac') {
    drawSoftCloudBank(ctx, cx - cw * 0.22, baseY, cw * 0.58, Math.min(28, ch * 0.65), isDark, 0.80);
    drawSoftCloudBank(ctx, cx + cw * 0.22, baseY - 5, cw * 0.54, Math.min(24, ch * 0.58), isDark, 0.78);
  } else if (code === 'As' || code === 'St') {
    const sh = Math.min(code === 'St' ? 22 : 36, ch * 0.72);
    const sg = ctx.createLinearGradient(0, baseY - sh, 0, baseY);
    sg.addColorStop(0, isDark ? 'rgba(203,213,225,0.72)' : 'rgba(148,163,184,0.80)');
    sg.addColorStop(1, isDark ? 'rgba(71,85,105,0.62)' : 'rgba(100,116,139,0.64)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.54, baseY);
    ctx.bezierCurveTo(cx - cw * 0.44, baseY - sh * 0.96, cx + cw * 0.44, baseY - sh * 1.02, cx + cw * 0.54, baseY);
    ctx.closePath();
    ctx.fill();
    drawPuffCluster(ctx, cx, baseY - sh * 0.52, cw * 0.36, sh * 0.34, 8, stamp, '#cbd5e1', 0.34);
  } else if (code === 'Ns') {
    const sh = Math.min(58, ch * 0.86);
    const ng = ctx.createLinearGradient(0, baseY - sh, 0, baseY);
    ng.addColorStop(0, isDark ? 'rgba(148,163,184,0.80)' : 'rgba(100,116,139,0.86)');
    ng.addColorStop(1, isDark ? 'rgba(30,41,59,0.92)' : 'rgba(51,65,85,0.90)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.56, baseY);
    ctx.bezierCurveTo(cx - cw * 0.45, baseY - sh, cx + cw * 0.38, baseY - sh * 1.05, cx + cw * 0.56, baseY);
    ctx.closePath();
    ctx.fill();
    drawRainCurtain(ctx, cx, baseY + 2, groundY - 4, cw * 0.82, 7, '#38bdf8', 0.58);
  } else if (code === 'Sc') {
    drawSoftCloudBank(ctx, cx, baseY, cw * 1.06, Math.min(30, ch * 0.84), isDark, 0.88);
  } else if (code === 'Cu') {
    drawSoftCloudBank(ctx, cx, baseY, cw * 0.98, Math.min(58, ch * 0.92), isDark, 0.94);
  } else {
    // Cb: 52 layered FBM puff sprites with soft fibrous billowing anvil (ZERO flat saucers!)
    const coreH = Math.max(46, ch * 0.90);
    if (stamp && typeof ctx.drawImage === 'function') {
      for (let i = 0; i < 52; i += 1) {
        const ang = i * 2.3999632297;
        const rad = Math.sqrt((i % 13) / 13);
        let px; let py; let pw; let ph; let alpha;
        if (i < 14) {
          // Flat dark storm base
          px = cx + Math.cos(ang) * rad * cw * 0.52;
          py = baseY - (i % 3) * 5;
          pw = cw * 0.58;
          ph = 24;
          alpha = 0.72;
        } else if (i < 32) {
          // Convective vertical tower
          const hf = (i - 14) / 17;
          px = cx + Math.cos(ang) * rad * cw * 0.42;
          py = baseY - hf * coreH * 0.88;
          pw = cw * 0.56;
          ph = Math.min(36, coreH * 0.34);
          alpha = 0.68;
        } else {
          // 20 billowing downwind fibrous anvil puffs
          const af = (i - 32) / 19;
          px = cx - cw * 0.22 + af * cw * 1.05 + Math.sin(ang) * 10;
          py = topY + 12 + Math.cos(ang * 1.7) * (10 - af * 4);
          pw = cw * (0.48 + af * 0.22);
          ph = 24 - af * 6;
          alpha = 0.66 - af * 0.26;
        }
        ctx.globalAlpha = isDark ? alpha * 0.86 : alpha;
        ctx.drawImage(stamp, px - pw * 0.5, py - ph * 0.5, pw, ph);
      }
    } else {
      drawSoftCloudBank(ctx, cx, baseY, cw * 0.96, coreH, isDark, 0.92);
    }
    drawRainCurtain(ctx, cx, baseY + 2, groundY - 4, cw * 0.68, 6, '#38bdf8', 0.72);
  }
  ctx.restore();
}

function render3ACloudsAndFog(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.25;
  const selected = state.selectedCloudCode || 'Cb';
  const liftId = state.liftingMechanism || 'convection';
  const lift = LIFTING_MECHANISMS.find((m) => m.id === liftId) || LIFTING_MECHANISMS[0];
  const liftClouds = getCloudsForLiftingMechanism(liftId);
  const liftCloudSet = new Set(liftClouds);
  const fogType = state.fogType || 'none';
  const fogObj = fogType !== 'none' ? FOG_TYPES.find((f) => f.id === fogType) : null;
  const selObj = WMO_CLOUD_GENERA.find((c) => c.code === selected);
  const selMeta = CLOUD_META[selected];

  const dioRect = { x: x + 6, y: y + 24, w: Math.max(120, w - 12), h: Math.max(120, h - 38) };
  const dio = opts.preferDiagram2D ? { rendered: false } : renderCloudAtlasDiorama3D(ctx, dioRect, { ...state, liftingClouds: liftClouds }, opts.camera3d || {}, anim, { isDark, dpr: opts.dpr || 1 });

  if (dio.rendered) {
    lastCloudHitboxes = [];
    const queue = [
      { text: narrow ? `${lift.nameTh.split(' (')[0]} → ${liftClouds.join(', ')}` : `เมฆ 10 สกุล WMO • ${lift.nameTh} → เกิดเมฆ ${liftClouds.join(', ')}`, sx: x + w * 0.5, sy: y + 11, priority: 1, opts: { fontSize: narrow ? 8.6 : 11.0, tier: 'primary' } }
    ];
    if (selObj && selMeta) {
      queue.push({
        text: w < 780
          ? `${selObj.code} • ${selMeta.altTh} • ${selObj.rainTh}`
          : `${selObj.nameTh} • ${selMeta.altTh} • ${selMeta.compTh} — ${selMeta.noteTh}`,
        sx: x + w * 0.5,
        sy: y + 26,
        priority: 1,
        opts: { color: isDark ? '#6ee7b7' : '#047857', fontSize: narrow ? 8.0 : 9.6, tier: 'primary' }
      });
    }
    if (dio.altAnchors?.km2?.visible) {
      queue.push({ text: '2 km', sx: Math.max(x + 22, dio.altAnchors.km2.sx), sy: dio.altAnchors.km2.sy, priority: 2, opts: { fontSize: 8.4, tier: 'secondary' } });
    }
    if (dio.altAnchors?.km6?.visible) {
      queue.push({ text: '6 km', sx: Math.max(x + 22, dio.altAnchors.km6.sx), sy: dio.altAnchors.km6.sy, priority: 2, opts: { fontSize: 8.4, tier: 'secondary' } });
    }
    if (dio.altAnchors?.km12?.visible) {
      queue.push({ text: '12 km', sx: Math.max(x + 24, dio.altAnchors.km12.sx), sy: dio.altAnchors.km12.sy, priority: 2, opts: { fontSize: 8.4, tier: 'secondary' } });
    }
    WMO_CLOUD_GENERA.forEach((cl) => {
      const a = dio.cloudAnchors?.[cl.code];
      if (!a || !a.visible) return;
      lastCloudHitboxes.push({ code: cl.code, x: a.sx, y: a.sy, r: narrow ? 18 : 28 });
      const isSel = cl.code === selected;
      const inLift = liftCloudSet.has(cl.code);
      const lblY = cl.code === 'Cb' ? a.sy - (narrow ? 28 : 42) : (a.sy - (narrow ? 14 : 20));
      queue.push({
        text: cl.code,
        sx: a.sx,
        sy: lblY,
        priority: (isSel || inLift) ? 1 : 2,
        opts: {
          color: isSel ? (isDark ? '#34d399' : '#047857') : (inLift ? (isDark ? '#fde68a' : '#b45309') : (isDark ? '#cbd5e1' : '#475569')),
          haloColor: isDark ? 'rgba(6,11,25,0.92)' : 'rgba(248,250,252,0.92)',
          fontSize: isSel ? (narrow ? 9.4 : 11.0) : (inLift ? (narrow ? 8.8 : 10.2) : (narrow ? 8.0 : 9.2)),
          weight: (isSel || inLift) ? '700' : '500',
          tier: 'primary'
        }
      });
    });
    if (fogObj && dio.fogAnchor?.visible) {
      queue.push({
        text: fogObj.nameTh,
        sx: dio.fogAnchor.sx,
        sy: dio.fogAnchor.sy + 14,
        priority: 1,
        opts: { color: isDark ? '#bae6fd' : '#0c4a6e', fontSize: 9.6, tier: 'primary' }
      });
    }
    flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 2 }, { isDark, palette: pal, minGap: 4, dropSecondary: narrow });
    return { droppedLabels: 0, pillRects: 0 };
  }

  // Graceful Node 2D fallback (zero WebGL in unit tests)
  const stamp = getSoftCloudStamp();
  const topY = y + 36;
  const groundY = y + h - 38;
  const yOfKm = (km) => groundY - (km / 13.0) * (groundY - topY);
  const slotW = (w - 86) / WMO_CLOUD_GENERA.length;
  lastCloudHitboxes = [];
  const queue = [
    { text: `เมฆ 10 สกุล WMO • กลไก: ${lift.nameTh}`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 8.8 : 11.2, tier: 'primary' } }
  ];
  WMO_CLOUD_GENERA.forEach((cl, i) => {
    const cx = x + 52 + (i + 0.5) * slotW;
    const baseY = yOfKm(cl.baseKm);
    const clTopY = yOfKm(cl.topKm);
    drawWmoCloudRich(ctx, cl, cx, baseY, clTopY, slotW, groundY, isDark, cl.code === selected, stamp);
    lastCloudHitboxes.push({ code: cl.code, x: cx, y: (baseY + clTopY) * 0.5, r: narrow ? Math.max(14, slotW * 0.5) : Math.max(22, slotW * 0.56) });
    queue.push({ text: cl.code, sx: cx, sy: groundY + 13, priority: 1, opts: { fontSize: 9.2, tier: 'primary' } });
  });
  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 2 }, { isDark, palette: pal, minGap: 4, dropSecondary: narrow });
  return { droppedLabels: 0, pillRects: 0 };
}

function render3BMicrophysicsAndPrecip(ctx, stageRect, state, timeSec, opts) {
  const isDark = opts.isDark !== false;
  const pal = getCleanLabelColors(isDark);
  const stamp = getSoftCloudStamp();
  const berg = computeBergeronState(state.bergeronTempC);
  const prec = classifyPrecipitationProfile({
    surfaceTempC: state.precipSurfaceT,
    warmLayerMaxC: state.precipWarmMaxT,
    warmLayerDepthKm: state.precipWarmDepthKm,
    updraftMs: state.precipUpdraftMs
  });
  const { x, y, w, h } = stageRect;
  const narrow = w < 640;
  const anim = state.playing ? timeSec : 0.35;

  const leftBox = narrow
    ? { x: x + 12, y: y + 26, w: w - 24, h: Math.max(120, h * 0.44) }
    : { x: x + 14, y: y + 28, w: w * 0.48 - 18, h: Math.max(150, h - 50) };
  const rightBox = narrow
    ? { x: x + 12, y: leftBox.y + leftBox.h + 18, w: w - 24, h: Math.max(120, h - leftBox.h - 68) }
    : { x: leftBox.x + leftBox.w + 18, y: y + 28, w: x + w - (leftBox.x + leftBox.w + 32), h: Math.max(150, h - 50) };

  const queue = [
    { text: `จุลฟิสิกส์ & หยาดน้ำฟ้า: ${prec.nameTh}`, sx: x + w * 0.5, sy: y + 12, priority: 1, opts: { fontSize: narrow ? 9.0 : 11.4, tier: 'primary' } }
  ];

  // --- LEFT PANEL: Microphysics Zoom ---
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.68)' : 'rgba(248,250,252,0.88)';
  ctx.fillRect(leftBox.x, leftBox.y, leftBox.w, leftBox.h);
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(leftBox.x, leftBox.y, leftBox.w, leftBox.h);

  const microMode = state.microMode || 'bergeron';
  if (microMode === 'bergeron') {
    const compactH = leftBox.h < 185;
    const zoomH = leftBox.h * (compactH ? 0.48 : 0.58);
    const lensCx = leftBox.x + leftBox.w * 0.5;
    const lensCy = leftBox.y + 18 + zoomH * 0.50;
    const lensR = Math.max(36, Math.min(leftBox.w * 0.40, zoomH * 0.46));
    const iceCx = lensCx + lensR * 0.40;
    const dropCx = lensCx - lensR * 0.44;
    const iceScale = 1 + Math.min(0.40, berg.diffHpa * 1.25);

    // Circular laboratory microscope viewport with glass rim & depth tint
    ctx.save();
    const lg = ctx.createRadialGradient(lensCx - lensR * 0.25, lensCy - lensR * 0.25, 4, lensCx, lensCy, lensR);
    lg.addColorStop(0.0, isDark ? 'rgba(30, 58, 95, 0.72)' : 'rgba(224, 242, 254, 0.92)');
    lg.addColorStop(1.0, isDark ? 'rgba(6, 15, 30, 0.92)' : 'rgba(186, 230, 253, 0.78)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(lensCx, lensCy, lensR, 0, Math.PI * 2); ctx.fill();
    ctx.clip();

    // Supercooled water droplets with realistic 3D specular highlight
    for (let i = 0; i < 4; i += 1) {
      const dx = dropCx + ((i % 2) * 2 - 1) * 14;
      const dy = lensCy + (i < 2 ? -16 : 16);
      const r = Math.max(5.5, 9.8 - berg.diffHpa * 6.5);
      const dg = ctx.createRadialGradient(dx - r * 0.3, dy - r * 0.3, 1, dx, dy, r);
      dg.addColorStop(0.0, '#e0f2fe');
      dg.addColorStop(0.45, '#38bdf8');
      dg.addColorStop(1.0, '#0369a1');
      ctx.fillStyle = dg;
      ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.fill();
    }
    // Hexagonal dendrite ice crystal growing on right with icy halo
    const ig = ctx.createRadialGradient(iceCx, lensCy, 2, iceCx, lensCy, Math.min(34, lensR * 0.44) * iceScale);
    ig.addColorStop(0, 'rgba(224, 242, 254, 0.38)');
    ig.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = ig;
    ctx.beginPath(); ctx.arc(iceCx, lensCy, Math.min(34, lensR * 0.44) * iceScale, 0, Math.PI * 2); ctx.fill();
    drawHexSnowflake(ctx, iceCx, lensCy, Math.min(24, lensR * 0.32) * iceScale, '#f0f9ff', 2.0);

    // Vapor diffusion particles & directional arrows from water droplets -> ice crystal
    drawArrow(ctx, dropCx + 24, lensCy - 9, iceCx - 30, lensCy - 9, '#7dd3fc', 1.6, 6);
    drawArrow(ctx, dropCx + 24, lensCy + 9, iceCx - 30, lensCy + 9, '#7dd3fc', 1.6, 6);
    for (let i = 0; i < 16; i += 1) {
      const u = ((vaporSeed[i * 2] + anim * 0.35) % 1);
      const vx = dropCx + 22 + u * (iceCx - dropCx - 48);
      const vy = lensCy + (vaporSeed[i * 2 + 1] - 0.5) * 32;
      ctx.fillStyle = 'rgba(224,242,254,0.88)';
      ctx.beginPath(); ctx.arc(vx, vy, 2.0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // Microscope lens rim + specular arc
    ctx.strokeStyle = isDark ? 'rgba(125,211,252,0.58)' : 'rgba(2,132,199,0.55)';
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(lensCx, lensCy, lensR, 0, Math.PI * 2); ctx.stroke();

    // Bottom: Compact e_s(water) vs e_s(ice) curve (-40..0 °C)
    const cpPadB = compactH ? 18 : 26;
    const cp = { x: leftBox.x + 34, y: leftBox.y + zoomH + 22, w: leftBox.w - 48, h: Math.max(36, leftBox.h - zoomH - 22 - cpPadB) };
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.18)';
    ctx.strokeRect(cp.x, cp.y, cp.w, cp.h);
    const ser = computeBergeronCurve(30);
    const xT = (t) => cp.x + ((t + 40) / 40) * cp.w;
    const yE = (e) => cp.y + cp.h - (e / 6.8) * cp.h;

    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.0;
    ctx.beginPath(); ser.forEach((d, i) => { if (i === 0) ctx.moveTo(xT(d.tempC), yE(d.esWaterHpa)); else ctx.lineTo(xT(d.tempC), yE(d.esWaterHpa)); }); ctx.stroke();

    ctx.save(); ctx.strokeStyle = '#7dd3fc'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.8;
    ctx.beginPath(); ser.forEach((d, i) => { if (i === 0) ctx.moveTo(xT(d.tempC), yE(d.esIceHpa)); else ctx.lineTo(xT(d.tempC), yE(d.esIceHpa)); }); ctx.stroke();
    ctx.restore();

    const mx = xT(berg.tempC);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(mx, yE(berg.esWaterHpa), 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath(); ctx.arc(mx, yE(berg.esIceHpa), 3.2, 0, Math.PI * 2); ctx.fill();

    queue.push(
      { text: 'เมฆเย็น (Bergeron–Findeisen)', sx: lensCx, sy: leftBox.y + 11, priority: 1, opts: { fontSize: 10.0, tier: 'primary' } },
      { text: 'น้ำเย็นยิ่งยวด', sx: dropCx, sy: lensCy + Math.min(30, lensR * 0.56), priority: 2, opts: { fontSize: 8.4, tier: 'secondary' } },
      { text: 'ผลึกหกเหลี่ยม', sx: iceCx, sy: lensCy + Math.min(30, lensR * 0.56), priority: 2, opts: { fontSize: 8.4, tier: 'secondary' } },
      { text: `eₛ(น้ำ) ${berg.esWaterHpa} > eₛ(น้ำแข็ง) ${berg.esIceHpa} hPa`, sx: cp.x + cp.w * 0.5, sy: cp.y + cp.h + 11, priority: 1, opts: { fontSize: 8.8, tier: 'primary' } }
    );
  } else {
    // Warm cloud Collision-Coalescence with glossy shaded droplets
    const cx = leftBox.x + leftBox.w * 0.5;
    drawArrow(ctx, cx - 36, leftBox.y + leftBox.h - 24, cx - 36, leftBox.y + 42, '#fb923c', 2.0, 7);
    drawArrow(ctx, cx + 36, leftBox.y + leftBox.h - 24, cx + 36, leftBox.y + 42, '#fb923c', 2.0, 7);
    for (let i = 0; i < 18; i += 1) {
      const dx = leftBox.x + 28 + vaporSeed[i * 2] * (leftBox.w - 56);
      const dy = leftBox.y + leftBox.h - 24 - ((vaporSeed[i * 2 + 1] + anim * 0.25) % 1) * (leftBox.h - 68);
      const dg = ctx.createRadialGradient(dx - 1.5, dy - 1.5, 0.5, dx, dy, 4.4);
      dg.addColorStop(0, '#e0f2fe'); dg.addColorStop(1, '#0284c7');
      ctx.fillStyle = dg;
      ctx.beginPath(); ctx.arc(dx, dy, 4.2, 0, Math.PI * 2); ctx.fill();
    }
    const colY = leftBox.y + 46 + ((anim * 0.35) % 1) * (leftBox.h - 86);
    const colR = 11 + ((colY - leftBox.y) / leftBox.h) * 8;
    const cg = ctx.createRadialGradient(cx - colR * 0.3, colY - colR * 0.3, 1.5, cx, colY, colR);
    cg.addColorStop(0, '#e0f2fe'); cg.addColorStop(0.35, '#0ea5e9'); cg.addColorStop(1, '#075985');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(cx, colY, colR, 0, Math.PI * 2); ctx.fill();
    drawArrow(ctx, cx, colY + colR + 2, cx, colY + colR + 22, '#38bdf8', 2.0, 6);
    queue.push(
      { text: 'เมฆอุ่น (Collision–Coalescence)', sx: cx, sy: leftBox.y + 14, priority: 1, opts: { fontSize: 10.0, tier: 'primary' } },
      { text: 'หยดน้ำใหญ่ตกชนรวมหยดเล็กเป็นฝนเขตร้อน', sx: cx, sy: leftBox.y + leftBox.h - 12, priority: 1, opts: { fontSize: 9.0, tier: 'primary' } }
    );
  }
  ctx.restore();

  // --- RIGHT PANEL: 0-6 km Vertical T(z) Diorama & 5 Precipitation Types ---
  ctx.save();
  const px0 = rightBox.x; const py0 = rightBox.y; const pw = rightBox.w; const ph = rightBox.h;
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.68)' : 'rgba(248,250,252,0.88)';
  ctx.fillRect(px0, py0, pw, ph);

  const innerTop = py0 + 30;
  const innerBot = py0 + ph - 26;
  const innerH = Math.max(70, innerBot - innerTop);
  const xOfT = (t) => px0 + 26 + ((Math.max(-16, Math.min(28, t)) + 16) / 44) * (pw - 40);
  const x0C = xOfT(0);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(px0, py0); ctx.lineTo(px0 + pw, py0); ctx.lineTo(px0 + pw, innerBot); ctx.lineTo(px0, innerBot);
  ctx.closePath();
  ctx.clip();

  // Freezing (< 0°C) vs Warm (> 0°C) tinting
  ctx.fillStyle = isDark ? 'rgba(56,189,248,0.12)' : 'rgba(56,189,248,0.16)';
  ctx.fillRect(px0, innerTop, x0C - px0, innerH);
  ctx.fillStyle = isDark ? 'rgba(249,115,22,0.12)' : 'rgba(249,115,22,0.14)';
  ctx.fillRect(x0C, innerTop, px0 + pw - x0C, innerH);

  // Dashed 0°C isotherm
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(x0C, innerTop); ctx.lineTo(x0C, innerBot); ctx.stroke();
  ctx.setLineDash([]);

  // Overhead cloud deck
  drawPuffCluster(ctx, px0 + pw * 0.5, innerTop + 6, pw * 0.44, 18, 14, stamp, '#cbd5e1', 0.72);

  // Piecewise T(z) profile honoring actual warmLayerDepthKm & coloring segments by T > 0 / T <= 0
  const tWarm = prec.warmLayerMaxC;
  const tSurf = prec.surfaceTempC;
  const wDepthFrac = Math.max(0.08, Math.min(0.62, (prec.warmLayerDepthKm || 0.2) / 5.5));
  const yNoseCenter = innerTop + innerH * 0.54;
  const tempAtFrac = (f) => {
    const fTop = 0.08;
    const fNose = 0.54;
    const span = Math.max(0.10, wDepthFrac * 0.55);
    if (f <= fNose - span) {
      return -12 + ((f - fTop) / Math.max(0.05, fNose - span - fTop)) * (Math.min(0, tWarm) + 12);
    }
    if (f <= fNose + span) {
      const u = (f - (fNose - span)) / (2 * span);
      return Math.min(0, tWarm) + Math.sin(u * Math.PI) * Math.max(0, tWarm);
    }
    const baseAfter = Math.min(0, tWarm);
    return baseAfter + ((f - (fNose + span)) / Math.max(0.05, 1 - (fNose + span))) * (tSurf - baseAfter);
  };

  ctx.lineWidth = 2.6;
  const nSeg = 32;
  for (let s = 0; s < nSeg; s += 1) {
    const f0 = s / nSeg;
    const f1 = (s + 1) / nSeg;
    const t0 = tempAtFrac(f0);
    const t1 = tempAtFrac(f1);
    ctx.strokeStyle = ((t0 + t1) * 0.5) > 0 ? '#f97316' : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(xOfT(t0), innerTop + f0 * innerH);
    ctx.lineTo(xOfT(t1), innerTop + f1 * innerH);
    ctx.stroke();
  }

  // Animated falling hydrometeors transforming phase across actual T(z) = 0°C crossings
  if (prec.id === 'hail') {
    drawArrow(ctx, px0 + pw * 0.30, innerBot - 16, px0 + pw * 0.30, innerTop + 34, 'rgba(251,146,60,0.72)', 2.2, 7);
    drawArrow(ctx, px0 + pw * 0.70, innerBot - 16, px0 + pw * 0.70, innerTop + 34, 'rgba(251,146,60,0.72)', 2.2, 7);
  }
  for (let i = 0; i < 28; i += 1) {
    const f = ((precipSeed[i * 2 + 1] + anim * (prec.id === 'hail' ? 0.55 : 0.38)) % 1);
    const fx = px0 + 30 + precipSeed[i * 2] * (pw - 52);
    const fy = innerTop + 10 + f * (innerH - 12);
    const tHere = tempAtFrac(f);
    if (prec.id === 'hail') {
      const hy = innerTop + 20 + Math.abs(Math.sin(anim * 1.9 + i)) * (innerH - 28);
      const hr = 4.6 + (i % 3) * 1.7;
      // Onion-layered opaque/clear concentric hailstone cross-section
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.arc(fx, hy, hr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.strokeStyle = 'rgba(248,250,252,0.88)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.arc(fx, hy, hr * 0.58, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(fx, hy, hr * 0.25, 0, Math.PI * 2); ctx.fill();
    } else if (prec.id === 'snow' || (tHere <= 0 && (f < 0.42 || prec.id === 'rain'))) {
      drawHexSnowflake(ctx, fx, fy, 4.3, '#e0f2fe', 1.1);
    } else if (prec.id === 'sleet' && tHere <= 0 && f >= 0.42) {
      const sg = ctx.createRadialGradient(fx - 1, fy - 1, 0.4, fx, fy, 3.4);
      sg.addColorStop(0, '#f0f9ff'); sg.addColorStop(1, '#38bdf8');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(fx, fy, 3.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = prec.id === 'freezing-rain' && tHere <= 0 ? '#a5f3fc' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx, fy - 5); ctx.lineTo(fx - 2, fy + 4.5); ctx.stroke();
    }
  }
  ctx.restore();

  // Ground strip (snow-dusted for Snow, reflective glazed ice crust for Freezing Rain!)
  ctx.fillStyle = prec.id === 'snow' ? '#e2e8f0' : (prec.id === 'freezing-rain' ? '#7dd3fc' : (isDark ? '#064e3b' : '#059669'));
  ctx.fillRect(px0, innerBot, pw, 12);
  if (prec.id === 'freezing-rain') {
    const iceSheen = ctx.createLinearGradient(px0, innerBot, px0 + pw, innerBot);
    iceSheen.addColorStop(0.0, 'rgba(255,255,255,0.2)');
    iceSheen.addColorStop(0.45, 'rgba(255,255,255,0.82)');
    iceSheen.addColorStop(1.0, 'rgba(255,255,255,0.18)');
    ctx.fillStyle = iceSheen;
    ctx.fillRect(px0, innerBot, pw, 4);
  }
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.32)' : 'rgba(15,23,42,0.26)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px0, py0, pw, ph);
  ctx.restore();

  queue.push(
    { text: '0°C', sx: x0C, sy: innerTop - 10, priority: 1, opts: { color: '#38bdf8', fontSize: 9.4, weight: '700', tier: 'primary' } },
    { text: prec.noteTh, sx: px0 + pw * 0.5, sy: innerBot + 19, priority: 1, opts: { fontSize: narrow ? 8.0 : 8.8, tier: 'primary' } }
  );
  flushCleanLabels(ctx, queue, { minX: x + 8, maxX: x + w - 8, minY: y + 2, maxY: y + h - 2 }, { isDark, palette: pal, minGap: 4, dropSecondary: narrow });
  return { droppedLabels: 0, pillRects: 0 };
}

export function renderMode3CloudsPrecip(ctx, stageRect, state, timeSec = 0, opts = {}) {
  if (state.mode3SubView === '3B') {
    return render3BMicrophysicsAndPrecip(ctx, stageRect, state, timeSec, opts);
  }
  return render3ACloudsAndFog(ctx, stageRect, state, timeSec, opts);
}
