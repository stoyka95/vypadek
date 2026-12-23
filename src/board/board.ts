import { narrow } from './narrow';
import * as THREE from 'three';
import { fieldType } from '../engine/engine';
import { MAP, NODES, SHAFT_AT, SHAFTS } from '../engine/map';
import { CARDS, EVENTS, KINDS, kindOfZone } from '../engine/content';
import type { FieldType, GameEvent, GameState } from '../engine/types';
import { Beacon, Crate, Dice, Robot, Warden } from './actors';
import { Fx } from './fx';
import { flow, ribbon, shared } from './ground';
import { V, retire } from './kit';
import { Labels, type Box, type Want } from './labels';
import { DIST, FOV, Lens, PITCH, Stage, type Quality } from './stage';
import { C, CAPTION, captionOf, colorOf, KIND_SIGN, icon, mix, PLAYER_COLORS, rgba } from './theme';
import { at as planAt, HALLS } from './plan';
import { ORB, TOP, TRAY, World } from './world';
import { sfx } from '../game/audio';

type Pt = [number, number];
interface Drone { x: number; y: number; h: number; z: number; tx: number; ty: number; th: number; busy: boolean; cargo: number[] }
interface Float { p: THREE.Vector3; text: string; color: string; t: number; row: number }
export interface Insets { l: number; r: number; t: number; b: number }
export type Anchor = { node: string; el: HTMLElement; dy?: number };
export type Graphics = 'auto' | Quality;

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** Na téhle velikosti (pixelů na metr stanice) mají popisky svou základní velikost. */
const UNIT = 32;

const ALARM = new THREE.Color('#ff5a4a');
/** Herní plán: 3D stanice a nad ní plátno s popisky. Vlastní herní hodiny: pauza je zastaví, rychlost je násobí, přeskočení je dožene. */
export class Board {
  private ctx: CanvasRenderingContext2D;
  private lens = new Lens();
  private stage: Stage | null = null;
  private world: World | null = null;
  private fx = new Fx();
  /** Světlo nad figurkou na tahu. Je na scéně pořád: kdyby počet světel kolísal, připravovaly by se znovu všechny materiály. */
  private lamp = new THREE.PointLight('#ffffff', 0, 4, 1.6);
  /** Vzorky předmětů, které se ve hře objeví až později; pár snímků pod podlahou a karta je na ně připravená. */
  private samples: { root: THREE.Group; frames: number } | null = null;
  private dice = new Dice();
  private robots: Robot[] = [];
  private warden: Warden | null = null;
  private boxes = new Map<string, { o: Crate; at: number }>();
  private beacons: Beacon[] = [];
  private path: THREE.Mesh[] = [];
  private marked = '';
  private hoverRing: Beacon | null = null;
  private raf = 0;
  private last = 0;
  private drawn = 0;          // kdy se naposledy kreslila 3D scéna
  private clock = 0;          // herní čas pro animace událostí
  private amb = 0;            // čas prostředí
  private sleeps: { at: number; done: () => void }[] = [];
  private drones: Drone[] = [];
  private floats: Float[] = [];
  private state: GameState | null = null;
  private owners: Record<string, string> = {};
  private eye: { x: number; y: number; h: number } | null = null;
  private dark = new Set<string>();
  private glitch = 0;
  private shock = 0;
  /** Jak je stanice sešlá: 0 v první směně, 1 v poslední. */
  private decay = 0;
  private dip = 0; private spark = 6;
  /** Ztlumení před velkou chvílí: `hush` je teď, `want` kam míří. */
  private hush = 0; private want = 0;
  private look3d = '';
  private power = 1;          // náběh osvětlení 0..1
  private intro = 0;          // přílet kamery 1..0
  private look: { p: THREE.Vector3; k: number; until: number } | null = null;
  private cam = { x: 0, y: 0, k: 1 };
  private aimed = { x: 0, y: 0, k: 1 };
  private still = false;
  /** Chůze: kamera sjede k figurce a jde s ní. `walk` je 0 (celý plán) až 1 (zblízka). */
  private walk = 0;
  private walkUntil = -1;
  private walkTo = 1;
  private walkYaw = 0;
  private heading = 0;
  private walker = V(0, 0, 0);
  private from = V(0, 0, 0);
  private dist = DIST;
  private moved = false;
  /** Smí kamera jít s figurkou? */
  follow = true;
  private title: { zone: number; t: number } | null = null;
  private user: { x: number; y: number; k: number } | null = null;
  private insets: Insets = { l: 0, r: 0, t: 0, b: 0 };
  private dpr = 1;
  private w = 1;
  private h = 1;
  private anchors: Anchor[] = [];
  private anchorBoxes: Box[] = [];
  private labels = new Labels();
  private laid = '';          // podpis posledního rozmístění popisků
  private laidAt = 0;
  private ui: Box[] = [];     // panely nad plánem, pod které popisky nepatří
  private uiAt = 0;
  private hover: string | null = null;
  private wash: { color: string; t: number } | null = null;
  /** Kreslí prohlížeč právě teď? V zakrytém okně snímky zastaví. */
  get drawing() { return performance.now() - this.last < 2000; }
  targets: { node: string; color: string }[] = [];
  preview: { nodes: string[]; ends: string[]; color: string } | null = null;
  /** Kam může hráč s hozenými kostkami dojít. */
  reachable: Set<string> | null = null;
  paused = false;
  speed = 1;
  skipping = false;
  reduced = false;
  attract = false;
  onHover: (node: string | null, x: number, y: number) => void = () => {};
  onPick: (node: string) => void = () => {};

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    try {
      this.stage = new Stage(cv, this.lens.camera);
      this.stage.scene.add(this.lamp);
      this.world = new World();
      const world = this.world;
      this.stage.onQuality = q => { world.thrifty(q !== 'high'); this.lamp.visible = q === 'high'; };
      this.stage.onQuality(this.stage.quality);
      this.stage.scene.add(this.world.root, this.fx.root, this.dice.root);
      this.dice.onHit = p => { this.fx.ring(V(p.x, p.y - 0.5, p.z), C.gold, 1.4, 0.4); this.fx.burst(V(p.x, p.y - 0.4, p.z), C.gold, 8, 1.6, { size: 0.14, life: 0.5 }); };
    } catch { this.stage?.destroy(); this.stage = null; this.world = null; } // bez WebGL se kreslí zjednodušený plán
    cv.classList.toggle('flat', !this.stage);
    Promise.all([document.fonts?.load('800 20px "Big Shoulders Stencil Display"', 'JÁDROŘÍ123'), document.fonts?.load('600 13px "IBM Plex Mono"', 'Energie ěšíá')])
      .then(() => { this.world?.letters(); this.labels.reset(); this.laid = ''; }).catch(() => {});
    this.bindPointer();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  destroy() { cancelAnimationFrame(this.raf); this.stage?.destroy(); }

  /** Kvalita obrazu: automatická, nebo podle volby hráče. */
  setGraphics(g: Graphics) {
    const s = this.stage;
    if (!s || s.software) return;
    s.fixed = g !== 'auto';
    const q = g === 'auto' ? s.best : g;
    if (q !== s.quality) s.setQuality(q);
  }
  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this.lens.resize(w, h);
    this.stage?.resize(w, h);
    if (this.stage) this.fx.resize(this.stage.renderer.domElement.height);
    this.frameKey = '';
    Object.assign(this.cam, this.desired());
    if (this.labels.dpr !== this.dpr) { this.labels.dpr = this.dpr; this.labels.reset(); }
    this.laid = ''; this.drawn = 0;
  }
  setInsets(i: Insets) { this.insets = i; }
  setAnchors(a: Anchor[]) { this.anchors = a; }

  // ---- kamera ----
  /** Pixelů na metr stanice při přiblížení 1. */
  private get unit0() { return this.h / (2 * DIST * Math.tan((FOV * Math.PI) / 360)); }
  /** Měřítko popisků. */
  private get k() { return (this.cam.k * this.unit0 * DIST) / this.dist / UNIT; }
  /** Malá obrazovka: celá stanice by nebyla čitelná, kamera proto sleduje figurku. */
  private get small() { return narrow(this.w, this.h) && !!this.state && !this.attract; }
  /** Bod stanice na obrazovce. */
  private at(x: number, y: number, h: number): Pt { return this.lens.at(x, y, h); }
  /** Bod stanice na obrazovce, jako by kamera nebyla posunutá ani přiblížená. */
  private bare(x: number, y: number, h: number): Pt { const [px, py] = this.at(x, y, h), a = this.aimed; return [(px - a.x) / a.k, (py - a.y) / a.k]; }
  private aim(yaw: number, pitch: number, dist: number, cam: { x: number; y: number; k: number }, to?: THREE.Vector3) {
    this.dist = dist;
    this.lens.aim(yaw, pitch, dist, cam, to);
    this.aimed = { x: cam.x, y: cam.y, k: cam.k };
  }
  private desired() {
    const { l, r, t, b } = this.insets, W = this.w, H = this.h;
    if (this.user) return { ...this.user };
    if (this.attract || !this.state) { const k = Math.max(1.05, (W / H) * 0.62); return { k, x: (W * (1 - k)) / 2, y: (H * (1 - k)) / 2 }; }
    const free = { x: l + (W - l - r) / 2, y: t + (H - t - b) / 2 };
    if (this.walkGoal() > 0.5 && this.walk > 0.02) { const k = this.small ? 0.85 : 1; return { k, x: free.x - (this.w / 2) * k, y: free.y + H * 0.04 - (H / 2) * k }; }
    if (this.small) {
      const k = 38 / this.unit0, d = this.drones[this.state.current], [fx, fy] = d ? this.bare(d.x, d.y, d.h) : [W / 2, H / 2];
      return { k, x: free.x - fx * k, y: free.y - fy * k };
    }
    const base = this.framed(), q = this.look;
    if (!q || this.reduced) return base;
    if (this.clock > q.until) { this.look = null; return base; }
    // Přiblížení na důležitou chvíli: jen částečné, ať je pořád vidět okolí.
    const [fx, fy] = this.bare(q.p.x, q.p.z, q.p.y), k = base.k * q.k, x = free.x - fx * k, y = free.y - fy * k, keep = { x: free.x - (free.x - base.x) * q.k, y: free.y - (free.y - base.y) * q.k };
    return { k, x: x * 0.6 + keep.x * 0.4, y: y * 0.6 + keep.y * 0.4 };
  }
  private walkGoal() { return this.clock < this.walkUntil && this.follow && !this.reduced && !this.skipping && !this.attract && !this.user ? this.walkTo : 0; }
  /** Kamera půjde ještě `seconds` s figurkou na tahu. */
  private stride(i: number, seconds: number) {
    if (this.state?.current !== i) return;
    this.walkTo = this.state.players[i].control === 'human' ? 1 : 0;
    this.walkUntil = Math.max(this.walkUntil, this.clock + seconds);
  }
  private focusOn(p: THREE.Vector3, k: number, seconds: number) { if (!this.skipping) this.look = { p, k, until: this.clock + seconds }; }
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
    this.lens.aim(0, PITCH, DIST, { x: 0, y: 0, k: 1 });
    const u0 = this.unit0, spots = MAP.nodes.map(n => { const [x, y] = this.at(n.x, n.y, n.h + TOP), r = (n.type === 'start' ? 2.4 : 1.1) * u0; return { x: x - r, y: y - r * 1.5, w: r * 2, h: r * 2.4, cost: n.type === 'corridor' ? 0.5 : n.type === 'start' ? 4 : 1 }; });
    { const s = HALLS[1], [x, z] = planAt((s.u0 + s.u1) / 2, s.v0), [px, py] = this.at(x, z, s.h + 2.2); spots.push({ x: px - 2.2 * u0, y: py - u0, w: 4.4 * u0, h: 2 * u0, cost: 2 }); }
    { const [px, py] = this.at(TRAY.x, TRAY.z, TRAY.y); spots.push({ x: px - 2 * u0, y: py - 1.4 * u0, w: 4 * u0, h: 2.8 * u0, cost: 1.5 }); }
    this.lens.aim(0, PITCH, DIST, this.aimed);
    let best = { score: -Infinity, x: 0, y: 0, k: 1 };
    const x0 = Math.min(...spots.map(p => p.x)), x1 = Math.max(...spots.map(p => p.x + p.w)), y0 = Math.min(...spots.map(p => p.y)), y1 = Math.max(...spots.map(p => p.y + p.h));
    for (let k = 2.2; k >= 0.3; k -= 0.02) {
      if (k < best.score) break;
      const sx = W - 16 - (x1 - x0) * k, sy = H - t - b - (y1 - y0) * k;
      if (sx < 0 || sy < 0) continue;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 6; j++) {
        const x = 8 + (sx * i) / 12 - x0 * k, y = t + (sy * j) / 6 - y0 * k;
        let under = 0;
        for (const p of spots) for (const u of side) if (p.x * k + x < u.x + u.w && (p.x + p.w) * k + x > u.x && p.y * k + y < u.y + u.h && (p.y + p.h) * k + y > u.y) { under += p.cost; break; }
        const score = k - under * 0.06 - Math.abs(i - 6) * 0.0008 - Math.abs(j - 3) * 0.0008;
        if (score > best.score) best = { score, x, y, k };
      }
    }
    if (best.score === -Infinity) { const k = Math.max(0.3, (W - 16) / (x1 - x0)); best = { score: 0, k, x: W / 2 - ((x0 + x1) / 2) * k, y: (t + H - b) / 2 - ((y0 + y1) / 2) * k }; }
    return (this.frameView = { x: best.x, y: best.y, k: best.k });
  }
  resetView() { this.user = null; }
  get following() { return !this.user; }
  zoom(f: number, px = this.w / 2, py = this.h / 2) {
    const u = this.user ?? { ...this.cam };
    const k = Math.min(4, Math.max(0.4, u.k * f));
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
    const u = this.cam.k * this.unit0;
    let best: string | null = null, bd = 1;
    for (const n of MAP.nodes) {
      const [x, y] = this.screen(n.id, 0.4), r = n.type === 'core' ? 2.6 : n.type === 'start' ? 1.5 : 1;
      const d = Math.hypot((px - x) / (u * 0.95 * r), (py - y) / (u * 0.85 * r));
      if (d < bd) { bd = d; best = n.id; }
    }
    return best;
  }
  screen(node: string, z = 0): Pt { const n = NODES[node]; return this.at(n.x, n.y, n.h + TOP + z); }
  private node(id: string, up = 0) { const n = NODES[id]; return V(n.x, n.h + TOP + up, n.y); }

  // ---- stav ----
  private spot(s: GameState, i: number): [number, number, number] {
    const p = s.players[i], n = NODES[p.node];
    const same = s.players.filter(q => q.node === p.node).map(q => q.id), h = n.h + TOP;
    if (n.type === 'core') { const a = i * 1.5 + 0.9; return [Math.cos(a) * 2.2, Math.sin(a) * 2.2, 0.12]; }
    if (same.length === 1) return [n.x, n.y, h];
    const a = (same.indexOf(i) / same.length) * Math.PI * 2 - Math.PI / 4 + (same.length === 2 ? Math.PI / 4 : 0);
    const r = n.type === 'start' ? 0.95 : 0.6;
    return [n.x + Math.cos(a) * r, n.y + Math.sin(a) * r * 0.8, h];
  }
  /** Nastaví zobrazený stav; figurky, které se nehýbou, dojedou na místo. */
  sync(s: GameState | null, hard = false) {
    this.state = s;
    this.laid = '';
    if (!s) {
      this.drones = []; this.eye = null; this.dark.clear(); this.owners = {}; this.robots.forEach(r => r.root.removeFromParent()); this.robots = [];
      this.setCrates([]); this.dice.hide(); this.fx.clear(); this.look = null; this.power = 1;
      this.paintPads();
      return;
    }
    if (this.drones.length !== s.players.length) {
      this.drones = s.players.map(() => ({ x: 0, y: 0, h: 0, z: 0, tx: 0, ty: 0, th: 0, busy: false, cargo: [0, 0, 0] }));
      this.build(s);
      hard = true;
    }
    s.players.forEach((p, i) => {
      const [x, y, h] = this.spot(s, i), d = this.drones[i];
      d.tx = x; d.ty = y; d.th = h; d.busy = false; d.cargo = [...p.cargo];
      if (hard) { d.x = x; d.y = y; d.h = h; d.z = 0; }
    });
    this.owners = Object.fromEntries(Object.entries(s.owners).map(([x, o]) => [x, PLAYER_COLORS[o]]));
    this.dark = new Set(s.overseer?.dark ?? []);
    this.paintPads();
    this.setCrates(s.crates.map(x => x.node));
    if (s.overseer) { const n = NODES[s.overseer.node]; this.eye = { x: n.x, y: n.y, h: n.h }; } else this.eye = null;
    if (hard) { this.power = this.reduced ? 1 : 0; this.intro = this.reduced ? 0 : 1; this.fx.clear(); this.floats = []; this.look = null; this.dice.hide(); }
  }
  /** Přepíše pole a závory podle stavu hry. */
  private paintPads() {
    if (!this.world) return;
    for (const n of MAP.nodes) this.world.setPad(n.id, this.typeOf(n.id));
    for (const x of MAP.shafts) this.world.setGate(x.id, this.owners[x.id] ?? null);
  }
  private typeOf(id: string): FieldType { return this.dark.has(id) ? 'interference' : this.state ? fieldType(this.state, id) : NODES[id].type; }
  private setCrates(nodes: string[]) {
    for (const [id, b] of this.boxes) if (!nodes.includes(id)) { b.o.root.removeFromParent(); this.boxes.delete(id); }
    for (const id of nodes) this.addCrate(id, -99);
  }
  private addCrate(id: string, at: number) {
    if (this.boxes.has(id)) return;
    const n = NODES[id], o = new Crate(n.x, n.h + TOP, n.y);
    this.boxes.set(id, { o, at });
    this.stage?.scene.add(o.root);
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
  skip() { this.skipping = true; this.look = null; this.dice.settle(); this.sleeps.splice(0).forEach(s => s.done()); }

  // ---- animace událostí ----
  async play(ev: GameEvent): Promise<void> {
    const i = 'player' in ev ? ev.player : -1, drone = this.drones[i] as Drone | undefined, col = i >= 0 ? PLAYER_COLORS[i] : C.azure, fx = this.fx;
    /** Místo u figurky, o `up` nad polem. */
    const pos = (up = 0.8, d = drone) => (d ? V(d.x, d.h + d.z + up, d.y) : V(0, 2, 0));
    const say = (text: string, color: string, d = drone) => this.float(pos(2.9, d), text, color);
    switch (ev.e) {
      case 'diceRolled': sfx.dice(); this.dice.throw(ev.dice); await this.sleep(950); this.dice.settle(); break;
      case 'diceAssigned':
        sfx.relay();
        if (ev.stalled) say('bez pohybu', C.danger);
        await this.sleep(160);
        break;
      case 'energy': {
        say(`${ev.delta > 0 ? '+' : '−'}${Math.abs(ev.delta)} energie`, ev.delta > 0 ? C.phosphor : C.danger);
        if (ev.delta > 0 && drone) {
          sfx.energy();
          if (ev.why === 'power') {
            fx.pillar(pos(0), C.phosphor, 1, 6, 0.7); fx.ring(pos(0), C.phosphor, 2.6, 0.8); fx.swirl(() => pos(0.1), C.phosphor, 0.7);
            const n = this.state?.players[i].node; if (n) this.world?.flash(n);
            this.world?.ripple(drone.x, drone.y, C.phosphor, 0.6);
            for (let k = 0; k < 2; k++) { const a = Math.random() * 7; fx.bolt(V(drone.x + Math.cos(a) * 1.2, drone.h + 2.6, drone.y + Math.sin(a) * 1.2), () => pos(0.7), C.phosphor, 0.35); }
          }
          fx.burst(pos(0.3), C.phosphor, ev.why === 'power' ? 34 : 10, 2.2);
        } else sfx.relay();
        await this.sleep(ev.why === 'power' ? 480 : 240);
        break;
      }
      case 'moved': {
        if (!drone) break;
        const b = NODES[ev.to], x0 = drone.x, y0 = drone.y, h0 = drone.h, h1 = b.type === 'core' ? 0.12 : b.h + TOP;
        const [bx, by] = b.type === 'core' && this.state ? this.spot({ ...this.state, players: this.state.players.map(p => (p.id === i ? { ...p, node: ev.to } : p)) }, i) : [b.x, b.y];
        drone.busy = true;
        this.robots[i].yaw = this.heading = Math.atan2(bx - x0, by - y0);
        const near = this.state?.current === i && this.state.players[i].control === 'human';
        this.stride(i, 1.8);
        // Vstup do jiného sálu: kamera ukáže, kam se přišlo.
        if (near && b.zone !== NODES[ev.from].zone && b.zone >= 1) { this.title = { zone: b.zone, t: 0 }; if (b.zone <= 3) { this.world?.ripple(bx, by, KINDS[b.zone - 1].color, 1.3, 12); sfx.unlock(); } }
        const dur = (near ? 240 : 190) + Math.hypot(bx - x0, by - y0) * (near ? 95 : 75);
        await this.tween(dur, t => {
          const e = ease(t);
          drone.x = x0 + (bx - x0) * e; drone.y = y0 + (by - y0) * e; drone.h = h0 + (h1 - h0) * e; drone.z = Math.sin(Math.PI * t) * 0.75;
          fx.burst(pos(0.25), col, 2, 0.5, { g: 0.2, life: 0.6, size: 0.3 });
        });
        Object.assign(drone, { tx: bx, ty: by, th: h1, h: h1, z: 0 });
        sfx.step(b.zone);
        fx.ring(pos(0), col, 1.5, 0.45); this.world?.flash(ev.to); if (near) this.world?.ripple(bx, by, col, 0.3, 9);
        await this.sleep(40);
        break;
      }
      case 'tube': {
        if (!drone || !this.world) { await this.sleep(300); break; }
        drone.busy = true;
        say('potrubím!', '#cfe4ff'); sfx.unlock();
        fx.ring(pos(0), '#cfe4ff', 2.4, 0.7); fx.burst(pos(0.4), '#cfe4ff', 30, 2.4);
        const curve = new THREE.CatmullRomCurve3(this.world.pipePath(ev.from));
        const p = V(0, 0, 0), end = NODES[ev.to];
        await this.tween(950, t => {
          curve.getPointAt(ease(t), p);
          drone.x = p.x; drone.y = p.z; drone.h = p.y - 0.8; drone.z = 0;
          this.robots[i].yaw += 0.5;
          fx.burst(p, col, 4, 0.9, { g: 0.2, life: 0.7, size: 0.36 });
        });
        Object.assign(drone, { x: end.x, y: end.y, h: end.h + TOP, tx: end.x, ty: end.y, th: end.h + TOP, z: 0 });
        fx.ring(pos(0), '#cfe4ff', 2.4, 0.7); fx.burst(pos(0.3), '#cfe4ff', 30, 2.4); this.kick(0.35);
        sfx.drop();
        await this.sleep(200);
        break;
      }
      case 'vault': {
        if (ev.result === 'poor') { say('trezor: málo energie', C.danger); await this.sleep(350); }
        if (ev.result !== 'opened' && ev.result !== 'alarm') break;
        const kc = KINDS[kindOfZone(NODES[ev.node].zone)].color;
        this.focusOn(this.node(ev.node, 1), 1.35, 1.6);
        if (ev.roll) await this.suspense(350);
        // Číselník cvaká čím dál rychleji a u rizikového pokusu se na okamžik zastaví.
        for (let k = 0; k < 5; k++) { sfx.tick(); fx.ring(this.node(ev.node), C.gold, 1.2 + k * 0.45, 0.5); await this.sleep(210 - k * 28); }
        if (ev.roll) { this.float(this.node(ev.node, 2.2), `hod ${ev.roll}`, ev.result === 'alarm' ? C.danger : C.phosphor); await this.sleep(420); }
        this.release();
        if (ev.result === 'alarm') {
          sfx.alarm(); say('poplach!', C.danger); this.shock = 1; this.kick(0.7);
          this.world?.setPad(ev.node, 'corridor'); this.world?.ripple(NODES[ev.node].x, NODES[ev.node].y, C.danger, 1.6);
          for (let k = 0; k < 4; k++) fx.ring(this.node(ev.node), C.danger, 2 + k, 0.8, k * 0.12);
          await this.sleep(700);
          break;
        }
        sfx.unlock();
        fx.pillar(this.node(ev.node), '#ffffff', 1.2, 9, 0.8); fx.confetti(this.node(ev.node, 0.8), 70); this.world?.setPad(ev.node, 'corridor');
        this.world?.ripple(NODES[ev.node].x, NODES[ev.node].y, kc, 1); this.kick(0.4);
        await this.sleep(350);
        break;
      }
      case 'missionDone': {
        sfx.contract();
        fx.confetti(pos(1), 120, 5); fx.pillar(pos(0), C.gold, 1.4, 10, 0.9);
        for (let k = 0; k < 3; k++) fx.ring(pos(0), k % 2 ? col : C.gold, 4 + k * 2, 1.2, k * 0.15);
        if (drone) this.world?.ripple(drone.x, drone.y, C.gold, 1.2);
        await this.sleep(900);
        break;
      }
      case 'shaftHacked': {
        const x = SHAFTS[ev.shaft], gate = this.node(x.junction, 0.8).lerp(this.node(x.entry, 0.8), 0.45);
        sfx.hack();
        fx.bolt(() => pos(0.9), gate, col, 1.1);
        await this.tween(1100, t => this.world?.setGate(ev.shaft, t > 0.1 ? col : null, t));
        this.owners = { ...this.owners, [ev.shaft]: col };
        fx.ring(this.node(x.entry), col, 3.4, 0.9); fx.burst(gate, col, 46, 3);
        this.world?.ripple(NODES[x.entry].x, NODES[x.entry].y, col, 0.8);
        sfx.unlock();
        await this.sleep(450);
        break;
      }
      case 'tollPaid': {
        say(`mýtné −1`, C.danger);
        const o = this.drones[ev.owner];
        if (o) { say('mýtné +1', C.phosphor, o); fx.fly(pos(0.9), () => pos(0.9, o), C.phosphor, 0.6); }
        sfx.energy();
        await this.sleep(350);
        break;
      }
      case 'fragment': {
        this.stride(i, 1.6);
        const k = KINDS[ev.kind], from = this.node(ev.node, 0.9);
        say(`+${ev.delta} ${k.name.toLowerCase()}`, k.color);
        for (let j = 0; j < ev.delta; j++) fx.fly(from, () => pos(1.2), k.color, 0.5, j * 0.14, () => { fx.burst(pos(1.2), k.color, 26, 2.4); if (drone) drone.cargo[ev.kind]++; }, 1.4);
        fx.ring(pos(0), k.color, 2.6, 0.9); fx.pillar(pos(0), k.color, 1, 6, 0.6);
        if (drone) this.world?.ripple(drone.x, drone.y, k.color, 0.8);
        sfx.fragment();
        await this.sleep(620);
        break;
      }
      case 'interference':
        if (ev.result === 'shielded') { say('odstíněno', C.azure); fx.ring(pos(0.4), C.azure, 2, 0.7); sfx.relay(); await this.sleep(350); break; }
        if (ev.result === 'paid') { fx.swirl(() => pos(0), C.phosphor, 0.6); await this.sleep(120); break; }
        this.glitch = this.reduced ? 0 : 0.55; this.kick(0.35);
        sfx.noise();
        fx.burst(pos(0.4), C.danger, 34, 2.6); fx.ring(pos(0), C.danger, 2.6, 0.7);
        for (let k = 0; k < 3; k++) fx.bolt(pos(0.1).add(V(Math.cos(k * 2.1) * 1.4, 0.2, Math.sin(k * 2.1) * 1.4)), () => pos(0.8), C.danger, 0.5);
        await this.sleep(450);
        break;
      case 'dataLost':
        ev.cargo.forEach((n, j) => { for (let k = 0; k < n; k++) { fx.fly(pos(1), pos(0).add(V(1.6, -3, 1.6)), KINDS[j].color, 0.8, 0, undefined, 2); if (drone) drone.cargo[j]--; } });
        say('data pryč', C.danger); sfx.drop();
        await this.sleep(400);
        break;
      case 'cardGift': if (ev.card) { say('+ karta', C.gold); fx.swirl(() => pos(0), C.gold, 0.6); sfx.fragment(); await this.sleep(350); } break;
      case 'stall': say('příští tah stojí', C.danger); await this.sleep(300); break;
      case 'boost': say(`pohyb ${ev.delta > 0 ? '+' : '−'}${Math.abs(ev.delta)}`, ev.delta > 0 ? C.azure : C.danger); await this.sleep(300); break;
      case 'terminalOpened': fx.ring(pos(0), '#5bbcff', 2.2, 0.7); sfx.terminal(); await this.sleep(250); break;
      case 'moduleBought':
        fx.swirl(() => pos(0), '#2fe6cf', 0.9); fx.burst(pos(0.6), '#2fe6cf', 36, 2.4); fx.ring(pos(0), '#2fe6cf', 2.4, 1);
        sfx.unlock();
        await this.sleep(500);
        break;
      case 'score': if (ev.why !== 'data') { say(`+${ev.delta} ${ev.label}`, C.gold); fx.burst(pos(1), C.gold, 12, 1.6); } await this.sleep(ev.why === 'combo' ? 120 : 260); break;
      case 'combo': sfx.combo(ev.n); fx.burst(pos(0.8), col, 8 + ev.n * 6, 2.6); if (ev.n >= 3) fx.swirl(() => pos(0), col, 0.7); break;
      case 'comboLost': say('série přerušena', C.danger); break;
      case 'contractDone': sfx.contract(); fx.confetti(pos(1), 60); fx.ring(pos(0), C.phosphor, 3, 0.9); await this.sleep(500); break;
      case 'crateDropped': this.addCrate(ev.node, this.clock); sfx.drop(); await this.sleep(260); break;
      case 'crate': {
        this.stride(i, 1.4);
        this.boxes.get(ev.node)?.o.root.removeFromParent(); this.boxes.delete(ev.node);
        fx.confetti(this.node(ev.node, 0.7), 70); fx.pillar(this.node(ev.node), C.gold, 1, 7);
        say(ev.card ? CARDS[ev.card].name : '+2 energie', C.gold);
        sfx.gift();
        await this.sleep(650);
        break;
      }
      case 'cardBought': case 'cardPlayed': {
        fx.ring(pos(0), C.gold, 2.8, 0.9); fx.swirl(() => pos(0), C.gold, 0.8); fx.burst(pos(0.6), C.gold, 26, 2.4);
        say(CARDS[ev.card].name, C.gold);
        if (ev.e === 'cardPlayed' && ev.target !== undefined && this.drones[ev.target]) {
          const q = this.drones[ev.target];
          fx.bolt(() => pos(1), () => pos(0.8, q), ev.card === 'emp' ? C.azure : C.gold, 0.8); fx.ring(pos(0, q), C.danger, 2.8, 0.8, 0.2); this.kick(0.3);
        }
        sfx.card();
        await this.sleep(600);
        break;
      }
      case 'overclocked': sfx.energy(); say('+1 pole', C.azure); fx.swirl(() => pos(0), C.azure, 0.5); await this.sleep(150); break;
      case 'swapped': case 'returned': {
        const pair = ev.e === 'swapped' ? [ev.player, ev.other] : [ev.player];
        const from = pair.map(k => ({ d: this.drones[k], x: this.drones[k].x, y: this.drones[k].y, h: this.drones[k].h }));
        const home = NODES[MAP.start], to = ev.e === 'swapped' ? [from[1], from[0]] : [{ x: home.x, y: home.y, h: home.h + TOP }];
        sfx.unlock();
        from.forEach(f => { f.d.busy = true; fx.ring(pos(0, f.d), '#ffffff', 2.4, 0.7); });
        await this.tween(800, t => from.forEach((f, k) => {
          const e = ease(t);
          f.d.x = f.x + (to[k].x - f.x) * e; f.d.y = f.y + (to[k].y - f.y) * e; f.d.h = f.h + (to[k].h - f.h) * e; f.d.z = Math.sin(Math.PI * t) * 5;
          fx.burst(pos(0.4, f.d), PLAYER_COLORS[pair[k]], 4, 0.7, { g: 0.2, life: 0.8, size: 0.4 });
        }));
        from.forEach((f, k) => { Object.assign(f.d, { tx: to[k].x, ty: to[k].y, th: to[k].h, z: 0, busy: false }); fx.ring(pos(0, f.d), PLAYER_COLORS[pair[k]], 2.6, 0.7); });
        break;
      }
      case 'duelOffered': sfx.tick(); fx.bolt(() => pos(0.9), () => pos(0.9, this.drones[ev.rival]), C.danger, 0.8); await this.sleep(300); break;
      case 'duelFought': {
        const q = this.drones[ev.rival];
        if (drone && q) this.focusOn(V((drone.x + q.x) / 2, drone.h + 0.8, (drone.y + q.y) / 2), 1.4, 3);
        if (ev.stake) { const st = `v sázce ${ev.stake}`; this.float(pos(2), st, C.gold); }
        await this.suspense(450);
        this.dice.throw(ev.rolls, [col, PLAYER_COLORS[ev.rival]]);
        sfx.dice();
        for (let k = 0; k < 4; k++) { if (q) fx.bolt(() => pos(0.9), () => pos(0.9, q), k % 2 ? col : PLAYER_COLORS[ev.rival], 0.3); await this.sleep(240); }
        await this.sleep(260);
        this.release(); sfx.boom();
        const w = ev.won ? ev.player : ev.rival, l = ev.won ? ev.rival : ev.player, a = this.drones[w], b = this.drones[l];
        if (a) { fx.confetti(pos(1, a), 70); fx.pillar(pos(0, a), PLAYER_COLORS[w], 1.2, 8); }
        if (b) fx.burst(pos(0.6, b), C.danger, 30, 3);
        this.kick(0.6);
        if (ev.stolen && a && b) { say(`ukradeno ${ev.stolen}`, C.gold, a); for (let k = 0; k < ev.stolen; k++) fx.fly(pos(1, b), () => pos(1, a), C.gold, 0.6, k * 0.15); }
        (ev.won ? sfx.contract : sfx.noise)();
        await this.sleep(700);
        break;
      }
      case 'stationEvent': case 'forecast': sfx.terminal(); this.wash = { color: EVENTS[ev.id].color, t: 0 }; this.world?.ripple(0, 0, EVENTS[ev.id].color, 1.4, 11); await this.sleep(700); break;
      case 'shiftEnded': this.shock = 1; if (this.world) { this.world.surge = 1; this.world.ripple(0, 0, C.danger, 1.6, 12); } sfx.alarm(); await this.sleep(700); break;
      case 'shiftStarted':
        this.owners = {}; this.dark.clear(); this.power = this.reduced ? 1 : 0.1; this.intro = this.reduced ? 0 : 1;
        for (const x of MAP.shafts) this.world?.setGate(x.id, null);
        this.world?.ripple(0, 0, C.azure, 1.8, 10);
        await this.sleep(700);
        break;
      case 'uploaded': {
        const orb = V(0, ORB, 0), list = KINDS.flatMap((k, j) => Array.from({ length: ev.cargo[j] }, () => k.color));
        const land = (c: string) => () => { fx.burst(orb, c, 40, 4); fx.ring(V(0, 0.15, 0), c, 5, 1); this.world?.ripple(0, 0, c, 1.1); if (this.world) this.world.surge = Math.min(1.4, this.world.surge + 0.5); };
        if (ev.remote) {
          say(`+${ev.points} nahráno`, C.azure);
          list.forEach((c, j) => fx.fly(pos(1), orb, c, 0.8, j * 0.15, land(c), 4));
          if (drone) ev.cargo.forEach((n, j) => { drone.cargo[j] -= n; });
          sfx.fragment();
          await this.sleep(1000);
          break;
        }
        this.focusOn(V(0, 1.6, 0), 1.45, 2.6);
        await this.suspense(list.length > 2 ? 650 : 300);
        list.forEach((c, j) => fx.fly(pos(1), orb, c, 0.7, j * 0.17, () => { land(c)(); sfx.combo(j + 1); }, 2));
        if (drone) drone.cargo = [0, 0, 0];
        await this.sleep(700 + list.length * 170);
        // Nádech: všechno ztichne a teprve pak Jádro vzplane.
        await this.sleep(list.length > 2 ? 380 : 120);
        this.release(); sfx.boom();
        this.shock = 1; this.kick(0.8);
        if (this.world) { this.world.surge = 1.1; this.world.ripple(0, 0, '#ffffff', 1.1, 16); this.world.ripple(0, 0, col, 1, 11); }
        fx.confetti(orb, 120 + 40 * list.length, 7); fx.pillar(V(0, 0.2, 0), C.azure, 1.8, 18, 1.2);
        fx.ring(V(0, 0.15, 0), C.azure, 14, 1.6); fx.ring(V(0, 0.15, 0), col, 11, 1.6, 0.15);
        this.float(V(0, ORB + 2.4, 0), `+${ev.points}`, C.gold);
        sfx.arrive();
        await this.sleep(700);
        for (let k = 0; k < 3; k++) { fx.burst(orb, k % 2 ? col : C.azure, 16, 1.6, { g: -0.4, life: 1.6, size: 0.3 }); await this.sleep(180); }
        break;
      }
      case 'turnStarted': if (drone) { fx.ring(pos(0), col, 2.4, 0.8); fx.pillar(pos(0), col, 0.9, 6); } await this.sleep(200); break;
      case 'overseerMoved':
        sfx.alarm();
        for (const id of ev.path) {
          const n = NODES[id], f = this.eye ?? { x: n.x, y: n.y, h: n.h };
          await this.tween(380, t => { const e = ease(t); this.eye = { x: f.x + (n.x - f.x) * e, y: f.y + (n.y - f.y) * e, h: f.h + (n.h - f.h) * e }; });
          if (ev.darkened.includes(id)) { this.dark.add(id); this.world?.setPad(id, 'interference'); fx.burst(this.node(id, 0.3), C.danger, 20, 2); fx.bolt(V(n.x, n.h + 2, n.y), this.node(id), C.danger, 0.4); sfx.noise(); }
        }
        await this.sleep(200);
        break;
    }
  }
  /** Napětí před velkou chvílí: světla ztlumí, obraz se stáhne. Přeskočené a omezené animace to vynechají. */
  private async suspense(ms: number) { if (this.reduced || this.skipping) return; this.want = 1; sfx.rise(ms / 1000 / this.speed); await this.sleep(ms); }
  private release() { this.want = 0; }
  /** Vzhled figurek lidí; mění se i během hry. */
  setLook(id: string) {
    if (id === this.look3d) return;
    this.look3d = id;
    if (this.state) this.build(this.state);
  }
  private build(s: GameState) {
    this.robots.forEach(r => r.root.removeFromParent());
    const first = s.players.findIndex(p => p.control === 'human');
    this.robots = s.players.map((_, i) => new Robot(i, i === first ? this.look3d : ''));
    this.robots.forEach(r => this.stage?.scene.add(r.root));
  }
  private warm() {
    if (!this.stage || this.stage.software || this.samples?.frames === 0) return;
    if (!this.samples) {
      const root = new THREE.Group(), robot = new Robot(1), from = MAP.nodes[0];
      robot.set([1, 1, 1], ['shield', 'servo', 'converter', 'grip'], false);
      root.add(robot.root, new Crate(0, 0, 0).root, new Beacon(0, 0, 0, '#ffffff').root, new THREE.Mesh(ribbon([from.id, from.next[0]], 0.3, 0), flow('#ffffff', 1, 1.1)));
      root.position.y = -12;
      root.traverse(o => { o.frustumCulled = false; });
      this.stage.scene.add(root);
      this.fx.warm();
      this.dice.root.visible = true;
      this.samples = { root, frames: 4 };
      return;
    }
    if (--this.samples.frames === 0) { this.samples.root.removeFromParent(); if (!this.state) this.dice.hide(); }
  }
  private kick(n: number) { if (!this.reduced) this.shock = Math.max(this.shock, n); }
  private float(p: THREE.Vector3, text: string, color: string) {
    const row = this.floats.filter(f => f.t < 0.6 && f.p.distanceTo(p) < 2).length;
    this.floats.push({ p, text, color, t: 0, row });
  }

  // ---- smyčka ----
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const real = (now - this.last) / 1000, raw = Math.min(this.stage?.software ? 0.3 : 0.08, real);
    this.last = now;
    const dt = this.paused ? 0 : raw;
    this.clock += dt * this.speed;
    this.amb += this.reduced ? dt * 0.25 : dt;
    if (!this.paused) {
      const due = this.sleeps.filter(s => s.at <= this.clock || this.skipping);
      if (due.length) { this.sleeps = this.sleeps.filter(s => !due.includes(s)); due.forEach(s => s.done()); }
    }
    this.step(dt, dt * this.speed, raw);
    if (this.stage) {
      this.stage.watch(real);
      // Bez grafické karty se 3D kreslí jen občas, aby hra odpovídala svižně: čím déle snímek trvá, tím delší je pauza.
      if (this.stage.software ? now - this.drawn > this.stage.pause : this.stage.ready()) { this.drawn = now; this.stage.render(raw); }
    }
    this.draw(raw);
    this.anchorBoxes = [];
    for (const a of this.anchors) {
      const [sx, y] = this.screen(a.node, 1.5), half = a.el.offsetWidth / 2 + 4;
      const x = Math.min(Math.max(sx, half), this.w - half);
      a.el.style.transform = `translate(${x.toFixed(1)}px, ${(y + (a.dy ?? 0)).toFixed(1)}px) translate(-50%, -100%)`;
      const ah = a.el.offsetHeight;
      this.anchorBoxes.push({ x: Math.round(x - half), y: Math.round(y + (a.dy ?? 0) - ah), w: half * 2, h: ah });
    }
  };
  private step(dt: number, gdt: number, raw: number) {
    const t = this.amb, calm = this.reduced;
    this.power = Math.min(1, this.power + dt / 1.8);
    this.hush += ((this.skipping ? 0 : this.want) - this.hush) * (1 - Math.exp(-raw * 5));
    const worn = this.state && !this.attract && this.state.phase !== 'over' ? (this.state.shift - 1) / 2 : 0;
    this.decay += (worn - this.decay) * (1 - Math.exp(-raw * 1.2));
    // Stará stanice: světla občas klesnou a někde přeskočí jiskra.
    this.dip = Math.max(0, this.dip - dt * 2.4);
    if (!calm && this.decay > 0.2 && (this.spark -= dt * this.decay) < 0) {
      this.spark = 3 + Math.random() * 5;
      const n = MAP.nodes[Math.floor(Math.random() * MAP.nodes.length)], at = this.node(n.id, 0.6);
      at.x += Math.random() - 0.5;
      this.fx.burst(at, '#ffd9a0', 14, 2.6, { g: 5, life: 0.7, size: 0.22 });
      if (this.decay > 0.7) this.fx.bolt(at.clone().add(V(0, 2.2, 0)), at, '#bfe6ff', 0.25);
      this.dip = 0.35 + this.decay * 0.3;
    }
    const lights = this.power * (1 - 0.2 * this.decay - this.dip * 0.35) * (1 - 0.6 * this.hush);
    this.intro = Math.max(0, this.intro - dt / 2);
    this.glitch = Math.max(0, this.glitch - dt);
    this.shock = Math.max(0, this.shock - dt * 1.1);
    this.fx.calm = calm;
    for (const [i, d] of this.drones.entries()) {
      if (!d.busy) { const k = 1 - Math.exp(-dt * 9); d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k; d.h += (d.th - d.h) * k; }
      const r = this.robots[i], p = this.state?.players[i];
      if (!d.busy) r.yaw = 0;
      if (p) r.set(d.cargo, p.modules, p.stalled);
      r.place(d.x, d.h, d.y, d.z);
      r.update(dt, t, calm, this.state?.current === i && this.state.phase !== 'over');
    }
    const turn = this.state && this.state.phase !== 'over' ? this.drones[this.state.current] : undefined;
    this.lamp.intensity = turn ? 0.8 : 0;
    if (turn) { this.lamp.color.set(PLAYER_COLORS[this.state!.current]); this.lamp.position.set(turn.x, turn.h + turn.z + 1.6, turn.y); }
    this.warm();
    for (const b of this.boxes.values()) b.o.update(dt, t, calm, Math.max(0, Math.min(1, (this.clock - b.at) / 0.9)));
    if (this.eye && !this.warden) { this.warden = new Warden(); this.stage?.scene.add(this.warden.root); }
    if (this.warden) { this.warden.root.visible = !!this.eye; if (this.eye) { this.warden.root.position.set(this.eye.x, this.eye.h + TOP, this.eye.y); this.warden.update(dt, t, calm); } }
    if (this.world) this.world.visitors = this.drones.map((d, i) => ({ x: d.x, z: d.y, zone: this.zoneAt(i, d), active: this.state?.current === i }));
    this.marks();
    for (const b of this.beacons) b.update(t, calm);
    if (this.world) this.world.focus = this.targets.length ? new Set(this.targets.map(x => x.node)) : this.preview ? new Set(this.preview.ends) : this.reachable;
    this.dice.update(gdt);
    this.fx.update(gdt);
    if (this.world) { this.world.power = lights; this.world.update(dt, t, calm); if (this.world.changed) { this.world.changed = false; this.stage?.bakeSun(this.world.root); } }
    if (this.stage) {
      const p = 0.25 + 0.75 * lights, siren = this.decay > 0.75 ? (calm ? 0.4 : 0.5 + 0.5 * Math.sin(t * 2.1)) * (this.decay - 0.75) * 4 : 0;
      this.stage.sky.color.set('#8fd0ff').lerp(ALARM, siren * 0.6); this.stage.sky.intensity = (0.9 + siren * 0.35) * (1 - 0.5 * this.hush);
      this.stage.key.intensity = 2.1 * p; this.stage.scene.environmentIntensity = 0.75 * p;
      this.stage.glow = Math.min(1, this.shock * 0.6 + (this.world?.surge ?? 0) * 0.5);
      this.stage.shift = calm ? 0 : this.glitch * 0.5 + this.shock * 0.18; this.stage.tear = calm ? 0 : this.glitch;
    }
    if (this.wash && (this.wash.t += gdt) > 1.6) this.wash = null;
    for (const f of this.floats) f.t += gdt;
    this.floats = this.floats.filter(f => f.t < 1.7);

    const d = this.desired(), e = this.user ? 1 : 1 - Math.exp(-raw * (this.look ? 3.2 : 4.5));
    const goal = this.walkGoal(), was = this.walk;
    this.walk += (goal - this.walk) * (1 - Math.exp(-raw * (goal ? 2.6 : 2.1)));
    if (!goal && this.walk < 0.004) this.walk = 0;
    const me = this.state ? this.drones[this.state.current] : undefined;
    if (me && goal) { this.from.set(me.x, me.h + 0.7, me.y); if (was < 0.02) this.walker.copy(this.from); else this.walker.lerp(this.from, 1 - Math.exp(-raw * 5)); this.walkYaw += (-Math.sin(this.heading) * 0.3 - this.walkYaw) * (1 - Math.exp(-raw * 1.6)); }
    this.moved = this.walk > 0 || was > 0;
    if (this.title && (this.title.t += gdt) > 2.6) this.title = null;
    this.still = !this.moved && Math.abs(d.x - this.cam.x) + Math.abs(d.y - this.cam.y) < 0.4 && Math.abs(d.k - this.cam.k) < 0.001;
    if (this.still) Object.assign(this.cam, d);
    else { this.cam.x += (d.x - this.cam.x) * e; this.cam.y += (d.y - this.cam.y) * e; this.cam.k += (d.k - this.cam.k) * e; }
    const q = calm ? 0 : this.shock * 7, sx = Math.sin(this.amb * 61) * q, sy = Math.cos(this.amb * 53) * q, fly = ease(this.intro);
    const yaw = this.attract ? (calm ? 0 : Math.sin(t * 0.06) * 0.45) : -fly * 0.7;
    const w = this.walk, flat = PITCH - fly * 0.3 - (this.attract ? 0.12 : 0);
    this.aim(yaw + this.walkYaw * w, flat + (0.56 - flat) * w, DIST * (1 - fly * 0.25) * (1 - w) + 27 * w, { x: this.cam.x + sx, y: this.cam.y + sy, k: this.cam.k }, this.spotV.copy(this.walker).multiplyScalar(w * 0.85));
    if (fly > 0) this.still = false;
    if (me && !this.attract) { this.heroV.set(me.x, me.h + me.z + 0.8, me.y).applyMatrix4(this.lens.camera.matrixWorldInverse); shared.uHero.value.set(this.heroV.x, this.heroV.y, this.heroV.z, 1); } else shared.uHero.value.w = 0;
  }
  private spotV = V(0, 0, 0);
  private heroV = V(0, 0, 0);
  /** Ve kterém sálu figurka právě je (počítá se z místa, ne z pole, aby sál zhasl až po odchodu). */
  private zoneAt(i: number, d: Drone): number {
    const n = this.state && NODES[this.state.players[i]?.node];
    if (n && Math.hypot(n.x - d.x, n.y - d.y) < 1) return n.zone;
    let best = 99, zone = 0;
    for (const m of MAP.nodes) { const l = Math.hypot(m.x - d.x, m.y - d.y); if (l < best) { best = l; zone = m.zone; } }
    return zone;
  }
  /** Název sálu přes obrazovku, když do něj hráč vejde. */
  private heralds(c: CanvasRenderingContext2D) {
    const q = this.title;
    if (!q) return;
    const k = q.zone <= 3 ? KINDS[q.zone - 1] : null, color = k?.color ?? C.azure, a = Math.min(1, q.t / 0.3, (2.6 - q.t) / 0.5), { l, r, t } = this.insets, x = l + (this.w - l - r) / 2, y = t + 74, px = 56, grow = 1 - (1 - Math.min(1, q.t / 0.6)) ** 3;
    c.save(); c.globalAlpha = Math.max(0, a); c.textAlign = 'center'; c.textBaseline = 'middle';
    const g = c.createLinearGradient(x - 420, 0, x + 420, 0); g.addColorStop(0, 'rgba(2,10,16,0)'); g.addColorStop(0.3, 'rgba(2,10,16,.82)'); g.addColorStop(0.7, 'rgba(2,10,16,.82)'); g.addColorStop(1, 'rgba(2,10,16,0)');
    c.fillStyle = g; c.fillRect(x - 420, y - px * 0.8, 840, px * 2.1);
    c.fillStyle = color; c.fillRect(x - 210 * grow, y - px * 0.8, 420 * grow, 3); c.fillRect(x - 210 * grow, y + px * 1.3 - 3, 420 * grow, 3);
    c.font = `800 ${px}px "Big Shoulders Stencil Display", sans-serif`; c.fillStyle = '#fff'; c.fillText(k ? `${q.zone}  ${k.zone.toUpperCase()}` : 'PŘEDSÍŇ JÁDRA', x, y);
    c.font = `600 16px "IBM Plex Mono", monospace`; c.fillStyle = color; c.fillText(k ? `v archivu leží ${k.plural}` : 'ještě kousek a data jsou v bezpečí', x, y + px * 0.9);
    c.restore();
  }
  /** Značky na plánu: kam se dá dojít, kudy povede cesta a pole pod myší. Přestaví se jen při změně. */
  private marks() {
    const p = this.preview, s = this.state, scene = this.stage?.scene, key = JSON.stringify([this.targets, p, s?.players[s.current]?.node, this.hover]);
    if (key === this.marked || !scene) return;
    this.marked = key;
    for (const b of this.beacons) { b.root.removeFromParent(); b.dispose(); }
    for (const m of this.path) { m.removeFromParent(); m.geometry.dispose(); retire(m.material as THREE.Material); }
    this.beacons = []; this.path = [];
    const add = (id: string, color: string) => { const n = NODES[id], b = new Beacon(n.x, n.type === 'core' ? 0.1 : n.h + TOP, n.y, color); if (n.type === 'core') b.root.scale.set(3, 1, 3); this.beacons.push(b); scene.add(b.root); };
    if (p && s) {
      const from = s.players[s.current].node, all = new Set([from, ...p.nodes, ...p.ends]);
      for (const a of new Set([from, ...p.nodes])) for (const b of NODES[a].next) if (all.has(b)) { const m = new THREE.Mesh(ribbon([a, b], 0.3, TOP + 0.08), flow(p.color, 1, 1.1)); m.renderOrder = 2; this.path.push(m); scene.add(m); }
      for (const id of p.ends) add(id, p.color);
    }
    for (const g of this.targets) add(g.node, g.color);
    this.hoverRing?.root.removeFromParent(); this.hoverRing = null;
    if (this.hover && !this.targets.some(g => g.node === this.hover)) { const n = NODES[this.hover], b = new Beacon(n.x, n.h + TOP, n.y, '#ffffff'); b.root.children[1].visible = false; if (n.type === 'core') b.root.scale.setScalar(2.6); this.hoverRing = b; scene.add(b.root); }
  }

  private draw(raw: number) {
    const c = this.ctx, s = this.state;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.w, this.h);
    if (!this.stage) this.flat(c);
    const edge = Math.max(this.hush * 0.8, this.decay * 0.35);
    if (s && edge > 0.02) {
      const g = c.createRadialGradient(this.w / 2, this.h * 0.45, this.h * 0.25, this.w / 2, this.h * 0.45, Math.max(this.w, this.h) * 0.68);
      g.addColorStop(0, 'rgba(0,3,6,0)'); g.addColorStop(1, `rgba(0,3,6,${edge.toFixed(3)})`);
      c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
    }
    if (s && !this.attract && this.intro < 0.35) { this.arrange(s); this.labels.draw(c, this.reduced ? 1 : raw); this.names(c, s); }
    this.floating(c);
    if (s && !this.attract && !this.small) this.heralds(c);
    if (this.wash) { c.globalCompositeOperation = 'lighter'; c.fillStyle = rgba(this.wash.color, 0.1 * Math.sin((Math.PI * this.wash.t) / 1.6)); c.fillRect(0, 0, this.w, this.h); c.globalCompositeOperation = 'source-over'; }
  }
  /** Náhradní plochý plán pro počítače bez 3D. */
  private flat(c: CanvasRenderingContext2D) {
    const u = this.cam.k * this.unit0;
    c.lineCap = 'round';
    for (const n of MAP.nodes) for (const id of n.next) {
      const m = NODES[id], a = this.screen(n.id), b = this.screen(id);
      c.strokeStyle = m.route === 'archive' ? rgba(KINDS[kindOfZone(m.zone)].color, 0.5) : m.route === 'shaft' ? rgba(C.gold, 0.5) : rgba(C.phosphor, 0.35);
      c.lineWidth = u * 0.35; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke();
    }
    const sign = { power: 'bolt', fragment: 'photo', interference: 'warn', terminal: 'screen', dock: 'gear', start: 'home', vault: 'lock', tube: 'drop' } as const;
    for (const n of MAP.nodes) {
      const type = this.typeOf(n.id), col = colorOf(n, type), [x, y] = this.screen(n.id), r = u * (type === 'core' ? 2.2 : type === 'corridor' ? 0.3 : 0.7), g = type === 'fragment' ? KIND_SIGN[kindOfZone(n.zone)] : sign[type as keyof typeof sign];
      c.fillStyle = mix('#07161f', col, 0.2); c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, 7); c.fill(); c.stroke();
      if (g) icon(c, g, x, y, r * 0.55, col);
    }
    for (const id of this.boxes.keys()) { const [x, y] = this.screen(id, 0.8); icon(c, 'gem', x, y, u * 0.35, C.gold); }
    for (const g of [...this.targets, ...(this.preview?.ends ?? []).map(node => ({ node, color: this.preview!.color }))]) { const [x, y] = this.screen(g.node); c.strokeStyle = g.color; c.lineWidth = 4; c.beginPath(); c.ellipse(x, y, u, u * 0.8, 0, 0, 7); c.stroke(); }
    this.drones.forEach((d, i) => { const [x, y] = this.at(d.x, d.y, d.h + d.z + 0.6); c.fillStyle = PLAYER_COLORS[i]; c.strokeStyle = '#04090c'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, u * 0.5, 0, 7); c.fill(); c.stroke(); });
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
  /** Rozmístí popisky. Počítá se jen tehdy, když se něco změnilo; za jízdy kamery jen občas. */
  private arrange(s: GameState) {
    const now = performance.now();
    this.measure(now);
    const k = this.k, me = s.players[s.current].node, { x: cx, y: cy } = this.cam;
    const sign = JSON.stringify([this.still && [cx.toFixed(0), cy.toFixed(0), k.toFixed(3)], this.w, this.h, s.current, s.players.map(p => p.node), Object.keys(this.owners), [...this.dark], [...this.boxes.keys()], this.preview?.ends, this.ui, this.still && this.anchorBoxes]);
    if (sign === this.laid && (this.still || now - this.laidAt < 500)) return;
    this.laid = sign; this.laidAt = now;
    const size = Math.round(Math.max(11, Math.min(14, 11.5 * k)) * 2) / 2;

    // Figurky a pole: figurky se zakrýt nesmí, pole jen v nouzi.
    const here = new Set(s.players.map(p => p.node)), blocks: Box[] = [...this.ui, ...this.anchorBoxes];
    for (const id of here) {
      const [x, y] = this.screen(id), g = k * (id === me ? 1.2 : 1), wide = id === MAP.start ? 1.7 : 1;
      blocks.push({ x: x - 26 * g * wide, y: y - 52 * g, w: 52 * g * wide, h: 64 * g });
    }
    { // jmenovka hráče na tahu
      const [x, y] = this.at(...this.tip(s.current)), w = this.labels.name(s.players[s.current].name, PLAYER_COLORS[s.current], true).w;
      blocks.push({ x: x - w / 2, y: y - 32, w, h: 32 });
    }
    const soft = MAP.nodes.filter(n => n.type !== 'corridor').flatMap(n => { const [x, y] = this.screen(n.id); const b = { x: x - 17 * k, y: y - 36 * k, w: 34 * k, h: 50 * k }; return n.type === 'fragment' ? [b, b, b] : [b]; });

    const wants: Want[] = [];
    if (this.small) wants.push(this.wantZone(NODES[me].zone));
    if (k >= 0.35) {
      const sprite = this.labels.core(Math.max(0.8, Math.min(1.5, Math.round(k * 10) / 10))), at = () => this.at(0, 0, ORB + 1.5), [x, y] = at();
      wants.push({ key: 'core', sprite, x, y, at, spots: [[0, -sprite.h / 2]] });
    }
    for (const id of this.preview?.ends ?? []) wants.push(this.wantEnd(id, size + 1));
    if (k >= 0.5 && this.walk < 0.3 && !this.anchors.length && !this.preview && s.players[s.current].control === 'human') wants.push(...this.wantRoutes(me, size));
    if (k >= 0.55) wants.push(...this.wantCaptions(me, here, size));
    this.labels.layout(wants, blocks, soft, { x: 4, y: 4, w: this.w - 8, h: this.h - 8 });
  }
  /** Místo nad hlavou figurky. */
  private tip(i: number): [number, number, number] { const d = this.drones[i]; return [d.x, d.y, d.h + d.z + (this.state?.current === i ? 2.35 : 1.85)]; }
  /** Na malé obrazovce není vidět celá stanice, proto se napíše, kde hráč právě je. */
  private wantZone(z: number): Want {
    const q = z >= 1 && z <= 3 ? KINDS[z - 1] : null;
    const sprite = q ? this.labels.pill(`${z} ${q.zone}: ${q.plural}`, q.color, 12.5, KIND_SIGN[z - 1]) : this.labels.pill(z === 0 ? 'Start' : 'Předsíň Jádra', C.azure, 12.5);
    return { key: `zone${z}`, sprite, x: this.insets.l + 8, y: this.insets.t + 6, spots: [[sprite.w / 2, sprite.h / 2]] };
  }
  /** Na jakém poli hráč skončí s vybranou kostkou. */
  private wantEnd(id: string, size: number): Want {
    const type = this.typeOf(id), k = this.k, at = () => this.screen(id), [x, y] = at();
    const sprite = this.labels.pill(captionOf(NODES[id], type) ?? (type === 'core' ? 'Jádro' : type === 'junction' ? 'Rozcestí' : 'Chodba'), colorOf(NODES[id], type), size);
    return { key: `end${id}`, sprite, x, y, at, spots: [[0, 26 * k + sprite.h / 2], [sprite.w / 2 + 42 * k, 0], [-sprite.w / 2 - 42 * k, 0], [0, -56 * k - sprite.h / 2]] };
  }
  /** Názvy tras u rozcestí, ke kterému hráč na tahu přijde; při rozhodování je nahradí tlačítka. */
  private wantRoutes(me: string, size: number): Want[] {
    let at = me;
    if (NODES[me].route) return [];
    for (let i = 0; i < 12 && NODES[at].type !== 'junction' && NODES[at].next.length; i++) at = NODES[at].next[0];
    const j = NODES[at], k = this.k;
    if (j.type !== 'junction') return [];
    return [...j.next].sort((a, b) => +!!NODES[b].shaft - +!!NODES[a].shaft).map(id => {
      const n = NODES[id], shaft = n.route === 'shaft', archive = n.route === 'archive', l = Math.hypot(n.x - j.x, n.y - j.y);
      const leader = shaft ? C.gold : archive ? KINDS[kindOfZone(n.zone)].color : C.phosphor;
      const sprite = this.labels.pill(shaft ? 'Šachta: zkratka' : archive ? `Archiv: ${KINDS[kindOfZone(n.zone)].plural}` : 'Chodba: energie', leader, size, shaft ? (this.owners[SHAFT_AT[at].id] ? 'open' : 'lock') : archive ? KIND_SIGN[kindOfZone(n.zone)] : 'bolt');
      const f = shaft ? Math.min(0.75, 2.6 / l) : 0.72, here = () => this.at(j.x + (n.x - j.x) * f, j.y + (n.y - j.y) * f, j.h + (n.h - j.h) * f + TOP), [x, y] = here(), w = sprite.w / 2, h = sprite.h / 2;
      const spots: Pt[] = [];
      for (const q of [18, 40, 70, 100]) spots.push([0, -h - q * k], [0, h + q * k], [w + q * k, 0], [-w - q * k, 0], [w + q * k, -h - 12 * k], [-w - q * k, -h - 12 * k], [w + q * k, h + 16 * k], [-w - q * k, h + 16 * k], [w, -h - q * k], [-w, -h - q * k], [w, h + q * k], [-w, h + q * k]);
      return { key: `way${id}`, sprite, x, y, at: here, leader, spots };
    });
  }
  /** Popisky polí: data a doky vždy, ostatní jen kousek před figurkou nebo při velkém přiblížení. */
  private wantCaptions(me: string, here: Set<string>, size: number): Want[] {
    const k = this.k, near = new Set<string>();
    let edge = [me];
    for (let i = 0; i < 5; i++) {
      edge = edge.flatMap(id => NODES[id].next.filter(t => NODES[id].shaft || !NODES[t].shaft || this.owners[NODES[t].shaft!]));
      edge.forEach(id => near.add(id));
    }
    const rank = (id: string) => { const type = this.typeOf(id); return near.has(id) ? (type === 'fragment' || type === 'vault' ? 0 : 1) : type === 'vault' ? 2 : type === 'fragment' ? 3 : type === 'dock' || type === 'tube' ? 4 : k >= 1.5 && this.walk === 0 ? 5 : 9; };
    const want = (key: string, id: string, text: string, col: string, px: number): Want => {
      const sprite = this.labels.caption(text, col, px), at = () => this.screen(id), [x, y] = at();
      return { key, sprite, x, y, at, spots: [[0, 22 * k + sprite.h / 2], [sprite.w / 2 + 30 * k, 6 * k], [-sprite.w / 2 - 30 * k, 6 * k]] };
    };
    const free = (id: string) => !here.has(id) && !this.preview?.ends.includes(id);
    return [
      ...MAP.nodes.map(n => n.id).filter(id => CAPTION[this.typeOf(id)] && free(id) && rank(id) < 9 && !this.boxes.has(id)).sort((a, b) => rank(a) - rank(b)).map(id => {
        const type = this.typeOf(id);
        return want(`cap${id}`, id, captionOf(NODES[id], type)!, mix(colorOf(NODES[id], type), '#ffffff', type === 'interference' ? 0.35 : 0.2), type === 'fragment' || type === 'vault' ? size + 0.5 : size - 0.5);
      }),
      ...[...this.boxes.keys()].filter(free).map(id => want(`box${id}`, id, 'Zásilka', C.gold, size - 0.5)),
    ];
  }
  /** Jmenovky jedou s figurkami: hráč na tahu vždy, ostatní jen když je kam. */
  private names(c: CanvasRenderingContext2D, s: GameState) {
    const k = this.k;
    if (s.phase === 'over' || k < 0.35) return;
    const taken: Box[] = [...this.anchorBoxes], order = s.players.map(p => p.id).sort((a, b) => +(b === s.current) - +(a === s.current));
    const at = (i: number, z: number): Pt => { const d = this.drones[i]; return this.at(d.x, d.y, d.h + d.z + z); };
    const clash = (b: Box) => taken.some(t => b.x < t.x + t.w && t.x < b.x + b.w && b.y < t.y + t.h && t.y < b.y + b.h);
    for (const i of order) { const [x, y] = at(i, 0.8), r = (i === s.current ? 26 : 20) * k; taken.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 }); }
    for (const i of order) {
      const on = i === s.current, sp = this.labels.name(s.players[i].name, PLAYER_COLORS[i], on), [tx, ty] = this.at(...this.tip(i)), [bx, by] = at(i, 0);
      const spots: Pt[] = on ? [[tx, ty - sp.h / 2]] : [[tx, ty - sp.h / 2], [bx, by + 18 * k + sp.h / 2], [bx + 28 * k + sp.w / 2, by - 10 * k], [bx - 28 * k - sp.w / 2, by - 10 * k], [tx, ty - sp.h * 1.8]];
      for (const [x, y] of spots) {
        const b = { x: Math.round(x - sp.w / 2), y: Math.round(y - sp.h / 2), w: sp.w, h: sp.h };
        if (on ? this.anchorBoxes.some(t => b.x < t.x + t.w && t.x < b.x + b.w && b.y < t.y + t.h && t.y < b.y + b.h) : clash(b)) continue;
        taken.push(b); c.drawImage(sp.cv, b.x, b.y, sp.w, sp.h);
        break;
      }
    }
  }
  /** Plovoucí hlášky nad místem děje. */
  private floating(c: CanvasRenderingContext2D) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const f of this.floats) {
      const [x, y0] = this.at(f.p.x, f.p.z, f.p.y), big = /^\+\d{3,}$/.test(f.text), pop = f.t < 0.18 ? 0.5 + (f.t / 0.18) * 0.65 : f.t < 0.3 ? 1.15 - ((f.t - 0.18) / 0.12) * 0.15 : 1;
      c.globalAlpha = Math.max(0, Math.min(1, f.t < 0.1 ? f.t / 0.1 : 1 - (f.t - 1.1) / 0.6));
      c.save();
      c.translate(x, y0 - 14 - f.t * 26 - f.row * 24); c.scale(pop, pop);
      c.font = big ? '800 64px "Big Shoulders Stencil Display", sans-serif' : '600 16px "IBM Plex Mono", monospace';
      c.strokeStyle = 'rgba(2,8,12,.92)'; c.lineWidth = big ? 10 : 6; c.strokeText(f.text, 0, 0);
      c.fillStyle = f.color; c.fillText(f.text, 0, 0);
      c.restore();
    }
    c.globalAlpha = 1;
  }
}
