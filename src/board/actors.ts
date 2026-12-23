import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { KINDS } from '../engine/content';
import type { ModuleId } from '../engine/types';
import { bake } from './bake';
import { beam, blob, canvasTexture, dark, ghost, halo, keep, lit, mesh, metal, neon, pale, token, V, retire } from './kit';
import { TRAY } from './world';
import { C, PLAYER_COLORS } from './theme';

/** Figurka operátora: vznášející se robot. Každý hráč má jinou barvu i hlavu. */
/** Vzhled pláště figurky. Barvu hráče dál nese čepice, odznak a prstenec, aby se figurky nepletly. */
let tape: THREE.CanvasTexture | null = null;
function stripes(): THREE.CanvasTexture {
  if (tape) return tape;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffc52e'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#15171a';
  for (let k = -1; k < 4; k++) { g.beginPath(); g.moveTo(k * 64, 128); g.lineTo(k * 64 + 32, 128); g.lineTo(k * 64 + 96, 0); g.lineTo(k * 64 + 64, 0); g.fill(); }
  tape = new THREE.CanvasTexture(c);
  tape.wrapS = tape.wrapT = THREE.RepeatWrapping; tape.repeat.set(3, 1.5); tape.colorSpace = THREE.SRGBColorSpace;
  return tape;
}
// Stanice je tmavá a kov v ní zrcadlí hlavně tmu, proto mají kovové vzhledy jen poloviční lesk a slabě svítí.
const SKINS: Record<string, () => THREE.MeshPhysicalMaterialParameters> = {
  copper: () => ({ color: '#e07f45', metalness: 0.5, roughness: 0.3, clearcoat: 0.8, emissive: '#a34a18', emissiveIntensity: 0.22 }),
  hazard: () => ({ color: '#ffffff', map: stripes(), roughness: 0.45, clearcoat: 0.6 }),
  glass: () => ({ color: '#a9e8ff', roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.42, emissive: '#2a6f8c', emissiveIntensity: 0.35 }),
  gold: () => ({ color: '#ffc53d', metalness: 0.55, roughness: 0.18, clearcoat: 1, emissive: '#c47a08', emissiveIntensity: 0.3 }),
  spirit: () => ({ color: '#0c1c24', roughness: 0.2, metalness: 0.3, clearcoat: 1, emissive: '#6dffb0', emissiveIntensity: 0.55, transparent: true, opacity: 0.72 }),
};
export class Robot {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private bag = new THREE.Group();
  private gear = new THREE.Group();
  private ring: THREE.Mesh;
  private spot: THREE.Mesh;
  private shade: THREE.Mesh;
  private spin: THREE.Object3D | null = null;
  private eyes: THREE.Mesh[] = [];
  private key = '';
  private size = 1;
  yaw = 0;

  constructor(readonly index: number, look = '') {
    const col = PLAYER_COLORS[index], b = this.body;
    const skin = new THREE.MeshPhysicalMaterial(SKINS[look]?.() ?? { color: col, roughness: 0.3, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12, emissive: col, emissiveIntensity: 0.04 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#05090d', roughness: 0.06, metalness: 0.2, clearcoat: 1 });
    b.add(
      mesh(keep('rBody', () => new THREE.SphereGeometry(0.34, 28, 20).scale(1, 0.92, 0.95)), skin, 0, 0.4, 0),
      mesh(keep('rBelt', () => new THREE.TorusGeometry(0.335, 0.04, 8, 36).rotateX(Math.PI / 2)), dark, 0, 0.38, 0),
      mesh(keep('rBase', () => new THREE.CylinderGeometry(0.2, 0.1, 0.16, 20)), metal, 0, 0.08, 0),
      mesh(keep('rHead', () => new THREE.SphereGeometry(0.33, 28, 20).scale(1.1, 0.86, 1)), skin, 0, 0.93, 0),
      mesh(keep('rFace', () => new THREE.SphereGeometry(0.3, 28, 20).scale(1.02, 0.7, 0.9)), glass, 0, 0.93, 0.1),
    );
    for (const s of [-1, 1]) {
      const eye = mesh(keep('rEye', () => new THREE.CapsuleGeometry(0.045, 0.07, 4, 10)), neon('#eafcff', 1.9), s * 0.12, 0.95, 0.36, false);
      this.eyes.push(eye);
      b.add(eye, mesh(keep('rHand', () => new THREE.SphereGeometry(0.11, 16, 12)), skin, s * 0.47, 0.42, 0.08), mesh(keep('rEar', () => new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16).rotateZ(Math.PI / 2)), dark, s * 0.37, 0.93, 0));
    }
    const jet = beam(col, 0.06, 0.17, 0.34, 0.9); jet.rotation.x = Math.PI; jet.position.y = 0.05;
    b.add(jet, mesh(keep('rBadge', () => new THREE.CircleGeometry(0.1, 24)), neon(col, 1.4), 0, 0.42, 0.335, false));
    this.hat(index, col, skin);
    this.ring = mesh(keep('rRing', () => new THREE.TorusGeometry(0.62, 0.055, 8, 48).rotateX(Math.PI / 2)), neon(col, 1.6), 0, 0.06, 0, false);
    const disc = mesh(keep('rDisc', () => new THREE.CircleGeometry(0.6, 40).rotateX(-Math.PI / 2)), ghost(col, 0.14), 0, 0.05, 0, false);
    this.spot = beam(col, 0.55, 0.95, 4.5, 0.1);
    this.bag.position.y = 0.75;
    b.add(this.gear);
    bake(b, [this.gear, ...this.eyes, ...(this.spin ? [this.spin] : [])]);
    this.shade = blob(1);
    this.root.add(b, this.ring, disc, this.spot, this.bag, this.shade);
  }
  private hat(i: number, col: string, skin: THREE.Material) {
    const g = new THREE.Group();
    g.position.y = 1.16;
    if (i === 0) g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3), pale, 0, 0.16, 0), mesh(new THREE.SphereGeometry(0.085, 14, 10), neon(col, 1.8), 0, 0.33, 0, false), mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.07, 24), dark, 0, 0.01, 0));
    if (i === 1) for (const s of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(0.13, 0.34, 4), skin, s * 0.2, 0.1, 0); e.rotation.z = -s * 0.32; g.add(e); }
    if (i === 2) { const h = mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 36).rotateX(Math.PI / 2), neon('#bff0ff', 1.7), 0, 0.2, 0, false); g.add(h); this.spin = h; }
    if (i === 3) {
      const p = new THREE.Group();
      p.add(mesh(new THREE.BoxGeometry(0.74, 0.03, 0.1), pale), mesh(new THREE.SphereGeometry(0.06), neon(col, 1.6), 0, 0.03, 0, false));
      p.position.y = 0.2;
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2), dark, 0, 0.1, 0), p);
      this.spin = p;
    }
    this.body.add(g);
  }
  /** Co robot nese a jak je vybavený. Překreslí se jen při změně. */
  set(cargo: readonly number[], modules: readonly ModuleId[], stalled: boolean) {
    const key = JSON.stringify([cargo, modules, stalled]);
    if (key === this.key) return;
    this.key = key;
    this.bag.clear(); this.gear.clear();
    const list = KINDS.flatMap((k, j) => Array.from({ length: Math.min(4, cargo[j]) }, () => k.color));
    list.forEach((c, j) => { const o = token(c, 0.42), a = (j / list.length) * Math.PI * 2; o.position.set(Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82); o.rotation.y = Math.PI / 2 - a; this.bag.add(o); });
    if (modules.includes('shield')) this.gear.add(mesh(keep('rShield', () => new THREE.SphereGeometry(0.78, 28, 18)), ghost(C.azure, 0.13, { side: THREE.FrontSide }), 0, 0.68, 0, false));
    if (modules.includes('servo')) this.gear.add(mesh(keep('rServo', () => new THREE.TorusGeometry(0.24, 0.045, 8, 30).rotateX(Math.PI / 2)), neon('#2fe6cf', 1.7), 0, 0.12, 0, false));
    if (modules.includes('converter')) this.gear.add(mesh(keep('rCell', () => new THREE.CapsuleGeometry(0.08, 0.22, 4, 12)), neon(C.phosphor, 1.4), 0, 0.46, -0.36, false));
    if (modules.includes('grip')) for (const s of [-1, 1]) this.gear.add(mesh(keep('rGrip', () => new THREE.TorusGeometry(0.12, 0.035, 6, 18, Math.PI * 1.4)), neon(C.gold, 1.3), s * 0.5, 0.42, 0.18, false));
    for (const e of this.eyes) { (e.material as THREE.MeshBasicMaterial).color.set(stalled ? C.danger : '#eafcff').multiplyScalar(1.9); e.scale.y = stalled ? 0.35 : 1; }
  }
  place(x: number, y: number, z: number, lift: number) { this.root.position.set(x, y + lift, z); this.ring.position.y = 0.06 - lift; this.shade.position.y = 0.03 - lift; this.shade.scale.setScalar(Math.max(0.3, 1 - lift * 0.4)); }
  update(dt: number, t: number, calm: boolean, active: boolean) {
    const k = 1 - Math.exp(-dt * 8), want = active ? 1.6 : 1.25;
    this.size += (want - this.size) * k;
    this.body.scale.setScalar(this.size); this.bag.scale.setScalar(this.size);
    this.body.position.y = 0.24 + (calm ? 0 : Math.sin(t * 1.7 + this.index * 2) * 0.05);
    let d = (this.yaw - this.body.rotation.y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    this.body.rotation.y += d * k;
    this.bag.rotation.y += dt * (calm ? 0.1 : 0.5);
    if (this.spin) this.spin.rotation.y += dt * (active && !calm ? 5 : 1);
    this.spot.visible = active;
    this.ring.scale.setScalar(active ? 1.15 : 0.8);
  }
}

/** Zásilka, která se snese na padáku. */
export class Crate {
  readonly root = new THREE.Group();
  private box = new THREE.Group();
  private chute: THREE.Mesh;
  constructor(x: number, y: number, z: number) {
    const gold = lit(C.gold, 0.28, { metalness: 0.5 }), tape = neon('#fff3cf', 1.3);
    this.box.add(mesh(keep('crate', () => new RoundedBoxGeometry(0.62, 0.52, 0.62, 3, 0.06)), gold), mesh(keep('tape', () => new THREE.BoxGeometry(0.64, 0.54, 0.1)), tape, 0, 0, 0, false), mesh(keep('tape2', () => new THREE.BoxGeometry(0.1, 0.54, 0.64)), tape, 0, 0, 0, false));
    this.chute = mesh(keep('chute', () => new THREE.SphereGeometry(0.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), new THREE.MeshStandardMaterial({ color: '#fff0c4', transparent: true, opacity: 0.85, side: THREE.DoubleSide }), 0, 1, 0);
    this.root.add(this.box, this.chute, beam(C.gold, 0.4, 0.55, 3, 0.3));
    this.root.position.set(x, y, z);
  }
  /** `k` je postup pádu 0 až 1. */
  update(dt: number, t: number, calm: boolean, k: number) {
    this.box.position.y = 0.72 + (1 - k) ** 2 * 9 + (k >= 1 && !calm ? Math.sin(t * 1.4) * 0.05 : 0);
    this.chute.position.y = this.box.position.y + 0.95; this.chute.visible = k < 1;
    if (!calm) this.box.rotation.y += dt * 0.6;
  }
}

/** Správce: černý strážce s rudým okem. */
export class Warden {
  readonly root = new THREE.Group();
  private core = new THREE.Group();
  constructor() {
    const shell = mesh(new THREE.OctahedronGeometry(0.55, 0).scale(0.8, 1.35, 0.8), new THREE.MeshPhysicalMaterial({ color: '#0a0d11', roughness: 0.15, metalness: 0.9, clearcoat: 1 }));
    this.core.add(shell, mesh(new THREE.SphereGeometry(0.15, 18, 14), neon(C.danger, 2.6), 0, 0.1, 0.36, false), mesh(new THREE.TorusGeometry(0.66, 0.03, 6, 40).rotateX(Math.PI / 2), neon(C.danger, 1.7), 0, 0, 0, false), halo(C.danger, 2.6, 0.45));
    this.core.position.y = 1.5;
    const eye = beam(C.danger, 0.7, 0.1, 1.5, 0.5);
    this.root.add(this.core, eye);
  }
  update(dt: number, t: number, calm: boolean) { this.core.position.y = 1.5 + (calm ? 0 : Math.sin(t * 1.1) * 0.08); this.core.children[2].rotation.y += dt; this.core.children[2].rotation.x = 0.3; }
}

/** Značka pole, kam se dá dojít. */
export class Beacon {
  readonly root = new THREE.Group();
  private ring: THREE.Mesh;
  private ray: THREE.Mesh;
  constructor(x: number, y: number, z: number, color: string) {
    this.ring = mesh(keep('beacon', () => new THREE.TorusGeometry(0.98, 0.07, 8, 48).rotateX(Math.PI / 2)), neon(color, 1.25), 0, 0.1, 0, false);
    this.ray = beam(color, 0.95, 1.05, 2.6, 0.2);
    this.root.add(this.ring, this.ray);
    this.root.position.set(x, y, z);
  }
  update(t: number, calm: boolean) { const k = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.4); this.ring.scale.setScalar(1 + k * 0.08); (this.ray.material as THREE.ShaderMaterial).uniforms.uA.value = 0.14 + k * 0.12; }
  dispose() { this.ray.geometry.dispose(); retire(this.ray.material as THREE.Material); retire(this.ring.material as THREE.Material); }
}

const FACES = [3, 4, 1, 6, 2, 5]; // +x −x +y −y +z −z
const TURN: Record<number, [number, number, number]> = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };
const PIPS: Record<number, number[][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
interface Die { o: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; end: THREE.Quaternion; axis: THREE.Vector3; turns: number }
/** Dvě kostky na podnosu. Hodí se jen na povel a pak leží. */
export class Dice {
  readonly root = new THREE.Group();
  private dice: Die[];
  private t = 9;
  private q = new THREE.Quaternion();
  /** Zavolá se, když se kostka dotkne podnosu. */
  onHit: (p: THREE.Vector3) => void = () => {};
  private hits = 0;
  constructor() {
    this.dice = [0, 1].map(() => {
      const o = new THREE.Mesh(keep('die', () => new RoundedBoxGeometry(1.25, 1.25, 1.25, 4, 0.16)), FACES.map(() => new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1 })));
      o.castShadow = true;
      this.root.add(o);
      return { o, from: V(0, 0, 0), to: V(0, 0, 0), end: new THREE.Quaternion(), axis: V(1, 0, 0), turns: 3 };
    });
    this.root.visible = false;
    this.paint(['#f4fbff', '#f4fbff']);
  }
  private painted = '';
  private paint(colors: string[]) {
    if (colors.join() === this.painted) return;
    const first = !this.painted;
    this.painted = colors.join();
    this.dice.forEach((d, i) => (d.o.material as THREE.MeshPhysicalMaterial[]).forEach((m, f) => {
      m.map?.dispose();
      m.map = canvasTexture(128, 128, c => { c.fillStyle = colors[i]; c.fillRect(0, 0, 128, 128); c.fillStyle = '#07202c'; for (const [x, y] of PIPS[FACES[f]]) { c.beginPath(); c.arc(64 + x * 32, 64 + y * 32, 14, 0, 7); c.fill(); } });
      m.color.set('#c4d2da'); m.needsUpdate = first;
    }));
  }
  throw(values: readonly number[], colors?: string[]) {
    if (colors) this.paint(colors); else this.paint(['#f4fbff', '#f4fbff']);
    this.t = 0; this.hits = 0; this.root.visible = true;
    this.dice.forEach((d, i) => {
      const s = i ? 1 : -1;
      d.from.set(TRAY.x - 5 + i, TRAY.y + 5, TRAY.z + 4 + i);
      d.to.set(TRAY.x + s * 0.82 + (Math.random() - 0.5) * 0.2, TRAY.y + 0.64, TRAY.z + (Math.random() - 0.5) * 0.7);
      d.end.setFromAxisAngle(V(0, 1, 0), (Math.random() - 0.5) * 1.1).multiply(this.q.setFromEuler(new THREE.Euler(...TURN[values[i]])));
      d.axis.set(0.6 + Math.random(), Math.random() - 0.5, -0.6 - Math.random()).normalize();
      d.turns = 2 + Math.random();
    });
  }
  /** Přeskočí let a kostky rovnou položí. */
  settle() { if (this.t < 1) this.update(9); }
  hide() { this.root.visible = false; }
  update(dt: number) {
    if (!this.root.visible || this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / 0.9);
    const t = this.t, e = 1 - (1 - t) ** 2.4;
    const up = t < 0.42 ? (1 - (t / 0.42) ** 2) * 4.5 : t < 0.72 ? Math.sin(((t - 0.42) / 0.3) * Math.PI) * 1.2 : t < 0.9 ? Math.sin(((t - 0.72) / 0.18) * Math.PI) * 0.35 : 0;
    for (const d of this.dice) {
      d.o.position.lerpVectors(d.from, d.to, e);
      d.o.position.y = d.to.y + up;
      d.o.quaternion.copy(d.end).premultiply(this.q.setFromAxisAngle(d.axis, (1 - e) * d.turns * Math.PI * 2));
    }
    for (const [k, at] of [0.42, 0.72, 0.9].entries()) if (this.hits === k && t >= at) { this.hits++; if (k < 2) this.dice.forEach(d => this.onHit(d.o.position)); }
  }
}
