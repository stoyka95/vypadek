import * as THREE from 'three';
import { KINDS, kindOfZone } from '../engine/content';
import { MAP, NODES } from '../engine/map';
import type { FieldType, MapNode } from '../engine/types';
import { bake, Crowd, motion } from './bake';
import { decorate, drawSigns, type Moving } from './decor';
import { abyss, floorMaterial, flow, ribbon, seeThrough, shared, WAVES, type Wave } from './ground';
import { at, HALLS, LANDINGS, RAMPS, TRAY_AT, TURN, type Slab } from './plan';
import { arrowShape, beam, blob, boltShape, canvasTexture, cut, dataItem, dark, gearShape, ghost, halo, keep, lit, mesh, metal, neon, pale, V } from './kit';
import { C, colorOf, seeded } from './theme';

/** Horní hrana pole nad podlahou. */
export const TOP = 0.26;
export const ORB = 3.1;
/** Podnos, na který padají kostky. */
export const TRAY = V(TRAY_AT[0], 0.7, TRAY_AT[1]);
/** Jak svítí sál, když v něm nikdo není. */
const DIM = 0.42;
const routeColor = (n: MapNode) => (n.route === 'archive' ? KINDS[kindOfZone(n.zone)].color : n.route === 'shaft' ? C.gold : C.phosphor);

type Motion = 'sway' | 'swing' | 'still';
interface Pad { type: FieldType; look: string; flash: number; glow: number }
/** Vzor pole: jednou postavený tvar, který se pak kreslí na všech polích toho druhu. */
interface Model { crowd: Crowd; kind: Motion; y: number; tilt: number; scale: number }
/** Klidový jas polí. Nejvíc svítí to, kvůli čemu se hraje: data, trezory a Jádro. */
const GLOW: Record<FieldType, number> = { fragment: 1.12, vault: 1.12, core: 1, start: 0.8, junction: 0.8, dock: 0.7, tube: 0.72, terminal: 0.7, power: 0.62, interference: 0.66, corridor: 0.6 };
/** Poloměr, počet stran a natočení desky: každý druh pole má jiný tvar. */
const SIZE: Record<FieldType, [number, number, number]> = {
  corridor: [0.36, 24, 0], power: [0.66, 32, 0], terminal: [0.78, 4, Math.PI / 4], fragment: [0.86, 4, 0], interference: [0.72, 6, 0], dock: [0.76, 6, 0], vault: [0.82, 8, Math.PI / 8],
  tube: [0.64, 32, 0], junction: [0.98, 8, Math.PI / 8], start: [1.75, 40, 0], core: [2.3, 48, 0],
};

const BASE = new THREE.Matrix4(), ICON = new THREE.Matrix4(), SPOT = new THREE.Object3D();
let shadeWall: THREE.MeshBasicMaterial | null = null;
/** Stín u paty zdi: od zdi do sálu mizí. */
const corner = () => (shadeWall ??= Object.assign(new THREE.MeshBasicMaterial({
  color: '#000000', transparent: true, opacity: 0.8, depthWrite: false,
  map: canvasTexture(4, 64, c => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 4, 64); }),
}), { userData: { key: 'corner' } }));

/** Celá nehybná stanice a její klidový pohyb. */
export class World {
  readonly root = new THREE.Group();
  readonly coreLight = new THREE.PointLight(C.azure, 55, 22, 1.8);
  power = 1;
  surge = 0;
  private waves: Wave[] = [];
  private pads = new Map<string, Pad>();
  private models = new Map<string, Model>();
  private stale = true;
  /** Některé pole vypadá jinak, předem spočítaný stín je třeba obnovit. */
  changed = true;
  /** Pole, mezi kterými hráč právě vybírá; ostatní ztlumí. */
  focus: Set<string> | null = null;
  private signs = new THREE.Group();
  private gates = new Map<string, { bars: THREE.Group; road: THREE.ShaderMaterial; lock: THREE.Object3D }>();
  private orb!: THREE.ShaderMaterial;
  private column!: THREE.Mesh;
  private rings: THREE.Object3D[] = [];
  private surging: THREE.ShaderMaterial[];
  private moving: Moving;
  private hall = new THREE.Group();
  /** Úsporné světlo: místo tří svítí jedno a přechází do sálu, kde se hraje. */
  private roomLight = new THREE.PointLight('#ffffff', 0, 15, 1.6);
  private lit = 0;
  thrifty(on: boolean) { this.roomLight.visible = on; for (const m of this.rooms) m.light.visible = !on; }
  private rooms: { lamp: { value: number }; light: THREE.PointLight; glow: THREE.MeshBasicMaterial[]; base: THREE.Color[]; on: number }[] = [];
  private doors: { x: number; z: number; leaves: THREE.Object3D[]; open: number }[] = [];
  /** Kde stojí figurky: rozsvěcejí sály a otevírají dveře. */
  visitors: { x: number; z: number; zone: number; active: boolean }[] = [];

  constructor() {
    const r = seeded(21);
    this.surging = abyss(this.root, r);
    this.hall.rotation.y = -TURN;
    this.root.add(this.hall);
    this.deck(); this.core(); this.roads();
    this.moving = decorate(this.hall, r);
    for (const n of MAP.nodes) if (n.type === 'tube') this.glass(n, colorOf(n, n.type));
    for (const x of this.moving.spin) bake(x.o);
    for (const x of this.rings) bake(x);
    for (const d of this.doors) d.leaves.forEach(l => bake(l));
    bake(this.root, [...this.rings, ...this.doors.flatMap(d => d.leaves), ...this.moving.spin.map(x => x.o), ...this.moving.bob.map(x => x.o), ...[...this.gates.values()].flatMap(g => [g.bars, g.lock])]);
    for (const g of this.gates.values()) { bake(g.bars); bake(g.lock); }
    for (const n of MAP.nodes) this.setPad(n.id, n.type);
    this.root.add(this.signs);
    this.letters();
  }
  letters() { this.signs.rotation.y = -TURN; drawSigns(this.signs); }

  private deck() {
    const put = (...x: THREE.Object3D[]) => this.hall.add(...x);
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const live = <T extends THREE.Material>(m: T): T => { m.userData.live = true; return m; };
    /** Deska s obrubou nahoře a tryskami vespod. */
    const floor = (s: Slab, col: string, base: string, thick: number, lamp?: { value: number }, look = 0): THREE.MeshBasicMaterial => {
      const w = s.u1 - s.u0, d = s.v1 - s.v0, x = (s.u0 + s.u1) / 2, z = (s.v0 + s.v1) / 2, edge = lamp ? live(neon(col, 1.2)) : neon(col, 1.2), under = neon(col, 0.4);
      put(mesh(box(w, thick, d), floorMaterial(col, base, lamp, look), x, s.h - thick / 2, z));
      for (const q of [-1, 1]) {
        put(mesh(box(w + 0.1, 0.09, 0.09), edge, x, s.h + 0.02, z + (q * d) / 2, false), mesh(box(0.09, 0.09, d + 0.1), edge, x + (q * w) / 2, s.h + 0.02, z, false));
        put(mesh(box(w, 0.05, 0.05), under, x, s.h - thick, z + (q * d) / 2, false), mesh(box(0.05, 0.05, d), under, x + (q * w) / 2, s.h - thick, z, false));
        for (const p of [-1, 1]) { const cone = beam(col, 0.8, 0.1, 3.4, 0.22); cone.rotation.x = Math.PI; cone.position.set(x + q * (w / 2 - 0.8), s.h - thick, z + p * (d / 2 - 0.8)); put(cone); }
      }
      return edge;
    };
    const road = floorMaterial('#63d2ff', '#122836');
    for (const s of LANDINGS) floor(s, '#63d2ff', '#122836', 0.35);
    for (const { a, b } of RAMPS) {
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), o = mesh(box(1.9, 0.22, len + 0.12), road), m = new THREE.Group();
      m.add(o); for (const q of [-1, 1]) m.add(mesh(box(0.06, 0.1, len), neon('#63d2ff', 0.9), q * 0.95, 0.12, 0, false));
      m.position.set((a[0] + b[0]) / 2, (a[2] + b[2]) / 2 - 0.12, (a[1] + b[1]) / 2);
      m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(dx, dz); m.rotation.x = Math.atan2(a[2] - b[2], len);
      put(m);
    }
    HALLS.forEach((s, i) => {
      const col = KINDS[i].color, lamp = { value: DIM }, deep = new THREE.Color('#0a151d').lerp(new THREE.Color(col), 0.1);
      const edge = floor(s, col, `#${deep.getHexString()}`, 0.6, lamp, i + 1), glow = [edge], soft = seeThrough(live(neon(col, 1.1))), warm = seeThrough(live(neon(i === 0 ? '#ffd9a0' : col, 1))), post = seeThrough(metal.clone());
      glow.push(soft, warm);
      // Barevné pruhy pod cestami: chodba, šachta, archiv.
      const strip = (side: number, color: string, opacity: number, width: number) => {
        const [x0, z0] = s.p(-0.02, side), [x1, z1] = s.p(1.02, side), o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ghost(color, opacity));
        o.scale.set(s.along === 'u' ? Math.abs(x1 - x0) + 1.2 : width, 1, s.along === 'u' ? width : Math.abs(z1 - z0) + 1.2);
        o.position.set((x0 + x1) / 2, s.h + 0.015, (z0 + z1) / 2); put(o);
      };
      strip(1, C.phosphor, 0.1, 1.7); strip(-1, col, 0.16, 1.7); strip(0, C.gold, 0.07, 1.1);
      // Zadní stěny: nižší panely se sloupy, okny a světelnou lištou. Přední strany zůstávají otevřené, aby bylo vidět dovnitř.
      const wall = seeThrough(lit('#142430', 0, { roughness: 0.4, metalness: 0.65 })), tall = 1.35;
      const side = (axis: 'u' | 'v', from: number, to: number) => {
        const len = to - from, mid = (from + to) / 2, g = new THREE.Group();
        g.add(mesh(box(len, tall, 0.18), wall, 0, tall / 2, 0), mesh(box(len, 0.08, 0.24), soft, 0, tall + 0.04, 0, false), mesh(box(len, 0.05, 0.22), soft, 0, 0.1, 0, false));
        { const o = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.5).rotateX(-Math.PI / 2), corner()); o.position.set(0, 0.02, 0.8); o.renderOrder = -0.5; g.add(o); }
        const n = Math.max(1, Math.round(len / 1.5));
        for (let k = 0; k <= n; k++) g.add(mesh(box(0.2, tall + 0.2, 0.34), post, -len / 2 + (len * k) / n, (tall + 0.2) / 2, 0));
        for (let k = 0; k < n; k++) { const c = -len / 2 + (len * (k + 0.5)) / n; g.add(mesh(box((len / n) * 0.56, 0.34, 0.2), k % 3 === 1 ? post : warm, c, 0.82, 0.01, false), mesh(box((len / n) * 0.56, 0.05, 0.21), soft, c, 0.42, 0.01, false)); }
        if (axis === 'u') { g.position.set(s.u0, s.h, mid); g.rotation.y = Math.PI / 2; } else g.position.set(mid, s.h, s.v0);
        put(g);
      };
      const gap = 1.15, split = (axis: 'u' | 'v', from: number, to: number, hole: number | null) => { if (hole === null) side(axis, from, to); else { side(axis, from, hole - gap); side(axis, hole + gap, to); } };
      const on = (axis: 'u' | 'v') => { const q = s.doors.find(([u, v]) => (axis === 'u' ? Math.abs(u - s.u0) : Math.abs(v - s.v0)) < 0.1); return q ? (axis === 'u' ? q[1] : q[0]) : null; };
      split('u', s.v0, s.v1, on('u')); split('v', s.u0, s.u1, on('v'));
      // Vchod a východ: oblouk s posuvnými dveřmi
      for (const [u, v] of s.doors) {
        const g = new THREE.Group(), leaves: THREE.Object3D[] = [];
        for (const q of [-1, 1]) {
          g.add(mesh(box(0.3, 1.45, 0.42), post, q * 1.05, 0.72, 0), mesh(box(0.08, 1.3, 0.46), soft, q * 0.9, 0.7, 0, false));
          const leaf = new THREE.Group(); leaf.add(mesh(box(0.85, 1.2, 0.08), ghost(col, 0.22), q * 0.43, 0.62, 0, false), mesh(box(0.05, 1.2, 0.1), soft, q * 0.03, 0.62, 0, false));
          leaf.position.x = 0; leaves.push(leaf); g.add(leaf);
        }
        g.add(mesh(box(2.5, 0.24, 0.46), post, 0, 1.5, 0), mesh(box(1.7, 0.09, 0.5), soft, 0, 1.5, 0, false));
        g.position.set(u, s.h, v); if (s.along === 'u') g.rotation.y = Math.PI / 2;
        put(g);
        const [x, z] = at(u, v);
        this.doors.push({ x, z, leaves, open: 0 });
      }
      const light = new THREE.PointLight(col, 0, 15, 1.6);
      light.position.set((s.u0 + s.u1) / 2, s.h + 3.6, (s.v0 + s.v1) / 2);
      put(light);
      this.rooms.push({ lamp, light, glow, base: glow.map(m => m.color.clone()), on: 0 });
    });
    // Startovní plošina a podnos na kostky
    const s = NODES[MAP.start], add = (...x: THREE.Object3D[]) => this.root.add(...x);
    add(mesh(new THREE.CylinderGeometry(2.3, 1.9, 0.5, 8), floorMaterial('#63d2ff', '#122836'), s.x, s.h - 0.27, s.y), mesh(new THREE.TorusGeometry(2.28, 0.05, 6, 8).rotateX(Math.PI / 2), neon('#bfefff', 1), s.x, s.h, s.y, false));
    add(mesh(new THREE.CylinderGeometry(2.1, 1.7, 0.35, 6), floorMaterial(C.gold, '#1b2a33'), TRAY.x, TRAY.y - 0.18, TRAY.z), mesh(new THREE.TorusGeometry(2.08, 0.045, 6, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6), neon(C.gold, 0.8), TRAY.x, TRAY.y, TRAY.z, false));
    const jet = beam(C.gold, 1, 0.2, 3, 0.16); jet.rotation.x = Math.PI; jet.position.set(TRAY.x, TRAY.y - 0.4, TRAY.z);
    add(jet);
  }

  private core() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(4.3, 3.4, 0.7, 12), floorMaterial(C.azure, '#0f2b3b'), 0, -0.36, 0));
    g.add(mesh(new THREE.TorusGeometry(4.28, 0.07, 8, 12).rotateX(Math.PI / 2), neon(C.azure, 1.5), 0, 0, 0, false));
    g.add(mesh(new THREE.CylinderGeometry(3.1, 3.3, 0.12, 48), lit('#12303f', 0, { roughness: 0.2, metalness: 0.7 }), 0, 0.04, 0));
    for (const r of [2.7, 3.0]) g.add(mesh(new THREE.TorusGeometry(r, 0.025, 6, 72).rotateX(Math.PI / 2), neon(C.azure, 1.1), 0, 0.11, 0, false));
    for (let i = 0; i < 6; i++) { // ramena reaktoru
      const arm = new THREE.Group();
      arm.add(mesh(new THREE.BoxGeometry(0.34, 1.5, 0.5), metal, 3.6, 0.7, 0), mesh(new THREE.BoxGeometry(1.0, 0.28, 0.36), metal, 3.25, 1.5, 0), mesh(new THREE.BoxGeometry(0.12, 1.1, 0.54), neon(C.azure, 1.5), 3.6, 0.75, 0, false));
      arm.rotation.y = (i / 6) * Math.PI * 2;
      g.add(arm);
    }
    this.orb = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uSurge: { value: 0 } },
      vertexShader: 'varying vec3 n,w,o; void main(){ o=position; n=normalize(mat3(modelMatrix)*normal); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `uniform float uTime,uSurge; varying vec3 n,w,o;
        float f(vec3 p){ return sin(p.x*3.1+uTime*1.1)+sin(p.y*3.7-uTime*.9)+sin(p.z*3.3+uTime*.7); }
        void main(){ vec3 v=normalize(cameraPosition-w); float fr=pow(clamp(1.-dot(v,normalize(n)),0.,1.),2.2);
          float q=f(o*1.5+vec3(f(o*2.))*.5), veins=pow(abs(sin(q*1.6))+1e-4,9.);
          vec3 c=mix(vec3(.05,.36,.62),vec3(.5,1.,1.),veins)*(.85+uSurge)+vec3(.35,.85,1.)*fr*1.9+vec3(1.)*uSurge*.5; gl_FragColor=vec4(c,1.); }`,
    });
    this.surging.push(this.orb);
    g.add(mesh(new THREE.IcosahedronGeometry(1.05, 6), this.orb, 0, ORB, 0, false));
    [1.55, 1.95, 2.35].forEach((r, i) => {
      const ring = new THREE.Group();
      ring.add(mesh(new THREE.TorusGeometry(r, 0.055, 8, 80), lit('#cfeeff', 0, { metalness: 0.9, roughness: 0.2 })));
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; ring.add(mesh(new THREE.SphereGeometry(0.13, 12, 10), neon(KINDS[k].color, 1.9), Math.cos(a) * r, Math.sin(a) * r, 0, false)); }
      ring.position.y = ORB; ring.rotation.set(0.5 + i * 0.9, i * 0.8, 0);
      g.add(ring); this.rings.push(ring);
    });
    this.column = beam(C.azure, 0.8, 1.9, 20, 0.3); this.column.position.y = 0.1;
    const down = beam(C.azure, 3.2, 1.1, 9, 0.4); down.rotation.x = Math.PI; down.position.y = -0.6;
    const h = halo(C.azure, 9, 0.28); h.position.y = ORB;
    this.coreLight.position.set(0, ORB + 0.4, 1.2);
    g.add(this.column, down, h, this.coreLight);
    this.root.add(this.roomLight);
    // Potrubí, kterým sektory napájejí Jádro
    HALLS.forEach((s, i) => {
      const u = (s.u0 + s.u1) / 2, v = (s.v0 + s.v1) / 2, [x0, z0] = i === 0 ? [s.u1, v] : i === 1 ? [u, s.v1] : [s.u0, v], y0 = s.h - 0.4;
      const f = (k: number, y: number) => { const l = Math.hypot(x0, z0), q = (l + (4.1 - l) * k) / l; return V(x0 * q, y, z0 * q); };
      const c = new THREE.CatmullRomCurve3([f(-0.08, y0), f(0.3, y0 - 0.6), f(0.7, -0.7), f(1, -0.35)]);
      this.hall.add(mesh(new THREE.TubeGeometry(c, 40, 0.34, 10), lit('#1a3443', 0, { metalness: 0.8, roughness: 0.3 })), mesh(new THREE.TubeGeometry(c, 40, 0.36, 10), flow(KINDS[i].color, 0.9, 0.7), 0, 0, 0, false));
    });
    this.root.add(g);
  }

  private roads() {
    const draw = (ids: string[], color: string, k: number) => { const m = flow(color, k); this.root.add(new THREE.Mesh(ribbon(ids, 0.36, 0.04), m)); return m; };
    draw(['START', 'J1'], '#8fc4dd', 0.8);
    for (let n = 1; n <= 3; n++) {
      const of = (k: string) => MAP.nodes.filter(x => x.id.startsWith(`${k}${n}-`)).map(x => x.id), J = `J${n}`, M = `M${n}`;
      draw([J, ...of('H'), M], C.phosphor, 0.75);
      draw([J, ...of('A'), M], KINDS[n - 1].color, 1);
      const road = draw([J, ...of('S'), M], C.gold, 0.5);
      draw(n < 3 ? [M, ...of('L'), `J${n + 1}`] : [M, ...of('L'), 'L4-1', 'L4-2', 'CORE'], '#8fc4dd', 0.8);
      // Závora šachty
      const j = NODES[J], e = NODES[`S${n}-1`], gate = new THREE.Group(), bars = new THREE.Group(), f = 1.6 / Math.hypot(e.x - j.x, e.y - j.y);
      gate.position.set(j.x + (e.x - j.x) * f, j.h, j.y + (e.y - j.y) * f);
      gate.rotation.y = Math.atan2(e.x - j.x, e.y - j.y);
      for (const s of [-1, 1]) gate.add(mesh(new THREE.BoxGeometry(0.16, 1.05, 0.22), metal, s * 0.68, 0.52, 0), mesh(new THREE.BoxGeometry(0.06, 0.8, 0.24), neon(C.gold, 1.2), s * 0.68, 0.55, 0, false));
      for (const y of [0.25, 0.5, 0.75]) bars.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25).rotateZ(Math.PI / 2), neon(C.gold, 1.6), 0, y, 0, false));
      const lock = new THREE.Group();
      lock.add(mesh(new THREE.BoxGeometry(0.46, 0.4, 0.18), lit(C.gold, 0.7)), mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 16, Math.PI), pale, 0, 0.2, 0));
      lock.position.set(gate.position.x, j.h + 1.35, gate.position.z); lock.rotation.x = -0.5; lock.scale.setScalar(1.15);
      gate.add(bars);
      this.root.add(gate, lock);
      this.gates.set(`X${n}`, { bars, road, lock });
    }
  }
  /** Šachta zamčená, nebo otevřená v barvě majitele. `k` je postup odemykání 0 až 1. */
  setGate(id: string, color: string | null, k = color ? 1 : 0) {
    const g = this.gates.get(id);
    if (!g) return;
    g.bars.scale.y = Math.max(0.001, 1 - k); g.bars.visible = k < 0.98;
    g.lock.visible = k < 0.6; g.lock.rotation.y = k * 10;
    (g.road.uniforms.uColor.value as THREE.Color).set(color ?? C.gold);
    g.road.uniforms.uK.value = 0.5 + k * 0.9;
  }

  // ---- pole ----
  setPad(id: string, type: FieldType) {
    const old = this.pads.get(id);
    if (old?.type === type) return;
    const n = NODES[id], col = colorOf(n, type), look = type === 'junction' ? id : `${type}${col}`;
    if (!this.models.has(look)) this.models.set(look, this.model(n, type, col));
    this.pads.set(id, { type, look, flash: 0, glow: GLOW[type] });
    this.stale = this.changed = true;
  }
  private model(n: MapNode, type: FieldType, col: string): Model {
    const [r, sides, yaw] = SIZE[type], g = new THREE.Group(), quiet = type === 'corridor', rim = neon(col, quiet ? 0.8 : type === 'interference' ? 1.5 : 1.35);
    if (type !== 'core') {
      const spin = new THREE.Group();
      spin.rotation.y = yaw;
      spin.add(
        mesh(keep(`b${type}`, () => new THREE.CylinderGeometry(r, r * 1.1, TOP - 0.04, sides)), quiet ? metal.clone() : dark.clone(), 0, (TOP - 0.04) / 2, 0),
        mesh(keep(`f${type}`, () => new THREE.CircleGeometry(r * 0.93, sides).rotateX(-Math.PI / 2).rotateY(Math.PI / 2)), ghost(col, quiet ? 0.16 : type === 'fragment' || type === 'vault' ? 0.34 : type === 'junction' || type === 'start' ? 0.07 : 0.22), 0, TOP - 0.03, 0, false),
        mesh(keep(`t${type}`, () => new THREE.TorusGeometry(r * 0.97, 0.05, 6, sides).rotateX(Math.PI / 2).rotateY(Math.PI / 2)), rim, 0, TOP - 0.04, 0, false),
      );
      g.add(spin, blob(r * 1.75));
    }
    const m: Omit<Model, 'crowd'> & { group: THREE.Group; icon: THREE.Object3D | null } = { group: g, icon: null, kind: 'still', y: 0, tilt: 0, scale: 1 };
    this.icon(m, n, type, col);
    const crowd = new Crowd(g, m.icon, rim);
    this.root.add(crowd.root);
    return { crowd, kind: m.kind, y: m.y, tilt: m.tilt, scale: m.scale };
  }
  private icon(pad: Omit<Model, 'crowd'> & { group: THREE.Group; icon: THREE.Object3D | null }, n: MapNode, type: FieldType, col: string) {
    const g = new THREE.Group(), add = (y: number, kind: Motion, tilt = -0.62) => { pad.y = y; pad.tilt = tilt; pad.scale = g.scale.x; pad.icon = g; pad.kind = kind; pad.group.add(g); };
    switch (type) {
      case 'power': g.add(mesh(keep('bolt', () => cut(boltShape, 0.16)), lit(col, 0.85))); g.scale.setScalar(0.82); add(0.86, 'still'); break;
      case 'fragment': g.add(dataItem(kindOfZone(n.zone), 1.12)); pad.group.add(beam(col, 0.42, 0.5, 2.6, 0.3)); add(1.14, 'swing', -0.3); break;
      case 'vault': {
        g.add(mesh(keep('safe', () => new THREE.BoxGeometry(0.98, 0.86, 0.7)), lit('#8fa4b3', 0, { metalness: 0.85, roughness: 0.28 })), mesh(keep('door', () => new THREE.CylinderGeometry(0.31, 0.31, 0.1, 28).rotateX(Math.PI / 2)), lit('#dfeaf2', 0, { metalness: 0.9, roughness: 0.2 }), 0, 0, 0.37), mesh(keep('doorRing', () => new THREE.TorusGeometry(0.31, 0.045, 8, 32)), neon(col, 1.8), 0, 0, 0.4, false));
        for (let i = 0; i < 3; i++) { const s = mesh(keep('spoke', () => new THREE.BoxGeometry(0.54, 0.07, 0.07)), neon(col, 1), 0, 0, 0.46, false); s.rotation.z = (i * Math.PI) / 3; g.add(s); }
        for (const x of [-0.26, 0.26]) { const c = dataItem(kindOfZone(n.zone), 0.6); c.position.set(x * 1.25, 0.84, 0); g.add(c); }
        pad.group.add(beam(col, 0.6, 0.75, 3.2, 0.34)); add(0.78, 'still', -0.28); break;
      }
      case 'terminal': {
        const t = canvasTexture(128, 96, c => { c.fillStyle = '#04222f'; c.fillRect(0, 0, 128, 96); c.fillStyle = '#8fe6ff'; c.font = '700 54px monospace'; c.fillText('>_', 18, 66); });
        g.add(mesh(keep('monitor', () => new THREE.BoxGeometry(0.92, 0.66, 0.12)), pale, 0, 0.1, 0), mesh(keep('display', () => new THREE.PlaneGeometry(0.8, 0.54)), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }), 0, 0.1, 0.065, false), mesh(keep('leg', () => new THREE.CylinderGeometry(0.06, 0.12, 0.4, 10)), metal, 0, -0.4, -0.02));
        add(0.86, 'still', -0.42); break;
      }
      case 'interference':
        g.add(mesh(keep('warn', () => cut([[0, 0.56], [0.6, -0.46], [-0.6, -0.46]], 0.14, 0.06)), lit(col, 0.55)), mesh(keep('mark', () => new THREE.BoxGeometry(0.11, 0.42, 0.05)), neon('#ffffff', 1.2), 0, 0.02, 0.15, false), mesh(keep('mark2', () => new THREE.BoxGeometry(0.11, 0.11, 0.05)), neon('#ffffff', 1.2), 0, -0.32, 0.15, false));
        g.scale.setScalar(0.68); add(0.62, 'still'); break;
      case 'dock': g.add(mesh(keep('gear', () => cut(gearShape(0.54, 8), 0.2, 0.04, 0.17)), lit(col, 0.6, { metalness: 0.6 }))); add(0.84, 'sway'); break;
      case 'tube': {
        for (const [k, s] of [[0, 1], [1, 0.8], [2, 0.6]]) { const t = mesh(keep('lip', () => new THREE.TorusGeometry(0.46, 0.055, 8, 32).rotateX(Math.PI / 2)), neon(col, 1.4), 0, k * 0.3, 0, false); t.scale.setScalar(s); g.add(t); }
        const up = mesh(keep('up', () => cut(arrowShape, 0.12, 0.03)), lit('#ffffff', 0.7), 0, 0.5, 0); up.scale.setScalar(0.62); g.add(up);
        add(0.36, 'still', -0.2); break;
      }
      case 'junction': for (const id of n.next) {
        const m = NODES[id], a = mesh(keep('arrow', () => cut(arrowShape, 0.1, 0.03).rotateX(-Math.PI / 2)), lit(routeColor(m), 0.9)), d = Math.atan2(m.x - n.x, m.y - n.y);
        a.scale.setScalar(0.75); a.rotation.y = d + Math.PI; a.position.set(Math.sin(d) * 0.55, TOP + 0.08, Math.cos(d) * 0.55);
        pad.group.add(a);
      } break;
      case 'start': pad.group.add(mesh(new THREE.TorusGeometry(1.2, 0.03, 6, 48).rotateX(Math.PI / 2), neon('#dff5ff', 1), 0, TOP, 0, false)); break;
    }
  }
  /** Skleněné potrubí od pole k místu dopadu. */
  private glass(n: MapNode, col: string) {
    if (this.pipes.has(n.id)) return;
    this.pipes.add(n.id);
    const c = new THREE.CatmullRomCurve3(this.pipePath(n.id));
    this.root.add(mesh(new THREE.TubeGeometry(c, 48, 0.42, 14), new THREE.MeshPhysicalMaterial({ color: '#cfe4ff', transparent: true, opacity: 0.07, roughness: 0.05, depthWrite: false, clearcoat: 1 }), 0, 0, 0, false));
    for (let i = 1; i < 6; i++) { const ring = mesh(keep('hoop', () => new THREE.TorusGeometry(0.44, 0.025, 6, 28)), neon(col, 0.85), 0, 0, 0, false); c.getPointAt(i / 6, ring.position); ring.lookAt(ring.position.clone().add(c.getTangentAt(i / 6))); this.root.add(ring); }
  }
  private pipes = new Set<string>();
  pipePath(id: string): THREE.Vector3[] {
    const way = [id];
    for (let i = 0; i < 3; i++) way.push(NODES[way[i]].next[0]);
    return way.map((x, i) => V(NODES[x].x, NODES[x].h + [0.7, 1.9, 1.9, 0.7][i], NODES[x].y));
  }

  // ---- efekty ----
  flash(id: string) { const p = this.pads.get(id); if (p) p.flash = 1; }
  ripple(x: number, z: number, color: string, power = 1, v = 14) {
    if (this.waves.length >= WAVES) this.waves.shift();
    this.waves.push({ x, z, r: 0, v, power, color: new THREE.Color(color) });
  }
  /** Posune stanici v čase. `calm` omezí klidový pohyb na minimum. */
  update(dt: number, t: number, calm: boolean) {
    shared.uTime.value = t;
    shared.uPower.value = this.power;
    this.surge = Math.max(0, this.surge - dt * 0.8);
    for (const m of this.surging) m.uniforms.uSurge.value = this.surge;
    (this.column.material as THREE.ShaderMaterial).uniforms.uA.value = (0.26 + this.surge * 0.9) * this.power;
    this.coreLight.intensity = (55 + this.surge * 260) * this.power;
    for (const w of this.waves) { w.r += w.v * dt; w.power *= Math.exp(-dt * 0.9); }
    while (this.waves.length && this.waves[0].r > 48) this.waves.shift();
    for (let i = 0; i < WAVES; i++) {
      const w = this.waves[i], u = shared.uWave.value[i];
      if (w) { u.set(w.x, w.z, w.r, w.power); shared.uWaveColor.value[i].copy(w.color); } else u.set(0, 0, -99, 0);
    }
    // Sál se rozsvítí, když do něj někdo vejde; dveře se před figurkou otevřou.
    this.rooms.forEach((m, i) => {
      const here = this.visitors.filter(x => x.zone === i + 1), want = here.some(x => x.active) ? 1 : here.length ? 0.6 : 0.25;
      m.on += (want - m.on) * (1 - Math.exp(-dt * 2.4));
      m.lamp.value = (DIM + m.on * 1.3) * this.power; m.light.intensity = m.on * 19 * this.power;
      m.glow.forEach((g, k) => g.color.copy(m.base[k]).multiplyScalar((0.4 + m.on * 0.85) * this.power));
    });
    const best = this.rooms.reduce((a, m, i) => (m.on > this.rooms[a].on + 0.05 ? i : a), this.lit), room = this.rooms[this.lit];
    if (room && this.roomLight.visible) {
      const want = best === this.lit ? room.on * 19 * this.power : 0;
      this.roomLight.intensity += (want - this.roomLight.intensity) * (1 - Math.exp(-dt * 6));
      if (best !== this.lit && this.roomLight.intensity < 0.6) this.lit = best;
      room.light.getWorldPosition(this.roomLight.position); this.roomLight.color.copy(room.light.color);
    }
    for (const d of this.doors) {
      const near = this.visitors.some(x => Math.hypot(x.x - d.x, x.z - d.z) < 2.3);
      d.open += ((near ? 1 : 0) - d.open) * (1 - Math.exp(-dt * 7));
      for (const l of d.leaves) l.scale.x = Math.max(0.06, 1 - d.open);
      d.leaves.forEach((l, k) => { l.position.x = (k ? 1 : -1) * d.open * 0.82; });
    }
    const q = calm ? 0.2 : 1, fast = q * (1 + this.surge * 5);
    this.rings.forEach((r, i) => { r.rotation.x += dt * (0.35 + i * 0.12) * fast; r.rotation.y += dt * (0.5 - i * 0.2) * fast; });
    for (const s of this.moving.spin) s.o.rotation[s.axis] += dt * s.v * q;
    for (const b of this.moving.bob) b.o.position.y = b.y + (calm ? 0 : Math.sin(t * 1.1 + b.p) * b.a);
    this.place(dt, t, calm);
  }
  private place(dt: number, t: number, calm: boolean) {
    if (this.stale) {
      this.stale = false;
      for (const [look, m] of this.models) {
        const ids = [...this.pads].filter(([, p]) => p.look === look).map(([id]) => id);
        m.crowd.size(ids.length);
        ids.forEach((id, i) => m.crowd.sway(i, m.kind === 'sway' ? 1 : m.kind === 'swing' ? 2 : 0, NODES[id].x, NODES[id].y, m.tilt));
      }
    }
    motion.uIdle.value = t; motion.uSwing.value = calm ? 0 : 1; motion.uPower.value = this.power;
    motion.uSpin.value += dt * 0.3 * (calm ? 0.2 : 1);
    const next = new Map<string, number>(), signs = new Map<string, string>(), k = 1 - Math.exp(-dt * 6);
    for (const [id, p] of this.pads) {
      const m = this.models.get(p.look)!, n = NODES[id], i = next.get(p.look) ?? 0;
      next.set(p.look, i + 1);
      p.flash = Math.max(0, p.flash - dt * 1.4);
      const want = this.focus ? (this.focus.has(id) ? 1.25 : GLOW[p.type] * 0.5) : GLOW[p.type];
      p.glow = Math.abs(want - p.glow) < 0.01 ? want : p.glow + (want - p.glow) * k;
      BASE.makeTranslation(n.x, n.h, n.y);
      SPOT.position.set(0, m.y + (calm ? 0 : p.flash * 0.25), 0);
      SPOT.rotation.set(m.tilt, 0, 0);
      SPOT.scale.setScalar(m.scale * (1 + p.flash * 0.25));
      SPOT.updateMatrix();
      m.crowd.put(i, BASE, ICON.multiplyMatrices(BASE, SPOT.matrix), p.glow, p.flash);
      signs.set(p.look, `${signs.get(p.look) ?? ''}${id},${p.glow.toFixed(3)},${p.flash.toFixed(2)};`);
    }
    for (const [look, m] of this.models) m.crowd.done(signs.get(look) ?? '');
  }
}
