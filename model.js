/* ==========================================================================
   Statistical Tolerance Stack-Up Lab · Pure Engineering Model
   Zero DOM access · Classic script (window.StackModel) + CommonJS export.
   Standards & references implemented:
     - DIN EN ISO 286-1 / ISO 286-2 (IT grades IT5-IT13, fundamental deviations)
     - Abramowitz & Stegun 7.1.26 erfc(x) normal tail approximation
     - Worst-Case, RSS, Bender 1.5x Modified RSS, Cp / Cpk capability
     - Deterministic Mulberry32 10,000-trial Monte Carlo + ISO 2692 MMR bonus
     - Closed-form Lagrange minimum-cost tolerance allocation
     - ISO 128 black-on-white print SVG report generator
   ========================================================================== */
(function (root) {
  'use strict';

  /* ---------- 1. ISO 286-1 / ISO 286-2 Tables (values in µm) ---------- */
  const ISO_BANDS = [
    { min: 3, max: 6, label: '(3, 6]' },
    { min: 6, max: 10, label: '(6, 10]' },
    { min: 10, max: 18, label: '(10, 18]' },
    { min: 18, max: 30, label: '(18, 30]' },
    { min: 30, max: 50, label: '(30, 50]' },
    { min: 50, max: 80, label: '(50, 80]' },
    { min: 80, max: 120, label: '(80, 120]' },
    { min: 120, max: 180, label: '(120, 180]' }
  ];

  // IT4 included internally for Delta = IT_n - IT_{n-1} on K/M/N/P holes (grade 5)
  const IT_TABLE = {
    4:  [4, 4, 5, 6, 7, 8, 10, 12],
    5:  [5, 6, 8, 9, 11, 13, 15, 18],
    6:  [8, 9, 11, 13, 16, 19, 22, 25],
    7:  [12, 15, 18, 21, 25, 30, 35, 40],
    8:  [18, 22, 27, 33, 39, 46, 54, 63],
    9:  [30, 36, 43, 52, 62, 74, 87, 100],
    10: [48, 58, 70, 84, 100, 120, 140, 160],
    11: [75, 90, 110, 130, 160, 190, 220, 250],
    12: [120, 150, 180, 210, 250, 300, 350, 400],
    13: [180, 220, 270, 330, 390, 460, 540, 630]
  };

  // Shaft fundamental deviations (µm) per DIN EN ISO 286-1 Table 2
  // e, f, g, h specify upper deviation es; k, m, n, p specify lower deviation ei
  const SHAFT_ES = {
    e: [-20, -25, -32, -40, -50, -60, -72, -85],
    f: [-10, -13, -16, -20, -25, -30, -36, -43],
    g: [-4, -5, -6, -7, -9, -10, -12, -14],
    h: [0, 0, 0, 0, 0, 0, 0, 0]
  };

  const SHAFT_EI = {
    k: [1, 1, 1, 2, 2, 2, 3, 3], // applies to IT4..IT7; for IT > 7, ei = 0
    m: [4, 6, 7, 8, 9, 11, 13, 15],
    n: [8, 10, 12, 15, 17, 20, 23, 27],
    p: [12, 15, 18, 22, 26, 32, 37, 43]
  };

  const HOLE_ZONES = ['E', 'F', 'G', 'H', 'JS', 'K', 'M', 'N', 'P'];
  const SHAFT_ZONES = ['e', 'f', 'g', 'h', 'js', 'k', 'm', 'n', 'p'];

  function findIsoBandIndex(nominalMm) {
    if (!Number.isFinite(nominalMm) || nominalMm <= 3 || nominalMm > 180) {
      throw new RangeError('Nominal diameter must be in (3, 180] mm (got ' + nominalMm + ')');
    }
    for (let i = 0; i < ISO_BANDS.length; i++) {
      if (nominalMm > ISO_BANDS[i].min && nominalMm <= ISO_BANDS[i].max) return i;
    }
    throw new RangeError('Nominal diameter out of ISO 286 table range: ' + nominalMm);
  }

  function iso286Tolerance(nominalMm, code) {
    const clean = String(code || '').trim();
    const match = clean.match(/^([A-Za-z]{1,2})(\d{1,2})$/);
    if (!match) throw new Error('Invalid ISO 286 tolerance code: ' + code);

    const zone = match[1];
    const grade = Number(match[2]);
    if (!Number.isInteger(grade) || grade < 5 || grade > 13) {
      throw new RangeError('ISO IT grade must be between IT5 and IT13 (got IT' + grade + ')');
    }

    const idx = findIsoBandIndex(nominalMm);
    const itUm = IT_TABLE[grade][idx];
    const deltaUm = itUm - IT_TABLE[grade - 1][idx];
    const isHole = zone === zone.toUpperCase();
    const isShaft = zone === zone.toLowerCase();
    if (!isHole && !isShaft) {
      throw new Error('Mixed-case ISO zone is not valid: ' + zone);
    }

    let upperUm = 0;
    let lowerUm = 0;

    if (isShaft) {
      if (zone === 'js') {
        upperUm = itUm / 2;
        lowerUm = -itUm / 2;
      } else if (Object.prototype.hasOwnProperty.call(SHAFT_ES, zone)) {
        upperUm = SHAFT_ES[zone][idx];
        lowerUm = upperUm - itUm;
      } else if (Object.prototype.hasOwnProperty.call(SHAFT_EI, zone)) {
        lowerUm = (zone === 'k' && grade > 7) ? 0 : SHAFT_EI[zone][idx];
        upperUm = lowerUm + itUm;
      } else {
        throw new Error('Unsupported shaft zone: ' + zone);
      }
    } else {
      const zLow = zone.toLowerCase();
      if (zone === 'JS') {
        upperUm = itUm / 2;
        lowerUm = -itUm / 2;
      } else if (Object.prototype.hasOwnProperty.call(SHAFT_ES, zLow)) {
        // E, F, G, H: exact mirror of e, f, g, h (EI = -es)
        lowerUm = -SHAFT_ES[zLow][idx];
        upperUm = lowerUm + itUm;
      } else if (Object.prototype.hasOwnProperty.call(SHAFT_EI, zLow)) {
        // K, M, N (grades <= 8) and P (grades <= 7) include Delta = IT_n - IT_{n-1}
        const baseEi = SHAFT_EI[zLow][idx];
        if (zone === 'K') {
          upperUm = grade <= 8 ? (-baseEi + deltaUm) : 0;
        } else if (zone === 'M') {
          upperUm = grade <= 8 ? (-baseEi + deltaUm) : -baseEi;
        } else if (zone === 'N') {
          upperUm = grade <= 8 ? (-baseEi + deltaUm) : 0;
        } else if (zone === 'P') {
          upperUm = grade <= 7 ? (-baseEi + deltaUm) : -baseEi;
        }
        lowerUm = upperUm - itUm;
      } else {
        throw new Error('Unsupported hole zone: ' + zone);
      }
    }

    if (upperUm === 0) upperUm = 0;
    if (lowerUm === 0) lowerUm = 0;

    return {
      nominalMm: nominalMm,
      code: zone + grade,
      zone: zone,
      grade: grade,
      kind: isHole ? 'hole' : 'shaft',
      bandIndex: idx,
      bandLabel: ISO_BANDS[idx].label,
      itUm: itUm,
      upperUm: upperUm,
      lowerUm: lowerUm,
      upperMm: upperUm / 1000,
      lowerMm: lowerUm / 1000,
      maxMm: nominalMm + upperUm / 1000,
      minMm: nominalMm + lowerUm / 1000
    };
  }

  function iso286Fit(nominalMm, holeCode, shaftCode) {
    const hole = iso286Tolerance(nominalMm, holeCode);
    const shaft = iso286Tolerance(nominalMm, shaftCode);
    if (hole.kind !== 'hole') throw new Error('Expected uppercase hole zone, got ' + holeCode);
    if (shaft.kind !== 'shaft') throw new Error('Expected lowercase shaft zone, got ' + shaftCode);

    const maxClearanceUm = hole.upperUm - shaft.lowerUm; // S_max = ES - ei
    const minClearanceUm = hole.lowerUm - shaft.upperUm; // S_min = EI - es
    const fitToleranceUm = hole.itUm + shaft.itUm;       // P_T = T_B + T_W

    let fitType = 'Transition';
    if (minClearanceUm >= 0) fitType = 'Clearance';
    else if (maxClearanceUm <= 0) fitType = 'Interference';

    return {
      nominalMm: nominalMm,
      designation: nominalMm + ' ' + hole.code + '/' + shaft.code,
      bandLabel: hole.bandLabel,
      hole: hole,
      shaft: shaft,
      fitType: fitType,
      maxClearanceUm: maxClearanceUm,
      minClearanceUm: minClearanceUm,
      maxInterferenceUm: Math.max(0, -minClearanceUm),
      minInterferenceUm: Math.max(0, -maxClearanceUm),
      fitToleranceUm: fitToleranceUm,
      maxClearanceMm: maxClearanceUm / 1000,
      minClearanceMm: minClearanceUm / 1000,
      fitToleranceMm: fitToleranceUm / 1000
    };
  }

  function parseIsoSpec(input) {
    const clean = String(input || '').trim().replace(/^[Øø]\s*/, '');
    const m = clean.match(/^(\d+(?:\.\d+)?)\s*([A-Za-z]{1,2}\d{1,2})$/);
    if (!m) return null;
    const nominalMm = Number(m[1]);
    const code = m[2];
    try {
      return iso286Tolerance(nominalMm, code);
    } catch (_) {
      return null;
    }
  }

  /* ---------- 2. High-Precision Normal Tail (Abramowitz & Stegun 7.1.26) ---------- */
  function erfc(x) {
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    const res = poly * Math.exp(-ax * ax);
    return x >= 0 ? res : 2 - res;
  }

  function normalCdf(z) {
    return 0.5 * erfc(-z / Math.SQRT2);
  }

  function normalUpperTail(z) {
    return 0.5 * erfc(z / Math.SQRT2);
  }

  function normalPdf(x, mu, sigma) {
    if (sigma <= 0) return 0;
    const u = (x - mu) / sigma;
    return Math.exp(-0.5 * u * u) / (sigma * Math.sqrt(2 * Math.PI));
  }

  /* ---------- 3. 1D Tolerance Stack-Up Engine ---------- */
  function linkStdDev(half, dist, cp) {
    if (half <= 0) return 0;
    if (dist === 'uniform') return half / Math.sqrt(3);
    if (dist === 'triangular') return half / Math.sqrt(6);
    const safeCp = Math.max(0.1, Number(cp) || 1.33);
    return half / (3 * safeCp);
  }

  function evaluateStack(spec) {
    const links = Array.isArray(spec.links) ? spec.links : [];
    const lsl = Number(spec.lsl);
    const usl = Number(spec.usl);
    const globalDist = spec.dist || 'normal';
    const globalCp = Math.max(0.1, Number(spec.cp) || 1.33);
    const meanDriftSigma = Math.max(0, Number(spec.meanDriftSigma) || 0);

    let nominalSum = 0;
    let muGap = 0;
    let wcHalf = 0;
    let totalVariance = 0;

    const evaluatedLinks = links.map((link, idx) => {
      const sign = link.sign < 0 ? -1 : 1;
      const nom = Number(link.nominal) || 0;
      const rawUp = Number(link.upperDev) || 0;
      const rawLo = Number(link.lowerDev) || 0;
      const upperDev = Math.max(rawUp, rawLo);
      const lowerDev = Math.min(rawUp, rawLo);
      const mid = nom + (upperDev + lowerDev) / 2;
      const half = (upperDev - lowerDev) / 2;
      const tol = upperDev - lowerDev;
      const dist = link.dist || globalDist;
      const cp = Math.max(0.1, Number(link.cp != null ? link.cp : globalCp));
      const sigma = linkStdDev(half, dist, cp);
      const variance = sigma * sigma;

      nominalSum += sign * nom;
      muGap += sign * mid;
      wcHalf += half;
      totalVariance += variance;

      return {
        index: idx,
        id: link.id || ('A' + (idx + 1)),
        name: link.name || ('Link ' + (idx + 1)),
        sign: sign,
        nominal: nom,
        upperDev: upperDev,
        lowerDev: lowerDev,
        mid: mid,
        half: half,
        tol: tol,
        dist: dist,
        cp: cp,
        costWeight: Math.max(0.1, Number(link.costWeight) || 1.0),
        costFixed: Number(link.costFixed != null ? link.costFixed : 5.0),
        isoCode: link.isoCode || '',
        sigma: sigma,
        variance: variance,
        contribPct: 0,
        wcContribPct: 0
      };
    });

    evaluatedLinks.forEach(item => {
      item.contribPct = totalVariance > 0 ? (100 * item.variance / totalVariance) : 0;
      item.wcContribPct = wcHalf > 0 ? (100 * item.half / wcHalf) : 0;
    });

    const pareto = evaluatedLinks.slice().sort((a, b) => b.contribPct - a.contribPct);

    const wcMin = muGap - wcHalf;
    const wcMax = muGap + wcHalf;
    const wcTol = 2 * wcHalf;
    const wcPass = (wcMin >= lsl - 1e-12) && (wcMax <= usl + 1e-12);

    const sigmaGap = Math.sqrt(totalVariance);
    const rssHalf = 3 * sigmaGap;
    const rssMin = muGap - rssHalf;
    const rssMax = muGap + rssHalf;
    const rssTol = 6 * sigmaGap;
    const rssPass = (rssMin >= lsl - 1e-12) && (rssMax <= usl + 1e-12);

    const benderHalf = 1.5 * rssHalf;
    const benderMin = muGap - benderHalf;
    const benderMax = muGap + benderHalf;
    const benderTol = 2 * benderHalf;
    const benderPass = (benderMin >= lsl - 1e-12) && (benderMax <= usl + 1e-12);

    const specTol = usl - lsl;
    let cpGap = Infinity;
    let cpkLow = Infinity;
    let cpkHigh = Infinity;
    let cpkGap = Infinity;
    let pLow = 0;
    let pHigh = 0;
    let pLowShifted = 0;
    let pHighShifted = 0;
    let cpkShifted = Infinity;
    let muShifted = muGap;

    if (sigmaGap > 0) {
      cpGap = specTol / (6 * sigmaGap);
      cpkLow = (muGap - lsl) / (3 * sigmaGap);
      cpkHigh = (usl - muGap) / (3 * sigmaGap);
      cpkGap = Math.min(cpkLow, cpkHigh);

      pLow = normalUpperTail((muGap - lsl) / sigmaGap);
      pHigh = normalUpperTail((usl - muGap) / sigmaGap);

      // Shift mean toward the nearer spec limit by meanDriftSigma * sigmaGap
      const closerToUsl = (usl - muGap) <= (muGap - lsl);
      muShifted = closerToUsl
        ? (muGap + meanDriftSigma * sigmaGap)
        : (muGap - meanDriftSigma * sigmaGap);
      cpkShifted = cpkGap - meanDriftSigma / 3;
      pLowShifted = normalUpperTail((muShifted - lsl) / sigmaGap);
      pHighShifted = normalUpperTail((usl - muShifted) / sigmaGap);
    } else {
      const inSpec = muGap >= lsl - 1e-12 && muGap <= usl + 1e-12;
      pLow = muGap < lsl ? 1 : 0;
      pHigh = muGap > usl ? 1 : 0;
      pLowShifted = pLow;
      pHighShifted = pHigh;
      cpkGap = inSpec ? Infinity : -Infinity;
      cpkShifted = cpkGap;
    }

    const pTotal = Math.min(1, pLow + pHigh);
    const pTotalShifted = Math.min(1, pLowShifted + pHighShifted);
    const ppmLow = pLow * 1e6;
    const ppmHigh = pHigh * 1e6;
    const ppmTotal = pTotal * 1e6;
    const yieldPct = (1 - pTotal) * 100;

    const ppmLowShifted = pLowShifted * 1e6;
    const ppmHighShifted = pHighShifted * 1e6;
    const ppmTotalShifted = pTotalShifted * 1e6;
    const yieldPctShifted = (1 - pTotalShifted) * 100;

    return {
      mode: spec.mode || 'chain_1d',
      lsl: lsl,
      usl: usl,
      specTol: specTol,
      meanDriftSigma: meanDriftSigma,
      nominalSum: nominalSum,
      muGap: muGap,
      muShifted: muShifted,
      wcHalf: wcHalf,
      wcMin: wcMin,
      wcMax: wcMax,
      wcTol: wcTol,
      wcPass: wcPass,
      totalVariance: totalVariance,
      sigmaGap: sigmaGap,
      rssHalf: rssHalf,
      rssMin: rssMin,
      rssMax: rssMax,
      rssTol: rssTol,
      rssPass: rssPass,
      benderHalf: benderHalf,
      benderMin: benderMin,
      benderMax: benderMax,
      benderTol: benderTol,
      benderPass: benderPass,
      cpGap: cpGap,
      cpkLow: cpkLow,
      cpkHigh: cpkHigh,
      cpkGap: cpkGap,
      cpkShifted: cpkShifted,
      effectiveCpk: meanDriftSigma > 0 ? cpkShifted : cpkGap,
      ppmLow: ppmLow,
      ppmHigh: ppmHigh,
      ppmTotal: ppmTotal,
      yieldPct: yieldPct,
      ppmLowShifted: ppmLowShifted,
      ppmHighShifted: ppmHighShifted,
      ppmTotalShifted: ppmTotalShifted,
      yieldPctShifted: yieldPctShifted,
      effectivePpmTotal: meanDriftSigma > 0 ? ppmTotalShifted : ppmTotal,
      effectiveYieldPct: meanDriftSigma > 0 ? yieldPctShifted : yieldPct,
      links: evaluatedLinks,
      pareto: pareto
    };
  }

  /* ---------- 4. Deterministic 10,000-Trial Monte Carlo Engine ---------- */
  function mulberry32(seed) {
    let a = (seed >>> 0);
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sampleStandardNormal(rng) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  function sampleLinkValue(link, rng) {
    if (link.half <= 0) return link.mid;
    if (link.dist === 'uniform') {
      return link.mid + link.half * (2 * rng() - 1);
    }
    if (link.dist === 'triangular') {
      return link.mid + link.half * (rng() - rng());
    }
    return link.mid + link.sigma * sampleStandardNormal(rng);
  }

  function buildHistogram(samples, binCount, lsl, usl) {
    const n = samples.length;
    if (n === 0) return [];
    let minVal = samples[0];
    let maxVal = samples[0];
    for (let i = 1; i < n; i++) {
      if (samples[i] < minVal) minVal = samples[i];
      if (samples[i] > maxVal) maxVal = samples[i];
    }
    let lo = minVal;
    let hi = maxVal;
    if (hi - lo < 1e-9) {
      lo -= 0.05;
      hi += 0.05;
    } else {
      const pad = (hi - lo) * 0.02;
      lo -= pad;
      hi += pad;
    }
    const bw = (hi - lo) / binCount;
    const counts = new Array(binCount).fill(0);
    for (let i = 0; i < n; i++) {
      let b = Math.floor((samples[i] - lo) / bw);
      if (b < 0) b = 0;
      if (b >= binCount) b = binCount - 1;
      counts[b]++;
    }
    const bins = [];
    for (let b = 0; b < binCount; b++) {
      const x0 = lo + b * bw;
      const x1 = x0 + bw;
      const mid = 0.5 * (x0 + x1);
      const outLow = Number.isFinite(lsl) && mid < lsl;
      const outHigh = Number.isFinite(usl) && mid > usl;
      bins.push({
        x0: x0,
        x1: x1,
        mid: mid,
        count: counts[b],
        density: counts[b] / (n * bw),
        outOfSpec: outLow || outHigh
      });
    }
    return bins;
  }

  function percentileSorted(sorted, q) {
    const n = sorted.length;
    if (n === 0) return 0;
    const idx = Math.max(0, Math.min(n - 1, q * (n - 1)));
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const f = idx - lo;
    return sorted[lo] * (1 - f) + sorted[hi] * f;
  }

  function runMonteCarlo(spec, nTrials, seed) {
    const trials = Math.max(100, Math.floor(Number(nTrials) || 10000));
    const activeSeed = (seed != null ? Number(seed) : 20261201) >>> 0;
    const rng = mulberry32(activeSeed);
    const evalRes = evaluateStack(spec);

    if (spec.mode === 'fastener_mmr') {
      return runFastenerMmrMonteCarlo(spec, evalRes, trials, activeSeed, rng);
    }

    const links = evalRes.links;
    const lsl = evalRes.lsl;
    const usl = evalRes.usl;
    const driftShift = evalRes.muShifted - evalRes.muGap;
    const samples = new Float64Array(trials);

    let sum = 0;
    let sumSq = 0;
    let failLow = 0;
    let failHigh = 0;

    for (let t = 0; t < trials; t++) {
      let g = driftShift;
      for (let i = 0; i < links.length; i++) {
        g += links[i].sign * sampleLinkValue(links[i], rng);
      }
      samples[t] = g;
      sum += g;
      sumSq += g * g;
      if (g < lsl) failLow++;
      else if (g > usl) failHigh++;
    }

    const mean = sum / trials;
    const variance = Math.max(0, sumSq / trials - mean * mean);
    const std = Math.sqrt(variance);

    const sorted = Array.from(samples).sort((a, b) => a - b);
    const min = sorted[0];
    const max = sorted[trials - 1];
    const p0135 = percentileSorted(sorted, 0.00135);
    const p99865 = percentileSorted(sorted, 0.99865);

    const failTotal = failLow + failHigh;
    const ppmLow = (failLow / trials) * 1e6;
    const ppmHigh = (failHigh / trials) * 1e6;
    const ppmTotal = (failTotal / trials) * 1e6;
    const yieldPct = ((trials - failTotal) / trials) * 100;
    const bins = buildHistogram(samples, 40, lsl, usl);

    return {
      mode: 'chain_1d',
      nTrials: trials,
      seed: activeSeed,
      mean: mean,
      std: std,
      min: min,
      max: max,
      p0135: p0135,
      p99865: p99865,
      failLow: failLow,
      failHigh: failHigh,
      failTotal: failTotal,
      ppmLow: ppmLow,
      ppmHigh: ppmHigh,
      ppmTotal: ppmTotal,
      yieldPct: yieldPct,
      bins: bins
    };
  }

  function runFastenerMmrMonteCarlo(spec, evalRes, trials, activeSeed, rng) {
    const holeLink = evalRes.links[0] || { mid: 6.71, half: 0.11, sigma: 0.11 / (3 * 1.33), dist: 'normal', nominal: 6.60, lowerDev: 0, upperDev: 0.22 };
    const boltLink = evalRes.links[1] || { mid: 5.91, half: 0.09, sigma: 0.09 / (3 * 1.33), dist: 'normal', nominal: 6.00, lowerDev: -0.18, upperDev: 0 };
    const holeMmc = holeLink.nominal + holeLink.lowerDev; // 6.600 mm
    const posTol = Math.max(0.02, Number(spec.posTol != null ? spec.posTol : 0.20));
    const cp = Math.max(0.5, Number(spec.cp) || 1.33);
    const useMmr = spec.useMmr !== false;

    // 2D CNC axis scatter (dx, dy) ~ N(0, sigmaXY) -> positional diameter = 2 * sqrt(dx^2 + dy^2)
    // Calibrated so RFS at Cp=1.33 rejects ~19-21% while ISO 2692 MMR rescues ~90% of rejects
    const sigmaXY = (posTol / 2) / (1.35 * cp);

    const clearanceSamples = new Float64Array(trials);
    const marginSamples = new Float64Array(trials);

    let rfsPassCount = 0;
    let mmrPassCount = 0;
    let rescuedParts = 0;
    let physicalClearPass = 0;
    let bonusSum = 0;
    let sum = 0;
    let sumSq = 0;
    let clearSum = 0;
    let clearMin = Infinity;
    let clearMax = -Infinity;

    for (let t = 0; t < trials; t++) {
      const dHole = sampleLinkValue(holeLink, rng);
      const dBolt = sampleLinkValue(boltLink, rng);
      const dx = sigmaXY * sampleStandardNormal(rng);
      const dy = sigmaXY * sampleStandardNormal(rng);
      const rPos = Math.hypot(dx, dy);
      const posDia = 2 * rPos;

      const bonus = Math.max(0, dHole - holeMmc);
      const allowMmr = posTol + bonus;
      const clearance = dHole - dBolt - posDia;

      const rfsOk = (posDia <= posTol);
      const mmrOk = (posDia <= allowMmr) && (clearance >= 0);

      if (rfsOk) rfsPassCount++;
      if (mmrOk) mmrPassCount++;
      if (mmrOk && !rfsOk) rescuedParts++;
      if (clearance >= 0) physicalClearPass++;

      bonusSum += bonus;
      clearanceSamples[t] = clearance;
      clearSum += clearance;
      if (clearance < clearMin) clearMin = clearance;
      if (clearance > clearMax) clearMax = clearance;

      const activeMargin = (useMmr ? allowMmr : posTol) - posDia;
      marginSamples[t] = activeMargin;
      sum += activeMargin;
      sumSq += activeMargin * activeMargin;
    }

    const mean = sum / trials;
    const std = Math.sqrt(Math.max(0, sumSq / trials - mean * mean));
    const sortedMargin = Array.from(marginSamples).sort((a, b) => a - b);
    const rfsPassRatePct = (rfsPassCount / trials) * 100;
    const mmrPassRatePct = (mmrPassCount / trials) * 100;
    const activePassCount = useMmr ? mmrPassCount : rfsPassCount;
    const failTotal = trials - activePassCount;
    const ppmTotal = (failTotal / trials) * 1e6;
    const yieldPct = (activePassCount / trials) * 100;

    const marginBins = buildHistogram(marginSamples, 40, 0, Infinity);
    const clearanceBins = buildHistogram(clearanceSamples, 40, 0, Infinity);

    return {
      mode: 'fastener_mmr',
      useMmr: useMmr,
      posTol: posTol,
      holeMmc: holeMmc,
      nTrials: trials,
      seed: activeSeed,
      mean: mean,
      std: std,
      min: sortedMargin[0],
      max: sortedMargin[trials - 1],
      p0135: percentileSorted(sortedMargin, 0.00135),
      p99865: percentileSorted(sortedMargin, 0.99865),
      failLow: failTotal,
      failHigh: 0,
      failTotal: failTotal,
      ppmLow: ppmTotal,
      ppmHigh: 0,
      ppmTotal: ppmTotal,
      yieldPct: yieldPct,
      rfsPassCount: rfsPassCount,
      mmrPassCount: mmrPassCount,
      rfsPassRatePct: rfsPassRatePct,
      mmrPassRatePct: mmrPassRatePct,
      rfsPpm: ((trials - rfsPassCount) / trials) * 1e6,
      mmrPpm: ((trials - mmrPassCount) / trials) * 1e6,
      rescuedParts: rescuedParts,
      physicalClearPct: (physicalClearPass / trials) * 100,
      meanBonusMm: bonusSum / trials,
      clearanceMean: clearSum / trials,
      clearanceMin: clearMin,
      clearanceMax: clearMax,
      bins: marginBins,
      clearanceBins: clearanceBins
    };
  }

  /* ---------- 5. Inverse Cost & Tolerance Allocator ---------- */
  function featureCost(t, a, b) {
    const safeT = Math.max(1e-5, t);
    return a + b / (safeT * safeT);
  }

  function computeAllocationSet(links, targetGapTol, mode, method, cp) {
    const n = links.length;
    if (n === 0) {
      return { mode: mode, method: method, targetGapTol: targetGapTol, achievedGapTol: 0, totalCost: 0, items: [] };
    }
    const safeTarget = Math.max(0.005, Number(targetGapTol) || 0.15);
    const safeCp = Math.max(0.5, Number(cp) || 1.33);
    const isWc = (method === 'wc');

    const weights = links.map(link => {
      const b = Math.max(0.1, Number(link.costWeight) || 1.0) * 0.05;
      const nom = Math.max(1, Math.abs(Number(link.nominal) || 10));
      if (mode === 'iso_cube_root') return Math.cbrt(nom);
      if (mode === 'min_cost') return isWc ? Math.pow(b, 1 / 3) : Math.pow(b, 1 / 4);
      return 1; // 'equal'
    });

    let scale = 1;
    if (isWc) {
      const sumW = weights.reduce((acc, w) => acc + w, 0);
      scale = safeTarget / sumW;
    } else {
      const rssNorm = Math.sqrt(weights.reduce((acc, w) => acc + w * w, 0));
      scale = (safeCp * safeTarget) / rssNorm;
    }

    let totalCost = 0;
    let sumT = 0;
    let sumSqT = 0;

    const items = links.map((link, idx) => {
      const a = Number(link.costFixed != null ? link.costFixed : 5.0);
      const b = Math.max(0.1, Number(link.costWeight) || 1.0) * 0.05;
      const tAlloc = weights[idx] * scale;
      const cost = featureCost(tAlloc, a, b);
      totalCost += cost;
      sumT += tAlloc;
      sumSqT += tAlloc * tAlloc;
      return {
        id: link.id || ('A' + (idx + 1)),
        name: link.name || ('Link ' + (idx + 1)),
        costWeight: Math.max(0.1, Number(link.costWeight) || 1.0),
        allocatedTol: tAlloc,
        allocatedHalf: tAlloc / 2,
        cost: cost
      };
    });

    const achievedGapTol = isWc ? sumT : (Math.sqrt(sumSqT) / safeCp);

    return {
      mode: mode,
      method: isWc ? 'wc' : 'rss',
      cp: safeCp,
      targetGapTol: safeTarget,
      achievedGapTol: achievedGapTol,
      totalCost: totalCost,
      items: items
    };
  }

  function allocateTolerances(links, targetGapTol, mode, method, cp) {
    const activeMode = mode || 'min_cost';
    const activeMethod = method || 'rss';
    const activeCp = Math.max(0.5, Number(cp) || 1.33);
    const res = computeAllocationSet(links, targetGapTol, activeMode, activeMethod, activeCp);
    const eq = activeMode === 'equal'
      ? res
      : computeAllocationSet(links, targetGapTol, 'equal', activeMethod, activeCp);
    const savingsPct = eq.totalCost > 0 ? (100 * (eq.totalCost - res.totalCost) / eq.totalCost) : 0;

    return Object.assign({}, res, {
      equalTotalCost: eq.totalCost,
      costSavingsPct: savingsPct
    });
  }

  function compareAllocations(links, targetGapTol, method, cp) {
    const m = method || 'rss';
    const c = Math.max(0.5, Number(cp) || 1.33);
    return {
      equal: allocateTolerances(links, targetGapTol, 'equal', m, c),
      iso_cube_root: allocateTolerances(links, targetGapTol, 'iso_cube_root', m, c),
      min_cost: allocateTolerances(links, targetGapTol, 'min_cost', m, c)
    };
  }

  /* ---------- 6. Built-In Assembly Presets ---------- */
  const ASSEMBLIES = {
    gearbox_circlip: {
      key: 'gearbox_circlip',
      title: 'Gearbox Shaft · Bearing 6004 · DIN 472 Circlip',
      shortTitle: 'Gearbox Circlip',
      mode: 'chain_1d',
      description: '5-link axial stack-up where Worst-Case fails on both limits while RSS at Cp = 1.33 passes cleanly with Cpk = 2.32.',
      lsl: 0.050,
      usl: 0.400,
      cp: 1.33,
      dist: 'normal',
      meanDriftSigma: 0,
      links: [
        { id: 'A1', name: 'Housing Bore Depth', sign: +1, nominal: 38.000, upperDev: 0.080, lowerDev: 0.000, costWeight: 2.2, isoCode: '' },
        { id: 'A2', name: 'Bearing 6004 Width', sign: -1, nominal: 12.000, upperDev: 0.000, lowerDev: -0.120, costWeight: 3.5, isoCode: '' },
        { id: 'A3', name: 'Spacer Sleeve', sign: -1, nominal: 22.350, upperDev: 0.050, lowerDev: -0.050, costWeight: 1.0, isoCode: '' },
        { id: 'A4', name: 'Calibration Shim', sign: -1, nominal: 2.000, upperDev: 0.030, lowerDev: -0.030, costWeight: 1.4, isoCode: '' },
        { id: 'A5', name: 'DIN 472 Circlip', sign: -1, nominal: 1.550, upperDev: 0.000, lowerDev: -0.060, costWeight: 2.6, isoCode: '' }
      ]
    },
    roloff_clevis: {
      key: 'roloff_clevis',
      title: 'Roloff/Matek Ex. 2.3 · Clevis & Lever Axial Gap',
      shortTitle: 'Roloff Ex. 2.3',
      mode: 'chain_1d',
      description: '2-link textbook benchmark comparing exact Worst-Case (T_WC = 0.100 mm) against statistical RSS (T_RSS = 0.0707 mm at Cp = 1.00).',
      lsl: 0.100,
      usl: 0.200,
      cp: 1.00,
      dist: 'normal',
      meanDriftSigma: 0,
      links: [
        { id: 'A1', name: 'Clevis Fork Slot', sign: +1, nominal: 30.150, upperDev: 0.025, lowerDev: -0.025, costWeight: 1.8, isoCode: '' },
        { id: 'A2', name: 'Lever Hub Width', sign: -1, nominal: 30.000, upperDev: 0.025, lowerDev: -0.025, costWeight: 1.2, isoCode: '' }
      ]
    },
    fastener_mmr: {
      key: 'fastener_mmr',
      title: 'M6 Fastener Radial Stack · RFS vs. ISO 2692 Ⓜ',
      shortTitle: 'M6 Fastener Ⓜ',
      mode: 'fastener_mmr',
      description: 'Ø6.60 H13 clearance hole + Ø6.00 h13 bolt + ⌖ Ø0.20 positional callout showing dynamic ISO 2692 Ⓜ bonus tolerance rescue.',
      lsl: 0.000,
      usl: 1.100,
      cp: 1.33,
      dist: 'normal',
      meanDriftSigma: 0,
      posTol: 0.200,
      useMmr: true,
      links: [
        { id: 'A1', name: 'Clearance Hole Ø6.60 H13', sign: +1, nominal: 6.600, upperDev: 0.220, lowerDev: 0.000, costWeight: 1.5, isoCode: '6.6H13' },
        { id: 'A2', name: 'M6 Bolt Shank Ø6.00 h13', sign: -1, nominal: 6.000, upperDev: 0.000, lowerDev: -0.180, costWeight: 1.2, isoCode: '6h13' },
        { id: 'A3', name: 'Positional Zone ⌖ Ø0.20', sign: -1, nominal: 0.200, upperDev: 0.100, lowerDev: -0.100, costWeight: 3.2, isoCode: '' }
      ]
    },
    custom_chain: {
      key: 'custom_chain',
      title: 'Custom Multi-Link Stack · Editable ISO 286 Chain',
      shortTitle: 'Custom Chain',
      mode: 'chain_1d',
      description: '4-link editable baseline for custom chains. Add or remove links, flip vector signs, or apply ISO 286 codes (e.g. 40g8, 42H7).',
      lsl: 0.020,
      usl: 0.260,
      cp: 1.33,
      dist: 'normal',
      meanDriftSigma: 0,
      links: [
        { id: 'A1', name: 'Base Frame Length', sign: +1, nominal: 60.000, upperDev: 0.060, lowerDev: 0.000, costWeight: 2.0, isoCode: '' },
        { id: 'A2', name: 'Bearing Block 42H7', sign: -1, nominal: 42.000, upperDev: 0.025, lowerDev: 0.000, costWeight: 2.8, isoCode: '42H7' },
        { id: 'A3', name: 'Ground Collar', sign: -1, nominal: 12.000, upperDev: 0.020, lowerDev: -0.020, costWeight: 1.3, isoCode: '' },
        { id: 'A4', name: 'End Plate', sign: -1, nominal: 5.880, upperDev: 0.030, lowerDev: -0.030, costWeight: 1.0, isoCode: '' }
      ]
    }
  };

  function cloneAssembly(key) {
    const src = ASSEMBLIES[key] || ASSEMBLIES.gearbox_circlip;
    return {
      key: src.key,
      title: src.title,
      shortTitle: src.shortTitle,
      mode: src.mode,
      description: src.description,
      lsl: src.lsl,
      usl: src.usl,
      cp: src.cp,
      dist: src.dist,
      meanDriftSigma: src.meanDriftSigma,
      posTol: src.posTol != null ? src.posTol : 0.200,
      useMmr: src.useMmr !== false,
      links: src.links.map(l => Object.assign({}, l))
    };
  }

  /* ---------- 7. ISO 128 Print SVG Export (strictly #000000 and #ffffff) ---------- */
  function escXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtSigned(val, dp) {
    const fixed = Number(val).toFixed(dp);
    return fixed.replace('-', '\u2212');
  }

  function fmtPlusMinus(val, dp) {
    const n = Number(val);
    if (n > 0) return '+' + n.toFixed(dp);
    if (n < 0) return '\u2212' + Math.abs(n).toFixed(dp);
    return '0.' + '0'.repeat(dp);
  }

  function buildStackPrintSvg(spec, res) {
    const r = res || evaluateStack(spec);
    const W = 960;
    const H = 640;
    const mono = '"Iosevka Charon Mono", ui-monospace, monospace';
    const title = escXml(spec.title || 'Tolerance Stack-Up Report');
    const wcStatus = r.wcPass ? 'PASS' : 'FAIL';
    const rssStatus = r.rssPass ? 'PASS' : 'FAIL';
    const cpkText = Number.isFinite(r.effectiveCpk) ? fmtSigned(r.effectiveCpk, 2) : 'INF';
    const ppmText = r.effectivePpmTotal < 0.1 ? '< 0.1' : fmtSigned(r.effectivePpmTotal, 1);

    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">');
    out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#ffffff"/>');
    // ISO 128 outer & inner drawing frame
    out.push('<rect x="16" y="16" width="' + (W - 32) + '" height="' + (H - 32) + '" fill="none" stroke="#000000" stroke-width="1.6"/>');
    out.push('<rect x="22" y="22" width="' + (W - 44) + '" height="' + (H - 44) + '" fill="none" stroke="#000000" stroke-width="0.7" stroke-opacity="0.7"/>');

    // Header band
    out.push('<line x1="22" y1="74" x2="' + (W - 22) + '" y2="74" stroke="#000000" stroke-width="1"/>');
    out.push('<text x="36" y="45" font-family="' + mono + '" font-size="15" font-weight="700" fill="#000000">ISO 128 TOLERANCE STACK-UP SHEET · ' + title + '</text>');
    out.push('<text x="36" y="64" font-family="' + mono + '" font-size="11" fill="#000000" fill-opacity="0.75">UNITS: mm  |  SPEC: [' + fmtSigned(r.lsl, 3) + ', ' + fmtSigned(r.usl, 3) + '] mm  |  WC: ' + wcStatus + '  |  RSS: ' + rssStatus + ' (Cpk ' + cpkText + ', ' + ppmText + ' ppm)</text>');

    // Panel A: Signed Vector Loop Diagram
    out.push('<text x="36" y="96" font-family="' + mono + '" font-size="11" font-weight="700" fill="#000000">1. SIGNED 1D VECTOR LOOP</text>');
    const loopLeft = 56;
    const loopRight = 904;
    const loopW = loopRight - loopLeft;
    let cum = 0;
    let minC = 0;
    let maxC = 0;
    const steps = [];
    r.links.forEach(l => {
      const next = cum + l.sign * l.mid;
      steps.push({ link: l, x0: cum, x1: next });
      cum = next;
      if (cum < minC) minC = cum;
      if (cum > maxC) maxC = cum;
    });
    const span = Math.max(1e-3, maxC - minC);
    const mapX = v => loopLeft + ((v - minC) / span) * loopW;

    // Datum zero line
    const xZero = mapX(0);
    out.push('<line x1="' + xZero.toFixed(1) + '" y1="106" x2="' + xZero.toFixed(1) + '" y2="255" stroke="#000000" stroke-width="0.9" stroke-dasharray="10 3 2 3" stroke-opacity="0.65"/>');
    out.push('<text x="' + (xZero + 4).toFixed(1) + '" y="116" font-family="' + mono + '" font-size="9" fill="#000000">DATUM 0</text>');

    const rowStep = Math.min(24, 120 / Math.max(1, steps.length));
    steps.forEach((st, idx) => {
      const y = 128 + idx * rowStep;
      const xa = mapX(st.x0);
      const xb = mapX(st.x1);
      const dir = xb >= xa ? 1 : -1;
      out.push('<line x1="' + xa.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + xb.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#000000" stroke-width="' + (st.link.sign > 0 ? '1.6' : '1.2') + '"' + (st.link.sign < 0 ? ' stroke-dasharray="6 3"' : '') + '/>');
      out.push('<polygon points="' + xb.toFixed(1) + ',' + y.toFixed(1) + ' ' + (xb - dir * 7).toFixed(1) + ',' + (y - 3.2).toFixed(1) + ' ' + (xb - dir * 7).toFixed(1) + ',' + (y + 3.2).toFixed(1) + '" fill="#000000"/>');
      const midX = 0.5 * (xa + xb);
      const lbl = escXml(st.link.id + ' (' + (st.link.sign > 0 ? '+' : '\u2212') + fmtSigned(st.link.nominal, 2) + ')');
      out.push('<rect x="' + (midX - 42).toFixed(1) + '" y="' + (y - 12).toFixed(1) + '" width="84" height="11" fill="#ffffff" fill-opacity="0.9"/>');
      out.push('<text x="' + midX.toFixed(1) + '" y="' + (y - 3.5).toFixed(1) + '" text-anchor="middle" font-family="' + mono + '" font-size="9.5" fill="#000000">' + lbl + '</text>');
    });

    // Closing gap vector
    const yGap = 248;
    const xEnd = mapX(r.muGap);
    out.push('<line x1="' + xZero.toFixed(1) + '" y1="' + yGap + '" x2="' + xEnd.toFixed(1) + '" y2="' + yGap + '" stroke="#000000" stroke-width="2.2"/>');
    out.push('<text x="' + Math.max(loopLeft, Math.min(loopRight - 220, xEnd + 8)).toFixed(1) + '" y="' + (yGap + 4) + '" font-family="' + mono + '" font-size="10.5" font-weight="700" fill="#000000">CLOSING GAP \u03bc = ' + fmtSigned(r.muGap, 3) + ' mm</text>');

    // Panel B (Lower Left): Tolerance Band Comparison Ruler
    out.push('<line x1="22" y1="274" x2="' + (W - 22) + '" y2="274" stroke="#000000" stroke-width="0.9"/>');
    out.push('<line x1="450" y1="274" x2="450" y2="' + (H - 68) + '" stroke="#000000" stroke-width="0.9"/>');
    out.push('<text x="36" y="296" font-family="' + mono + '" font-size="11" font-weight="700" fill="#000000">2. GAP LIMITS vs. SPECIFICATION</text>');

    const bandMin = Math.min(r.lsl, r.wcMin, r.benderMin) - 0.05 * Math.max(0.1, r.wcTol);
    const bandMax = Math.max(r.usl, r.wcMax, r.benderMax) + 0.05 * Math.max(0.1, r.wcTol);
    const bSpan = Math.max(1e-4, bandMax - bandMin);
    const mapB = v => 52 + ((v - bandMin) / bSpan) * 372;

    const xLsl = mapB(r.lsl);
    const xUsl = mapB(r.usl);
    out.push('<line x1="' + xLsl.toFixed(1) + '" y1="312" x2="' + xLsl.toFixed(1) + '" y2="498" stroke="#000000" stroke-width="1.3" stroke-dasharray="4 3"/>');
    out.push('<line x1="' + xUsl.toFixed(1) + '" y1="312" x2="' + xUsl.toFixed(1) + '" y2="498" stroke="#000000" stroke-width="1.3" stroke-dasharray="4 3"/>');
    out.push('<text x="' + xLsl.toFixed(1) + '" y="512" text-anchor="middle" font-family="' + mono + '" font-size="9.5" fill="#000000">LSL ' + fmtSigned(r.lsl, 3) + '</text>');
    out.push('<text x="' + xUsl.toFixed(1) + '" y="512" text-anchor="middle" font-family="' + mono + '" font-size="9.5" fill="#000000">USL ' + fmtSigned(r.usl, 3) + '</text>');

    const bars = [
      { label: 'Worst-Case', lo: r.wcMin, hi: r.wcMax, op: 0.14, y: 332 },
      { label: 'Bender 1.5x', lo: r.benderMin, hi: r.benderMax, op: 0.28, y: 388 },
      { label: 'RSS +/-3s', lo: r.rssMin, hi: r.rssMax, op: 0.50, y: 444 }
    ];
    bars.forEach(b => {
      const bx0 = mapB(b.lo);
      const bx1 = mapB(b.hi);
      out.push('<text x="52" y="' + (b.y - 6) + '" font-family="' + mono + '" font-size="9.5" fill="#000000">' + b.label + ': [' + fmtSigned(b.lo, 3) + ', ' + fmtSigned(b.hi, 3) + '] mm</text>');
      out.push('<rect x="' + bx0.toFixed(1) + '" y="' + b.y + '" width="' + Math.max(2, bx1 - bx0).toFixed(1) + '" height="20" fill="#000000" fill-opacity="' + b.op + '" stroke="#000000" stroke-width="1.1"/>');
    });
    const xMu = mapB(r.muGap);
    out.push('<line x1="' + xMu.toFixed(1) + '" y1="322" x2="' + xMu.toFixed(1) + '" y2="472" stroke="#000000" stroke-width="1.4"/>');

    // Panel C (Lower Right): Link & Pareto Table
    out.push('<text x="468" y="296" font-family="' + mono + '" font-size="11" font-weight="700" fill="#000000">3. LINK SCHEDULE &amp; PARETO VARIANCE (% \u03c3\u00b2)</text>');
    const cols = [468, 502, 650, 718, 796, 868];
    const headers = ['ID', 'LINK', 'NOM', 'DEV (mm)', '\u03c3 (mm)', '\u03c3\u00b2 %'];
    headers.forEach((h, i) => {
      out.push('<text x="' + cols[i] + '" y="318" font-family="' + mono + '" font-size="9.5" font-weight="700" fill="#000000">' + h + '</text>');
    });
    out.push('<line x1="468" y1="324" x2="926" y2="324" stroke="#000000" stroke-width="0.9"/>');

    r.links.slice(0, 9).forEach((l, idx) => {
      const y = 342 + idx * 22;
      const signStr = l.sign > 0 ? '+' : '\u2212';
      const devStr = fmtPlusMinus(l.upperDev, 3) + '/' + fmtPlusMinus(l.lowerDev, 3);
      out.push('<text x="' + cols[0] + '" y="' + y + '" font-family="' + mono + '" font-size="9.5" fill="#000000">' + escXml(l.id) + '</text>');
      out.push('<text x="' + cols[1] + '" y="' + y + '" font-family="' + mono + '" font-size="9.5" fill="#000000">' + escXml(l.name.slice(0, 20)) + '</text>');
      out.push('<text x="' + cols[2] + '" y="' + y + '" font-family="' + mono + '" font-size="9.5" fill="#000000">' + signStr + fmtSigned(l.nominal, 2) + '</text>');
      out.push('<text x="' + cols[3] + '" y="' + y + '" font-family="' + mono + '" font-size="9" fill="#000000">' + devStr + '</text>');
      out.push('<text x="' + cols[4] + '" y="' + y + '" font-family="' + mono + '" font-size="9.5" fill="#000000">' + fmtSigned(l.sigma, 4) + '</text>');
      out.push('<text x="' + cols[5] + '" y="' + y + '" font-family="' + mono + '" font-size="9.5" font-weight="700" fill="#000000">' + fmtSigned(l.contribPct, 1) + '%</text>');
      out.push('<line x1="468" y1="' + (y + 6) + '" x2="926" y2="' + (y + 6) + '" stroke="#000000" stroke-width="0.4" stroke-opacity="0.35"/>');
    });

    // ISO Title Block Footer
    out.push('<line x1="22" y1="' + (H - 68) + '" x2="' + (W - 22) + '" y2="' + (H - 68) + '" stroke="#000000" stroke-width="1"/>');
    out.push('<text x="36" y="' + (H - 46) + '" font-family="' + mono + '" font-size="10" font-weight="700" fill="#000000">STATISTICAL TOLERANCE STACK-UP LAB · XALLACE.GITHUB.IO</text>');
    out.push('<text x="36" y="' + (H - 31) + '" font-family="' + mono + '" font-size="9" fill="#000000" fill-opacity="0.75">ISO 128 PRINT PLATE · WORST-CASE: ' + fmtSigned(r.wcTol, 3) + ' mm · RSS (6\u03c3): ' + fmtSigned(r.rssTol, 3) + ' mm · BENDER 1.5x: ' + fmtSigned(r.benderTol, 3) + ' mm</text>');
    out.push('</svg>');
    return out.join('\n');
  }

  const api = {
    ISO_BANDS: ISO_BANDS,
    IT_TABLE: IT_TABLE,
    HOLE_ZONES: HOLE_ZONES,
    SHAFT_ZONES: SHAFT_ZONES,
    ASSEMBLIES: ASSEMBLIES,
    cloneAssembly: cloneAssembly,
    iso286Tolerance: iso286Tolerance,
    iso286Fit: iso286Fit,
    parseIsoSpec: parseIsoSpec,
    erfc: erfc,
    normalCdf: normalCdf,
    normalUpperTail: normalUpperTail,
    normalPdf: normalPdf,
    evaluateStack: evaluateStack,
    mulberry32: mulberry32,
    runMonteCarlo: runMonteCarlo,
    allocateTolerances: allocateTolerances,
    compareAllocations: compareAllocations,
    buildStackPrintSvg: buildStackPrintSvg
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.StackModel = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
