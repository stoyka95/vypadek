import { useMemo } from 'react';
import { chooseCommand } from '../engine/bots';
import { CARDS, CONTRACT } from '../engine/content';
import { apply, fieldType, load, MODULES, totalRounds } from '../engine/engine';
import { distances, NODES } from '../engine/map';
import type { Command, GameState } from '../engine/types';
import { useGame } from '../game/game';
import { endNames, explore, FIELD, fields, plural, reach } from './text';

const toCore = distances(() => false);

/** Co hráči rádce doporučuje udělat teď, a proč. Doporučení počítá stejně jako chytrý bot. */
export interface Advice { command: Command; text: string }

export const same = (a: Command | undefined, b: Command) => !!a && JSON.stringify(a) === JSON.stringify(b);

/** Na co se soustředit v tomto úseku hry. */
export function goal(s: GameState): string {
  const p = s.players[s.current], n = load(p), d = toCore[p.node], left = totalRounds(s) - s.round + 1;
  if (n && left <= 4) return `Hra končí za ${left} ${plural(left, 'kolo', 'kola', 'kol')}. Spěchej s daty do Jádra, zbývá ${fields(d)}.`;
  if (n >= 3) return `Vezeš data: ${n}. Dones je do Jádra, zbývá ${fields(d)}.`;
  if (p.energy >= 14) return 'Energie máš dost, utrácej ji: za pole navíc, šachtu nebo nákup v doku.';
  if (n) return `Vezeš data: ${n}. Další leží v archivu, body za ně dostaneš v Jádru.`;
  return 'Cíl jsou data. Leží v archivech; hlavní chodbou jdi jen pro energii.';
}

function outcome(s: GameState, c: Command): string {
  const me = s.current, r = apply(s, c), p = r.state.players[me];
  if (r.events.some(e => e.e === 'uploaded')) return 'dojdeš do Jádra a nahraješ data';
  if (r.events.some(e => e.e === 'fragment')) return 'vezmeš data';
  if (r.state.phase === 'vault') return 'dojdeš k trezoru';
  if (r.events.some(e => e.e === 'tube')) return 'proletíš potrubím dál';
  if (r.events.some(e => e.e === 'crate')) return 'sebereš zásilku s kartou';
  if (r.state.phase === 'branch') return 'dojdeš na rozcestí a vybereš si cestu';
  if (r.state.phase === 'duel') return 'potkáš soupeře a můžeš ho vyzvat';
  return `skončíš na poli ${FIELD[fieldType(s, p.node)].name.toLowerCase()}`;
}

/** Proč tentokrát ne do archivu, i když jsou cílem data. */
function detour(s: GameState): string {
  const to = NODES[s.players[s.current].node].next.find(id => NODES[id].route === 'archive');
  return to ? ` Archiv teď ne: ${outcome(s, { t: 'chooseBranch', to })}.` : '';
}

export function advise(s: GameState): Advice | null {
  if (s.phase === 'over' || s.phase === 'terminal') return null;
  const c = chooseCommand(s, 'smart');
  switch (c.t) {
    case 'rollDice': return { command: c, text: goal(s) };
    case 'playCard': return { command: c, text: `Zahraj kartu ${CARDS[c.card].name}${c.target === undefined ? '' : ` na hráče ${s.players[c.target].name}`}, teď se vyplatí.` };
    case 'overclock': return { command: c, text: 'Přetaktuj a ujdi o pole víc, skončíš na lepším místě.' };
    case 'assignDice': return { command: c, text: `Vyber pohyb ${s.dice![c.move]}: ${outcome(s, c)}.` };
    case 'chooseBranch': { const n = NODES[c.to]; return { command: c, text: `Jdi ${n.route === 'archive' ? 'do archivu' : n.route === 'shaft' ? 'šachtou' : 'hlavní chodbou'}: ${outcome(s, c)}.${n.route === 'main' ? detour(s) : ''}` }; }
    case 'hackShaft': return { command: c, text: 'Odemkni šachtu, zkrátí ti cestu k Jádru.' };
    case 'resolveInterference': return { command: c, text: c.way === 'pay' ? 'Oprav to, energie máš dost.' : c.way === 'push' ? 'Protlač se, čas je teď dražší než jedna data.' : 'Počkej, energii budeš potřebovat jinde.' };
    case 'vault': return { command: c, text: c.take === 2 ? 'Riskni oba kusy, šance je 4 ze 6.' : c.take ? 'Vezmi jeden potichu, poplach by tě teď zdržel.' : 'Nech ho být, energii teď potřebuješ jinde.' };
    case 'buyModule': return { command: c, text: `Kup vylepšení ${MODULES[c.module].name.toLowerCase()}, platí do konce hry.` };
    case 'buyCard': return { command: c, text: 'Kup kartu, energie máš dost.' };
    case 'duel': return { command: c, text: `${s.players[s.duel!].name}: ${c.go ? (c.stake ? `vsaď ${c.stake} data, výhra je pravděpodobnější.` : 'zkus duel o energii.') : 'duel se teď nevyplatí.'}` };
    case 'swapContract': return { command: c, text: `Vyměň zakázku ${CONTRACT[c.id].title}, tahle ti nejde.` };
    case 'endTurn': return { command: c, text: 'Nic dalšího tu nezískáš, ukonči tah.' };
    default: return null;
  }
}
export function useAdvice(s: GameState): Advice | null {
  const g = useGame(), on = g.settings.advisor && g.canAct;
  return useMemo(() => (on ? advise(s) : null), [s, on]);
}

/** Kde tah skončí s danou kostkou. */
export const landing = (s: GameState, die: number, energy: number): string => endNames(s, reach(s, die, energy).ends);
/** Kde tah skončí po vstupu do větve; `cost` je cena za vstup (odemčení nebo mýtné). */
export const landingVia = (s: GameState, node: string, cost: number): string => endNames(s, explore(s, node, s.steps - 1, s.players[s.current].energy - cost).ends);
