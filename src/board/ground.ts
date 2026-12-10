import * as THREE from 'three';
import { NODES } from '../engine/map';
import { V } from './kit';

/** Vlna světla, která běží po podlaze od bodu ven. */
export interface Wave { x: number; z: number; r: number; v: number; power: number; color: THREE.Color }
export const WAVES = 4;
export const shared = {
  uTime: { value: 0 }, uPower: { value: 1 },
  uWave: { value: Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, -99, 0)) },
  uWaveColor: { value: Array.from({ length: WAVES }, () => new THREE.Color()) },
};
/** Podlaha: tmavý lesklý kov se svítící šestiúhelníkovou mřížkou. */
export function floorMaterial(color: string, base: string, lamp = { value: 1 }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.36, metalness: 0.55 });
  const tint = { value: new THREE.Color(color) };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { uTint: tint, uLamp: lamp });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz; vUp=normalize(mat3(modelMatrix)*objectNormal).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying float vUp; uniform float uTime,uPower; uniform vec3 uTint; uniform float uLamp; uniform vec4 uWave[${WAVES}]; uniform vec3 uWaveColor[${WAVES}];
      float hexD(vec2 p){ p=abs(p); return max(dot(p,vec2(.5,.8660254)),p.x); }
      float hexLine(vec2 u){ vec2 r=vec2(1.,1.7320508),h=r*.5; vec2 a=mod(u,r)-h,b=mod(u-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; return 1.-smoothstep(.0,.05,.5-hexD(g)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float up=smoothstep(.4,.9,vUp), g=hexLine(vW.xz*1.25);
        vec3 e=uTint*(g*.13+.02)*uLamp;
        for(int i=0;i<${WAVES};i++){ float d=length(vW.xz-uWave[i].xy)-uWave[i].z; float k=exp(-d*d*(d>0.?6.:.55))*uWave[i].w; e+=uWaveColor[i]*k*(.1+g*1.1); }
        totalEmissiveRadiance+=e*up*uPower; }`);
  };
  return m;
}
export const pipe = (pts: THREE.Vector3[], r: number, closed = false, seg = pts.length * 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), seg, r, 6, closed);

/** Pás cesty přes daná pole. */
export function ribbon(ids: string[], width: number, lift: number): THREE.BufferGeometry {
  const pts = ids.map(id => V(NODES[id].x, NODES[id].h + lift, NODES[id].y));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), n = Math.max(8, ids.length * 10), len = curve.getLength();
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], p = V(0, 0, 0), t = V(0, 0, 0);
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p); curve.getTangentAt(i / n, t);
    const l = Math.hypot(t.x, t.z) || 1, nx = -t.z / l, nz = t.x / l;
    for (const s of [-1, 1]) { pos.push(p.x + nx * width * s, p.y, p.z + nz * width * s); uv.push((i / n) * len, s); }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** Světlo tekoucí po cestě ve směru chůze. */
export function flow(color: string, power: number, speed = 0.5): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime, uPower: shared.uPower, uColor: { value: new THREE.Color(color) }, uK: { value: power }, uV: { value: speed } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uColor; uniform float uTime,uK,uV,uPower; varying vec2 v;
      void main(){ float y=abs(v.y), f=fract(v.x*.9+y*.38-uTime*uV), c=smoothstep(0.,.06,f)*(1.-smoothstep(.2,.3,f))*(1.-smoothstep(.6,.72,y)), e=smoothstep(.78,.9,y);
      float a=(.14+c*.75+e*.5)*uK*(.25+.75*uPower); gl_FragColor=vec4(uColor*a,a); }`,
  });
}
/** Hlubina pod stanicí: voda, kruhy světla, svítící tvor a drobky plující vodou. */
export function abyss(root: THREE.Group, random: () => number): THREE.ShaderMaterial[] {
  const surge = () => ({ uTime: shared.uTime, uSurge: { value: 0 } });
  const sea = new THREE.ShaderMaterial({
    uniforms: surge(), depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uTime,uSurge; varying vec2 v;
      void main(){ float r=length(v/vec2(1.2,1.)); vec2 p=v*.16; float t=uTime*.12;
        for(int i=0;i<3;i++){ p+=vec2(sin(p.y*1.7+t),cos(p.x*1.5-t*.8)); }
        float w=pow(.5+.5*sin(p.x+p.y),5.);
        vec3 c=mix(vec3(.004,.034,.05),vec3(.001,.006,.011),smoothstep(6.,44.,r));
        c+=vec3(.02,.12,.16)*w*smoothstep(38.,8.,r)*.34;
        float ring=smoothstep(.06,.0,abs(fract(r*.16-uTime*.03)-.5))*smoothstep(34.,10.,r);
        c+=vec3(.02,.16,.22)*ring*(.25+uSurge)+vec3(.05,.5,.7)*exp(-r*r*.02)*(.22+uSurge*.5);
        gl_FragColor=vec4(c,1.); }`,
  });
  const g = new THREE.PlaneGeometry(190, 150); g.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(g, sea); water.position.y = -9; water.renderOrder = -2;
  // Tvor: svítící body podél těla, které krouží pod stanicí.
  const N = 900, along = new Float32Array(N), off = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { along[i] = i / N; const a = random() * 6.28, fin = i % 9 === 0 ? 2.1 : 1; off.set([Math.cos(a) * fin, Math.sin(a) * 0.55, random()], i * 3); }
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  b.setAttribute('s', new THREE.BufferAttribute(along, 1)); b.setAttribute('o', new THREE.BufferAttribute(off, 3));
  const beast = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: surge(),
    vertexShader: `attribute float s; attribute vec3 o; uniform float uTime,uSurge; varying float a; varying float h;
      vec3 spine(float q){ float g=uTime*.055-q*1.15; float R=24.+sin(g*3.)*3.; return vec3(cos(g)*R,-6.6+sin(g*2.+q*5.)*.9,sin(g)*R*.82); }
      void main(){ vec3 p=spine(s), d=normalize(spine(s)-spine(s+.01)+1e-4); vec3 n=normalize(vec3(-d.z,0.,d.x));
        float w=sin(3.14*pow(s,.6))*2.3+.1; p+=n*o.x*w+vec3(0.,o.y*w,0.); p+=n*sin(s*16.-uTime*1.3)*.7*s;
        float pulse=pow(.5+.5*sin(s*13.-uTime*1.6),4.); a=(.22+pulse*.9+uSurge)*(1.-s*.5); h=o.z; if(s<.012){a=3.;}
        vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=(s<.012?9.:2.+o.z*3.2)*46./-m.z*projectionMatrix[1][1]*.27; }`,
    fragmentShader: 'varying float a; varying float h; void main(){ float d=length(gl_PointCoord-.5); float k=smoothstep(.5,.05,d)*a; gl_FragColor=vec4(mix(vec3(.1,.9,.8),vec3(.35,.5,1.),h)*k,k); }',
  });
  const body = new THREE.Points(b, beast); body.frustumCulled = false; body.renderOrder = -1;
  const M = 320, dp = new Float32Array(M * 3), ds = new Float32Array(M);
  for (let i = 0; i < M; i++) { dp.set([(random() - 0.5) * 56, random() * 20 - 8, (random() - 0.5) * 44], i * 3); ds[i] = random(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('s', new THREE.BufferAttribute(ds, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime },
    vertexShader: 'attribute float s; uniform float uTime; varying float a; void main(){ vec3 p=position; p.y=mod(p.y+8.+uTime*(.12+s*.2),20.)-8.; p.x+=sin(uTime*.2+s*40.)*.8; a=.12+.3*s*(.6+.4*sin(uTime*.8+s*60.)); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=(1.2+s*2.6)*46./-m.z; }',
    fragmentShader: 'varying float a; void main(){ float k=smoothstep(.5,.0,length(gl_PointCoord-.5))*a; gl_FragColor=vec4(vec3(.6,.9,1.)*k,k); }',
  }));
  dust.frustumCulled = false;
  root.add(water, body, dust);
  return [sea, beast];
}
