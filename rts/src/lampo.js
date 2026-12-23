// Thermal camera of the UAV view: the scene is drawn to an HDR target together with "heat bodies" (men, engines),
// then graded to a crisp monochrome picture where hot things burn white (or black), with a little sensor noise.
import * as THREE from 'three';

// The thermal band does not see sunlight, moonlight or lamplight. For this picture the scene's lights are swapped
// for an even grey "light" that is the same by day and by night (uniform values only, so no shader is recompiled):
// the town reads as grey surfaces of their own temperature, with soft thermal shadows instead of hard sun shadows.
const VAHVISTUS = 2.1;                                  // sensor gain (the night world is cooler: x 0.9)
const TASA = { valo: 1.4, varjo: 0.4, taivas: 0.8, maa: 0.42, taivasTeho: 1.5, sumu: 0.45 };

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */`
uniform sampler2D tKuva; uniform vec2 uKoko; uniform vec2 uRuutu; uniform float uAika; uniform float uVahvistus; uniform float uMusta; uniform float uSalama; uniform float uKytkenta; uniform float uSumeus; uniform float uPakkaus;
varying vec2 vUv;
vec3 ota(vec2 uv){ vec3 c = texture2D(tKuva, uv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(1.0); return min(c, vec3(16.0)); }
// hot = far above anything sunlight makes (a pale path in full sun reaches ~1.6): heat bodies, fire, glowing spots
float kuuma(vec3 c){ return max(smoothstep(1.9, 2.7, max(c.r, max(c.g, c.b))), smoothstep(0.7, 1.3, c.r - c.b) * smoothstep(1.6, 2.3, c.r)); }
// the world is lit flat for this picture (piirra), so brightness here is the surface's own "temperature": living
// green leaves and grass run cooler than asphalt, roofs and walls, which keeps the streets and blocks readable
float pinta(vec3 c){
  float l = dot(c, vec3(0.3, 0.55, 0.15)) * uVahvistus;
  l *= 1.0 - 0.3 * smoothstep(0.015, 0.08, c.g - max(c.r, c.b));
  l = l / (1.0 + l * uPakkaus);
  return pow(clamp(l, 0.0, 1.2), 0.62);
}
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 px = 1.0 / uKoko;                                 // one sensor pixel (the sensor is coarser than the screen)
  vec2 spx = floor(vUv * uKoko);                         // which sensor pixel this screen pixel shows
  // switching on: the picture rolls in line by line; interlaced video: every other line a hair late
  vec2 uv = vUv; uv.x += sin(uv.y * 90.0 + uAika * 40.0) * 0.012 * uKytkenta;
  uv.x += (mod(spx.y, 2.0) - 0.5) * px.x * 0.35;
  vec3 c = ota(uv);
  float v = pinta(c);
  float naap = pinta(ota(uv + vec2(px.x, 0.0))) + pinta(ota(uv - vec2(px.x, 0.0))) + pinta(ota(uv + vec2(0.0, px.y))) + pinta(ota(uv - vec2(0.0, px.y)));
  float pehmea = (pinta(ota(uv + px * vec2(1.6, 1.3))) + pinta(ota(uv - px * vec2(1.6, 1.3))) + pinta(ota(uv + px * vec2(-1.3, 1.6))) + pinta(ota(uv - px * vec2(-1.3, 1.6)))) * 0.25;
  v = mix(v, mix(naap * 0.25, pehmea, 0.5), 0.4);        // soft, as through a long lens
  v += (v - pehmea) * 1.1;                              // then electronic edge crisping with its faint halo
  // zoom step: the lens loses focus and hunts back
  if (uSumeus > 0.01) {
    float r = 1.5 + uSumeus * 7.0, b = 0.0;
    for (int i = 0; i < 10; i++) { float a = float(i) * 0.6283; b += pinta(ota(uv + vec2(cos(a), sin(a)) * px * r)); }
    v = mix(v, b * 0.1, smoothstep(0.0, 0.6, uSumeus));
  }
  v = smoothstep(0.05, 0.86, v) * 0.9;                  // hard black-and-white contrast, the darkest shadows crushed
  float h = kuuma(c);
  float hehku = 0.0;                                   // halo around hot spots
  for (int i = 0; i < 10; i++) { float a = float(i) * 0.6283 + 0.3; float r = (i - (i / 2) * 2 == 0) ? 2.5 : 6.0; hehku += kuuma(ota(uv + vec2(cos(a), sin(a)) * px * r)); }
  v = mix(clamp(v, 0.0, 0.66), 1.0, h) + hehku * 0.075;  // hot things bloom
  v += uSalama * 0.5;
  v = clamp(v, 0.0, 1.0);
  v = mix(v, (1.0 - v) * 0.82 + 0.06, uMusta);            // black-hot: a grey world, hot things black
  // sensor noise lives on sensor pixels, so it reads as video grain, not screen dither
  float kohina = rnd(spx + fract(uAika * 0.73) * 91.7) - 0.5;
  float raita = rnd(vec2(spx.y, floor(uAika * 24.0))) - 0.5;
  v += kohina * 0.1 + raita * 0.03 + (mod(spx.y, 2.0) - 0.5) * 0.018;
  v += (rnd(vec2(spx.x, 7.0)) - 0.5) * 0.028;                                                 // fixed-pattern column noise
  // the downlink: 8-pixel blocks that band the greys and shimmer a little a few times a second
  vec2 lohko = floor(spx / 8.0);
  v = mix(v, floor(v * 18.0 + 0.5) / 18.0, 0.55) + (rnd(lohko + floor(uAika * 7.0) * 13.0) - 0.5) * 0.03;
  vec2 q = vUv - 0.5;
  v *= 1.0 - dot(q, q) * 0.85;
  v += uKytkenta * rnd(vUv * 300.0 + uAika) * 0.5;
  gl_FragColor = vec4(vec3(0.985, 0.99, 1.0) * clamp(v, 0.0, 1.0), 1.0);   // neutral black and white
}`;

export class Lampo {
  constructor(renderer, scene, peli) {
    this.r = renderer; this.scene = scene; this.peli = peli;
    this.rt = null;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tKuva: { value: null }, uKoko: { value: new THREE.Vector2() }, uAika: { value: 0 }, uVahvistus: { value: 1.1 }, uMusta: { value: 0 }, uSalama: { value: 0 }, uKytkenta: { value: 0 }, uSumeus: { value: 0 }, uPakkaus: { value: 0 }, uRuutu: { value: new THREE.Vector2() } } });
    this.sumeus = 0;               // 1 = the lens just stepped to a new field of view and is hunting for focus
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false;
    this.sc = new THREE.Scene(); this.sc.add(q);
    this.kam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.musta = false; this.kytkenta = 0;
    this.haikaisy = 0;           // 1 = a warhead just went off in view: white bloom, then the gain dips and recovers
    // heat bodies, slightly fatter than the men so a soldier reads from 200 m
    const hehkuva = () => new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false });
    const mies = new THREE.CapsuleGeometry(0.34, 0.9, 3, 8); mies.translate(0, 0.79, 0);
    const makaa = mies.clone(); makaa.translate(0, -0.79, 0); makaa.rotateX(Math.PI / 2); makaa.translate(0, 0.3, 0);
    const paa = new THREE.SphereGeometry(0.2, 8, 6);
    const moottori = new THREE.BoxGeometry(2.4, 0.3, 2.2);
    const runko = new THREE.BoxGeometry(3.4, 1.3, 6.2);
    const vilkku = new THREE.OctahedronGeometry(0.32);
    this.ryhma = new THREE.Group(); this.ryhma.visible = false; scene.add(this.ryhma);
    const inst = (geo, max) => { const m = new THREE.InstancedMesh(geo, hehkuva(), max); m.count = 0; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); this.ryhma.add(m); return m; };
    this.pysty = inst(mies, 600); this.maassa = inst(makaa, 900); this.paat = inst(paa, 600);
    this.moottorit = inst(moottori, 40); this.rungot = inst(runko, 40); this.vilkut = inst(vilkku, 400);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._c = new THREE.Color();
    this._y = new THREE.Vector3(0, 1, 0);
    this._s.setScalar(1.5);   // heat bodies drawn large enough to read as running white dots from far up
  }

  _aseta(mesh, x, y, z, suunta, lampo) {
    const i = mesh.count;
    if (i >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(i, this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._y, suunta), this._s));
    mesh.setColorAt(i, this._c.setRGB(lampo, lampo, lampo));
    mesh.count = i + 1;
  }

  /**
   * Swap the lights for the thermal render: the sun (moon at night) goes white and even with soft shadows, the sky
   * fill goes grey, the haze grey; the other daylight-type lights (lightning, the director's fill) and the police
   * strobes and the illumination flare's light go dark. _palautaValo puts every value back after the render.
   */
  _tasaValo(scene) {
    if (!this._valot) {   // found once: the main sun casts the shadows, the main sky fill is the first hemisphere
      const lista = scene.children.filter((o) => o.isLight);
      const aurinko = lista.find((o) => o.isDirectionalLight && o.castShadow) || lista.find((o) => o.isDirectionalLight);
      const taivas = lista.find((o) => o.isHemisphereLight);
      const P = window.PELTOSAARI;
      const muut = lista.filter((o) => o !== aurinko && o !== taivas && !o.isPointLight && !o.isSpotLight);
      for (const l of [...(P?.virka?.valot || []), P?.ef?.yovalot?.soihtuValo]) if (l?.isLight && !muut.includes(l)) muut.push(l);
      this._valot = { aurinko, taivas, muut, teho: new Float32Array(muut.length), c: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()], s: [0, 0, 0] };
    }
    const { aurinko: A, taivas: T, muut, teho, c, s } = this._valot, sumu = scene.fog?.color;
    if (A) { s[0] = A.intensity; s[1] = A.shadow.intensity; c[0].copy(A.color); A.color.setRGB(1, 1, 1); A.intensity = TASA.valo; A.shadow.intensity = s[1] * TASA.varjo; }
    if (T) { s[2] = T.intensity; c[1].copy(T.color); c[2].copy(T.groundColor); T.color.setScalar(TASA.taivas); T.groundColor.setScalar(TASA.maa); T.intensity = TASA.taivasTeho; }
    if (sumu) { c[3].copy(sumu); sumu.setScalar(TASA.sumu); }
    muut.forEach((l, i) => { teho[i] = l.intensity; l.intensity = 0; });
  }

  _palautaValo(scene) {
    if (!this._valot) return;
    const { aurinko: A, taivas: T, muut, teho, c, s } = this._valot, sumu = scene.fog?.color;
    if (A) { A.intensity = s[0]; A.shadow.intensity = s[1]; A.color.copy(c[0]); }
    if (T) { T.intensity = s[2]; T.color.copy(c[1]); T.groundColor.copy(c[2]); }
    if (sumu) sumu.copy(c[3]);
    muut.forEach((l, i) => { l.intensity = teho[i]; });
  }

  _keraa(aika) {
    const lista = [this.pysty, this.maassa, this.paat, this.moottorit, this.rungot, this.vilkut];
    for (const m of lista) m.count = 0;
    for (const s of this.peli.sotilaat) {
      if (s.talo) continue;
      const y = s.y || 0;
      if (s.tila === 'kuollut') { this._aseta(this.maassa, s.x, y, s.z, s.suunta, 0.55); continue; }   // cooling
      const maassa = s.asento === 'maassa' || s.tila !== 'ok';
      if (maassa) this._aseta(this.maassa, s.x, y, s.z, s.suunta, 3);
      else {
        const kyykky = s.asento === 'kyykky' ? 0.7 : 1;
        this._aseta(this.pysty, s.x, y - (1 - kyykky) * 0.4, s.z, s.suunta, 2.6);
        this._aseta(this.paat, s.x, y + 1.75 * kyykky, s.z, 0, 3.2);
      }
      // own men carry an infrared strobe
      if (s.puoli === 0 && (aika * 2.2 + s.id * 0.13) % 1 < 0.5) this._aseta(this.vilkut, s.x, y + (maassa ? 1.1 : 2.6), s.z, 0, 4);
    }
    for (const v of this.peli.vaunut) {
      const kuollut = v.tila === 'kuollut';
      this._aseta(this.rungot, v.x, 0.9, v.z, v.suunta, kuollut ? 1.1 : 0.75);
      if (!kuollut) {
        this._aseta(this.moottorit, v.x - Math.sin(v.suunta) * 2, 1.95, v.z - Math.cos(v.suunta) * 2, v.suunta, 2.8);
        if (v.puoli === 0 && (aika * 2.2) % 1 < 0.5) this._aseta(this.vilkut, v.x, 3.6, v.z, 0, 4);
      }
    }
    for (const m of lista) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  piirra(scene, kamera, aika, ef) {
    // the sensor is a standard-definition camera: the scene is drawn small and the picture scaled up (cheaper, too)
    const r = this.r, k = r.getDrawingBufferSize(this.mat.uniforms.uRuutu.value);
    const sk = Math.min(1, Math.max(560, Math.min(860, Math.round(k.x * 0.5))) / k.x), w = Math.round(k.x * sk), h = Math.round(k.y * sk);
    this.mat.uniforms.uKoko.value.set(w, h);
    if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }); this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter; }
    else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this._keraa(aika);
    this.ryhma.visible = true;
    // smoke and dust are nearly transparent to a thermal sensor: they draw as a faint grey haze, not white clouds
    // (lit by about the ground's own level, and the distance haze too, else a smoke screen reads as a white snake)
    const su = ef?.savu?.mat?.uniforms, varit = su ? [su.uValo.value, su.uVarjo.value, su.uSumu.value] : [], ennen = varit.map((c) => c.clone());
    for (const [i, c] of varit.entries()) c.setScalar([0.13, 0.08, 0.12][i]);
    // the command map's overlays are not in the world: front-line wash, route lines, order and target markers
    const rintama = window.PELTOSAARI?.hud?.rintama?.mesh, piiloon = [];
    for (const o of scene.children) if (o.visible && (o === rintama || [19, 30].includes(o.renderOrder) || [19, 30].includes(o.children[0]?.renderOrder))) { o.visible = false; piiloon.push(o); }
    // a lit window is light, not heat: glass is opaque to the thermal band, so lit or dark it reads as cool glass
    const lasit = [...new Set((ef?.yovalot?.ikkunat || []).map((w) => w.mat))], hehkut = lasit.map((m) => m.emissiveIntensity);
    for (const m of lasit) m.emissiveIntensity = 0;
    // nor do the pools of street light on the ground show (the lamp heads themselves are warm and stay)
    const lammet = ef?.yovalot?.lammet, lammetNakyy = lammet?.visible;
    if (lammet) lammet.visible = false;
    // weapon lights and the police car's searchlight are light too: their cones and the pale patches they throw go
    // (not by renderOrder: the fire sparks share the cones' order 12 and they must burn), and so do the glow pools that
    // fires, muzzle flashes and flares throw on the ground at night (the flames and the flare itself stay hot)
    const P = window.PELTOSAARI, K = P?.elokuva?.piirto?.keilat;
    const keilat = [K?.kartiot, K?.laikat, K?.lasit, P?.virka?.keila, P?.virka?.laikka, ef?.yovalot?.palot].filter((o) => o?.visible);
    for (const o of keilat) o.visible = false;
    this._tasaValo(scene);
    r.setRenderTarget(this.rt);
    try { r.render(scene, kamera); } finally {
      varit.forEach((c, i) => c.copy(ennen[i])); for (const o of piiloon) o.visible = true; lasit.forEach((m, i) => { m.emissiveIntensity = hehkut[i]; }); if (lammet) lammet.visible = lammetNakyy;
      for (const o of keilat) o.visible = true;
      this._palautaValo(scene);
    }
    this.ryhma.visible = false;
    const u = this.mat.uniforms;
    u.tKuva.value = this.rt.texture;
    u.uAika.value = aika % 100;
    const rdt = Math.min(0.1, Math.max(0, aika - (this._aika ?? aika))); this._aika = aika;
    this.haikaisy = Math.max(0, this.haikaisy - rdt * 0.85);
    // the same gain by day and night (the light is the same now); the night world is a little cooler, so the warm
    // things stand out more. Down for a moment after a glare.
    const yo = !!window.PELTOSAARI?.ef?.yo;
    u.uPakkaus.value = 0;
    u.uVahvistus.value = VAHVISTUS * (yo ? 0.9 : 1) * (1 - 0.5 * Math.min(1, this.haikaisy * 1.4));
    u.uMusta.value = this.musta ? 1 : 0;
    let salama = 0;
    for (const f of ef?.salamat || []) salama += f.voima * (1 - f.t / f.kesto) * 0.35;
    u.uSalama.value = Math.min(0.45, salama) + Math.max(0, this.haikaisy - 0.72) * 2.4;
    u.uKytkenta.value = this.kytkenta;
    u.uSumeus.value = this.sumeus;
    r.setRenderTarget(null); r.render(this.sc, this.kam);
  }
}
