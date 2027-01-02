/**
 * 12 Curated Quick Scenarios & Dynamic Mechanism Summary (v2 — Full 1A..4B)
 * Pure ES Module (zero DOM / Canvas imports).
 */

import { computeHumidityState, computeAdiabaticAscent } from './physics-humidity-adiabatic.js?v=48';
import { computeStabilityProfile, computeInversionPm25State } from './physics-stability-inversion.js?v=48';
import { WMO_CLOUD_GENERA, FOG_TYPES, computeBergeronState, classifyPrecipitationProfile , getCloudsForLiftingMechanism, LIFTING_MECHANISMS } from './physics-clouds-precip.js?v=48';
import { computeThunderstormStage, computeLightningDistance, computeTornadoShearState } from './physics-thunderstorm-severe.js?v=48';

export const GLOSSARY_TERMS = {
  DALR: {
    titleTh: 'DALR (Γd) — อัตราอะเดียแบติกแห้ง',
    bodyTh: 'อัตราการลดอุณหภูมิของก้อนอากาศไม่อิ่มตัวเมื่อยกตัวขึ้นแบบไม่แลกเปลี่ยนความร้อน มีค่าคงที่ประมาณ 9.8 °C/km ตามสมการ g/cₚ',
    formulaLatex: '\\Gamma_d = \\frac{g}{c_p} \\approx 9.8\\ ^\\circ\\mathrm{C/km}'
  },
  SALR: {
    titleTh: 'SALR (Γm) — อัตราอะเดียแบติกอิ่มตัว',
    bodyTh: 'อัตราการลดอุณหภูมิของก้อนอากาศอิ่มตัวเหนือระดับ LCL ซึ่งช้ากว่า DALR (ราว 4–7 °C/km) เพราะไอน้ำที่ควบแน่นคายความร้อนแฝงออกมา',
    formulaLatex: '\\Gamma_m < \\Gamma_d\\quad (\\approx 4\\text{–}7\\ ^\\circ\\mathrm{C/km})'
  },
  ELR: {
    titleTh: 'ELR — อัตราการลดอุณหภูมิสิ่งแวดล้อม',
    bodyTh: 'อัตราการลดอุณหภูมิของบรรยากาศโดยรอบตามความสูงที่วัดได้จริง ใช้เปรียบเทียบกับ DALR และ SALR เพื่อตัดสินเสถียรภาพอากาศทั้ง 4 สภาวะ',
    formulaLatex: '\\mathrm{ELR} = -\\frac{\\Delta T_{\\mathrm{env}}}{\\Delta z}'
  },
  LCL: {
    titleTh: 'LCL — ระดับความสูงของการควบแน่น',
    bodyTh: 'ระดับความสูงที่ก้อนอากาศซึ่งถูกยกตัวเย็นลงจนเท่าจุดน้ำค้าง (RH 100%) และเริ่มก่อฐานเมฆ ประมาณได้จาก LCL ≈ 0.125 × (T − Td) km',
    formulaLatex: 'z_{\\mathrm{LCL}} \\approx 0.125\\,(T - T_d)\\ \\mathrm{km}'
  },
  LFC: {
    titleTh: 'LFC — ระดับการพาความร้อนอิสระ',
    bodyTh: 'ระดับความสูงที่ก้อนอากาศอิ่มตัวเริ่มมีอุณหภูมิอุ่นกว่าอากาศรอบข้าง ทำให้เกิดแรงลอยตัวสุทธิพุ่งขึ้นเองโดยไม่ต้องใช้แรงยกบังคับ',
    formulaLatex: 'T_{\\mathrm{parcel}}(z_{\\mathrm{LFC}}) = T_{\\mathrm{env}}(z_{\\mathrm{LFC}})'
  },
  CAPE: {
    titleTh: 'CAPE — พลังงานศักย์ของการพาความร้อน',
    bodyTh: 'พื้นที่บวกบนแผนภาพ T–z เหนือ LFC (หน่วย J/kg) บ่งชี้พลังงานที่ขับเคลื่อนกระแสอากาศยกตัวและขนาดความรุนแรงของพายุฝนฟ้าคะนอง',
    formulaLatex: '\\mathrm{CAPE} = \\int_{\\mathrm{LFC}}^{\\mathrm{EL}} g\\,\\frac{T_p - T_e}{T_e}\\,dz'
  },
  CIN: {
    titleTh: 'CIN — พลังงานยับยั้งการพาความร้อน',
    bodyTh: 'พื้นที่ลบใต้ LFC (หน่วย J/kg) ทำหน้าที่เหมือนฝาปิดกดทับไม่ให้ก้อนอากาศพุ่งขึ้นเป็นพายุ หากมีแรงยกบังคับไม่พอจะไม่เกิดเมฆ Cb',
    formulaLatex: '\\mathrm{CIN} = \\int_{0}^{\\mathrm{LFC}} g\\,\\frac{T_p - T_e}{T_e}\\,dz < 0'
  }
};

export const QUICK_SCENARIOS = [
  {
    id: 'dewpoint-sat', mode: 'mode1', subView: '1A',
    titleTh: 'อากาศอิ่มตัวแตะจุดน้ำค้าง (RH 100%)',
    descTh: 'ลดอุณหภูมิลงจนเท่าจุดน้ำค้าง Td ไอน้ำควบแน่นเป็นหยดน้ำทันที',
    patch: { activeMode: 'mode1', mode1SubView: '1A', tempC: 24, rhPct: 100 }
  },
  {
    id: 'adiabatic-cloud', mode: 'mode1', subView: '1B',
    titleTh: 'ก้อนอากาศทะลุระดับฐานเมฆ LCL',
    descTh: 'ยกก้อนอากาศขึ้นสูง 2.8 km เปลี่ยนจาก DALR เป็น SALR ก่อเมฆเหนือ LCL',
    patch: { activeMode: 'mode1', mode1SubView: '1B', surfaceTempC: 30, surfaceRhPct: 72, parcelAltKm: 2.8 }
  },
  {
    id: 'conditional-storm', mode: 'mode2', subView: '2A',
    titleTh: 'ไร้เสถียรภาพแบบมีเงื่อนไข (CAPE สูง)',
    descTh: 'SALR < ELR < DALR เกิดชั้น CIN เล็กน้อยก่อนพุ่งทะลุ LFC เป็นเมฆ Cb',
    patch: { activeMode: 'mode2', mode2SubView: '2A', surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8, forcedLiftKm: 2.2 }
  },
  {
    id: 'absolute-stable', mode: 'mode2', subView: '2A',
    titleTh: 'บรรยากาศมีเสถียรภาพสัมบูรณ์',
    descTh: 'ELR ต่ำกว่า SALR ก้อนอากาศเย็นกว่าสิ่งแวดล้อมและจมกลับสู่พื้น',
    patch: { activeMode: 'mode2', mode2SubView: '2A', surfaceTempC: 28, surfaceRhPct: 65, elrCPerKm: 3.4, forcedLiftKm: 1.4 }
  },
  {
    id: 'pm25-dawn-trap', mode: 'mode2', subView: '2B',
    titleTh: 'แอ่งกระทะเช้ามืด (ฝุ่น PM2.5 วิกฤต)',
    descTh: 'เวลา 06:00 น. ชั้นอุณหภูมิผกผันกดทับต่ำ กักขังฝุ่นควันในหุบเขา',
    patch: { activeMode: 'mode2', mode2SubView: '2B', hourOfDay: 6.0, inversionStrengthC: 6.5, emissionIndex: 1.5, windSpeedMs: 0.9 }
  },
  {
    id: 'pm25-afternoon-vent', mode: 'mode2', subView: '2B',
    titleTh: 'ช่วงบ่ายฟ้าเปิด (ฝุ่นกระจายตัว)',
    descTh: 'แดดบ่ายอุ่นพื้นดินทำลายฝาชีผกผัน ลมแรงช่วยระบายฝุ่นออกจากแอ่ง',
    patch: { activeMode: 'mode2', mode2SubView: '2B', hourOfDay: 14.5, inversionStrengthC: 4.5, emissionIndex: 1.0, windSpeedMs: 3.6 }
  },
  {
    id: 'cs-halo-advection', mode: 'mode3', subView: '3A',
    titleTh: 'เมฆ Cs ทรงกลด 22° & หมอกลมพา',
    descTh: 'ม่านเมฆน้ำแข็งชั้นสูงหักเหแสงอาทิตย์ คู่กับหมอกทะเลพัดขึ้นฝั่ง',
    patch: { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'frontal', fogType: 'advection', selectedCloudCode: 'Cs' }
  },
  {
    id: 'orographic-cb', mode: 'mode3', subView: '3A',
    titleTh: 'เมฆพายุ Cb & หมอกลาดเขา',
    descTh: 'ลมชื้นถูกภูเขาบังคับยกตัวก่อเมฆฝนฟ้าคะนองและหมอกคลุมสันเขา',
    patch: { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'orographic', fogType: 'upslope', selectedCloudCode: 'Cb' }
  },
  {
    id: 'bergeron-snow', mode: 'mode3', subView: '3B',
    titleTh: 'เมฆเย็นเบอร์เจอรอง & หิมะ (−12°C)',
    descTh: 'eₛ เหนือน้ำสูงกว่าน้ำแข็งมากที่สุด ผลึกน้ำแข็งโตเร็วและตกเป็นหิมะ',
    patch: { activeMode: 'mode3', mode3SubView: '3B', microMode: 'bergeron', bergeronTempC: -12, precipSurfaceT: -3, precipWarmMaxT: -1, precipWarmDepthKm: 0.2, precipUpdraftMs: 4 }
  },
  {
    id: 'warm-rain-tropical', mode: 'mode3', subView: '3B',
    titleTh: 'เมฆอุ่นชนรวมตัว (ฝนเขตร้อน)',
    descTh: 'หยดน้ำขนาดใหญ่ตกชนรวมหยดเล็กในกระแสอากาศยกตัวเขตร้อน',
    patch: { activeMode: 'mode3', mode3SubView: '3B', microMode: 'warm', bergeronTempC: -4, precipSurfaceT: 28, precipWarmMaxT: 22, precipWarmDepthKm: 2.6, precipUpdraftMs: 8 }
  },
  {
    id: 'mature-cb', mode: 'mode4', subView: '4A',
    titleTh: 'พายุฝนฟ้าคะนองระยะเจริญเต็มที่',
    descTh: 'มีทั้ง Updraft & Downdraft ฝนตกหนัก ยอดทั่ง Anvil และฟ้าผ่าใกล้ตัว',
    patch: { activeMode: 'mode4', mode4SubView: '4A', stormStage: 'mature', lightningDelaySec: 3.0 }
  },
  {
    id: 'supercell-ef4', mode: 'mode4', subView: '4B',
    titleTh: 'ซูเปอร์เซลล์ทอร์นาโดรุนแรง (EF4)',
    descTh: 'ลมเฉือนแนวดิ่งสูงคู่ CAPE จัด สร้างเมโซไซโคลนและงวงพายุโค้งบิด',
    patch: { activeMode: 'mode4', mode4SubView: '4B', windShearMsPerKm: 11.0, tornadoCapeJKg: 4100 }
  }
];

export function getActiveParamSubview(state = {}) {
  if (state.activeMode === 'mode1') return state.mode1SubView || '1A';
  if (state.activeMode === 'mode2') return state.mode2SubView || '2A';
  if (state.activeMode === 'mode3') return state.mode3SubView || '3A';
  if (state.activeMode === 'mode4') return state.mode4SubView || '4A';
  return 'charts';
}

export function computeDynamicMechanismSummary(state = {}) {
  const sub = getActiveParamSubview(state);
  if (sub === '1A') {
    const h = computeHumidityState({ tempC: state.tempC, rhPct: state.rhPct });
    return {
      titleTh: `ความชื้น & จุดน้ำค้าง (RH ${h.rhPct}% • Td ${h.dewPointC}°C)`,
      bodyTh: `${h.statusTh} • e = ${h.eHpa} / eₛ = ${h.esHpa} hPa • LCL ≈ ${h.lclKm} km`
    };
  }
  if (sub === '1B') {
    const ad = computeAdiabaticAscent(state);
    return {
      titleTh: `อะเดียแบติก (${ad.parcelAltKm} km • T ก้อนอากาศ ${ad.parcelTempC}°C)`,
      bodyTh: ad.summaryTh
    };
  }
  if (sub === '2A') {
    const st = computeStabilityProfile(state);
    return {
      titleTh: `${st.regimeTh} (CAPE ${st.capeJKg} J/kg)`,
      bodyTh: `ELR ${st.elrCPerKm}°C/km • LCL ${st.lclKm} km • CIN ${st.cinJKg} J/kg • ${st.cloudMorphTh}`
    };
  }
  if (sub === '2B') {
    const inv = computeInversionPm25State(state);
    const totalMin = Math.round(inv.hourOfDay * 60) % 1440;
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    return {
      titleTh: `อุณหภูมิผกผัน ${hh}:${mm} น. • PM2.5 = ${inv.pm25UgM3} µg/m³`,
      bodyTh: `เพดานผสมอากาศ ${inv.mixingHeightM} m • ${inv.aqiLevelTh}`
    };
  }
  if (sub === '3A') {
    const cl = WMO_CLOUD_GENERA.find((c) => c.code === state.selectedCloudCode);
    const fog = FOG_TYPES.find((f) => f.id === state.fogType);
    const lift = LIFTING_MECHANISMS.find((m) => m.id === state.liftingMechanism) || LIFTING_MECHANISMS[0];
    const liftClouds = getCloudsForLiftingMechanism(lift.id);
    return {
      titleTh: cl ? `เมฆ ${cl.nameTh} (${cl.baseKm}–${cl.topKm} km)` : 'เมฆ 10 สกุลมาตรฐาน WMO',
      bodyTh: `${cl ? cl.rainTh : 'คลิกเมฆเพื่อดูข้อมูล'} • หมอก: ${fog ? fog.nameTh : 'ไม่มี'}`
    };
  }
  if (sub === '3B') {
    const b = computeBergeronState(state.bergeronTempC);
    const p = classifyPrecipitationProfile({
      surfaceTempC: state.precipSurfaceT,
      warmLayerMaxC: state.precipWarmMaxT,
      warmLayerDepthKm: state.precipWarmDepthKm,
      updraftMs: state.precipUpdraftMs
    });
    const modeLbl = state.microMode === 'warm' ? 'เมฆอุ่นชนรวมตัว' : 'เบอร์เจอรอง';
    return {
      titleTh: `${modeLbl} • ${p.nameTh}`,
      bodyTh: `${state.microMode === 'warm' ? 'หยดน้ำใหญ่ตกชนรวมหยดเล็กเป็นฝน' : b.summaryTh} • ${p.noteTh}`
    };
  }
  if (sub === '4A') {
    const st = computeThunderstormStage(state.stormStage);
    const lt = computeLightningDistance({ delaySec: state.lightningDelaySec, airTempC: state.surfaceTempC });
    return {
      titleTh: `${st.nameTh} • ฟ้าผ่าห่าง ${lt.distanceKm} km`,
      bodyTh: `${st.descTh} (${lt.hazardTh})`
    };
  }
  if (sub === '4B') {
    const tn = computeTornadoShearState({ windShearMsPerKm: state.windShearMsPerKm, capeJKg: state.tornadoCapeJKg });
    return {
      titleTh: `ทอร์นาโด & ลมเฉือน: ${tn.efScale} (${tn.windKmh} km/h)`,
      bodyTh: `${tn.damageTh} (หมายเหตุ: ค่า CAPE และลมเฉือนแนวดิ่งบ่งชี้ศักยภาพสภาพแวดล้อมของการเกิดซูเปอร์เซลล์ ส่วนระดับ EF0–EF5 จริงประเมินจากความเสียหายหลังพายุพัดผ่าน)`
    };
  }
  return {
    titleTh: 'กราฟวิเคราะห์ข้อมูล',
    bodyTh: 'รวมกราฟสมการ Magnus, T–z CAPE/CIN, เบอร์เจอรอง และฝุ่น PM2.5 ตลอด 24 ชั่วโมง'
  };
}
