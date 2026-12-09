import { kindOfZone, KINDS } from '../engine/content';
import { NODES } from '../engine/map';
import type { FieldType, MapNode } from '../engine/types';
import { C, Ctx, drawGlow, proj as iso, Pt, rgba, TILT, U } from './iso';

/** Pole na plánu: každý druh má vlastní obrys, barvu i piktogram, aby nešlo jen o barvu. */
export const PAD_Z = 0.11;
export const TYPE_COLOR: Record<FieldType, string> = {
  start: C.ice, corridor: '#86a9ba', junction: C.ice, power: C.phosphor, terminal: C.azure,
  fragment: '#a8ecff', interference: C.danger, dock: '#4fe0d0', core: C.azure,
};
/** Krátké popisky polí na plánu. Rozcestí, chodba, start a Jádro mají vlastní značení. */
export const CAPTION: Partial<Record<FieldType, string>> = { power: 'Energie', fragment: 'Data', interference: 'Rušení', dock: 'Dok', terminal: 'Terminál' };
export const colorOf = (n: MapNode, type: FieldType = n.type) => (type === 'fragment' ? KINDS[kindOfZone(n.zone)].color : TYPE_COLOR[type]);

/** Smíchá dvě barvy (hex). */
export function mix(a: string, b: string, t: number): string {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const f = (s: number) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return `#${((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0')}`;
}

const round = (rx: number, ry: number): Pt[] => Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * Math.PI * 2) * rx, Math.sin((i / 40) * Math.PI * 2) * ry]);
/** Obrysy v pixelech světa kolem středu pole. */
const SHAPE: Record<FieldType, Pt[]> = {
  corridor: round(17, 8.5),
  power: round(32, 16),
  terminal: [[-29, -15], [29, -15], [33, -11], [33, 11], [29, 15], [-29, 15], [-33, 11], [-33, -11]],
  fragment: [[0, -22], [43, 0], [0, 22], [-43, 0]],
  interference: [[-6, -17], [6, -17], [34, 10], [30, 14], [-30, 14], [-34, 10]],
  dock: [[-19, -17], [19, -17], [37, 0], [19, 17], [-19, 17], [-37, 0]],
  junction: [[-19, -22], [19, -22], [48, -9], [48, 9], [19, 22], [-19, 22], [-48, 9], [-48, -9]],
  start: round(46, 23),
  core: round(48, 24),
};
const FACE: Record<FieldType, number> = { corridor: 0.16, power: 0.34, terminal: 0.32, fragment: 0.72, interference: 0.24, dock: 0.36, junction: 0.1, start: 0.28, core: 0.5 };

function trace(c: Ctx, pts: Pt[], x: number, y: number, k = 1) {
  c.beginPath();
  pts.forEach(([a, b], i) => (i ? c.lineTo(x + a * k, y + b * k) : c.moveTo(x + a * k, y + b * k)));
  c.closePath();
}

/** Deska pole i s piktogramem. */
export function drawPad(c: Ctx, n: MapNode, type: FieldType = n.type) {
  const col = colorOf(n, type), shape = SHAPE[type], quiet = type === 'corridor';
  const [x, y] = iso(n.x, n.y, PAD_Z), h = quiet ? 3 : 7;
  c.save();
  c.globalAlpha = 0.55; c.fillStyle = '#000'; trace(c, shape, x, y + h + 5, 1.1); c.fill();
  c.globalAlpha = 1;
  if (!quiet) { c.globalCompositeOperation = 'lighter'; drawGlow(c, col, x, y + 4, 64, type === 'fragment' ? 0.5 : type === 'interference' ? 0.1 : 0.2, 36); c.globalCompositeOperation = 'source-over'; }
  for (let i = h; i > 0; i--) { trace(c, shape, x, y + i); c.fillStyle = mix('#05090c', col, i === h ? 0.5 : 0.2); c.fill(); }
  trace(c, shape, x, y); c.fillStyle = '#0c181f'; c.fill();
  const g = c.createLinearGradient(0, y - 22, 0, y + 22);
  g.addColorStop(0, rgba(col, FACE[type] * 1.25)); g.addColorStop(1, rgba(col, FACE[type] * 0.75));
  c.fillStyle = g; c.fill();
  c.strokeStyle = quiet ? rgba(col, 0.55) : type === 'interference' ? rgba(col, 0.65) : col; c.lineWidth = quiet ? 1.2 : 2; c.stroke();
  if (!quiet) { trace(c, shape, x, y, 0.84); c.strokeStyle = rgba(col, 0.3); c.lineWidth = 1; c.stroke(); }
  if (type === 'junction') exits(c, n, x, y);
  c.restore();
  const sign = SIGN[type];
  if (!sign) return;
  if (type === 'fragment') { c.save(); c.globalCompositeOperation = 'lighter'; drawGlow(c, col, x, y - 14, 40, 0.5); c.restore(); }
  icon(c, sign.name, x, y + sign.dy, sign.r, type === 'fragment' ? col : type === 'interference' ? '#d63c3a' : mix(col, '#ffffff', 0.45), type === 'interference' ? '#ffffff' : '#06121a');
}

/** Šipky na rozcestí: barva prozradí, kam která větev vede. */
function exits(c: Ctx, n: MapNode, x: number, y: number) {
  for (const id of n.next) {
    const m = NODES[id], col = m.route === 'shaft' ? '#ffd36a' : m.route === 'archive' ? KINDS[kindOfZone(m.zone)].color : C.phosphor;
    const a = Math.atan2(m.y - n.y, m.x - n.x);
    c.save();
    c.transform(U, U * TILT, -U, U * TILT, x, y);
    c.rotate(a);
    c.beginPath(); c.moveTo(0.16, -0.09); c.lineTo(0.38, -0.09); c.lineTo(0.38, -0.25); c.lineTo(0.72, 0); c.lineTo(0.38, 0.25); c.lineTo(0.38, 0.09); c.lineTo(0.16, 0.09); c.closePath();
    c.strokeStyle = '#05101a'; c.lineWidth = 0.08; c.stroke(); c.fillStyle = col; c.fill();
    c.restore();
  }
}

type IconName = 'bolt' | 'gem' | 'warn' | 'gear' | 'screen' | 'home' | 'drop' | 'lock' | 'open';
const SIGN: Partial<Record<FieldType, { name: IconName; dy: number; r: number }>> = {
  power: { name: 'bolt', dy: -9, r: 16 }, terminal: { name: 'screen', dy: -9, r: 14 }, fragment: { name: 'gem', dy: -19, r: 22 },
  interference: { name: 'warn', dy: -7, r: 12.5 }, dock: { name: 'gear', dy: -9, r: 14 }, start: { name: 'home', dy: -8, r: 15 }, core: { name: 'drop', dy: -10, r: 17 },
};

/** Plochý piktogram s tmavým obrysem, r je poloviční výška. */
export function icon(c: Ctx, name: IconName, x: number, y: number, r: number, col: string, ink = '#06121a', shadow = true) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const path = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? c.lineTo(p[i], p[i + 1]) : c.moveTo(p[i], p[i + 1])); };
  const solid = () => { if (shadow) { c.strokeStyle = ink === '#ffffff' ? '#1c0405' : ink; c.lineWidth = 0.34; c.stroke(); } c.fillStyle = col; c.fill(); };
  switch (name) {
    case 'bolt': path(0.22, -1, -0.66, 0.16, -0.08, 0.16, -0.24, 1, 0.66, -0.26, 0.08, -0.26, 0.46, -1); c.closePath(); solid(); break;
    case 'gem': {
      path(0, -1, 0.68, -0.08, 0, 1, -0.68, -0.08); c.closePath();
      c.strokeStyle = ink; c.lineWidth = 0.3; c.stroke(); c.fillStyle = col; c.fill();
      const face = (f: string, ...p: number[]) => { path(...p); c.closePath(); c.fillStyle = f; c.fill(); };
      face('rgba(255,255,255,.55)', 0, -1, 0, 0.14, -0.68, -0.08); face('rgba(255,255,255,.2)', 0, -1, 0.68, -0.08, 0, 0.14);
      face('rgba(0,0,0,.12)', -0.68, -0.08, 0, 0.14, 0, 1); face('rgba(0,0,0,.36)', 0.68, -0.08, 0, 0.14, 0, 1);
      path(0, -1, 0.68, -0.08, 0, 1, -0.68, -0.08); c.closePath(); c.strokeStyle = '#ffffff'; c.lineWidth = 0.07; c.stroke();
      break;
    }
    case 'warn':
      path(0, -0.95, 1, 0.8, -1, 0.8); c.closePath();
      c.strokeStyle = '#1c0405'; c.lineWidth = 0.46; c.stroke(); c.strokeStyle = col; c.lineWidth = 0.2; c.stroke(); c.fillStyle = col; c.fill();
      c.fillStyle = ink; c.fillRect(-0.13, -0.34, 0.26, 0.62); c.beginPath(); c.arc(0, 0.54, 0.16, 0, 7); c.fill();
      break;
    case 'gear': {
      c.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; for (const [q, R] of [[-0.24, 0.72], [-0.16, 1.02], [0.16, 1.02], [0.24, 0.72]]) c.lineTo(Math.cos(a + q) * R, Math.sin(a + q) * R); }
      c.closePath(); solid();
      c.fillStyle = ink; c.beginPath(); c.arc(0, 0, 0.34, 0, 7); c.fill();
      break;
    }
    case 'screen':
      c.beginPath(); c.rect(-1.1, -0.95, 2.2, 1.5); c.rect(-0.5, 0.75, 1, 0.22); solid();
      c.fillStyle = ink; c.fillRect(-0.9, -0.76, 1.8, 1.12);
      c.strokeStyle = col; c.lineWidth = 0.19; path(-0.62, -0.5, -0.28, -0.2, -0.62, 0.1); c.stroke(); path(0, 0.1, 0.55, 0.1); c.stroke();
      break;
    case 'home': path(0, -0.95, 1.05, 0, 0.7, 0, 0.7, 0.85, -0.7, 0.85, -0.7, 0, -1.05, 0); c.closePath(); solid(); c.fillStyle = ink; c.fillRect(-0.22, 0.2, 0.44, 0.65); break;
    case 'drop': path(-0.24, -1, 0.24, -1, 0.24, -0.2, 0.72, -0.2, 0, 0.52, -0.72, -0.2, -0.24, -0.2); c.closePath(); solid(); c.beginPath(); c.rect(-0.95, 0.66, 1.9, 0.26); solid(); break;
    case 'lock': case 'open':
      c.lineWidth = 0.28; c.strokeStyle = col; c.lineCap = 'butt';
      c.beginPath(); if (name === 'lock') { c.moveTo(-0.46, -0.05); c.arc(0, -0.4, 0.46, Math.PI, 0); c.lineTo(0.46, -0.05); } else { c.moveTo(0.46, -0.05); c.arc(0.02, -0.5, 0.46, 0, -Math.PI * 0.85, true); } c.stroke();
      c.fillStyle = col; c.fillRect(-0.76, -0.1, 1.52, 1.04); c.fillStyle = ink; c.fillRect(-0.12, 0.18, 0.24, 0.44);
      break;
  }
  c.restore();
}
