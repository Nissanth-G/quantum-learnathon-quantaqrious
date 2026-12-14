/*
 * shor.js — the maths behind Act 1 ("Break It").
 * Owner: Person 1.  Pure functions only, no DOM.
 *
 * Everything here is exact for the small numbers we use (N = 15, 21, 35).
 * We do NOT simulate qubits one by one. Instead we compute the exact
 * probability that an ideal quantum computer running Shor's period-finding
 * circuit would measure each value. That is the same histogram a perfect
 * simulator (or Qiskit) gives, just much faster.
 *
 * Works in the browser (window.Shor) and in Node (require('./shor.js')).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Greatest common divisor (Euclid). */
  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }

  /** (base ^ exp) mod m, using BigInt so nothing overflows. */
  function modPow(base, exp, m) {
    let r = 1n, b = BigInt(base) % BigInt(m), e = BigInt(exp);
    const M = BigInt(m);
    if (b < 0n) b += M;
    while (e > 0n) {
      if (e & 1n) r = (r * b) % M;
      b = (b * b) % M;
      e >>= 1n;
    }
    return Number(r);
  }

  /** Modular inverse of a mod m, or null if it does not exist. */
  function modInverse(a, m) {
    let [oldR, r] = [((a % m) + m) % m, m];
    let [oldS, s] = [1, 0];
    while (r !== 0) {
      const q = Math.floor(oldR / r);
      [oldR, r] = [r, oldR - q * r];
      [oldS, s] = [s, oldS - q * s];
    }
    if (oldR !== 1) return null;
    return ((oldS % m) + m) % m;
  }

  /** The values a^x mod N for x = 0..count-1 (the "repeating chart"). */
  function sequence(a, N, count) {
    const out = [];
    let v = 1;
    for (let x = 0; x < count; x++) { out.push(v); v = (v * a) % N; }
    return out;
  }

  /** Bases a with 1 < a < N and gcd(a, N) = 1 (the ones worth trying). */
  function goodBases(N) {
    const out = [];
    for (let a = 2; a < N; a++) if (gcd(a, N) === 1) out.push(a);
    return out;
  }

  /**
   * period(a, N): smallest r > 0 with a^r mod N = 1.
   * This is the answer Shor's algorithm finds. We compute it classically
   * here only to check the quantum part and to label the charts.
   */
  function period(a, N) {
    if (gcd(a, N) !== 1) throw new Error('a and N must share no factor (gcd(a, N) must be 1)');
    let v = a % N, r = 1;
    while (v !== 1) { v = (v * a) % N; r++; if (r > N) throw new Error('no period found'); }
    return r;
  }

  /**
   * Size of the counting register: Q = 2^t with N^2 <= Q < 2N^2
   * (the standard choice from Shor's paper).
   */
  function registerSize(N) {
    let t = 0;
    while ((1 << t) < N * N) t++;
    return { t, Q: 1 << t };
  }

  /**
   * qftProbs(a, N): exact probability of measuring each y in 0..Q-1 after
   * the quantum Fourier transform in Shor's circuit.
   *
   * After the modular-exponentiation step, the counting register holds the
   * x values that share one value of a^x mod N. Those x values are evenly
   * spaced r apart. The QFT makes their waves add up (interfere
   * constructively) only at y close to multiples of Q/r, and cancel out
   * everywhere else. That is why the chart shows spikes.
   *
   * Formula: P(y) = (1/Q^2) * sum_{k=0}^{r-1} |sum_{j=0}^{m_k-1} e^{2 pi i y j r / Q}|^2
   * where m_k = number of x < Q with x = k (mod r).
   *
   * Returns { Q, t, r, probs: number[], peaks: number[] } where peaks are the
   * y values with the biggest probabilities (sorted by y).
   */
  function qftProbs(a, N) {
    const r = period(a, N);
    const { Q, t } = registerSize(N);
    const probs = new Array(Q);
    const counts = [];
    for (let k = 0; k < r; k++) counts.push(Math.ceil((Q - k) / r));
    for (let y = 0; y < Q; y++) {
      const half = Math.PI * y * r / Q; // theta / 2
      const s = Math.sin(half);
      let total = 0;
      for (let k = 0; k < r; k++) {
        const m = counts[k];
        if (Math.abs(s) < 1e-12) total += m * m;
        else { const num = Math.sin(m * half); total += (num * num) / (s * s); }
      }
      probs[y] = total / (Q * Q);
    }
    // the r biggest values are the peaks (one near each multiple of Q/r)
    const order = probs.map((p, y) => [p, y]).sort((u, v) => v[0] - u[0]);
    const peaks = order.slice(0, r).map(([, y]) => y).sort((u, v) => u - v);
    return { Q, t, r, probs, peaks };
  }

  /**
   * Draw one measurement result from a probability list (simulates
   * "running the quantum computer once"). rng is optional (defaults to Math.random).
   */
  function sampleMeasurement(probs, rng) {
    const u = (rng || Math.random)();
    let acc = 0;
    for (let y = 0; y < probs.length; y++) { acc += probs[y]; if (u < acc) return y; }
    return probs.length - 1;
  }

  /** Continued-fraction convergents p/q of the fraction num/den. */
  function convergents(num, den) {
    const terms = [];
    let n = num, d = den;
    while (d !== 0) { const q = Math.floor(n / d); terms.push(q); [n, d] = [d, n - q * d]; }
    const out = [];
    let [p0, p1] = [1, terms[0]];
    let [q0, q1] = [0, 1];
    out.push({ p: p1, q: q1 });
    for (let i = 1; i < terms.length; i++) {
      [p0, p1] = [p1, terms[i] * p1 + p0];
      [q0, q1] = [q1, terms[i] * q1 + q0];
      out.push({ p: p1, q: q1 });
    }
    return { terms, convergents: out };
  }

  /**
   * periodFromPeak(peak, N, a, Q): turn one measured value into a guess for r.
   * peak / Q is very close to some fraction s / r. Continued fractions find
   * the best fractions with denominator below N. If a is given we check each
   * denominator (and its small multiples, in case s and r shared a factor)
   * and return the first q with a^q mod N = 1.
   *
   * Returns { r: number|null, steps: [{p, q, works}], terms }.
   * r is null when this measurement was unlucky (e.g. peak = 0) — just run again.
   */
  function periodFromPeak(peak, N, a, Q) {
    Q = Q || registerSize(N).Q;
    if (peak === 0) return { r: null, steps: [], terms: [0], reason: 'Measured 0, which tells us nothing. Measure again.' };
    const g = gcd(peak, Q);
    const { terms, convergents: cs } = convergents(peak / g, Q / g);
    const steps = [];
    let found = null;
    for (const c of cs) {
      if (c.p === 0 || c.q === 1) continue; // 0/1 and 1/1 say nothing about r, skip them
      if (c.q >= N || c.q === 0) break;
      // Shor's rule: only a fraction within 1/(2Q) of y/Q can be j/r. Anything
      // farther away came from a measurement that missed the spikes.
      const close = Math.abs(peak / Q - c.p / c.q) <= 1 / (2 * Q);
      let works = null;
      if (!close) { steps.push({ p: c.p, q: c.q, works: a === undefined ? null : false, close }); continue; }
      if (a !== undefined) {
        works = false;
        for (let mult = 1; mult * c.q < N + 1; mult++) {
          if (modPow(a, mult * c.q, N) === 1) { works = mult * c.q; break; }
        }
      }
      steps.push({ p: c.p, q: c.q, works, close });
      // keep the smallest value that works: a multiple found early can be 2r, not r
      if (works && (found === null || works < found)) found = works;
    }
    if (a === undefined) {
      const near = steps.filter((st) => st.close);
      found = near.length ? near[near.length - 1].q : null;
    }
    return { r: found, steps, terms, reason: found ? null : 'This measurement missed the spikes, so no fraction fits. Measure again.' };
  }

  /**
   * factors(a, N, r): the classical last step.
   * If r is even and a^(r/2) is not -1 mod N, then
   * gcd(a^(r/2) - 1, N) and gcd(a^(r/2) + 1, N) are factors of N.
   * Returns { ok, p, q, half, reason }.
   */
  function factors(a, N, r) {
    if (!r || r % 2 !== 0) return { ok: false, reason: 'r is odd, so a^(r/2) is not a whole number. Pick another a.' };
    const half = modPow(a, r / 2, N);
    if (half === N - 1) return { ok: false, half, reason: 'a^(r/2) = -1 mod N, so the gcds give only 1 and N. Pick another a.' };
    const p = gcd(half - 1, N), q = gcd(half + 1, N);
    if (p === 1 || q === 1 || p * q !== N) {
      // still useful if one of them is a proper factor
      const f = (p > 1 && p < N) ? p : (q > 1 && q < N) ? q : null;
      if (f) return { ok: true, p: f, q: N / f, half };
      return { ok: false, half, reason: 'Only trivial factors this time. Pick another a.' };
    }
    return { ok: true, p: Math.min(p, q), q: Math.max(p, q), half };
  }

  /**
   * Toy RSA keys for N = p*q. Picks the smallest e > 1 that works.
   * Returns { N, e, d, phi }.
   */
  function rsaKeys(p, q) {
    const N = p * q, phi = (p - 1) * (q - 1);
    let e = 3;
    while (gcd(e, phi) !== 1) e += 2;
    let d = modInverse(e, phi);
    if (d === e) { // e = d looks confusing in a demo; try the next e if possible
      let e2 = e + 2;
      while (e2 < phi && (gcd(e2, phi) !== 1 || modInverse(e2, phi) === e2)) e2 += 2;
      if (e2 < phi) { e = e2; d = modInverse(e2, phi); }
    }
    return { N, e, d, phi };
  }

  /** RSA on a list of small numbers (each must be < N). */
  function rsaEncrypt(nums, e, N) { return nums.map((m) => modPow(m, e, N)); }
  function rsaDecrypt(nums, d, N) { return nums.map((c) => modPow(c, d, N)); }

  /**
   * Rough resources for breaking real RSA with Shor.
   * logical: 2n + 3 logical qubits (Beauregard 2003 circuit).
   * physical: published estimates for RSA-2048 with error correction —
   *   about 20 million noisy qubits (Gidney & Ekera, 2019) and
   *   under 1 million noisy qubits (Gidney, 2025).
   */
  function qubitsForRSA(bits) {
    return { bits, logical: 2 * bits + 3 };
  }

  return {
    gcd, modPow, modInverse, sequence, goodBases, period, registerSize,
    qftProbs, sampleMeasurement, convergents, periodFromPeak, factors,
    rsaKeys, rsaEncrypt, rsaDecrypt, qubitsForRSA,
  };
});
