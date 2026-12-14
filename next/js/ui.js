/*
 * ui.js — shared building blocks for the redesign (global window.UI).
 * Plain script, no build step. Load after the maths (shor.js, lwe.js) and
 * before act1.js / act2.js / main.js.
 *
 *   UI.reduced                 true when the user prefers reduced motion
 *   UI.css('--lock')           resolved CSS colour (canvas needs real colours)
 *   UI.alpha(color, a)         hex or rgb colour with alpha, for canvas
 *   UI.ease.out / inOut        easing functions
 *   UI.tween({ms, ease, update})   animate t from 0 to 1, returns a Promise
 *   UI.canvas(el, draw)        crisp (devicePixelRatio) canvas that redraws on resize
 *   UI.loop(el, frame)         rAF loop that only runs while el is on screen
 *   UI.scrolly(root, onStep)   marks the step in the middle of the screen as active
 *   UI.seg(el, items, value, onChange)   segmented control
 *   UI.bars(el, opts)          animated canvas bar chart with hover tooltip
 *   UI.fmt(n)                  1,234 style numbers
 */
(function () {
  'use strict';

  const reduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  function css(name, el) {
    const v = getComputedStyle(el || document.documentElement).getPropertyValue(name).trim();
    return v || '#111318';
  }

  function alpha(color, a) {
    color = color.trim();
    if (color.startsWith('#')) {
      let h = color.slice(1);
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      const n = parseInt(h, 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(',').slice(0, 3).join(','); return 'rgba(' + p + ',' + a + ')'; }
    return color;
  }

  const ease = {
    out: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    linear: (t) => t,
  };

  /** Animate t from 0 to 1. Instant when reduced motion is on. */
  function tween(o) {
    const ms = reduced ? 0 : (o.ms == null ? 600 : o.ms);
    const e = o.ease || ease.out;
    return new Promise((resolve) => {
      if (ms <= 0) { o.update(1); resolve(); return; }
      const t0 = performance.now();
      function tick(now) {
        const t = Math.min(1, (now - t0) / ms);
        o.update(e(t));
        if (t < 1) requestAnimationFrame(tick); else resolve();
      }
      requestAnimationFrame(tick);
    });
  }

  /* One shared IntersectionObserver for every canvas and loop: work only
     happens for things on screen. */
  const seen = new Map();   // element -> callback(visible)
  const vis = window.IntersectionObserver ? new IntersectionObserver((es) => {
    es.forEach((e) => { const cb = seen.get(e.target); if (cb) cb(e.isIntersecting); });
  }, { rootMargin: '100px 0px' }) : null;
  function watch(el, cb) { if (!vis) return; seen.set(el, cb); vis.observe(el); }

  /** Crisp canvas. draw(ctx, w, h) is called on resize and on c.draw().
      Off-screen canvases skip drawing and catch up when they scroll into view. */
  const MAX_PX = 2.4e6;     // cap the backing store (pixels), whatever the DPR
  function canvas(el, draw) {
    const ctx = el.getContext('2d');
    const c = { el, ctx, w: 0, h: 0, draw: null, visible: true };
    let queued = false, dirty = false;
    function size() {
      const r = el.getBoundingClientRect();
      const w = Math.max(1, Math.min(4000, Math.round(r.width)));
      const h = Math.max(1, Math.min(3000, Math.round(r.height)));
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w * h * dpr * dpr > MAX_PX) dpr = Math.max(1, Math.sqrt(MAX_PX / (w * h)));
      if (w === c.w && h === c.h && dpr === c.dpr) return false;
      c.w = w; c.h = h; c.dpr = dpr;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }
    function paint() { dirty = false; if (ctx) { ctx.clearRect(0, 0, c.w, c.h); draw(ctx, c.w, c.h); } }
    c.draw = function () {
      if (!c.visible) { dirty = true; return; }
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; paint(); });
    };
    c.drawNow = function () { if (!c.visible) { dirty = true; return; } paint(); };
    size();
    if (window.ResizeObserver) {
      let pending = false;
      const ro = new ResizeObserver(() => {
        if (pending) return; pending = true;
        requestAnimationFrame(() => { pending = false; if (size()) c.drawNow(); });
      });
      ro.observe(el);
    } else {
      window.addEventListener('resize', () => { if (size()) c.drawNow(); }, { passive: true });
    }
    watch(el, (v) => { c.visible = v; if (v && dirty) c.draw(); });
    paint();
    return c;
  }

  /** rAF loops share one scheduler, and a loop only runs while its element
      is on screen and it is started. */
  const loops = new Set();
  let sched = 0;
  function pump(now) {
    sched = 0;
    loops.forEach((L) => { if (L.on && L.visible) L.frame(now); });
    let any = false;
    loops.forEach((L) => { if (L.on && L.visible) any = true; });
    if (any) sched = requestAnimationFrame(pump);
  }
  function kick() { if (!sched) sched = requestAnimationFrame(pump); }
  function loop(el, frame) {
    const L = { on: false, visible: true, frame };
    loops.add(L);
    watch(el, (v) => { L.visible = v; if (v && L.on) kick(); });
    return {
      start() { if (L.on) return; L.on = true; if (L.visible) kick(); },
      stop() { L.on = false; },
      get running() { return L.on; },
    };
  }

  /** Scrollytelling: the step crossing the middle of the screen becomes active. */
  function scrolly(root, onStep) {
    const steps = Array.from(root.querySelectorAll('.step'));
    let current = null;
    function activate(el) {
      if (el === current) return;
      current = el;
      steps.forEach((s) => s.classList.toggle('is-active', s === el));
      onStep(el.dataset.step, el, steps.indexOf(el));
    }
    if (window.IntersectionObserver) {
      const io = new IntersectionObserver((es) => {
        es.forEach((e) => { if (e.isIntersecting) activate(e.target); });
      }, { rootMargin: (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) ? '-62% 0px -33% 0px' : '-45% 0px -50% 0px' });
      steps.forEach((s) => io.observe(s));
    }
    // interacting with a step also makes it the active one
    steps.forEach((s) => s.addEventListener('pointerdown', () => activate(s)));
    steps.forEach((s) => s.addEventListener('focusin', () => activate(s)));
    if (steps[0]) activate(steps[0]);
    return { activate: (name) => { const s = steps.find((x) => x.dataset.step === name); if (s) activate(s); }, steps };
  }

  /** Segmented control. items: [{value, label}] or plain values. */
  function seg(el, items, value, onChange) {
    el.classList.add('seg');
    el.setAttribute('role', 'group');
    el.innerHTML = items.map((it) => {
      const v = typeof it === 'object' ? it.value : it;
      const l = typeof it === 'object' ? it.label : it;
      return '<button type="button" data-v="' + v + '" aria-pressed="' + (String(v) === String(value)) + '">' + l + '</button>';
    }).join('');
    const api = {
      value,
      set(v, silent) {
        api.value = v;
        el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
        if (!silent) onChange(v);
      },
    };
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      const raw = b.dataset.v;
      api.set(isNaN(+raw) ? raw : +raw);
    });
    return api;
  }

  const fmt = (n, d) => (d == null ? Math.round(n).toLocaleString('en-US') : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));

  /**
   * Animated bar chart on canvas.
   * opts: {
   *   values: number[], color: css colour, colorOf(i, v) -> colour (optional),
   *   yMax (optional), xTicks: [i...], xLabel, yLabel,
   *   guides: [{x, label}]  dashed vertical reference lines,
   *   marks: [{x, label, color}]  highlighted bar with a label above it,
   *   tip(i, v) -> html string for the hover tooltip,
   *   pad: {l, r, t, b}
   * }
   * chart.update(newOpts, animate=true) morphs the bars to the new values.
   */
  function bars(el, opts) {
    const wrap = el.parentElement;
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    const tip = document.createElement('div');
    tip.className = 'tip';
    wrap.appendChild(tip);

    let o = Object.assign({ values: [], pad: { l: 44, r: 12, t: 26, b: 34 } }, opts);
    let shown = o.values.slice();
    let hover = -1;

    const c = canvas(el, (ctx, w, h) => {
      const p = o.pad, n = shown.length || 1;
      const pw = w - p.l - p.r, ph = h - p.t - p.b;
      const yMax = o.yMax || Math.max(1e-9, ...o.values, ...shown) * 1.08;
      const ink3 = css('--ink-3'), line = css('--line'), ink = css('--ink');
      // gridlines: 3 recessive hairlines
      ctx.font = '12px ' + css('--body');
      ctx.textBaseline = 'middle';
      for (let k = 0; k <= 2; k++) {
        const v = (yMax / 2) * k, y = p.t + ph - (v / yMax) * ph;
        ctx.strokeStyle = line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p.l, Math.round(y) + 0.5); ctx.lineTo(w - p.r, Math.round(y) + 0.5); ctx.stroke();
        ctx.fillStyle = ink3; ctx.textAlign = 'right';
        ctx.fillText(o.yFmt ? o.yFmt(v) : (v < 1 ? v.toFixed(2) : fmt(v)), p.l - 8, y);
      }
      // bars
      const slot = pw / n;
      const gap = slot > 6 ? 2 : 0;
      const bw = Math.max(1, Math.min(24, slot - gap));
      for (let i = 0; i < n; i++) {
        const v = shown[i];
        if (v <= 0) continue;
        const x = p.l + i * slot + (slot - bw) / 2;
        const bh = (v / yMax) * ph;
        const y = p.t + ph - bh;
        let col = o.colorOf ? o.colorOf(i, o.values[i]) : o.color;
        if (hover >= 0 && hover !== i && n <= 64) col = alpha(col, 0.45);
        ctx.fillStyle = col;
        const r = bw >= 8 ? Math.min(4, bh) : 0;
        ctx.beginPath();
        if (r > 0) {
          ctx.moveTo(x, p.t + ph); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
          ctx.lineTo(x + bw - r, y); ctx.quadraticCurveTo(x + bw, y, x + bw, y + r); ctx.lineTo(x + bw, p.t + ph);
        } else ctx.rect(x, y, bw, bh);
        ctx.fill();
      }
      // baseline
      ctx.strokeStyle = ink3; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.l, p.t + ph + 0.5); ctx.lineTo(w - p.r, p.t + ph + 0.5); ctx.stroke();
      // guides (dashed reference lines)
      (o.guides || []).forEach((g) => {
        const x = p.l + (g.x + 0.5) * slot;
        ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = css('--ink-2'); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, p.t); ctx.lineTo(x, p.t + ph); ctx.stroke(); ctx.restore();
        if (g.label) { ctx.fillStyle = css('--ink-2'); ctx.textAlign = 'center'; ctx.fillText(g.label, x, p.t - 10); }
      });
      // marks (measured value etc.)
      (o.marks || []).forEach((m) => {
        const x = p.l + (m.x + 0.5) * slot;
        ctx.fillStyle = m.color || ink;
        ctx.beginPath(); ctx.moveTo(x, p.t + ph + 4); ctx.lineTo(x - 6, p.t + ph + 13); ctx.lineTo(x + 6, p.t + ph + 13); ctx.closePath(); ctx.fill();
        if (m.label) { ctx.font = '600 12px ' + css('--mono'); ctx.textAlign = 'center'; ctx.fillText(m.label, Math.min(w - p.r - 20, Math.max(p.l + 20, x)), p.t + ph + 25); ctx.font = '12px ' + css('--body'); }
      });
      // x ticks
      ctx.fillStyle = ink3; ctx.textAlign = 'center';
      (o.xTicks || []).forEach((i) => {
        if ((o.marks || []).some((m) => Math.abs(m.x - i) * slot < 30)) return;
        ctx.fillText(String(i), p.l + (i + 0.5) * slot, p.t + ph + 18);
      });
      if (o.xLabel) { ctx.textAlign = 'right'; ctx.fillText(o.xLabel, w - p.r, h - 6); }
      if (o.yLabel) { ctx.textAlign = 'left'; ctx.fillText(o.yLabel, p.l, 10); }
      // hover crosshair for dense charts
      if (hover >= 0 && n > 64) {
        const x = p.l + (hover + 0.5) * slot;
        ctx.strokeStyle = alpha(ink, 0.35); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, p.t); ctx.lineTo(x, p.t + ph); ctx.stroke();
      }
    });

    function onMove(ev) {
      const r = el.getBoundingClientRect();
      const p = o.pad, n = shown.length || 1;
      const x = ev.clientX - r.left;
      const i = Math.floor(((x - p.l) / (r.width - p.l - p.r)) * n);
      if (i < 0 || i >= n || !o.tip) { leave(); return; }
      hover = i;
      tip.innerHTML = o.tip(i, o.values[i]);
      const bx = p.l + (i + 0.5) * ((r.width - p.l - p.r) / n);
      tip.style.left = Math.min(r.width - 60, Math.max(60, bx)) + 'px';
      tip.style.top = (el.offsetTop + p.t + 6) + 'px';
      tip.classList.add('on');
      c.draw();
    }
    function leave() { hover = -1; tip.classList.remove('on'); c.draw(); }
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onMove);
    el.addEventListener('pointerleave', leave);

    return {
      canvas: c,
      update(next, animate) {
        const from = shown.slice();
        o = Object.assign({}, o, next);
        const to = o.values;
        if (animate === false || reduced) { shown = to.slice(); c.draw(); return Promise.resolve(); }
        return tween({ ms: 650, ease: ease.inOut, update: (t) => {
          shown = to.map((v, i) => (from[i] || 0) + (v - (from[i] || 0)) * t);
          c.drawNow();
        } });
      },
      redraw() { c.draw(); },
    };
  }

  window.UI = { reduced, css, alpha, ease, tween, canvas, loop, scrolly, seg, bars, fmt };
})();
