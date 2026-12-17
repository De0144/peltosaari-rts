// Performance guardian: if the frame rate stays under 40 fps, switch the heavy effects off step by step
// (ambient occlusion -> render resolution and rain streaks -> sun shadows). OHJEET panel: AUTO / TÄYSI / KEVYT.
// It never steps back up by itself in AUTO (that would oscillate); choosing AUTO or TÄYSI again does.
// A step used to freeze the picture for 0.3-1.8 s (measured 17.12., headless): every lit material recompiled for the
// new state. Now (1) the variants are warmed up once at the end of loading (the plain path without AO drawn once, the
// shader set without sun shadows compiled), (2) a step waits until no strike or blast is going on, and (3) the step
// needs a longer run of slow seconds and a longer pause after the previous one.
const RAJA = 40, KESTO = 6, TAUKO = 6, AVAIN = 'peltosaari-rts-laatu';
const TASOT = ['täysi', 'varjostus (AO) pois', 'tarkkuus alas ja sadevanat pois', 'auringon varjot pois'];

export class Laatu {
  constructor({ renderer, jalki, aurinko, sade, peli }) {
    Object.assign(this, { renderer, jalki, aurinko, sade, peli });
    this.pr = renderer.getPixelRatio();
    this.varjoVali = 2;   // shadow map every n-th frame
    this.taso = 0; this.hitaita = 0; this.t = 0; this.n = 0; this.odota = 8;   // first seconds: loading and shader warm-up
    this._lammin = /[?&]eilammitysta/.test(location.search); this._lt = 0; this._rajahdys = -99;   // ?eilammitysta: tests measure without the warm-up
    peli?.rajahdysKuuntelijat?.push(() => { this._rajahdys = peli.aika; });
    let t = 'auto'; try { t = localStorage.getItem(AVAIN) || 'auto'; } catch {}
    this._rakennaValinta();
    this.valitse(t);
  }

  valitse(tapa) {
    this.tapa = ['auto', 'taysi', 'kevyt'].includes(tapa) ? tapa : 'auto';
    try { localStorage.setItem(AVAIN, this.tapa); } catch {}
    this.hitaita = 0; this.odota = TAUKO;
    this.aseta(this.tapa === 'kevyt' ? 3 : 0);
    for (const b of this.rivi.querySelectorAll('button')) b.classList.toggle('on', b.dataset.laatu === this.tapa);
  }

  aseta(taso) {
    const vanha = this.taso;
    this.taso = taso;
    (this.loki ||= []).push([+(this.peli?.aika ?? 0).toFixed(1), taso]);
    const { renderer, jalki, aurinko, sade } = this;
    // AO is only touched when the level changes it, so the O key stays the player's own
    if (taso >= 1) jalki.aoPaalla = false; else if (vanha >= 1) jalki.aoPaalla = true;
    const pr = taso >= 2 ? Math.min(1, this.pr) : this.pr;
    if (renderer.getPixelRatio() !== pr) { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); jalki.koko(); }
    sade.viivat.geometry.setDrawRange(0, taso >= 2 ? 0 : Infinity);
    // sun shadows off without a recompile: the light keeps castShadow (a shadow count change rebuilds every lit
    // material), the map stops being redrawn (paivita) and the shadow is drawn at zero strength
    aurinko.shadow.intensity = taso < 3 ? 1 : 0;
  }

  /** dt = real seconds of the last frame. */
  paivita(dt) {
    // Sun shadows are redrawn every other frame: that pass is 1.6 M triangles and the game is GPU-bound (measured
    // 17.12.: shadows off 28 -> 21 ms). The map and its matrix are stored together, so a frame-old map still lines up.
    const sm = this.renderer.shadowMap;
    sm.autoUpdate = false;
    this._ruutu = (this._ruutu || 0) + 1;
    if (this._ruutu % this.varjoVali === 0 && this.taso < 3) sm.needsUpdate = true;
    // right after loading, before the player has started
    this._lt += dt;
    if (!this._lammin && this._lt > 0.5) { this._lammin = true; this._esilammita(); }
    if (this._askeleet) { this._lammitysAskel(); return; }
    if (this.tapa !== 'auto' || this.taso >= 3 || document.hidden) return;
    if (this.odota > 0) { this.odota -= dt; this.t = 0; this.n = 0; return; }
    this.t += dt; this.n++;
    if (this.t < 1) return;
    this.hitaita = this.n / this.t < RAJA ? this.hitaita + 1 : 0;
    this.t = 0; this.n = 0;
    if (this.hitaita < KESTO) return;
    if (this._kiire()) { this.hitaita = KESTO; return; }   // not in the middle of a strike: the step waits for a lull
    this.hitaita = 0; this.odota = TAUKO;
    this.aseta(this.taso + 1);
    this.peli.viesti(`Sujuvuus: ${TASOT[this.taso]} (OHJEET → Laatu)`, null);
  }

  /** Something worth watching is happening: aircraft or bombs in the air, a missile flying, a blast in the last 4 s. */
  _kiire() {
    const p = this.peli, P = window.PELTOSAARI;
    return !!(p?.iskut?.koneet?.length || p?.iskut?.pommit?.length || P?.ilmatuki?.ohjus?.lennot?.length || (p && p.aika - this._rajahdys < 4));
  }

  /**
   * Walk through the lower levels once while the game is still settling (under the start screen), a few real frames
   * each, then come back: every program and buffer a later step needs is then already made. Real frames are needed:
   * other modules react to the level in their own update (at level 2 two point lights go out, and a changed light
   * count recompiles every lit material - measured 17.12.: levels 2 and 3 made ~30 programs each, 0.3-0.8 s).
   */
  _esilammita() {
    this._paluu = { taso: this.taso, ao: this.jalki?.aoPaalla, loki: this.loki?.slice() };
    this._t0 = performance.now();
    this._askeleet = [1, 1, 1, 2, 2, 2, 3, 3, 3];     // level per frame
  }
  _lammitysAskel() {
    const t = this._askeleet.shift();
    if (t !== undefined) { if (t !== this.taso) this.aseta(t); return; }
    this._askeleet = null;
    const p = this._paluu;
    this.aseta(p.taso); if (this.jalki && p.ao !== undefined) this.jalki.aoPaalla = p.ao; this.loki = p.loki;
    this.esilammitys = Math.round(performance.now() - this._t0);
  }

  _rakennaValinta() {
    const d = document.createElement('div');
    d.id = 'laatu';
    d.innerHTML = `LAATU <button data-laatu="auto">AUTO</button><button data-laatu="taysi">TÄYSI</button><button data-laatu="kevyt">KEVYT</button>
      <span>AUTO karsii raskaita efektejä, jos ruutunopeus jää alle ${RAJA}</span>`;
    d.addEventListener('click', (e) => {
      e.stopPropagation();   // a click elsewhere in the panel closes it
      const b = e.target.closest('[data-laatu]'); if (b) this.valitse(b.dataset.laatu);
    });
    const ruutu = document.querySelector('#ohje .ruutu');
    ruutu.insertBefore(d, ruutu.querySelector(':scope > p.pieni'));
    this.rivi = d;
  }
}
