import { describe, expect, it } from 'vitest';
import { apply, branches, createGame, duelWon, haulValue, legalCommands, load, missionStep, noiseCost, ranking, RULES, stepsFor, totalRounds } from './engine';
import { chooseCommand } from './bots';
import { distances, MAIN_ROUTE, MAP, NODES } from './map';
import { newSession, redo, run, undo, undoRound } from './session';
import { CONTRACT, MISSION_POINTS } from './content';
import { TERMINALS, terminalFor } from './terminals';
import type { BotLevel, Command, GameState, Phase, Player } from './types';

const game = (seed = 42, n = 2, overseer = false) =>
  createGame({ seed, overseer, players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, control: 'human' as const })) });

/** Postaví stav: hráč na tahu stojí na poli, kostky už padly. */
function at(node: string, dice: [number, number], me: Partial<Player> = {}, s: Partial<GameState> = {}): GameState {
  const g = game();
  return { ...g, crates: [], phase: 'assign', dice, ...s, players: g.players.map((p, i) => (i === 0 ? { ...p, node, energy: 0, ...me } : p)) };
}
const run1 = (s: GameState, ...cmds: Command[]) => cmds.reduce((x, c) => apply(x, c).state, s);
const move = (m: 0 | 1 = 0): Command => ({ t: 'assignDice', move: m });

describe('mapa', () => {
  it('má jeden start, jeden cíl a tři rozcestí po třech větvích', () => {
    expect(MAP.nodes.filter(n => n.type === 'junction').map(n => n.next.length)).toEqual([3, 3, 3]);
    expect(MAP.nodes.filter(n => n.next.length === 0).map(n => n.id)).toEqual([MAP.core]);
    expect(new Set(MAP.nodes.map(n => n.id)).size).toBe(MAP.nodes.length);
    for (const n of MAP.nodes) for (const t of n.next) expect(NODES[t], t).toBeDefined();
  });
  it('z každého pole se dá dojít do Jádra i bez šachet', () => {
    const d = distances(() => false);
    for (const n of MAP.nodes) expect(d[n.id], n.id).toBeLessThan(60);
  });
  it('každá šachta ušetří 5 až 10 polí a obsahuje právě jedno rušení', () => {
    for (const x of MAP.shafts) {
      const saved = distances(() => false)[x.junction] - distances(id => id === x.id)[x.junction];
      expect(saved).toBeGreaterThanOrEqual(5);
      expect(saved).toBeLessThanOrEqual(10);
      expect(MAP.nodes.filter(n => n.shaft === x.id && n.type === 'interference')).toHaveLength(1);
    }
  });
  it('hlavní chodba nemá rušení a fragmenty jsou jen v archivech', () => {
    expect(MAIN_ROUTE.some(id => NODES[id].type === 'interference')).toBe(false);
    for (const n of MAP.nodes.filter(x => x.type === 'fragment')) expect(n.route).toBe('archive');
  });
  it('každý terminál existuje a vždy má aspoň jednu bezplatnou volbu', () => {
    for (const n of MAP.nodes.filter(x => x.type === 'terminal')) expect(TERMINALS[n.terminal!]).toBeDefined();
    for (const t of Object.values(TERMINALS)) expect([t.A, t.B].some(o => (o.effect.energy ?? 0) >= 0)).toBe(true);
  });
});

describe('tah', () => {
  it('jedna kostka je pohyb, druhá energie dělená dvěma nahoru', () => {
    const s = run1(at('H1-1', [2, 5]), move(0));
    expect(s.players[0].node).toBe('H1-3');
    expect(s.players[0].energy).toBe(3);
    expect(run1(at('H1-1', [1, 4]), move(1)).players[0]).toMatchObject({ node: 'H1-5', energy: 1 });
  });
  it('napájecí uzel dá energii, konvertor o jednu víc', () => {
    expect(run1(at('H1-2', [2, 1]), move()).players[0].energy).toBe(1 + RULES.power);
    expect(run1(at('H1-2', [2, 1], { modules: ['converter'] }), move()).players[0].energy).toBe(3 + RULES.power);
  });
  it('fragment přibude jen při zastavení na poli', () => {
    expect(run1(at('A1-5', [1, 1]), move()).players[0].cargo).toEqual([1, 0, 0]);
    expect(run1(at('A1-5', [2, 1]), move()).players[0].cargo).toEqual([0, 0, 0]);
  });
  it('potrubí vystřelí hráče o tři pole dál a tam pole normálně platí', () => {
    const r = apply(at('H1-1', [1, 1]), move());
    expect(r.state.players[0].node).toBe('H1-5');
    expect(r.state.players[0].stats).toMatchObject({ tube: 1, walk: 4 });
    expect(r.events.find(e => e.e === 'tube')).toMatchObject({ from: 'H1-2', to: 'H1-5' });
    expect(r.state.phase).toBe('action');
  });
  it('trezor: za energii dá dvoje data, bez energie jen průzkum', () => {
    const s = run1(at('A1-3', [1, 1], { energy: 9 }), move());
    expect(s.phase).toBe('vault');
    expect(run1(s, { t: 'vault', take: 1 }).players[0]).toMatchObject({ energy: 10 - RULES.vault[1], cargo: [1, 0, 0], stalled: false });
    // Dva kusy: podle kostky buď oba, nebo poplach s jedním kusem a stáním.
    const ends = new Set<string>();
    for (let rng = 0; rng < 40; rng++) {
      const r = apply({ ...s, rng }, { t: 'vault', take: 2 }), p = r.state.players[0], v = r.events.find(e => e.e === 'vault') as { result: string; roll: number };
      expect(v.result).toBe(v.roll <= RULES.alarm ? 'alarm' : 'opened');
      expect(p).toMatchObject({ energy: 10 - RULES.vault[2], cargo: [v.result === 'alarm' ? 1 : 2, 0, 0], stalled: v.result === 'alarm' });
      ends.add(v.result);
    }
    expect(ends.size).toBe(2);
    // Vybraný trezor je do konce směny prázdný.
    expect(run1(at('A1-3', [1, 1], { energy: 9 }, { emptied: ['A1-4'] }), move()).phase).toBe('action');
    expect(run1(s, { t: 'vault', take: 0 }).players[0]).toMatchObject({ energy: 10, cargo: [0, 0, 0] });
    expect(run1(at('A1-3', [1, 1]), move())).toMatchObject({ phase: 'action' });
  });
  it('případ směny má tři kroky a každý boduje ten, kdo ho splní první', () => {
    const g = at('H1-3', [1, 1], {}, { mission: { id: 'm1a', winners: [], have: [1, 1] } });
    const s = run1(g, move());
    expect(s.mission).toEqual({ id: 'm1a', winners: [0], have: [0, 0] });
    expect(s.players[0].tally.contracts).toBeGreaterThanOrEqual(MISSION_POINTS[1][0]);
    expect(missionStep(s)).toMatchObject({ i: 1, metric: 'terminal', points: MISSION_POINTS[1][1] });
    expect(run1({ ...g, mission: { id: 'm1a', winners: [1, 1, 1], have: [0, 0] } }, move()).mission.winners).toHaveLength(3);
  });
  it('zakázku jde za energii jednou za směnu vyměnit', () => {
    const g = { ...at('H1-3', [1, 1], { energy: 9 }), phase: 'roll' as const, dice: null }, id = g.players[0].contracts[0].id;
    const s = run1(g, { t: 'swapContract', id });
    expect(s.players[0]).toMatchObject({ energy: 9 - RULES.swap, swapped: true });
    expect(s.players[0].contracts).toHaveLength(2);
    expect(s.players[0].contracts.some(c => c.id === id)).toBe(false);
    expect(legalCommands(s).some(c => c.t === 'swapContract')).toBe(false);
  });
  it('schopnosti operátorů platí', () => {
    const p = at('H1-3', [1, 1]).players[0];
    expect(stepsFor({ ...p, perk: 'courier', cargo: [1, 1, 1] }, 3)).toBe(4);
    expect(stepsFor({ ...p, perk: 'courier', cargo: [1, 1, 0] }, 3)).toBe(3);
    expect(noiseCost({ ...p, perk: 'fixer' })).toBe(RULES.noise - 2);
    expect(duelWon(p, { ...p, perk: 'guard' }, 4, 4)).toBe(false);
    expect(duelWon({ ...p, perk: 'guard' }, { ...p, modules: ['shield'] }, 4, 4)).toBe(true);
  });
  it('servopohon přidá krok a bonus platí jen jeden tah', () => {
    const s = run1(at('H1-1', [1, 1], { modules: ['servo'], boost: 2 }), move());
    expect(s.players[0].node).toBe('H1-5');
    expect(s.players[0].boost).toBe(0);
    expect(stepsFor({ ...s.players[0], stalled: true }, 6)).toBe(0);
  });
  it('rušení: zaplatit, zůstat stát, nebo mít stínění', () => {
    const s = run1(at('A1-4', [1, 3], { energy: RULES.noise - 2, cargo: [1, 0, 0] }), move());
    expect(s.phase).toBe('interference');
    // Bez energie a bez dat není z čeho vybírat: hráč čeká.
    expect(run1(at('A1-4', [1, 1]), move())).toMatchObject({ phase: 'action' });
    expect(run1(s, { t: 'resolveInterference', way: 'pay' }).players[0]).toMatchObject({ energy: 0, stalled: false });
    expect(run1(s, { t: 'resolveInterference', way: 'push' }).players[0]).toMatchObject({ energy: RULES.noise, stalled: false, cargo: [0, 0, 0] });
    const stuck = run1(s, { t: 'resolveInterference', way: 'stay' });
    expect(stuck.players[0]).toMatchObject({ energy: RULES.noise + RULES.rest, stalled: true });
    expect(run1(at('A1-4', [1, 1], { modules: ['shield'] }), move()).phase).toBe('action');
    // Příští tah: energie ano, pohyb ne.
    const next = run1({ ...stuck, phase: 'assign', dice: [6, 6] }, move());
    expect(next.players[0]).toMatchObject({ node: 'A1-5', energy: RULES.noise + RULES.rest + 3, stalled: false });
    expect(next.phase).toBe('action');
  });
  it('modul stojí energii a kupuje se jen v doku', () => {
    const s = run1(at('H1-4', [1, 6], { energy: 2 }), move());
    expect(s.players[0].node).toBe('H1-5');
    expect(run1(s, { t: 'buyModule', module: 'shield' }).players[0]).toMatchObject({ modules: ['shield'], energy: 2 });
    expect(() => apply(at('H1-1', [1, 6], { energy: 9 }), { t: 'buyModule', module: 'shield' })).toThrow();
  });
  it('nepovolený příkaz vyhodí chybu a stav se nikdy nemění na místě', () => {
    const s = game();
    const copy = JSON.stringify(s);
    expect(() => apply(s, { t: 'endTurn' })).toThrow(/Nepovolený/);
    apply(s, { t: 'rollDice' });
    expect(JSON.stringify(s)).toBe(copy);
  });
});

describe('šachty', () => {
  const onJ = (energy: number, owners = {}) => run1(at('J1', [1, 1], { energy: energy - 1 }, { owners }), move());
  it('zamčená šachta není volba, hack ji odemkne a majitel chodí zdarma', () => {
    const s = onJ(4);
    expect(branches(s)).toEqual(['H1-1', 'A1-1']);
    const h = run1(s, { t: 'hackShaft', shaft: 'X1' });
    expect(h.owners).toEqual({ X1: 0 });
    expect(h.players[0].energy).toBe(0);
    expect(run1(h, { t: 'chooseBranch', to: 'S1-1' }).players[0].node).toBe('S1-1');
  });
  it('cizí hráč platí mýtné majiteli a bez energie neprojde', () => {
    const r = apply(onJ(3, { X1: 1 }), { t: 'chooseBranch', to: 'S1-1' });
    // Za mýtem čeká rušení, na které už energie nestačí: hráč stojí a dobije se.
    expect(r.state.players[0]).toMatchObject({ energy: 3 - RULES.toll + RULES.rest, stalled: true });
    expect(r.state.players[1].tolls).toBe(RULES.toll);
    expect(r.events.some(e => e.e === 'tollPaid')).toBe(true);
    const broke = { ...onJ(1, { X1: 1 }) };
    expect(branches({ ...broke, players: broke.players.map(p => ({ ...p, energy: 0 })) })).not.toContain('S1-1');
  });
  it('bez dost energie hack nejde', () => {
    expect(legalCommands(onJ(3)).some(c => c.t === 'hackShaft')).toBe(false);
  });
});

describe('body a směny', () => {
  const core = (cargo: [number, number, number], over: Partial<GameState> = {}) => run1(at('L4-2', [6, 1], { cargo }, over), move());
  it('v Jádru se nahrají data, sbírka a sestup; pak hráč začíná znovu na startu', () => {
    const s = core([2, 1, 1]);
    expect(s.players[0]).toMatchObject({ node: 'CORE', cargo: [0, 0, 0], descents: 1 });
    expect(s.players[0].tally).toMatchObject({ data: 4 * RULES.data + RULES.set, descents: RULES.descent + RULES.first });
    expect(run1(s, { t: 'endTurn' }).players[0].node).toBe(MAP.start);
  });
  it('druhý v Jádru už prémii nedostane a poslední směna platí 150 %', () => {
    expect(core([1, 0, 0], { firstUpload: 1 }).players[0].tally.descents).toBe(RULES.descent);
    expect(haulValue({ ...game(), shift: 3 }, [2, 0, 0])).toBe(300);
  });
  it('série roste na různých polích a opakování ji přeruší', () => {
    const s = run1(at('H1-2', [2, 1], { combo: 2, lastField: 'terminal' }), move());
    expect(s.players[0]).toMatchObject({ combo: 3, score: 30 });
    expect(run1(at('H1-2', [2, 1], { combo: 2, lastField: 'power' }), move()).players[0]).toMatchObject({ combo: 1, score: 0 });
    expect(run1(at('H1-7', [1, 1], { combo: 3 }), move()).players[0].combo).toBe(0);
  });
  it('chodba dá body za průzkum a opravené rušení za opravu', () => {
    const from = NODES[MAP.nodes.find(n => n.next.length === 1 && NODES[n.next[0]].type === 'corridor' && n.route === 'main')!.id].id; // poslední pole chodby před spojkou
    expect(run1(at(from, [1, 1]), move()).players[0].tally.explore).toBe(RULES.explore);
    const s = run1(run1(at('A1-4', [1, 3], { energy: 5 }), move()), { t: 'resolveInterference', way: 'pay' });
    expect(s.players[0].tally.explore).toBe(RULES.repair);
  });
  it('kostky z balíčku: za 36 hodů padne každá dvojice právě jednou', () => {
    let s = game();
    const seen = new Set<string>();
    for (let i = 0; i < 36; i++) { s = run1({ ...s, phase: 'roll', dice: null }, { t: 'rollDice' }); seen.add(s.dice!.join()); }
    expect(seen.size).toBe(36);
  });
  it('splněná zakázka dá body a hned přijde jiná', () => {
    const s = run1(at('H1-2', [2, 1], { contracts: [{ id: 'power', have: 2 }, { id: 'duel', have: 0 }] }), move());
    expect(s.players[0].tally.contracts).toBe(CONTRACT.power.points);
    expect(s.players[0].contracts).toHaveLength(2);
    expect(s.players[0].contracts.some(c => c.id === 'power')).toBe(false);
  });
  it('konec směny vyhlásí vyznamenání, zamkne šachty a posledního podpoří', () => {
    const g = game();
    const s = apply({ ...g, round: g.shiftLen, current: 1, phase: 'action', owners: { X1: 0 }, awards: ['walk', 'card'], players: g.players.map(p => ({ ...p, score: p.id * 500, stats: p.id ? { walk: 9 } : { walk: 4 } })) }, { t: 'endTurn' });
    expect(s.events.find(e => e.e === 'shiftEnded')).toMatchObject({ awards: [{ id: 'walk', players: [1] }, { id: 'card', players: [] }] });
    expect(s.state).toMatchObject({ shift: 2, owners: {} });
    expect(s.state.players[0].energy).toBe(g.players[0].energy + 4);
  });
});

describe('zásilky, karty a duely', () => {
  it('zásilka se bere i průchodem', () => {
    const s = run1(at('H1-1', [3, 1], {}, { crates: [{ node: 'H1-2', card: 'emp' }] }), move());
    expect(s.players[0].cards).toEqual(['emp']);
    expect(s.crates).toEqual([]);
  });
  it('za tah jde zahrát jen jedna karta', () => {
    const s = run1({ ...at('H1-1', [1, 1], { cards: ['charge', 'boost'] }), phase: 'roll', dice: null }, { t: 'playCard', card: 'charge' });
    expect(s.players[0]).toMatchObject({ energy: 5, cards: ['boost'] });
    expect(legalCommands(s).filter(c => c.t !== 'swapContract')).toEqual([{ t: 'rollDice' }]);
  });
  it('duel nic nevytvoří ani neztratí a za výhru je 50 bodů', () => {
    for (let seed = 0; seed < 30; seed++) {
      const g = at('H1-1', [1, 1], { cargo: [1, 0, 0] });
      const s = run1({ ...g, rng: seed, players: g.players.map(p => (p.id ? { ...p, node: 'H1-2', cargo: [0, 2, 0] as const } : p)) }, move());
      expect(s.phase).toBe('duel');
      expect(legalCommands(s).filter(c => c.t === 'duel' && c.go)).toHaveLength(2);
      const r = apply(s, { t: 'duel', go: true, stake: 1 }).state;
      expect(load(r.players[0]) + load(r.players[1])).toBe(3);
      expect([0, 2]).toContain(load(r.players[0]));
      expect(r.players[0].tally.duels + r.players[1].tally.duels).toBe(RULES.duel);
    }
  });
  it('duel a přehození nejde vrátit zpět', () => {
    const g = at('H1-1', [1, 1]);
    const x = run({ ...newSession(g), state: { ...g, phase: 'duel', duel: 1 }, past: [g] }, { t: 'duel', go: true, stake: 0 }).session;
    expect(x.past).toEqual([]);
  });
  it('přetaktování přidá pole za energii, nejvýš dvakrát za tah', () => {
    const once = run1(at('H1-1', [1, 1], { energy: 10 }), { t: 'overclock' });
    expect(run1(once, move()).players[0].node).toBe('H1-3');
    const twice = run1(once, { t: 'overclock' });
    expect(legalCommands(twice).some(c => c.t === 'overclock')).toBe(false);
    expect(run1(twice, move()).players[0].node).toBe('H1-4');
  });
  it('s plnou rukou zásilka zůstane na poli', () => {
    const crate = { node: 'H1-2', card: 'emp' as const };
    const s = run1(at('H1-1', [1, 1], { cards: ['key', 'emp', 'boost'] }, { crates: [crate] }), move());
    expect(s.crates).toEqual([crate]);
    expect(s.players[0].cards.length).toBe(3);
  });
  it('příchod do Jádra s prázdnou nebere prémii za první nahrání', () => {
    const s = run1(at('L4-2', [1, 1]), move());
    expect(s.players[0].score).toBe(RULES.descent);
    expect(s.firstUpload).toBe(null);
  });
  it('terminály se při dalších sestupech mění a vždy existují', () => {
    for (let n = 1; n <= 8; n++) for (let d = 0; d < 30; d++) expect(TERMINALS[terminalFor(`t${n}`, d)]).toBeDefined();
    expect(terminalFor('t1', 1)).not.toBe('t1');
  });
});

describe('zpět a determinismus', () => {
  it('stejný seed a příkazy dají stejnou hru', () => {
    const play = () => {
      let s = game(7, 4, true);
      const log: string[] = [];
      for (let i = 0; i < 80 && s.phase !== 'over'; i++) { s = apply(s, chooseCommand(s, 'normal')).state; log.push(JSON.stringify(s)); }
      return log;
    };
    expect(play()).toEqual(play());
  });
  it('zpět vrátí krok, ale hod nikdy', () => {
    let x = run(newSession(game(3)), { t: 'rollDice' }).session;
    const dice = x.state.dice;
    expect(undo(x)).toBe(x);
    x = run(x, move()).session;
    const after = x.state;
    x = undo(x);
    expect(x.state.phase).toBe('assign');
    expect(x.state.dice).toEqual(dice);
    expect(redo(x).state).toEqual(after);
    while (x.state.phase !== 'action') x = run(x, legalCommands(x.state)[0]).session;
    x = run(x, { t: 'endTurn' }).session;
    expect(x.past).toEqual([]);
  });
  it('návrat o kolo v sólo hře zopakuje tytéž kostky', () => {
    let x = newSession(createGame({ seed: 5, players: [{ name: 'A', control: 'human' }, { name: 'B', control: 'normal' }] }));
    const go = () => { do x = run(x, chooseCommand(x.state, 'normal')).session; while (!(x.state.current === 0 && x.state.phase === 'roll')); };
    x = run(x, { t: 'rollDice' }).session;
    const first = x.state.dice;
    go();
    x = undoRound(x);
    expect(x.state).toMatchObject({ round: 1, phase: 'roll' });
    expect(run(x, { t: 'rollDice' }).session.state.dice).toEqual(first);
  });
});

describe('celé hry botů', () => {
  it.each<[string, BotLevel[], boolean]>([
    ['4 normální', ['normal', 'normal', 'normal', 'normal'], false],
    ['snadní se Správcem', ['easy', 'easy', 'easy'], true],
    ['mix', ['easy', 'normal', 'smart'], true],
  ])('%s vždy skončí a drží invarianty', (_, bots, overseer) => {
    for (let seed = 0; seed < 25; seed++) {
      let s = createGame({ seed, overseer, players: bots.map(control => ({ name: control, control })) });
      const seen = new Set<Phase>();
      for (let n = 0; s.phase !== 'over'; n++) {
        expect(n).toBeLessThan(6000);
        seen.add(s.phase);
        expect(legalCommands(s).length).toBeGreaterThan(0);
        s = apply(s, chooseCommand(s, bots[s.current])).state;
        for (const p of s.players) { expect(p.energy).toBeGreaterThanOrEqual(0); expect(NODES[p.node]).toBeDefined(); }
      }
      expect(s.round).toBe(totalRounds(s));
      for (const p of s.players) expect(Object.values(p.tally).reduce((a, b) => a + b)).toBe(p.score);
      expect(ranking(s)).toHaveLength(bots.length);
    }
  }, 30_000);
  it('chytrý bot poráží snadného', () => {
    let wins = 0;
    for (let seed = 0; seed < 12; seed++) {
      let s = createGame({ seed, players: [{ name: 'e', control: 'easy' }, { name: 's', control: 'smart' }] });
      while (s.phase !== 'over') s = apply(s, chooseCommand(s, s.players[s.current].control as BotLevel)).state;
      if (ranking(s)[0].id === 1) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(9);
  });
});
