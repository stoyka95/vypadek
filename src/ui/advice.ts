import { useMemo } from 'react';
import { ADVISOR, chooseCommand } from '../engine/bots';
import { CARDS } from '../engine/content';
import { apply, fieldType, load, MODULES, totalRounds } from '../engine/engine';
import { distances, NODES } from '../engine/map';
import type { Command, GameState } from '../engine/types';
import { useGame } from '../game/game';
import { FIELD, fields, plural, reach } from './text';

const toCore = distances(() => false);

/** Co hráči rádce doporučuje udělat teď, a proč. Doporučení počítá stejně jako chytrý bot. */
export interface Advice { command: Command; text: string }

export const same = (a: Command | undefined, b: Command) => !!a && JSON.stringify(a) === JSON.stringify(b);

/** Na co se soustředit v tomto úseku hry. */
export function goal(s: GameState): string {
  const p = s.players[s.current], n = load(p), d = toCore[p.node], left = totalRounds(s) - s.round + 1;
  if (n && left <= 4) return `Hra končí za ${left} ${plural(left, 'kolo', 'kola', 'kol')}. Spěchej s daty do Jádra, zbývá ${fields(d)}.`;
  if (n >= 3) return `Vezeš data: ${n}. Dones je do Jádra, zbývá ${fields(d)}.`;
  if (p.energy >= 14) return 'Máš hodně energie a sama o sobě nic nevyhraje. Utrácej ji: přetaktuj, odemkni šachtu, kupuj v doku.';
  if (n) return `Vezeš data: ${n}. Seber další v archivu, body dostaneš v Jádru.`;
  return 'Jdi pro data. Leží jen v archivech, na hlavní chodbě nejsou.';
}

function outcome(s: GameState, c: Command): string {
  const me = s.current, r = apply(s, c), p = r.state.players[me];
  if (r.events.some(e => e.e === 'uploaded')) return 'dojdeš do Jádra a nahraješ data';
  if (r.events.some(e => e.e === 'fragment')) return 'vezmeš data';
  if (r.events.some(e => e.e === 'crate')) return 'sebereš zásilku s kartou';
  if (r.state.phase === 'branch') return 'dojdeš na rozcestí a vybereš si cestu';
  if (r.state.phase === 'duel') return 'potkáš soupeře a můžeš ho vyzvat';
  return `skončíš na poli ${FIELD[fieldType(s, p.node)].name.toLowerCase()}`;
}

export function advise(s: GameState): Advice | null {
  if (s.phase === 'over' || s.phase === 'terminal') return null;
  const c = chooseCommand(s, 'smart', ADVISOR);
  switch (c.t) {
    case 'rollDice': return { command: c, text: goal(s) };
    case 'playCard': return { command: c, text: `Zahraj kartu ${CARDS[c.card].name}${c.target === undefined ? '' : ` na hráče ${s.players[c.target].name}`}: ${CARDS[c.card].desc}.` };
    case 'overclock': return { command: c, text: 'Přetaktuj, o pole dál je to výhodnější.' };
    case 'assignDice': return { command: c, text: `Vyber pohyb ${s.dice![c.move]}: ${outcome(s, c)}.` };
    case 'chooseBranch': { const n = NODES[c.to]; return { command: c, text: `Jdi ${n.route === 'archive' ? 'do archivu' : n.route === 'shaft' ? 'šachtou' : 'hlavní chodbou'}: ${outcome(s, c)}.` }; }
    case 'hackShaft': return { command: c, text: 'Odemkni šachtu, zkrátí ti cestu k Jádru.' };
    case 'resolveInterference': return { command: c, text: c.pay ? 'Zaplať, jinak příští tah stojíš.' : 'Počkej a ušetři energii.' };
    case 'buyModule': return { command: c, text: `Kup modul ${MODULES[c.module].name.toLowerCase()}, platí do konce hry.` };
    case 'buyCard': return { command: c, text: 'Kup kartu, energie máš dost.' };
    case 'duel': return { command: c, text: c.go ? 'Vyzvi ho, remíza bývá tvoje.' : 'Nech ho být, duel se teď nevyplatí.' };
    case 'endTurn': return { command: c, text: 'Nic dalšího tu nezískáš, ukonči tah.' };
    default: return null;
  }
}
export function useAdvice(s: GameState): Advice | null {
  const g = useGame(), on = g.settings.advisor && g.canAct;
  return useMemo(() => (on ? advise(s) : null), [s, on]);
}

/** Názvy polí, na kterých může hráč skončit s danou kostkou (víc jich je kvůli rozcestí). */
export function landing(s: GameState, die: number, energy: number): string {
  const ends = reach(s, die, energy).ends.map(id => (id === 'CORE' ? 'Jádro' : FIELD[fieldType(s, id)].name));
  const uniq = [...new Set(ends)];
  return uniq.length > 2 ? 'za rozcestím, vybereš si' : uniq.join(' nebo ');
}
