import { describe, expect, it } from 'vitest';
import { apply, branches, createGame, legalCommands, ranking, RULES, scores, stepsFor } from './engine';
import { chooseCommand } from './bots';
import { distances, MAIN_ROUTE, MAP, NODES } from './map';
import { newSession, redo, run, undo, undoRound } from './session';
import { TERMINALS } from './terminals';
import type { BotLevel, Command, GameState, Phase, Player } from './types';

const game = (seed = 42, n = 2, overseer = false) =>
  createGame({ seed, overseer, players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, control: 'human' as const })) });

/** Postaví stav: hráč na tahu stojí na poli, kostky už padly. */
function at(node: string, dice: [number, number], me: Partial<Player> = {}, s: Partial<GameState> = {}): GameState {
  const g = game();
  return { ...g, phase: 'assign', dice, ...s, players: g.players.map((p, i) => (i === 0 ? { ...p, node, energy: 0, ...me } : p)) };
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
  it('každá šachta ušetří 6 až 10 polí a obsahuje právě jedno rušení', () => {
    for (const x of MAP.shafts) {
      const saved = distances(() => false)[x.junction] - distances(id => id === x.id)[x.junction];
      expect(saved).toBeGreaterThanOrEqual(6);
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
    expect(run1(at('H1-2', [2, 1], { module: 'converter' }), move()).players[0].energy).toBe(2 + RULES.power);
  });
  it('fragment přibude jen při zastavení na poli', () => {
    expect(run1(at('A1-1', [1, 1]), move()).players[0].fragments).toBe(1);
    expect(run1(at('A1-1', [2, 1]), move()).players[0].fragments).toBe(0);
  });
  it('servopohon přidá krok a bonus platí jen jeden tah', () => {
    const s = run1(at('H1-1', [1, 1], { module: 'servo', boost: 2 }), move());
    expect(s.players[0].node).toBe('H1-5');
    expect(s.players[0].boost).toBe(0);
    expect(stepsFor({ ...s.players[0], stalled: true }, 6)).toBe(0);
  });
  it('rušení: zaplatit, zůstat stát, nebo mít stínění', () => {
    const s = run1(at('A1-5', [1, 1]), move());
    expect(s.phase).toBe('interference');
    expect(run1(s, { t: 'resolveInterference', pay: true }).players[0]).toMatchObject({ energy: 0, stalled: false });
    const stuck = run1(s, { t: 'resolveInterference', pay: false });
    expect(stuck.players[0]).toMatchObject({ energy: 1, stalled: true });
    expect(run1(at('A1-5', [1, 1], { module: 'shield' }), move()).phase).toBe('action');
    // Příští tah: energie ano, pohyb ne.
    const next = run1({ ...stuck, phase: 'assign', dice: [6, 6] }, move());
    expect(next.players[0]).toMatchObject({ node: 'A1-6', energy: 4, stalled: false });
    expect(next.phase).toBe('action');
  });
  it('modul stojí energii a kupuje se jen v doku', () => {
    const s = run1(at('H1-4', [1, 6], { energy: 2 }), move());
    expect(s.players[0].node).toBe('H1-5');
    expect(run1(s, { t: 'buyModule', module: 'shield' }).players[0]).toMatchObject({ module: 'shield', energy: 2 });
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
    expect(r.state.players[0].energy).toBe(2);
    expect(r.state.players[1].tolls).toBe(RULES.toll);
    expect(r.events.some(e => e.e === 'tollPaid')).toBe(true);
    const broke = { ...onJ(1, { X1: 1 }) };
    expect(branches({ ...broke, players: broke.players.map(p => ({ ...p, energy: 0 })) })).not.toContain('S1-1');
  });
  it('bez dost energie hack nejde', () => {
    expect(legalCommands(onJ(3)).some(c => c.t === 'hackShaft')).toBe(false);
  });
});

describe('konec hry', () => {
  it('přesah v Jádru se nepočítá a kolo se dohraje', () => {
    let s = run1(at('L4-2', [6, 1]), move());
    expect(s.players[0].node).toBe('CORE');
    expect(s.finalRound).toBe(true);
    s = run1(s, { t: 'endTurn' });
    expect(s.phase).toBe('roll');
    s = run1(s, { t: 'rollDice' }, move());
    while (s.phase !== 'over') s = apply(s, legalCommands(s).find(c => c.t === 'endTurn') ?? legalCommands(s)[0]).state;
    expect(s.round).toBe(1);
  });
  it('body: fragmenty, pořadí a energie; vyhrát může i ten, kdo nedorazil', () => {
    const g = game();
    const s: GameState = { ...g, phase: 'over', arrivals: [1], players: [{ ...g.players[0], fragments: 7, energy: 5 }, { ...g.players[1], energy: 4 }] };
    expect(scores(s).map(x => x.total)).toEqual([7 + Math.floor(5 / RULES.energyPerPoint), RULES.rank[0] + Math.floor(4 / RULES.energyPerPoint)]);
    expect(ranking(s)[0].player).toBe(0);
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
    for (let seed = 0; seed < (bots.includes('smart') ? 4 : 120); seed++) {
      let s = createGame({ seed, overseer, players: bots.map(control => ({ name: control, control })) });
      const seen = new Set<Phase>();
      for (let n = 0; s.phase !== 'over'; n++) {
        expect(n).toBeLessThan(3000);
        seen.add(s.phase);
        expect(legalCommands(s).length).toBeGreaterThan(0);
        s = apply(s, chooseCommand(s, bots[s.current])).state;
        for (const p of s.players) { expect(p.energy).toBeGreaterThanOrEqual(0); expect(NODES[p.node]).toBeDefined(); }
      }
      expect(s.arrivals.length).toBeGreaterThan(0);
      expect(ranking(s)).toHaveLength(bots.length);
    }
  });
  it('chytrý bot poráží snadného', () => {
    let wins = 0;
    for (let seed = 0; seed < 12; seed++) {
      let s = createGame({ seed, players: [{ name: 'e', control: 'easy' }, { name: 's', control: 'smart' }] });
      while (s.phase !== 'over') s = apply(s, chooseCommand(s, s.players[s.current].control as BotLevel)).state;
      if (ranking(s)[0].player === 1) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(9);
  });
});
