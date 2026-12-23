// Night street lights (N toggles night): the 639 lamps from the game data as glowing bulbs (HDR -> bloom) and additive
// light pools on the ground. Two InstancedMeshes, no real lights, so it costs almost nothing. A lamp goes dark when its
// post is knocked down (destructible 'tolppa' within 1.6 m).
import * as THREE from 'three';
import { Muuntamot } from './muuntamot.js';

/** Additive glow that leaves the frame's alpha alone. N8AO reads that alpha as "transparent surface here, drop the
 *  occlusion": a quad writing 1 shows as a bright rectangle, and stacked glows summing past 1 brighten what's behind. */
export const HEHKU = {
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/** The UAV's thermal picture is up: ilmatuki.js then draws every frame through lampo.js, which sees heat, not light.
 *  Glows and reflections hide themselves for it (the lamp heads stay: they are warm). False where there is no UAV. */
export const lampokuvassa = () => !!window.PELTOSAARI?.ilmatuki?.drooni?.paalla;

function poolTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A street lamp's pool: a hot core right under the head, fading out at about 0.8-0.9 x the lit radius of the rules
 *  (peli._valoRuudut counts 1.1 x sade_m as lit), so the pool still shows where it is safe. */
function lamppuTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [s, a] of [[0, 1], [0.1, 0.85], [0.25, 0.55], [0.5, 0.26], [0.8, 0.1], [0.92, 0.035], [1, 0]]) gr.addColorStop(s, `rgba(255,255,255,${a})`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The lamp head seen as a light: a camera-facing glow in front of the hat (from above the bulb is under it). Shares
 *  the bulbs' matrices and colours, so whatever dims, kills or hides a bulb does the same to its glow. The glow grows
 *  with distance up to 150 m only: up close it stays a small hot point instead of a balloon. */
function hehkuMateriaali() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...HEHKU,
    vertexShader: `attribute float aKoko; varying vec2 vUv; varying vec3 vVari;
void main() {
  vec3 p = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float s = length(instanceMatrix[0].xyz) * aKoko * clamp(-mv.z / 150.0, 0.3, 1.0);
  mv.xyz += normalize(-mv.xyz) * 0.5;
  mv.xy += position.xy * s * 2.0;
  vUv = position.xy * 2.0; vVari = instanceColor;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `varying vec2 vUv; varying vec3 vVari;
void main() {
  float r2 = dot(vUv, vUv);
  float a = (exp(-r2 * 22.0) * 1.5 + exp(-r2 * 5.0) * 0.16) * (1.0 - smoothstep(0.6, 1.0, r2));
  gl_FragColor = vec4(vVari * a, 1.0);
}`,
  });
}

/** Soft round glow for the flare's core and halo. */
function hehkuTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.07, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.2)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.045)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lit windows are rooms, not flat squares: different lamp colours, curtains, someone's TV flickering blue. */
function verhot(mat) {
  const vanha = mat.onBeforeCompile, avain = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    vanha?.call(mat, sh, renderer);
    if (!sh.fragmentShader.includes('vMaailma')) return;   // needs the world position of tuho.js's building shader
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `
  {
    vec3 huone = floor(vec3(vMaailma.x * 0.62, vMaailma.y / 2.85, vMaailma.z * 0.62));
    float a = fract(sin(dot(huone, vec3(12.9898, 78.233, 37.719))) * 43758.5453), b = fract(a * 41.0), c = fract(a * 299.0);
    float pitkin = vMaailma.x + vMaailma.z, y = fract(vMaailma.y / 2.85);
    vec3 savy = a < 0.45 ? vec3(1.0, 0.92, 0.78) : a < 0.7 ? vec3(1.25, 0.72, 0.36) : a < 0.86 ? vec3(0.9, 1.0, 1.1) : vec3(1.3, 0.42, 0.3);
    float kirkkaus = 0.35 + 1.05 * b;
    float verho = c < 0.55 ? 0.55 + 0.45 * smoothstep(-0.2, 0.6, sin(pitkin * 13.0) * 0.6 + sin(pitkin * 5.3) * 0.4) : 1.0;   // curtain folds
    float kaihdin = c > 0.82 ? 0.45 + 0.55 * step(0.35, fract(vMaailma.y * 7.0)) : 1.0;                                          // venetian blinds
    float lampunvalo = 0.7 + 0.5 * smoothstep(0.15, 0.85, y);
    if (b > 0.86) {   // the telly
      float t = floor(uAika * 3.0 + a * 50.0);
      savy = vec3(0.35, 0.55, 1.2); kirkkaus = 0.45 + 0.8 * fract(sin(t * 91.7 + a * 13.0) * 43758.5);
    }
    totalEmissiveRadiance *= savy * kirkkaus * verho * kaihdin * lampunvalo;
  }
#include <lights_physical_fragment>`);
  };
  mat.customProgramCacheKey = () => (avain ? avain() : '') + '-verhot';
}

export class Yovalot {
  constructor(scene, pd, kartta) {
    const valot = pd.valot || [];
    this.k = kartta;
    const n = valot.length;
    this.lamput = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 0.6, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, n));
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.lammet = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: lamppuTex(), color: 0xffffff, transparent: true, depthWrite: false, ...HEHKU, polygonOffset: true, polygonOffsetFactor: -2, fog: false }), Math.max(1, n));
    this.lammet.renderOrder = 2;
    for (const m of [this.lamput, this.lammet]) { m.frustumCulled = false; m.visible = false; m.count = n; scene.add(m); }
    const M = new THREE.Matrix4(), c = new THREE.Color();
    this.tolpat = [];
    const tolpat = kartta.tuhottavat.filter((e) => e.laji === 'tolppa');
    const koko = new Float32Array(Math.max(1, n));
    let puisto = 0;
    valot.forEach((v, i) => {
      const x = v.p[0], y = v.p[2], z = -v.p[1];
      const W = v.teho_W || 220;
      // no two lamps alike: tired bulbs, dirty glass, and every 8th park lamp an older, warmer bulb
      const h = Math.sin(i * 91.345 + 7.13) * 43758.5453;
      const k = Math.min(1.6, W / 220) * (0.82 + 0.36 * (h - Math.floor(h)));
      const lamin = W === 220 && puisto++ % 8 === 0 ? [1.05, 0.98, 0.88] : [1, 1, 1];
      const vr = v.vari[0] * lamin[0], vg = v.vari[1] * lamin[1], vb = v.vari[2] * lamin[2];
      M.makeTranslation(x, y, z); this.lamput.setMatrixAt(i, M);
      this.lamput.setColorAt(i, c.setRGB(vr * 2.3 * k, vg * 2.3 * k, vb * 2.3 * k));
      const r = (v.sade_m || 8) * 2.1;
      M.makeScale(r, 1, r).setPosition(x, 0.07, z); this.lammet.setMatrixAt(i, M);
      this.lammet.setColorAt(i, c.setRGB(vr * 0.17 * k, vg * 0.163 * k, vb * 0.143 * k));
      koko[i] = W >= 900 ? 2.4 : W >= 450 ? 2.0 : W >= 220 ? 1.7 : 0.9;
      let paras = null, pd2 = 1.6;
      for (const e of tolpat) { const d = Math.hypot(e.x - x, e.z - z); if (d < pd2) { pd2 = d; paras = e; } }
      if (paras) this.tolpat.push({ e: paras, i });
    });
    if (!this.lamput.instanceColor) { this.lamput.setColorAt(0, c.setRGB(0, 0, 0)); this.lammet.setColorAt(0, c); }
    this.lamput.instanceColor.needsUpdate = true; this.lammet.instanceColor.needsUpdate = true;
    // the glows ride on the bulbs' own buffers: sammuta, flicker, power cuts, fallen posts, collapsed walls (scale 0)
    // and paineaalto.js put the glow out with no code of their own. Drawn before dust (10) and smoke (11-12).
    const hg = new THREE.PlaneGeometry(1, 1); hg.setAttribute('aKoko', new THREE.InstancedBufferAttribute(koko, 1));
    this.hehkut = new THREE.InstancedMesh(hg, hehkuMateriaali(), Math.max(1, n));
    this.hehkut.instanceMatrix = this.lamput.instanceMatrix; this.hehkut.instanceColor = this.lamput.instanceColor;
    this.hehkut.count = n; this.hehkut.frustumCulled = false; this.hehkut.visible = false; this.hehkut.renderOrder = 8;
    scene.add(this.hehkut);
    // lit windows: the facade kit marks ~1/3 of the windows with Kit_Lasi_valo / _valo2 (dark by day)
    this.ikkunat = [];
    for (const t of kartta.taloLista) for (const lista of [t.ala, t.yla, t.koko, t.muut]) for (const m of lista) {
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
        if (/Lasi_valo2/.test(mat.name || '')) this.ikkunat.push({ mat, t, vari: 0xffd9a8, teho: 1.1 });
        else if (/Lasi_valo/.test(mat.name || '')) this.ikkunat.push({ mat, t, vari: 0xffb466, teho: 1.35 });
      }
    }
    for (const w of new Set(this.ikkunat.map((w) => w.mat))) verhot(w);
    this.yo = false;
    this._aj = 0;
    // a few broken lamps flicker all night; blasts make the nearby ones stutter for a moment
    this.paikat = valot.map((v) => ({ x: v.p[0], z: -v.p[1] }));
    // wall and door lamps by building: they go when the building comes down
    this.seinat = [];
    valot.forEach((v, i) => {
      if (this.tolpat.some((t) => t.i === i)) return;
      const x = v.p[0], z = -v.p[1];
      const t = kartta.taloLista.find((q) => x > q.bbox.x0 - 2.5 && x < q.bbox.x1 + 2.5 && z > q.bbox.z0 - 2.5 && z < q.bbox.z1 + 2.5);
      if (t) this.seinat.push({ t, i, x, y: v.p[2], z });

    });
    this.perus = this.lamput.instanceColor.array.slice();
    this.perusLammet = this.lammet.instanceColor.array.slice();
    this.rikki = new Set();
    for (let i = 3; i < n; i += 29) this.rikki.add(i);
    this.valkkyy = new Map();   // lamp index -> seconds left
    this.sammuneet = new Set();
    // fire light pools at night: flickering orange glow on the ground under every burning source
    this.paloMax = 112;   // 64 fires + short muzzle-flash pools
    this.valahdykset = [];
    this.palot = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: poolTex(), color: 0xffffff, transparent: true, depthWrite: false, ...HEHKU, polygonOffset: true, polygonOffsetFactor: -2, fog: false }), this.paloMax);
    this.palot.frustumCulled = false; this.palot.visible = false; this.palot.count = 0; this.palot.renderOrder = 2;
    this.palot.setColorAt(0, new THREE.Color()); scene.add(this.palot);
    this._s3 = new THREE.Vector3();
    this._M = new THREE.Matrix4(); this._c = new THREE.Color(); this._t = 0;
    this.ikkunatTalo = new Map();
    for (const w of this.ikkunat) { if (!this.ikkunatTalo.has(w.t)) this.ikkunatTalo.set(w.t, []); this.ikkunatTalo.get(w.t).push(w); }
    this.katkot = [];   // power cuts on their way: { i | talo, t }
    // illumination rounds (#16): a glowing core, a haze halo and a parachute per flare, one shadowless point light for
    // the nearest one, a big pool on the ground (drawn with the fire pools) and the moon leaning towards the flare so
    // that the shadows swing while it sways (main.js gives the moon: this.kuu = { valo, suunta })
    this.soihdut = [];
    const st = hehkuTex();
    const kupu = new THREE.SphereGeometry(1.25, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2); kupu.scale(1, 0.62, 1);
    this.soihtuOsat = [];
    for (let i = 0; i < 4; i++) {
      const ydin = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, transparent: true, depthWrite: false, fog: false, ...HEHKU }));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, transparent: true, depthWrite: false, fog: false, ...HEHKU }));
      const varjo = new THREE.Mesh(kupu, new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }));
      ydin.renderOrder = 14; halo.renderOrder = 13;
      for (const o of [ydin, halo, varjo]) { o.visible = false; o.frustumCulled = false; scene.add(o); }
      this.soihtuOsat.push({ ydin, halo, varjo });
    }
    this.soihtuValo = new THREE.PointLight(0xfff1dc, 0, 0, 2);   // no shadows: the tilted moon casts them
    this.soihtuValo.position.set(0, -300, 0); scene.add(this.soihtuValo);
    this.kuu = null; this._kuuPerus = null; this._kuuW = 0;
    this.kohde = null;   // optional () => view target {x, z}; default is the RTS camera's (far-off flares do not relight the view)
    this.muuntamot = new Muuntamot(scene, kartta, this);   // #8: substations, sectors, blackouts
  }
  /** A new illumination round has opened (peli.js owns f and moves it; f.loppu = burnt out). */
  valoammusAukeaa(f) {
    this.soihdut.push(f);
    const ef = this.ef;
    if (!ef) return;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.283, v = 4 + Math.random() * 9;
      ef.tuli.lisaa({ x: f.x, y: f.y, z: f.z, vx: Math.cos(a) * v, vy: (Math.random() - 0.3) * 8, vz: Math.sin(a) * v, vastus: 2.2, nousu: -5, elin: 0.5 + Math.random() * 0.6, k0: 0.5, k1: 0.08, a: 1, c0: [1, 0.95, 0.8], c1: [1, 0.5, 0.2] });
    }
    for (let i = 0; i < 7; i++) ef.savu.lisaa({ x: f.x, y: f.y, z: f.z, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 5, vastus: 1.4, elin: 7 + Math.random() * 4, k0: 1.2, k1: 6.5, a: 0.4, hav: 0.2, c0: [2.4, 2.2, 1.9], c1: [0.8, 0.8, 0.85] });
  }
  _paivitaSoihdut(dt, ef) {
    for (let i = this.soihdut.length - 1; i >= 0; i--) if (this.soihdut[i].loppu) this.soihdut.splice(i, 1);
    const k = this.kohde?.() ?? window.PELTOSAARI?.rtsk?.kohde;
    let paras = null, pw = 0;
    this.soihtuOsat.forEach((o, i) => {
      const f = this.soihdut[i];
      o.ydin.visible = o.halo.visible = o.varjo.visible = !!f;
      if (!f) return;
      // the burning candle swings under the canopy; magnesium light flickers fast
      const hx = Math.sin(f.t * 1.9 + f.siemen) * 0.7, hz = Math.cos(f.t * 1.55 + f.siemen) * 0.55;
      const vilk = 0.84 + 0.16 * Math.sin(f.t * 27 + f.siemen) * Math.sin(f.t * 17.3) + 0.06 * Math.sin(f.t * 61);
      const v = f.kirkkaus * vilk;
      f._vx = f.x + hx; f._vz = f.z + hz; f._v = v;
      o.ydin.position.set(f._vx, f.y, f._vz); o.halo.position.copy(o.ydin.position);
      o.ydin.scale.setScalar(5.5 * (0.7 + 0.3 * vilk)); o.ydin.material.color.setRGB(34 * v, 30 * v, 24 * v);
      o.halo.scale.setScalar(this.yo ? 62 : 30); o.halo.material.color.setRGB(0.42 * v, 0.38 * v, 0.31 * v);
      o.varjo.position.set(f.x - hx * 0.25, f.y + 3.6, f.z - hz * 0.25); o.varjo.rotation.set(hz * 0.16, 0, -hx * 0.16);
      o.varjo.material.color.setRGB(0.05 + 0.6 * v, 0.05 + 0.54 * v, 0.05 + 0.44 * v);
      // smoke trail left hanging in the air (lit by the flare where it is fresh) and burning drips
      if (f.t !== f._vt && f.kirkkaus > 0.05) {
        f._savuAj = (f._savuAj ?? 0) - dt;
        if (f._savuAj <= 0) {
          f._savuAj = 0.11;
          ef.savu.lisaa({ x: f._vx, y: f.y + 0.8, z: f._vz, vx: (Math.random() - 0.5) * 0.6, vy: 0.9, vz: (Math.random() - 0.5) * 0.6, vastus: 0.7, elin: 8 + Math.random() * 4, k0: 0.7, k1: 4.2, a: 0.3, hav: 0.2, c0: [2.6 * v, 2.4 * v, 2.0 * v], c1: [0.7, 0.72, 0.8], tuuli: 0.8 });
          if (Math.random() < 0.45) ef.tuli.lisaa({ x: f._vx, y: f.y - 0.2, z: f._vz, vx: (Math.random() - 0.5) * 1.6, vy: -1, vz: (Math.random() - 0.5) * 1.6, nousu: -7, elin: 0.7 + Math.random() * 0.7, k0: 0.34, k1: 0.05, a: 1, c0: [1, 0.92, 0.7], c1: [1, 0.45, 0.15], tuuli: 0.3 });
        }
      }
      f._vt = f.t;
      // how much this flare lights the current view
      const w = v * (k ? Math.max(0, Math.min(1, 1 - (Math.hypot(f.x - k.x, f.z - k.z) - 130) / 220)) : 1);
      if (w > pw) { pw = w; paras = f; }
    });
    const yo = this.yo ? 1 : 0.1;
    if (paras) {
      const d = Math.max(paras.y, 24);
      this.soihtuValo.position.set(paras._vx, paras.y, paras._vz);
      this.soihtuValo.intensity = 0.9 * d * d * paras._v * yo;
    } else this.soihtuValo.intensity = 0;
    // the moon leans towards the flare and warms up: every shadow in view swings with the swaying light
    const kuu = this.kuu;
    if (!kuu || !this._kuuPerus) return;
    const W = this.yo ? pw : 0;
    if (W <= 0 && this._kuuW <= 0) return;
    this._kuuW = W;
    const P = this._kuuPerus;
    if (W <= 0) { kuu.suunta.copy(P.suunta); kuu.valo.intensity = P.teho; kuu.valo.color.copy(P.vari); return; }
    const t = kuu.valo.target.position;
    const s = this._s3.set(paras._vx - t.x, paras.y, paras._vz - t.z).normalize();
    if (s.y < 0.3) { s.y = 0.3; s.normalize(); }
    kuu.suunta.copy(P.suunta).lerp(s, 0.88 * W).normalize();
    kuu.valo.intensity = P.teho * (1 + 0.55 * W);
    kuu.valo.color.copy(P.vari).lerp(this._c.setRGB(1, 0.95, 0.86), 0.45 * W);
  }
  /** Power cut (#8): the lamps die in a wave spreading out from (x, z), the lit windows of the buildings with them. */
  sahkokatko(lamput, talot, x, z, viive = 0) {
    for (const i of lamput) {
      if (this.sammuneet.has(i)) continue;
      const p = this.paikat[i];
      this.katkot.push({ i, t: viive + 0.45 + Math.hypot(p.x - x, p.z - z) / 55 + Math.random() * 0.4 });
    }
    for (const t of talot) this.katkot.push({ talo: t, t: viive + 0.45 + Math.hypot(t.x - x, t.z - z) / 55 + Math.random() * 0.6 });
  }
  _ikkunat(talo, k) {
    for (const w of this.ikkunatTalo.get(talo) || []) w.mat.emissiveIntensity = this.yo && !talo.romahtanut ? w.teho * k : 0;
  }
  _paivitaKatkot(dt) {
    if (!this.katkot.length) return;
    let muuttui = false;
    for (let k = this.katkot.length - 1; k >= 0; k--) {
      const q = this.katkot[k];
      q.t -= dt;
      if (q.talo) {
        if (q.t > 0) { if (q.t < 0.55 && this.yo) this._ikkunat(q.talo, Math.random() < 0.5 ? 0.12 : 1.35); continue; }
        q.talo._sahkoton = true; this._ikkunat(q.talo, 0);
      } else {
        // the lamp surges and stutters for a blink before it goes
        if (q.t > 0) { if (q.t < 0.5 && !this.sammuneet.has(q.i)) { this._kirkkaus(q.i, Math.random() < 0.5 ? 1.9 : 0.12); muuttui = true; } continue; }
        this.sammuta(q.i);
      }
      this.katkot.splice(k, 1);
    }
    if (muuttui) { this.lamput.instanceColor.needsUpdate = true; this.lammet.instanceColor.needsUpdate = true; }
  }
  /** Night only: a short flash of light on the ground (muzzle flashes light up the street in a firefight). */
  valahdys(x, z, r = 2.6, kesto = 0.06, teho = 1, vari = null) {
    if (!this.yo || this.valahdykset.length >= 48) return;
    this.valahdykset.push({ x, z, r, kesto, teho, ika: 0, vari });
  }
  /** Per frame (night only): one pool per burning source, flickering. ef = the effects (its lahteet list). */
  paivitaPalot(dt, ef) {
    this.ef = ef;
    this._paivitaSoihdut(dt, ef);
    this.muuntamot.paivita(dt, ef);
    if (!this.yo && !this.soihdut.length) { this.palot.visible = false; return; }
    this._t += dt;
    let n = 0;
    // illumination rounds: one wide pale pool each, wandering with the flare
    for (const f of this.soihdut) {
      if (n >= this.paloMax || !f._v) continue;
      const r = (f.sade || 1) * 2.5, v = f._v * (this.yo ? 1 : 0.1);
      this._M.makeScale(r, 1, r).setPosition(f._vx, 0.11, f._vz);
      this.palot.setMatrixAt(n, this._M);
      this.palot.setColorAt(n, this._c.setRGB(0.15 * v, 0.14 * v, 0.118 * v));
      n++;
    }
    if (this.yo) for (const s of ef.lahteet) {
      if (s.laji !== 'palo' || n >= this.paloMax) continue;
      const teho = s.teho ?? 1;
      // each fire has its own strength right now (efektit.js s.voima) and tint (s.savy): the pool follows that fire
      const oma = s.voima ?? 1, savy = s.savy ?? 0.5;
      const r = (6 + (s.sade || 1.5) * 5) * (0.8 + 0.2 * Math.min(1.3, oma));
      this._M.makeScale(r, 1, r).setPosition(s.x, 0.09, s.z);
      this.palot.setMatrixAt(n, this._M);
      const v = Math.min(1.4, 0.2 + 0.8 * oma) * Math.min(1.3, 0.4 + teho);
      this.palot.setColorAt(n, this._c.setRGB(0.55 * v, (0.14 + 0.12 * savy) * v, 0.05 * v));
      n++;
    }
    for (let i = this.valahdykset.length - 1; i >= 0; i--) {
      const f = this.valahdykset[i];
      f.ika += dt;
      if (f.ika > f.kesto) { this.valahdykset.splice(i, 1); continue; }
      if (n >= this.paloMax) continue;
      const v = f.teho * (1 - f.ika / f.kesto);
      this._M.makeScale(f.r, 1, f.r).setPosition(f.x, 0.1, f.z);
      this.palot.setMatrixAt(n, this._M);
      if (f.vari) this.palot.setColorAt(n, this._c.setRGB(f.vari[0] * v, f.vari[1] * v, f.vari[2] * v));
      else this.palot.setColorAt(n, this._c.setRGB(0.95 * v, 0.62 * v, 0.25 * v));
      n++;
    }
    this.palot.count = n; this.palot.visible = n > 0;
    this.palot.instanceMatrix.needsUpdate = true; if (this.palot.instanceColor) this.palot.instanceColor.needsUpdate = true;
  }
  aseta(yo) {
    this.yo = yo; this.lamput.visible = yo; this.lammet.visible = yo; this.hehkut.visible = yo && !lampokuvassa();
    // main.js has just set the moon for this time of day: that is what the flares bend and then give back
    if (this.kuu) { this._kuuPerus = { suunta: this.kuu.suunta.clone(), teho: this.kuu.valo.intensity, vari: this.kuu.valo.color.clone() }; this._kuuW = 0; }
    for (const w of this.ikkunat) {
      if (yo && !w.t.romahtanut && !w.t._sahkoton) { w.mat.emissive.setHex(w.vari); w.mat.emissiveIntensity = w.teho; }
      else w.mat.emissiveIntensity = 0;
    }
  }
  /** Is lamp i still burning (not shot out, fallen or without power)? peli.valaistu reads this. */
  palaa(i) { return !this.sammuneet.has(i); }
  /** A burst bulb: stays dark for the rest of the game. */
  sammuta(i) {
    if (this.sammuneet.has(i)) return;
    this.sammuneet.add(i); this.valkkyy.delete(i);
    this._kirkkaus(i, 0);
    this.lamput.instanceColor.needsUpdate = true; this.lammet.instanceColor.needsUpdate = true;
  }
  /** A blast near the lamps: they stutter. */
  isku(x, z, r) {
    if (!this.yo) return;
    this.paikat.forEach((p, i) => { if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && !this.sammuneet.has(i)) this.valkkyy.set(i, 0.4 + Math.random() * 1.6); });
  }
  _kirkkaus(i, k) {
    for (let j = i * 3; j < i * 3 + 3; j++) { this.lamput.instanceColor.array[j] = this.perus[j] * k; this.lammet.instanceColor.array[j] = this.perusLammet[j] * k; }
  }
  _valkyta(dt) {
    let muuttui = false;
    for (const i of this.rikki) {
      if (this.sammuneet.has(i)) continue;
      if (Math.random() < dt * 5) { this._kirkkaus(i, Math.random() < 0.45 ? 0.06 : 1); muuttui = true; }
    }
    for (const [i, t] of this.valkkyy) {
      if (this.sammuneet.has(i)) { this.valkkyy.delete(i); continue; }
      const jaljella = t - dt;
      if (jaljella <= 0) { this.valkkyy.delete(i); this._kirkkaus(i, 1); } else { this.valkkyy.set(i, jaljella); this._kirkkaus(i, Math.random() < 0.4 ? 0.05 : 0.9); }
      muuttui = true;
    }
    if (muuttui) { this.lamput.instanceColor.needsUpdate = true; this.lammet.instanceColor.needsUpdate = true; }
  }
  _sammutaRomahtaneet() {
    const nolla = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = this.seinat.length - 1; k >= 0; k--) {
      const { t, i, x, y, z } = this.seinat[k];
      if (!t.romahtanut && !this.k.poissa(t, x, y, z)) continue;
      this.lamput.setMatrixAt(i, nolla); this.lammet.setMatrixAt(i, nolla);
      this.sammuneet.add(i); this.seinat.splice(k, 1);
      this.lamput.instanceMatrix.needsUpdate = true; this.lammet.instanceMatrix.needsUpdate = true;
    }
  }
  paivita(dt) {
    // every frame before the draw: the glows are light, so the UAV's thermal camera does not see them (a white halo
    // round every lamp head read as the hottest things in its picture, hotter than the men)
    this.hehkut.visible = this.yo && !lampokuvassa();
    this._paivitaKatkot(dt);
    this._sammutaRomahtaneet();
    if (!this.lamput.visible) return;
    this._valkyta(dt);
    this._aj -= dt;
    if (this._aj > 0) return;
    this._aj = 0.5;
    const musta = new THREE.Color(0, 0, 0);
    let muuttui = false;
    for (let k = this.tolpat.length - 1; k >= 0; k--) {
      const t = this.tolpat[k];
      if (t.e.tila >= 2) { this.sammuneet.add(t.i); this.lamput.setColorAt(t.i, musta); this.lammet.setColorAt(t.i, musta); this.tolpat.splice(k, 1); muuttui = true; }
    }
    if (muuttui) { this.lamput.instanceColor.needsUpdate = true; this.lammet.instanceColor.needsUpdate = true; }
    for (const w of this.ikkunat) if (w.t.romahtanut && w.mat.emissiveIntensity) w.mat.emissiveIntensity = 0;   // collapsed: lights out
  }
}
