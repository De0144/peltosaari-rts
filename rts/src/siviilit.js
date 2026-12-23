// Civilians of the neighbourhood: walkers between stair doors, the shop and the bar, gangs hanging around the yards,
// drinkers and smokers, people on the benches, Piletti's terrace guests, dog owners, grannies and kids. They duck and
// run indoors when shooting, explosions or soldiers come near, and drift back when it has been quiet. They take no part
// in the game rules and use Math.random (never the game RNG), but they can die: blasts throw them, stray bullets drop
// them and collapsing blocks bury them (bodies and blood stay, the walker pool refills later with someone new).
// Hidden in the light quality mode.
//
// Walking routes are searched once and reused (there and back), so hundreds of people never slow down the soldiers'
// pathfinding: a new route is only searched while the soldiers' queue is empty.
import * as THREE from 'three';
import { Vaki } from './vaki.js';
import { RAJAHTEET } from './saannot.js';

const R = Math.random, PI = Math.PI;
const valitse = (a) => a[Math.floor(R() * a.length)];
const MAA = 0.09;   // height of the paved ground
const KAVELIJOITA = 170, PORUKOITA = 30, PENKKEJA = 24, REITTEJA = 230, PALOJA = 420;
const KAUPAT = [{ x: -12.1, z: -5.0 }, { x: -12.6, z: 5.0 }];   // K-Market and Piletti doors
const POIS = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];   // the panicked dash: straight away first, then round obstacles, never back
/** How close the walk (x, z) -> polku[0] -> polku[1] ... passes the point V. */
export function lahinOhi(x, z, polku, V) {
  let m = Infinity, ax = x, az = z;
  for (const p of polku) {
    const ex = p.x - ax, ez = p.z - az, t = Math.max(0, Math.min(1, ((V.x - ax) * ex + (V.z - az) * ez) / (ex * ex + ez * ez || 1)));
    m = Math.min(m, Math.hypot(ax + ex * t - V.x, az + ez * t - V.z));
    ax = p.x; az = p.z;
  }
  return m;
}

const v3 = (hex) => new THREE.Color(hex).offsetHSL(0, 0, 0.055);   // lifted a little: black clothes read as holes
const VARIT = {
  takki: [0x2d3a52, 0x6b2f2a, 0x42503a, 0x8a8478, 0x26272c, 0xb0853c, 0x4d6a7a, 0x7a4a63, 0xc9c2b2, 0xa82a2e, 0x2257a0, 0x3d3d42, 0x55744a, 0xd06a24].map(v3),
  // dark but not uniform black (hahmot 17.12.: all-black civilians read as rebel soldiers): navy, wine, forest, charcoal
  tumma: [0x17181c, 0x2a2d36, 0x1f2c48, 0x4a2226, 0x2c3d2b, 0x4c4c52, 0x3b2a22].map(v3),
  verkkari: [0x1f3f8f, 0x16161a, 0x7d1c22, 0x2c2f36, 0x1d5c3a].map(v3),
  housu: [0x20242c, 0x33302b, 0x2a3547, 0x46464a, 0x3d5270, 0x1a1a1d].map(v3),
  iho: [0xd9a98c, 0xc69272, 0x9c6b4f, 0xe3b9a0, 0xcf9d86, 0x7a5038].map(v3),
  hius: [0x1c1512, 0x3b2a1c, 0x6b4a2a, 0xb48d55, 0x8a3b1e, 0x15151a].map(v3),
  harmaa: [0xb9b6b0, 0x8e8b86, 0xd8d5ce].map(v3),
  asu: [0x16161a, 0x8d1f23, 0x23467a, 0x9a9a9e, 0x3a4a2e, 0xd8d3c6].map(v3),
  kassi: [0xe8e6df, 0xf0c419, 0xd2462e, 0x2f6b3f, 0x2a2a2e, 0xf06c1a].map(v3),
  tolkki: [0xc9b037, 0xb8262b, 0xd9dde0, 0x1f7a4a].map(v3),
  varjo: [0x14161a, 0x7a1f1a, 0x24406b, 0x3b4a2c].map(v3),
  koira: [0x2a2320, 0x8a5a30, 0xc9a878, 0x6e6a66, 0xe5ded0].map(v3),
  raita: v3(0xbdbdb6), remmi: v3(0x7a1d1d),
};

/** Looks of one person. tyyppi: arki, verkkari, huppari, mummo, pappa, nuori, lapsi. */
export function ulkonako(tyyppi) {
  const u = {
    tyyppi, koko: 0.94 + R() * 0.13, leveys: 0.9 + R() * 0.24, takki: valitse(VARIT.takki), housu: valitse(VARIT.housu), iho: valitse(VARIT.iho),
    hattu: valitse(['lyhyet', 'lyhyet', 'pitkat', 'pitkat', 'lippis', 'pipo', null]), hattuVari: valitse(VARIT.hius), raidat: false, raitaVari: VARIT.raita,
    reppu: R() < 0.14, reppuVari: valitse(VARIT.tumma), kassiVari: valitse(VARIT.kassi), tolkkiVari: valitse(VARIT.tolkki), varjoVari: valitse(VARIT.varjo), nopeus: 1.05 + R() * 0.5,
  };
  if (u.hattu === 'lippis' || u.hattu === 'pipo') u.hattuVari = valitse(VARIT.asu);
  if (tyyppi === 'verkkari') { u.takki = valitse(VARIT.verkkari); u.housu = u.takki; u.raidat = true; u.hattu = valitse(['lippis', 'lippis', 'lyhyet', null]); u.hattuVari = valitse(u.hattu === 'lippis' ? VARIT.asu : VARIT.hius); u.reppu = false; }
  if (tyyppi === 'huppari') { u.takki = valitse(VARIT.tumma); u.hattu = 'huppu'; u.hattuVari = u.takki; u.leveys *= 1.08; u.raidat = R() < 0.3; }
  if (tyyppi === 'mummo') { u.koko *= 0.91; u.hattu = valitse(['pipo', 'lyhyet', 'pitkat']); u.hattuVari = valitse(u.hattu === 'pipo' ? VARIT.takki : VARIT.harmaa); u.nopeus = 0.65 + R() * 0.25; u.reppu = false; }
  if (tyyppi === 'pappa') { u.hattu = valitse(['lippis', 'lyhyet', null]); u.hattuVari = valitse(VARIT.harmaa); u.takki = valitse(u.leveys > 1.02 ? VARIT.takki : VARIT.tumma); /* no extra R() call */ u.nopeus = 0.75 + R() * 0.25; u.reppu = false; }
  if (tyyppi === 'nuori') { u.koko *= 0.95; u.leveys *= 0.92; u.hattu = valitse(['pipo', 'lippis', 'pitkat', 'lyhyet']); u.hattuVari = valitse(u.hattu === 'pipo' || u.hattu === 'lippis' ? VARIT.asu : VARIT.hius); u.nopeus = 1.25 + R() * 0.4; }
  if (tyyppi === 'lapsi') { u.koko = 0.56 + R() * 0.17; u.leveys = 0.98; u.takki = valitse([VARIT.takki[9], VARIT.takki[10], VARIT.takki[13], VARIT.takki[5]]); u.reppu = R() < 0.6; u.reppuVari = valitse(VARIT.kassi); u.nopeus = 1.2 + R() * 0.7; }
  return u;
}
const KADULLA = ['arki', 'arki', 'arki', 'arki', 'verkkari', 'huppari', 'huppari', 'mummo', 'pappa', 'nuori', 'nuori', 'lapsi'];
const PORUKASSA = ['verkkari', 'verkkari', 'huppari', 'huppari', 'arki', 'nuori'];

/** Fresh pose; thighs/knees and shoulder/elbow/spread per limb, forward positive. */
export const asento = () => ({ lantio: 0.9, nousu: 0, nojaus: 0, nyokkays: 0, paa: 0, kierto: 0, kallis: 0, haara: 0.02, jalat: [[0, 0], [0, 0]], kadet: [[0, 0.12, 0.09], [0, 0.12, 0.09]] });
export function nollaa(a) {
  a.lantio = 0.9; a.nousu = 0; a.nojaus = 0; a.nyokkays = 0; a.paa = 0; a.kierto = 0; a.kallis = 0; a.haara = 0.02;
  a.tolkki = a.tupakka = a.kassi = a.sateenvarjo = a.puhelin = a.makaa = false; a.kassiHeilu = 0;
  for (let i = 0; i < 2; i++) { a.jalat[i][0] = 0; a.jalat[i][1] = 0; a.kadet[i][0] = 0; a.kadet[i][1] = 0.12; a.kadet[i][2] = 0.09; }
  return a;
}
export const kasi = (a, i, olka, kyynar, ulos = 0.09) => { const k = a.kadet[i]; k[0] = olka; k[1] = kyynar; k[2] = ulos; };
export function askel(a, v, juoksee) {
  const A = juoksee ? 0.85 : 0.42;
  for (let i = 0; i < 2; i++) {
    const f = v + i * PI;
    a.jalat[i][0] = Math.sin(f) * A;
    a.jalat[i][1] = Math.max(0, Math.cos(f)) * (juoksee ? 1.7 : 0.85) + (juoksee ? 0.25 : 0.04);
    kasi(a, i, -Math.sin(f) * (juoksee ? 0.9 : 0.36), juoksee ? 1.45 : 0.22 + Math.max(0, -Math.sin(f)) * 0.25);
  }
  a.nousu = Math.abs(Math.cos(v)) * (juoksee ? 0.08 : 0.032) - (juoksee ? 0.03 : 0.015);
  a.nojaus = juoksee ? 0.28 : 0.03; a.kierto = Math.sin(v) * 0.09;
}
export function kyykky(a) {   // the squat of the yard: hips low, elbows on knees
  a.lantio = 0.42; a.nojaus = 0.42; a.haara = 0.16; a.nyokkays = -0.3;
  for (let i = 0; i < 2; i++) { a.jalat[i][0] = 1.5; a.jalat[i][1] = 2.42; }
}
function istu(a) {
  a.lantio = 0.55; a.nojaus = -0.1; a.haara = 0.07;
  for (let i = 0; i < 2; i++) { a.jalat[i][0] = 1.52; a.jalat[i][1] = 1.5; kasi(a, i, 0.3, 0.9); }
}
function suojaa(a) {   // ducking with the hands over the head
  kyykky(a); a.nyokkays = 0.5; kasi(a, 0, 2.4, 1.9, 0.35); kasi(a, 1, 2.4, 1.9, 0.35); return a;
}

export class Siviilit {
  constructor({ scene, kartta, navi, peli, ef, kamera }) {
    Object.assign(this, { kartta, navi, peli, ef, kamera });
    this.ika = 0; this.tarkistus = 0; this.vaarat = []; this._ampu = 0; this.yo = false; this.sade = false; this.nakyvissa = 0;
    this.ovet = [];
    const lisaaOvi = (x, z, maxR, talo, kauppa) => { const p = navi.lahin(x, z, maxR); if (p) this.ovet.push({ x: p.x, z: p.z, talo, kauppa, reitit: [] }); };
    for (const o of kartta.navi.ovet) lisaaOvi(o.p[0], -o.p[1], 5, kartta.talot.get(o.talo.split(' ')[0]), false);
    for (const k of KAUPAT) lisaaOvi(k.x, k.z, 8, null, true);
    this.vaki = new Vaki(scene, kamera, 720);
    this._a = asento();

    // walking routes: a first batch now so the streets are full from the start, the rest a little at a time
    this.reitit = []; this.haut = 0; this.hakuvali = 0;
    const t0 = performance.now();
    while (this.reitit.length < 90 && this.haut < 400 && performance.now() - t0 < 500) this._uusiReitti();
    this.alkuMs = performance.now() - t0;

    this.kavelijat = [];
    for (let i = 0; i < KAVELIJOITA; i++) {
      const tyyppi = valitse(KADULLA);
      const h = { u: ulkonako(tyyppi), laji: 'kavelija', i, x: 0, z: 0, suunta: 0, vaihe: R() * 9, tila: 'sisalla', aika: R() * 20, sivu: (R() - 0.5) * 1.3, r: null, k: 0, d: 1, kassi: R() < 0.45, puhelin: R() < 0.12, koira: null };
      if (i % 14 === 3 && tyyppi !== 'lapsi') { h.koira = { koko: 0.65 + R() * 0.55, vari: valitse(VARIT.koira), remmi: VARIT.remmi, x: 0, z: 0, suunta: 0, vaihe: 0 }; h.kassi = false; }
      this.kavelijat.push(h);
      if (this.reitit.length && i < KAVELIJOITA * 0.8) this._reitille(h, valitse(this.reitit), true);
    }
    this.porukat = []; this.ihmiset = []; this.lisapiirrot = [];   // other modules draw their people through this renderer
    // other modules' people out in the open (asukkaat.js: the evacuees) die the same deaths: muutIhmiset are generator
    // functions (romahdus) => people with u/x/z/tila, vaaraKuuntelijat (x, z, r, kova) => number of people who flee
    this.muutIhmiset = []; this.vaaraKuuntelijat = [];
    this._vakiopaikat();
    this._porukat();
    this._penkit();

    this.ruumiit = []; this.romahtaneet = new Set(); this.kuolleita = 0; this._ra = asento();
    const rajahdys = ef.rajahdys.bind(ef), suuliekki = ef.suuliekki.bind(ef), luoti = ef.luoti.bind(ef);
    ef.rajahdys = (x, y, z, ...muut) => { this.vaara(x, z, 75, true); return rajahdys(x, y, z, ...muut); };
    // every weapon's blast passes peli._rajahdaSisus (also the A-10's and the 30 mm's light shells that draw their own
    // effect): civilians die there, and soldiers killed close to the centre are torn apart
    peli.rajahdysKuuntelijat?.push((x, y, z, laji, Rj, kevyt) => {
      this._rajahdys(x, y, z, laji);
      if (kevyt) this.vaara(x, z, 60, true);
      this._sotilaat(x, y, z, Rj);
    });
    // gore: tumbling chunks that land and stay
    const pg = new THREE.BoxGeometry(1, 1, 1);
    this.palat = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 }), PALOJA);
    this.palat.count = 0; this.palat.frustumCulled = false; this.palat.castShadow = false; this.palat.setColorAt(0, new THREE.Color());
    scene.add(this.palat);
    this.pala = []; this._M = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    ef.luoti = (ax, ay, az, bx, by, bz, ...muut) => { this._luoti(ax, ay, az, bx, by, bz); return luoti(ax, ay, az, bx, by, bz, ...muut); };
    ef.suuliekki = (x, y, z, ...muut) => {
      if (this._ampu <= 0) { this._ampu = 0.3; this.vaara(x, z, 45); }
      return suuliekki(x, y, z, ...muut);
    };
  }

  // ---- routes --------------------------------------------------------------------------------------------------------
  _uusiReitti() {
    this.haut++;
    // every door gets routes; after that, any door to another nearby one
    const tyhjat = this.ovet.filter((o) => !o.reitit.length);
    const a = this.haut % 3 && tyhjat.length ? valitse(tyhjat) : valitse(this.ovet);
    if (!a) return;
    const lahella = this.ovet.filter((o) => { const d = Math.hypot(o.x - a.x, o.z - a.z); return o !== a && d > 22 && d < 120; });
    if (!lahella.length) return;
    const kaupat = lahella.filter((o) => o.kauppa);
    const b = kaupat.length && R() < 0.3 ? valitse(kaupat) : valitse(lahella);
    const polku = this.navi.hae(a.x, a.z, b.x, b.z, 0);
    if (!polku || !polku.length) return;
    const r = { p: [{ x: a.x, z: a.z }, ...polku], o: [a, b] };
    this.reitit.push(r); a.reitit.push(r); b.reitit.push(r);
  }
  /** Puts a walker on a route: from the door they stand at (ovi), or somewhere along it at the start of the game. */
  _reitille(h, r, keskelta, ovi = null) {
    const n = r.p.length;
    h.r = r; h.tila = 'kulkee';
    h.d = ovi ? (r.o[0] === ovi ? 1 : -1) : R() < 0.5 ? 1 : -1;
    let a = h.d > 0 ? 0 : n - 1;
    if (keskelta) a = Math.floor(R() * (n - 1)) + (h.d > 0 ? 0 : 1);
    const p = r.p[a], q = r.p[a + h.d] || p, t = keskelta ? R() : 0;
    h.x = p.x + (q.x - p.x) * t; h.z = p.z + (q.z - p.z) * t;
    h.k = a + h.d; h.suunta = Math.atan2(q.x - p.x, q.z - p.z);
    if (h.koira) { h.koira.x = h.x; h.koira.z = h.z; }
  }

  // ---- standing and sitting people -----------------------------------------------------------------------------------
  _jasen(porukka, x, z, suunta, tyyli, tyyppi) {
    const h = { u: ulkonako(tyyppi || valitse(PORUKASSA)), laji: 'seisoja', porukka, x, z, x0: x, z0: z, suunta, s0: suunta, tyyli, tila: 'paikalla', aika: 0, vaihe: R() * 40, k: 0, d: 1, i: this.ihmiset.length, nro: porukka.jasenet.length };
    porukka.jasenet.push(h); this.ihmiset.push(h); return h;
  }
  _porukka(x, z, lisat = {}) {
    const p = { x, z, jasenet: [], pako: null, talo: null, i: this.porukat.length, ...lisat };
    this.porukat.push(p); return p;
  }
  _vakiopaikat() {
    const r49 = this.kartta.talot.get('R49');
    // Piletti's terrace (scripts/kit_ostari.py) and the smokers by the yellow wall of the old R-kioski
    const terassi = this._porukka(-7.7, 3.2, { talo: r49, ovi: { x: -12.5, z: 4.3 }, aina: true });
    for (const [x, s] of [[-8.75, -1.57], [-10.25, 1.57], [-6.75, -1.57], [-4.75, -1.57]]) this._jasen(terassi, x, 3.2, s, 'terassi', valitse(['arki', 'pappa', 'verkkari'])).y = -0.07;
    const takaseina = this._porukka(-10, 26.4, { talo: r49, ovi: { x: -10, z: 25.3 }, aina: true });
    for (const [x, z, s, t] of [[-12.6, 26.2, 1.2, 'tupakka'], [-11.4, 26.7, -1.9, 'tupakka'], [-9.1, 26.1, 0.4, 'kyykky'], [-8.2, 26.8, -2.6, 'tupakka'], [-4.6, 26.0, -0.3, 'tolkki']]) this._jasen(takaseina, x, z, s, t);
  }
  _vapaa(x, z, tila = 1.3) { return this.navi.kulkee(x, z) && this.navi.esteelle(x, z) >= tila && !this.kartta.taloKohdassa(x, z); }
  _porukat() {
    // gangs on the yards: the densest around the shops, the rest by the stair doors
    const keskukset = [{ x: -12, z: -9 }, { x: -18, z: 1 }];
    for (let yritys = 0; yritys < 900 && this.porukat.length < PORUKOITA + 2; yritys++) {
      const kauppa = yritys < 160 && R() < 0.5;
      const o = kauppa ? valitse(keskukset) : valitse(this.ovet);
      if (!o) break;
      const kulma = R() * PI * 2, d = kauppa ? 2 + R() * 22 : 3.5 + R() * 9;
      const x = o.x + Math.cos(kulma) * d, z = o.z + Math.sin(kulma) * d;
      if (!this._vapaa(x, z) || this.porukat.some((p) => Math.hypot(p.x - x, p.z - z) < 11)) continue;
      const n = 2 + Math.floor(R() * R() * 5) + (kauppa ? 1 : 0);
      const p = this._porukka(x, z);
      const lapset = !kauppa && R() < 0.12;
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2 + R() * 0.7, r = 0.55 + n * 0.09 + R() * 0.3;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (!this._vapaa(px, pz, 0.4)) continue;
        const tyyli = lapset ? 'puhuu' : valitse(['puhuu', 'puhuu', 'tolkki', 'tolkki', 'tupakka', 'taskut', 'puhelin', 'kyykky']);
        this._jasen(p, px, pz, Math.atan2(x - px, z - pz), tyyli, lapset ? 'lapsi' : null);
      }
    }
  }
  _penkit() {
    const M = new THREE.Matrix4(), e = new THREE.Vector3(), o = new THREE.Vector3(), sivu = new THREE.Vector3();
    const penkit = this.kartta.tuhottavat.filter((t) => t.mesh === 'SM_penkki' && t.tila < 2).map((t) => ({ t, v: R() })).sort((a, b) => a.v - b.v);
    for (const { t } of penkit.slice(0, PENKKEJA)) {
      M.copy(t.perus);   // the bench's placement
      e.setFromMatrixColumn(M, 2).negate().setY(0).normalize();   // the backrest is on +z: sitters face -z
      sivu.setFromMatrixColumn(M, 0).setY(0).normalize();
      o.setFromMatrixPosition(M);
      const p = this._porukka(o.x + e.x * 0.8, o.z + e.z * 0.8, { penkki: t });
      for (const s of R() < 0.55 ? [R() < 0.5 ? -0.45 : 0.45] : [-0.45, 0.45]) {
        this._jasen(p, o.x + sivu.x * s + e.x * 0.06, o.z + sivu.z * s + e.z * 0.06, Math.atan2(e.x, e.z), 'penkki', valitse(['arki', 'mummo', 'pappa', 'nuori', 'verkkari', 'huppari'])).y = 0;
      }
    }
  }

  // ---- danger --------------------------------------------------------------------------------------------------------
  vaara(x, z, r, kova = false) {
    if (this.vaarat.length > 40) this.vaarat.shift();
    this.vaarat.push({ x, z, r, t: this.ika });
    // a moment's cower only a little way off; right next to it (in the crater) nobody stays put: they run at once
    let n = 0;
    for (const h of this.kavelijat) if (h.tila === 'kulkee' || h.tila === 'seisoo') { const d = Math.hypot(h.x - x, h.z - z); if (d < r) { this._pakene(h, x, z, kova && d < 30 && d > 14); n++; } }
    for (const h of this.ihmiset) if (h.tila === 'paikalla' || h.tila === 'palaa') { const d = Math.hypot(h.x - x, h.z - z); if (d < r) { this._pakene(h, x, z, kova && d < 30 && d > 14); n++; } }
    for (const f of this.vaaraKuuntelijat) n += f(x, z, r, kova) || 0;
    if (kova && n) this.peli.aani?.isku?.('pako', x, z, { n });   // the crowd's wordless panic, once per blast
  }
  _turvaton(x, z) { return this.vaarat.some((v) => Math.hypot(v.x - x, v.z - z) < v.r); }
  /** Nobody comes back to hang out in a crater (or right next to one). */
  _kraatterissa(x, z) { return this.peli.kraatterit.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 9); }
  _pakene(h, vx, vz, kyyry = false) {
    h.tila = 'pako'; h.kyyry = kyyry ? 0.5 + R() * 0.9 : R() * 0.25; h.suojaa = R() < 0.4;   // some cover their heads
    // everyone: first a panicked dash straight away from it (off the route if need be), then a door that is not towards
    // it by their own way there (a gang used to share one path from their spot, which could start towards the blast)
    h.vaara = { x: vx, z: vz };
    h.pois = { x: vx, z: vz, t: 3 + R() * 4.5 }; h.ovelle = null; h.odota = 0; h.lisapako = 0;
    h._haetaan = false; h._pyynto = (h._pyynto || 0) + 1; h.huonot = null; h._paras = null;   // a way still being looked up for an earlier scare is dropped
    if (h.laji === 'kavelija') {
      // run on or turn back: whichever next step leads away from the danger
      const n = h.r.p.length, j = h.k - h.d, edessa = h.r.p[h.k], takana = h.r.p[j];
      if (edessa && takana && Math.hypot(takana.x - vx, takana.z - vz) > Math.hypot(edessa.x - vx, edessa.z - vz) && j >= 0 && j < n) { h.d = -h.d; h.k = j; }
    } else {   // the gang's way back out to their spot is looked up again if the danger is somewhere else now
      const p = h.porukka;
      if (p.pako && p.vaara && Math.hypot(p.vaara.x - vx, p.vaara.z - vz) > 15 && !p.jasenet.some((q) => q.tila === 'palaa')) p.pako = null;
      p.vaara = h.vaara;
    }
  }
  /** The door to run in by from (x, z): the nearest one that is not towards the danger V. A door within 25 m of the
   *  danger, not farther from it than the runner, beyond it (the straight way there passes it closer than 0.8 x the
   *  runner's distance, at most 20 m), or in a crater costs +400 m (+ more the nearer the way passes it and the more
   *  it would take them back towards it, so when every door is a bad one the least bad is taken).
   *  Returns { ovi, pisteet }. */
  _pakoOvi(x, z, V, huonot = null) {
    let ovi = null, pisteet = Infinity;
    const hv = V ? Math.hypot(x - V.x, z - V.z) : 0, raja = Math.min(20, hv * 0.8);
    for (const o of this.ovet) {
      if (o.talo?.romahtanut || huonot?.includes(o)) continue;
      let s = Math.hypot(o.x - x, o.z - z);
      if (s >= pisteet) continue;   // (the costs only add)
      if (V) {
        const ex = o.x - x, ez = o.z - z, t = Math.max(0, Math.min(1, ((V.x - x) * ex + (V.z - z) * ez) / (ex * ex + ez * ez || 1)));
        const ohi = Math.hypot(x + ex * t - V.x, z + ez * t - V.z), dv = Math.hypot(o.x - V.x, o.z - V.z);
        if (dv < 25 || dv < hv + 2 || ohi < raja) { s += 400 + Math.max(0, raja - ohi) * 10 + Math.max(0, hv + 2 - dv) * 6; if (s >= pisteet) continue; }
      }
      if (this._kraatterissa(o.x, o.z)) { s += 400; if (s >= pisteet) continue; }
      pisteet = s; ovi = o;
    }
    return { ovi, pisteet };
  }
  /** The group's way indoors, searched once (a path every member shares). */
  _pakoreitti(p) {
    if (p.ovi) { p.pako = [{ x: p.ovi.x, z: p.ovi.z }]; return; }
    const loppu = this._pakoOvi(p.x, p.z, p.vaara).ovi || p;
    p.pako = this.navi.hae(p.x, p.z, loppu.x, loppu.z, 0) || [{ x: loppu.x, z: loppu.z }];
  }
  /** One of the routes that keeps clear of craters (every other point checked), or null. */
  _ehjaReitti(reitit) {
    const n = reitit.length;
    if (!n) return null;
    if (!this.peli.kraatterit.length) return reitit[Math.floor(R() * n)];
    const a = Math.floor(R() * n);
    for (let i = 0; i < n; i++) {
      const r = reitit[(a + i) % n];
      let ok = true;
      for (let j = 0; j < r.p.length && ok; j += 2) if (this._kraatterissa(r.p[j].x, r.p[j].z)) ok = false;
      if (ok) return r;
    }
    return null;
  }

  // ---- behaviour -----------------------------------------------------------------------------------------------------
  _etene(h, t, v, dt) {
    if (!t) return true;   // a route that ran out (never stop the frame for it)
    const dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz), s = v * dt;
    if (d > 0.05) { let e = Math.atan2(dx, dz) - h.suunta; e -= Math.round(e / (PI * 2)) * PI * 2; h.suunta += e * Math.min(1, dt * 9); }
    h.vaihe += s * (v > 2.5 ? 2.1 : 4.2 / h.u.koko);
    if (d <= s) { h.x = t.x; h.z = t.z; return true; }
    h.x += dx / d * s; h.z += dz / d * s; return false;
  }
  _liiku(dt) {
    const katto = Math.round(KAVELIJOITA * (this.yo ? 0.35 : this.sade ? 0.6 : 1));
    for (const h of this.kavelijat) {
      if (h.tila === 'sisalla') {
        h.aika -= dt;
        if (h.aika > 0 || h.i >= katto || !this.reitit.length) continue;
        const ovi = h.ovi && h.ovi.reitit.length && !h.ovi.talo?.romahtanut ? h.ovi : null;
        const r = this._ehjaReitti(ovi ? ovi.reitit : [valitse(this.reitit)]);
        if (!r) { h.aika = 8 + R() * 12; continue; }   // every way out goes through a crater: not yet
        const alku = ovi || r.o[0];
        if (alku.talo?.romahtanut || this._turvaton(alku.x, alku.z) || this._kraatterissa(alku.x, alku.z)) { h.aika = 8 + R() * 12; h.ovi = null; continue; }
        this._reitille(h, r, false, alku);
      } else if (h.tila === 'seisoo') {
        h.aika -= dt;
        if (h.aika < 0) h.tila = 'kulkee';
      } else {
        const K = this.valokeila;
        h.valossa = !!K && h.tila === 'kulkee' && Math.abs(h.x - K.x) < K.r && Math.abs(h.z - K.z) < K.r;
        if (h.valossa) continue;
        const pako = h.tila === 'pako';
        if (pako && h.kyyry > 0) { h.kyyry -= dt; continue; }
        if (pako && (h.pois || h.ovelle || h.odota > 0)) { this._juokse(h, dt); continue; }
        if (this._etene(h, h.r.p[h.k], pako ? 3.9 + h.u.nopeus * 0.8 : h.u.nopeus, dt)) {
          h.k += h.d;
          if (h.k < 0 || h.k >= h.r.p.length) {
            const ovi = h.r.o[h.d > 0 ? 1 : 0];
            h.ovi = ovi;
            const r = pako || R() < 0.4 || h.i >= katto ? null : this._ehjaReitti(ovi.reitit);
            if (r) this._reitille(h, r, false, ovi);
            else { h.tila = 'sisalla'; h.aika = pako ? 45 + R() * 60 : 3 + R() * 18; }
          } else if (!pako && R() < 0.012 && !this._kraatterissa(h.x, h.z) && !this._turvaton(h.x, h.z)) { h.tila = 'seisoo'; h.aika = 2 + R() * 7; }   // nobody stops for a chat in a crater
        }
        if (h.koira) {   // the dog trots ahead and to the side
          const k = h.koira, tx = h.x + Math.sin(h.suunta) * 0.9 + Math.cos(h.suunta) * 0.55, tz = h.z + Math.cos(h.suunta) * 0.9 - Math.sin(h.suunta) * 0.55;
          const dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz), a = Math.min(1, dt * 4);
          if (d > 6) { k.x = tx; k.z = tz; }
          else { k.x += dx * a; k.z += dz * a; if (d > 0.08) { k.suunta = Math.atan2(dx, dz); k.vaihe += d * a * 9; } else k.suunta = h.suunta; }
        }
      }
    }
    let haettu = false;
    for (const h of this.ihmiset) {
      const p = h.porukka;
      if (h.tila === 'paikalla' || h.tila === 'kuollut') continue;
      if (h.tila === 'pako') {
        if (h.kyyry > 0) { h.kyyry -= dt; continue; }
        this._juokse(h, dt);
      } else if (h.tila === 'sisalla') {
        h.aika -= dt;
        if (h.aika > 0 || p.talo?.romahtanut || this._turvaton(p.x, p.z) || this._kraatterissa(p.x, p.z) || (p.penkki && (p.penkki.tila >= 2 || this.sade))) continue;
        if (!p.pako) { if (haettu) continue; this._pakoreitti(p); haettu = true; }   // the gang's way out to the spot (one search a frame)
        const ovi = p.pako[p.pako.length - 1];   // out of the gang's door (whichever one they ran into)
        h.x = ovi.x; h.z = ovi.z; h.tila = 'palaa'; h.k = p.pako.length - 2;
      } else {   // strolling back to the spot
        const t = h.k >= 0 ? p.pako[h.k] : { x: h.x0, z: h.z0 };
        if (this._etene(h, t, h.u.nopeus, dt)) { if (h.k < 0) { h.tila = 'paikalla'; h.suunta = h.s0; } else h.k--; }
      }
    }
  }

  /** Panic: away from the danger, steering round whatever is in the way; then to the nearest door and in. */
  _juokse(h, dt) {
    const v = 4.1 + h.u.nopeus * 0.9;
    if (h.pois) {
      h.pois.t -= dt;
      const ax = h.x - h.pois.x, az = h.z - h.pois.z, l = Math.hypot(ax, az) || 1, a0 = Math.atan2(ax / l, az / l) + Math.sin(this.ika * 1.7 + h.vaihe) * 0.25;
      let ok = false;
      for (const da of POIS) {
        const a = a0 + da, nx = h.x + Math.sin(a) * 1.6, nz = h.z + Math.cos(a) * 1.6;
        if (!this.navi.kulkee(nx, nz)) continue;
        this._etene(h, { x: h.x + Math.sin(a) * 5, z: h.z + Math.cos(a) * 5 }, v, dt); ok = true; break;
      }
      if (ok && h.pois.t > 0) return;
      h.pois = null; h.odota = 0.1;
    }
    if (h.odota > 0) {   // catching breath while the way to a door is being looked up
      h.odota -= dt;
      if (h.ovelle === null && !h._haetaan && this.navi.jono.length < 6) {
        const { ovi, pisteet } = this._pakoOvi(h.x, h.z, h.vaara, h.huonot);
        if (!ovi) { h.tila = 'sisalla'; h.aika = 60; return; }
        if (pisteet >= 400 && h.vaara && (h.lisapako || 0) < 2) {   // every door is towards it: keep running away (twice at most)
          h.lisapako = (h.lisapako || 0) + 1; h.pois = { x: h.vaara.x, z: h.vaara.z, t: 2 + R() * 2 }; h.odota = 0; return;
        }
        h._haetaan = true;
        const nro = h._pyynto = (h._pyynto || 0) + 1, x0 = h.x, z0 = h.z;
        this.navi.pyyda(h.x, h.z, ovi.x, ovi.z, 0, (polku) => {
          if (h._pyynto !== nro) return;
          h._haetaan = false;
          // a way round the houses that leads back towards the danger: another door (three tries, then the least bad)
          const V = h.vaara;
          let tie = polku, kohde = ovi;
          if (tie && V) {
            const ohi = lahinOhi(x0, z0, tie, V);
            if (ohi < Math.hypot(x0 - V.x, z0 - V.z) - 6) {
              if (!h._paras || ohi > h._paras.ohi) h._paras = { tie, kohde, ohi };
              if ((h.huonot?.length || 0) < 3) { (h.huonot ||= []).push(ovi); return; }
              ({ tie, kohde } = h._paras);
            }
          }
          h._paras = null;
          h.ovelle = tie || [{ x: kohde.x, z: kohde.z }]; h.ok = 0; h.ovi = kohde;
        });
      }
      if (h.odota <= 0 && !h.ovelle) h.odota = 0.2;
      if (!h.ovelle) return;
    }
    h.odota = 0;
    const t = h.ovelle[h.ok];
    if (!t || (this._etene(h, t, v, dt) && ++h.ok >= h.ovelle.length)) { h.ovelle = null; h.tila = 'sisalla'; h.aika = h.laji === 'kavelija' ? 45 + R() * 60 : 50 + R() * 70; }
  }

  // ---- deaths --------------------------------------------------------------------------------------------------------
  /** Everyone out in the open (walkers and the yard people), for the deaths. */
  *_ulkona(romahdus = false) {
    for (const h of this.kavelijat) if (h.tila !== 'sisalla' && h.tila !== 'kuollut') yield h;
    for (const h of this.ihmiset) {
      if (h.tila === 'sisalla' || h.tila === 'kuollut' || (!romahdus && h.porukka.talo?.romahtanut)) continue;
      if (h.tila === 'paikalla' && h.porukka.penkki && (this.sade || h.porukka.penkki.tila >= 2)) continue;
      if (h.tila === 'paikalla' && !h.porukka.aina && (h.porukka.i * 0.618) % 1 > (this.yo ? 0.6 : this.sade ? 0.55 : 1)) continue;
      yield h;
    }
    for (const f of this.muutIhmiset) yield* f(romahdus);
  }
  _rajahdys(x, y, z, laji) {
    const Rj = RAJAHTEET[laji];
    if (!Rj || y > 8) return;
    const r = Rj.sade * 1.35 + 1.5;
    for (const h of this._ulkona()) {
      const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz);
      if (d > r || R() > 1.25 * (1 - d / r)) continue;
      const l = d || 1, voima = (1 - d / r) * (6 + Rj.voima * 5);
      this.kuole(h, { vx: dx / l * voima, vz: dz / l * voima, vy: 2 + voima * 0.6, rikki: d < r * 0.4, palasiksi: d < r * 0.22 + 0.6, ex: x, ez: z });
    }
  }
  _luoti(ax, ay, az, bx, by, bz) {
    const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
    if (L2 < 1) return;
    const x0 = Math.min(ax, bx) - 1, x1 = Math.max(ax, bx) + 1, z0 = Math.min(az, bz) - 1, z1 = Math.max(az, bz) + 1;
    for (const h of this._ulkona()) {
      if (h.x < x0 || h.x > x1 || h.z < z0 || h.z > z1) continue;
      const t = Math.max(0, Math.min(1, ((h.x - ax) * ex + (h.z - az) * ez) / L2));
      if (Math.hypot(ax + ex * t - h.x, az + ez * t - h.z) > 0.4) continue;
      const y = ay + (by - ay) * t;
      if (y > 1.9 * h.u.koko + 0.1 || R() > 0.55) continue;
      const l = Math.sqrt(L2);
      this.kuole(h, { vx: ex / l * 1.2, vz: ez / l * 1.2, vy: 0, osuma: { x: h.x, y: Math.max(0.6, y), z: h.z } });
      return;   // one bullet, one person
    }
  }
  /** A collapse buries whoever is close to the walls. */
  _romahdukset() {
    for (const t of this.kartta.taloLista) {
      if (!t.romahtanut || this.romahtaneet.has(t)) continue;
      this.romahtaneet.add(t);
      const b = t.bbox;
      for (const h of this._ulkona(true)) if (h.x > b.x0 - 7 && h.x < b.x1 + 7 && h.z > b.z0 - 7 && h.z < b.z1 + 7 && R() < 0.7) this.kuole(h, { vx: 0, vz: 0, vy: 0, haudattu: true });
    }
  }
  kuole(h, o) {
    const a = asento();
    a.makaa = true; a.paa = (R() - 0.5) * 1.6;
    kasi(a, 0, (R() - 0.3) * 2.6, R() * 1.6, 0.2 + R() * 0.9); kasi(a, 1, (R() - 0.3) * 2.6, R() * 1.6, 0.2 + R() * 0.9);
    a.jalat[0][0] = (R() - 0.5) * 0.9; a.jalat[0][1] = R() * 1.3; a.jalat[1][0] = (R() - 0.5) * 0.9; a.jalat[1][1] = R() * 1.3;
    a.haara = 0.05 + R() * 0.3; a.kallis = (R() - 0.5) * 0.5;
    const r = { u: h.u, x: h.x, z: h.z, y: MAA + this.navi.nousu(h.x, h.z), suunta: R() * PI * 2, a, vx: o.vx, vz: o.vz, vy: o.vy, lento: o.vy > 0.5, veri: 0, haudattu: o.haudattu };
    if (o.palasiksi) this._repea(h.x, 1, h.z, o.ex, o.ez, 9 + ((R() * 6) | 0), 1.2);   // nothing whole is left
    else if (!o.haudattu) {
      if (o.osuma) { this.ef.verta(o.osuma.x, o.osuma.y, o.osuma.z, 1.6); this._suihku(o.osuma.x, o.osuma.y, o.osuma.z, o.vx, o.vz, 0.6); }
      else { this.ef.verta(h.x, 1, h.z, o.rikki ? 3 : 1.8); if (o.rikki) this._repea(h.x, 1, h.z, o.ex, o.ez, 3 + ((R() * 3) | 0), 0.8); }
      this.ruumiit.push(r);
      if (this.ruumiit.length > 220) this.ruumiit.shift();
    }
    this.kuolleita++;
    if (h.laji === 'kavelija') {   // the walker pool refills much later with someone new
      h.tila = 'sisalla'; h.aika = 120 + R() * 180; h.pois = null; h.ovelle = null; h.ovi = null; h.koira = null;
      h.u = ulkonako(valitse(KADULLA));
    } else h.tila = 'kuollut';
    this.peli.aani?.isku?.(o.haudattu ? 'siviili_hautautuu' : 'siviili_kuolee', h.x, h.z, {});
  }
  /** Soldiers killed close to the centre of a blast are torn apart (the game has already thrown the body). */
  _sotilaat(x, y, z, Rj) {
    if (!Rj) return;
    const r = Rj.sade * 0.55 + 0.8;
    for (const s of this.peli.sotilaat) {
      if (s.tila !== 'kuollut' || s._repeytyi || s.kuoli !== this.peli.aika || s.talo) continue;
      if (Math.hypot(s.x - x, s.z - z) > r) continue;
      s._repeytyi = true;
      this._repea(s.x, 1, s.z, x, z, 5 + ((R() * 5) | 0), 1 + Rj.voima * 0.3);
    }
  }
  /** Blood mist, a spray and chunks flung away from (ex, ez). */
  _repea(x, y, z, ex, ez, n, voima) {
    this.peli.aani?.isku?.('ruumis_repeaa', x, z, { voima });
    const dx = x - ex, dz = z - ez, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    for (let i = 0; i < 7; i++) this.ef.savu.lisaa({ x: x + (R() - 0.5), y: y + R() * 0.8, z: z + (R() - 0.5), vx: ux * 3 + (R() - 0.5) * 4, vy: 1 + R() * 3, vz: uz * 3 + (R() - 0.5) * 4,
      vastus: 2.4, nousu: -1.5, elin: 1.2 + R() * 1.2, k0: 0.35, k1: 1.6, a: 0.7, hav: 0.25, c0: [0.42, 0.03, 0.03], c1: [0.22, 0.02, 0.02], tuuli: 0.3 });
    this._suihku(x, y, z, ux * 4, uz * 4, 1.4);
    for (let i = 0; i < n; i++) {
      if (this.pala.length >= PALOJA) this.pala.shift();
      const v = (4 + R() * 7) * voima, a = Math.atan2(ux, uz) + (R() - 0.5) * 2.4;
      this.pala.push({ x, y: y + R() * 0.6, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 3 + R() * 6 * voima, kx: R() * 6, ky: R() * 6, kv: (R() - 0.5) * 18,
        s: [0.08 + R() * 0.16, 0.06 + R() * 0.1, 0.1 + R() * 0.2], tumma: 0.55 + R() * 0.45, lepo: false, vana: 0 });
    }
    for (let i = 0; i < 6; i++) this.ef.veri.lisaa(x + ux * R() * 3 + (R() - 0.5) * 1.2, z + uz * R() * 3 + (R() - 0.5) * 1.2, 0.7 + R() * 1.1);
  }
  /** A quick arcing jet of blood droplets. */
  _suihku(x, y, z, vx, vz, maara) {
    this.peli.aani?.isku?.('veri_suihku', x, z, { voima: Math.min(1, maara) });
    for (let i = 0; i < 10 * maara; i++) this.ef.savu.lisaa({ x, y, z, vx: vx + (R() - 0.5) * 3, vy: 1 + R() * 3, vz: vz + (R() - 0.5) * 3, nousu: -9, vastus: 0.6,
      elin: 0.5 + R() * 0.4, k0: 0.07, k1: 0.14, a: 0.95, hav: 0.5, c0: [0.5, 0.02, 0.02], c1: [0.3, 0.01, 0.01], tuuli: 0 });
  }
  _paivitaPalat(dt) {
    let n = 0;
    for (const p of this.pala) {
      if (!p.lepo) {
        p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.kx += p.kv * dt; p.ky += p.kv * 0.7 * dt;
        p.vana -= dt;
        if (p.vana <= 0) { p.vana = 0.06; this.ef.savu.lisaa({ x: p.x, y: p.y, z: p.z, elin: 0.5, k0: 0.06, k1: 0.12, a: 0.8, hav: 0.4, c0: [0.45, 0.02, 0.02], nousu: -6, tuuli: 0 }); }
        const maa = MAA + this.navi.nousu(p.x, p.z) + p.s[1] * 0.5;
        if (p.y <= maa) {
          p.y = maa;
          if (Math.abs(p.vy) > 3) { p.vy *= -0.25; p.vx *= 0.45; p.vz *= 0.45; this.ef.veri.lisaa(p.x, p.z, 0.25 + R() * 0.4); }
          else { p.lepo = true; p.kx = 0; this.ef.veri.lisaa(p.x, p.z, 0.3 + R() * 0.35); }
        }
      }
      this._e.set(p.kx, p.ky, 0); this._q.setFromEuler(this._e);
      this._M.compose(this._p.set(p.x, p.y, p.z), this._q, this._s.set(...p.s));
      this.palat.setMatrixAt(n, this._M);
      this.palat.setColorAt(n, this._c.setRGB(0.32 * p.tumma, 0.035 * p.tumma, 0.03 * p.tumma));
      n++;
    }
    this.palat.count = n;
    if (n) { this.palat.instanceMatrix.needsUpdate = true; this.palat.instanceColor.needsUpdate = true; }
  }
  _paivitaRuumiit(dt) {
    for (const r of this.ruumiit) {
      if (r.lento) {   // thrown by the blast: flies, lands, slides a little
        r.vy -= 9.8 * dt; r.x += r.vx * dt; r.z += r.vz * dt; r.y += r.vy * dt;
        r.a.kallis += dt * 4; r.suunta += dt * (r.vx > 0 ? 3 : -3);
        const maa = MAA + this.navi.nousu(r.x, r.z);
        if (r.y <= maa) { this.peli.aani?.isku?.('ruumis_putoaa', r.x, r.z, { voima: Math.min(1, Math.abs(r.vy) / 12) }); r.y = maa; r.lento = false; r.vx *= 0.3; r.vz *= 0.3; r.a.kallis = (R() - 0.5) * 0.4; this.ef.verta(r.x, 0.3, r.z, 1); }
      } else if (Math.abs(r.vx) + Math.abs(r.vz) > 0.05) { r.x += r.vx * dt; r.z += r.vz * dt; r.vx *= Math.exp(-6 * dt); r.vz *= Math.exp(-6 * dt); }
      if (!r.lento && r.veri < 6) {   // the pool spreads for a few seconds
        r.veri += dt;
        if (R() < dt * 2.2) this.ef.veri.lisaa(r.x + (R() - 0.5) * 0.7, r.z + (R() - 0.5) * 0.7, 0.6 + r.veri * 0.22);
      }
    }
  }

  // ---- poses ---------------------------------------------------------------------------------------------------------
  _asentoKavelija(h) {
    const a = nollaa(this._a), t = this.ika;
    const pako = h.tila === 'pako';
    if (pako && h.kyyry > 0) return suojaa(a);
    if (h.valossa) { a.nyokkays = -0.55; kasi(a, 0, 1.9, 1.5, 0.1); return a; }   // shading the eyes from the searchlight
    if (h.tila === 'seisoo') {
      a.paa = Math.sin(t * 0.5 + h.vaihe) * 0.6;
      if (h.puhelin) { kasi(a, 0, 0.35, 1.6, 0); kasi(a, 1, 0.35, 1.6, 0); a.nyokkays = 0.45; a.paa = 0; }
    } else {
      askel(a, h.vaihe, pako);
      if (pako && h.suojaa) { kasi(a, 0, 2.5, 1.7, 0.35); kasi(a, 1, 2.5, 1.7, 0.35); a.nojaus = 0.4; }
      else if (pako) a.paa = Math.sin(t * 3 + h.vaihe) > 0.7 ? 0.9 : 0;   // a look over the shoulder
    }
    if (h.u.tyyppi === 'mummo' || h.u.tyyppi === 'pappa') { a.nojaus += 0.14; a.nyokkays -= 0.1; }
    if (h.kassi && !(pako && h.suojaa)) { a.kassi = true; a.kassiHeilu = -a.kadet[1][0] * 0.3; kasi(a, 1, a.kadet[1][0] * 0.25, 0.05, 0.14); }
    if (h.koira && !pako) kasi(a, 0, 0.45, 0.5, 0.12);
    if (this.sade && !pako && h.i % 3) { a.sateenvarjo = true; kasi(a, 1, 0.4, 1.7, 0.05); a.kassi = false; }
    return a;
  }
  _asentoSeisoja(h) {
    const a = nollaa(this._a), t = this.ika + h.vaihe;
    if (h.tila !== 'paikalla') {
      const pako = h.tila === 'pako';
      if (pako && h.kyyry > 0) return suojaa(a);
      askel(a, h.vaihe, pako);
      if (pako && h.suojaa) { kasi(a, 0, 2.5, 1.7, 0.35); kasi(a, 1, 2.5, 1.7, 0.35); a.nojaus = 0.4; }
      return a;
    }
    // whose turn it is to talk goes round the group
    const p = h.porukka, puhuja = Math.floor(this.ika / 3.5 + p.i * 1.7) % p.jasenet.length === h.nro;
    a.paa = Math.sin(t * 0.4) * 0.35; a.nousu = Math.sin(t * 1.3) * 0.004; a.kallis = Math.sin(t * 0.33) * 0.03;
    const s = h.tyyli, istuu = s === 'penkki' || s === 'terassi';
    if (istuu) {
      istu(a);
      if (s === 'terassi' || h.i % 3 === 0) { a.tolkki = true; const ry = Math.max(0, Math.sin(t * 0.45) - 0.75) * 4; kasi(a, 1, 0.45 + ry * 0.5, 1.0 + ry * 1.1, 0.04); a.nyokkays = -ry * 0.35; }
      else if (h.i % 3 === 1) { kasi(a, 0, 0.45, 1.5, 0); kasi(a, 1, 0.45, 1.5, 0); a.nyokkays = 0.45; }
      a.kallis = 0;
    } else if (s === 'kyykky') {
      kyykky(a);
      kasi(a, 0, 1.0, 0.7, 0.05);
      a.tolkki = true; const ry = Math.max(0, Math.sin(t * 0.5) - 0.7) * 3.3; kasi(a, 1, 0.9 + ry * 0.4, 0.7 + ry * 1.4, 0.05);
    } else if (s === 'tolkki') {
      a.tolkki = true;
      const ry = Math.max(0, Math.sin(t * 0.55) - 0.72) * 3.6;   // a swig now and then
      kasi(a, 1, 0.3 + ry * 0.75, 1.25 + ry * 0.95, 0.06); a.nyokkays = -ry * 0.4;
    } else if (s === 'tupakka') {
      const veto = Math.max(0, Math.sin(t * 0.9) - 0.55) * 2.2;
      a.tupakka = true; kasi(a, 1, 0.2 + veto * 0.45, 0.5 + veto * 1.8, 0.05 - veto * 0.12); h.veti = veto > 0.9;
    } else if (s === 'taskut') {
      kasi(a, 0, -0.12, 0.45, 0.13); kasi(a, 1, -0.12, 0.45, 0.13); a.nojaus = -0.05;
    } else if (s === 'puhelin') {
      kasi(a, 0, 0.35, 1.6, 0); kasi(a, 1, 0.35, 1.6, 0); a.nyokkays = 0.45; a.paa = 0;
    }
    if (puhuja && s !== 'puhelin' && s !== 'kyykky') {
      kasi(a, 0, 0.55 + Math.sin(t * 5.1) * 0.3, 1.25 + Math.sin(t * 6.7) * 0.45, 0.18 + Math.sin(t * 2.3) * 0.1);
      a.nyokkays += Math.sin(t * 7) * 0.05;
    }
    if (s !== 'kyykky' && !istuu) { const i = h.i % 2; a.jalat[i][0] = 0.14; a.jalat[i][1] = 0.24; a.haara = 0.07; }   // weight on one leg
    return a;
  }

  /** dt = game time step (0 when paused); yo = night, sade = raining, kevyt = light quality mode. */
  paivita(dt, yo, sade, kevyt) {
    this.vaki.nayta(!kevyt);
    if (kevyt) return;
    this.yo = yo; this.sade = sade;
    if (dt) {
      this.ika += dt; this._ampu -= dt;
      this.vaarat = this.vaarat.filter((v) => this.ika - v.t < 25);
      this.hakuvali -= dt;
      if (this.hakuvali < 0 && this.reitit.length < REITTEJA && this.haut < 900 && !this.navi.jono.length) { this.hakuvali = 0.12; this._uusiReitti(); }
      this.tarkistus -= dt;
      if (this.tarkistus < 0) {   // soldiers and tanks close by are reason enough
        this.tarkistus = 0.6;
        const uhat = this.peli.sotilaat.filter((s) => s.hp > 0 && !s.talo).concat(this.peli.vaunut);
        const uhka = (h) => uhat.find((s) => Math.abs(s.x - h.x) < 15 && Math.abs(s.z - h.z) < 15);
        for (const h of this.kavelijat) if (h.tila === 'kulkee' || h.tila === 'seisoo') { const u = uhka(h); if (u) this._pakene(h, u.x, u.z); }
        for (const h of this.ihmiset) if (h.tila === 'paikalla') { const u = uhka(h); if (u) this._pakene(h, u.x, u.z); }
      }
      this._liiku(dt);
      this._romahdukset();
      this._paivitaRuumiit(dt);
      if (this.pala.length) this._paivitaPalat(dt);
    }
    this._piirra(dt);   // also when paused: what is in view changes with the camera
  }

  _piirra(dt) {
    const v = this.vaki;
    v.alku();
    let n = 0;
    const maa = (x, z) => MAA + this.navi.nousu(x, z);
    for (const h of this.kavelijat) {
      if (h.tila === 'sisalla') continue;
      // walk a little to the side of the route where there is room, so they don't march in one file
      let x = h.x + Math.cos(h.suunta) * h.sivu, z = h.z - Math.sin(h.suunta) * h.sivu;
      if (!this.navi.kulkee(x, z)) { x = h.x; z = h.z; }
      const y = maa(x, z), d = v.etaisyys(x, y, z);
      if (d < 0) continue;
      v.ihminen(h.u, x, y, z, h.suunta, this._asentoKavelija(h), d < 160);
      n++;
      if (h.koira && d < 320) {
        const k = h.koira, s = Math.sin(h.suunta), c = Math.cos(h.suunta);
        v.koira(k, k.x, maa(k.x, k.z), k.z, k.suunta, k.vaihe, h.tila !== 'seisoo' && !(h.tila === 'pako' && h.kyyry > 0),
          x - c * 0.3 + s * 0.3, y + 0.92 * h.u.koko, z + s * 0.3 + c * 0.3);   // the owner's left hand
      }
    }
    const osuus = this.yo ? 0.6 : this.sade ? 0.55 : 1;
    for (const r of this.ruumiit) {
      const d = v.etaisyys(r.x, r.y, r.z);
      if (d < 0 || d > 260) continue;
      v.ihminen(r.u, r.x, r.y + 0.16, r.z, r.suunta, r.a, d < 140);
    }
    for (const h of this.ihmiset) {
      const p = h.porukka;
      if (h.tila === 'sisalla' || h.tila === 'kuollut' || p.talo?.romahtanut) continue;
      // fewer gangs out at night and in the rain; nobody sits on a wet or broken bench
      if (h.tila === 'paikalla') {
        if (!p.aina && (p.i * 0.618) % 1 > osuus) continue;
        if (p.penkki && (this.sade || p.penkki.tila >= 2)) continue;
      }
      const y = h.tila === 'paikalla' && h.y !== undefined ? MAA + h.y : maa(h.x, h.z), d = v.etaisyys(h.x, y, h.z);
      if (d < 0) continue;
      v.ihminen(h.u, h.x, y, h.z, h.suunta, this._asentoSeisoja(h), d < 160);
      n++;
      // a puff of smoke after a drag, close to the camera
      if (dt && h.tyyli === 'tupakka' && h.tila === 'paikalla' && h.veti && d < 120 && R() < dt * 2.5) {
        const ex = Math.sin(h.suunta), ez = Math.cos(h.suunta);
        this.ef.savu.lisaa({ x: h.x + ex * 0.22, y: y + 1.6 * h.u.koko, z: h.z + ez * 0.22, vx: ex * 0.4, vy: 0.3, vz: ez * 0.4, vastus: 1.2, nousu: 0.25, elin: 1.4 + R(), k0: 0.1, k1: 0.6, a: 0.35, hav: 0.3, c0: [0.75, 0.76, 0.78], tuuli: 0.6 });
      }
    }
    for (const piirra of this.lisapiirrot) piirra(v, dt);
    this.nakyvissa = n;
    v.loppu();
  }
}
