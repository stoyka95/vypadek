import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { shared } from './ground';

export type Quality = 'high' | 'medium' | 'low';
const ORDER: Quality[] = ['low', 'medium', 'high'];

/** Vady obrazu při zásahu: rozklad barev a posun pruhů. V klidu je vypnutý a nic nestojí. */
const Fault = {
  uniforms: { tDiffuse: { value: null }, uShift: { value: 0 }, uTear: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uShift,uTear,uTime; varying vec2 v;
    float h(float n){ return fract(sin(n*91.3)*4375.5); }
    void main(){ vec2 p=v; float row=floor(v.y*26.); p.x+=(h(row+floor(uTime*16.))-.5)*.05*uTear*step(.6,h(row*3.+floor(uTime*9.)));
      vec2 d=(p-.5)*uShift; gl_FragColor=vec4(texture2D(tDiffuse,p+d).r,texture2D(tDiffuse,p).g,texture2D(tDiffuse,p-d).b,1.); }`,
};

export const PITCH = 0.68, DIST = 62, FOV = 30;
const ZERO = new THREE.Vector3();
/** Pohled na stanici. Funguje i bez WebGL, aby se daly kreslit popisky. */
export class Lens {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 220);
  private lens = new THREE.Matrix4();
  private v = new THREE.Vector3();
  w = 1; h = 1;
  resize(w: number, h: number) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.camera.aspect = this.w / this.h; }
  /** Postaví kameru a posune obraz o (x, y) a přiblíží k× v pixelech obrazovky. */
  aim(yaw: number, pitch: number, dist: number, cam: { x: number; y: number; k: number }, to = ZERO) {
    const c = this.camera;
    c.position.set(to.x + Math.sin(yaw) * Math.cos(pitch) * dist, to.y + Math.sin(pitch) * dist, to.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    c.lookAt(to);
    c.updateProjectionMatrix();
    this.lens.set(cam.k, 0, 0, cam.k - 1 + (2 * cam.x) / this.w, 0, cam.k, 0, 1 - cam.k - (2 * cam.y) / this.h, 0, 0, 1, 0, 0, 0, 0, 1);
    c.projectionMatrix.premultiply(this.lens);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld(true);
  }
  /** Bod na obrazovce: x doprava, h nahoru, z k hráči. */
  at(x: number, z: number, h: number): [number, number] {
    const v = this.v.set(x, h, z).project(this.camera);
    return [((v.x + 1) / 2) * this.w, ((1 - v.y) / 2) * this.h];
  }
}

/** Vykreslovač: plátno s WebGL, záře a hlídání výkonu. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly key = new THREE.DirectionalLight('#dff2ff', 2.1);
  quality: Quality = 'high';
  /** Vybral hráč kvalitu sám? Jinak se přizpůsobuje rychlosti počítače. */
  fixed = false;
  software = false;
  /** Bez grafické karty: kolik milisekund mezi snímky počkat, aby 3D nezdržovalo zbytek hry. */
  pause = 160;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private fault!: ShaderPass;
  private w = 1; private h = 1;
  private slow = 0; private waited = 0; private frames = 0; private span = 0;
  shift = 0; tear = 0; glow = 0;
  readonly sky = new THREE.HemisphereLight('#8fd0ff', '#0a1c2a', 0.9);

  constructor(before: HTMLElement, private camera: THREE.PerspectiveCamera) {
    const cv = document.createElement('canvas');
    cv.className = 'board3d'; cv.setAttribute('aria-hidden', 'true');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    before.parentElement!.insertBefore(cv, before);
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
    this.best = this.software ? 'low' : /intel/i.test(gpu) && !/arc/i.test(gpu) ? 'medium' : 'high';
    // Kontrola chyb v programech zastaví hru, dokud karta neskončí; hodí se jen při vývoji.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.scene.background = new THREE.Color('#020a10');
    this.scene.fog = new THREE.Fog('#020b11', 52, 110);
    this.light();
    this.setQuality(this.best);
  }
  /** S jakou kvalitou začít na tomhle počítači. */
  best: Quality = 'high';
  private light() {
    const { scene, key } = this;
    // Odrazy: temná místnost s několika světelnými pásy, aby měl kov a sklo co odrážet.
    const room = new THREE.Scene(), strip = (x: number, y: number, z: number, w: number, h: number, c: string, i: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
    };
    room.background = new THREE.Color('#061822');
    strip(0, 10, -4, 14, 3, '#cfefff', 5); strip(-11, 4, 4, 4, 9, '#ffb27a', 2.2); strip(11, 4, 4, 4, 9, '#b78bff', 2.4); strip(0, 5, -12, 16, 4, '#5ee6ff', 2.4); strip(0, 9, 10, 10, 2, '#ffffff', 3);
    const pm = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pm.fromScene(room, 0.03).texture;
    scene.environmentIntensity = 0.75;
    pm.dispose();
    key.position.set(-9, 22, 13);
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -22, right: 22, top: 19, bottom: -19, near: 4, far: 60 });
    scene.add(key, this.sky);
  }
  /** Zavolá se při každé změně kvality. */
  onQuality: (q: Quality) => void = () => {};
  setQuality(q: Quality) {
    this.quality = q;
    this.onQuality(q);
    const r = this.renderer;
    // Živé stíny stojí na slabší kartě polovinu výkonu. Mimo vysokou kvalitu proto leží na podlaze stín spočítaný předem.
    r.shadowMap.enabled = this.key.castShadow = q === 'high';
    r.shadowMap.type = THREE.PCFShadowMap;
    shared.uSunOn.value = q === 'high' || !this.sun ? 0 : 1;
    this.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; });
    this.composer?.dispose();
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q === 'high' ? 4 : 2 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 1.05);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fault = new ShaderPass(Fault);
    this.fault.enabled = false;
    this.composer.addPass(this.fault);
    this.resize(this.w, this.h);
  }
  private sun: THREE.WebGLRenderTarget | null = null;
  /** Vyfotí stanici z pohledu slunce. Slunce i stanice stojí, takže to stačí jednou a pak po změně některého pole. */
  bakeSun(station: THREE.Object3D) {
    if (this.software) return;
    const N = 2048, SUN = 3, r = this.renderer;
    if (!this.sun) {
      this.sun = new THREE.WebGLRenderTarget(N, N, { depthTexture: new THREE.DepthTexture(N, N, THREE.UnsignedIntType) });
      shared.uSun.value = this.sun.depthTexture;
    }
    const cam = new THREE.OrthographicCamera(-22, 22, 19, -19, 4, 60);
    cam.position.copy(this.key.position); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    cam.layers.set(SUN);
    station.traverse(o => { if ((o as THREE.Mesh).isMesh && o.castShadow) o.layers.enable(SUN); });
    const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), { background, overrideMaterial } = this.scene, was = r.getRenderTarget(), live = r.shadowMap.enabled;
    this.scene.background = null; this.scene.overrideMaterial = plain; r.shadowMap.enabled = false;
    shared.uSunOn.value = 0;
    r.setRenderTarget(this.sun); r.clear(); r.render(this.scene, cam); r.setRenderTarget(was);
    Object.assign(this.scene, { background, overrideMaterial }); r.shadowMap.enabled = live;
    plain.dispose();
    shared.uSunM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    shared.uSunOn.value = this.quality === 'high' ? 0 : 1;
  }
  resize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h);
    const d = window.devicePixelRatio || 1, ratio = this.software ? 0.4 : this.quality === 'high' ? Math.min(d, 1.75) : this.quality === 'medium' ? Math.min(d, 1) : 0.75;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.w, this.h);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.w, this.h);
    this.bloom.setSize((this.w * ratio) / 2, (this.h * ratio) / 2);
  }
  private queue: WebGLSync[] = [];
  /** Má karta hotové předchozí snímky? Bez čekání by se jí hromadily ve frontě a obraz by se pak na vteřinu zastavil. */
  ready(): boolean {
    if (this.software) return true;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    while (this.queue.length) {
      const s = gl.clientWaitSync(this.queue[0], 0, 0);
      if (s === gl.TIMEOUT_EXPIRED) break;
      gl.deleteSync(this.queue.shift()!);
    }
    return this.queue.length < 2;
  }
  render(dt: number) {
    this.draw(dt);
    if (this.software) return;
    this.frames++;
    const gl = this.renderer.getContext() as WebGL2RenderingContext, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (s) { this.queue.push(s); gl.flush(); }
  }
  private draw(dt: number) {
    this.bloom.strength = 0.42 + this.glow * 0.35;
    if (this.software) {
      const gl = this.renderer.getContext(), t0 = performance.now();
      this.renderer.render(this.scene, this.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // počká, až je snímek opravdu hotový
      this.pause = Math.min(3000, Math.max(160, (performance.now() - t0) * 7));
      return;
    }
    if (this.quality === 'low') { this.renderer.render(this.scene, this.camera); return; }
    const u = this.fault.uniforms;
    this.fault.enabled = this.shift > 0.002 || this.tear > 0.01;
    u.uShift.value = this.shift * 0.03; u.uTear.value = this.tear; u.uTime.value += dt;
    this.composer.render(dt);
  }
  /** Když počítač nestíhá, ubere z krásy, aby hra zůstala plynulá. */
  watch(raw: number) {
    if (this.fixed || this.software || document.hidden) return;
    if ((this.waited += raw) < 3) return;
    // Rozhoduje průměr za tři sekundy. Jednotlivé snímky klamou: karta jich pár přijme hned a pak se na dlouho odmlčí.
    if (raw < 1.5) this.span += raw;
    if (this.span < 3) return;
    this.slow = this.span / this.frames > 0.028 ? this.slow + 1 : 0;
    this.span = this.frames = 0;
    if (this.slow >= 2 && this.quality !== 'low') { this.slow = 0; this.waited = 0; this.setQuality(ORDER[ORDER.indexOf(this.quality) - 1]); }
  }
  destroy() { this.composer.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
