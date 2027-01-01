/**
 * Live Analytical Charts Renderer (v2 — 4 Cards with Scales, Numeric Ticks,
 * Clipping, Live Marker Dots, Colorblind-Safe Dashed/Solid Encoding & Baselines)
 * Strictly ZERO ctx.roundRect, ZERO ctx.rect, ZERO Emoji.
 */

import { computeSaturationVaporPressureHpa, computeHumidityState } from '../core/physics-humidity-adiabatic.js?v=44';
import { computeStabilityProfile, computeInversionDiurnalSeries, computeInversionPm25State } from '../core/physics-stability-inversion.js?v=44';
import { computeBergeronCurve, computeBergeronState } from '../core/physics-clouds-precip.js?v=44';

function prep(canvas, isDark) {
  if (!canvas) return null;
  const r = canvas.getBoundingClientRect();
  const w = Math.max(260, Math.round(r.width || 420));
  const h = Math.max(185, Math.round(r.height || 225));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = isDark ? 'rgba(9,17,30,0.92)' : 'rgba(248,250,252,0.96)';
  ctx.fillRect(0, 0, w, h);
  return {
    ctx, w, h,
    p: { l: 46, r: 16, t: 18, b: 36 },
    ink: isDark ? '#e2e8f0' : '#1e293b',
    muted: isDark ? '#94a3b8' : '#475569',
    grid: isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.12)',
    axis: isDark ? 'rgba(148,163,184,0.34)' : 'rgba(15,23,42,0.30)'
  };
}

function drawGridAndTicks(c, { xTicks, yTicks, xLabel, yLabel }) {
  const { ctx, w, h, p, muted, grid, axis, ink } = c;
  const pw = w - p.l - p.r;
  const ph = h - p.t - p.b;
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.font = '500 9px Sarabun, sans-serif';
  ctx.fillStyle = muted;

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const tk of yTicks) {
    const gy = p.t + ph - tk.frac * ph;
    ctx.beginPath(); ctx.moveTo(p.l, gy); ctx.lineTo(p.l + pw, gy); ctx.stroke();
    ctx.fillText(tk.label, p.l - 5, gy);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tk of xTicks) {
    const gx = p.l + tk.frac * pw;
    ctx.beginPath(); ctx.moveTo(gx, p.t); ctx.lineTo(gx, p.t + ph); ctx.stroke();
    ctx.fillText(tk.label, gx, p.t + ph + 4);
  }

  ctx.strokeStyle = axis;
  ctx.strokeRect(p.l, p.t, pw, ph);

  ctx.fillStyle = ink;
  ctx.font = '600 9.5px Sarabun, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(xLabel, p.l + pw * 0.5, h - 4);
  if (yLabel) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(yLabel, p.l + 3, 3);
  }
  return { pw, ph };
}

function clipPlot(ctx, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.clip();
}

export function renderLiveCharts(state, isDark = true) {
  // 1) Magnus saturation vapor pressure e_s(T) + live (T, e) marker
  const c1 = prep(document.getElementById('scChartMagnus'), isDark);
  if (c1) {
    const { ctx, p } = c1;
    const hum = computeHumidityState({ tempC: state.tempC, rhPct: state.rhPct });
    const { pw, ph } = drawGridAndTicks(c1, {
      xTicks: [{ frac: 0, label: '-10' }, { frac: 1 / 3, label: '10' }, { frac: 2 / 3, label: '30' }, { frac: 1, label: '50' }],
      yTicks: [{ frac: 0, label: '0' }, { frac: 0.5, label: '75' }, { frac: 1, label: '150' }],
      xLabel: 'อุณหภูมิอากาศ (°C) • จุดส้ม = T, จุดเหลือง = Td',
      yLabel: 'eₛ (hPa)'
    });
    const xT = (t) => p.l + ((t + 10) / 60) * pw;
    const yE = (e) => p.t + ph - (e / 150) * ph;
    clipPlot(ctx, p.l, p.t, pw, ph);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let t = -10; t <= 50; t += 2) {
      if (t === -10) ctx.moveTo(xT(t), yE(computeSaturationVaporPressureHpa(t)));
      else ctx.lineTo(xT(t), yE(computeSaturationVaporPressureHpa(t)));
    }
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = '#fbbf24'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(xT(hum.tempC), yE(hum.eHpa)); ctx.lineTo(xT(hum.dewPointC), yE(hum.eHpa)); ctx.stroke();
    ctx.restore();
    const tPx = xT(hum.tempC);
    const tdPx = xT(hum.dewPointC);
    const ePy = yE(hum.eHpa);
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.arc(tPx, ePy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(tdPx, ePy, 3.6, 0, Math.PI * 2); ctx.fill();
    // Crisp T and Td labels without collision even when T ≈ Td
    ctx.font = '700 9px Sarabun, sans-serif';
    ctx.textBaseline = 'bottom';
    const closeT = Math.abs(tPx - tdPx) < 18;
    const lblY = Math.max(p.t + 12, ePy - 6);
    ctx.fillStyle = '#f97316';
    ctx.textAlign = closeT ? 'left' : 'center';
    ctx.fillText('T', closeT ? Math.min(p.l + pw - 10, tPx + 6) : Math.min(p.l + pw - 8, tPx), lblY);
    ctx.fillStyle = isDark ? '#fbbf24' : '#b45309';
    ctx.textAlign = closeT ? 'right' : 'center';
    ctx.fillText('Td', closeT ? Math.max(p.l + 14, tdPx - 6) : Math.max(p.l + 8, tdPx), lblY);
    ctx.restore();
  }

  // 2) T-z Sounding CAPE/CIN (clipped, dashed ELR reference vs solid Parcel)
  const c2 = prep(document.getElementById('scChartSounding'), isDark);
  if (c2) {
    const { ctx, p } = c2;
    const st = computeStabilityProfile(state);
    const temps = st.profile.flatMap((d) => [d.envTempC, d.parcelTempC]);
    const tMin = Math.floor(Math.min(-60, ...temps) / 10) * 10 - 5;
    const tMax = Math.ceil(Math.max(45, ...temps) / 10) * 10 + 5;
    const spanT = tMax - tMin;
    const { pw, ph } = drawGridAndTicks(c2, {
      xTicks: [
        { frac: 0, label: String(tMin) },
        { frac: (0 - tMin) / spanT, label: '0' },
        { frac: 1, label: String(tMax) }
      ],
      yTicks: [{ frac: 0, label: '0' }, { frac: 0.5, label: '5' }, { frac: 1, label: '10' }],
      xLabel: `อุณหภูมิ (°C) • เส้นประ=ELR • ทึบ=ก้อนอากาศ (CAPE ${st.capeJKg} J/kg)`,
      yLabel: 'z (km)'
    });
    const xT = (t) => p.l + ((t - tMin) / spanT) * pw;
    const yZ = (z) => p.t + ph - (z / 10) * ph;
    clipPlot(ctx, p.l, p.t, pw, ph);
    // CAPE (up to EL) / CIN (strictly below LFC, never when LFC is null)
    for (let i = 0; i < st.profile.length - 1; i += 1) {
      const a = st.profile[i]; const b = st.profile[i + 1];
      const pos = a.parcelTempC >= a.envTempC;
      const withinCape = pos && st.lfcKm !== null && (st.elKm === null || a.altKm <= st.elKm);
      const withinCin = !pos && st.lfcKm !== null && st.cinJKg > 0 && a.altKm <= st.lfcKm;
      if (!withinCape && !withinCin) continue;
      ctx.fillStyle = withinCape ? 'rgba(239,68,68,0.22)' : 'rgba(56,189,248,0.18)';
      ctx.beginPath();
      ctx.moveTo(xT(a.envTempC), yZ(a.altKm)); ctx.lineTo(xT(a.parcelTempC), yZ(a.altKm));
      ctx.lineTo(xT(b.parcelTempC), yZ(b.altKm)); ctx.lineTo(xT(b.envTempC), yZ(b.altKm));
      ctx.closePath(); ctx.fill();
    }
    // LCL dashed reference line
    ctx.save(); ctx.strokeStyle = '#38bdf8'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(p.l, yZ(st.lclKm)); ctx.lineTo(p.l + pw, yZ(st.lclKm)); ctx.stroke(); ctx.restore();
    // ELR dashed curve (colorblind-safe)
    ctx.save(); ctx.strokeStyle = isDark ? '#34d399' : '#059669'; ctx.setLineDash([6, 4]); ctx.lineWidth = 2.0;
    ctx.beginPath(); st.profile.forEach((d, i) => { if (i === 0) ctx.moveTo(xT(d.envTempC), yZ(d.altKm)); else ctx.lineTo(xT(d.envTempC), yZ(d.altKm)); }); ctx.stroke(); ctx.restore();
    // Parcel solid curve
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2.2;
    ctx.beginPath(); st.profile.forEach((d, i) => { if (i === 0) ctx.moveTo(xT(d.parcelTempC), yZ(d.altKm)); else ctx.lineTo(xT(d.parcelTempC), yZ(d.altKm)); }); ctx.stroke();
    ctx.restore();
  }

  // 3) Bergeron e_s(water) - e_s(ice) + live marker dot
  const c3 = prep(document.getElementById('scChartBergeron'), isDark);
  if (c3) {
    const { ctx, p } = c3;
    const curve = computeBergeronCurve(40);
    const live = computeBergeronState(state.bergeronTempC);
    const { pw, ph } = drawGridAndTicks(c3, {
      xTicks: [{ frac: 0, label: '-40' }, { frac: 0.25, label: '-30' }, { frac: 0.5, label: '-20' }, { frac: 0.75, label: '-10' }, { frac: 1, label: '0' }],
      yTicks: [{ frac: 0, label: '0' }, { frac: 0.5, label: '0.18' }, { frac: 1, label: '0.36' }],
      xLabel: `อุณหภูมิ (°C) • จุดเหลือง = ${live.tempC}°C (Δ ${live.diffHpa} hPa)`,
      yLabel: 'Δeₛ (hPa)'
    });
    const xT = (t) => p.l + ((t + 40) / 40) * pw;
    const yD = (d) => p.t + ph - (d / 0.36) * ph;
    clipPlot(ctx, p.l, p.t, pw, ph);
    ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2.2;
    ctx.beginPath(); curve.forEach((d, i) => { if (i === 0) ctx.moveTo(xT(d.tempC), yD(d.diffHpa)); else ctx.lineTo(xT(d.tempC), yD(d.diffHpa)); }); ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(xT(live.tempC), yD(live.diffHpa), 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 4) Diurnal PM2.5 + dashed 37.5 µg/m³ safety threshold + live hour dot
  const c4 = prep(document.getElementById('scChartInversion'), isDark);
  if (c4) {
    const { ctx, p } = c4;
    const ser = computeInversionDiurnalSeries(state);
    const live = computeInversionPm25State(state);
    const maxPm = Math.ceil((Math.max(110, ...ser.map((d) => d.pm25UgM3)) * 1.15) / 20) * 20;
    const { pw, ph } = drawGridAndTicks(c4, {
      xTicks: [{ frac: 0, label: '00' }, { frac: 0.25, label: '06' }, { frac: 0.5, label: '12' }, { frac: 0.75, label: '18' }, { frac: 1, label: '24' }],
      yTicks: [{ frac: 0, label: '0' }, { frac: 0.5, label: String(Math.round(maxPm * 0.5)) }, { frac: 1, label: String(maxPm) }],
      xLabel: `เวลา (น.) • เส้นประ = เกณฑ์ 37.5 µg/m³ • ค่าปัจจุบัน ${live.pm25UgM3} µg/m³`,
      yLabel: 'PM2.5 (µg/m³)'
    });
    const xH = (hr) => p.l + (hr / 24) * pw;
    const yP = (pm) => p.t + ph - (pm / maxPm) * ph;
    clipPlot(ctx, p.l, p.t, pw, ph);
    ctx.save(); ctx.strokeStyle = isDark ? '#fbbf24' : '#b45309'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(p.l, yP(37.5)); ctx.lineTo(p.l + pw, yP(37.5)); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ser.forEach((d, i) => { if (i === 0) ctx.moveTo(xH(d.hour), yP(d.pm25UgM3)); else ctx.lineTo(xH(d.hour), yP(d.pm25UgM3)); }); ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(xH(live.hourOfDay), yP(live.pm25UgM3), 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
