// Performance guardian: if the frame rate stays under 40 fps, switch the heavy effects off step by step
// (ambient occlusion -> render resolution and rain streaks -> sun shadows). OHJEET panel: AUTO / TÄYSI / KEVYT.
// It never steps back up by itself in AUTO (that would oscillate); choosing AUTO or TÄYSI again does.
const RAJA = 40, KESTO = 5, AVAIN = 'peltosaari-rts-laatu';
const TASOT = ['täysi', 'varjostus (AO) pois', 'tarkkuus alas ja sadevanat pois', 'auringon varjot pois'];

export class Laatu {
  constructor({ renderer, jalki, aurinko, sade, peli }) {
    Object.assign(this, { renderer, jalki, aurinko, sade, peli });
    this.pr = renderer.getPixelRatio();
    this.varjoVali = 2;   // shadow map every n-th frame
    this.taso = 0; this.hitaita = 0; this.t = 0; this.n = 0; this.odota = 8;   // first seconds: loading and shader warm-up
    let t = 'auto'; try { t = localStorage.getItem(AVAIN) || 'auto'; } catch {}
    this._rakennaValinta();
    this.valitse(t);
  }

  valitse(tapa) {
    this.tapa = ['auto', 'taysi', 'kevyt'].includes(tapa) ? tapa : 'auto';
    try { localStorage.setItem(AVAIN, this.tapa); } catch {}
    this.hitaita = 0; this.odota = 3;
    this.aseta(this.tapa === 'kevyt' ? 3 : 0);
    for (const b of this.rivi.querySelectorAll('button')) b.classList.toggle('on', b.dataset.laatu === this.tapa);
  }

  aseta(taso) {
    const vanha = this.taso;
    this.taso = taso;
    const { renderer, jalki, aurinko, sade } = this;
    // AO is only touched when the level changes it, so the O key stays the player's own
    if (taso >= 1) jalki.aoPaalla = false; else if (vanha >= 1) jalki.aoPaalla = true;
    const pr = taso >= 2 ? Math.min(1, this.pr) : this.pr;
    if (renderer.getPixelRatio() !== pr) { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); jalki.koko(); }
    sade.viivat.geometry.setDrawRange(0, taso >= 2 ? 0 : Infinity);
    aurinko.castShadow = taso < 3;
  }

  /** dt = real seconds of the last frame. */
  paivita(dt) {
    // Sun shadows are redrawn every other frame: that pass is 1.6 M triangles and the game is GPU-bound (measured
    // 17.12.: shadows off 28 -> 21 ms). The map and its matrix are stored together, so a frame-old map still lines up.
    const sm = this.renderer.shadowMap;
    sm.autoUpdate = false;
    this._ruutu = (this._ruutu || 0) + 1;
    if (this._ruutu % this.varjoVali === 0) sm.needsUpdate = true;
    if (this.tapa !== 'auto' || this.taso >= 3 || document.hidden) return;
    if (this.odota > 0) { this.odota -= dt; this.t = 0; this.n = 0; return; }
    this.t += dt; this.n++;
    if (this.t < 1) return;
    this.hitaita = this.n / this.t < RAJA ? this.hitaita + 1 : 0;
    this.t = 0; this.n = 0;
    if (this.hitaita < KESTO) return;
    this.hitaita = 0; this.odota = 3;
    this.aseta(this.taso + 1);
    this.peli.viesti(`Sujuvuus: ${TASOT[this.taso]} (OHJEET → Laatu)`, null);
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
