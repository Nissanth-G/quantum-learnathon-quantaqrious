# Break It, Then Lock It

**Team QuantaQrious** · Quantum-Learn-A-Thon 2026 · Track 4: Post-Quantum Cryptography

![Break It, Then Lock It — Shor's QFT vs. lattice cryptography](assets/og.png)

An interactive, beginner-friendly tutorial that compares **Shor's algorithm** (period finding via quantum Fourier transform interference) against **lattice-based cryptography** (Learning With Errors, the idea behind Kyber / ML-KEM, NIST FIPS 203).

- **Live site:** https://farrizjoy.github.io/QuantaQrious/
- **Redesign preview:** https://farrizjoy.github.io/QuantaQrious/next/
- **3D lattice view:** https://farrizjoy.github.io/QuantaQrious/lattice3d.html
- **Kaggle notebook:** [notebook/shor_lattice.ipynb](notebook/shor_lattice.ipynb)

## What's inside

- **Act 1, Break It:** lock a toy RSA vault, watch `a^x mod N` repeat, see the exact QFT measurement spikes produced by interference, turn a spike into the period with continued fractions, factor `N` with `gcd`, and open the vault.
- **Act 2, Lock It:** drag a 2D lattice, compare a good and a bad basis of the same lattice, find the shortest vector (SVP), play the closest-vector game (CVP), attack a toy LWE system with and without noise, and watch the spikes in "Shor tries again" fade as the noise grows (an analogy, not a real attack).
- **3D lattice** ([lattice3d.html](lattice3d.html), `js/lattice3d.js`): spin a 3D lattice, switch between a good and a bad basis of the same points, show the shortest vector, and add noise to see rounding with the bad basis land on the wrong point.
- **Closing:** RSA vs. ML-KEM (NIST FIPS 203, August 2024), a "harvest now, decrypt later" (Mosca) calculator, a quiz, and a searchable glossary.

All quantum results are computed exactly for small numbers (`N = 15, 21, 35`), so the charts show the true probabilities an ideal quantum computer would measure. The notebook verifies `N = 15, a = 7` against a Qiskit statevector circuit (agreeing to ~1e-14). RSA is not broken today; no known quantum algorithm solves LWE efficiently, which is why ML-KEM is believed to be quantum-resistant (not proven safe).

## Run it locally

No install, no build step. Open `index.html` (or `next/index.html`) in a browser, or serve the folder locally:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000 (or http://localhost:8000/next/ for the canvas-based redesign preview and http://localhost:8000/lattice3d.html for the standalone 3D lattice). The redesign and 3D lattice render with native HTML `<canvas>` and require no charting library; the legacy root view loads Plotly from a CDN.

## Test the maths

```bash
node tests/test.js
```

Runs 29 unit tests covering Shor period finding, QFT probabilities, continued fractions (with Shor's `1/(2Q)` closeness check), factoring, toy RSA, 2D lattices, toy LWE encryption/attack, noisy QFT fading, and 3D lattice decoding.

## Project layout

| Path | What it is |
|---|---|
| `js/shor.js`, `js/lwe.js` | Pure math engines for Act 1 and Act 2 (global `Shor` and `LWE`; also usable via Node `require`) |
| `js/lattice3d.js`, `lattice3d.html` | Interactive 3D lattice widget (native canvas) and standalone preview |
| `next/` | Editorial scrollytelling redesign (`next/css/style.css`, `next/js/ui.js`, `next/js/act1.js`, `next/js/act2.js`, `next/js/main.js`, `next/DESIGN.md`) |
| `index.html`, `css/`, `js/act1.js`, `js/act2.js`, `js/main.js` | Live root site shell and interactive acts |
| `notebook/shor_lattice.ipynb` | Companion Kaggle notebook with Plotly figures and Qiskit verification |
| `notebook/lattice3d_cell.py` | Ready Plotly `scatter3d` cell matching `js/lwe.js` 3D lattice maths |
| `assets/cover.png` | Kaggle cover image (`560×280`), styled with `next/css/style.css` tokens and real `shor.js`/`lwe.js` plots |
| `assets/og.png` | Open Graph / social share image (`1200×630`), styled with `next/css/style.css` tokens |
| `tests/test.js` | Math verification suite (`node tests/test.js`) |

For active file claims and team handoffs, see [COORDINATION.md](COORDINATION.md).

## Function contract

`js/shor.js` (global `Shor`):

| Function | Returns |
|---|---|
| `period(a, N)` | smallest `r > 0` with `a^r mod N = 1` |
| `sequence(a, N, count)` | `a^x mod N` for `x = 0..count-1` |
| `registerSize(N)` | `{ t, Q }` with `Q = 2^t` and `N² ≤ Q < 2N²` |
| `qftProbs(a, N)` | `{ Q, t, r, probs, peaks }`, exact measurement probabilities |
| `sampleMeasurement(probs)` | one measured `y` |
| `periodFromPeak(peak, N, a, Q)` | `{ r, steps, terms, reason }` via continued fractions |
| `factors(a, N, r)` | `{ ok, p, q, half, reason }` via `gcd(a^(r/2) ± 1, N)` |
| `rsaKeys(p, q)`, `rsaEncrypt`, `rsaDecrypt` | toy RSA |
| `qubitsForRSA(bits)` | `{ bits, logical }` (`2n + 3` logical qubits) |

`js/lwe.js` (global `LWE`):

| Function | Returns |
|---|---|
| `GOOD_BASIS`, `BAD_BASIS` | two bases of the same 2D lattice |
| `latticePoints(basis, box)` | points to draw |
| `closestPoint(basis, target)` | Babai rounding guess |
| `exactClosest(basis, target)` | the true closest point |
| `shortestVector(basis)` | `{ vector, length }` |
| `makeLWE({ n, m, q, noise, seed })` | `{ A, b, s, e, ... }` with `b = A s + e mod q` |
| `encryptBit(pub, bit, seed)`, `decryptBit(s, q, ct)` | one-bit Regev encryption |
| `attack(pub)` | Gaussian elimination attack: works at noise 0, fails with noise |
| `noisyPeriodProbs({ s, q, noise, Q })` | "Shor tries again" histogram |
| `GOOD_BASIS_3D`, `BAD_BASIS_3D` | two bases of the same 3D lattice |
| `latticePoints3(basis, R)`, `shortestVector3(basis)` | points within radius `R`; exact shortest vector |
| `closestPoint3(basis, t)`, `noisyDecode3({ basis, noise, count, seed })` | Babai rounding in 3D; how many noisy points it rounds back correctly |

## Sources

- P. W. Shor, *Algorithms for quantum computation: discrete logarithms and factoring*, 1994.
- O. Regev, *On lattices, learning with errors, random linear codes, and cryptography*, 2005.
- NIST FIPS 203, *Module-Lattice-Based Key-Encapsulation Mechanism Standard* (ML-KEM), August 2024.
- C. Gidney and M. Ekerå, *How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits*, 2019.
- C. Gidney, *How to factor 2048 bit RSA integers with less than a million noisy qubits*, 2025.
- M. Mosca, *Cybersecurity in an era with quantum computers: will we be ready?*, 2015.
