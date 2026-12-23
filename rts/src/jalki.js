// Post-processing: shock-wave screen distortion, explosion flash, bloom (fireballs and fires glow),
// tilt-shift (blur grows towards the top and bottom of the screen, like the reference footage), tone mapping,
// film look (käyttäjä 17.12.: "vähän joku teema, niinku filsu … enkä oikeastaan mitään kauhean vahvaa, mutta nyt tuo
// näyttää aivan liian palikka Minecraft Roblox meiningiltä"): creases of the geometry get a thin light or dark line from
// the depth buffer (boxes read as built things, not blocks), greens go olive, a film curve with cool lifted blacks and
// warm highlights, a little vignette and grain.
import * as THREE from 'three';
import { N8AOPass } from 'n8ao';   // N8AO (CC0, github.com/N8python/n8ao): ambient occlusion, see vendor/LAHTEET.md

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const FS_KIRKAS = /* glsl */`
uniform sampler2D tKuva; uniform float uKynnys; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tKuva, vUv).rgb;
  // explosion point lights right next to a wall can overflow half floats (Inf -> NaN blocks after the blur)
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  c = min(c, vec3(48.0));
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uKynnys, uKynnys * 1.8, l), 1.0);
}`;
const FS_SUMEA = /* glsl */`
uniform sampler2D tKuva; uniform vec2 uSuunta; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tKuva, vUv).rgb * 0.2270;
  c += (texture2D(tKuva, vUv + uSuunta * 1.3846).rgb + texture2D(tKuva, vUv - uSuunta * 1.3846).rgb) * 0.3162;
  c += (texture2D(tKuva, vUv + uSuunta * 3.2308).rgb + texture2D(tKuva, vUv - uSuunta * 3.2308).rgb) * 0.0703;
  gl_FragColor = vec4(c, 1.0);
}`;
const FS = /* glsl */`
uniform sampler2D tKuva; uniform sampler2D tHehku; uniform vec2 uKoko; uniform float uTilt; uniform float uAika;
uniform float uFilmi; uniform vec2 uPyyhkaisy;
uniform sampler2D tSyvyys; uniform float uAukko; uniform float uFokus; uniform float uValotus; uniform int uSavy;   // photo mode
uniform sampler2D tZ; uniform vec3 uZ; uniform float uKolo; uniform float uPienet;   // scene depth, (1/near, 1/near - 1/far, radians per pixel), crease strength
uniform sampler2D tLapi; uniform float uLapi;   // N8AO's target of see-through things that write no depth (smoke, dust): alpha = how much covers the pixel
float kaanteisZ(vec2 p){ return uZ.x - texture2D(tZ, p).r * uZ.y; }   // 1 / view distance: linear across the screen on any flat surface
/** Change of slope across the pixel along one screen axis (0 on flat surfaces): > 0 a ridge towards the camera, < 0 a valley. */
float taite(vec2 p, vec2 askel, float keski, float pikselit){
  float a = kaanteisZ(p - askel), b = kaanteisZ(p + askel);
  float ero = max(abs(a - keski), abs(b - keski)) / keski;                      // relative depth step to a neighbour
  float pinta = 1.0 - smoothstep(0.004 * pikselit, 0.012 * pikselit, ero);      // 0 at a silhouette: no outlines
  return -(a + b - 2.0 * keski) / (keski * uZ.z * pikselit) * pinta;
}
/** 1 when the surface stops being one flat face (a crease or a silhouette) within matka pixels of p along s. */
float katko(vec2 p, vec2 s, float keski, float matka){
  float m = kaanteisZ(p + s * 0.5), e = kaanteisZ(p + s);
  float reuna = smoothstep(0.004 * matka, 0.012 * matka, max(abs(m - keski), abs(e - keski)) / keski);
  float mutka = abs(keski + e - 2.0 * m) / (keski * uZ.z * matka * 0.5);
  return max(reuna, smoothstep(0.3, 0.7, mutka));
}
uniform vec4 uAallot[8]; uniform float uAaltoSiemen[8]; uniform int uAaltoja; uniform float uSalama; uniform float uHehku;
varying vec2 vUv;
const vec2 D[12] = vec2[12](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
  vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
void main(){
  // shock waves bend the image around an expanding ring
  vec2 uv = vUv;
  float aspekti = uKoko.x / uKoko.y;
  for (int i = 0; i < 8; i++) {
    if (i >= uAaltoja) break;
    vec4 a = uAallot[i];
    vec2 d = (vUv - a.xy) * vec2(aspekti, 1.0);
    float r = length(d);
    float kulma = atan(d.y, d.x), sd = uAaltoSiemen[i];
    float muoto = 1.0 + 0.13 * sin(kulma * 5.0 + sd) + 0.07 * sin(kulma * 11.0 + sd * 2.3) + 0.04 * sin(kulma * 23.0 + sd * 0.7);
    float sade = a.z * muoto;
    float w = sade * 0.26 + 0.004;
    float voima = a.w * (0.55 + 0.45 * sin(kulma * 3.0 + sd * 1.9));
    float rengas = smoothstep(sade - w, sade, r) * (1.0 - smoothstep(sade, sade + w * 0.5, r));
    uv -= (d / max(r, 1e-4)) / vec2(aspekti, 1.0) * rengas * voima;
  }
  float m = smoothstep(0.1, 0.48, abs(vUv.y - 0.52)) * uTilt;
  vec3 c = texture2D(tKuva, uv).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(1.0, 0.85, 0.6);
  c = min(c, vec3(48.0));
  if (m > 0.01) {
    vec3 s = c; float rr = m * 7.0;
    for (int i = 0; i < 12; i++) s += texture2D(tKuva, uv + D[i] * rr / uKoko).rgb;
    c = s / 13.0;
  }
  if (uAukko > 0.0) {   // depth of field: blur grows with the distance from the focus plane
    float d = texture2D(tSyvyys, uv).r;
    float rr = clamp(abs(d - uFokus) / max(d, 1.0) * uAukko, 0.0, 1.0) * uKoko.y * 0.016;
    if (rr > 0.6) {
      vec3 s = c; float w = 1.0;
      for (int i = 0; i < 12; i++) for (int j = 0; j < 3; j++) {
        vec2 o = uv + D[i] * rr * (1.0 - 0.3 * float(j)) / uKoko;
        float dd = texture2D(tSyvyys, o).r;
        // a sharp object in front of this pixel must not bleed into the blur behind it
        float k = dd < d ? clamp(abs(dd - uFokus) / max(dd, 1.0) * uAukko, 0.0, 1.0) + 0.04 : 1.0;
        s += min(texture2D(tKuva, o).rgb, vec3(48.0)) * k; w += k;
      }
      c = s / w;
    }
  }
  if (abs(uPyyhkaisy.x) + abs(uPyyhkaisy.y) > 0.001) {   // whip-pan smear (cinema mode)
    vec3 s = c;
    for (int i = 1; i <= 6; i++) { vec2 o = uPyyhkaisy * (float(i) / 6.0); s += texture2D(tKuva, uv + o).rgb + texture2D(tKuva, uv - o).rgb; }
    c = min(s / 13.0, vec3(48.0));
  }
  if (uKolo > 0.0) {   // creases: lit edges on corners and roof lines, shade in the inner corners
    float keski = kaanteisZ(uv);
    if (keski > uZ.x - uZ.y * 0.9999) {   // not the sky
      // whole-pixel steps only: the depth texture is read unfiltered, and a half-pixel step lands between two texels.
      // A real corner bends the same way at one and at three pixels; a kerb or a path edge (a step of a few centimetres)
      // cancels out at three, so it gets no line and the ground does not look inked.
      vec2 px = 1.0 / uKoko;
      float t1 = taite(uv, vec2(px.x, 0.0), keski, 1.0) + taite(uv, vec2(0.0, px.y), keski, 1.0);
      float t3 = taite(uv, vec2(3.0 * px.x, 0.0), keski, 3.0) + taite(uv, vec2(0.0, 3.0 * px.y), keski, 3.0);
      float t = t1 * t3 > 0.0 ? sign(t1) * min(abs(t1), abs(t3) * 1.6) : 0.0;
      // smoke and dust write no depth, so the lines of whatever is behind them were drawn on top of the cloud (rubble
      // outlines and window frames like pencil through a film): a line fades under the cloud that covers it
      if (abs(t) > 0.4 && uLapi > 0.0) t *= 1.0 - smoothstep(0.08, 0.5, texture2D(tLapi, uv).a);
      // only things of building size get lines: where the surface breaks on both sides within 1.6 m (flying debris,
      // rubble chunks, poles, people, crown facets) the line fades, or close-ups look drawn
      if (abs(t) > 0.4 && uPienet > 0.0) {
        float L = 2.0 * floor(clamp(1.6 * keski / uZ.z, 4.0, 40.0) * 0.5 + 0.5);   // 1.6 m in whole, even pixels
        vec2 sx = vec2(L * px.x, 0.0), sy = vec2(0.0, L * px.y);
        float pieni = max(katko(uv, -sx, keski, L) * katko(uv, sx, keski, L), katko(uv, -sy, keski, L) * katko(uv, sy, keski, L));
        t *= 1.0 - pieni * uPienet;
      }
      float haipyy = 1.0 - smoothstep(0.0012, 0.0004, keski);   // fades out beyond about 1.5 km
      c *= 1.0 + (smoothstep(0.4, 1.6, t) * 0.34 - smoothstep(0.4, 1.6, -t) * 0.42) * uKolo * haipyy;
    }
  }
  vec3 hehku = texture2D(tHehku, uv).rgb;
  if (any(isnan(hehku)) || any(isinf(hehku))) hehku = vec3(0.0);
  c += hehku * uHehku;
  c = c * (1.0 + uSalama * 1.5) + vec3(1.0, 0.8, 0.52) * uSalama * 0.16;   // brightens what is there and warms it, a thin veil instead of a white wash
  c *= uValotus;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 g = gl_FragColor.rgb;
  // gritty grade (reference boards: cold, desaturated, red accents): grey down everything except strong reds/oranges
  // (fire, tracers, flashes), more contrast, teal shadows, slightly crushed blacks
  float l = dot(g, vec3(0.299, 0.587, 0.114));
  float punainen = clamp((g.r - max(g.g, g.b)) * 2.5, 0.0, 1.0);
  // bright warm pixels (fireball cores, muzzle flashes, burning windows) keep their colour too: ACES already pushes
  // them toward white, the grey-down made explosions look like white blobs
  float kuuma = clamp((g.r - g.b) / max(g.r, 0.05) * 2.0 - max(g.g - g.r, 0.0) * 6.0, 0.0, 1.0) * smoothstep(0.55, 0.9, l);
  // greens towards olive and a little down: lawn and crowns in plain green are what looks like plastic
  float vihrea = clamp((g.g - max(g.r, g.b)) * 5.0, 0.0, 1.0);
  g = mix(g, vec3(l) * vec3(1.04, 1.0, 0.82), vihrea * 0.5) * (1.0 - vihrea * 0.1);
  g = mix(vec3(l), g, mix(0.64, 1.0, max(punainen, kuuma)));
  // film curve: firmer mid contrast with a soft toe, shadows cool and highlights warm, blacks lifted a touch (matte)
  g = (g - 0.5) * 1.1 + 0.5;
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.22);
  g *= mix(vec3(0.85, 0.95, 1.06), vec3(1.05, 1.0, 0.93), smoothstep(0.12, 0.8, l));
  g = max(g, 0.0) * 0.972 + vec3(0.014, 0.018, 0.024);
  vec2 q = vUv - 0.5;
  g *= 1.0 - dot(q, q) * (0.16 + uFilmi * 0.2);   // darker corners, no blur
  float n = fract(sin(dot(vUv * uKoko + uAika, vec2(12.9898, 78.233))) * 43758.5453);
  g += (n - 0.5) * (0.022 + uFilmi * 0.026) * (1.25 - l);   // film grain, more in the shadows
  if (uSavy == 1) g *= vec3(1.1, 1.0, 0.84);
  else if (uSavy == 2) g *= vec3(0.86, 0.98, 1.14);
  else if (uSavy == 3) g = vec3((dot(g, vec3(0.299, 0.587, 0.114)) - 0.45) * 1.2 + 0.45);
  gl_FragColor = vec4(g, 1.0);
}`;

export class Jalki {
  constructor(renderer) {
    this.r = renderer;
    this.aoPaalla = true;  // ambient occlusion (O toggles)
    this.ao = null;
    this.paalla = false;   // tilt-shift off by default (käyttäjä: "en tykkää tos vignette blurrista reunoissa"); T toggles
    const k = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(k.x, k.y, { type: THREE.HalfFloatType, samples: 4 });
    const pk = (n) => new THREE.WebGLRenderTarget(Math.max(1, k.x >> n), Math.max(1, k.y >> n), { type: THREE.HalfFloatType });
    this.hA = pk(2); this.hB = pk(2);
    const pass = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
    this.kirkas = pass(FS_KIRKAS, { tKuva: { value: this.rt.texture }, uKynnys: { value: 1.7 } });   // only fire/flashes glow, not sunlit roofs
    this.sumea = pass(FS_SUMEA, { tKuva: { value: null }, uSuunta: { value: new THREE.Vector2() } });
    this.mat = pass(FS, {
      tKuva: { value: this.rt.texture }, tHehku: { value: this.hA.texture }, uKoko: { value: k.clone() }, uTilt: { value: 1 }, uAika: { value: 0 },
      uAallot: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uAaltoSiemen: { value: new Array(8).fill(0) }, uAaltoja: { value: 0 }, uSalama: { value: 0 }, uHehku: { value: 0.65 },
      uFilmi: { value: 0 }, uPyyhkaisy: { value: new THREE.Vector2() },
      tSyvyys: { value: null }, uAukko: { value: 0 }, uFokus: { value: 50 }, uValotus: { value: 1 }, uSavy: { value: 0 },
      tZ: { value: null }, uZ: { value: new THREE.Vector3(1, 1, 0.001) }, uKolo: { value: 0 }, uPienet: { value: 1 },
      tLapi: { value: null }, uLapi: { value: 0 },
    });
    this.mat.toneMapped = true;
    this.filmi = false;                              // cinema grain + vignette
    this.kolo = 1;                                   // crease lines (0 = off)
    this.pienet = 1;                                 // 1 = no lines on small things (debris, rubble, poles)
    this.lapi = 1;                                   // 1 = smoke and dust cover the lines behind them (0 = the old look, for A/B)
    this.pyyhkaisy = this.mat.uniforms.uPyyhkaisy.value;
    this.kuva = null;                                // photo mode: {aukko, fokus, valotus, savy}
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.sc = new THREE.Scene(); this.sc.add(this.quad);
    this.kam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._v = new THREE.Vector3(); this._o = new THREE.Vector3();
  }
  koko() {
    const k = this.r.getDrawingBufferSize(new THREE.Vector2());
    this.rt.setSize(k.x, k.y);
    this.hA.setSize(Math.max(1, k.x >> 2), Math.max(1, k.y >> 2)); this.hB.setSize(Math.max(1, k.x >> 2), Math.max(1, k.y >> 2));
    this.mat.uniforms.uKoko.value.copy(k);
    if (this.ao) this.ao.setSize(k.x, k.y);
  }
  _luoAO(scene, kamera) {
    try {
      const k = this.r.getDrawingBufferSize(new THREE.Vector2());
      const ao = new N8AOPass(scene, kamera, k.x, k.y);
      const c = ao.configuration;
      ao.autosetGamma = false;
      c.gammaCorrection = false;        // stays linear HDR: the final pass tone-maps
      c.halfRes = true;                 // AO at half resolution, depth-aware upsampling (cheap enough for the RTS view)
      c.aoSamples = 16; c.denoiseSamples = 8; c.denoiseRadius = 12;
      c.aoRadius = 6.0;                 // metres: contact shadows at wall bases, between blocks, under cars and trees
      c.distanceFalloff = 1.2;
      c.intensity = 4.0;
      c.color = new THREE.Color(0.03, 0.035, 0.045);   // slightly cold occlusion (reference boards: cold shadows)
      ao.beautyRenderTarget.samples = 4;                // keep MSAA like the plain path
      // dirt streaks are painted on the wall: they must not count as a cloud in front of it (lines and AO stay)
      scene.traverse((o) => { if (o.isMesh && [].concat(o.material).some((m) => m?.name === 'Kit_Hionta_lika')) o.userData.treatAsOpaque = true; });
      this.ao = ao;
    } catch (e) { console.error('N8AO ei käynnistynyt:', e); this._aoVirhe = true; }
  }
  /** View distance of the opaque geometry (only photo mode needs it, so the normal path stays as it was). */
  _syvyys(scene, kamera) {
    const k = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (!this.rtS) {
      this.rtS = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.matS = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'varying float vD;\n#include <common>\n#include <skinning_pars_vertex>\nvoid main(){\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\nvD = -mvPosition.z; }',
        fragmentShader: 'varying float vD; void main(){ gl_FragColor = vec4(min(vD, 5000.0), 0.0, 0.0, 1.0); }',
      });
    }
    if (this.rtS.width !== k.x || this.rtS.height !== k.y) this.rtS.setSize(k.x, k.y);
    const piilossa = [];
    scene.traverse((o) => { if (o.visible && o.material && (o.isSprite || o.isPoints || o.isLine || [].concat(o.material).some((m) => m.transparent))) { o.visible = false; piilossa.push(o); } });
    const tausta = scene.background, vanha = this.r.getClearColor(new THREE.Color()), alfa = this.r.getClearAlpha();
    scene.background = null; scene.overrideMaterial = this.matS;
    this.r.setRenderTarget(this.rtS); this.r.setClearColor(new THREE.Color(5000, 0, 0), 1); this.r.clear(); this.r.render(scene, kamera);
    this.r.setClearColor(vanha, alfa); scene.overrideMaterial = null; scene.background = tausta;
    for (const o of piilossa) o.visible = true;
    return this.rtS.texture;
  }
  _ajaa(mat, kohde) { this.quad.material = mat; this.r.setRenderTarget(kohde); this.r.render(this.sc, this.kam); }

  /** ef: effects (aallot = shock waves, salamat = flashes) are projected to the screen here. */
  piirra(scene, kamera, aika, ef = null) {
    const u = this.mat.uniforms;
    u.uTilt.value = this.paalla ? 1 : 0;
    u.uFilmi.value = this.filmi ? 1 : 0;
    const k = this.kuva;
    u.uAukko.value = k ? k.aukko : 0; u.uFokus.value = k ? k.fokus : 50; u.uValotus.value = k ? k.valotus : 1; u.uSavy.value = k ? k.savy : 0;
    if (k && k.aukko > 0) u.tSyvyys.value = this._syvyys(scene, kamera);
    u.uAika.value = aika % 10;
    let n = 0, salama = 0;
    if (ef) {
      const asp = u.uKoko.value.x / u.uKoko.value.y;
      const oikea = this._o.setFromMatrixColumn(kamera.matrixWorld, 0);
      for (const a of ef.aallot) {
        if (n >= 8) break;
        const p = this._v.set(a.x, a.y, a.z).project(kamera);
        if (p.z > 1 || Math.abs(p.x) > 1.4 || Math.abs(p.y) > 1.4) continue;
        const sx = p.x * 0.5 + 0.5, sy = p.y * 0.5 + 0.5;
        const t = a.t / a.kesto, e = 1 - Math.pow(1 - t, 2.2);
        const q = this._v.set(a.x, a.y, a.z).addScaledVector(oikea, a.R * e).project(kamera);
        const sade = Math.abs((q.x * 0.5 + 0.5) - sx) * asp;
        u.uAallot.value[n].set(sx, sy, sade, 0.022 * a.voima * Math.pow(1 - t, 1.5));
        u.uAaltoSiemen.value[n] = a.siemen || 0;
        n++;
      }
      for (const f of ef.salamat) {
        const p = this._v.set(f.x, f.y, f.z).project(kamera);
        const ruudulla = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 ? 1 : 0.12;
        // käyttäjä 17.12.: "tone down a little bit the flashes": a far blast lights the frame less than a near one,
        // and the light falls off fast (squared) instead of staying up for the whole flash
        const et = this._v.set(f.x, f.y, f.z).distanceTo(kamera.position), lahella = 1 / (1 + Math.max(0, et - 60) / 110);
        const k = 1 - f.t / f.kesto;
        salama += f.voima * ruudulla * lahella * k * k;
      }
    }
    u.uAaltoja.value = n;
    // many hits at once (an A-10 run) saturate softly instead of adding up to a white frame
    u.uSalama.value = (1 - Math.exp(-salama * 1.3)) * 0.6 * (this.filmi ? 0.4 : 1);   // film: flashes must not burn the frame out
    // scene -> HDR target (with ambient occlusion: N8AO renders the scene into its own target and writes scene x AO here)
    if (this.aoPaalla && !this.ao && !this._aoVirhe) this._luoAO(scene, kamera);
    if (this.aoPaalla && this.ao) {
      try { this.ao.render(this.r, this.rt, null, 0, false); }
      catch (e) { console.error('N8AO pois käytöstä:', e); this._aoVirhe = true; this.ao = null; this.aoPaalla = false; }
    }
    if (!this.aoPaalla || !this.ao) { this.r.setRenderTarget(this.rt); this.r.render(scene, kamera); }
    // creases need the scene depth, which only the ambient occlusion path keeps
    const z = this.aoPaalla && this.ao ? this.ao.beautyRenderTarget?.depthTexture : null;
    u.tZ.value = z || null; u.uKolo.value = z ? this.kolo : 0; u.uPienet.value = this.pienet;
    // N8AO already draws smoke, dust and clouds into a target of their own every frame (read again: a resize swaps it)
    const lapi = z && this.ao.configuration.transparencyAware ? this.ao.transparencyRenderTargetDWFalse : null;
    u.tLapi.value = lapi?.texture ?? null; u.uLapi.value = lapi ? this.lapi : 0;
    if (z) u.uZ.value.set(1 / kamera.near, 1 / kamera.near - 1 / kamera.far, 2 * Math.tan(kamera.fov * Math.PI / 360) / u.uKoko.value.y);
    // bloom: bright pass at 1/4 resolution, two blur iterations
    this._ajaa(this.kirkas, this.hA);
    const w = this.hA.width, h = this.hA.height;
    for (const askel of [1, 2]) {
      this.sumea.uniforms.tKuva.value = this.hA.texture; this.sumea.uniforms.uSuunta.value.set(askel / w, 0); this._ajaa(this.sumea, this.hB);
      this.sumea.uniforms.tKuva.value = this.hB.texture; this.sumea.uniforms.uSuunta.value.set(0, askel / h); this._ajaa(this.sumea, this.hA);
    }
    this._ajaa(this.mat, null);
  }
}
