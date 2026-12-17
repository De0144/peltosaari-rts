// What a blast does to the neighbourhood around it, outside the circle tuho.js wrecks: trees shed a storm of leaves,
// parked cars jolt on their springs, windows of nearby blocks shatter one by one as the wave reaches them, and street
// lamps close by burst. Visual only (wraps ef.rajahdys, Math.random, never the game RNG).
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';

const R = Math.random;
const AALTO = 110;   // m/s: how fast the reactions spread (slower than sound, so the eye can follow)
const LEHTIA = 1400, RIKKOJA = 700, RUUTU = 6;

/** A broken pane: a jagged black hole with pale shards left in the frame (unit square, facing +z). */
function rikkiGeo() {
  const pos = [], vari = [];
  const kolmio = (a, b, c, k) => { for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2] || 0); vari.push(...k); } };
  const reuna = [[-0.5, -0.5], [-0.15, -0.5], [0.22, -0.5], [0.5, -0.5], [0.5, -0.1], [0.5, 0.25], [0.5, 0.5], [0.12, 0.5], [-0.25, 0.5], [-0.5, 0.5], [-0.5, 0.12], [-0.5, -0.22]];
  const sisus = [0.3, 0.62, 0.22, 0.5, 0.28, 0.66, 0.34, 0.58, 0.24, 0.52, 0.3, 0.6];   // how far in the hole starts
  const reika = reuna.map((p, i) => [p[0] * (1 - sisus[i] * 0.6), p[1] * (1 - sisus[i] * 0.6), 0.004]);
  const n = reuna.length, lasi = [[0.42, 0.52, 0.56], [0.2, 0.26, 0.3], [0.6, 0.68, 0.72]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    kolmio([...reuna[i], 0], [...reuna[j], 0], reika[i], lasi[i % 3]);   // shards
    kolmio([...reuna[j], 0], reika[j], reika[i], lasi[(i + 1) % 3]);
    kolmio(reika[i], reika[j], [0, 0, 0.004], [0.006, 0.007, 0.009]);    // the dark room behind
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(vari, 3));
  g.computeVertexNormals();
  return g;
}

export class Paineaalto {
  constructor({ scene, kartta, ef, yovalot }) {
    Object.assign(this, { scene, kartta, ef, yovalot });
    this.t = 0; this.jono = [];
    this.puut = kartta.tuhottavat.filter((e) => e.laji === 'puu');
    this.autot = kartta.tuhottavat.filter((e) => e.laji === 'auto');
    this.keinuvat = [];
    this._keraaIkkunat();
    // leaves
    const lg = new THREE.PlaneGeometry(0.2, 0.13);
    this.lehdet = new THREE.InstancedMesh(lg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }), LEHTIA);
    this.lehdet.frustumCulled = false; this.lehdet.count = 0;
    const c = new THREE.Color(), VIHREAT = [0x5c6b2a, 0x748033, 0x46551f, 0x8a7f2e, 0x9a6a24];
    for (let i = 0; i < LEHTIA; i++) this.lehdet.setColorAt(i, c.setHex(VIHREAT[Math.floor(R() * VIHREAT.length)]));
    scene.add(this.lehdet);
    this.lehti = Array.from({ length: LEHTIA }, () => ({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, ika: 99, vaihe: R() * 9 }));
    this.lehtiNro = 0; this.lehtiaElossa = 0;
    // broken panes
    this.rikot = new THREE.InstancedMesh(rikkiGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), RIKKOJA);
    this.rikot.frustumCulled = false; this.rikot.count = 0; scene.add(this.rikot);
    this.rikotut = []; this.tarkistus = 0;
    this._M = new THREE.Matrix4(); this._M2 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._z = new THREE.Vector3(0, 0, 1);

    const rajahdys = ef.rajahdys.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { if (muut[0] !== 'vesi') this.isku(x, y, z, laji); return rajahdys(x, y, z, laji, ...muut); };
  }

  /** The window panes of the game map, from the glass triangles of the building meshes, bucketed on a 20 m grid. */
  _keraaIkkunat() {
    this.ruudukko = new Map();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), tri = new THREE.Triangle();
    const loydetyt = new Map();
    this.scene.updateMatrixWorld();
    this.scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.length !== 1 || !/^Kit_Lasi(_valo2?|_parveke[a-z_]*)?( Kit_Lasi)?$/.test(mats[0].name || '')) return;
      const p = o.geometry.attributes.position, idx = o.geometry.index, m = idx ? idx.count : p.count;
      for (let i = 0; i + 2 < m; i += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
        tri.set(a, b, c); tri.getNormal(n);
        const ala = tri.getArea();
        if (Math.abs(n.y) > 0.2 || ala < 0.2 || ala > 4) continue;
        const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
        const w = Math.hypot(x1 - x0, z1 - z0), h = y1 - y0;
        if (w < 0.35 || h < 0.4 || w > 3 || h > 2.6) continue;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
        const avain = `${Math.round(cx * 2)},${Math.round(cy * 2)},${Math.round(cz * 2)}`;
        if (!loydetyt.has(avain)) loydetyt.set(avain, { x: cx, y: cy, z: cz, nx: n.x, nz: n.z, w: Math.min(w, 2.4), h, ehja: true });
      }
    });
    for (const r of loydetyt.values()) {
      // the outward side: step off the pane along its normal; if that lands inside a building, turn it round
      if (this.kartta.taloKohdassa(r.x + r.nx * 0.7, r.z + r.nz * 0.7)) { r.nx = -r.nx; r.nz = -r.nz; }
      r.talo = this.kartta.taloKohdassa(r.x - r.nx * 0.7, r.z - r.nz * 0.7);
      const k = `${Math.floor(r.x / 20)},${Math.floor(r.z / 20)}`;
      if (!this.ruudukko.has(k)) this.ruudukko.set(k, []);
      this.ruudukko.get(k).push(r);
    }
    this.ruutuja = loydetyt.size;
  }

  isku(x, y, z, laji) {
    const sade = RAJAHTEET[laji]?.sade ?? 5, voima = RAJAHTEET[laji]?.voima ?? 0.8;
    const myohemmin = (d, teko) => { if (this.jono.length < 260) this.jono.push({ t: this.t + d / AALTO, teko }); };
    // windows: the panes facing the blast, between the wrecked circle and the edge of the wave
    const ulko = 8 + sade * 4.2 * (0.6 + voima * 0.4);
    const ehdolla = [];
    for (let i = Math.floor((x - ulko) / 20); i <= Math.floor((x + ulko) / 20); i++) {
      for (let j = Math.floor((z - ulko) / 20); j <= Math.floor((z + ulko) / 20); j++) {
        for (const r of this.ruudukko.get(`${i},${j}`) || []) {
          if (!r.ehja) continue;
          const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz, y - r.y);
          if (d > ulko || (dx * r.nx + dz * r.nz) < 0.15 * d) continue;
          if (R() < 0.75 * (1 - d / ulko) * (0.5 + voima * 0.6)) ehdolla.push({ r, d });
        }
      }
    }
    ehdolla.sort((a, b) => a.d - b.d);
    const n = Math.min(ehdolla.length, Math.round(6 + voima * 22));
    for (let i = 0; i < n; i++) {
      const { r, d } = ehdolla[i];
      r.ehja = false;
      myohemmin(d + R() * 9, () => this._ruutuRikki(r, i % RUUTU === 0));
    }
    if (y > 10) return;
    // trees shed leaves
    const lehtisade = 10 + sade * 3.2;
    let puita = 0;
    for (const e of this.puut) {
      if (Math.abs(e.x - x) > lehtisade || Math.abs(e.z - z) > lehtisade) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > lehtisade || e.tila >= 2 || e.hiili || puita > 14) continue;
      puita++;
      const v = 1 - d / lehtisade;
      myohemmin(d, () => this._lehtiryoppy(e, x, z, v * (0.6 + voima * 0.5)));
    }
    // parked cars outside the wrecked circle jolt on their springs
    for (const e of this.autot) {
      if (e.tila !== 0 || e.fys) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < sade * 1.35 || d > 6 + sade * 3.5 || this.keinuvat.some((k) => k.e === e) || this.keinuvat.length > 40) continue;
      const dx = (e.x - x) / d, dz = (e.z - z) / d;
      this.keinuvat.push({ e, alku: this.t + d / AALTO, dx, dz, a: (0.035 + 0.06 * voima) * (1 - d / (8 + sade * 3.5)) + 0.012, aloitettu: false });
    }
    // lamps close by burst
    if (this.yovalot?.paikat) {
      const lr = 3 + sade * 1.7;
      this.yovalot.paikat.forEach((p, i) => {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < lr && !this.yovalot.sammuneet.has(i) && R() < 0.8) myohemmin(d, () => this._lamppu(i));
      });
    }
  }

  _ruutuRikki(r, aani) {
    if (r.talo?.romahtanut || this.rikot.count >= RIKKOJA || (r.talo && this.kartta.poissa(r.talo, r.x, r.y, r.z))) return;
    const i = this.rikot.count++;
    this._q.setFromAxisAngle(this._p.set(0, 1, 0), Math.atan2(r.nx, r.nz));
    if (R() < 0.5) this._q.multiply(this._q2.setFromAxisAngle(this._z, Math.PI));
    this.rikot.setMatrixAt(i, this._M.compose(this._p.set(r.x + r.nx * 0.035, r.y, r.z + r.nz * 0.035), this._q, this._s.set(r.w, r.h, 1)));
    this.rikot.instanceMatrix.needsUpdate = true;
    this.rikotut.push(r);
    // glass bursting outwards and raining down
    for (let k = 0; k < 14; k++) {
      const s = (R() - 0.5) * r.w, v = 1.5 + R() * 4.5;
      this.ef.savu.lisaa({ x: r.x + r.nz * s + r.nx * 0.1, y: r.y + (R() - 0.5) * r.h, z: r.z - r.nx * s + r.nz * 0.1,
        vx: r.nx * v + (R() - 0.5) * 2, vy: R() * 2.2 - 0.4, vz: r.nz * v + (R() - 0.5) * 2, nousu: -9.8, vastus: 0.5, elin: 1 + R() * 1.1,
        k0: 0.07 + R() * 0.12, k1: 0.05, a: 0.95, hav: 0.75, c0: [0.72, 0.85, 0.92], kv: (R() - 0.5) * 14, maa: true, tuuli: 0 });
    }
    this.ef.tuli.lisaa({ x: r.x + r.nx * 0.3, y: r.y, z: r.z + r.nz * 0.3, elin: 0.09, k0: 0.6, k1: 1.3, a: 0.8, hav: 0.1, c0: [0.8, 0.9, 1] });
    if (aani) this.ef.aani?.soita?.('lasi', r.x, r.z, { voima: 0.55 + R() * 0.35, nopeus: 0.9 + R() * 0.25 });
  }

  _lehtiryoppy(e, x, z, v) {
    const n = Math.round(10 + 42 * v);
    const d = Math.hypot(e.x - x, e.z - z) || 1, ux = (e.x - x) / d, uz = (e.z - z) / d;
    for (let k = 0; k < n; k++) {
      const i = this.lehtiNro++ % LEHTIA, l = this.lehti[i];
      l.x = e.x + (R() - 0.5) * 3.2; l.y = 3 + R() * 4.5; l.z = e.z + (R() - 0.5) * 3.2;
      const s = (3 + R() * 9) * v;
      l.vx = ux * s + (R() - 0.5) * 4; l.vz = uz * s + (R() - 0.5) * 4; l.vy = R() * 3.5 * v; l.ika = 0;
    }
    this.lehtiaElossa = Math.min(LEHTIA, this.lehtiNro);
    this.lehdet.count = this.lehtiaElossa;
  }

  _lamppu(i) {
    const p = this.yovalot.paikat[i];
    this.yovalot.sammuta(i);
    this.yovalot.lamput.getMatrixAt(i, this._M);
    const y = this._M.elements[13] || 4;
    for (let k = 0; k < 14; k++) this.ef.tuli.lisaa({ x: p.x, y, z: p.z, vx: (R() - 0.5) * 6, vy: R() * 3, vz: (R() - 0.5) * 6, nousu: -9.8, vastus: 0.6, elin: 0.4 + R() * 0.7, k0: 0.12, k1: 0.04, a: 1, hav: 0.5, c0: [1.3, 1.1, 0.7], c1: [1, 0.45, 0.1], tuuli: 0 });
  }

  paivita(dt) {
    if (!dt) return;
    this.t += dt;
    for (let i = this.jono.length - 1; i >= 0; i--) if (this.jono[i].t <= this.t) { const j = this.jono[i]; this.jono.splice(i, 1); j.teko(); }
    // cars
    for (let i = this.keinuvat.length - 1; i >= 0; i--) {
      const k = this.keinuvat[i], e = k.e, s = this.t - k.alku;
      if (e.tila !== 0 || e.fys) { this.keinuvat.splice(i, 1); continue; }   // the game took it over
      if (s < 0) continue;
      const kulma = k.a * Math.exp(-s * 2.6) * Math.sin(s * 13), ylos = Math.max(0, Math.sin(s * 13)) * Math.exp(-s * 4) * k.a * 0.9;
      const loppu = s > 1.7;
      this._q.setFromAxisAngle(this._p.set(k.dz, 0, -k.dx), loppu ? 0 : kulma);
      // rock about the car's own foot
      this._M.makeTranslation(e.x, e.y + (loppu ? 0 : ylos), e.z).multiply(this._M2.makeRotationFromQuaternion(this._q)).multiply(this._M2.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus);
      for (let j = 0; j < e.im.length; j++) {
        this._M2.copy(this._M); if (e.rel[j]) this._M2.multiply(e.rel[j]);
        e.im[j].setMatrixAt(e.i, this._M2); e.im[j].instanceMatrix.needsUpdate = true;
      }
      if (loppu) this.keinuvat.splice(i, 1);
    }
    // leaves
    if (this.lehtiaElossa) {
      let muuttui = false;
      for (let i = 0; i < this.lehtiaElossa; i++) {
        const l = this.lehti[i];
        if (l.ika > 16) continue;
        l.ika += dt; muuttui = true;
        if (l.y > 0.13) {
          l.vy -= 3.4 * dt; l.vy *= 1 - 1.6 * dt;
          const vaimennus = Math.exp(-1.1 * dt); l.vx *= vaimennus; l.vz *= vaimennus;
          l.x += (l.vx + Math.sin(this.t * 7 + l.vaihe) * 0.7) * dt; l.y += l.vy * dt; l.z += (l.vz + Math.cos(this.t * 6 + l.vaihe) * 0.7) * dt;
          this._e.set(this.t * 5 + l.vaihe, l.vaihe, this.t * 3.7 + l.vaihe * 2);
        } else { l.y = 0.12; this._e.set(-Math.PI / 2, 0, l.vaihe); }
        const koko = l.ika > 16 ? 0 : Math.min(1, (16 - l.ika) / 2);
        this.lehdet.setMatrixAt(i, this._M.compose(this._p.set(l.x, l.y, l.z), this._q.setFromEuler(this._e), this._s.setScalar(koko)));
      }
      if (muuttui) this.lehdet.instanceMatrix.needsUpdate = true;
    }
    // panes on collapsed or blown-away walls go with the wall
    this.tarkistus -= dt;
    if (this.tarkistus < 0) {
      this.tarkistus = 0.7;
      const nolla = this._M2.makeScale(0, 0, 0);
      let muuttui = false;
      this.rikotut.forEach((r, i) => {
        if (r.pois || !r.talo || !(r.talo.romahtanut || this.kartta.poissa(r.talo, r.x, r.y, r.z))) return;
        r.pois = true; this.rikot.setMatrixAt(i, nolla); muuttui = true;
      });
      if (muuttui) this.rikot.instanceMatrix.needsUpdate = true;
    }
  }
}
