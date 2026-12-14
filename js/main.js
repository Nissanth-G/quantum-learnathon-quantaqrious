/*
 * main.js — page shell: scroll progress, nav state, Mosca calculator,
 * quiz, glossary filter. Plain IIFE, no globals.
 */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- scroll progress ---------- */
  function initProgress() {
    var bar = $('#progress');
    if (!bar) return;
    var queued = false;
    function update() {
      queued = false;
      var doc = document.documentElement;
      var max = (doc.scrollHeight - window.innerHeight) || 1;
      var p = Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop || 0) / max));
      bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    }
    window.addEventListener('scroll', function () {
      if (!queued) { queued = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- nav: mark the section in view ---------- */
  function initNav() {
    var links = $$('.topnav a[href^="#"]');
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var ids = Object.keys(map);
    var sections = ids.map(function (id) { return document.getElementById(id); }).filter(Boolean);
    if (!sections.length || !window.IntersectionObserver) return;
    function set(id) {
      links.forEach(function (a) {
        if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) set(e.target.id); });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(function (s) { io.observe(s); });
    // the hero clears the mark
    var top = document.getElementById('top');
    if (top) {
      new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) set('');
      }, { rootMargin: '-40% 0px -55% 0px' }).observe(top);
    }
  }

  /* ---------- Mosca calculator ---------- */
  function initMosca() {
    var sx = $('#sl-x'), sy = $('#sl-y'), sz = $('#sl-z');
    if (!sx || !sy || !sz) return;
    var ox = $('#out-x'), oy = $('#out-y'), oz = $('#out-z');
    var barX = $('#tl-x'), barY = $('#tl-y'), risk = $('#tl-risk'), zMark = $('#tl-z');
    var maxLab = $('#tl-max'), verdict = $('#verdict');

    function yrs(n) { return n + (n === 1 ? ' year' : ' years'); }

    function update() {
      var X = +sx.value, Y = +sy.value, Z = +sz.value;
      ox.textContent = X; oy.textContent = Y; oz.textContent = Z;
      sx.setAttribute('aria-valuetext', yrs(X));
      sy.setAttribute('aria-valuetext', yrs(Y));
      sz.setAttribute('aria-valuetext', yrs(Z));

      var span = Math.max(X + Y, Z, 10);
      span = Math.ceil((span * 1.1) / 10) * 10;
      function frac(v) { return (v / span).toFixed(4); }

      // bars and marker span the full track and move by transform only
      var over = X + Y - Z;
      barY.style.transform = 'scaleX(' + frac(Y) + ')';
      barX.style.transform = 'translateX(' + (Y / span * 100).toFixed(3) + '%) scaleX(' + frac(X) + ')';
      risk.style.transform = over > 0
        ? 'translateX(' + (Z / span * 100).toFixed(3) + '%) scaleX(' + frac(over) + ')'
        : 'translateX(' + (Z / span * 100).toFixed(3) + '%) scaleX(0)';
      zMark.style.transform = 'translateX(' + (Z / span * 100).toFixed(3) + '%)';
      zMark.classList.toggle('flip', Z / span > 0.5);
            maxLab.textContent = '+' + span + ' yrs';

      if (over > 0) {
        verdict.innerHTML = '<span class="status-bad">At risk</span> <span class="num">' + X + ' + ' + Y + ' &gt; ' + Z +
          '</span>. Data sent today still needs protecting ' + yrs(over) + ' after a quantum computer could read it.';
      } else if (over === 0) {
        verdict.innerHTML = '<span class="status-bad">Cutting it fine</span> <span class="num">' + X + ' + ' + Y + ' = ' + Z +
          '</span>. Any delay tips you over.';
      } else {
        verdict.innerHTML = '<span class="status-ok">Safe for now</span> <span class="num">' + X + ' + ' + Y + ' &lt; ' + Z +
          '</span>. Your secrets expire ' + yrs(-over) + ' before the break, if the switch finishes on time.';
      }
    }
    [sx, sy, sz].forEach(function (s) { s.addEventListener('input', update); });
    update();
  }

  /* ---------- Quiz: one question at a time ---------- */
  var QUIZ = [
    {
      q: "What does Shor's algorithm use the quantum computer to find?",
      options: ['The two prime factors, directly', 'The period r of aˣ mod N', 'The private key, by trying every key'],
      answer: 1,
      why: 'The quantum part finds only the period r. Ordinary maths, gcd(a^(r/2) ± 1, N), then gives the factors.'
    },
    {
      q: 'Why does the small noise in learning with errors matter?',
      options: ['It makes the numbers too big to store', 'It turns easy elimination into a hard closest-point problem', 'It stops quantum computers from running'],
      answer: 1,
      why: 'Exact equations fall to simple elimination. With noise you must find the nearest lattice point, which is believed hard even for quantum computers.'
    },
    {
      q: 'Does the quantum Fourier transform try every answer at once?',
      options: ['Yes, it checks them all in parallel', 'No, wrong answers cancel by interference'],
      answer: 1,
      why: 'A measurement gives one outcome. Interference makes wrong outcomes cancel, so values near multiples of Q/r become likely.'
    }
  ];

  function initQuiz() {
    var body = $('#quiz-body');
    if (!body) return;
    var i = 0, score = 0;

    function render() {
      if (i >= QUIZ.length) {
        body.innerHTML = '<p class="quiz-done"><span class="num">' + score + ' / ' + QUIZ.length + '</span> ' +
          (score === QUIZ.length ? 'All right. You can explain both acts.' : 'Worth a second look at the acts above.') + '</p>' +
          '<div class="actions"><button type="button" class="link" data-act="again">Try again</button></div>';
        return;
      }
      var it = QUIZ[i];
      body.innerHTML =
        '<p class="quiz-count num">' + (i + 1) + ' / ' + QUIZ.length + '</p>' +
        '<p class="quiz-q" id="quiz-q">' + it.q + '</p>' +
        '<div class="quiz-opts" role="group" aria-labelledby="quiz-q">' +
        it.options.map(function (o, k) {
          return '<button type="button" class="quiz-opt" data-k="' + k + '">' + o + '</button>';
        }).join('') +
        '</div>' +
        '<p class="quiz-why" aria-live="polite"></p>' +
        '<div class="actions quiz-next" hidden><button type="button" class="btn" data-act="next">' +
        (i === QUIZ.length - 1 ? 'See score' : 'Next question') + '</button></div>';
    }

    body.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.act === 'next') { i++; render(); var f = body.querySelector('button'); if (f) f.focus(); return; }
      if (b.dataset.act === 'again') { i = 0; score = 0; render(); return; }
      if (b.dataset.k == null || body.querySelector('.quiz-opt[disabled]')) return;
      var it = QUIZ[i], k = +b.dataset.k, right = k === it.answer;
      if (right) score++;
      $$('.quiz-opt', body).forEach(function (o) {
        o.disabled = true;
        var kk = +o.dataset.k;
        if (kk === it.answer) o.classList.add('is-right');
        else if (kk === k) o.classList.add('is-wrong');
      });
      var why = $('.quiz-why', body);
      why.innerHTML = '<span class="' + (right ? 'status-ok' : 'status-bad') + '">' + (right ? 'Right' : 'Not quite') + '</span> ' + it.why;
      var nx = $('.quiz-next', body);
      nx.hidden = false;
    });
    render();
  }

  /* ---------- Glossary filter ---------- */
  function initGlossary() {
    var input = $('#gloss-filter'), list = $('#gloss-list'), empty = $('#gloss-empty');
    if (!input || !list) return;
    var items = $$('#gloss-list > div');
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      items.forEach(function (it) {
        var hit = !q || it.textContent.toLowerCase().indexOf(q) !== -1;
        it.hidden = !hit;
        if (hit) shown++;
      });
      if (empty) empty.hidden = shown !== 0;
    });
  }

  /* ---------- key-size bars grow when seen ---------- */
  function initSizes() {
    var el = $('#sizes');
    if (!el) return;
    if (!window.IntersectionObserver || (window.UI && UI.reduced)) { el.classList.add('in'); return; }
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { el.classList.add('in'); io.disconnect(); }
    }, { threshold: 0.3 });
    io.observe(el);
  }

  function init() {
    initSizes();
    initProgress();
    initNav();
    initMosca();
    initQuiz();
    initGlossary();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
