// End of the battle: statistics on the end screen and a "KOHOKOHDAT" replay. During the game the biggest moments
// on screen (collapses, rocket strikes, destroyed tanks) are recorded as short video clips of the canvas; only the
// five best are kept. Nothing here touches the simulation.
import * as THREE from 'three';
import { IKONIT } from './hud.js';

const KLIPPI = 5200, MAARA = 5;
const aika = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const _v = new THREE.Vector3();

export class Loppu {
  constructor({ peli, tuho, kamera, canvas }) {
    Object.assign(this, { peli, tuho, kamera, canvas });
    this.klipit = [];            // {url, pisteet, otsikko, aika}
    this.nauhuri = null;
    this.ryhmat = new Map();     // squad -> {alku, loppu}
    this.tyyppi = ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp8', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t));
    const romahda = tuho.romahda.bind(tuho);
    tuho.romahda = (t) => {
      const uusi = !t.romahtanut;
      romahda(t);
      if (uusi) this.hetki(t.korkeus + (t.sisalla?.length || 0) * 2, `Sortuma · ${t.nimi || t.id}`, t.x, t.z);
    };
    const rajahda = peli._rajahda.bind(peli);
    peli._rajahda = (laji, x, y, z, ...muut) => {
      rajahda(laji, x, y, z, ...muut);
      if (laji === 'raketti') this.hetki(14, 'Raketti-isku', x, z);
      else if (laji === 'romu' && muut[0] >= 0) this.hetki(17, 'Panssarivaunu tuhoutuu', x, z);
    };
    setInterval(() => this._seuraa(), 500);
  }

  // ------------------------------------------------------------------------------------------ clips
  /** A notable moment at (x, z): record it if it is worth keeping and visible. */
  hetki(pisteet, otsikko, x, z) {
    if (!this.tyyppi || this.nauhuri || this.peli.loppu || document.hidden) return;
    if (this.klipit.length >= MAARA && pisteet <= Math.min(...this.klipit.map((k) => k.pisteet))) return;
    // a moment later: the cinema camera cuts there first, the dust has started to rise
    setTimeout(() => {
      if (this.nauhuri || window.PELTOSAARI?.laatu?.taso >= 2) return;   // a slow machine: no encoding
      const p = _v.set(x, 5, z).project(this.kamera);
      if (p.z > 1 || Math.abs(p.x) > 0.85 || Math.abs(p.y) > 0.85 || this.kamera.position.distanceTo(_v.set(x, 5, z)) > 260) return;
      this._nauhoita({ pisteet, otsikko, aika: this.peli.aika });
    }, 250);
  }

  _nauhoita(tiedot) {
    let virta;
    try {
      virta = this.canvas.captureStream(24);
      const r = new MediaRecorder(virta, { mimeType: this.tyyppi, videoBitsPerSecond: 5e6 });
      const osat = [];
      r.ondataavailable = (e) => { if (e.data.size) osat.push(e.data); };
      r.onstop = () => {
        virta.getTracks().forEach((t) => t.stop());
        this.nauhuri = null;
        if (!osat.length) return;
        this.klipit.push({ ...tiedot, url: URL.createObjectURL(new Blob(osat, { type: r.mimeType })) });
        this.klipit.sort((a, b) => b.pisteet - a.pisteet);
        for (const k of this.klipit.splice(MAARA)) URL.revokeObjectURL(k.url);
      };
      r.start();
      this.nauhuri = r;
      setTimeout(() => { if (r.state !== 'inactive') r.stop(); }, KLIPPI);
    } catch (e) { console.warn('kohokohdan nauhoitus ei onnistu', e); virta?.getTracks().forEach((t) => t.stop()); this.tyyppi = null; }
  }

  // ------------------------------------------------------------------------------------------ statistics
  _seuraa() {
    const { peli } = this;
    for (const r of peli.ryhmat) {
      let s = this.ryhmat.get(r);
      if (!s) this.ryhmat.set(r, s = { alku: peli.aika, loppu: null });
      if (s.loppu === null && !r.elossa.length) s.loppu = peli.aika;
    }
    const ruutu = peli.loppu && document.querySelector('#loppu:not([hidden]) .ruutu');
    if (ruutu && !ruutu.querySelector('.tilastot')) this._taydenna(ruutu);
  }

  _taydenna(ruutu) {
    if (this.nauhuri?.state === 'recording') this.nauhuri.stop();
    const { peli } = this, [a, b] = peli.puolet, loppu = peli.loppu.aika ?? peli.aika;
    const talot = peli.k.taloLista.filter((t) => t.romahtanut).length;
    const sitkeimmat = [...this.ryhmat].filter(([r]) => r.puoli === 0)
      .map(([r, s]) => ({ r, kesto: (s.loppu ?? loppu) - s.alku, elossa: s.loppu === null }))
      .sort((x, y) => (y.elossa - x.elossa) || Math.round(y.kesto) - Math.round(x.kesto) || (y.r.tapot || 0) - (x.r.tapot || 0)).slice(0, 3);
    // a 2 x 2 grid of numbers (ours in our colour, theirs in theirs) and the toughest squads as rows: icon, call sign,
    // type and stars, kills on the right. Own .lk-* classes: elokuva.css styles .tilastot table/h3/p for the old card.
    const meHe = (me, he) => `<b><span class="p0">${me}</span><i>/</i><span class="p1">${he}</span></b>`;
    const d = document.createElement('div');
    d.className = 'tilastot';
    d.innerHTML = `<div class="lk-luvut">
        <div><b>${aika(loppu)}</b><span>Taistelu kesti</span></div>
        <div><b>${talot}</b><span>Sortunutta taloa</span></div>
        <div>${meHe(a.tappiot, b.tappiot)}<span>Kaatuneet me / he</span></div>
        <div>${meHe(peli.pisteet.filter((q) => q.omistaja === 0).length, peli.pisteet.filter((q) => q.omistaja === 1).length)}<span>Taloja me / he</span></div>
      </div>
      <div class="lk-h">SITKEIMMÄT RYHMÄT</div>
      <ol class="lk-ryhmat">${sitkeimmat.map(({ r, kesto, elossa }) => `<li class="${elossa ? '' : 'kaatui'}" title="${r.tyyppi.nimi} · mukana ${aika(kesto)}${elossa ? '' : ' · kaatui'}">
        <span class="ik">${IKONIT[r.tyyppi.kuvake] || ''}</span><b>${r.kutsu || '–'}</b><span>${r.tyyppi.nimi}${r.taso ? ` <i>${'★'.repeat(r.taso)}</i>` : ''}</span><em>${r.tapot || 0} tappoa${elossa ? '' : ' · kaatui'}</em></li>`).join('') || '<li class="tyhja">–</li>'}</ol>
      ${this.klipit.length ? `<button type="button" class="koho">▶ KOHOKOHDAT (${this.klipit.length})</button>` : ''}`;
    ruutu.insertBefore(d, ruutu.querySelector(':scope > .lk-napit'));   // null (no buttons row): at the end
    d.querySelector('.koho')?.addEventListener('click', (e) => { e.stopPropagation(); this.nayta(); });
  }

  // ------------------------------------------------------------------------------------------ replay
  nayta() {
    if (this.el || !this.klipit.length) return;
    const el = document.createElement('div');
    el.id = 'kohokohdat';
    el.innerHTML = '<video muted playsinline></video><h2></h2><p>klikkaa: seuraava · Esc: takaisin</p>';
    document.body.appendChild(el);
    this.el = el;
    const video = el.querySelector('video'), otsikko = el.querySelector('h2');
    const lista = [...this.klipit].sort((x, y) => x.aika - y.aika);   // in the order they happened
    let i = -1;
    const sulje = () => { removeEventListener('keydown', nappain, true); el.remove(); this.el = null; };
    const seuraava = () => {
      if (++i >= lista.length) return sulje();
      const k = lista[i];
      otsikko.textContent = `${aika(k.aika)} · ${k.otsikko}`;
      video.src = k.url; video.playbackRate = 0.85; video.play().catch(() => {});
    };
    const nappain = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') sulje(); else if (!e.repeat) seuraava(); };
    addEventListener('keydown', nappain, true);
    for (const t of ['pointerdown', 'wheel']) el.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'pointerdown') seuraava(); });
    video.addEventListener('ended', seuraava);
    seuraava();
  }
}
