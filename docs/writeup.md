# Break It, Then Lock It

**Team:** QuantaQrious · **Members:** _[fill in: names]_ · **Institution:** VIT Chennai
**Track 4:** Post-Quantum Cryptography

**Live app:** https://farrizjoy.github.io/QuantaQrious/ (no login)
**Notebook:** _[fill in: Kaggle notebook link]_ (also at `notebook/shor_lattice.ipynb` in the repo)
**Code:** https://github.com/farrizjoy/QuantaQrious

## The idea

RSA, the lock on most of today's internet, rests on one fact: multiplying two primes is easy, but splitting the answer back is very hard. A large enough quantum computer running Shor's algorithm could split it quickly. Our app tells this in two acts: you break a toy RSA lock yourself, then build the lattice lock (ML-KEM, from Kyber) that replaced it, and watch Shor's trick fail against it.

## What it teaches

**Act 1: Break it.** You watch the powers of 7 repeat (7, 4, 13, 1, ...). The wave step (the quantum Fourier transform) is shown as arrows that line up where the pattern repeats and cancel everywhere else, so the measurement lands on evenly spaced spikes. A spike becomes a fraction, the fraction gives the repeat length, and two divisor checks split 15 into 3 × 5. The lock opens. The last step shows the honest scale: Shor needs about 2n + 3 error-corrected qubits for an n-bit key, and estimates for RSA-2048 fell from about 20 million noisy qubits (Gidney and Ekerå, 2019) to under one million (Gidney, 2025).

**Act 2: Lock it.** You drag two arrows to build a lattice, compare a short "good key" with a long "bad key" for the very same dots, find the shortest vector, and play a closest-point game where the good key wins and the bad key misses. Learning With Errors then adds small noise to a set of equations: with no noise, simple algebra finds the secret; with noise, it fails. A 3D lattice you can spin shows the same effect in one more dimension. Finally, noise blurs the pattern Shor needs, so the spikes fade. We label this an analogy, not a real attack.

**Why now.** A Mosca's-inequality calculator lets you see whether your data's shelf life plus migration time outlasts the time to a quantum computer, which explains "harvest now, decrypt later" and why NIST published ML-KEM (FIPS 203) in August 2024.

## How we kept it accurate

- All maths runs exactly in two small libraries with 29 automated tests; the quantum Fourier transform probabilities are computed, not faked.
- The notebook rebuilds the N = 15, a = 7 circuit in Qiskit and matches our exact formula to about 1e-14.
- We only accept a measurement that lies within 1/(2Q) of a fraction, as in Shor's paper, so a reading that misses the spikes says "measure again" rather than guessing.
- We never say quantum computers "try every answer at once", and we say plainly that RSA is not broken today and that ML-KEM is believed, not proven, to be safe.

## Design

One calm page, two colours (vermilion breaks, cobalt locks), short steps with one clear result each, smooth animations that respect reduced motion, and a phone-friendly layout.
