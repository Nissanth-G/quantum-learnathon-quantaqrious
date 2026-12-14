# Lattice: Kaggle submission form

Each section below matches one field on the Kaggle form, ready to paste.

## Title

QuantaQrious - Lattice

## Subtitle

26BCE5505 Farriz J, 26BCE5513 NF Anbolir Aadhavan Karvendhan, 26BCE5622 Nissanth G, 26BCE5623 Jisha Shah

## Card image

media/cover.png (560x280)

## Submission track

Track 4: Post-Quantum Cryptography

## Images

- media/cover.png (cover: "Lattice", Shor's algorithm vs. lattice cryptography)
- assets/og.png (preview of the live site)

## Video

[Farriz uploads media/lattice-video.mp4 to YouTube and pastes the link here]

## Project description

### The idea

RSA, the lock on most of the internet, rests on one fact: multiplying two primes is easy, but splitting the answer back is very hard. A large quantum computer running Shor's algorithm could split it quickly. In our app you break a toy RSA lock yourself, then build the lattice lock replacing it (ML-KEM, from Kyber) and watch Shor's trick fail.

### What it teaches

In Act 1 ("Break it") you watch the powers of 7 repeat (7, 4, 13, 1, ...), so the period is 4. The quantum Fourier transform shows up as arrows that line up where the pattern repeats and cancel elsewhere, so measurements land on evenly spaced spikes. A spike gives a fraction, the fraction gives the repeat length, and two divisor checks split 15 into 3 × 5. The last step shows real scale: about 2n + 3 error-corrected qubits for an n-bit key, and RSA-2048 estimates dropping from about 20 million noisy qubits (Gidney and Ekerå, 2019) to under one million (Gidney, 2025).

In Act 2 ("Lock it") you drag two arrows to build a lattice. You compare a short "good key" with a long "bad key" for the same dots, find the shortest vector, and play a closest-point game the good key wins. Learning With Errors adds small noise to equations. With no noise, algebra finds the secret. With noise, it fails. A spinnable 3D lattice shows this in one more dimension. Finally, noise blurs the pattern Shor needs and the spikes fade (an analogy, not a real attack).

Why now? Our Mosca's inequality calculator checks if your data's shelf life plus migration time outlasts the time to a quantum computer. This explains "harvest now, decrypt later", and why NIST published ML-KEM (FIPS 203) in August 2024.

### How we kept it accurate

- All maths runs exactly in two small libraries with 29 automated tests. Quantum Fourier transform probabilities are computed, not faked.
- The notebook rebuilds the N = 15, a = 7 circuit in Qiskit, matching our formula to about 1e-14.
- Like Shor's paper, we only accept a measurement within 1/(2Q) of a fraction. A reading that misses the spikes says "measure again".
- We never say quantum computers "try every answer at once". We say plainly that RSA is not broken today and ML-KEM is believed, not proven, safe.

### Design

One calm page, two colours (vermilion breaks, cobalt locks), short steps with one result each, reduced-motion support and a phone layout.

Digital twin bonus: the event's theme is "Quantum Learning with Digital Twins based simulation", so we built an optimized car-plant twin. Using instancing, batching and level of detail, it cuts draw calls from about 9,000 to 100. A cloud-streamed version is in progress.

**Team:** QuantaQrious, VIT Chennai: Farriz J (team leader), NF Anbolir Aadhavan Karvendhan, Nissanth G, Jisha Shah.

## Project links

- Live site: https://farrizjoy.github.io/QuantaQrious/ (no login)
- Code: https://github.com/farrizjoy/QuantaQrious
- Kaggle notebook: https://www.kaggle.com/code/farrizj/lattice-shor-vs-lattice-cryptography

## Project files

- notebook/shor_lattice.ipynb (the companion notebook; also on Kaggle at the link above)
