// Cloud renderer for the factory twin.
// We open the car-plant page in a headless browser and draw it there (software WebGL, so no graphics chip
// is needed). Then we stream the frames to viewers as JPEG pictures over a WebSocket. Viewers only show
// the pictures and send their taps, drags and zooms back. No 3D runs on the viewer's phone or laptop.
//
//   node server.js            then open http://localhost:7860/
//
// Settings (environment variables): PORT (7860), WIDTH (1280), HEIGHT (720), QUALITY (JPEG 1-100, 60),
// MOVE_QUALITY (JPEG quality while the camera moves in Cloud mode, 35), DEFAULT_MODE (cloud, opt or naive; cloud),
// SITE_ROOT (folder holding next/factory, default: the repo this file sits in).
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = +process.env.PORT || 7860;
const W = +process.env.WIDTH || 1280;
const H = +process.env.HEIGHT || 720;
const QUALITY = +process.env.QUALITY || 60;
const MOVE_QUALITY = +process.env.MOVE_QUALITY || 35;
const DEFAULT_MODE = ['cloud', 'opt', 'naive'].includes(process.env.DEFAULT_MODE) ? process.env.DEFAULT_MODE : 'cloud';
const ROOT = path.resolve(process.env.SITE_ROOT || path.join(__dirname, '..'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

// ---------- static files (the factory page for the headless browser, and the viewer page) ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(302, { Location: '/next/factory/cloud.html' }); return res.end(); }
  if (url.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, viewers: clients.size, ready })); }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  let file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  if (rel.split('/').some((p) => p.startsWith('.'))) { res.writeHead(404); return res.end(); } // no dotfiles
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  });
});

// ---------- the headless browser that does all the drawing ----------
let page = null, cdp = null, ready = false, streaming = false;
let pageMode = 'opt', curQ = QUALITY, stillTimer = null, pointerDown = false;
const stats = { frames: 0, bytes: 0, fps: 0, kbPerFrame: 0, mbit: 0, page: null };

async function launchBrowser() {
  if (process.env.LAUNCHER) return require(path.resolve(process.env.LAUNCHER))(require(process.env.PW_MODULE || 'playwright'));
  const { chromium } = require(process.env.PW_MODULE || 'playwright');
  return chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--disable-dev-shm-usage'],
  });
}

async function startRenderer() {
  const browser = await launchBrowser();
  browser.on('disconnected', () => { console.error('Renderer stopped; restarting in 2 s'); ready = false; streaming = false; setTimeout(startRenderer, 2000); });
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('page console:', m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/next/factory/?cloud`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__cloud && window.__cloud.ready(), null, { timeout: 120000 });
  cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', onFrame);
  await page.evaluate((m) => window.__cloud.set('mode', m), DEFAULT_MODE).catch(() => {});
  pageMode = DEFAULT_MODE; curQ = QUALITY;
  ready = true;
  console.log(`Renderer ready: ${W}x${H}, JPEG quality ${QUALITY}, ${os.cpus().length} CPU cores`);
  await syncActive();
}

function onFrame({ data, sessionId }) {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  const buf = Buffer.from(data, 'base64');
  stats.frames++; stats.bytes += buf.length;
  for (const ws of clients) if (ws.readyState === 1 && ws.bufferedAmount < 1.5e6) ws.send(buf, { binary: true }); // a slow viewer skips frames instead of lagging
}

// draw and stream only while someone is watching
async function syncActive() {
  if (!ready) return;
  const want = clients.size > 0;
  if (want === streaming) return;
  streaming = want;
  await page.evaluate((on) => window.__cloud.active(on), want).catch(() => {});
  if (want) await startCast();
  else await cdp.send('Page.stopScreencast').catch(() => {});
}

// The screencast only sends a picture when the page repaints. So a still camera with the feed paused sends nothing.
function startCast() { return cdp.send('Page.startScreencast', { format: 'jpeg', quality: curQ, maxWidth: W, maxHeight: H, everyNthFrame: 1 }).catch(() => {}); }
async function setQuality(q) {
  if (q === curQ) return;
  curQ = q;
  if (streaming) { await cdp.send('Page.stopScreencast').catch(() => {}); await startCast(); }
}
// Cloud mode: smaller, blurrier pictures while the camera moves, full quality half a second after it stops
async function cameraMoved() {
  if (pageMode !== 'cloud') return;
  clearTimeout(stillTimer);
  stillTimer = setTimeout(() => enqueue({ t: 'still' }), 500);
  await setQuality(MOVE_QUALITY);
}

// ---------- input from viewers, applied in order (mouse moves are merged) ----------
const queue = [];
let busy = false;
function enqueue(msg) {
  const last = queue[queue.length - 1];
  if (msg.t === 'pm' && last && last.t === 'pm') queue[queue.length - 1] = msg; else queue.push(msg);
  if (!busy) drain();
}
async function drain() {
  busy = true;
  while (queue.length) { try { await apply(queue.shift()); } catch (e) { console.error('input error:', e.message); } }
  busy = false;
}
const clamp01 = (v) => Math.min(1, Math.max(0, +v || 0));
async function apply(m) {
  if (!ready) return;
  const x = clamp01(m.x) * W, y = clamp01(m.y) * H;
  const button = m.b === 2 ? 'right' : 'left';
  switch (m.t) {
    case 'pd': pointerDown = true; await page.mouse.move(x, y); await page.mouse.down({ button }); break;
    case 'pm': await page.mouse.move(x, y); if (pointerDown) await cameraMoved(); break;
    case 'pu': pointerDown = false; await page.mouse.move(x, y); await page.mouse.up({ button }); break;
    case 'wh': await cameraMoved(); await page.mouse.move(x, y); await page.mouse.wheel(0, Math.max(-600, Math.min(600, +m.dy || 0))); break;
    case 'still': await setQuality(QUALITY); break;
    case 'set':
      if (['mode', 'size', 'feed'].includes(m.k) && /^[a-z0-9]{1,6}$/.test(String(m.v))) {
        await page.evaluate(([k, v]) => window.__cloud.set(k, v), [m.k, String(m.v)]);
        if (m.k === 'mode' && ['cloud', 'opt', 'naive'].includes(m.v)) { pageMode = m.v; if (m.v !== 'cloud') { clearTimeout(stillTimer); await setQuality(QUALITY); } }
      }
      break;
    case 'bench': await page.evaluate(() => window.__cloud.bench()); break;
  }
}

// ---------- viewers ----------
const clients = new Set();
const wss = new WebSocketServer({ server, path: '/stream', maxPayload: 4096 });
wss.on('connection', (ws) => {
  clients.add(ws);
  syncActive();
  ws.send(JSON.stringify({ t: 'hello', w: W, h: H, ready }));
  ws.on('message', (raw, isBinary) => {
    if (isBinary) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', c: m.c })); return; }
    enqueue(m);
  });
  ws.on('close', () => { clients.delete(ws); syncActive(); });
});

// once a second: what the server is doing, for the viewer's overlay
setInterval(async () => {
  stats.fps = stats.frames; stats.kbPerFrame = stats.frames ? stats.bytes / stats.frames / 1024 : 0; stats.mbit = (stats.bytes * 8) / 1e6;
  stats.frames = 0; stats.bytes = 0;
  if (ready && streaming) stats.page = await page.evaluate(() => window.__cloud.stats()).catch(() => null);
  const msg = JSON.stringify({ t: 'stats', streamFps: stats.fps, kbPerFrame: +stats.kbPerFrame.toFixed(1), mbit: +stats.mbit.toFixed(2), cores: os.cpus().length, load: +os.loadavg()[0].toFixed(2), viewers: clients.size, ready, page: stats.page });
  for (const ws of clients) if (ws.readyState === 1) ws.send(msg);
}, 1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Factory cloud renderer listening on port ${PORT}, serving ${ROOT}`);
  startRenderer().catch((e) => { console.error('Could not start the renderer:', e); process.exit(1); });
});
