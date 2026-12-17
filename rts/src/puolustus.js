// PUOLUSTUS mode: hold the HQ (Jupiterinkatu 6) for KESTO seconds against growing waves. Replaces the enemy
// commander's thinking for this game (its paivita is swapped on the instance); score = kills, time and survivors.
import { RYHMAT, PUOLI } from './saannot.js';

const KESTO = 12 * 60, EKA = 40, TAUKO = 25, AVAIN = 'peltosaari-rts-puolustus-ennatys';
// what arrives in wave n (1-based); the last row repeats and grows
const AALLOT = [
  ['kivaari'], ['kivaari', 'kivaari'], ['kivaari', 'kk', 'kivaari'], ['kivaari', 'sinko', 'kivaari', 'tark'],
  ['kivaari', 'kk', 'sinko', 'vaunu'], ['kivaari', 'kivaari', 'kk', 'sinko', 'heitin'],
  ['kivaari', 'kivaari', 'kk', 'sinko', 'vaunu', 'heitin'], ['kivaari', 'kivaari', 'kivaari', 'kk', 'kk', 'sinko', 'vaunu', 'vaunu'],
];
const kello = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

class Puolustus {
  constructor(X) {
    this.X = X; this.peli = X.peli; this.aalto = 0; this.seuraava = EKA; this.pisteet = 0; this.tapot = 0; this.aj = 0; this.tulo = 0;
    const P = this.peli;
    P.puolustus = this;
    P.asetaVaikeus('1');
    // no standing enemy army: everything arrives in waves
    for (let i = P.sotilaat.length - 1; i >= 0; i--) if (P.sotilaat[i].puoli === PUOLI.VIHU) P.sotilaat.splice(i, 1);
    for (let i = P.vaunut.length - 1; i >= 0; i--) if (P.vaunut[i].puoli === PUOLI.VIHU) P.vaunut.splice(i, 1);
    for (let i = P.ryhmat.length - 1; i >= 0; i--) if (P.ryhmat[i].puoli === PUOLI.VIHU) P.ryhmat.splice(i, 1);
    P.puolet[PUOLI.VIHU].jono.length = 0;
    P.puolet[PUOLI.PELAAJA].tarvikkeet += 450;
    X.komentaja.paivita = (dt) => this.paivita(dt);
    // the men start in and around the HQ (the surplus digs in along its walls)
    P.kaskeTalo(P.yksikot().filter((u) => u.puoli === PUOLI.PELAAJA && !u.vaunu), P.puolet[PUOLI.PELAAJA].paamaja);
    this.palkki = document.createElement('div');
    this.palkki.id = 'puolustus';
    this.palkki.style.cssText = 'position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:5;pointer-events:none;background:rgba(12,14,12,.82);border:1px solid #6d6a50;padding:5px 16px;font:600 13px/1.4 system-ui,sans-serif;letter-spacing:.06em;color:#e8e4d0;white-space:nowrap';
    document.body.appendChild(this.palkki);
    // the order hint and the walkthrough move down below the bar
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '#vihje{top:80px}#opastus{top:116px}' }));
    const hq = P.puolet[PUOLI.PELAAJA].paamaja;
    P.viesti(`PUOLUSTUS: pidä beissi ${KESTO / 60} minuuttia. Kaivaudu ja miehitä talot – ensimmäinen aalto ${EKA} s päästä.`, 0, { x: hq.x, z: hq.z });
    this.paivitaPalkki();
  }

  /** A walkable staging point 150-230 m from the HQ, away from the player's men. */
  lahtopaikka(tankki) {
    const P = this.peli, hq = P.puolet[PUOLI.PELAAJA].paamaja;
    let paras = null, pp = -Infinity;
    for (let i = 0; i < 24; i++) {
      const a = P.rng() * 6.283, d = 150 + P.rng() * 80;
      const q = P.navi.lahin(hq.x + Math.cos(a) * d, hq.z + Math.sin(a) * d, 14, tankki ? 2 : 0);
      if (!q) continue;
      let lahin = 200;
      for (const u of P.yksikot()) if (u.puoli === PUOLI.PELAAJA && u.toimii) lahin = Math.min(lahin, Math.hypot((u.talo?.x ?? u.x) - q.x, (u.talo?.z ?? u.z) - q.z));
      const piste = lahin + P.rng() * 30;
      if (piste > pp) { pp = piste; paras = q; }
    }
    return paras || P.puolet[PUOLI.VIHU].kokoon;
  }

  uusiAalto() {
    const P = this.peli, n = ++this.aalto;
    const rivi = AALLOT[Math.min(n, AALLOT.length) - 1].slice();
    for (let i = AALLOT.length; i < n; i++) rivi.push(i % 2 ? 'kk' : 'kivaari');
    const hq = P.puolet[PUOLI.PELAAJA].paamaja, ovi = hq.ovet[0] || hq;
    let alku = this.lahtopaikka(false);
    rivi.forEach((id, k) => {
      if (k && k % 3 === 0) alku = this.lahtopaikka(false);   // bigger waves come from several directions
      const tyyppi = RYHMAT.find((q) => q.id === id);
      const r = P.synny(PUOLI.VIHU, tyyppi);
      const paikka = tyyppi.vaunu ? this.lahtopaikka(true) : alku;
      const yks = r.vaunu ? [r.vaunu] : r.jasenet;
      yks.forEach((u, i) => {
        const q = r.vaunu ? paikka : P.navi.lahin(paikka.x + (i % 3 - 1) * 1.6, paikka.z + Math.floor(i / 3) * 1.6, 12) || paikka;
        u.x = q.x; u.z = q.z; u.polku = null; u.kasky = null; u.jono = null;
      });
      r._aalto = n;
      this.hyokkaa(r, ovi);
    });
    P.viesti(`AALTO ${n} lähestyy (${rivi.length} ryhmää)`, 1, { x: alku.x, z: alku.z, ping: true, halytys: true });
  }

  hyokkaa(r, ovi) {
    const P = this.peli, yks = r.vaunu ? [r.vaunu] : r.elossa;
    if (!yks.length) return;
    const x = ovi.x + (P.rng() - 0.5) * 14, z = ovi.z + (P.rng() - 0.5) * 14;
    if (r.tyyppi.id === 'heitin') P.kaskeLiiku(yks, (yks[0].x + x) / 2, (yks[0].z + z) / 2);
    else P.kaskeLiiku(yks, x, z, true);
  }

  paivita(dt) {
    const P = this.peli;
    if (P.loppu) return;
    const aika = P.aika;
    if (aika >= this.seuraava && aika < KESTO - 45) {
      this.uusiAalto();
      this.alkoi = aika; this.torjuttu = false;
      this.seuraava = aika + Math.max(55, 85 - this.aalto * 4);
    }
    // wave beaten off: a short breather with fresh supplies before the next one
    if (this.aalto && !this.torjuttu && aika - this.alkoi > 15
        && !P.sotilaat.some((u) => u.puoli === PUOLI.VIHU && u.toimii) && !P.vaunut.some((v) => v.puoli === PUOLI.VIHU && v.toimii)) {
      this.torjuttu = true;
      const lisa = 50 + this.aalto * 15;
      P.puolet[PUOLI.PELAAJA].tarvikkeet += lisa;
      this.seuraava = aika + TAUKO;
      const hq = P.puolet[PUOLI.PELAAJA].paamaja;
      P.viesti(`AALTO ${this.aalto} TORJUTTU – varustaudu ${TAUKO} s, +${lisa} tarviketta (Y täydentää)`, 0, { x: hq.x, z: hq.z, ping: true });
    }
    this.aj -= dt;
    if (this.aj <= 0) {
      this.aj = 4;
      const hq = P.puolet[PUOLI.PELAAJA].paamaja, ovi = hq.ovet[0] || hq;
      // idle attackers press on: mortars shell the HQ once in range, everyone else heads for the door
      for (const r of P.ryhmat) {
        if (r.puoli !== PUOLI.VIHU || !r.elossa.length) continue;
        const yks = r.vaunu ? [r.vaunu] : r.elossa;
        if (yks.some((u) => u.polku || u.odottaa || u.talo)) continue;
        const d = Math.hypot(yks[0].x - hq.x, yks[0].z - hq.z);
        if (r.tyyppi.id === 'heitin' && d < 230) { if (yks[0].kasky?.tyyppi !== 'tulita') P.kaskeTulita(yks, hq.x, hq.z); }
        else if (r.vaunu && d < 60) P.kaskeHyokkaaTalo(yks, hq);
        else if (d > 9) this.hyokkaa(r, ovi);
        else P.kaskeTalo(yks, hq);
      }
    }
    // supplies: kills pay for reinforcements
    const tapot = P.puolet[PUOLI.PELAAJA].tapot;
    if (tapot > this.tapot) { P.puolet[PUOLI.PELAAJA].tarvikkeet += (tapot - this.tapot) * 7; this.tapot = tapot; }
    this.pisteet = tapot * 10 + Math.floor(Math.min(aika, KESTO));
    if (aika >= KESTO) {
      this.pisteet += 500 + P.sotilaat.filter((u) => u.puoli === PUOLI.PELAAJA && u.elossa).length * 15;
      P.loppu = { voitto: true, aika };
    }
    this.paivitaPalkki();
  }

  paivitaPalkki() {
    const P = this.peli, seur = this.seuraava < KESTO - 45 ? `seuraava aalto ${kello(this.seuraava - P.aika)}` : 'viimeinen aalto';
    const tila = this.torjuttu && this.seuraava < KESTO - 45 ? `VARUSTAUDU ${kello(this.seuraava - P.aika)}` : seur;
    const t = `PUOLUSTUS · AALTO ${this.aalto} · ${tila} · KESTÄ VIELÄ ${kello(KESTO - P.aika)} · PISTEET ${this.pisteet}`;
    if (t !== this._t) { this._t = t; this.palkki.textContent = t; }
  }

  /** Lines for the end screen; stores the best score. */
  lopputeksti() {
    this.palkki.remove();
    let ennatys = 0; try { ennatys = +localStorage.getItem(AVAIN) || 0; } catch {}
    const uusi = this.pisteet > ennatys;
    if (uusi) try { localStorage.setItem(AVAIN, this.pisteet); } catch {}
    return `<p>${this.peli.loppu.voitto ? 'Beissi kesti. Aallot loppuivat ennen teitä.' : `Beissi kaatui aallossa ${this.aalto}.`}</p>
      <p><b>PISTEET ${this.pisteet}</b> · ${uusi ? 'UUSI ENNÄTYS' : `ennätys ${ennatys}`}</p>`;
  }
}

// the record on the start-screen button
try {
  const e = +localStorage.getItem(AVAIN) || 0, b = document.getElementById('b-puolustus');
  if (e && b) b.textContent += ` · ENNÄTYS ${e}`;
} catch {}

// start-screen button (hud.js also uses it for "play again")
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#b-puolustus')) return;
  const X = window.PELTOSAARI;
  if (!X || X.peli.puolustus) return;
  new Puolustus(X);
  document.getElementById('aloitus').hidden = true;
  X.peli.aani?.herata?.();
  X.hud.nopeus = 1; X.hud._nopeusNapit();
});
