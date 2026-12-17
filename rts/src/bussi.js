// The bus (ideas #27): line 1 comes up Otavankatu from the south, stops by the shops at the Telluskatu corner (the square
// itself is for walking), turns round at its last stop and goes back the way it came. Shooting
// or blasts near it and it stops dead in the street, the doors fly open and everyone tumbles out and runs for a door; a
// close hit leaves it burning where it stands. Visual only.
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';
import { KADUT, reitti, Ajoneuvo } from './ajoneuvot.js';
import { ulkonako, asento, nollaa, kasi, askel, kyykky } from './siviilit.js';

const R = Math.random, PI = Math.PI;
const valitse = (a) => a[Math.floor(R() * a.length)];

export class Bussi {
  constructor({ scene, kartta, navi, peli, ef, siviilit }) {
    Object.assign(this, { scene, kartta, navi, peli, ef, siviilit });
    this.r = reitti(KADUT.otava.slice(0, 13));
    const koti = this.r.lahin(84, 250).d, keski = this.r.lahin(62, 95).d, kaupat = this.r.lahin(70, -12).d;
    this.pysakit = [koti, keski, kaupat, this.r.pituus, kaupat, keski, 0];   // there, round, and back out of the map
    this.auto = null; this.odotus = 6; this.seisoo = 0; this.hylatty = false; this.vaki = []; this.t = 0; this.tarkistus = 0; this._a = asento(); this.nakyy = true; this.yo = false;
    siviilit.lisapiirrot.push((v) => this._piirra(v));
    const rajahdys = ef.rajahdys.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { this._pamaus(x, z, laji); return rajahdys(x, y, z, laji, ...muut); };
  }
  _pamaus(x, z, laji) {
    const a = this.auto;
    if (!a || a.rikki) return;
    const d = Math.hypot(a.x - x, a.z - z), sade = RAJAHTEET[laji]?.sade ?? 5;
    if (d < sade * 0.8 + 3.5) { this._hylkaa(); a.riko(this.ef); }
    else if (d < 55) this._hylkaa();
  }
  /** Everyone out. */
  _hylkaa() {
    if (this.hylatty || !this.auto) return;
    this.hylatty = true;
    this.auto.maali = this.auto.d + Math.max(-3, Math.min(3, this.auto.v * 0.4));   // brakes where it is
    this.ef.aani?.soita?.('kiljunta', this.auto.x, this.auto.z, { voima: 0.9 });
    const n = 12 + Math.floor(R() * 8);
    for (let i = 0; i < n; i++) this._matkustaja(true, i * 0.28 + R() * 0.3);
  }
  _matkustaja(pako, viive) {
    const h = { u: ulkonako(valitse(['arki', 'arki', 'nuori', 'mummo', 'pappa', 'huppari', 'verkkari', 'lapsi'])), viive, ovi: R() < 0.5 ? 4.7 : 0.2, tila: 'bussissa', pako, x: 0, z: 0, suunta: 0, vaihe: R() * 9, kaatuu: pako && R() < 0.35 ? 0.7 + R() : 0, kassi: R() < 0.5 };
    this.vaki.push(h);
  }
  _ulos(h) {
    const a = this.auto, ovi = a.maailmaan(-1.9, h.ovi);
    h.x = ovi.x; h.z = ovi.z;
    let paras = null, pd = Infinity;
    for (const o of this.siviilit.ovet) { const d = Math.hypot(o.x - h.x, o.z - h.z) + R() * 45; if (!o.talo?.romahtanut && d < pd) { pd = d; paras = o; } }
    h.kohde = paras; h.p = null; h.k = 0;
    h.suunta = Math.atan2(ovi.x - a.x, ovi.z - a.z);
    h.tila = h.kaatuu ? 'maassa' : 'kulkee';
  }
  _liiku(dt) {
    let haettu = false;
    for (let i = this.vaki.length - 1; i >= 0; i--) {
      const h = this.vaki[i];
      if (h.tila === 'bussissa') { if ((h.viive -= dt) <= 0 && this.auto) this._ulos(h); continue; }
      if (h.tila === 'maassa') { if ((h.kaatuu -= dt) <= 0) h.tila = 'kulkee'; continue; }
      if (!h.p) { if (haettu) continue; haettu = true; h.p = (h.kohde && this.navi.hae(h.x, h.z, h.kohde.x, h.kohde.z, 0)) || [{ x: h.x + (R() - 0.5) * 30, z: h.z + (R() - 0.5) * 30 }]; }
      const t = h.p[h.k], dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz), v = h.pako ? 4.2 * (h.u.tyyppi === 'mummo' ? 0.45 : 1) : h.u.nopeus, s = Math.min(d, v * dt);
      if (d > 0.05) { h.x += dx / d * s; h.z += dz / d * s; let e = Math.atan2(dx, dz) - h.suunta; e -= Math.round(e / (PI * 2)) * PI * 2; h.suunta += e * Math.min(1, dt * 8); }
      h.vaihe += s * (h.pako ? 2.1 : 3.8 / h.u.koko);
      if (d <= v * dt && ++h.k >= h.p.length) this.vaki.splice(i, 1);   // indoors
    }
  }
  _piirra(v) {
    if (!this.nakyy) return;
    for (const h of this.vaki) {
      if (h.tila === 'bussissa') continue;
      const y = 0.09 + this.navi.nousu(h.x, h.z), d = v.etaisyys(h.x, y, h.z);
      if (d < 0) continue;
      const a = nollaa(this._a);
      if (h.tila === 'maassa') { kyykky(a); a.nojaus = 1.15; kasi(a, 0, 1.6, 0.5, 0.25); kasi(a, 1, 1.6, 0.5, 0.25); }
      else { askel(a, h.vaihe, h.pako); if (h.kassi) { a.kassi = true; kasi(a, 1, a.kadet[1][0] * 0.25, 0.05, 0.14); } if (h.pako && !h.kassi && h.vaihe % 40 < 14) { kasi(a, 0, 2.5, 1.7, 0.35); kasi(a, 1, 2.5, 1.7, 0.35); } }
      v.ihminen(h.u, h.x, y, h.z, h.suunta, a, d < 160);
    }
  }
  paivita(dt, yo, kevyt) {
    this.yo = yo; this.nakyy = !kevyt;
    if (!dt) return;
    this.t += dt;
    if (!this.auto) {
      if ((this.odotus -= dt) > 0) return;
      this.auto = new Ajoneuvo(this.scene, 'bussi', this.r, { vx: 0, maksimi: 9, sivu: 1.5 });
      this.pysakki = 0; this.auto.maali = this.pysakit[0]; this.seisoo = 0; this.hylatty = false;
    }
    const a = this.auto;
    a.paivita(dt, yo);
    this._liiku(dt);
    if (a.rikki || this.hylatty) return;   // stays in the street for the rest of the game
    if ((this.tarkistus -= dt) < 0) {
      this.tarkistus = 0.5;
      if (this.peli.sotilaat.some((s) => s.hp > 0 && !s.talo && Math.hypot(s.x - a.x, s.z - a.z) < 20 && s.kohde)) this._hylkaa();
    }
    if (a.perilla) {
      if (this.pysakki >= this.pysakit.length - 1) { a.poista(); this.auto = null; this.odotus = 45 + R() * 60; return; }
      if (!this.seisoo) { this.seisoo = 7; const n = 1 + Math.floor(R() * 4); for (let i = 0; i < n; i++) this._matkustaja(false, 1 + i * 0.9); }
      if ((this.seisoo -= dt) <= 0) { this.seisoo = 0; a.maali = this.pysakit[++this.pysakki] ?? 0; }
    }
  }
}
