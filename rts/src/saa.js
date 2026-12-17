// Rain (U toggles): streaks falling around the camera focus (one LineSegments, positions updated on the CPU), slanted by
// the wind, wet ground (darker, smoother), puddles on the streets that mirror the sky, splash rings, and at night the
// long reflections of street lamps and fires on the wet asphalt. Visual only.
import * as THREE from 'three';
import { HEHKU } from './yovalot.js';
import { TUULI } from './efektit.js';

const N = 4500, LAATIKKO = 190, KORKEUS = 70, PITUUS = 2.3, NOPEUS = 22;
const LATAKOITA = 1800, LOISKEITA = 420, LOISKEALA = 90, PALOJA = 40;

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
  float sarot = 0.08 + 1.35 * n * n;
  float a = exp(-vUv.x * vUv.x * 4.0) * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y)) * sarot;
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
    this.latakkoMat = new THREE.MeshStandardMaterial({ color: 0x0e1216, roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    this.latakot = new THREE.InstancedMesh(g, this.latakkoMat, LATAKOITA);
    this.latakot.count = 0; this.latakot.visible = false; this.latakot.frustumCulled = false; this.latakot.receiveShadow = true; this.latakot.renderOrder = 1;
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
    this.uKeskus = { value: new THREE.Vector2() };
    this.loiskeMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uAika: this.aika, uKeskus: this.uKeskus },
      vertexShader: `attribute vec3 aL; uniform float uAika; uniform vec2 uKeskus; varying vec2 vUv; varying float vT;
void main(){
  float t = fract(uAika * 1.9 + aL.z); float kierros = floor(uAika * 1.9 + aL.z);
  vec2 p = mod(aL.xy + kierros * vec2(37.7, 53.3) - uKeskus, ${LOISKEALA}.0) + uKeskus - ${LOISKEALA / 2}.0;
  vec3 w = vec3(p.x, 0.135, p.y) + position * (0.08 + t * 0.5);
  vUv = uv; vT = t;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
      fragmentShader: `varying vec2 vUv; varying float vT;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float a = smoothstep(0.62, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r)) * (1.0 - vT) * (1.0 - vT) * 0.46;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.72, 0.8, 0.9, a);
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
  }
  aseta(paalla) {
    this.paalla = paalla; this.viivat.visible = paalla;
    this.latakot.visible = paalla; this.loiskeMesh.visible = paalla;
    if (paalla && !this._sijoitettu) this._sijoitaLatakot();
    for (const m of this.maa) {
      m.mat.roughness = paalla ? Math.min(m.kuiva, 0.38) : m.kuiva;
      m.mat.color.copy(m.vari); if (paalla) m.mat.color.multiplyScalar(0.72);
    }
  }
  /** yo = night, ef = effects (fire sources), etaisyys = camera distance. */
  paivita(dt, kohde, ef = null, etaisyys = 0, sumuVari = null) {
    if (this.lamppuHeijastus) { this.lamppuHeijastus.visible = this.paalla && this.yo; this.paloHeijastus.visible = this.paalla; }
    if (!this.paalla) return;
    this.aika.value += dt;
    if (sumuVari) this.latakkoMat.emissive.copy(sumuVari).multiplyScalar(0.16);   // the sky in the water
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
