// Weapon lights at night (#17): a narrow additive cone from the muzzle of every man whose squad has its lights on
// (peli sets s.valoPaalla), a pale patch where the beam meets the ground or a wall, and a hard bright lens that
// blooms. Clear night air shows the beam only faintly; inside smoke (smoke screens, fires, fresh dust) it lights up
// as a solid shaft. No real lights: three instanced meshes.
import * as THREE from 'three';
import { HEHKU } from './yovalot.js';
import { ASEVALO } from './saannot.js';

const MAX = 260, SAVUJA = 14;
const KULMA = 0.072;   // drawn half-angle (rad): tighter than the cone that counts in the rules, a hot core

function lasiTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.65, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Keilat {
  constructor(scene) {
    // cone along +Z, apex at the origin, base radius 1 at z = 1
    const kg = new THREE.ConeGeometry(1, 1, 24, 6, true); kg.translate(0, -0.5, 0); kg.rotateX(-Math.PI / 2);
    this.u = {
      uVari: { value: new THREE.Color(0.72, 0.84, 1.0) }, uUsva: { value: 0.05 }, uSavuja: { value: 0 },
      uSavut: { value: Array.from({ length: SAVUJA }, () => new THREE.Vector4(0, -999, 0, 1)) },
    };
    const km = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...HEHKU,
      vertexShader: `
attribute float aTeho;
varying float vPitkin; varying vec3 vMaailma; varying vec3 vN; varying float vTeho;
void main() {
  vPitkin = position.z; vTeho = aTeho;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vMaailma = w.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(position.xy, 0.0001));   // radial: enough for the edge fade
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `
uniform vec3 uVari; uniform float uUsva; uniform int uSavuja; uniform vec4 uSavut[${SAVUJA}];
varying float vPitkin; varying vec3 vMaailma; varying vec3 vN; varying float vTeho;
void main() {
  vec3 V = normalize(cameraPosition - vMaailma);
  float lapi = pow(abs(dot(normalize(vN), V)), 1.7);            // thick through the middle, nothing at the silhouette
  float pit = pow(1.0 - vPitkin, 1.25) * smoothstep(0.0, 0.03, vPitkin) * (1.0 + 2.5 * exp(-vPitkin * 14.0));
  float savu = 0.0;
  for (int i = 0; i < ${SAVUJA}; i++) {
    if (i >= uSavuja) break;
    vec4 s = uSavut[i];
    savu += 1.0 - smoothstep(0.45, 1.0, length((vMaailma - s.xyz) * vec3(1.0, 1.6, 1.0)) / s.w);
  }
  // smoke scatters the light: the shaft turns solid, with slow rolling density
  float vyory = 0.75 + 0.25 * sin(vMaailma.x * 0.9 + vMaailma.y * 1.7) * sin(vMaailma.z * 1.1 - vMaailma.y * 0.8);
  float a = vTeho * lapi * (pit * uUsva + min(savu, 1.3) * vyory * (0.25 + 0.75 * pit) * 0.12);
  gl_FragColor = vec4(uVari, a);
}`,
    });
    this.kartiot = new THREE.InstancedMesh(kg, km, MAX);
    this.teho = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    kg.setAttribute('aTeho', this.teho);
    const tex = lasiTex();
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.laikat = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, ...HEHKU }), MAX);
    // camera-facing: the lens at the muzzle and the spot on a wall
    this.lasit = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, fog: false, ...HEHKU }), MAX * 2);
    for (const m of [this.kartiot, this.laikat, this.lasit]) { m.count = 0; m.frustumCulled = false; m.visible = false; m.renderOrder = 12; scene.add(m); }
    this.laikat.renderOrder = 2;
    this.laikat.setColorAt(0, new THREE.Color()); this.lasit.setColorAt(0, new THREE.Color());
    this._M = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._kierros = 0;
  }

  /** sotilaat = peli.sotilaat, nakyvissa(s) = may the player see him, aika = game clock. */
  paivita(sotilaat, nakyvissa, aika) {
    const P = window.PELTOSAARI, peli = P?.peli;
    if (!peli?.yo) { if (this.kartiot.visible) for (const m of [this.kartiot, this.laikat, this.lasit]) { m.visible = false; m.count = 0; } return; }
    const kamera = P.kamera, kartta = P.kartta, kohde = P.rtsk?.kohde;
    // smoke the beams can light up: smoke screens, fires and smouldering sources nearest to the view
    const savut = [];
    for (const s of peli.savut) savut.push([s.x, 2.6, s.z, s.r * 1.25]);
    for (const s of P.ef.lahteet) {
      if (s.laji === 'palo') savut.push([s.x, s.y + 4.5, s.z, 5 + (s.sade || 1) * 3.5]);
      else if (s.laji === 'savu' || s.laji === 'kytee') savut.push([s.x, s.y + 3, s.z, 4.5 + (s.sade || 1) * 2.5]);
    }
    if (kohde && savut.length > SAVUJA) savut.sort((a, b) => Math.hypot(a[0] - kohde.x, a[2] - kohde.z) - Math.hypot(b[0] - kohde.x, b[2] - kohde.z));
    const ns = Math.min(SAVUJA, savut.length);
    for (let i = 0; i < ns; i++) this.u.uSavut.value[i].set(...savut[i]);
    this.u.uSavuja.value = ns;
    this.u.uUsva.value = P.sade?.paalla ? 0.11 : 0.05;   // rain: every beam is a shaft of drops
    this._kierros++;
    let n = 0, nl = 0, ng = 0;
    for (const s of sotilaat) {
      if (!s.valoPaalla || s.tila !== 'ok' || s.talo || n >= MAX || !nakyvissa(s)) continue;
      const maassa = s.asento === 'maassa', kyykky = s.asento === 'kyykky';
      const askel = s.liikkuu ? aika * (s.juoksee ? 11 : 7) + s.vaihe : 0;
      // the light follows the rifle: steady when aiming, swinging with the stride on the move
      const tahtaa = s.kohde && s.kohdeNakyy && !(s.liikkuu && s.juoksee);
      const kierto = s.suunta + Math.sin(aika * 1.3 + s.vaihe) * 0.03 + (s.liikkuu && !tahtaa ? Math.sin(askel) * 0.09 : 0);
      const my = s.y + (maassa ? 0.25 : kyykky ? 1.0 : tahtaa ? 1.44 : 1.3);
      let nousu = maassa ? 0.01 : tahtaa ? Math.atan2((s.kohde.y ?? 0) + 1.0 - my, Math.max(3, Math.hypot(s.kohde.x - s.x, s.kohde.z - s.z))) : -0.075;
      nousu += Math.sin(aika * 1.7 + s.vaihe * 2) * 0.012 + (s.liikkuu && !tahtaa ? Math.cos(askel * 2) * 0.03 : 0);
      const cp = Math.cos(nousu), dx = Math.sin(kierto) * cp, dy = Math.sin(nousu), dz = Math.cos(kierto) * cp;
      const et = maassa ? 1.25 : 0.82;
      const mx = s.x + Math.sin(s.suunta) * et, mz = s.z + Math.cos(s.suunta) * et;
      // how far before a wall or the ground stops it (ray every 6th frame per man, staggered)
      if (s._keilaL === undefined || (this._kierros + s.id) % 6 === 0) {
        const L0 = ASEVALO.nakyva;
        const o = kartta.osuma(mx, my, mz, mx + dx * L0, my + dy * L0, mz + dz * L0, null, true);
        s._keilaL = o ? Math.max(1.5, o.etaisyys) : L0; s._keilaSeina = !!o;
      }
      let L = s._keilaL, seina = s._keilaSeina;
      const maahan = dy < -0.004 ? (my - s.y - 0.06) / -dy : 1e9;
      if (maahan < L) { L = maahan; seina = false; }
      const sytty = Math.min(1, (aika - (s._valoAlku ?? (s._valoAlku = aika))) / 0.12);
      const teho = sytty * (0.92 + 0.08 * Math.sin(aika * 31 + s.vaihe));
      // cone: always drawn to full length (it fades by itself), cut only by a wall close by
      const Lk = seina ? L : ASEVALO.nakyva, Rk = Lk * Math.tan(KULMA);
      this._e.set(-nousu, kierto, 0); this._q.setFromEuler(this._e);
      this._M.compose(this._p.set(mx, my, mz), this._q, this._s.set(Rk, Rk, Lk));
      this.kartiot.setMatrixAt(n, this._M); this.teho.array[n] = teho; n++;
      // the patch on the ground (stretched along the beam) or on the wall
      const hav = Math.max(0, 1 - L / (ASEVALO.nakyva * 0.9));
      if (hav > 0.02) {
        const lev = Math.max(0.7, L * Math.tan(KULMA) * 3.2), v = teho * (0.1 + 0.42 * hav);
        if (seina) {
          this._M.compose(this._p.set(mx + dx * (L - 0.15), my + dy * (L - 0.15), mz + dz * (L - 0.15)), kamera.quaternion, this._s.set(lev * 1.15, lev * 1.15, 1));
          this.lasit.setMatrixAt(ng, this._M); this.lasit.setColorAt(ng, this._c.setRGB(0.62 * v, 0.72 * v, 0.9 * v)); ng++;
        } else {
          this._e.set(0, kierto, 0); this._q.setFromEuler(this._e);
          this._M.compose(this._p.set(mx + dx * L, s.y + 0.1, mz + dz * L), this._q, this._s.set(lev, 1, lev * Math.min(3, 0.3 / Math.max(0.05, -dy))));
          this.laikat.setMatrixAt(nl, this._M); this.laikat.setColorAt(nl, this._c.setRGB(0.6 * v, 0.7 * v, 0.88 * v)); nl++;
        }
      }
      // the lens: a small point at the muzzle that only flares (and blooms) when the light points at the camera
      const cx = kamera.position.x - mx, cy = kamera.position.y - my, cz = kamera.position.z - mz;
      const cl = Math.hypot(cx, cy, cz) || 1;
      const f = Math.max(0, (dx * cx + dy * cy + dz * cz) / cl), lk = 0.2 + 0.45 * f * f * f, lv = teho * (0.18 + 0.82 * f * f);
      this._M.compose(this._p.set(mx, my, mz), kamera.quaternion, this._s.set(lk, lk, 1));
      this.lasit.setMatrixAt(ng, this._M); this.lasit.setColorAt(ng, this._c.setRGB(4.2 * lv, 5.1 * lv, 6.6 * lv)); ng++;
    }
    for (const s of sotilaat) if (!s.valoPaalla && s._valoAlku !== undefined) s._valoAlku = undefined;
    this.kartiot.count = n; this.laikat.count = nl; this.lasit.count = ng;
    this.kartiot.visible = n > 0; this.laikat.visible = nl > 0; this.lasit.visible = ng > 0;
    if (!n) return;
    this.kartiot.instanceMatrix.needsUpdate = true; this.teho.needsUpdate = true;
    this.laikat.instanceMatrix.needsUpdate = true; this.laikat.instanceColor.needsUpdate = true;
    this.lasit.instanceMatrix.needsUpdate = true; this.lasit.instanceColor.needsUpdate = true;
  }
}
