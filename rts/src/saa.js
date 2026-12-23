// Rain (U toggles): streaks falling around the camera focus (one LineSegments, positions updated on the CPU), slanted by
// the wind, wet ground (darker, smoother), puddles on the streets that mirror the sky, splash rings, and at night the
// long reflections of street lamps and fires on the wet asphalt. Visual only.
import * as THREE from 'three';
import { HEHKU, lampokuvassa } from './yovalot.js';
import { TUULI } from './efektit.js';

const N = 4500, LAATIKKO = 190, KORKEUS = 70, PITUUS = 2.3, NOPEUS = 22;
const LATAKOITA = 1800, LOISKEITA = 420, LOISKEALA = 90, PALOJA = 40;
const TAIVAS_PAIVA = 0.035;   // the day haze in a puddle: darker than the wet ground around it from above, sheen at grazing angles
const LAHIMMAT = 24, LAMPPUJA = 28, PISAROITA = 28;   // night: glittering drops under the 24 lamps nearest to the view, in
// 28 slots: the 4 spare ones let the lamps left behind fade away while the view pans

/** Drops falling through a lamp's light: the vertices carry only (lamp slot, seed, head 0 / tail 1); the shader drops
 *  them from the lamp's height to the ground inside its pool, brightest near the head and the axis, in the lamp's own
 *  colour (shared with the bulb, so a dead or flickering lamp shows at once). Additive, one draw call. */
function lamppuSadeMateriaali(u) {
  return new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, fog: false, ...HEHKU,
    vertexShader: `uniform float uAika; uniform vec4 uValot[${LAMPPUJA}]; uniform vec3 uVarit[${LAMPPUJA}]; uniform vec2 uTuuli;
varying vec3 vVari; varying float vE;
float h1(float x) { return fract(sin(x * 91.7 + 1.3) * 43758.5453); }
void main() {
  int k = int(position.x + 0.5);
  vec4 L = uValot[k];
  float s = position.y, hs = h1(s * 3.7);
  float r = L.w * sqrt(h1(s)) * 0.85, kulma = h1(s * 7.7) * 6.2832;
  float t = fract(s * 5.3 + uAika * (1.1 + 0.4 * hs));
  float y = L.y * (1.0 - t);
  vec3 p = vec3(L.x + cos(kulma) * r, y, L.z + sin(kulma) * r) + position.z * 0.85 * vec3(-uTuuli.x, 1.0, -uTuuli.y);
  float q = r / max(L.w, 0.01);
  vVari = uVarit[k] * (1.0 - q * q) * (0.35 + 0.65 * y / max(L.y, 0.1)) * smoothstep(0.0, 0.08, t);
  vE = position.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `varying vec3 vVari; varying float vE;
void main() { gl_FragColor = vec4(vVari * (1.0 - vE), 1.0); }`,
  });
}

/** A vertical streak of light on wet ground, from the source towards the camera (one draw call for all of them). */
function heijastusMateriaali(uAika) {
  return new THREE.ShaderMaterial({
    uniforms: { uAika },
    vertexShader: `attribute vec3 aPaikka; attribute vec3 aVari; uniform float uAika; varying vec2 vUv; varying vec3 vVari; varying vec3 vMaa;
void main(){
  vec2 d = cameraPosition.xz - aPaikka.xz; float l = length(d); d /= max(l, 0.001);
  float pituus = clamp(cameraPosition.y * 0.07, 3.0, 9.0);
  vec3 p = vec3(aPaikka.x, aPaikka.y, aPaikka.z);
  p.xz += d * (position.y * pituus + 0.4) + vec2(-d.y, d.x) * position.x * (1.3 + position.y * 1.6);
  vUv = vec2(position.x * 2.0, position.y); vVari = aVari; vMaa = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uAika; varying vec2 vUv; varying vec3 vVari; varying vec3 vMaa;
void main(){
  vec2 s = vMaa.xz * vec2(2.2, 2.9) + vec2(sin(uAika * 1.7 + vMaa.z), uAika * 1.3);
  vec2 i = floor(s), f = fract(s); f = f * f * (3.0 - 2.0 * f);
  #define H(p) fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
  float n = mix(mix(H(i), H(i + vec2(1.0, 0.0)), f.x), mix(H(i + vec2(0.0, 1.0)), H(i + vec2(1.0, 1.0)), f.x), f.y);
  // ripples running across the streak (the rain keeps breaking the mirror), not soft white lumps
  float aalto = 0.5 + 0.5 * sin(vUv.y * 46.0 - uAika * 7.0 + sin(vMaa.x * 3.1 + vMaa.z * 2.3) * 2.0);
  float sarot = 0.35 + 0.9 * pow(aalto, 3.0) * (0.6 + 0.4 * n);
  float a = exp(-vUv.x * vUv.x * 9.0) * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y)) * sarot;
  gl_FragColor = vec4(vVari * a, 1.0);
}`,
    transparent: true, depthWrite: false, ...HEHKU,
  });
}
function heijastukset(maara, paikka, vari, mat) {
  const q = new THREE.PlaneGeometry(1, 1, 1, 6); q.translate(0, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  g.setAttribute('aPaikka', paikka); g.setAttribute('aVari', vari); g.instanceCount = maara;
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.renderOrder = 3;
  m.material.side = THREE.DoubleSide;
  return m;
}

export class Sade {
  constructor(scene, kartta) {
    this.kartta = kartta; this.scene = scene; this.aika = { value: 0 }; this.yo = false;
    this.p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.p[i * 3] = (Math.random() - 0.5) * LAATIKKO; this.p[i * 3 + 1] = Math.random() * KORKEUS; this.p[i * 3 + 2] = (Math.random() - 0.5) * LAATIKKO; }
    this.pos = new Float32Array(N * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    // each drop fades from its head to nothing, with its own brightness: reads as motion blur, not as dashes
    const vari = new Float32Array(N * 8);
    for (let i = 0; i < N; i++) vari.set([1, 1, 1, 0.2 + Math.random() * Math.random() * 0.8, 1, 1, 1, 0], i * 8);
    g.setAttribute('color', new THREE.BufferAttribute(vari, 4));
    this.viivat = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xa9bacb, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
    this.viivat.frustumCulled = false; this.viivat.visible = false; this.viivat.renderOrder = 15;
    scene.add(this.viivat);
    // wet ground: remember the dry values of every ground material
    this.maa = [];
    const nahty = new Set();
    for (const m of kartta.maaMeshit) for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
      if (nahty.has(mat) || !mat.isMeshStandardMaterial) continue;
      nahty.add(mat); this.maa.push({ mat, kuiva: mat.roughness, vari: mat.color.clone() });
    }
    this.paalla = false;
    // the lamps nearest to the view at night (filled by _valitseLamput): the lamp rain and the puddles' rings share them
    this.uLamput = {
      uAika: this.aika, uTuuli: { value: new THREE.Vector2() },
      uValot: { value: Array.from({ length: LAMPPUJA }, () => new THREE.Vector4(0, -50, 0, 1)) },
      uVarit: { value: Array.from({ length: LAMPPUJA }, () => new THREE.Vector3()) },
    };
    this.uLamppuja = { value: 0 };
    this._rakennaLatakot();
    this._rakennaLoiskeet();
  }
  /** Extra ground material that should get wet too (the surroundings). */
  marka(mat) { this.maa.push({ mat, kuiva: mat.roughness, vari: mat.color.clone() }); }

  _rakennaLatakot() {
    // irregular blobs; found a few at a time on paved ground so switching the rain on never stalls
    const g = new THREE.CircleGeometry(1, 28); const p = g.attributes.position;
    for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.86 + 0.14 * Math.sin(a * 2 + 1) + 0.08 * Math.sin(a * 3); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
    g.rotateX(-Math.PI / 2);
    // water, not plastic: a soft ragged edge (world-space noise), the ground beneath darkened to half, the sky's sheen
    // growing towards grazing angles, and rain rings. Premultiplied blending that leaves the frame's alpha alone (N8AO
    // reads it). No lights and no shadow map: cheaper than the old standard material.
    this.uTaivas = { value: new THREE.Color() }; this.uSumu = { value: 0 };
    this.latakkoMat = new THREE.ShaderMaterial({
      uniforms: { uAika: this.aika, uTaivas: this.uTaivas, uSumu: this.uSumu, uValot: this.uLamput.uValot, uVarit: this.uLamput.uVarit, uLamppuja: this.uLamppuja },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `varying vec3 vW; varying vec2 vL;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz; vL = position.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `uniform float uAika; uniform vec3 uTaivas; uniform float uSumu; varying vec3 vW; varying vec2 vL;
uniform vec4 uValot[${LAMPPUJA}]; uniform vec3 uVarit[${LAMPPUJA}]; uniform int uLamppuja;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vL) + (kn(vW.xz * 1.3) - 0.5) * 0.45 + (kn(vW.xz * 4.1) - 0.5) * 0.12;
  vec3 V = cameraPosition - vW; float d = length(V); V /= d;
  float a = (1.0 - smoothstep(0.45, 0.95, r)) * exp(-uSumu * uSumu * d * d);   // fades into the fog with the ground
  if (a < 0.01) discard;
  float fr = 0.03 + 0.97 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
  float rengas = 0.0;
  for (int i = 0; i < 2; i++) {   // drops: a ring per cell, widening and fading, two staggered layers
    vec2 q = vW.xz * 1.5 + float(i) * 7.31, solu = floor(q);
    vec2 f = fract(q) - 0.5 - (vec2(h(solu + 3.1), h(solu + 5.7)) - 0.5) * 0.5;
    float t = fract(uAika * 1.25 + h(solu));
    rengas += (1.0 - smoothstep(0.0, 0.035, abs(length(f) - t * 0.42))) * (1.0 - t) * step(0.35, h(solu + 9.3));
  }
  vec3 c = uTaivas * (1.0 + 4.0 * fr) + uTaivas * rengas * 3.0;
  // at night the rings glitter in the colour of the lamps whose pool the puddle lies in
  vec3 valo = vec3(0.0);
  for (int j = 0; j < ${LAMPPUJA}; j++) {
    if (j >= uLamppuja) break;
    vec2 e = vW.xz - uValot[j].xz; float q = dot(e, e) / (uValot[j].w * uValot[j].w * 1.6);
    if (q < 1.0) valo += uVarit[j] * (1.0 - q);
  }
  c += valo * rengas * 0.2;
  gl_FragColor = vec4(c * a, a * 0.5);
}`,
    });
    this.latakot = new THREE.InstancedMesh(g, this.latakkoMat, LATAKOITA);
    this.latakot.count = 0; this.latakot.visible = false; this.latakot.frustumCulled = false; this.latakot.receiveShadow = false; this.latakot.renderOrder = 1;
    this.scene.add(this.latakot);
  }
  /** Paved ground (asphalt, stone, gravel) as a 1 m mask, drawn once from the ground triangles. */
  _paallyste() {
    const X0 = -360, Z0 = -380, W = 1160, H = 760;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 0.4;
    const v = new THREE.Vector3();
    for (const m of this.kartta.maaMeshit) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : pos.count;
      const ryhmat = Array.isArray(m.material) && m.geometry.groups.length ? m.geometry.groups : [{ start: 0, count: n, materialIndex: 0 }];
      for (const r of ryhmat) {
        if (!/Asfaltti|Betonikiveys|kiveys|Sora/i.test(mats[r.materialIndex]?.name || '')) continue;
        g.beginPath();
        for (let i = r.start; i < Math.min(n, r.start + r.count); i++) {
          v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrix);
          g[(i - r.start) % 3 ? 'lineTo' : 'moveTo'](v.x - X0, v.z - Z0);
          if ((i - r.start) % 3 === 2) g.closePath();
        }
        g.fill();
      }
    }
    const d = g.getImageData(0, 0, W, H).data;
    return (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i >= 0 && j >= 0 && i < W && j < H && d[(j * W + i) * 4 + 3] > 200; };
  }
  _sijoitaLatakot() {
    const paalla = this._paallyste();
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), ylos = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let k = 0; k < 60000 && n < LATAKOITA; k++) {
      const x = -330 + Math.random() * 1100, z = -350 + Math.random() * 700;
      if (!paalla(x, z) || !paalla(x + 0.8, z + 0.8) || this.kartta.taloKohdassa(x, z)) continue;
      const koko = 0.6 + Math.random() * Math.random() * 2.6;
      q.setFromAxisAngle(ylos, Math.random() * 6.283);
      this.latakot.setMatrixAt(n++, M.compose(v.set(x, 0.115, z), q, s.set(koko * (1 + Math.random()), 1, koko)));
    }
    this.latakot.count = n;
    this.latakot.instanceMatrix.needsUpdate = true;
    // lamp reflections belong on paving; on grass only a faint glint
    this.lamppuKerroin = this.yovalot?.paikat.map((p) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => paalla(p.x + a, p.z + b)) ? 1 : 0.2);
    this._sijoitettu = true;
  }
  _rakennaLoiskeet() {
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.loiske = new THREE.InstancedBufferAttribute(new Float32Array(LOISKEITA * 3), 3);   // x, z, phase
    for (let i = 0; i < LOISKEITA; i++) this.loiske.setXYZ(i, Math.random() * LOISKEALA, Math.random() * LOISKEALA, Math.random());
    g.setAttribute('aL', this.loiske); g.instanceCount = LOISKEITA;
    this.uKeskus = { value: new THREE.Vector2() }; this.uLoiske = { value: 1 };   // dimmer at night: no light to catch
    this.loiskeMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uAika: this.aika, uKeskus: this.uKeskus, uKirkkaus: this.uLoiske },
      vertexShader: `attribute vec3 aL; uniform float uAika; uniform vec2 uKeskus; varying vec2 vUv; varying float vT;
void main(){
  float t = fract(uAika * 1.9 + aL.z); float kierros = floor(uAika * 1.9 + aL.z);
  vec2 p = mod(aL.xy + kierros * vec2(37.7, 53.3) - uKeskus, ${LOISKEALA}.0) + uKeskus - ${LOISKEALA / 2}.0;
  vec3 w = vec3(p.x, 0.135, p.y) + position * (0.08 + t * 0.5);
  vUv = uv; vT = t;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
      fragmentShader: `uniform float uKirkkaus; varying vec2 vUv; varying float vT;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float a = smoothstep(0.62, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r)) * (1.0 - vT) * (1.0 - vT) * 0.46;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.72, 0.8, 0.9, a * uKirkkaus);
}`,
      transparent: true, depthWrite: false,
    }));
    this.loiskeMesh.frustumCulled = false; this.loiskeMesh.visible = false; this.loiskeMesh.renderOrder = 4;
    this.scene.add(this.loiskeMesh);
  }
  /** Night reflections: lamps share the colour buffer of the street lights (broken and flickering ones included). */
  liitaValot(yovalot) {
    this.yovalot = yovalot;
    const mat = heijastusMateriaali(this.aika);
    const n = yovalot.paikat.length;
    const paikka = new Float32Array(n * 3);
    yovalot.paikat.forEach((p, i) => paikka.set([p.x, 0.14, p.z], i * 3));
    const vari = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.lamppuVari = vari;
    this.lamppuHeijastus = heijastukset(n, new THREE.InstancedBufferAttribute(paikka, 3), vari, mat);
    // fires: updated every frame from the effect sources
    this.paloPaikka = new THREE.InstancedBufferAttribute(new Float32Array(PALOJA * 3), 3);
    this.paloVari = new THREE.InstancedBufferAttribute(new Float32Array(PALOJA * 3), 3);
    this.paloHeijastus = heijastukset(0, this.paloPaikka, this.paloVari, mat);
    this.scene.add(this.lamppuHeijastus, this.paloHeijastus);
    // night rain shows in the light: drops glittering under the nearest lamps
    const d = new Float32Array(LAMPPUJA * PISAROITA * 6);
    for (let k = 0, i = 0; k < LAMPPUJA; k++) for (let j = 0; j < PISAROITA; j++, i += 6) { const s = Math.random(); d.set([k, s, 0, k, s, 1], i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d, 3));
    this.lamppuSade = new THREE.LineSegments(g, lamppuSadeMateriaali(this.uLamput));
    this.lamppuSade.frustumCulled = false; this.lamppuSade.visible = false; this.lamppuSade.renderOrder = 15;
    this.lamppuSadeLamput = new Array(LAMPPUJA).fill(-1);   // slot -> lamp index (-1 = free); a slot = its own drops
    this._lokeroV = new Float32Array(LAMPPUJA);              // how far each slot's drops have faded in (0..1)
    this._lokeroPois = new Uint8Array(LAMPPUJA);             // 1 = its lamp dropped out of the nearest: fading away
    this._lamppuAj = 0; this._lamppuKaytossa = false;
    this.scene.add(this.lamppuSade);
  }
  /** Lamp i still burns (not shot out, fallen, collapsed or cut off) and hangs high enough to rain through. */
  _palaa(i) { return this.yovalot.palaa(i) && this.yovalot.lamput.instanceMatrix.array[i * 16 + 13] >= 0.5; }
  /** The lamps nearest to the view (150 m) that still burn, every 0.25 s. A lamp that stays among them keeps its slot,
   *  so its drops fall on undisturbed; only freed slots take the new ones, which fade in, and lamps that drop out fade
   *  away (re-sorting every slot by distance made the lamp rain jump about 4 times a second while the view panned). */
  _valitseLamput(kohde) {
    const P = this.yovalot.paikat, ia = this.yovalot.lamput.instanceMatrix.array, pd = this.kartta.pd?.valot || [];
    const ehdokkaat = [];
    for (let i = 0; i < P.length; i++) {
      const dx = P[i].x - kohde.x, dz = P[i].z - kohde.z, d2 = dx * dx + dz * dz;
      if (d2 <= 22500 && this._palaa(i)) ehdokkaat.push([d2, i]);
    }
    ehdokkaat.sort((a, b) => a[0] - b[0]);
    const lahimmat = new Set();   // nearest first
    for (let k = 0; k < Math.min(LAHIMMAT, ehdokkaat.length); k++) lahimmat.add(ehdokkaat[k][1]);
    const S = this.lamppuSadeLamput, v = this._lokeroV, pois = this._lokeroPois;
    for (let k = 0; k < LAMPPUJA; k++) if (S[k] >= 0) { pois[k] = lahimmat.delete(S[k]) ? 0 : 1; }
    for (const i of lahimmat) {   // a free slot, else one fading away that is already dim; else wait for the next round
      let k = S.indexOf(-1);
      if (k < 0) { let pv = 0.5; for (let j = 0; j < LAMPPUJA; j++) if (pois[j] && v[j] < pv) { pv = v[j]; k = j; } }
      if (k < 0) break;
      S[k] = i; v[k] = 0; pois[k] = 0;
      this.uLamput.uValot.value[k].set(P[i].x, ia[i * 16 + 13], P[i].z, (pd[i]?.sade_m || 8) * 0.8);
    }
  }
  _paivitaLamppuSade(dt, kohde, etaisyys, lampo) {
    const nakyy = !lampo && this.paalla && this.yo && etaisyys < 300 && this.viivat.geometry.drawRange.count !== 0 && !!this.yovalot;
    this.lamppuSade.visible = nakyy;
    const S = this.lamppuSadeLamput, v = this._lokeroV, pois = this._lokeroPois;
    if (!nakyy) {   // off: the next time the drops fade in afresh
      this.uLamppuja.value = 0; this._lamppuAj = 0;
      if (this._lamppuKaytossa) { this._lamppuKaytossa = false; S.fill(-1); v.fill(0); pois.fill(0); }
      return;
    }
    this._lamppuKaytossa = true;
    this._lamppuAj -= dt;
    if (this._lamppuAj <= 0) { this._lamppuAj = 0.25; this._valitseLamput(kohde); }
    // every frame: the lamp's own colour (a flickering lamp flickers its rain), times the slot's fade
    const ca = this.yovalot.lamput.instanceColor.array, V = this.uLamput.uVarit.value, askel = dt / 0.35;
    let n = 0;
    for (let k = 0; k < LAMPPUJA; k++) {
      const i = S[k];
      if (i >= 0 && !this._palaa(i)) S[k] = -1;   // shot out, fallen or cut: its rain goes with the light, at once
      else if (i >= 0) {
        v[k] = Math.min(1, Math.max(0, v[k] + (pois[k] ? -askel : askel)));
        if (pois[k] && v[k] <= 0) S[k] = -1;      // faded away
      }
      if (S[k] < 0) { v[k] = 0; V[k].set(0, 0, 0); continue; }
      const c = 0.55 * v[k];
      V[k].set(ca[i * 3] * c, ca[i * 3 + 1] * c, ca[i * 3 + 2] * c);
      n = k + 1;
    }
    this.uLamppuja.value = n;   // the puddles' rings look at the same slots
    this.lamppuSade.geometry.setDrawRange(0, n * PISAROITA * 2);
    this.uLamput.uTuuli.value.set(TUULI.x * 2.2 / NOPEUS, TUULI.z * 2.2 / NOPEUS);
  }
  aseta(paalla) {
    this.paalla = paalla; this.viivat.visible = paalla;
    this.latakot.visible = paalla; this.loiskeMesh.visible = paalla;
    if (paalla && !this._sijoitettu) this._sijoitaLatakot();
    this._kostuta();
  }
  /** Wet ground by surface and time of day: paving goes dark and glossy, gravel less so, grass and forest only darken
   *  (glossy turf mirrored the moon as a white sheet). At night the paving stays rougher too: the default camera looks
   *  west, straight at the low moon, and a smooth wet street turned into a white mirror. */
  _kostuta() {
    this._yoMarka = this.yo;
    for (const m of this.maa) {
      m.mat.roughness = m.kuiva; m.mat.color.copy(m.vari);
      const n = m.mat.name || '';
      if (!this.paalla || /Vesi/.test(n)) continue;
      if (/Asfaltti|kiveys|Laituri/i.test(n)) { m.mat.roughness = Math.min(m.kuiva, this.yo ? 0.68 : 0.36); m.mat.color.multiplyScalar(0.6); }
      else if (/Sora|Raide/.test(n)) { m.mat.roughness = Math.min(m.kuiva, this.yo ? 0.8 : 0.6); m.mat.color.multiplyScalar(0.72); }
      else { m.mat.roughness = Math.min(m.kuiva, 0.88); m.mat.color.multiplyScalar(0.86); }
    }
  }
  /** yo = night, ef = effects (fire sources), etaisyys = camera distance. */
  paivita(dt, kohde, ef = null, etaisyys = 0, sumuVari = null) {
    // the UAV's thermal camera sees heat, not light: no drops glittering in the lamps (cold water read as white specks),
    // no mirrored lamps or fires on the wet ground and no lamp-coloured rings in the puddles (uLamppuja 0)
    const lampo = lampokuvassa();
    if (this.lamppuHeijastus) { this.lamppuHeijastus.visible = this.paalla && this.yo && !lampo; this.paloHeijastus.visible = this.paalla && !lampo; }
    if (this.lamppuSade) this._paivitaLamppuSade(dt, kohde, etaisyys, lampo);
    if (!this.paalla) return;
    if (this.yo !== this._yoMarka) this._kostuta();   // main.js only sets sade.yo when the time of day changes
    this.aika.value += dt;
    // at night the rain shows where there is light: dim streaks and splash rings in the dark, the lamps' own drops
    this.viivat.material.color.setHex(this.yo ? 0x3c4553 : 0xa9bacb);
    this.uLoiske.value = this.yo ? 0.3 : 1;
    // the sky in the water: the haze colour by day, a faint cloud glow at night (not black)
    if (this.yo) this.uTaivas.value.setRGB(0.010, 0.011, 0.015);
    else if (sumuVari) this.uTaivas.value.copy(sumuVari).multiplyScalar(TAIVAS_PAIVA);
    this.uSumu.value = this.scene.fog?.density ?? 0;
    this.loiskeMesh.visible = etaisyys < 240;
    this.viivat.material.opacity = 0.6 * Math.max(0.4, Math.min(1, 90 / Math.max(1, etaisyys)));
    this.uKeskus.value.set(kohde.x, kohde.z);
    if (this.lamppuHeijastus?.visible) {
      const a = this.lamppuVari.array, b = this.yovalot.lamput.instanceColor.array;
      const kp = this.lamppuKerroin;
      for (let i = 0; i < a.length; i++) a[i] = b[i] * 0.15 * (kp ? kp[(i / 3) | 0] : 1);
      this.lamppuVari.needsUpdate = true;
    }
    if (this.paloHeijastus && ef) {
      let n = 0;
      const k = this.yo ? 1 : 0.35;
      for (const s of ef.lahteet) {
        if (s.laji !== 'palo' || n >= PALOJA) continue;
        const v = k * (0.6 + 0.25 * Math.sin(this.aika.value * 13 + s.x)) * Math.min(1.4, 0.4 + (s.teho ?? 1));
        this.paloPaikka.setXYZ(n, s.x, 0.14, s.z); this.paloVari.setXYZ(n, 1.1 * v, 0.42 * v, 0.08 * v); n++;
      }
      this.paloHeijastus.geometry.instanceCount = n;
      this.paloPaikka.needsUpdate = true; this.paloVari.needsUpdate = true;
    }
    const p = this.p, v = this.pos, wx = TUULI.x * 2.2, wz = TUULI.z * 2.2;
    const kx = kohde.x, kz = kohde.z, h = LAATIKKO / 2;
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      p[i3] += wx * dt; p[i3 + 1] -= NOPEUS * dt; p[i3 + 2] += wz * dt;
      if (p[i3 + 1] < 0) { p[i3 + 1] += KORKEUS; p[i3] = (Math.random() - 0.5) * LAATIKKO; p[i3 + 2] = (Math.random() - 0.5) * LAATIKKO; }
      // keep the box centred on the camera focus (wrap horizontally)
      let x = p[i3], z = p[i3 + 2];
      x = ((x - kx + h) % LAATIKKO + LAATIKKO) % LAATIKKO - h + kx; z = ((z - kz + h) % LAATIKKO + LAATIKKO) % LAATIKKO - h + kz;
      const i6 = i * 6, y = p[i3 + 1];
      v[i6] = x; v[i6 + 1] = y; v[i6 + 2] = z;
      v[i6 + 3] = x - wx / NOPEUS * PITUUS; v[i6 + 4] = y + PITUUS; v[i6 + 5] = z - wz / NOPEUS * PITUUS;
    }
    this.viivat.geometry.attributes.position.needsUpdate = true;
  }
}
