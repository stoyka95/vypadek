import { AWARDS, CARD_IDS, CONTRACT, CONTRACTS, EVENTS, kindOfZone, MISSION, MISSION_POINTS, MISSIONS, type AwardId, type CardId, type EventId, type Metric } from './content';
import { findDeck } from './finds';
import { CRATE_SPOTS, MAIN_ROUTE, MAP, NODES, SHAFTS, SHAFT_AT } from './map';
import { nextRandom, rollInt } from './rng';
import { TERMINALS, terminalFor } from './terminals';
import type { Command, EnergyReason, FieldType, GameEvent, GameOptions, GameState, ModuleId, PerkId, Player, Result, Source } from './types';

/** Verze pravidel v záznamu hry. Zvýšit při každé změně, po které by staré záznamy dopadly jinak. */
export const VERSION = 5;
export const SHIFTS = 3;
export const RULES = {
  startEnergy: [0, 3, 8, 12], power: 3, toll: 1, dockCost: 3, hand: 3, maxCrates: 3,
  data: 100, set: 200, descent: 150, first: 100, lastShift: 1.5,
  comboStep: 10, comboMax: 5, award: 200, duel: 50, crate: 20, explore: 20, repair: 30, leftData: 50, leftEnergy: 5, noise: 4, rest: 2, vault: [0, 2, 4], alarm: 2, bail: 4, swap: 2, tube: 3, clock: 3, clockMax: 2, cardCost: 4,
};
export const MODULES: Record<ModuleId, { name: string; desc: string }> = {
  servo: { name: 'Servopohon', desc: '+1 k pohybu' },
  shield: { name: 'Stínění', desc: 'rušení na tebe neplatí a remíza v duelu je tvoje' },
  converter: { name: 'Konvertor', desc: '+2 energie z uzlů' },
  grip: { name: 'Sběrač', desc: 'bere první datové pole, kterým projdeš' },
};

export const PERKS: Record<PerkId, { name: string; desc: string }> = {
  courier: { name: 'Kurýr', desc: 'se 3 a více daty má +1 k pohybu' },
  fixer: { name: 'Technik', desc: 'opravy, šachty i vylepšení má o 2 energie levnější' },
  scout: { name: 'Průzkumník', desc: 'za chodbu má trojnásobek bodů a nepřeruší mu sérii' },
  guard: { name: 'Strážce', desc: 'remíza v duelu je vždycky jeho' },
};

type Draft = { -readonly [K in keyof GameState]: GameState[K] } & { players: Player[] };

export function createGame(o: GameOptions): GameState {
  if (o.players.length < 2 || o.players.length > 4) throw new Error('Hra je pro 2 až 4 hráče.');
  const s: Draft = {
    seed: o.seed, rng: o.seed | 0, current: 0, round: 1, phase: 'roll', dice: null, moveDie: null, steps: 0,
    owners: {}, overseer: o.overseer ? { node: MAP.start, dark: [] } : null,
    shift: 1, shiftLen: o.shiftLen ?? 14, firstUpload: null, crates: [], cardUsed: false, grabbed: false, clocked: 0, duel: null, event: null, forecast: null, lastEvent: null, mission: openMission(o.seed, 1, o.players.length), emptied: [], found: [0, 0, 0], awards: [], history: [],
    players: o.players.map((p, id) => ({
      id, name: p.name, control: p.control, perk: p.perk ?? null, salt: Math.floor(nextRandom((o.seed ^ 0x51ed27) | 0)[0] * 14), swapped: false, node: MAP.start, energy: RULES.startEnergy[id], cargo: [0, 0, 0], score: 0,
      tally: { data: 0, descents: 0, contracts: 0, combo: 0, awards: 0, duels: 0, explore: 0, finish: 0 },
      modules: [], cards: [], stalled: false, boost: 0, combo: 0, lastField: 'start', descents: 0, tolls: 0, finds: [], contracts: [], deck: [], deckAt: 0, done: 0, bag: [], stats: {},
    })),
  };
  // Zakázky a zásilky mají vlastní losování, aby první hod zůstal tentýž jako seed.
  for (const p of s.players) {
    p.deck = shuffle(s, CONTRACTS.map(c => c.id));
    drawContract(p); drawContract(p);
  }
  s.awards = shuffle(s, Object.keys(AWARDS) as AwardId[]).slice(0, 2);
  for (let i = 0; i < 2; i++) dropCrate(s, []);
  return s;
}
/** Případ směny podle semínka hry; nelosuje se z kostek, aby je neposunul. */
function pickMission(seed: number, shift: number): string {
  const pool = MISSIONS.filter(m => m.shift === shift);
  return pool[Math.floor(nextRandom((seed ^ Math.imul(shift, 0x9e3779b1)) | 0)[0] * pool.length)].id;
}
const openMission = (seed: number, shift: number, players: number) => ({ id: pickMission(seed, shift), winners: [], have: Array.from({ length: players }, () => 0) });
/** Krok případu, o který se právě hraje; null, když je případ uzavřený. */
export function missionStep(s: GameState) {
  const m = MISSION[s.mission.id], i = s.mission.winners.length;
  return i < m.steps.length ? { ...m.steps[i], i, points: MISSION_POINTS[m.shift][i] } : null;
}
/** Hod z balíčku všech 36 dvojic. Nový se zamíchá, až když dojde. */
function drawDice(s: Draft, p: Player): [number, number] {
  const bag = p.bag.length ? p.bag : shuffle(s, Array.from({ length: 36 }, (_, i) => i));
  p.bag = bag.slice(1);
  // I hod z hotového balíčku posune náhodu, aby byl hranicí pro Zpět.
  s.rng = nextRandom(s.rng)[1];
  return [1 + Math.floor(bag[0] / 6), 1 + (bag[0] % 6)];
}
function pickInt(s: Draft, n: number): number { const [v, r] = rollInt(s.rng, n); s.rng = r; return v - 1; }
function shuffle<T>(s: Draft, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = pickInt(s, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const load = (p: Player) => p.cargo[0] + p.cargo[1] + p.cargo[2];
export const lastShift = (s: GameState) => s.shift === SHIFTS;
export const totalRounds = (s: GameState) => s.shiftLen * SHIFTS;
/** Kolik bodů by teď vyneslo nahrání nákladu. */
export function haulValue(s: GameState, cargo: readonly number[]): number {
  const n = cargo[0] + cargo[1] + cargo[2];
  return Math.round((n * RULES.data + Math.min(...cargo) * RULES.set) * (lastShift(s) ? RULES.lastShift : 1));
}
const discount = (s: GameState) => (s.event?.id === 'sale' ? 2 : 0);
export const hackCost = (s: GameState, shaft: string) => Math.max(1, SHAFTS[shaft].cost - discount(s) - (s.players[s.current].perk === 'fixer' ? 2 : 0));
/** Cena opravy rušení. */
export const noiseCost = (p: Player) => RULES.noise - (p.perk === 'fixer' ? 2 : 0);
export const moduleCost = (s: GameState) => Math.max(1, RULES.dockCost + s.players[s.current].modules.length - discount(s) - (s.players[s.current].perk === 'fixer' ? 2 : 0));
export const terminalAt = (p: Player) => terminalFor(NODES[p.node].terminal!, p.descents, p.salt);

/** Typ pole teď: Správce pole zhasíná, vybraný trezor je do konce směny jen chodba. */
export function fieldType(s: GameState, id: string): FieldType {
  return s.overseer?.dark.includes(id) ? 'interference' : s.emptied.includes(id) ? 'corridor' : NODES[id].type;
}

export const energyFromDie = (d: number) => Math.ceil(d / 2);

/** Kroky, které hráč ujde s danou kostkou. */
export function stepsFor(p: Player, die: number, s?: GameState): number {
  return p.stalled ? 0 : Math.max(1, die + (p.modules.includes('servo') ? 1 : 0) + (p.perk === 'courier' && load(p) >= 3 ? 1 : 0) + p.boost + (s?.event?.id === 'draft' ? 1 : 0));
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
  return x && s.owners[x.id] === undefined && p.energy >= hackCost(s, x.id) ? x.id : null;
}

/** Karty, které jde teď zahrát. Jedna za tah. */
export function cardCommands(s: GameState): Command[] {
  const p = s.players[s.current], out: Command[] = [];
  if (s.cardUsed) return out;
  const early = s.phase === 'roll', idle = early || s.phase === 'action';
  for (const card of new Set(p.cards)) {
    const add = (target?: number) => out.push(target === undefined ? { t: 'playCard', card } : { t: 'playCard', card, target });
    switch (card) {
      case 'charge': if (idle) add(); break;
      case 'boost': if (early && !p.stalled) add(); break;
      case 'reroll': if (s.phase === 'assign') add(); break;
      case 'key': if ((s.phase === 'branch' || s.phase === 'action') && SHAFT_AT[p.node] && s.owners[SHAFT_AT[p.node].id] === undefined) add(); break;
      case 'backup': if (idle && load(p)) add(); break;
      case 'magnet': if (idle && p.node !== MAP.start) add(); break;
      case 'emp': if (idle) s.players.forEach(q => q !== p && add(q.id)); break;
      case 'swap': if (early) s.players.forEach(q => q !== p && q.node !== p.node && q.node !== MAP.core && q.node !== MAP.start && add(q.id)); break;
    }
  }
  return out;
}

/** Sázky, na které teď hráč může soupeře vyzvat: 0 je o energii, jinak počet dat. */
export function stakes(s: GameState): number[] {
  const p = s.players[s.current], q = s.players[s.duel!], out = [0];
  // Kdo nic neveze, ručí za jedna data energií.
  const most = load(p) ? Math.min(3, load(p), load(q)) : load(q) && p.energy >= RULES.bail ? 1 : 0;
  for (let n = 1; n <= most; n++) out.push(n);
  return out;
}
/** Vyhraje vyzyvatel s těmito hody? Remíza je jeho, pokud soupeř není Strážce nebo nemá stínění navíc. */
export function duelWon(p: Player, q: Player, a: number, b: number): boolean {
  const grip = (x: Player) => (x.perk === 'guard' ? 2 : x.modules.includes('shield') ? 1 : 0);
  return a > b || (a === b && grip(p) >= grip(q));
}
function waysOut(p: Player): Command[] {
  const out: Command[] = [];
  if (p.energy >= noiseCost(p)) out.push({ t: 'resolveInterference', way: 'pay' });
  out.push({ t: 'resolveInterference', way: 'stay' });
  if (load(p)) out.push({ t: 'resolveInterference', way: 'push' });
  return out;
}
const swaps = (p: Player): Command[] => (p.swapped || p.energy < RULES.swap ? [] : p.contracts.map(c => ({ t: 'swapContract', id: c.id })));

export function legalCommands(s: GameState): Command[] {
  const p = s.players[s.current];
  const out: Command[] = [];
  switch (s.phase) {
    case 'roll': out.push({ t: 'rollDice' }, ...swaps(p)); break;
    case 'assign':
      out.push({ t: 'assignDice', move: 0 });
      if (s.dice![0] !== s.dice![1]) out.push({ t: 'assignDice', move: 1 });
      // Přetaktování: energie za krok navíc, aby šlo trefit přesné pole.
      if (!p.stalled && s.clocked < RULES.clockMax && p.energy >= RULES.clock) out.push({ t: 'overclock' });
      break;
    case 'branch': branches(s).forEach(to => out.push({ t: 'chooseBranch', to })); break;
    case 'terminal': {
      const t = TERMINALS[terminalAt(p)];
      for (const option of ['A', 'B'] as const) if (p.energy + (t[option].effect.energy ?? 0) >= 0) out.push({ t: 'resolveTerminal', option });
      return out;
    }
    case 'interference': return waysOut(p);
    case 'vault': return ([2, 1, 0] as const).filter(n => p.energy >= RULES.vault[n]).map(take => ({ t: 'vault', take }));
    case 'duel': return [...stakes(s).map(stake => ({ t: 'duel', go: true, stake }) as const), { t: 'duel', go: false }];
    case 'action':
      if (fieldType(s, p.node) === 'dock' && p.energy >= moduleCost(s))
        for (const m of Object.keys(MODULES) as ModuleId[]) if (!p.modules.includes(m)) out.push({ t: 'buyModule', module: m });
      if (fieldType(s, p.node) === 'dock' && p.energy >= RULES.cardCost && p.cards.length < RULES.hand) out.push({ t: 'buyCard' });
      out.push({ t: 'endTurn' }, ...swaps(p));
      break;
    case 'over': return [];
  }
  const x = canHack(s);
  if (x) out.push({ t: 'hackShaft', shaft: x });
  return [...out, ...cardCommands(s)];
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
      const dice = drawDice(s, p);
      s.dice = dice; s.phase = 'assign';
      ev.push({ e: 'diceRolled', player: p.id, dice });
      break;
    }
    case 'assignDice': {
      const energy = energyFromDie(s.dice![1 - c.move]);
      const stalled = p.stalled;
      s.moveDie = c.move;
      s.steps = stepsFor(p, s.dice![c.move], s);
      if (stalled) p.stalled = false; else p.boost = 0;
      ev.push({ e: 'diceAssigned', player: p.id, move: c.move, steps: s.steps, energy, stalled });
      gain(p, energy, 'dice', ev);
      if (stalled) s.phase = 'action'; else walk(s, p, ev);
      break;
    }
    case 'chooseBranch': step(s, p, c.to, ev); walk(s, p, ev); break;
    case 'hackShaft': {
      const x = SHAFTS[c.shaft];
      const cost = hackCost(s, x.id);
      p.energy -= cost;
      s.owners = { ...s.owners, [x.id]: p.id };
      ev.push({ e: 'shaftHacked', player: p.id, shaft: x.id, cost });
      bump(s, p, 'hack', 1, ev);
      break;
    }
    case 'resolveTerminal': {
      const tid = terminalAt(p);
      const fx = TERMINALS[tid][c.option].effect;
      ev.push({ e: 'terminalResolved', player: p.id, terminal: tid, option: c.option });
      if (fx.energy) gain(p, fx.energy, 'terminal', ev);
      if (fx.fragments) takeData(s, p, fx.fragments, p.node, ev);
      if (fx.boost) { p.boost += fx.boost; ev.push({ e: 'boost', player: p.id, delta: fx.boost }); }
      if (fx.stall) { p.stalled = true; ev.push({ e: 'stall', player: p.id }); }
      if (fx.points) award(p, fx.points, 'explore', 'terminál', ev);
      if (fx.card) { const card = CARD_IDS[pickInt(s, CARD_IDS.length)]; ev.push({ e: 'cardGift', player: p.id, card: giveCard(p, card) ? card : null }); }
      if (fx.others) for (const o of s.players) if (o !== p && o.energy > 0) gain(o, Math.max(-o.energy, fx.others), 'sabotage', ev);
      bump(s, p, 'terminal', 1, ev);
      s.phase = 'action';
      break;
    }
    case 'resolveInterference':
      if (c.way === 'pay') { gain(p, -noiseCost(p), 'interference', ev); award(p, RULES.repair, 'explore', 'oprava', ev); bump(s, p, 'repair', 1, ev); }
      else if (c.way === 'push') loseData(p, 1, ev);
      else stay(p, ev);
      ev.push({ e: 'interference', player: p.id, node: p.node, result: c.way === 'pay' ? 'paid' : c.way === 'push' ? 'pushed' : 'stalled' });
      s.phase = 'action';
      break;
    case 'vault':
      if (c.take) {
        // Jeden kus jde vzít potichu. Dva může trezor poznat: pak pustí jen jeden a hráč příště stojí.
        const roll = c.take === 2 ? pickInt(s, 6) + 1 : undefined, alarm = roll !== undefined && roll <= RULES.alarm;
        gain(p, -RULES.vault[c.take], 'vault', ev);
        ev.push({ e: 'vault', player: p.id, node: p.node, result: alarm ? 'alarm' : 'opened', ...(roll ? { roll } : {}) });
        takeData(s, p, alarm ? 1 : c.take, p.node, ev);
        if (alarm) { p.stalled = true; ev.push({ e: 'stall', player: p.id }); }
        s.emptied = [...s.emptied, p.node];
        bump(s, p, 'vault', 1, ev);
      } else ev.push({ e: 'vault', player: p.id, node: p.node, result: 'left' });
      s.phase = 'action';
      break;
    case 'buyModule':
      p.energy -= moduleCost(s); p.modules = [...p.modules, c.module];
      ev.push({ e: 'moduleBought', player: p.id, module: c.module, node: p.node });
      bump(s, p, 'module', 1, ev);
      break;
    case 'duel': if (c.go) fight(s, p, c.stake ?? 0, ev); s.duel = null; s.phase = 'action'; land(s, p, ev); break;
    case 'overclock': p.energy -= RULES.clock; p.boost++; s.clocked++; ev.push({ e: 'overclocked', player: p.id, cost: RULES.clock }); bump(s, p, 'clock', 1, ev); break;
    case 'buyCard': {
      p.energy -= RULES.cardCost;
      const card = CARD_IDS[pickInt(s, CARD_IDS.length)];
      giveCard(p, card);
      ev.push({ e: 'cardBought', player: p.id, card });
      break;
    }
    case 'swapContract': {
      gain(p, -RULES.swap, 'contract', ev);
      p.swapped = true;
      drawContract(p);
      const fresh = p.contracts[p.contracts.length - 1];
      p.contracts = p.contracts.slice(0, -1).map(x => (x.id === c.id ? fresh : x));
      // Nová zakázka je odhalená náhoda, tedy hranice pro Zpět.
      s.rng = nextRandom(s.rng)[1];
      ev.push({ e: 'contractSwapped', player: p.id, from: c.id, to: fresh.id });
      break;
    }
    case 'playCard': playCard(s, p, c.card, c.target, ev); break;
    case 'endTurn': endTurn(s, ev); break;
  }
  return { state: s, events: ev };
}

function gain(p: Player, delta: number, why: EnergyReason, ev: GameEvent[]) {
  if (!delta) return;
  p.energy += delta;
  ev.push({ e: 'energy', player: p.id, delta, why });
}
function award(p: Player, delta: number, why: Source, label: string, ev: GameEvent[]) {
  if (!delta) return;
  p.score += delta;
  p.tally = { ...p.tally, [why]: p.tally[why] + delta };
  ev.push({ e: 'score', player: p.id, delta, why, label });
}

/** Dolosuje zakázku, kterou hráč ještě nemá a může splnit. */
function drawContract(p: Player) {
  for (let i = 0; i < p.deck.length; i++) {
    const id = p.deck[p.deckAt++ % p.deck.length];
    if (p.contracts.some(c => c.id === id) || (id === 'module' && p.modules.length === Object.keys(MODULES).length)) continue;
    p.contracts = [...p.contracts, { id, have: 0 }];
    return;
  }
}
/** Započte činnost do statistik směny a zakázek. */
function bump(s: Draft, p: Player, metric: Metric, n: number, ev: GameEvent[]) {
  p.stats = { ...p.stats, [metric]: (p.stats[metric] ?? 0) + n };
  p.contracts = p.contracts.map(c => (CONTRACT[c.id].metric === metric ? { ...c, have: Math.min(CONTRACT[c.id].need, c.have + n) } : c));
  for (const c of p.contracts.filter(x => x.have >= CONTRACT[x.id].need)) {
    p.contracts = p.contracts.filter(x => x.id !== c.id);
    p.done++;
    ev.push({ e: 'contractDone', player: p.id, id: c.id });
    award(p, CONTRACT[c.id].points, 'contracts', 'zakázka', ev);
    drawContract(p);
  }
  // Krok případu začíná všem od nuly, až když se otevře. Body bere ten, kdo ho splní první.
  const m = missionStep(s);
  if (m?.metric === metric) {
    const have = s.mission.have.map((x, i) => (i === p.id ? x + n : x));
    if (have[p.id] < m.need) s.mission = { ...s.mission, have };
    else {
      s.mission = { id: s.mission.id, winners: [...s.mission.winners, p.id], have: have.map(() => 0) };
      ev.push({ e: 'missionDone', player: p.id, id: s.mission.id, step: m.i });
      award(p, m.points, 'contracts', 'případ', ev);
    }
  }
}
/** Hráč přijde o data; napřed o ta, kterých má nejvíc. */
function loseData(p: Player, n: number, ev: GameEvent[]) {
  const cargo = takeOut(p.cargo, n);
  p.cargo = [p.cargo[0] - cargo[0], p.cargo[1] - cargo[1], p.cargo[2] - cargo[2]];
  ev.push({ e: 'dataLost', player: p.id, cargo });
}
/** Příští tah stojí, ale aspoň se dobije. */
function stay(p: Player, ev: GameEvent[]) {
  p.stalled = true;
  ev.push({ e: 'stall', player: p.id });
  gain(p, RULES.rest, 'interference', ev);
}
function takeData(s: Draft, p: Player, n: number, node: string, ev: GameEvent[]) {
  const kind = kindOfZone(NODES[node].zone);
  const cargo: [number, number, number] = [...p.cargo];
  cargo[kind] += n;
  p.cargo = cargo;
  const deck = findDeck(s.seed, kind), finds = Array.from({ length: n }, (_, i) => deck[(s.found[kind] + i) % deck.length]);
  const found: [number, number, number] = [...s.found];
  found[kind] += n;
  s.found = found;
  p.finds = [...new Set([...p.finds, ...finds])];
  ev.push({ e: 'fragment', player: p.id, delta: n, node, kind, finds });
  bump(s, p, 'fragment', n, ev);
  bump(s, p, `kind${kind}`, n, ev);
}
const dataOnField = (s: GameState) => (s.event?.id === 'storm' ? 2 : 1);

function upload(s: Draft, p: Player, cargo: [number, number, number], remote: boolean, ev: GameEvent[]) {
  const points = haulValue(s, cargo), n = cargo[0] + cargo[1] + cargo[2];
  const first = !remote && n > 0 && s.firstUpload === null;
  p.cargo = [p.cargo[0] - cargo[0], p.cargo[1] - cargo[1], p.cargo[2] - cargo[2]];
  ev.push({ e: 'uploaded', player: p.id, cargo, points, sets: Math.min(...cargo), first, ...(remote ? { remote } : {}) });
  award(p, points, 'data', 'data', ev);
  if (!remote) { p.descents++; award(p, RULES.descent + (first ? RULES.first : 0), 'descents', first ? 'první v Jádru' : 'sestup', ev); }
  if (first) s.firstUpload = p.id;
  if (n) bump(s, p, 'uploaded', n, ev);
  if (!remote && n >= 3) bump(s, p, 'haul', 1, ev);
  if (!remote && Math.min(...cargo)) bump(s, p, 'set', 1, ev);
}
/** Nejhojnější druhy dat napřed: to, co si nechá vzít nebo zazálohovat jako první. */
function takeOut(cargo: readonly number[], n: number): [number, number, number] {
  const left = [...cargo], out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const k = left.indexOf(Math.max(...left));
    if (!left[k]) break;
    left[k]--; out[k]++;
  }
  return out;
}

function giveCard(p: Player, card: CardId): boolean {
  if (p.cards.length >= RULES.hand) return false;
  p.cards = [...p.cards, card];
  return true;
}
function openCrate(s: Draft, p: Player, ev: GameEvent[]) {
  const box = s.crates.find(c => c.node === p.node);
  // S plnou rukou zásilka zůstane ležet, ať karta nepropadne.
  if (!box || !giveCard(p, box.card)) return;
  s.crates = s.crates.filter(c => c !== box);
  ev.push({ e: 'crate', player: p.id, node: box.node, card: box.card });
  award(p, RULES.crate, 'contracts', 'zásilka', ev);
  bump(s, p, 'crate', 1, ev);
}
/** Zásilka spadne na náhodné pole, s poloviční šancí kousek před posledního hráče. */
function dropCrate(s: Draft, ev: GameEvent[]) {
  if (s.crates.length >= RULES.maxCrates) return;
  const free = CRATE_SPOTS.filter(id => !s.crates.some(c => c.node === id) && !s.players.some(p => p.node === id));
  let spots = free;
  if (pickInt(s, 2) === 0) {
    const last = [...s.players].sort((a, b) => a.score - b.score)[0], near = new Set<string>();
    const walkOn = (id: string, d: number) => { for (const n of NODES[id].next) { if (d >= 2) near.add(n); if (d < 6) walkOn(n, d + 1); } };
    walkOn(last.node === MAP.core ? MAP.start : last.node, 1);
    const ahead = free.filter(id => near.has(id));
    if (ahead.length) spots = ahead;
  }
  const node = spots[pickInt(s, spots.length)];
  s.crates = [...s.crates, { node, card: CARD_IDS[pickInt(s, CARD_IDS.length)] }];
  ev.push({ e: 'crateDropped', node });
}

function playCard(s: Draft, p: Player, card: CardId, target: number | undefined, ev: GameEvent[]) {
  const i = p.cards.indexOf(card);
  p.cards = p.cards.filter((_, k) => k !== i);
  s.cardUsed = true;
  ev.push({ e: 'cardPlayed', player: p.id, card, ...(target === undefined ? {} : { target }) });
  switch (card) {
    case 'charge': gain(p, 5, 'card', ev); break;
    case 'boost': p.boost += 3; ev.push({ e: 'boost', player: p.id, delta: 3 }); break;
    case 'reroll': s.dice = drawDice(s, p); ev.push({ e: 'diceRolled', player: p.id, dice: [...s.dice] as [number, number] }); break;
    case 'key': {
      const x = SHAFT_AT[p.node];
      s.owners = { ...s.owners, [x.id]: p.id };
      ev.push({ e: 'shaftHacked', player: p.id, shaft: x.id, cost: 0 });
      bump(s, p, 'hack', 1, ev);
      break;
    }
    case 'backup': upload(s, p, takeOut(p.cargo, 2), true, ev); break;
    case 'magnet': takeData(s, p, 1, p.node, ev); break;
    case 'emp': {
      const q = s.players[target!];
      gain(q, -Math.min(3, q.energy), 'sabotage', ev);
      q.boost -= 2;
      ev.push({ e: 'boost', player: q.id, delta: -2 });
      break;
    }
    case 'swap': {
      const q = s.players[target!];
      [p.node, q.node] = [q.node, p.node];
      ev.push({ e: 'swapped', player: p.id, other: q.id });
      break;
    }
  }
  bump(s, p, 'card', 1, ev);
}

function fight(s: Draft, p: Player, stake: number, ev: GameEvent[]) {
  const q = s.players[s.duel!];
  const a = pickInt(s, 6) + 1, b = pickInt(s, 6) + 1;
  const won = duelWon(p, q, a, b), [from, to] = won ? [q, p] : [p, q];
  const take = takeOut(from.cargo, stake + (s.event?.id === 'hunt' ? 1 : 0)), stolen = take[0] + take[1] + take[2];
  ev.push({ e: 'duelFought', player: p.id, rival: q.id, rolls: [a, b], won, stake, stolen });
  if (stolen) {
    from.cargo = [from.cargo[0] - take[0], from.cargo[1] - take[1], from.cargo[2] - take[2]];
    to.cargo = [to.cargo[0] + take[0], to.cargo[1] + take[1], to.cargo[2] + take[2]];
  } else {
    const n = Math.min(stake ? RULES.bail : 2, from.energy);
    gain(from, -n, 'duel', ev); gain(to, n, 'duel', ev);
  }
  award(to, RULES.duel, 'duels', 'duel', ev);
  bump(s, to, 'duel', 1, ev);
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
  if (x && !NODES[from].shaft) bump(s, p, 'shaft', 1, ev);
  bump(s, p, 'walk', 1, ev);
  openCrate(s, p, ev);
  // Sběrač: první datové pole za tah vezme cestou (na posledním kroku ho dá pole samo).
  if (s.steps > 0 && s.grabbed === false && p.modules.includes('grip') && fieldType(s, to) === 'fragment') { s.grabbed = true; takeData(s, p, 1, to, ev); }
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
  const safe = p.node === MAP.core || p.node === MAP.start;
  const rival = safe ? undefined : s.players.filter(q => q !== p && q.node === p.node).sort((a, b) => load(b) - load(a) || b.score - a.score)[0];
  if (rival) { s.phase = 'duel'; s.duel = rival.id; ev.push({ e: 'duelOffered', player: p.id, rival: rival.id }); return; }
  land(s, p, ev);
}

function land(s: Draft, p: Player, ev: GameEvent[]) {
  const type = fieldType(s, p.node);
  if (type === 'tube') {
    // Potrubí vystřelí hráče dopředu; kde dopadne, tam pole normálně platí.
    const from = p.node, path: string[] = [];
    for (let i = 0, at = from; i < RULES.tube && NODES[at].next.length === 1; i++) path.push(at = NODES[at].next[0]);
    ev.push({ e: 'tube', player: p.id, from, to: path[path.length - 1], path });
    bump(s, p, 'tube', 1, ev);
    bump(s, p, 'walk', path.length, ev);
    for (const id of path) { p.node = id; openCrate(s, p, ev); }
    land(s, p, ev);
    return;
  }
  // Série: každý tah jiné užitečné pole. Opakování, prázdná chodba nebo rušení ji přeruší.
  if ((type === 'corridor' || type === 'junction') && p.perk === 'scout') { /* průzkumníkovi chodba sérii nepřeruší */ }
  else if (type === 'corridor' || type === 'junction' || (type === 'interference' && s.event?.id !== 'calm' && !p.modules.includes('shield'))) breakCombo(p, ev);
  else {
    if (type === p.lastField) breakCombo(p, ev);
    p.lastField = type;
    p.combo++;
    if (p.combo >= 2) { ev.push({ e: 'combo', player: p.id, n: p.combo }); award(p, Math.min(p.combo, RULES.comboMax) * RULES.comboStep, 'combo', `série ${p.combo}×`, ev); }
    if (p.combo === 4) bump(s, p, 'streak', 1, ev);
  }
  switch (type) {
    // Žádné zastavení není naprázdno: i chodba dá pár bodů za průzkum.
    case 'corridor': case 'junction': award(p, RULES.explore * (p.perk === 'scout' ? 3 : 1), 'explore', 'průzkum', ev); break;
    case 'power':
      gain(p, (RULES.power + (p.modules.includes('converter') ? 2 : 0)) * (s.event?.id === 'surge' ? 2 : 1), 'power', ev);
      bump(s, p, 'power', 1, ev);
      break;
    case 'fragment': takeData(s, p, dataOnField(s), p.node, ev); break;
    case 'terminal': s.phase = 'terminal'; ev.push({ e: 'terminalOpened', player: p.id, terminal: terminalAt(p) }); break;
    case 'interference':
      if (p.modules.includes('shield') || s.event?.id === 'calm') ev.push({ e: 'interference', player: p.id, node: p.node, result: 'shielded' });
      else if (waysOut(p).length > 1) { s.phase = 'interference'; ev.push({ e: 'interference', player: p.id, node: p.node, result: 'prompt' }); }
      else { ev.push({ e: 'interference', player: p.id, node: p.node, result: 'stalled' }); stay(p, ev); }
      break;
    case 'vault':
      if (p.energy >= RULES.vault[1]) { s.phase = 'vault'; ev.push({ e: 'vault', player: p.id, node: p.node, result: 'prompt' }); }
      else { ev.push({ e: 'vault', player: p.id, node: p.node, result: 'poor' }); award(p, RULES.explore, 'explore', 'průzkum', ev); }
      break;
    case 'core': upload(s, p, [...p.cargo], false, ev); break;
  }
}
function breakCombo(p: Player, ev: GameEvent[]) {
  if (p.combo >= 2) ev.push({ e: 'comboLost', player: p.id, n: p.combo });
  p.combo = 0;
}

function endTurn(s: Draft, ev: GameEvent[]) {
  const p = s.players[s.current];
  if (p.node === MAP.core) { p.node = MAP.start; ev.push({ e: 'returned', player: p.id }); }
  s.dice = null; s.moveDie = null; s.steps = 0; s.cardUsed = false; s.grabbed = false; s.clocked = 0;
  if (s.current === s.players.length - 1) {
    s.history = [...s.history, s.players.map(q => q.score)];
    if (endRound(s, ev)) return;
    s.round++;
    s.current = 0;
  } else s.current++;
  s.phase = 'roll';
  ev.push({ e: 'turnStarted', player: s.players[s.current].id, round: s.round });
}

/** Vyřídí konec kola; vrací true, když skončila hra. */
function endRound(s: Draft, ev: GameEvent[]): boolean {
  if (s.round % s.shiftLen === 0) {
    closeShift(s, ev);
    if (s.phase === 'over') return true;
  }
  if (s.event) {
    const left = s.event.left - 1;
    if (left <= 0) { ev.push({ e: 'eventEnded', id: s.event.id }); s.event = null; } else s.event = { ...s.event, left };
  }
  if (s.forecast) { s.event = { id: s.forecast, left: 2 }; s.forecast = null; ev.push({ e: 'stationEvent', id: s.event.id }); }
  else if (!s.event && s.round % 2 === 0) {
    const ids = (Object.keys(EVENTS) as EventId[]).filter(id => id !== s.lastEvent);
    s.forecast = s.lastEvent = ids[pickInt(s, ids.length)];
    ev.push({ e: 'forecast', id: s.forecast });
  }
  if (s.overseer) moveOverseer(s, ev);
  dropCrate(s, ev);
  return false;
}

function closeShift(s: Draft, ev: GameEvent[]) {
  const last = lastShift(s);
  const won = s.awards.map(id => {
    const value = Math.max(...s.players.map(p => p.stats[id] ?? 0));
    return { id, value, players: value ? s.players.filter(p => (p.stats[id] ?? 0) === value).map(p => p.id) : [] };
  });
  for (const w of won) for (const i of w.players) award(s.players[i], RULES.award, 'awards', AWARDS[w.id].name, ev);
  if (last) for (const p of s.players) award(p, load(p) * RULES.leftData + p.energy * RULES.leftEnergy, 'finish', 'zbytek', ev);
  // Graf skončí na stavu po vyhlášení.
  s.history = [...s.history.slice(0, -1), s.players.map(q => q.score)];
  ev.push({ e: 'shiftEnded', shift: s.shift, awards: won, last });
  if (last) { s.phase = 'over'; ev.push({ e: 'gameOver' }); return; }
  s.shift++;
  s.owners = {}; s.emptied = []; s.firstUpload = null;
  s.mission = openMission(s.seed, s.shift, s.players.length);
  if (s.overseer) s.overseer = { node: MAP.start, dark: [] };
  s.awards = shuffle(s, Object.keys(AWARDS) as AwardId[]).slice(0, 2);
  for (const p of s.players) { p.stats = {}; p.swapped = false; }
  // Nouzový příděl pro posledního: pomůže dohnat, ale nikomu nic nebere.
  const low = [...s.players].sort((a, b) => a.score - b.score)[0], card = CARD_IDS[pickInt(s, CARD_IDS.length)];
  ev.push({ e: 'shiftStarted', shift: s.shift }, { e: 'relief', player: low.id, card: giveCard(low, card) ? card : null });
  gain(low, 4, 'relief', ev);
}

function moveOverseer(s: Draft, ev: GameEvent[]) {
  const n = pickInt(s, 3) + 1;
  const at = MAIN_ROUTE.indexOf(s.overseer!.node);
  const path = MAIN_ROUTE.slice(at + 1, Math.min(at + 1 + n, MAIN_ROUTE.length - 1));
  // Došel-li na konec, vrátí se na začátek a světla zase naskočí.
  if (!path.length) { s.overseer = { node: MAP.start, dark: [] }; ev.push({ e: 'overseerMoved', path: [], darkened: [] }); return; }
  const darkened = path.filter(id => NODES[id].type !== 'junction');
  s.overseer = { node: path[path.length - 1], dark: [...s.overseer!.dark, ...darkened] };
  ev.push({ e: 'overseerMoved', path, darkened });
}

/** Pořadí: body, pak zbylá data a energie. */
export function ranking(s: GameState): Player[] {
  return [...s.players].sort((a, b) => b.score - a.score || load(b) - load(a) || b.energy - a.energy || a.id - b.id);
}
