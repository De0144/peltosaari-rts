// Thermal camera of the UAV view: the scene is drawn to an HDR target together with "heat bodies" (men, engines),
// then graded to a crisp monochrome picture where hot things burn white (or black), with a little sensor noise.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */`
uniform sampler2D tKuva; uniform vec2 uKoko; uniform float uAika; uniform float uVahvistus; uniform float uMusta; uniform float uSalama; uniform float uKytkenta;
varying vec2 vUv;
vec3 ota(vec2 uv){ vec3 c = texture2D(tKuva, uv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(1.0); return min(c, vec3(16.0)); }
float kuuma(vec3 c){ return max(smoothstep(1.35, 2.4, max(c.r, max(c.g, c.b))), smoothstep(0.55, 1.1, c.r - c.b) * smoothstep(1.0, 1.7, c.r)); }
float pinta(vec3 c){ return pow(clamp(dot(c, vec3(0.3, 0.55, 0.15)) * uVahvistus, 0.0, 1.2), 0.62); }
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 px = 1.0 / uKoko;
  // switching on: the picture rolls in line by line
  vec2 uv = vUv; uv.x += sin(uv.y * 90.0 + uAika * 40.0) * 0.012 * uKytkenta;
  vec3 c = ota(uv);
  float v = pinta(c);
  float naap = pinta(ota(uv + vec2(px.x * 1.5, 0.0))) + pinta(ota(uv - vec2(px.x * 1.5, 0.0))) + pinta(ota(uv + vec2(0.0, px.y * 1.5))) + pinta(ota(uv - vec2(0.0, px.y * 1.5)));
  float pehmea = (pinta(ota(uv + px * vec2(2.5, 2.0))) + pinta(ota(uv - px * vec2(2.5, 2.0))) + pinta(ota(uv + px * vec2(-2.0, 2.5))) + pinta(ota(uv - px * vec2(-2.0, 2.5)))) * 0.25;
  v = mix(v, mix(naap * 0.25, pehmea, 0.5), 0.45);       // slightly soft, as through a long lens
  v += (v - pehmea) * 0.9;                              // then electronic edge crisping with its faint halo
  v = smoothstep(0.1, 0.86, v) * 0.9;                   // hard black-and-white contrast, crushed shadows
  float h = kuuma(c);
  float hehku = 0.0;                                   // halo around hot spots
  for (int i = 0; i < 10; i++) { float a = float(i) * 0.6283 + 0.3; float r = (i - (i / 2) * 2 == 0) ? 4.0 : 10.0; hehku += kuuma(ota(uv + vec2(cos(a), sin(a)) * px * r)); }
  v = mix(clamp(v, 0.0, 0.66), 1.0, h) + hehku * 0.075;  // hot things bloom
  v += uSalama * 0.5;
  v = clamp(v, 0.0, 1.0);
  v = mix(v, 1.0 - v, uMusta);
  float kohina = rnd(vUv * uKoko + fract(uAika) * 91.7) - 0.5;
  float raita = rnd(vec2(floor(vUv.y * uKoko.y * 0.5), floor(uAika * 24.0))) - 0.5;
  v += kohina * 0.085 + raita * 0.03 + sin(vUv.y * uKoko.y * 1.6) * 0.012;
  v += (rnd(vec2(floor(vUv.x * uKoko.x * 0.5), 7.0)) - 0.5) * 0.028;                       // fixed-pattern column noise
  // the downlink: 8-pixel blocks that band the greys and shimmer a little a few times a second
  vec2 lohko = floor(vUv * uKoko / 8.0);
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
      uniforms: { tKuva: { value: null }, uKoko: { value: new THREE.Vector2() }, uAika: { value: 0 }, uVahvistus: { value: 1.1 }, uMusta: { value: 0 }, uSalama: { value: 0 }, uKytkenta: { value: 0 } } });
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
    const r = this.r, k = r.getDrawingBufferSize(this.mat.uniforms.uKoko.value);
    if (!this.rt) this.rt = new THREE.WebGLRenderTarget(k.x, k.y, { type: THREE.HalfFloatType, samples: 4 });
    else if (this.rt.width !== k.x || this.rt.height !== k.y) this.rt.setSize(k.x, k.y);
    this._keraa(aika);
    this.ryhma.visible = true;
    r.setRenderTarget(this.rt); r.render(scene, kamera);
    this.ryhma.visible = false;
    const u = this.mat.uniforms;
    u.tKuva.value = this.rt.texture;
    u.uAika.value = aika % 100;
    const rdt = Math.min(0.1, Math.max(0, aika - (this._aika ?? aika))); this._aika = aika;
    this.haikaisy = Math.max(0, this.haikaisy - rdt * 0.85);
    u.uVahvistus.value = (window.PELTOSAARI?.ef?.yo ? 3.0 : 1.55) * (1 - 0.5 * Math.min(1, this.haikaisy * 1.4));   // auto gain: up at night, down after a glare
    u.uMusta.value = this.musta ? 1 : 0;
    let salama = 0;
    for (const f of ef?.salamat || []) salama += f.voima * (1 - f.t / f.kesto) * 0.35;
    u.uSalama.value = Math.min(0.45, salama) + Math.max(0, this.haikaisy - 0.72) * 2.4;
    u.uKytkenta.value = this.kytkenta;
    r.setRenderTarget(null); r.render(this.sc, this.kam);
  }
}
