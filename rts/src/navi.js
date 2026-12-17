// Walk grid (1 m cells) rasterised from the exported navmesh (it already excludes houses, fences, cars, sheds and
// furniture with a 0.35 m agent radius). A* with a typed-array heap, string pulling, clearance for the tank,
// and "cover cells" = walkable cells right next to something solid.
import { Keko } from './apu.js';

const S = 1;                 // cell size m
const X0 = -348, Z0 = -372, W = 1138, H = 746;

export class Navi {
  constructor(navi, tormays) {
    this.W = W; this.H = H; this.X0 = X0; this.Z0 = Z0;
    const N = W * H;
    this.N = N;
    const kulku = new Uint8Array(N);
    const v = navi.navmesh.v, t = navi.navmesh.t;
    for (const [a, b, c] of t) {
      const ax = v[a][0], az = -v[a][1], bx = v[b][0], bz = -v[b][1], cx = v[c][0], cz = -v[c][1];
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - X0) / S)), gx1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx, cx) - X0) / S));
      const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - Z0) / S)), gz1 = Math.min(H - 1, Math.ceil((Math.max(az, bz, cz) - Z0) / S));
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      for (let gz = gz0; gz <= gz1; gz++) {
        const pz = Z0 + (gz + 0.5) * S;
        for (let gx = gx0; gx <= gx1; gx++) {
          const px = X0 + (gx + 0.5) * S;
          const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
          const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
          if (l1 >= -0.02 && l2 >= -0.02 && 1 - l1 - l2 >= -0.02) kulku[gz * W + gx] = 1;
        }
      }
    }
    // tree trunks and poles block one cell
    const tukki = (c, r) => {
      const x = c[0], z = -c[1];
      for (let gz = Math.floor((z - r - Z0) / S); gz <= Math.floor((z + r - Z0) / S); gz++)
        for (let gx = Math.floor((x - r - X0) / S); gx <= Math.floor((x + r - X0) / S); gx++)
          if (gx >= 0 && gz >= 0 && gx < W && gz < H) {
            const cx = X0 + (gx + 0.5) * S, cz = Z0 + (gz + 0.5) * S;
            if (Math.hypot(cx - x, cz - z) < r + 0.35) kulku[gz * W + gx] = 0;
          }
    };
    for (const p of tormays.kategoriat.puut) tukki(p.c, Math.max(p.size[0], p.size[1]) / 2);
    for (const p of tormays.kategoriat.tolpat) tukki(p.c, Math.max(p.size[0], p.size[1]) / 2);
    this.kulku = kulku;
    this.raunio = new Uint8Array(N);   // collapsed footprints (opened by avaaRauniot)
    this.ylos = new Float32Array(N);   // standing height on the rubble heap, m
    this._etaisyydet();
    this.g = new Float32Array(N); this.isa = new Int32Array(N); this.leima = new Uint32Array(N); this.kiinni = new Uint32Array(N);
    this.kierros = 1;
    this.keko = new Keko(N);
    this.jono = [];
  }

  /** Chamfer distance (x10, cells) from every cell to the nearest blocked cell. */
  _etaisyydet() {
    const { W, H, kulku } = this;
    const d = new Uint16Array(W * H);
    for (let i = 0; i < d.length; i++) d[i] = kulku[i] ? 65000 : 0;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x; if (!d[i]) continue;
      let m = d[i];
      if (x > 0) m = Math.min(m, d[i - 1] + 10);
      if (z > 0) { m = Math.min(m, d[i - W] + 10); if (x > 0) m = Math.min(m, d[i - W - 1] + 14); if (x < W - 1) m = Math.min(m, d[i - W + 1] + 14); }
      d[i] = m;
    }
    for (let z = H - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) {
      const i = z * W + x; if (!d[i]) continue;
      let m = d[i];
      if (x < W - 1) m = Math.min(m, d[i + 1] + 10);
      if (z < H - 1) { m = Math.min(m, d[i + W] + 10); if (x < W - 1) m = Math.min(m, d[i + W + 1] + 14); if (x > 0) m = Math.min(m, d[i + W - 1] + 14); }
      d[i] = m;
    }
    this.vali = d;
  }

  solu(x, z) {
    const gx = Math.floor((x - X0) / S), gz = Math.floor((z - Z0) / S);
    if (gx < 0 || gz < 0 || gx >= W || gz >= H) return -1;
    return gz * W + gx;
  }
  kulkee(x, z, tila = 0) { const i = this.solu(x, z); return i >= 0 && this.kulku[i] === 1 && this.vali[i] >= tila * 10; }
  /** Metres from (x, z) to the nearest obstacle. */
  esteelle(x, z) { const i = this.solu(x, z); return i < 0 ? 0 : this.vali[i] / 10; }
  /** A collapsed building: [[x, z, height]] become walkable rubble. Clearance stays near zero, so tanks never path in. */
  avaaRauniot(solut) {
    for (const [x, z, h] of solut) {
      const i = this.solu(x, z);
      if (i < 0) continue;
      if (!this.kulku[i]) { this.kulku[i] = 1; this.vali[i] = 1; }
      this.raunio[i] = 1; this.ylos[i] = Math.max(this.ylos[i], h);
    }
  }
  /** A flattened fence or a thrown car: the cells it stood on open up (near-zero clearance, so tanks don't path in). */
  avaaEste(x, z) { const i = this.solu(x, z); if (i >= 0 && !this.kulku[i]) { this.kulku[i] = 1; this.vali[i] = 1; } }
  rauniossa(x, z) { const i = this.solu(x, z); return i >= 0 && this.raunio[i] === 1; }
  nousu(x, z) { const i = this.solu(x, z); return i < 0 ? 0 : this.ylos[i]; }

  keski(i) { return { x: X0 + ((i % W) + 0.5) * S, z: Z0 + (Math.floor(i / W) + 0.5) * S }; }

  /** Nearest walkable point (spiral search). */
  lahin(x, z, maxR = 25, tila = 0) {
    if (this.kulkee(x, z, tila)) return { x, z };
    const gx = Math.floor((x - X0) / S), gz = Math.floor((z - Z0) / S);
    for (let r = 1; r <= maxR; r++) {
      let paras = null, pd = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const cx = gx + dx, cz = gz + dz;
        if (cx < 0 || cz < 0 || cx >= W || cz >= H) continue;
        const i = cz * W + cx;
        if (this.kulku[i] !== 1 || this.vali[i] < tila * 10) continue;
        const d = dx * dx + dz * dz;
        if (d < pd) { pd = d; paras = i; }
      }
      if (paras !== null) return this.keski(paras);
    }
    return null;
  }

  /** True if a straight walk a -> b stays on walkable cells. */
  suoraan(ax, az, bx, bz, tila = 0) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / 0.45);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      if (!this.kulkee(ax + (bx - ax) * t, az + (bz - az) * t, tila)) return false;
    }
    return true;
  }

  /** A* path from a to b as [{x, z}, ...] (smoothed), or null. tila = clearance in metres (tank 2). */
  hae(ax, az, bx, bz, tila = 0) {
    const alku = this.lahin(ax, az, 6, tila), loppu = this.lahin(bx, bz, 30, tila);
    if (!alku || !loppu) return null;
    if (this.suoraan(alku.x, alku.z, loppu.x, loppu.z, tila)) return [loppu];
    const a = this.solu(alku.x, alku.z), b = this.solu(loppu.x, loppu.z);
    const { W, kulku, vali, g, isa, leima, kiinni, keko } = this;
    const kier = ++this.kierros;
    const raja = tila * 10;
    const bxg = b % W, bzg = Math.floor(b / W);
    const h = (i) => { const dx = Math.abs((i % W) - bxg), dz = Math.abs(Math.floor(i / W) - bzg); return (dx + dz + (1.4142 - 2) * Math.min(dx, dz)) * 1.2; };
    keko.tyhjenna();
    g[a] = 0; leima[a] = kier; isa[a] = -1;
    keko.lisaa(a, h(a));
    let paras = a, parasH = h(a), avattu = 0;
    const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
    const HINTA = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
    while (keko.koko) {
      const n = keko.ota();
      if (kiinni[n] === kier) continue;
      kiinni[n] = kier;
      if (n === b) { paras = b; break; }
      const hn = h(n);
      if (hn < parasH) { parasH = hn; paras = n; }
      if (++avattu > 300000) break;
      const nx = n % W, nz = (n - nx) / W;
      for (let k = 0; k < 8; k++) {
        const x = nx + DX[k], z = nz + DZ[k];
        if (x < 0 || z < 0 || x >= this.W || z >= this.H) continue;
        const m = z * W + x;
        if (kulku[m] !== 1 || vali[m] < raja) continue;
        if (k >= 4) {   // no corner cutting
          const m1 = nz * W + x, m2 = z * W + nx;
          if (kulku[m1] !== 1 || kulku[m2] !== 1) continue;
        }
        const ng = g[n] + HINTA[k] + (vali[m] < 15 ? 0.25 : 0) + (this.raunio[m] ? 0.8 : 0);   // prefer not to scrape walls
        if (leima[m] !== kier || ng < g[m]) {
          leima[m] = kier; g[m] = ng; isa[m] = n;
          keko.lisaa(m, ng + h(m));
        }
      }
    }
    const solut = [];
    for (let n = paras; n !== -1; n = isa[n]) { solut.push(n); if (solut.length > 100000) break; }
    solut.reverse();
    // string pulling
    const pisteet = solut.map((i) => this.keski(i));
    if (paras === b) pisteet[pisteet.length - 1] = loppu;
    const tulos = [];
    let i = 0, cx = alku.x, cz = alku.z;
    while (i < pisteet.length - 1) {
      let j = Math.min(pisteet.length - 1, i + 60);
      while (j > i + 1 && !this.suoraan(cx, cz, pisteet[j].x, pisteet[j].z, tila)) j--;
      tulos.push(pisteet[j]);
      cx = pisteet[j].x; cz = pisteet[j].z; i = j;
    }
    if (!tulos.length) tulos.push(loppu);
    return tulos;
  }

  /** Queue a path request; processed in paivita() within a time budget so orders never freeze the game. */
  pyyda(ax, az, bx, bz, tila, cb) { this.jono.push({ ax, az, bx, bz, tila, cb }); }
  paivita(budjettiMs = 6) {
    const t0 = performance.now();
    while (this.jono.length && performance.now() - t0 < budjettiMs) {
      const r = this.jono.shift();
      r.cb(this.hae(r.ax, r.az, r.bx, r.bz, r.tila));
    }
  }
}
