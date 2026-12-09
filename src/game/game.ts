import { useSyncExternalStore } from 'react';
import { createGame, isLegal, MODULES } from '../engine/engine';
import { chooseCommand } from '../engine/bots';
import { NODES, SHAFTS } from '../engine/map';
import { canUndoRound, newSession, redo, run, Session, undo, undoRound } from '../engine/session';
import { TERMINALS } from '../engine/terminals';
import type { BotLevel, Command, GameEvent, GameOptions, GameState } from '../engine/types';
import type { Board } from '../board/board';
import { setSound, sfx, startAudio } from './audio';

export interface LogLine { id: number; player: number | null; text: string; tone?: 'good' | 'bad' | 'ai' }
export interface Settings { sound: boolean; reduced: boolean; speed: 1 | 2 | 4 }
const SAVE = 'vypadek.save.v1', SETTINGS = 'vypadek.settings.v1';

const store = {
  get<T>(k: string): T | null { try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* soukromý režim: hra běží dál, jen se neuloží */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* viz výše */ } },
};
/** Kde v záznamu začal který krok a které kolo, aby Zpět smazalo i řádky vrácených tahů. */
interface Marks { steps: number[]; rounds: number[]; undone: LogLine[][] }
interface Save { session: Session; log: LogLine[]; marks?: Marks }
function readSave(): Save | null {
  const s = store.get<Save>(SAVE);
  // Uložená hra z jiné verze mapy by odkazovala na neexistující pole.
  return s?.session?.state?.players?.every(p => NODES[p.node]) ? s : null;
}

const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

class Game {
  session: Session | null = null;
  /** Stav, který vidí hráč: za `session` se zpožďuje, dokud běží animace. */
  view: GameState | null = null;
  busy = false;
  rolling: readonly [number, number] | null = null;
  paused = false;
  skipping = false;
  banner: { player: number; id: number } | null = null;
  log: LogLine[] = [];
  private marks: Marks = { steps: [], rounds: [], undone: [] };
  settings: Settings = { sound: true, reduced: prefersReduced, speed: 1, ...store.get<Partial<Settings>>(SETTINGS) };
  board: Board | null = null;
  version = 0;
  private subs = new Set<() => void>();
  private run = 0;
  private lid = 0;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private emit() { this.version++; this.subs.forEach(f => f()); }

  get saved(): Save | null { return readSave(); }
  get human(): boolean { const s = this.view; return !!s && s.phase !== 'over' && s.players[s.current].control === 'human'; }
  get canAct(): boolean { return this.human && !this.busy && !this.paused; }
  get canUndo(): boolean { return this.canAct && !!this.session?.past.length; }
  get canRedo(): boolean { return this.canAct && !!this.session?.future.length; }
  get canUndoRound(): boolean { return !!this.session && !this.busy && !this.paused && this.human && canUndoRound(this.session); }

  attach(b: Board | null) {
    this.board = b;
    if (!b) return;
    this.applySettings();
    b.paused = this.paused;
    b.sync(this.view, true);
  }
  private applySettings() {
    if (!this.board) return;
    this.board.reduced = this.settings.reduced;
    this.board.speed = this.settings.speed;
  }
  set(p: Partial<Settings>) {
    this.settings = { ...this.settings, ...p };
    store.set(SETTINGS, this.settings);
    if (p.sound !== undefined) setSound(p.sound);
    this.applySettings();
    this.emit();
  }

  start(o: GameOptions) {
    const log: LogLine[] = [{ id: ++this.lid, player: null, text: 'Nouzové napájení aktivní. Řídicí AI odpovídá.', tone: 'ai' }];
    this.load(newSession(createGame(o)), log, { steps: [], rounds: [this.lid], undone: [] });
  }
  resume() {
    const s = readSave();
    if (!s) return;
    const marks = s.marks ?? { steps: [], rounds: [], undone: [] };
    this.lid = Math.max(0, ...s.log.map(l => l.id), ...marks.steps, ...marks.rounds);
    this.load(s.session, s.log, marks);
  }
  private load(session: Session, log: LogLine[], marks: Marks) {
    startAudio();
    setSound(this.settings.sound);
    this.run++;
    Object.assign(this, { session, view: session.state, log, marks, busy: false, rolling: null, paused: false, skipping: false });
    if (this.board) { this.board.paused = false; this.board.skipping = false; this.board.sync(session.state, true); this.board.resetView(); }
    this.showBanner(session.state.current);
    this.save();
    this.emit();
    void this.botTurn();
  }
  quit() {
    this.run++;
    Object.assign(this, { session: null, view: null, busy: false, rolling: null, paused: false, banner: null, skipping: false });
    if (this.board) { this.board.paused = false; this.board.sync(null); this.board.resetView(); }
    this.emit();
  }
  private save() {
    if (!this.session) return;
    if (this.session.state.phase === 'over') store.del(SAVE);
    else store.set(SAVE, { session: this.session, log: this.log, marks: this.marks });
  }
  private showBanner(player: number) {
    const id = ++this.lid;
    this.banner = { player, id };
    setTimeout(() => { if (this.banner?.id === id) { this.banner = null; this.emit(); } }, 1500);
  }

  /** Příkaz od člověka. Cizí nebo předčasný příkaz se tiše zahodí. */
  act(c: Command) {
    if (!this.canAct || !this.session || !isLegal(this.session.state, c)) return;
    sfx.click();
    void this.dispatch(c);
  }
  /** Hack a vstup jedním tlačítkem; v historii zůstanou dva kroky. */
  async hackAndEnter(shaft: string) {
    if (!this.canAct || !this.session || !isLegal(this.session.state, { t: 'hackShaft', shaft })) return;
    const enter = this.session.state.phase === 'branch';
    await this.dispatch({ t: 'hackShaft', shaft });
    if (enter && this.session && isLegal(this.session.state, { t: 'chooseBranch', to: SHAFTS[shaft].entry })) await this.dispatch({ t: 'chooseBranch', to: SHAFTS[shaft].entry });
  }

  private async dispatch(c: Command) {
    if (!this.session || this.busy) return;
    const token = this.run;
    const { session, events } = run(this.session, c);
    const before = this.lid, newRound = session.rounds !== this.session.rounds;
    this.session = session;
    this.busy = true;
    events.forEach(e => this.note(e, session.state));
    this.marks = {
      steps: session.past.length ? [...this.marks.steps, before] : [],
      rounds: newRound ? [...this.marks.rounds, this.lid].slice(-session.rounds.length) : this.marks.rounds,
      undone: [],
    };
    this.save();
    this.emit();
    for (const e of events) {
      if (e.e === 'diceRolled') { this.rolling = e.dice; this.emit(); }
      if (e.e === 'turnStarted') { this.rolling = null; this.view = session.state; this.showBanner(e.player); this.emit(); }
      await this.board?.play(e);
      if (token !== this.run) return;
    }
    this.view = session.state;
    this.busy = false;
    if (session.state.phase === 'assign') this.rolling = session.state.dice; else this.rolling = null;
    this.board?.sync(session.state);
    if (session.state.phase === 'over') { sfx.win(); this.endSkip(); }
    this.emit();
    await this.botTurn();
  }
  private endSkip() { if (!this.skipping) return; this.skipping = false; if (this.board) this.board.skipping = false; }

  private async botTurn() {
    const s = this.session?.state, token = this.run;
    if (!s || s.phase === 'over') return;
    const who = s.players[s.current].control;
    if (who === 'human') { this.endSkip(); this.emit(); return; }
    const think = s.phase === 'roll' ? 350 : s.phase === 'assign' || s.phase === 'branch' ? 650 : s.phase === 'terminal' ? 900 : 300;
    if (this.board) await this.board.sleep(think); else await new Promise(r => setTimeout(r, 0));
    // Při přeskakování necháme prohlížeč aspoň jednou vykreslit.
    if (this.skipping) await new Promise(r => setTimeout(r, 0));
    if (token !== this.run || this.busy) return;
    await this.dispatch(chooseCommand(s, who as BotLevel));
  }

  undo() {
    if (!this.canUndo) return;
    const { steps, rounds, undone } = this.marks;
    this.marks = { steps: steps.slice(0, -1), rounds, undone: [this.cutLog(steps.at(-1)), ...undone] };
    this.jump(undo(this.session!));
  }
  redo() {
    if (!this.canRedo) return;
    const { steps, rounds, undone: [lines = [], ...undone] } = this.marks;
    this.marks = { steps: [...steps, this.lid], rounds, undone };
    this.log = [...this.log, ...lines.map(l => ({ ...l, id: ++this.lid }))].slice(-60);
    this.jump(redo(this.session!));
  }
  /** Odřízne řádky záznamu novější než značka a vrátí je. */
  private cutLog(mark: number | undefined): LogLine[] {
    if (mark === undefined) return [];
    const cut = this.log.filter(l => l.id > mark);
    this.log = this.log.filter(l => l.id <= mark);
    return cut;
  }
  undoRound() { if (this.canUndoRound) {
    this.run++;
    const rounds = this.marks.rounds.slice(0, -1);
    this.cutLog(rounds.at(-1));
    this.marks = { steps: [], rounds, undone: [] };
    this.jump(undoRound(this.session!)); this.say(null, 'Kolo vráceno. Náhoda si pamatuje, kostky padnou stejně.', 'ai'); this.emit(); void this.botTurn(); } }
  private jump(x: Session) {
    sfx.relay();
    this.session = x;
    this.view = x.state;
    this.rolling = x.state.phase === 'assign' ? x.state.dice : null;
    this.board?.sync(x.state);
    this.save();
    this.emit();
  }
  togglePause() {
    if (!this.view || this.view.phase === 'over') return;
    this.paused = !this.paused;
    if (this.board) this.board.paused = this.paused;
    sfx.relay();
    this.emit();
  }
  /** Dožene vše až k dalšímu rozhodnutí člověka. */
  skip() {
    if (!this.board || this.paused || (!this.busy && this.human)) return;
    this.skipping = true;
    this.board.skip();
    this.emit();
  }

  private say(player: number | null, text: string, tone?: LogLine['tone']) { this.log = [...this.log, { id: ++this.lid, player, text, tone }].slice(-60); }
  private note(e: GameEvent, s: GameState) {
    const n = 'player' in e ? s.players[e.player].name : '';
    switch (e.e) {
      case 'diceAssigned': this.say(e.player, e.stalled ? `${n} stojí, nabíjí ${e.energy}` : `${n}: pohyb ${e.steps}, energie +${e.energy}`); break;
      case 'energy':
        if (e.why === 'power') this.say(e.player, `${n} čerpá z uzlu +${e.delta}`, 'good');
        if (e.why === 'sabotage') this.say(e.player, `${n} přichází o ${-e.delta} energie`, 'bad');
        break;
      case 'shaftHacked': this.say(e.player, `${n} odemyká: ${SHAFTS[e.shaft].name}`, 'good'); break;
      case 'tollPaid': this.say(e.player, `${n} platí mýtné, vybírá ${s.players[e.owner].name}`); break;
      case 'fragment': this.say(e.player, `${n} získává data +${e.delta}`, 'good'); break;
      case 'interference': if (e.result === 'stalled') this.say(e.player, `${n} uvázl v rušení`, 'bad'); if (e.result === 'shielded') this.say(e.player, `${n}: stínění drží`, 'good'); break;
      case 'terminalResolved': { const o = TERMINALS[e.terminal][e.option]; this.say(e.player, `${n}: ${o.label}`); this.say(null, o.after, 'ai'); break; }
      case 'moduleBought': this.say(e.player, `${n} montuje ${MODULES[e.module].name.toLowerCase()}`, 'good'); break;
      case 'arrived': this.say(e.player, `${n} je v Jádru (${e.rank}. místo)`, 'good'); break;
      case 'finalRound': this.say(null, 'Jádro otevřeno. Dohrává se poslední kolo.', 'ai'); break;
      case 'overseerMoved': this.say(null, e.darkened.length ? `Správce zhasíná pole: ${e.darkened.length}` : 'Správce poslouchá.', 'bad'); break;
    }
  }
}

export const game = new Game();
export function useGame(): Game {
  useSyncExternalStore(game.subscribe, () => game.version);
  return game;
}
