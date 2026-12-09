import { MAIN_ROUTE, MAP, NODES, SHAFTS, SHAFT_AT } from './map';
import { rollInt } from './rng';
import { TERMINALS } from './terminals';
import type { Command, EnergyReason, FieldType, GameEvent, GameOptions, GameState, ModuleId, Player, Result } from './types';

export const RULES = { startEnergy: [2, 3, 3, 4], power: 3, toll: 1, dockCost: 3, rank: [5, 3, 1, 0], energyPerPoint: 4 };
export const MODULES: Record<ModuleId, { name: string; desc: string }> = {
  servo: { name: 'Servopohon', desc: '+1 k pohybu' },
  shield: { name: 'Stínění', desc: 'rušení na tebe neplatí' },
  converter: { name: 'Konvertor', desc: '+1 energie z uzlů' },
};

type Draft = { -readonly [K in keyof GameState]: GameState[K] } & { players: Player[] };

export function createGame(o: GameOptions): GameState {
  if (o.players.length < 2 || o.players.length > 4) throw new Error('Hra je pro 2 až 4 hráče.');
  return {
    seed: o.seed, rng: o.seed | 0, current: 0, round: 1, phase: 'roll', dice: null, moveDie: null, steps: 0,
    owners: {}, arrivals: [], finalRound: false, overseer: o.overseer ? { node: MAP.start, dark: [] } : null,
    players: o.players.map((p, id) => ({
      id, name: p.name, control: p.control, node: MAP.start, energy: RULES.startEnergy[id], fragments: 0,
      module: null, stalled: false, boost: 0, hacks: 0, tolls: 0,
    })),
  };
}

/** Typ pole po započtení polí, která zhasl Správce. */
export function fieldType(s: GameState, id: string): FieldType {
  return s.overseer?.dark.includes(id) ? 'interference' : NODES[id].type;
}

export const energyFromDie = (d: number) => Math.ceil(d / 2);

/** Kroky, které hráč ujde s danou kostkou. */
export function stepsFor(p: Player, die: number): number {
  return p.stalled ? 0 : die + (p.module === 'servo' ? 1 : 0) + p.boost;
}

/** Větve dostupné z rozcestí (zamčená šachta mezi nimi není, dokud ji někdo nehackne). */
export function branches(s: GameState): string[] {
  const p = s.players[s.current];
  return NODES[p.node].next.filter(n => {
    const x = NODES[n].shaft;
    if (!x) return true;
    const owner = s.owners[x];
    return owner !== undefined && (owner === p.id || p.energy >= RULES.toll);
  });
}

export function canHack(s: GameState): string | null {
  if (s.phase !== 'branch' && s.phase !== 'action') return null;
  const p = s.players[s.current];
  const x = SHAFT_AT[p.node];
  return x && s.owners[x.id] === undefined && p.energy >= x.cost ? x.id : null;
}

export function legalCommands(s: GameState): Command[] {
  const p = s.players[s.current];
  const out: Command[] = [];
  switch (s.phase) {
    case 'roll': return [{ t: 'rollDice' }];
    case 'assign':
      out.push({ t: 'assignDice', move: 0 });
      if (s.dice![0] !== s.dice![1]) out.push({ t: 'assignDice', move: 1 });
      return out;
    case 'branch': branches(s).forEach(to => out.push({ t: 'chooseBranch', to })); break;
    case 'terminal': {
      const t = TERMINALS[NODES[p.node].terminal!];
      for (const option of ['A', 'B'] as const) if (p.energy + (t[option].effect.energy ?? 0) >= 0) out.push({ t: 'resolveTerminal', option });
      return out;
    }
    case 'interference': return [{ t: 'resolveInterference', pay: true }, { t: 'resolveInterference', pay: false }];
    case 'action':
      if (fieldType(s, p.node) === 'dock' && p.energy >= RULES.dockCost)
        for (const m of Object.keys(MODULES) as ModuleId[]) if (m !== p.module) out.push({ t: 'buyModule', module: m });
      out.push({ t: 'endTurn' });
      break;
    case 'over': return [];
  }
  const x = canHack(s);
  if (x) out.push({ t: 'hackShaft', shaft: x });
  return out;
}

const key = (c: Command) => Object.values(c).join('|');
export function isLegal(s: GameState, c: Command): boolean {
  if (c.t === 'assignDice') return s.phase === 'assign' && (c.move === 0 || c.move === 1);
  return legalCommands(s).some(l => key(l) === key(c));
}

export function apply(state: GameState, c: Command): Result {
  if (!isLegal(state, c)) throw new Error(`Nepovolený příkaz ${JSON.stringify(c)} ve fázi ${state.phase}.`);
  const s: Draft = { ...state, players: state.players.map(p => ({ ...p })) };
  const ev: GameEvent[] = [];
  const p = s.players[s.current];

  switch (c.t) {
    case 'rollDice': {
      const [a, r1] = rollInt(s.rng, 6);
      const [b, r2] = rollInt(r1, 6);
      s.rng = r2; s.dice = [a, b]; s.phase = 'assign';
      ev.push({ e: 'diceRolled', player: p.id, dice: [a, b] });
      break;
    }
    case 'assignDice': {
      const energy = energyFromDie(s.dice![1 - c.move]);
      const stalled = p.stalled;
      s.moveDie = c.move;
      s.steps = stepsFor(p, s.dice![c.move]);
      if (stalled) p.stalled = false; else p.boost = 0;
      ev.push({ e: 'diceAssigned', player: p.id, move: c.move, steps: s.steps, energy, stalled });
      gain(p, energy, 'dice', ev);
      if (stalled) s.phase = 'action'; else walk(s, p, ev);
      break;
    }
    case 'chooseBranch': step(s, p, c.to, ev); walk(s, p, ev); break;
    case 'hackShaft': {
      const x = SHAFTS[c.shaft];
      p.energy -= x.cost; p.hacks++;
      s.owners = { ...s.owners, [x.id]: p.id };
      ev.push({ e: 'shaftHacked', player: p.id, shaft: x.id, cost: x.cost });
      break;
    }
    case 'resolveTerminal': {
      const tid = NODES[p.node].terminal!;
      const fx = TERMINALS[tid][c.option].effect;
      ev.push({ e: 'terminalResolved', player: p.id, terminal: tid, option: c.option });
      if (fx.energy) gain(p, fx.energy, 'terminal', ev);
      if (fx.fragments) { p.fragments += fx.fragments; ev.push({ e: 'fragment', player: p.id, delta: fx.fragments, node: p.node }); }
      if (fx.boost) { p.boost += fx.boost; ev.push({ e: 'boost', player: p.id, delta: fx.boost }); }
      if (fx.stall) { p.stalled = true; ev.push({ e: 'stall', player: p.id }); }
      if (fx.others) for (const o of s.players) if (o !== p && o.energy > 0 && o.node !== MAP.core) gain(o, Math.max(-o.energy, fx.others), 'sabotage', ev);
      s.phase = 'action';
      break;
    }
    case 'resolveInterference':
      if (c.pay) gain(p, -1, 'interference', ev); else { p.stalled = true; ev.push({ e: 'stall', player: p.id }); }
      ev.push({ e: 'interference', player: p.id, node: p.node, result: c.pay ? 'paid' : 'stalled' });
      s.phase = 'action';
      break;
    case 'buyModule':
      p.energy -= RULES.dockCost; p.module = c.module;
      ev.push({ e: 'moduleBought', player: p.id, module: c.module, node: p.node });
      break;
    case 'endTurn': endTurn(s, ev); break;
  }
  return { state: s, events: ev };
}

function gain(p: Player, delta: number, why: EnergyReason, ev: GameEvent[]) {
  p.energy += delta;
  ev.push({ e: 'energy', player: p.id, delta, why });
}

function step(s: Draft, p: Player, to: string, ev: GameEvent[]) {
  const from = p.node;
  const x = NODES[to].shaft;
  if (x && !NODES[from].shaft) {
    const owner = s.owners[x];
    if (owner !== p.id) {
      p.energy -= RULES.toll;
      s.players[owner].energy += RULES.toll;
      s.players[owner].tolls += RULES.toll;
      ev.push({ e: 'tollPaid', player: p.id, owner, shaft: x });
    }
  }
  p.node = to;
  s.steps--;
  ev.push({ e: 'moved', player: p.id, from, to });
}

/** Jde rovně, dokud jsou kroky; na rozcestí se zastaví a čeká na volbu. */
function walk(s: Draft, p: Player, ev: GameEvent[]) {
  while (s.steps > 0 && p.node !== MAP.core) {
    const next = NODES[p.node].next;
    if (next.length > 1) {
      s.phase = 'branch';
      ev.push({ e: 'junction', player: p.id, node: p.node, steps: s.steps });
      return;
    }
    step(s, p, next[0], ev);
  }
  s.steps = 0;
  s.phase = 'action';
  land(s, p, ev);
}

function land(s: Draft, p: Player, ev: GameEvent[]) {
  switch (fieldType(s, p.node)) {
    case 'power': gain(p, RULES.power + (p.module === 'converter' ? 1 : 0), 'power', ev); break;
    case 'fragment': p.fragments++; ev.push({ e: 'fragment', player: p.id, delta: 1, node: p.node }); break;
    case 'terminal': s.phase = 'terminal'; ev.push({ e: 'terminalOpened', player: p.id, terminal: NODES[p.node].terminal! }); break;
    case 'interference':
      if (p.module === 'shield') ev.push({ e: 'interference', player: p.id, node: p.node, result: 'shielded' });
      else if (p.energy > 0) { s.phase = 'interference'; ev.push({ e: 'interference', player: p.id, node: p.node, result: 'prompt' }); }
      else { p.stalled = true; ev.push({ e: 'interference', player: p.id, node: p.node, result: 'stalled' }, { e: 'stall', player: p.id }); }
      break;
    case 'core':
      s.arrivals = [...s.arrivals, p.id];
      ev.push({ e: 'arrived', player: p.id, rank: s.arrivals.length });
      if (!s.finalRound) { s.finalRound = true; ev.push({ e: 'finalRound' }); }
      break;
  }
}

function endTurn(s: Draft, ev: GameEvent[]) {
  s.dice = null; s.moveDie = null; s.steps = 0;
  if (s.current === s.players.length - 1) {
    if (s.finalRound) { s.phase = 'over'; ev.push({ e: 'gameOver' }); return; }
    if (s.overseer) moveOverseer(s, ev);
    s.round++;
    s.current = 0;
  } else s.current++;
  s.phase = 'roll';
  ev.push({ e: 'turnStarted', player: s.players[s.current].id, round: s.round });
}

function moveOverseer(s: Draft, ev: GameEvent[]) {
  const [n, r] = rollInt(s.rng, 3);
  s.rng = r;
  const at = MAIN_ROUTE.indexOf(s.overseer!.node);
  const path = MAIN_ROUTE.slice(at + 1, Math.min(at + 1 + n, MAIN_ROUTE.length - 1));
  if (!path.length) return;
  const darkened = path.filter(id => NODES[id].type !== 'junction');
  s.overseer = { node: path[path.length - 1], dark: [...s.overseer!.dark, ...darkened] };
  ev.push({ e: 'overseerMoved', path, darkened });
}

export interface Score { player: number; fragments: number; rank: number; energy: number; total: number; arrival: number }
export function scores(s: GameState): Score[] {
  return s.players.map(p => {
    const arrival = s.arrivals.indexOf(p.id);
    const rank = arrival < 0 ? 0 : RULES.rank[arrival];
    const energy = Math.floor(p.energy / RULES.energyPerPoint);
    return { player: p.id, fragments: p.fragments, rank, energy, total: p.fragments + rank + energy, arrival };
  });
}
/** Konečné pořadí: body, pak fragmenty, dřívější příchod a zbylá energie. */
export function ranking(s: GameState): Score[] {
  const a = (x: Score) => (x.arrival < 0 ? 99 : x.arrival);
  return scores(s).sort((x, y) => y.total - x.total || y.fragments - x.fragments || a(x) - a(y) || s.players[y.player].energy - s.players[x.player].energy || x.player - y.player);
}
