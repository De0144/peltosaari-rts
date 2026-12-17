// Soldiers, squads and tanks (data) + instanced rendering of the little soldiers.
import * as THREE from 'three';
import { ROOLIT, ASEET, SOTILAS, VAUNU, PUOLEN_VARI } from './saannot.js';
import { vrng } from './apu.js';
import { Keilat } from './keilat.js';

let seuraavaId = 1;

const KUTSUT = ['KARHU', 'SUSI', 'ILVES', 'HAUKKA', 'NÄÄTÄ', 'KOTKA', 'AHMA', 'KETTU', 'MÄYRÄ', 'HIRVI', 'KORPPI', 'PÖLLÖ', 'SAUKKO', 'HAUKI', 'KYY', 'VARIS', 'KIMALAINEN', 'PIISAMI', 'TEERI'];
export const ARVOT = ['ALOKKAAT', 'KOKENEET', 'VETERAANIT', 'ELIITTI'];
export class Ryhma {
  constructor(puoli, tyyppi) {
    this.id = seuraavaId++; this.puoli = puoli; this.tyyppi = tyyppi; this.jasenet = []; this.vaunu = null;
    this.tavoite = null;     // AI: building it is sent to
    this.kutsu = KUTSUT[this.id % KUTSUT.length];   // radio call sign
  }
  get elossa() { return this.vaunu ? (this.vaunu.hp > 0 ? [this.vaunu] : []) : this.jasenet.filter((s) => s.tila !== 'kuollut'); }
  get keski() {
    const e = this.elossa; if (!e.length) return null;
    let x = 0, z = 0; for (const s of e) { x += s.x; z += s.z; }
    return { x: x / e.length, z: z / e.length };
  }
}

export class Sotilas {
  constructor(puoli, rooli, ryhma, x, z) {
    this.id = seuraavaId++; this.puoli = puoli; this.rooli = rooli; this.r = ROOLIT[rooli]; this.ase = ASEET[this.r.ase];
    this.ryhma = ryhma; this.x = x; this.z = z; this.y = 0; this.suunta = 0;
    this.hp = this.r.hp; this.hpMax = this.r.hp; this.tila = 'ok';
    this.asento = 'seiso'; this.asentoTila = 'auto'; this.tulitus = 'vapaa';
    this.lama = 0;
    this.polku = null; this.pi = 0; this.liikkuu = false; this.juoksee = false;
    this.kasky = null;
    this.kohde = null; this.kohdeNakyy = false; this.havAj = vrng() * 0.4; this.tahtaus = 0; this.sarja = 0; this.aseAj = 0;
    this.suoja = null; this.suojaAj = 0;
    this.talo = null;
    this.kranaatit = this.r.kranaatit || 0; this.savut = this.r.savut || 0; this.sinko = this.r.sinko || 0;
    this.kranAj = 0; this.sinkoAj = 0; this.heitinAj = 0;
    this.vuoto = 0; this.hoitaja = null; this.raahaaja = null; this.raahattava = null; this.vuotoSeis = false; this.apuAj = 0;
    this.vaihe = vrng() * 6; this.kuoli = 0; this.lento = null;
    this.nahty = [-99, -99];
    this.uhka = null;
    this.valittu = false;
    this.verijalki = 0;
  }
  get elossa() { return this.tila !== 'kuollut'; }
  get toimii() { return this.tila === 'ok'; }
  silma() { return SOTILAS.silma[this.talo ? 'seiso' : this.asento]; }
  rinta() { return SOTILAS.rinta[this.asento]; }
}

export class Vaunu {
  constructor(puoli, ryhma, x, z) {
    this.id = seuraavaId++; this.puoli = puoli; this.ryhma = ryhma; this.vaunu = true;
    this.x = x; this.z = z; this.y = 0; this.suunta = 0; this.torni = 0;
    this.hp = VAUNU.hp; this.hpMax = VAUNU.hp; this.tila = 'ok';
    this.polku = null; this.pi = 0; this.liikkuu = false; this.nopeus = 0;
    this.kasky = null; this.kohde = null; this.kohdeNakyy = false; this.havAj = 0; this.tykkiAj = 2; this.kkAj = 0; this.sarja = 0;
    this.nahty = [-99, -99]; this.valittu = false; this.asentoTila = 'auto'; this.tulitus = 'vapaa';
    this.ase = ASEET[VAUNU.kk];
    this.lama = 0;
  }
  get elossa() { return this.tila !== 'kuollut'; }
  get toimii() { return this.tila === 'ok'; }
  silma() { return 2.6; }
  rinta() { return 1.3; }
}

// --------------------------------------------------------------------------------------------- rendering
const VAATE = [[0.19, 0.21, 0.15], [0.11, 0.1, 0.1]];     // dark olive tactical vs. black rebel clothing (reference boards)
const KYPARA = [[0.21, 0.23, 0.17], [0.08, 0.075, 0.075]];
const IHO = [0.75, 0.6, 0.5];
// goggles / mask lenses (reference boards: faceless soldiers, red eyes): HDR colours so they read at RTS zoom
const SILMA = [[0.04, 0.5, 1.25], [1.5, 0.1, 0.04]];
// silhouettes through buildings/trees (additive, drawn only where something is in front)
const HAAMU = [[0.007, 0.03, 0.048], [0.055, 0.009, 0.006]];   // additive in linear HDR: small values already read clearly

export class SotilasPiirto {
  constructor(scene, max = 1000) {
    this.max = max;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const luo = (geo, n = max) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color()); scene.add(m); return m; };
    // rounder low-poly body parts (same centres/extents as the old boxes, so the poses stay valid)
    const torso = new THREE.CylinderGeometry(0.235, 0.18, 0.62, 6); torso.rotateY(Math.PI / 6); torso.scale(1, 1, 0.62);
    this.vartalo = luo(torso);
    this.paa = luo(new THREE.SphereGeometry(0.15, 8, 6));
    this.jalat = luo(new THREE.CylinderGeometry(0.09, 0.07, 0.84, 6), max * 2);
    this.ase = luo(new THREE.BoxGeometry(0.07, 0.08, 0.95));
    this.reppu = luo(new THREE.BoxGeometry(0.32, 0.36, 0.16));
    const kasi = new THREE.CylinderGeometry(0.058, 0.05, 0.46, 6); kasi.rotateX(Math.PI / 2);
    this.kadet = luo(kasi, max * 2);
    // lenses: unlit, so they glow in shadow and at night-dark grades
    const sm = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
    // gold stripe on the helmets of experienced squads (level 2+: veterans)
    this.raita = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.05, 0.34), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.05, 0.2) }), max);
    this.raita.frustumCulled = false; this.raita.count = 0; scene.add(this.raita);
    // night: a faint side-coloured ring under every man so he can be picked out from high up
    const yg = new THREE.RingGeometry(0.42, 0.62, 14); yg.rotateX(-Math.PI / 2);
    this.yorenkaat = new THREE.InstancedMesh(yg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: false }), max);
    this.yorenkaat.frustumCulled = false; this.yorenkaat.count = 0; this.yorenkaat.renderOrder = 3; this.yorenkaat.setColorAt(0, new THREE.Color()); scene.add(this.yorenkaat);
    this.silmat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.055, 0.05), sm, max);
    this.silmat.frustumCulled = false; this.silmat.count = 0; this.silmat.setColorAt(0, new THREE.Color()); scene.add(this.silmat);
    // occluded units show as a faint team-coloured silhouette (shares the instance matrices of the real parts)
    const hm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.GreaterDepth, toneMapped: false, fog: false });
    this.haamut = [this.vartalo, this.paa, this.jalat, this.kadet].map((m) => {
      const h = new THREE.InstancedMesh(m.geometry, hm, m.instanceMatrix.count);
      h.instanceMatrix = m.instanceMatrix;
      h.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      h.frustumCulled = false; h.count = 0; h.renderOrder = 6;
      scene.add(h);
      return { h, m, kaksi: m === this.jalat || m === this.kadet };
    });
    // selection rings
    const rg = new THREE.RingGeometry(0.55, 0.72, 20); rg.rotateX(-Math.PI / 2);
    this.renkaat = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }), max);
    this.renkaat.count = 0; this.renkaat.frustumCulled = false; this.renkaat.renderOrder = 3;
    this.renkaat.setColorAt(0, new THREE.Color());
    scene.add(this.renkaat);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._c = new THREE.Color();
    this._juuri = new THREE.Matrix4(); this._osa = new THREE.Matrix4(); this._apu = new THREE.Matrix4();
    this.keilat = new Keilat(scene);   // weapon lights at night
  }

  _aseta(mesh, i, x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
    // local part transform relative to this._juuri
    this._e.set(rx, ry, rz, 'YXZ');
    this._q.setFromEuler(this._e);
    this._p.set(x, y, z); this._s.set(sx, sy, sz);
    this._osa.compose(this._p, this._q, this._s);
    this._m.multiplyMatrices(this._juuri, this._osa);
    mesh.setMatrixAt(i, this._m);
  }

  paivita(sotilaat, nakyvissa, aika) {
    let n = 0, nr = 0, nk = 0, ny = 0;
    const yo = !!window.PELTOSAARI?.peli?.yo;
    const c = this._c;
    // the living first, corpses after: corpses pile up in the list over a long game and must never push
    // newly bought soldiers past the instance limit (they would become invisible)
    for (let vaihe = 0; vaihe < 2; vaihe++) for (const s of sotilaat) {
      if (s.talo || (s.tila === 'kuollut') !== (vaihe === 1) || !nakyvissa(s)) continue;
      if (n >= this.max) break;
      const p = s.puoli;
      // root: position + heading (+ ragdoll flight)
      let y = s.y;
      this._e.set(0, s.suunta, 0, 'YXZ'); this._q.setFromEuler(this._e);
      this._p.set(s.x, y, s.z); this._s.set(1, 1, 1);
      this._juuri.compose(this._p, this._q, this._s);
      // falling: the lying pose starts upright, pivoting at the feet, and drops with gravity
      const putoaa = aika - (s._maahan ?? -9);
      if (putoaa >= 0 && putoaa < 0.5 && (s.tila !== 'ok') && !s.lento) {
        const k = 1 - (putoaa / 0.5) ** 2;
        this._juuri.multiply(this._osa.makeTranslation(0, 0, -0.85)).multiply(this._apu.makeRotationX(-k * 1.45)).multiply(this._osa.makeTranslation(0, 0, 0.85));
      }
      const kuollut = s.tila === 'kuollut', kaatunut = s.tila === 'kaatunut';
      const lieju = kuollut ? 0.55 : 1;
      if (kuollut || kaatunut || s.asento === 'maassa') {
        const selalla = kuollut && (s.id % 2 === 0);
        const kierto = selalla ? -Math.PI / 2 : Math.PI / 2;
        const ryomi = (!kuollut && s.liikkuu) ? Math.sin(aika * 6 + s.vaihe) * 0.25 : 0;
        const lentoY = s.lento ? s.lento.y : 0;
        this._aseta(this.vartalo, n, 0, 0.16 + lentoY, 0.15, kierto, 0, 0);
        this._aseta(this.paa, n, 0, 0.2 + lentoY, 0.62, 0, 0, 0, 1, 0.85, 1);
        this._aseta(this.reppu, n, 0, selalla ? 0.05 : 0.3 + lentoY, 0.12, kierto, 0, 0);
        this._aseta(this.jalat, 2 * n, -0.11 - (kuollut ? 0.08 : 0), 0.1 + lentoY, -0.52, kierto + ryomi, 0, kuollut ? -0.25 : 0);
        this._aseta(this.jalat, 2 * n + 1, 0.11 + (kuollut ? 0.1 : 0), 0.1 + lentoY, -0.52, kierto - ryomi, 0, kuollut ? 0.3 : 0);
        if (kuollut) this._aseta(this.ase, n, 0.45, 0.05, 0.3, 0, 1.2, 0);
        else this._aseta(this.ase, n, 0.12, 0.22, 0.85, 0.05, 0, 0);
        this._aseta(this.kadet, 2 * n, 0.2, 0.14 + lentoY, kuollut ? 0.42 : 0.62, kuollut ? 0.3 : 0.1, kuollut ? 0.9 : 0.15, 0);
        this._aseta(this.kadet, 2 * n + 1, -0.18, 0.14 + lentoY, kuollut ? 0.35 : 0.66, kuollut ? -0.2 : 0.1, kuollut ? -1.1 : -0.25, 0);
        this._aseta(this.silmat, n, 0, 0.24 + lentoY, 0.77, 0, 0, 0);
      } else {
        const kyykky = s.asento === 'kyykky';
        const askel = s.liikkuu ? aika * (s.juoksee ? 11 : 7) + s.vaihe : 0;
        const kava = s.liikkuu ? Math.sin(askel) * (kyykky ? 0.45 : s.juoksee ? 0.8 : 0.55) : 0;
        // body rises twice per stride; breathing when standing still
        const keinu = s.liikkuu ? Math.abs(Math.cos(askel)) * (s.juoksee ? 0.09 : 0.05) - 0.03 : Math.sin(aika * 1.8 + s.vaihe) * 0.008;
        const lantio = (kyykky ? 0.55 : 0.86) + keinu;
        const rekyyli = Math.max(0, 1 - (aika - (s._ampui ?? -9)) / 0.11);
        const nojaa = (s.liikkuu && s.juoksee ? 0.25 : 0.05) + (kyykky ? 0.3 : 0) - rekyyli * 0.09;
        this._aseta(this.vartalo, n, 0, lantio + 0.31, 0.04 + nojaa * 0.2, nojaa, 0, 0);
        this._aseta(this.paa, n, 0, lantio + 0.76, 0.12 + nojaa * 0.4, 0, 0, 0, 1, 0.85, 1);
        this._aseta(this.reppu, n, 0, lantio + 0.37, -0.2 + nojaa * 0.1, nojaa, 0, 0);
        const jy = kyykky ? 0.65 : 1;
        // legs swing from the hip (the cylinder's centre hangs 0.42 below it), standing still keeps a slight stance
        for (const [puoli, dx] of [[0, -0.11], [1, 0.11]]) {
          const rx = (puoli ? -kava : kava) + (kyykky ? (puoli ? 0.5 : -0.9) : s.liikkuu ? 0 : (puoli ? 0.09 : -0.09));
          this._aseta(this.jalat, 2 * n + puoli, dx, lantio - 0.42 * jy * Math.cos(rx), (kyykky ? (puoli ? -0.12 : 0.18) : 0) - 0.42 * jy * Math.sin(rx), rx, 0, 0, 1, jy, 1);
        }
        const tahtaa = s.kohde && s.kohdeNakyy && !(s.liikkuu && s.juoksee);
        // aiming brings the rifle up to the eyes; on the move it swings with the stride, pointed down
        const ky = tahtaa ? 0.58 : 0.42, tz = -rekyyli * 0.09, heilu = s.liikkuu && !tahtaa ? Math.sin(askel) * 0.07 : 0;
        this._aseta(this.ase, n, tahtaa ? 0.09 : 0.14, lantio + ky + heilu * 0.4, (tahtaa ? 0.44 : 0.3) + tz, tahtaa ? -rekyyli * 0.12 : 0.55 + heilu, tahtaa ? 0 : -0.25, 0);
        const kasiKulma = (tahtaa ? -0.02 : 0.62) + nojaa * 0.5;
        this._aseta(this.kadet, 2 * n, 0.19, lantio + ky + 0.02 + heilu * 0.3, 0.2 + nojaa * 0.25 + tz, kasiKulma + heilu, 0.08, 0);
        this._aseta(this.kadet, 2 * n + 1, -0.05, lantio + ky + 0.04 - heilu * 0.3, 0.36 + nojaa * 0.25 + tz, kasiKulma - heilu, 0.55, 0);
        this._aseta(this.silmat, n, 0, lantio + 0.77, 0.25 + nojaa * 0.4, 0, 0, 0);
      }
      if (!kuollut && (s.ryhma?.taso || 0) >= 2) {
        const maassa = kaatunut || s.asento === 'maassa';
        this._aseta(this.raita, nk++, 0, maassa ? 0.34 : (s.asento === 'kyykky' ? 0.55 : 0.86) + 0.9, maassa ? 0.62 : 0.14, 0, 0, 0);
      }
      if (yo && !kuollut && !s.valittu) {
        this._m.makeTranslation(s.x, s.y + 0.07, s.z);
        this.yorenkaat.setMatrixAt(ny, this._m); this.yorenkaat.setColorAt(ny, c.set(PUOLEN_VARI[p])); ny++;
      }
      const v = VAATE[p], k = KYPARA[p];
      this.vartalo.setColorAt(n, c.setRGB(v[0] * lieju, v[1] * lieju, v[2] * lieju));
      this.reppu.setColorAt(n, c.setRGB(v[0] * 0.8 * lieju, v[1] * 0.8 * lieju, v[2] * 0.75 * lieju));
      this.paa.setColorAt(n, (s.rooli === 'laakari') ? c.setRGB(0.85, 0.85, 0.82) : c.setRGB(k[0] * lieju, k[1] * lieju, k[2] * lieju));
      this.jalat.setColorAt(2 * n, c.setRGB(v[0] * 0.85 * lieju, v[1] * 0.85 * lieju, v[2] * 0.85 * lieju));
      this.jalat.setColorAt(2 * n + 1, c);
      this.ase.setColorAt(n, c.setRGB(0.06, 0.06, 0.06));
      this.kadet.setColorAt(2 * n, c.setRGB(v[0] * 0.92 * lieju, v[1] * 0.92 * lieju, v[2] * 0.92 * lieju));
      this.kadet.setColorAt(2 * n + 1, c);
      const sv = SILMA[p], hehku = kuollut ? 0 : kaatunut ? 0.25 + 0.2 * Math.max(0, Math.sin(aika * 5 + s.vaihe)) : 1;
      this.silmat.setColorAt(n, c.setRGB(sv[0] * hehku + 0.02, sv[1] * hehku + 0.02, sv[2] * hehku + 0.02));
      const hv = HAAMU[p], hk = kuollut ? 0 : 1;
      c.setRGB(hv[0] * hk, hv[1] * hk, hv[2] * hk);
      for (const g of this.haamut) { if (g.kaksi) { g.h.setColorAt(2 * n, c); g.h.setColorAt(2 * n + 1, c); } else g.h.setColorAt(n, c); }
      // hit flash: the whole figure blinks warm for a moment when a bullet or blast connects
      if (!kuollut && aika - (s._osumaAika ?? -9) < 0.14) {
        c.setRGB(1.1, 0.4, 0.28);
        this.vartalo.setColorAt(n, c); this.paa.setColorAt(n, c);
        this.jalat.setColorAt(2 * n, c); this.jalat.setColorAt(2 * n + 1, c);
        this.kadet.setColorAt(2 * n, c); this.kadet.setColorAt(2 * n + 1, c);
      }
      if (s.valittu && s.elossa) {
        // ring: pops in when selected, colour tells the man's condition (side colour -> yellow -> red, downed = dull)
        const pop = 1 + 0.7 * Math.max(0, 1 - (performance.now() - (s._valAika || 0)) / 170);
        this._m.makeScale(pop, 1, pop).setPosition(s.x, s.y + 0.06, s.z);
        this.renkaat.setMatrixAt(nr, this._m);
        const kunto = s.hp / s.hpMax;
        this.renkaat.setColorAt(nr, c.set(s.tila === 'kaatunut' ? '#9a8450' : kunto > 0.6 ? PUOLEN_VARI[p] : kunto > 0.3 ? '#e8d060' : '#ff6a40'));
        nr++;
      }
      n++;
    }
    for (const m of [this.vartalo, this.paa, this.ase, this.reppu]) { m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    this.jalat.count = 2 * n; this.jalat.instanceMatrix.needsUpdate = true; this.jalat.instanceColor.needsUpdate = true;
    this.kadet.count = 2 * n; this.kadet.instanceMatrix.needsUpdate = true; this.kadet.instanceColor.needsUpdate = true;
    this.yorenkaat.count = ny; this.yorenkaat.instanceMatrix.needsUpdate = true; this.yorenkaat.instanceColor.needsUpdate = true;
    this.raita.count = nk; this.raita.instanceMatrix.needsUpdate = true;
    this.silmat.count = n; this.silmat.instanceMatrix.needsUpdate = true; this.silmat.instanceColor.needsUpdate = true;
    for (const g of this.haamut) { g.h.count = g.kaksi ? 2 * n : n; g.h.instanceColor.needsUpdate = true; }
    this.renkaat.count = nr; this.renkaat.instanceMatrix.needsUpdate = true; if (this.renkaat.instanceColor) this.renkaat.instanceColor.needsUpdate = true;
    this.keilat.paivita(sotilaat, nakyvissa, aika);
  }
}

const VAUNU_VARI = [0x66704c, 0x6e5848];
const VAUNU_VALO = [[0.04, 0.5, 1.25], [1.5, 0.1, 0.04]];   // same team lights as the soldiers' visors

export class VaunuPiirto {
  constructor(scene) {
    this.scene = scene; this.mallit = new Map();
    // track marks: two dark strips every metre a tank has driven, the oldest overwritten
    const g = new THREE.PlaneGeometry(0.6, 1.02); g.rotateX(-Math.PI / 2);
    this.jalkiMax = 2400; this.jalkiN = 0;
    this.jalki = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x0a0908, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), this.jalkiMax);
    this.jalki.count = 0; this.jalki.frustumCulled = false; this.jalki.renderOrder = 2;
    scene.add(this.jalki);
    this._jm = new THREE.Matrix4(); this._jq = new THREE.Quaternion(); this._jp = new THREE.Vector3(); this._js = new THREE.Vector3(1, 1, 1); this._jy = new THREE.Vector3(0, 1, 0);
  }
  _telajalki(v, m) {
    if (!m.jalki) { m.jalki = { x: v.x, z: v.z }; return; }
    const matka = Math.hypot(v.x - m.jalki.x, v.z - m.jalki.z);
    if (matka < 1) return;
    this._js.set(1, 1, Math.min(2.5, matka));   // continuous strips even at 3x speed
    m.jalki.x = v.x; m.jalki.z = v.z;
    this._jq.setFromAxisAngle(this._jy, v.suunta);
    const c = Math.cos(v.suunta), s = Math.sin(v.suunta);
    for (const sivu of [-1.58, 1.58]) {
      const i = this.jalkiN++ % this.jalkiMax;
      this._jm.compose(this._jp.set(v.x + c * sivu - s * 2.6, 0.05 + (i % 5) * 0.001, v.z - s * sivu - c * 2.6), this._jq, this._js);
      this.jalki.setMatrixAt(i, this._jm);
    }
    this.jalki.count = Math.min(this.jalkiN, this.jalkiMax);
    this.jalki.instanceMatrix.needsUpdate = true;
  }
  _luo(v) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: VAUNU_VARI[v.puoli], roughness: 0.82, metalness: 0.25, flatShading: true });
    const tumma = new THREE.MeshStandardMaterial({ color: 0x2c2c27, roughness: 0.92, metalness: 0.1, flatShading: true });
    const valoV = VAUNU_VALO[v.puoli];
    const valo = new THREE.MeshBasicMaterial({ color: new THREE.Color(valoV[0], valoV[1], valoV[2]) });
    const laatikko = (w, h, d, m, x, y, z, rx = 0, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); return o; };
    const sylinteri = (r0, r1, h, m, x, y, z, rx = 0, rz = 0, seg = 10) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); return o; };
    // hull: lower box, sloped glacis, rear deck, side skirts
    const runko = new THREE.Group();
    runko.add(laatikko(2.6, 0.9, 6.2, mat, 0, 0.95, -0.1));
    runko.add(laatikko(2.6, 0.5, 1.5, mat, 0, 1.25, 2.85, -0.55));
    runko.add(laatikko(3.3, 0.35, 5.6, mat, 0, 1.45, -0.3));
    runko.add(laatikko(2.2, 0.3, 1.4, tumma, 0, 1.72, -2.4));            // engine deck grille
    runko.add(laatikko(0.5, 0.22, 0.4, tumma, 1.1, 1.85, -2.9));          // exhaust
    for (const sx of [-1, 1]) {
      runko.add(laatikko(0.72, 0.9, 6.6, tumma, sx * 1.58, 0.5, 0));        // track
      runko.add(laatikko(0.08, 0.55, 5.4, mat, sx * 1.96, 1.05, -0.1));     // skirt
      for (let i = 0; i < 6; i++) runko.add(sylinteri(0.34, 0.34, 0.3, tumma, sx * 1.62, 0.42, -2.45 + i * 0.98, 0, Math.PI / 2, 8));
    }
    // turret: body, angled cheeks, mantlet, gun with muzzle brake, cupola, antenna, team light
    const torni = new THREE.Group(); torni.position.y = 1.65;
    torni.add(laatikko(2.2, 0.75, 2.4, mat, 0, 0.35, -0.45));
    for (const sx of [-1, 1]) torni.add(laatikko(0.9, 0.7, 1.1, mat, sx * 0.72, 0.33, 0.95, 0, sx * -0.45));
    torni.add(laatikko(0.9, 0.5, 0.45, tumma, 0, 0.38, 1.25));
    const putki = new THREE.Group();
    putki.add(sylinteri(0.09, 0.11, 4.2, tumma, 0, 0, 2.1, Math.PI / 2));
    putki.add(sylinteri(0.15, 0.15, 0.45, tumma, 0, 0, 4.15, Math.PI / 2));
    putki.position.set(0, 0.42, 1.2);
    torni.add(putki);
    torni.add(sylinteri(0.32, 0.36, 0.32, mat, 0.55, 0.88, -0.7));
    torni.add(sylinteri(0.015, 0.015, 2.2, tumma, -0.85, 1.8, -1.3));
    torni.add(laatikko(0.32, 0.1, 0.08, valo, 0.55, 1.0, -0.38));
    torni.add(laatikko(0.18, 0.09, 0.06, valo, -0.75, 0.55, 0.95));
    g.add(runko, torni);
    g.traverse((o) => { if (o.isMesh && o.material !== valo) { o.castShadow = true; o.receiveShadow = true; } });
    const rg = new THREE.RingGeometry(3.6, 3.9, 32); rg.rotateX(-Math.PI / 2);
    const rengas = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: PUOLEN_VARI[v.puoli], transparent: true, opacity: 0.85, depthWrite: false }));
    rengas.position.y = 0.06; rengas.visible = false;
    this.scene.add(g, rengas);
    return { g, torni, mat, rengas, putki, valo };
  }
  paivita(vaunut, nakyvissa, aika = 0) {
    for (const v of vaunut) {
      let m = this.mallit.get(v);
      if (!m) { m = this._luo(v); this.mallit.set(v, m); }
      const nak = nakyvissa(v);
      m.g.visible = nak;
      m.g.position.set(v.x, 0, v.z);
      if (v.tila !== 'kuollut' && nak) this._telajalki(v, m);
      m.g.rotation.y = v.suunta;
      m.torni.rotation.y = v.torni;
      if (v.tila === 'kuollut' && !m.tuhottu) { m.tuhottu = true; m.mat.color.setHex(0x161514); m.valo.color.setRGB(0.02, 0.02, 0.02); m.lento = { sivu: v.id % 2 ? 1 : -1 }; }
      if (m.lento) {   // the turret is blown off: up, tumbling, lands beside the hull
        const T = 1.97, t = Math.min(T, Math.max(0, aika - (v.tuhoAika ?? -9))), s = m.lento.sivu;
        m.torni.position.set(s * 2.1 * t, Math.max(0.35, 1.65 + 9 * t - 4.9 * t * t), -0.6 * t);
        m.torni.rotation.x = -t * 1.3; m.torni.rotation.z = s * t * 1.45;
      }
      // barrel recoil right after a shot (tykkiAj is reset to the reload time when firing)
      const lauk = VAUNU.tykki.lataus - (v.tykkiAj ?? 0);
      m.putki.position.z = 1.2 - (lauk >= 0 && lauk < 0.45 && v.tila !== 'kuollut' ? 0.55 * Math.max(0, 1 - lauk / 0.45) : 0);
      m.rengas.visible = nak && v.valittu && v.tila !== 'kuollut';
      m.rengas.position.set(v.x, 0.06, v.z);
      if (m.rengas.visible) {
        m.rengas.scale.setScalar(1 + 0.35 * Math.max(0, 1 - (performance.now() - (v._valAika || 0)) / 170));
        const kunto = v.hp / v.hpMax;
        m.rengas.material.color.set(kunto > 0.6 ? PUOLEN_VARI[v.puoli] : kunto > 0.3 ? '#e8d060' : '#ff6a40');
      }
      // hit flash on the hull
      if (m.mat.emissive) { const iv = !m.tuhottu && aika - (v._osumaAika ?? -9) < 0.16; m.mat.emissive.setRGB(iv ? 0.3 : 0, iv ? 0.1 : 0, iv ? 0.04 : 0); }
    }
  }
}
