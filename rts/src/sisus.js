// What a hole in a wall or roof reveals: floor slabs, wallpapered back walls, partitions and a bit of furniture,
// built only where the shell has actually broken (instanced boxes, hidden again when the building collapses).
import * as THREE from 'three';
import { vrng as R } from './apu.js';

const KERROS = 2.9;
const TAPETTI = [[0.62, 0.55, 0.36], [0.42, 0.52, 0.55], [0.66, 0.42, 0.38], [0.55, 0.6, 0.45], [0.7, 0.68, 0.62], [0.36, 0.3, 0.45], [0.75, 0.6, 0.45]];
const KALUSTE = [[0.22, 0.11, 0.07], [0.12, 0.16, 0.24], [0.4, 0.07, 0.06], [0.75, 0.75, 0.72], [0.1, 0.1, 0.1], [0.45, 0.33, 0.18]];
const valitse = (a) => a[Math.floor(R() * a.length)];

export class Sisukset {
  constructor(scene, max = 30000) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._c = new THREE.Color(); this._y = new THREE.Vector3(0, 1, 0);
  }

  _laatikko(t, x, y, z, kulma, sx, sy, sz, c, kirkkaus = 1) {
    if (this.mesh.count >= this.max) return;
    const i = this.mesh.count++;
    this._q.setFromAxisAngle(this._y, kulma);
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    this.mesh.setMatrixAt(i, this._m);
    this.mesh.setColorAt(i, this._c.setRGB(c[0] * kirkkaus, c[1] * kirkkaus, c[2] * kirkkaus));
    (t._sisus ??= []).push(i);
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }

  /** One room: floor slab, back wall, sometimes a partition and furniture. (x, z) = its middle, kulma = facing out. */
  huone(t, x, z, kerros, kulma, sisalla, lev = 3, syv = 2.4) {
    const avain = `${Math.round(x / 2.6)},${kerros},${Math.round(z / 2.6)}`;
    t._huoneet ??= new Set();
    if (t._huoneet.has(avain)) return;
    const fx = Math.sin(kulma), fz = Math.cos(kulma), rx = fz, rz = -fx;
    // the whole room must be inside the footprint, or it would stick out of a corner
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (!sisalla(x + rx * a * lev / 2 + fx * b * syv / 2, z + rz * a * lev / 2 + fz * b * syv / 2)) return;
    }
    t._huoneet.add(avain);
    const y = 0.15 + kerros * KERROS;
    const k = (ds, dy, df) => [x + rx * ds + fx * df, y + dy, z + rz * ds + fz * df];
    this._laatikko(t, ...k(0, 0, 0), kulma, lev, 0.22, syv, [0.3, 0.29, 0.27]);
    this._laatikko(t, ...k(0, 0.13, 0), kulma, lev - 0.25, 0.04, syv - 0.2, valitse(KALUSTE), 0.8);   // carpet / parquet
    this._laatikko(t, ...k(0, 1.45, -syv / 2), kulma, lev, 2.65, 0.14, valitse(TAPETTI), 0.55 + R() * 0.3);
    if (R() < 0.55) this._laatikko(t, ...k((R() < 0.5 ? -1 : 1) * lev / 2, 1.45, 0), kulma, 0.12, 2.65, syv, valitse(TAPETTI), 0.5);
    if (R() < 0.75) this._laatikko(t, ...k((R() - 0.5) * (lev - 1.4), 0.55, -syv / 2 + 0.55), kulma, 1.1 + R() * 0.7, 0.55 + R() * 0.3, 0.7, valitse(KALUSTE));
    if (R() < 0.45) this._laatikko(t, ...k((R() - 0.5) * (lev - 0.8), 1.05, -syv / 2 + 0.3), kulma, 0.7, 1.8, 0.4, valitse(KALUSTE), 0.8);
    if (R() < 0.3) this._laatikko(t, ...k((R() - 0.5) * 1.6, 1.85, -syv / 2 + 0.1), kulma, 0.7, 0.5, 0.05, valitse(TAPETTI), 1.2);   // picture
    this.elama?.huone(t, k, kulma, lev, syv, (...a) => this._laatikko(...a));   // a TV, a lamp, cables, tiles, the stairwell (sisuselama.js)
  }

  /** Rooms behind a hole in a facade. */
  seina(t, p, n, sade, sisalla) {
    const nx = n?.x ?? 0, nz = n?.z ?? 0, l = Math.hypot(nx, nz);
    if (l < 0.5) return;
    const fx = nx / l, fz = nz / l, kulma = Math.atan2(fx, fz), syv = 2.4;
    const leveys = sade > 2 ? [-3, 0, 3] : sade > 1.2 ? [-1.5, 1.5] : [0];
    const k0 = Math.max(0, Math.floor((p.y - sade * 0.7) / KERROS)), k1 = Math.floor((p.y + sade * 0.7) / KERROS);
    for (let k = k0; k <= k1; k++) {
      if (k * KERROS > t.korkeus - 2) break;
      for (const ds of leveys) this.huone(t, p.x - fx * (syv / 2 + 0.45) + fz * ds, p.z - fz * (syv / 2 + 0.45) - fx * ds, k, kulma, sisalla, 2.9, syv);
    }
  }

  /** Top-floor rooms under a hole in the roof. */
  katto(t, x, z, sisalla) {
    const kerros = Math.max(0, Math.floor((t.korkeus - 1) / KERROS) - 1);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.huone(t, x + i * 3, z + j * 2.6, kerros, i > 0 ? Math.PI / 2 : i < 0 ? -Math.PI / 2 : 0, sisalla, 2.8, 2.5);
  }

  /** Rooms that stood inside a fallen part go with it. */
  poistaAlue(t, q) {
    if (!t._sisus) return;
    this._m.makeScale(0, 0, 0);
    const m = new THREE.Matrix4();
    t._sisus = t._sisus.filter((i) => {
      this.mesh.getMatrixAt(i, m);
      const e = m.elements;
      if (e[13] > q.y && Math.hypot(e[12] - q.x, e[14] - q.z) < q.r) { this.mesh.setMatrixAt(i, this._m); return false; }
      return true;
    });
    this.elama?.poista(t, (x, y, z) => y > q.y && Math.hypot(x - q.x, z - q.z) < q.r);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * What a fallen part leaves open: broken floor slabs reaching into the gap, rooms behind them, and the exposed floor
   * with its debris. vari(t) colours the debris.
   */
  lohko(t, q, sisalla, vari) {
    const ruudut = [], R0 = q.r + 4.5;
    for (let x = q.x - R0; x <= q.x + R0; x += 2) for (let z = q.z - R0; z <= q.z + R0; z += 2) {
      const d = Math.hypot(x - q.x, z - q.z);
      if (d > R0) continue;
      if ([[0, 0], [-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].every(([a, b]) => sisalla(x + a, z + b))) ruudut.push({ x, z, d, kulma: Math.atan2(x - q.x, z - q.z) });
    }
    const k0 = Math.floor(q.y / KERROS), k1 = Math.floor((t.korkeus - 1) / KERROS);
    for (let k = k0; k <= k1; k++) {
      const y = 0.15 + k * KERROS, pohja = k === k0;
      for (const r of ruudut) {
        if (!pohja && r.d < q.r * (0.78 + R() * 0.28)) continue;
        this._laatikko(t, r.x, y, r.z, 0, 2.02, 0.24, 2.02, pohja && r.d < q.r ? [0.11, 0.1, 0.09] : [0.34, 0.32, 0.29], 0.8 + R() * 0.35);
        if (y + 2.4 > t.korkeus) continue;
        const reunalla = r.d < q.r + 2 && r.d > q.r * 0.8, takana = r.d > q.r + 3;
        if (reunalla && R() < 0.3) this._laatikko(t, r.x, y + 1.4, r.z, r.kulma + Math.PI / 2, 0.14, 2.6, 2, valitse(TAPETTI), 0.55 + R() * 0.3);
        if (takana && R() < 0.55) this._laatikko(t, r.x, y + 1.4, r.z, r.kulma, 2.05, 2.65, 0.14, valitse(TAPETTI), 0.5 + R() * 0.3);
        if (reunalla && R() < 0.22) this._laatikko(t, r.x + (R() - 0.5), y + 0.55, r.z + (R() - 0.5), R() * 6.28, 0.8 + R() * 0.9, 0.6 + R() * 0.5, 0.7, valitse(KALUSTE));
        if (pohja && r.d < q.r) for (let i = 0; i < 2; i++) this._laatikko(t, r.x + (R() - 0.5) * 2, y + 0.25 + R() * 0.3, r.z + (R() - 0.5) * 2, R() * 6.28, 0.2 + R() * 1.1, 0.12 + R() * 0.4, 0.2 + R() * 0.8, vari(t));
      }
    }
  }

  poista(t) {
    this.elama?.poista(t);
    if (!t._sisus) return;
    this._m.makeScale(0, 0, 0);
    for (const i of t._sisus) this.mesh.setMatrixAt(i, this._m);
    t._sisus = null; t._huoneet = null;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
