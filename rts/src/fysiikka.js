// Real rigid-body physics with Rapier (rts/vendor/rapier, Apache-2.0), käyttäjä 16.12.: "me tarvitaan fysiikkaa".
// Visual only (never changes the game result): wall chunks blown out of holes, collapse blocks that fall and pile
// into rubble, thrown cars / benches / fence panels. Static world = ground + every building's collision mesh.
import * as THREE from 'three';
import { laattaGeo, lohkareGeo } from './murska.js';
import RAPIER from '../vendor/rapier/rapier.mjs';
import { vrng as R } from './apu.js';

const MAX_PALAT = 2600;
// performance: a chunk that has come to rest leaves the physics world and stays as a plain instance; at most this many
// are simulated at once (the oldest slow ones are frozen first)
const MAX_AKTIIVISIA = 350;

export async function luoFysiikka(kartta, scene) {
  await RAPIER.init();
  return new Fysiikka(kartta, scene);
}

class Fysiikka {
  constructor(kartta, scene) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    if (this.world.integrationParameters) this.world.integrationParameters.numSolverIterations = 2;   // visual only
    this.kertyma = 0;
    // ground
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(900, 0.5, 700).setTranslation(220, -0.5, 0).setFriction(1.0));
    // buildings
    this.taloCol = new Map();
    for (const t of kartta.taloLista) {
      if (!t.bvh) continue;
      const g = t.bvh.geometry;
      const v = new Float32Array(g.attributes.position.array);
      const ind = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: v.length / 3 }, (_, i) => i);
      this.taloCol.set(t, this.world.createCollider(RAPIER.ColliderDesc.trimesh(v, ind).setFriction(0.9)));
    }
    // chunk rendering
    this.palat = [];
    // two looks over the same cuboid colliders: flat pieces are snapped slabs, the rest are angular lumps
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    [this.laatat, this.lohkot] = [laattaGeo(), lohkareGeo()].map((g) => {
      const m = new THREE.InstancedMesh(g, mat, MAX_PALAT);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color());
      scene.add(m);
      return m;
    });
    this.esineet = new Set();   // thrown props driven by bodies
    this.heitetyt = new Set();   // every prop ever thrown, asleep or not
    this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._m2 = new THREE.Matrix4(); this._m3 = new THREE.Matrix4();
  }

  /** A building collapsed: its upper part is gone, the falling blocks must not land on an invisible roof. */
  poistaTalo(t) {
    const c = this.taloCol.get(t);
    if (c) { this.world.removeCollider(c, false); this.taloCol.delete(t); }
    // chunks frozen on that roof or ledge would now hang in the air: drop them (the collapse makes plenty of rubble)
    const b = t.bbox;
    this.palat = this.palat.filter((p) => {
      if (p.body || !p.m) return true;
      const x = p.m.elements[12], y = p.m.elements[13], z = p.m.elements[14];
      return y < 1.5 || x < b.x0 - 1 || x > b.x1 + 1 || z < b.z0 - 1 || z > b.z1 + 1;
    });
    this._jarjestys = true;
    // benches, bikes and bins that came to rest on that roof fall with it (a sleeping body would stay in the air)
    for (const e of this.heitetyt) {
      const p = e.fysBody?.translation();
      if (p && p.y > 1.5 && p.x > b.x0 - 1 && p.x < b.x1 + 1 && p.z > b.z0 - 1 && p.z < b.z1 + 1) { e.fysBody.wakeUp(); this.esineet.add(e); }
    }
  }

  /** Part of a building fell: its collider ends at the lowest cut, and chunks frozen up there drop out. */
  lohkaise(t, q) {
    const c = this.taloCol.get(t);
    if (c && t.bvh) {
      const g = t.bvh.geometry, ylin = Math.min(...t.palat.map((p) => p.y));
      const v = new Float32Array(g.attributes.position.array);
      for (let i = 1; i < v.length; i += 3) if (v[i] > ylin) v[i] = ylin;
      const ind = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: v.length / 3 }, (_, i) => i);
      this.world.removeCollider(c, true);
      this.taloCol.set(t, this.world.createCollider(RAPIER.ColliderDesc.trimesh(v, ind).setFriction(0.9)));
    }
    this.palat = this.palat.filter((p) => {
      if (p.body || !p.m) return true;
      const x = p.m.elements[12], y = p.m.elements[13], z = p.m.elements[14];
      return y < q.y - 0.5 || Math.hypot(x - q.x, z - q.z) > q.r + 1;
    });
    this._jarjestys = true;
  }

  /** A box chunk. o: {x,y,z, hx,hy,hz, vx,vy,vz, wx,wy,wz, vari:[r,g,b], tiheys} */
  pala(o) {
    if (this.palat.length >= MAX_PALAT) this._poista(this.palat.shift());
    const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(o.x, o.y, o.z)
      .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)))
      .setLinvel(o.vx || 0, o.vy || 0, o.vz || 0).setAngvel({ x: o.wx ?? (R() - 0.5) * 8, y: o.wy ?? (R() - 0.5) * 8, z: o.wz ?? (R() - 0.5) * 8 })
      .setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(true);
    if ((o.vx || 0) ** 2 + (o.vy || 0) ** 2 + (o.vz || 0) ** 2 > 100) desc.setCcdEnabled(true);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(o.hx, o.hy, o.hz).setDensity(o.tiheys ?? 2.2).setFriction(0.9).setRestitution(0.08), body);
    this.palat.push({ body, hx: o.hx, hy: o.hy, hz: o.hz, vari: o.vari, ika: 0, lepo: 0 });
    this._jarjestys = true;
  }
  _poista(p) { if (p.body) this.world.removeRigidBody(p.body); p.body = null; this._jarjestys = true; }
  _jaadyta(p) {
    const t = p.body.translation(), r = p.body.rotation();
    p.m = new THREE.Matrix4().compose(this._p.set(t.x, Math.max(t.y, p.hy), t.z), this._q.set(r.x, r.y, r.z, r.w), this._s.set(p.hx * 2, p.hy * 2, p.hz * 2));
    this.world.removeRigidBody(p.body); p.body = null; this._jarjestys = true;
  }

  /**
   * Throw a prop instance (registry entry e from kartta.tuhottavat). Box from its geometry's bounding box,
   * oriented like the instance. Returns false if the scene is too busy.
   */
  heita(e, vx, vy, vz, wx, wy, wz) {
    if (this.esineet.size > 120) return false;
    const g = e.im[0].geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    const cL = bb.getCenter(new THREE.Vector3());
    const koko = bb.getSize(new THREE.Vector3());
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    e.perus.decompose(p, q, s);
    const c = cL.clone().applyMatrix4(e.perus);
    const raskas = e.laji === 'auto' || e.laji === 'katos';
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y + 0.05, c.z).setRotation(q)
      .setLinvel(vx, vy, vz).setAngvel({ x: wx, y: wy, z: wz }).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(true));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(0.05, koko.x * s.x / 2), Math.max(0.05, koko.y * s.y / 2), Math.max(0.05, koko.z * s.z / 2))
      .setDensity(raskas ? 0.35 : 0.6).setFriction(0.8).setRestitution(0.15), body);
    e.fysBody = body; e.fysS = s.clone(); e.fysCL = cL;
    this.esineet.add(e); this.heitetyt.add(e);
    return true;
  }

  paivita(dt, asetaMatriisi) {
    if (dt <= 0) return;
    this.kertyma = Math.min(this.kertyma + dt, 1 / 20);   // never more than three steps: no spiral when frames are slow
    let n = 0;
    while (this.kertyma >= this.world.timestep && n < 3) { this.world.step(); this.kertyma -= this.world.timestep; n++; }
    // chunks: freeze the ones at rest (or old and nearly still); cap how many are simulated
    const M = this._m;
    let aktiivisia = 0;
    for (const p of this.palat) {
      if (!p.body) continue;
      p.ika += dt;
      if (p.body.isSleeping()) { this._jaadyta(p); continue; }
      const v = p.body.linvel();
      p.lepo = v.x * v.x + v.y * v.y + v.z * v.z < 0.25 ? p.lepo + dt : 0;
      if (p.lepo > 0.35 || p.ika > 14) this._jaadyta(p);
      else aktiivisia++;
    }
    for (let i = 0; aktiivisia > MAX_AKTIIVISIA && i < this.palat.length; i++) {   // oldest first, only those near the ground
      const p = this.palat[i];
      if (p.body && p.ika > 0.8 && p.body.translation().y < 1.2) { this._jaadyta(p); aktiivisia--; }
    }
    const siirtyi = this._jarjestys;
    this._jarjestys = false;
    let nl = 0, nk = 0;
    for (const p of this.palat) {
      const laatta = p.hy < 0.45 * Math.max(p.hx, p.hz);
      const mesh = laatta ? this.laatat : this.lohkot, i = laatta ? nl++ : nk++;
      if (p.body) {
        const t = p.body.translation(), r = p.body.rotation();
        M.compose(this._p.set(t.x, t.y, t.z), this._q.set(r.x, r.y, r.z, r.w), this._s.set(p.hx * 2, p.hy * 2, p.hz * 2));
        mesh.setMatrixAt(i, M);
      } else if (siirtyi) mesh.setMatrixAt(i, p.m);
      if (siirtyi) mesh.setColorAt(i, this._c.setRGB(p.vari[0], p.vari[1], p.vari[2]));
    }
    this.laatat.count = nl; this.lohkot.count = nk;
    for (const mesh of [this.laatat, this.lohkot]) {
      if (aktiivisia || siirtyi) mesh.instanceMatrix.needsUpdate = true;
      if (siirtyi && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.aktiivisia = aktiivisia;
    // thrown props
    for (const e of this.esineet) {
      const b = e.fysBody;
      const t = b.translation(), r = b.rotation();
      M.compose(this._p.set(t.x, t.y, t.z), this._q.set(r.x, r.y, r.z, r.w), e.fysS);
      M.multiply(this._m2.makeTranslation(-e.fysCL.x, -e.fysCL.y, -e.fysCL.z));
      asetaMatriisi(e, M);
      if (e.palo) { e.palo.x = t.x; e.palo.y = t.y + 0.3; e.palo.z = t.z; }
      if (b.isSleeping()) { this.esineet.delete(e); }
    }
  }
}
