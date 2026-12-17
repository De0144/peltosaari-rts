// The people of the blocks. Rappu tyhjenee (ideas #25): when a block burns or is badly hit, its residents pour out of
// the doors in pyjamas and blankets, children with teddies, two carrying a third, and gather well away to stare and
// weep. Parvekkeiden kuvaajat (#26): people on the balconies watching the war with their phones, lifting them when
// something is on its way and ducking inside when it lands close. Visual only; drawn by siviilit.js's renderer.
import * as THREE from 'three';
import { ulkonako, asento, nollaa, kasi, askel, kyykky } from './siviilit.js';

const R = Math.random, PI = Math.PI;
const valitse = (a) => a[Math.floor(R() * a.length)];
const vari = (h) => new THREE.Color(h);
const PYJAMA = [0x9fc3e0, 0xe8b9c6, 0xe9e6dc, 0xb7d3b0, 0xd9c48f, 0x8f9fd6].map(vari);
const VILTTI = [0x7a3b32, 0x4d5f46, 0x8a7d64, 0x35507a, 0x9a9690].map(vari);
const ENINTAAN = 150;

export class Asukkaat {
  constructor({ scene, kartta, navi, peli, ef, siviilit }) {
    Object.assign(this, { scene, kartta, navi, peli, ef, siviilit });
    this.t = 0; this.tarkistus = 1; this.pakolaiset = []; this.ryhmat = []; this.evakuoidut = new Set(); this._a = asento();
    this._parvekkeet();
    siviilit.lisapiirrot.push((v, dt) => this._piirra(v, dt));
    const rajahdys = ef.rajahdys.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { this._pamaus(x, z); return rajahdys(x, y, z, laji, ...muut); };
  }

  // ---- balconies ------------------------------------------------------------------------------------------------------
  async _parvekkeet() {
    this.parveke = [];
    const k = await fetch('../data/kit_layout.json').then((r) => r.json()).catch(() => null);
    if (!k) return;
    // the balcony slabs are read from the blocks' own geometry: upward faces inside each balcony's footprint
    const meshit = new Map();
    this.scene.updateMatrixWorld();
    this.scene.traverse((o) => {
      const m = o.isMesh && !o.isInstancedMesh && /^SM_(R\d+[A-Z]?)_yla/.exec(o.name);
      if (m) { if (!meshit.has(m[1])) meshit.set(m[1], []); meshit.get(m[1]).push(o); }
    });
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), tri = new THREE.Triangle(a, b, c);
    const paikat = [];
    for (const [nimi, t] of Object.entries(k)) {
      const tunnus = nimi.split(' ')[0], talo = this.kartta.talot.get(tunnus);
      const sarakkeet = (t.kohdat?.parvekkeet || []).map(([bx, by, nx, ny]) => ({ x: bx, z: -by, nx, nz: -ny, ys: new Set() }));
      if (!talo || t.h < 9 || !sarakkeet.length) continue;
      for (const o of meshit.get(tunnus) || []) {
        const p = o.geometry.attributes.position, idx = o.geometry.index, m = idx ? idx.count : p.count;
        for (let i = 0; i + 2 < m; i += 3) {
          a.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
          b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
          c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
          if (tri.getNormal(n).y < 0.9 || tri.getArea() < 0.8) continue;
          const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
          for (const s of sarakkeet) {
            const dx = cx - s.x, dz = cz - s.z, ulos = dx * s.nx + dz * s.nz, sivu = -dx * s.nz + dz * s.nx;
            if (ulos > 0.25 && ulos < 1.55 && Math.abs(sivu) < 2.7) s.ys.add(Math.round(a.y * 10) / 10);
          }
        }
      }
      const korkea = t.h >= 18;
      for (const s of sarakkeet) {
        const ys = [...s.ys].sort((p, q) => p - q).slice(0, -1);   // the highest is the roof over the stack
        for (const y of ys) for (const sivu of [-1.6, 0, 1.6]) if (R() < (korkea ? 0.12 : 0.07)) paikat.push({ talo, x: s.x + s.nx * 1.15 - s.nz * sivu, z: s.z + s.nz * 1.15 + s.nx * sivu, nx: s.nx, nz: s.nz, y });
      }
    }
    paikat.sort(() => R() - 0.5);
    for (const p of paikat.slice(0, 130)) {
      this.parveke.push({ talo: p.talo, x: p.x, z: p.z, y: p.y, suunta: Math.atan2(p.nx, p.nz) + (R() - 0.5) * 0.7,
        u: ulkonako(valitse(['arki', 'arki', 'huppari', 'verkkari', 'mummo', 'pappa', 'nuori', 'lapsi'])), vaihe: R() * 40, kuvaa: 0, sisalla: 0, rohkea: R() < 0.55,
        aina: R() < 0.1, ulkona: 0, tulee: 0 });   // most are indoors: only a smoker or two is out on a quiet night
    }
  }
  _pamaus(x, z) {
    for (const h of this.parveke || []) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < 35 || (d < 60 && !h.rohkea)) { h.sisalla = 25 + R() * 40; h.kuvaa = 0; h.ulkona = 0; h.tulee = 0; }
      else if (d < 230 && R() < (d < 120 ? 0.7 : 0.4)) {
        // a bang in the neighbourhood: they come out to look (a few seconds later), phone up, then stay a while
        if (this._ulkona(h)) h.kuvaa = Math.max(h.kuvaa, 4 + R() * 8);
        else if (h.tulee <= 0) h.tulee = 1.5 + R() * 5;
        h.ulkona = Math.max(h.ulkona, 30 + R() * 40);
      }
    }
  }
  _ulkona(h) { return h.sisalla <= 0 && h.tulee <= 0 && (h.aina || h.ulkona > 0); }

  // ---- the stairwell empties -------------------------------------------------------------------------------------------
  _kokoontumispaikka(talo) {
    // open ground 35..70 m from the block, far from whatever is burning
    let paras = null, ps = -Infinity;
    for (let i = 0; i < 60; i++) {
      const a = R() * 6.283, d = 35 + R() * 35, x = talo.x + Math.cos(a) * d, z = talo.z + Math.sin(a) * d;
      if (!this.navi.kulkee(x, z) || this.kartta.taloKohdassa(x, z)) continue;
      const tila = Math.min(5, this.navi.esteelle(x, z));
      const uhka = this.siviilit.vaarat.reduce((m, v) => Math.min(m, Math.hypot(v.x - x, v.z - z)), 80);
      const s = tila * 8 + uhka - d * 0.3;
      if (s > ps) { ps = s; paras = { x, z }; }
    }
    return paras;
  }
  evakuoi(talo) {
    if (this.evakuoidut.has(talo)) return 0;
    this.evakuoidut.add(talo);
    const ovet = this.siviilit.ovet.filter((o) => o.talo === talo);
    if (!ovet.length) return 0;
    const kohde = this._kokoontumispaikka(talo);
    if (!kohde) return 0;
    const n = Math.min(ENINTAAN - this.pakolaiset.length, Math.round(10 + Math.min(30, (talo.korkeus || 10) * ovet.length * 0.35)));
    if (n <= 0) return 0;
    const ryhma = { talo, kohde, reitit: ovet.map((o) => ({ o, p: null })) };
    this.ryhmat.push(ryhma);
    let lahtee = 0.5;
    for (let i = 0; i < n; i++) {
      const r = R(), tyyppi = i === 0 || i === 1 ? 'kantaja' : r < 0.22 ? 'lapsi' : r < 0.4 ? 'mummo' : r < 0.55 ? 'pappa' : r < 0.8 ? 'nuori' : 'arki';
      const u = ulkonako(tyyppi === 'kantaja' ? 'arki' : tyyppi);
      if (R() < 0.55 && tyyppi !== 'kantaja') { u.takki = valitse(PYJAMA); u.housu = u.takki; u.raidat = R() < 0.6; u.raitaVari = valitse(PYJAMA); u.hattu = valitse(['lyhyet', 'pitkat', null]); u.hattuVari = valitse(VILTTI); u.reppu = false; }
      if (tyyppi === 'mummo' || R() < 0.15) { u.viltti = tyyppi !== 'kantaja'; u.vilttiVari = valitse(VILTTI); u.reppu = false; }
      if (tyyppi === 'lapsi' && R() < 0.6) { u.nalle = true; u.nalleVari = vari(valitse([0x8a5a30, 0xc9a878, 0xd8d0c0])); u.reppu = false; }
      const kulma = R() * 6.283, sade = 0.8 + Math.sqrt(R()) * (2 + n * 0.09);
      const h = { u, tyyppi, ryhma, ovi: i % ovet.length, odotus: lahtee, x: 0, z: 0, suunta: 0, vaihe: R() * 30, k: 0, tila: 'ovella', tx: kohde.x + Math.cos(kulma) * sade, tz: kohde.z + Math.sin(kulma) * sade,
        sivu: (R() - 0.5) * 2.6, juoksee: tyyppi !== 'mummo' && tyyppi !== 'pappa' && R() < 0.55, tunne: valitse(['osoittaa', 'osoittaa', 'suu', 'itkee', 'istuu', 'seisoo', 'halaa']) };
      if (i === 0) h.tyyppi = 'kantaja';
      if (i === 1) { h.tyyppi = 'kantaja2'; h.pari = this.pakolaiset[this.pakolaiset.length - 1]; h.juoksee = false; this.pakolaiset[this.pakolaiset.length - 1].juoksee = false; h.ovi = h.pari.ovi; h.odotus = h.pari.odotus; h.uhri = ulkonako('nuori'); h.uhri.takki = valitse(PYJAMA); h.uhri.housu = h.uhri.takki; }
      this.pakolaiset.push(h);
      lahtee += i === 0 ? 0 : 0.25 + R() * 0.7;
    }
    this.ef.aani?.soita?.('kiljunta', talo.x, talo.z, { voima: 0.8 });
    return n;
  }
  _liiku(dt) {
    let haettu = false;
    for (const h of this.pakolaiset) {
      if (h.tila === 'ovella') {
        h.odotus -= dt;
        if (h.odotus > 0) continue;
        const r = h.ryhma.reitit[h.ovi];
        if (!r.p) {   // one path per door, at most one search a frame
          if (haettu) continue;
          haettu = true;
          r.p = this.navi.hae(r.o.x, r.o.z, h.ryhma.kohde.x, h.ryhma.kohde.z, 0) || [{ x: h.ryhma.kohde.x, z: h.ryhma.kohde.z }];
        }
        h.tila = 'kulkee'; h.x = r.o.x; h.z = r.o.z; h.k = 0; h.p = r.p;
      } else if (h.tila === 'kulkee') {
        const viimeinen = h.k >= h.p.length - 1;
        let tx = viimeinen ? h.tx : h.p[h.k].x, tz = viimeinen ? h.tz : h.p[h.k].z;
        if (h.tyyppi === 'kantaja2' && h.pari) { tx = h.pari.x - Math.sin(h.pari.suunta) * 2.25; tz = h.pari.z - Math.cos(h.pari.suunta) * 2.25; }
        const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz), v = h.tyyppi === 'kantaja2' ? 1.25 : h.juoksee ? 3.6 : h.tyyppi.startsWith('kantaja') ? 1.1 : h.u.nopeus, s = Math.min(d, v * dt);
        if (d > 0.05) {
          h.x += dx / d * s; h.z += dz / d * s;
          let e = Math.atan2(dx, dz) - h.suunta; e -= Math.round(e / (PI * 2)) * PI * 2; h.suunta += e * Math.min(1, dt * 8);
        }
        h.vaihe += s * (h.juoksee ? 2.1 : 3.8 / h.u.koko); h.liikkuu = s > 0.01 * dt;
        if (h.tyyppi === 'kantaja2') { if (h.pari.tila === 'paikalla' && d < 0.4) { h.tila = 'paikalla'; h.suunta = h.pari.suunta; } }
        else if (d < 0.35) { if (viimeinen) { h.tila = 'paikalla'; h.suunta = Math.atan2(h.ryhma.talo.x - h.x, h.ryhma.talo.z - h.z) + (R() - 0.5) * 0.5; } else h.k++; }
      } else if (R() < dt * 0.012) {
        h.tunne = valitse(['osoittaa', 'suu', 'itkee', 'seisoo']);
        if (R() < 0.25) this.ef.aani?.soita?.('parahdus', h.x, h.z, { voima: 0.5 });
      }
    }
  }

  // ---- poses and drawing ---------------------------------------------------------------------------------------------
  _asentoPakolainen(h) {
    const a = nollaa(this._a), t = this.t + h.vaihe;
    const kantaa = h.tyyppi === 'kantaja' || h.tyyppi === 'kantaja2';
    if (h.tila === 'kulkee') {
      askel(a, h.vaihe, h.juoksee);
      if (h.u.nalle) { kasi(a, 0, 0.55, 1.7, -0.02); kasi(a, 1, 0.55, 1.7, -0.02); }
      if (kantaa) { const s = h.tyyppi === 'kantaja' ? -0.5 : 0.5; kasi(a, 0, s, 0.5, 0.04); kasi(a, 1, s, 0.5, 0.04); a.nojaus = 0.1; }
      return a;
    }
    a.paa = Math.sin(t * 0.4) * 0.2; a.nousu = Math.sin(t * 1.4) * 0.005;
    if (h.u.nalle) { kasi(a, 0, 0.55, 1.7, -0.02); kasi(a, 1, 0.55, 1.7, -0.02); a.nyokkays = 0.1; return a; }
    if (kantaa) { kyykky(a); kasi(a, 0, 1.0, 0.5); kasi(a, 1, 1.0, 0.5); a.nyokkays = 0.3; return a; }
    const e = h.tunne;
    if (e === 'osoittaa') { kasi(a, 1, 1.75, 0.1, 0.05); a.nyokkays = -0.25; a.paa = 0; }
    else if (e === 'suu') { kasi(a, 0, 0.75, 2.25, -0.12); kasi(a, 1, 0.75, 2.25, -0.12); a.nyokkays = -0.15; }
    else if (e === 'itkee') { kasi(a, 0, 1.0, 2.2, -0.1); kasi(a, 1, 1.0, 2.2, -0.1); a.nojaus = 0.35 + Math.sin(t * 6) * 0.035; a.nyokkays = 0.4; }
    else if (e === 'istuu') { a.lantio = 0.16; a.nojaus = 0.25; for (let i = 0; i < 2; i++) { a.jalat[i][0] = 2.0; a.jalat[i][1] = 1.9; kasi(a, i, 1.15, 0.8, 0.02); } a.nyokkays = 0.35; }
    else if (e === 'halaa') { kasi(a, 0, 1.35, 0.9, -0.05); kasi(a, 1, 1.35, 0.9, -0.05); a.nojaus = 0.12; a.nyokkays = 0.3; }
    else a.kallis = Math.sin(t * 0.6) * 0.03;
    return a;
  }
  _piirra(v) {
    const t = this.t;
    for (const h of this.pakolaiset) {
      if (h.tila === 'ovella') continue;
      // on the way they fan out to the side of the path where there is room
      const kantaa = h.tyyppi === 'kantaja' || h.tyyppi === 'kantaja2', s = h.tila === 'kulkee' && !kantaa ? h.sivu : 0;
      let x = h.x + Math.cos(h.suunta) * s, z = h.z - Math.sin(h.suunta) * s;
      if (s && !this.navi.kulkee(x, z)) { x = h.x; z = h.z; }
      const y = 0.09 + this.navi.nousu(x, z), d = v.etaisyys(x, y, z);
      if (d < 0) continue;
      v.ihminen(h.u, x, y, z, h.suunta, this._asentoPakolainen(h), d < 160);
      if (h.tyyppi === 'kantaja2') {   // the one being carried, between the two
        const mx = (h.x + h.pari.x) / 2, mz = (h.z + h.pari.z) / 2, a = nollaa(this._a);
        a.makaa = true; a.kadet[0][0] = -0.2; a.jalat[1][1] = 0.3;
        v.ihminen(h.uhri, mx, y + (h.tila === 'paikalla' ? 0.16 : 0.8), mz, h.suunta, a, d < 160);
      }
    }
    for (const h of this.parveke || []) {
      if (!this._ulkona(h) || h.talo.romahtanut || this.kartta.poissa(h.talo, h.x, h.y + 0.5, h.z)) continue;
      const d = v.etaisyys(h.x, h.y, h.z);
      if (d < 0 || d > 420) continue;
      const a = nollaa(this._a), s = t + h.vaihe;
      a.paa = Math.sin(s * 0.31) * 0.7; a.nojaus = 0.16; kasi(a, 0, 0.55, 0.9); kasi(a, 1, 0.55, 0.9);
      if (h.kuvaa > 0) { kasi(a, 1, 1.45, 0.75, -0.08); a.puhelin = true; a.paa = 0; a.nojaus = 0.08; }
      else if (this.siviilit.yo && Math.sin(s * 0.17) > 0.35) { kasi(a, 1, 0.6, 1.5, -0.05); a.puhelin = true; a.nyokkays = 0.4; }
      v.ihminen(h.u, h.x, h.y, h.z, h.suunta, a, d < 140);
    }
  }

  paivita(dt) {
    if (!dt) return;
    this.t += dt;
    const uhat = this.peli.varoitukset;
    for (const h of this.parveke || []) {
      h.kuvaa -= dt; h.sisalla -= dt; h.ulkona -= dt;
      if (h.tulee > 0) { h.tulee -= dt; if (h.tulee <= 0 && h.sisalla <= 0) h.kuvaa = 6 + R() * 7; }   // steps out, phone first
      // something is on its way: up come the phones (and a few step out to see it)
      if (uhat.length && h.sisalla <= 0 && h.kuvaa <= 0 && R() < dt * 1.5 && uhat.some((w) => Math.hypot(w.x - h.x, w.z - h.z) < 160)) {
        if (this._ulkona(h)) h.kuvaa = 6 + R() * 5;
        else if (R() < 0.25 && h.tulee <= 0) { h.tulee = 1 + R() * 3; h.ulkona = 25 + R() * 20; }
      }
    }
    this.tarkistus -= dt;
    if (this.tarkistus < 0) {
      this.tarkistus = 1;
      for (const talo of this.kartta.taloLista) {
        if (this.evakuoidut.has(talo)) continue;
        if (talo.palot?.length || (talo.hpMax && talo.hp < talo.hpMax * 0.45)) { this.evakuoi(talo); break; }
      }
    }
    this._liiku(dt);
  }
}
