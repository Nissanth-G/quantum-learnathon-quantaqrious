/*
 * act1.js — Act 1 "Break it" (redesign).
 * Renders a scrollytelling sequence into #act1-root:
 *   a sticky stage on the left (ONE canvas that changes scene per step,
 *   cross-fading between scenes) and short steps on the right.
 *
 * Scenes / steps:
 *   lock      the toy RSA padlock and the encrypted PIN
 *   seq       a^x mod N, drawn in, with repeats shaded every r
 *   waves     the QFT as interference: arrows chained tip to tail
 *   measure   the spike chart (UI.bars, on an overlay canvas) + falling dot
 *   fraction  y/Q -> continued-fraction convergents -> r
 *   open      the gcd lines, the padlock opens, the PIN flips
 *   scale     logical qubits for real RSA vs. today's machines (log scale)
 *
 * All maths comes from ../js/shor.js (global Shor). Helpers from js/ui.js (global UI).
 * Exposes window.Act1 = { state, autoplay } for tests.
 */
(function () {
  'use strict';

  const Shor = window.Shor;
  const UI = window.UI;

  /* ------------------------------------------------------------------ */
  /* Constants                                                           */
  /* ------------------------------------------------------------------ */

  // Toy moduli and the primes used to MAKE each key (the attacker never reads these).
  const MODULI = { 15: [3, 5], 21: [3, 7], 35: [5, 7] };
  // Bases with a clean demo for each N (even r, factors work).
  const DEFAULT_A = { 15: 7, 21: 2, 35: 2 };
  // Key sizes for the last step's slider (bits).
  const KEY_BITS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 3072, 4096];
  // Published estimates (see the qubitsForRSA comment in ../js/shor.js).
  const TODAY = 1000;            // largest machines today: about a thousand noisy qubits
  const GIDNEY_2025 = 1e6;       // under 1 million noisy qubits for RSA-2048
  const GIDNEY_EKERA_2019 = 2e7; // about 20 million noisy qubits for RSA-2048
  const FADE_MS = 250;           // scene cross-fade: short, so two scenes never linger together

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */

  const S = {
    N: 15, keys: null, pin: [], cipher: [],    // the lock
    a: 7, r: 4, qft: null,                     // the rhythm and the QFT
    wavePos: 0, waveY: 0, playing: false,      // interference sweep
    history: [], y: null, pf: null, fac: null, // measure, fraction, factors
    opened: false, bits: 2048,
  };

  // Animation values (all 0..1 unless noted). Drawing reads these.
  const A = {
    scene: 'lock', from: null, mix: 1, mixStart: 0,
    seqT: 1, fracT: 1, gcdT: 1, openT: 0, flipT: 0,
    drop: null,            // {y, t} falling dot in the measure scene
    logical: Shor.qubitsForRSA(2048).logical, // shown (tweened) logical qubit count
  };

  let C = {};              // resolved colours and font families
  let cv, bars, scrolly, loop, stageEl, capEl, barsEl;
  const dom = {};
  let busy = false;        // autoplay running
  let wavesStarted = false;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const fmt = (n) => UI.fmt(n);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function readColours() {
    C = {
      ink: UI.css('--ink'), ink2: UI.css('--ink-2'), ink3: UI.css('--ink-3'),
      line: UI.css('--line'), zone: UI.css('--zone'), brk: UI.css('--break'),
      body: UI.css('--body'), mono: UI.css('--mono'), head: UI.css('--head'),
    };
  }

  // Mix two hex colours (t = 0 gives c1). Used for subtle shading of the lock.
  function mixHex(c1, c2, t) {
    const p = (c) => { let h = c.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    if (!/^#/.test(c1) || !/^#/.test(c2)) return c1;
    const a = p(c1), b = p(c2);
    return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
  }

  function font(px, weight, fam) {
    return (weight || 400) + ' ' + Math.round(px) + 'px ' + (fam === 'mono' ? C.mono : fam === 'head' ? C.head : C.body);
  }

  // Draw text with one call. o: {size, weight, fam, color, align, base}
  function text(ctx, str, x, y, o) {
    o = o || {};
    ctx.font = font(o.size || 13, o.weight, o.fam);
    ctx.fillStyle = o.color || C.ink;
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.base || 'alphabetic';
    ctx.fillText(str, x, y);
  }

  // Text with raised, smaller exponents. parts: ['7', ['x'], ' mod 15'] (an array = superscript).
  // Returns the drawn width. Honours o.align (left / center / right).
  function rich(ctx, parts, x, y, o) {
    o = o || {};
    const size = o.size || 13, small = size * 0.68;
    const segs = parts.map((p) => Array.isArray(p) ? { s: String(p[0]), up: true } : { s: String(p), up: false });
    let total = 0;
    segs.forEach((g) => { ctx.font = font(g.up ? small : size, o.weight, o.fam); g.w = ctx.measureText(g.s).width; total += g.w + (g.up ? 1 : 0); });
    let cx = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x;
    if (o.bg) {
      ctx.fillStyle = o.bg;
      const top = o.base === 'middle' ? y - size * 0.75 : y - size * 1.05;
      ctx.fillRect(cx - 5, top, total + 10, size * 1.5);
    }
    segs.forEach((g) => {
      const dy = g.up ? -size * (o.base === 'middle' ? 0.32 : 0.42) : 0;
      text(ctx, g.s, cx + (g.up ? 1 : 0), y + dy, { size: g.up ? small : size, weight: o.weight, fam: o.fam, color: o.color, align: 'left', base: o.base });
      cx += g.w + (g.up ? 1 : 0);
    });
    return total;
  }

  // A canvas label on a solid strip of the panel colour, so it never sits on top of marks.
  function label(ctx, str, x, y, o) {
    o = Object.assign({}, o);
    return rich(ctx, Array.isArray(str) ? str : [str], x, y, Object.assign(o, { bg: o.bg || C.zone }));
  }

  // Largest font size (<= size) at which str fits in maxW.
  function fit(ctx, str, maxW, size, weight, fam) {
    let s = size;
    ctx.font = font(s, weight, fam);
    while (s > 9 && ctx.measureText(str).width > maxW) { s -= 1; ctx.font = font(s, weight, fam); }
    return s;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function arrowHead(ctx, x0, y0, x1, y1, size) {
    const ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - size * Math.cos(ang - 0.45), y1 - size * Math.sin(ang - 0.45));
    ctx.lineTo(x1 - size * Math.cos(ang + 0.45), y1 - size * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
  }

  /* ------------------------------------------------------------------ */
  /* State changes                                                       */
  /* ------------------------------------------------------------------ */

  // A random 4-digit PIN from digits whose ciphertext differs from the digit
  // (0, 1 and some others encrypt to themselves, which would look like a leak).
  function makePin() {
    const { e } = S.keys, N = S.N;
    let nice = [];
    for (let m = 2; m <= 9; m++) if (Shor.modPow(m, e, N) !== m) nice.push(m);
    if (nice.length < 2) nice = [2, 3, 4, 5, 6, 7, 8, 9];
    const pool = nice.slice().sort(() => Math.random() - 0.5);
    S.pin = [0, 1, 2, 3].map((i) => (pool.length >= 4 ? pool[i] : pool[Math.floor(Math.random() * pool.length)]));
    S.cipher = Shor.rsaEncrypt(S.pin, e, N);
  }

  function setN(N) {
    S.N = N;
    S.keys = Shor.rsaKeys(MODULI[N][0], MODULI[N][1]);
    makePin();
    setA(DEFAULT_A[N], true);
    renderBaseSeg();
    renderTexts();
    if (cv) { if (A.scene === 'seq') drawIn(); cv.drawNow(); }
  }

  // Changing a resets everything downstream of it.
  function setA(a, quiet) {
    if (Shor.gcd(a, S.N) !== 1) a = DEFAULT_A[S.N]; // a must share no factor with N
    S.a = a;
    S.r = Shor.period(a, S.N);
    S.qft = Shor.qftProbs(a, S.N);
    S.wavePos = 0; S.waveY = 0;
    resetMeasure();
    if (dom.ySlider) { dom.ySlider.max = String(S.qft.Q - 1); dom.ySlider.value = '0'; }
    if (bars) updateBars(A.scene === 'measure');
    if (!quiet) {
      if (dom.baseSeg) dom.baseSeg.set(a, true);
      renderTexts();
      if (A.scene === 'seq') drawIn();
      cv.drawNow();
    }
  }

  function resetMeasure() {
    S.history = []; S.y = null; S.pf = null; S.fac = null; S.opened = false;
    A.openT = 0; A.flipT = 0; A.drop = null;
  }

  // Record one measured y and everything that follows from it.
  function record(y) {
    S.y = y;
    S.history.unshift(y);
    if (S.history.length > 8) S.history.length = 8;
    S.pf = Shor.periodFromPeak(y, S.N, S.a, S.qft.Q);
    S.fac = S.pf.r ? Shor.factors(S.a, S.N, S.pf.r) : null;
    S.opened = false; A.openT = 0; A.flipT = 0;
  }

  // The default "good" reading: the most likely nonzero y whose fraction gives the right r.
  // Ties (equal spikes) go to the one nearest the middle, e.g. y = 128 for N = 15, a = 7.
  function defaultSpike() {
    const { probs, Q } = S.qft;
    const ys = [];
    for (let y = 1; y < Q; y++) ys.push(y);
    ys.sort((u, v) => (probs[v] - probs[u]) || (Math.abs(u - Q / 2) - Math.abs(v - Q / 2)));
    for (const y of ys) {
      if (probs[y] < 1e-6) break;
      const pf = Shor.periodFromPeak(y, S.N, S.a, Q);
      if (pf.r === S.r) return y;
    }
    return ys[0];
  }

  // Never leave a step blank: if nothing useful has been measured, record the default spike.
  function ensureMeasured(needR) {
    if (S.y != null && (!needR || (S.pf && S.pf.r))) return false;
    record(defaultSpike());
    updateBars(false);
    renderTexts();
    return true;
  }

  // Bases a whose period gives the factors (used as a fallback choice).
  function workingBases(N) {
    return Shor.goodBases(N).filter((b) => Shor.factors(b, N, Shor.period(b, N)).ok);
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */

  // Measure once: sample y (or use the y given), drop a dot onto its bar, mark it.
  function measure(given) {
    const y = Number.isInteger(given) ? given : Shor.sampleMeasurement(S.qft.probs);
    record(y);
    renderTexts();
    if (UI.reduced) { A.drop = null; updateBars(false); cv.drawNow(); return Promise.resolve(y); }
    const drop = { y, t: 0 };
    A.drop = drop;
    const set = (v) => { drop.t = v; if (A.drop === drop) cv.drawNow(); };
    return UI.tween({ ms: 650, ease: (t) => t * t, update: (t) => set(t) })
      .then(() => {
        updateBars(false);
        // a short ripple after landing
        return UI.tween({ ms: 420, ease: UI.ease.out, update: (t) => set(1 + t) });
      })
      .then(() => { if (A.drop === drop) A.drop = null; cv.drawNow(); return y; });
  }

  // Open the lock: shackle lifts and swings, then the PIN digits flip.
  function openLock() {
    if (!S.fac || !S.fac.ok || S.opened) return Promise.resolve(false);
    S.opened = true;
    // Say "opened" only once the shackle is visibly up, not before.
    return UI.tween({ ms: 900, ease: UI.ease.inOut, update: (t) => { A.openT = t; cv.drawNow(); } })
      .then(() => { renderTexts(); })
      .then(() => UI.tween({ ms: 1100, ease: UI.ease.linear, update: (t) => { A.flipT = t; cv.drawNow(); } }))
      .then(() => true);
  }

  // Sweep y for the interference scene (slow near the spikes, fast between them).
  function setPlaying(on) {
    S.playing = on && !UI.reduced;
    if (dom.playBtn) dom.playBtn.textContent = S.playing ? 'Pause' : (UI.reduced ? 'Next spike' : 'Play the sweep');
    if (S.playing && A.scene === 'waves') loop.start(); else loop.stop();
  }

  let lastNow = 0;
  function waveFrame(now) {
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0;
    lastNow = now;
    const { Q, r } = S.qft;
    const gap = Q / r;
    const d = Math.abs(S.wavePos - Math.round(S.wavePos / gap) * gap); // distance to nearest spike
    const v = 1.1 + (gap * 0.9 - 1.1) * Math.min(1, Math.pow(d / 3.5, 2)); // units per second
    S.wavePos = (S.wavePos + v * dt) % Q;
    S.waveY = Math.round(S.wavePos) % Q;
    if (dom.ySlider) dom.ySlider.value = String(S.waveY);
    cv.drawNow();
  }
  // The y the arrows are drawn at: sits on whole numbers, moves quickly between them.
  function waveDrawY() {
    if (!S.playing) return S.waveY;
    const f = S.wavePos - Math.floor(S.wavePos);
    return Math.floor(S.wavePos) + UI.ease.inOut(f);
  }

  /* ------------------------------------------------------------------ */
  /* Scenes                                                              */
  /* ------------------------------------------------------------------ */

  // Run a tween under a key; starting a new one with the same key silences the old one
  // (so quick scrolling never leaves two tweens fighting over one value).
  const toks = {};
  function run(key, ms, ease, fn) {
    const tok = (toks[key] = (toks[key] || 0) + 1);
    return UI.tween({ ms, ease, update: (t) => { if (toks[key] === tok) { fn(t); cv.drawNow(); } } })
      .then(() => toks[key] === tok);
  }

  function setScene(name) {
    if (name === A.scene && A.from === null) { enterScene(name); return; }
    if (name === A.scene) return;
    // Only ever two scenes: the one on screen fades out, then the new one fades in.
    // Mid-fade scene changes keep whichever scene is more visible as the outgoing one.
    A.from = A.from && fadeMix() < 0.5 ? A.from : A.scene;
    A.scene = name; A.mix = 0; A.mixStart = now();
    if (UI.reduced) { A.from = null; A.mix = 1; }
    enterScene(name);
    run('mix', FADE_MS, UI.ease.linear, (t) => { A.mix = t; })
      .then((mine) => { if (mine && A.scene === name) { A.from = null; A.mix = 1; cv.drawNow(); } });
  }

  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  // Fade progress from the clock, so a stalled tween can never leave the old scene on screen.
  function fadeMix() {
    if (!A.from) return 1;
    const m = Math.max(A.mix, clamp((now() - A.mixStart) / FADE_MS, 0, 1));
    if (m >= 1) { A.from = null; A.mix = 1; }
    return m;
  }

  function enterScene(name) {
    barsEl.classList.toggle('is-on', name === 'measure');
    stageEl.classList.toggle('is-bars', name === 'measure');
    capEl.innerHTML = caption(name);
    if (name === 'measure') {
      updateBars(true, true);
      if (S.y == null && !busy) measure(defaultSpike());
    }
    if (name === 'fraction' && !busy) ensureMeasured(false);
    if (name === 'open' && !busy) ensureMeasured(true);
    if (name === 'seq') drawIn();
    if (name === 'waves') {
      if (!wavesStarted) { wavesStarted = true; setPlaying(true); }
      else if (S.playing) loop.start();
    } else loop.stop();
    if (name === 'fraction') { A.fracT = 0; run('frac', 1400, UI.ease.linear, (t) => { A.fracT = t; }); }
    if (name === 'open') { A.gcdT = 0; run('gcd', 900, UI.ease.out, (t) => { A.gcdT = t; }); }
    if (name === 'scale') tweenLogical();
  }

  function caption(name) {
    const { Q } = S.qft;
    const L = (a, b) => '<span>' + a + '</span><span>' + (b || '') + '</span>';
    switch (name) {
      case 'lock': return L('Toy lock. Real keys are hundreds of digits long.');
      case 'seq': return L('<span class="num">' + S.a + '<sup>x</sup> mod ' + S.N + '</span>', 'repeats every <span class="num">' + S.r + '</span>');
      case 'waves': return L('One arrow per input with the same output');
      case 'measure': return L('Tap or hover a bar', '<span class="num">' + Q + '</span> possible readings');
      case 'fraction': return L('Closest simple fractions (continued fractions)');
      case 'open': return L('gcd checks are fast, even for huge numbers');
      case 'scale': return L('Log scale: each gridline is 100× the last');
      default: return '';
    }
  }

  // Draw the scenes: cross-fade the previous scene out and the new one in.
  let LA = 1; // layer alpha, so scenes can fade parts relative to the layer
  function drawStage(ctx, w, h) {
    if (!S.qft) return;
    const layer = (name, a, dy) => {
      if (a <= 0.001) return;
      ctx.save();
      LA = a; ctx.globalAlpha = a; ctx.translate(0, dy);
      SCENES[name](ctx, w, h);
      ctx.restore();
    };
    const m = fadeMix();
    // first half: old scene fades out; second half: new scene fades in. Never both at once.
    if (A.from && m < 0.5) layer(A.from, 1 - 2 * m, -8 * m);
    else layer(A.scene, A.from ? 2 * m - 1 : 1, A.from ? 8 * (1 - m) : 0);
    LA = 1;
  }

  /* ---------- the padlock (shared by "lock" and "open") ---------- */
  // Draws a padlock with its body top-left anchored so the whole lock
  // (shackle + body) starts at `top`. Returns the y of the body's bottom.
  function drawLock(ctx, cx, top, s, openT, label) {
    const bodyW = s, bodyH = s * 0.74, shW = s * 0.6, th = s * 0.105, shH = s * 0.5;
    const bodyTop = top + shH + th / 2;
    const bodyX = cx - bodyW / 2;

    // soft floor shadow
    const sh = ctx.createRadialGradient(cx, bodyTop + bodyH + 6, 2, cx, bodyTop + bodyH + 6, bodyW * 0.6);
    sh.addColorStop(0, 'rgba(17,19,24,0.16)'); sh.addColorStop(1, 'rgba(17,19,24,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.ellipse(cx, bodyTop + bodyH + 6, bodyW * 0.6, 10, 0, 0, Math.PI * 2); ctx.fill();

    // shackle: lifts, then swings about the right leg
    const lift = s * 0.2 * UI.ease.out(clamp(openT / 0.55, 0, 1));
    const rot = 0.7 * UI.ease.inOut(clamp((openT - 0.4) / 0.6, 0, 1));
    const px = cx + shW / 2, py = bodyTop + th - lift;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    const arcY = -th - shH + shW / 2 + th / 2;           // centre of the arc, relative to pivot
    const g = ctx.createLinearGradient(-shW - th, 0, th, 0);
    g.addColorStop(0, '#3d424d'); g.addColorStop(0.5, '#8b919f'); g.addColorStop(1, '#3d424d');
    ctx.strokeStyle = g; ctx.lineWidth = th; ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-shW, 0);                                 // left leg (short)
    ctx.lineTo(-shW, arcY);
    ctx.arc(-shW / 2, arcY, shW / 2, Math.PI, 0);
    ctx.lineTo(0, s * 0.35);                             // right leg (long, hidden in body)
    ctx.stroke();
    ctx.restore();

    // body with gentle vertical shading
    const bg = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + bodyH);
    bg.addColorStop(0, mixHex(C.brk, '#ffffff', 0.12));
    bg.addColorStop(0.55, C.brk);
    bg.addColorStop(1, mixHex(C.brk, '#000000', 0.14));
    ctx.fillStyle = bg;
    roundRect(ctx, bodyX, bodyTop, bodyW, bodyH, s * 0.1);
    ctx.fill();
    // thin highlight along the top edge
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bodyX + s * 0.1, bodyTop + 1.5); ctx.lineTo(bodyX + bodyW - s * 0.1, bodyTop + 1.5); ctx.stroke();

    // label on the body
    const fs = fit(ctx, label, bodyW * 0.82, s * 0.14, 600, 'mono');
    text(ctx, label, cx, bodyTop + bodyH * 0.4, { size: fs, weight: 600, fam: 'mono', color: '#fff', align: 'center', base: 'middle' });

    // keyhole
    const kx = cx, ky = bodyTop + bodyH * 0.7, kr = s * 0.045;
    ctx.fillStyle = mixHex(C.brk, '#000000', 0.42);
    ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(kx - kr * 0.45, ky); ctx.lineTo(kx + kr * 0.45, ky); ctx.lineTo(kx + kr * 0.75, ky + kr * 2.2); ctx.lineTo(kx - kr * 0.75, ky + kr * 2.2); ctx.closePath(); ctx.fill();

    return bodyTop + bodyH;
  }

  // Four PIN tiles. flipT 0..1 flips them one after another (cipher -> PIN).
  function drawPin(ctx, cx, top, tw, flipT) {
    const gap = Math.round(tw * 0.2), n = 4;
    const total = n * tw + (n - 1) * gap;
    for (let i = 0; i < n; i++) {
      const f = clamp((flipT - i * 0.13) / 0.5, 0, 1);
      const sy = Math.abs(Math.cos(Math.PI * f));
      const x = cx - total / 2 + i * (tw + gap), th = tw * 1.15;
      const shown = f < 0.5 ? S.cipher[i] : S.pin[i];
      ctx.save();
      ctx.translate(x + tw / 2, top + th / 2);
      ctx.scale(1, Math.max(0.02, sy));
      ctx.fillStyle = '#fff';
      roundRect(ctx, -tw / 2, -th / 2, tw, th, 7); ctx.fill();
      ctx.strokeStyle = f >= 0.5 ? C.ink : C.line; ctx.lineWidth = 1;
      ctx.stroke();
      text(ctx, String(shown == null ? '' : shown), 0, 1, { size: tw * 0.46, weight: 600, fam: 'mono', color: f >= 0.5 ? C.ink : C.ink2, align: 'center', base: 'middle' });
      ctx.restore();
    }
    const label = flipT >= 1 ? 'PIN, decrypted with d = ' + (S.fac && S.fac.ok ? Shor.rsaKeys(S.fac.p, S.fac.q).d : '?') : 'PIN, encrypted';
    text(ctx, label, cx, top + tw * 1.15 + 20, { size: 12.5, color: C.ink3, align: 'center' });
    return top + tw * 1.15 + 26;
  }

  function lockLabel() {
    return S.opened && S.fac && S.fac.ok ? S.N + ' = ' + S.fac.p + ' × ' + S.fac.q : S.N + ' = ? × ?';
  }

  const SCENES = {
    /* 1. The lock */
    lock(ctx, w, h) {
      // shrink the lock until lock + gap + PIN tiles + label fit under the header
      const head = 62, room = h - head - 12;
      const gap = clamp(room * 0.08, 12, 28);
      let s = Math.min(w * 0.42, 220), tw = 0, total = 0;
      for (; s > 30; s -= 2) {
        tw = clamp(s * 0.24, 24, 52);
        total = s * (0.5 + 0.0525 + 0.74) + gap + tw * 1.15 + 26;
        if (total <= room) break;
      }
      const top = head + Math.max(0, (room - total) / 2);
      text(ctx, 'public key', 20, 26, { size: 12.5, color: C.ink3 });
      text(ctx, 'N = ' + S.N + ',  e = ' + S.keys.e, 20, 46, { size: 15, weight: 600, fam: 'mono', color: C.ink });
      const bottom = drawLock(ctx, w / 2, top, s, A.openT, lockLabel());
      drawPin(ctx, w / 2, bottom + gap, tw, A.flipT);
    },

    /* 2. The rhythm: a^x mod N, drawn in from the left */
    seq(ctx, w, h) {
      const { r } = S, N = S.N;
      const n = clamp(4 * r + 1, 13, 49);
      const vals = Shor.sequence(S.a, N, n);
      const pl = 40, pr = 18, pt = 78, pb = 50;
      const pw = w - pl - pr, ph = h - pt - pb;
      const X = (i) => pl + (i / (n - 1)) * pw;
      const Y = (v) => pt + ph - (v / (N - 1)) * ph;
      const slot = pw / (n - 1);
      const prog = A.seqT * (n - 1); // how far along x the drawing has got

      // alternating bands of width r
      for (let k = 0; k * r < n; k++) {
        const x0 = Math.max(pl - slot / 2, X(k * r) - slot / 2);
        const x1 = Math.min(w - pr + slot / 2, X((k + 1) * r) - slot / 2);
        const reveal = clamp((prog - k * r + 0.5) / r, 0, 1);
        if (k % 2 === 0) { ctx.fillStyle = UI.alpha(C.brk, 0.07 * reveal); ctx.fillRect(x0, pt - 8, x1 - x0, ph + 16); }
      }
      // gridlines at 1, N/2 and N-1
      const grid = [1, Math.round((N - 1) / 2), N - 1];
      ctx.lineWidth = 1;
      grid.forEach((v) => {
        const y = Math.round(Y(v)) + 0.5;
        ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(pl, y); ctx.lineTo(w - pr, y); ctx.stroke();
        text(ctx, String(v), pl - 8, y, { size: 11.5, fam: 'mono', color: v === 1 ? C.brk : C.ink3, align: 'right', base: 'middle' });
      });
      // stepped line, clipped to the drawn part
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, X(Math.min(prog, n - 1)) + 1, h); ctx.clip();
      ctx.strokeStyle = C.ink3; ctx.lineWidth = 1.25; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = X(i), y = Y(vals[i]);
        if (i === 0) ctx.moveTo(x, y); else { ctx.lineTo(x, Y(vals[i - 1])); ctx.lineTo(x, y); }
        if (i < n - 1) ctx.lineTo(X(i) + slot / 2, y);
      }
      ctx.stroke();
      ctx.restore();
      // dots pop in as the line reaches them
      const dr = clamp(slot * 0.28, 2.4, 5);
      for (let i = 0; i < n; i++) {
        const p = clamp(prog - i + 1, 0, 1);
        if (p <= 0) continue;
        const one = vals[i] === 1;
        ctx.fillStyle = one ? C.brk : C.ink;
        ctx.beginPath(); ctx.arc(X(i), Y(vals[i]), (one ? dr * 1.35 : dr) * UI.ease.back(p), 0, Math.PI * 2); ctx.fill();
      }
      // x ticks every r
      for (let k = 0; k * r < n; k++) text(ctx, String(k * r), X(k * r), pt + ph + 24, { size: 11.5, fam: 'mono', color: C.ink3, align: 'center' });
      label(ctx, 'x →', w - pr - 4, pt + ph + 42, { size: 12, color: C.ink3, align: 'right' });
      // bracket over the first repeat
      const bp = clamp((prog - r) / 1.2, 0, 1);
      if (bp > 0) {
        const x0 = X(0), x1 = X(r), y = pt - 26;
        ctx.save(); ctx.globalAlpha = LA * bp;
        ctx.strokeStyle = C.brk; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x0, y + 6); ctx.lineTo(x0, y); ctx.lineTo(x1, y); ctx.lineTo(x1, y + 6); ctx.stroke();
        text(ctx, 'repeats every ' + r, Math.max(x0 + 2, (x0 + x1) / 2 - 60), y - 8, { size: 14, weight: 600, fam: 'head', color: C.brk, align: 'left' });
        ctx.restore();
      }
      label(ctx, [S.a, ['x'], ' mod ' + S.N], w - 20, 26, { size: 14, fam: 'mono', color: C.ink2, align: 'right' });
    },

    /* 3. Interference: arrows for x = 0, r, 2r, ... chained tip to tail */
    waves(ctx, w, h) {
      const { Q, r, probs } = S.qft;
      const y = waveDrawY();
      const yi = Math.round(y) % Q;
      const padX = 20;

      // title row
      text(ctx, 'y = ' + yi, padX, 34, { size: 20, weight: 600, fam: 'mono', color: C.ink });
      text(ctx, 'spikes every ' + fmtQ(Q / r), w - padX, 32, { size: 12.5, color: C.ink3, align: 'right' });

      // the counting register: Q positions, x = 0, r, 2r ... in vermilion
      const rx0 = padX, rx1 = w - padX, ry = 58;
      ctx.strokeStyle = C.line; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(rx0, ry); ctx.lineTo(rx1, ry); ctx.stroke();
      ctx.lineCap = 'butt';
      const xs = (x) => rx0 + (x / (Q - 1)) * (rx1 - rx0);
      ctx.strokeStyle = C.brk; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < Q; x += r) { const px = Math.round(xs(x)) + 0.5; ctx.moveTo(px, ry - 5); ctx.lineTo(px, ry + 5); }
      ctx.stroke();
      text(ctx, 'inputs 0 … ' + (Q - 1), rx0, ry + 22, { size: 11.5, color: C.ink3 });
      text(ctx, 'same output: 0, ' + r + ', ' + 2 * r + ' …', rx1, ry + 22, { size: 11.5, fam: 'mono', color: C.brk, align: 'right' });

      // chain area
      const top = ry + 40, bottom = h - 12 - 76;
      const W = w - 2 * padX - 16, H = Math.max(40, bottom - top - 16);
      const m = Math.ceil(Q / r);
      const L = Math.min(W / m, H / (0.64 * m));
      const pts = [[0, 0]];
      let px = 0, py = 0, minX = 0, maxX = 0, minY = 0, maxY = 0;
      for (let j = 0; j < m; j++) {
        const th = 2 * Math.PI * ((j * r * y) / Q);
        px += L * Math.cos(th); py -= L * Math.sin(th);
        pts.push([px, py]);
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
      }
      const ox = w / 2 - (minX + maxX) / 2, oy = (top + bottom) / 2 - (minY + maxY) / 2;
      // faint arrows, chained tip to tail
      ctx.strokeStyle = UI.alpha(C.ink2, 0.7); ctx.fillStyle = UI.alpha(C.ink2, 0.7);
      ctx.lineWidth = 1; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ox + pts[0][0], oy + pts[0][1]);
      for (let j = 1; j < pts.length; j++) ctx.lineTo(ox + pts[j][0], oy + pts[j][1]);
      ctx.stroke();
      if (L >= 7) {
        const hs = Math.min(5, L * 0.35);
        for (let j = 1; j < pts.length; j++) arrowHead(ctx, ox + pts[j - 1][0], oy + pts[j - 1][1], ox + pts[j][0], oy + pts[j][1], hs);
      }
      // the sum: start to end, in vermilion
      const sx = ox, sy = oy, ex = ox + px, ey = oy + py;
      const len = Math.hypot(px, py);
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fill();
      if (len > Math.max(4, L * 0.6)) {
        ctx.strokeStyle = C.brk; ctx.fillStyle = C.brk; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        const hs = Math.min(11, 4 + len * 0.06);
        const k = (len - hs * 0.8) / len;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (ex - sx) * k, sy + (ey - sy) * k); ctx.stroke();
        arrowHead(ctx, sx, sy, ex, ey, hs);
        ctx.lineCap = 'butt';
      }
      const share = len / (m * L);
      label(ctx, share > 0.9 ? 'arrows line up' : share < 0.12 ? 'arrows cancel' : 'partly cancel', w / 2, bottom + 10, { size: 12.5, color: share > 0.9 ? C.brk : C.ink3, align: 'center' });

      // P(y) strip from Shor.qftProbs, with a cursor at y
      const sy0 = h - 14, sh = 40, sx0 = padX + 52, sx1 = w - padX - 64;
      const pmax = Math.max(...probs);
      ctx.strokeStyle = C.ink3; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < Q; i++) {
        const x = sx0 + (i / (Q - 1)) * (sx1 - sx0), v = sy0 - (probs[i] / pmax) * sh;
        if (i === 0) ctx.moveTo(x, v); else ctx.lineTo(x, v);
      }
      ctx.stroke();
      ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(sx0, sy0 + 0.5); ctx.lineTo(sx1, sy0 + 0.5); ctx.stroke();
      const cx = sx0 + (yi / (Q - 1)) * (sx1 - sx0), cy = sy0 - (probs[yi] / pmax) * sh;
      ctx.strokeStyle = UI.alpha(C.brk, 0.5); ctx.beginPath(); ctx.moveTo(cx, sy0 - sh - 2); ctx.lineTo(cx, sy0); ctx.stroke();
      ctx.fillStyle = C.brk; ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'chance', padX, sy0 - 4, { size: 12, color: C.ink3 });
      text(ctx, (probs[yi] * 100).toFixed(1) + '%', w - padX, sy0 - 4, { size: 14, weight: 600, fam: 'mono', color: C.ink, align: 'right' });
    },

    /* 4. Measure: the bars live on their own canvas; we draw the falling dot */
    measure(ctx, w, h) {
      if (!S.history.length && !A.drop) {
        label(ctx, 'Press Measure', w - 20, 30, { size: 12.5, color: C.ink3, align: 'right' });
      }
      if (!A.drop) return;
      const g = barGeom(w, h, A.drop.y);
      const t = A.drop.t;
      if (t <= 1) {
        const y = g.top0 + (g.barTop - 6 - g.top0) * t;
        ctx.fillStyle = C.brk; ctx.beginPath(); ctx.arc(g.x, y, 6, 0, Math.PI * 2); ctx.fill();
      } else {
        const k = t - 1;
        ctx.strokeStyle = UI.alpha(C.brk, 1 - k); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(g.x, g.barTop - 2, 6 + 18 * k, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = C.brk; ctx.beginPath(); ctx.arc(g.x, g.barTop - 6, 6 * (1 - k), 0, Math.PI * 2); ctx.fill();
      }
    },

    /* 5. From spike to r: y/Q -> convergents */
    fraction(ctx, w, h) {
      const cx = w / 2;
      if (S.y == null) { centreNote(ctx, w, h, 'Finding a spike…'); return; }
      const { Q } = S.qft;
      const short = h < 320;
      const t0 = short ? 22 : 40, ft = t0 + (short ? 8 : 24);
      const big = clamp(Math.min(w / 12, h / 14), 15, 40);
      // y / Q, big
      text(ctx, 'spike position ÷ chart width', cx, t0, { size: 12.5, color: C.ink3, align: 'center' });
      drawFrac(ctx, cx, ft, String(S.y), String(Q), big, C.ink);
      const steps = S.pf.steps;
      if (!S.pf.r || !steps.length) {
        text(ctx, S.y === 0 ? 'A reading of 0 says nothing' : 'This reading missed the spikes', cx, ft + big * 2.6 + 30, { size: 14, color: C.ink2, align: 'center' });
        return;
      }
      text(ctx, '≈ ' + (S.y / Q).toFixed(4), cx, ft + big * 2.6 + 14, { size: 13, fam: 'mono', color: C.ink3, align: 'center' });
      // convergents slide in one by one
      const n = steps.length;
      const space = Math.min(120, (w - 40) / n);
      const rowY = Math.max(ft + big * 2.6 + 46, h * 0.56);
      const fs = clamp(Math.min(w / 16, (h - 34 - rowY) / 2.6), 12, 28);
      text(ctx, 'closest simple fractions', cx, rowY - 18, { size: 12.5, color: C.ink3, align: 'center' });
      steps.forEach((st, i) => {
        const p = clamp((A.fracT * (n + 1.2) - i) / 1, 0, 1);
        if (p <= 0) return;
        const x = cx - ((n - 1) * space) / 2 + i * space + 30 * (1 - UI.ease.out(p));
        const good = !!st.works && st.works === S.pf.r;
        ctx.save(); ctx.globalAlpha = LA * p;
        if (good) {
          ctx.fillStyle = UI.alpha(C.brk, 0.08); ctx.strokeStyle = C.brk; ctx.lineWidth = 1.5;
          roundRect(ctx, x - space * 0.42, rowY - 4, space * 0.84, fs * 2.6 + 34, 10); ctx.fill(); ctx.stroke();
        }
        drawFrac(ctx, x, rowY + 6, String(st.p), String(st.q), fs, good ? C.brk : C.ink2);
        const ly = rowY + fs * 2.6 + 22;
        if (st.works) text(ctx, 'r = ' + st.works, x, ly, { size: 14, weight: 600, fam: 'mono', color: good ? C.brk : C.ink2, align: 'center' });
        else if (st.close === false) text(ctx, 'too far', x, ly, { size: 12, color: C.ink3, align: 'center' });
        else rich(ctx, [S.a, [st.q], ' ≠ 1'], x, ly, { size: 12, fam: 'mono', color: C.ink3, align: 'center' });
        ctx.restore();
      });
    },

    /* 6. Factor and open */
    open(ctx, w, h) {
      const cx = w / 2;
      const H = h - 6, short = h < 320;
      let y = short ? 30 : 36;
      if (!S.pf || !S.pf.r) { centreNote(ctx, w, h, 'Finding the repeat length…'); return; }
      const r = S.pf.r, a = S.a, N = S.N;
      const g = UI.ease.out(A.gcdT);
      ctx.save(); ctx.globalAlpha = LA * g; ctx.translate(0, 10 * (1 - g));
      const fs = clamp(Math.min(w / 19, h / 16), 13, 26);
      if (!S.fac || !S.fac.ok) {
        const msg = r % 2 ? ['r = ' + r + ' is odd'] : [a, [r / 2], ' ≡ −1 (mod ' + N + ')'];
        rich(ctx, msg, cx, y + 20, { size: fs, weight: 600, fam: 'mono', color: C.ink, align: 'center' });
        text(ctx, 'so the gcds give only 1 and ' + N, cx, y + 50, { size: 13, color: C.ink3, align: 'center' });
        ctx.restore();
        drawLock(ctx, cx, y + 80, clamp((H - y - 90) / 1.35, 30, Math.min(w * 0.3, 160)), 0, lockLabel());
        return;
      }
      const half = S.fac.half;
      rich(ctx, [a, [r / 2], ' mod ' + N + ' = ' + half], cx, y + 4, { size: 13, fam: 'mono', color: C.ink3, align: 'center' });
      const l1 = 'gcd(' + half + ' − 1, ' + N + ') = ', l2 = 'gcd(' + half + ' + 1, ' + N + ') = ';
      const r1 = String(Shor.gcd(half - 1, N)), r2 = String(Shor.gcd(half + 1, N));
      const f = fit(ctx, l1 + r1 + '  ', w - 40, fs, 600, 'mono');
      ctx.font = font(f, 600, 'mono');
      const wl = ctx.measureText(l1 + r1).width;
      [[l1, r1], [l2, r2]].forEach(([l, rr], i) => {
        const yy = y + 4 + f * 1.6 * (i + 1) + 4;
        text(ctx, l, cx - wl / 2, yy, { size: f, weight: 600, fam: 'mono', color: C.ink });
        ctx.font = font(f, 600, 'mono');
        text(ctx, rr, cx - wl / 2 + ctx.measureText(l).width, yy, { size: f, weight: 600, fam: 'mono', color: C.brk });
      });
      ctx.restore();
      y = y + 4 + f * 3.2 + (short ? 20 : 30);
      // the lock below, smaller
      const tw = clamp(Math.min(w * 0.08, (H - y) * 0.14), 22, 44);
      const pg = short ? 12 : 18;
      const room = H - y - (tw * 1.15 + pg + 22);
      // leave headroom so the lifted shackle never covers the gcd lines
      const s = clamp(room / 1.5, 30, Math.min(w * 0.34, 180));
      const bottom = drawLock(ctx, cx, y + s * 0.2, s, A.openT, lockLabel());
      drawPin(ctx, cx, bottom + pg, tw, A.flipT);
    },

    /* 7. How big is real RSA? log-scale rows */
    scale(ctx, w, h) {
      const pl = 20, pr = 20, top = 50, H = h - 34;
      const lo = 1, hi = 8; // 10^1 .. 10^8
      const X = (v) => pl + ((Math.log10(Math.max(10, v)) - lo) / (hi - lo)) * (w - pl - pr);
      const rows = [
        { label: 'Error-corrected qubits for RSA-' + S.bits, v: A.logical, c: C.brk, strong: true },
        { label: "Today's largest machines (noisy)", v: TODAY, c: C.ink3 },
        { label: 'RSA-2048, Gidney 2025 (noisy)', v: GIDNEY_2025, c: C.ink2 },
        { label: 'RSA-2048, Gidney & Ekerå 2019 (noisy)', v: GIDNEY_EKERA_2019, c: C.ink2 },
      ];
      const gap = Math.min(78, (H - top) / rows.length);
      // gridlines at each power of 100
      [10, 1e3, 1e5, 1e7].forEach((v) => {
        const x = Math.round(X(v)) + 0.5;
        ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, top - 6); ctx.lineTo(x, top + gap * rows.length - 10); ctx.stroke();
        text(ctx, v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : String(v), x, top + gap * rows.length + 8, { size: 11.5, fam: 'mono', color: C.ink3, align: 'center' });
      });
      label(ctx, 'qubits (log scale)', pl + 4, 26, { size: 12.5, color: C.ink3 });
      rows.forEach((row, i) => {
        const y = top + i * gap;
        const bx = X(row.v), bh = row.strong ? 12 : 8, by = y + 16;
        const val = (row.v === TODAY ? '≈ ' : row.v === GIDNEY_2025 ? '< ' : row.v === GIDNEY_EKERA_2019 ? '≈ ' : '') + fmt(row.v);
        ctx.font = font(12.5, 600, 'mono');
        const tw = ctx.measureText(val).width;
        // no room after the bar (narrow screens): put the value at the right end of the label row,
        // so it is never drawn in white on a thin bar
        const above = bx + 8 + tw > w - pr;
        const lf = fit(ctx, row.label, w - pl - pr - 10 - (above ? tw + 12 : 0), 13, row.strong ? 600 : 400);
        label(ctx, row.label, pl + 4, y + 6, { size: lf, weight: row.strong ? 600 : 400, color: row.strong ? C.ink : C.ink2 });
        ctx.fillStyle = row.c;
        roundRect(ctx, pl, by, Math.max(2, bx - pl), bh, bh / 2); ctx.fill();
        const vc = row.strong ? C.brk : C.ink;
        if (above) label(ctx, val, w - pr, y + 6, { size: 12.5, weight: 600, fam: 'mono', color: vc, align: 'right' });
        else label(ctx, val, bx + 8, by + bh / 2 + 0.5, { size: 12.5, weight: 600, fam: 'mono', color: vc, base: 'middle' });
      });
    },
  };

  function fmtQ(v) { return Number.isInteger(v) ? String(v) : v.toFixed(1); }

  function centreNote(ctx, w, h, msg) {
    text(ctx, msg, w / 2, h / 2, { size: 16, color: C.ink2, align: 'center', base: 'middle' });
  }

  // A stacked fraction: numerator, rule, denominator. top = top of numerator.
  function drawFrac(ctx, cx, top, num, den, fs, color) {
    ctx.font = font(fs, 600, 'mono');
    const wv = Math.max(ctx.measureText(num).width, ctx.measureText(den).width) + fs * 0.4;
    text(ctx, num, cx, top + fs, { size: fs, weight: 600, fam: 'mono', color, align: 'center' });
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, fs / 14);
    ctx.beginPath(); ctx.moveTo(cx - wv / 2, top + fs * 1.3); ctx.lineTo(cx + wv / 2, top + fs * 1.3); ctx.stroke();
    text(ctx, den, cx, top + fs * 2.45, { size: fs, weight: 600, fam: 'mono', color, align: 'center' });
  }

  /* ---------- the spike chart (UI.bars on an overlay canvas) ---------- */
  const BAR_PAD = { l: 44, r: 16, t: 58, b: 46 };
  function yMaxOf() { return Math.max(...S.qft.probs) * 1.15; }
  function barGeom(w, h, y) {
    const p = BAR_PAD, n = S.qft.Q, pw = w - p.l - p.r, ph = h - p.t - p.b;
    const slot = pw / n;
    return { x: p.l + (y + 0.5) * slot, barTop: p.t + ph - (S.qft.probs[y] / yMaxOf()) * ph, top0: 10 };
  }
  function barOpts() {
    const { Q, r, probs } = S.qft;
    const step = Q / r;
    const w = barsEl.getBoundingClientRect().width || 600;
    const roomy = (step / Q) * (w - BAR_PAD.l - BAR_PAD.r) >= 40;
    const guides = [];
    for (let k = 1; k < r; k++) guides.push({ x: k * step - 0.5, label: roomy && Number.isInteger(step) ? String(k * step) : (k === 1 ? 'Q/r' : '') });
    const marks = S.history.slice(0, 5).map((y, i) => ({ x: y, label: i === 0 ? String(y) : '', color: i === 0 ? C.brk : C.ink3 })).reverse();
    return {
      values: probs, color: C.brk, yMax: yMaxOf(), guides, marks,
      // axis ticks step aside for the newest reading's label, so labels never collide
      xTicks: [0, Q / 2, Q - 1].filter((t) => !S.history.length || Math.abs(t - S.history[0]) > Q / 10),
      xLabel: 'reading →', yLabel: 'chance',
      yFmt: (v) => Math.round(v * 100) + '%',
      tip: (i, v) => 'reading <b>' + i + '</b> · chance <b>' + (v * 100).toFixed(1) + '%</b>',
      pad: BAR_PAD,
    };
  }
  // grow = animate the bars up from zero (used when the scene appears)
  function updateBars(animate, grow) {
    if (!bars) return;
    if (grow && !UI.reduced) bars.update(Object.assign(barOpts(), { values: S.qft.probs.map(() => 0) }), false);
    bars.update(barOpts(), animate !== false);
  }

  // Draw the sequence in from the left.
  function drawIn() {
    A.seqT = 0;
    run('seq', 1500, UI.ease.inOut, (t) => { A.seqT = t; });
  }

  function tweenLogical() {
    const from = A.logical, to = Shor.qubitsForRSA(S.bits).logical;
    run('logical', 500, UI.ease.out, (t) => { A.logical = from + (to - from) * t; });
  }

  /* ------------------------------------------------------------------ */
  /* DOM                                                                 */
  /* ------------------------------------------------------------------ */

  function build(root) {
    root.innerHTML =
      '<header class="act-head">' +
      '  <p class="kicker break">Act 1</p>' +
      '  <h2>Breaking a lock with rhythm</h2>' +
      '  <p class="lede">RSA is safe only while splitting a big number into two primes is hard. Shor\'s algorithm turns that split into finding a rhythm.</p>' +
      '  <div><button type="button" class="link a1-auto">Run the whole attack for me</button></div>' +
      '</header>' +
      '<div class="scrolly">' +
      '  <div class="scrolly-vis"><div class="stage a1-stage">' +
      '    <canvas class="a1-bars" aria-hidden="true"></canvas>' +
      '    <canvas class="a1-main" role="img" aria-label="Animated diagram for the current step"></canvas>' +
      '    <div class="cap a1-cap"></div>' +
      '  </div></div>' +
      '  <div class="scrolly-steps">' +

      step('lock', 1, 'The lock',
        '<p>Anyone can lock a message with a public number. Unlocking it needs the two secret primes that multiply to make that number.</p>' +
        '<p class="a1-result a1-res-lock" aria-live="polite"></p>' +
        '<div class="field"><p class="seg-label">Pick the number</p><div class="a1-nseg"></div></div>' +
        more('How does the lock work?', '<p>Each PIN digit <span class="num">m</span> becomes <span class="num">m<sup>e</sup> mod N</span>. Undoing it needs a second number <span class="num">d</span>, and working out <span class="num">d</span> needs the two primes. For a 617-digit <span class="num">N</span>, nobody knows how to find them in any reasonable time.</p>')) +

      step('seq', 2, 'The hidden rhythm',
        '<p>Pick a number, keep multiplying by it, and keep only the remainder. The answers repeat, and the repeat length is the clue.</p>' +
        '<p class="a1-result">repeats every <b class="a1-key a1-r num">4</b></p>' +
        '<div class="field"><p class="seg-label">Pick a number</p><div class="a1-aseg-wrap"></div></div>' +
        more('The maths', '<p>We compute <span class="num">a<sup>x</sup> mod N</span> for <span class="num">x = 0, 1, 2, …</span> and call the repeat length <span class="num">r</span>. There are only <span class="num">N</span> possible remainders, so the values must cycle. For a huge <span class="num">N</span>, no classical computer can find <span class="num">r</span> fast.</p>')) +

      step('waves', 3, 'The wave step (QFT)',
        '<p>The wave step turns each input into a little arrow. Where the pattern repeats, the arrows line up; everywhere else they cancel.</p>' +
        '<p class="a1-result a1-res-waves"></p>' +
        '<div class="actions"><button type="button" class="btn break a1-play">Play the sweep</button></div>' +
        '<div class="field"><p class="seg-label">Or drag it yourself</p><input type="range" class="a1-y" min="0" max="255" step="1" value="0" aria-label="Reading to test"></div>' +
        more('What exactly is drawn?', '<p>QFT stands for quantum Fourier transform. It does not try every answer; it makes waves interfere. The inputs <span class="num">x = 0, r, 2r, …</span> share one output. For each reading <span class="num">y</span>, arrow <span class="num">j</span> is turned by <span class="num">2π·x·y/Q</span>, and the red arrow is their sum. The chance of reading <span class="num">y</span> grows with the square of its length.</p>')) +

      step('measure', 4, 'Measure',
        '<p>Reading the machine gives one number, which usually lands on or next to a spike. Each reading can land on a different spike.</p>' +
        '<p class="a1-result a1-res-measure" aria-live="polite"></p>' +
        '<div class="actions"><button type="button" class="btn break a1-measure">Measure</button></div>' +
        '<p class="small a1-hist"></p>' +
        more('Why spikes?', '<p>The spikes sit near multiples of <span class="num">Q/r</span>, where the arrows line up. So one reading already hides <span class="num">r</span>.</p>')) +

      step('fraction', 5, 'From spike to repeat length',
        '<p>Each spike sits at a simple fraction of the chart width. An ordinary, fast calculation turns that fraction into the repeat length.</p>' +
        '<div class="a1-fracmsg" aria-live="polite"></div>' +
        more('How are the fractions found?', '<p>The reading <span class="num">y</span> over the width <span class="num">Q</span> sits very close to some <span class="num">s/r</span>. Continued fractions give the best simple fractions, and we test each bottom number <span class="num">q</span> by checking <span class="num">a<sup>q</sup> mod N = 1</span>.</p>')) +

      step('open', 6, 'Split it and open',
        '<p>With the repeat length, two quick divisor checks reveal the two primes. The primes rebuild the secret key, and the lock opens.</p>' +
        '<div class="a1-openmsg" aria-live="polite"></div>' +
        '<div class="actions"><button type="button" class="btn break a1-open">Open the lock</button></div>' +
        more('The two checks', '<p>With an even <span class="num">r</span>, let <span class="num">h = a<sup>r/2</sup> mod N</span>. Then <span class="num">gcd(h − 1, N)</span> and <span class="num">gcd(h + 1, N)</span> are the primes. Euclid\'s gcd is fast even for huge numbers.</p>')) +

      step('scale', 7, 'How big is real RSA?',
        '<p>Real RSA is not broken today. The latest estimate for a 2048-bit key is just under a million noisy qubits; today\'s machines have about a thousand.</p>' +
        '<p class="a1-result"><b class="a1-key a1-logical num">4,099</b> error-corrected qubits</p>' +
        '<div class="field"><p class="seg-label">Key size: <span class="num a1-bits">2048</span> bits</p><input type="range" class="a1-bitsr" min="0" max="' + (KEY_BITS.length - 1) + '" step="1" value="' + KEY_BITS.indexOf(2048) + '" aria-label="RSA key size"></div>' +
        more('Error-corrected or noisy?', '<p>An error-corrected (logical) qubit is built from many noisy physical qubits; Shor needs about <span class="num">2n + 3</span> of them for an <span class="num">n</span>-bit key. For RSA-2048 that means about 20 million noisy qubits (Gidney and Ekerå 2019), or under 1 million (Gidney 2025). Today\'s largest machines have about a thousand.</p>')) +

      '  </div>' +
      '</div>';
    function step(name, i, h3, body) {
      return '<section class="step" data-step="' + name + '"><span class="num-tag">' + i + ' / 7</span><h3>' + h3 + '</h3>' + body + '</section>';
    }
    function more(sum, body) { return '<details class="more"><summary>' + sum + '</summary><div>' + body + '</div></details>'; }
  }

  // Base seg: the first 8 bases, plus "More" when the list is long.
  let showAllBases = false;
  function renderBaseSeg() {
    const wrap = dom.root.querySelector('.a1-aseg-wrap');
    wrap.innerHTML = '<div></div>';
    const all = Shor.goodBases(S.N);
    const items = showAllBases || all.length <= 9 ? all.slice() : all.slice(0, 8).concat([{ value: 'more', label: 'More' }]);
    dom.baseSeg = UI.seg(wrap.firstChild, items, S.a, (v) => {
      if (v === 'more') { showAllBases = true; renderBaseSeg(); return; }
      setA(v);
    });
    dom.baseSeg.el = wrap.firstChild;
  }

  function renderTexts() {
    const q = (sel) => dom.root.querySelector(sel);
    const key = (v) => '<b class="a1-key num">' + v + '</b>';
    const n = (v) => '<span class="num">' + v + '</span>';
    const opened = S.opened && S.fac && S.fac.ok;
    // 1. lock
    q('.a1-res-lock').innerHTML = opened ? key(S.N) + ' = ' + n(S.fac.p + ' × ' + S.fac.q) : key(S.N) + ' = ? × ?';
    // 2. rhythm
    q('.a1-r').textContent = String(S.r);
    // 3. waves
    const gap = S.qft.Q / S.r;
    q('.a1-res-waves').innerHTML = 'spikes every ' + (Number.isInteger(gap) ? '' : 'about ') + key(Math.round(gap));
    // 4. measure
    q('.a1-res-measure').innerHTML = S.y == null ? 'no reading yet'
      : 'reading ' + key(S.y) + (S.pf && S.pf.r ? '' : ' <span class="a1-note">missed the spikes</span>');
    q('.a1-measure').textContent = S.history.length ? 'Measure again' : 'Measure';
    q('.a1-hist').innerHTML = S.history.length > 1
      ? 'Earlier readings: ' + S.history.slice(1).map((y) => n(y)).join(', ')
      : '';
    // 5. fraction
    const fm = q('.a1-fracmsg');
    if (S.y == null) fm.innerHTML = '<p class="a1-result">finding a spike…</p>';
    else if (!S.pf.r) fm.innerHTML = '<p class="a1-result">' + (S.y === 0 ? 'reading 0 tells us nothing' : 'that reading missed the spikes') + '</p><button type="button" class="link a1-back">Measure again</button>';
    else fm.innerHTML = '<p class="a1-result">repeats every ' + key(S.pf.r) + '</p><button type="button" class="link a1-back">Measure again</button>';
    // 6. open
    const om = q('.a1-openmsg');
    const ob = q('.a1-open');
    if (!S.pf || !S.pf.r) {
      ob.disabled = true;
      om.innerHTML = '<p class="a1-result">need the repeat length</p><button type="button" class="link a1-back">Measure again</button>';
    } else if (!S.fac || !S.fac.ok) {
      ob.disabled = true;
      const why = S.pf.r % 2 ? 'The repeat length is odd, so this number fails.' : 'With this number the checks only give 1 and ' + S.N + '.';
      om.innerHTML = '<p class="a1-result">no luck this time</p><p class="small">' + why + ' Try another:</p><div class="a1-fixseg"></div>';
      UI.seg(om.querySelector('.a1-fixseg'), workingBases(S.N), null, (b) => retryWith(b));
    } else if (opened) {
      ob.disabled = true;
      const k = Shor.rsaKeys(S.fac.p, S.fac.q);
      om.innerHTML = '<p class="a1-result">lock opened, PIN ' + key(Shor.rsaDecrypt(S.cipher, k.d, S.N).join('')) + '</p>';
    } else {
      ob.disabled = false;
      om.innerHTML = '<p class="a1-result">' + n(S.N) + ' = ' + key(S.fac.p + ' × ' + S.fac.q) + '</p>';
    }
    // 7. scale
    q('.a1-bits').textContent = String(S.bits);
    q('.a1-logical').textContent = fmt(Shor.qubitsForRSA(S.bits).logical);
    if (capEl) capEl.innerHTML = caption(A.scene);
  }

  // Switch to a base that works and run the quantum part again for it.
  function retryWith(b) {
    setA(b);
    for (let i = 0; i < 40; i++) {
      record(Shor.sampleMeasurement(S.qft.probs));
      if (S.fac && S.fac.ok) break;
    }
    updateBars(false);
    renderTexts();
    A.gcdT = 0;
    run('gcd', 700, UI.ease.out, (t) => { A.gcdT = t; });
  }

  function go(name) {
    const el = dom.root.querySelector('.step[data-step="' + name + '"]');
    if (!el) return;
    // phones: the sticky picture sits on top, so land the step just below it (CSS scroll-margin-top on .step)
    if (el.scrollIntoView) el.scrollIntoView({ behavior: UI.reduced ? 'auto' : 'smooth', block: matchMedia('(max-width: 900px)').matches ? 'start' : 'center' });
    scrolly.activate(name);
  }

  /* ------------------------------------------------------------------ */
  /* Autoplay: N = 15, a = 7, measure until useful, open the lock         */
  /* ------------------------------------------------------------------ */

  async function autoplay(opts) {
    if (busy) return false;
    busy = true;
    const pace = opts && opts.pace != null ? opts.pace : (UI.reduced ? 0.25 : 1);
    const wait = (ms) => sleep(ms * pace);
    try {
      go('lock'); dom.nSeg.set(15, true); setN(15);
      await wait(1600);
      go('seq'); if (S.N !== 15) setN(15); setA(7);
      await wait(2400);
      go('waves'); setPlaying(false);
      S.waveY = S.qft.Q / S.r; S.wavePos = S.waveY; dom.ySlider.value = String(S.waveY); cv.drawNow();
      await wait(2000);
      go('measure');
      await wait(900);
      for (let i = 0; i < 16; i++) {
        await measure();
        if (S.fac && S.fac.ok) break;
        await wait(500);
      }
      await wait(700);
      go('fraction');
      await wait(2600);
      go('open');
      await wait(1100);
      await openLock();
      await wait(1600);
      go('scale');
      return true;
    } finally {
      busy = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */

  function init() {
    const root = document.getElementById('act1-root');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = '1';
    const section = root.closest('section');
    if (section) section.classList.add('act1');
    dom.root = root;
    readColours();
    build(root);

    stageEl = root.querySelector('.a1-stage');
    capEl = root.querySelector('.a1-cap');
    barsEl = root.querySelector('.a1-bars');
    dom.ySlider = root.querySelector('.a1-y');
    dom.playBtn = root.querySelector('.a1-play');

    // maths first, then canvases
    S.keys = Shor.rsaKeys(3, 5);
    makePin();
    setA(7, true);

    cv = UI.canvas(root.querySelector('.a1-main'), drawStage);
    bars = UI.bars(barsEl, barOpts());
    loop = UI.loop(stageEl, waveFrame);

    // controls
    dom.nSeg = UI.seg(root.querySelector('.a1-nseg'), [15, 21, 35], 15, (N) => { showAllBases = false; setN(N); });
    renderBaseSeg();
    dom.playBtn.addEventListener('click', () => {
      if (UI.reduced) { // jump to the next spike instead of looping
        const step = S.qft.Q / S.r;
        S.waveY = Math.round((Math.floor(S.waveY / step + 1e-9) + 1) * step) % S.qft.Q;
        dom.ySlider.value = String(S.waveY); cv.drawNow(); return;
      }
      lastNow = 0; S.wavePos = S.waveY; setPlaying(!S.playing);
    });
    dom.ySlider.addEventListener('input', () => {
      setPlaying(false);
      S.waveY = +dom.ySlider.value; S.wavePos = S.waveY;
      cv.drawNow();
    });
    root.querySelector('.a1-measure').addEventListener('click', (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      measure().then(() => { b.disabled = false; });
    });
    root.querySelector('.a1-open').addEventListener('click', () => openLock());
    root.querySelector('.a1-bitsr').addEventListener('input', (ev) => {
      S.bits = KEY_BITS[+ev.target.value];
      renderTexts();
      tweenLogical();
    });
    root.addEventListener('click', (ev) => {
      if (ev.target.closest('.a1-back')) go('measure');
    });
    root.querySelector('.a1-auto').addEventListener('click', () => autoplay());

    renderTexts();
    scrolly = UI.scrolly(root.querySelector('.scrolly'), (name) => { if (cv) setScene(name); });
    setPlaying(false);

    // redraw once web fonts arrive
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { readColours(); cv.drawNow(); bars.update(barOpts(), false); });
  }

  window.Act1 = { state: S, anim: A, autoplay, measure, openLock, setN, setA };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
