// Times of day (AAMU, PÄIVÄ, ILTA, YÖ) and the sky dome: gradient, sun / moon, drifting clouds, stars, and a hazy
// treeline on the horizon (seen by the cinema director's low shots and when zoomed far out). Visual only.
import * as THREE from 'three';

// aurinko = [colour, intensity], suunta = towards the sun (or moon), taivas = hemisphere [sky, ground, intensity]
export const AJAT = {
  aamu: {
    nimi: 'Aamu', suunta: [0.88, 0.34, 0.34], aurinko: [0xffc4a0, 4.0], taivas: [0xbac8ee, 0x54483f, 1.35], sumu: 0xc0b2b2, sumuKerroin: 1.45, valotus: 1.05,
    savuValo: [1.05, 0.92, 0.86], savuVarjo: [0.36, 0.37, 0.48], savuSumu: [0.74, 0.69, 0.7], ikkunat: 0.25,
    zeniitti: 0x6d86b4, kehra: 0xffb088, pilvet: 0.34, pilviVari: 0xe8c4bc,
  },
  paiva: {
    nimi: 'Päivä', suunta: [-0.86, 0.5, -0.32], aurinko: [0xffe0bc, 3.2], taivas: [0xc4d4e6, 0x5a5044, 1.25], sumu: 0xb3bcc4, sumuKerroin: 1, valotus: 1.05,
    savuValo: [1.05, 1.0, 0.92], savuVarjo: [0.38, 0.4, 0.46], savuSumu: [0.75, 0.77, 0.8], ikkunat: 0,
    zeniitti: 0x5c7fae, kehra: 0xfff0d8, pilvet: 0.46, pilviVari: 0xd9dde2,
  },
  ilta: {
    nimi: 'Ilta', suunta: [-0.86, 0.33, -0.38], aurinko: [0xffa04c, 7.0], taivas: [0x8aa0d8, 0x5c4230, 1.35], sumu: 0xc79a7c, sumuKerroin: 1.1, valotus: 1.05,
    savuValo: [1.15, 0.82, 0.58], savuVarjo: [0.3, 0.3, 0.42], savuSumu: [0.76, 0.57, 0.46], ikkunat: 0.45,
    zeniitti: 0x47578c, kehra: 0xff7a2c, pilvet: 0.42, pilviVari: 0xe8875a,
  },
  yo: {   // moon + sky: dark, but roofs and streets stay readable
    nimi: 'Yö', suunta: [-0.86, 0.5, -0.32], aurinko: [0xaabfe0, 1.8], taivas: [0x4a5f84, 0x2c2822, 1.15], sumu: 0x161e2a, sumuKerroin: 1, valotus: 1.65,
    savuValo: [0.3, 0.33, 0.4], savuVarjo: [0.1, 0.11, 0.14], savuSumu: [0.085, 0.11, 0.15], valot: 0.45, ikkunat: 1,
    zeniitti: 0x050912, kehra: 0xcfdcf0, pilvet: 0.28, pilviVari: 0x1c2534,
  },
};
export const KIERTO = ['aamu', 'paiva', 'ilta', 'yo'];   // N steps through these

const VS = /* glsl */`
uniform float uSade; varying vec3 vSuunta;
void main(){
  vSuunta = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position * uSade + cameraPosition, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;   // at the far plane: only uncovered pixels run the cloud noise
}`;
const FS = /* glsl */`
uniform vec4 uKauko[3]; uniform vec3 uHorisontti, uZeniitti, uAurinko, uKehra, uPilviVari; uniform float uPilvet, uYo, uAika, uSalama, uKaato, uSiluetti; uniform vec2 uSalamaSuunta;
varying vec3 vSuunta;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kohina(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += kohina(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vSuunta);
  float y = d.y;
  vec3 col = mix(uHorisontti, uZeniitti, pow(clamp(y * 1.6, 0.0, 1.0), 0.55));
  float s = max(dot(d, uAurinko), 0.0);
  col += uKehra * (pow(s, 6.0) * 0.28 + pow(s, 60.0) * 0.5) * (1.0 - uYo * 0.85);
  float kiekko = smoothstep(0.99955, 0.99975, s);
  col += uKehra * kiekko * mix(9.0, 1.6 * (0.6 + 0.6 * kohina(d.xz * 260.0)), uYo);
  float pilvi = 0.0;
  if (y > 0.0) {
    vec2 p = d.xz / (y + 0.11);
    float n = fbm(p * 1.1 + vec2(uAika * 0.006, uAika * 0.003));
    pilvi = smoothstep(1.0 - uPilvet, 1.0 - uPilvet + 0.3, n) * smoothstep(0.0, 0.1, y);
    vec3 pv = uPilviVari * (0.75 + 0.5 * fbm(p * 3.0 + 3.0)) + uKehra * pow(s, 4.0) * 0.5 * (1.0 - uYo);
    col = mix(col, pv, pilvi * 0.92);
  }
  // stars
  vec2 t = vec2(atan(d.z, d.x) * 190.0, asin(clamp(y, -1.0, 1.0)) * 190.0);
  float tahti = step(0.985, h2(floor(t))) * smoothstep(0.35, 0.0, length(fract(t) - 0.5));
  col += vec3(0.8, 0.85, 1.0) * tahti * uYo * (1.0 - pilvi) * smoothstep(0.03, 0.2, y) * (0.6 + 0.4 * sin(uAika * 3.0 + h2(floor(t)) * 40.0));
  float a = atan(d.z, d.x);
  // the horizon drops with the camera height (uKaato): the treeline stands where the 3D ground ends in the haze. At
  // eye height it is the true horizon; from 75 m up a treeline drawn at y = 0 floated over a pale band of fog
  float ys = y + uKaato;
  // distant strikes: a fire glow behind the forest and on the cloud bellies; a column of smoke and dust stands a while
  for (int i = 0; i < 3; i++) {
    vec4 k = uKauko[i];   // azimuth, age (s), strength, seed
    if (k.z <= 0.0) continue;
    float da = atan(sin(a - k.x), cos(a - k.x));
    float palaa = (exp(-k.y * 2.6) + 0.35 * exp(-abs(k.y - 0.5) * 9.0)) * k.z;
    float koho = sqrt(k.y / 14.0);
    float h = ys / (0.03 + 0.1 * koho * k.z + 0.02);
    float r = (0.022 + 0.05 * koho) * (0.55 + h * 0.75) * (0.6 + 0.5 * k.z);
    float ryppy = kohina(vec2(da * 90.0 + k.w, ys * 120.0 - k.y * 0.8)) * 0.65 + kohina(vec2(da * 230.0, ys * 300.0 - k.y * 1.7 + k.w)) * 0.35;
    float patsas = smoothstep(r, r * 0.35, abs(da - h * 0.014) + (ryppy - 0.5) * r * 1.1) * smoothstep(1.25, 0.75, h + (ryppy - 0.5) * 0.45)
      * min(1.0, k.y * 1.4) * (1.0 - smoothstep(9.0, 16.0, k.y)) * step(0.0, ys);
    vec3 savu = mix(vec3(0.16, 0.13, 0.11), vec3(0.36, 0.31, 0.26), ryppy) * mix(1.0, 0.18, uYo);
    col = mix(col, savu + vec3(1.0, 0.36, 0.08) * palaa * (1.0 - h) * 0.9, patsas * 0.88);
    float hehku = exp(-da * da * 16.0) * exp(-max(ys, 0.0) * 13.0);
    float pilvissa = exp(-da * da * 5.0) * pilvi * smoothstep(0.0, 0.05, y) * exp(-max(y, 0.0) * 4.0);
    col += (vec3(1.5, 0.62, 0.18) * hehku + vec3(0.9, 0.42, 0.2) * pilvissa) * palaa * mix(0.4, 1.5, uYo);
  }
  // horizon: a low treeline with spruce tips, a few kilometres away, so always paler than the 3D forest in front of it
  // (uSiluetti follows the haze). No blocks of flats: from up high they stood over Riihimäki like a Manhattan skyline
  float korkeus = 0.009 + 0.009 * kohina(vec2(a * 23.0, 1.0)) + 0.005 * kohina(vec2(a * 260.0, 2.0)) + 0.003 * kohina(vec2(a * 620.0, 3.0));
  if (ys < korkeus) {
    col = mix(uHorisontti * (1.0 - uSiluetti), uHorisontti, smoothstep(korkeus * 0.2, -0.02, ys));
    float valo = step(0.985, h2(vec2(floor(a * 900.0), 3.0))) * step(-0.003, ys) * step(ys, korkeus * 0.3);   // a far light here and there at night
    col += vec3(1.0, 0.65, 0.3) * valo * uYo * 0.6;
  }
  if (ys < 0.0) col = mix(col, uHorisontti, smoothstep(0.0, -0.015, ys));
  if (uSalama > 0.0) {   // lightning: the clouds light up around the strike
    vec2 d2 = normalize(d.xz + 1e-5);
    float kohti = pow(max(dot(d2, uSalamaSuunta), 0.0), 3.0);
    col += vec3(0.55, 0.62, 0.85) * uSalama * (0.06 + 0.5 * kohti) * (0.45 + pilvi) * smoothstep(-0.01, 0.06, y);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

let viimeisin = null;
/** For the sound side (aani_ymparisto.js): show a distant strike and get the delay before its boom is heard. */
export const kaukoisku = (pan, d) => viimeisin?.kaukoisku(pan, d) ?? 0;

export class Taivas {
  constructor(scene) {
    const u = {
      uSade: { value: 700 }, uHorisontti: { value: new THREE.Color() }, uZeniitti: { value: new THREE.Color() }, uAurinko: { value: new THREE.Vector3(0, 1, 0) },
      uKehra: { value: new THREE.Color() }, uPilviVari: { value: new THREE.Color() }, uPilvet: { value: 0.4 }, uYo: { value: 0 }, uAika: { value: 0 },
      uSalama: { value: 0 }, uSalamaSuunta: { value: new THREE.Vector2(1, 0) }, uKaato: { value: 0 }, uSiluetti: { value: 0.3 },
      uKauko: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
    };
    this.u = u; this.scene = scene;
    this.kupu = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, side: THREE.BackSide, depthWrite: false }));
    this.kupu.frustumCulled = false; this.kupu.renderOrder = 100;   // after the other opaques
    scene.add(this.kupu);
    // thunderstorm (rain): a strong cold light from the strike's direction, a jagged bolt in the far sky, thunder
    this.valo = new THREE.DirectionalLight(0xbccaff, 0);
    this.taytto = new THREE.AmbientLight(0x8292c0, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 80), 3).setUsage(THREE.DynamicDrawUsage));
    this.salama = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(3.6, 4.2, 6.5), fog: false }));
    this.salama.frustumCulled = false; this.salama.visible = false;
    scene.add(this.valo, this.valo.target, this.taytto, this.salama);
    this.odotus = 5; this.iskut = [];
    this.katse = 0; this.kaukoNro = 0;
    viimeisin = this;
  }
  /**
   * A strike far beyond the neighbourhood: pan -1..1 = left..right of what the camera looks at, d = distance in metres.
   * Shows the glow now and the column after it; returns the seconds the sound takes to get here (1..4).
   */
  kaukoisku(pan = 0, d = 800) {
    const k = this.u.uKauko.value[this.kaukoNro++ % 3];
    k.set(this.katse + pan * 0.75, 0.001, Math.max(0.35, Math.min(1, 1.35 - d / 1600)), Math.random() * 50);
    return Math.max(1, Math.min(4, d / 343));
  }
  _isku(kamera, aani) {
    const a = Math.random() * 6.283, d = 250 + Math.random() * 900;
    this.u.uSalamaSuunta.value.set(Math.cos(a), Math.sin(a));
    this.valo.position.set(Math.cos(a) * 200, 160, Math.sin(a) * 200);
    // two or three return strokes
    this.iskut = [{ t: 0, v: 1 }, { t: 0.11, v: 0.55 }, { t: 0.24 + Math.random() * 0.15, v: 0.85 }];
    // the bolt: a jagged channel with a few branches, placed around the camera so the far plane never cuts it
    const p = this.salama.geometry.attributes.position;
    const R = Math.min(kamera.far * 0.55, 800), bx = kamera.position.x + Math.cos(a) * R, bz = kamera.position.z + Math.sin(a) * R;
    let n = 0;
    const haara = (x, y, z, askelia, levio) => {
      for (let i = 0; i < askelia && n < 80; i++, n++) {
        const nx = x + (Math.random() - 0.5) * levio, ny = y - R * 0.022 - Math.random() * R * 0.012, nz = z + (Math.random() - 0.5) * levio;
        p.setXYZ(n * 2, x, y, z); p.setXYZ(n * 2 + 1, nx, ny, nz);
        x = nx; y = ny; z = nz;
        if (levio > R * 0.02 && Math.random() < 0.14) { n++; haara(x, y, z, 6, levio * 0.9); }
      }
    };
    haara(bx, R * 0.42, bz, 26, R * 0.035);
    this.salama.geometry.setDrawRange(0, Math.min(n, 80) * 2);
    p.needsUpdate = true;
    aani?.ukkonen?.(d);
  }
  /** Per frame while it rains. */
  myrsky(dt, sataa, kamera, aani) {
    if (!sataa) { this.iskut = []; this.valo.intensity = this.taytto.intensity = this.u.uSalama.value = 0; this.salama.visible = false; this.odotus = 4; return; }
    this.odotus -= dt;
    if (this.odotus < 0) { this.odotus = 9 + Math.random() * 20; this._isku(kamera, aani); }
    let v = 0;
    for (const i of this.iskut) { i.t -= dt; if (i.t <= 0) v = Math.max(v, i.v * Math.exp(i.t * 14)); }
    this.iskut = this.iskut.filter((i) => i.t > -0.5);
    const yo = this.u.uYo.value;
    this.valo.intensity = v * (yo ? 2.8 : 1.8);
    this.taytto.intensity = v * (yo ? 0.8 : 0.35);
    this.u.uSalama.value = v;
    this.salama.visible = v > 0.25;
  }
  aseta(aika) {
    const u = this.u;
    u.uHorisontti.value.setHex(aika.sumu);
    u.uZeniitti.value.setHex(aika.zeniitti);
    u.uKehra.value.setHex(aika.kehra);
    u.uPilviVari.value.setHex(aika.pilviVari);
    u.uPilvet.value = aika.pilvet;
    u.uYo.value = aika === AJAT.yo ? 1 : 0;
    u.uAurinko.value.set(...aika.suunta).normalize();
    this.sade = aika;
  }
  /** Rain: full grey cloud cover. */
  pilvinen(sade) { this.u.uPilvet.value = sade ? 0.85 : (this.sade?.pilvet ?? 0.4); }
  paivita(dt, kamera) {
    this.u.uAika.value += dt;
    const e = kamera.matrixWorld.elements;
    this.katse = Math.atan2(-e[10], -e[8]);   // azimuth the camera looks towards
    for (const k of this.u.uKauko.value) if (k.z > 0) { k.y += dt; if (k.y > 16) k.z = 0; }
    this.u.uSade.value = Math.min(kamera.far * 0.6, 900);
    // the treeline at the far end of the ground; its haze from the fog density of the last frame (main.js sets it by
    // zoom): about 18 % darker than the fog in low shots, 45 % when zoomed far out
    this.u.uKaato.value = Math.max(0, kamera.position.y) / (0.9 * kamera.far);
    const tih = this.scene.fog?.density ?? 0.0019;
    this.u.uSiluetti.value = THREE.MathUtils.clamp(0.75 * Math.exp(-((tih * 1400) ** 2)), 0.18, 0.45);
  }
}
