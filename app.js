/* ==========================================================================
   Statistical Tolerance Stack-Up Lab · Interactive UI & High-DPI Drawings
   All screen colours come from CSS tokens; canvas fonts use Iosevka Charon Mono.
   ========================================================================== */
(function () {
  'use strict';

  const M = window.StackModel;
  const $ = id => document.getElementById(id);
  const MONO = '"Iosevka Charon Mono", ui-monospace, monospace';
  const SUB = '"Iosevka Charon", sans-serif';
  const DEFAULT_SEED = 20261201;

  /* ---------- State ---------- */
  const state = {
    view: 'chain',
    spec: M.cloneAssembly('gearbox_circlip'),
    showBender: true,
    mcSeed: DEFAULT_SEED,
    allocTargetTol: 0.160,
    allocMethod: 'rss',
    iso: {
      nominal: 40,
      holeZone: 'H',
      holeGrade: 7,
      shaftZone: 'g',
      shaftGrade: 6
    },
    tourStep: -1,
    cachedEval: null,
    cachedMc: null
  };

  /* ---------- Formatting Helpers ---------- */
  function fmt(v, dp) {
    const d = dp != null ? dp : 3;
    const n = Number(v);
    if (!Number.isFinite(n)) return 'INF';
    const fixed = (Math.abs(n) < Math.pow(10, -(d + 2)) ? 0 : n).toFixed(d);
    return fixed.replace('-', '\u2212');
  }

  function fmtSigned(v, dp) {
    const d = dp != null ? dp : 3;
    const n = Number(v);
    if (!Number.isFinite(n)) return 'INF';
    if (Math.abs(n) < Math.pow(10, -(d + 2))) return '0' + (d > 0 ? '.' + '0'.repeat(d) : '');
    return (n > 0 ? '+' : '\u2212') + Math.abs(n).toFixed(d);
  }

  function fmtUm(v) {
    const n = Number(v);
    const isInt = Math.abs(n - Math.round(n)) < 1e-6;
    const dp = isInt ? 0 : 1;
    if (Math.abs(n) < 1e-6) return '0';
    return (n > 0 ? '+' : '\u2212') + Math.abs(n).toFixed(dp);
  }

  function fmtPpm(ppm) {
    if (!Number.isFinite(ppm)) return 'INF';
    if (ppm < 0.05) return '< 0.1 ppm';
    if (ppm < 10) return fmt(ppm, 2) + ' ppm';
    if (ppm < 1000) return fmt(ppm, 1) + ' ppm';
    return Math.round(ppm).toLocaleString('en-US') + ' ppm';
  }

  function token(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function getColors() {
    return {
      paper: token('--draw-paper'),
      grid: token('--draw-grid'),
      ink: token('--draw-ink'),
      soft: token('--draw-ink-soft'),
      dim: token('--draw-dim'),
      fill: token('--draw-part-fill'),
      accent: token('--accent'),
      ok: token('--st-ok'),
      fail: token('--st-fail'),
      warn: token('--st-warn'),
      info: token('--st-info'),
      panel: token('--bg-panel'),
      border: token('--border')
    };
  }

  function setupCanvas(cv) {
    if (!cv || !cv.offsetParent) return null;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (w <= 0 || h <= 0) return null;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g: g, w: w, h: h, C: getColors() };
  }

  function drawGrid(g, w, h, C) {
    g.fillStyle = C.paper;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = C.grid;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0.5; x < w; x += 24) {
      g.moveTo(x, 0);
      g.lineTo(x, h);
    }
    for (let y = 0.5; y < h; y += 24) {
      g.moveTo(0, y);
      g.lineTo(w, y);
    }
    g.stroke();
  }

  function drawLabelPatch(g, text, x, y, color, paper, align, fontStr) {
    g.save();
    g.font = fontStr || ('600 11px ' + MONO);
    g.textAlign = align || 'center';
    g.textBaseline = 'middle';
    const tw = g.measureText(text).width;
    let rx = x - tw / 2 - 4;
    if (align === 'left') rx = x - 3;
    else if (align === 'right') rx = x - tw - 4;
    g.fillStyle = paper;
    g.fillRect(rx, y - 8, tw + 8, 16);
    g.fillStyle = color;
    g.fillText(text, x, y);
    g.restore();
  }

  function drawHatchRect(g, x, y, w, h, strokeColor, step) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.strokeStyle = strokeColor;
    g.globalAlpha = 0.32;
    g.lineWidth = 1;
    const sp = step || 8;
    g.beginPath();
    for (let d = -h; d < w + h; d += sp) {
      g.moveTo(x + d, y + h);
      g.lineTo(x + d + h, y);
    }
    g.stroke();
    g.restore();
  }

  function drawArrow(g, x1, y1, x2, y2, color, width, dash) {
    g.save();
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = width || 1.6;
    if (dash) g.setLineDash(dash);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.setLineDash([]);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len >= 6) {
      const ux = dx / len;
      const uy = dy / len;
      const ah = 7;
      const aw = 3.2;
      g.beginPath();
      g.moveTo(x2, y2);
      g.lineTo(x2 - ux * ah - uy * aw, y2 - uy * ah + ux * aw);
      g.lineTo(x2 - ux * ah + uy * aw, y2 - uy * ah - ux * aw);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  function setVerdict(id, cls, value, sub) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('pass', 'fail', 'warn', 'info');
    if (cls) el.classList.add(cls);
    el.querySelector('.v-value').textContent = value;
    el.querySelector('.v-sub').textContent = sub;
  }

  /* ---------- Guided Tour ---------- */
  const TOUR_STOPS = [
    {
      view: 'chain',
      preset: 'gearbox_circlip',
      title: 'The Gearbox Worst-Case vs. RSS Paradox',
      text: 'This 5-link bearing-circlip stack FAILS Worst-Case on both limits (+0.020 to +0.440 mm vs. [0.050, 0.400] mm), yet statistical RSS at Cp = 1.33 passes easily (Cpk = 2.32, < 0.1 ppm). Look at FIG. 1B: Bearing 6004 drives 37.9% of assembly variance.'
    },
    {
      view: 'mc',
      preset: 'gearbox_circlip',
      title: '10,000-Trial Monte Carlo & Process Drift',
      text: 'Deterministic Mulberry32 sampling verifies analytical RSS against 10,000 simulated builds. Compare the tight empirical bell curve against the wide orange Worst-Case bounds and cyan Bender 1.5× safety markers — or toggle 1.5σ Mean Drift to test tool wear.'
    },
    {
      view: 'mc',
      preset: 'fastener_mmr',
      useMmr: true,
      title: 'ISO 2692 Ⓜ Fastener Bonus Rescue',
      text: 'With an Ø6.60 H13 clearance hole and Ø6.00 h13 bolt, strict RFS (⌖ Ø0.20) rejects ~20% of functional parts. Activating ISO 2692 Ⓜ adds each hole’s departure from MMC as bonus positional tolerance, rescuing >1,700 parts per 10,000 with 100% physical clearance.'
    },
    {
      view: 'alloc',
      preset: 'gearbox_circlip',
      title: 'Lagrange Minimum-Cost Tolerance Allocation',
      text: 'When tightening a stack to a target gap tolerance T_target, equal allocation wastes money on costly features (like the ISO 492 bearing). Closed-form Lagrange optimization (t_i ∝ b_i^(1/4) for RSS) relaxes expensive features and tightens cheap sleeves to hit the exact same T_target for lower cost.'
    }
  ];

  function renderTour() {
    const banner = $('tour-banner');
    if (state.tourStep < 0 || state.tourStep >= TOUR_STOPS.length) {
      banner.classList.add('hidden');
      return;
    }
    const stop = TOUR_STOPS[state.tourStep];
    banner.classList.remove('hidden');
    $('tour-kicker').textContent = 'TOUR STOP ' + (state.tourStep + 1) + ' / ' + TOUR_STOPS.length;
    $('tour-title').textContent = stop.title;
    $('tour-text').textContent = stop.text;
    $('tour-prev').disabled = (state.tourStep === 0);
    $('tour-next').textContent = state.tourStep === TOUR_STOPS.length - 1 ? 'Finish ✓' : 'Next →';

    loadPreset(stop.preset, { keepView: true });
    if (typeof stop.useMmr === 'boolean') {
      state.spec.useMmr = stop.useMmr;
    }
    switchView(stop.view);
    updateAll(true);
  }

  /* ---------- Tabs & Preset Loading ---------- */
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.tab-btn').forEach(b => {
      const active = b.dataset.view === viewName;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.view').forEach(v => {
      v.classList.toggle('active', v.id === 'view-' + viewName);
    });
    drawActiveView();
  }

  function loadPreset(presetKey, opts) {
    state.spec = M.cloneAssembly(presetKey);
    // Keep sensible default allocation target matched to the preset spec window
    const specSpan = Math.max(0.06, state.spec.usl - state.spec.lsl);
    state.allocTargetTol = Math.min(0.45, Math.max(0.06, Math.round((specSpan * 0.5) / 0.005) * 0.005));
    if (presetKey === 'gearbox_circlip') state.allocTargetTol = 0.160;
    if (presetKey === 'roloff_clevis') state.allocTargetTol = 0.075;
    syncPresetButtons(presetKey);
    syncSpecSliders();
    rebuildLinkTable();
    rebuildAllocWeightSliders();
    if (!opts || !opts.keepView) {
      updateAll(true);
    }
  }

  function syncPresetButtons(activeKey) {
    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.preset === activeKey);
    });
  }

  function syncSpecSliders() {
    const s = state.spec;
    const minSlider = Math.min(-0.20, Math.floor((s.lsl - 0.30) * 20) / 20);
    const maxSlider = Math.max(1.20, Math.ceil((s.usl + 0.30) * 20) / 20);
    $('in-lsl').min = String(minSlider);
    $('in-lsl').max = String(maxSlider);
    $('in-lsl').value = String(s.lsl);
    $('in-usl').min = String(minSlider);
    $('in-usl').max = String(maxSlider);
    $('in-usl').value = String(s.usl);

    $('in-cp').value = String(s.cp);
    $('in-mc-cp').value = String(s.cp);
    $('in-alloc-cp').value = String(s.cp);

    $('in-drift').checked = s.meanDriftSigma > 0;
    $('in-mc-drift').checked = s.meanDriftSigma > 0;

    $('in-postol').value = String(s.posTol != null ? s.posTol : 0.20);
    $('in-alloc-target').value = String(state.allocTargetTol);

    document.querySelectorAll('[data-dist]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.dist === s.dist);
    });
    document.querySelectorAll('[data-mmr]').forEach(btn => {
      const isMmr = btn.dataset.mmr === 'mmr';
      btn.classList.toggle('active', isMmr === (s.useMmr !== false));
    });
    document.querySelectorAll('[data-method]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.method === state.allocMethod);
    });
    $('preset-desc').textContent = s.description || '';
  }

  /* ---------- Editable Link Table ---------- */
  function rebuildLinkTable() {
    const tbody = $('link-tbody');
    const targetSel = $('iso-apply-target');
    const links = state.spec.links;

    tbody.innerHTML = '';
    targetSel.innerHTML = '';

    links.forEach((link, idx) => {
      link.id = 'A' + (idx + 1);
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = link.id + ' · ' + link.name.slice(0, 14);
      targetSel.appendChild(opt);

      const tr = document.createElement('tr');

      const tdSign = document.createElement('td');
      const btnSign = document.createElement('button');
      btnSign.type = 'button';
      btnSign.className = 'sign-btn ' + (link.sign > 0 ? 'pos' : 'neg');
      btnSign.textContent = link.sign > 0 ? '+' : '\u2212';
      btnSign.title = 'Toggle link direction (+ / −)';
      btnSign.addEventListener('click', () => {
        link.sign = link.sign > 0 ? -1 : 1;
        btnSign.className = 'sign-btn ' + (link.sign > 0 ? 'pos' : 'neg');
        btnSign.textContent = link.sign > 0 ? '+' : '\u2212';
        updateAll(true);
      });
      tdSign.appendChild(btnSign);
      tr.appendChild(tdSign);

      const tdName = document.createElement('td');
      const inName = document.createElement('input');
      inName.type = 'text';
      inName.className = 'link-input link-name';
      inName.value = link.name;
      inName.setAttribute('aria-label', link.id + ' name');
      inName.addEventListener('input', () => {
        link.name = inName.value || link.id;
        opt.textContent = link.id + ' · ' + link.name.slice(0, 14);
        updateAll(false);
      });
      tdName.appendChild(inName);
      tr.appendChild(tdName);

      const makeNumCell = (field, step) => {
        const td = document.createElement('td');
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'link-input';
        inp.step = step;
        inp.value = Number(link[field]).toFixed(3);
        inp.setAttribute('aria-label', link.id + ' ' + field);
        inp.addEventListener('input', () => {
          const val = Number(inp.value);
          if (Number.isFinite(val)) {
            link[field] = val;
            updateAll(true);
          }
        });
        td.appendChild(inp);
        return td;
      };

      tr.appendChild(makeNumCell('nominal', '0.05'));
      tr.appendChild(makeNumCell('upperDev', '0.005'));
      tr.appendChild(makeNumCell('lowerDev', '0.005'));

      const tdDel = document.createElement('td');
      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'del-btn';
      btnDel.textContent = '×';
      btnDel.title = 'Remove link';
      btnDel.disabled = links.length <= 1;
      btnDel.addEventListener('click', () => {
        if (links.length <= 1) return;
        links.splice(idx, 1);
        rebuildLinkTable();
        rebuildAllocWeightSliders();
        updateAll(true);
      });
      tdDel.appendChild(btnDel);
      tr.appendChild(tdDel);

      tbody.appendChild(tr);
    });
  }

  function rebuildAllocWeightSliders() {
    const wrap = $('alloc-weights');
    wrap.innerHTML = '';
    state.spec.links.forEach((link, idx) => {
      const row = document.createElement('div');
      row.className = 'slider-item';
      const head = document.createElement('div');
      head.className = 'slider-head';
      const lbl = document.createElement('span');
      lbl.textContent = (link.id || ('A' + (idx + 1))) + ' · ' + link.name;
      const val = document.createElement('strong');
      val.id = 'o-wt-' + idx;
      val.textContent = fmt(link.costWeight || 1.0, 1) + '×';
      head.appendChild(lbl);
      head.appendChild(val);

      const rng = document.createElement('input');
      rng.type = 'range';
      rng.min = '0.5';
      rng.max = '5.0';
      rng.step = '0.1';
      rng.value = String(link.costWeight || 1.0);
      rng.addEventListener('input', () => {
        link.costWeight = Number(rng.value);
        val.textContent = fmt(link.costWeight, 1) + '×';
        updateAllocationUI();
        drawAllocationCanvases();
      });

      row.appendChild(head);
      row.appendChild(rng);
      wrap.appendChild(row);
    });
  }

  /* ---------- Master Update ---------- */
  function updateAll(reRunMc) {
    state.cachedEval = M.evaluateStack(state.spec);
    if (reRunMc || !state.cachedMc) {
      state.cachedMc = M.runMonteCarlo(state.spec, 10000, state.mcSeed);
    }
    updateChainUI();
    updateMcUI();
    updateAllocationUI();
    updateIsoUI();
    drawActiveView();
  }

  function drawActiveView() {
    if (state.view === 'chain') {
      drawChainCanvas();
      drawParetoCanvas();
    } else if (state.view === 'mc') {
      drawMcCanvas();
    } else if (state.view === 'alloc') {
      drawAllocationCanvases();
    } else if (state.view === 'iso') {
      drawIsoCanvas();
    }
  }

  /* ---------- View 1: Chain & Vector Loop UI ---------- */
  function updateChainUI() {
    const s = state.spec;
    const r = state.cachedEval;

    $('o-lsl').textContent = fmt(s.lsl, 3) + ' mm';
    $('o-usl').textContent = fmt(s.usl, 3) + ' mm';
    $('o-cp').textContent = fmt(s.cp, 2);

    setVerdict(
      'v-wc',
      r.wcPass ? 'pass' : 'fail',
      r.wcPass ? 'PASS' : 'FAIL',
      '[' + fmt(r.wcMin, 3) + ', ' + fmt(r.wcMax, 3) + '] mm · T_WC = ' + fmt(r.wcTol, 3) + ' mm'
    );

    const effCpk = r.effectiveCpk;
    let rssCls = 'fail';
    let rssLabel = 'FAIL';
    if (r.rssPass && effCpk >= 1.33) {
      rssCls = 'pass';
      rssLabel = 'PASS · Cpk ' + fmt(effCpk, 2);
    } else if (r.rssPass || effCpk >= 1.0) {
      rssCls = 'warn';
      rssLabel = 'WARN · Cpk ' + fmt(effCpk, 2);
    } else {
      rssLabel = 'FAIL · Cpk ' + fmt(effCpk, 2);
    }
    setVerdict(
      'v-rss',
      rssCls,
      rssLabel,
      'RSS [' + fmt(r.rssMin, 3) + ', ' + fmt(r.rssMax, 3) + '] · Bender [' + fmt(r.benderMin, 3) + ', ' + fmt(r.benderMax, 3) + ']'
    );

    const ppm = r.effectivePpmTotal;
    const scrapCls = ppm <= 100 ? 'pass' : (ppm <= 3000 ? 'warn' : 'fail');
    const scrapWord = ppm <= 100 ? 'PASS' : (ppm <= 3000 ? 'WARN' : 'FAIL');
    setVerdict(
      'v-scrap',
      scrapCls,
      scrapWord + ' · ' + fmtPpm(ppm),
      'Yield ' + fmt(r.effectiveYieldPct, 4) + '%' + (s.meanDriftSigma > 0 ? ' (with 1.5σ drift)' : ' (centered)')
    );

    const top = r.pareto[0];
    $('pareto-note').textContent = top
      ? ('#1 Driver: ' + top.id + ' ' + top.name + ' (' + fmt(top.contribPct, 1) + '% of σ²)')
      : 'No links';

    $('chain-summary-tbl').innerHTML = [
      ['Nominal Sum', fmt(r.nominalSum, 3) + ' mm'],
      ['Assembly Mean μ_G', fmt(r.muGap, 3) + ' mm'],
      ['Worst-Case Range', '[' + fmt(r.wcMin, 3) + ', ' + fmt(r.wcMax, 3) + '] mm'],
      ['RSS ±3σ Range', '[' + fmt(r.rssMin, 3) + ', ' + fmt(r.rssMax, 3) + '] mm'],
      ['Bender 1.5× Range', '[' + fmt(r.benderMin, 3) + ', ' + fmt(r.benderMax, 3) + '] mm'],
      ['Assembly Std Dev σ_G', fmt(r.sigmaGap, 4) + ' mm'],
      ['C_p / C_pk (centered)', fmt(r.cpGap, 2) + ' / ' + fmt(r.cpkGap, 2)],
      ['Active Scrap Rate', fmtPpm(r.effectivePpmTotal)]
    ].map(row => '<tr><th>' + row[0] + '</th><td>' + row[1] + '</td></tr>').join('');
  }

  /* ---------- Canvas 1A: Assembly Schematic + Vector Loop + Limit Ruler ---------- */
  function drawChainCanvas() {
    const ctx = setupCanvas($('fig-chain'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    const r = state.cachedEval;
    const s = state.spec;

    drawGrid(g, w, h, C);

    const splitY1 = Math.round(h * 0.45);
    const splitY2 = Math.round(h * 0.76);

    // Subtle section dividers
    g.strokeStyle = C.border;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(14, splitY1);
    g.lineTo(w - 14, splitY1);
    g.moveTo(14, splitY2);
    g.lineTo(w - 14, splitY2);
    g.stroke();

    // 1. Mechanical Cross-Section Schematic (top zone)
    drawAssemblySchematic(g, w, splitY1, C, s, r);

    // 2. Signed Vector-Loop Diagram (middle zone)
    drawVectorLoop(g, w, splitY1 + 10, splitY2 - 8, C, r);

    // 3. Tolerance Band Comparison Ruler (bottom zone)
    drawLimitRuler(g, w, splitY2 + 12, h - 10, C, r);
  }

  function drawAssemblySchematic(g, w, topH, C, spec, r) {
    const padX = w < 440 ? 20 : 34;
    const cy = Math.round(topH * 0.62);

    // Section caption
    g.font = '600 10px ' + MONO;
    g.fillStyle = C.dim;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('MECHANICAL CROSS-SECTION · ' + (spec.shortTitle || 'ASSEMBLY').toUpperCase(), 16, 10);

    // Center axis (dash-dot)
    g.save();
    g.strokeStyle = C.dim;
    g.lineWidth = 1;
    g.setLineDash([14, 4, 2, 4]);
    g.beginPath();
    g.moveTo(padX - 10, cy);
    g.lineTo(w - padX + 10, cy);
    g.stroke();
    g.restore();

    const usableW = Math.min(w - 2 * padX, 560);
    const x0 = Math.round((w - usableW) / 2);

    if (spec.key === 'gearbox_circlip') {
      // Housing bore outer wall with step shoulder
      const xBoreStart = x0 + 26;
      const xBoreEnd = x0 + usableW - 34;
      const boreTop = Math.max(46, cy - 52);
      const shaftTop = cy - 15;

      // Upper housing section (hatched)
      g.fillStyle = C.fill;
      g.beginPath();
      g.moveTo(x0, boreTop - 12);
      g.lineTo(xBoreEnd + 20, boreTop - 12);
      g.lineTo(xBoreEnd + 20, boreTop + 8);
      g.lineTo(xBoreStart, boreTop + 8);
      g.lineTo(xBoreStart, shaftTop - 4);
      g.lineTo(x0, shaftTop - 4);
      g.closePath();
      g.fill();
      g.strokeStyle = C.ink;
      g.lineWidth = 1.5;
      g.stroke();
      drawHatchRect(g, x0, boreTop - 12, xBoreEnd + 20 - x0, 20, C.soft, 9);
      drawHatchRect(g, x0, boreTop + 8, xBoreStart - x0, shaftTop - 12 - boreTop, C.soft, 9);

      // Shaft body
      g.fillStyle = C.fill;
      g.fillRect(x0 - 8, shaftTop, usableW + 16, (cy - shaftTop) * 2);
      g.strokeStyle = C.ink;
      g.lineWidth = 1.4;
      g.strokeRect(x0 - 8, shaftTop, usableW + 16, (cy - shaftTop) * 2);

      // Bearing 6004 (A2)
      const brgW = Math.round(usableW * 0.22);
      const brgX = xBoreStart + 2;
      const brgH = shaftTop - (boreTop + 9);
      g.fillStyle = C.panel;
      g.fillRect(brgX, boreTop + 9, brgW, brgH);
      g.strokeStyle = C.info;
      g.lineWidth = 1.4;
      g.strokeRect(brgX, boreTop + 9, brgW, brgH);
      // Outer & inner race bands + ball
      g.strokeRect(brgX, boreTop + 9, brgW, brgH * 0.28);
      g.strokeRect(brgX, shaftTop - brgH * 0.28, brgW, brgH * 0.28);
      g.beginPath();
      g.arc(brgX + brgW / 2, boreTop + 9 + brgH / 2, brgH * 0.24, 0, Math.PI * 2);
      g.stroke();

      // Spacer Sleeve (A3)
      const spX = brgX + brgW + 2;
      const spW = Math.round(usableW * 0.42);
      g.fillStyle = C.fill;
      g.fillRect(spX, shaftTop - 22, spW, 21);
      g.strokeStyle = C.ink;
      g.lineWidth = 1.3;
      g.strokeRect(spX, shaftTop - 22, spW, 21);
      drawHatchRect(g, spX, shaftTop - 22, spW, 21, C.dim, 7);

      // Calibration Shim (A4)
      const shX = spX + spW + 2;
      const shW = 14;
      g.fillStyle = C.fill;
      g.fillRect(shX, shaftTop - 24, shW, 23);
      g.strokeStyle = C.warn;
      g.lineWidth = 1.3;
      g.strokeRect(shX, shaftTop - 24, shW, 23);

      // Highlighted Closing Gap G
      const gapX = shX + shW + 2;
      const gapW = 18;
      g.save();
      g.globalAlpha = 0.24;
      g.fillStyle = r.rssPass ? C.accent : C.fail;
      g.fillRect(gapX, shaftTop - 26, gapW, 26);
      g.restore();

      // DIN 472 Circlip (A5) in groove
      const clipX = gapX + gapW;
      const clipW = 12;
      g.fillStyle = C.panel;
      g.fillRect(clipX, boreTop + 3, clipW, shaftTop - boreTop - 10);
      g.strokeStyle = C.accent;
      g.lineWidth = 1.6;
      g.strokeRect(clipX, boreTop + 3, clipW, shaftTop - boreTop - 10);

      // Compact labels below shaft
      const lblY = cy + 29;
      drawLabelPatch(g, 'A2 BRG', brgX + brgW / 2, lblY, C.info, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'A3 SPACER', spX + spW / 2, lblY, C.soft, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'A4', shX + shW / 2, lblY, C.warn, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'G = ' + fmt(r.muGap, 3), gapX + gapW / 2, boreTop - 18, r.rssPass ? C.accent : C.fail, C.paper, 'center', '700 10.5px ' + MONO);
      drawLabelPatch(g, 'A5 CLIP', clipX + clipW / 2 + 8, lblY, C.accent, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'A1 HOUSING BORE', xBoreStart + (clipX - xBoreStart) / 2, boreTop - 18, C.ink, C.paper, 'center', '600 10px ' + MONO);
    } else if (spec.key === 'roloff_clevis') {
      // Clevis U-fork (A1) + Lever Hub (A2)
      const forkW = Math.round(usableW * 0.64);
      const fx = Math.round((w - forkW) / 2);
      const armW = 34;
      const topY = cy - 46;
      const botY = cy + 42;

      // Left & right fork ears + lower bridge
      g.fillStyle = C.fill;
      g.strokeStyle = C.ink;
      g.lineWidth = 1.5;
      g.fillRect(fx, topY, armW, botY - topY);
      g.strokeRect(fx, topY, armW, botY - topY);
      drawHatchRect(g, fx, topY, armW, botY - topY, C.soft, 8);

      g.fillRect(fx + forkW - armW, topY, armW, botY - topY);
      g.strokeRect(fx + forkW - armW, topY, armW, botY - topY);
      drawHatchRect(g, fx + forkW - armW, topY, armW, botY - topY, C.soft, 8);

      g.fillRect(fx, botY - 14, forkW, 14);
      g.strokeRect(fx, botY - 14, forkW, 14);

      // Lever hub inside slot
      const innerStart = fx + armW;
      const innerSpan = forkW - 2 * armW;
      const gapW = 24;
      const hubW = innerSpan - gapW;
      g.fillStyle = C.panel;
      g.fillRect(innerStart + 1, topY + 10, hubW - 2, botY - topY - 30);
      g.strokeStyle = C.info;
      g.lineWidth = 1.6;
      g.strokeRect(innerStart + 1, topY + 10, hubW - 2, botY - topY - 30);

      // Gap band
      g.save();
      g.globalAlpha = 0.25;
      g.fillStyle = r.wcPass ? C.accent : C.fail;
      g.fillRect(innerStart + hubW, topY + 10, gapW, botY - topY - 30);
      g.restore();

      drawLabelPatch(g, 'A1 FORK SLOT', fx + forkW / 2, topY - 10, C.ink, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'A2 LEVER HUB', innerStart + hubW / 2, cy, C.info, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'G = ' + fmt(r.muGap, 3), innerStart + hubW + gapW / 2, topY + 2, C.accent, C.paper, 'center', '700 10px ' + MONO);
    } else if (spec.mode === 'fastener_mmr') {
      // M6 Bolt in Ø6.60 H13 clearance hole + ISO 2692 MMR feature control frame
      const plateW = Math.round(usableW * 0.72);
      const px = Math.round((w - plateW) / 2);
      const cx = Math.round(w / 2);
      const holeR = 46;
      const boltR = 32;
      const offsetX = 7;

      // Top & bottom plate sections flanking clearance hole
      g.fillStyle = C.fill;
      g.strokeStyle = C.ink;
      g.lineWidth = 1.5;
      g.fillRect(px, cy - 30, cx - holeR - px, 60);
      g.strokeRect(px, cy - 30, cx - holeR - px, 60);
      drawHatchRect(g, px, cy - 30, cx - holeR - px, 60, C.soft, 8);

      g.fillRect(cx + holeR, cy - 30, px + plateW - (cx + holeR), 60);
      g.strokeRect(cx + holeR, cy - 30, px + plateW - (cx + holeR), 60);
      drawHatchRect(g, cx + holeR, cy - 30, px + plateW - (cx + holeR), 60, C.soft, 8);

      // Bolt head & shank shifted by positional offset
      g.fillStyle = C.panel;
      g.strokeStyle = C.info;
      g.lineWidth = 1.6;
      g.fillRect(cx + offsetX - boltR - 14, cy - 52, (boltR + 14) * 2, 20);
      g.strokeRect(cx + offsetX - boltR - 14, cy - 52, (boltR + 14) * 2, 20);
      g.fillRect(cx + offsetX - boltR, cy - 32, boltR * 2, 76);
      g.strokeRect(cx + offsetX - boltR, cy - 32, boltR * 2, 76);

      // Radial clearance highlight
      g.save();
      g.globalAlpha = 0.28;
      g.fillStyle = C.accent;
      g.fillRect(cx + offsetX + boltR, cy - 30, (cx + holeR) - (cx + offsetX + boltR), 60);
      g.restore();

      // Feature Control Frame callout
      const fcfText = spec.useMmr !== false
        ? ('⌖ | Ø' + fmt(spec.posTol || 0.2, 2) + ' Ⓜ | A |')
        : ('⌖ | Ø' + fmt(spec.posTol || 0.2, 2) + ' RFS | A |');
      drawLabelPatch(g, fcfText, cx + holeR + 74, cy - 42, C.accent, C.paper, 'center', '700 10.5px ' + MONO);
      drawLabelPatch(g, 'HOLE Ø6.60 H13', px + 56, cy - 42, C.ink, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'BOLT Ø6.00 h13', cx + offsetX, cy + 4, C.info, C.paper, 'center', '600 10px ' + MONO);
    } else {
      // Custom chain: datum frame enclosing N blocks + gap G
      const frameW = Math.round(usableW * 0.88);
      const fx = Math.round((w - frameW) / 2);
      const topY = cy - 34;
      const boxH = 54;

      g.strokeStyle = C.ink;
      g.lineWidth = 1.5;
      g.strokeRect(fx, topY, frameW, boxH);
      g.fillStyle = C.fill;
      g.fillRect(fx, topY + boxH, frameW, 12);
      g.strokeRect(fx, topY + boxH, frameW, 12);
      drawHatchRect(g, fx, topY + boxH, frameW, 12, C.soft, 8);

      const negLinks = r.links.filter(l => l.sign < 0);
      const count = Math.max(1, negLinks.length);
      const gapW = 28;
      const blocksSpan = frameW - gapW - 8;
      const bw = blocksSpan / count;
      negLinks.forEach((l, i) => {
        const bx = fx + 4 + i * bw;
        g.fillStyle = C.panel;
        g.fillRect(bx + 2, topY + 6, bw - 4, boxH - 10);
        g.strokeStyle = i % 2 === 0 ? C.info : C.soft;
        g.lineWidth = 1.3;
        g.strokeRect(bx + 2, topY + 6, bw - 4, boxH - 10);
        drawLabelPatch(g, l.id, bx + bw / 2, topY + boxH / 2 + 1, C.ink, C.panel, 'center', '600 10px ' + MONO);
      });

      g.save();
      g.globalAlpha = 0.25;
      g.fillStyle = r.rssPass ? C.accent : C.fail;
      g.fillRect(fx + 4 + blocksSpan, topY + 4, gapW, boxH - 8);
      g.restore();

      drawLabelPatch(g, 'BASE FRAME (+)', fx + frameW / 2, topY - 10, C.ink, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'G', fx + 4 + blocksSpan + gapW / 2, topY + boxH / 2, r.rssPass ? C.accent : C.fail, C.paper, 'center', '700 11px ' + MONO);
    }
  }

  function drawVectorLoop(g, w, yTop, yBot, C, r) {
    const padL = 42;
    const padR = 42;
    const spanW = w - padL - padR;

    g.font = '600 10px ' + MONO;
    g.fillStyle = C.dim;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('SIGNED VECTOR LOOP (+ GREEN · − BLUE · CLOSING GAP G)', 16, yTop);

    let cum = 0;
    let minV = 0;
    let maxV = 0;
    const segs = [];
    r.links.forEach(l => {
      const next = cum + l.sign * l.mid;
      segs.push({ link: l, a: cum, b: next });
      cum = next;
      if (cum < minV) minV = cum;
      if (cum > maxV) maxV = cum;
    });
    const range = Math.max(1e-3, maxV - minV);
    const mapX = v => padL + ((v - minV) / range) * spanW;

    // Datum zero reference line
    const x0 = mapX(0);
    g.save();
    g.strokeStyle = C.dim;
    g.lineWidth = 1;
    g.setLineDash([6, 4]);
    g.beginPath();
    g.moveTo(x0, yTop + 16);
    g.lineTo(x0, yBot);
    g.stroke();
    g.restore();

    const availH = Math.max(40, yBot - (yTop + 34));
    const stepY = Math.min(20, availH / Math.max(2, segs.length + 1));

    segs.forEach((seg, idx) => {
      const y = yTop + 30 + idx * stepY;
      const xa = mapX(seg.a);
      const xb = mapX(seg.b);
      const col = seg.link.sign > 0 ? C.accent : C.info;
      drawArrow(g, xa, y, xb, y, col, 1.8, seg.link.sign < 0 ? [5, 3] : null);
      const midX = (xa + xb) / 2;
      const txt = seg.link.id + ' ' + (seg.link.sign > 0 ? '+' : '\u2212') + fmt(seg.link.nominal, 2);
      if (Math.abs(xb - xa) > 54) {
        drawLabelPatch(g, txt, midX, y - 9, col, C.paper, 'center', '600 9.5px ' + MONO);
      }
    });

    // Closing Gap indicator at bottom of loop
    const yGap = yBot - 6;
    const xEnd = mapX(r.muGap);
    const gapColor = r.rssPass ? C.ok : C.fail;
    drawArrow(g, x0, yGap, xEnd, yGap, gapColor, 2.4, null);
    const gTxt = 'GAP μ = ' + fmt(r.muGap, 3) + ' mm';
    drawLabelPatch(g, gTxt, Math.max(padL + 60, Math.min(w - padR - 60, xEnd + 58)), yGap, gapColor, C.paper, 'center', '700 10.5px ' + MONO);
  }

  function drawLimitRuler(g, w, yTop, yBot, C, r) {
    const padL = 44;
    const padR = 44;
    const barW = w - padL - padR;

    const loVal = Math.min(r.lsl, r.wcMin, r.benderMin);
    const hiVal = Math.max(r.usl, r.wcMax, r.benderMax);
    const margin = Math.max(0.02, (hiVal - loVal) * 0.12);
    const minX = loVal - margin;
    const maxX = hiVal + margin;
    const mapX = v => padL + ((v - minX) / (maxX - minX)) * barW;

    const bandY = yTop + 18;
    const bandH = Math.max(20, yBot - bandY - 22);

    g.font = '600 10px ' + MONO;
    g.fillStyle = C.dim;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('LIMIT BANDS vs. [LSL, USL] SPECIFICATION (mm)', 16, yTop);

    // Axis line
    g.strokeStyle = C.border;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(padL, bandY + bandH / 2);
    g.lineTo(w - padR, bandY + bandH / 2);
    g.stroke();

    // Worst-Case outer band (warn)
    const wcX0 = mapX(r.wcMin);
    const wcX1 = mapX(r.wcMax);
    g.save();
    g.globalAlpha = 0.22;
    g.fillStyle = C.warn;
    g.fillRect(wcX0, bandY, Math.max(2, wcX1 - wcX0), bandH);
    g.restore();
    g.strokeStyle = C.warn;
    g.lineWidth = 1.4;
    g.strokeRect(wcX0, bandY, Math.max(2, wcX1 - wcX0), bandH);

    // Bender 1.5x band (info)
    if (state.showBender) {
      const bX0 = mapX(r.benderMin);
      const bX1 = mapX(r.benderMax);
      g.save();
      g.globalAlpha = 0.25;
      g.fillStyle = C.info;
      g.fillRect(bX0, bandY + 4, Math.max(2, bX1 - bX0), bandH - 8);
      g.restore();
      g.strokeStyle = C.info;
      g.lineWidth = 1.2;
      g.strokeRect(bX0, bandY + 4, Math.max(2, bX1 - bX0), bandH - 8);
    }

    // RSS +/-3s band (accent / ok)
    const rssX0 = mapX(r.rssMin);
    const rssX1 = mapX(r.rssMax);
    g.save();
    g.globalAlpha = 0.45;
    g.fillStyle = r.rssPass ? C.accent : C.fail;
    g.fillRect(rssX0, bandY + 7, Math.max(2, rssX1 - rssX0), Math.max(6, bandH - 14));
    g.restore();
    g.strokeStyle = r.rssPass ? C.accent : C.fail;
    g.lineWidth = 1.8;
    g.strokeRect(rssX0, bandY + 7, Math.max(2, rssX1 - rssX0), Math.max(6, bandH - 14));

    // Mean line
    const xMu = mapX(r.muGap);
    g.strokeStyle = C.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(xMu, bandY - 3);
    g.lineTo(xMu, bandY + bandH + 3);
    g.stroke();

    // LSL / USL gates (fail red dashed)
    const xLsl = mapX(r.lsl);
    const xUsl = mapX(r.usl);
    g.save();
    g.strokeStyle = C.fail;
    g.lineWidth = 1.8;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(xLsl, bandY - 5);
    g.lineTo(xLsl, bandY + bandH + 6);
    g.moveTo(xUsl, bandY - 5);
    g.lineTo(xUsl, bandY + bandH + 6);
    g.stroke();
    g.restore();

    drawLabelPatch(g, 'LSL ' + fmt(r.lsl, 3), xLsl, bandY + bandH + 14, C.fail, C.paper, 'center', '600 10px ' + MONO);
    drawLabelPatch(g, 'USL ' + fmt(r.usl, 3), xUsl, bandY + bandH + 14, C.fail, C.paper, 'center', '600 10px ' + MONO);
    drawLabelPatch(g, 'μ ' + fmt(r.muGap, 3), xMu, bandY - 10, C.ink, C.paper, 'center', '600 10px ' + MONO);
  }

  /* ---------- Canvas 1B: Pareto Variance Contribution ---------- */
  function drawParetoCanvas() {
    const ctx = setupCanvas($('fig-pareto'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    const r = state.cachedEval;
    drawGrid(g, w, h, C);

    const items = r.pareto;
    if (!items.length) return;

    const padL = Math.min(185, Math.round(w * 0.34));
    const padR = 112;
    const padT = 22;
    const padB = 26;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(40, h - padT - padB);
    const rowH = plotH / items.length;
    const barH = Math.min(22, Math.max(10, rowH * 0.56));
    const maxPct = Math.max(40, Math.ceil((items[0].contribPct || 10) / 10) * 10);

    // Axis ticks
    g.font = '500 10px ' + MONO;
    g.fillStyle = C.dim;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    [0, 25, 50, 75, 100].forEach(pct => {
      if (pct > maxPct && pct !== 100) return;
      const frac = Math.min(1, pct / maxPct);
      const x = padL + frac * plotW;
      g.strokeStyle = C.border;
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x, padT - 4);
      g.lineTo(x, h - padB);
      g.stroke();
      g.fillText(pct + '%', x, h - padB + 6);
    });

    items.forEach((item, idx) => {
      const cy = padT + idx * rowH + rowH / 2;
      const bw = (item.contribPct / maxPct) * plotW;
      const col = idx === 0 ? C.accent : (idx === 1 ? C.info : C.soft);

      // Left label
      g.font = '600 11px ' + SUB;
      g.fillStyle = idx === 0 ? C.ink : C.soft;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      const label = item.id + ' · ' + item.name;
      g.fillText(label.length > 22 ? label.slice(0, 21) + '…' : label, padL - 10, cy);

      // Bar
      g.save();
      g.globalAlpha = idx === 0 ? 0.85 : 0.55;
      g.fillStyle = col;
      g.fillRect(padL, cy - barH / 2, Math.max(2, bw), barH);
      g.restore();
      g.strokeStyle = col;
      g.lineWidth = 1.2;
      g.strokeRect(padL, cy - barH / 2, Math.max(2, bw), barH);

      // Right value
      g.font = '600 10.5px ' + MONO;
      g.fillStyle = idx === 0 ? C.accent : C.ink;
      g.textAlign = 'left';
      g.fillText(fmt(item.contribPct, 1) + '%  σ=' + fmt(item.sigma, 3), padL + Math.max(4, bw) + 8, cy);
    });
  }

  /* ---------- View 2: Monte Carlo UI & Histogram ---------- */
  function updateMcUI() {
    const s = state.spec;
    const an = state.cachedEval;
    const mc = state.cachedMc;
    const isMmr = mc.mode === 'fastener_mmr';

    $('mc-seed-out').textContent = String(state.mcSeed);
    $('o-mc-cp').textContent = fmt(s.cp, 2);
    $('o-postol').textContent = 'Ø' + fmt(s.posTol || 0.20, 2) + ' mm';

    $('mc-mmr-header-toggle').classList.toggle('hidden', !isMmr);
    $('mc-mmr-controls').classList.toggle('hidden', !isMmr);
    $('mmr-compare-card').classList.toggle('hidden', !isMmr);

    $('fig-mc-label').textContent = isMmr
      ? ('FIG. 2 · 10,000-TRIAL FASTENER POSITIONAL MARGIN (' + (mc.useMmr ? 'ISO 2692 Ⓜ BONUS' : 'RFS NO BONUS') + ')')
      : 'FIG. 2 · 10,000-TRIAL MONTE CARLO HISTOGRAM & GAUSSIAN PDF';

    const yieldCls = mc.yieldPct >= 99.5 ? 'pass' : (mc.yieldPct >= 95 ? 'warn' : 'fail');
    const yieldWord = mc.yieldPct >= 99.5 ? 'PASS' : (mc.yieldPct >= 95 ? 'WARN' : 'FAIL');
    setVerdict(
      'mc-v-yield',
      yieldCls,
      yieldWord + ' · ' + fmt(mc.yieldPct, 2) + '%',
      (mc.nTrials - mc.failTotal).toLocaleString('en-US') + ' / ' + mc.nTrials.toLocaleString('en-US') + ' assemblies passed'
    );

    const scrapCls = mc.ppmTotal <= 500 ? 'pass' : (mc.ppmTotal <= 25000 ? 'warn' : 'fail');
    const scrapWord = mc.ppmTotal <= 500 ? 'PASS' : (mc.ppmTotal <= 25000 ? 'WARN' : 'FAIL');
    setVerdict(
      'mc-v-scrap',
      scrapCls,
      scrapWord + ' · ' + fmtPpm(mc.ppmTotal),
      mc.failTotal.toLocaleString('en-US') + ' rejected (Low: ' + mc.failLow + ', High: ' + mc.failHigh + ')'
    );

    if (isMmr) {
      $('mc-v-stat-kicker').textContent = 'ISO 2692 Ⓜ RESCUED';
      setVerdict(
        'mc-v-stat',
        'pass',
        '+' + mc.rescuedParts.toLocaleString('en-US') + ' PARTS',
        'RFS ' + fmt(mc.rfsPassRatePct, 1) + '% → Ⓜ ' + fmt(mc.mmrPassRatePct, 1) + '% (avg bonus +' + fmt(mc.meanBonusMm, 3) + ' mm)'
      );
      $('mmr-compare-body').innerHTML =
        '<div class="mmr-bar-row">' +
          '<div class="mmr-bar-head"><span>RFS Gauge (Fixed ⌖ Ø' + fmt(mc.posTol, 2) + ')</span><strong>' + fmt(mc.rfsPassRatePct, 2) + '% PASS (' + (mc.nTrials - mc.rfsPassCount).toLocaleString('en-US') + ' scrapped)</strong></div>' +
          '<div class="mmr-track"><div class="mmr-fill rfs" style="width:' + Math.min(100, mc.rfsPassRatePct).toFixed(2) + '%"></div></div>' +
        '</div>' +
        '<div class="mmr-bar-row">' +
          '<div class="mmr-bar-head"><span>ISO 2692 Ⓜ (Dynamic Bonus + Clearance Check)</span><strong>' + fmt(mc.mmrPassRatePct, 2) + '% PASS (' + (mc.nTrials - mc.mmrPassCount).toLocaleString('en-US') + ' scrapped)</strong></div>' +
          '<div class="mmr-track"><div class="mmr-fill" style="width:' + Math.min(100, mc.mmrPassRatePct).toFixed(2) + '%"></div></div>' +
        '</div>' +
        '<div class="mmr-summary-grid">' +
          '<div class="mmr-stat-box ok"><span>PARTS RESCUED BY Ⓜ</span><strong>+' + mc.rescuedParts.toLocaleString('en-US') + ' / 10,000</strong></div>' +
          '<div class="mmr-stat-box"><span>AVG BONUS TOLERANCE</span><strong>+' + fmt(mc.meanBonusMm, 3) + ' mm</strong></div>' +
          '<div class="mmr-stat-box ok"><span>PHYSICAL CLEARANCE ≥ 0</span><strong>' + fmt(mc.physicalClearPct, 2) + '% (min ' + fmt(mc.clearanceMin, 3) + ' mm)</strong></div>' +
        '</div>';
    } else {
      $('mc-v-stat-kicker').textContent = 'EMPIRICAL μ / σ';
      setVerdict(
        'mc-v-stat',
        'info',
        fmt(mc.mean, 3) + ' ± ' + fmt(3 * mc.std, 3),
        'Empirical σ = ' + fmt(mc.std, 4) + ' mm (Analytical ' + fmt(an.sigmaGap, 4) + ' mm)'
      );
    }

    const rows = isMmr ? [
      ['Active Mode', mc.useMmr ? 'ISO 2692 Ⓜ Bonus' : 'RFS (No Bonus)'],
      ['RFS Pass Rate', fmt(mc.rfsPassRatePct, 2) + '%'],
      ['ISO 2692 Ⓜ Pass Rate', fmt(mc.mmrPassRatePct, 2) + '%'],
      ['Parts Rescued / 10,000', '+' + mc.rescuedParts.toLocaleString('en-US')],
      ['Mean Bonus (d_hole − 6.60)', '+' + fmt(mc.meanBonusMm, 3) + ' mm'],
      ['Mean Physical Clearance', fmt(mc.clearanceMean, 3) + ' mm'],
      ['Min Physical Clearance', fmt(mc.clearanceMin, 3) + ' mm'],
      ['Active Scrap Rate', fmtPpm(mc.ppmTotal)]
    ] : [
      ['Mean μ (MC / RSS)', fmt(mc.mean, 4) + ' / ' + fmt(s.meanDriftSigma > 0 ? an.muShifted : an.muGap, 4) + ' mm'],
      ['Std Dev σ (MC / RSS)', fmt(mc.std, 4) + ' / ' + fmt(an.sigmaGap, 4) + ' mm'],
      ['0.135% / RSS Min', fmt(mc.p0135, 3) + ' / ' + fmt(an.rssMin, 3) + ' mm'],
      ['99.865% / RSS Max', fmt(mc.p99865, 3) + ' / ' + fmt(an.rssMax, 3) + ' mm'],
      ['Observed [Min, Max]', '[' + fmt(mc.min, 3) + ', ' + fmt(mc.max, 3) + '] mm'],
      ['Scrap Low (MC / RSS)', fmtPpm(mc.ppmLow) + ' / ' + fmtPpm(s.meanDriftSigma > 0 ? an.ppmLowShifted : an.ppmLow)],
      ['Scrap High (MC / RSS)', fmtPpm(mc.ppmHigh) + ' / ' + fmtPpm(s.meanDriftSigma > 0 ? an.ppmHighShifted : an.ppmHigh)],
      ['Total Yield (MC / RSS)', fmt(mc.yieldPct, 3) + '% / ' + fmt(an.effectiveYieldPct, 3) + '%']
    ];
    $('mc-compare-tbl').innerHTML = rows.map(row => '<tr><th>' + row[0] + '</th><td>' + row[1] + '</td></tr>').join('');

    const notes = [];
    if (isMmr) {
      notes.push('<div class="issue-item ok"><strong>ISO 2692 Ⓜ Verification:</strong> Virtual condition of Ø6.60 H13 ⌖ Ø' + fmt(mc.posTol, 2) + ' Ⓜ is Ø' + fmt(mc.holeMmc - mc.posTol, 2) + ' mm, which clears the Ø6.00 h13 bolt on ' + fmt(mc.physicalClearPct, 2) + '% of builds.</div>');
      notes.push('<div class="issue-item note"><strong>Why RFS over-rejects:</strong> RFS ignores extra clearance whenever the drilled hole runs above its 6.600 mm minimum material boundary.</div>');
    } else {
      if (s.dist !== 'normal') {
        notes.push('<div class="issue-item warn"><strong>Non-Normal Input (' + s.dist + '):</strong> Individual links have flat/triangular tails, while the sum still approaches Gaussian shape via the Central Limit Theorem.</div>');
      } else {
        notes.push('<div class="issue-item ok"><strong>CLT Convergence:</strong> 10,000 Mulberry32 trials closely track the overlaid analytical Gaussian PDF and Abramowitz–Stegun erfc tail rate.</div>');
      }
      if (!an.wcPass && an.rssPass) {
        notes.push('<div class="issue-item note"><strong>WC vs. RSS Spread:</strong> Worst-Case assumes every part simultaneously hits its extreme tolerance limit — an event with near-zero joint probability in a ' + an.links.length + '-link chain.</div>');
      }
    }
    $('mc-notes').innerHTML = notes.join('');
  }

  function drawMcCanvas() {
    const ctx = setupCanvas($('fig-mc'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    const an = state.cachedEval;
    const mc = state.cachedMc;
    const isMmr = mc.mode === 'fastener_mmr';

    drawGrid(g, w, h, C);
    if (!mc.bins || !mc.bins.length) return;

    const padL = 48;
    const padR = 26;
    const padT = 34;
    const padB = 46;
    const plotW = Math.max(80, w - padL - padR);
    const plotH = Math.max(80, h - padT - padB);

    const binMin = mc.bins[0].x0;
    const binMax = mc.bins[mc.bins.length - 1].x1;
    let xMin = isMmr ? Math.min(binMin, -0.05) : Math.min(binMin, an.lsl, an.wcMin);
    let xMax = isMmr ? Math.max(binMax, 0.05) : Math.max(binMax, an.usl, an.wcMax);
    const padX = Math.max(0.01, (xMax - xMin) * 0.06);
    xMin -= padX;
    xMax += padX;

    let maxDensity = 0;
    mc.bins.forEach(b => { if (b.density > maxDensity) maxDensity = b.density; });
    if (!isMmr && an.sigmaGap > 0) {
      const peakPdf = M.normalPdf(an.muGap, an.muGap, an.sigmaGap);
      if (peakPdf > maxDensity) maxDensity = peakPdf;
    }
    maxDensity = Math.max(1e-3, maxDensity * 1.15);

    const mapX = v => padL + ((v - xMin) / (xMax - xMin)) * plotW;
    const mapY = d => padT + plotH - (d / maxDensity) * plotH;

    // Plot axes
    g.strokeStyle = C.border;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(padL, padT);
    g.lineTo(padL, padT + plotH);
    g.lineTo(padL + plotW, padT + plotH);
    g.stroke();

    // 40-bin histogram
    mc.bins.forEach(b => {
      const bx0 = mapX(b.x0);
      const bx1 = mapX(b.x1);
      const by = mapY(b.density);
      const bh = (padT + plotH) - by;
      const col = b.outOfSpec ? C.fail : C.accent;
      g.save();
      g.globalAlpha = b.outOfSpec ? 0.52 : 0.38;
      g.fillStyle = col;
      g.fillRect(bx0, by, Math.max(1, bx1 - bx0 - 1), bh);
      g.restore();
      g.strokeStyle = col;
      g.lineWidth = 0.9;
      g.strokeRect(bx0, by, Math.max(1, bx1 - bx0 - 1), bh);
    });

    if (!isMmr) {
      // Overlaid Analytical Gaussian PDF
      if (an.sigmaGap > 0) {
        const muPlot = state.spec.meanDriftSigma > 0 ? an.muShifted : an.muGap;
        g.save();
        g.strokeStyle = C.ink;
        g.lineWidth = 2.1;
        g.beginPath();
        const steps = 160;
        for (let i = 0; i <= steps; i++) {
          const xv = xMin + (i / steps) * (xMax - xMin);
          const yv = mapY(M.normalPdf(xv, muPlot, an.sigmaGap));
          if (i === 0) g.moveTo(mapX(xv), yv);
          else g.lineTo(mapX(xv), yv);
        }
        g.stroke();
        g.restore();
      }

      // WC outer brackets (warn)
      const drawGate = (val, color, label, yLbl, dash) => {
        const gx = mapX(val);
        if (gx < padL || gx > padL + plotW) return;
        g.save();
        g.strokeStyle = color;
        g.lineWidth = 1.6;
        if (dash) g.setLineDash(dash);
        g.beginPath();
        g.moveTo(gx, padT);
        g.lineTo(gx, padT + plotH);
        g.stroke();
        g.restore();
        drawLabelPatch(g, label, gx, yLbl, color, C.paper, 'center', '600 10px ' + MONO);
      };

      drawGate(an.wcMin, C.warn, 'WC', padT + 12, [2, 3]);
      drawGate(an.wcMax, C.warn, 'WC', padT + 12, [2, 3]);
      drawGate(an.benderMin, C.info, 'B1.5', padT + 28, [6, 3]);
      drawGate(an.benderMax, C.info, 'B1.5', padT + 28, [6, 3]);
      drawGate(an.lsl, C.fail, 'LSL ' + fmt(an.lsl, 3), padT - 12, [5, 3]);
      drawGate(an.usl, C.fail, 'USL ' + fmt(an.usl, 3), padT - 12, [5, 3]);
    } else {
      // Fastener MMR gate at Margin = 0.000 mm
      const gx = mapX(0);
      g.save();
      g.strokeStyle = C.fail;
      g.lineWidth = 2;
      g.setLineDash([5, 3]);
      g.beginPath();
      g.moveTo(gx, padT);
      g.lineTo(gx, padT + plotH);
      g.stroke();
      g.restore();
      drawLabelPatch(g, 'PASS GATE 0.000 mm', gx, padT - 12, C.fail, C.paper, 'center', '700 10.5px ' + MONO);
      drawLabelPatch(g, '← FAIL (SCRAP)', Math.max(padL + 60, gx - 65), padT + 18, C.fail, C.paper, 'center', '600 10px ' + MONO);
      drawLabelPatch(g, 'PASS →', Math.min(padL + plotW - 44, gx + 48), padT + 18, C.accent, C.paper, 'center', '600 10px ' + MONO);
    }

    // X-axis ticks & caption
    g.font = '500 10px ' + MONO;
    g.fillStyle = C.dim;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const nTicks = 6;
    for (let i = 0; i <= nTicks; i++) {
      const xv = xMin + (i / nTicks) * (xMax - xMin);
      const px = mapX(xv);
      g.fillText(fmt(xv, 3), px, padT + plotH + 7);
    }
    g.fillStyle = C.soft;
    g.fillText(
      isMmr ? 'Positional Margin = t_allow − 2·r_pos (mm)' : 'Closing Gap G (mm)',
      padL + plotW / 2,
      h - 16
    );
  }

  /* ---------- View 3: Cost & Allocation ---------- */
  function updateAllocationUI() {
    const s = state.spec;
    const cmp = M.compareAllocations(s.links, state.allocTargetTol, state.allocMethod, s.cp);

    $('o-alloc-target').textContent = fmt(state.allocTargetTol, 3) + ' mm';
    $('o-alloc-cp').textContent = fmt(s.cp, 2);

    const saved = cmp.min_cost.costSavingsPct;
    setVerdict(
      'al-v-save',
      saved > 0.1 ? 'pass' : 'info',
      (saved > 0.1 ? 'PASS · \u2212' : 'INFO · ') + fmt(Math.abs(saved), 1) + '%',
      'Min-Cost ' + fmt(cmp.min_cost.totalCost, 1) + ' vs. Equal ' + fmt(cmp.equal.totalCost, 1) + ' units'
    );

    setVerdict(
      'al-v-target',
      'info',
      fmt(cmp.min_cost.achievedGapTol, 3) + ' mm',
      'Exact constraint match (Target ' + fmt(state.allocTargetTol, 3) + ' mm)'
    );

    setVerdict(
      'al-v-method',
      'info',
      state.allocMethod === 'rss' ? 't_i ∝ b_i^(1/4)' : 't_i ∝ b_i^(1/3)',
      state.allocMethod === 'rss' ? 'RSS quadratic variance constraint' : 'Worst-Case linear sum constraint'
    );

    let html = '<tr><th>Link</th><td>b_i</td><td>Equal</td><td>ISO ∛N</td><td>Min-Cost</td></tr>';
    cmp.min_cost.items.forEach((it, idx) => {
      const eqT = cmp.equal.items[idx].allocatedTol;
      const isoT = cmp.iso_cube_root.items[idx].allocatedTol;
      html += '<tr><th>' + it.id + ' · ' + it.name.slice(0, 14) + '</th>' +
        '<td>' + fmt(it.costWeight, 1) + '×</td>' +
        '<td>' + fmt(eqT, 3) + '</td>' +
        '<td>' + fmt(isoT, 3) + '</td>' +
        '<td class="tag-ok">' + fmt(it.allocatedTol, 3) + '</td></tr>';
    });
    html += '<tr><th>Total Rel. Cost</th><td>—</td><td>' + fmt(cmp.equal.totalCost, 1) + '</td><td>' + fmt(cmp.iso_cube_root.totalCost, 1) + '</td><td class="tag-ok">' + fmt(cmp.min_cost.totalCost, 1) + '</td></tr>';
    $('alloc-table').innerHTML = html;
  }

  function drawAllocationCanvases() {
    const s = state.spec;
    const cmp = M.compareAllocations(s.links, state.allocTargetTol, state.allocMethod, s.cp);
    drawAllocTolCanvas(cmp);
    drawAllocCostCanvas(cmp);
  }

  function drawAllocTolCanvas(cmp) {
    const ctx = setupCanvas($('fig-alloc-tol'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    drawGrid(g, w, h, C);

    const n = cmp.min_cost.items.length;
    if (!n) return;

    const padL = Math.min(168, Math.round(w * 0.30));
    const padR = 64;
    const padT = 30;
    const padB = 26;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(60, h - padT - padB);

    let maxTol = 0;
    [cmp.equal, cmp.iso_cube_root, cmp.min_cost].forEach(set => {
      set.items.forEach(it => { if (it.allocatedTol > maxTol) maxTol = it.allocatedTol; });
    });
    maxTol = Math.max(0.02, maxTol * 1.15);

    // Legend top right
    const legItems = [
      { label: 'Equal', col: C.soft },
      { label: 'ISO ∛N', col: C.info },
      { label: 'Min-Cost', col: C.accent }
    ];
    let lx = padL;
    legItems.forEach(li => {
      g.fillStyle = li.col;
      g.fillRect(lx, 10, 10, 10);
      g.font = '600 10px ' + MONO;
      g.fillStyle = C.ink;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(li.label, lx + 14, 15);
      lx += 82;
    });

    const groupH = plotH / n;
    const barH = Math.min(11, Math.max(5, (groupH - 10) / 3));

    cmp.min_cost.items.forEach((it, idx) => {
      const gy = padT + idx * groupH;
      const midY = gy + groupH / 2;

      g.font = '600 11px ' + SUB;
      g.fillStyle = C.ink;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      const lbl = it.id + ' (b=' + fmt(it.costWeight, 1) + ')';
      g.fillText(lbl, padL - 10, midY);

      const vals = [
        { v: cmp.equal.items[idx].allocatedTol, col: C.soft },
        { v: cmp.iso_cube_root.items[idx].allocatedTol, col: C.info },
        { v: it.allocatedTol, col: C.accent }
      ];
      vals.forEach((b, bi) => {
        const y = midY - (1.5 * barH) + bi * (barH + 1);
        const bw = (b.v / maxTol) * plotW;
        g.save();
        g.globalAlpha = bi === 2 ? 0.85 : 0.55;
        g.fillStyle = b.col;
        g.fillRect(padL, y, Math.max(2, bw), barH);
        g.restore();
        if (bi === 2) {
          g.font = '600 10px ' + MONO;
          g.fillStyle = C.accent;
          g.textAlign = 'left';
          g.fillText(fmt(b.v, 3) + ' mm', padL + bw + 6, y + barH / 2);
        }
      });
    });
  }

  function drawAllocCostCanvas(cmp) {
    const ctx = setupCanvas($('fig-alloc-cost'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    drawGrid(g, w, h, C);

    const strategies = [
      { label: 'Equal Tolerance', cost: cmp.equal.totalCost, col: C.soft, delta: 'baseline' },
      { label: 'ISO ∛N Rule', cost: cmp.iso_cube_root.totalCost, col: C.info, delta: fmtSigned(-cmp.iso_cube_root.costSavingsPct, 1) + '%' },
      { label: 'Lagrange Min-Cost', cost: cmp.min_cost.totalCost, col: C.accent, delta: fmtSigned(-cmp.min_cost.costSavingsPct, 1) + '% SAVED' }
    ];

    const padL = Math.min(168, Math.round(w * 0.32));
    const padR = 130;
    const padT = 22;
    const padB = 22;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(60, h - padT - padB);
    const maxCost = Math.max(10, Math.max(cmp.equal.totalCost, cmp.iso_cube_root.totalCost, cmp.min_cost.totalCost) * 1.12);
    const rowH = plotH / strategies.length;
    const barH = Math.min(28, rowH * 0.58);

    strategies.forEach((st, idx) => {
      const cy = padT + idx * rowH + rowH / 2;
      const bw = (st.cost / maxCost) * plotW;

      g.font = '600 11px ' + SUB;
      g.fillStyle = idx === 2 ? C.ink : C.soft;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(st.label, padL - 10, cy);

      g.save();
      g.globalAlpha = idx === 2 ? 0.85 : 0.5;
      g.fillStyle = st.col;
      g.fillRect(padL, cy - barH / 2, Math.max(4, bw), barH);
      g.restore();
      g.strokeStyle = st.col;
      g.lineWidth = 1.4;
      g.strokeRect(padL, cy - barH / 2, Math.max(4, bw), barH);

      g.font = '600 10.5px ' + MONO;
      g.fillStyle = idx === 2 ? C.accent : C.ink;
      g.textAlign = 'left';
      g.fillText(fmt(st.cost, 1) + ' (' + st.delta + ')', padL + bw + 8, cy);
    });
  }

  /* ---------- View 4: ISO 286-2 Fit Calculator ---------- */
  function getIsoFit() {
    const d = Math.max(3.1, Math.min(180, Number(state.iso.nominal) || 40));
    const hCode = state.iso.holeZone + state.iso.holeGrade;
    const sCode = state.iso.shaftZone + state.iso.shaftGrade;
    return M.iso286Fit(d, hCode, sCode);
  }

  function updateIsoUI() {
    const fit = getIsoFit();
    $('o-iso-d').textContent = 'Ø ' + fmt(fit.nominalMm, fit.nominalMm % 1 === 0 ? 0 : 1) + ' mm';
    $('iso-band-note').textContent = 'Nominal band ' + fit.bandLabel + ' mm · Deviations in µm';
    $('fig-iso-label').textContent = 'FIG. 4 · ISO 286-2 TOLERANCE ZONES · Ø' + fit.designation;

    let cls = 'pass';
    let word = 'CLEARANCE';
    if (fit.fitType === 'Transition') {
      cls = 'warn';
      word = 'TRANSITION';
    } else if (fit.fitType === 'Interference') {
      cls = 'fail';
      word = 'INTERFERENCE';
    }
    setVerdict(
      'iso-v-class',
      cls,
      word,
      'Ø' + fit.designation + ' · Band ' + fit.bandLabel + ' mm'
    );

    if (fit.fitType === 'Interference') {
      $('iso-k-smax').textContent = 'MIN INTERFERENCE U_min';
      $('iso-k-smin').textContent = 'MAX INTERFERENCE U_max';
      setVerdict('iso-v-smax', 'info', fmt(fit.minInterferenceUm, 1) + ' µm', fmt(fit.minInterferenceUm / 1000, 3) + ' mm (|S_max|)');
      setVerdict('iso-v-smin', 'info', fmt(fit.maxInterferenceUm, 1) + ' µm', 'Fit Tol P_T = ' + fmt(fit.fitToleranceUm, 1) + ' µm');
    } else if (fit.fitType === 'Transition') {
      $('iso-k-smax').textContent = 'MAX CLEARANCE S_max';
      $('iso-k-smin').textContent = 'MAX INTERFERENCE U_max';
      setVerdict('iso-v-smax', 'info', fmtUm(fit.maxClearanceUm) + ' µm', fmtSigned(fit.maxClearanceMm, 3) + ' mm');
      setVerdict('iso-v-smin', 'warn', fmt(fit.maxInterferenceUm, 1) + ' µm', 'Fit Tol P_T = ' + fmt(fit.fitToleranceUm, 1) + ' µm');
    } else {
      $('iso-k-smax').textContent = 'MAX CLEARANCE S_max';
      $('iso-k-smin').textContent = 'MIN CLEARANCE S_min';
      setVerdict('iso-v-smax', 'info', fmtUm(fit.maxClearanceUm) + ' µm', fmtSigned(fit.maxClearanceMm, 3) + ' mm');
      setVerdict('iso-v-smin', 'pass', fmtUm(fit.minClearanceUm) + ' µm', 'Fit Tol P_T = ' + fmt(fit.fitToleranceUm, 1) + ' µm');
    }

    $('iso-table').innerHTML = [
      ['Nominal Band', fit.bandLabel + ' mm'],
      ['Hole ' + fit.hole.code + ' (ES / EI)', fmtUm(fit.hole.upperUm) + ' / ' + fmtUm(fit.hole.lowerUm) + ' µm'],
      ['Hole Size Limits', fmt(fit.hole.minMm, 3) + ' … ' + fmt(fit.hole.maxMm, 3) + ' mm'],
      ['Hole IT' + fit.hole.grade, fmt(fit.hole.itUm, 1) + ' µm'],
      ['Shaft ' + fit.shaft.code + ' (es / ei)', fmtUm(fit.shaft.upperUm) + ' / ' + fmtUm(fit.shaft.lowerUm) + ' µm'],
      ['Shaft Size Limits', fmt(fit.shaft.minMm, 3) + ' … ' + fmt(fit.shaft.maxMm, 3) + ' mm'],
      ['Shaft IT' + fit.shaft.grade, fmt(fit.shaft.itUm, 1) + ' µm'],
      ['S_max = ES − ei', fmtUm(fit.maxClearanceUm) + ' µm (' + fmtSigned(fit.maxClearanceMm, 3) + ' mm)'],
      ['S_min = EI − es', fmtUm(fit.minClearanceUm) + ' µm (' + fmtSigned(fit.minClearanceMm, 3) + ' mm)'],
      ['Fit Tolerance P_T', fmt(fit.fitToleranceUm, 1) + ' µm (' + fmt(fit.fitToleranceMm, 3) + ' mm)']
    ].map(row => '<tr><th>' + row[0] + '</th><td>' + row[1] + '</td></tr>').join('');
  }

  function drawIsoCanvas() {
    const ctx = setupCanvas($('fig-iso'));
    if (!ctx) return;
    const { g, w, h, C } = ctx;
    const fit = getIsoFit();
    drawGrid(g, w, h, C);

    const padL = 62;
    const padR = 36;
    const padT = 34;
    const padB = 38;
    const plotW = Math.max(100, w - padL - padR);
    const plotH = Math.max(100, h - padT - padB);

    const vals = [0, fit.hole.upperUm, fit.hole.lowerUm, fit.shaft.upperUm, fit.shaft.lowerUm];
    let minUm = Math.min.apply(null, vals);
    let maxUm = Math.max.apply(null, vals);
    const span = Math.max(20, maxUm - minUm);
    minUm -= span * 0.22;
    maxUm += span * 0.22;

    const mapY = um => padT + ((maxUm - um) / (maxUm - minUm)) * plotH;

    // Y-axis grid ticks
    g.font = '500 10px ' + MONO;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    const step = span > 260 ? 100 : (span > 120 ? 50 : (span > 45 ? 20 : 10));
    const startTick = Math.ceil(minUm / step) * step;
    for (let u = startTick; u <= maxUm; u += step) {
      const y = mapY(u);
      g.strokeStyle = u === 0 ? C.ink : C.border;
      g.lineWidth = u === 0 ? 1.5 : 0.7;
      g.beginPath();
      g.moveTo(padL, y);
      g.lineTo(w - padR, y);
      g.stroke();
      g.fillStyle = u === 0 ? C.ink : C.dim;
      g.fillText(fmtUm(u) + ' µm', padL - 8, y);
    }

    // Zero line label
    const yZero = mapY(0);
    drawLabelPatch(g, 'ZERO LINE Ø' + fmt(fit.nominalMm, fit.nominalMm % 1 === 0 ? 0 : 1), w - padR - 66, yZero - 11, C.ink, C.paper, 'center', '600 10px ' + MONO);

    // Hole Zone box
    const boxW = Math.min(115, plotW * 0.24);
    const holeX = padL + plotW * 0.18;
    const shaftX = padL + plotW * 0.56;

    const yHoleTop = mapY(fit.hole.upperUm);
    const yHoleBot = mapY(fit.hole.lowerUm);
    g.save();
    g.globalAlpha = 0.24;
    g.fillStyle = C.info;
    g.fillRect(holeX, yHoleTop, boxW, Math.max(3, yHoleBot - yHoleTop));
    g.restore();
    drawHatchRect(g, holeX, yHoleTop, boxW, Math.max(3, yHoleBot - yHoleTop), C.info, 8);
    g.strokeStyle = C.info;
    g.lineWidth = 1.8;
    g.strokeRect(holeX, yHoleTop, boxW, Math.max(3, yHoleBot - yHoleTop));

    drawLabelPatch(g, 'HOLE ' + fit.hole.code, holeX + boxW / 2, (yHoleTop + yHoleBot) / 2, C.ink, C.paper, 'center', '700 11px ' + MONO);
    drawLabelPatch(g, 'ES ' + fmtUm(fit.hole.upperUm), holeX + boxW / 2, yHoleTop - 12, C.info, C.paper, 'center', '600 10px ' + MONO);
    drawLabelPatch(g, 'EI ' + fmtUm(fit.hole.lowerUm), holeX + boxW / 2, yHoleBot + 12, C.info, C.paper, 'center', '600 10px ' + MONO);

    // Shaft Zone box
    const yShaftTop = mapY(fit.shaft.upperUm);
    const yShaftBot = mapY(fit.shaft.lowerUm);
    g.save();
    g.globalAlpha = 0.26;
    g.fillStyle = C.accent;
    g.fillRect(shaftX, yShaftTop, boxW, Math.max(3, yShaftBot - yShaftTop));
    g.restore();
    drawHatchRect(g, shaftX, yShaftTop, boxW, Math.max(3, yShaftBot - yShaftTop), C.accent, 8);
    g.strokeStyle = C.accent;
    g.lineWidth = 1.8;
    g.strokeRect(shaftX, yShaftTop, boxW, Math.max(3, yShaftBot - yShaftTop));

    drawLabelPatch(g, 'SHAFT ' + fit.shaft.code, shaftX + boxW / 2, (yShaftTop + yShaftBot) / 2, C.ink, C.paper, 'center', '700 11px ' + MONO);
    drawLabelPatch(g, 'es ' + fmtUm(fit.shaft.upperUm), shaftX + boxW / 2, yShaftTop - 12, C.accent, C.paper, 'center', '600 10px ' + MONO);
    drawLabelPatch(g, 'ei ' + fmtUm(fit.shaft.lowerUm), shaftX + boxW / 2, yShaftBot + 12, C.accent, C.paper, 'center', '600 10px ' + MONO);

    // S_max / U_max bridge indicator between Hole & Shaft boxes
    const midBridgeX = (holeX + boxW + shaftX) / 2;
    const bridgeColor = fit.fitType === 'Clearance' ? C.ok : (fit.fitType === 'Transition' ? C.warn : C.fail);
    g.save();
    g.strokeStyle = bridgeColor;
    g.lineWidth = 1.4;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(holeX + boxW, yHoleTop);
    g.lineTo(midBridgeX, yHoleTop);
    g.lineTo(midBridgeX, yShaftBot);
    g.lineTo(shaftX, yShaftBot);
    g.stroke();
    g.restore();
    drawLabelPatch(
      g,
      fit.fitType.toUpperCase() + ' · P_T ' + fmt(fit.fitToleranceUm, 0) + ' µm',
      padL + plotW / 2,
      h - 14,
      bridgeColor,
      C.paper,
      'center',
      '700 10.5px ' + MONO
    );
  }

  /* ---------- Print SVG Download ---------- */
  function exportPrintSvg() {
    const svg = M.buildStackPrintSvg(state.spec, state.cachedEval);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tolerance-stack-' + (state.spec.key || 'custom') + '.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Event Wiring ---------- */
  function wireEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Guided tour
    $('btn-tour').addEventListener('click', () => {
      state.tourStep = 0;
      renderTour();
    });
    $('tour-prev').addEventListener('click', () => {
      if (state.tourStep > 0) {
        state.tourStep--;
        renderTour();
      }
    });
    $('tour-next').addEventListener('click', () => {
      if (state.tourStep < TOUR_STOPS.length - 1) {
        state.tourStep++;
        renderTour();
      } else {
        state.tourStep = -1;
        renderTour();
      }
    });
    $('tour-close').addEventListener('click', () => {
      state.tourStep = -1;
      renderTour();
    });

    // Presets (both Tab 1 and Tab 2)
    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
    });

    // Spec sliders
    $('in-lsl').addEventListener('input', e => {
      const val = Number(e.target.value);
      state.spec.lsl = val;
      if (state.spec.usl < val + 0.01) {
        state.spec.usl = val + 0.01;
        $('in-usl').value = String(state.spec.usl);
      }
      updateAll(true);
    });
    $('in-usl').addEventListener('input', e => {
      const val = Number(e.target.value);
      state.spec.usl = val;
      if (state.spec.lsl > val - 0.01) {
        state.spec.lsl = val - 0.01;
        $('in-lsl').value = String(state.spec.lsl);
      }
      updateAll(true);
    });

    const onCpChange = val => {
      state.spec.cp = Number(val);
      $('in-cp').value = String(state.spec.cp);
      $('in-mc-cp').value = String(state.spec.cp);
      $('in-alloc-cp').value = String(state.spec.cp);
      updateAll(true);
    };
    $('in-cp').addEventListener('input', e => onCpChange(e.target.value));
    $('in-mc-cp').addEventListener('input', e => onCpChange(e.target.value));
    $('in-alloc-cp').addEventListener('input', e => onCpChange(e.target.value));

    document.querySelectorAll('[data-dist]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.spec.dist = btn.dataset.dist;
        document.querySelectorAll('[data-dist]').forEach(b => {
          b.classList.toggle('active', b.dataset.dist === state.spec.dist);
        });
        updateAll(true);
      });
    });

    const onDriftToggle = checked => {
      state.spec.meanDriftSigma = checked ? 1.5 : 0;
      $('in-drift').checked = checked;
      $('in-mc-drift').checked = checked;
      updateAll(true);
    };
    $('in-drift').addEventListener('change', e => onDriftToggle(e.target.checked));
    $('in-mc-drift').addEventListener('change', e => onDriftToggle(e.target.checked));

    $('opt-bender').addEventListener('change', e => {
      state.showBender = e.target.checked;
      drawChainCanvas();
    });

    // Add link & ISO 286 quick apply
    $('btn-add-link').addEventListener('click', () => {
      const n = state.spec.links.length + 1;
      state.spec.links.push({
        id: 'A' + n,
        name: 'Component ' + n,
        sign: -1,
        nominal: 5.000,
        upperDev: 0.025,
        lowerDev: -0.025,
        costWeight: 1.5,
        isoCode: ''
      });
      rebuildLinkTable();
      rebuildAllocWeightSliders();
      updateAll(true);
    });

    $('btn-iso-apply').addEventListener('click', () => {
      const idx = Number($('iso-apply-target').value);
      const raw = $('iso-apply-code').value.trim();
      const parsed = M.parseIsoSpec(raw);
      const msg = $('iso-apply-msg');
      if (!parsed || !state.spec.links[idx]) {
        msg.textContent = 'Could not parse "' + raw + '". Try e.g. 40g8, 42H7, 20f7, 6.6H13 (Ø3.1–180 mm, IT5–IT13).';
        return;
      }
      const link = state.spec.links[idx];
      link.nominal = parsed.nominalMm;
      link.upperDev = parsed.upperMm;
      link.lowerDev = parsed.lowerMm;
      link.isoCode = parsed.nominalMm + parsed.code;
      msg.textContent = 'Applied ' + parsed.nominalMm + ' ' + parsed.code + ' (' + fmtUm(parsed.upperUm) + ' / ' + fmtUm(parsed.lowerUm) + ' µm) to ' + link.id + '.';
      rebuildLinkTable();
      $('iso-apply-target').value = String(idx);
      updateAll(true);
    });

    // Export ISO 128 SVG
    $('btn-export-svg').addEventListener('click', exportPrintSvg);
    $('btn-export-svg-top').addEventListener('click', exportPrintSvg);

    // Monte Carlo seed & MMR controls
    const reroll = () => {
      state.mcSeed = ((state.mcSeed * 1664525 + 1013904223) >>> 0) || 1;
      updateAll(true);
    };
    $('btn-reroll').addEventListener('click', reroll);
    $('btn-reroll-top').addEventListener('click', reroll);
    $('btn-reset-seed').addEventListener('click', () => {
      state.mcSeed = DEFAULT_SEED;
      updateAll(true);
    });

    document.querySelectorAll('[data-mmr]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.spec.useMmr = (btn.dataset.mmr === 'mmr');
        document.querySelectorAll('[data-mmr]').forEach(b => {
          b.classList.toggle('active', (b.dataset.mmr === 'mmr') === state.spec.useMmr);
        });
        updateAll(true);
      });
    });

    $('in-postol').addEventListener('input', e => {
      state.spec.posTol = Number(e.target.value);
      updateAll(true);
    });

    // Allocation controls
    $('in-alloc-target').addEventListener('input', e => {
      state.allocTargetTol = Number(e.target.value);
      updateAllocationUI();
      drawAllocationCanvases();
    });

    document.querySelectorAll('[data-method]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.allocMethod = btn.dataset.method;
        document.querySelectorAll('[data-method]').forEach(b => {
          b.classList.toggle('active', b.dataset.method === state.allocMethod);
        });
        updateAllocationUI();
        drawAllocationCanvases();
      });
    });

    $('btn-apply-alloc').addEventListener('click', () => {
      const alloc = M.allocateTolerances(state.spec.links, state.allocTargetTol, 'min_cost', state.allocMethod, state.spec.cp);
      alloc.items.forEach((it, idx) => {
        const link = state.spec.links[idx];
        const midShift = (link.upperDev + link.lowerDev) / 2;
        const half = it.allocatedTol / 2;
        link.upperDev = Number((midShift + half).toFixed(4));
        link.lowerDev = Number((midShift - half).toFixed(4));
      });
      $('alloc-apply-msg').textContent = 'Applied Lagrange Min-Cost widths (' + state.allocMethod.toUpperCase() + ', T_target = ' + fmt(state.allocTargetTol, 3) + ' mm) to active chain.';
      rebuildLinkTable();
      updateAll(true);
    });

    // ISO 286 Fit Calculator controls
    const syncIsoInputs = () => {
      $('in-iso-d').value = String(Math.round(state.iso.nominal));
      $('in-iso-d-num').value = String(state.iso.nominal);
      $('in-hole-zone').value = state.iso.holeZone;
      $('in-hole-grade').value = String(state.iso.holeGrade);
      $('in-shaft-zone').value = state.iso.shaftZone;
      $('in-shaft-grade').value = String(state.iso.shaftGrade);
    };

    $('in-iso-d').addEventListener('input', e => {
      state.iso.nominal = Number(e.target.value);
      $('in-iso-d-num').value = String(state.iso.nominal);
      updateIsoUI();
      drawIsoCanvas();
    });
    $('in-iso-d-num').addEventListener('input', e => {
      const v = Number(e.target.value);
      if (Number.isFinite(v) && v > 3 && v <= 180) {
        state.iso.nominal = v;
        $('in-iso-d').value = String(Math.round(v));
        updateIsoUI();
        drawIsoCanvas();
      }
    });
    $('in-hole-zone').addEventListener('change', e => { state.iso.holeZone = e.target.value; updateIsoUI(); drawIsoCanvas(); });
    $('in-hole-grade').addEventListener('change', e => { state.iso.holeGrade = Number(e.target.value); updateIsoUI(); drawIsoCanvas(); });
    $('in-shaft-zone').addEventListener('change', e => { state.iso.shaftZone = e.target.value; updateIsoUI(); drawIsoCanvas(); });
    $('in-shaft-grade').addEventListener('change', e => { state.iso.shaftGrade = Number(e.target.value); updateIsoUI(); drawIsoCanvas(); });

    document.querySelectorAll('[data-fit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const parts = btn.dataset.fit.split(',');
        state.iso.holeZone = parts[0];
        state.iso.holeGrade = Number(parts[1]);
        state.iso.shaftZone = parts[2];
        state.iso.shaftGrade = Number(parts[3]);
        document.querySelectorAll('[data-fit]').forEach(b => b.classList.toggle('active', b === btn));
        syncIsoInputs();
        updateIsoUI();
        drawIsoCanvas();
      });
    });

    document.querySelectorAll('[data-bench]').forEach(btn => {
      btn.addEventListener('click', () => {
        const parts = btn.dataset.bench.split(',');
        state.iso.nominal = Number(parts[0]);
        state.iso.holeZone = parts[1];
        state.iso.holeGrade = Number(parts[2]);
        state.iso.shaftZone = parts[3];
        state.iso.shaftGrade = Number(parts[4]);
        syncIsoInputs();
        updateIsoUI();
        drawIsoCanvas();
      });
    });

    $('btn-push-fit').addEventListener('click', () => {
      const fit = getIsoFit();
      state.spec = {
        key: 'custom_chain',
        title: 'ISO 286 Fit Pair · Ø' + fit.designation,
        shortTitle: 'ISO ' + fit.designation,
        mode: 'chain_1d',
        description: 'Imported from ISO 286-2 Fit Calculator: Hole ' + fit.hole.code + ' minus Shaft ' + fit.shaft.code + '.',
        lsl: Number((fit.minClearanceMm - 0.01).toFixed(4)),
        usl: Number((fit.maxClearanceMm + 0.01).toFixed(4)),
        cp: 1.33,
        dist: 'normal',
        meanDriftSigma: 0,
        posTol: 0.20,
        useMmr: true,
        links: [
          { id: 'A1', name: 'Hole Ø' + fit.nominalMm + ' ' + fit.hole.code, sign: +1, nominal: fit.nominalMm, upperDev: fit.hole.upperMm, lowerDev: fit.hole.lowerMm, costWeight: 2.0, isoCode: fit.nominalMm + fit.hole.code },
          { id: 'A2', name: 'Shaft Ø' + fit.nominalMm + ' ' + fit.shaft.code, sign: -1, nominal: fit.nominalMm, upperDev: fit.shaft.upperMm, lowerDev: fit.shaft.lowerMm, costWeight: 1.5, isoCode: fit.nominalMm + fit.shaft.code }
        ]
      };
      syncPresetButtons('custom_chain');
      syncSpecSliders();
      rebuildLinkTable();
      rebuildAllocWeightSliders();
      switchView('chain');
      updateAll(true);
    });

    window.addEventListener('resize', drawActiveView);
    syncIsoInputs();
  }

  /* ---------- Bootstrap ---------- */
  wireEvents();
  loadPreset('gearbox_circlip');
})();
