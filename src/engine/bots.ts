import { CONTRACT } from './content';
import { apply, cardCommands, hackCost, haulValue, legalCommands, load, RULES, totalRounds } from './engine';
import { distances, MAP } from './map';
import { nextRandom } from './rng';
import type { BotLevel, Command, GameState, ModuleId } from './types';

const distCache = new Map<string, Record<string, number>>();
function dist(open: string[]) {
  const key = open.join();
  let d = distCache.get(key);
  if (!d) distCache.set(key, (d = distances(x => open.includes(x))));
  return d;
}
const closed = dist([]);

export interface Style { step: number; data: number; energy: number; contract: number }
export const WEIGHTS: Style = { step: 7, data: 0.9, energy: 9, contract: 0.8 };
/** Rádce pro člověka: víc tlačí na data, energii nehromadí. V simulaci hraje stejně dobře. */
export const ADVISOR: Style = { step: 7, data: 1.4, energy: 3, contract: 0.8 };
export const TUNE: Record<number, Style> = {};
const VALUE: Record<ModuleId, number> = { servo: 150, shield: 70, converter: 80, grip: 130 };

/** Odhad, kolik bodů z pozice hráče nakonec bude. */
export function evaluate(s: GameState, me: number, W: Style = TUNE[me] ?? WEIGHTS): number {
  const p = s.players[me];
  if (s.phase === 'over') return p.score;
  const roundsLeft = totalRounds(s) - s.round + 1;
  const reach = MAP.shafts
    .filter(x => s.owners[x.id] === me || p.energy >= (s.owners[x.id] === undefined ? hackCost(s, x.id) : RULES.toll))
    .map(x => x.id);
  const d = dist(reach)[p.node];
  // Stihne ještě donést náklad do Jádra?
  const chance = Math.max(0.15, Math.min(1, (roundsLeft * 4.6) / Math.max(1, d)));
  let v = p.score + haulValue(s, p.cargo) * W.data * (0.55 + 0.4 * (1 - d / 40)) * chance + load(p) * 15;
  v += (40 - d) * W.step * chance + p.boost * W.step;
  v += Math.min(p.energy, 14) * W.energy + Math.max(0, p.energy - 14) * 3;
  v += Math.min(p.combo, RULES.comboMax) * 12 + p.cards.length * 35;
  for (const c of p.contracts) { const x = CONTRACT[c.id]; v += (x.points * W.contract * c.have) / x.need; }
  for (const m of p.modules) v += VALUE[m] * Math.min(1, roundsLeft / 20);
  if (p.stalled) v -= W.step * 4 + 10;
  for (const o of Object.values(s.owners)) if (o === me) v += 12 * (s.players.length - 1);
  return v;
}

interface Plan { first: Command; state: GameState; v: number }
/** Všechny způsoby, jak dohrát vlastní tah od tohoto stavu. */
function plans(s: GameState, me: number, W: Style, first: Command | null = null, out: Plan[] = []): Plan[] {
  for (const c of legalCommands(s)) {
    // Na náhodu se bot dívat nesmí: duel a přehození neodehrává dopředu.
    if ((c.t === 'duel' && c.go) || c.t === 'buyCard') continue;
    if (c.t === 'playCard' && c.card !== 'key' && c.card !== 'charge') continue;
    if (c.t === 'endTurn') out.push({ first: first ?? c, state: s, v: evaluate(s, me, W) });
    else {
      const bonus = c.t === 'duel' ? duelValue(s, me) : 0;
      const from = out.length;
      plans(apply(s, c).state, me, W, first ?? c, out);
      if (bonus) for (let i = from; i < out.length; i++) out[i].v += bonus;
    }
  }
  return out;
}

function duelValue(s: GameState, me: number): number {
  const q = s.players[s.duel!], mine = s.players[me];
  const gain = load(q) ? 75 : Math.min(2, q.energy) * 9;
  return 0.58 * (gain + RULES.duel) - 0.42 * (Math.min(2, mine.energy) * 9 + 30);
}

/** Karta, kterou se teď vyplatí zahrát, nebo null. */
function cardPlan(s: GameState, me: number): Command | null {
  const p = s.players[me], d = closed[p.node];
  const rivals = s.players.filter(q => q.id !== me).sort((a, b) => b.score + haulValue(s, b.cargo) - a.score - haulValue(s, a.cargo));
  for (const c of cardCommands(s)) {
    if (c.t !== 'playCard') continue;
    const full = p.cards.length >= RULES.hand;
    if (c.card === 'charge' && (p.energy <= 5 || full)) return c;
    if (c.card === 'magnet') return c;
    if (c.card === 'boost' && (load(p) >= 2 || full)) return c;
    if (c.card === 'backup' && load(p) >= 2 && (d > 10 || full)) return c;
    if (c.card === 'emp' && c.target === rivals[0].id && (rivals[0].energy >= 2 || full)) return c;
    if (c.card === 'swap' && d - closed[s.players[c.target!].node] >= 7) return c;
  }
  return null;
}

export function chooseCommand(s: GameState, level: BotLevel, style?: Style): Command {
  const legal = legalCommands(s);
  if (legal.length === 1) return legal[0];
  const me = s.current;
  // Náhoda bota nesmí hýbat generátorem hry, jinak by se měnily hody.
  const [roll] = nextRandom((s.rng ^ (s.round * 7919 + me * 104729 + s.phase.length * 31 + s.players[me].energy * 13)) | 0);
  if (level === 'easy') return legal[Math.floor(roll * legal.length)];
  if (s.phase === 'roll') return cardPlan(s, me) ?? { t: 'rollDice' };
  if (s.phase === 'duel') return { t: 'duel', go: duelValue(s, me) > 0 };
  const W = style ?? TUNE[me] ?? WEIGHTS;
  if (s.phase === 'action') { const c = cardPlan(s, me); if (c) return c; }
  const all = plans(s, me, W).sort((a, b) => b.v - a.v);
  // Slabý hod: zkusí přehodit.
  if (s.phase === 'assign' && all[0].v < evaluate(s, me, W) + 60) { const c = cardCommands(s).find(x => x.t === 'playCard' && x.card === 'reroll'); if (c) return c; }
  if (all[0].first.t === 'endTurn' && s.players[me].energy >= RULES.cardCost + 6) { const c = legal.find(x => x.t === 'buyCard'); if (c) return c; }
  if (level === 'smart') return all[0].first;
  // Normální bot se občas splete: vezme jednu z dalších dobrých možností.
  const others = all.filter(x => x.v > all[0].v - 90);
  return roll < 0.45 ? others[Math.floor((roll / 0.45) * others.length)].first : all[0].first;
}
