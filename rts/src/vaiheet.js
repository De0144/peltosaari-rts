// Damage that keeps happening (käyttäjä 17.12.: the destruction had "vain 3 vaihetta, osuu, hajoo, tippuu"):
// - a fresh hole opens in jolts over a second or two, each jolt shedding wall from its rim,
// - bits and dust keep trickling from it for a while, a slab may be left hanging on its rebar and drop later,
// - a part of a building that gives way crumbles from the top down instead of vanishing at once, and its broken
//   edge keeps shedding afterwards.
import * as THREE from 'three';
import { laattaGeo } from './murska.js';
import { vrng as R, clamp } from './apu.js';

const ROIKKUVIA = 24, VALUMIA = 28;
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _col = new THREE.Color();
const NOLLA = new THREE.Matrix4().makeScale(0, 0, 0);

export class Vaiheet {
  constructor(tuho, scene) {
    this.T = tuho;
    this.kasvavat = [];   // holes still opening
    this.valumat = [];    // rims that keep shedding
    this.roikkuvat = [];  // slabs hanging on their rebar
    this.lohkeavat = [];  // parts of buildings coming down
    const m = this.laatat = new THREE.InstancedMesh(laattaGeo(), tuho.raunio.material, ROIKKUVIA);
    m.castShadow = true; m.frustumCulled = false;
    for (let i = 0; i < ROIKKUVIA; i++) { m.setMatrixAt(i, NOLLA); m.setColorAt(i, _col.setRGB(1, 1, 1)); }
    scene.add(m);
    this._vapaat = Array.from({ length: ROIKKUVIA }, (_, i) => i);
  }

  /** A new hole h (already at h.s = its first size, h.s1 = full size) in building t; n = wall normal {x, y, z}. */
  reika(t, h, n) {
    const T = this.T, katto = n.y > 0.7, iso = h.s1 >= 1.5;
    h.n = n;
    // the jolts: 55 % -> 72 -> 86 -> 100 (big ones a last 108 %)
    let aika = 0.1 + R() * 0.2;
    const askeleet = [[aika, 0.72], [aika += 0.25 + R() * 0.5, 0.86], [aika += 0.4 + R() * 0.9, 1]];
    if (iso) askeleet.push([aika += 0.7 + R() * 1.6, 1.08]);
    this.kasvavat.push({ t, h, ika: 0, askeleet });
    if (!katto) {
      this._valuma(t, h.x + n.x * 0.3, h.y, h.z + n.z * 0.3, h.s1, n, 5 + R() * 9);
      if (h.s1 >= 1.3 && h.y > 2.2 && R() < 0.5) this._roikkumaan(t, h, n, aika + 0.2);
      if (h.s1 >= 1.2) this._raudat(t, h, n);
    }
  }

  /** Wall breaking away from the rim of hole h (one jolt of its opening). */
  _murru(t, h, voima) {
    const T = this.T, ef = T.ef, n = h.n, s = h.s;
    if (n.y > 0.7) {   // roof: it sags in, a puff comes up
      for (let i = 0; i < 4; i++) ef.savu.lisaa({ x: h.x + (R() - 0.5) * s, y: h.y + 0.3, z: h.z + (R() - 0.5) * s, vx: (R() - 0.5) * 2, vy: 1 + R() * 2, vz: (R() - 0.5) * 2, vastus: 1, elin: 4 + R() * 3, k0: 0.8, k1: 3 + R() * 2, a: 0.4, hav: 0.35, c0: t.vari });
      return;
    }
    const tx = -n.z, tz = n.x;   // along the wall
    const m = Math.round((2 + s * 1.6) * voima);
    for (let i = 0; i < m; i++) {
      const a = R() * 6.283, u = Math.cos(a) * s * 0.8, v = Math.sin(a) * s * 0.8;
      const x = h.x + tx * u + n.x * 0.45, y = Math.max(0.4, h.y + v), z = h.z + tz * u + n.z * 0.45;
      const laatta = R() < 0.5, hk = laatta ? 0.3 + R() * 0.5 * Math.min(1.6, s) : 0.12 + R() * 0.3;
      if (T.fys && i < 5) T.fys.pala({ x, y, z, hx: hk, hy: laatta ? 0.06 + R() * 0.07 : hk * 0.7, hz: hk * (0.6 + R() * 0.5), vx: n.x * (0.4 + R() * 2.4) + (R() - 0.5), vy: -R() * 1.5, vz: n.z * (0.4 + R() * 2.4) + (R() - 0.5),
        wx: (R() - 0.5) * 5, wz: (R() - 0.5) * 5, vari: i % 3 ? T.murskaVari(t) : [0.36, 0.35, 0.33], tiheys: 2.3 });
      else ef.romuKappale(x, y, z, n.x * (0.5 + R() * 2.5) + (R() - 0.5) * 1.5, R(), n.z * (0.5 + R() * 2.5) + (R() - 0.5) * 1.5, 0.12 + R() * 0.3, t.vari, 22);
    }
    // dust pours down the facade from the lower rim, a breath of it out of the hole
    for (let i = 0; i < 3 + s * 2; i++) {
      const u = (R() - 0.5) * s * 1.6;
      ef.savu.lisaa({ x: h.x + tx * u + n.x * 0.6, y: Math.max(0.5, h.y - s * 0.5 - R()), z: h.z + tz * u + n.z * 0.6, vx: n.x * (0.3 + R()), vy: -1.6 - R() * 2.2, vz: n.z * (0.3 + R()), vastus: 0.8,
        elin: 4 + R() * 4, k0: 0.6 + R() * 0.5, k1: 2.6 + R() * 2, a: 0.5, hav: 0.4, c0: t.vari, maa: true });
    }
    ef.savu.lisaa({ x: h.x + n.x * 0.7, y: h.y, z: h.z + n.z * 0.7, vx: n.x * (2 + R() * 2), vy: 0.3, vz: n.z * (2 + R() * 2), vastus: 1.8, elin: 3 + R() * 2, k0: 0.8, k1: 3 + s, a: 0.4, hav: 0.35, c0: t.vari });
    ef.aani?.narahdus?.(h.x, h.y, h.z, 0.4 + 0.3 * voima);
  }

  /** A rim that keeps shedding bits and dust for `kesto` s. */
  _valuma(t, x, y, z, s, n, kesto) {
    if (this.valumat.length >= VALUMIA) this.valumat.shift();
    this.valumat.push({ t, x, y, z, s, n, ika: 0, kesto, aj: 0.8 + R() * 1.5 });
  }

  /** Bent rebar left sticking out of the rim (static instances, hidden again if that part of the building goes). */
  _raudat(t, h, n) {
    const T = this.T, tx = -n.z, tz = n.x;
    for (let i = 0; i < 2 + (h.s1 > 2 ? 2 : 0); i++) {
      if (T.rauta.count >= T.rauta.instanceMatrix.count) return;
      const a = R() * 6.283, u = Math.cos(a) * h.s1 * 0.75, v = Math.sin(a) * h.s1 * 0.75, k = 0.45 + R() * 0.5;
      _q.setFromEuler(_e.set((R() - 0.5) * 1.6, Math.atan2(n.x, n.z) + (R() - 0.5), (R() - 0.5) * 1.6));
      _m.compose(_p.set(h.x + tx * u + n.x * 0.15, Math.max(0.5, h.y + v), h.z + tz * u + n.z * 0.15), _q, _s.set(k, k, k));
      const idx = T.rauta.count++;
      T.rauta.setMatrixAt(idx, _m); T.rauta.setColorAt(idx, _col.setRGB(0.13 + R() * 0.08, 0.07, 0.045));
      (t._roina ||= []).push({ i: idx, x: _p.x, y: _p.y, z: _p.z });
    }
    T.rauta.instanceMatrix.needsUpdate = true; T.rauta.instanceColor.needsUpdate = true;
  }

  /** A slab of the wall is left hanging from the top of the hole by its rebar; it swings, then lets go. */
  _roikkumaan(t, h, n, viive) {
    if (!this._vapaat.length) return;
    const i = this._vapaat.pop(), tx = -n.z, tz = n.x, u = (R() - 0.5) * h.s1 * 0.8;
    this.laatat.setColorAt(i, _col.setRGB(...this.T.murskaVari(t))); this.laatat.instanceColor.needsUpdate = true;
    this.roikkuvat.push({ t, i, n, tx, tz, x: h.x + tx * u + n.x * 0.2, y: h.y + h.s1 * 0.55, z: h.z + tz * u + n.z * 0.2,
      pit: 0.9 + R() * 0.9, lev: 0.7 + R() * 0.8, A: 0.6 + R() * 0.5, w: 2.4 + R() * 1.2, vaihe: R() * 0.6, ika: -viive, kesto: 3 + R() * R() * 14 });
  }

  /** A part of building t starts coming down: the cut q sinks from y0 to q.y. o = {ulos, vari, korkeus}. */
  lohkea(t, q, y0, o) {
    const vanha = this.lohkeavat.find((c) => c.q === q);
    if (vanha) { vanha.y1 = q.y; vanha.kesto += 0.5; return; }   // the same part going deeper: it just keeps going
    q.yNyt = y0;
    const korkeus = y0 - q.y;
    this.lohkeavat.push({ t, q, y0, y1: q.y, ika: 0, alku: 0.45, kesto: 0.8 + korkeus * 0.07, o, lohkoja: Math.round(clamp(q.r * q.r * korkeus / 14, 30, 130)), tehty: 0 });
    this.T._paivitaPalat(t);
  }

  /** The building is gone (or this part of it): whatever hangs there drops, rebar goes with it. ehto(x, y, z) picks what. */
  irti(t, ehto = null) {
    const T = this.T;
    for (const r of this.roikkuvat) if (r.t === t && (!ehto || ehto(r.x, r.y, r.z))) r.kesto = Math.min(r.kesto, Math.max(0, r.ika) + R() * 0.3);
    this.valumat = this.valumat.filter((v) => v.t !== t || (ehto && !ehto(v.x, v.y, v.z)));
    this.kasvavat = this.kasvavat.filter((k) => k.t !== t || (ehto && !ehto(k.h.x, k.h.y, k.h.z)));
    if (!ehto) this.lohkeavat = this.lohkeavat.filter((c) => c.t !== t);
    if (t._roina) {
      t._roina = t._roina.filter((r) => { if (ehto && !ehto(r.x, r.y, r.z)) return true; T.rauta.setMatrixAt(r.i, NOLLA); return false; });
      T.rauta.instanceMatrix.needsUpdate = true;
    }
  }

  paivita(dt) {
    if (dt <= 0) return;
    const T = this.T, ef = T.ef;
    // holes opening in jolts
    for (let i = this.kasvavat.length - 1; i >= 0; i--) {
      const k = this.kasvavat[i];
      k.ika += dt;
      let muuttui = false;
      while (k.askeleet.length && k.ika >= k.askeleet[0][0]) {
        const [, osuus] = k.askeleet.shift();
        if (k.t.romahtanut || !k.t.reiat.includes(k.h)) { k.askeleet.length = 0; break; }
        k.h.s = Math.min(6, Math.max(k.h.s, k.h.s1 * osuus));
        this._murru(k.t, k.h, osuus >= 1 ? 1 : 0.7);
        muuttui = true;
      }
      if (muuttui) T._paivitaReiat(k.t);
      if (!k.askeleet.length) this.kasvavat.splice(i, 1);
    }
    // rims shedding: fewer and fewer bits
    for (let i = this.valumat.length - 1; i >= 0; i--) {
      const v = this.valumat[i];
      v.ika += dt; v.aj -= dt;
      if (v.ika > v.kesto || v.t.romahtanut) { this.valumat.splice(i, 1); continue; }
      if (v.aj > 0) continue;
      const f = v.ika / v.kesto;
      v.aj = 0.35 + R() * 1.1 + f * 1.6;
      const tx = -v.n.z, tz = v.n.x, u = (R() - 0.5) * v.s * 1.5, x = v.x + tx * u, z = v.z + tz * u, y = Math.max(0.5, v.y + (R() - 0.6) * v.s);
      for (let k = 0; k < (R() < 0.5 ? 1 : 2); k++) ef.romuKappale(x, y, z, v.n.x * R() * 1.2, 0, v.n.z * R() * 1.2, 0.08 + R() * 0.22, v.t.vari, 16);
      ef.savu.lisaa({ x: x + v.n.x * 0.3, y, z: z + v.n.z * 0.3, vx: v.n.x * 0.3, vy: -1.2 - R() * 1.6, vz: v.n.z * 0.3, vastus: 0.9, elin: 3 + R() * 3, k0: 0.4 + R() * 0.3, k1: 1.8 + R() * 1.2, a: 0.42, hav: 0.4, c0: v.t.vari, maa: true });
      if (R() < 0.18 && T.fys) { const hk = 0.2 + R() * 0.35; T.fys.pala({ x: x + v.n.x * 0.5, y, z: z + v.n.z * 0.5, hx: hk, hy: 0.06 + R() * 0.06, hz: hk * 0.7, vx: v.n.x * (0.3 + R()), vy: 0, vz: v.n.z * (0.3 + R()), vari: T.murskaVari(v.t), tiheys: 2.3 }); ef.aani?.narahdus?.(x, y, z, 0.3); }
    }
    // hanging slabs: a damped swing on the rebar, then the fall
    let liikkui = false;
    for (let i = this.roikkuvat.length - 1; i >= 0; i--) {
      const r = this.roikkuvat[i];
      r.ika += dt;
      if (r.ika < 0) continue;
      liikkui = true;
      const th = r.A * Math.exp(-0.28 * r.ika) * Math.cos(r.w * r.ika + r.vaihe) + 0.06, c = Math.cos(th), s = Math.sin(th);
      // length hangs down and swings out from the wall; the thin side faces out
      _z.set(r.n.x * s, -c, r.n.z * s);
      _y.set(r.n.x * c, s, r.n.z * c);
      _x.set(r.tx, 0, r.tz);
      const cx = r.x + _z.x * r.pit * 0.5, cy = r.y + _z.y * r.pit * 0.5, cz = r.z + _z.z * r.pit * 0.5;
      if (r.ika >= r.kesto || r.t.romahtanut) {
        this.laatat.setMatrixAt(r.i, NOLLA);
        if (T.fys) T.fys.pala({ x: cx + r.n.x * 0.2, y: cy, z: cz + r.n.z * 0.2, hx: r.lev / 2, hy: 0.07, hz: r.pit / 2, vx: r.n.x * 0.6, vy: 0, vz: r.n.z * 0.6, wx: (R() - 0.5) * 3, wz: (R() - 0.5) * 3, vari: T.murskaVari(r.t), tiheys: 2.3 });
        for (let k = 0; k < 3; k++) ef.savu.lisaa({ x: r.x, y: r.y - R() * 0.5, z: r.z, vx: r.n.x * 0.5, vy: -1.5 - R(), vz: r.n.z * 0.5, vastus: 0.9, elin: 3 + R() * 2, k0: 0.5, k1: 2, a: 0.45, hav: 0.4, c0: r.t.vari, maa: true });
        ef.aani?.narahdus?.(r.x, r.y, r.z, 0.7);
        this._vapaat.push(r.i); this.roikkuvat.splice(i, 1);
        continue;
      }
      _m.makeBasis(_x.multiplyScalar(r.lev), _y.multiplyScalar(0.16), _z.multiplyScalar(r.pit)).setPosition(cx, cy, cz);
      this.laatat.setMatrixAt(r.i, _m);
    }
    if (liikkui) this.laatat.instanceMatrix.needsUpdate = true;
    // parts of buildings crumbling from the top down
    for (let i = this.lohkeavat.length - 1; i >= 0; i--) {
      const c = this.lohkeavat[i], t = c.t, q = c.q, o = c.o, pv = o.poly;
      c.ika += dt;
      if (t.romahtanut) { this.lohkeavat.splice(i, 1); continue; }
      const sis = (x, z) => T._sisalla(t, x, z);
      if (c.ika < c.alku) {   // it cracks loose first: dust spits out along the break, bits rattle down
        c.aj = (c.aj || 0) - dt;
        if (c.aj <= 0) {
          c.aj = 0.05;
          for (let k = 0; k < 3; k++) {
            const a = R() * 6.283, x = q.x + Math.cos(a) * q.r * 0.95, z = q.z + Math.sin(a) * q.r * 0.95, y = c.y1 + R() * (c.y0 - c.y1);
            if (!sis(x, z)) continue;
            ef.savu.lisaa({ x, y, z, vx: Math.cos(a) * 2 + o.ulos.x * 2, vy: -0.5 + R(), vz: Math.sin(a) * 2 + o.ulos.z * 2, vastus: 1.5, elin: 3 + R() * 2, k0: 0.6, k1: 2.6 + R(), a: 0.45, hav: 0.35, c0: pv });
            if (k === 0) ef.romuKappale(x, y, z, o.ulos.x * 2 + (R() - 0.5) * 2, 0, o.ulos.z * 2 + (R() - 0.5) * 2, 0.15 + R() * 0.3, t.vari, 18);
          }
        }
        if (!c.narisi) { c.narisi = true; ef.aani?.narahdus?.(q.x, c.y0 - 2, q.z, 1); }
        continue;
      }
      if (!c.jyrahti) { c.jyrahti = true; ef.aani?.romahdus?.(q.x, q.z, clamp((c.y0 - c.y1) * 0.7, 4, 14)); ef.tarisee = Math.min(3, ef.tarisee + 0.5); }
      const e = clamp((c.ika - c.alku) / c.kesto, 0, 1), ennen = q.yNyt;
      q.yNyt = c.y0 - (c.y0 - c.y1) * e * e;
      T._paivitaPalat(t);
      // what the break line passes turns into falling blocks and dust, thrown outwards
      const osuus = (ennen - q.yNyt) / Math.max(0.1, c.y0 - c.y1);
      let n = Math.round(c.lohkoja * osuus + R() * 0.8);
      for (; n > 0 && c.tehty < c.lohkoja; n--) {
        const a = R() * 6.283, d = Math.sqrt(R()) * q.r, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
        if (!sis(x, z)) continue;
        c.tehty++;
        const laatta = R() < 0.45, hk = laatta ? 0.45 + R() * R() * 1.2 : 0.18 + R() * R() * 0.8;
        if (T.fys) T.fys.pala({ x: x + o.ulos.x * 1.5, y: q.yNyt + R() * 2.5, z: z + o.ulos.z * 1.5, hx: hk, hy: laatta ? 0.08 + R() * 0.1 : hk * (0.55 + R() * 0.45), hz: hk * (0.55 + R() * 0.6),
          vx: o.ulos.x * (1 + R() * 5) + (R() - 0.5) * 2, vy: -1 - R() * 3, vz: o.ulos.z * (1 + R() * 5) + (R() - 0.5) * 2, vari: o.vari(t), tiheys: 2.4 });
      }
      c.pj = (c.pj || 0) - dt;
      if (c.pj <= 0) {
        c.pj = 0.07;
        for (let k = 0; k < 3; k++) {
          const a = R() * 6.283, d = Math.sqrt(R()) * q.r;
          ef.pilvet.lisaa({ x: q.x + Math.cos(a) * d + o.ulos.x * 2, y: q.yNyt + (R() - 0.3) * 3, z: q.z + Math.sin(a) * d + o.ulos.z * 2, vx: o.ulos.x * 3 + Math.cos(a) * 2, vy: -2 + R() * 2, vz: o.ulos.z * 3 + Math.sin(a) * 2,
            vastus: 0.9, nousu: -0.1, elin: 4 + R() * 3, k0: 1.3, k1: 3.6 + R() * 3, a: 0.7, hav: 0.3, c0: pv });
        }
      }
      if (e < 1) continue;
      // down: the heap at its foot, the dust rolling out, and the broken edge keeps shedding for a while
      T.murskaKasa(t, q, o.ulos, o.vari);
      for (let k = 0; k < 60; k++) {
        const a = R() * 6.283, d = Math.sqrt(R()) * (q.r + 3);
        ef.savu.lisaa({ x: q.x + Math.cos(a) * d + o.ulos.x * 2, y: 0.5 + R() * 4, z: q.z + Math.sin(a) * d + o.ulos.z * 2, vx: Math.cos(a) * (2 + R() * 4), vy: 0.5 + R() * 2, vz: Math.sin(a) * (2 + R() * 4),
          vastus: 0.8, nousu: 0.05, elin: 6 + R() * 5, k0: 1.5, k1: 5 + R() * 4, a: 0.45, hav: 0.3, c0: pv, maa: true });
      }
      ef.tarisee = Math.min(3, ef.tarisee + 0.6);
      for (let k = 0; k < 4; k++) {
        const a = Math.atan2(-o.ulos.z, -o.ulos.x) + (R() - 0.5) * 2.4, x = q.x + Math.cos(a) * q.r * 0.9, z = q.z + Math.sin(a) * q.r * 0.9;
        if (sis(x, z)) this._valuma(t, x, c.y1 + 2 + R() * Math.max(1, t.korkeus - c.y1 - 3), z, 2.5, { x: -Math.cos(a), y: 0, z: -Math.sin(a) }, 6 + R() * 8);
      }
      this.lohkeavat.splice(i, 1);
    }
  }
}
