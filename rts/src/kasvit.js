// Trees and bushes (käyttäjä 17.12.2026: "Trees look fucking insanely ugly"). The kit's faceted low-poly crowns are
// replaced at load time: a smooth tapered trunk with branches, and a crown of alpha-tested leaf cards whose normals point
// out of the crown, so the whole crown shades like one soft volume (lit top, dark underside) while the outline stays
// ragged and see-through. No downloads: the leaf and needle textures are painted on a canvas.
// Every species keeps its mesh name, origin and size, so tuho.js (falling, burning, charring) needs no changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// uYo: 1 at night (ymparisto.asetaYo): the light that leaks through the leaves is switched off, so crowns do not glow in the dark
export const KASVI = { uAika: { value: 0 }, uTuuli: { value: 1 }, uYo: { value: 0 } };

function satunnainen(siemen) {
  let s = siemen >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Atlas, 4 x 2 tiles of 256 px: 0 = clump of leaves, 1 = spray of needles fanning out from the bottom centre,
 * 2 = birch twigs hanging down from the top edge, 3 = pine needle tufts, 4 = a whole spruce and 5 = a whole pine,
 * 6 = a pine crown and 7 = a spruce seen from above (4 to 7 only for the far forests, ymparisto.js).
 */
const SARAKKEET = 4, RIVIT = 2;
function lehtikuva() {
  const K = 256, c = document.createElement('canvas'); c.width = K * SARAKKEET; c.height = K * RIVIT;
  const g = c.getContext('2d', { willReadFrequently: true }), r = satunnainen(7);
  // 0: a clump of small pointed leaves (about 10 to 20 cm on a 2 m card), with a paler midrib on the light ones
  const lehdet = [];
  for (let i = 0; i < 430; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.445 * K;
    lehdet.push({ x: K / 2 + Math.cos(a) * d, y: K / 2 + Math.sin(a) * d * 0.92, s: K * (0.022 + r() * 0.026), k: r() * 6.283, l: 34 + r() * 56, h: 76 + r() * 36, v: 22 + r() * 22 });
  }
  lehdet.sort((a, b) => a.l - b.l);   // dark leaves behind, light ones on top
  for (const o of lehdet) {
    g.save(); g.translate(o.x, o.y); g.rotate(o.k);
    g.fillStyle = `hsl(${o.h}, ${o.v}%, ${o.l}%)`;
    g.beginPath(); g.moveTo(-o.s, 0); g.quadraticCurveTo(-o.s * 0.1, -o.s * 1.05, o.s, 0); g.quadraticCurveTo(-o.s * 0.1, o.s * 1.05, -o.s, 0); g.fill();
    if (o.l > 62) { g.strokeStyle = `hsl(${o.h - 6}, ${o.v}%, ${o.l + 9}%)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-o.s * 0.8, 0); g.lineTo(o.s * 0.8, 0); g.stroke(); }
    g.restore();
  }
  // 1: needles: twigs fan out from the bottom centre, short strokes on both sides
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
  // 2: birch: thin dark twigs hang from the top edge, small leaves on both sides, a denser bunch where they start
  const lehti = (x, y, s, k, h, v, l) => { g.fillStyle = `hsl(${h}, ${v}%, ${l}%)`; g.save(); g.translate(x, y); g.rotate(k); g.beginPath(); g.ellipse(0, 0, s * 0.6, s, 0, 0, 6.283); g.fill(); g.restore(); };
  const bx = K * 2, raj = (v, a, b) => Math.min(b, Math.max(a, v));
  for (let i = 0; i < 26; i++) lehti(bx + K * (0.1 + 0.8 * r()), K * (0.03 + 0.2 * r() * r()), K * (0.03 + r() * 0.018), r() * 6.283, 74 + r() * 26, 28 + r() * 18, 36 + r() * 30);
  for (let i = 0; i < 10; i++) {
    const sx = bx + K * (0.12 + 0.76 * (i + r() * 0.8) / 10), L = K * (0.32 + r() * 0.65), hei = (r() - 0.5) * K * 0.3;
    g.strokeStyle = 'hsl(24, 26%, 22%)'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(sx, 3); g.quadraticCurveTo(sx + hei * 0.3, L * 0.5, sx + hei, L); g.stroke();
    for (let t = 0.03; t < 1; t += 0.04) {
      const px = sx + 0.6 * hei * t * (1 - t) + hei * t * t, py = 3 + (L - 3) * t;
      for (const s of [-1, 1]) {
        if (r() < 0.12 + 0.3 * t) continue;
        const ls = K * (0.024 + r() * 0.024);
        lehti(raj(px + s * ls * (0.5 + r() * 1.3), bx + ls + 3, bx + K - ls - 3), Math.min(K - ls - 3, py + ls * (r() * 1.4)), ls, -s * (0.2 + r() * 1.0), 70 + r() * 28, 30 + r() * 22, 40 + r() * 40);
      }
    }
  }
  // 3: pine: bursts of long needles around short twigs
  const tupsu = (cx, cy, pit, n, xa, xb, ya, yb, vaalea = 0) => {
    for (let j = 0; j < n; j++) {
      const k = r() * 6.283, len = pit * (0.6 + r() * 0.5);
      g.strokeStyle = `hsl(${86 + r() * 36}, ${16 + r() * 18}%, ${24 + vaalea + r() * 38}%)`; g.lineWidth = 2 + r() * 1.3;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(raj(cx + Math.cos(k) * len, xa, xb), raj(cy + Math.sin(k) * len, ya, yb)); g.stroke();
    }
  };
  const px0 = K * 3;
  for (let i = 0; i < 13; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.33 * K, cx = px0 + K / 2 + Math.cos(a) * d, cy = K / 2 + Math.sin(a) * d * 0.9;
    g.strokeStyle = 'hsl(24, 30%, 28%)'; g.lineWidth = 3; g.beginPath(); g.moveTo(px0 + K / 2, K / 2); g.lineTo(cx, cy); g.stroke();
    tupsu(cx, cy, K * 0.15, 34, px0 + 3, px0 + K - 3, 3, K - 3, i > 8 ? 12 : 0);
  }
  // 4: a whole spruce (second row): tiers of drooping fronds, dark inside, lighter on the upper side of every tier
  {
    const cx = K * 0.5, ya = K + 4, yb = K * 2 - 3;
    g.strokeStyle = 'hsl(25, 25%, 22%)'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, yb); g.lineTo(cx, yb - K * 0.12); g.stroke();
    for (let y = ya + 6; y < yb - 8; y += 5) {
      const t = (y - ya) / (yb - ya), w = K * 0.36 * Math.pow(t, 0.8) + 3, porras = 0.75 + 0.25 * Math.abs(Math.sin(t * 34));
      for (let j = 0; j < 7; j++) {
        const u = r() * 2 - 1, x = cx + u * w * porras, pit = 7 + w * 0.3 * (0.6 + r() * 0.5), k = (u > 0 ? 1 : -1) * (0.35 + 0.5 * Math.abs(u)) + (r() - 0.5) * 0.3;
        g.fillStyle = `hsl(${118 + r() * 26}, ${24 + r() * 14}%, ${14 + 20 * r() + 10 * (1 - Math.abs(u))}%)`;
        g.save(); g.translate(raj(x, 4 + pit, K - 4 - pit), Math.min(yb - 4, y)); g.rotate(k); g.beginPath(); g.ellipse(0, 0, pit, 3.6, 0, 0, 6.283); g.fill(); g.restore();
      }
    }
  }
  // 5: a whole pine: bare reddish trunk, a flat irregular crown of dark needle pads. Every limb leaves the trunk a little
  // below its pad and rises into it (limbs fanning out of one point and a level dead stub read as a palm or a T-shaped
  // power pole), and every pad is a dark mass first, tufts on top, so the crown is a cloud and not a burst of stars.
  {
    const ox = K, cx = ox + K * 0.5, ya = K + 4, yb = K * 2 - 3;
    const viiva = (x1, y1, x2, y2, lev, vari) => { g.strokeStyle = vari; g.lineWidth = lev; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    viiva(cx - 2, yb, cx + 3, ya + K * 0.62, 8, 'hsl(22, 20%, 30%)'); viiva(cx + 3, ya + K * 0.62, cx + 8, ya + K * 0.2, 6, 'hsl(20, 46%, 40%)');
    const tup = [[0.08, 0.13, 0.2], [-0.2, 0.25, 0.17], [0.27, 0.27, 0.16], [-0.05, 0.3, 0.15], [0.16, 0.38, 0.13], [-0.27, 0.4, 0.11]];
    for (const [dx, dy] of tup) viiva(cx + 4, ya + (dy + 0.1) * K, cx + dx * K, ya + dy * K, 2.2, 'hsl(20, 34%, 30%)');
    g.fillStyle = 'hsl(100, 18%, 15%)';
    for (const [dx, dy, s] of tup) { g.beginPath(); g.ellipse(cx + dx * K, ya + dy * K, s * K * 1.0, s * K * 0.5, 0, 0, 6.283); g.fill(); }
    for (const [dx, dy, s] of tup) for (let i = 0; i < 13; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * s * K * 0.9;
      tupsu(cx + dx * K + Math.cos(a) * d, ya + dy * K + Math.sin(a) * d * 0.5, K * 0.065, 16, ox + 3, ox + K - 3, ya, yb, Math.sin(a) < 0 ? -10 : -18);
    }
  }
  // 6: a pine crown from above (the lying cards of the far pines): dark needle masses, tufts on top, lighter on the sun side
  {
    const ox = K * 2, oy = K, cx = ox + K / 2, cy = oy + K / 2;
    for (let i = 0; i < 9; i++) {   // masses spread round the centre (random angles left lone tufts on one side)
      const a = (i + r() * 0.7) / 9 * 6.283, d = (i ? 0.1 + r() * 0.12 : 0) * K;
      g.fillStyle = `hsl(${100 + r() * 20}, 20%, ${13 + r() * 6}%)`;
      g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, K * (0.1 + r() * 0.1), 0, 6.283); g.fill();
    }
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 0.33 * K, y = cy + Math.sin(a) * d;
      tupsu(cx + Math.cos(a) * d, y, K * 0.075, 18, ox + 3, ox + K - 3, oy + 3, oy + K - 3, y < cy ? 8 : -6);
    }
  }
  // 7: a spruce from above: rings of sprays fanning out from the top, the long lower ones darkest, a dark tip in the middle
  {
    const ox = K * 3, oy = K, cx = ox + K / 2, cy = oy + K / 2;
    for (const [n, len, l0] of [[16, 0.46, 12], [12, 0.32, 18], [8, 0.18, 24]]) {
      const a0 = r() * 6.283;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i + (r() - 0.5) * 0.4) / n * 6.283, L = len * K * (0.9 + r() * 0.1);
        g.fillStyle = `hsl(${122 + r() * 22}, ${26 + r() * 12}%, ${l0 + r() * 12}%)`;
        g.beginPath(); g.ellipse(cx + Math.cos(a) * L / 2, cy + Math.sin(a) * L / 2, L / 2, K * 0.045, a, 0, 6.283); g.fill();
      }
    }
    g.fillStyle = 'hsl(128, 26%, 12%)'; g.beginPath(); g.arc(cx, cy, K * 0.06, 0, 6.283); g.fill();
  }
  // the canvas is premultiplied: empty pixels are black and would leave a dark fringe -> give them the mean leaf colour.
  // The dark whole-tree tiles of the second row (far forests only) take their own mean colour: the pale leaf colour made
  // a light rim and a light midrib on the far spruces once the picture was mipmapped
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, W = c.width, VAALEA = [150, 165, 120], tayte = [];
  for (let s = 0; s < SARAKKEET; s++) {
    let n = 0; const m = [0, 0, 0];
    for (let y = K; y < 2 * K; y += 2) for (let x = s * K; x < (s + 1) * K; x += 2) { const i = (y * W + x) * 4; if (p[i + 3] > 110) { m[0] += p[i]; m[1] += p[i + 1]; m[2] += p[i + 2]; n++; } }
    tayte.push(n ? m.map((v) => v / n) : VAALEA);
  }
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 250) {
      const a = p[i + 3] / 255, j = i >> 2, f = j < W * K ? VAALEA : tayte[Math.floor((j % W) / K)];
      p[i] = p[i] * a + f[0] * (1 - a); p[i + 1] = p[i + 1] * a + f[1] * (1 - a); p[i + 2] = p[i + 2] * a + f[2] * (1 - a);
    }
    p[i + 3] = p[i + 3] > 110 ? 255 : 0;
  }
  const t = new THREE.DataTexture(new Uint8Array(p.buffer), c.width, c.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

class Rakentaja {
  constructor(lehva) { this.lehva = lehva; this.pos = []; this.nor = []; this.col = []; this.uv = []; this.heilu = []; this.kuori = []; this.idx = []; }
  /** One card: centre c, axes u and v (unit), width w, height h, atlas tile, colour, smooth normal, sway weight (alaHeilu = factor at the picture's bottom edge). */
  kortti(c, u, v, w, h, laatta, vari, n, heilu, alaHeilu = 0.75) {
    const i0 = this.pos.length / 3, sar = laatta % SARAKKEET, rivi = Math.floor(laatta / SARAKKEET);
    const u0 = (sar + 0.016) / SARAKKEET, u1 = (sar + 0.984) / SARAKKEET, v0 = (rivi + 0.012) / RIVIT, v1 = (rivi + 0.988) / RIVIT;
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      this.pos.push(c[0] + u[0] * a * w + v[0] * b * h, c[1] + u[1] * a * w + v[1] * b * h, c[2] + u[2] * a * w + v[2] * b * h);
      this.nor.push(n[0], n[1], n[2]); this.col.push(vari[0], vari[1], vari[2]);
      this.uv.push(a < 0 ? u0 : u1, b < 0 ? v1 : v0);   // the texture's rows run top-down: the picture's bottom is at b < 0
      this.heilu.push(heilu * (b < 0 ? alaHeilu : 1));
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /**
   * Tapered tube along a polyline (smooth normals), radius r0 -> r1 by length along it. vari(t) -> colour at 0..1.
   * kuori = bark pattern of the trunk shader (0 plain, 1 birch, 2 pine, 3 none); juuri = flare with root bumps at the ground.
   */
  putki(pisteet, r0, r1, vari, sivut = 7, { kuori = 0, juuri = false } = {}) {
    const i0 = this.pos.length / 3, n = pisteet.length, matka = [0];
    for (let k = 1; k < n; k++) matka.push(matka[k - 1] + Math.hypot(pisteet[k][0] - pisteet[k - 1][0], pisteet[k][1] - pisteet[k - 1][1], pisteet[k][2] - pisteet[k - 1][2]));
    for (let k = 0; k < n; k++) {
      const p = pisteet[k], t = matka[k] / (matka[n - 1] || 1), c = vari(t, k);
      let r = r0 + (r1 - r0) * t;
      const a = pisteet[Math.max(0, k - 1)], b = pisteet[Math.min(n - 1, k + 1)];
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const e1 = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
      const levea = juuri ? Math.exp(-Math.max(0, p[1] + 0.15) * 3.4) : 0;   // 1 at the ground, gone at about 1 m
      for (let s = 0; s < sivut; s++) {
        const q = s / sivut * 6.283, cx = Math.cos(q), sx = Math.sin(q);
        const nx = e1.x * cx + e2.x * sx, ny = e1.y * cx + e2.y * sx, nz = e1.z * cx + e2.z * sx;
        const rr = r * (1 + levea * (0.75 + 0.55 * Math.max(0, Math.sin(q * 3 + r0 * 40))));
        this.pos.push(p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr); this.nor.push(nx, ny + levea * 0.5, nz); this.col.push(c[0], c[1], c[2]);
        if (this.lehva) { this.uv.push(0, 0); this.heilu.push(0); } else this.kuori.push(kuori, t);
      }
    }
    for (let k = 0; k < n - 1; k++) for (let s = 0; s < sivut; s++) {
      const a = i0 + k * sivut + s, b = i0 + k * sivut + (s + 1) % sivut, c = a + sivut, d = b + sivut;
      this.idx.push(a, c, b, b, c, d);
    }
  }
  /** A dark leafy core (smooth ellipsoid) for the far forest trees: keeps the crown solid from every side. */
  pallo(c, r, vari) {
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, i0 = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.85 + 0.3 * Math.abs(Math.sin(x * 5.1 + y * 3.7 + z * 4.3)), v = 0.75 + 0.5 * (y * 0.5 + 0.5);
      this.pos.push(c[0] + x * r[0] * k, c[1] + y * r[1] * k, c[2] + z * r[2] * k); this.nor.push(x, y, z); this.col.push(vari[0] * v, vari[1] * v, vari[2] * v);
      if (!this.lehva) this.kuori.push(3, 0);
      this.idx.push(i0 + i);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.lehva) { g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('heilu', new THREE.Float32BufferAttribute(this.heilu, 1)); }
    else g.setAttribute('kuori', new THREE.Float32BufferAttribute(this.kuori, 2));
    g.setIndex(this.idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const vari = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const kerro = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const sekoita = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const risti = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const raja01 = (x) => Math.min(1, Math.max(0, x));
/** The first points of a trunk: a ring under the ground and two close above it, so the root flare has geometry. */
const tyvi = (x = 0, z = 0) => [[x, -0.15, z], [x, 0.12, z], [x, 0.55, z]];

/**
 * Crown of leaf cards on a set of ellipsoid lobes [{c, r, paino}]. A third of the cards sit deeper in, and the first
 * lobes get a handful of dark cards around their centre (ydin), so the gaps between the outer cards show shaded
 * leaves instead of the sky or a smooth blob.
 */
function latvus(L, r, lohkot, lkm, koko, savy, laatta = 0, { ydin = 0, syvia = 0.3, maa = 0.05 } = {}) {
  for (const o of lohkot.slice(0, ydin)) for (let i = 0; i < 7; i++) {
    const d = norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]), e = 0.1 + r() * 0.3, s = koko * (1.0 + r() * 0.4);
    const n = norm([d[0] + r() - 0.5, d[1] + r() - 0.1, d[2] + r() - 0.5]), u = norm(risti(n, norm([r() - 0.5, r() - 0.5, r() - 0.5]))), v = risti(n, u);
    L.kortti([o.c[0] + d[0] * o.r[0] * e, o.c[1] + d[1] * o.r[1] * e, o.c[2] + d[2] * o.r[2] * e], u, v, s, s, laatta, kerro(savy, 0.46 + r() * 0.14), norm([d[0] * 0.5, 0.8, d[2] * 0.5]), 0.3);
  }
  let y0 = 1e9, y1 = -1e9, summa = 0;
  const kc = [0, 0, 0];
  for (const o of lohkot) { y0 = Math.min(y0, o.c[1] - o.r[1]); y1 = Math.max(y1, o.c[1] + o.r[1]); summa += o.paino ?? 1; for (let k = 0; k < 3; k++) kc[k] += o.c[k] * (o.paino ?? 1); }
  for (let k = 0; k < 3; k++) kc[k] /= summa;
  for (let i = 0; i < lkm; i++) {
    let w = r() * summa, o = lohkot[0];
    for (const q of lohkot) { w -= q.paino ?? 1; if (w <= 0) { o = q; break; } }
    const d = norm([r() * 2 - 1, r() * 2 - 0.85, r() * 2 - 1]);
    const syva = r() < syvia ? 0.4 + r() * 0.3 : 0.74 + r() * 0.3;   // some deeper in: fill the holes between the outer cards
    const s = koko * (0.75 + r() * 0.55);
    const p = [o.c[0] + d[0] * o.r[0] * syva, o.c[1] + d[1] * o.r[1] * syva, o.c[2] + d[2] * o.r[2] * syva];
    p[1] = Math.max(p[1], maa + s * 0.35);
    const n = norm([d[0] + (r() - 0.5) * 1.5, d[1] + (r() - 0.5) * 1.5, d[2] + (r() - 0.5) * 1.5]);   // loosely tangent: a crown of evenly tangent cards shows a rim of edge-on ones
    const u = norm(risti(n, norm([r() - 0.5, r() - 0.5, r() - 0.5]))), v = risti(n, u);
    const ulos = norm([p[0] - kc[0], (p[1] - kc[1]) * 0.8, p[2] - kc[2]]);
    const sn = norm([ulos[0] * 0.75 + d[0] * 0.25, ulos[1] * 0.75 + d[1] * 0.25 + 0.3, ulos[2] * 0.75 + d[2] * 0.25]);
    const kork = (p[1] - y0) / Math.max(0.01, y1 - y0);
    const valo = (0.55 + 0.45 * kork) * (0.66 + 0.34 * Math.min(1, syva)) * (0.88 + r() * 0.24);
    // the top of the crown is a little warmer and yellower (young leaves in the sun), the inside cooler
    L.kortti(p, u, v, s, s, laatta, [savy[0] * valo * (0.92 + 0.14 * kork + r() * 0.1), savy[1] * valo, savy[2] * valo * (1.02 - 0.2 * kork + r() * 0.16)], sn, 0.35 + 0.65 * kork);
  }
}

/** Birch: curtains of thin twigs hanging from the outer edge of the lobes. */
function riippuvat(L, r, lohkot, lkm, savy) {
  for (let i = 0; i < lkm; i++) {
    const o = lohkot[1 + Math.floor(r() * (lohkot.length - 1))], a = r() * 6.283, cx = Math.cos(a), cz = Math.sin(a), e = 0.55 + r() * 0.4;
    const yla = [o.c[0] + cx * o.r[0] * e, o.c[1] + o.r[1] * (0.1 - r() * 0.45), o.c[2] + cz * o.r[2] * e];
    const h = Math.min(yla[1] - 1.7, 1.3 + r() * 1.5), w = 0.85 + r() * 0.55, k = a + 1.571 + (r() - 0.5) * 1.8;
    const v = norm([-cx * (0.1 + r() * 0.25), 1, -cz * (0.1 + r() * 0.25)]);   // the tips swing out from the crown
    L.kortti([yla[0] - v[0] * h / 2, yla[1] - h / 2, yla[2] - v[2] * h / 2], [Math.cos(k), 0, Math.sin(k)], v, w, h, 2, kerro(savy, 0.72 + r() * 0.3), norm([cx, 0.45, cz]), 0.45, 2.6);
  }
}

/** Pine: flat tufts of needles on the ends of the limbs, lying cards for the view from above and below, a few upright ones for the side. */
function tupsut(L, r, lohkot, savy) {
  for (const o of lohkot) {
    const lkm = Math.round(12 * (o.paino ?? 1));
    for (let i = 0; i < lkm; i++) {
      const a = r() * 6.283, cx = Math.cos(a), cz = Math.sin(a), reuna = i % 5 >= 3;   // two in five stand on the rim: the tuft is round from the side too
      const e = reuna ? 0.7 + r() * 0.3 : Math.sqrt(r()) * 0.8;
      const p = [o.c[0] + cx * o.r[0] * e, o.c[1] + (reuna ? (r() - 0.5) * o.r[1] : (r() - 0.3) * o.r[1] * 0.9 - e * e * o.r[1] * 0.4), o.c[2] + cz * o.r[2] * e];
      const n = reuna ? norm([cx + (r() - 0.5) * 0.6, 0.55, cz + (r() - 0.5) * 0.6]) : norm([cx * 0.35 * e + (r() - 0.5) * 0.5, 1, cz * 0.35 * e + (r() - 0.5) * 0.5]);
      const u = norm(risti(n, [Math.cos(a * 3.1), 0.2, Math.sin(a * 3.1)])), v = risti(n, u), s = 1.5 + r() * 0.7;
      L.kortti(p, u, v, s, s, 3, kerro(savy, (reuna ? 0.66 : 0.78) + r() * 0.32), norm([cx * 0.55 * e, 0.8, cz * 0.55 * e]), 0.8);
    }
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * 3.1416 + r(), cx = Math.cos(a), cz = Math.sin(a);
      L.kortti([o.c[0], o.c[1], o.c[2]], [cx, 0, cz], [0, 1, 0], o.r[0] * 2.1, o.r[1] * 2.5, 3, kerro(savy, 0.62 + r() * 0.2), norm([-cz * 0.5, 0.75, cx * 0.5]), 0.7);
    }
  }
}

/**
 * Spruce: tiers of drooping sprays that lie on the cone like shingles, down to the ground. Every tier covers the roots of
 * the one below, so from eye level the tree is a closed dark cone with a ragged outline (cards that stuck straight out
 * made deep gaps, and the ambient occlusion pass turned the whole tree black).
 */
function kuusenOksat(L, r, H, R, savy) {
  let y = 0.3;
  while (true) {
    const t = y / H, sade = R * Math.pow(1 - t, 0.9) + 0.2;
    if (sade < 0.62) break;
    const lask = 1.75 + r() * 0.2 - t * 0.55, kosini = 1 / Math.hypot(1, lask);
    const pit = Math.max(0.8, Math.min(2.2, sade * 0.9, (sade - 0.05) / kosini)), lev = pit * 1.08;
    const n = Math.max(5, Math.ceil(6.283 * sade / (lev * 0.7))), a0 = r() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + (r() - 0.5) * 0.5) / n * 6.283, cx = Math.cos(a), cz = Math.sin(a);
      const d = norm([cx, -(lask + (r() - 0.5) * 0.2), cz]), sk = sade * (0.93 + r() * 0.16), p = pit * (0.9 + r() * 0.2);
      const karki = [cx * sk, Math.max(0.07, y - 0.22 - r() * 0.25), cz * sk];
      const valo = (0.72 + 0.3 * t) * (0.86 + r() * 0.26);
      L.kortti([karki[0] - d[0] * p / 2, karki[1] - d[1] * p / 2, karki[2] - d[2] * p / 2], [-cz, 0, cx], d, lev * (0.9 + r() * 0.25), p, 1, kerro(savy, valo), norm([cx * 0.8, 0.55, cz * 0.8]), 0.15 + 0.5 * t);
    }
    y += pit * 0.42;
  }
  for (let i = 0; i < 3; i++) {   // the top shoot
    const a = i / 3 * Math.PI + r(), h = H - y + 0.9;
    L.kortti([0, H - h / 2, 0], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], 1.15, h, 1, kerro(savy, 1.0), norm([Math.cos(a + 1.57) * 0.7, 0.7, Math.sin(a + 1.57) * 0.7]), 1);
  }
  return y;
}

const KUORI = vari('#5d4f42'), KUORI_VAALEA = vari('#77685a');

function rakenna(nimi) {
  const r = satunnainen(nimi.length * 131 + nimi.charCodeAt(4) * 7), T = new Rakentaja(false), L = new Rakentaja(true);
  const oksa = (alku, loppu, r0, c = KUORI, kuori = 0, nousu = 0.25) => {
    const keski = [(alku[0] + loppu[0]) / 2 + (r() - 0.5) * 0.3, (alku[1] + loppu[1]) / 2 + nousu, (alku[2] + loppu[2]) / 2 + (r() - 0.5) * 0.3];
    T.putki([alku, keski, loppu], r0, r0 * 0.3, () => c, 4, { kuori });
  };
  if (nimi === 'SM_koivu') {
    // silver birch: white trunk with black marks (trunk shader), dark ascending branches, a narrow airy crown and hanging twigs
    const tumma = vari('#2f2a26'), valk = vari('#e6e2d6'), savy = vari('#a6c65e');
    const rx = (y) => Math.sin(y * 0.66) * 0.09, rz = (y) => Math.cos(y * 0.85) * 0.07 - 0.07;
    const runko = tyvi(rx(0), rz(0)); for (const y of [1.6, 3.4, 5.2, 6.9, 8.4, 9.6, 10.4]) runko.push([rx(y), y, rz(y)]);
    T.putki(runko, 0.19, 0.03, (t) => sekoita(valk, tumma, raja01((t - 0.7) / 0.22)), 7, { kuori: 1, juuri: true });
    const lohkot = [{ c: [rx(9.3), 9.3, rz(9.3)], r: [1.0, 1.5, 1.0] }, { c: [rx(7.5), 7.5, rz(7.5)], r: [1.3, 1.4, 1.3], paino: 1.2 }];
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4 + r() * 0.8, y = 4.2 + k * 0.72 + r() * 0.3, ulos = 1.25 + r() * 0.55 - k * 0.06;
      const loppu = [rx(y) + Math.cos(a) * ulos, y + 1.5 + r() * 0.4, rz(y) + Math.sin(a) * ulos];
      oksa([rx(y), y, rz(y)], loppu, 0.06, tumma, 0, 0.05);
      lohkot.push({ c: loppu, r: [1.2 + r() * 0.25, 0.95 + r() * 0.2, 1.2 + r() * 0.25] });
    }
    latvus(L, r, lohkot, 74, 1.4, savy, 0, { syvia: 0.2 });
    riippuvat(L, r, lohkot, 30, vari('#a0c258'));
  } else if (nimi === 'SM_lehtipuu') {
    // maple / linden: a short thick trunk that forks into limbs, a round dense crown
    const runko = [...tyvi(), [0.05, 1.6, 0.03], [-0.04, 3.2, 0.06], [0.05, 4.7, -0.02]];
    T.putki(runko, 0.32, 0.2, (t) => kerro(KUORI, 0.9 + 0.2 * t), 7, { juuri: true });
    const lohkot = [{ c: [0, 7.4, 0], r: [3.0, 2.7, 3.0], paino: 2.2 }, { c: [0.2, 9.0, -0.1], r: [2.5, 1.8, 2.5], paino: 1.2 }];
    oksa([0.05, 4.6, -0.02], [0.1, 8.2, 0], 0.17, KUORI, 0, 0);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.257 + 0.4 + r() * 0.4, o = { c: [Math.cos(a) * 2.6, 5.7 + r() * 1.2, Math.sin(a) * 2.5], r: [2.05, 1.75, 2.05] };
      lohkot.splice(2 + k, 0, o); oksa([0, 3.3 + k * 0.3, 0], [o.c[0] * 0.8, o.c[1] - 0.2, o.c[2] * 0.8], 0.12);
    }
    latvus(L, r, lohkot, 150, 2.15, vari('#7ea24b'), 0, { ydin: 5 });
  } else if (nimi === 'SM_pikkupuu') {
    T.putki([...tyvi(), [0.03, 1.2, 0.02], [0, 2.5, 0]], 0.08, 0.03, () => KUORI_VAALEA, 6, { juuri: true });
    oksa([0.02, 1.7, 0.01], [0.45, 2.5, 0.3], 0.025, KUORI_VAALEA); oksa([0.02, 1.9, 0.01], [-0.4, 2.7, -0.25], 0.025, KUORI_VAALEA);
    latvus(L, r, [{ c: [0, 2.95, 0], r: [1.15, 1.2, 1.15], paino: 1.6 }, { c: [0.35, 2.4, 0.25], r: [0.9, 0.8, 0.9] }, { c: [-0.35, 2.6, -0.2], r: [0.85, 0.8, 0.85] }], 32, 1.05, vari('#98b855'), 0, { ydin: 1 });
  } else if (nimi === 'SM_kuusi' || nimi === 'SM_kuusi_kapea') {
    const H = nimi === 'SM_kuusi' ? 10.4 : 12.2, R = nimi === 'SM_kuusi' ? 2.5 : 1.75, savy = vari('#5f8d67');
    T.putki([...tyvi(), [0, H - 0.6, 0]], 0.2, 0.03, () => KUORI, 5, { juuri: true });
    const yla = kuusenOksat(L, r, H, R, savy);
    T.putki([[0, 0.35, 0], [0, yla * 0.5, 0], [0, yla, 0]], R * 0.56, 0.12, (t) => kerro(savy, 0.32 + 0.12 * t), 6, { kuori: 3 });   // dark green core behind the sprays (black showed through)
  } else if (nimi === 'SM_manty') {
    // Scots pine: tall bare trunk, grey-brown plates below and orange-red bark above, a flat irregular crown of tufts on crooked limbs
    const ala = vari('#6b5f54'), yla = vari('#a56a44'), savy = vari('#688a60');
    const rx = (y) => 0.035 * y + Math.sin(y * 0.5) * 0.06, rz = (y) => 0.012 * y + Math.cos(y * 0.4) * 0.05 - 0.05;
    const runko = tyvi(rx(0), rz(0)); for (const y of [2.6, 5.4, 8.0, 9.8, 11.0]) runko.push([rx(y), y, rz(y)]);
    T.putki(runko, 0.25, 0.07, (t) => sekoita(ala, yla, raja01((t - 0.42) / 0.25)), 7, { kuori: 2, juuri: true });
    const lohkot = [{ c: [rx(11) + 0.15, 11.4, rz(11)], r: [1.9, 1.0, 1.8], paino: 1.6 }];
    for (let k = 0; k < 4; k++) {
      const a = k * 1.65 + 0.5 + r() * 0.6, ulos = 1.15 + r() * 0.7, y = 9.6 + r() * 1.1 - (k === 3 ? 1.0 : 0);
      const o = { c: [rx(y) + Math.cos(a) * ulos, y + 0.45, rz(y) + Math.sin(a) * ulos], r: [1.45 + r() * 0.35, 0.85, 1.4 + r() * 0.35] };
      lohkot.push(o);
      const y0 = y - 1.0 - r() * 0.5;   // the limb leaves the trunk almost level, then turns up into the tuft
      T.putki([[rx(y0), y0, rz(y0)], [rx(y0) + Math.cos(a) * ulos * 0.6, y0 + 0.2, rz(y0) + Math.sin(a) * ulos * 0.6], [o.c[0], o.c[1] - 0.5, o.c[2]], [o.c[0], o.c[1] + 0.1, o.c[2]]], 0.085, 0.025, () => yla, 4, { kuori: 2 });
    }
    oksa([rx(6.4), 6.4, rz(6.4)], [rx(6.4) + 0.85, 6.7, rz(6.4) - 0.5], 0.035, ala, 0, 0.05);   // dead lower branches
    oksa([rx(7.6), 7.6, rz(7.6)], [rx(7.6) - 0.6, 7.75, rz(7.6) + 0.55], 0.03, ala, 0, 0.05);
    tupsut(L, r, lohkot, savy);
  } else {
    const pensas = { SM_paju: [1.2, 3.0, 24, 1.25, '#9fb07a'], SM_pensas: [1.1, 1.6, 20, 0.95, '#84a54c'], SM_pensas_iso: [1.35, 2.5, 26, 1.25, '#7b9c48'] }[nimi];
    if (!pensas) return null;
    const [R, H, lkm, koko, hex] = pensas, savy = vari(hex);
    for (let k = 0; k < 4; k++) { const a = k * 1.6 + r(); T.putki([[0, 0, 0], [Math.cos(a) * R * 0.5, H * 0.6, Math.sin(a) * R * 0.5]], 0.03, 0.01, () => KUORI, 3); }
    latvus(L, r, [{ c: [0, H * 0.5, 0], r: [R, H * 0.52, R * 0.9], paino: 2 }, { c: [R * 0.3, H * 0.3, -R * 0.2], r: [R * 0.8, H * 0.3, R * 0.8] }, { c: [-R * 0.3, H * 0.28, R * 0.3], r: [R * 0.75, H * 0.3, R * 0.75] }], lkm, koko, savy, 0, { ydin: 1 });
    for (let i = 0; i < 6; i++) {   // a skirt down to the ground, so the bush does not float
      const a = i / 6 * 6.283 + r(), cx = Math.cos(a), cz = Math.sin(a), h = H * 0.5;
      L.kortti([cx * R * 0.72, h / 2, cz * R * 0.72], [-cz, 0, cx], [0, 1, 0], R * 1.2, h, 0, kerro(savy, 0.55 + r() * 0.15), norm([cx, 0.5, cz]), 0.25, 0);
    }
  }
  return { runko: T.geo(), lehva: L.geo() };
}

// Light through the crown (käyttäjä 17.12.: "korjaa latvusten alapinta"). A leaf card only got the sun on faces turned
// towards it and the dark ground colour of the hemisphere light from below, so the underside and the shadow side of a
// crown were nearly black from eye level. Real leaves are thin: the sun shines through them (strongest when you look
// towards the sun through the crown), and the inside of a crown is lit by green light bounced between the leaves.
// Both terms scale with the real light colours and are switched off at night (uKasviYo).
// The shadow lookup uses a depth bias of about 7 m: it skips the crown's own shadow but keeps the shadows of buildings.
const LAPIVALO = `
  {
    float _paiva = 1.0 - 0.92 * uKasviYo;
    vec3 _alb = material.diffuseColor * RECIPROCAL_PI;
    #if NUM_DIR_LIGHTS > 0
    vec3 _L = directionalLights[ 0 ].direction;
    float _pois = saturate( 0.6 - 0.7 * dot( geometryNormal, _L ) );       // faces turned away from the sun
    if ( _pois > 0.02 ) {
      float _varjo = 1.0;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow _ks = directionalLightShadows[ 0 ];
      #if defined( SHADOWMAP_TYPE_PCF )
      // one hardware-filtered tap is enough for this soft term (getShadow takes five)
      vec4 _sc = vDirectionalShadowCoord[ 0 ]; _sc.xyz /= _sc.w;
      #ifdef USE_REVERSED_DEPTH_BUFFER
      _sc.z -= _ks.shadowBias - 0.008;
      #else
      _sc.z += _ks.shadowBias - 0.008;
      #endif
      if ( receiveShadow && _sc.x >= 0.0 && _sc.x <= 1.0 && _sc.y >= 0.0 && _sc.y <= 1.0 && _sc.z <= 1.0 ) _varjo = mix( 1.0, texture( directionalShadowMap[ 0 ], _sc.xyz ), _ks.shadowIntensity );
      #else
      _varjo = receiveShadow ? getShadow( directionalShadowMap[ 0 ], _ks.shadowMapSize, _ks.shadowIntensity, _ks.shadowBias - 0.008, _ks.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
      #endif
      #endif
      float _taka = pow( saturate( dot( geometryViewDir, - _L ) ), 2.0 );   // looking towards the sun through the leaves
      reflectedLight.directDiffuse += directionalLights[ 0 ].color * _alb * vec3( 0.95, 1.0, 0.42 ) * ( KASVI_LAPI + KASVI_TAKA * _taka ) * _pois * _varjo * _paiva;
    }
    #endif
    #if NUM_HEMI_LIGHTS > 0
    // spruce sprays (tile 1, only the spruce uses it) get more of it: in a building's shadow only this light is left, and
    // the dense cone of sprays (dark texture times dark vertex colour, ambient occlusion on top) read as a black hole
    float _havu = step( 0.25, vMapUv.x ) * step( vMapUv.x, 0.5 ) * step( vMapUv.y, 0.5 );
    float _alas = max( 0.3 + 0.7 * saturate( 0.62 - 0.6 * inverseTransformDirection( geometryNormal, viewMatrix ).y ), 0.6 * _havu );   // least on top, most underneath
    reflectedLight.indirectDiffuse += hemisphereLights[ 0 ].skyColor * _alb * vec3( 0.85, 1.0, 0.6 ) * KASVI_AMB * ( 1.0 + 2.2 * _havu ) * _alas * _paiva;
    #endif
  }`.replace(/KASVI_LAPI/g, '0.30').replace(/KASVI_TAKA/g, '0.75').replace(/KASVI_AMB/g, '0.55');

let _mat = null;
function materiaalit() {
  if (_mat) return _mat;
  const kuva = lehtikuva();
  const runko = new THREE.MeshStandardMaterial({ name: 'Kasvi_runko', vertexColors: true, roughness: 0.95, metalness: 0 });
  // bark: birch marks, pine plates and plain furrows are drawn in the shader from the object-space position (the trunk
  // geometry only says which pattern, attribute kuori.x); the pattern fades out when it gets smaller than a pixel
  runko.onBeforeCompile = (sh) => {
    sh.uniforms.uKasviYo = KASVI.uYo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kuori; varying vec3 vKp; varying float vKuori;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vKp = position; vKuori = kuori.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vKp; varying float vKuori; uniform float uKasviYo;
float kHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kKoh(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kHash(i), kHash(i + vec2(1.0, 0.0)), f.x), mix(kHash(i + vec2(0.0, 1.0)), kHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float _lahi = 1.0 - smoothstep(0.04, 0.16, fwidth(vKp.y));
    float _ym = vKp.x * 7.0 + vKp.z * 5.0, _k = 1.0;
    if (vKuori < 0.5) _k = 0.74 + 0.5 * kKoh(vec2(_ym * 1.5, vKp.y * 2.2));
    else if (vKuori < 1.5) {
      float _iso = kKoh(vec2(vKp.x * 2.2 - vKp.z * 1.7, vKp.y * 1.3));
      float _merkki = smoothstep(0.57, 0.68, kKoh(vec2(_ym, vKp.y * 12.0))) * smoothstep(0.3, 0.55, _iso);
      float _tyvi = 1.0 - smoothstep(0.1, 1.15, vKp.y + _iso * 0.7);
      _k = mix(0.9 + 0.12 * _iso, 0.12, max(_merkki, _tyvi * 0.92));
    } else if (vKuori < 2.5) _k = (0.62 + 0.62 * kKoh(vec2(_ym * 1.3, vKp.y * 2.6))) * (0.9 + 0.2 * kKoh(vec2(_ym * 4.0, vKp.y * 9.0)));
    diffuseColor.rgb *= mix(vKuori > 0.5 && vKuori < 1.5 ? 0.8 : 1.0, _k, _lahi);
  }`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
  #if NUM_HEMI_LIGHTS > 0
  // under the crown the trunk is lit by light bounced off the leaves (day only)
  reflectedLight.indirectDiffuse += hemisphereLights[ 0 ].skyColor * material.diffuseColor * RECIPROCAL_PI * 0.55 * ( 1.0 - 0.92 * uKasviYo );
  #endif`);
  };
  runko.customProgramCacheKey = () => 'kasvi-runko';
  // alphaToCoverage: with MSAA (the scene targets have 4 samples) the leaf outlines are antialiased instead of stair-stepped
  const lehva = new THREE.MeshStandardMaterial({ name: 'Kasvi_lehva', vertexColors: true, map: kuva, alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  const heilunta = (sh) => {
    sh.uniforms.uKasviAika = KASVI.uAika; sh.uniforms.uKasviTuuli = KASVI.uTuuli;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float heilu; uniform float uKasviAika; uniform float uKasviTuuli; varying vec3 vKasvi;')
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
    // every tree its own shade: brightness, and a lean towards yellow or blue green
    float _h = fract(sin(dot(_ip, vec2(12.9898, 78.233))) * 43758.5453), _h2 = fract(_h * 91.7) - 0.5;
    vKasvi = (0.84 + 0.3 * _h) * vec3(1.0 + 0.26 * _h2, 1.0, 1.0 - 0.34 * _h2);
  }`);
  };
  lehva.onBeforeCompile = (sh) => {
    heilunta(sh);
    sh.uniforms.uKasviYo = KASVI.uYo;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vKasvi; uniform float uKasviYo;')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LAPIVALO)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vKasvi;
  {
    float kauko = clamp(fwidth(vMapUv.x) * 1024.0 - 1.0, 0.0, 8.0);   // texels per pixel - 1: 0 near, grows with distance
    // far away the mipmapped leaves thin out: keep the coverage. Not for the birch's hanging twigs (tile 2): that
    // picture is mostly empty, and the boost would turn the whole card into a solid rectangle
    float harva = step(0.5, vMapUv.x) * step(vMapUv.x, 0.75) * step(vMapUv.y, 0.5);
    diffuseColor.a *= 1.0 + kauko * 0.5 * (1.0 - harva);
    // a card seen edge-on smears its leaves into long streaks: fade it out (near only; far away it is a few pixels anyway)
    vec3 pintaN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float sivuttain = abs(dot(pintaN, normalize(vViewPosition)));
    diffuseColor.a *= mix(smoothstep(0.17, 0.5, sivuttain), 1.0, clamp(kauko * 0.5, 0.0, 1.0));
  }`)
      // cards are two-sided, but the crown shades as one volume: undo the back-face normal flip
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  #ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n  #endif');
  };
  lehva.customProgramCacheKey = () => 'kasvi-lehva2';
  // shadows: the leaf texture cuts the shadow too (and sways with the crown)
  const varjo = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: kuva, alphaTest: 0.38, side: THREE.DoubleSide });
  varjo.onBeforeCompile = (sh) => { heilunta(sh); sh.vertexShader = sh.vertexShader.replace('varying vec3 vKasvi;', 'vec3 vKasvi;'); };
  varjo.customProgramCacheKey = () => 'kasvi-varjo2';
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
 * Same pictures and colours as the trees of the map, but a handful of cards: 20 to 50 triangles a tree; trunk, dark core
 * and cards in ONE geometry and one material (trunk and core vertices are flagged with uv.x < 0 and skip the picture).
 * Spruce and pine are two crossed cards with a picture of the whole tree (atlas tiles 4 and 5) plus lying cards (6, 7) for the
 * view from above. Returns { geot: [spruce, broadleaf, pine], mat }.
 */
export function metsaPuut() {
  const kuva = materiaalit().lehva.map;
  const yhdista = (T, L) => {
    const t = T.geo(), l = L.geo(), n = t.attributes.position.count;
    t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
    t.deleteAttribute('kuori'); l.deleteAttribute('heilu');
    const g = mergeGeometries([t, l]);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  const ristikko = (L, r, H, lev, laatta, kirkkaus) => {
    for (let i = 0; i < 2; i++) {
      const a = i / 2 * Math.PI + 0.3, cx = Math.cos(a), cz = Math.sin(a), k = kirkkaus * (0.92 + r() * 0.16);
      L.kortti([0, H / 2, 0], [cx, 0, cz], [0, 1, 0], lev, H, laatta, [k, k, k], norm([-cz * 0.45, 0.85, cx * 0.45]), 0.5);
    }
  };
  // spruce: the picture of a whole spruce on two crossed cards, a dark cone inside, two skirts of lying sprays
  const kuusi = (() => {
    const r = satunnainen(41), T = new Rakentaja(false), L = new Rakentaja(true), H = 9.8, R = 2.35, savy = vari('#5a8562');
    T.putki([[0, 0.5, 0], [0, H - 1.6, 0]], R * 0.6, 0.08, (t) => kerro(savy, 0.2 + 0.12 * t), 5);
    ristikko(L, r, H, R * 2.75, 4, 1.25);
    for (const [y, n, k] of [[1.5, 4, 1.0], [4.4, 3, 0.66]]) {
      const a0 = r() * 6.283;
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), d = norm([cx, -0.7, cz]), pit = R * k * 1.25;
        L.kortti([d[0] * pit * 0.5, y + d[1] * pit * 0.5 + pit * 0.6, d[2] * pit * 0.5], [-cz, 0, cx], d, pit * 1.5, pit, 1, kerro(savy, (0.62 + 0.4 * (y / H)) * (0.9 + r() * 0.2)), norm([cx * 0.7, 0.65, cz * 0.7]), 0.4);
      }
    }
    // the spruce seen from above (tile 7): from the game camera the crossed cards are almost edge-on and read as flat leaves
    L.kortti([0, H * 0.2, 0], [1, 0, 0], [0, 0, 1], R * 2.0, R * 2.0, 7, kerro(savy, 0.85), [0, 1, 0], 0.3);
    return yhdista(T, L);
  })();
  // broadleaf (birch-like): pale trunk, one dark core, two crossed clumps and seven leaf cards
  const lehti = (() => {
    const r = satunnainen(97), T = new Rakentaja(false), L = new Rakentaja(true), savy = vari('#9cbb5e');
    T.putki([[0, 0, 0], [0.06, 2.4, 0.03], [0, 4.6, 0]], 0.15, 0.05, (t, k) => (k === 0 ? KUORI : vari('#cfcbbd')), 3);
    T.pallo([0, 5.6, 0], [0.7, 1.1, 0.7], kerro(savy, 0.28));   // small and dark: a pale smooth ball showed through the leaves
    for (let i = 0; i < 2; i++) {   // two crossed upright clumps keep the outline solid from every side
      const a = i / 2 * Math.PI + 0.7, cx = Math.cos(a), cz = Math.sin(a);
      L.kortti([cx * 0.15, 5.7, cz * 0.15], [cx, 0, cz], [0, 1, 0], 4.3, 5.4, 0, kerro(savy, 0.7 + r() * 0.15), norm([-cz * 0.5, 0.8, cx * 0.5]), 0.5);
    }
    latvus(L, r, [{ c: [0, 5.4, 0], r: [1.8, 2.1, 1.8], paino: 2 }, { c: [0.4, 7.0, 0.2], r: [1.2, 1.3, 1.2] }], 7, 2.8, savy);
    return yhdista(T, L);
  })();
  // pine: the picture of a whole pine on two crossed cards, three lying crown cards on top for the view from above
  // (tile 6, each turned its own way, so they do not repeat as one pale star)
  const manty = (() => {
    const r = satunnainen(59), T = new Rakentaja(false), L = new Rakentaja(true), H = 12.5, savy = vari('#688a60');
    T.putki([[0, 0, 0], [0.1, H * 0.55, 0.05]], 0.2, 0.12, (t) => sekoita(vari('#6e5d4e'), vari('#b8703d'), t), 5);
    ristikko(L, r, H, H * 0.95, 5, 1.0);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + r(), e = i === 0 ? 0 : 1.2, s = 3.6 + r() * 0.8, k = r() * 6.283;
      L.kortti([Math.cos(a) * e, H * (i === 0 ? 0.86 : 0.84 - 0.02 * i - r() * 0.02), Math.sin(a) * e], [Math.cos(k), 0, Math.sin(k)], [-Math.sin(k), 0, Math.cos(k)], s, s, 6, kerro(savy, 0.7 + r() * 0.15), [0, 1, 0], 0.5);
    }
    return yhdista(T, L);
  })();
  // Lambert: far forests need no highlights, and every card is drawn over the ones behind it
  const mat = new THREE.MeshLambertMaterial({ name: 'Kasvi_metsa', vertexColors: true, map: kuva, alphaTest: 0.38, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  if (vMapUv.x < 0.0) sampledDiffuseColor = vec4(1.0);   // trunk and core: plain vertex colour
  else {
    sampledDiffuseColor.a *= 1.0 + clamp(fwidth(vMapUv.x) * 1024.0 - 1.0, 0.0, 8.0) * 0.5;   // keep the coverage far away
    // a card seen edge-on is a hard line: from the game camera the crossed cards drew a midrib on every spruce (a flat
    // leaf). The lying crown cards are only for the view from above: from low down they are flat streaks and cost fill
    vec3 _kn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float _vaaka = step(0.9, abs(inverseTransformDirection(_kn, viewMatrix).y));
    sampledDiffuseColor.a *= smoothstep(mix(0.1, 0.3, _vaaka), mix(0.32, 0.5, _vaaka), abs(dot(_kn, normalize(vViewPosition))));
    // the alpha test, early: an empty texel need not run the colour work after this (elava.js adds noise there)
    if (sampledDiffuseColor.a < 0.38) discard;
  }
  diffuseColor *= sampledDiffuseColor;
#endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  #ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n  #endif');
  };
  mat.customProgramCacheKey = () => 'kasvi-metsa2';
  return { geot: [kuusi, lehti, manty], mat };
}
