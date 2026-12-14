/*
 * lattice3d.js — a 3D lattice you can spin (Act 2, "Lock It").
 * Owner: tony-claude. Canvas only, no Plotly, no other libraries.
 * All the maths comes from js/lwe.js (GOOD_BASIS_3D, BAD_BASIS_3D,
 * latticePoints3, shortestVector3, noisyDecode3), so load lwe.js first.
 *
 * Use it:
 *   <script src="js/lwe.js"></script>
 *   <script src="js/lattice3d.js"></script>
 *   <div data-lattice3d></div>            (mounts itself on load)
 * or call Lattice3D.mount(element) yourself. Returns { destroy }.
 *
 * Colours come from the page's CSS variables when they exist
 * (--lock, --break, --ink, --ink-2, --ink-3, --line, --zone, --ok, --bad, --bg),
 * with light-theme fallbacks, so it matches the next/ redesign.
 * Styles are scoped under .l3d.
 */
(function (root) {
  'use strict';

  const CSS = `
.l3d { --l3d-gap: 14px; display: grid; gap: var(--l3d-gap); font-family: var(--body, ui-sans-serif, system-ui, sans-serif); color: var(--ink, #111318); }
.l3d-stage { position: relative; background: var(--zone, #f3f5fa); border-radius: var(--r, 10px); overflow: hidden; }
.l3d-stage canvas { display: block; width: 100%; height: auto; aspect-ratio: 1 / 1; max-height: 560px; cursor: grab; touch-action: pan-y; }
.l3d-stage canvas:active { cursor: grabbing; }
.l3d-stage canvas:focus-visible { outline: 2px solid var(--ink, #111318); outline-offset: -2px; }
.l3d-hint { position: absolute; left: 12px; top: 10px; font-size: 12.5px; color: var(--ink-3, #8a90a0); pointer-events: none; }
.l3d-row { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: flex-end; }
.l3d-label { font-size: 13px; color: var(--ink-3, #8a90a0); margin: 0 0 6px; }
.l3d-seg { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; background: var(--zone, #f3f5fa); border-radius: 999px; }
.l3d-seg button { font: 500 14px/1 var(--body, ui-sans-serif, system-ui, sans-serif); min-height: 38px; min-width: 44px; padding: 0 13px; border: 0; border-radius: 999px; background: transparent; color: var(--ink-2, #5b6170); cursor: pointer; font-variant-numeric: tabular-nums; }
.l3d-seg button[aria-pressed="true"] { background: var(--bg, #fff); color: var(--ink, #111318); box-shadow: 0 1px 2px rgba(17,19,24,.12), 0 0 0 1px rgba(17,19,24,.06); }
.l3d-btn { font: 600 14.5px/1 var(--body, ui-sans-serif, system-ui, sans-serif); min-height: 44px; padding: 0 18px; border-radius: 999px; border: 1px solid var(--lock, #1f45d6); background: transparent; color: var(--lock, #1f45d6); cursor: pointer; }
.l3d-btn[aria-pressed="true"] { background: var(--lock, #1f45d6); color: #fff; }
.l3d-read { display: flex; flex-wrap: wrap; gap: 8px 26px; margin: 0; }
.l3d-read div { display: grid; }
.l3d-read b { font: 600 clamp(20px, 2.6vw, 28px)/1.1 var(--head, ui-sans-serif, system-ui, sans-serif); font-variant-numeric: tabular-nums; }
.l3d-read span { font-size: 12.5px; color: var(--ink-3, #8a90a0); }
.l3d-note { font-size: 14px; color: var(--ink-2, #5b6170); margin: 0; max-width: 62ch; line-height: 1.5; }
.l3d-ok { color: var(--ok, #12804b); }
.l3d-bad { color: var(--bad, #c62828); }
`;

  function injectCSS() {
    if (document.getElementById('l3d-css')) return;
    const s = document.createElement('style');
    s.id = 'l3d-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  const NOISES = [0, 0.5, 1, 1.5, 2];
  const SAMPLES = 40;
  const RADIUS = 9.5; // show lattice points within this distance of the origin

  function mount(el, opts) {
    const LWE = root.LWE;
    if (!LWE || !LWE.latticePoints3) { el.textContent = 'The 3D lattice needs js/lwe.js loaded first.'; return { destroy() {} }; }
    injectCSS();
    const o = Object.assign({ basis: 'good', noise: 0, showShortest: false }, opts || {});
    const reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

    el.classList.add('l3d');
    el.innerHTML = `
      <div class="l3d-stage">
        <canvas tabindex="0" role="img"></canvas>
        <div class="l3d-hint">Drag to turn it. Arrow keys work too.</div>
      </div>
      <div class="l3d-row">
        <div><p class="l3d-label">Describe the lattice with</p><div class="l3d-seg" data-k="basis"></div></div>
        <div><button type="button" class="l3d-btn" data-k="sv" aria-pressed="false">Show the shortest vector</button></div>
      </div>
      <div class="l3d-row">
        <div><p class="l3d-label">Error added to each point (each coordinate)</p><div class="l3d-seg" data-k="noise"></div></div>
      </div>
      <div class="l3d-read" aria-live="polite"></div>
      <p class="l3d-note"></p>`;
    const canvas = el.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const readEl = el.querySelector('.l3d-read');
    const noteEl = el.querySelector('.l3d-note');
    const svBtn = el.querySelector('[data-k="sv"]');

    // --- maths (all from lwe.js) ---
    const bases = { good: LWE.GOOD_BASIS_3D, bad: LWE.BAD_BASIS_3D };
    const points = LWE.latticePoints3(LWE.GOOD_BASIS_3D, RADIUS).map((q) => q.p); // same set for both bases
    const sv = LWE.shortestVector3(LWE.BAD_BASIS_3D); // found from the bad basis too: same answer
    const len = (v) => Math.hypot(v[0], v[1], v[2]);
    let decode = null;
    function recompute() {
      decode = o.noise > 0 ? LWE.noisyDecode3({ basis: bases[o.basis], noise: o.noise, count: SAMPLES, seed: 5 }) : null;
    }

    // --- segmented controls ---
    function seg(key, items, onPick) {
      const box = el.querySelector(`.l3d-seg[data-k="${key}"]`);
      box.setAttribute('role', 'group');
      items.forEach(([value, label]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.dataset.v = value;
        b.addEventListener('click', () => { onPick(value); sync(); });
        box.appendChild(b);
      });
      return () => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(o[key]))));
    }
    const syncBasis = seg('basis', [['good', 'Good basis'], ['bad', 'Bad basis']], (v) => { o.basis = v; recompute(); zoomTo(); });
    const syncNoise = seg('noise', NOISES.map((n) => [String(n), n === 0 ? 'None' : '±' + n]), (v) => { o.noise = Number(v); recompute(); });
    // seg compares String(o[key]) with dataset values
    svBtn.addEventListener('click', () => { o.showShortest = !o.showShortest; sync(); });

    function sync() {
      syncBasis(); syncNoise();
      svBtn.setAttribute('aria-pressed', String(o.showShortest));
      const B = bases[o.basis];
      const longest = Math.max(...B.map(len)), shortest = Math.min(...B.map(len));
      let html = `<div><b>${shortest.toFixed(1)} to ${longest.toFixed(1)}</b><span>length of the 3 basis arrows</span></div>`;
      html += `<div><b>${sv.length.toFixed(2)}</b><span>shortest vector in the lattice</span></div>`;
      if (decode) {
        const cls = decode.correct === decode.total ? 'l3d-ok' : (decode.correct < decode.total / 2 ? 'l3d-bad' : '');
        html += `<div><b class="${cls}">${decode.correct} of ${decode.total}</b><span>noisy points rounded back to the right point</span></div>`;
      }
      readEl.innerHTML = html;

      let note;
      if (!decode) {
        note = o.basis === 'good'
          ? 'The same points can be described by many sets of three arrows. These arrows are short and nearly at right angles: a good basis.'
          : 'Same points, different arrows. These are long and point in almost the same direction: a bad basis. The public key of a lattice scheme only gives out a description like this.';
      } else {
        note = o.basis === 'good'
          ? 'Each ring is a lattice point nudged by a small error. With the good basis, simple rounding finds the right point (green line) almost every time, until the error gets large.'
          : 'Same lattice, same errors. With the bad basis, the same rounding trick lands on a wrong point (red line) much more often. Finding the right point now means searching, and that search grows very fast with the number of dimensions.';
      }
      noteEl.textContent = note + ' This toy has 3 dimensions. ML-KEM-768 works in 768, where no known algorithm, classical or quantum, finds short or closest vectors efficiently.';
      canvas.setAttribute('aria-label', `A 3D lattice of ${points.length} points, drawn with the ${o.basis} basis` +
        (decode ? `. With error ±${o.noise}, rounding recovers ${decode.correct} of ${decode.total} points.` : '.'));
      draw();
    }

    // --- 3D view ---
    let yaw = 0.6, pitch = -0.35, W = 0, H = 0, dpr = 1;
    // half-width of the scene in lattice units: fit the point cloud, or the long bad arrows (about 18)
    const fitView = () => Math.max(RADIUS * 1.25, ...bases[o.basis].map(len)) * 1.28;
    let view = fitView(), zoomRaf = 0;
    function zoomTo() {
      const from = (view > 0 && isFinite(view)) ? view : fitView(), to = fitView(), t0 = performance.now(), ms = reduced ? 0 : 450;
      cancelAnimationFrame(zoomRaf);
      const step = () => {
        // use performance.now(), not the rAF timestamp: on a busy page that can lag t0 and push k far below 0
        const k = ms ? Math.max(0, Math.min(1, (performance.now() - t0) / ms)) : 1, e = 1 - Math.pow(1 - k, 3);
        view = from + (to - from) * e;
        if (!(view > 0) || !isFinite(view)) view = to;
        if (k < 1) zoomRaf = requestAnimationFrame(step); // schedule first, so one bad frame can't stop the tween
        draw();
      };
      zoomRaf = requestAnimationFrame(step);
    }

    function colors() {
      const cs = getComputedStyle(el);
      const v = (n, f) => (cs.getPropertyValue(n).trim() || f);
      return { lock: v('--lock', '#1f45d6'), brk: v('--break', '#d9401e'), ink: v('--ink', '#111318'), ink2: v('--ink-2', '#5b6170'),
        ink3: v('--ink-3', '#8a90a0'), line: v('--line', '#e3e6ee'), ok: v('--ok', '#12804b'), bad: v('--bad', '#c62828') };
    }
    let C = null, monoFam = '';

    function project(p) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = p[0] * cy - p[2] * sy, z1 = p[0] * sy + p[2] * cy;
      const y2 = p[1] * cp - z1 * sp, z2 = p[1] * sp + z1 * cp;
      const camera = view * 5, s = camera / Math.max(camera * 0.2, camera - z2);
      const scale = Math.min(W, H) / 2 / view;
      return { x: W / 2 + x1 * s * scale, y: H / 2 - y2 * s * scale, z: z2, s };
    }

    function arrow(from, to, color, width, label) {
      const a = project(from), b = project(to);
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const ang = Math.atan2(b.y - a.y, b.x - a.x), h = 6 + width * 2;
      ctx.beginPath(); ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - h * Math.cos(ang - 0.4), b.y - h * Math.sin(ang - 0.4));
      ctx.lineTo(b.x - h * Math.cos(ang + 0.4), b.y - h * Math.sin(ang + 0.4));
      ctx.closePath(); ctx.fill();
      if (label) {
        if (!monoFam) monoFam = getComputedStyle(el).getPropertyValue('--mono') || 'ui-monospace, monospace';
        ctx.font = `600 ${Math.max(12, Math.round(W / 46))}px ${monoFam}`;
        ctx.fillText(label, b.x + 7, b.y - 7);
      }
    }

    function draw() {
      if (!W) return;
      C = C || colors();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // faint axes through the origin for depth
      ctx.globalAlpha = 0.55;
      for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        const a = project(ax.map((x) => -x * RADIUS)), b = project(ax.map((x) => x * RADIUS));
        ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // lattice points, far ones first
      const pr = points.map((p) => ({ p, q: project(p) })).sort((a, b) => a.q.z - b.q.z);
      const base = Math.max(2.2, W / 150);
      for (const { p, q } of pr) {
        const depth = (q.z + RADIUS) / (2 * RADIUS); // 0 far .. 1 near
        const isOrigin = !p[0] && !p[1] && !p[2];
        ctx.globalAlpha = decode ? 0.18 + 0.25 * depth : 0.3 + 0.6 * depth;
        ctx.fillStyle = isOrigin ? C.ink : C.lock;
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(0.5, base * q.s * (isOrigin ? 1.5 : 1)), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // noisy samples: ring at the noisy point, line to the rounded guess
      if (decode) {
        for (const smp of decode.samples) {
          const n = project(smp.noisy), g = project(smp.guess);
          ctx.strokeStyle = smp.ok ? C.ok : C.bad; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(g.x, g.y); ctx.stroke();
          ctx.beginPath(); ctx.arc(n.x, n.y, Math.max(0.5, base * 1.4 * n.s), 0, Math.PI * 2); ctx.stroke();
        }
      }

      // basis arrows
      const B = bases[o.basis];
      B.forEach((b, i) => arrow([0, 0, 0], b, C.ink, 2.2, 'b' + (i + 1)));

      // shortest vector
      if (o.showShortest) arrow([0, 0, 0], sv.vector, C.brk, 3.5, 'shortest');
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      W = rect.width; H = rect.height || rect.width;
      dpr = Math.min(root.devicePixelRatio || 1, 2);
      if (W * H * dpr * dpr > 2.4e6) dpr = Math.max(1, Math.sqrt(2.4e6 / (W * H)));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      C = null; draw();
    }
    const ro = root.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas); else root.addEventListener('resize', resize);

    // --- interaction: drag (mouse: both axes; touch: sideways only, so the page still scrolls) ---
    let drag = null, idle = 0;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, type: e.pointerType }; idle = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      yaw += (e.clientX - drag.x) * 0.01;
      if (drag.type === 'mouse' || drag.type === 'pen') pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.01));
      drag.x = e.clientX; drag.y = e.clientY; draw();
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
      if (!k) return;
      e.preventDefault(); idle = 0; yaw += k[0]; pitch = Math.max(-1.4, Math.min(1.4, pitch + k[1])); draw();
    });

    // --- gentle spin, only while on screen, not while dragging, never with reduced motion ---
    let visible = true, raf = 0, last = 0;
    const io = root.IntersectionObserver ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) loop(); }) : null;
    if (io) io.observe(canvas);
    function loop(t) {
      cancelAnimationFrame(raf);
      if (reduced || !visible) return;
      raf = requestAnimationFrame((now) => {
        const dt = last ? Math.max(0, Math.min(now - last, 50)) : 16; last = now;
        idle += dt;
        loop(); // schedule first, so one bad frame can't stop the spin
        if (!drag && idle > 2500) { yaw += dt * 0.00025; draw(); }
      });
    }

    recompute(); sync(); resize(); loop();
    return {
      destroy() { cancelAnimationFrame(raf); if (ro) ro.disconnect(); if (io) io.disconnect(); el.innerHTML = ''; el.classList.remove('l3d'); },
    };
  }

  function autoMount() {
    document.querySelectorAll('[data-lattice3d]').forEach((el) => { if (!el.dataset.l3dMounted) { el.dataset.l3dMounted = '1'; mount(el); } });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
    else autoMount();
  }
  root.Lattice3D = { mount };
})(typeof self !== 'undefined' ? self : this);
