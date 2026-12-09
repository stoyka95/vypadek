import { MAP, NODES } from '../engine/map';
import { kindOfZone, KINDS } from '../engine/content';
import type { MapNode } from '../engine/types';
import { box, C, cbox, Ctx, cylinder, drawGlow, ellipse, proj as iso, onFloor, onWall, poly, Pt, rgba, seeded, WORLD } from './iso';
import { drawPad, icon, mix, TYPE_COLOR } from './pads';
export { TYPE_COLOR };

/** Statická vrstva stanice: předkreslí se jednou a pak se jen kopíruje. */
const SLABS: { r: [number, number, number, number]; kind: 'room' | 'hall' }[] = [
  { r: [1.6, 1.7, 5.9, 3.5], kind: 'hall' }, { r: [16.3, 1.7, 20.4, 3.5], kind: 'hall' }, { r: [18.6, 3.5, 20.4, 4], kind: 'hall' },
  { r: [0.7, 14, 4.3, 17.6], kind: 'hall' }, { r: [18.6, 15.4, 20.4, 17.5], kind: 'hall' }, { r: [10.1, 15.7, 18.6, 17.5], kind: 'hall' },
  { r: [10.1, 13, 11.9, 15.7], kind: 'hall' },
  { r: [-0.9, 3.5, 5.7, 14], kind: 'room' }, { r: [5.9, -0.8, 16.3, 6], kind: 'room' }, { r: [16.1, 4, 22.9, 15.4], kind: 'room' },
];
export const CORE = { x: 11, y: 10, r: 3.5 };
/** Výška středu zářící koule Jádra. */
export const ORB = 1.25;

// Výzdoba je schválně tlumená, aby se nepletla s poli.
const STEEL = { top: '#1f333e', left: '#14232c', right: '#0d171e', edge: 'rgba(120,190,220,.16)' };
const DARK = { top: '#182a34', left: '#101c24', right: '#0a1318', edge: 'rgba(120,190,220,.12)' };

/** Sektory po řadě: deska, tři pruhy (hlavní chodba, archiv) a cedule na zadní stěně. */
interface Sign { axis: 'x' | 'y'; fix: number; from: number; to: number; z: number }
type Rect = [number, number, number, number];
const SECTORS: { kind: 0 | 1 | 2; main: Rect; archive: Rect; sign: Sign; text: { main: [number, number]; archive: [number, number]; rot: number } }[] = [
  { kind: 0, main: [-0.62, 3.75, 1, 13.75], archive: [4.02, 3.75, 5.6, 13.75], sign: { axis: 'y', fix: -0.75, from: 3.55, to: 10.05, z: 0.52 }, text: { main: [1.5, 9.9], archive: [3.52, 10.6], rot: -Math.PI / 2 } },
  { kind: 1, main: [6.15, -0.52, 16.1, 1.1], archive: [6.15, 4.12, 16.1, 5.7], sign: { axis: 'x', fix: -0.65, from: 7.5, to: 13, z: 0.52 }, text: { main: [9.9, 1.6], archive: [9.6, 3.62], rot: 0 } },
  { kind: 2, main: [21, 4.25, 22.6, 15.1], archive: [16.4, 4.25, 18, 15.1], sign: { axis: 'y', fix: 16.25, from: 9, to: 14.4, z: 0.6 }, text: { main: [20.5, 7.6], archive: [18.5, 7.4], rot: -Math.PI / 2 } },
];

/** Horní hrany cedulí sektorů, aby je kamera nenechala za panelem. */
export const SIGNS = SECTORS.map(({ sign: s }) => (s.axis === 'x' ? { x0: s.from, x1: s.to, y0: s.fix, y1: s.fix, z1: s.z + 1.42 } : { x0: s.fix, x1: s.fix, y0: s.from, y1: s.to, z1: s.z + 1.42 }))
  .concat({ x0: 0.85, x1: 0.85, y0: 14.9, y1: 17.4, z1: 1.6 });

/** Světla, která se zapečou do předkreslené vrstvy. */
interface Lamp { x: number; y: number; z: number; color: string; r: number; a: number }
const LAMPS: Lamp[] = [];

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
  SLABS.filter(s => s.kind === 'room').forEach(({ r: [x0, y0, x1, y1] }, i) => {
    const P = [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)];
    poly(c, P, rgba(KINDS[i].color, 0.12));
    // Světlo uprostřed místnosti
    c.save(); c.beginPath(); P.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y))); c.clip();
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, KINDS[i].color, ...iso((x0 + x1) / 2, (y0 + y1) / 2), 420, 0.2, 200);
    c.restore();
    c.save(); c.shadowColor = KINDS[i].color; c.shadowBlur = 18 * scale;
    poly(c, P, null, KINDS[i].color, 3);
    c.restore();
  });
  carpets(c);
  corridors(c);

  // Vše s výškou se kreslí odzadu dopředu.
  const items: { k: number; d: () => void }[] = [];
  const add = (x: number, y: number, d: () => void) => items.push({ k: x + y, d });
  walls(c, add, rnd);
  signs(c, add, scale);
  props(c, add);
  reactor(c, add, scale);
  MAP.nodes.forEach(n => add(n.x - 0.5, n.y - 0.5, () => drawPad(c, n)));
  items.sort((a, b) => a.k - b.k).forEach(i => i.d());
  c.globalCompositeOperation = 'lighter';
  for (const l of LAMPS) { const [x, y] = iso(l.x, l.y, l.z); drawGlow(c, l.color, x, y, l.r, l.a); }
  c.globalCompositeOperation = 'source-over';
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
    c.strokeStyle = rgba(C.azure, k % 5 === 0 ? 0.1 : 0.035);
    c.lineWidth = k % 5 === 0 ? 1.2 : 0.8;
    c.stroke();
  }
  c.restore();
}

/** Z každého archivu vede do Jádra kabel v barvě jeho dat: je vidět, kam data patří. */
function coreCables(c: Ctx) {
  const runs: Pt[][] = [
    [[5.7, 8.4], [7.1, 8.4], [8.4, 9.4]], [[11.1, 6], [11.1, 7.2]], [[16.1, 9.8], [14.9, 9.8], [13.8, 9.9]],
  ];
  runs.forEach((r, i) => {
    const p = r.map(([x, y]) => iso(x, y, -0.2));
    const line = (col: string, w: number) => { c.beginPath(); p.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
    line('#060c10', 16); line('#1b2b35', 11); line(rgba(KINDS[i].color, 0.35), 6); line(KINDS[i].color, 2);
  });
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

/** Pruhy podlahy: vně hlavní chodba s energií, uvnitř archiv s daty. */
function carpets(c: Ctx) {
  for (const z of SECTORS) {
    const col = KINDS[z.kind].color;
    const band = ([x0, y0, x1, y1]: Rect, fill: string, edge: string) => poly(c, [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)], fill, edge, 1.4);
    band(z.main, rgba(C.phosphor, 0.07), rgba(C.phosphor, 0.22));
    band(z.archive, rgba(col, 0.24), rgba(col, 0.55));
    const word = ([x, y]: [number, number], text: string, tone: string) => onFloor(c, x, y, 0, () => {
      c.rotate(z.text.rot); c.scale(0.01, 0.01);
      c.font = '800 78px "Big Shoulders Stencil Display", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = tone; c.fillText(text, 0, 4);
    });
    word(z.text.main, 'CHODBA: ENERGIE', rgba(mix(C.phosphor, '#ffffff', 0.15), 0.75));
    word(z.text.archive, 'ARCHIV: DATA', rgba(mix(col, '#ffffff', 0.25), 0.95));
  }
}

/** Úseky mezi poli: pás chodby, u šachet zapuštěný kanál. */
export const EDGES = MAP.nodes.flatMap(a => a.next.map(id => ({ a, b: NODES[id], kind: edgeKind(a, NODES[id]) })));
function edgeKind(a: MapNode, b: MapNode): 'main' | 'archive' | 'shaft' {
  return a.shaft || b.shaft ? 'shaft' : a.route === 'archive' || b.route === 'archive' ? 'archive' : 'main';
}
function corridors(c: Ctx) {
  const strip = (a: MapNode, b: MapNode, w: number, fill: string, edge: string | null, ew = 1.6) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w, ex = (dx / l) * w, ey = (dy / l) * w;
    poly(c, [iso(a.x + nx - ex, a.y + ny - ey), iso(b.x + nx + ex, b.y + ny + ey), iso(b.x - nx + ex, b.y - ny + ey), iso(a.x - nx - ex, a.y - ny - ey)], fill);
    if (!edge) return;
    c.strokeStyle = edge; c.lineWidth = ew;
    for (const s of [1, -1]) { c.beginPath(); c.moveTo(...iso(a.x + nx * s, a.y + ny * s)); c.lineTo(...iso(b.x + nx * s, b.y + ny * s)); c.stroke(); }
  };
  const tone = (e: (typeof EDGES)[number]) => (e.kind === 'shaft' ? '#ffd36a' : e.kind === 'archive' ? KINDS[kindOfZone(e.b.zone)].color : e.a.route === 'main' || e.b.route === 'main' ? C.phosphor : e.b.type === 'core' ? C.azure : '#a9dcf2');
  for (const e of EDGES) strip(e.a, e.b, e.kind === 'shaft' ? 0.46 : 0.5, '#04090c', null);
  for (const e of EDGES) {
    const col = tone(e);
    if (e.kind === 'shaft') strip(e.a, e.b, 0.36, '#0b1217', rgba(col, 0.4), 1.2);
    else strip(e.a, e.b, 0.42, mix('#32566a', col, e.kind === 'archive' ? 0.3 : 0.14), rgba(col, 0.75));
  }
  // Směr cesty: šipky mezi poli, tam kde je místo.
  for (const e of EDGES) {
    const l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), ang = Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x), big = e.b.type === 'core' ? 1.5 : e.kind === 'shaft' ? 0.8 : l > 1.6 ? 1.15 : 1;
    const n = Math.max(1, Math.floor((l - 0.95) / (0.42 * big)));
    for (let i = 0; i < n; i++) {
      const q = (l / 2 + (i - (n - 1) / 2) * 0.42 * big) / l;
      onFloor(c, e.a.x + (e.b.x - e.a.x) * q, e.a.y + (e.b.y - e.a.y) * q, 0, () => {
        c.rotate(ang); c.scale(big, big);
        c.beginPath(); c.moveTo(-0.13, -0.24); c.lineTo(-0.01, -0.24); c.lineTo(0.15, 0); c.lineTo(-0.01, 0.24); c.lineTo(-0.13, 0.24); c.lineTo(0.03, 0); c.closePath();
        c.fillStyle = rgba(tone(e), e.kind === 'shaft' ? 0.4 : e.kind === 'main' && !e.a.route && !e.b.route ? 0.95 : 0.8); c.fill();
      });
    }
  }
}

type Add = (x: number, y: number, d: () => void) => void;

function walls(c: Ctx, add: Add, rnd: () => number) {
  const H = 0.5;
  const seg = (axis: 'x' | 'y', fix: number, from: number, to: number) => {
    const n = Math.max(1, Math.round((to - from) / 1.3)), w = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const s = from + i * w, e = s + w, k = rnd();
      add(s + fix - 0.4, 0, () => {
        const f = { top: '#4a6a7a', left: '#213843', right: '#1b2f3a', edge: 'rgba(160,220,245,.5)' };
        if (axis === 'x') box(c, s, fix - 0.14, e, fix, 0, H, f); else box(c, fix - 0.14, s, fix, e, 0, H, f);
        const panel = () => {
          c.strokeStyle = 'rgba(99,180,215,.16)'; c.lineWidth = 0.02; c.strokeRect(0.04, -H + 0.05, w - 0.08, H - 0.1);
          if (k > 0.55) { c.fillStyle = rgba(C.azure, 0.2); c.fillRect(0.2, -H + 0.14, w - 0.4, 0.16); }
        };
        if (axis === 'x') onWall(c, 'x', s, fix, 0, panel); else onWall(c, 'y', fix, e, 0, panel);
      });
    }
  };
  // Zadní stěny sektorů s průchody pro chodby.
  seg('y', -0.75, 3.5, 14); seg('x', 3.65, -0.75, 1.7); seg('x', 3.65, 3.3, 5.6);
  seg('y', 6.05, -0.65, 1.75); seg('y', 6.05, 3.45, 5.9); seg('x', -0.65, 6.05, 16.2);
  seg('y', 16.25, 4.1, 15.3); seg('x', 4.15, 16.25, 18.7); seg('x', 4.15, 20.3, 22.8);
  seg('y', 0.85, 14.1, 17.5); seg('x', 15.85, 12.2, 18.5);
}

/** Svítící cedule na stěnách: pořadí sektorů se musí dát přečíst na první pohled. */
function signs(c: Ctx, add: Add, scale: number) {
  const plate = (s: Sign, col: string, h: number, draw: (w: number) => void) => {
    const w = s.to - s.from;
    add(s.fix + s.from - 0.2, 0, () => {
      for (const q of [0.12, 0.5, 0.88]) { const p = s.from + w * q; if (s.axis === 'x') cbox(c, p, s.fix - 0.1, 0.14, 0.1, 0, s.z + 0.1, STEEL); else cbox(c, s.fix - 0.1, p, 0.1, 0.14, 0, s.z + 0.1, STEEL); }
      const f = { top: mix('#0b151b', col, 0.7), left: '#0a141a', right: '#0a141a', edge: col };
      if (s.axis === 'x') box(c, s.from, s.fix - 0.1, s.to, s.fix, s.z, s.z + h, f); else box(c, s.fix - 0.1, s.from, s.fix, s.to, s.z, s.z + h, f);
      onWall(c, s.axis, s.axis === 'x' ? s.from : s.fix, s.axis === 'x' ? s.fix : s.to, s.z, () => {
        const g = c.createLinearGradient(0, -h, 0, 0);
        g.addColorStop(0, rgba(col, 0.3)); g.addColorStop(1, rgba(col, 0.1));
        c.fillStyle = g; c.fillRect(0, -h, w, h);
        c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 14 * scale; c.fillRect(0, -h, w, 0.06); c.fillRect(0, -0.05, w, 0.05);
        c.shadowBlur = 0;
        c.scale(0.01, 0.01); c.textBaseline = 'alphabetic';
        draw(w * 100);
      });
    });
  };
  const title = (text: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left') => {
    c.textAlign = align; c.font = `800 ${size}px "Big Shoulders Stencil Display", sans-serif`;
    c.fillStyle = col; c.fillText(text, x, y);
  };
  SECTORS.forEach((z, i) => {
    const q = KINDS[z.kind];
    plate(z.sign, q.color, 1.42, () => {
      c.fillStyle = q.color; c.fillRect(0, -142, 108, 142);
      title(String(i + 1), 54, -27, 124, '#061016', 'center');
      title(q.zone.toLocaleUpperCase('cs'), 132, -62, 92, '#ffffff');
      icon(c, 'gem', 144, -29, 19, q.color);
      c.textAlign = 'left'; c.font = '600 42px "IBM Plex Mono", monospace'; c.fillStyle = mix(q.color, '#ffffff', 0.35); c.fillText(`data: ${q.plural}`, 172, -16);
    });
  });
  plate({ axis: 'y', fix: 0.85, from: 14.9, to: 17.4, z: 0.52 }, C.ice, 1.05, w => title('START', w / 2, -22, 96, '#ffffff', 'center'));
  plate({ axis: 'x', fix: 15.85, from: 12.4, to: 16.5, z: 0.52 }, C.azure, 0.86, w => title('PŘEDSÍŇ JÁDRA', w / 2, -18, 72, '#ffffff', 'center'));
}

/** Nábytek podle sektoru. Nízký a tmavý, aby nikdy nezakryl pole. */
function props(c: Ctx, add: Add) {
  const crate = (x: number, y: number, s = 0.36) => add(x, y, () => cbox(c, x, y, s, s, 0, s * 0.7, STEEL));
  const bed = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.8, 0.46, 0, 0.16, DARK);
    cbox(c, x - 0.28, y, 0.16, 0.34, 0.16, 0.08, { top: '#40545f', left: '#2a3a43', right: '#222f37' });
  });
  const planter = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 0.8, 0.36, 0, 0.16, DARK);
    const r = seeded(Math.round(x * 91 + y * 37));
    for (let i = 0; i < 14; i++) {
      const [px, py] = iso(x - 0.35 + r() * 0.7, y - 0.12 + r() * 0.24, 0.16);
      c.strokeStyle = `rgba(${50 + r() * 30},${120 + r() * 40},${90 + r() * 30},.8)`; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + (r() - 0.5) * 6, py - 5, px + (r() - 0.5) * 10, py - 6 - r() * 5); c.stroke();
    }
  });
  const rack = (x: number, y: number, turn: boolean, col: string) => add(x, y, () => {
    const [w, d] = turn ? [0.5, 0.86] : [0.86, 0.5];
    cbox(c, x, y, w, d, 0, 0.32, STEEL);
    for (let k = 0; k < 4; k++) { const a = (k - 1.5) * 0.18, p = turn ? iso(x + w / 2, y + a, 0.16) : iso(x + a, y + d / 2, 0.16); c.fillStyle = rgba(col, 0.75); c.fillRect(p[0] - 1.5, p[1] - 3, 3, 6); }
  });
  const tank = (x: number, y: number, col: string) => add(x, y, () => {
    cylinder(c, x, y, 0.24, 0, 0.1, ['#1a2932', '#24363f', '#0d171d'], '#16242e');
    cylinder(c, x, y, 0.19, 0.1, 0.36, [rgba(col, 0.16), rgba(col, 0.36), rgba(col, 0.1)], rgba(col, 0.3), rgba(col, 0.5));
  });
  const bench = (x: number, y: number) => add(x, y, () => {
    cbox(c, x, y, 1, 0.42, 0, 0.24, STEEL);
    poly(c, [iso(x - 0.3, y - 0.06, 0.24), iso(x, y - 0.06, 0.24), iso(x, y - 0.1, 0.44), iso(x - 0.3, y - 0.1, 0.44)], rgba(C.azure, 0.28), rgba(C.azure, 0.5));
  });
  const turbine = (x: number, y: number) => add(x, y, () => {
    cylinder(c, x, y, 0.42, 0, 0.12, ['#16242c', '#24363f', '#0b1419'], '#14212a', 'rgba(120,190,220,.2)');
    cylinder(c, x, y, 0.33, 0.12, 0.34, ['#1a2a33', '#30464f', '#0e1a21'], '#1b2c36', 'rgba(140,210,240,.3)');
    ellipse(c, x, y, 0.34, 0.18, '#05090c', rgba(C.azure, 0.3));
  });

  crate(1.35, 14.6); crate(3.85, 17.1, 0.3); crate(3.85, 15.1, 0.3);
  bed(1.5, 6.9); bed(1.5, 5.8); planter(1.5, 4.7);
  rack(3.52, 6.6, true, KINDS[0].color); rack(3.52, 5.4, true, KINDS[0].color);
  bench(13.2, 1.6); bench(14.6, 1.6);
  tank(12.6, 3.62, KINDS[1].color); rack(13.6, 3.62, false, KINDS[1].color); tank(14.6, 3.62, KINDS[1].color);
  turbine(20.5, 11.2); turbine(20.5, 12.5);
  rack(18.5, 11, true, KINDS[2].color); rack(18.5, 12.3, true, KINDS[2].color);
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

function reactor(c: Ctx, add: Add, scale: number) {
  const { x, y } = CORE;
  // Pylony kolem reaktoru
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.35, px = x + Math.cos(a) * 2.75, py = y + Math.sin(a) * 2.75;
    if (Math.abs(px - 11) < 0.9 && py > 12) continue;
    add(px, py, () => {
      cbox(c, px, py, 0.46, 0.46, 0, 0.22, DARK);
      cbox(c, px, py, 0.22, 0.22, 0.22, 0.55, STEEL);
      cbox(c, px, py, 0.28, 0.28, 0.77, 0.12, { top: rgba(C.azure, 0.9), left: rgba(C.azure, 0.5), right: rgba(C.azure, 0.35) });
      LAMPS.push({ x: px, y: py, z: 0.9, color: C.azure, r: 34, a: 0.35 });
    });
  }
  add(x, y, () => {
    cylinder(c, x, y, 1.5, 0, 0.16, ['#1a2b35', '#304b5a', '#0b141a'], '#0f1c24', rgba(C.azure, 0.5));
    cylinder(c, x, y, 1.15, 0.16, 0.34, ['#182832', '#37545f', '#0a1216'], '#0a151b', rgba(C.azure, 0.7));
    cylinder(c, x, y, 0.8, 0.34, 0.5, ['#213541', '#446472', '#0d171d'], '#02090d', rgba(C.azure, 0.9));
    // Jádro: nejjasnější místo na celém plánu.
    const [cx, cy] = iso(x, y, ORB), [bx, by] = iso(x, y, 0.5), R = 30;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createLinearGradient(0, by, 0, by - 190);
    g.addColorStop(0, rgba(C.azure, 0.5)); g.addColorStop(1, rgba(C.azure, 0));
    c.fillStyle = g;
    c.filter = `blur(${10 * scale}px)`;
    c.beginPath(); c.ellipse(bx, by, 40, 16, 0, 0, Math.PI); c.lineTo(bx - 34, by - 190); c.lineTo(bx + 34, by - 190); c.closePath(); c.fill();
    c.filter = 'none';
    for (const [q, r, z] of [[0, 1.15, 0.8], [1, 1.5, 0.5], [2, 1.9, 0.24]] as const) for (let j = 0; j < 3; j++) ellipse(c, x, y, z, r, null, rgba(C.azure, 0.75 - q * 0.15), 2.4 - q * 0.4, q + (j * Math.PI * 2) / 3, q + (j * Math.PI * 2) / 3 + 1.3);
    drawGlow(c, C.azure, cx, cy, 150, 0.55); drawGlow(c, C.azure, cx, cy, 70, 0.8); drawGlow(c, C.ice, cx, cy, 34, 1);
    c.restore();
    c.strokeStyle = rgba(C.ice, 0.9); c.lineWidth = 1.3;
    c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
    for (const q of [0.3, 0.72]) { c.beginPath(); c.ellipse(cx, cy, q * R, R, 0, 0, 7); c.stroke(); }
    for (const q of [-0.5, 0, 0.5]) { const w = Math.sqrt(1 - q * q) * R; c.beginPath(); c.ellipse(cx, cy + q * R, w, w * 0.34, 0, 0, 7); c.stroke(); }
  });
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; LAMPS.push({ x: x + Math.cos(a) * 3.1, y: y + Math.sin(a) * 3.1, z: 0, color: C.azure, r: 8, a: 0.6 }); }
}
