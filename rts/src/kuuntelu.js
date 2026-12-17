// Listening network (idea #18, owned by the sound session): gunfire that the player's troops hear but nobody sees
// becomes a faint "it came from there" mark: sound-wave arcs on the minimap and at the screen edge, a dashed ring when
// the place is on screen. The first hearing is a wide guess; every further shot from the same place narrows it, and the
// mark goes when somebody sees the shooter. A thin layer of its own: two canvases over the game, no HUD changes.
import * as THREE from 'three';

const MX0 = -348, MZ0 = -372, MW = 1140, MH = 748;      // the minimap's window of the world (as in hud.js)
const KANTAMA = { rk: 260, pistooli: 150, kk: 330, tark: 380, sinko: 420, heitin: 480, tykki: 600 };   // how far each is heard, m
const ELINIKA = 8;                                       // s a mark lives after the last shot
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = Math.random;
const _v = new THREE.Vector3();

export class Kuuntelu {
  constructor(aani) {
    this.a = aani; this.lahteet = []; this.kierros = 0;
    this.ruutu = this._kanvas(); this.kartta = this._kanvas();
    this.kartta.width = this.kartta.height = 300;
    const kehys = () => { requestAnimationFrame(kehys); this._piirra(); };
    requestAnimationFrame(kehys);
  }
  _kanvas() {
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'fixed', left: 0, top: 0, pointerEvents: 'none', zIndex: 4 });
    document.body.appendChild(c);
    return c;
  }
  _lahin(lista, x, z, raja, ehto) {
    let paras = null;
    for (const u of lista) {
      if (u.tila === 'kuollut' || !ehto(u)) continue;
      const d = Math.hypot(u.x - x, u.z - z);
      if (d < raja) { raja = d; paras = u; }
    }
    return paras && { u: paras, d: raja };
  }

  /** A shot at (x, z): if an enemy nobody of ours sees fired it and somebody of ours hears it, note where it seemed to come from. */
  laukaus(laji, x, z) {
    const peli = this.a.peli;
    if (!peli) return;
    const kaikki = peli.yksikot();
    const ampuja = this._lahin(kaikki, x, z, 8, () => true);
    if (!ampuja || ampuja.u.puoli === 0 || peli.nakyvissa(ampuja.u)) return;
    const korva = this._lahin(kaikki, x, z, KANTAMA[laji] || 260, (u) => u.puoli === 0);
    if (!korva) return;
    let s = this.lahteet.find((q) => Math.abs(q.x - x) < 30 && Math.abs(q.z - z) < 30);
    if (s) { s.n++; s.sigma = Math.max(7, s.sigma * 0.78); s.x += (x - s.x) * 0.3; s.z += (z - s.z) * 0.3; }
    else {
      if (this.lahteet.length >= 20) this.lahteet.shift();
      s = { x, z, n: 1, sigma: clamp(korva.d * 0.3, 18, 85), harha: R() * 6.283, osuus: 0.3 + 0.7 * R(), raskas: false };
      this.lahteet.push(s);
    }
    // the guess is off by up to the uncertainty, in a direction that stays put while it narrows
    s.ex = s.x + Math.cos(s.harha) * s.sigma * 0.7 * s.osuus; s.ez = s.z + Math.sin(s.harha) * s.sigma * 0.7 * s.osuus;
    s.t = peli.aika; s.isku = performance.now(); s.kx = korva.u.x; s.kz = korva.u.z;
    s.raskas = s.raskas || laji === 'tykki' || laji === 'heitin' || laji === 'sinko';
  }

  _piirra() {
    const a = this.a, peli = a.peli, P = window.PELTOSAARI;
    if (!peli || !P) return;
    const nyt = peli.aika;
    if (this.lahteet.length) {
      this.lahteet = this.lahteet.filter((s) => nyt >= s.t && nyt - s.t < ELINIKA);
      if (++this.kierros % 20 === 0) {                   // seen after all: no need to guess any more
        const viholliset = peli.yksikot().filter((u) => u.puoli !== 0 && u.tila !== 'kuollut' && peli.nakyvissa(u));
        this.lahteet = this.lahteet.filter((s) => !viholliset.some((u) => Math.abs(u.x - s.x) < 25 && Math.abs(u.z - s.z) < 25));
      }
    }
    if (!this.lahteet.length && !this.likainen) return;
    this.likainen = this.lahteet.length > 0;
    const piilossa = a._elokuva || document.body.classList.contains('droonissa');
    this._ruudulle(nyt, piilossa);
    this._kartalle(nyt, P, piilossa);
  }
  _alfa(s, nyt) {
    const valahdys = Math.max(0, 1 - (performance.now() - s.isku) / 450);
    return clamp(1 - (nyt - s.t) / ELINIKA, 0, 1) * (0.3 + 0.1 * Math.min(4, s.n) + 0.3 * valahdys);
  }

  /** The screen: arcs at the edge towards a place off screen, a dashed ring of the guess when it is in view. */
  _ruudulle(nyt, piilossa) {
    const c = this.ruutu, W = innerWidth, H = innerHeight;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    if (piilossa) return;
    const kam = this.a.kamera, cx = W / 2, cy = H / 2;
    const ruudulle = (x, z) => { _v.set(x, 1.5, z).project(kam); const takana = _v.z > 1, k = takana ? -1 : 1; return [cx + k * _v.x * cx, cy - k * _v.y * cy, takana]; };
    for (const s of this.lahteet) {
      const alfa = this._alfa(s, nyt), vari = s.raskas ? '255,128,72' : '255,204,102';
      const [sx, sy, takana] = ruudulle(s.ex, s.ez);
      if (!takana && sx > 50 && sx < W - 50 && sy > 50 && sy < H - 50) {
        const [qx, qy] = ruudulle(s.ex + 10, s.ez), r = clamp(s.sigma * Math.hypot(qx - sx, qy - sy) / 10, 9, 170);
        g.strokeStyle = `rgba(${vari},${alfa})`; g.lineWidth = 1.5; g.setLineDash([5, 6]);
        g.beginPath(); g.ellipse(sx, sy, r, r * 0.62, 0, 0, 6.283); g.stroke(); g.setLineDash([]);
        const aalto = (performance.now() - s.isku) / 700;                 // a ripple when a new shot is heard
        if (aalto < 1) { g.strokeStyle = `rgba(${vari},${alfa * (1 - aalto)})`; g.beginPath(); g.ellipse(sx, sy, r * (0.3 + aalto), r * 0.62 * (0.3 + aalto), 0, 0, 6.283); g.stroke(); }
      } else {
        const kulma = Math.atan2(sy - cy, sx - cx), ux = Math.cos(kulma), uy = Math.sin(kulma);
        const k = Math.min((cx - 24) / Math.abs(ux || 1e-6), (cy - 24) / Math.abs(uy || 1e-6));   // where the ray leaves the screen
        const bx = cx + ux * (k - 46), by = cy + uy * (k - 46), leveys = clamp(Math.atan2(s.sigma, 55), 0.2, 0.95);
        g.lineWidth = s.raskas ? 3 : 2;
        for (let i = 0; i < 3; i++) {
          g.strokeStyle = `rgba(${vari},${alfa * (1 - i * 0.3)})`;
          g.beginPath(); g.arc(bx, by, 26 + i * 9, kulma - leveys, kulma + leveys); g.stroke();
        }
      }
    }
  }

  /** The minimap: the same waves as seen from the unit that heard it, at the guessed distance. */
  _kartalle(nyt, P, piilossa) {
    const mk = document.getElementById('mk-kanvas'), c = this.kartta, g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 300, 300);
    const r = mk?.getBoundingClientRect(), w = P.hud?.mkW, h = P.hud?.mkH;
    if (piilossa || !r || !r.width || !w) { c.style.display = 'none'; return; }
    Object.assign(c.style, { display: '', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    g.translate(150, 150); g.rotate(P.rtsk?.kierto || 0); g.translate(-w / 2, -h / 2);
    const X = (x) => (x - MX0) / MW * w, Z = (z) => (z - MZ0) / MH * h, m = w / MW;
    for (const s of this.lahteet) {
      const d = Math.hypot(s.ex - s.kx, s.ez - s.kz) || 1, kulma = Math.atan2(s.ez - s.kz, s.ex - s.kx), leveys = clamp(Math.atan2(s.sigma, d), 0.12, 0.8);
      const alfa = Math.min(1, this._alfa(s, nyt) * 1.5), vari = s.raskas ? '255,128,72' : '255,204,102';
      g.lineWidth = s.raskas ? 2 : 1.5;
      for (let i = 0; i < 3; i++) {
        const sade = d * m + (i - 1) * 3.5;
        if (sade < 2) continue;
        g.strokeStyle = `rgba(${vari},${alfa * (1 - Math.abs(i - 1) * 0.45)})`;
        g.beginPath(); g.arc(X(s.kx), Z(s.kz), sade, kulma - leveys, kulma + leveys); g.stroke();
      }
    }
  }
}
