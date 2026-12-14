/*
 * main.js — page-level behaviour for "Break It, Then Lock It".
 * Nav highlighting, reading progress, smooth scroll, Mosca calculator,
 * self-check quiz, glossary filter. Plain IIFE, no globals.
 */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- Nav highlighting ---------- */
  function initNav() {
    var links = $all('[data-nav]');
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var sections = Object.keys(byId).map(function (id) { return document.getElementById(id); }).filter(Boolean);

    function setActive(id) {
      links.forEach(function (a) {
        var on = a === byId[id];
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    }

    if ('IntersectionObserver' in window) {
      var visible = {};
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { visible[e.target.id] = e.isIntersecting; });
        // pick the first section (in page order) that is crossing the middle band
        for (var i = 0; i < sections.length; i++) {
          if (visible[sections[i].id]) { setActive(sections[i].id); return; }
        }
      }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
      sections.forEach(function (s) { io.observe(s); });
    }
    setActive('intro');

    // smooth scroll for in-page links (CSS handles it too; this also moves focus for keyboard users)
    $all('a[href^="#"]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        var id = a.getAttribute('href').slice(1);
        var target = id && document.getElementById(id);
        if (!target) return;
        ev.preventDefault();
        target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      });
    });
  }

  /* ---------- Reading progress ---------- */
  function initProgress() {
    var bar = $('#progress-bar');
    if (!bar) return;
    var ticking = false;
    function update() {
      var doc = document.documentElement;
      var max = doc.scrollHeight - doc.clientHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop) / max)) : 0;
      bar.style.width = (p * 100).toFixed(2) + '%';
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- Mosca calculator ---------- */
  function initMosca() {
    var sx = $('#sl-x'), sy = $('#sl-y'), sz = $('#sl-z');
    if (!sx || !sy || !sz) return;
    var ox = $('#out-x'), oy = $('#out-y'), oz = $('#out-z');
    var segX = $('#tl-x'), segY = $('#tl-y'), qLine = $('#tl-z'), danger = $('#tl-danger');
    var maxLabel = $('#tl-max'), verdict = $('#verdict');

    function yrs(n) { return n + (n === 1 ? ' year' : ' years'); }

    function update() {
      var X = +sx.value, Y = +sy.value, Z = +sz.value;
      ox.textContent = X; oy.textContent = Y; oz.textContent = Z;
      sx.setAttribute('aria-valuetext', yrs(X));
      sy.setAttribute('aria-valuetext', yrs(Y));
      sz.setAttribute('aria-valuetext', yrs(Z));

      var span = Math.max(X + Y, Z, 10);
      span = Math.ceil((span * 1.1) / 5) * 5;          // a little headroom, round to 5
      function pct(v) { return (v / span * 100) + '%'; }

      segY.style.left = '0%'; segY.style.width = pct(Y);
      segX.style.left = pct(Y); segX.style.width = pct(X);
      qLine.style.left = 'calc(' + pct(Z) + ' - 1px)';
      qLine.classList.toggle('flip', Z / span > 0.7);
      maxLabel.textContent = '+' + span + ' yrs';

      var risk = X + Y > Z;
      if (risk) {
        danger.style.left = pct(Z);
        danger.style.width = pct(X + Y - Z);
        danger.hidden = false;
      } else {
        danger.hidden = true;
      }

      var gap = Math.abs(X + Y - Z);
      verdict.className = 'verdict ' + (risk ? 'risk' : 'safe');
      if (risk) {
        verdict.innerHTML = '<span aria-hidden="true">✗ </span>At risk: <span class="mono">X + Y = ' + (X + Y) +
          ' &gt; Z = ' + Z + '</span>. Data encrypted with RSA today could still need protecting for ' + yrs(gap) +
          ' after a quantum computer arrives (the striped red zone). Someone who records it now could read it then.';
      } else if (gap === 0) {
        verdict.innerHTML = '<span aria-hidden="true">! </span>Cutting it fine: <span class="mono">X + Y = Z = ' + Z +
          '</span>. Any delay in migrating, or an earlier quantum computer, tips you into danger.';
        verdict.className = 'verdict risk';
      } else {
        verdict.innerHTML = '<span aria-hidden="true">✓ </span>Safe for now: <span class="mono">X + Y = ' + (X + Y) +
          ' &le; Z = ' + Z + '</span>. Your secrets expire ' + yrs(gap) +
          ' before your estimated quantum break, as long as migration really finishes on time.';
      }
    }
    [sx, sy, sz].forEach(function (s) { s.addEventListener('input', update); });
    update();
  }

  /* ---------- Quiz ---------- */
  var QUIZ = [
    {
      q: '1. What does Shor\'s algorithm actually use the quantum computer to find?',
      options: [
        'The two prime factors p and q, directly',
        'The period r: how often aˣ mod N repeats',
        'The RSA private key, by trying every possible key',
        'A random number that happens to divide N'
      ],
      answer: 1,
      why: 'The quantum part only finds the period r of aˣ mod N. Ordinary maths then does the rest: when r is even (and aʳᐟ² ≠ −1 mod N), gcd(aʳᐟ² ± 1, N) gives the factors of N.'
    },
    {
      q: '2. Why does the small random noise matter so much in Learning With Errors?',
      options: [
        'It makes the numbers too large for computers to store',
        'It hides the secret from the person who legitimately decrypts',
        'Without it, simple elimination solves the equations; with it, recovering the secret becomes a hard closest-vector problem on a lattice',
        'It stops quantum computers from running at all'
      ],
      answer: 2,
      why: 'Exact linear equations can be solved step by step (Gaussian elimination). Adding small errors breaks that: you must find the lattice point closest to a noisy target (CVP), which is believed hard even for quantum computers. The real owner has a secret that lets them strip the noise off.'
    },
    {
      q: '3. Does the quantum Fourier transform work by trying all answers at once?',
      options: [
        'Yes: it checks every possible answer in parallel and reports the right one',
        'No: it arranges amplitudes so wrong answers cancel out through interference, and values linked to the period become likely',
        'Yes, but only for numbers smaller than 1,000',
        'No: it is just a faster classical computer'
      ],
      answer: 1,
      why: 'A measurement returns only one outcome, so "trying everything at once" would give you a random answer. The QFT makes amplitudes interfere: contributions to wrong outcomes cancel, and outcomes near multiples of (number of outcomes) ÷ r reinforce. That is why we measure a peak, not a random value.'
    }
  ];

  function initQuiz() {
    var root = $('#quiz');
    if (!root) return;
    var scoreEl = $('#quiz-score');
    var results = new Array(QUIZ.length);

    function renderScore() {
      var answered = results.filter(function (r) { return r !== undefined; }).length;
      var right = results.filter(function (r) { return r === true; }).length;
      if (!answered) { scoreEl.textContent = ''; return; }
      scoreEl.textContent = 'Score: ' + right + ' / ' + QUIZ.length + ' on first tries' +
        (answered === QUIZ.length ? (right === QUIZ.length ? '. Perfect: you can explain this to a friend.' : '. Revisit the explanations above and try again.') : '');
    }

    QUIZ.forEach(function (item, qi) {
      var card = document.createElement('div');
      card.className = 'card q-card';
      var title = document.createElement('p');
      title.className = 'q-title';
      title.id = 'q-title-' + qi;
      title.textContent = item.q;
      card.appendChild(title);

      var opts = document.createElement('div');
      opts.className = 'q-options';
      opts.setAttribute('role', 'group');
      opts.setAttribute('aria-labelledby', title.id);
      card.appendChild(opts);

      var fb = document.createElement('div');
      fb.className = 'q-feedback';
      fb.setAttribute('aria-live', 'polite');
      fb.hidden = true;

      item.options.forEach(function (text, oi) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn q-opt';
        var mark = document.createElement('span');
        mark.className = 'q-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = String.fromCharCode(65 + oi);
        var label = document.createElement('span');
        label.textContent = text;
        b.appendChild(mark); b.appendChild(label);
        b.addEventListener('click', function () {
          var correct = oi === item.answer;
          if (results[qi] === undefined) results[qi] = correct;
          $all('.q-opt', opts).forEach(function (o, k) {
            o.classList.remove('correct', 'wrong');
            o.setAttribute('aria-pressed', k === oi ? 'true' : 'false');
          });
          b.classList.add(correct ? 'correct' : 'wrong');
          if (correct) {
            b.querySelector('.q-mark').textContent = '✓';
            $all('.q-opt', opts).forEach(function (o) { o.disabled = true; });
          } else {
            b.querySelector('.q-mark').textContent = '✗';
          }
          fb.hidden = false;
          fb.className = 'q-feedback ' + (correct ? 'ok' : 'bad');
          fb.innerHTML = '';
          var head = document.createElement('strong');
          head.textContent = correct ? 'Correct. ' : 'Not quite, try another option. ';
          fb.appendChild(head);
          fb.appendChild(document.createTextNode(correct ? item.why : hintFor(qi)));
          renderScore();
        });
        opts.appendChild(b);
      });
      card.appendChild(fb);
      root.appendChild(card);
    });
  }

  function hintFor(qi) {
    return [
      'Hint: the quantum computer answers a question about repetition, not about factors directly.',
      'Hint: think about what happens to step-by-step equation solving when every equation is slightly wrong.',
      'Hint: you only ever get one measurement result. What makes the useful one likely?'
    ][qi];
  }

  /* ---------- Glossary filter ---------- */
  function initGlossary() {
    var input = $('#glossary-filter');
    var list = $('#glossary-list');
    if (!input || !list) return;
    var items = $all('.g-item', list).map(function (el) {
      var dt = el.querySelector('dt');
      return { el: el, dt: dt, html: dt.innerHTML, text: el.textContent.toLowerCase() };
    });
    var empty = $('#glossary-empty');

    function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      items.forEach(function (it) {
        var match = !q || it.text.indexOf(q) !== -1;
        it.el.hidden = !match;
        if (match) shown++;
        // highlight the term name only (definitions contain markup like <sup>)
        if (q && match) {
          var plain = it.dt.textContent;
          var re = new RegExp('(' + escapeRe(q) + ')', 'ig');
          it.dt.innerHTML = plain.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; })
            .replace(re, '<mark>$1</mark>');
        } else {
          it.dt.innerHTML = it.html;
        }
      });
      empty.hidden = shown !== 0;
    });
  }

  /* ---------- Gentle reveal for cards outside the acts ---------- */
  function initReveal() {
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    var els = $all('#intro .card, #closing .card, #closing .table-wrap');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
  }

  function init() {
    initNav();
    initProgress();
    initMosca();
    initQuiz();
    initGlossary();
    initReveal();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
