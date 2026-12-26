/**
 * Pure Physics Module — Mode 4: Single-Cell Thunderstorm (3 Stages), Lightning Distance & Tornado EF0-EF5
 * Zero DOM / Canvas imports. IPST Earth Science Additional Vol. 3 & POSN.
 */

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function round1(v) { return Math.round(v * 10) / 10; }
function round2(v) { return Math.round(v * 100) / 100; }

export const THUNDERSTORM_STAGES = [
  {
    id: 'cumulus',
    nameTh: 'ระยะก่อตัว (Cumulus Stage)',
    updraftMs: 12,
    downdraftMs: 0,
    rainIntensity: 0.05,
    lightningLevel: 0.1,
    descTh: 'มีเฉพาะกระแสอากาศไหลขึ้น (Updraft) อุ่นชื้น เมฆขยายยอดสูงอย่างรวดเร็ว ยังไม่มีฝนตกถึงพื้น'
  },
  {
    id: 'mature',
    nameTh: 'ระยะเจริญเต็มที่ (Mature Stage)',
    updraftMs: 24,
    downdraftMs: 18,
    rainIntensity: 1.0,
    lightningLevel: 1.0,
    descTh: 'มีทั้ง Updraft และ Downdraft เกิดยอดทั่ง Anvil ฝนตกหนัก ลมกระโชก (Gust Front / Microburst) ฟ้าผ่าและลูกเห็บ'
  },
  {
    id: 'dissipating',
    nameTh: 'ระยะสลายตัว (Dissipating Stage)',
    updraftMs: 2,
    downdraftMs: 10,
    rainIntensity: 0.25,
    lightningLevel: 0.2,
    descTh: 'กระแสอากาศเย็นไหลลง (Downdraft) แผ่ปกคลุมตัดขาดอากาศอุ่นชื้น ฝนซาลงและเมฆค่อยๆ สลายตัว'
  }
];

export function computeThunderstormStage(stageId = 'mature') {
  return THUNDERSTORM_STAGES.find((s) => s.id === stageId) || THUNDERSTORM_STAGES[1];
}

/**
 * Estimates lightning strike distance from flash-to-thunder time delay Δt
 * using temperature-adjusted speed of sound: v_s ≈ 331.3 + 0.606 * T (m/s).
 */
export function computeLightningDistance({ delaySec = 4.5, airTempC = 30 } = {}) {
  const dt = clamp(delaySec, 0, 30);
  const T = clamp(airTempC, -10, 45);
  const soundSpeedMs = round1(331.3 + 0.606 * T);
  const distanceM = Math.round(dt * soundSpeedMs);
  const distanceKm = round2(distanceM / 1000);
  let hazardTh = 'ปลอดภัยขึ้น (พายุอยู่ไกล)';
  if (distanceKm < 1.5) hazardTh = 'อันตรายสูงมาก (รีบเข้าอาคารทันที)';
  else if (distanceKm < 5.0) hazardTh = 'ระมัดระวังสูง (พายุเข้าใกล้)';
  return { delaySec: round1(dt), airTempC: round1(T), soundSpeedMs, distanceM, distanceKm, hazardTh };
}

/**
 * Computes Mesocyclone tilt & Enhanced Fujita tornado rating (EF0..EF5) from wind shear and CAPE.
 */
export function computeTornadoShearState({ windShearMsPerKm = 6.0, capeJKg = 2200 } = {}) {
  const shear = clamp(windShearMsPerKm, 0, 14);
  const cape = clamp(capeJKg, 0, 4800);
  const mesocycloneActive = shear >= 4.0 && cape >= 1000;
  // Calibrated so shear=4, cape=1000 -> ~108 km/h (EF0); 6, 2200 -> ~183 km/h (EF2);
  // 10.5, 3800 -> ~299 km/h (EF4); 13.5, 4600 -> ~360 km/h (EF5).
  const rawWindKmh = mesocycloneActive
    ? 108 + (shear - 4.0) * 18.0 + (Math.sqrt(cape) - Math.sqrt(1000)) * 2.45
    : 45 + shear * 6;
  const windKmh = Math.round(clamp(rawWindKmh, 45, 360));

  let efScale = 'ไม่มีทอร์นาโด';
  let damageTh = 'ลมเฉือนหรือ CAPE ยังไม่เพียงพอให้เกิดเมโซไซโคลน';
  if (mesocycloneActive) {
    if (windKmh > 322) { efScale = 'EF5'; damageTh = 'ทำลายล้างรุนแรงสูงสุด (> 322 km/h)'; }
    else if (windKmh >= 267) { efScale = 'EF4'; damageTh = 'ความเสียหายร้ายแรง (267–322 km/h)'; }
    else if (windKmh >= 218) { efScale = 'EF3'; damageTh = 'ความเสียหายหนักมาก (218–266 km/h)'; }
    else if (windKmh >= 178) { efScale = 'EF2'; damageTh = 'หลังคาเปิด ต้นไม้โค่น (178–217 km/h)'; }
    else if (windKmh >= 138) { efScale = 'EF1'; damageTh = 'เสียหายปานกลาง (138–177 km/h)'; }
    else { efScale = 'EF0'; damageTh = 'เสียหายเล็กน้อย (105–137 km/h)'; }
  }

  return {
    windShearMsPerKm: round1(shear),
    capeJKg: Math.round(cape),
    mesocycloneActive,
    windKmh,
    efScale,
    damageTh
  };
}
