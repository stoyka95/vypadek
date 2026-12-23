import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Podpis materiálu: stejně vypadající materiály se dají vykreslit najednou. Ty, které hra za běhu mění, mají `userData.live`. */
function look(m: THREE.Material): string {
  if (m.userData.live) return m.uuid;
  if (m.userData.key) return m.userData.key as string;
  if (!(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) || Object.hasOwn(m, 'onBeforeCompile')) return m.uuid;
  const p = m as THREE.MeshPhysicalMaterial;
  return JSON.stringify([m.type, p.color?.toArray(), p.emissive?.toArray(), p.emissiveIntensity, p.roughness, p.metalness, p.clearcoat, p.map?.uuid, m.transparent, m.opacity, m.blending, m.side, m.depthWrite, p.flatShading]);
}
/** Jen poloha, normála a uv, vždy s indexem, aby šly tvary spojit. */
function plain(g: THREE.BufferGeometry, at: THREE.Matrix4): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry(), n = g.getAttribute('position').count;
  o.setAttribute('position', g.getAttribute('position').clone());
  o.setAttribute('normal', (g.getAttribute('normal') ?? new THREE.BufferAttribute(new Float32Array(n * 3), 3)).clone());
  o.setAttribute('uv', (g.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2)).clone());
  o.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i));
  return o.applyMatrix4(at);
}
/**
 * Spojí nehybné předměty pod `root` se stejným materiálem do jednoho, aby je grafická karta kreslila najednou.
 * `moving` jsou části, které se hýbou; zůstanou samostatné.
 */
export function bake(root: THREE.Object3D, moving: Iterable<THREE.Object3D> = []): void {
  const stay = new Set(moving), bins = new Map<string, { from: THREE.Mesh; parts: THREE.BufferGeometry[] }>(), gone: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), at = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (stay.has(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material)) {
      const key = `${look(m.material)}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}`;
      let bin = bins.get(key);
      if (!bin) bins.set(key, (bin = { from: m, parts: [] }));
      bin.parts.push(plain(m.geometry, at.multiplyMatrices(home, m.matrixWorld)));
      gone.push(m);
    }
    o.children.forEach(walk);
  };
  root.children.forEach(walk);
  gone.forEach(m => m.removeFromParent());
  for (const { from, parts } of bins.values()) {
    const o = new THREE.Mesh(mergeGeometries(parts), from.material);
    o.castShadow = from.castShadow; o.receiveShadow = from.receiveShadow; o.renderOrder = from.renderOrder;
    root.add(o);
    parts.forEach(p => p.dispose());
  }
}

const LIMIT = 64;
/** Stejná pole vykreslená najednou. Každý kus má svoje místo, pohyb předmětu a jas. */
export class Crowd {
  readonly root = new THREE.Group();
  private parts: { mesh: THREE.InstancedMesh; glow: THREE.InstancedBufferAttribute; top: boolean; rim: boolean }[] = [];
  /** `base` je podstavec, `top` předmět nad ním; `rim` je obruba, která umí blýsknout. */
  constructor(base: THREE.Object3D, top: THREE.Object3D | null, rim: THREE.Material) {
    rim.userData.live = true;
    bake(base, top ? [top] : []);
    if (top) { top.position.set(0, 0, 0); top.rotation.set(0, 0, 0); top.scale.setScalar(1); top.removeFromParent(); bake(top); }
    const take = (o: THREE.Object3D, isTop: boolean) => {
      for (const m of [...o.children] as THREE.Mesh[]) {
        if (!m.isMesh) continue;
        const glow = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT).fill(1), 1), mat = m.material as THREE.Material;
        m.geometry.setAttribute('aGlow', glow);
        const mesh = new THREE.InstancedMesh(m.geometry, glowing(mat), LIMIT);
        mesh.castShadow = m.castShadow; mesh.receiveShadow = m.receiveShadow; mesh.renderOrder = m.renderOrder; mesh.frustumCulled = false; mesh.count = 0;
        this.parts.push({ mesh, glow, top: isTop, rim: mat === rim });
        this.root.add(mesh);
      }
    };
    take(base, false);
    if (top) take(top, true);
  }
  size(n: number) { for (const p of this.parts) p.mesh.count = n; }
  put(i: number, base: THREE.Matrix4, top: THREE.Matrix4, glow: number, flash: number) {
    for (const p of this.parts) { p.mesh.setMatrixAt(i, p.top ? top : base); p.glow.array[i] = p.rim ? glow * (1 + flash * 2.5) : glow; }
  }
  done() { for (const p of this.parts) { p.mesh.instanceMatrix.needsUpdate = true; p.glow.needsUpdate = true; } }
}
/** Přidá materiálu jas podle kusu. Stíny a blob pod polem se nemění. */
function glowing(m: THREE.Material): THREE.Material {
  if (m instanceof THREE.ShaderMaterial || m.userData.even) return m;
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow=aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <opaque_fragment>', 'outgoingLight*=vGlow;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'glow';
  return m;
}
