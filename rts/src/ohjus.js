// The guided cruise missile: a long visible flight (smoke ribbon, flame), a follow camera that cuts from a chase
// view to a fly-by and an impact view with slow motion (any key or click skips it), and the hit itself: the warhead
// goes into the wall, a piece of the building comes down and the debris leaves along the angle of flight.
import * as THREE from 'three';
import { lohkaise } from './vaurio.js';
import { vrng as R, clamp, lerp, pisteJanaEt } from './apu.js';

const KESTO = 5.6;            // flight time, game seconds
const PITUUS = 5.5;           // missile length, m (a little larger than life: it has to read on screen)
const YLOS = new THREE.Vector3(0, 1, 0);
const pehmea = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function ohjusMalli() {
  const g = new THREE.Group();
  const runko = new THREE.MeshStandardMaterial({ color: 0x8b9086, roughness: 0.55, metalness: 0.45 });
  const tumma = new THREE.MeshStandardMaterial({ color: 0x2b2e2b, roughness: 0.6, metalness: 0.4 });
  const raita = new THREE.MeshStandardMaterial({ color: 0xc8922c, roughness: 0.6, metalness: 0.2 });
  const lisaa = (geo, mat, x = 0, y = 0, z = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
  const putki = (r0, r1, h, mat, z) => { const geo = new THREE.CylinderGeometry(r0, r1, h, 14); geo.rotateX(Math.PI / 2); return lisaa(geo, mat, 0, 0, z); };
  putki(0.31, 0.31, 3.9, runko, -0.2);
  putki(0.02, 0.31, 1.0, tumma, 2.25);               // nose (+z = forward)
  putki(0.32, 0.32, 0.16, raita, 1.3);
  putki(0.32, 0.32, 0.07, raita, 1.05);
  putki(0.24, 0.2, 0.35, tumma, -2.3);               // nozzle
  for (const s of [-1, 1]) {                         // swept mid wings
    const siipi = lisaa(new THREE.BoxGeometry(1.5, 0.05, 0.55), runko, s * 0.98, -0.05, -0.15);
    siipi.rotation.y = s * 0.32;
  }
  for (let i = 0; i < 4; i++) {                      // tail fins
    const a = i * Math.PI / 2 + Math.PI / 4;
    const evä = lisaa(new THREE.BoxGeometry(0.7, 0.045, 0.45), tumma, Math.cos(a) * 0.55, Math.sin(a) * 0.55, -1.85, a);
    evä.castShadow = false;
  }
  // exhaust flame: two nested cones in HDR (the bloom pass lights them up)
  const liekki = new THREE.Group();
  for (const [r, h, vari] of [[0.26, 2.6, [3.5, 1.6, 0.5]], [0.14, 1.4, [7, 5.5, 3.2]]]) {
    const geo = new THREE.ConeGeometry(r, h, 10, 1, true); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -h / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(...vari), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false, side: THREE.DoubleSide }));
    liekki.add(m);
  }
  liekki.position.z = -2.45;
  g.add(liekki);
  g.userData.liekki = liekki;
  return g;
}

/**
 * An open-air camera spot around T. Scored by how much of the scene it sees (the target, the ground either side of it,
 * the air above), with nothing big in the foreground: not over a roof, no wall beside the lens, few tree crowns.
 */
export function vapaaPaikka(P, T, perus, kulmat, ets, korkeudet) {
  const k = P.kartta, katsoo = new THREE.Vector3(T.x, Math.max(3, T.y), T.z);
  const puut = k.tuhottavat.filter((e) => e.laji === 'puu' && Math.hypot(e.x - T.x, e.z - T.z) < 190);
  const nakee = (c, x, y, z) => { const h = k.osuma(c.x, c.y, c.z, x, y, z); return !h || Math.hypot(h.piste.x - x, h.piste.y - y, h.piste.z - z) < 5; };
  let paras = null, pp = -Infinity;
  for (const y of korkeudet) for (const et of ets) for (const a of kulmat) {
    const c = new THREE.Vector3(T.x + Math.cos(perus + a) * et, y, T.z + Math.sin(perus + a) * et);
    const alla = k.korkeus(c.x, c.z);
    if (c.y < alla + 2.5) continue;
    const dx = (T.x - c.x) / et, dz = (T.z - c.z) / et;       // view direction on the ground, and its right-hand side
    let pisteet = nakee(c, katsoo.x, katsoo.y, katsoo.z) ? 40 : 0;
    for (const s of [-14, 14]) if (nakee(c, T.x - dz * s, 1.5, T.z + dx * s)) pisteet += 7;
    if (nakee(c, T.x, katsoo.y + 14, T.z)) pisteet += 5;
    if (alla > 1.5) pisteet -= 14;                             // a roof right under the camera fills the bottom of the frame
    for (const f of [0.12, 0.26]) if (k.korkeus(c.x + dx * et * f, c.z + dz * et * f) > c.y - 9) pisteet -= 10;   // ... or one just ahead of it
    for (const f of [0.2, 0.34, 0.48]) if (k.korkeus(c.x + dx * et * f, c.z + dz * et * f) > 3) pisteet -= 6;      // an open foreground beats another block's roof
    for (const s of [-0.28, 0.28]) {                           // a wall beside the lens
      const cs = Math.cos(s), sn = Math.sin(s), rx = dx * cs - dz * sn, rz = dx * sn + dz * cs;
      if (k.osuma(c.x, c.y, c.z, c.x + rx * et * 0.55, c.y - (c.y - katsoo.y) * 0.4, c.z + rz * et * 0.55)) pisteet -= 14;
    }
    let puita = 0;
    for (const e of puut) {
      if (pisteJanaEt(e.x, e.z, c.x, c.z, T.x, T.z) > 3.2) continue;
      const u = clamp(((e.x - c.x) * dx + (e.z - c.z) * dz) / et, 0, 1);
      if (u < 0.92 && c.y + (katsoo.y - c.y) * u < 13) puita++;
    }
    pisteet -= Math.min(6, puita) * 7 + (y - katsoo.y) * 0.15 + kulmat.indexOf(a) + ets.indexOf(et) * 0.5;
    if (pisteet > pp) { pp = pisteet; paras = c; }
  }
  return paras || new THREE.Vector3(T.x + Math.cos(perus) * ets[0], katsoo.y + 60, T.z + Math.sin(perus) * ets[0]);
}

export class Ohjus {
  constructor(X) {
    this.X = X;                 // {P, sirpaleet}
    this.lennot = [];           // missiles in the air
    this.kam = null;            // follow camera state
    this.hidastus = 1;
    this.viiveet = [];          // delayed blasts [{t, f}]
    this.henkaisyt = [];        // buildings heaving after an inside blast [{talo, t, meshit}]
    this.polyt = [];            // dust left by recent blasts [{x, y, z, r, t}]: the laser shows up in it
    X.P.peli?.rajahdysKuuntelijat?.push((x, y, z, laji, Rj) => {
      this.polyt.push({ x, y: y + 2, z, r: 3 + (Rj?.sade || 3) * 1.3, t: X.P.peli.aika });
      if (this.polyt.length > 40) this.polyt.shift();
    });
  }

  // ------------------------------------------------------------------------------------------ launch
  /** kohde: {x, y, z, talo, normaali(THREE.Vector3|null), viive (delayed fuze)} */
  laukaise(kohde, kameralla = true) {
    const { P } = this.X;
    // laser: a man of ours has to see the spot; without one the missile flies on coordinates and scatters
    const maali = this.maalittaja(kohde)?.u || null;
    if (!maali) {
      kohde = this._hajonta(kohde);
      P.peli.viesti('Ei maalittajaa: ohjus lentää koordinaateilla (hajonta)', 0, { x: kohde.x, z: kohde.z });
    }
    const rata = this._rata(kohde);
    const malli = ohjusMalli();
    P.scene.add(malli);
    const o = { kohde, rata, t: 0, malli, p: rata.getPoint(0), v: rata.getTangent(0), matka: 0 };
    this._maalitaAlku(o, maali);
    this.lennot.push(o);
    malli.position.copy(o.p); malli.lookAt(_v.copy(o.p).add(o.v));
    P.peli.aani?.isku?.('ohjus_laukaisu', o.p.x, o.p.z);
    P.peli.aani?.isku?.('ohjus_lento', kohde.x, kohde.z, { kesto: KESTO });
    if (kameralla && !this.kam) this._kameraAlku(o);
    return o;
  }

  /** Cubic approach: comes in from far out and high, noses down onto the target at an angle to the wall. */
  _rata(kohde) {
    const { P } = this.X, k = P.kartta;
    const T = new THREE.Vector3(kohde.x, kohde.y, kohde.z), n = kohde.normaali;
    const seina = n && Math.abs(n.y) < 0.5;
    const katsoja = P.kamera.position;
    const perus = seina ? Math.atan2(n.z, n.x) : Math.atan2(katsoja.z - T.z, katsoja.x - T.x) + (R() < 0.5 ? 1.2 : -1.2);
    const puoli = R() < 0.5 ? 1 : -1;
    const kulmat = (seina ? [0.65, -0.65, 0.95, -0.95, 0.35, -0.35, 0] : [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 3.14]).map((a) => perus + a * puoli);
    let paras = null, lahin = Infinity;   // if every approach is blocked: the one that gets closest to the target
    // low skimming runs first; if cars, trees or a neighbour block every one, steep terminal dives (top attack) that
    // come down over the obstacles onto the wall or roof
    for (const [h2, et2] of seina ? [[34, 70], [55, 70], [90, 70], [125, 34], [175, 22]] : [[55, 70], [80, 70], [110, 70], [165, 26]]) {
      for (const a of kulmat) {
        const ax = Math.cos(a), az = Math.sin(a);
        const rata = new THREE.CubicBezierCurve3(
          new THREE.Vector3(T.x + ax * 470, Math.max(80, h2 + 25), T.z + az * 470),
          new THREE.Vector3(T.x + ax * 250, h2 + 18, T.z + az * 250),
          new THREE.Vector3(T.x + ax * et2, T.y + h2 * (et2 < 50 ? 0.7 : 0.85), T.z + az * et2),
          T.clone());
        // the last stretch (where the flight tests for obstacles) must not clip anything else
        let ohi = 0, e = rata.getPoint(0.45);
        for (let s = 0.48; s <= 1.001 && !ohi; s += 0.022) {
          const q = rata.getPoint(Math.min(1, s));
          const osuma = k.osuma(e.x, e.y, e.z, q.x, q.y, q.z);
          if (osuma && osuma.piste.distanceTo(T) > 3.5) ohi = osuma.piste.distanceTo(T);
          e = q;
        }
        if (!ohi) return rata;
        if (ohi < lahin) { lahin = ohi; paras = rata; }
      }
    }
    return paras;
  }

  // ------------------------------------------------------------------------------------------ flight (game time)
  paivita(dt) {
    // the delayed fuze: the house takes a breath – the roof lifts a hand's width and settles (IDEAT #12)
    for (let i = this.henkaisyt.length - 1; i >= 0; i--) {
      const h = this.henkaisyt[i];
      h.t += dt;
      const s = Math.min(1, h.t / 0.6), k = h.talo.romahtanut ? 0 : 0.024 * Math.sin(Math.PI * Math.pow(s, 0.55));
      for (const [m, y] of h.meshit) m.scale.y = y * (1 + k);
      if (s >= 1 || h.talo.romahtanut) { for (const [m, y] of h.meshit) m.scale.y = y; this.henkaisyt.splice(i, 1); }
    }
    for (let i = this.viiveet.length - 1; i >= 0; i--) {
      const v = this.viiveet[i];
      if ((v.t -= dt) <= 0) { this.viiveet.splice(i, 1); v.f(); }
    }
    if (dt <= 0) return;
    const { P } = this.X, ef = P.ef;
    for (let i = this.lennot.length - 1; i >= 0; i--) {
      const o = this.lennot[i];
      const ennen = o.p.clone();
      o.t = Math.min(KESTO, o.t + dt);
      const s = o.t / KESTO, u = s * (0.72 + 0.28 * s);        // speeds up towards the end
      this._maalita(o, s, dt);
      o.p = o.rata.getPoint(u);
      o.v = o.p.clone().sub(ennen).normalize();
      if (o.v.lengthSq() < 0.5) o.v = o.rata.getTangent(u);
      o.malli.position.copy(o.p);
      o.malli.lookAt(_v.copy(o.p).add(o.v));
      const liekki = o.malli.userData.liekki;
      liekki.scale.set(1 + R() * 0.25, 1 + R() * 0.25, 0.8 + R() * 0.6);
      // smoke ribbon from the nozzle, laid by distance so it stays unbroken at any frame rate
      const pera = o.v.clone().multiplyScalar(-PITUUS * 0.55);
      const matka = ennen.distanceTo(o.p);
      o.matka += matka;
      // the ribbon is the point of the flight: it is laid in full even when the quality guard thins other smoke
      const karsi = ef.savu.karsi, raja = ef.savu.raja;
      ef.savu.karsi = 0; ef.savu.raja = ef.savu.max;
      while (o.matka > 0.36) {
        o.matka -= 0.36;
        const f = 1 - o.matka / Math.max(matka, 1e-3);
        // a slow corkscrew, so the line is alive instead of ruler-straight
        o.kierre = (o.kierre || 0) + 0.36;
        const ka = o.kierre * 0.21, kr = 0.2;
        const x = lerp(ennen.x, o.p.x, f) + pera.x + Math.cos(ka) * kr, y = lerp(ennen.y, o.p.y, f) + pera.y + Math.sin(ka) * kr, z = lerp(ennen.z, o.p.z, f) + pera.z + Math.sin(ka * 0.7) * kr;
        // dense neutral white core that thins slowly: reads as one drawn line, not a row of beads
        ef.savu.lisaa({ x, y, z, vx: (R() - 0.5) * 0.3, vy: (R() - 0.5) * 0.3, vz: (R() - 0.5) * 0.3, vastus: 0.9, nousu: 0.03,
          elin: 5.5 + R() * 2.5, k0: 0.5, k1: 1.6 + R() * 0.7, a: 0.5, hav: 0.25, c0: [0.97, 0.97, 0.96], c1: [0.62, 0.63, 0.65], tuuli: 0.45 });
        // only the stretch right behind the motor glows with it: a short hot tail (6-12 m at this speed), not a cream ribbon
        ef.savu.lisaa({ x, y, z, vastus: 1, elin: 0.07 + R() * 0.05, k0: 0.7, k1: 1.5, a: 0.5, hav: 0.2, c0: [1.7, 1.15, 0.62], c1: [1.0, 0.97, 0.93], tuuli: 0.3 });
        o.pitka = (o.pitka || 0) + 1;
        // a wide soft sheath billows out behind and drifts
        if (o.pitka % 3 === 0) ef.savu.lisaa({ x, y, z, vx: (R() - 0.5) * 1.2, vy: 0.1 + R() * 0.5, vz: (R() - 0.5) * 1.2, vastus: 0.7, nousu: 0.05,
          elin: 9 + R() * 5, k0: 1.1, k1: 4.4 + R() * 2.4, a: 0.15, hav: 0.2, c0: [0.86, 0.86, 0.86], c1: [0.56, 0.56, 0.57], tuuli: 0.9 });
        // and part of it stays for half a minute: the arc hangs over the town and the wind bends it
        if (o.pitka % 6 === 0 && y > 12) ef.savu.lisaa({ x, y, z, vy: 0.1, vastus: 0.5, elin: 24 + R() * 10, k0: 1.4, k1: 6.5 + R() * 3, a: 0.15, hav: 0.2, c0: [0.78, 0.76, 0.73], c1: [0.6, 0.6, 0.61], tuuli: 1.25 });
        ef.tuli.lisaa({ x, y, z, elin: 0.05 + R() * 0.07, k0: 0.8 + R() * 0.6, k1: 0.25, a: 0.85, hav: 0.2, c0: [1, 0.74, 0.36], c1: [1, 0.36, 0.08] });
      }
      ef.savu.karsi = karsi; ef.savu.raja = raja;
      if ((o.lampo = (o.lampo || 0) - dt) <= 0) {   // the air behind the nozzle shimmers
        o.lampo = 0.05;
        ef.aallot.push({ x: o.p.x + pera.x * 1.7, y: o.p.y + pera.y * 1.7, z: o.p.z + pera.z * 1.7, t: 0, kesto: 0.16, R: 2.6, voima: 0.3, siemen: R() * 30 });
      }
      // something in the way (a tree, a roof that was not there at launch): it goes off there
      let osuma = null;
      if (s > 0.55) osuma = P.kartta.osuma(ennen.x, ennen.y, ennen.z, o.p.x + o.v.x * 1.5, o.p.y + o.v.y * 1.5, o.p.z + o.v.z * 1.5);
      if (osuma || s >= 1 || o.p.y < 0.2) {
        this.lennot.splice(i, 1);
        P.scene.remove(o.malli);
        this._maaliLoppu(o);
        if (o.kohde.viive && (osuma?.talo || (!osuma && o.kohde.talo))) this._lapaisy(o, osuma);
        else this._osu(o, osuma);
      }
    }
  }

  // ------------------------------------------------------------------------------------------ laser designation
  /** A man of ours with a clear line to the point (the selected ones first, then the nearest). */
  maalittaja(kohde) {
    const { P } = this.X, n = kohde.normaali;
    const ax = kohde.x + (n ? n.x * 0.6 : 0), ay = kohde.y + (n ? n.y * 0.6 + 0.2 : 0.6), az = kohde.z + (n ? n.z * 0.6 : 0);
    const valitut = P.hud.valitut;
    const ehdokkaat = P.peli.sotilaat.filter((u) => u.puoli === 0 && u.toimii)
      .map((u) => ({ u, d: Math.hypot((u.talo?.x ?? u.x) - kohde.x, (u.talo?.z ?? u.z) - kohde.z) }))
      .filter((q) => q.d < 230 && q.d > 6).sort((a, b) => (valitut.has(b.u) - valitut.has(a.u)) || a.d - b.d);
    for (let i = 0, koe = 0; i < ehdokkaat.length && koe < 14; i++, koe++) {
      const { u, d } = ehdokkaat[i], e = P.peli.silmaPiste(u, kohde.x, kohde.z);
      const h = P.kartta.osuma(e.x, e.y, e.z, ax, ay, az, u.talo);
      if (!h || h.piste.distanceTo(_w.set(ax, ay, az)) < 2.5) return { u, d };
    }
    return null;
  }

  /** Where a missile without a designator really goes: a few metres off, along the wall when aimed at one. */
  _hajonta(k) {
    const { P } = this.X, n = k.normaali;
    if (n && Math.abs(n.y) < 0.5) {   // a wall: the miss slides along it and a floor up or down
      const s = (R() < 0.5 ? -1 : 1) * (4 + R() * 6), y = Math.max(1.5, k.y + (R() - 0.5) * 6);
      const h = P.kartta.osuma(k.x - n.z * s + n.x * 5, y, k.z + n.x * s + n.z * 5, k.x - n.z * s - n.x * 5, y, k.z + n.x * s - n.z * 5, null, true);
      if (h) return { x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: h.talo, normaali: h.normaali, viive: k.viive };
    }
    const a = R() * 6.283, d = 5 + R() * 9, x = k.x + Math.cos(a) * d, z = k.z + Math.sin(a) * d;
    const katto = P.kartta.korkeus(x, z), talo = katto > 1 ? P.kartta.taloKohdassa(x, z) : null;
    return { x, y: talo ? katto : P.navi.nousu(x, z) + 0.1, z, talo, normaali: talo ? new THREE.Vector3(0, 1, 0) : null, viive: k.viive };
  }

  _maalitaAlku(o, maali) {
    o.maali = maali;
    if (!maali) return;
    // the beam is drawn as a chain of short segments: nearly invisible in clear air, a thin bright thread where it
    // crosses smoke or dust (what scatters it), as in footage through haze
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    o.sade = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, SADE_N);
    o.sade.frustumCulled = false; o.sade.renderOrder = 9; o.sade.setColorAt(0, new THREE.Color());
    this.X.P.scene.add(o.sade);
    this.X.P.peli.viesti(`${o.maali.ryhma?.tyyppi?.nimi || 'Ryhmä'} maalittaa laserilla`, 0, { x: o.maali.x, z: o.maali.z });
  }

  /** What scatters light here: smoke screens and grenades, fires' smoke, the dust of recent blasts. 0 = clear air. */
  _sameus(x, y, z) {
    const { P } = this.X, aika = P.peli.aika;
    let s = 0;
    const pallo = (px, py, pz, r, k) => { const d = Math.hypot(x - px, y - py, z - pz); if (d < r) s += (1 - d / r) * k; };
    for (const q of P.peli.savut) pallo(q.x, 2.6, q.z, q.r * 1.25, 1.4);
    for (const q of P.ef.lahteet) {
      if (q.laji === 'savuverho') pallo(q.x, 2.5, q.z, 9, 1.4);
      else if (q.laji === 'palo') pallo(q.x, (q.y || 0) + 4.5, q.z, 5 + (q.sade || 1) * 3.5, 0.8);
      else if (q.laji === 'savu' || q.laji === 'kytee') pallo(q.x, (q.y || 0) + 3, q.z, 4.5 + (q.sade || 1) * 2.5, 0.9);
    }
    for (const q of this.polyt) { const ika = aika - q.t; if (ika < 10) pallo(q.x, q.y, q.z, q.r * (1 + ika * 0.12), 1.2 * (1 - ika / 10)); }
    return Math.min(1.6, s);
  }

  _maalita(o, s, dt) {
    if (!o.maali) return;
    const { P } = this.X, u = o.maali, k = o.kohde;
    u.nahty[1] = P.peli.aika;                       // the designator gives himself away
    const e = P.peli.silmaPiste(u, k.x, k.z), n = k.normaali;
    const ax = k.x + (n ? n.x * 0.15 : 0), ay = k.y + (n ? n.y * 0.15 + 0.1 : 0.2), az = k.z + (n ? n.z * 0.15 : 0);
    if ((o.katselu = (o.katselu || 0) - dt) <= 0) {
      o.katselu = 0.2;
      const h = s < 0.9 ? P.kartta.osuma(e.x, e.y, e.z, ax, ay, az, u.talo) : null;
      const katki = !u.toimii || (h && h.piste.distanceTo(_w.set(ax, ay, az)) > 3);
      if (katki) {   // the man is down or the line is cut: the missile loses the spot and veers off
        const a = R() * 6.283, d = 14 + R() * 22;
        this._harhauta(o, k.x + Math.cos(a) * d, k.z + Math.sin(a) * d, o.t / KESTO);
        this._maaliLoppu(o); o.maali = null;
        P.peli.viesti('MAALI KADOTETTU – ohjus harhautuu', 0, { x: k.x, z: k.z, halytys: true, ping: true });
        return;
      }
    }
    const l = Math.hypot(ax - e.x, ay - e.y, az - e.z), pala = l / SADE_N;
    _q2.setFromUnitVectors(_z, _v2.set(ax - e.x, ay - e.y, az - e.z).normalize());
    const elo = 0.85 + R() * 0.3;
    for (let i = 0; i < SADE_N; i++) {
      const f = (i + 0.5) / SADE_N, x = e.x + (ax - e.x) * f, y = e.y + (ay - e.y) * f, z = e.z + (az - e.z) * f;
      const paksuus = Math.max(0.035, P.kamera.position.distanceTo(_v3.set(x, y, z)) * 0.0007);
      o.sade.setMatrixAt(i, _m2.compose(_v3, _q2, _s2.set(paksuus, paksuus, pala * 1.02)));
      const v = (0.07 + this._sameus(x, y, z) * 2.8) * elo;   // a faint thread in clear air, bright in haze
      o.sade.setColorAt(i, _c2.setRGB(0.3 * v, 2.4 * v, 0.6 * v));
    }
    o.sade.count = SADE_N; o.sade.instanceMatrix.needsUpdate = true; o.sade.instanceColor.needsUpdate = true;
    if (R() < dt * 30) P.ef.tuli.lisaa({ x: ax, y: ay, z: az, elin: 0.09, k0: 1.3, a: 0.9, c0: [0.25, 1, 0.4] });
  }

  _maaliLoppu(o) {
    if (!o.sade) return;
    this.X.P.scene.remove(o.sade); o.sade.geometry.dispose(); o.sade.material.dispose(); o.sade.dispose(); o.sade = null;
  }

  /** Bend the rest of the flight towards a new point (from flight fraction s0; the past of the path stays). */
  _harhauta(o, x, z, s0, y = null, talo = null, normaali = null) {
    const { P } = this.X;
    y ??= P.navi.nousu(x, z) + 0.1;
    const vanha = o.rata, T = new THREE.Vector3(x, y, z);
    if (s0 <= 0) {
      const d = T.clone().sub(vanha.v3);
      o.rata = new THREE.CubicBezierCurve3(vanha.v0, vanha.v1, vanha.v2.clone().add(d), T);
      o.kohde = { x, y, z, talo, normaali, viive: o.kohde.viive };
    } else {
      const u0 = s0 * (0.72 + 0.28 * s0);
      const ero = T.clone().sub(vanha.v3);
      // same parametrisation, so the missile does not jump: the offset grows smoothly from zero
      const perus = vanha;
      o.rata = Object.assign(Object.create(THREE.Curve.prototype), {
        arcLengthDivisions: 100, v0: perus.v0, v1: perus.v1, v2: perus.v2.clone().add(ero), v3: T,
        getPoint(u, kohde = new THREE.Vector3()) { const w = pehmea((u - u0) / Math.max(1 - u0, 0.01)); return perus.getPoint(u, kohde).addScaledVector(ero, w); },
      });
      o.kohde = { x, y, z, talo: null, normaali: null, viive: o.kohde.viive };
    }
    if (this.kam?.o === o) { this.kam.piste.copy(T); this.kam.katsoo.copy(T); }
  }

  // ------------------------------------------------------------------------------------------ delayed fuze
  /** The warhead punches in through a small hole and goes off inside: rooms burst one after another on every side. */
  _lapaisy(o, osuma) {
    const { P, sirpaleet } = this.X, { ef, tuho, peli, kartta } = P;
    const d = o.rata.getTangent(1).normalize();
    const piste = osuma ? osuma.piste.clone() : new THREE.Vector3(o.kohde.x, o.kohde.y, o.kohde.z);
    const talo = osuma?.talo || o.kohde.talo;
    const n = osuma?.normaali?.clone() || o.kohde.normaali?.clone() || new THREE.Vector3(0, 1, 0);
    if (n.dot(d) > 0) n.negate();
    this.viimeisinOsuma = piste.clone();
    // the way in: a puff, chips and glass, nothing more
    tuho.lisaaReika(talo, piste, 1.2);
    ef.tarisee = 0.7;
    peli.aani?.isku?.('ohjus_osuma', piste.x, piste.z, { voima: 0.45 });
    ef.tuli.lisaa({ x: piste.x + n.x * 0.5, y: piste.y, z: piste.z + n.z * 0.5, elin: 0.12, k0: 3, a: 1, c0: [1, 0.85, 0.55] });
    for (let i = 0; i < 16; i++) {
      const v = 3 + R() * 9;
      ef.savu.lisaa({ x: piste.x + n.x * 0.4, y: piste.y, z: piste.z + n.z * 0.4, vx: n.x * v + (R() - 0.5) * 3, vy: R() * 2, vz: n.z * v + (R() - 0.5) * 3, vastus: 2.4, elin: 2 + R() * 2, k0: 0.4, k1: 2.4, a: 0.7, hav: 0.3, c0: talo.vari, maa: true });
    }
    sirpaleet.kartio({ keskus: piste.clone().addScaledVector(n, 0.5), akseli: d.clone().reflect(n).add(n), leveys: 0.6, n: 40, v0: 5, v1: 18, koko0: 0.07, koko1: 0.4, vari: talo.vari, vana: 0, kuuma: 0.1 });
    if (this.kam?.o === o) { this.kam.osui = 0; this.kam.piste = piste.clone(); this.kam.lapaisy = true; }
    const sisus = piste.clone().addScaledVector(d, 4.5);
    sisus.y = clamp(sisus.y, 1.5, talo.korkeus - 1.5);
    peli.aani?.soita?.('talo_sisasortuma', piste.x, piste.z);
    // a held breath, then it goes off inside
    this.viiveet.push({ t: 0.34, f: () => {
      if (talo.romahtanut) return;
      peli.aani?.isku?.('ohjus_osuma', piste.x, piste.z);
      // the men inside take it twice over; the shell of the house takes less than a surface burst would
      for (const s of talo.sisalla.slice()) if (s.elossa && R() < 0.85) peli.vahingoita(s, 150 + R() * 120, null, true, sisus.x, sisus.z);
      talo._osumaKohta = { x: sisus.x, y: sisus.y, z: sisus.z };
      tuho.vahingoita(talo, 1500, null, null, 'ohjus');          // no new outer hole: the damage is inside
      talo.u.uVaurio.value = Math.max(talo.u.uVaurio.value, 0.62);   // every pane on the block is gone
      if (this.kam?.o === o) this.kam.toinen = 0;                  // second slow motion for the blow-out
      if (!this.henkaisyt.some((h) => h.talo === talo)) this.henkaisyt.push({ talo, t: 0, meshit: [...talo.yla, ...talo.koko, ...talo.muut].map((m) => [m, m.scale.y]) });
      for (let i = 0; i < 5; i++) tuho._sytyta(talo, 0.8);
      ef.tarisee = 2.8;
      ef.valo(sisus.x, talo.korkeus + 1, sisus.z, 6000, 0.5);
      // rooms blow out floor by floor on all four sides, spreading outwards from the hit
      for (const [nx, nz] of [[n.x, n.z], [-n.x, -n.z], [n.z, -n.x], [-n.z, n.x]]) {
        const l = Math.hypot(nx, nz) || 1;
        this._ikkunat(talo, sisus, new THREE.Vector3(nx / l, 0, nz / l), 40);
      }
      // the roof heaves: a ring of dust off its edges, slabs and fire straight up
      const b = talo.bbox;
      for (let i = 0; i < 46; i++) {
        const reuna = i % 4, f = R(), x = reuna < 2 ? lerp(b.x0, b.x1, f) : reuna === 2 ? b.x0 : b.x1, z = reuna >= 2 ? lerp(b.z0, b.z1, f) : reuna === 0 ? b.z0 : b.z1;
        if (Math.hypot(x - sisus.x, z - sisus.z) > 22) continue;
        ef.savu.lisaa({ x, y: talo.korkeus, z, vx: (x - sisus.x) * 0.35, vy: 2 + R() * 4, vz: (z - sisus.z) * 0.35, vastus: 1.4, nousu: -0.6, elin: 2.5 + R() * 2.5, k0: 0.8, k1: 3.4 + R() * 2, a: 0.7, hav: 0.3, c0: talo.vari, c1: [0.4, 0.38, 0.36] });
      }
      const katto = new THREE.Vector3(sisus.x, talo.korkeus + 0.5, sisus.z);
      {
        sirpaleet.kartio({ keskus: katto, akseli: _v.set(0, 1, 0), leveys: 0.7, n: 70, v0: 6, v1: 20, koko0: 0.12, koko1: 1.1, vari: [0.2, 0.19, 0.18], vana: 0.1, kuuma: 0.15, hajakeskus: 3 });
        sirpaleet.kartio({ keskus: katto, akseli: _v.set(0, 1, 0), leveys: 0.9, n: 12, v0: 9, v1: 21, koko0: 0.25, koko1: 0.6, vari: [0.13, 0.1, 0.08], vana: 0, kuuma: 1, palo: true, hajakeskus: 2 });
      }
      for (let i = 0; i < 12; i++) {
        ef.pilvet.lisaa({ x: sisus.x + (R() - 0.5) * 6, y: talo.korkeus + R(), z: sisus.z + (R() - 0.5) * 6, vx: (R() - 0.5) * 4, vy: 6 + R() * 10, vz: (R() - 0.5) * 4, vastus: 1.6, nousu: 0.4,
          elin: 2 + R() * 2.5, k0: 1.3, k1: 3.5 + R() * 3, a: 0.95, hav: 0.5, g0: 1.5 + R(), g1: 0, c0: [1, 0.45, 0.1], c1: [0.09, 0.075, 0.065] });
      }
      this._himmenna();
    } });
  }

  // ------------------------------------------------------------------------------------------ the hit
  _osu(o, osuma) {
    this.viimeisinOsuma = (osuma ? osuma.piste : new THREE.Vector3(o.kohde.x, o.kohde.y, o.kohde.z)).clone();
    const { P, sirpaleet } = this.X, { ef, tuho, peli, kartta } = P;
    const d = o.rata.getTangent(1).normalize();                       // flight direction at impact
    let piste = osuma ? osuma.piste.clone() : new THREE.Vector3(o.kohde.x, o.kohde.y, o.kohde.z);
    let talo = osuma ? osuma.talo : o.kohde.talo;
    let n = osuma?.normaali?.clone() || o.kohde.normaali?.clone() || new THREE.Vector3(0, 1, 0);
    if (!osuma && !talo) { n.set(0, 1, 0); piste.y = P.navi.nousu(piste.x, piste.z) + 0.1; }
    if (n.dot(d) > 0) n.negate();
    if (talo && talo.romahtanut) talo = null;
    const vaihe = talo?._vaihe || 0;
    const vari = talo ? talo.vari : [0.45, 0.4, 0.32];
    ef.tarisee = 2.5;
    peli.aani?.isku?.('ohjus_osuma', piste.x, piste.z);
    peli._rajahda('ohjus', piste.x, piste.y, piste.z, 0, talo, talo ? n : null);
    // a piece of the building goes with it (the game's own staged collapse may already have taken one)
    if (talo && !talo.romahtanut && (talo._vaihe || 0) === vaihe && talo.korkeus > 4.5) {
      lohkaise(tuho, talo, { x: piste.x, y: piste.y, z: piste.z }, (t) => { const m = 0.6 + R() * 0.5; return [t.vari[0] * m, t.vari[1] * m, t.vari[2] * m]; });
    }
    this._sirpaleet(piste, d, n, talo, vari, sirpaleet);
    if (!talo) this._maapatsas(piste, d);
    // the fire jet blown back out of the hole, scorch and a fire that stays
    const ulos = n.clone().addScaledVector(d.clone().reflect(n), 0.5).normalize();
    for (let i = 0; i < 16; i++) {
      const v = 8 + R() * 26, h = 0.3;
      ef.pilvet.lisaa({ x: piste.x + ulos.x * (1 + R() * 2), y: Math.max(0.8, piste.y + (R() - 0.5) * 2), z: piste.z + ulos.z * (1 + R() * 2),
        vx: (ulos.x + (R() - 0.5) * h) * v, vy: (ulos.y + (R() - 0.3) * h) * v, vz: (ulos.z + (R() - 0.5) * h) * v, vastus: 3.4, nousu: 0.3,
        elin: 1 + R() * 1.3, k0: 1.3, k1: 3.6 + R() * 3, a: 1, hav: 0.55, g0: 1.2 + R() * 1.3, g1: 0, litea: 0.85, c0: [1, 0.46, 0.1], c1: [0.11, 0.09, 0.08], maa: true });
    }
    for (let i = 0; i < 70; i++) {
      const v = 15 + R() * 40;
      ef.tuli.lisaa({ x: piste.x, y: piste.y + 0.3, z: piste.z, vx: (ulos.x + (R() - 0.5) * 1.3) * v, vy: (ulos.y + (R() - 0.35) * 1.2) * v, vz: (ulos.z + (R() - 0.5) * 1.3) * v,
        nousu: -9.8, vastus: 1.1, elin: 0.4 + R() * 0.9, k0: 0.22, k1: 0.05, a: 1, hav: 0.5, c0: [1, 0.86, 0.55], c1: [1, 0.38, 0.08], tuuli: 0 });
    }
    ef.valo(piste.x + n.x * 4, piste.y, piste.z + n.z * 4, 7000, 0.45);
    ef.noki.lisaa(piste.x + n.x * 3, piste.z + n.z * 3, 16 + R() * 6);
    ef.lahde({ laji: 'palo', x: piste.x - n.x * 0.3, y: Math.max(0.4, talo ? kartta.lattia(talo, piste.x, piste.z) < piste.y ? kartta.lattia(talo, piste.x, piste.z) + 0.2 : piste.y - 1 : 0.4), z: piste.z - n.z * 0.3, sade: 2.4, teho: 0.95, kesto: 25 + R() * 15 });
    // the pressure wave, big and slow enough to be seen crossing the yard
    ef.aallot.push({ x: piste.x + n.x * 2, y: piste.y, z: piste.z + n.z * 2, t: 0, kesto: 0.75, R: 34, voima: 1.5, siemen: R() * 30 });
    if (talo) { this._ikkunat(talo, piste, n); this._vaiheet(talo, piste, n); }
    this._savupatsas(piste, n);
    // a beat later the charge goes off inside: the far side of the building blows out along the flight line
    if (talo) this.viiveet.push({ t: 0.13, f: () => {
      const q = kartta.osuma(piste.x + d.x * 45, piste.y + d.y * 45, piste.z + d.z * 45, piste.x + d.x * 1.5, piste.y + d.y * 1.5, piste.z + d.z * 1.5, null, true);
      if (!q || q.talo !== talo || q.piste.y < 0.6) return;
      const m = q.normaali || d.clone();
      if (m.dot(d) < 0) m.negate();
      ef.rajahdys(q.piste.x + m.x, q.piste.y, q.piste.z + m.z, 'sinko', 'talo', m, talo.vari, talo.pinta);
      if (!talo.romahtanut) tuho.lisaaReika(talo, q.piste, 2.6);
      sirpaleet.kartio({ keskus: q.piste, akseli: _v.copy(d).multiplyScalar(0.6).addScaledVector(m, 0.6), leveys: 0.55, n: 70, v0: 9, v1: 26, koko0: 0.1, koko1: 0.65, vari: talo.vari, vana: 0.3, kuuma: 0.05 });
    } });
    // second dust wave rolling out on the ground
    this.viiveet.push({ t: 0.3, f: () => {
      const cx = piste.x + n.x * 4, cz = piste.z + n.z * 4;
      for (let i = 0; i < 44; i++) {
        const a = R() * 6.283, v = 9 + R() * 13;
        ef.savu.lisaa({ x: cx + Math.cos(a) * 2, y: 0.6, z: cz + Math.sin(a) * 2, vx: Math.cos(a) * v, vy: 0.5 + R(), vz: Math.sin(a) * v, vastus: 1.7, nousu: 0.04,
          elin: 3.5 + R() * 3.5, k0: 1.4, k1: 5 + R() * 4, a: 0.4, hav: 0.3, c0: [0.56, 0.5, 0.42], c1: [0.47, 0.45, 0.42], maa: true, tuuli: 0.6 });
      }
    } });
    this._himmenna();
    if (this.kam?.o === o) { this.kam.osui = 0; this.kam.piste = piste.clone(); }
  }

  /** A hit in open ground: a tall column of black earth that hangs and falls back, clods raining around it. */
  _maapatsas(piste, d) {
    const { X } = this, { ef } = X.P, l = Math.hypot(d.x, d.z) || 1, ex = d.x / l, ez = d.z / l;   // leans the way it flew
    for (let i = 0; i < 34; i++) {
      const a = R() * 6.283, r = Math.sqrt(R()) * 3.5, v = 13 + R() * 32, t = 0.1 + R() * 0.09;
      ef.pilvet.lisaa({ x: piste.x + Math.cos(a) * r, y: piste.y + 0.8, z: piste.z + Math.sin(a) * r, vx: Math.cos(a) * r * 1.4 + ex * 4, vy: v, vz: Math.sin(a) * r * 1.4 + ez * 4,
        vastus: 1.5, nousu: -0.9, elin: 2.5 + R() * 3.5, k0: 1.8, k1: 4.5 + R() * 5, a: 0.9, hav: 0.4, g0: i < 7 ? 1.4 : 0, g1: 0, litea: 1,
        c0: [t, t * 0.76, t * 0.52], c1: [t * 2.6, t * 2.2, t * 1.7], maa: true });
    }
    for (let i = 0; i < 60; i++) {   // ragged spikes of soil
      const a = R() * 6.283, s = 2 + R() * 9, v = 10 + R() * 30;
      ef.savu.lisaa({ x: piste.x, y: piste.y + 0.5, z: piste.z, vx: Math.cos(a) * s + ex * 5, vy: v, vz: Math.sin(a) * s + ez * 5, vastus: 1.3, nousu: -3,
        elin: 2 + R() * 2.5, k0: 0.7, k1: 2.2 + R() * 2, a: 0.55, hav: 0.35, c0: [0.2, 0.15, 0.1], c1: [0.42, 0.36, 0.27], maa: true });
    }
    X.sirpaleet.kartio({ keskus: piste, akseli: _v.set(ex * 0.35, 1, ez * 0.35), leveys: 0.65, n: 130, v0: 10, v1: 34, koko0: 0.08, koko1: 0.9, vari: [0.24, 0.19, 0.12], vana: 0.12, kuuma: 0.04 });
    ef.noki.lisaa(piste.x, piste.z, 18 + R() * 5);
  }

  /** In slow motion the flash and the blast lights last for seconds: keep them from burning the picture white. */
  _himmenna() {
    const { ef } = this.X.P, yo = ef.yo;
    for (const v of ef.valot) if (v.t > 0) v.max = Math.min(v.max, yo ? 2600 : 3200);
    for (const f of ef.salamat) f.voima = Math.min(f.voima, 0.55);   // at full speed the flash may hit hard
  }

  /**
   * käyttäjä 17.12.: the hit was "osuu, hajoo, tippuu" in three beats. Now it keeps coming apart for seconds: the facade
   * tears panel by panel, things cook off inside and spit jets out of the openings, the edge of the wound rains, and
   * what was left hanging comes down in an after-collapse.
   */
  _vaiheet(talo, piste, n) {
    const { P, sirpaleet: S } = this.X, { ef, tuho, kartta } = P;
    const sx = -n.z, sz = n.x, elossa = () => !talo.romahtanut;
    const vari = () => { const m = 0.6 + R() * 0.5; return [talo.vari[0] * m, talo.vari[1] * m, talo.vari[2] * m]; };
    const julkisivu = (sivu, y) => {   // a point on the struck facade, `sivu` metres along it
      const x = piste.x + sx * sivu, z = piste.z + sz * sivu;
      const q = kartta.osuma(x + n.x * 6, y, z + n.z * 6, x - n.x * 6, y, z - n.z * 6, null, true);
      return q && q.talo === talo ? q : null;
    };
    // where the wall has already fallen the break-up moves to what still stands next to it
    const etsi = (sivu, y) => {
      for (const k of [1, 1.7, -1.7, 2.6, -2.6]) {
        const q = julkisivu(sivu * k, Math.max(1.2, Math.min(y, kartta.lattia(talo, piste.x + sx * sivu * k - n.x * 1.5, piste.z + sz * sivu * k - n.z * 1.5) - 1)));
        if (q) return q;
      }
      return null;
    };
    for (let i = 0; i < 8; i++) this.viiveet.push({ t: 0.3 + i * 0.2 + R() * 0.15, f: () => {   // 1) panels let go, further out each time
      const q = elossa() && etsi((R() < 0.5 ? -1 : 1) * (2.5 + i * 0.9 + R() * 2), clamp(piste.y + (R() - 0.6) * (4 + i), 1.5, talo.korkeus - 0.8));
      if (!q) return;
      const m = q.normaali || n, p = q.piste;
      tuho.lisaaReika(talo, p, 1.3 + R() * 1.1);
      S.kartio({ keskus: { x: p.x + m.x * 0.5, y: p.y, z: p.z + m.z * 0.5 }, akseli: _v.set(m.x, -0.25, m.z), leveys: 0.55, n: 12 + Math.round(R() * 8), v0: 1.5, v1: 8, koko0: 0.25, koko1: 1.5, vari: talo.vari, vana: 0.25, kuuma: 0.04, hajakeskus: 1.6 });
      for (let k = 0; k < 7; k++) ef.savu.lisaa({ x: p.x + m.x * 0.6 + (R() - 0.5) * 2, y: p.y + (R() - 0.5) * 2, z: p.z + m.z * 0.6 + (R() - 0.5) * 2, vx: m.x * (1 + R() * 3), vy: -1 - R() * 3, vz: m.z * (1 + R() * 3),
        vastus: 0.8, elin: 3 + R() * 3, k0: 0.8, k1: 3 + R() * 2, a: 0.6, hav: 0.35, c0: vari(), maa: true });
      ef.aani?.narahdus?.(p.x, p.y, p.z, 0.8);
      ef.tarisee = Math.min(2.5, ef.tarisee + 0.25);
    } });
    for (const t of [0.75, 1.35, 2.1, 3]) this.viiveet.push({ t: t + R() * 0.25, f: () => {       // 2) cook-offs: jets of debris and flame
      const q = elossa() && etsi((R() - 0.5) * 12, clamp(piste.y + (R() - 0.5) * 6, 1.5, talo.korkeus - 0.8));
      if (!q) return;
      const m = q.normaali || n, k = { x: q.piste.x + m.x * 0.6, y: q.piste.y, z: q.piste.z + m.z * 0.6 };
      ef.rajahdys(k.x, k.y, k.z, 'kasikranaatti', 'talo', m, talo.vari, talo.pinta);
      S.kartio({ keskus: k, akseli: _v.set(m.x, 0.2, m.z), leveys: 0.32, n: 45, v0: 12, v1: 34, koko0: 0.06, koko1: 0.5, vari: talo.vari, vana: 0.2, kuuma: 0.3, hajakeskus: 0.5 });
      S.kartio({ keskus: k, akseli: _v.set(m.x, 0.7, m.z), leveys: 0.7, n: 6, v0: 9, v1: 20, koko0: 0.2, koko1: 0.5, vari: [0.12, 0.1, 0.08], vana: 0, kuuma: 1, palo: true });
      tuho.lisaaReika(talo, q.piste, 1.6);
    } });
    for (let i = 0; i < 9; i++) this.viiveet.push({ t: 0.5 + i * 0.28, f: () => {                  // 3) a steady rain off the wound's edge
      const q = elossa() && etsi((R() - 0.5) * 9, clamp(piste.y + 1 + R() * 4, 1.5, talo.korkeus - 0.3));
      if (q) S.kartio({ keskus: { x: q.piste.x + n.x * 0.4, y: q.piste.y, z: q.piste.z + n.z * 0.4 }, akseli: _v.set(n.x, -0.6, n.z), leveys: 0.5, n: 6, v0: 0.5, v1: 4, koko0: 0.12, koko1: 0.7, vari: talo.vari, vana: 0, kuuma: 0, hajakeskus: 1.5 });
    } });
    if (talo.korkeus > 8) this.viiveet.push({ t: 1.5, f: () => {                                   // 4) the after-collapse
      if (elossa()) lohkaise(tuho, talo, { x: piste.x, y: Math.max(2.5, piste.y - 3), z: piste.z }, () => vari());
    } });
  }

  /** The black column that climbs out of a wound, lit from below for its first moment. */
  _savupatsas(piste, n, koko = 1) {
    const { ef } = this.X.P;
    this.viiveet.push({ t: 0.22, f: () => {
      for (let i = 0; i < 16; i++) {
        const k = i / 16, tumma = 0.09 + R() * 0.09;
        ef.pilvet.lisaa({ x: piste.x + n.x * (1 + R() * 3) + (R() - 0.5) * 4, y: piste.y + R() * 2, z: piste.z + n.z * (1 + R() * 3) + (R() - 0.5) * 4,
          vx: n.x * (1 + R() * 3) + (R() - 0.5) * 2, vy: (2.5 + k * 9 + R() * 2) * koko, vz: n.z * (1 + R() * 3) + (R() - 0.5) * 2, vastus: 0.75, nousu: 0.35,
          elin: 7 + R() * 6, k0: 1.6 * koko, k1: (4.5 + R() * 4) * koko, a: 0.7 + R() * 0.2, hav: 0.45, g0: i < 5 ? 1.6 : 0, g1: 0, litea: 1,
          c0: [tumma, tumma * 0.9, tumma * 0.82], c1: [tumma * 2.4, tumma * 2.3, tumma * 2.2] });
      }
    } });
  }

  /** The blast runs through the floors: windows around the hit blow out one after another, glass and flame first. */
  _ikkunat(talo, piste, n, syvyys = 7) {
    const { P, sirpaleet } = this.X, { ef, kartta } = P;
    const sx = -n.z, sz = n.x;   // along the wall
    for (let i = 0, tehty = 0; i < 60 && tehty < 13; i++) {
      const sivu = (R() - 0.5) * 26, y = clamp(piste.y + (R() - 0.55) * 10, 1.4, talo.korkeus - 0.9);
      const x = piste.x + sx * sivu, z = piste.z + sz * sivu;
      const q = kartta.osuma(x + n.x * syvyys, y, z + n.z * syvyys, x - n.x * syvyys, y, z - n.z * syvyys, null, true);
      if (!q || q.talo !== talo || Math.abs(sivu) < 3) continue;
      tehty++;
      const m = q.normaali || n, p = q.piste;
      this.viiveet.push({ t: 0.07 + Math.abs(sivu) * 0.022 + R() * 0.12, f: () => {
        for (let k = 0; k < 16; k++) {   // glittering glass
          const v = 5 + R() * 13;
          ef.tuli.lisaa({ x: p.x + m.x * 0.3, y: p.y + (R() - 0.5), z: p.z + m.z * 0.3, vx: m.x * v + (R() - 0.5) * 6, vy: (R() - 0.3) * 6, vz: m.z * v + (R() - 0.5) * 6,
            nousu: -9.8, vastus: 0.9, elin: 0.3 + R() * 0.6, k0: 0.12, k1: 0.05, a: 0.9, hav: 0.4, c0: [0.75, 0.85, 0.95], tuuli: 0 });
        }
        for (let k = 0; k < 5; k++) {   // a tongue of fire out of the window
          const v = 5 + R() * 9;
          ef.tuli.lisaa({ x: p.x + m.x * 0.4, y: p.y, z: p.z + m.z * 0.4, vx: m.x * v + (R() - 0.5) * 2, vy: 0.5 + R() * 2.5, vz: m.z * v + (R() - 0.5) * 2,
            vastus: 3.4, nousu: 2, elin: 0.28 + R() * 0.4, k0: 0.9, k1: 2.4 + R(), a: 0.95, hav: 0.3, c0: [1, 0.66, 0.24], c1: [0.7, 0.16, 0.03] });
        }
        for (let k = 0; k < 3; k++) {
          const v = 3 + R() * 6, t = 0.14 + R() * 0.12;
          ef.savu.lisaa({ x: p.x + m.x, y: p.y, z: p.z + m.z, vx: m.x * v, vy: 0.6 + R(), vz: m.z * v, vastus: 1.9, nousu: 0.5,
            elin: 2.5 + R() * 3, k0: 0.8, k1: 3.2 + R() * 1.5, a: 0.62, hav: 0.3, c0: [t, t * 0.92, t * 0.85], c1: [t * 2, t * 1.9, t * 1.8] });
        }
        sirpaleet.kartio({ keskus: { x: p.x + m.x * 0.5, y: p.y, z: p.z + m.z * 0.5 }, akseli: _v.set(m.x, 0.15, m.z), leveys: 0.6, n: 9, v0: 5, v1: 17, koko0: 0.07, koko1: 0.42, vari: talo.vari, vana: 0, kuuma: 0.25, hajakeskus: 0.4 });
        ef.lahde({ laji: 'palo', x: p.x + m.x * 0.2, y: Math.max(0.4, p.y - 0.8), z: p.z + m.z * 0.2, sade: 0.8, teho: 0.45, kesto: 3 + R() * 8 });
      } });
    }
  }

  /** The debris leaves along the angle of the hit: thrown back out of the wall, and sprayed onwards at a slant. */
  _sirpaleet(piste, d, n, talo, vari, S) {
    const keskus = piste.clone().addScaledVector(n, 0.8);
    const heijastus = d.clone().reflect(n);
    const sivu = d.clone().addScaledVector(n, -d.dot(n));             // flight direction along the surface
    const sivuL = sivu.length();
    if (sivuL > 0.05) sivu.multiplyScalar(1 / sivuL);
    const maa = !talo;
    const v = talo ? vari : [0.3, 0.25, 0.17];
    // thrown back out of the face
    S.kartio({ keskus, akseli: n.clone().multiplyScalar(0.8).addScaledVector(heijastus, 0.75).addScaledVector(YLOS, maa ? 0.5 : 0.3), leveys: 0.75, n: 150, v0: 7, v1: 27, koko0: 0.08, koko1: maa ? 0.6 : 0.95, vari: v, vana: 0.08, kuuma: 0.06 });
    // the slanted fan: carries the missile's momentum, streaks down and away to the ground
    if (sivuL > 0.05) {
      const akseli = sivu.clone().addScaledVector(n, maa ? 0.5 : 0.4);
      S.kartio({ keskus, akseli, leveys: 0.3, n: 120, v0: 16, v1: 42, koko0: 0.07, koko1: 0.6, vari: v, vana: 0.1, kuuma: 0.22 });
      // a few big slabs that are easy to follow with the eye
      S.kartio({ keskus, akseli: akseli.clone().addScaledVector(n, 0.3).addScaledVector(YLOS, 0.25), leveys: 0.4, n: 12, v0: 11, v1: 22, koko0: 0.9, koko1: 1.7, vari: v, vana: 1, kuuma: 0.2 });
    }
    // burning lumps thrown high: they come down in arcs, trailing flame and black smoke
    S.kartio({ keskus, akseli: n.clone().multiplyScalar(0.7).addScaledVector(YLOS, 1).addScaledVector(sivu, 0.3), leveys: 0.75, n: 16, v0: 13, v1: 26, koko0: 0.25, koko1: 0.75, vari: [0.14, 0.1, 0.08], vana: 0, kuuma: 1, palo: true });
    // dark splinters: rebar, window frames
    S.kartio({ keskus, akseli: n.clone().add(heijastus), leveys: 1.1, n: 50, v0: 14, v1: 34, koko0: 0.05, koko1: 0.3, vari: [0.09, 0.08, 0.075], vana: 0.1, kuuma: 0.35 });
  }

  // ------------------------------------------------------------------------------------------ follow camera (real time)
  _kameraAlku(o) {
    const { P } = this.X, k = P.kartta, T = new THREE.Vector3(o.kohde.x, o.kohde.y, o.kohde.z);
    const tulo = o.rata.getPoint(0).sub(T);
    const n = o.kohde.normaali, seina = n && Math.abs(n.y) < 0.5;
    const katsoo = T.clone(); if (seina) katsoo.addScaledVector(n, 2.5);
    // a point is a good camera spot when it is in the open air and sees what it has to
    const ilmassa = (c) => c.y > k.korkeus(c.x, c.z) + 2.5;
    const nakee = (c, q) => { const h = k.osuma(c.x, c.y, c.z, q.x, q.y, q.z); return !h || h.piste.distanceTo(q) < 3.5; };
    const puut = k.tuhottavat.filter((e) => e.laji === 'puu' && Math.hypot(e.x - T.x, e.z - T.z) < 130);
    const puita = (c, q) => {   // crowns between the camera and what it should see
      let m = 0;
      for (const e of puut) {
        if (pisteJanaEt(e.x, e.z, c.x, c.z, q.x, q.z) > 3.2) continue;
        const dx = q.x - c.x, dz = q.z - c.z, u = clamp(((e.x - c.x) * dx + (e.z - c.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (u < 0.92 && c.y + (q.y - c.y) * u < 13) m++;
      }
      return m;
    };
    // impact view: three quarters onto the struck face, low enough to watch the pieces come down
    const perus = seina ? Math.atan2(n.z, n.x) : Math.atan2(tulo.z, tulo.x) + 1.2;
    const maa = katsoo.clone(); if (seina) maa.addScaledVector(n, 6); maa.y = 2;
    const yla = katsoo.clone(); yla.y += 6;
    let paikka = null, suunta = 1, paras = -1;
    for (const ka of [0.75, -0.75, 0.45, -0.45, 1.05, -1.05, 0.15, 1.45, -1.45]) {
      const maassa = !seina && T.y < 1.5;            // open ground: closer in, so the column of earth fills the frame
      for (const et of maassa ? [38, 48, 62] : [50, 64, 38, 85]) {
        for (const y of maassa ? [15, 22, 34, 55] : [Math.max(19, T.y * 0.6 + 10), T.y + 24, T.y + 36, T.y + 60]) {
          const c = new THREE.Vector3(T.x + Math.cos(perus + ka) * et, y, T.z + Math.sin(perus + ka) * et);
          // the later, pulled-back position of the slow arc must be free as well
          const s = ka > 0 ? 1 : -1;
          const myohemmin = c.clone().sub(katsoo).applyAxisAngle(YLOS, -s * 0.2).multiplyScalar(1.3).add(katsoo); myohemmin.y += 3;
          if (!ilmassa(c) || !ilmassa(myohemmin)) continue;
          const nakyy = (nakee(c, katsoo) ? 4 : 0) + (nakee(c, maa) ? 2 : 0) + (nakee(c, yla) ? 1 : 0) + (nakee(myohemmin, katsoo) ? 2 : 0);
          const pisteet = nakyy * 10 - Math.min(6, puita(c, katsoo) + puita(c, maa)) * 7 - Math.abs(Math.abs(ka) - 0.75) * 6 - Math.abs(et - (maassa ? 42 : 52)) * 0.08 - (y - T.y) * 0.12;
          if (pisteet > paras) { paras = pisteet; paikka = c; suunta = s; }
        }
      }
    }
    paikka ||= new THREE.Vector3(T.x + Math.cos(perus) * 50, T.y + 70, T.z + Math.sin(perus) * 50);
    // fly-by view: beside the path, seeing the whole pass
    const kohdat = [0.56, 0.68, 0.8].map((u) => o.rata.getPoint(u));
    const sivu = new THREE.Vector3(-tulo.z, 0, tulo.x).normalize();
    let lento = null;
    for (const d of [12, -12, 22, -22]) {
      for (const h of [11, 19, 30, 3]) {
        const c = kohdat[1].clone().addScaledVector(sivu, d); c.y = Math.max(5, c.y + h);
        if (ilmassa(c) && kohdat.every((q) => nakee(c, q) && !puita(c, q))) { lento = c; break; }
      }
      if (lento) break;
    }
    lento ||= kohdat[1].clone().add(new THREE.Vector3(0, 14, 0));
    this.kam = { o, paikka, suunta, lento, katsoo, t: 0, osui: null, piste: T };
    this.X.kameraAlkoi?.();
    this.viimeisinKamera = { paikka: paikka.clone(), katsoo: katsoo.clone(), T: T.clone() };
  }

  get kamera() { return !!this.kam; }

  ohita() {
    if (!this.kam) return;
    this.kam = null; this.hidastus = 1;
    this.X.kameraPaattyi?.();
  }

  /** Drives the THREE camera. rdt = real seconds. Returns false when there is nothing to show. */
  ajaKameraa(rdt, kamera, rtsk) {
    const c = this.kam;
    if (!c) return false;
    c.t += rdt;
    const o = c.o, s = o.t / KESTO;
    let fov = 40, katse;
    if (c.osui === null) {
      // slow motion starts just before the warhead arrives
      this.hidastus = 1;   // käyttäjä 17.12.: "ne hidastukset voi ottaa kokonaan pois"
      if (s < 0.5) {
        const sivu = _v.crossVectors(o.v, YLOS).normalize();
        const et = lerp(10, 19, pehmea(s / 0.5));
        kamera.position.copy(o.p).addScaledVector(o.v, -et).addScaledVector(sivu, lerp(6.5, 2.5, pehmea(s / 0.5)));
        kamera.position.y += lerp(2.2, 5, pehmea(s / 0.5));
        katse = _w.copy(o.p).addScaledVector(o.v, 14);
        fov = 44;
      } else if (s < 0.8) {
        kamera.position.copy(c.lento);
        katse = _w.copy(o.p);
        fov = clamp(THREE.MathUtils.radToDeg(Math.atan(8 / Math.max(8, c.lento.distanceTo(o.p)))) * 2, 13, 55);
      } else {
        kamera.position.copy(c.paikka);
        katse = _w.copy(c.katsoo).lerp(o.p, 0.45 * (1 - pehmea((s - 0.8) / 0.2)));
        fov = 38;
      }
      if (s < 0.5) { const a = 0.05; kamera.position.x += Math.sin(c.t * 37) * a; kamera.position.y += Math.sin(c.t * 29) * a; }
    } else {
      c.osui += rdt;
      if (c.osui < 3) this._himmenna();                 // cars catching fire flash too
      const viive = !!c.lapaisy && c.toinen === undefined && c.osui < 3.5;   // waiting for the charge to go off inside
      if (c.toinen !== undefined) c.toinen += rdt;
      this.hidastus = 1;
      // slow arc and pull-back around the wound
      const rel = _v.copy(c.paikka).sub(c.katsoo);
      rel.applyAxisAngle(YLOS, -c.suunta * c.osui * 0.043).multiplyScalar(1 + 0.065 * c.osui);
      rel.y += c.osui * 0.65;
      kamera.position.copy(c.katsoo).add(rel);
      const j = Math.max(0, 1 - c.osui / 1.3) ** 2 * 0.7;
      kamera.position.x += Math.sin(c.osui * 61) * j; kamera.position.y += Math.sin(c.osui * 47) * j;
      katse = _w.copy(c.katsoo); katse.y = Math.max(1.5, c.katsoo.y * 0.75);
      fov = 38 + Math.min(10, c.osui * 3);
      if (c.toinen !== undefined ? c.toinen > 4.4 : c.osui > 6.4) { this.ohita(); rtsk.katso(c.piste.x, c.piste.z); return false; }
    }
    kamera.lookAt(katse);
    kamera.fov = fov; kamera.near = 0.6; kamera.far = 3000; kamera.updateProjectionMatrix(); kamera.updateMatrixWorld();
    // sound ear, shadows and haze follow what is on screen
    rtsk.kohde.set(katse.x, 0, katse.z);
    rtsk.varjo.x = katse.x; rtsk.varjo.z = katse.z; rtsk.varjo.sade = 170;
    rtsk.sumuEtaisyys = 420;
    return true;
  }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const SADE_N = 48, _q2 = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m2 = new THREE.Matrix4(), _s2 = new THREE.Vector3(), _c2 = new THREE.Color();
