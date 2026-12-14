/*
 * hero.js — the opening animation on #hero-canvas.
 * A ~10 s loop told in thin lines:
 *   1. a vermilion padlock (today's RSA lock);
 *   2. a regular wave pattern (a nod to period finding) washes in, the lock cracks open;
 *   3. it dissolves into a cobalt lattice with two basis arrows and faint noise;
 *      a new lock forms from the lattice and holds while the waves pass through.
 * Reduced motion: one still frame of the lattice lock.
 */
(function () {
  'use strict';
  if (!window.UI) return;
  var el = document.getElementById('hero-canvas');
  if (!el || !el.getContext) return;
  var cap = document.getElementById('hero-cap');

  var L = 10;                      // loop length, seconds
  var C = {};                      // resolved colours
  function colours() {
    C.ink = UI.css('--ink'); C.ink3 = UI.css('--ink-3');
    C.brk = UI.css('--break'); C.brkW = UI.css('--break-wash');
    C.lck = UI.css('--lock'); C.lckW = UI.css('--lock-wash');
    C.mono = UI.css('--mono');
  }
  colours();

  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var seg = function (t, a, b) { return clamp((t - a) / (b - a)); };
  var smooth = function (v) { return v * v * (3 - 2 * v); };
  var eo = UI.ease.out, eio = UI.ease.inOut;

  /* ---------- geometry, rebuilt on resize ---------- */
  var G = null;
  function build(w, h) {
    var S = Math.min(w, h) * 0.9;
    var cx = w / 2, cy = h / 2 + S * 0.01;
    var bodyW = 0.46 * S, bodyH = 0.36 * S, R = 0.135 * S, tt = 0.028 * S, legs = 0.07 * S;
    var top = cy - (R + tt + legs + bodyH) / 2;
    var sc = top + R + tt, bodyTop = sc + legs, bodyBot = bodyTop + bodyH;
    var kx = cx, ky = bodyTop + bodyH * 0.42, kr = 0.042 * S;
    var g = Math.max(14, S * 0.06);
    var b1 = { x: g, y: 0 }, b2 = { x: g * 0.42, y: g * 0.88 };
    var ox = cx, oy = bodyTop + bodyH / 2;

    function inLock(x, y) {
      var m = g * 0.28;
      if (Math.abs(x - cx) <= bodyW / 2 - m && y >= bodyTop + m && y <= bodyBot - m) {
        if (Math.hypot(x - kx, y - ky) < kr * 1.5) return false;
        if (Math.abs(x - kx) < kr * 0.9 && y > ky && y < ky + bodyH * 0.3) return false;
        return true;
      }
      var band = tt + g * 0.36;
      if (y <= sc) return Math.abs(Math.hypot(x - cx, y - sc) - R) <= band;
      if (y < bodyTop + m) return Math.abs(Math.abs(x - cx) - R) <= band;
      return false;
    }

    // lattice points covering the canvas
    var dots = [];
    var J = Math.ceil(h / b2.y / 2) + 2, I = Math.ceil(w / g / 2) + J + 2;
    var maxD = Math.hypot(w, h) / 2;
    for (var j = -J; j <= J; j++) {
      for (var i = -I; i <= I; i++) {
        var x = ox + i * b1.x + j * b2.x, y = oy + i * b1.y + j * b2.y;
        if (x < -g || x > w + g || y < -g || y > h + g) continue;
        var hsh = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
        hsh -= Math.floor(hsh);
        dots.push({
          x: x, y: y, lock: inLock(x, y),
          p1: hsh * 6.283, p2: hsh * 17.1,
          d: Math.hypot(x - cx, y - cy) / maxD,
        });
      }
    }
    // basis arrows start from the lattice point nearest the lock's lower left
    var tx = cx - bodyW / 2 - g * 1.2, ty = bodyBot + g * 0.6;
    if (ty > h - g * 1.4) ty = h - g * 1.4;
    var jj = Math.round((ty - oy) / b2.y);
    var ii = Math.round((tx - ox - jj * b2.x) / b1.x);
    var a0 = { x: ox + ii * b1.x + jj * b2.x, y: oy + jj * b2.y };

    G = { w: w, h: h, S: S, cx: cx, cy: cy, bodyW: bodyW, bodyH: bodyH, R: R, tt: tt, sc: sc,
      bodyTop: bodyTop, bodyBot: bodyBot, kx: kx, ky: ky, kr: kr, g: g, b1: b1, b2: b2, a0: a0, dots: dots };
  }

  /* ---------- drawing helpers ---------- */
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function shacklePath(ctx) {
    ctx.beginPath();
    ctx.moveTo(G.cx - G.R, G.bodyTop + G.tt);
    ctx.lineTo(G.cx - G.R, G.sc);
    ctx.arc(G.cx, G.sc, G.R, Math.PI, 0);
    ctx.lineTo(G.cx + G.R, G.bodyTop + G.tt);
  }

  // A hollow, outlined lock. open: 0..1 lifts and swings the shackle.
  function drawLock(ctx, stroke, wash, open, crack, a) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // shackle: lift, then pivot on the right leg
    ctx.save();
    var lift = open * G.S * 0.06;
    var px = G.cx + G.R, py = G.bodyTop - lift;
    ctx.translate(0, -lift);
    ctx.translate(px, py + lift); ctx.rotate(0.28 * eio(clamp(open * 1.4 - 0.4))); ctx.translate(-px, -(py + lift));
    shacklePath(ctx);
    ctx.strokeStyle = stroke; ctx.lineWidth = G.tt * 2 + 1.5; ctx.stroke();
    ctx.strokeStyle = wash; ctx.lineWidth = Math.max(1, G.tt * 2 - 1.5); ctx.stroke();
    ctx.restore();
    // body
    var x = G.cx - G.bodyW / 2;
    rrect(ctx, x, G.bodyTop, G.bodyW, G.bodyH, G.S * 0.035);
    ctx.fillStyle = wash; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
    // keyhole
    ctx.fillStyle = stroke;
    ctx.beginPath(); ctx.arc(G.kx, G.ky, G.kr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(G.kx - G.kr * 0.45, G.ky); ctx.lineTo(G.kx - G.kr * 0.75, G.ky + G.bodyH * 0.27);
    ctx.lineTo(G.kx + G.kr * 0.75, G.ky + G.bodyH * 0.27); ctx.lineTo(G.kx + G.kr * 0.45, G.ky); ctx.closePath(); ctx.fill();
    // fine break lines from the keyhole
    if (crack > 0) {
      ctx.strokeStyle = stroke; ctx.lineWidth = 1.25;
      var rays = [-2.5, -1.85, -0.6, 0.35, 2.75, 3.6];
      for (var k = 0; k < rays.length; k++) {
        var an = rays[k], r0 = G.kr * 1.7, len = G.S * (0.05 + 0.025 * (k % 3)) * eo(crack);
        var mx = Math.cos(an + 0.25) * (r0 + len * 0.5), my = Math.sin(an + 0.25) * (r0 + len * 0.5);
        ctx.beginPath();
        ctx.moveTo(G.kx + Math.cos(an) * r0, G.ky + Math.sin(an) * r0);
        ctx.lineTo(G.kx + mx, G.ky + my);
        ctx.lineTo(G.kx + Math.cos(an - 0.1) * (r0 + len), G.ky + Math.sin(an - 0.1) * (r0 + len));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Regular sine ripples sweeping left to right. front: x of the leading edge.
  function drawWaves(ctx, t, front, a, col) {
    if (a <= 0) return;
    var n = 7, lam = Math.max(48, G.S * 0.21), amp = G.S * 0.016, fade = G.w * 0.18;
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    for (var k = 0; k < n; k++) {
      var y0 = G.h * (k + 0.5) / n;
      ctx.globalAlpha = a * (0.5 + 0.5 * Math.sin(k * 0.9 + 1));
      ctx.beginPath();
      var started = false;
      for (var x = 0; x <= Math.min(G.w, front); x += 4) {
        var env = smooth(clamp((front - x) / fade));
        var y = y0 + amp * env * Math.sin((x / lam) * 6.283 - t * 3.2 + k * 0.6);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function arrow(ctx, x0, y0, x1, y1, col, p) {
    if (p <= 0) return;
    var x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p;
    var an = Math.atan2(y - y0, x - x0), hd = 6;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x - Math.cos(an) * hd * 0.6, y - Math.sin(an) * hd * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - Math.cos(an - 0.4) * hd, y - Math.sin(an - 0.4) * hd);
    ctx.lineTo(x - Math.cos(an + 0.4) * hd, y - Math.sin(an + 0.4) * hd);
    ctx.closePath(); ctx.fill();
  }

  // The lattice: faint dots everywhere, the lock's dots firmer, noise jitter on each.
  function drawLattice(ctx, t, appear, form, outline, noiseT) {
    if (appear <= 0) return;
    var g = G.g;
    ctx.save();
    for (var k = 0; k < G.dots.length; k++) {
      var d = G.dots[k];
      var a = smooth(clamp(appear * 1.6 - d.d * 0.6));
      if (a <= 0) continue;
      var f = d.lock ? smooth(clamp(form * 1.5 - (d.y - G.bodyTop + G.R) / (G.bodyH + G.R * 2) * 0.5)) : 0;
      // noise: a small satellite that wanders around the point
      var jx = Math.cos(noiseT * 0.9 + d.p1) * g * 0.2, jy = Math.sin(noiseT * 1.15 + d.p2) * g * 0.2;
      ctx.globalAlpha = a * (0.22 + 0.2 * f);
      ctx.fillStyle = C.lck;
      ctx.beginPath(); ctx.arc(d.x + jx, d.y + jy, 1, 0, 6.283); ctx.fill();
      if (f > 0) {
        ctx.globalAlpha = a * f * 0.18;
        ctx.strokeStyle = C.lck; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(d.x, d.y, g * 0.3, 0, 6.283); ctx.stroke();
      }
      ctx.globalAlpha = a * (0.28 + 0.72 * f);
      ctx.beginPath(); ctx.arc(d.x, d.y, 1.3 + 1.2 * f, 0, 6.283); ctx.fill();
    }
    ctx.restore();
    // a hairline silhouette so the shape reads at a glance
    if (outline > 0) {
      ctx.save();
      ctx.globalAlpha = outline * 0.5;
      ctx.strokeStyle = C.lck; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      shacklePath(ctx); ctx.stroke();
      rrect(ctx, G.cx - G.bodyW / 2, G.bodyTop, G.bodyW, G.bodyH, G.S * 0.035); ctx.stroke();
      ctx.restore();
    }
  }

  var lastCap = '';
  function caption(text, cls) {
    if (!cap || text === lastCap) return;
    lastCap = text;
    cap.textContent = text;
    cap.className = 'hero-cap ' + cls;
  }

  /* ---------- the story ---------- */
  var T = 0;
  function scene(ctx, w, h) {
    if (!G || G.w !== w || G.h !== h) build(w, h);
    var t = T;
    var fadeAll = 1 - smooth(seg(t, 9.4, 10));
    ctx.save();
    ctx.globalAlpha = 1;

    // 1–2: waves wash in, lock cracks as the front passes its centre
    var front = -0.1 * w + seg(t, 0.8, 3.8) * 1.3 * w;
    var tc = 0.8 + (G.cx + 0.1 * w) / (1.3 * w) * 3.0;
    var open = eo(seg(t, tc, tc + 0.9));
    var crack = seg(t, tc - 0.1, tc + 0.5);
    var lockA = smooth(seg(t, 0, 0.8)) * (1 - smooth(seg(t, 4.4, 5.4)));
    var wave1A = 0.55 * (1 - smooth(seg(t, 4.3, 5.2)));

    // 3: lattice appears, basis arrows draw, the new lock forms
    var appear = seg(t, 4.5, 6.0) * fadeAll;
    var form = seg(t, 5.8, 7.0) * fadeAll;
    var outline = smooth(seg(t, 6.6, 7.4)) * fadeAll;
    var arr = eo(seg(t, 5.4, 6.3)) * fadeAll;

    // 4: waves pass again, the lattice lock does not move
    var front2 = -0.1 * w + seg(t, 7.0, 9.6) * 1.3 * w;
    var wave2A = 0.4 * smooth(seg(t, 7.0, 7.4)) * fadeAll;

    drawLattice(ctx, t, appear, form, outline, t);
    if (t < 5.3) drawWaves(ctx, t, front, wave1A, C.ink3);
    if (t > 7.0) drawWaves(ctx, t, front2, wave2A, C.ink3);
    drawLock(ctx, C.brk, C.brkW, open, crack, lockA);

    if (arr > 0) {
      var a0 = G.a0;
      ctx.globalAlpha = 1;
      arrow(ctx, a0.x, a0.y, a0.x + G.b1.x, a0.y + G.b1.y, C.lck, arr);
      arrow(ctx, a0.x, a0.y, a0.x + G.b2.x, a0.y + G.b2.y, C.lck, arr);
      ctx.globalAlpha = arr;
      ctx.fillStyle = C.lck; ctx.font = '500 11px ' + C.mono; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText('b₁', a0.x + G.b1.x + 5, a0.y + G.b1.y);
      ctx.fillText('b₂', a0.x + G.b2.x + 5, a0.y + G.b2.y + 4);
    }
    ctx.restore();

    if (t < tc) caption("Today's lock", 'break');
    else if (t < 4.8) caption('A wave pattern picks it', 'break');
    else if (t < 7.0) caption('A new lock, made from a lattice', 'lock');
    else caption('The waves pass. It holds.', 'lock');
  }

  // reduced motion: a single still frame, the lattice lock with its basis
  function still(ctx, w, h) {
    if (!G || G.w !== w || G.h !== h) build(w, h);
    drawLattice(ctx, 0, 1, 1, 1, 0);
    var a0 = G.a0;
    arrow(ctx, a0.x, a0.y, a0.x + G.b1.x, a0.y + G.b1.y, C.lck, 1);
    arrow(ctx, a0.x, a0.y, a0.x + G.b2.x, a0.y + G.b2.y, C.lck, 1);
    caption('A new lock, made from a lattice', 'lock');
  }

  var c = UI.canvas(el, UI.reduced ? still : scene);
  if (UI.reduced) return;

  var t0 = null;
  UI.loop(el, function (now) {
    if (t0 == null) t0 = now;
    T = ((now - t0) / 1000) % L;
    c.drawNow();
  }).start();
})();
