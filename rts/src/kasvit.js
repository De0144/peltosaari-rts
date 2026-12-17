// Trees and bushes (käyttäjä 17.12.2026: "Trees look fucking insanely ugly"). The kit's faceted low-poly crowns are
// replaced at load time: a smooth tapered trunk with branches, and a crown of alpha-tested leaf cards whose normals point
// out of the crown, so the whole crown shades like one soft volume (lit top, dark underside) while the outline stays
// ragged and see-through. No downloads: the leaf and needle textures are painted on a canvas.
// Every species keeps its mesh name, origin and size, so tuho.js (falling, burning, charring) needs no changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const KASVI = { uAika: { value: 0 }, uTuuli: { value: 1 } };

function satunnainen(siemen) {
  let s = siemen >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Atlas: left half = a clump of leaves, right half = a spray of needles fanning out from the bottom centre. */
function lehtikuva() {
  const K = 256, c = document.createElement('canvas'); c.width = K * 2; c.height = K;
  const g = c.getContext('2d', { willReadFrequently: true }), r = satunnainen(7);
  const lehdet = [];
  for (let i = 0; i < 190; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.44 * K;
    lehdet.push({ x: K / 2 + Math.cos(a) * d, y: K / 2 + Math.sin(a) * d * 0.92, s: K * (0.034 + r() * 0.04), k: r() * 6.283, l: 40 + r() * 52, h: 78 + r() * 34, v: 20 + r() * 22 });
  }
  lehdet.sort((a, b) => a.l - b.l);   // dark leaves behind, light ones on top
  for (const o of lehdet) {
    g.fillStyle = `hsl(${o.h}, ${o.v}%, ${o.l}%)`;
    g.save(); g.translate(o.x, o.y); g.rotate(o.k); g.beginPath(); g.ellipse(0, 0, o.s, o.s * 0.56, 0, 0, 6.283); g.fill(); g.restore();
  }
  // needles: twigs fan out from the bottom centre, short strokes on both sides
  g.lineCap = 'round';
  const x0 = K * 1.5, y0 = K * 0.97;
  for (let i = 0; i < 11; i++) {
    const a = (-0.5 + (i + r() * 0.6) / 11) * 2.3, L = K * (0.55 + r() * 0.38) * (1 - 0.25 * Math.abs(a) / 1.15);
    const dx = Math.sin(a), dy = -Math.cos(a);
    g.strokeStyle = 'hsl(30, 22%, 30%)'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + dx * L, y0 + dy * L); g.stroke();
    for (let t = 0.1; t < 1; t += 0.022) {
      const px = x0 + dx * L * t, py = y0 + dy * L * t, n = K * (0.05 + 0.035 * (1 - t)) * (0.7 + r() * 0.6);
      for (const s of [-1, 1]) {
        const k = a + s * (0.85 + r() * 0.5);
        g.strokeStyle = `hsl(${92 + r() * 30}, ${22 + r() * 18}%, ${38 + r() * 46}%)`; g.lineWidth = 1.6 + r() * 1.6;
        g.beginPath(); g.moveTo(px, py); g.lineTo(Math.min(K * 2 - 3, Math.max(K + 3, px + Math.sin(k) * n)), py - Math.cos(k) * n); g.stroke();
      }
    }
  }
  // the canvas is premultiplied: empty pixels are black and would leave a dark fringe -> give them the mean leaf colour
  const d = g.getImageData(0, 0, K * 2, K), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 250) { const a = p[i + 3] / 255; p[i] = p[i] * a + 150 * (1 - a); p[i + 1] = p[i + 1] * a + 165 * (1 - a); p[i + 2] = p[i + 2] * a + 120 * (1 - a); }
    p[i + 3] = p[i + 3] > 110 ? 255 : 0;
  }
  const t = new THREE.DataTexture(new Uint8Array(p.buffer), K * 2, K, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

class Rakentaja {
  constructor(lehva) { this.lehva = lehva; this.pos = []; this.nor = []; this.col = []; this.uv = []; this.heilu = []; this.idx = []; }
  /** One card: centre c, axes u and v (unit), width w, height h, atlas tile, colour, smooth normal, sway weight. */
  kortti(c, u, v, w, h, laatta, vari, n, heilu) {
    const i0 = this.pos.length / 3, u0 = laatta * 0.5 + 0.004, u1 = laatta * 0.5 + 0.496;
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      this.pos.push(c[0] + u[0] * a * w + v[0] * b * h, c[1] + u[1] * a * w + v[1] * b * h, c[2] + u[2] * a * w + v[2] * b * h);
      this.nor.push(n[0], n[1], n[2]); this.col.push(vari[0], vari[1], vari[2]);
      this.uv.push(a < 0 ? u0 : u1, b < 0 ? 0.996 : 0.004);   // the texture's rows run top-down: the spray's root is at b < 0
      this.heilu.push(heilu * (b < 0 ? 0.75 : 1));
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /** Tapered tube along a polyline (smooth normals). vari(t) -> colour at 0..1 along it. */
  putki(pisteet, r0, r1, vari, sivut = 7) {
    const i0 = this.pos.length / 3, n = pisteet.length;
    for (let k = 0; k < n; k++) {
      const p = pisteet[k], t = k / (n - 1), r = r0 + (r1 - r0) * t, c = vari(t, k);
      const a = pisteet[Math.max(0, k - 1)], b = pisteet[Math.min(n - 1, k + 1)];
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const e1 = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
      for (let s = 0; s < sivut; s++) {
        const q = s / sivut * 6.283, cx = Math.cos(q), sx = Math.sin(q);
        const nx = e1.x * cx + e2.x * sx, ny = e1.y * cx + e2.y * sx, nz = e1.z * cx + e2.z * sx;
        this.pos.push(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r); this.nor.push(nx, ny, nz); this.col.push(c[0], c[1], c[2]);
        if (this.lehva) { this.uv.push(0, 0); this.heilu.push(0); }
      }
    }
    for (let k = 0; k < n - 1; k++) for (let s = 0; s < sivut; s++) {
      const a = i0 + k * sivut + s, b = i0 + k * sivut + (s + 1) % sivut, c = a + sivut, d = b + sivut;
      this.idx.push(a, c, b, b, c, d);
    }
  }
  /** A dark leafy core (smooth ellipsoid): fills the gaps between the cards and keeps the crown solid far away. */
  pallo(c, r, vari) {
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, i0 = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.85 + 0.3 * Math.abs(Math.sin(x * 5.1 + y * 3.7 + z * 4.3)), v = 0.75 + 0.5 * (y * 0.5 + 0.5);
      this.pos.push(c[0] + x * r[0] * k, c[1] + y * r[1] * k, c[2] + z * r[2] * k); this.nor.push(x, y, z); this.col.push(vari[0] * v, vari[1] * v, vari[2] * v);
      this.idx.push(i0 + i);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.lehva) { g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('heilu', new THREE.Float32BufferAttribute(this.heilu, 1)); }
    g.setIndex(this.idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const vari = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const kerro = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const risti = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Crown of leaf cards on a set of ellipsoid lobes [{c, r, paino}]. */
function latvus(L, r, lohkot, lkm, koko, savy, laatta = 0, T = null) {
  if (T) for (const o of lohkot.slice(0, 4)) T.pallo(o.c, [o.r[0] * 0.6, o.r[1] * 0.6, o.r[2] * 0.6], kerro(savy, 0.5), 0, T);   // seen through the gaps: leaf shade, not a black blob
  let y0 = 1e9, y1 = -1e9, summa = 0;
  const kc = [0, 0, 0];
  for (const o of lohkot) { y0 = Math.min(y0, o.c[1] - o.r[1]); y1 = Math.max(y1, o.c[1] + o.r[1]); summa += o.paino ?? 1; for (let k = 0; k < 3; k++) kc[k] += o.c[k] * (o.paino ?? 1); }
  for (let k = 0; k < 3; k++) kc[k] /= summa;
  for (let i = 0; i < lkm; i++) {
    let w = r() * summa, o = lohkot[0];
    for (const q of lohkot) { w -= q.paino ?? 1; if (w <= 0) { o = q; break; } }
    const d = norm([r() * 2 - 1, r() * 2 - 0.85, r() * 2 - 1]);
    const syva = r() < 0.3 ? 0.4 + r() * 0.3 : 0.74 + r() * 0.3;   // a third deeper in: fills the holes between the outer cards
    const p = [o.c[0] + d[0] * o.r[0] * syva, o.c[1] + d[1] * o.r[1] * syva, o.c[2] + d[2] * o.r[2] * syva];
    const n = norm([d[0] + (r() - 0.5) * 0.9, d[1] + (r() - 0.5) * 0.9, d[2] + (r() - 0.5) * 0.9]);
    const u = norm(risti(n, norm([r() - 0.5, r() - 0.5, r() - 0.5]))), v = risti(n, u);
    const ulos = norm([p[0] - kc[0], (p[1] - kc[1]) * 0.8, p[2] - kc[2]]);
    const sn = norm([ulos[0] * 0.75 + d[0] * 0.25, ulos[1] * 0.75 + d[1] * 0.25 + 0.3, ulos[2] * 0.75 + d[2] * 0.25]);
    const kork = (p[1] - y0) / Math.max(0.01, y1 - y0);
    const valo = (0.5 + 0.5 * kork) * (0.62 + 0.38 * Math.min(1, syva)) * (0.88 + r() * 0.24);
    const s = koko * (0.75 + r() * 0.55);
    L.kortti(p, u, v, s, s, laatta, [savy[0] * valo * (0.94 + r() * 0.12), savy[1] * valo, savy[2] * valo * (0.9 + r() * 0.2)], sn, 0.35 + 0.65 * kork);
  }
}

/** Spruce: tiers of drooping needle sprays around the trunk, shrinking towards the top. */
function kuusenOksat(L, r, H, R, savy, y0 = 0.9) {
  for (let y = y0; y < H - 0.5; y += 0.5 + r() * 0.12) {
    const t = (y - y0) / (H - y0), sade = R * Math.pow(1 - t, 0.85) + 0.25;
    const n = Math.max(5, Math.round(sade * 3.6)), a0 = r() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + r() * 0.5) / n * 6.283, cx = Math.cos(a), cz = Math.sin(a);
      const pysty = i % 2 === 1;
      const laskee = 0.28 + r() * 0.2 + (1 - t) * 0.12;
      const d = norm([cx, -laskee, cz]);                       // the branch runs out and down from the trunk
      const pit = sade * (0.92 + r() * 0.25), lev = Math.max(0.7, pit * (pysty ? 0.7 : 1.05));
      const sivu = pysty ? norm(risti(d, [-cz, 0, cx])) : [-cz, 0, cx];   // width axis: upright fan or lying branch
      const c = [d[0] * pit * 0.5, y + d[1] * pit * 0.5, d[2] * pit * 0.5];
      const valo = (0.5 + 0.5 * t) * (0.85 + r() * 0.3);
      L.kortti(c, sivu, d, lev, pit, 1, kerro(savy, valo), norm([cx * 0.75, 0.6, cz * 0.75]), 0.2 + 0.6 * t);
    }
  }
  for (let i = 0; i < 3; i++) {   // the top shoot
    const a = i / 3 * Math.PI + r();
    L.kortti([0, H - 0.75, 0], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], 0.9, 1.6, 1, kerro(savy, 1.05), norm([Math.cos(a + 1.57), 0.7, Math.sin(a + 1.57)]), 1);
  }
}

const KUORI = vari('#4a3d31'), KUORI_VAALEA = vari('#6b5a48');

function rakenna(nimi) {
  const r = satunnainen(nimi.length * 131 + nimi.charCodeAt(4) * 7), T = new Rakentaja(false), L = new Rakentaja(true);
  const oksa = (alku, loppu, r0, c = KUORI) => {
    const keski = [(alku[0] + loppu[0]) / 2 + (r() - 0.5) * 0.3, (alku[1] + loppu[1]) / 2 + 0.25, (alku[2] + loppu[2]) / 2 + (r() - 0.5) * 0.3];
    T.putki([alku, keski, loppu], r0, r0 * 0.3, () => c, 5);
  };
  if (nimi === 'SM_koivu') {
    const tumma = vari('#2a2622'), valk = vari('#d6d2c6');
    const runko = []; for (let k = 0; k <= 9; k++) runko.push([Math.sin(k * 0.7) * 0.07, k * 1.08, Math.cos(k * 0.9) * 0.06]);
    T.putki(runko, 0.17, 0.035, (t, k) => (k === 0 ? KUORI : r() < 0.3 ? kerro(tumma, 1 + r()) : kerro(valk, 0.8 + r() * 0.25)), 7);
    const lohkot = [{ c: [0, 7.0, 0], r: [1.9, 3.2, 1.9], paino: 2.2 }, { c: [0.5, 5.0, 0.3], r: [1.7, 1.5, 1.6] }, { c: [-0.4, 5.6, -0.5], r: [1.5, 1.4, 1.5] }, { c: [-0.1, 9.4, 0], r: [1.1, 1.3, 1.1], paino: 0.7 }];
    for (const o of lohkot.slice(1, 3)) oksa([0, o.c[1] - 1.6, 0], [o.c[0] * 1.5, o.c[1], o.c[2] * 1.5], 0.06, tumma);
    latvus(L, r, lohkot, 100, 1.7, vari('#a9c765'), 0, T);
  } else if (nimi === 'SM_lehtipuu') {
    const runko = [[0, 0, 0], [0.05, 1.6, 0.03], [-0.04, 3.4, 0.06], [0.06, 5.2, -0.03], [0, 7.2, 0]];
    T.putki(runko, 0.3, 0.1, (t) => kerro(KUORI, 0.85 + 0.3 * t), 8);
    const lohkot = [{ c: [0, 6.9, 0], r: [3.1, 2.8, 3.1], paino: 2 }, { c: [0.3, 9.3, -0.2], r: [2.2, 1.7, 2.2] }];
    for (let k = 0; k < 4; k++) {
      const a = k * 1.571 + 0.5 + r() * 0.5, o = { c: [Math.cos(a) * 2.5, 5.3 + r() * 1.3, Math.sin(a) * 2.4], r: [2.1, 1.75, 2.1] };
      lohkot.push(o); oksa([0, 3.2 + k * 0.45, 0], [o.c[0] * 0.8, o.c[1] - 0.3, o.c[2] * 0.8], 0.11);
    }
    latvus(L, r, lohkot, 165, 2.2, vari('#86a850'), 0, T);
  } else if (nimi === 'SM_pikkupuu') {
    T.putki([[0, 0, 0], [0.03, 1.1, 0.02], [0, 2.4, 0]], 0.075, 0.03, () => KUORI_VAALEA, 6);
    latvus(L, r, [{ c: [0, 2.9, 0], r: [1.15, 1.2, 1.15] }, { c: [0.3, 2.3, 0.2], r: [0.9, 0.8, 0.9] }], 26, 1.05, vari('#9dbb58'), 0, T);
  } else if (nimi === 'SM_kuusi' || nimi === 'SM_kuusi_kapea') {
    const H = nimi === 'SM_kuusi' ? 10.4 : 12.2, R = nimi === 'SM_kuusi' ? 2.45 : 1.7;
    T.putki([[0, 0, 0], [0, H * 0.5, 0], [0, H - 0.6, 0]], 0.2, 0.03, () => KUORI, 6);
    kuusenOksat(L, r, H, R, vari('#6f9468'));
    T.putki([[0, 1.0, 0], [0, H * 0.55, 0], [0, H - 1.2, 0]], R * 0.42, 0.08, () => kerro(vari('#6f9468'), 0.16), 7);   // dark core behind the sprays
  } else if (nimi === 'SM_manty') {
    const ala = vari('#5b4a3c'), yla = vari('#7d5a45');
    const runko = [[0, 0, 0], [0.06, 2.6, 0.02], [0.02, 5.4, -0.05], [0.12, 8.2, 0.03], [0.2, 10.6, 0.1], [0.1, 12.2, 0.05]];
    T.putki(runko, 0.22, 0.06, (t) => (t < 0.35 ? ala : kerro(yla, 0.8 + r() * 0.3)), 7);
    const lohkot = [{ c: [0.1, 11.3, 0], r: [2.2, 1.5, 2.1], paino: 2 }, { c: [1.3, 9.7, 0.5], r: [1.5, 1.0, 1.4] }, { c: [-1.1, 10.2, -0.8], r: [1.4, 0.95, 1.4] }];
    for (const o of lohkot.slice(1)) oksa([0.12, o.c[1] - 1.2, 0], [o.c[0], o.c[1], o.c[2]], 0.06, yla);
    oksa([0.05, 6.5, 0], [0.9, 7.0, -0.5], 0.03, ala);   // a dead lower branch
    latvus(L, r, lohkot, 60, 1.85, vari('#7d9662'), 0, T);
  } else {
    const pensas = { SM_paju: [1.2, 3.0, 22, 1.25, '#a3b07c'], SM_pensas: [1.1, 1.6, 16, 0.95, '#84a54c'], SM_pensas_iso: [1.35, 2.5, 22, 1.25, '#7b9c48'] }[nimi];
    if (!pensas) return null;
    const [R, H, lkm, koko, hex] = pensas;
    for (let k = 0; k < 4; k++) { const a = k * 1.6 + r(); oksa([0, 0, 0], [Math.cos(a) * R * 0.5, H * 0.6, Math.sin(a) * R * 0.5], 0.03); }
    latvus(L, r, [{ c: [0, H * 0.5, 0], r: [R, H * 0.52, R * 0.9], paino: 2 }, { c: [R * 0.3, H * 0.3, -R * 0.2], r: [R * 0.8, H * 0.3, R * 0.8] }], lkm, koko, vari(hex));
  }
  return { runko: T.geo(), lehva: L.geo() };
}

let _mat = null;
function materiaalit() {
  if (_mat) return _mat;
  const kuva = lehtikuva();
  const runko = new THREE.MeshStandardMaterial({ name: 'Kasvi_runko', vertexColors: true, roughness: 0.95, metalness: 0 });
  // alphaToCoverage: with MSAA (the scene targets have 4 samples) the leaf outlines are antialiased instead of stair-stepped
  const lehva = new THREE.MeshStandardMaterial({ name: 'Kasvi_lehva', vertexColors: true, map: kuva, alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  const heilunta = (sh) => {
    sh.uniforms.uKasviAika = KASVI.uAika; sh.uniforms.uKasviTuuli = KASVI.uTuuli;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float heilu; uniform float uKasviAika; uniform float uKasviTuuli; varying float vKasvi;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec2 _ip = vec2(0.0);
    #ifdef USE_INSTANCING
    _ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
    #endif
    float _f = uKasviAika * 1.25 + _ip.x * 0.37 + _ip.y * 0.29;
    float _a = heilu * uKasviTuuli;
    transformed.x += _a * (sin(_f + position.y * 0.45) * 0.09 + sin(_f * 2.9 + position.z * 2.3) * 0.03);
    transformed.z += _a * (cos(_f * 0.83 + position.y * 0.4) * 0.07 + sin(_f * 3.3 + position.x * 2.1) * 0.03);
    transformed.y += _a * sin(_f * 2.3 + position.x * 1.7 + position.z * 1.3) * 0.025;
    vKasvi = 0.86 + 0.28 * fract(sin(dot(_ip, vec2(12.9898, 78.233))) * 43758.5453);
  }`);
  };
  lehva.onBeforeCompile = (sh) => {
    heilunta(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKasvi;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vKasvi;
  {
    float kauko = clamp(fwidth(vMapUv.x) * 512.0 - 1.0, 0.0, 8.0);   // texels per pixel - 1: 0 near, grows with distance
    diffuseColor.a *= 1.0 + kauko * 0.5;   // far away the mipmapped leaves thin out: keep the coverage
    // a card seen edge-on smears its leaves into long streaks: fade it out (near only; far away it is a few pixels anyway)
    vec3 pintaN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float sivuttain = abs(dot(pintaN, normalize(vViewPosition)));
    diffuseColor.a *= mix(smoothstep(0.12, 0.42, sivuttain), 1.0, clamp(kauko * 0.5, 0.0, 1.0));
  }`)
      // cards are two-sided, but the crown shades as one volume: undo the back-face normal flip
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  #ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n  #endif');
  };
  lehva.customProgramCacheKey = () => 'kasvi-lehva';
  // shadows: the leaf texture cuts the shadow too (and sways with the crown)
  const varjo = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: kuva, alphaTest: 0.38, side: THREE.DoubleSide });
  varjo.onBeforeCompile = (sh) => { heilunta(sh); sh.vertexShader = sh.vertexShader.replace('varying float vKasvi;', 'float vKasvi;'); };
  varjo.customProgramCacheKey = () => 'kasvi-varjo';
  _mat = { runko, lehva, varjo };
  return _mat;
}

const _valmiit = new Map();
/** Parts for a plant mesh of the map kit ({geo, mat, rel, varjoMat}), or null when the name is not a plant we rebuild. */
export function kasvinOsat(nimi) {
  if (_valmiit.has(nimi)) return _valmiit.get(nimi);
  const g = rakenna(nimi);
  let osat = null;
  if (g) {
    const m = materiaalit();
    osat = [{ geo: g.runko, mat: m.runko, rel: null }, { geo: g.lehva, mat: m.lehva, rel: null, varjoMat: m.varjo }];
  }
  _valmiit.set(nimi, osat);
  return osat;
}

/** Wind: call once a frame with the game time step. */
export function paivitaKasvit(dt, voima = 1) { KASVI.uAika.value += dt; KASVI.uTuuli.value = voima; }

/**
 * Cheap trees for the forests beyond the map edges (ymparisto.js: tens of thousands of instances, seen from far away).
 * Same leaf and needle pictures and the same colours as the trees of the map, but a handful of cards: 34 to 50 triangles
 * a tree, trunk, dark core and cards in ONE geometry and one material (trunk and core vertices are flagged with uv.x < 0
 * and skip the picture). Returns { geot: [spruce, broadleaf], mat }.
 */
export function metsaPuut() {
  const kuva = materiaalit().lehva.map;
  const yhdista = (T, L) => {
    const t = T.geo(), l = L.geo(), n = t.attributes.position.count;
    t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
    l.deleteAttribute('heilu');
    const g = mergeGeometries([t, l]);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  // spruce: two crossed upright cards (the spray hangs down from the top), three thin skirts of lying sprays for the
  // view from above, and a dark cone inside so the sky does not show through
  const kuusi = (() => {
    const r = satunnainen(41), T = new Rakentaja(false), L = new Rakentaja(true), H = 9.8, R = 2.35, savy = vari('#6f9468');
    T.putki([[0, 0, 0], [0, 1.7, 0]], 0.17, 0.14, () => KUORI, 3);
    T.putki([[0, 1.1, 0], [0, H - 1.3, 0]], R * 0.42, 0.07, (t) => kerro(savy, 0.13 + 0.1 * t), 4);
    for (let i = 0; i < 2; i++) {
      const a = i / 2 * Math.PI + 0.3, cx = Math.cos(a), cz = Math.sin(a);
      L.kortti([0, (H + 0.8) / 2, 0], [cx, 0, cz], [0, -1, 0], R * 2.15, H - 0.8, 1, kerro(savy, 0.82 + r() * 0.2), norm([-cz * 0.45, 0.85, cx * 0.45]), 0.5);
    }
    for (const [y, n, k] of [[2.0, 3, 1.0], [4.3, 3, 0.74], [6.4, 2, 0.48]]) {
      const a0 = r() * 6.283;
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), d = norm([cx, -0.38, cz]), pit = R * k * 1.25;
        L.kortti([d[0] * pit * 0.5, y + d[1] * pit * 0.5, d[2] * pit * 0.5], [-cz, 0, cx], d, pit * 1.5, pit, 1, kerro(savy, (0.62 + 0.4 * (y / H)) * (0.9 + r() * 0.2)), norm([cx * 0.7, 0.65, cz * 0.7]), 0.4);
      }
    }
    return yhdista(T, L);
  })();
  // broadleaf (birch-like): pale trunk, one dark core, two crossed clumps and seven leaf cards
  const lehti = (() => {
    const r = satunnainen(97), T = new Rakentaja(false), L = new Rakentaja(true), savy = vari('#9cbb5e');
    T.putki([[0, 0, 0], [0.06, 2.4, 0.03], [0, 4.6, 0]], 0.15, 0.05, (t, k) => (k === 0 ? KUORI : vari('#bdb9ab')), 3);
    T.pallo([0, 5.6, 0], [0.8, 1.25, 0.8], kerro(savy, 0.1));
    for (let i = 0; i < 2; i++) {   // two crossed upright clumps keep the outline solid from every side
      const a = i / 2 * Math.PI + 0.7, cx = Math.cos(a), cz = Math.sin(a);
      L.kortti([cx * 0.15, 5.7, cz * 0.15], [cx, 0, cz], [0, 1, 0], 4.3, 5.4, 0, kerro(savy, 0.7 + r() * 0.15), norm([-cz * 0.5, 0.8, cx * 0.5]), 0.5);
    }
    latvus(L, r, [{ c: [0, 5.4, 0], r: [1.8, 2.1, 1.8], paino: 2 }, { c: [0.4, 7.0, 0.2], r: [1.2, 1.3, 1.2] }], 7, 2.8, savy);
    return yhdista(T, L);
  })();
  // Lambert: far forests need no highlights, and every card is drawn over the ones behind it
  const mat = new THREE.MeshLambertMaterial({ name: 'Kasvi_metsa', vertexColors: true, map: kuva, alphaTest: 0.38, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  if (vMapUv.x < 0.0) sampledDiffuseColor = vec4(1.0);   // trunk and core: plain vertex colour
  else sampledDiffuseColor.a *= 1.0 + clamp(fwidth(vMapUv.x) * 512.0 - 1.0, 0.0, 8.0) * 0.5;   // keep the coverage far away
  diffuseColor *= sampledDiffuseColor;
#endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  #ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n  #endif');
  };
  mat.customProgramCacheKey = () => 'kasvi-metsa';
  return { geot: [kuusi, lehti], mat };
}
