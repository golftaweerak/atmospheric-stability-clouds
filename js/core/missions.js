/**
 * 8 Auto-Graded Interactive Missions (v2 — Full 1A..4B Coverage)
 * Pure ES Module (zero DOM / Canvas imports).
 */

import { computeHumidityState, computeAdiabaticAscent } from './physics-humidity-adiabatic.js?v=2';
import { computeStabilityProfile, computeInversionPm25State } from './physics-stability-inversion.js?v=2';
import { computeBergeronState, classifyPrecipitationProfile } from './physics-clouds-precip.js?v=2';
import { computeThunderstormStage, computeLightningDistance, computeTornadoShearState } from './physics-thunderstorm-severe.js?v=2';

export const LAB_MISSIONS = [
  {
    id: 'm1-dewpoint',
    titleTh: '1. ทำให้อากาศอิ่มตัวแตะจุดน้ำค้าง',
    goalTh: 'ปรับความชื้นสัมพัทธ์จนอากาศอิ่มตัว (RH ≥ 99.5%) และลดระยะห่าง T − Td เหลือ 0°C',
    hintTh: 'เลื่อนสไลเดอร์ความชื้นสัมพัทธ์ (RH) ขึ้นไปที่ 100%',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1A', tempC: 24, rhPct: 100 }
  },
  {
    id: 'm2-lcl-adiabatic',
    titleTh: '2. ยกก้อนอากาศทะลุฐานเมฆ LCL',
    goalTh: 'ยกก้อนอากาศให้ถึงหรือสูงกว่าระดับควบแน่น LCL จนเปลี่ยนเป็นอัตราอะเดียแบติกอิ่มตัว (SALR)',
    hintTh: 'เพิ่มความชื้นผิวดินหรือยกความสูงก้อนอากาศขึ้นเหนือ LCL (> 2.5 km)',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1B', surfaceTempC: 30, surfaceRhPct: 75, parcelAltKm: 3.0 }
  },
  {
    id: 'm3-conditional-cape',
    titleTh: '3. สร้างสภาวะไร้เสถียรภาพแบบมีเงื่อนไข',
    goalTh: 'ปรับค่า ELR ให้อยู่ในสภาวะ Conditional Instability และมี CAPE > 1,000 J/kg',
    hintTh: 'ตั้ง ELR ประมาณ 7.8 °C/km และความชื้นผิวดิน ~78%',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2A', surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8, forcedLiftKm: 2.2 }
  },
  {
    id: 'm4-pm25-breakup',
    titleTh: '4. สลายชั้นอุณหภูมิผกผันลดฝุ่น PM2.5',
    goalTh: 'เลื่อนเวลาจากเช้ามืดไปช่วงบ่ายให้ชั้นผกผันสลายและฝุ่น PM2.5 ลดต่ำกว่า 37.5 µg/m³',
    hintTh: 'เลื่อนเวลาไปช่วง 13:00–15:00 น. หรือเพิ่มความเร็วลม',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2B', hourOfDay: 14.0, windSpeedMs: 3.2 }
  },
  {
    id: 'm5-orographic-fog',
    titleTh: '5. จำลองเมฆหน้าเขา & หมอกลาดเขา',
    goalTh: 'ตั้งกลไกยกตัวแบบหน้าภูเขา (Orographic) คู่กับหมอกลาดเขา (Upslope Fog) และเลือกเมฆ Cs หรือ Cb',
    hintTh: 'เลือกกลไก "ยกตัวหน้าภูเขา" และชนิดหมอก "หมอกลาดเขา" ในแผงตัวแปร 3A',
    solvePatch: { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'orographic', fogType: 'upslope', selectedCloudCode: 'Cb' }
  },
  {
    id: 'm6-bergeron-sleet',
    titleTh: '6. สร้างเม็ดน้ำแข็ง (Sleet) ในเมฆเย็น',
    goalTh: 'เปิดโหมดเมฆเย็น (Bergeron) ที่อุณหภูมิราว −12°C และปรับโปรไฟล์อากาศจนเกิดเม็ดน้ำแข็ง (Sleet)',
    hintTh: 'ผิวพื้น ≤ 0°C ชั้นอุ่นกลางหนา 0.5–1.2 km (เช่น กดปุ่มพรีเซ็ตเม็ดน้ำแข็ง)',
    solvePatch: { activeMode: 'mode3', mode3SubView: '3B', microMode: 'bergeron', bergeronTempC: -12, precipSurfaceT: -2, precipWarmMaxT: 3, precipWarmDepthKm: 0.8, precipUpdraftMs: 4 }
  },
  {
    id: 'm7-mature-lightning',
    titleTh: '7. ประเมินอันตรายพายุเจริญเต็มที่',
    goalTh: 'เข้าสู่ระยะเจริญเต็มที่ (Mature Stage) และปรับเวลาหน่วงฟ้าแลบ–ฟ้าร้องให้พายุอยู่ใกล้กว่า 1.5 km',
    hintTh: 'กด "เจริญเต็มที่" และลดเวลาหน่วงเหลือไม่เกิน 4.0 วินาที',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4A', stormStage: 'mature', lightningDelaySec: 3.0, surfaceTempC: 30 }
  },
  {
    id: 'm8-supercell-ef4',
    titleTh: '8. ก่อตัวทอร์นาโดรุนแรง (EF3 ขึ้นไป)',
    goalTh: 'เพิ่มลมเฉือนแนวดิ่ง (≥ 9 m/s/km) และพลังงาน CAPE จนเกิดเมโซไซโคลนและทอร์นาโดระดับ EF3–EF5',
    hintTh: 'เลื่อนลมเฉือนขึ้นราว 10.5 m/s/km และ CAPE ราว 3,800 J/kg',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4B', windShearMsPerKm: 10.5, tornadoCapeJKg: 3800 }
  }
];

export function evaluateMission(missionId, state) {
  const mission = LAB_MISSIONS.find((m) => m.id === missionId);
  if (!mission) return null;
  let results = [];
  if (missionId === 'm1-dewpoint') {
    const h = computeHumidityState({ tempC: state.tempC, rhPct: state.rhPct });
    results = [
      { label: 'ความชื้นสัมพัทธ์ ≥ 99.5%', pass: h.rhPct >= 99.5 },
      { label: 'สถานะอิ่มตัว (T ≈ Td)', pass: h.isSaturated }
    ];
  } else if (missionId === 'm2-lcl-adiabatic') {
    const ad = computeAdiabaticAscent(state);
    results = [
      { label: 'ความสูงก้อนอากาศ ≥ LCL', pass: ad.parcelAltKm >= ad.lclKm },
      { label: 'ใช้อัตราเย็นตัว SALR', pass: ad.isSaturated }
    ];
  } else if (missionId === 'm3-conditional-cape') {
    const st = computeStabilityProfile(state);
    results = [
      { label: 'สภาวะ Conditional Instability', pass: st.regime === 'conditional' },
      { label: 'พลังงานลอยตัว CAPE > 1,000 J/kg', pass: st.capeJKg > 1000 }
    ];
  } else if (missionId === 'm4-pm25-breakup') {
    const inv = computeInversionPm25State(state);
    results = [
      { label: 'ชั้นอุณหภูมิผกผันสลายตัว', pass: !inv.inversionActive },
      { label: 'ฝุ่น PM2.5 < 37.5 µg/m³', pass: inv.pm25UgM3 < 37.5 }
    ];
  } else if (missionId === 'm5-orographic-fog') {
    results = [
      { label: 'กลไกยกตัวหน้าภูเขา (Orographic)', pass: state.liftingMechanism === 'orographic' },
      { label: 'เปิดหมอกลาดเขา (Upslope Fog)', pass: state.fogType === 'upslope' },
      { label: 'เลือกเมฆ Cs หรือ Cb', pass: state.selectedCloudCode === 'Cs' || state.selectedCloudCode === 'Cb' }
    ];
  } else if (missionId === 'm6-bergeron-sleet') {
    const b = computeBergeronState(state.bergeronTempC);
    const p = classifyPrecipitationProfile({
      surfaceTempC: state.precipSurfaceT,
      warmLayerMaxC: state.precipWarmMaxT,
      warmLayerDepthKm: state.precipWarmDepthKm,
      updraftMs: state.precipUpdraftMs
    });
    results = [
      { label: 'โหมดเมฆเย็น Bergeron (diff > 0.15 hPa)', pass: state.microMode === 'bergeron' && b.diffHpa > 0.15 },
      { label: 'เกิดเม็ดน้ำแข็ง (Sleet)', pass: p.id === 'sleet' }
    ];
  } else if (missionId === 'm7-mature-lightning') {
    const st = computeThunderstormStage(state.stormStage);
    const lt = computeLightningDistance({ delaySec: state.lightningDelaySec, airTempC: state.surfaceTempC });
    results = [
      { label: 'พายุระยะเจริญเต็มที่ (Mature)', pass: st.id === 'mature' },
      { label: 'ระยะฟ้าผ่า < 1.5 km', pass: lt.distanceKm < 1.5 }
    ];
  } else if (missionId === 'm8-supercell-ef4') {
    const tn = computeTornadoShearState({ windShearMsPerKm: state.windShearMsPerKm, capeJKg: state.tornadoCapeJKg });
    results = [
      { label: 'เกิดเมโซไซโคลน (Mesocyclone)', pass: tn.mesocycloneActive },
      { label: 'ระดับทอร์นาโด EF3–EF5', pass: /^EF[345]$/.test(tn.efScale) }
    ];
  }
  const passedCount = results.filter((r) => r.pass).length;
  return { mission, results, passedCount, totalCount: results.length, completed: passedCount === results.length };
}
