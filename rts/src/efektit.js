// Visual effects: billboard particle pools with fake volumetric lighting, explosions built like the reference
// footage (flash -> flat fireball -> white dust ball -> radial ejecta streaks that turn into puff-tipped spikes ->
// lingering cauliflower dirt column), debris, crater and blood decals, tracers, fires, smoke screens, camera shake.
// Uses only vrng (visual randomness), never the game RNG.
import * as THREE from 'three';
import { Tulimassa } from './tulimassa.js';
import { lohkareGeo } from './murska.js';
import { vrng as R, clamp } from './apu.js';
import { RAJAHTEET } from './saannot.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const TUULI = new THREE.Vector3(0.55, 0, 0.3);

// Ground surfaces change the look of a blast (käyttäjä 16.12.: "riippuen mihin se osuu, tulee erilaisia effeketjä").
// kraatteriVari tints the crater decal's light neutral soil: brown earth on the lawn, sooty grey on asphalt and paving
const PINNAT = {
  nurmi:    { multa: [0.36, 0.31, 0.26], romu: [0.2, 0.17, 0.14], kipinat: 0.25, kraatteri: 1, lennot: 1, laatta: false, kraatteriVari: [0.86, 0.8, 0.72] },
  asfaltti: { multa: [0.33, 0.33, 0.34], romu: [0.1, 0.1, 0.11], kipinat: 1.4, kraatteri: 0.7, lennot: 0.65, laatta: true, kraatteriVari: [0.56, 0.62, 0.7] },
  sora:     { multa: [0.56, 0.53, 0.47], romu: [0.46, 0.43, 0.39], kipinat: 0.7, kraatteri: 0.85, lennot: 1.3, laatta: false, kraatteriVari: [1.08, 1.06, 1.02] },
  kiveys:   { multa: [0.6, 0.52, 0.48], romu: [0.55, 0.45, 0.4], kipinat: 1, kraatteri: 0.75, lennot: 0.9, laatta: true, kraatteriVari: [0.74, 0.76, 0.8] },
};
const TALOPINNAT = { tiili: { kipinat: 0.4, palat: 1.3 }, betoni: { kipinat: 0.6, palat: 1 }, pelti: { kipinat: 2.5, palat: 0.6 }, puu: { kipinat: 0.3, palat: 1.1 } };

// ---------------------------------------------------------------------------------------------- textures
function kanvas(koko, piirra) {
  const c = document.createElement('canvas'); c.width = c.height = koko;
  piirra(c.getContext('2d'), koko);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const pallo = (g, x, y, r, a) => {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.75})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
};
const SAVU_TEX = () => kanvas(256, (g, s) => {   // soft cloudy blob (no hard edge, no holes)
  const r = (x) => R() * x;
  for (let i = 0; i < 90; i++) {
    const a = r(Math.PI * 2), d = s * Math.sqrt(R()) * 0.26;
    const rr = s * (0.06 + r(0.14));
    const gr = g.createRadialGradient(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, 0, s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, rr);
    const al = 0.1 + r(0.16);
    gr.addColorStop(0, `rgba(255,255,255,${al})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  m.addColorStop(0, 'rgba(255,255,255,1)'); m.addColorStop(0.55, 'rgba(255,255,255,0.85)'); m.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = m; g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'source-over';
});
const TULI_TEX = () => kanvas(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});
const LIEKKI_TEX = () => kanvas(128, (g, s) => {   // upright flame tongue: hot core, soft flickery edge
  for (let i = 0; i < 26; i++) {
    const x = s / 2 + (R() - 0.5) * s * 0.18, y = s * (0.38 + R() * 0.3), rx = s * (0.07 + R() * 0.12), ry = rx * (1.6 + R() * 1.4);
    const gr = g.createRadialGradient(x, y, 0, x, y, ry);
    gr.addColorStop(0, `rgba(255,255,255,${0.18 + R() * 0.2})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.translate(x, y); g.scale(rx / ry, 1); g.translate(-x, -y);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, ry, 0, Math.PI * 2); g.fill(); g.restore();
  }
  g.globalCompositeOperation = 'destination-in';
  const m = g.createLinearGradient(0, 0, 0, s);
  m.addColorStop(0, 'rgba(255,255,255,0)'); m.addColorStop(0.35, 'rgba(255,255,255,0.9)'); m.addColorStop(0.85, 'rgba(255,255,255,1)'); m.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = m; g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'source-over';
});
const RENGAS_TEX = () => kanvas(256, (g, s) => {   // ragged, broken ring for the ground shock (never a perfect circle)
  const c = s / 2;
  const n = 120;
  const v1 = R() * 6, v2 = R() * 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const vaihtelu = 0.5 + 0.5 * Math.sin(a * 3 + v1) * Math.sin(a * 7 + v2);
    if (R() < 0.18) continue;                       // gaps
    const r = s * (0.36 + 0.07 * Math.sin(a * 5 + v2) + R() * 0.04);
    const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r;
    const rr = s * (0.02 + 0.06 * vaihtelu + R() * 0.03);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, `rgba(255,255,255,${0.25 + 0.45 * vaihtelu})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
});
// soft soot stain: ground around collapses and burning walls
const NOKI_TEX = () => kanvas(256, (g, s) => {
  for (let i = 0; i < 260; i++) {
    const a = R() * Math.PI * 2, d = Math.pow(R(), 0.7) * s * 0.34, r = s * (0.04 + R() * 0.1);
    const x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(14,12,10,${0.1 + R() * 0.14})`); gr.addColorStop(1, 'rgba(14,12,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
});
// Shell holes in the ground. From the RTS height a crater has to read as a dark hole in churned brown earth. The first
// one (black core at 0.95, a black disc out to 0.42, black rays) read as black ink stars that merged into one black
// stain; the second (pit alpha at most 0.6, light soil the colour of the grass) as faint smudges that were gone at 170 m,
// a strafe's line of pits with them (katselmoija 23.12.). This one: a ragged dark-brown pit, nearly solid only in the
// middle, a lip of lighter fresh earth round it, a ring of lumpy darker turned earth, tongues of thrown soil and clods
// that fade into the grass. What reads from far away is the lumpy ring, not a smooth dark disc, so close up it is still
// soil; overlapping craters converge on dark brown soil, never black, and their pits stay apart.
// Each hit tints it for its surface (PINNAT.kraatteriVari; never orange: the grade keeps reddish tones saturated).
const multaVari = (k, a) => { const v = k * (0.88 + R() * 0.24); return `rgba(${Math.round(124 * v)},${Math.round(106 * v)},${Math.round(86 * v)},${a})`; };
/** One crater sheet. Fractions of the sheet: P = pit radius, Rr = outer edge of the churned ring, kielet = how far the
 *  tongues reach, pala = lump radii, muru = clod radii; huuli = [lumps, lightness range] of the lip; n* = how many. */
function kraatteriKuva(g, s, { P, Rr, kielet: [l0, l1], pala: [p0, p1], muru, huuli: [nHuuli, h0, h1], nKieli, nPala, nMuru }) {
  const c = s / 2;
  const piste = (a, d) => [c + Math.cos(a) * d, c + Math.sin(a) * d];
  const mohkale = (x, y, r, n, j) => {   // an uneven n-gon
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const b = (i + (R() - 0.5) * 0.6) / n * 6.283, rr = r * (1 - j + 2 * j * R());
      if (i) g.lineTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr); else g.moveTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr);
    }
    g.closePath(); g.fill();
  };
  const paakku = (x, y, r, k, a) => {   // a soft lump of soil
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, multaVari(k, a)); gr.addColorStop(1, multaVari(k, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  // 1) the footprint: a faint, uneven veil of disturbed soil under it all
  for (let i = 0; i < 18; i++) {
    const [x, y] = piste(R() * 6.283, s * R() * Rr * 0.45), r = s * Rr * (0.7 + R() * 0.4);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, multaVari(0.58, 0.11)); gr.addColorStop(0.6, multaVari(0.58, 0.06)); gr.addColorStop(1, multaVari(0.58, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // 2) thrown-out earth: ragged tongues that taper and fade outwards
  for (let i = 0; i < nKieli; i++) {
    const a = R() * 6.283, r0 = s * P * (1.1 + R() * 0.5), l = s * (l0 + R() * (l1 - l0)), w = 0.05 + R() * 0.09, k = 0.6 + R() * 0.32;
    const gr = g.createLinearGradient(...piste(a, r0), ...piste(a, l));
    gr.addColorStop(0, multaVari(k, 0.5)); gr.addColorStop(0.55, multaVari(k, 0.2)); gr.addColorStop(1, multaVari(k, 0));
    g.fillStyle = gr; g.beginPath(); g.moveTo(...piste(a - w, r0));
    for (const f of [0.3, 0.55, 0.8]) g.lineTo(...piste(a - w * (1 - f) * (0.7 + R() * 0.6), r0 + (l - r0) * f));
    g.lineTo(...piste(a + (R() - 0.5) * w * 0.3, l));
    for (const f of [0.8, 0.55, 0.3]) g.lineTo(...piste(a + w * (1 - f) * (0.7 + R() * 0.6), r0 + (l - r0) * f));
    g.lineTo(...piste(a + w, r0)); g.closePath(); g.fill();
  }
  // 3) the churned ring: lumps of turned earth, darker and denser towards the pit
  for (let i = 0; i < nPala; i++) {
    const t = Math.pow(R(), 0.8), [x, y] = piste(R() * 6.283, s * (P * 0.6 + t * (Rr - P * 0.6)));
    paakku(x, y, s * (p0 + R() * (p1 - p0)), 0.3 + 0.28 * t + R() * 0.3, 0.4 + R() * 0.35);
  }
  // 4) the lip: lighter fresh earth heaped round the hole
  for (let i = 0; i < nHuuli; i++) {
    const [x, y] = piste(R() * 6.283, s * P * (0.85 + R() * 0.7));
    paakku(x, y, s * (p0 + R() * (p1 - p0)) * 0.7, h0 + R() * (h1 - h0), 0.35 + R() * 0.3);
  }
  // 5) the pit: ragged, dark brown, nearly solid in the middle (stacked uneven layers), never black
  g.fillStyle = 'rgba(48,39,31,0.24)';
  for (let i = 0; i < 8; i++) { const [x, y] = piste(R() * 6.283, s * P * R() * 0.25); mohkale(x, y, s * P * (0.72 + R() * 0.34), 9 + Math.floor(R() * 4), 0.2); }
  const gr = g.createRadialGradient(c, c, 0, c, c, s * P * 0.75);
  gr.addColorStop(0, 'rgba(30,24,19,0.42)'); gr.addColorStop(1, 'rgba(30,24,19,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  // 6) clods: small uneven 3-5-gons, thickest on the rim
  for (let i = 0; i < nMuru; i++) {
    const d = s * clamp(Rr * 0.95 + (R() + R() + R() - 1.5) * 0.16, P * 0.85, 0.48), [x, y] = piste(R() * 6.283, d);
    g.fillStyle = multaVari(0.35 + R() * 0.55, 0.6 + R() * 0.35);
    mohkale(x, y, s * (muru[0] + R() * (muru[1] - muru[0])), 3 + Math.floor(R() * 3), 0.35);
  }
}
// a blast's crater (shells, rockets, bombs: 2-9 m across)
const KRAATTERI_TEX = () => kanvas(512, (g, s) => kraatteriKuva(g, s, { P: 0.11, Rr: 0.27, kielet: [0.3, 0.47], pala: [0.016, 0.056], muru: [0.002, 0.011], huuli: [60, 0.85, 1.12], nKieli: 34, nPala: 280, nMuru: 250 }));
// a 30 mm pit (A-10, drone: 0.9-2.1 m): the pit takes a bigger share of the sheet, or it is a pixel wide at 170 m
const KUOPPA_TEX = () => kanvas(256, (g, s) => kraatteriKuva(g, s, { P: 0.17, Rr: 0.34, kielet: [0.34, 0.48], pala: [0.03, 0.075], muru: [0.006, 0.016], huuli: [16, 0.72, 0.95], nKieli: 12, nPala: 90, nMuru: 50 }));
const VERI_TEX = () => kanvas(128, (g, s) => {
  const c = s / 2;
  for (let i = 0; i < 14; i++) {
    const a = R() * Math.PI * 2, d = R() * s * 0.25, r = s * (0.05 + R() * 0.14);
    g.fillStyle = `rgba(${90 + R() * 40},${6 + R() * 10},${6 + R() * 8},${0.55 + R() * 0.4})`;
    g.beginPath(); g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, r, r * (0.5 + R() * 0.5), R() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 30; i++) {
    const a = R() * Math.PI * 2, d = s * (0.2 + R() * 0.28);
    g.fillStyle = 'rgba(110,10,10,0.8)'; g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 1 + R() * 2.5, 0, Math.PI * 2); g.fill();
  }
});

// ---------------------------------------------------------------------------------------------- particle pool
const VS = /* glsl */`
attribute vec3 aPos; attribute float aKoko; attribute vec4 aVari; attribute float aKierto;
varying vec2 vUv; varying vec2 vQ; varying vec4 vVari; varying float vSyv;
void main(){
  vUv = uv; vQ = position.xy * 2.0; vVari = aVari;
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float c = cos(aKierto), s = sin(aKierto);
  vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aKoko;
  mv.xy += p;
  vSyv = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
// Smoke puffs are lit from below by the fires under them (käyttäjä: "lisää työstöä ... tuleen varsinkin"; a burning block
// at night stood under a flat grey ghost): the six strongest fires near the view, per puff in the vertex shader (four
// vertices a puff, so it costs next to nothing). The light reaches the lowest 6-12 m of the column, fading with height.
const VS_SAVU = VS.replace('varying float vSyv;', 'varying float vSyv; uniform vec4 uPalot[6]; varying float vPalo;')
  .replace('vSyv = -mv.z;', `vSyv = -mv.z;
  vPalo = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 q = uPalot[i]; if (q.w <= 0.0) continue;
    vec3 d = aPos - q.xyz; float r = 3.0 + 2.5 * q.w;
    vPalo += q.w * smoothstep(-3.0, 2.0, d.y) * exp(-max(d.y, 0.0) / 9.0) / (1.0 + dot(d, d) / (r * r));
  }`);
const FS_SAVU = /* glsl */`
uniform sampler2D map; uniform vec3 uAurinko; uniform vec3 uValo; uniform vec3 uVarjo; uniform vec3 uSumu; uniform float uSumuTiheys;
uniform vec3 uPaloVari;
varying vec2 vUv; varying vec2 vQ; varying vec4 vVari; varying float vSyv; varying float vPalo;
void main(){
  float t = texture2D(map, vUv).a;
  float a = smoothstep(0.0, 1.0, t) * vVari.a;
  if (a < 0.004) discard;
  float r2 = dot(vQ, vQ);
  vec3 n = normalize(vec3(vQ * 0.55, sqrt(max(0.0, 1.0 - r2 * 0.3))));
  // a sun side and a shadow side (the shadow side gets the sky's blue), the dense middle of a puff a touch darker
  float l = clamp(dot(n, uAurinko) * 0.58 + 0.5 + t * 0.08 - smoothstep(0.5, 1.0, t) * 0.08, 0.0, 1.15);
  vec3 col = vVari.rgb * mix(uVarjo, uValo, l);
  col += vVari.rgb * uPaloVari * vPalo * (1.0 - 0.6 * t);   // the fire's light on the thin underside of the puff
  float f = 1.0 - exp(-uSumuTiheys * uSumuTiheys * vSyv * vSyv);
  col = mix(col, uSumu, f * 0.6);   // a dark column must still stand out from the haze far away
  gl_FragColor = vec4(col, a);
}`;
const FS_TULI = /* glsl */`
uniform sampler2D map; varying vec2 vUv; varying vec2 vQ; varying vec4 vVari; varying float vSyv;
void main(){
  float a = texture2D(map, vUv).a * vVari.a;
  if (a < 0.004) discard;
  // alpha = coverage, never 1 over the whole quad: the AO pass reads it as "transparent thing here, no occlusion"
  gl_FragColor = vec4(vVari.rgb * a, a);
}`;

class Hiukkaset {
  constructor(max, tex, lisaava, aurinko) {
    this.max = max; this.n = 0; this.raja = max * 0.55; this.karsi = 0;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    const attr = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return a; };
    this.aPos = attr('aPos', 3); this.aKoko = attr('aKoko', 1); this.aVari = attr('aVari', 4); this.aKierto = attr('aKierto', 1);
    geo.instanceCount = 0;
    this.geo = geo;
    const F = (n = 1) => new Float32Array(max * n);
    this.p = F(3); this.v = F(3); this.ika = F(); this.elin = F(); this.k0 = F(); this.k1 = F(); this.a0 = F(); this.hav = F();
    this.vastus = F(); this.nousu = F(); this.c0 = F(3); this.c1 = F(3); this.kierto = F(); this.kv = F(); this.maa = new Uint8Array(max); this.tuuli = F(); this.katto = F();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: lisaava ? VS : VS_SAVU, fragmentShader: lisaava ? FS_TULI : FS_SAVU,
      uniforms: {
        map: { value: tex }, uAurinko: { value: aurinko }, uValo: { value: new THREE.Color(1.05, 1.0, 0.92) }, uVarjo: { value: new THREE.Color(0.38, 0.4, 0.46) },
        uSumu: { value: new THREE.Color(0.75, 0.77, 0.8) }, uSumuTiheys: { value: 0.0016 },
        ...(lisaava ? {} : { uPalot: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uPaloVari: { value: new THREE.Color(0, 0, 0) } }),   // fires under the smoke (Efektit._savunPalot)
      },
      transparent: true, depthWrite: false, blending: lisaava ? THREE.CustomBlending : THREE.NormalBlending,
      ...(lisaava ? { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}),   // glows leave the frame's alpha alone (N8AO reads it)
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = lisaava ? 12 : 11;
  }
  /** o: {x,y,z, vx,vy,vz, elin, k0,k1, a, hav (fade start 0..1), vastus, nousu, c0:[r,g,b], c1, kv, maa, tuuli} */
  lisaa(o) {
    if (this.n >= this.max) return;
    // load shedding: drop a share of new puffs when the pool is crowded or the quality guard is on (KEVYT)
    const karsi = Math.max(this.karsi || 0, this.n > this.raja ? 0.65 : 0);
    if (karsi && R() < karsi) return;
    const i = this.n++;
    const i3 = i * 3;
    this.p[i3] = o.x; this.p[i3 + 1] = o.y; this.p[i3 + 2] = o.z;
    this.v[i3] = o.vx || 0; this.v[i3 + 1] = o.vy || 0; this.v[i3 + 2] = o.vz || 0;
    this.ika[i] = 0; this.elin[i] = o.elin; this.k0[i] = o.k0; this.k1[i] = o.k1 ?? o.k0; this.a0[i] = o.a ?? 1; this.hav[i] = o.hav ?? 0.5;
    this.vastus[i] = o.vastus ?? 0; this.nousu[i] = o.nousu ?? 0;
    const c0 = o.c0 || [1, 1, 1], c1 = o.c1 || c0;
    this.c0[i3] = c0[0]; this.c0[i3 + 1] = c0[1]; this.c0[i3 + 2] = c0[2];
    this.c1[i3] = c1[0]; this.c1[i3 + 1] = c1[1]; this.c1[i3 + 2] = c1[2];
    this.kierto[i] = o.kierto ?? R() * 6.283; this.kv[i] = o.kv ?? (R() - 0.5) * 0.6; this.maa[i] = o.maa ? 1 : 0; this.tuuli[i] = o.tuuli ?? 1; this.katto[i] = o.katto || 0;
  }
  _siirra(a, b) {   // copy particle b into slot a
    const a3 = a * 3, b3 = b * 3;
    for (let k = 0; k < 3; k++) { this.p[a3 + k] = this.p[b3 + k]; this.v[a3 + k] = this.v[b3 + k]; this.c0[a3 + k] = this.c0[b3 + k]; this.c1[a3 + k] = this.c1[b3 + k]; }
    this.ika[a] = this.ika[b]; this.elin[a] = this.elin[b]; this.k0[a] = this.k0[b]; this.k1[a] = this.k1[b]; this.a0[a] = this.a0[b]; this.hav[a] = this.hav[b];
    this.vastus[a] = this.vastus[b]; this.nousu[a] = this.nousu[b]; this.kierto[a] = this.kierto[b]; this.kv[a] = this.kv[b]; this.maa[a] = this.maa[b]; this.tuuli[a] = this.tuuli[b]; this.katto[a] = this.katto[b];
  }
  paivita(dt) {
    const P = this.aPos.array, K = this.aKoko.array, V = this.aVari.array, Q = this.aKierto.array;
    let i = 0;
    while (i < this.n) {
      this.ika[i] += dt;
      if (this.ika[i] >= this.elin[i]) { this.n--; if (i < this.n) this._siirra(i, this.n); continue; }
      const t = this.ika[i] / this.elin[i];
      const i3 = i * 3;
      const d = Math.exp(-this.vastus[i] * dt);
      this.v[i3] *= d; this.v[i3 + 1] *= d; this.v[i3 + 2] *= d;
      this.v[i3 + 1] += this.nousu[i] * dt;
      let tu = this.tuuli[i];
      const kt = this.katto[i];
      if (kt) {   // a smoke column: the wind grows with height and bends it, and at its ceiling it stops rising and spreads
        tu *= 1 + this.p[i3 + 1] / 35;
        if (this.p[i3 + 1] > kt) { this.v[i3 + 1] *= Math.exp(-1.8 * dt); this.k1[i] += dt * 1.6; }
      }
      this.p[i3] += (this.v[i3] + TUULI.x * tu) * dt;
      this.p[i3 + 1] += this.v[i3 + 1] * dt;
      this.p[i3 + 2] += (this.v[i3 + 2] + TUULI.z * tu) * dt;
      const kasvu = 1 - (1 - t) * (1 - t);
      const koko = this.k0[i] + (this.k1[i] - this.k0[i]) * kasvu;
      if (this.maa[i] && this.p[i3 + 1] < koko * 0.32) { this.p[i3 + 1] = koko * 0.32; if (this.v[i3 + 1] < 0) this.v[i3 + 1] = 0; }
      this.kierto[i] += this.kv[i] * dt;
      const h = this.hav[i];
      const fi = t < 0.1 ? t / 0.1 : 1, fo = t > h ? 1 - (t - h) / (1 - h) : 1;
      let a = this.a0[i] * fi * fi * (3 - 2 * fi) * fo * fo * (3 - 2 * fo);
      P[i3] = this.p[i3]; P[i3 + 1] = this.p[i3 + 1]; P[i3 + 2] = this.p[i3 + 2];
      K[i] = koko; Q[i] = this.kierto[i];
      const i4 = i * 4;
      V[i4] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      V[i4 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      V[i4 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      V[i4 + 3] = a;
      i++;
    }
    this.geo.instanceCount = this.n;
    for (const a of [this.aPos, this.aKoko, this.aVari, this.aKierto]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------------------------------------- decals
class Tarrat {
  constructor(max, tex, scene, y = 0.03) {
    this.max = max; this.i = 0; this.y = y;
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(g, m, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 2;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));   // per-decal tint from the start (no shader recompile at the first hit)
    // painted on the ground, not a cloud over it: ambient occlusion and the crease lines stay under a decal (else rubble
    // lying in a crater lost its contact shadow)
    this.mesh.userData.treatAsOpaque = true;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._c = new THREE.Color();
  }
  /** vari = [r,g,b] tint (default white, so callers elsewhere are unchanged). */
  lisaa(x, z, koko, kierto = R() * 6.283, y = this.y, vari = null) {
    const i = this.i % this.max; this.i++;
    this._q.setFromEuler(this._e.set(0, kierto, 0));
    this._m.compose(new THREE.Vector3(x, y + (this.i % 7) * 0.002, z), this._q, new THREE.Vector3(koko, 1, koko));
    this.mesh.setMatrixAt(i, this._m);
    this.mesh.setColorAt(i, vari ? this._c.setRGB(vari[0], vari[1], vari[2]) : this._c.setRGB(1, 1, 1));
    this.mesh.count = Math.min(this.max, this.i);
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// Shell holes on two sheets: under 2.2 m (30 mm pits from the A-10 and the drone) the pit and its ring take a bigger
// share of the decal, or a strafe's line of pits is gone at the RTS height. Callers that pass no tint (iskut.js, drooni.js) get the
// ground under the hit from the map: kartta.pinta, looked up at most every 5 m (a cell not seen before costs ~0.4 ms,
// a strafe leaves ~35 pits), and no pit on water.
class Kraatterit {
  constructor(scene, pinta) {
    this.isot = new Tarrat(1400, KRAATTERI_TEX(), scene, 0.035);
    this.pienet = new Tarrat(900, KUOPPA_TEX(), scene, 0.036);   // drawn after the big ones: a pit inside a crater shows
    this.pinta = pinta; this._p = { x: 1e9, z: 1e9, p: 'nurmi' };
  }
  lisaa(x, z, koko, kierto = R() * 6.283, y = undefined, vari = null) {
    if (!vari) {
      const q = this._p;
      if (Math.hypot(x - q.x, z - q.z) > 5) { q.x = x; q.z = z; q.p = this.pinta?.(x, z) || 'nurmi'; }
      if (q.p === 'vesi') return;
      const kv = (PINNAT[q.p] || PINNAT.nurmi).kraatteriVari, sv = 0.92 + R() * 0.16;
      vari = [kv[0] * sv, kv[1] * sv, kv[2] * sv];
    }
    (koko < 2.2 ? this.pienet : this.isot).lisaa(x, z, koko, kierto, y, vari);
  }
}


// ---------------------------------------------------------------------------------------------- 3D puffs
// "High poly" explosion clouds (käyttäjä 16.12.: "se räjähdys savu, sellanen kellertävä se vois olla enemmän high poly"):
// instanced icospheres (1 280 triangles each) pushed out by 3D noise in the vertex shader into lumpy cauliflower
// shapes, with matching normals so the sun lights them like real volumes. Fireballs glow (emissive) and cool down
// into the dust colour. Fading uses alpha hashing, so there is no sorting trouble.
const PILVI_KOHINA = /* glsl */`
float pH3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pVn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pH3(i), pH3(i + vec3(1,0,0)), f.x), mix(pH3(i + vec3(0,1,0)), pH3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pH3(i + vec3(0,0,1)), pH3(i + vec3(1,0,1)), f.x), mix(pH3(i + vec3(0,1,1)), pH3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float pFbm(vec3 p){ return pVn(p) * 0.52 + pVn(p * 2.07 + 5.2) * 0.3 + pVn(p * 4.3 + 1.7) * 0.18; }
`;
const PILVI_YLEINEN = /* glsl */`
attribute vec4 aVari; attribute vec2 aHehku;
varying vec4 vVari; varying float vHehku;
` + PILVI_KOHINA + `
float pMuoto(vec3 p, float s){ float n = pFbm(p * 1.6 + s); return pow(n, 1.35) * 1.05; }
`;

class Pilvet {
  constructor(scene, max = 640) {
    this.max = max; this.n = 0;
    const ico = new THREE.IcosahedronGeometry(1, 7); ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
    const geo = mergeVertices(ico);   // ~1 300 triangles, shared vertices -> smooth (3 400 cost 5 ms a frame in a collapse)
    geo.setAttribute('normal', geo.attributes.position.clone());
    this.aVari = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aHehku = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aVari', this.aVari); geo.setAttribute('aHehku', this.aHehku);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vO;\n' + PILVI_YLEINEN)
        .replace('#include <beginnormal_vertex>', `
  vec3 _p = normalize(position);
  float _s = aHehku.y;
  float _d = pMuoto(_p, _s);
  const float _e = 0.07;
  vec3 _g = vec3(pMuoto(_p + vec3(_e, 0, 0), _s) - pMuoto(_p - vec3(_e, 0, 0), _s),
                 pMuoto(_p + vec3(0, _e, 0), _s) - pMuoto(_p - vec3(0, _e, 0), _s),
                 pMuoto(_p + vec3(0, 0, _e), _s) - pMuoto(_p - vec3(0, 0, _e), _s)) / (2.0 * _e);
  vec3 _gt = _g - dot(_g, _p) * _p;
  vec3 objectNormal = normalize(_p * (1.0 + _d) - _gt);
  vVari = aVari; vHehku = aHehku.x; vO = _p * 2.6 + aHehku.y;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = _p * (0.55 + _d);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vVari; varying float vHehku; varying vec3 vO;\n' + PILVI_KOHINA)
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vVari.rgb; diffuseColor.a *= vVari.a;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vVari.rgb * vHehku;')
        .replace('#include <opaque_fragment>', `
  float _ydin = smoothstep(0.75, 0.95, vVari.a);                       // dense core puffs keep their body
  float _reuna = smoothstep(0.05, 0.85, abs(dot(normalize(normal), normalize(vViewPosition))));
  float _repale = smoothstep(0.28, 0.72, pFbm(vO * 1.5));
  diffuseColor.a *= mix(_reuna * (0.35 + 0.65 * _repale), 0.55 + 0.45 * _reuna, _ydin);
  #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'pilvi3d-lapi';
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 10;
    scene.add(this.mesh);
    const F = (n = 1) => new Float32Array(max * n);
    this.p = F(3); this.v = F(3); this.ika = F(); this.elin = F(); this.k0 = F(); this.k1 = F(); this.c0 = F(3); this.c1 = F(3);
    this.a0 = F(); this.hav = F(); this.g0 = F(); this.g1 = F(); this.siemen = F(); this.vastus = F(); this.nousu = F(); this.litea = F();
    this.ax = F(3); this.kv = F(); this.maa = new Uint8Array(max); this.haihtuu = new Uint8Array(max); this.luovutettu = new Uint8Array(max);
    this.jalkeen = null;   // (x, y, z, koko, [r,g,b], vx, vz) -> spawn lingering haze when a puff starts to fade
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._a = new THREE.Vector3();
  }
  lisaa(o) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.p[i3] = o.x; this.p[i3 + 1] = o.y; this.p[i3 + 2] = o.z;
    this.v[i3] = o.vx || 0; this.v[i3 + 1] = o.vy || 0; this.v[i3 + 2] = o.vz || 0;
    this.ika[i] = 0; this.elin[i] = o.elin; this.k0[i] = o.k0; this.k1[i] = o.k1 ?? o.k0;
    const c0 = o.c0, c1 = o.c1 || c0;
    for (let k = 0; k < 3; k++) { this.c0[i3 + k] = c0[k]; this.c1[i3 + k] = c1[k]; }
    this.a0[i] = o.a ?? 1; this.hav[i] = o.hav ?? 0.5; this.g0[i] = o.g0 || 0; this.g1[i] = o.g1 || 0;
    this.siemen[i] = R() * 50; this.vastus[i] = o.vastus ?? 1; this.nousu[i] = o.nousu ?? 0; this.litea[i] = o.litea ?? 1;
    const a = R() * 6.283, b = R() * 2 - 1;
    this.ax[i3] = Math.sqrt(1 - b * b) * Math.cos(a); this.ax[i3 + 1] = b; this.ax[i3 + 2] = Math.sqrt(1 - b * b) * Math.sin(a);
    this.kv[i] = (R() - 0.5) * 0.5; this.maa[i] = o.maa ? 1 : 0; this.haihtuu[i] = o.haihtuu === false ? 0 : 1; this.luovutettu[i] = 0;
  }
  _siirra(a, b) {
    const a3 = a * 3, b3 = b * 3;
    for (let k = 0; k < 3; k++) { this.p[a3 + k] = this.p[b3 + k]; this.v[a3 + k] = this.v[b3 + k]; this.c0[a3 + k] = this.c0[b3 + k]; this.c1[a3 + k] = this.c1[b3 + k]; this.ax[a3 + k] = this.ax[b3 + k]; }
    for (const k of ['ika', 'elin', 'k0', 'k1', 'a0', 'hav', 'g0', 'g1', 'siemen', 'vastus', 'nousu', 'litea', 'kv', 'maa', 'haihtuu', 'luovutettu']) this[k][a] = this[k][b];
  }
  paivita(dt) {
    const V = this.aVari.array, H = this.aHehku.array;
    let i = 0;
    while (i < this.n) {
      this.ika[i] += dt;
      if (this.ika[i] >= this.elin[i]) { this.n--; if (i < this.n) this._siirra(i, this.n); continue; }
      const t = this.ika[i] / this.elin[i], i3 = i * 3;
      const d = Math.exp(-this.vastus[i] * dt);
      this.v[i3] *= d; this.v[i3 + 1] = this.v[i3 + 1] * d + this.nousu[i] * dt; this.v[i3 + 2] *= d;
      this.p[i3] += (this.v[i3] + TUULI.x * 0.6) * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += (this.v[i3 + 2] + TUULI.z * 0.6) * dt;
      const kasvu = 1 - Math.pow(1 - t, 2.2);
      const k = this.k0[i] + (this.k1[i] - this.k0[i]) * kasvu;
      const ly = this.litea[i] + (1 - this.litea[i]) * t;
      if (this.maa[i] && this.p[i3 + 1] < k * ly * 0.45) this.p[i3 + 1] = k * ly * 0.45;
      this._a.set(this.ax[i3], this.ax[i3 + 1], this.ax[i3 + 2]);
      this._q.setFromAxisAngle(this._a, this.siemen[i] + this.kv[i] * this.ika[i]);
      this._m.compose(this._v.set(this.p[i3], this.p[i3 + 1], this.p[i3 + 2]), this._q, this._s.set(k, k * ly, k));
      this.mesh.setMatrixAt(i, this._m);
      const h = this.hav[i];
      const fo = t > h ? 1 - (t - h) / (1 - h) : 1;
      if (t > h && !this.luovutettu[i] && this.haihtuu[i] && this.jalkeen) {
        this.luovutettu[i] = 1;
        const tt = t;
        this.jalkeen(this.p[i3], this.p[i3 + 1], this.p[i3 + 2], k,
          [this.c0[i3] + (this.c1[i3] - this.c0[i3]) * tt, this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * tt, this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * tt],
          this.v[i3], this.v[i3 + 2]);
      }
      const i4 = i * 4;
      V[i4] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      V[i4 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      V[i4 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      V[i4 + 3] = this.a0[i] * fo * fo * (3 - 2 * fo);
      const gt = Math.min(1, t * 2.2);
      H[i * 2] = this.g0[i] + (this.g1[i] - this.g0[i]) * gt; H[i * 2 + 1] = this.siemen[i];
      i++;
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aVari.needsUpdate = true; this.aHehku.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------- effects
const Z_AKSELI = new THREE.Vector3(0, 0, 1);
export class Efektit {
  constructor(scene, aurinkoSuunta) {
    this.scene = scene;
    this.aurinkoView = new THREE.Vector3();
    this.aurinkoMaailma = aurinkoSuunta.clone().normalize();
    this.savu = new Hiukkaset(14000, SAVU_TEX(), false, this.aurinkoView);
    this.tuli = new Hiukkaset(3500, TULI_TEX(), true, this.aurinkoView);
    scene.add(this.savu.mesh, this.tuli.mesh);
    this.pilvet = new Pilvet(scene);
    // a fading 3D puff hands over to soft haze that thins out and drifts for seconds (no "magic vanish")
    this.pilvet.jalkeen = (x, y, z, koko, c, vx, vz) => {
      for (let j = 0; j < 2; j++) this.savu.lisaa({
        x: x + (R() - 0.5) * koko * 0.5, y: y + (R() - 0.3) * koko * 0.4, z: z + (R() - 0.5) * koko * 0.5, vx: vx * 0.3, vy: 0.25, vz: vz * 0.3, vastus: 0.5, nousu: 0.06,
        elin: 5 + R() * 4, k0: koko * 1.7, k1: koko * (2.6 + R() * 0.8), a: 0.3, hav: 0.18, c0: c, c1: [c[0] * 1.04, c[1] * 1.04, c[2] * 1.04], maa: true, tuuli: 1,
      });
    };
    this.tulimassa = new Tulimassa(scene);
    this.liekit = new Hiukkaset(3500, LIEKKI_TEX(), true, this.aurinkoView);
    this.liekit.mesh.renderOrder = 9;   // before dust (10) and smoke (11): a fire sits in its smoke, not on top of it
    scene.add(this.liekit.mesh);
    // shock: translucent fresnel shells + ground rings (small fixed pools), screen waves for the post pass, flash
    this.kuoret = []; this.renkaat = [];
    const kuoriGeo = new THREE.SphereGeometry(1, 32, 16);
    const rengasGeo = new THREE.PlaneGeometry(2, 2); rengasGeo.rotateX(-Math.PI / 2);
    this.rengasTex = [RENGAS_TEX(), RENGAS_TEX(), RENGAS_TEX(), RENGAS_TEX()];
    for (let i = 0; i < 10; i++) {
      const km = new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 }, uSiemen: { value: 0 } }, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: PILVI_YLEINEN.replace('attribute vec4 aVari; attribute vec2 aHehku;', '').replace('varying vec4 vVari; varying float vHehku;', '') + `
          uniform float uSiemen; varying vec3 vN; varying vec3 vV; varying vec3 vO;
          void main(){
            vec3 p = position * (1.0 + (pFbm(position * 2.3 + uSiemen) - 0.5) * 0.55);
            vO = position;
            vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: PILVI_YLEINEN.replace('attribute vec4 aVari; attribute vec2 aHehku;', '').replace('varying vec4 vVari; varying float vHehku;', '') + `
          uniform float uA; uniform float uSiemen; varying vec3 vN; varying vec3 vV; varying vec3 vO;
          void main(){
            float f = pow(1.0 - abs(dot(vN, vV)), 2.6);
            float laikku = smoothstep(0.38, 0.72, pFbm(vO * 3.4 + uSiemen * 1.7));
            float a = f * laikku * uA; if (a < 0.004) discard; gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a, min(a, 1.0)); }`,
      });
      const k = new THREE.Mesh(kuoriGeo, km); k.visible = false; k.renderOrder = 14; k.frustumCulled = false; scene.add(k);
      this.kuoret.push({ m: k, t: 1, kesto: 1, R: 1 });
      const rm = new THREE.MeshBasicMaterial({ map: this.rengasTex[i % 4], transparent: true, depthWrite: false, color: 0xb9ab94, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3 });
      const r = new THREE.Mesh(rengasGeo, rm); r.visible = false; r.renderOrder = 4; scene.add(r);
      this.renkaat.push({ m: r, t: 1, kesto: 1, R: 1 });
    }
    this.aallot = [];     // screen-space shock waves for jalki.js
    this.salamat = [];    // flashes for jalki.js
    this.kartta = null;   // set by Tuho: the ground under a cannon pit
    this.kraatterit = new Kraatterit(scene, (x, z) => this.kartta?.pinta?.(x, z));
    this.noki = new Tarrat(500, NOKI_TEX(), scene, 0.028);
    this.veri = new Tarrat(1600, VERI_TEX(), scene, 0.045);
    this.lennot = [];      // ejecta emitters (puff trails)
    this.lahteet = [];     // continuous sources: fires, smoke grenades
    this.tarisee = 0;
    this.aani = null;      // set by main
    // debris chunks
    // shards, not pebbles (käyttäjä 17.12.: "lisää työstöä ... sirpaleisiin"): one jagged lump, but every piece gets its own
    // proportions (lump, flat plate, long splinter) and its own shade
    // Materials too: bare concrete, charred lumps, rusty rebar (metallic), and pieces thrown out of a fireball glow
    // red-hot and cool down in a few seconds (they read best at night)
    const g = lohkareGeo();
    this.aRomuHehku = new THREE.InstancedBufferAttribute(new Float32Array(1500), 1).setUsage(THREE.DynamicDrawUsage);
    this.aRomuMetalli = new THREE.InstancedBufferAttribute(new Float32Array(1500), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aHehku', this.aRomuHehku); g.setAttribute('aMetalli', this.aRomuMetalli);
    const romuMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    romuMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHehku; attribute float aMetalli; varying float vHehku; varying float vMetalli;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHehku = aHehku; vMetalli = aMetalli;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHehku; varying float vMetalli;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.42, vMetalli);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vMetalli * 0.75;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(2.4, 0.62, 0.1) * vHehku * vHehku + vec3(0.55, 0.07, 0.0) * vHehku;');
    };
    romuMat.customProgramCacheKey = () => 'romu-materiaalit';
    this.romu = new THREE.InstancedMesh(g, romuMat, 1500);
    this.romu.count = 0; this.romu.castShadow = true; this.romu.receiveShadow = true; this.romu.frustumCulled = false;
    scene.add(this.romu);
    this.romut = [];
    // tracers: thin glowing bars in HDR (the bloom pass picks them up), wider and hotter at night
    this.jMax = 500;
    const jg = new THREE.BoxGeometry(1, 1, 1);
    this.jViivat = new THREE.InstancedMesh(jg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, fog: false }), this.jMax);
    this.jViivat.count = 0; this.jViivat.frustumCulled = false; this.jViivat.renderOrder = 13;
    this.jViivat.setColorAt(0, new THREE.Color());
    scene.add(this.jViivat);
    this.jaljet = [];
    // flash lights (fixed count -> no shader recompiles)
    this.valot = [];
    for (let i = 0; i < 2; i++) {   // 2 + the 2 steady fire lights below = the 4 lights there always were (every light costs on every lit pixel)
      const l = new THREE.PointLight(0xffa860, 0, 45, 2);
      l.position.set(0, -100, 0);
      scene.add(l); this.valot.push({ l, t: 0, max: 0 });
    }
    // steady fire lights: the two strongest fires near the camera keep a light of their own that breathes with that
    // fire (the four flash lights above are shared by every blast and spark, so a fire alone could only flicker)
    this.paloValot = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff7a30, 0, 34, 2);
      l.position.set(0, -100, 0); scene.add(l);
      this.paloValot.push({ l, s: null, uusi: null, nyt: 0 });
    }
    this._paloValoAj = 0;
    this._v = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._e = new THREE.Euler();
  }

  _paivitaPaloValot(dt, kamera) {
    this._paloValoAj -= dt;
    if (this._paloValoAj <= 0) {   // pick the fires twice a second
      this._paloValoAj = 0.5;
      const c = kamera.position, ehd = [];
      for (const s of this.lahteet) {
        if ((s.laji !== 'palo' && s.laji !== 'ikkunapalo') || s.poistettu) continue;
        const arvo = (s.teho ?? 1) * (s.laji === 'palo' ? (s.sade || 1) : 0.8) / (1 + Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z) / 45);
        ehd.push([arvo, s]);
      }
      ehd.sort((a, b) => b[0] - a[0]);
      const valitut = ehd.slice(0, 2).map((q) => q[1]);
      for (const v of this.paloValot) v.uusi = valitut.includes(v.s) ? v.s : null;   // a light keeps its fire while it stays chosen
      for (const s of valitut) if (!this.paloValot.some((v) => v.uusi === s)) { const v = this.paloValot.find((q) => !q.uusi); if (v) v.uusi = s; }
    }
    for (const v of this.paloValot) {
      if (v.s !== v.uusi) {   // fade out, move, fade back in: a light never slides across the street
        v.nyt = Math.max(0, v.nyt - dt * 4);
        if (v.nyt <= 0) v.s = v.uusi;
      }
      const s = v.s;
      if (!s || s.poistettu) { v.s = null; v.l.intensity = 0; v.l.position.y = -100; continue; }
      if (v.s === v.uusi) v.nyt = Math.min(1, v.nyt + dt * 2);
      const ulos = s.laji === 'ikkunapalo' ? 1.6 : 0;
      v.l.position.set(s.x + (s.nx || 0) * ulos, s.y + (s.laji === 'palo' ? 1.6 + (s.sade || 1) * 0.5 : 0.6), s.z + (s.nz || 0) * ulos);
      const q = s.savy ?? 0.5;
      v.l.color.setRGB(1, 0.36 + 0.2 * q, 0.1 + 0.08 * q);
      const L = s.luonne, t = s.ika, varina = L === 'lepatus' ? 0.3 : L === 'roihu' ? 0.12 : L === 'kytee' ? 0.08 : 0.18;   // fast flicker on top of the fire's own breathing
      v.l.intensity = (1 - varina + varina * Math.sin(t * (s.f3 || 9)) * Math.sin(t * (s.f2 || 3) * 1.7 + 0.6)) * v.nyt * (this.yo ? 1 : 0.3) * 560 * Math.min(1.3, s.teho ?? 1) * Math.min(1.4, s.voima ?? 1) * (s.laji === 'palo' ? Math.min(1.5, 0.6 + (s.sade || 1) * 0.35) : 0.7);
    }
  }

  /** How strongly a fire lights its smoke (a burning block's big fire more than a window). */
  _paloArvo(s) { return (s.teho ?? 1) * (s.laji === 'palo' ? (s.sade || 1) : 0.8) * Math.min(1.4, s.voima ?? 1); }

  /** The fires that light the smoke from below (VS_SAVU): the six strongest near the view, picked four times a second;
   *  their strength follows each fire's own flicker every frame. Day: only a warm touch at the foot of the column. */
  _savunPalot(dt, kamera) {
    const u = this.savu.mat.uniforms;
    this._savuPaloAj = (this._savuPaloAj ?? 0) - dt;
    if (this._savuPaloAj <= 0 || !this._savuPalot) {
      this._savuPaloAj = 0.25;
      const c = kamera.position, ehd = [];
      for (const s of this.lahteet) {
        if ((s.laji !== 'palo' && s.laji !== 'ikkunapalo') || s.poistettu) continue;
        ehd.push([this._paloArvo(s) / (1 + Math.hypot(s.x - c.x, s.z - c.z) / 150), s]);
      }
      ehd.sort((a, b) => b[0] - a[0]);
      this._savuPalot = ehd.slice(0, 6).map((q) => q[1]);
    }
    for (let i = 0; i < 6; i++) {
      const s = this._savuPalot[i], q = u.uPalot.value[i];
      if (!s || s.poistettu) { q.w = 0; continue; }
      q.set(s.x + (s.nx || 0) * 1.5, s.y + 1, s.z + (s.nz || 0) * 1.5, Math.min(1.2, this._paloArvo(s) * 0.45));
    }
    if (this.yo) u.uPaloVari.value.setRGB(2.6, 0.62, 0.08); else u.uPaloVari.value.setRGB(0.3, 0.1, 0.02);   // soot is dark: the light must be strong to show
  }

  /** Flash lights fade in real time (also while the game is paused, so a paused frame is not lit white). */
  valotHiipuvat(dt) {
    for (const w of this.valot) {
      if (w.t > 0) { w.t -= dt; w.l.intensity = Math.max(0, w.t / w.kesto) ** 1.5 * w.max; } else w.l.intensity = 0;
    }
  }

  valo(x, y, z, teho, kesto = 0.25, vari = 0xffa860, yoHimmea = true) {
    let v = this.valot[0];
    for (const w of this.valot) if (w.t <= 0) { v = w; break; } else if (w.t < v.t) v = w;
    v.l.position.set(x, y + 2, z); v.l.color.setHex(vari); v.max = teho * (yoHimmea ? (this.valoKerroin ?? 1) : 1); v.t = kesto; v.kesto = kesto;
  }

  // ---------------------------------------------------------------- explosion (see file header for the stages)
  /**
   * laji = key of RAJAHTEET. pinta: 'maa' (ground), 'talo' (wall/roof), 'ilma'. normaali = surface normal for walls.
   * vari = dust colour for building hits.
   */
  rajahdys(x, y, z, laji, pinta = 'nurmi', normaali = null, vari = null, taloPinta = 'betoni') {
    const k = RAJAHTEET[laji]?.voima ?? 1;
    const sk = Math.sqrt(k);
    if (pinta === 'vesi') { this._vesi(x, z, k); return; }
    const pr = pinta === 'talo' ? null : (PINNAT[pinta] || PINNAT.nurmi);
    const tp = pinta === 'talo' ? (TALOPINNAT[taloPinta] || TALOPINNAT.betoni) : null;
    const romuVari = pinta === 'talo' ? (vari || [0.62, 0.6, 0.57]) : pr.romu;
    // dust is dirt, not cotton (käyttäjä: savu "ei saa olla valkoista mössöä"): these are linear colours, and many
    // overlapping puffs converge on them, so the old values read as light grey on screen
    const m0 = pinta === 'talo' ? (vari || [0.62, 0.6, 0.57]) : pr.multa, tumma = 0.5 + R() * 0.16;
    const multa = [m0[0] * tumma * 1.1 + 0.015, m0[1] * tumma * 0.98 + 0.012, m0[2] * tumma * 0.84 + 0.008];
    // every blast its own flash: some white and sharp, some dull orange, some barely more than a thud
    const kirk = 0.6 + R() * 0.5, lammin = R();
    // and its own character: a fiery one (big fireball, little dirt), an ordinary one, a dirty one (a small flash in a
    // big fountain of earth); now and then a sooty black burst
    const tyyli = R(), tuliK = tyyli < 0.3 ? 1.45 : tyyli < 0.72 ? 1 : 0.6, polyK = tyyli < 0.3 ? 0.7 : tyyli < 0.72 ? 1 : 1.4, musta = R() < 0.2;
    // sparks: asphalt, paving and sheet metal throw bright sparks
    const nKip = Math.round((pr ? pr.kipinat : tp.kipinat) * (10 + 10 * k));
    for (let i = 0; i < nKip; i++) {
      const a = R() * 6.283, el = (10 + R() * 60) * Math.PI / 180, nop = (12 + R() * 22) * sk;
      let vx = Math.cos(a) * Math.sin(el) * nop, vy = Math.cos(el) * nop, vz = Math.sin(a) * Math.sin(el) * nop;
      if (normaali && pinta === 'talo') { vx += normaali.x * nop * 0.7; vz += normaali.z * nop * 0.7; }
      this.tuli.lisaa({ x, y: y + 0.3, z, vx, vy, vz, nousu: -9.8, vastus: 0.8, elin: 0.3 + R() * 0.5, k0: 0.16, k1: 0.06, a: 1, hav: 0.5, c0: [1, 0.85, 0.55], c1: [1, 0.4, 0.1], tuuli: 0 });
    }
    // 0) IMPACT: flash, shock bubble, ground ring, screen-space wave, ground-hugging dust ring
    // (käyttäjä 17.12.: "I like flashes ... they need a little fixing"): a smaller glare that varies, a hot core
    this.tuli.lisaa({ x, y: y + 0.8 * sk, z, elin: 0.05 + R() * 0.04, k0: (6.5 + R() * 3) * sk, k1: (9 + R() * 4) * sk, a: 0.55 * kirk, hav: 0.05, c0: [1, 0.86 - 0.12 * lammin, 0.62 - 0.3 * lammin] });
    this.tuli.lisaa({ x, y: y + 0.5, z, elin: 0.09 + R() * 0.05, k0: 3 * sk, k1: 5.5 * sk, a: 0.9, hav: 0.2, c0: [1, 0.95 - 0.1 * lammin, 0.85 - 0.3 * lammin] });
    this.salamat.push({ x, y: y + 1, z, t: 0, kesto: 0.07 + 0.04 * kirk, voima: Math.min(1, 0.42 * k) * kirk });
    this.aallot.push({ x, y: y + 1, z, t: 0, kesto: (0.32 + 0.08 * k) * (0.8 + R() * 0.4), R: (8 + R() * 3) * sk + 4, voima: (0.6 + 0.4 * k) * (0.7 + R() * 0.5), siemen: R() * 30 });
    const kuori = this.kuoret.reduce((a, b) => (b.t / b.kesto > a.t / a.kesto ? b : a));
    Object.assign(kuori, { t: 0, kesto: (0.1 + 0.04 * k) * (0.8 + R() * 0.5), R: (5 + R() * 2.5) * sk + 2, litea: 0.5 + R() * 0.35 }); kuori.m.position.set(x, y + 0.3, z); kuori.m.visible = true;
    kuori.m.rotation.set(R() * 0.4, R() * 6.283, R() * 0.4); kuori.m.material.uniforms.uSiemen.value = R() * 40;
    if (y < 2) {
      const rengas = this.renkaat.reduce((a, b) => (b.t / b.kesto > a.t / a.kesto ? b : a));
      Object.assign(rengas, { t: 0, kesto: (0.38 + 0.1 * k) * (0.8 + R() * 0.45), R: (9 + R() * 4) * sk + 3, sx: 0.8 + R() * 0.4, sz: 0.8 + R() * 0.4 }); rengas.m.position.set(x, 0.2, z); rengas.m.visible = true;
      rengas.m.rotation.y = R() * 6.283; rengas.m.material.map = this.rengasTex[Math.floor(R() * 4)];
      const nRengas = Math.round(12 + 8 * k);
      for (let i = 0; i < nRengas; i++) {
        const a = (i / nRengas) * 6.283 + R() * 0.3, nop = (16 + R() * 10) * sk;
        this.savu.lisaa({ x: x + Math.cos(a) * 1.2, y: 0.4, z: z + Math.sin(a) * 1.2, vx: Math.cos(a) * nop, vy: 0.4, vz: Math.sin(a) * nop, vastus: 4.2,
          elin: 1.4 + R() * 1, k0: 0.8 * sk, k1: (3.5 + R() * 1.5) * sk, a: 0.55, hav: 0.25, c0: [multa[0] * 1.15, multa[1] * 1.12, multa[2] * 1.08], c1: multa, maa: true, tuuli: 0.4 });   // no white mush
      }
    }
    // 1) the fireball
    // the fireball: a hot core bursting outwards and upwards, then rolling into soot
    const nTuli = Math.round((9 + 9 * k) * tuliK);
    for (let i = 0; i < nTuli; i++) {
      const a = R() * 6.283, u = R(), v = (3 + R() * 9) * sk, w = Math.sqrt(1 - u * u);
      let vx = Math.cos(a) * w * v, vy = u * v * 1.15 + 1, vz = Math.sin(a) * w * v;
      if (normaali && pinta === 'talo') { vx += normaali.x * 7 * sk; vz += normaali.z * 7 * sk; vy *= 0.7; }
      this.tulimassa.lisaa({ x: x + (R() - 0.5) * sk, y: y + 0.5 * sk, z: z + (R() - 0.5) * sk, vx, vy, vz, vastus: 4.2, nousu: 3.2,
        elin: (0.45 + R() * 0.75) * (0.75 + 0.25 * sk) * (tuliK > 1 ? 1.2 : 1), k0: (1.1 + R()) * sk, k1: (3 + R() * 2.4) * sk * Math.sqrt(tuliK), kuumuus: (musta ? 0.72 : 0.9) + R() * 0.25, savy: lammin * 2 - 1 });
    }
    this.valo(x, y, z, 3800 * Math.sqrt(k) * kirk, 0.22 + 0.12 * R(), lammin > 0.5 ? 0xff9a50 : 0xffb070);   // big bombs light the block, not burn it white
    // 2) the yellowish dust ball that swallows the fireball (3D lumps)
    for (let i = 0; i < Math.round((2 + 1.5 * k) * polyK); i++) {
      const a = R() * 6.283, d = R() * 1.6 * sk;
      this.pilvet.lisaa({
        x: x + Math.cos(a) * d, y: y + (0.7 + R()) * sk, z: z + Math.sin(a) * d, vx: Math.cos(a) * 4.5 * sk, vy: 1.5 + R() * 2, vz: Math.sin(a) * 4.5 * sk, vastus: 3, nousu: 0.25,
        elin: 1.8 + R() * 1.2, k0: 1.5 * sk, k1: (3.1 + R() * 0.9) * sk, a: 0.45 + R() * 0.4, hav: 0.38, g0: 0.6, g1: 0, litea: 0.75,
        c0: pinta === 'talo' ? [multa[0] * 1.1 + 0.02, multa[1] * 1.05 + 0.02, multa[2] + 0.015] : [0.34, 0.28, 0.2], c1: [0.26, 0.24, 0.215], maa: true,   // yellowish dirt, not white
      });
    }
    // 3) ejecta: emitters that leave puff trails (radial bright streaks that grow into puff-tipped spikes)
    const nLento = Math.round((14 + 11 * k) * (pr ? pr.lennot : 1) * polyK);
    for (let i = 0; i < nLento; i++) {
      let dx, dy, dz;
      if (normaali && pinta === 'talo') {
        dx = normaali.x * 0.9 + (R() - 0.5) * 1.3; dy = normaali.y * 0.9 + 0.35 + (R() - 0.3) * 0.9; dz = normaali.z * 0.9 + (R() - 0.5) * 1.3;
      } else {
        const a = R() * 6.283, el = (8 + R() * 55) * Math.PI / 180;
        dx = Math.cos(a) * Math.sin(el); dy = Math.cos(el); dz = Math.sin(a) * Math.sin(el);
      }
      const l = Math.hypot(dx, dy, dz) || 1;
      const nop = (11 + R() * 15) * sk;
      this.lennot.push({
        x, y: y + 0.3, z, vx: dx / l * nop, vy: dy / l * nop, vz: dz / l * nop,
        ika: 0, elin: 0.4 + R() * 0.5, vali: 0.026, aj: 0,
        koko: (0.5 + R() * 0.4) * sk, kasvu: (1.7 + R() * 1.2) * sk, vari: multa, kipina: R() < 0.8,
      });
    }
    // 4) the lingering column: lit 3D lumps + a few soft billboards around them
    for (let i = 0; i < Math.round((3 + 3 * k) * polyK); i++) {
      const a = R() * 6.283, d = R() * 1.2 * sk;
      const tum = (0.7 + R() * 0.35) * (musta ? 0.35 : 1);
      this.pilvet.lisaa({
        x: x + Math.cos(a) * d, y: y + 0.8 + R() * 2 * sk, z: z + Math.sin(a) * d, vx: Math.cos(a) * 0.8, vy: (2.5 + R() * 5.5) * sk, vz: Math.sin(a) * 0.8, vastus: 0.9, nousu: 0.18,
        elin: 8 + R() * 6, k0: 1.3 * sk, k1: (3 + R() * 1.4) * sk, a: 0.35 + R() * 0.55, hav: 0.45, litea: 1,
        c0: [multa[0] * 0.55 * tum, multa[1] * 0.55 * tum, multa[2] * 0.55 * tum], c1: [multa[0] * 0.95, multa[1] * 0.95, multa[2] * 0.95], maa: true,
      });
    }
    for (let i = 0; i < 3 + Math.round(2 * k); i++) {
      const a = R() * 6.283, d = R() * 1.5 * sk;
      this.savu.lisaa({
        x: x + Math.cos(a) * d, y: y + 0.6, z: z + Math.sin(a) * d, vx: Math.cos(a) * 1.2, vy: (2 + R() * 4) * sk, vz: Math.sin(a) * 1.2, vastus: 0.9, nousu: 0.2,
        elin: 8 + R() * 6, k0: 2 * sk, k1: (5 + R() * 2) * sk, a: 0.32, hav: 0.45,
        c0: [multa[0] * 0.7, multa[1] * 0.7, multa[2] * 0.7], c1: [multa[0], multa[1], multa[2]], maa: true,
      });
    }
    // 3b) fast streakers: thin bright heads racing out with long smoke trails behind them
    const nNopea = Math.round(4 + 4 * k);
    for (let i = 0; i < nNopea; i++) {
      let dx, dy, dz;
      if (normaali && pinta === 'talo') { dx = normaali.x + (R() - 0.5) * 1.2; dy = 0.3 + R() * 0.9; dz = normaali.z + (R() - 0.5) * 1.2; }
      else { const a = R() * 6.283, el = (10 + R() * 45) * Math.PI / 180; dx = Math.cos(a) * Math.sin(el); dy = Math.cos(el); dz = Math.sin(a) * Math.sin(el); }
      const l = Math.hypot(dx, dy, dz) || 1, nop = (22 + R() * 20) * sk;
      this.lennot.push({
        x, y: y + 0.4, z, vx: dx / l * nop, vy: dy / l * nop, vz: dz / l * nop, ika: 0, elin: 0.45 + R() * 0.5, vali: 0.012, aj: 0,
        koko: (0.2 + R() * 0.2) * sk, kasvu: (0.8 + R() * 0.7) * sk, vari: [0.33, 0.3, 0.26], kipina: true, nopea: true, vastus: 1.1,
      });
    }
    // 5) debris: small chunks + big real-physics blocks that bounce off the ground and walls
    if (this.fys) {
      const nIso = Math.round((4 + 6 * k) * (tp ? tp.palat : 1));
      for (let i = 0; i < nIso; i++) {
        const a = R() * 6.283, el = (15 + R() * 55) * Math.PI / 180, nop = (7 + R() * 13) * sk;
        let vx = Math.cos(a) * Math.sin(el) * nop, vy = Math.cos(el) * nop, vz = Math.sin(a) * Math.sin(el) * nop;
        if (normaali && pinta === 'talo') { vx += normaali.x * nop * 0.7; vz += normaali.z * nop * 0.7; }
        const hk = (0.1 + R() * 0.22) * (pinta === 'talo' ? 1.5 : 1);
        const tm = 0.55 + R() * 0.5;
        const vari = [romuVari[0] * tm, romuVari[1] * tm, romuVari[2] * tm];
        const laatta = pr && pr.laatta;
        this.fys.pala({ x: x + (normaali ? normaali.x : 0) * 0.6, y: y + 0.6, z: z + (normaali ? normaali.z : 0) * 0.6, hx: hk * (laatta ? 1.3 : 1), hy: hk * (laatta ? 0.25 : 0.5 + R() * 0.6), hz: hk * (0.7 + R() * 0.6), vx, vy, vz, vari });
      }
    }
    const nRomu = Math.round(6 + 9 * k);
    for (let i = 0; i < nRomu; i++) {
      const a = R() * 6.283, el = (10 + R() * 60) * Math.PI / 180, nop = (8 + R() * 16) * sk;
      let vx = Math.cos(a) * Math.sin(el) * nop, vy = Math.cos(el) * nop, vz = Math.sin(a) * Math.sin(el) * nop;
      if (normaali && pinta === 'talo') { vx += normaali.x * nop * 0.6; vz += normaali.z * nop * 0.6; }
      this.romuKappale(x, y + 0.4, z, vx, vy, vz, (0.12 + R() * 0.3) * (pinta === 'talo' ? 1.6 : 1), romuVari, 18, null, 0.35);
    }
    // 6) crater: about the size of the game's own crater (1 + 1.8 * voima m radius: a rocket 8-9 m across, a shell 4.5-5.5 m;
    // the old 16-19 m decal plus a 13-19 m soot stain was twice that), tinted for the surface; soot only on hard ground
    if (pr && y < 1.2) {
      const sv = 0.92 + R() * 0.16, kv = pr.kraatteriVari;
      this.kraatterit.lisaa(x, z, (2 + 2.4 * k + R()) * pr.kraatteri * (laji === 'raketti' ? 1.25 : 1), undefined, undefined, [kv[0] * sv, kv[1] * sv, kv[2] * sv]);
      if (laji === 'raketti' && pr.laatta) this.noki.lisaa(x, z, (13 + R() * 6) * 0.45);
    }
    this.tarisee = Math.min(2.5, this.tarisee + 0.55 * k);
    if (this.aani) this.aani.rajahdys(x, z, k, pinta, laji, taloPinta, { tuli: tuliK, poly: polyK, musta });   // the blast's character (äänisessio)
  }

  /** Blast in water: white column, falling spray, mist ring; no crater, no dust. */
  _vesi(x, z, k) {
    const sk = Math.sqrt(k);
    this.tuli.lisaa({ x, y: 1, z, elin: 0.06, k0: 6 * sk, k1: 8 * sk, a: 0.8, hav: 0.1, c0: [1, 0.95, 0.85] });
    this.salamat.push({ x, y: 1, z, t: 0, kesto: 0.08, voima: 0.25 * k });
    this.aallot.push({ x, y: 0.5, z, t: 0, kesto: 0.4, R: 8 * sk + 3, voima: 0.5 + 0.3 * k });
    const rengas = this.renkaat.reduce((a, b) => (b.t / b.kesto > a.t / a.kesto ? b : a));
    Object.assign(rengas, { t: 0, kesto: 0.9, R: 12 * sk + 3 }); rengas.m.position.set(x, 0.25, z); rengas.m.visible = true;
    for (let i = 0; i < 45 + 30 * k; i++) {
      const a = R() * 6.283, r = R() * 1.4 * sk, ylos = (10 + R() * 16) * sk;
      this.savu.lisaa({ x: x + Math.cos(a) * r, y: 0.5, z: z + Math.sin(a) * r, vx: Math.cos(a) * (1 + R() * 3), vy: ylos, vz: Math.sin(a) * (1 + R() * 3), nousu: -9.8, vastus: 0.25,
        elin: 1.6 + R() * 1.4, k0: 0.4 * sk, k1: (1.6 + R()) * sk, a: 0.85, hav: 0.55, c0: [0.92, 0.95, 0.97], c1: [0.8, 0.84, 0.86], tuuli: 0.3 });
    }
    for (let i = 0; i < 14; i++) {
      const a = R() * 6.283;
      this.savu.lisaa({ x, y: 0.6, z, vx: Math.cos(a) * 7 * sk, vy: 0.5, vz: Math.sin(a) * 7 * sk, vastus: 1.8, elin: 4 + R() * 3, k0: 1.5, k1: 5 * sk, a: 0.45, hav: 0.3, c0: [0.9, 0.92, 0.94], maa: true });
    }
    this.tarisee = Math.min(2.5, this.tarisee + 0.3 * k);
    if (this.aani) this.aani.rajahdys(x, z, k, 'vesi');
  }

  /** muoto: 0 lump, 1 flat plate, 2 long splinter (random when not given; then the material varies too: bare concrete,
   *  charred, rusty rebar). kuuma: chance 0..1 that the piece flies out glowing red-hot. */
  romuKappale(x, y, z, vx, vy, vz, koko, vari, elin = 18, muoto = null, kuuma = 0) {
    if (this.romut.length >= 1500) this.romut.shift();
    const k = R(), m = muoto ?? (k < 0.45 ? 0 : k < 0.78 ? 1 : 2), tm = 0.72 + R() * 0.5;
    let sx = m === 2 ? 1.5 + R() * 1.4 : m === 1 ? 1.1 + R() * 0.9 : 0.7 + R() * 0.6, sy = m === 0 ? 0.5 + R() * 0.5 : 0.1 + R() * 0.12, sz = m === 2 ? 0.14 + R() * 0.16 : 0.6 + R() * 0.7;
    let c = vari, metalli = 0;
    if (muoto === null) {
      const u = R();
      if (m === 2 && u < 0.3) { c = [0.2, 0.12, 0.08]; metalli = 1; sx *= 1.6; sy *= 0.45; sz *= 0.45; }   // a bent rebar
      else if (u < 0.12) c = [0.36, 0.355, 0.34];                                                           // bare concrete core
      else if (u < 0.2) c = [vari[0] * 0.28, vari[1] * 0.26, vari[2] * 0.25];                               // charred
    }
    const hehku = kuuma && R() < kuuma ? 0.7 + R() * 0.3 : 0;
    this.romut.push({ x, y, z, vx, vy, vz, rx: R() * 6, ry: R() * 6, wx: (R() - 0.5) * (m ? 9 : 14), wz: (R() - 0.5) * (m ? 9 : 14), koko, sx, sy, sz,
      vari: [c[0] * tm, c[1] * tm, c[2] * tm], ika: 0, elin, lepo: false, hehku, metalli, jaahtyy: 0.6 + R() * 0.9 });
  }

  suuliekki(x, y, z, suunta, iso = false) {
    this.tuli.lisaa({ x: x + suunta.x * 0.5, y, z: z + suunta.z * 0.5, elin: this.yo ? 0.06 : 0.045, k0: (iso ? 1.6 : 0.65) * (this.yo ? 1.8 : 1), a: 1, hav: 0.2, c0: [1, 0.85, 0.5] });
    if (y < 2.6) this.yovalot?.valahdys(x + suunta.x * 0.6, z + suunta.z * 0.6, iso ? 5 : 2.6, iso ? 0.12 : 0.06, iso ? 1.4 : 0.8);   // night: lights the ground
    if (R() < 0.5) this.savu.lisaa({ x: x + suunta.x * 0.7, y, z: z + suunta.z * 0.7, vx: suunta.x, vy: 0.4, vz: suunta.z, vastus: 2, elin: 1.2, k0: 0.25, k1: iso ? 2.5 : 1.1, a: 0.28, hav: 0.2, c0: [0.85, 0.84, 0.82] });
  }

  luoti(ax, ay, az, bx, by, bz, jaljite, vari = [1, 0.75, 0.38]) {
    if (jaljite) {
      const d = Math.hypot(bx - ax, by - ay, bz - az);
      if (this.jaljet.length < this.jMax) this.jaljet.push({ ax, ay, az, bx, by, bz, d, t: 0, kesto: Math.max(0.11, d / 380), vari });
    }
  }

  osumaPolly(x, y, z, talo = false) {
    if (this.aani) this.aani.osuma(x, y, z, talo);
    this.savu.lisaa({ x, y: y + 0.15, z, vx: (R() - 0.5), vy: 1 + R(), vz: (R() - 0.5), vastus: 3, elin: 0.7 + R() * 0.5, k0: 0.2, k1: 0.9, a: 0.55, hav: 0.2, c0: talo ? [0.75, 0.72, 0.68] : [0.5, 0.44, 0.37], maa: true });
    if (talo && R() < 0.4) this.tuli.lisaa({ x, y, z, elin: 0.05, k0: 0.3, a: 1, c0: [1, 0.8, 0.5] });
  }

  verta(x, y, z, maara = 1) {
    for (let i = 0; i < 3 * maara; i++) this.savu.lisaa({ x, y, z, vx: (R() - 0.5) * 3, vy: 0.5 + R() * 2, vz: (R() - 0.5) * 3, nousu: -9, elin: 0.45, k0: 0.12, k1: 0.3, a: 0.9, hav: 0.4, c0: [0.45, 0.02, 0.02], tuuli: 0 });
    this.veri.lisaa(x + (R() - 0.5) * 0.6, z + (R() - 0.5) * 0.6, 0.5 + R() * 0.8 * maara);
  }

  /** Long-lived source: {x,y,z, sade, teho 0..1, kesto, laji: 'palo'|'savu'|'savuverho'|'kytee'} */
  lahde(o) {
    o.ika = 0; o.aj = 0;
    if (o.laji === 'palo') {   // what kind of fire it is: roaring, guttering, small, smouldering or crackling (o.luonne can be given)
      const iso = (o.sade || 0) >= 1.4, k = R();
      o.luonne ??= iso ? (k < 0.42 ? 'roihu' : k < 0.72 ? 'lepatus' : k < 0.88 ? 'kipina' : 'kytee')
        : (k < 0.3 ? 'pieni' : k < 0.58 ? 'lepatus' : k < 0.8 ? 'kipina' : k < 0.92 ? 'kytee' : 'roihu');
      o.f1 = 0.5 + R() * 1.1; o.f2 = 2.2 + R() * 3.5; o.f3 = 6 + R() * 7; o.vaihe = R() * 100;   // its own rhythm
      o.savy = R();              // 0 = sooty deep red (rubber, oil), 1 = bright yellow (dry wood)
      o.koko = 0.75 + R() * 0.6; o.voima = 1; o.leimu = 0;
    } else if (o.laji === 'ikkunapalo') {   // fire lashing out of a window: {x,y,z = window centre, nx,nz = out of the wall}
      o.f1 = 0.4 + R() * 0.9; o.f2 = 2 + R() * 3; o.vaihe = R() * 100; o.savy = R(); o.voima = 0; o.kasvu = 0;
    }
    this.lahteet.push(o); return o;
  }

  /** Pyroclastic dust when a building collapses: ground-hugging ring of big puffs + rolling column. */
  romahdus(talo, vari, romuVari = vari) {
    // dirtier, darker dust than the facade (no pink cotton balls): big overlapping translucent puffs that merge into
    // one rolling surge, plus many 3D noise clouds for the dense core
    vari = [vari[0] * 0.5 + 0.035, vari[1] * 0.49 + 0.035, vari[2] * 0.47 + 0.035];
    const b = talo.bbox;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const rx = (b.x1 - b.x0) / 2, rz = (b.z1 - b.z0) / 2;
    const h = talo.korkeus;
    const n = Math.round(clamp((rx + rz) * 2.2, 30, 140));
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283;
      const px = cx + Math.cos(a) * rx * (0.6 + R() * 0.5), pz = cz + Math.sin(a) * rz * (0.6 + R() * 0.5);
      const nop = 6 + R() * 9;
      this.savu.lisaa({
        x: px, y: 1 + R() * 3, z: pz, vx: Math.cos(a) * nop, vy: R() * 1.5, vz: Math.sin(a) * nop, vastus: 0.55, nousu: 0.05,
        elin: 14 + R() * 9, k0: 2.5 + R() * 2, k1: 8 + R() * 7, a: 0.22, hav: 0.45, c0: [vari[0] * 0.62, vari[1] * 0.62, vari[2] * 0.62], c1: vari, maa: true,
      });
    }
    for (let i = 0; i < n * 0.6; i++) {
      const px = cx + (R() - 0.5) * rx * 1.6, pz = cz + (R() - 0.5) * rz * 1.6;
      this.savu.lisaa({
        x: px, y: R() * h * 0.8, z: pz, vx: (R() - 0.5) * 2, vy: 2 + R() * 5, vz: (R() - 0.5) * 2, vastus: 0.7, nousu: 0.25,
        elin: 12 + R() * 9, k0: 3, k1: 8 + R() * 6, a: 0.2, hav: 0.45, c0: [vari[0] * 0.7, vari[1] * 0.7, vari[2] * 0.7], c1: vari, maa: true,
      });
    }
    for (let i = 0; i < Math.round(clamp((rx + rz) * 1.6, 24, 100)); i++) {
      const a = R() * 6.283, nop = 3 + R() * 9, ydin = i % 11 === 0;   // only a few solid lumps
      this.pilvet.lisaa({
        x: cx + Math.cos(a) * rx * (0.3 + R() * 0.8), y: 1 + R() * h * 0.55, z: cz + Math.sin(a) * rz * (0.3 + R() * 0.8),
        vx: Math.cos(a) * nop, vy: R() * 3, vz: Math.sin(a) * nop, vastus: 0.6 + R() * 0.3, nousu: 0.06 + R() * 0.08,
        elin: (ydin ? 9 : 11) + R() * 9, k0: ydin ? 2.4 + R() : 0.9 + R() * 1.4, k1: ydin ? 5.5 + R() * 2.5 : 3 + R() * 4.5,
        a: ydin ? 0.96 : 0.3 + R() * 0.35, hav: ydin ? 0.55 : 0.35, litea: 0.75, c0: [vari[0] * 0.66, vari[1] * 0.64, vari[2] * 0.58], c1: [vari[0] * 1.03, vari[1], vari[2] * 0.92], maa: true,
      });
    }
    for (let i = 0; i < 70; i++) {
      const a = R() * 6.283, nop = 5 + R() * 12;
      const tm = 0.5 + R() * 0.5; this.romuKappale(cx + (R() - 0.5) * rx, 2 + R() * h * 0.6, cz + (R() - 0.5) * rz, Math.cos(a) * nop, 2 + R() * 8, Math.sin(a) * nop, 0.25 + R() * 0.7, [romuVari[0] * tm, romuVari[1] * tm, romuVari[2] * tm], 30);
    }
    // soot and crushed dust stay on the ground around the footprint
    for (let i = 0; i < Math.round(clamp((rx + rz) / 3, 8, 24)); i++) {
      const a = R() * 6.283;
      this.noki.lisaa(cx + Math.cos(a) * (rx + R() * 4), cz + Math.sin(a) * (rz + R() * 4), 7 + R() * 9);
    }
    for (let i = 0; i < (this.yo ? 160 : 50); i++) {
      this.tuli.lisaa({ x: cx + (R() - 0.5) * rx * 1.6, y: 1 + R() * h * 0.6, z: cz + (R() - 0.5) * rz * 1.6, vx: (R() - 0.5) * 8, vy: 2 + R() * 8, vz: (R() - 0.5) * 8, vastus: 0.5, nousu: -2,
        elin: 1.5 + R() * 2.5, k0: 0.16, k1: 0.05, a: 1, hav: 0.5, c0: [1, 0.75, 0.35], c1: [1, 0.28, 0.05], tuuli: 1.4 });
    }
    this.tarisee = Math.min(3, this.tarisee + 1.6);
  }

  /** Second wave, when the building hits the ground: low dust front rolling far out along the streets. */
  polyaalto(talo, vari) {
    const b = talo.bbox;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const rx = (b.x1 - b.x0) / 2, rz = (b.z1 - b.z0) / 2;
    const c = [vari[0] * 0.45 + 0.06, vari[1] * 0.44 + 0.058, vari[2] * 0.42 + 0.055];
    const n = Math.round(clamp((rx + rz) * 2, 36, 120));
    for (let i = 0; i < n; i++) {
      const a = (i + R()) / n * 6.283, nop = 13 + R() * 8;
      this.savu.lisaa({ x: cx + Math.cos(a) * rx, y: 0.6 + R(), z: cz + Math.sin(a) * rz, vx: Math.cos(a) * nop, vy: 0.2, vz: Math.sin(a) * nop, vastus: 0.62, nousu: 0.06,
        elin: 8 + R() * 6, k0: 1.6, k1: 5 + R() * 5, a: 0.22, hav: 0.3, c0: [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85], c1: c, maa: true, tuuli: 0.6 });
      if (i % 9 === 0) this.pilvet.lisaa({ x: cx + Math.cos(a) * rx, y: 1, z: cz + Math.sin(a) * rz, vx: Math.cos(a) * nop * 0.8, vy: 0.3, vz: Math.sin(a) * nop * 0.8, vastus: 0.75, nousu: 0.05,
        elin: 6 + R() * 4, k0: 1.2, k1: 3 + R() * 2, a: 0.4, hav: 0.3, litea: 0.55, c0: c, c1: c, maa: true });
    }
    const rengas = this.renkaat.reduce((p, q) => (q.t / q.kesto > p.t / p.kesto ? q : p));
    Object.assign(rengas, { t: 0, kesto: 2.2, R: 34 }); rengas.m.position.set(cx, 0.3, cz); rengas.m.visible = true;
    this.tarisee = Math.min(3, this.tarisee + 0.7);
  }

  // ---------------------------------------------------------------- per frame
  paivita(dt, kamera) {
    this.iskut?.paivita(dt);
    this.tulimassa.paivita(dt);
    this.aurinkoView.copy(this.aurinkoMaailma).transformDirection(kamera.matrixWorldInverse);
    const taso = typeof window !== 'undefined' ? window.PELTOSAARI?.laatu?.taso ?? 0 : 0;
    this.savu.karsi = taso >= 3 ? 0.6 : taso >= 2 ? 0.45 : 0;
    this.savu.raja = this.savu.max * (taso >= 2 ? 0.3 : 0.55);
    // ejecta emitters
    for (let i = this.lennot.length - 1; i >= 0; i--) {
      const e = this.lennot[i];
      e.ika += dt;
      if (e.ika > e.elin) { this.lennot.splice(i, 1); continue; }
      const d = Math.exp(-(e.vastus ?? 1.6) * dt);
      e.vx *= d; e.vy = e.vy * d - 9.8 * dt; e.vz *= d;
      const px = e.x, py = e.y, pz = e.z;
      e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      if (e.y < 0.1) { this.lennot.splice(i, 1); continue; }   // landed: the trail ends here (no dotted lines along the ground)
      // puffs are laid by distance travelled, so fast streakers leave a continuous trail, slow clods puffy spikes
      const matka = Math.hypot(e.x - px, e.y - py, e.z - pz);
      e.matka = (e.matka || 0) + matka;
      const vali = e.nopea ? 0.3 : 0.55;
      const t = e.ika / e.elin;
      // the hot head draws one continuous HDR streak a frame (the dots it used to drop every 0.3 m read as strings of
      // white beads); the segments fade fast, so the streak tapers behind the head. Sparks leave tracers some room
      if (e.kipina && (e.ika < 0.25 || e.nopea) && matka > 0.02 && this.jaljet.length < this.jMax * 0.7)
        this.jaljet.push({ ax: px, ay: py, az: pz, bx: e.x, by: e.y, bz: e.z, d: matka, t: 0, kesto: 0.09, vari: [1, 0.62, 0.28], koko: 1 });
      while (e.matka >= vali) {
        e.matka -= vali;
        const f = matka > 0 ? 1 - e.matka / matka : 1;
        const qx = px + (e.x - px) * f, qy = py + (e.y - py) * f, qz = pz + (e.z - pz) * f;
        const tum = 0.75 + R() * 0.4;
        this.savu.lisaa({
          x: qx, y: qy, z: qz, vx: e.vx * 0.08, vy: e.vy * 0.08 + 0.3, vz: e.vz * 0.08, vastus: 1.4, nousu: 0.12,
          elin: e.nopea ? 1.2 + R() * 1.2 : 3.5 + R() * 4, k0: e.koko * (0.7 + t * 0.6), k1: e.kasvu * (0.8 + t * 0.6), a: e.nopea ? 0.26 * (1 - t * 0.6) : 0.55 + R() * 0.25, hav: e.nopea ? 0.2 : 0.4,
          c0: [e.vari[0] * tum * 0.92, e.vari[1] * tum * 0.92, e.vari[2] * tum * 0.92], c1: [e.vari[0] * tum * 0.78, e.vari[1] * tum * 0.78, e.vari[2] * tum * 0.78], maa: true, tuuli: 0.7,
        });
      }
    }
    // continuous sources. Many fires at once (a burning car park, a street of houses) share one budget of flame and
    // smoke: past 10 fires each one emits less, so the frame rate holds
    let paloja = 0;
    for (const s of this.lahteet) if (s.laji === 'palo') paloja++;
    const kuorma = paloja > 10 ? Math.max(0.25, 10 / paloja) : 1;
    let ikkunoita = 0;
    for (const s of this.lahteet) if (s.laji === 'ikkunapalo') ikkunoita++;
    const kuormaI = ikkunoita > 14 ? Math.max(0.3, 14 / ikkunoita) : 1;
    for (let i = this.lahteet.length - 1; i >= 0; i--) {
      const s = this.lahteet[i];
      s.ika += dt;
      if (s.kesto && s.ika > s.kesto) { this.lahteet.splice(i, 1); continue; }
      if (s.poistettu) { this.lahteet.splice(i, 1); continue; }
      s.aj -= dt;
      const teho = s.teho ?? 1;
      if (s.laji === 'palo') {
        // every fire burns its own way (käyttäjä 17.12.: "isoja tulia, on välkkyviä, on pieniä", no two flicker alike):
        // s.voima is this fire's own strength right now; flames, embers, smoke and its light all follow it
        const L = s.luonne, t = s.ika + s.vaihe;
        let v;
        if (L === 'roihu') v = 1.15 + 0.2 * Math.sin(t * s.f1) + 0.1 * Math.sin(t * s.f2);                    // roaring: a slow heave
        else if (L === 'lepatus') {                                                                             // guttering: gusts, and now and then nearly out
          v = 0.75 + 0.5 * Math.sin(t * s.f2) * Math.sin(t * s.f1 * 1.7 + 1.3) + 0.18 * Math.sin(t * s.f3);
          if (Math.sin(t * s.f1 * 0.55) > 0.8) v *= 0.3;
        } else if (L === 'pieni') v = 0.5 + 0.08 * Math.sin(t * s.f2);                                          // small and steady
        else if (L === 'kytee') v = 0.2 + 0.08 * Math.sin(t * s.f1) + (s.leimu > 0 ? 0.6 * Math.min(1, s.leimu) : 0);   // smouldering, a tongue flaring up at times
        else v = 0.7 + 0.14 * Math.sin(t * s.f2);                                                               // crackling: sparks in bursts
        s.voima = v = clamp(v, 0.06, 1.6);
        const iso = (s.sade || 0) >= 1.4;   // a burning building: big joined flames, not lone tongues
        const te = teho * v, q = s.savy;
        const c0 = [1, 0.62 + 0.28 * q, 0.2 + 0.33 * q], c1 = [0.75 + 0.2 * q, 0.1 + 0.2 * q, 0.02 + 0.03 * q];
        {
          s.ydin = (s.ydin ?? 0) - dt;
          while (s.ydin <= 0) {   // the body of the fire: torn, turbulent flame (small fires are all body, big ones get tongues on top)
            s.ydin += (L === 'roihu' ? 0.07 : iso ? 0.1 : 0.12) / Math.max(0.35, v) / kuorma;
            if (L === 'kytee' && v < 0.4) continue;
            // tongues, not balls: each character has its own build (roaring = tall wide sheets, guttering = thin
            // whipping tongues, smouldering = low red licks) and the fire's own tint
            const [kl, kh, nl] = L === 'roihu' ? [1.25, 0.7, 1.15] : L === 'lepatus' ? [0.75 + R() * 0.6, 0.55, 1.5] : L === 'kytee' ? [0.7, 0.42, 0.6] : L === 'pieni' ? [0.85, 0.55, 1] : [0.9, 0.6, 1.1];
            const k = (iso ? (1.3 + te * 1.3) * (0.75 + R() * 0.5) : (0.75 + te * 0.8) * (0.7 + R() * 0.6)) * s.koko * kl;
            this.tulimassa.lisaa({ x: s.x + (R() - 0.5) * s.sade * 0.8, y: s.y + k * 0.3, z: s.z + (R() - 0.5) * s.sade * 0.8, vx: (R() - 0.5) * 0.8 + TUULI.x, vy: (2 + R() * 2 + (L === 'roihu' ? 1.2 : 0)) * nl, vz: (R() - 0.5) * 0.8 + TUULI.z, vastus: 0.9, nousu: 2.4,
              elin: ((iso ? 0.55 : 0.42) + R() * 0.5) * (L === 'lepatus' ? 0.75 : 1), k0: k, k1: k * 1.35, kuumuus: kh + 0.26 * q + R() * 0.14 + (L === 'kytee' ? s.leimu * 0.2 : 0), liekki: L === 'kytee' ? 0.65 : 0.85 + R() * 0.15, savy: q * 2 - 1 });
          }
        }
        const tiheys = L === 'kytee' ? 0.35 + v : L === 'pieni' ? 0.7 : 1;
        while (s.aj <= 0) {
          s.aj += 0.045 / Math.max(0.2, te * tiheys) / kuorma;
          const a = R() * 6.283, d = Math.sqrt(R()) * s.sade * (iso ? 0.65 : 1);
          const px = s.x + Math.cos(a) * d, pz = s.z + Math.sin(a) * d;
          // licking flame tongues: upright, flickering, cooling from yellow to deep red
          const kk = (0.8 + te * 0.9) * (0.7 + R() * 0.6) * (iso ? 1.75 : 1) * s.koko;
          if ((iso || R() < 0.35) && (L !== 'kytee' || v > 0.35 || R() < 0.15)) this.liekit.lisaa({ x: px, y: s.y + kk * 0.4, z: pz, vx: (R() - 0.5) * 0.6, vy: (iso ? 1.4 + R() * 1.6 : 1.8 + R() * 2.2) * (L === 'roihu' ? 1.35 : 1), vastus: 1.4, elin: (0.38 + R() * 0.4) * (L === 'roihu' ? 1.25 : 1), k0: kk, k1: kk * 0.35, a: iso ? 0.5 : 0.7, hav: 0.3,
            c0, c1, tuuli: 0.9, kierto: (R() - 0.5) * 0.35, kv: (R() - 0.5) * 1.2 });
          // embers drifting up; a smouldering heap is mostly a bed of glowing coals
          if (R() < (this.yo ? 0.5 : 0.22) * (L === 'roihu' ? 1.6 : 1)) this.tuli.lisaa({ x: px, y: s.y + 0.6, z: pz, vx: (R() - 0.5) * 1.6, vy: 2.5 + R() * 3, vz: (R() - 0.5) * 1.6, vastus: 0.35, nousu: 0.4,
            elin: 1.6 + R() * 2.2, k0: 0.11, k1: 0.05, a: 1, hav: 0.5, c0: [1, 0.75, 0.35], c1: [1, 0.28, 0.05], tuuli: 1.8 });
          if (L === 'kytee') this.tuli.lisaa({ x: px, y: s.y + 0.15 + R() * 0.3, z: pz, vy: 0.05, vastus: 2, nousu: 0, elin: 1.2 + R() * 1.6, k0: 0.16 + R() * 0.2, k1: 0.1, a: 0.5 + 0.5 * R(), hav: 0.4, c0: [1, 0.36, 0.08], c1: [0.7, 0.1, 0.02], tuuli: 0 });
          // smoke: sooty fires pour it out black, clean ones burn it off, a smouldering one is all grey smoke
          const savua = L === 'kytee' ? 0.8 : 0.5 - 0.3 * q, harmaa = L === 'kytee' ? 0.2 : 0.06 + 0.1 * q;
          if (R() < savua) this.savu.lisaa({ x: px, y: s.y + 1.4 + kk * 0.5, z: pz, vy: 2.4 + R() * 1.6, vastus: 0.15, nousu: 0.3, elin: 11 + R() * 8, k0: 1.3 + te, k1: 6 + te * 6, a: 0.45 + R() * 0.3, hav: 0.45, c0: [harmaa, harmaa * 0.93, harmaa * 0.85], c1: [0.3, 0.29, 0.28], tuuli: 1.4, katto: (s.katto ??= 50 + R() * 25) * 0.8 });
          if (R() < 0.025 * te) this.pilvet.lisaa({ x: px, y: s.y + 2.5, z: pz, vy: 2.6 + R(), vastus: 0.15, nousu: 0.25, elin: 9 + R() * 5, k0: 1 + te, k1: 3.5 + te * 3, a: 0.55 + R() * 0.3, hav: 0.5, c0: [0.06, 0.055, 0.05], c1: [0.22, 0.21, 0.2] });
        }
        if (L === 'kytee') {   // now and then a tongue finds air
          if (s.leimu > 0) s.leimu -= dt * 0.7; else if (R() < dt * 0.22) s.leimu = 1.2 + R();
        }
        if (L === 'kipina') {  // a crack and a shower of sparks
          s.rasahdus = (s.rasahdus ?? R() * 2) - dt;
          if (s.rasahdus <= 0) {
            s.rasahdus = 0.35 + R() * R() * 2.4;
            const n = 8 + ((R() * 16) | 0), a0 = R() * 6.283;
            for (let k = 0; k < n; k++) {
              const a = a0 + (R() - 0.5) * 2.4, nop = 2 + R() * 6;
              this.tuli.lisaa({ x: s.x + (R() - 0.5) * s.sade * 0.6, y: s.y + 0.5 + R() * 0.8, z: s.z + (R() - 0.5) * s.sade * 0.6, vx: Math.cos(a) * nop, vy: 3 + R() * 7, vz: Math.sin(a) * nop, vastus: 0.5, nousu: -7,
                elin: 0.6 + R() * 0.9, k0: 0.07 + R() * 0.05, k1: 0.03, a: 1, hav: 0.5, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.08], tuuli: 0.6 });
            }
            this.valo(s.x, s.y + 1, s.z, 900 * teho, 0.09, 0xffc27a, false);
          }
        }
        s.pylvas = (s.pylvas ?? R()) - dt;
        if (s.pylvas <= 0 && te > 0.45 && L !== 'pieni') {   // a tall dark column that can be seen from across the map
          s.pylvas = L === 'roihu' ? 0.8 : 1.1 + R() * 0.6;
          this.savu.lisaa({ x: s.x, y: s.y + 4, z: s.z, vx: (R() - 0.5) * 0.6, vy: 4.2 + R(), vz: (R() - 0.5) * 0.6, vastus: 0.07, nousu: 0.12, elin: 24 + R() * 8, k0: 2.5, k1: 13 + te * 6, a: 0.3, hav: 0.55, c0: [0.07, 0.065, 0.06], c1: [0.33, 0.32, 0.31], tuuli: 1.3, katto: s.katto ??= 50 + R() * 25 });
        }
        // at night the fire lights its own smoke from below: a dim warm glow hanging over it, pulsing with the fire
        if (this.yo && L !== 'kytee') {
          s.hehkuAj = (s.hehkuAj ?? R() * 0.2) - dt;
          if (s.hehkuAj <= 0) {
            s.hehkuAj = 0.16 / kuorma;
            const kk = (2.6 + (s.sade || 1) * 2.2) * (0.8 + R() * 0.5) * s.koko;
            this.tuli.lisaa({ x: s.x + (R() - 0.5) * s.sade, y: s.y + 1.5 + R() * 2.5 + kk * 0.3, z: s.z + (R() - 0.5) * s.sade, vy: 1.2, vastus: 0.5, elin: 0.7 + R() * 0.4, k0: kk, k1: kk * 1.4,
              a: 0.04 * Math.min(1.2, te), hav: 0.3, c0: [0.95, 0.32 + 0.14 * q, 0.07], c1: [0.6, 0.14, 0.03], tuuli: 0.8 });
          }
        }
        // its own light: the steady fire lights (_paivitaPaloValot) follow s.voima, so every fire breathes in its own rhythm
      } else if (s.laji === 'ikkunapalo') {
        // a window: tongues pour out over the sill and curl up the facade, soot streams up the wall above it.
        // It grows in over a few seconds and gusts in its own rhythm (one window roars while the next only licks)
        s.kasvu = Math.min(1, s.kasvu + dt * 0.35);
        const t = s.ika + s.vaihe;
        const v = s.kasvu * clamp(0.7 + 0.35 * Math.sin(t * s.f1) + 0.2 * Math.sin(t * s.f2 + 1.7), 0.15, 1.25) * (s.sammuu ? Math.max(0, 1 - (s.ika - s.sammuu) / 4) : 1);
        s.voima = v;
        if (s.sammuu && v <= 0) { s.poistettu = true; this.lahteet.splice(i, 1); continue; }
        const te = teho * v, q = s.savy, sx = -s.nz, sz = s.nx;
        while (s.aj <= 0) {
          s.aj += 0.055 / Math.max(0.2, te) / kuormaI;
          const sv = (R() - 0.5) * 1.2, nuolee = R() < 0.35, ulos = nuolee ? 0.5 + R() * 0.6 : 2 + R() * 2.6 * te, k = (0.9 + te * 1.2) * (0.7 + R() * 0.6);
          // most tongues are thrown out over the sill and bend upwards; some lick straight up the wall above the window
          this.tulimassa.lisaa({ x: s.x + sx * sv + s.nx * (nuolee ? 0.5 : 0.35), y: s.y + (nuolee ? 0.9 : -0.5 + R() * 0.7), z: s.z + sz * sv + s.nz * (nuolee ? 0.5 : 0.35),
            vx: s.nx * ulos + TUULI.x * 0.5, vy: nuolee ? 3 + R() * 2.5 : 1.2 + R() * 1.6 * te, vz: s.nz * ulos + TUULI.z * 0.5,
            vastus: 1.5, nousu: 4.6, elin: 0.5 + R() * 0.5, k0: k, k1: k * 1.45, kuumuus: 0.52 + 0.25 * q + R() * 0.15, liekki: 0.9, savy: q * 2 - 1 });
          if (R() < 0.55) this.savu.lisaa({ x: s.x + s.nx * (0.6 + R() * 0.6) + sx * sv, y: s.y + 0.8 + R() * 0.6, z: s.z + s.nz * (0.6 + R() * 0.6) + sz * sv, vx: s.nx * 0.7, vy: 2.6 + R() * 1.4, vz: s.nz * 0.7, vastus: 0.3, nousu: 0.35,
            elin: 6 + R() * 5, k0: 0.9, k1: 4.5 + te * 3, a: 0.5 + R() * 0.25, hav: 0.4, c0: [0.045, 0.04, 0.035], c1: [0.2, 0.19, 0.18], tuuli: 1.1, katto: 40 });
          if (this.yo && R() < 0.3) this.tuli.lisaa({ x: s.x + s.nx * 1.5, y: s.y + 2 + R() * 2, z: s.z + s.nz * 1.5, vy: 1, vastus: 0.5, elin: 0.8, k0: 3 + te * 2, k1: 5 + te * 2, a: 0.035 * te, hav: 0.3, c0: [0.95, 0.34, 0.08], c1: [0.6, 0.14, 0.03], tuuli: 0.8 });   // the window lights the smoke above it
          if (R() < (this.yo ? 0.35 : 0.15)) this.tuli.lisaa({ x: s.x + s.nx * 0.6, y: s.y + 0.3, z: s.z + s.nz * 0.6, vx: s.nx * 1.5 + (R() - 0.5), vy: 2.5 + R() * 3, vz: s.nz * 1.5 + (R() - 0.5), vastus: 0.35, nousu: 0.4,
            elin: 1.4 + R() * 1.8, k0: 0.1, k1: 0.04, a: 1, hav: 0.5, c0: [1, 0.75, 0.35], c1: [1, 0.28, 0.05], tuuli: 1.6 });
        }
      } else if (s.laji === 'kytee') {
        while (s.aj <= 0) {
          s.aj += 0.35;
          this.savu.lisaa({ x: s.x + (R() - 0.5) * s.sade, y: s.y, z: s.z + (R() - 0.5) * s.sade, vy: 1.4, vastus: 0.2, nousu: 0.2, elin: 9, k0: 1, k1: 4.5, a: 0.5, hav: 0.4, c0: [0.25, 0.24, 0.23], c1: [0.45, 0.44, 0.43], tuuli: 1.5 });
        }
      } else if (s.laji === 'savuverho') {
        const tehoNyt = s.ika < (s.kesto || 20) - 7 ? 1 : 0;
        while (tehoNyt && s.aj <= 0) {
          s.aj += 0.14;
          const a = R() * 6.283, d = R() * 1.5;
          this.savu.lisaa({ x: s.x + Math.cos(a) * d, y: 0.6, z: s.z + Math.sin(a) * d, vx: Math.cos(a) * 2.6, vy: 0.6 + R() * 0.8, vz: Math.sin(a) * 2.6, vastus: 0.35, nousu: 0.05,
            elin: 12 + R() * 6, k0: 1.5, k1: 6.5 + R() * 3, a: 0.92, hav: 0.55, c0: [0.92, 0.92, 0.9], c1: [0.86, 0.87, 0.86], maa: true, tuuli: 0.5 });
        }
        if (!tehoNyt) s.aj = 1;
      }
    }
    this.savu.paivita(dt);
    this.tuli.paivita(dt);
    this.pilvet.paivita(dt);
    this.liekit.paivita(dt);
    for (const k of this.kuoret) {
      if (k.t >= k.kesto) { k.m.visible = false; continue; }
      k.t += dt;
      const u = Math.min(1, k.t / k.kesto), e = 1 - Math.pow(1 - u, 3);
      k.m.scale.setScalar(0.6 + k.R * e); k.m.scale.y *= k.litea ?? 0.7;
      k.m.material.uniforms.uA.value = (this.yo ? 0.7 : 1.6) * (1 - u) * (1 - u);   // against a night sky the additive shell read as a glass dome
    }
    for (const r of this.renkaat) {
      if (r.t >= r.kesto) { r.m.visible = false; continue; }
      r.t += dt;
      const u = Math.min(1, r.t / r.kesto), e = 1 - Math.pow(1 - u, 2.5);
      r.m.scale.set((0.5 + r.R * e) * (r.sx ?? 1), 1, (0.5 + r.R * e) * (r.sz ?? 1));
      r.m.material.opacity = 0.6 * (1 - u) * (1 - u * 0.5);
      r.m.material.color.setHex(0xb9ab94).multiplyScalar(this.yo ? 0.3 : 1);   // unlit: at night it stood out as a pale fog ring
    }
    for (const lista of [this.aallot, this.salamat]) for (let i = lista.length - 1; i >= 0; i--) { lista[i].t += dt; if (lista[i].t >= lista[i].kesto) lista.splice(i, 1); }
    // debris
    const M = this._m, q = this._q, sv = this._s, v = this._v, col = new THREE.Color();
    let n = 0;
    for (let i = this.romut.length - 1; i >= 0; i--) {
      const r = this.romut[i];
      r.ika += dt;
      if (r.ika > r.elin) { this.romut.splice(i, 1); continue; }
      if (!r.lepo) {
        const px = r.x, py = r.y, pz = r.z;
        r.vy -= 9.8 * dt;
        r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
        r.rx += r.wx * dt; r.ry += r.wz * dt;
        if (r.hehku) {   // a red-hot piece flying fast trails a short streak of sparks (at night they were only dots)
          const h = r.hehku * Math.exp(-r.ika * r.jaahtyy);
          if (h > 0.3 && r.vx * r.vx + r.vy * r.vy + r.vz * r.vz > 36 && this.jaljet.length < this.jMax * 0.7)
            this.jaljet.push({ ax: px, ay: py, az: pz, bx: r.x, by: r.y, bz: r.z, d: Math.hypot(r.x - px, r.y - py, r.z - pz), t: 0, kesto: 0.12, vari: [1, 0.3 + 0.25 * h, 0.06 + 0.06 * h], koko: 1 });
        }
        const pohja = r.koko * Math.min(0.35, r.sy * 0.6 + 0.05);
        if (r.y < pohja) {
          r.y = pohja; r.vy *= -0.3; r.vx *= 0.5; r.vz *= 0.5; r.wx *= 0.5; r.wz *= 0.5;
          if (Math.abs(r.vy) < 1) { r.lepo = true; r.vy = 0; if (r.sy < 0.3) r.rx = Math.round(r.rx / Math.PI) * Math.PI; }   // plates and splinters come to rest flat
        }
      }
    }
    for (const r of this.romut) {
      const vaj = r.ika > r.elin - 3 ? (r.elin - r.ika) / 3 * r.koko * 0.6 : 0;
      v.set(r.x, r.y - vaj, r.z);
      q.setFromEuler(this._e.set(r.rx, r.ry, 0));
      sv.set(r.koko * r.sx, r.koko * r.sy, r.koko * r.sz);
      M.compose(v, q, sv);
      this.romu.setMatrixAt(n, M);
      this.romu.setColorAt(n, col.setRGB(r.vari[0], r.vari[1], r.vari[2]));
      this.aRomuHehku.array[n] = r.hehku ? r.hehku * Math.exp(-r.ika * r.jaahtyy) : 0; this.aRomuMetalli.array[n] = r.metalli || 0;
      n++;
    }
    this.romu.count = n;
    this.romu.instanceMatrix.needsUpdate = true;
    if (this.romu.instanceColor) this.romu.instanceColor.needsUpdate = true;
    for (const a of [this.aRomuHehku, this.aRomuMetalli]) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; }
    // tracers
    for (let i = this.jaljet.length - 1; i >= 0; i--) {
      const t = this.jaljet[i];
      t.t += dt;
      if (t.t > t.kesto) this.jaljet.splice(i, 1);
    }
    const leveys = this.yo ? 0.11 : 0.07, hehku = this.yo ? 4 : 1.8, kipLev = this.yo ? 0.08 : 0.05;
    let j = 0;
    for (const t of this.jaljet) {
      const u = clamp(t.t / t.kesto, 0, 1);
      // a spark streak segment shows whole and fades out (additive, so dimming is fading); a tracer slides along its path
      const u0 = t.koko ? 0 : Math.max(0, u - Math.min(9, t.d * 0.55) / (t.d || 1)), u1 = t.koko ? 1 : u;
      const um = (u1 + u0) / 2, pit = (u1 - u0) * t.d;
      if (pit < 0.05) continue;
      v.set(t.bx - t.ax, t.by - t.ay, t.bz - t.az).normalize();
      q.setFromUnitVectors(Z_AKSELI, v);
      v.set(t.ax + (t.bx - t.ax) * um, t.ay + (t.by - t.ay) * um, t.az + (t.bz - t.az) * um);
      const w = t.koko ? kipLev * (1 - 0.5 * u) : leveys, f = t.koko ? hehku * (1 - u) * (1 - u) : hehku;
      M.compose(v, q, sv.set(w, w, pit));
      this.jViivat.setMatrixAt(j, M);
      this.jViivat.setColorAt(j, col.setRGB(t.vari[0] * f, t.vari[1] * f, t.vari[2] * f));
      j++;
    }
    this.jViivat.count = j;
    this.jViivat.instanceMatrix.needsUpdate = true;
    if (this.jViivat.instanceColor) this.jViivat.instanceColor.needsUpdate = true;
    // lights
    this.valotHiipuvat(dt);
    this._paivitaPaloValot(dt, kamera);
    this._savunPalot(dt, kamera);
    this.tarisee = Math.max(0, this.tarisee - dt * 2.2);
  }
}
