import raw from '../data/station.json';

/** Půdorys stanice v mřížce s Jádrem v počátku: u doprava dolů, v doleva dolů. Rozměry musí sedět se scripts/gen-map.mjs. */
export const TURN = raw.turn;
const cos = Math.cos(TURN), sin = Math.sin(TURN), CU = 8.75, CV = 8.4;
export const WIDE = 2.4;
/** Z mřížky do světa. */
export const at = (u: number, v: number): [number, number] => [u * cos - v * sin, u * sin + v * cos];
const g = (u: number, v: number): [number, number] => [u - CU, v - CV];

/** Deska podlahy: obdélník a výška. */
export interface Slab { u0: number; u1: number; v0: number; v1: number; h: number }
const slab = (u0: number, u1: number, v0: number, v1: number, h: number): Slab => ({ u0: u0 - CU, u1: u1 - CU, v0: v0 - CV, v1: v1 - CV, h });
/** Sály 1 až 3. `along` je směr chůze, `p(f, s)` místo v sálu: f po délce, s napříč (1 chodba, -1 archiv). `sign` je strana se zdí, na které visí cedule. */
export interface Hall extends Slab { along: 'u' | 'v'; p: (f: number, s: number) => [number, number]; sign: 'u' | 'v'; doors: [number, number][] }
export const HALLS: Hall[] = [
  { ...slab(-3.6, 3.6, -0.2, 11.8, 1.5), along: 'v', sign: 'u', p: (f, s) => g(-s * WIDE, 10.6 - f * 9.6), doors: [g(0, 11.8), g(0, -0.2)] },
  { ...slab(3.9, 15.7, -5.5, 1.7, 1), along: 'u', sign: 'v', p: (f, s) => g(5.1 + f * 9.4, -1.9 - s * WIDE), doors: [g(3.9, -1.9), g(15.7, -1.9)] },
  { ...slab(13.9, 21.1, 2.1, 14.7, 0.5), along: 'v', sign: 'u', p: (f, s) => g(17.5 + s * WIDE, 3.3 + f * 10.2), doors: [g(17.5, 2.1), g(17.5, 14.7)] },
];
/** Spojovací plošiny mezi sály. */
export const LANDINGS: Slab[] = [slab(-1.3, 3.3, -3.2, -0.6, 1.25), slab(16.2, 18.8, -3.2, 1.6, 0.75), slab(7.4, 18.8, 15.1, 17.7, 0)];
/** Rampy: odkud, kam a v jakých výškách. */
export const RAMPS: { a: [number, number, number]; b: [number, number, number] }[] = [
  [[0, 12.6, 1.7], [0, 11.8, 1.5]], [[0, -0.2, 1.5], [0, -0.6, 1.25]], [[3.3, -1.9, 1.25], [3.9, -1.9, 1]], [[15.7, -1.9, 1], [16.2, -1.9, 0.75]],
  [[17.5, 1.6, 0.75], [17.5, 2.1, 0.5]], [[17.5, 14.7, 0.5], [17.5, 15.1, 0]], [[8.75, 15.1, 0], [8.75, 12.6, 0]],
].map(([a, b]) => ({ a: [...g(a[0], a[1]), a[2]], b: [...g(b[0], b[1]), b[2]] }));
/** Podnos, na který padají kostky. */
export const TRAY_AT = at(...g(3.9, 17.4));
