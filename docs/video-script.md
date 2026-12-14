# Video script: Lattice (3:00 max)

Team QuantaQrious, VIT Chennai. Track 4: Post-Quantum Cryptography.

The timings follow the video plan in the art brief. Clips A to E come from the animator. "App" means a screen recording of https://farrizjoy.github.io/QuantaQrious/ at 1080p, with the browser zoomed to 125%. The voice-over is about 360 words, so we speak at a calm pace of roughly 130 words a minute.

| Time | Beat | On screen | Voice-over |
|---|---|---|---|
| 0:00-0:15 | Hook | A padlock on a bank card. Title card: "Lattice". | "Every time you pay online, a lock like this keeps your card safe. It's safe today. But a big enough quantum computer could open it. So let's break it, and then build the lock that holds." |
| 0:15-0:35 | How RSA locks | 3 × 5 = 15 snaps together fast; 15 → ? × ? struggles. | "This lock is called RSA. Multiplying two primes is easy. Three times five is fifteen. Going backwards is hard. With the huge numbers real keys use, no normal computer can find the two primes in any useful time." |
| 0:35-0:55 | Shor, part 1: the pattern | Clip A: 7, 4, 13, 1 repeating, bracket "repeats every 4". | "Shor's algorithm turns factoring into a different question. Pick a number, say seven. Keep multiplying by it, and only keep the remainder after dividing by fifteen. The answers start repeating. If you find how long the repeat is, you can split fifteen." |
| 0:55-1:15 | Shor, part 2: waves to factors | Clip B: waves line up into four spikes at 0, 64, 128 and 192; "measured 128"; r = 4; 15 = 3 × 5; padlock cracks. | "A quantum computer doesn't try every answer at once. It turns the pattern into waves. In most places the waves cancel out. But where the pattern repeats, they add up into tall spikes. One measurement lands on a spike. A bit of normal maths turns it into the repeat length, four, and fifteen splits into three times five." |
| 1:15-1:30 | App | App: Act 1, press "Run the whole attack for me", spikes, fraction, lock opens. | "In our app you do every step yourself. Every number on screen is computed exactly, not drawn by hand. Real RSA would need about a million noisy qubits. The biggest machines today have about a thousand, so RSA isn't broken yet." |
| 1:30-1:55 | The new lock: lattices | Clip C: dot grid, short arrows round correctly, long arrows miss. | "So what replaces it? A lattice, which is just a grid of dots. Short arrows find the nearest dot easily. Long, skinny arrows for the exact same dots point to the wrong one. And an attacker only ever sees a bad description like that." |
| 1:55-2:15 | Learning With Errors | Clip D: equations blur with ±1 noise; attack line turns red. App cut-in: Act 2 step 5, attack at noise 0 (secret found) then noise 2 (wrong guess). | "The new standard is called ML-KEM. It hides its secret in equations with a little random error added. Without the error, school algebra finds the secret. With it, the algebra falls apart and the attack fails." |
| 2:15-2:40 | Shor tries again | Clip E: four tall spikes shrink and spread as noise is mixed in; padlock closes. App cut-in: Act 2 step 6 noise slider. | "Can Shor's trick help? It needs a clean repeating pattern, and the errors blur it. As the noise grows, the spikes fade. That's an analogy, not a proof. But nobody knows a quantum attack that breaks it, and that's why NIST standardised ML-KEM in 2024." |
| 2:40-3:00 | Outro | Team name QuantaQrious, VIT Chennai; members Farriz J (team leader), AnbolirAadhavan Nf, Nissanth G, Jisha_Shah26; the project name "Lattice", the app link, and the tagline "Break it. Then lock it." | "Attackers can save encrypted data today and open it later, so the switch matters now. Try both acts yourself at the link below. We're QuantaQrious from VIT Chennai. Thanks for watching." |

## Optional 10-second bonus

Only use this if the factory demo is finished and Farriz approves. Cut it in at 2:40, and shorten the outro to 2:50-3:00 by dropping its first sentence.

| Time | On screen | Voice-over |
|---|---|---|
| 2:40-2:50 | Screen recording of the factory twin demo, "Naive" then "Optimized" with the frame counter. | "One more thing. For our sponsor Intrino, we made a 3D factory twin faster by drawing repeated machines in one batch." (Change this to match what the demo really shows.) |

## Notes for the editor

- Keep the wording honest. Never say the quantum computer "tries every answer at once". RSA is not broken today. ML-KEM is believed safe, not proven safe.
- Clip E: the brief's table says "spikes collapse to a flat line". We fixed the app and notebook to say "the spikes fade as the errors grow", because at small noise the spikes get smaller but don't disappear. Please animate shrinking spikes, not a totally flat line.
- Numbers on screen have to match the app: 7, 4, 13, 1, repeats every 4; spikes at 0, 64, 128 and 192 out of 256; measured 128; 15 = 3 × 5; RSA-2048 about 20 million noisy qubits (2019 estimate) and under one million (2025 estimate); ML-KEM is NIST FIPS 203, August 2024.
- Captions: please burn in subtitles, since judges often watch with the sound off.
