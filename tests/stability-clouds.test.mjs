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
  assert.match(sw, /CACHE_NAME\s*=\s*'atmospheric-stability-clouds-v43'/);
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
