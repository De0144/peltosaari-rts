// Acoustic map of Peltosaari for the sound engine (aani.js).
// For any point it finds the building faces around it (16 horizontal rays at ear height, first hit against the real
// collision meshes), and turns them into: slapback taps (2d/c), flutter between parallel facades, how enclosed the
// place is (courtyard vs. open field) and a reverb character. Computed lazily per 6 m cell and cached; a collapse
// clears the cache so the ruins stop reflecting like a wall.
import * as THREE from 'three';

const C = 343;                 // m/s
const SUUNNAT = 16;
const MAX = 160;               // m: farther faces only feed the diffuse tail
const _ray = new THREE.Ray(), _v = new THREE.Vector3();

export class Akustiikka {
  constructor(kartta, solu = 6) {
    this.k = kartta; this.s = solu;
    this.talot = kartta.taloLista.filter((t) => t.korkeus >= 4);
    this.valimuisti = new Map();
    this.suunnat = Array.from({ length: SUUNNAT }, (_, i) => { const a = i / SUUNNAT * Math.PI * 2; return { x: Math.cos(a), z: Math.sin(a), a }; });
  }
  tyhjenna() { this.valimuisti.clear(); }

  /** First building face on a horizontal ray from (x, z): {d, h, nx, nz, talo} or null. */
  _sade(x, z, dx, dz, max = MAX) {
    let paras = null, pd = max;
    for (const t of this.talot) {
      const b = t.bbox;
      // 2D slab test against the box first (cheap)
      let t0 = 0, t1 = pd;
      if (Math.abs(dx) < 1e-9) { if (x < b.x0 || x > b.x1) continue; } else {
        let a = (b.x0 - x) / dx, c = (b.x1 - x) / dx; if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (z < b.z0 || z > b.z1) continue; } else {
        let a = (b.z0 - z) / dz, c = (b.z1 - z) / dz; if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue;
      }
      if (t0 >= pd) continue;
      let d = t0, nx = 0, nz = 0, h = t.romahtanut ? (t.raunio || 3) : t.korkeus;
      if (t.bvh) {
        // the real facade (angled and L-shaped blocks have big boxes); 2.5 m above ground
        _ray.origin.set(x, 2.5, z); _ray.direction.set(dx, 0, dz);
        const o = t.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, pd);
        if (!o) continue;
        if (t.romahtanut && o.point.y > (t.raunio || 3)) continue;
        d = o.distance;
        if (o.face) { _v.copy(o.face.normal); nx = _v.x; nz = _v.z; }
      }
      if (d < pd) { pd = d; paras = { d, h, nx, nz, talo: t }; }
    }
    return paras;
  }

  /** Acoustic description of the 6 m cell around (x, z). */
  kohta(x, z) {
    const ix = Math.floor(x / this.s), iz = Math.floor(z / this.s);
    const avain = ix * 100000 + iz;
    let k = this.valimuisti.get(avain);
    if (k) return k;
    const cx = (ix + 0.5) * this.s, cz = (iz + 0.5) * this.s;
    const osumat = this.suunnat.map((s) => this._sade(cx, cz, s.x, s.z));
    // enclosure: share of directions with a face within 60 m, weighted by how tall it is
    let suljettu = 0, lahin = Infinity;
    for (const o of osumat) if (o) { lahin = Math.min(lahin, o.d); if (o.d < 60) suljettu += Math.min(1, o.h / 14) * (1 - o.d / 90); }
    suljettu = Math.min(1, suljettu / (SUUNNAT * 0.55));
    // parallel facades on opposite sides -> flutter (the courtyard "zing" between slab rows)
    let flutter = null;
    for (let i = 0; i < SUUNNAT / 2; i++) {
      const a = osumat[i], b = osumat[i + SUUNNAT / 2];
      if (!a || !b) continue;
      const w = a.d + b.d;
      if (w > 95 || w < 8) continue;
      // faces must face each other (normals roughly along the ray)
      const sa = this.suunnat[i];
      const ka = Math.abs(a.nx * sa.x + a.nz * sa.z), kb = Math.abs(b.nx * sa.x + b.nz * sa.z);
      const laatu = (a.nx || a.nz ? ka : 0.7) * (b.nx || b.nz ? kb : 0.7) * Math.min(1, Math.min(a.h, b.h) / 10);
      if (laatu < 0.35) continue;
      if (!flutter || laatu * (1 - w / 140) > flutter.laatu * (1 - flutter.leveys / 140)) flutter = { leveys: w, d1: a.d, d2: b.d, laatu, suunta: sa.a };
    }
    // slapback taps: the strongest single reflections (tall face, facing us). Image-source level relative to the direct
    // sound is rho * d / (d + 2w); the taps assume a typical source distance of 60 m, aani.js scales the send by distance.
    const tapit = [];
    osumat.forEach((o, i) => {
      if (!o || o.d < 2.5) return;
      const s = this.suunnat[i];
      const kohti = o.nx || o.nz ? Math.abs(o.nx * s.x + o.nz * s.z) : 0.6;
      const g = 0.85 * Math.min(1, o.h / 12) * kohti * (60 / (60 + 2 * o.d)) * (o.talo.romahtanut ? 0.35 : 1);
      if (g > 0.03) tapit.push({ viive: 2 * o.d / C, g, kulma: s.a, d: o.d, h: o.h });
    });
    tapit.sort((a, b) => b.g - a.g);
    // merge taps closer than 12 ms (same wall seen by two rays)
    const yhd = [];
    for (const t of tapit) if (!yhd.some((u) => Math.abs(u.viive - t.viive) < 0.012)) yhd.push(t);
    const aukeus = 1 - suljettu;
    k = {
      x: cx, z: cz, suljettu, aukeus, lahin, flutter, tapit: yhd.slice(0, 6),
      // reverb character: dense courtyard ring vs. open field with far faces; inside a footprint = rubble/indoors
      luonne: suljettu > 0.45 ? 'piha' : suljettu > 0.18 ? 'katu' : 'avoin',
    };
    this.valimuisti.set(avain, k);
    if (this.valimuisti.size > 6000) this.valimuisti.delete(this.valimuisti.keys().next().value);
    return k;
  }

  /** Is the straight path a -> b blocked by a building taller than the ear (2D, boxes then the real mesh)? 0..1 */
  peitto(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 8) return 0;
    const ux = dx / L, uz = dz / L;
    let peitto = 0;
    for (const t of this.talot) {
      if (t.korkeus < 6) continue;
      const b = t.bbox;
      if (Math.max(ax, bx) < b.x0 || Math.min(ax, bx) > b.x1 || Math.max(az, bz) < b.z0 || Math.min(az, bz) > b.z1) continue;
      // ignore the building the source stands against (holes, window shooters)
      if (ax > b.x0 - 1.5 && ax < b.x1 + 1.5 && az > b.z0 - 1.5 && az < b.z1 + 1.5) continue;
      if (!t.bvh) { peitto = Math.max(peitto, 0.6); continue; }
      _ray.origin.set(ax, 2.5, az); _ray.direction.set(ux, 0, uz);
      const o = t.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, L - 1);
      if (o && !(t.romahtanut && o.point.y > (t.raunio || 3))) peitto = Math.max(peitto, t.romahtanut ? 0.3 : Math.min(1, t.korkeus / 16));
      if (peitto >= 1) break;
    }
    return peitto;
  }
}
