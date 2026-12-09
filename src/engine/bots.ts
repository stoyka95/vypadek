import { apply, legalCommands, RULES } from './engine';
import { distances, MAP, SHAFTS } from './map';
import { nextRandom } from './rng';
import type { BotLevel, Command, GameState } from './types';

const distCache = new Map<string, Record<string, number>>();
function dist(open: string[]) {
  const key = open.join();
  let d = distCache.get(key);
  if (!d) distCache.set(key, (d = distances(x => open.includes(x))));
  return d;
}
const closed = dist([]);

export const WEIGHTS = { step: 0.25, energy: 0.25, behind: 0.25 };
const SMART = { step: 0.35, energy: 0.25, behind: 0.35 };
export const TUNE: Record<number, typeof WEIGHTS> = {};
/** Odhad, kolik bodů z pozice hráče nakonec bude. */
export function evaluate(s: GameState, me: number): number {
  const p = s.players[me];
  const W = TUNE[me] ?? WEIGHTS;
  if (s.phase === 'over') return p.fragments + Math.floor(p.energy / RULES.energyPerPoint) + (RULES.rank[s.arrivals.indexOf(me)] ?? 0);
  const reach = MAP.shafts
    .filter(x => s.owners[x.id] === me || p.energy >= (s.owners[x.id] === undefined ? x.cost : RULES.toll))
    .map(x => x.id);
  const toCore = (q: number) => closed[s.players[q].node];
  const d = dist(reach)[p.node];
  let v = p.fragments + p.energy * W.energy;
  const at = s.arrivals.indexOf(me);
  if (at >= 0) return v + RULES.rank[at] + 40 * W.step;
  v += (40 - d) * W.step + p.boost * W.step * 0.9;
  if (p.stalled) v -= 1.1;
  if (p.module) v += Math.min(1.6, d * (p.module === 'servo' ? 0.09 : 0.06));
  v -= s.players.filter(q => q.id !== me && toCore(q.id) < d).length * W.behind;
  for (const [x, o] of Object.entries(s.owners)) {
    // Vlastní šachta se vyplatí tím víc, čím víc soupeřů k ní teprve dojde.
    if (o === me) v += s.players.filter(q => q.id !== me && toCore(q.id) >= closed[SHAFTS[x].junction]).length * 0.35;
  }
  return s.finalRound ? v - 1 : v;
}

interface Plan { first: Command; state: GameState; v: number }
/** Všechny způsoby, jak dohrát vlastní tah od tohoto stavu. */
function plans(s: GameState, me: number, first: Command | null = null, out: Plan[] = []): Plan[] {
  for (const c of legalCommands(s)) {
    if (c.t === 'endTurn') out.push({ first: first ?? c, state: s, v: evaluate(s, me) });
    else plans(apply(s, c).state, me, first ?? c, out);
  }
  return out;
}

/** Průměr přes všech 21 hodů, kdyby byl hráč znovu na tahu. */
function expectedNext(s: GameState, me: number): number {
  // Kdo už je v cíli, další tah nemá; přičteme hodnotu běžného tahu, aby se stavy daly porovnat.
  if (s.arrivals.includes(me) || s.finalRound) return evaluate(s, me) + 2.5;
  let sum = 0;
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) {
    const t: GameState = { ...s, dice: [a, b], moveDie: null, steps: 0, phase: 'assign' };
    sum += Math.max(...plans(t, me).map(x => x.v)) * (a === b ? 1 : 2);
  }
  return sum / 36;
}

export function chooseCommand(s: GameState, level: BotLevel): Command {
  const legal = legalCommands(s);
  if (legal.length === 1) return legal[0];
  const me = s.current;
  if (level === 'easy') {
    // Náhoda bota nesmí hýbat generátorem hry, jinak by se měnily hody.
    const p = s.players[me];
    const [r] = nextRandom((s.rng ^ (s.round * 7919 + me * 104729 + s.phase.length * 31 + p.energy * 13)) | 0);
    return legal[Math.floor(r * legal.length)];
  }
  if (TUNE[me] === undefined && level === 'smart') TUNE[me] = SMART;
  const all = plans(s, me).sort((a, b) => b.v - a.v);
  if (level === 'normal') return all[0].first;
  const top = all.slice(0, 6).map(o => ({ ...o, v: expectedNext(o.state, me) }));
  return top.sort((a, b) => b.v - a.v)[0].first;
}
