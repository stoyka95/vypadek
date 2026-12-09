import { MAP, NODES } from '../engine/map';
import { kindOfZone, KINDS } from '../engine/content';
import type { MapNode } from '../engine/types';
import { box, C, cbox, Ctx, cylinder, ellipse, iso, onFloor, onWall, poly, Pt, rgba, seeded, U, WORLD } from './iso';

/** Statická vrstva stanice: předkreslí se jednou a pak se jen kopíruje. */
const SLABS: { r: [number, number, number, number]; kind: 'room' | 'hall' }[] = [
  { r: [1.6, 1.7, 5.9, 3.5], kind: 'hall' }, { r: [16.3, 1.7, 20.4, 3.5], kind: 'hall' }, { r: [18.6, 3.5, 20.4, 4], kind: 'hall' },
  { r: [0.7, 14, 4.3, 17.6], kind: 'hall' }, { r: [18.6, 15.4, 20.4, 17.5], kind: 'hall' }, { r: [10.1, 15.7, 18.6, 17.5], kind: 'hall' },
  { r: [10.1, 13, 11.9, 15.7], kind: 'hall' },
  { r: [-0.9, 3.5, 5.7, 14], kind: 'room' }, { r: [5.9, -0.8, 16.3, 6], kind: 'room' }, { r: [16.1, 4, 22.9, 15.4], kind: 'room' },
];
export const CORE = { x: 11, y: 10, r: 3.5 };

const STEEL = { top: '#22343f', left: '#131f27', right: '#0b141a', edge: 'rgba(120,190,220,.28)' };
const DARK = { top: '#172730', left: '#0d171d', right: '#080e12', edge: 'rgba(99,210,255,.2)' };
export const TYPE_COLOR: Record<MapNode['type'], string> = {
  start: C.ice, corridor: '#86a9ba', junction: C.ice, power: C.phosphor, terminal: C.azure,
  fragment: '#a8ecff', interference: C.danger, dock: '#4fe0d0', core: C.azure,
};

/** Světla a blikající diody, které si dynamická vrstva oživí. */
export interface Lamp { x: number; y: number; z: number; color: string; r: number; kind: 'steady' | 'flicker' | 'led' | 'tank' | 'window'; ph: number }
export const LAMPS: Lamp[] = [];

export function renderStation(scale: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(WORLD.w * scale); cv.height = Math.ceil(WORLD.h * scale);
  const c = cv.getContext('2d')!;
  c.scale(scale, scale);
  c.translate(-WORLD.x, -WORLD.y);
  c.lineJoin = 'round';
  LAMPS.length = 0;
  const rnd = seeded(27);

  ground(c);
  coreCables(c);
  SLABS.forEach(s => slabSides(c, s.r));
  corePlatform(c);
  SLABS.forEach(s => slabTop(c, s.r, s.kind, rnd));
  // Každý sektor má vlastní barvu podle dat, která v něm leží.
  SLABS.filter(s => s.kind === 'room').forEach(({ r: [x0, y0, x1, y1] }, i) => poly(c, [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)], rgba(KINDS[i].color, 0.2), rgba(KINDS[i].color, 0.9), 3));
  floorLettering(c);
  corridors(c);

  // Vše s výškou se kreslí odzadu dopředu.
  const items: { k: number; d: () => void }[] = [];
  const add = (x: number, y: number, d: () => void) => items.push({ k: x + y, d });
  walls(c, add, rnd);
  props(c, add, rnd);
  reactor(c, add);
  MAP.nodes.forEach(n => add(n.x - 0.5, n.y - 0.5, () => pad(c, n)));
  items.sort((a, b) => a.k - b.k).forEach(i => i.d());
  return cv;
}

function ground(c: Ctx) {
  // Vrstevnice ledu kolem stanice, jako na technickém výkresu.
  const [cx, cy] = iso(10, 10.2);
  c.save();
  for (let k = 0; k < 26; k++) {
    const R = 250 + k * 34;
    c.beginPath();
    for (let a = 0; a <= 128; a++) {
      const t = (a / 128) * Math.PI * 2;
      const w = 1 + 0.07 * Math.sin(t * 3 + k * 0.21) + 0.05 * Math.sin(t * 5 - k * 0.33) + 0.025 * Math.sin(t * 11 + k);
      const x = cx + Math.cos(t) * R * 1.28 * w, y = cy + Math.sin(t) * R * 0.64 * w;
      if (a) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.strokeStyle = rgba(C.azure, k % 5 === 0 ? 0.13 : 0.05);
    c.lineWidth = k % 5 === 0 ? 1.2 : 0.8;
    c.stroke();
  }
  c.restore();
}

function coreCables(c: Ctx) {
  const runs: Pt[][] = [
    [[5.7, 8.6], [7.2, 8.6], [8.2, 9.4]], [[5.7, 9], [7, 9], [8, 9.8]], [[11, 6], [11, 7]], [[11.5, 6], [11.5, 7]],
    [[16.1, 9.6], [14.8, 9.6], [14.2, 9.8]], [[16.1, 10], [15, 10], [14.3, 10.2]],
  ];
  for (const r of runs) {
    const p = r.map(([x, y]) => iso(x, y, -0.3));
    for (const [col, w] of [['#0a1318', 9], ['#1b2b35', 6], ['#2d4552', 1.5]] as const) {
      c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.strokeStyle = col; c.lineWidth = w; c.stroke();
    }
  }
}

function slabSides(c: Ctx, [x0, y0, x1, y1]: number[]) {
  const d = 0.62;
  // Stín pod deskou.
  c.save(); c.globalAlpha = 0.55;
  poly(c, [iso(x0 + 0.5, y0 + 0.5, -1.2), iso(x1 + 0.5, y0 + 0.5, -1.2), iso(x1 + 0.5, y1 + 0.5, -1.2), iso(x0 + 0.5, y1 + 0.5, -1.2)], '#000');
  c.restore();
  const face = (a: Pt, b: Pt, shade: string) => {
    const [p, q, r, s] = [iso(a[0], a[1], 0), iso(b[0], b[1], 0), iso(b[0], b[1], -d), iso(a[0], a[1], -d)];
    const g = c.createLinearGradient(0, Math.min(p[1], q[1]), 0, Math.max(r[1], s[1]));
    g.addColorStop(0, shade); g.addColorStop(1, '#030608');
    poly(c, [p, q, r, s], g);
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.7));
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n;
      const [u, v] = iso(x, y, -0.06), [u2, v2] = iso(x, y, -d);
      c.strokeStyle = 'rgba(99,180,215,.13)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(u, v); c.lineTo(u2, v2); c.stroke();
      if (i % 4 === 2) { const [lx, ly] = iso(x, y, -0.3); c.fillStyle = rgba(C.azure, 0.5); c.fillRect(lx - 1, ly - 1, 2, 2); }
    }
    c.strokeStyle = 'rgba(99,210,255,.12)'; c.beginPath(); c.moveTo(...iso(a[0], a[1], -0.2)); c.lineTo(...iso(b[0], b[1], -0.2)); c.stroke();
  };
  face([x0, y1], [x1, y1], '#24404f');
  face([x1, y1], [x1, y0], '#182d38');
}

function slabTop(c: Ctx, [x0, y0, x1, y1]: number[], kind: string, rnd: () => number) {
  const P: Pt[] = [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)];
  const g = c.createLinearGradient(P[3][0], P[0][1], P[1][0], P[2][1]);
  g.addColorStop(0, '#2b4757'); g.addColorStop(1, '#1b303c');
  poly(c, P, g);
  c.save();
  c.beginPath(); P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.clip();
  for (let x = x0; x < x1; x += 0.8) for (let y = y0; y < y1; y += 0.8) {
    const k = rnd();
    const q: Pt[] = [iso(x + 0.02, y + 0.02), iso(x + 0.78, y + 0.02), iso(x + 0.78, y + 0.78), iso(x + 0.02, y + 0.78)];
    poly(c, q, `rgba(140,200,225,${(k * 0.045).toFixed(3)})`, 'rgba(99,180,215,.09)', 0.6);
    if (k > 0.93) { // rošt
      for (let i = 1; i < 6; i++) { c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(...iso(x + 0.08, y + i * 0.13)); c.lineTo(...iso(x + 0.7, y + i * 0.13)); c.stroke(); }
    } else if (k < 0.06) { // nýty
      c.fillStyle = 'rgba(150,210,235,.25)';
      for (const [a, b] of [[0.1, 0.1], [0.7, 0.1], [0.1, 0.7], [0.7, 0.7]]) ellipse(c, x + a, y + b, 0, 0.018, c.fillStyle as string);
    }
  }
  // Škrábance a skvrny.
  for (let i = 0; i < (x1 - x0) * (y1 - y0) * 0.3; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
    if (rnd() > 0.6) ellipse(c, x, y, 0, 0.1 + rnd() * 0.4, 'rgba(0,0,0,.12)');
    else { c.strokeStyle = 'rgba(170,220,240,.06)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(...iso(x, y)); c.lineTo(...iso(x + rnd() - 0.5, y + rnd() - 0.5)); c.stroke(); }
  }
  c.restore();
  c.lineWidth = 1.3; c.strokeStyle = rgba(C.azure, kind === 'room' ? 0.42 : 0.3);
  c.beginPath(); c.moveTo(...P[3]); c.lineTo(...P[2]); c.lineTo(...P[1]); c.stroke();
  c.strokeStyle = rgba(C.azure, 0.14);
  c.beginPath(); c.moveTo(...P[3]); c.lineTo(...P[0]); c.lineTo(...P[1]); c.stroke();
}

function floorLettering(c: Ctx) {
  const t = (x: number, y: number, text: string, size: number, rot: number, a = 0.2) => onFloor(c, x, y, 0, () => {
    c.rotate(rot);
    c.font = `800 ${size}px "Big Shoulders Stencil Display", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = rgba(C.ice, a); c.fillText(text, 0, 0);
  });
  t(2.5, 17.2, 'NOUZOVÁ KABINA', 0.46, 0, 0.4);
  t(5.28, 8.6, 'ARCHIV UBIKACÍ', 0.5, -Math.PI / 2, 0.3); t(-0.46, 8.6, 'OBYTNÝ SEKTOR', 0.5, -Math.PI / 2, 0.3);
  t(11.1, 5.52, 'ARCHIV VZORKŮ', 0.5, 0, 0.3); t(11.1, -0.36, 'LABORATOŘE', 0.5, 0, 0.3);
  t(16.62, 9.7, 'ARCHIV PROVOZU', 0.5, -Math.PI / 2, 0.3); t(22.4, 9.7, 'STROJOVNA', 0.5, -Math.PI / 2, 0.3);
  t(13, 17.2, 'PŘEDSÍŇ JÁDRA', 0.4, 0, 0.35);
}

/** Úseky mezi poli: pás chodby, u šachet zapuštěný kanál. */
export const EDGES = MAP.nodes.flatMap(a => a.next.map(id => ({ a, b: NODES[id], kind: edgeKind(a, NODES[id]) })));
function edgeKind(a: MapNode, b: MapNode): 'main' | 'archive' | 'shaft' {
  return a.shaft || b.shaft ? 'shaft' : a.route === 'archive' || b.route === 'archive' ? 'archive' : 'main';
}
function corridors(c: Ctx) {
  const strip = (a: MapNode, b: MapNode, w: number, fill: string, edge: string | null) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w, ex = (dx / l) * w, ey = (dy / l) * w;
    poly(c, [iso(a.x + nx - ex, a.y + ny - ey), iso(b.x + nx + ex, b.y + ny + ey), iso(b.x - nx + ex, b.y - ny + ey), iso(a.x - nx - ex, a.y - ny - ey)], fill);
    if (!edge) return;
    c.strokeStyle = edge; c.lineWidth = 1.2;
    for (const s of [1, -1]) { c.beginPath(); c.moveTo(...iso(a.x + nx * s, a.y + ny * s)); c.lineTo(...iso(b.x + nx * s, b.y + ny * s)); c.stroke(); }
  };
  for (const e of EDGES) strip(e.a, e.b, e.kind === 'shaft' ? 0.5 : 0.58, '#04090c', null);
  for (const e of EDGES) {
    if (e.kind === 'main') strip(e.a, e.b, 0.47, '#3b6478', rgba(C.azure, 0.95));
    if (e.kind === 'archive') strip(e.a, e.b, 0.47, '#2c4552', rgba(KINDS[Math.max(0, Math.min(2, kindOfZone(e.b.zone)))].color, 0.7));
    if (e.kind === 'shaft') {
      strip(e.a, e.b, 0.36, '#0a1116', rgba('#ffd36a', 0.6));
      const l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      for (let d = 0.6; d < l - 0.4; d += 0.28) { // šipky na dně šachty
        const x = e.a.x + ((e.b.x - e.a.x) * d) / l, y = e.a.y + ((e.b.y - e.a.y) * d) / l, ang = Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x);
        onFloor(c, x, y, 0, () => { c.rotate(ang); c.strokeStyle = 'rgba(255,211,106,.5)'; c.lineWidth = 0.06; c.beginPath(); c.moveTo(-0.08, -0.2); c.lineTo(0.06, 0); c.lineTo(-0.08, 0.2); c.stroke(); });
      }
    }
  }
}

type Add = (x: number, y: number, d: () => void) => void;

function walls(c: Ctx, add: Add, rnd: () => number) {
  const H = 0.82;
  const seg = (axis: 'x' | 'y', fix: number, from: number, to: number) => {
    const n = Math.max(1, Math.round((to - from) / 1.3)), w = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const s = from + i * w, e = s + w, k = rnd();
      const depth = axis === 'x' ? s + fix - 0.4 : s + fix - 0.4;
      add(depth, 0, () => {
        const f = { top: '#41606f', left: '#24404e', right: '#1c323e', edge: 'rgba(140,210,240,.4)' };
        if (axis === 'x') box(c, s, fix - 0.16, e, fix, 0, H, f); else box(c, fix - 0.16, s, fix, e, 0, H, f);
        const panel = () => {
          c.strokeStyle = 'rgba(99,180,215,.2)'; c.lineWidth = 0.02;
          c.strokeRect(0.05, -H + 0.06, w - 0.1, H - 0.12);
          if (k > 0.5) { // okno do tmy
            const g = c.createLinearGradient(0, -H, 0, 0);
            g.addColorStop(0, rgba(C.azure, 0.42)); g.addColorStop(1, rgba(C.azure, 0.06));
            c.fillStyle = g; c.fillRect(0.2, -H + 0.18, w - 0.4, 0.3);
            c.strokeStyle = rgba(C.azure, 0.6); c.lineWidth = 0.02; c.strokeRect(0.2, -H + 0.18, w - 0.4, 0.3);
          } else if (k > 0.25) { // trubky
            for (let j = 0; j < 3; j++) { c.strokeStyle = ['#2f4a58', '#1d313c', '#3a5867'][j]; c.lineWidth = 0.06; c.beginPath(); c.moveTo(0, -0.22 - j * 0.12); c.lineTo(w, -0.22 - j * 0.12); c.stroke(); }
          } else { // větrací mřížka
            c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = 0.03;
            for (let j = 0; j < 5; j++) { c.beginPath(); c.moveTo(w * 0.3, -H + 0.22 + j * 0.08); c.lineTo(w * 0.7, -H + 0.22 + j * 0.08); c.stroke(); }
          }
        };
        if (axis === 'x') onWall(c, 'x', s, fix, 0, panel); else onWall(c, 'y', fix, e, 0, panel);
      });
      if (k > 0.5) LAMPS.push(axis === 'x' ? { x: s + w / 2, y: fix, z: 0.5, color: C.azure, r: 26, kind: 'window', ph: k * 60 } : { x: fix, y: s + w / 2, z: 0.5, color: C.azure, r: 26, kind: 'window', ph: k * 60 });
      else if (k < 0.12) LAMPS.push(axis === 'x' ? { x: s + w / 2, y: fix, z: 0.86, color: '#ffe2a8', r: 46, kind: 'flicker', ph: k * 300 } : { x: fix, y: s + w / 2, z: 0.86, color: '#ffe2a8', r: 46, kind: 'flicker', ph: k * 300 });
    }
  };
  // Zadní stěny sektorů s průchody pro chodby.
  seg('y', -0.75, 3.5, 14); seg('x', 3.65, -0.75, 1.7); seg('x', 3.65, 3.3, 5.6);
  seg('y', 6.05, -0.65, 1.75); seg('y', 6.05, 3.45, 5.9); seg('x', -0.65, 6.05, 16.2);
  seg('y', 16.25, 4.1, 15.3); seg('x', 4.15, 16.25, 18.7); seg('x', 4.15, 20.3, 22.8);
  seg('y', 0.85, 14.1, 17.5); seg('x', 15.85, 12.2, 18.5);
}

function props(c: Ctx, add: Add, rnd: () => number) {
  const crate = (x: number, y: number, s = 0.42, z = 0) => add(x, y, () => {
    cbox(c, x, y, s, s, z, s * 0.8, STEEL);
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(...iso(x - s / 2, y + s / 2, z + s * 0.4)); c.lineTo(...iso(x + s / 2, y + s / 2, z + s * 0.4)); c.lineTo(...iso(x + s / 2, y - s / 2, z + s * 0.4)); c.stroke();
  });
  const bed = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.95, 0.5, 0, 0.2, DARK);
    cbox(c, x + 0.05, y, 0.75, 0.42, 0.2, 0.08, { top: '#2c4450', left: '#1a2a33', right: '#13212a' });
    cbox(c, x - 0.36, y, 0.16, 0.36, 0.2, 0.12, { top: '#6b8794', left: '#3d525d', right: '#32444e' });
  });
  const locker = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.4, 0.34, 0, 0.72, STEEL);
    const [px, py] = iso(x, y + 0.17, 0.45); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(px - 1, py - 8, 2, 14);
  });
  const planter = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.9, 0.4, 0, 0.22, DARK);
    const r = seeded(Math.round(x * 91 + y * 37));
    for (let i = 0; i < 16; i++) {
      const [px, py] = iso(x - 0.4 + r() * 0.8, y - 0.14 + r() * 0.28, 0.22);
      c.strokeStyle = `rgba(${60 + r() * 50},${190 + r() * 65},${130 + r() * 40},.8)`; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + (r() - 0.5) * 8, py - 8, px + (r() - 0.5) * 14, py - 10 - r() * 8); c.stroke();
    }
    LAMPS.push({ x, y, z: 0.4, color: C.phosphor, r: 34, kind: 'steady', ph: x });
  });
  const rack = (x: number, y: number, turn = false) => add(x, y, () => {
    const [w, d] = turn ? [0.46, 0.8] : [0.8, 0.46];
    cbox(c, x, y, w, d, 0, 0.86, { top: '#1b2c36', left: '#0d1920', right: '#0a1318', edge: 'rgba(120,200,235,.35)' });
    // Přední panely s diodami na obou viditelných stěnách.
    const leds = (len: number) => {
      for (let row = 0; row < 6; row++) {
        c.fillStyle = 'rgba(99,210,255,.10)'; c.fillRect(0.06, -0.78 + row * 0.13, len - 0.12, 0.085);
        for (let k = 0; k < 5; k++) if (rnd() > 0.45) { c.fillStyle = rnd() > 0.5 ? rgba(C.phosphor, 0.85) : rgba(C.azure, 0.85); c.fillRect(0.1 + k * ((len - 0.2) / 5), -0.75 + row * 0.13, 0.045, 0.03); }
      }

    };
    onWall(c, 'x', x - w / 2, y + d / 2, 0, () => leds(w));
    onWall(c, 'y', x + w / 2, y + d / 2, 0, () => leds(d));
    for (let k = 0; k < 3; k++) LAMPS.push({ x: x - w / 2 + rnd() * w, y: y + d / 2, z: 0.15 + rnd() * 0.6, color: rnd() > 0.5 ? C.phosphor : C.azure, r: 7, kind: 'led', ph: rnd() * 100 });
  });
  const tank = (x: number, y: number, col = C.azure) => add(x, y, () => {
    cylinder(c, x, y, 0.3, 0, 0.14, ['#22343f', '#31495a', '#0d171d'], '#16242e');
    cylinder(c, x, y, 0.24, 0.14, 0.74, [rgba(col, 0.28), rgba(col, 0.5), rgba(col, 0.14)], rgba(col, 0.3), rgba(col, 0.7));
    const [px, py] = iso(x, y, 0.42);
    c.fillStyle = 'rgba(2,14,20,.6)'; c.beginPath(); c.ellipse(px, py, 5, 12, 0, 0, 7); c.fill();
    cylinder(c, x, y, 0.28, 0.74, 0.86, ['#22343f', '#3a5666', '#0d171d'], '#25394a', 'rgba(140,210,240,.4)');
    LAMPS.push({ x, y, z: 0.45, color: col, r: 44, kind: 'tank', ph: x * 3 + y });
  });
  const bench = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 1.1, 0.46, 0, 0.36, STEEL);
    poly(c, [iso(x - 0.35, y - 0.05, 0.36), iso(x + 0.05, y - 0.05, 0.36), iso(x + 0.05, y - 0.1, 0.68), iso(x - 0.35, y - 0.1, 0.68)], rgba(C.azure, 0.5), rgba(C.azure, 0.9));
    cbox(c, x + 0.34, y, 0.18, 0.2, 0.36, 0.16, DARK);
    cylinder(c, x + 0.15, y + 0.1, 0.06, 0.36, 0.5, ['#2d6d7d', '#6fd0e6', '#1c4754'], rgba(C.phosphor, 0.6));
    LAMPS.push({ x: x - 0.15, y, z: 0.5, color: C.azure, r: 34, kind: 'flicker', ph: x * 7 });
  });
  const turbine = (x: number, y: number) => add(x, y, () => {
    cylinder(c, x, y, 0.46, 0, 0.2, ['#1a2932', '#2d4450', '#0b1419'], '#14212a', 'rgba(120,190,220,.3)');
    cylinder(c, x, y, 0.36, 0.2, 0.66, ['#20323d', '#46616f', '#0e1a21'], '#1b2c36', 'rgba(140,210,240,.45)');
    for (const z of [0.32, 0.48]) ellipse(c, x, y, z, 0.365, null, 'rgba(0,0,0,.55)', 2, 0, Math.PI);
    ellipse(c, x, y, 0.66, 0.2, '#05090c', rgba(C.azure, 0.5));
    LAMPS.push({ x, y, z: 0.7, color: C.azure, r: 30, kind: 'steady', ph: y });
  });
  const pipes = (x: number, y0: number, y1: number) => add(x, (y0 + y1) / 2 - 1, () => {
    for (let j = 0; j < 3; j++) for (const [col, w] of [['#0a1318', 9], ['#2b4452', 6], ['#527183', 1.4]] as const) {
      c.strokeStyle = col; c.lineWidth = w;
      c.beginPath(); c.moveTo(...iso(x + j * 0.22, y0, 0.12)); c.lineTo(...iso(x + j * 0.22, y1, 0.12)); c.stroke();
    }
  });
  const console_ = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.5, 0.34, 0, 0.38, STEEL);
    poly(c, [iso(x - 0.25, y + 0.17, 0.38), iso(x + 0.25, y + 0.17, 0.38), iso(x + 0.25, y - 0.12, 0.56), iso(x - 0.25, y - 0.12, 0.56)], rgba(C.phosphor, 0.35), rgba(C.phosphor, 0.8));
    LAMPS.push({ x, y, z: 0.5, color: C.phosphor, r: 26, kind: 'flicker', ph: x + y });
  });

  // Nouzová kabina
  crate(1.5, 14.9); crate(1.5, 15.5, 0.34); console_(3.7, 15.2); locker(1.35, 16.6); crate(3.8, 16.9, 0.36);
  // Sektor 1: ubikace (vně), archiv (uvnitř)
  for (let i = 0; i < 4; i++) { const y = 5.7 + i * 1.9; if (i === 2) planter(1.35, y); else bed(1.35, y); locker(1.2, y + 0.85); }
  for (let i = 0; i < 6; i++) rack(3.65, 5.6 + i * 1.22, true);
  // Sektor 2: laboratoře a vzorky
  for (let i = 0; i < 4; i++) { bench(8.3 + i * 1.95, 1.35); tank(9.3 + i * 1.95, 1.6); }
  for (let i = 0; i < 5; i++) { if (i % 2) tank(8.2 + i * 1.5, 3.75, C.phosphor); else rack(8.2 + i * 1.5, 3.75); }
  // Sektor 3: strojovna
  for (let i = 0; i < 4; i++) turbine(20.65, 6.2 + i * 2.2);
  pipes(20.45, 6.7, 7.9); pipes(20.45, 11.1, 12.3);
  for (let i = 0; i < 6; i++) { if (i === 3) crate(18.35, 6 + i * 1.35, 0.5); else rack(18.35, 6 + i * 1.35, true); }
  // Předsíň a spojky
  console_(16.2, 15.95 + 0.25); crate(12.6, 16.1, 0.3); crate(19.95, 17.1, 0.3); locker(5.4, 2.02); crate(17.0, 3.2, 0.3);
}

function corePlatform(c: Ctx) {
  const { x, y, r } = CORE;
  cylinder(c, x, y, r + 0.15, -1.1, -0.35, ['#0c171e', '#152630', '#04080a'], '#0a141a', rgba(C.azure, 0.25));
  cylinder(c, x, y, r, -0.35, 0, ['#152732', '#233b48', '#080f14'], '#0e1a22', rgba(C.azure, 0.6));
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    c.strokeStyle = rgba(C.azure, k % 4 ? 0.08 : 0.22); c.lineWidth = 1;
    c.beginPath(); c.moveTo(...iso(x + Math.cos(a) * 2, y + Math.sin(a) * 2)); c.lineTo(...iso(x + Math.cos(a) * r, y + Math.sin(a) * r)); c.stroke();
  }
  for (const q of [3.1, 2.55, 2]) ellipse(c, x, y, 0, q, null, rgba(C.azure, 0.22), q === 2.55 ? 4 : 1.2);
}

function reactor(c: Ctx, add: Add) {
  const { x, y } = CORE;
  // Pylony kolem reaktoru
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.35, px = x + Math.cos(a) * 2.75, py = y + Math.sin(a) * 2.75;
    if (Math.abs(px - 11) < 0.9 && py > 12) continue;
    add(px, py, () => {
      cbox(c, px, py, 0.5, 0.5, 0, 0.3, DARK);
      cbox(c, px, py, 0.26, 0.26, 0.3, 1.0, STEEL);
      cbox(c, px, py, 0.32, 0.32, 1.3, 0.14, { top: rgba(C.azure, 0.9), left: rgba(C.azure, 0.5), right: rgba(C.azure, 0.35) });
      LAMPS.push({ x: px, y: py, z: 1.4, color: C.azure, r: 40, kind: 'steady', ph: k });
    });
  }
  add(x, y, () => {
    cylinder(c, x, y, 1.5, 0, 0.25, ['#1a2b35', '#304b5a', '#0b141a'], '#0f1c24', rgba(C.azure, 0.5));
    cylinder(c, x, y, 1.15, 0.25, 0.55, ['#182832', '#37545f', '#0a1216'], '#0a151b', rgba(C.azure, 0.7));
    cylinder(c, x, y, 0.8, 0.55, 0.8, ['#213541', '#446472', '#0d171d'], '#02090d', rgba(C.azure, 0.9));
  });
}

function pad(c: Ctx, n: MapNode) {
  const col = TYPE_COLOR[n.type];
  const big = n.type === 'junction' || n.type === 'start' || n.type === 'core';
  const s = big ? 0.56 : 0.43, h = 0.11, k = 0.14;
  const ring = (z: number, e = 0): Pt[] => {
    const a = s - e, b = a - k;
    return ([[-b, -a], [b, -a], [a, -b], [a, b], [b, a], [-b, a], [-a, b], [-a, -b]] as Pt[]).map(([dx, dy]) => iso(n.x + dx, n.y + dy, z));
  };
  c.save(); c.globalAlpha = 0.6; poly(c, ring(-0.06, -0.06), '#000'); c.restore();
  poly(c, ring(0), '#0a1216');
  const lo = ring(0), hi = ring(h);
  for (const i of [2, 3, 4, 5, 6]) poly(c, [lo[i], lo[(i + 1) % 8], hi[(i + 1) % 8], hi[i]], i < 4 ? '#16262f' : '#1e333e');
  const [px, py] = iso(n.x, n.y, h);
  const g = c.createRadialGradient(px, py, 2, px, py, U * 0.75);
  g.addColorStop(0, rgba(col, 0.7)); g.addColorStop(1, rgba(col, 0.22));
  poly(c, hi, '#101c23'); poly(c, hi, g, rgba(col, n.type === 'corridor' ? 0.55 : 0.95), 1.5);
  poly(c, ring(h, 0.09), null, rgba(col, 0.28), 0.8);
  onFloor(c, n.x, n.y, h, () => {
    c.lineWidth = 0.045; c.strokeStyle = rgba(col, 0.9); c.fillStyle = rgba(col, 0.9); c.lineCap = 'round';
    const L = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? c.lineTo(p[i], p[i + 1]) : c.moveTo(p[i], p[i + 1])); c.stroke(); };
    switch (n.type) {
      case 'corridor': c.globalAlpha = 0.6; L(-0.1, 0, 0.1, 0); L(0, -0.1, 0, 0.1); break;
      case 'power': c.beginPath(); c.moveTo(0.05, -0.24); c.lineTo(-0.14, 0.05); c.lineTo(0, 0.05); c.lineTo(-0.05, 0.24); c.lineTo(0.14, -0.05); c.lineTo(0, -0.05); c.closePath(); c.fill(); break;
      case 'terminal': L(-0.2, -0.14, -0.04, 0, -0.2, 0.14); L(0.02, 0.14, 0.2, 0.14); break;
      case 'fragment': L(0, -0.2, 0.2, 0, 0, 0.2, -0.2, 0, 0, -0.2); c.fillRect(-0.06, -0.06, 0.12, 0.12); break;
      case 'interference': for (let i = -2; i <= 2; i++) L(-0.2 + (i % 2) * 0.05, i * 0.09, 0.2 - Math.abs(i) * 0.06, i * 0.09); break;
      case 'dock': c.beginPath(); c.arc(0, 0, 0.17, 0, 7); c.stroke(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; L(Math.cos(a) * 0.17, Math.sin(a) * 0.17, Math.cos(a) * 0.25, Math.sin(a) * 0.25); } break;
      case 'junction': for (const t of n.next) { const m = NODES[t], a = Math.atan2(m.y - n.y, m.x - n.x); c.save(); c.rotate(a); L(0.16, -0.1, 0.28, 0, 0.16, 0.1); c.restore(); } c.beginPath(); c.arc(0, 0, 0.07, 0, 7); c.fill(); break;
      case 'start': c.beginPath(); c.arc(0, 0, 0.24, 0, 7); c.stroke(); L(0, -0.24, 0, -0.1); L(0, 0.24, 0, 0.1); L(-0.24, 0, -0.1, 0); L(0.24, 0, 0.1, 0); break;
      case 'core': c.beginPath(); c.arc(0, 0, 0.3, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 0, 0.14, 0, 7); c.fill(); break;
    }
  });
  // Terminál má na okraji malý pult.
  if (n.type === 'terminal') {
    const x = n.x - 0.28, y = n.y - 0.28;
    cbox(c, x, y, 0.3, 0.16, h, 0.26, STEEL);
    poly(c, [iso(x - 0.14, y + 0.09, h + 0.28), iso(x + 0.14, y + 0.09, h + 0.28), iso(x + 0.14, y, h + 0.5), iso(x - 0.14, y, h + 0.5)], rgba(C.azure, 0.55), C.azure);
  }
  if (n.type === 'dock') {
    for (const [dx, dy] of [[-0.36, 0.1], [0.1, -0.36]]) cbox(c, n.x + dx, n.y + dy, 0.1, 0.1, h, 0.5, { top: '#4fe0d0', left: '#1c3a3f', right: '#12282c' });
  }
  if (n.type === 'interference') {
    cbox(c, n.x - 0.3, n.y - 0.3, 0.12, 0.12, h, 0.4, { top: C.danger, left: '#3a1518', right: '#240c0e' });
  }
}
