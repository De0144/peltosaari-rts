// Life left in the broken rooms (IDEAT.md #28): a TV still on and snowing blue, a ceiling lamp swinging on its cord,
// torn cables spitting sparks, a burst pipe spraying, bathroom tiles, and now and then the stairwell in cross-section
// (steps, landings, the old red fire door). Placed by sisus.js room by room as holes open; the moving parts are a few
// small InstancedMeshes updated only while they exist.
import * as THREE from 'three';
import { vrng as R } from './apu.js';

const TV = 60, LAMPUT = 50, JOHDOT = 40;
const NOLLA = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _ax = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();

function lumiTekstuuri() {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const v = Math.floor(Math.random() * 256); d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

export class SisusElama {
  constructor(scene, ef) {
    this.ef = ef;
    const im = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = n; m.frustumCulled = false; for (let i = 0; i < n; i++) { m.setMatrixAt(i, NOLLA); m.setColorAt(i, _c.setRGB(1, 1, 1)); } scene.add(m); return m; };
    this.lumi = lumiTekstuuri();
    // screens glow in HDR so the bloom catches them at night; the snow is a noise texture jumping every frame
    this.ruudut = im(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.lumi, color: new THREE.Color(1.1, 1.35, 2.1), toneMapped: false }), TV);
    this.kotelot = im(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 }), TV);
    this.varjostimet = im(new THREE.CylinderGeometry(0.12, 0.3, 0.24, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), LAMPUT);
    this.polttimot = im(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.2), toneMapped: false }), LAMPUT);
    this.johdot = im(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.7 }), LAMPUT + JOHDOT);
    this.tvt = []; this.lamput = []; this.kaapelit = []; this.putket = [];
    this._vTv = Array.from({ length: TV }, (_, i) => TV - 1 - i);
    this._vLamppu = Array.from({ length: LAMPUT }, (_, i) => LAMPUT - 1 - i);
    this._vJohto = Array.from({ length: LAMPUT + JOHDOT }, (_, i) => LAMPUT + JOHDOT - 1 - i);
    this.aika = 0;
  }

  /** Called for every new room. k(ds, dy, df) = world point in the room (ds sideways, dy up from the floor, df towards
   *  the broken facade), kulma = facing, laatikko(...) adds a static box (sisus.js). */
  huone(t, k, kulma, lev, syv, laatikko) {
    const r = R();
    if (r < 0.1) return this._rappu(t, k, kulma, lev, syv, laatikko);
    if (r < 0.26) this._kylpy(t, k, kulma, lev, syv, laatikko);
    else if (R() < 0.55) this._tv(t, k, kulma, syv);
    if (R() < 0.65) this._lamppu(t, k, kulma);
    if (R() < 0.4) this._kaapeli(t, k, kulma, lev);
    if (R() < (r < 0.26 ? 0.5 : 0.07)) this._putki(t, k, kulma, lev, syv);
  }

  _tv(t, k, kulma, syv) {
    if (!this._vTv.length) return;
    const i = this._vTv.pop(), [x, y, z] = k((R() - 0.5) * 1.2, 0.98, -syv / 2 + 0.5), fx = Math.sin(kulma), fz = Math.cos(kulma);
    _q.setFromAxisAngle(_y, kulma + (R() - 0.5) * 0.5);
    this.kotelot.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(0.72, 0.48, 0.36)));
    this.ruudut.setMatrixAt(i, _m.compose(_p.set(x + fx * 0.185, y + 0.02, z + fz * 0.185), _q, _s.set(0.6, 0.38, 1)));
    this.kotelot.instanceMatrix.needsUpdate = true; this.ruudut.instanceMatrix.needsUpdate = true;
    this.tvt.push({ t, i, x, y, z, vaihe: R() * 10, nop: 7 + R() * 9 });
  }

  _lamppu(t, k, kulma) {
    if (!this._vLamppu.length || !this._vJohto.length) return;
    const [x, y, z] = k((R() - 0.5) * 1.2, 2.72, (R() - 0.5) * 0.8);
    this.lamput.push({ t, i: this._vLamppu.pop(), j: this._vJohto.pop(), x, y, z, pit: 0.5 + R() * 0.35, A: 0.25 + R() * 0.35, w: 0, vaihe: R() * 6, suunta: kulma + (R() - 0.5),
      sav: [[0.85, 0.82, 0.7], [0.6, 0.15, 0.1], [0.2, 0.35, 0.3], [0.9, 0.9, 0.88]][(R() * 4) | 0], palaa: R() < 0.8 });
  }

  _kaapeli(t, k, kulma, lev) {
    if (!this._vJohto.length) return;
    const [x, y, z] = k((R() - 0.5) * lev * 0.8, 2.7, 0.6 + R() * 0.5);
    this.kaapelit.push({ t, j: this._vJohto.pop(), x, y, z, pit: 0.6 + R() * 1.1, vaihe: R() * 6, kulma, aj: R() * 2 });
  }

  _putki(t, k, kulma, lev, syv) {
    if (this.putket.length >= 12) return;
    const s = R() < 0.5 ? -1 : 1, [x, y, z] = k(s * (lev / 2 - 0.15), 0.9 + R() * 1.5, -syv / 2 + 0.6 + R() * 1.2);
    this.putket.push({ t, x, y, z, nx: -s * Math.cos(kulma), nz: s * Math.sin(kulma), ika: 0, kesto: 40 + R() * 60, aj: 0 });
  }

  /** Bathroom: pale tiles (a white grout grid of thin strips), a tub, a toilet. */
  _kylpy(t, k, kulma, lev, syv, laatikko) {
    const laatta = [[0.78, 0.82, 0.84], [0.55, 0.72, 0.74], [0.82, 0.8, 0.72]][(R() * 3) | 0], sauma = [0.92, 0.92, 0.9];
    laatikko(t, ...k(0, 1.45, -syv / 2 + 0.09), kulma, lev - 0.1, 2.6, 0.04, laatta, 1);
    for (let j = 1; j < 9; j++) laatikko(t, ...k(0, 0.15 + j * 0.3, -syv / 2 + 0.115), kulma, lev - 0.1, 0.02, 0.01, sauma, 1);
    for (let j = -4; j <= 4; j++) laatikko(t, ...k(j * 0.3, 1.45, -syv / 2 + 0.115), kulma, 0.02, 2.6, 0.01, sauma, 1);
    laatikko(t, ...k(-lev / 2 + 0.85, 0.42, -syv / 2 + 0.45), kulma, 1.6, 0.55, 0.72, [0.9, 0.9, 0.88], 1);
    laatikko(t, ...k(lev / 2 - 0.5, 0.35, -syv / 2 + 0.4), kulma, 0.38, 0.42, 0.55, [0.92, 0.92, 0.9], 1);
  }

  /** The stairwell in cross-section: two flights with a landing, the railing, the old red fire door. */
  _rappu(t, k, kulma, lev, syv, laatikko) {
    const betoni = [0.45, 0.43, 0.4], seina = [[0.55, 0.62, 0.5], [0.62, 0.55, 0.4], [0.5, 0.55, 0.6]][(R() * 3) | 0];
    laatikko(t, ...k(0, 1.45, -syv / 2 + 0.07), kulma, lev, 2.65, 0.14, seina, 0.6);
    const n = 9, aske = 1.45 / n;
    for (let i = 0; i < n; i++) {
      laatikko(t, ...k(-lev / 2 + 0.3 + i * (lev - 0.9) / n, 0.15 + i * aske + aske / 2, -0.4), kulma, (lev - 0.9) / n + 0.02, aske, 0.95, betoni, 0.85 + (i % 2) * 0.08);
      laatikko(t, ...k(-lev / 2 + 0.3 + i * (lev - 0.9) / n, 1.6 + i * aske + aske / 2, 0.55), kulma, (lev - 0.9) / n + 0.02, aske, 0.95, betoni, 0.85 + (i % 2) * 0.08);
    }
    laatikko(t, ...k(lev / 2 - 0.3, 1.5, 0.1), kulma, 0.6, 0.12, 2, betoni, 0.9);   // landing
    laatikko(t, ...k(0, 1.0, 0.08), kulma, lev - 0.6, 0.04, 0.04, [0.12, 0.12, 0.12], 1);   // railing
    laatikko(t, ...k(0, 2.45, 0.08), kulma, lev - 0.6, 0.04, 0.04, [0.12, 0.12, 0.12], 1);
    laatikko(t, ...k(-lev / 2 + 0.6, 1.2, -syv / 2 + 0.16), kulma, 0.9, 2.05, 0.08, [0.5, 0.08, 0.05], 0.9);   // fire door
    laatikko(t, ...k(-lev / 2 + 0.95, 1.15, -syv / 2 + 0.21), kulma, 0.12, 0.04, 0.04, [0.8, 0.8, 0.75], 1);
  }

  /** The building is gone (ehto = null) or the part for which ehto(x, y, z) holds. */
  poista(t, ehto = null) {
    const pois = (p) => p.t === t && (!ehto || ehto(p.x, p.y, p.z));
    for (const p of this.tvt) if (pois(p)) { this.ruudut.setMatrixAt(p.i, NOLLA); this.kotelot.setMatrixAt(p.i, NOLLA); this._vTv.push(p.i); }
    for (const p of this.lamput) if (pois(p)) { this.varjostimet.setMatrixAt(p.i, NOLLA); this.polttimot.setMatrixAt(p.i, NOLLA); this.johdot.setMatrixAt(p.j, NOLLA); this._vLamppu.push(p.i); this._vJohto.push(p.j); }
    for (const p of this.kaapelit) if (pois(p)) { this.johdot.setMatrixAt(p.j, NOLLA); this._vJohto.push(p.j); }
    this.tvt = this.tvt.filter((p) => !pois(p)); this.lamput = this.lamput.filter((p) => !pois(p));
    this.kaapelit = this.kaapelit.filter((p) => !pois(p)); this.putket = this.putket.filter((p) => !pois(p));
    for (const m of [this.ruudut, this.kotelot, this.varjostimet, this.polttimot, this.johdot]) m.instanceMatrix.needsUpdate = true;
  }

  paivita(dt) {
    if (dt <= 0) return;
    const ef = this.ef;
    this.aika += dt;
    const a = this.aika;
    if (this.tvt.length) {   // snow: the noise jumps, the picture rolls and flickers on each set in its own rhythm
      this.lumi.offset.set(Math.random(), Math.random());
      for (const p of this.tvt) {
        const v = 0.55 + 0.3 * Math.sin(a * p.nop + p.vaihe) * Math.sin(a * 2.3 + p.vaihe) + (Math.sin(a * 0.7 + p.vaihe) > 0.93 ? -0.45 : 0);
        this.ruudut.setColorAt(p.i, _c.setRGB(v, v, v * 1.05));
      }
      this.ruudut.instanceColor.needsUpdate = true;
    }
    if (this.lamput.length) {
      for (const p of this.lamput) {   // a pendulum that slowly comes to rest, the shade turned to its swing
        p.w += dt;
        const th = p.A * Math.cos(p.w * Math.sqrt(9.81 / p.pit) + p.vaihe) * Math.exp(-p.w * 0.05);
        _ax.set(Math.cos(p.suunta), 0, -Math.sin(p.suunta));
        _q.setFromAxisAngle(_ax, th);
        const ex = Math.sin(p.suunta) * Math.sin(th) * p.pit, ey = -Math.cos(th) * p.pit, ez = Math.cos(p.suunta) * Math.sin(th) * p.pit;
        this.johdot.setMatrixAt(p.j, _m.compose(_p.set(p.x + ex / 2, p.y + ey / 2, p.z + ez / 2), _q, _s.set(0.015, p.pit, 0.015)));
        this.varjostimet.setMatrixAt(p.i, _m.compose(_p.set(p.x + ex, p.y + ey - 0.06, p.z + ez), _q, _s.set(1, 1, 1)));
        this.varjostimet.setColorAt(p.i, _c.setRGB(...p.sav));
        const v = p.palaa ? (0.8 + 0.2 * Math.sin(a * 31 + p.vaihe) * (Math.sin(a * 0.9 + p.vaihe) > 0.85 ? 3 : 0.2)) : 0;
        this.polttimot.setMatrixAt(p.i, _m.compose(_p.set(p.x + ex, p.y + ey - 0.12, p.z + ez), _q, _s.setScalar(v > 0.05 ? 1 : 0)));
        this.polttimot.setColorAt(p.i, _c.setRGB(v, v, v));
      }
      for (const m of [this.johdot, this.varjostimet, this.polttimot]) m.instanceMatrix.needsUpdate = true;
      this.varjostimet.instanceColor.needsUpdate = true; this.polttimot.instanceColor.needsUpdate = true;
    }
    for (const p of this.kaapelit) {   // torn cable hanging from the ceiling, twitching, spitting sparks now and then
      const th = 0.12 * Math.sin(a * 1.7 + p.vaihe);
      _q.setFromEuler(_e.set(th, p.kulma, th * 0.6));
      this.johdot.setMatrixAt(p.j, _m.compose(_p.set(p.x, p.y - p.pit / 2, p.z), _q, _s.set(0.03, p.pit, 0.03)));
      p.aj -= dt;
      if (p.aj <= 0) {
        p.aj = 0.4 + Math.random() * Math.random() * 4;
        const y = p.y - p.pit, n = 5 + ((Math.random() * 10) | 0);
        for (let i = 0; i < n; i++) ef.tuli.lisaa({ x: p.x, y, z: p.z, vx: (Math.random() - 0.5) * 4, vy: Math.random() * 2.5, vz: (Math.random() - 0.5) * 4, nousu: -9.8, vastus: 0.6, elin: 0.25 + Math.random() * 0.5,
          k0: 0.05 + Math.random() * 0.04, k1: 0.02, a: 1, hav: 0.3, c0: [0.85, 0.92, 1], c1: [1, 0.7, 0.3], tuuli: 0 });
        ef.tuli.lisaa({ x: p.x, y, z: p.z, elin: 0.06, k0: 0.6, k1: 0.4, a: 1, hav: 0.1, c0: [0.7, 0.85, 1] });
        if (Math.random() < 0.3) ef.aani?.kipina?.(p.x, y, p.z);
      }
    }
    if (this.kaapelit.length) this.johdot.instanceMatrix.needsUpdate = true;
    for (let i = this.putket.length - 1; i >= 0; i--) {   // a burst pipe spraying out of the wall, then dribbling
      const p = this.putket[i];
      p.ika += dt; p.aj -= dt;
      if (p.ika > p.kesto) { this.putket.splice(i, 1); continue; }
      if (p.aj > 0) continue;
      const voima = p.ika < p.kesto * 0.6 ? 1 : 0.35;
      p.aj = 0.05 / voima;
      for (let k = 0; k < 2; k++) ef.savu.lisaa({ x: p.x, y: p.y, z: p.z, vx: p.nx * (2 + Math.random() * 2) * voima + (Math.random() - 0.5) * 0.6, vy: 0.5 * voima + Math.random() * 0.5, vz: p.nz * (2 + Math.random() * 2) * voima + (Math.random() - 0.5) * 0.6,
        nousu: -7, vastus: 0.6, elin: 0.9 + Math.random() * 0.5, k0: 0.06, k1: 0.25, a: 0.55, hav: 0.3, c0: [0.72, 0.8, 0.86], tuuli: 0.2 });
    }
  }
}
