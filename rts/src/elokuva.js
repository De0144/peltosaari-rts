// Cinema mode ("director camera", key I): cuts between the interesting things on the map (firefights, incoming
// rockets, collapses, burning buildings, tanks), slow motion on impacts and collapses, 2.39:1 letterbox, title card
// with an opening fly-over, and an AI-vs-AI "ELOKUVA" start option. Sound hooks are optional calls into aani.js
// (audio session): elokuva(), hidasta(), normaali(), kortti().
// The THREE camera is driven directly here; rtsk (kamera.js) only mirrors the look point so that audio, fog, rain and
// the sun shadow follow, and gets the pose back when the player takes over.
import * as THREE from 'three';
import { clamp, lerp } from './apu.js';
import { Komentaja } from './komentaja.js';
import { Loppu } from './loppu.js';
import { Kuvaus } from './kuvaus.js';
import { RYHMAT, SIM_ASKEL, PUOLI, TUKI, TORNI } from './saannot.js';

const KESKI = { x: 30, z: 0 };   // middle of the housing blocks
// places worth a look when the fighting pauses (coordinates from the world session); a = side the camera looks from
const ILMAISKUT = ['a10', 'pommi', 'palopommi', 'isopommi'];   // flown in by a plane (iskut.js)
const MAAMERKIT = [
  { nimi: 'Peltosaaren Piletti', x: -12, z: 3, a: 1.72, d0: 25, d1: 17, h0: 4.6, h1: 3.4 },   // along the street: the neon and the terrace
  { nimi: 'Telluskadun aukio', x: 25.6, z: 1.7, a: 0.8 },
  { nimi: 'Keltainen seinä', x: -10, z: 26, a: 0.2 },
];
const R = Math.random;
const vali = (a, b) => a + R() * (b - a);
const pehmea = (u) => u * u * (3 - 2 * u);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();
const OHJUS_KESTO = 5.6;   // ohjus.js KESTO: the missile's flight time, game seconds

export class Elokuva {
  constructor(o) {
    Object.assign(this, o);   // peli, tuho, ef, navi, fys, kartta, kamera, rtsk, hud, jalki, komentaja, piirto
    this.paalla = false;
    this.botti = null;                 // AI for the player's side (ELOKUVA start option)
    this.lammitys = false;             // fast-forwarding behind the title card: the main loop must not step
    this.pose = { p: new THREE.Vector3(), t: new THREE.Vector3(), fov: 30 };
    this.kuva = null;                  // current shot
    this.pyyhkaisy = null;             // whip-pan in progress
    this.hidas = null;                 // slow motion in progress
    this._hidasLoppu = -99;
    this.aika = 0;                     // real seconds in cinema mode
    this.pamaukset = [];               // recent explosions {x, z, aika (game), paino}
    this._romahdus = null;             // collapse waiting for a shot
    this._viimeiset = [];              // recent subjects (avoid repeating)
    this.taytto = new THREE.HemisphereLight(0x93a9d6, 0x3a2a1c, 0);
    this.scene.add(this.taytto);
    this._dom();
    this._koukut();
    this.loppu = new Loppu({ peli: this.peli, tuho: this.tuho, kamera: this.kamera, canvas: this.jalki.r.domElement });
    this._syote();
    this.kuvaus = new Kuvaus(this);
  }

  get aani() { return this.peli.aani; }

  // ------------------------------------------------------------------------------------------ hooks into the sim
  _koukut() {
    const { tuho, peli } = this;
    this._kuunteleTuhoa();
    const romahda = tuho.romahda.bind(tuho);
    tuho.romahda = (t) => {
      const uusi = !t.romahtanut;
      romahda(t);
      if (uusi && this.paalla && !this.lammitys && !t._eloTorni) this._romahdus = { t, aika: this.aika };
    };
    const rajahda = peli._rajahda.bind(peli);
    peli._rajahda = (laji, x, y, z, ...muut) => {
      rajahda(laji, x, y, z, ...muut);
      const paino = { ohjus: 12, raketti: 10, tykki: 4, heitin: 3, sinko: 3, kranaatti: 1.5, romu: 3, a10: 2, pommi: 14, palopommi: 8, isopommi: 30 }[laji] ?? 1;
      this.pamaukset.push({ x, z, aika: peli.aika, paino });
      if (this.pamaukset.length > 40) this.pamaukset.shift();
    };
  }

  /** Destruction events as they are queued: a tower's frame giving way, a tower starting to lean, its pieces landing. */
  _kuunteleTuhoa() {
    const lista = this.tuho.tapahtumat, ed = lista.push, elo = this;
    lista.push = function (...uudet) { for (const e of uudet) elo._tuhoTapahtuma(e); return ed.apply(this, uudet); };
  }
  _tuhoTapahtuma(e) {
    if (!this.paalla || this.lammitys || this.kuvaus.paalla) return;
    const t = e.talo;
    if (!t) return;
    if (e.tyyppi === 'pylvas' && !t.romahtanut && !t._eloTorni && e.poissa > e.yhteensa * TORNI.pettaa) {
      t._eloTorni = true;   // it comes down in a second (TORNI.viive): be there for the groan
      this._torni = { t, tapa: this.tuho.sortuma.tapa(t), aika: this.aika };
    } else if (e.tyyppi === 'kallistuu') {
      t._eloTorni = true;
      this._kaato = { t, aika: this.aika };
    } else if (e.tyyppi === 'kaatuminen' && this.kuva?.tyyli === 'kaato' && this.kuva.talo === t && !this.kuva.laskeutui) {
      this.kuva.laskeutui = true;   // the first piece hits the ground: hold a little longer, then move on
      this.kuva.kesto = Math.min(this.kuva.kesto, this.kuva.t + 5);
    }
  }

  /** AI vs AI film: now and then a side calls in a strike on a garrisoned enemy building, so the film has them. */
  _tilaaIsku() {
    const { peli } = this;
    if (!this.botti || this.lammitys || peli.loppu) return;
    this._iskuAj ??= peli.aika + 30;
    if (peli.aika < this._iskuAj) return;
    this._iskuAj = peli.aika + 45 + R() * 35;
    const puoli = this._iskuPuoli = 1 - (this._iskuPuoli ?? 1), vihu = 1 - puoli;
    const omat = peli.yksikot().filter((u) => u.elossa && u.puoli === puoli);
    let paras = null;
    for (const q of peli.pisteet) {
      const t = q.talo;
      if (t.romahtanut || q.omistaja !== vihu || q.paamaja >= 0) continue;
      const sis = t.sisalla.filter((u) => u.puoli === vihu).length;
      if (!sis || omat.some((u) => Math.hypot((u.talo || u).x - t.x, (u.talo || u).z - t.z) < 50)) continue;
      const arvo = sis + (t.ankkurit ? 5 : 0) + t.korkeus * 0.08 + R() * 3;
      if (!paras || arvo > paras.arvo) paras = { t, arvo };
    }
    if (!paras) return;
    const t = paras.t, ilma = window.PELTOSAARI?.ilmatuki;
    const lajit = [['pommi', 3], ['a10', 3], ['palopommi', 1.5], ['raketit', 1]];
    if (puoli === PUOLI.PELAAJA && ilma?.ohjus) lajit.push(['ohjus', t.ankkurit ? 6 : 3]);
    if (!this._isoKaytetty && this.aika > 240) lajit.push(['isopommi', 1.5]);
    let s = lajit.reduce((a, l) => a + l[1], 0) * R();
    const valittu = lajit.find((l) => (s -= l[1]) <= 0)?.[0] || 'pommi';
    for (const laji of [valittu, 'pommi', 'a10', 'raketit']) {
      if (laji === 'ohjus') {
        const P = peli.puolet[puoli];
        if (P.tarvikkeet < 300) continue;
        P.tarvikkeet -= 300;
        ilma.ohjus.laukaise(this._ohjusKohde(t, puoli), false);
        return;
      }
      if (peli.kaytaTuki(puoli, laji, t.x, t.z)) { if (laji === 'isopommi') this._isoKaytetty = true; return; }
    }
  }
  /** A wall point low on the side facing our headquarters (a tower's anchors are down there). */
  _ohjusKohde(t, puoli) {
    const hq = this.peli.puolet[puoli].paamaja, a = Math.atan2(hq.x - t.x, hq.z - t.z), y = t.ankkurit ? 2.2 : Math.min(8, t.korkeus * 0.4);
    const h = this.kartta.osuma(t.x + Math.sin(a) * 90, y, t.z + Math.cos(a) * 90, t.x, y, t.z, null, true);
    if (h && h.talo === t) return { x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: t, normaali: h.normaali, viive: !t.ankkurit && R() < 0.5 };
    return { x: t.x, y: t.korkeus, z: t.z, talo: t, normaali: new THREE.Vector3(0, 1, 0), viive: false };
  }

  // ------------------------------------------------------------------------------------------ DOM and input
  _dom() {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'elokuva.css';
    document.head.appendChild(css);
    const d = document.createElement('div');
    d.id = 'elokuva';
    d.innerHTML = `<i class="palkki yla"></i><i class="palkki ala"></i>
      <div id="elo-musta"></div>
      <div id="elo-kortti"><h1>PELTOSAARI</h1><h2>RINTAMA</h2><p></p></div>
      <div id="elo-teksti"></div>
      <div id="elo-vihje"><kbd>I</kbd> / klikkaus: vapaa kamera</div>`;
    document.body.appendChild(d);
    this.el = d;
    const botti = document.createElement('button');
    botti.id = 'elo-botti'; botti.hidden = true;
    botti.textContent = 'BOTTI OHJAA JOUKKOJASI – OTA KOMENTO';
    botti.addEventListener('click', () => { this.botti = null; botti.hidden = true; });
    document.getElementById('hud').appendChild(botti);
    this.bottiNappi = botti;
    // top bar button
    const ohje = document.getElementById('b-ohje');
    const nappi = document.createElement('button');
    nappi.id = 'b-elokuva'; nappi.textContent = 'ELOKUVA'; nappi.title = 'Elokuvatila (I)';
    nappi.addEventListener('click', (e) => { e.stopPropagation(); nappi.blur(); this.aloita(); });
    ohje.after(nappi);
    // help text
    const p = document.createElement('p');
    p.innerHTML = '<kbd>I</kbd> elokuvatila: kamera leikkaa itse taisteluihin, iskuihin ja sortumiin (mikä tahansa näppäin tai klikkaus palauttaa vapaan kameran)';
    document.querySelector('#ohje .sarakkeet > div:last-child')?.appendChild(p);
  }

  _syote() {
    const lapi = new Set(['KeyN', 'KeyU', 'KeyM']);   // night, rain, sound: keep watching
    addEventListener('keydown', (e) => {
      if (e.metaKey || /^(F\d+|Shift|Alt|Control|Meta|CapsLock)/.test(e.code)) return;
      if (this.loppu.el || this.kuvaus.paalla || e.code === 'KeyJ') return;   // replay and photo mode have their own keys
      if (!this.paalla) {
        if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.altKey && document.getElementById('aloitus').hidden) this.aloita();
        return;
      }
      if (lapi.has(e.code)) return;
      e.preventDefault(); e.stopImmediatePropagation();   // the key that leaves must not also order troops
      if (!e.repeat && this.aika > 0.4 && !this.lammitys) this.lopeta();
    }, true);
    const osoitin = (e) => {
      if (!this.paalla || this.kuvaus.paalla || e.target.closest?.('#loppu, #kohokohdat')) return;
      e.stopImmediatePropagation();
      if (e.type === 'wheel' || e.type === 'pointerdown') e.preventDefault();
      // trackpad momentum right after starting must not end the film
      if (this.aika > (e.type === 'wheel' ? 1.2 : 0.4) && !this.lammitys) this.lopeta();
    };
    addEventListener('pointerdown', osoitin, true);
    addEventListener('wheel', osoitin, { capture: true, passive: false });
  }

  // ------------------------------------------------------------------------------------------ start / stop
  /** Start-screen option: AI commands both sides, the battle is warmed up behind the title card. */
  async katsele() {
    const { peli, hud } = this;
    this.botti = new Komentaja(peli, PUOLI.PELAAJA);
    hud.nopeus = 1; hud._nopeusNapit();
    this.aloita({ alku: true });
    await this._lammita();
    this._alkulento();
  }

  async _lammita() {
    const { peli, tuho, ef, navi, fys, komentaja, kamera } = this;
    this.lammitys = true;
    this.el.classList.add('lataa');
    const aani = peli.aani;
    peli.aani = null; ef.aani = null;   // no sound flood from the skipped minute
    const hae = (id) => RYHMAT.find((r) => r.id === id);
    for (const puoli of [0, 1]) {
      for (const id of ['vaunu', 'kivaari', 'kivaari', 'kk', 'sinko', 'heitin']) peli.synny(puoli, hae(id));
      peli.puolet[puoli].tarvikkeet += 600;
    }
    const DT = SIM_ASKEL * 2;
    const alku = performance.now();
    try {
      for (let i = 0; i < 100 / DT && !peli.loppu; i++) {
        peli.askel(DT); komentaja.paivita(DT); this.botti.paivita(DT);
        navi.paivita(20); tuho.paivita(DT); fys?.paivita(DT, (e, M) => tuho._asetaMatriisi(e, M)); ef.paivita(DT, kamera);
        if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0));
        if (performance.now() - alku > 9000) break;
        if (peli.aika > 25 && i % 15 === 0) {   // both sides shooting: the film can start
          const n = [0, 0];
          for (const s of peli.sotilaat) if (peli.aika - (s._ampui ?? -99) < 1.5) n[s.puoli]++;
          if (n[0] >= 1 && n[1] >= 1 && n[0] + n[1] >= 4) break;
        }
      }
    } finally {
      peli.aani = aani; ef.aani = aani;
      peli.viestit.length = 0;
      this.pamaukset.length = 0;
      this.lammitys = false;
      this.el.classList.remove('lataa');
    }
  }

  aloita({ alku = false } = {}) {
    if (this.paalla) return;
    const { rtsk, hud, kamera } = this;
    this.paalla = true; this.aika = 0;
    this.kuva = null; this.pyyhkaisy = null; this.hidas = null; this._romahdus = null; this._loppuNaytetty = false;
    hud.asetaTila(null); hud.valitse([]);
    this._rintama = hud.rintama.mesh.visible; hud.rintama.mesh.visible = false;
    this._nopeus = hud.nopeus;
    if (!hud.nopeus) { hud.nopeus = 1; hud._nopeusNapit(); }
    this._near = kamera.near; this._far = kamera.far;
    this.pose.p.copy(kamera.position); this.pose.t.copy(rtsk.kohde); this.pose.fov = kamera.fov;
    this.bottiNappi.hidden = true;
    document.body.classList.add('elokuva');
    for (const g of this.piirto.haamut) g.h.visible = false;   // no see-through silhouettes on film
    this.aani?.elokuva?.(true);
    if (!alku) this._otsikkoLyhyt();
  }

  lopeta() {
    if (!this.paalla) return;
    const { rtsk, hud, kamera, jalki } = this;
    this.paalla = false;
    this.taytto.intensity = 0;
    this._normaali();
    this.aani?.elokuva?.(false);
    clearTimeout(this._korttiAj); this._kortti(false);
    this._teksti('');
    document.body.classList.remove('elokuva');
    this.el.classList.remove('ikkunasta');
    for (const g of this.piirto.haamut) g.h.visible = true;
    hud.rintama.mesh.visible = this._rintama;
    this.bottiNappi.hidden = !this.botti;
    jalki.pyyhkaisy?.set(0, 0);
    // hand the current view back to the player camera
    const t = this.pose.t, p = this.pose.p;
    const vaaka = Math.hypot(p.x - t.x, p.z - t.z);
    rtsk.katso(t.x, t.z);
    rtsk.etaisyys = rtsk.etTavoite = clamp(Math.hypot(vaaka, p.y), 130, 300);   // an overview, never inside a wall
    rtsk.kierto = rtsk.kiTavoite = Math.atan2(p.x - t.x, p.z - t.z);
    rtsk.kallistus = rtsk.kaTavoite = clamp(Math.atan2(p.y, vaaka), 0.9, 1.2);
    rtsk.nopeus.set(0, 0); rtsk.napit.clear(); rtsk.vapaa = 0;
    kamera.fov = 30; kamera.near = this._near; kamera.far = this._far; kamera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------------------------------ titles
  _kortti(nakyy, teksti = '') {
    const k = this.el.querySelector('#elo-kortti');
    if (teksti !== null) k.querySelector('p').textContent = teksti;
    k.classList.toggle('nakyy', nakyy);
  }
  _naytaKortti(teksti, kesto, o) {
    clearTimeout(this._korttiAj);
    const iskuun = this.aani?.kortti?.(o) ?? 0;
    this._korttiAj = setTimeout(() => {
      this._kortti(true, teksti);
      this._korttiAj = setTimeout(() => this._kortti(false, null), kesto * 1000);
    }, iskuun * 1000);
  }
  _otsikkoLyhyt() { this._naytaKortti('Riihimäki · kesä', 2.4, { nousu: 0 }); }
  _teksti(t) {
    const el = this.el.querySelector('#elo-teksti');
    if (el.textContent === t) return;
    el.textContent = t;
    el.classList.remove('nakyy'); void el.offsetWidth;
    if (t) el.classList.add('nakyy');
  }

  // ------------------------------------------------------------------------------------------ time
  // no slow motion any more (käyttäjä 17.12.: "en tykkää niistä hidastuksista. Eli ne hidastukset voi ottaa kokonaan pois.")
  _normaali() {
    if (!this.hidas) return;
    this.hidas = null;
    this.aani?.normaali?.();
  }
  /** Game speed multiplier for this frame: 0 in photo mode, otherwise 1. */
  kerroin(dt) {
    if (this.kuvaus?.paalla) return 0;   // photo mode: time stands still
    if (this.peli.loppu && !this._loppuAuto) {
      this._loppuAuto = true;
      if (!this.paalla) setTimeout(() => this.aloita({ alku: true }), 1500);
    }
    return 1;
  }

  // ------------------------------------------------------------------------------------------ choosing subjects
  _ehdokkaat() {
    const { peli } = this;
    const nyt = peli.aika, lista = [];
    // firefights: recent shooters in 40 m cells
    const solut = new Map();
    for (const s of peli.yksikot()) {
      if (!s.elossa || nyt - (s._ampui ?? -99) > 3) continue;
      const x = s.talo ? s.talo.x : s.x, z = s.talo ? s.talo.z : s.z;
      const avain = `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
      let c = solut.get(avain);
      if (!c) solut.set(avain, c = { x: 0, z: 0, n: 0, puolet: [0, 0], talo: null });
      c.x += x; c.z += z; c.n++; c.puolet[s.puoli]++;
      if (s.talo) c.talo = s.talo;
    }
    const tulitaistelut = [...solut.values()].map((c) => ({ ...c, x: c.x / c.n, z: c.z / c.n }));
    for (const c of tulitaistelut) {
      const vastus = tulitaistelut.some((d) => Math.hypot(d.x - c.x, d.z - c.z) < 110 && d.puolet[c.puolet[0] ? 1 : 0] > 0);
      let paino = c.n * 3 + (vastus ? 14 : 0);
      for (const p of this.pamaukset) if (nyt - p.aika < 4 && Math.hypot(p.x - c.x, p.z - c.z) < 30) paino += p.paino * 2;
      lista.push({ laji: 'taistelu', x: c.x, z: c.z, paino, talo: c.talo });
    }
    // burning buildings, more so just before they give in
    for (const t of this.kartta.taloLista) {
      if (t.romahtanut || !t.palot?.length) continue;
      lista.push({ laji: 'palo', x: t.x, z: t.z, talo: t, paino: 10 + t.palot.length * 2 + (t.hp < t.hpMax * 0.25 ? 12 : 0) });
    }
    for (const v of peli.vaunut) {
      if (v.tila === 'kuollut') continue;
      lista.push({ laji: 'vaunu', x: v.x, z: v.z, yksikko: v, paino: 3 + (nyt - (v._ampui ?? -99) < 4 ? 18 : 0) + (v.polku ? 5 : 0) });
    }
    for (const r of peli.ryhmat) {
      if (r.vaunu) continue;
      const e = r.elossa;
      if (!e.length || e[0].talo) continue;
      const k = r.keski;
      lista.push({ laji: 'ryhma', x: k.x, z: k.z, ryhma: r, paino: e.some((s) => s.liikkuu) ? 4 : 1 });
    }
    const juna = window.PELTOSAARI?.ymp?.juna;
    if (juna?.liikkeella && juna.paikka) lista.push({ laji: 'juna', x: juna.paikka.x, z: juna.paikka.z, juna, paino: 9 });
    if (this.aika - (this._maamerkkiAika ?? -99) > 40) for (const m of MAAMERKIT) lista.push({ laji: 'maamerkki', ...m, paino: peli.yo ? 10 : 7 });
    for (const P of peli.puolet) lista.push({ laji: 'maisema', x: P.paamaja.x, z: P.paamaja.z, talo: P.paamaja, paino: 1.5 });
    return lista;
  }

  _valitse() {
    let lista = this._ehdokkaat();
    if (lista.some((e) => e.paino >= 10)) lista = lista.filter((e) => e.paino >= 6);   // no empty views while things happen
    for (const e of lista) for (const [i, v] of this._viimeiset.entries()) if (Math.hypot(e.x - v.x, e.z - v.z) < 40) e.paino *= 0.2 + i * 0.12;
    for (const e of lista) if (e.laji === this.kuva?.e.laji && e.laji !== 'taistelu') e.paino *= 0.35;
    lista.sort((a, b) => b.paino - a.paino);
    const karki = lista.slice(0, 4);
    let s = karki.reduce((a, e) => a + e.paino * e.paino, 0) * R();
    return karki.find((e) => (s -= e.paino * e.paino) <= 0) || karki[0];
  }

  _nimi(x, z) {
    let paras = null, d = 28;
    for (const p of this.peli.pisteet) {
      const b = p.talo.bbox, e = Math.hypot(x - clamp(x, b.x0, b.x1), z - clamp(z, b.z0, b.z1));
      if (e < d) { d = e; paras = p; }
    }
    return paras ? paras.nimi : '';
  }

  // ------------------------------------------------------------------------------------------ building a shot
  /** Camera position for a shot at progress u (0..1) around the look point t. */
  _paikka(k, u, t, out) {
    const e = lerp(u, pehmea(u), 0.4);
    if (k.p0) return out.lerpVectors(k.p0, k.p1, e);
    const d = lerp(k.d0, k.d1, e), h = lerp(k.h0, k.h1, e), a = k.a0 + k.da * e * k.kesto;
    return out.set(t.x + Math.sin(a) * d, h, t.z + Math.cos(a) * d);
  }

  /** How well the camera sees the subject from this set-up (0..1). */
  _nakyvyys(k) {
    const { kartta } = this;
    let hyva = 0, n = 0;
    for (const u of [0, 0.5, 1]) {
      const p = this._paikka(k, u, k.kohde, _a);
      if (kartta.korkeus(p.x, p.z) > p.y - 2) return 0;   // inside a building
      for (const [ox, oz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) {
        const osuma = kartta.osuma(p.x, p.y, p.z, k.kohde.x + ox, k.kohde.y + 0.5, k.kohde.z + oz);
        n++;
        if (!osuma || (k.talo && osuma.talo === k.talo)) hyva++;
      }
    }
    return hyva / n - this._puut(k) - this._kehys(k);
  }

  /** Penalty for a wall or a roof filling the frame close to the lens (rays towards the frame edges and the ground). */
  _kehys(k) {
    let haitta = 0;
    for (const u of [0, 0.7]) {
      const p = this._paikka(k, u, k.kohde, _a), dx = k.kohde.x - p.x, dz = k.kohde.z - p.z;
      const d = Math.hypot(dx, dz, k.kohde.y - p.y), l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l;
      for (const [s, y] of [[-0.42, 0], [0.42, 0], [-0.25, -0.2], [0, -0.2], [0.25, -0.2]]) {
        const osuma = this.kartta.osuma(p.x, p.y, p.z, k.kohde.x + sx * s * d, Math.max(0.2, k.kohde.y + y * d), k.kohde.z + sz * s * d);
        if (osuma && osuma.etaisyys < d * 0.55) haitta += 0.06;
      }
    }
    return haitta;
  }

  /** Penalty for trees in front of the lens (the ray test only knows buildings). */
  _puut(k) {
    let haitta = 0;
    for (const u of [0, 0.5, 1]) {
      const p = this._paikka(k, u, k.kohde, _a), dx = k.kohde.x - p.x, dz = k.kohde.z - p.z;
      for (let f = 0; f <= 0.75; f += 0.125) {
        const y = lerp(p.y, k.kohde.y + 1, f);
        if (y > 12) continue;
        // the line of sight, and near the lens also a bit to both sides (a crown there covers a third of the frame)
        for (const s of f < 0.3 ? [-0.18, 0, 0.18] : [0]) {
          let puu = false;
          this.tuho._esineetLahella(p.x + dx * f - dz * s, p.z + dz * f + dx * s, f ? 3.5 : 6, (e) => { if (e.laji === 'puu' && !e.tila) puu = true; });
          if (puu) haitta += f < 0.3 ? 0.07 : 0.05;
        }
      }
    }
    return haitta;
  }

  _rakenna(e, tyyli) {
    const talo = e.talo || null;
    const korkeus = talo ? (talo.romahtanut && tyyli !== 'romahdus' ? 8 : talo.korkeus) : 0;
    if (tyyli === 'katto' || tyyli === 'ikkuna') return this._rakennaTalolta(e, tyyli);
    if (tyyli === 'kaato') return this._rakennaKaato(e) || this._rakenna(e, 'romahdus');
    if (tyyli === 'ylilento' || tyyli === 'ohjus') return this._rakennaTulo(e) || this._rakenna(e, 'isku');
    const k = { tyyli, e, talo, kohde: new THREE.Vector3(e.x, 1.6, e.z), t: 0, kesto: vali(5, 7), fov0: 34, fov1: 34 };
    const suunta = R() < 0.5 ? -1 : 1;
    if (tyyli === 'kierto') {
      const d = talo ? Math.max(55, korkeus * 2.4) : vali(36, 55);
      Object.assign(k, { d0: d, d1: d * 0.92, h0: vali(9, 17), da: suunta * vali(0.09, 0.15), fov0: 36, fov1: 34 });
      k.h1 = k.h0 + vali(-2, 4);
      if (talo) { k.kohde.y = korkeus * 0.4; k.h0 += korkeus * 0.4; k.h1 += korkeus * 0.4; }
    } else if (tyyli === 'tyonto') {
      Object.assign(k, { d0: vali(85, 105), d1: vali(34, 46), h0: vali(26, 36), h1: vali(9, 13), da: suunta * 0.025, fov0: 32, fov1: 28 });
      if (talo) { k.kohde.y = korkeus * 0.35; k.h1 += korkeus * 0.4; }
    } else if (tyyli === 'matala') {
      Object.assign(k, { d0: vali(24, 34), h0: vali(3, 5), da: suunta * vali(0.05, 0.09), fov0: 40, fov1: 38, kesto: vali(4, 5.5) });
      k.d1 = k.d0 * 0.85; k.h1 = k.h0 + 0.8;
    } else if (tyyli === 'maamerkki') {
      Object.assign(k, { a0: e.a + (e.d0 ? vali(-0.04, 0.04) : vali(-0.3, 0.3)), d0: e.d0 ?? vali(28, 34), d1: e.d1 ?? 23, h0: e.h0 ?? 9, h1: e.h1 ?? 6, da: suunta * (e.d0 ? 0.008 : 0.04), fov0: 40, fov1: 36 });
      k.kohde.y = 2.2; this._maamerkkiAika = this.aika;
    } else if (tyyli === 'maa') {   // at ground level, through the smoke
      Object.assign(k, { d0: vali(17, 23), h0: vali(1.5, 2.1), da: suunta * vali(0.03, 0.06), fov0: 46, fov1: 40, kesto: vali(4, 5.5) });
      k.d1 = k.d0 * 0.72; k.h1 = k.h0; k.kohde.y = talo ? Math.min(7, korkeus * 0.4) : 2.2;
    } else if (tyyli === 'nousu') {
      Object.assign(k, { d0: vali(34, 42), d1: vali(60, 75), h0: vali(4, 7), h1: vali(38, 52), da: suunta * 0.05, fov0: 36, fov1: 34 });
    } else if (tyyli === 'yla') {
      Object.assign(k, { d0: vali(120, 160), h0: vali(150, 190), da: suunta * vali(0.02, 0.05), fov0: 32, fov1: 30, kesto: vali(5.5, 7) });
      k.d1 = k.d0 * 0.9; k.h1 = k.h0 * 0.86; k.kohde.y = 0;
    } else if (tyyli === 'romahdus' && e.istuu) {   // a tower sitting down: low and close, the whole height in frame
      const d = korkeus * 2.2 + 16;
      Object.assign(k, { d0: d, d1: d * 0.86, h0: Math.max(4, korkeus * 0.15), h1: korkeus * 0.2 + 2, da: suunta * 0.03, fov0: 40, fov1: 36, kesto: 8 });
      k.kohde.y = korkeus * 0.45;
    } else if (tyyli === 'romahdus') {
      const d = Math.max(62, korkeus * 3.2);
      Object.assign(k, { d0: d, d1: d * 0.8, h0: Math.max(18, korkeus * 0.6), h1: korkeus * 0.6 + 15, da: suunta * 0.05, fov0: 36, fov1: 33, kesto: 7.5 });
      k.kohde.y = korkeus * 0.35;
    } else if (tyyli === 'isku') {
      Object.assign(k, { d0: vali(80, 95), h0: vali(22, 30), da: suunta * 0.04, fov0: 36, fov1: 33, kesto: 6.5 });
      if (e.isku === 'isopommi') Object.assign(k, { d0: vali(190, 220), h0: vali(70, 90), kesto: 10 });   // far enough for the whole cloud
      else if (e.isku === 'a10') Object.assign(k, { h0: vali(14, 20) });   // low: the plane comes into the frame
      k.d1 = k.d0 * 0.82; k.h1 = k.h0 * 0.85; k.kohde.y = e.isku === 'isopommi' ? 18 : 4;
    }
    return k;
  }

  /** A tower going over, from the side: the lean, the hinge and the whole lane it lands on are in frame. */
  _rakennaKaato(e) {
    const t = e.talo, d = t?._kaatuu;
    if (!d) return null;
    const b = t.bbox, ulos = d.x ? (b.x1 - b.x0) / 2 : (b.z1 - b.z0) / 2, H = t.korkeus, K = this.kartta;
    const ex = t.x + d.x * (ulos + H) * 0.45, ez = t.z + d.z * (ulos + H) * 0.45, sx = d.z, sz = -d.x;
    const kohde = new THREE.Vector3(ex, H * 0.42, ez), lx = t.x + d.x * (ulos + H * 0.8), lz = t.z + d.z * (ulos + H * 0.8);
    const kuva = (p) => { const p1 = p.clone().lerp(kohde, 0.07); p1.y = p.y; return { tyyli: 'kaato', e, talo: t, kohde, t: 0, kesto: 14, tahti: 9, p0: p, p1, fov0: 45, fov1: 41 }; };   // runs until it has landed
    for (const [ker, hk] of [[2.1, 0.2], [2.6, 0.3], [1.7, 0.45], [3.0, 0.65]]) {
      for (const puoli of R() < 0.5 ? [1, -1] : [-1, 1]) {
        const D = H * ker + 18, h = Math.max(4, H * hk), p = new THREE.Vector3(ex + sx * puoli * D, h, ez + sz * puoli * D);
        if (K.korkeus(p.x, p.z) > h - 1.5) continue;
        if (K.osuma(p.x, p.y, p.z, t.x, H * 0.8, t.z, t, true) || K.osuma(p.x, p.y, p.z, lx, 2, lz, t, true)) continue;
        const k = kuva(p);
        if (this._puut(k) > 0.12) continue;   // a crown in front of the lens
        return k;
      }
    }
    return kuva(new THREE.Vector3(ex + sx * (H * 2.6 + 18), H * 0.9, ez + sz * (H * 2.6 + 18)));
  }

  /**
   * Something coming in (a strike plane with its bombs, a missile): the camera stands on the ground a little past the
   * target and off the line of attack, so the thing comes at the lens, passes, and the hit is right in front.
   */
  _rakennaTulo(e) {
    const K = this.kartta, iso = e.isku === 'isopommi', o = e.ohjus, kone = e.kone;
    let dx, dz, tulo, aika;
    if (o) {
      const v = o.rata.getTangent(0.97), l = Math.hypot(v.x, v.z) || 1;
      dx = v.x / l; dz = v.z / l; tulo = o.rata.getPoint(0.55); aika = OHJUS_KESTO - o.t;
    } else {
      dx = kone.dx; dz = kone.dz; tulo = new THREE.Vector3(e.x - dx * 220, kone.korkeus * 0.9, e.z - dz * 220); aika = -kone.s / kone.nopeus;
    }
    const sx = -dz, sz = dx, kohde = new THREE.Vector3(e.x, iso ? 16 : Math.max(2.5, o ? o.kohde.y : 3), e.z);
    const talo = o?.kohde.talo || K.taloKohdassa(e.x, e.z), b = talo?.bbox;
    const vara = talo ? Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 6 : 8;   // the target building may cover its own centre
    const ehdot = iso ? [[200, -40, 45], [240, -60, 70], [260, 0, 110]] : [[24, 34, 2.4], [30, 44, 4.5], [20, 22, 9], [36, 50, 16], [46, 60, 28]];
    for (const [sivu, taakse, h] of ehdot) {
      for (const puoli of R() < 0.5 ? [1, -1] : [-1, 1]) {
        const p = new THREE.Vector3(e.x + dx * taakse + sx * puoli * sivu, h, e.z + dz * taakse + sz * puoli * sivu);
        if (K.korkeus(p.x, p.z) > 0.3 || K.osuma(p.x, p.y, p.z, tulo.x, tulo.y, tulo.z, null, true)) continue;
        const pit = p.distanceTo(kohde), osuma = K.osuma(p.x, p.y, p.z, kohde.x, kohde.y + 2, kohde.z);
        if (osuma && osuma.etaisyys < pit - vara) continue;
        const p1 = p.clone(); p1.y += iso ? 6 : 0.5;
        const k = { tyyli: o ? 'ohjus' : 'ylilento', e, talo: null, kohde, t: 0, kesto: clamp(aika + (iso ? 9 : o?.kohde.viive ? 4.5 : 3.4), 4.5, 16),
          p0: p, p1, fov0: iso ? 46 : 44, fov1: iso ? 40 : 36, kone, ohjus: o, fokus: tulo.clone() };
        // no tree over the lens (it looks up at what is coming) or between it and the target
        let puu = false;
        this.tuho._esineetLahella(p.x, p.z, 9, (q) => { if (q.laji === 'puu' && !q.tila) puu = true; });
        if (puu || this._puut(k) > 0.12) continue;
        return k;
      }
    }
    return null;
  }
  /** Where a fly-in shot looks: at the bomb or missile while it falls, at the plane while it comes, then the target. */
  _fokus(k) {
    const iskut = this.peli.iskut, o = k.ohjus;
    if (o) return window.PELTOSAARI?.ilmatuki?.ohjus.lennot.includes(o) ? _f.lerpVectors(k.kohde, o.p, 0.75) : _f.copy(k.kohde);
    const pommi = iskut?.pommit.find((q) => Math.hypot(q.x - k.kohde.x, q.z - k.kohde.z) < 45);
    if (pommi) return _f.lerpVectors(k.kohde, pommi.mesh.position, 0.7);
    const kone = k.kone;
    if (kone && iskut?.koneet.includes(kone) && kone.s < 25) return _f.lerpVectors(k.kohde, kone.mesh.position, kone.s < -120 ? 0.8 : 0.5);
    return _f.copy(k.kohde);
  }

  /** Camera on a neighbouring roof edge (katto) or at a window of a facing wall (ikkuna), looking down at the subject. */
  _rakennaTalolta(e, tyyli) {
    const { kartta } = this;
    const talot = [];
    for (const t of kartta.taloLista) {
      if (t.romahtanut || t.palot?.length) continue;
      const b = t.bbox, px = clamp(e.x, b.x0, b.x1), pz = clamp(e.z, b.z0, b.z1), d = Math.hypot(e.x - px, e.z - pz);
      if (d > 12 && d < 70) talot.push({ px, pz, d, j: Math.abs(d - 30) + R() * 14 });
    }
    talot.sort((a, b) => a.j - b.j);
    for (const { px, pz, d } of talot.slice(0, 8)) {
      const sx = (e.x - px) / d, sz = (e.z - pz) / d;   // towards the subject
      const katto = kartta.korkeus(px - sx * 1.4, pz - sz * 1.4);
      if (katto < 4) continue;
      const ikkuna = tyyli === 'ikkuna';
      if (ikkuna && this.pamaukset.some((q) => this.peli.aika - q.aika < 7 && Math.hypot(q.x - px, q.z - pz) < 18)) continue;
      const p0 = new THREE.Vector3(px + sx * (ikkuna ? 0.9 : -1.2), ikkuna ? Math.min(katto - 1.5, vali(4.5, 8.5)) : katto + 2.6, pz + sz * (ikkuna ? 0.9 : -1.2));
      const kohde = new THREE.Vector3(e.x, 1.6, e.z);
      const osuma = kartta.osuma(p0.x, p0.y, p0.z, kohde.x, kohde.y, kohde.z);
      if (osuma && osuma.etaisyys < p0.distanceTo(kohde) * 0.93) continue;
      const sivu = (R() < 0.5 ? -1 : 1) * (ikkuna ? 0.9 : 3.5);
      const p1 = p0.clone().add(new THREE.Vector3(-sz * sivu + sx * (ikkuna ? 0.4 : 1.2), ikkuna ? 0 : -0.5, sx * sivu + sz * (ikkuna ? 0.4 : 1.2)));
      // long lens from far, wider from near: the subject keeps its size
      const fov = clamp(2 * Math.atan((ikkuna ? 11 : 13) / p0.distanceTo(kohde)) * 180 / Math.PI, 24, 46);
      const k = { tyyli, e, talo: null, kohde, p0, p1, t: 0, kesto: vali(4.5, 6), fov0: fov, fov1: fov * 0.9 };
      if (this._puut(k) < 0.2) return k;
    }
    return null;
  }

  /** Pick the camera direction with a clear view (and a real change from the previous shot); go higher if none. */
  _suuntaa(k) {
    const ed = this.kuva ? Math.atan2(this.pose.p.x - this.pose.t.x, this.pose.p.z - this.pose.t.z) : null;
    const alku = R() * Math.PI * 2;
    // near the edge of the map, look back towards the neighbourhood, not out into the empty ground
    const kx = KESKI.x - k.kohde.x, kz = KESKI.z - k.kohde.z, kl = Math.hypot(kx, kz) || 1;
    const reuna = clamp((kl - 120) / 250, 0, 1) * 0.3;
    let paras = null;
    for (const nosto of [1, 1.8, 3.2]) {
      for (let i = 0; i < 8; i++) {
        const koe = { ...k, a0: alku + i * Math.PI / 4, h0: Math.min(k.h0 * nosto, Math.max(k.h0, 200)), h1: Math.min(k.h1 * nosto, Math.max(k.h1, 200)) };
        let pisteet = this._nakyvyys(koe);
        pisteet -= reuna * (1 + (Math.sin(koe.a0) * kx + Math.cos(koe.a0) * kz) / kl);   // camera on the outer side
        if (ed !== null && Math.abs(Math.atan2(Math.sin(koe.a0 - ed), Math.cos(koe.a0 - ed))) < 0.55) pisteet -= 0.15;
        if (!paras || pisteet > paras.pisteet) paras = { koe, pisteet };
        if (pisteet >= 0.82) return koe;
      }
    }
    return paras.koe;
  }

  _tyyli(e) {
    const ed = this.kuva?.tyyli;
    const valikko = {
      taistelu: ['ikkuna', 'katto', 'maa', 'matala', 'kierto', 'tyonto', 'yla'], palo: ['kierto', 'tyonto', 'nousu', 'katto', 'maa'],
      vaunu: ['maa', 'ikkuna', 'matala', 'katto', 'kierto'], ryhma: ['maa', 'ikkuna', 'matala', 'kierto'], maisema: ['yla', 'nousu', 'katto'],
      juna: ['matala', 'kierto', 'katto'], maamerkki: ['maamerkki'],
    }[e.laji].filter((t) => (t !== ed || t === 'maamerkki') && !((t === 'matala' || t === 'maa') && this.peli.yo && e.laji !== 'palo'));   // eye level is dark at night
    return valikko[(R() * valikko.length) | 0];
  }

  _leikkaa(e, tyyli = null, { pyyhkaisy = true } = {}) {
    let k = this._rakenna(e, tyyli || this._tyyli(e));
    if (!k) k = this._rakenna(e, 'kierto');   // no suitable roof or window nearby
    if (!k.p0 && k.a0 === undefined) k = this._suuntaa(k);
    const vanha = this.kuva;
    // whip-pan between subjects that are near each other, otherwise a hard cut
    const matka = vanha ? Math.hypot(k.kohde.x - this.pose.t.x, k.kohde.z - this.pose.t.z) : Infinity;
    if (pyyhkaisy && matka > 45 && matka < 230 && R() < 0.4) {
      this.pyyhkaisy = { t: 0, kesto: 0.55, p: this.pose.p.clone(), k: this.pose.t.clone(), fov: this.pose.fov };
    } else this.pyyhkaisy = null;
    this.kuva = k;
    this.el.classList.toggle('ikkunasta', k.tyyli === 'ikkuna');
    this._viimeiset.unshift({ x: e.x, z: e.z }); this._viimeiset.length = Math.min(this._viimeiset.length, 4);
    const nimi = e.nimi && e.laji === 'maamerkki' ? e.nimi : this._nimi(e.x, e.z);
    const lisa = nimi ? ' · ' + nimi : '', isku = e.isku === 'ohjus' ? 'OHJUS' : (TUKI[e.isku]?.nimi || 'RAKETTI-ISKU').toUpperCase();
    this._teksti(k.tyyli === 'kaato' ? `TORNI KAATUU${lisa}` : k.tyyli === 'romahdus' ? `${e.istuu ? 'TORNI ROMAHTAA' : 'SORTUMA'}${lisa}`
      : k.tyyli === 'isku' || k.tyyli === 'ylilento' || k.tyyli === 'ohjus' ? isku + lisa : nimi);
  }

  /** Shots that run to their end: the fly-over, something on its way in, a tower going over (another tower may cut in). */
  _pito() {
    const k = this.kuva;
    if (!k || k.t >= k.kesto) return false;
    if (k.tyyli === 'lento') return true;
    if (k.tyyli === 'ylilento' || k.tyyli === 'ohjus' || k.tyyli === 'kaato') return !(this._torni || this._kaato) || (this._torni || this._kaato).t === k.talo;
    return false;
  }

  /** Cut logic: towers, strikes and collapses interrupt, otherwise a new shot when this one has run out. */
  _leikkaus() {
    const k = this.kuva;
    const iso = k && (k.tyyli === 'romahdus' || k.tyyli === 'isku' || k.tyyli === 'kaato');
    // a tower giving way: there a second before it goes, side-on if it will topple
    const torni = this._torni || this._kaato;
    if (torni) {
      this._torni = this._kaato = null;
      if (!(k?.talo === torni.t && (k.tyyli === 'kaato' || k.e.istuu))) {
        if (this._romahdus?.t === torni.t) this._romahdus = null;
        const tapa = torni.tapa ?? 'kaatuu', e = { laji: 'palo', x: torni.t.x, z: torni.t.z, talo: torni.t, istuu: tapa === 'istuu' };
        this._leikkaa(e, tapa === 'kaatuu' ? 'kaato' : 'romahdus', { pyyhkaisy: false });
        return;
      }
    }
    // a strike plane on its run in, a missile in the air: be under it
    const koneet = this.peli.iskut?.koneet || [];
    const kone = koneet.find((q) => !q._elo && q.s < -60);
    if (kone && (!k || k.t > (iso ? 2 : 0.8) || kone.korkeus > 90)) {
      kone._elo = true;
      const v = this.peli.varoitukset.find((w) => ILMAISKUT.includes(w.laji) && Math.hypot(w.x - kone.x, w.z - kone.z) < 60);
      if (v) v._kuvattu = true;
      this._romahdus = null;
      this._leikkaa({ laji: 'maisema', x: kone.x, z: kone.z, isku: v?.laji || (kone.korkeus > 90 ? 'isopommi' : 'pommi'), kone }, 'ylilento', { pyyhkaisy: false });
      return;
    }
    const ohjus = window.PELTOSAARI?.ilmatuki?.ohjus, o = ohjus?.lennot.find((q) => !q._elo && q.t < 2.5);
    if (o && (!k || k.t > (iso ? 2 : 0.8))) {
      o._elo = true;
      this._leikkaa({ laji: 'maisema', x: o.kohde.x, z: o.kohde.z, isku: 'ohjus', ohjus: o }, 'ohjus', { pyyhkaisy: false });
      return;
    }
    if (k?.e.isku === 'isopommi' && k.t < k.kesto) { this._romahdus = null; return; }   // hold the wide shot on the big one
    if (this._romahdus) {
      const { t, aika } = this._romahdus;
      if (this.aika - aika > 1.2) this._romahdus = null;
      else if (!k || k.t > (iso ? 3.5 : 0.8)) {
        this._romahdus = null;
        this._leikkaa({ laji: 'palo', x: t.x, z: t.z, talo: t }, 'romahdus', { pyyhkaisy: false });
        return;
      }
    }
    if (!k || k.t > (iso ? 3.5 : 1.8)) {
      // an incoming rocket: be at the target before it lands
      const r = this.peli.ammukset.find((a) => a.laji === 'raketti' && !a._kuvattu && a.T - a.t < 1.9 && a.T - a.t > 0.5);
      if (r) {
        r._kuvattu = true;
        for (const a of this.peli.ammukset) if (a.laji === 'raketti' && Math.hypot(a.ex - r.ex, a.ez - r.ez) < 45) a._kuvattu = true;
        this._leikkaa({ laji: 'maisema', x: r.ex, z: r.ez }, 'isku', { pyyhkaisy: false });
        return;
      }
    }
    if (k && k.t < k.kesto) {
      // nothing left to watch here: move on early
      if (k.e.laji === 'taistelu' && k.t > 3.5 && !this.peli.yksikot().some((s) => s.elossa && this.peli.aika - (s._ampui ?? -99) < 2.5 && Math.hypot(s.x - k.kohde.x, s.z - k.kohde.z) < 60)) k.kesto = k.t;
      else return;
    }
    const e = this._valitse();
    if (e) this._leikkaa(e);
  }

  // ------------------------------------------------------------------------------------------ opening fly-over
  _alkulento() {
    const { peli } = this;
    const a = peli.puolet[0].paamaja, b = peli.puolet[1].paamaja;
    const kohteet = this._ehdokkaat().sort((x, y) => y.paino - x.paino);
    const paras = kohteet.find((e) => e.laji === 'palo') || kohteet.find((e) => e.laji === 'taistelu');
    const loppu = paras || { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const ux = (b.x - a.x), uz = (b.z - a.z), l = Math.hypot(ux, uz) || 1;
    const fx = ux / l, fz = uz / l, sx = -fz, sz = fx;   // towards the station, and sideways
    const paikat = new THREE.CatmullRomCurve3([
      V(a.x - fx * 260 + sx * 90, 250, a.z - fz * 260 + sz * 90),
      V(a.x - fx * 100 + sx * 55, 90, a.z - fz * 100 + sz * 55),
      V(a.x + fx * 30 + sx * 50, 52, a.z + fz * 30 + sz * 50),
      V(loppu.x - fx * 85 + sx * 35, 46, loppu.z - fz * 85 + sz * 35),
      V(loppu.x - fx * 55 + sx * 20, 34, loppu.z - fz * 55 + sz * 20),
    ], false, 'catmullrom', 0.35);
    const katseet = new THREE.CatmullRomCurve3([
      V(a.x + fx * 90, 0, a.z + fz * 90), V(a.x, 8, a.z), V(a.x + fx * 130, 6, a.z + fz * 130),
      V(loppu.x, 4, loppu.z), V(loppu.x, 2, loppu.z),
    ], false, 'catmullrom', 0.35);
    this.kuva = { tyyli: 'lento', t: 0, kesto: 12, paikat, katseet, kohde: V(loppu.x, 2, loppu.z), e: { laji: 'maisema' } };
    this.pose.p.copy(paikat.getPoint(0)); this.pose.t.copy(katseet.getPoint(0));
    this.aika = 0;
    this._naytaKortti('Jupiterinkatu 6 pitää. Asema on heidän.', 5.5);
    this._teksti('');
  }

  _loppukuva() {
    const { peli } = this;
    this._loppuNaytetty = true;
    this._normaali();
    const t = peli.puolet[peli.loppu.voitto ? 1 : 0].paamaja;
    this._leikkaa({ laji: 'maisema', x: t.x, z: t.z, talo: t }, 'kierto', { pyyhkaisy: false });
    Object.assign(this.kuva, { kesto: 1e9, da: 0.12, d1: this.kuva.d0, h1: this.kuva.h0 });
    this._teksti('');
    this._naytaKortti(peli.loppu.voitto ? 'Asema on vallattu.' : 'Beissi kaatui.', 3.6);
  }

  // ------------------------------------------------------------------------------------------ per frame
  paivita(dt) {
    if (!this.paalla) return;
    if (this.kuvaus.paalla) { this.taytto.intensity = this.peli.yo ? 1.3 : 0; this.kuvaus.paivita(dt); return; }
    const { kamera, rtsk, ef, jalki, peli } = this;
    this.taytto.intensity = peli.yo ? 1.3 : 0;   // the night needs a fill light on film
    this.aika += dt;
    for (let i = this.pamaukset.length - 1; i >= 0; i--) if (peli.aika - this.pamaukset[i].aika > 8) this.pamaukset.splice(i, 1);
    let vx = 0;
    if (!this.lammitys) {
      if (peli.loppu) { if (!this._loppuNaytetty) this._loppukuva(); }
      else if (!this._pito()) this._leikkaus();
      this._tilaaIsku();
    }
    const k = this.kuva;
    if (k) {
      // slow motion stretches the shot, so the camera glides instead of stopping
      k.t += dt;
      const u = clamp(k.t / (k.tahti || k.kesto), 0, 1);
      if (k.tyyli === 'lento') {
        const e = lerp(u, pehmea(u), 0.75);
        k.paikat.getPoint(e, this.pose.p); k.katseet.getPoint(e, this.pose.t);
        this.pose.fov = lerp(38, 32, e);
      } else {
        // follow a moving subject softly
        const y = k.e.yksikko || null, r = k.e.ryhma?.keski;
        const j = k.e.juna?.paikka;
        const kx = j ? j.x : y && y.tila !== 'kuollut' ? y.x : r ? r.x : null;
        if (kx !== null) {
          const kz = j ? j.z : y && y.tila !== 'kuollut' ? y.z : r.z, s = 1 - Math.exp(-dt * 1.6);
          k.kohde.x += (kx - k.kohde.x) * s; k.kohde.z += (kz - k.kohde.z) * s;
        }
        this._paikka(k, clamp(k.t / (k.tahti || k.kesto), 0, 1.15), k.kohde, _a);
        let fov = lerp(k.fov0, k.fov1, u);
        _b.copy(k.kohde);
        if (k.fokus) { k.fokus.lerp(this._fokus(k), 1 - Math.exp(-dt * 4)); _b.copy(k.fokus); }
        const w = this.pyyhkaisy;
        if (w) {
          w.t += dt;
          const v = clamp(w.t / w.kesto, 0, 1), e = v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
          _a.lerpVectors(w.p, _a, e); _a.y += Math.sin(Math.PI * e) * 28;
          _b.lerpVectors(w.k, _b, e);
          fov = lerp(w.fov, fov, e);
          // smear along the direction the view travels
          const oikea = Math.sign((k.kohde.x - w.k.x) * kamera.matrixWorld.elements[0] + (k.kohde.z - w.k.z) * kamera.matrixWorld.elements[2]) || 1;
          vx = oikea * Math.sin(Math.PI * v) * 0.09;
          if (v >= 1) this.pyyhkaisy = null;
        }
        this.pose.p.copy(_a); this.pose.t.copy(_b); this.pose.fov = fov;
        // never dip into a roof while moving
        const katto = this.kartta.korkeus(this.pose.p.x, this.pose.p.z);
        this._katto = lerp(this._katto ?? katto, katto, 1 - Math.exp(-dt * 6));
        if (!k.p0 && katto > 0 && this.pose.p.y < this._katto + 3) this.pose.p.y = this._katto + 3;
      }
    }
    jalki.pyyhkaisy?.set(vx, 0);
    // handheld drift + explosion shake
    const p = this.pose.p, t = this.pose.t, a = this.aika;
    const et = p.distanceTo(t);
    const tar = Math.min(ef.tarisee, 2) * Math.min(0.5, 14 / Math.max(20, et));
    const jx = Math.sin(a * 0.9) * 0.12 + Math.sin(a * 2.3) * 0.05 + tar * (Math.sin(a * 31) * 0.6 + Math.sin(a * 17.3) * 0.4);
    const jy = Math.sin(a * 1.3) * 0.08 + tar * (Math.sin(a * 27.1) * 0.6 + Math.sin(a * 13.7) * 0.4);
    kamera.position.set(p.x + jx, Math.max(1.2, p.y + jy), p.z);
    kamera.lookAt(t.x, t.y, t.z);
    const near = k?.tyyli === 'lento' || et > 120 ? 3 : 0.6;
    if (Math.abs(kamera.fov - this.pose.fov) > 0.01 || kamera.near !== near || kamera.far !== 2600) {
      kamera.fov = this.pose.fov; kamera.near = near; kamera.far = 2600; kamera.updateProjectionMatrix();
    }
    kamera.updateMatrixWorld();
    // the rest of the game (sound listener, haze, rain, sun shadow) follows the look point
    rtsk.kohde.set(t.x, 0, t.z);
    rtsk.etaisyys = rtsk.etTavoite = clamp(et, 70, 420);
    rtsk.kierto = rtsk.kiTavoite = Math.atan2(p.x - t.x, p.z - t.z);
  }
}
