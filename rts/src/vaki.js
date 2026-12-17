// The people of the neighbourhood as instanced parts: two-segment legs and arms that bend at knee and elbow, a jacket
// torso, a head with a face, five kinds of hair and headgear, bags, cans, cigarettes, umbrellas and dogs. One draw call
// per part however many people there are; off-screen people are skipped and the smallest parts dropped far away.
// Drawing only – what people do is in siviilit.js. A person faces their local +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = THREE, PI = Math.PI;

/** One piece of a part: a geometry moved into place with a vertex shade (multiplies the instance colour). */
function pala(g, x = 0, y = 0, z = 0, k = 1, rx = 0, sx = 1, sy = 1, sz = 1) {
  const u = g.index ? g.toNonIndexed() : g;
  u.deleteAttribute('uv');
  u.scale(sx, sy, sz); if (rx) u.rotateX(rx); u.translate(x, y, z);
  const n = u.attributes.position.count, c = new Float32Array(n * 3), v = Array.isArray(k) ? k : [k, k, k];
  for (let i = 0; i < n; i++) c.set(v, i * 3);
  u.setAttribute('color', new V.BufferAttribute(c, 3));
  return u;
}
const osat = (...p) => mergeGeometries(p);
const lierio = (r1, r2, h, s = 8) => new V.CylinderGeometry(r1, r2, h, s);
const laatikko = (x, y, z) => new V.BoxGeometry(x, y, z);
const pallo = (r, w = 12, h = 9, p0 = 0, p = PI * 2, t0 = 0, t = PI) => new V.SphereGeometry(r, w, h, p0, p, t0, t);

function geometriat() {
  const torso = new V.LatheGeometry([[0.001, 0.05], [0.15, 0.06], [0.155, 0.2], [0.19, 0.37], [0.212, 0.47], [0.175, 0.545], [0.07, 0.595], [0.001, 0.6]].map(([x, y]) => new V.Vector2(x, y)), 10);
  return {
    reisi: osat(pala(lierio(0.085, 0.063, 0.45), 0, -0.215, 0)),
    saari: osat(pala(pallo(0.064, 8, 6), 0, 0, 0), pala(lierio(0.063, 0.048, 0.42), 0, -0.2, 0), pala(laatikko(0.108, 0.08, 0.24), 0, -0.425, 0.05, 0.3), pala(laatikko(0.116, 0.028, 0.25), 0, -0.456, 0.052, 2.2)),
    lantio: osat(pala(lierio(0.152, 0.135, 0.17, 10), 0, 0.02, 0, 1, 0, 1, 1, 0.72)),
    torso: osat(pala(torso, 0, 0, 0, 1, 0, 1, 1, 0.66), pala(laatikko(0.012, 0.44, 0.012), 0, 0.3, 0.132, 0.4),
      pala(lierio(0.158, 0.158, 0.045, 10), 0, 0.08, 0, 0.66, 0, 1, 1, 0.68), pala(lierio(0.072, 0.09, 0.055), 0, 0.59, 0, 0.75)),
    // head pivot = base of the neck
    paa: osat(pala(lierio(0.045, 0.052, 0.1), 0, 0.035, 0, 0.9), pala(pallo(0.108), 0, 0.175, 0, 1, 0, 0.92, 1.12, 0.97),
      pala(laatikko(0.022, 0.014, 0.01), -0.035, 0.186, 0.102, 0.08), pala(laatikko(0.022, 0.014, 0.01), 0.035, 0.186, 0.102, 0.08),
      pala(laatikko(0.036, 0.008, 0.01), -0.036, 0.209, 0.101, 0.3), pala(laatikko(0.036, 0.008, 0.01), 0.036, 0.209, 0.101, 0.3),
      pala(laatikko(0.022, 0.045, 0.032), 0, 0.158, 0.104, 0.9), pala(laatikko(0.042, 0.011, 0.01), 0, 0.118, 0.096, [0.55, 0.3, 0.3]),
      pala(laatikko(0.018, 0.04, 0.026), -0.101, 0.17, 0, 0.92), pala(laatikko(0.018, 0.04, 0.026), 0.101, 0.17, 0, 0.92)),
    lyhyet: osat(pala(pallo(0.114, 12, 6, 0, PI * 2, 0, PI * 0.46), 0, 0.178, -0.006, 1, -0.3, 0.95, 1.14, 1.02)),
    pitkat: osat(pala(pallo(0.119, 12, 6, 0, PI * 2, 0, PI * 0.46), 0, 0.178, -0.006, 1, -0.3, 0.97, 1.16, 1.04), pala(laatikko(0.2, 0.21, 0.055), 0, 0.105, -0.083), pala(laatikko(0.03, 0.17, 0.09), -0.098, 0.13, -0.03), pala(laatikko(0.03, 0.17, 0.09), 0.098, 0.13, -0.03)),
    lippis: osat(pala(pallo(0.119, 12, 6, 0, PI * 2, 0, PI * 0.45), 0, 0.195, -0.004, 1, -0.08, 0.95, 1.05, 1.02), pala(laatikko(0.105, 0.012, 0.09), 0, 0.222, 0.135, 0.8)),
    pipo: osat(pala(pallo(0.118, 12, 7, 0, PI * 2, 0, PI * 0.5), 0, 0.2, -0.008, 1, -0.2, 0.95, 1.3, 1.02), pala(lierio(0.113, 0.113, 0.035, 12), 0, 0.212, -0.006, 0.7, -0.2, 1, 1, 1.02)),
    huppu: osat(pala(pallo(0.13, 14, 9, PI / 2 + 0.95, PI * 2 - 1.9, 0, PI * 0.74), 0, 0.174, -0.016, 1, 0.12, 0.95, 1.1, 1.03)),
    olka: osat(pala(pallo(0.058, 8, 6), 0, -0.012, 0), pala(lierio(0.058, 0.048, 0.3), 0, -0.15, 0)),
    kyynar: osat(pala(pallo(0.05, 8, 6), 0, 0, 0), pala(lierio(0.05, 0.041, 0.26), 0, -0.125, 0), pala(lierio(0.045, 0.045, 0.03), 0, -0.25, 0, 0.6)),
    kammen: osat(pala(laatikko(0.052, 0.1, 0.038), 0, -0.31, 0.004)),
    raita: osat(pala(laatikko(0.006, 0.38, 0.018), 0, -0.21, 0)),
    kassi: osat(pala(laatikko(0.12, 0.27, 0.29), 0, -0.53, 0), pala(laatikko(0.012, 0.09, 0.012), 0, -0.36, -0.07, 0.6), pala(laatikko(0.012, 0.09, 0.012), 0, -0.36, 0.07, 0.6), pala(laatikko(0.125, 0.07, 0.295), 0, -0.53, 0, 0.55)),
    reppu: osat(pala(new V.CapsuleGeometry(0.095, 0.12, 3, 10), 0, 0.33, -0.165, 1, 0, 1.25, 1, 0.75), pala(laatikko(0.15, 0.11, 0.035), 0, 0.28, -0.245, 0.75)),
    tolkki: osat(pala(lierio(0.033, 0.033, 0.12, 10), 0, -0.345, 0.04), pala(lierio(0.028, 0.028, 0.01, 10), 0, -0.28, 0.04, 1.8)),
    sateenvarjo: osat(pala(new V.ConeGeometry(0.6, 0.26, 10, 1, true), 0, 1.14, 0.05), pala(lierio(0.009, 0.009, 0.72, 5), 0.02, 0.84, 0.06, 0.5)),
    koira: osat(pala(new V.CapsuleGeometry(0.115, 0.3, 3, 10), 0, 0.37, 0, 1, PI / 2), pala(lierio(0.06, 0.08, 0.17), 0, 0.46, 0.2, 1, 0.8), pala(pallo(0.088, 10, 8), 0, 0.54, 0.27),
      pala(laatikko(0.064, 0.055, 0.1), 0, 0.515, 0.37, 0.8), pala(laatikko(0.03, 0.025, 0.02), 0, 0.525, 0.425, 0.15), pala(laatikko(0.03, 0.075, 0.04), -0.052, 0.62, 0.25, 0.6), pala(laatikko(0.03, 0.075, 0.04), 0.052, 0.62, 0.25, 0.6),
      pala(laatikko(0.016, 0.016, 0.01), -0.03, 0.56, 0.352, 0.1), pala(laatikko(0.016, 0.016, 0.01), 0.03, 0.56, 0.352, 0.1), pala(lierio(0.018, 0.032, 0.2, 6), 0, 0.47, -0.3, 0.9, -0.9)),
    tassu: osat(pala(lierio(0.035, 0.024, 0.3, 6), 0, -0.14, 0), pala(laatikko(0.05, 0.03, 0.075), 0, -0.29, 0.015, 0.7)),
    remmi: osat(pala(laatikko(0.012, 0.012, 1), 0, 0, 0.5)),
    // police peaked cap, fire helmet, hi-vis vest, reflective bands, hose roll (hahmot 18.12., käsky 2)
    lakki: osat(pala(lierio(0.112, 0.112, 0.05, 12), 0, 0.255, -0.004, 0.45, 0, 1, 1, 1.06), pala(lierio(0.13, 0.112, 0.05, 12), 0, 0.297, -0.01, 1, 0, 1, 1, 1.08),
      pala(laatikko(0.15, 0.012, 0.075), 0, 0.236, 0.112, 0.25, 0.3), pala(laatikko(0.03, 0.03, 0.01), 0, 0.275, 0.122, [2.6, 2.4, 1.6])),
    palokypara: osat(pala(pallo(0.13, 12, 7, 0, PI * 2, 0, PI * 0.52), 0, 0.19, -0.01, 1, 0, 1, 0.95, 1.08), pala(lierio(0.15, 0.155, 0.014, 14), 0, 0.18, -0.03, 1, 0, 1, 1, 1.18),
      pala(laatikko(0.03, 0.035, 0.24), 0, 0.31, -0.01, 0.85), pala(lierio(0.132, 0.132, 0.03, 14), 0, 0.215, -0.01, [1.8, 1.8, 1.8], 0, 1, 1, 1.08)),
    liivi: osat(pala(new V.LatheGeometry([[0.172, 0.17], [0.205, 0.36], [0.226, 0.47], [0.196, 0.555]].map(([x, y]) => new V.Vector2(x, y)), 10), 0, 0, 0, 1, 0, 1, 1, 0.7)),
    heijastin: osat(...[[0.188, 0.25], [0.226, 0.42]].map(([r, y]) => pala(new V.LatheGeometry([new V.Vector2(r, y - 0.02), new V.Vector2(r + 0.003, y + 0.02)], 10), 0, 0, 0, 1, 0, 1, 1, 0.71))),
    letku: osat(pala(new V.TorusGeometry(0.16, 0.05, 6, 16), 0, 0.33, -0.2, 1, 0, 1, 1, 0.8), pala(new V.TorusGeometry(0.11, 0.045, 6, 14), 0, 0.33, -0.21, 0.85)),
    // a blanket round the shoulders, open in front
    viltti: osat(pala(new V.CylinderGeometry(0.17, 0.36, 0.86, 12, 1, true, 0.75, PI * 2 - 1.5), 0, 0.16, -0.015, 1, 0, 1.05, 1, 0.82), pala(new V.CylinderGeometry(0.09, 0.19, 0.12, 12, 1, true), 0, 0.63, -0.02, 0.85)),
    nalle: osat(pala(pallo(0.085, 8, 7), 0, 0.3, 0.19, 1, 0, 1, 1.2, 0.9), pala(pallo(0.062, 8, 7), 0, 0.45, 0.2), pala(pallo(0.026, 6, 5), -0.048, 0.5, 0.2), pala(pallo(0.026, 6, 5), 0.048, 0.5, 0.2),
      pala(pallo(0.03, 6, 5), 0, 0.43, 0.255, 1.5), pala(laatikko(0.012, 0.012, 0.01), -0.022, 0.47, 0.258, 0.1), pala(laatikko(0.012, 0.012, 0.01), 0.022, 0.47, 0.258, 0.1)),
  };
}

const varjostajat = new Set(['reisi', 'saari', 'lantio', 'torso', 'paa', 'koira', 'sateenvarjo', 'kassi']);
const paloja = { reisi: 2, saari: 2, olka: 2, kyynar: 2, kammen: 2, raita: 4, tassu: 4 };

export class Vaki {
  constructor(scene, kamera, maara) {
    this.kamera = kamera; this.meshit = {};
    const g = geometriat();
    const mat = new V.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const mat2 = new V.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: V.DoubleSide });
    const kaksi = new Set(['huppu', 'sateenvarjo', 'viltti', 'liivi', 'heijastin']);
    const luo = (nimi, geo, m, n) => {
      const o = new V.InstancedMesh(geo, m, n);
      o.instanceColor = new V.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      o.instanceMatrix.setUsage(V.DynamicDrawUsage); o.instanceColor.setUsage(V.DynamicDrawUsage);
      o.castShadow = varjostajat.has(nimi); o.receiveShadow = false; o.frustumCulled = false; o.count = 0; o.name = 'vaki_' + nimi;
      scene.add(o); this.meshit[nimi] = o;
    };
    for (const [nimi, geo] of Object.entries(g)) luo(nimi, geo, kaksi.has(nimi) ? mat2 : mat, maara * (paloja[nimi] || 1));
    luo('hehku', new V.SphereGeometry(0.016, 6, 4), new V.MeshBasicMaterial({ color: new V.Color(7, 2, 0.3) }), maara);
    this.meshit.hehku.instanceColor = null;
    luo('puhelin', new V.BoxGeometry(0.05, 0.09, 0.012), new V.MeshBasicMaterial({ color: new V.Color(3.2, 3.8, 4.6) }), maara);
    this.meshit.puhelin.instanceColor = null;
    this.lista = Object.values(this.meshit);
    this._M = [0, 1, 2, 3, 4, 5].map(() => new V.Matrix4()); this._T = new V.Matrix4(); this._q = new V.Quaternion(); this._e = new V.Euler(); this._p = new V.Vector3(); this._s = new V.Vector3();
    this._a = new V.Vector3(); this._b = new V.Vector3(); this._ylos = new V.Vector3(0, 1, 0);
    this.frustum = new V.Frustum(); this._pallo = new V.Sphere(new V.Vector3(), 1.6); this._v = new V.Vector3(1, 1, 1);
  }

  nayta(nakyy) { for (const m of this.lista) m.visible = nakyy; }
  alku() {
    for (const m of this.lista) m.count = 0;
    this.kamera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this._T.multiplyMatrices(this.kamera.projectionMatrix, this.kamera.matrixWorldInverse));
  }
  loppu() {
    for (const m of this.lista) {
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, m.count * 3); m.instanceColor.needsUpdate = true; }
    }
  }
  /** Distance to the camera, or -1 when (x, z) is out of view. */
  etaisyys(x, y, z) {
    this._pallo.center.set(x, y + 0.9, z);
    return this.frustum.intersectsSphere(this._pallo) ? this.kamera.position.distanceTo(this._pallo.center) : -1;
  }
  _pane(nimi, M, vari) {
    const m = this.meshit[nimi], i = m.count++;
    M.toArray(m.instanceMatrix.array, i * 16);
    if (vari) { const a = m.instanceColor.array; a[i * 3] = vari.r; a[i * 3 + 1] = vari.g; a[i * 3 + 2] = vari.b; }
  }
  /** out = base * translate(x, y, z) * rotate(rx, ry, rz). */
  _nivel(out, base, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._T.makeRotationFromEuler(this._e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    return out.multiplyMatrices(base, this._T);
  }

  /** Draws one person. u = looks, a = pose (angles in radians: forward positive). lahella = draw the small parts. */
  ihminen(u, x, y, z, suunta, a, lahella) {
    const [J, B, P, R, S, K] = this._M, k = u.koko;
    J.compose(this._p.set(x, y + a.nousu * k, z), this._q.setFromEuler(this._e.set(a.makaa ? -PI / 2 : 0, suunta, a.kallis || 0, 'YXZ')), this._s.set(k * u.leveys, k, k * u.leveys));
    if (a.makaa) J.multiply(this._T.makeTranslation(0, -0.95, 0));   // lying on the back, centred on (x, y, z)
    this._nivel(B, J, 0, a.lantio, 0, a.nojaus, a.kierto || 0, 0);
    this._pane('lantio', B, u.housu); this._pane('torso', B, u.takki);
    this._nivel(P, B, 0, 0.59, 0, a.nyokkays, a.paa, 0);
    this._pane('paa', P, u.iho);
    if (u.hattu) this._pane(u.hattu, P, u.hattuVari);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, j = a.jalat[i], o = a.kadet[i];
      this._nivel(R, J, s * 0.092, a.lantio, 0, -j[0], 0, s * (a.haara || 0.02));
      this._pane('reisi', R, u.housu);
      if (u.raidat && lahella) this._pane('raita', this._nivel(K, R, s * 0.0745, 0, 0, 0, 0, -s * 0.048), u.raitaVari);
      this._nivel(S, R, 0, -0.43, 0, j[1]);
      this._pane('saari', S, u.housu);
      if (u.raidat && lahella) this._pane('raita', this._nivel(K, S, s * 0.0565, 0, 0, 0, 0, -s * 0.036), u.raitaVari);
      this._nivel(R, B, s * 0.215, 0.495, 0, -o[0], 0, s * o[2]);
      this._pane('olka', R, u.takki);
      this._nivel(S, R, 0, -0.29, 0, -o[1]);
      this._pane('kyynar', S, u.takki);
      if (lahella) this._pane('kammen', S, u.iho);
      if (i === 1) {   // the right hand carries things
        if (a.puhelin) this._pane('puhelin', this._nivel(K, S, -0.01, -0.36, 0.05));
        if (a.tolkki && lahella) this._pane('tolkki', S, u.tolkkiVari);
        if (a.tupakka) { this._pane('hehku', this._nivel(K, S, -0.02, -0.34, 0.06)); }
        if (a.kassi) { this._nivel(K, J, s * 0.34, a.lantio + 0.5, 0, a.kassiHeilu || 0); this._pane('kassi', K, u.kassiVari); }
      }
    }
    if (u.reppu) this._pane('reppu', B, u.reppuVari);
    if (u.liivi) this._pane('liivi', B, u.liiviVari);
    if (u.heijastin) this._pane('heijastin', B, u.heijastinVari);
    if (u.letku) this._pane('letku', B, u.letkuVari);
    if (u.viltti) this._pane('viltti', B, u.vilttiVari);
    if (u.nalle) this._pane('nalle', B, u.nalleVari);
    if (a.sateenvarjo) this._pane('sateenvarjo', this._nivel(K, J, 0, a.lantio + 0.08, 0), u.varjoVari);
  }

  /** A dog at (x, z) with its leash running to the owner's hand at (hx, hy, hz). */
  koira(u, x, y, z, suunta, vaihe, liikkuu, hx, hy, hz) {
    const [J, B] = this._M;
    J.compose(this._p.set(x, y + (liikkuu ? Math.abs(Math.sin(vaihe)) * 0.02 : 0), z), this._q.setFromAxisAngle(this._ylos, suunta), this._s.setScalar(u.koko));
    this._pane('koira', J, u.vari);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 0.075 : -0.075, sz = i & 2 ? 0.15 : -0.15;
      this._pane('tassu', this._nivel(B, J, sx, 0.31, sz, liikkuu ? Math.sin(vaihe + (i === 1 || i === 2 ? PI : 0)) * 0.55 : 0), u.vari);
    }
    this._a.set(x + Math.sin(suunta) * 0.17 * u.koko, y + 0.5 * u.koko, z + Math.cos(suunta) * 0.17 * u.koko); this._b.set(hx, hy, hz);
    const d = this._a.distanceTo(this._b);
    B.lookAt(this._b, this._a, this._ylos); this._q.setFromRotationMatrix(B);   // +z from the dog towards the hand
    B.compose(this._a, this._q, this._s.set(1, 1, d));
    this._pane('remmi', B, u.remmi);
  }
}
