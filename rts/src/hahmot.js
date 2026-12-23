// Sotilaiden piirto (hahmosessio 17.12.2026, käyttäjä: "It still looks like Minecraft", "hio kaikkea").
// Instanced, one draw call per body part whatever the number of men: torso (jacket + plate carrier, pouches, pack),
// head (balaclava + helmet, headset), thigh, shin (knee pad + boot), upper arm, forearm (glove), rifle, launcher tube,
// glowing visor. Parts are merged low-poly pieces with vertex shades (multiplied by the instance colour), so the
// detail costs vertices, not draw calls.
// The skeleton is posed every frame in the man's local frame (+z forward): legs swing from the hip and bend at the
// knee, the hip height follows the planted leg (feet stay on the ground), and both hands are placed on the weapon with
// two-bone IK, so the rifle sits in the hands in every pose (aim, low ready, port arms while running, kneeling, prone).
// The dead fall over in one of three ways (face down, on the back, on the side) and stay in a slack pose.
// Dense groups are spread apart visually (an offset of at most 0.45 m, relaxed every frame): no change to the game
// positions, the navigation or peli.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PUOLEN_VARI } from './saannot.js';
import { Keilat } from './keilat.js';

const V = THREE, PI = Math.PI;

/** One piece of a part: geometry moved into place with a vertex shade (multiplies the instance colour). */
function pala(g, x = 0, y = 0, z = 0, k = 1, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const u = g.index ? g.toNonIndexed() : g;
  u.deleteAttribute('uv');
  u.scale(sx, sy, sz); if (rx) u.rotateX(rx); if (ry) u.rotateY(ry); if (rz) u.rotateZ(rz); u.translate(x, y, z);
  const n = u.attributes.position.count, c = new Float32Array(n * 3), v = Array.isArray(k) ? k : [k, k, k];
  for (let i = 0; i < n; i++) c.set(v, i * 3);
  u.setAttribute('color', new V.BufferAttribute(c, 3));
  return u;
}
const osat = (...p) => mergeGeometries(p);
const lierio = (r1, r2, h, s = 8) => new V.CylinderGeometry(r1, r2, h, s);
const laatikko = (x, y, z) => new V.BoxGeometry(x, y, z);
const pallo = (r, w = 10, h = 7, t0 = 0, t = PI) => new V.SphereGeometry(r, w, h, 0, PI * 2, t0, t);
const kapseli = (r, l, s = 8) => new V.CapsuleGeometry(r, l, 2, s);

// limb lengths (m)
const REISI = 0.43, SAARI = 0.45, OLKA = 0.29, KYYNAR = 0.3;
const LIIVI = [0.62, 0.66, 0.56], TASKU = [0.48, 0.5, 0.42], TUMMA = [0.3, 0.29, 0.28], REPPU = [0.82, 0.8, 0.7];

function geometriat() {
  const takki = new V.LatheGeometry([[0.001, 0.07], [0.15, 0.08], [0.158, 0.2], [0.19, 0.36], [0.208, 0.47], [0.18, 0.55], [0.08, 0.6], [0.001, 0.61]].map(([x, y]) => new V.Vector2(x, y)), 10);
  return {
    // pivot = hip joint centre, up +y
    torso: osat(
      pala(lierio(0.148, 0.155, 0.17, 10), 0, 0.02, 0, 0.82, 0, 0, 0, 1, 1, 0.74),               // hips
      pala(lierio(0.16, 0.16, 0.05, 10), 0, 0.1, 0, TUMMA, 0, 0, 0, 1, 1, 0.76),                 // belt
      pala(takki, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0.7),                                               // jacket
      pala(kapseli(0.07, 0.2, 8), 0, 0.34, 0.085, LIIVI, 0, 0, PI / 2, 1, 1, 0.55),              // plate carrier, rounded
      pala(laatikko(0.3, 0.26, 0.08), 0, 0.33, 0.1, LIIVI),
      pala(laatikko(0.29, 0.3, 0.07), 0, 0.36, -0.105, LIIVI),
      pala(laatikko(0.075, 0.1, 0.055), -0.085, 0.24, 0.15, TASKU), pala(laatikko(0.075, 0.1, 0.055), 0, 0.24, 0.155, TASKU),
      pala(laatikko(0.075, 0.1, 0.055), 0.085, 0.24, 0.15, TASKU),
      pala(laatikko(0.06, 0.12, 0.1), 0.19, 0.22, 0.0, TASKU), pala(laatikko(0.06, 0.1, 0.1), -0.19, 0.24, -0.02, TUMMA),   // side pouch, radio
      pala(laatikko(0.05, 0.06, 0.04), -0.07, 0.48, 0.12, TUMMA),                                // radio handset on the strap
      pala(pyoreaLaatikko(0.26, 0.28, 0.11, 0.04, 3), 0, 0.34, -0.19, REPPU),                     // pack: flat assault pack
      pala(laatikko(0.2, 0.08, 0.04), 0, 0.27, -0.255, [0.65, 0.63, 0.55]),                          // lid pocket
      pala(lierio(0.075, 0.09, 0.06, 8), 0, 0.585, 0, 0.9)),                                     // collar
    // pivot = base of the neck
    paa: osat(
      pala(lierio(0.045, 0.05, 0.1), 0, 0.04, 0, TUMMA),
      pala(pallo(0.094), 0, 0.155, 0.008, [0.36, 0.34, 0.33], 0, 0, 0, 0.9, 1.08, 0.98),        // balaclava / face mask
      pala(pallo(0.116, 12, 7, 0, PI * 0.5), 0, 0.17, -0.006, 1, -0.1, 0, 0, 1, 0.86, 1.07),    // helmet shell (1/7.5 of the height)
      pala(new V.CylinderGeometry(0.118, 0.118, 0.012, 12, 1, true), 0, 0.172, -0.006, 0.8, -0.1, 0, 0, 1, 1, 1.07),   // rim
      pala(laatikko(0.15, 0.01, 0.045), 0, 0.17, 0.122, 0.8, -0.18),                             // small brim at the front
      pala(lierio(0.03, 0.03, 0.02, 8), 0.1, 0.14, 0, 0.75, 0, 0, PI / 2), pala(lierio(0.03, 0.03, 0.02, 8), -0.1, 0.14, 0, 0.75, 0, 0, PI / 2)),   // headset, helmet-coloured
    reisi: osat(pala(kapseli(0.078, REISI - 0.1, 8), 0, -REISI / 2, 0, 0.9, 0, 0, 0, 1, 1, 1.05),
      pala(laatikko(0.03, 0.12, 0.09), 0.08, -0.24, 0.0, 0.78), pala(laatikko(0.03, 0.12, 0.09), -0.08, -0.24, 0.0, 0.78)),   // cargo pockets
    saari: osat(pala(kapseli(0.064, SAARI - 0.2, 8), 0, -0.17, 0, 0.9),
      pala(laatikko(0.1, 0.11, 0.05), 0, -0.04, 0.055, TUMMA),                                   // knee pad
      pala(lierio(0.062, 0.068, 0.12, 8), 0, -SAARI + 0.1, 0, TUMMA),                             // boot shaft
      pala(kapseli(0.055, 0.12, 6), 0, -SAARI + 0.055, 0.04, [0.22, 0.21, 0.2], PI / 2, 0, 0, 1.0, 1, 0.75)),   // boot
    olka: osat(pala(pallo(0.068, 8, 6), 0, -0.01, 0), pala(kapseli(0.058, OLKA - 0.12, 8), 0, -OLKA / 2, 0)),
    kyynar: osat(pala(pallo(0.052, 8, 6), 0, 0, 0), pala(kapseli(0.05, KYYNAR - 0.15, 8), 0, -0.12, 0),
      pala(laatikko(0.065, 0.09, 0.055), 0, -KYYNAR + 0.02, 0, TUMMA)),                          // glove
    // pivot = pistol grip (right hand), forward +z
    ase: osat(
      pala(laatikko(0.05, 0.075, 0.3), 0, 0.05, 0.07),                                           // receiver
      pala(laatikko(0.056, 0.06, 0.22), 0, 0.052, 0.31, 1.25),                                   // handguard
      pala(lierio(0.012, 0.012, 0.26, 6), 0, 0.06, 0.53, 1, PI / 2),                             // barrel
      pala(lierio(0.02, 0.02, 0.06, 6), 0, 0.06, 0.67, 0.8, PI / 2),                             // muzzle device
      pala(laatikko(0.04, 0.085, 0.2), 0, 0.025, -0.19),                                          // stock
      pala(laatikko(0.045, 0.1, 0.03), 0, 0.03, -0.3, 0.6),                                       // butt pad
      pala(laatikko(0.032, 0.09, 0.045), 0, -0.025, -0.01, 1, -0.3),                              // grip
      pala(laatikko(0.034, 0.13, 0.06), 0, -0.04, 0.12, 1.3, 0.25),                               // magazine
      pala(laatikko(0.034, 0.05, 0.11), 0, 0.115, 0.08, 0.55),                                    // optic
      pala(laatikko(0.03, 0.035, 0.05), 0.04, 0.055, 0.36, 0.6)),                                 // weapon light
    // light machine gun (kk): longer, box magazine, bipod legs folded down under the barrel
    kk: osat(
      pala(laatikko(0.06, 0.09, 0.36), 0, 0.05, 0.08), pala(laatikko(0.064, 0.065, 0.24), 0, 0.055, 0.37, 1.25),
      pala(lierio(0.016, 0.016, 0.36, 6), 0, 0.06, 0.66, 1, PI / 2), pala(lierio(0.024, 0.024, 0.08, 6), 0, 0.06, 0.86, 0.8, PI / 2),
      pala(laatikko(0.045, 0.09, 0.22), 0, 0.02, -0.21), pala(laatikko(0.034, 0.09, 0.045), 0, -0.025, -0.01, 1, -0.3),
      pala(laatikko(0.1, 0.12, 0.11), -0.03, -0.04, 0.12, [1.6, 1.5, 1.2]),                       // ammo box
      pala(laatikko(0.05, 0.04, 0.16), 0, 0.12, 0.1, 0.55),                                      // feed cover / optic
      pala(lierio(0.008, 0.008, 0.27, 4), 0.035, -0.06, 0.62, 0.7, 0.35, 0, 0.25), pala(lierio(0.008, 0.008, 0.27, 4), -0.035, -0.06, 0.62, 0.7, 0.35, 0, -0.25)),   // bipod
    // AT launcher, pivot = front grip, forward +z
    putki: osat(pala(lierio(0.058, 0.058, 1.0, 10), 0, 0.1, 0.05, 1, PI / 2), pala(lierio(0.075, 0.062, 0.14, 10), 0, 0.1, 0.56, 0.7, PI / 2),
      pala(laatikko(0.035, 0.1, 0.04), 0, 0.01, 0, 0.5), pala(laatikko(0.04, 0.07, 0.09), -0.07, 0.13, 0.1, 0.5)),
  };
}

// colours: dark olive tactical vs. black rebels (reference boards), lifted a little so the parts read in shade
const VAATE = [[0.235, 0.26, 0.185], [0.13, 0.12, 0.12]];
const KYPARA = [[0.15, 0.165, 0.12], [0.085, 0.08, 0.08]];   // dark: a pale helmet read as a doll's head from above
// goggles / mask lenses (reference boards: faceless soldiers, red eyes): HDR colours so they read at RTS zoom
const SILMA = [[0.04, 0.5, 1.25], [1.5, 0.1, 0.04]];
// silhouettes through buildings/trees (additive, drawn only where something is in front)
const HAAMU = [[0.007, 0.03, 0.048], [0.055, 0.009, 0.006]];
const PAIKKA = ['vartalo', 'paa', 'reisi', 'saari', 'olka', 'kyynar'];

const _v = new V.Vector3(), _w = new V.Vector3(), _u = new V.Vector3(), _pole = new V.Vector3(), _ALAS = new V.Vector3(0, -1, 0);
const _pa = new V.Vector3(), _pb = new V.Vector3(), _sa = new V.Vector3(), _sb = new V.Vector3(), _qa = new V.Quaternion(), _qb = new V.Quaternion();
const aseta = (p, x, y, z) => { p[0] = x; p[1] = y; p[2] = z; };
/** Hip height that keeps the lower foot on the ground for legs [[thigh, knee, spread], ...]. */
const lonkka = (j) => Math.max(REISI * Math.cos(j[0][0]) + SAARI * Math.cos(j[0][0] - j[0][1]), REISI * Math.cos(j[1][0]) + SAARI * Math.cos(j[1][0] - j[1][1]));
/** Swings a hand target p round its shoulder (sv -1 / 1, at hipY + 0.5) in the body's plane; d > 0 raises the arm. */
function nosta(p, sv, d, hipY) {
  const a = sv * d, ox = sv * 0.2, oy = hipY + 0.5, x = p[0] - ox, y = p[1] - oy, c = Math.cos(a), sn = Math.sin(a);
  p[0] = ox + x * c - y * sn; p[1] = oy + x * sn + y * c;
}
/** Two-bone IK in the man's local frame: shoulder S, hand target T -> elbow E (pole: down and outwards). */
function kyynarpaa(E, S, T, a, b, sivu) {
  _u.subVectors(T, S); let d = _u.length();
  if (d < 1e-4) { E.copy(S).y -= a; return; }
  _u.divideScalar(d); d = Math.min(d, (a + b) * 0.999);
  const ca = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), sa = Math.sqrt(1 - ca * ca);
  _pole.set(sivu * 0.7, -1, -0.25); _pole.addScaledVector(_u, -_pole.dot(_u)).normalize();
  E.copy(S).addScaledVector(_u, a * ca).addScaledVector(_pole, a * sa);
  if (T.distanceTo(S) > d) T.copy(S).addScaledVector(_u, d);   // out of reach: the hand stops short
}

export class SotilasPiirto {
  constructor(scene, max = 1000) {
    this.max = max;
    const g = geometriat();
    const mat = new V.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, vertexColors: true });
    const luo = (geo, n = max) => {
      const m = new V.InstancedMesh(geo, mat, n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
      m.instanceColor = new V.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      m.instanceMatrix.setUsage(V.DynamicDrawUsage); m.instanceColor.setUsage(V.DynamicDrawUsage);
      m.renderOrder = 7.5;   // after the see-through silhouettes (7), see below
      scene.add(m); return m;
    };
    this.vartalo = luo(g.torso);
    this.paa = luo(g.paa);
    this.reisi = luo(g.reisi, max * 2);
    this.saari = luo(g.saari, max * 2);
    this.olka = luo(g.olka, max * 2);
    this.kyynar = luo(g.kyynar, max * 2);
    this.ase = luo(g.ase);
    this.putki = luo(g.putki, 200);
    this.kkAse = luo(g.kk, 200);
        // visor: a curved band round the front of the mask, unlit so it glows in shade and at night
    const vg = new V.CylinderGeometry(0.103, 0.103, 0.026, 10, 1, true, -1.0, 2.0); vg.scale(0.92, 1, 1.0); vg.translate(0, 0.16, 0.014);
    this.silmat = new V.InstancedMesh(vg, new V.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }), max);
    this.silmat.frustumCulled = false; this.silmat.count = 0; this.silmat.setColorAt(0, new V.Color()); this.silmat.renderOrder = 7.5; scene.add(this.silmat);
    // gold stripe on the helmets of experienced squads (level 2+: veterans)
    const rg0 = new V.BoxGeometry(0.05, 0.025, 0.22); rg0.translate(0, 0.27, -0.01);
    this.raita = new V.InstancedMesh(rg0, new V.MeshBasicMaterial({ color: new V.Color(1.6, 1.05, 0.2) }), max);
    this.raita.frustumCulled = false; this.raita.count = 0; scene.add(this.raita);
    // night: a faint side-coloured ring under every man so he can be picked out from high up
    const yg = new V.RingGeometry(0.42, 0.62, 14); yg.rotateX(-PI / 2);
    this.yorenkaat = new V.InstancedMesh(yg, new V.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: false }), max);
    this.yorenkaat.frustumCulled = false; this.yorenkaat.count = 0; this.yorenkaat.renderOrder = 3; this.yorenkaat.setColorAt(0, new V.Color()); scene.add(this.yorenkaat);
    // occluded men show as a faint team-coloured silhouette (shares the instance matrices of the real parts).
    // Drawn in the opaque pass after the world (renderOrder <= 6) but BEFORE the men themselves (7.5): so it shows
    // through buildings and trees, never through another soldier or the man's own body (17.12.: a dense squad used
    // to glow blue all over, and every man had a coloured ghost of his chest on his back).
    const hm = new V.MeshBasicMaterial({ color: 0xffffff, transparent: false, blending: V.AdditiveBlending, depthWrite: false, depthFunc: V.GreaterDepth, toneMapped: false, fog: false });
    this.haamut = [this.vartalo, this.paa, this.reisi, this.saari].map((m) => {
      const h = new V.InstancedMesh(m.geometry, hm, m.instanceMatrix.count);
      h.instanceMatrix = m.instanceMatrix;
      h.instanceColor = new V.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      h.frustumCulled = false; h.count = 0; h.renderOrder = 7;
      scene.add(h);
      return { h, m, kaksi: m === this.reisi || m === this.saari };
    });
    // selection rings
    const sg = new V.RingGeometry(0.55, 0.72, 20); sg.rotateX(-PI / 2);
    this.renkaat = new V.InstancedMesh(sg, new V.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }), max);
    this.renkaat.count = 0; this.renkaat.frustumCulled = false; this.renkaat.renderOrder = 3;
    this.renkaat.setColorAt(0, new V.Color());
    scene.add(this.renkaat);
    this._m = new V.Matrix4(); this._q = new V.Quaternion(); this._e = new V.Euler(0, 0, 0, 'YXZ'); this._p = new V.Vector3(); this._s = new V.Vector3(1, 1, 1);
    this._c = new V.Color();
    this._J = new V.Matrix4(); this._B = new V.Matrix4(); this._W = new V.Matrix4(); this._L = new V.Matrix4(); this._T = new V.Matrix4(); this._K = new V.Matrix4();
    this._S = [new V.Vector3(), new V.Vector3()]; this._H = [new V.Vector3(), new V.Vector3()]; this._E = new V.Vector3();
    this._ruudukko = new Map(); this._kello = performance.now();
    this._J0 = new V.Matrix4(); this._Lr = new V.Matrix4(); this._Wa = new V.Matrix4();   // the dead: frame before the fall, low-ready rifle, falling rifle
    this._F = [[0, 0, 0], [0, 0, 0]]; this._G = [[0, 0, 0], [0, 0, 0]]; this._kadet = [[0, 0, 0], [0, 0, 0]];
    this.keilat = new Keilat(scene);   // weapon lights at night
  }

  /** out = base * translate(x, y, z) * rotate(rx, ry, rz) (Euler YXZ). */
  _nivel(out, base, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._T.makeRotationFromEuler(this._e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    return out.multiplyMatrices(base, this._T);
  }
  /** A limb part hanging from joint A (local frame) towards point B: its -y axis points from A to B. */
  _raaja(mesh, i, A, B) {
    _v.subVectors(B, A).normalize();
    this._q.setFromUnitVectors(_ALAS, _v);
    this._L.compose(A, this._q, this._s.set(1, 1, 1));
    mesh.setMatrixAt(i, this._m.multiplyMatrices(this._J, this._L));
  }

  /** Visual spreading of dense groups: s._ox/_oz relax towards a non-overlapping layout (max 0.45 m). */
  _hajauta(sotilaat, dt) {
    const R = 0.62, g = this._ruudukko; g.clear();
    const avain = (x, z) => (Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096;
    for (const s of sotilaat) {
      if (s.tila === 'kuollut' || s.talo) { if (s.talo || s._ox === undefined) s._ox = s._oz = 0; continue; }   // the dead keep theirs: no jump as he falls
      if (s._ox === undefined) { s._ox = 0; s._oz = 0; }
      const k = avain(s.x, s.z); let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(s);
    }
    const a = Math.min(1, dt * 7), vaimennus = Math.exp(-dt * 1.2);
    for (const l of g.values()) for (const s of l) {
      const x = s.x + s._ox, z = s.z + s._oz;
      let px = 0, pz = 0;
      const cx = Math.floor(s.x), cz = Math.floor(s.z);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const m = g.get(avain(cx + i, cz + j)); if (!m) continue;
        for (const u of m) {
          if (u === s) continue;
          let ex = x - (u.x + u._ox), ez = z - (u.z + u._oz), e = Math.hypot(ex, ez);
          if (e >= R) continue;
          if (e < 1e-3) { const h = ((s.id * 7919) % 628) / 100; ex = Math.cos(h); ez = Math.sin(h); e = 1e-3; }
          const t = (R - e) / R; px += ex / e * t * R * 0.5; pz += ez / e * t * R * 0.5;
        }
      }
      let ox = s._ox * vaimennus + px * a, oz = s._oz * vaimennus + pz * a;
      const ol = Math.hypot(ox, oz); if (ol > 0.45) { ox *= 0.45 / ol; oz *= 0.45 / ol; }
      s._ox = ox; s._oz = oz;
    }
  }

  paivita(sotilaat, nakyvissa, aika) {
    const nyt = performance.now(), dt = Math.min(0.1, (nyt - this._kello) / 1000); this._kello = nyt;
    this._hajauta(sotilaat, dt);
    let n = 0, nr = 0, nk = 0, ny = 0, np = 0, nkk = 0;
    const yo = !!window.PELTOSAARI?.peli?.yo, ef = window.PELTOSAARI?.ef;
    const c = this._c, J = this._J, B = this._B, W = this._W, K = this._K, S = this._S, H = this._H, E = this._E;
    // the living first, corpses after: corpses pile up in the list over a long game and must never push
    // newly bought soldiers past the instance limit (they would become invisible)
    for (let vaihe = 0; vaihe < 2; vaihe++) for (const s of sotilaat) {
      if (s.talo || (s.tila === 'kuollut') !== (vaihe === 1) || !nakyvissa(s)) continue;
      if (n >= this.max) break;
      const p = s.puoli, kuollut = s.tila === 'kuollut', kaatunut = s.tila === 'kaatunut';
      this._np0 = np; this._nkk0 = nkk;
      const ox = s._ox || 0, oz = s._oz || 0;
      // a pool of blood spreads under the body: the dead's over ~5 s, the wounded's slowly (every 6 s) until he is
      // patched up; at most 6 decals a body (the 1 600-decal ring keeps the old blood); game time, so not while paused
      if ((kuollut || kaatunut) && !s.lento && ef?.veri) {
        const nl = s._lamm || 0;
        const tavoite = kuollut ? Math.min(6, Math.floor((aika - s.kuoli) * 1.2) + 1) : s.vuotoSeis ? 0 : Math.min(4, Math.floor((aika - (s._maahan ?? aika)) / 6) + 1);
        if (nl < tavoite) {
          const h = (((s.id * 31 + nl) * 2654435761) >>> 0) / 4294967296;
          ef.veri.lisaa(s.x + ox + (h - 0.5) * 0.5, s.z + oz + ((h * 7.31) % 1 - 0.5) * 0.5, 0.6 + nl * 0.2, ((h * 13.17) % 1) * 6.28, (s.y || 0) + 0.045);
          s._lamm = nl + 1;
        }
      }
      // special jobs (17./18.12. käsky 2): dragging a wounded buddy, first aid / medic kneeling over him, mortar
      const toimii = s.tila === 'ok' && s.asento !== 'maassa';
      const potilas = s.raahattava || (s.r?.laakari ? s.hoidettava : null);
      const raahaa = toimii && s.raahattava && s.liikkuu && s.apuAj >= 0;
      const hoitaa = toimii && potilas && !s.liikkuu && potilas.tila === 'kaatunut' && Math.hypot(potilas.x - s.x, potilas.z - s.z) < 2.2;
      const heitin = toimii && s.r?.heitin && !s.liikkuu && s.heitinAj > -5 && !hoitaa;
      // root: position + heading (kneeling over a casualty turns towards him)
      const suunta = hoitaa ? Math.atan2(potilas.x - s.x, potilas.z - s.z) : s.suunta;
      J.compose(this._p.set(s.x + ox, s.y, s.z + oz), this._q.setFromEuler(this._e.set(0, suunta, 0, 'YXZ')), this._s.set(1, 1, 1));
      const putki = s.rooli === 'sinko', lyhyt = s.rooli === 'laakari' || s.rooli === 'heitin', kk = s.rooli === 'kk';
      let vasen = null, selkaan = false;   // left hand target off the weapon; weapon slung on the back
      // ------------------------------------------------------------------ pose (local frame, +z forward)
      let hipY, hipZ = 0, nojaa = 0, kierto = 0, kalt = 0, paaX = 0, paaY = 0, paaZ = 0;
      const jalka = [[0, 0, 0.04], [0, 0, 0.04]];   // [thigh forward angle, knee bend, sideways spread]
      let aseX = 0.11, aseY = 0, aseZ = 0.3, aseRx = 0, aseRy = 0, aseRz = 0, aseKasissa = true, aseMaassa = false;
      let pudotus = -1, maaX = 0, maaZ = 0, maaY = 0;   // weapon falling out of the hands (0..1); where it lies (frame _J0)
      let kadet = null;   // free hand targets [[x,y,z],[x,y,z]] (not on the weapon)
      const makaa = kuollut || kaatunut || s.asento === 'maassa';
      if (s.tila === 'ok') { s._tapa = undefined; s._lamm = 0; }
      if (makaa && !(s.asento === 'maassa' && s.tila === 'ok')) {
        // ---- down: wounded on his back, or dead in one of five slack poses. The fall: the knees give and the body
        // slumps, then it tips over pivoting at the feet; the rifle stays in his hands until it slips out at k 0.45
        // and drops beside him, and only then do the arms flop out (no hands-up moment)
        // how he falls is decided once, when he goes down: away from whoever hit him (shot from the front -> on his
        // back, from behind -> on his face, from the side -> on the side away from it); wounded men lie on the back
        if (s._tapa === undefined) {
          s._tapa = s.id % 3; s._sivu = s.id % 2 ? 1 : -1;
          const u = s.uhka;
          if (kaatunut) s._tapa = 1;
          else if (u && aika - u.t < 3) {
            const dx = u.x - s.x, dz = u.z - s.z, c = Math.cos(s.suunta), sn = Math.sin(s.suunta);
            const eteen = dx * sn + dz * c, sivulle = dx * c - dz * sn;   // threat in the man's frame (+z forward, +x side)
            if (Math.abs(sivulle) > Math.abs(eteen) * 1.4) { s._tapa = 2; s._sivu = sivulle > 0 ? -1 : 1; }
            else s._tapa = eteen > 0 ? 1 : 0;
          }
        }
        const tapa = s._tapa;
        const putoaa = aika - (s._maahan ?? -9);
        let k = 1;
        if (putoaa >= 0 && putoaa < 0.55 && !s.lento) k = Math.min(1, (putoaa / 0.55) ** 2);
        const ll = Math.min(1, k * 1.6);   // limbs go slack a little before the body lands
        // each dead man's own variety from his id (no RNG calls): mirror image, pose, arm angles, twist, heading
        const h1 = ((s.id * 2654435761) >>> 0) / 4294967296, h2 = (h1 * 7.31) % 1, h3 = (h1 * 13.17) % 1, h4 = (h1 * 23.9) % 1, h5 = (h1 * 41.3) % 1;
        const peili = kuollut && (s.id & 1) === 1;
        let va = -1;   // dead on the back: 0 arms flung out, 1 hand on the chest, 2 arms by the sides
        if (tapa === 0) {          // face down, one arm up by the head, head turned to the side
          jalka[0][0] = -0.04; jalka[0][2] = 0.08; jalka[1][0] = -0.08 * ll; jalka[1][1] = 0.35 * ll; jalka[1][2] = 0.3 * ll;
          paaY = 1.25 * ll; paaX = -0.2 * ll;
        } else if (kaatunut) {     // wounded on the back, writhing, one hand on the wound
          const vaantelee = Math.sin(aika * 2.2 + s.vaihe);
          jalka[0][0] = 0.05; jalka[0][2] = 0.18 * ll; jalka[1][0] = (0.65 + 0.2 * vaantelee) * ll; jalka[1][1] = (1.15 + 0.25 * vaantelee) * ll; jalka[1][2] = 0.1;
          paaY = 0.4 * vaantelee * ll; paaX = -0.3;
        } else if (tapa === 1) {   // dead on the back
          va = h1 < 0.34 ? 0 : h1 < 0.67 ? 1 : 2;
          if (va === 0) { jalka[0][0] = 0.05; jalka[0][2] = 0.18 * ll; jalka[1][0] = 0.65 * ll; jalka[1][1] = 1.15 * ll; jalka[1][2] = 0.1; paaY = 0.7 * ll; paaX = 0.1; }   // one knee up
          else if (va === 1) { for (const j of jalka) { j[0] = 0.03; j[1] = 0.06 * ll; j[2] = 0.14 * ll; } paaY = (h4 - 0.5) * 1.2 * ll; paaX = 0.15; }   // legs straight, apart
          else { jalka[0][0] = 0.02; jalka[0][2] = -0.02; jalka[1][0] = 0.04; jalka[1][1] = 0.1 * ll; jalka[1][2] = -0.16 * ll; paaY = (h4 < 0.5 ? -0.9 : 0.9) * ll; paaX = 0.05; }   // ankles crossed, head turned away
        } else {                   // on the side, curled
          nojaa = 0.25 * ll; jalka[0][0] = 0.95 * ll; jalka[0][1] = 1.25 * ll; jalka[1][0] = 0.6 * ll; jalka[1][1] = 0.9 * ll; jalka[1][2] = 0.1;
          paaX = 0.35 * ll;
        }
        if (kuollut) { kierto += (h2 - 0.5) * 0.5 * ll; kalt += (h3 - 0.5) * 0.2 * ll; }
        if (peili) { const j = jalka[0]; jalka[0] = jalka[1]; jalka[1] = j; paaY = -paaY; kierto = -kierto; kalt = -kalt; }
        // the knees give first: the hips drop and the torso folds before the body tips over
        hipY = 0.92 - 0.1 * ll;
        if (k < 0.6 && !s.lento) {
          const b = Math.sin(PI * k / 0.6), ennen = lonkka(jalka);
          for (const j of jalka) { j[0] += 0.65 * b; j[1] += 1.3 * b; }
          hipY -= ennen - lonkka(jalka); nojaa += 0.3 * b;
        }
        // where the hands end up (man's standing frame; the shoulders are at hipY + 0.5)
        const F = this._F, ulos = (i, sv, f, r) => { F[i][0] = sv * (0.2 + r * Math.cos(f)); F[i][1] = hipY + 0.5 + r * Math.sin(f); F[i][2] = -0.1; };
        if (tapa === 0) { aseta(F[0], -0.4, 0.95, 0.12); aseta(F[1], 0.55, 2.0, 0.1); }
        else if (kaatunut) { const vaantelee = Math.sin(aika * 2.2 + s.vaihe); aseta(F[0], -0.72, 1.3, -0.1); aseta(F[1], 0.05 + 0.04 * vaantelee, 1.28, 0.22); }
        else if (va === 0) { ulos(0, -1, -0.6 + 0.9 * h2, 0.52); ulos(1, 1, -0.5 + 0.8 * h3, 0.55); }   // each arm at its own angle, elbows a little bent
        else if (va === 1) { aseta(F[0], -0.55, 1.1, -0.05); aseta(F[1], -0.08, hipY + 0.45, 0.22); }
        else if (va === 2) { aseta(F[0], -0.3, 0.72, -0.05); aseta(F[1], 0.3, 0.74, -0.05); }
        else { aseta(F[0], 0.08, 1.0, 0.38); aseta(F[1], -0.1, 1.15, 0.32); }
        if (kuollut && tapa !== 1) { const d = (h4 - 0.5) * 0.5; nosta(F[0], -1, d, hipY); nosta(F[1], 1, -d * 0.7, hipY); }   // arm angles vary
        if (peili) { const x0 = F[0][0], y0 = F[0][1], z0 = F[0][2]; aseta(F[0], -F[1][0], F[1][1], F[1][2]); aseta(F[1], -x0, y0, z0); }
        // the weapon: low ready in his hands while he crumples (the launcher stays on his back), slipping out at
        // k 0.45 and landing beside him at k 1; the hands go from where they held it to where they end up
        aseKasissa = !putki && !s.lento && k < 0.45;
        aseMaassa = k >= 1 || !!s.lento;
        if (!aseKasissa && !aseMaassa) pudotus = Math.max(0, (k - 0.45) / 0.55);
        const G = this._G;
        if (putki) { aseta(G[0], -0.2, hipY - 0.02, 0.04); aseta(G[1], 0.2, hipY - 0.02, 0.04); }
        else {
          aseX = 0.13; aseY = hipY + 0.36; aseZ = 0.22 + Math.sin(nojaa) * 0.4; aseRx = 0.55; aseRy = -0.32; aseRz = 0;
          const Lr = this._Lr.makeRotationFromEuler(this._e.set(aseRx, aseRy, aseRz, 'YXZ'));
          if (lyhyt) Lr.scale(this._s.set(1, 1, 0.7));
          Lr.setPosition(aseX, aseY, aseZ);
          _w.set(0, -0.04, 0).applyMatrix4(Lr).toArray(G[1]); _w.set(0, 0.02, lyhyt ? 0.18 : s.rooli === 'kk' ? 0.34 : 0.28).applyMatrix4(Lr).toArray(G[0]);
        }
        if (!aseKasissa) {
          const t = putki ? ll : Math.min(1, Math.max(0, (k - 0.45) / 0.5)), b = t * t * (3 - 2 * t);
          kadet = this._kadet;
          for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) kadet[i][j] = G[i][j] + (F[i][j] - G[i][j]) * b;
        }
        // the weapon on the ground: beside the thigh (on the back / face down), behind the back (on the side)
        if (tapa === 2) { maaX = 0.1 * s._sivu; maaZ = -0.5 - 0.15 * h2; maaY = PI / 2 + (h3 - 0.5); }
        else { const sv = peili ? -1 : 1, a = sv * (0.1 + 0.35 * h3); maaX = sv * (0.5 + 0.2 * h2); maaZ = (tapa === 0 ? -0.3 : 0.3) * (0.6 + h4); maaY = h5 > 0.5 ? PI - a : a; }   // the muzzle angled away from him
        // the dead end up pointing every which way (turning as they fall); then tip over, pivoting at the feet and
        // sliding back so the body ends up centred on (x, z)
        if (kuollut) J.multiply(K.makeRotationY((h5 - 0.5) * 0.8 * k));
        this._J0.copy(J);
        const lentaa = s.lento ? s.lento.y : 0, pyorii = s.lento ? (aika - s.kuoli) * 9 : 0;
        if (tapa === 2) {
          const sv = s._sivu;
          J.multiply(this._T.makeTranslation(-0.88 * k * sv, 0.17 * k + lentaa, 0)).multiply(K.makeRotationZ(-sv * k * PI / 2 + pyorii));
        } else {
          const sv = tapa === 0 ? 1 : -1;
          J.multiply(this._T.makeTranslation(0, (tapa === 0 ? 0.13 : 0.25) * k + lentaa, -0.86 * k * sv)).multiply(K.makeRotationX(sv * k * PI / 2 + pyorii));
        }
      } else if (makaa) {
        // ---- prone (alive): body flat along +z, head up, rifle forward; crawling alternates arms and legs
        const ryomii = s.liikkuu ? aika * 4 + s.vaihe : 0, r1 = s.liikkuu ? Math.sin(ryomii) : 0;
        hipY = 0.15; nojaa = PI / 2 - 0.06; paaX = -1.22; kalt = r1 * 0.06;
        jalka[0][0] = -PI / 2 + 0.06 + 0.12 * r1; jalka[0][1] = 0.12 + 0.5 * Math.max(0, r1); jalka[0][2] = 0.16;
        jalka[1][0] = -PI / 2 + 0.06 - 0.12 * r1; jalka[1][1] = 0.12 + 0.5 * Math.max(0, -r1); jalka[1][2] = 0.16;
        aseY = 0.24 + 0.02 * r1; aseZ = 0.78 + 0.06 * r1; aseX = 0.09; aseRx = -0.03;
        if (putki) { aseY = 0.3; aseZ = 0.75; }
      } else {
        // ---- on the feet: stand, walk, run, kneel, crouch-walk
        const kyykky = s.asento === 'kyykky', liikkuu = s.liikkuu, juoksee = liikkuu && s.juoksee;
        const tahtaa = s.kohde && s.kohdeNakyy && !juoksee;
        const rekyyli = Math.max(0, 1 - (aika - (s._ampui ?? -9)) / 0.11);
        const f = juoksee ? 9.5 : kyykky ? 7 : 7.5, ph = liikkuu ? aika * f + s.vaihe : 0;
        if (liikkuu) {
          const A = juoksee ? 0.72 : kyykky ? 0.38 : 0.48, Bk = juoksee ? 1.45 : kyykky ? 0.6 : 0.75, b0 = kyykky ? 0.55 : 0, k0 = kyykky ? 1.0 : juoksee ? 0.18 : 0.08;
          for (let i = 0; i < 2; i++) {
            const fi = ph + i * PI;
            jalka[i][0] = b0 + A * Math.sin(fi);
            jalka[i][1] = k0 + Bk * Math.max(0, Math.cos(fi)) ** 1.5;
            jalka[i][2] = 0.03;
          }
          nojaa = juoksee ? 0.22 : kyykky ? 0.42 : 0.06;
          kierto = Math.sin(ph) * (juoksee ? 0.16 : 0.08);
        } else if (kyykky) {     // kneel: right foot forward, left knee on the ground
          jalka[1][0] = PI / 2 - 0.12; jalka[1][1] = PI / 2 - 0.12; jalka[1][2] = 0.08;
          jalka[0][0] = 0.12; jalka[0][1] = PI / 2 + 0.12; jalka[0][2] = 0.06;
          nojaa = 0.12;
        } else {                 // stand: weight on one leg, breathing
          const hengitys = Math.sin(aika * 1.8 + s.vaihe);
          jalka[0][0] = -0.05; jalka[0][2] = 0.07; jalka[1][0] = 0.08; jalka[1][1] = 0.06; jalka[1][2] = 0.05;
          nojaa = 0.03 + hengitys * 0.01; kalt = 0.02;
        }
        // hip height from the legs: the lowest foot stands on the ground (sole 0.02 below the shin end)
        hipY = 0;
        for (const [t, b] of jalka) hipY = Math.max(hipY, REISI * Math.cos(t) + SAARI * Math.cos(t - b));
        if (!liikkuu && kyykky) hipY = REISI * Math.cos(jalka[0][0]) + 0.06;
        if (juoksee) hipY += 0.04 * Math.max(0, Math.sin(2 * ph));
        nojaa -= rekyyli * 0.05;
        const nyrkki = Math.max(0, 1 - (aika - (s._osumaAika ?? -9)) / 0.3);   // hit: the torso and head snap back
        nojaa -= 0.32 * nyrkki * nyrkki; paaX -= 0.4 * nyrkki; kalt += 0.12 * nyrkki * (s.id % 2 ? 1 : -1);
        // the weapon: shoulder pocket from the torso, then aim / low ready / port arms
        if (tahtaa) {
          aseX = 0.1; aseY = hipY + 0.52; aseZ = 0.3 + Math.sin(nojaa) * 0.5 - rekyyli * 0.07; aseRx = -rekyyli * 0.14;
          paaX += 0.22; paaZ = -0.12; kierto += 0.12;
          if (putki) { aseX = 0.14; aseY = hipY + 0.6; aseZ = 0.12 + Math.sin(nojaa) * 0.5; }
        } else if (juoksee) {
          const h = Math.sin(ph);
          aseX = 0.06; aseY = hipY + 0.42 + 0.02 * Math.cos(2 * ph); aseZ = 0.26 + Math.sin(nojaa) * 0.4; aseRx = -0.4 + 0.05 * h; aseRy = -0.85; aseRz = 0.5;
          paaX -= 0.1;
        } else {
          const h = liikkuu ? Math.sin(ph) : 0;
          aseX = 0.13; aseY = hipY + 0.36 + 0.015 * h; aseZ = 0.22 + Math.sin(nojaa) * 0.4; aseRx = 0.55 + 0.04 * h; aseRy = -0.32;
        }
        if (putki && !tahtaa) { aseKasissa = false; kadet = [[-0.2, hipY - 0.02, 0.04 + 0.08 * Math.sin(ph)], [0.2, hipY - 0.02, 0.04 - 0.08 * Math.sin(ph)]]; }
        if (raahaa) {          // bent over, the left hand drags the casualty by the collar behind him, rifle low in the right
          nojaa += 0.3; kalt -= 0.08; vasen = [-0.18, 0.5, -0.62];
          aseRx = 0.9; aseRy = -0.1; aseY = hipY + 0.2; aseZ = 0.25;
        }
        if (hoitaa || heitin) {   // kneel
          jalka[1][0] = PI / 2 - 0.12; jalka[1][1] = PI / 2 - 0.12; jalka[1][2] = 0.08;
          jalka[0][0] = 0.12; jalka[0][1] = PI / 2 + 0.12; jalka[0][2] = 0.06;
          hipY = REISI * Math.cos(jalka[0][0]) + 0.06;
        }
        if (hoitaa) {          // both hands on the casualty: pressing a wound / bandaging
          nojaa = 0.62; paaX = 0.35; kierto = 0; aseKasissa = false; selkaan = true;
          const pumppu = Math.sin(aika * 7 + s.vaihe) * 0.035;
          kadet = [[-0.1, 0.2 + pumppu, 0.62], [0.12, 0.2 + pumppu, 0.58]];
        }
        if (heitin) {          // mortar on its base plate in front, hands on the tube; the round goes in at the muzzle
          nojaa = 0.25; aseKasissa = false; selkaan = true;
        }
      }
      // ------------------------------------------------------------------ write the parts
      this._nivel(B, J, 0, hipY, hipZ, nojaa, kierto, kalt);
      this.vartalo.setMatrixAt(n, B);
      this._nivel(K, B, 0, 0.585, 0.01, paaX, paaY, paaZ);
      this.paa.setMatrixAt(n, K); this.silmat.setMatrixAt(n, K);
      if (!kuollut && (s.ryhma?.taso || 0) >= 2) this.raita.setMatrixAt(nk++, K);
      for (let i = 0; i < 2; i++) {
        const sv = i ? 1 : -1, [t, b, sp] = jalka[i];
        this._nivel(this._m, J, sv * 0.095, hipY, hipZ, -t, 0, sv * sp);
        this.reisi.setMatrixAt(2 * n + i, this._m);
        this._nivel(this._L, this._m, 0, -REISI, 0, b);
        this.saari.setMatrixAt(2 * n + i, this._L);
      }
      // weapon (local) and the hands on it
      const L = this._L;
      let piirretty = false;   // weapon matrix written into W this frame
      let laasti = false;
      if (heitin) {
        // tube pitched 55 degrees up, base on the ground ahead of the knees
        L.makeRotationFromEuler(this._e.set(-0.96, 0, 0, 'YXZ')).setPosition(0.02, 0.28, 0.78);
        this._W2 = this._W2 || new V.Matrix4(); this._W2.multiplyMatrices(J, L); laasti = true;
        const lataa = aika - (s._ampui ?? -9) < 0.7;
        H[1].set(0.05, 0.1, lataa ? 0.52 : 0.15).applyMatrix4(L); H[0].set(-0.06, 0.12, lataa ? 0.5 : 0.0).applyMatrix4(L);
      }
      if (aseKasissa) {
        L.makeRotationFromEuler(this._e.set(aseRx, aseRy, aseRz, 'YXZ'));
        if (lyhyt && !putki) L.scale(this._s.set(1, 1, 0.7));
        L.setPosition(aseX, aseY, aseZ);
        W.multiplyMatrices(J, L); piirretty = true;
        if (putki) { H[1].set(0, -0.04, 0).applyMatrix4(L); H[0].set(-0.07, 0.04, 0.12).applyMatrix4(L); }
        else { H[1].set(0, -0.04, 0).applyMatrix4(L); H[0].set(0, 0.02, lyhyt ? 0.18 : kk ? 0.34 : 0.28).applyMatrix4(L); }
      } else {
        if (aseMaassa || pudotus >= 0) {   // dropped beside the body, lying on its side
          this._nivel(W, this._J0, maaX, 0.04, maaZ, 0, maaY, PI / 2);
          if (lyhyt && !putki) W.multiply(this._T.makeScale(1, 1, 0.7));
          if (pudotus >= 0) {   // still falling: from his hands (the launcher: his back) down to where it lands
            const Wa = this._Wa, u = pudotus;
            if (putki) this._nivel(Wa, B, 0.05, 0.25, -0.34, -0.9, 0, 0.5); else Wa.multiplyMatrices(J, this._Lr);
            Wa.decompose(_pa, _qa, _sa); W.decompose(_pb, _qb, _sb);
            W.compose(_pa.lerp(_pb, u * u), _qa.slerp(_qb, Math.min(1, u * 1.4)), _sa.lerp(_sb, u));
          }
          piirretty = true;
        } else if ((putki || selkaan) && !kuollut) { this._nivel(W, B, 0.05, 0.25, -0.34, -0.9, 0, 0.5); piirretty = true; }   // slung across the back
        if (!laasti) { H[0].fromArray(kadet ? kadet[0] : [-0.2, hipY, 0.05]); H[1].fromArray(kadet ? kadet[1] : [0.2, hipY, 0.05]); }
      }
      if (vasen) H[0].fromArray(vasen);
      const tyhja = this._m.makeScale(0, 0, 0);
      if (putki) { if (piirretty) this.putki.setMatrixAt(np++, W); this.ase.setMatrixAt(n, tyhja); }
      else if (kk) { this.ase.setMatrixAt(n, tyhja); if (piirretty) this.kkAse.setMatrixAt(nkk++, W); }
      else this.ase.setMatrixAt(n, piirretty ? W : tyhja);
      if (laasti) this.putki.setMatrixAt(np++, this._W2);
      // arms: two-bone IK from the shoulders (torso frame) to the hands
      this._T.makeRotationFromEuler(this._e.set(nojaa, kierto, kalt, 'YXZ')).setPosition(0, hipY, hipZ);
      for (let i = 0; i < 2; i++) {
        const sv = i ? 1 : -1;
        S[i].set(sv * 0.2, 0.5, 0.0).applyMatrix4(this._T);
        kyynarpaa(E, S[i], H[i], OLKA, KYYNAR, sv);
        this._raaja(this.olka, 2 * n + i, S[i], E);
        this._raaja(this.kyynar, 2 * n + i, E, H[i]);
      }
      // ------------------------------------------------------------------ colours, rings
      if (yo && !kuollut && !s.valittu) {
        this._m.makeTranslation(s.x + ox, s.y + 0.07, s.z + oz);
        this.yorenkaat.setMatrixAt(ny, this._m); this.yorenkaat.setColorAt(ny, c.set(PUOLEN_VARI[p])); ny++;
      }
      const lieju = kuollut ? 0.6 : 1, v = VAATE[p], kp = KYPARA[p];
      this.vartalo.setColorAt(n, c.setRGB(v[0] * lieju, v[1] * lieju, v[2] * lieju));
      this.paa.setColorAt(n, (s.rooli === 'laakari') ? c.setRGB(0.8 * lieju, 0.8 * lieju, 0.77 * lieju) : c.setRGB(kp[0] * lieju, kp[1] * lieju, kp[2] * lieju));
      c.setRGB(v[0] * 0.86 * lieju, v[1] * 0.86 * lieju, v[2] * 0.86 * lieju);
      for (const m of [this.reisi, this.saari]) { m.setColorAt(2 * n, c); m.setColorAt(2 * n + 1, c); }
      c.multiplyScalar(0.8);   // sleeves read lighter than the torso (they face the sky): a shade darker
      for (const m of [this.olka, this.kyynar]) { m.setColorAt(2 * n, c); m.setColorAt(2 * n + 1, c); }
      this.ase.setColorAt(n, c.setRGB(0.075, 0.075, 0.07));
      for (let i = this._np0; i < np; i++) this.putki.setColorAt(i, c.setRGB(0.2, 0.22, 0.16));
      for (let i = this._nkk0; i < nkk; i++) this.kkAse.setColorAt(i, c.setRGB(0.075, 0.075, 0.07));
      const sv = SILMA[p], hehku = kuollut ? 0 : kaatunut ? 0.25 + 0.2 * Math.max(0, Math.sin(aika * 5 + s.vaihe)) : 1;
      this.silmat.setColorAt(n, c.setRGB(sv[0] * hehku + 0.02, sv[1] * hehku + 0.02, sv[2] * hehku + 0.02));
      const hv = HAAMU[p], hk = kuollut ? 0 : 1;
      c.setRGB(hv[0] * hk, hv[1] * hk, hv[2] * hk);
      for (const g of this.haamut) { if (g.kaksi) { g.h.setColorAt(2 * n, c); g.h.setColorAt(2 * n + 1, c); } else g.h.setColorAt(n, c); }
      // hit flash: the whole figure blinks warm for a moment when a bullet or blast connects
      if (!kuollut && aika - (s._osumaAika ?? -9) < 0.14) {
        c.setRGB(1.1, 0.4, 0.28);
        this.vartalo.setColorAt(n, c); this.paa.setColorAt(n, c);
        for (const m of [this.reisi, this.saari, this.olka, this.kyynar]) { m.setColorAt(2 * n, c); m.setColorAt(2 * n + 1, c); }
      }
      if (s.valittu && s.elossa) {
        // ring: pops in when selected, colour tells the man's condition (side colour -> yellow -> red, downed = dull)
        const pop = 1 + 0.7 * Math.max(0, 1 - (performance.now() - (s._valAika || 0)) / 170);
        this._m.makeScale(pop, 1, pop).setPosition(s.x + ox, s.y + 0.06, s.z + oz);
        this.renkaat.setMatrixAt(nr, this._m);
        const kunto = s.hp / s.hpMax;
        this.renkaat.setColorAt(nr, c.set(s.tila === 'kaatunut' ? '#9a8450' : kunto > 0.6 ? PUOLEN_VARI[p] : kunto > 0.3 ? '#e8d060' : '#ff6a40'));
        nr++;
      }
      n++;
    }
    const valmis = (m, k) => { m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };
    for (const m of [this.vartalo, this.paa, this.ase, this.silmat]) valmis(m, n);
    for (const m of [this.reisi, this.saari, this.olka, this.kyynar]) valmis(m, 2 * n);
    valmis(this.putki, np); valmis(this.kkAse, nkk); valmis(this.yorenkaat, ny); valmis(this.raita, nk); valmis(this.renkaat, nr);
    for (const g of this.haamut) { g.h.count = g.kaksi ? 2 * n : n; g.h.instanceColor.needsUpdate = true; }
    this.keilat.paivita(sotilaat, nakyvissa, aika);
  }
}

/** Box with rounded edges (radius r) and smooth normals; w/h/d as BoxGeometry. Used by the vehicles. */
export function pyoreaLaatikko(w, h, d, r = 0.15, s = 5) {
  const f = 1 / s, g = new V.BoxGeometry(w, h, d, s, s, s), p = g.attributes.position, nn = g.attributes.normal;
  const pu = [w / 2, h / 2, d / 2], rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3), sis = pu.map((q) => q - rr);
  const v = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
    for (let a = 0; a < 3; a++) {   // put the segment lines into the rounding zone: the middle segment flat, beyond it the arc
      const t = v[a] / pu[a], at = Math.abs(t);
      v[a] = Math.sign(t) * (at <= f + 1e-4 ? at / f * sis[a] : sis[a] + (at - f) / (1 - f) * rr);
      c[a] = Math.max(-sis[a], Math.min(sis[a], v[a]));
    }
    const dx = v[0] - c[0], dy = v[1] - c[1], dz = v[2] - c[2], l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) { p.setXYZ(i, c[0] + dx / l * rr, c[1] + dy / l * rr, c[2] + dz / l * rr); nn.setXYZ(i, dx / l, dy / l, dz / l); }
  }
  return g;
}
/** Narrows a (translated) geometry upwards between heights y0..y1: x by kx, z by kz around zc (cabins, turrets). */
export function kavenna(g, y0, y1, kx, kz = 0, zc = 0) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i); if (y <= y0) continue;
    const t = Math.min(1, (y - y0) / (y1 - y0));
    p.setX(i, p.getX(i) * (1 - kx * t)); p.setZ(i, zc + (p.getZ(i) - zc) * (1 - kz * t));
  }
  return g;   // the smooth normals of the rounded box are kept (a 10–20 % taper barely bends them)
}
