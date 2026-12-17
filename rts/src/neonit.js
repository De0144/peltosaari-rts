// The death of a neon (ideas #5): Piletti's signs and the K-Market board go out letter by letter when something
// explodes nearby, with sparks, a blue gas flash and glass; the last letter left stutters. A hard enough hit throws the
// K-Market board off the roof into the street, where it keeps glowing on its back. If the bar's block collapses, a pink
// glow flickers in the rubble for a minute. Visual only (Math.random, never the game RNG).
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';
import { HEHKU } from './yovalot.js';

const R = Math.random;
const SAMMUNUT = 0.06;

/** A sign plane cut into one quad per letter, so each can go dark on its own (vertex colours). */
function kirjainGeo(teksti, w, h, koko, cw, ch, fontti, vasen = null) {
  const g2 = document.createElement('canvas').getContext('2d'); g2.font = fontti(koko);
  const alku = vasen ?? cw / 2 - g2.measureText(teksti).width / 2;
  const rajat = [...teksti].map((_, i) => (i ? (alku + g2.measureText(teksti.slice(0, i)).width) / cw : 0)).concat(1);
  const pos = [], uv = [], vari = [], idx = [];
  for (let i = 0; i < teksti.length; i++) {
    const u0 = Math.max(0, Math.min(1, rajat[i])), u1 = Math.max(0, Math.min(1, rajat[i + 1])), a = i * 4;
    for (const [u, v] of [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]) { pos.push((u - 0.5) * w, (v - 0.5) * h, 0); uv.push(u, v); vari.push(1, 1, 1); }
    idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(vari, 3)); g.setIndex(idx);
  return { g, keskikohdat: [...teksti].map((_, i) => ((rajat[i] + rajat[i + 1]) / 2 - 0.5) * w) };
}

export class Neonit {
  constructor({ scene, kartta, ef }) {
    Object.assign(this, { scene, kartta, ef });
    this.kyltit = []; this.t = 0; this.putoaa = null; this.rauniohehku = null;
    const rajahdys = ef.rajahdys.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { this.osuma(x, y, z, laji); return rajahdys(x, y, z, laji, ...muut); };
  }

  /** keski = centre of the sign in the world, akseli = the direction the text runs ('x' or 'z'). */
  lisaa({ nimi, talo, ryhma, teksti, tex, w, h, koko, cw, ch, fontti, keski, akseli, pinnat, paiva = 0.75, yo = 2.3, vasen = null }) {
    const { g, keskikohdat } = kirjainGeo(teksti, w, h, koko, cw, ch, fontti, vasen);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, vertexColors: true });
    const meshit = pinnat.map(([x, y, z, ry]) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.y = ry; ryhma.add(m); return m; });
    const k = { nimi, talo, ryhma, g, mat, meshit, keski: new THREE.Vector3(...keski), akseli, w, keskikohdat, elossa: [...teksti].map((c) => c !== ' '), paiva, yo, rikki: 0, osumat: 0, kipinoi: 0 };
    this.kyltit.push(k);
    return k;
  }
  asetaYo(yo) { this.yo = yo; for (const k of this.kyltit) k.mat.color.setScalar(yo ? k.yo : k.paiva); }
  /** Power cut (#8, muuntamot.js): the building's signs die - a last surge, then the letters go out one by one. */
  sahkokatko(talo) {
    for (const k of this.kyltit) {
      if (k.talo !== talo || k.katko) continue;
      const elossa = k.elossa.map((e, i) => (e ? i : -1)).filter((i) => i >= 0);
      k.katko = elossa.map((i, n) => ({ i, t: 0.35 + n * (0.12 + R() * 0.16) + R() * 0.1 }));
    }
  }
  _paivitaKatko(k, dt) {
    for (let n = k.katko.length - 1; n >= 0; n--) {
      const q = k.katko[n];
      q.t -= dt;
      if (q.t > 0) { if (q.t < 0.35) this._kirjain(k, q.i, R() < 0.5 ? 1.6 : 0.15); continue; }
      k.elossa[q.i] = false; this._kirjain(k, q.i, SAMMUNUT);
      k.katko.splice(n, 1);
    }
  }

  _kirjain(k, i, kirkkaus) {
    const a = k.g.attributes.color;
    for (let j = i * 4; j < i * 4 + 4; j++) a.setXYZ(j, kirkkaus, kirkkaus, kirkkaus);
    a.needsUpdate = true;
  }
  _paikka(k, i) {
    // the letters run along the axis of the first face (which may be turned round)
    const m = k.meshit[0];
    return new THREE.Vector3(k.keskikohdat[i], 0, 0.05).applyEuler(m.rotation).add(m.position);
  }
  _kipinat(p, n, voima = 1) {
    for (let i = 0; i < n; i++) {
      const sininen = R() < 0.6;
      this.ef.tuli.lisaa({ x: p.x, y: p.y + (R() - 0.5) * 0.5, z: p.z, vx: (R() - 0.5) * 6 * voima, vy: R() * 4 * voima, vz: (R() - 0.5) * 6 * voima, nousu: -9.8, vastus: 0.7,
        elin: 0.35 + R() * 0.7, k0: 0.14, k1: 0.04, a: 1, hav: 0.5, c0: sininen ? [0.65, 0.85, 1.4] : [1.4, 0.55, 0.8], c1: [1, 0.45, 0.1], tuuli: 0 });
    }
  }
  _sarje(k, i) {
    k.elossa[i] = false; this._kirjain(k, i, SAMMUNUT);
    const p = this._paikka(k, i);
    this._kipinat(p, 34, 1.2);
    this.ef.tuli.lisaa({ x: p.x, y: p.y, z: p.z, elin: 0.14, k0: 1.6, k1: 2.6, a: 0.9, hav: 0.1, c0: [0.45, 0.65, 1.5] });   // the gas escaping
    this.ef.valo?.(p.x, p.y - 2, p.z, 45, 0.22, 0x6d9bff, false);
  }

  /** An explosion at (x, y, z). */
  osuma(x, y, z, laji) {
    const sade = (RAJAHTEET[laji]?.sade ?? 6) + 4;
    for (const k of this.kyltit) {
      if (k.pudonnut || k.talo?.romahtanut || !k.ryhma.visible) continue;
      const pituus = k.akseli === 'x' ? x - k.keski.x : z - k.keski.z, sivu = Math.max(0, Math.abs(pituus) - k.w / 2);
      const d = Math.hypot(sivu, y - k.keski.y, k.akseli === 'x' ? z - k.keski.z : x - k.keski.x);
      if (d > sade) continue;
      const voima = 1 - d / sade;
      k.osumat++; k.kipinoi = 25;
      // the letters nearest the blast go first; a lone survivor only on the next hit
      const elossa = k.elossa.map((e, i) => (e ? i : -1)).filter((i) => i >= 0)
        .sort((a, b) => Math.abs(this._paikka(k, a)[k.akseli] - (k.akseli === 'x' ? x : z)) - Math.abs(this._paikka(k, b)[k.akseli] - (k.akseli === 'x' ? x : z)) + (R() - 0.5) * 1.5);
      const n = elossa.length > 1 ? Math.min(elossa.length - 1, 1 + Math.floor(voima * 3.2)) : voima > 0.2 ? elossa.length : 0;
      for (let j = 0; j < n; j++) this._sarje(k, elossa[j]);
      if (n) {
        const aani = this.ef.aani;
        aani?.soita?.('lasi', k.keski.x, k.keski.z, { voima: 0.6 + voima * 0.5 });
        aani?.soita?.('lasi_kilina', k.keski.x, k.keski.z, { viive: 0.5 + R() * 0.4 });
        aani?.neon?.(k.keski.x, k.keski.z, voima);   // short circuit and buzz, if the sound side has it
      }
      if (k.putoava && (voima > 0.55 || k.osumat >= 2)) this._pudota(k);
    }
  }

  // ---- the K-Market board comes off the roof -------------------------------------------------------------------------
  _pudota(k) {
    k.pudonnut = true;
    const P = new THREE.Group(); P.position.copy(k.keski); this.scene.add(P);
    for (const m of k.meshit) { m.position.sub(k.keski); P.add(m); }
    const runko = new THREE.Mesh(new THREE.BoxGeometry(5.95, 1.55, 0.24), new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.55, metalness: 0.5 }));
    runko.position.z = 0; runko.castShadow = true; runko.receiveShadow = true; P.add(runko);
    this._irrotaKartanTaulu();
    const valo = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: k.hehku, color: new THREE.Color(0.3, 0.16, 0.07), transparent: true, depthWrite: false, ...HEHKU }));
    valo.rotation.x = -Math.PI / 2; valo.visible = false; valo.renderOrder = 2; this.scene.add(valo);
    this.putoaa = { k, P, valo, t: 0, kulma: 0, w: 0.5, vy: 0, vz: 0, vaihe: 0 };
    this._kipinat(k.keski, 60, 1.6);
    this.ef.aani?.soita?.('jyrays_metalli', k.keski.x, k.keski.z, { voima: 0.8 });
  }
  /** The kit's own board, legs and lettering on R38: hidden / collapsed to nothing. */
  _irrotaKartanTaulu() {
    const v = new THREE.Vector3();
    this.scene.updateMatrixWorld();
    this.scene.traverse((o) => {
      if (o.name === 'SM_teksti_K_Market') { o.visible = false; return; }
      if (!o.isMesh || o.name !== 'SM_R38_yla') return;
      const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count;
      const sisalla = (i) => { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); return v.x > -6.55 && v.x < 0.3 && v.y > 5.2 && v.y < 7.45 && v.z > -7.15 && v.z < -5.95; };
      let muuttui = false;
      for (let i = 0; i + 2 < n; i += 3) {
        const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
        if (!sisalla(a) || !sisalla(b) || !sisalla(c)) continue;
        if (idx) { idx.setX(i + 1, a); idx.setX(i + 2, a); }
        else { p.setXYZ(b, p.getX(a), p.getY(a), p.getZ(a)); p.setXYZ(c, p.getX(a), p.getY(a), p.getZ(a)); }
        muuttui = true;
      }
      if (muuttui) { p.needsUpdate = true; if (idx) idx.needsUpdate = true; }
    });
  }
  _paivitaPutoava(dt) {
    const f = this.putoaa;
    if (!f || f.vaihe === 2) { if (f) f.valo.visible = this.yo && f.k.elossa.some(Boolean); return; }
    const { P } = f, puoli = 0.71, pohja = f.k.keski.y - puoli;
    f.t += dt;
    if (f.vaihe === 0) {   // tipping over its bottom edge, faster and faster
      f.w += dt * 3.4 * (0.25 + Math.sin(f.kulma)); f.kulma += f.w * dt;
      P.position.set(f.k.keski.x, pohja + Math.cos(f.kulma) * puoli, f.k.keski.z + Math.sin(f.kulma) * puoli);
      if (f.kulma > 1.15) { f.vaihe = 1; f.vz = 2.6; f.vy = -1.2; }
    } else {   // over the edge
      f.vy -= 9.8 * dt; f.kulma = Math.min(Math.PI / 2, f.kulma + f.w * dt);
      P.position.z += f.vz * dt; P.position.y += f.vy * dt;
      if (P.position.y < 0.24) {
        if (f.vy < -4) { f.vy = -f.vy * 0.18; f.vz *= 0.4; P.position.y = 0.24; this._iskeytyy(P.position); }
        else { P.position.y = 0.24; f.vaihe = 2; f.kulma = Math.PI / 2; f.valo.position.set(P.position.x, 0.14, P.position.z); }
      }
    }
    P.rotation.set(f.kulma, f.vaihe === 2 ? 0.07 : 0, 0);
  }
  _iskeytyy(p) {
    for (let i = 0; i < 26; i++) {
      const x = p.x + (R() - 0.5) * 6, z = p.z + (R() - 0.5) * 2;
      this.ef.savu.lisaa({ x, y: 0.4, z, vx: (R() - 0.5) * 3, vy: 0.6 + R(), vz: (R() - 0.5) * 3, vastus: 1.6, nousu: 0.2, elin: 2 + R() * 2, k0: 0.6, k1: 2.6, a: 0.45, hav: 0.3, c0: [0.55, 0.52, 0.48], maa: true });
    }
    for (const sx of [-2.6, 0, 2.6]) this._kipinat({ x: p.x + sx, y: 0.3, z: p.z }, 18);
    this.ef.aani?.soita?.('seina_pelti', p.x, p.z, { voima: 1.2 });
    this.ef.aani?.soita?.('lasi', p.x, p.z, { viive: 0.05 });
  }

  paivita(dt) {
    if (!dt) return;
    this.t += dt;
    for (const k of this.kyltit) {
      if (k.katko?.length) this._paivitaKatko(k, dt);
      const elossa = [];
      k.elossa.forEach((e, i) => { if (e) elossa.push(i); });
      // the lone survivor stutters and buzzes
      if (k.osumat && elossa.length === 1) this._kirjain(k, elossa[0], R() < 0.22 ? 0.12 : R() < 0.5 ? 1 : 0.75);
      // broken tubes keep spitting for a while
      if (k.kipinoi > 0) {
        k.kipinoi -= dt;
        const kuolleet = k.elossa.map((e, i) => (e ? -1 : i)).filter((i) => i >= 0);
        if (kuolleet.length && R() < dt * 1.3 && !k.talo?.romahtanut && !k.pudonnut) this._kipinat(this._paikka(k, kuolleet[Math.floor(R() * kuolleet.length)]), 8, 0.7);
      }
    }
    this._paivitaPutoava(dt);
  }
}
