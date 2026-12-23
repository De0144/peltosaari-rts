// The called strikes (iskut.js) at the missile's level of spectacle: debris along the line of attack, buildings
// opening up, and a follow camera for the player's own strikes (chase the plane, ride the bomb, watch it land in
// slow motion). Any key or click gives the normal view back.
import * as THREE from 'three';
import { lohkaise } from './vaurio.js';
import { vapaaPaikka } from './ohjus.js';
import { vrng as R, clamp, lerp } from './apu.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const murska = (t) => { const m = 0.6 + R() * 0.5; return [t.vari[0] * m, t.vari[1] * m, t.vari[2] * m]; };

/** Extra debris and damage show for a strike hit. p = point, d = flight direction of the round or bomb. */
export function iskutehoste(X, laji, p, d, talo, vaihe) {
  const { P, sirpaleet: S, ohjus } = X, { ef } = P;
  const l = Math.hypot(d.x, d.z), ex = l > 0.05 ? d.x / l : 0, ez = l > 0.05 ? d.z / l : 0;
  const keskus = { x: p.x, y: p.y + 0.5, z: p.z };
  const vari = talo ? talo.vari : [0.3, 0.24, 0.16];
  if (laji === 'a10') {          // one shell: a few chips skipping on along the line of fire
    S.kartio({ keskus, akseli: _v.set(ex, 0.75, ez), leveys: 0.55, n: 6, v0: 7, v1: 22, koko0: 0.07, koko1: 0.36, vari, vana: 0, kuuma: 0.2, hajakeskus: 0.3 });
    return;
  }
  if (laji === 'palopommi') {    // the burning gel splashes forward in arcs
    S.kartio({ keskus, akseli: _v.set(ex, 0.8, ez), leveys: 0.6, n: 11, v0: 12, v1: 27, koko0: 0.18, koko1: 0.5, vari: [0.1, 0.08, 0.07], vana: 0, kuuma: 1, palo: true });
    for (let i = 0; i < 7; i++) {
      const v = 9 + R() * 16;
      ef.pilvet.lisaa({ x: p.x + ex * i * 0.8, y: p.y + 1.5, z: p.z + ez * i * 0.8, vx: ex * v + (R() - 0.5) * 4, vy: 2 + R() * 5, vz: ez * v + (R() - 0.5) * 4, vastus: 1.7, nousu: 0.5,
        elin: 2 + R() * 1.6, k0: 1.4, k1: 4.5 + R() * 3, a: 1, hav: 0.5, g0: 2 + R() * 1.5, g1: 0, c0: [1, 0.42, 0.08], c1: [0.07, 0.055, 0.05], maa: true });
    }
    return;
  }
  const iso = laji === 'isopommi', pommi = laji === 'pommi' || iso;
  const k = iso ? 2.4 : pommi ? 1 : 0.55;
  // the shock's refraction: the big one's is wide, so it is kept gentler or the next houses seem to melt
  ef.aallot.push({ x: p.x, y: p.y + 1, z: p.z, t: 0, kesto: iso ? 1.4 : 0.7, R: 34 * (iso ? 2.6 : k), voima: iso ? 0.8 : 1.4, siemen: R() * 30 });
  // thrown forward along the attack, back and up, and burning lumps in high arcs
  if (l > 0.05) S.kartio({ keskus, akseli: _v.set(ex, 0.55, ez), leveys: 0.42, n: Math.round(100 * k), v0: 14, v1: 38 + 8 * k, koko0: 0.08, koko1: 0.7, vari, vana: 0.12, kuuma: 0.15 });
  S.kartio({ keskus, akseli: _v.set(-ex * 0.25, 1, -ez * 0.25), leveys: iso ? 1.1 : 0.8, n: Math.round(70 * k), v0: 9, v1: 24 + 12 * k, koko0: 0.1, koko1: 0.8 * Math.sqrt(k) + 0.3, vari, vana: 0.08, kuuma: 0.06 });
  S.kartio({ keskus, akseli: _v.set(ex * 0.3, 1, ez * 0.3), leveys: 1, n: Math.round(13 * k), v0: 13, v1: 26 + 8 * k, koko0: 0.3, koko1: 0.85, vari: [0.13, 0.1, 0.08], vana: 0, kuuma: 1, palo: true });
  if (talo && !talo.romahtanut) {
    if (pommi && (talo._vaihe || 0) === vaihe && talo.korkeus > 4.5) lohkaise(P.tuho, talo, { x: p.x, y: p.y, z: p.z }, murska);
    const n = new THREE.Vector3(-ex || 1, 0, -ez);            // the facades either side along the attack blow out
    n.normalize();
    if (!pommi) ohjus._ikkunat(talo, keskus, n, 24);
    else {   // the bomb goes down through the floors: windows burst on both sides, high and low, and fire stands up
      for (const y of [talo.korkeus * 0.7, talo.korkeus * 0.3]) {
        const q = { x: p.x, y, z: p.z };
        ohjus._ikkunat(talo, q, n, 30); ohjus._ikkunat(talo, q, n.clone().negate(), 30);
      }
      for (let i = 0; i < 20; i++) {
        const v = 10 + R() * 26;
        ef.pilvet.lisaa({ x: p.x + (R() - 0.5) * 6, y: p.y + R() * 2, z: p.z + (R() - 0.5) * 6, vx: (R() - 0.5) * 9, vy: v, vz: (R() - 0.5) * 9, vastus: 2, nousu: 0.5,
          elin: 1.8 + R() * 2, k0: 1.8, k1: 4.5 + R() * 4, a: 1, hav: 0.5, g0: 1.6 + R() * 1.4, g1: 0, c0: [1, 0.45, 0.1], c1: [0.09, 0.075, 0.065] });
      }
      ohjus._savupatsas(keskus, { x: 0, z: 0 }, 1.4);
      // the bomb has gone down through the floors: a beat later the second blast comes from inside, lower down,
      // the corner drops another two storeys and both facades spit their walls out
      if (!iso) ohjus.viiveet.push({ t: 0.4, f: () => {
        if (talo.romahtanut) return;
        const y2 = Math.max(2.2, talo.korkeus * 0.35);
        ef.rajahdys(p.x, y2, p.z, 'tykki', 'talo', new THREE.Vector3(n.x, 0.35, n.z).normalize(), talo.vari, talo.pinta);
        lohkaise(P.tuho, talo, { x: p.x, y: y2, z: p.z }, murska);
        for (const m of [n, n.clone().negate()]) {
          const q = P.kartta.osuma(p.x + m.x * 45, y2, p.z + m.z * 45, p.x, y2, p.z, null, true);
          if (!q || q.talo !== talo) continue;
          P.tuho.lisaaReika(talo, q.piste, 2.4);
          ohjus._vaiheet(talo, q.piste, m);   // and both facades go on breaking up in steps, like a missile hit (panels, fire, falling rubble)
          S.kartio({ keskus: q.piste, akseli: _v.set(m.x, 0.22, m.z), leveys: 0.5, n: 70, v0: 8, v1: 27, koko0: 0.1, koko1: 0.95, vari: talo.vari, vana: 0.14, kuuma: 0.1, hajakeskus: 2.5 });
          for (let i = 0; i < 12; i++) {
            const v = 6 + R() * 14;
            ef.savu.lisaa({ x: q.piste.x + m.x, y: y2 + (R() - 0.5) * 3, z: q.piste.z + m.z, vx: m.x * v + (R() - 0.5) * 5, vy: R() * 2, vz: m.z * v + (R() - 0.5) * 5, vastus: 1.6,
              elin: 3 + R() * 3, k0: 1, k1: 4 + R() * 3, a: 0.6, hav: 0.3, c0: talo.vari, c1: [0.42, 0.4, 0.38], maa: true });
          }
        }
        ef.tarisee = Math.min(3, ef.tarisee + 1.6);
        ohjus._himmenna();
      } });
    }
  } else if (pommi) ohjus._maapatsas(new THREE.Vector3(p.x, p.y, p.z), new THREE.Vector3(d.x, d.y, d.z));
  if (iso) {   // the whole neighbourhood: windows go in every building the wave reaches
    const lahella = P.kartta.taloLista.filter((t) => !t.romahtanut && t !== talo).map((t) => ({ t, d: Math.hypot(t.x - p.x, t.z - p.z) })).filter((q) => q.d < 85).sort((a, b) => a.d - b.d).slice(0, 4);
    for (const { t } of lahella) {
      const n = new THREE.Vector3(p.x - t.x, 0, p.z - t.z).normalize();
      ohjus._ikkunat(t, { x: t.x, y: Math.min(t.korkeus * 0.6, 9), z: t.z }, n, 30);
    }
    // the shock reaches each wall facing the blast in turn (at the speed of sound) and the facade comes apart in steps:
    // panels tear off, fire and debris spit out of the openings, rubble keeps raining from the wound
    const seinat = P.kartta.taloLista.filter((t) => !t.romahtanut && t.korkeus > 4).map((t) => ({ t, d: Math.hypot(t.x - p.x, t.z - p.z) })).filter((q) => q.d < 75).sort((a, b) => a.d - b.d).slice(0, 3);
    for (const { t, d } of seinat) {
      const y = Math.min(t.korkeus * 0.5, 9), q = P.kartta.osuma(p.x, y, p.z, t.x, y, t.z, null, true);
      if (!q || q.talo !== t) continue;
      const n = new THREE.Vector3(q.normaali.x, 0, q.normaali.z).normalize();
      if (n.lengthSq() < 0.5) continue;
      ohjus.viiveet.push({ t: 0.08 + q.piste.distanceTo(_w.set(p.x, y, p.z)) / 340, f: () => {
        if (t.romahtanut) return;
        if (q.piste.distanceTo(_w.set(p.x, y, p.z)) < 45) P.tuho.lisaaReika(t, q.piste, 2.2);
        ohjus._vaiheet(t, q.piste, n);
      } });
    }
  }
}

export class Iskukamera {
  constructor(X) { this.X = X; this.c = null; this.hidastus = 1; }   // X = {P, varattu(), alkoi(), paattyi()}

  get kamera() { return !!this.c; }

  alku(laji, puoli, k, x, z) {
    if (puoli !== 0 || this.c || this.X.varattu()) return;
    this.c = { laji, k, T: new THREE.Vector3(x, Math.max(1, this.X.P.kartta.korkeus(x, z)), z), t: 0, pommi: null, paikka: null, jalkeen: 0, osui: null, puoli: R() < 0.5 ? 1 : -1 };
    this.X.alkoi();
  }
  pommiAlas(pommi, k) { if (this.c && this.c.k === k && !this.c.pommi) this.c.pommi = pommi; }
  osuma(x, z) { const c = this.c; if (c && c.osui === null && Math.hypot(x - c.T.x, z - c.T.z) < 90) c.osui = 0; }

  ohita() {
    if (!this.c) return;
    this.c = null; this.hidastus = 1;
    this.X.P.peli.aani?.normaali?.();
    this.X.paattyi();
  }

  _paikka(perus, kulmat, ets, korkeudet) {
    const c = this.c;
    return vapaaPaikka(this.X.P, c.T, perus, kulmat.map((a) => a * c.puoli), ets, korkeudet.map((h) => h + c.T.y * 0.75));   // heights above a roof target too
  }

  ajaKameraa(rdt, kamera, rtsk) {
    const c = this.c;
    if (!c) return false;
    c.t += rdt;
    if (c.osui !== null) { c.osui += rdt; if (c.osui > (c.laji === 'isopommi' ? 0.22 : 0.05) && c.osui < 3.5) this.X.himmenna(); }   // slow motion must not hold a white frame
    const k = c.k, T = c.T, kone = k.mesh.position;
    const eteen = _u.set(k.dx, 0, k.dz), sivuX = k.dz * c.puoli, sivuZ = -k.dx * c.puoli;
    const suunta = Math.atan2(k.dz, k.dx);
    let fov = 46, katse = _w, hid = 1, loppu = false;
    const jahti = (etaisyys, ylos) => {   // behind and beside the plane, looking down its line at the target
      kamera.position.set(kone.x - k.dx * etaisyys + sivuX * etaisyys * 0.32, kone.y + ylos, kone.z - k.dz * etaisyys + sivuZ * etaisyys * 0.32);
      katse.copy(kone).addScaledVector(eteen, 26); katse.y -= 9;
    };
    if (c.laji === 'a10') {
      if (k.s < -222) jahti(lerp(60, 38, clamp((k.s + 430) / 208, 0, 1)), 15);
      else {
        // the strafe walks towards the camera and the plane comes over it
        c.paikka ||= this._paikka(suunta, [0.7, -0.7, 0.45, -0.45, 1.05, -1.05, 1.5], [46, 60, 36, 80], [11, 16, 24, 40, 55]);
        kamera.position.copy(c.paikka);
        // tilted up enough that the approaching plane is in the picture above the walking hits
        // ...but once it has gone over, the shot settles back on the hits instead of following it up into empty sky
        const seuraa = clamp(1 - (k.s - 15) / 55, 0, 1);
        katse.set(T.x - k.dx * 10 + (kone.x - T.x) * 0.16 * seuraa, 7 + Math.max(0, Math.min(kone.y, 80) - 20) * 0.3 * seuraa, T.z - k.dz * 10 + (kone.z - T.z) * 0.16 * seuraa);
        fov = 56;
        hid = k.s < -55 ? 0.42 : 1;
        if (c.osui !== null) { if (c.osui < 1.1) hid = 0.3; if (c.osui > 4.6) loppu = true; }
      }
    } else if (c.laji === 'palopommi') {
      if (k.s < -110) jahti(lerp(70, 52, clamp((k.s + 380) / 270, 0, 1)), 17);
      else {
        c.paikka ||= this._paikka(suunta + Math.PI / 2 * c.puoli, [0.3, -0.3, 0.8, -0.8, 3.14], [62, 78, 50, 95], [17, 28, 44, 70]);
        kamera.position.copy(c.paikka);
        katse.set(T.x + k.dx * 4, T.y * 0.6 + 3, T.z + k.dz * 4);
        fov = 46;
        if (c.osui !== null) { hid = c.osui < 2.2 ? 0.4 : 1; if (c.osui > 5.6) loppu = true; }
        else if (c.pommi) hid = 0.6;
      }
    } else {   // dive bomb and the big one
      const iso = c.laji === 'isopommi', p = c.pommi, u = p ? p.t / p.kesto : 0;
      if (!p) jahti(iso ? 110 : lerp(75, 56, clamp((k.s + 380) / 230, 0, 1)), iso ? 22 : 18);
      else if (u < (iso ? 0.55 : 0.68) && c.osui === null) {
        // riding the bomb
        const m = p.mesh.position;
        _v.set(p.x - m.x, p.y - m.y, p.z - m.z).normalize();
        if (iso) { kamera.position.set(m.x + sivuX * 62 - k.dx * 30, m.y + 26, m.z + sivuZ * 62 - k.dz * 30); katse.copy(m); katse.y -= 6; fov = 36; }
        else { kamera.position.copy(m).addScaledVector(_v, -9); kamera.position.x += sivuX * 13; kamera.position.z += sivuZ * 13; kamera.position.y -= 1.5; katse.copy(m).addScaledVector(_v, 10); fov = 48; }
      } else {
        c.paikka ||= iso
          ? this._paikka(suunta + Math.PI / 2 * c.puoli, [0.4, -0.4, 1, -1, 2, 3.14], [170, 200, 140], [48, 70, 100])
          : this._paikka(suunta, [1.25, -1.25, 0.8, -0.8, 1.8, -1.8], [56, 70, 44, 90], [20, 30, 45, 70]);
        kamera.position.copy(c.paikka);
        if (c.osui !== null) {   // slow pull-back around the blast
          _v.copy(c.paikka).sub(T).applyAxisAngle(_y, c.puoli * c.osui * 0.035).multiplyScalar(1 + c.osui * (iso ? 0.035 : 0.05));
          kamera.position.copy(T).add(_v); kamera.position.y += c.osui * (iso ? 1.5 : 0.6);
          const j = Math.max(0, 1 - c.osui / 1.4) ** 2 * (iso ? 2 : 0.7);
          kamera.position.x += Math.sin(c.osui * 61) * j; kamera.position.y += Math.sin(c.osui * 47) * j;
        }
        katse.set(T.x, iso ? (c.osui === null ? Math.max(8, p.mesh.position.y * 0.55) : 6 + Math.min(24, c.osui * 7)) : T.y * 0.55 + 3, T.z);
        fov = iso ? 40 + Math.min(12, (c.osui || 0) * 2.5) : 40;
        hid = c.osui === null ? (u > 0.9 ? 0.18 : 0.55) : c.osui < (iso ? 2.6 : 1.6) ? (iso ? 0.3 : 0.16) : 1;
        if (c.osui !== null && c.osui > (iso ? 7.5 : 4.8)) loppu = true;
      }
    }
    // failsafe: a strike that never lands must not hold the camera
    if (c.t > 26 || (k.s > 470 && c.osui === null)) loppu = true;
    hid = 1;   // käyttäjä 17.12.: "ne hidastukset voi ottaa kokonaan pois" (the follow camera stays)
    this.hidastus = 1;
    const hidas = this.hidastus < 0.7;
    if (hidas !== c.hidasAani) { c.hidasAani = hidas; const a = this.X.P.peli.aani; if (hidas) a?.hidasta?.(0.4, 6); else a?.normaali?.(); }
    if (loppu) { this.ohita(); rtsk.katso(T.x, T.z); return false; }
    kamera.lookAt(katse);
    kamera.fov = fov; kamera.near = 0.8; kamera.far = 3000; kamera.updateProjectionMatrix(); kamera.updateMatrixWorld();
    rtsk.kohde.set(katse.x, 0, katse.z);
    rtsk.varjo.x = katse.x; rtsk.varjo.z = katse.z; rtsk.varjo.sade = 180;
    rtsk.sumuEtaisyys = 450;
    return true;
  }
}
const _y = new THREE.Vector3(0, 1, 0);
