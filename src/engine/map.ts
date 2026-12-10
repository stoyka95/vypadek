import raw from '../data/station.json';
import type { MapNode, StationMap } from './types';

export const MAP = raw as unknown as StationMap;
export const NODES: Record<string, MapNode> = Object.fromEntries(MAP.nodes.map(n => [n.id, n]));
export const SHAFTS = Object.fromEntries(MAP.shafts.map(s => [s.id, s]));
export const CRATE_SPOTS = MAP.nodes.filter(n => ['corridor', 'power', 'fragment', 'terminal', 'dock', 'vault'].includes(n.type)).map(n => n.id);
export const SHAFT_AT = Object.fromEntries(MAP.shafts.map(s => [s.junction, s]));

/** Počet kroků do Jádra nejkratší cestou; `open` říká, které šachty lze započítat. */
export function distances(open: (shaft: string) => boolean): Record<string, number> {
  const memo: Record<string, number> = {};
  const walk = (id: string): number => {
    if (memo[id] !== undefined) return memo[id];
    if (id === MAP.core) return (memo[id] = 0);
    const here = NODES[id];
    let best = Infinity;
    for (const n of here.next) {
      const to = NODES[n];
      if (to.shaft && !here.shaft && !open(to.shaft)) continue;
      best = Math.min(best, 1 + walk(n));
    }
    return (memo[id] = best);
  };
  MAP.nodes.forEach(n => walk(n.id));
  return memo;
}

/** Trasa od startu k Jádru jen po hlavní chodbě (po ní jde Správce). */
export const MAIN_ROUTE: string[] = (() => {
  const out = [MAP.start];
  while (out[out.length - 1] !== MAP.core) out.push(NODES[out[out.length - 1]].next[0]);
  return out;
})();
