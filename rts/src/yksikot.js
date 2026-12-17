// Soldiers, squads and tanks (data) + instanced rendering of the little soldiers.
import * as THREE from 'three';
import { ROOLIT, ASEET, SOTILAS, VAUNU, PUOLEN_VARI } from './saannot.js';
import { vrng } from './apu.js';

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
// the soldiers are drawn by hahmot.js (articulated instanced figures)
export { SotilasPiirto } from './hahmot.js';
import { pyoreaLaatikko, kavenna } from './hahmot.js';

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
    // r > 0: rounded edges (hahmosessio 17.12.); kap = [y0, y1, kx, kz] narrows the part upwards in its own frame
    const laatikko = (w, h, d, m, x, y, z, rx = 0, ry = 0, r = 0, kap = null, seg = 5) => {
      let g = r ? pyoreaLaatikko(w, h, d, r, seg) : new THREE.BoxGeometry(w, h, d);
      if (kap) g = kavenna(g, ...kap);
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); return o;
    };
    const sylinteri = (r0, r1, h, m, x, y, z, rx = 0, rz = 0, seg = 10) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); return o; };
    // hull: lower box, sloped glacis, rear deck, side skirts
    const runko = new THREE.Group();
    runko.add(laatikko(2.6, 0.9, 6.2, mat, 0, 0.95, -0.1, 0, 0, 0.16));
    runko.add(laatikko(2.6, 0.5, 1.5, mat, 0, 1.25, 2.85, -0.55, 0, 0.12));
    runko.add(laatikko(3.3, 0.35, 5.6, mat, 0, 1.45, -0.3, 0, 0, 0.1));
    runko.add(laatikko(2.2, 0.3, 1.4, tumma, 0, 1.72, -2.4, 0, 0, 0.08));            // engine deck grille
    runko.add(laatikko(0.5, 0.22, 0.4, tumma, 1.1, 1.85, -2.9));          // exhaust
    for (const sx of [-1, 1]) {
      runko.add(laatikko(0.72, 0.9, 6.6, tumma, sx * 1.58, 0.5, 0, 0, 0, 0.42, null, 9));   // track, round at the ends
      runko.add(laatikko(0.08, 0.55, 5.4, mat, sx * 1.96, 1.05, -0.1));     // skirt
      for (let i = 0; i < 6; i++) runko.add(sylinteri(0.34, 0.34, 0.3, tumma, sx * 1.62, 0.42, -2.45 + i * 0.98, 0, Math.PI / 2, 8));
    }
    // turret: body, angled cheeks, mantlet, gun with muzzle brake, cupola, antenna, team light
    const torni = new THREE.Group(); torni.position.y = 1.65;
    torni.add(laatikko(2.2, 0.75, 2.4, mat, 0, 0.35, -0.45, 0, 0, 0.22, [-0.1, 0.375, 0.16, 0.12]));
    for (const sx of [-1, 1]) torni.add(laatikko(0.9, 0.7, 1.1, mat, sx * 0.72, 0.33, 0.95, 0, sx * -0.45, 0.14, [-0.1, 0.35, 0.18, 0.1]));
    torni.add(laatikko(0.9, 0.5, 0.45, tumma, 0, 0.38, 1.25, 0, 0, 0.1));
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
