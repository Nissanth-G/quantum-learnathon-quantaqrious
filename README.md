# Factory twin (Intrino sponsor challenge)

Branch `factory-twin` of team QuantaQrious's repo: only the 3D car-plant digital twin we built for Intrino's challenge at the Quantum-Learn-A-Thon. The Lattice post-quantum cryptography project is on the `lattice-pqc` branch, and `main` holds both and serves the live site.

The twin is a procedurally generated car plant in three.js. Every machine and worker can be tapped for an info card. A switch compares three ways of drawing it:

- **Naive:** one object per part, like a straight 1:1 import. This is what lags.
- **Optimized (on the device):** instancing per kind, merged static floor and walls, near/far detail per zone, culling, render on demand and a pixel-density cap. Your own GPU draws it.
- **Cloud:** a server draws the plant and streams pictures, so a phone runs no 3D code.

Live (from `main`): https://farrizjoy.github.io/QuantaQrious/next/factory/

## Files

| Path | What it is |
|---|---|
| `next/factory/index.html`, `factory.js`, `factory.css` | The twin, with the Naive / Optimized / Cloud switch and the live readout |
| `next/factory/cloud.html` | Viewer for the cloud-drawn stream |
| `next/factory/vendor/` | three.js and its add-ons (MIT, see `three-LICENSE.txt`) |
| `next/factory/NOTES.md` | Why a twin lags and the techniques that fix it, with sources and results |
| `next/css/style.css` | Shared colours and type the page uses |
| `cloud/` | The cloud renderer (Node server with headless Chromium); see `cloud/README.md` |
| `.devcontainer/` | Starts the cloud renderer in a GitHub Codespace |
| `docs/factory-optimization.md` | One-page explainer for the judges, with measured numbers |

## Run it on your device

No build step. From the repo root:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/next/factory/ and use the switch at the top.

## Run the cloud mode

In a GitHub Codespace: **Code > Codespaces**, choose this branch, and create a codespace. It installs Chromium and starts the server on port 7860; the **Factory stream** tab opens by itself. On your own machine:

```
cd cloud && npm install && npx playwright install chromium && bash start.sh
```

Then open http://localhost:7860. Full steps and expected speeds are in `cloud/README.md`.

Team QuantaQrious, VIT Chennai.
