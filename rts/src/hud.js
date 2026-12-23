// HUD and input: top bar (time, supplies, men), minimap, production and support cards, selection panel,
// squad tags and building tags over the 3D view, event feed, targeting modes, frontline overlay.
import { ARVOT } from './yksikot.js';
import * as THREE from 'three';
import { RYHMAT, TUKI, KYVYT, PUOLEN_VARI, TALOUS, KRANAATTI, SAVU, VALOAMMUS } from './saannot.js';
import { clamp } from './apu.js';

const svg = (p, vb = '0 0 24 24') => `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
export const IKONIT = {
  kivaari: svg('<path d="M3 15l13-6 2 1 3-1"/><path d="M8 13l1 4"/><path d="M13 11l1 3"/>'),
  kk: svg('<path d="M2 12h15l3-1h2"/><path d="M8 12l-3 7M8 12l3 7"/><rect x="5" y="9" width="5" height="3"/>'),
  sinko: svg('<path d="M3 14l15-6"/><path d="M17 6l4 1-2 4z"/><path d="M8 12l1 5"/>'),
  tark: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1"/>'),
  laakari: svg('<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>'),
  heitin: svg('<path d="M6 20l9-15"/><path d="M4 20h10"/><path d="M11 13l4 7"/>'),
  vaunu: svg('<rect x="3" y="12" width="18" height="6" rx="3"/><path d="M8 12V9h7v3"/><path d="M15 10h7"/>'),
  a10: svg('<path d="M12 3v18M4 12h16M8 19h8M9 9l-2 1M15 9l2 1"/>'),
  pommi: svg('<path d="M12 3c3 3 4 6 4 9s-2 6-4 6-4-3-4-6 1-6 4-9z"/><path d="M9 21l3-3 3 3"/>'),
  palopommi: svg('<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 0 2 1 3 2 3 1-2 0-5 1-8z"/>'),
  isopommi: svg('<path d="M5 9a4 4 0 0 1 4-4 4 4 0 0 1 6 0 4 4 0 0 1 4 4c0 2-2 3-4 3H9c-2 0-4-1-4-3z"/><path d="M10 12v5M14 12v5M5 20c4-2 10-2 14 0"/>'),
  raketit: svg('<path d="M5 19l6-14 6 14"/><path d="M8 13h6"/><path d="M3 21l3-2M21 21l-3-2"/>'),
  savuverho: svg('<path d="M4 16a4 4 0 0 1 4-4 5 5 0 0 1 9 1 3 3 0 0 1 3 3v1H4z"/><path d="M8 8a3 3 0 0 1 5-2"/>'),
};

// the squad chip's "in a building" mark (was the ▣ glyph; ultra 23.12.: line icons like the cards)
const TALO_IKONI = '<svg class="ik-s" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12.5 12 4.5l9 8"/><path d="M6 10.5V20h12v-9.5"/></svg>';

const MX0 = -348, MZ0 = -372, MW = 1140, MH = 748;
// the ground masks' region (kartta.js MASKI): the minimap base samples the same GPU masks the ground shader uses
const MASKI = { x0: -352, z0: -376, w: 1150, h: 760 };
const MK_FONTTI = '"Barlow Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
const MK_YKSIKKO = ['#a6d4f5', '#ff6a50', '#ffffff', '#ffa040'];   // minimap dots: own, enemy, selected, own under fire (drawn in this order)

class Rintama {
  constructor(scene, peli, navi) {
    this.peli = peli; this.navi = navi;
    this.gw = 285; this.gh = 187;
    this.c = document.createElement('canvas'); this.c.width = this.gw; this.c.height = this.gh;
    this.g = this.c.getContext('2d');
    this.data = this.g.createImageData(this.gw, this.gh);
    this.v = new Float32Array(this.gw * this.gh);
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.LinearFilter;
    const geo = new THREE.PlaneGeometry(MW, MH); geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    this.mesh.position.set(MX0 + MW / 2, 0.14, MZ0 + MH / 2);
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }
  _leima(x, z, r, s) {
    const { gw, gh, v } = this;
    const cx = (x - MX0) / 4, cz = (z - MZ0) / 4, rr = r / 4;
    for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(gh - 1, Math.ceil(cz + rr)); j++)
      for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(gw - 1, Math.ceil(cx + rr)); i++) {
        const d = Math.hypot(i - cx, j - cz) / rr;
        if (d < 1) v[j * gw + i] += s * (1 - d) * (1 - d);
      }
  }
  paivita() {
    const p = this.peli, v = this.v;
    v.fill(0);
    for (const q of p.pisteet) if (q.omistaja !== null) this._leima(q.talo.x, q.talo.z, q.paamaja >= 0 ? 110 : 75, q.omistaja === 0 ? 1 : -1);
    for (const s of p.sotilaat) if (s.tila === 'ok' && p.nakyvissa(s)) this._leima(s.x, s.z, 28, s.puoli === 0 ? 0.35 : -0.35);
    const d = this.data.data, { gw, gh } = this;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i, a = v[k], o = k * 4;
      const oik = i < gw - 1 ? v[k + 1] : a, ala = j < gh - 1 ? v[k + gw] : a;
      const raja = (Math.abs(a) > 0.03 && ((Math.abs(oik) > 0.03 && Math.sign(oik) !== Math.sign(a)) || (Math.abs(ala) > 0.03 && Math.sign(ala) !== Math.sign(a))));
      if (raja) { d[o] = 255; d[o + 1] = 236; d[o + 2] = 205; d[o + 3] = 190; continue; }
      if (Math.abs(a) < 0.04) { d[o + 3] = 0; continue; }
      if (a > 0) { d[o] = 110; d[o + 1] = 150; d[o + 2] = 190; } else { d[o] = 200; d[o + 1] = 110; d[o + 2] = 90; }
      d[o + 3] = Math.min(20, Math.abs(a) * 30);
    }
    this.g.putImageData(this.data, 0, 0);
    this.tex.needsUpdate = true;
  }
}

// "play again": remember what was picked on the start screen and click it again after the reload
const UUSINTA = 'peltosaari-rts-uusinta';
const uusinta = () => { try { return { vaikeus: '1', aika: 'paiva', saa: 'pouta', nimi: 'NORMAALI', ...JSON.parse(sessionStorage.getItem(UUSINTA)) }; } catch { return { vaikeus: '1', aika: 'paiva', saa: 'pouta', nimi: 'NORMAALI' }; } };
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('#aloitus [data-vaikeus], #aloitus [data-aika], #aloitus [data-saa]'); if (!b) return;
  const u = uusinta(), d = b.dataset;
  if (d.vaikeus) { u.vaikeus = d.vaikeus; u.nimi = { '0.8': 'HELPPO', '1': 'NORMAALI', '1.25': 'VAIKEA' }[d.vaikeus] || u.nimi; }
  if (d.aika) u.aika = d.aika;
  if (d.saa) u.saa = d.saa;
  u.heti = false;
  try { sessionStorage.setItem(UUSINTA, JSON.stringify(u)); } catch {}
}, true);
if (uusinta().heti) {
  const u = uusinta();
  const odota = setInterval(() => {
    if (!window.PELTOSAARI) return;   // set once the start screen is wired up
    clearInterval(odota);
    for (const s of [`[data-aika="${u.aika}"]`, `[data-saa="${u.saa}"]`, u.puolustus ? '#b-puolustus' : `[data-vaikeus="${u.vaikeus}"]`]) document.querySelector('#aloitus ' + s)?.click();
  }, 200);
}

export class Hud {
  constructor(o) {
    Object.assign(this, o);   // peli, kartta, navi, kamera, rtsk, scene, renderer, jalki, aani
    // UI scale: panels and text grow with the window height (a 1440p screen at 100 % got the 1080p sizes, too small to
    // read); tags and the selection box stay in screen pixels. style.css applies it as zoom: var(--uiz).
    const uiz = () => document.documentElement.style.setProperty('--uiz', String(Math.round(Math.min(1.45, Math.max(1, innerHeight / 960)) * 20) / 20));
    uiz(); addEventListener('resize', () => { uiz(); if (this.mk) this._mkS0 = -1; });
    this.valitut = new Set();
    this.tila = null;          // targeting mode
    this.nopeus = 1;
    this.rintama = new Rintama(this.scene, this.peli, this.navi);
    this.ray = new THREE.Raycaster();
    this.$ = (id) => document.getElementById(id);
    this.tagit = new Map(); this.talotagit = new Map();
    this._rakennaKortit();
    this._vinkkiAlusta();
    // camera strip under the minimap: hold the arrows to turn or tilt, drag the compass to turn, click it for north up
    for (const b of document.querySelectorAll('#kamerat [data-kam]')) {
      const k = b.dataset.kam;
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        if (k === 'pohjoinen') { this.rtsk.pohjoinen(); return; }
        if (k === 'katu') { this.rtsk.katutaso(); return; }
        if (k === 'vasen') this.rtsk.ohjaus.kierto = 1; else if (k === 'oikea') this.rtsk.ohjaus.kierto = -1;
        else if (k === 'ylos') this.rtsk.ohjaus.kallistus = 1; else if (k === 'alas') this.rtsk.ohjaus.kallistus = -1;
        try { b.setPointerCapture(e.pointerId); } catch {}   // keeps the release even if the pointer slides off
      });
      const irti = () => { if (k === 'vasen' || k === 'oikea') this.rtsk.ohjaus.kierto = 0; else this.rtsk.ohjaus.kallistus = 0; };
      b.addEventListener('pointerup', irti); b.addEventListener('pointercancel', irti); b.addEventListener('lostpointercapture', irti); b.addEventListener('pointerleave', irti);
    }
    addEventListener('blur', () => { this.rtsk.ohjaus.kierto = 0; this.rtsk.ohjaus.kallistus = 0; });
    this.$('kamerat').addEventListener('pointerdown', (e) => e.stopPropagation());   // not a minimap click
    {
      const komp = this.$('kompassi'); let raahaus = null;
      komp.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); raahaus = { x: e.clientX, matka: 0 }; try { komp.setPointerCapture(e.pointerId); } catch {} });
      komp.addEventListener('pointermove', (e) => {
        if (!raahaus) return;
        const dx = e.clientX - raahaus.x; raahaus.x = e.clientX; raahaus.matka += Math.abs(dx);
        this.rtsk.kiTavoite -= dx * 0.02; this.rtsk.vapaa = 0;
      });
      const loppu = () => { if (raahaus && raahaus.matka < 4) this.rtsk.pohjoinen(); raahaus = null; };
      komp.addEventListener('pointerup', loppu); komp.addEventListener('pointercancel', () => { raahaus = null; });
    }
    // squad bar
    this.jchipit = new Map();
    this.kontrolli = {};   // control groups: '1'..'9' -> squads
    this.$('joukot').addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.jchip'); if (!el || e.button !== 0) return;
      e.stopPropagation();
      const r = el._r; if (!r || !r.elossa.length) return;
      const nyt = performance.now();
      if (this._jTupla && this._jTupla.r === r && nyt - this._jTupla.t < 380) { const k = r.keski; if (k) this.rtsk.katso(k.x, k.z); this._jTupla = null; }
      else this._jTupla = { r, t: nyt };
      this.valitse(r.elossa, e.shiftKey);
    });
    // first-game walkthrough
    this.$('opastus-ohita').addEventListener('click', (e) => { e.stopPropagation(); this._opastusLoppu(); });
    this.$('opastus-uudelleen').addEventListener('click', () => { try { localStorage.removeItem('peltosaari-rts-opastus'); } catch {} this.aloitaOpastus(); });
    // clicking a message that has a place moves the camera there
    this.$('viestit').addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.v.paikka'); if (!el) return;
      const m = this.peli.viestit.find((q) => q.id === +el.dataset.i); if (!m || m.x === undefined) return;
      e.stopPropagation(); this.rtsk.katso(m.x, m.z);
    });
    this._minikarttaPohja();
    this._kursori();
    this._merkit = [];
    this._ajastin = 0; this._rintAj = 0;
    this._syote();
    this.$('hud').hidden = false;
  }

  // ------------------------------------------------------------------------------------------- cards
  _rakennaKortit() {
    // no title: the card's own tooltip (#vinkki) says what it costs, what it does and why it cannot be used right now
    const t = this.$('tuotanto');
    t.innerHTML = RYHMAT.map((r) => `<button class="kortti" data-osta="${r.id}">
      <span class="ik">${IKONIT[r.kuvake]}</span><span class="ni">${r.nimi}</span><span class="hi">${r.hinta}</span><span class="na">${r.nappi}</span><span class="jo"></span></button>`).join('');
    // blur: a clicked card keeps no focus ring (a later key press showed one) and Space never buys again
    t.querySelectorAll('[data-osta]').forEach((b) => b.addEventListener('click', () => { b.blur(); this._osta(b.dataset.osta); }));
    const s = this.$('tuki');
    s.innerHTML = Object.entries(TUKI).map(([k, v]) => `<button class="kortti" data-tuki="${k}">
      <span class="ik">${IKONIT[k]}</span><span class="ni">${v.nimi}</span><span class="hi">${v.hinta}</span><span class="na">${v.nappi}</span><span class="aj"></span><span class="sek"></span></button>`).join('');
    s.querySelectorAll('[data-tuki]').forEach((b) => b.addEventListener('click', () => { b.blur(); this.asetaTila(b.dataset.tuki); }));
    // sandbox: a normal start with the enemy commander switched off and strikes free of cost and cooldown
    document.getElementById('b-hiekka')?.addEventListener('click', () => {
      this.peli.hiekka = true;
      const komentaja = window.PELTOSAARI?.komentaja;
      if (komentaja) komentaja.paivita = () => {};
      document.querySelector('#aloitus [data-vaikeus="1"]')?.click();
      this.peli.viesti('HIEKKALAATIKKO: iskut vapaasti TUKI-paneelista, vihollinen ei hyökkää', null);
    });
    this.$('valinta').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const y = this._omatValitut();
      const a = b.dataset;
      if (a.asento) this.peli.asetaAsento(y, a.asento);
      if (a.tulitus) this.peli.asetaTulitus(y, a.tulitus);
      if (a.toiminto) this._toiminto(a.toiminto);
      this._paivitaValinta(true);
    });
    for (const b of document.querySelectorAll('[data-nopeus]')) b.addEventListener('click', () => { this.nopeus = +b.dataset.nopeus; this._nopeusNapit(); });
    this.$('b-ohje').addEventListener('click', () => { this.$('ohje').hidden = !this.$('ohje').hidden; });
    this.$('b-joutilaat').addEventListener('click', () => this._seuraavaJoutilas());
    this.$('ohje').addEventListener('click', () => { this.$('ohje').hidden = true; });
    this._nopeusNapit();
  }
  _nopeusNapit() { for (const b of document.querySelectorAll('[data-nopeus]')) b.classList.toggle('on', +b.dataset.nopeus === this.nopeus); }
  _osta(id) {
    const b = document.querySelector(`#tuotanto [data-osta="${id}"]`);
    if (this.peli.osta(0, id)) { this.aani?.kuittaus?.('osto'); this._okVilaus(b); }
    else { this._kielto(b); this.peli.viesti(this.peli.puolet[0].jono.length >= 6 ? 'Tuotantojono täynnä' : 'Ei tarpeeksi tarvikkeita', 0); }
  }

  // ------------------------------------------------------------------------------------------- tooltips and click feedback
  // Ultra 23.12.: the browser's own title box came late and only repeated the name on the card; a card that could not be
  // used did nothing on a click. Now one tooltip of our own (#vinkki, made here so rts-lite has it too) shows 200 ms after
  // the pointer stops on anything in the HUD with a title, a card or a squad chip, next to it; a refused click shakes the
  // card red and the tooltip tells why.
  _vinkkiAlusta() {
    const v = this._vinkki = document.createElement('div');
    v.id = 'vinkki'; v.hidden = true; v.setAttribute('role', 'tooltip');
    document.body.appendChild(v);
    const KOHDE = '#hud [title], #hud [data-vinkki], #hud .kortti, #hud .jchip';
    addEventListener('pointerover', (e) => {
      const el = e.target.closest?.(KOHDE);
      if (el === this._vKohde) return;
      this._vinkkiPiilota();
      if (!el || e.pointerType === 'touch' || e.buttons) return;
      if (el.hasAttribute('title')) this._titleVinkiksi(el);   // no native box on top of ours
      this._vKohde = el;
      this._vAj = setTimeout(() => this._vinkkiNayta(), 200);
    }, true);
    addEventListener('pointerout', (e) => { if (this._vKohde && !this._vKohde.contains(e.relatedTarget)) { this._vinkkiPiilota(); this._vKohde = null; } }, true);
    addEventListener('pointerdown', () => this._vinkkiPiilota(), true);
    addEventListener('wheel', () => this._vinkkiPiilota(), { capture: true, passive: true });
    addEventListener('blur', () => { this._vinkkiPiilota(); this._vKohde = null; });
  }
  _vinkkiPiilota() { clearTimeout(this._vAj); this._vAj = 0; if (this._vinkki && !this._vinkki.hidden) this._vinkki.hidden = true; }
  /** Move a title into data-vinkki. An icon-only button (the camera strip) keeps it as its aria-label: the title was its only name. */
  _titleVinkiksi(el) {
    const t = el.getAttribute('title');
    el.dataset.vinkki = t; el.removeAttribute('title');
    if (el.localName === 'button' && !el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', t);
  }
  /** Show (or refresh) the tooltip of the element under the pointer: beside a card in the right column, under the top
   *  bar's buttons, over the selection panel's; always inside the window. */
  _vinkkiNayta() {
    const el = this._vKohde, v = this._vinkki;
    this._vAj = 0;
    if (!el?.isConnected || !el.getClientRects().length) { this._vinkkiPiilota(); return; }
    const html = this._vinkkiTeksti(el);
    if (!html) { this._vinkkiPiilota(); return; }
    if (html !== this._vHtml || v.hidden) { v.innerHTML = this._vHtml = html; }
    v.hidden = false;
    const r = el.getBoundingClientRect(), w = v.offsetWidth, h = v.offsetHeight, M = 6;
    let x, y;
    if (r.left > innerWidth * 0.6) { x = r.left - w - 8; y = r.top + r.height / 2 - h / 2; }
    else if (r.top < innerHeight / 2) { x = r.left; y = r.bottom + 6; }
    else { x = r.left; y = r.top - h - 6; }
    x = clamp(x, M, innerWidth - w - M); y = clamp(y, M, innerHeight - h - M);
    v.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  _vinkkiTeksti(el) {
    const peli = this.peli, P = peli.puolet[0], esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const nappi = (n) => (n ? ` <kbd>${esc(n)}</kbd>` : '');
    if (el.dataset.osta) {
      const r = RYHMAT.find((q) => q.id === el.dataset.osta); if (!r) return '';
      const jonossa = P.jono.filter((j) => j.tyyppi === r).length, puuttuu = Math.ceil(r.hinta - P.tarvikkeet);
      return `<b>${r.nimi}</b>${nappi(r.nappi)}<br>${r.vaunu ? 'Panssarivaunu' : `${r.miehet.length} ${r.miehet.length === 1 ? 'mies' : 'miestä'}`} · valmis ${r.aika} s`
        + `<br>Hinta ${r.hinta}${jonossa ? ` · jonossa ${jonossa}` : ''}`
        + (P.jono.length >= 6 ? '<br><span class="ei">Tuotantojono täynnä</span>' : puuttuu > 0 ? `<br><span class="ei">Puuttuu ${puuttuu} tarviketta</span>` : '');
    }
    if (el.dataset.tuki) {
      const k = el.dataset.tuki, T = TUKI[k]; if (!T) return '';
      const aj = P.tukiAj[k] || 0, puuttuu = Math.ceil(T.hinta - P.tarvikkeet), vapaa = peli.hiekka;
      const iskuun = ['a10', 'pommi', 'palopommi'].includes(k) ? 'n. 10 s (kone merkitsee kohteen savulla)' : `${String(T.viive).replace('.', ',')} s`;
      const tila = this.tila === k ? '<span class="ok">Valittu: klikkaa kohde · Esc peruu</span>'
        : vapaa ? '<span class="ok">Valmis: klikkaa kohde</span>'
        : aj > 0 ? `<span class="ei">Latautuu ${Math.ceil(aj)} s</span>` : puuttuu > 0 ? `<span class="ei">Puuttuu ${puuttuu} tarviketta</span>` : '<span class="ok">Valmis: klikkaa kohde</span>';
      return `<b>${T.nimi}</b>${nappi(T.nappi)}<br>${vapaa ? 'VAPAA' : T.hinta} · lataus ${T.latautuminen} s · iskuun ${iskuun}<br>${tila}`;
    }
    if (el.classList.contains('jchip') && el._r) {
      const r = el._r, e = r.elossa;
      if (!e.length) return '';
      let hp = 0, max = 0; for (const u of e) { hp += Math.max(0, u.hp); max += u.hpMax; }
      return `<b>${esc(r.kutsu)}</b> · ${r.tyyppi.nimi}${r.taso ? ` · ${ARVOT[r.taso]} <span class="tahti">${'★'.repeat(r.taso)}</span>` : ''}`
        + `<br>${r.vaunu ? `kunto ${Math.round(hp / max * 100)} %` : e.length === 1 ? '1 mies' : `${e.length} miestä`} · ${el._vTila || ''}${r.tapot ? ` · ${r.tapot} tappoa` : ''}`
        + '<br><span class="him">klikkaus valitsee · tuplaklikkaus vie kameran · Shift lisää</span>';
    }
    if (el.dataset.vinkki) return esc(el.dataset.vinkki);
    const n = el.querySelector?.('.ni');   // a card from another module without a title (ILMA-ASEET has one)
    return n ? esc(n.textContent) : '';
  }
  /** Refused: the card shakes red for a moment; if the pointer is on it, its tooltip says why at once. */
  _kielto(b) {
    if (!b) return;
    b.classList.remove('kielto', 'ok'); void b.offsetWidth; b.classList.add('kielto');
    clearTimeout(b._kAj); b._kAj = setTimeout(() => b.classList.remove('kielto'), 320);
    if (this._vKohde === b) { clearTimeout(this._vAj); this._vinkkiNayta(); }
  }
  _okVilaus(b) {
    if (!b) return;
    b.classList.remove('kielto', 'ok'); void b.offsetWidth; b.classList.add('ok');
    clearTimeout(b._kAj); b._kAj = setTimeout(() => b.classList.remove('ok'), 300);
  }

  // ------------------------------------------------------------------------------------------- input
  _maapiste(cx, cy) { return this.rtsk.osoita(cx, cy); }   // kamera.js: also right when the view is almost level
  _ruutu(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.kamera);
    if (v.z > 1) return null;
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }
  _yksikkoRuudulla(cx, cy, ehto, r = 16) {
    let paras = null, pd = r;
    for (const u of this.peli.yksikot()) {
      if (!ehto(u) || u.talo) continue;
      const s = this._ruutu(u.x, u.vaunu ? 1.5 : u.y + 0.9, u.z); if (!s) continue;
      const d = Math.hypot(s.x - cx, s.y - cy) - (u.vaunu ? 18 : 0);
      if (d < pd) { pd = d; paras = u; }
    }
    return paras;
  }
  /** Own squads standing around with no orders (not garrisoned, not wounded). */
  _joutilaat() {
    return this.peli.ryhmat.filter((r) => r.puoli === 0 && r.elossa.length && r.elossa.every((u) => u.toimii && !u.talo && !u.polku && !u.odottaa && !u.kasky));
  }
  _seuraavaJoutilas() {
    const j = this._joutilaat();
    if (!j.length) return;
    this._joutilasI = ((this._joutilasI ?? -1) + 1) % j.length;
    const r = j[this._joutilasI];
    this.valitse(r.elossa);
    const k = r.keski; this.rtsk.katso(k.x, k.z);
  }
  _omatValitut() { return [...this.valitut].filter((u) => u.elossa && u.puoli === 0); }
  valitse(lista, lisaa = false) {
    if (!lisaa) { for (const u of this.valitut) u.valittu = false; this.valitut.clear(); }
    const nyt = performance.now();
    for (const u of lista) if (u.puoli === 0 && u.elossa) { if (!u.valittu) u._valAika = nyt; this.valitut.add(u); u.valittu = true; }
    this._paivitaValinta(true);
    this._paivitaJoukot();
    if (this.valitut.size) this.aani?.kuittaus?.('valinta', [...this.valitut]);
  }
  asetaTila(t) {
    // a support strike that is still charging or too dear: no targeting mode, the card shakes and says why (sandbox: free)
    if (t && TUKI[t] && !this.peli.hiekka) {
      const P = this.peli.puolet[0], T = TUKI[t], aj = P.tukiAj[t] || 0;
      if (aj > 0 || P.tarvikkeet < T.hinta) {
        this._kielto(document.querySelector(`#tuki [data-tuki="${t}"]`));
        this.peli.viesti(aj > 0 ? `${T.nimi} latautuu (${Math.ceil(aj)} s)` : `${T.nimi}: puuttuu ${Math.ceil(T.hinta - P.tarvikkeet)} tarviketta`, 0);
        return;
      }
    }
    this.tila = t;
    for (const b of document.querySelectorAll('#tuki [data-tuki]')) b.classList.toggle('valittu', b.dataset.tuki === t);   // the card being aimed
    document.body.classList.toggle('tahtaa', !!t);
    const nimet = { hyokkaa: 'HYÖKKÄYS: klikkaa maata, taloa tai vihollista', kranaatti: 'KÄSIKRANAATTI: klikkaa kohde', savu: 'SAVUKRANAATTI: klikkaa kohde',
      raketit: `RAKETTI-ISKU (${TUKI.raketit.hinta}): klikkaa kohdealue`, tulisuoja: `TULISUOJA: klikkaa lamautettava kohta (max ${KYVYT.tulisuoja.kantama} m)`, savuverho: `SAVUVERHO (${TUKI.savuverho.hinta}): klikkaa kohde`, valtaa: 'VALTAA TALO: klikkaa taloa',
      valoammus: `VALOAMMUS: klikkaa valaistava kohta (heitin, max ${VALOAMMUS.kantama} m)` };
    const vapaa = this.peli.hiekka;
    this.$('vihje').textContent = t ? (nimet[t] || `${TUKI[t].nimi.toUpperCase()}${vapaa ? '' : ` (${TUKI[t].hinta})`}: klikkaa kohde`) + '  ·  Esc peruu' : '';
    this.$('vihje').hidden = !t;
    const sade = { hyokkaa: 2, kranaatti: 5, savu: SAVU.sade, raketit: TUKI.raketit.hajonta, tulisuoja: KYVYT.tulisuoja.sade, savuverho: TUKI.savuverho.hajonta, valtaa: 3, valoammus: VALOAMMUS.sade }[t] || TUKI[t]?.hajonta || 1;
    this.kursori.scale.setScalar(sade);
    this.kursori.material.color.set(TUKI[t] && t !== 'savuverho' || t === 'raketit' || t === 'hyokkaa' || t === 'kranaatti' ? '#ff7050' : '#e8e4d8');
  }
  /** Missing men and the price over the selected squads (squads with someone left, no tanks). */
  _taydennys(y) {
    const ryhmat = new Set(y.filter((u) => !u.vaunu && u.ryhma).map((u) => u.ryhma));
    let n = 0, hinta = 0;
    for (const r of ryhmat) { const m = this.peli.puuttuvat(r).length; n += m; if (m) hinta += this.peli.taydennysHinta(r, m); }
    return { ryhmat, n, hinta };
  }
  _taydenna() {
    const { ryhmat, n } = this._taydennys(this._omatValitut());
    if (!n) return;
    let ok = 0;
    for (const r of ryhmat) if (this.peli.puuttuvat(r).length && this.peli.taydenna(0, r)) ok++;
    if (ok) this.aani?.kuittaus?.('osto');
    else this.peli.viesti(this.peli.puolet[0].jono.length >= 6 ? 'Tuotantojono täynnä' : 'Ei tarpeeksi tarvikkeita', 0);
    this._paivitaValinta(true);
  }
  _toiminto(t) {
    const y = this._omatValitut();
    if (t === 'taydenna') { this._taydenna(); return; }
    if (t === 'peraanny') { this.peli.kaskePeraanny(y); if (y.length) this.aani?.kuittaus?.('peraanny', y); return; }
    if ((t === 'seis' || t === 'poistu') && y.length) this.aani?.kuittaus?.(t === 'seis' ? 'seis' : 'liiku', y);
    if (t === 'seis') this.peli.kaskeSeis(y);
    else if (t === 'poistu') this.peli.kaskePoistu(y);
    else if (t === 'asevalo') {
      const v = this.peli.kaskeValo(y);
      this.peli.viesti(v === null ? 'Asevalot: valitse jalkaväkeä' : v ? (this.peli.yo ? 'Asevalot päällä: näette kauemmas, ja teidät nähdään' : 'Asevalot päällä (syttyvät yöllä)') : 'Asevalot pois', 0);
      this._paivitaValinta(true);
      return;
    }
    else if (t === 'valoammus' && !y.some((u) => u.r?.heitin)) { this.peli.viesti('Valoammus: valitse heitinryhmä', 0); return; }
    else if (t === 'rynnakko') {
      if (this.peli.kyky(y, 'rynnakko')) { this.aani?.kuittaus?.('hyokkaa', y); this._paivitaValinta(true); }
      else this.peli.viesti('Rynnäkkö latautuu (vain ulkona oleva jalkaväki)', 0);
      return;
    }
    else this.asetaTila(t);
  }
  _kursori() {
    const g = new THREE.RingGeometry(0.94, 1, 48); g.rotateX(-Math.PI / 2);
    this.kursori = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
    this.kursori.renderOrder = 20; this.kursori.visible = false;
    this.scene.add(this.kursori);
    const mg = new THREE.RingGeometry(0.8, 1, 24); mg.rotateX(-Math.PI / 2);
    this._merkkiGeo = mg;
  }
  _merkki(x, z, vari) {
    const m = new THREE.Mesh(this._merkkiGeo, new THREE.MeshBasicMaterial({ color: vari, transparent: true, depthTest: false, toneMapped: false }));
    m.position.set(x, 0.2, z); m.renderOrder = 19; m.userData.t = 0;
    this.scene.add(m); this._merkit.push(m);
  }

  _syote() {
    const dom = this.renderer.domElement;
    let alas = null;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      this.aani?.herata();
      if (e.button === 0 && !this.rtsk.napit.has('Space') && !e.altKey) alas = { x: e.clientX, y: e.clientY, shift: e.shiftKey };   // Alt + drag turns the camera
      if (e.button === 2) {
        if (this.tila) { this.asetaTila(null); return; }
        this._kasky(e.clientX, e.clientY, e.ctrlKey, e.shiftKey);
      }
    });
    addEventListener('pointermove', (e) => {
      this._hiiri = { x: e.clientX, y: e.clientY };
      if (!alas) return;
      const b = this.$('laatikko');
      const dx = e.clientX - alas.x, dy = e.clientY - alas.y;
      if (Math.abs(dx) + Math.abs(dy) > 6 && !this.tila) {
        b.hidden = false;
        b.style.left = Math.min(alas.x, e.clientX) + 'px'; b.style.top = Math.min(alas.y, e.clientY) + 'px';
        b.style.width = Math.abs(dx) + 'px'; b.style.height = Math.abs(dy) + 'px';
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !alas) return;
      const a = alas; alas = null;
      const b = this.$('laatikko');
      if (!b.hidden) {
        b.hidden = true;
        const x0 = Math.min(a.x, e.clientX), x1 = Math.max(a.x, e.clientX), y0 = Math.min(a.y, e.clientY), y1 = Math.max(a.y, e.clientY);
        const lista = [];
        for (const u of this.peli.yksikot()) {
          if (u.puoli !== 0 || !u.elossa) continue;
          const s = this._ruutu(u.talo ? u.talo.x : u.x, u.talo ? 1 : u.y + 1, u.talo ? u.talo.z : u.z);
          if (s && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) lista.push(u);
        }
        this.valitse(lista, a.shift);
        return;
      }
      if (e.target !== dom) return;
      if (this.tila) { this._suoritaTila(e.clientX, e.clientY); return; }
      const u = this._yksikkoRuudulla(e.clientX, e.clientY, (q) => q.puoli === 0 && q.elossa, 16);
      if (u) {
        if (this._tupla && performance.now() - this._tupla.t < 350 && this._tupla.u === u) this.valitse(u.ryhma.elossa, e.shiftKey);
        else this.valitse([u], e.shiftKey);
        this._tupla = { t: performance.now(), u };
      } else {
        const p = this._maapiste(e.clientX, e.clientY);
        if (p && p.talo && p.talo.sisalla.some((q) => q.puoli === 0)) this.valitse(p.talo.sisalla.filter((q) => q.puoli === 0), e.shiftKey);
        else if (!e.shiftKey) this.valitse([]);
      }
    });
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // behind the start screen or the end screen the game keys do nothing (P would start the war under the menu)
      if (document.getElementById('aloitus')?.hidden === false || document.getElementById('loppu')?.hidden === false) return;
      const k = e.code;
      if (k === 'Escape') { if (this.tila) this.asetaTila(null); else this.valitse([]); this.$('ohje').hidden = true; }
      // control groups: Ctrl or Alt + 1–9 stores the selected squads, Shift + 1–9 selects them (twice = camera too)
      if (/^Digit[1-9]$/.test(k) && (e.ctrlKey || e.altKey || e.shiftKey) && !e.metaKey) {
        e.preventDefault();
        const n = k.slice(5);
        if (e.ctrlKey || e.altKey) {
          const ryhmat = [...new Set(this._omatValitut().map((u) => u.ryhma))];
          if (ryhmat.length) { this.kontrolli[n] = ryhmat; this.peli.viesti(`Ryhmä ${n} tallennettu (${ryhmat.length})`, 0); this.aani?.klikki?.(); this._paivitaJoukot(); }
        } else {
          const ryhmat = (this.kontrolli[n] || []).filter((r) => r.elossa.length);
          if (ryhmat.length) {
            const nyt = performance.now();
            this.valitse(ryhmat.flatMap((r) => r.elossa));
            if (this._kTupla && this._kTupla.n === n && nyt - this._kTupla.t < 450) {
              let x = 0, z = 0; for (const r of ryhmat) { const c = r.keski; x += c.x; z += c.z; }
              this.rtsk.katso(x / ryhmat.length, z / ryhmat.length);
            }
            this._kTupla = { n, t: nyt };
          }
        }
        return;
      }
      if (/^Digit[1-7]$/.test(k) && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) { const r = RYHMAT[+k.slice(5) - 1]; if (r) this._osta(r.id); }
      if (k === 'KeyR') this.asetaTila('hyokkaa');
      if (k === 'KeyG') this.asetaTila('kranaatti');
      if (k === 'KeyV') this.asetaTila('savu');
      if (k === 'KeyC') this.asetaTila('valtaa');
      if (k === 'KeyB') { this.peli.kaskePoistu(this._omatValitut()); if (this.valitut.size) this.aani?.kuittaus?.('liiku', this._omatValitut()); }
      if (k === 'KeyH') { this.peli.kaskeSeis(this._omatValitut()); if (this.valitut.size) this.aani?.kuittaus?.('seis', this._omatValitut()); }
      if (k === 'KeyY') this._taydenna();
      if (k === 'KeyK') this._toiminto('peraanny');
      if (k === 'Quote') this._toiminto('rynnakko');
      if (k === 'Semicolon' && this._omatValitut().length) this.asetaTila('tulisuoja');
      if (k === 'Digit0' && !e.ctrlKey && !e.altKey && !e.metaKey) this.rtsk.pohjoinen();
      if (k === 'KeyZ') this.asetaTila('raketit');
      if (k === 'KeyX') this.asetaTila('savuverho');
      if (k === 'KeyL') this.rintama.mesh.visible = !this.rintama.mesh.visible;
      if (k === 'KeyT') this.jalki.paalla = !this.jalki.paalla;
      if (k === 'KeyO') this.jalki.aoPaalla = !this.jalki.aoPaalla;
      if (k === 'Period') this._seuraavaJoutilas();
      if (k === 'KeyP' || k === 'Pause') { this.nopeus = this.nopeus ? 0 : 1; this._nopeusNapit(); }
      if (k === 'KeyA' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.valitse(this.peli.yksikot().filter((u) => u.puoli === 0 && u.elossa)); }
      if (k === 'Space') e.preventDefault();
      if (k === 'KeyF' && e.shiftKey) this._toiminto('asevalo');
      else if (k === 'KeyF') { const y = this._omatValitut(); if (y.length) this.rtsk.katso(y[0].x, y[0].z); }
      if (k === 'BracketLeft') this._toiminto('valoammus');
      if (k === 'Home') { const t = this.peli.puolet[0].paamaja; this.rtsk.katso(t.x, t.z); }
    });
    const mk = this.$('minikartta');
    const mkPiste = (e) => this._mkMaailmaan(e);
    mk.addEventListener('pointerdown', (e) => {
      const p = mkPiste(e);
      if (e.button === 0) { this.rtsk.katso(p.x, p.z); this._mkRaahaa = true; }
      if (e.button === 2) { const y = this._omatValitut(); if (y.length) { this.peli.kaskeLiiku(y, p.x, p.z, e.ctrlKey, e.shiftKey); this._merkki(p.x, p.z, 0x9fd47a); } }
    });
    mk.addEventListener('pointermove', (e) => { if (this._mkRaahaa && e.buttons & 1) { const p = mkPiste(e); this.rtsk.katso(p.x, p.z); } });
    addEventListener('pointerup', () => { this._mkRaahaa = false; });
    mk.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _kasky(cx, cy, hyokkaa, jonoon = false) {
    const y = this._omatValitut();
    if (!y.length) {   // nothing selected: right-click on the ground sets the rally point for new squads
      const p = this._maapiste(cx, cy);
      if (p && !p.talo && this.peli.asetaKokoon(0, p.x, p.z)) { this._merkki(p.x, p.z, 0x7fb0d8); this.peli.viesti('Kokoontumispiste asetettu', 0); this.aani?.klikki?.(); }
      return;
    }
    const vihu = this._yksikkoRuudulla(cx, cy, (u) => u.puoli === 1 && u.tila !== 'kuollut' && this.peli.nakyvissa(u), 16);
    if (vihu) { this.peli.kaskeKohde(y, vihu); this._merkki(vihu.x, vihu.z, 0xff5a40); this.aani?.kuittaus?.('hyokkaa', y); return; }
    const p = this._maapiste(cx, cy);
    if (!p) return;
    if (p.talo) { this._kaskeTalo(y, p.talo); this.aani?.kuittaus?.('talo', y); return; }
    this.peli.kaskeLiiku(y, p.x, p.z, hyokkaa, jonoon);
    this._merkki(p.x, p.z, hyokkaa ? 0xff7050 : jonoon ? 0xd8e0a0 : 0x9fd47a);
    this.aani?.kuittaus?.(hyokkaa ? 'hyokkaa' : 'liiku', y);
  }
  _kaskeTalo(y, t) {
    const piste = this.peli.pisteet.find((q) => q.talo === t);
    const vihuSisalla = t.sisalla.some((u) => u.puoli === 1) && (piste?.omistaja === 1 || t.sisalla.some((u) => u.puoli === 1 && this.peli.nakyvissa(u)));
    const vihollisen = vihuSisalla || (piste && piste.omistaja === 1 && t.sisalla.length > 0);
    const raskaat = y.filter((u) => u.vaunu || u.r?.heitin || u.sinko > 0);
    const jalka = y.filter((u) => !u.vaunu && !u.r?.heitin);
    if (vihollisen) {
      if (raskaat.length) this.peli.kaskeHyokkaaTalo(raskaat, t);
      const muut = jalka.filter((u) => !raskaat.includes(u));
      const ovi = t.ovet[0] || t;
      if (muut.length) this.peli.kaskeLiiku(muut, ovi.x, ovi.z, true);
      this._merkki(t.x, t.z, 0xff5a40);
    } else {
      if (jalka.length) this.peli.kaskeTalo(jalka, t);
      const vaunut = y.filter((u) => u.vaunu || u.r?.heitin);
      if (vaunut.length) this.peli.kaskeLiiku(vaunut, (t.ovet[0] || t).x, (t.ovet[0] || t).z);
      this._merkki((t.ovet[0] || t).x, (t.ovet[0] || t).z, 0x9fd47a);
    }
  }
  _suoritaTila(cx, cy) {
    const t = this.tila;
    const y = this._omatValitut();
    const p = this._maapiste(cx, cy);
    if (!p) return;
    let ok = true;
    if (TUKI[t]) {
      ok = this.peli.kaytaTuki(0, t, p.talo ? p.hx ?? p.x : p.x, p.talo ? p.hz ?? p.z : p.z);
      if (!ok) { this.peli.viesti(this.peli.puolet[0].tukiAj[t] > 0 ? 'Tuki latautuu' : 'Ei tarpeeksi tarvikkeita', 0); this._kielto(document.querySelector(`#tuki [data-tuki="${t}"]`)); }
    } else if (t === 'kranaatti' || t === 'savu') {
      ok = this.peli.kaskeKranaatti(y, p.x, p.z, t === 'savu');
      if (!ok) this.peli.viesti(t === 'savu' ? 'Ei savukranaatteja' : 'Ei käsikranaatteja', 0);
    } else if (t === 'tulisuoja') {
      const x = p.talo ? p.hx ?? p.x : p.x, z = p.talo ? p.hz ?? p.z : p.z;
      ok = this.peli.kyky(y, 'tulisuoja', x, z) > 0;
      if (ok) this._merkki(x, z, 0xffc060);
      else this.peli.viesti('Tulisuoja latautuu tai kohde on liian kaukana', 0);
    } else if (t === 'valoammus') {
      const x = p.talo ? p.hx ?? p.x : p.x, z = p.talo ? p.hz ?? p.z : p.z;
      ok = this.peli.kaskeValoammus(y, x, z);
      if (ok) this._merkki(x, z, 0xfff0c8);
      else this.peli.viesti('Valoammus latautuu tai kohde on liian kaukana', 0);
    } else if (t === 'valtaa') {
      if (p.talo) this._kaskeTalo(y, p.talo); else ok = false;
    } else if (t === 'hyokkaa') {
      const vihu = this._yksikkoRuudulla(cx, cy, (u) => u.puoli === 1 && u.tila !== 'kuollut' && this.peli.nakyvissa(u), 16);
      if (vihu) this.peli.kaskeKohde(y, vihu);
      else if (p.talo) {
        const raskaat = y.filter((u) => u.vaunu || u.r?.heitin || u.sinko > 0);
        if (raskaat.length) this.peli.kaskeHyokkaaTalo(raskaat, p.talo);
        const muut = y.filter((u) => !raskaat.includes(u));
        if (muut.length) this.peli.kaskeLiiku(muut, (p.talo.ovet[0] || p.talo).x, (p.talo.ovet[0] || p.talo).z, true);
      } else {
        const tulittajat = y.filter((u) => u.vaunu || u.r?.heitin);
        if (tulittajat.length) this.peli.kaskeTulita(tulittajat, p.x, p.z);
        const muut = y.filter((u) => !u.r?.heitin && !u.vaunu);
        if (muut.length) this.peli.kaskeLiiku(muut, p.x, p.z, true);
      }
      this._merkki(p.x, p.z, 0xff5a40);
    }
    if (ok) { this.aani?.kuittaus?.(t === 'valtaa' ? 'talo' : 'hyokkaa', y); if (!(t === 'kranaatti' && this._hiiri && window.event?.shiftKey)) this.asetaTila(null); }
  }

  // ------------------------------------------------------------------------------------------- minimap
  // The minimap turns with the camera, so moving right on screen moves right on the map too
  // (käyttäjä 16.12.: "jos liikun oikeelle ni se menee mapissa alaspäin").
  /** The minimap is drawn in 300 x 300 units; its canvas has as many pixels as the scaled panel shows (sharp at 1440p). */
  _mkTarkkuus() {
    const c = this.$('mk-kanvas'), z = Number(getComputedStyle(document.documentElement).getPropertyValue('--uiz')) || 1;
    this._mkS0 = this._mkS = Math.min(3, Math.max(1, Math.ceil(z * (devicePixelRatio || 1) * 4) / 4));
    this.mkS = this._mkS;
    c.width = c.height = Math.round(300 * this.mkS);
  }
  _minikarttaPohja() {
    const c = this.$('mk-kanvas');
    this.mk = c.getContext('2d');
    this._mkTarkkuus();
    const w = this.mkW = 272, h = this.mkH = Math.round(272 * MH / MW);
    const pohja = document.createElement('canvas'); pohja.width = w; pohja.height = h;
    const g = pohja.getContext('2d');
    const im = g.createImageData(w, h);
    const n = this.navi;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = MX0 + (i + 0.5) / w * MW, z = MZ0 + (j + 0.5) / h * MH;
      const o = (j * w + i) * 4;
      const ok = n.kulkee(x, z);
      im.data[o] = ok ? 58 : 24; im.data[o + 1] = ok ? 64 : 27; im.data[o + 2] = ok ? 56 : 26; im.data[o + 3] = ok ? 255 : 150;
    }
    g.putImageData(im, 0, 0);
    g.fillStyle = '#8e8a80';
    for (const t of this.kartta.taloLista) {
      const b = t.bbox;
      g.fillRect((b.x0 - MX0) / MW * w, (b.z0 - MZ0) / MH * h, (b.x1 - b.x0) / MW * w, (b.z1 - b.z0) / MH * h);
    }
    this.mkPohja = pohja;   // the walkable grid + bounding boxes: only a fallback until the mask base below is ready
    this._mkPolut = new Map();
    setTimeout(() => this._mkMaskista(), 0);   // under the start screen, where the minimap is hidden
  }
  /** Minimap base from the ground masks the map already has on the GPU (kartta.maaMaski; first R hard surface,
   *  G street, B gravel and rails, A building; second R forest, G lawn, B water): streets, car parks, the railway, the
   *  forest and the real building outlines instead of the walkable grid and bounding boxes (ultra 23.12.: "tasainen
   *  harmaa möykky"). Built once; any failure keeps the fallback base. */
  _mkMaskista() {
    if (this.mkMaski) return;
    const mm = this.kartta?.maaMaski, r = this.renderer, t1 = mm?.kohde?.texture, t2 = mm?.kohde2?.texture;
    if (!t1 || !t2 || !r?.readRenderTargetPixels || Math.abs(mm.kohde.width / mm.kohde.height - MASKI.w / MASKI.h) > 0.01) return;
    const t0 = performance.now();
    const S = Math.min(3, Math.max(2, Math.ceil(this.mkS || 2)));   // base pixels per minimap unit: sharp at the canvas scale
    const w = this.mkW * S, h = this.mkH * S;
    const vanha = { rt: r.getRenderTarget(), auto: r.autoClear };
    let rt, mat, geo;
    try {
      // one full-screen quad per mask into a target covering exactly the minimap's area; row 0 read back = north row
      rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
      const f = (v) => v.toFixed(1);
      mat = new THREE.ShaderMaterial({ uniforms: { m: { value: null } }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D m; varying vec2 vUv; void main() {
          vec2 p = vec2(${f(MX0)}, ${f(MZ0)}) + vUv * vec2(${f(MW)}, ${f(MH)});
          gl_FragColor = texture2D(m, vec2((p.x - (${f(MASKI.x0)})) / ${f(MASKI.w)}, 1.0 - (p.y - (${f(MASKI.z0)})) / ${f(MASKI.h)})); }` });
      geo = new THREE.PlaneGeometry(2, 2);
      const sc = new THREE.Scene(), quad = new THREE.Mesh(geo, mat); quad.frustumCulled = false; sc.add(quad);
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      r.autoClear = true;
      const lue = (tex) => { mat.uniforms.m.value = tex; r.setRenderTarget(rt); r.render(sc, cam); const px = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, px); return px; };
      const a = lue(t1), b = lue(t2);
      r.setRenderTarget(vanha.rt); r.autoClear = vanha.auto;
      // the area: anything on a mask or walkable; a 3 x 3 closing fills the holes (cars, hedges), outside stays clear
      const n = this.navi, alue = new Uint8Array(w * h);
      for (let j = 0, k = 0; j < h; j++) {
        const z = MZ0 + (j + 0.5) / h * MH;
        for (let i = 0; i < w; i++, k++) {
          const o = k * 4;
          alue[k] = a[o] > 50 || a[o + 2] > 50 || a[o + 3] > 50 || b[o] > 50 || b[o + 1] > 50 || b[o + 2] > 50 || n.kulkee(MX0 + (i + 0.5) / w * MW, z) ? 1 : 0;
        }
      }
      const al = alue.slice();
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
        const k = j * w + i; if (alue[k]) continue;
        if (alue[k - w - 1] + alue[k - w] + alue[k - w + 1] + alue[k - 1] + alue[k + 1] + alue[k + w - 1] + alue[k + w] + alue[k + w + 1] >= 5) al[k] = 1;
      }
      // colours: lawn under everything, then forest, water, gravel, hard surface, street and buildings mixed by coverage
      const pohja = document.createElement('canvas'); pohja.width = w; pohja.height = h;
      const g = pohja.getContext('2d'), im = g.createImageData(w, h), d = im.data, talo = new Uint8Array(w * h);
      const KERROKSET = [[b, 0, 41, 50, 41], [b, 2, 40, 54, 62], [a, 2, 86, 81, 70], [a, 0, 74, 76, 76], [a, 1, 100, 101, 98], [a, 3, 162, 156, 143]];
      for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
        const o = k * 4;
        if (!al[k]) { d[o + 3] = 0; continue; }
        let cr = 52, cg = 60, cb = 50;
        for (const [m, c, kr, kg, kb] of KERROKSET) { const v = m[o + c] / 255; if (v) { cr += (kr - cr) * v; cg += (kg - cg) * v; cb += (kb - cb) * v; } }
        if (a[o + 3] > 127) {
          talo[k] = 1;
          if (i > 0 && j > 0 && i < w - 1 && j < h - 1 && (a[o - 1] < 128 || a[o + 7] < 128 || a[o - w * 4 + 3] < 128 || a[o + w * 4 + 3] < 128)) { cr = 46; cg = 46; cb = 43; }   // 1 px wall line
        }
        d[o] = cr; d[o + 1] = cg; d[o + 2] = cb; d[o + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      this.mkPohja = pohja;
      // an ImageBitmap draws without the canvas snapshot a canvas source costs on every minimap refresh
      if (typeof createImageBitmap === 'function') createImageBitmap(pohja).then((bm) => { if (this.mkPohja === pohja) this.mkPohja = bm; }).catch(() => {});
      this.mkMaski = { S, w, h, talo };
      this._mkPolut.clear();
      this.mkPohjaMs = Math.round(performance.now() - t0);
      console.log(`minikartta: pohja maskeista ${w}×${h} ${this.mkPohjaMs} ms`);
    } catch (e) {
      console.warn('minikartta: maskipohja ei onnistunut, käytetään kulkuruudukkoa', e);
    } finally {
      r.setRenderTarget(vanha.rt); r.autoClear = vanha.auto;
      rt?.dispose(); mat?.dispose(); geo?.dispose();
    }
  }
  /** A building's outline on the minimap (minimap units): its own pixels of the building mask inside its bounding box;
   *  where boxes overlap, a pixel belongs to the smaller box. Made once per building, the first time it collapses or
   *  burns; the bounding box (null) until the mask base exists. */
  _mkTaloPolku(t) {
    const M = this.mkMaski; if (!M) return null;
    if (this._mkPolut.has(t)) return this._mkPolut.get(t);
    const { S, w, h, talo } = M, sx = w / MW, sz = h / MH, b = t.bbox;
    const ala = (q) => (q.bbox.x1 - q.bbox.x0) * (q.bbox.z1 - q.bbox.z0), oma = ala(t);
    const pienet = this.kartta.taloLista.filter((q) => q !== t && ala(q) < oma && q.bbox.x0 < b.x1 && q.bbox.x1 > b.x0 && q.bbox.z0 < b.z1 && q.bbox.z1 > b.z0);
    const i0 = Math.max(0, Math.floor((b.x0 - MX0) * sx) - 1), i1 = Math.min(w - 1, Math.ceil((b.x1 - MX0) * sx) + 1);
    const j0 = Math.max(0, Math.floor((b.z0 - MZ0) * sz) - 1), j1 = Math.min(h - 1, Math.ceil((b.z1 - MZ0) * sz) + 1);
    const p = new Path2D(); let n = 0;
    for (let j = j0; j <= j1; j++) {
      const z = MZ0 + (j + 0.5) / sz;
      let alku = -1;
      for (let i = i0; i <= i1 + 1; i++) {
        let on = false;
        if (i <= i1 && talo[j * w + i]) {
          const x = MX0 + (i + 0.5) / sx;
          on = x > b.x0 - 1.5 && x < b.x1 + 1.5 && z > b.z0 - 1.5 && z < b.z1 + 1.5 && !pienet.some((q) => x > q.bbox.x0 && x < q.bbox.x1 && z > q.bbox.z0 && z < q.bbox.z1);
        }
        if (on && alku < 0) alku = i;
        else if (!on && alku >= 0) { p.rect(alku / S, j / S, (i - alku) / S, 1 / S); n++; alku = -1; }
      }
    }
    const polku = n ? p : null;
    this._mkPolut.set(t, polku);
    return polku;
  }
  /** Minimap pixel (CSS) -> world point. */
  _mkMaailmaan(e) {
    const c = this.$('mk-kanvas'), r = c.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width * 300 - 150, v = (e.clientY - r.top) / r.height * 300 - 150;
    const k = this.rtsk.kierto, co = Math.cos(k), si = Math.sin(k);
    const bx = co * u + si * v + this.mkW / 2, by = -si * u + co * v + this.mkH / 2;
    return { x: MX0 + bx / this.mkW * MW, z: MZ0 + by / this.mkH * MH };
  }
  _piirraMinikartta() {
    const g = this.mk, w = this.mkW, h = this.mkH;
    const X = (x) => (x - MX0) / MW * w, Z = (z) => (z - MZ0) / MH * h;
    if (this._mkS !== this._mkS0) this._mkTarkkuus();
    g.setTransform(this.mkS, 0, 0, this.mkS, 0, 0);
    g.fillStyle = '#121313'; g.fillRect(0, 0, 300, 300);
    const kierto = this.rtsk.kierto;
    g.translate(150, 150); g.rotate(kierto); g.translate(-w / 2, -h / 2);
    g.drawImage(this.mkPohja, 0, 0, w, h);
    if (this.rintama.mesh.visible) { g.globalAlpha = 0.9; g.drawImage(this.rintama.c, 0, 0, w, h); g.globalAlpha = 1; }
    // collapsed (rubble) and burning (flickering orange) buildings in their own outline
    const vilk = 0.55 + 0.45 * Math.sin(performance.now() / 120);
    for (const t of this.kartta.taloLista) {
      if (!t.romahtanut && !t.palot?.length) continue;
      g.fillStyle = t.romahtanut ? '#4a4440' : `rgba(255,${90 + 60 * vilk | 0},30,${0.45 + 0.4 * vilk})`;
      const p = this._mkTaloPolku(t);
      if (p) g.fill(p); else { const b = t.bbox; g.fillRect(X(b.x0), Z(b.z0), X(b.x1) - X(b.x0), Z(b.z1) - Z(b.z0)); }
    }
    // rally point for new squads
    { const kp = this.peli.puolet[0].kokoon; g.strokeStyle = '#8fc6f0'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(kp.x), Z(kp.z), 4, 0, Math.PI * 2); g.moveTo(X(kp.x), Z(kp.z) - 7); g.lineTo(X(kp.x), Z(kp.z) + 7); g.stroke(); }
    const vilkku = Math.floor(performance.now() / 260) % 2 === 0;
    const vinonelio = (x, z, s) => { g.beginPath(); g.moveTo(x, z - s); g.lineTo(x + s, z); g.lineTo(x, z + s); g.lineTo(x - s, z); g.closePath(); };
    for (const q of this.peli.pisteet) {
      // capture points: diamonds in the owner's colour (light grey = nobody's), a dark rim so they stand out from the
      // light building outlines; the headquarters bigger with a light rim. Upright on screen whatever the map's turn.
      const hq = q.paamaja >= 0, s = hq ? 6 : 3.6;
      g.save(); g.translate(X(q.talo.x), Z(q.talo.z)); g.rotate(-kierto);
      vinonelio(0, 0, s);
      g.fillStyle = q.omistaja === null ? '#d9d3c3' : PUOLEN_VARI[q.omistaja]; g.fill();
      g.lineWidth = hq ? 1.5 : 1.1; g.strokeStyle = hq ? '#f0ead8' : '#0b0c0c'; g.stroke();
      // being captured (both sides present, or the bar moving against the owner): blinking rim in the attacker's colour;
      // enemy captures of buildings that are not ours stay hidden (no information through the fog)
      const n = q.n || [0, 0];
      const hyokkaaja = n[0] && n[1] ? (q.omistaja === 0 ? 1 : 0) : q.omistaja === 0 && n[1] ? 1 : q.omistaja === 1 && n[0] ? 0 : q.omistaja === null && (n[0] || n[1]) ? (n[0] ? 0 : 1) : -1;
      if (hyokkaaja >= 0 && vilkku && !(hyokkaaja === 1 && q.omistaja !== 0)) { vinonelio(0, 0, s + 3.2); g.strokeStyle = PUOLEN_VARI[hyokkaaja]; g.lineWidth = 1.5; g.stroke(); }
      // own garrison inside: dark centre dot
      if (q.talo.sisalla.some((u) => u.puoli === 0)) { g.fillStyle = '#10161c'; g.fillRect(-1, -1, 2, 2); }
      g.restore();
    }
    // substations: yellow bolt marks, grey once blown (their sector is dark)
    for (const m of this.peli.ef.yovalot?.muuntamot?.lista || []) {
      const px = X(m.x), pz = Z(m.z);
      g.fillStyle = m.tuhottu ? '#5a5750' : '#f2c81e'; g.strokeStyle = '#111'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px + 1, pz - 5); g.lineTo(px - 3, pz + 1); g.lineTo(px, pz + 1); g.lineTo(px - 1, pz + 5); g.lineTo(px + 3, pz - 1); g.lineTo(px, pz - 1); g.closePath(); g.fill(); g.stroke();
    }
    // units: round dots (tanks squares) with a dark rim, so they read on a light roof as well as on the lawn; the rims of
    // all units are one dark fill under the colours (one fill per colour on top, no strokes: cheaper to rasterise), so a
    // squad reads as one outlined blob
    const aika = this.peli.aika, reuna = new Path2D(), polut = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    let kaytossa = 0;
    for (const u of this.peli.yksikot()) {
      if (u.tila === 'kuollut' || !this.peli.nakyvissa(u)) continue;
      const tulessa = u.puoli === 0 && vilkku && (aika - (u.ryhma?._osuttu ?? -99) < 4 || (u.talo && aika - (u.talo._osuttu ?? -99) < 4));
      const i = u.puoli !== 0 ? 1 : tulessa ? 3 : u.valittu ? 2 : 0, p = polut[i];
      const x = X(u.talo ? u.talo.x : u.x), z = Z(u.talo ? u.talo.z : u.z);
      if (u.vaunu) { reuna.rect(x - 3.25, z - 3.25, 6.5, 6.5); p.rect(x - 2.5, z - 2.5, 5, 5); }
      else { reuna.moveTo(x + 2.35, z); reuna.arc(x, z, 2.35, 0, Math.PI * 2); p.moveTo(x + 1.6, z); p.arc(x, z, 1.6, 0, Math.PI * 2); }
      kaytossa |= 1 << i;
    }
    if (kaytossa) {
      g.fillStyle = 'rgba(6,7,7,.9)'; g.fill(reuna);
      for (let i = 0; i < 4; i++) if (kaytossa & (1 << i)) { g.fillStyle = MK_YKSIKKO[i]; g.fill(polut[i]); }
    }
    for (const v of this.peli.varoitukset) {
      if (v.puoli !== 0 && this.peli.aika < v.alku - 3.5) continue;
      g.strokeStyle = v.laji === 'raketit' ? '#ff5040' : '#dddddd'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(X(v.x), Z(v.z), v.r / MW * w, 0, Math.PI * 2); g.stroke();
    }
    // pings from recent messages with a place (losses, fires, contact)
    for (const m of this.peli.viestit) {
      const ika = this.peli.aika - m.aika;
      if (!m.ping || ika > 5 || ika < 0) continue;
      const f = (ika % 1.25) / 1.25;
      g.strokeStyle = m.halytys ? `rgba(255,150,60,${1 - f})` : m.puoli === 1 ? `rgba(255,106,80,${1 - f})` : `rgba(143,198,240,${1 - f})`;
      g.lineWidth = 2; g.beginPath(); g.arc(X(m.x), Z(m.z), 3 + f * 14, 0, Math.PI * 2); g.stroke();
    }
    // camera view: a dark band under a white line, readable on the light buildings too
    const kulmat = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([x, y]) => this.rtsk.nakymaPiste(x, y));
    g.beginPath(); kulmat.forEach((p, i) => (i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)))); g.closePath();
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.6; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 1.1; g.stroke(); g.lineJoin = 'miter';
    // north: an upright P just off the map's north edge, turning round the map with the camera (the fixed arrow and
    // P in the corner pointed right with P under it in the default view)
    g.translate(w / 2, -8); g.rotate(-kierto);
    g.font = `600 11px ${MK_FONTTI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText('P', 0, 0.5);
    g.fillStyle = '#ece6d4'; g.fillText('P', 0, 0.5);
    g.textAlign = 'start'; g.textBaseline = 'alphabetic'; g.lineJoin = 'miter';
    g.setTransform(this.mkS, 0, 0, this.mkS, 0, 0);
  }

  // ------------------------------------------------------------------------------------------- tags over the world
  _tagi(r) {
    let el = this.tagit.get(r);
    if (!el) {
      el = document.createElement('div');
      el.className = `tagi p${r.puoli}`;
      el.innerHTML = `<span class="ik">${IKONIT[r.tyyppi.kuvake]}</span><span class="lk"></span><i class="hp"><b></b></i>`;
      if (r.puoli === 0) el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 0) this.valitse(r.elossa, e.shiftKey); });
      else el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 2) { const y = this._omatValitut(); const u = r.elossa.find((q) => this.peli.nakyvissa(q)); if (y.length && u) this.peli.kaskeKohde(y, u); } });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      this.$('tagit').appendChild(el);
      this.tagit.set(r, el);
      el._lk = el.querySelector('.lk'); el._hp = el.querySelector('.hp b');
    }
    return el;
  }
  /** Shield on a selected squad's tag: full when most men are in cover (wall, foxhole, rubble), half when some are. */
  _kilpi(miehet) {
    let n = 0;
    for (const u of miehet) if (u.poterossa || this.peli.navi.rauniossa(u.x, u.z) || (u.suoja && Math.hypot(u.suoja.x - u.x, u.suoja.z - u.z) < 1.3)) n++;
    const osuus = n / (miehet.length || 1);
    return osuus < 0.25 ? '' : `<i class="kilpi${osuus >= 0.6 ? ' taysi' : ''}" title="suojassa"><svg viewBox="0 0 10 12"><path d="M5 .7 9.3 2.3V6c0 2.7-1.8 4.4-4.3 5.3C2.5 10.400 .7 8.700 .7 6V2.3Z"/></svg></i>`;
  }
  _paivitaTagit() {
    const peli = this.peli;
    const nahdyt = new Set(), varatut = [];   // tag spots already taken: stack upwards instead of hiding each other
    for (const r of peli.ryhmat) {
      const elossa = r.elossa.filter((u) => peli.nakyvissa(u) && !u.talo);
      if (!elossa.length) continue;
      let x = 0, z = 0, hp = 0, hpm = 0, kaat = 0;
      for (const u of elossa) { x += u.x; z += u.z; hp += Math.max(0, u.hp); hpm += u.hpMax; if (u.tila === 'kaatunut') kaat++; }
      x /= elossa.length; z /= elossa.length;
      const s = this._ruutu(x, r.vaunu ? 5.5 : 3.2, z);
      if (!s || s.x < -40 || s.y < -40 || s.x > innerWidth + 40 || s.y > innerHeight + 40) continue;
      const el = this._tagi(r);
      nahdyt.add(r);
      let ty = s.y;
      for (let k = 0; k < 8 && varatut.some((v) => Math.abs(v.x - s.x) < 40 && Math.abs(v.y - ty) < 23); k++) ty -= 23;
      varatut.push({ x: s.x, y: ty });
      el.style.transform = `translate(${s.x | 0}px, ${ty | 0}px)`;
      const lk = (r.vaunu ? '' : String(elossa.length - kaat) + (kaat ? `<em>+${kaat}</em>` : '')) + (r.taso ? `<i class="vet">${'★'.repeat(r.taso)}</i>` : '')
        + (r.puoli === 0 && !r.vaunu && r.elossa.some((u) => u.valittu) ? this._kilpi(elossa) : '');
      if (el._lkV !== lk) { el._lk.innerHTML = lk; el._lkV = lk; }
      el._hp.style.width = `${Math.round(hp / hpm * 100)}%`;
      el.classList.toggle('valittu', r.elossa.some((u) => u.valittu));
      el.classList.toggle('tulessa', elossa.some((u) => u.lama > 55));
    }
    for (const [r, el] of this.tagit) {
      const nak = nahdyt.has(r);
      if (!nak && !r.elossa.length) { el.remove(); this.tagit.delete(r); continue; }
      el.style.display = nak ? '' : 'none';
    }
    // buildings: capture points always, other buildings once damaged
    for (const t of this.kartta.taloLista) {
      const q = peli.pisteet.find((p) => p.talo === t);
      const vaurio = t.hp < t.hpMax;
      if (!q && (!vaurio || t.romahtanut)) { const vanha = this.talotagit.get(t); if (vanha) { vanha.remove(); this.talotagit.delete(t); } continue; }
      let el = this.talotagit.get(t);
      if (!el) {
        el = document.createElement('div'); el.className = 'talotagi' + (q ? ' piste' : '');
        el.innerHTML = `${q ? '<span class="lippu"></span><span class="va"><b></b></span><span class="sis"></span>' : ''}<i class="thp"><b></b></i>`;
        this.$('talotagit').appendChild(el); this.talotagit.set(t, el);
        el._lippu = el.querySelector('.lippu'); el._va = el.querySelector('.va b'); el._sis = el.querySelector('.sis'); el._hp = el.querySelector('.thp b');
        el.title = q ? q.nimi : t.nimi;
      }
      const s = this._ruutu(t.x, t.romahtanut ? t.raunio * 0.42 + 1 : t.korkeus + 3, t.z);
      if (!s || s.x < -40 || s.y < -40 || s.x > innerWidth + 40 || s.y > innerHeight + 40) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.transform = `translate(${s.x | 0}px, ${s.y | 0}px)`;
      if (q) {
        el._lippu.style.background = q.omistaja === null ? '#bdb8ac' : PUOLEN_VARI[q.omistaja];
        el._lippu.classList.toggle('hq', q.paamaja >= 0);
        const v = q.tila / 100;
        el._va.style.width = `${Math.abs(v) * 50}%`;
        el._va.style.left = v >= 0 ? '50%' : `${50 + v * 50}%`;
        el._va.style.background = v >= 0 ? PUOLEN_VARI[0] : PUOLEN_VARI[1];
        const omat = t.sisalla.filter((u) => u.puoli === 0).length;
        const vihut = t.sisalla.filter((u) => u.puoli === 1 && peli.nakyvissa(u)).length;
        const sis = (omat ? `<u>${omat}</u>` : '') + (vihut ? `<s>${vihut}</s>` : '');
        if (el._sisV !== sis) { el._sis.innerHTML = sis; el._sisV = sis; }
      }
      el.classList.toggle('vaurio', vaurio);
      el.classList.toggle('raunio', t.romahtanut);
      el.classList.toggle('palaa', !t.romahtanut && !!t.palot?.length);
      el.classList.toggle('sortuu', !t.romahtanut && t.hp < t.hpMax * 0.3);
      el._hp.style.width = `${Math.max(0, t.hp / t.hpMax * 100)}%`;
    }
  }

  // ------------------------------------------------------------------------------------------- panels
  _paivitaValinta(pakota = false) {
    const y = this._omatValitut();
    const el = this.$('valinta');
    if (!y.length) { el.hidden = true; return; }
    el.hidden = false;
    const td = this._taydennys(y);
    const avain = y.map((u) => u.id + u.tila + u.asentoTila + u.tulitus + (u.kranaatit || 0) + (u.savut || 0) + (u.talo ? 't' : '') + (u.poterossa ? 'p' : '')).join() + `|${td.n}|${this.peli.puolet[0].tarvikkeet >= td.hinta}|` + y.map((u) => Math.max(0, Math.ceil((u.ryhma.kyky?.rynnakko || 0) - this.peli.aika)) + '/' + Math.max(0, Math.ceil((u.ryhma.kyky?.tulisuoja || 0) - this.peli.aika))).join();
    if (!pakota && avain === this._valAvain) return;
    this._valAvain = avain;
    const tyypit = new Map();
    for (const u of y) { const k = u.ryhma.tyyppi; tyypit.set(k, (tyypit.get(k) || 0) + 1); }
    const miehet = y.filter((u) => !u.vaunu).length, vaunut = y.length - miehet;
    const kran = y.reduce((a, u) => a + (u.kranaatit || 0), 0), savu = y.reduce((a, u) => a + (u.savut || 0), 0);
    const sisalla = y.filter((u) => u.talo).length, poterossa = y.filter((u) => u.poterossa).length;
    const asento = y.every((u) => u.asentoTila === y[0].asentoTila) ? y[0].asentoTila : null;
    const tulitus = y.every((u) => u.tulitus === y[0].tulitus) ? y[0].tulitus : null;
    const taydennys = this._taydennys(y);
    // seconds until the first of the selected squads can use the ability again ('' = ready, '–' = nobody can)
    const odotus = (laji) => {
      const t = y.filter((u) => !u.vaunu && !u.r.heitin && !u.r.laakari).map((u) => Math.ceil((u.ryhma.kyky?.[laji] || 0) - this.peli.aika));
      return t.length ? (Math.min(...t) > 0 ? Math.min(...t) + ' s' : '') : '–';
    };
    const jv = y.filter((u) => !u.vaunu && !u.r.heitin && !u.r.laakari), heitin = y.filter((u) => u.r?.heitin);
    const valoOd = heitin.length ? Math.ceil(Math.min(...heitin.map((u) => (u.ryhma.kyky?.valo || 0) - this.peli.aika))) : 0;
    el.innerHTML = `
      <div class="otsikko">${miehet ? `${miehet} MIESTÄ` : ''}${vaunut ? ` · ${vaunut} VAUNU${vaunut > 1 ? 'A' : ''}` : ''}${sisalla ? ` · ${sisalla} SISÄLLÄ` : ''}${poterossa ? ` · ${poterossa} POTEROSSA` : ''}</div>
      <div class="tyypit">${[...tyypit].map(([t, n]) => `<span class="chip">${IKONIT[t.kuvake]}<b>${n}</b><em>${t.lyhyt}</em></span>`).join('')}</div>
      <div class="rivi"><span class="nimi">ASENTO</span>
        <button data-asento="auto" class="${asento === 'auto' ? 'on' : ''}">AUTO</button><button data-asento="kyykky" class="${asento === 'kyykky' ? 'on' : ''}">KYYKKY</button><button data-asento="maassa" class="${asento === 'maassa' ? 'on' : ''}">MAASSA</button></div>
      <div class="rivi"><span class="nimi">TULI</span>
        <button data-tulitus="vapaa" class="${tulitus === 'vapaa' ? 'on' : ''}">VAPAA TULI</button><button data-tulitus="pida" class="${tulitus === 'pida' ? 'on' : ''}">PIDÄ TULI</button></div>
      <div class="rivi toiminnot">
        <button data-toiminto="hyokkaa">HYÖKKÄÄ <kbd>R</kbd></button>
        <button data-toiminto="valtaa">VALTAA <kbd>C</kbd></button>
        <button data-toiminto="poistu" ${sisalla ? '' : 'disabled'}>POISTU <kbd>B</kbd></button>
        <button data-toiminto="kranaatti" ${kran ? '' : 'disabled'}>KRANAATTI ${kran} <kbd>G</kbd></button>
        <button data-toiminto="savu" ${savu ? '' : 'disabled'}>SAVU ${savu} <kbd>V</kbd></button>
        <button data-toiminto="rynnakko" ${odotus('rynnakko') ? 'disabled' : ''}>RYNNÄKKÖ ${odotus('rynnakko')} <kbd>Ä</kbd></button>
        <button data-toiminto="tulisuoja" ${odotus('tulisuoja') ? 'disabled' : ''}>TULISUOJA ${odotus('tulisuoja')} <kbd>Ö</kbd></button>
        <button data-toiminto="seis">SEIS <kbd>H</kbd></button>
        <button data-toiminto="peraanny">PERÄÄNNY <kbd>K</kbd></button>
        ${jv.length ? `<button data-toiminto="asevalo" class="${jv.every((u) => u.ryhma.valo) ? 'on' : ''}" title="Aseenalusvalot: yöllä näette keilassa kauemmas, mutta teidät nähdään kaukaa">ASEVALOT <kbd>⇧F</kbd></button>` : ''}
        ${heitin.length ? `<button data-toiminto="valoammus" ${valoOd > 0 ? 'disabled' : ''} title="Heittimen valoammus: valaisee alueen 25 s, kaikki valossa näkyvät kaukaa">VALOAMMUS ${valoOd > 0 ? valoOd + ' s' : ''} <kbd>Å</kbd></button>` : ''}
        ${taydennys.n ? `<button data-toiminto="taydenna" ${this.peli.puolet[0].tarvikkeet >= taydennys.hinta ? '' : 'disabled'}>TÄYDENNÄ ${taydennys.n} · ${taydennys.hinta} <kbd>Y</kbd></button>` : ''}
      </div>`;
  }

  /** Queued waypoints (Shift+right click) of the selected squads as lines on the ground. */
  _reitit() {
    // order lines: marching dashes from each selected squad to where it is going (red = attack, yellow = waypoints),
    // and a small mark for every man's own spot, so a command is answered at once
    if (!this._reittiViiva) {
      const g = new THREE.BoxGeometry(1, 1, 1);
      this._reittiViiva = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false, toneMapped: false, fog: false }), 1200);
      this._reittiViiva.count = 0; this._reittiViiva.renderOrder = 19; this._reittiViiva.frustumCulled = false;
      this._reittiViiva.setColorAt(0, new THREE.Color());
      this.scene.add(this._reittiViiva);
      this._rM = new THREE.Matrix4(); this._rQ = new THREE.Quaternion(); this._rP = new THREE.Vector3(); this._rS = new THREE.Vector3(); this._rC = new THREE.Color(); this._rY = new THREE.Vector3(0, 1, 0);
    }
    const viiva = this._reittiViiva, k = this.peli.k;
    const lev = Math.max(0.18, this.rtsk.etaisyys * 0.0022), vaihe = (performance.now() / 1000 * 6) % 3;
    let n = 0;
    const pala = (x, z, kulma, pituus, leveys, vari) => {
      if (n >= 1200) return;
      this._rQ.setFromAxisAngle(this._rY, kulma);
      this._rM.compose(this._rP.set(x, k.korkeus(x, z) + 0.3, z), this._rQ, this._rS.set(leveys, 0.05, pituus));
      viiva.setMatrixAt(n, this._rM); viiva.setColorAt(n, this._rC.set(vari)); n++;
    };
    const seg = (x0, z0, x1, z1, vari) => {
      const d = Math.hypot(x1 - x0, z1 - z0); if (d < 1) return;
      const ux = (x1 - x0) / d, uz = (z1 - z0) / d, kulma = Math.atan2(ux, uz);
      for (let t = vaihe; t < d - 0.8; t += 3) pala(x0 + ux * (t + 0.7), z0 + uz * (t + 0.7), kulma, 1.4, lev, vari);
      // arrow head
      for (const s of [-1, 1]) { const a = kulma + Math.PI + s * 0.55; pala(x1 + Math.sin(a) * 0.9, z1 + Math.cos(a) * 0.9, a, 2, lev * 1.4, vari); }
    };
    const ryhmat = new Map();
    for (const u of this.valitut) {
      if (!u.elossa || !u.ryhma) continue;
      let r = ryhmat.get(u.ryhma);
      if (!r) ryhmat.set(u.ryhma, r = { x: 0, z: 0, n: 0, kx: 0, kz: 0, m: 0, hyokkaa: false, jono: null });
      if (u.talo) continue;
      r.x += u.x; r.z += u.z; r.n++;
      const c = u.kasky;
      if (c && c.x !== undefined && (u.polku || u.odottaa) && c.tyyppi !== 'hoida' && c.tyyppi !== 'avuksi') {
        r.kx += c.x; r.kz += c.z; r.m++;
        r.hyokkaa ||= c.tyyppi === 'hyokkaa';
        pala(c.x, c.z, 0.785, 0.5, 0.5, c.tyyppi === 'hyokkaa' ? '#ff7050' : '#9fd47a');
      }
      if (u.jono?.length) r.jono ||= u.jono;
    }
    for (const r of ryhmat.values()) {
      if (!r.n) continue;
      let px = r.x / r.n, pz = r.z / r.n;
      if (r.m) { const tx = r.kx / r.m, tz = r.kz / r.m; seg(px, pz, tx, tz, r.hyokkaa ? '#ff7050' : '#9fd47a'); px = tx; pz = tz; }
      for (const q of r.jono || []) { seg(px, pz, q.x, q.z, '#d8e0a0'); px = q.x; pz = q.z; }
    }
    viiva.count = n;
    if (n) { viiva.instanceMatrix.needsUpdate = true; viiva.instanceColor.needsUpdate = true; }
  }

  // ------------------------------------------------------------------------------------------- walkthrough
  /** Five short steps for the first game: select, garrison, buy, the enemy, how to win. Each step waits until the
   *  player has done the thing (or a timer), OHITA or finishing it turns it off for good (localStorage). */
  aloitaOpastus() {
    let ohi = false; try { ohi = localStorage.getItem('peltosaari-rts-opastus') === 'ohi'; } catch {}
    if (ohi) return;
    const P = this.peli.puolet[0];
    const ryhmia0 = this.peli.ryhmat.filter((r) => r.puoli === 0).length;
    const omat = () => this.peli.sotilaat.filter((u) => u.puoli === 0 && u.toimii);
    this.opastus = { i: 0, t: 0, vaiheet: [
      { teksti: 'Valitse joukot: vedä laatikko miesten yli (tai <kbd>Ctrl</kbd>+<kbd>A</kbd> valitsee kaikki).', valmis: () => this.valitut.size > 0 },
      { teksti: 'Oikea klikkaus taloon: miehet menevät sisään ja valtaavat sen. Vaaleat vinoneliöt ovat vallattavia taloja.',
        valmis: () => omat().some((u) => u.kasky?.tyyppi === 'talo' || (u.talo && u.talo !== P.paamaja)) || this.peli.pisteet.some((q) => q.omistaja === 0 && q.paamaja < 0) },
      { teksti: 'Osta lisää ryhmiä: <kbd>1</kbd>–<kbd>7</kbd> tai TUOTANTO-paneeli. Vallatut talot tuovat tarvikkeita.',
        valmis: () => P.jono.length > 0 || this.peli.ryhmat.filter((r) => r.puoli === 0).length > ryhmia0 },
      { teksti: 'Vihollinen (punainen) levittäytyy asemalta. Sinko, heitin ja vaunu murtavat talot: oikea klikkaus vihollisen taloon.', kesto: 14 },
      { teksti: 'Voitto: valtaa asema (R36). <kbd>K</kbd> peräänny · <kbd>Y</kbd> täydennä · loput OHJEET-napista.', kesto: 12 },
    ] };
    this._opastusNayta();
  }
  _opastusNayta() {
    const o = this.opastus, v = o.vaiheet[o.i];
    this.$('opastus').hidden = false;
    this.$('opastus-nro').textContent = `${o.i + 1}/${o.vaiheet.length}`;
    this.$('opastus-teksti').innerHTML = v.teksti;
  }
  _opastusLoppu() {
    this.opastus = null; this.$('opastus').hidden = true;
    try { localStorage.setItem('peltosaari-rts-opastus', 'ohi'); } catch {}
  }
  _paivitaOpastus(dt) {
    const o = this.opastus; if (!o || !this.nopeus) return;
    const v = o.vaiheet[o.i];
    o.t += dt;
    if (!(v.kesto ? o.t >= v.kesto : o.t > 1.2 && v.valmis())) return;
    o.i++; o.t = 0;
    if (o.i >= o.vaiheet.length) this._opastusLoppu(); else this._opastusNayta();
  }

  _paivitaJoukot() {
    const peli = this.peli;
    const omat = peli.ryhmat.filter((r) => r.puoli === 0 && r.elossa.length)
      .sort((a, b) => RYHMAT.indexOf(a.tyyppi) - RYHMAT.indexOf(b.tyyppi) || a.id - b.id);
    this.$('joukot-paneeli').hidden = !omat.length;
    this.$('joukot-maara').textContent = omat.length ? `${omat.length} RYHMÄÄ` : '';
    const joutilaat = new Set(this._joutilaat());
    const kont = this.$('joukot');
    const elossa = new Set(omat);
    for (const [r, el] of this.jchipit) if (!elossa.has(r)) { el.remove(); this.jchipit.delete(r); }
    let jarjestys = true;
    omat.forEach((r, i) => {
      let el = this.jchipit.get(r);
      if (!el) {
        el = document.createElement('div'); el.className = 'jchip'; el._r = r;
        el.innerHTML = `<span class="ik">${IKONIT[r.tyyppi.kuvake]}</span><span class="n"></span><span class="t">${TALO_IKONI}</span><span class="vet"></span><span class="g"></span><i class="hp"><b></b></i>`;
        el._n = el.querySelector('.n'); el._hp = el.querySelector('.hp b'); el._vet = el.querySelector('.vet'); el._g = el.querySelector('.g');
        this.jchipit.set(r, el);
      }
      if (kont.children[i] !== el) jarjestys = false;
      const e = r.elossa;
      let hp = 0, max = 0; for (const u of e) { hp += Math.max(0, u.hp); max += u.hpMax; }
      let tulossa = 0; for (const j of peli.puolet[0].jono) if (j.taydennys === r) tulossa += j.roolit.length;
      const n = r.vaunu ? '' : tulossa ? `${e.length}+${tulossa}` : String(e.length);
      if (el._nV !== n) { el._n.textContent = n; el._nV = n; }
      const g = Object.keys(this.kontrolli).filter((n) => this.kontrolli[n].includes(r)).join('');
      if (el._gV !== g) { el._g.textContent = g; el._gV = g; }
      const vet = r.taso ? '★'.repeat(r.taso) : '';
      if (el._vetV !== vet) { el._vet.textContent = vet; el._vetV = vet; }
      el._hp.style.width = `${max ? hp / max * 100 : 0}%`;
      const talossa = e.every((u) => u.talo);
      const tulessa = peli.aika - (r._osuttu ?? -99) < 4 || e.some((u) => u.talo && peli.aika - (u.talo._osuttu ?? -99) < 4);
      const tila = tulessa ? 'tulen alla' : talossa ? `talossa: ${e[0].talo.nimi || e[0].talo.id}` : joutilaat.has(r) ? 'joutilas' : 'liikkeellä';
      const otsikko = `${r.kutsu} · ${r.tyyppi.nimi}${r.taso ? ` · ${ARVOT[r.taso]} ${'★'.repeat(r.taso)}` : ''} · ${r.vaunu ? Math.round(hp / max * 100) + ' %' : e.length === 1 ? '1 mies' : e.length + ' miestä'} · ${tila}${r.tapot ? ` · ${r.tapot} tappoa` : ''}`;
      if (el.dataset.vinkki !== otsikko) el.dataset.vinkki = otsikko;   // our tooltip (#vinkki) shows it at once; no slow native title
      el._vTila = tila;
      el.classList.toggle('valittu', e.some((u) => u.valittu));
      el.classList.toggle('talossa', talossa);
      el.classList.toggle('joutilas', joutilaat.has(r));
      el.classList.toggle('tulessa', tulessa);
    });
    if (!jarjestys || kont.children.length !== omat.length) for (const r of omat) kont.appendChild(this.jchipit.get(r));
  }

  _paivitaPaneelit() {
    this._paivitaJoukot();
    const peli = this.peli, P = peli.puolet[0];
    const aika = Math.floor(peli.aika);
    this.$('kello').textContent = `${Math.floor(aika / 60)}:${String(aika % 60).padStart(2, '0')}`;
    const omat = peli.pisteet.filter((q) => q.omistaja === 0 && q.paamaja < 0).length;
    const vihun = peli.pisteet.filter((q) => q.omistaja === 1 && q.paamaja < 0).length;
    this.$('tarvikkeet').textContent = Math.floor(P.tarvikkeet);
    this.$('tulo').textContent = `+${(TALOUS.tulo_perus + TALOUS.tulo_talo * omat).toFixed(1)}/s`;
    this.$('miehet').textContent = peli.sotilaat.filter((s) => s.puoli === 0 && s.tila === 'ok').length;
    if ((this._jAj = (this._jAj || 0) + 1) % 15 === 0) { const nj = this._joutilaat().length; this.$('joutilaat').textContent = nj; this.$('b-joutilaat').classList.toggle('ei', !nj); }
    this.$('tilanne').innerHTML = `<b class="p0">${omat}</b> TALOA <span>/</span> <b class="p1">${vihun}</b> VIHOLLISELLA <span>·</span> TAPPIOT ${P.tappiot} <span>·</span> KAATUNEITA VIHOLLISIA ${P.tapot}`;
    // a card that cannot be used now is dimmed (.ei) but stays clickable: the click is refused with a shake and the reason
    const ei = (b, pois) => { if (b.classList.contains('ei') !== pois) { b.classList.toggle('ei', pois); b.setAttribute('aria-disabled', String(pois)); } };
    for (const b of document.querySelectorAll('[data-osta]')) {
      const r = RYHMAT.find((q) => q.id === b.dataset.osta);
      ei(b, P.tarvikkeet < r.hinta || P.jono.length >= 6);
      const jonossa = P.jono.filter((j) => j.tyyppi === r);
      const ens = P.jono[0] && P.jono[0].tyyppi === r ? P.jono[0] : null;
      b.querySelector('.jo').innerHTML = jonossa.length ? `<i style="width:${ens ? (1 - ens.jaljella / ens.kesto) * 100 : 0}%"></i><span>${jonossa.length}</span>` : '';
    }
    for (const b of document.querySelectorAll('[data-tuki]')) {
      const k = b.dataset.tuki, T = TUKI[k];
      const aj = P.tukiAj[k] || 0;
      ei(b, !peli.hiekka && (P.tarvikkeet < T.hinta || aj > 0));
      const hinta = peli.hiekka ? 'VAPAA' : String(T.hinta), hi = b.querySelector('.hi');
      if (hi.textContent !== hinta) hi.textContent = hinta;
      b.querySelector('.aj').style.height = `${peli.hiekka ? 0 : aj / T.latautuminen * 100}%`;
      const sek = !peli.hiekka && aj > 0 ? `${Math.ceil(aj)} s` : '', se = b.querySelector('.sek');   // seconds left on a charging strike
      if (se.textContent !== sek) se.textContent = sek;
    }
    // the tooltip follows what it describes (seconds, supplies, the squad's state); gone with its element
    if (this._vKohde && !this._vinkki.hidden) this._vinkkiNayta();
    // cards other modules add (ILMA-ASEET) come with a title: ours shows it instead of the browser's late native box
    if ((this._vPyyhi = (this._vPyyhi || 0) + 1) % 10 === 1) for (const el of document.querySelectorAll('#hud .kortti[title], #hud .jchip[title]')) this._titleVinkiksi(el);
    // event feed
    const v = peli.viestit.filter((m) => peli.aika - m.aika < 9).slice(-6);
    const html = v.map((m) => `<div class="v ${m.halytys ? 'h' : m.puoli === 0 ? 'p0' : m.puoli === 1 ? 'p1' : ''}${m.x !== undefined ? ' paikka' : ''}" data-i="${m.id}" style="opacity:${clamp(1.5 - (peli.aika - m.aika) / 6, 0, 1)}">${m.teksti}</div>`).join('');
    if (html !== this._vHtml) { this.$('viestit').innerHTML = html; this._vHtml = html; }
    // incoming strike warning
    const tuleva = peli.varoitukset.find((w) => w.puoli === 1 && w.laji === 'raketit' && peli.aika < w.alku + 1 && peli.aika > w.alku - 3.5);
    this.$('varoitus').hidden = !tuleva;
    if (peli.loppu && this.$('loppu').hidden) {
      // the result card: big result word, one line, the statistics (loppu.js adds them before .lk-napit), two equal
      // buttons on one row. It fades in after 2.2 s; in cinema mode elokuva.css shows it once, on the right.
      const l = peli.loppu, el = this.$('loppu');
      el.hidden = false;
      // The fade is a Web Animation, not a CSS one: a CSS animation restarted whenever the cinema rule (body.elokuva
      // #loppu) stopped applying, so leaving the end film with a key hid the card for another 2.2 s. This one runs once
      // on its own clock. Until it starts the card is visibility: hidden, so its unseen buttons take no clicks (at
      // opacity 0 a battle click on PELAA UUDELLEEN reloaded the page). The end is the underlying value: under the
      // cinema rule (opacity 0 until the film's own fade) the card stays unseen, so nothing flashes. offset: 0 is needed:
      // a lone keyframe would default to offset 1 and become the end state.
      el.animate?.([{ offset: 0, opacity: 0, visibility: 'hidden' }], { duration: 500, delay: 2200, easing: 'ease-out', fill: 'backwards' });
      const ala = peli.puolustus ? `<div class="lk-ala">${peli.puolustus.lopputeksti()}</div>`
        : `<p class="lk-ala">${l.voitto ? 'Asema on vallattu. Peltosaari on teidän.' : 'Beissi on menetetty.'}</p>`;
      el.innerHTML = `<div class="ruutu lk"><div class="lk-tulos ${l.voitto ? 'p0' : 'p1'}">${l.voitto ? 'VOITTO' : 'TAPPIO'}</div>${ala}
        <div class="lk-napit"><button type="button" data-uusinta class="paa">PELAA UUDELLEEN<small>${peli.puolustus ? 'PUOLUSTUS' : uusinta().nimi}</small></button><button type="button" data-alkuun class="toissij">ALKUVALIKKO</button></div></div>`;
      el.querySelector('[data-uusinta]').addEventListener('click', () => { try { sessionStorage.setItem(UUSINTA, JSON.stringify({ ...uusinta(), heti: true, puolustus: !!peli.puolustus })); } catch {} location.reload(); });
      el.querySelector('[data-alkuun]').addEventListener('click', () => location.reload());
    }
  }

  paivita(dt) {
    // cursor ring follows the ground under the mouse while targeting
    if (this.tila && this._hiiri) {
      const p = this._maapiste(this._hiiri.x, this._hiiri.y);
      if (p) { this.kursori.visible = true; this.kursori.position.set(p.talo ? p.hx : p.x, p.talo ? this.kartta.korkeus(p.hx, p.hz) + 0.3 : 0.25, p.talo ? p.hz : p.z); }
    } else this.kursori.visible = false;
    // order markers
    for (let i = this._merkit.length - 1; i >= 0; i--) {
      const m = this._merkit[i];
      m.userData.t += dt;
      const t = m.userData.t / 0.7;
      if (t >= 1) { this.scene.remove(m); m.material.dispose(); this._merkit.splice(i, 1); continue; }
      m.scale.setScalar(0.5 + t * 2.2); m.material.opacity = 1 - t;
    }
    for (const u of this.valitut) if (!u.elossa) { u.valittu = false; this.valitut.delete(u); }
    this._paivitaTagit();
    this._reitit();
    if (this._kompK !== this.rtsk.kierto) { this._kompK = this.rtsk.kierto; this.$('kompassi-neula').style.transform = `rotate(${this.rtsk.kierto}rad)`; }
    this._ajastin -= dt;
    if (this._ajastin <= 0) { this._ajastin = 0.2; this._paivitaPaneelit(); this._paivitaValinta(); this._piirraMinikartta(); this._paivitaOpastus(0.2); }
    else if (this.peli.viestit.some((m) => m.ping && this.peli.aika - m.aika < 5)) this._piirraMinikartta();   // smooth pings
    this._rintAj -= dt;
    if (this._rintAj <= 0) { this._rintAj = 1; this.rintama.paivita(); }
  }
}
