// The car park chain reaction (IDEAT.md #33). A burning car does not just sit there: its tyres burst one by one, the
// tank may go (the bonnet flies, the wreck hops), and after a few seconds the fire jumps to the cars parked beside
// it, so a row goes up car by car. Wrecks that burn out where they stood stay as cover and obstacles; the ones that
// blew up have moved and block nothing. Behind the shopping centre stands a cage of gas cylinders (fictional).
import * as THREE from 'three';
import { AUTOPALO } from './saannot.js';
import { vrng as R, clamp } from './apu.js';

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();

export class Autopalo {
  constructor(tuho, scene) {
    this.T = tuho; this.scene = scene;
    this.palavat = [];
    this.rajahdykset = [];   // recent tank explosions {x, z, polvi, t}: a car lit by one continues that chain
    this.aika = 0;
    this._kaasu();
  }

  /** Car e starts to burn after `viive` s (lit by a neighbour's fire or blast). polvi = how far down the chain it is. */
  sytyta(e, { viive = 0, polvi = 0 } = {}) {
    if (e.tila >= 2 || e._syttyy || this.palavat.length >= AUTOPALO.max) return;
    e._syttyy = true;
    this.palavat.push({ e, ika: -viive, polvi, palaa: false });
  }

  /** Car e was wrecked by a blast and burns already: from here on it behaves like any burning car. */
  palaa(e, polvi = 0) {
    if (e._syttyy || this.palavat.length >= AUTOPALO.max) return;
    e._syttyy = true;
    this.palavat.push(this._alusta({ e, ika: 0, polvi, palaa: true, romu: true }));
  }

  /** Which link of a chain a car-wreck blast at (x, z) belongs to. */
  polvi(x, z) {
    let p = 0;
    for (const r of this.rajahdykset) if (Math.hypot(r.x - x, r.z - z) < 2.5) p = Math.max(p, r.polvi);
    return p;
  }

  _alusta(p) {
    p.renkaat = [0, 1, 2, 3].map(() => 1 + R() * 5.5).sort((a, b) => a - b);
    p.puhjenneet = 0;
    p.leviaa = AUTOPALO.leviaa[0] + R() * (AUTOPALO.leviaa[1] - AUTOPALO.leviaa[0]);
    p.rajahtaa = !p.romu && R() < AUTOPALO.rajahtaa ? 3.5 + R() * 4.5 : Infinity;
    p.kallistus = 0;
    return p;
  }

  paivita(dt) {
    if (dt <= 0) return;
    const T = this.T, ef = T.ef;
    this.aika += dt;
    this.rajahdykset = this.rajahdykset.filter((r) => this.aika - r.t < 12);
    for (let i = this.palavat.length - 1; i >= 0; i--) {
      const p = this.palavat[i], e = p.e;
      p.ika += dt;
      if (p.ika < 0) { if (e.tila >= 2) this.palavat.splice(i, 1); continue; }
      if (!p.palaa) {   // it catches: a small fire that grows
        if (e.tila >= 2) { this.palavat.splice(i, 1); continue; }
        p.palaa = true; this._alusta(p);
        e.tila = 2; e.paikallaan = true;
        T._asetaVari(e, 0.42, 0.38, 0.34);
        e.palo = ef.lahde({ laji: 'palo', x: e.x, y: e.y + 0.8, z: e.z, sade: 1.2, teho: 0.3, kesto: 28 + R() * 28, luonne: R() < 0.4 ? 'roihu' : undefined });
        ef.aani?.autoSyttyy?.(e.x, e.z);
        for (let k = 0; k < 5; k++) ef.savu.lisaa({ x: e.x + (R() - 0.5) * 2, y: e.y + 0.8, z: e.z + (R() - 0.5) * 2, vy: 1.5 + R(), vastus: 0.5, elin: 5 + R() * 3, k0: 0.8, k1: 3.5, a: 0.5, hav: 0.4, c0: [0.08, 0.075, 0.07] });
      }
      if (e.palo && !p.romu && e.palo.teho < 0.85) {
        e.palo.teho = Math.min(0.85, e.palo.teho + dt * 0.14);
        if (p.ika > 4 && !p.musta) { p.musta = true; T._asetaVari(e, 0.11, 0.1, 0.09); }
      }
      const paikalla = e.paikallaan && !(e.fys && !e.fys.valmis) && !e.fysBody;
      // tyres go one by one: a bang of black smoke at a corner, the car drops on that rim
      while (p.puhjenneet < 4 && p.ika >= p.renkaat[p.puhjenneet]) {
        const k = p.puhjenneet++, sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1;
        const wx = e.x + sx * 0.9 + sz * 0.3, wz = e.z + sz * 1.2;
        for (let j = 0; j < 7; j++) ef.savu.lisaa({ x: wx, y: 0.3, z: wz, vx: sx * (2 + R() * 4) + (R() - 0.5) * 2, vy: 0.5 + R() * 1.5, vz: sz * (1 + R() * 3) + (R() - 0.5) * 2, vastus: 1.6, elin: 2.5 + R() * 2.5, k0: 0.5, k1: 2.4 + R(), a: 0.65, hav: 0.3, c0: [0.04, 0.04, 0.04], maa: true });
        for (let j = 0; j < 5; j++) ef.tuli.lisaa({ x: wx, y: 0.3, z: wz, vx: sx * (2 + R() * 5), vy: 1 + R() * 3, vz: sz * (2 + R() * 5), nousu: -8, vastus: 0.5, elin: 0.4 + R() * 0.4, k0: 0.08, k1: 0.03, a: 1, hav: 0.4, c0: [1, 0.8, 0.5], c1: [1, 0.4, 0.1], tuuli: 0 });
        ef.romuKappale(wx, 0.4, wz, sx * (3 + R() * 5), 2 + R() * 3, sz * (2 + R() * 4), 0.25 + R() * 0.15, [0.03, 0.03, 0.03], 20, 1);
        ef.valo(wx, 0.5, wz, 500, 0.08, 0xffb070);
        ef.aani?.sortuma?.('rengas', wx, wz);
        if (paikalla) {
          p.kallistus += sx * 0.022;
          T._asetaMatriisi(e, _m.makeTranslation(e.x, e.y - 0.055 * p.puhjenneet, e.z).multiply(_m2.makeRotationZ(p.kallistus)).multiply(_m3.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus));
        }
      }
      // the fire jumps to the cars parked beside it
      if (!p.levinnyt && p.ika >= p.leviaa) {
        p.levinnyt = true;
        const tod = AUTOPALO.tod * Math.pow(AUTOPALO.hiipuu, p.polvi);
        T._esineetLahella(e.x, e.z, AUTOPALO.vali, (q) => { if (q !== e && q.laji === 'auto' && q.tila === 0 && R() < tod) this.sytyta(q, { viive: R() * 1.5, polvi: p.polvi + 1 }); });
      }
      // the tank: a fuel fireball, the bonnet goes flying, the wreck hops and no longer stands where it blocked the way
      if (p.ika >= p.rajahtaa) {
        p.rajahtaa = Infinity;
        this.rajahdykset.push({ x: e.x, z: e.z, polvi: p.polvi, t: this.aika });
        T.tapahtumat.push({ tyyppi: 'sivurajahdys', x: e.x, z: e.z, viive: 0, e });
        if (T.fys) {
          const c = T.murskaVari({ vari: [0.2, 0.2, 0.22], korosteet: [] });
          T.fys.pala({ x: e.x, y: e.y + 1.3, z: e.z, hx: 0.7, hy: 0.03, hz: 0.55, vx: (R() - 0.5) * 6, vy: 9 + R() * 6, vz: (R() - 0.5) * 6, wx: (R() - 0.5) * 12, wz: (R() - 0.5) * 12, vari: [0.14, 0.13, 0.13], tiheys: 1.5 });
          for (let k = 0; k < 3; k++) T.fys.pala({ x: e.x + (R() - 0.5), y: e.y + 0.8, z: e.z + (R() - 0.5) * 2, hx: 0.3 + R() * 0.3, hy: 0.03, hz: 0.2 + R() * 0.3, vx: (R() - 0.5) * 12, vy: 4 + R() * 7, vz: (R() - 0.5) * 12, vari: c, tiheys: 2 });
        }
        for (let k = 0; k < 10; k++) ef.tulimassa.lisaa({ x: e.x + (R() - 0.5) * 2, y: e.y + 0.8 + R(), z: e.z + (R() - 0.5) * 2, vx: (R() - 0.5) * 5, vy: 3 + R() * 6, vz: (R() - 0.5) * 5, vastus: 1.4, nousu: 3, elin: 0.7 + R() * 0.7, k0: 1.2 + R(), k1: 3 + R() * 1.5, kuumuus: 1 });
        if (paikalla) { e.paikallaan = false; T._lennata(e, e.x + (R() - 0.5) * 2, e.z + (R() - 0.5) * 2, 0.55 + R() * 0.3); T._vapauta(e); }
        T._asetaVari(e, 0.11, 0.1, 0.09);
        if (e.palo) e.palo.teho = 1;
        ef.aani?.sortuma?.('autoketju', e.x, e.z, { i: p.polvi });
      }
      if (p.ika > 9 && p.puhjenneet >= 4 && p.levinnyt && p.rajahtaa === Infinity) this.palavat.splice(i, 1);
    }
    if (this.kaasu && this.kaasu.viive > 0 && (this.kaasu.viive -= dt) <= 0) this._kaasuRajahtaa();
  }

  // ---------------------------------------------------------------------------------------------- the gas cage
  _kaasu() {
    const [x, z, kierto] = AUTOPALO.kaasu, g = new THREE.Group();
    const kehys = new THREE.MeshStandardMaterial({ color: 0x2f4a38, roughness: 0.8, metalness: 0.3 });
    const palkki = (sx, sy, sz, px, py, pz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), kehys); m.position.set(px, py, pz); m.castShadow = true; g.add(m); };
    for (const px of [-1.1, 0, 1.1]) for (const pz of [-0.45, 0.45]) palkki(0.05, 1.9, 0.05, px, 0.95, pz);
    for (const py of [0.1, 0.95, 1.9]) { for (const pz of [-0.45, 0.45]) palkki(2.25, 0.05, 0.05, 0, py, pz); for (const px of [-1.1, 1.1]) palkki(0.05, 0.05, 0.95, px, py, 0); }
    palkki(2.3, 0.04, 1, 0, 1.94, 0);
    const pullo = new THREE.CylinderGeometry(0.15, 0.15, 1.15, 10), vari = [0x7c8a94, 0x8f2a22, 0x7c8a94, 0x3d5f8a, 0x8f2a22, 0x7c8a94];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(pullo, new THREE.MeshStandardMaterial({ color: vari[i], roughness: 0.5, metalness: 0.5 }));
      m.position.set(-0.8 + (i % 4) * 0.52, 0.68, i < 4 ? -0.18 : 0.2); m.castShadow = true; g.add(m);
    }
    const kyltti = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshStandardMaterial({ color: 0xd8b21c, roughness: 0.7 }));
    kyltti.position.set(0, 1.45, 0.48); g.add(kyltti);
    g.position.set(x, 0, z); g.rotation.y = kierto;
    this.scene.add(g);
    this.kaasu = { x, z, ryhma: g, hp: AUTOPALO.kaasu_hp, viive: 0, mennyt: false };
  }

  /** A blast at (x, y, z) of `teho` (RAJAHTEET talo-damage) reaching `sade` m: the cage takes it. */
  isku(x, y, z, teho, sade) {
    const k = this.kaasu;
    if (!k || k.mennyt || k.viive > 0) return;
    const d = Math.hypot(k.x - x, k.z - z), ul = sade * 0.8 + 2;
    if (d >= ul || y > 6) return;
    k.hp -= teho * (1 - d / ul);
    if (k.hp <= 0) k.viive = 0.25 + R() * 0.5;   // a hiss, then it goes
    else for (let i = 0; i < 4; i++) this.T.ef.tuli.lisaa({ x: k.x, y: 1, z: k.z, vx: (R() - 0.5) * 6, vy: 2 + R() * 4, vz: (R() - 0.5) * 6, nousu: -8, vastus: 0.5, elin: 0.5, k0: 0.08, k1: 0.03, a: 1, hav: 0.4, c0: [1, 0.85, 0.6], c1: [1, 0.4, 0.1], tuuli: 0 });
  }

  _kaasuRajahtaa() {
    const T = this.T, ef = T.ef, k = this.kaasu, { x, z } = k;
    k.mennyt = true; k.ryhma.visible = false;
    for (let i = 0; i < 3; i++) T.tapahtumat.push({ tyyppi: 'sivurajahdys', x: x + (R() - 0.5) * 3, z: z + (R() - 0.5) * 3, viive: i * 0.22 });
    // the gas cloud: a rolling ball of fire that lifts off the ground and turns to a black mushroom
    for (let i = 0; i < 46; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * 4.5, v = 2 + R() * 6;
      ef.tulimassa.lisaa({ x: x + Math.cos(a) * d, y: 1 + R() * 3, z: z + Math.sin(a) * d, vx: Math.cos(a) * v, vy: 3 + R() * 8, vz: Math.sin(a) * v, vastus: 1.1, nousu: 4.5, elin: 1.3 + R() * 1.3, k0: 2.6 + R() * 2, k1: 6 + R() * 3, kuumuus: 0.9 + R() * 0.1 });
    }
    for (let i = 0; i < 26; i++) {
      const a = R() * 6.283, d = R() * 4;
      ef.savu.lisaa({ x: x + Math.cos(a) * d, y: 3 + R() * 4, z: z + Math.sin(a) * d, vx: Math.cos(a) * 2, vy: 6 + R() * 5, vz: Math.sin(a) * 2, vastus: 0.4, nousu: 0.5, elin: 12 + R() * 8, k0: 3, k1: 11 + R() * 6, a: 0.6, hav: 0.5, c0: [0.05, 0.045, 0.04], c1: [0.28, 0.27, 0.26], tuuli: 1.4 });
    }
    // cylinders take off like rockets
    for (let i = 0; i < 6; i++) { const a = R() * 6.283, v = 4 + R() * 12; ef.romuKappale(x, 1.2, z, Math.cos(a) * v, 13 + R() * 14, Math.sin(a) * v, 0.75, i % 2 ? [0.5, 0.14, 0.11] : [0.45, 0.5, 0.54], 40, 2); }
    if (T.fys) for (let i = 0; i < 8; i++) T.fys.pala({ x: x + (R() - 0.5) * 2, y: 1 + R(), z: z + (R() - 0.5), hx: 0.5 + R() * 0.5, hy: 0.025, hz: 0.03, vx: (R() - 0.5) * 16, vy: 5 + R() * 9, vz: (R() - 0.5) * 16, vari: [0.12, 0.2, 0.15], tiheys: 2 });
    ef.lahde({ laji: 'palo', x, y: 0.4, z, sade: 2.4, teho: 1, kesto: 50, luonne: 'roihu' });
    ef.valo(x, 3, z, 4000, 0.6, 0xff9a40);
    ef.tarisee = Math.min(3, ef.tarisee + 1.2);
    for (let i = 0; i < 4; i++) ef.noki.lisaa(x + (R() - 0.5) * 6, z + (R() - 0.5) * 6, 6 + R() * 6);
    ef.aani?.sortuma?.('kaasu', x, z);
  }
}
