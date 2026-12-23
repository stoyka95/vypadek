import * as THREE from 'three';
import { KINDS } from '../engine/content';
import { HALLS } from './plan';
import { blob, canvasTexture, cut, dark, gearShape, keep, lit, mesh, metal, neon, pale } from './kit';

const STENCIL = '"Big Shoulders Stencil Display", sans-serif', MONO = '"IBM Plex Mono", monospace';
export interface Moving { spin: { o: THREE.Object3D; v: number; axis: 'y' }[]; bob: { o: THREE.Object3D; y: number; p: number; a: number }[] }

/** Výzdoba: každý sektor má na první pohled jiný ráz (domky, laboratoře, stroje). */
export function decorate(root: THREE.Group, r: () => number): Moving {
  const out: Moving = { spin: [], bob: [] };
  let hall = HALLS[0];
  const put = (o: THREE.Object3D, f: number, side: number, y = 0, s = 1) => { const [x, z] = hall.p(f, side); o.position.set(x, hall.h + y, z); o.scale.setScalar(s); root.add(o, blob(0.95 * s, x, hall.h + 0.02, z)); return o; };
  const group = (...xs: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...xs); return g; };
  const [, B, D] = KINDS.map(k => k.color);

  // 1: domky s rozsvícenými okny a stromy
  const win = neon('#ffd9a0', 1.5), wall = lit('#6a5444', 0, { metalness: 0.1, roughness: 0.8 }), roof = lit('#a8623a', 0.08), leaf = lit('#2f7f5c', 0.1, { flatShading: true, metalness: 0 }), trunk = lit('#5a4636');
  const house = () => group(
    mesh(keep('wall', () => new THREE.BoxGeometry(0.8, 0.6, 0.66)), wall, 0, 0.3, 0), mesh(keep('roof', () => new THREE.ConeGeometry(0.72, 0.42, 4).rotateY(Math.PI / 4)), roof, 0, 0.8, 0),
    ...[-0.2, 0.2].map(x => mesh(keep('win', () => new THREE.BoxGeometry(0.17, 0.2, 0.02)), win, x, 0.34, 0.34, false)), mesh(keep('win2', () => new THREE.BoxGeometry(0.02, 0.2, 0.2)), win, 0.41, 0.34, 0, false));
  const tree = () => group(mesh(keep('trunk', () => new THREE.CylinderGeometry(0.05, 0.07, 0.3)), trunk, 0, 0.15, 0), mesh(keep('leaf', () => new THREE.IcosahedronGeometry(0.28, 0)), leaf, 0, 0.48, 0), mesh(keep('leaf2', () => new THREE.IcosahedronGeometry(0.2, 0)), leaf, 0.06, 0.75, 0));
  for (const [d, q] of [[0.1, 0.5], [0.9, 0.5], [0.12, -0.52], [0.86, -0.5]]) put(house(), d, q, 0, 0.82 + r() * 0.2).rotation.y = r() * 0.6 - 0.3;
  for (const [d, q] of [[0.2, 0.46], [0.02, 0.4], [0.8, 0.52], [0.98, 0.4], [0.22, -0.48], [0.02, -0.4], [0.76, -0.5], [0.97, -0.42]]) put(tree(), d, q, 0, 0.8 + r() * 0.5);

  hall = HALLS[1];
  // 2: skleněné kupole, nádrže a anténa
  const glass = new THREE.MeshPhysicalMaterial({ color: '#bff4ff', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false });
  const dome = () => {
    const blob = mesh(keep('blob', () => new THREE.IcosahedronGeometry(0.26, 2)), neon(B, 1.3), 0, 0.42, 0, false);
    out.bob.push({ o: blob, y: 0.42, p: r() * 6, a: 0.06 });
    return group(mesh(keep('domeBase', () => new THREE.CylinderGeometry(0.62, 0.68, 0.16, 24)), pale, 0, 0.08, 0), mesh(keep('dome', () => new THREE.SphereGeometry(0.56, 24, 14, 0, 7, 0, Math.PI / 2)), glass, 0, 0.16, 0, false), blob);
  };
  const lid = keep('lid', () => new THREE.CylinderGeometry(0.3, 0.3, 0.12, 18));
  const tank = () => group(mesh(keep('tank', () => new THREE.CylinderGeometry(0.26, 0.26, 1.1, 18)), glass, 0, 0.6, 0, false), mesh(keep('fluid', () => new THREE.CylinderGeometry(0.19, 0.19, 0.8, 16)), neon('#39d6c8', 0.85), 0, 0.52, 0, false), mesh(lid, pale, 0, 0.06, 0), mesh(lid, pale, 0, 1.18, 0));
  for (const [d, q] of [[0.14, 0.5], [0.86, 0.5], [0.88, -0.5]]) put(dome(), d, q, 0, 0.85);
  for (const [d, q] of [[0.22, 0.48], [0.78, 0.48], [0.1, -0.5], [0.18, -0.5], [0.8, -0.5]]) put(tank(), d, q, 0, 0.85);
  const bowl = mesh(new THREE.SphereGeometry(1, 28, 10, 0, 7, 0, 0.95), lit('#cfe6f2', 0, { side: THREE.DoubleSide, metalness: 0.4 }), 0, 1.7, 0);
  bowl.rotation.x = Math.PI + 0.75;
  const turn = group(bowl, mesh(new THREE.SphereGeometry(0.12), neon(B, 2), 0, 1.95, 0.45, false));
  put(group(mesh(new THREE.CylinderGeometry(0.12, 0.3, 1.5, 10), metal, 0, 0.7, 0), turn), -0.02, -0.5, 0, 0.7);
  out.spin.push({ o: turn, v: 0.12, axis: 'y' });

  hall = HALLS[2];
  // 3: ozubená kola a písty
  const gm = lit('#6b5a92', 0, { metalness: 0.85, roughness: 0.32 });
  for (const [d, q, s, v] of [[0.08, 0.5, 0.66, 0.35], [0.2, 0.48, 0.55, -0.44], [0.88, 0.5, 0.66, 0.3], [0.1, -0.5, 0.62, 0.4], [0.9, -0.5, 0.66, -0.3]]) {
    const wheel = mesh(keep('wheel', () => cut(gearShape(0.82, 10), 0.22, 0.03, 0.26).rotateX(Math.PI / 2)), gm);
    put(wheel, d, q, 0.34, s);
    out.spin.push({ o: wheel, v, axis: 'y' });
    put(group(mesh(keep('axle', () => new THREE.CylinderGeometry(0.16, 0.2, 0.6, 12)), dark, 0, 0.25, 0), mesh(keep('cap', () => new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12)), neon(D, 1.8), 0, 0.58, 0, false)), d, q);
  }
  for (const [d, q] of [[0, 0.42], [0.78, 0.46], [0.98, 0.42], [0.2, -0.48], [0.8, -0.48], [1, -0.42]]) {
    const piston = mesh(keep('piston', () => new THREE.CylinderGeometry(0.15, 0.15, 0.55, 14)), pale, 0, 0.92, 0);
    put(group(mesh(keep('pump', () => new THREE.CylinderGeometry(0.24, 0.32, 0.85, 14)), gm, 0, 0.42, 0), mesh(keep('pumpRing', () => new THREE.TorusGeometry(0.26, 0.035, 6, 20).rotateX(Math.PI / 2)), neon(D, 1.6), 0, 0.7, 0, false), piston), d, q);
    out.bob.push({ o: piston, y: 0.92, p: d, a: 0.14 });
  }
  return out;
}

/** Velké cedule sektorů. Volat znovu, až se načtou písma. */
export function drawSigns(root: THREE.Group) {
  root.clear();
  const sign = (x: number, y: number, z: number, w: number, turn: number, num: string, title: string, sub: string, col: string) => {
    const t = canvasTexture(1024, 320, c => {
      const g = c.createLinearGradient(0, 0, 1024, 0); g.addColorStop(0, 'rgba(4,18,26,.94)'); g.addColorStop(1, 'rgba(4,18,26,.62)');
      c.fillStyle = g; c.fillRect(0, 0, 1024, 320);
      c.fillStyle = col; c.fillRect(0, 0, 250, 320); c.fillRect(0, 306, 1024, 14);
      c.textBaseline = 'middle'; c.textAlign = 'center';
      c.fillStyle = '#04121a'; c.font = `800 290px ${STENCIL}`; c.fillText(num, 125, 170);
      c.textAlign = 'left'; c.fillStyle = '#fff';
      let px = 150; do c.font = `800 ${px}px ${STENCIL}`; while (c.measureText(title).width > 724 && --px);
      c.fillText(title, 282, 118);
      c.fillStyle = col; c.font = `600 66px ${MONO}`; c.fillText(sub, 284, 240);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.3125), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
    m.position.set(x, y, z); m.rotation.y = turn;
    root.add(m);
  };
  const [a, b, c] = KINDS;
  const at = (i: number): [number, number, number, number] => { const s = HALLS[i], back = s.sign === 'u'; return back ? [s.u0 + 0.2, s.h + 1.55, (s.v0 + s.v1) / 2 + (i ? 0 : 0.6), 5.6] : [(s.u0 + s.u1) / 2, s.h + 1.55, s.v0 + 0.2, 5.6]; };
  [a, b, c].forEach((k, i) => {
    const s = HALLS[i], turn = s.sign === 'u' ? Math.PI / 2 : 0;
    sign(...at(i), turn, String(i + 1), ['OBYTNÝ SEKTOR', 'LABORATOŘE', 'STROJOVNA'][i], `data: ${k.plural}`, k.color);
    // Nápisy na podlaze mezi cestami
    const floor = (text: string, f: number, side: number, col: string, w: number) => {
      const t = canvasTexture(1024, 128, x => { x.fillStyle = col; x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = `800 108px ${STENCIL}`; x.fillText(text, 512, 68, 1000); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.75, depthWrite: false }));
      const [x, z] = s.p(f, side); m.position.set(x, s.h + 0.03, z); m.rotation.y = s.along === 'v' ? Math.PI / 2 : 0;
      root.add(m);
    };
    floor('CHODBA: ENERGIE', 0.5, 0.48, '#6dffb0', 4.6);
    floor(`ARCHIV: ${k.plural.toUpperCase()}`, 0.5, -0.5, k.color, 4.6);
  });
}
