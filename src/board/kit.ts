import * as THREE from 'three';
import { KINDS } from '../engine/content';

/** Stavebnice: materiály a tvary, které sdílí stanice i figurky. */
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const lit = (color: string, glow = 0, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.35, ...(glow ? { emissive: color, emissiveIntensity: glow } : {}), ...o });
/** Svítící barva; nad 1 se kolem ní dělá záře. */
export const neon = (color: string, k = 1.5, o: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...o });
export const ghost = (color: string, opacity: number, o: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o });
export const metal = lit('#2a3d4c', 0, { roughness: 0.34, metalness: 0.75 });
export const dark = lit('#101c26', 0, { roughness: 0.45, metalness: 0.6 });
export const pale = lit('#a9c4d4', 0, { roughness: 0.3, metalness: 0.5 });

const lasting = new Set<string>();
/**
 * Uvolní materiál, ale od každého druhu si první kus nechá. S posledním materiálem by grafická karta zahodila i jeho program
 * a další stejný efekt by se připravoval znovu, což hru pokaždé na půl vteřiny zastaví.
 */
export function retire(m: THREE.Material) {
  const s = m as THREE.ShaderMaterial, key = [m.type, m.transparent, m.blending, m.side, !!(m as THREE.MeshBasicMaterial).map, s.isShaderMaterial ? s.vertexShader + s.fragmentShader : ''].join();
  if (lasting.has(key)) m.dispose(); else lasting.add(key);
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = shadow;
  return o;
}
let shade: THREE.MeshBasicMaterial | null = null;
/** Měkký stín na podlaze pod předmětem; díky němu předmět na zemi opravdu stojí. */
export function blob(r: number, x = 0, y = 0.012, z = 0): THREE.Mesh {
  shade ??= Object.assign(new THREE.MeshBasicMaterial({ color: '#000000', map: softDot(), transparent: true, opacity: 0.85, depthWrite: false }), { userData: { even: true, key: 'blob' } });
  const o = mesh(keep('blob2', () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), shade, x, y, z, false);
  o.scale.set(r, 1, r); o.renderOrder = -0.5;
  return o;
}
/** Svislý sloup světla, který nahoře mizí. */
export function beam(color: string, r0: number, r1: number, h: number, opacity: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r1, r0, h, 28, 1, true);
  g.translate(0, h / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: opacity } },
    vertexShader: `varying vec2 v; varying float g;
      #ifdef USE_INSTANCING
      attribute float aGlow;
      #endif
      void main(){ v=uv; vec4 p=vec4(position,1.); g=1.;
      #ifdef USE_INSTANCING
      p=instanceMatrix*p; g=aGlow;
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*p; }`,
    fragmentShader: 'uniform vec3 uColor; uniform float uA; varying vec2 v; varying float g; void main(){ float a=pow(clamp(1.-v.y,0.,1.),1.7)*uA*g; gl_FragColor=vec4(uColor*a,a); }',
  });
  m.userData.key = `beam${color}${opacity}`;
  return new THREE.Mesh(g, m);
}
/** Plochý obrazec vytažený do výšky, se středem v počátku. */
export function cut(pts: number[][], depth: number, bevel = 0.04, hole?: number): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  if (hole) { const p = new THREE.Path(); p.absarc(0, 0, hole, 0, Math.PI * 2); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, -depth / 2);
  return g;
}
export const gearShape = (r: number, teeth: number): number[][] => Array.from({ length: teeth * 4 }, (_, i) => {
  const a = ((i - 0.5) / (teeth * 4)) * Math.PI * 2, R = i % 4 < 2 ? r : r * 0.76;
  return [Math.cos(a) * R, Math.sin(a) * R];
});
export const boltShape = [[0.1, 0.62], [-0.4, -0.08], [-0.04, -0.08], [-0.14, -0.62], [0.4, 0.14], [0.05, 0.14], [0.28, 0.62]];
export const arrowShape = [[0, 0.5], [0.42, 0], [0.17, 0], [0.17, -0.5], [-0.17, -0.5], [-0.17, 0], [-0.42, 0]];

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let dot: THREE.Texture | null = null;
/** Měkká světelná tečka. */
export const softDot = () => (dot ??= canvasTexture(64, 64, c => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
}));
export const halo = (color: string, size: number, opacity: number): THREE.Sprite => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
};
const cache = new Map<string, THREE.BufferGeometry>();
/** Tvar, který stačí vyrobit jednou. */
export const keep = (k: string, f: () => THREE.BufferGeometry) => { let g = cache.get(k); if (!g) cache.set(k, (g = f())); return g; };
/** Krystal dat: průsvitný tvar s jasným jádrem a hranami. */
export function crystal(col: string, s = 1): THREE.Group {
  const g = new THREE.Group(), m = keep('gem', () => { const x = new THREE.OctahedronGeometry(0.46, 0); x.scale(0.86, 1.35, 0.86); return x; });
  g.add(mesh(m, lit(col, 0.55, { flatShading: true, roughness: 0.08, metalness: 0.15 })));
  const edges = new THREE.LineSegments(keep('gemEdge', () => new THREE.EdgesGeometry(m)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
  edges.scale.setScalar(1.01);
  g.add(edges);
  g.scale.setScalar(s);
  return g;
}

const photo = () => canvasTexture(128, 128, c => {
  const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#ffcf8a'); g.addColorStop(0.55, '#ff8a3c'); g.addColorStop(1, '#7a2a10');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(92, 36, 15, 0, 7); c.fill();
  c.fillStyle = '#2a0f08'; c.beginPath(); c.moveTo(0, 128); c.lineTo(0, 92); c.lineTo(34, 56); c.lineTo(62, 92); c.lineTo(84, 72); c.lineTo(128, 110); c.lineTo(128, 128); c.fill();
});
let photoMap: THREE.Texture | null = null;
/** Předmět podle druhu dat: fotografie, reproduktor se zvukem, nebo baňka se vzorkem. */
export function dataItem(kind: number, s = 1): THREE.Group {
  const g = new THREE.Group(), col = KINDS[kind].color;
  if (kind === 0) {
    const pic = new THREE.MeshBasicMaterial({ map: (photoMap ??= photo()), side: THREE.DoubleSide });
    const back = mesh(keep('pola', () => new THREE.BoxGeometry(0.86, 1.02, 0.08)), lit('#f3e6d2', 0.08, { metalness: 0, roughness: 0.5 }));
    g.add(back);
    for (const z of [1, -1]) g.add(mesh(keep('polaPic', () => new THREE.PlaneGeometry(0.7, 0.7)), pic, 0, 0.09, z * 0.045, false));
    const second = mesh(keep('pola', () => new THREE.BoxGeometry(0.86, 1.02, 0.08)), lit(col, 0.4), -0.1, -0.02, -0.12);
    second.rotation.z = 0.22; g.add(second);
  } else if (kind === 1) {
    const m = lit(col, 0.55, { roughness: 0.2 });
    g.add(mesh(keep('spk', () => cut([[-0.5, 0.2], [-0.24, 0.2], [0.12, 0.5], [0.12, -0.5], [-0.24, -0.2], [-0.5, -0.2]], 0.26, 0.05)), m));
    [0.3, 0.54].forEach((r, i) => g.add(mesh(keep(`spkArc${i}`, () => new THREE.TorusGeometry(r, 0.055, 8, 24, 1.7).rotateZ(-0.85)), neon('#eafcff', 1.3), 0.14, 0, 0, false)));
  } else {
    const prof = (k: number) => [[0, -0.5], [0.46, -0.5], [0.5, -0.42], [0.17, 0.14], [0.17, 0.46], [0.22, 0.5]].map(([x, y]) => new THREE.Vector2(x * k, y));
    const glass = new THREE.MeshPhysicalMaterial({ color: '#f0e6ff', transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
    const fluid = mesh(keep('flaskIn', () => new THREE.LatheGeometry([[0, -0.46], [0.41, -0.46], [0.44, -0.4], [0.25, -0.06], [0, -0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 24)), lit(col, 0.9, { roughness: 0.2, side: THREE.DoubleSide }));
    g.add(fluid, mesh(keep('flask', () => new THREE.LatheGeometry(prof(1), 28)), glass, 0, 0, 0, false), mesh(keep('cork', () => new THREE.CylinderGeometry(0.17, 0.14, 0.2, 16)), lit('#c9935a'), 0, 0.55, 0));
    for (const [x, y] of [[-0.12, 0.06], [0.06, 0.18], [0.1, -0.02]]) g.add(mesh(keep('bubble', () => new THREE.SphereGeometry(0.055, 10, 8)), neon('#ffffff', 1.1), x, y, 0, false));
    g.rotation.z = -0.16;
  }
  g.scale.setScalar(s);
  const out = new THREE.Group(); out.add(g);
  return out;
}
/** Předmět podle barvy: data mají svůj tvar, vše ostatní je krystal. */
export const token = (color: string, s = 1): THREE.Group => { const k = KINDS.findIndex(x => x.color === color); return k < 0 ? crystal(color, s) : dataItem(k, s); };
