// RTS camera, rebuilt after "kameran liikkuminen on pure garbage" (käyttäjä 16.12.2026):
// - grab panning: the ground point under the cursor stays under the cursor (middle mouse, or Space + left mouse)
// - trackpad (käyttäjä 18.12.: "touchbard on vaan liikkumiseen control pohjassa se pyörii ja vaikka shifti pohjassa se
//   zoomaa"): two-finger swipe ONLY moves the map; Ctrl + swipe rotates; Shift + swipe zooms towards the cursor; a pinch
//   zooms too. A pinch arrives as a wheel event with ctrlKey although Ctrl is not down, so the real Control key is
//   tracked from keydown/keyup and pointer events. The mouse wheel follows the same rules (plain = move, Ctrl = turn,
//   Shift = zoom). Seen from above the lens height never depends on where it is: it used to rise over every roof when
//   zoomed in, which looked like zooming while panning; now it keeps one floor above the tallest building
// - WASD / arrows / screen edges pan with smooth acceleration, speed scales with zoom; Shift = faster
// - Q / E rotate while held, Ctrl + middle drag rotates and tilts
// - Alt (Option) + two-finger swipe on the trackpad, Alt + mouse wheel or Alt + left drag: rotate (endless 360°) and
//   tilt; the on-screen compass (hud) drives `ohjaus` and `pohjoinen()`  (käyttäjä 16.12.: "kääntää kameraa
//   vaakatasossa sekä 360 pyöritellä")
// - explosion shake is a smooth low-frequency wobble, not per-frame jitter
// - the tilt goes almost down to street level (käyttäjä 16.12.: "enemmän vaakataasoon kameramahdollisuutta", "haluan
//   vaihdella kuvaa vaakatasoon aina millon haluan"). Low down (`matala` 0…1) the camera flies like a low drone: the
//   look point is at eye height, the lens is wider, panning slows to street speed, and a building in the way is flown
//   over in one smooth rise (looked ahead along the camera's own path) instead of a snap
import * as THREE from 'three';
import { clamp, lerp } from './apu.js';

const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
export const KALL_MIN = 0.03, KALL_MAX = 1.35;   // radians above the horizon
const pehmea = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Critically damped follow (no overshoot, no single-frame jump): tila = {v}. */
function seuraa(nyt, tavoite, tila, aika, dt) {
  const w = 2 / aika, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ero = nyt - tavoite, apu = (tila.v + w * ero) * dt;
  tila.v = (tila.v - w * apu) * e;
  return tavoite + (ero + apu) * e;
}

export class RtsKamera {
  constructor(kamera, dom) {
    this.k = kamera; this.dom = dom;
    this.kohde = new THREE.Vector3(350, 0, -95);
    this.etaisyys = 170; this.etTavoite = 170;
    this.kierto = Math.PI / 2; this.kiTavoite = this.kierto;   // camera east of the target, looking west at the enemy
    this.kallistus = 0.95; this.kaTavoite = 0.95;
    this.nopeus = new THREE.Vector2();
    this.napit = new Set();
    this.hiiri = { x: innerWidth / 2, y: innerHeight / 2, sisalla: false, reunaAika: 0 };
    this.tartunta = null;       // grab pan: ground point that must stay under the cursor
    this.kiertoRaahaus = null;
    this.ohjaus = { kierto: 0, kallistus: 0 };   // held compass buttons: -1 / 0 / +1
    this.vapaa = 0;             // seconds since the last user camera input (for tests)
    this.rajat = { x0: -330, x1: 770, z0: -350, z1: 360 };
    this.aika = 0;
    this.kartta = null;         // buildings for the low-angle collision (main.js sets it)
    this.matala = 0;            // 0 = normal RTS view, 1 = street level
    this.sumuEtaisyys = this.etaisyys;   // haze and the sun's shadow box follow these instead of the plain zoom
    this.varjo = { x: this.kohde.x, z: this.kohde.z, sade: 160 };
    this.matka = this.etaisyys;          // lens to look point, metres (shorter than the zoom when low)
    this._este = 0; this._esteV = { v: 0 }; this._ed = null; this._liuku = null;
    this._veto = 1; this._vetoV = { v: 0 }; this._lv = { vx: 0, vz: 0, w: 0 };

    addEventListener('keydown', (e) => {
      if (e.key === 'Control') this._ctrl = true;   // the real key: tells Ctrl + swipe from a pinch
      if (e.target.tagName === 'INPUT') return;
      // Ctrl/Cmd shortcuts (Ctrl+A select all, Cmd+…) must not pan the camera or leave a key stuck down
      if (e.ctrlKey || e.metaKey) return;
      // Tab: overhead <-> street level (in the menus and the film Tab keeps its own meaning)
      if (e.code === 'Tab' && !document.body.classList.contains('elokuva') && document.getElementById('aloitus')?.hidden !== false) {
        e.preventDefault(); if (!e.repeat) this.katutaso(); return;
      }
      this.napit.add(e.code);
    });
    addEventListener('keyup', (e) => { this.napit.delete(e.code); if (e.key === 'Control') this._ctrl = false; });
    addEventListener('blur', () => { this.napit.clear(); this.tartunta = null; this._ctrl = false; });

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      const ohjauslevy = this._ohjauslevy(e), nyt = performance.now();
      // one mouse notch is about 120 px whatever unit the browser reports it in (Firefox: lines)
      const yks = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1, dx = e.deltaX * yks, dy = e.deltaY * yks;
      const paa = Math.abs(dy) >= Math.abs(dx) ? dy : dx;   // Shift turns a vertical swipe into deltaX on macOS
      if (e.ctrlKey && !this._ctrl) {                                                         // pinch
        if (nyt - (this._siirto || -1e9) < 250) return;   // a pinch flicker in the middle of a swipe must not zoom
        if (!ohjauslevy) this._zoomaa(Math.exp(Math.sign(dy) * Math.min(Math.abs(dy), 120) * 0.0016), e.clientX, e.clientY);
        else this._zoomaa(Math.exp(clamp(dy * 0.012, -0.3, 0.3)), e.clientX, e.clientY);
      } else if (e.altKey) {                                                                         // Alt: rotate and tilt
        const nopea = e.shiftKey ? 2 : 1;
        if (ohjauslevy) { this.kiTavoite -= e.deltaX * 0.006 * nopea; this.kaTavoite = clamp(this.kaTavoite + e.deltaY * 0.004 * nopea, KALL_MIN, KALL_MAX); }
        else this.kiTavoite += Math.sign(e.deltaY || e.deltaX) * 0.22 * nopea;                  // mouse wheel: steps
        this.vapaa = 0;
      } else if (e.ctrlKey) {                                                                 // Ctrl: rotate
        if (ohjauslevy) this.kiTavoite -= paa * 0.006; else this.kiTavoite += Math.sign(paa) * 0.22;
        this.vapaa = 0;
      } else if (e.shiftKey || e.metaKey) {                                                   // Shift: zoom
        if (!ohjauslevy) this._zoomaa(Math.exp(Math.sign(paa) * Math.min(Math.abs(paa), 120) * 0.0016), e.clientX, e.clientY);
        else this._zoomaa(Math.exp(clamp(paa * 0.0045, -0.3, 0.3)), e.clientX, e.clientY);
      } else {                                                                                // plain: move only
        this._siirto = nyt;
        if (ohjauslevy) this._siirraRuudulla(dx, dy);
        else this._siirraRuudulla(clamp(dx, -120, 120), clamp(dy, -120, 120));
      }
    }, { passive: false });

    dom.addEventListener('pointermove', (e) => { this._ctrl = e.ctrlKey; this.hiiri.x = e.clientX; this.hiiri.y = e.clientY; this.hiiri.sisalla = true; });
    dom.addEventListener('pointerleave', () => { this.hiiri.sisalla = false; });
    dom.addEventListener('pointerdown', (e) => {
      const tartu = e.button === 1 || (e.button === 0 && (this.napit.has('Space') || e.altKey));   // Alt + left drag = rotate
      if (!tartu) return;
      e.preventDefault();
      if (e.ctrlKey || e.altKey) this.kiertoRaahaus = { x: e.clientX, y: e.clientY };
      else {
        const p = this.maapiste(e.clientX, e.clientY);
        if (p) this.tartunta = p;
      }
      try { dom.setPointerCapture(e.pointerId); } catch {}
      this._tarttuu = true;
    });
    addEventListener('pointerup', () => { this.tartunta = null; this.kiertoRaahaus = null; this._tarttuu = false; });
    addEventListener('pointermove', (e) => {
      this.hiiri.x = e.clientX; this.hiiri.y = e.clientY;
      if (this.kiertoRaahaus) {
        const dx = e.clientX - this.kiertoRaahaus.x, dy = e.clientY - this.kiertoRaahaus.y;
        this.kiertoRaahaus = { x: e.clientX, y: e.clientY };
        this.kiTavoite -= dx * 0.006; this.kierto = this.kiTavoite;
        this.kaTavoite = clamp(this.kaTavoite + dy * 0.004, KALL_MIN, KALL_MAX); this.kallistus = this.kaTavoite;
        this.vapaa = 0;
      }
    });
  }

  /**
   * Is this wheel event from a trackpad rather than a mouse wheel? It only sets how far one event moves or zooms; plain
   * scrolling never zooms. (The old test, wheelDeltaY === -3 * deltaY, failed on the fractional deltas macOS trackpads
   * send all the time, and every such swipe zoomed.) A mouse wheel is a line/page step or a whole 120-notch that is not
   * the trackpad's -3x pattern; everything else is a trackpad, and so is the rest of a gesture once it has started.
   */
  _ohjauslevy(e) {
    const nyt = performance.now();
    if (e.deltaMode !== 0) { this._levy = 0; return false; }
    const wy = e.wheelDeltaY, wx = e.wheelDeltaX;
    const askel = (w) => w !== undefined && w !== 0 && w % 120 === 0;
    const kolminkertainen = wy !== undefined && wy !== 0 && Math.abs(wy + 3 * e.deltaY) <= 3;
    const hiiri = e.deltaX === 0 && !e.shiftKey && askel(wy) && !kolminkertainen && (!wx || askel(wx)) && Math.abs(e.deltaY) >= 50;
    if (!hiiri) this._levy = nyt;
    return !hiiri || nyt - (this._levy || -1e9) < 350;
  }

  /** Ground point (y = 0) under a screen position, using the camera as it is now. */
  maapiste(cx, cy) {
    const r = this.dom.getBoundingClientRect();
    _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.k);
    const o = _ray.ray.origin, d = _ray.ray.direction;
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    // grab pan and zoom-to-cursor: near the horizon a pixel is hundreds of metres, which would throw the view away
    if (t > Math.max(150, this.etaisyys * 3)) return null;
    return new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t);
  }

  /**
   * What an order click means: the ground point under (cx, cy), and the building in front of it if there is one.
   * Low down the ray runs almost level, so a wall wins over the ground far behind it and the sky gives null.
   */
  osoita(cx, cy) {
    const r = this.dom.getBoundingClientRect();
    _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.k);
    const o = _ray.ray.origin, d = _ray.ray.direction;
    const maa = d.y < -1e-4 ? -o.y / d.y : Infinity;
    const t = Math.min(maa * 1.01, 900);
    const h = this.kartta?.osuma(o.x, o.y, o.z, o.x + d.x * t, o.y + d.y * t, o.z + d.z * t, null, true);
    if (h && h.talo) {
      const kaukana = !(maa * Math.hypot(d.x, d.z) - Math.hypot(h.piste.x - o.x, h.piste.z - o.z) < 8);
      return { x: kaukana ? h.piste.x : o.x + d.x * maa, z: kaukana ? h.piste.z : o.z + d.z * maa, talo: h.talo, hx: h.piste.x, hz: h.piste.z };
    }
    if (maa > 600) return null;
    return { x: o.x + d.x * maa, z: o.z + d.z * maa, talo: null };
  }

  /** Ground point for drawing the view outline on the minimap: rays above the horizon end 350 m out. */
  nakymaPiste(cx, cy) {
    const r = this.dom.getBoundingClientRect();
    _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.k);
    const o = _ray.ray.origin, d = _ray.ray.direction, vaaka = Math.hypot(d.x, d.z) || 1;
    const t = Math.min(d.y < -1e-4 ? -o.y / d.y : Infinity, 350 / vaaka);
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  _rajaa() {
    this.kohde.x = clamp(this.kohde.x, this.rajat.x0, this.rajat.x1);
    this.kohde.z = clamp(this.kohde.z, this.rajat.z0, this.rajat.z1);
  }
  /** Move by screen pixels (trackpad), scaled so the ground follows the fingers. */
  _siirraRuudulla(dxPx, dyPx) {
    const mPx = this._metriaPikselille();
    this._siirra(dxPx * mPx, dyPx * mPx);
    this.vapaa = 0;
  }
  _metriaPikselille() {
    const korkeus = 2 * this.matka * Math.tan(THREE.MathUtils.degToRad(this.k.fov) / 2);
    // from above the ground follows the fingers; seen flat that would crawl, so a swipe carries further
    return korkeus / this.dom.clientHeight * lerp(1, 3, this.matala);
  }
  /** oikea = metres to the screen right, alas = metres towards the screen bottom (on the ground). */
  _siirra(oikea, alas) {
    const c = Math.cos(this.kierto), s = Math.sin(this.kierto);
    // screen right on the ground = (cos k, -sin k), screen up (forward) = (-sin k, -cos k)
    const ylos = -alas / lerp(Math.max(0.35, Math.sin(this.kallistus)), 1, this.matala);
    this.kohde.x += c * oikea - s * ylos;
    this.kohde.z += -s * oikea - c * ylos;
    this._rajaa();
  }
  _zoomaa(kerroin, cx, cy) {
    const ennen = this.etTavoite;
    this.etTavoite = clamp(this.etTavoite * kerroin, 15, 650);
    // zoom towards the cursor: move the target part of the way to the point under it
    const p = cx !== undefined ? this.maapiste(cx, cy) : null;
    if (p) {
      const f = 1 - this.etTavoite / ennen;
      this.kohde.x += (p.x - this.kohde.x) * f;
      this.kohde.z += (p.z - this.kohde.z) * f;
      this._rajaa();
    }
    this.vapaa = 0;
  }
  katso(x, z) { this.kohde.x = x; this.kohde.z = z; this._rajaa(); }
  /** Tab / the button under the minimap: down to street level, and back to the view you had. */
  katutaso() {
    if (this.kaTavoite > 0.45) {
      this._ylhaalta = { ka: this.kaTavoite, et: this.etTavoite };
      this.kaTavoite = 0.06; this.etTavoite = Math.min(this.etTavoite, 52);
    } else {
      this.kaTavoite = this._ylhaalta?.ka ?? 0.95; this.etTavoite = Math.max(this.etTavoite, this._ylhaalta?.et ?? 170);
    }
    this.vapaa = 0;
    this._liuku = { t: 0, ka0: this.kallistus, et0: this.etaisyys, ka1: this.kaTavoite, et1: this.etTavoite };
  }
  /** North up (the shortest way round) and the default tilt. */
  pohjoinen() { this.kiTavoite = Math.round(this.kierto / (Math.PI * 2)) * Math.PI * 2; this.kaTavoite = 0.95; this.vapaa = 0; }

  paivita(dt, tarisee = 0) {
    this.aika += dt; this.vapaa += dt;
    const n = this.napit;
    // keyboard + edge pan with acceleration
    let ox = 0, oz = 0;
    if (n.has('KeyA') || n.has('ArrowLeft')) ox -= 1;
    if (n.has('KeyD') || n.has('ArrowRight')) ox += 1;
    if (n.has('KeyW') || n.has('ArrowUp')) oz -= 1;
    if (n.has('KeyS') || n.has('ArrowDown')) oz += 1;
    const h = this.hiiri;
    if (h.sisalla && !this._tarttuu && !this.lukittu && document.hasFocus()) {   // lukittu = the cinematic director drives
      const reuna = 4;
      let ex = 0, ez = 0;
      if (h.x <= reuna) ex = -1; else if (h.x >= innerWidth - reuna) ex = 1;
      if (h.y <= reuna) ez = -1; else if (h.y >= innerHeight - reuna) ez = 1;
      if (ex || ez) { h.reunaAika += dt; if (h.reunaAika > 0.18) { ox += ex; oz += ez; } } else h.reunaAika = 0;
    }
    const vauhti = n.has('ShiftLeft') || n.has('ShiftRight') ? 2.2 : 1;
    const kq = (n.has('KeyQ') ? 1 : 0) - (n.has('KeyE') ? 1 : 0) + this.ohjaus.kierto;
    if (kq) { this.kiTavoite += kq * lerp(1.6, 1.15, this.matala) * vauhti * dt; this.vapaa = 0; }
    if (this.ohjaus.kallistus) { this.kaTavoite = clamp(this.kaTavoite + this.ohjaus.kallistus * 0.7 * vauhti * dt, KALL_MIN, KALL_MAX); this.vapaa = 0; }
    const l = Math.hypot(ox, oz);
    const maks = lerp(this.etaisyys * 0.8, 14 + this.matka * 0.5, this.matala) * (n.has('ShiftLeft') || n.has('ShiftRight') ? 2.2 : 1);   // street speed when low
    const tx = l ? ox / l * maks : 0, tz = l ? oz / l * maks : 0;
    const kiiht = 1 - Math.exp(-dt * (l ? 9 : 12));
    this.nopeus.x = lerp(this.nopeus.x, tx, kiiht);
    this.nopeus.y = lerp(this.nopeus.y, tz, kiiht);
    if (Math.abs(this.nopeus.x) + Math.abs(this.nopeus.y) > 0.01) { this._siirra(this.nopeus.x * dt, this.nopeus.y * dt); if (l) this.vapaa = 0; }

    const L = this._liuku;
    if (L && (this.kaTavoite !== L.ka1 || this.etTavoite !== L.et1)) this._liuku = null;   // the player took over
    if (this._liuku) {   // Tab: one eased crane move
      L.t = Math.min(1, L.t + dt / 0.95);
      const u = L.t * L.t * L.t * (L.t * (L.t * 6 - 15) + 10);
      this.kallistus = lerp(L.ka0, L.ka1, u); this.etaisyys = lerp(L.et0, L.et1, u);
      if (L.t >= 1) this._liuku = null;
    } else {
      this.etaisyys = lerp(this.etaisyys, this.etTavoite, 1 - Math.exp(-dt * 10));
      this.kallistus = lerp(this.kallistus, this.kaTavoite, 1 - Math.exp(-dt * 10));
    }
    this.kierto = lerp(this.kierto, this.kiTavoite, 1 - Math.exp(-dt * 10));
    this._dt = dt;
    // how the view is moving (for looking ahead): pan velocity of the look point and the turn rate
    const ed = this._ed, lv = this._lv;
    lv.vx = lv.vz = lv.w = 0;
    if (ed && dt > 1e-4) {
      lv.vx = (this.kohde.x - ed.kx) / dt; lv.vz = (this.kohde.z - ed.kz) / dt; lv.w = (this.kierto - ed.ki) / dt;
      if (Math.hypot(lv.vx, lv.vz) > 400 || Math.abs(lv.w) > 12) lv.vx = lv.vz = lv.w = 0;   // a jump (minimap click), not a move
    }
    this._ed = { kx: this.kohde.x, kz: this.kohde.z, ki: this.kierto };
    this._asetaKamera(tarisee);

    // grab pan: after placing the camera, move the target so the grabbed point is under the cursor again
    if (this.tartunta) {
      const p = this.maapiste(h.x, h.y);
      if (p) {
        const dx = this.tartunta.x - p.x, dz = this.tartunta.z - p.z;
        const k = Math.min(1, this.etaisyys * 0.25 / (Math.hypot(dx, dz) || 1));   // a flat view must not leap
        this.kohde.x += dx * k; this.kohde.z += dz * k;
        this._rajaa();
        this._asetaKamera(tarisee);
        this.vapaa = 0;
      }
    }
  }

  /** Height above every building of the map plus a margin (computed once; 0 before the map is there). */
  _kattoLattia() {
    if (this._lattiaK === undefined && this.kartta?.taloLista?.length) this._lattiaK = Math.max(...this.kartta.taloLista.map((t) => t.korkeus || 0)) + 3;
    return this._lattiaK ?? 0;
  }

  /** Where the lens would be on the ground for a look point, a turn and a horizontal distance. */
  _lattia(kx, kz, kierto, l, ulos) { ulos.x = kx + Math.sin(kierto) * l; ulos.z = kz + Math.cos(kierto) * l; return ulos; }

  /**
   * Height the lens must clear at its place. From above: the roof under it. Low down also the roofs it is about to
   * reach (its own path over the next 0.6 s, from the pan and turn speeds), the ones it brushes past, and a wall
   * right in front of the lens.
   */
  _esteet(cx, cy, cz, kx, ky, kz, l, matala, dt) {
    const E = this.esteKorkeus;
    let este = E(cx, cz);
    if (matala < 0.02) return este;
    const p = this._p || (this._p = { x: 0, z: 0 }), { vx, vz, w } = this._lv;
    if (Math.hypot(vx, vz) > 0.5 || Math.abs(w) > 0.02) for (const t of [0.15, 0.3, 0.45, 0.6]) {
      this._lattia(kx + vx * t, kz + vz * t, this.kierto + w * t, l, p);
      este = Math.max(este, E(p.x, p.z));
    }
    for (const [ex, ez] of [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]]) este = Math.max(este, E(cx + ex, cz + ez));
    // nose against a wall: nothing to see there, go over it
    const dx = kx - cx, dy = ky - cy, dz = kz - cz, pit = Math.hypot(dx, dy, dz) || 1, r = Math.min(pit, 11);
    const h = this.kartta?.osuma(cx, cy, cz, cx + dx / pit * r, cy + dy / pit * r, cz + dz / pit * r, null, true);
    if (h) este = Math.max(este, (1 - pehmea(4, 10, h.etaisyys)) * E(h.piste.x + dx / pit, h.piste.z + dz / pit));
    return este;
  }

  _asetaKamera(tarisee) {
    const dt = this._dt ?? 1 / 60;
    const matala = this.matala = 1 - pehmea(0.18, 0.62, this.kallistus);
    // zoomed far the view tips down a little and zoomed close it flattens; a tilt the player set low stays as set
    const zoomi = (this.etaisyys - 170) / 1600 - (this.etaisyys < 60 ? (60 - this.etaisyys) / 110 : 0);
    const kall = clamp(this.kallistus + zoomi * pehmea(0.3, 0.95, this.kallistus), KALL_MIN - 0.01, 1.45);
    let d = this.etaisyys * lerp(1, 0.5, matala);   // flattening also brings the camera into the streets
    const kx = this.kohde.x, kz = this.kohde.z, ky = 1.7 * matala;  // eye height when low
    // a building behind the look point: when there is room the lens stays in front of it, down in the street
    // (otherwise Tab next to a block would land on its roof); with no room it keeps its distance and flies over
    let veto = 1;
    if (matala > 0.02 && this.kartta && this.esteKorkeus && this.esteKorkeus(kx, kz) < 0.5) {
      const l0 = Math.cos(kall) * d, { vx, vz, w } = this._lv;
      let vapaa = Infinity;
      for (const t of [0, 0.2, 0.4]) {   // also where the view will be in a moment, so a turn does not clip a corner
        const ki = this.kierto + w * t, x = kx + vx * t, z = kz + vz * t;
        const h = this.kartta.osuma(x, ky + 0.4, z, x + Math.sin(ki) * l0, ky + 0.4, z + Math.cos(ki) * l0, null, true);
        if (h) vapaa = Math.min(vapaa, h.etaisyys);
        if (!vx && !vz && !w) break;
      }
      if (vapaa < l0 && vapaa - 2.2 >= 6) veto = lerp(1, (vapaa - 2.2) / l0, pehmea(0.02, 0.3, matala));
    }
    this._veto = clamp(seuraa(this._veto, veto, this._vetoV, veto < this._veto ? 0.2 : 0.9, Math.min(dt, 0.05)), 0.05, 1);
    if (!(this._veto > 0)) { this._veto = 1; this._vetoV.v = 0; }
    d *= this._veto;
    this.matka = d;
    const korkeus = Math.sin(kall) * d, l = Math.cos(kall) * d;
    const t = this.aika;
    const a = Math.min(tarisee, 2) * 0.22 * clamp(d / 40, 0.3, 1);
    const jx = a * (Math.sin(t * 31) * 0.6 + Math.sin(t * 17.3) * 0.4), jy = a * (Math.sin(t * 27.1) * 0.6 + Math.sin(t * 13.7) * 0.4);
    const cxp = kx + Math.sin(this.kierto) * l + jx, czp = kz + Math.cos(this.kierto) * l;
    let cy = ky + korkeus;
    // from above (matala 0) the lens keeps one floor over the tallest building wherever it is, so panning never lifts it
    // (it used to follow each roof: "se kokoajan zoomailee samalla ku yritän liikkua", käyttäjä 18.12.); the roof-
    // following below is for the low drone view and fades in with it
    const ylaPaino = 1 - pehmea(0, 0.2, matala), cyYla = Math.max(cy, this._kattoLattia());
    if (this.esteKorkeus) {
      const este = this._esteet(cxp, Math.max(cy, this._este), czp, kx, ky, kz, l, matala, dt);
      const tavoite = este > 0.3 || matala < 0.02 ? este + lerp(3, 1.6, matala) : 0;
      this._este = seuraa(this._este, tavoite, this._esteV, tavoite > this._este ? 0.2 : 0.7, Math.min(dt, 0.05));
      if (this._este < tavoite && tavoite - this._este < 0.02) this._este = tavoite;
      cy = lerp(Math.max(cy, this._este), cyYla, ylaPaino);
      const alla = this.esteKorkeus(cxp, czp);   // whatever happened: never inside a roof
      if (alla > 0.3 && cy < alla + 0.8) { cy = alla + 0.8; this._este = cy; this._esteV.v = 0; }
    }
    cy = Math.max(cy, 1.2) + jy;
    this.k.position.set(cxp, cy, czp);
    this.k.lookAt(kx + jx * 0.5, ky, kz);
    const lahi = lerp(Math.max(0.5, d * 0.04), clamp(d * 0.03, 0.5, 2), pehmea(0, 0.4, matala));
    const kauas = matala > 0.05 ? 2600 : Math.max(1500, this.etaisyys * 8);
    const fov = lerp(30, 41, matala);   // wider low down: the blocks tower over the street
    if (Math.abs(this.k.near - lahi) > Math.min(0.2, lahi * 0.25) || this.k.far !== kauas || Math.abs(this.k.fov - fov) > 0.05) {
      this.k.near = lahi; this.k.far = kauas; this.k.fov = fov; this.k.updateProjectionMatrix();
    }
    this.k.updateMatrixWorld();

    // haze: seen flat the distance matters, so zooming in must not wall the street in with fog
    this.sumuEtaisyys = lerp(this.etaisyys, Math.max(this.etaisyys, 260), matala);
    // sun shadows: seen flat the view reaches far past the target, so the shadow box grows and moves ahead
    const eteen = matala * 90;
    this.varjo.x = kx - Math.sin(this.kierto) * eteen; this.varjo.z = kz - Math.cos(this.kierto) * eteen;
    this.varjo.sade = lerp(clamp(this.etaisyys * 0.95, 90, 340), clamp(this.etaisyys * 1.2, 190, 340), matala);
  }
}
