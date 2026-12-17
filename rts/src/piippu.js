// The heating plant chimney west of the station comes down (IDEAT.md #9). It is scenery of ymparisto.js (no collision,
// outside the playable map), so only blasts on or beside it count: two cracks open as it weakens, then it hinges over
// its stump away from the blast, snaps in two places on the way (the top third lags behind, as real chimneys do) and
// shatters into a line of brick along the ground.
import * as THREE from 'three';
import { RAJAHTEET, TALO, PIIPPU } from './saannot.js';
import { vrng as R, clamp } from './apu.js';

const H = 48, R0 = 2.4, R1 = 1.5;
const sade = (y) => R0 + (R1 - R0) * y / H;
const TIILI = [[0.42, 0.2, 0.14], [0.5, 0.26, 0.18], [0.34, 0.15, 0.1], [0.3, 0.13, 0.09], [0.6, 0.55, 0.48]];
const POLY = [0.5, 0.36, 0.3];
const SUUNNAT = [[1, 0, 'itään'], [-1, 0, 'länteen'], [0, -1, 'pohjoiseen'], [0, 1, 'etelään']];
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _col = new THREE.Color();

/** Finds the chimneys ymparisto.js built (48 m brick cylinders). Null until the surroundings exist. */
export function luoPiiput(tuho) {
  const ymp = typeof window !== 'undefined' ? window.PELTOSAARI?.ymp : null;
  if (!ymp?.ryhma) return null;
  const rungot = [], vyot = [];
  ymp.ryhma.traverse((m) => {
    if (!m.isMesh || m.geometry?.type !== 'CylinderGeometry') return;
    if (m.geometry.parameters.height === H) rungot.push(m); else if (m.geometry.parameters.height === 1.2) vyot.push(m);
  });
  return new Piiput(tuho, ymp, rungot, vyot);
}

class Piiput {
  constructor(tuho, ymp, rungot, vyot) {
    this.T = tuho; this.ymp = ymp;
    this.tumma = new THREE.MeshStandardMaterial({ color: 0x1d1512, roughness: 1, side: THREE.DoubleSide });
    this.lista = rungot.map((runko) => ({ x: runko.position.x, z: runko.position.z, runko, hp: PIIPPU.hp, sarot: 0, tila: 0, lisat: [],
      vyot: vyot.filter((v) => Math.hypot(v.position.x - runko.position.x, v.position.z - runko.position.z) < 0.5) }));
  }

  /** A blast at (x, y, z). */
  isku(x, y, z, laji) {
    const r = RAJAHTEET[laji];
    if (!r) return;
    const ul = r.sade * 0.6 + 2.5;
    for (const p of this.lista) {
      if (p.tila) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d >= ul || y > H + 2) continue;
      p.hp -= r.talo * (1 - d / ul);
      const hy = clamp(y + 1.5, 2, H - 2), l = d || 1, nx = d ? (x - p.x) / l : 1, nz = d ? (z - p.z) / l : 0;
      this._tiilia(p.x + nx * sade(hy), hy, p.z + nz * sade(hy), nx, nz, 14);
      const tavoite = p.hp <= PIIPPU.hp * 0.33 ? 2 : p.hp <= PIIPPU.hp * 0.66 ? 1 : 0;
      while (p.sarot < tavoite) this._saro(p, p.sarot++ ? 29 + R() * 4 : 12 + R() * 4);
      if (p.hp <= 0) this._kaada(p, d > 0.5 ? -nx : R() - 0.5, d > 0.5 ? -nz : R() - 0.5);
    }
  }

  /** Brick chips and red dust knocked off the shaft. */
  _tiilia(x, y, z, nx, nz, n) {
    const ef = this.T.ef;
    for (let i = 0; i < n; i++) ef.romuKappale(x + (R() - 0.5) * 2, y + (R() - 0.5) * 3, z + (R() - 0.5) * 2, nx * (2 + R() * 6) + (R() - 0.5) * 4, R() * 4, nz * (2 + R() * 6) + (R() - 0.5) * 4, 0.14 + R() * 0.3, TIILI[(R() * 4) | 0], 16);
    for (let i = 0; i < n / 2; i++) ef.savu.lisaa({ x: x + nx, y: y + (R() - 0.5) * 3, z: z + nz, vx: nx * (1 + R() * 3), vy: -0.5 - R(), vz: nz * (1 + R() * 3), vastus: 1.2, elin: 4 + R() * 3, k0: 0.8, k1: 3.5, a: 0.45, hav: 0.35, c0: POLY, maa: true });
  }

  /** A crack right round the shaft: two dark tilted rings that cross, and a shower of chips. */
  _saro(p, y) {
    const r = sade(y) + 0.05;
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.02, 0.16 + R() * 0.2, 14, 1, true), this.tumma);
      m.position.set(p.x, y + (k ? 0.5 : 0), p.z); m.rotation.set((R() - 0.5) * 0.3, R() * 3, (R() - 0.5) * 0.3);
      p.runko.parent.add(m); p.lisat.push(m);
    }
    const a = R() * 6.283;
    this._tiilia(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, Math.cos(a), Math.sin(a), 10);
    this.T.ef.aani?.narahdus?.(p.x, y, p.z, 1);
  }

  _kaada(p, dx, dz) {
    const T = this.T, l = Math.hypot(dx, dz) || 1, K = PIIPPU.kanto;
    dx /= l; dz /= l;
    p.tila = 1; p.d = { x: dx, z: dz }; p.ika = 0; p.th = 0.03; p.w = PIIPPU.sysays;
    p.P = new THREE.Vector3(p.x + dx * sade(K), K, p.z + dz * sade(K));
    p.ax = new THREE.Vector3(dz, 0, -dx);
    p.Ms = new THREE.Matrix4();
    const parent = p.runko.parent, mat = [p.runko.material, this.tumma, this.tumma];
    const osa = (y0, y1) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(sade(y1), sade(y0), y1 - y0, 12), mat);
      m.castShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    // the stump stays, the shaft above goes in three lengths
    p.kanto = osa(0, K); p.kanto.matrix.makeTranslation(p.x, K / 2, p.z);
    const rajat = [K, 19 + R() * 3, 32 + R() * 3, H];
    p.osat = [0, 1, 2].map((i) => {
      const y0 = rajat[i], y1 = rajat[i + 1];
      return { i, y0, y1, mesh: osa(y0, y1), vapaa: false, tila: 0, p0: new THREE.Vector3(p.x, (y0 + y1) / 2, p.z), p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: 0, M: new THREE.Matrix4() };
    });
    for (const v of p.vyot) { const y = v.position.y, o = p.osat.find((q) => y >= q.y0 && y < q.y1) || p.osat[2]; o.mesh.add(v); v.position.set(0, y - o.p0.y, 0); }
    p.runko.visible = false;
    for (const m of p.lisat) m.visible = false;
    // the plume dies with it
    this.ymp.savut = this.ymp.savut.filter((s) => { const oma = Math.hypot(s.userData.x - p.x, s.userData.z - p.z) < 1; if (oma) s.visible = false; return !oma; });
    const s = SUUNNAT.reduce((a, b) => (b[0] * dx + b[1] * dz > a[0] * dx + a[1] * dz ? b : a));
    T.tapahtumat.push({ tyyppi: 'kallistuu', talo: { nimi: 'Lämpölaitoksen piippu', sisalla: [] }, suunta: s[2], x: p.x + dx * H * 0.5, z: p.z + dz * H * 0.5 });
    T.ef.aani?.sortuma?.('piippu', p.x, p.z, { korkeus: H, kesto: PIIPPU.kesto, suunta: [dx, dz] });
    for (let i = 0; i < 30; i++) { const a = R() * 6.283; this._tiilia(p.x + Math.cos(a) * sade(K), K + R() * 2, p.z + Math.sin(a) * sade(K), Math.cos(a), Math.sin(a), 2); }
    T.ef.tarisee = Math.min(3, T.ef.tarisee + 0.4);
  }

  paivita(dt) {
    for (const p of this.lista) if (p.tila === 1) this._kaatuu(p, dt);
  }

  _kaatuu(p, dt) {
    const T = this.T, ef = T.ef;
    p.ika += dt;
    if (!p.sarana) { p.w += 1.5 * 9.81 / (H - PIIPPU.kanto) * Math.sin(p.th) * dt; p.th += p.w * dt; }
    const Ms = p.Ms.makeTranslation(p.P.x, p.P.y, p.P.z).multiply(_m2.makeRotationAxis(p.ax, p.th)).multiply(_m3.makeTranslation(-p.P.x, -p.P.y, -p.P.z));
    // the shaft cannot keep up with its own fall: the top third snaps first and lags, then the middle
    for (let i = 2; i >= 1; i--) {
      const o = p.osat[i];
      if (o.vapaa) continue;
      if (p.th < PIIPPU.katkeaa[2 - i]) break;
      o.vapaa = true;
      o.p.copy(o.p0).applyMatrix4(Ms);
      o.q.setFromAxisAngle(p.ax, p.th);
      o.v.copy(p.ax).cross(_v.copy(o.p).sub(p.P)).multiplyScalar(p.w * 0.9);
      o.w = p.w * (i === 2 ? 0.45 : 0.8);
      _v.set(p.x, o.y0, p.z).applyMatrix4(Ms);
      for (let k = 0; k < 4; k++) { const a = R() * 6.283; this._tiilia(_v.x, _v.y, _v.z, Math.cos(a), Math.sin(a), 8); }
      ef.aani?.sortuma?.('katkeaa', _v.x, _v.z);
    }
    let kesken = false;
    for (const o of p.osat) {
      if (o.tila) continue;
      kesken = true;
      if (!o.vapaa) o.M.copy(Ms);
      else {
        o.v.y -= 9.81 * dt;
        o.p.addScaledVector(o.v, dt);
        o.q.premultiply(_q.setFromAxisAngle(p.ax, o.w * dt)).normalize();
        o.M.makeTranslation(o.p.x, o.p.y, o.p.z).multiply(_m2.makeRotationFromQuaternion(o.q)).multiply(_m3.makeTranslation(-o.p0.x, -o.p0.y, -o.p0.z));
      }
      // the mesh is centred on its own middle: place it there
      o.mesh.matrix.copy(o.M).multiply(_m2.makeTranslation(o.p0.x, o.p0.y, o.p0.z));
      o.mesh.updateMatrixWorld(true);
      _a.set(p.x, o.y0, p.z).applyMatrix4(o.M); _b.set(p.x, o.y1, p.z).applyMatrix4(o.M);
      const kallistus = Math.abs(_b.y - _a.y) / (o.y1 - o.y0);   // 1 = upright, 0 = lying
      const ala = Math.min(_a.y - sade(o.y0) * (1 - kallistus), _b.y - sade(o.y1) * (1 - kallistus));
      if (ala <= 0.1 && (o.vapaa || p.th > 1.2)) {
        if (!o.vapaa) {   // the hinged length is down: whatever still hangs on it lands with it
          p.sarana = true;
          for (const q of p.osat) if (!q.vapaa && !q.tila && q !== o) { q.tila = 1; q.mesh.visible = false; _a.set(p.x, q.y0, p.z).applyMatrix4(Ms); _b.set(p.x, q.y1, p.z).applyMatrix4(Ms); this._murskaa(p, q, _a.clone(), _b.clone()); }
          _a.set(p.x, o.y0, p.z).applyMatrix4(o.M); _b.set(p.x, o.y1, p.z).applyMatrix4(o.M);
        }
        o.tila = 1; o.mesh.visible = false;
        this._murskaa(p, o, _a.clone(), _b.clone());
      }
    }
    // the hinge grinds brick to dust while it goes
    p.aj = (p.aj || 0) - dt;
    if (p.aj <= 0 && !p.sarana) {
      p.aj = 0.08;
      for (let i = 0; i < 3; i++) ef.savu.lisaa({ x: p.P.x + (R() - 0.5) * 3, y: p.P.y + (R() - 0.5), z: p.P.z + (R() - 0.5) * 3, vx: p.d.x * (1 + R() * 3) + (R() - 0.5) * 2, vy: -0.5 + R(), vz: p.d.z * (1 + R() * 3) + (R() - 0.5) * 2, vastus: 1, elin: 5 + R() * 4, k0: 0.8, k1: 3.5 + R() * 2, a: 0.4, hav: 0.3, c0: POLY, maa: true });
      if (R() < 0.6) ef.romuKappale(p.P.x, p.P.y, p.P.z, p.d.x * (1 + R() * 4) + (R() - 0.5) * 3, R() * 2, p.d.z * (1 + R() * 4) + (R() - 0.5) * 3, 0.15 + R() * 0.3, TIILI[(R() * 4) | 0], 14);
    }
    if (kesken && p.ika < 20) return;
    p.tila = 2;
    for (const o of p.osat) { o.mesh.visible = false; }
    ef.lahde({ laji: 'kytee', x: p.x, y: PIIPPU.kanto, z: p.z, sade: 1.5, kesto: 120 });
  }

  /** A length of the shaft hits the ground between a and b: it bursts into brick that rolls on, a line of rubble, red dust. */
  _murskaa(p, o, a, b) {
    const T = this.T, ef = T.ef, L = (o.y1 - o.y0), d = p.d, osuus = L / H;
    a.y = 0; b.y = 0;
    const nop = o.vapaa ? Math.hypot(o.v.x, o.v.z) : 4;
    // rubble line
    const n = Math.round(L * 9);
    for (let i = 0; i < n && T.raunio.count < T.raunio.instanceMatrix.count; i++) {
      const f = R(), lev = sade(o.y0 + (o.y1 - o.y0) * f) * 1.6, sivu = (R() + R() - 1) * lev, eteen = R() * R() * 5;
      const koko = 0.16 + R() * R() * R() * 1.3, keski = 1 - Math.abs(sivu) / lev;
      _q.setFromEuler(_e.set(R() * 3, R() * 3, R() * 3));
      _m.compose(_v.set(a.x + (b.x - a.x) * f - d.z * sivu + d.x * eteen, 0.1 + R() * 1.5 * keski, a.z + (b.z - a.z) * f + d.x * sivu + d.z * eteen), _q, _s.set(koko * (0.6 + R()), koko * (0.4 + R() * 0.5), koko * (0.6 + R())));
      const c = TIILI[(R() * TIILI.length) | 0], g = 0.75 + R() * 0.5;
      T.raunio.setMatrixAt(T.raunio.count, _m); T.raunio.setColorAt(T.raunio.count++, _col.setRGB(c[0] * g, c[1] * g, c[2] * g));
    }
    T.raunio.instanceMatrix.needsUpdate = true; T.raunio.instanceColor.needsUpdate = true;
    // bricks that fly and roll on along the fall
    if (T.fys) for (let i = 0; i < Math.round(L * 2.6); i++) {
      const f = R(), iso = R() < 0.25, hk = iso ? 0.4 + R() * 0.6 : 0.12 + R() * 0.2;
      T.fys.pala({ x: a.x + (b.x - a.x) * f + (R() - 0.5) * 2, y: 0.6 + R() * 2.2, z: a.z + (b.z - a.z) * f + (R() - 0.5) * 2, hx: hk, hy: iso ? hk * 0.7 : 0.07 + R() * 0.05, hz: iso ? hk * 0.8 : hk * 0.5,
        vx: d.x * (nop * 0.5 + R() * 9) + (R() - 0.5) * 7, vy: 1 + R() * 6, vz: d.z * (nop * 0.5 + R() * 9) + (R() - 0.5) * 7, vari: TIILI[(R() * TIILI.length) | 0], tiheys: 1.8 });
    }
    // dust: thrown up along the line and rolling out to both sides, a trail drawn on the ground
    for (let i = 0; i < Math.round(L * 3.2); i++) {
      const f = R(), puoli = R() < 0.5 ? 1 : -1, v = 4 + R() * 9, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      ef.savu.lisaa({ x, y: 0.5 + R() * 2, z, vx: -d.z * puoli * v + d.x * (1 + R() * 4), vy: 0.5 + R() * 3, vz: d.x * puoli * v + d.z * (1 + R() * 4), vastus: 0.7, nousu: 0.05, elin: 10 + R() * 8, k0: 1.6 + R(), k1: 6 + R() * 5, a: 0.3, hav: 0.4, c0: [POLY[0] * 0.7, POLY[1] * 0.7, POLY[2] * 0.7], c1: POLY, maa: true });
      if (i % 4 === 0) ef.pilvet.lisaa({ x, y: 1 + R() * 2, z, vx: -d.z * puoli * v * 0.5 + d.x * 2, vy: 1 + R() * 3, vz: d.x * puoli * v * 0.5 + d.z * 2, vastus: 0.8, nousu: 0.06, elin: 7 + R() * 6, k0: 1 + R(), k1: 3 + R() * 3, a: i % 12 === 0 ? 0.95 : 0.45, hav: 0.4, litea: 0.7, c0: [POLY[0] * 0.7, POLY[1] * 0.7, POLY[2] * 0.7], c1: POLY, maa: true });
      if (i % 2 === 0) ef.romuKappale(x, 1 + R() * 2, z, d.x * (3 + R() * 9) + (R() - 0.5) * 12, 2 + R() * 8, d.z * (3 + R() * 9) + (R() - 0.5) * 12, 0.15 + R() * 0.4, TIILI[(R() * 4) | 0], 24);
    }
    for (let i = 0; i < 3; i++) { const f = R(); ef.noki.lisaa(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, 5 + R() * 5); }
    ef.tarisee = Math.min(3, ef.tarisee + 0.5 + osuus * 2);
    const kx = (a.x + b.x) / 2, kz = (a.z + b.z) / 2;
    if (ef.renkaat) { const rengas = ef.renkaat.reduce((p0, q) => (q.t / q.kesto > p0.t / p0.kesto ? q : p0)); Object.assign(rengas, { t: 0, kesto: 1.5, R: 14 + L }); rengas.m.position.set(kx, 0.3, kz); rengas.m.visible = true; }
    T._esineetLahella(kx, kz, L / 2 + 4, (e) => T._esine(e, 0.3, e.x - d.x * 3, e.z - d.z * 3));
    T.tapahtumat.push({ tyyppi: 'kaatuminen', x: kx, z: kz, ux: d.x, uz: d.z, pit: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 2, lev: 3.5, vahinko: TALO.sortuma_vahinko * 1.4 });
  }
}
