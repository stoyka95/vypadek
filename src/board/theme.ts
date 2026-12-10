import { kindOfZone, KINDS } from '../engine/content';
import type { FieldType, MapNode } from '../engine/types';

/** Barvy a piktogramy společné pro plán i panely. */
export const C = { void: '#010304', azure: '#63d2ff', phosphor: '#5dffa6', danger: '#ff4a4a', ice: '#dff5ff', gold: '#ffd36a' };
/** Barvy operátorů: nesmí se plést s barvami dat, energie ani nebezpečí. */
export const PLAYER_COLORS = ['#ffe14d', '#ff5fae', '#f2fbff', '#a6ff4a'];
export const PLAYER_SIDES = [4, 3, 6, 24];
export const TYPE_COLOR: Record<FieldType, string> = {
  start: C.ice, corridor: '#86a9ba', junction: C.ice, power: C.phosphor, terminal: '#5bbcff',
  fragment: '#a8ecff', interference: C.danger, dock: '#2fe6cf', vault: '#ffffff', tube: '#b8d4ff', core: C.azure,
};
/** Krátké popisky polí na plánu. Rozcestí, chodba, start a Jádro mají vlastní značení. */
export const CAPTION: Partial<Record<FieldType, string>> = { power: 'Energie', fragment: 'Data', interference: 'Rušení', dock: 'Dok', terminal: 'Terminál', vault: 'Trezor: 2 data', tube: 'Potrubí' };
export const captionOf = (n: MapNode, type: FieldType) => (type === 'fragment' ? KINDS[kindOfZone(n.zone)].name : CAPTION[type]);
export const colorOf = (n: MapNode, type: FieldType = n.type) => (type === 'fragment' || type === 'vault' ? KINDS[kindOfZone(n.zone)].color : TYPE_COLOR[type]);

/** Smíchá dvě barvy (hex). */
export function mix(a: string, b: string, t: number): string {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const f = (s: number) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return `#${((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0')}`;
}
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
/** Deterministická náhoda pro výzdobu, aby stanice vypadala pokaždé stejně. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const SHAPES = {
  photo: 'M-1-1h2v2h-2zM-.8-.8v1.1l.5-.5.4.4.3-.3.4.4v-1.1zM.2-.5a.16.16 0 1 0 .3 0 .16.16 0 1 0-.3 0',
  wave: 'M-1-.4h.45l.55-.55v1.900l-.55-.55h-.45zM.25-.5q.5.5 0 1l.2.16q.65-.66 0-1.320zM.6-.8q.75.8 0 1.600l.18.16q.95-.96 0-1.920z',
  vial: 'M-.4-1h.8v.2h-.12v.55l.65 1a.17.17 0 0 1-.14.25h-1.580a.17.17 0 0 1-.14-.25l.65-1v-.55h-.12zM-.36.25h.72l-.18-.3v-.75h-.36v.75z',
};
/** Piktogram podle druhu dat. */
export const KIND_SIGN = ['photo', 'wave', 'vial'] as const;
type IconName = keyof typeof SHAPES | 'bolt' | 'gem' | 'warn' | 'gear' | 'screen' | 'home' | 'drop' | 'lock' | 'open';
/** Plochý piktogram s tmavým obrysem, r je poloviční výška. */
export function icon(c: CanvasRenderingContext2D, name: IconName, x: number, y: number, r: number, col: string, ink = '#06121a', shadow = true) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const path = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? c.lineTo(p[i], p[i + 1]) : c.moveTo(p[i], p[i + 1])); };
  const solid = () => { if (shadow) { c.strokeStyle = ink === '#ffffff' ? '#1c0405' : ink; c.lineWidth = 0.34; c.stroke(); } c.fillStyle = col; c.fill(); };
  switch (name) {
    case 'photo': case 'wave': case 'vial': { const p = new Path2D(SHAPES[name]); if (shadow) { c.strokeStyle = ink; c.lineWidth = 0.3; c.stroke(p); } c.fillStyle = col; c.fill(p, 'evenodd'); break; }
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
