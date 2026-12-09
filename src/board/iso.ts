/** Izometrie 2:1. Jednotka mřížky má na šířku 2·U a na výšku U pixelů světa. */
export const U = 44;
export type Pt = [number, number];
export const iso = (x: number, y: number, z = 0): Pt => [(x - y) * U, ((x + y) * U) / 2 - z * U];

/** Hranice světa v pixelech (stanice i s okolím). */
export const WORLD = { x: -17.6 * U, y: 0.8 * U, w: 37.2 * U, h: 19.4 * U };

export const C = {
  void: '#010304', azure: '#63d2ff', phosphor: '#6dffb0', danger: '#ff4242', ice: '#dff5ff',
  steel: '#16242e', floor: '#0b151c', floorHi: '#13222c', line: '#2b4a5a', dim: '#7f9aa8',
};
/** Barvy operátorů: odlišné i tvarem trupu, červená je vyhrazená nebezpečí. */
export const PLAYER_COLORS = ['#ffc24a', '#c79bff', '#f2fbff', '#ff86d3'];
export const PLAYER_SIDES = [4, 3, 6, 20];

export type Ctx = CanvasRenderingContext2D;

export function poly(c: Ctx, pts: Pt[], fill?: string | CanvasGradient | null, stroke?: string | null, lw = 1) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

export interface Faces { top: string; left: string; right: string; edge?: string }
/** Kvádr: viditelná je horní stěna, stěna k +y (vlevo dole) a k +x (vpravo dole). */
export function box(c: Ctx, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, f: Faces) {
  poly(c, [iso(x0, y1, z0), iso(x1, y1, z0), iso(x1, y1, z1), iso(x0, y1, z1)], f.left);
  poly(c, [iso(x1, y0, z0), iso(x1, y1, z0), iso(x1, y1, z1), iso(x1, y0, z1)], f.right);
  poly(c, [iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)], f.top, f.edge, 1);
}
export function cbox(c: Ctx, x: number, y: number, w: number, d: number, z: number, h: number, f: Faces) {
  box(c, x - w / 2, y - d / 2, x + w / 2, y + d / 2, z, z + h, f);
}

export function ellipse(c: Ctx, x: number, y: number, z: number, r: number, fill?: string | CanvasGradient | null, stroke?: string | null, lw = 1, a0 = 0, a1 = Math.PI * 2) {
  const [px, py] = iso(x, y, z);
  c.beginPath();
  c.ellipse(px, py, r * U * Math.SQRT2, (r * U * Math.SQRT2) / 2, 0, a0, a1);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
export function cylinder(c: Ctx, x: number, y: number, r: number, z0: number, z1: number, side: [string, string, string], top: string, edge?: string) {
  const [bx, by] = iso(x, y, z0);
  const [tx, ty] = iso(x, y, z1);
  const rx = r * U * Math.SQRT2, ry = rx / 2;
  const g = c.createLinearGradient(bx - rx, 0, bx + rx, 0);
  g.addColorStop(0, side[0]); g.addColorStop(0.35, side[1]); g.addColorStop(1, side[2]);
  c.beginPath();
  c.ellipse(bx, by, rx, ry, 0, 0, Math.PI);
  c.lineTo(tx - rx, ty);
  c.ellipse(tx, ty, rx, ry, 0, Math.PI, 0, true);
  c.closePath();
  c.fillStyle = g; c.fill();
  ellipse(c, x, y, z1, r, top, edge, 1);
}

/** Kreslí v rovině podlahy: uvnitř platí jednotky mřížky se středem v (x, y). */
export function onFloor(c: Ctx, x: number, y: number, z: number, draw: () => void) {
  const [px, py] = iso(x, y, z);
  c.save();
  c.transform(U, U / 2, -U, U / 2, px, py);
  draw();
  c.restore();
}
/** Kreslí na stěnu podél osy x ('x') nebo y ('y'); svislá osa míří dolů. */
export function onWall(c: Ctx, axis: 'x' | 'y', x: number, y: number, z: number, draw: () => void) {
  const [px, py] = iso(x, y, z);
  c.save();
  if (axis === 'x') c.transform(U, U / 2, 0, U, px, py); else c.transform(U, -U / 2, 0, U, px, py);
  draw();
  c.restore();
}

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

const sprites = new Map<string, HTMLCanvasElement>();
/** Měkká světelná skvrna; předkreslená, aby záře nic nestála. */
export function glow(color: string): HTMLCanvasElement {
  let s = sprites.get(color);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = 128;
    const c = s.getContext('2d')!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, rgba(color, 1)); g.addColorStop(0.18, rgba(color, 0.55));
    g.addColorStop(0.45, rgba(color, 0.16)); g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    sprites.set(color, s);
  }
  return s;
}
export function drawGlow(c: Ctx, color: string, x: number, y: number, rx: number, alpha: number, ry = rx) {
  if (alpha <= 0.003) return;
  c.globalAlpha = Math.min(1, alpha);
  c.drawImage(glow(color), x - rx, y - ry, rx * 2, ry * 2);
  c.globalAlpha = 1;
}

/** Deterministická náhoda pro výzdobu, aby stanice vypadala pokaždé stejně. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
