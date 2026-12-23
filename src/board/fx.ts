import * as THREE from 'three';
import { beam, token, keep, neon, retire, softDot, V } from './kit';

const MAX = 1800;
interface Live { update(dt: number): boolean; o?: THREE.Object3D }
interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; g: number; c: THREE.Color }
export interface BurstOptions { up?: number; g?: number; size?: number; life?: number; spread?: number }
type Spot = THREE.Vector3 | (() => THREE.Vector3);
const where = (s: Spot) => (typeof s === 'function' ? s() : s);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Efekty: jiskry, rázové vlny, blesky, letící krystaly a sloupy světla. */
export class Fx {
  readonly root = new THREE.Group();
  /** S omezeným pohybem zůstanou jen krátké kruhy, bez jisker. */
  calm = false;
  private sparks: Spark[] = [];
  private live: Live[] = [];
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uMap: { value: softDot() }, uH: { value: 800 } },
      vertexShader: 'attribute vec3 aColor; attribute float aSize; uniform float uH; varying vec3 c; void main(){ c=aColor; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=aSize*projectionMatrix[1][1]*uH*.5/-m.z; }',
      fragmentShader: 'uniform sampler2D uMap; varying vec3 c; void main(){ gl_FragColor=vec4(c*texture2D(uMap,gl_PointCoord).a*1.6,1.); }',
    });
    const pts = new THREE.Points(this.geo, this.mat);
    pts.frustumCulled = false;
    this.root.add(pts);
  }
  resize(pixels: number) { this.mat.uniforms.uH.value = pixels; }
  clear() { for (const l of this.live) if (l.o) this.drop(l.o); this.live = []; this.sparks = []; }
  private drop(o: THREE.Object3D) { this.root.remove(o); o.traverse(x => { const m = (x as THREE.Mesh).material; if (m && !Array.isArray(m)) retire(m); }); }
  /** Každý efekt jednou předem pod podlahou, aby se při prvním použití nečekalo na grafickou kartu. */
  warm() {
    const p = V(0, -9, 0), q = V(1, -9, 0);
    this.ring(p, '#ffffff', 1, 0.6); this.pillar(p, '#ffffff', 0.6, 1); this.bolt(p, q, '#ffffff', 0.6); this.fly(p, q, '#ffffff', 0.6, 0, undefined, 0); this.burst(p, '#ffffff', 2, 0.1);
    this.root.traverse(o => { o.frustumCulled = false; });
  }
  private add(o: THREE.Object3D | undefined, dur: number, f: (t: number, dt: number) => void, delay = 0, end?: () => void) {
    let t = -delay;
    if (o) { o.visible = delay <= 0; this.root.add(o); }
    this.live.push({ o, update: dt => { t += dt; if (t < 0) return true; if (o) o.visible = true; f(Math.min(1, t / dur), dt); if (t >= dur) { end?.(); return false; } return true; } });
  }

  burst(p: THREE.Vector3, color: string, n: number, v: number, o: BurstOptions = {}) {
    if (this.calm) return;
    const { up = 0.7, g = v * 1.3, size = 0.22, life = 0.9, spread = 0.1 } = o, c = new THREE.Color(color);
    for (let i = 0; i < n && this.sparks.length < MAX; i++) {
      const a = Math.random() * 6.283, s = v * (0.25 + Math.random() * 0.9), max = life * (0.5 + Math.random() * 0.8);
      this.sparks.push({ x: p.x + (Math.random() - 0.5) * spread, y: p.y, z: p.z + (Math.random() - 0.5) * spread, vx: Math.cos(a) * s, vy: v * up * (0.5 + Math.random()), vz: Math.sin(a) * s, life: max, max, size: size * (0.5 + Math.random()), g, c });
    }
  }
  confetti(p: THREE.Vector3, n: number, v = 4) { for (const c of ['#ffd36a', '#6dffb0', '#63d2ff', '#ff5fae', '#ffffff']) this.burst(p, c, Math.ceil(n / 5), v, { up: 1.5, g: 5, size: 0.26, life: 1.6, spread: 0.5 }); }
  /** Rázová vlna na podlaze. */
  ring(p: THREE.Vector3, color: string, max: number, dur: number, delay = 0) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color(color) }, uT: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uT; varying vec2 v; void main(){ float r=length(v), f=1.-pow(1.-uT,2.5), d=r-f*.92; float a=(d>0.?smoothstep(.06,0.,d):smoothstep(-.5,0.,d)*.45+smoothstep(-.05,0.,d)*.8)*pow(1.-uT,1.3); gl_FragColor=vec4(uColor*a*1.5,a); }',
    });
    const o = new THREE.Mesh(keep('wave', () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), m);
    o.position.copy(p).add(V(0, 0.06, 0)); o.scale.setScalar(max);
    this.add(o, dur, t => { m.uniforms.uT.value = t; }, delay);
  }
  /** Sloup světla, který vystřelí vzhůru. */
  pillar(p: THREE.Vector3, color: string, dur = 1.1, h = 7, r = 0.6) {
    const o = beam(color, r, r * 0.8, h, 0), u = (o.material as THREE.ShaderMaterial).uniforms.uA;
    o.position.copy(p);
    this.add(o, dur, t => { u.value = Math.sin(Math.PI * Math.min(1, t * 1.6) * 0.5) * (1 - t) * 1.1; o.scale.set(1 - t * 0.6, 0.4 + t * 0.8, 1 - t * 0.6); }, 0, () => o.geometry.dispose());
  }
  /** Blesk mezi dvěma body. */
  bolt(a: Spot, b: Spot, color: string, dur = 0.9) {
    const g = new THREE.Group(), m = neon(color, 2.4, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    let next = 0;
    const strike = () => {
      for (const c of g.children as THREE.Mesh[]) c.geometry.dispose();
      g.clear();
      const p = where(a), q = where(b), len = p.distanceTo(q);
      for (let k = 0; k < 2; k++) {
        const pts = Array.from({ length: 10 }, (_, i) => { const t = i / 9, j = i && i < 9 ? len * 0.07 + 0.15 : 0; return p.clone().lerp(q, t).add(V((Math.random() - 0.5) * j * 2, Math.sin(t * Math.PI) * len * 0.12 + (Math.random() - 0.5) * j * 2, (Math.random() - 0.5) * j * 2)); });
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05), 40, k ? 0.025 : 0.06, 5), m));
      }
    };
    this.add(g, dur, (t, dt) => { if ((next -= dt) <= 0) { next = this.calm ? 9 : 0.06; strike(); if (!this.calm) { this.burst(where(b), color, 5, 2); } } m.opacity = 1 - t * t; }, 0, () => g.children.forEach(c => (c as THREE.Mesh).geometry.dispose()));
  }
  /** Krystal letící obloukem z místa na místo. */
  fly(a: THREE.Vector3, b: Spot, color: string, dur: number, delay = 0, end?: () => void, high = 2.6) {
    const o = token(color), tip = V(0, 0, 0);
    this.add(o, dur, (t, dt) => {
      const e = ease(t), q = where(b);
      tip.copy(a).lerp(q, e); tip.y += Math.sin(Math.PI * e) * high;
      o.position.copy(tip); o.rotation.y += dt * 7;
      o.scale.setScalar(0.75 * (1 - t * 0.45));
      this.burst(tip, color, 2, 0.5, { g: 0.4, life: 0.5, size: 0.3 });
    }, delay, end);
  }
  /** Spirála jisker kolem bodu. */
  swirl(p: Spot, color: string, dur = 0.9, r = 0.9) {
    this.add(undefined, dur, t => { for (let k = 0; k < 3; k++) { const a = t * 11 + (k * Math.PI * 2) / 3, q = where(p); this.burst(V(q.x + Math.cos(a) * r * (1 - t * 0.5), q.y + t * 2, q.z + Math.sin(a) * r * (1 - t * 0.5)), color, 1, 0.25, { g: -0.3, life: 0.6, size: 0.3 }); } });
  }

  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) { const l = this.live[i]; if (!l.update(dt)) { this.live.splice(i, 1); if (l.o) this.drop(l.o); } }
    let n = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) continue;
      const drag = 1 - Math.min(0.9, dt * 1.6);
      s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - s.g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const a = Math.min(1, (s.life / s.max) * 1.6);
      this.pos.set([s.x, s.y, s.z], n * 3); this.col.set([s.c.r * a, s.c.g * a, s.c.b * a], n * 3); this.size[n] = s.size;
      this.sparks[n++] = s;
    }
    this.sparks.length = n;
    this.geo.setDrawRange(0, n);
    for (const k of ['position', 'aColor', 'aSize']) this.geo.getAttribute(k).needsUpdate = true;
  }
}
