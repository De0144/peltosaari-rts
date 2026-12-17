// Fire as turbulent masses rather than glowing sprites: each particle is a noise-torn billboard, stretched along its
// motion, shaded from a white-yellow heart through orange and deep red to black soot as it ages. Premultiplied
// blending lets the hot parts glow while the cooled parts still cover what is behind them (so it reads in daylight).
import * as THREE from 'three';

const VS = /* glsl */`
attribute vec3 aPos; attribute vec3 aNopeus; attribute vec4 aTiedot;   // size, age 0..1, seed, heat
varying vec2 vQ; varying float vIka; varying float vSiemen; varying float vKuumuus;
void main(){
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  vec3 v = (modelViewMatrix * vec4(aNopeus, 0.0)).xyz;
  float l = length(v.xy);
  vec2 a = l > 0.01 ? v.xy / l : vec2(0.0, 1.0), b = vec2(-a.y, a.x);
  float venytys = 1.0 + clamp(l * 0.055, 0.0, 1.1);
  vec2 q = position.xy * 2.0;
  mv.xy += (a * q.x * venytys + b * q.y) * aTiedot.x * 0.5;
  vQ = q; vIka = aTiedot.y; vSiemen = aTiedot.z; vKuumuus = aTiedot.w;
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */`
uniform float uAika; varying vec2 vQ; varying float vIka; varying float vSiemen; varying float vKuumuus;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ return n(p) * 0.55 + n(p * 2.1 + 3.7) * 0.3 + n(p * 4.3 + 9.1) * 0.15; }
void main(){
  vec2 p = vQ * 1.7 + vSiemen;
  // the noise is dragged through itself so the edge curls and keeps changing
  vec2 w = vec2(fbm(p + vec2(0.0, -uAika * 1.7)), fbm(p + vec2(5.2, -uAika * 1.3)));
  float k = fbm(p * 1.25 + w * 2.2 - vec2(0.0, uAika * 2.1));
  float d = 1.0 - length(vQ) + (k - 0.5) * 1.5 - vIka * 0.25;
  if (d <= 0.0) discard;
  float t = clamp(d * 1.35 + (k - 0.5) * 0.9 - vIka * vIka * 0.95, 0.0, 1.0) * vKuumuus;
  vec3 noki = vec3(0.028, 0.02, 0.016);
  vec3 col = mix(noki, vec3(0.45, 0.035, 0.004), smoothstep(0.1, 0.32, t));
  col = mix(col, vec3(2.3, 0.48, 0.035), smoothstep(0.3, 0.55, t));
  col = mix(col, vec3(4.6, 1.9, 0.28), smoothstep(0.55, 0.78, t));
  col = mix(col, vec3(6.5, 4.8, 2.3), smoothstep(0.82, 1.0, t));
  float a = smoothstep(0.0, 0.22, d) * (1.0 - smoothstep(0.6, 1.0, vIka));
  float peitto = a * (1.0 - 0.55 * smoothstep(0.35, 0.8, t));   // the hot core adds light, soot covers
  gl_FragColor = vec4(col * a, peitto);
}`;

export class Tulimassa {
  constructor(scene, max = 2200) {
    this.max = max; this.n = 0;
    const base = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute('position', base.attributes.position);
    const attr = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return a; };
    this.aPos = attr('aPos', 3); this.aNopeus = attr('aNopeus', 3); this.aTiedot = attr('aTiedot', 4);
    geo.instanceCount = 0; this.geo = geo;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uAika: { value: 0 } }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10.5;
    scene.add(this.mesh);
    this.o = [];
  }
  /** o: {x,y,z, vx,vy,vz, elin, k0,k1, vastus, nousu, kuumuus} */
  lisaa(o) {
    if (this.o.length >= this.max) return;
    this.o.push({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, ika: 0, elin: o.elin, k0: o.k0, k1: o.k1 ?? o.k0 * 2,
      vastus: o.vastus ?? 2, nousu: o.nousu ?? 2, kuumuus: o.kuumuus ?? 1, siemen: Math.random() * 40 });
  }
  paivita(dt) {
    this.mat.uniforms.uAika.value += dt;
    const P = this.aPos.array, V = this.aNopeus.array, T = this.aTiedot.array, o = this.o;
    let n = 0;
    for (let i = 0; i < o.length; i++) {
      const p = o[i];
      p.ika += dt;
      if (p.ika >= p.elin) continue;
      const d = Math.exp(-p.vastus * dt), t = p.ika / p.elin;
      p.vx *= d; p.vz *= d; p.vy = p.vy * d + p.nousu * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z;
      V[n * 3] = p.vx; V[n * 3 + 1] = p.vy; V[n * 3 + 2] = p.vz;
      T[n * 4] = p.k0 + (p.k1 - p.k0) * (1 - (1 - t) * (1 - t)); T[n * 4 + 1] = t; T[n * 4 + 2] = p.siemen; T[n * 4 + 3] = p.kuumuus;
      o[n++] = p;
    }
    o.length = n;
    this.geo.instanceCount = n;
    for (const a of [this.aPos, this.aNopeus, this.aTiedot]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
