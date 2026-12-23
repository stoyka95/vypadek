import { CONTRACT } from './content';
import { apply, cardCommands, duelWon, hackCost, haulValue, legalCommands, load, missionStep, RULES, totalRounds } from './engine';
import { distances, MAP } from './map';
import { nextRandom, rollInt } from './rng';
import type { BotLevel, Command, GameState, ModuleId, PerkId, Player } from './types';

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
export const TUNE: Record<number, Style> = {};
/** Povaha bota podle schopnosti: co má rád a jak moc riskuje. */
export const PERSONA: Record<PerkId, { name: string; desc: string; nerve: number; style: Style }> = {
  courier: { name: 'spěchá', desc: 'žene se k Jádru a neotálí', nerve: 0, style: { ...WEIGHTS, step: 7.8 } },
  fixer: { name: 'opatrný', desc: 'šetří energii a neriskuje', nerve: -0.2, style: { ...WEIGHTS, energy: 10 } },
  scout: { name: 'zvědavý', desc: 'jde po zakázkách a případech', nerve: 0.05, style: { ...WEIGHTS, contract: 1 } },
  guard: { name: 'rváč', desc: 'vyhledává duely a rád sází', nerve: 0.25, style: { ...WEIGHTS, energy: 8.4 } },
};
const persona = (p: Player) => (p.control !== 'human' && p.perk ? PERSONA[p.perk] : null);
const styleOf = (s: GameState, me: number): Style => TUNE[me] ?? persona(s.players[me])?.style ?? WEIGHTS;
const VALUE: Record<ModuleId, number> = { servo: 150, shield: 70, converter: 80, grip: 130 };

/** Odhad, kolik bodů z pozice hráče nakonec bude. */
export function evaluate(s: GameState, me: number, W: Style = styleOf(s, me)): number {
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
  const m = missionStep(s);
  if (m) v += (m.points * 0.45 * s.mission.have[me]) / m.need;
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
    if (c.t === 'buyCard' || c.t === 'swapContract') continue;
    if ((c.t === 'duel' && c.go) || (c.t === 'vault' && c.take === 2)) { out.push({ first: first ?? c, state: s, v: gamble(s, c, me, W) }); continue; }
    if (c.t === 'playCard' && c.card !== 'key' && c.card !== 'charge') continue;
    if (c.t === 'endTurn') out.push({ first: first ?? c, state: s, v: evaluate(s, me, W) });
    else plans(apply(s, c).state, me, W, first ?? c, out);
  }
  return out;
}

/** Semínko, po kterém padnou kostky `a` a `b`. Bot tak zkouší možné výsledky, aniž by viděl ten skutečný. */
const loaded = new Map<string, number>();
function seedFor(a: number, b: number): number {
  for (let x = loaded.size * 40 + 1; loaded.size < 36; x++) {
    const [p, r] = rollInt(x, 6), k = `${p}${rollInt(r, 6)[0]}`;
    if (!loaded.has(k)) loaded.set(k, x);
  }
  return loaded.get(`${a}${b}`)!;
}
/** Cena sázky: průměr dobrého a špatného konce. Kdo prohrává, riskuje raději, kdo vede, míň. */
function gamble(s: GameState, c: Command, me: number, W: Style): number {
  const p = s.players[me], q = s.duel === null ? null : s.players[s.duel];
  let chance = 1 - RULES.alarm / 6;
  if (q) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (duelWon(p, q, a, b)) n++; chance = n / 36; }
  const end = (rng: number) => evaluate(apply({ ...s, rng }, c).state, me, W);
  const good = end(seedFor(6, 1)), bad = end(seedFor(1, 6)), rest = s.players.filter(x => x.id !== me).map(x => x.score);
  const mood = p.score < Math.min(...rest) ? 0.12 : p.score > Math.max(...rest) ? -0.12 : 0, nerve = persona(p)?.nerve ?? 0;
  return chance * good + (1 - chance) * bad + (mood + nerve) * Math.sqrt(chance * (1 - chance)) * Math.abs(good - bad);
}

/** Zakázky, které se při běžné hře samy nesplní. */
const STUCK = new Set(['duel', 'tube', 'hack', 'module', 'clock', 'repair', 'vault', 'crate', 'card', 'shaft']);
function swapPlan(s: GameState, me: number): Command | null {
  const p = s.players[me];
  if (p.energy < 8 || (s.round - 1) % s.shiftLen < 4) return null;
  const c = p.contracts.find(x => x.have === 0 && STUCK.has(x.id));
  return c ? legalCommands(s).find(x => x.t === 'swapContract' && x.id === c.id) ?? null : null;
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

/** Jak často se bot splete a o kolik bodů horší tah ještě vezme. */
const SLIP: Record<Exclude<BotLevel, 'smart'>, [number, number]> = { easy: [0.7, 160], normal: [0.45, 90] };

export function chooseCommand(s: GameState, level: BotLevel): Command {
  const legal = legalCommands(s);
  if (legal.length === 1) return legal[0];
  const me = s.current;
  // Náhoda bota nesmí hýbat generátorem hry, jinak by se měnily hody.
  const [roll] = nextRandom((s.rng ^ (s.round * 7919 + me * 104729 + s.phase.length * 31 + s.players[me].energy * 13)) | 0);
  if (s.phase === 'roll') return cardPlan(s, me) ?? swapPlan(s, me) ?? { t: 'rollDice' };
  const W = styleOf(s, me);
  if (s.phase === 'action') { const c = cardPlan(s, me); if (c) return c; }
  const all = plans(s, me, W).sort((a, b) => b.v - a.v);
  // Slabý hod: zkusí přehodit.
  if (s.phase === 'assign' && all[0].v < evaluate(s, me, W) + 60) { const c = cardCommands(s).find(x => x.t === 'playCard' && x.card === 'reroll'); if (c) return c; }
  if (all[0].first.t === 'endTurn' && s.players[me].energy >= RULES.cardCost + 6) { const c = legal.find(x => x.t === 'buyCard'); if (c) return c; }
  if (level === 'smart') return all[0].first;
  // Slabší bot se plete: vezme jednu z dalších možností. Lehký častěji a hůř než normální.
  const [often, slack] = SLIP[level], others = all.filter(x => x.v > all[0].v - slack);
  return roll < often ? others[Math.floor((roll / often) * others.length)].first : all[0].first;
}
