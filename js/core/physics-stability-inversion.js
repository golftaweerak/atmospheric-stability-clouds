/**
 * Pure Physics Module — Mode 2: Atmospheric Stability (4 Regimes), CAPE/CIN & Inversion PM2.5 Basin
 * Zero DOM / Canvas imports. IPST Earth Science Additional Vol. 3 & POSN.
 */

import { DALR_C_PER_KM, computeHumidityState, computeSalrCPerKm } from './physics-humidity-adiabatic.js??v=24';

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function round1(v) { return Math.round(v * 10) / 10; }
function round2(v) { return Math.round(v * 100) / 100; }

/**
 * Classifies all 4 atmospheric stability regimes and computes LCL, LFC, EL, CAPE, and CIN
 * by integrating dry-parcel temperature excess across 0..10 km.
 */
export function computeStabilityProfile({
  surfaceTempC = 30,
  surfaceRhPct = 70,
  elrCPerKm = 7.4,
  forcedLiftKm = 1.8
} = {}) {
  const hum = computeHumidityState({ tempC: surfaceTempC, rhPct: surfaceRhPct, pressureHpa: 1013.25 });
  const elr = clamp(elrCPerKm, -3.5, 12.5);
  const lclKm = hum.lclKm;
  const meanSalr = computeSalrCPerKm(hum.tempC - DALR_C_PER_KM * lclKm, 1013.25 * Math.exp(-lclKm / 8.4));

  let regime = 'conditional';
  let regimeTh = 'ไร้เสถียรภาพแบบมีเงื่อนไข (Conditional Instability)';
  let cloudMorphTh = 'เมฆคิวมูลัสก่อตัวแนวตั้ง (Cu → Cb เมื่อยกผ่าน LFC)';

  if (Math.abs(elr - DALR_C_PER_KM) <= 0.05) {
    regime = 'neutral';
    regimeTh = 'เสถียรภาพเป็นกลางแบบแห้ง (Dry Neutral)';
    cloudMorphTh = 'เมฆก้อนปานกลาง ลอยตามแรงยกเริ่มต้น';
  } else if (elr < meanSalr - 0.05) {
    regime = 'absolute-stable';
    regimeTh = 'มีเสถียรภาพสัมบูรณ์ (Absolute Stability)';
    cloudMorphTh = 'ฟ้าโปร่ง หรือเมฆแผ่นราบ (Stratus)';
  } else if (Math.abs(elr - meanSalr) <= 0.05) {
    regime = 'neutral';
    regimeTh = 'เสถียรภาพเป็นกลางแบบอิ่มตัว (Moist Neutral)';
    cloudMorphTh = 'ก้อนอากาศอิ่มตัวลอยตามแรงยกเริ่มต้น';
  } else if (elr > DALR_C_PER_KM + 0.05) {
    regime = 'absolute-unstable';
    regimeTh = 'ไร้เสถียรภาพสัมบูรณ์ (Absolute Instability)';
    cloudMorphTh = 'เมฆฝนฟ้าคะนองยอดทั่ง (Cumulonimbus)';
  } else if (hum.rhPct >= 99.5 && elr > meanSalr + 0.05) {
    regime = 'absolute-unstable';
    regimeTh = 'ไร้เสถียรภาพสัมบูรณ์ (อากาศอิ่มตัวตั้งแต่พื้น)';
    cloudMorphTh = 'เมฆฝนฟ้าคะนองยอดทั่ง (Cumulonimbus)';
  }

  // Integrate 0..10 km (step 0.2 km) for T_env, T_parcel, LFC, EL, CAPE, CIN
  const dzKm = 0.2;
  const dzM = dzKm * 1000;
  const g = 9.81;
  const profile = [];
  let tp = hum.tempC;
  let lfcKm = null;
  let elKm = null;
  let cape = 0;
  let cin = 0;

  for (let z = 0; z <= 10.001; z += dzKm) {
    const pHpa = 1013.25 * Math.exp(-z / 8.4);
    const te = hum.tempC - elr * z;
    const isSat = z >= lclKm;
    const diff = tp - te;

    if (z > 0.05) {
      const teK = te + 273.15;
      if (diff > 0) {
        if (lfcKm === null) lfcKm = round2(z);
        cape += (g * (diff / teK)) * dzM;
      } else {
        if (lfcKm !== null && elKm === null) elKm = round2(z);
        if (lfcKm === null) {
          cin += Math.abs(g * (diff / teK)) * dzM;
        }
      }
    }

    profile.push({
      altKm: round1(z),
      envTempC: round1(te),
      parcelTempC: round1(tp),
      diffC: round1(diff),
      isSaturated: isSat
    });

    const lapse = isSat ? computeSalrCPerKm(tp, pHpa) : DALR_C_PER_KM;
    tp -= lapse * dzKm;
  }

  if (regime === 'conditional' && lfcKm === null && cape > 0) lfcKm = round2(lclKm + 0.2);
  if (lfcKm !== null && elKm === null) elKm = 10.0;
  // Physically, CIN only exists below an actual Level of Free Convection (LFC)
  if (lfcKm === null) {
    cape = 0;
    cin = 0;
  }
  const forcedLift = round1(clamp(forcedLiftKm, 0, 5));
  const freeConvectionTriggered = regime === 'absolute-unstable'
    || (regime === 'conditional' && lfcKm !== null && forcedLift >= lfcKm);

  return {
    regime,
    regimeTh,
    cloudMorphTh,
    surfaceTempC: hum.tempC,
    surfaceRhPct: hum.rhPct,
    elrCPerKm: round1(elr),
    dalr: DALR_C_PER_KM,
    meanSalr,
    lclKm,
    lfcKm,
    elKm,
    forcedLiftKm: forcedLift,
    freeConvectionTriggered,
    capeJKg: Math.round(clamp(cape, 0, 4800)),
    cinJKg: Math.round(clamp(cin, 0, 650)),
    profile
  };
}

/**
 * Computes Temperature Inversion (ELR < 0) lid height and urban basin PM2.5 accumulation
 * over a 24-hour cycle (dawn trapped smog vs afternoon thermal breakup).
 */
export function computeInversionPm25State({
  hourOfDay = 6.5,
  inversionStrengthC = 5.0,
  emissionIndex = 1.0,
  windSpeedMs = 1.5
} = {}) {
  const hr = ((Number(hourOfDay) % 24) + 24) % 24;
  const invStr = clamp(inversionStrengthC, 0, 10);
  const em = clamp(emissionIndex, 0.2, 2.5);
  const wind = clamp(windSpeedMs, 0.2, 12);

  // Night/dawn radiative inversion strongest ~05:00-07:00, breaks up ~10:30-16:30
  const sunHeat = Math.max(0, Math.sin(((hr - 7.5) / 11.0) * Math.PI));
  const effInversionC = round1(invStr * (1 - sunHeat * 0.96));
  const inversionActive = effInversionC >= 1.2;
  const mixingHeightM = Math.round(clamp(220 + sunHeat * 1380 - effInversionC * 22 + wind * 32, 160, 1750));

  // Box-model dispersion concentration: PM2.5 ∝ Emission / (MixingHeight * Wind)
  const rawPm = (em * 42000) / Math.max(100, mixingHeightM * (0.65 + wind * 0.32));
  const pm25UgM3 = round1(clamp(rawPm, 6, 260));

  let aqiLevelTh = 'ดี (อากาศถ่ายเทสะดวก)';
  if (pm25UgM3 > 75) aqiLevelTh = 'มีผลกระทบต่อสุขภาพ (ฝุ่นสะสมวิกฤต)';
  else if (pm25UgM3 > 37.5) aqiLevelTh = 'เริ่มมีผลกระทบต่อสุขภาพ (ฝาชีผกผันกักฝุ่น)';
  else if (pm25UgM3 > 25) aqiLevelTh = 'ปานกลาง';

  // Vertical temperature profile (0..1.6 km) showing nose where ELR < 0 when inversion active
  const profile = [];
  const baseT = 18 + sunHeat * 14;
  for (let i = 0; i <= 16; i += 1) {
    const m = i * 100;
    let tC;
    if (m <= mixingHeightM) {
      tC = baseT - (m / 1000) * 7.8;
    } else if (m <= mixingHeightM + 260 && inversionActive) {
      const f = (m - mixingHeightM) / 260;
      tC = (baseT - (mixingHeightM / 1000) * 7.8) + f * effInversionC;
    } else {
      const lidTopT = (baseT - (mixingHeightM / 1000) * 7.8) + (inversionActive ? effInversionC : 0);
      tC = lidTopT - ((m - mixingHeightM - (inversionActive ? 260 : 0)) / 1000) * 6.5;
    }
    profile.push({ altM: m, tempC: round1(tC) });
  }

  return {
    hourOfDay: round1(hr),
    inversionStrengthC: round1(invStr),
    effectiveInversionC: effInversionC,
    inversionActive,
    mixingHeightM,
    emissionIndex: round2(em),
    windSpeedMs: round1(wind),
    pm25UgM3,
    aqiLevelTh,
    profile
  };
}

export function computeInversionDiurnalSeries({ inversionStrengthC = 5.0, emissionIndex = 1.0, windSpeedMs = 1.5 } = {}) {
  const out = [];
  for (let h = 0; h <= 24; h += 1) {
    const st = computeInversionPm25State({ hourOfDay: h, inversionStrengthC, emissionIndex, windSpeedMs });
    out.push({ hour: h, mixingHeightM: st.mixingHeightM, pm25UgM3: st.pm25UgM3 });
  }
  return out;
}
