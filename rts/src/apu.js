// Small helpers: seeded RNG, heap, spatial hash, math.

/** Seeded RNG (mulberry32). Game logic uses only this, so a seed + the same orders replay the same game. */
export function luoRng(siemen = 1) {
  let a = siemen >>> 0;
  const r = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.vali = (a0, b0) => a0 + (b0 - a0) * r();
  r.kok = (n) => Math.floor(r() * n);
  r.valitse = (arr) => arr[Math.floor(r() * arr.length)];
  r.normaali = () => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  return r;
}

// Visual-only randomness (particles etc.) so that effects never change the game.
export const vrng = luoRng(987654321);

export class Keko {   // binary min-heap on typed arrays (A*)
  constructor(koko) { this.n = new Int32Array(koko); this.f = new Float32Array(koko); this.koko = 0; }
  tyhjenna() { this.koko = 0; }
  lisaa(solmu, f) {
    let i = this.koko++;
    const N = this.n, F = this.f;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      N[i] = N[p]; F[i] = F[p]; i = p;
    }
    N[i] = solmu; F[i] = f;
  }
  ota() {
    const N = this.n, F = this.f;
    const ylin = N[0];
    const k = --this.koko;
    if (k > 0) {
      const sn = N[k], sf = F[k];
      let i = 0;
      for (;;) {
        let l = 2 * i + 1;
        if (l >= k) break;
        if (l + 1 < k && F[l + 1] < F[l]) l++;
        if (F[l] >= sf) break;
        N[i] = N[l]; F[i] = F[l]; i = l;
      }
      N[i] = sn; F[i] = sf;
    }
    return ylin;
  }
}

/** Uniform spatial hash over (x, z). Rebuilt every tick for moving units. */
export class Hajautus {
  constructor(koko = 12) { this.koko = koko; this.solut = new Map(); }
  tyhjenna() { for (const s of this.solut.values()) s.length = 0; }
  _a(ix, iz) { return (ix + 4096) * 8192 + (iz + 4096); }
  lisaa(o, x, z) {
    const a = this._a(Math.floor(x / this.koko), Math.floor(z / this.koko));
    let s = this.solut.get(a);
    if (!s) this.solut.set(a, s = []);
    s.push(o);
  }
  lahella(x, z, r, fn) {
    const k = this.koko;
    const x0 = Math.floor((x - r) / k), x1 = Math.floor((x + r) / k);
    const z0 = Math.floor((z - r) / k), z1 = Math.floor((z + r) / k);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const s = this.solut.get(this._a(ix, iz));
      if (s) for (let i = 0; i < s.length; i++) fn(s[i]);
    }
  }
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (t) => t * t * (3 - 2 * t);
export const etais = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);
export function kulmaEro(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

/** Distance from point to segment in 2D. */
export function pisteJanaEt(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** Blender (X east, Y north, Z up) -> three (x, y up, z = -north). */
export const bl = (p) => ({ x: p[0], y: p[2] || 0, z: -p[1] });
