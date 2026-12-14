/*
 * act2.js — Act 2 "Lock it" (redesign).
 *
 * Renders an act header and one scrollytelling block into #act2-root.
 * The sticky stage on the left is ONE canvas lattice view that changes per
 * step with smooth tweens; on the last step it cross-fades into two bar charts.
 *
 *   1 lattice  draggable basis arrows, dots re-flow
 *   2 basis    good vs bad basis of the same lattice (arrows morph, dots still)
 *   3 svp      shortest vector + brute-force cost by dimension
 *   4 cvp      closest-point game, both bases scored on every target
 *   5 lwe      noisy lattice points, equation table, animated attack
 *   6 shor     QFT histogram with and without noise (an analogy)
 *
 * All maths comes from ../js/lwe.js (global LWE). Helpers from js/ui.js (UI).
 * Plain IIFE; exposes window.Act2 = { state } for tests.
 */
(function () {
  'use strict';

  /* ================================================================== */
  /* 0. Small helpers                                                    */
  /* ================================================================== */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const det2 = (B) => B[0][0] * B[1][1] - B[0][1] * B[1][0];
  const len = (v) => Math.hypot(v[0], v[1]);
  const copyB = (B) => [B[0].slice(), B[1].slice()];
  const lerpB = (A, B, t) => [[lerp(A[0][0], B[0][0], t), lerp(A[0][1], B[0][1], t)], [lerp(A[1][0], B[1][0], t), lerp(A[1][1], B[1][1], t)]];
  const sameP = (p, q) => p[0] === q[0] && p[1] === q[1];
  const vec = (v) => '(' + v.map((x) => String(x).replace('-', '−')).join(', ') + ')';
  const now = () => performance.now();

  const DIMS = [2, 3, 5, 10, 50, 100, 256, 512];   // step 3 slider stops
  const LG5 = Math.log10(5);                        // brute force: 5 choices per direction
  const SEC_PER_YEAR = 3.156e7;
  const UNIVERSE_YEARS = 1.38e10;
  const SEED = 42;                                  // LWE demo seed (repeatable)

  /** "a × 10^k" from a base-10 logarithm (5^512 overflows a double, so we never form it). */
  function sci(lg) {
    if (lg < 6) return UI.fmt(Math.pow(10, lg));
    let k = Math.floor(lg), m = Math.pow(10, lg - k);
    if (m >= 9.95) { m = 1; k += 1; }
    return m.toFixed(1) + '&thinsp;×&thinsp;10<sup>' + k + '</sup>';
  }

  /** Human time from log10(seconds): returns [value html, unit text]. */
  function timeText(lgSec) {
    const per = 'at a billion checks a second';
    if (lgSec < -3) return ['instant', per];
    const s = Math.pow(10, lgSec);
    if (s < 1) return [s.toFixed(2) + ' s', per];
    if (s < 60) return [Math.round(s) + ' s', per];
    if (s < 3600) return [Math.round(s / 60) + ' min', per];
    if (s < 86400) return [Math.round(s / 3600) + ' hours', per];
    if (s < SEC_PER_YEAR) return [Math.round(s / 86400) + ' days', per];
    const lgY = lgSec - Math.log10(SEC_PER_YEAR);
    const lgU = Math.log10(UNIVERSE_YEARS);
    if (lgY < lgU) return [sci(lgY) + ' years', per];
    return [sci(lgY - lgU) + '×', 'the age of the universe, ' + per];
  }

  /* ================================================================== */
  /* 1. Markup                                                           */
  /* ================================================================== */

  const slider = (id, min, max, val, label) =>
    '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="1" value="' + val + '" aria-label="' + label + '">';

  function template(st) {
    const tag = (i) => '<span class="num-tag">' + i + ' / 6</span>';
    return '' +
      '<header class="act-head">' +
        '<p class="kicker lock">Act 2</p>' +
        '<h2>A lock made of noise</h2>' +
        '<p class="lede">The new standard hides its secret in a grid of points, then blurs it with small errors that no known algorithm, quantum or classical, can see through.</p>' +
      '</header>' +
      '<div class="scrolly">' +
        '<div class="scrolly-vis"><div class="stage a2-stage">' +
          '<canvas class="a2-lat" role="img" tabindex="0" aria-label="Lattice of dots with two basis arrows"></canvas>' +
          '<div class="a2-charts" aria-hidden="true">' +
            '<div class="a2-chart"><p class="a2-chart-h"><b>No noise</b> · the pattern repeats, so the QFT shows spikes</p><div class="a2-cv"><canvas class="a2-c-clean"></canvas></div></div>' +
            '<div class="a2-chart"><p class="a2-chart-h"><b class="lock">Noise ±<span class="num a2-nz">' + st.noise + '</span></b> · no clean repeat, the spikes melt</p><div class="a2-cv"><canvas class="a2-c-noisy"></canvas></div></div>' +
          '</div>' +
          '<div class="cap"><span class="a2-cap-l"></span><span class="a2-cap-r num"></span></div>' +
        '</div></div>' +

        '<div class="scrolly-steps">' +

          // 1 — lattice
          '<section class="step" data-step="lattice">' + tag(1) +
            '<h3>A grid of points</h3>' +
            '<p>A lattice is every point you reach by stepping along two arrows a whole number of times, forwards or back.</p>' +
            '<p class="small">Drag the arrow tips to build your own. They snap to whole numbers.</p>' +
            '<p class="a2-line num a2-s1-read"></p>' +
            '<p class="small a2-warn" hidden>Those arrows lie on one line, so they make a row, not a grid.</p>' +
            '<div class="actions"><button type="button" class="link a2-reset">Reset</button></div>' +
          '</section>' +

          // 2 — basis
          '<section class="step" data-step="basis">' + tag(2) +
            '<h3>Good key, bad key</h3>' +
            '<p>Very different pairs of arrows can describe exactly the same dots.</p>' +
            '<div class="a2-seg-basis"></div>' +
            '<div class="readout a2-s2-read"></div>' +
            '<p>The <b class="lock">good basis</b> is short and square. The bad one is long and thin, and rounding with it goes wrong.</p>' +
            '<p class="small">Older lattice schemes used the good basis as the secret key. In LWE (step 5) the secret is a short vector instead, but the hard problem is the same.</p>' +
            '<details class="more"><summary>How can both make the same dots?</summary><div>' +
              '<p>The long arrows are whole-number mixes of the short ones: 7b₁ + 5b₂ and 4b₁ + 3b₂. That mix has determinant 1, so it can be undone, and both tiles have the same area.</p>' +
            '</div></details>' +
          '</section>' +

          // 3 — shortest vector
          '<section class="step" data-step="svp">' + tag(3) +
            '<h3>Shortest vector</h3>' +
            '<p>Find the shortest step between two dots. In two dimensions you can see it at a glance.</p>' +
            '<div class="actions"><button type="button" class="btn lock a2-find">Find the shortest vector</button></div>' +
            '<p class="a2-line a2-s3-found" aria-live="polite"></p>' +
            '<div class="field"><p class="seg-label">Real keys live in hundreds of dimensions</p>' +
              slider('a2-dim', 0, DIMS.length - 1, st.dimIdx, 'Lattice dimension') +
              '<p class="a2-line num a2-dim-l"></p></div>' +
            '<div class="readout a2-s3-read"></div>' +
            '<p class="small">A rough illustration: brute force with five choices per direction.</p>' +
            '<details class="more"><summary>Is there a faster way?</summary><div>' +
              '<p>Clever algorithms (sieving, BKZ) beat brute force by a lot, but their best known running time still grows exponentially with the dimension. No known quantum algorithm changes that.</p>' +
            '</div></details>' +
          '</section>' +

          // 4 — closest point
          '<section class="step" data-step="cvp">' + tag(4) +
            '<h3>Closest point game</h3>' +
            '<p>Tap the grid to drop a point. Each key rounds it to a dot; the right answer is the closest dot.</p>' +
            '<div class="actions"><button type="button" class="btn lock a2-drop">Drop 20 targets</button><button type="button" class="link a2-clear">Clear</button></div>' +
            '<div class="field"><p class="seg-label">Show the rounding of</p><div class="a2-seg-cvp"></div></div>' +
            '<p class="a2-score" aria-live="polite"></p>' +
            '<p>A noisy point is a lattice point pushed slightly off. Finding where it came from is this game: easy with the good key, hard with the bad one.</p>' +
            '<details class="more"><summary>How does a key round?</summary><div>' +
              '<p>Write the point as a mix of the two arrows, then round each amount to a whole number (Babai’s rounding). Short, square arrows keep the error small; long, thin arrows blow it up.</p>' +
            '</div></details>' +
          '</section>' +

          // 5 — LWE
          '<section class="step" data-step="lwe">' + tag(5) +
            '<h3>Learning with errors</h3>' +
            '<p>Publish equations about a secret, each nudged by a tiny error. Without the errors, school algebra finds the secret.</p>' +
            '<div class="field"><p class="seg-label">Noise ±<span class="num a2-nz">' + st.noise + '</span></p>' +
              slider('a2-noise', 0, 5, st.noise, 'Noise level') + '</div>' +
            '<p class="small a2-legend">Each row: a₁s₁ + a₂s₂ + a₃s₃ + a₄s₄ + e = b (mod 97)</p>' +
            '<div class="tbl-wrap a2-eq"><table><thead><tr>' +
              '<th class="n">a₁</th><th class="n">a₂</th><th class="n">a₃</th><th class="n">a₄</th><th class="n">b</th><th class="n a2-e">e</th><th class="a2-chk"><span class="a2-sr">check</span></th>' +
            '</tr></thead><tbody></tbody></table></div>' +
            '<div class="actions"><button type="button" class="btn lock a2-attack">Attack</button><button type="button" class="link a2-show-e">Show the errors</button></div>' +
            '<p class="a2-result" aria-live="polite"></p>' +
            '<details class="more"><summary>Can the owner still decrypt?</summary><div>' +
              '<p>Encrypt one bit by adding up a random set of the public rows. The owner, who knows the secret, removes it and sees if what’s left is near 0 or near 48.</p>' +
              '<div class="a2-seg-bit"></div>' +
              '<p class="a2-dec"></p>' +
            '</div></details>' +
          '</section>' +

          // 6 — Shor
          '<section class="step" data-step="shor">' + tag(6) +
            '<h3>Shor tries again</h3>' +
            '<p>Shor’s algorithm wins by interference: waves line up only where a pattern repeats. Noise blurs the repeat, so the spikes fade as the errors grow.</p>' +
            '<div class="field"><p class="seg-label">Noise ±<span class="num a2-nz">' + st.noise + '</span></p>' +
              slider('a2-noise2', 0, 5, st.noise, 'Noise level') + '</div>' +
            '<div class="readout a2-s6-read"></div>' +
            '<p class="small">An analogy, not a real attack. Nobody knows a way to turn LWE into a hidden-period problem that Shor’s algorithm can solve. That is why ML-KEM (from Kyber), NIST standard FIPS 203 since August 2024, is believed safe, though not proven safe.</p>' +
            '<details class="more"><summary>Why is the first bar grey?</summary><div>' +
              '<p>The bar at y = 0 always lights up whatever the function, so it carries no information.</p>' +
            '</div></details>' +
          '</section>' +

        '</div>' +
      '</div>';
  }

  /* ================================================================== */
  /* 2. Boot                                                             */
  /* ================================================================== */

  function init() {
    const root = document.getElementById('act2-root');
    if (!root || !window.LWE || !window.UI || root.dataset.ready) return;
    root.dataset.ready = '1';

    const L = window.LWE;
    const GOOD = L.GOOD_BASIS, BAD = L.BAD_BASIS;

    /* ---------------- state (what the user chose) ---------------- */
    const state = {
      step: 'lattice',
      userBasis: copyB(GOOD),   // step 1, draggable
      basisMode: 'good',        // step 2
      svpFound: false,          // step 3
      dimIdx: DIMS.length - 1,  // step 3, starts at 512
      targets: [],              // step 4: {p, t0, good, bad, truth, goodOK, badOK}
      cvpShow: 'bad',           // step 4: which basis's lines are drawn
      noise: 2,                 // steps 5 and 6 (synced)
      showErrors: false,        // step 5
      attack: null,             // step 5: last attack result
      bit: 1,                   // step 5 details
    };
    window.Act2 = { state };

    root.innerHTML = template(state);
    const el = {
      stage: $('.a2-stage', root), lat: $('.a2-lat', root), charts: $('.a2-charts', root),
      capL: $('.a2-cap-l', root), capR: $('.a2-cap-r', root),
      s1read: $('.a2-s1-read', root), warn: $('.a2-warn', root),
      s2read: $('.a2-s2-read', root), s3found: $('.a2-s3-found', root), s3read: $('.a2-s3-read', root),
      dim: $('#a2-dim', root), dimL: $('.a2-dim-l', root), find: $('.a2-find', root),
      score: $('.a2-score', root), noise: $('#a2-noise', root), noise2: $('#a2-noise2', root),
      eq: $('.a2-eq', root), tbody: $('.a2-eq tbody', root), result: $('.a2-result', root),
      showE: $('.a2-show-e', root), attackBtn: $('.a2-attack', root), dec: $('.a2-dec', root),
      s6read: $('.a2-s6-read', root),
    };

    /* ---------------- colours (canvas needs real values) ---------------- */
    const C = {
      ink: UI.css('--ink'), ink2: UI.css('--ink-2'), ink3: UI.css('--ink-3'), line: UI.css('--line'),
      lock: UI.css('--lock'), wash: UI.css('--lock-wash'), bad: UI.css('--bad'), zone: UI.css('--zone'),
      mono: UI.css('--mono'), body: UI.css('--body'),
    };

    /* ---------------- view (what is drawn; tweened) ---------------- */
    // Layer opacities per step. Each is tweened, so steps cross-fade.
    const LAYERS = {
      lattice: { grid: 1, cell: 0.7, dots: 1, arrows: 1, svp: 0, cvp: 0, lwe: 0 },
      basis:   { grid: 0, cell: 1, dots: 1, arrows: 1, svp: 0, cvp: 0, lwe: 0 },
      svp:     { grid: 0, cell: 0, dots: 1, arrows: 0, svp: 1, cvp: 0, lwe: 0 },
      cvp:     { grid: 0, cell: 0, dots: 1, arrows: 0, svp: 0, cvp: 1, lwe: 0 },
      lwe:     { grid: 0, cell: 0, dots: 0, arrows: 0, svp: 0, cvp: 0, lwe: 1 },
      shor:    { grid: 0, cell: 0, dots: 0, arrows: 0, svp: 0, cvp: 0, lwe: 0 },
    };
    const V = {
      cam: regionFor('lattice'),          // visible world region {x0,x1,y0,y1}
      dotB: copyB(GOOD),                  // basis that generates the dots
      arrowB: copyB(GOOD),                // basis the arrows show
      layer: Object.assign({}, LAYERS.lattice),
      cvpMix: 1,                          // 0 = good-key lines, 1 = bad-key lines
      noise: state.noise,                 // displayed noise (tweened)
      introT0: null,                      // when the dots started fading in
      svpT0: -Infinity,                   // when the shortest vector was found
      hoverTip: -1, dragTip: -1,
      T: { s: 1, ox: 0, oy: 0, w: 1, h: 1 }, // last world->screen transform
    };

    /* ---------------- tweens that can be superseded ---------------- */
    const tokens = {};
    function anim(key, ms, ease, update) {
      const tok = (tokens[key] = (tokens[key] || 0) + 1);
      return UI.tween({ ms, ease, update: (t) => { if (tokens[key] !== tok) return; update(t); cv.draw(); } })
        .then(() => tokens[key] === tok);
    }

    /* ---------------- camera ---------------- */
    function bbox(pts, pad) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
    }
    /** World region each step must show. The bad basis needs a big one. */
    function regionFor(step) {
      if (step === 'lattice') {
        const B = (state && state.userBasis) || GOOD, s = [B[0][0] + B[1][0], B[0][1] + B[1][1]];
        return bbox([[-7, -7], [7, 7], B[0], B[1], s], 1.5);
      }
      if (step === 'basis') return bbox([[-3, -3], [0, 0], BAD[0], BAD[1], [BAD[0][0] + BAD[1][0], BAD[0][1] + BAD[1][1]]], 1.5);
      if (step === 'svp') return { x0: -6.5, x1: 6.5, y0: -6.5, y1: 6.5 };
      if (step === 'cvp') return { x0: -8.5, x1: 8.5, y0: -8.5, y1: 8.5 };
      return { x0: -10.5, x1: 10.5, y0: -10.5, y1: 10.5 };
    }
    function moveCamera(step, ms) {
      const from = Object.assign({}, V.cam), to = regionFor(step);
      anim('cam', ms == null ? 900 : ms, UI.ease.inOut, (t) => {
        V.cam = { x0: lerp(from.x0, to.x0, t), x1: lerp(from.x1, to.x1, t), y0: lerp(from.y0, to.y0, t), y1: lerp(from.y1, to.y1, t) };
      });
    }
    /** Fit the camera region into the canvas, leaving room for the caption. */
    function fit(w, h) {
      const px = 18, pt = 18, pb = 40;
      const r = V.cam, rw = r.x1 - r.x0, rh = r.y1 - r.y0;
      const s = Math.min((w - 2 * px) / rw, (h - pt - pb) / rh);
      const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      V.T = { s, ox: w / 2 - cx * s, oy: pt + (h - pt - pb) / 2 + cy * s, w, h };
    }
    const toS = (p) => [V.T.ox + p[0] * V.T.s, V.T.oy - p[1] * V.T.s];
    const toW = (x, y) => [(x - V.T.ox) / V.T.s, (V.T.oy - y) / V.T.s];
    function eventWorld(ev) {
      const r = el.lat.getBoundingClientRect();
      return toW(ev.clientX - r.left, ev.clientY - r.top);
    }

    /* ---------------- drawing primitives ---------------- */
    function arrow(ctx, a, b, color, width, alpha) {
      const A = toS(a), B = toS(b);
      const ang = Math.atan2(B[1] - A[1], B[0] - A[0]), head = 9, L2 = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L2 < 1) return;
      ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      const hb = Math.min(head, L2 * 0.5);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0] - Math.cos(ang) * hb * 0.7, B[1] - Math.sin(ang) * hb * 0.7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(B[0], B[1]);
      ctx.lineTo(B[0] - hb * Math.cos(ang - 0.38), B[1] - hb * Math.sin(ang - 0.38));
      ctx.lineTo(B[0] - hb * Math.cos(ang + 0.38), B[1] - hb * Math.sin(ang + 0.38));
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
    /** Text label just past the tip of a vector, in clear space. */
    function tipLabel(ctx, v, text, color, alpha) {
      const S = toS(v), O = toS([0, 0]);
      const d = Math.hypot(S[0] - O[0], S[1] - O[1]) || 1;
      const ux = (S[0] - O[0]) / d, uy = (S[1] - O[1]) / d;
      ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color;
      ctx.font = '600 13px ' + C.mono; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, S[0] + ux * 18, S[1] + uy * 18); ctx.restore();
    }
    function pill(ctx, x, y, text, color) {
      ctx.save(); ctx.font = '600 12.5px ' + C.mono;
      const w = ctx.measureText(text).width + 14, h = 22;
      x = clamp(x, 6 + w / 2, V.T.w - 6 - w / 2); y = clamp(y, 6 + h / 2, V.T.h - 46);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); roundRect(ctx, x - w / 2, y - h / 2, w, h, 11); ctx.fill();
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }
    function roundRect(ctx, x, y, w, h, r) {
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
    }
    /** Visible world box (plus a margin so dots never pop in at the edges). */
    function visibleBox(m) {
      const a = toW(0, V.T.h), b = toW(V.T.w, 0);
      return { xmin: a[0] - m, xmax: b[0] + m, ymin: a[1] - m, ymax: b[1] + m };
    }
    /** Lattice points safely: skips near-flat bases mid-tween (would explode). */
    function safePoints(B, box) {
      const d = Math.abs(det2(B));
      if (d < 0.25) return [];
      if (((box.xmax - box.xmin) * (box.ymax - box.ymin)) / d > 6000) return [];
      return L.latticePoints(B, box);
    }

    /* ---------------- the frame ---------------- */
    function draw(ctx, w, h) {
      fit(w, h);
      const t = now(), Ly = V.layer, s = V.T.s;
      const O = toS([0, 0]);

      // faint axes through the origin (always, very recessive)
      const axA = Math.max(Ly.dots, Ly.lwe);
      if (axA > 0.01) {
        ctx.save(); ctx.globalAlpha = axA; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, Math.round(O[1]) + 0.5); ctx.lineTo(w, Math.round(O[1]) + 0.5);
        ctx.moveTo(Math.round(O[0]) + 0.5, 0); ctx.lineTo(Math.round(O[0]) + 0.5, h); ctx.stroke(); ctx.restore();
      }

      // integer grid: shows where the tips snap (step 1 only)
      if (Ly.grid > 0.01 && s > 9) {
        const box = visibleBox(0);
        ctx.save(); ctx.globalAlpha = Ly.grid * 0.55; ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath();
        for (let x = Math.ceil(box.xmin); x <= box.xmax; x++) { const X = Math.round(toS([x, 0])[0]) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, h); }
        for (let y = Math.ceil(box.ymin); y <= box.ymax; y++) { const Y = Math.round(toS([0, y])[1]) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(w, Y); }
        ctx.stroke(); ctx.restore();
      }

      // fundamental parallelogram of the arrows (the "tile")
      if (Ly.cell > 0.01) {
        const B = V.arrowB, P = [[0, 0], B[0], [B[0][0] + B[1][0], B[0][1] + B[1][1]], B[1]].map(toS);
        ctx.save(); ctx.globalAlpha = Ly.cell;
        ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
        ctx.fillStyle = UI.alpha(C.lock, 0.07); ctx.fill();
        ctx.strokeStyle = UI.alpha(C.lock, 0.35); ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }

      // lattice dots (fade/scale in from the origin outwards on first view)
      if (Ly.dots > 0.01) {
        const pts = safePoints(V.dotB, visibleBox(2));
        const r0 = clamp(s * 0.13, 1.5, 3.4);
        const box = visibleBox(0), maxD = Math.max(Math.abs(box.xmin), Math.abs(box.xmax), Math.abs(box.ymin), Math.abs(box.ymax)) || 1;
        const e = V.introT0 == null ? 0 : (t - V.introT0) / 1100;
        ctx.fillStyle = C.ink;
        for (const p of pts) {
          let a = 1, k = 1;
          if (e < 1) {
            const u = clamp(e * 1.8 - 0.8 * (Math.hypot(p.x, p.y) / maxD), 0, 1), eu = UI.ease.out(u);
            a = eu; k = 0.35 + 0.65 * eu;
          }
          if (a <= 0.01) continue;
          const S = toS([p.x, p.y]);
          ctx.globalAlpha = Ly.dots * a * 0.86;
          ctx.beginPath(); ctx.arc(S[0], S[1], r0 * k, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        // origin: a small ring
        ctx.save(); ctx.globalAlpha = Ly.dots; ctx.strokeStyle = C.ink2; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(O[0], O[1], r0 + 3, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }

      if (Ly.svp > 0.01) drawSVP(ctx, t);
      if (Ly.cvp > 0.01) drawCVP(ctx, t);
      if (Ly.lwe > 0.01) drawLWE(ctx);

      // basis arrows
      if (Ly.arrows > 0.01) {
        const B = V.arrowB;
        arrow(ctx, [0, 0], B[0], C.lock, 2, Ly.arrows);
        arrow(ctx, [0, 0], B[1], C.lock, 2, Ly.arrows);
        tipLabel(ctx, B[0], 'b₁', C.lock, Ly.arrows);
        tipLabel(ctx, B[1], 'b₂', C.lock, Ly.arrows);
        // drag handles in step 1
        if (Ly.grid > 0.01) {
          B.forEach((v, i) => {
            const S = toS(v), hot = V.hoverTip === i || V.dragTip === i;
            ctx.save(); ctx.globalAlpha = Ly.grid;
            if (hot) { ctx.fillStyle = UI.alpha(C.lock, 0.12); ctx.beginPath(); ctx.arc(S[0], S[1], 16, 0, Math.PI * 2); ctx.fill(); }
            ctx.fillStyle = '#fff'; ctx.strokeStyle = C.lock; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(S[0], S[1], hot ? 7 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
          });
        }
      }
    }

    /* step 3: the shortest vector, drawn in and gently pulsing */
    const SV = L.shortestVector(GOOD);
    function drawSVP(ctx, t) {
      if (!state.svpFound) return;
      const a = V.layer.svp;
      const u = UI.reduced ? 1 : UI.ease.out(clamp((t - V.svpT0) / 700, 0, 1));
      const tip = [SV.vector[0] * u, SV.vector[1] * u];
      const S = toS(SV.vector);
      // pulse ring at the tip (continuous, only while this step is shown)
      if (!UI.reduced && u >= 1) {
        const p = ((t - V.svpT0 - 700) % 1800) / 1800;
        ctx.save(); ctx.globalAlpha = a * 0.4 * (1 - p); ctx.strokeStyle = C.lock; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(S[0], S[1], 6 + 16 * UI.ease.out(p), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      // a faint wash ring around the origin with that radius: nothing is closer
      ctx.save(); ctx.globalAlpha = a * u * 0.8; ctx.setLineDash([3, 4]); ctx.strokeStyle = UI.alpha(C.lock, 0.45); ctx.lineWidth = 1;
      const O = toS([0, 0]);
      ctx.beginPath(); ctx.arc(O[0], O[1], SV.length * V.T.s, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      arrow(ctx, [0, 0], tip, C.lock, 2.6, a);
      if (u >= 1) {
        ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.lock;
        ctx.beginPath(); ctx.arc(S[0], S[1], 3.6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.save(); ctx.globalAlpha = a * clamp((t - V.svpT0 - 600) / 300, 0, 1);
        pill(ctx, S[0] + 34, S[1] - 26, 'length ' + SV.length.toFixed(2), C.lock); ctx.restore();
      }
    }

    /* step 4: targets and their rounding lines, for both keys */
    function drawCVP(ctx, t) {
      const a = V.layer.cvp, mix = V.cvpMix;
      for (const T of state.targets) {
        const age = UI.reduced ? 1e9 : t - T.t0;
        if (age < 0) continue;
        const d = UI.ease.out(clamp(age / 380, 0, 1));
        const v = UI.ease.inOut(clamp((age - 220) / 480, 0, 1));
        const P = toS(T.p);
        if (v > 0) {
          if (1 - mix > 0.01) roundLine(ctx, T, T.good, T.goodOK, a * (1 - mix), v);
          if (mix > 0.01) roundLine(ctx, T, T.bad, T.badOK, a * mix, v);
        }
        // the target: a hollow ring that drops in
        ctx.save(); ctx.globalAlpha = a * d; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(P[0], P[1], 4.5 * (1 + 1.3 * (1 - d)), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    }
    function roundLine(ctx, T, guess, ok, alpha, v) {
      const A = toS(T.p), G = toS(guess), E = [lerp(A[0], G[0], v), lerp(A[1], G[1], v)];
      ctx.save(); ctx.globalAlpha = alpha; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      if (ok) {
        ctx.strokeStyle = C.lock;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(E[0], E[1]); ctx.stroke();
        if (v >= 1) { ctx.beginPath(); ctx.arc(G[0], G[1], 5.5, 0, Math.PI * 2); ctx.stroke(); }
      } else {
        // the true closest dot, in quiet grey
        const R = toS(T.truth);
        ctx.strokeStyle = UI.alpha(C.ink3, 0.9); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(lerp(A[0], R[0], v), lerp(A[1], R[1], v)); ctx.stroke();
        // the wrong guess: red dashed
        ctx.strokeStyle = C.bad; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(E[0], E[1]); ctx.stroke();
        ctx.setLineDash([]);
        if (v >= 1) {
          ctx.beginPath(); ctx.moveTo(G[0] - 4, G[1] - 4); ctx.lineTo(G[0] + 4, G[1] + 4); ctx.moveTo(G[0] + 4, G[1] - 4); ctx.lineTo(G[0] - 4, G[1] + 4); ctx.stroke();
        }
      }
      ctx.restore();
    }

    /* step 5: clean lattice points as rings, published points pushed off by noise */
    const LWE_PTS = (function () {
      const pts = L.latticePoints(GOOD, { xmin: -11, xmax: 11, ymin: -11, ymax: 11 })
        .map((p) => [p.x, p.y]).sort((a, b) => len(a) - len(b)).slice(0, 30);
      const r = L.rng(11);
      return pts.map((p) => { const ang = r() * Math.PI * 2, m = 0.35 + 0.65 * r(); return { p, off: [Math.cos(ang) * m, Math.sin(ang) * m] }; });
    })();
    function drawLWE(ctx) {
      const a = V.layer.lwe, k = V.noise / 2;
      ctx.save(); ctx.globalAlpha = a;
      for (const q of LWE_PTS) {
        const R = toS(q.p), N = toS([q.p[0] + q.off[0] * k, q.p[1] + q.off[1] * k]);
        ctx.strokeStyle = C.ink3; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(R[0], R[1], 5.5, 0, Math.PI * 2); ctx.stroke();
        if (Math.hypot(N[0] - R[0], N[1] - R[1]) > 6) {
          ctx.strokeStyle = UI.alpha(C.lock, 0.35); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(R[0], R[1]); ctx.lineTo(N[0], N[1]); ctx.stroke();
        }
        ctx.fillStyle = C.lock;
        ctx.beginPath(); ctx.arc(N[0], N[1], 3.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    const cv = UI.canvas(el.lat, draw);

    /* ---------------- continuous animation (pauses off screen) ---------------- */
    function needsTicker(t) {
      if (UI.reduced) return false;
      if (V.introT0 != null && t - V.introT0 < 1200) return true;
      if (state.step === 'svp' && state.svpFound) return true;
      if (state.step === 'cvp' && state.targets.some((T) => t - T.t0 < 800)) return true;
      return false;
    }
    const ticker = UI.loop(el.stage, (t) => { cv.drawNow(); if (!needsTicker(now())) ticker.stop(); });
    const kick = () => { if (needsTicker(now())) ticker.start(); else cv.draw(); };

    // dots fade in the first time the stage comes into view
    function startIntro() { if (V.introT0 != null) return; V.introT0 = UI.reduced ? -1e9 : now(); kick(); }
    if (window.IntersectionObserver && !UI.reduced) {
      const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { startIntro(); io.disconnect(); } }, { threshold: 0.2 });
      io.observe(el.stage);
    } else startIntro();

    /* ================================================================ */
    /* 3. Step logic                                                     */
    /* ================================================================ */

    /** Tween dots/arrows to a basis. Jumps if the tween would pass through a flat basis. */
    function morphBasis(dotTo, arrowTo, ms) {
      const d0 = copyB(V.dotB), a0 = copyB(V.arrowB);
      const flipD = Math.sign(det2(d0)) !== Math.sign(det2(dotTo));
      if (flipD) { V.dotB = copyB(dotTo); }
      anim('basis', ms, UI.ease.inOut, (t) => {
        if (!flipD) V.dotB = lerpB(d0, dotTo, t);
        V.arrowB = lerpB(a0, arrowTo, t);
      });
    }

    function setLayers(target, ms) {
      const from = Object.assign({}, V.layer);
      anim('layers', ms, UI.ease.inOut, (t) => { for (const k in target) V.layer[k] = lerp(from[k], target[k], t); });
    }

    const CAPS = {
      lattice: ['Drag the tips of b₁ and b₂', ''],
      basis: ['Same dots, two descriptions', 'tile area 10'],
      svp: ['Which dot is closest to the origin?', ''],
      cvp: ['○ target  ·  blue: right  ·  red dashes: wrong guess', ''],
      lwe: ['Rings: the clean lattice  ·  dots: what is published', ''],
      shor: ['Probability of each QFT reading y (Q = 256)', ''],
    };
    function setCap() {
      const c = CAPS[state.step] || ['', ''];
      el.capL.textContent = c[0];
      let r = c[1];
      if (state.step === 'cvp') r = state.cvpShow === 'good' ? 'good key' : 'bad key';
      if (state.step === 'lwe') r = 'noise ±' + state.noise;
      if (state.step === 'svp' && state.svpFound) { el.capL.textContent = 'Dashed circle: no dot is closer to the origin'; r = 'n = 2'; }
      el.capR.textContent = r;
    }

    /** Called by UI.scrolly whenever a new step becomes active. */
    function onStep(name) {
      state.step = name;
      setLayers(LAYERS[name], 700);
      moveCamera(name);
      if (name === 'lattice') morphBasis(state.userBasis, state.userBasis, 700);
      else {
        const arrows = name === 'basis' && state.basisMode === 'bad' ? BAD : GOOD;
        morphBasis(GOOD, arrows, 700);
      }
      el.charts.classList.toggle('is-on', name === 'shor');
      el.lat.style.touchAction = name === 'lattice' ? 'none' : 'manipulation';
      el.lat.style.cursor = name === 'cvp' ? 'crosshair' : '';
      el.lat.setAttribute('aria-label', name === 'cvp' ? 'Lattice: tap to drop a target point' : name === 'lwe' ? 'Lattice points blurred by noise' : 'Lattice of dots');
      if (name === 'shor') refreshCharts(false);
      setCap();
      kick();
    }

    /* ---------- step 1: drag the basis ---------- */
    function renderS1() {
      const B = state.userBasis;
      el.s1read.innerHTML = 'b₁ = ' + vec(B[0]) + ' · b₂ = ' + vec(B[1]) + ' · tile area <b>' + Math.abs(det2(B)) + '</b>';
    }
    function nearestTip(ev) {
      const r = el.lat.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      let best = -1, bd = 26;
      V.arrowB.forEach((v, i) => { const S = toS(v), d = Math.hypot(S[0] - px, S[1] - py); if (d < bd) { bd = d; best = i; } });
      return best;
    }
    function moveTip(i, x, y) {
      const box = visibleBox(-0.6);
      x = clamp(Math.round(x), Math.ceil(Math.max(-12, box.xmin)), Math.floor(Math.min(12, box.xmax)));
      y = clamp(Math.round(y), Math.ceil(Math.max(-12, box.ymin)), Math.floor(Math.min(12, box.ymax)));
      const next = copyB(state.userBasis); next[i] = [x, y];
      if (sameP(next[i], state.userBasis[i])) return;
      if (det2(next) === 0) { el.warn.hidden = false; return; }   // refuse a flat (zero-area) basis
      el.warn.hidden = true;
      state.userBasis = next;
      morphBasis(next, next, 180);
      renderS1();
    }
    el.lat.addEventListener('pointerdown', (ev) => {
      if (state.step === 'lattice') {
        const i = nearestTip(ev);
        if (i < 0) return;
        V.dragTip = i;
        if (el.lat.setPointerCapture) { try { el.lat.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } }
        ev.preventDefault(); cv.draw();
      }
    });
    // a tap (not a scroll gesture) drops a target in the closest point game
    el.lat.addEventListener('click', (ev) => { if (state.step === 'cvp') addTargets([eventWorld(ev)], 0); });
    el.lat.addEventListener('pointermove', (ev) => {
      if (state.step !== 'lattice') return;
      if (V.dragTip < 0) {
        const h = nearestTip(ev);
        if (h !== V.hoverTip) { V.hoverTip = h; el.lat.style.cursor = h >= 0 ? 'grab' : ''; cv.draw(); }
        return;
      }
      el.lat.style.cursor = 'grabbing';
      const p = eventWorld(ev);
      moveTip(V.dragTip, p[0], p[1]);
    });
    const endDrag = () => {
      if (V.dragTip < 0) return;
      V.dragTip = -1; el.lat.style.cursor = '';
      moveCamera('lattice', 600);   // re-frame so the new tile fits
      cv.draw();
    };
    el.lat.addEventListener('pointerup', endDrag);
    el.lat.addEventListener('pointercancel', endDrag);
    el.lat.addEventListener('pointerleave', () => { if (V.hoverTip >= 0 && V.dragTip < 0) { V.hoverTip = -1; cv.draw(); } });
    // keyboard: 1 / 2 picks an arrow, arrow keys move its tip
    let kbTip = 0;
    el.lat.addEventListener('keydown', (ev) => {
      if (state.step !== 'lattice') return;
      if (ev.key === '1' || ev.key === '2') { kbTip = +ev.key - 1; ev.preventDefault(); return; }
      const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
      if (!m) return;
      ev.preventDefault();
      const v = state.userBasis[kbTip];
      moveTip(kbTip, v[0] + m[0], v[1] + m[1]);
      moveCamera('lattice', 400);
    });
    $('.a2-reset', root).addEventListener('click', () => {
      state.userBasis = copyB(GOOD); el.warn.hidden = true; renderS1();
      if (state.step === 'lattice') { morphBasis(GOOD, GOOD, 600); moveCamera('lattice', 700); }
    });
    renderS1();

    /* ---------- step 2: good vs bad basis ---------- */
    function renderS2() {
      const B = state.basisMode === 'good' ? GOOD : BAD;
      el.s2read.innerHTML =
        '<div><b class="num' + (state.basisMode === 'good' ? ' lock' : '') + '">' + len(B[0]).toFixed(2) + '</b><span>length of b₁</span></div>' +
        '<div><b class="num' + (state.basisMode === 'good' ? ' lock' : '') + '">' + len(B[1]).toFixed(2) + '</b><span>length of b₂</span></div>' +
        '<div><b class="num">' + Math.abs(det2(B)) + '</b><span>tile area, same for both</span></div>';
    }
    UI.seg($('.a2-seg-basis', root), [{ value: 'good', label: 'Good basis' }, { value: 'bad', label: 'Bad basis' }], state.basisMode, (v) => {
      state.basisMode = v; renderS2();
      if (state.step === 'basis') morphBasis(GOOD, v === 'bad' ? BAD : GOOD, 950);
    });
    renderS2();

    /* ---------- step 3: shortest vector + dimension ---------- */
    el.find.addEventListener('click', () => {
      state.svpFound = true;
      V.svpT0 = now();
      el.find.disabled = true;
      setCap();
      el.s3found.innerHTML = 'Shortest vector ' + vec(SV.vector) + ', length <b class="num lock">' + SV.length.toFixed(2) + '</b>. Easy, in 2D.';
      kick();
    });
    function renderS3() {
      const n = DIMS[state.dimIdx];
      const lg = n * LG5;                 // log10(5^n), computed directly so 5^512 never overflows
      const tt = timeText(lg - 9);        // 10^9 checks per second
      el.dimL.innerHTML = 'n = <b>' + n + '</b>' + (n === 512 ? ' <span class="lock">· ML-KEM-512 size</span>' : '') + (n === 2 ? ' · the picture' : '');
      el.s3read.innerHTML =
        '<div><b class="num">' + sci(lg) + '</b><span>points to check</span></div>' +
        '<div><b class="num">' + tt[0] + '</b><span>' + tt[1] + '</span></div>';
    }
    el.dim.addEventListener('input', () => { state.dimIdx = +el.dim.value; renderS3(); });
    renderS3();

    /* ---------- step 4: closest point game ---------- */
    let seedCounter = 1;
    function addTargets(points, stagger) {
      const t0 = now();
      points.forEach((p, i) => {
        const good = L.closestPoint(GOOD, p).point, bad = L.closestPoint(BAD, p).point;
        const truth = L.exactClosest(GOOD, p).point;
        state.targets.push({ p, t0: t0 + i * stagger, good, bad, truth, goodOK: sameP(good, truth), badOK: sameP(bad, truth) });
      });
      if (state.targets.length > 200) state.targets.splice(0, state.targets.length - 200);
      renderScore(); kick();
    }
    function renderScore() {
      const n = state.targets.length;
      if (!n) { el.score.innerHTML = '<span class="small">No targets yet.</span>'; return; }
      const g = state.targets.filter((T) => T.goodOK).length, b = state.targets.filter((T) => T.badOK).length;
      el.score.innerHTML = '<span class="lock">Good key:</span> <b class="num">' + g + '</b> of <span class="num">' + n + '</b></span> right' +
        ' <span class="a2-dot">·</span> Bad key: <b class="num">' + b + '</b> of <span class="num">' + n + '</span> right';
    }
    $('.a2-drop', root).addEventListener('click', () => {
      const r = L.rng(1000 + seedCounter++), box = regionFor('cvp'), m = 1.5, pts = [];
      for (let i = 0; i < 20; i++) pts.push([+(lerp(box.x0 + m, box.x1 - m, r())).toFixed(2), +(lerp(box.y0 + m, box.y1 - m, r())).toFixed(2)]);
      addTargets(pts, 70);
    });
    $('.a2-clear', root).addEventListener('click', () => { state.targets = []; renderScore(); cv.draw(); });
    UI.seg($('.a2-seg-cvp', root), [{ value: 'good', label: 'Good key' }, { value: 'bad', label: 'Bad key' }], state.cvpShow, (v) => {
      state.cvpShow = v; setCap();
      const from = V.cvpMix, to = v === 'bad' ? 1 : 0;
      anim('cvpMix', 450, UI.ease.inOut, (t) => { V.cvpMix = lerp(from, to, t); });
    });
    renderScore();

    /* ---------- step 5: learning with errors ---------- */
    let pub = L.makeLWE({ noise: state.noise, seed: SEED });
    let runId = 0;
    function renderTable() {
      el.tbody.innerHTML = pub.A.map((row, i) =>
        '<tr data-i="' + i + '">' + row.map((a) => '<td class="n">' + a + '</td>').join('') +
        '<td class="n a2-b">' + pub.b[i] + '</td><td class="n a2-e">' + (pub.e[i] > 0 ? '+' : '') + String(pub.e[i]).replace('-', '−') + '</td><td class="a2-chk"></td></tr>'
      ).join('');
    }
    function resetAttack() { runId++; state.attack = null; el.result.innerHTML = ''; el.attackBtn.disabled = false; }
    const wait = (ms) => new Promise((res) => setTimeout(res, UI.reduced ? 0 : ms));
    async function runAttack() {
      const id = ++runId;
      el.attackBtn.disabled = true;
      el.result.innerHTML = '';
      const rows = Array.from(el.tbody.querySelectorAll('tr'));
      rows.forEach((tr) => { tr.classList.remove('is-used'); tr.lastChild.textContent = ''; tr.lastChild.className = 'a2-chk'; });
      const res = L.attack(pub);
      // which 4 consecutive rows the solver used (same search as LWE.attack)
      let start = 0;
      for (; start + pub.n <= pub.m; start++) if (L.solveMod(pub.A.slice(start, start + pub.n), pub.b.slice(start, start + pub.n), pub.q)) break;
      el.result.innerHTML = '<span class="small">Solving the first ' + pub.n + ' equations exactly…</span>';
      for (let k = 0; k < pub.n; k++) { if (id !== runId) return; rows[start + k].classList.add('is-used'); await wait(260); }
      if (id !== runId) return;
      const guess = res.guess || [];
      el.result.innerHTML = '<span class="small">Guess s = <span class="num">' + vec(guess) + '</span>. Checking all ' + pub.m + ' rows…</span>';
      await wait(300);
      for (let i = 0; i < pub.m; i++) {
        if (id !== runId) return;
        const lhs = L.mod(pub.A[i].reduce((acc, a, j) => acc + a * guess[j], 0), pub.q);
        const ok = lhs === pub.b[i];
        const cell = rows[i].lastChild;
        cell.textContent = ok ? '✓' : '✕';
        cell.className = 'a2-chk ' + (ok ? 'is-ok' : 'is-bad');
        await wait(110);
      }
      if (id !== runId) return;
      state.attack = res;
      const tail = '<br><span class="small">Guess <span class="num">' + vec(guess) + '</span> · real secret <span class="num">' + vec(pub.s) + '</span></span>';
      el.result.innerHTML = res.matchesSecret
        ? '<span class="status-ok">Secret found</span>' + (state.noise > 0 ? ' <span class="small">(lucky: the rows it used had no error)</span>' : '') + tail
        : '<span class="status-bad">Wrong guess: ' + res.consistent + ' of ' + res.total + ' equations hold</span>' + tail;
      el.attackBtn.disabled = false;
    }
    el.attackBtn.addEventListener('click', runAttack);
    el.showE.addEventListener('click', () => {
      state.showErrors = !state.showErrors;
      el.eq.classList.toggle('show-e', state.showErrors);
      el.showE.textContent = state.showErrors ? 'Hide the errors' : 'Show the errors';
    });
    // one-bit encrypt / decrypt with the owner's secret
    function renderDec() {
      const ct = L.encryptBit(pub, state.bit, 7 + state.bit);
      const d = L.decryptBit(pub.s, pub.q, ct);
      const ok = d.bit === state.bit;
      el.dec.innerHTML = 'Sent <b class="num">' + state.bit + '</b>, leftover <b class="num">' + d.value + '</b> → owner reads <b class="num">' + d.bit + '</b> ' +
        (ok ? '<span class="status-ok">correct</span>' : '<span class="status-bad">wrong</span><br><span class="small">Too much noise: the errors added up past the safety margin. Real schemes pick the noise so this almost never happens.</span>');
    }
    UI.seg($('.a2-seg-bit', root), [{ value: 0, label: 'Bit 0' }, { value: 1, label: 'Bit 1' }], state.bit, (v) => { state.bit = v; renderDec(); });

    /** Noise changed (from either slider): rebuild everything that depends on it. */
    function setNoise(n) {
      if (n === state.noise) return;
      state.noise = n;
      el.noise.value = n; el.noise2.value = n;
      root.querySelectorAll('.a2-nz').forEach((s) => { s.textContent = n; });
      pub = L.makeLWE({ noise: n, seed: SEED });
      resetAttack(); renderTable(); renderDec(); setCap();
      const from = V.noise;
      anim('noise', 450, UI.ease.inOut, (t) => { V.noise = lerp(from, n, t); });
      refreshCharts(true);
    }
    el.noise.addEventListener('input', () => setNoise(+el.noise.value));
    el.noise2.addEventListener('input', () => setNoise(+el.noise2.value));
    renderTable(); renderDec();

    /* ---------- step 6: Shor tries again ---------- */
    const probCache = {};
    const probs = (n) => probCache[n] || (probCache[n] = L.noisyPeriodProbs({ noise: n }).probs);
    const clean = probs(0);
    const yMax = Math.max(...clean) * 1.08;
    const grey = UI.alpha(C.ink3, 0.45);
    const chartOpts = (values, color) => ({
      values, yMax, color, colorOf: (i) => (i === 0 ? grey : color),
      xTicks: [0, 64, 128, 192], pad: { l: 40, r: 8, t: 10, b: 24 },
      yFmt: (v) => v.toFixed(2),
      tip: (i, v) => 'y = ' + i + ' · <b>' + v.toFixed(3) + '</b>' + (i === 0 ? ' · always lit' : ''),
    });
    const chartClean = UI.bars($('.a2-c-clean', root), chartOpts(clean, C.ink));
    const chartNoisy = UI.bars($('.a2-c-noisy', root), chartOpts(probs(state.noise), C.lock));
    function renderS6() {
      const pc = L.peakiness(clean), pn = L.peakiness(probs(state.noise));
      el.s6read.innerHTML =
        '<div><b class="num">' + pc.toFixed(1) + '×</b><span>tallest spike, no noise</span></div>' +
        '<div><b class="num lock">' + pn.toFixed(1) + '×</b><span>with noise ±' + state.noise + '</span></div>';
    }
    function refreshCharts(animate) {
      renderS6();
      chartNoisy.update({ values: probs(state.noise) }, animate && state.step === 'shor');
      chartClean.redraw();
    }
    renderS6();

    /* ---------- scrollytelling ---------- */
    UI.scrolly($('.scrolly', root), onStep);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
