# Break It, Then Lock It

**Team QuantaQrious** · Quantum-Learn-A-Thon 2026 · Track 4: Post-Quantum Cryptography

An interactive, beginner-friendly tutorial that compares Shor's algorithm (period finding with the quantum Fourier transform) against lattice-based cryptography (Learning With Errors, the idea behind Kyber / ML-KEM).

**Live site:** https://farrizjoy.github.io/QuantaQrious/

- **Act 1, Break It:** lock a toy RSA vault, watch `a^x mod N` repeat, see the exact QFT measurement spikes, turn a spike into the period with continued fractions, factor N with gcd, and open the vault.
- **Act 2, Lock It:** drag a 2D lattice, compare a good and a bad basis of the same lattice, find the shortest vector, play the closest-vector game, attack a toy LWE system with and without noise, and watch the spikes in "Shor tries again" fade as the noise grows (an analogy, not a real attack).
- **3D lattice** ([lattice3d.html](lattice3d.html), `js/lattice3d.js`): spin a 3D lattice, switch between a good and a bad basis of the same points, show the shortest vector, and add noise to see rounding with the bad basis land on the wrong point.
- **Closing:** RSA vs ML-KEM, a "harvest now, decrypt later" (Mosca) calculator, a quiz and a glossary.

All quantum results are computed exactly for small numbers (N = 15, 21, 35), so the charts are the true probabilities an ideal quantum computer would give. The notebook checks N = 15, a = 7 against a Qiskit circuit.

## Run it locally

No install, no build. Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 8000
```

then visit http://localhost:8000. Plotly loads from a CDN.

## Test the maths

```
node tests/test.js
```

## Who owns which file

| Person | Files | Job |
|---|---|---|
| Person 1 | `js/shor.js`, `js/lwe.js`, `notebook/` | The maths (pure functions, no screen code) and the Kaggle notebook |
| Person 2 | `js/act1.js`, `css/act1.css` | Act 1 screen |
| Person 3 | `js/act2.js`, `css/act2.css` | Act 2 screen |
| Farriz | `index.html`, `css/style.css`, `js/main.js`, `README.md` | Page shell, story text, closing, glossary, deploy |

Edit only your own files so nobody overwrites anyone else.

## Function contract

`js/shor.js` (global `Shor`):

| Function | Returns |
|---|---|
| `period(a, N)` | smallest r > 0 with a^r mod N = 1 |
| `sequence(a, N, count)` | a^x mod N for x = 0..count-1 |
| `registerSize(N)` | `{ t, Q }` with Q = 2^t and N² ≤ Q < 2N² |
| `qftProbs(a, N)` | `{ Q, t, r, probs, peaks }`, exact measurement probabilities |
| `sampleMeasurement(probs)` | one measured y |
| `periodFromPeak(peak, N, a, Q)` | `{ r, steps, terms, reason }` via continued fractions |
| `factors(a, N, r)` | `{ ok, p, q, half, reason }` via gcd(a^(r/2) ± 1, N) |
| `rsaKeys(p, q)`, `rsaEncrypt`, `rsaDecrypt` | toy RSA |
| `qubitsForRSA(bits)` | `{ bits, logical }` (2n + 3 logical qubits) |

`js/lwe.js` (global `LWE`):

| Function | Returns |
|---|---|
| `GOOD_BASIS`, `BAD_BASIS` | two bases of the same 2D lattice |
| `latticePoints(basis, box)` | points to draw |
| `closestPoint(basis, target)` | Babai rounding guess |
| `exactClosest(basis, target)` | the true closest point |
| `shortestVector(basis)` | `{ vector, length }` |
| `makeLWE({ n, m, q, noise, seed })` | `{ A, b, s, e, ... }` with b = A s + e mod q |
| `encryptBit(pub, bit, seed)`, `decryptBit(s, q, ct)` | one-bit Regev encryption |
| `attack(pub)` | Gaussian elimination attack: works at noise 0, fails with noise |
| `noisyPeriodProbs({ s, q, noise, Q })` | "Shor tries again" histogram |
| `GOOD_BASIS_3D`, `BAD_BASIS_3D` | two bases of the same 3D lattice |
| `latticePoints3(basis, R)`, `shortestVector3(basis)` | points within radius R; exact shortest vector |
| `closestPoint3(basis, t)`, `noisyDecode3({ basis, noise, count, seed })` | Babai rounding in 3D; how many noisy points it rounds back correctly |

## Sources

- P. W. Shor, *Algorithms for quantum computation: discrete logarithms and factoring*, 1994.
- O. Regev, *On lattices, learning with errors, random linear codes, and cryptography*, 2005.
- NIST FIPS 203, *Module-Lattice-Based Key-Encapsulation Mechanism Standard* (ML-KEM), August 2024.
- C. Gidney and M. Ekerå, *How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits*, 2019.
- C. Gidney, *How to factor 2048 bit RSA integers with less than a million noisy qubits*, 2025.
- M. Mosca, *Cybersecurity in an era with quantum computers: will we be ready?*, 2015.
