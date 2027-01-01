/**
 * Pure Physics Module — Mode 3: Lifting Mechanisms, 10 WMO Cloud Genera, Fog,
 * Bergeron-Findeisen Ice-Crystal Process & 5 Precipitation Types
 * Zero DOM / Canvas imports. IPST Earth Science Additional Vol. 3 & POSN.
 */

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function round2(v) { return Math.round(v * 100) / 100; }

export const LIFTING_MECHANISMS = [
  {
    id: 'convection',
    nameTh: 'การพาความร้อน (Convection)',
    descTh: 'พื้นดินรับแสงแดดร้อนจัด อากาศเบาตัวลอยขึ้นตรง',
    clouds: ['Cu', 'Cb'],
    cloudSummaryTh: 'ลมร้อนลอยขึ้นเป็นลำแนวดิ่ง ก่อเมฆก้อน Cu และพัฒนาเป็นพายุฝนฟ้าคะนอง Cb'
  },
  {
    id: 'orographic',
    nameTh: 'ยกตัวหน้าภูเขา (Orographic)',
    descTh: 'ลมชื้นถูกบังคับไต่ขึ้นตามลาดเขารับลม',
    clouds: ['Cu', 'Sc', 'Ac', 'Ns', 'Cb'],
    cloudSummaryTh: 'ลมชื้นไต่ลาดเขาเกิดเมฆแผ่นฝนหน้าเขา (Ns, Sc) เมฆก้อน/พายุ (Cu, Cb) และเมฆคลื่นภูเขา (Ac)'
  },
  {
    id: 'frontal',
    nameTh: 'แนวปะทะอากาศ (Frontal)',
    descTh: 'มวลอากาศเย็นช้อนดันมวลอากาศอุ่นชื้นลอยขึ้น',
    clouds: ['Ci', 'Cs', 'As', 'Ns', 'Cu', 'Cb'],
    cloudSummaryTh: 'แนวปะทะอุ่นยกตัวลาดเกิดเมฆแผ่น Ci → Cs → As → Ns ส่วนแนวปะทะเย็นช้อนดันชันเกิด Cu → Cb'
  },
  {
    id: 'convergence',
    nameTh: 'การลู่เข้าหากัน (Convergence)',
    descTh: 'ลมผิวพื้นพัดชนกันบริเวณหย่อมความกดอากาศต่ำ (L) บังคับให้อากาศลอยตัว',
    clouds: ['Cu', 'Cb', 'Sc', 'Ac'],
    cloudSummaryTh: 'ลมผิวพื้นพัดเข้าหาหย่อม L ยกตัวกว้าง ก่อกลุ่มเมฆ Cu, Cb ร่วมกับ Sc และ Ac'
  }
];

export function getCloudsForLiftingMechanism(id) {
  const m = LIFTING_MECHANISMS.find((item) => item.id === id) || LIFTING_MECHANISMS[0];
  return Array.isArray(m.clouds) ? [...m.clouds] : [];
}

export function getLiftingMechanismInfo(id) {
  const m = LIFTING_MECHANISMS.find((item) => item.id === id) || LIFTING_MECHANISMS[0];
  const cloudObjs = (m.clouds || [])
    .map((code) => WMO_CLOUD_GENERA.find((c) => c.code === code))
    .filter(Boolean);
  return { ...m, cloudObjs };
}

export const WMO_CLOUD_GENERA = [
  { code: 'Ci', nameTh: 'เซอร์รัส (Cirrus)', group: 'high', baseKm: 7.5, topKm: 11.5, rainTh: 'ไม่มีฝน' },
  { code: 'Cc', nameTh: 'เซอร์โรคิวมูลัส (Cirrocumulus)', group: 'high', baseKm: 7.0, topKm: 10.0, rainTh: 'ไม่มีฝน' },
  { code: 'Cs', nameTh: 'เซอร์โรสเตรตัส (Cirrostratus)', group: 'high', baseKm: 6.5, topKm: 10.5, rainTh: 'เกิดพระอาทิตย์ทรงกลด' },
  { code: 'Ac', nameTh: 'อัลโตคิวมูลัส (Altocumulus)', group: 'mid', baseKm: 3.0, topKm: 5.5, rainTh: 'ฝนตกน้อยมาก' },
  { code: 'As', nameTh: 'อัลโตสเตรตัส (Altostratus)', group: 'mid', baseKm: 2.5, topKm: 5.8, rainTh: 'ฝนปรอยถึงปานกลาง' },
  { code: 'Ns', nameTh: 'นิมโบสเตรตัส (Nimbostratus)', group: 'low', baseKm: 0.6, topKm: 4.5, rainTh: 'ฝนตกพรำต่อเนื่อง' },
  { code: 'Sc', nameTh: 'สเตรโตคิวมูลัส (Stratocumulus)', group: 'low', baseKm: 0.8, topKm: 2.0, rainTh: 'ฝนละอองบางแห่ง' },
  { code: 'St', nameTh: 'สเตรตัส (Stratus)', group: 'low', baseKm: 0.2, topKm: 1.0, rainTh: 'หมอกหรือฝนปรอย' },
  { code: 'Cu', nameTh: 'คิวมูลัส (Cumulus)', group: 'vertical', baseKm: 0.9, topKm: 3.2, rainTh: 'อากาศดีถึงฝนซู่' },
  { code: 'Cb', nameTh: 'คิวมูโลนิมบัส (Cumulonimbus)', group: 'vertical', baseKm: 0.8, topKm: 12.0, rainTh: 'พายุฝนฟ้าคะนอง/ลูกเห็บ' }
];

export const FOG_TYPES = [
  { id: 'radiation', nameTh: 'หมอกแผ่รังสี (Radiation Fog)', descTh: 'คืนฟ้าโปร่งลมสงบ พื้นดินเย็นจนอากาศแตะจุดน้ำค้าง' },
  { id: 'advection', nameTh: 'หมอกลมพา (Advection Fog)', descTh: 'มวลอากาศอุ่นชื้นพัดเคลื่อนที่ในแนวราบผ่านพื้นดินหรือผิวน้ำที่เย็นกว่าจนควบแน่นเป็นหมอก' },
  { id: 'upslope', nameTh: 'หมอกลาดเขา (Upslope Fog)', descTh: 'อากาศชื้นพัดไต่ขึ้นตามลาดเขาแล้วเย็นตัวแบบอะเดียแบติก' }
];

/**
 * Computes saturation vapor pressure over supercooled liquid water vs ice
 * for sub-zero clouds (Bergeron-Findeisen mechanism).
 */
export function computeBergeronState(tempC = -12) {
  const T = clamp(tempC, -40, 0);
  const esWaterHpa = round2(6.112 * Math.exp((17.67 * T) / (T + 243.5)));
  const esIceHpa = round2(6.112 * Math.exp((22.46 * T) / (T + 272.62)));
  const diffHpa = round2(Math.max(0, esWaterHpa - esIceHpa));
  return {
    tempC: T,
    esWaterHpa,
    esIceHpa,
    diffHpa,
    iceGrowthActive: diffHpa > 0.02,
    summaryTh: diffHpa === 0
      ? `ที่ 0°C: eₛ(น้ำ) และ eₛ(น้ำแข็ง) เท่ากันที่ ${esWaterHpa} hPa`
      : (diffHpa > 0.15
          ? `ที่ ${T}°C: eₛ(น้ำ) = ${esWaterHpa} hPa > eₛ(น้ำแข็ง) = ${esIceHpa} hPa (Δ = ${diffHpa} hPa) — ไอน้ำแพร่จากหยดน้ำไปเกาะผลึกน้ำแข็งโตเร็ว`
          : `ความแตกต่างความดันไอเล็กน้อย (Δ = ${diffHpa} hPa)`)
  };
}

export function computeBergeronCurve(steps = 80) {
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const T = -40 + (i / steps) * 40;
    const esWaterHpa = 6.112 * Math.exp((17.67 * T) / (T + 243.5));
    const esIceHpa = 6.112 * Math.exp((22.46 * T) / (T + 272.62));
    const diffHpa = Math.max(0, esWaterHpa - esIceHpa);
    out.push({ tempC: T, esWaterHpa, esIceHpa, diffHpa });
  }
  return out;
}

/**
 * Classifies all 5 precipitation types from vertical temperature profile & updraft strength.
 */
export function classifyPrecipitationProfile({
  surfaceTempC = 22,
  warmLayerMaxC = 18,
  warmLayerDepthKm = 2.0,
  updraftMs = 8
} = {}) {
  const sT = clamp(surfaceTempC, -20, 40);
  const wMax = clamp(warmLayerMaxC, -15, 30);
  const wDepth = clamp(warmLayerDepthKm, 0, 4.0);
  const up = clamp(updraftMs, 0, 45);

  let id = 'rain';
  let nameTh = 'ฝน (Rain)';
  let noteTh = 'ผลึกน้ำแข็งหรือหยดเมฆละลายและตกถึงพื้นในรูปของเหลว';

  if (up >= 22 && (sT > -5 || wMax >= 0)) {
    id = 'hail';
    nameTh = 'ลูกเห็บ (Hail)';
    noteTh = 'กระแสลมยกตัวรุนแรงใน Cb พัดก้อนน้ำแข็งวนสลับชั้นเย็น-อุ่นหลายรอบจนใหญ่หนัก';
  } else if (sT <= 0) {
    if (wMax <= 0.5 || wDepth < 0.45) {
      id = 'snow';
      nameTh = 'หิมะ (Snow)';
      noteTh = 'อุณหภูมิต่ำกว่า 0°C ตลอดคอลัมน์อากาศ ผลึกน้ำแข็งตกถึงพื้นโดยไม่ละลาย';
    } else if (wDepth <= 1.2) {
      id = 'sleet';
      nameTh = 'เม็ดน้ำแข็ง (Sleet)';
      noteTh = 'หิมะละลายผ่านชั้นอุ่นบางๆ แล้วแข็งตัวกลับเป็นเม็ดน้ำแข็งก่อนถึงพื้น';
    } else {
      id = 'freezing-rain';
      nameTh = 'ฝนเยือกแข็ง (Freezing Rain)';
      noteTh = 'หยดฝนเหลวเย็นยิ่งยวดตกลงมากระทบพื้นผิวที่เย็นจัดต่ำกว่า 0°C แล้วแข็งเคลือบผิว';
    }
  }

  return {
    id,
    nameTh,
    noteTh,
    surfaceTempC: sT,
    warmLayerMaxC: wMax,
    warmLayerDepthKm: wDepth,
    updraftMs: up
  };
}
