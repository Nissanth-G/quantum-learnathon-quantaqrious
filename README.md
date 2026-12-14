# Lattice

A beginner-friendly, interactive visual guide. It shows how Shor's algorithm uses quantum interference to threaten RSA, and why noisy lattice cryptography (ML-KEM) holds up against it.

[![Lattice: live site preview](assets/og.png)](https://farrizjoy.github.io/QuantaQrious/)

Click the preview above to open the live explainer at [https://farrizjoy.github.io/QuantaQrious/](https://farrizjoy.github.io/QuantaQrious/). The 3D lattice view also runs on its own at [lattice3d.html](https://farrizjoy.github.io/QuantaQrious/lattice3d.html).

> **Accuracy note:** RSA is not broken today. Every probability chart in this project is computed exactly from `js/shor.js` and `js/lwe.js`, with no faked curves. We explain QFT period finding using wave interference. We describe ML-KEM (NIST FIPS 203, August 2024) as believed to be quantum-resistant, because no known quantum algorithm solves LWE efficiently.


## Links

- **Live demo:** https://farrizjoy.github.io/QuantaQrious/
- **Video:** https://youtu.be/WsooE6rqpXM
- **Kaggle notebook:** https://www.kaggle.com/code/farrizj/lattice-shor-vs-lattice-cryptography (source: [notebook/shor_lattice.ipynb](notebook/shor_lattice.ipynb))
- **Bonus, factory digital twin:** https://farrizjoy.github.io/QuantaQrious/next/factory/

---

## Branches

| Branch | What it holds |
|---|---|
| `main` | Everything, and the live GitHub Pages site: Lattice at the root, the factory twin at `next/factory/` |
| `lattice-pqc` | Only the Lattice post-quantum cryptography project (site, notebook, docs, media) |
| `factory-twin` | Only the Intrino car-plant digital twin (`next/factory/`, `cloud/`, its docs), with its own README |
| `v1-failsafe` | The first working version of the site, kept as a fall-back |
| `raw-video` | The raw screen recording used to edit the submission video |

## Submission assets

- `media/`: the Kaggle card image (`media/cover.png`, 560x280) and the videos (`media/lattice-video.mp4`, the final cut; `media/lattice-video-v1.mp4` and `media/lattice-video-animated.mp4` are earlier versions), and `media/factory-preview.jpg` for the factory card on the page.
- `assets/og.png` stays in `assets/`, because the share tags in `index.html`, `next/index.html` and `stable/index.html` load it from there. `assets/cover.png` is the earlier cover the final one was made from.

## What each act shows

### Act 1, Break It: Shor's algorithm on a toy RSA lock
1. The lock: encrypt a small PIN with toy RSA (`N = 15, 21, 35`) and public key `(N, e)`.
2. The rhythm: plot `a^x mod N` and watch the remainders cycle with a hidden period `r`.
3. Interference (QFT): sweep `y` and watch the phase arrows cancel almost everywhere. They only line up near multiples of `Q/r`.
4. Measure: sample a real measurement `y` from the exact ideal QFT probability distribution.
5. From spike to `r`: use continued fractions, with Shor's `1/(2Q)` closeness check, to turn a spike into `r`. Off-spike outcomes fail, and the app says so.
6. Factor and open: compute `gcd(a^(r/2) ± 1, N)` to split `N` into its primes, rebuild the private key `d`, and open the vault.
7. How big is real RSA? Scale up to RSA-2048 (`2n + 3` logical qubits; published physical estimates go from under 1 million to ~20 million noisy qubits).

### Act 2, Lock It: lattices and Learning With Errors (ML-KEM)
1. A grid of points: drag and reshape a 2D lattice made from two basis vectors.
2. Good key, bad key: switch between a short, nearly square good basis and a long, skewed bad basis of the exact same lattice points. (Older schemes used good and bad bases. LWE/ML-KEM hides a short secret vector `s` instead.)
3. Shortest vector (SVP): highlight the shortest non-zero lattice vector and see why brute-force search blows up in high dimensions.
4. Closest point game (CVP): pick noisy targets off the grid and compare Babai rounding with the good and bad basis.
5. Learning With Errors (LWE): look at `b = A·s + e (mod q)`, run Gaussian elimination (instant recovery at noise `0`, broken by small noise), and try one-bit Regev encryption and decryption.
6. Shor tries again: watch the spikes in the QFT histogram fade as the noise grows. This is clearly labelled as an analogy, not a real attack.

### 3D lattice view ([lattice3d.html](lattice3d.html), `js/lattice3d.js`)
On the main site it sits in its own band after Act 2, and it also works on its own. You can spin a 3D lattice drawn on native `<canvas>`, flip between a good and a bad basis of the same points, and show the shortest vector. You can also add noise and see Babai rounding recover the noisy points with the good basis but miss with the bad one.

### Closing: why it matters now
- Mosca "harvest now, decrypt later" calculator (`X + Y > Z`): drag the sliders for secret lifetime, migration time and quantum arrival estimate, and see if data sent today is already exposed.
- RSA-2048 vs. ML-KEM-768: a side-by-side comparison of the hard problems, standards (PKCS #1 vs. NIST FIPS 203, August 2024), public key and ciphertext sizes, and hybrid adoption in Chrome and Signal.
- Quiz and searchable glossary: a plain-English recap of every term from the tutorial.

---

## Companion Kaggle notebook

- Notebook in the repo: [notebook/shor_lattice.ipynb](https://github.com/farrizjoy/QuantaQrious/blob/main/notebook/shor_lattice.ipynb)
- What it checks: it runs the same Shor, 2D lattice, 3D lattice (Plotly `scatter3d`) and LWE maths in Python. It uses Shor's `1/(2Q)` continued-fraction rule and the honest `"spikes fade"` wording. It also compares the exact QFT probabilities for `N = 15, a = 7` against a real Qiskit statevector circuit, and they match to `~1e-14`.

---

## Run it locally

There is nothing to install and no build step. Everything is drawn on native HTML `<canvas>`, with no charting libraries. Clone the repo and open `index.html` directly, or start a local static server:

```bash
git clone https://github.com/farrizjoy/QuantaQrious.git
cd QuantaQrious
python3 -m http.server 8000
```

Then open:
- http://localhost:8000 for the main explainer (hero, Act 1, Act 2, 3D lattice band, Mosca calculator, quiz, glossary)
- http://localhost:8000/lattice3d.html for the standalone 3D lattice view

### Test the maths

```bash
node tests/test.js
```

This runs 29 unit tests. They cover Shor period finding, exact QFT probabilities, continued fractions with Shor's `1/(2Q)` closeness check, factoring, toy RSA, 2D lattices, toy LWE encryption and the elimination attack, noisy QFT fading, and 3D lattice decoding.

---

## Project layout

| Path | What it is |
|---|---|
| `index.html` | Page shell: hero, Act 1, Act 2, 3D lattice band, Mosca calculator, quiz, glossary, footer (no Plotly) |
| `css/style.css`, `css/page.css`, `css/act1.css`, `css/act2.css` | Design tokens, typography, scrollytelling layout and act styles |
| `js/ui.js`, `js/hero.js`, `js/act1.js`, `js/act2.js`, `js/main.js` | Shared canvas/scrolly helpers, hero animation, interactive acts, Mosca calculator, quiz and glossary |
| `js/shor.js`, `js/lwe.js` | Pure maths modules (globals `Shor` and `LWE`; also work with Node `require`) |
| `js/lattice3d.js`, `lattice3d.html` | Interactive 3D lattice canvas widget (on the main site and standalone at `lattice3d.html`) |
| `notebook/shor_lattice.ipynb` | Companion Kaggle notebook with Plotly 2D/3D visuals and Qiskit verification |
| `media/` | Kaggle cover (`media/cover.png`, 560×280), the video and the factory preview picture |
| `assets/og.png` | Share image (`1200×630`) used by the page's preview tags |
| `next/factory/`, `cloud/`, `docs/factory-optimization.md` | Bonus: the Intrino factory digital twin, its cloud renderer and its write-up |
| `docs/writeup.md` | Kaggle writeup |
| `stable/` | Fall-back copy of the first version of the site |
| `tests/test.js` | Automated maths test suite (`29` tests) |
| `next/` | Copy of the redesigned site, also the home of the factory twin |

---

## Function contract

`js/shor.js` (global `Shor`):

| Function | Returns |
|---|---|
| `period(a, N)` | smallest `r > 0` with `a^r mod N = 1` |
| `sequence(a, N, count)` | `a^x mod N` for `x = 0..count-1` |
| `registerSize(N)` | `{ t, Q }` with `Q = 2^t` and `N² ≤ Q < 2N²` |
| `qftProbs(a, N)` | `{ Q, t, r, probs, peaks }`, exact measurement probabilities |
| `sampleMeasurement(probs)` | one measured `y` |
| `periodFromPeak(peak, N, a, Q)` | `{ r, steps, terms, reason }` via continued fractions (`1/(2Q)` closeness rule) |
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

---

## Team and credits

Made by Team QuantaQrious (VIT Chennai) for the Kaggle Quantum-Learn-A-Thon 2026, Track 4: Post-Quantum Cryptography.

- Web explainer, maths engine, notebook and redesign: Farriz and Team QuantaQrious (VIT Chennai)
- Testing, QA and 3D lattice explorer: TonyTech-335 (Anbolir) and Team QuantaQrious (VIT Chennai)
- Visual assets, video and writeup: Team QuantaQrious (VIT Chennai)

## Sources

- P. W. Shor, *Algorithms for quantum computation: discrete logarithms and factoring*, 1994.
- O. Regev, *On lattices, learning with errors, random linear codes, and cryptography*, 2005.
- NIST FIPS 203, *Module-Lattice-Based Key-Encapsulation Mechanism Standard* (ML-KEM), August 2024.
- C. Gidney and M. Ekerå, *How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits*, 2019.
- C. Gidney, *How to factor 2048 bit RSA integers with less than a million noisy qubits*, 2025.
- M. Mosca, *Cybersecurity in an era with quantum computers: will we be ready?*, 2015.
