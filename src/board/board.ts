import { MAP, NODES, SHAFT_AT, SHAFTS } from '../engine/map';
import { CARDS, EVENTS, KINDS, kindOfZone } from '../engine/content';
import type { FieldType, GameEvent, GameState } from '../engine/types';
import { C, drawGlow, proj as iso, PLAYER_COLORS, PLAYER_SIDES, poly, Pt, rgba, U, WORLD, ellipse } from './iso';
import { Labels, type Box, type Want } from './labels';
import { CAPTION, colorOf, drawPad, icon, mix, PAD_Z } from './pads';
import { CORE, ORB, renderStation, SIGNS } from './station';
import { sfx } from '../game/audio';

interface Drone { x: number; y: number; z: number; tx: number; ty: number; busy: boolean; trail: { x: number; y: number; z: number; t: number }[] }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number }
interface Float { x: number; y: number; text: string; color: string; t: number }
interface Ring { x: number; y: number; z: number; color: string; t: number; dur: number; max: number }
export interface Insets { l: number; r: number; t: number; b: number }
export type Anchor = { node: string; el: HTMLElement; dy?: number };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Co má být vidět, když je na obrazovce celá stanice: pole s popisky a cedule (v pixelech světa). */
const STAGE: (Box & { cost: number })[] = [
  ...MAP.nodes.map(n => { const [x, y] = iso(n.x, n.y), big = n.type === 'start'; return { x: x - (big ? 84 : 42), y: y - (big ? 92 : 42), w: big ? 168 : 84, h: big ? 130 : 70, cost: n.type === 'corridor' ? 0.5 : big ? 4 : 1 }; }),
  ...SIGNS.map(p => { const [ax, ay] = iso(p.x0, p.y0, p.z1), [bx, by] = iso(p.x1, p.y1, p.z1); return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) + 60, cost: 2 }; }),
];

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
  private anchorBoxes: Box[] = [];
  private vignette = document.createElement('canvas');
  private labels = new Labels();
  private laid = '';          // podpis posledního rozmístění popisků
  private ui: Box[] = [];     // panely nad plánem, pod které popisky nepatří
  private uiAt = 0;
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
    Promise.all([document.fonts?.load('800 20px "Big Shoulders Stencil Display"', 'JÁDROŘÍ123'), document.fonts?.load('600 13px "IBM Plex Mono"', 'Energie ěšíá')])
      .then(() => { this.build(); this.labels.reset(); this.laid = ''; }).catch(() => {});
    this.bindPointer();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private build() {
    this.station = renderStation(Math.min(2.4, Math.max(1.6, (window.devicePixelRatio || 1) * 1.2)));
  }
  destroy() { cancelAnimationFrame(this.raf); }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    Object.assign(this.cam, this.desired());
    if (this.labels.dpr !== this.dpr) { this.labels.dpr = this.dpr; this.labels.reset(); }
    this.laid = '';
    // Ztmavení okrajů se spočítá jednou; v každém snímku by bylo drahé.
    const v = this.vignette, vw = (v.width = Math.max(1, Math.round(w / 8))), vh = (v.height = Math.max(1, Math.round(h / 8))), vc = v.getContext('2d')!;
    const g = vc.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.55, vw / 2, vh / 2, Math.hypot(vw, vh) * 0.58);
    g.addColorStop(0, 'rgba(0,2,4,0)'); g.addColorStop(1, 'rgba(0,2,4,.55)');
    vc.fillStyle = g; vc.fillRect(0, 0, vw, vh);
  }
  setInsets(i: Insets) { this.insets = i; }
  setAnchors(a: Anchor[]) { this.anchors = a; }

  // ---- kamera ----
  private get fit() {
    const { l, r, t, b } = this.insets;
    return Math.min((this.w - l - r) / (U * 34.8), (this.h - t - b) / (U * 17.4));
  }
  /** Malá obrazovka: celá stanice by nebyla čitelná, kamera proto sleduje figurku. */
  private get small() { return this.w < 820 && !!this.state && !this.attract; }
  private desired() {
    const { l, r, t, b } = this.insets;
    if (this.user) return { ...this.user };
    if (this.attract || !this.state) {
      const k = Math.max(this.fit, (this.h / WORLD.h) * 1.05), q = this.reduced ? 0 : 1;
      return { k, x: this.w / 2 - (U * 1.8 + Math.sin(this.amb * 0.05) * 40 * q) * k, y: this.h / 2 - (WORLD.y + WORLD.h / 2 + Math.cos(this.amb * 0.04) * 14 * q) * k };
    }
    if (this.small) {
      const k = 0.82, d = this.drones[this.state.current], [fx, fy] = d ? iso(d.x, d.y) : iso(10, 10);
      return { k, x: l + (this.w - l - r) / 2 - fx * k, y: t + (this.h - t - b) / 2 - fy * k };
    }
    return this.framed();
  }
  private frameKey = '';
  private frameView = { x: 0, y: 0, k: 1 };
  /** Celá stanice co největší tak, aby žádné pole neskončilo pod panelem rozhraní. Přepočítá se jen při změně rozměrů. */
  private framed() {
    const { t, b } = this.insets, W = this.w, H = this.h;
    this.measure(performance.now());
    // Panely u krajů. Pravý sloupec mění výšku podle hráče, proto se bere celý: plán se kvůli němu nesmí hýbat.
    const side = this.ui.filter(u => u.w < W * 0.4 && u.h > 60 && u.y + u.h < H - b + 8 && (u.x < W * 0.05 || u.x + u.w > W * 0.95)).map(u => ({ ...u, h: u.x > W / 2 ? H - u.y : Math.ceil(u.h / 24) * 24 }));
    const key = JSON.stringify([W, H, t, b, side]);
    if (key === this.frameKey) return this.frameView;
    this.frameKey = key;
    let best = { score: -Infinity, x: 0, y: 0, k: 1 };
    const x0 = Math.min(...STAGE.map(p => p.x)), x1 = Math.max(...STAGE.map(p => p.x + p.w)), y0 = Math.min(...STAGE.map(p => p.y)), y1 = Math.max(...STAGE.map(p => p.y + p.h));
    for (let k = 1.6; k >= 0.5; k -= 0.02) {
      if (k < best.score) break;
      const sx = W - 24 - (x1 - x0) * k, sy = H - t - b - (y1 - y0) * k;
      if (sx < 0 || sy < 0) continue;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 6; j++) {
        const x = 12 + (sx * i) / 12 - x0 * k, y = t + (sy * j) / 6 - y0 * k;
        let under = 0;
        for (const p of STAGE) for (const u of side) if (p.x * k + x < u.x + u.w && (p.x + p.w) * k + x > u.x && p.y * k + y < u.y + u.h && (p.y + p.h) * k + y > u.y) { under += p.cost; break; }
        const score = k - under * 0.06 - Math.abs(i - 6) * 0.0008 - Math.abs(j - 3) * 0.0008;
        if (score > best.score) best = { score, x, y, k };
      }
    }
    if (best.score === -Infinity) { const k = this.fit; best = { score: 0, k, x: W / 2 - U * 1.45 * k, y: (t + H - b) / 2 - ((y0 + y1) / 2) * k }; }
    return (this.frameView = { x: best.x, y: best.y, k: best.k });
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
    const r = n.type === 'start' ? 0.72 : 0.42;
    return [n.x + Math.cos(a) * r, n.y + Math.sin(a) * r];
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
    const still = Math.abs(d.x - this.cam.x) + Math.abs(d.y - this.cam.y) < 0.2 && Math.abs(d.k - this.cam.k) < 0.0005;
    if (still) Object.assign(this.cam, d);
    else { this.cam.x += (d.x - this.cam.x) * e; this.cam.y += (d.y - this.cam.y) * e; this.cam.k += (d.k - this.cam.k) * e; }
    this.draw(raw);
    this.anchorBoxes = [];
    for (const a of this.anchors) {
      const [sx, y] = this.screen(a.node, 0.85), half = a.el.offsetWidth / 2 + 4;
      const x = Math.min(Math.max(sx, half), this.w - half);
      a.el.style.transform = `translate(${x.toFixed(1)}px, ${(y + (a.dy ?? 0)).toFixed(1)}px) translate(-50%, -100%)`;
      const ah = a.el.offsetHeight;
      this.anchorBoxes.push({ x: Math.round(x - half), y: Math.round(y + (a.dy ?? 0) - ah), w: half * 2, h: ah });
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

  private draw(raw: number) {
    const c = this.ctx, t = this.amb, s = this.state;
    const world = () => c.setTransform(this.dpr * this.cam.k, 0, 0, this.dpr * this.cam.k, this.dpr * this.cam.x, this.dpr * this.cam.y);
    const screen = () => c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    screen();
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.w, this.h); // pozadí kreslí CSS, gradient v každém snímku je drahý
    world();
    c.drawImage(this.station, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
    if (this.power < 1) this.darkness();

    this.breath(c, t);
    for (const id of this.dark) this.deadPad(c, id);
    if (s) this.shaftState(c);
    this.marks(c, t);
    for (const r of this.rings) if (r.t > 0) {
      const k = r.t / r.dur;
      ellipse(c, r.x, r.y, r.z, r.max * (0.15 + 0.85 * (1 - (1 - k) ** 2)), null, rgba(r.color, (1 - k) * 0.9), 2.5 * (1 - k) + 0.5);
    }

    // Zásilky a figurky odzadu dopředu
    const items: { k: number; d: () => void }[] = [];
    for (const [id, at] of this.crates) { const n = NODES[id]; items.push({ k: n.x + n.y - 0.1, d: () => this.crate(c, n.x, n.y, Math.min(1, (this.clock - at) / 0.8)) }); }
    if (s) this.drones.forEach((d, i) => items.push({ k: d.x + d.y, d: () => this.drone(c, d, i, s) }));
    if (this.eye) { const e = this.eye; items.push({ k: e.x + e.y + 0.01, d: () => this.overseer(c, e, t) }); }
    items.sort((a, b) => a.k - b.k).forEach(i => i.d());

    c.globalCompositeOperation = 'lighter';
    for (const p of this.parts) { c.globalAlpha = Math.max(0, p.life / p.max); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    c.globalAlpha = 1;
    this.links(c);
    c.globalCompositeOperation = 'source-over';

    screen();
    c.drawImage(this.vignette, 0, 0, this.w, this.h);
    if (s && !this.attract) { this.arrange(s); this.labels.draw(c, this.reduced ? 1 : raw); this.names(c, s); }
    world();
    this.floating(c);
    screen();
    if (this.wash) { c.globalCompositeOperation = 'lighter'; c.fillStyle = rgba(this.wash.color, 0.1 * Math.sin((Math.PI * this.wash.t) / 1.6)); c.fillRect(0, 0, this.w, this.h); c.globalCompositeOperation = 'source-over'; }
    if (this.glitch > 0) this.tear(c);
  }

  /** Náběh osvětlení: místnosti se rozsvítí postupně. Jakmile svítí všechno, nic se nekreslí. */
  private darkness() {
    const k = 0.2, m = this.mask, mc = this.maskCtx;
    const w = Math.ceil(WORLD.w * k), h = Math.ceil(WORLD.h * k);
    if (m.width !== w) { m.width = w; m.height = h; }
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.globalCompositeOperation = 'source-over';
    mc.clearRect(0, 0, w, h);
    mc.fillStyle = `rgba(0,3,6,${(1 - this.power) * 0.9})`; mc.fillRect(0, 0, w, h);
    mc.globalCompositeOperation = 'destination-out';
    mc.setTransform(k, 0, 0, k, -WORLD.x * k, -WORLD.y * k);
    const hole = (x: number, y: number, r: number, a: number) => drawGlow(mc, '#ffffff', x, y, r, a, r * 0.62);
    for (const n of MAP.nodes) if (this.power > 0.2 + ((n.x + n.y) % 7) * 0.1) hole(...iso(n.x, n.y), 95, 0.7);
    for (const d of this.drones) hole(...iso(d.x, d.y, 0.2), 190, 0.95);
    hole(...iso(CORE.x, CORE.y, 0.4), 420, 0.75 * this.power);
    this.ctx.drawImage(m, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  }

  /** Jediný pohyb v klidu: Jádro a data zvolna dýchají. */
  private breath(c: CanvasRenderingContext2D, t: number) {
    const b = this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.15);
    c.globalCompositeOperation = 'lighter';
    for (const n of MAP.nodes) if (n.type === 'fragment' && !this.dark.has(n.id)) {
      const [x, y] = iso(n.x, n.y, PAD_Z);
      drawGlow(c, colorOf(n), x, y - 12, 46, (0.12 + 0.22 * b) * this.power, 38);
    }
    const [cx, cy] = iso(CORE.x, CORE.y, ORB), r = 1 + this.shock * 1.4;
    drawGlow(c, C.azure, cx, cy, 170 * r, (0.12 + 0.2 * b + this.shock * 0.4) * this.power);
    drawGlow(c, C.ice, cx, cy, 34 * r, (0.2 + 0.25 * b + this.shock * 0.3) * this.power);
    // Světlo pod figurkou hráče na tahu ukazuje, kde právě jsi.
    this.drones.forEach((d, i) => { const [x, y] = iso(d.x, d.y, 0); drawGlow(c, PLAYER_COLORS[i], x, y, 96, this.state?.current === i ? 0.4 : 0.14, 52); });
    c.globalCompositeOperation = 'source-over';
  }

  private shaftState(c: CanvasRenderingContext2D) {
    for (const x of MAP.shafts) {
      const e = NODES[x.entry], j = NODES[x.junction];
      const own = this.owners[x.id];
      const mx = j.x + (e.x - j.x) * 0.42, my = j.y + (e.y - j.y) * 0.42;
      if (own) {
        // Odemčená šachta: po stranách se rozběhnou světla v barvě majitele a zůstanou svítit.
        const path = [j, ...MAP.nodes.filter(n => n.shaft === x.id), NODES[x.exit]];
        let left = Math.max(0, (this.clock - own.at) * 5);
        c.lineCap = 'round';
        for (let i = 0; i + 1 < path.length && left > 0; i++) {
          const a = path[i], b = path[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y), q0 = 0.75 / l, q = Math.min(1 - q0, left / l), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
          left -= l;
          if (q <= q0) continue;
          for (const sd of [0.36, -0.36]) for (const [w, al] of [[9, 0.22], [2.6, 0.95]]) {
            c.strokeStyle = rgba(own.color, al); c.lineWidth = w;
            c.beginPath(); c.moveTo(...iso(a.x + (b.x - a.x) * q0 - dy * sd, a.y + (b.y - a.y) * q0 + dx * sd)); c.lineTo(...iso(a.x + (b.x - a.x) * q - dy * sd, a.y + (b.y - a.y) * q + dx * sd)); c.stroke();
          }
        }
        c.lineCap = 'butt';
      } else {
        // Zámek: zavřená vrata napříč šachtou
        const dx = Math.sign(e.x - j.x) * +(Math.abs(e.x - j.x) > 0.1), dy = Math.sign(e.y - j.y) * +(Math.abs(e.y - j.y) > 0.1);
        const hx = dy * 0.4, hy = dx * 0.4, H = 0.34;
        const h = this.hack?.shaft === x.id ? (this.clock - this.hack.t0) / this.hack.dur : -1;
        const open = h > 0.8 ? (h - 0.8) / 0.2 : 0;
        const col = h >= 0 ? this.hack!.color : '#ffd36a';
        const top = H * (1 - open);
        poly(c, [iso(mx - hx, my - hy), iso(mx + hx, my + hy), iso(mx + hx, my + hy, top), iso(mx - hx, my - hy, top)], 'rgba(40,32,14,.95)', rgba(col, 0.85), 1.6);
        const [lx, ly] = iso(mx, my, H * 0.6);
        if (open < 0.5) icon(c, 'lock', lx, ly - 3, 11, col, '#1a1405');
        if (h >= 0) {
          c.strokeStyle = rgba(col, 0.25); c.lineWidth = 5; c.beginPath(); c.arc(lx, ly, 24, 0, 7); c.stroke();
          c.strokeStyle = col; c.beginPath(); c.arc(lx, ly, 24, -Math.PI / 2, -Math.PI / 2 + Math.min(1, h / 0.8) * Math.PI * 2); c.stroke();
        }
      }
    }
  }

  /** Pole zhasnuté Správcem se změní na rušení. */
  private deadPad(c: CanvasRenderingContext2D, id: string) {
    const n = NODES[id], [x, y] = iso(n.x, n.y, PAD_Z);
    c.globalAlpha = 0.8; c.fillStyle = '#05090c'; c.beginPath(); c.ellipse(x, y, 46, 24, 0, 0, 7); c.fill(); c.globalAlpha = 1;
    drawPad(c, n, 'interference');
  }

  private marks(c: CanvasRenderingContext2D, t: number) {
    const p = this.preview, s = this.state;
    if (p && s) {
      // Cesta, kterou hráč ujde: plná čára v jeho barvě, na konci kruh.
      const from = s.players[s.current].node, all = new Set([from, ...p.nodes, ...p.ends]), on = new Set([from, ...p.nodes]);
      c.lineCap = 'round';
      for (const [w, col] of [[11, 'rgba(2,8,12,.7)'], [6, p.color]] as const) {
        c.strokeStyle = col; c.lineWidth = w;
        for (const a of on) for (const b of NODES[a].next) if (all.has(b)) { c.beginPath(); c.moveTo(...iso(NODES[a].x, NODES[a].y, PAD_Z)); c.lineTo(...iso(NODES[b].x, NODES[b].y, PAD_Z)); c.stroke(); }
      }
      c.lineCap = 'butt';
      for (const id of p.ends) this.beacon(c, id, p.color, t);
    }
    for (const g of this.targets) this.beacon(c, g.node, g.color, t);
    if (this.hover) { const n = NODES[this.hover]; ellipse(c, n.x, n.y, PAD_Z, 0.6, null, '#ffffff', 2); }
  }
  /** Pole, kam se dá dojít: silný kruh a sloup světla. */
  private beacon(c: CanvasRenderingContext2D, id: string, color: string, t: number) {
    const n = NODES[id], [x, y] = iso(n.x, n.y, PAD_Z), k = this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.2);
    const g = c.createLinearGradient(0, y, 0, y - 80);
    g.addColorStop(0, rgba(color, 0.5)); g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g; c.beginPath(); c.moveTo(x - 40, y); c.ellipse(x, y, 40, 20, 0, Math.PI, 0, true); c.lineTo(x + 34, y - 80); c.lineTo(x - 34, y - 80); c.closePath(); c.fill();
    ellipse(c, n.x, n.y, PAD_Z, 0.64, null, 'rgba(2,8,12,.8)', 7);
    ellipse(c, n.x, n.y, PAD_Z, 0.64, null, color, 3.5);
    ellipse(c, n.x, n.y, PAD_Z, 0.72 + 0.06 * k, null, rgba(color, 0.5 - 0.3 * k), 2);
  }

  private drone(c: CanvasRenderingContext2D, d: Drone, i: number, s: GameState) {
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
    const K = active ? 1.5 : 1.1, hov = 0.26 + d.z;
    // Podstavec v barvě hráče; kdo je na tahu, má navíc jasný kruh.
    ellipse(c, d.x, d.y, PAD_Z, 0.4 * K, 'rgba(2,8,12,.78)', rgba(col, 0.9), 2);
    if (active) { ellipse(c, d.x, d.y, PAD_Z, 0.66, null, col, 4); ellipse(c, d.x, d.y, PAD_Z, 0.74, null, 'rgba(255,255,255,.85)', 1.2); }
    // tryska
    c.globalCompositeOperation = 'lighter';
    const [jx, jy] = iso(d.x, d.y, hov - 0.1);
    drawGlow(c, col, jx, jy + 6, 18 * K, 0.7, 11 * K);
    c.globalCompositeOperation = 'source-over';
    const R = 0.34 * K, yaw = 0.5;
    const ring = (z: number, r: number): Pt[] => Array.from({ length: sides }, (_, k) => { const a = yaw + (k / sides) * Math.PI * 2; return iso(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, z); });
    const b = ring(hov, R * 0.78), m = ring(hov + 0.19 * K, R), tp = ring(hov + 0.36 * K, R * 0.68);
    const band = (lo: Pt[], hi: Pt[], base: number) => {
      const order = lo.map((_, k) => k).sort((a, q) => lo[a][1] + lo[(a + 1) % sides][1] - (lo[q][1] + lo[(q + 1) % sides][1]));
      for (const k of order) {
        const n = (k + 1) % sides, sh = (hi[k][0] + hi[n][0]) / 2 - iso(d.x, d.y)[0];
        poly(c, [lo[k], lo[n], hi[n], hi[k]], mix('#0a1218', col, Math.max(0.12, Math.min(0.85, base - sh * 0.011))), rgba('#0a1218', 0.5), 0.8);
      }
    };
    band(b, m, 0.34);
    c.beginPath(); m.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.strokeStyle = '#fff'; c.lineWidth = active ? 2 : 1.2; c.stroke();
    band(m, tp, 0.62);
    poly(c, tp, col, '#fff', 1);
    // kupole a oko
    const [ex, ey] = iso(d.x, d.y, hov + 0.39 * K);
    c.fillStyle = '#071016'; c.beginPath(); c.ellipse(ex, ey, 8 * K, 6 * K, 0, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, ey + 0.6, 2.7 * K, 0, 7); c.fill();
    if (p?.modules.includes('shield')) { c.strokeStyle = rgba(C.azure, 0.75); c.lineWidth = 1.6; c.beginPath(); c.ellipse(ex, ey + 6 * K, 29 * K, 24 * K, 0, 0, 7); c.stroke(); }
    if (p?.modules.includes('servo')) { const [sx, sy] = iso(d.x, d.y, hov); c.strokeStyle = rgba('#4fe0d0', 0.9); c.lineWidth = 1.8; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(sx + q * 15 * K, sy + 2); c.lineTo(sx + q * 21 * K, sy + 8 * K); c.stroke(); } }
    if (p?.modules.includes('converter')) { c.fillStyle = C.phosphor; c.beginPath(); c.arc(ex, ey - 9 * K, 2.8 * K, 0, 7); c.fill(); }
    // Náklad v řadě pod figurkou, aby bylo vidět, kdo co veze.
    if (p) { const bag = KINDS.flatMap((q, j) => Array.from({ length: Math.min(4, p.cargo[j]) }, () => q.color)), [gx, gy] = iso(d.x, d.y, PAD_Z); bag.forEach((q, j) => icon(c, 'gem', gx + (j - (bag.length - 1) / 2) * 13, gy + 20 * K, 9, q)); }
    if (p?.stalled) icon(c, 'warn', ex + 19 * K, ey - 4, 8, C.danger, '#ffffff');
  }

  /** Zásilka: bedna se světelným sloupem, která se snese shora. */
  private crate(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
    const z = PAD_Z + 0.12 + (1 - ease(k)) * 5, r = 0.23;
    const [bx, by] = iso(x, y, PAD_Z), col = '#ffd36a';
    const g = c.createLinearGradient(0, by, 0, by - 70);
    g.addColorStop(0, rgba(col, 0.35)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(bx - 17, by - 70, 34, 70);
    ellipse(c, x, y, PAD_Z, 0.44, 'rgba(2,8,12,.6)', col, 2);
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
  // ---- popisky ----
  /** Panely rozhraní nad plánem; stačí je občas změřit. */
  private measure(now: number) {
    if (now - this.uiAt < 400) return;
    this.uiAt = now;
    const o = this.cv.getBoundingClientRect(), root = this.cv.parentElement;
    this.ui = [...(root?.querySelectorAll<HTMLElement>('.console, .operators, .goals, .shiftbar, .topbar, .log') ?? [])].map(el => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
  }
  private typeOf(id: string): FieldType { return this.dark.has(id) ? 'interference' : NODES[id].type; }
  /** Rozmístí popisky. Počítá se jen tehdy, když se něco změnilo. */
  private arrange(s: GameState) {
    this.measure(performance.now());
    const { x: cx, y: cy, k } = this.cam, me = s.players[s.current].node;
    const sign = JSON.stringify([cx.toFixed(1), cy.toFixed(1), k.toFixed(4), this.w, this.h, s.current, s.players.map(p => p.node), Object.keys(this.owners), [...this.dark], [...this.crates.keys()], this.preview?.ends, this.ui, this.anchorBoxes]);
    if (sign === this.laid) return;
    this.laid = sign;
    const size = Math.round(Math.max(11, Math.min(14, (11.5 * k) / 0.84)) * 2) / 2;

    // Figurky a pole: figurky se zakrýt nesmí, pole jen v nouzi.
    const here = new Set(s.players.map(p => p.node)), blocks: Box[] = [...this.ui, ...this.anchorBoxes];
    for (const id of here) {
      const [x, y] = this.screen(id, PAD_Z), g = k * (id === me ? 1.35 : 1), wide = id === MAP.start ? 1.5 : 1;
      blocks.push({ x: x - 30 * g * wide, y: y - 46 * g, w: 60 * g * wide, h: 62 * g });
    }
    { // jmenovka hráče na tahu
      const [x, y] = iso(...this.spot(s, s.current), 1.22), w = this.labels.name(s.players[s.current].name, PLAYER_COLORS[s.current], true).w;
      blocks.push({ x: x * k + cx - w / 2, y: y * k + cy - 32, w, h: 32 });
    }
    const soft = MAP.nodes.filter(n => n.type !== 'corridor').flatMap(n => { const [x, y] = this.screen(n.id, PAD_Z); const b = { x: x - 17 * k, y: y - 34 * k, w: 34 * k, h: 48 * k }; return n.type === 'fragment' ? [b, b, b] : [b]; });

    const wants: Want[] = [];
    if (this.small) wants.push(this.wantZone(NODES[me].zone));
    if (k >= 0.4) {
      const sprite = this.labels.core(Math.max(0.8, Math.min(1.5, Math.round((k / 0.84) * 10) / 10))), [x, y] = iso(CORE.x, CORE.y, ORB);
      wants.push({ key: 'core', sprite, x: x * k + cx, y: y * k + cy, spots: [[0, -30 * k - sprite.h / 2]] });
    }
    for (const id of this.preview?.ends ?? []) wants.push(this.wantEnd(id, size + 1));
    if (k >= 0.5 && !this.anchors.length && !this.preview && s.players[s.current].control === 'human') wants.push(...this.wantRoutes(me, size));
    if (k >= 0.55) wants.push(...this.wantCaptions(me, here, size));
    this.labels.layout(wants, blocks, soft, { x: 4, y: 4, w: this.w - 8, h: this.h - 8 });
  }
  /** Na malé obrazovce není vidět celá stanice, proto se napíše, kde hráč právě je. */
  private wantZone(z: number): Want {
    const q = z >= 1 && z <= 3 ? KINDS[z - 1] : null;
    const sprite = q ? this.labels.pill(`${z} ${q.zone}: ${q.plural}`, q.color, 12.5, 'gem') : this.labels.pill(z === 0 ? 'Start' : 'Předsíň Jádra', C.azure, 12.5);
    return { key: `zone${z}`, sprite, x: this.insets.l + 8, y: this.insets.t + 6, spots: [[sprite.w / 2, sprite.h / 2]] };
  }
  /** Na jakém poli hráč skončí s vybranou kostkou. */
  private wantEnd(id: string, size: number): Want {
    const type = this.typeOf(id), k = this.cam.k, [x, y] = this.screen(id, PAD_Z);
    const sprite = this.labels.pill(CAPTION[type] ?? (type === 'core' ? 'Jádro' : type === 'junction' ? 'Rozcestí' : 'Chodba'), colorOf(NODES[id], type), size);
    return { key: `end${id}`, sprite, x, y, spots: [[0, 26 * k + sprite.h / 2], [sprite.w / 2 + 42 * k, 0], [-sprite.w / 2 - 42 * k, 0], [0, -46 * k - sprite.h / 2]] };
  }
  /** Názvy tras u rozcestí, ke kterému hráč na tahu přijde; při rozhodování je nahradí tlačítka. */
  private wantRoutes(me: string, size: number): Want[] {
    let at = me;
    if (NODES[me].route) return [];
    for (let i = 0; i < 12 && NODES[at].type !== 'junction' && NODES[at].next.length; i++) at = NODES[at].next[0];
    const j = NODES[at], k = this.cam.k;
    if (j.type !== 'junction') return [];
    return [...j.next].sort((a, b) => +!!NODES[b].shaft - +!!NODES[a].shaft).map(id => { // šachta první: má jisté místo uvnitř
      const n = NODES[id], shaft = n.route === 'shaft', archive = n.route === 'archive', l = Math.hypot(n.x - j.x, n.y - j.y);
      const leader = shaft ? '#ffd36a' : archive ? KINDS[kindOfZone(n.zone)].color : C.phosphor;
      const sprite = this.labels.pill(shaft ? 'Šachta: zkratka' : archive ? 'Archiv: data' : 'Chodba: energie', leader, size, shaft ? (this.owners[SHAFT_AT[at].id] ? 'open' : 'lock') : archive ? 'gem' : 'bolt');
      const f = shaft ? 2.9 / l : 0.7, [x, y] = iso(j.x + (n.x - j.x) * f, j.y + (n.y - j.y) * f), w = sprite.w / 2, h = sprite.h / 2;
      const spots: Pt[] = shaft ? [[0, 0]] : []; // šachta je prázdná, popisek se vejde přímo do ní
      for (const q of [26, 56, 90]) spots.push([0, -h - q * k], [0, h + q * k], [w + q * k, -h - 12 * k], [-w - q * k, -h - 12 * k], [w + q * k, h + 16 * k], [-w - q * k, h + 16 * k], [w, -h - q * k], [-w, -h - q * k], [w, h + q * k], [-w, h + q * k]);
      return { key: `way${id}`, sprite, x: x * k + this.cam.x, y: y * k + this.cam.y, leader, spots };
    });
  }
  /** Popisky polí: data a doky vždy, ostatní jen kousek před figurkou nebo při velkém přiblížení. */
  private wantCaptions(me: string, here: Set<string>, size: number): Want[] {
    const k = this.cam.k, near = new Set<string>();
    let edge = [me];
    for (let i = 0; i < 4; i++) {
      edge = edge.flatMap(id => NODES[id].next.filter(t => NODES[id].shaft || !NODES[t].shaft || this.owners[NODES[t].shaft!]));
      edge.forEach(id => near.add(id));
    }
    const rank = (id: string) => { const type = this.typeOf(id); return type === 'fragment' ? 0 : type === 'dock' ? 1 : near.has(id) ? 2 : k >= 1.35 ? 3 : 9; };
    const want = (key: string, id: string, text: string, col: string, px: number): Want => {
      const sprite = this.labels.caption(text, col, px), [x, y] = this.screen(id, PAD_Z);
      return { key, sprite, x, y, spots: [[0, 22 * k + sprite.h / 2], [sprite.w / 2 + 34 * k, 10 * k], [-sprite.w / 2 - 34 * k, 10 * k]] };
    };
    const free = (id: string) => !here.has(id) && !this.preview?.ends.includes(id);
    return [
      ...MAP.nodes.map(n => n.id).filter(id => CAPTION[this.typeOf(id)] && free(id) && rank(id) < 9 && !this.crates.has(id)).sort((a, b) => rank(a) - rank(b)).map(id => {
        const type = this.typeOf(id);
        return want(`cap${id}`, id, CAPTION[type]!, mix(colorOf(NODES[id], type), '#ffffff', type === 'interference' ? 0.35 : 0.2), type === 'fragment' ? size + 0.5 : size - 0.5);
      }),
      ...[...this.crates.keys()].filter(free).map(id => want(`box${id}`, id, 'Zásilka', '#ffd36a', size - 0.5)),
    ];
  }
  /** Jmenovky jedou s figurkami: hráč na tahu vždy, ostatní jen když je kam. */
  private names(c: CanvasRenderingContext2D, s: GameState) {
    const k = this.cam.k;
    if (s.phase === 'over' || k < 0.4) return;
    const taken: Box[] = [...this.anchorBoxes], order = s.players.map(p => p.id).sort((a, b) => +(b === s.current) - +(a === s.current));
    const at = (i: number, z: number): Pt => { const [x, y] = iso(this.drones[i].x, this.drones[i].y, z + this.drones[i].z); return [x * k + this.cam.x, y * k + this.cam.y]; };
    const clash = (b: Box) => taken.some(t => b.x < t.x + t.w && t.x < b.x + b.w && b.y < t.y + t.h && t.y < b.y + b.h);
    for (const i of order) { const [x, y] = at(i, 0.5), r = (i === s.current ? 30 : 22) * k; taken.push({ x: x - r, y: y - r * 0.8, w: r * 2, h: r * 1.6 }); }
    for (const i of order) {
      const on = i === s.current, sp = this.labels.name(s.players[i].name, PLAYER_COLORS[i], on), [tx, ty] = at(i, on ? 1.22 : 0.95), [bx, by] = at(i, 0);
      const spots: Pt[] = on ? [[tx, ty - sp.h / 2]] : [[tx, ty - sp.h / 2], [bx, by + 24 * k + sp.h / 2], [bx + 34 * k + sp.w / 2, by - 10 * k], [bx - 34 * k - sp.w / 2, by - 10 * k], [tx, ty - sp.h * 1.8]];
      for (const [x, y] of spots) {
        const b = { x: Math.round(x - sp.w / 2), y: Math.round(y - sp.h / 2), w: sp.w, h: sp.h };
        if (on ? this.anchorBoxes.some(t => b.x < t.x + t.w && t.x < b.x + b.w && b.y < t.y + t.h && t.y < b.y + b.h) : clash(b)) continue;
        taken.push(b); c.drawImage(sp.cv, b.x, b.y, sp.w, sp.h);
        break;
      }
    }
  }

  private overseer(c: CanvasRenderingContext2D, e: { x: number; y: number }, t: number) {
    const [x, y] = iso(e.x, e.y, 0.75 + (this.reduced ? 0 : Math.sin(t * 1.1) * 0.04));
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

