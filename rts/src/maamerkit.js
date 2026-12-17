// The places a Peltsi local knows, made visible: Piletti's neon and door lamps, the lamps on the yellow corrugated back
// wall (the old R-kioski doors), the lit K-Market roof sign, lamps on the R49 mural, the square's
// fountain, and red aviation lights on the two tall towers. Visual only (the people are in siviilit.js).
// Positions come from the facade kit (scripts/kit_ostari.py), in game coordinates (x east, z south).
import * as THREE from 'three';
import { HEHKU } from './yovalot.js';
import { Neonit } from './neonit.js';

const R = Math.random;

function kanvas(w, h, piirra) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  piirra(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const hehku = kanvas(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
});

/** Neon lettering: a soft coloured halo with a near-white core. */
function neonTekstuuri(teksti, vari, w, h, koko) {
  return kanvas(w, h, (g) => {
    g.fillStyle = 'rgba(12,8,12,0.92)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = vari; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
    g.font = `italic 900 ${koko}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = vari; g.shadowBlur = 28; g.fillStyle = vari;
    for (let i = 0; i < 3; i++) g.fillText(teksti, w / 2, h / 2 + 4);
    g.shadowBlur = 6; g.fillStyle = '#fff4f8'; g.fillText(teksti, w / 2, h / 2 + 4);
  });
}

export class Maamerkit {
  constructor({ scene, kartta, ef }) {
    this.scene = scene; this.kartta = kartta; this.ef = ef; this.yo = false; this.t = 0;
    this.r49 = kartta.talot.get('R49'); this.r38 = kartta.talot.get('R38');
    this.ryhmat = [];   // { talo, group } – removed when the building collapses
    const g49 = this._ryhma(this.r49), g38 = this._ryhma(this.r38);

    // ---- Piletti: a neon board on the roof edge (north), a two-sided blade sign readable from east and west
    const neonit = this.neonit = new Neonit({ scene, kartta, ef });
    const fontti = (k) => `italic 900 ${k}px "Arial Narrow", Arial, sans-serif`;
    const pil = neonTekstuuri('PILETTI', '#ff2f6e', 512, 144, 104);
    neonit.lisaa({ nimi: 'piletti', talo: this.r49, ryhma: g49, teksti: 'PILETTI', tex: pil, w: 4.4, h: 1.25, koko: 104, cw: 512, ch: 144, fontti, keski: [-12.55, 4.35, 4.14], akseli: 'x',
      pinnat: [[-12.55, 4.35, 4.12, Math.PI], [-12.55, 4.35, 4.16, 0]] });
    const olut = neonTekstuuri('OLUT', '#36e0ff', 256, 144, 88);
    neonit.lisaa({ nimi: 'olut', talo: this.r49, ryhma: g49, teksti: 'OLUT', tex: olut, w: 1.7, h: 0.95, koko: 88, cw: 256, ch: 144, fontti, keski: [-15.92, 4.3, 3.2], akseli: 'z',
      pinnat: [[-15.9, 4.3, 3.2, Math.PI / 2], [-15.94, 4.3, 3.2, -Math.PI / 2]] });
    for (const x of [-10.9, -14.2]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), new THREE.MeshStandardMaterial({ color: 0x151515 }));
      t.position.set(x, 3.7, 4.14); g49.add(t);
    }
    // ---- K-Market roof sign, lit (the kit's board: 5.8 x 1.4 m, facing south)
    const km = kanvas(1024, 250, (g, w, h) => {
      g.fillStyle = '#17181a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e56a12'; g.fillRect(54, 45, 160, 160);
      g.font = '800 132px Arial, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#f4f3ee'; g.fillText('K-Market', 265, h / 2 + 6);
    });
    const km_taulu = neonit.lisaa({ nimi: 'kmarket', talo: this.r38, ryhma: g38, teksti: 'K-Market', vasen: 265, tex: km, w: 5.8, h: 1.42, koko: 132, cw: 1024, ch: 250, fontti: (k) => `800 ${k}px Arial, sans-serif`,
      keski: [-3.06, 6.5, -6.62], akseli: 'x', pinnat: [[-3.06, 6.5, -6.48, 0], [-3.06, 6.5, -6.77, Math.PI]], paiva: 0.9, yo: 1.5 });
    km_taulu.putoava = true; km_taulu.hehku = hehku;

    // ---- night lamps and light pools (additive)
    this.yovalot = [];
    const hehkupallo = (g, x, y, z, koko, vari) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehku, color: new THREE.Color(...vari), transparent: true, depthWrite: false, ...HEHKU }));
      s.position.set(x, y, z); s.scale.set(koko, koko, 1); g.add(s); this.yovalot.push(s); return s;
    };
    const lammikko = (g, x, z, rx, rz, vari) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), new THREE.MeshBasicMaterial({ map: hehku, color: new THREE.Color(...vari), transparent: true, depthWrite: false, ...HEHKU }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.13, z); m.renderOrder = 2; g.add(m); this.yovalot.push(m); return m;
    };
    // Piletti door globes + warm spill, pink spill from the neon
    for (const x of [-11.55, -13.45]) hehkupallo(g49, x, 2.05, 3.95, 1.3, [2.4, 1.7, 0.9]);
    lammikko(g49, -12.5, 2.4, 4.5, 3.2, [0.42, 0.27, 0.12]);
    lammikko(g49, -12.6, 0.6, 6.5, 4.5, [0.22, 0.02, 0.09]);
    lammikko(g49, -7.5, 2.8, 4.5, 2.4, [0.24, 0.16, 0.07]);   // terrace
    // K-Market: cold light from the shop windows and the door
    lammikko(g38, -12.1, -3.0, 5.5, 3.5, [0.22, 0.27, 0.3]);
    lammikko(g38, -3.0, -2.6, 7.0, 3.0, [0.18, 0.22, 0.25]);
    // mural lamps along the west end of R49
    for (let z = 5.5; z < 22; z += 4) {
      const varsi = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.14), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
      varsi.position.set(-40.5, 3.35, z); g49.add(varsi);
      hehkupallo(g49, -40.75, 3.28, z, 0.8, [2.2, 1.9, 1.3]);
      lammikko(g49, -41.4, z, 2.4, 2.4, [0.26, 0.22, 0.16]);
    }
    // the bare bulb over the yellow back doors
    this.hehkulamppu = hehkupallo(g49, -10.5, 2.75, 25.6, 1.5, [2.6, 1.8, 0.8]);
    this.hehkuLammikko = lammikko(g49, -10.5, 26.8, 6, 3.4, [0.36, 0.24, 0.09]);
    for (const x of [-14.5, -10.5, -6]) {   // the bulb light on the corrugated wall itself
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.4), new THREE.MeshBasicMaterial({ map: hehku, color: new THREE.Color(0.34, 0.24, 0.04), transparent: true, depthWrite: false, ...HEHKU }));
      m.position.set(x, 1.7, 25.46); g49.add(m); this.yovalot.push(m);
    }

    this._suihku(scene);
    this._lentoestevalot(scene);

    this.asetaYo(false);
  }

  _ryhma(talo) {
    const g = new THREE.Group(); this.scene.add(g); this.ryhmat.push({ talo, g }); return g;
  }

  // ---- the fountain on the square ------------------------------------------------------------------------------------
  _suihku(scene) {
    const N = 320;
    this.pisarat = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.055, 0), new THREE.MeshBasicMaterial({ color: 0xcfe2ee, transparent: true, opacity: 0.8, depthWrite: false }), N);
    this.pisarat.frustumCulled = false; scene.add(this.pisarat);
    this._M = new THREE.Matrix4();
    this.pisara = Array.from({ length: N }, (_, i) => ({ a: R() * 6.283, v: i % 4 === 0 ? 0.25 : 0.9 + R() * 0.6, v0: i % 4 === 0 ? 4.6 + R() * 0.8 : 2.2 + R() * 1.2, t: R() * 1.2 }));
    this.altaanValo = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24), new THREE.MeshBasicMaterial({ map: hehku, color: new THREE.Color(0.1, 0.5, 0.65), transparent: true, depthWrite: false, ...HEHKU }));
    this.altaanValo.rotation.x = -Math.PI / 2; this.altaanValo.position.set(25.6, 0.52, 1.73); scene.add(this.altaanValo);
    this.yovalot.push(this.altaanValo);
  }
  _paivitaSuihku(dt) {
    const M = this._M;
    this.pisara.forEach((p, i) => {
      p.t += dt;
      let y = 1.75 + p.v0 * p.t - 4.9 * p.t * p.t;
      if (y < 0.4) { p.t = 0; p.a = R() * 6.283; y = 1.75; }
      const r = p.v * p.t * 1.7;
      this.pisarat.setMatrixAt(i, M.makeScale(1, 1.6, 1).setPosition(25.6 + Math.cos(p.a) * r, y, 1.73 + Math.sin(p.a) * r));
    });
    this.pisarat.instanceMatrix.needsUpdate = true;
  }

  // ---- red obstruction lights on the tallest towers ------------------------------------------------------------------
  _lentoestevalot(scene) {
    this.majakat = [];
    const v = new THREE.Vector3();
    for (const id of ['R41', 'R51']) {
      const talo = this.kartta.talot.get(id);
      if (!talo) continue;
      let huippu = new THREE.Vector3(talo.x, talo.korkeus, talo.z);
      for (const m of [...talo.yla, ...talo.muut]) {
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrix); if (v.y > huippu.y) huippu = v.clone(); }
      }
      const pallo = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.15, 0.1) }));
      pallo.position.copy(huippu).y += 0.2;
      const keha = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehku, color: new THREE.Color(1.6, 0.05, 0.03), transparent: true, depthWrite: false, ...HEHKU }));
      keha.position.copy(pallo.position); keha.scale.set(4.5, 4.5, 1);
      scene.add(pallo, keha);
      this.majakat.push({ talo, pallo, keha, vaihe: this.majakat.length * 0.5 });
    }
  }

  _rauniohehku(dt) {
    if (!this.r49?.romahtanut) return;
    if (!this.raunio) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehku, color: new THREE.Color(1.6, 0.1, 0.55), transparent: true, depthWrite: false, ...HEHKU }));
      m.position.set(-12.6, 1.1, 3.6); this.scene.add(m);
      this.raunio = { m, t: 60 };
    }
    const r = this.raunio;
    r.t -= dt;
    const k = r.t > 0 ? Math.min(1, r.t / 12) * (Math.sin(this.t * 17) * Math.sin(this.t * 2.3) > 0.2 || R() < 0.06 ? 0.25 : 1) : 0;
    r.m.scale.setScalar(4.5 * k + 0.001); r.m.material.opacity = k; r.m.visible = k > 0;
  }

  asetaYo(yo) {
    this.yo = yo;
    for (const o of this.yovalot) o.visible = yo && !this._pimeat?.has(o);
    this.neonit.asetaYo(yo);
  }

  /** A substation went (muuntamot.js): the signs, door globes and light pools of its buildings go dark. */
  _katko(m) {
    const talot = new Set(m.talot);
    this._pimeat ??= new Set();
    for (const r of this.ryhmat) {
      if (!talot.has(r.talo)) continue;
      this.neonit.sahkokatko(r.talo);
      r.g.traverse((o) => { if (this.yovalot.includes(o)) { this._pimeat.add(o); setTimeout(() => { o.visible = false; }, 400 + R() * 900); } });
    }
    if ([...talot].some((t) => Math.hypot(t.x - 25.6, t.z - 1.7) < 40)) { this._pimeat.add(this.altaanValo); this.altaanValo.visible = false; }
    for (const q of this.majakat) if (talot.has(q.talo)) q.sahkoton = true;
  }
  /** dt = game time step (0 when paused). */
  paivita(dt) {
    if (!this._kytketty) {   // hook into the substations once they exist (yovalot owns them)
      const mu = this.ef.yovalot?.muuntamot;
      if (mu) { mu.kuuntelijat.push((m) => this._katko(m)); this._kytketty = true; }
    }
    for (const r of this.ryhmat) r.g.visible = !r.talo?.romahtanut;
    for (const m of this.majakat) {
      const pystyssa = !m.talo.romahtanut && !this.kartta.poissa(m.talo, m.pallo.position.x, m.pallo.position.y - 0.5, m.pallo.position.z);
      const paalla = (this.t * 0.7 + m.vaihe) % 1 < 0.45 && pystyssa && !m.sahkoton;
      m.pallo.visible = paalla; m.keha.visible = paalla && this.yo;
    }
    if (!dt) return;
    this.t += dt;
    // the old neon and the back-door bulb stutter now and then
    if (this.yo) {
      const n = this.neonit.kyltit[0];
      if (R() < dt * 0.25) n.rikki = 0.3 + R() * 0.5;
      if (n.rikki > 0) { n.rikki -= dt; n.mat.color.setScalar(n.rikki <= 0 || R() >= 0.4 ? n.yo : 0.35); }
      const h = Math.sin(this.t * 23) * Math.sin(this.t * 3.7) > 0.93 ? 0.15 : 1;
      if (!this._pimeat?.has(this.hehkulamppu)) { this.hehkulamppu.material.opacity = h; this.hehkuLammikko.material.opacity = h; }
    }
    this.neonit.paivita(dt);
    this._rauniohehku(dt);
    this._paivitaSuihku(dt);
  }
}
