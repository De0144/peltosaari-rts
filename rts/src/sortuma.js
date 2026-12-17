// How the towers come down (IDEAT.md #1 "Pylväikkö pettää", #2 "Torni kaatuu kuin puu").
// - The slab towers stand on a handful of load-bearing anchors in the ground floor. Blasts down there break them one by
//   one (the tower sags towards the lost ones). With more than half gone the tower SITS DOWN: its windows pop from the
//   roof to the street, the ground floor is crushed and the block drops into a low dust surge.
// - When the wounds (low holes, lost anchors) are all on one side, a tall building TOPPLES that way instead: it leans,
//   hinges over the crushed edge, snaps into segments in the air and lands on whatever is there (a long lane of rubble,
//   a hole through the neighbour's roof).
// Everything else still sinks the old way (tuho.js). The choice is made in tapa(), called from Tuho.romahda.
import * as THREE from 'three';
import { TORNI, TALO, RAJAHTEET } from './saannot.js';
import { vrng as R, clamp } from './apu.js';

/** Keeps one falling segment of a building: original (pre-animation) height between two ragged break lines.
 *  uSeg = (y0, y1, seed0, seed1); needs vMaailma (building space via uKumoa), vkohina, hash3 and murtuma in scope. */
export const SEG_GLSL = /* glsl */`
  {
    float s0 = uSeg.x + (vkohina(vec3(vMaailma.x * 0.45, uSeg.z * 5.3, vMaailma.z * 0.45)) - 0.5) * 2.4 + (hash3(floor(vec3(vMaailma.x * 1.3, uSeg.z, vMaailma.z * 1.3))) - 0.5) * 0.5;
    float s1 = uSeg.y + (vkohina(vec3(vMaailma.x * 0.45, uSeg.w * 5.3, vMaailma.z * 0.45)) - 0.5) * 2.4 + (hash3(floor(vec3(vMaailma.x * 1.3, uSeg.w, vMaailma.z * 1.3))) - 0.5) * 0.5;
    if (vMaailma.y < s0 || vMaailma.y > s1) discard;
    murtuma = min(murtuma, min(vMaailma.y - s0, s1 - vMaailma.y));
  }`;

const KERROS = 2.85;
const SUUNNAT = [[1, 0, 'itään'], [-1, 0, 'länteen'], [0, -1, 'pohjoiseen'], [0, 1, 'etelään']];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();
const _col = new THREE.Color(), _e = new THREE.Euler(), _s = new THREE.Vector3();

export class Sortumat {
  constructor(tuho, scene) {
    this.T = tuho; this.scene = scene;
    this.tornit = [];
    this.nojaavat = new Set();
    for (const id of TORNI.talot) { const t = tuho.k.talot.get(id); if (t && t.yla.length && t.bvh) this._ankkuroi(t); }
  }

  // ------------------------------------------------------------------------------------------------ anchors (#1)
  _ankkuroi(t) {
    const b = t.bbox, w = b.x1 - b.x0, h = b.z1 - b.z0, pitkaX = w >= h;
    t.ankkurit = [];
    for (const f of [1 / 6, 1 / 2, 5 / 6]) for (const puoli of [-1, 1]) {
      let x = pitkaX ? b.x0 + w * f : t.x + puoli * (w / 2 - 1.6), z = pitkaX ? t.z + puoli * (h / 2 - 1.6) : b.z0 + h * f;
      for (let k = 0; k < 6 && !this.T._sisalla(t, x, z); k++) { x += (t.x - x) * 0.2; z += (t.z - z) * 0.2; }
      t.ankkurit.push({ x, y: 1.7, z, ux: pitkaX ? 0 : puoli, uz: pitkaX ? puoli : 0, hp: TORNI.ankkuri_hp });
    }
    this.tornit.push(t);
  }

  /** A blast at (x, y, z): the anchors of nearby towers take it if it went off down by the ground floor. */
  isku(x, y, z, laji) {
    const r = RAJAHTEET[laji];
    if (!r) return;
    const ul = r.sade * TORNI.ulottuma + 1;
    for (const t of this.tornit) {
      if (t.romahtanut || y > t.leikkaus + 1.5) continue;
      const b = t.bbox;
      if (x < b.x0 - ul || x > b.x1 + ul || z < b.z0 - ul || z > b.z1 + ul) continue;
      for (const a of t.ankkurit) {
        if (a.hp <= 0) continue;
        const d = Math.hypot(a.x - x, a.y - y, a.z - z);
        if (d >= ul) continue;
        a.hp -= r.talo * (1 - d / ul);
        if (a.hp <= 0) this._pylvasKatkeaa(t, a);
      }
    }
  }

  _pylvasKatkeaa(t, a) {
    const T = this.T, ef = T.ef;
    const poissa = t.ankkurit.filter((q) => q.hp <= 0).length;
    // the facade bay in front of the column bursts open
    const o = T.k.osuma(a.x + a.ux * 14, 1.6, a.z + a.uz * 14, a.x, 1.6, a.z, null, true);
    const p = o && o.talo === t ? o.piste : { x: a.x + a.ux * 1.6, y: 1.6, z: a.z + a.uz * 1.6 };
    T.lisaaReika(t, { x: p.x, y: 1.5, z: p.z }, 1.9);
    const pv = [t.vari[0] * 0.5 + 0.3, t.vari[1] * 0.5 + 0.29, t.vari[2] * 0.5 + 0.27];
    for (let i = 0; i < 16; i++) {
      const nop = 4 + R() * 9, sivu = (R() - 0.5) * 5;
      ef.savu.lisaa({ x: p.x + a.ux * 0.5 - a.uz * sivu * 0.3, y: 0.4 + R() * 2.2, z: p.z + a.uz * 0.5 + a.ux * sivu * 0.3, vx: a.ux * nop - a.uz * sivu, vy: 0.2 + R() * 1.2, vz: a.uz * nop + a.ux * sivu,
        vastus: 1.1, nousu: 0.04, elin: 6 + R() * 5, k0: 0.9, k1: 4 + R() * 3, a: 0.5, hav: 0.3, c0: pv, maa: true });
    }
    for (let i = 0; i < 3; i++) ef.pilvet.lisaa({ x: p.x + a.ux, y: 1 + R() * 1.4, z: p.z + a.uz, vx: a.ux * (3 + R() * 4), vy: 0.4, vz: a.uz * (3 + R() * 4), vastus: 1.2, nousu: 0.04, elin: 4 + R() * 2, k0: 0.9, k1: 2.6 + R(), a: 0.7, hav: 0.3, litea: 0.7, c0: pv, c1: pv, maa: true });
    if (T.fys) for (let i = 0; i < 9; i++) {   // the column itself: stubs of concrete and the cladding
      const hk = 0.18 + R() * 0.3, pitka = i < 3;
      T.fys.pala({ x: p.x + a.ux * 0.6 + (R() - 0.5), y: 0.6 + R() * 2.2, z: p.z + a.uz * 0.6 + (R() - 0.5), hx: hk, hy: pitka ? 0.5 + R() * 0.5 : hk * 0.7, hz: hk,
        vx: a.ux * (2 + R() * 5) + (R() - 0.5) * 2, vy: 1 + R() * 3, vz: a.uz * (2 + R() * 5) + (R() - 0.5) * 2, vari: i % 2 ? [0.4, 0.39, 0.37] : T.murskaVari(t), tiheys: 2.4 });
    }
    for (let i = 0; i < 10; i++)   // rebar snapping
      ef.tuli.lisaa({ x: p.x, y: 0.8 + R() * 2, z: p.z, vx: a.ux * (2 + R() * 6) + (R() - 0.5) * 4, vy: 1 + R() * 4, vz: a.uz * (2 + R() * 6) + (R() - 0.5) * 4, nousu: -9.8, vastus: 0.4, elin: 0.5 + R() * 0.6, k0: 0.09, k1: 0.03, a: 1, hav: 0.4, c0: [1, 0.85, 0.5], c1: [1, 0.4, 0.1], tuuli: 0 });
    ef.aani?.narahdus?.(p.x, 1.6, p.z, 1);
    ef.aani?.talonReika?.(p.x, 1.6, p.z, 'tykki');
    ef.tarisee = Math.min(3, ef.tarisee + 0.35);
    this._nojaa(t);
    T.tapahtumat.push({ tyyppi: 'pylvas', talo: t, poissa, yhteensa: t.ankkurit.length });
    if (poissa > t.ankkurit.length * TORNI.pettaa && !t._pettaa) {
      t._pettaa = true;
      // a breath before it goes: the frame groans, dust shakes off every ledge
      for (let i = 0; i < 4; i++) T.viiveet.push({ t: 0.15 + i * 0.22, f: () => { if (!t.romahtanut) this._varina(t); } });
      T.viiveet.push({ t: TORNI.viive, f: () => { if (!t.romahtanut) T.romahda(t); } });
    }
  }

  /** Dust shaken off the roof edge and the ledges, a groan. */
  _varina(t) {
    const ef = this.T.ef, b = t.bbox;
    for (let i = 0; i < 10; i++) {
      const [x, z, nx, nz] = this._reunapiste(b, R() * 4, R());
      ef.savu.lisaa({ x: x + nx * 0.4, y: 3 + R() * (t.korkeus - 3), z: z + nz * 0.4, vx: nx * 0.6, vy: -1.5 - R() * 2, vz: nz * 0.6, vastus: 0.8, elin: 3 + R() * 2.5, k0: 0.5, k1: 2.4, a: 0.4, hav: 0.4, c0: t.vari, maa: true });
    }
    const [x, z] = this._reunapiste(b, R() * 4, R());
    ef.aani?.narahdus?.(x, t.korkeus * 0.5, z, 1);
    ef.tarisee = Math.min(3, ef.tarisee + 0.12);
  }

  _reunapiste(b, puoli, f) {
    puoli = Math.floor(puoli) % 4;
    if (puoli === 0) return [b.x0 + (b.x1 - b.x0) * f, b.z0, 0, -1];
    if (puoli === 1) return [b.x0 + (b.x1 - b.x0) * f, b.z1, 0, 1];
    if (puoli === 2) return [b.x0, b.z0 + (b.z1 - b.z0) * f, -1, 0];
    return [b.x1, b.z0 + (b.z1 - b.z0) * f, 1, 0];
  }

  /** The tower sags towards its lost anchors (a degree at most): pivot on the far edge, so the near side sinks into the ground floor. */
  _nojaa(t) {
    const b = t.bbox, hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2;
    let vx = 0, vz = 0;
    for (const a of t.ankkurit) if (a.hp <= 0) { vx += (a.x - t.x) / hx; vz += (a.z - t.z) / hz; }
    const l = Math.hypot(vx, vz);
    t._noja ??= { x: 0, z: 0, kulma: 0, nyt: 0, w: 0 };
    if (l > 0.3) { t._noja.x = vx / l; t._noja.z = vz / l; }
    t._noja.kulma = Math.min(TORNI.noja_max, l * TORNI.noja_askel);
    t._noja.w += 0.02;   // a jolt: the spring below overshoots and settles
    this.nojaavat.add(t);
  }

  _nojaMatriisi(t, M) {
    const n = t._noja;
    if (!n || !n.nyt) return M.identity();
    const b = t.bbox, px = t.x - n.x * (b.x1 - b.x0) / 2, pz = t.z - n.z * (b.z1 - b.z0) / 2;
    return M.makeTranslation(px, t.leikkaus, pz).multiply(_m2.makeRotationAxis(_v.set(n.z, 0, -n.x), n.nyt)).multiply(_m3.makeTranslation(-px, -t.leikkaus, -pz));
  }

  _asetaYla(t, M) {
    for (const m of t.yla) { m.matrix.multiplyMatrices(M, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
    for (const m of t.muut) { m.matrix.multiplyMatrices(M, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
  }

  // ------------------------------------------------------------------------------------------------ which way it goes
  /** 'vajoaa' (the plain sink), 'istuu' (anchors gone all round) or 'kaatuu' (wounded on one side; sets t._kaatuu). */
  tapa(t) {
    const korkea = t.korkeus >= TORNI.kaatuu_korkeus && t.yla.length > 0;
    const ank = t.ankkurit, poissa = ank ? ank.filter((a) => a.hp <= 0).length : 0;
    if (!korkea && !poissa) return 'vajoaa';
    const b = t.bbox, hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2;
    let vx = 0, vz = 0, paino = 0;
    const lisaa = (x, z, w) => { vx += w * clamp((x - t.x) / hx, -1, 1); vz += w * clamp((z - t.z) / hz, -1, 1); paino += w; };
    for (const h of t.reiat) lisaa(h.x, h.z, h.s * clamp(1.25 - h.y / t.korkeus, 0.25, 1.25));   // low holes weigh more
    if (ank) for (const a of ank) if (a.hp <= 0) lisaa(a.x, a.z, 3.5);
    const eps = paino > 0 ? Math.hypot(vx, vz) / paino : 0;
    if (korkea && paino >= TORNI.kaatuu_paino && eps > TORNI.kaatuu_epasym) {
      const s = Math.abs(vx) >= Math.abs(vz) ? (vx > 0 ? SUUNNAT[0] : SUUNNAT[1]) : (vz < 0 ? SUUNNAT[2] : SUUNNAT[3]);
      t._kaatuu = { x: s[0], z: s[1], nimi: s[2] };
      return 'kaatuu';
    }
    return ank && poissa > ank.length * TORNI.pettaa ? 'istuu' : 'vajoaa';
  }

  /** Called from Tuho.romahda for the special ways down. */
  aloita(c) {
    const t = c.t;
    this.nojaavat.delete(t);
    c.vaalea = [t.vari[0] * 0.6 + 0.32, t.vari[1] * 0.6 + 0.3, t.vari[2] * 0.6 + 0.28];
    if (c.tapa === 'istuu') {
      this._ikkunaketju(t, 1.1);
      if (!this.T.ef.aani?.sortuma?.('istahdus', t.x, t.z, { korkeus: t.korkeus, ketju: 1.1, alku: 1.15, kesto: 3 })) this.T.ef.aani?.romahdus?.(t.x, t.z, t.korkeus);
    } else this._aloitaKaato(c);
  }

  /** Returns true when the collapse is over. */
  paivita(c, dt) { return c.tapa === 'istuu' ? this._istuu(c, dt) : this._kaatuu(c, dt); }

  /** Per frame, outside collapses: the sag of towers that have lost anchors eases in with a small overshoot. */
  paivitaNojat(dt) {
    for (const t of this.nojaavat) {
      const n = t._noja;
      n.w += ((n.kulma - n.nyt) * 60 - n.w * 9) * dt;
      n.nyt += n.w * dt;
      this._asetaYla(t, this._nojaMatriisi(t, _m));
      if (Math.abs(n.kulma - n.nyt) < 1e-5 && Math.abs(n.w) < 1e-5) this.nojaavat.delete(t);
    }
  }

  /** Glass bursting out floor by floor from the roof down (the shader breaks the panes with uKetju). */
  _ikkunaketju(t, kesto) {
    const T = this.T, b = t.bbox, r = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 10;
    for (let y = t.korkeus - 1.4; y > 3.5; y -= KERROS) {
      T.viiveet.push({ t: (1 - y / t.korkeus) * kesto, f: () => {
        for (let i = 0; i < 4; i++) {
          const a = R() * 6.283;
          const o = T.k.osuma(t.x + Math.cos(a) * r, y, t.z + Math.sin(a) * r, t.x + (R() - 0.5) * 6, y, t.z + (R() - 0.5) * 6, null, true);
          if (!o || o.talo !== t || !o.normaali) continue;
          T._lasisade(o.piste, o.normaali.x, o.normaali.z);
          T.ef.savu.lisaa({ x: o.piste.x + o.normaali.x * 0.5, y, z: o.piste.z + o.normaali.z * 0.5, vx: o.normaali.x * (2 + R() * 2), vy: -0.5, vz: o.normaali.z * (2 + R() * 2), vastus: 2, elin: 2.5 + R() * 2, k0: 0.5, k1: 2.2, a: 0.4, hav: 0.35, c0: t.vari, maa: true });
        }
      } });
    }
  }

  // ------------------------------------------------------------------------------------------------ sits down (#1)
  /** Low dust surge out of the ground floor, hard along the streets. */
  _vyory(t, vari, voima = 1) {
    const ef = this.T.ef, b = t.bbox;
    const c = [vari[0] * 0.7 + 0.06, vari[1] * 0.7 + 0.06, vari[2] * 0.7 + 0.06], tumma = [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7];
    const n = Math.round(clamp(((b.x1 - b.x0) + (b.z1 - b.z0)) * 3.2, 80, 200) * voima);
    for (let i = 0; i < n; i++) {
      // an unbroken front: evenly round the footprint, the fastest puffs big from the start, slower ones filling in behind
      const [x, z, nx, nz] = this._reunapiste(b, i, ((i >> 2) + R()) / (n >> 2));
      const etu = i % 3 === 0, nop = (etu ? 19 + R() * 5 : 8 + R() * 11) * voima, sivu = (R() - 0.5) * 5;
      ef.savu.lisaa({ x, y: 0.5 + R() * 2.2, z, vx: nx * nop - nz * sivu, vy: R() * 0.4, vz: nz * nop + nx * sivu, vastus: 0.6, nousu: 0.03,
        elin: 10 + R() * 8, k0: etu ? 3 + R() : 1.6 + R(), k1: 7 + R() * 5, a: 0.3, hav: 0.3, c0: tumma, c1: c, maa: true, tuuli: 0.5 });
      if (i % 4 === 0) ef.pilvet.lisaa({ x, y: 0.9 + R() * 1.4, z, vx: nx * nop * 0.75 - nz * sivu, vy: 0.2, vz: nz * nop * 0.75 + nx * sivu, vastus: 0.75, nousu: 0.03,
        elin: 6 + R() * 5, k0: 1.1 + R() * 0.8, k1: 3.2 + R() * 2.4, a: i % 12 === 0 ? 0.95 : 0.45, hav: 0.35, litea: 0.55, c0: tumma, c1: c, maa: true });
    }
  }

  _istuu(c, dt) {
    const T = this.T, t = c.t, b = t.bbox, ALKU = 1.15, KESTO = 3.0;
    c.ika += dt;
    t.u.uKetju.value = t.korkeus + 2 - clamp(c.ika / 1.1, 0, 1) * (t.korkeus + 6);
    const esi = clamp(c.ika / ALKU, 0, 1), s = clamp((c.ika - ALKU) / KESTO, 0, 1);
    const painuma = esi * esi * 0.5, pudotus = painuma + Math.pow(s, 2.1) * (t.korkeus - t.leikkaus + 3);
    t.u.uLasku.value = pudotus;
    const rav = s > 0 ? (1 - s) * 0.28 : 0.03 + esi * 0.1;
    const M = _m.makeTranslation((R() - 0.5) * rav, -pudotus, (R() - 0.5) * rav).multiply(this._nojaMatriisi(t, new THREE.Matrix4()));
    this._asetaYla(t, M);
    const sy = Math.max(0.1, 1 - painuma / t.leikkaus - s * 0.78);
    const A = _m.makeTranslation(t.x, 0, t.z).multiply(_m2.makeScale(1, sy, 1)).multiply(_m3.makeTranslation(-t.x, 0, -t.z));
    for (const m of t.ala) { m.matrix.multiplyMatrices(A, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
    // before the drop: the ground floor spits dust; from the drop on: the surge
    c.aj = (c.aj || 0) - dt;
    if (c.aj <= 0 && s < 0.75) {
      c.aj = 0.07;
      const maara = s > 0 ? 7 : 2 + Math.round(esi * 3);
      for (let i = 0; i < maara; i++) {
        const [x, z, nx, nz] = this._reunapiste(b, R() * 4, R());
        const nop = s > 0 ? 9 + R() * 12 : 2 + R() * 4;
        T.ef.savu.lisaa({ x, y: 0.4 + R() * 2.2, z, vx: nx * nop + (R() - 0.5) * 3, vy: R() * 0.8, vz: nz * nop + (R() - 0.5) * 3, vastus: 0.7, nousu: 0.04,
          elin: 8 + R() * 6, k0: 1 + R(), k1: 5 + R() * 4, a: 0.3, hav: 0.3, c0: [c.vaalea[0] * 0.6, c.vaalea[1] * 0.6, c.vaalea[2] * 0.6], c1: c.vaalea, maa: true });
      }
      if (T.fys && s > 0) for (let i = 0; i < 3; i++) {   // the crushed floor squirts out at the base
        const [x, z, nx, nz] = this._reunapiste(b, R() * 4, R());
        const laatta = R() < 0.4, hk = laatta ? 0.4 + R() * 0.9 : 0.15 + R() * R() * 0.7;
        T.fys.pala({ x: x + nx * 0.5, y: 0.5 + R() * 2.5, z: z + nz * 0.5, hx: hk, hy: laatta ? 0.08 + R() * 0.1 : hk * 0.7, hz: hk * (0.6 + R() * 0.5),
          vx: nx * (3 + R() * 7) + (R() - 0.5) * 2, vy: R() * 3, vz: nz * (3 + R() * 7) + (R() - 0.5) * 2, vari: T.murskaVari(t), tiheys: 2.4 });
      }
    }
    if (!c.pudonnut && c.ika >= ALKU) {
      c.pudonnut = true;
      this._vyory(t, c.vaalea);
      T.ef.romahdus(t, c.vaalea, t.vari);
    }
    if (!c.raunioTehty && s > 0.4) { c.raunioTehty = true; for (const m of t.sisa) m.visible = false; T._rauniot(t); }
    if (s < 1) return false;
    for (const m of [...t.yla, ...t.muut]) m.visible = false;
    t.u.uVaurio.value = 1;
    this._vyory(t, c.vaalea, 0.6);
    T.ef.polyaalto(t, t.vari);
    T._paineaalto(t);
    return true;
  }

  // ------------------------------------------------------------------------------------------------ topples (#2)
  _segMat(mat, t, seg) {
    const yksi = (m) => {
      let s = seg.matit.get(m);
      if (!s) { s = this.T.patchaa(m.userData.alkup || m, t, seg); seg.matit.set(m, s); }
      return s;
    };
    return Array.isArray(mat) ? mat.map(yksi) : yksi(mat);
  }

  _varjoMat(seg) {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    const kohina = this.T.KOHINA;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uKumoa = seg.uKumoa; sh.uniforms.uSeg = seg.uSeg;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMaailma; uniform mat4 uKumoa;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vMaailma = (uKumoa * modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec4 uSeg; varying vec3 vMaailma;\n${kohina}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n  float murtuma = 1000.0;${SEG_GLSL}`);
    };
    m.customProgramCacheKey = () => 'talo-varjosegmentti';
    return m;
  }

  /** Floor slab that closes a broken end: 1 m cells of the footprint (so L-shaped plans work too). */
  _kansiGeo(t) {
    const b = t.bbox, pos = [], col = [];
    const sis = (x, z) => this.T._sisalla(t, x, z);
    for (let x = Math.floor(b.x0) + 0.5; x < b.x1; x++) for (let z = Math.floor(b.z0) + 0.5; z < b.z1; z++) {
      if (!sis(x - 0.45, z - 0.45) || !sis(x + 0.45, z - 0.45) || !sis(x - 0.45, z + 0.45) || !sis(x + 0.45, z + 0.45)) continue;
      const g = 0.2 + R() * 0.16;
      for (const [dx, dz] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [0.5, -0.5]]) { pos.push(x + dx, 0, z + dz); col.push(g, g * 0.97, g * 0.93); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }

  _aloitaKaato(c) {
    const T = this.T, t = c.t, b = t.bbox, d = t._kaatuu;
    const ulos = d.x ? (b.x1 - b.x0) / 2 : (b.z1 - b.z0) / 2, H = t.korkeus - t.leikkaus;
    c.d = d; c.H = H; c.Ms = new THREE.Matrix4();
    c.P = new THREE.Vector3(t.x + d.x * ulos, t.leikkaus, t.z + d.z * ulos);
    c.ax = new THREE.Vector3(d.z, 0, -d.x);
    c.th = 0; c.w = 0;
    t.raunio = 2.6;   // most of it lands elsewhere
    // segments: break lines on floor levels
    const n = H > 22 ? 4 : 3, rajat = [-1000];
    for (let i = 1; i < n; i++) rajat.push(t.leikkaus + Math.round((H * (i / n + (R() - 0.5) * 0.1)) / KERROS) * KERROS + 0.4);
    rajat.push(1000);
    const siemen = R() * 50, vanhemmat = [...t.yla, ...t.muut], parent = t.yla[0].parent;
    const kansiGeo = this._kansiGeo(t), kansiMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    c.kansiGeo = kansiGeo; c.kansiMat = kansiMat;
    c.segs = [];
    for (let i = 0; i < n; i++) {
      const y0 = i ? rajat[i] : t.leikkaus, y1 = i < n - 1 ? rajat[i + 1] : t.korkeus;
      const seg = { i, y0, y1, uSeg: { value: new THREE.Vector4(rajat[i], rajat[i + 1], siemen + i * 1.7, siemen + (i + 1) * 1.7) }, uKumoa: { value: new THREE.Matrix4() },
        M: new THREE.Matrix4(), matit: new Map(), meshit: [], kannet: [], vapaa: false, tila: 0, uppo: 0,
        p0: new THREE.Vector3(t.x, (y0 + y1) / 2, t.z), p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), wv: new THREE.Vector3() };
      seg.varjo = this._varjoMat(seg);
      for (const m of vanhemmat) {
        const g = m.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = _boxi.copy(g.boundingBox).applyMatrix4(m.userData.perus);
        if (bb.max.y < rajat[i] - 1.6 || bb.min.y > rajat[i + 1] + 1.6) continue;   // nothing of this mesh in the segment
        const k = new THREE.Mesh(g, this._segMat(m.material, t, seg));
        k.matrixAutoUpdate = false; k.castShadow = m.castShadow; k.receiveShadow = true; k.customDepthMaterial = seg.varjo;
        k.userData.perus = m.userData.perus; k.frustumCulled = false;
        parent.add(k); seg.meshit.push(k);
      }
      // slabs closing the broken ends (and the underside of the lowest one)
      for (const y of [i ? rajat[i] + 1.5 : t.leikkaus + 0.12, ...(i < n - 1 ? [rajat[i + 1] - 1.5] : [])]) {
        const k = new THREE.Mesh(kansiGeo, kansiMat);
        k.matrixAutoUpdate = false; k.castShadow = true; k.receiveShadow = true; k.frustumCulled = false; k.userData.y = y;
        parent.add(k); seg.kannet.push(k);
      }
      c.segs.push(seg);
    }
    for (const m of vanhemmat) m.visible = false;
    this._ikkunaketju(t, TORNI.noja_aika * 0.9);
    c.nuoli = this._nuoli(c);
    T.tapahtumat.push({ tyyppi: 'kallistuu', talo: t, suunta: d.nimi, x: c.P.x + d.x * H * 0.5, z: c.P.z + d.z * H * 0.5 });
    if (!T.ef.aani?.sortuma?.('kallistuu', c.P.x, c.P.z, { korkeus: t.korkeus, noja: TORNI.noja_aika })) T.ef.aani?.narahdus?.(c.P.x, 3, c.P.z, 1);
  }

  /** Red chevrons on the ground along the lane the tower is about to fall on. */
  _nuoli(c) {
    const pos = [], n = Math.max(3, Math.round(c.H / 5.5)), lev = 4.2;
    for (let i = 0; i < n; i++) {
      const x = 3 + i * 5.2;   // a chevron: two slanted bars meeting at the tip
      pos.push(x, 0, -lev, x + 1.5, 0, -lev, x + 3.4, 0, 0, x, 0, -lev, x + 3.4, 0, 0, x + 1.9, 0, 0);
      pos.push(x, 0, lev, x + 3.4, 0, 0, x + 1.5, 0, lev, x, 0, lev, x + 1.9, 0, 0, x + 3.4, 0, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(c.P.x, 0.22, c.P.z); m.rotation.y = Math.atan2(-c.d.z, c.d.x); m.renderOrder = 6; m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  /** Ground or roof height under (x, z), ignoring the falling building itself. */
  _pinta(x, z, oma) {
    let y = 0, talo = null;
    for (const q of this.T.k.taloLista) {
      if (q === oma || q.romahtanut || !q.bvh) continue;
      const b = q.bbox;
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || !this.T._sisalla(q, x, z)) continue;
      const h = this.T.k.lattia(q, x, z);
      if (h > y) { y = h; talo = q; }
    }
    return [y, talo];
  }

  _kaatuu(c, dt) {
    const T = this.T, t = c.t, b = t.bbox, ef = T.ef, NOJA = TORNI.noja_aika;
    c.ika += dt;
    t.u.uKetju.value = t.korkeus + 2 - clamp(c.ika / (NOJA * 0.9), 0, 1) * (t.korkeus + 6);
    // --- the hinge: a slow lean, then gravity takes it
    if (c.ika < NOJA) {
      const k = c.ika / NOJA;
      c.th = TORNI.noja_kulma * k * k; c.w = 2 * TORNI.noja_kulma * k / NOJA;
    } else if (!c.sarana) {
      c.w += 1.5 * 9.81 / c.H * Math.sin(c.th) * dt;
      c.th += c.w * dt;
    }
    const s = clamp(c.th / 1.5, 0, 1);
    const rav = c.ika < NOJA ? 0.05 : 0.12 * (1 - s);
    // the stump is crushed under the hinge, so the pivot comes down with it
    const sy = 1 - 0.12 * clamp(c.ika / NOJA, 0, 1) - 0.5 * s, Py = c.P.y * sy;
    const Ms = c.Ms.makeTranslation(c.P.x + (R() - 0.5) * rav, Py, c.P.z + (R() - 0.5) * rav).multiply(_m2.makeRotationAxis(c.ax, c.th)).multiply(_m3.makeTranslation(-c.P.x, -c.P.y, -c.P.z));
    // joints snap from the top down
    for (let i = c.segs.length - 1; i >= 1; i--) {
      const seg = c.segs[i];
      if (seg.vapaa) continue;
      if (c.th < TORNI.katkeaa[c.segs.length - 1 - i]) break;
      this._irrota(c, seg, Py);
    }
    let kesken = false;
    for (const seg of c.segs) {
      if (seg.tila === 2) continue;
      kesken = true;
      if (!seg.vapaa) seg.M.copy(Ms);
      else {
        if (seg.tila === 0) seg.v.y -= 9.81 * dt;
        else { seg.v.multiplyScalar(Math.exp(-3.5 * dt)); seg.wv.multiplyScalar(Math.exp(-3 * dt)); }
        seg.p.addScaledVector(seg.v, dt);
        const wl = seg.wv.length();
        if (wl > 1e-5) seg.q.premultiply(_q.setFromAxisAngle(_v.copy(seg.wv).multiplyScalar(1 / wl), wl * dt)).normalize();
        seg.M.makeTranslation(seg.p.x, seg.p.y, seg.p.z).multiply(_m2.makeRotationFromQuaternion(seg.q)).multiply(_m3.makeTranslation(-seg.p0.x, -seg.p0.y, -seg.p0.z));
      }
      if (seg.tila === 1) {   // landed: it is crushed flat against whatever it hit, then the heap settles into its rubble
        const k = Math.max(TORNI.litistys, 1 - Math.pow(Math.min(1, seg.aika / TORNI.murskaus), 0.75) * (1 - TORNI.litistys));
        seg.M.premultiply(_m2.makeTranslation(0, seg.py - seg.uppo, 0).multiply(_m3.makeScale(1, k, 1)).multiply(_m.makeTranslation(0, -seg.py, 0)));
      }
      // contact: lowest corner against the ground or a neighbour's roof
      let ylin = -Infinity, osuma = null;
      for (let k = 0; k < 8; k++) {
        _v.set(k & 1 ? b.x1 : b.x0, k & 2 ? seg.y1 : seg.y0, k & 4 ? b.z1 : b.z0).applyMatrix4(seg.M);
        ylin = Math.max(ylin, _v.y);
        if (seg.tila === 0 && (seg.vapaa || k & 2)) {   // the hinged part: only its top edge can land
          const [py, talo] = this._pinta(_v.x, _v.z, t);
          // well below a neighbour's roof = into its wall: the segment is stopped there and crumbles down to the ground
          if (_v.y < py + 0.15 && (!osuma || py - _v.y > osuma.syv)) osuma = py - _v.y > 3 ? { x: _v.x, y: 0, z: _v.z, talo, syv: py - _v.y, sivu: _v.y } : { x: _v.x, y: py, z: _v.z, talo, syv: py - _v.y };
        }
      }
      if (osuma) {
        // everything still on the hinge is one piece and lands as one
        for (const q of seg.vapaa ? [seg] : c.segs.filter((k) => !k.vapaa && k.tila === 0)) {
          q.tila = 1; q.aika = 0; q.py = osuma.y;
          if (q !== seg) q.M.copy(Ms);
          this._tomahdus(c, q, osuma);
        }
        if (!seg.vapaa) c.sarana = true;
      }
      if (seg.tila === 1) {
        seg.aika += dt;
        if (seg.aika > TORNI.murskaus + 0.6) seg.uppo += 1.6 * dt;
        seg.aj = (seg.aj || 0) - dt;
        if (seg.aj <= 0 && seg.naytteet) {   // it keeps crumbling into its own dust
          seg.aj = 0.09;
          for (let i = 0; i < 5; i++) {
            const p = seg.naytteet[(R() * seg.naytteet.length) | 0];
            ef.savu.lisaa({ x: p[0], y: p[2] + 0.5 + R() * 3, z: p[1], vx: (R() - 0.5) * 6, vy: 1 + R() * 3, vz: (R() - 0.5) * 6, vastus: 0.8, nousu: 0.1, elin: 8 + R() * 6, k0: 1.5, k1: 6 + R() * 4, a: 0.3, hav: 0.35, c0: c.vaalea, maa: true });
          }
        }
        if (ylin < seg.py + 0.35 || seg.aika > 5) { seg.tila = 2; for (const m of [...seg.meshit, ...seg.kannet]) m.visible = false; continue; }
      }
      seg.uKumoa.value.copy(seg.M).invert();
      for (const m of seg.meshit) { m.matrix.multiplyMatrices(seg.M, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
      for (const m of seg.kannet) { m.matrix.copy(seg.M).multiply(_m2.makeTranslation(0, m.userData.y, 0)); m.matrixWorldNeedsUpdate = true; }
    }
    // the stump: the ground floor is crushed on the hinge side, then caves in
    const A = _m.makeTranslation(t.x, 0, t.z).multiply(_m2.makeScale(1, sy, 1)).multiply(_m3.makeTranslation(-t.x, 0, -t.z));
    for (const m of t.ala) { m.matrix.multiplyMatrices(A, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
    // dust: the hinge grinds, the open joints trail
    c.aj = (c.aj || 0) - dt;
    if (c.aj <= 0 && !c.sarana) {
      c.aj = 0.06;
      const sivu = c.d.x ? (b.z1 - b.z0) : (b.x1 - b.x0);
      for (let i = 0; i < (c.ika < NOJA ? 2 : 4); i++) {
        const f = (R() - 0.5) * sivu, nop = 2 + R() * 5 + s * 8;
        ef.savu.lisaa({ x: c.P.x - c.d.z * f, y: 0.5 + R() * c.P.y, z: c.P.z + c.d.x * f, vx: c.d.x * nop + (R() - 0.5) * 2, vy: R(), vz: c.d.z * nop + (R() - 0.5) * 2, vastus: 0.9, nousu: 0.04,
          elin: 7 + R() * 5, k0: 0.8 + R(), k1: 4 + R() * 3, a: 0.35, hav: 0.3, c0: c.vaalea, maa: true });
      }
      if (T.fys && c.ika > NOJA * 0.4 && R() < 0.7) {
        const f = (R() - 0.5) * sivu, hk = 0.15 + R() * 0.4;
        T.fys.pala({ x: c.P.x - c.d.z * f + c.d.x * 0.6, y: 1 + R() * 3, z: c.P.z + c.d.x * f + c.d.z * 0.6, hx: hk, hy: hk * 0.6, hz: hk, vx: c.d.x * (1 + R() * 4), vy: R() * 2, vz: c.d.z * (1 + R() * 4), vari: T.murskaVari(t), tiheys: 2.4 });
      }
      for (const seg of c.segs) {   // falling free: the broken ends shed dust and bits
        if (!seg.vapaa || seg.tila) continue;
        for (let i = 0; i < 3; i++) {
          _v.set(b.x0 + R() * (b.x1 - b.x0), seg.y0 + 0.5, b.z0 + R() * (b.z1 - b.z0)).applyMatrix4(seg.M);
          ef.savu.lisaa({ x: _v.x, y: _v.y, z: _v.z, vx: seg.v.x * 0.4 + (R() - 0.5) * 2, vy: seg.v.y * 0.3, vz: seg.v.z * 0.4 + (R() - 0.5) * 2, vastus: 1.2, nousu: 0.02, elin: 5 + R() * 4, k0: 1, k1: 4.5 + R() * 3, a: 0.32, hav: 0.3, c0: c.vaalea });
          if (i === 0) ef.romuKappale(_v.x, _v.y, _v.z, seg.v.x * 0.6 + (R() - 0.5) * 3, seg.v.y * 0.5, seg.v.z * 0.6 + (R() - 0.5) * 3, 0.2 + R() * 0.5, t.vari, 14);
        }
      }
    }
    if (c.ika < NOJA && R() < dt * 2.2) ef.aani?.narahdus?.(c.P.x, 2 + R() * 6, c.P.z, 1);
    if (!c.raunioTehty && (c.th > 0.85 || c.sarana)) { c.raunioTehty = true; for (const m of t.sisa) m.visible = false; T._rauniot(t); this._vyory(t, c.vaalea, 0.55); ef.tarisee = Math.min(3, ef.tarisee + 0.8); }   // each segment brings its own dust: no full collapse cloud on top
    if (c.nuoli) {
      const loppu = c.segs.every((q) => q.tila > 0);
      c.nuoliA = clamp((c.nuoliA ?? 0) + dt * (loppu ? -1.2 : 3), 0, 1);
      c.nuoli.material.opacity = c.nuoliA * (0.5 + 0.35 * Math.sin(c.ika * 9));
      if (loppu && c.nuoliA <= 0) { this.scene.remove(c.nuoli); c.nuoli.geometry.dispose(); c.nuoli.material.dispose(); c.nuoli = null; }
    }
    if (c.ika > 16) for (const seg of c.segs) seg.tila = 2;   // never hang
    if (kesken || c.nuoli) return false;
    for (const seg of c.segs) {
      for (const m of [...seg.meshit, ...seg.kannet]) m.parent?.remove(m);
      for (const m of seg.matit.values()) m.dispose();
      seg.varjo.dispose();
    }
    c.kansiGeo.dispose(); c.kansiMat.dispose();
    t.u.uVaurio.value = 1;
    T._paineaalto(t);
    return true;
  }

  /** A segment comes off the hinge and flies on with what it had. */
  _irrota(c, seg, Py) {
    seg.vapaa = true;
    seg.p.copy(seg.p0).applyMatrix4(c.Ms);
    seg.q.setFromAxisAngle(c.ax, c.th);
    seg.v.copy(c.ax).cross(_v.copy(seg.p).sub(_v2.set(c.P.x, Py, c.P.z))).multiplyScalar(c.w);
    seg.wv.copy(c.ax).multiplyScalar(c.w * (0.7 + R() * 0.5)); seg.wv.y += (R() - 0.5) * 0.16; seg.wv.addScaledVector(_v.set(c.d.x, 0, c.d.z), (R() - 0.5) * 0.12);
    this._katkeaa(c, seg, c.Ms);
  }

  /** A joint lets go: a crack of dust and concrete along the break line. */
  _katkeaa(c, seg, Ms) {
    const T = this.T, t = c.t, b = t.bbox, ef = T.ef;
    for (let i = 0; i < 26; i++) {
      const [x, z, nx, nz] = this._reunapiste(b, i, R());
      _v.set(x, seg.y0, z).applyMatrix4(Ms);
      _v2.set(nx, 0, nz).transformDirection(Ms);
      ef.savu.lisaa({ x: _v.x, y: _v.y, z: _v.z, vx: _v2.x * (3 + R() * 5), vy: _v2.y * 3 + R(), vz: _v2.z * (3 + R() * 5), vastus: 1.4, nousu: 0.03, elin: 5 + R() * 4, k0: 0.9, k1: 4.5 + R() * 3, a: 0.42, hav: 0.3, c0: c.vaalea });
      if (i % 3 === 0) ef.romuKappale(_v.x, _v.y, _v.z, _v2.x * (2 + R() * 6), R() * 2, _v2.z * (2 + R() * 6), 0.25 + R() * 0.6, t.vari, 16);
      if (T.fys && i % 4 === 0) {
        const hk = 0.3 + R() * 0.6;
        T.fys.pala({ x: _v.x + _v2.x * 0.8, y: _v.y, z: _v.z + _v2.z * 0.8, hx: hk, hy: 0.09 + R() * 0.12, hz: hk * (0.6 + R() * 0.5), vx: seg.v.x * 0.7 + _v2.x * 3, vy: seg.v.y * 0.7, vz: seg.v.z * 0.7 + _v2.z * 3, vari: T.murskaVari(t), tiheys: 2.4 });
      }
    }
    _v.copy(seg.p0).setY(seg.y0).applyMatrix4(Ms);
    if (!ef.aani?.sortuma?.('katkeaa', _v.x, _v.z)) ef.aani?.narahdus?.(_v.x, _v.y, _v.z, 1);
    ef.tarisee = Math.min(3, ef.tarisee + 0.25);
  }

  /** A segment lands: rubble lane, dust wall, wrecked props, the neighbour's roof, the damage event for the game. */
  _tomahdus(c, seg, osuma) {
    const T = this.T, t = c.t, b = t.bbox, ef = T.ef, d = c.d;
    // where it comes to lie: the segment's volume flattened on the map
    const N = 300, pisteet = [], naapurit = new Map();
    let a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (let i = 0; i < N; i++) {
      _v.set(b.x0 + R() * (b.x1 - b.x0), seg.y0 + R() * (seg.y1 - seg.y0), b.z0 + R() * (b.z1 - b.z0)).applyMatrix4(seg.M);
      _v.x += seg.v.x * 0.25; _v.z += seg.v.z * 0.25;   // it still slides on a little
      const [py, talo] = this._pinta(_v.x, _v.z, t);
      if (talo) { if (!naapurit.has(talo)) naapurit.set(talo, { x: _v.x, y: py, z: _v.z, n: 0 }); naapurit.get(talo).n++; }
      pisteet.push([_v.x, _v.z, py]);
      const al = _v.x * d.x + _v.z * d.z, si = -_v.x * d.z + _v.z * d.x;
      a0 = Math.min(a0, al); a1 = Math.max(a1, al); s0 = Math.min(s0, si); s1 = Math.max(s1, si);
    }
    seg.naytteet = pisteet;
    const kx = (a0 + a1) / 2 * d.x - (s0 + s1) / 2 * d.z, kz = (a0 + a1) / 2 * d.z + (s0 + s1) / 2 * d.x;
    const pit = (a1 - a0) / 2, lev = (s1 - s0) / 2, massa = (seg.y1 - seg.y0) / c.H;
    // rubble where it lands on open ground
    const solut = new Map();
    let tehty = 0;
    for (const [x, z, py] of pisteet) {
      if (py > 0.5) continue;
      const laatta = R() < 0.3, mesh = laatta ? T.laatta : T.raunio;
      if (mesh.count >= mesh.instanceMatrix.count) break;
      for (let k = 0; k < 2; k++) {
        if (mesh.count >= mesh.instanceMatrix.count) break;
        const koko = laatta ? 0.6 + R() * R() * 2.2 : 0.2 + R() * R() * R() * 1.8;
        const keski = 1 - Math.min(1, Math.abs((-x * d.z + z * d.x) - (s0 + s1) / 2) / (lev + 0.1));
        _q.setFromEuler(laatta ? _e.set((R() - 0.5) * 1.1, R() * 6.283, (R() - 0.5) * 1.1) : _e.set(R() * 3, R() * 3, R() * 3));
        _m.compose(_v.set(x + (R() - 0.5) * 1.5, 0.15 + R() * 2.6 * keski, z + (R() - 0.5) * 1.5), _q,
          laatta ? _s.set(koko, 0.1 + R() * 0.16, koko * (0.6 + R() * 0.7)) : _s.set(koko * (0.6 + R()), koko * (0.4 + R() * 0.6), koko * (0.6 + R())));
        mesh.setMatrixAt(mesh.count, _m); mesh.setColorAt(mesh.count++, _col.setRGB(...T.murskaVari(t)));
        tehty++;
      }
      const sx = Math.floor(x) + 0.5, sz = Math.floor(z) + 0.5;
      solut.set(sx * 10000 + sz, [sx, sz, 0.9]);
    }
    for (const m of [T.raunio, T.laatta]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    T.navi.avaaRauniot([...solut.values()].filter(([x, z]) => T.navi.kulkee(x, z)));
    // dust: a wall thrown up along the lane, rolling out sideways, and the dense core
    const tumma = [c.vaalea[0] * 0.62, c.vaalea[1] * 0.62, c.vaalea[2] * 0.6];
    for (let i = 0; i < 84; i++) {
      const p = pisteet[(R() * N) | 0], si = (-p[0] * d.z + p[1] * d.x) - (s0 + s1) / 2, puoli = si >= 0 ? 1 : -1, nop = 6 + R() * 13;
      ef.savu.lisaa({ x: p[0], y: p[2] + 0.5 + R() * 2.5, z: p[1], vx: -d.z * puoli * nop + d.x * (2 + R() * 5), vy: 0.5 + R() * 3.5, vz: d.x * puoli * nop + d.z * (2 + R() * 5), vastus: 0.6, nousu: 0.06,
        elin: 12 + R() * 9, k0: 2 + R() * 1.5, k1: 7 + R() * 6, a: 0.26, hav: 0.4, c0: tumma, c1: c.vaalea, maa: true });
      if (i % 5 === 0) ef.pilvet.lisaa({ x: p[0], y: p[2] + 1 + R() * 3, z: p[1], vx: -d.z * puoli * nop * 0.6 + d.x * 3, vy: 1 + R() * 4, vz: d.x * puoli * nop * 0.6 + d.z * 3, vastus: 0.7 + R() * 0.3, nousu: 0.07,
        elin: 9 + R() * 8, k0: 1.2 + R() * 1.3, k1: 3.5 + R() * 4, a: i % 15 === 0 ? 0.96 : 0.4, hav: 0.4, litea: 0.75, c0: tumma, c1: c.vaalea, maa: true });
      if (i % 2 === 0) ef.romuKappale(p[0], p[2] + 1 + R() * 2, p[1], (R() - 0.5) * 16 + d.x * 5, 3 + R() * 9, (R() - 0.5) * 16 + d.z * 5, 0.25 + R() * 0.7, t.vari, 26);
    }
    if (T.fys) for (let i = 0; i < 50; i++) {
      const p = pisteet[(R() * N) | 0], laatta = R() < 0.45, hk = laatta ? 0.45 + R() * R() * 1.3 : 0.16 + R() * R() * 0.9;
      T.fys.pala({ x: p[0], y: p[2] + 0.8 + R() * 3.5, z: p[1], hx: hk, hy: laatta ? 0.08 + R() * 0.11 : hk * (0.55 + R() * 0.45), hz: hk * (0.55 + R() * 0.6),
        vx: (R() - 0.5) * 9 + d.x * (2 + R() * 5), vy: 1 + R() * 6, vz: (R() - 0.5) * 9 + d.z * (2 + R() * 5), vari: T.murskaVari(t), tiheys: 2.4 });
    }
    for (let i = 0; i < 6; i++) { const p = pisteet[(R() * N) | 0]; if (p[2] < 0.5) ef.noki.lisaa(p[0], p[1], 6 + R() * 8); }
    if (ef.renkaat) {
      const rengas = ef.renkaat.reduce((p, q) => (q.t / q.kesto > p.t / p.kesto ? q : p));
      Object.assign(rengas, { t: 0, kesto: 1.8, R: 22 + pit }); rengas.m.position.set(kx, 0.3, kz); rengas.m.visible = true;
    }
    ef.tarisee = Math.min(3, ef.tarisee + 1.1 + massa);
    if (!ef.aani?.sortuma?.('tomahdus', kx, kz, { massa })) ef.aani?.romahdus?.(kx, kz, clamp(8 + massa * 22, 8, 26));
    // whatever stood in the lane
    T._esineetLahella(kx, kz, Math.hypot(pit, lev) + 2, (e) => {
      const al = e.x * d.x + e.z * d.z - (a0 + a1) / 2, si = -e.x * d.z + e.z * d.x - (s0 + s1) / 2;
      if (Math.abs(al) < pit + 1.5 && Math.abs(si) < lev + 1.5) T._esine(e, 0.3, e.x - d.x * 3, e.z - d.z * 3);
    });
    // the neighbour under it: through the roof
    if (osuma.sivu !== undefined && osuma.talo && !naapurit.has(osuma.talo)) naapurit.set(osuma.talo, { n: 20 });
    for (const [q, p] of naapurit) {
      if (p.n < 6 || q.romahtanut) continue;
      const sivu = q === osuma.talo && osuma.sivu !== undefined;   // into the facade, not onto the roof
      const piste = sivu ? new THREE.Vector3(osuma.x, osuma.sivu, osuma.z) : new THREE.Vector3(p.x, p.y, p.z);
      T.viiveet.push({ t: 0.05, f: () => {
        if (q.romahtanut) return;
        const maara = Math.min(q.hpMax * TORNI.naapuri_katto, TORNI.naapuri_vahinko * clamp(p.n / 60, 0.35, 1.6) * (0.6 + massa));
        T.vahingoita(q, maara, piste, sivu ? new THREE.Vector3(-d.x, 0, -d.z) : new THREE.Vector3(0, 1, 0), 'pommi');
        if (!q.romahtanut && !sivu) T._kattoSortuu(q);
      } });
    }
    T.tapahtumat.push({ tyyppi: 'kaatuminen', talo: t, x: kx, z: kz, ux: d.x, uz: d.z, pit: pit + 1.5, lev: lev + 1.5, vahinko: TALO.sortuma_vahinko * 1.4 });
  }
}

const _boxi = new THREE.Box3();
