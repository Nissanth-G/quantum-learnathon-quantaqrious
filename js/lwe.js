/*
 * lwe.js — the maths behind Act 2 ("Lock It").
 * Owner: Person 1.  Pure functions only, no DOM.
 *
 * Two ideas live here:
 *  1. Lattices: a grid of points made from two basis vectors. Finding the
 *     lattice point closest to a target (CVP) or the shortest non-zero vector
 *     (SVP) is easy with a "good" (short, nearly square) basis and hard with
 *     a "bad" (long, skinny) basis of the very same lattice.
 *  2. Learning With Errors (LWE): equations b = A*s + e (mod q). Without the
 *     small error e, high-school elimination finds the secret s instantly.
 *     With it, the same attack produces garbage. ML-KEM (Kyber) is built on a
 *     structured version of this problem.
 *
 * Works in the browser (window.LWE) and in Node (require('./lwe.js')).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LWE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const mod = (x, q) => ((x % q) + q) % q;

  /** Small seeded random generator (mulberry32) so demos are repeatable. */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const randInt = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1)); // inclusive

  /* ------------------------------------------------------------------ */
  /* 2D lattices                                                        */
  /* ------------------------------------------------------------------ */

  /** A good basis and a bad basis of the SAME lattice. bad = U * good, det(U) = 1. */
  const GOOD_BASIS = [[3, 1], [-1, 3]];
  const UNIMODULAR = [[7, 5], [4, 3]]; // det = 21 - 20 = 1
  function combine(U, B) {
    return [
      [U[0][0] * B[0][0] + U[0][1] * B[1][0], U[0][0] * B[0][1] + U[0][1] * B[1][1]],
      [U[1][0] * B[0][0] + U[1][1] * B[1][0], U[1][0] * B[0][1] + U[1][1] * B[1][1]],
    ];
  }
  const BAD_BASIS = combine(UNIMODULAR, GOOD_BASIS); // [[16, 22], [9, 13]]

  /** Point c0*b0 + c1*b1 for basis rows b0, b1. */
  function latticePoint(basis, c0, c1) {
    return [c0 * basis[0][0] + c1 * basis[1][0], c0 * basis[0][1] + c1 * basis[1][1]];
  }

  /** Coordinates of point t in the basis (may be fractions). */
  function coords(basis, t) {
    const [[a, b], [c, d]] = basis; // rows b0=(a,b), b1=(c,d); t = x*b0 + y*b1
    const det = a * d - b * c;
    return [(t[0] * d - t[1] * c) / det, (a * t[1] - b * t[0]) / det];
  }

  /**
   * All lattice points inside the box [xmin,xmax] x [ymin,ymax].
   * Works for any basis by scanning coefficients wide enough to cover the box.
   */
  function latticePoints(basis, box) {
    const corners = [[box.xmin, box.ymin], [box.xmin, box.ymax], [box.xmax, box.ymin], [box.xmax, box.ymax]].map((p) => coords(basis, p));
    const c0s = corners.map((c) => c[0]), c1s = corners.map((c) => c[1]);
    const pts = [];
    for (let i = Math.floor(Math.min(...c0s)) - 1; i <= Math.ceil(Math.max(...c0s)) + 1; i++) {
      for (let j = Math.floor(Math.min(...c1s)) - 1; j <= Math.ceil(Math.max(...c1s)) + 1; j++) {
        const p = latticePoint(basis, i, j);
        if (p[0] >= box.xmin && p[0] <= box.xmax && p[1] >= box.ymin && p[1] <= box.ymax) pts.push({ x: p[0], y: p[1], c: [i, j] });
      }
    }
    return pts;
  }

  const dist2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;

  /**
   * closestPoint(basis, target): Babai's rounding method.
   * Write the target in basis coordinates, round each coordinate to the
   * nearest whole number, and go back. Great with a good basis, often wrong
   * with a bad one. Returns { point, coeffs, dist }.
   */
  function closestPoint(basis, target) {
    const c = coords(basis, target).map(Math.round);
    const point = latticePoint(basis, c[0], c[1]);
    return { point, coeffs: c, dist: Math.sqrt(dist2(point, target)) };
  }

  /** The true closest lattice point, by searching nearby points (fine in 2D). */
  function exactClosest(basis, target, radius) {
    radius = radius || 12;
    const pts = latticePoints(GOOD_BASIS_OF(basis), {
      xmin: target[0] - radius, xmax: target[0] + radius, ymin: target[1] - radius, ymax: target[1] + radius,
    });
    let best = null;
    for (const p of pts) {
      const d = dist2([p.x, p.y], target);
      if (!best || d < best.d) best = { point: [p.x, p.y], d };
    }
    return { point: best.point, dist: Math.sqrt(best.d) };
  }

  /** Lagrange-Gauss reduction: turns any 2D basis into a good one (2D only!). */
  function reduce2D(basis) {
    let u = basis[0].slice(), v = basis[1].slice();
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1];
    if (dot(u, u) > dot(v, v)) [u, v] = [v, u];
    for (let guard = 0; guard < 1000; guard++) {
      const m = Math.round(dot(u, v) / dot(u, u));
      v = [v[0] - m * u[0], v[1] - m * u[1]];
      if (dot(v, v) >= dot(u, u)) break;
      [u, v] = [v, u];
    }
    return [u, v];
  }
  function GOOD_BASIS_OF(basis) { return reduce2D(basis); }

  /** Shortest non-zero lattice vector (SVP). In 2D, reduction gives it directly. */
  function shortestVector(basis) {
    const [u] = reduce2D(basis);
    return { vector: u, length: Math.hypot(u[0], u[1]) };
  }

  /**
   * How hard is SVP by brute force in n dimensions? Very rough illustration:
   * if each coefficient ranges over 2k+1 values you check (2k+1)^n points.
   */
  function bruteForceCount(n, k) { return Math.pow(2 * (k || 2) + 1, n); }

  /* ------------------------------------------------------------------ */
  /* Toy LWE                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * makeLWE({ n, m, q, noise, seed }):
   *   secret s  : n numbers mod q
   *   A         : m x n random matrix mod q   (public)
   *   e         : m small errors in [-noise, noise]
   *   b = A s + e (mod q)                      (public)
   * Defaults: n = 4, m = 12, q = 97, noise = 1.
   */
  function makeLWE(opts) {
    const o = Object.assign({ n: 4, m: 12, q: 97, noise: 1, seed: 42 }, opts || {});
    const r = rng(o.seed);
    const s = Array.from({ length: o.n }, () => randInt(r, 0, o.q - 1));
    const A = Array.from({ length: o.m }, () => Array.from({ length: o.n }, () => randInt(r, 0, o.q - 1)));
    const e = Array.from({ length: o.m }, () => (o.noise > 0 ? randInt(r, -o.noise, o.noise) : 0));
    const b = A.map((row, i) => mod(row.reduce((acc, aij, j) => acc + aij * s[j], 0) + e[i], o.q));
    return { n: o.n, m: o.m, q: o.q, noise: o.noise, seed: o.seed, A, b, s, e };
  }

  /**
   * encryptBit(pub, bit, seed): Regev-style encryption of one bit.
   * Pick a random subset of the public equations and add them up:
   *   u = sum of rows of A,  v = sum of b + bit * floor(q/2)   (mod q)
   * Returns { u, v, rows }.
   */
  function encryptBit(pub, bit, seed) {
    const r = rng(seed === undefined ? Date.now() : seed);
    let rows = [];
    while (rows.length === 0) rows = pub.A.map((_, i) => i).filter(() => r() < 0.5);
    const u = new Array(pub.n).fill(0);
    let v = 0;
    for (const i of rows) {
      for (let j = 0; j < pub.n; j++) u[j] = mod(u[j] + pub.A[i][j], pub.q);
      v = mod(v + pub.b[i], pub.q);
    }
    v = mod(v + bit * Math.floor(pub.q / 2), pub.q);
    return { u, v, rows };
  }

  /**
   * decryptBit(s, q, ct): v - <u, s> is close to 0 for bit 0 and close to
   * q/2 for bit 1 (the leftover is the sum of the small errors).
   */
  function decryptBit(s, q, ct) {
    const inner = ct.u.reduce((acc, uj, j) => acc + uj * s[j], 0);
    const x = mod(ct.v - inner, q);
    const distTo0 = Math.min(x, q - x), distToHalf = Math.abs(x - q / 2);
    return { bit: distToHalf < distTo0 ? 1 : 0, value: x };
  }

  /** Solve A x = b (mod q, q prime) for a square system. Returns null if singular. */
  function solveMod(A, b, q) {
    const n = A.length;
    const M = A.map((row, i) => row.map((v) => mod(v, q)).concat([mod(b[i], q)]));
    for (let col = 0; col < n; col++) {
      let piv = -1;
      for (let row = col; row < n; row++) if (M[row][col] !== 0) { piv = row; break; }
      if (piv < 0) return null;
      [M[col], M[piv]] = [M[piv], M[col]];
      const inv = modInv(M[col][col], q);
      for (let k = col; k <= n; k++) M[col][k] = mod(M[col][k] * inv, q);
      for (let row = 0; row < n; row++) {
        if (row === col || M[row][col] === 0) continue;
        const f = M[row][col];
        for (let k = col; k <= n; k++) M[row][k] = mod(M[row][k] - f * M[col][k], q);
      }
    }
    return M.map((row) => row[n]);
  }
  function modInv(a, q) {
    let [r0, r1, s0, s1] = [mod(a, q), q, 1, 0];
    while (r1) { const t = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - t * r1]; [s0, s1] = [s1, s0 - t * s1]; }
    return mod(s0, q);
  }

  /**
   * attack(pub): the "high-school algebra" attack.
   * Take n of the equations, solve them exactly with Gaussian elimination
   * (mod q), then check the guess against ALL m equations.
   * With noise = 0 the guess is the real secret. With noise, the guess is
   * wrong and most equations do not check out.
   * Returns { guess, consistent, total, success, matchesSecret }.
   */
  function attack(pub) {
    let guess = null;
    // try sets of n consecutive rows until one is solvable
    for (let start = 0; start + pub.n <= pub.m && !guess; start++) {
      guess = solveMod(pub.A.slice(start, start + pub.n), pub.b.slice(start, start + pub.n), pub.q);
    }
    if (!guess) return { guess: null, consistent: 0, total: pub.m, success: false, matchesSecret: false };
    let consistent = 0;
    pub.A.forEach((row, i) => {
      const lhs = mod(row.reduce((acc, aij, j) => acc + aij * guess[j], 0), pub.q);
      if (lhs === pub.b[i]) consistent++;
    });
    const matchesSecret = pub.s ? guess.every((g, j) => g === pub.s[j]) : null;
    return { guess, consistent, total: pub.m, success: consistent === pub.m, matchesSecret };
  }

  /**
   * "Shor tries again": run the exact QFT histogram on f(x) = (s*x + e_x) mod q.
   * With noise 0, f repeats every q steps, so the QFT shows sharp spikes.
   * With noise, the clean repeat is blurred and the spikes fade as the noise
   * grows (at small noise they are weaker but still clearly there).
   * (An honest analogy: there is no known way to turn lattice problems into
   * a hidden-period problem that Shor's algorithm could solve.)
   * Returns { Q, probs }.
   */
  function noisyPeriodProbs(opts) {
    const o = Object.assign({ s: 5, q: 13, noise: 0, Q: 256, seed: 7 }, opts || {});
    const r = rng(o.seed);
    const f = [];
    for (let x = 0; x < o.Q; x++) {
      const e = o.noise > 0 ? randInt(r, -o.noise, o.noise) : 0;
      f.push(mod(o.s * x + e, o.q));
    }
    // group x by output value, then sum the waves for each group
    const groups = new Map();
    f.forEach((v, x) => { if (!groups.has(v)) groups.set(v, []); groups.get(v).push(x); });
    const probs = new Array(o.Q).fill(0);
    for (let y = 0; y < o.Q; y++) {
      let total = 0;
      for (const xs of groups.values()) {
        let re = 0, im = 0;
        for (const x of xs) { const ang = 2 * Math.PI * x * y / o.Q; re += Math.cos(ang); im += Math.sin(ang); }
        total += re * re + im * im;
      }
      probs[y] = total / (o.Q * o.Q);
    }
    return { Q: o.Q, probs, f };
  }

  /**
   * How spiky is a histogram? Biggest probability (ignoring y = 0, which
   * always lights up and tells us nothing) times the number of bars.
   * Flat noise gives about 1; clean spikes give much more.
   */
  function peakiness(probs) { return Math.max(...probs.slice(1)) * probs.length; }


  /* ------------------------------------------------------------------ */
  /* 3D lattices (for the 3D view in js/lattice3d.js)                   */
  /* ------------------------------------------------------------------ */

  /**
   * A good basis and a bad basis of the SAME 3D lattice.
   * BAD_BASIS_3D = UNIMODULAR_3D * GOOD_BASIS_3D, with det(UNIMODULAR_3D) = 1,
   * so both make exactly the same points. Rows are the basis vectors.
   */
  const GOOD_BASIS_3D = [[3, 1, 0], [-1, 3, 1], [1, -1, 3]];
  const UNIMODULAR_3D = [[4, 3, 2], [3, 3, 1], [2, 2, 1]]; // det = 1
  function mul3(U, B) {
    return U.map((u) => [0, 1, 2].map((k) => u[0] * B[0][k] + u[1] * B[1][k] + u[2] * B[2][k]));
  }
  const BAD_BASIS_3D = mul3(UNIMODULAR_3D, GOOD_BASIS_3D);

  function det3(B) {
    const [[a, b, c], [d, e, f], [g, h, i]] = B;
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  }
  const len3 = (v) => Math.hypot(v[0], v[1], v[2]);

  /** Point c0*b0 + c1*b1 + c2*b2. */
  function latticePoint3(basis, c) {
    return [0, 1, 2].map((k) => c[0] * basis[0][k] + c[1] * basis[1][k] + c[2] * basis[2][k]);
  }

  /** Coordinates of point t in the basis (may be fractions): solves t = c * B. */
  function coords3(basis, t) {
    const D = det3(basis);
    const col = (k) => basis.map((row, j) => (j === k ? t : row)); // Cramer's rule on rows
    return [0, 1, 2].map((k) => det3(col(k)) / D);
  }

  /** All lattice points within distance R of the origin, for any basis. */
  function latticePoints3(basis, R) {
    // |c_k| <= R * |k-th coordinate of each unit axis| summed; simple safe bound:
    const bound = [0, 1, 2].map((k) => {
      let m = 0;
      for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) m += Math.abs(coords3(basis, e)[k]);
      return Math.ceil(R * m) + 1;
    });
    const pts = [];
    for (let i = -bound[0]; i <= bound[0]; i++)
      for (let j = -bound[1]; j <= bound[1]; j++)
        for (let k = -bound[2]; k <= bound[2]; k++) {
          const p = latticePoint3(basis, [i, j, k]);
          if (len3(p) <= R + 1e-9) pts.push({ p, c: [i, j, k] });
        }
    return pts;
  }

  /** Shortest non-zero vector, found exactly by checking every point up to the shortest basis vector. */
  function shortestVector3(basis) {
    const R = Math.min(...basis.map(len3));
    let best = null;
    for (const { p } of latticePoints3(basis, R)) {
      const L = len3(p);
      if (L > 1e-9 && (!best || L < best.length - 1e-9)) best = { vector: p, length: L };
    }
    return best;
  }

  /** Babai rounding in 3D: round the basis coordinates of t to whole numbers. */
  function closestPoint3(basis, t) {
    const c = coords3(basis, t).map(Math.round);
    const point = latticePoint3(basis, c);
    return { point, coeffs: c, dist: len3([point[0] - t[0], point[1] - t[1], point[2] - t[2]]) };
  }

  /**
   * noisyDecode3({ basis, noise, count, seed }): the 3D version of the
   * closest-vector game. Take `count` random lattice points, nudge each by a
   * small error (each coordinate uniform in [-noise, noise]), then try to
   * recover the original point with Babai rounding in the given basis.
   * Returns { correct, total, samples: [{ truth, noisy, guess, ok }] }.
   */
  function noisyDecode3(opts) {
    const o = Object.assign({ basis: GOOD_BASIS_3D, noise: 1, count: 60, seed: 5 }, opts || {});
    const r = rng(o.seed);
    const samples = [];
    let correct = 0;
    for (let i = 0; i < o.count; i++) {
      const truth = latticePoint3(GOOD_BASIS_3D, [randInt(r, -2, 2), randInt(r, -2, 2), randInt(r, -2, 2)]);
      const noisy = truth.map((x) => x + (r() * 2 - 1) * o.noise);
      const guess = closestPoint3(o.basis, noisy).point;
      const ok = guess.every((x, k) => Math.abs(x - truth[k]) < 1e-9);
      if (ok) correct++;
      samples.push({ truth, noisy, guess, ok });
    }
    return { correct, total: o.count, samples };
  }

  return {
    mod, rng, GOOD_BASIS, BAD_BASIS, latticePoint, coords, latticePoints,
    closestPoint, exactClosest, reduce2D, shortestVector, bruteForceCount,
    makeLWE, encryptBit, decryptBit, solveMod, attack, noisyPeriodProbs, peakiness,
    GOOD_BASIS_3D, BAD_BASIS_3D, UNIMODULAR_3D, det3, latticePoint3, coords3, latticePoints3,
    shortestVector3, closestPoint3, noisyDecode3,
  };
});
