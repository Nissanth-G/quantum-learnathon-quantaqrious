// Factory twin: Intrino's sponsor challenge (next/factory/).
// A car plant built in code: body shop (robot welding cells), paint shop (booths), final assembly
// (stations, parts racks, workers), logistics (forklifts, robot carts, storage racks, overhead cranes).
// Layout inspired by publicly published car-plant layouts. All names and numbers are simulated.
// We draw one model three ways:
//   Naive: what a raw 1:1 export does. One mesh and one material per part, full detail,
//     live shadows, full pixel density, and a redraw every frame.
//   Optimized: one instanced mesh per kind of object, merged shapes, simpler shapes far away,
//     skipping what's off screen, cheap shading, at most 1.5 pixels per point, and a redraw
//     only when something changed.
//   Cloud: Optimized, plus Distant Horizons style detail by distance, one block per far zone,
//     and a haze cut-off. The server draws it and streams pictures (cloud/server.js).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pad = (n, k) => String(n).padStart(k, '0');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- palette (CLAUDE.md) ----------
const COL = {
  bg: 0xffffff, floor: 0xeef0f5, line: 0xe3e6ee, ink: 0x111318, ink2: 0x5b6170, ink3: 0x8a90a0,
  lock: 0x1f45d6, lockWash: 0xe8edfc, brk: 0xd9401e, brkWash: 0xfbe9e4, ok: 0x12804b, bad: 0xc62828,
  body: 0xd5d9e3, body2: 0xbfc5d2, white: 0xf7f8fb, belt: 0x2b2f38, glass: 0x1c2030, steel: 0xa3a9b6,
};
const STATUS = {
  run: { word: 'Running', cls: 'st-run', col: COL.ok },
  idle: { word: 'Idle', cls: 'st-idle', col: COL.ink3 },
  fault: { word: 'Needs attention', cls: 'st-fault', col: COL.bad },
};
const PAINTS = [
  { hex: COL.lock, name: 'Cobalt blue' }, { hex: 0xf4f5f8, name: 'Pearl white' }, { hex: 0x2a2d35, name: 'Graphite' },
  { hex: 0x9aa1ae, name: 'Silver' }, { hex: COL.brk, name: 'Vermilion' },
];

function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- shapes ----------
const box = (w, h, d, s = 1) => new THREE.BoxGeometry(w, h, d, s, s, s);
const cyl = (r, h, n, r2 = r) => new THREE.CylinderGeometry(r, r2, h, n, 1);
const sph = (r, n) => new THREE.SphereGeometry(r, n, Math.max(4, Math.round(n / 2)));
// a part: shape, colour, position and turn. paint means it takes the object's own colour.
const P = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, paint = false) => ({ g, color, x, y, z, rx, ry, rz, paint });
const N = (d) => (d === 'hi' ? 40 : 8); // round segments per detail level
const B = (d) => (d === 'hi' ? 4 : 1); // box subdivisions per detail level

function carShape() { // side profile of a hatchback, metres
  const s = new THREE.Shape();
  s.moveTo(-2.25, 0.28); s.lineTo(2.25, 0.28); s.lineTo(2.3, 0.62);
  s.quadraticCurveTo(2.25, 0.8, 1.85, 0.84); s.lineTo(0.95, 0.9);
  s.quadraticCurveTo(0.5, 1.32, 0.15, 1.36); s.lineTo(-1.15, 1.36);
  s.quadraticCurveTo(-1.6, 1.3, -1.95, 0.98); s.lineTo(-2.3, 0.9); s.lineTo(-2.25, 0.28);
  return s;
}
function glassShape() {
  const s = new THREE.Shape();
  s.moveTo(0.88, 0.91); s.quadraticCurveTo(0.48, 1.27, 0.18, 1.3); s.lineTo(-1.12, 1.3);
  s.quadraticCurveTo(-1.55, 1.25, -1.86, 0.98); s.lineTo(0.88, 0.91);
  return s;
}
function extrude(which, depth, d) {
  const hi = d === 'hi';
  const g = new THREE.ExtrudeGeometry(which === 'car' ? carShape() : glassShape(), { depth, curveSegments: hi ? 24 : 3, bevelEnabled: hi, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 5 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- kinds of object; parts per detail: 'hi' = CAD export, 'mid' = near, 'lo' = far block ----------
const KINDS = {
  carBare: { dyn: true, tint: true, parts: (d) => d === 'lo' ? [P(box(4.5, 1.05, 1.8), COL.white, 0, 0.82, 0, 0, 0, 0, true)]
    : [P(extrude('car', 1.8, d), COL.white, 0, 0, 0, 0, 0, 0, true), P(box(4.3, 0.1, 1.6), COL.ink2, 0, 0.26, 0)] },
  car: { dyn: true, tint: true, parts: (d) => {
    if (d === 'lo') return [P(box(4.5, 1.05, 1.8), COL.white, 0, 0.82, 0, 0, 0, 0, true), P(box(1.9, 0.4, 1.84), COL.glass, -0.5, 1.15, 0)];
    const parts = [P(extrude('car', 1.8, d), COL.white, 0, 0, 0, 0, 0, 0, true), P(extrude('glass', 1.86, d), COL.glass)];
    for (const x of [-1.42, 1.42]) for (const z of [-0.82, 0.82]) {
      parts.push(P(cyl(0.34, 0.24, N(d)), COL.ink, x, 0.34, z, Math.PI / 2));
      if (d === 'hi') parts.push(P(cyl(0.2, 0.26, N(d)), COL.steel, x, 0.34, z, Math.PI / 2));
    }
    if (d === 'hi') for (const z of [-0.6, 0.6]) parts.push(P(box(0.06, 0.12, 0.34), COL.white, 2.29, 0.62, z));
    return parts;
  } },
  robotBase: { parts: (d) => [P(box(1.1, 0.6, 1.1, B(d)), COL.ink2, 0, 0.3, 0), P(cyl(0.48, 0.3, N(d)), COL.ink, 0, 0.75, 0)], lo: () => [P(box(1.1, 0.9, 1.1), COL.ink2, 0, 0.45, 0)] },
  robotArm: { dyn: true, parts: (d) => {
    if (d === 'lo') return [P(box(0.6, 1.4, 0.6), COL.white, 0.2, 1.6, 0), P(box(1.8, 0.35, 0.35), COL.white, 1.1, 2.0, 0)];
    const n = N(d);
    const parts = [
      P(cyl(0.44, 0.5, n), COL.white, 0, 1.15, 0), P(sph(0.32, n), COL.ink2, 0.1, 1.55, 0),
      P(box(0.36, 1.45, 0.36, B(d)), COL.white, 0.3, 2.1, 0, 0, 0, -0.32), P(sph(0.26, n), COL.ink2, 0.55, 2.78, 0),
      P(box(1.55, 0.3, 0.3, B(d)), COL.white, 1.3, 2.78, 0, 0, 0, -0.18), P(cyl(0.15, 0.32, n), COL.ink2, 2.05, 2.55, 0),
      P(box(0.22, 0.55, 0.2, B(d)), COL.ink, 2.08, 2.2, 0), P(cyl(0.05, 0.35, n), COL.steel, 2.08, 1.8, 0),
    ];
    if (d === 'hi') parts.push(P(cyl(0.05, 1.2, n), COL.ink, -0.1, 1.9, 0.2, 0, 0, 0.2), P(box(0.12, 0.5, 0.2), COL.ink2, 1.6, 2.95, 0));
    return parts;
  } },
  fence: { parts: (d) => {
    const parts = [P(box(10, 1.6, 0.04, B(d)), COL.line, 0, 1.0, 0), P(box(10, 0.08, 0.1), COL.brk, 0, 1.86, 0), P(box(10, 0.08, 0.1), COL.brk, 0, 0.18, 0)];
    for (let x = -5; x <= 5; x += d === 'hi' ? 1.25 : 5) parts.push(P(box(0.08, 1.9, 0.08), COL.ink2, x, 0.95, 0));
    return parts;
  }, lo: () => [P(box(10, 1.9, 0.1), COL.body2, 0, 0.95, 0)] },
  lamp: { tint: true, parts: (d) => [P(box(0.1, 2.8, 0.1), COL.white, 0, 1.4, 0), P(d === 'hi' ? sph(0.2, 24) : new THREE.IcosahedronGeometry(0.22, 0), COL.white, 0, 3.0, 0, 0, 0, 0, true)] },
  skid: { parts: (d) => {
    const parts = [P(box(4, 0.12, 0.12), COL.ink3, 0, 0.45, 0.55), P(box(4, 0.12, 0.12), COL.ink3, 0, 0.45, -0.55)];
    const n = d === 'hi' ? 6 : 2;
    for (let i = 0; i < n; i++) parts.push(P(cyl(0.06, 1.2, N(d)), COL.steel, -1.6 + (i * 3.2) / (n - 1), 0.5, 0, Math.PI / 2));
    if (d === 'hi') for (const x of [-1.6, 1.6]) for (const z of [-0.55, 0.55]) parts.push(P(cyl(0.05, 0.4, 16), COL.ink2, x, 0.2, z));
    return parts;
  }, lo: () => [P(box(4, 0.5, 1.2), COL.ink3, 0, 0.25, 0)] },
  slat: { parts: (d) => [P(box(4, 0.45, 3.0, B(d)), COL.ink3, 0, 0.22, 0), P(box(4, 0.06, 2.6, B(d)), COL.belt, 0, 0.48, 0), P(box(4, 0.12, 0.1), COL.brk, 0, 0.5, 1.5), P(box(4, 0.12, 0.1), COL.brk, 0, 0.5, -1.5)],
    lo: () => [P(box(4, 0.5, 3.0), COL.ink3, 0, 0.25, 0)] },
  booth: { parts: (d) => [
    P(box(11.6, 4.4, 6.4, B(d)), COL.white, 0, 2.2, 0), P(box(11.6, 0.5, 6.5), COL.lockWash, 0, 2.7, 0), P(box(11.6, 0.15, 6.5), COL.ink3, 0, 4.45, 0),
    P(cyl(0.45, 11.6, N(d)), COL.steel, 0, 4.95, 1.6, 0, 0, Math.PI / 2), P(cyl(0.45, 11.6, N(d)), COL.steel, 0, 4.95, -1.6, 0, 0, Math.PI / 2),
    P(box(1.2, 1.0, 1.2, B(d)), COL.body2, 3, 5.0, 0),
  ], lo: () => [P(box(11.6, 4.6, 6.4), COL.white, 0, 2.3, 0)] },
  station: { parts: (d) => [
    P(cyl(0.08, 3.4, N(d)), COL.ink2, 0, 1.7, 0), P(box(1.8, 0.1, 0.1), COL.ink2, 0.85, 3.35, 0), P(cyl(0.02, 1.2, 6), COL.ink, 1.6, 2.75, 0),
    P(box(0.18, 0.4, 0.18, B(d)), COL.brk, 1.6, 2.05, 0), P(box(0.9, 0.9, 0.6, B(d)), COL.body2, 0, 0.45, 0.6),
  ], lo: () => [P(box(0.3, 3.4, 0.3), COL.ink2, 0, 1.7, 0), P(box(0.9, 0.9, 0.6), COL.body2, 0, 0.45, 0.6)] },
  flowRack: { parts: (d) => {
    const parts = [P(box(0.08, 2.2, 1.0), COL.ink2, -1.2, 1.1, 0), P(box(0.08, 2.2, 1.0), COL.ink2, 1.2, 1.1, 0)];
    const n = d === 'hi' ? 4 : 2, w = d === 'hi' ? 0.5 : 1.1;
    for (const y of [0.5, 1.15, 1.8]) {
      parts.push(P(box(2.4, 0.05, 1.0), COL.ink3, 0, y, 0, 0.12));
      for (let i = 0; i < n; i++) parts.push(P(box(w, 0.3, 0.6, B(d)), i % 2 ? COL.lockWash : COL.brkWash, -0.85 + i * (1.7 / (n - 1)), y + 0.2, 0));
    }
    return parts;
  }, lo: () => [P(box(2.4, 2.2, 1.0), COL.body2, 0, 1.1, 0)] },
  rack: { parts: (d) => {
    const parts = [P(box(0.12, 5, 2.8), COL.ink2, -0.6, 2.5, 0), P(box(0.12, 5, 2.8), COL.ink2, 0.6, 2.5, 0)];
    for (const y of [0.15, 1.75, 3.35]) parts.push(P(box(1.3, 0.1, 2.8), COL.brk, 0, y, 0), P(box(1.0, 1.0, 1.1, B(d)), COL.lockWash, 0, y + 0.6, -0.65), P(box(1.0, 0.8, 1.1, B(d)), COL.body2, 0, y + 0.5, 0.65));
    return parts;
  }, lo: () => [P(box(1.3, 5, 2.8), COL.body2, 0, 2.5, 0)] },
  pillar: { parts: (d) => [P(box(0.6, 10, 0.6, B(d)), COL.body2, 0, 5, 0), P(box(1.0, 0.3, 1.0), COL.ink3, 0, 0.15, 0), P(box(0.62, 1.2, 0.62), COL.brk, 0, 0.6, 0)] },
  crane: { one: true, parts: (d, it) => [
    P(box(1.0, 1.1, it.span, B(d)), COL.ink3, 0, 9.4, 0), P(box(2.2, 0.8, 1.6, B(d)), COL.ink2, 0, 8.6, it.hook),
    P(cyl(0.03, 3.0, 6), COL.ink, 0, 6.8, it.hook), P(box(0.5, 0.4, 0.3), COL.brk, 0, 5.2, it.hook),
    P(box(2.4, 0.8, 1.0), COL.ink2, 0, 9.4, it.span / 2 - 0.5), P(box(2.4, 0.8, 1.0), COL.ink2, 0, 9.4, -it.span / 2 + 0.5),
  ] },
  forklift: { dyn: true, parts: (d) => {
    if (d === 'lo') return [P(box(2.6, 2.1, 1.15), COL.lock, 0.2, 1.05, 0)];
    const parts = [P(box(2.0, 0.6, 1.1, B(d)), COL.lock, 0, 0.55, 0), P(box(0.55, 0.85, 1.1, B(d)), COL.ink2, -0.85, 0.85, 0), P(box(0.6, 0.5, 0.6), COL.ink, -0.2, 1.05, 0), P(box(1.3, 0.06, 1.1), COL.ink, -0.1, 2.15, 0)];
    for (const x of [-0.7, 0.5]) for (const z of [-0.5, 0.5]) parts.push(P(cyl(0.035, 1.3, N(d)), COL.ink, x, 1.5, z));
    for (const z of [-0.35, 0.35]) parts.push(P(box(0.08, 2.4, 0.08), COL.steel, 1.05, 1.25, z), P(box(1.0, 0.05, 0.12), COL.steel, 1.6, 0.18, z));
    for (const x of [-0.65, 0.65]) for (const z of [-0.52, 0.52]) parts.push(P(cyl(0.27, 0.22, N(d)), COL.ink, x, 0.27, z, Math.PI / 2));
    parts.push(P(box(1.0, 0.7, 1.0, B(d)), COL.brkWash, 1.6, 0.6, 0));
    return parts;
  } },
  agv: { dyn: true, parts: (d) => d === 'lo' ? [P(box(1.6, 0.9, 1.0), COL.lock, 0, 0.45, 0)] : [
    P(box(1.6, 0.3, 1.0, B(d)), COL.lock, 0, 0.2, 0), P(box(1.5, 0.06, 0.9), COL.ink3, 0, 0.38, 0),
    P(box(0.6, 0.35, 0.8, B(d)), COL.lockWash, -0.4, 0.6, 0), P(box(0.6, 0.35, 0.8, B(d)), COL.brkWash, 0.35, 0.6, 0),
    P(cyl(0.04, 0.4, 8), COL.ink2, 0.75, 0.55, 0.42), P(cyl(0.04, 0.4, 8), COL.ink2, 0.75, 0.55, -0.42),
  ] },
  worker: { dyn: true, parts: (d) => {
    if (d === 'lo') return [P(box(0.5, 1.75, 0.4), COL.lock, 0, 0.88, 0)];
    const hi = d === 'hi';
    return [
      P(new THREE.CapsuleGeometry(0.24, 0.8, hi ? 8 : 2, hi ? 24 : 7), COL.lock, 0, 0.7, 0),
      P(box(0.5, 0.5, 0.36), COL.brk, 0, 0.95, 0),
      P(sph(0.17, hi ? 40 : 8), COL.ink2, 0, 1.52, 0),
      P(new THREE.SphereGeometry(0.2, hi ? 40 : 8, hi ? 10 : 3, 0, Math.PI * 2, 0, Math.PI / 2), COL.white, 0, 1.58, 0),
    ];
  } },
};
const LOD_DYN = { worker: 45, car: 70, carBare: 70, robotArm: 60, forklift: 70, agv: 55 };

// ---------- the plant model (plain data) ----------
const LINE_GAP = 14, X0 = -66, X1 = 66;
const LINE_TYPES = ['body', 'paint', 'final', 'final'];
const LINE_NAME = { body: 'Body shop', paint: 'Paint shop', final: 'Final assembly' };
const TASKS = ['Doors on', 'Wiring loom', 'Dashboard', 'Seats', 'Glass', 'Wheels', 'Battery pack', 'Fluids', 'Inspection'];
const ROLES = ['Assembler', 'Assembler', 'Assembler', 'Team leader', 'Quality check', 'Maintenance'];
const LOADS = ['Pallet of doors', 'Seat sets', 'Wheel sets', 'Glass rack', 'Empty'];
const PAINT_STAGES = ['Pre-treatment', 'Pre-treatment', 'E-coat', 'E-coat', 'Sealer', 'Primer', 'Base coat', 'Base coat', 'Clear coat', 'Curing oven'];

function buildModel(lines) {
  const r = rng(2027 + lines);
  const zs = [];
  for (let l = 0; l < lines; l++) zs.push(-((lines - 1) * LINE_GAP) / 2 + l * LINE_GAP);
  const hallZ = lines * LINE_GAP + 10, hallX = 172;
  const items = Object.fromEntries(Object.keys(KINDS).map((k) => [k, []]));
  const m = { lines, zs, hallX, hallZ, items, owners: [], counts: { cells: 0, robots: 0, cars: 0, workers: 0, forklifts: 0, agvs: 0, booths: 0, stations: 0 } };
  const add = (kind, it) => { it.kind = kind; it.id = items[kind].length; items[kind].push(it); return it; };
  const owner = (o) => { o.oid = m.owners.length; m.owners.push(o); return o; };
  const statusPick = () => { const u = r(); return u < 0.8 ? 'run' : u < 0.93 ? 'idle' : 'fault'; };
  let carNo = 1000;

  zs.forEach((z, l) => {
    const type = LINE_TYPES[l % LINE_TYPES.length], L = l + 1;
    const where = `${LINE_NAME[type]} · Line ${L}`;
    const conv = owner({ title: `Line ${L} conveyor`, where, status: 'run', r: 2.2, rows: () => [['Type', type === 'final' ? 'Slat conveyor' : 'Skid conveyor'], ['Speed', type === 'final' ? '0.1 m/s (shown faster)' : '0.25 m/s (shown faster)']] });
    for (let x = X0 + 2; x < X1; x += 4) add(type === 'final' ? 'slat' : 'skid', { x, z, ry: 0, info: conv });

    if (type === 'body') {
      for (let c = 0; c < 11; c++) {
        const cx = X0 + 6 + c * 11.6;
        const cell = owner({ title: `Welding cell ${L}-${pad(c + 1, 2)}`, where, status: statusPick(), r: 5, center: { x: cx, z }, welds: Math.floor(r() * 4000),
          rows: (t, o) => [['Robots', '4'], ['Spot welds this shift', fmt(o.welds + (o.status === 'run' ? t * 9 : 0))], ['Cycle time', `${48 + (c % 5) * 3} s`]] });
        m.counts.cells++;
        for (const side of [-1, 1]) {
          add('fence', { x: cx, z: z + side * 4.4, ry: 0, info: cell });
          for (const dx of [-2.4, 2.4]) {
            const rz = z + side * 2.7, ry0 = side > 0 ? Math.PI / 2 : -Math.PI / 2;
            const rob = owner({ title: `Welding robot R-${pad(++m.counts.robots, 3)}`, where: `${where} · Cell ${c + 1}`, get status() { return cell.status; }, r: 1.4, temp: 40 + r() * 15,
              rows: (t, o) => [['Joint 1 angle', `${Math.round(((o.arm.ry - o.arm.ry0) * 180) / Math.PI)}°`], ['Motor temperature', `${(o.temp + (cell.status === 'run' ? 3 * Math.sin(t / 5 + o.oid) : -10)).toFixed(1)} °C`], ['Welds this shift', fmt(cell.welds / 4 + (cell.status === 'run' ? t * 2.2 : 0))]] });
            add('robotBase', { x: cx + dx, z: rz, ry: 0, info: rob });
            rob.arm = add('robotArm', { x: cx + dx, z: rz, ry: ry0, ry0, amp: 0.55, f: 0.6 + r() * 0.5, ph: r() * 6, info: rob });
          }
        }
        cell.lamp = add('lamp', { x: cx - 5.2, z: z + 4.4, ry: 0, info: cell });
      }
    }
    if (type === 'paint') {
      for (let s = 0; s < 11; s++) {
        const bx = X0 + 6 + s * 12;
        const booth = owner({ title: `Paint booth ${L}-${pad(s + 1, 2)}`, where, status: statusPick(), r: 6.5, center: { x: bx, z },
          rows: () => [['Stage', PAINT_STAGES[s % PAINT_STAGES.length]], ['Air temperature', `${s % 10 === 9 ? 160 : 22 + (s % 3)} °C`], ['Humidity', `${55 + (s % 4) * 3}%`]] });
        m.counts.booths++;
        add('booth', { x: bx, z, ry: 0, info: booth });
        booth.lamp = add('lamp', { x: bx - 5.6, z: z + 3.6, ry: 0, info: booth });
      }
    }
    if (type === 'final') {
      for (let s = 0; s < 14; s++) {
        const sx = X0 + 5 + s * 9.2;
        const st = owner({ title: `Station ${L}-${pad(s + 1, 2)}`, where, status: statusPick(), r: 2.4, center: { x: sx, z }, done: Math.floor(r() * 300), task: TASKS[s % TASKS.length],
          rows: (t, o) => [['Task', o.task], ['Takt time', '58 s'], ['Cars done this shift', fmt(o.done + (o.status === 'run' ? t / 6 : 0))]] });
        m.counts.stations++;
        for (const side of [-1, 1]) {
          add('station', { x: sx, z: z + side * 2.4, ry: side > 0 ? Math.PI : 0, info: st });
          const stock = 40 + Math.floor(r() * 60);
          add('flowRack', { x: sx + 2.6, z: z + side * 4.2, ry: 0, info: owner({ title: `Parts rack ${L}-${pad(s + 1, 2)}${side > 0 ? 'B' : 'A'}`, where, status: 'run', r: 1.6, rows: () => [['Parts for', st.task], ['Stock', `${stock}%`]] }) });
          if (r() < 0.85) {
            const w = owner({ title: `Worker W-${pad(++m.counts.workers, 4)}`, where, role: ROLES[Math.floor(r() * ROLES.length)], word: 'On task', r: 0.7,
              rows: (t, o) => [['Role', o.role], ['Station', st.title], ['Task', st.task], ['Shift', 'A, 06:00 to 14:00']] });
            add('worker', { x: sx + 0.8 + r(), z: z + side * 1.95, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, sway: r() * 6, info: w });
          }
        }
        st.lamp = add('lamp', { x: sx - 0.6, z: z - 3.0, ry: 0, info: st });
      }
      for (let k = 0; k < 3; k++) {
        const a = owner({ title: `Robot cart T-${pad(++m.counts.agvs, 2)}`, where, word: 'Delivering', r: 1.2, batt: 55 + Math.floor(r() * 40),
          rows: (t, o) => [['Carrying', ['Wheel sets', 'Seat sets', 'Door kits'][k]], ['Battery', `${o.batt}%`]] });
        add('agv', { x: 0, z: z - 5.2, ry: 0, x0: X0 + 4, x1: X1 - 4, speed: 1.4, ph: k * 0.66, info: a });
      }
    }
    // car bodies moving down every line
    const nCars = type === 'final' ? 22 : 20;
    for (let i = 0; i < nCars; i++) {
      const paint = PAINTS[Math.floor(r() * PAINTS.length)];
      const car = owner({ title: `Car body B-${++carNo}`, where, word: 'Moving', r: 2.7, paint,
        rows: (t, o) => [['Stage', type === 'body' ? 'Welding' : type === 'paint' ? 'Painting' : 'Fitting parts'], ['Colour', type === 'body' ? 'Bare steel' : o.paint.name], ['Through this line', `${Math.round(((o.item.x - X0) / (X1 - X0)) * 100)}%`]] });
      m.counts.cars++;
      car.item = add(type === 'final' ? 'car' : 'carBare', { x: 0, z, y: type === 'final' ? 0.5 : 0.3, ry: 0, u0: i / nCars, speed: type === 'final' ? 0.7 : 1.0, tint: type === 'body' ? COL.steel : paint.hex, info: car });
    }
    // forklifts in the aisle after the line
    if (l < lines - 1) for (let k = 0; k < 2; k++) {
      const f = owner({ title: `Forklift F-${pad(++m.counts.forklifts, 2)}`, where: `Aisle after line ${L}`, word: 'Driving', r: 1.8, load: LOADS[Math.floor(r() * LOADS.length)], batt: 30 + Math.floor(r() * 70),
        rows: (t, o) => [['Load', o.load], ['Battery', `${o.batt}%`], ['Speed limit', '2.5 m/s']] });
      add('forklift', { x: 0, z: z + LINE_GAP / 2 + (k ? 0.9 : -0.9), ry: 0, x0: X0 + 4 + r() * 20, x1: X1 - 4 - r() * 20, speed: 2.5, ph: r() * 2, info: f });
    }
  });
  // the building: pillars along the walls, overhead cranes across the hall, storage racks at both ends
  const hz = hallZ / 2;
  for (let x = -84; x <= 84; x += 12) for (const zz of [-hz, hz]) add('pillar', { x, z: zz, ry: 0 });
  for (let x = -60, k = 1; x <= 60; x += 40, k++) {
    const cr = owner({ title: `Overhead crane C-${pad(k, 2)}`, where: 'Spans the hall', status: 'idle', r: 3, center: { x, z: 0 }, rows: () => [['Capacity', '10 t'], ['Hook', 'Parked']] });
    add('crane', { x, z: 0, ry: 0, span: hallZ, hook: -hz / 2 + r() * hz, info: cr });
  }
  for (const side of [-1, 1]) for (let zz = -hz + 3, k = 1; zz < hz - 2; zz += 3.2, k++) {
    const fill = 50 + Math.floor(r() * 50);
    add('rack', { x: side * 80, z: zz, ry: 0, info: owner({ title: `Storage rack ${side < 0 ? 'W' : 'E'}-${pad(k, 2)}`, where: 'Parts store', status: 'run', r: 1.8, rows: () => [['Fill', `${fill}%`]] }) });
  }
  return m;
}

function simulate(m, t) {
  const I = m.items;
  for (const it of I.robotArm) it.ry = it.ry0 + it.amp * Math.sin(t * it.f + it.ph);
  for (const k of ['car', 'carBare']) for (const it of I[k]) { const u = (it.u0 + (t * it.speed) / (X1 - X0)) % 1; it.x = X0 + 2 + u * (X1 - X0 - 4); }
  for (const k of ['forklift', 'agv']) for (const it of I[k]) {
    const len = it.x1 - it.x0; let s = (it.ph + (t * it.speed) / len) % 2; const fwd = s < 1; if (!fwd) s = 2 - s;
    it.x = it.x0 + s * len; it.ry = fwd ? 0 : Math.PI;
  }
  for (const it of I.worker) { if (it.ry0 === undefined) it.ry0 = it.ry; it.ry = it.ry0 + 0.4 * Math.sin(t * 0.8 + it.sway); }
}

// ---------- geometry helpers ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
function placed(part) {
  let g = part.g.clone();
  _e.set(part.rx, part.ry, part.rz); _q.setFromEuler(_e); _v.set(part.x, part.y, part.z);
  g.applyMatrix4(_m.compose(_v, _q, _s));
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (g.index) { const ng = g.toNonIndexed(); g.dispose(); g = ng; }
  _c.setHex(part.color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.clearGroups();
  return g;
}
function bake(parts) {
  const gs = parts.map(placed);
  const out = mergeGeometries(gs, false);
  gs.forEach((g) => g.dispose());
  parts.forEach((p) => p.g.dispose());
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
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 2200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.42; controls.minDistance = 6; controls.maxDistance = 320;
controls.screenSpacePanning = false;

const S = {
  mode: 'opt', res: 0.75, simAcc: 0, lines: 8, feed: !reduced, model: null, scenes: {}, simT: 0, statusClock: 0,
  sel: null, dirty: true, idleFor: 0, raf: 0, last: 0, onScreen: true, bench: null, inTick: false,
  stat: { frames: 0, cpu: 0, t0: performance.now(), calls: 0, tris: 0 },
};

function frameCamera() {
  const m = S.model, span = Math.max(m.hallX * 0.62, m.hallZ * 1.05);
  controls.maxDistance = Math.max(320, span * 1.1);
  camera.position.set(span * 0.42, span * 0.52, span * 0.78);
  controls.target.set(0, 0, 0);
  controls.update();
}

function commonScene() {
  const sc = new THREE.Scene();
  const span = S.model ? Math.max(S.model.hallX, S.model.hallZ) : 0;
  sc.fog = new THREE.Fog(COL.bg, Math.max(240, span * 0.8), Math.max(560, span * 1.8));
  sc.add(new THREE.HemisphereLight(0xffffff, 0xc4c9d6, 2.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-40, 90, 50);
  sc.add(sun, sun.target);
  sc.userData.sun = sun;
  return sc;
}
function floorParts(m) {
  const hz = m.hallZ / 2;
  const parts = [P(box(m.hallX, 0.02, m.hallZ), COL.floor, 0, -0.01, 0)];
  for (const z of m.zs) for (const dz of [-LINE_GAP / 2 + 1.1, LINE_GAP / 2 - 1.1]) parts.push(P(box(X1 - X0 + 8, 0.02, 0.14), COL.brk, 0, 0.005, z + dz)); // safety walkway edges
  for (const x of [-74, 74]) parts.push(P(box(0.14, 0.02, m.hallZ - 4), COL.ink3, x, 0.005, 0));
  parts.push(P(box(m.hallX, 3.2, 0.3), COL.body, 0, 1.6, -hz - 0.2), P(box(0.3, 3.2, m.hallZ), COL.body, -m.hallX / 2, 1.6, 0), P(box(0.3, 3.2, m.hallZ), COL.body, m.hallX / 2, 1.6, 0));
  for (const zz of [-hz + 0.5, hz - 0.5]) parts.push(P(box(m.hallX - 4, 0.6, 0.4), COL.ink3, 0, 9.0, zz)); // crane rails
  return parts;
}
function tintOf(it) { return it.kind === 'lamp' ? STATUS[it.info.status].col : (it.tint ?? 0xffffff); }

// ---------- NAIVE: one mesh and one material per part ----------
function buildNaive(m) {
  const sc = commonScene(), sun = sc.userData.sun;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sh = sun.shadow.camera; sh.left = -m.hallX / 1.6; sh.right = m.hallX / 1.6; sh.top = m.hallZ; sh.bottom = -m.hallZ; sh.near = 1; sh.far = 300;
  let objects = 0;
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1 });
  for (const p of floorParts(m)) { const f = new THREE.Mesh(p.g, mat(p.color)); f.position.set(p.x, p.y, p.z); f.receiveShadow = true; sc.add(f); objects++; }
  const dyn = [], cache = {}, tc = new THREE.Color();
  for (const [kind, list] of Object.entries(m.items)) {
    const K = KINDS[kind];
    for (const it of list) {
      const g = new THREE.Group(); g.position.set(it.x, it.y || 0, it.z); g.rotation.y = it.ry; sc.add(g);
      const parts = K.one ? K.parts('hi', it) : (cache[kind] ||= K.parts('hi'));
      for (const p of parts) {
        const col = p.paint ? tc.setHex(p.color).multiply(_c.setHex(tintOf(it))).getHex() : p.color;
        const mesh = new THREE.Mesh(p.g, mat(col));
        if (kind === 'lamp' && p.paint) { mesh.material.emissive.setHex(col); mesh.material.emissiveIntensity = 0.5; it._naive = mesh; }
        mesh.position.set(p.x, p.y, p.z); mesh.rotation.set(p.rx, p.ry, p.rz);
        mesh.castShadow = mesh.receiveShadow = true; mesh.userData.ref = it;
        g.add(mesh); objects++;
      }
      if (K.dyn) dyn.push([g, it]);
    }
  }
  sc.userData = { ...sc.userData, kind: 'naive', dyn, objects };
  return sc;
}
function updateNaive(sc) { for (const [g, it] of sc.userData.dyn) { g.position.x = it.x; g.position.z = it.z; g.rotation.y = it.ry; } }

// ---------- OPTIMIZED ----------
function buildOpt(m, cloud = false) {
  const sc = commonScene();
  if (cloud) sc.fog = new THREE.Fog(COL.bg, 90, CLOUD_MIN + 5); // the fog hides the cut-off, and updateOpt moves it as you zoom
  const matV = new THREE.MeshLambertMaterial({ vertexColors: true });
  const floor = new THREE.Mesh(bake(floorParts(m)), matV); floor.matrixAutoUpdate = false; sc.add(floor);
  const geoCache = {};
  const geoFor = (kind, d) => {
    const K = KINDS[kind], key = kind + d;
    if (!geoCache[key]) geoCache[key] = bake(d === 'lo' && K.lo ? K.lo() : K.parts(d));
    return geoCache[key];
  };
  const placeAt = (it) => _m.compose(_v.set(it.x, it.y || 0, it.z), _q.setFromEuler(_e.set(0, it.ry || 0, 0)), _s);
  const pickables = [];
  const blockOf = {}; // one coloured box per kind, the size of its simple shape
  const proxyGeo = (byKind) => {
    const gs = [];
    for (const [kind, items] of Object.entries(byKind)) {
      const K = KINDS[kind];
      if (K.one || kind === 'fence' || kind === 'lamp') continue;
      if (!blockOf[kind]) {
        const src = geoFor(kind, K.lo ? 'lo' : 'mid'); src.computeBoundingBox();
        const bb = src.boundingBox, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
        const b = new THREE.BoxGeometry(Math.max(0.1, sz.x), Math.max(0.1, sz.y), Math.max(0.1, sz.z)).toNonIndexed(); b.deleteAttribute('uv'); b.translate(c.x, c.y, c.z);
        const col = src.attributes.color, avg = [0, 0, 0];
        for (let i = 0; i < col.count; i++) { avg[0] += col.getX(i); avg[1] += col.getY(i); avg[2] += col.getZ(i); }
        const n = b.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = avg[0] / col.count; arr[i * 3 + 1] = avg[1] / col.count; arr[i * 3 + 2] = avg[2] / col.count; }
        b.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        blockOf[kind] = b;
      }
      for (const it of items) { placeAt(it); gs.push(blockOf[kind].clone().applyMatrix4(_m)); }
    }
    if (!gs.length) return null;
    const out = mergeGeometries(gs, false); gs.forEach((g) => g.dispose()); out.computeBoundingSphere(); return out;
  };

  // fixed things: we cut the floor into zones, and each zone swaps between a near and a far version
  const zRows = Math.max(1, Math.ceil(m.lines / 2));
  const zoneOf = (x, z) => `${Math.min(3, Math.max(0, Math.floor((x + 86) / 43)))}:${Math.max(0, Math.min(zRows - 1, Math.floor((z - m.zs[0] + LINE_GAP / 2) / (2 * LINE_GAP))))}`;
  const zones = new Map();
  for (const [kind, list] of Object.entries(m.items)) {
    if (KINDS[kind].dyn) continue;
    for (const it of list) {
      const k = KINDS[kind].one ? 'global' : zoneOf(it.x, it.z);
      if (!zones.has(k)) zones.set(k, { byKind: {}, box: new THREE.Box3() });
      const zz = zones.get(k); (zz.byKind[kind] ||= []).push(it); zz.box.expandByPoint(_v.set(it.x, 0, it.z));
    }
  }
  const mkInst = (g, items, kind) => {
    const im = new THREE.InstancedMesh(g, matV, items.length);
    items.forEach((it, i) => { placeAt(it); im.setMatrixAt(i, _m); if (KINDS[kind].tint) im.setColorAt(i, _c.setHex(tintOf(it))); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.matrixAutoUpdate = false;
    im.userData = { items };
    pickables.push(im);
    return im;
  };
  const zoneList = [];
  for (const z of zones.values()) {
    const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group();
    root.add(near, far); sc.add(root);
    for (const [kind, items] of Object.entries(z.byKind)) {
      const K = KINDS[kind];
      if (K.one) { // one-off shapes (cranes): merged once each
        for (const it of items) { const mesh = new THREE.Mesh(bake(K.parts('mid', it)), matV); placeAt(it); mesh.matrix.copy(_m); mesh.matrixAutoUpdate = false; mesh.userData = { items: [it] }; root.add(mesh); pickables.push(mesh); }
      } else if (K.lo) { near.add(mkInst(geoFor(kind, 'mid'), items, kind)); far.add(mkInst(geoFor(kind, 'lo'), items, kind)); }
      else { const im = mkInst(geoFor(kind, 'mid'), items, kind); root.add(im); if (kind === 'lamp') items.forEach((it, i) => { it._opt = { im, i }; }); }
    }
    z.box.expandByScalar(6);
    let top = root, proxy = null;
    if (cloud) { // HLOD: far away, the whole zone is one merged mesh with one plain block per machine
      const g = proxyGeo(z.byKind);
      if (g) { proxy = new THREE.Mesh(g, matV); proxy.matrixAutoUpdate = false; top = new THREE.Group(); sc.remove(root); top.add(root, proxy); sc.add(top); }
    }
    zoneList.push({ root: top, detail: root, proxy, near, far, sphere: z.box.getBoundingSphere(new THREE.Sphere()) });
  }
  // moving things: one instanced mesh per detail level for the whole plant, culled one by one on the CPU
  const dyn = [];
  for (const [kind, list] of Object.entries(m.items)) {
    if (!KINDS[kind].dyn || !list.length) continue;
    const mk = (d) => {
      const im = new THREE.InstancedMesh(geoFor(kind, d), matV, list.length);
      im.frustumCulled = false; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (KINDS[kind].tint) { im.setColorAt(0, _c.setHex(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      im.userData = { slots: new Array(list.length) }; sc.add(im); pickables.push(im); return im;
    };
    dyn.push({ kind, list, near: mk('mid'), far: mk('lo'), lod: LOD_DYN[kind] || 50 });
  }
  let objects = 0; sc.traverse((o) => { if (o.isMesh) objects++; });
  sc.userData = { ...sc.userData, kind: 'opt', cloud, zoneList, dyn, pickables, objects };
  return sc;
}

const frustum = new THREE.Frustum(), projView = new THREE.Matrix4(), _sph = new THREE.Sphere();
const LOD_ZONE = 75;
const CLOUD_TARGET = 14;
// Cloud mode: full detail within 40 m, simple shapes after that, one block per zone past 95 m,
// and nothing past the view distance. The view distance grows as you zoom out.
const CLOUD_NEAR = 40, CLOUD_HLOD = 95, CLOUD_AHEAD = 110, CLOUD_MIN = 150, CLOUD_PEOPLE = 70, CLOUD_MOVERS = 130;
function updateOpt(sc) {
  const u = sc.userData, cam = camera.position;
  camera.updateMatrixWorld(); projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projView);
  const cl = u.cloud;
  const look = cl ? cam.distanceTo(controls.target) : 0;
  const CLOUD_CUT = cl ? Math.max(CLOUD_MIN, look + Math.max(CLOUD_AHEAD, look * 0.5)) : Infinity;
  if (cl) { sc.fog.near = Math.max(90, look * 0.85); sc.fog.far = CLOUD_CUT + 5; } // the haze starts just past what you're looking at
  for (const z of u.zoneList) {
    const dist = cam.distanceTo(z.sphere.center) - z.sphere.radius;
    if (cl) {
      z.root.visible = dist < CLOUD_CUT && frustum.intersectsSphere(z.sphere); // past the fog, or off screen: not drawn at all
      const block = z.proxy && dist > CLOUD_HLOD; // far: the zone's single merged block mesh
      z.detail.visible = !block; if (z.proxy) z.proxy.visible = block;
      const near = dist < CLOUD_NEAR; z.near.visible = near; z.far.visible = !near;
    } else { const near = dist < LOD_ZONE; z.near.visible = near; z.far.visible = !near; }
  }
  for (const d of u.dyn) {
    let a = 0, b = 0;
    const tint = KINDS[d.kind].tint;
    const lod = cl ? d.lod * 0.6 : d.lod, cut = cl ? (d.kind === 'worker' ? CLOUD_PEOPLE : Math.min(CLOUD_CUT, CLOUD_MOVERS)) : Infinity;
    for (const it of d.list) {
      _sph.center.set(it.x, 1, it.z); _sph.radius = 3;
      if (!frustum.intersectsSphere(_sph)) continue;
      const dist = cam.distanceTo(_sph.center);
      if (dist > cut) continue;
      _m.makeRotationY(it.ry); _m.setPosition(it.x, it.y || 0, it.z);
      const near = dist < lod, im = near ? d.near : d.far;
      const i = near ? a++ : b++;
      im.setMatrixAt(i, _m); im.userData.slots[i] = it;
      if (tint) im.setColorAt(i, _c.setHex(tintOf(it)));
    }
    d.near.count = a; d.far.count = b;
    for (const im of [d.near, d.far]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
}

function recolorLamp(o) {
  const it = o.lamp; if (!it) return;
  const col = STATUS[o.status].col;
  if (it._naive && S.scenes.naive) { it._naive.material.color.setHex(col); it._naive.material.emissive.setHex(col); }
  if (it._opt && S.scenes.opt) { it._opt.im.setColorAt(it._opt.i, _c.setHex(col)); it._opt.im.instanceColor.needsUpdate = true; }
}

// ---------- selection marker + card ----------
const marker = new THREE.Mesh(new THREE.RingGeometry(1, 1.18, 48), new THREE.MeshBasicMaterial({ color: COL.brk, side: THREE.DoubleSide }));
marker.rotation.x = -Math.PI / 2; marker.visible = false; marker.renderOrder = 2;
function selItem() { const o = S.sel; if (!o) return null; return o.item || o.arm || o.center || o._item || null; }
function placeMarker() {
  const o = S.sel, it = selItem();
  if (!o || !it) { marker.visible = false; return; }
  marker.scale.setScalar(o.r || 1.5); marker.position.set(it.x, 0.06, it.z); marker.visible = true;
}
function showCard() {
  const card = $('card'), o = S.sel;
  if (!o) { card.hidden = true; return; }
  const st = o.word ? { word: o.word, cls: 'st-run' } : STATUS[o.status];
  $('card-kind').textContent = o.where; $('card-name').textContent = o.title;
  $('card-status').className = `f-card-status ${st.cls}`; $('card-status').innerHTML = `<i></i>${st.word}`;
  const it = selItem();
  const rows = [...o.rows(S.simT, o), ...(it ? [['Position', `${it.x.toFixed(1)}, ${it.z.toFixed(1)} m`]] : [])];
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
  const sc = S.scenes[S.mode]; if (!sc) return;
  const t0 = performance.now();
  let it = null;
  if (sc.userData.kind === 'naive') {
    const h = ray.intersectObjects(sc.children, true).find((x) => x.object.userData.ref);
    if (h) it = h.object.userData.ref;
  } else {
    const shown = (o) => { for (let p = o.parent; p && p !== sc; p = p.parent) if (!p.visible) return false; return true; };
    const list = sc.userData.pickables.filter((o) => (!o.isInstancedMesh || o.count > 0) && shown(o));
    list.forEach((o) => { if (o.userData.slots) o.computeBoundingSphere(); });
    const h = ray.intersectObjects(list, false)[0];
    if (h) { const ud = h.object.userData; it = ud.slots ? ud.slots[h.instanceId] : ud.items[h.instanceId ?? 0]; }
  }
  const ms = performance.now() - t0;
  $('cap-right').textContent = `Last tap found in ${ms.toFixed(1)} ms`;
  if (it && it.info) { S.sel = it.info; if (!selItem()) S.sel._item = it; } else S.sel = null;
  placeMarker(); showCard(); wake();
});

// ---------- loop: draw only while on screen; Optimized draws only when something changed ----------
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
  if (sc !== S.scenes[S.mode]) { S.raf = requestAnimationFrame(tick); return; } // mode changed mid-frame
  const moved = controls.update(); if (moved) S.dirty = true;
  // Cloud mode: while the camera is still, moving parts step only 10 times a second, so the server sends fewer pictures
  S.simAcc += dt;
  if (S.feed && (S.mode !== 'cloud' || S.dirty || S.simAcc >= 0.1)) {
    S.simAcc = 0;
    S.simT += dt; simulate(S.model, S.simT); S.dirty = true;
    S.statusClock += dt;
    if (S.statusClock > 2.5) { // the live feed: now and then a cell, booth or station changes status
      S.statusClock = 0;
      const ws = S.model.owners.filter((o) => o.lamp);
      const o = ws[Math.floor(Math.random() * ws.length)];
      if (o) { o.status = o.status === 'run' ? (Math.random() < 0.6 ? 'idle' : 'fault') : 'run'; recolorLamp(o); }
    }
  }
  const naive = S.mode === 'naive';
  if (naive || S.dirty) {
    const t0 = performance.now();
    if (naive) updateNaive(sc); else updateOpt(sc);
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
  // Optimized and Cloud only redraw when something changes. A still scene shows "still", not a slow frame rate.
  if (idle || S.stat.frames === 0) { $('hud-fps').textContent = 'still'; $('hud-ms').textContent = 'no redraw'; }
  else { $('hud-fps').textContent = fmt(fps); $('hud-ms').textContent = `${(S.stat.cpu / S.stat.frames).toFixed(1)} ms`; }
  S.shown = { fps: idle || !S.stat.frames ? 0 : fps, ms: S.stat.frames ? S.stat.cpu / S.stat.frames : 0 };
  // Cloud mode: draw fewer pixels when frames come too slowly, more when there's room (the picture is stretched to fit)
  if (S.mode === 'cloud' && !idle && S.stat.frames >= 2 && !S.bench) {
    const was = S.res;
    if (fps < CLOUD_TARGET) S.res = Math.max(0.55, S.res - 0.1); else if (fps > CLOUD_TARGET + 8) S.res = Math.min(1, S.res + 0.05);
    if (S.res !== was) { renderer.setPixelRatio(S.res); resize(); }
  }
  $('hud-calls').textContent = fmt(S.stat.calls); $('hud-tris').textContent = fmt(S.stat.tris);
  if (sc) $('hud-objs').textContent = fmt(sc.userData.objects);
  if (S.sel && S.feed) showCard();
  if (S.bench) S.bench.samples.push({ fps, ms: S.stat.frames ? S.stat.cpu / S.stat.frames : 0, calls: S.stat.calls, tris: S.stat.tris });
  S.stat.frames = 0; S.stat.cpu = 0; S.stat.t0 = now;
}

// ---------- building and switching ----------
function dispose(sc) {
  if (!sc) return;
  sc.remove(marker);
  const geos = new Set(), mats = new Set();
  sc.traverse((o) => { if (o.isMesh) { geos.add(o.geometry); mats.add(o.material); if (o.isInstancedMesh) o.dispose(); } });
  geos.forEach((g) => g.dispose()); mats.forEach((mt) => mt.dispose());
}
function ensureScene(mode) {
  if (S.scenes[mode]) return Promise.resolve();
  $('busy').hidden = false;
  return new Promise((res) => setTimeout(() => {
    simulate(S.model, S.simT);
    S.scenes[mode] = mode === 'naive' ? buildNaive(S.model) : buildOpt(S.model, mode === 'cloud');
    $('busy').hidden = true; res();
  }, 30));
}
function setPixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(S.mode === 'naive' ? dpr : S.mode === 'cloud' ? S.res : Math.min(dpr, 1.5));
  resize();
}
async function setMode(mode) {
  S.mode = mode;
  segSet('mode', mode);
  $('hud-mode').textContent = { naive: 'Naive', opt: 'Optimized', cloud: 'Cloud' }[mode];
  $('hud-mode').classList.toggle('naive', mode === 'naive');
  // free the other scenes' graphics memory. A naive scene is huge, and keeping it slows everything else.
  for (const other of Object.keys(S.scenes)) if (other !== mode) { dispose(S.scenes[other]); delete S.scenes[other]; renderer.renderLists.dispose(); }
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
  const I = S.model.items, c = S.model.counts;
  const movers = I.worker.length + I.forklift.length + I.agv.length + I.car.length + I.carBare.length + I.robotArm.length;
  $('feed-kb').textContent = `${((movers * 12 * 10) / 1024).toFixed(0)} KB/s`;
  $('feed-math').textContent = `${fmt(movers)} moving things (car bodies, robot arms, workers, forklifts, robot carts) × 12 bytes each × 10 updates a second. A status change is 1 byte, sent only when it happens. The ${fmt(c.cells)} welding cells, ${fmt(c.booths)} paint booths and ${fmt(c.stations)} stations cost nothing to send, because both sides already know the layout.`;
  const pc = $('plant-count');
  if (pc) pc.textContent = `This size has ${fmt(c.cars)} car bodies, ${fmt(c.robots)} welding robots, ${fmt(c.booths)} paint booths, ${fmt(c.stations)} assembly stations, ${fmt(c.workers)} workers, ${fmt(c.forklifts)} forklifts and ${fmt(c.agvs)} robot carts.`;
}

// ---------- benchmark: same camera path, each mode ----------
function benchStep(now) {
  const b = S.bench; if (b.done) return;
  const t = (now - b.t0) / 1000;
  const m = S.model, R = Math.max(m.hallX * 0.55, m.hallZ * 0.9);
  const a = 0.6 + t * 0.35;
  camera.position.set(Math.cos(a) * R, R * 0.45, Math.sin(a) * R * 0.8); controls.target.set(0, 0, 0); camera.lookAt(0, 0, 0);
  S.dirty = true;
  if (t > b.dur) { b.done = true; finishLeg(); }
}
async function finishLeg() {
  const b = S.bench;
  const s = b.samples.slice(1);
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
  res = [...res].sort((x, y) => (x.mode === 'naive' ? 0 : 1) - (y.mode === 'naive' ? 0 : 1));
  $('bench-body').innerHTML = res.map((r) => `<tr class="${r.mode}"><td>${name[r.mode]}</td><td class="n">${r.fps.toFixed(0)}</td><td class="n">${fmt(r.calls)}</td><td class="n">${fmt(r.tris)}</td><td class="n">${r.ms.toFixed(1)}</td></tr>`).join('');
  const n = res.find((r) => r.mode === 'naive'), o = res.find((r) => r.mode === 'opt');
  $('bench-sum').textContent = n && o ? `Optimized used ${Math.round(n.calls / Math.max(1, o.calls))}× fewer draw calls and ${Math.round(n.tris / Math.max(1, o.tris))}× fewer triangles, ${S.lines} lines. Frame rate tops out at your screen's refresh rate.` : '';
  $('bench-wrap').hidden = false;
  window.__bench = res;
}
$('bench').addEventListener('click', async () => {
  $('bench').disabled = true; controls.enabled = false; S.sel = null; showCard();
  // Optimized first: a huge naive scene can leave a slow graphics chip busy for a while after it's gone
  const b = { dur: 5, results: [], queue: ['naive'], modeWas: S.mode, feedWas: S.feed, samples: [] };
  S.feed = true; segSet('feed', 'on');
  await setMode('opt');
  S.bench = { ...b, done: false, t0: performance.now() }; wake();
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

// ---------- cloud mode: this page runs on a server (cloud/server.js), which streams the frames to viewers ----------
if (/[?&]cloud\b/.test(location.search)) {
  document.body.classList.add('cloud');
  $('hud-mode').dataset.cloud = '1';
  window.__cloud = {
    ready: () => !!S.scenes[S.mode],
    set(k, v) {
      if (S.bench) return;
      // Naive above 16 lines (37,000+ draw calls, 8 million triangles) freezes the shared server, so it's off there
      if (k === 'mode' && ['naive', 'opt', 'cloud'].includes(v)) { if (!(v === 'naive' && S.lines > 16)) setMode(v); }
      else if (k === 'size' && ['4', '8', '16', '32', '64'].includes(v)) { if (+v > 16 && S.mode === 'naive') S.mode = 'cloud'; setSize(+v); }
      else if (k === 'feed') { S.feed = v === 'on'; segSet('feed', S.feed ? 'on' : 'off'); wake(); }
    },
    bench() { if (!S.bench && S.lines <= 16) $('bench').click(); },
    active(on) { S.onScreen = on; if (on) wake(); },
    stats() {
      const sh = S.shown || { fps: 0, ms: 0 };
      return { mode: S.mode, res: S.mode === 'cloud' ? S.res : 1, lines: S.lines, feed: S.feed, fps: Math.round(sh.fps), ms: +sh.ms.toFixed(1), calls: S.stat.calls, tris: S.stat.tris, objects: S.scenes[S.mode] ? S.scenes[S.mode].userData.objects : 0, busy: !$('busy').hidden, selected: S.sel ? S.sel.title : null, benching: !!S.bench, bench: window.__bench || null, benchSum: $('bench-sum').textContent };
    },
  };
}
