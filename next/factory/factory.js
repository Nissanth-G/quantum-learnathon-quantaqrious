// Factory twin: Intrino's sponsor challenge (next/factory/).
// One procedural factory, drawn two ways:
//   Naive     = what a raw 1:1 export does: one mesh + one material per part, CAD-level detail,
//               live shadows, full pixel density, redraws every frame.
//   Optimized = GPU instancing per part type, merged static geometry, per-zone frustum culling,
//               two levels of detail, per-instance culling for moving things, cheap shading,
//               pixel density capped at 1.5, and drawing only when something changed.
// Both read the same model (seeded), so the scenes and the benchmark path are identical.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- palette (CLAUDE.md) ----------
const COL = {
  bg: 0xffffff, floor: 0xf3f5fa, line: 0xe3e6ee, ink: 0x111318, ink2: 0x5b6170, ink3: 0x8a90a0,
  lock: 0x1f45d6, lockWash: 0xe8edfc, brk: 0xd9401e, ok: 0x12804b, bad: 0xc62828,
  body: 0xd5d9e3, body2: 0xbfc5d2, belt: 0x2b2f38, white: 0xffffff,
};
const STATUS = {
  run: { word: 'Running', cls: 'st-run', col: COL.ok },
  idle: { word: 'Idle', cls: 'st-idle', col: COL.ink3 },
  fault: { word: 'Needs attention', cls: 'st-fault', col: COL.bad },
};

// ---------- seeded random ----------
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the factory model (plain data, no three.js) ----------
const LINE_GAP = 12, X0 = -66, X1 = 66, SEG = 2;
const TYPES = ['press', 'cnc', 'robot'];
const TYPE_NAME = { press: 'Press', cnc: 'CNC mill', robot: 'Robot arm' };
const ROLES = ['Operator', 'Operator', 'Operator', 'Technician', 'Quality check', 'Supervisor'];

function buildModel(lines) {
  const r = rng(2027 + lines);
  const zs = [];
  for (let l = 0; l < lines; l++) zs.push(-((lines - 1) * LINE_GAP) / 2 + l * LINE_GAP);
  const hallZ = lines * LINE_GAP + 8, hallX = 168;
  const m = { lines, zs, hallX, hallZ, machines: [], conveyors: [], products: [], workers: [], pillars: [], racks: [] };
  zs.forEach((z, l) => {
    for (let i = 0; i < 30; i++) {
      const type = TYPES[(l + Math.floor(i / 10)) % 3];
      const u = r();
      const status = u < 0.78 ? 'run' : u < 0.92 ? 'idle' : 'fault';
      m.machines.push({ id: m.machines.length, type, line: l, x: X0 + 2 + i * 4.4, z: z - 3.2, ry: type === 'robot' ? r() * Math.PI * 2 : 0,
        status, temp: 38 + r() * 30, rate: 40 + Math.floor(r() * 80), made: Math.floor(r() * 900), name: `${TYPE_NAME[type]} M-${String(m.machines.length + 1).padStart(3, '0')}` });
    }
    for (let x = X0 + SEG / 2, s = 0; x < X1; x += SEG, s++) m.conveyors.push({ id: m.conveyors.length, line: l, seg: s + 1, x, z });
    for (let i = 0; i < 40; i++) m.products.push({ id: m.products.length, line: l, z, u0: (i + r() * 0.5) / 40, speed: 0.9 + r() * 0.2, x: 0 });
    for (let i = 0; i < 50; i++) {
      const id = m.workers.length;
      const name = `W-${String(id + 1).padStart(4, '0')}`;
      const role = ROLES[Math.floor(r() * ROLES.length)];
      if (i < 15) {
        const mi = l * 30 + i * 2;
        const mc = m.machines[mi];
        m.workers.push({ id, name, role, line: l, walk: false, x: mc.x, z: z - 5.3, h: 0, machine: mi });
      } else {
        const len = 12 + r() * 48, x0 = X0 + r() * (X1 - X0 - len);
        m.workers.push({ id, name, role, line: l, walk: true, x0, x1: x0 + len, zw: z + 2.4 + r() * 3.2, speed: 0.9 + r() * 0.6, phase: r() * 2, x: x0, z: z + 3, h: 0 });
      }
    }
  });
  for (let x = -75; x <= 75; x += 30) for (let k = 0; k <= Math.floor(lines / 2); k++) {
    const z = zs[0] - 6 + k * 2 * LINE_GAP;
    if (z <= hallZ / 2) m.pillars.push({ x, z });
  }
  for (const side of [-1, 1]) for (let z = -hallZ / 2 + 3; z < hallZ / 2 - 2; z += 3.2) m.racks.push({ x: side * 79, z, side, fill: r() });
  return m;
}

function simulate(m, t) {
  for (const w of m.workers) {
    if (!w.walk) continue;
    const len = w.x1 - w.x0;
    let s = (w.phase + (t * w.speed) / len) % 2;
    const fwd = s < 1;
    if (!fwd) s = 2 - s;
    w.x = w.x0 + s * len; w.z = w.zw; w.h = fwd ? Math.PI / 2 : -Math.PI / 2;
  }
  for (const p of m.products) { const u = (p.u0 + (t * p.speed) / (X1 - X0)) % 1; p.x = X0 + 0.4 + u * (X1 - X0 - 0.8); }
}

// ---------- part shapes. detail: 'hi' (CAD export), 'mid' (near), 'lo' (far block) ----------
function seg(detail) { return detail === 'hi' ? 48 : 10; }
const box = (w, h, d, s = 1) => new THREE.BoxGeometry(w, h, d, s, s, s);
const cyl = (r, h, n) => new THREE.CylinderGeometry(r, r, h, n, 1);
const P = (g, color, x = 0, y = 0, z = 0, rx = 0, rz = 0) => ({ g, color, x, y, z, rx, rz });

function machineParts(type, detail) {
  const n = seg(detail), bs = detail === 'hi' ? 6 : 1;
  if (detail === 'lo') {
    if (type === 'robot') return [P(box(1.8, 0.5, 1.8), COL.ink2, 0, 0.25, 0), P(box(0.7, 2.2, 0.7), COL.body, 0, 1.6, 0)];
    if (type === 'cnc') return [P(box(3.2, 2.1, 2.4), COL.body, 0, 1.05, 0), P(box(0.7, 0.9, 0.7), COL.body2, -0.7, 2.55, 0)];
    return [P(box(3.2, 2.6, 2.4), COL.body, 0, 1.3, 0), P(box(2.8, 0.5, 2.0), COL.ink2, 0, 2.85, 0)];
  }
  if (type === 'press') return [
    P(box(3.2, 0.4, 2.4, bs), COL.ink2, 0, 0.2, 0),
    P(box(2.6, 2.2, 1.8, bs), COL.body, 0, 1.5, 0),
    P(box(2.8, 0.5, 2.0, bs), COL.ink2, 0, 2.85, 0),
    P(cyl(0.45, 1.2, n), COL.body2, 1.6, 1.6, 0, 0, Math.PI / 2),
    P(box(0.7, 0.9, 0.12, bs), COL.ink, -0.6, 1.4, 0.96),
  ];
  if (type === 'cnc') return [
    P(box(3.2, 0.3, 2.4, bs), COL.ink2, 0, 0.15, 0),
    P(box(3.0, 1.8, 2.1, bs), COL.body, 0, 1.2, 0),
    P(box(1.6, 0.9, 0.08, bs), COL.lockWash, 0.3, 1.35, 1.06),
    P(cyl(0.35, 1.3, n), COL.body2, -0.7, 2.75, 0),
    P(box(0.6, 0.8, 0.12, bs), COL.ink, -1.15, 1.3, 1.06),
  ];
  return [ // robot
    P(cyl(0.9, 0.5, n), COL.ink2, 0, 0.25, 0),
    P(cyl(0.35, 1.8, n), COL.body, 0, 1.4, 0),
    P(new THREE.SphereGeometry(0.42, n, Math.max(6, n / 2)), COL.body2, 0, 2.35, 0),
    P(box(2.2, 0.32, 0.32, bs), COL.body, 1.05, 2.35, 0),
    P(box(0.3, 0.6, 0.5, bs), COL.ink, 2.2, 2.1, 0),
  ];
}
const LAMP_Y = { press: 3.35, cnc: 2.55, robot: 2.95 };
const LAMP_X = { press: 0, cnc: 1.1, robot: 0 };

function conveyorParts(detail) {
  if (detail === 'lo') return [P(box(SEG, 0.95, 1.2), COL.ink3, 0, 0.47, 0)];
  const n = seg(detail), bs = detail === 'hi' ? 4 : 1;
  const parts = [P(box(SEG, 0.12, 1.0, bs), COL.belt, 0, 0.8, 0), P(box(SEG, 0.2, 0.08, bs), COL.ink3, 0, 0.86, 0.55), P(box(SEG, 0.2, 0.08, bs), COL.ink3, 0, 0.86, -0.55)];
  for (const sx of [-0.8, 0.8]) for (const sz of [-0.5, 0.5]) parts.push(P(cyl(0.05, 0.75, n), COL.ink2, sx, 0.37, sz));
  return parts;
}
function productGeo(detail) { return detail === 'hi' ? box(0.6, 0.4, 0.5, 6) : box(0.6, 0.4, 0.5); }
const PRODUCT_Y = 1.06;

function workerParts(detail) {
  if (detail === 'lo') return [P(box(0.5, 1.75, 0.4), COL.lock, 0, 0.88, 0)];
  const hi = detail === 'hi';
  const caps = hi ? new THREE.CapsuleGeometry(0.24, 0.8, 8, 24) : new THREE.CapsuleGeometry(0.24, 0.8, 2, 7);
  const head = hi ? new THREE.SphereGeometry(0.17, 48, 24) : new THREE.SphereGeometry(0.17, 8, 6);
  const helm = hi ? new THREE.SphereGeometry(0.2, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.SphereGeometry(0.2, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  return [P(caps, COL.lock, 0, 0.7, 0), P(head, COL.ink2, 0, 1.52, 0), P(helm, COL.white, 0, 1.58, 0)];
}

function pillarParts(detail) { return [P(cyl(0.3, 6, seg(detail)), COL.body2, 0, 3, 0), P(box(1.0, 0.3, 1.0), COL.ink3, 0, 0.15, 0)]; }
function rackParts(rk) {
  const parts = [P(box(0.12, 4.2, 2.8), COL.ink2, -0.55, 2.1, 0), P(box(0.12, 4.2, 2.8), COL.ink2, 0.55, 2.1, 0)];
  for (const y of [0.6, 1.9, 3.2]) parts.push(P(box(1.2, 0.08, 2.8), COL.ink3, 0, y, 0));
  const nBoxes = 1 + Math.floor(rk.fill * 4);
  for (let i = 0; i < nBoxes; i++) parts.push(P(box(0.9, 0.7, 0.8), COL.lockWash, 0, 0.6 + 0.39 + (i % 3) * 1.3, -0.9 + (i % 2) * 1.6));
  return parts;
}

// part -> geometry with its local transform baked in (and a vertex colour attribute for merging)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
function placed(part, withColor) {
  const g = part.g.clone();
  _e.set(part.rx, 0, part.rz); _q.setFromEuler(_e); _v.set(part.x, part.y, part.z);
  g.applyMatrix4(_m.compose(_v, _q, _s));
  g.deleteAttribute('uv');
  if (withColor) {
    _c.setHex(part.color);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  return g;
}
function bake(parts, transform) {
  const gs = parts.map((p) => { const g = placed(p, true); if (transform) g.applyMatrix4(transform); return g; });
  const out = mergeGeometries(gs, false);
  gs.forEach((g) => g.dispose());
  return out;
}

// ---------- renderer, camera, controls ----------
const stage = $('stage'), canvas = $('f-canvas');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  $('busy').hidden = false; $('busy').textContent = 'This browser could not start 3D graphics (WebGL).';
  throw err;
}
renderer.setClearColor(COL.bg);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 700);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.42; controls.minDistance = 6; controls.maxDistance = 320;
controls.screenSpacePanning = false;

// ---------- app state ----------
const S = {
  mode: 'opt', lines: 8, feed: !reduced, model: null, scenes: {}, simT: 0, statusClock: 0,
  sel: null, dirty: true, idleFor: 0, raf: 0, last: 0, onScreen: true, bench: null,
  stat: { frames: 0, cpu: 0, t0: performance.now(), calls: 0, tris: 0 }, lastPick: null,
};

function frameCamera() {
  const m = S.model, span = Math.max(m.hallX * 0.62, m.hallZ * 1.05);
  camera.position.set(span * 0.42, span * 0.55, span * 0.78);
  controls.target.set(0, 0, 0);
  controls.update();
}

function commonScene(m) {
  const sc = new THREE.Scene();
  sc.fog = new THREE.Fog(COL.bg, 220, 520);
  sc.add(new THREE.HemisphereLight(0xffffff, 0xc4c9d6, 2.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-40, 90, 50);
  sc.add(sun, sun.target);
  sc.userData.sun = sun;
  return sc;
}

// ---------- NAIVE: one mesh and one material per part ----------
function buildNaive(m) {
  const sc = commonScene(m), sun = sc.userData.sun;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sh = sun.shadow.camera; sh.left = -m.hallX / 1.6; sh.right = m.hallX / 1.6; sh.top = m.hallZ; sh.bottom = -m.hallZ; sh.near = 1; sh.far = 300;
  const meshes = [];
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1 });
  const addParts = (parent, parts, ref) => {
    for (const p of parts) {
      const mesh = new THREE.Mesh(p.g, mat(p.color));
      mesh.position.set(p.x, p.y, p.z); mesh.rotation.set(p.rx, 0, p.rz);
      mesh.castShadow = true; mesh.receiveShadow = true;
      if (ref) mesh.userData.ref = ref;
      parent.add(mesh); meshes.push(mesh);
    }
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(m.hallX, m.hallZ), mat(COL.floor));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor); meshes.push(floor);
  for (const z of m.zs) addParts(sc, [P(box(X1 - X0 + 4, 0.02, 0.12), COL.ink3, 0, 0.01, z + 1.6), P(box(X1 - X0 + 4, 0.02, 0.12), COL.ink3, 0, 0.01, z - 1.6)]);

  const lamps = [];
  for (const mc of m.machines) {
    const g = new THREE.Group(); g.position.set(mc.x, 0, mc.z); g.rotation.y = mc.ry; sc.add(g);
    addParts(g, machineParts(mc.type, 'hi'), { kind: 'machine', i: mc.id });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 16), new THREE.MeshStandardMaterial({ color: STATUS[mc.status].col, emissive: STATUS[mc.status].col, emissiveIntensity: 0.4 }));
    lamp.position.set(LAMP_X[mc.type], LAMP_Y[mc.type], 0); lamp.userData.ref = { kind: 'machine', i: mc.id };
    g.add(lamp); meshes.push(lamp); lamps[mc.id] = lamp;
  }
  for (const cv of m.conveyors) {
    const g = new THREE.Group(); g.position.set(cv.x, 0, cv.z); sc.add(g);
    addParts(g, conveyorParts('hi'), { kind: 'conveyor', i: cv.id });
  }
  const products = m.products.map((p) => {
    const mesh = new THREE.Mesh(productGeo('hi'), mat(COL.lockWash));
    mesh.castShadow = mesh.receiveShadow = true; mesh.userData.ref = { kind: 'product', i: p.id };
    mesh.position.set(p.x, PRODUCT_Y, p.z); sc.add(mesh); meshes.push(mesh); return mesh;
  });
  const workers = m.workers.map((w) => {
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); sc.add(g);
    addParts(g, workerParts('hi'), { kind: 'worker', i: w.id }); return g;
  });
  for (const pl of m.pillars) { const g = new THREE.Group(); g.position.set(pl.x, 0, pl.z); sc.add(g); addParts(g, pillarParts('hi')); }
  for (const rk of m.racks) { const g = new THREE.Group(); g.position.set(rk.x, 0, rk.z); sc.add(g); addParts(g, rackParts(rk)); }
  sc.userData = { ...sc.userData, kind: 'naive', meshes, lamps, products, workers, objects: meshes.length };
  return sc;
}

// ---------- OPTIMIZED ----------
function buildOpt(m) {
  const sc = commonScene(m);
  const matV = new THREE.MeshLambertMaterial({ vertexColors: true });
  const matLamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const geo = {
    mid: Object.fromEntries(TYPES.map((t) => [t, bake(machineParts(t, 'mid'))])),
    lo: Object.fromEntries(TYPES.map((t) => [t, bake(machineParts(t, 'lo'))])),
    convMid: bake(conveyorParts('mid')), convLo: bake(conveyorParts('lo')),
    lamp: new THREE.IcosahedronGeometry(0.22, 0),
    product: bake([P(productGeo('mid'), COL.lockWash, 0, 0, 0)]),
    wMid: bake(workerParts('mid')), wLo: bake(workerParts('lo')),
  };
  // static, non-moving structure: floor + aisle lines in one merged mesh
  const floorParts = [P(box(m.hallX, 0.02, m.hallZ), COL.floor, 0, -0.01, 0)];
  for (const z of m.zs) floorParts.push(P(box(X1 - X0 + 4, 0.02, 0.12), COL.ink3, 0, 0.01, z + 1.6), P(box(X1 - X0 + 4, 0.02, 0.12), COL.ink3, 0, 0.01, z - 1.6));
  const floor = new THREE.Mesh(bake(floorParts), matV); floor.matrixAutoUpdate = false; sc.add(floor);

  // zones: 4 across the hall x 1 per two lines. Each zone is culled as a whole when off screen.
  const zoneOf = (x, z) => `${Math.min(3, Math.max(0, Math.floor((x + 84) / 42)))}:${Math.max(0, Math.min(Math.ceil(m.lines / 2) - 1, Math.floor((z - m.zs[0] + 6) / (2 * LINE_GAP))))}`;
  const zones = new Map();
  const zone = (x, z) => { const k = zoneOf(x, z); if (!zones.has(k)) zones.set(k, { mach: { press: [], cnc: [], robot: [] }, conv: [], statics: [], box: new THREE.Box3() }); const zz = zones.get(k); zz.box.expandByPoint(_v.set(x, 0, z)); return zz; };
  m.machines.forEach((mc) => zone(mc.x, mc.z).mach[mc.type].push(mc));
  m.conveyors.forEach((cv) => zone(cv.x, cv.z).conv.push(cv));
  m.pillars.forEach((pl) => zone(pl.x, pl.z).statics.push(...pillarParts('mid').map((p) => ({ ...p, x: p.x + pl.x, z: p.z + pl.z }))));
  m.racks.forEach((rk) => zone(rk.x, rk.z).statics.push(...rackParts(rk).map((p) => ({ ...p, x: p.x + rk.x, z: p.z + rk.z }))));

  const pickables = [], zoneList = [], lampOf = [];
  const inst = (g, mat, items, place, kind) => {
    const im = new THREE.InstancedMesh(g, mat, items.length);
    items.forEach((it, i) => { place(it); im.setMatrixAt(i, _m); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
    im.userData = { kind, ids: items.map((it) => it.id) };
    return im;
  };
  const placeAt = (it) => _m.compose(_v.set(it.x, 0, it.z), _q.setFromEuler(_e.set(0, it.ry || 0, 0)), _s);
  for (const z of zones.values()) {
    const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group();
    root.add(near, far); sc.add(root);
    for (const t of TYPES) {
      const items = z.mach[t]; if (!items.length) continue;
      const a = inst(geo.mid[t], matV, items, placeAt, 'machine'), b = inst(geo.lo[t], matV, items, placeAt, 'machine');
      near.add(a); far.add(b); pickables.push(a, b);
      const lamps = inst(geo.lamp, matLamp, items, (it) => _m.compose(_v.set(it.x, 0, it.z).add(new THREE.Vector3(LAMP_X[t], LAMP_Y[t], 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, it.ry || 0)), _q.identity(), _s), 'machine');
      items.forEach((it, i) => { lamps.setColorAt(i, _c.setHex(STATUS[it.status].col)); lampOf[it.id] = { im: lamps, i }; });
      lamps.instanceColor.needsUpdate = true; root.add(lamps); pickables.push(lamps);
    }
    if (z.conv.length) {
      const a = inst(geo.convMid, matV, z.conv, placeAt, 'conveyor'), b = inst(geo.convLo, matV, z.conv, placeAt, 'conveyor');
      near.add(a); far.add(b); pickables.push(a, b);
    }
    if (z.statics.length) { const st = new THREE.Mesh(bake(z.statics), matV); st.matrixAutoUpdate = false; st.geometry.computeBoundingSphere(); root.add(st); }
    z.box.expandByScalar(5);
    const sphere = z.box.getBoundingSphere(new THREE.Sphere());
    zoneList.push({ near, far, sphere, root });
  }
  // moving things: one instanced mesh each (two for workers: near and far detail), culled per instance on the CPU
  const dyn = (g, n, kind) => { const im = new THREE.InstancedMesh(g, matV, n); im.frustumCulled = false; im.count = 0; im.userData = { kind, slots: new Int32Array(n) }; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); sc.add(im); pickables.push(im); return im; };
  const wMid = dyn(geo.wMid, m.workers.length, 'worker'), wLo = dyn(geo.wLo, m.workers.length, 'worker'), prod = dyn(geo.product, m.products.length, 'product');
  let objects = 0; sc.traverse((o) => { if (o.isMesh) objects++; });
  sc.userData = { ...sc.userData, kind: 'opt', zoneList, wMid, wLo, prod, pickables, lampOf, geos: geo, objects };
  return sc;
}

// ---------- per-frame updates ----------
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4(), _sph = new THREE.Sphere();
const LOD_ZONE = 70, LOD_WORKER = 45;

function updateNaive(sc, m) {
  const u = sc.userData;
  m.workers.forEach((w, i) => { const g = u.workers[i]; g.position.set(w.x, 0, w.z); g.rotation.y = w.h; });
  m.products.forEach((p, i) => { u.products[i].position.x = p.x; });
}
function updateOpt(sc, m) {
  const u = sc.userData, cam = camera.position;
  camera.updateMatrixWorld(); projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projView);
  for (const z of u.zoneList) {
    const near = cam.distanceTo(z.sphere.center) - z.sphere.radius < LOD_ZONE;
    z.near.visible = near; z.far.visible = !near;
  }
  let a = 0, b = 0;
  const wm = u.wMid, wl = u.wLo;
  for (const w of m.workers) {
    _sph.center.set(w.x, 0.9, w.z); _sph.radius = 1.1;
    if (!frustum.intersectsSphere(_sph)) continue;
    _m.makeRotationY(w.h); _m.setPosition(w.x, 0, w.z);
    if (cam.distanceTo(_sph.center) < LOD_WORKER) { wm.setMatrixAt(a, _m); wm.userData.slots[a++] = w.id; }
    else { wl.setMatrixAt(b, _m); wl.userData.slots[b++] = w.id; }
  }
  wm.count = a; wl.count = b; wm.instanceMatrix.needsUpdate = wl.instanceMatrix.needsUpdate = true;
  let c = 0; const pm = u.prod;
  for (const p of m.products) {
    _sph.center.set(p.x, PRODUCT_Y, p.z); _sph.radius = 0.5;
    if (!frustum.intersectsSphere(_sph)) continue;
    _m.makeTranslation(p.x, PRODUCT_Y, p.z); pm.setMatrixAt(c, _m); pm.userData.slots[c++] = p.id;
  }
  pm.count = c; pm.instanceMatrix.needsUpdate = true;
}

function setLampStatus(mc) {
  const col = STATUS[mc.status].col;
  const n = S.scenes.naive, o = S.scenes.opt;
  if (n) { const l = n.userData.lamps[mc.id]; l.material.color.setHex(col); l.material.emissive.setHex(col); }
  if (o) { const l = o.userData.lampOf[mc.id]; l.im.setColorAt(l.i, _c.setHex(col)); l.im.instanceColor.needsUpdate = true; }
}

// ---------- selection marker ----------
const marker = new THREE.Mesh(new THREE.RingGeometry(1, 1.22, 40), new THREE.MeshBasicMaterial({ color: COL.brk, side: THREE.DoubleSide }));
marker.rotation.x = -Math.PI / 2; marker.visible = false; marker.renderOrder = 2;
function placeMarker() {
  if (!S.sel) { marker.visible = false; return; }
  const o = objOf(S.sel); if (!o) return;
  const r = S.sel.kind === 'worker' ? 0.7 : S.sel.kind === 'product' ? 0.6 : S.sel.kind === 'conveyor' ? 1.3 : 2.2;
  marker.scale.setScalar(r); marker.position.set(o.x, 0.04, o.z); marker.visible = true;
}
function objOf(ref) { const m = S.model; return ref.kind === 'machine' ? m.machines[ref.i] : ref.kind === 'worker' ? m.workers[ref.i] : ref.kind === 'conveyor' ? m.conveyors[ref.i] : m.products[ref.i]; }

// ---------- info card ----------
function showCard() {
  const card = $('card');
  if (!S.sel) { card.hidden = true; return; }
  const m = S.model, o = objOf(S.sel);
  let kind, name, st, rows;
  if (S.sel.kind === 'machine') {
    kind = `Machine · Line ${o.line + 1}`; name = o.name; st = STATUS[o.status];
    const made = o.made + (o.status === 'run' ? Math.floor((S.simT * o.rate) / 3600) : 0);
    rows = [['Made this shift', fmt(made)], ['Rate', `${o.rate} / hour`], ['Temperature', `${(o.temp + (o.status === 'run' ? 2 * Math.sin(S.simT / 7 + o.id) : -8)).toFixed(1)} °C`], ['Position', `${o.x.toFixed(1)}, ${o.z.toFixed(1)} m`]];
  } else if (S.sel.kind === 'worker') {
    kind = `Worker · Line ${o.line + 1}`; name = o.name;
    st = o.walk ? { word: 'Walking the aisle', cls: 'st-idle' } : { word: 'On task', cls: 'st-run' };
    rows = [['Role', o.role], ['Task', o.walk ? 'Line check' : m.machines[o.machine].name], ['Shift', 'A · 06:00 to 14:00'], ['Position', `${o.x.toFixed(1)}, ${o.z.toFixed(1)} m`]];
  } else if (S.sel.kind === 'conveyor') {
    kind = `Conveyor · Line ${o.line + 1}`; name = `Belt section ${o.seg}`; st = STATUS.run;
    rows = [['Speed', '1.0 m/s'], ['Length', `${SEG} m`], ['Position', `${o.x.toFixed(1)}, ${o.z.toFixed(1)} m`]];
  } else {
    kind = `Product · Line ${o.line + 1}`; name = `Box P-${String(o.id + 1).padStart(5, '0')}`; st = { word: 'On the belt', cls: 'st-run' };
    rows = [['Next stop', 'Packing'], ['Progress', `${Math.round(((o.x - X0) / (X1 - X0)) * 100)}%`], ['Position', `${o.x.toFixed(1)}, ${o.z.toFixed(1)} m`]];
  }
  $('card-kind').textContent = kind; $('card-name').textContent = name;
  $('card-status').className = `f-card-status ${st.cls}`; $('card-status').innerHTML = `<i></i>${st.word}`;
  $('card-rows').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  card.hidden = false;
}
$('card-x').addEventListener('click', () => { S.sel = null; placeMarker(); showCard(); wake(); });

// ---------- picking ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || S.bench) return;
  const rect = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const sc = S.scenes[S.mode], t0 = performance.now();
  let ref = null;
  if (sc.userData.kind === 'naive') {
    const hits = ray.intersectObjects(sc.children, true);
    for (const h of hits) { let o = h.object; while (o && !o.userData.ref) o = o.parent; if (o) { ref = o.userData.ref; break; } }
  } else {
    const list = sc.userData.pickables.filter((im) => im.count > 0 && im.parent.visible && (im.parent === sc || im.parent.parent.visible));
    list.forEach((im) => { if (im.userData.slots) im.computeBoundingSphere(); });
    const hits = ray.intersectObjects(list, false);
    const h = hits[0];
    if (h) ref = { kind: h.object.userData.kind, i: h.object.userData.ids ? h.object.userData.ids[h.instanceId] : h.object.userData.slots[h.instanceId] };
  }
  S.lastPick = performance.now() - t0;
  $('cap-right').textContent = `Last tap found in ${S.lastPick.toFixed(1)} ms`;
  S.sel = ref; placeMarker(); showCard(); wake();
});

// ---------- loop: draw only while on screen; optimized draws only when something changed ----------
function wake() { S.dirty = true; S.idleFor = 0; if (!S.inTick && !S.raf && S.onScreen && !document.hidden) { S.last = performance.now(); S.raf = requestAnimationFrame(tick); } }
controls.addEventListener('change', wake);

function tick(now) {
  S.raf = 0; S.inTick = true;
  try { tickBody(now); } finally { S.inTick = false; }
}
function tickBody(now) {
  const dt = Math.min(0.1, (now - S.last) / 1000); S.last = now;
  const sc = S.scenes[S.mode]; if (!sc) return;
  if (S.bench) benchStep(now);
  if (sc !== S.scenes[S.mode]) { wake(); S.raf = requestAnimationFrame(tick); return; } // mode changed mid-frame
  if (controls.update()) S.dirty = true;
  if (S.feed) {
    S.simT += dt; simulate(S.model, S.simT); S.dirty = true;
    S.statusClock += dt;
    if (S.statusClock > 2.5) { // the live feed: now and then a machine changes status
      S.statusClock = 0;
      const mc = S.model.machines[Math.floor(Math.random() * S.model.machines.length)];
      mc.status = mc.status === 'run' ? (Math.random() < 0.6 ? 'idle' : 'fault') : 'run';
      setLampStatus(mc);
    }
  }
  const naive = S.mode === 'naive';
  if (naive || S.dirty) {
    const t0 = performance.now();
    if (naive) updateNaive(sc, S.model); else updateOpt(sc, S.model);
    placeMarker();
    renderer.render(sc, camera);
    S.stat.cpu += performance.now() - t0; S.stat.frames++;
    S.stat.calls = renderer.info.render.calls; S.stat.tris = renderer.info.render.triangles;
    S.dirty = false; S.idleFor = 0;
  } else S.idleFor += dt;
  hud(now);
  if (S.onScreen && !document.hidden && (naive || S.idleFor < 0.4)) S.raf = requestAnimationFrame(tick);
  else hud(now, true);
}

function hud(now, idle) {
  const el = now - S.stat.t0;
  if (!idle && el < 500) return;
  const sc = S.scenes[S.mode];
  const fps = S.stat.frames / (el / 1000);
  if (idle || S.stat.frames === 0) { $('hud-fps').textContent = 'idle'; $('hud-ms').textContent = '0 ms'; }
  else { $('hud-fps').textContent = fmt(fps); $('hud-ms').textContent = `${(S.stat.cpu / S.stat.frames).toFixed(1)} ms`; }
  $('hud-calls').textContent = fmt(S.stat.calls); $('hud-tris').textContent = fmt(S.stat.tris);
  $('hud-objs').textContent = fmt(sc.userData.objects);
  if (S.sel && S.feed) showCard();
  if (S.bench) S.bench.samples.push({ fps, ms: S.stat.frames ? S.stat.cpu / S.stat.frames : 0, calls: S.stat.calls, tris: S.stat.tris });
  S.stat.frames = 0; S.stat.cpu = 0; S.stat.t0 = now;
}

// ---------- building and switching ----------
function dispose(sc) {
  if (!sc) return;
  sc.remove(marker);
  sc.traverse((o) => { if (o.isMesh) { if (o.geometry && !o.userData.shared) o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((mt) => mt && mt.dispose()); if (o.isInstancedMesh) o.dispose(); } });
}
function ensureScene(mode) {
  if (S.scenes[mode]) return Promise.resolve();
  $('busy').hidden = false;
  return new Promise((res) => setTimeout(() => {
    S.scenes[mode] = mode === 'naive' ? buildNaive(S.model) : buildOpt(S.model);
    simulate(S.model, S.simT);
    $('busy').hidden = true; res();
  }, 30));
}
function setPixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(S.mode === 'naive' ? dpr : Math.min(dpr, 1.5));
  resize();
}
async function setMode(mode) {
  S.mode = mode;
  segSet('mode', mode);
  $('hud-mode').textContent = mode === 'naive' ? 'Naive' : 'Optimized';
  $('hud-mode').classList.toggle('naive', mode === 'naive');
  // free the other scene's GPU memory: a naive export is huge, and keeping it around slows everything else
  const other = mode === 'naive' ? 'opt' : 'naive';
  if (S.scenes[other]) { dispose(S.scenes[other]); delete S.scenes[other]; renderer.renderLists.dispose(); }
  await ensureScene(mode);
  S.scenes[mode].add(marker);
  setPixelRatio();
  S.stat.frames = 0; S.stat.cpu = 0; S.stat.t0 = performance.now();
  wake();
}
async function setSize(lines) {
  S.lines = lines; segSet('size', String(lines));
  Object.values(S.scenes).forEach(dispose); S.scenes = {};
  S.model = buildModel(lines); S.sel = null; showCard(); simulate(S.model, S.simT);
  frameCamera(); feedInfo();
  await setMode(S.mode);
}
function feedInfo() {
  const n = S.model.workers.length, bytes = n * 12 * 10;
  $('feed-kb').textContent = `${(bytes / 1024).toFixed(0)} KB/s`;
  $('feed-math').textContent = `${fmt(n)} workers × 12 bytes each (x, z and heading) × 10 updates a second. A machine's status is 1 byte, sent only when it changes. ${fmt(S.model.machines.length)} machines, ${fmt(S.model.conveyors.length)} belt sections and ${fmt(S.model.products.length)} boxes cost nothing to send, because both sides already know the layout.`;
}

// ---------- benchmark: same camera path, each mode ----------
function benchStep(now) {
  const b = S.bench; if (b.done) return;
  const t = (now - b.t0) / 1000;
  const m = S.model, R = Math.max(m.hallX * 0.55, m.hallZ * 0.9);
  const a = 0.6 + t * 0.35;
  camera.position.set(Math.cos(a) * R, R * 0.45, Math.sin(a) * R * 0.8); controls.target.set(0, 0, 0); camera.lookAt(0, 0, 0);
  S.dirty = true;
  if (t > b.dur) { b.done = true; finishLeg(now); }
}
async function finishLeg(now) {
  const b = S.bench;
  const s = b.samples.slice(1); // drop the warm-up sample
  const avg = (k) => s.reduce((acc, x) => acc + x[k], 0) / Math.max(1, s.length);
  b.results.push({ mode: S.mode, fps: avg('fps'), calls: avg('calls'), tris: avg('tris'), ms: avg('ms') });
  if (b.queue.length) {
    const next = b.queue.shift(); S.bench = null;
    await setMode(next);
    S.bench = { ...b, done: false, t0: performance.now(), samples: [] }; wake();
  } else { S.bench = null; showBench(b.results); controls.enabled = true; $('bench').disabled = false; S.feed = b.feedWas; segSet('feed', S.feed ? 'on' : 'off'); frameCamera(); await setMode(b.modeWas); }
}
function showBench(res) {
  const name = { naive: 'Naive', opt: 'Optimized' };
  res = [...res].sort((x) => (x.mode === 'naive' ? -1 : 1));
  $('bench-body').innerHTML = res.map((r) => `<tr class="${r.mode}"><td>${name[r.mode]}</td><td class="n">${r.fps.toFixed(0)}</td><td class="n">${fmt(r.calls)}</td><td class="n">${fmt(r.tris)}</td><td class="n">${r.ms.toFixed(1)}</td></tr>`).join('');
  const n = res.find((r) => r.mode === 'naive'), o = res.find((r) => r.mode === 'opt');
  $('bench-sum').textContent = n && o ? `Optimized used ${Math.round(n.calls / Math.max(1, o.calls))}× fewer draw calls and ${Math.round(n.tris / Math.max(1, o.tris))}× fewer triangles, ${S.lines} lines, ${fmt(S.model.workers.length)} workers. Frame rate tops out at your screen's refresh rate.` : '';
  $('bench-wrap').hidden = false;
  window.__bench = res; // read by tests
}
$('bench').addEventListener('click', async () => {
  $('bench').disabled = true; controls.enabled = false; S.sel = null; showCard();
  // optimized first: a huge naive scene can leave a slow GPU busy for a while after it's gone
  const b = { dur: 5, results: [], queue: ['naive'], modeWas: S.mode, feedWas: S.feed, samples: [] };
  S.feed = true; segSet('feed', 'on');
  await setMode('opt');
  S.bench = { ...b, t0: performance.now() }; wake();
});

// ---------- controls UI ----------
function segSet(id, v) { document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); }
function bindSeg(id, fn) { document.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener('click', () => { if (!S.bench) fn(b.dataset.v); })); }
bindSeg('mode', (v) => setMode(v));
bindSeg('size', (v) => setSize(+v));
bindSeg('feed', (v) => { S.feed = v === 'on'; segSet('feed', v); wake(); });

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); wake();
}
new ResizeObserver(resize).observe(stage);
new IntersectionObserver(([en]) => { S.onScreen = en.isIntersecting; if (S.onScreen) wake(); }).observe(stage);
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

segSet('feed', S.feed ? 'on' : 'off');
setSize(8);
if (/[?&]debug\b/.test(location.search)) window.__twin = { S, camera, controls, THREE, renderer };
