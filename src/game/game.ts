import { useSyncExternalStore } from 'react';
import { createGame, isLegal, MODULES, SHIFTS } from '../engine/engine';
import { chooseCommand } from '../engine/bots';
import { NODES, SHAFTS } from '../engine/map';
import { CARDS, CONTRACT, EVENTS, KINDS, MISSION, MISSION_POINTS } from '../engine/content';
import { FIND } from '../engine/finds';
import { addFinds, BADGES, badgesFor, finishDaily, finishGame, LOOKS, profile } from './profile';
import { Keeper, type Topic } from './keeper';
import { dailyGame, today } from './daily';
import { canUndoRound, newSession, redo, run, Session, undo, undoRound } from '../engine/session';
import { TERMINALS } from '../engine/terminals';
import type { BotLevel, Command, GameEvent, GameOptions, GameState, Source } from '../engine/types';
import type { Board, Graphics } from '../board/board';
import { recorder } from './recorder';
import { setMood, setSound, sfx, startAudio } from './audio';

export interface LogLine { id: number; player: number | null; text: string; tone?: 'good' | 'bad' | 'ai'; /** Čí tah to byl a v kolikátém kole; podle toho se záznam skládá do skupin. */ turn?: { player: number; round: number } }
export interface Settings { sound: boolean; reduced: boolean; speed: 1 | 2 | 4; advisor: boolean; follow: boolean; graphics: Graphics; /** Situace, které už hráči vysvětlila první rada. */ seen: string[]; /** Vzhled figurky, odemyká se nálezy. */ look: string }
/** Kolik který tah vynesl; z toho je na konci nejlepší tah hry. */
export interface Turn { round: number; player: number; gain: number; why: [Source, number][] }
/** Co se během hry sbírá pro závěrečnou obrazovku. */
interface Story { turns: Turn[]; start: Record<Source, number> | null; fresh: string[]; daily: string | null }
const SAVE = 'vypadek.save.v5', SETTINGS = 'vypadek.settings.v1';

const store = {
  get<T>(k: string): T | null { try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* soukromý režim: hra běží dál, jen se neuloží */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* viz výše */ } },
};
/** Kde v záznamu začal který krok a které kolo, aby Zpět smazalo i řádky vrácených tahů. */
interface Marks { steps: number[]; rounds: number[]; undone: LogLine[][] }
interface Save { session: Session; log: LogLine[]; marks?: Marks; logId?: string; story?: Story }
function readSave(): Save | null {
  const s = store.get<Save>(SAVE);
  // Uložená hra z jiné verze mapy by odkazovala na neexistující pole.
  return s?.session?.state?.players?.every(p => NODES[p.node] && 'explore' in p.tally && 'finds' in p) ? s : null;
}

const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Kolikrát rychleji než člověk hrají boti: celý tah má být do tří sekund. */
const BOT_PACE = 2.8;

class Game {
  /** Co se hráčům stalo během cizích tahů; ukáže se jim, až budou na tahu. */
  meanwhile: string[][] = [];
  session: Session | null = null;
  /** Stav, který vidí hráč: za `session` se zpožďuje, dokud běží animace. */
  view: GameState | null = null;
  busy = false;
  rolling: readonly [number, number] | null = null;
  /** Kolikátý hod v téhle partii běží. Klíč animace kostek: nový hod = jedno zakutálení, nic jiného ho spustit nesmí. */
  rolls = 0;
  /** Kostky se právě kutálí (jen po dobu animace hodu). */
  tumbling = false;
  paused = false;
  skipping = false;
  banner: { player: number; id: number } | null = null;
  log: LogLine[] = [];
  /** Řádky novější než tohle číslo se ještě neukazují: záznam nesmí prozradit výsledek dřív než animace. */
  private revealed = Infinity;
  private turn: { player: number; round: number } | undefined;
  get shownLog(): LogLine[] { return this.revealed === Infinity ? this.log : this.log.filter(l => l.id <= this.revealed); }
  private marks: Marks = { steps: [], rounds: [], undone: [] };
  settings: Settings = { sound: true, reduced: prefersReduced, speed: 1, advisor: true, follow: true, graphics: 'auto', seen: [], look: '', ...store.get<Partial<Settings>>(SETTINGS) };
  /** Vyhlášení směny čekající na potvrzení. */
  ceremony: Extract<GameEvent, { e: 'shiftEnded' }> | null = null;
  private ceremonyDone: (() => void) | null = null;
  /** Krátké oznámení uprostřed obrazovky. */
  toast: { id: number; title: string; text: string; color?: string; ms: number } | null = null;
  private waiting: { title: string; text: string; color?: string; ms: number }[] = [];
  /** Co člověk právě našel v datech; `fresh` jsou nálezy, které v albu ještě nebyly. */
  found: { id: number; ids: string[]; fresh: string[] } | null = null;
  story: Story = { turns: [], start: null, fresh: [], daily: null };
  /** Dosavadní nejlepší výsledek dnešní výzvy, když hra právě skončila. */
  dailyBest: number | null = null;
  private keeper = new Keeper();
  /** Na začátku hry se představí případ směny. */
  brief: number | null = null;
  board: Board | null = null;
  version = 0;
  private subs = new Set<() => void>();
  private run = 0;
  private lid = 0;
  /** Pro záznam: kdy skončila poslední animace, jak trvala, a kdy se naposledy něco stalo. */
  private idleFrom = 0;
  private lastAnim = 0;
  private lastCmd = '';
  private alive = Date.now();
  private stuck = false;

  constructor() { if (typeof window !== 'undefined') setInterval(() => this.watch(), 5000); }
  /** Hlídač: když má hra sama pokračovat a nic se neděje, zapíše to do záznamu. */
  private watch() {
    const s = this.session?.state;
    const waits = !s || s.phase === 'over' || this.paused || this.ceremony || document.hidden || (!this.busy && s.players[s.current].control === 'human');
    if (s && !document.hidden && !this.paused && this.canAct && s.phase !== 'terminal' && Date.now() - this.idleFrom > 75_000) this.remark('slow');
    if (waits) { this.alive = Date.now(); this.stuck = false; return; }
    const seconds = Math.round((Date.now() - this.alive) / 1000);
    // Bez vykreslování (zakryté okno) animace nemůžou běžet; to není chyba hry.
    if (this.board && !this.board.drawing) { this.alive = Date.now(); return; }
    if (seconds > 25 && !this.stuck) { this.stuck = true; recorder.add({ k: 'stuck', t: recorder.now(), phase: s.phase, last: this.lastCmd, seconds }); recorder.keep(); }
  }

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
    b.setGraphics(this.settings.graphics);
    b.setLook(this.settings.look);
    b.paused = this.paused;
    b.sync(this.view, true);
  }
  private applySettings() {
    if (!this.board) return;
    this.board.reduced = this.settings.reduced;
    this.board.follow = this.settings.follow;
    // Tahy botů běží svižněji, ať se na ně nečeká půl hry.
    const s = this.session?.state, bot = !!s && s.players[s.current].control !== 'human';
    this.board.speed = this.settings.speed * (bot ? BOT_PACE : 1);
  }
  set(p: Partial<Settings>) {
    this.settings = { ...this.settings, ...p };
    store.set(SETTINGS, this.settings);
    if (p.sound !== undefined) setSound(p.sound);
    if (p.graphics) this.board?.setGraphics(p.graphics);
    if (p.look !== undefined) this.board?.setLook(p.look);
    this.applySettings();
    this.emit();
  }

  startDaily(name: string) { const day = today(); this.start(dailyGame(day, name), day); }
  start(o: GameOptions, daily: string | null = null) {
    this.story = { turns: [], start: null, fresh: [], daily };
    this.keeper.reset();
    const log: LogLine[] = [{ id: ++this.lid, player: null, text: 'Nouzové napájení aktivní. Řídicí AI odpovídá.', tone: 'ai' }];
    this.load(newSession(createGame(o)), log, { steps: [], rounds: [this.lid], undone: [] });
    const id = this.brief = ++this.lid;
    this.emit();
    setTimeout(() => { if (this.brief === id) this.closeBrief(); }, 11000);
  }
  closeBrief() { this.brief = null; this.emit(); }
  closeFound() { this.found = null; this.emit(); }
  resume() {
    const s = readSave();
    if (!s) return;
    const marks = s.marks ?? { steps: [], rounds: [], undone: [] };
    this.lid = Math.max(0, ...s.log.map(l => l.id), ...marks.steps, ...marks.rounds);
    this.story = s.story ?? { turns: [], start: null, fresh: [], daily: null };
    this.keeper.reset();
    this.load(s.session, s.log, marks, s.logId);
  }
  private load(session: Session, log: LogLine[], marks: Marks, logId?: string) {
    recorder.begin(session.state, logId);
    this.idleFrom = this.alive = Date.now(); this.lastAnim = 0;
    startAudio();
    setSound(this.settings.sound);
    this.meanwhile = [];
    this.run++;
    Object.assign(this, { session, view: session.state, log, marks, busy: false, rolling: null, rolls: 0, tumbling: false, revealed: Infinity, paused: false, skipping: false, ceremony: null, ceremonyDone: null, toast: null, waiting: [], found: null, brief: null });
    if (this.board) { this.board.paused = false; this.board.skipping = false; this.board.sync(session.state, true); this.board.resetView(); }
    this.story.start ??= { ...session.state.players[session.state.current].tally };
    this.dailyBest = null;
    this.setTheMood();
    this.showBanner(session.state.current);
    this.save();
    this.emit();
    void this.botTurn();
  }
  quit() {
    recorder.add({ k: 'note', t: recorder.now(), what: 'odchod do menu' });
    recorder.keep();
    this.run++;
    setMood({ on: false });
    Object.assign(this, { session: null, view: null, busy: false, rolling: null, tumbling: false, revealed: Infinity, paused: false, banner: null, skipping: false, ceremony: null, ceremonyDone: null, toast: null, waiting: [], found: null, brief: null });
    if (this.board) { this.board.paused = false; this.board.sync(null); this.board.resetView(); }
    this.emit();
  }
  private save() {
    if (!this.session) return;
    if (this.session.state.phase === 'over') store.del(SAVE);
    else store.set(SAVE, { session: this.session, log: this.log, marks: this.marks, logId: recorder.id, story: this.story });
  }
  /** Hudba podle toho, kde člověk je a kolik zbývá času. */
  private setTheMood() {
    const s = this.session?.state;
    if (!s) return;
    const me = s.players[s.current].control === 'human' ? s.players[s.current] : s.players.find(p => p.control === 'human') ?? s.players[s.current];
    const left = s.shiftLen * SHIFTS - s.round, cargo = me.cargo[0] + me.cargo[1] + me.cargo[2];
    setMood({ on: s.phase !== 'over', zone: NODES[me.node].zone, shift: s.shift, heat: Math.min(1, (s.shift - 1) * 0.18 + cargo * 0.05 + (left < 5 ? 0.35 : 0)) });
  }
  /** Správce promluví: do záznamu a krátce na místo pro oznámení. */
  private voice(text: string | null) {
    if (!text) return;
    this.say(null, text, 'ai');
    if (!this.skipping && this.waiting.length < 2) this.say2('Správce', text, '#bcd3dd', 4200);
  }
  private remark(t: Topic) { const s = this.session?.state; if (s) this.voice(this.keeper.say(t, s.round)); }
  /** Uzavře tah a zapíše, co vynesl. */
  private closeTurn(was: GameState, now: GameState) {
    const i = was.current, from = this.story.start, p = now.players[i];
    if (from) {
      const why = (Object.keys(p.tally) as Source[]).filter(k => k !== 'awards' && k !== 'finish').map(k => [k, p.tally[k] - from[k]] as [Source, number]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      this.story.turns = [...this.story.turns, { round: was.round, player: i, gain: why.reduce((n, x) => n + x[1], 0), why }];
    }
    this.story.start = { ...now.players[now.current].tally };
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
    this.applySettings();
    const was = this.session.state, began = Date.now();
    recorder.add({ k: 'cmd', t: recorder.now(), wait: began - this.idleFrom, anim: this.lastAnim, player: was.current, phase: was.phase, c, ev: events });
    if (c.t === 'endTurn') recorder.keep();
    this.lastCmd = c.t; this.alive = began;
    if (c.t === 'rollDice') this.meanwhile[was.current] = [];
    if (c.t === 'endTurn') this.closeTurn(was, session.state);
    const before = this.lid, newRound = session.rounds !== this.session.rounds;
    this.session = session;
    this.busy = true;
    this.turn = { player: was.current, round: was.round };
    this.revealed = this.lid;
    const reveal = events.map(e => { this.note(e, session.state); return this.lid; });
    this.marks = {
      steps: session.past.length ? [...this.marks.steps, before] : [],
      rounds: newRound ? [...this.marks.rounds, this.lid].slice(-session.rounds.length) : this.marks.rounds,
      undone: [],
    };
    this.save();
    this.emit();
    for (const [i, e] of events.entries()) {
      const rolled = e.e === 'diceRolled';
      if (rolled) this.brief = null;
      if (rolled) { this.rolling = e.dice; this.rolls++; this.tumbling = !this.skipping; this.emit(); }
      if (e.e === 'turnStarted') { this.rolling = null; this.view = session.state; this.showBanner(e.player); this.emit(); }
      this.cheer(e, session.state);
      this.voice(this.keeper.react(e, session.state));
      this.gossip(e, session.state, was);
      // Chyba v animaci nesmí zastavit partii: zapíše se a hraje se dál.
      try { await this.board?.play(e); } catch (x) { recorder.add({ k: 'error', t: recorder.now(), what: `animace ${e.e}: ${x}`, stack: (x as Error)?.stack }); }
      // Na pomalém počítači může jediný dlouhý snímek spolknout celou animaci; kostky se ale musí vždycky zakutálet.
      if (rolled && !this.skipping) await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))), new Promise(r => setTimeout(r, 1500))]);
      this.alive = Date.now();
      if (token !== this.run) return;
      if (rolled || reveal[i] !== (reveal[i - 1] ?? before)) { this.tumbling = false; this.revealed = reveal[i]; this.emit(); }
      if (e.e === 'shiftEnded' && !e.last) await this.hold(e);
      if (token !== this.run) return;
    }
    this.view = session.state;
    this.busy = false;
    this.setTheMood();
    this.idleFrom = this.alive = Date.now(); this.lastAnim = this.idleFrom - began;
    this.rolling = null; this.tumbling = false; this.revealed = Infinity;
    this.board?.sync(session.state);
    if (session.state.phase === 'over') { recorder.add({ k: 'note', t: recorder.now(), what: 'konec hry' }); recorder.keep(); sfx.win(); this.endSkip(); this.finish(session.state); finishGame(session.state).forEach(b => this.badge(b)); }
    this.emit();
    await this.botTurn();
  }
  private finish(s: GameState) {
    const me = s.players.find(p => p.control === 'human');
    if (this.story.daily && me) this.dailyBest = finishDaily(this.story.daily, me.score);
  }
  private async hold(e: Extract<GameEvent, { e: 'shiftEnded' }>) {
    const humans = this.session!.state.players.some(p => p.control === 'human');
    this.endSkip();
    this.ceremony = e;
    // Pod vyhlášením zůstává stará směna, jen s novými body: další případ se nesmí prozradit předem.
    if (this.view) this.view = { ...this.view, players: this.view.players.map((p, i) => ({ ...p, score: this.session!.state.players[i].score })) };
    this.emit();
    sfx.win();
    await new Promise<void>(done => { this.ceremonyDone = done; if (!humans) setTimeout(done, 4000 / this.settings.speed); });
    this.ceremony = null; this.ceremonyDone = null;
    this.emit();
  }
  closeCeremony() { this.ceremonyDone?.(); }
  private say2(title: string, text: string, color?: string, ms = 3200) {
    this.waiting = [...this.waiting, { title, text, color, ms }].slice(-3);
    if (!this.toast) this.nextToast();
  }
  /** Oznámení jdou po jednom; když jich čeká víc, každé je na obrazovce kratší dobu. */
  private nextToast() {
    const x = this.waiting.shift(), id = ++this.lid;
    const ms = !x ? 0 : this.waiting.length ? Math.min(x.ms, 2000) : x.ms;
    this.toast = x ? { ...x, id, ms } : null;
    this.emit();
    if (x) setTimeout(() => { if (this.toast?.id === id) this.nextToast(); }, ms);
  }
  private badge(id: string) { this.say(null, `Odznak: ${BADGES[id].name}`, 'good'); this.say2(`Odznak: ${BADGES[id].name}`, BADGES[id].desc, '#ffc24a', 4200); }
  /** Oznámení, která si zaslouží pozornost. */
  private cheer(e: GameEvent, s: GameState) {
    badgesFor(e, s).forEach(b => this.badge(b));
    if (e.e === 'fragment' && e.finds.length && s.players[e.player].control === 'human') {
      const id = ++this.lid;
      const had = profile().finds.length, fresh = addFinds(e.finds), now = had + fresh.length;
      this.story.fresh = [...this.story.fresh, ...fresh];
      LOOKS.filter(l => l.need > had && l.need <= now).forEach(l => this.say2(`Nový vzhled: ${l.name}`, 'Najdeš ho v albu nálezů.', '#ffd36a', 4200));
      this.found = { id, ids: e.finds, fresh };
      this.brief = null;
      this.emit();
      setTimeout(() => { if (this.found?.id === id) this.closeFound(); }, 7500);
    }
    if (this.skipping) return;
    const n = 'player' in e ? s.players[e.player].name : '';
    if (e.e === 'uploaded' && e.points) this.say2(`+${e.points}`, `${n} nahrává data${e.sets ? ', úplná sbírka!' : ''}`, '#63d2ff');
    if (e.e === 'contractDone') this.say2('Zakázka splněna', `${n}: ${CONTRACT[e.id].title} (+${CONTRACT[e.id].points})`, '#6dffb0');
    if (e.e === 'missionDone') this.say2(e.step === 2 ? `Případ uzavřen: ${MISSION[e.id].title}` : `Případ, krok ${e.step + 1} ze 3`, `${n} bere ${MISSION_POINTS[MISSION[e.id].shift][e.step]} bodů. ${MISSION[e.id].steps[e.step].after}`, '#ffd36a', 5500);
    if (e.e === 'duelFought') this.say2(`Duel ${e.rolls[0]} : ${e.rolls[1]}`, `Vítězí ${s.players[e.won ? e.player : e.rival].name}`, '#ffd36a');
    if (e.e === 'shiftStarted') this.say2(e.shift === SHIFTS ? 'Poslední směna' : `Směna ${e.shift}`, e.shift === SHIFTS ? 'Nahraná data mají hodnotu 150 %.' : 'Šachty se znovu zamkly.', '#ffc24a', 4200);
  }
  /** Zapíše každému člověku, co mu cizí tah vzal, dal nebo vyfoukl. */
  private gossip(e: GameEvent, s: GameState, was: GameState) {
    const who = was.players[was.current].name;
    was.players.forEach((q, i) => {
      if (q.control !== 'human' || i === was.current) return;
      const add = (t: string) => { (this.meanwhile[i] ??= []).push(t); };
      if (e.e === 'energy' && e.player === i && e.why === 'sabotage') add(`${e.delta} energie (${who})`);
      if (e.e === 'boost' && e.player === i && e.delta < 0) add(`pohyb ${e.delta} (${who})`);
      if (e.e === 'tollPaid' && e.owner === i) add(`mýtné +1 (${who})`);
      if (e.e === 'swapped' && e.other === i) add(`${who} si s tebou mění místo`);
      if (e.e === 'duelFought' && e.rival === i) add(e.won ? `${who} vyhrává duel${e.stolen ? ` a bere ti data: ${e.stolen}` : ''}` : `duel s hráčem ${who} je tvůj${e.stolen ? `, bereš data: ${e.stolen}` : ''}`);
      if (e.e === 'missionDone') add(`krok případu má ${s.players[e.player].name}`);
    });
  }
  private endSkip() { if (!this.skipping) return; this.skipping = false; if (this.board) this.board.skipping = false; }

  private async botTurn() {
    const s = this.session?.state, token = this.run;
    if (!s || s.phase === 'over') return;
    const who = s.players[s.current].control;
    this.applySettings();
    if (who === 'human') { this.endSkip(); this.emit(); return; }
    const think = s.phase === 'roll' ? 300 : s.phase === 'assign' || s.phase === 'branch' ? 700 : s.phase === 'terminal' ? 900 : 200;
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
    this.jump(undo(this.session!), 'undo');
  }
  redo() {
    if (!this.canRedo) return;
    const { steps, rounds, undone: [lines = [], ...undone] } = this.marks;
    this.marks = { steps: [...steps, this.lid], rounds, undone };
    this.log = [...this.log, ...lines.map(l => ({ ...l, id: ++this.lid }))].slice(-60);
    this.jump(redo(this.session!), 'redo');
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
    this.jump(undoRound(this.session!), 'undoRound'); this.say(null, 'Kolo vráceno. Náhoda si pamatuje, kostky padnou stejně.', 'ai'); this.emit(); void this.botTurn(); } }
  private jump(x: Session, what: 'undo' | 'redo' | 'undoRound') {
    recorder.add({ k: 'jump', t: recorder.now(), what, state: x.state });
    this.idleFrom = this.alive = Date.now(); this.lastAnim = 0;
    sfx.relay();
    this.session = x;
    if (what === 'undoRound') {
      this.story.turns = this.story.turns.filter(t => t.round < x.state.round || (t.round === x.state.round && t.player < x.state.current));
      this.story.start = { ...x.state.players[x.state.current].tally };
    }
    if (what !== 'redo') this.remark('undo');
    this.setTheMood();
    this.meanwhile = [];
    this.view = x.state;
    this.rolling = null; this.tumbling = false; this.revealed = Infinity;
    this.board?.sync(x.state);
    this.save();
    this.emit();
  }
  togglePause() {
    if (!this.view || this.view.phase === 'over') return;
    this.paused = !this.paused;
    recorder.add({ k: 'note', t: recorder.now(), what: this.paused ? 'pauza' : 'konec pauzy' });
    if (this.board) this.board.paused = this.paused;
    sfx.relay();
    this.emit();
  }
  /** Dožene vše až k dalšímu rozhodnutí člověka. */
  skip() {
    if (!this.board || this.paused || (!this.busy && this.human)) return;
    this.skipping = true;
    recorder.add({ k: 'note', t: recorder.now(), what: 'přeskočení' });
    this.board.skip();
    this.emit();
  }

  private say(player: number | null, text: string, tone?: LogLine['tone']) { this.log = [...this.log, { id: ++this.lid, player, text, tone, turn: this.turn }].slice(-60); }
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
      case 'fragment': this.say(e.player, `${n} bere data (${KINDS[e.kind].name.toLowerCase()}): ${e.finds.map(f => FIND[f].title).join(', ') || `+${e.delta}`}`, 'good'); break;
      case 'vault': if (e.result === 'opened') this.say(e.player, `${n} otevírá trezor`, 'good'); if (e.result === 'alarm') this.say(e.player, `${n} spouští v trezoru poplach a bere jen jedny data`, 'bad'); if (e.result === 'left') this.say(e.player, `${n} nechává trezor být`); if (e.result === 'poor') this.say(e.player, `${n} nemá energii na trezor`, 'bad'); break;
      case 'tube': this.say(e.player, `${n} letí potrubím o ${e.path.length} pole dál`, 'good'); break;
      case 'missionDone': this.say(e.player, `${n} plní krok případu: ${MISSION[e.id].steps[e.step].text}`, 'good'); this.say(null, MISSION[e.id].steps[e.step].after, 'ai'); break;
      case 'dataLost': this.say(e.player, `${n} ztrácí data v rušení`, 'bad'); break;
      case 'cardGift': this.say(e.player, e.card ? `${n} dostává kartu ${CARDS[e.card].name}` : `${n} má karet plnou ruku`, 'good'); break;
      case 'contractSwapped': this.say(e.player, `${n} mění zakázku: ${CONTRACT[e.to].title}`); break;
      case 'interference': if (e.result === 'paid') this.say(e.player, `${n} opravuje rušení`); if (e.result === 'stalled') this.say(e.player, `${n} čeká, až rušení přejde`, 'bad'); if (e.result === 'shielded') this.say(e.player, `${n}: stínění drží`, 'good'); break;
      case 'terminalResolved': { const o = TERMINALS[e.terminal][e.option]; this.say(e.player, `${n}: ${o.label}`); this.say(null, o.after, 'ai'); break; }
      case 'moduleBought': this.say(e.player, `${n} montuje ${MODULES[e.module].name.toLowerCase()}`, 'good'); break;
      case 'uploaded': this.say(e.player, `${n} nahrává data za ${e.points} b.`, 'good'); break;
      case 'contractDone': this.say(e.player, `${n} plní zakázku: ${CONTRACT[e.id].title}`, 'good'); break;
      case 'combo': if (e.n >= 3) this.say(e.player, `${n}: série ${e.n}×`, 'good'); break;
      case 'crate': this.say(e.player, e.card ? `${n} bere zásilku: ${CARDS[e.card].name}` : `${n} bere zásilku, ruka je plná`, 'good'); break;
      case 'cardPlayed': this.say(e.player, `${n} hraje: ${CARDS[e.card].name}${e.target === undefined ? '' : ' na: ' + s.players[e.target].name}`); break;
      case 'cardBought': this.say(e.player, `${n} kupuje kartu`); break;
      case 'overclocked': this.say(e.player, `${n} přetaktoval pohon, +1 pole`); break;
      case 'duelFought': this.say(e.player, e.won ? `${n} vyhrává duel (${e.rolls.join(':')})` : `${n} prohrává duel (${e.rolls.join(':')})`, e.won ? 'good' : 'bad'); break;
      case 'stationEvent': this.say(null, `${EVENTS[e.id].name}: ${EVENTS[e.id].desc}`, 'ai'); break;
      case 'shiftEnded': this.say(null, `Konec směny ${e.shift}.`, 'ai'); break;
      case 'relief': this.say(e.player, `${n} dostává nouzový příděl`, 'good'); break;
      case 'overseerMoved': this.say(null, e.darkened.length ? `Správce zhasíná pole: ${e.darkened.length}` : 'Správce poslouchá.', 'bad'); break;
    }
  }
}

export const game = new Game();
export function useGame(): Game {
  useSyncExternalStore(game.subscribe, () => game.version);
  return game;
}
