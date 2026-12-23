// UAV mode: the battle seen from a circling drone through a thermal targeting camera, with two weapons:
// five Hellfire missiles and a heavy 30 mm gun whose bursts walk a row of hits across the ground and walls.
// Look (käyttäjä 17.12.: "more black and white feeling, more USA drone Iraq feeling"): a coarse interlaced thermal
// picture, thin white burned-in symbology with the sensor's own abbreviations, MGRS grid, a north arrow, a zoom that
// steps and refocuses, and a tracking gate that locks onto a spot or a man and slews the sensor after it.
import * as THREE from 'three';
import { ohjusMalli } from './ohjus.js';
import { RAJAHTEET } from './saannot.js';
import { vrng as R, clamp, lerp } from './apu.js';

const HELLFIRE = 5, AMMUKSIA = 300, ASEMALLA = 90;      // rockets, 30 mm rounds, game seconds on station
const SARJA = 12, VALI = 0.092, TAUKO = 0.42;           // rounds per burst, s between rounds, s between bursts
// time of flight, s. käyttäjä 17.12.: "There's at least like 3 to 4 second delay before it starts hitting the ground."
const LENTO30 = 3.5, LENTOH = 4.2;
const ZOOMIT = [{ fov: 19, nimi: 'WFOV' }, { fov: 10, nimi: 'MFOV' }, { fov: 5.2, nimi: 'NFOV' }];
const SADE_ET = 205, KORKEUS = 315;                     // orbit radius and height, m (käyttäjä 17.12.: "vielä korkeampaa ja kauempaa")
const LAT0 = 60.73545, LON0 = 24.78625;                 // map origin (Telluskatu)
const KUUMIA = 260;                                     // heated impact spots kept at once
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

const HUD = `
<svg class="dr-risti" viewBox="-100 -100 200 200" width="200" height="200">
  <path d="M-92 0H-20M20 0H92M0 -92V-20M0 20V92" />
  <path class="ohut" d="M-60 -4V4M-40 -3V3M40 -3V3M60 -4V4M-4 -60H4M-3 -40H3M-3 40H3M-4 60H4" />
  <path d="M-13 -8V-13H-8M8 -13H13V-8M13 8V13H8M-8 13H-13V8" />
  <circle r="1.3" />
  <circle class="dr-lataus" r="26" pathLength="100" />
</svg>
<div class="dr-portti" hidden><i></i><i></i><i></i><i></i></div>
<div class="dr-leima"></div>
<div class="dr-kulma vy"></div><div class="dr-kulma oy"></div><div class="dr-kulma va"></div><div class="dr-kulma oa"></div>
<div class="dr-tieto vasen"></div>
<div class="dr-tieto oikea"></div>
<div class="dr-pohjoinen"><svg viewBox="-10 -14 20 28" width="16" height="22"><path d="M0 -12L6 6L0 2L-6 6Z" /></svg><span>N</span></div>
<div class="dr-tila"></div>
<div class="dr-dtg"></div>
<div class="dr-gimbaali"><i></i><span></span></div>
<div class="dr-varoitus" hidden>DANGER CLOSE · OMIA VAIKUTUSALUEELLA</div>
<div class="dr-ala">
  <div class="dr-ase" data-ase="0"><kbd>1</kbd><b>AGM-114</b><span class="dr-panokset"></span></div>
  <div class="dr-ase" data-ase="1"><kbd>2</kbd><b>30MM</b><span class="dr-lkm"></span></div>
  <div class="dr-aika"><i></i></div>
  <div class="dr-ohje">vasen: ammu (30 mm: pidä pohjassa) · <kbd>F</kbd> / keskinappi: lukitse kohde · oikea: vaihda ase · <kbd>Ctrl</kbd>+rulla tai <kbd>Z</kbd>: zoom · <kbd>W A S D</kbd> siirrä · <kbd>T</kbd> WHOT/BHOT · <kbd>Esc</kbd> poistu</div>
</div>`;

/** Military grid reference (MGRS) of a WGS84 point, 5-digit (1 m): what the sensor operator reads out. */
export function mgrs(lat, lon) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), r = Math.PI / 180;
  const vy = Math.floor((lon + 180) / 6) + 1, l0 = ((vy - 1) * 6 - 180 + 3) * r, fi = lat * r, la = lon * r;
  const N = a / Math.sqrt(1 - e2 * Math.sin(fi) ** 2), T = Math.tan(fi) ** 2, C = ep2 * Math.cos(fi) ** 2, A = Math.cos(fi) * (la - l0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * fi - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * fi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * fi) - (35 * e2 ** 3 / 3072) * Math.sin(6 * fi));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  const No = k0 * (M + N * Math.tan(fi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  const kaista = 'CDEFGHJKLMNPQRSTUVWX'[Math.min(19, Math.floor((lat + 80) / 8))], joukko = ((vy - 1) % 6) + 1;
  const sarake = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'][(joukko - 1) % 3][Math.floor(E / 100000) - 1];
  const rivi = 'ABCDEFGHJKLMNPQRSTUV'[(Math.floor(No / 100000) + (joukko % 2 ? 0 : 5)) % 20];
  const d5 = (v) => String(Math.floor(v % 100000)).padStart(5, '0');
  return `${vy}${kaista} ${sarake}${rivi} ${d5(E)} ${d5(No)}`;
}

export class Drooni {
  constructor(X) {
    this.X = X;                       // {P, sirpaleet, lampo}
    this.paalla = false;
    this.ammukset = [];               // rounds and missiles in the air (they fly on after the view is closed)
    this._altaat();
  }

  /** Instanced pools: shells seen in flight, and the spots they heat (white on the thermal picture, embers to the eye). */
  _altaat() {
    const { P } = this.X;
    const hehku = (lisa = {}) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, toneMapped: false, ...lisa,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const levy = new THREE.CircleGeometry(1, 14); levy.rotateX(-Math.PI / 2);
    const n = levy.attributes.position.count, vari = new Float32Array(n * 3);
    vari[0] = vari[1] = vari[2] = 1;                                  // hot in the middle, fading to nothing at the rim
    levy.setAttribute('color', new THREE.BufferAttribute(vari, 3));
    this.kuumat = new THREE.InstancedMesh(levy, hehku({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2 }), KUUMIA);
    this.vanat = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hehku(), 48);
    for (const m of [this.kuumat, this.vanat]) { m.count = 0; m.frustumCulled = false; m.renderOrder = 8; m.setColorAt(0, new THREE.Color()); P.scene.add(m); }
    this.kuumaLista = []; this.kuumaNro = 0;
  }

  _kuuma(x, y, z, n, r, kesto) {
    const i = this.kuumaNro++ % KUUMIA;
    this.kuumaLista[i] = { x: x + (n ? n.x : 0) * 0.08, y: y + (n ? n.y : 1) * 0.08, z: z + (n ? n.z : 0) * 0.08, n: n ? new THREE.Vector3(n.x, n.y, n.z) : null, r, t: 0, kesto };
    this.kuumat.count = Math.min(KUUMIA, Math.max(this.kuumat.count, i + 1));
  }

  _paivitaAltaat(dt) {
    const { P } = this.X;
    let muuttui = false;
    for (let i = 0; i < this.kuumat.count; i++) {
      const k = this.kuumaLista[i];
      if (!k || k.pois) continue;
      k.t += dt; muuttui = true;
      if (k.t >= k.kesto) { k.pois = true; this.kuumat.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; }
      const u = k.t / k.kesto, h = Math.pow(1 - u, 2.2);
      this.kuumat.setMatrixAt(i, _m.compose(_p.set(k.x, k.y, k.z), _q.setFromUnitVectors(_yla, k.n || _yla), _s.setScalar(k.r * (1 + u * 0.6))));
      this.kuumat.setColorAt(i, _c.setRGB(3.4 * h, 1.35 * h, 0.4 * h));
    }
    if (muuttui) { this.kuumat.instanceMatrix.needsUpdate = true; this.kuumat.instanceColor.needsUpdate = true; }
    // shells on their way down: short bright streaks that shrink into the target
    let n = 0;
    for (const q of this.ammukset) {
      if (q.hellfire || n >= 48) continue;
      const u = Math.min(1, q.t / q.T);
      _p.copy(q.suu).lerp(q.p, u);
      const w = Math.max(0.1, P.kamera.position.distanceTo(_p) * 0.0013);
      this.vanat.setMatrixAt(n, _m.compose(_p, _q.setFromUnitVectors(_eteen, q.d), _s.set(w, w, 11 * (1 - u * 0.5))));
      this.vanat.setColorAt(n++, _c.setRGB(3.2, 2.5, 1.5));
    }
    if (n || this.vanat.count) { this.vanat.count = n; this.vanat.instanceMatrix.needsUpdate = true; if (n) this.vanat.instanceColor.needsUpdate = true; }
  }

  aloita() {
    if (this.paalla) return;
    const { P, lampo } = this.X;
    this.paalla = true;
    this.keskus = new THREE.Vector3(P.rtsk.kohde.x, 0, P.rtsk.kohde.z);
    this.kulma = Math.PI / 2 - P.rtsk.kierto;      // same compass direction as the view we came from
    this.hiiri = { x: innerWidth / 2, y: innerHeight / 2 };
    this.risti = { x: innerWidth / 2, y: innerHeight / 2 };
    this.ase = 0; this.zoom = 0; this.fov = 46;
    this.hellfire = HELLFIRE; this.ptr = AMMUKSIA; this.aika = ASEMALLA; this.lataus = 0; this.sarja = 0; this.tauko = 0; this.lopussa = 0;
    this.pohjassa = false; this.napit = new Set(); this.tarina = 0; this._tietoAj = 0; this.tahtays = null;
    this.lukko = null; this._zoomT = 9; this.ruutuja = 0;
    lampo.kytkenta = 1;
    const el = this.el = document.createElement('div');
    el.id = 'drooni'; el.innerHTML = HUD;
    el.classList.toggle('bhot', lampo.musta);   // black-hot is a grey picture: the white symbology gets a darker edge
    document.body.appendChild(el);
    document.body.classList.add('droonissa');
    this._syote(el);
    this._paivitaHud();
    P.peli.aani?.isku?.('drooni_hurina', this.keskus.x, this.keskus.z, { silmukka: true });
  }

  lopeta() {
    if (!this.paalla) return;
    this.paalla = false;
    const { P } = this.X;
    removeEventListener('keydown', this._alas, true); removeEventListener('keyup', this._ylos);
    this.el.remove(); this.el = null;
    document.body.classList.remove('droonissa');
    P.peli.aani?.isku?.('drooni_hurina', this.keskus.x, this.keskus.z, { lopeta: true });
    this.X.drooniPaattyi?.(this.keskus);
  }

  _syote(el) {
    el.addEventListener('pointermove', (e) => { this.hiiri.x = e.clientX; this.hiiri.y = e.clientY; });
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.hiiri.x = e.clientX; this.hiiri.y = e.clientY;
      const ase = e.target.closest?.('[data-ase]');
      if (ase) { this.ase = +ase.dataset.ase; return; }
      if (e.button === 2) { this.ase = 1 - this.ase; return; }
      if (e.button === 1) { this._lukitse(); return; }
      if (e.button === 0) { this.pohjassa = true; if (this.ase === 0) this._laukaiseHellfire(); }
      try { el.setPointerCapture(e.pointerId); } catch {}
    });
    el.addEventListener('pointerup', () => { this.pohjassa = false; });
    el.addEventListener('pointercancel', () => { this.pohjassa = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      // käyttäjä 17.12.: zoom only with Ctrl held (a trackpad pinch arrives as Ctrl + wheel); a plain scroll slews the sensor
      if (!e.ctrlKey) { this._veto = { x: (this._veto?.x || 0) + e.deltaX, y: (this._veto?.y || 0) + e.deltaY }; this.lukko = null; return; }
      this._rulla = (this._rulla || 0) + e.deltaY;
      if (Math.abs(this._rulla) > 40) { this._zoomaa(clamp(this.zoom + (this._rulla < 0 ? 1 : -1), 0, ZOOMIT.length - 1)); this._rulla = 0; }
    }, { passive: false });
    this._alas = (e) => {
      const k = e.code;
      if (k === 'KeyM' || k === 'KeyP' || e.metaKey || e.ctrlKey) return;    // sound, pause, browser shortcuts
      e.preventDefault(); e.stopImmediatePropagation();
      this.napit.add(k);
      if (e.repeat) return;
      if (k === 'Escape' || k === 'Slash') this.lopeta();
      else if (k === 'Digit1') this.ase = 0;
      else if (k === 'Digit2') this.ase = 1;
      else if (k === 'KeyT') { this.X.lampo.musta = !this.X.lampo.musta; this.X.lampo.kytkenta = 0.3; this.el?.classList.toggle('bhot', this.X.lampo.musta); }
      else if (k === 'KeyZ') this._zoomaa((this.zoom + 1) % ZOOMIT.length);
      else if (k === 'KeyF') this._lukitse();
      else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) this.lukko = null;   // slewing by hand breaks the track
      else if (k === 'Space') { this.pohjassa = true; if (this.ase === 0) this._laukaiseHellfire(); }
    };
    this._ylos = (e) => { this.napit.delete(e.code); if (e.code === 'Space') this.pohjassa = false; };
    addEventListener('keydown', this._alas, true); addEventListener('keyup', this._ylos);
  }

  /** The lens steps to the next field of view: the picture jumps at once, blurs, and the focus hunts back. */
  _zoomaa(z) {
    if (z === this.zoom) return;
    this.zoom = z; this._zoomT = 0; this.X.lampo.kytkenta = Math.max(this.X.lampo.kytkenta, 0.12);
  }

  /** Tracking gate: locks the sensor on what is under the reticle (a man or a vehicle within a few metres, else the spot). */
  _lukitse() {
    if (this.lukko) { this.lukko = null; this.X.P.peli.aani?.isku?.('uav_lukko', null, null, { paalla: false }); return; }
    const a = this.tahtays;
    if (!a) return;
    let paras = null, pd = 5;
    for (const u of this.X.P.peli.yksikot()) {
      if (u.talo) continue;
      const d = Math.hypot(u.x - a.x, u.z - a.z);
      if (d < pd) { pd = d; paras = u; }
    }
    this.X.P.peli.aani?.isku?.('uav_lukko', null, null, { paalla: true, mies: !!paras });   // operator's console: a soft telemetry tone
    this.lukko = { x: paras ? paras.x : a.x, y: paras ? (paras.y || 0) + 1 : a.y, z: paras ? paras.z : a.z, u: paras, talo: paras ? null : a.talo, normaali: paras ? null : a.normaali, t: 0, vx: 0, vz: 0 };
  }

  // ------------------------------------------------------------------------------------------ view (real time)
  ajaKameraa(rdt, kamera, rtsk) {
    const { P, lampo } = this.X;
    lampo.kytkenta = Math.max(0, lampo.kytkenta - rdt * 1.7);
    this._zoomT += rdt; this.ruutuja++;
    const zt = this._zoomT;   // blurred at the step, sharp at 0.2 s, a small overshoot of the focus, then sharp
    lampo.sumeus = zt < 0.2 ? 1 - zt / 0.2 : zt < 0.55 ? 0.32 * Math.sin((zt - 0.2) / 0.35 * Math.PI) : 0;
    const L = this.lukko;
    if (L) {   // the gate follows its man; his speed is kept for the gun's lead
      L.t += rdt;
      if (L.u) {
        const nx = L.u.x, nz = L.u.z;
        if (rdt > 0) { const k = 1 - Math.exp(-rdt * 4); L.vx = lerp(L.vx, (nx - L.x) / rdt, k); L.vz = lerp(L.vz, (nz - L.z) / rdt, k); }
        L.x = nx; L.z = nz; L.y = (L.u.y || 0) + 1;
        if (L.u.talo) { L.u = null; L.vx = L.vz = 0; }
      }
      const k = 1 - Math.exp(-rdt * 2.4);   // the sensor slews the target to the middle of the picture
      this.keskus.x = lerp(this.keskus.x, L.x, k); this.keskus.z = lerp(this.keskus.z, L.z, k);
    }
    this.kulma += rdt * 0.022;                                   // the drone circles slowly
    const fov = ZOOMIT[this.zoom].fov;
    this.fov = lerp(this.fov, fov, 1 - Math.exp(-rdt * 45));   // the lens steps, it does not glide
    // pan: keys, and the reticle pushed towards the screen edges
    let ox = 0, oy = 0;
    const n = this.napit;
    if (n.has('KeyA') || n.has('ArrowLeft')) ox -= 1;
    if (n.has('KeyD') || n.has('ArrowRight')) ox += 1;
    if (n.has('KeyW') || n.has('ArrowUp')) oy -= 1;
    if (n.has('KeyS') || n.has('ArrowDown')) oy += 1;
    const reuna = (v, koko) => { const t = v / koko * 2 - 1; return Math.abs(t) > 0.72 ? Math.sign(t) * (Math.abs(t) - 0.72) / 0.28 : 0; };
    if (!L) { ox += reuna(this.hiiri.x, innerWidth) * 0.7; oy += reuna(this.hiiri.y, innerHeight) * 0.7; }
    const vauhti = 62 * (this.fov / 19) * rdt * (n.has('ShiftLeft') || n.has('ShiftRight') ? 2.2 : 1);
    if (this._veto && rdt > 0) { const m = 0.25 / (62 * rdt); ox += this._veto.x * m; oy += this._veto.y * m; this._veto = null; }   // ~0.25 m per pixel scrolled at WFOV
    const c = Math.cos(this.kulma), s = Math.sin(this.kulma);    // camera sits at (c, s) from the centre
    this.keskus.x = clamp(this.keskus.x + (s * ox + c * oy) * vauhti, -330, 770);
    this.keskus.z = clamp(this.keskus.z + (-c * ox + s * oy) * vauhti, -350, 360);
    this.tarina = Math.max(0, this.tarina - rdt * 3.5);
    const h = this.tarina * 0.35 * (this.fov / 19), t = performance.now() / 1000;
    kamera.position.set(this.keskus.x + c * SADE_ET + Math.sin(t * 1.7) * 0.25, KORKEUS + Math.sin(t * 1.1) * 0.3, this.keskus.z + s * SADE_ET);
    kamera.lookAt(this.keskus.x + Math.sin(t * 47) * h, 3, this.keskus.z + Math.cos(t * 39) * h);
    kamera.fov = this.fov; kamera.near = 4; kamera.far = 2600; kamera.updateProjectionMatrix(); kamera.updateMatrixWorld();
    let tx = this.hiiri.x, ty = this.hiiri.y;
    if (L) { _v.set(L.x, L.y, L.z).project(kamera); tx = (_v.x + 1) / 2 * innerWidth; ty = (1 - _v.y) / 2 * innerHeight; }
    const rk = 1 - Math.exp(-rdt * (L ? 30 : 18));
    this.risti.x = lerp(this.risti.x, tx, rk); this.risti.y = lerp(this.risti.y, ty, rk);
    this.tahtays = L ? { x: L.x, y: L.y, z: L.z, talo: L.talo, normaali: L.normaali, u: L.u } : this._osoite(kamera, this.risti.x, this.risti.y);
    rtsk.kohde.set(this.tahtays.x, 0, this.tahtays.z);
    rtsk.varjo.x = this.keskus.x; rtsk.varjo.z = this.keskus.z; rtsk.varjo.sade = clamp(this.fov * 5.5, 60, 190);
    rtsk.sumuEtaisyys = 900;
    this._paivitaHud(rdt, kamera);
  }

  /** What the reticle points at: a wall, roof or prop, else the ground. */
  _osoite(kamera, sx, sy) {
    _v.set(sx / innerWidth * 2 - 1, 1 - sy / innerHeight * 2, 0.5).unproject(kamera).sub(kamera.position).normalize();
    const o = kamera.position, k = this.X.P.kartta;
    const h = k.osuma(o.x, o.y, o.z, o.x + _v.x * 700, o.y + _v.y * 700, o.z + _v.z * 700);
    if (h) return { x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: h.talo, normaali: h.normaali };
    const t = _v.y < -0.01 ? -o.y / _v.y : 400;
    return { x: o.x + _v.x * t, y: 0, z: o.z + _v.z * t, talo: null, normaali: null };
  }

  _paivitaHud(rdt = 0, kamera = null) {
    const el = this.el;
    if (!el) return;
    const risti = el.querySelector('.dr-risti');
    risti.style.transform = `translate(${this.risti.x - 100}px, ${this.risti.y - 100}px)`;
    const lataus = this.ase === 0 ? 1 - clamp(this.lataus / 0.8, 0, 1) : 1;
    const rengas = risti.querySelector('.dr-lataus');
    rengas.style.strokeDasharray = `${lataus * 100} 100`;
    rengas.style.opacity = lataus < 1 ? 0.9 : 0;
    const portti = el.querySelector('.dr-portti'), L = this.lukko;
    portti.hidden = !L;
    if (L && kamera) {   // the gate: about 8 m across on the ground, pulling in when it acquires
      const leveys = clamp(8 / (kamera.position.distanceTo(_w.set(L.x, L.y, L.z)) * Math.tan(this.fov * Math.PI / 360)) * innerHeight / 2, 26, 140) * (1 + 1.4 * Math.max(0, 1 - L.t / 0.22));
      portti.style.transform = `translate(${this.risti.x - leveys / 2}px, ${this.risti.y - leveys / 2}px)`;
      portti.style.width = portti.style.height = `${leveys}px`;
    }
    if (!this.tahtays || !kamera || (this._tietoAj -= rdt) > 0) return;
    this._tietoAj = 0.08;
    const { P } = this.X, a = this.tahtays;
    const et = Math.round(kamera.position.distanceTo(_w.set(a.x, a.y, a.z)));
    const lat = LAT0 - a.z / 111320, lon = LON0 + a.x / (111320 * Math.cos(LAT0 * Math.PI / 180));
    const suunta = ((Math.atan2(-Math.cos(this.kulma), Math.sin(this.kulma)) * 180 / Math.PI) + 360) % 360;
    const alas = Math.atan2(kamera.position.y - a.y, Math.hypot(kamera.position.x - a.x, kamera.position.z - a.z)) * 180 / Math.PI;
    const laser = this.ammukset.some((q) => q.hellfire && q.lukko && q.lukko === L);
    const tuleva = this.ammukset.filter((q) => q.hellfire).map((q) => q.T - q.t);
    const nyt = new Date(), kk = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][nyt.getUTCMonth()], kaksi = (v) => String(v).padStart(2, '0');
    const kolme = (v) => String(Math.round(v) % 360).padStart(3, '0');
    el.querySelector('.vasen').innerHTML = `MQ-9 PELTO-1<br>IR ${this.X.lampo.musta ? 'BHOT' : 'WHOT'} ${ZOOMIT[this.zoom].nimi} ${ZOOMIT[this.zoom].fov.toFixed(1)}°<br>ALT ${Math.round(KORKEUS * 3.281)} FT AGL<br>HDG ${kolme(suunta + 90)}  TAS 72 KT`;
    el.querySelector('.oikea').innerHTML = `TGT ${mgrs(lat, lon)}<br>${lat.toFixed(5)}N ${lon.toFixed(5)}E<br>SLR ${et} M · LRF ${laser || L ? 'ON' : 'SAFE'}<br>${tuleva.length ? `<b>TOF ${Math.max(0, Math.min(...tuleva)).toFixed(1)} S</b>` : '&nbsp;'}`;
    el.querySelector('.dr-dtg').textContent = `${kaksi(nyt.getUTCDate())}${kk}${String(nyt.getUTCFullYear()).slice(2)} ${kaksi(nyt.getUTCHours())}${kaksi(nyt.getUTCMinutes())}${kaksi(nyt.getUTCSeconds())}Z  FR ${String(this.ruutuja % 100000).padStart(5, '0')}`;
    el.querySelector('.dr-tila').innerHTML = L ? `${L.u ? 'TRK TGT' : 'TRK PT'}${laser ? ' · <b>LSR</b>' : ''}` : 'SLEW';
    el.querySelector('.dr-pohjoinen').style.transform = `translateX(-50%) rotate(${-suunta}deg)`;
    const g = el.querySelector('.dr-gimbaali');   // sensor position: azimuth off the nose (the drone circles, camera to the left) and depression
    g.querySelector('i').style.transform = `translate(${(-90 + 180) / 360 * 56 - 2}px, ${alas / 90 * 34 - 2}px)`;
    g.querySelector('span').textContent = `AZ 270 EL -${alas.toFixed(1)}`;
    // the stamp next to the reticle
    const leima = el.querySelector('.dr-leima');
    leima.style.transform = `translate(${this.risti.x + 30}px, ${this.risti.y + 22}px)`;
    leima.textContent = `${et} M`;
    el.querySelector('.dr-panokset').innerHTML = Array.from({ length: HELLFIRE }, (_, i) => `<i class="${i < this.hellfire ? 'on' : ''}"></i>`).join('');
    el.querySelector('.dr-lkm').textContent = this.ptr;
    el.querySelectorAll('.dr-ase').forEach((q) => q.classList.toggle('valittu', +q.dataset.ase === this.ase));
    el.querySelector('.dr-aika i').style.width = `${clamp(this.aika / ASEMALLA, 0, 1) * 100}%`;
    const sade = this.ase === 0 ? RAJAHTEET.hellfire.sade : RAJAHTEET.tykki30.sade + 2;
    el.querySelector('.dr-varoitus').hidden = !P.peli.yksikot().some((u) => u.puoli === 0 && u.elossa && Math.hypot((u.talo?.x ?? u.x) - a.x, (u.talo?.z ?? u.z) - a.z) < sade);
  }

  // ------------------------------------------------------------------------------------------ weapons (game time)
  _suu() {   // where rounds leave the drone: just under the camera, so they enter the picture from below
    const { P } = this.X, k = P.kamera;
    return new THREE.Vector3(0, -0.55, -1).applyMatrix4(_m.makeRotationFromQuaternion(k.quaternion)).multiplyScalar(26).add(k.position);
  }

  _laukaiseHellfire() {
    if (!this.paalla || this.hellfire <= 0 || this.lataus > 0 || !this.tahtays) return;
    const { P } = this.X, a = this.tahtays;
    this.hellfire--; this.lataus = 0.8; this.tarina = Math.max(this.tarina, 0.6);
    const malli = ohjusMalli(); malli.scale.setScalar(0.4); P.scene.add(malli);
    const alku = this._suu(), loppu = new THREE.Vector3(a.x, a.y, a.z);
    const keski = alku.clone().lerp(loppu, 0.55); keski.y += 30;
    const rata = new THREE.QuadraticBezierCurve3(alku, keski, loppu);
    malli.position.copy(alku);
    this.ammukset.push({ hellfire: true, rata, t: 0, T: LENTOH, malli, p: alku.clone(), matka: 0, lukko: this.lukko });
    // heard in the operator's room, not at the target (the old launch sound until the sound module has this one)
    if (!P.peli.aani?.isku?.('hellfire_laukaisu', null, null, { lento: LENTOH, laser: !!this.lukko })) P.peli.aani?.isku?.('ohjus_laukaisu', loppu.x, loppu.z);
  }

  _ammu30() {
    const { P } = this.X, a = this.tahtays;
    if (!a) return;
    const i = this.sarja % SARJA;
    this.ptr--;
    // the burst walks along the line of fire, with scatter
    const L = this.lukko, ex = L ? L.vx * LENTO30 : 0, ez = L ? L.vz * LENTO30 : 0;   // tracking a man: the fire control leads him
    const k = P.kamera.position, dx = a.x + ex - k.x, dz = a.z + ez - k.z, l = Math.hypot(dx, dz) || 1;
    const jono = (i - SARJA / 2) * 1.15 + (R() - 0.5) * 0.9, sivu = (R() - 0.5) * 1.7;   // a row of hits some 14 m long
    const kohta = new THREE.Vector3(a.x + ex + dx / l * jono - dz / l * sivu, a.u ? 0.5 : a.y, a.z + ez + dz / l * jono + dx / l * sivu);
    const suu = this._suu();
    const suunta = kohta.clone().sub(suu).normalize();
    const loppu = kohta.clone().addScaledVector(suunta, 7);      // flies on past the aim point until it hits
    const osuma = P.kartta.osuma(suu.x, suu.y, suu.z, loppu.x, loppu.y, loppu.z);
    let p, talo = null, n = null;
    if (osuma) { p = osuma.piste; talo = osuma.talo; n = osuma.normaali; }
    else { const s = suunta.y < -0.01 ? (P.navi.nousu(kohta.x, kohta.z) - suu.y) / suunta.y : suu.distanceTo(kohta); p = suu.clone().addScaledVector(suunta, s); }
    this.ammukset.push({ t: 0, T: LENTO30, p, talo, n, d: suunta, suu, eka: i === 0, alku: P.peli.aika });
    this.tarina = Math.min(1, this.tarina + 0.22);
    if (i === 0) P.peli.aani?.isku?.('jarea_tykki', k.x, k.z, { laukauksia: SARJA, voima: 0.3 });   // the gun itself is far away and faint; the hits are what you hear
  }

  paivita(dt) {
    if (dt <= 0) return;
    const { P } = this.X, ef = P.ef;
    if (this.paalla) {
      this.lataus = Math.max(0, this.lataus - dt);
      this.tauko -= dt;
      // gun: a started burst always finishes, a held trigger starts the next one
      if (this.ase === 1 && this.ptr > 0 && this.tauko <= 0 && (this.pohjassa || this.sarja % SARJA)) {
        this._ammu30();
        this.sarja++;
        this.tauko = this.sarja % SARJA ? VALI : TAUKO;
        this.tauko = Math.max(this.tauko, 0.001);
      }
      this.aika -= dt;
      if (this.hellfire <= 0 && this.ptr <= 0 && !this.ammukset.length) this.lopussa += dt;
      if (this.aika <= 0 || this.lopussa > 3 || P.peli.loppu) this.lopeta();
      else {   // reconnaissance: what the sensor sees, the side sees
        for (const u of P.peli.yksikot()) if (u.puoli === 1 && u.tila !== 'kuollut' && !u.talo && Math.hypot(u.x - this.keskus.x, u.z - this.keskus.z) < 140) u.nahty[0] = P.peli.aika;
      }
    }
    for (let i = this.ammukset.length - 1; i >= 0; i--) {
      const q = this.ammukset[i];
      q.t += dt;
      if (q.hellfire) {
        const s = Math.min(1, q.t / q.T), ennen = q.p;
        if (q.lukko && q.lukko === this.lukko && s < 0.92) q.rata.v2.set(q.lukko.x, q.lukko.u ? (q.lukko.u.y || 0) + 0.6 : q.lukko.y, q.lukko.z);   // rides the laser spot
        q.p = q.rata.getPoint(s * (0.45 + 0.55 * s));
        q.malli.position.copy(q.p);
        q.malli.lookAt(_v.copy(q.p).multiplyScalar(2).sub(ennen));
        const matka = ennen.distanceTo(q.p);
        q.matka += matka;
        while (q.matka > 0.6) {
          q.matka -= 0.6;
          const f = 1 - q.matka / Math.max(matka, 1e-3), x = lerp(ennen.x, q.p.x, f), y = lerp(ennen.y, q.p.y, f), z = lerp(ennen.z, q.p.z, f);
          ef.savu.lisaa({ x, y, z, vy: 0.2, vastus: 1, elin: 2.4 + R() * 2, k0: 0.6, k1: 1.2, a: 0.16, hav: 0.2, c0: [0.86, 0.84, 0.8], c1: [0.6, 0.6, 0.6], tuuli: 0.5 });   // a low-smoke motor: a faint thread
        }
        ef.tuli.lisaa({ x: q.p.x, y: q.p.y, z: q.p.z, elin: 0.05, k0: 1.5, a: 1, c0: [1, 0.86, 0.55] });
        const osuma = s > 0.4 ? P.kartta.osuma(ennen.x, ennen.y, ennen.z, q.p.x, q.p.y, q.p.z) : null;
        if (osuma || s >= 1) { this.ammukset.splice(i, 1); P.scene.remove(q.malli); this._osuHellfire(q, osuma, q.p.clone().sub(ennen).normalize()); }
      } else if (q.t >= q.T) {
        this.ammukset.splice(i, 1);
        this._osu30(q);
      }
    }
    this._paivitaAltaat(dt);
  }

  _osuHellfire(q, osuma, d) {
    const { P, sirpaleet } = this.X, { ef, peli, kartta } = P;
    const p = osuma ? osuma.piste : q.rata.v2.clone();
    const talo = osuma?.talo && !osuma.talo.romahtanut ? osuma.talo : null;
    const n = osuma?.normaali?.clone() || new THREE.Vector3(0, 1, 0);
    if (n.dot(d) > 0) n.negate();
    peli.aani?.isku?.('ohjus_osuma', p.x, p.z);
    peli._rajahda('hellfire', p.x, p.y, p.z, 0, talo, talo ? n : null);
    this.tarina = 1;
    if (this.paalla) this.X.lampo.haikaisy = 1;                        // the sensor saturates, then the gain recovers
    this._kuuma(p.x, p.y, p.z, talo ? n : null, 6.5, 18);
    const ohjus = P.ilmatuki?.ohjus;
    if (ohjus) { ohjus._savupatsas(p, n, 0.75); if (talo) ohjus._ikkunat(talo, p, n, 7); }
    const keskus = p.clone().addScaledVector(n, 0.7), heijastus = d.clone().reflect(n);
    const sivu = d.clone().addScaledVector(n, -d.dot(n)).normalize();
    const vari = talo ? talo.vari : [0.34, 0.28, 0.2];
    // a warhead reads as a big white bloom that cools slowly on the thermal picture
    ef.tuli.lisaa({ x: p.x + n.x, y: p.y + 1, z: p.z + n.z, elin: 0.22, k0: 9, k1: 15, a: 1, hav: 0.3, c0: [1, 0.95, 0.8] });
    for (let i = 0; i < 9; i++) {
      const a = R() * 6.283, v = 2 + R() * 7;
      ef.tuli.lisaa({ x: p.x + n.x * 0.8, y: p.y + 0.6, z: p.z + n.z * 0.8, vx: Math.cos(a) * v + n.x * 4, vy: 1 + R() * 6, vz: Math.sin(a) * v + n.z * 4, vastus: 3, elin: 0.5 + R() * 0.9, k0: 2.2, k1: 4.5, a: 0.9, hav: 0.2, c0: [1, 0.7, 0.3], c1: [0.8, 0.25, 0.05] });
    }
    sirpaleet.kartio({ keskus, akseli: n.clone().add(heijastus).addScaledVector(_v.set(0, 1, 0), 0.35), leveys: 0.8, n: 70, v0: 7, v1: 22, koko0: 0.08, koko1: 0.6, vari, vana: 0.2, kuuma: 0.45 });
    sirpaleet.kartio({ keskus, akseli: sivu.addScaledVector(n, 0.5), leveys: 0.35, n: 60, v0: 13, v1: 32, koko0: 0.07, koko1: 0.5, vari, vana: 0.3, kuuma: 0.6 });
    sirpaleet.kartio({ keskus, akseli: n.clone().addScaledVector(_v.set(0, 1, 0), 0.9), leveys: 0.9, n: 12, v0: 10, v1: 24, koko0: 0.2, koko1: 0.55, vari: [0.12, 0.1, 0.08], vana: 0, kuuma: 1, palo: true });   // burning lumps: white arcs on the thermal picture
    ef.noki.lisaa(p.x + n.x * 1.5, p.z + n.z * 1.5, 7 + R() * 3);
    if (talo) ef.lahde({ laji: 'palo', x: p.x + n.x * 0.3, y: Math.max(0.4, Math.min(p.y - 0.6, kartta.lattia(talo, p.x, p.z) + 0.2)), z: p.z + n.z * 0.3, sade: 1.6, teho: 0.7, kesto: 14 + R() * 12 });
  }

  /** One 30 mm shell: the game's damage rules with this module's own small, sharp impact effect. */
  _osu30(q) {
    const { P } = this.X, { ef, peli } = P;
    const p = q.p, talo = q.talo && !q.talo.romahtanut ? q.talo : null;
    if (q.eka) this.viimeisinViive = peli.aika - q.alku;   // shot to first impact, game seconds (for tests)
    // a light blast (the game's own effect skipped): damage, civilians and gore go through peli's blast listeners as usual
    this._pamahdus(p.x, p.y, p.z, talo ? 'talo' : P.kartta.pinta(p.x, p.z), talo ? q.n : null, talo?.vari, q.d, talo?.pinta);
    peli._rajahda('tykki30', p.x, p.y, p.z, 0, talo, talo ? q.n : null, null, null, true);
  }

  _pamahdus(x, y, z, pinta, n, vari, d, seina) {
    const { P, sirpaleet } = this.X, ef = P.ef;
    const talossa = pinta === 'talo' && n;
    const nx = talossa ? n.x : 0, ny = talossa ? n.y : 1, nz = talossa ? n.z : 0;
    const c = talossa ? (vari || [0.6, 0.58, 0.55]) : pinta === 'asfaltti' || pinta === 'kiveys' ? [0.5, 0.48, 0.44] : [0.45, 0.37, 0.27];
    // flash
    ef.tuli.lisaa({ x: x + nx * 0.3, y: y + 0.5, z: z + nz * 0.3, elin: 0.09, k0: 3.6 + R() * 1.6, k1: 4.5, a: 1, hav: 0.3, c0: [1, 0.93, 0.75] });
    ef.tuli.lisaa({ x, y: y + 0.4, z, elin: 0.28, k0: 1.4, k1: 2.2, a: 0.9, hav: 0.2, c0: [1, 0.6, 0.2], c1: [0.9, 0.25, 0.05] });
    // dust spout along the surface normal
    for (let i = 0; i < 7; i++) {
      const v = 3 + R() * 11;
      ef.savu.lisaa({ x: x + nx * 0.3, y: y + 0.25, z: z + nz * 0.3, vx: nx * v + (R() - 0.5) * 3, vy: ny * v + (talossa ? R() * 2 : 0), vz: nz * v + (R() - 0.5) * 3, vastus: 2.8, nousu: -0.5,
        elin: 2.6 + R() * 3.4, k0: 0.4, k1: 2 + R() * 2, a: 0.7, hav: 0.3, c0: c, c1: [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85], maa: true, tuuli: 0.5 });
    }
    for (let i = 0; i < 5; i++) {   // skirt of dust
      const a = R() * 6.283, v = 5 + R() * 6;
      ef.savu.lisaa({ x, y: y + 0.2, z, vx: Math.cos(a) * v + nx * 2, vy: 0.3, vz: Math.sin(a) * v + nz * 2, vastus: 3.5, elin: 1.2 + R(), k0: 0.3, k1: 1.7, a: 0.45, hav: 0.3, c0: c, maa: !talossa });
    }
    for (let i = 0; i < 9; i++) {   // sparks, skipping onwards
      const v = 8 + R() * 22;
      ef.tuli.lisaa({ x, y: y + 0.2, z, vx: (nx + d.x * 0.8 + (R() - 0.5) * 1.4) * v, vy: (ny * 0.8 + R() * 0.5) * v, vz: (nz + d.z * 0.8 + (R() - 0.5) * 1.4) * v,
        nousu: -9.8, vastus: 1.3, elin: 0.2 + R() * 0.45, k0: 0.17, k1: 0.05, a: 1, hav: 0.5, c0: [1, 0.85, 0.55], c1: [1, 0.4, 0.1], tuuli: 0 });
    }
    sirpaleet.kartio({ keskus: { x: x + nx * 0.4, y: y + 0.3, z: z + nz * 0.4 }, akseli: _v.set(nx + d.x * 0.45, ny + 0.2, nz + d.z * 0.45), leveys: 0.7, n: 6, v0: 6, v1: 20, koko0: 0.06, koko1: 0.32, vari: c, vana: 0, kuuma: 0.5, hajakeskus: 0.3 });
    if (!talossa && y < 1.2) ef.kraatterit.lisaa(x, z, 1.3 + R() * 0.8);
    this._kuuma(x, y, z, talossa ? n : null, 1.2 + R() * 0.6, 5 + R() * 5);
    ef.salamat.push({ x, y: y + 0.5, z, t: 0, kesto: 0.06, voima: 0.07 });
    ef.tarisee = Math.min(2.5, ef.tarisee + 0.1);
    if ((this._pamahdukset = (this._pamahdukset || 0) + 1) % 2) ef.valo(x, y, z, 1400, 0.12);
    ef.aani?.rajahdys?.(x, z, 0.32, talossa ? 'talo' : pinta, 'tykki30', talossa ? seina : undefined);   // the wall's material: 'tiili' | 'pelti' | 'betoni'
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _yla = new THREE.Vector3(0, 1, 0), _eteen = new THREE.Vector3(0, 0, 1);
