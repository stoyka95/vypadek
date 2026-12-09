import { NODES, SHAFTS, MAP } from '../engine/map';
import { CARDS, EVENTS, KINDS, kindOfZone } from '../engine/content';
import type { GameEvent, GameState } from '../engine/types';
import { C, drawGlow, iso, onFloor, PLAYER_COLORS, PLAYER_SIDES, poly, Pt, rgba, U, WORLD, ellipse } from './iso';
import { CORE, EDGES, LAMPS, renderStation, TYPE_COLOR } from './station';
import { sfx } from '../game/audio';

interface Drone { x: number; y: number; z: number; tx: number; ty: number; busy: boolean; trail: { x: number; y: number; z: number; t: number }[] }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number }
interface Float { x: number; y: number; text: string; color: string; t: number }
interface Ring { x: number; y: number; z: number; color: string; t: number; dur: number; max: number }
export interface Insets { l: number; r: number; t: number; b: number }
export type Anchor = { node: string; el: HTMLElement; dy?: number };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const PAD_Z = 0.11;

/** Plátno s hrou. Vlastní herní hodiny: pauza je zastaví, rychlost je násobí, přeskočení je dožene. */
export class Board {
  private ctx: CanvasRenderingContext2D;
  private station!: HTMLCanvasElement;
  private mask = document.createElement('canvas');
  private maskCtx = this.mask.getContext('2d')!;
  private raf = 0;
  private last = 0;
  private clock = 0;          // herní čas pro animace událostí
  private amb = 0;            // čas prostředí
  private sleeps: { at: number; done: () => void }[] = [];
  private drones: Drone[] = [];
  private parts: Particle[] = [];
  private floats: Float[] = [];
  private rings: Ring[] = [];
  private motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: 0.4 + Math.random() * 1.4, p: Math.random() * 9 }));
  private state: GameState | null = null;
  private owners: Record<string, { color: string; at: number }> = {};
  private hack: { shaft: string; color: string; t0: number; dur: number } | null = null;
  private eye: { x: number; y: number } | null = null;
  private dark = new Set<string>();
  private glitch = 0;
  private shock = 0;
  private power = 0;          // náběh osvětlení 0..1
  private cam = { x: 0, y: 0, k: 1 };
  private user: { x: number; y: number; k: number } | null = null;
  private insets: Insets = { l: 0, r: 0, t: 0, b: 0 };
  private dpr = 1;
  private w = 1;
  private h = 1;
  private anchors: Anchor[] = [];
  private hover: string | null = null;
  private crates = new Map<string, number>();
  private bolts: { a: number; b: number; t: number }[] = [];
  private streams: { x: number; y: number; t: number }[] = [];
  private wash: { color: string; t: number } | null = null;
  /** Kreslí prohlížeč právě teď? V zakrytém okně snímky zastaví. */
  get drawing() { return performance.now() - this.last < 2000; }
  targets: { node: string; color: string }[] = [];
  preview: { nodes: string[]; ends: string[]; color: string } | null = null;
  paused = false;
  speed = 1;
  skipping = false;
  reduced = false;
  attract = false;
  onHover: (node: string | null, x: number, y: number) => void = () => {};
  onPick: (node: string) => void = () => {};

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    this.build();
    document.fonts?.load('800 20px "Big Shoulders Stencil Display"', 'ÁŘÍ').then(() => this.build()).catch(() => {});
    this.bindPointer();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private build() {
    this.station = renderStation(Math.min(2.2, Math.max(1.4, (window.devicePixelRatio || 1) * 1.15)));
  }
  destroy() { cancelAnimationFrame(this.raf); }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    Object.assign(this.cam, this.desired());
  }
  setInsets(i: Insets) { this.insets = i; }
  setAnchors(a: Anchor[]) { this.anchors = a; }

  // ---- kamera ----
  private desired() {
    const { l, r, t, b } = this.insets;
    const vw = this.w - l - r, vh = this.h - t - b;
    const fit = Math.min(vw / (U * 34.8), vh / (WORLD.h - U * 0.6));
    const cx = l + vw / 2, cy = t + vh / 2;
    if (this.user) return { ...this.user };
    let k = fit, fx = U * 1.8, fy = WORLD.y + WORLD.h / 2;
    if (fit < 0.55 && this.state && !this.attract) { // malá obrazovka: kamera sleduje dron
      k = 0.82;
      const d = this.drones[this.state.current];
      if (d) [fx, fy] = iso(d.x, d.y);
    }
    if (this.attract) { k = Math.max(fit, (this.h / WORLD.h) * 1.05); fx += Math.sin(this.amb * 0.08) * 60; fy += Math.cos(this.amb * 0.06) * 20; }
    return { x: cx - fx * k, y: cy - fy * k, k };
  }
  resetView() { this.user = null; }
  get following() { return !this.user; }
  zoom(f: number, px = this.w / 2, py = this.h / 2) {
    const u = this.user ?? { ...this.cam };
    const k = Math.min(3, Math.max(0.3, u.k * f));
    this.user = { k, x: px - ((px - u.x) * k) / u.k, y: py - ((py - u.y) * k) / u.k };
  }
  private bindPointer() {
    const pts = new Map<number, Pt>();
    let moved = 0, dist = 0;
    const at = (e: PointerEvent): Pt => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    this.cv.addEventListener('pointerdown', e => { pts.set(e.pointerId, at(e)); this.cv.setPointerCapture(e.pointerId); moved = 0; dist = 0; });
    this.cv.addEventListener('pointermove', e => {
      const p = at(e), o = pts.get(e.pointerId);
      if (o) {
        const dx = p[0] - o[0], dy = p[1] - o[1];
        moved += Math.hypot(dx, dy);
        pts.set(e.pointerId, p);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (dist) this.zoom(d / dist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          dist = d;
        } else if (moved > 6) { const u = this.user ?? { ...this.cam }; this.user = { ...u, x: u.x + dx, y: u.y + dy }; Object.assign(this.cam, this.user); }
        return;
      }
      const n = this.pick(p);
      if (n !== this.hover) { this.hover = n; this.onHover(n, p[0], p[1]); this.cv.style.cursor = n && this.targets.some(t => t.node === n) ? 'pointer' : ''; }
    });
    const up = (e: PointerEvent) => {
      const p = at(e);
      pts.delete(e.pointerId);
      if (moved < 7 && e.type === 'pointerup') {
        const n = this.pick(p);
        if (n) this.onPick(n);
        if (e.pointerType === 'touch') this.onHover(n, p[0], p[1]);
      }
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('pointerleave', () => { this.hover = null; this.onHover(null, 0, 0); });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); const r = this.cv.getBoundingClientRect(); this.zoom(Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  }
  private pick([px, py]: Pt): string | null {
    const x = (px - this.cam.x) / this.cam.k, y = (py - this.cam.y) / this.cam.k;
    let best: string | null = null, bd = 1;
    for (const n of MAP.nodes) {
      const [nx, ny] = iso(n.x, n.y, PAD_Z);
      const d = Math.abs(x - nx) / (U * 0.9) + Math.abs(y - ny) / (U * 0.5);
      if (d < bd) { bd = d; best = n.id; }
    }
    return best;
  }
  screen(node: string, z = 0): Pt {
    const n = NODES[node], [x, y] = iso(n.x, n.y, z);
    return [x * this.cam.k + this.cam.x, y * this.cam.k + this.cam.y];
  }

  // ---- stav ----
  private spot(s: GameState, i: number): Pt {
    const p = s.players[i], n = NODES[p.node];
    const same = s.players.filter(q => q.node === p.node).map(q => q.id);
    if (same.length === 1) return [n.x, n.y];
    const a = (same.indexOf(i) / same.length) * Math.PI * 2 - Math.PI / 4;
    return [n.x + Math.cos(a) * 0.38, n.y + Math.sin(a) * 0.38];
  }
  /** Nastaví zobrazený stav; figurky, které se nehýbou, dojedou na místo. */
  sync(s: GameState | null, hard = false) {
    this.state = s;
    if (!s) { this.drones = []; this.eye = null; this.dark.clear(); this.crates.clear(); this.owners = {}; return; }
    if (this.drones.length !== s.players.length) { this.drones = s.players.map(() => ({ x: 0, y: 0, z: 0, tx: 0, ty: 0, busy: false, trail: [] })); hard = true; }
    s.players.forEach((_, i) => {
      const [x, y] = this.spot(s, i), d = this.drones[i];
      d.tx = x; d.ty = y; d.busy = false;
      if (hard) { d.x = x; d.y = y; d.z = 0; d.trail = []; }
    });
    const owners: typeof this.owners = {};
    for (const [x, o] of Object.entries(s.owners)) owners[x] = this.owners[x] ?? { color: PLAYER_COLORS[o], at: -99 };
    this.owners = owners;
    this.crates = new Map(s.crates.map(x => [x.node, this.crates.get(x.node) ?? -99]));
    this.dark = new Set(s.overseer?.dark ?? []);
    if (s.overseer) { const n = NODES[s.overseer.node]; this.eye = { x: n.x, y: n.y }; } else this.eye = null;
    if (hard) { this.power = this.reduced ? 1 : 0; this.parts = []; this.floats = []; this.rings = []; this.hack = null; }
  }

  // ---- herní hodiny ----
  sleep(ms: number): Promise<void> {
    if (this.skipping) return Promise.resolve();
    return new Promise(done => this.sleeps.push({ at: this.clock + ms / 1000, done }));
  }
  private async tween(ms: number, f: (t: number) => void) {
    const t0 = this.clock;
    while (!this.skipping) {
      const t = Math.min(1, ((this.clock - t0) * 1000) / ms);
      f(t);
      if (t >= 1) return;
      await this.sleep(1);
    }
    f(1);
  }
  skip() { this.skipping = true; this.sleeps.splice(0).forEach(s => s.done()); }

  // ---- animace událostí ----
  async play(ev: GameEvent): Promise<void> {
    const drone = 'player' in ev ? this.drones[ev.player] : undefined;
    const col = 'player' in ev ? PLAYER_COLORS[ev.player] : C.azure;
    const at = (): Pt => (drone ? iso(drone.x, drone.y, 0.9) : [0, 0]);
    switch (ev.e) {
      case 'diceRolled': sfx.dice(); await this.sleep(950); break;
      case 'diceAssigned':
        sfx.relay();
        if (ev.stalled) this.float(at(), 'bez pohybu', C.danger);
        await this.sleep(160);
        break;
      case 'energy': {
        this.float(at(), `${ev.delta > 0 ? '+' : '−'}${Math.abs(ev.delta)} energie`, ev.delta > 0 ? C.phosphor : C.danger);
        if (ev.delta > 0 && drone) {
          sfx.energy();
          if (ev.why === 'power') this.rings.push({ x: drone.x, y: drone.y, z: PAD_Z, color: C.phosphor, t: 0, dur: 0.8, max: 1.4 });
          this.burst(drone.x, drone.y, 0.4, C.phosphor, ev.why === 'power' ? 22 : 8, 60);
        } else sfx.relay();
        await this.sleep(ev.why === 'power' ? 420 : 240);
        break;
      }
      case 'moved': {
        if (!drone) break;
        const b = NODES[ev.to], x0 = drone.x, y0 = drone.y;
        drone.busy = true;
        const dur = 190 + Math.hypot(b.x - x0, b.y - y0) * 75;
        await this.tween(dur, t => {
          const e = ease(t);
          drone.x = x0 + (b.x - x0) * e; drone.y = y0 + (b.y - y0) * e; drone.z = Math.sin(Math.PI * t) * 0.55;
          drone.trail.push({ x: drone.x, y: drone.y, z: drone.z, t: this.clock });
        });
        drone.tx = b.x; drone.ty = b.y; drone.z = 0;
        sfx.step();
        this.rings.push({ x: b.x, y: b.y, z: PAD_Z, color: col, t: 0, dur: 0.45, max: 0.75 });
        await this.sleep(40);
        break;
      }
      case 'shaftHacked': {
        this.hack = { shaft: ev.shaft, color: col, t0: this.clock, dur: 1.2 };
        sfx.hack();
        await this.sleep(1200);
        this.hack = null;
        this.owners = { ...this.owners, [ev.shaft]: { color: col, at: this.clock } };
        const e = NODES[SHAFTS[ev.shaft].entry];
        this.rings.push({ x: e.x, y: e.y, z: PAD_Z, color: col, t: 0, dur: 0.9, max: 2 });
        this.burst(e.x, e.y, 0.3, col, 30, 90);
        sfx.unlock();
        await this.sleep(500);
        break;
      }
      case 'tollPaid': {
        this.float(at(), `mýtné −1`, C.danger);
        const o = this.drones[ev.owner];
        if (o) this.float(iso(o.x, o.y, 0.9), 'mýtné +1', C.phosphor);
        sfx.energy();
        await this.sleep(350);
        break;
      }
      case 'fragment':
        this.float(at(), `+${ev.delta} ${KINDS[ev.kind].name.toLowerCase()}`, KINDS[ev.kind].color);
        if (drone) { this.burst(drone.x, drone.y, 0.6, KINDS[ev.kind].color, 34, 80); this.rings.push({ x: drone.x, y: drone.y, z: 0.4, color: KINDS[ev.kind].color, t: 0, dur: 0.9, max: 1.1 }); }
        sfx.fragment();
        await this.sleep(520);
        break;
      case 'interference':
        if (ev.result === 'shielded') { this.float(at(), 'odstíněno', C.azure); if (drone) this.rings.push({ x: drone.x, y: drone.y, z: 0.4, color: C.azure, t: 0, dur: 0.7, max: 0.9 }); sfx.relay(); await this.sleep(350); break; }
        if (ev.result === 'paid') { await this.sleep(120); break; }
        this.glitch = this.reduced ? 0 : 0.5;
        sfx.noise();
        if (drone) { this.burst(drone.x, drone.y, 0.4, C.danger, 18, 70); this.rings.push({ x: drone.x, y: drone.y, z: PAD_Z, color: C.danger, t: 0, dur: 0.7, max: 1.2 }); }
        await this.sleep(450);
        break;
      case 'stall': this.float(at(), 'příští tah stojí', C.danger); await this.sleep(300); break;
      case 'boost': this.float(at(), `pohyb ${ev.delta > 0 ? '+' : '−'}${Math.abs(ev.delta)}`, ev.delta > 0 ? C.azure : C.danger); await this.sleep(300); break;
      case 'terminalOpened': sfx.terminal(); await this.sleep(250); break;
      case 'moduleBought':
        if (drone) { this.burst(drone.x, drone.y, 0.5, '#4fe0d0', 30, 70); this.rings.push({ x: drone.x, y: drone.y, z: 0.5, color: '#4fe0d0', t: 0, dur: 1, max: 1 }); }
        sfx.unlock();
        await this.sleep(500);
        break;
      case 'score': if (ev.why !== 'data') this.float(at(), `+${ev.delta} ${ev.label}`, '#ffd36a'); await this.sleep(ev.why === 'combo' ? 120 : 260); break;
      case 'combo': sfx.combo(ev.n); if (drone) this.burst(drone.x, drone.y, 0.7, col, 8 + ev.n * 5, 90); break;
      case 'comboLost': this.float(at(), 'série přerušena', C.danger); break;
      case 'contractDone': sfx.contract(); if (drone) { this.confetti(drone.x, drone.y, 40); } await this.sleep(500); break;
      case 'crateDropped': { this.crates.set(ev.node, this.clock); sfx.drop(); await this.sleep(260); break; }
      case 'crate': {
        this.crates.delete(ev.node);
        const n = NODES[ev.node];
        this.confetti(n.x, n.y, 46);
        this.float(at(), ev.card ? CARDS[ev.card].name : '+2 energie', '#ffd36a');
        sfx.gift();
        await this.sleep(650);
        break;
      }
      case 'cardBought': case 'cardPlayed': {
        if (drone) { this.rings.push({ x: drone.x, y: drone.y, z: 0.5, color: '#ffd36a', t: 0, dur: 0.9, max: 1.3 }); this.burst(drone.x, drone.y, 0.5, '#ffd36a', 22, 80); }
        this.float(at(), CARDS[ev.card].name, '#ffd36a');
        if (ev.e === 'cardPlayed' && ev.target !== undefined && this.drones[ev.target]) { const q = this.drones[ev.target]; this.bolts.push({ a: ev.player, b: ev.target, t: 0 }); this.rings.push({ x: q.x, y: q.y, z: 0.4, color: C.danger, t: -0.2, dur: 0.8, max: 1.3 }); }
        sfx.card();
        await this.sleep(600);
        break;
      }
      case 'overclocked': sfx.energy(); this.float(at(), '+1 pole', C.azure); await this.sleep(150); break;
      case 'swapped': case 'returned': {
        const pair = ev.e === 'swapped' ? [ev.player, ev.other] : [ev.player];
        const from = pair.map(i => ({ d: this.drones[i], x: this.drones[i].x, y: this.drones[i].y }));
        const to = ev.e === 'swapped' ? [from[1], from[0]] : [NODES[MAP.start]];
        sfx.unlock();
        from.forEach(f => { f.d.busy = true; });
        await this.tween(800, t => from.forEach((f, i) => {
          const e = ease(t);
          f.d.x = f.x + (to[i].x - f.x) * e; f.d.y = f.y + (to[i].y - f.y) * e; f.d.z = Math.sin(Math.PI * t) * 2.4;
          f.d.trail.push({ x: f.d.x, y: f.d.y, z: f.d.z, t: this.clock });
        }));
        from.forEach((f, i) => { f.d.tx = to[i].x; f.d.ty = to[i].y; f.d.z = 0; f.d.busy = false; });
        break;
      }
      case 'duelOffered': sfx.alarm(); this.bolts.push({ a: ev.player, b: ev.rival, t: 0 }); await this.sleep(300); break;
      case 'duelFought': {
        this.bolts.push({ a: ev.player, b: ev.rival, t: 0 });
        sfx.dice();
        await this.sleep(950);
        const w = this.drones[ev.won ? ev.player : ev.rival];
        if (w) this.confetti(w.x, w.y, 30);
        if (ev.stolen) this.float(at(), `ukradeno ${ev.stolen}`, '#ffd36a');
        (ev.won ? sfx.contract : sfx.noise)();
        await this.sleep(500);
        break;
      }
      case 'stationEvent': case 'forecast': sfx.terminal(); this.wash = { color: EVENTS[ev.id].color, t: 0 }; await this.sleep(700); break;
      case 'shiftEnded': this.shock = 1; sfx.alarm(); await this.sleep(700); break;
      case 'shiftStarted': this.owners = {}; this.dark.clear(); this.power = this.reduced ? 1 : 0.15; await this.sleep(600); break;
      case 'uploaded':
        if (ev.remote) { this.float(at(), `+${ev.points} nahráno`, C.azure); if (drone) this.streams.push({ x: drone.x, y: drone.y, t: 0 }); sfx.fragment(); await this.sleep(700); break; }
        this.shock = 1;
        this.confetti(CORE.x, CORE.y, 60 + 25 * (ev.cargo[0] + ev.cargo[1] + ev.cargo[2]));
        KINDS.forEach((k, i) => { for (let j = 0; j < ev.cargo[i]; j++) this.rings.push({ x: CORE.x, y: CORE.y, z: 0.4, color: k.color, t: -0.18 * (j + i), dur: 1.3, max: 4 }); });
        this.rings.push({ x: CORE.x, y: CORE.y, z: 0, color: C.azure, t: 0, dur: 1.6, max: 6 }, { x: CORE.x, y: CORE.y, z: 0, color: col, t: -0.2, dur: 1.6, max: 5 });
        if (drone) this.burst(drone.x, drone.y, 0.5, col, 50, 130);
        sfx.arrive();
        await this.sleep(1100);
        break;
      case 'turnStarted': if (drone) this.rings.push({ x: drone.x, y: drone.y, z: PAD_Z, color: col, t: 0, dur: 0.8, max: 1.1 }); await this.sleep(200); break;
      case 'overseerMoved':
        sfx.alarm();
        for (const id of ev.path) {
          const n = NODES[id], f = this.eye ?? { x: n.x, y: n.y }, x0 = f.x, y0 = f.y;
          await this.tween(380, t => { this.eye = { x: x0 + (n.x - x0) * ease(t), y: y0 + (n.y - y0) * ease(t) }; });
          if (ev.darkened.includes(id)) { this.dark.add(id); this.burst(n.x, n.y, 0.2, C.danger, 12, 40); sfx.noise(); }
        }
        await this.sleep(200);
        break;
    }
  }
  private confetti(x: number, y: number, n: number) {
    for (const col of ['#ffc24a', '#6dffb0', '#63d2ff', '#ff86d3']) this.burst(x, y, 0.7, col, Math.ceil(n / 4), 130);
  }
  private float([x, y]: Pt, text: string, color: string) {
    const n = this.floats.filter(f => f.t < 0.5 && Math.abs(f.x - x) < 60).length;
    this.floats.push({ x, y: y - n * 17, text, color, t: 0 });
  }
  private burst(x: number, y: number, z: number, color: string, n: number, v: number) {
    if (this.reduced) return;
    const [px, py] = iso(x, y, z);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, s = v * (0.3 + Math.random());
      const max = 0.5 + Math.random() * 0.7;
      this.parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - v * 0.6, life: max, max, color, size: 1 + Math.random() * 2.2, g: v * 1.6 });
    }
  }

  // ---- smyčka ----
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = Math.min(0.06, (now - this.last) / 1000);
    this.last = now;
    const dt = this.paused ? 0 : raw;
    this.clock += dt * this.speed;
    this.amb += this.reduced ? dt * 0.25 : dt;
    if (!this.paused) {
      const due = this.sleeps.filter(s => s.at <= this.clock || this.skipping);
      if (due.length) { this.sleeps = this.sleeps.filter(s => !due.includes(s)); due.forEach(s => s.done()); }
    }
    this.step(dt, dt * this.speed);
    const d = this.desired(), e = this.user ? 1 : 1 - Math.exp(-raw * 5);
    this.cam.x += (d.x - this.cam.x) * e; this.cam.y += (d.y - this.cam.y) * e; this.cam.k += (d.k - this.cam.k) * e;
    this.draw();
    for (const a of this.anchors) {
      const [sx, y] = this.screen(a.node, 0.6), half = a.el.offsetWidth / 2 + 4;
      const x = Math.min(Math.max(sx, half), this.w - half);
      a.el.style.transform = `translate(${x.toFixed(1)}px, ${(y + (a.dy ?? 0)).toFixed(1)}px) translate(-50%, -100%)`;
    }
  };
  private step(dt: number, gdt: number) {
    this.power = Math.min(1, this.power + dt / 1.6);
    this.glitch = Math.max(0, this.glitch - dt);
    this.shock = Math.max(0, this.shock - dt * 0.7);
    for (const d of this.drones) {
      if (!d.busy) { const k = 1 - Math.exp(-dt * 9); d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k; }
      d.trail = d.trail.filter(t => this.clock - t.t < 0.9);
    }
    for (const p of this.parts) { p.life -= gdt; p.x += p.vx * gdt; p.y += p.vy * gdt; p.vy += p.g * gdt; p.vx *= 1 - gdt * 1.5; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const b of [...this.bolts, ...this.streams]) b.t += gdt;
    this.bolts = this.bolts.filter(b => b.t < 1); this.streams = this.streams.filter(b => b.t < 1.2);
    if (this.wash && (this.wash.t += gdt) > 1.6) this.wash = null;
    for (const f of this.floats) f.t += gdt;
    this.floats = this.floats.filter(f => f.t < 1.7);
    for (const r of this.rings) r.t += gdt;
    this.rings = this.rings.filter(r => r.t < r.dur);
  }

  private draw() {
    const c = this.ctx, t = this.amb, s = this.state;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.w, this.h); // pozadí kreslí CSS, gradient v každém snímku je drahý
    c.setTransform(this.dpr * this.cam.k, 0, 0, this.dpr * this.cam.k, this.dpr * this.cam.x, this.dpr * this.cam.y);
    c.drawImage(this.station, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
    this.darkness(t);

    c.globalCompositeOperation = 'lighter';
    this.lights(c, t);
    this.currents(c, t);
    this.reactorFx(c, t);
    c.globalCompositeOperation = 'source-over';
    for (const id of this.dark) this.deadPad(c, id);
    if (s) this.shaftState(c, t);
    this.marks(c, t);
    for (const r of this.rings) if (r.t > 0) {
      const k = r.t / r.dur;
      ellipse(c, r.x, r.y, r.z, r.max * (0.15 + 0.85 * (1 - (1 - k) ** 2)), null, rgba(r.color, (1 - k) * 0.9), 2.5 * (1 - k) + 0.5);
    }

    // Hologramy polí a figurky odzadu dopředu
    const items: { k: number; d: () => void }[] = [];
    for (const n of MAP.nodes) {
      const type = this.dark.has(n.id) ? 'interference' : n.type;
      if (type !== 'corridor' && type !== 'start' && type !== 'core' && type !== 'junction') items.push({ k: n.x + n.y - 0.2, d: () => this.holo(c, n.id, type, t) });
    }
    for (const [id, at] of this.crates) { const n = NODES[id]; items.push({ k: n.x + n.y - 0.1, d: () => this.crate(c, n.x, n.y, Math.min(1, (this.clock - at) / 0.8), t) }); }
    if (s) this.drones.forEach((d, i) => items.push({ k: d.x + d.y, d: () => this.drone(c, d, i, t, s) }));
    if (this.eye) { const e = this.eye; items.push({ k: e.x + e.y + 0.01, d: () => this.overseer(c, e, t) }); }
    items.sort((a, b) => a.k - b.k).forEach(i => i.d());

    c.globalCompositeOperation = 'lighter';
    for (const p of this.parts) { c.globalAlpha = Math.max(0, p.life / p.max); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    c.globalAlpha = 1;
    this.links(c);
    c.globalCompositeOperation = 'source-over';
    if (s) this.zoneSigns(c);
    this.floating(c);
    this.atmosphere(c, t);
    if (this.wash) { c.globalCompositeOperation = 'lighter'; c.fillStyle = rgba(this.wash.color, 0.1 * Math.sin((Math.PI * this.wash.t) / 1.6)); c.fillRect(0, 0, this.w, this.h); c.globalCompositeOperation = 'source-over'; }
    if (this.glitch > 0) this.tear(c);
  }

  private flick(ph: number) { // porucha zářivky: většinu času svítí, občas škubne
    if (this.reduced) return 0.8;
    const a = Math.sin(this.amb * 1.3 + ph) + Math.sin(this.amb * 2.9 + ph * 1.7);
    return a > 1.55 ? 0.35 + 0.4 * Math.abs(Math.sin(this.amb * 13 + ph)) : 0.85;
  }

  private darkness(t: number) {
    const k = 0.2, m = this.mask, mc = this.maskCtx;
    const w = Math.ceil(WORLD.w * k), h = Math.ceil(WORLD.h * k);
    if (m.width !== w) { m.width = w; m.height = h; }
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.globalCompositeOperation = 'source-over';
    mc.clearRect(0, 0, w, h);
    mc.fillStyle = `rgba(0,3,6,${0.04 + (1 - this.power) * 0.86})`; mc.fillRect(0, 0, w, h);
    mc.globalCompositeOperation = 'destination-out';
    mc.setTransform(k, 0, 0, k, -WORLD.x * k, -WORLD.y * k);
    const hole = (x: number, y: number, r: number, a: number) => drawGlow(mc, '#ffffff', x, y, r, a, r * 0.62);
    for (const n of MAP.nodes) {
      const lit = !this.dark.has(n.id) && this.power > 0.2 + ((n.x + n.y) % 7) * 0.1;
      if (lit) hole(...iso(n.x, n.y), 95, n.type === 'corridor' ? 0.45 : 0.7);
    }
    for (const l of LAMPS) if (l.kind !== 'led') hole(...iso(l.x, l.y, l.z), l.r * 2.2, 0.5 * (l.kind === 'flicker' ? this.flick(l.ph) : 0.8) * this.power);
    for (const d of this.drones) hole(...iso(d.x, d.y, 0.2), 190, 0.95);
    hole(...iso(CORE.x, CORE.y, 0.4), 420, (0.75 + 0.15 * Math.sin(t * 1.1)) * this.power);
    for (const g of this.targets) hole(...iso(NODES[g.node].x, NODES[g.node].y), 150, 0.9);
    this.ctx.drawImage(m, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  }

  private lights(c: CanvasRenderingContext2D, t: number) {
    const P = this.power;
    for (const l of LAMPS) {
      const [x, y] = iso(l.x, l.y, l.z);
      const a = l.kind === 'led' ? (Math.sin(t * 5 + l.ph) > 0.2 ? 0.9 : 0.1) : l.kind === 'flicker' ? 0.34 * this.flick(l.ph) : l.kind === 'tank' ? 0.3 + 0.08 * Math.sin(t * 1.4 + l.ph) : 0.22;
      drawGlow(c, l.color, x, y, l.r, a * P);
      if (l.kind === 'flicker' || l.kind === 'steady') drawGlow(c, l.color, x, y, 5, 0.8 * a * 2 * P);
    }
    for (const n of MAP.nodes) {
      const type = this.dark.has(n.id) ? 'interference' : n.type;
      const [x, y] = iso(n.x, n.y, PAD_Z);
      const pulse = type === 'power' ? 0.28 + 0.14 * Math.sin(t * 2.4 + n.x * 1.4 + n.y) : type === 'interference' ? 0.2 + 0.14 * Math.abs(Math.sin(t * 3.1 + n.x * 5)) : type === 'corridor' ? 0.06 : 0.17;
      drawGlow(c, TYPE_COLOR[type], x, y, 52, pulse * P, 30);
    }
    this.drones.forEach((d, i) => {
      const [x, y] = iso(d.x, d.y, 0);
      drawGlow(c, PLAYER_COLORS[i], x, y, 80, this.state?.current === i ? 0.34 : 0.18, 44);
    });
  }

  /** Proud tekoucí po vedení hlavní chodbou od Jádra. */
  private currents(c: CanvasRenderingContext2D, t: number) {
    if (this.power < 0.6) return;
    EDGES.forEach((e, i) => {
      if (e.kind === 'shaft') return;
      if (this.dark.has(e.a.id) && this.dark.has(e.b.id)) return;
      const ph = (t * 0.42 + i * 0.37) % 1.6;
      if (ph > 1) return;
      const k = 1 - ph;
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, l = Math.hypot(dx, dy), ox = (-dy / l) * 0.46, oy = (dx / l) * 0.46;
      const col = e.kind === 'main' ? C.phosphor : C.azure;
      for (let j = 0; j < 5; j++) {
        const q = Math.min(1, k + j * 0.03);
        const [x, y] = iso(e.a.x + dx * q + ox, e.a.y + dy * q + oy, 0.02);
        drawGlow(c, col, x, y, 7 - j, (e.kind === 'main' ? 0.75 : 0.4) * (1 - j / 5), 4);
      }
    });
  }

  private reactorFx(c: CanvasRenderingContext2D, t: number) {
    const { x, y } = CORE, P = this.power, boost = 1 + this.shock * 1.6;
    const [cx, cy] = iso(x, y, 1.75 + Math.sin(t * 0.9) * 0.08);
    // Světelný sloup
    const [bx, by] = iso(x, y, 0.8);
    const g = c.createLinearGradient(0, by, 0, by - 320);
    g.addColorStop(0, rgba(C.azure, 0.34 * P * Math.min(1.6, boost))); g.addColorStop(1, rgba(C.azure, 0));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(bx - 44, by); c.lineTo(bx + 44, by); c.lineTo(bx + 74, by - 320); c.lineTo(bx - 74, by - 320); c.closePath(); c.fill();
    drawGlow(c, C.azure, cx, cy, 190 * boost, 0.42 * P); drawGlow(c, C.azure, cx, cy, 70, 0.8 * P); drawGlow(c, C.ice, cx, cy, 30, P);
    // Koule jádra z poledníků
    const R = 27;
    c.strokeStyle = rgba(C.ice, 0.75 * P); c.lineWidth = 1.1;
    for (let k = 0; k < 5; k++) {
      const a = ((t * 0.5 + k / 5) % 1) * Math.PI;
      c.beginPath(); c.ellipse(cx, cy, Math.abs(Math.cos(a)) * R, R, 0, 0, 7); c.stroke();
    }
    for (const q of [-0.5, 0, 0.5]) { c.beginPath(); c.ellipse(cx, cy + q * R, Math.sqrt(1 - q * q) * R, Math.sqrt(1 - q * q) * R * 0.4, 0, 0, 7); c.stroke(); }
    // Rotující prstence
    for (let k = 0; k < 3; k++) {
      const r = 1.05 + k * 0.32, z = 1.1 + k * 0.5 + Math.sin(t + k) * 0.06, a = t * (0.7 - k * 0.45) + k * 2;
      for (let j = 0; j < 3; j++) ellipse(c, x, y, z, r, null, rgba(k === 1 ? C.phosphor : C.azure, 0.7 * P), 2.2 - k * 0.4, a + (j * Math.PI * 2) / 3, a + (j * Math.PI * 2) / 3 + 1.25);
    }
    // Běžící světla na plošině
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, on = (k - Math.floor(t * 9)) % 8 === 0;
      const [px, py] = iso(x + Math.cos(a) * 3.1, y + Math.sin(a) * 3.1, 0);
      drawGlow(c, C.azure, px, py, on ? 13 : 5, (on ? 0.9 : 0.35) * P, on ? 8 : 3);
    }
  }

  private shaftState(c: CanvasRenderingContext2D, t: number) {
    for (const x of MAP.shafts) {
      const e = NODES[x.entry], j = NODES[x.junction];
      const own = this.owners[x.id];
      const mx = j.x + (e.x - j.x) * 0.42, my = j.y + (e.y - j.y) * 0.42;
      if (own) {
        // Světla v šachtě naskočí v kaskádě barvou majitele
        const path = [j, ...MAP.nodes.filter(n => n.shaft === x.id), NODES[x.exit]];
        const age = this.clock - own.at;
        c.globalCompositeOperation = 'lighter';
        let total = 0;
        for (let i = 0; i + 1 < path.length; i++) {
          const a = path[i], b = path[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y);
          for (let d = 0.35; d < l; d += 0.35) {
            const on = age * 6 - (total + d);
            if (on < 0) continue;
            const q = d / l, dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
            const p = 0.55 + 0.35 * Math.sin(t * 4 - (total + d) * 1.6) + Math.max(0, 1 - on) * 0.6;
            for (const sd of [1, -1]) { const [px, py] = iso(a.x + (b.x - a.x) * q - dy * 0.36 * sd, a.y + (b.y - a.y) * q + dx * 0.36 * sd, 0.02); drawGlow(c, own.color, px, py, 9, p, 6); }
          }
          total += l;
        }
        c.globalCompositeOperation = 'source-over';
      } else {
        // Zámek: zavřená vrata napříč šachtou
        const dx = Math.sign(e.x - j.x) * +(Math.abs(e.x - j.x) > 0.1), dy = Math.sign(e.y - j.y) * +(Math.abs(e.y - j.y) > 0.1);
        const hx = dy * 0.42, hy = dx * 0.42, H = 0.5;
        const h = this.hack?.shaft === x.id ? (this.clock - this.hack.t0) / this.hack.dur : -1;
        const open = h > 0.8 ? (h - 0.8) / 0.2 : 0;
        const col = h >= 0 ? this.hack!.color : C.dim;
        const top = H * (1 - open);
        poly(c, [iso(mx - hx, my - hy), iso(mx + hx, my + hy), iso(mx + hx, my + hy, top), iso(mx - hx, my - hy, top)], 'rgba(22,36,46,.92)', rgba(col, 0.9), 1.4);
        for (let k = 1; k < 4; k++) { const q = -1 + k * 0.5; c.strokeStyle = rgba(col, 0.35); c.beginPath(); c.moveTo(...iso(mx + hx * q, my + hy * q)); c.lineTo(...iso(mx + hx * q, my + hy * q, top)); c.stroke(); }
        const [lx, ly] = iso(mx, my, H * 0.55);
        if (open < 0.5) {
          c.fillStyle = '#04080a'; c.fillRect(lx - 7, ly - 4, 14, 11);
          c.strokeStyle = col; c.lineWidth = 1.6; c.strokeRect(lx - 7, ly - 4, 14, 11);
          c.beginPath(); c.arc(lx, ly - 4, 4.5, Math.PI, 0); c.stroke();
          c.fillStyle = col; c.fillRect(lx - 1, ly - 1, 2, 5);
        }
        if (h >= 0) {
          c.strokeStyle = rgba(col, 0.25); c.lineWidth = 5; c.beginPath(); c.arc(lx, ly, 24, 0, 7); c.stroke();
          c.strokeStyle = col; c.beginPath(); c.arc(lx, ly, 24, -Math.PI / 2, -Math.PI / 2 + Math.min(1, h / 0.8) * Math.PI * 2); c.stroke();
        }
      }
    }

  }

  /** Pole zhasnuté Správcem: tmavá deska s červeným okrajem. */
  private deadPad(c: CanvasRenderingContext2D, id: string) {
    const n = NODES[id];
    onFloor(c, n.x, n.y, PAD_Z, () => {
      const a = 0.43, b = 0.29;
      c.beginPath();
      [[-b, -a], [b, -a], [a, -b], [a, b], [b, a], [-b, a], [-a, b], [-a, -b]].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fillStyle = '#12090b'; c.fill();
      c.strokeStyle = rgba(C.danger, 0.75); c.lineWidth = 0.035; c.stroke();
      c.lineWidth = 0.05;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(-0.2, i * 0.09); c.lineTo(0.2 - Math.abs(i) * 0.06, i * 0.09); c.stroke(); }
    });
  }

  private marks(c: CanvasRenderingContext2D, t: number) {
    if (this.preview) {
      c.globalCompositeOperation = 'lighter';
      for (const id of this.preview.nodes) { const n = NODES[id]; ellipse(c, n.x, n.y, PAD_Z, 0.16, rgba(this.preview.color, 0.6)); }
      c.globalCompositeOperation = 'source-over';
      for (const id of this.preview.ends) this.beacon(c, id, this.preview.color, t);
    }
    for (const g of this.targets) this.beacon(c, g.node, g.color, t);
    if (this.hover) { const n = NODES[this.hover]; onFloor(c, n.x, n.y, PAD_Z, () => { c.strokeStyle = C.ice; c.lineWidth = 0.05; c.strokeRect(-0.5, -0.5, 1, 1); }); }
  }
  private beacon(c: CanvasRenderingContext2D, id: string, color: string, t: number) {
    const n = NODES[id], [x, y] = iso(n.x, n.y, PAD_Z), k = (t * 0.9) % 1;
    ellipse(c, n.x, n.y, PAD_Z, 0.42 + k * 0.4, null, rgba(color, 1 - k), 2);
    ellipse(c, n.x, n.y, PAD_Z, 0.46, null, color, 2);
    const g = c.createLinearGradient(0, y, 0, y - 90);
    g.addColorStop(0, rgba(color, 0.42)); g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g; c.fillRect(x - 24, y - 90, 48, 90);
  }

  private holo(c: CanvasRenderingContext2D, id: string, type: string, t: number) {
    if (this.power < 0.5) return;
    const n = NODES[id], bob = Math.sin(t * 1.6 + n.x * 2 + n.y) * 2.5;
    const [x, y0] = iso(n.x, n.y, 0.62);
    const y = y0 + bob;
    const data = KINDS[kindOfZone(n.zone)].color;
    const col = TYPE_COLOR[type as keyof typeof TYPE_COLOR];
    const busy = this.drones.some(d => Math.hypot(d.x - n.x, d.y - n.y) < 0.55);
    c.save();
    c.globalAlpha = busy ? 0.15 : 0.95;
    c.translate(x, y); c.scale(1.22, 1.22);
    switch (type) {
      case 'fragment': {
        const a = t * 1.4 + n.x, w = 8;
        const xs = [0, 1, 2, 3].map(k => Math.cos(a + (k * Math.PI) / 2) * w), ys = [0, 1, 2, 3].map(k => Math.sin(a + (k * Math.PI) / 2) * w * 0.4);
        for (let k = 0; k < 4; k++) {
          const m = (k + 1) % 4, front = ys[k] + ys[m] > 0;
          if (!front) continue;
          const sh = 0.45 + 0.4 * ((xs[k] + xs[m]) / (2 * w) + 0.5);
          poly(c, [[xs[k], ys[k]], [xs[m], ys[m]], [0, -14]], rgba(data, sh), '#ffffff', 0.8);
          poly(c, [[xs[k], ys[k]], [xs[m], ys[m]], [0, 14]], rgba(data, sh * 0.6), data, 0.8);
        }
        break;
      }
      case 'power':
        c.fillStyle = col; c.scale(0.95 + 0.06 * Math.sin(t * 3 + n.y), 1);
        c.beginPath(); c.moveTo(2, -12); c.lineTo(-6, 2); c.lineTo(-1, 2); c.lineTo(-3, 12); c.lineTo(6, -3); c.lineTo(1, -3); c.lineTo(4, -12); c.closePath(); c.fill();
        break;
      case 'terminal': {
        c.strokeStyle = rgba(col, 0.9); c.fillStyle = 'rgba(4,26,36,.82)'; c.lineWidth = 1;
        c.beginPath(); c.rect(-12, -10, 24, 17); c.fill(); c.stroke();
        c.fillStyle = col;
        for (let k = 0; k < 3; k++) c.fillRect(-9, -7 + k * 4, 5 + ((Math.floor(t * 1.5) + k * 3 + Math.round(n.x)) % 4) * 3.5, 1.5);
        if (Math.sin(t * 5) > 0) c.fillRect(-9, 4.5, 4, 1.5);
        break;
      }
      case 'dock':
        c.strokeStyle = col; c.lineWidth = 2; c.rotate(t * 0.5);
        c.beginPath(); c.arc(0, 0, 6, 0, 7); c.stroke();
        for (let k = 0; k < 6; k++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(6.5, 0); c.lineTo(10, 0); c.stroke(); }
        break;
      case 'interference': {
        const q = this.reduced ? 1 : Math.floor(t * 9);
        c.fillStyle = col;
        for (let k = 0; k < 6; k++) { const r = Math.abs(Math.sin(q * 12.9 + k * 78.2 + n.x * 3)); c.globalAlpha = (busy ? 0.15 : 0.9) * (0.35 + r * 0.6); c.fillRect(-9 + r * 7, -11 + k * 4, 6 + r * 9, 2); }
        break;
      }
    }
    c.restore();
  }

  private drone(c: CanvasRenderingContext2D, d: Drone, i: number, t: number, s: GameState) {
    const col = PLAYER_COLORS[i], sides = PLAYER_SIDES[i], active = s.current === i && s.phase !== 'over';
    const p = s.players[i];
    // stopa
    c.globalCompositeOperation = 'lighter';
    d.trail.forEach((q, k) => {
      const a = 1 - (this.clock - q.t) / 0.9;
      const [x, y] = iso(q.x, q.y, 0.35 + q.z);
      c.globalAlpha = a * 0.7; c.fillStyle = col;
      const w = 1 + ((k * 7) % 4);
      c.fillRect(x - w / 2 + ((k * 13) % 9) - 4, y - 1 + ((k * 5) % 7) - 3, w * 1.6, w);
    });
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    const hov = 0.34 + d.z + (this.reduced ? 0 : Math.sin(t * 2.2 + i * 1.7) * 0.035);
    ellipse(c, d.x, d.y, PAD_Z, 0.3 - d.z * 0.1, 'rgba(0,0,0,.55)');
    if (active) { ellipse(c, d.x, d.y, PAD_Z, 0.44 + 0.04 * Math.sin(t * 4), null, col, 2); }
    // tryska
    c.globalCompositeOperation = 'lighter';
    const [jx, jy] = iso(d.x, d.y, hov - 0.1);
    drawGlow(c, col, jx, jy + 6, 16, 0.7, 12);
    c.globalCompositeOperation = 'source-over';
    const R = 0.34, yaw = 0.5 + (this.reduced ? 0 : t * 0.35);
    const ring = (z: number, r: number): Pt[] => Array.from({ length: sides }, (_, k) => { const a = yaw + (k / sides) * Math.PI * 2; return iso(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, z); });
    const b = ring(hov, R * 0.78), m = ring(hov + 0.17, R), tp = ring(hov + 0.32, R * 0.7);
    const band = (lo: Pt[], hi: Pt[], base: number) => {
      const order = lo.map((_, k) => k).sort((a, q) => lo[a][1] + lo[(a + 1) % sides][1] - (lo[q][1] + lo[(q + 1) % sides][1]));
      for (const k of order) {
        const n = (k + 1) % sides, sh = (hi[k][0] + hi[n][0]) / 2 - iso(d.x, d.y)[0];
        const l = base - sh * 0.7;
        poly(c, [lo[k], lo[n], hi[n], hi[k]], `rgb(${l * 0.75},${l * 0.92},${l})`, rgba(col, 0.35), 0.7);
      }
    };
    band(b, m, 44);
    c.beginPath(); m.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.strokeStyle = col; c.lineWidth = 2.2; c.stroke();
    band(m, tp, 78);
    poly(c, tp, rgba(col, 0.88), '#fff', 0.7);
    // kupole a oko
    const [ex, ey] = iso(d.x, d.y, hov + 0.36);
    c.fillStyle = '#071016'; c.beginPath(); c.ellipse(ex, ey, 8, 6, 0, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + Math.sin(t * 0.7 + i) * 1.6, ey + 0.6, 2.6, 0, 7); c.fill();
    if (p?.modules.includes('shield')) { c.strokeStyle = rgba(C.azure, 0.55 + 0.2 * Math.sin(t * 3)); c.lineWidth = 1.4; c.beginPath(); c.ellipse(ex, ey + 5, 29, 25, 0, 0, 7); c.stroke(); }
    if (p?.modules.includes('servo')) { const [sx, sy] = iso(d.x, d.y, hov); c.strokeStyle = rgba('#4fe0d0', 0.9); c.lineWidth = 1.6; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(sx + q * 15, sy + 2); c.lineTo(sx + q * 21, sy + 8); c.stroke(); } }
    if (p?.modules.includes('converter')) { c.fillStyle = C.phosphor; c.beginPath(); c.arc(ex, ey - 9, 2.6, 0, 7); c.fill(); }
    // Náklad obíhá kolem dronu, aby bylo vidět, kdo co veze.
    if (p) { const bag = KINDS.flatMap((q, j) => Array.from({ length: Math.min(4, p.cargo[j]) }, () => q.color)); bag.forEach((q, j) => { const a = t * 1.2 + (j / bag.length) * Math.PI * 2, gx = ex + Math.cos(a) * 25, gy = ey + 6 + Math.sin(a) * 11; poly(c, [[gx, gy - 6], [gx + 4, gy], [gx, gy + 6], [gx - 4, gy]], q, '#fff', 0.6); }); }
    if (p?.stalled) { c.fillStyle = C.danger; c.font = '700 15px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.fillText('!', ex, ey - 12); }
    if (active && !this.reduced) { const ay = ey - 20 - Math.abs(Math.sin(t * 3)) * 5; poly(c, [[ex - 5, ay - 7], [ex + 5, ay - 7], [ex, ay]], col); }
  }

  /** Zásilka: bedna se světelným sloupem, která se snese shora. */
  private crate(c: CanvasRenderingContext2D, x: number, y: number, k: number, t: number) {
    const z = PAD_Z + 0.12 + (1 - ease(k)) * 5 + Math.sin(t * 2 + x) * 0.04, r = 0.2;
    const [bx, by] = iso(x, y, PAD_Z), col = '#ffd36a';
    const g = c.createLinearGradient(0, by, 0, by - 150);
    g.addColorStop(0, rgba(col, 0.4)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(bx - 15, by - 150, 30, 150);
    ellipse(c, x, y, PAD_Z, 0.36 + 0.05 * Math.sin(t * 3), null, col, 2);
    const q = (a: number, b: number, h: number) => iso(x + a * r, y + b * r, z + h);
    poly(c, [q(-1, 1, 0), q(1, 1, 0), q(1, 1, 0.34), q(-1, 1, 0.34)], '#b9842c', '#ffe9b0', 0.8);
    poly(c, [q(1, -1, 0), q(1, 1, 0), q(1, 1, 0.34), q(1, -1, 0.34)], '#8a5f1b', '#ffe9b0', 0.8);
    poly(c, [q(-1, -1, 0.34), q(1, -1, 0.34), q(1, 1, 0.34), q(-1, 1, 0.34)], '#ffd36a', '#fff', 0.8);
    c.strokeStyle = '#fff'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(...q(0, 1, 0)); c.lineTo(...q(0, 1, 0.34)); c.lineTo(...q(0, -1, 0.34)); c.moveTo(...q(1, 0, 0)); c.lineTo(...q(1, 0, 0.34)); c.lineTo(...q(-1, 0, 0.34)); c.stroke();
    if (k < 1) { const [px, py] = iso(x, y, z + 1.1); c.fillStyle = rgba(col, 0.75); c.beginPath(); c.ellipse(px, py, 24, 15, 0, Math.PI, 0); c.fill(); c.strokeStyle = rgba('#fff', 0.6); c.lineWidth = 1; for (const s of [-24, 0, 24]) { c.beginPath(); c.moveTo(px + s, py); c.lineTo(...q(0, 0, 0.34)); c.stroke(); } }
  }
  /** Blesky mezi drony a proud dat do Jádra. */
  private links(c: CanvasRenderingContext2D) {
    for (const b of this.bolts) {
      const p = this.drones[b.a], q = this.drones[b.b];
      if (!p || !q) continue;
      const [x0, y0] = iso(p.x, p.y, 0.6), [x1, y1] = iso(q.x, q.y, 0.6), seed = this.reduced ? 1 : Math.floor(b.t * 18);
      c.strokeStyle = rgba('#ffb08a', 1 - b.t); c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(x0, y0);
      for (let i = 1; i < 9; i++) c.lineTo(x0 + ((x1 - x0) * i) / 9 + Math.sin(seed * 7 + i * 5) * 12, y0 + ((y1 - y0) * i) / 9 + Math.cos(seed * 5 + i * 9) * 12);
      c.lineTo(x1, y1); c.stroke();
    }
    for (const m of this.streams) {
      const [x0, y0] = iso(m.x, m.y, 0.6), [x1, y1] = iso(CORE.x, CORE.y, 1.6);
      for (let i = 0; i < 22; i++) { const k = m.t * 1.5 - i * 0.03; if (k > 0 && k < 1) drawGlow(c, C.azure, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 110, 10, 0.9, 6); }
    }
  }
  /** Cedule sektorů: jaká data tu leží. */
  private zoneSigns(c: CanvasRenderingContext2D) {
    this.placeSigns(c);
    const k = Math.max(0.9, Math.min(1.7, 1 / this.cam.k));
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `600 ${13 * k}px "IBM Plex Mono", monospace`;
    [[5.6, 14.2, -0.5], [16.6, 0.2, -0.6], [23.6, 6, -0.4]].forEach(([x, y, z], i) => {
      const [px, py] = iso(x, y, z), q = KINDS[i], text = `${q.zone}: ${q.plural}`, w = c.measureText(text).width + 34 * k, h = 24 * k;
      c.fillStyle = 'rgba(2,8,12,.86)'; c.fillRect(px - w / 2, py - h / 2, w, h);
      c.fillStyle = q.color; c.fillRect(px - w / 2, py + h / 2 - 2, w, 2);
      const gx = px - w / 2 + 13 * k;
      poly(c, [[gx, py - 7 * k], [gx + 5 * k, py], [gx, py + 7 * k], [gx - 5 * k, py]], q.color);
      c.fillStyle = '#eaf8ff'; c.fillText(text, gx + 11 * k, py);
    });
  }

  /** Kam dojít a kde ležet data: to nejdůležitější musí být na plánu napsané. */
  private placeSigns(c: CanvasRenderingContext2D) {
    const k = Math.max(0.9, Math.min(1.7, 1 / this.cam.k));
    const sign = (x: number, y: number, z: number, text: string, col: string, size: number) => {
      const [px, py] = iso(x, y, z);
      c.font = `600 ${size * k}px "IBM Plex Mono", monospace`;
      const w = c.measureText(text).width + 14 * k, h = size * 1.6 * k;
      c.fillStyle = 'rgba(2,8,12,.86)'; c.fillRect(px - w / 2, py - h / 2, w, h);
      c.strokeStyle = col; c.lineWidth = 1.4; c.strokeRect(px - w / 2, py - h / 2, w, h);
      c.fillStyle = col; c.fillText(text, px, py);
    };
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const n of MAP.nodes) if (n.type === 'fragment' && !this.dark.has(n.id)) sign(n.x + 0.42, n.y + 0.42, 0, 'DATA', KINDS[kindOfZone(n.zone)].color, 10);
    sign(CORE.x, CORE.y, 3, 'JÁDRO: sem nes data', C.azure, 15);
    sign(NODES[MAP.start].x + 0.6, NODES[MAP.start].y + 0.6, -0.2, 'START', C.ice, 13);
  }

  private overseer(c: CanvasRenderingContext2D, e: { x: number; y: number }, t: number) {
    const [x, y] = iso(e.x, e.y, 0.75 + Math.sin(t * 1.1) * 0.06);
    ellipse(c, e.x, e.y, PAD_Z, 0.3, 'rgba(0,0,0,.7)');
    c.globalCompositeOperation = 'lighter'; drawGlow(c, C.danger, x, y, 70, 0.4); c.globalCompositeOperation = 'source-over';
    poly(c, [[x, y - 34], [x + 13, y], [x, y + 22], [x - 13, y]], '#05070a', rgba(C.danger, 0.7), 1.4);
    poly(c, [[x, y - 34], [x + 13, y], [x, y + 22]], '#0d1216');
    c.fillStyle = C.danger; c.beginPath(); c.arc(x, y - 3, 3.4, 0, 7); c.fill();
    c.globalCompositeOperation = 'lighter'; drawGlow(c, C.danger, x, y - 3, 16, 0.9); c.globalCompositeOperation = 'source-over';
  }

  private floating(c: CanvasRenderingContext2D) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const k = Math.max(0.9, Math.min(2, 1 / this.cam.k));
    c.font = `600 ${13 * k}px "IBM Plex Mono", monospace`;
    for (const f of this.floats) {
      const a = f.t < 0.15 ? f.t / 0.15 : Math.max(0, 1 - (f.t - 1) / 0.7);
      const y = f.y - 18 - f.t * 24;
      c.globalAlpha = Math.min(1, a);
      const w = c.measureText(f.text).width + 14 * k;
      c.fillStyle = 'rgba(1,6,9,.86)'; c.fillRect(f.x - w / 2, y - 10 * k, w, 20 * k);
      c.fillStyle = f.color; c.fillRect(f.x - w / 2, y - 10 * k, 2, 20 * k);
      c.fillText(f.text, f.x + 1, y + 0.5);
    }
    c.globalAlpha = 1;
  }

  private atmosphere(c: CanvasRenderingContext2D, t: number) {
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.reduced) {
      c.globalCompositeOperation = 'lighter';
      for (const m of this.motes) {
        const x = ((m.x + t * 0.004 * m.s + Math.sin(t * 0.3 + m.p) * 0.01) % 1) * this.w, y = ((m.y + t * 0.006 * m.s) % 1) * this.h;
        drawGlow(c, '#bfe9ff', x, y, m.s * 2.4, 0.16 + 0.1 * Math.sin(t + m.p));
      }
      c.globalCompositeOperation = 'source-over';
    }
    const v = c.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.45, this.w / 2, this.h / 2, Math.hypot(this.w, this.h) * 0.56);
    v.addColorStop(0, 'rgba(0,2,4,0)'); v.addColorStop(1, 'rgba(0,2,4,.8)');
    c.fillStyle = v; c.fillRect(0, 0, this.w, this.h);
  }

  /** Krátké rozpadnutí obrazu: posunuté pruhy, bez záblesků. */
  private tear(c: CanvasRenderingContext2D) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    const q = Math.floor(this.glitch * 16);
    for (let k = 0; k < 9; k++) {
      const r = Math.abs(Math.sin(q * 31.7 + k * 12.3)), y = Math.floor(r * this.cv.height), h = 6 + Math.floor(Math.abs(Math.sin(q + k * 7.7)) * 34);
      c.drawImage(this.cv, 0, y, this.cv.width, h, (Math.sin(q * 3 + k) * 26 * this.glitch) / 0.5, y, this.cv.width, h);
    }
    c.fillStyle = rgba(C.danger, 0.05); c.fillRect(0, 0, this.cv.width, this.cv.height);
  }
}

