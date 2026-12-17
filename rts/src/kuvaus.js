// Photo mode (key J): time stands still, the HUD is gone and the camera is free. Drag to orbit, right drag or
// WASD to move, wheel to zoom, click to focus; lens, depth of field, exposure and colour look in a small panel.
// Enter saves the picture as a PNG download. Runs on top of cinema mode (elokuva.js): letterbox, hidden HUD.
import * as THREE from 'three';
import { clamp } from './apu.js';

const _v = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
const SAVYT = ['Elokuva', 'Lämmin', 'Kylmä', 'Mustavalko'];

export class Kuvaus {
  constructor(elokuva) {
    this.e = elokuva;
    this.paalla = false;
    this.kohde = new THREE.Vector3(); this.kierto = 0; this.kallistus = 0.4; this.etaisyys = 60; this.linssi = 32;
    this.aukko = 0; this.fokus = null; this.valotus = 1; this.savy = 0; this.rajaus = true;
    this.napit = new Set();
    this.veto = null;
    this._dom(); this._syote();
  }

  avaa() {
    if (this.paalla || this.e.lammitys) return;
    const { e } = this, { kamera, rtsk, hud } = e;
    this.olikoElokuva = e.paalla;
    this.takaisin = { kohde: rtsk.kohde.clone(), et: rtsk.etTavoite, ki: rtsk.kiTavoite, ka: rtsk.kaTavoite, nopeus: hud.nopeus };
    // same haze as the view photo mode was opened from (seen flat from the street it is much thinner than the zoom says)
    this.sumuAlku = this.olikoElokuva ? 70 : clamp(rtsk.sumuEtaisyys, 70, 420);
    // what the player sees right now becomes the starting frame
    if (this.olikoElokuva) this.kohde.copy(e.pose.t);
    else this.kohde.set(rtsk.kohde.x, 1.5, rtsk.kohde.z);
    _v.copy(kamera.position).sub(this.kohde);
    this.etaisyys = Math.max(3, _v.length());
    this.kierto = Math.atan2(_v.x, _v.z);
    this.kallistus = Math.asin(clamp(_v.y / this.etaisyys, -1, 1));
    this.linssi = kamera.fov;
    this.fokus = null;
    if (!this.olikoElokuva) e.aloita({ alku: true });
    this.paalla = true;
    this.napit.clear();
    e._normaali(); e._kortti(false); clearTimeout(e._korttiAj); e._teksti('');
    e.el.classList.remove('ikkunasta');
    document.body.classList.add('kuvaus');
    document.body.classList.toggle('eirajaus', !this.rajaus);
    this.el.hidden = false;
    this.el.querySelector('[data-s="linssi"]').value = this.linssi;
  }

  sulje() {
    if (!this.paalla) return;
    const { e } = this;
    this.paalla = false;
    this.el.hidden = true;
    document.body.classList.remove('kuvaus', 'eirajaus');
    e.jalki.kuva = null;
    e.jalki.pyyhkaisy?.set(0, 0);
    if (this.olikoElokuva) return;   // back to the film
    e.lopeta();
    const t = this.takaisin, { rtsk, hud } = e;
    rtsk.kohde.copy(t.kohde);
    rtsk.etaisyys = rtsk.etTavoite = t.et; rtsk.kierto = rtsk.kiTavoite = t.ki; rtsk.kallistus = rtsk.kaTavoite = t.ka;
    hud.nopeus = t.nopeus; hud._nopeusNapit();
  }

  /** Called by elokuva.paivita every frame while photo mode is on. */
  paivita(dt) {
    const { kamera, rtsk, jalki, kartta } = this.e;
    const n = this.napit, v = this.etaisyys * 0.6 * dt * (n.has('ShiftLeft') || n.has('ShiftRight') ? 2.5 : 1);
    const s = Math.sin(this.kierto), c = Math.cos(this.kierto);
    const eteen = (n.has('KeyW') || n.has('ArrowUp') ? 1 : 0) - (n.has('KeyS') || n.has('ArrowDown') ? 1 : 0);
    const sivu = (n.has('KeyD') || n.has('ArrowRight') ? 1 : 0) - (n.has('KeyA') || n.has('ArrowLeft') ? 1 : 0);
    this.kohde.x += (c * sivu - s * eteen) * v; this.kohde.z += (-s * sivu - c * eteen) * v;
    this.kohde.y = clamp(this.kohde.y + ((n.has('KeyE') ? 1 : 0) - (n.has('KeyQ') ? 1 : 0)) * v, 0, 90);
    const l = Math.cos(this.kallistus) * this.etaisyys;
    const x = this.kohde.x + s * l, z = this.kohde.z + c * l;
    let y = this.kohde.y + Math.sin(this.kallistus) * this.etaisyys;
    y = Math.max(y, 0.7, kartta.korkeus(x, z) + 0.8);   // not through the ground or a roof
    kamera.position.set(x, y, z);
    kamera.lookAt(this.kohde);
    const near = this.etaisyys > 120 ? 3 : 0.4;
    kamera.fov = this.linssi; kamera.near = near; kamera.far = 2600; kamera.updateProjectionMatrix();
    kamera.updateMatrixWorld();
    rtsk.kohde.set(this.kohde.x, 0, this.kohde.z);
    rtsk.etaisyys = rtsk.etTavoite = clamp(this.etaisyys, this.sumuAlku, 420);
    rtsk.kierto = rtsk.kiTavoite = this.kierto;
    jalki.kuva = { aukko: this.aukko, fokus: this.fokus ?? kamera.position.distanceTo(this.kohde), valotus: this.valotus, savy: this.savy };
  }

  /** Click: focus on what is under the cursor and orbit around it. */
  _tarkenna(cx, cy) {
    const { kamera, kartta } = this.e, r = this.canvas.getBoundingClientRect();
    _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, kamera);
    const o = _ray.ray.origin, d = _ray.ray.direction;
    let t = d.y < -0.01 ? -o.y / d.y : 400;
    const osuma = kartta.osuma(o.x, o.y, o.z, o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    if (osuma) t = osuma.etaisyys;
    t = Math.min(t, 600);
    this.kohde.set(o.x + d.x * t, clamp(o.y + d.y * t, 0, 90), o.z + d.z * t);
    _v.copy(kamera.position).sub(this.kohde);
    this.etaisyys = Math.max(2, _v.length());
    this.kierto = Math.atan2(_v.x, _v.z);
    this.kallistus = Math.asin(clamp(_v.y / this.etaisyys, -1, 1));
    this.fokus = null;
  }

  /** Render once at double resolution and hand the picture to the browser as a PNG. */
  tallenna() {
    const { e } = this, { jalki, kamera } = e, renderer = jalki.r, canvas = this.canvas;
    const scene = e.scene;
    const pr = renderer.getPixelRatio(), suuri = Math.min(2.5, Math.max(pr, 3200 / innerWidth));
    renderer.setPixelRatio(suuri); renderer.setSize(innerWidth, innerHeight); jalki.koko();
    jalki.piirra(scene, kamera, performance.now() / 1000, null);
    let lahde = canvas;
    if (this.rajaus && canvas.width / canvas.height < 2.39) {   // crop to the letterbox
      const h = Math.round(canvas.width / 2.39), c = document.createElement('canvas');
      c.width = canvas.width; c.height = h;
      c.getContext('2d').drawImage(canvas, 0, Math.round((canvas.height - h) / 2), canvas.width, h, 0, 0, canvas.width, h);
      lahde = c;
    } else {
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
      c.getContext('2d').drawImage(canvas, 0, 0);   // copy now: the drawing buffer is gone after this task
      lahde = c;
    }
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); jalki.koko();
    const nimi = `peltosaari-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.png`;
    this.viimeisin = { nimi, leveys: lahde.width, korkeus: lahde.height };
    lahde.toBlob((blob) => {
      if (!blob) return;
      this.viimeisin.koko = blob.size;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = nimi; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }, 'image/png');
    this.el.querySelector('.ilmoitus').textContent = `Tallennettu: ${nimi}`;
    this.el.classList.add('valahdys'); setTimeout(() => this.el.classList.remove('valahdys'), 250);
  }

  _dom() {
    this.canvas = this.e.jalki.r.domElement;
    const d = document.createElement('div');
    d.id = 'kuvaus'; d.hidden = true;
    const saadin = (avain, nimi, min, max, askel, arvo) => `<label>${nimi}<input type="range" data-s="${avain}" min="${min}" max="${max}" step="${askel}" value="${arvo}"></label>`;
    d.innerHTML = `<div class="paneeli"><b>KUVAUSTILA</b>
      ${saadin('linssi', 'Linssi', 8, 75, 1, 32)}${saadin('aukko', 'Syväterävyys', 0, 3, 0.1, 0)}${saadin('valotus', 'Valotus', 0.4, 2, 0.05, 1)}
      <button data-k="savy">Sävy: ${SAVYT[0]}</button><button data-k="rajaus">Rajaus 2,39</button>
      <button data-k="tallenna" class="paa">Tallenna (Enter)</button><button data-k="sulje">Sulje (Esc)</button>
      <span class="ilmoitus">veto: kierrä · oikea veto / WASD: siirrä · rulla: zoom · Q/E: korkeus · klikkaus: tarkenna</span></div>`;
    document.body.appendChild(d);
    this.el = d;
    d.addEventListener('input', (ev) => { const s = ev.target.dataset.s; if (s) this[s] = +ev.target.value; });
    d.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-k]'); if (!b) return;
      b.blur();
      if (b.dataset.k === 'savy') { this.savy = (this.savy + 1) % SAVYT.length; b.textContent = `Sävy: ${SAVYT[this.savy]}`; }
      else if (b.dataset.k === 'rajaus') { this.rajaus = !this.rajaus; document.body.classList.toggle('eirajaus', !this.rajaus); }
      else if (b.dataset.k === 'tallenna') this.tallenna();
      else this.sulje();
    });
    const ohje = document.getElementById('b-ohje');
    const nappi = document.createElement('button');
    nappi.id = 'b-kuvaus'; nappi.textContent = 'KUVAUS'; nappi.title = 'Kuvaustila (J)';
    nappi.addEventListener('click', (ev) => { ev.stopPropagation(); nappi.blur(); this.avaa(); });
    ohje.after(nappi);
    const p = document.createElement('p');
    p.innerHTML = '<kbd>J</kbd> kuvaustila: aika pysähtyy, vapaa kamera, <kbd>Enter</kbd> tallentaa kuvan';
    document.querySelector('#ohje .sarakkeet > div:last-child')?.appendChild(p);
  }

  _syote() {
    addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey) return;
      if (!this.paalla) {
        const esteet = ['aloitus', 'loppu'].some((id) => !document.getElementById(id)?.hidden);
        if (ev.code === 'KeyJ' && !ev.repeat && !ev.altKey && !esteet) { ev.stopImmediatePropagation(); this.avaa(); }
        return;
      }
      ev.preventDefault(); ev.stopImmediatePropagation();
      if ((ev.code === 'Escape' || ev.code === 'KeyJ') && !ev.repeat) this.sulje();
      else if (ev.code === 'Enter' && !ev.repeat) this.tallenna();
      else if (ev.code === 'KeyN') { if (!ev.repeat) window.PELTOSAARI?.vaihdaYo?.(); }
      else this.napit.add(ev.code);
    }, true);
    addEventListener('keyup', (ev) => this.napit.delete(ev.code), true);
    addEventListener('blur', () => { this.napit.clear(); this.veto = null; });
    const omat = (ev) => this.paalla && !ev.target.closest?.('#kuvaus .paneeli');
    addEventListener('pointerdown', (ev) => {
      if (!omat(ev)) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      this.veto = { x: ev.clientX, y: ev.clientY, matka: 0, siirto: ev.button !== 0 || ev.shiftKey };
    }, true);
    addEventListener('pointermove', (ev) => {
      const v = this.veto; if (!this.paalla || !v) return;
      const dx = ev.clientX - v.x, dy = ev.clientY - v.y;
      v.x = ev.clientX; v.y = ev.clientY; v.matka += Math.abs(dx) + Math.abs(dy);
      if (v.siirto) {
        const m = this.etaisyys * 0.0012, s = Math.sin(this.kierto), c = Math.cos(this.kierto);
        this.kohde.x -= (c * dx + s * dy) * m; this.kohde.z -= (-s * dx + c * dy) * m;
      } else {
        this.kierto -= dx * 0.005;
        this.kallistus = clamp(this.kallistus + dy * 0.004, -0.15, 1.52);
      }
    }, true);
    addEventListener('pointerup', (ev) => {
      const v = this.veto; this.veto = null;
      if (v && this.paalla && v.matka < 5 && ev.button === 0) this._tarkenna(ev.clientX, ev.clientY);
    }, true);
    addEventListener('contextmenu', (ev) => { if (this.paalla) ev.preventDefault(); }, true);
    addEventListener('wheel', (ev) => {
      if (!omat(ev)) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      this.etaisyys = clamp(this.etaisyys * Math.exp(clamp(ev.deltaY, -120, 120) * (ev.ctrlKey ? 0.012 : 0.0016)), 2, 500);
    }, { capture: true, passive: false });
  }
}
