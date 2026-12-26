/**
 * Pure Physics Module — Mode 1: Humidity, Dew Point (Magnus) & Adiabatic Parcel Ascent
 * Zero DOM / Canvas imports. IPST Earth Science Additional Vol. 3 & POSN.
 */

export const DALR_C_PER_KM = 9.8;
const EPS = 0.622; // Rv/Rd ratio for mixing ratio

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function round1(v) { return Math.round(v * 10) / 10; }
function round2(v) { return Math.round(v * 100) / 100; }

/**
 * Magnus-Tetens saturation vapor pressure e_s(T) in hPa over liquid water.
 */
export function computeSaturationVaporPressureHpa(tempC = 25) {
  const T = clamp(tempC, -45, 55);
  return round2(6.112 * Math.exp((17.67 * T) / (T + 243.5)));
}

/**
 * Computes vapor pressure e, relative humidity RH, mixing ratio w (g/kg),
 * dew point Td (°C), and LCL (km) via Espy's approximation LCL ≈ 0.125 * (T - Td).
 */
export function computeHumidityState({ tempC = 30, rhPct = 65, pressureHpa = 1013.25 } = {}) {
  const T = clamp(tempC, -30, 50);
  const rh = clamp(rhPct, 5, 100);
  const p = clamp(pressureHpa, 250, 1050);

  const esHpa = computeSaturationVaporPressureHpa(T);
  const eHpa = round2((rh / 100) * esHpa);
  const mixingRatioGKg = round2((EPS * eHpa * 1000) / Math.max(1, p - eHpa));
  const satMixingRatioGKg = round2((EPS * esHpa * 1000) / Math.max(1, p - esHpa));

  // Inverse Magnus for dew point T_d
  const gamma = Math.log(Math.max(1e-6, rh / 100)) + (17.67 * T) / (243.5 + T);
  const dewPointC = round1(clamp((243.5 * gamma) / (17.67 - gamma), -65, T));
  const dewDepressionC = round1(Math.max(0, T - dewPointC));
  const lclKm = round2(0.125 * dewDepressionC);
  const isSaturated = rh >= 99.5 || dewDepressionC <= 0.1;

  return {
    tempC: round1(T),
    rhPct: round1(rh),
    pressureHpa: round1(p),
    esHpa,
    eHpa,
    mixingRatioGKg,
    satMixingRatioGKg,
    dewPointC,
    dewDepressionC,
    lclKm,
    isSaturated,
    statusTh: isSaturated
      ? (T < 0
          ? 'อากาศอิ่มตัวแล้ว (RH = 100%) — ไอน้ำระเหิดกลับเป็นผลึกน้ำแข็งเกาะแกน'
          : 'อากาศอิ่มตัวแล้ว (RH = 100%) — ไอน้ำควบแน่นเป็นหยดน้ำเกาะแกน CCN')
      : `ยังไม่อิ่มตัว (ขาดความเย็นอีก ${dewDepressionC.toFixed(1)}°C จะแตะจุดน้ำค้าง Td)`
  };
}

/**
 * Computes Moist / Saturated Adiabatic Lapse Rate (SALR) in °C/km.
 * Releases latent heat of condensation -> smaller lapse rate (~4.5..7.5 °C/km) at warmer T.
 */
export function computeSalrCPerKm(tempC = 20, pressureHpa = 850) {
  const T = clamp(tempC, -40, 45);
  const TK = T + 273.15;
  const p = clamp(pressureHpa, 200, 1050);
  const es = computeSaturationVaporPressureHpa(T);
  const rs = (EPS * es) / Math.max(1, p - es); // kg/kg
  const Lv = 2.501e6;
  const Rd = 287.05;
  const Rv = 461.5;
  const cp = 1005.0;
  const num = 1 + (Lv * rs) / (Rd * TK);
  const den = 1 + (Lv * Lv * rs) / (cp * Rv * TK * TK);
  return round2(clamp(DALR_C_PER_KM * (num / den), 3.0, 9.5));
}

/**
 * Integrates ascending air parcel from 0 km up to parcelAltKm (0..6 km),
 * switching from DALR (9.8 °C/km) to SALR right at LCL.
 */
export function computeAdiabaticAscent({
  surfaceTempC = 30,
  surfaceRhPct = 68,
  parcelAltKm = 2.2,
  elrCPerKm = 6.5
} = {}) {
  const sHum = computeHumidityState({ tempC: surfaceTempC, rhPct: surfaceRhPct, pressureHpa: 1013.25 });
  const alt = clamp(parcelAltKm, 0, 6.0);
  const elr = clamp(elrCPerKm, -4, 13);
  const lclKm = sHum.lclKm;

  let parcelTempC = sHum.tempC;
  let salrAtTop = computeSalrCPerKm(parcelTempC, 1013.25);
  const dz = 0.05;
  const profile = [];
  let curZ = 0;

  while (true) {
    const pHpa = 1013.25 * Math.exp(-curZ / 8.4);
    const envTempC = sHum.tempC - elr * curZ;
    const isSat = curZ >= lclKm - 1e-6;
    const activeLapse = isSat ? computeSalrCPerKm(parcelTempC, pHpa) : DALR_C_PER_KM;
    salrAtTop = activeLapse;
    profile.push({
      altKm: round2(curZ),
      parcelTempC: round1(parcelTempC),
      envTempC: round1(envTempC),
      pressureHpa: round1(pHpa),
      isSaturated: isSat
    });
    if (alt - curZ <= 1e-6) break;
    let step = Math.min(dz, alt - curZ);
    if (curZ < lclKm - 1e-6 && curZ + step > lclKm) {
      step = lclKm - curZ;
    }
    const midZ = curZ + step * 0.5;
    const pMid = 1013.25 * Math.exp(-midZ / 8.4);
    const stepLapse = midZ >= lclKm ? computeSalrCPerKm(parcelTempC, pMid) : DALR_C_PER_KM;
    parcelTempC -= stepLapse * step;
    if (midZ >= lclKm) salrAtTop = stepLapse;
    curZ += step;
  }

  const pTop = 1013.25 * Math.exp(-alt / 8.4);
  const volumeRatio = round2((1013.25 / pTop) * ((parcelTempC + 273.15) / (sHum.tempC + 273.15)));
  const isSaturated = alt >= lclKm;
  const envTempAtTop = round1(sHum.tempC - elr * alt);
  const buoyancyDiffC = round1(parcelTempC - envTempAtTop);

  return {
    surfaceTempC: sHum.tempC,
    surfaceRhPct: sHum.rhPct,
    dewPointC: sHum.dewPointC,
    lclKm,
    parcelAltKm: round2(alt),
    parcelTempC: round1(parcelTempC),
    envTempC: envTempAtTop,
    buoyancyDiffC,
    pressureHpa: round1(pTop),
    volumeRatio,
    dalr: DALR_C_PER_KM,
    activeSalr: salrAtTop,
    isSaturated,
    profile,
    summaryTh: isSaturated
      ? `เหนือระดับควบแน่น LCL (${lclKm.toFixed(2)} km): เย็นตัวแบบ SALR (${salrAtTop.toFixed(1)} °C/km) • ก่อเมฆควบแน่น`
      : `ต่ำกว่าระดับควบแน่น LCL (${lclKm.toFixed(2)} km): เย็นตัวแบบ DALR (9.8 °C/km) • ยังไม่เกิดเมฆ`
  };
}
