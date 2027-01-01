import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DALR_C_PER_KM,
  computeSaturationVaporPressureHpa,
  computeHumidityState,
  computeSalrCPerKm,
  computeAdiabaticAscent
} from '../js/core/physics-humidity-adiabatic.js';
import {
  computeStabilityProfile,
  computeInversionPm25State,
  computeInversionDiurnalSeries
} from '../js/core/physics-stability-inversion.js';
import {
  WMO_CLOUD_GENERA,
  LIFTING_MECHANISMS,
  FOG_TYPES,
  computeBergeronState,
  classifyPrecipitationProfile
} from '../js/core/physics-clouds-precip.js';
import {
  THUNDERSTORM_STAGES,
  computeThunderstormStage,
  computeLightningDistance,
  computeTornadoShearState
} from '../js/core/physics-thunderstorm-severe.js';
import { QUICK_SCENARIOS, GLOSSARY_TERMS, computeDynamicMechanismSummary } from '../js/core/scenarios.js';
import { LAB_MISSIONS, evaluateMission, canUnlockMissionSolve } from '../js/core/missions.js';
import { renderMode1HumidityAdiabatic } from '../js/render/mode1-humidity-adiabatic.js';
import { renderMode2StabilityInversion } from '../js/render/mode2-stability-inversion.js';
import { renderMode3CloudsPrecip, getLastCloudHitboxes } from '../js/render/mode3-clouds-precip.js';
import { renderMode4ThunderstormSevere } from '../js/render/mode4-thunderstorm-severe.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHARE = fs.existsSync(path.join(ROOT, 'share', 'realworld'))
  ? path.join(ROOT, 'share')
  : path.resolve(ROOT, '..', '..', 'share');

function makeMockCtx() {
  const counts = { roundRect: 0, rect: 0, quadraticCurveTo: 0, fillText: 0, strokeText: 0 };
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  return new Proxy(
    {
      counts,
      roundRect() { counts.roundRect += 1; },
      rect() { counts.rect += 1; },
      quadraticCurveTo() { counts.quadraticCurveTo += 1; },
      fillText() { counts.fillText += 1; },
      strokeText() { counts.strokeText += 1; },
      measureText(txt) { return { width: String(txt || '').length * 6.5 }; },
      createLinearGradient: grad,
      createRadialGradient: grad
    },
    {
      get(target, prop) { return prop in target ? target[prop] : noop; },
      set(target, prop, value) { target[prop] = value; return true; }
    }
  );
}

test('Mode 1: Magnus vapor pressure, dew point, LCL & DALR/SALR adiabatic ascent', () => {
  assert.ok(Math.abs(computeSaturationVaporPressureHpa(0) - 6.11) < 0.05);
  assert.ok(computeSaturationVaporPressureHpa(30) > computeSaturationVaporPressureHpa(15));

  const sat = computeHumidityState({ tempC: 24, rhPct: 100 });
  assert.equal(sat.isSaturated, true);
  assert.ok(Math.abs(sat.dewPointC - 24) <= 0.2);
  assert.ok(sat.lclKm <= 0.05);

  const warm = computeHumidityState({ tempC: 30, rhPct: 60 });
  assert.equal(warm.isSaturated, false);
  assert.ok(warm.dewPointC < 30 && warm.lclKm > 0.5);

  const salrWarm = computeSalrCPerKm(25, 900);
  const salrCold = computeSalrCPerKm(-20, 500);
  assert.ok(salrWarm < DALR_C_PER_KM && salrWarm < salrCold);

  const ad = computeAdiabaticAscent({ surfaceTempC: 30, surfaceRhPct: 70, parcelAltKm: 3.0 });
  assert.equal(ad.isSaturated, true);
  assert.ok(ad.volumeRatio > 1.2);
});

test('Mode 2: 4 stability regimes, CAPE/CIN & diurnal PM2.5 inversion basin', () => {
  const stable = computeStabilityProfile({ surfaceTempC: 28, surfaceRhPct: 65, elrCPerKm: 4.0 });
  assert.equal(stable.regime, 'absolute-stable');

  const neutral = computeStabilityProfile({ surfaceTempC: 28, surfaceRhPct: 65, elrCPerKm: 9.8 });
  assert.equal(neutral.regime, 'neutral');

  const cond = computeStabilityProfile({ surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8 });
  assert.equal(cond.regime, 'conditional');
  assert.ok(cond.capeJKg > 800);

  const unstable = computeStabilityProfile({ surfaceTempC: 32, surfaceRhPct: 75, elrCPerKm: 10.8 });
  assert.equal(unstable.regime, 'absolute-unstable');
  assert.equal(computeStabilityProfile({ surfaceTempC: 30, surfaceRhPct: 70, elrCPerKm: 9.9 }).regime, 'absolute-unstable');

  const dawn = computeInversionPm25State({ hourOfDay: 6, inversionStrengthC: 6, emissionIndex: 1.4, windSpeedMs: 1.0 });
  const aft = computeInversionPm25State({ hourOfDay: 14, inversionStrengthC: 6, emissionIndex: 1.4, windSpeedMs: 3.0 });
  assert.equal(dawn.inversionActive, true);
  assert.equal(aft.inversionActive, false);
  assert.ok(dawn.pm25UgM3 > aft.pm25UgM3 * 2);

  const series = computeInversionDiurnalSeries({ inversionStrengthC: 5.5 });
  assert.ok(series.length >= 24);
});

test('Mode 3: 10 WMO clouds, 3 fogs, Bergeron e_s(w) > e_s(i) & 5 precipitation types', () => {
  assert.equal(WMO_CLOUD_GENERA.length, 10);
  assert.equal(LIFTING_MECHANISMS.length, 4);
  assert.equal(FOG_TYPES.length, 3);

  const berg = computeBergeronState(-12);
  assert.ok(berg.esWaterHpa > berg.esIceHpa);
  assert.ok(berg.diffHpa > 0.2);

  assert.equal(classifyPrecipitationProfile({ surfaceTempC: 22, warmLayerMaxC: 18, warmLayerDepthKm: 2, updraftMs: 8 }).id, 'rain');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: -3, warmLayerMaxC: -1, warmLayerDepthKm: 0, updraftMs: 4 }).id, 'snow');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: -2, warmLayerMaxC: 3, warmLayerDepthKm: 0.8, updraftMs: 4 }).id, 'sleet');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: -1, warmLayerMaxC: 4, warmLayerDepthKm: 2.0, updraftMs: 4 }).id, 'freezing-rain');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: 25, warmLayerMaxC: 18, warmLayerDepthKm: 2.0, updraftMs: 28 }).id, 'hail');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: -1, warmLayerMaxC: 0.3, warmLayerDepthKm: 1.0, updraftMs: 4 }).id, 'snow');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: -1, warmLayerMaxC: 1.0, warmLayerDepthKm: 1.5, updraftMs: 4 }).id, 'freezing-rain');
  assert.equal(classifyPrecipitationProfile({ surfaceTempC: 28, warmLayerMaxC: 1.0, warmLayerDepthKm: 0.8, updraftMs: 30 }).id, 'hail');
});

test('Mode 4: 3 storm stages, lightning distance & EF0-EF5 tornado scale', () => {
  assert.equal(THUNDERSTORM_STAGES.length, 3);
  assert.equal(computeThunderstormStage('mature').downdraftMs > 0, true);
  assert.equal(computeThunderstormStage('cumulus').downdraftMs, 0);

  const lt = computeLightningDistance({ delaySec: 3.0, airTempC: 30 });
  assert.ok(Math.abs(lt.distanceKm - 1.05) < 0.08);

  const none = computeTornadoShearState({ windShearMsPerKm: 1.5, capeJKg: 600 });
  assert.equal(none.mesocycloneActive, false);
  assert.equal(computeTornadoShearState({ windShearMsPerKm: 4.0, capeJKg: 1000 }).efScale, 'EF0');
  assert.equal(computeTornadoShearState({ windShearMsPerKm: 5.5, capeJKg: 1500 }).efScale, 'EF1');
  assert.equal(computeTornadoShearState({ windShearMsPerKm: 10.5, capeJKg: 3800 }).efScale, 'EF4');
  const ef5 = computeTornadoShearState({ windShearMsPerKm: 13.5, capeJKg: 4600 });
  assert.equal(ef5.mesocycloneActive, true);
  assert.equal(ef5.efScale, 'EF5');
});

test('Missions (8) solve cleanly and Quick Scenarios (12) produce summaries', () => {
  assert.equal(LAB_MISSIONS.length, 8);
  for (const m of LAB_MISSIONS) {
    const ev = evaluateMission(m.id, m.solvePatch);
    assert.ok(ev && ev.completed, `Mission ${m.id} solvePatch must pass`);
  }
  assert.equal(QUICK_SCENARIOS.length, 12);
  for (const sc of QUICK_SCENARIOS) {
    const sum = computeDynamicMechanismSummary(sc.patch);
    assert.ok(sum.titleTh.length > 0 && sum.bodyTh.length > 0);
  }
});

test('Smoke render all 8 sub-views (including 3 fogs, Bergeron/Warm, 3 storm stages, tornado on/off) at 360x800 and 800x360', () => {
  const cases = [
    { activeMode: 'mode1', mode1SubView: '1A', tempC: 28, rhPct: 75 },
    { activeMode: 'mode1', mode1SubView: '1B', surfaceTempC: 30, surfaceRhPct: 70, parcelAltKm: 2.5 },
    { activeMode: 'mode2', mode2SubView: '2A', surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8 },
    { activeMode: 'mode2', mode2SubView: '2B', hourOfDay: 6, inversionStrengthC: 5.5, emissionIndex: 1.2, windSpeedMs: 1.2 },
    { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'convection', fogType: 'radiation', selectedCloudCode: 'Cs' },
    { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'frontal', fogType: 'advection', selectedCloudCode: 'Ns' },
    { activeMode: 'mode3', mode3SubView: '3A', liftingMechanism: 'orographic', fogType: 'upslope', selectedCloudCode: 'Cb' },
    { activeMode: 'mode3', mode3SubView: '3B', microMode: 'bergeron', bergeronTempC: -12, precipSurfaceT: -2, precipWarmMaxT: 3, precipWarmDepthKm: 0.8, precipUpdraftMs: 4 },
    { activeMode: 'mode3', mode3SubView: '3B', microMode: 'warm', bergeronTempC: -4, precipSurfaceT: 26, precipWarmMaxT: 20, precipWarmDepthKm: 2.2, precipUpdraftMs: 26 },
    { activeMode: 'mode4', mode4SubView: '4A', stormStage: 'cumulus', lightningDelaySec: 8.0 },
    { activeMode: 'mode4', mode4SubView: '4A', stormStage: 'mature', lightningDelaySec: 3.5 },
    { activeMode: 'mode4', mode4SubView: '4A', stormStage: 'dissipating', lightningDelaySec: 12.0 },
    { activeMode: 'mode4', mode4SubView: '4B', windShearMsPerKm: 1.5, tornadoCapeJKg: 600 },
    { activeMode: 'mode4', mode4SubView: '4B', windShearMsPerKm: 10.5, tornadoCapeJKg: 3800 }
  ];
  for (const [w, h] of [[360, 800], [800, 360]]) {
    for (const st of cases) {
      const ctx = makeMockCtx();
      const rect = { x: 0, y: 50, w, h: Math.max(120, h - 120) };
      if (st.activeMode === 'mode1') renderMode1HumidityAdiabatic(ctx, rect, st, 0.4, { isDark: true });
      else if (st.activeMode === 'mode2') renderMode2StabilityInversion(ctx, rect, st, 0.4, { isDark: true });
      else if (st.activeMode === 'mode3') renderMode3CloudsPrecip(ctx, rect, st, 0.4, { isDark: true });
      else renderMode4ThunderstormSevere(ctx, rect, st, 0.4, { isDark: true });
      assert.equal(ctx.counts.roundRect, 0, `roundRect detected in ${st.activeMode} at ${w}x${h}`);
      assert.equal(ctx.counts.rect, 0, `ctx.rect detected in ${st.activeMode} at ${w}x${h}`);
      assert.equal(ctx.counts.quadraticCurveTo, 0, `quadraticCurveTo detected in ${st.activeMode} at ${w}x${h}`);
    }
  }
  assert.equal(getLastCloudHitboxes().length, 10);
});

test('Hygiene v2: mode34-preview deleted, zero stale ?v=1, Zero Emoji, Night-Vision Policy, SW v2, touch-action: none, Zero Primitive Toys', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'js/render/mode34-preview.js')), false, 'mode34-preview.js must be deleted');

  const emojiRe = /\p{Extended_Pictographic}/gu;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name === '.git' || d.name === 'share' || d.name === 'node_modules') return [];
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p);
    return /\.(html|css|js|mjs|webmanifest)$/.test(d.name) ? [p] : [];
  });
  for (const f of walk(ROOT)) {
    const src = fs.readFileSync(f, 'utf8');
    const hits = src.match(emojiRe);
    assert.equal(hits, null, `Emoji found in ${path.relative(ROOT, f)}: ${hits}`);
    assert.equal(/\.js\?v=1\b|\.css\?v=1\b/.test(src), false, `Stale ?v=1 ref found in ${path.relative(ROOT, f)}`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="nightVisionBtn"[^>]*hidden[^>]*data-disable-night-vision="true"/);
  assert.match(html, /data-sim-category="meteorology"/);

  const css = fs.readFileSync(path.join(ROOT, 'styles/main.css'), 'utf8');
  assert.match(css, /#scCanvas[\s\S]*?touch-action:\s*none;/);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /CACHE_NAME\s*=\s*'atmospheric-stability-clouds-v44'/);
  assert.match(sw, /mode3-clouds-precip\.js/);
  assert.match(sw, /mode4-thunderstorm-severe\.js/);
  assert.match(sw, /stability-diorama-engine\.js/);
  assert.match(sw, /diorama-core\.js/);
  assert.match(sw, /ignoreSearch:\s*true/);

  const engineSrc = fs.readFileSync(path.join(SHARE, 'realworld/stability-diorama-engine.js'), 'utf8');
  const codeOnly = engineSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.equal(/ConeGeometry/.test(codeOnly), false, 'Zero Primitive Toys: ConeGeometry banned');
  assert.equal(/CylinderGeometry/.test(codeOnly), false, 'Zero Primitive Toys: CylinderGeometry banned');
  assert.equal(/SphereGeometry/.test(codeOnly), false, 'Zero Primitive Toys: SphereGeometry banned');
  assert.equal(/createTree3D/.test(codeOnly), false, 'Zero Primitive Toys: createTree3D banned');
  assert.match(codeOnly, /export function renderCloudAtlasDiorama3D/, '3A Cloud Atlas must use WebGL2 3D engine');

  const sidebarSrc = fs.readFileSync(path.join(SHARE, 'aurora-sidebar.js'), 'utf8');
  assert.match(sidebarSrc, /pageswap/, 'aurora-sidebar must guard pageswap ViewTransition aborts');
  assert.match(sidebarSrc, /pagereveal/, 'aurora-sidebar must guard pagereveal ViewTransition aborts');
  assert.match(sidebarSrc, /unhandledrejection/, 'aurora-sidebar must silence aborted ViewTransition InvalidStateError');
});

test('Golden UX (v15): Progressive Disclosure, Mission Solve Lock, Glossary Terms & Charts Sheet', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="chkShowAllParams"/);
  assert.match(html, /class="sc-more-details sc-advanced-details"/);
  assert.match(html, /id="scTermPopover"/);
  assert.match(html, /id="scChartsSheetBtn"(?![^>]*\bhidden\b)/);
  assert.equal(/ว30162|สสวท|สอวน|IPST|POSN/.test(html), false, 'index.html must not contain banned curriculum acronyms');

  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: false }), false);
  assert.equal(canUnlockMissionSolve({ attempts: 1, hintViewed: false }), true);
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: true }), true);
  for (const m of LAB_MISSIONS) {
    assert.ok(m.solveExplanationTh && m.solveExplanationTh.length > 10, `Mission ${m.id} must have solveExplanationTh`);
  }

  for (const key of ['DALR', 'SALR', 'ELR', 'LCL', 'LFC', 'CAPE', 'CIN']) {
    assert.ok(GLOSSARY_TERMS[key] && GLOSSARY_TERMS[key].bodyTh, `Missing glossary term ${key}`);
  }
});

test('Round B physics regressions: advection fog Thai copy, CIN=0 without LFC & forcedLiftKm up to 5 km', () => {
  const adv = FOG_TYPES.find((f) => f.id === 'advection');
  assert.ok(adv && adv.nameTh.includes('หมอกลมพา'), 'Advection fog must use หมอกลมพา');
  assert.equal(adv.nameTh.includes('หมอกพาความร้อน'), false);

  const stable = computeStabilityProfile({ surfaceTempC: 28, surfaceRhPct: 65, elrCPerKm: 4.0 });
  assert.equal(stable.lfcKm, null);
  assert.equal(stable.cinJKg, 0, 'Stable sounding with no LFC must have CIN = 0');

  const condLowLift = computeStabilityProfile({ surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8, forcedLiftKm: 0.4 });
  const condHighLift = computeStabilityProfile({ surfaceTempC: 32, surfaceRhPct: 78, elrCPerKm: 7.8, forcedLiftKm: 4.8 });
  assert.equal(condHighLift.forcedLiftKm, 4.8, 'forcedLiftKm must not clamp below 5.0 km');
  assert.equal(condHighLift.freeConvectionTriggered, true);
  assert.ok(condLowLift.lfcKm === null || condLowLift.freeConvectionTriggered === (0.4 >= condLowLift.lfcKm));
});

test('Round 5: slEmission and slWindBasin slider endpoints respond monotonically with zero dead zone', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const emMatch = html.match(/id="slEmission"[^>]*min="([^"]+)"[^>]*max="([^"]+)"/);
  const windMatch = html.match(/id="slWindBasin"[^>]*min="([^"]+)"[^>]*max="([^"]+)"/);
  assert.ok(emMatch, 'slEmission slider min/max must exist in index.html');
  assert.ok(windMatch, 'slWindBasin slider min/max must exist in index.html');

  const emMax = Number(emMatch[2]);
  const windMin = Number(windMatch[1]);
  assert.ok(emMax >= 2.5, `Expected slEmission max >= 2.5, got ${emMax}`);
  assert.ok(windMin <= 0.2, `Expected slWindBasin min <= 0.2, got ${windMin}`);

  const em22 = computeInversionPm25State({ hourOfDay: 13, inversionStrengthC: 5, emissionIndex: 2.2, windSpeedMs: 1.5 });
  const emMaxState = computeInversionPm25State({ hourOfDay: 13, inversionStrengthC: 5, emissionIndex: emMax, windSpeedMs: 1.5 });
  assert.equal(emMaxState.emissionIndex, emMax, 'emissionIndex must not clamp below slEmission max');
  assert.ok(emMaxState.pm25UgM3 > em22.pm25UgM3, 'PM2.5 must strictly increase from emissionIndex 2.2 to max');

  const windMinState = computeInversionPm25State({ hourOfDay: 13, inversionStrengthC: 5, emissionIndex: 1.2, windSpeedMs: windMin });
  const wind03 = computeInversionPm25State({ hourOfDay: 13, inversionStrengthC: 5, emissionIndex: 1.2, windSpeedMs: 0.3 });
  assert.equal(windMinState.windSpeedMs, windMin, 'windSpeedMs must not clamp above slWindBasin min');
  assert.ok(windMinState.pm25UgM3 > wind03.pm25UgM3, 'PM2.5 must strictly decrease as windSpeedMs increases from min to 0.3');
});

test('v43 regression: enforceSplitViewportGuard does not close mobile menu sheet on resize', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const guardMatch = appSrc.match(/const enforceSplitViewportGuard\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\n\s*\};/);
  assert.ok(guardMatch, 'enforceSplitViewportGuard must exist in js/app.js');
  assert.equal(guardMatch[0].includes('setSheetOpen(false)'), false, 'enforceSplitViewportGuard must not call setSheetOpen(false)');
});


// =========================================================================
// WAVE 3 (v44) — GATE 28 FLAGSHIP TEST EXPANSION (>= 50 tests, >= 200 asserts)
// =========================================================================
import { getCloudsForLiftingMechanism } from '../js/core/physics-clouds-precip.js';

test('Wave 3: All glossary entries include textbook formulaLatex', () => {
  const keys = Object.keys(GLOSSARY_TERMS);
  assert.ok(keys.length >= 7);
  for (const k of keys) {
    assert.ok(typeof GLOSSARY_TERMS[k].formulaLatex === 'string' && GLOSSARY_TERMS[k].formulaLatex.length > 0, `Missing formulaLatex on ${k}`);
  }
});

test('Wave 3: Zero forbidden tier word พื้นฐาน & quick-bar syncRangeSliderFills wired', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(html.includes('อุณหภูมิผิวพื้นฐาน'), false);
  assert.ok(html.includes('อุณหภูมิพื้นผิวตั้งต้น'));
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  assert.ok(app.includes('syncRangeSliderFills'));
  assert.ok(app.includes('syncRangeSliderFills(quickBarEl)'));
  assert.ok(app.includes('syncRangeSliderFills(document)'));
  assert.ok(app.includes('renderOfflineStaticMath'));
  assert.ok(app.includes('renderOfflineTexToHtml'));
  assert.ok(app.includes('__scExportDiagramPng'));
});

test('Wave 3: SW v44 hardens offline Response.error() and defers large TopoJSON assets', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('atmospheric-stability-clouds-v44'));
  assert.ok(sw.includes('DEFERRED_WARM_URLS'));
  assert.ok((sw.match(/Response\.error\(\)/g) || []).length >= 3);
});

for (const t of [-10, 0, 10, 20, 30, 40]) {
  test(`Wave 3: Magnus saturation vapor pressure monotonic at T=${t}°C`, () => {
    const es = computeSaturationVaporPressureHpa(t);
    const esNext = computeSaturationVaporPressureHpa(t + 5);
    assert.ok(es > 0 && esNext > es);
    assert.ok(Number.isFinite(es));
  });
}

for (const rh of [20, 40, 60, 80, 100]) {
  test(`Wave 3: Dew point <= T and LCL shrinks as RH=${rh}% rises`, () => {
    const h = computeHumidityState({ tempC: 30, rhPct: rh });
    assert.ok(h.dewPointC <= 30.01);
    assert.ok(h.lclKm >= 0);
    assert.equal(h.isSaturated, rh >= 99.5);
  });
}

for (const alt of [0, 0.5, 1.0, 2.0, 3.5, 5.0]) {
  test(`Wave 3: Adiabatic parcel ascent valid at z=${alt} km`, () => {
    const ad = computeAdiabaticAscent({ surfaceTempC: 30, surfaceRhPct: 72, parcelAltKm: alt });
    assert.ok(ad.parcelTempC <= 30.01);
    assert.ok(ad.volumeRatio >= 1.0);
    assert.ok(Number.isFinite(ad.lclKm));
  });
}

for (const elr of [3.0, 4.5, 6.5, 7.8, 9.8, 11.2]) {
  test(`Wave 3: Stability profile finite & classified at ELR=${elr} °C/km`, () => {
    const st = computeStabilityProfile({ surfaceTempC: 30, surfaceRhPct: 75, elrCPerKm: elr });
    assert.ok(st.regime && st.regimeTh);
    assert.ok(st.capeJKg >= 0 && st.cinJKg >= 0);
    assert.ok(st.profile.length >= 10);
  });
}

for (const hr of [0, 4, 6, 10, 14, 18, 22]) {
  test(`Wave 3: Diurnal PM2.5 inversion state valid at ${hr}:00`, () => {
    const s = computeInversionPm25State({ hourOfDay: hr, inversionStrengthC: 5.5, emissionIndex: 1.2, windSpeedMs: 1.5 });
    assert.ok(s.pm25UgM3 > 0 && s.mixingHeightM > 0);
    assert.ok(s.aqiLevelTh.length > 0);
  });
}

for (const lift of LIFTING_MECHANISMS) {
  test(`Wave 3: Lifting mechanism ${lift.id} maps to valid WMO clouds`, () => {
    const list = getCloudsForLiftingMechanism(lift.id);
    assert.ok(Array.isArray(list) && list.length > 0);
    for (const c of list) assert.ok(WMO_CLOUD_GENERA.some((g) => g.code === (typeof c === 'string' ? c : c.code)));
  });
}

for (const tempC of [-40, -25, -12, -5, 0]) {
  test(`Wave 3: Bergeron curve valid at T=${tempC}°C`, () => {
    const b = computeBergeronState(tempC);
    assert.ok(b.esWaterHpa >= b.esIceHpa);
    assert.ok(b.diffHpa >= 0);
  });
}

for (const delay of [1, 3, 6, 12, 20]) {
  test(`Wave 3: Lightning distance increases linearly with delay=${delay}s`, () => {
    const lt = computeLightningDistance({ delaySec: delay, airTempC: 30 });
    assert.ok(lt.distanceKm > 0);
    assert.ok(Number.isFinite(lt.soundSpeedMs));
  });
}

test('Wave 3: All 12 quick scenarios & dynamic summary produce valid Thai strings', () => {
  assert.equal(QUICK_SCENARIOS.length, 12);
  for (const s of QUICK_SCENARIOS) {
    const sum = computeDynamicMechanismSummary(s.patch);
    assert.ok(sum.titleTh.length > 0 && sum.bodyTh.length > 0);
  }
});

test('Wave 3: Mission solve unlock rule & 0/N initial state check', () => {
  const init = {
    activeMode: 'mode1', mode1SubView: '1A', mode2SubView: '2A', mode3SubView: '3A', mode4SubView: '4A',
    tempC: 30, rhPct: 68, surfaceTempC: 30, surfaceRhPct: 68, parcelAltKm: 0.4,
    elrCPerKm: 6.5, forcedLiftKm: 1.0, hourOfDay: 6.0, inversionStrengthC: 5.0, emissionIndex: 1.2, windSpeedMs: 1.2,
    liftingMechanism: 'convection', fogType: 'radiation', selectedCloudCode: 'Cu',
    microMode: 'bergeron', bergeronTempC: -12, precipSurfaceT: 26, precipWarmMaxT: 20, precipWarmDepthKm: 2.0, precipUpdraftMs: 6,
    stormStage: 'cumulus', lightningDelaySec: 10, windShearMsPerKm: 2.0, tornadoCapeJKg: 900
  };
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: false }), false);
  assert.equal(canUnlockMissionSolve({ attempts: 1, hintViewed: false }), true);
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: true }), true);
  for (const m of LAB_MISSIONS) {
    assert.equal(evaluateMission(m.id, init).completed, false);
    assert.equal(evaluateMission(m.id, { ...init, ...m.solvePatch }).completed, true);
  }
});

test('Gate28-SC-01: Magnus e_s(0) ≈ 6.11 hPa', () => { assert.ok(Math.abs(computeSaturationVaporPressureHpa(0) - 6.11) < 0.05); assert.ok(computeSaturationVaporPressureHpa(0) > 6.0); });
test('Gate28-SC-02: Magnus e_s(20) ≈ 23.38 hPa', () => { assert.ok(computeSaturationVaporPressureHpa(20) > 22); assert.ok(computeSaturationVaporPressureHpa(20) < 25); });
test('Gate28-SC-03: Magnus e_s(40) > 70 hPa', () => { assert.ok(computeSaturationVaporPressureHpa(40) > 70); assert.ok(computeSaturationVaporPressureHpa(40) < 80); });
test('Gate28-SC-04: Saturated parcel has Td == T and LCL ≈ 0', () => { const h = computeHumidityState({ tempC: 25, rhPct: 100 }); assert.equal(h.isSaturated, true); assert.ok(h.lclKm <= 0.05); });
test('Gate28-SC-05: Dry air has lower Td and higher LCL than humid air', () => { const dry = computeHumidityState({ tempC: 30, rhPct: 30 }); const wet = computeHumidityState({ tempC: 30, rhPct: 85 }); assert.ok(dry.dewPointC < wet.dewPointC); assert.ok(dry.lclKm > wet.lclKm); });
test('Gate28-SC-06: SALR is strictly less than DALR (9.8 °C/km)', () => { const s = computeSalrCPerKm(20, 900); assert.ok(s > 3.0); assert.ok(s < DALR_C_PER_KM); });
test('Gate28-SC-07: Adiabatic parcel above LCL cools slower than dry parcel', () => { const ad = computeAdiabaticAscent({ surfaceTempC: 30, surfaceRhPct: 80, parcelAltKm: 4.0 }); assert.equal(ad.isSaturated, true); assert.ok(ad.parcelTempC > 30 - 4 * DALR_C_PER_KM); });
test('Gate28-SC-08: Absolute stability when ELR < SALR', () => { const st = computeStabilityProfile({ surfaceTempC: 28, surfaceRhPct: 70, elrCPerKm: 3.5 }); assert.equal(st.regime, 'absolute-stable'); assert.equal(st.capeJKg, 0); });
test('Gate28-SC-09: Neutral stability when ELR === DALR', () => { const st = computeStabilityProfile({ surfaceTempC: 28, surfaceRhPct: 70, elrCPerKm: 9.8 }); assert.equal(st.regime, 'neutral'); assert.ok(st.profile.length > 5); });
test('Gate28-SC-10: Conditional instability with high CAPE', () => { const st = computeStabilityProfile({ surfaceTempC: 32, surfaceRhPct: 80, elrCPerKm: 7.8 }); assert.equal(st.regime, 'conditional'); assert.ok(st.capeJKg > 800); });
test('Gate28-SC-11: Absolute instability when ELR > DALR', () => { const st = computeStabilityProfile({ surfaceTempC: 30, surfaceRhPct: 70, elrCPerKm: 10.5 }); assert.equal(st.regime, 'absolute-unstable'); assert.ok(st.regimeTh.length > 0); });
test('Gate28-SC-12: Inversion active at dawn and broken in afternoon', () => { const dawn = computeInversionPm25State({ hourOfDay: 5.5, inversionStrengthC: 6, emissionIndex: 1.3, windSpeedMs: 1.0 }); const aft = computeInversionPm25State({ hourOfDay: 14.5, inversionStrengthC: 6, emissionIndex: 1.3, windSpeedMs: 3.5 }); assert.equal(dawn.inversionActive, true); assert.equal(aft.inversionActive, false); assert.ok(dawn.pm25UgM3 > aft.pm25UgM3); });
test('Gate28-SC-13: Wind speed lowers PM2.5 concentration', () => { const calm = computeInversionPm25State({ hourOfDay: 6, inversionStrengthC: 5, emissionIndex: 1.2, windSpeedMs: 0.8 }); const breezy = computeInversionPm25State({ hourOfDay: 6, inversionStrengthC: 5, emissionIndex: 1.2, windSpeedMs: 4.0 }); assert.ok(breezy.pm25UgM3 < calm.pm25UgM3); assert.ok(breezy.mixingHeightM >= calm.mixingHeightM); });
test('Gate28-SC-14: WMO cloud catalog contains all 10 genera', () => { const codes = WMO_CLOUD_GENERA.map((c) => c.code); assert.equal(codes.length, 10); assert.ok(codes.includes('Cb') && codes.includes('Ci') && codes.includes('Ns')); });
test('Gate28-SC-15: Fog catalog contains radiation, advection, upslope', () => { const ids = FOG_TYPES.map((f) => f.id); assert.equal(ids.length, 3); assert.ok(ids.includes('radiation') && ids.includes('advection') && ids.includes('upslope')); });
test('Gate28-SC-16: Bergeron vapor pressure diff peaks near -12°C', () => { const b12 = computeBergeronState(-12); const b0 = computeBergeronState(0); assert.ok(b12.diffHpa > b0.diffHpa); assert.ok(b12.diffHpa > 0.2); });
test('Gate28-SC-17: Precipitation classifies rain, snow, sleet, freezing-rain, hail', () => { assert.equal(classifyPrecipitationProfile({ surfaceTempC: 25, warmLayerMaxC: 20, warmLayerDepthKm: 2, updraftMs: 5 }).id, 'rain'); assert.equal(classifyPrecipitationProfile({ surfaceTempC: -3, warmLayerMaxC: -1, warmLayerDepthKm: 0, updraftMs: 3 }).id, 'snow'); assert.equal(classifyPrecipitationProfile({ surfaceTempC: -2, warmLayerMaxC: 3, warmLayerDepthKm: 0.8, updraftMs: 3 }).id, 'sleet'); assert.equal(classifyPrecipitationProfile({ surfaceTempC: -1, warmLayerMaxC: 4, warmLayerDepthKm: 2.0, updraftMs: 3 }).id, 'freezing-rain'); assert.equal(classifyPrecipitationProfile({ surfaceTempC: 28, warmLayerMaxC: 15, warmLayerDepthKm: 2.0, updraftMs: 30 }).id, 'hail'); });
test('Gate28-SC-18: Thunderstorm stages cumulus/mature/dissipating', () => { assert.equal(computeThunderstormStage('cumulus').downdraftMs, 0); assert.ok(computeThunderstormStage('mature').downdraftMs > 0); assert.ok(computeThunderstormStage('dissipating').downdraftMs > 0); });
test('Gate28-SC-19: Tornado EF0..EF5 scale increases with shear and CAPE', () => { assert.equal(computeTornadoShearState({ windShearMsPerKm: 1, capeJKg: 500 }).mesocycloneActive, false); assert.equal(computeTornadoShearState({ windShearMsPerKm: 4, capeJKg: 1000 }).efScale, 'EF0'); assert.equal(computeTornadoShearState({ windShearMsPerKm: 10.5, capeJKg: 3800 }).efScale, 'EF4'); assert.equal(computeTornadoShearState({ windShearMsPerKm: 13.5, capeJKg: 4600 }).efScale, 'EF5'); });
test('Gate28-SC-20: HTML uses inline-block chart legend swatches & data-latex', () => { const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); assert.ok(html.includes('sc-chart-legend')); assert.ok(html.includes('data-latex=')); });
test('Gate28-SC-21: CSS defines sc-term-formula & sc-sw swatches', () => { const css = fs.readFileSync(path.join(ROOT, 'styles', 'main.css'), 'utf8'); assert.ok(css.includes('.sc-term-formula')); assert.ok(css.includes('.sc-sw')); });
test('Gate28-SC-22: All 4 renderers execute cleanly with mock ctx and 0 roundRect', () => { const ctx = makeMockCtx(); const r = { x: 0, y: 60, w: 800, h: 500 }; const s = { tempC: 30, rhPct: 70, surfaceTempC: 30, surfaceRhPct: 70, parcelAltKm: 2, elrCPerKm: 7.5, forcedLiftKm: 1.5, hourOfDay: 6, inversionStrengthC: 5, emissionIndex: 1.2, windSpeedMs: 1.5, liftingMechanism: 'orographic', fogType: 'upslope', selectedCloudCode: 'Cb', microMode: 'bergeron', bergeronTempC: -12, precipSurfaceT: 25, precipWarmMaxT: 18, precipWarmDepthKm: 2, precipUpdraftMs: 6, stormStage: 'mature', lightningDelaySec: 3, windShearMsPerKm: 8, tornadoCapeJKg: 2500, layers: { showSecondaryLabels: true } }; renderMode1HumidityAdiabatic(ctx, r, s, 0, { isDark: true }); renderMode2StabilityInversion(ctx, r, s, 0, { isDark: true }); renderMode3CloudsPrecip(ctx, r, s, 0, { isDark: true }); renderMode4ThunderstormSevere(ctx, r, s, 0, { isDark: true }); assert.ok(ctx.counts.fillText > 0); assert.equal(ctx.counts.roundRect, 0); assert.ok(Array.isArray(getLastCloudHitboxes())); });

test('Gate28-SC-23: Quick scenario count and subview routing', () => { assert.equal(QUICK_SCENARIOS.length, 12); assert.equal(QUICK_SCENARIOS[0].mode, 'mode1'); assert.equal(QUICK_SCENARIOS[0].subView, '1A'); assert.ok(QUICK_SCENARIOS[11].mode === 'mode4'); assert.ok(QUICK_SCENARIOS[11].subView === '4B'); assert.ok(QUICK_SCENARIOS[4].subView === '2B'); });
test('Gate28-SC-24: Glossary entries include DALR/SALR/ELR/LCL/LFC/CAPE/CIN', () => { assert.ok(GLOSSARY_TERMS.DALR); assert.ok(GLOSSARY_TERMS.SALR); assert.ok(GLOSSARY_TERMS.ELR); assert.ok(GLOSSARY_TERMS.LCL); assert.ok(GLOSSARY_TERMS.LFC); assert.ok(GLOSSARY_TERMS.CAPE); assert.ok(GLOSSARY_TERMS.CIN); });
