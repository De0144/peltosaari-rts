// Parked cars (käyttäjä 17.12.2026: "It still looks like Minecraft"): the kit's box cars are rebuilt at load time as a
// lofted body: cross-section rings along the length with a rounded nose and tail, tumblehome, a crowned roof, a sloping
// windscreen and rear window, pillars, bumpers, lights, wheel arches and round wheels. Smooth normals, colours per face.
// One geometry per model and paint, the same bounding box and origin as the kit car, so the instancing, the physics
// throw (tuho.js) and the car fires need no changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MALLIT = {
  sedan: { vyo: 0.9, konepelti: 0.8, a: 0.30, b: 0.43, c: 0.70, d: 0.82, pera: 0.9, pohja: 0.2 },
  viistopera: { vyo: 0.9, konepelti: 0.8, a: 0.29, b: 0.43, c: 0.84, d: 0.955, pera: 0.9, pohja: 0.2 },
  farmari: { vyo: 0.92, konepelti: 0.82, a: 0.27, b: 0.39, c: 0.93, d: 0.985, pera: 0.9, pohja: 0.2 },
  maasturi: { vyo: 1.05, konepelti: 1.0, a: 0.25, b: 0.36, c: 0.93, d: 0.985, pera: 1.0, pohja: 0.3 },
  paketti: { vyo: 1.05, konepelti: 0.95, a: 0.09, b: 0.22, c: 0.97, d: 0.995, pera: 1.0, pohja: 0.28, lasiLoppuu: 0.42 },
};
const LASI = [0.04, 0.062, 0.09], TUMMA = [0.02, 0.02, 0.022], POHJA = [0.008, 0.008, 0.008], KUMI = [0.012, 0.012, 0.013];
const lerp = (a, b, t) => a + (b - a) * t;
const pehmea = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * malli = sedan | viistopera | farmari | maasturi | paketti; L, W, H = the kit car's box (m); maali = [r, g, b] linear;
 * takana = +1 when the kit car's tail is at +x, else -1. Geometry: y up, length along x, centred on x and z, wheels on y = 0.
 */
export function autonGeo(malli, L, W, H, maali, takana = 1) {
  const m = MALLIT[malli] || MALLIT.sedan, Wh = W / 2 - 0.1;   // the kit box includes the mirrors
  const asemat = new Set([0, 0.012, 0.035, 0.08, 0.15, m.a - 0.07, m.a, (m.a + m.b) / 2, m.b, m.b + 0.02, (m.b + m.c) / 2 - 0.012, (m.b + m.c) / 2 + 0.012,
    m.c - 0.025, m.c, (m.c + m.d) / 2, m.d, 0.9, 0.95, 0.975, 0.99, 1].map((t) => Math.round(Math.min(1, Math.max(0, t)) * 1000) / 1000));
  const T = [...asemat].sort((p, q) => p - q).filter((t, i, l) => i === 0 || t - l[i - 1] > 0.007);
  const kansi = (t) => (t < m.a ? lerp(m.konepelti * 0.93, m.konepelti, t / m.a) : t < m.b ? lerp(m.konepelti, m.vyo, (t - m.a) / (m.b - m.a)) : t < m.d ? m.vyo : m.pera);
  const katto = (t) => (t <= m.a || t >= m.d ? kansi(t) : t < m.b ? lerp(kansi(t), H, pehmea(m.a, m.b, t)) : t <= m.c ? H : lerp(H, m.pera, pehmea(m.c, m.d, t)));
  // ring: 9 points from the underside centre over the side to the roof centre, mirrored to the other side
  const rengas = (t) => {
    const e = Math.min(t, 1 - t) * L, f = pehmea(0, 0.3, e);                      // rounded nose and tail
    const w = Wh * (0.8 + 0.2 * f), y0 = m.pohja + (1 - f) * 0.12, hb = kansi(t) - (1 - f) * 0.07, hr = Math.max(hb, katto(t) - (1 - f) * 0.07);
    const ohj = Math.min(1, (hr - hb) / 0.35), wc = w * 0.9, wy = w * 0.76;
    const p = [
      [0, y0], [w * 0.9, y0], [w, y0 + 0.11], [w * 1.0, lerp(y0, hb, 0.55)], [w * 0.975, hb - 0.02],
      [lerp(w * 0.9, wc, ohj), hb + lerp(0.012, 0.03, ohj)], [lerp(w * 0.68, wy, ohj), lerp(hb + 0.024, hr - 0.07, ohj)],
      [lerp(w * 0.38, wy * 0.8, ohj), lerp(hb + 0.032, hr - 0.012, ohj)], [0, lerp(hb + 0.038, hr, ohj)],
    ];
    const r = p.map(([z, y]) => [z, y]);
    for (let j = 7; j >= 0; j--) r.push([-p[j][0], p[j][1]]);
    return r;
  };
  const x = (t) => takana * (-L / 2 + t * L);
  const P = T.map((t) => rengas(t).map(([z, y]) => new THREE.Vector3(x(t), y, z)));
  const K = P[0].length;   // 17
  // indexed grid for smooth normals
  const pos = [], idx = [], varit = [];   // varit per triangle pair
  for (const r of P) for (const v of r) pos.push(v.x, v.y, v.z);
  const keskiY = H * 0.45, apu = new THREE.Vector3(), n = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const nelio = (a, b, c, d, vari) => {   // corner indices into pos
    const A = new THREE.Vector3().fromArray(pos, a * 3), B = new THREE.Vector3().fromArray(pos, b * 3), C = new THREE.Vector3().fromArray(pos, c * 3), D = new THREE.Vector3().fromArray(pos, d * 3);
    n.crossVectors(ab.subVectors(B, A), ac.subVectors(D, A)).add(apu.crossVectors(ab.subVectors(C, B), ac.subVectors(D, B)));
    apu.copy(A).add(B).add(C).add(D).multiplyScalar(0.25); apu.x *= 0.15; apu.y -= keskiY;
    if (n.dot(apu) >= 0) idx.push(a, b, d, b, c, d); else idx.push(a, d, b, b, d, c);
    varit.push(vari, vari);
  };
  const tolppa = (t0, t1) => [[m.b, m.b + 0.02], [(m.b + m.c) / 2 - 0.012, (m.b + m.c) / 2 + 0.012], [m.c - 0.025, m.c]].some(([p, q]) => t0 >= p - 0.001 && t1 <= q + 0.001);
  for (let i = 0; i < T.length - 1; i++) {
    const t0 = T[i], t1 = T[i + 1], tk = (t0 + t1) / 2;
    const tuuli = (tk > m.a && tk < m.b) || (tk > m.c && tk < m.d);            // windscreen or rear window
    const ohjaamo = tk > m.b && tk < m.c;
    const umpi = m.lasiLoppuu && tk > m.lasiLoppuu;                             // a van's cargo side
    const puskuri = t1 <= 0.036 || t0 >= 0.974;
    for (let k = 0; k < K - 1; k++) {
      const j = k < 8 ? k : 15 - k;   // segment number 0..7 on either side
      let c = maali;
      if (j === 0) c = POHJA;
      else if (j === 1) c = TUMMA;
      else if (j === 2 && puskuri) c = TUMMA;
      else if (j === 5 && (ohjaamo || tuuli) && !umpi && !tolppa(t0, t1)) c = LASI;
      else if (j >= 6 && tuuli && !(umpi && tk > m.c)) c = LASI;
      nelio(i * K + k, (i + 1) * K + k, (i + 1) * K + k + 1, i * K + k + 1, c);
    }
  }
  // end caps: a fan around the middle of the nose and the tail
  for (const [i, s] of [[0, -1], [T.length - 1, 1]]) {
    const c0 = pos.length / 3; let cy = 0; for (const v of P[i]) cy += v.y / K;
    pos.push(P[i][0].x + takana * s * 0.03, cy, 0);
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k, b = i * K + k + 1;
      n.crossVectors(ab.subVectors(P[i][k + 1], P[i][k]), ac.set(P[i][0].x, cy, 0).sub(P[i][k]));
      if (n.x * takana * s >= 0) idx.push(a, b, c0); else idx.push(a, c0, b);
      varit.push(P[i][k].y < m.pohja + 0.42 && P[i][k + 1].y < m.pohja + 0.42 ? TUMMA : maali);
    }
  }
  const gi = new THREE.BufferGeometry();
  gi.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gi.setIndex(idx); gi.computeVertexNormals();
  const nor = gi.attributes.normal.array, kolmioita = idx.length / 3;
  const op = new Float32Array(kolmioita * 9), on = new Float32Array(kolmioita * 9), oc = new Float32Array(kolmioita * 9);
  for (let f = 0; f < kolmioita; f++) for (let v = 0; v < 3; v++) {
    const i = idx[f * 3 + v], o = f * 9 + v * 3;
    op[o] = pos[i * 3]; op[o + 1] = pos[i * 3 + 1]; op[o + 2] = pos[i * 3 + 2];
    on[o] = nor[i * 3]; on[o + 1] = nor[i * 3 + 1]; on[o + 2] = nor[i * 3 + 2];
    oc.set(varit[f], o);
  }
  const kori = new THREE.BufferGeometry();
  kori.setAttribute('position', new THREE.BufferAttribute(op, 3)); kori.setAttribute('normal', new THREE.BufferAttribute(on, 3)); kori.setAttribute('color', new THREE.BufferAttribute(oc, 3));
  const osat = [kori];
  const lisaa = (g, vari, px, py, pz) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.translate(px, py, pz);
    const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set(vari, i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); osat.push(g);
  };
  // wheels in dark arches
  const R = m.pohja > 0.25 ? 0.36 : 0.32;
  for (const u of [-L * 0.31, L * 0.31]) for (const s of [-1, 1]) {
    const kumi = new THREE.CylinderGeometry(R, R, 0.22, 14, 1, false); kumi.rotateX(Math.PI / 2);
    lisaa(kumi, KUMI, u, R, s * (Wh - 0.1));
    const napa = new THREE.CylinderGeometry(R * 0.56, R * 0.5, 0.03, 10, 1, false); napa.rotateX(Math.PI / 2);
    lisaa(napa, [0.3, 0.31, 0.33], u, R, s * (Wh + 0.012));
    const kaari = new THREE.CircleGeometry(R + 0.07, 14, 0, Math.PI); if (s < 0) kaari.rotateY(Math.PI);
    lisaa(kaari, POHJA, u, R - 0.02, s * (Wh + 0.004));
  }
  // lights, number plates and mirrors
  const edessa = -takana, yv = m.konepelti - 0.2;
  for (const s of [-1, 1]) {
    lisaa(new THREE.BoxGeometry(0.06, 0.13, 0.3), [0.72, 0.73, 0.68], edessa * (L / 2 - 0.035), yv, s * Wh * 0.6);
    lisaa(new THREE.BoxGeometry(0.06, 0.13, 0.26), [0.42, 0.015, 0.012], takana * (L / 2 - 0.035), m.pera - 0.2, s * Wh * 0.62);
    lisaa(new THREE.BoxGeometry(0.16, 0.1, 0.07), TUMMA, x(m.b - 0.01), m.vyo + 0.06, s * (Wh + 0.05));
  }
  lisaa(new THREE.BoxGeometry(0.03, 0.11, 0.46), [0.75, 0.75, 0.72], takana * (L / 2 - 0.0), m.pohja + 0.3, 0);
  lisaa(new THREE.BoxGeometry(0.03, 0.11, 0.46), [0.75, 0.75, 0.72], edessa * (L / 2 - 0.0), m.pohja + 0.26, 0);
  const g = mergeGeometries(osat);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
