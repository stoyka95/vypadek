import { fieldType, RULES, stepsFor } from '../engine/engine';
import { MAP, NODES, SHAFTS } from '../engine/map';
import type { Control, FieldType, GameState } from '../engine/types';

export const FIELD: Record<FieldType, { name: string; desc: string }> = {
  start: { name: 'Nouzová kabina', desc: 'Odtud všichni vyrážejí.' },
  corridor: { name: 'Chodba', desc: 'Nic se neděje. Zatím.' },
  junction: { name: 'Rozcestí', desc: 'Vybíráš větev: chodba, archiv, nebo šachta.' },
  power: { name: 'Napájecí uzel', desc: `+${RULES.power} energie.` },
  terminal: { name: 'Terminál', desc: 'Záznam s volbou A nebo B.' },
  fragment: { name: 'Datový fragment', desc: '+1 fragment, tedy bod na konci.' },
  interference: { name: 'Rušení', desc: 'Zaplatíš 1 energii, nebo příští tah stojíš.' },
  dock: { name: 'Servisní dok', desc: `Modul za ${RULES.dockCost} energie.` },
  core: { name: 'Jádro', desc: `Cíl. Body za pořadí: ${RULES.rank.join(', ')}.` },
};
export const CONTROL: Record<Control, string> = { human: 'Člověk', easy: 'Bot snadný', normal: 'Bot normální', smart: 'Bot chytrý' };
export const ROUTE = { main: ['Hlavní chodba', 'Napájecí uzly, žádné rušení'], archive: ['Archivní křídlo', 'Datové fragmenty a rušení'], shaft: ['Šachta', 'Nejkratší cesta'] } as const;

export function plural(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}
export const fields = (n: number) => `${n} ${plural(n, 'pole', 'pole', 'polí')}`;

/** Kam se dá dojít s danou kostkou, včetně všech větví, na které hráč má. */
export function reach(s: GameState, die: number, energyGain: number): { nodes: string[]; ends: string[] } {
  const p = s.players[s.current], nodes = new Set<string>(), ends = new Set<string>();
  const energy = p.energy + energyGain;
  const go = (id: string, left: number) => {
    if (left === 0 || id === MAP.core) { ends.add(id); return; }
    for (const n of NODES[id].next) {
      const x = NODES[n].shaft;
      if (x && !NODES[id].shaft) {
        const owner = s.owners[x];
        if (owner === undefined ? energy < SHAFTS[x].cost : owner !== p.id && energy < RULES.toll) continue;
      }
      nodes.add(n);
      go(n, left - 1);
    }
  };
  const steps = stepsFor(p, die);
  if (steps > 0) go(p.node, steps);
  ends.forEach(e => nodes.delete(e));
  return { nodes: [...nodes], ends: [...ends] };
}
export const fieldAt = (s: GameState | null, id: string) => FIELD[s ? fieldType(s, id) : NODES[id].type];
