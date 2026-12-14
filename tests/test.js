// Run with:  node tests/test.js
// Checks the maths in js/shor.js and js/lwe.js. No libraries needed.
const assert = require('assert');
const Shor = require('../js/shor.js');
const LWE = require('../js/lwe.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/* ---------------- Shor ---------------- */
test('period(7, 15) = 4', () => assert.strictEqual(Shor.period(7, 15), 4));
test('period(2, 21) = 6', () => assert.strictEqual(Shor.period(2, 21), 6));
test('period(2, 35) = 12', () => assert.strictEqual(Shor.period(2, 35), 12));
test('sequence(7, 15) repeats 1,7,4,13', () => assert.deepStrictEqual(Shor.sequence(7, 15, 8), [1, 7, 4, 13, 1, 7, 4, 13]));
test('registerSize(15) is Q = 256 (8 qubits)', () => assert.deepStrictEqual(Shor.registerSize(15), { t: 8, Q: 256 }));

test('qftProbs(7, 15): sums to 1, peaks at 0, 64, 128, 192, each 1/4', () => {
  const { Q, probs, peaks } = Shor.qftProbs(7, 15);
  assert.strictEqual(Q, 256);
  assert.ok(close(probs.reduce((s, p) => s + p, 0), 1, 1e-9));
  assert.deepStrictEqual(peaks, [0, 64, 128, 192]);
  for (const y of peaks) assert.ok(close(probs[y], 0.25, 1e-9), 'peak ' + y + ' = ' + probs[y]);
  assert.ok(probs[1] < 1e-12);
});

test('qftProbs sums to 1 and peaks sit near multiples of Q/r for every N, a', () => {
  for (const N of [15, 21, 35]) {
    for (const a of Shor.goodBases(N)) {
      const { Q, r, probs, peaks } = Shor.qftProbs(a, N);
      const sum = probs.reduce((s, p) => s + p, 0);
      assert.ok(close(sum, 1, 1e-6), `N=${N} a=${a} sum=${sum}`);
      peaks.forEach((y, k) => assert.ok(Math.abs(y - k * Q / r) <= 1, `N=${N} a=${a} peak ${y} vs ${k * Q / r}`));
    }
  }
});

test('qftProbs matches a brute-force sum over all x (N=21, a=2)', () => {
  const N = 21, a = 2;
  const { Q, probs } = Shor.qftProbs(a, N);
  const f = Shor.sequence(a, N, Q);
  for (const y of [0, 1, 7, 85, 86, 170, 255, 300]) {
    const groups = {};
    f.forEach((v, x) => { (groups[v] = groups[v] || []).push(x); });
    let total = 0;
    for (const xs of Object.values(groups)) {
      let re = 0, im = 0;
      for (const x of xs) { re += Math.cos(2 * Math.PI * x * y / Q); im += Math.sin(2 * Math.PI * x * y / Q); }
      total += re * re + im * im;
    }
    assert.ok(close(total / (Q * Q), probs[y], 1e-9), `y=${y}`);
  }
});

test('periodFromPeak recovers r = 4 from peaks 64 and 192 (N=15, a=7)', () => {
  assert.strictEqual(Shor.periodFromPeak(64, 15, 7).r, 4);
  assert.strictEqual(Shor.periodFromPeak(192, 15, 7).r, 4);
  assert.strictEqual(Shor.periodFromPeak(0, 15, 7).r, null);
});

test('periodFromPeak + factors work from a real peak for every N, a (some a fail by design)', () => {
  for (const N of [15, 21, 35]) {
    for (const a of Shor.goodBases(N)) {
      const { Q, r, peaks } = Shor.qftProbs(a, N);
      const nonzero = peaks.filter((y) => y !== 0);
      if (!nonzero.length) continue; // r = 1
      const guess = Shor.periodFromPeak(nonzero[0], N, a, Q);
      assert.strictEqual(guess.r, r, `N=${N} a=${a} got ${guess.r} want ${r}`);
    }
  }
});

test('factors(7, 15, 4) = 3 x 5', () => {
  const f = Shor.factors(7, 15, 4);
  assert.ok(f.ok); assert.strictEqual(f.p, 3); assert.strictEqual(f.q, 5);
});
test('factors(2, 21, 6) = 3 x 7', () => {
  const f = Shor.factors(2, 21, 6);
  assert.ok(f.ok); assert.deepStrictEqual([f.p, f.q], [3, 7]);
});
test('factors(2, 35, 12) = 5 x 7', () => {
  const f = Shor.factors(2, 35, 12);
  assert.ok(f.ok); assert.deepStrictEqual([f.p, f.q], [5, 7]);
});
test('factors explains odd r (a=4, N=21 has r=3)', () => {
  assert.strictEqual(Shor.period(4, 21), 3);
  assert.strictEqual(Shor.factors(4, 21, 3).ok, false);
});
test('factors explains a^(r/2) = -1 (a=14, N=15)', () => {
  const r = Shor.period(14, 15); // 2
  const f = Shor.factors(14, 15, r);
  assert.strictEqual(f.ok, false);
});

test('toy RSA round trip for N = 15, 21, 35', () => {
  for (const [p, q] of [[3, 5], [3, 7], [5, 7]]) {
    const { N, e, d } = Shor.rsaKeys(p, q);
    const msg = [4, 2, 0, 7, 1, 9];
    assert.deepStrictEqual(Shor.rsaDecrypt(Shor.rsaEncrypt(msg, e, N), d, N), msg);
  }
});

/* ---------------- LWE / lattices ---------------- */
test('good and bad bases span the same lattice (same area, integer change of basis)', () => {
  const det = (B) => B[0][0] * B[1][1] - B[0][1] * B[1][0];
  assert.strictEqual(Math.abs(det(LWE.GOOD_BASIS)), Math.abs(det(LWE.BAD_BASIS)));
  for (const row of LWE.BAD_BASIS) {
    const c = LWE.coords(LWE.GOOD_BASIS, row);
    assert.ok(c.every((x) => close(x, Math.round(x))));
  }
});

test('Babai with the good basis always finds the true closest point; the bad basis often fails', () => {
  const r = LWE.rng(1);
  let goodOk = 0, badOk = 0, trials = 300;
  for (let i = 0; i < trials; i++) {
    const t = [r() * 30 - 15, r() * 30 - 15];
    const truth = LWE.exactClosest(LWE.GOOD_BASIS, t);
    if (close(LWE.closestPoint(LWE.GOOD_BASIS, t).dist, truth.dist, 1e-9)) goodOk++;
    if (close(LWE.closestPoint(LWE.BAD_BASIS, t).dist, truth.dist, 1e-9)) badOk++;
  }
  console.log(`     good basis right ${goodOk}/${trials}, bad basis right ${badOk}/${trials}`);
  assert.ok(goodOk / trials > 0.95, 'good basis rate ' + goodOk);
  assert.ok(badOk / trials < 0.6, 'bad basis rate ' + badOk);
});

test('shortestVector of the bad basis is as short as the good basis vectors', () => {
  const sv = LWE.shortestVector(LWE.BAD_BASIS);
  assert.ok(close(sv.length, Math.sqrt(10)));
});

test('attack finds the secret when noise = 0', () => {
  const pub = LWE.makeLWE({ noise: 0, seed: 3 });
  const res = LWE.attack(pub);
  assert.ok(res.success); assert.ok(res.matchesSecret);
});

test('attack fails when noise > 0', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const pub = LWE.makeLWE({ noise: 1, seed });
    const res = LWE.attack(pub);
    if (pub.e.slice(0, 4).every((x) => x === 0)) continue; // lucky case, skip
    assert.ok(!res.matchesSecret, 'seed ' + seed);
    assert.ok(res.consistent < res.total, 'seed ' + seed);
  }
});

test('encrypt/decrypt one bit works with small noise', () => {
  for (const noise of [0, 1]) {
    const pub = LWE.makeLWE({ noise, seed: 9 });
    for (let i = 0; i < 50; i++) {
      for (const bit of [0, 1]) {
        const ct = LWE.encryptBit(pub, bit, i * 2 + bit);
        assert.strictEqual(LWE.decryptBit(pub.s, pub.q, ct).bit, bit);
      }
    }
  }
});

test('"Shor tries again": noise makes the spikes fade', () => {
  const clean = LWE.noisyPeriodProbs({ noise: 0 });
  const noisy = LWE.noisyPeriodProbs({ noise: 2 });
  const sum = (p) => p.reduce((s, x) => s + x, 0);
  assert.ok(close(sum(clean.probs), 1, 1e-9));
  assert.ok(close(sum(noisy.probs), 1, 1e-9));
  const pc = LWE.peakiness(clean.probs), pn = LWE.peakiness(noisy.probs);
  console.log(`     peakiness clean ${pc.toFixed(1)}, noisy ${pn.toFixed(1)}`);
  assert.ok(pc > 3 * pn);
});

/* ---------------- 3D lattice ---------------- */
test('3D: good and bad bases span the same lattice (same volume, integer change of basis)', () => {
  assert.strictEqual(LWE.det3(LWE.UNIMODULAR_3D), 1);
  assert.strictEqual(Math.abs(LWE.det3(LWE.GOOD_BASIS_3D)), Math.abs(LWE.det3(LWE.BAD_BASIS_3D)));
  for (const row of LWE.BAD_BASIS_3D) assert.ok(LWE.coords3(LWE.GOOD_BASIS_3D, row).every((x) => close(x, Math.round(x))));
  for (const row of LWE.GOOD_BASIS_3D) assert.ok(LWE.coords3(LWE.BAD_BASIS_3D, row).every((x) => close(x, Math.round(x))));
});

test('3D: latticePoints3 gives the same points for both bases', () => {
  const key = (pts) => pts.map((q) => q.p.join(',')).sort().join(' ');
  assert.strictEqual(key(LWE.latticePoints3(LWE.GOOD_BASIS_3D, 8)), key(LWE.latticePoints3(LWE.BAD_BASIS_3D, 8)));
});

test('3D: shortestVector3 matches a wide brute-force search, from either basis', () => {
  let best = Infinity;
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) for (let k = -6; k <= 6; k++) {
    if (!i && !j && !k) continue;
    best = Math.min(best, Math.hypot(...LWE.latticePoint3(LWE.GOOD_BASIS_3D, [i, j, k])));
  }
  assert.ok(close(LWE.shortestVector3(LWE.GOOD_BASIS_3D).length, best));
  assert.ok(close(LWE.shortestVector3(LWE.BAD_BASIS_3D).length, best));
});

test('3D: Babai rounding recovers noisy points with the good basis, much less with the bad one', () => {
  const g0 = LWE.noisyDecode3({ noise: 0, count: 200 }), b0 = LWE.noisyDecode3({ basis: LWE.BAD_BASIS_3D, noise: 0, count: 200 });
  assert.strictEqual(g0.correct, 200); assert.strictEqual(b0.correct, 200);
  const g = LWE.noisyDecode3({ noise: 1, count: 200 }), b = LWE.noisyDecode3({ basis: LWE.BAD_BASIS_3D, noise: 1, count: 200 });
  console.log(`     noise 1: good basis right ${g.correct}/200, bad basis right ${b.correct}/200`);
  assert.ok(g.correct >= 195); assert.ok(b.correct < 120);
});

test('periodFromPeak refuses measurements that miss every spike (C1)', () => {
  assert.strictEqual(Shor.periodFromPeak(52, 15, 7, 256).r, null);
  assert.strictEqual(Shor.periodFromPeak(189, 15, 7, 256).r, null);
  const q21 = Shor.registerSize(21).Q, q35 = Shor.registerSize(35).Q;
  assert.strictEqual(Shor.periodFromPeak(394, 21, 2, q21).r, null);
  assert.strictEqual(Shor.periodFromPeak(1720, 35, 2, q35).r, null);
});

test('most of the spike weight still gives r for every N, a', () => {
  for (const N of [15, 21, 35]) {
    for (const a of Shor.goodBases(N)) {
      const r = Shor.period(a, N);
      const { Q } = Shor.registerSize(N);
      const probs = Shor.qftProbs(a, N, Q).probs || Shor.qftProbs(a, N, Q);
      let mass = 0, ok = 0;
      probs.forEach((p, y) => { if (y) { mass += p; if (Shor.periodFromPeak(y, N, a, Q).r === r) ok += p; } });
      console.log(`     N=${N} a=${a} r=${r}: ${(100 * ok / mass).toFixed(0)}% of nonzero outcomes give r`);
      assert.ok(ok / mass > 0.5);
    }
  }
});

console.log(`\n${passed} tests passed`);
