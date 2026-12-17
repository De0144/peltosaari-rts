// The city answers. Poliisisaarto (ideas #22): after three minutes of shooting police cars roll in and block the streets
// at the district's edge, sirens dying one by one, and at dusk and night a helicopter sweeps the blocks with its
// searchlight – people caught in it freeze. Palokunta ja ambulanssi (#23): when a block has burned for a while and the
// fighting has moved away, a fire engine pulls up and puts water on it, and medics carry people to an ambulance; fire
// close by sends them away, and a direct hit leaves a burning wreck. Visual only, apart from the fire brigade turning
// the flames down (the public `teho` of the fire sources).
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';
import { HEHKU } from './yovalot.js';
import { KADUT, reitti, Ajoneuvo, lammikko, hehkuKuva } from './ajoneuvot.js';
import { ulkonako, asento, nollaa, kasi, askel } from './siviilit.js';

const R = Math.random, PI = Math.PI;
const PISAROITA = 700;

export class Virka {
  constructor({ scene, kartta, navi, peli, ef, siviilit, yovalot }) {
    Object.assign(this, { scene, kartta, navi, peli, ef, siviilit, yovalot });
    this.t = 0; this.ammunta = 0; this.viimeLaukaus = -99; this.pamaukset = [];
    this.kadut = Object.fromEntries(Object.entries(KADUT).map(([n, p]) => [n, reitti(p)]));
    this.poliisit = []; this.konstaapelit = []; this.heli = null; this.apu = null; this.palaneet = new Map(); this.apuTauko = 30; this.tarkistus = 1;
    this.yo = false; this.nakyy = true; this._a = asento();
    // two shared blue lights so the facades flash (created up front: adding lights later would recompile every shader)
    this.valot = [0, 1].map(() => { const l = new THREE.PointLight(0x2a5cff, 0, 34, 1.6); l.position.set(0, -50, 0); scene.add(l); return l; });
    this.pisarat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.045, 0.7), new THREE.MeshBasicMaterial({ color: 0xcfe4f4, transparent: true, opacity: 0.55, depthWrite: false }), PISAROITA);
    this.pisarat.frustumCulled = false; this.pisarat.count = 0; scene.add(this.pisarat);
    this.vesi = Array.from({ length: PISAROITA }, () => ({ t: 9 })); this.vesiNro = 0;
    this._M = new THREE.Matrix4(); this._v0 = new THREE.Vector3(); this._v1 = new THREE.Vector3(); this._ylos = new THREE.Vector3(0, 1, 0);
    this.peite = { nayta: true };
    siviilit.lisapiirrot.push((v) => this._piirraVaki(v));
    const rajahdys = ef.rajahdys.bind(ef), suuliekki = ef.suuliekki.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { this._pamaus(x, y, z, laji); return rajahdys(x, y, z, laji, ...muut); };
    ef.suuliekki = (x, y, z, ...muut) => { this.viimeLaukaus = this.t; return suuliekki(x, y, z, ...muut); };
  }
  _pamaus(x, y, z, laji) {
    this.viimeLaukaus = this.t;
    this.pamaukset.push({ x, z, t: this.t });
    if (this.pamaukset.length > 40) this.pamaukset.shift();
    const r = (RAJAHTEET[laji]?.sade ?? 5) * 0.8 + 2;
    for (const a of this._kaikki()) if (Math.hypot(a.x - x, a.z - z) < r && y < 6) a.riko(this.ef);
  }
  _kaikki() { return this.apu ? [...this.poliisit, this.apu.auto, this.apu.ambu] : this.poliisit; }
  _lahella(x, z, r, aika) { return this.pamaukset.some((p) => this.t - p.t < aika && Math.hypot(p.x - x, p.z - z) < r); }

  // ---- the police cordon ----------------------------------------------------------------------------------------------
  saarto() {
    if (this.poliisit.length) return;
    // [street, metres in from the city end]
    let viive = 0;
    for (const [katu, matka] of [['tellus', 108], ['otava', 112], ['jupiter', 100]]) {
      for (const k of [0, 1]) {
        const a = new Ajoneuvo(this.scene, 'poliisi', this.kadut[katu], { vx: 0, maksimi: 17 - k * 2, sivu: k ? -1.7 : 1.7 });
        a.maali = matka + k * 4; a.kaanto = (k ? -1 : 1) * 1.15; a.odotus = viive * 0.4;
        this.poliisit.push(a);
        viive += 1.7;
      }
    }
    this.peli.viesti?.('POLIISI saartaa Peltosaaren', null);
    this.heliOdotus = 20;
  }
  _paivitaPoliisit(dt) {
    for (const a of this.poliisit) {
      const d0 = a.d;
      if (a.odotus > 0) a.odotus -= dt; else a.paivita(dt, this.yo);
      if (a.odotus > 0) { a.d = d0; continue; }
      // swing across the road as it pulls up
      const jaljella = a.maali - a.d;
      a.poikki = jaljella < 9 ? a.kaanto * (1 - Math.max(0, jaljella) / 9) : 0;
      if (a.perilla && !a.miehet) {
        a.miehet = true;
        for (const s of [-1, 1]) {
          const q = a.maailmaan(s * 0.9, -s * 1.3 - 0.4);
          const takana = a.maailmaan(-2.0, s * 1.4);
          this.konstaapelit.push({ auto: a, x: q.x, z: q.z, tx: takana.x, tz: takana.z, vaihe: R() * 9, u: this._konstaapeli() });
        }
      }
    }
    for (const k of this.konstaapelit) {
      const dx = k.tx - k.x, dz = k.tz - k.z, d = Math.hypot(dx, dz);
      k.liikkuu = d > 0.15;
      if (k.liikkuu) { const s = Math.min(d, 1.5 * dt); k.x += dx / d * s; k.z += dz / d * s; k.suunta = Math.atan2(dx, dz); k.vaihe += s * 4; }
      else k.suunta = Math.atan2(20 - k.x, -k.z);   // watching the district
    }
  }
  _konstaapeli() {
    const u = ulkonako('arki');
    // dark uniform, peaked cap, hi-vis vest with reflective bands (hahmot 18.12.)
    u.takki = new THREE.Color(0x1d2840); u.housu = new THREE.Color(0x1a2440); u.hattu = 'lakki'; u.hattuVari = new THREE.Color(0x1a2440); u.reppu = false; u.raidat = false;
    u.liivi = true; u.liiviVari = new THREE.Color(0xc6e01a); u.heijastin = true; u.heijastinVari = new THREE.Color(1.6, 1.65, 1.7);
    return u;
  }

  // ---- the helicopter --------------------------------------------------------------------------------------------------
  helikopteri() {
    if (this.heli) return;
    const g = new THREE.Group();
    const maali = new THREE.MeshStandardMaterial({ color: 0x1c2b4a, roughness: 0.35, metalness: 0.4 });
    const osa = (geo, x, y, z, mat = maali) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    osa(new THREE.CapsuleGeometry(1.15, 2.4, 6, 14).rotateX(PI / 2), 0, 0, 0.5);
    osa(new THREE.SphereGeometry(0.95, 14, 10), 0, 0.05, 2.2, new THREE.MeshStandardMaterial({ color: 0x0d1a24, roughness: 0.08, metalness: 0.6 }));
    osa(new THREE.CylinderGeometry(0.18, 0.42, 4.6, 10).rotateX(PI / 2), 0, 0.3, -3.6);
    osa(new THREE.BoxGeometry(0.12, 1.5, 0.8), 0, 0.9, -5.7); osa(new THREE.BoxGeometry(2.0, 0.08, 0.5), 0, 0.35, -5.0);
    osa(new THREE.BoxGeometry(2.3, 0.14, 1.0), 0, -0.2, 0.3, new THREE.MeshStandardMaterial({ color: 0xc6e01a, roughness: 0.5 }));
    for (const x of [-1.05, 1.05]) { osa(new THREE.CylinderGeometry(0.07, 0.07, 4, 6).rotateX(PI / 2), x, -1.55, 0.5); for (const z of [-0.4, 1.4]) osa(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 6), x * 0.9, -1.15, z); }
    this.roottori = new THREE.Group(); this.roottori.position.set(0, 1.45, 0.4); g.add(this.roottori);
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.04, 0.28).translate(2.8, 0, 0), maali); l.rotation.y = i * PI / 2; this.roottori.add(l); }
    osa(new THREE.CircleGeometry(5.7, 28).rotateX(-PI / 2), 0, 1.44, 0.4, new THREE.MeshBasicMaterial({ color: 0x8894a8, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }));
    this.takaroottori = osa(new THREE.BoxGeometry(0.04, 1.5, 0.14), 0.16, 0.9, -5.75);
    this.majakka = new THREE.Sprite(new THREE.SpriteMaterial({ map: hehkuKuva, color: new THREE.Color(3, 0.2, 0.1), transparent: true, depthWrite: false, ...HEHKU }));
    this.majakka.position.set(0, -1.2, -0.4); this.majakka.scale.set(1.6, 1.6, 1); g.add(this.majakka);
    this.scene.add(g);
    // the searchlight: a cone of light that fades towards the ground, a bright spot where it lands
    // soft volumetric look: thick through the middle, nothing at the silhouette, fading towards the ground
    const kartio = new THREE.ConeGeometry(1, 1, 40, 8, true).translate(0, -0.5, 0);
    this.keila = new THREE.Mesh(kartio, new THREE.ShaderMaterial({
      uniforms: { uVari: { value: new THREE.Color(0.62, 0.7, 0.86) }, uTeho: { value: 0.16 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...HEHKU,
      vertexShader: `varying float vPit; varying vec3 vN; varying vec3 vW;
void main() { vPit = -position.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * vec3(position.x, 0.0, position.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uVari; uniform float uTeho; varying float vPit; varying vec3 vN; varying vec3 vW;
void main() { vec3 V = normalize(cameraPosition - vW);
  float lapi = pow(abs(dot(normalize(vN), V)), 2.2);
  float pit = (0.35 + 0.65 * pow(1.0 - vPit, 1.4)) * smoothstep(0.0, 0.04, vPit);
  float poly = 0.82 + 0.18 * sin(vW.y * 0.9 + vW.x * 0.3) * sin(vW.z * 0.7 - vW.y * 0.4);
  gl_FragColor = vec4(uVari, uTeho * lapi * pit * poly); }`,
    }));
    this.keila.frustumCulled = false; this.keila.renderOrder = 13; this.scene.add(this.keila);
    this.laikka = lammikko(this.scene, 26, [0.75, 0.8, 0.95]);
    this.heli = g;
    this.heliKulma = R() * 6.283; this.kohde = { x: 20, z: 20 }; this.valo = { x: 20, z: 20 };
  }
  _paivitaHeli(dt) {
    const h = this.heli;
    // orbit where the noise is
    const tuoreet = this.pamaukset.filter((p) => this.t - p.t < 20);
    if (tuoreet.length) { this.kohde.x = tuoreet.reduce((s, p) => s + p.x, 0) / tuoreet.length; this.kohde.z = tuoreet.reduce((s, p) => s + p.z, 0) / tuoreet.length; }
    this.heliKulma += dt * 0.13;
    const tx = this.kohde.x + Math.cos(this.heliKulma) * 75, tz = this.kohde.z + Math.sin(this.heliKulma) * 75;
    if (!this.heliPaikka) this.heliPaikka = new THREE.Vector3(this.kohde.x - 420, 70, this.kohde.z - 160);
    const pp = this.heliPaikka, dx = tx - pp.x, dz = tz - pp.z, d = Math.hypot(dx, dz), s = Math.min(d, 26 * dt);
    if (d > 0.1) { pp.x += dx / d * s; pp.z += dz / d * s; }
    h.position.set(pp.x, 52 + Math.sin(this.t * 0.7) * 1.5, pp.z);
    h.rotation.set(0.09, Math.atan2(dx, dz), Math.sin(this.t * 0.5) * 0.06, 'YXZ');
    this.roottori.rotation.y += dt * 31; this.takaroottori.rotation.x += dt * 47;
    this.majakka.visible = this.t % 1.1 < 0.12;
    // the beam wanders over facades and yards
    const vx = this.kohde.x + Math.sin(this.t * 0.31) * 38 + Math.sin(this.t * 0.93) * 9, vz = this.kohde.z + Math.cos(this.t * 0.23) * 34 + Math.sin(this.t * 0.71) * 9;
    this.valo.x += (vx - this.valo.x) * Math.min(1, dt); this.valo.z += (vz - this.valo.z) * Math.min(1, dt);
    const paalla = this.yo || this.ilta;
    this.keila.visible = this.laikka.visible = paalla;
    this.siviilit.valokeila = paalla ? { x: this.valo.x, z: this.valo.z, r: 8 } : null;
    if (paalla) {
      const a = new THREE.Vector3(pp.x, h.position.y - 1.3, pp.z), b = new THREE.Vector3(this.valo.x, 0.1, this.valo.z), suunta = b.clone().sub(a), l = suunta.length();
      this.keila.position.copy(a); this.keila.scale.set(9, l, 9);
      this.keila.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), suunta.normalize());
      this.laikka.position.set(this.valo.x, 0.15, this.valo.z);
    }
  }

  // ---- fire brigade and ambulance -----------------------------------------------------------------------------------
  palokunta(talo) {
    if (this.apu) return false;
    let paras = null;
    for (const r of Object.values(this.kadut)) { const l = r.lahin(talo.x, talo.z); if (!paras || l.etaisyys < paras.etaisyys) paras = { ...l, r }; }
    if (!paras || paras.etaisyys > 150) return false;
    const katu = paras.r, d0 = Math.max(12, paras.d), k = katu.kohta(d0, { x: 0, z: 0 });
    const pisteet = katu.p.filter((_, i) => katu.s[i] < d0 - 3).concat([[k.x, k.z]]);
    const b = talo.bbox, puoli = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2;
    if (paras.etaisyys > puoli + 22) {
      // off the street and across the yard to within hose reach (a path with room for a truck)
      const sx = k.x - talo.x, sz = k.z - talo.z, l = Math.hypot(sx, sz) || 1;
      const maali = this.navi.lahin(talo.x + sx / l * (puoli + 15), talo.z + sz / l * (puoli + 15), 16, 2);
      const polku = maali && this.navi.hae(k.x, k.z, maali.x, maali.z, 2);
      const loppu = polku?.[polku.length - 1];
      if (!loppu || Math.hypot(loppu.x - talo.x, loppu.z - talo.z) > puoli + 30) return false;
      for (const q of polku) pisteet.push([q.x, q.z]);
    }
    const r = reitti(pisteet), maali = r.pituus;
    const auto = new Ajoneuvo(this.scene, 'paloauto', r, { vx: Math.max(0, maali - 190), maksimi: 14, sivu: 1.4 });
    auto.maali = maali;
    const ambu = new Ajoneuvo(this.scene, 'ambulanssi', r, { vx: Math.max(0, maali - 225), maksimi: 14, sivu: 1.6 });
    ambu.maali = Math.max(4, maali - 15);
    this.apu = { talo, auto, ambu, tila: 'tulee', aika: 0, alku: new Map(), paarit: null, keikkoja: 0 };
    this.peli.viesti?.('PALOKUNTA ja ambulanssi tulossa', null);
    return true;
  }
  _paivitaApu(dt) {
    const A = this.apu, { auto, ambu, talo } = A;
    auto.paivita(dt, this.yo); ambu.paivita(dt, this.yo);
    A.aika += dt;
    const vaarassa = this._lahella(auto.x, auto.z, 40, 6);
    // they stay until the fires are down (the house itself and the burning rubble), or 6 minutes, or shells land close
    if (A.tila === 'sammuttaa') A.tyhja = this._palot(talo).length ? 0 : (A.tyhja || 0) + dt;
    if (A.tila !== 'lahtee' && !auto.rikki && (vaarassa || A.tyhja > 12 || A.aika > 360)) {
      A.tila = 'lahtee'; A.paarit = null;
      auto.maali = Math.max(0, auto.d - 190); ambu.maali = Math.max(0, ambu.d - 190);
    }
    if (A.tila === 'tulee' && auto.perilla) { A.tila = 'sammuttaa'; A.aika = 0; }
    if (A.tila === 'sammuttaa' && !auto.rikki) this._ruiskuta(A, dt);
    if (ambu.perilla && !ambu.rikki && A.tila !== 'lahtee') this._paarit(A, dt);
    if (A.tila === 'lahtee' && (auto.rikki || auto.perilla) && (ambu.rikki || ambu.perilla)) {
      if (!auto.rikki) auto.poista();
      if (!ambu.rikki) ambu.poista();
      this.apu = null; this.apuTauko = 60;
    }
  }
  /** What is still burning at this house: its own fires, or once it has come down, the fires in the rubble. */
  _palot(talo) {
    if (!talo.romahtanut && talo.palot?.length) return talo.palot;
    const b = talo.bbox;
    return this.ef.lahteet.filter((p) => p.laji === 'palo' && !p.poistettu && p.x > b.x0 - 8 && p.x < b.x1 + 8 && p.z > b.z0 - 8 && p.z < b.z1 + 8);
  }
  _ruiskuta(A, dt) {
    const palot = this._palot(A.talo);
    // a standing house's flames give way, slowly, to a little over half their strength (the fire still brings it
    // down: that is the game's rule); the rubble fires they put out one at a time
    const rauniossa = A.talo.romahtanut || !A.talo.palot?.length;
    for (const p of palot) {
      if (!A.alku.has(p)) A.alku.set(p, p.teho ?? 1);
      if (rauniossa) { p.teho = (p.teho ?? 1) - dt * 0.03; if (p.teho < 0.12) p.poistettu = true; }
      else p.teho = Math.max(A.alku.get(p) * 0.55, (p.teho ?? 1) - dt * 0.025);
    }
    const kohde = palot.length ? palot[Math.floor(this.t / 6) % palot.length] : { x: A.talo.x, y: A.talo.korkeus * 0.6, z: A.talo.z };
    const suu = A.auto.maailmaan(0.6, 1.6), y0 = 3.3, matka = Math.hypot(kohde.x - suu.x, kohde.z - suu.z);
    if (matka > 60) return;
    const T = Math.max(0.6, Math.min(1.7, matka / 20));
    for (let i = 0; i < Math.ceil(dt * 420); i++) {
      const k = this.vesiNro++ % PISAROITA, w = this.vesi[k];
      const hx = (R() - 0.5) * 1.1, hz = (R() - 0.5) * 1.1;
      w.t = -R() * dt; w.T = T * (0.95 + R() * 0.1); w.x = suu.x; w.y = y0; w.z = suu.z;
      w.vx = (kohde.x + hx - suu.x) / T; w.vz = (kohde.z + hz - suu.z) / T; w.vy = (kohde.y - y0 + 4.9 * T * T) / T + (R() - 0.5) * 0.8;
    }
    this.vesiMax = Math.min(PISAROITA, this.vesiNro);
    if (R() < dt * 9) this.ef.savu.lisaa({ x: kohde.x + (R() - 0.5) * 2, y: kohde.y + R(), z: kohde.z + (R() - 0.5) * 2, vx: (R() - 0.5) * 1.5, vy: 1.5 + R() * 2, vz: (R() - 0.5) * 1.5, vastus: 0.6, nousu: 0.4, elin: 3 + R() * 3, k0: 1, k1: 4, a: 0.55, hav: 0.3, c0: [0.82, 0.84, 0.86], c1: [0.7, 0.72, 0.74], tuuli: 1 });
  }
  /** Two medics fetch someone from the block's door and carry them to the ambulance. */
  _paarit(A, dt) {
    if (A.keikkoja >= 3 && !A.paarit) return;
    if (!A.paarit) {
      const takaovi = A.ambu.maailmaan(0, -3.6);
      let ovi = null, od = Infinity;
      for (const o of this.siviilit.ovet) if (o.talo === A.talo) { const d = Math.hypot(o.x - takaovi.x, o.z - takaovi.z); if (d < od) { od = d; ovi = o; } }
      const q = ovi || { x: A.talo.x, z: A.talo.z };
      const polku = A.talo.romahtanut ? null : this.navi.hae(takaovi.x, takaovi.z, q.x, q.z, 0);
      if (!polku || polku.length < 2) { A.keikkoja = 9; return; }   // no door left to carry anyone from
      A.paarit = { p: [takaovi, ...polku], d: 0, suunta: 1, odotus: 0, r: null };
      A.paarit.r = reitti(A.paarit.p.map((v) => [v.x, v.z]));
      A.paarit.u = [this._ensihoitaja(), this._ensihoitaja()];
      A.paarit.uhri = ulkonako(R() < 0.5 ? 'arki' : 'mummo');
    }
    const P = A.paarit;
    if (P.odotus > 0) { P.odotus -= dt; return; }
    P.d += P.suunta * (P.suunta > 0 ? 2.4 : 1.6) * dt;
    if (P.suunta > 0 && P.d >= P.r.pituus) { P.suunta = -1; P.odotus = 4; P.d = P.r.pituus; }
    else if (P.suunta < 0 && P.d <= 0) { A.paarit = null; A.keikkoja++; }
  }
  _ensihoitaja() {
    const u = ulkonako('arki');
    u.takki = new THREE.Color(0xe06a12); u.housu = new THREE.Color(0x16233d); u.hattu = 'lyhyet'; u.reppu = false; u.raidat = true; u.raitaVari = new THREE.Color(0xd9dde0);
    u.heijastin = true; u.heijastinVari = new THREE.Color(1.6, 1.65, 1.7);
    return u;
  }
  _palomies(i) {
    const u = ulkonako('arki');
    u.takki = new THREE.Color(0x1c1f29); u.housu = new THREE.Color(0x1c1f29); u.hattu = 'palokypara'; u.hattuVari = new THREE.Color(0xe2b51c); u.reppu = false; u.raidat = true; u.raitaVari = new THREE.Color(1.5, 1.45, 0.6);
    u.heijastin = true; u.heijastinVari = new THREE.Color(1.6, 1.5, 0.45); u.letku = i === 1; u.letkuVari = new THREE.Color(0xd8d2c4);
    return u;
  }

  // ---- drawing the people -------------------------------------------------------------------------------------------
  _piirraVaki(v) {
    if (!this.nakyy) return;
    for (const k of this.konstaapelit) {
      if (k.auto.rikki) continue;
      const a = nollaa(this._a), d = v.etaisyys(k.x, 0.09, k.z);
      if (d < 0) continue;
      if (k.liikkuu) askel(a, k.vaihe, false);
      else { kasi(a, 0, 0.35, 1.5, 0.02); kasi(a, 1, Math.sin(this.t * 0.4 + k.vaihe) > 0.6 ? 1.4 : 0.1, 0.3); a.paa = Math.sin(this.t * 0.3 + k.vaihe) * 0.6; }
      v.ihminen(k.u, k.x, 0.09, k.z, k.suunta || 0, a, d < 160);
    }
    // firemen by the truck while it is putting the fire out: one aims the nozzle at the house, one with a hose roll
    const A = this.apu;
    if (A && A.tila === 'sammuttaa' && !A.auto.rikki) {
      A.palomiehet = A.palomiehet || [this._palomies(0), this._palomies(1)];
      // both on the side of the truck with walkable ground (not inside a wall)
      if (A.palosivu === undefined) { const t = A.auto.maailmaan(1.9, 0); A.palosivu = this.navi.kulkee(t.x, t.z) ? 1 : -1; }
      for (let i = 0; i < 2; i++) {
        const q = A.auto.maailmaan(A.palosivu * (i ? 2.6 : 1.9), i ? -1.8 : 2.2);
        const d = v.etaisyys(q.x, 0.09, q.z); if (d < 0) continue;
        const a = nollaa(this._a), suunta = Math.atan2(A.talo.x - q.x, A.talo.z - q.z);
        if (i === 0) { kasi(a, 0, 1.25, 0.35, 0.05); kasi(a, 1, 1.15, 0.45, 0.05); a.nojaus = 0.12; a.jalat[0][0] = 0.25; a.jalat[1][0] = -0.2; }
        else { kasi(a, 0, 0.2, 0.3); kasi(a, 1, Math.sin(this.t * 0.5) > 0.3 ? 1.2 : 0.15, 0.4); a.paa = 0.3 * Math.sin(this.t * 0.4); }
        v.ihminen(A.palomiehet[i], q.x, 0.09, q.z, suunta + (i ? 0.6 : 0), a, d < 160);
      }
    }
    const P = this.apu?.paarit;
    if (!P) return;
    const kuorma = P.suunta < 0, kohdat = [1.0, -1.0].map((o) => P.r.kohta(P.d + o, { x: 0, z: 0 }));
    if (!kohdat[0] || !kohdat[1]) return;
    const suunta = Math.atan2(kohdat[0].x - kohdat[1].x, kohdat[0].z - kohdat[1].z) + (P.suunta < 0 ? PI : 0);
    const mx = (kohdat[0].x + kohdat[1].x) / 2, mz = (kohdat[0].z + kohdat[1].z) / 2;
    if (v.etaisyys(mx, 0.09, mz) < 0) return;
    for (let i = 0; i < 2; i++) {
      const q = kohdat[i], a = nollaa(this._a);
      if (P.odotus <= 0) askel(a, this.t * 6 + i * 1.7, false);
      kasi(a, 0, i ? 0.55 : -0.55, 0.35, 0.02); kasi(a, 1, i ? 0.55 : -0.55, 0.35, 0.02);
      v.ihminen(P.u[i], q.x, 0.09, q.z, suunta, a, true);
    }
    if (kuorma) { const a = nollaa(this._a); a.makaa = true; v.ihminen(P.uhri, mx, 0.95, mz, suunta, a, true); }
  }

  paivita(dt, yo, ilta, kevyt) {
    this.yo = yo; this.ilta = ilta; this.nakyy = !kevyt;   // light quality keeps the vehicles, drops their people and lights
    if (!dt) return;
    this.t += dt;
    if (this.t - this.viimeLaukaus < 8) this.ammunta += dt;
    if (this.ammunta > 180 && !this.poliisit.length) this.saarto();
    if (this.poliisit.length) {
      this._paivitaPoliisit(dt);
      if (!this.heli && (this.heliOdotus -= dt) < 0 && (yo || ilta)) this.helikopteri();
    }
    if (this.heli) this._paivitaHeli(dt);
    if (this.apu) this._paivitaApu(dt);
    else if ((this.apuTauko -= dt) < 0 && (this.tarkistus -= dt) < 0) {
      this.tarkistus = 2;
      for (const talo of this.kartta.taloLista) {
        if (!this._palot(talo).length) { this.palaneet.delete(talo); continue; }
        if (!this.palaneet.has(talo)) this.palaneet.set(talo, this.t);
        // not straight into the blast: they come once it has burned a while and the shelling there has stopped
        if (this.t - this.palaneet.get(talo) > 70 && !this._lahella(talo.x, talo.z, 60, 35) && this.palokunta(talo)) break;
      }
    }
    for (const a of this._kaikki()) this.peli.aani?.ajoneuvo?.(a);
    if (this.heli) this.peli.aani?.kopteri?.(this.heli.position.x, this.heli.position.z);
    // the blue flash on the walls: the two emergency vehicles nearest the camera focus
    const vilkkuvat = this._kaikki().filter((a) => !a.rikki && a.vilkut.length);
    const k = this.siviilit.kamera.position;
    vilkkuvat.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z));
    // light quality: the two lights stay in the scene at zero intensity (removing them changed the light count, and
    // that recompiled every lit material: a 0.3-0.8 s freeze at the quality step, measured 17.12.)
    this.valot.forEach((l, i) => {
      const a = vilkkuvat[i];
      if (!a) { l.intensity = 0; return; }
      l.position.set(a.x, 3.4, a.z);
      l.intensity = !kevyt && Math.floor(a.t * 7) % 2 === i % 2 ? (yo ? 190 : 60) : 0;
    });
    // water (unlit: follows the time of day by hand)
    this.pisarat.material.color.setRGB(...(yo ? [0.2, 0.25, 0.32] : ilta ? [0.75, 0.68, 0.6] : [0.82, 0.9, 0.96]));
    let n = 0;
    for (let i = 0; i < (this.vesiMax || 0); i++) {
      const w = this.vesi[i];
      if (w.t > (w.T ?? 0)) continue;
      w.t += dt;
      if (w.t < 0 || w.t > w.T) continue;
      // a streak along its flight, spreading as it goes
      const px = w.x + w.vx * w.t, py = w.y + w.vy * w.t - 4.9 * w.t * w.t, pz = w.z + w.vz * w.t, lev = 1 + w.t * 2.2;
      this._M.lookAt(this._v0.set(0, 0, 0), this._v1.set(w.vx, w.vy - 9.8 * w.t, w.vz), this._ylos).scale(this._v1.set(lev, lev, 1)).setPosition(px, py, pz);
      this.pisarat.setMatrixAt(n++, this._M);
    }
    this.pisarat.count = n; this.pisarat.instanceMatrix.needsUpdate = true;
  }
}
