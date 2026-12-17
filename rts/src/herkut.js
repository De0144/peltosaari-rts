// Extra destruction set pieces (ideas #4 and #6):
//  - flashover / backdraft: a new hole into a burning building first sucks the smoke in, then fire punches out of the
//    windows one after another; glass flies, the yard flashes orange, the men inside are hurt.
//  - the K-Market spills: cans, bottles, cartons and boxes burst out of its holes, shopping carts roll off, the alarm
//    howls until a wall goes, and the ruins are littered with coloured goods.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vrng as R, clamp } from './apu.js';

const VARIT = [[0.55, 0.02, 0.02], [0.03, 0.3, 0.05], [0.75, 0.55, 0.01], [0.02, 0.08, 0.45], [0.8, 0.8, 0.76], [0.8, 0.22, 0.01], [0.35, 0.02, 0.3]];
const MAX = 650;   // goods per shape (ring buffer)

/** Shopping cart about 1.1 m long, front towards +z. */
function karryGeo() {
  const osa = (w, h, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(Math.max(w, 0.085), Math.max(h, 0.085), Math.max(d, 0.085)); if (rx) g.rotateX(rx); g.translate(x, y, z); return g; };
  const osat = [];
  for (const sx of [-0.34, 0.34]) {
    osat.push(osa(0.04, 0.04, 1.0, sx, 1.0, 0), osa(0.04, 0.04, 0.82, sx * 0.85, 0.56, -0.03), osa(0.04, 0.5, 0.04, sx, 0.78, 0.48), osa(0.04, 0.5, 0.04, sx, 0.78, -0.48),
      osa(0.04, 0.52, 0.04, sx * 0.9, 0.32, -0.4), osa(0.04, 0.52, 0.04, sx * 0.9, 0.32, 0.36), osa(0.09, 0.16, 0.16, sx * 0.9, 0.08, -0.4), osa(0.09, 0.16, 0.16, sx * 0.9, 0.08, 0.36));
    for (let z = -0.36; z <= 0.36; z += 0.24) osat.push(osa(0.02, 0.46, 0.02, sx * 0.93, 0.78, z));
  }
  for (let z = -0.36; z <= 0.36; z += 0.18) osat.push(osa(0.62, 0.02, 0.02, 0, 0.56, z));
  osat.push(osa(0.72, 0.04, 0.04, 0, 1.0, 0.5), osa(0.72, 0.04, 0.04, 0, 1.0, -0.5), osa(0.76, 0.07, 0.07, 0, 1.12, -0.58), osa(0.04, 0.18, 0.04, -0.34, 1.07, -0.54), osa(0.04, 0.18, 0.04, 0.34, 1.07, -0.54));
  return mergeGeometries(osat);
}

export class Herkut {
  constructor(tuho) {
    this.T = tuho; this.k = tuho.k; this.ef = tuho.ef;
    this.aika = 0;
    // goods: cylinders (cans, bottles) and boxes, drawn a bit larger than life so they read from above
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.15, flatShading: true });
    this.muodot = [new THREE.CylinderGeometry(0.5, 0.5, 1, 7), new THREE.BoxGeometry(1, 1, 1)].map((g) => {
      const mesh = new THREE.InstancedMesh(g, mat, MAX);
      mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.setColorAt(0, new THREE.Color());
      this.k.kartta.add(mesh);
      return { mesh, i: 0, osat: [] };
    });
    this.liikkuvat = []; this.karryt = []; this.halytys = null; this.roinaa = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
  }

  // ------------------------------------------------------------------------------------------------ hooks from tuho.js
  /** A shell or blast has just opened a hole at `piste` (normaali = out of the wall). */
  osuma(t, piste, normaali, laji) {
    if (!piste || laji === 'palo' || laji === 'a10') return;
    if (t.id === 'R38') this._kauppa(t, piste, normaali);
    if (t.palot.length && !t.romahtanut && t.korkeus > 5 && this.aika - (t._leimahti ?? -99) > 35) this._leimahdus(t, piste);
  }

  // ------------------------------------------------------------------------------------------------ flashover
  /** Window points around the building, nearest to the fires first. */
  _ikkunat(t, n) {
    const b = t.bbox, r = Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.8 + 8, ehdokkaat = [];
    for (let i = 0; i < 60 && ehdokkaat.length < 34; i++) {
      const a = R() * 6.283, y = 1.6 + Math.floor(R() * Math.max(1, (t.korkeus - 2) / 2.9)) * 2.9;
      const o = this.k.osuma(t.x + Math.cos(a) * r, y, t.z + Math.sin(a) * r, t.x + (R() - 0.5) * (b.x1 - b.x0) * 0.7, y, t.z + (R() - 0.5) * (b.z1 - b.z0) * 0.7, null, true);
      if (!o || o.talo !== t || !o.normaali || Math.abs(o.normaali.y) > 0.4) continue;
      if (ehdokkaat.some((q) => Math.hypot(q.x - o.piste.x, q.y - o.piste.y, q.z - o.piste.z) < 3.2)) continue;
      const l = Math.hypot(o.normaali.x, o.normaali.z) || 1;
      const d = Math.min(99, ...t.palot.map((p) => Math.hypot(p.x - o.piste.x, p.y - o.piste.y, p.z - o.piste.z)));
      ehdokkaat.push({ x: o.piste.x, y: o.piste.y, z: o.piste.z, nx: o.normaali.x / l, nz: o.normaali.z / l, d });
    }
    return ehdokkaat.sort((a, c) => a.d - c.d).slice(0, n);
  }

  _leimahdus(t, piste) {
    const ikkunat = this._ikkunat(t, 12);
    if (ikkunat.length < 3) return;
    t._leimahti = this.aika;
    const ef = this.ef, T = this.T, viive = (s, f) => T.viiveet.push({ t: s, f });
    ef.aani?.soita?.('palo_poksahdus', piste.x, piste.z);
    // 1) the building breathes in: smoke is dragged back through the hole and the windows
    for (let puls = 0; puls < 8; puls++) viive(0.05 + puls * 0.2, () => {
      if (t.romahtanut) return;
      for (const q of [{ x: piste.x, y: piste.y, z: piste.z, nx: (piste.x - t.x) / (Math.hypot(piste.x - t.x, piste.z - t.z) || 1), nz: (piste.z - t.z) / (Math.hypot(piste.x - t.x, piste.z - t.z) || 1) }, ...ikkunat]) {
        const d = 2.4 + R() * 1.6;
        ef.savu.lisaa({ x: q.x + q.nx * d + (R() - 0.5), y: q.y + (R() - 0.5), z: q.z + q.nz * d + (R() - 0.5), vx: -q.nx * d * 2.4, vy: 0, vz: -q.nz * d * 2.4, vastus: 0.6, elin: 0.55, k0: 1.9, k1: 0.5, a: 0.75, hav: 0.6, c0: [0.1, 0.085, 0.07], tuuli: 0 });
      }
    });
    // 2) then fire punches out, window after window
    const jono = [...ikkunat].sort((a, c) => c.y - a.y + (R() - 0.5) * 4);
    jono.forEach((q, i) => viive(1.9 + i * 0.16, () => {
      if (t.romahtanut || this.k.poissa(t, q.x, q.y, q.z)) return;
      this._suihku(t, q, i);
      if (i === 0) {
        ef.aani?.soita?.('palo_leimahdus', q.x, q.z);
        T.tapahtumat.push({ tyyppi: 'leimahdus', talo: t });
        ef.tarisee = Math.min(2.5, ef.tarisee + 0.8);
      } else if (i % 3 === 0) ef.aani?.soita?.('palo_poksahdus', q.x, q.z);
      if (i < 2 && t.palot.length < 5) t.palot.push(ef.lahde({ laji: 'palo', x: q.x + q.nx * 0.7, y: q.y - 0.6, z: q.z + q.nz * 0.7, sade: 1.6, teho: 0.9, kesto: 50 + R() * 40 }));
    }));
  }

  /** One window blowing out: a tongue of flame straight out, a rolling ball at its end, glass and a flash. */
  _suihku(t, q, i) {
    const ef = this.ef, { x, y, z, nx, nz } = q, sx = -nz, sz = nx;
    // the jet: dense and fast at the sill, big and rolling upwards at the tip
    for (let j = 0; j < 22; j++) {
      const f = j / 21, v = 22 - 15 * f + R() * 3, s = (R() - 0.5) * (0.5 + 3.4 * f);
      ef.tulimassa.lisaa({ x: x + nx * 0.3 + sx * s * 0.2, y: y + (R() - 0.5) * 0.7, z: z + nz * 0.3 + sz * s * 0.2, vx: nx * v + sx * s, vy: -0.3 + f * 3 + R(), vz: nz * v + sz * s, vastus: 3.4, nousu: 4.5,
        elin: 0.45 + f * 0.8 + R() * 0.35, k0: 0.7 + f * 0.8, k1: 1.9 + f * 3, kuumuus: 1.15 - f * 0.25 });
    }
    ef.tuli.lisaa({ x: x + nx * 1.2, y, z: z + nz * 1.2, elin: 0.1, k0: 4, k1: 7, a: 1, hav: 0.2, c0: [1, 0.8, 0.45] });
    ef.savu.lisaa({ x: x + nx * 3, y: y + 1, z: z + nz * 3, vx: nx * 2, vy: 3 + R() * 2, vz: nz * 2, vastus: 0.5, nousu: 0.3, elin: 7 + R() * 4, k0: 2, k1: 7 + R() * 3, a: 0.6, hav: 0.35, c0: [0.05, 0.045, 0.04], c1: [0.28, 0.26, 0.25] });
    this.T._lasisade({ x, y, z }, nx, nz);
    if (i % 2 === 0) ef.valo(x + nx * 2, y, z + nz * 2, 4500, 0.5, 0xff7a2a, false);
    ef.yovalot?.valahdys(x + nx * 4, z + nz * 4, 9, 0.9, 1.3);
  }

  // ------------------------------------------------------------------------------------------------ the shop
  _tavara(x, y, z, vx, vy, vz, lepo = false) {
    const r = R(), pullo = r < 0.62, m = this.muodot[pullo ? 0 : 1];
    const o = pullo ? { sx: 0.13 + R() * 0.1, sy: 0.24 + R() * 0.3, sz: 0 } : { sx: 0.2 + R() * 0.28, sy: 0.14 + R() * 0.3, sz: 0.2 + R() * 0.2 };
    if (pullo) o.sz = o.sx;
    const i = m.i++ % MAX;
    const p = { m, i, x, y, z, vx, vy, vz, rx: R() * 6.28, ry: R() * 6.28, rz: lepo ? Math.PI / 2 : R() * 6.28, wx: (R() - 0.5) * 14, wz: (R() - 0.5) * 14, sx: o.sx, sy: o.sy, sz: o.sz, ika: 0 };
    m.osat[i] = p;
    m.mesh.count = Math.min(MAX, m.i);
    const c = VARIT[(R() * VARIT.length) | 0];
    m.mesh.setColorAt(i, this._c.setRGB(c[0], c[1], c[2])); m.mesh.instanceColor.needsUpdate = true;
    this._aseta(p);
    if (!lepo) this.liikkuvat.push(p);
    this.roinaa++;
  }
  _aseta(p) {
    this._q.setFromEuler(this._e.set(p.rx, p.ry, p.rz));
    this._m.compose(this._p.set(p.x, p.y, p.z), this._q, this._s.set(p.sx, p.sy, p.sz));
    p.m.mesh.setMatrixAt(p.i, this._m);
    p.m.mesh.instanceMatrix.needsUpdate = true;
  }

  _kauppa(t, piste, normaali) {
    if (t.romahtanut) return;
    // out of the hole: the wall normal, or away from the middle of the shop
    let nx = normaali?.x ?? piste.x - t.x, nz = normaali?.z ?? piste.z - t.z;
    if (Math.abs(normaali?.y ?? 0) > 0.6) { nx = piste.x - t.x; nz = piste.z - t.z; }
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const y0 = clamp(piste.y, 0.6, 2.6);
    if (this.aika - (t._vyoryi ?? -99) > 0.4 && this.roinaa < 1500) {
      t._vyoryi = this.aika;
      const n = 120 + Math.round(R() * 60);
      for (let k = 0; k < n; k++) {
        const s = (R() - 0.5), v = 1.5 + R() * R() * 7.5;
        this._tavara(piste.x + nx * 0.9 - nz * s * 2.4, y0 + (R() - 0.5) * 1.2, piste.z + nz * 0.9 + nx * s * 2.4, nx * v - nz * s * 4, 0.5 + R() * 5, nz * v + nx * s * 4);
      }
    }
    if (!t._karryt) {   // four carts roll away from the shock
      t._karryt = true;
      this._karryGeo ??= karryGeo();
      const mat = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.35, metalness: 0.5, emissive: 0x20242a }), kahva = new THREE.MeshStandardMaterial({ color: 0xd4560c, roughness: 0.6 });
      for (let i = 0; i < 4; i++) {
        const mesh = new THREE.Mesh(this._karryGeo, mat);
        mesh.scale.setScalar(1.7); mesh.castShadow = true;
        const k = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 0.09), kahva); k.position.set(0, 1.12, -0.58); mesh.add(k);
        const s = (i - 1.5) * 1.6, x = piste.x + nx * (1.8 + R()) - nz * s, z = piste.z + nz * (1.8 + R()) + nx * s;
        mesh.position.set(x, 0, z);
        this.k.kartta.add(mesh);
        const v = 3.2 + R() * 2.6, a = (R() - 0.5) * 0.8;
        this.karryt.push({ mesh, vx: (nx * Math.cos(a) - nz * Math.sin(a)) * v, vz: (nz * Math.cos(a) + nx * Math.sin(a)) * v, kulma: Math.atan2(nx, nz) + a, kv: (R() - 0.5) * 1.6, kaatuu: i === 3 || R() < 0.2, kallistus: 0 });
      }
    }
    const h = this.ef.aani?.halytykset;
    if (h && !this.halytys) {   // the burglar alarm, on the same loop as the car alarms
      this.halytys = { e: { x: piste.x, z: piste.z, tila: 0 }, loppu: 1e9, nopeus: 1.32, talo: t };
      h.push(this.halytys);
    }
    this.kauppaTalo = t;
  }

  /** The shop came down: the goods end up in the ruins. */
  romahdus(t) {
    if (t.id !== 'R38') return;
    const b = t.bbox;
    this.T.viiveet.push({ t: 1.6, f: () => {
      let n = 0;
      for (let k = 0; k < 900 && n < 380; k++) {
        const x = b.x0 - 1 + R() * (b.x1 - b.x0 + 2), z = b.z0 - 1 + R() * (b.z1 - b.z0 + 2);
        if (!this.T._sisalla(t, x, z) && R() < 0.8) continue;
        // in colourful heaps, as they were on the shelves
        for (let j = 0; j < 4; j++) this._tavara(x + (R() - 0.5) * 1.4, 0.5 + R() * t.raunio * 0.55, z + (R() - 0.5) * 1.4, 0, 0, 0, true);
        n += 4;
      }
    } });
  }

  // ------------------------------------------------------------------------------------------------ per frame
  paivita(dt) {
    if (!dt) return;
    this.aika += dt;
    if (this.halytys && (this.halytys.talo.romahtanut || this.halytys.talo.palat)) this.halytys.e.tila = 2;   // the wall with the siren is gone
    for (let i = this.liikkuvat.length - 1; i >= 0; i--) {
      const p = this.liikkuvat[i];
      if (p.m.osat[p.i] !== p) { this.liikkuvat.splice(i, 1); continue; }   // slot recycled
      p.ika += dt;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.wx * dt; p.rz += p.wz * dt;
      const r = p.sx * 0.5;
      if (p.y < r) {
        p.y = r; p.vy = Math.abs(p.vy) > 1.5 ? -p.vy * 0.32 : 0; p.vx *= 0.82; p.vz *= 0.82; p.wx *= 0.5;
        p.rx = 0; p.rz = Math.PI / 2;   // cans lie down
        if (Math.hypot(p.vx, p.vz) < 0.35 && !p.vy) { this._aseta(p); this.liikkuvat.splice(i, 1); continue; }
      }
      this._aseta(p);
      if (p.ika > 9) this.liikkuvat.splice(i, 1);
    }
    for (let i = this.karryt.length - 1; i >= 0; i--) {
      const c = this.karryt[i], v = Math.hypot(c.vx, c.vz);
      const jarru = Math.max(0, 1 - (c.kallistus > 1 ? 4 : 0.75) * dt);
      c.vx *= jarru; c.vz *= jarru;
      c.mesh.position.x += c.vx * dt; c.mesh.position.z += c.vz * dt;
      c.kulma += c.kv * dt * Math.min(1, v);
      if (c.kaatuu && v < 3.2) c.kallistus = Math.min(Math.PI / 2, c.kallistus + dt * 4);
      c.mesh.rotation.set(0, c.kulma, c.kallistus, 'YXZ');
      c.mesh.position.y = Math.sin(c.kallistus) * 0.45;
      if (v < 0.25 && (!c.kaatuu || c.kallistus >= 1.55)) this.karryt.splice(i, 1);
    }
  }
}
