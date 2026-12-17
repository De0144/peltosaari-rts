// Vehicles of the city that come and go: the streets as polylines (from OSM, game coordinates x east, z south), box-and-
// wheel models with vertex colours, driving along a street, blinking light bars and what happens when one is hit.
// Visual only; used by virka.js (police, fire brigade, ambulance).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HEHKU } from './yovalot.js';
import { pyoreaLaatikko, kavenna } from './hahmot.js';

const R = Math.random, PI = Math.PI;
/** Each street runs from where one drives in from the city (first point) to its far end. */
export const KADUT = {
  otava: [[81, 420], [81, 341], [80, 332], [81, 315], [82, 286], [87, 211], [88, 174], [76, 152], [60, 144], [66, 47], [69, 4], [74, -78], [76, -112], [77, -137], [80, -193]],
  tellus: [[-290, -12], [-208, -10], [-189, -12], [-157, -10], [-132, -8], [-100, -6], [-60, -3], [-40, -1.5], [-20, -0.8], [0, -0.2], [23, 5], [40, 2], [69, 4], [130, 8], [221, 14]],
  jupiter: [[560, 4], [482, -8], [473, -16], [451, -27], [352, -33], [328, -38], [238, -44]],
  saturnus: [[372, 205], [312, 178], [306, 172], [284, 158], [223, 153], [178, 151], [118, 148], [89, 146], [76, 152]],
};

export function reitti(pisteet) {
  const s = [0];
  for (let i = 1; i < pisteet.length; i++) s.push(s[i - 1] + Math.hypot(pisteet[i][0] - pisteet[i - 1][0], pisteet[i][1] - pisteet[i - 1][1]));
  return {
    p: pisteet, s, pituus: s[s.length - 1],
    kohta(d, out) {
      let i = 1; const m = Math.max(0, Math.min(this.pituus, d));
      while (i < s.length - 1 && s[i] < m) i++;
      const a = pisteet[i - 1], b = pisteet[i], t = (m - s[i - 1]) / Math.max(1e-6, s[i] - s[i - 1]);
      out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; return out;
    },
    /** Distance along the street closest to (x, z), and how far off the street that is. */
    lahin(x, z) {
      let paras = 0, pd = Infinity;
      for (let d = 0; d <= this.pituus; d += 2) { const q = this.kohta(d, { x: 0, z: 0 }), e = Math.hypot(q.x - x, q.z - z); if (e < pd) { pd = e; paras = d; } }
      return { d: paras, etaisyys: pd };
    },
  };
}

const osa = (g, x, y, z, hex, rx = 0, ry = 0, rz = 0) => {
  const u = g.index ? g.toNonIndexed() : g;
  u.deleteAttribute('uv'); if (rx) u.rotateX(rx); if (ry) u.rotateY(ry); if (rz) u.rotateZ(rz); u.translate(x, y, z);
  const c = new THREE.Color(hex), n = u.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  u.setAttribute('color', new THREE.BufferAttribute(a, 3)); return u;
};
const L = (w, h, d, x, y, z, hex, rx) => osa(new THREE.BoxGeometry(w, h, d), x, y, z, hex, rx);
// rounded boxes (hahmosessio 17.12.: "vähemmän laatikkomaisiksi"); K = rounded + narrowing upwards (cabins, glass)
const RL = (w, h, d, x, y, z, hex, r = 0.15, rx = 0) => osa(pyoreaLaatikko(w, h, d, r), x, y, z, hex, rx);
const K = (w, h, d, x, y, z, hex, r, kap) => kavenna(RL(w, h, d, x, y, z, hex, r), ...kap);
// wheel + a dark wheel arch on the body side above it (hahmot 18.12.: "pyöränkaaret")
const rengas = (x, z, r = 0.38) => [osa(new THREE.CylinderGeometry(r, r, 0.28, 14), x, r, z, 0x101012, 0, 0, PI / 2), osa(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.3, 10), x, r, z, 0x8d9094, 0, 0, PI / 2),
  osa(new THREE.RingGeometry(r * 1.06, r * 1.32, 12, 1, 0, PI), Math.sign(x) * (Math.abs(x) + 0.155), r, z, 0x141416, 0, Math.sign(x) * PI / 2)];
const LASI = 0x17222c;

/** Models face +z. Returns { geo, leveys, pituus, korkeus, vilkut: [[x, y, z]], ajovalot }. */
export function malli(tyyppi) {
  const o = [];
  if (tyyppi === 'poliisi') {
    const kap = [1.2, 1.95, 0.13, 0.22, -0.45];   // the greenhouse narrows towards the roof
    o.push(RL(1.95, 0.7, 5.0, 0, 0.75, 0, 0xf1f3f4, 0.24), K(1.9, 0.85, 3.3, 0, 1.5, -0.45, 0xf1f3f4, 0.28, kap), K(1.93, 0.5, 2.9, 0, 1.6, -0.4, LASI, 0.2, kap), L(1.6, 0.55, 0.08, 0, 1.55, 1.05, LASI, -0.75),
      RL(1.97, 0.22, 4.4, 0, 0.92, -0.1, 0x123f9e, 0.08), RL(1.98, 0.1, 4.4, 0, 0.75, -0.1, 0xf2d21b, 0.04), RL(1.9, 0.2, 0.5, 0, 0.5, 2.45, 0x222427, 0.08), RL(1.9, 0.2, 0.3, 0, 0.5, -2.5, 0x222427, 0.08), RL(1.0, 0.1, 0.3, 0, 1.92, -0.3, 0x25272b, 0.04));
    for (const z of [1.65, -1.65]) o.push(...rengas(0.9, z), ...rengas(-0.9, z));
    return { geo: mergeGeometries(o), leveys: 2, pituus: 5, korkeus: 2.1, vilkut: [[-0.38, 2.1, -0.3], [0.38, 2.1, -0.3]] };
  }
  if (tyyppi === 'ambulanssi') {
    const kap = [1.5, 2.25, 0.08, 0.3, 1.45];
    o.push(RL(2.15, 2.0, 3.6, 0, 1.6, -0.9, 0xe8d21a, 0.2), RL(2.05, 0.9, 1.9, 0, 1.05, 1.85, 0xf3f4f2, 0.22), K(2.0, 0.75, 1.2, 0, 1.85, 1.45, 0xf3f4f2, 0.2, kap), K(2.03, 0.55, 0.9, 0, 1.85, 1.5, LASI, 0.16, kap), L(1.75, 0.6, 0.08, 0, 1.84, 1.95, LASI, -0.6),
      RL(2.17, 0.3, 3.62, 0, 1.45, -0.9, 0xc21f26, 0.06), RL(2.17, 0.14, 3.62, 0, 1.12, -0.9, 0x2a7d46, 0.05), L(2.19, 0.55, 0.14, 0, 2.05, -1.2, 0xc21f26), L(2.19, 0.14, 0.55, 0, 2.05, -1.2, 0xc21f26), RL(2.0, 0.22, 0.4, 0, 0.55, 2.82, 0x222427, 0.08));
    for (const z of [1.9, -1.9]) o.push(...rengas(0.98, z, 0.4), ...rengas(-0.98, z, 0.4));
    return { geo: mergeGeometries(o), leveys: 2.2, pituus: 5.7, korkeus: 2.7, vilkut: [[-0.75, 2.72, 0.75], [0.75, 2.72, 0.75], [0, 2.68, -2.6]] };
  }
  if (tyyppi === 'paloauto') {
    const P = 0xb3141a;
    const kap = [1.6, 2.7, 0.05, 0.12, 2.9];
    o.push(K(2.45, 1.9, 2.2, 0, 1.75, 2.9, P, 0.25, kap), K(2.48, 0.75, 1.5, 0, 2.2, 3.2, LASI, 0.16, kap), L(1.95, 0.68, 0.06, 0, 2.2, 3.92, LASI, -0.12), RL(2.45, 1.75, 5.4, 0, 1.68, -1.05, P, 0.14), RL(2.47, 0.18, 7.7, 0, 1.05, 0.15, 0xf0f0ea, 0.06),
      RL(2.3, 0.3, 0.4, 0, 0.65, 4.15, 0xc9ccd0, 0.1), RL(2.4, 0.3, 7.8, 0, 0.72, 0.1, 0x25272b, 0.1));
    for (let z = -3.2; z <= 1.0; z += 1.4) o.push(L(2.5, 1.15, 0.05, 0, 1.75, z, 0x8a0f14), L(2.52, 0.08, 1.1, 0, 2.05, z + 0.7, 0xc9ccd0));   // shutters
    for (const x of [-0.5, 0.5]) o.push(L(0.08, 0.1, 5.6, x, 2.82, -1.0, 0xc9ccd0));
    for (let z = -3.7; z < 1.7; z += 0.36) o.push(L(1.0, 0.05, 0.07, 0, 2.82, z, 0xc9ccd0));
    o.push(osa(new THREE.CylinderGeometry(0.09, 0.13, 0.7, 10), 0.6, 3.0, 1.45, 0xc9ccd0, 0.9));   // monitor
    for (const z of [2.9, -1.3, -2.8]) o.push(...rengas(1.1, z, 0.5), ...rengas(-1.1, z, 0.5));
    return { geo: mergeGeometries(o), leveys: 2.5, pituus: 8.3, korkeus: 3.1, vilkut: [[-0.85, 2.8, 3.2], [0.85, 2.8, 3.2], [0, 2.65, -3.75]] };
  }
  // the bus
  o.push(L(2.55, 0.9, 11.6, 0, 0.95, 0, 0x1d5f9c), L(2.55, 0.35, 11.6, 0, 1.55, 0, 0xeef0ee), L(2.5, 1.15, 11.5, 0, 2.3, 0, LASI), L(2.55, 0.35, 11.6, 0, 3.05, 0, 0xeef0ee), L(2.3, 0.22, 9, 0, 3.3, -0.6, 0x9da2a4),
    L(1.9, 0.28, 0.06, 0, 3.02, 5.82, 0x101418), L(1.2, 0.14, 0.03, 0, 3.02, 5.86, 0xffa51e), L(2.57, 0.1, 11.62, 0, 1.36, 0, 0xf2b21b));
  for (let z = -5.6; z <= 5.7; z += 1.6) o.push(L(2.56, 1.2, 0.09, 0, 2.3, z, 0xeef0ee));
  for (const z of [4.7, 0.2]) o.push(L(0.06, 2.35, 1.2, -1.29, 1.65, z, 0x10161c), L(0.07, 2.35, 0.05, -1.3, 1.65, z, 0xc9ccd0));   // doors on the kerb side
  for (const z of [3.7, -3.6]) o.push(...rengas(1.15, z, 0.5), ...rengas(-1.15, z, 0.5));
  return { geo: mergeGeometries(o), leveys: 2.6, pituus: 11.7, korkeus: 3.4, vilkut: [] };
}

const hehku = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
export const hehkuKuva = hehku;
export const lammikko = (scene, koko, vari) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(koko, koko), new THREE.MeshBasicMaterial({ map: hehku, color: new THREE.Color(...vari), transparent: true, depthWrite: false, ...HEHKU }));
  m.rotation.x = -PI / 2; m.position.y = 0.14; m.renderOrder = 3; m.visible = false; scene.add(m); return m;
};

export class Ajoneuvo {
  constructor(scene, tyyppi, r, { vx = 0, maksimi = 14, sivu = 1.6 } = {}) {
    const m = malli(tyyppi);
    Object.assign(this, { scene, tyyppi, r, m, maksimi, sivu, d: vx, v: 0, maali: r.pituus, x: 0, z: 0, suunta: 0, t: R() * 9, rikki: false, poikki: 0, ympari: 0 });
    this.ryhma = new THREE.Group(); scene.add(this.ryhma);
    this.runko = new THREE.Mesh(m.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.08 }));
    this.runko.castShadow = true; this.runko.receiveShadow = true; this.ryhma.add(this.runko);
    this.vilkut = m.vilkut.map(([x, y, z]) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.3, 1) }));
      l.position.set(x, y, z); this.ryhma.add(l);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehku, color: new THREE.Color(0.4, 0.9, 3), transparent: true, depthWrite: false, ...HEHKU }));
      s.position.set(x, y + 0.1, z); s.scale.set(2.2, 2.2, 1); this.ryhma.add(s); return { l, s };
    });
    this.ajovalot = [-0.6, 0.6].map((x) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehku, color: new THREE.Color(2.4, 2.2, 1.7), transparent: true, depthWrite: false, ...HEHKU }));
      s.position.set(x, 0.85, m.pituus / 2 + 0.05); s.scale.set(0.8, 0.8, 1); this.ryhma.add(s); return s;
    });
    this.sininen = m.vilkut.length ? lammikko(scene, 13, [0.08, 0.2, 0.9]) : null;
    this._a = { x: 0, z: 0 }; this._b = { x: 0, z: 0 };
    this.paivita(0, false);
  }
  get perilla() { return Math.abs(this.maali - this.d) < 0.3 && Math.abs(this.v) < 0.3; }
  /** Point in the vehicle's own frame -> world. */
  maailmaan(x, z) { const s = Math.sin(this.suunta), c = Math.cos(this.suunta); return { x: this.x + x * c + z * s, z: this.z - x * s + z * c }; }
  riko(ef) {
    if (this.rikki) return;
    this.rikki = true; this.v = 0; this.maali = this.d;
    this.runko.material.color.setRGB(0.07, 0.06, 0.055); this.runko.material.roughness = 0.95;
    this.ryhma.position.y = -0.12; this.ryhma.rotation.z = (R() - 0.5) * 0.12;
    ef?.lahde({ laji: 'palo', x: this.x, y: 1.2, z: this.z, sade: 1.8, teho: 0.85, kesto: 60 + R() * 40 });
  }
  paivita(dt, yo) {
    if (dt && !this.rikki) {
      const ero = this.maali - this.d, suunta = Math.sign(ero) || 1;
      // going back the way it came: first turn round on the spot
      const kaanto = (ero < -1 ? PI : ero > 1 ? 0 : this.ympari) - this.ympari;
      this.ympari += Math.max(-1.1 * dt, Math.min(1.1 * dt, kaanto));
      const tavoite = Math.abs(kaanto) > 0.15 ? 0 : suunta * Math.min(this.maksimi, Math.sqrt(2 * 3.5 * Math.abs(ero)));
      this.v += Math.max(-6 * dt, Math.min(4 * dt, tavoite - this.v));
      this.d += this.v * dt;
      this.t += dt;
    }
    const a = this.r.kohta(this.d, this._a), b = this.r.kohta(Math.min(this.r.pituus, this.d + 3), this._b);
    let dx = b.x - a.x, dz = b.z - a.z;
    if (Math.hypot(dx, dz) < 0.5) { const c = this.r.kohta(this.d - 3, this._b); dx = a.x - c.x; dz = a.z - c.z; }
    const k = Math.atan2(dx, dz);
    this.suunta = k + this.poikki + this.ympari;
    // keep to the right-hand side of the street, whichever way it is going
    const sivu = this.sivu * Math.cos(this.ympari);
    this.x = a.x - Math.cos(k) * sivu; this.z = a.z + Math.sin(k) * sivu;
    if (!this.rikki) this.ryhma.rotation.y = this.suunta;
    this.ryhma.position.x = this.x; this.ryhma.position.z = this.z;
    const vaihe = Math.floor(this.t * 7);
    this.vilkut.forEach((u, i) => {
      const paalla = !this.rikki && (vaihe + i) % 2 === 0;
      u.l.material.color.setRGB(paalla ? 0.6 : 0.03, paalla ? 1.6 : 0.05, paalla ? 8 : 0.25); u.s.visible = paalla;
    });
    for (const s of this.ajovalot) s.visible = yo && !this.rikki;
    if (this.sininen) {
      this.sininen.visible = !this.rikki && (yo || this.t % 1 < 0.6) && vaihe % 2 === 0;
      this.sininen.material.opacity = yo ? 1 : 0.45;
      this.sininen.position.set(this.x, 0.14, this.z);
    }
  }
  nayta(n) { this.ryhma.visible = n; if (this.sininen && !n) this.sininen.visible = false; }
  poista() { this.scene.remove(this.ryhma); if (this.sininen) this.scene.remove(this.sininen); }
}
