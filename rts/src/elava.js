// The living neighbourhood (visual only, Math.random): trees sway and bend in blast waves, crows and gulls that flee
// gunfire and explosions, litter in the wind, car alarms blinking after a blast, steam from roof vents. It listens to
// the effects by wrapping ef.rajahdys / ef.suuliekki, so the game logic is untouched.
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';

const R = Math.random;
const PUUT = /koivu|kuusi|manty|lehtipuu|paju|pensas/i;

// ------------------------------------------------------------------------------------------------------------ trees
/** The low-poly crowns get leaves in the shader: clumps of light and shade, broken facets and a ragged outline. The
 *  trunk shares the material, so only greenish pixels are touched. */
function lehvasto(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLehti;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uLehti; varying vec3 vLehti;
float lhash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lkoh(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lhash(i), lhash(i + vec3(1,0,0)), f.x), mix(lhash(i + vec3(0,1,0)), lhash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(lhash(i + vec3(0,0,1)), lhash(i + vec3(1,0,1)), f.x), mix(lhash(i + vec3(0,1,1)), lhash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
  float lehtea = uLehti * step(diffuseColor.r * 1.02, diffuseColor.g);
  float lahella = 1.0 - smoothstep(0.08, 0.3, length(fwidth(vLehti)));
  if (lehtea > 0.5) {
    float iso = lkoh(vLehti * 1.5), pieni = lkoh(vLehti * 5.5 + 3.0);
    diffuseColor.rgb *= 0.68 + 0.5 * iso + mix(0.14, pieni * 0.28, lahella);
    vec3 pinta = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float reuna = abs(dot(pinta, normalize(vViewPosition)));
    if (reuna < 0.22 && lkoh(vLehti * 3.3 + 9.0) < 0.55 - reuna) discard;   // only the very rim, holes inside read as black spots
  }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (lehtea > 0.5) normal = normalize(normal + (vec3(lkoh(vLehti * 2.4), lkoh(vLehti * 2.4 + 17.0), lkoh(vLehti * 2.4 + 41.0)) - 0.5) * 0.7);`);
}
function heiluta(mat, u, key) {
  const m = mat.clone();
  const vanha = mat.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    vanha?.(sh, r);
    sh.uniforms.uTuuliAika = u.aika; sh.uniforms.uTuuli = u.tuuli; sh.uniforms.uIsku = u.iskut; sh.uniforms.uLehti = u.lehti;
    lehvasto(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTuuliAika; uniform float uTuuli; uniform vec4 uIsku[4];')
      .replace('#include <project_vertex>', `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  {
    vec3 juuri = instanceMatrix[3].xyz;
    float h = max(mvPosition.y - juuri.y - 1.0, 0.0);
    float vaihe = juuri.x * 0.37 + juuri.z * 0.53;
    float puuska = 0.6 + 0.4 * sin(uTuuliAika * 0.7 - juuri.x * 0.03 - juuri.z * 0.018);
    float a = (sin(uTuuliAika * 1.7 + vaihe) + 0.35 * sin(uTuuliAika * 4.3 + vaihe * 2.1 + mvPosition.y)) * uTuuli * puuska;
    mvPosition.xz += vec2(0.88, 0.48) * a * h * 0.022;
    mvPosition.xz += vec2(sin(uTuuliAika * 7.0 + mvPosition.x * 2.3), cos(uTuuliAika * 6.1 + mvPosition.z * 2.7)) * 0.025 * min(h, 3.0) * uTuuli;   // leaves flutter
    for (int i = 0; i < 4; i++) {   // blast wave: a hard push away, then a dying wobble
      if (uIsku[i].w <= 0.0) continue;
      vec2 d = juuri.xz - uIsku[i].xy;
      float l = length(d) + 0.001, jalki = uIsku[i].z - l / 55.0;
      if (jalki < 0.0) continue;
      float voima = uIsku[i].w * exp(-l / 28.0) * exp(-jalki * 1.6) * cos(jalki * 7.0);
      mvPosition.xz += d / l * voima * h * 0.16;
    }
  }
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
#ifdef USE_INSTANCING
  vLehti = (instanceMatrix * vec4(transformed, 1.0)).xyz;   // before the sway, so the leaves don't swim
#else
  vLehti = transformed;
#endif`);
  };
  m.customProgramCacheKey = () => 'puu-' + key;
  return m;
}

// ------------------------------------------------------------------------------------------------------------ birds
function lintuGeometria() {
  // body and two two-segment wings; aSiipi = how far out on the wing (0 body .. 1 tip)
  const p = [], s = [];
  const kolmio = (a, b, c) => { for (const [x, y, z] of [a, b, c]) { p.push(x, y, z); s.push(Math.min(1, Math.abs(x) / 0.62)); } };
  kolmio([0, 0.03, 0.3], [0.08, 0, 0], [-0.08, 0, 0]); kolmio([0.08, 0, 0], [0, 0.03, -0.3], [-0.08, 0, 0]);
  kolmio([0, 0.08, 0.02], [0.08, 0, 0], [0, 0.03, 0.3]); kolmio([0, 0.08, 0.02], [0, 0.03, 0.3], [-0.08, 0, 0]);
  for (const k of [1, -1]) {
    kolmio([0.06 * k, 0.02, 0.1], [0.34 * k, 0.02, 0.07], [0.06 * k, 0.02, -0.11]);
    kolmio([0.34 * k, 0.02, 0.07], [0.32 * k, 0.02, -0.1], [0.06 * k, 0.02, -0.11]);
    kolmio([0.34 * k, 0.02, 0.07], [0.64 * k, 0.02, -0.08], [0.32 * k, 0.02, -0.1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aSiipi', new THREE.Float32BufferAttribute(s, 1));
  // white body, grey wings, dark tips (the crows' instance colour is dark anyway)
  const v = [];
  for (let i = 0; i < p.length; i += 9) {
    const uloin = Math.max(s[i / 3], s[i / 3 + 1], s[i / 3 + 2]);
    const k = uloin > 0.9 ? 0.22 : uloin > 0.15 ? 0.55 : 1;
    for (let j = 0; j < 3; j++) v.push(k, k, k * 1.04);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

class Linnut {
  constructor(scene, kartta) {
    this.kartta = kartta;
    const parvet = [];
    // home spots: open yards around the district (crows), the square and the pond side (gulls)
    for (let i = 0; i < 11; i++) {
      let x = 0, z = 0;
      for (let k = 0; k < 30; k++) { x = -240 + R() * 640; z = -260 + R() * 520; if (!kartta.taloKohdassa(x, z)) break; }
      if (i < 2) { x = 26 + R() * 12 - 6; z = R() * 14 - 7; }
      parvet.push({ x, z, lokki: i % 3 === 0, n: 5 + Math.floor(R() * 9), tila: R() < 0.5 ? 'maassa' : 'lennossa', aika: 4 + R() * 25, kx: x, kz: z, kulma: R() * 6.28 });
    }
    this.parvet = parvet;
    this.linnut = [];
    for (const p of parvet) for (let i = 0; i < p.n; i++) {
      this.linnut.push({ p, x: p.x + (R() - 0.5) * 6, y: p.tila === 'maassa' ? 0.15 : 20 + R() * 8, z: p.z + (R() - 0.5) * 6, vx: 0, vy: 0, vz: 0, suunta: R() * 6.28, vaihe: R() * 6.28, ox: (R() - 0.5) * 9, oy: (R() - 0.5) * 5, oz: (R() - 0.5) * 9, hyppy: 0 });
    }
    const n = this.linnut.length;
    const geo = lintuGeometria();
    this.tilaAttr = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    this.tilaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aTila', this.tilaAttr);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, vertexColors: true });
    this.uAika = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uAika = this.uAika;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSiipi; attribute vec2 aTila; uniform float uAika;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float lyonti = sin(uAika * 11.0 + aTila.y);
  transformed.y += aSiipi * lyonti * 0.34 * aTila.x;
  transformed.x *= mix(1.0 - aSiipi * 0.75, 1.0, aTila.x);   // folded wings on the ground`);
    };
    mat.customProgramCacheKey = () => 'lintu';
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    this.linnut.forEach((l, i) => this.mesh.setColorAt(i, l.p.lokki ? c.setHex(0xd8d8d2) : c.setHex(R() < 0.2 ? 0x55555a : 0x121216)));
    scene.add(this.mesh);
  }

  /** Something loud at (x, z): flocks within r take off and flee. */
  saikyta(x, z, r) {
    for (const p of this.parvet) {
      const lx = p.tila === 'lennossa' || p.tila === 'pako' ? p.kx : p.x, lz = p.tila === 'maassa' ? p.z : p.kz;
      const d = Math.hypot(lx - x, lz - z);
      if (d > r) continue;
      const a = d > 1 ? Math.atan2(lz - z, lx - x) + (R() - 0.5) * 0.8 : R() * 6.28;
      p.tila = 'pako'; p.aika = 5 + R() * 5;
      p.vx = Math.cos(a) * 13; p.vz = Math.sin(a) * 13;
      p.kx = lx; p.kz = lz;
    }
  }

  paivita(dt) {
    this.uAika.value += dt;
    for (const p of this.parvet) {
      p.aika -= dt;
      if (p.tila === 'pako') {
        p.kx += p.vx * dt; p.kz += p.vz * dt;
        if (p.kx < -380 || p.kx > 620) p.vx *= -1;
        if (p.kz < -360 || p.kz > 360) p.vz *= -1;
        if (p.aika < 0) { p.tila = 'lennossa'; p.aika = 8 + R() * 20; p.x = p.kx; p.z = p.kz; }
      } else if (p.aika < 0) {
        if (p.tila === 'maassa') { p.tila = 'lennossa'; p.aika = 12 + R() * 20; p.kx = p.x; p.kz = p.z; }
        else {
          // land somewhere open nearby
          let x = p.x, z = p.z;
          for (let k = 0; k < 8; k++) { x = p.kx + (R() - 0.5) * 70; z = p.kz + (R() - 0.5) * 70; if (!this.kartta.taloKohdassa(x, z)) break; }
          p.x = x; p.z = z; p.tila = 'maassa'; p.aika = 15 + R() * 30;
        }
      }
      p.kulma += dt * 0.35;
    }
    const M = this._M || (this._M = new THREE.Matrix4()), q = this._q || (this._q = new THREE.Quaternion()), e = this._e || (this._e = new THREE.Euler(0, 0, 0, 'YXZ'));
    const s = this._s || (this._s = new THREE.Vector3()), v = this._v || (this._v = new THREE.Vector3());
    this.linnut.forEach((l, i) => {
      const p = l.p;
      let lento = 1, kallistus = 0;
      if (p.tila === 'maassa') {
        const tx = p.x + l.ox * 0.7, tz = p.z + l.oz * 0.7;
        const d = Math.hypot(tx - l.x, tz - l.z);
        if (l.y > 0.3) {   // coming down
          const k = Math.min(1, dt * 0.9);
          l.x += (tx - l.x) * k; l.z += (tz - l.z) * k; l.y += (0.12 - l.y) * k;
          l.suunta = Math.atan2(tx - l.x, tz - l.z);
        } else {
          lento = 0;
          l.hyppy -= dt;
          if (l.hyppy < 0) { l.hyppy = 0.5 + R() * 2.5; l.suunta += (R() - 0.5) * 2.5; l.ox += Math.sin(l.suunta) * 0.5; l.oz += Math.cos(l.suunta) * 0.5; }
          if (d > 0.05) { l.x += (tx - l.x) * Math.min(1, dt * 3); l.z += (tz - l.z) * Math.min(1, dt * 3); }
          l.y = 0.12 + Math.max(0, Math.sin(this.uAika.value * 9 + l.vaihe)) * 0.03;
        }
      } else {
        const pako = p.tila === 'pako';
        const sade = pako ? 1 : 16 + l.oy;
        const tx = p.kx + Math.cos(p.kulma + l.vaihe * 0.25) * sade + l.ox, tz = p.kz + Math.sin(p.kulma + l.vaihe * 0.25) * sade + l.oz;
        const ty = (pako ? 26 : 19) + l.oy + Math.sin(this.uAika.value * 0.8 + l.vaihe) * 1.5;
        const k = pako ? 2.6 : 1.1;
        l.vx += ((tx - l.x) * k - l.vx) * Math.min(1, dt * 1.6);
        l.vz += ((tz - l.z) * k - l.vz) * Math.min(1, dt * 1.6);
        l.vy += ((ty - l.y) * (pako ? 1.8 : 0.7) - l.vy) * Math.min(1, dt * 2);
        const nop = Math.hypot(l.vx, l.vz), maks = pako ? 17 : 10;
        if (nop > maks) { l.vx *= maks / nop; l.vz *= maks / nop; }
        l.x += l.vx * dt; l.y = Math.max(0.15, l.y + l.vy * dt); l.z += l.vz * dt;
        const uusi = Math.atan2(l.vx, l.vz);
        let ero = uusi - l.suunta; ero = Math.atan2(Math.sin(ero), Math.cos(ero));
        kallistus = Math.max(-0.7, Math.min(0.7, -ero * 2));
        l.suunta = uusi;
        // gulls glide part of the time
        if (p.lokki && !pako) lento = 0.25 + 0.75 * Math.max(0, Math.sin(this.uAika.value * 0.9 + l.vaihe));
        else lento = 1;
      }
      const koko = p.lokki ? 1.0 : 0.75;   // wingspans of 1.3 m (gull) and 1 m (crow)
      q.setFromEuler(e.set(0, l.suunta, kallistus));
      this.mesh.setMatrixAt(i, M.compose(v.set(l.x, l.y, l.z), q, s.set(koko, koko, koko)));
      // flap amount: 0 = wings folded (ground)
      this.tilaAttr.array[i * 2] = p.tila === 'maassa' && l.y <= 0.3 ? 0 : Math.max(0.12, lento);
      this.tilaAttr.array[i * 2 + 1] = l.vaihe;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tilaAttr.needsUpdate = true;
  }
}

// ----------------------------------------------------------------------------------------------------------- litter
const ROSKIA = 260, ALA = 130;
class Roskat {
  constructor(scene, tuuli) {
    this.tuuli = tuuli;
    const g = new THREE.PlaneGeometry(0.46, 0.32); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }), ROSKIA);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    const c = new THREE.Color(), VARIT = [0xd9d6cc, 0xbfb8a6, 0x8a6a2c, 0x9a7a30, 0x6d4a26, 0x7d8a50, 0xb0413a, 0x4a6a8a];
    this.r = [];
    for (let i = 0; i < ROSKIA; i++) {
      this.r.push({ x: R() * ALA, y: 0.1, z: R() * ALA, vx: 0, vy: 0, vz: 0, kx: R() * 6, ky: R() * 6, kz: R() * 6, herkkyys: 0.3 + R(), vaihe: R() * 100 });
      this.mesh.setColorAt(i, c.setHex(VARIT[Math.floor(R() * VARIT.length)]));
    }
    scene.add(this.mesh);
    this.t = 0;
    this._M = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
  }
  isku(x, z, sade) {
    for (const r of this.r) {
      const dx = r.wx - x, dz = r.wz - z, d = Math.hypot(dx, dz);
      if (!(d < sade * 3.5)) continue;
      const v = (1 - d / (sade * 3.5)) * 16 * r.herkkyys;
      r.vx += dx / (d + 0.1) * v; r.vz += dz / (d + 0.1) * v; r.vy += v * (0.5 + R() * 0.8);
    }
  }
  paivita(dt, kohde, etaisyys) {
    this.mesh.visible = etaisyys < 260;
    if (!this.mesh.visible || !dt) return;
    this.t += dt;
    const t = this.t, tx = this.tuuli.x, tz = this.tuuli.z, h = ALA / 2;
    this.r.forEach((r, i) => {
      // wind gusts sweep across: litter slides, hops and tumbles in them, lies still in between
      const puuska = Math.max(0, Math.sin(t * 0.55 - r.wx * 0.045 - r.wz * 0.028) + 0.35 * Math.sin(t * 1.9 + r.vaihe) - 0.35) * r.herkkyys;
      if (r.y <= 0.13) {
        r.vx += (tx * 7 * puuska - r.vx * 2.5) * dt; r.vz += (tz * 7 * puuska - r.vz * 2.5) * dt;
        if (puuska > 0.75 && R() < dt * 1.2) r.vy = 0.6 + R() * 2.2;
      } else {
        r.vx += (tx * 5 - r.vx) * 0.7 * dt; r.vz += (tz * 5 - r.vz) * 0.7 * dt;
      }
      r.vy -= 3.2 * dt;
      if (r.y > 0.13) r.vy *= 1 - 1.3 * dt;   // paper falls slowly
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      if (r.y < 0.1) { r.y = 0.1; r.vy = 0; }
      // wrap around the camera focus
      r.x = ((r.x - kohde.x + h) % ALA + ALA) % ALA - h + kohde.x;
      r.z = ((r.z - kohde.z + h) % ALA + ALA) % ALA - h + kohde.z;
      r.wx = r.x; r.wz = r.z;
      const liike = Math.hypot(r.vx, r.vz) + Math.abs(r.vy);
      if (liike > 0.15) { r.kx += liike * dt * 3; r.ky += liike * dt * 1.7; }
      const ilmassa = r.y > 0.13;
      this._q.setFromEuler(this._e.set(ilmassa ? r.kx : 0, r.ky, ilmassa ? r.kz : 0));
      this.mesh.setMatrixAt(i, this._M.compose(this._p.set(r.x, r.y, r.z), this._q, this._s));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------------------- car alarms
const HALYTYKSIA = 36;
class Halyttimet {
  constructor(scene, kartta) {
    this.autot = kartta.tuhottavat.filter((e) => e.laji === 'auto');
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 1.05, 0.02) }), HALYTYKSIA * 4);
    this.mesh.count = 0; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.paalla = [];
    this.t = 0;
    this._M = new THREE.Matrix4(); this._v = new THREE.Vector3();
  }
  isku(x, z, sade) {
    const r = sade * 4;
    for (const e of this.autot) {
      if (this.paalla.length >= HALYTYKSIA) break;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > r || d < sade * 0.8 || e.tila >= 2 || R() > 0.65 || this.paalla.some((h) => h.e === e)) continue;
      const geo = e.im[0].geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      this.paalla.push({ e, b: geo.boundingBox, rel: e.rel[0], loppu: this.t + 6 + R() * 12, vaihe: R(), viive: this.t + d / 340 + R() * 0.5 });
    }
  }
  paivita(dt, yovalot) {
    this.t += dt;
    let n = 0;
    this.paalla = this.paalla.filter((h) => h.loppu > this.t && h.e.tila < 2);
    for (const h of this.paalla) {
      if (this.t < h.viive) continue;
      const vaihe = (this.t * 1.5 + h.vaihe) % 1;
      if (vaihe > 0.45) continue;
      const b = h.b, y = b.min.y + (b.max.y - b.min.y) * 0.45;
      for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) {
        this._v.set(x * 0.94, y, z * 0.94);
        if (h.rel) this._v.applyMatrix4(h.rel);
        this._v.applyMatrix4(h.e.perus);
        this.mesh.setMatrixAt(n++, this._M.makeTranslation(this._v.x, this._v.y, this._v.z));
      }
      if (vaihe < dt * 1.5) yovalot.valahdys(h.e.x, h.e.z, 3.4, 0.4, 0.5);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// --------------------------------------------------------------------------------------------------------- roof steam
const PUFFEJA = 9;
function puffiTekstuuri() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    const x = 32 + (R() - 0.5) * 20, y = 32 + (R() - 0.5) * 20, r = 10 + R() * 12;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}
class Hoyryt {
  constructor(scene, kartta, tuuli) {
    this.tuuli = tuuli; this.k = kartta;
    const talot = kartta.taloLista.filter((t) => t.korkeus > 8 && t.bvh);
    this.piiput = [];
    const ray = new THREE.Raycaster();
    for (let k = 0; k < 90 && this.piiput.length < 22; k++) {
      const t = talot[Math.floor(R() * talot.length)];
      const x = t.x + (R() - 0.5) * (t.bbox.x1 - t.bbox.x0) * 0.5, z = t.z + (R() - 0.5) * (t.bbox.z1 - t.bbox.z0) * 0.5;
      if (kartta.taloKohdassa(x, z) !== t || this.piiput.some((p) => p.t === t)) continue;
      const y = kartta.korkeus(x, z);
      if (y > 4) this.piiput.push({ t, x, y: y + 0.4, z, v: R() });
    }
    const n = this.piiput.length * PUFFEJA;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.a); g.setAttribute('aAlfa', this.b); g.instanceCount = n;
    this.uVari = { value: new THREE.Color(0xc4c8cc) };
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: puffiTekstuuri() }, uVari: this.uVari },
      vertexShader: `attribute vec4 aPos; attribute float aAlfa; varying vec2 vUv; varying float vA;
void main(){ vUv = uv; vA = aAlfa; vec4 mv = modelViewMatrix * vec4(aPos.xyz, 1.0); mv.xy += position.xy * aPos.w; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 uVari; varying vec2 vUv; varying float vA;
void main(){ float a = texture2D(map, vUv).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(uVari, a); }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);
    this.t = 0;
  }
  paivita(dt) {
    this.t += dt;
    const a = this.a.array, b = this.b.array;
    let i = 0;
    for (const p of this.piiput) {
      for (let k = 0; k < PUFFEJA; k++, i++) {
        const u = (this.t * 0.14 + k / PUFFEJA + p.v) % 1;
        a[i * 4] = p.x + this.tuuli.x * u * 16 + Math.sin(u * 11 + p.x) * u * 0.8;
        a[i * 4 + 1] = p.y + u * 6.5;
        a[i * 4 + 2] = p.z + this.tuuli.z * u * 16 + Math.cos(u * 9 + p.z) * u * 0.8;
        a[i * 4 + 3] = 1.2 + u * 4.2;
        b[i] = p.t.romahtanut || this.k.poissa(p.t, p.x, p.y, p.z) ? 0 : 0.42 * Math.min(1, u * 6) * (1 - u);
      }
    }
    this.a.needsUpdate = true; this.b.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------------- the whole thing
export class Elava {
  constructor({ scene, kartta, ymp, ef, yovalot, rtsk, tuuli }) {
    Object.assign(this, { kartta, ef, yovalot, rtsk, tuuli });
    this.u = { aika: { value: 0 }, tuuli: { value: 1 }, iskut: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, lehti: { value: 1 } };
    this.iskuNro = 0;
    // trees of the game map and of the surroundings sway
    const korvatut = new Map();
    const korvaa = (mat) => {
      if (!korvatut.has(mat)) korvatut.set(mat, heiluta(mat, this.u, (mat.map ? 'k' : 'e') + (mat.vertexColors ? 'v' : '') + (mat === ymp.puuMat ? 'y' : '')));
      return korvatut.get(mat);
    };
    scene.traverse((o) => {
      if (!o.isInstancedMesh) return;
      if (o.material === ymp.puuMat || (o.name && PUUT.test(o.name))) o.material = Array.isArray(o.material) ? o.material.map(korvaa) : korvaa(o.material);
    });
    // car paint: under a low sun its mirror highlight blew whole rows of parked cars white
    this.maalit = new Set();
    scene.traverse((o) => { if (o.isInstancedMesh && o.name.startsWith('SM_auto')) for (const m of [].concat(o.material)) this.maalit.add(m); });
    this.linnut = new Linnut(scene, kartta);
    this.roskat = new Roskat(scene, tuuli);
    this.halyttimet = new Halyttimet(scene, kartta);
    this.hoyryt = new Hoyryt(scene, kartta, tuuli);

    // trees that can catch fire
    this.puut = kartta.tuhottavat.filter((e) => e.laji === 'puu');
    this.palavat = new Set(); this.jono = []; this.kello = []; this.roihut = 0;

    // listen to the effects
    const rajahdys = ef.rajahdys.bind(ef), suuliekki = ef.suuliekki.bind(ef);
    ef.rajahdys = (x, y, z, laji, ...muut) => { this.isku(x, y, z, laji); return rajahdys(x, y, z, laji, ...muut); };
    this._ampu = 0;
    ef.suuliekki = (x, y, z, ...muut) => {
      if (this._ampu <= 0) { this._ampu = 0.25; this.linnut.saikyta(x, z, 45); }
      return suuliekki(x, y, z, ...muut);
    };
  }

  /** Big blasts set a tree or two on fire a moment later (after the game has decided whether it fell). */
  _sytyta(x, z, sade, voima) {
    if (voima < 0.95) return;
    let n = voima > 1.5 ? 4 : 2;
    for (const e of this.puut) {
      if (!n) break;
      if (Math.abs(e.x - x) > sade * 1.3 || Math.abs(e.z - z) > sade * 1.3 || this.palavat.has(e) || R() > 0.6) continue;
      this.palavat.add(e); n--;
      this.jono.push({ e, t: 0.5 + R() * 2.5 });
    }
  }
  _paivitaPalavat(dt) {
    for (let i = this.jono.length - 1; i >= 0; i--) {
      const j = this.jono[i];
      if ((j.t -= dt) > 0) continue;
      this.jono.splice(i, 1);
      if (this.roihut >= 10) continue;
      const e = j.e, kaatunut = e.tila >= 2, kesto = 18 + R() * 25;
      this.roihut++;
      this.kello.push({ t: kesto });
      // fire in the crown (or along the trunk on the ground if the tree went over), then a charred tree stays
      this.ef.lahde({ laji: 'palo', x: e.x, y: kaatunut ? 0.6 : 3.5 + R() * 2, z: e.z, sade: 1.1, teho: 0.65, kesto });
      this._hiilla(e);
    }
    for (let i = this.kello.length - 1; i >= 0; i--) if ((this.kello[i].t -= dt) <= 0) { this.kello.splice(i, 1); this.roihut--; }
  }
  _hiilla(e) {
    const c = this._vari || (this._vari = new THREE.Color(0.16, 0.12, 0.09));
    for (const im of e.im) { im.setColorAt(e.i, c); im.instanceColor.needsUpdate = true; }
  }

  isku(x, y, z, laji) {
    const sade = RAJAHTEET[laji]?.sade ?? 5, voima = RAJAHTEET[laji]?.voima ?? 0.8;
    this.linnut.saikyta(x, z, 60 + voima * 80);
    if (y > 6) return;   // high on a wall: no wave at ground level
    this._sytyta(x, z, sade, voima);
    this.roskat.isku(x, z, sade);
    this.halyttimet.isku(x, z, sade);
    this.u.iskut.value[this.iskuNro = (this.iskuNro + 1) % 4].set(x, z, 0.001, 0.5 + voima);
    this.yovalot.isku?.(x, z, sade * 5);
  }

  asetaAika(nimi) {
    const matala = nimi === 'ilta' || nimi === 'aamu';
    for (const m of this.maalit) { m.roughness = matala ? 0.52 : 0.3; m.metalness = matala ? 0.05 : 0.18; }
    this.hoyryt.uVari.value.setHex({ yo: 0x39414f, ilta: 0xd8a888, aamu: 0xd4c4c4 }[nimi] ?? 0xc4c8cc);
  }

  /** dt = game time step (0 when paused), sade = raining, taso = quality level of laatu.js (2+ = drop the extras). */
  paivita(dt, sade, taso = 0) {
    const kevyt = taso >= 2;
    this.u.lehti.value = kevyt ? 0 : 1;
    this.hoyryt.mesh.visible = !kevyt;
    this._ampu -= dt;
    if (dt) this._paivitaPalavat(dt);
    this.u.aika.value += dt;
    this.u.tuuli.value = sade ? 1.9 : 1;
    for (const v of this.u.iskut.value) if (v.w > 0) { v.z += dt; if (v.z > 4.5) v.w = 0; }
    this.roskat.paivita(dt, this.rtsk.kohde, kevyt ? 1e9 : this.rtsk.etaisyys);
    if (!dt) return;
    this.linnut.paivita(dt);
    this.halyttimet.paivita(dt, this.yovalot);
    if (!kevyt) this.hoyryt.paivita(dt);
  }
}
