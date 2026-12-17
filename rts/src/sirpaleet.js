// Directional debris of the guided weapons: what an impact throws out, flying at the angle the warhead came in.
// Own light physics (not Rapier) so hundreds of pieces stay smooth in slow motion: gravity, drag, ground bounce.
// The big pieces drag a dust trail, some glow, and they stay lying where they land (oldest are recycled).
import * as THREE from 'three';
import { lohkareGeo, laattaGeo } from './murska.js';
import { vrng as R } from './apu.js';

const MAX = 900;   // per shape
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Color();

export class Sirpaleet {
  constructor({ scene, ef, navi }) {
    this.ef = ef; this.navi = navi;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    this.lajit = [lohkareGeo(), laattaGeo()].map((g) => {
      const mesh = new THREE.InstancedMesh(g, mat, MAX);
      mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(mesh);
      return { mesh, palat: new Array(MAX).fill(null), seuraava: 0 };
    });
    this.liikkuvat = new Set();
  }

  _lisaa(o) {
    const L = this.lajit[o.laatta ? 1 : 0], i = L.seuraava;
    L.seuraava = (i + 1) % MAX;
    if (L.palat[i]) this.liikkuvat.delete(L.palat[i]);
    L.palat[i] = o; o.L = L; o.i = i;
    L.mesh.count = Math.max(L.mesh.count, i + 1);
    L.mesh.setColorAt(i, _c.setRGB(o.vari[0], o.vari[1], o.vari[2]));
    L.mesh.instanceColor.needsUpdate = true;
    this.liikkuvat.add(o);
    this._piirra(o);
  }

  _piirra(o) {
    _m.compose(_p.set(o.x, o.y, o.z), _q.setFromEuler(o.kierto), _s.set(o.sx, o.sy, o.sz));
    o.L.mesh.setMatrixAt(o.i, _m);
    o.L.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * A cone of debris. keskus {x,y,z}, akseli (THREE.Vector3, any length), leveys = half angle (rad),
   * n pieces, v0..v1 speed, koko0..koko1 size (m), vari [r,g,b], vana = share with a dust trail, kuuma = share glowing.
   */
  kartio({ keskus, akseli, leveys = 0.6, n = 60, v0 = 10, v1 = 25, koko0 = 0.12, koko1 = 0.7, vari = [0.55, 0.52, 0.48], vana = 0.2, kuuma = 0.08, hajakeskus = 0.6, palo = false }) {
    _a.copy(akseli).normalize();
    _b.crossVectors(_a, Math.abs(_a.y) > 0.9 ? _d.set(1, 0, 0) : UP).normalize();
    const c = new THREE.Vector3().crossVectors(_a, _b), b = _b.clone(), a = _a.clone();
    for (let i = 0; i < n; i++) {
      const kulma = Math.pow(R(), 0.7) * leveys, k = R() * 6.283;
      const d = new THREE.Vector3().copy(a).multiplyScalar(Math.cos(kulma)).addScaledVector(b, Math.sin(kulma) * Math.cos(k)).addScaledVector(c, Math.sin(kulma) * Math.sin(k));
      // small pieces fly faster, the heavy lumps lag behind
      const t = R(), koko = koko0 + (koko1 - koko0) * t * t * t, v = (v0 + (v1 - v0) * R()) * (1.15 - 0.45 * t * t);
      const laatta = R() < 0.35, tumma = 0.55 + R() * 0.6, palanut = R() < 0.22 ? 0.35 : 1;
      this._lisaa({
        laatta,
        x: keskus.x + (R() - 0.5) * hajakeskus, y: Math.max(0.2, keskus.y + (R() - 0.5) * hajakeskus), z: keskus.z + (R() - 0.5) * hajakeskus,
        vx: d.x * v, vy: d.y * v, vz: d.z * v,
        sx: koko * (laatta ? 1.5 : 0.6 + R() * 0.8), sy: koko * (laatta ? 0.22 : 0.5 + R() * 0.6), sz: koko * (laatta ? 1.1 : 0.6 + R() * 0.8),
        kierto: new THREE.Euler(R() * 6, R() * 6, R() * 6), wx: (R() - 0.5) * 16, wz: (R() - 0.5) * 16,
        vari: [vari[0] * tumma * palanut, vari[1] * tumma * palanut, vari[2] * tumma * palanut],
        vana: koko > (koko0 + koko1) * 0.22 ? R() < vana * 2 : R() < vana * 0.4, kuuma: R() < kuuma, palo, matka: 0, ika: 0, pompit: 0,
      });
    }
  }

  paivita(dt) {
    if (dt <= 0 || !this.liikkuvat.size) return;
    const ef = this.ef, veto = Math.exp(-0.14 * dt);
    for (const o of this.liikkuvat) {
      o.ika += dt;
      o.vy -= 9.81 * dt; o.vx *= veto; o.vy *= veto; o.vz *= veto;
      const dx = o.vx * dt, dy = o.vy * dt, dz = o.vz * dt;
      o.x += dx; o.y += dy; o.z += dz;
      o.kierto.x += o.wx * dt; o.kierto.z += o.wz * dt;
      const nopeus = Math.hypot(o.vx, o.vy, o.vz);
      // burning pieces: flame at the head, a black smoke arc behind
      if (o.palo && o.ika < 3.2 && nopeus > 3) {
        o.matka += Math.hypot(dx, dy, dz);
        while (o.matka > 0.55) {
          o.matka -= 0.55;
          const f = 1 - o.matka / Math.max(Math.hypot(dx, dy, dz), 1e-3), x = o.x - dx * (1 - f), y = o.y - dy * (1 - f), z = o.z - dz * (1 - f);
          ef.tuli.lisaa({ x, y, z, vy: 0.6, elin: 0.12 + R() * 0.2, k0: 0.5 + o.sx * 0.9, k1: 0.2, a: 0.85, hav: 0.2, c0: [1, 0.55, 0.14], c1: [0.7, 0.14, 0.02] });
          ef.savu.lisaa({ x, y, z, vy: 0.4, vastus: 1, nousu: 0.15, elin: 2 + R() * 2, k0: 0.45, k1: 1.7 + R(), a: 0.42, hav: 0.25, c0: [0.13, 0.11, 0.1], c1: [0.32, 0.3, 0.29], tuuli: 0.6 });
        }
      }
      // one continuous thinning ribbon, not a row of beads: puffs closer together than they are wide
      if (!o.palo && o.vana && nopeus > 9 && o.ika < 1.5) {
        o.matka += Math.hypot(dx, dy, dz);
        while (o.matka > 0.42) {
          o.matka -= 0.42;
          const f = 1 - o.matka / Math.max(Math.hypot(dx, dy, dz), 1e-3), heikko = 1 - o.ika / 1.7, s = Math.min(1.2, o.sx);
          ef.savu.lisaa({ x: o.x - dx * (1 - f), y: o.y - dy * (1 - f), z: o.z - dz * (1 - f), vy: 0.15, vastus: 1, nousu: 0.04, elin: 0.9 + R() * 1.3,
            k0: 0.55 + s * 0.6, k1: 1.2 + s * 1.5, a: 0.2 * heikko, hav: 0.2, c0: [0.47, 0.43, 0.37], c1: [0.4, 0.39, 0.36], maa: true, tuuli: 0.5 });
        }
      }
      if (o.kuuma && o.ika < 1.6 && nopeus > 5) ef.tuli.lisaa({ x: o.x, y: o.y, z: o.z, elin: 0.09, k0: 0.35 + o.sx * 0.5, k1: 0.1, a: 1, hav: 0.1, c0: [1, 0.72, 0.3], c1: [1, 0.35, 0.08] });
      const maa = this.navi.nousu(o.x, o.z) + o.sy * 0.35;
      if (o.y < maa) {
        o.y = maa;
        const isku = -o.vy;
        if (isku > 7 && o.sx > 0.2) {
          const s = Math.min(1.4, o.sx);
          ef.savu.lisaa({ x: o.x, y: maa + 0.2, z: o.z, vx: o.vx * 0.15, vy: 0.8 + R(), vz: o.vz * 0.15, vastus: 2, elin: 2 + R() * 2.5, k0: 0.4 + s * 0.5, k1: 1.4 + s * 2.6, a: 0.5, hav: 0.3, c0: [0.54, 0.48, 0.39], maa: true });
        }
        o.pompit++;
        o.vy = isku * 0.22; o.vx *= 0.55; o.vz *= 0.55; o.wx *= 0.45; o.wz *= 0.45;
        if (o.pompit > 2 || Math.hypot(o.vx, o.vy, o.vz) < 1.6) {
          o.kierto.x = o.laatta ? (R() - 0.5) * 0.4 : o.kierto.x; o.kierto.z = o.laatta ? (R() - 0.5) * 0.4 : o.kierto.z;
          this.liikkuvat.delete(o);
        }
      }
      this._piirra(o);
    }
  }
}
