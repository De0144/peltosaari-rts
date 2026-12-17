// Enemy commander: buys squads, sends groups to take buildings (closest to its front first), shells buildings
// that hold player garrisons, calls rocket strikes on player concentrations. Sees only what its soldiers see.
import { RYHMAT, TUKI, PUOLI } from './saannot.js';

const EI_VAIKEUTTA = { hitaus: 1, isku: 1, ekaIsku: 150, rauha: 0 };
const PAINOT = { kivaari: 5, kk: 2.5, sinko: 2.5, tark: 1, laakari: 1.2, heitin: 1.4, vaunu: 1.1 };

export class Komentaja {
  constructor(peli, puoli = PUOLI.VIHU) {
    this.p = peli; this.puoli = puoli; this.aj = 3; this.iskuAj = 70; this.rng = peli.rng;
    this.saasto = 0;
    this.vartio = null;      // squad kept inside our HQ
    this.uhka = 0;           // enemy units seen near our HQ
    this.toive = null;       // squad type we are saving up for
    this.toiveAika = 0;
  }

  _valitseOsto() {
    const P = this.p.puolet[this.puoli];
    const omat = this.p.ryhmat.filter((r) => r.puoli === this.puoli && r.elossa.length);
    const lkm = {}; for (const r of omat) lkm[r.tyyppi.id] = (lkm[r.tyyppi.id] || 0) + 1;
    let paras = null, pp = -Infinity;
    // counter-picks from what our soldiers have seen of the enemy
    const vihu = 1 - this.puoli;
    const vaunuja = this.p.vaunut.filter((v) => v.puoli === vihu && v.toimii && this.p.aika - v.nahty[this.puoli] < 60).length;
    const varuskuntia = this.p.sotilaat.filter((u) => u.puoli === vihu && u.toimii && u.talo && this.p.aika - u.nahty[this.puoli] < 60).length;
    const kerroin = { sinko: 1 + vaunuja * 0.8, heitin: 1 + Math.min(2, varuskuntia / 6), vaunu: 1 + Math.min(1, varuskuntia / 10) };
    const varaa = P.tarvikkeet - this.saasto;
    // HQ under attack: take the best fighting squad we can afford right now
    if (this.uhka >= 2) {
      for (const t of RYHMAT) {
        if (t.hinta > varaa || !(t.id === 'kivaari' || t.id === 'kk' || t.id === 'sinko')) continue;
        const p = (PAINOT[t.id] || 1) * (kerroin[t.id] || 1) / (1 + (lkm[t.id] || 0)) + this.rng() * 0.8;
        if (p > pp) { pp = p; paras = t; }
      }
      if (paras) { this.toive = null; return paras; }
    }
    // otherwise pick a wanted squad from ALL types and save up for it (re-picked every 25 s); buying only the
    // cheapest affordable one made the AI spam medic pairs whenever it was short of supplies
    const taistelijat = omat.length - (lkm.laakari || 0);
    if (!this.toive || this.p.aika - this.toiveAika > 25) {
      for (const t of RYHMAT) {
        if (t.id === 'laakari' && (lkm.laakari || 0) >= Math.floor(taistelijat / 4)) continue;   // 1 medic pair per 4 squads
        const p = (PAINOT[t.id] || 1) * (kerroin[t.id] || 1) / (1 + (lkm[t.id] || 0)) + this.rng() * 0.8;
        if (p > pp) { pp = p; paras = t; }
      }
      this.toive = paras; this.toiveAika = this.p.aika;
    }
    const t = this.toive;
    if (!t || t.hinta > varaa) return null;
    this.toive = null;
    return t;
  }

  _vapaat() {
    return this.p.ryhmat.filter((r) => r.puoli === this.puoli && r !== this.vartio && !r._kotiin && !(r.puolustaa && this.uhka) && r.elossa.length && r.elossa.every((u) => !u.polku && !u.odottaa && !u.talo && u.tila === 'ok' && (!u.kasky || u.kasky.tyyppi === 'pommita' && u.kasky.talo.romahtanut)));
  }

  /** Mortar fire mission with an end: a 'tulita' order never ends by itself, and the squad would not count as free. */
  _tulita(r, x, z, kesto = 40) { this.p.kaskeTulita(r.elossa, x, z); r._tulitaLoppuu = this.p.aika + kesto; }

  /** Enemy attacking a building we hold (the HQ is _puolusta's): send the closest idle squads to strike back. */
  _vastaisku(vapaat) {
    const peli = this.p, varatut = new Set();
    if (!vapaat.length) return varatut;
    const uhatut = [];
    for (const q of peli.pisteet) {
      if (q.omistaja !== this.puoli || q.paamaja >= 0 || q.talo.romahtanut) continue;
      const t = q.talo; let n = 0, x = 0, z = 0;
      for (const u of peli.yksikot()) {
        if (u.puoli === this.puoli || !u.toimii || peli.aika - u.nahty[this.puoli] > 4) continue;
        if (Math.hypot(u.x - t.x, u.z - t.z) < 60) { n++; x += u.x; z += u.z; }
      }
      if (n >= 2) uhatut.push({ t, n, x: x / n, z: z / n });
    }
    uhatut.sort((a, b) => b.n - a.n);
    for (const h of uhatut.slice(0, 2)) {
      const et = (r) => { const k = r.keski; return k ? Math.hypot(k.x - h.x, k.z - h.z) : Infinity; };
      const ehd = vapaat.filter((r) => !varatut.has(r) && et(r) < 280).sort((a, b) => et(a) - et(b));
      for (const r of ehd.slice(0, Math.min(3, 1 + Math.floor(h.n / 4)))) {
        varatut.add(r); r.tavoite = h.t;
        if (r.tyyppi.id === 'heitin') this._tulita(r, h.x, h.z, 30);
        else peli.kaskeLiiku(r.elossa, h.t.x * 0.4 + h.x * 0.6, h.t.z * 0.4 + h.z * 0.6, true);
      }
    }
    return varatut;
  }

  /** Night infiltration: squads sent out in the dark hold their fire (no muzzle flash = seen only from half the
   *  distance) and run to the target; they open up 45 m out, when they take fire or lose a man, or after 90 s. */
  _hiivi() {
    const peli = this.p;
    for (const r of peli.ryhmat) {
      const h = r._hiipii;
      if (!h || r.puoli !== this.puoli) continue;
      const e = r.elossa.filter((u) => u.tila === 'ok'), k = r.keski;
      const tulessa = e.some((u) => u.uhka && peli.aika - u.uhka.t < 3);
      const perilla = k && Math.hypot(k.x - h.x, k.z - h.z) < 45;
      if (e.length && e.length >= h.n && !tulessa && !perilla && peli.yo && !r.puolustaa && !r._kotiin && r.tavoite === h.t && peli.aika - h.alku < 90) continue;
      r._hiipii = null;
      peli.asetaTulitus(r.elossa, 'vapaa');
      if (e.length && !r.puolustaa && !r._kotiin && r.tavoite === h.t) peli.kaskeLiiku(e, h.x, h.z, true);   // the assault itself
    }
  }

  /** Battered squads (40 % or less of their men up) fall back to the HQ, get reinforced there and go out again
   *  (after 60 s at home at the latest, money or not). */
  _kotiin() {
    const peli = this.p, P = peli.puolet[this.puoli], hq = P.paamaja;
    for (const r of peli.ryhmat) {
      if (r.puoli !== this.puoli || r.vaunu || r === this.vartio || !r.elossa.length) continue;
      const koko = r.tyyppi.miehet.length;
      if (koko < 3) continue;
      const pystyssa = r.elossa.filter((u) => u.tila === 'ok');
      const kotona = pystyssa.length && pystyssa.every((u) => u.talo === hq || Math.hypot(u.x - hq.x, u.z - hq.z) < 45);
      if (!r._kotiin) {
        if (pystyssa.length && pystyssa.length / koko <= 0.4 && !kotona && !hq.romahtanut && peli.aika - (r._kotiinAika ?? -999) > 120) {
          r._kotiin = true; r._kotiinAika = peli.aika; r._kotona = null; r.tavoite = null; r.puolustaa = false;
          peli.kaskePeraanny(pystyssa);
        }
        continue;
      }
      if (!kotona) { if (peli.aika - r._kotiinAika > 150) r._kotiin = false; continue; }   // never made it: give up
      r._kotona ??= peli.aika;
      const puuttuu = peli.puuttuvat(r).length;
      if (puuttuu && P.tarvikkeet - this.saasto >= peli.taydennysHinta(r, puuttuu)) peli.taydenna(this.puoli, r);
      if ((!peli.puuttuvat(r).length && r.elossa.length >= koko && r.elossa.every((u) => u.tila === 'ok')) || peli.aika - r._kotona > 60) {
        r._kotiin = false;
        peli.kaskePoistu(r.elossa.filter((u) => u.talo));
      }
    }
  }

  /** A walkable waypoint well off to one side of the straight line a -> (x, z). */
  _koukku(a, x, z) {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz) || 1;
    const puoli = this.rng() < 0.5 ? 1 : -1, sivu = 45 + this.rng() * 35;
    return this.p.navi.lahin(a.x + dx * 0.6 - dz / d * sivu * puoli, a.z + dz * 0.6 + dx / d * sivu * puoli, 20);
  }

  /** A pinned squad that still has smoke throws one between itself and whoever is shooting it (every 30 s at most). */
  _savuun() {
    const peli = this.p;
    for (const r of peli.ryhmat) {
      if (r.puoli !== this.puoli || r.vaunu || !r.elossa.length || peli.aika - (r._savuAika ?? -99) < 30) continue;
      const u = r.elossa.find((q) => q.tila === 'ok' && !q.talo && q.savut > 0 && q.lama > 55 && q.uhka && peli.aika - q.uhka.t < 4);
      if (!u || this.rng() > 0.5) continue;
      const dx = u.uhka.x - u.x, dz = u.uhka.z - u.z, d = Math.hypot(dx, dz) || 1;
      if (d < 12) continue;
      r._savuAika = peli.aika;
      peli.kaskeKranaatti([u], u.x + dx / d * 10, u.z + dz / d * 10, true);
    }
  }

  /** HQ defence: keep one squad garrisoned inside, and when the enemy shows up near the HQ pull the closest squads back. */
  _puolusta() {
    const peli = this.p, hq = peli.puolet[this.puoli].paamaja;
    const et = (q) => Math.hypot(q.x - hq.x, q.z - hq.z);
    let uhka = 0, ux = 0, uz = 0;
    for (const u of peli.yksikot()) {
      if (u.puoli === this.puoli || !u.toimii || peli.aika - u.nahty[this.puoli] > 6) continue;
      if (et(u) < 170) { uhka++; ux += u.x; uz += u.z; }
    }
    this.uhka = uhka;
    // garrison
    const hqPalaa = hq.palot?.length >= 2 || hq.romahtanut;
    if (hqPalaa) { /* no garrison in a burning HQ */ }
    else if (!this.vartio || !this.vartio.elossa.length) {
      const e = peli.ryhmat.filter((r) => r.puoli === this.puoli && !r.vaunu && r.elossa.length >= 2 && (r.tyyppi.id === 'kivaari' || r.tyyppi.id === 'kk'))
        .sort((a, b) => et(a.keski) - et(b.keski))[0];
      if (e && et(e.keski) < 260) { this.vartio = e; e.tavoite = hq; peli.kaskeTalo(e.elossa, hq); }
    } else if (this.vartio.elossa.every((u) => !u.talo && !u.polku && !u.odottaa)) peli.kaskeTalo(this.vartio.elossa, hq);
    // counter-attack in front of the HQ
    if (uhka >= 2) {
      ux /= uhka; uz /= uhka;
      const tx = hq.x * 0.55 + ux * 0.45, tz = hq.z * 0.55 + uz * 0.45;
      const tarvitaan = Math.min(7, 1 + Math.ceil(uhka / 3));
      const ryhmat = peli.ryhmat.filter((r) => r.puoli === this.puoli && r !== this.vartio && r.elossa.length && et(r.keski) < 480)
        .sort((a, b) => et(a.keski) - et(b.keski));
      let n = 0;
      for (const r of ryhmat) {
        if (n >= tarvitaan) break;
        n++;
        if (r.puolustaa && r.elossa.some((u) => u.polku || u.odottaa)) continue;
        r.puolustaa = true; r.tavoite = null;
        if (r.tyyppi.id === 'heitin') this._tulita(r, ux, uz, 30);
        else peli.kaskeLiiku(r.elossa, tx, tz, true);
      }
    } else for (const r of peli.ryhmat) if (r.puoli === this.puoli) r.puolustaa = false;
  }

  paivita(dt) {
    this.aj -= dt; this.iskuAj -= dt;
    if (this.aj > 0) return;
    const peli = this.p, P = peli.puolet[this.puoli];
    const vk = (this.puoli === PUOLI.VIHU && peli.vaikeusProfiili) || EI_VAIKEUTTA;   // difficulty only shapes the enemy
    this.aj = (2 + this.rng() * 1.5) * vk.hitaus;
    // finished mortar fire missions: the crews are free again
    for (const r of peli.ryhmat) {
      if (r.puoli !== this.puoli || !r._tulitaLoppuu || peli.aika < r._tulitaLoppuu) continue;
      r._tulitaLoppuu = 0;
      for (const u of r.elossa) if (u.kasky?.tyyppi === 'tulita') u.kasky = null;
      // shoot and scoot: mortar crews move 20-35 m so the return fire lands on an empty spot
      const k = r.keski, a = this.rng() * 6.283, d = 20 + this.rng() * 15;
      const q = k && peli.navi.lahin(k.x + Math.cos(a) * d, k.z + Math.sin(a) * d, 12);
      if (q && r.elossa.every((u) => !u.talo)) peli.kaskeLiiku(r.elossa, q.x, q.z);
    }
    this._savuun();
    // 1) buy (keep some for a rocket strike once the game has gone on a while)
    this.saasto = peli.aika > vk.ekaIsku && P.tukiAj.raketit <= 0 ? TUKI.raketit.hinta : 0;
    this._kotiin();
    this._hiivi();
    if (P.jono.length < 2) { const t = this._valitseOsto(); if (t) peli.osta(this.puoli, t.id); }
    this._puolusta();
    // evacuate burning buildings (they will collapse on the garrison)
    for (const t of peli.k.taloLista) {
      if (t.romahtanut || !t.palot?.length) continue;
      const omat = t.sisalla.filter((u) => u.puoli === this.puoli && u.toimii);
      if (omat.length && (t.palot.length >= 2 || t.hp < t.hpMax * 0.4)) { peli.kaskePoistu(omat); for (const u of omat) if (u.ryhma) u.ryhma.tavoite = null; }
    }
    // 2) targets: buildings not ours, ranked by distance from our HQ
    const hq = P.paamaja;
    const rauha = peli.aika < vk.rauha;   // easy mode: only neutral buildings for the first minutes
    if (rauha && peli.pisteet.filter((q) => q.omistaja === this.puoli).length >= (vk.rauhaTalot ?? 99)) return;   // ... a few of them
    const vhq = peli.puolet[1 - this.puoli].paamaja;   // ... and stays 150 m away from the player's HQ
    const pisteet = peli.pisteet.filter((q) => q.omistaja !== this.puoli && !(rauha && (q.omistaja !== null || q.paamaja >= 0 || Math.hypot(q.talo.x - vhq.x, q.talo.z - vhq.z) < 150)));
    if (!pisteet.length) return;
    const etais = (q) => Math.hypot(q.talo.x - hq.x, q.talo.z - hq.z);
    pisteet.sort((a, b) => etais(a) - etais(b));
    // 3) idle squads -> next target (2-3 squads per target), garrison some of what we hold
    const vapaat = this._vapaat();
    const varatut = this._vastaisku(vapaat);
    for (const r of vapaat) {
      if (varatut.has(r)) continue;
      const e = r.elossa;
      const k = r.keski;
      // squads standing on a building we own: some garrison it, the rest move on
      const oma = peli.pisteet.find((q) => q.omistaja === this.puoli && q.talo.sisalla.length < 2 && !q.talo.romahtanut && Math.hypot(q.talo.x - k.x, q.talo.z - k.z) < 40);
      if (oma && !r.vaunu && r.tyyppi.id === 'kivaari' && this.rng() < 0.35) { peli.kaskeTalo(e, oma.talo); continue; }
      const jo = new Map();
      for (const q of peli.ryhmat) if (q.puoli === this.puoli && q.tavoite) jo.set(q.tavoite, (jo.get(q.tavoite) || 0) + 1);
      const ehd = pisteet.slice(0, 6).filter((q) => (jo.get(q.talo) || 0) < 3);
      const kohde = ehd.length ? ehd[Math.floor(this.rng() * Math.min(ehd.length, 3))] : pisteet[0];
      r.tavoite = kohde.talo;
      const t = kohde.talo;
      // player garrison inside -> heavy weapons shell it, infantry attack-moves next to it
      const pelaajaSisalla = t.sisalla.some((u) => u.puoli !== this.puoli);
      if (r.vaunu || r.tyyppi.id === 'heitin' || (r.tyyppi.id === 'sinko' && pelaajaSisalla)) peli.kaskeHyokkaaTalo(e, t);
      else {
        const ovi = t.ovet[0] || t;
        const ox = ovi.x + (this.rng() - 0.5) * 10, oz = ovi.z + (this.rng() - 0.5) * 10;
        if (peli.yo && Math.hypot(k.x - ox, k.z - oz) > 80) {   // dark: sneak in with weapons tight
          peli.asetaTulitus(e, 'pida');
          peli.kaskeLiiku(e, ox, oz, false);
          r._hiipii = { t, x: ox, z: oz, n: e.filter((u) => u.tila === 'ok').length, alku: peli.aika };
        } else {
          // sometimes go round the flank instead of straight at it (not on HELPPO)
          const sivu = vk.isku <= 1 && Math.hypot(k.x - ox, k.z - oz) > 90 && this.rng() < 0.4 ? this._koukku(k, ox, oz) : null;
          if (sivu) { peli.kaskeLiiku(e, sivu.x, sivu.z, true); peli.kaskeLiiku(e, ox, oz, true, true); }
          else peli.kaskeLiiku(e, ox, oz, true);
        }
        // assaulting a garrisoned building: screen the approach with smoke when it is ready and affordable
        if ((pelaajaSisalla || kohde.omistaja === 1 - this.puoli) && P.tukiAj.savuverho <= 0 && P.tarvikkeet >= TUKI.savuverho.hinta + 20 && this.rng() < 0.5) {
          const sx = k.x * 0.4 + t.x * 0.6, sz = k.z * 0.4 + t.z * 0.6;
          peli.kaytaTuki(this.puoli, 'savuverho', sx, sz);
        }
      }
    }
    // 4) rocket strike on the biggest visible player cluster or garrison
    if (this.iskuAj <= 0 && peli.aika > vk.ekaIsku - 80 && P.tukiAj.raketit <= 0 && P.tarvikkeet >= TUKI.raketit.hinta) {
      let paras = null, pp = 0;
      for (const u of peli.sotilaat) {
        if (u.puoli === this.puoli || u.tila !== 'ok' || peli.aika - u.nahty[this.puoli] > 4) continue;
        let n = 0;
        peli.hajautus.lahella(u.talo ? u.talo.x : u.x, u.talo ? u.talo.z : u.z, 18, (q) => { if (q.puoli === u.puoli && q.tila === 'ok') n++; });
        // never on top of own troops
        let omia = 0;
        peli.hajautus.lahella(u.x, u.z, 30, (q) => { if (q.puoli === this.puoli && q.tila === 'ok') omia++; });
        if (omia === 0 && n > pp) { pp = n; paras = u; }
      }
      if (paras && pp >= 5) {
        const x = paras.talo ? paras.talo.x : paras.x, z = paras.talo ? paras.talo.z : paras.z;
        if (peli.kaytaTuki(this.puoli, 'raketit', x, z)) this.iskuAj = (80 + this.rng() * 50) * vk.isku;
      }
    }
  }
}
