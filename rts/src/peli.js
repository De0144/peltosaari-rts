// Game simulation: economy, production, orders, soldier behaviour ("soldiers that think": cover, suppression,
// buddy drag, medics, grenades), tanks, projectiles, explosions, garrisons, capture points, support strikes.
// Runs in fixed steps with the seeded RNG (this.rng); visual effects use vrng only.
import * as THREE from 'three';
import {
  PUOLI, PUOLEN_NIMI, PAAMAJA, TALOUS, ASEET, RAJAHTEET, RYHMAT, HEITIN, SINKO, KRANAATTI, VAUNU, TUKI, SAVU, SOTILAS, VALTAUS, KYVYT, RAUNIO, TALO, TAYDENNYS, KOKEMUS, POTERO, VAIKEUS,
  VALOAMMUS, ASEVALO,
} from './saannot.js';
import { Iskut, ILMAISKUT } from './iskut.js';
import { luoRng, Hajautus, clamp, kulmaEro, vrng } from './apu.js';
import { Sotilas, Ryhma, Vaunu, ARVOT } from './yksikot.js';

const _v = new THREE.Vector3();

export class Peli {
  constructor({ kartta, navi, tuho, ef, pd }) {
    this.k = kartta; this.navi = navi; this.tuho = tuho; this.ef = ef;
    this.rng = luoRng(20261216);
    this.aika = 0;
    this.sotilaat = []; this.vaunut = []; this.ryhmat = [];
    this.ammukset = []; this.savut = []; this.kraatterit = []; this.ajastimet = []; this.tulisuojat = [];
    this.iskut = new Iskut(this); ef.iskut = this.iskut;
    this.hiekka = false;
    this.poterot = []; this._poteroRuudut = new Map();   // foxholes: one per 2 m cell
    this.varoitukset = [];
    this.hajautus = new Hajautus(12);
    this.viestit = [];
    this.loppu = null;
    this.aani = null;
    // night (main.js sets peli.yo): street-lit 4 m cells, burning buildings and recent shooters are 'lit'
    this.yo = false; this._palavat = [];
    // cell -> indices of the lamps lighting it (a lamp that is shot out, falls or loses power stops counting)
    this._valoRuudut = new Map();
    (pd.valot || []).forEach((v, i) => {
      const x = v.p[0], z = -v.p[1], r = (v.sade_m || 8) * 1.1;
      for (let gx = Math.floor((x - r) / 4); gx <= Math.floor((x + r) / 4); gx++)
        for (let gz = Math.floor((z - r) / 4); gz <= Math.floor((z + r) / 4); gz++)
          if (Math.hypot(gx * 4 + 2 - x, gz * 4 + 2 - z) <= r) {
            const k = gx * 100000 + gz;
            if (!this._valoRuudut.has(k)) this._valoRuudut.set(k, []);
            this._valoRuudut.get(k).push(i);
          }
    });
    this.valoammukset = [];          // illumination rounds hanging under their parachutes (#16)
    this.rajahdysKuuntelijat = [];   // (x, y, z, laji, R, kevyt) after every blast's damage (civilians, gore): all weapons pass here
    this._keilassa = new Set(); this._keilaAj = 0;   // men standing in somebody's weapon light (#17)

    // capture points: the 32 capturable houses + both HQs
    const idt = new Set([...pd.vallattavat_talot.map((v) => v.id), ...PAAMAJA]);
    this.pisteet = [];
    for (const id of idt) {
      const t = kartta.talot.get(id);
      if (!t) { console.warn('vallattava talo puuttuu', id); continue; }
      const v = pd.vallattavat_talot.find((x) => x.id === id);
      this.pisteet.push({ talo: t, id, nimi: v ? v.osoite : t.nimi, tila: 0, omistaja: null, paamaja: PAAMAJA.indexOf(id) });
    }
    this.puolet = [0, 1].map((p) => {
      const t = kartta.talot.get(PAAMAJA[p]);
      const piste = this.pisteet.find((q) => q.id === PAAMAJA[p]);
      piste.omistaja = p; piste.tila = p === 0 ? 100 : -100;
      const ovi = t.ovet[0] || { x: t.x, z: t.z };
      const keski = { x: 30, z: 0 };
      const dx = keski.x - ovi.x, dz = keski.z - ovi.z, l = Math.hypot(dx, dz);
      const kokoon = navi.lahin(ovi.x + dx / l * 22, ovi.z + dz / l * 22, 30) || ovi;
      return { tarvikkeet: TALOUS.alku, jono: [], tukiAj: { raketit: 0, savuverho: 0 }, paamaja: t, ovi, kokoon, tappiot: 0, tapot: 0 };
    });
  }

  // ------------------------------------------------------------------------------------------------ helpers
  /** paikka = {x, z, ping, halytys}: the message is clickable (camera jumps there) and pings the minimap. */
  viesti(teksti, puoli = null, paikka = null) { this.viestit.push({ id: (this._vId = (this._vId || 0) + 1), teksti, puoli, aika: this.aika, x: paikka?.x, z: paikka?.z, ping: !!paikka?.ping, halytys: !!paikka?.halytys }); if (this.viestit.length > 30) this.viestit.shift(); if (this.aani?.viesti) this.aani.viesti(teksti, puoli); }
  yksikot() { return this.sotilaat.concat(this.vaunut); }
  nakyvissa(u, puoli = PUOLI.PELAAJA) {
    if (u.puoli === puoli) return true;
    if (u.tila === 'kuollut') return u.nahty[puoli] > -50;
    return this.aika - u.nahty[puoli] < 0.75;
  }
  savussa(ax, az, bx, bz) {
    for (const s of this.savut) {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? clamp(((s.x - ax) * dx + (s.z - az) * dz) / l2, 0, 1) : 0;
      const d = Math.hypot(ax + dx * t - s.x, az + dz * t - s.z);
      if (d < s.r * Math.min(1, (s.loppu - this.aika) / 6 + 0.3)) return true;
    }
    return false;
  }

  /** Window position of a garrisoned soldier towards (tx, tz). */
  ikkuna(s, tx, tz) {
    const t = s.talo;
    if (s._ikk && s._ikk.t === t && Math.hypot(s._ikk.tx - tx, s._ikk.tz - tz) < 6) return s._ikk.p;
    const kerrokset = Math.max(1, Math.floor((t.romahtanut ? t.raunio : t.korkeus) / 2.9));
    const h = 1.4 + ((s.id % kerrokset) * 2.9);
    const o = this.k.osuma(tx, h, tz, t.x, h, t.z, null, true);
    let p;
    if (o && o.talo === t && !(t.palat && this.k.taloKohdassa(o.piste.x + (tx - o.piste.x) * 0.02, o.piste.z + (tz - o.piste.z) * 0.02) === t && this.k.poissa(t, o.piste.x, h + 1, o.piste.z))) {
      const dx = tx - o.piste.x, dz = tz - o.piste.z, l = Math.hypot(dx, dz) || 1;
      p = { x: o.piste.x + dx / l * 0.7, y: h, z: o.piste.z + dz / l * 0.7 };
    } else p = { x: t.ovet[0]?.x ?? t.x, y: 1.4, z: t.ovet[0]?.z ?? t.z };
    s._ikk = { t, tx, tz, p };
    return p;
  }
  silmaPiste(s, tx, tz) {
    if (s.talo) return this.ikkuna(s, tx, tz);
    return { x: s.x, y: s.y + s.silma(), z: s.z };
  }
  rintaPiste(u, fx, fz) {
    if (u.talo) return this.ikkuna(u, fx, fz);
    return { x: u.x, y: u.y + u.rinta(), z: u.z };
  }
  /** Night: is u visible from far (under a street light, near a burning building, or just fired)? */
  valaistu(u) {
    if (this.aika - (u._ampui ?? -99) < 2.5) return true;
    if (u.valoPaalla || this._keilassa.has(u)) return true;   // own weapon light on, or caught in someone's beam
    const x = u.talo ? u.talo.x : u.x, z = u.talo ? u.talo.z : u.z;
    if (u.talo?.palot?.length) return true;
    const lamput = this._valoRuudut.get(Math.floor(x / 4) * 100000 + Math.floor(z / 4));
    if (lamput) {
      const yv = this.ef.yovalot;
      if (!yv) return true;
      for (const i of lamput) if (yv.palaa(i)) return true;
    }
    for (const f of this.valoammukset) if (Math.hypot(f.x - x, f.z - z) < f.sade) return true;
    for (const t of this._palavat) { const b = t.bbox; if (x > b.x0 - 15 && x < b.x1 + 15 && z > b.z0 - 15 && z < b.z1 + 15) return true; }
    return false;
  }
  nakee(s, u) {
    const a = this.silmaPiste(s, u.x, u.z), b = this.rintaPiste(u, s.x, s.z);
    let maxD = s.vaunu ? 140 : (s.rooli === 'tark' ? 160 : SOTILAS.nako);
    if (this.yo && !this.valaistu(u)) maxD *= 0.5;   // in the dark you only see what is close
    if (Math.hypot(b.x - a.x, b.z - a.z) > maxD) return false;
    if (this.savussa(a.x, a.z, b.x, b.z)) return false;
    return this.k.nakyy(a.x, a.y, a.z, b.x, b.y, b.z, s.talo || u.talo);
  }

  // ------------------------------------------------------------------------------------------------ spawning
  osta(puoli, tyyppiId) {
    const t = RYHMAT.find((r) => r.id === tyyppiId);
    const P = this.puolet[puoli];
    if (!t || P.tarvikkeet < t.hinta || P.jono.length >= 6) return false;
    P.tarvikkeet -= t.hinta;
    P.jono.push({ tyyppi: t, jaljella: t.aika, kesto: t.aika });
    return true;
  }
  /** Start-screen difficulty: enemy income, AI tempo, rocket strikes, enemy starting squads, player's extra supplies. */
  asetaVaikeus(avain) {
    const v = VAIKEUS[avain] || VAIKEUS['1'];
    this.vaikeus = v.tulo; this.vaikeusProfiili = v;
    if (this._vaikeusAsetettu) return;   // squads and supplies change only once
    this._vaikeusAsetettu = true;
    for (const id of v.pois) {
      const r = this.ryhmat.find((q) => q.puoli === PUOLI.VIHU && q.tyyppi.id === id && !q.vaunu);
      if (!r) continue;
      for (let i = this.sotilaat.length - 1; i >= 0; i--) if (this.sotilaat[i].ryhma === r) this.sotilaat.splice(i, 1);
      this.ryhmat.splice(this.ryhmat.indexOf(r), 1);
    }
    for (const id of v.lisa) this.synny(PUOLI.VIHU, RYHMAT.find((q) => q.id === id));
    this.puolet[PUOLI.PELAAJA].tarvikkeet += v.pelaaja;
  }
  /** Roles a squad has lost (the wounded still count as members) minus men already on their way. */
  puuttuvat(r) {
    if (!r || r.vaunu || !r.tyyppi.miehet) return [];
    const jaljella = r.jasenet.filter((s) => s.tila !== 'kuollut').map((s) => s.rooli);
    for (const j of this.puolet[r.puoli].jono) if (j.taydennys === r) jaljella.push(...j.roolit);
    const puuttuu = [];
    for (const rooli of r.tyyppi.miehet) { const i = jaljella.indexOf(rooli); if (i >= 0) jaljella.splice(i, 1); else puuttuu.push(rooli); }
    return puuttuu;
  }
  taydennysHinta(r, n) { return Math.ceil(r.tyyppi.hinta / r.tyyppi.miehet.length * TAYDENNYS.kerroin) * n; }
  /** Reinforce a depleted squad: paid now, the men come out of the HQ through the production queue. */
  taydenna(puoli, r) {
    const P = this.puolet[puoli];
    if (!r || r.puoli !== puoli || r.vaunu || !r.elossa.length || P.jono.length >= 6) return false;
    const roolit = this.puuttuvat(r);
    if (!roolit.length) return false;
    const hinta = this.taydennysHinta(r, roolit.length);
    if (P.tarvikkeet < hinta) return false;
    P.tarvikkeet -= hinta;
    const aika = Math.max(3, roolit.length * TAYDENNYS.aika_mies);
    P.jono.push({ tyyppi: r.tyyppi, taydennys: r, roolit, jaljella: aika, kesto: aika });
    return true;
  }
  _taydennysSaapuu(puoli, j) {
    const P = this.puolet[puoli], r = j.taydennys;
    const malli = r.jasenet.find((q) => q.tila === 'ok');
    const uudet = j.roolit.map((rooli, i) => {
      const p = this.navi.lahin(P.ovi.x + (i % 3 - 1) * 1.2, P.ovi.z + Math.floor(i / 3) * 1.2, 12) || P.ovi;
      const s = new Sotilas(puoli, rooli, r, p.x, p.z);
      if (malli) { s.asentoTila = malli.asentoTila; s.tulitus = malli.tulitus; }
      r.jasenet.push(s); this.sotilaat.push(s);
      return s;
    });
    const luo = malli || r.jasenet.find((q) => q.tila !== 'kuollut' && !uudet.includes(q));   // else to the wounded
    if (luo?.talo && !luo.talo.romahtanut) this.kaskeTalo(uudet, luo.talo);
    else if (luo) this.kaskeLiiku(uudet, luo.x, luo.z);
    else this.kaskeLiiku(uudet, P.kokoon.x, P.kokoon.z);
    if (puoli === PUOLI.PELAAJA) this.viesti(`${r.tyyppi.nimi}: täydennys (${uudet.length}) matkalla`, puoli, { x: P.ovi.x, z: P.ovi.z });
  }
  synny(puoli, tyyppi) {
    const P = this.puolet[puoli];
    const r = new Ryhma(puoli, tyyppi);
    this.ryhmat.push(r);
    if (tyyppi.vaunu) {
      const p = this.navi.lahin(P.ovi.x, P.ovi.z, 40, 2) || P.ovi;
      const v = new Vaunu(puoli, r, p.x, p.z);
      r.vaunu = v; this.vaunut.push(v);
      this.liikuta(v, P.kokoon.x + (this.rng() - 0.5) * 10, P.kokoon.z + (this.rng() - 0.5) * 10);
    } else {
      tyyppi.miehet.forEach((rooli, i) => {
        const p = this.navi.lahin(P.ovi.x + (i % 3 - 1) * 1.2, P.ovi.z + Math.floor(i / 3) * 1.2, 12) || P.ovi;
        const s = new Sotilas(puoli, rooli, r, p.x, p.z);
        r.jasenet.push(s); this.sotilaat.push(s);
      });
      this.kaskeLiiku(r.jasenet, P.kokoon.x + (this.rng() - 0.5) * 14, P.kokoon.z + (this.rng() - 0.5) * 14);
    }
    if (puoli === PUOLI.PELAAJA) this.viesti(`${tyyppi.nimi} valmiina`, puoli, { x: P.kokoon.x, z: P.kokoon.z });
    return r;
  }

  // ------------------------------------------------------------------------------------------------ orders
  /** Rally point for new squads of this side. */
  asetaKokoon(puoli, x, z) { const p = this.navi.lahin(x, z, 20); if (p) this.puolet[puoli].kokoon = p; return !!p; }
  liikuta(u, x, z, kasky = null) {
    u.kasky = kasky || { tyyppi: 'liiku', x, z };
    const id = (u._polkuId = (u._polkuId || 0) + 1);
    u.odottaa = true;
    this.navi.pyyda(u.x, u.z, x, z, u.vaunu ? 2 : 0, (p) => {
      if (u._polkuId !== id) return;
      u.odottaa = false;
      u.polku = p; u.pi = 0;
    });
  }
  pysayta(u) { u.polku = null; u._polkuId = (u._polkuId || 0) + 1; u.odottaa = false; }

  /** Spread a group over formation slots around (x, z), preferring cover cells. */
  /** jonoon (Shift): units that are already on the move get this as their next waypoint instead. */
  kaskeLiiku(yks, x, z, hyokkaa = false, jonoon = false) {
    const elossa = yks.filter((u) => u.toimii);
    if (!elossa.length) return;
    for (const u of elossa) { u.tulisuoja = null; u._tulenJalkeen = null; }
    let cx = 0, cz = 0; for (const u of elossa) { cx += u.x; cz += u.z; } cx /= elossa.length; cz /= elossa.length;
    if (hyokkaa && this.aani?.rynnakko) this.aani.rynnakko(cx, cz, elossa[0].puoli, elossa.filter((u) => !u.vaunu).length);
    let fx = x - cx, fz = z - cz; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const rx = -fz, rz = fx;
    const n = elossa.length, sarakkeet = Math.ceil(Math.sqrt(n * 2));
    const paikat = [];
    for (let i = 0; i < n; i++) {
      const c = (i % sarakkeet) - (sarakkeet - 1) / 2, r = Math.floor(i / sarakkeet);
      let px = x + rx * c * 2.6 - fx * r * 2.6, pz = z + rz * c * 2.6 - fz * r * 2.6;
      // snap to a nearby cover cell if there is one
      let paras = null, pd = Infinity;
      for (let k = 0; k < 14; k++) {
        const a = k * 2.39996, rr = Math.sqrt((k + 0.5) / 14) * 3.2;
        const qx = px + Math.cos(a) * rr, qz = pz + Math.sin(a) * rr;
        if (!this.navi.kulkee(qx, qz)) continue;
        const e = this.navi.esteelle(qx, qz);
        if (e <= 1.5 && rr < pd && !paikat.some((p) => Math.hypot(p.x - qx, p.z - qz) < 1.3)) { pd = rr; paras = { x: qx, z: qz }; }
      }
      paikat.push(paras || this.navi.lahin(px, pz, 10) || { x: px, z: pz });
    }
    const vapaat = paikat.slice();
    for (const u of elossa) {
      let bi = 0, bd = Infinity;
      vapaat.forEach((p, i) => { const d = Math.hypot(p.x - u.x, p.z - u.z); if (d < bd) { bd = d; bi = i; } });
      const p = vapaat.splice(bi, 1)[0];
      const kasky = u.vaunu ? { tyyppi: hyokkaa ? 'hyokkaa' : 'liiku', x, z } : { tyyppi: hyokkaa ? 'hyokkaa' : 'liiku', x: p.x, z: p.z, suoja: true };
      if (jonoon && (u.polku || u.odottaa || u.jono?.length || u._jatka)) { (u.jono || (u.jono = [])).push(kasky); continue; }   // still on the move
      if (!jonoon) u.jono = null;
      if (u.talo && !u.vaunu) this._poistuTalosta(u);
      u.raahattava = null; u.hoidettava = null;
      u.suoja = null;
      this.liikuta(u, kasky.x, kasky.z, kasky);
    }
  }
  /** Next queued waypoint (Shift+right click) once the current move is done. */
  _seuraavaJonosta(u) {
    const k = u.jono.shift();
    if (!u.jono.length) u.jono = null;
    if (u.talo && !u.vaunu) this._poistuTalosta(u);
    u.suoja = null;
    this.liikuta(u, k.x, k.z, k);
  }
  kaskeTalo(yks, talo) {
    if (talo.romahtanut) return this.kaskeLiiku(yks, talo.x, talo.z);
    const ovi = talo.ovet[0] || { x: talo.x, z: talo.z };
    for (const u of yks) {
      if (!u.toimii) continue;
      u.jono = null;
      if (u.vaunu) { this.kaskeHyokkaaTalo([u], talo); continue; }
      if (u.talo === talo) continue;
      if (u.talo) this._poistuTalosta(u);
      const o = talo.ovet.reduce((a, b) => (Math.hypot(b.x - u.x, b.z - u.z) < Math.hypot(a.x - u.x, a.z - u.z) ? b : a), ovi);
      this.liikuta(u, o.x, o.z, { tyyppi: 'talo', talo, x: o.x, z: o.z });
    }
  }
  kaskeHyokkaaTalo(yks, talo) {
    for (const u of yks) {
      if (!u.toimii) continue;
      u.jono = null;
      u.kasky = { tyyppi: 'pommita', talo };
      if (u.talo && !u.vaunu) continue;
      const d = Math.hypot(talo.x - u.x, talo.z - u.z);
      const kant = u.vaunu ? VAUNU.tykki.kantama : u.r.heitin ? HEITIN.kantama : u.sinko ? SINKO.kantama : u.ase.kantama;
      if (d > kant * 0.8) {
        const t = (d - kant * 0.6) / d;
        const p = this.navi.lahin(u.x + (talo.x - u.x) * t, u.z + (talo.z - u.z) * t, 25, u.vaunu ? 2 : 0);
        if (p) this.liikuta(u, p.x, p.z, { tyyppi: 'pommita', talo });
      } else this.pysayta(u);
    }
  }
  kaskeTulita(yks, x, z) {
    for (const u of yks) {
      if (!u.toimii) continue;
      if (u.r?.heitin || u.vaunu) { u.kasky = { tyyppi: 'tulita', x, z }; u.jono = null; this.pysayta(u); }
    }
  }
  /** Mortar squads: fire an illumination round over (x, z). false = no mortar in range / still reloading. */
  kaskeValoammus(yks, x, z) {
    let ok = false;
    for (const u of yks) {
      if (!u.toimii || !u.r?.heitin || u.talo) continue;
      if ((u.ryhma.kyky?.valo || 0) > this.aika) continue;
      const d = Math.hypot(x - u.x, z - u.z);
      if (d > VALOAMMUS.kantama || d < VALOAMMUS.minimi) continue;
      u.kasky = { tyyppi: 'valo', x, z }; u.jono = null; this.pysayta(u); ok = true;
    }
    return ok;
  }
  /** Weapon lights of the selected squads: on if any of them is off, otherwise all off. Returns the new state. */
  kaskeValo(yks) {
    const ryhmat = new Set(yks.filter((u) => !u.vaunu && u.ryhma && !u.r.heitin && !u.r.laakari).map((u) => u.ryhma));
    if (!ryhmat.size) return null;
    const paalle = [...ryhmat].some((r) => !r.valo);
    for (const r of ryhmat) r.valo = paalle;
    this._keilaAj = 0;
    if (this.aani && this.yo) { const c = [...ryhmat][0].keski; if (c) this.aani.isku?.('asevalo', c.x, c.z, { paalla: paalle }); }
    return paalle;
  }
  kaskeKohde(yks, kohde) {
    for (const u of yks) {
      if (!u.toimii) continue;
      u.kasky = { tyyppi: 'kohde', kohde }; u.jono = null;
      u.kohde = kohde;
      if (!u.talo) this.liikuta(u, kohde.x, kohde.z, { tyyppi: 'kohde', kohde });
    }
  }
  kaskeKranaatti(yks, x, z, savu = false) {
    const ehdokkaat = yks.filter((u) => u.toimii && !u.vaunu && (savu ? u.savut > 0 : u.kranaatit > 0));
    if (!ehdokkaat.length) return false;
    ehdokkaat.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const u = ehdokkaat[0];
    u.kasky = { tyyppi: savu ? 'savu' : 'kranaatti', x, z };
    if (Math.hypot(u.x - x, u.z - z) > KRANAATTI.kantama) this.liikuta(u, x, z, u.kasky);
    return true;
  }
  /** Retreat: out of the building, run back into our HQ (full -> along its walls), no stopping on the way.
   *  Tanks fall back to the rally point. A new order cancels it (the flag lives on the order). */
  kaskePeraanny(yks) {
    const elossa = yks.filter((u) => u.toimii);
    if (!elossa.length) return;
    for (const u of elossa) u.jono = null;
    const P = this.puolet[elossa[0].puoli], hq = P.paamaja;
    const jalka = elossa.filter((u) => !u.vaunu), vaunut = elossa.filter((u) => u.vaunu);
    for (const u of jalka) if (u.talo && u.talo !== hq) this._poistuTalosta(u);
    const ulkona = jalka.filter((u) => !u.talo);
    if (ulkona.length) {
      if (hq.romahtanut) this.kaskeLiiku(ulkona, P.kokoon.x, P.kokoon.z); else this.kaskeTalo(ulkona, hq);
      for (const u of ulkona) { u.hoidettava = null; if (u.kasky) u.kasky.peraanny = true; }
    }
    if (vaunut.length) this.kaskeLiiku(vaunut, P.kokoon.x, P.kokoon.z);
  }
  /** Squad ability: 'rynnakko' or 'tulisuoja' (at x, z). Returns how many squads used it. */
  kyky(yks, laji, x = 0, z = 0) {
    const K = KYVYT[laji], ryhmat = new Map();
    for (const u of yks) {
      if (!u.toimii || u.vaunu || u.r.heitin || u.r.laakari) continue;
      if (laji === 'rynnakko' && u.talo) continue;
      if (laji === 'tulisuoja' && Math.hypot(x - u.x, z - u.z) > Math.min(K.kantama, u.ase.kantama)) continue;
      if ((u.ryhma.kyky?.[laji] || 0) > this.aika) continue;
      if (!ryhmat.has(u.ryhma)) ryhmat.set(u.ryhma, []);
      ryhmat.get(u.ryhma).push(u);
    }
    for (const [r, miehet] of ryhmat) {
      (r.kyky ??= {})[laji] = this.aika + K.lataus;
      for (const u of miehet) {
        if (laji === 'rynnakko') { u.kiri = this.aika + K.kesto; u.lama = 0; u.tulisuoja = null; }
        else {
          u.tulisuoja = { x, z, loppu: this.aika + K.kesto };
          if (!u.talo) {   // stop to fire, then carry on with the order afterwards
            if (u.kasky?.x !== undefined && ['liiku', 'hyokkaa', 'suojaan'].includes(u.kasky.tyyppi)) u._tulenJalkeen = u.kasky;
            this.pysayta(u); u.kasky = null;
          }
        }
      }
      if (laji === 'tulisuoja') this.tulisuojat.push({ x, z, puoli: r.puoli, loppu: this.aika + K.kesto, ampujat: miehet });
    }
    return ryhmat.size;
  }
  _paivitaTulisuojat(dt) {
    const K = KYVYT.tulisuoja;
    for (let i = this.tulisuojat.length - 1; i >= 0; i--) {
      const t = this.tulisuojat[i];
      const ampujat = t.ampujat.filter((u) => u.toimii && u.tulisuoja && !u.liikkuu);
      if (this.aika >= t.loppu || !ampujat.length) { this.tulisuojat.splice(i, 1); continue; }
      const voima = Math.min(1.2, ampujat.length / 4);
      this.hajautus.lahella(t.x, t.z, K.sade, (q) => {
        if (q.puoli === t.puoli || q.vaunu || q.tila === 'kuollut') return;
        q.lama = Math.min(100, q.lama + K.lama * voima * dt * (q.talo ? 0.6 : 1));
        q.uhka = { x: ampujat[0].x, z: ampujat[0].z, t: this.aika };
      });
    }
  }
  kaskeSeis(yks) { for (const u of yks) { u.tulisuoja = null; u._tulenJalkeen = null; this.pysayta(u); u.kasky = null; u.jono = null; u.raahattava = null; u.hoidettava = null; } }
  kaskePoistu(yks) { for (const u of yks) if (u.talo) this._poistuTalosta(u); }
  asetaAsento(yks, tila) { for (const u of yks) u.asentoTila = tila; }
  asetaTulitus(yks, tila) { for (const u of yks) u.tulitus = tila; }

  _menaTaloon(s, t) {
    if (t.romahtanut || t.sisalla.length >= t.paikat) return false;
    const vihu = t.sisalla.find((u) => u.puoli !== s.puoli && u.elossa);
    if (vihu) return false;
    s.talo = t; t.sisalla.push(s); s.polku = null; s.suoja = null; s.asento = 'seiso'; s._ikk = null;
    this.aani?.taloon?.(s, t);
    return true;
  }
  /** Foxholes: standing still in the open for POTERO.aika seconds digs one (sandbags on hard ground). In one =
   *  harder to hit, tougher against blasts. The hole stays where it is for anyone who stops in it. */
  _potero(s, dt) {
    if (s.talo || s.liikkuu || s.polku || s.odottaa) { s.paikallaan = 0; s.poterossa = false; return; }
    s.paikallaan = (s.paikallaan || 0) + dt;
    const avain = (Math.floor(s.x / 2) + 5000) * 10000 + Math.floor(s.z / 2) + 5000;
    let p = this._poteroRuudut.get(avain);
    if (!p && s.paikallaan >= POTERO.aika && !s.r.heitin) {
      const pinta = this.k.pinta(s.x, s.z);
      const kk = this.puolet[s.puoli].kokoon;   // not at the rally point: fresh squads waiting there would ring the base with holes
      if (pinta !== 'vesi' && !this.navi.rauniossa(s.x, s.z) && Math.hypot(s.x - kk.x, s.z - kk.z) > 30) {
        p = { x: s.x, z: s.z, suunta: s.suunta, kova: pinta === 'asfaltti' || pinta === 'kiveys', avain };
        this.poterot.push(p); this._poteroRuudut.set(avain, p);
        if (this.poterot.length > POTERO.max) { const vanha = this.poterot.shift(); this._poteroRuudut.delete(vanha.avain); }
        this.poteroVersio = (this.poteroVersio || 0) + 1;
      }
    }
    s.poterossa = !!p && Math.hypot(p.x - s.x, p.z - s.z) < 1.5;
  }
  /** Kills raise a squad's level (KOKEMUS.rajat); the player hears about it. */
  _kokemus(r, n) {
    r.tapot = (r.tapot || 0) + n;
    const taso = KOKEMUS.rajat.filter((k) => r.tapot >= k).length;
    if (taso <= (r.taso || 0)) return;
    r.taso = taso;
    const k = r.keski;
    if (r.puoli === PUOLI.PELAAJA && k) this.viesti(`${r.kutsu} (${r.tyyppi.nimi}): ${ARVOT[taso]} ${'★'.repeat(taso)} – ${r.tapot} tappoa`, 0, { x: k.x, z: k.z, ping: true });
  }
  /** A player squad or garrison that has not been hit for 30 s comes under fire: report it (where, clickable). */
  _tulenAlla(u) {
    const avain = u.talo || u.ryhma; if (!avain) return;
    const ed = avain._osuttu ?? -99; avain._osuttu = this.aika;
    if (this.aika - ed < 30 || this.aika - (this._tulenAllaViesti ?? -99) < 8) return;
    this._tulenAllaViesti = this.aika;
    const t = u.talo;
    this.viesti(t ? `${t.nimi || t.id}: varuskunta tulen alla` : `${u.ryhma.tyyppi.nimi} tulen alla`, 0, { x: t ? t.x : u.x, z: t ? t.z : u.z, ping: true, halytys: true });
  }
  /** Building full (or held by the enemy): spread along its walls instead of crowding the door. */
  _seinustalle(s, t) {
    if (t.romahtanut) return;
    const b = t.bbox, w = b.x1 - b.x0, h = b.z1 - b.z0, piiri = 2 * (w + h);
    const i = (t._seinalla = (t._seinalla || 0) + 1);
    let f = ((i * 0.618034) % 1) * piiri, px, pz;
    if (f < w) { px = b.x0 + f; pz = b.z0 - 1.4; }
    else if ((f -= w) < h) { px = b.x1 + 1.4; pz = b.z0 + f; }
    else if ((f -= h) < w) { px = b.x1 - f; pz = b.z1 + 1.4; }
    else { f -= w; px = b.x0 - 1.4; pz = b.z1 - f; }
    const p = this.navi.lahin(px, pz, 8);
    if (p) this.liikuta(s, p.x, p.z, { tyyppi: 'suojaan', x: p.x, z: p.z, suoja: true });
    if (s.puoli === 0 && t.sisalla.length >= t.paikat && this.aika - (t._tayteenViesti || -99) > 20) {
      t._tayteenViesti = this.aika;
      this.viesti(`${t.nimi || 'Talo'} täynnä (${t.paikat}) – loput seinustoille suojaan`, 0, { x: t.x, z: t.z });
    }
  }
  _poistuTalosta(s) {
    const t = s.talo; if (!t) return;
    this.aani?.talosta?.(s, t);
    t.sisalla = t.sisalla.filter((u) => u !== s);
    s.talo = null;
    const o = t.ovet.length ? t.ovet.reduce((a, b) => (Math.hypot(b.x - s.x, b.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? b : a)) : this.navi.lahin(t.x, t.z, 40);
    const p = this.navi.lahin(o.x + (this.rng() - 0.5) * 2, o.z + (this.rng() - 0.5) * 2, 8) || o;
    s.x = p.x; s.z = p.z;
  }

  // ------------------------------------------------------------------------------------------------ support
  kaytaTuki(puoli, laji, x, z) {
    const T = TUKI[laji], P = this.puolet[puoli], vapaa = this.hiekka && puoli === 0;
    if (!vapaa) {
      if (P.tarvikkeet < T.hinta || (P.tukiAj[laji] || 0) > 0) return false;
      P.tarvikkeet -= T.hinta; P.tukiAj[laji] = T.latautuminen;
    }
    const alku = this.aika + T.viive;
    if (ILMAISKUT.includes(laji)) {   // an aircraft delivers it (iskut.js)
      this.varoitukset.push({ x, z, r: T.hajonta, alku, loppu: alku + 3, laji, puoli });
      this.iskut.tilaa(puoli, laji, x, z);
      this.viesti(`${T.nimi} tulossa`, puoli, { x, z, ping: puoli === 1 });
      return true;
    }
    this.varoitukset.push({ x, z, r: T.hajonta, alku, loppu: alku + T.kesto + 2, laji, puoli });
    for (let i = 0; i < T.maara; i++) {
      const tt = alku + (i / T.maara) * T.kesto + this.rng() * 0.3;
      const a = this.rng() * 6.283, d = Math.abs(this.rng.normaali()) * T.hajonta * 0.55;
      this.ajastimet.push({ aika: tt, f: () => {
        if (laji === 'raketti' || laji === 'raketit') this._raketti(puoli, x + Math.cos(a) * d, z + Math.sin(a) * d);
        else this._ammu('savu', puoli, null, { x: x + Math.cos(a) * d * 0.9, y: 60, z: z + Math.sin(a) * d * 0.9 }, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }, 2.0, 40);
      } });
    }
    this.viesti(`${T.nimi} tulossa`, puoli, { x, z, ping: puoli === 1, halytys: puoli === 1 && laji === 'raketit' });
    if (this.aani) this.aani.ilmoitus(laji === 'raketit' ? 'raketit' : 'savu', puoli);
    return true;
  }
  _raketti(puoli, x, z) {
    const lahto = puoli === 0 ? { x: 900, y: 260, z: -150 + this.rng() * 300 } : { x: -900, y: 260, z: -150 + this.rng() * 300 };
    const y = this.k.korkeus(x, z);
    const d = Math.hypot(x - lahto.x, y - lahto.y, z - lahto.z);
    this.ammukset.push({ laji: 'raketti', puoli, x: lahto.x, y: lahto.y, z: lahto.z, sx: lahto.x, sy: lahto.y, sz: lahto.z, ex: x, ey: y, ez: z, t: 0, T: d / 170, suora: true, jalki: 0 });
  }

  // ------------------------------------------------------------------------------------------------ projectiles
  /** Launch a projectile. ballistic: kesto T and apex korkeus; direct: speed (nopeus). */
  _ammu(laji, puoli, lahde, a, b, T, kaari = 0, nopeus = 0) {
    const ey = b.y ?? this.k.korkeus(b.x, b.z);
    if (nopeus) {
      const d = Math.hypot(b.x - a.x, (b.y ?? 1) - a.y, b.z - a.z);
      T = d / nopeus;
    }
    const pa = { laji, puoli, lahde, x: a.x, y: a.y, z: a.z, sx: a.x, sy: a.y, sz: a.z, ex: b.x, ey: b.y ?? ey, ez: b.z, t: 0, T, kaari, suora: !!nopeus, jalki: 0 };
    if (nopeus) {   // direct fire: extend past the aim point so it flies until it hits something
      const k = 1.6;
      pa.ex = a.x + (b.x - a.x) * k; pa.ey = a.y + ((b.y ?? 1) - a.y) * k; pa.ez = a.z + (b.z - a.z) * k; pa.T *= k;
    }
    this.ammukset.push(pa);
    return pa;
  }

  _paivitaAmmukset(dt) {
    for (let i = this.ammukset.length - 1; i >= 0; i--) {
      const a = this.ammukset[i];
      const px = a.x, py = a.y, pz = a.z;
      a.t += dt;
      const u = clamp(a.t / a.T, 0, 1);
      a.x = a.sx + (a.ex - a.sx) * u; a.z = a.sz + (a.ez - a.sz) * u;
      a.y = a.sy + (a.ey - a.sy) * u + a.kaari * 4 * u * (1 - u);
      // trails
      const matka = Math.hypot(a.x - px, a.y - py, a.z - pz);
      if (a.laji === 'sinko' || a.laji === 'raketti') {
        a.jalki += matka;
        const vali = a.laji === 'raketti' ? 1.1 : 0.32;   // dense enough to read as one continuous trail, not a dotted line
        while (a.jalki > vali) {
          a.jalki -= vali;
          const f = 1 - a.jalki / Math.max(matka, 0.001);
          const qx = px + (a.x - px) * f, qy = py + (a.y - py) * f, qz = pz + (a.z - pz) * f;
          const iso = a.laji === 'raketti';
          this.ef.savu.lisaa({ x: qx + (vrng() - 0.5) * 0.15, y: qy + (vrng() - 0.5) * 0.15, z: qz + (vrng() - 0.5) * 0.15, vy: 0.25, vastus: 1, elin: iso ? 3.5 + vrng() * 2 : 2.2 + vrng() * 1.4,
            k0: iso ? 1.1 : 0.6, k1: iso ? 3.2 : 2.2, a: iso ? 0.36 : 0.42, hav: 0.3, c0: [0.64, 0.62, 0.59], c1: [0.55, 0.53, 0.51], tuuli: 0.6 });
        }
        this.ef.tuli.lisaa({ x: a.x, y: a.y, z: a.z, elin: 0.05, k0: a.laji === 'raketti' ? 1.8 : 0.7, a: 1, c0: [1, 0.85, 0.55] });
      } else if (a.laji === 'tykki') {
        this.ef.tuli.lisaa({ x: a.x, y: a.y, z: a.z, elin: 0.04, k0: 0.5, a: 1, c0: [1, 0.8, 0.5] });
      } else if (a.laji === 'valo') {   // the illumination round climbs as a faint spark
        this.ef.tuli.lisaa({ x: a.x, y: a.y, z: a.z, elin: 0.22, k0: 0.3, k1: 0.08, a: 0.7, c0: [1, 0.9, 0.7], c1: [1, 0.5, 0.2] });
      }
      // collisions for direct fire
      if (a.suora && a.laji !== 'raketti') {
        // tanks
        let osui = null;
        for (const v of this.vaunut) {
          if (v.puoli === a.puoli || v.tila === 'kuollut') continue;
          if (Math.hypot(v.x - a.x, v.z - a.z) < VAUNU.sade + 0.6 && a.y < 3) { osui = v; break; }
        }
        if (osui) { this.ammukset.splice(i, 1); this._rajahda(a.laji, a.x, a.y, a.z, a.puoli, null, null, osui, a.lahde); continue; }
        const o = this.k.osuma(px, py, pz, a.x, a.y, a.z, a.lahde?.talo || null);
        if (o) { this.ammukset.splice(i, 1); this._rajahda(a.laji, o.piste.x, o.piste.y, o.piste.z, a.puoli, o.talo, o.normaali, null, a.lahde); continue; }
        if (a.y <= this.navi.nousu(a.x, a.z) + 0.05) { this.ammukset.splice(i, 1); this._rajahda(a.laji, a.x, this.navi.nousu(a.x, a.z), a.z, a.puoli, null, null, null, a.lahde); continue; }
      }
      if (u >= 1) {
        this.ammukset.splice(i, 1);
        if (a.laji === 'savu') { this._savu(a.x, a.z); continue; }
        if (a.laji === 'valo') { this._valoAukeaa(a.x, a.y, a.z, a.puoli); continue; }
        const talo = a.ey > 1 ? this.k.taloKohdassa(a.x, a.z) : null;
        this._rajahda(a.laji === 'raketti' ? 'raketti' : a.laji, a.x, a.ey, a.z, a.puoli, talo, talo ? _v.set(0, 1, 0).clone() : null, null, a.lahde);
      }
    }
  }

  _savu(x, z) {
    this.savut.push({ x, z, r: SAVU.sade, loppu: this.aika + SAVU.kesto });
    this.ef.lahde({ laji: 'savuverho', x, y: 0.5, z, sade: 1, kesto: SAVU.kesto });
    if (this.aani) this.aani.savu(x, z);
  }

  /** Explosion: effects, buildings, props, people. suoraVaunu = tank that was hit directly. */
  /** kevyt: the caller draws its own effect (cannon shells), only the damage happens here. */
  _rajahda(laji, x, y, z, puoli, talo = null, normaali = null, suoraVaunu = null, tekija = null, kevyt = false) {
    const ed = this._tekija; this._tekija = tekija;   // who gets the kills (vahingoita reads it)
    try { this._rajahdaSisus(laji, x, y, z, puoli, talo, normaali, suoraVaunu, kevyt); } finally { this._tekija = ed; }
  }
  _rajahdaSisus(laji, x, y, z, puoli, talo, normaali, suoraVaunu, kevyt = false) {
    const R = RAJAHTEET[laji];
    if (!kevyt) this.ef.rajahdys(x, y, z, laji, talo ? 'talo' : this.k.pinta(x, z), normaali, talo?.vari, talo?.pinta);
    this.ef.yovalot?.muuntamot?.isku(x, y, z, R, this);   // substations (#8)
    const talot = this.tuho.rajahdys(x, y, z, laji, talo, normaali);
    // garrisons inside damaged buildings
    for (const { talo: t, osuus } of talot) {
      for (const s of t.sisalla.slice()) {
        if (this.rng() < clamp(osuus * 1.4, 0.08, 0.9)) this.vahingoita(s, R.vahinko * (0.35 + this.rng() * 0.5), null, true, x, z);
      }
    }
    if (y < 1.5 && !talo && !kevyt) this.kraatterit.push({ x, z, r: 1 + R.voima * 1.8 });
    // people and tanks
    const r = R.sade;
    this.hajautus.lahella(x, z, r * 2.6, (u) => {
      if (u.tila === 'kuollut' || u.talo) return;
      const d = Math.hypot(u.x - x, u.z - z, (u.y || 0) - y);
      if (u.vaunu) {
        if (u === suoraVaunu) this.vahingoita(u, R.ajoneuvo, null, true, x, z);
        else if (d < VAUNU.sade + 1.5) this.vahingoita(u, R.ajoneuvo * 0.5 * (1 - d / (VAUNU.sade + 1.5)), null, true, x, z);
        return;
      }
      u.lama = Math.min(100, u.lama + 70 * Math.max(0, 1 - d / (r * 2.6)));
      u.uhka = { x, z, t: this.aika };
      if (d > r) return;
      let m = R.vahinko * Math.pow(1 - d / r, 1.4);
      if (u.asento === 'maassa') m *= 0.6;
      if (u.poterossa) m *= POTERO.rajahdys;
      if (this.navi.rauniossa(u.x, u.z)) m *= RAUNIO.rajahdys;
      if (d > 1.5 && !this.k.nakyy(x, y + 0.5, z, u.x, u.y + u.rinta(), u.z)) m *= 0.3;
      this.vahingoita(u, m, null, true, x, z, d < r * 0.6);
    });
    for (const f of this.rajahdysKuuntelijat) f(x, y, z, laji, R, kevyt);
  }

  vahingoita(u, maara, lahde, rajahdys = false, ex = 0, ez = 0, lennata = false) {
    if (u.tila === 'kuollut' || maara <= 0) return;
    const osuja = lahde || this._tekija;
    if (osuja && osuja.puoli !== u.puoli && osuja.ryhma) u._osuja = osuja.ryhma;   // kill credit (also when bleeding out later)
    if (u.vaunu) {
      if (!rajahdys) return;
      if (u.puoli === 0) this._tulenAlla(u);
      u.hp -= maara; u._osumaAika = this.aika;
      if (u.hp <= 0) this._vaunuTuhoutuu(u);
      return;
    }
    u.hp -= maara * (0.8 + this.rng() * 0.4);
    u._osumaAika = this.aika;   // renderer: hit flash
    this.ef.verta(u.x, u.talo ? 1.2 : u.y + 0.8, u.z, rajahdys ? 2 : 1);
    if (!rajahdys && lahde) this.aani?.osumaKeho?.(u.x, u.z);
    if (lahde) u.uhka = { x: lahde.x, z: lahde.z, t: this.aika, lahde };
    if (u.puoli === 0 && (lahde || rajahdys)) this._tulenAlla(u);
    if (u.hp > 0) return;
    if (u.tila === 'ok' && !u.talo && !lennata && this.rng() < SOTILAS.haavoittuu) {
      if (u.asento !== 'maassa') u._maahan = this.aika;
      u.tila = 'kaatunut'; u.hp = 1; u.vuoto = SOTILAS.vuoto * (0.7 + this.rng() * 0.6); u.vuotoSeis = false;
      this.pysayta(u); u.kasky = null; u.asento = 'maassa'; u.raahattava = null; u.hoidettava = null;
      if (this.aani) this.aani.huuto(u.x, u.z, u.puoli, 'haava', u.id);
      return;
    }
    this._kuole(u, ex, ez, lennata);
  }
  _kuole(u, ex, ez, lennata) {
    if (u.talo) { u.talo.sisalla = u.talo.sisalla.filter((q) => q !== u); const p = this.ikkuna(u, ex, ez); u.x = p.x; u.z = p.z; u.talo = null; }
    const kaatuu = u.tila === 'ok' && u.asento !== 'maassa', vuoti = u.tila === 'kaatunut' && u.vuoto <= 0;   // (vuoto is 0 on everyone until wounded)
    if (kaatuu) u._maahan = this.aika;   // renderer: falling
    u.tila = 'kuollut'; u.kuoli = this.aika; u.polku = null; u.kasky = null;
    if (this.aani) this.aani.huuto(u.x, u.z, u.puoli, lennata ? 'lento' : vuoti ? 'vuoto' : 'kuolema', u.id, kaatuu);
    if (u.raahaaja) { u.raahaaja.raahattava = null; u.raahaaja = null; }
    if (u.raahattava) { u.raahattava.raahaaja = null; u.raahattava = null; }
    if (lennata) {
      const dx = u.x - ex, dz = u.z - ez, l = Math.hypot(dx, dz) || 1;
      const v = 4 + vrng() * 6;
      u.lento = { vx: dx / l * v, vy: 3 + vrng() * 5, vz: dz / l * v, y: 0.3 };
    }
    this.puolet[u.puoli].tappiot++; this.puolet[1 - u.puoli].tapot++;
    if (u._osuja) this._kokemus(u._osuja, 1);
    const r = u.ryhma;
    if (r && r.elossa.length === 0 && u.puoli === 0) this.viesti(`${r.tyyppi.nimi} tuhottu`, 0, { x: u.x, z: u.z, ping: true, halytys: true });
  }
  _vaunuTuhoutuu(v) {
    if (v.tila === 'kuollut') return;
    v.tila = 'kuollut'; v.polku = null;
    if (this.aani?.vaunuTuhoutuu) this.aani.vaunuTuhoutuu(v.x, v.z);
    this._rajahda('romu', v.x, 1.2, v.z, 1 - v.puoli);
    this.ef.lahde({ laji: 'palo', x: v.x, y: 1.6, z: v.z, sade: 1.6, teho: 1, kesto: 70 });
    // the ammunition cooks off: the turret jumps (renderer), sparks, more bangs, hull plates flying
    v.tuhoAika = this.aika;
    this.ef.noki.lisaa(v.x, v.z, 11);
    for (const viive of [0.7, 1.9, 3.6]) this.ajastimet.push({ aika: this.aika + viive + this.rng() * 0.4, f: () => {
      this.ef.rajahdys(v.x + (this.rng() - 0.5) * 2, 2, v.z + (this.rng() - 0.5) * 2, 'kasikranaatti', 'asfaltti', null);
      for (let i = 0; i < 24; i++) this.ef.tuli.lisaa({ x: v.x, y: 2.2, z: v.z, vx: (vrng() - 0.5) * 12, vy: 5 + vrng() * 11, vz: (vrng() - 0.5) * 12, vastus: 0.4, nousu: -9, elin: 0.8 + vrng(), k0: 0.2, k1: 0.06, a: 1, hav: 0.6, c0: [1, 0.85, 0.45], c1: [1, 0.35, 0.05], tuuli: 0.3 });
    } });
    const fys = this.tuho.fys;
    if (fys) for (let i = 0; i < 16; i++) fys.pala({ x: v.x + (vrng() - 0.5) * 2, y: 1.6 + vrng(), z: v.z + (vrng() - 0.5) * 2, hx: 0.15 + vrng() * 0.45, hy: 0.05, hz: 0.15 + vrng() * 0.35,
      vx: (vrng() - 0.5) * 11, vy: 4 + vrng() * 7, vz: (vrng() - 0.5) * 11, wx: (vrng() - 0.5) * 9, wz: (vrng() - 0.5) * 9, vari: [0.09, 0.09, 0.08], tiheys: 3 });
    if (v._osuja) this._kokemus(v._osuja, 3);
    this.viesti(`${v.puoli === 0 ? 'Oma' : 'Vihollisen'} panssarivaunu tuhottu`, v.puoli, { x: v.x, z: v.z, ping: true, halytys: v.puoli === 0 });
  }

  // ------------------------------------------------------------------------------------------------ soldiers
  _havaitse(s) {
    const kant = s.vaunu ? VAUNU.tykki.kantama : Math.max(s.ase.kantama, s.sinko ? SINKO.kantama : 0, s.rooli === 'tark' ? 150 : 0);
    const ehdokkaat = [];
    this.hajautus.lahella(s.x, s.z, kant + 5, (u) => {
      if (u.puoli === s.puoli || u.tila === 'kuollut') return;
      const d = Math.hypot(u.x - s.x, u.z - s.z);
      if (d <= kant + 5) ehdokkaat.push({ u, d });
    });
    ehdokkaat.sort((a, b) => a.d - b.d);
    let paras = null, ps = Infinity;
    const pakko = s.kasky?.tyyppi === 'kohde' ? s.kasky.kohde : null;
    let testit = 0;
    for (const { u, d } of ehdokkaat) {
      if (testit >= 5 && u !== pakko) continue;
      testit++;
      if (!this.nakee(s, u)) continue;
      u.nahty[s.puoli] = this.aika;
      let pisteet = d;
      if (u === pakko) pisteet -= 1000;
      if (s.uhka && s.uhka.lahde === u) pisteet -= 25;
      if (u.tila === 'kaatunut') pisteet += 60;
      if (u.vaunu && !(s.vaunu || s.sinko)) pisteet += 120;
      if (!u.vaunu && s.sinko && !s.ase) pisteet += 0;
      if (pisteet < ps) { ps = pisteet; paras = u; }
    }
    if (paras !== s.kohde) s.tahtaus = 0.35 + this.rng() * 0.4;
    s.kohde = paras; s.kohdeNakyy = !!paras;
  }

  _etsiSuoja(s, tx, tz, R = 11) {
    let paras = null, ps = Infinity;
    const ehd = [];
    for (let k = 0; k < 36; k++) {
      const a = k * 2.39996 + this.rng() * 0.3, r = Math.sqrt((k + 0.5) / 36) * R;
      const px = s.x + Math.cos(a) * r, pz = s.z + Math.sin(a) * r;
      if (!this.navi.kulkee(px, pz)) continue;
      const raunio = this.navi.rauniossa(px, pz);
      if (!raunio && this.navi.esteelle(px, pz) > 1.6) continue;
      ehd.push({ x: px, z: pz, d: r, raunio });
    }
    for (const c of this.kraatterit) {
      const d = Math.hypot(c.x - s.x, c.z - s.z);
      if (d < R) ehd.push({ x: c.x, z: c.z, d, kraatteri: true });
    }
    // cheap score first: distance + how much closer to the threat
    for (const c of ehd) c.p = c.d + Math.max(0, 40 - Math.hypot(c.x - tx, c.z - tz)) * 0.15;
    for (const c of ehd) if (c.raunio) c.p -= 3;   // broken concrete beats a bare wall
    ehd.sort((a, b) => a.p - b.p);
    let testit = 0;
    for (const c of ehd) {
      if (testit >= 7) break;
      let varattu = false;
      this.hajautus.lahella(c.x, c.z, 1.2, (u) => { if (u !== s && u.puoli === s.puoli && Math.hypot(u.x - c.x, u.z - c.z) < 0.9) varattu = true; });
      if (varattu) continue;
      testit++;
      if (c.kraatteri || c.raunio) { if (c.p < ps) { ps = c.p; paras = c; } continue; }
      const kok = Math.hypot(c.x - tx, c.z - tz);
      const o = this.k.osuma(tx, 1.5, tz, c.x, 0.9, c.z);
      if (o && o.etaisyys > kok - 3.2) { if (c.p < ps) { ps = c.p; paras = c; } break; }
    }
    return paras;
  }

  _paivitaSotilas(s, dt) {
    if (s.tila === 'kuollut') {
      if (s.lento) {
        const l = s.lento;
        l.vy -= 9.8 * dt; s.x += l.vx * dt; s.z += l.vz * dt; l.y += l.vy * dt;
        if (l.y <= 0) { l.y = 0; s.lento = null; this.ef.verta(s.x, 0.2, s.z, 2); }
      }
      return;
    }
    s.y += (this.navi.nousu(s.x, s.z) - s.y) * Math.min(1, dt * 6);   // climbing the rubble heap
    if (s.tila === 'kaatunut') {
      if (!s.vuotoSeis) {
        s.vuoto -= dt;
        if (s.vuoto <= 0) { this._kuole(s, s.x, s.z, false); return; }
      }
      if (s.raahaaja) {
        const r = s.raahaaja;
        const f = { x: Math.sin(r.suunta), z: Math.cos(r.suunta) };
        const nx = r.x - f.x * 1.0, nz = r.z - f.z * 1.0;
        const liike = Math.hypot(nx - s.x, nz - s.z);
        s.x = nx; s.z = nz; s.suunta = r.suunta + Math.PI;
        s.verijalki += liike;
        if (s.verijalki > 0.45) { s.verijalki = 0; this.ef.veri.lisaa(s.x, s.z, 0.45 + vrng() * 0.35); }
      }
      return;
    }
    s.lama = Math.max(0, s.lama - SOTILAS.lamaannus_palautuu * dt * (s.suoja ? 1.3 : 1) * (1 + KOKEMUS.toipuminen * (s.ryhma?.taso || 0)));
    this._potero(s, dt);
    s.aseAj -= dt; s.kranAj -= dt; s.sinkoAj -= dt; s.heitinAj -= dt; s.suojaAj -= dt; s.tahtaus -= dt;
    s.havAj -= dt;
    if (s.havAj <= 0) { s.havAj = 0.33 + this.rng() * 0.12; this._havaitse(s); }
    else if (s.kohde && (s.kohde.tila === 'kuollut')) { s.kohde = null; s.kohdeNakyy = false; }

    this._kayttaytyminen(s, dt);
    if (!s.talo) this._liiku(s, dt);
    this._asento(s);
    this._ammuKivaari(s);
  }

  _kayttaytyminen(s, dt) {
    const k = s.kasky;
    // -- dragging a wounded buddy to cover
    if (s.raahattava) {
      const w = s.raahattava;
      if (w.tila !== 'kaatunut') { s.raahattava = null; w.raahaaja = null; return; }
      if (!s.polku && !s.odottaa) {
        s.apuAj += dt;
        if (s.apuAj > SOTILAS.ensiapu) { w.vuotoSeis = true; w.raahaaja = null; s.raahattava = null; s.apuAj = 0; }
      }
      return;
    }
    // -- medic
    if (s.r.laakari && !k?.peraanny && (!k || k.tyyppi !== 'liiku' || !s.polku)) {
      if (s.hoidettava && (s.hoidettava.tila !== 'kaatunut' || s.hoidettava.hoitaja !== s)) s.hoidettava = null;
      if (!s.hoidettava) {
        let paras = null, pd = 45;
        this.hajautus.lahella(s.x, s.z, 45, (u) => {
          if (u.puoli !== s.puoli || u.tila !== 'kaatunut' || u.vaunu || (u.hoitaja && u.hoitaja !== s)) return;
          const d = Math.hypot(u.x - s.x, u.z - s.z);
          if (d < pd) { pd = d; paras = u; }
        });
        if (paras) { s.hoidettava = paras; paras.hoitaja = s; s.apuAj = 0; if (s.talo) this._poistuTalosta(s); this.liikuta(s, paras.x, paras.z, { tyyppi: 'hoida' }); }
      }
      if (s.hoidettava) {
        const w = s.hoidettava;
        const d = Math.hypot(w.x - s.x, w.z - s.z);
        if (d < 1.4) {
          this.pysayta(s);
          s.apuAj += dt;
          if (s.apuAj >= SOTILAS.hoito) {
            w.tila = 'ok'; w.hp = 45; w.asento = 'maassa'; w.vuotoSeis = false; w.hoitaja = null; if (w.raahaaja) { w.raahaaja.raahattava = null; w.raahaaja = null; }
            s.hoidettava = null; s.apuAj = 0; s.kasky = null;
          }
        } else if (!s.polku && !s.odottaa) this.liikuta(s, w.x, w.z, { tyyppi: 'hoida' });
        return;
      }
    }
    // -- buddy drag
    if (!s.talo && !s.r.laakari && s.rooli !== 'kk' && !s.r.heitin && s.lama < 70 && !k?.peraanny && (!k || k.tyyppi !== 'liiku' || !s.polku) && this.rng() < 0.08) {
      for (const w of s.ryhma.jasenet) {
        if (w === s || w.tila !== 'kaatunut' || w.vuotoSeis || w.raahaaja || w.hoitaja) continue;
        if (Math.hypot(w.x - s.x, w.z - s.z) > 18) continue;
        w.raahaaja = s; s.raahattava = w; s.apuAj = -99;   // first reach, then drag
        this.liikuta(s, w.x, w.z, { tyyppi: 'avuksi' });
        s._kaverinLuo = true;
        return;
      }
    }
    if (s._kaverinLuo) s._kaverinLuo = false;

    // -- garrison order
    if (k && k.tyyppi === 'talo') {
      if (!s.polku && !s.odottaa) {
        const d = Math.hypot(k.x - s.x, k.z - s.z);
        if (d < 3 && this._menaTaloon(s, k.talo)) { s.kasky = null; if (s.jono?.length) this._seuraavaJonosta(s); }
        else if (d >= 3) this.liikuta(s, k.x, k.z, k);
        else { s.kasky = null; this._seinustalle(s, k.talo); }
      }
      return;
    }
    // -- thrown grenade / smoke by order
    if (k && (k.tyyppi === 'kranaatti' || k.tyyppi === 'savu')) {
      const d = Math.hypot(k.x - s.x, k.z - s.z);
      if (d <= KRANAATTI.kantama) { this.pysayta(s); this._heita(s, k.x, k.z, k.tyyppi === 'savu'); s.kasky = null; }
      else if (!s.polku && !s.odottaa) this.liikuta(s, k.x, k.z, k);
      return;
    }
    // -- mortar
    if (s.r.heitin) { this._heitin(s); }
    // -- rocket launcher
    if (s.sinko > 0 && s.sinkoAj <= 0) this._sinko(s);
    // -- automatic hand grenade
    if (s.kranaatit > 0 && s.kranAj <= 0 && s.kohde && s.kohdeNakyy && !s.kohde.vaunu && !s.talo) {
      const d = Math.hypot(s.kohde.x - s.x, s.kohde.z - s.z);
      if (d < KRANAATTI.kantama && d > KRANAATTI.minimi && (s.kohde.talo || s.kohde.suoja || s.kohde.asento === 'maassa') && this.rng() < 0.3) this._heita(s, s.kohde.x, s.kohde.z, false);
      s.kranAj = KRANAATTI.vali * (0.5 + this.rng());
    }
    // -- attack-move: stop to fight when something is visible, continue when clear
    if (k && k.tyyppi === 'hyokkaa') {
      if (s.kohde && s.kohdeNakyy && Math.hypot(s.kohde.x - s.x, s.kohde.z - s.z) < s.ase.kantama * 0.85) { if (s.polku) { s._jatka = { x: k.x, z: k.z }; this.pysayta(s); } }
      else if (!s.polku && !s.odottaa && s._jatka) { const j = s._jatka; s._jatka = null; this.liikuta(s, j.x, j.z, k); }
    }
    // -- attack a specific unit: walk until it is in range and visible
    if (k && k.tyyppi === 'kohde') {
      const q = k.kohde;
      if (!q || q.tila === 'kuollut') s.kasky = null;
      else if (s.kohde === q && s.kohdeNakyy && Math.hypot(q.x - s.x, q.z - s.z) < s.ase.kantama * 0.9) { if (s.polku) this.pysayta(s); }
      else if (!s.polku && !s.odottaa && !s.talo) this.liikuta(s, q.x, q.z, k);
    }
    // -- automatic cover
    if (!s.talo && s.asentoTila === 'auto' && !s.polku && !s.odottaa && s.suojaAj <= 0) {
      const uhka = s.uhka && this.aika - s.uhka.t < 7 ? s.uhka : (s.kohde && s.kohdeNakyy ? { x: s.kohde.x, z: s.kohde.z } : null);
      if (uhka) {
        s.suojaAj = 2.5 + this.rng();
        const hyva = s.suoja && Math.hypot(s.suoja.x - s.x, s.suoja.z - s.z) < 1.2 && this._suojaa(s.suoja, uhka);
        if (!hyva && !(k && k.tyyppi === 'tulita') && !s.r.heitin) {
          const c = this._etsiSuoja(s, uhka.x, uhka.z, s.lama > 60 ? 7 : 11);
          if (c) {
            const dx = uhka.x - c.x, dz = uhka.z - c.z, l = Math.hypot(dx, dz) || 1;
            s.suoja = { x: c.x, z: c.z, sx: dx / l, sz: dz / l };
            if (Math.hypot(c.x - s.x, c.z - s.z) > 0.7) this.liikuta(s, c.x, c.z, s.kasky?.tyyppi === 'hyokkaa' ? s.kasky : { tyyppi: 'suojaan', x: c.x, z: c.z });
          }
        } else if (hyva) { const dx = uhka.x - s.x, dz = uhka.z - s.z, l = Math.hypot(dx, dz) || 1; s.suoja.sx = dx / l; s.suoja.sz = dz / l; }
      }
    }
  }
  _suojaa(c, uhka) {
    if (this.navi.rauniossa(c.x, c.z)) return true;
    const o = this.k.osuma(uhka.x, 1.5, uhka.z, c.x, 0.9, c.z);
    return o && o.etaisyys > Math.hypot(c.x - uhka.x, c.z - uhka.z) - 3.2;
  }

  _liiku(s, dt) {
    s.liikkuu = false;
    if (!s.polku) return;
    if (s.pi >= s.polku.length) { s.polku = null; this._saapui(s); return; }
    const p = s.polku[s.pi];
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { s.pi++; if (s.pi >= s.polku.length) { s.polku = null; this._saapui(s); } return; }
    let v;
    if (s.raahattava && !s._kaverinLuo && s.apuAj >= 0) v = SOTILAS.nopeus.raahaus;
    else if (s.kasky?.peraanny) { v = SOTILAS.nopeus.juoksu; s.asento = 'seiso'; }   // retreat: run whatever the stance
    else if (s.asentoTila === 'maassa') v = SOTILAS.nopeus.ryomi;
    else if (s.asentoTila === 'kyykky' || s.lama > 60) v = SOTILAS.nopeus.kyykky;
    else v = SOTILAS.nopeus.juoksu;
    s.juoksee = v >= SOTILAS.nopeus.juoksu;
    if (s.kiri > this.aika) { v = SOTILAS.nopeus.juoksu * KYVYT.rynnakko.nopeus; s.juoksee = true; s.asento = 'seiso'; s.lama = Math.min(s.lama, KYVYT.rynnakko.lama_max); }
    if (this.navi.rauniossa(s.x, s.z)) v *= RAUNIO.nopeus;
    const askel = Math.min(d, v * dt);
    let nx = s.x + dx / d * askel, nz = s.z + dz / d * askel;
    // separation
    this.hajautus.lahella(nx, nz, 1, (u) => {
      if (u === s || u.vaunu || u.talo || u.tila === 'kuollut' || u.puoli !== s.puoli) return;
      const ex = nx - u.x, ez = nz - u.z, e = Math.hypot(ex, ez);
      if (e < 0.65 && e > 0.001) { nx += ex / e * (0.65 - e) * 0.3; nz += ez / e * (0.65 - e) * 0.3; }
    });
    if (this.navi.kulkee(nx, nz)) { s.x = nx; s.z = nz; } else { s.x += dx / d * askel; s.z += dz / d * askel; }
    s.liikkuu = true;
    if (!(s.kohde && s.kohdeNakyy) || s.juoksee) s.suunta = Math.atan2(dx, dz);
  }
  _saapui(s) {
    const k = s.kasky;
    if (s.raahattava && s._kaverinLuo === false && s.apuAj < 0) {
      // reached the wounded buddy: now drag him into cover
      const w = s.raahattava;
      if (Math.hypot(w.x - s.x, w.z - s.z) < 2.2) {
        const uhka = (w.uhka && this.aika - w.uhka.t < 20) ? w.uhka : (s.uhka || { x: s.x + 10, z: s.z });
        const c = this._etsiSuoja(s, uhka.x, uhka.z, 14);
        s.apuAj = 0;
        if (c && Math.hypot(c.x - s.x, c.z - s.z) > 1.5) this.liikuta(s, c.x, c.z, { tyyppi: 'raahaa' });
      } else this.liikuta(s, w.x, w.z, { tyyppi: 'avuksi' });
      return;
    }
    if (k && k.suoja) {
      const uhka = s.uhka && this.aika - s.uhka.t < 10 ? s.uhka : null;
      if (this.navi.esteelle(s.x, s.z) <= 1.6) s.suoja = { x: s.x, z: s.z, sx: uhka ? Math.sign(uhka.x - s.x) : 0, sz: uhka ? Math.sign(uhka.z - s.z) : 0 };
    }
    if (k && (k.tyyppi === 'liiku' || k.tyyppi === 'suojaan' || k.tyyppi === 'hyokkaa') && !s._jatka) s.kasky = null;
    if (!s.kasky && s.jono?.length && s.toimii) this._seuraavaJonosta(s);
  }

  _asento(s) {
    if (s.talo) { s.asento = 'seiso'; return; }
    if (s.asentoTila === 'maassa') { s.asento = 'maassa'; return; }
    if (s.asentoTila === 'kyykky') { s.asento = s.liikkuu ? 'kyykky' : 'kyykky'; return; }
    if (s.liikkuu) { s.asento = s.lama > 60 ? 'kyykky' : 'seiso'; return; }
    if (s.lama > 70) { s.asento = 'maassa'; return; }
    if (s.rooli === 'kk' && s.kohde && s.kohdeNakyy) { s.asento = 'maassa'; return; }
    if (s.r.heitin && s.heitinAj > -5) { s.asento = 'kyykky'; return; }
    const uhkaa = (s.uhka && this.aika - s.uhka.t < 9) || (s.kohde && s.kohdeNakyy);
    if (uhkaa) s.asento = (s.suoja || s.lama > 35) ? 'kyykky' : (s.lama > 20 ? 'maassa' : 'kyykky');
    else s.asento = 'seiso';
  }

  _osumaTod(s, u, d) {
    const a = s.ase;
    let p = a.tarkkuus * clamp(1.3 - d / a.kantama, 0.25, 1.2);
    p *= s.talo ? 1 : ({ seiso: 0.9, kyykky: 1.05, maassa: 1.15 })[s.asento];
    if (s.liikkuu) p *= 0.4;
    p *= clamp(1 - s.lama / 130, 0.2, 1);
    p *= 1 + KOKEMUS.tarkkuus * (s.ryhma?.taso || 0);
    if (u.talo) p *= 0.3;
    else {
      p *= ({ seiso: 1, kyykky: 0.72, maassa: 0.45 })[u.asento] || 1;
      if (u.liikkuu && u.juoksee) p *= 0.8;
      if (u.kiri > this.aika) p *= KYVYT.rynnakko.osuma;
      if (u.poterossa) p *= POTERO.osuma;
      if (this.navi.rauniossa(u.x, u.z)) p *= RAUNIO.osuma;
      else if (u.suoja && u.suoja.sx !== undefined) {
        const dx = s.x - u.x, dz = s.z - u.z, l = Math.hypot(dx, dz) || 1;
        if ((dx * u.suoja.sx + dz * u.suoja.sz) / l > 0.35 && Math.hypot(u.suoja.x - u.x, u.suoja.z - u.z) < 1.3) p *= 0.33;
      }
    }
    return p;
  }

  _ammuKivaari(s) {
    // suppressive fire: hose the ordered spot whether or not anyone is visible there
    const ts = s.tulisuoja;
    if (ts) {
      if (this.aika >= ts.loppu) {
        s.tulisuoja = null;
        const k = s._tulenJalkeen; s._tulenJalkeen = null;
        if (k && !s.kasky && !s.polku && !s.odottaa && !s.talo) this.liikuta(s, k.x, k.z, k);
      }
      else if (!s.liikkuu && !s.raahattava) {
        if (s.aseAj > 0) return;
        s.aseAj = s.ase.vali * (0.8 + this.rng() * 0.6); s._ampui = this.aika;
        const x = ts.x + (this.rng() - 0.5) * 9, z = ts.z + (this.rng() - 0.5) * 9;
        s.suunta = Math.atan2(ts.x - s.x, ts.z - s.z);
        const suu = this.silmaPiste(s, ts.x, ts.z), y = this.k.korkeus(x, z) + this.rng() * 1.2;
        const f = { x: Math.sin(s.suunta), z: Math.cos(s.suunta) };
        const sy = s.talo ? suu.y : s.y + (s.asento === 'maassa' ? 0.25 : s.asento === 'kyykky' ? 0.95 : 1.3);
        this.ef.suuliekki(suu.x, sy, suu.z, f, false);
        this.ef.luoti(suu.x + f.x * 0.6, sy, suu.z + f.z * 0.6, x, y, z, true, s.puoli === 0 ? [1, 0.78, 0.42] : [1, 0.55, 0.35]);
        if (this.rng() < 0.5) this.ef.osumaPolly(x, y, z, y > 1.5);
        // whoever is caught in the beaten zone can be hit
        let q = null, n = 0;
        this.hajautus.lahella(ts.x, ts.z, KYVYT.tulisuoja.sade, (u) => { if (u.puoli !== s.puoli && !u.vaunu && u.tila !== 'kuollut' && this.rng() < 1 / ++n) q = u; });
        if (q) {
          const d = Math.hypot(q.x - s.x, q.z - s.z), rinta = this.rintaPiste(q, s.x, s.z);
          if (d <= s.ase.kantama && this.k.nakyy(suu.x, sy, suu.z, rinta.x, rinta.y, rinta.z, s.talo) && this.rng() < this._osumaTod(s, q, d) * 0.8) this.vahingoita(q, s.ase.vahinko, s);
        }
        this.aani?.laukaus(s.ase.aani, suu.x, suu.z, x, z, !!s.talo);
        return;
      }
    }
    const u = s.kohde;
    if (!u || !s.kohdeNakyy || s.tahtaus > 0 || s.aseAj > 0) return;
    if (s.raahattava || (s.r.laakari && s.hoidettava) || (s.r.heitin && s.heitinAj > -1)) return;
    if (s.tulitus === 'pida' && !(s.kasky && (s.kasky.tyyppi === 'kohde'))) return;
    if (u.vaunu) return;   // small arms do nothing to tanks
    if (s.rooli === 'kk' && s.liikkuu) return;
    if (s.juoksee && s.liikkuu && !(s.kasky && s.kasky.tyyppi === 'hyokkaa')) return;
    const d = Math.hypot(u.x - s.x, u.z - s.z);
    const a = s.ase;
    if (d > a.kantama) return;
    if (s.sarja <= 0) s.sarja = a.sarja;
    s.sarja--;
    s.aseAj = s.sarja > 0 ? a.vali : a.tauko * (0.75 + this.rng() * 0.5);
    s._ampui = this.aika;   // renderer: recoil
    s.suunta = Math.atan2(u.x - s.x, u.z - s.z);
    const suu = this.silmaPiste(s, u.x, u.z);
    const kohta = this.rintaPiste(u, s.x, s.z);
    const osuu = this.rng() < this._osumaTod(s, u, d);
    let ix = kohta.x, iy = kohta.y, iz = kohta.z;
    if (osuu) this.vahingoita(u, a.vahinko, s);
    else {
      const a2 = this.rng() * 6.283, r2 = 0.8 + this.rng() * 2.5;
      ix += Math.cos(a2) * r2; iz += Math.sin(a2) * r2; iy = this.rng() < 0.6 ? 0.02 : iy + this.rng();
      u.lama = Math.min(100, u.lama + a.lamautus);
      this.hajautus.lahella(ix, iz, 2.5, (q) => { if (q !== u && q.puoli === u.puoli && !q.vaunu) q.lama = Math.min(100, q.lama + a.lamautus * 0.5); });
      this.ef.osumaPolly(ix, iy, iz, !!u.talo);
    }
    u.uhka = { x: s.x, z: s.z, t: this.aika, lahde: s };
    // visuals and sound (vrng)
    const f = { x: Math.sin(s.suunta), z: Math.cos(s.suunta) };
    const sy = s.talo ? suu.y : (s.asento === 'maassa' ? 0.25 : s.asento === 'kyykky' ? 0.95 : 1.3);
    this.ef.suuliekki(suu.x, sy, suu.z, f, s.rooli === 'tark');
    s._laukaus = (s._laukaus || 0) + 1;
    if (s._laukaus % 2 === 0 || s.rooli === 'tark') this.ef.luoti(suu.x + f.x * 0.6, sy, suu.z + f.z * 0.6, ix, iy, iz, true, s.puoli === 0 ? [1, 0.78, 0.42] : [1, 0.55, 0.35]);
    s._ampui = this.aika;
    if (this.aani) this.aani.laukaus(a.aani, suu.x, suu.z, ix, iz, !!s.talo);
  }

  _heita(s, x, z, savu) {
    if (!savu && this.aani?.karjaise) this.aani.karjaise(s.x, s.z, s.puoli);
    if (savu) s.savut--; else s.kranaatit--;
    s.suunta = Math.atan2(x - s.x, z - s.z);
    const d = Math.hypot(x - s.x, z - s.z);
    const virhe = savu ? 1 : 1.5 + d * 0.08;
    const a = this.rng() * 6.283, r = this.rng() * virhe;
    this._ammu(savu ? 'savu' : 'kasikranaatti', s.puoli, s, { x: s.x, y: 1.6, z: s.z }, { x: x + Math.cos(a) * r, y: 0.2, z: z + Math.sin(a) * r }, KRANAATTI.lento, 4 + d * 0.15);
  }

  _sinko(s) {
    // target: tank > garrison > enemy in cover > ordered building
    let kohde = null, piste = null;
    const k = s.kasky;
    for (const v of this.vaunut) {
      if (v.puoli === s.puoli || v.tila === 'kuollut' || this.aika - v.nahty[s.puoli] > 1) continue;
      const d = Math.hypot(v.x - s.x, v.z - s.z);
      if (d < SINKO.kantama && this.nakee(s, v)) { kohde = v; piste = { x: v.x, y: 1.3, z: v.z }; break; }
    }
    if (!kohde && s.kohde && s.kohdeNakyy) {
      const u = s.kohde, d = Math.hypot(u.x - s.x, u.z - s.z);
      if (d < SINKO.kantama && d > SINKO.minimi && (u.talo || u.suoja || u.rooli === 'kk')) { kohde = u; piste = this.rintaPiste(u, s.x, s.z); }
    }
    if (!kohde && k && k.tyyppi === 'pommita' && !k.talo.romahtanut) {
      const t = k.talo, d = Math.hypot(t.x - s.x, t.z - s.z);
      if (d < SINKO.kantama + 20) {
        const y = 1.5 + this.rng() * Math.min(10, t.korkeus - 1);
        const o = this.k.osuma(s.x, 1.5, s.z, t.x, y, t.z, s.talo);
        if (o && o.talo === t && o.etaisyys < SINKO.kantama) { kohde = t; piste = o.piste; }
      }
    }
    if (!kohde) return;
    s.sinko--; s.sinkoAj = SINKO.lataus * (0.85 + this.rng() * 0.3);
    s.suunta = Math.atan2(piste.x - s.x, piste.z - s.z);
    const suu = this.silmaPiste(s, piste.x, piste.z);
    const lx = suu.x + Math.sin(s.suunta) * 0.8, lz = suu.z + Math.cos(s.suunta) * 0.8;
    const hajonta = kohde.vaunu ? 0.6 : 1.2;
    this._ammu('sinko', s.puoli, s, { x: lx, y: suu.y, z: lz }, { x: piste.x + (this.rng() - 0.5) * hajonta, y: piste.y + (this.rng() - 0.5) * hajonta * 0.6, z: piste.z + (this.rng() - 0.5) * hajonta }, 0, 0, SINKO.nopeus);
    // backblast
    for (let i = 0; i < 4; i++) this.ef.savu.lisaa({ x: s.x - Math.sin(s.suunta) * 1.5, y: 1.1, z: s.z - Math.cos(s.suunta) * 1.5, vx: -Math.sin(s.suunta) * 5, vy: 0.5, vz: -Math.cos(s.suunta) * 5, vastus: 2.5, elin: 3, k0: 0.6, k1: 2.8, a: 0.6, hav: 0.3, c0: [0.82, 0.8, 0.78], maa: true });
    this.ef.suuliekki(lx, suu.y, lz, { x: Math.sin(s.suunta), z: Math.cos(s.suunta) }, true);
    s._ampui = this.aika;
    if (this.aani) this.aani.laukaus('sinko', s.x, s.z);
  }

  _heitin(s) {
    if (s.ryhma.jasenet.find((q) => q.r.heitin && q.toimii) !== s) return;   // first living crewman fires
    if (s.liikkuu || s.polku || s.heitinAj > 0 || s.talo) return;
    let tx = null, tz = null;
    const k = s.kasky;
    if (k && k.tyyppi === 'valo') { this._ammuValo(s, k.x, k.z); return; }
    if (k && k.tyyppi === 'tulita') { tx = k.x; tz = k.z; }
    else if (k && k.tyyppi === 'pommita' && !k.talo.romahtanut) { tx = k.talo.x; tz = k.talo.z; }
    else {
      // auto: densest group of enemies the side can see
      let paras = null, pp = 0;
      for (const u of this.sotilaat) {
        if (u.puoli === s.puoli || u.tila !== 'ok' || this.aika - u.nahty[s.puoli] > 2.5) continue;
        const d = Math.hypot(u.x - s.x, u.z - s.z);
        if (d < HEITIN.minimi || d > HEITIN.kantama) continue;
        let n = 0; this.hajautus.lahella(u.x, u.z, 7, (q) => { if (q.puoli === u.puoli && q.tila === 'ok') n++; });
        const p = n + (u.talo ? 3 : 0);
        if (p > pp) { pp = p; paras = u; }
      }
      if (paras) { tx = paras.talo ? paras.talo.x : paras.x; tz = paras.talo ? paras.talo.z : paras.z; }
    }
    // AI at night with nothing to shoot: a squad sneaking in gets the lights put out ahead of it (the substation that
    // feeds the target area), otherwise a flare over its men if they are fired on from the dark
    if (tx === null && s.puoli === PUOLI.VIHU && this.yo && !k) {
      const m = this._pimennettava(s);
      if (m) { tx = m.x; tz = m.z; } else { this._autoValo(s); return; }
    }
    if (tx === null) return;
    const d = Math.hypot(tx - s.x, tz - s.z);
    if (d < HEITIN.minimi || d > HEITIN.kantama) return;
    s.heitinAj = HEITIN.vali * (0.85 + this.rng() * 0.3); s._ampui = this.aika;
    // ranging: repeated fire at the same spot gets tighter
    if (s._tahto && Math.hypot(s._tahto.x - tx, s._tahto.z - tz) < 12) s._tahto.n++; else s._tahto = { x: tx, z: tz, n: 0 };
    const haj = Math.max(HEITIN.hajonta_min, HEITIN.hajonta - s._tahto.n * 1.5) * (0.5 + d / HEITIN.kantama);
    const a = this.rng() * 6.283, r = Math.abs(this.rng.normaali()) * haj * 0.6;
    const ex = tx + Math.cos(a) * r, ez = tz + Math.sin(a) * r;
    this._ammu('kranaatti', s.puoli, s, { x: s.x, y: 1, z: s.z }, { x: ex, z: ez }, HEITIN.lento, 60 + d * 0.15);
    s.suunta = Math.atan2(tx - s.x, tz - s.z);
    this.ef.suuliekki(s.x, 1.2, s.z, { x: 0, z: 0 }, true);
    for (let i = 0; i < 3; i++) this.ef.savu.lisaa({ x: s.x, y: 1.2, z: s.z, vy: 2, vastus: 1.5, elin: 3, k0: 0.6, k1: 2.5, a: 0.55, hav: 0.3, c0: [0.85, 0.84, 0.8] });
    if (this.aani) { this.aani.laukaus('heitin', s.x, s.z); this.ajastimet.push({ aika: this.aika + HEITIN.lento - 1.1, f: () => this.aani.vihellys(ex, ez) }); }
  }

  /** Illumination round: same tube, the shell bursts high over the spot and the flare drifts down. */
  _ammuValo(s, x, z) {
    const d = Math.hypot(x - s.x, z - s.z);
    for (const q of s.ryhma.jasenet) if (q.kasky?.tyyppi === 'valo') q.kasky = null;
    if (d > VALOAMMUS.kantama || d < VALOAMMUS.minimi || (s.ryhma.kyky?.valo || 0) > this.aika) return;
    (s.ryhma.kyky ??= {}).valo = this.aika + VALOAMMUS.lataus;
    s.heitinAj = HEITIN.vali; s._ampui = this.aika;
    this._ammu('valo', s.puoli, s, { x: s.x, y: 1, z: s.z }, { x, y: VALOAMMUS.korkeus, z }, HEITIN.lento * 1.15, 26 + d * 0.06);
    s.suunta = Math.atan2(x - s.x, z - s.z);
    this.ef.suuliekki(s.x, 1.2, s.z, { x: 0, z: 0 }, true);
    for (let i = 0; i < 3; i++) this.ef.savu.lisaa({ x: s.x, y: 1.2, z: s.z, vy: 2, vastus: 1.5, elin: 3, k0: 0.6, k1: 2.5, a: 0.55, hav: 0.3, c0: [0.85, 0.84, 0.8] });
    if (this.aani) this.aani.laukaus('heitin', s.x, s.z);
  }
  /** AI mortars at night: men under fire from somewhere unseen get a flare over the shooters. */
  _autoValo(s) {
    if ((s.ryhma.kyky?.valo || 0) > this.aika || (s._valoTark ?? 0) > this.aika) return;
    s._valoTark = this.aika + 1;
    if (this.valoammukset.some((f) => f.puoli === s.puoli && f.kesto - f.t > 8)) return;
    for (const q of this.sotilaat) {
      if (q.puoli !== s.puoli || q.tila !== 'ok' || !q.uhka || this.aika - q.uhka.t > 4) continue;
      if (q.uhka.lahde && this.aika - (q.uhka.lahde.nahty?.[s.puoli] ?? -99) < 2) continue;   // they can already see him
      const d = Math.hypot(q.uhka.x - s.x, q.uhka.z - s.z);
      if (d > VALOAMMUS.kantama - 20 || d < VALOAMMUS.minimi + 10) continue;
      this._ammuValo(s, q.uhka.x, q.uhka.z);
      return;
    }
  }
  /** A living substation worth shelling for this AI mortar: it feeds the spot a sneaking squad is heading for. */
  _pimennettava(s) {
    const mu = this.ef.yovalot?.muuntamot;
    if (!mu?.lista.length) return null;
    for (const r of this.ryhmat) {
      const h = r._hiipii;
      if (r.puoli !== s.puoli || !h) continue;
      const m = mu.lahin(h.x, h.z, 140);
      if (!m) continue;
      const lamput = m.lamput.filter((i) => mu.yv.palaa(i)).length;
      const d = Math.hypot(m.x - s.x, m.z - s.z);
      if (lamput >= 12 && d > HEITIN.minimi && d < HEITIN.kantama) return m;
    }
    return null;
  }
  _valoAukeaa(x, y, z, puoli) {
    const f = { x, y, z, puoli, t: 0, kesto: VALOAMMUS.kesto, sade: 0, kirkkaus: 0, siemen: this.rng() * 100,
      vx: 0.7 + this.rng() * 0.5, vz: 0.25 + this.rng() * 0.3 };   // drifts with the wind
    this.valoammukset.push(f);
    this.ef.yovalot?.valoammusAukeaa?.(f);
    if (this.aani) this.aani.isku?.('valoammus', x, z, { korkeus: y });
  }
  _paivitaValoammukset(dt) {
    for (let i = this.valoammukset.length - 1; i >= 0; i--) {
      const f = this.valoammukset[i];
      f.t += dt;
      if (f.t > f.kesto) { f.loppu = true; this.valoammukset.splice(i, 1); continue; }
      const heilu = Math.sin(f.t * 0.45 + f.siemen) * 0.9;
      f.x += (f.vx + heilu) * dt; f.z += (f.vz + Math.cos(f.t * 0.37 + f.siemen) * 0.6) * dt;
      f.y = Math.max(6, f.y - VALOAMMUS.lasku * dt);
      // burns up to full in half a second, gutters for the last four
      f.kirkkaus = clamp(f.t / 0.5, 0, 1) * clamp((f.kesto - f.t) / 4, 0, 1);
      f.sade = VALOAMMUS.sade * f.kirkkaus * (0.7 + 0.3 * clamp(f.y / 70, 0, 1));
    }
  }
  /** Weapon lights: who has one on (AI: when in a fight and not sneaking) and who stands in a beam. 5 Hz. */
  _paivitaKeilat(dt) {
    this._keilaAj -= dt;
    if (this._keilaAj > 0) return;
    this._keilaAj = 0.2;
    this._keilassa.clear();
    if (this.yo) for (const r of this.ryhmat) {
      if (r.puoli !== PUOLI.VIHU || r.vaunu) continue;
      if (r.jasenet.some((q) => q.tila === 'ok' && ((q.kohde && q.kohdeNakyy) || (q.uhka && this.aika - q.uhka.t < 6)))) r._valoAsti = this.aika + 20;
      r.valo = !r._hiipii && (r._valoAsti ?? -1) > this.aika && (r.id % 3 !== 0);   // not every squad carries them
    }
    const raja = Math.cos(ASEVALO.kulma);
    for (const s of this.sotilaat) {
      const on = this.yo && s.toimii && !s.talo && !!s.ryhma?.valo && !s.r.heitin && !s.r.laakari && !s.raahattava;
      s.valoPaalla = on;
      if (!on) continue;
      const fx = Math.sin(s.suunta), fz = Math.cos(s.suunta);
      this.hajautus.lahella(s.x, s.z, ASEVALO.kantama, (q) => {
        if (q === s || q.talo || q.tila === 'kuollut' || this._keilassa.has(q)) return;
        const dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz);
        if (d < 0.5 || (dx * fx + dz * fz) / d < raja) return;
        if (!this.k.nakyy(s.x, 1.4, s.z, q.x, 1.1, q.z)) return;
        this._keilassa.add(q);
      });
    }
  }

  // ------------------------------------------------------------------------------------------------ tanks
  _paivitaVaunu(v, dt) {
    if (v.tila === 'kuollut') return;
    v.tykkiAj -= dt; v.kkAj -= dt; v.havAj -= dt;
    if (v.havAj <= 0) { v.havAj = 0.4; this._havaitse(v); }
    // movement
    v.liikkuu = false;
    if (v.polku) {
      const p = v.polku[v.pi];
      if (!p) { v.polku = null; if (v.kasky?.tyyppi === 'liiku' || v.kasky?.tyyppi === 'hyokkaa') v.kasky = v.kasky?.tyyppi === 'hyokkaa' ? null : null; if (!v.kasky && v.jono?.length) this._seuraavaJonosta(v); }
      else {
        const dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz);
        if (d < 1.5) v.pi++;
        else {
          const kohti = Math.atan2(dx, dz);
          const ero = kulmaEro(v.suunta, kohti);
          v.suunta += clamp(ero, -VAUNU.kaanto * dt, VAUNU.kaanto * dt);
          const nop = VAUNU.nopeus * clamp(1 - Math.abs(ero) / 1.2, 0.1, 1);
          v.x += Math.sin(v.suunta) * nop * dt; v.z += Math.cos(v.suunta) * nop * dt;
          v.liikkuu = true;
          v._jyra = (v._jyra || 0) - dt;
          if (v._jyra <= 0) {
            v._jyra = 0.25; this.tuho.jyraa(v.x + Math.sin(v.suunta) * 2.5, v.z + Math.cos(v.suunta) * 2.5, 2.8, { x: Math.sin(v.suunta), z: Math.cos(v.suunta) });
            // track dust behind both tracks (visual only)
            const fx = Math.sin(v.suunta), fz = Math.cos(v.suunta);
            for (const sv of [-1, 1]) this.ef.savu.lisaa({ x: v.x - fx * 3.1 + fz * sv * 1.6, y: 0.4, z: v.z - fz * 3.1 - fx * sv * 1.6, vx: -fx * 0.8 + (vrng() - 0.5), vy: 0.5 + vrng() * 0.5, vz: -fz * 0.8 + (vrng() - 0.5),
              vastus: 1.5, elin: 2.4 + vrng() * 1.4, k0: 0.8, k1: 2.6 + vrng(), a: 0.32, hav: 0.3, c0: [0.4, 0.37, 0.33], c1: [0.46, 0.44, 0.4], maa: true, tuuli: 0.8 });
          }
          // attack-move: stop when enemies are visible
          if (v.kasky?.tyyppi === 'hyokkaa' && v.kohde && v.kohdeNakyy && Math.hypot(v.kohde.x - v.x, v.kohde.z - v.z) < VAUNU.tykki.kantama * 0.8) { v._jatka = { x: v.kasky.x, z: v.kasky.z }; this.pysayta(v); }
        }
      }
    } else if (v._jatka && !(v.kohde && v.kohdeNakyy)) { const j = v._jatka; v._jatka = null; this.liikuta(v, j.x, j.z, { tyyppi: 'hyokkaa', x: j.x, z: j.z }); }
    // main gun target
    let piste = null, rajahde = null;
    const k = v.kasky;
    if (v.kohde && v.kohdeNakyy) {
      const u = v.kohde;
      if (u.vaunu || u.talo || this._ryhmassa(u) >= 2 || u.rooli === 'kk' || u.sinko) piste = this.rintaPiste(u, v.x, v.z), rajahde = u;
    }
    if (!piste && k && (k.tyyppi === 'pommita') && !k.talo.romahtanut) {
      const t = k.talo;
      const y = 2 + ((v.id * 7 + Math.floor(this.aika / 6)) % Math.max(1, Math.floor(t.korkeus - 3)));
      const o = this.k.osuma(v.x, 2.4, v.z, t.x, y, t.z);
      if (o && o.talo === t && o.etaisyys < VAUNU.tykki.kantama) piste = o.piste;
      else if (!v.polku && !v.odottaa && Math.hypot(t.x - v.x, t.z - v.z) > 30) { const p = this.navi.lahin((v.x + t.x) / 2, (v.z + t.z) / 2, 20, 2); if (p) this.liikuta(v, p.x, p.z, k); }
    }
    if (!piste && k && k.tyyppi === 'tulita') piste = { x: k.x, y: this.k.korkeus(k.x, k.z) + 0.5, z: k.z };
    const tahto = piste ? Math.atan2(piste.x - v.x, piste.z - v.z) - v.suunta : 0;
    const ero = kulmaEro(v.torni, tahto);
    v.torni += clamp(ero, -VAUNU.torni * dt, VAUNU.torni * dt);
    if (piste && Math.abs(ero) < 0.06 && v.tykkiAj <= 0) {
      v.tykkiAj = VAUNU.tykki.lataus;
      const kulma = v.suunta + v.torni;
      const sx = v.x + Math.sin(kulma) * 5.2, sz = v.z + Math.cos(kulma) * 5.2;
      this._ammu('tykki', v.puoli, v, { x: sx, y: 2.1, z: sz }, { x: piste.x + (this.rng() - 0.5) * 0.8, y: piste.y + (this.rng() - 0.5) * 0.5, z: piste.z + (this.rng() - 0.5) * 0.8 }, 0, 0, VAUNU.tykki.nopeus);
      this.ef.suuliekki(sx, 2.1, sz, { x: Math.sin(kulma), z: Math.cos(kulma) }, true);
      for (let i = 0; i < 6; i++) this.ef.savu.lisaa({ x: sx, y: 2, z: sz, vx: Math.sin(kulma) * 6 + (vrng() - 0.5) * 3, vy: 0.5, vz: Math.cos(kulma) * 6 + (vrng() - 0.5) * 3, vastus: 2.2, elin: 4, k0: 0.8, k1: 3.5, a: 0.7, hav: 0.3, c0: [0.85, 0.83, 0.8], maa: true });
      this.ef.tarisee += 0.15; v._ampui = this.aika;
      if (this.aani) this.aani.laukaus('tykki', v.x, v.z);
    }
    // coax MG at infantry
    if (v.kohde && v.kohdeNakyy && !v.kohde.vaunu && v.kkAj <= 0) {
      const u = v.kohde, d = Math.hypot(u.x - v.x, u.z - v.z);
      if (d < v.ase.kantama) {
        if (v.sarja <= 0) v.sarja = v.ase.sarja;
        v.sarja--; v.kkAj = v.sarja > 0 ? v.ase.vali : v.ase.tauko;
        const kohta = this.rintaPiste(u, v.x, v.z);
        const p = v.ase.tarkkuus * clamp(1.3 - d / v.ase.kantama, 0.25, 1.2) * (u.talo ? 0.3 : ({ seiso: 1, kyykky: 0.72, maassa: 0.45 })[u.asento]) * (1 + KOKEMUS.tarkkuus * (v.ryhma?.taso || 0));
        if (this.rng() < p) this.vahingoita(u, v.ase.vahinko, v);
        else u.lama = Math.min(100, u.lama + v.ase.lamautus);
        u.uhka = { x: v.x, z: v.z, t: this.aika, lahde: v };
        v._ampui = this.aika;
        if (v.sarja % 2 === 0) this.ef.luoti(v.x, 2.2, v.z, kohta.x + (vrng() - 0.5) * 2, kohta.y, kohta.z + (vrng() - 0.5) * 2, true, [1, 0.7, 0.35]);
        if (this.aani) this.aani.laukaus('kk', v.x, v.z, kohta.x, kohta.z);
      }
    }
  }
  _ryhmassa(u) { let n = 0; this.hajautus.lahella(u.x, u.z, 6, (q) => { if (q.puoli === u.puoli && q.tila === 'ok') n++; }); return n; }

  // ------------------------------------------------------------------------------------------------ capture & economy
  _valtaus(dt) {
    for (const p of this.pisteet) {
      const t = p.talo, b = t.bbox, r = VALTAUS.sade;
      const n = [0, 0];
      for (const s of t.sisalla) if (s.tila === 'ok') n[s.puoli] += 2;
      this.hajautus.lahella(t.x, t.z, Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + r + 2, (u) => {
        if (u.tila !== 'ok' || u.talo) return;
        if (u.x < b.x0 - r || u.x > b.x1 + r || u.z < b.z0 - r || u.z > b.z1 + r) return;
        n[u.puoli] += u.vaunu ? 2 : 1;
      });
      p.n = n;
      const ennen = p.omistaja;
      const hidas = p.paamaja >= 0 ? VALTAUS.paamaja_kerroin : 1;
      if (n[0] > 0 && n[1] === 0) p.tila = Math.min(VALTAUS.max, p.tila + VALTAUS.nopeus * hidas * dt * Math.min(3, n[0]));
      else if (n[1] > 0 && n[0] === 0) p.tila = Math.max(-VALTAUS.max, p.tila - VALTAUS.nopeus * hidas * dt * Math.min(3, n[1]));
      if (p.tila >= VALTAUS.max) p.omistaja = 0;
      else if (p.tila <= -VALTAUS.max) p.omistaja = 1;
      else if ((p.omistaja === 0 && p.tila <= 0) || (p.omistaja === 1 && p.tila >= 0)) p.omistaja = null;
      if (ennen !== p.omistaja) {
        // "menetetty" only for buildings that were ours; a neutral one taken by the enemy is just reported
        const pk = { x: t.x, z: t.z, ping: ennen === 0 || p.omistaja === 0, halytys: ennen === 0 };
        if (p.omistaja === 0) this.viesti(`${p.nimi}: vallattu`, 0, pk);
        if (p.id === 'R38' && p.omistaja !== null && !p._bonus && !t.romahtanut) {   // the shop's stock, once
          p._bonus = true; this.puolet[p.omistaja].tarvikkeet += 150;
          if (p.omistaja === 0) this.viesti('K-Marketin varasto: +150 tarviketta', 0, pk);
        }
        else if (p.omistaja === 1) this.viesti(`${p.nimi}: ${ennen === 0 ? 'menetetty' : 'vihollisen hallussa'}`, 1, pk);
        else this.viesti(`${p.nimi}: kiistanalainen`, null, pk);
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ main step
  askel(dt) {
    if (this.loppu) return;
    this.aika += dt;
    // economy + production
    for (let p = 0; p < 2; p++) {
      const P = this.puolet[p];
      const talot = this.pisteet.filter((q) => q.omistaja === p && q.paamaja < 0).length;
      P.tarvikkeet += (TALOUS.tulo_perus + TALOUS.tulo_talo * talot) * dt * (p === 1 ? (this.vaikeus ?? 1) : 1);   // start-screen enemy strength
      for (const k in P.tukiAj) P.tukiAj[k] = Math.max(0, P.tukiAj[k] - dt);
      const j = P.jono[0];
      if (j) { j.jaljella -= dt; if (j.jaljella <= 0) { P.jono.shift(); if (j.taydennys) this._taydennysSaapuu(p, j); else this.synny(p, j.tyyppi); } }
    }
    // spatial hash
    this.hajautus.tyhjenna();
    for (const s of this.sotilaat) if (s.tila !== 'kuollut') this.hajautus.lisaa(s, s.talo ? s.talo.x : s.x, s.talo ? s.talo.z : s.z);
    for (const v of this.vaunut) if (v.tila !== 'kuollut') this.hajautus.lisaa(v, v.x, v.z);
    for (const s of this.sotilaat) this._paivitaSotilas(s, dt);
    for (const v of this.vaunut) this._paivitaVaunu(v, dt);
    this._paivitaTulisuojat(dt);
    this._paivitaAmmukset(dt);
    this._paivitaValoammukset(dt);
    this._paivitaKeilat(dt);
    // timers
    for (let i = this.ajastimet.length - 1; i >= 0; i--) if (this.ajastimet[i].aika <= this.aika) { const a = this.ajastimet[i]; this.ajastimet.splice(i, 1); a.f(); }
    this.savut = this.savut.filter((s) => s.loppu > this.aika);
    this.varoitukset = this.varoitukset.filter((w) => w.loppu > this.aika);
    // destruction events
    for (const e of this.tuho.tapahtumat.splice(0)) {
      if (e.tyyppi === 'leimahdus') {   // flashover: everyone inside is caught once
        const t = e.talo;
        for (const s of t.sisalla.slice()) if (s.elossa && this.rng() < 0.75) this.vahingoita(s, 30 + this.rng() * 45, null, true, t.x, t.z);
        const oma = t.sisalla.some((s) => s.puoli === 0 && s.elossa);
        this.viesti(`${t.nimi || t.id}: LEIMAHDUS`, oma ? 0 : null, { x: t.x, z: t.z, ping: true, halytys: oma });
        continue;
      }
      if (e.tyyppi === 'pylvas' || e.tyyppi === 'kallistuu') {   // towers (sortuma.js): a column gave way / it is about to topple
        const t = e.talo, oma = t.sisalla.some((s) => s.puoli === 0 && s.elossa);
        if (e.tyyppi === 'pylvas') this.viesti(`${t.nimi || t.id}: kantava pylväs petti (${e.poissa}/${e.yhteensa})`, null, { x: t.x, z: t.z, ping: true, halytys: oma });
        else this.viesti(`${t.nimi || t.id} KAATUU ${e.suunta.toUpperCase()} – pois alta`, null, { x: e.x, z: e.z, ping: true, halytys: true });
        continue;
      }
      if (e.tyyppi === 'kaatuminen') {   // a toppled segment landed: everyone in its lane
        for (const u of this.yksikot()) {
          if (u.tila === 'kuollut' || u.talo) continue;
          const dx = u.x - e.x, dz = u.z - e.z, al = Math.abs(dx * e.ux + dz * e.uz), si = Math.abs(-dx * e.uz + dz * e.ux);
          if (al > e.pit || si > e.lev) continue;
          const sk = clamp(Math.min(e.pit - al, e.lev - si) / 3, 0.35, 1);
          if (u.vaunu) this.vahingoita(u, e.vahinko * 2 * sk, null, true, e.x, e.z);
          else { u.lama = 100; this.vahingoita(u, e.vahinko * sk * (u.poterossa ? 0.6 : 1), null, true, e.x, e.z, true); }
        }
        continue;
      }
      if (e.tyyppi === 'lohkaisu') {   // part of a building fell: some of the men in it go with it
        const t = e.talo, q = e.lohko;
        for (const s of t.sisalla.slice()) if (this.rng() < clamp(e.osuus * 2, 0.08, 0.7)) this.vahingoita(s, 40 + this.rng() * 90, null, true, q.x, q.z);
        const liikaa = t.sisalla.filter((s) => s.elossa && s.talo === t).slice(t.paikat);
        if (liikaa.length) this.kaskePoistu(liikaa);
        for (const u of this.yksikot()) {   // and falling blocks reach the men below
          if (u.talo || Math.hypot(u.x - q.x, u.z - q.z) > q.r + 3) continue;
          if (u.vaunu) this.vahingoita(u, 30, null, true, q.x, q.z);
          else { u.lama = Math.min(100, u.lama + 60); this.vahingoita(u, 20 + this.rng() * 40, null, true, q.x, q.z); }
        }
        const oma = t.sisalla.some((s) => s.puoli === 0 && s.elossa);
        this.viesti(`${t.nimi || t.id}: osa talosta sortui`, oma ? 0 : null, { x: q.x, z: q.z, ping: true, halytys: oma });
        continue;
      }
      if (e.tyyppi === 'romahdus') {
        const t = e.talo;
        for (const s of t.sisalla.slice()) {
          if (this.rng() < 0.55) this.vahingoita(s, 999, null, true, t.x, t.z);
          else { this._poistuTalosta(s); s.hp = 1; this.vahingoita(s, 5, null, true, t.x, t.z); }
        }
        t.sisalla = t.sisalla.filter((s) => s.talo === t && s.elossa);
        // falling walls: everyone within TALO.sortuma_sade of the footprint is hit, the closer the worse
        const sb = t.bbox;
        for (const u of this.yksikot()) {
          if (u.tila === 'kuollut' || u.talo) continue;
          const sd = Math.hypot(Math.max(sb.x0 - u.x, 0, u.x - sb.x1), Math.max(sb.z0 - u.z, 0, u.z - sb.z1));
          if (sd > TALO.sortuma_sade) continue;
          const sk = 1 - sd / TALO.sortuma_sade;
          if (u.vaunu) this.vahingoita(u, TALO.sortuma_vahinko * 2 * sk, null, true, t.x, t.z);
          else { u.lama = 100; this.vahingoita(u, TALO.sortuma_vahinko * sk * (u.poterossa ? 0.6 : 1), null, true, t.x, t.z, sk > 0.6); }
        }
        this.viesti(`${t.nimi || t.id} romahti`, null, { x: t.x, z: t.z, ping: true });
      } else if (e.tyyppi === 'sivurajahdys') {
        this.ajastimet.push({ aika: this.aika + e.viive, f: () => { const p = e.e?.fys?.p; this._rajahda('romu', p ? p.x : e.x, 0.8, p ? p.z : e.z, -1); } });
      }
    }
    // burning buildings: lose hp until they collapse, smoke hurts the garrison (käyttäjä: "focus in building damage")
    this._paloAj = (this._paloAj || 0) - dt;
    if (this._paloAj <= 0) {
      const pdt = 0.5; this._paloAj = pdt;
      this._palavat = this.k.taloLista.filter((t) => !t.romahtanut && t.palot?.length);
      for (const t of this.k.taloLista) {
        if (t.romahtanut || !t.palot || !t.palot.length) continue;
        if (!t._paloIlmoitettu && t.sisalla.some((s) => s.puoli === 0 && s.elossa)) { t._paloIlmoitettu = true; this.viesti(`${t.nimi || t.id} palaa – varuskunta vaarassa`, 0, { x: t.x, z: t.z, ping: true, halytys: true }); }
        for (const s of t.sisalla.slice()) if (s.elossa) this.vahingoita(s, TALO.savu_vahinko * t.palot.length * pdt, null);
        if (t.hp < t.hpMax * 0.25 || t.sisalla.some((u) => u.puoli === 0 && u.toimii && u.hp < 45)) {   // the player's garrison gets out by itself
          const omat = t.sisalla.filter((u) => u.puoli === 0 && u.toimii);
          if (omat.length) { this.kaskePoistu(omat); this.viesti(`${t.nimi || t.id}: varuskunta poistuu romahtavasta talosta`, 0, { x: t.x, z: t.z, ping: true, halytys: true }); }
        }
        this.tuho.vahingoita(t, t.hpMax * (TALO.palo_perus + TALO.palo_lisa * t.palot.length) * pdt, null, null, 'palo');
        if (t._hiipuu) t.palot = t.palot.filter((p) => p.ika < p.kesto);   // gutted: the fires burn out
        // a hot fire jumps to a close neighbour (once per building)
        t._paloAika = (t._paloAika || 0) + pdt;
        if (!t._levinnyt && !t.romahtanut && (t._paloKetju || 0) < TALO.leviaa_ketju && t.palot.length >= 2 && t._paloAika > TALO.leviaa_viive && this.rng() < TALO.leviaa_tod * pdt) {
          t._naapurit ??= this.k.taloLista.filter((q) => q !== t && Math.hypot(Math.max(q.bbox.x0 - t.bbox.x1, 0, t.bbox.x0 - q.bbox.x1), Math.max(q.bbox.z0 - t.bbox.z1, 0, t.bbox.z0 - q.bbox.z1)) <= TALO.leviaa_etaisyys);
          const n = t._naapurit.find((q) => !q.romahtanut && !q.palot.length);
          if (n) {
            t._levinnyt = true; n._paloKetju = (t._paloKetju || 0) + 1;
            this.tuho._sytyta(n, 0.35);
            this.viesti(`Palo leviää: ${n.nimi || n.id}`, null, { x: n.x, z: n.z, ping: true, halytys: n.sisalla.some((u) => u.puoli === 0) });
          }
        }
      }
    }
    // alarm when the enemy shows up near our HQ (at most every 40 s)
    this._hqAj = (this._hqAj || 0) - dt;
    if (this._hqAj <= 0) {
      this._hqAj = 1;
      const hq = this.puolet[0].paamaja;
      const lahella = this.yksikot().filter((u) => u.puoli === 1 && u.toimii && this.aika - u.nahty[0] < 3 && Math.hypot(u.x - hq.x, u.z - hq.z) < 130), n = lahella.length;
      if (n && this.aika - (this._hqHalytys ?? -99) > 40) {
        this._hqHalytys = this.aika;
        const x = lahella.reduce((a, u) => a + u.x, 0) / n, z = lahella.reduce((a, u) => a + u.z, 0) / n;
        this.viesti(`BEISSI HYÖKKÄYKSEN ALLA (${n})`, 1, { x, z, ping: true, halytys: true });
      }
    }
    this._valtausAj = (this._valtausAj || 0) - dt;
    if (this._valtausAj <= 0) { this._valtausAj = 0.25; this._valtaus(0.25); }
    // win / lose
    const omaHQ = this.pisteet.find((p) => p.paamaja === 0), vihuHQ = this.pisteet.find((p) => p.paamaja === 1);
    // only capturing the HQ ends the game (käyttäjä 16.12.: collapsing buildings must not end it; ruins can be taken)
    if (vihuHQ.omistaja === 0) this.loppu = { voitto: true, aika: this.aika };
    else if (omaHQ.omistaja === 1) this.loppu = { voitto: false, aika: this.aika };
  }
}
