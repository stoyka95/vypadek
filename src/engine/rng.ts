/** mulberry32: jeden krok vrátí číslo v [0,1) a nový stav generátoru. */
export function nextRandom(s: number): [number, number] {
  const state = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, state];
}
export function rollInt(s: number, sides: number): [number, number] {
  const [r, n] = nextRandom(s);
  return [1 + Math.floor(r * sides), n];
}
