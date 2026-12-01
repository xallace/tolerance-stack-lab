/* Model verification suite for Statistical Tolerance Stack-Up Lab.
   Run: node tests/verify.mjs
   Tests the app's own formulas against hand-calculated benchmarks and ISO 286-1/2 table values. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const M = require(path.resolve(here, '..', 'model.js'));

let passed = 0;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running Statistical Tolerance Stack-Up Lab model checks...\n');

/* --- 1. ISO 286-1 / ISO 286-2 Verified Benchmarks --- */
check('ISO 286-2 Roloff/Matek Ex. 2.1: 40g8 -> es = -9 um, ei = -48 um, IT8 = 39 um', () => {
  const t = M.iso286Tolerance(40, 'g8');
  assert.equal(t.itUm, 39);
  assert.equal(t.upperUm, -9);
  assert.equal(t.lowerUm, -48);
  assert.equal(t.bandLabel, '(30, 50]');
});

check('ISO 286-2 Roloff/Matek Ex. 2.2: 140H7/k6 -> H7 (+40/0), k6 (+28/+3), Transition fit', () => {
  const fit = M.iso286Fit(140, 'H7', 'k6');
  assert.equal(fit.hole.upperUm, 40);
  assert.equal(fit.hole.lowerUm, 0);
  assert.equal(fit.shaft.upperUm, 28);
  assert.equal(fit.shaft.lowerUm, 3);
  assert.equal(fit.fitType, 'Transition');
  assert.equal(fit.maxClearanceUm, 37);
  assert.equal(fit.minClearanceUm, -28);
  assert.equal(fit.fitToleranceUm, 65);
});

check('ISO 286-2 20H7/f7 -> H7 (+21/0), f7 (-20/-41), Clearance fit', () => {
  const fit = M.iso286Fit(20, 'H7', 'f7');
  assert.equal(fit.hole.upperUm, 21);
  assert.equal(fit.hole.lowerUm, 0);
  assert.equal(fit.shaft.upperUm, -20);
  assert.equal(fit.shaft.lowerUm, -41);
  assert.equal(fit.fitType, 'Clearance');
  assert.equal(fit.maxClearanceUm, 62);
  assert.equal(fit.minClearanceUm, 20);
});

check('ISO 286-2 42H7 (+25/0), 6.6H13 (+220/0), 6h13 (0/-180)', () => {
  const h42 = M.iso286Tolerance(42, 'H7');
  assert.equal(h42.upperUm, 25);
  assert.equal(h42.lowerUm, 0);

  const h66 = M.iso286Tolerance(6.6, 'H13');
  assert.equal(h66.bandLabel, '(6, 10]');
  assert.equal(h66.upperUm, 220);
  assert.equal(h66.lowerUm, 0);

  const s6 = M.iso286Tolerance(6.0, 'h13');
  assert.equal(s6.bandLabel, '(3, 6]');
  assert.equal(s6.upperUm, 0);
  assert.equal(s6.lowerUm, -180);
});

check('ISO 286-2 Roloff/Matek Ex. 2.3: 16m6 -> +18 / +7 um', () => {
  const t = M.iso286Tolerance(16, 'm6');
  assert.equal(t.itUm, 11);
  assert.equal(t.upperUm, 18);
  assert.equal(t.lowerUm, 7);
});

check('ISO 286-2 Delta-shifted hole zones K7, M7, N7, P7 match standard values', () => {
  const k7_40 = M.iso286Tolerance(40, 'K7');
  assert.equal(k7_40.upperUm, 7);
  assert.equal(k7_40.lowerUm, -18);

  const k7_25 = M.iso286Tolerance(25, 'K7');
  assert.equal(k7_25.upperUm, 6);
  assert.equal(k7_25.lowerUm, -15);

  const m7_40 = M.iso286Tolerance(40, 'M7');
  assert.equal(m7_40.upperUm, 0);
  assert.equal(m7_40.lowerUm, -25);

  const p7_40 = M.iso286Tolerance(40, 'P7');
  assert.equal(p7_40.upperUm, -17);
  assert.equal(p7_40.lowerUm, -42);

  const n7_140 = M.iso286Tolerance(140, 'N7');
  assert.equal(n7_140.upperUm, -12);
  assert.equal(n7_140.lowerUm, -52);
});

check('ISO 286-2 press fit 40 H7/p6 classifies as Interference', () => {
  const fit = M.iso286Fit(40, 'H7', 'p6');
  assert.equal(fit.fitType, 'Interference');
  assert.equal(fit.shaft.lowerUm, 26);
  assert.equal(fit.shaft.upperUm, 42);
  assert.equal(fit.maxClearanceUm, -1);
  assert.equal(fit.minClearanceUm, -42);
  assert.equal(fit.fitToleranceUm, 41);
});

check('ISO 286-2 symmetric js/JS zones and parseIsoSpec parser', () => {
  const js = M.iso286Tolerance(25, 'js7');
  assert.ok(near(js.upperUm, 10.5) && near(js.lowerUm, -10.5));
  const parsed = M.parseIsoSpec('Ø40g8');
  assert.ok(parsed && parsed.nominalMm === 40 && parsed.lowerUm === -48);
  assert.equal(M.parseIsoSpec('invalid'), null);
});

/* --- 2. Stack-Up Equations & Statistical Capability --- */
check('Roloff/Matek Ex. 2.3 Clevis & Lever: exact WC [0.100, 0.200] and RSS T = 0.07071 mm', () => {
  const spec = M.cloneAssembly('roloff_clevis');
  const r = M.evaluateStack(spec);
  assert.ok(near(r.muGap, 0.150, 1e-9));
  assert.ok(near(r.wcMin, 0.100, 1e-9));
  assert.ok(near(r.wcMax, 0.200, 1e-9));
  assert.ok(near(r.wcTol, 0.100, 1e-9));
  assert.equal(r.wcPass, true);
  assert.ok(near(r.rssTol, Math.SQRT2 * 0.050, 1e-9));
  assert.ok(near(r.rssTol, 0.0707106781, 1e-6));
});

check('Gearbox Circlip preset: WC FAILS both limits while RSS (Cp=1.33) PASSES with Cpk ~ 2.32', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const r = M.evaluateStack(spec);
  assert.ok(near(r.muGap, 0.230, 1e-9));
  assert.ok(near(r.wcMin, 0.020, 1e-9));
  assert.ok(near(r.wcMax, 0.440, 1e-9));
  assert.equal(r.wcPass, false);
  assert.equal(r.rssPass, true);
  assert.equal(r.benderPass, true);
  assert.ok(r.cpkGap > 2.30 && r.cpkGap < 2.35);
  assert.ok(r.ppmTotal < 0.01);
});

check('Asymmetric unilateral tolerances shift assembly mean relative to nominal sum', () => {
  const r = M.evaluateStack({
    lsl: 0.0,
    usl: 1.0,
    cp: 1.0,
    links: [
      { id: 'A1', name: 'Housing', sign: +1, nominal: 50.0, upperDev: 0.10, lowerDev: 0.00 },
      { id: 'A2', name: 'Shaft', sign: -1, nominal: 49.5, upperDev: 0.00, lowerDev: -0.06 }
    ]
  });
  assert.ok(near(r.nominalSum, 0.500, 1e-9));
  // Housing mid = 50.05, Shaft mid = 49.47 -> muGap = 0.580
  assert.ok(near(r.muGap, 0.580, 1e-9));
  assert.ok(near(r.wcHalf, 0.080, 1e-9));
});

check('Pareto variance contributions sum strictly to 100% and rank Bearing 6004 #1', () => {
  const r = M.evaluateStack(M.cloneAssembly('gearbox_circlip'));
  const sumPct = r.links.reduce((acc, l) => acc + l.contribPct, 0);
  assert.ok(near(sumPct, 100.0, 1e-9));
  assert.equal(r.pareto[0].id, 'A2');
  assert.ok(near(r.pareto[0].contribPct, (0.0036 / 0.0095) * 100, 1e-6));
});

check('Abramowitz & Stegun erfc normal tail: Cpk=1.0 -> 2699.8 ppm, Cpk=1.3333 -> 63.34 ppm', () => {
  const base = {
    lsl: -0.3,
    usl: 0.3,
    links: [{ id: 'A1', name: 'Single', sign: +1, nominal: 0, upperDev: 0.3, lowerDev: -0.3 }]
  };
  const r1 = M.evaluateStack(Object.assign({ cp: 1.0 }, base));
  assert.ok(near(r1.cpkGap, 1.0, 1e-9));
  assert.ok(near(r1.ppmTotal, 2699.8, 0.5));

  const r133 = M.evaluateStack(Object.assign({ cp: 4 / 3 }, base));
  assert.ok(near(r133.cpkGap, 4 / 3, 1e-9));
  assert.ok(near(r133.ppmTotal, 63.34, 0.25));
});

check('Non-normal distributions: sigma(Uniform) > sigma(Triangular) > sigma(Normal Cp=1.33)', () => {
  const link = [{ id: 'A1', name: 'Part', sign: +1, nominal: 10, upperDev: 0.06, lowerDev: -0.06 }];
  const rUni = M.evaluateStack({ lsl: 9.9, usl: 10.1, dist: 'uniform', cp: 1.33, links: link });
  const rTri = M.evaluateStack({ lsl: 9.9, usl: 10.1, dist: 'triangular', cp: 1.33, links: link });
  const rNor = M.evaluateStack({ lsl: 9.9, usl: 10.1, dist: 'normal', cp: 1.33, links: link });
  assert.ok(near(rUni.sigmaGap, 0.06 / Math.sqrt(3), 1e-9));
  assert.ok(near(rTri.sigmaGap, 0.06 / Math.sqrt(6), 1e-9));
  assert.ok(near(rNor.sigmaGap, 0.06 / (3 * 1.33), 1e-9));
  assert.ok(rUni.sigmaGap > rTri.sigmaGap && rTri.sigmaGap > rNor.sigmaGap);
});

check('1.5-sigma Six-Sigma mean drift reduces Cpk by 0.50 and yields ~3.40 ppm at 6-sigma', () => {
  const r = M.evaluateStack({
    lsl: -0.6,
    usl: 0.6,
    cp: 2.0,
    meanDriftSigma: 1.5,
    links: [{ id: 'A1', name: 'SixSigma', sign: +1, nominal: 0, upperDev: 0.6, lowerDev: -0.6 }]
  });
  assert.ok(near(r.cpkGap, 2.0, 1e-9));
  assert.ok(near(r.cpkShifted, 1.5, 1e-9));
  assert.ok(near(r.ppmTotalShifted, 3.40, 0.05));
});

/* --- 3. Monte Carlo & ISO 2692 MMR Fastener Stack --- */
check('Deterministic Mulberry32 Monte Carlo reproduces identical results for same seed', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const a = M.runMonteCarlo(spec, 10000, 20261201);
  const b = M.runMonteCarlo(spec, 10000, 20261201);
  const c = M.runMonteCarlo(spec, 10000, 99887766);
  assert.equal(a.mean, b.mean);
  assert.equal(a.std, b.std);
  assert.equal(a.bins.length, 40);
  assert.notEqual(a.mean, c.mean);
});

check('Monte Carlo 10,000-trial empirical mean & std match analytical Gaussian within 3%', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const an = M.evaluateStack(spec);
  const mc = M.runMonteCarlo(spec, 10000, 20261201);
  const totalCount = mc.bins.reduce((acc, b) => acc + b.count, 0);
  assert.equal(totalCount, 10000);
  assert.ok(Math.abs(mc.mean - an.muGap) < 0.002);
  assert.ok(Math.abs(mc.std - an.sigmaGap) / an.sigmaGap < 0.03);
});

check('ISO 2692 MMR fastener bonus rescues >1,000 parts/10k with 100% physical clearance', () => {
  const spec = M.cloneAssembly('fastener_mmr');
  const mc = M.runMonteCarlo(spec, 10000, 20261201);
  assert.equal(mc.mode, 'fastener_mmr');
  assert.equal(mc.bins.length, 40);
  assert.equal(mc.bins.reduce((acc, b) => acc + b.count, 0), 10000);
  assert.ok(mc.mmrPassRatePct > mc.rfsPassRatePct + 10);
  assert.ok(mc.rescuedParts > 1000);
  assert.ok(near(mc.physicalClearPct, 100.0, 0.2));
  assert.ok(mc.meanBonusMm > 0.08);
});

/* --- 4. Inverse Cost & Tolerance Allocation --- */
check('Lagrange min-cost allocation (RSS) hits exact T_target and beats Equal & ISO cube-root cost', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const cmp = M.compareAllocations(spec.links, 0.160, 'rss', 1.33);
  assert.ok(near(cmp.equal.achievedGapTol, 0.160, 1e-9));
  assert.ok(near(cmp.iso_cube_root.achievedGapTol, 0.160, 1e-9));
  assert.ok(near(cmp.min_cost.achievedGapTol, 0.160, 1e-9));
  assert.ok(cmp.min_cost.totalCost < cmp.equal.totalCost);
  assert.ok(cmp.min_cost.totalCost <= cmp.iso_cube_root.totalCost);
  assert.ok(cmp.min_cost.costSavingsPct > 0);
  // Check exact t_i proportional to b_i^(1/4)
  const ratioT = cmp.min_cost.items[1].allocatedTol / cmp.min_cost.items[2].allocatedTol;
  const ratioB = Math.pow(spec.links[1].costWeight / spec.links[2].costWeight, 0.25);
  assert.ok(near(ratioT, ratioB, 1e-9));
});

check('Lagrange min-cost allocation (Worst-Case) hits exact sum(t_i)=T_target with t_i ~ b_i^(1/3)', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const cmp = M.compareAllocations(spec.links, 0.250, 'wc', 1.33);
  assert.ok(near(cmp.equal.achievedGapTol, 0.250, 1e-9));
  assert.ok(near(cmp.min_cost.achievedGapTol, 0.250, 1e-9));
  assert.ok(cmp.min_cost.totalCost < cmp.equal.totalCost);
  const ratioT = cmp.min_cost.items[1].allocatedTol / cmp.min_cost.items[2].allocatedTol;
  const ratioB = Math.pow(spec.links[1].costWeight / spec.links[2].costWeight, 1 / 3);
  assert.ok(near(ratioT, ratioB, 1e-9));
});

/* --- 5. ISO 128 Print SVG Export --- */
check('ISO 128 print SVG export is valid black-on-white SVG with zero off-palette colors', () => {
  const spec = M.cloneAssembly('gearbox_circlip');
  const res = M.evaluateStack(spec);
  const svg = M.buildStackPrintSvg(spec, res);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('<svg ') && svg.includes('</svg>'));
  assert.ok(svg.includes('Bearing 6004 Width'));
  assert.ok(svg.includes('WC: FAIL'));
  assert.ok(svg.includes('RSS: PASS'));
  const hexMatches = svg.match(/#[0-9a-f]{3,6}\b/gi) || [];
  for (const h of hexMatches) {
    assert.ok(h.toLowerCase() === '#000000' || h.toLowerCase() === '#ffffff', 'Unexpected color in print SVG: ' + h);
  }
});

console.log(`\n${passed} checks passed.`);
