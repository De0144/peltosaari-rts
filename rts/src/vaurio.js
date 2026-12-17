// Partial collapse: a damaged building loses a corner / end and its top floors where it was hit, the rest stays up.
// The removed volume is a cylinder above a ragged floor line: {x, z, r, y}. The facade shader cuts it away, the
// collision queries ignore it (Kartta.poissa), and floors, walls and rubble are built to match.
import * as THREE from 'three';
import { vrng as R } from './apu.js';

const KERROS = 2.9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const PALAT_MAX = 4;

/** GLSL for the cut: discards the removed volume. Needs vkohina(), hash3(), vMaailma and a float `murtuma` in scope. */
export const LEIKKAUS_GLSL = /* glsl */`
  if (uPalaN > 0) {
    vec3 wl = vec3(vMaailma.x, vMaailma.y + uLasku, vMaailma.z);
    for (int i = 0; i < ${PALAT_MAX}; i++) {
      if (i >= uPalaN) break;
      vec4 q = uPalat[i];
      // broken masonry: big lumps, stepped bricks and small teeth, never a clean curve
      float hampaat = (vkohina(wl * 2.6) - 0.5) * 1.1 + (hash3(floor(wl * vec3(1.6, 3.4, 1.6))) - 0.5) * 0.6;
      float d = length(wl.xz - q.xy) - q.z * (0.8 + 0.4 * vkohina(vec3(wl.x, wl.y * 0.8, wl.z) * 0.42)) + hampaat;
      float raja = q.w + (vkohina(vec3(wl.x * 0.7, 7.0, wl.z * 0.7)) - 0.5) * 3.4 + floor(vkohina(wl * 1.3) * 3.0) * 0.3 + hampaat;
      float e = max(d, raja - wl.y);
      if (e < 0.0) discard;
      murtuma = min(murtuma, e);
    }
  }`;

/** Share of the building's volume that is gone (grid over the footprint). */
function poisOsuus(T, t) {
  const b = t.bbox;
  let n = 0, pois = 0;
  for (let x = b.x0 + 1; x < b.x1; x += 2) for (let z = b.z0 + 1; z < b.z1; z += 2) {
    if (!T._sisalla(t, x, z)) continue;
    n++;
    let y = t.korkeus;
    for (const q of t.palat) if (Math.hypot(x - q.x, z - q.z) < q.r) y = Math.min(y, q.y);
    pois += (t.korkeus - y) / t.korkeus;
  }
  return n ? pois / n : 0;
}

/** Pick (or deepen) the volume that comes down: at the corner or end nearest the last hit. */
function valitseLohko(T, t, piste) {
  const b = t.bbox, w = b.x1 - b.x0, h = b.z1 - b.z0, vaihe = t._vaihe || 0;
  const r = clamp(Math.min(w, h) * 0.42 + 2.5 + vaihe * 0.8, 4.5, 11);
  const pohja = t.korkeus > 8 ? 3.7 : Math.max(2, t.korkeus * 0.4);
  const p = piste || { x: b.x0 + R() * w, z: b.z0 + R() * h, y: t.korkeus };
  let x = clamp(p.x, b.x0, b.x1), z = clamp(p.z, b.z0, b.z1);
  // snap towards the nearer end along the long side, and to the nearer facade across it
  if (w >= h) { if (Math.min(x - b.x0, b.x1 - x) < w * 0.35) x = x - b.x0 < b.x1 - x ? b.x0 : b.x1; z = z - b.z0 < b.z1 - z ? b.z0 : b.z1; }
  else { if (Math.min(z - b.z0, b.z1 - z) < h * 0.35) z = z - b.z0 < b.z1 - z ? b.z0 : b.z1; x = x - b.x0 < b.x1 - x ? b.x0 : b.x1; }
  x += (t.x - x) * 0.08; z += (t.z - z) * 0.08;
  if (!T._sisalla(t, x, z)) {   // L-shaped plans: walk towards the middle until inside
    for (let k = 0; k < 8 && !T._sisalla(t, x, z); k++) { x += (t.x - x) * 0.2; z += (t.z - z) * 0.2; }
  }
  const kerros = (y) => Math.max(pohja, Math.floor(y / KERROS) * KERROS + 0.5);
  const y = kerros(Math.min(t.korkeus - KERROS * (1.5 + vaihe * 1.3), (p.y ?? t.korkeus) - 1));
  const vanha = t.palat.find((q) => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 0.55);
  if (vanha && (vanha.y > pohja + 0.5 || t.palat.length >= PALAT_MAX)) {   // the same spot again: it goes deeper
    vanha.y = kerros(Math.min(vanha.y - KERROS * 1.6, y));
    vanha.r = Math.min(13, vanha.r + 1.2);
    return vanha;
  }
  if (vanha) { x = 2 * t.x - x; z = 2 * t.z - z; if (!T._sisalla(t, x, z)) return null; }   // already to the ground here: the other end
  if (t.palat.length >= PALAT_MAX) return null;
  const q = { x, z, r, y };
  t.palat.push(q);
  return q;
}

/** Bring one part of the building down. vari(t) gives debris colours. */
export function lohkaise(T, t, piste, vari) {
  if (t.romahtanut) return false;
  t.palat ??= [];
  const q = valitseLohko(T, t, piste);
  if (!q) return false;
  t._vaihe = (t._vaihe || 0) + 1;
  // shader uniforms + a shadow material with the same cut
  t.palat.forEach((p, i) => t.u.uPalat.value[i].set(p.x, p.z, p.r, p.y));
  t.u.uPalaN.value = t.palat.length;
  T.varjoLeikkaus(t);

  const ennen = t.poisOsuus || 0;
  t.poisOsuus = poisOsuus(T, t);
  t.paikat0 ??= t.paikat;
  t.paikat = Math.max(1, Math.round(t.paikat0 * (1 - t.poisOsuus)));

  const sisalla = (x, z) => T._sisalla(t, x, z);
  T.sisus.poistaAlue(t, q);
  T.sisus.lohko(t, q, sisalla, vari);
  if (T.fys) T.fys.lohkaise(t, q);
  T.k.lohkaise(t);

  // fires in the removed part move down to the exposed floor, and one more starts there
  for (const p of t.palot) if (p.y > q.y && Math.hypot(p.x - q.x, p.z - q.z) < q.r) p.y = q.y + 0.3;
  if (R() < 0.7 && sisalla(q.x, q.z)) t.palot.push(T.ef.lahde({ laji: 'palo', x: q.x + (R() - 0.5) * 2, y: q.y + 0.3, z: q.z + (R() - 0.5) * 2, sade: 2.2, teho: 0.8, kesto: 60 + R() * 60 }));

  const korkeus = t.korkeus - q.y, ulos = { x: q.x - t.x, z: q.z - t.z };
  const L = Math.hypot(ulos.x, ulos.z) || 1; ulos.x /= L; ulos.z /= L;
  // falling blocks, thrown outwards
  if (T.fys) {
    const n = Math.round(clamp(q.r * q.r * korkeus / 14, 30, 130));
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * q.r, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
      if (!sisalla(x, z)) continue;
      const laatta = R() < 0.45, hk = laatta ? 0.45 + R() * R() * 1.2 : 0.18 + R() * R() * 0.8;
      T.fys.pala({ x: x + ulos.x * 1.5, y: q.y + 0.5 + R() * korkeus, z: z + ulos.z * 1.5,
        hx: hk, hy: laatta ? 0.08 + R() * 0.1 : hk * (0.55 + R() * 0.45), hz: hk * (0.55 + R() * 0.6),
        vx: ulos.x * (1 + R() * 5) + (R() - 0.5) * 2, vy: -1 - R() * 3, vz: ulos.z * (1 + R() * 5) + (R() - 0.5) * 2, vari: vari(t), tiheys: 2.4 });
    }
  }
  T.murskaKasa(t, q, ulos, vari);
  // dust, smoke and noise
  const pv = [t.vari[0] * 0.5 + 0.34, t.vari[1] * 0.5 + 0.32, t.vari[2] * 0.5 + 0.29];
  for (let i = 0; i < 16; i++) {
    const a = R() * 6.283, d = Math.sqrt(R()) * q.r;
    T.ef.pilvet.lisaa({ x: q.x + Math.cos(a) * d + ulos.x * 2, y: q.y * (0.3 + R()), z: q.z + Math.sin(a) * d + ulos.z * 2,
      vx: ulos.x * 3 + Math.cos(a) * 2, vy: -1 + R() * 2, vz: ulos.z * 3 + Math.sin(a) * 2, vastus: 0.9, nousu: -0.1, elin: 4 + R() * 3, k0: 1.5, k1: 4 + R() * 3, a: 0.75, hav: 0.3, c0: pv });
  }
  for (let i = 0; i < 60; i++) {
    const a = R() * 6.283, d = Math.sqrt(R()) * (q.r + 3);
    T.ef.savu.lisaa({ x: q.x + Math.cos(a) * d + ulos.x * 2, y: 0.5 + R() * 4, z: q.z + Math.sin(a) * d + ulos.z * 2,
      vx: Math.cos(a) * (2 + R() * 4), vy: 0.5 + R() * 2, vz: Math.sin(a) * (2 + R() * 4), vastus: 0.8, nousu: 0.05, elin: 6 + R() * 5, k0: 1.5, k1: 5 + R() * 4, a: 0.45, hav: 0.3, c0: pv, maa: true });
  }
  if (T.ef.aani) T.ef.aani.romahdus(q.x, q.z, clamp(korkeus * 0.7, 4, 14));
  T.tapahtumat.push({ tyyppi: 'lohkaisu', talo: t, lohko: q, osuus: t.poisOsuus - ennen });
  return true;
}

/** Depth material that discards the same volume, so the removed part stops casting a shadow. */
export function varjoMateriaali(t, kohina) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPalat = t.u.uPalat; sh.uniforms.uPalaN = t.u.uPalaN; sh.uniforms.uLasku = t.u.uLasku;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMaailma;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vMaailma = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uPalat[${PALAT_MAX}]; uniform int uPalaN; uniform float uLasku; varying vec3 vMaailma;\n${kohina}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n  float murtuma = 1000.0;${LEIKKAUS_GLSL}`);
  };
  m.customProgramCacheKey = () => 'talo-varjoleikkaus';
  return m;
}
