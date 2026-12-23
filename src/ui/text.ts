import { fieldType, hackCost, RULES, stepsFor } from '../engine/engine';
import { KINDS, kindOfZone } from '../engine/content';
import { MAP, NODES } from '../engine/map';
import type { Control, FieldType, GameState, ModuleId, Player } from '../engine/types';

/** Jméno, ikona a smysl každého pole. Stejné texty má legenda, nápověda nad plánem i pravidla. */
/** Vylepšení na tlačítko v doku, kam se celý popis nevejde. */
export const MODULE_SHORT: Record<ModuleId, string> = { servo: '+1 k pohybu', shield: 'bez rušení', converter: '+2 energie z uzlů', grip: 'data i cestou' };
export const FIELD: Record<FieldType, { name: string; icon: string; desc: string }> = {
  fragment: { name: 'Data', icon: 'photo', desc: `Fotka, reproduktor nebo baňka. V Jádru ${RULES.data} bodů za kus.` },
  core: { name: 'Jádro', icon: 'core', desc: `Cíl cesty: nahraješ data a ${RULES.descent} bodů navíc.` },
  power: { name: 'Energie', icon: 'bolt', desc: `Dobije ti ${RULES.power} energie.` },
  terminal: { name: 'Terminál', icon: 'screen', desc: 'Záznam, vybereš odpověď A, nebo B.' },
  dock: { name: 'Dok', icon: 'cog', desc: 'Nákup vylepšení a karet za energii.' },
  interference: { name: 'Rušení', icon: 'noise', desc: `Oprav za ${RULES.noise} energie, počkej jeden tah, nebo se protlač a ztrať 1 data.` },
  vault: { name: 'Trezor', icon: 'vault', desc: `Vezmi 1 data za ${RULES.vault[1]} energie, nebo riskni 2 za ${RULES.vault[2]}. Kdo přijde dřív, ten ho vybere.` },
  tube: { name: 'Potrubí', icon: 'tube', desc: `Vystřelí tě o ${RULES.tube} pole dopředu.` },
  junction: { name: 'Rozcestí', icon: 'fork', desc: 'Vybíráš cestu: chodba, archiv, šachta.' },
  corridor: { name: 'Chodba', icon: 'dots', desc: `+${RULES.explore} bodů za průzkum.` },
  start: { name: 'Start', icon: 'home', desc: 'Odtud se vyráží. Z Jádra se sem vracíš.' },
};
export const CONTROL: Record<Control, string> = { human: 'Člověk', easy: 'Bot snadný', normal: 'Bot normální', smart: 'Bot chytrý' };
export const ROUTE = {
  main: { name: 'Hlavní chodba', gives: 'Energie, žádná data', icon: 'bolt' },
  archive: { name: 'Archiv', gives: 'Data, ale i rušení', icon: 'photo' },
  shaft: { name: 'Šachta', gives: 'Zkratka', icon: 'lock' },
} as const;

export function plural(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}
export const fields = (n: number) => `${n} ${plural(n, 'pole', 'pole', 'polí')}`;
export const points = (n: number) => `${n.toLocaleString('cs-CZ')} ${plural(n, 'bod', 'body', 'bodů')}`;

/** Hráč, kterému se ukazují úkoly, náklad a karty: člověk na tahu, jinak první člověk. */
export const focus = (s: GameState): Player => {
  const now = s.players[s.current];
  return now.control === 'human' ? now : s.players.find(p => p.control === 'human') ?? now;
};
/** Hraje proti botům jediný člověk? Pak je to „ty“. */
export const solo = (s: GameState) => s.players.filter(p => p.control === 'human').length === 1;

/** Kam se dá dojít z pole, zbývá-li `left` kroků, včetně větví, na které hráč má. */
export function explore(s: GameState, from: string, left: number, energy: number): { nodes: string[]; ends: string[] } {
  const p = s.players[s.current], nodes = new Set<string>(), ends = new Set<string>();
  const go = (id: string, left: number) => {
    if (left === 0 || id === MAP.core) { ends.add(id); return; }
    for (const n of NODES[id].next) {
      const x = NODES[n].shaft;
      if (x && !NODES[id].shaft) {
        const owner = s.owners[x];
        if (owner === undefined ? energy < hackCost(s, x) : owner !== p.id && energy < RULES.toll) continue;
      }
      nodes.add(n);
      go(n, left - 1);
    }
  };
  go(from, left);
  ends.forEach(e => nodes.delete(e));
  return { nodes: [...nodes], ends: [...ends] };
}
/** Kam se dá dojít s danou kostkou. */
export function reach(s: GameState, die: number, energyGain: number): { nodes: string[]; ends: string[] } {
  const p = s.players[s.current], steps = stepsFor(p, die, s);
  return steps > 0 ? explore(s, p.node, steps, p.energy + energyGain) : { nodes: [], ends: [] };
}
/** Názvy polí, kde tah může skončit (víc jich je kvůli rozcestí). */
export function endNames(s: GameState, ends: string[]): string {
  const uniq = [...new Set(ends.map(id => FIELD[fieldType(s, id)].name))];
  return uniq.length > 2 ? 'podle cesty, kterou zvolíš' : uniq.join(' nebo ');
}
export const fieldAt = (s: GameState | null, id: string) => FIELD[s ? fieldType(s, id) : NODES[id].type];
export const kindAt = (id: string) => KINDS[kindOfZone(NODES[id].zone)];
