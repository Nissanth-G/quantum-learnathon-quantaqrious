# Redesign brief (next/)

Goal: a calm, editorial, professional explainer. It should look like the work of a good design studio or a science desk at a great newspaper, not a generated template. Built in `next/` as a live preview at https://farrizjoy.github.io/QuantaQrious/next/, then promoted to the root.

## What to avoid (this is what read as "AI" before)
- Dark navy with purple/teal gradients, glossy badges, emoji icons.
- Every step in an identical bordered card with a "STEP N" pill and a "Why it matters" box.
- Pill buttons everywhere. Long paragraphs. Tracked all-caps eyebrows. 01/02/03 numbering as decoration.

## The system (already written; use it, don't fork it)
- `next/css/style.css`: tokens and primitives. White ground `--bg`, ink `--ink`, `--ink-2` and `--ink-3` for secondary text, `--zone` for pale panels, `--line` for hairlines. **Act 1 accent `--break` (vermilion #d9401e). Act 2 accent `--lock` (cobalt #1f45d6).** Status `--ok`/`--bad` only with a word or icon. Type: Space Grotesk (headings), Inter (body), JetBrains Mono (numbers, class `.num`).
- Primitives: `.wrap`, `.band` (and `.band.zone`), `.lede`, `.small`, `.btn` (`.btn.break`, `.btn.lock`, `.btn.quiet`), `.link` (text-button), `.seg` (segmented control via `UI.seg`), `details.more` (hidden detail behind a "+"), `.readout` (big numbers with small labels), `.status-ok` / `.status-bad`, `.act-head` with `.kicker`, `.tbl-wrap` + table, `.tip` (tooltip).
- **Scrollytelling** markup:
  ```html
  <div class="scrolly">
    <div class="scrolly-vis"><div class="stage"><canvas></canvas><div class="cap">…</div></div></div>
    <div class="scrolly-steps">
      <section class="step" data-step="seq"><span class="num-tag">1 / 6</span><h3>…</h3><p>…</p>…controls…</section>
    </div>
  </div>
  ```
  `UI.scrolly(root, (name, el, i) => …)` marks the step in the middle of the screen `.is-active` and calls you so you can switch what the sticky stage shows. On phones the stage sticks at the top (46vh) and the steps scroll under it.
- `next/js/ui.js` (global `UI`): `UI.reduced`, `UI.css('--lock')`, `UI.alpha(c, a)`, `UI.ease`, `UI.tween({ms, ease, update})`, `UI.canvas(el, draw)` (crisp DPR canvas, redraws on resize; call `.draw()` or `.drawNow()`), `UI.loop(el, frame)` (rAF loop only while on screen), `UI.scrolly`, `UI.seg(el, items, value, onChange)`, `UI.bars(canvasEl, opts)` (animated bar chart with hover tooltip; `chart.update({values, guides, marks}, animate)`), `UI.fmt(n)`.
- No Plotly in the redesign. Draw with canvas or SVG.

## Writing
- One short sentence per idea. Cut text by half compared with the old site. Details go inside `<details class="more"><summary>How?</summary><div>…</div></details>`.
- One main action per step (a `.btn`). Secondary choices are a `.seg` or a `.link`.
- Plain words for beginners. Numbers in `.num`.
- Accuracy: the QFT works by **interference**: waves from x values spaced r apart line up only near multiples of Q/r. Never say it "tries all answers at once". RSA isn't broken today. ML-KEM is NIST FIPS 203 (August 2024). Logical qubits are 2n + 3. RSA-2048 estimates are about 20 million noisy qubits (Gidney and Ekerå 2019) and under 1 million (Gidney 2025). Every number on screen comes from `../js/shor.js` or `../js/lwe.js`.

## Motion
- Purposeful, smooth, 60fps: canvas or SVG transforms, no layout animation, never animate CSS filters or blend modes.
- Everything has a still, readable state at load. Respect `UI.reduced` (show the end state, no loops).
- Pause loops off screen (`UI.loop`).

## Mobile
- Must work at 380px wide with no sideways scroll. Charts are readable at that width (fewer ticks, bigger labels). Tap targets are at least 44px.

## Files and owners during the redesign
- `next/index.html`, `next/js/main.js`, `next/js/hero.js`, `next/css/page.css`: shell, hero, closing, glossary.
- `next/js/act1.js`, `next/css/act1.css`: Act 1, renders into `#act1-root`, CSS scoped under `.act1`.
- `next/js/act2.js`, `next/css/act2.css`: Act 2, renders into `#act2-root`, CSS scoped under `.act2`.
- Script order in `next/index.html`: `../js/shor.js`, `../js/lwe.js`, `js/ui.js`, `js/hero.js`, `js/act1.js`, `js/act2.js`, `js/main.js`.
