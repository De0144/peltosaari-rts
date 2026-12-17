// Substations (#8): five small transformer kiosks on the courtyards, each feeding the street lamps and lit windows of
// its own sector. Blow one up: blue arcs crawl over it, the sector goes dark in a wave spreading out from the kiosk.
// The third one overloads the rest and the whole district goes black. Night vision follows (peli.valaistu asks
// yovalot.palaa), so a dark sector is a corridor for sneaking - for both sides.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MUUNTAMO } from './saannot.js';
import { HEHKU } from './yovalot.js';

const KPL = 5;
const SININEN = [0.22, 0.45, 1.5];
const R = Math.random;

function laatikko(w, h, d, x, y, z, vari) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const n = g.attributes.position.count, c = new Float32Array(n * 3), v = new THREE.Color(vari);
  for (let i = 0; i < n; i++) { c[i * 3] = v.r; c[i * 3 + 1] = v.g; c[i * 3 + 2] = v.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/** A 1970s concrete kiosk: plinth, pebble-dash body, felt roof slab, grey-green steel doors, louvre, warning sign. */
function kioski() {
  const osat = [
    laatikko(3.3, 0.22, 2.5, 0, 0.11, 0, 0x4a4946),
    laatikko(3.0, 2.2, 2.2, 0, 1.3, 0, 0x8b8880),
    laatikko(3.5, 0.16, 2.7, 0, 2.48, 0, 0x34363a),
    laatikko(0.92, 1.85, 0.06, -0.49, 1.2, 1.12, 0x44564c),
    laatikko(0.92, 1.85, 0.06, 0.49, 1.2, 1.12, 0x415248),
    laatikko(0.05, 1.85, 0.07, 0, 1.2, 1.13, 0x222a26),
    laatikko(0.9, 0.42, 0.06, 0.7, 1.95, -1.12, 0x2a2c2e),
    laatikko(0.9, 0.42, 0.06, -0.7, 1.95, -1.12, 0x2a2c2e),
    laatikko(0.26, 0.26, 0.03, -0.49, 1.55, 1.16, 0xe6b800),
    laatikko(0.06, 0.16, 0.035, -0.49, 1.55, 1.165, 0x16140c),
  ];
  return mergeGeometries(osat);
}

export class Muuntamot {
  constructor(scene, kartta, yovalot) {
    this.yv = yovalot; this.k = kartta;
    this.lista = []; this.tuhotut = 0; this.ketju = false;
    const lamput = yovalot.paikat;
    if (!lamput.length) return;
    // k-means over the lamps (farthest-point seeding, deterministic) -> five sectors
    const kesk = [{ x: lamput[0].x, z: lamput[0].z }];
    while (kesk.length < KPL) {
      let paras = null, pd = -1;
      for (const p of lamput) { let d = 1e9; for (const c of kesk) d = Math.min(d, Math.hypot(p.x - c.x, p.z - c.z)); if (d > pd) { pd = d; paras = p; } }
      kesk.push({ x: paras.x, z: paras.z });
    }
    const lahin = (x, z, joukko) => { let b = 0, bd = 1e9; joukko.forEach((c, i) => { const d = Math.hypot(x - c.x, z - c.z); if (d < bd) { bd = d; b = i; } }); return b; };
    for (let kierros = 0; kierros < 8; kierros++) {
      const s = kesk.map(() => ({ x: 0, z: 0, n: 0 }));
      for (const p of lamput) { const q = s[lahin(p.x, p.z, kesk)]; q.x += p.x; q.z += p.z; q.n++; }
      s.forEach((q, i) => { if (q.n) { kesk[i].x = q.x / q.n; kesk[i].z = q.z / q.n; } });
    }
    // a free spot on a courtyard near each centre: off the buildings and props, on grass or gravel if there is any
    const talot = kartta.taloLista;
    const taloEt = (x, z) => { let d = 1e9, t = null; for (const q of talot) { const b = q.bbox, e = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); if (e < d) { d = e; t = q; } } return { d, t }; };
    const esteet = kartta.tuhottavat || [];
    for (const c of kesk) {
      const ehd = [];
      for (let r = 0; r <= 64; r += 4) for (let a = 0; a < (r ? 14 : 1); a++) {
        const x = c.x + Math.cos(a / 14 * 6.283 + r) * r, z = c.z + Math.sin(a / 14 * 6.283 + r) * r;
        const { d, t } = taloEt(x, z);
        if (d < 3.5 || d > 22) continue;
        if (esteet.some((e) => Math.abs(e.x - x) < 5.5 && Math.abs(e.z - z) < 5.5)) continue;   // clear of tree crowns and cars
        if (lamput.some((p) => Math.abs(p.x - x) < 2.5 && Math.abs(p.z - z) < 2.5)) continue;
        ehd.push({ x, z, r, t });
      }
      let p = null;
      for (const e of ehd) { const pinta = kartta.pinta(e.x, e.z); if (pinta === 'nurmi' || pinta === 'sora') { p = e; break; } }
      p ||= ehd.find((e) => kartta.pinta(e.x, e.z) !== 'vesi') || { x: c.x, z: c.z, t: taloEt(c.x, c.z).t };
      const kulma = p.t ? Math.round(Math.atan2(p.t.x - p.x, p.t.z - p.z) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI : 0;   // back to the nearest house
      this.lista.push({ i: this.lista.length, x: p.x, z: p.z, y: kartta.korkeus?.(p.x, p.z) || 0, kulma, hp: MUUNTAMO.hp, tuhottu: false, kaari: 0, aj: 0, lamput: [], talot: [], nimi: p.t ? (p.t.nimi || p.t.id) : `sektori ${this.lista.length + 1}` });
    }
    lamput.forEach((p, i) => this.lista[lahin(p.x, p.z, this.lista)].lamput.push(i));
    for (const t of talot) this.lista[lahin(t.x, t.z, this.lista)].talot.push(t);
    // one mesh for all five (vertex colours; a destroyed kiosk is charred by darkening its vertices)
    const geot = this.lista.map((m) => { const g = kioski(); g.rotateY(m.kulma); g.translate(m.x, m.y, m.z); return g; });
    this.osa = geot[0].attributes.position.count;
    this.mesh = new THREE.Mesh(mergeGeometries(geot), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.05 }));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // small green pilot lamp over the doors: findable at night, dies with the kiosk
    this.merkit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), KPL);
    const M = new THREE.Matrix4();
    this.lista.forEach((m, i) => {
      M.makeTranslation(m.x + Math.sin(m.kulma) * 1.2, m.y + 2.3, m.z + Math.cos(m.kulma) * 1.2); this.merkit.setMatrixAt(i, M);
      this.merkit.setColorAt(i, new THREE.Color(0.3, 3.2, 0.9));
    });
    this.merkit.frustumCulled = false; scene.add(this.merkit);
    // arcs: thin HDR boxes between jittered points, rebuilt every few frames
    this.kaaret = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, ...HEHKU }), 220);
    this.kaaret.count = 0; this.kaaret.frustumCulled = false; this.kaaret.renderOrder = 14; this.kaaret.setColorAt(0, new THREE.Color());
    scene.add(this.kaaret);
    this._M = M; this._q = new THREE.Quaternion(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._s = new THREE.Vector3(); this._z = new THREE.Vector3(0, 0, 1); this._c = new THREE.Color();
  }

  /** The kiosks block the walk grid (soldiers go round them, and the cells next to them count as cover). Once. */
  _esteiksi(navi) {
    this._navi = navi;
    for (const m of this.lista) {
      const c = Math.cos(m.kulma), s = Math.sin(m.kulma), hx = 1.75 + 0.35, hz = 1.35 + 0.35;
      for (let dz = -3; dz <= 3; dz += 0.5) for (let dx = -3; dx <= 3; dx += 0.5) {
        const u = dx * c - dz * s, v = dx * s + dz * c;   // into the kiosk's own frame
        if (Math.abs(u) > hx || Math.abs(v) > hz) continue;
        const i = navi.solu(m.x + dx, m.z + dz);
        if (i >= 0) navi.kulku[i] = 0;
      }
    }
    navi._etaisyydet();
  }
  /** Nearest living kiosk within r of (x, z), or null (the HUD and the AI can ask). */
  lahin(x, z, r = 1e9) { let b = null; for (const m of this.lista) { const d = Math.hypot(m.x - x, m.z - z); if (!m.tuhottu && d < r) { r = d; b = m; } } return b; }

  /** A blast at (x, y, z) with the RAJAHTEET entry R (called from peli._rajahdaSisus). */
  isku(x, y, z, Rj, peli) {
    if (!Rj || y > 9) return;
    for (const m of this.lista) {
      if (m.tuhottu) continue;
      const d = Math.hypot(m.x - x, m.z - z), r = (Rj.sade || 5) * 0.7 + 2.2;
      if (d > r) continue;
      m.hp -= (Rj.talo ?? 100) * Math.min(1, 1.25 * (1 - d / r));
      if (m.hp <= 0) this.tuhoa(m, peli);
      else {   // hit but holding: a spit of sparks and the whole sector stutters
        m.kaari = Math.max(m.kaari, 0.35);
        for (const i of m.lamput) if (R() < 0.6 && !this.yv.sammuneet.has(i)) this.yv.valkkyy.set(i, 0.3 + R() * 0.9);
      }
    }
  }

  tuhoa(m, peli, ylikuorma = false) {
    if (m.tuhottu) return;
    m.tuhottu = true; m.hp = 0; m.kaari = ylikuorma ? 1.5 : 3.4; this.tuhotut++;
    // charred shell
    const c = this.mesh.geometry.attributes.color;
    for (let i = m.i * this.osa; i < (m.i + 1) * this.osa; i++) { const k = ylikuorma ? 0.5 : 0.16 + R() * 0.12; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    c.needsUpdate = true;
    this.merkit.setColorAt(m.i, this._c.setRGB(0, 0, 0)); this.merkit.instanceColor.needsUpdate = true;
    this.yv.sahkokatko(m.lamput, m.talot, m.x, m.z);
    for (const f of this.kuuntelijat) f(m);
    const ef = this.yv.ef;
    if (ef) {
      ef.valo(m.x, m.y + 2, m.z, 9000, 0.4, 0x5f92ff, false);
      if (!ylikuorma) {
        ef.lahde({ laji: 'palo', x: m.x, y: m.y + 1.6, z: m.z, sade: 0.7, teho: 0.8, kesto: 75 });
        ef.lahde({ laji: 'savu', x: m.x, y: m.y + 2.4, z: m.z, sade: 0.9, teho: 0.7, kesto: 150 });
      }
    }
    this.yv.valahdys(m.x, m.z, 48, 0.45, 0.9, SININEN);
    peli?.aani?.isku?.('muuntamo', m.x, m.z, { voima: ylikuorma ? 0.6 : 1 });
    if (this.ketju) return;
    if (this.tuhotut >= MUUNTAMO.ketju) {
      // the grid cannot carry the load: the rest trip one after another and the whole district goes dark
      this.ketju = true;
      const loput = this.lista.filter((q) => !q.tuhottu).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z));
      loput.forEach((q, k) => { q.ketjuAj = 2.4 + k * 1.7; q._peli = peli; });
      peli?.viesti?.('SÄHKÖT POIKKI: koko Peltosaari pimenee', null, { x: m.x, z: m.z, ping: true, halytys: true });
      peli?.aani?.isku?.('muuntamo_ketju', m.x, m.z, {});
    } else peli?.viesti?.(`Muuntamo tuhottu: ${m.nimi} ja lähikorttelit pimenivät (${this.tuhotut}/${MUUNTAMO.ketju})`, null, { x: m.x, z: m.z, ping: true });
  }
  kuuntelijat = [];   // (muuntamo) => void: neon signs and other powered things can hook in

  _salama(m, n, pituus) {
    // n jagged bolts from the kiosk: to the ground around it, along its walls, a few straight up
    for (let b = 0; b < n; b++) {
      const a0 = R() * 6.283, ylos = R() < 0.3;
      const ax = m.x + Math.cos(a0) * 1.3, az = m.z + Math.sin(a0) * 1.0, ay = m.y + 0.6 + R() * 2.0;
      const a1 = a0 + (R() - 0.5) * 1.6, l = pituus * (0.5 + R() * 0.7);
      const bx = ylos ? ax + (R() - 0.5) * 2 : m.x + Math.cos(a1) * (1.3 + l), bz = ylos ? az + (R() - 0.5) * 2 : m.z + Math.sin(a1) * (1.0 + l);
      const by = ylos ? ay + l * 0.9 : m.y + 0.05;
      const pat = 5 + ((R() * 4) | 0);
      let px = ax, py = ay, pz = az;
      for (let k = 1; k <= pat && this._n < 220; k++) {
        const t = k / pat, j = k < pat ? 0.9 : 0;
        const qx = ax + (bx - ax) * t + (R() - 0.5) * j, qy = ay + (by - ay) * t + (R() - 0.5) * j + Math.sin(t * Math.PI) * 1.6, qz = az + (bz - az) * t + (R() - 0.5) * j;
        this._a.set(px, py, pz); this._b.set(qx, qy, qz);
        const pit = this._a.distanceTo(this._b), lev = 0.055 + R() * 0.075;
        this._q.setFromUnitVectors(this._z, this._s.subVectors(this._b, this._a).normalize());
        this._M.compose(this._a.add(this._b).multiplyScalar(0.5), this._q, this._s.set(lev, lev, pit));
        this.kaaret.setMatrixAt(this._n, this._M);
        const v = 0.6 + R() * 0.8;
        this.kaaret.setColorAt(this._n, this._c.setRGB(3.6 * v, 6 * v, 14 * v));
        this._n++;
        px = qx; py = qy; pz = qz;
      }
    }
  }

  /** Per frame (real time): arcs, sparks, flicker light, the overload chain. */
  paivita(dt, ef) {
    if (!this.lista.length) return;
    if (!this._navi && window.PELTOSAARI?.navi) this._esteiksi(window.PELTOSAARI.navi);
    this._n = 0;
    for (const m of this.lista) {
      if (m.ketjuAj > 0) { m.ketjuAj -= dt; if (m.ketjuAj <= 0) this.tuhoa(m, m._peli, true); }
      if (m.kaari <= 0) continue;
      m.kaari -= dt; m.aj -= dt;
      const voima = Math.min(1, m.kaari / 1.2);
      if (m.aj <= 0) {   // a new discharge: the arcs jump, the light stutters, sparks spray
        m.aj = 0.03 + R() * (0.16 - 0.1 * voima);
        m.nakyy = R() < 0.68 + 0.27 * voima;
        m.n = 2 + ((R() * 3 * voima + 0.5) | 0); m.pit = 3 + 7 * voima;
        if (m.nakyy) {
          ef.valo(m.x, m.y + 2.2, m.z, (1800 + R() * 4200) * (0.4 + voima), 0.09, 0x5f92ff, false);
          this.yv.valahdys(m.x, m.z, 16 + R() * 22 * voima, 0.1, 0.3 + 0.4 * voima, SININEN);
          for (let i = 0; i < 5; i++) {
            const a = R() * 6.283, v = 3 + R() * 9;
            ef.tuli.lisaa({ x: m.x + Math.cos(a) * 1.4, y: m.y + 1 + R() * 1.6, z: m.z + Math.sin(a) * 1.1, vx: Math.cos(a) * v, vy: 2 + R() * 7, vz: Math.sin(a) * v, vastus: 1.2, nousu: -16, elin: 0.5 + R() * 0.7, k0: 0.22, k1: 0.05, a: 1, c0: [0.8, 0.9, 1], c1: [1, 0.6, 0.2], tuuli: 0 });
          }
          if (R() < 0.4) ef.savu.lisaa({ x: m.x + (R() - 0.5) * 2, y: m.y + 2.4, z: m.z + (R() - 0.5) * 1.6, vy: 1.6, vastus: 0.8, elin: 4 + R() * 3, k0: 0.8, k1: 3.4, a: 0.45, hav: 0.3, c0: [0.5, 0.6, 0.9], c1: [0.16, 0.16, 0.18] });
        }
      }
      if (m.nakyy) this._salama(m, m.n, m.pit);
    }
    this.kaaret.count = this._n; this.kaaret.visible = this._n > 0;
    if (this._n) { this.kaaret.instanceMatrix.needsUpdate = true; this.kaaret.instanceColor.needsUpdate = true; }
  }
}
