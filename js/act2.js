/*
 * act2.js — Act 2 "Lock It": why lattice (LWE / ML-KEM) cryptography resists
 * Shor's algorithm. Renders six numbered step cards into <div id="act2-root">.
 *
 * Owner: Person 2 (UI). Extend freely, Person 3.
 * All maths comes from js/lwe.js (window.LWE). This file only draws and wires
 * up controls. Plain script, no modules: works from file:// and GitHub Pages.
 *
 * Layout of this file:
 *   1. Small helpers (DOM, colours, formatting)
 *   2. LatticeView: a reusable, retina-crisp canvas that draws a 2D lattice
 *   3. One init function per step (step1 ... step6)
 *   4. Boot: render HTML, call the step inits
 */
(function () {
  'use strict';

  /* ================================================================== */
  /* 1. Helpers                                                          */
  /* ================================================================== */

  const $ = (sel, root) => (root || document).querySelector(sel);

  /** Read a CSS custom property from :root (defined in css/style.css). */
  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function palette() {
    return {
      bg: cssVar('--panel-2', '#1a1d2e'),
      text: cssVar('--text', '#e8e8f0'),
      muted: cssVar('--muted', '#8a8fa8'),
      accent: cssVar('--accent', '#a78bfa'),
      lock: cssVar('--lock', '#2dd4bf'),
      ok: cssVar('--ok', '#4ade80'),
      danger: cssVar('--danger', '#f87171'),
      warn: cssVar('--warn', '#fbbf24'),
    };
  }

  /** Turn a colour like "#2dd4bf" into "rgba(45,212,191,a)". Leaves other formats alone. */
  function withAlpha(color, a) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
    if (!m) return color;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  const fmtVec = (v) => '(' + v.map((x) => +x.toFixed(2)).join(', ') + ')';
  const fmtNum = (x, d) => (+x.toFixed(d === undefined ? 2 : d)).toString();
  const det2 = (B) => B[0][0] * B[1][1] - B[0][1] * B[1][0];
  const len = (v) => Math.hypot(v[0], v[1]);
  const copyBasis = (B) => [B[0].slice(), B[1].slice()];

  /** Pretty "a × 10^k" from a base-10 logarithm (handles numbers too big for a double). */
  function sciFromLog10(lg) {
    if (lg < 6) return Math.round(Math.pow(10, lg)).toLocaleString('en-US');
    const k = Math.floor(lg);
    const mant = Math.pow(10, lg - k);
    return mant.toFixed(1) + ' × 10<sup>' + k + '</sup>';
  }

  /* ================================================================== */
  /* 2. LatticeView — draws lattice points, basis arrows, extras          */
  /* ================================================================== */

  /**
   * new LatticeView(canvas, { box, getBasis, maxWidth, showCell, onDraw })
   *   box      : visible region in lattice units {xmin,xmax,ymin,ymax}
   *   getBasis : function returning the current basis [[x,y],[x,y]]
   *   showCell : draw the fundamental parallelogram faintly
   *   onDraw   : function(ctx, view) for step-specific extras on top
   * The canvas keeps the box's aspect ratio, fills its container width
   * (up to maxWidth) and is scaled by devicePixelRatio so it is crisp.
   */
  function LatticeView(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.box = opts.box;
    this.getBasis = opts.getBasis;
    this.maxWidth = opts.maxWidth || 520;
    this.showCell = opts.showCell !== false;
    this.onDraw = opts.onDraw || null;
    this.highlightTips = false; // step 1 shows drag handles
    this.size = { w: 300, h: 300, scale: 10 };
    const self = this;
    const resize = () => self.resize();
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas.parentElement);
    window.addEventListener('resize', resize);
    this.resize();
  }

  LatticeView.prototype.resize = function () {
    const parentW = this.canvas.parentElement.clientWidth || 320;
    const w = Math.max(200, Math.min(parentW, this.maxWidth));
    const bw = this.box.xmax - this.box.xmin, bh = this.box.ymax - this.box.ymin;
    const h = w * (bh / bw);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = { w, h, scale: w / bw };
    this.draw();
  };

  /** Lattice coordinates -> CSS pixels on the canvas. */
  LatticeView.prototype.toScreen = function (p) {
    const s = this.size.scale;
    return [(p[0] - this.box.xmin) * s, (this.box.ymax - p[1]) * s];
  };
  /** CSS pixels (relative to canvas) -> lattice coordinates. */
  LatticeView.prototype.toWorld = function (px, py) {
    const s = this.size.scale;
    return [px / s + this.box.xmin, this.box.ymax - py / s];
  };
  /** Pointer event -> lattice coordinates. */
  LatticeView.prototype.eventToWorld = function (ev) {
    const r = this.canvas.getBoundingClientRect();
    return this.toWorld(ev.clientX - r.left, ev.clientY - r.top);
  };

  LatticeView.prototype.arrow = function (from, to, color, width, label) {
    const ctx = this.ctx;
    const a = this.toScreen(from), b = this.toScreen(to);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const head = 10;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width || 2.5;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0] - Math.cos(ang) * head * 0.6, b[1] - Math.sin(ang) * head * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] - head * Math.cos(ang - 0.4), b[1] - head * Math.sin(ang - 0.4));
    ctx.lineTo(b[0] - head * Math.cos(ang + 0.4), b[1] - head * Math.sin(ang + 0.4));
    ctx.closePath(); ctx.fill();
    if (label) {
      ctx.font = '600 13px ' + cssVar('--mono', 'monospace');
      ctx.fillText(label, b[0] + 8, b[1] - 8);
    }
  };

  LatticeView.prototype.dot = function (p, r, fill, stroke) {
    const ctx = this.ctx, s = this.toScreen(p);
    ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  };

  LatticeView.prototype.line = function (p, q, color, width, dash) {
    const ctx = this.ctx, a = this.toScreen(p), b = this.toScreen(q);
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width || 2;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
  };

  LatticeView.prototype.draw = function () {
    const ctx = this.ctx, C = palette(), B = this.getBasis();
    const { w, h, scale } = this.size;
    ctx.clearRect(0, 0, w, h);

    // faint integer grid + axes so "snap to whole numbers" is visible
    ctx.lineWidth = 1;
    ctx.strokeStyle = withAlpha(C.muted, 0.08);
    for (let x = Math.ceil(this.box.xmin); x <= this.box.xmax; x++) {
      const sx = this.toScreen([x, 0])[0]; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
    }
    for (let y = Math.ceil(this.box.ymin); y <= this.box.ymax; y++) {
      const sy = this.toScreen([0, y])[1]; ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
    }
    ctx.strokeStyle = withAlpha(C.muted, 0.3);
    const o = this.toScreen([0, 0]);
    ctx.beginPath(); ctx.moveTo(0, o[1]); ctx.lineTo(w, o[1]); ctx.moveTo(o[0], 0); ctx.lineTo(o[0], h); ctx.stroke();

    // fundamental parallelogram (the "tile" the basis makes)
    if (this.showCell) {
      const p0 = [0, 0], p1 = B[0], p3 = B[1], p2 = [B[0][0] + B[1][0], B[0][1] + B[1][1]];
      ctx.beginPath();
      [p0, p1, p2, p3].forEach((p, i) => { const s = this.toScreen(p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
      ctx.closePath();
      ctx.fillStyle = withAlpha(C.lock, 0.1); ctx.fill();
      ctx.strokeStyle = withAlpha(C.lock, 0.35); ctx.lineWidth = 1; ctx.stroke();
    }

    // lattice points (computed by lwe.js)
    const pad = 1;
    const pts = LWE.latticePoints(B, { xmin: this.box.xmin - pad, xmax: this.box.xmax + pad, ymin: this.box.ymin - pad, ymax: this.box.ymax + pad });
    const r = Math.max(2, Math.min(4.5, scale * 0.22));
    ctx.fillStyle = C.text;
    for (const p of pts) {
      const s = this.toScreen([p.x, p.y]);
      ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2); ctx.fill();
    }
    this.dot([0, 0], r + 1.5, null, C.muted);

    // basis vectors
    this.arrow([0, 0], B[0], C.lock, 3, 'b₁');
    this.arrow([0, 0], B[1], C.accent, 3, 'b₂');
    if (this.highlightTips) {
      this.dot(B[0], 9, withAlpha(C.lock, 0.25), C.lock);
      this.dot(B[1], 9, withAlpha(C.accent, 0.25), C.accent);
    }

    if (this.onDraw) this.onDraw(ctx, this, C);
  };

  /* ================================================================== */
  /* 3. Steps                                                            */
  /* ================================================================== */

  // Shared state other steps (and Person 3) can read.
  const state = {
    userBasis: copyBasis(LWE.GOOD_BASIS), // step 1, draggable
    noise: 1,                              // step 5 slider, also used by step 6
    seed: 42,
    views: {},
  };

  /* ---------------- Step 1: drag your own lattice ---------------- */
  function step1() {
    const canvas = $('#a2-c1');
    const R = 10;
    const view = new LatticeView(canvas, { box: { xmin: -R, xmax: R, ymin: -R, ymax: R }, getBasis: () => state.userBasis, maxWidth: 460 });
    view.highlightTips = true;
    state.views.step1 = view;
    const readout = $('#a2-s1-readout'), warn = $('#a2-s1-warn');
    let dragging = -1;   // which basis vector (0 or 1) is being dragged
    let selected = 0;    // which vector the keyboard moves

    function update() {
      const B = state.userBasis;
      readout.innerHTML = '<span class="a2-b1">b₁ = ' + fmtVec(B[0]) + '</span> · <span class="a2-b2">b₂ = ' + fmtVec(B[1]) + '</span>' +
        ' · tile area = <b>' + Math.abs(det2(B)) + '</b>';
      view.draw();
      // step 3 can show "your lattice", keep it in sync
      if (state.views.step3 && state.step3Choice === 'user') state.refreshStep3();
    }

    /** Try to move tip i to (x, y). Snaps to whole numbers, refuses a flat (zero-area) basis. */
    function moveTip(i, x, y) {
      x = Math.max(-R + 1, Math.min(R - 1, Math.round(x)));
      y = Math.max(-R + 1, Math.min(R - 1, Math.round(y)));
      const next = copyBasis(state.userBasis); next[i] = [x, y];
      if (det2(next) === 0) {
        warn.textContent = 'Not allowed: those two arrows point along the same line, so they only make a single row of dots, not a grid.';
        warn.hidden = false;
        return;
      }
      warn.hidden = true;
      if (next[i][0] !== state.userBasis[i][0] || next[i][1] !== state.userBasis[i][1]) { state.userBasis = next; update(); }
    }

    function nearestTip(ev) {
      const r = canvas.getBoundingClientRect();
      const px = ev.clientX - r.left, py = ev.clientY - r.top;
      let best = -1, bestD = 28; // px grab radius (generous for fingers)
      state.userBasis.forEach((v, i) => {
        const s = view.toScreen(v), d = Math.hypot(s[0] - px, s[1] - py);
        if (d < bestD) { best = i; bestD = d; }
      });
      return best;
    }

    canvas.addEventListener('pointerdown', (ev) => {
      const i = nearestTip(ev);
      if (i < 0) return;
      dragging = selected = i;
      canvas.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (dragging < 0) { canvas.style.cursor = nearestTip(ev) >= 0 ? 'grab' : 'default'; return; }
      canvas.style.cursor = 'grabbing';
      const p = view.eventToWorld(ev);
      moveTip(dragging, p[0], p[1]);
    });
    const end = () => { dragging = -1; canvas.style.cursor = 'default'; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    // Keyboard: 1 / 2 picks an arrow, arrow keys move its tip.
    canvas.addEventListener('keydown', (ev) => {
      const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      if (ev.key === '1' || ev.key === '2') { selected = +ev.key - 1; ev.preventDefault(); return; }
      const m = moves[ev.key]; if (!m) return;
      ev.preventDefault();
      const v = state.userBasis[selected];
      moveTip(selected, v[0] + m[0], v[1] + m[1]);
    });

    $('#a2-s1-reset').addEventListener('click', () => { state.userBasis = copyBasis(LWE.GOOD_BASIS); warn.hidden = true; update(); });
    $('#a2-s1-square').addEventListener('click', () => { state.userBasis = [[2, 0], [0, 2]]; warn.hidden = true; update(); });
    update();
  }

  /* ---------------- Step 2: good vs bad basis ---------------- */
  // A view box tall enough to show the bad basis arrows (they reach (16,22)).
  const WIDE_BOX = { xmin: -14, xmax: 28, ymin: -8, ymax: 36 };

  function step2() {
    let which = 'good';
    const basis = () => (which === 'good' ? LWE.GOOD_BASIS : LWE.BAD_BASIS);
    const view = new LatticeView($('#a2-c2'), { box: WIDE_BOX, getBasis: basis, maxWidth: 480 });
    state.views.step2 = view;
    const info = $('#a2-s2-info');
    const btnGood = $('#a2-s2-good'), btnBad = $('#a2-s2-bad');

    function update() {
      const B = basis();
      btnGood.setAttribute('aria-pressed', which === 'good');
      btnBad.setAttribute('aria-pressed', which === 'bad');
      const tag = which === 'good' ? '<span class="ok-text">good basis</span>' : '<span class="bad-text">bad basis</span>';
      info.innerHTML = tag + ': b₁ = ' + fmtVec(B[0]) + ', b₂ = ' + fmtVec(B[1]) +
        '<br>Arrow lengths: <b>' + len(B[0]).toFixed(2) + '</b> and <b>' + len(B[1]).toFixed(2) + '</b>' +
        ' · tile area: <b>' + Math.abs(det2(B)) + '</b> (the same for both, because the dots are the same)';
      view.draw();
    }
    btnGood.addEventListener('click', () => { which = 'good'; update(); });
    btnBad.addEventListener('click', () => { which = 'bad'; update(); });
    update();
  }

  /* ---------------- Step 3: Shortest Vector Problem ---------------- */
  // Dimensions on the slider. 512 is the lattice dimension of ML-KEM-512.
  const DIMS = [2, 3, 5, 10, 20, 50, 100, 200, 256, 384, 512];

  function step3() {
    state.step3Choice = 'bad';
    let svp = null; // result of LWE.shortestVector, once the button is pressed
    const basis = () => (state.step3Choice === 'good' ? LWE.GOOD_BASIS : state.step3Choice === 'bad' ? LWE.BAD_BASIS : state.userBasis);
    const view = new LatticeView($('#a2-c3'), {
      box: WIDE_BOX, getBasis: basis, maxWidth: 480,
      onDraw: (ctx, v, C) => {
        if (!svp) return;
        // the shortest vector and its mirror image (both have the same length)
        v.arrow([0, 0], svp.vector, C.ok, 4, '');
        v.arrow([0, 0], [-svp.vector[0], -svp.vector[1]], withAlpha(C.ok, 0.5), 3, '');
        v.dot(svp.vector, 7, null, C.ok);
      },
    });
    state.views.step3 = view;
    const out = $('#a2-s3-out');
    const sel = $('#a2-s3-basis');

    state.refreshStep3 = function () {
      svp = null; out.innerHTML = 'Press the button to search.'; view.draw();
    };
    sel.addEventListener('change', () => { state.step3Choice = sel.value; state.refreshStep3(); });

    $('#a2-s3-find').addEventListener('click', () => {
      const B = basis();
      svp = LWE.shortestVector(B);
      const longest = Math.max(len(B[0]), len(B[1]));
      out.innerHTML = 'Shortest vector: <b class="ok-text">' + fmtVec(svp.vector) + '</b>, length <b>' + fmtNum(svp.length, 3) + '</b>' +
        ' (the basis arrows you were given are up to ' + fmtNum(longest) + ' long). ' +
        'Found instantly by 2D reduction (Lagrange–Gauss).';
      view.draw();
    });

    // dimension slider -> "points to check"
    const slider = $('#a2-s3-dim'), dimOut = $('#a2-s3-dimout');
    function updateDim() {
      const n = DIMS[+slider.value];
      const count = LWE.bruteForceCount(n, 2); // (2k+1)^n with k = 2, i.e. 5^n
      // 5^n overflows a JS number past n ≈ 441, so use logs when it does.
      const lg = isFinite(count) ? Math.log10(count) : n * Math.log10(5);
      const secondsLg = lg - 9; // a billion checks per second
      const yearsLg = secondsLg - Math.log10(3.156e7);
      const universeLg = Math.log10(1.38e10);
      let time;
      if (secondsLg < 0) time = 'less than a second';
      else if (yearsLg < 0) time = sciFromLog10(secondsLg) + ' seconds';
      else if (yearsLg < universeLg) time = sciFromLog10(yearsLg) + ' years';
      else time = sciFromLog10(yearsLg) + ' years (about ' + sciFromLog10(yearsLg - universeLg) + ' × the age of the universe)';
      dimOut.innerHTML =
        '<div class="a2-dimrow"><span class="pill">n = ' + n + (n === 512 ? ' · ML-KEM-512' : '') + '</span></div>' +
        '<div class="a2-big mono">5<sup>' + n + '</sup> ≈ ' + sciFromLog10(lg) + '</div>' +
        '<div class="a2-small">points to check by brute force · at a billion checks per second: <b>' + time + '</b></div>';
      slider.setAttribute('aria-valuetext', 'dimension ' + n + ', about 10 to the ' + Math.floor(lg) + ' points');
    }
    slider.addEventListener('input', updateDim);
    updateDim();
    state.refreshStep3();
  }

  /* ---------------- Step 4: Closest Vector game ---------------- */
  function step4() {
    let which = 'good';
    // every dropped target, with the rounding guess of BOTH bases and the true answer
    let targets = [];
    const score = { good: { right: 0, total: 0 }, bad: { right: 0, total: 0 } };
    const basis = () => (which === 'good' ? LWE.GOOD_BASIS : LWE.BAD_BASIS);
    const box = { xmin: -10, xmax: 10, ymin: -10, ymax: 10 };
    const view = new LatticeView($('#a2-c4'), {
      box, getBasis: basis, maxWidth: 480, showCell: false,
      onDraw: (ctx, v, C) => {
        // draw every target; misses are judged for the basis shown right now
        targets.forEach((t, i) => {
          const last = i === targets.length - 1;
          const guess = t[which];
          v.line(t.p, t.exact.point, withAlpha(C.ok, last ? 1 : 0.55), last ? 2.5 : 1.5);
          v.dot(t.exact.point, last ? 9 : 6, null, C.ok);
          if (!guess.right) {
            v.line(t.p, guess.point, withAlpha(C.danger, last ? 1 : 0.7), last ? 2 : 1.5, [6, 5]);
            v.dot(guess.point, last ? 7 : 5, withAlpha(C.danger, 0.5), C.danger);
          }
          v.dot(t.p, last ? 6 : 4, C.warn, null);
        });
      },
    });
    state.views.step4 = view;
    const out = $('#a2-s4-out'), scoreEl = $('#a2-s4-score');
    const btnGood = $('#a2-s4-good'), btnBad = $('#a2-s4-bad');

    function renderScore() {
      const g = score.good, b = score.bad;
      const pct = (s) => (s.total ? Math.round((100 * s.right) / s.total) + '%' : '–');
      scoreEl.innerHTML =
        '<span class="pill a2-pill-good">good basis right ' + g.right + '/' + g.total + ' (' + pct(g) + ')</span> ' +
        '<span class="pill a2-pill-bad">bad basis right ' + b.right + '/' + b.total + ' (' + pct(b) + ')</span>';
    }

    /** Drop a target at p. Round it with BOTH bases, compare with the true answer, keep score. */
    function drop(p, quiet) {
      const t = [+p[0].toFixed(2), +p[1].toFixed(2)];
      const exact = LWE.exactClosest(LWE.GOOD_BASIS, t);   // true answer (cheap in 2D only)
      const entry = { p: t, exact };
      for (const w of ['good', 'bad']) {
        const g = LWE.closestPoint(w === 'good' ? LWE.GOOD_BASIS : LWE.BAD_BASIS, t); // fast rounding guess
        g.right = g.dist <= exact.dist + 1e-9;
        entry[w] = g;
        score[w].total++; if (g.right) score[w].right++;
      }
      targets.push(entry);
      if (targets.length > 40) targets.shift();          // keep the picture readable
      if (!quiet) describe(entry);
      renderScore(); view.draw();
    }

    /** Say what happened to one target, for the basis on screen. */
    function describe(entry) {
      const g = entry[which], other = entry[which === 'good' ? 'bad' : 'good'];
      const otherName = which === 'good' ? 'bad' : 'good';
      out.innerHTML = (g.right
        ? '<span class="ok-text">Rounding with the ' + which + ' basis found the true closest point</span> ' + fmtVec(entry.exact.point) + ' (distance ' + fmtNum(entry.exact.dist) + ').'
        : '<span class="bad-text">Rounding with the ' + which + ' basis guessed ' + fmtVec(g.point) + ', distance ' + fmtNum(g.dist) + '.</span> ' +
          'The true closest point is ' + fmtVec(entry.exact.point) + ', distance ' + fmtNum(entry.exact.dist) + '.') +
        ' The ' + otherName + ' basis ' + (other.right ? 'got it right.' : 'got it wrong.');
    }

    $('#a2-c4').addEventListener('click', (ev) => drop(view.eventToWorld(ev)));
    $('#a2-c4').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); drop([box.xmin + Math.random() * 20, box.ymin + Math.random() * 20]); }
    });
    $('#a2-s4-auto').addEventListener('click', () => {
      const before = { good: score.good.right, bad: score.bad.right };
      for (let i = 0; i < 20; i++) drop([box.xmin + 1 + Math.random() * 18, box.ymin + 1 + Math.random() * 18], true);
      out.innerHTML = 'Out of 20 new targets, the <span class="ok-text">good basis</span> rounded ' + (score.good.right - before.good) +
        ' to the true closest point and the <span class="bad-text">bad basis</span> only ' + (score.bad.right - before.bad) +
        '. Switch to the bad basis above to see its misses as red dashed lines.';
    });
    $('#a2-s4-clear').addEventListener('click', () => {
      score.good = { right: 0, total: 0 }; score.bad = { right: 0, total: 0 }; targets = [];
      out.textContent = 'Tap anywhere on the grid to drop a target.'; renderScore(); view.draw();
    });
    function setBasis(w) {
      which = w;
      btnGood.setAttribute('aria-pressed', w === 'good'); btnBad.setAttribute('aria-pressed', w === 'bad');
      const miss = targets.filter((t) => !t[w].right).length;
      out.textContent = targets.length
        ? 'Showing the ' + w + ' basis: ' + miss + ' of the ' + targets.length + ' targets on screen are misses (red dashed lines).'
        : 'Now showing the ' + w + ' basis. Tap anywhere on the grid to drop a target. Every target is rounded with both bases.';
      view.draw();
    }
    btnGood.addEventListener('click', () => setBasis('good'));
    btnBad.addEventListener('click', () => setBasis('bad'));
    setBasis('good'); renderScore();
  }

  /* ---------------- Step 5: Learning With Errors ---------------- */
  function step5() {
    let pub = null, ct = null, bit = 0, encSeed = 1;
    let showErrors = false;
    const slider = $('#a2-s5-noise'), noiseOut = $('#a2-s5-noiseval');
    const table = $('#a2-s5-table'), attackOut = $('#a2-s5-attack');

    function makeSystem() {
      pub = LWE.makeLWE({ n: 4, m: 12, q: 97, noise: state.noise, seed: state.seed });
      ct = null;
      attackOut.innerHTML = '';
      $('#a2-s5-enc').innerHTML = '<span class="a2-muted">Pick a bit and press Encrypt.</span>';
      $('#a2-s5-dec').innerHTML = ''; $('#a2-s5-trials').innerHTML = '';
      renderTable();
    }

    function renderTable() {
      const head = '<tr><th scope="col">#</th>' + pub.A[0].map((_, j) => '<th scope="col">a<sub>' + (j + 1) + '</sub></th>').join('') +
        '<th scope="col" class="a2-ecol' + (showErrors ? '' : ' a2-hide') + '">+ e</th><th scope="col">= b</th></tr>';
      const rows = pub.A.map((row, i) => {
        const e = pub.e[i];
        return '<tr><td class="a2-muted">' + (i + 1) + '</td>' + row.map((a) => '<td>' + a + '</td>').join('') +
          '<td class="a2-ecol' + (showErrors ? '' : ' a2-hide') + (e !== 0 ? ' a2-enz' : '') + '">' + (showErrors ? (e > 0 ? '+' + e : e) : '·') + '</td>' +
          '<td><b>' + pub.b[i] + '</b></td></tr>';
      }).join('');
      table.innerHTML = '<caption>Each row means a<sub>1</sub>·s<sub>1</sub> + a<sub>2</sub>·s<sub>2</sub> + a<sub>3</sub>·s<sub>3</sub> + a<sub>4</sub>·s<sub>4</sub> + e = b (mod ' + pub.q + '). ' +
        'Public: the a and b numbers. Secret: s = (?, ?, ?, ?) and the errors e.</caption>' +
        '<thead>' + head + '</thead><tbody>' + rows + '</tbody>';
      $('#a2-s5-errbtn').textContent = showErrors ? 'Hide the hidden errors' : 'Show the hidden errors';
      $('#a2-s5-errbtn').setAttribute('aria-pressed', showErrors);
    }

    slider.addEventListener('input', () => {
      state.noise = +slider.value;
      noiseOut.textContent = state.noise === 0 ? '0 (no errors)' : '±' + state.noise;
      makeSystem();
      state.refreshStep6 && state.refreshStep6();
    });
    $('#a2-s5-errbtn').addEventListener('click', () => { showErrors = !showErrors; renderTable(); });
    $('#a2-s5-new').addEventListener('click', () => { state.seed = 1 + Math.floor(Math.random() * 1e6); makeSystem(); state.refreshStep6 && state.refreshStep6(); });

    // The "high-school algebra" attack from lwe.js
    $('#a2-s5-attackbtn').addEventListener('click', () => {
      const r = LWE.attack(pub);
      if (!r.guess) { attackOut.innerHTML = '<div class="a2-result bad">The equations the attack picked were not solvable. Try a new system.</div>'; return; }
      const ok = r.success && r.matchesSecret;
      attackOut.innerHTML = '<div class="a2-result ' + (ok ? 'ok' : 'bad') + '">' +
        '<div><b>' + (ok ? 'Broken! Secret recovered.' : 'Attack failed.') + '</b></div>' +
        '<div class="mono">guess s = (' + r.guess.join(', ') + ')</div>' +
        '<div class="mono">real  s = (' + pub.s.join(', ') + ')</div>' +
        '<div>The guess satisfies <b>' + r.consistent + ' of ' + r.total + '</b> equations.</div>' +
        '<div class="a2-small">' + (ok
          ? 'With no errors, solving 4 equations (Gaussian elimination mod ' + pub.q + ') gives the secret, and it checks out on all ' + r.total + '.'
          : 'The attack solved 4 equations exactly, but the hidden errors pushed every answer off. The guess is garbage, and checking the other equations proves it.') +
        '</div></div>';
    });

    // One-bit encryption (Regev style) using the same public equations
    const bit0 = $('#a2-s5-bit0'), bit1 = $('#a2-s5-bit1');
    function setBit(b) { bit = b; bit0.setAttribute('aria-pressed', b === 0); bit1.setAttribute('aria-pressed', b === 1); }
    bit0.addEventListener('click', () => setBit(0));
    bit1.addEventListener('click', () => setBit(1));
    setBit(0);

    $('#a2-s5-encbtn').addEventListener('click', () => {
      ct = LWE.encryptBit(pub, bit, encSeed++);
      $('#a2-s5-enc').innerHTML = 'Encrypting <b>' + bit + '</b>: added up equations #' + ct.rows.map((i) => i + 1).join(', #') +
        '<br><span class="mono">u = (' + ct.u.join(', ') + '), v = ' + ct.v + '</span>' +
        (bit ? ' <span class="a2-muted">(v includes +' + Math.floor(pub.q / 2) + ' for the 1)</span>' : '');
      $('#a2-s5-dec').innerHTML = '';
      $('#a2-s5-decbtn').disabled = false;
    });

    $('#a2-s5-decbtn').addEventListener('click', () => {
      if (!ct) return;
      const d = LWE.decryptBit(pub.s, pub.q, ct);
      const right = d.bit === bit;
      const pos = (100 * d.value) / pub.q;
      $('#a2-s5-dec').innerHTML =
        'v − u·s = <b class="mono">' + d.value + '</b> (mod ' + pub.q + '). That leftover is the sum of the hidden errors' + (bit ? ', plus ' + Math.floor(pub.q / 2) : '') + '.' +
        '<div class="a2-numline" role="img" aria-label="Number line from 0 to ' + (pub.q - 1) + ' with the leftover value ' + d.value + ' marked">' +
        '<div class="a2-zone a2-zone0a"></div><div class="a2-zone a2-zone1"></div><div class="a2-zone a2-zone0b"></div>' +
        '<div class="a2-marker" style="left:' + pos + '%"></div>' +
        '<span class="a2-tick" style="left:0">0</span><span class="a2-tick" style="left:50%">' + Math.floor(pub.q / 2) + '</span><span class="a2-tick" style="left:100%">' + (pub.q - 1) + '</span></div>' +
        '<div class="a2-result ' + (right ? 'ok' : 'bad') + '">Near ' + (d.bit ? Math.floor(pub.q / 2) : '0') + ', so the bit is <b>' + d.bit + '</b>. ' +
        (right ? 'Correct!' : 'Wrong! The errors added up to more than a quarter of ' + pub.q + ', so even the owner reads the wrong bit.') + '</div>';
    });

    // Many trials: how often does the owner decrypt correctly at this noise level?
    $('#a2-s5-trialsbtn').addEventListener('click', () => {
      const N = 200, half = Math.floor(pub.q / 2), limit = Math.floor(pub.q / 4);
      let ok = 0, drift = 0;
      for (let i = 0; i < N; i++) {
        const b = i % 2;
        const d = LWE.decryptBit(pub.s, pub.q, LWE.encryptBit(pub, b, 1000 + i));
        if (d.bit === b) ok++;
        // how far the leftover wandered from where it should be (0 or 48), wrapping round 97
        const off = LWE.mod(d.value - b * half, pub.q);
        drift = Math.max(drift, Math.min(off, pub.q - off));
      }
      const safe = drift < limit;
      $('#a2-s5-trials').innerHTML = 'Owner decrypted <b class="' + (ok === N ? 'ok-text' : 'bad-text') + '">' + ok + ' of ' + N + '</b> random bits correctly at noise ' +
        (state.noise ? '±' + state.noise : '0') + '. The errors pushed the leftover up to <b class="' + (safe ? 'ok-text' : 'bad-text') + '">' + drift +
        '</b> away from its spot; past <b>' + limit + '</b> (a quarter of ' + pub.q + ') the owner would read the wrong bit.' +
        '<div class="a2-meter" role="img" aria-label="Error drift ' + drift + ' out of a safe limit of ' + limit + '"><div class="a2-meter-fill' + (safe ? '' : ' bad') + '" style="width:' + Math.min(100, (100 * drift) / limit) + '%"></div></div>';
    });

    noiseOut.textContent = '±' + state.noise;
    makeSystem();
  }

  /* ---------------- Step 6: Shor tries again ---------------- */
  function step6() {
    const left = $('#a2-s6-clean'), right = $('#a2-s6-noisy');
    const capL = $('#a2-s6-capl'), capR = $('#a2-s6-capr');
    if (!window.Plotly) {
      left.innerHTML = right.innerHTML = '<p class="note">Charts need Plotly, which did not load (are you offline?).</p>';
      return;
    }
    const config = { displayModeBar: false, responsive: true };

    function chart(el, res, color, title) {
      const C = palette();
      // bar at y = 0 is grey: it always lights up and tells us nothing
      const colors = res.probs.map((_, i) => (i === 0 ? C.muted : color));
      const data = [{
        type: 'bar', x: res.probs.map((_, i) => i), y: res.probs, marker: { color: colors },
        hovertemplate: 'y = %{x}<br>probability %{y:.4f}<extra></extra>',
      }];
      const layout = {
        title: { text: title, font: { size: 14 } },
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        font: { color: C.text, size: 12 },
        margin: { l: 50, r: 10, t: 40, b: 44 }, height: 280, bargap: 0,
        xaxis: { title: { text: 'measured value y' }, gridcolor: withAlpha(C.muted, 0.15), zeroline: false },
        yaxis: { title: { text: 'probability' }, gridcolor: withAlpha(C.muted, 0.15), zeroline: false, rangemode: 'tozero' },
        showlegend: false,
      };
      Plotly.react(el, data, layout, config);
    }

    function describe(res) {
      const p = LWE.peakiness(res.probs);
      return 'Spikiness score: <b>' + fmtNum(p, 1) + '</b> (flat noise ≈ 1). ';
    }

    // the clean chart never changes, so draw it once
    const C = palette();
    const clean = LWE.noisyPeriodProbs({ noise: 0, seed: state.seed });
    chart(left, clean, C.accent, 'No errors: clear spikes');
    capL.innerHTML = describe(clean) + 'The values repeat, so the QFT finds the repeat.';

    let timer = null;
    state.refreshStep6 = function () {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const n = state.noise;
        const noisy = LWE.noisyPeriodProbs({ noise: n, seed: state.seed });
        chart(right, noisy, n ? palette().lock : palette().accent, n ? 'Errors ±' + n + ': flat' : 'Errors 0: still spiky (raise the noise in Step 5)');
        capR.innerHTML = describe(noisy) + (n ? 'Small errors wreck the repeat. No spikes, nothing to measure.' : 'Move the noise slider in Step 5 above 0.');
      }, 60);
    };
    state.refreshStep6();
  }

  /* ================================================================== */
  /* 4. HTML + boot                                                      */
  /* ================================================================== */

  function why(text) { return '<p class="a2-why"><strong>Why it matters:</strong> ' + text + '</p>'; }

  function template() {
    return '' +
    '<header class="a2-intro">' +
      '<p>Shor’s algorithm breaks RSA because RSA hides a <em>repeating pattern</em>, and a quantum computer is great at finding repeats. ' +
      'The new standard, <b>ML-KEM</b> (formerly Kyber), hides its secret in a <b>lattice</b> instead, and adds a little <b>noise</b>. ' +
      'Six small steps show why that noise is so hard to see through.</p>' +
    '</header>' +

    // ---- Step 1
    '<section class="card a2-step" id="a2-step1" aria-labelledby="a2-h1">' +
      '<div class="step-label">Step 1</div><h3 id="a2-h1">What is a lattice?</h3>' +
      '<p>Take two arrows, <span class="a2-b1">b₁</span> and <span class="a2-b2">b₂</span>. Add and subtract them in every whole-number way. ' +
      'Every place you can land is a dot. The dots form a <b>lattice</b>: an endless, perfectly regular grid.</p>' +
      '<p class="a2-small">Drag the round tips of the arrows to build your own lattice. Tips snap to whole numbers. ' +
      'Keyboard: focus the grid, press 1 or 2 to pick an arrow, then use the arrow keys.</p>' +
      '<div class="a2-canvas-wrap"><canvas id="a2-c1" tabindex="0" role="img" aria-label="Lattice grid with two draggable basis arrows b1 and b2"></canvas></div>' +
      '<p class="a2-readout mono" id="a2-s1-readout" aria-live="polite"></p>' +
      '<p class="callout a2-warn" id="a2-s1-warn" role="alert" hidden></p>' +
      '<div class="controls"><button class="btn btn-ghost" id="a2-s1-reset">Reset</button><button class="btn btn-ghost" id="a2-s1-square">Square grid</button></div>' +
      why('Every lattice crypto key is just a set of arrows like these, only in hundreds of dimensions instead of two.') +
    '</section>' +

    // ---- Step 2
    '<section class="card a2-step" id="a2-step2" aria-labelledby="a2-h2">' +
      '<div class="step-label">Step 2</div><h3 id="a2-h2">Good basis vs bad basis</h3>' +
      '<p>Switch between the two pairs of arrows. <b>The dots do not move at all.</b> Same lattice, two different descriptions. ' +
      'The good pair is short and nearly square. The bad pair is long and skinny, and its tile (shaded) is a thin sliver.</p>' +
      '<div class="controls" role="group" aria-label="Choose basis">' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s2-good" aria-pressed="true">Good basis</button>' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s2-bad" aria-pressed="false">Bad basis</button></div>' +
      '<div class="a2-canvas-wrap"><canvas id="a2-c2" role="img" aria-label="The same lattice drawn with either a good short basis or a bad long skinny basis"></canvas></div>' +
      '<p class="a2-readout" id="a2-s2-info" aria-live="polite"></p>' +
      '<p class="note">Think of it like this: the <b>public key</b> is the bad basis, which anyone can see. The <b>secret key</b> is knowing a good basis.</p>' +
      why('Anyone can be handed the skinny arrows. Only the key owner has the short ones, and short arrows make the hard problems easy.') +
    '</section>' +

    // ---- Step 3
    '<section class="card a2-step" id="a2-step3" aria-labelledby="a2-h3">' +
      '<div class="step-label">Step 3</div><h3 id="a2-h3">The Shortest Vector Problem</h3>' +
      '<p>Question: which dot (other than the centre) is closest to the centre? That is the <b>Shortest Vector Problem</b> (SVP).</p>' +
      '<div class="controls"><label for="a2-s3-basis">Start from</label>' +
        '<select id="a2-s3-basis" class="btn btn-ghost"><option value="bad" selected>Bad basis</option><option value="good">Good basis</option><option value="user">Your lattice (Step 1)</option></select>' +
        '<button class="btn btn-primary" id="a2-s3-find">Find the shortest vector</button></div>' +
      '<div class="a2-canvas-wrap"><canvas id="a2-c3" role="img" aria-label="Lattice with the shortest vector highlighted in green after searching"></canvas></div>' +
      '<p class="a2-readout" id="a2-s3-out" aria-live="polite"></p>' +
      '<p>In 2D this is easy: a 200-year-old trick (Lagrange–Gauss reduction) swaps long arrows for short ones. ' +
      'But Kyber’s lattices have <b>hundreds of dimensions</b>. There, the best known algorithms, <b>classical or quantum</b>, take exponential time. ' +
      'Drag the slider to feel how fast the search grows.</p>' +
      '<div class="a2-slider"><label for="a2-s3-dim">Dimension</label>' +
        '<input type="range" id="a2-s3-dim" min="0" max="' + (DIMS.length - 1) + '" step="1" value="2" aria-label="Lattice dimension"></div>' +
      '<div id="a2-s3-dimout" class="a2-dimout" aria-live="polite"></div>' +
      '<p class="a2-small a2-muted">Rough illustration: trying 5 choices per arrow gives 5<sup>n</sup> combinations. Real attacks are smarter, but still exponential. ' +
      'Quantum speed-ups known today only shrink the exponent a bit; they do not remove it.</p>' +
      why('Shrinking the problem to 2D makes it look easy. The security comes entirely from the huge number of dimensions.') +
    '</section>' +

    // ---- Step 4
    '<section class="card a2-step" id="a2-step4" aria-labelledby="a2-h4">' +
      '<div class="step-label">Step 4</div><h3 id="a2-h4">Closest Vector game</h3>' +
      '<p>Tap anywhere to drop a <span class="a2-target">yellow target</span>. Which dot is nearest? ' +
      'A quick method (<b>Babai rounding</b>) writes the target in terms of the arrows and rounds to whole numbers. ' +
      'The <span class="ok-text">green ring</span> is the true closest dot. A <span class="bad-text">red dashed line</span> means rounding guessed wrong.</p>' +
      '<div class="controls" role="group" aria-label="Choose basis for rounding">' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s4-good" aria-pressed="true">Round with good basis</button>' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s4-bad" aria-pressed="false">Round with bad basis</button>' +
        '<button class="btn btn-primary" id="a2-s4-auto">Drop 20 random targets</button>' +
        '<button class="btn btn-ghost" id="a2-s4-clear">Reset score</button></div>' +
      '<div class="a2-canvas-wrap"><canvas id="a2-c4" tabindex="0" role="img" aria-label="Click or tap to drop a target point; press Enter for a random target"></canvas></div>' +
      '<p class="a2-readout" id="a2-s4-out" aria-live="polite"></p>' +
      '<p class="a2-score" id="a2-s4-score" aria-live="polite"></p>' +
      '<p class="note">This is how lattice encryption hides a message: take a lattice dot and nudge it slightly off with noise. ' +
      'Finding which dot it came from is the <b>Closest Vector Problem</b>. The owner with the good basis rounds correctly. Everyone else has only the bad basis, and rounds wrong. ' +
      '(The bad arrows are so long they stick out of this window.)</p>' +
      why('Same dots, same target: the only difference between success and failure is which basis you hold.') +
    '</section>' +

    // ---- Step 5
    '<section class="card a2-step" id="a2-step5" aria-labelledby="a2-h5">' +
      '<div class="step-label">Step 5</div><h3 id="a2-h5">Learning With Errors</h3>' +
      '<p>Here is a real (tiny) LWE puzzle. There are 4 secret numbers <span class="mono">s = (? ? ? ?)</span>. ' +
      'Each row multiplies them by public numbers, adds a small hidden <b>error e</b>, and wraps around at 97 (like a clock). ' +
      'You see the a’s and b’s. Can you find s?</p>' +
      '<div class="a2-slider"><label for="a2-s5-noise">Error size</label>' +
        '<input type="range" id="a2-s5-noise" min="0" max="5" step="1" value="1" aria-label="Error size from 0 to 5">' +
        '<span class="pill mono" id="a2-s5-noiseval"></span></div>' +
      '<div class="controls"><button class="btn btn-ghost" id="a2-s5-errbtn" aria-pressed="false">Show the hidden errors</button>' +
        '<button class="btn btn-ghost" id="a2-s5-new">New random puzzle</button>' +
        '<button class="btn btn-primary" id="a2-s5-attackbtn">Attack!</button></div>' +
      '<div class="a2-table-wrap"><table class="a2-eq mono" id="a2-s5-table"></table></div>' +
      '<div id="a2-s5-attack" aria-live="polite"></div>' +
      '<h4>Send a secret bit</h4>' +
      '<p class="a2-small">To encrypt, add up a random handful of the public rows, and add 48 (half of 97) if the bit is 1. ' +
      'The owner subtracts u·s. What is left is just the small errors, so it lands near 0 (bit 0) or near 48 (bit 1).</p>' +
      '<div class="controls" role="group" aria-label="Encrypt and decrypt one bit">' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s5-bit0" aria-pressed="true">Bit 0</button>' +
        '<button class="btn btn-ghost a2-toggle" id="a2-s5-bit1" aria-pressed="false">Bit 1</button>' +
        '<button class="btn btn-primary" id="a2-s5-encbtn">Encrypt</button>' +
        '<button class="btn btn-primary" id="a2-s5-decbtn" disabled>Decrypt with the secret</button>' +
        '<button class="btn btn-ghost" id="a2-s5-trialsbtn">Test 200 bits</button></div>' +
      '<p class="a2-readout" id="a2-s5-enc" aria-live="polite"></p>' +
      '<div id="a2-s5-dec" aria-live="polite"></div>' +
      '<p class="a2-readout" id="a2-s5-trials" aria-live="polite"></p>' +
      '<p class="note">Try the slider: at 0 the attack wins. At 1 or more it almost always fails. Now press <b>Test 200 bits</b> at each noise level: the errors eat into the safety margin. ' +
      'At ±5 they already reach most of the way to the limit, and a bit more noise (or more rows added up) would make the owner decrypt wrong too. ' +
      'That is why Kyber chooses its noise carefully: big enough to hide the secret, small enough to decrypt.</p>' +
      why('Without errors this is school algebra. A tiny ±1 error turns it into a problem nobody, classical or quantum, knows how to solve fast at real sizes.') +
    '</section>' +

    // ---- Step 6
    '<section class="card a2-step" id="a2-step6" aria-labelledby="a2-h6">' +
      '<div class="step-label">Step 6</div><h3 id="a2-h6">Shor tries again</h3>' +
      '<p>Shor’s algorithm works by finding a <b>repeat</b>. Let us feed it the pattern <span class="mono">5·x mod 13</span>, first clean, then with the errors from Step 5 mixed in, and look at what the quantum Fourier transform would measure.</p>' +
      '<div class="a2-charts">' +
        '<figure><div id="a2-s6-clean" class="chart" role="img" aria-label="QFT measurement probabilities with no errors: sharp spikes"></div><figcaption id="a2-s6-capl"></figcaption></figure>' +
        '<figure><div id="a2-s6-noisy" class="chart" role="img" aria-label="QFT measurement probabilities with errors: nearly flat"></div><figcaption id="a2-s6-capr"></figcaption></figure>' +
      '</div>' +
      '<p class="a2-small">The grey bar at y = 0 always lights up and carries no information, so ignore it.</p>' +
      '<p class="callout"><b>Honest note:</b> this is an <em>analogy</em>. Nobody knows a way to turn LWE into a hidden-repeat problem that Shor’s algorithm can solve, and years of research have not found one. ' +
      'That is why NIST standardised <b>ML-KEM</b> (from Kyber) as <b>FIPS 203</b> in August 2024.</p>' +
      why('RSA leaks a perfect repeat that a quantum computer can spot. Lattice crypto, with its noise, gives it nothing to lock onto.') +
    '</section>';
  }

  function init() {
    const root = document.getElementById('act2-root');
    if (!root) return;
    if (!window.LWE) { root.innerHTML = '<p class="note">Act 2 needs js/lwe.js, which did not load.</p>'; return; }
    root.classList.add('act2');
    root.innerHTML = template();
    // each step is independent; one failing should not take down the others
    [step1, step2, step3, step4, step5, step6].forEach((fn) => {
      try { fn(); } catch (err) { console.error('Act 2 ' + fn.name + ' failed:', err); }
    });
  }

  window.Act2 = { init, state, LatticeView };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
