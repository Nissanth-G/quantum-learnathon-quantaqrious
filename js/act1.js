/*
 * act1.js — Act 1 "Break It": how Shor's algorithm breaks a toy RSA vault.
 * Owner: Person 2 (UI).  All maths comes from js/shor.js (window.Shor).
 *
 * Layout: 7 numbered step cards inside <div id="act1-root">.
 *   1 The lock        (pick N, see public key + encrypted PIN)
 *   2 Pick a guess a  (a^x mod N chart, repeat length r shaded)
 *   3 Quantum step    (QFT probability spikes, "Measure" button)
 *   4 Spike -> r      (continued fractions table)
 *   5 Factors         (gcd lines)
 *   6 Unlock          (compute d, decrypt PIN, vault animation)
 *   7 Scale it up     (key-size slider, qubit estimates)
 * Steps unlock in order (a card gets the class "locked" until the one before
 * it is done) but every card stays visible so the page can be scrolled.
 *
 * To extend: add a render function, call it from the matching set*() action,
 * and add its unlock rule in refreshLocks().
 */
(function () {
  'use strict';

  var Shor = window.Shor;

  /* ------------------------------------------------------------------ */
  /* Constants and state                                                 */
  /* ------------------------------------------------------------------ */

  // The three toy moduli and their true factors (only used to MAKE the key;
  // the attacker side of the page never reads these).
  var MODULI = { 15: [3, 5], 21: [3, 7], 35: [5, 7] };

  // Key sizes for the "scale it up" slider (bits).
  var KEY_BITS = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 3072, 4096];

  // Everything the page knows right now. Reset downstream fields when an
  // upstream choice changes (see setN / setA).
  var S = {
    N: null, keys: null, pin: [], cipher: [], // step 1
    a: null, r: null,                          // step 2 (r = true period, for the chart)
    qft: null, history: [], y: null,           // step 3
    pf: null,                                  // step 4 (periodFromPeak result)
    fac: null,                                 // step 5 (factors result)
    opened: false,                             // step 6
    bitsIndex: KEY_BITS.indexOf(2048),         // step 7
    autoplaying: false
  };

  var root; // #act1-root

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function $(id) { return document.getElementById(id); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  // Theme colours come from the CSS variables in style.css.
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }
  function theme() {
    return {
      text: cssVar('--text', '#e6e8ef'),
      muted: cssVar('--muted', '#9aa3b2'),
      accent: cssVar('--accent', '#a78bfa'),
      lock: cssVar('--lock', '#2dd4bf'),
      ok: cssVar('--ok', '#22c55e'),
      danger: cssVar('--danger', '#ef4444'),
      warn: cssVar('--warn', '#f59e0b')
    };
  }

  // Turn "#rrggbb" into rgba() so we can make faint bands.
  function alpha(color, a) {
    var m = /^#([0-9a-f]{6})$/i.exec(color.trim());
    if (!m) return color;
    var n = parseInt(m[1], 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // Shared Plotly look: transparent, themed text, no toolbar.
  function baseLayout(extra) {
    var t = theme();
    var layout = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: t.text, size: 13 },
      margin: { l: 56, r: 16, t: 28, b: 48 },
      showlegend: false,
      xaxis: { gridcolor: alpha(t.muted, 0.15), zerolinecolor: alpha(t.muted, 0.3) },
      yaxis: { gridcolor: alpha(t.muted, 0.15), zerolinecolor: alpha(t.muted, 0.3) },
      bargap: 0.15
    };
    for (var k in extra) {
      if (typeof extra[k] === 'object' && !Array.isArray(extra[k]) && layout[k]) {
        for (var j in extra[k]) layout[k][j] = extra[k][j];
      } else layout[k] = extra[k];
    }
    return layout;
  }
  var PLOT_CONFIG = { responsive: true, displayModeBar: false };

  function plot(id, data, layout) {
    var node = $(id);
    if (!node) return;
    if (!window.Plotly) {
      node.innerHTML = '<p class="note">Charts need Plotly, which did not load. Check your internet connection.</p>';
      return;
    }
    window.Plotly.react(node, data, layout, PLOT_CONFIG);
  }

  // A row of pill buttons. opts: {values, current, label(v), aria(v), onPick(v)}
  function renderPills(container, opts) {
    container.innerHTML = '';
    opts.values.forEach(function (v) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill a1-pill' + (v === opts.current ? ' active' : '');
      b.textContent = opts.label ? opts.label(v) : String(v);
      b.setAttribute('aria-label', opts.aria(v));
      b.setAttribute('aria-pressed', v === opts.current ? 'true' : 'false');
      b.addEventListener('click', function () { opts.onPick(v); });
      container.appendChild(b);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Page skeleton                                                       */
  /* ------------------------------------------------------------------ */

  function stepCard(n, title, body, why) {
    return '' +
      '<section class="card a1-step" id="a1-s' + n + '" data-step="' + n + '" aria-labelledby="a1-s' + n + '-title">' +
      '  <header class="a1-step-head">' +
      '    <span class="a1-num" aria-hidden="true">' + n + '</span>' +
      '    <div class="a1-step-titles">' +
      '      <div class="step-label">Step ' + n + ' of 7</div>' +
      '      <h3 id="a1-s' + n + '-title">' + title + '</h3>' +
      '    </div>' +
      '    <span class="a1-lockhint" aria-hidden="true">Finish step ' + (n - 1) + ' first</span>' +
      '    <span class="a1-done-badge" aria-hidden="true">Done</span>' +
      '  </header>' +
      '  <div class="a1-body">' + body + '</div>' +
      '  <p class="a1-why"><strong>Why it matters:</strong> ' + why + '</p>' +
      '</section>';
  }

  // Inline SVG padlock. The shackle group lifts and swings when .open is set.
  var LOCK_SVG = '' +
    '<svg class="a1-lock-svg" viewBox="0 0 64 72" aria-hidden="true">' +
    '  <g class="a1-shackle"><path d="M18 34 V22 a14 14 0 0 1 28 0 V34" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></g>' +
    '  <rect x="8" y="32" width="48" height="36" rx="8" fill="currentColor"/>' +
    '  <circle cx="32" cy="48" r="5" fill="var(--bg, #0b0d14)"/>' +
    '  <rect x="30" y="50" width="4" height="10" rx="2" fill="var(--bg, #0b0d14)"/>' +
    '</svg>';

  // The vault box (lock icon + 4 digits). Drawn in step 1 and again in step 6,
  // so the opening animation happens where the user is looking.
  function vaultInner() {
    return '' +
      '    <div class="a1-vault-top"><span class="a1-lock">' + LOCK_SVG + '</span>' +
      '    <div><div class="a1-box-label">Vault PIN</div><div class="a1-small a1-vault-status"></div></div></div>' +
      '    <div class="a1-digits mono" aria-live="polite"></div>';
  }

  function buildSkeleton() {
    root.innerHTML = '' +
      '<div class="a1-intro">' +
      '  <p>RSA has protected much of the internet for decades. Its secret is one hard puzzle: <strong>split a big number N into its two prime factors</strong>. ' +
      '  Here you will break a tiny RSA vault the way a quantum computer would, step by step.</p>' +
      '  <div class="controls a1-intro-controls">' +
      '    <button type="button" class="btn btn-primary" id="a1-autoplay" aria-label="Auto-play steps 2 to 6 with N = 15 and a = 7">&#9654; Auto-play the attack (N = 15, a = 7)</button>' +
      '    <button type="button" class="btn btn-ghost" id="a1-reset" aria-label="Reset Act 1 to the start">Start over</button>' +
      '  </div>' +
      '  <ol class="a1-progress" id="a1-progress" aria-label="Progress through Act 1"></ol>' +
      '</div>' +

      stepCard(1, 'The lock: a toy RSA vault',
        '<p>Pick the size of the lock. Real RSA uses an N with over 600 digits; we use tiny ones so you can see every number.</p>' +
        '<div class="controls a1-pills" id="a1-n-pills" role="group" aria-label="Choose N"></div>' +
        '<div class="grid-2 a1-grid">' +
        '  <div class="a1-box">' +
        '    <div class="a1-box-label">Public key (everyone sees this)</div>' +
        '    <div class="a1-key mono" id="a1-pubkey"></div>' +
        '    <p class="a1-small">Anyone can <em>lock</em> a message with (N, e). To <em>unlock</em> you need the private number d, and you can only work out d if you know the two prime factors of N.</p>' +
        '  </div>' +
        '  <div class="a1-box a1-vault">' + vaultInner() +
        '    <button type="button" class="btn btn-ghost a1-small-btn" id="a1-newpin" aria-label="Make a new random PIN">New PIN</button>' +
        '  </div>' +
        '</div>',
        'this is the same lock that protects bank logins and messages, only with bigger numbers.') +

      stepCard(2, 'Pick a guess a and watch the pattern',
        '<p>Pick any number a that shares no factor with N. Then compute a<sup>x</sup> mod N for x = 0, 1, 2, ... (multiply by a each time, keep the remainder after dividing by N).</p>' +
        '<div class="controls a1-pills" id="a1-a-pills" role="group" aria-label="Choose a guess a"></div>' +
        '<div class="chart a1-chart" id="a1-seq-chart" role="img" aria-label="Bar chart of a to the power x mod N, which repeats"></div>' +
        '<p class="callout" id="a1-seq-text">Pick a value of a above.</p>',
        'the repeat length r is the key that unlocks the factors (Step 5).') +

      stepCard(3, 'The quantum step: find r with interference',
        '<div class="a1-reg mono" id="a1-reg"></div>' +
        '<p>The quantum computer prepares the x register in a <strong>superposition</strong> of every x (a weighted mix, not many separate tries), computes a<sup>x</sup> mod N into a second register, and then we measure that answer register. ' +
        'What remains in the x register are only the x values that give that same answer, and they are <strong>evenly spaced r apart</strong>.</p>' +
        '<p>The <strong>quantum Fourier transform (QFT)</strong> turns that spacing into a pattern. Each x acts like a wave. The waves line up (add together) only at y values near multiples of Q/r, and cancel out everywhere else. So a measurement usually lands on a spike. One measurement gives one number, never all of them.</p>' +
        '<div class="chart a1-chart" id="a1-qft-chart" role="img" aria-label="Bar chart of measurement probabilities after the quantum Fourier transform, showing evenly spaced spikes"></div>' +
        '<div class="controls">' +
        '  <button type="button" class="btn btn-primary" id="a1-measure" aria-label="Run the quantum computer once and measure y">Measure</button>' +
        '  <span class="a1-small">Each click = one run of the quantum computer. Results are random, following the chart.</span>' +
        '</div>' +
        '<div class="a1-history" id="a1-history" aria-live="polite"></div>',
        'this is the only step that needs a quantum computer. It finds r in a number of steps that grows slowly with the size of N.') +

      stepCard(4, 'From a spike to r',
        '<div id="a1-cf"><p class="a1-small">Measure in step 3 first.</p></div>',
        'one measured number plus some school maths (fractions) gives r. No guessing.') +

      stepCard(5, 'Turn r into the factors',
        '<div id="a1-fac"><p class="a1-small">Find r in step 4 first.</p></div>',
        'once r is known, an ordinary computer finishes the job in a blink using gcd (greatest common divisor).') +

      stepCard(6, 'Unlock the vault',
        '<div id="a1-unlock"><p class="a1-small">Find the factors in step 5 first.</p></div>',
        'with the factors, the private key d follows at once. Every message ever locked with this key can now be read.') +

      stepCard(7, 'Scale it up: is real RSA in danger?',
        '<label class="a1-slider-label" for="a1-bits">RSA key size: <strong class="mono" id="a1-bits-out"></strong></label>' +
        '<input type="range" id="a1-bits" min="0" max="' + (KEY_BITS.length - 1) + '" step="1" aria-label="RSA key size in bits">' +
        '<div class="a1-ticks mono" aria-hidden="true"><span>4</span><span>64</span><span>1024</span><span>4096</span></div>' +
        '<div class="a1-bigstat"><span class="a1-bignum mono" id="a1-logical"></span><span id="a1-logical-text"></span></div>' +
        '<div class="chart a1-chart a1-chart-short" id="a1-scale-chart" role="img" aria-label="Log scale chart comparing qubits needed with qubits available today"></div>' +
        '<div id="a1-scale-text"></div>',
        'data stolen today can be stored and decrypted later. That is why the world is switching to new locks now (Act 2).');

    // progress dots
    var prog = $('a1-progress');
    for (var i = 1; i <= 7; i++) {
      var li = document.createElement('li');
      li.id = 'a1-prog-' + i;
      li.innerHTML = '<a href="#a1-s' + i + '" aria-label="Go to step ' + i + '">' + i + '</a>';
      prog.appendChild(li);
    }

    $('a1-autoplay').addEventListener('click', autoplay);
    $('a1-reset').addEventListener('click', function () { setN(15); scrollTo(1); });
    $('a1-newpin').addEventListener('click', function () { makePin(); renderStep1(); });
    $('a1-measure').addEventListener('click', function () { measure(); });
    var slider = $('a1-bits');
    slider.value = S.bitsIndex;
    slider.addEventListener('input', function () { S.bitsIndex = Number(slider.value); renderStep7(); });
  }

  /* ------------------------------------------------------------------ */
  /* Actions (change state, then re-render what depends on it)           */
  /* ------------------------------------------------------------------ */

  // Make a random 4-digit PIN. Digits 2..9 (0 and 1 encrypt to themselves,
  // which would look like a leak); we also prefer digits whose ciphertext
  // differs from the digit, so the lock visibly scrambles them.
  function makePin() {
    var e = S.keys.e, N = S.N;
    var nice = [];
    for (var m = 2; m <= 9; m++) if (Shor.modPow(m, e, N) !== m) nice.push(m);
    if (nice.length < 2) nice = [2, 3, 4, 5, 6, 7, 8, 9];
    // shuffle, then take 4 (distinct digits when there are enough of them)
    var pool = nice.slice().sort(function () { return Math.random() - 0.5; });
    S.pin = [0, 1, 2, 3].map(function (i) { return pool.length >= 4 ? pool[i] : pool[Math.floor(Math.random() * pool.length)]; });
    S.cipher = Shor.rsaEncrypt(S.pin, e, N);
    S.opened = false;
  }

  function setN(N) {
    S.N = N;
    S.keys = Shor.rsaKeys(MODULI[N][0], MODULI[N][1]);
    makePin();
    S.a = null; S.r = null;
    clearFromStep3();
    renderStep1();
    renderStep2();
    renderStep3();
    refreshLocks();
  }

  function setA(a) {
    S.a = a;
    S.r = Shor.period(a, S.N);
    clearFromStep3();
    S.qft = Shor.qftProbs(a, S.N);
    renderStep2();
    renderStep3();
    refreshLocks();
  }

  function clearFromStep3() {
    S.qft = null; S.history = []; S.y = null; S.pf = null; S.fac = null; S.opened = false;
    renderStep4(); renderStep5(); renderStep6();
  }

  // One run of the quantum computer. forceY lets auto-play pick a result.
  function measure(forceY) {
    if (!S.qft) return;
    var y = (forceY !== undefined) ? forceY : Shor.sampleMeasurement(S.qft.probs);
    var pf = Shor.periodFromPeak(y, S.N, S.a, S.qft.Q);
    S.history.unshift({ y: y, r: pf.r });
    if (S.history.length > 10) S.history.pop();
    selectMeasurement(y);
    return pf;
  }

  // Use a measured y (latest, or one picked from the history) for step 4.
  function selectMeasurement(y) {
    S.y = y;
    S.pf = Shor.periodFromPeak(y, S.N, S.a, S.qft.Q);
    S.fac = S.pf.r ? Shor.factors(S.a, S.N, S.pf.r) : null;
    S.opened = false;
    renderStep3();
    renderStep4();
    renderStep5();
    renderStep6();
    refreshLocks();
  }

  /* ------------------------------------------------------------------ */
  /* Step renderers                                                      */
  /* ------------------------------------------------------------------ */

  function renderStep1() {
    renderPills($('a1-n-pills'), {
      values: [15, 21, 35], current: S.N,
      label: function (v) { return 'N = ' + v; },
      aria: function (v) { return 'Use the lock N = ' + v; },
      onPick: setN
    });
    $('a1-pubkey').innerHTML = 'N = <strong>' + S.N + '</strong><br>e = <strong>' + S.keys.e + '</strong>';
    renderVault();
  }

  // Draw the PIN digits (encrypted, or decrypted if the vault is open).
  function renderVault(decrypted) {
    var vaults = root.querySelectorAll('.a1-vault');
    Array.prototype.forEach.call(vaults, function (v) {
      var box = v.querySelector('.a1-digits');
      box.innerHTML = '';
      S.cipher.forEach(function (c, i) {
        var d = document.createElement('span');
        d.className = 'a1-digit' + (decrypted ? ' revealed' : '');
        d.innerHTML = '<span class="a1-digit-val">' + (decrypted ? decrypted[i] : c) + '</span>';
        box.appendChild(d);
      });
      v.classList.toggle('open', !!decrypted);
      v.querySelector('.a1-lock').classList.toggle('open', !!decrypted);
      v.querySelector('.a1-vault-status').innerHTML = decrypted
        ? '<span class="ok-text">Open!</span> Each digit c became c<sup>d</sup> mod N.'
        : 'Locked. Each digit m became m<sup>e</sup> mod N.';
    });
  }

  function renderStep2() {
    var t = theme();
    renderPills($('a1-a-pills'), {
      values: Shor.goodBases(S.N), current: S.a,
      label: function (v) { return 'a = ' + v; },
      aria: function (v) { return 'Use the guess a = ' + v; },
      onPick: setA
    });
    if (!S.a) {
      $('a1-seq-text').innerHTML = 'Pick a value of a above. Any of these works as a first try.';
      plot('a1-seq-chart', [], baseLayout({
        xaxis: { title: { text: 'x' } }, yaxis: { title: { text: 'a^x mod N' }, range: [0, S.N] },
        annotations: [{ text: 'Pick a to draw the pattern', showarrow: false, xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, font: { color: t.muted } }]
      }));
      return;
    }
    var r = S.r;
    var count = Math.max(3 * r + 2, 12);
    var seq = Shor.sequence(S.a, S.N, count);
    var xs = seq.map(function (_, i) { return i; });

    // Shade every block of length r, alternating, and draw a line at each multiple of r.
    var shapes = [], annotations = [];
    for (var k = 0; k * r < count; k++) {
      shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: k * r - 0.5, x1: Math.min((k + 1) * r, count) - 0.5, y0: 0, y1: 1,
        fillcolor: alpha(t.accent, k % 2 ? 0.05 : 0.14), line: { width: 0 }, layer: 'below' });
      if (k > 0) {
        shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: k * r - 0.5, x1: k * r - 0.5, y0: 0, y1: 1, line: { color: t.accent, width: 1.5, dash: 'dot' } });
        annotations.push({ x: k * r - 0.5, y: 1, xref: 'x', yref: 'paper', yanchor: 'bottom', showarrow: false,
          text: (k === 1 ? 'r' : k + 'r') + ' = ' + k * r, font: { color: t.accent, size: 12 } });
      }
    }
    plot('a1-seq-chart', [{
      type: 'bar', x: xs, y: seq,
      marker: { color: seq.map(function (v) { return v === 1 ? t.ok : t.accent; }) },
      text: seq.map(String), textposition: 'outside', cliponaxis: false,
      hovertemplate: 'x = %{x}<br>' + S.a + '^%{x} mod ' + S.N + ' = %{y}<extra></extra>'
    }], baseLayout({
      shapes: shapes, annotations: annotations, margin: { t: 34 },
      xaxis: { title: { text: 'x (the power)' }, dtick: count > 24 ? 2 : 1 },
      yaxis: { title: { text: S.a + '^x mod ' + S.N }, range: [0, S.N * 1.15] }
    }));
    var first = seq.slice(0, r).join(', ');
    $('a1-seq-text').innerHTML = 'The values go <span class="mono">' + first + '</span>, then start again. ' +
      'This pattern repeats every <strong>r = ' + r + '</strong> steps (green bars are where it hits 1). ' +
      'Here we can just look, because N is tiny. For a 2048-bit N the pattern is far too long to list, so finding r is the hard part for a normal computer.';
  }

  function renderStep3() {
    var t = theme();
    var reg = Shor.registerSize(S.N);
    $('a1-reg').innerHTML = 'Counting register: <strong>t = ' + reg.t + ' qubits</strong>, so it can hold a superposition of Q = 2<sup>' + reg.t + '</sup> = <strong>' + fmt(reg.Q) + '</strong> values of x ' +
      '<span class="a1-small">(we pick Q at least N<sup>2</sup> = ' + fmt(S.N * S.N) + ' so the spikes come out sharp).</span>';

    if (!S.qft) {
      plot('a1-qft-chart', [], baseLayout({
        xaxis: { title: { text: 'measured value y' } }, yaxis: { title: { text: 'probability' } },
        annotations: [{ text: 'Pick a in step 2 first', showarrow: false, xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, font: { color: t.muted } }]
      }));
      $('a1-history').innerHTML = '';
      $('a1-measure').disabled = true;
      return;
    }
    $('a1-measure').disabled = false;
    var q = S.qft, ys = q.probs.map(function (_, i) { return i; });
    var spacing = q.Q / q.r;

    // faint guide lines at every multiple of Q/r
    var shapes = [];
    for (var k = 0; k < q.r; k++) {
      shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: k * spacing, x1: k * spacing, y0: 0, y1: 1, line: { color: alpha(t.muted, 0.45), width: 1, dash: 'dot' } });
    }
    var annotations = [{ xref: 'paper', yref: 'paper', x: 1, y: 1.02, xanchor: 'right', yanchor: 'bottom', showarrow: false,
      text: 'dotted lines: multiples of Q/r = ' + fmt(q.Q) + '/' + q.r + ' = ' + (Math.round(spacing * 100) / 100), font: { size: 11, color: t.muted } }];
    if (S.y !== null) {
      shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: S.y, x1: S.y, y0: 0, y1: 1, line: { color: t.warn, width: 3 } });
      annotations.push({ x: S.y, y: Math.max.apply(null, q.probs), xref: 'x', yref: 'y', text: 'you measured y = ' + S.y,
        showarrow: true, arrowcolor: t.warn, ax: S.y > q.Q * 0.7 ? -60 : 60, ay: -24, font: { color: t.warn }, bgcolor: 'rgba(0,0,0,0.55)' });
    }
    plot('a1-qft-chart', [{
      type: 'bar', x: ys, y: q.probs, marker: { color: t.accent }, width: Math.max(1, q.Q / 256),
      hovertemplate: 'y = %{x}<br>P = %{y:.4f}<extra></extra>'
    }], baseLayout({
      shapes: shapes, annotations: annotations, bargap: 0, margin: { t: 34 },
      xaxis: { title: { text: 'measured value y (0 to Q - 1)' }, range: [-q.Q * 0.01, q.Q * 1.01] },
      yaxis: { title: { text: 'probability' } }
    }));

    // measurement history pills (click one to reuse it in step 4)
    var h = $('a1-history');
    if (!S.history.length) { h.innerHTML = '<span class="a1-small">No measurements yet.</span>'; return; }
    h.innerHTML = '<span class="a1-small">Your runs (newest first, click one to use it):</span> ';
    S.history.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill a1-pill a1-hist ' + (m.r ? 'good' : 'bad') + (m.y === S.y ? ' active' : '');
      b.textContent = 'y = ' + m.y;
      b.setAttribute('aria-label', 'Use measurement y = ' + m.y + (m.r ? ', which gives r = ' + m.r : ', which gives no r'));
      b.addEventListener('click', function () { selectMeasurement(m.y); });
      h.appendChild(b);
    });
  }

  function renderStep4() {
    var box = $('a1-cf');
    if (!box) return;
    if (S.y === null || !S.pf) { box.innerHTML = '<p class="a1-small">Press <strong>Measure</strong> in step 3 first.</p>'; return; }
    var Q = S.qft.Q, pf = S.pf;
    var html = '<p>You measured <strong class="mono">y = ' + S.y + '</strong>. The spikes sit near multiples of Q/r, so ' +
      '<span class="mono">y / Q = ' + S.y + ' / ' + fmt(Q) + ' &asymp; ' + (S.y / Q).toFixed(4) + '</span> should be close to a simple fraction s / r.</p>';
    if (S.y === 0) {
      html += '<p class="callout"><span class="bad-text">' + pf.reason + '</span> The spike at 0 is the s = 0 case: 0 / r tells us nothing about r. ' +
        'This happens about 1 time in r. Press <strong>Measure</strong> again.</p>';
      box.innerHTML = html; return;
    }
    html += '<p>Continued fractions find the best simple fractions close to y / Q, using only denominators smaller than N. ' +
      'Terms: <span class="mono">[' + pf.terms.join('; ') + ']</span>. We test each denominator q: is a<sup>q</sup> mod N = 1?</p>';
    html += '<div class="a1-table-wrap"><table class="a1-table"><thead><tr><th scope="col">Fraction p/q</th><th scope="col">Value</th><th scope="col">a<sup>q</sup> mod N</th><th scope="col">Result</th></tr></thead><tbody>';
    pf.steps.forEach(function (s) {
      var val = Shor.modPow(S.a, s.q, S.N);
      var res;
      if (s.works === s.q) res = '<span class="ok-text">&#10003; works: r = ' + s.q + '</span>';
      else if (s.works) res = '<span class="ok-text">&#10003; q itself fails, but its small multiple ' + s.works + ' works</span>';
      else res = '<span class="bad-text">&#10007; no</span>';
      html += '<tr><td class="mono">' + s.p + '/' + s.q + '</td><td class="mono">' + (s.p / s.q).toFixed(4) + '</td>' +
        '<td class="mono">' + S.a + '<sup>' + s.q + '</sup> mod ' + S.N + ' = ' + val + '</td><td>' + res + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if (pf.r) {
      html += '<p class="callout"><span class="ok-text">Found r = ' + pf.r + '.</span> Check: ' + S.a + '<sup>' + pf.r + '</sup> mod ' + S.N + ' = ' +
        Shor.modPow(S.a, pf.r, S.N) + '. The quantum computer found the repeat length without listing the pattern.</p>';
    } else {
      html += '<p class="callout"><span class="bad-text">' + (pf.reason || 'No r this time.') + '</span> Unlucky runs happen; that is normal. Press <strong>Measure</strong> again.</p>';
    }
    box.innerHTML = html;
  }

  function renderStep5() {
    var box = $('a1-fac');
    if (!box) return;
    if (!S.pf || !S.pf.r) { box.innerHTML = '<p class="a1-small">Find r in step 4 first.</p>'; return; }
    var a = S.a, N = S.N, r = S.pf.r, fac = S.fac;
    var html = '<p>Since a<sup>r</sup> mod N = 1, the number a<sup>r</sup> - 1 = (a<sup>r/2</sup> - 1)(a<sup>r/2</sup> + 1) is a multiple of N. ' +
      'So each bracket probably shares a factor with N, and gcd finds it fast.</p>';
    if (r % 2 !== 0) {
      html += '<div class="a1-math mono">r = ' + r + ' is odd, so r/2 is not a whole number.</div>';
    } else {
      var half = Shor.modPow(a, r / 2, N);
      html += '<div class="a1-math mono">' +
        a + '<sup>r/2</sup> mod ' + N + ' = ' + a + '<sup>' + (r / 2) + '</sup> mod ' + N + ' = <strong>' + half + '</strong><br>';
      if (half === N - 1) {
        html += half + ' = ' + N + ' - 1, which is -1 mod N, so both gcds give only 1 or N.';
      } else {
        html += 'gcd(' + half + ' - 1, ' + N + ') = gcd(' + (half - 1) + ', ' + N + ') = <strong>' + Shor.gcd(half - 1, N) + '</strong><br>' +
          'gcd(' + half + ' + 1, ' + N + ') = gcd(' + (half + 1) + ', ' + N + ') = <strong>' + Shor.gcd(half + 1, N) + '</strong>';
      }
      html += '</div>';
    }
    if (fac && fac.ok) {
      html += '<p class="callout a1-win"><span class="ok-text">Cracked:</span> <span class="mono a1-big">' + N + ' = ' + fac.p + ' &times; ' + fac.q + '</span></p>';
    } else {
      // Real Shor behaviour: some a fail. Suggest bases that do work for this N.
      var good = Shor.goodBases(N).filter(function (b) {
        if (b === a) return false;
        var f = Shor.factors(b, N, Shor.period(b, N));
        return f.ok;
      }).slice(0, 6);
      html += '<p class="callout"><span class="bad-text">No luck with a = ' + a + '.</span> ' + ((fac && fac.reason) || 'r is odd. Pick another a.') +
        ' This is normal in Shor\'s algorithm: a random a works at least half the time, so you just try another.</p>' +
        '<div class="controls" id="a1-retry"><span class="a1-small">Try:</span></div>';
      box.innerHTML = html;
      var retry = $('a1-retry');
      good.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'pill a1-pill';
        btn.textContent = 'a = ' + b;
        btn.setAttribute('aria-label', 'Go back and try a = ' + b);
        btn.addEventListener('click', function () { setA(b); scrollTo(2); });
        retry.appendChild(btn);
      });
      return;
    }
    box.innerHTML = html;
  }

  function renderStep6() {
    var box = $('a1-unlock');
    if (!box) return;
    if (!S.fac || !S.fac.ok) {
      box.innerHTML = '<p class="a1-small">Find the factors in step 5 first.</p>';
      if (S.cipher.length) renderVault();
      return;
    }
    var p = S.fac.p, q = S.fac.q;
    var k = Shor.rsaKeys(p, q);
    // The attacker knows e from the public key; rsaKeys picks e the same way, so check it matches.
    var d = (k.e === S.keys.e) ? k.d : Shor.modInverse(S.keys.e, k.phi);
    var html = '<div class="a1-math mono">' +
      '&phi; = (p - 1)(q - 1) = (' + p + ' - 1)(' + q + ' - 1) = <strong>' + k.phi + '</strong><br>' +
      'd = the number with e &times; d mod &phi; = 1 &rarr; d = <strong>' + d + '</strong>' +
      '<span class="a1-small"> (check: ' + S.keys.e + ' &times; ' + d + ' mod ' + k.phi + ' = ' + ((S.keys.e * d) % k.phi) + ')</span>' +
      '</div>';
    if (d === S.keys.e) html += '<p class="a1-small">With numbers this tiny, d happens to equal e. In real RSA, d is a huge number nobody could guess.</p>';
    html += '<div class="controls"><button type="button" class="btn btn-primary" id="a1-open" aria-label="Decrypt the PIN with d and open the vault">' +
      (S.opened ? 'Vault is open' : '&#128275; Open the vault') + '</button></div>' +
      '<div class="a1-box a1-vault a1-vault-6">' + vaultInner() + '</div>' +
      '<div id="a1-open-result" aria-live="polite"></div>';
    box.innerHTML = html;
    var btn = $('a1-open');
    btn.disabled = S.opened;
    btn.addEventListener('click', function () { openVault(d); });
    if (S.opened) { renderVault(Shor.rsaDecrypt(S.cipher, d, S.N)); showOpenResult(d); }
    else renderVault();
  }

  // Decrypt digit by digit with a short stagger, then show the result.
  function openVault(d) {
    if (S.opened) return;
    S.opened = true;
    var cipherRef = S.cipher; // if the user changes N mid-animation, stop
    var plain = Shor.rsaDecrypt(S.cipher, d, S.N);
    $('a1-open').disabled = true;
    $('a1-open').textContent = 'Vault is open';
    Array.prototype.forEach.call(root.querySelectorAll('.a1-vault, .a1-lock'), function (el) { el.classList.add('open'); });
    // animate the digits in every vault box (step 1 and step 6)
    var vaults = root.querySelectorAll('.a1-vault');
    plain.forEach(function (m, i) {
      setTimeout(function () {
        if (S.cipher !== cipherRef || !S.opened) return;
        Array.prototype.forEach.call(vaults, function (v) {
          var el = v.querySelectorAll('.a1-digit')[i];
          if (!el) return;
          el.classList.add('flip');
          setTimeout(function () { el.querySelector('.a1-digit-val').textContent = m; el.classList.add('revealed'); }, 220);
        });
        if (i === plain.length - 1) setTimeout(function () {
          if (S.cipher !== cipherRef || !S.opened) return;
          renderVault(plain); showOpenResult(d); refreshLocks();
        }, 600);
      }, 350 + i * 350);
    });
  }

  function showOpenResult(d) {
    var plain = Shor.rsaDecrypt(S.cipher, d, S.N);
    var same = plain.join('') === S.pin.join('');
    var out = $('a1-open-result');
    if (!out) return;
    out.innerHTML = '<p class="callout a1-win">' +
      '<span class="mono">' + S.cipher.join(' ') + '</span> &rarr; each c<sup>' + d + '</sup> mod ' + S.N + ' &rarr; ' +
      '<strong class="mono a1-big">' + plain.join(' ') + '</strong><br>' +
      (same ? '<span class="ok-text">The PIN is ' + plain.join('') + '. Vault opened without ever being told the secret.</span>'
            : '<span class="bad-text">Decryption did not match.</span>') + '</p>';
  }

  function renderStep7() {
    var t = theme();
    var bits = KEY_BITS[S.bitsIndex];
    var res = Shor.qubitsForRSA(bits);
    $('a1-bits-out').textContent = fmt(bits) + ' bits';
    $('a1-bits').setAttribute('aria-valuetext', fmt(bits) + ' bits');
    $('a1-logical').textContent = fmt(res.logical);
    $('a1-logical-text').innerHTML = ' perfect (logical) qubits to run Shor on a ' + fmt(bits) + '-bit key <span class="a1-small">(2n + 3 = 2 &times; ' + bits + ' + 3, Beauregard\'s circuit)</span>';

    // Log-scale comparison. Logical qubits are error-free; real hardware has
    // noisy physical qubits, and error correction needs many per logical one.
    var narrow = root.clientWidth > 0 && root.clientWidth < 560;
    var labels = narrow
      ? ['This key (logical)', 'Today (noisy)', 'RSA-2048, 2025', 'RSA-2048, 2019']
      : ['Logical qubits, this key', 'Largest machines today (noisy, about)', 'RSA-2048 estimate, 2025 (noisy)', 'RSA-2048 estimate, 2019 (noisy)'];
    var vals = [res.logical, 1000, 1e6, 2e7];
    var shown = ['' + fmt(res.logical), '~1,000', '< 1 million', '~20 million'];
    plot('a1-scale-chart', [{
      type: 'bar', orientation: 'h', y: labels, x: vals, text: shown, textposition: 'outside', cliponaxis: false,
      marker: { color: [t.accent, t.muted, t.warn, t.danger] },
      hovertemplate: '%{y}: %{text}<extra></extra>'
    }], baseLayout({
      margin: { l: narrow ? 120 : 230, r: 80, t: 10, b: 40 },
      xaxis: { type: 'log', title: { text: 'qubits (log scale: each grid step is 10x)' }, range: [0, 8.2] },
      yaxis: { autorange: 'reversed', automargin: true }
    }));

    $('a1-scale-text').innerHTML = '' +
      '<p>Real qubits are noisy, so each perfect qubit must be built from many physical ones (error correction). Published estimates for breaking <strong>RSA-2048</strong> were about ' +
      '<strong>20 million</strong> noisy qubits (Gidney and Ekera, 2019) and <strong>under one million</strong> (Gidney, 2025). ' +
      'Today\'s largest machines have on the order of a thousand qubits.</p>' +
      '<p>A normal computer\'s best method (the number field sieve) slows down far faster as keys grow than Shor\'s algorithm does, which is why RSA-2048 is safe from today\'s computers.</p>' +
      '<p class="callout"><strong>So RSA-2048 is not broken yet.</strong> But attackers can <strong>harvest now, decrypt later</strong>: record encrypted traffic today and unlock it once a big enough quantum computer exists. ' +
      'Secrets that must stay secret for years are already at risk. <a href="#act2-root">Act 2 shows the new lock that resists this.</a></p>';
  }

  /* ------------------------------------------------------------------ */
  /* Locks, progress and auto-play                                       */
  /* ------------------------------------------------------------------ */

  function refreshLocks() {
    // done[n] = step n is finished; step n+1 unlocks when step n is done.
    var done = {
      1: !!S.N,
      2: !!S.a,
      3: S.history.length > 0,
      4: !!(S.pf && S.pf.r),
      5: !!(S.fac && S.fac.ok),
      6: S.opened,
      7: false
    };
    for (var n = 1; n <= 7; n++) {
      var card = $('a1-s' + n);
      var unlocked = n === 1 || n === 7 || done[n - 1];
      card.classList.toggle('locked', !unlocked);
      card.classList.toggle('done', !!done[n]);
      card.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
      var li = $('a1-prog-' + n);
      li.className = done[n] ? 'done' : (unlocked ? 'open' : '');
    }
  }

  function scrollTo(n) {
    var card = $('a1-s' + n);
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Runs steps 2-6 with N = 15, a = 7 so a judge can see the whole attack quickly.
  function autoplay() {
    if (S.autoplaying) return;
    S.autoplaying = true;
    var btn = $('a1-autoplay');
    btn.disabled = true;
    btn.textContent = 'Playing...';
    var finish = function () { S.autoplaying = false; btn.disabled = false; btn.innerHTML = '&#9654; Auto-play the attack (N = 15, a = 7)'; };
    Promise.resolve()
      .then(function () { setN(15); scrollTo(1); return sleep(1400); })
      .then(function () { setA(7); scrollTo(2); return sleep(2200); })
      .then(function () { scrollTo(3); return sleep(1200); })
      .then(function measureLoop() {
        // Real random measurements; after a few unlucky tries pick a spike so the demo always ends.
        var tries = 0;
        function once() {
          tries++;
          var pf = tries < 4 ? measure() : measure(S.qft.peaks[1]);
          if (pf && pf.r) return sleep(1800);
          return sleep(900).then(once);
        }
        return once();
      })
      .then(function () { scrollTo(4); return sleep(2400); })
      .then(function () { scrollTo(5); return sleep(2400); })
      .then(function () { scrollTo(6); return sleep(1200); })
      .then(function () { var b = $('a1-open'); if (b && !S.opened) b.click(); return sleep(2600); })
      .then(finish, function (err) { finish(); if (window.console) console.error(err); });
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */

  function init() {
    root = $('act1-root');
    if (!root) return;
    if (!Shor) { root.innerHTML = '<p class="note">Act 1 needs js/shor.js, which did not load.</p>'; return; }
    buildSkeleton();
    setN(15);
    renderStep7();
    refreshLocks();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Small handle for teammates and debugging (e.g. Act1.autoplay() from the console).
  window.Act1 = { state: S, autoplay: autoplay, setN: setN, setA: setA, measure: measure };
})();
