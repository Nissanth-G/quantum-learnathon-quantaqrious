# Break It, Then Lock It

**Team:** QuantaQrious · **Members:** Farriz J (team leader), AnbolirAadhavan Nf, Nissanth G, Jisha_Shah26 · **Institution:** VIT Chennai
**Track 4:** Post-Quantum Cryptography

**Live app:** https://farrizjoy.github.io/QuantaQrious/ (no login)
**Notebook:** _[fill in: Kaggle notebook link]_ (also `notebook/shor_lattice.ipynb` in the repo)
**Code:** https://github.com/farrizjoy/QuantaQrious

## The idea

RSA, the lock on most of today's internet, rests on one fact: multiplying two primes is easy, but splitting the answer back is very hard. A large quantum computer running Shor's algorithm could split it quickly. In our app you break a toy RSA lock yourself, then build the lattice lock (ML-KEM, from Kyber) replacing it, and watch Shor's trick fail.

## What it teaches

**Act 1: Break it.** You watch the powers of 7 repeat (7, 4, 13, 1, ...). The quantum Fourier transform appears as arrows that line up where the pattern repeats and cancel elsewhere, so measurements land on evenly spaced spikes. A spike becomes a fraction, the fraction gives the repeat length, and two divisor checks split 15 into 3 × 5. The last step shows the real scale: about 2n + 3 error-corrected qubits for an n-bit key, and RSA-2048 estimates falling from about 20 million noisy qubits (Gidney and Ekerå, 2019) to under one million (Gidney, 2025).

**Act 2: Lock it.** You drag two arrows to build a lattice, compare a short "good key" with a long "bad key" for the same dots, find the shortest vector, and play a closest-point game the good key wins. Learning With Errors adds small noise to equations: without noise, algebra finds the secret; with noise, it fails. A spinnable 3D lattice shows the same in one more dimension. Finally, noise blurs the pattern Shor needs and the spikes fade (an analogy, not a real attack).

**Why now.** A Mosca's-inequality calculator checks whether your data's shelf life plus migration time outlasts the time to a quantum computer, explaining "harvest now, decrypt later" and why NIST published ML-KEM (FIPS 203) in August 2024.

## How we kept it accurate

- All maths runs exactly in two small libraries with 29 automated tests; quantum Fourier transform probabilities are computed, not faked.
- The notebook rebuilds the N = 15, a = 7 circuit in Qiskit, matching our formula to about 1e-14.
- We only accept a measurement that lies within 1/(2Q) of a fraction, as in Shor's paper, so a reading that misses the spikes says "measure again".
- We never say quantum computers "try every answer at once", and we state plainly that RSA is not broken today and ML-KEM is believed, not proven, safe.

## Design

One calm page, two colours (vermilion breaks, cobalt locks), short steps with one result each, reduced-motion support, and a phone layout.

**Digital twin bonus.** For the event's theme, "Quantum Learning with Digital Twins based simulation", we built an optimized car-plant twin (instancing, batching, level of detail) that cuts draw calls from about 9,000 to 100. A cloud-streamed version is in progress.
