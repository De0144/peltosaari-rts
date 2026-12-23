// Called-in strikes (TUKI panel): A-10 gun run, dive bomb, fire bombs and the big one. Visible aircraft and falling
// bombs; damage goes through peli._rajahda so buildings, people and vehicles react the same way as to any blast.
// Sounds are asked from the audio module by name (aani.isku), if it provides them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vrng as R } from './apu.js';
import { TUULI } from './efektit.js';

const osa = (g, x, y, z) => { g.translate(x, y, z); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
const putki = (r0, r1, l, x, y, z, n = 16) => {   // 16 sides + smooth shading: round, not a faceted block
  const g = new THREE.CylinderGeometry(r1, r0, l, n); g.rotateX(Math.PI / 2); return osa(g, x, y, z); };
const levy = (w, h, d, x, y, z) => osa(new THREE.BoxGeometry(w, h, d), x, y, z);

/** Low-poly ground-attack aircraft, nose towards +z, about 16 m long. */
function koneGeo() {
  return mergeGeometries([
    putki(0.85, 0.8, 10, 0, 0, 0), putki(0.8, 0.15, 3.4, 0, 0, 6.7), putki(0.35, 0.85, 3, 0, 0.1, -6.5),
    levy(0.8, 0.55, 2.2, 0, 0.75, 3.2), putki(0.12, 0.12, 1.8, 0, -0.45, 8.6, 6),
    levy(17.5, 0.22, 2.5, 0, -0.35, 0.3), levy(3.4, 0.2, 2.1, 0, -0.33, 0.1),
    putki(0.78, 0.7, 3.8, -1.55, 0.95, -3.6), putki(0.78, 0.7, 3.8, 1.55, 0.95, -3.6),
    levy(6.6, 0.18, 1.6, 0, 0.1, -7.6), levy(0.2, 2.7, 1.7, -3.2, 1.1, -7.6), levy(0.2, 2.7, 1.7, 3.2, 1.1, -7.6),
  ]);
}
/** A finned bomb, nose towards +z, about 2.4 m long (drawn larger than life so it reads from above). */
function pommiGeo() {
  return mergeGeometries([putki(0.42, 0.42, 1.7, 0, 0, 0), putki(0.42, 0.05, 0.8, 0, 0, 1.2), putki(0.18, 0.4, 0.6, 0, 0, -1.1),
    levy(1.2, 0.06, 0.6, 0, 0, -1.3), levy(0.06, 1.2, 0.6, 0, 0, -1.3)]);
}

/**
 * Cargo parachute of radius R: an open canopy with the vent hole at the top, sewn from 16 gores in alternating pale
 * and olive cloth (one colour per gore, so the panels stay crisp), and the 16 rigging lines from the skirt down to one
 * point `pera` metres below the canopy's centre (the bomb's tail).
 */
function varjoOsat(R, pera) {
  const kupu = new THREE.SphereGeometry(R, 16, 6, 0, Math.PI * 2, Math.PI * 0.07, Math.PI * 0.35).toNonIndexed();
  const p = kupu.attributes.position, vari = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2);
    const c = Math.floor((Math.atan2(z, x) + Math.PI) / (2 * Math.PI) * 16) % 2 ? [0.42, 0.45, 0.3] : [0.86, 0.84, 0.78];
    for (let j = 0; j < 3; j++) vari.set(c, (i + j) * 3);
  }
  kupu.setAttribute('color', new THREE.BufferAttribute(vari, 3));
  const ra = R * Math.sin(Math.PI * 0.42), ya = R * Math.cos(Math.PI * 0.42), viivat = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; viivat.push(Math.cos(a) * ra, ya, Math.sin(a) * ra, 0, pera, 0); }
  const punokset = new THREE.BufferGeometry();
  punokset.setAttribute('position', new THREE.Float32BufferAttribute(viivat, 3));
  return { kupu, punokset };
}

// käyttäjä 16.12. (IDEAT #14): the plane does not drop out of an empty sky – coloured smoke marks the spot first,
// pulsing chevrons on the ground show the line it will come along, and the wind carries the aim a little.
const MERKKI_S = 7.5;
const MERKKIVARI = { a10: [0.95, 0.1, 0.06], pommi: [1, 0.72, 0.05], palopommi: [0.62, 0.14, 0.82] };
const _p = new THREE.Vector3();

/** TUKI entries flown in by an aircraft (handled here). */
export const ILMAISKUT = ['a10', 'pommi', 'palopommi', 'isopommi'];

export class Iskut {
  constructor(peli) {
    this.peli = peli;
    this.koneet = []; this.pommit = []; this.ajat = []; this.aika = 0;
    this.merkit = []; this.soihdut = [];
    this.tehoste = null;                       // (laji, {x,y,z}, dir, talo, vaihe) extra spectacle (ilmatuki.js)
    this.onKone = null; this.onPommi = null; this.onOsuma = null;   // camera hooks
    this._v = new THREE.Vector3();
  }

  get scene() { return this.peli.ef.scene; }
  _aani(nimi, x, z, o) { this.peli.aani?.isku?.(nimi, x, z, o); }
  _myohemmin(s, f) { this.ajat.push({ t: this.aika + s, f }); }

  _kone(x, z, { korkeus = 45, nopeus = 95, koko = 1.3, alku = 450, vari = 0x6d726c, suunta = null, syoksy = null } = {}) {
    this._koneG ??= koneGeo();
    const mesh = new THREE.Mesh(this._koneG, new THREE.MeshStandardMaterial({ color: vari, roughness: 0.65, metalness: 0.2 }));
    mesh.scale.setScalar(koko); mesh.castShadow = true; mesh.frustumCulled = false;
    // across the usual view (north or south), with some spread
    const a = suunta ?? (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.8;
    const k = { mesh, x, z, dx: Math.sin(a), dz: Math.cos(a), suunta: a, s: -alku, korkeus, nopeus, tehtavat: [], syoksy, kaarto: R() < 0.5 ? 1 : -1 };
    this.scene.add(mesh); this.koneet.push(k);
    this._aseta(k);
    return k;
  }
  /** Run f once when the plane is at distance s (metres before the target are negative). */
  _kohdalla(k, s, f) { k.tehtavat.push({ s, f }); }
  _aseta(k) {
    if (k.syoksy) return this._asetaSyoksy(k);
    const y = k.korkeus + Math.max(0, k.s) * 0.12;   // pulls up and away after the pass
    k.mesh.position.set(k.x + k.dx * k.s, y, k.z + k.dz * k.s);
    k.mesh.rotation.set(k.s > 0 ? -0.12 : 0.03, k.suunta, Math.sin(this.aika * 1.7) * 0.05 + (k.s > 60 ? 0.35 : 0), 'YXZ');
  }
  /**
   * A gun or bomb run as flown: a straight dive from altitude onto the target, the pull-out bottoming over it, and a
   * climbing break turn away to one side with the wings rolled hard over.
   * syoksy = {h0: height at s0, s0, h: lowest point (at s = 0)}; the dive slope is kept through the pull-out.
   */
  _asetaSyoksy(k) {
    const { h0, s0, h } = k.syoksy, s = k.s, V = 60;
    const kulma = (h0 - h) / (-s0 - V / 2);                         // dive slope (m per m) that meets the pull-out arc at s = -V
    const a = kulma / (2 * V), hV = h + a * V * V;                  // arc y = h + a s² from -V to V
    let y, dy;
    if (s < -V) { y = hV + (-V - s) * kulma; dy = -kulma; }
    else if (s < V) { y = h + a * s * s; dy = 2 * a * s; }
    else { const u = s - V; y = hV + kulma * u + 0.0016 * u * u; dy = kulma + 0.0032 * u; }
    const u2 = Math.max(0, s - 30), sivu = 0.0024 * u2 * u2 * k.kaarto, dsivu = 0.0048 * u2 * k.kaarto;
    k.mesh.position.set(k.x + k.dx * s + k.dz * sivu, y, k.z + k.dz * s - k.dx * sivu);
    const rulla = s > 10 ? -k.kaarto * Math.min(1.15, (s - 10) * 0.014) : Math.sin(this.aika * 1.7) * 0.04;
    k.mesh.rotation.set(-Math.atan(dy), k.suunta - Math.atan(dsivu), rulla, 'YXZ');
  }

  /** Release a bomb that lands on (x, z) after `kesto` seconds from height h, moving along the flight direction. */
  _pommi(k, x, z, { kesto = 3, h = 45, koko = 1.4, varjo = false, osu }) {
    this._pommiG ??= pommiGeo();
    const mesh = new THREE.Mesh(this._pommiG, new THREE.MeshStandardMaterial({ color: varjo ? 0x8f948a : 0x4d5348, emissive: 0x15171a, roughness: 0.55, metalness: 0.25 }));   // reads against a bright sky, not a black cut-out
    mesh.scale.setScalar(koko); mesh.castShadow = true; mesh.frustumCulled = false; this.scene.add(mesh);
    // the yellow band of a live high-explosive filling, just behind the nose
    this._renkaG ??= (() => { const g = new THREE.CylinderGeometry(0.43, 0.43, 0.12, 16, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.75); return g; })();
    const rengas = new THREE.Mesh(this._renkaG, new THREE.MeshStandardMaterial({ color: 0xc8a02c, roughness: 0.6, metalness: 0.1 }));
    rengas.castShadow = true; rengas.frustumCulled = false; mesh.add(rengas);
    let kuomu = null;
    if (varjo) {   // the big one comes down under a parachute: canopy and rigging in one group that swings with the bomb
      const { kupu, punokset } = varjoOsat(koko * 2.2, -koko * 3.0);
      const kangas = new THREE.Mesh(kupu, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
      const narut = new THREE.LineSegments(punokset, new THREE.LineBasicMaterial({ color: 0x2a2a26 }));
      kuomu = new THREE.Group(); kuomu.add(kangas, narut);
      for (const o of [kuomu, kangas, narut]) o.frustumCulled = false;
      this.scene.add(kuomu);
    }
    const maa = this.peli.k.korkeus(x, z);
    const x0 = k.mesh.position.x, z0 = k.mesh.position.z;
    const pommi = { mesh, kuomu, t: 0, kesto, x0, z0, y0: Math.max(h, maa + 10), x, z, y: maa, osu, dx: k.dx, dz: k.dz };
    this.pommit.push(pommi);
    this.onPommi?.(pommi, k);
    return pommi;
  }

  _rajahdys(laji, x, y, z, puoli, kevyt = false, suunta = null) {
    const P = this.peli;
    let talo = P.k.taloKohdassa(x, z);
    if (talo?.romahtanut) talo = null;
    const vaihe = talo?._vaihe || 0;
    P._rajahda(laji, x, y, z, puoli, talo, talo ? new THREE.Vector3(0, 1, 0) : null, null, null, kevyt);
    if (suunta) this.tehoste?.(laji, { x, y, z }, suunta, talo, vaihe);
    if (!kevyt) this.onOsuma?.(laji, x, y, z);
  }

  // ------------------------------------------------------------------------------------------------ the strikes
  /** Returns seconds until the first impact (for the warning circle). */
  tilaa(puoli, laji, x, z) {
    if (laji === 'isopommi') { this._jattipommi(puoli, x, z); return; }
    const suunta = (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.8;
    this._merkkisavu(puoli, laji, x, z, suunta);
    const w = this.peli.varoitukset[this.peli.varoitukset.length - 1];   // the warning circle follows the real arrival
    if (w && w.laji === laji) { w.alku = this.peli.aika + MERKKI_S + 3; w.loppu = w.alku + 3; }
    const tx = x + TUULI.x * 5, tz = z + TUULI.z * 5;                    // the drifting smoke is what the pilot aims at
    this._myohemmin(MERKKI_S, () => {
      if (laji === 'a10') this._a10(puoli, tx, tz, suunta);
      else if (laji === 'pommi') this._syoksypommi(puoli, tx, tz, suunta);
      else this._palopommit(puoli, tx, tz, suunta);
    });
  }

  _merkkisavu(puoli, laji, x, z, suunta) {
    const vari = MERKKIVARI[laji], y = this.peli.k.korkeus(x, z);
    // chevrons along the approach, pointing at the target
    this._nuoliG ??= (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 2.2, -2.4, 0, -1.4, -2.4, 0, 0.2, 0, 0, 2.2, -2.4, 0, 0.2, 0, 0, 3.8, 0, 0, 2.2, 0, 0, 3.8, 2.4, 0, 0.2, 0, 0, 2.2, 2.4, 0, 0.2, 2.4, 0, -1.4], 3)); return g; })();
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...vari).multiplyScalar(1.2), transparent: true, opacity: 0.4, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const nuolet = new THREE.InstancedMesh(this._nuoliG, mat, 9);
    nuolet.frustumCulled = false; nuolet.renderOrder = 18;
    this.scene.add(nuolet);
    this.merkit.push({ x, y, z, vari, t: 0, aj: 0, puoli, dx: Math.sin(suunta), dz: Math.cos(suunta), suunta, nuolet, vaisto: false });
    this.peli.aani?.savu?.(x, z);
    if (puoli === 0) this.peli.viesti('Merkkisavu maassa – kone tulee linjaa pitkin', 0, { x, z });
  }

  _paivitaMerkit(dt) {
    const ef = this.peli.ef, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = this.merkit.length - 1; i >= 0; i--) {
      const k = this.merkit[i];
      k.t += dt; k.aj -= dt;
      const palaa = k.t < MERKKI_S + 2.5;
      while (palaa && k.aj <= 0) {
        k.aj += 0.055;
        const c = k.vari, v = 0.85 + R() * 0.3;
        ef.savu.lisaa({ x: k.x + (R() - 0.5) * 0.4, y: k.y + 0.4, z: k.z + (R() - 0.5) * 0.4, vx: (R() - 0.5) * 0.9, vy: 3 + R() * 1.4, vz: (R() - 0.5) * 0.9, vastus: 0.45, nousu: 0.15,
          elin: 3.5 + R() * 1.8, k0: 0.7, k1: 3.6 + R() * 1.6, a: 0.8, hav: 0.35, c0: [c[0] * v * 1.25, c[1] * v * 1.25, c[2] * v * 1.25], c1: [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], tuuli: 2.6 });
        if (R() < 0.35) ef.tuli.lisaa({ x: k.x, y: k.y + 0.5, z: k.z, elin: 0.09, k0: 1.1, a: 0.8, c0: [c[0] * 1.4, c[1] * 1.4, c[2] * 1.4] });
      }
      const nakyy = Math.min(1, k.t * 2) * Math.max(0, Math.min(1, MERKKI_S + 3 - k.t));
      k.nuolet.material.opacity = 0.42 * nakyy;
      q.setFromAxisAngle(_p.set(0, 1, 0), k.suunta);
      for (let j = 0; j < 9; j++) {
        const u = (j + (k.t * 1.6) % 1) / 9, et = -112 + 104 * u, koko = 0.45 + u * 0.75;
        k.nuolet.setMatrixAt(j, m.compose(p.set(k.x + k.dx * et, 0.45, k.z + k.dz * et), q, s.setScalar(koko)));
      }
      k.nuolet.instanceMatrix.needsUpdate = true;
      // the other side sees the same smoke and gets out of the way
      if (!k.vaisto && k.t > 2.2) {
        k.vaisto = true;
        const ryhmat = new Set();
        for (const u of this.peli.sotilaat) if (u.puoli !== k.puoli && u.puoli === 1 && u.toimii && !u.talo && Math.hypot(u.x - k.x, u.z - k.z) < 24) ryhmat.add(u.ryhma);
        for (const r of ryhmat) {
          const c = r.keski, dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
          this.peli.kaskeLiiku(r.elossa, c.x + dx / l * 30, c.z + dz / l * 30);
        }
      }
      if (k.t > MERKKI_S + 3) { this.scene.remove(k.nuolet); k.nuolet.material.dispose(); k.nuolet.dispose(); this.merkit.splice(i, 1); }
    }
  }

  /** Wingtip vapour, engine shimmer, the gun's own smoke cloud and the flares thrown out after the pass. */
  _koneenTehosteet(k, dt) {
    const ef = this.peli.ef, M = k.mesh.matrixWorld;
    const v = this._v;
    k.vana = (k.vana || 0) - dt;
    if (Math.abs(k.s) < 280 && k.vana <= 0) {
      k.vana = 0.022;
      for (const sx of [-8.7, 8.7]) {
        v.set(sx, -0.35, -0.6).applyMatrix4(M);
        ef.savu.lisaa({ x: v.x, y: v.y, z: v.z, elin: 0.8 + R() * 0.5, k0: 0.35, k1: 1.2, a: 0.2, hav: 0.2, c0: [0.92, 0.94, 0.97], tuuli: 0.2 });
      }
      for (const sx of [-1.55, 1.55]) {
        v.set(sx, 0.95, -5.8).applyMatrix4(M);
        ef.tuli.lisaa({ x: v.x, y: v.y, z: v.z, elin: 0.04, k0: 1.1, a: 0.5, c0: [1, 0.6, 0.25] });
        if (R() < 0.3) ef.aallot.push({ x: v.x, y: v.y, z: v.z, t: 0, kesto: 0.14, R: 2.4, voima: 0.25, siemen: R() * 30 });
      }
    }
    if (k.ampuu > 0) {   // a stutter of muzzle flame and the cloud it flies out of
      k.ampuu -= dt;
      v.set(0, -0.45, 9.8).applyMatrix4(M);
      ef.tuli.lisaa({ x: v.x, y: v.y, z: v.z, elin: 0.035, k0: 3.2 + R() * 2.4, a: 1, c0: [1, 0.8, 0.4] });
      // the gun gas the plane flies out of: a grey cloud left hanging along its path
      if (R() < 0.6) ef.savu.lisaa({ x: v.x, y: v.y, z: v.z, vx: k.dx * 26 + (R() - 0.5) * 4, vy: (R() - 0.5) * 2 - 3, vz: k.dz * 26 + (R() - 0.5) * 4, vastus: 2.4, elin: 2.4 + R() * 1.4, k0: 1, k1: 4.2 + R() * 2, a: 0.55, hav: 0.25, c0: [0.66, 0.63, 0.58], c1: [0.55, 0.54, 0.52], tuuli: 0.6 });
      // the stream itself: a dense line of tracer fire from the nose to where the rounds are landing
      const o = k.osumaKohta;
      if (o) for (let i = 0; i < 2; i++) ef.luoti(v.x, v.y, v.z, o.x + (R() - 0.5) * 3, o.y, o.z + (R() - 0.5) * 3, true, [1, 0.55 + R() * 0.2, 0.18]);
    }
    if (k.soihdut && k.s > 25 && k.s < 150) {
      k.soihtuAj = (k.soihtuAj || 0) - dt;
      if (k.soihtuAj <= 0) {
        k.soihtuAj = 0.085;
        for (const sivu of [-1, 1]) {
          v.set(sivu * 1.2, -0.2, -6).applyMatrix4(M);
          const sx = k.dz * sivu, sz = -k.dx * sivu;
          this.soihdut.push({ x: v.x, y: v.y, z: v.z, vx: k.dx * k.nopeus * 0.35 + sx * (11 + R() * 7), vy: -1 - R() * 5, vz: k.dz * k.nopeus * 0.35 + sz * (11 + R() * 7), t: 0, elin: 1.7 + R() * 0.9, matka: 0 });
        }
      }
    }
  }

  _paivitaSoihdut(dt) {
    const ef = this.peli.ef;
    for (let i = this.soihdut.length - 1; i >= 0; i--) {
      const f = this.soihdut[i];
      f.t += dt;
      if (f.t > f.elin) { this.soihdut.splice(i, 1); continue; }
      const veto = Math.exp(-1.1 * dt);
      f.vx *= veto; f.vz *= veto; f.vy = f.vy * veto - 7 * dt;
      const dx = f.vx * dt, dy = f.vy * dt, dz = f.vz * dt;
      f.x += dx; f.y += dy; f.z += dz;
      const h = 1 - f.t / f.elin;
      ef.tuli.lisaa({ x: f.x, y: f.y, z: f.z, elin: 0.05, k0: 1.7 * h + 0.4, a: 1, hav: 0.1, c0: [1, 0.9, 0.62] });
      f.matka += Math.hypot(dx, dy, dz);
      while (f.matka > 0.7) {
        f.matka -= 0.7;
        ef.savu.lisaa({ x: f.x - dx, y: f.y - dy, z: f.z - dz, vy: 0.2, vastus: 1, elin: 2 + R() * 1.5, k0: 0.4, k1: 1.7, a: 0.3, hav: 0.2, c0: [0.95, 0.93, 0.9], c1: [0.7, 0.7, 0.72], tuuli: 0.8 });
      }
    }
  }

  _a10(puoli, x, z, suunta = null) {
    const k = this._kone(x, z, { korkeus: 42, nopeus: 85, alku: 430, suunta, syoksy: { h0: 125, s0: -430, h: 30 } });
    k.soihdut = true;
    this.onKone?.('a10', puoli, k, x, z);
    this._aani('a10_lahestyminen', x, z);
    this._kohdalla(k, -215, () => {
      this._aani('a10_tykki', x, z);
      k.ampuu = 1.45;
      // a two-second-long stream: ~100 rounds, the line of hits walking 70 m through the target towards the plane's path
      const N = 64;
      for (let i = 0; i < N; i++) this._myohemmin(i * 0.022, () => {
        const u = -38 + 72 * i / (N - 1) + (R() - 0.5) * 3, v = (R() - 0.5) * 5.5;
        const px = x + k.dx * u + k.dz * v, pz = z + k.dz * u - k.dx * v;
        const py = this.peli.k.korkeus(px, pz);
        const suu = this._v.set(0, -0.4, 9.5).applyMatrix4(k.mesh.matrixWorld);
        const [ax, ay, az] = [suu.x, suu.y, suu.z], d = Math.hypot(px - ax, py - ay, pz - az);
        k.osumaKohta = { x: px, y: py, z: pz };
        this.peli.ef.luoti(ax, ay, az, px, py, pz, true, [1, 0.62, 0.22]);
        const sx = (px - ax) / d, sy = (py - ay) / d, sz = (pz - az) / d;
        this._myohemmin(d / 1010, () => this._tykinosuma(puoli, px, py, pz, { x: sx, y: sy, z: sz }));   // 1 010 m/s
      });
    });
    for (const [s, e] of [[-75, -6], [-55, 9]]) this._kohdalla(k, s, () => {
      this._aani('pommi_vihellys', x, z, { kesto: 1.5 });
      const bx = x + k.dx * e, bz = z + k.dz * e;
      this._pommi(k, bx, bz, { kesto: 1.5, h: k.mesh.position.y - 1, koko: 0.9, osu: (px, py, pz) => this._rajahdys('raketti', px, py + 0.3, pz, puoli, false, { x: k.dx * 0.75, y: -0.66, z: k.dz * 0.75 }) });
    });
    this._kohdalla(k, -5, () => this._aani('a10_ylilento', x, z));
    this._kohdalla(k, 40, () => this._aani('a10_kaarto', k.mesh.position.x, k.mesh.position.z));   // the break turn away, flares out
  }

  /**
   * One 30 mm shell of the strafe: a small hard flash, a narrow dark spout of fresh earth (or roofing) that widens as it
   * climbs, a skirt of dust thrown along the line of fire, now and then an incendiary flare. Every hit also leaves a
   * slow puff of dry dust: together they make the curtain walking through the target. Cheap: there are dozens.
   */
  _tykinosuma(puoli, x, y, z, suunta) {
    const ef = this.peli.ef, talo = this.peli.k.taloKohdassa(x, z), katto = talo && y > 2, ex = suunta.x, ez = suunta.z;
    // what is thrown up is dark and fresh (soil, wet roofing), what hangs in the air after it is pale dry dust
    const c = katto ? [0.3, 0.3, 0.29] : talo ? talo.vari : [0.055, 0.047, 0.04];
    const poly = katto ? [0.55, 0.54, 0.52] : talo ? [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85] : [0.46, 0.42, 0.36];
    const suihku = [c[0] + (poly[0] - c[0]) * 0.35, c[1] + (poly[1] - c[1]) * 0.35, c[2] + (poly[2] - c[2]) * 0.35];   // the spout dries only part way before it falls
    ef.tuli.lisaa({ x, y: y + 0.6, z, elin: 0.06, k0: 2.2 + R() * 1.4, k1: 3.2, a: 1, hav: 0.2, c0: [1, 0.9, 0.62] });
    if (R() < 0.22) ef.tuli.lisaa({ x, y: y + 0.6, z, elin: 0.3, k0: 1.6, k1: 2.6, a: 0.9, hav: 0.25, c0: [1, 0.55, 0.16], c1: [0.8, 0.2, 0.03] });
    for (let i = 0; i < 6; i++) {   // the spout: stacked puffs, narrow and slow at the foot, wide and fast at the top, overlapping into one column 2-8 m
      const f = i / 5;
      ef.savu.lisaa({ x: x + (R() - 0.5) * 0.4, y: y + 0.3 + f * 1.4, z: z + (R() - 0.5) * 0.4, vx: ex * 1.5 + (R() - 0.5) * (0.8 + f * 2.2), vy: 4 + f * 11 + R() * 2, vz: ez * 1.5 + (R() - 0.5) * (0.8 + f * 2.2),
        vastus: 2.6, nousu: -2.2, elin: 1.8 + f * 1.8 + R(), k0: 0.6 + f * 1.0, k1: 1.8 + f * 3.0, a: 0.75, hav: 0.4, c0: c, c1: suihku, tuuli: 0.8 });
    }
    for (let i = 0; i < 3; i++) {   // and the skirt thrown on along the line of fire
      const v = 6 + R() * 9;
      ef.savu.lisaa({ x, y: y + 0.3, z, vx: ex * v + (R() - 0.5) * 5, vy: 0.6 + R() * 1.5, vz: ez * v + (R() - 0.5) * 5, vastus: 2.6, elin: 2.5 + R() * 2.5, k0: 0.7, k1: 3.4 + R() * 1.8, a: 0.6, hav: 0.3, c0: c, c1: poly, maa: true, tuuli: 0.6 });
    }
    // what stays: a slow wall of dry dust over the whole line of hits for several seconds, drifting with the wind. One
    // from every hit so the puffs join into a wall, each thinner and smaller than the old every-other one (same overdraw);
    // it rises a moment after the spout, so the dark geyser is seen first and the dust settles in around it.
    const sx = x + (R() - 0.5) * 2, sy = y + 1.2 + R() * 1.5, sz = z + (R() - 0.5) * 2;
    this._myohemmin(0.4 + R() * 0.3, () => ef.savu.lisaa({ x: sx, y: sy, z: sz, vx: (R() - 0.5) * 1.2, vy: 0.5 + R() * 0.8, vz: (R() - 0.5) * 1.2, vastus: 0.8, nousu: 0.04,
      elin: 7 + R() * 4, k0: 2.5, k1: 5.5 + R() * 1.5, a: 0.28, hav: 0.4, c0: [poly[0] * 0.9, poly[1] * 0.9, poly[2] * 0.9], c1: [0.55, 0.53, 0.5], maa: true, tuuli: 1.2 }));
    if (R() < 0.06) { ef.valo(x, y + 2, z, 1800, 0.12); ef.pilvet.lisaa({ x, y: y + 1.2, z, vx: ex * 4, vy: 4 + R() * 4, vz: ez * 4, vastus: 2, nousu: 0.3, elin: 1.2 + R(), k0: 1, k1: 3 + R() * 1.5, a: 0.9, hav: 0.45, g0: 2.2, g1: 0, c0: [1, 0.46, 0.1], c1: [0.12, 0.1, 0.09] }); }
    for (let i = 0; i < 6; i++) {   // sparks and hot metal skipping on along the line of fire
      const v = 14 + R() * 30;
      ef.tuli.lisaa({ x, y: y + 0.3, z, vx: (ex + (R() - 0.5) * 0.7) * v, vy: (0.2 + R() * 0.6) * v, vz: (ez + (R() - 0.5) * 0.7) * v, nousu: -9.8, vastus: 1, elin: 0.3 + R() * 0.6, k0: 0.2, k1: 0.05, a: 1, hav: 0.5, c0: [1, 0.86, 0.55], c1: [1, 0.4, 0.1], tuuli: 0 });
    }
    for (let i = 0; i < 2; i++) ef.romuKappale(x, y + 0.3, z, (R() - 0.5) * 10 + ex * 6, 4 + R() * 8, (R() - 0.5) * 10 + ez * 6, 0.1 + R() * 0.2, c, 30);
    if (!talo && R() < 0.55) ef.kraatterit.lisaa(x, z, 0.9 + R() * 0.8);   // the strafe leaves a line of pits on the ground
    ef.tarisee = Math.min(2.5, ef.tarisee + 0.04);
    this._rajahdys('a10', x, y + 0.2, z, puoli, true, suunta);
  }

  _syoksypommi(puoli, x, z, suunta = null) {
    const k = this._kone(x, z, { korkeus: 75, nopeus: 80, alku: 380, vari: 0x59615c, suunta });
    k.soihdut = true;
    this.onKone?.('pommi', puoli, k, x, z);
    this._aani('a10_lahestyminen', x, z);
    this._kohdalla(k, -150, () => {
      this._aani('pommi_vihellys', x, z, { kesto: 2.6 });
      this._pommi(k, x, z, { kesto: 2.6, h: k.mesh.position.y - 2, koko: 2, osu: (px, py, pz) => {
        this._rajahdys('pommi', px, py + 0.5, pz, puoli, false, { x: k.dx * 0.6, y: -0.8, z: k.dz * 0.6 });
        this._pilvi(px, py, pz, 14, 7);
      } });
    });
    this._kohdalla(k, 0, () => this._aani('a10_ylilento', x, z));
  }

  _palopommit(puoli, x, z, suunta = null) {
    const k = this._kone(x, z, { korkeus: 38, nopeus: 75, alku: 380, suunta });
    k.soihdut = true;
    this.onKone?.('palopommi', puoli, k, x, z);
    this._aani('a10_lahestyminen', x, z);
    for (let i = 0; i < 6; i++) this._kohdalla(k, -80 + i * 11, () => {
      const u = -27 + i * 11, v = (R() - 0.5) * 8;
      if (i === 0) this._aani('pommi_vihellys', x, z, { kesto: 1.6 });
      this._pommi(k, x + k.dx * u + k.dz * v, z + k.dz * u - k.dx * v, { kesto: 1.6, h: k.mesh.position.y - 1, koko: 1, osu: (px, py, pz) => this._napalm(puoli, px, py, pz, { x: k.dx * 0.85, y: -0.5, z: k.dz * 0.85 }) });
    });
    this._kohdalla(k, 0, () => this._aani('a10_ylilento', x, z));
  }

  _napalm(puoli, x, y, z, suunta) {
    const P = this.peli, ef = P.ef;
    this._rajahdys('palopommi', x, y + 0.4, z, puoli, false, suunta);
    for (let i = 0; i < 9; i++) ef.pilvet.lisaa({ x: x + (R() - 0.5) * 7, y: y + 1 + R() * 3, z: z + (R() - 0.5) * 7, vx: (R() - 0.5) * 6, vy: 3 + R() * 5, vz: (R() - 0.5) * 6, vastus: 1.6, elin: 1.2 + R() * 1.2, k0: 1.5, k1: 4 + R() * 2, a: 1, hav: 0.5, g0: 8, g1: 0.5, c0: [1, 0.55, 0.12], c1: [0.08, 0.07, 0.06], haihtuu: false });
    for (let i = 0; i < 2; i++) {
      const px = x + (R() - 0.5) * 8, pz = z + (R() - 0.5) * 8;
      ef.lahde({ laji: 'palo', x: px, y: P.k.korkeus(px, pz) + 0.2, z: pz, sade: 2.6, teho: 1, kesto: 30 + R() * 25 });
    }
    for (const t of P.k.taloLista) {
      const b = t.bbox;
      if (!t.romahtanut && x > b.x0 - 7 && x < b.x1 + 7 && z > b.z0 - 7 && z < b.z1 + 7 && t.palot.length < 4) { P.tuho._sytyta(t, 0.7); P.tuho._sytyta(t, 0.7); }
    }
    for (const u of P.sotilaat) if (u.hp > 0 && !u.talo && Math.hypot(u.x - x, u.z - z) < 8) u.lama = 100;
  }

  _jattipommi(puoli, x, z) {
    const k = this._kone(x, z, { korkeus: 105, nopeus: 65, koko: 2.6, alku: 330, vari: 0x4b514d });
    this._aani('a10_lahestyminen', x, z, { iso: true });
    this.onKone?.('isopommi', puoli, k, x, z);
    this._kohdalla(k, -90, () => {
      this._aani('pommi_vihellys', x, z, { iso: true });
      this._pommi(k, x, z, { kesto: 4.6, h: k.mesh.position.y - 4, koko: 4.2, varjo: true, osu: (px, py, pz) => this._jattiosuma(puoli, px, py, pz) });
    });
  }

  _jattiosuma(puoli, x, y, z) {
    const ef = this.peli.ef;
    this._aani('isopommi', x, z);
    this._rajahdys('isopommi', x, y + 1, z, puoli, false, { x: 0, y: -1, z: 0 });
    ef.tuli.lisaa({ x, y: y + 6, z, elin: 0.16, k0: 60, k1: 100, a: 1, hav: 0.1, c0: [1, 0.96, 0.85] });
    ef.salamat.push({ x, y: y + 8, z, t: 0, kesto: 0.5, voima: 1.6 });
    ef.valo(x, y + 10, z, 120000, 1.2);
    ef.tarisee = 3.5;
    // secondary blasts walking outwards, then the mushroom cloud
    for (let i = 0; i < 9; i++) this._myohemmin(0.12 + i * 0.07, () => {
      const a = i / 9 * 6.283 + R() * 0.4, r = 12 + R() * 14, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      ef.rajahdys(px, this.peli.k.korkeus(px, pz) + 0.5, pz, 'raketti', 'nurmi');
    });
    // The mushroom is dirty smoke, not cream. A puff's glow is colour x g and fades out over 45 % of its life, so a
    // long-lived puff cannot both burn bright and turn dark soon: the stem and most of the cap are dark brown-grey
    // smoke with only an ember tint, and a short-lived core of saturated orange fireball puffs burns inside the cap
    // for the first two seconds and dies into the smoke. Same puff count as before (the pool is full at this point).
    for (let i = 0; i < 20; i++) {   // stem: rises glowing orange, cools to soot
      const a = R() * 6.283, d = R() * 5;
      ef.pilvet.lisaa({ x: x + Math.cos(a) * d, y: y + R() * 12, z: z + Math.sin(a) * d, vx: Math.cos(a), vy: 7 + R() * 9, vz: Math.sin(a), vastus: 0.45, nousu: 0.2, elin: 8 + R() * 6, k0: 3, k1: 7 + R() * 4, a: 0.95, hav: 0.55, g0: 2.6, g1: 0, c0: [0.4, 0.15, 0.04], c1: [0.13, 0.12, 0.11] });
    }
    this._myohemmin(0.5, () => {
      for (let i = 0; i < 24; i++) {   // cap: billowing dark smoke, the sun catching only its top
        const a = R() * 6.283, d = 3 + R() * 9;
        ef.pilvet.lisaa({ x: x + Math.cos(a) * d, y: y + 26 + R() * 9, z: z + Math.sin(a) * d, vx: Math.cos(a) * (3 + R() * 5), vy: 3 + R() * 4, vz: Math.sin(a) * (3 + R() * 5), vastus: 0.55, nousu: 0.25, elin: 9 + R() * 7, k0: 5, k1: 11 + R() * 6, a: 0.8, hav: 0.5, g0: 0.8, g1: 0, c0: [0.19, 0.15, 0.11], c1: [0.21, 0.2, 0.19] });
      }
      for (let i = 0; i < 10; i++) {   // and the fireball inside it
        const a = R() * 6.283, d = 1 + R() * 6;
        ef.pilvet.lisaa({ x: x + Math.cos(a) * d, y: y + 27 + R() * 6, z: z + Math.sin(a) * d, vx: Math.cos(a) * (2 + R() * 3), vy: 3 + R() * 3, vz: Math.sin(a) * (2 + R() * 3), vastus: 0.6, nousu: 0.25, elin: 3.2 + R() * 1.4, k0: 4, k1: 8 + R() * 3, a: 0.9, hav: 0.45, g0: 5, g1: 0, c0: [0.5, 0.16, 0.03], c1: [0.14, 0.12, 0.1] });
      }
    });
    for (let i = 0; i < 80; i++) {   // ground surge (fewer, a little larger: the overdraw of 130 cost frames)
      const a = i / 80 * 6.283 + R() * 0.25, v = 22 + R() * 20;
      ef.savu.lisaa({ x: x + Math.cos(a) * 4, y: y + 1 + R() * 2, z: z + Math.sin(a) * 4, vx: Math.cos(a) * v, vy: R() * 3, vz: Math.sin(a) * v, vastus: 1.3, elin: 4 + R() * 3, k0: 3.4, k1: 12 + R() * 5, a: 0.6, hav: 0.3, c0: [0.56, 0.5, 0.4], c1: [0.48, 0.45, 0.4], maa: true, tuuli: 0.3 });
    }
    ef.noki.lisaa(x, z, 62); ef.noki.lisaa(x, z, 40);
  }

  _pilvi(x, y, z, n, r) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, d = R() * r;
      this.peli.ef.pilvet.lisaa({ x: x + Math.cos(a) * d, y: y + 1 + R() * 4, z: z + Math.sin(a) * d, vx: Math.cos(a) * 4, vy: 3 + R() * 6, vz: Math.sin(a) * 4, vastus: 0.9, nousu: 0.15, elin: 6 + R() * 5, k0: 2, k1: 5 + R() * 3, a: 0.85, hav: 0.45, c0: [0.3, 0.26, 0.22], c1: [0.45, 0.41, 0.36] });
    }
  }

  // ------------------------------------------------------------------------------------------------ per frame
  paivita(dt) {
    if (!dt) return;
    this.aika += dt;
    for (let i = this.ajat.length - 1; i >= 0; i--) if (this.ajat[i].t <= this.aika) { const a = this.ajat.splice(i, 1)[0]; a.f(); }
    this._paivitaMerkit(dt);
    this._paivitaSoihdut(dt);
    for (let i = this.koneet.length - 1; i >= 0; i--) {
      const k = this.koneet[i];
      k.s += k.nopeus * dt;
      this._aseta(k);
      k.mesh.updateMatrixWorld();
      for (let j = k.tehtavat.length - 1; j >= 0; j--) if (k.s >= k.tehtavat[j].s) k.tehtavat.splice(j, 1)[0].f();
      this._koneenTehosteet(k, dt);
      if (k.s > 480 && !k.tehtavat.length) { this.scene.remove(k.mesh); k.mesh.material.dispose(); this.koneet.splice(i, 1); }
    }
    for (let i = this.pommit.length - 1; i >= 0; i--) {
      const p = this.pommit[i];
      p.t += dt;
      const u = Math.min(1, p.t / p.kesto);
      const vaaka = p.kuomu ? 1 - (1 - u) * (1 - u) : u;
      const x = p.x0 + (p.x - p.x0) * vaaka, z = p.z0 + (p.z - p.z0) * vaaka;
      const y = p.kuomu ? p.y0 + (p.y - p.y0) * u : p.y0 + (p.y - p.y0) * u * u;
      const ed = p.mesh.position.clone();
      p.mesh.position.set(x, y, z);
      if (p.kuomu) {   // hanging nose down under the canopy; bomb, lines and canopy swing together about the canopy
        const kulma = Math.sin(this.aika * 2.2) * 0.12, s = p.mesh.scale.x, auki = 0.18 + 0.82 * Math.min(1, p.t / 0.8) ** 0.6;
        p.mesh.rotation.set(Math.PI / 2, 0, kulma, 'ZYX');
        p.kuomu.position.set(x - Math.sin(kulma) * s * 4.6, y + Math.cos(kulma) * s * 4.6, z);
        p.kuomu.rotation.z = kulma;
        p.kuomu.scale.set(auki, 1, auki);                                    // the canopy blossoms open after the drop
        p.kuomu.children[0].scale.y = 1 + 0.05 * Math.sin(this.aika * 3);   // and breathes
      }
      else if (p.t > dt) p.mesh.lookAt(2 * x - ed.x, 2 * y - ed.y, 2 * z - ed.z);
      else p.mesh.lookAt(p.x, p.y, p.z);
      if (u >= 1) {
        this.scene.remove(p.mesh); p.mesh.material.dispose(); for (const o of p.mesh.children) o.material.dispose();
        if (p.kuomu) { this.scene.remove(p.kuomu); for (const o of p.kuomu.children) { o.geometry.dispose(); o.material.dispose(); } }
        this.pommit.splice(i, 1);
        p.osu(p.x, p.y, p.z);
      }
    }
  }
}
