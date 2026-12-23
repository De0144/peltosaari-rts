// Building damage and destruction (the main pillar, käyttäjä 16.12.2026: "focus in building damage and destruction").
// - Every building has HP from its footprint and height.
// - Hits punch real holes in the walls/roof: a fragment shader discards everything inside hole spheres (ragged edge,
//   scorched rim) and draws back faces as a dark interior, so you see into the building.
// - Damage darkens the facade, then the building burns (flames + black smoke plume), then it collapses: the upper part
//   sinks and tilts into a pyroclastic dust cloud, the ground floor stays as a holed shell, rubble piles up.
// - Explosions also knock trees down, wreck and burn cars, flatten fences, benches and lamp posts.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { laattaGeo, lohkareGeo, rautaGeo, hiilipuuGeo } from './murska.js';
import { lohkaise, varjoMateriaali, LEIKKAUS_GLSL, PALAT_MAX } from './vaurio.js';
import { Herkut } from './herkut.js';
import { TALO, RAJAHTEET, PAAMAJA, AUTOPALO } from './saannot.js';
import { vrng as R, clamp } from './apu.js';
import { Sisukset } from './sisus.js';
import { Sortumat, SEG_GLSL } from './sortuma.js';
import { luoPiiput } from './piippu.js';
import { Vaiheet } from './vaiheet.js';
import { Autopalo } from './autopalo.js';
import { SisusElama } from './sisuselama.js';
import { Rontgen, RONTGEN, RONTGEN_YLA, RONTGEN_VARI, RONTGEN_HEHKU } from './rontgen.js';

const MAX = TALO.max_reiat;
const KERROS = 2.9;   // storey height for the floor-by-floor collapse
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const AIKA = { value: 0 };   // shared time uniform for the ember flicker

const PALETTI = [
  [/Tiili_punainen/, [0.52, 0.27, 0.2]], [/Tiili_oranssi/, [0.62, 0.38, 0.22]], [/Tiili/, [0.5, 0.3, 0.22]],
  [/Pesubetoni_tumma/, [0.36, 0.34, 0.31]], [/Pesubetoni_beige/, [0.62, 0.56, 0.47]], [/Pesubetoni/, [0.5, 0.47, 0.43]],
  [/Betoni_vaalea|Elementti|Rappaus/, [0.72, 0.7, 0.66]], [/Poimupelti_keltainen/, [0.76, 0.62, 0.22]], [/Poimupelti/, [0.45, 0.5, 0.42]],
  [/Lauta|Puu/, [0.48, 0.36, 0.25]],
];

// colours that show in the debris when a building has these materials (linear space, brighter than the facade average)
const KOROSTEET = [
  [/Tiili_punainen/, [0.42, 0.11, 0.06]], [/Tiili_oranssi/, [0.6, 0.24, 0.07]], [/Poimupelti_keltainen/, [0.72, 0.45, 0.04]],
  [/Parveke_punainen|Lista_punainen/, [0.45, 0.045, 0.03]], [/Betoni_valkoinen|Rappaus|Betoni_vaalea/, [0.72, 0.7, 0.64]], [/Lauta|Puu/, [0.34, 0.2, 0.09]],
];
const TIILI = [0.4, 0.12, 0.065];

/** Colour of one piece of debris: mostly the building's own facade and trim, some brick, concrete and soot. */
function murskaVari(t) {
  const k = R(), s = 0.72 + R() * 0.5, kertaa = (c) => [c[0] * s, c[1] * s, c[2] * s];
  if (k < 0.44) return kertaa([t.vari[0] * 1.12, t.vari[1] * 1.02, t.vari[2] * 0.9]);   // warmed: not grey in the dusk
  if (k < 0.68 && t.korosteet.length) return kertaa(t.korosteet[(R() * t.korosteet.length) | 0]);
  if (k < 0.8) return kertaa(TIILI);
  if (k < 0.93) { const g = 0.3 + R() * 0.25; return [g, g * 0.96, g * 0.9]; }
  return [0.075, 0.062, 0.055];
}

const KOHINA = `float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float vkohina(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// the same value noise from a hash without sin() (Dave Hoskins' hash13): sin can take a precise, slow path on some GPUs,
// and the hole rims, shards and break lines call it many times a pixel
float kevytHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float kevytKohina(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kevytHash(i), kevytHash(i + vec3(1, 0, 0)), f.x), mix(kevytHash(i + vec3(0, 1, 0)), kevytHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(kevytHash(i + vec3(0, 0, 1)), kevytHash(i + vec3(1, 0, 1)), f.x), mix(kevytHash(i + vec3(0, 1, 1)), kevytHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;

function patchaa(mat, talo, seg = null) {
  const m = mat.clone();
  m.userData.alkup = mat;   // sortuma.js makes falling-segment variants from the original
  const lasi = /Lasi/.test(mat.name || '');   // window glass glows near the building's fires
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uReiat = talo.u.uReiat; sh.uniforms.uReikia = talo.u.uReikia; sh.uniforms.uVaurio = talo.u.uVaurio;
    sh.uniforms.uKorkeus = talo.u.uKorkeus; sh.uniforms.uLika = talo.u.uLika; sh.uniforms.uPalaa = talo.u.uPalaa; sh.uniforms.uAika = AIKA;
    sh.uniforms.uPalot = talo.u.uPalot;
    sh.uniforms.uPalat = talo.u.uPalat; sh.uniforms.uPalaN = talo.u.uPalaN; sh.uniforms.uLasku = talo.u.uLasku; sh.uniforms.uKetju = talo.u.uKetju; sh.uniforms.uRontgen = RONTGEN; sh.uniforms.uKunto = talo.u.uKunto;
    if (seg) { sh.uniforms.uKumoa = seg.uKumoa; sh.uniforms.uSeg = seg.uSeg; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMaailma;' + (seg ? '\nuniform mat4 uKumoa;' : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 _wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  _wp = instanceMatrix * _wp;
  #endif
  vMaailma = (${seg ? 'uKumoa * ' : ''}modelMatrix * _wp).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
#define MAX_REIAT ${MAX}
uniform vec4 uReiat[MAX_REIAT]; uniform int uReikia; uniform float uVaurio; uniform float uKorkeus; uniform float uLika; uniform float uPalaa; uniform float uAika; varying vec3 vMaailma; float hehkuReuna = 1000.0; float murtuma = 1000.0; float rikkiLasi = 0.0;
uniform vec4 uPalot[4];
uniform vec4 uPalat[${PALAT_MAX}]; uniform int uPalaN; uniform float uLasku; uniform float uKetju;${seg ? '\nuniform vec4 uSeg;' : ''}
${RONTGEN_YLA}
${KOHINA}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float reuna = 1000.0;
  // the rim: smooth noise in three octaves, torn at 60, 25 and 10 cm (käyttäjä: "It still looks like Minecraft": a cell
  // hash made the rim, its glow and the soot out of 43 and 17 cm squares). Same mean size as before (0.6 + 0.44).
  // Only near a hole (inside its widest rim, the glow and the inner soot): further out it eases to its mean, so the rest
  // of the facade pays nothing (24 hashes a pixel cost ~2 ms on a shared GPU when a damaged block filled the screen)
  float _rn = 0.44;
  if (uReikia > 0) {
    float _d0 = 1000.0;
    for (int i = 0; i < MAX_REIAT; i++) { if (i >= uReikia) break; _d0 = min(_d0, length(vMaailma - uReiat[i].xyz) - uReiat[i].w * 1.48); }
    if (_d0 < 1.6) _rn = mix(kevytKohina(vMaailma * 1.6) * 0.5 + kevytKohina(vMaailma * 4.1) * 0.26 + kevytKohina(vMaailma * 9.7) * 0.12, 0.44, smoothstep(1.0, 1.6, _d0));
  }
  for (int i = 0; i < MAX_REIAT; i++) {
    if (i >= uReikia) break;
    vec4 h = uReiat[i];
    float e = length(vMaailma - h.xyz) - h.w * (0.6 + _rn);
    if (e < 0.0) discard;
    reuna = min(reuna, e);
  }${LEIKKAUS_GLSL}${seg ? SEG_GLSL : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // a thin broken line of embers along the rim (a full 0.9 m ring of glowing squares read as pixels, worst at night).
  // Seen from the RTS height it widens a little and its breaks even out, so a burning hole still reads and does not shimmer
  float _et = length(vViewPosition), _lev = (0.15 + 0.45 * _rn) * (1.0 + _et / 110.0);
  if (uPalaa > 0.0 && hehkuReuna < _lev) {
    float kyti = 0.65 + 0.35 * sin(uAika * 7.3 + vMaailma.x * 1.7) * sin(uAika * 4.1 + vMaailma.z * 2.3);
    float rengas = (1.0 - smoothstep(0.0, _lev, hehkuReuna)) * mix(smoothstep(0.38, 0.62, kevytKohina(vMaailma * 3.3)), 0.65, smoothstep(40.0, 150.0, _et));
    totalEmissiveRadiance += vec3(1.6, 0.42, 0.08) * rengas * uPalaa * kyti;
  }
  if (uPalaN > 0 && !gl_FrontFacing) rikkiLasi = 1.0;   // inside of the shell: no lit windows
  totalEmissiveRadiance *= 1.0 - rikkiLasi;   // a broken window is dark (night lights out)${RONTGEN_HEHKU}${lasi ? `
  { // fire behind the glass: windows within ~10 m of a fire glow and flicker
    float pg = 0.0;
    for (int i = 0; i < 4; i++) { vec4 q = uPalot[i]; if (q.w <= 0.0) continue; pg += q.w * (1.0 - smoothstep(1.5, 10.0, length(vMaailma - q.xyz))); }
    float kyti2 = 0.55 + 0.45 * sin(uAika * 9.0 + vMaailma.y * 3.1 + vMaailma.x) * sin(uAika * 5.3 + vMaailma.z * 1.3);
    totalEmissiveRadiance += vec3(2.4, 0.8, 0.2) * min(pg, 1.6) * kyti2;
  }` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // weathering (käyttäjä: "hinkkaa tekstuureja"; references: grimy concrete): rain streaks running down from the roof
  // edge and window lines, soot and splash-back along the base, damp blotches; roofs get dark patches
  vec3 wp = vMaailma;
  vec3 tn = normalize(cross(dFdx(wp), dFdy(wp)));
  float seina = 1.0 - smoothstep(0.5, 0.8, abs(tn.y));
  float raita = vkohina(vec3(wp.x * 2.3, wp.y * 0.085, wp.z * 2.3)) * 0.65 + vkohina(vec3(wp.x * 6.1, wp.y * 0.3, wp.z * 6.1)) * 0.35;
  raita = smoothstep(0.42, 0.92, raita);
  float ylhaalta = smoothstep(uKorkeus - 10.0, uKorkeus - 0.4, wp.y);
  float kerrosraja = smoothstep(0.55, 1.0, fract(wp.y / 2.9 + 0.12)) * 0.35;
  float alhaalta = 1.0 - smoothstep(0.0, 2.6, wp.y);
  float _tahra2 = vkohina(wp * 1.7);
  float tahra = vkohina(wp * 0.33) * 0.7 + _tahra2 * 0.3;
  float lika = seina * (raita * (0.3 + 0.7 * max(ylhaalta, kerrosraja)) * 0.6 + alhaalta * (0.35 + 0.5 * tahra) + smoothstep(0.62, 0.95, tahra) * 0.25)
             + (1.0 - seina) * smoothstep(0.45, 0.95, tahra) * 0.5;
  lika = clamp(lika * uLika, 0.0, 0.8);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.385, 0.36), lika);
  hehkuReuna = reuna;
  if (murtuma < 1.2) {   // along the break: bare concrete, dust and soot (no ember line, holes and fires glow instead)
    float m = 1.0 - smoothstep(0.0, 1.2, murtuma);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.24) * (0.35 + 0.9 * kevytKohina(vMaailma * 2.6)), m * 0.85);
  }
  if (uPalaN > 0 && !gl_FrontFacing) {   // looking into the cut building: wallpaper room by room, floor edges between
    float k = floor(vMaailma.y / 2.9);
    float v = hash3(vec3(k, floor((vMaailma.x + vMaailma.z) / 3.2), 1.0));
    vec3 huone = v < 0.25 ? vec3(0.4, 0.33, 0.17) : v < 0.5 ? vec3(0.17, 0.24, 0.28) : v < 0.75 ? vec3(0.32, 0.14, 0.1) : vec3(0.36, 0.34, 0.3);
    if (fract(vMaailma.y / 2.9) < 0.09) huone = vec3(0.1);
    diffuseColor.rgb = huone * (0.65 + 0.35 * vkohina(vMaailma * 1.5));
  }
  ${lasi ? '' : `{ // cracks run out from every hole and along a part about to give way: thin dark lines, densest at the rim
    float alue = max(1.0 - smoothstep(0.3, 5.5, reuna), 1.0 - smoothstep(0.4, 3.5, murtuma)) * seina;
    if (alue > 0.0) {
      float r1 = abs(vkohina(wp * vec3(0.55, 0.9, 0.55) + 17.0) - 0.5), r2 = abs(vkohina(wp * 1.7 + 5.0) - 0.5);
      float viiva = (1.0 - smoothstep(0.0, 0.01 + 0.016 * alue, r1)) + 0.7 * (1.0 - smoothstep(0.0, 0.012, r2)) * smoothstep(0.35, 0.7, alue);
      diffuseColor.rgb *= 1.0 - 0.8 * clamp(viiva, 0.0, 1.0) * alue;
    }
  }`}
  float noki = 1.0 - smoothstep(0.0, 1.0 + 1.6 * _rn, reuna);   // the soot reaches out unevenly
  float pilkku = _tahra2;   // blotches (the weathering's own 60 cm noise, free), not 77 cm squares
  diffuseColor.rgb *= mix(1.0, 0.16 + 0.1 * pilkku, noki);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.47, 0.44) * (0.75 + 0.5 * pilkku), uVaurio);
  // staged damage: the facade spalls off in patches as the building weakens -> raw concrete with a dark broken rim
  ${lasi ? '' : `{
    float lk = vkohina(wp * 0.42) * 0.62 + vkohina(wp * 1.9) * 0.38;
    float raja = 1.02 - uVaurio * 0.62;
    float lohk = smoothstep(raja, raja + 0.035, lk) * seina;
    float rim = smoothstep(raja - 0.05, raja, lk) * (1.0 - lohk) * seina;
    if (lohk > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.35, 0.33) * (0.7 + 0.5 * kevytKohina(wp * 3.1)), lohk * 0.9);
    diffuseColor.rgb *= 1.0 - 0.55 * rim;
  }`}
  // scorch climbing the wall above every fire
  for (int i = 0; i < 4; i++) {
    vec4 pq = uPalot[i]; if (pq.w <= 0.0) continue;
    float pdy = vMaailma.y - pq.y;
    float ps = (1.0 - smoothstep(0.0, 1.6 + max(pdy, 0.0) * 0.35, length(vMaailma.xz - pq.xz))) * smoothstep(-1.0, 0.5, pdy) * (1.0 - smoothstep(4.0, 11.0, pdy));
    diffuseColor.rgb *= 1.0 - 0.8 * ps * min(pq.w, 1.0) * (0.75 + 0.25 * pilkku);
  }${lasi ? `
  // staged damage: windows break one by one as the building loses strength (a per-window hash against the damage)
  rikkiLasi = step(hash3(floor(vMaailma * vec3(0.55, 0.7, 0.55))), uVaurio * 1.6 - 0.15);
  rikkiLasi = max(rikkiLasi, step(uKetju + hash3(floor(vec3(vMaailma.x, vMaailma.y + uLasku, vMaailma.z) * vec3(0.55, 0.7, 0.55))) * 1.5, vMaailma.y + uLasku));   // windows popping floor by floor from the top
  float siru = rikkiLasi > 0.0 ? smoothstep(0.62, 0.68, kevytKohina(vMaailma * 5.0) * 0.72 + kevytKohina(vMaailma * 14.0) * 0.28) : 0.0;   // shards left hanging in the frame catch the light (jagged, not 23 cm squares)
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.025, 0.025, 0.03), vec3(0.3, 0.34, 0.37), siru * 0.5), rikkiLasi);` : ''}
  if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.17, 0.15, 0.13) * (0.55 + 0.45 * kevytKohina(vMaailma * 0.8));${RONTGEN_VARI}`);
    talo.koukku?.(sh, mat);   // kartta.js: the facade's own look (roof felt, panel tones) under the weathering above
  };
  m.customProgramCacheKey = () => 'talo-reiat-lika10-' + (mat.map ? 'k' : 'e') + (lasi ? 'l' : '') + (seg ? 's' : '') + (talo.koukku ? talo.koukku.avain(mat) : '');
  return m;
}

export class Tuho {
  constructor(kartta, efektit, scene, navi, pd) {
    this.k = kartta; this.ef = efektit; this.navi = navi;
    efektit.kartta ??= kartta;   // the cannon pits look up the ground under them (efektit.js Kraatterit)
    this.tapahtumat = [];
    // rubble
    this.raunioMax = 30000;
    // rubble: angular lumps (this.raunio), snapped slabs and bent rebar
    const murskaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    [this.raunio, this.laatta, this.rauta] = [[lohkareGeo(), this.raunioMax], [laattaGeo(), 12000], [rautaGeo(), 2500]].map(([g, max]) => {
      const m = new THREE.InstancedMesh(g, murskaMat, max);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(m);
      return m;
    });
    this.romahtavat = [];
    this.viiveet = [];
    this.sisus = new Sisukset(scene);
    this.sisus.elama = new SisusElama(scene, efektit);
    this.herkut = new Herkut(this);
    this.patchaa = patchaa; this.KOHINA = KOHINA;

    // doors per building (navi doors + capture data doors)
    const ovet = new Map();
    const lisaaOvi = (id, x, z) => { if (!ovet.has(id)) ovet.set(id, []); ovet.get(id).push({ x, z }); };
    for (const o of kartta.navi.ovet) lisaaOvi(o.talo.split(' ')[0], o.p[0], -o.p[1]);
    for (const v of pd.vallattavat_talot) for (const o of v.ovet) lisaaOvi(v.id, o.p[0] + (o.ulos ? o.ulos[0] : 0) * 0.8, -(o.p[1] + (o.ulos ? o.ulos[1] : 0) * 0.8));

    for (const t of kartta.taloLista) {
      const b = t.bbox;
      const ala = (b.x1 - b.x0) * (b.z1 - b.z0) * 0.72;
      const kerrokset = Math.max(1, Math.round(t.korkeus / 2.9));
      const perus = clamp(ala * t.korkeus * TALO.hp_kerroin, TALO.hp_min, TALO.hp_max);
      // big buildings take far more (käyttäjä: "isot talot vois olla kestävempiä")
      const iso = clamp((perus - 2000) / 12000, 0, 1);
      t.hpMax = perus * (TALO.kesto_pieni + (TALO.kesto_iso - TALO.kesto_pieni) * iso) * (PAAMAJA.includes(t.id) ? TALO.paamaja_kerroin : 1);
      t.iso = perus > 3000;
      t.vaiheet = t.korkeus > 8 && t.iso ? TALO.vaiheet_iso : t.korkeus > 5.5 ? TALO.vaiheet_keski : TALO.vaiheet_pieni;
      t.hp = t.hpMax;
      t.paikat = clamp(Math.round(ala * kerrokset / TALO.varuskunta_m2), 2, TALO.varuskunta_max);
      t.sisalla = [];
      t.reiat = [];
      t.u = { uReiat: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uReikia: { value: 0 }, uVaurio: { value: 0 },
        uKorkeus: { value: t.korkeus }, uLika: { value: 0.7 + R() * 0.6 }, uPalaa: { value: 0 },
        uPalot: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
        uPalat: { value: Array.from({ length: PALAT_MAX }, () => new THREE.Vector4()) }, uPalaN: { value: 0 }, uLasku: { value: 0 }, uKetju: { value: 9999 }, uKunto: { value: 1 } };
      t.palot = [];
      t.romahtanut = false; t.raunio = 3.2;
      // colour for dust/rubble from the facade materials
      t.vari = [0.6, 0.58, 0.55];
      const nimet = [];
      const korvaa = (mesh) => {
        const vaihda = (mat) => { nimet.push(mat.name || ''); return patchaa(mat, t); };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(vaihda) : vaihda(mesh.material);
      };
      for (const lista of [t.ala, t.yla, t.koko, t.muut]) for (const m of lista) korvaa(m);
      for (const [re, c] of PALETTI) if (nimet.some((n) => re.test(n))) { t.vari = c; break; }
      t.korosteet = KOROSTEET.filter(([re]) => nimet.some((n) => re.test(n))).map(([, c]) => c);
      t.pinta = nimet.some((n) => /Poimupelti/.test(n)) && !nimet.some((n) => /Tiili|Betoni|Pesubetoni/.test(n)) ? 'pelti'
        : nimet.some((n) => /Tiili/.test(n)) ? 'tiili' : nimet.some((n) => /Lauta|Puu/.test(n)) && !nimet.some((n) => /Betoni|Tiili/.test(n)) ? 'puu' : 'betoni';
      // doors: snap to walkable cells next to the building
      const oo = (ovet.get(t.id) || []).map((o) => navi.lahin(o.x, o.z, 6)).filter(Boolean);
      if (!oo.length) {
        const p = navi.lahin(t.x, b.z1 + 2, 30) || navi.lahin(t.x, t.z, 40);
        if (p) oo.push(p);
      }
      t.ovet = oo;
    }

    // destructible props: spatial index + make sure instance colours exist (no shader recompiles mid-game)
    this.esineet = new Map();
    const valk = new THREE.Color(1, 1, 1);
    const tehty = new Set();
    for (const e of kartta.tuhottavat) {
      for (const im of e.im) if (!tehty.has(im)) { tehty.add(im); if (!im.instanceColor) { for (let i = 0; i < im.count; i++) im.setColorAt(i, valk); im.instanceColor.needsUpdate = true; } }
      const a = this._avain(e.x, e.z);
      if (!this.esineet.has(a)) this.esineet.set(a, []);
      this.esineet.get(a).push(e);
    }
    this.murskaVari = murskaVari;
    this.sortuma = new Sortumat(this, scene);
    this.vaiheet = new Vaiheet(this, scene);
    this.rontgen = new Rontgen(this, scene);
    this.autopalo = new Autopalo(this, scene);
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._apu = new THREE.Matrix4(); this.liikkuvat = new Set(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._ax = new THREE.Vector3();
  }

  _avain(x, z) { return Math.floor(x / 8) * 10000 + Math.floor(z / 8); }
  _esineetLahella(x, z, r, fn) {
    for (let ix = Math.floor((x - r) / 8); ix <= Math.floor((x + r) / 8); ix++)
      for (let iz = Math.floor((z - r) / 8); iz <= Math.floor((z + r) / 8); iz++) {
        const s = this.esineet.get(ix * 10000 + iz);
        if (s) for (const e of s) { const d = Math.hypot(e.x - x, e.z - z); if (d < r) fn(e, d); }
      }
  }

  // ------------------------------------------------------------------------------------------- holes and damage
  /** n = wall normal at p (guessed from the building's shape when not given). A new hole opens in jolts (vaiheet.js). */
  lisaaReika(t, p, sade, n = null) {
    const r = t.reiat;
    if (r.length < MAX) {
      const h = { x: p.x, y: p.y, z: p.z, s: t.romahtanut ? sade : sade * 0.55, s1: sade };
      r.push(h);
      if (t.romahtanut) { this._paivitaReiat(t); return; }
      if (!n) {
        const b = t.bbox, dx = (p.x - t.x) / ((b.x1 - b.x0) || 1), dz = (p.z - t.z) / ((b.z1 - b.z0) || 1);
        n = p.y > this.k.lattia(t, p.x, p.z) - 0.6 ? { x: 0, y: 1, z: 0 } : Math.abs(dx) > Math.abs(dz) ? { x: Math.sign(dx), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(dz) || 1 };
      }
      this.vaiheet.reika(t, h, { x: n.x, y: n.y, z: n.z });
    } else {
      let paras = r[0], pd = Infinity;
      for (const h of r) { const d = Math.hypot(h.x - p.x, h.y - p.y, h.z - p.z); if (d < pd) { pd = d; paras = h; } }
      paras.x = (paras.x + p.x) / 2; paras.y = (paras.y + p.y) / 2; paras.z = (paras.z + p.z) / 2;
      paras.s = Math.min(6, Math.max(paras.s, sade) + sade * 0.35);
    }
    this._paivitaReiat(t);
  }
  _paivitaReiat(t) {
    t.reiat.forEach((h, i) => t.u.uReiat.value[i].set(h.x, h.y, h.z, h.s));
    t.u.uReikia.value = t.reiat.length;
  }
  /** The cut-away parts as the shader sees them: a part that is still coming down shows its moving break line (yNyt). */
  _paivitaPalat(t) {
    t.palat.forEach((p, i) => t.u.uPalat.value[i].set(p.x, p.z, p.r, p.yNyt ?? p.y));
    t.u.uPalaN.value = t.palat.length;
  }

  /** Damage a building. piste/normaali = impact on its surface (makes a hole). Returns the damage done. */
  vahingoita(t, maara, piste = null, normaali = null, laji = 'kranaatti') {
    if (t.romahtanut || maara <= 0) return 0;
    if (laji === 'palo' && t.iso) {   // fire alone guts a big building but does not flatten it
      const lattia = t.hpMax * TALO.palo_lattia;
      if (t.hp - maara < lattia) {
        maara = Math.max(0, t.hp - lattia);
        if (!t._hiipuu) { t._hiipuu = true; for (const p of t.palot) p.kesto = p.ika + 30 + R() * 40; }
        if (maara <= 0) return 0;
      }
    } else if (laji !== 'palo') t._hiipuu = false;
    if (piste) t._osumaKohta = { x: piste.x, y: piste.y, z: piste.z };
    t.hp -= maara;
    const vaurio = clamp(1 - t.hp / t.hpMax, 0, 1);
    t.u.uVaurio.value = Math.max(t.u.uVaurio.value, vaurio * 0.75);   // never un-break windows the shock wave took
    if (piste) {
      const sade = RAJAHTEET[laji]?.reika ?? 1.2;
      this.lisaaReika(t, piste, sade, normaali);
      if (normaali && piste.y < t.korkeus - 0.4) this.sisus.seina(t, piste, normaali, sade, (x, z) => this._sisalla(t, x, z));
      if (normaali && this.fys && piste.y > 2.8 && sade >= 1.2 && R() < 0.4) this._parveke(t, piste, normaali);
      if (this.ef.aani) this.ef.aani.talonReika(piste.x, piste.y, piste.z, laji);
      // wall chunks fall out of the hole + dust pours down the facade
      const n = Math.round(4 + sade * 4);
      for (let i = 0; i < n; i++) {
        const nx = normaali ? normaali.x : 0, nz = normaali ? normaali.z : 0;
        if (this.fys && i < n * 0.7) {
          const hk = 0.12 + R() * 0.28 * sade;
          const tm = 0.6 + R() * 0.5;
          this.fys.pala({ x: piste.x + nx * 0.7 + (R() - 0.5) * sade, y: piste.y + (R() - 0.5) * sade, z: piste.z + nz * 0.7 + (R() - 0.5) * sade,
            hx: hk, hy: hk * (0.4 + R() * 0.5), hz: hk * (0.6 + R() * 0.6), vx: nx * (2 + R() * 6) + (R() - 0.5) * 3, vy: R() * 3, vz: nz * (2 + R() * 6) + (R() - 0.5) * 3,
            vari: i % 3 ? [t.vari[0] * tm, t.vari[1] * tm, t.vari[2] * tm] : [0.36 * tm, 0.35 * tm, 0.33 * tm] });   // every third one bare concrete
          continue;
        }
        this.ef.romuKappale(piste.x + (R() - 0.5) * sade, piste.y + (R() - 0.5) * sade, piste.z + (R() - 0.5) * sade,
          nx * (2 + R() * 5) + (R() - 0.5) * 3, R() * 3, nz * (2 + R() * 5) + (R() - 0.5) * 3, 0.2 + R() * 0.45 * sade, t.vari, 40);
      }
      // window glass: some facade hits blow out a window -> glittering shards rain down
      this.herkut.osuma(t, piste, normaali, laji);
      if (piste.y > 1.5 && R() < 0.4) this._lasisade(piste, normaali ? normaali.x : 0, normaali ? normaali.z : 0);
      if (piste.y > 1.5 && (laji === 'tykki' || laji === 'raketti' || laji === 'kranaatti' || laji === 'sinko')) this._puhallus(t, piste, laji);
      if (piste.y > 2) for (let i = 0; i < 6; i++) {
        this.ef.savu.lisaa({ x: piste.x + (normaali ? normaali.x : 0) * 0.8, y: piste.y - R() * 2, z: piste.z + (normaali ? normaali.z : 0) * 0.8,
          vy: -1.5 - R() * 2, vastus: 0.8, elin: 5 + R() * 4, k0: 1, k1: 3.5, a: 0.7, hav: 0.4, c0: t.vari, maa: true });
      }
    }
    if (vaurio > TALO.palaa && t.palot.length < 1 + Math.floor((vaurio - TALO.palaa) * 6)) this._sytyta(t, vaurio);
    for (const p of t.palot) p.teho = clamp(0.3 + vaurio, 0.3, 1.3);
    // staged collapse: a part of the building comes down where it was last hit (one per hit)
    if (t.hp > 0 && (t._vaihe || 0) < t.vaiheet.length && vaurio > t.vaiheet[t._vaihe || 0]) lohkaise(this, t, t._osumaKohta, murskaVari);
    while (t.hp > 0 && !t.palat && (t._kattoja || 0) < (vaurio > 0.72 ? 2 : vaurio > 0.45 ? 1 : 0)) this._kattoSortuu(t);
    if (t.hp <= 0) this.romahda(t);
    return maara;
  }

  /** A heavy hit's blast travels through the floor: dust bursts out of a few other windows around the same height. */
  _puhallus(t, piste, laji) {
    const b = t.bbox, r = Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.8 + 6;
    let n = laji === 'raketti' ? 4 : laji === 'sinko' ? 1 : 2 + (R() < 0.5 ? 1 : 0);
    const c = [t.vari[0] * 0.7 + 0.12, t.vari[1] * 0.7 + 0.11, t.vari[2] * 0.7 + 0.1];
    for (let i = 0, yritykset = n * 2; i < yritykset && i < 8; i++) {
      const a = R() * 6.283, y = clamp(piste.y + (R() - 0.5) * 3, 1.2, t.korkeus - 1);
      const o = this.k.osuma(t.x + Math.cos(a) * r, y, t.z + Math.sin(a) * r, t.x, y, t.z, null, true);
      if (!o || o.talo !== t || Math.hypot(o.piste.x - piste.x, o.piste.z - piste.z) < 4) continue;
      const nx = o.normaali ? o.normaali.x : 0, nz = o.normaali ? o.normaali.z : 0;
      for (let k = 0; k < 3; k++)
        this.ef.savu.lisaa({ x: o.piste.x + nx * 0.5, y: o.piste.y + (R() - 0.5) * 0.6, z: o.piste.z + nz * 0.5,
          vx: nx * (2.5 + R() * 2.5), vy: R() * 0.6, vz: nz * (2.5 + R() * 2.5), vastus: 2.2,
          elin: 2.5 + R() * 2, k0: 0.5, k1: 2.2 + R(), a: 0.5, hav: 0.35, c0: c, maa: true });
      if (--n <= 0) break;
    }
  }

  /** Buildings under 30 % hp creak before they go: chunks and dust keep dropping from the upper holes (or the roof
   *  edge), more often the weaker the building. A visual warning to get the garrison out. */
  _narise(dt) {
    this._narinaAj = (this._narinaAj || 0) - dt;
    if (this._narinaAj > 0) return;
    this._narinaAj = 0.25;
    for (const t of this.k.taloLista) {
      if (t.romahtanut || t.hp > t.hpMax * 0.3) continue;
      t._narina = (t._narina ?? R() * 1.5) - 0.25;
      if (t._narina > 0) continue;
      const heikko = clamp(1 - t.hp / (t.hpMax * 0.3), 0, 1);
      t._narina = 2.4 - heikko * 1.6 + R() * 1.2;
      const ylat = t.reiat.filter((h) => h.y > 2.5);
      const h = ylat.length ? ylat[Math.floor(R() * ylat.length)] : null;
      const b = t.bbox;
      let x, y, z, nx, nz;
      if (h) {
        x = h.x; y = h.y; z = h.z;
        const dx = h.x - t.x, dz = h.z - t.z, l = Math.hypot(dx, dz) || 1; nx = dx / l; nz = dz / l;
      } else {   // no holes up there: the roof edge crumbles
        const puoli = Math.floor(R() * 4), f = 0.1 + R() * 0.8;
        if (puoli === 0) { x = b.x0 + (b.x1 - b.x0) * f; z = b.z0; nx = 0; nz = -1; }
        else if (puoli === 1) { x = b.x0 + (b.x1 - b.x0) * f; z = b.z1; nx = 0; nz = 1; }
        else if (puoli === 2) { x = b.x0; z = b.z0 + (b.z1 - b.z0) * f; nx = -1; nz = 0; }
        else { x = b.x1; z = b.z0 + (b.z1 - b.z0) * f; nx = 1; nz = 0; }
        y = t.korkeus - 0.4;
      }
      for (let i = 0; i < 2 + Math.round(heikko * 3); i++)
        this.ef.romuKappale(x + nx * 0.4 + (R() - 0.5) * 1.2, y + (R() - 0.5) * 0.8, z + nz * 0.4 + (R() - 0.5) * 1.2,
          nx * (0.5 + R() * 1.5), R() * 0.5, nz * (0.5 + R() * 1.5), 0.1 + R() * 0.3, t.vari, 20);
      for (let i = 0; i < 3; i++)
        this.ef.savu.lisaa({ x: x + nx * 0.6, y: y - R(), z: z + nz * 0.6, vy: -1.2 - R() * 1.5, vastus: 0.9, elin: 3 + R() * 2.5, k0: 0.6, k1: 2.4, a: 0.45, hav: 0.4, c0: t.vari, maa: true });
      if (this.fys && R() < 0.25 + heikko * 0.3) {
        const hk = 0.25 + R() * 0.35, tm = 0.6 + R() * 0.4;
        this.fys.pala({ x: x + nx * 0.8, y, z: z + nz * 0.8, hx: hk, hy: hk * (0.4 + R() * 0.4), hz: hk * (0.6 + R() * 0.6), vx: nx * (0.5 + R()), vy: 0, vz: nz * (0.5 + R()),
          vari: [t.vari[0] * tm, t.vari[1] * tm, t.vari[2] * tm] });
      }
      this.ef.aani?.narahdus?.(x, y, z, heikko);   // optional hook for the sound engine
    }
  }

  _sytyta(t, vaurio) {
    // burn at a hole if there is one, else on the roof
    const h = t.reiat.length ? t.reiat[Math.floor(R() * t.reiat.length)] : null;
    const b = t.bbox;
    let x = h ? h.x : b.x0 + (b.x1 - b.x0) * (0.2 + R() * 0.6), z = h ? h.z : b.z0 + (b.z1 - b.z0) * (0.2 + R() * 0.6);
    let y = h ? h.y : t.korkeus;
    if (h) {
      const nx = (x - t.x) / ((b.x1 - b.x0) || 1), nz = (z - t.z) / ((b.z1 - b.z0) || 1), l = Math.hypot(nx, nz) || 1;
      x += nx / l * 0.7; z += nz / l * 0.7;
    }
    if (this.k.poissa(t, x, y, z)) y = this.k.lattia(t, x, z) + 0.3;
    t.palot.push(this.ef.lahde({ laji: 'palo', x, y, z, sade: 2.2, teho: 0.3 + vaurio }));
    this.ef.noki.lisaa(x, z, 5 + R() * 4);
  }

  /** One more floor of a sinking building gives way: dust jets out all round at the crush line, chunks spill out. */
  _kerrosPettaa(t, s) {
    const b = t.bbox, rx = (b.x1 - b.x0) / 2, rz = (b.z1 - b.z0) / 2, y = t.leikkaus + 0.6, n = Math.round(clamp((rx + rz) * 1.5, 20, 80));
    const c = [t.vari[0] * 0.5 + 0.05, t.vari[1] * 0.49 + 0.05, t.vari[2] * 0.47 + 0.045];
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, px = t.x + Math.cos(a) * rx * 1.02, pz = t.z + Math.sin(a) * rz * 1.02, nop = 9 + R() * 9;
      if (!this._sisalla(t, px - Math.cos(a) * 1.5, pz - Math.sin(a) * 1.5)) continue;
      this.ef.savu.lisaa({ x: px, y: y + R() * 1.4, z: pz, vx: Math.cos(a) * nop, vy: 0.3 + R(), vz: Math.sin(a) * nop, vastus: 1.6, nousu: 0.15,
        elin: 6 + R() * 6, k0: 1.6, k1: 6.5 + R() * 4.5, a: 0.55, hav: 0.35, c0: c, c1: [c[0] * 1.08, c[1] * 1.08, c[2] * 1.08], maa: true, tuuli: 0.6 });
      if (i % 6 === 0) this.ef.pilvet.lisaa({ x: px, y: y + 0.5, z: pz, vx: Math.cos(a) * nop * 0.7, vy: 0.6 + R(), vz: Math.sin(a) * nop * 0.7, vastus: 1.4, nousu: 0.08,
        elin: 5 + R() * 4, k0: 1.4, k1: 3.5 + R() * 2, a: 0.6, hav: 0.4, litea: 0.7, c0: c, c1: [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1], maa: true });
      if (i % 4 === 0) this.ef.romuKappale(px, y + R(), pz, Math.cos(a) * (3 + R() * 6), 1 + R() * 3, Math.sin(a) * (3 + R() * 6), 0.18 + R() * 0.4, t.vari, 22);
    }
    this.ef.tarisee = Math.min(3, this.ef.tarisee + 0.45 * (1 - s * 0.5));
    this.ef.aani?.kerros?.(t.x, t.z, s, Math.max(rx, rz));   // a storey gives way: its own slam and grind (äänisessio)
  }

  /** Fire spreads window to window from the fires inside (käyttäjä 17.12.: "tuleen varsinkin"): flames lash out of
   *  the windows nearest the fires, one more every few seconds, and die with the fires or the wall they are in. */
  _ikkunaPalot(t, dt) {
    const lista = (t.ikkunaPalot ??= []);
    for (let i = lista.length - 1; i >= 0; i--) {
      const q = lista[i];
      if (q.poistettu || (!q.sammuu && this.k.poissa(t, q.x, q.y, q.z))) { q.poistettu = true; lista.splice(i, 1); }
    }
    const palot = t.palot.filter((p) => !p.poistettu && !(p.kesto && p.ika > p.kesto));
    if (!palot.length) { for (const q of lista) q.sammuu ??= q.ika; return; }
    t._ikkunaAj = (t._ikkunaAj ?? 1 + R() * 2) - dt;
    if (t._ikkunaAj > 0) return;
    t._ikkunaAj = 2.5 + R() * 4;
    const vaurio = clamp(1 - t.hp / t.hpMax, 0, 1), tavoite = Math.min(7, Math.round(palot.length * 1.4 + vaurio * 3));
    if (lista.length >= tavoite) return;
    if (!t._ikkunaEhd || AIKA.value > (t._ikkunaEhdAika ?? 0)) { t._ikkunaEhd = this.herkut._ikkunat(t, 16); t._ikkunaEhdAika = AIKA.value + 20; }
    for (const w of t._ikkunaEhd) {
      const d = Math.min(...palot.map((p) => Math.hypot(p.x - w.x, (p.y - w.y) * 1.6, p.z - w.z)));
      if (d > 13 || lista.some((q) => Math.hypot(q.x - w.x, q.y - w.y, q.z - w.z) < 2.5) || this.k.poissa(t, w.x, w.y, w.z)) continue;
      lista.push(this.ef.lahde({ laji: 'ikkunapalo', x: w.x, y: w.y, z: w.z, nx: w.nx, nz: w.nz, teho: clamp(0.5 + vaurio, 0.5, 1.2) }));
      if (R() < 0.7) this._lasisade(w, w.nx, w.nz);   // the heat bursts the pane
      return;
    }
  }

  /** Explosion at (x, y, z). suora = building that was hit directly (with surface point/normal). */
  rajahdys(x, y, z, laji, suora = null, normaali = null) {
    const r = RAJAHTEET[laji];
    const sade = r.sade * 1.3;
    const tulos = [];
    if (laji === 'raketti' && !suora && y < 1.5) this._kraateri(x, z);
    this.sortuma.isku(x, y, z, laji);   // load-bearing anchors of the towers
    (this.piiput ??= luoPiiput(this))?.isku(x, y, z, laji);   // the heating plant chimney
    for (const t of this.k.taloLista) {
      if (t.romahtanut) continue;
      const b = t.bbox;
      const cx = clamp(x, b.x0, b.x1), cy = clamp(y, 0, t.korkeus), cz = clamp(z, b.z0, b.z1);
      let d = Math.hypot(x - cx, y - cy, z - cz);
      if (t === suora) d = 0;
      if (d > sade) continue;
      const maara = r.talo * Math.pow(1 - d / sade, 1.5) * (0.85 + R() * 0.3);
      let piste = null, n = normaali;
      if (t === suora) piste = new THREE.Vector3(x, y, z);
      else if (d < r.reika + 1.5 && t.bvh) {
        // ground blast next to the wall: find the wall point
        const o = this.k.osuma(x, Math.max(y, 0.8), z, cx + (cx - x) * 0.2 + (t.x - cx) * 0.05, Math.max(cy, 0.8), cz + (cz - z) * 0.2 + (t.z - cz) * 0.05, null, true);
        if (o && o.talo === t) { piste = o.piste; n = o.normaali; }
      }
      const tehty = this.vahingoita(t, maara, piste, n, laji);
      if (tehty > 0) tulos.push({ talo: t, maara: tehty, osuus: tehty / r.talo });
    }
    // props
    this._esineetLahella(x, z, r.sade * 1.25, (e, d) => this._esine(e, d / (r.sade * 1.25), x, z, laji));
    this.autopalo.isku(x, y, z, r.talo, r.sade);
    return tulos;
  }

  // ------------------------------------------------------------------------------------------- props
  _asetaMatriisi(e, M) {
    for (let k = 0; k < e.im.length; k++) {
      const m = this._m2.copy(M);
      if (e.rel[k]) m.multiply(e.rel[k]);
      e.im[k].setMatrixAt(e.i, m);
      e.im[k].instanceMatrix.needsUpdate = true;
    }
  }
  _asetaVari(e, r, g, b) {
    const c = new THREE.Color(r, g, b);
    for (const im of e.im) { im.setColorAt(e.i, c); im.instanceColor.needsUpdate = true; }
  }
  _piilota(e) { this._asetaMatriisi(e, this._m.makeScale(0, 0, 0)); }

  // ------------------------------------------------------------------------------------------- prop physics
  /** Topple around the base, away from (bx, bz): gravity torque on a rod, bounce when the crown hits the ground. */
  _kaadu(e, bx, bz, w0, max, L) {
    if (e.fys && !e.fys.valmis) return;
    const dx = e.x - bx, dz = e.z - bz, l = Math.hypot(dx, dz) || 1;
    e.fys = { laji: 'kaatuu', ax: new THREE.Vector3(dz / l, 0, -dx / l), dx: dx / l, dz: dz / l, th: 0.025, w: w0, max, L, osui: false, valmis: false };
    if (this.ef.aani) this.ef.aani.kaatuu(e.x, e.z, e.laji, w0);
    this.liikkuvat.add(e);
  }
  /** Sway (trees near a blast that stay standing). */
  _heilu(e, bx, bz, A) {
    if (e.fys && !e.fys.valmis) return;
    const dx = e.x - bx, dz = e.z - bz, l = Math.hypot(dx, dz) || 1;
    e.fys = { laji: 'heiluu', ax: new THREE.Vector3(dz / l, 0, -dx / l), A, t: 0, valmis: false };
    this.liikkuvat.add(e);
  }
  /** Throw a rigid body (car, bench, bike, fence panel): gravity, spin, bounces with friction, settles. */
  _lennata(e, bx, bz, voima) {
    if (this.fys) {
      const dx = e.x - bx, dz = e.z - bz, l = Math.hypot(dx, dz) || 1;
      const raskas = e.laji === 'auto' || e.laji === 'katos';
      const vh = voima * (raskas ? 5 : 9) * (0.6 + R() * 0.6), vy = voima * (raskas ? 6 : 8) * (0.6 + R() * 0.6), sp = voima * (raskas ? 2.5 : 7);
      return this.fys.heita(e, dx / l * vh, vy, dz / l * vh, (R() - 0.5) * sp + dz / l * sp * 0.6, (R() - 0.5) * sp * 0.4, (R() - 0.5) * sp - dx / l * sp * 0.6);
    }
    if (this.liikkuvat.size > 90) return false;
    const g = e.im[0].geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    const c = bb.getCenter(new THREE.Vector3()).applyMatrix4(e.perus);
    const dx = c.x - bx, dz = c.z - bz, l = Math.hypot(dx, dz) || 1;
    const raskas = e.laji === 'auto' || e.laji === 'katos';
    const vh = voima * (raskas ? 3.5 : 8) * (0.6 + R() * 0.6), vy = voima * (raskas ? 4.5 : 7) * (0.6 + R() * 0.6);
    const spin = voima * (raskas ? 2.2 : 6);
    e.fys = {
      laji: 'lentaa', p: c.clone(), p0: c.clone(), v: new THREE.Vector3(dx / l * vh, vy, dz / l * vh), q: new THREE.Quaternion(),
      w: new THREE.Vector3((R() - 0.5) * spin + dz / l * spin * 0.6, (R() - 0.5) * spin * 0.5, (R() - 0.5) * spin - dx / l * spin * 0.6),
      bb, valmis: false, lepo: 0, raskas,
    };
    this.liikkuvat.add(e);
    return true;
  }
  _paivitaFysiikka(dt) {
    const M = this._m, A = this._m2;
    const kulmat = this._kulmat || (this._kulmat = Array.from({ length: 8 }, () => new THREE.Vector3()));
    for (const e of this.liikkuvat) {
      const f = e.fys;
      if (f.laji === 'kaatuu') {
        f.w += 1.5 * 9.8 / f.L * Math.sin(f.th) * dt;
        f.th += f.w * dt;
        if (f.th >= f.max) {
          f.th = f.max;
          if (f.w > 0.45) {
            if (!f.osui) {
              f.osui = true;
              if (this.ef.aani) this.ef.aani.kaatuuMaahan(e.x + f.dx * f.L * 0.75, e.z + f.dz * f.L * 0.75, e.laji, f.L);
              const kx = e.x + f.dx * f.L * 0.75, kz = e.z + f.dz * f.L * 0.75;
              for (let i = 0; i < 7; i++) this.ef.savu.lisaa({ x: kx + (R() - 0.5) * f.L * 0.5, y: 0.6, z: kz + (R() - 0.5) * f.L * 0.5, vx: (R() - 0.5) * 3, vy: 0.6 + R(), vz: (R() - 0.5) * 3, vastus: 2, elin: 3 + R() * 2, k0: 0.8, k1: 3, a: 0.55, hav: 0.3, c0: [0.5, 0.46, 0.4], maa: true });
              for (let i = 0; i < 4; i++) this.ef.romuKappale(kx, 0.5, kz, (R() - 0.5) * 4, 1 + R() * 2, (R() - 0.5) * 4, 0.12 + R() * 0.15, [0.25, 0.3, 0.18]);
            }
            f.w = -f.w * 0.22;
          } else { f.w = 0; f.valmis = true; }
        }
        this._q.setFromAxisAngle(f.ax, f.th);
        M.makeTranslation(e.x, e.y, e.z).multiply(A.makeRotationFromQuaternion(this._q)).multiply(this._apu.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus);
        this._asetaMatriisi(e, M);
      } else if (f.laji === 'heiluu') {
        f.t += dt;
        const th = f.A * Math.sin(f.t * 5.5) * Math.exp(-f.t * 1.6);
        this._q.setFromAxisAngle(f.ax, th);
        M.makeTranslation(e.x, e.y, e.z).multiply(A.makeRotationFromQuaternion(this._q)).multiply(this._apu.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus);
        this._asetaMatriisi(e, M);
        if (f.t > 3) { f.valmis = true; this._asetaMatriisi(e, e.perus); }
      } else if (f.laji === 'lentaa') {
        f.v.y -= 9.8 * dt;
        f.p.addScaledVector(f.v, dt);
        const wl = f.w.length();
        if (wl > 1e-4) { this._q.setFromAxisAngle(this._ax.copy(f.w).multiplyScalar(1 / wl), wl * dt); f.q.premultiply(this._q).normalize(); }
        M.makeTranslation(f.p.x, f.p.y, f.p.z).multiply(A.makeRotationFromQuaternion(f.q)).multiply(this._apu.makeTranslation(-f.p0.x, -f.p0.y, -f.p0.z)).multiply(e.perus);
        // lowest corner of the bounding box
        const b = f.bb;
        let k = 0, alin = Infinity;
        for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 2; iy++) for (let iz = 0; iz < 2; iz++) {
          const v = kulmat[k++].set(ix ? b.max.x : b.min.x, iy ? b.max.y : b.min.y, iz ? b.max.z : b.min.z).applyMatrix4(M);
          if (v.y < alin) alin = v.y;
        }
        if (alin < 0) {
          f.p.y -= alin;
          M.elements[13] -= alin;
          if (f.v.y < -1.5) {
            this.ef.savu.lisaa({ x: f.p.x, y: 0.3, z: f.p.z, vx: f.v.x * 0.2, vy: 0.5, vz: f.v.z * 0.2, vastus: 2, elin: 2.5, k0: f.raskas ? 1.5 : 0.6, k1: f.raskas ? 4 : 1.8, a: 0.5, hav: 0.3, c0: [0.5, 0.46, 0.4], maa: true });
            if (f.raskas && this.ef.aani) this.ef.aani.soita('romu', f.p.x, f.p.z, 0.6);
          }
          if (f.v.y < 0) f.v.y = -f.v.y * 0.25;
          const kitka = Math.exp(-6 * dt);
          f.v.x *= kitka; f.v.z *= kitka; f.w.multiplyScalar(Math.exp(-5 * dt));
          if (f.v.lengthSq() < 0.2 && f.w.lengthSq() < 0.2) { f.lepo += dt; if (f.lepo > 0.3) f.valmis = true; }
        }
        this._asetaMatriisi(e, M);
        if (e.palo) { e.palo.x = f.p.x; e.palo.y = f.p.y + 0.3; e.palo.z = f.p.z; }
      }
      if (f.valmis) this.liikkuvat.delete(e);
    }
  }

  /** Swap a tree for its charred skeleton. The registry entry points at the new instance, so falling and swaying keep working. */
  _hiillosta(e) {
    if (e.hiili) return;
    if (!this.hiilipuut) {
      const m = this.hiilipuut = new THREE.InstancedMesh(hiilipuuGeo(), new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 1, flatShading: true }), 900);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      this.k.kartta.add(m);
    }
    if (this.hiilipuut.count >= 900) return;
    let huippu = e.y + 6;
    e.im.forEach((im, k) => {
      const g = im.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      this._apu.copy(e.perus); if (e.rel[k]) this._apu.multiply(e.rel[k]);
      huippu = Math.max(huippu, this._v.copy(g.boundingBox.max).applyMatrix4(this._apu).y, this._v.copy(g.boundingBox.min).applyMatrix4(this._apu).y);
    });
    this._piilota(e);
    const H = (huippu - e.y) * (0.82 + R() * 0.2), i = this.hiilipuut.count++;
    e.perus = new THREE.Matrix4().compose(new THREE.Vector3(e.x, e.y, e.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.283), new THREE.Vector3(H, H, H));
    e.im = [this.hiilipuut]; e.i = i; e.rel = [null]; e.hiili = true;
    this._asetaMatriisi(e, e.perus);
    this._asetaVari(e, 1, 1, 1);
  }

  /** Whatever was just destroyed no longer blocks bullets, sight or (for fences and cars) walking. */
  _vapauta(e) {
    if (e.tila < 2 || e.paikallaan) return;   // a wreck that burnt out where it stood still blocks the way and stops bullets
    const q = this.k.poistaEste(e);
    if (!q || (q.laji !== 'aidat' && q.laji !== 'autot')) return;
    const r = Math.hypot(q.hx, q.hz) + 0.5;
    for (let x = Math.floor(q.x - r) + 0.5; x <= q.x + r; x++) for (let z = Math.floor(q.z - r) + 0.5; z <= q.z + r; z++) {
      const [u, v] = q.paikallinen(x, z);
      if (Math.abs(u) <= q.hx + 0.3 && Math.abs(v) <= q.hz + 0.6 && !this.k.taloKohdassa(x, z)) this.navi.avaaEste(x, z);
    }
  }

  _esine(e, suhde, x, z, laji = null) {
    if (e.tila >= 2) return;
    const voima = 1 - suhde;
    if (e.laji === 'puu') {
      if (suhde < 0.55) this._hiillosta(e);   // burnt out: bare trunk and limbs
      else if (suhde < 0.75) this._asetaVari(e, 0.72, 0.68, 0.62);
      // burnt snags mostly stay standing; only a close hit brings them down
      if (e.hiili ? suhde < 0.25 : suhde < 0.7 || R() < 0.3) { this._kaadu(e, x, z, 0.15 + voima * 0.9, 1.45 + R() * 0.1, 7 + R() * 5); e.tila = 2; }
      // leaves and splinters
      for (let i = 0; i < 10 + voima * 14; i++) this.ef.savu.lisaa({ x: e.x + (R() - 0.5) * 3, y: 3 + R() * 6, z: e.z + (R() - 0.5) * 3, vx: (R() - 0.5) * 6 * voima + (e.x - x) * 0.3, vy: 1 + R() * 3, vz: (R() - 0.5) * 6 * voima + (e.z - z) * 0.3,
        vastus: 1.6, nousu: -1.2, elin: 3 + R() * 3, k0: 0.18, k1: 0.14, a: 0.95, hav: 0.7, c0: [0.22 + R() * 0.1, 0.3 + R() * 0.12, 0.12], kv: (R() - 0.5) * 8, tuuli: 1.5 });
      if (this.fys && voima > 0.3) for (let i = 0; i < 3; i++) this.fys.pala({ x: e.x, y: 1 + R() * 2, z: e.z, hx: 0.05, hy: 0.05, hz: 0.3 + R() * 0.4, vx: (e.x - x) * 0.8 + (R() - 0.5) * 4, vy: 3 + R() * 4, vz: (e.z - z) * 0.8 + (R() - 0.5) * 4, vari: [0.42, 0.33, 0.24], tiheys: 0.7 });
      else if (e.tila < 2) { this._heilu(e, x, z, 0.12 * voima + 0.04); e.tila = 1; }
    } else if (e.laji === 'pensas') {
      this._asetaMatriisi(e, this._m.makeTranslation(e.x, e.y, e.z).multiply(this._apu.makeScale(1.2, 0.3, 1.2)).multiply(this._m2.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus));
      this._asetaVari(e, 0.25, 0.22, 0.18); e.tila = 2;
    } else if (e.laji === 'auto' || e.laji === 'katos') {
      if (e.tila === 0) {
        // a neighbour's tank went: unless it stood right beside it, this one only catches fire, and takes a moment to
        if (e.laji === 'auto' && laji === 'romu' && suhde > 0.35) {
          const polvi = this.autopalo.polvi(x, z) + 1;
          if (R() < AUTOPALO.tod * Math.pow(AUTOPALO.hiipuu, polvi) * (1.15 - suhde)) this.autopalo.sytyta(e, { viive: 0.6 + R() * 2.6, polvi });
          return;
        }
        // the outer half of any blast: scorched, and the nearer of those catch fire a moment later (not every car at once)
        if (e.laji === 'auto' && suhde > 0.5) { if (suhde < 0.75) this.autopalo.sytyta(e, { viive: 0.5 + R() * 3 }); return; }
        this._asetaVari(e, 0.11, 0.1, 0.09);
        if (suhde < 0.5) this._lennata(e, x, z, voima * 1.6); else if (e.laji === 'auto') e.paikallaan = true;
        if (this.fys) for (let i = 0; i < 4; i++) this.fys.pala({ x: e.x, y: e.y + 1, z: e.z, hx: 0.2 + R() * 0.3, hy: 0.02, hz: 0.15 + R() * 0.25, vx: (e.x - x) * 0.6 + (R() - 0.5) * 6, vy: 3 + R() * 5, vz: (e.z - z) * 0.6 + (R() - 0.5) * 6, vari: [0.16, 0.16, 0.17], tiheys: 3 });
        for (let i = 0; i < 6; i++) this.ef.pilvet.lisaa({ x: e.x + (R() - 0.5) * 2, y: e.y + 1, z: e.z + (R() - 0.5) * 2, vy: 2 + R() * 2, vastus: 2, elin: 0.5 + R() * 0.3, k0: 1, k1: 2.4, a: 1, hav: 0.6, g0: 6, g1: 0, litea: 0.8, c0: [1, 0.7, 0.3], c1: [0.2, 0.18, 0.17], haihtuu: false });
        const palo = this.ef.lahde({ laji: 'palo', x: e.x, y: e.y + 0.8, z: e.z, sade: 1.2, teho: 0.7, kesto: 25 + R() * 25 });
        if (e.laji === 'auto' && this.ef.aani?.autoSyttyy) this.ef.aani.autoSyttyy(e.x, e.z);
        if (e.laji === 'auto' && R() < 0.35) this.tapahtumat.push({ tyyppi: 'sivurajahdys', x: e.x, z: e.z, viive: 2 + R() * 4, e });
        e.tila = 2; e.palo = palo;
        if (e.laji === 'auto') this.autopalo.palaa(e, laji === 'romu' ? this.autopalo.polvi(x, z) + 1 : 0);   // tyres, and the fire jumps on
      }
    } else if (e.laji === 'tolppa') {
      if (suhde < 0.8) { this._kaadu(e, x, z, 0.3 + voima * 1.2, 1.5, 6); e.tila = 2; }
    } else {
      if (suhde < 0.25 && R() < 0.5) {   // shattered
        this._piilota(e); e.tila = 2;
        for (let i = 0; i < 4; i++) this.ef.romuKappale(e.x, e.y + 0.5, e.z, (R() - 0.5) * 8, 3 + R() * 5, (R() - 0.5) * 8, 0.12 + R() * 0.2, [0.4, 0.38, 0.35]);
      } else if (suhde < 0.85) {
        if (this._lennata(e, x, z, voima * 1.5)) e.tila = 2;
      }
    }
    this._vapauta(e);
  }

  /** The tank runs things over: fences and small things get flattened, trees and posts are pushed over. */
  jyraa(x, z, r, suunta) {
    this._esineetLahella(x, z, r, (e) => {
      if (e.tila >= 2) return;
      if (e.laji === 'aita' || e.laji === 'pikku' || e.laji === 'pensas') {
        this._asetaMatriisi(e, this._m.makeTranslation(e.x, e.y, e.z).multiply(this._apu.makeScale(1.1, 0.12, 1.1)).multiply(this._m2.makeTranslation(-e.x, -e.y, -e.z)).multiply(e.perus));
        e.tila = 2;
        this.ef.romuKappale(e.x, 0.4, e.z, suunta.x * 2, 1.5, suunta.z * 2, 0.15, [0.42, 0.4, 0.37]);
        if (this.ef.aani?.jyrays) this.ef.aani.jyrays(e.x, e.z, e.laji);
      } else if (e.laji === 'puu' || e.laji === 'tolppa') { this._kaadu(e, e.x - suunta.x, e.z - suunta.z, 0.35, 1.5, e.laji === 'puu' ? 9 : 6); e.tila = 2; }
      this._vapauta(e);
    });
  }

  // ------------------------------------------------------------------------------------------- collapse
  romahda(t) {
    if (t.romahtanut) return;
    const tapa = this.sortuma.tapa(t);   // 'vajoaa' (sinks), 'istuu' (sits down on its broken columns) or 'kaatuu' (topples)
    t.romahtanut = true; t.hp = 0;
    if (this.fys) this.fys.poistaTalo(t);
    if (tapa === 'vajoaa') t.u.uVaurio.value = 1;
    this.sisus.poista(t);
    this.vaiheet.irti(t);
    this.herkut.romahdus(t);
    const korkeus = t.korkeus;
    t.raunio = clamp(korkeus * 0.3, 2.2, 6.5);
    // the cut cap on top of the ground floor would look like a roof: hide it
    for (const m of [...t.ala, ...t.koko]) for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) if (/Leikkaus/.test(mat.name)) mat.visible = false;
    const c = { t, tapa, ika: 0, kesto: 3.6 + korkeus * 0.08, kallistus: new THREE.Vector3(R() - 0.5, 0, R() - 0.5).normalize(), kulma: 0.04 + R() * 0.1, raunioTehty: false };
    this.romahtavat.push(c);
    const vaalea = [t.vari[0] * 0.6 + 0.32, t.vari[1] * 0.6 + 0.3, t.vari[2] * 0.6 + 0.28];
    if (tapa === 'vajoaa') this.ef.romahdus(t, vaalea, t.vari);
    else this.sortuma.aloita(c);   // its own timing for the dust and the roar
    for (const p of t.palot) p.poistettu = true;
    t.palot = [];
    for (const p of t.ikkunaPalot || []) p.poistettu = true;
    t.ikkunaPalot = [];
    const b = t.bbox;
    for (let i = 0; i < 2 + Math.round(korkeus / 8); i++)
      this.ef.lahde({ laji: 'kytee', x: b.x0 + (b.x1 - b.x0) * R(), y: 2, z: b.z0 + (b.z1 - b.z0) * R(), sade: 4, kesto: 90 + R() * 80 });
    // fire in compact clumps on top of the pile: a wide source buried inside it showed only lone tongues in mid-air
    for (let i = 0; i < 3; i++) {
      const r = i ? Math.min(6, (b.x1 - b.x0) / 3) : 0, kulma = R() * 6.283;
      let x = t.x + Math.cos(kulma) * r, z = t.z + Math.sin(kulma) * r;
      if (!this._sisalla(t, x, z)) { x = t.x; z = t.z; }
      this.ef.lahde({ laji: 'palo', x, y: t.raunio * (i ? 0.35 : 0.48), z, sade: i ? 0.9 : 1.5, teho: i ? 0.6 : 1, kesto: 30 + R() * 20 });
    }
    this.tapahtumat.push({ tyyppi: 'romahdus', talo: t, tapa });
    if (this.ef.aani && tapa === 'vajoaa') this.ef.aani.romahdus(t.x, t.z, korkeus);
  }

  /** Shadows lose the removed part too. */
  varjoLeikkaus(t) {
    if (t._varjo) return;
    t._varjo = varjoMateriaali(t, KOHINA);
    for (const lista of [t.ala, t.yla, t.koko, t.muut]) for (const m of lista) m.customDepthMaterial = t._varjo;
  }

  /** Static rubble at the foot of a fallen part (mostly outside the walls). */
  murskaKasa(t, q, ulos, vari) {
    const M = this._m, qq = this._q, v = this._v, s = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
    const sade = q.r + 3, n = Math.round(clamp(q.r * q.r * 5, 140, 650));
    let tehty = 0;
    for (let k = 0; k < n * 3 && tehty < n; k++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * sade, x = q.x + Math.cos(a) * d + ulos.x * 2.5, z = q.z + Math.sin(a) * d + ulos.z * 2.5;
      if (this._sisalla(t, x, z) && R() < 0.85) continue;
      const laatta = R() < 0.28, mesh = laatta ? this.laatta : this.raunio;
      if (mesh.count >= mesh.instanceMatrix.count) break;
      const koko = laatta ? 0.5 + R() * R() * 1.9 : 0.18 + R() * R() * R() * 1.6;
      qq.setFromEuler(laatta ? e.set((R() - 0.5) * 1, R() * 6.283, (R() - 0.5)) : e.set(R() * 3, R() * 3, R() * 3));
      M.compose(v.set(x, 0.1 + R() * 2.2 * Math.max(0, 1 - d / sade), z), qq,
        laatta ? s.set(koko, 0.1 + R() * 0.14, koko * (0.6 + R() * 0.7)) : s.set(koko * (0.6 + R()), koko * (0.4 + R() * 0.6), koko * (0.6 + R())));
      mesh.setMatrixAt(mesh.count, M); mesh.setColorAt(mesh.count++, col.setRGB(...vari(t)));
      tehty++;
    }
    for (const m of [this.raunio, this.laatta]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  _sisalla(t, x, z) {
    if (!t.bvh) return true;
    const ray = this._ray || (this._ray = new THREE.Ray());
    ray.origin.set(x, 80, z); ray.direction.set(0, -1, 0);
    if (t.bvh.raycastFirst(ray, THREE.DoubleSide, 0, 90)) return true;
    // shops with an interior have a hollow collision shell: the cut face of the ground floor is their footprint
    if (!t.sisa.length) return false;
    if (t._pohja === undefined) {
      const m = t.ala.find((q) => [q.material].flat().some((a) => /Leikkaus/.test(a.name)));
      t._pohja = m ? new MeshBVH(m.geometry.clone().applyMatrix4(m.userData.perus)) : null;
    }
    return !!t._pohja?.raycastFirst(ray, THREE.DoubleSide, 0, 90);
  }

  _rauniot(t) {
    const b = t.bbox;
    const cx = t.x, cz = t.z;
    const rx = (b.x1 - b.x0) / 2, rz = (b.z1 - b.z0) / 2;
    const n = Math.round(clamp(rx * rz * 9, 600, 4200));
    const M = this._m, q = this._q, v = this._v, s = new THREE.Vector3(), e = new THREE.Euler();
    const col = new THREE.Color();
    let tehty = 0;
    for (let k = 0; k < n * 3 && tehty < n; k++) {
      const x = b.x0 + R() * (b.x1 - b.x0), z = b.z0 + R() * (b.z1 - b.z0);
      if (!t.bvh || !this._sisalla(t, x, z)) continue;
      const dk = Math.hypot((x - cx) / (rx || 1), (z - cz) / (rz || 1));
      const kasa = t.raunio * clamp(1.2 - dk * 0.8, 0.12, 1);
      col.setRGB(...murskaVari(t));
      v.set(x, 0.2 + Math.sqrt(R()) * kasa * 0.6, z);
      let mesh = this.raunio;
      if (R() < 0.3) {   // broken floor slabs and wall panels: wide and thin, leaning every way
        mesh = this.laatta;
        const koko = 0.5 + R() * R() * 2.4;
        q.setFromEuler(e.set((R() - 0.5) * 1.1, R() * 6.283, (R() - 0.5) * 1.1));
        s.set(koko * (0.8 + R() * 0.7), 0.1 + R() * 0.16, koko * (0.6 + R() * 0.8));
      } else {   // mostly gravel-sized, a few big lumps
        const koko = 0.16 + R() * R() * R() * 1.9;
        q.setFromEuler(e.set(R() * 3, R() * 3, R() * 3));
        s.set(koko * (0.6 + R()), koko * (0.4 + R() * 0.6), koko * (0.6 + R()));
      }
      M.compose(v, q, s);
      if (mesh.count < mesh.instanceMatrix.count) { mesh.setMatrixAt(mesh.count, M); mesh.setColorAt(mesh.count, col); mesh.count++; }
      if (R() < 0.05 && this.rauta.count < this.rauta.instanceMatrix.count) {
        q.setFromEuler(e.set((R() - 0.5) * 1.8, R() * 6.283, (R() - 0.5) * 1.8));
        const k = 0.7 + R() * 1.1;
        M.compose(v.set(x, kasa * (0.3 + R() * 0.45), z), q, s.set(k, k, k));
        this.rauta.setMatrixAt(this.rauta.count, M);
        this.rauta.setColorAt(this.rauta.count++, col.setRGB(0.13 + R() * 0.08, 0.07, 0.045));
      }
      tehty++;
    }
    for (const m of [this.raunio, this.laatta, this.rauta]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    this._avaaRaunio(t);
    // the ground floor shell gets torn open
    for (let i = 0; i < 6 + Math.round(rx * rz / 120); i++) {
      const a = R() * 6.283;
      const px = cx + Math.cos(a) * (rx + 3), pz = cz + Math.sin(a) * (rz + 3), py = 0.8 + R() * 2.2;
      const o = this.k.osuma(px, py, pz, cx, py, cz, null, true);
      if (o && o.talo === t) this.lisaaReika(t, o.piste, 1.5 + R() * 2.2);
    }
  }

  /** Collapse shock wave: windows of the neighbouring buildings burst one after another, nearest first. */
  _paineaalto(t) {
    const R0 = 40;
    for (const q of this.k.taloLista) {
      if (q === t || q.romahtanut) continue;
      const a = t.bbox, b = q.bbox;
      const d = Math.hypot(Math.max(b.x0 - a.x1, 0, a.x0 - b.x1), Math.max(b.z0 - a.z1, 0, a.z0 - b.z1));
      if (d > R0) continue;
      this.viiveet.push({ t: 0.1 + d / 45, f: () => {
        if (q.romahtanut) return;
        const k = 1 - d / R0;
        q.u.uVaurio.value = Math.max(q.u.uVaurio.value, 0.2 + 0.25 * k);
        // glass rains from the side facing the collapse
        for (let i = 0; i < 2 + Math.round(5 * k); i++) {
          const y = 2 + R() * Math.max(1, q.korkeus - 3);
          const o = this.k.osuma(t.x + (R() - 0.5) * 20, y, t.z + (R() - 0.5) * 20, q.x + (R() - 0.5) * (b.x1 - b.x0), y, q.z + (R() - 0.5) * (b.z1 - b.z0), null, true);
          if (!o || o.talo !== q || !o.normaali) continue;
          this._lasisade(o.piste, o.normaali.x, o.normaali.z);
        }
      } });
    }
  }

  /** A balcony slab and its railing tear off and tumble down. */
  _parveke(t, piste, n) {
    const x = piste.x + n.x * 1.1, z = piste.z + n.z * 1.1, poikki = Math.abs(n.x) > Math.abs(n.z);
    const lev = 1.2 + R() * 0.6, y = Math.max(2.5, piste.y - 0.8);
    this.fys.pala({ x, y, z, hx: poikki ? 0.6 : lev, hy: 0.11, hz: poikki ? lev : 0.6, vx: n.x * 1.5, vy: 0, vz: n.z * 1.5, wx: (R() - 0.5) * 2, wz: (R() - 0.5) * 2, vari: [0.62, 0.6, 0.57], tiheys: 2.4 });
    this.fys.pala({ x: x + n.x * 0.6, y: y + 0.5, z: z + n.z * 0.6, hx: poikki ? 0.06 : lev, hy: 0.45, hz: poikki ? lev : 0.06, vx: n.x * 3, vy: 1, vz: n.z * 3, wx: (R() - 0.5) * 4, wz: (R() - 0.5) * 4, vari: [t.vari[0] * 0.8, t.vari[1] * 0.75, t.vari[2] * 0.7], tiheys: 1.2 });
  }

  /** A section of the roof caves in: a hole with the top floor's rooms under it, slabs dropping inside. */
  _kattoSortuu(t) {
    t._kattoja = (t._kattoja || 0) + 1;
    const b = t.bbox;
    for (let yritys = 0; yritys < 8; yritys++) {
      const x = b.x0 + (b.x1 - b.x0) * (0.2 + R() * 0.6), z = b.z0 + (b.z1 - b.z0) * (0.2 + R() * 0.6);
      if (!this._sisalla(t, x, z)) continue;
      const y = this.k.korkeus(x, z), sade = 3.2 + R() * 1.4;
      this.lisaaReika(t, { x, y, z }, sade);
      this.sisus.katto(t, x, z, (px, pz) => this._sisalla(t, px, pz));
      for (let i = 0; i < 14; i++) {
        const hk = 0.3 + R() * 0.7;
        if (this.fys) this.fys.pala({ x: x + (R() - 0.5) * sade * 1.6, y: y + 0.3 + R(), z: z + (R() - 0.5) * sade * 1.6, hx: hk, hy: 0.1 + R() * 0.12, hz: hk * (0.6 + R() * 0.6), vx: (R() - 0.5) * 3, vy: -1 + R() * 2, vz: (R() - 0.5) * 3, wx: (R() - 0.5) * 3, wz: (R() - 0.5) * 3, vari: R() < 0.5 ? [0.16, 0.15, 0.15] : [0.5, 0.48, 0.45], tiheys: 2 });
      }
      // dust of the building's own dirty colour (the old light grey stood on the roof as white cotton wool)
      const pc = [t.vari[0] * 0.5 + 0.035, t.vari[1] * 0.49 + 0.035, t.vari[2] * 0.47 + 0.035];
      for (let i = 0; i < 26; i++) this.ef.savu.lisaa({ x: x + (R() - 0.5) * sade, y: y - 1 + R(), z: z + (R() - 0.5) * sade, vx: (R() - 0.5) * 3, vy: 1.5 + R() * 4, vz: (R() - 0.5) * 3, vastus: 0.7, nousu: 0.15, elin: 5 + R() * 5, k0: 1.2, k1: 5 + R() * 3, a: 0.5, hav: 0.35, c0: [pc[0] * 0.75, pc[1] * 0.75, pc[2] * 0.75], c1: pc });
      if (this.ef.aani) this.ef.aani.talonReika(x, y, z, 'kranaatti');
      return;
    }
  }

  /** Glittering shards from a blown-out window. */
  _lasisade(piste, nx, nz) {
    for (let i = 0; i < 9; i++) this.ef.romuKappale(piste.x + nx * 0.5 + (R() - 0.5) * 1.2, piste.y + (R() - 0.5) * 0.8, piste.z + nz * 0.5 + (R() - 0.5) * 1.2,
      nx * (1 + R() * 4) + (R() - 0.5) * 2, R() * 2, nz * (1 + R() * 4) + (R() - 0.5) * 2, 0.1 + R() * 0.14, [0.62, 0.7, 0.74], 12, 1);
    for (let i = 0; i < 4; i++) this.ef.tuli.lisaa({ x: piste.x + nx * 0.6 + (R() - 0.5), y: piste.y + (R() - 0.5), z: piste.z + nz * 0.6 + (R() - 0.5), vx: nx * 2, vy: -1 - R() * 2, vz: nz * 2, nousu: -9.8, elin: 0.5 + R() * 0.4, k0: 0.08, k1: 0.05, a: 0.9, hav: 0.3, c0: [0.85, 0.92, 1], tuuli: 0 });
    this.lasiRikki = (this.lasiRikki || 0) + 1;   // for the sound engine: count of broken windows
  }

  /** A rocket crater keeps a raised rim of thrown-up soil and broken paving. */
  _kraateri(x, z) {
    if (this.k.taloKohdassa(x, z)) return;
    const M = this._m, q = this._q, v = this._v, s = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
    const R0 = 2.8 + R() * 0.8;
    for (let k = 0; k < 34 && this.raunio.count < this.raunioMax; k++) {
      const a = R() * 6.283, r = R0 * (0.85 + R() * R() * 0.9), koko = 0.18 + R() * R() * 0.75 * (r < R0 * 1.2 ? 1 : 0.5);
      q.setFromEuler(e.set(R() * 3, R() * 3, R() * 3));
      M.compose(v.set(x + Math.cos(a) * r, koko * 0.1, z + Math.sin(a) * r), q, s.set(koko, koko * 0.6, koko));
      const i = this.raunio.count++;
      this.raunio.setMatrixAt(i, M);
      const g = 0.6 + R() * 0.6;
      if (R() < 0.6) col.setRGB(0.17 * g, 0.12 * g, 0.08 * g); else col.setRGB(0.22 * g, 0.21 * g, 0.2 * g);
      this.raunio.setColorAt(i, col);
    }
    this.raunio.instanceMatrix.needsUpdate = true; this.raunio.instanceColor.needsUpdate = true;
  }

  /** Open the footprint (and the 1 m margin the navmesh kept clear of the walls) as walkable rubble. */
  _avaaRaunio(t) {
    const b = t.bbox, rx = (b.x1 - b.x0) / 2 || 1, rz = (b.z1 - b.z0) / 2 || 1;
    const korkeus = (x, z) => t.raunio * clamp(1.2 - Math.hypot((x - t.x) / rx, (z - t.z) / rz) * 0.8, 0.12, 1) * 0.42;
    const solut = new Map();
    const lisaa = (x, z) => solut.set(x * 10000 + z, [x, z, korkeus(x, z)]);
    for (let x = Math.floor(b.x0) + 0.5; x <= b.x1; x++) for (let z = Math.floor(b.z0) + 0.5; z <= b.z1; z++) if (this._sisalla(t, x, z)) lisaa(x, z);
    for (const [x, z] of [...solut.values()]) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const px = x + dx, pz = z + dz;
      if (solut.has(px * 10000 + pz) || this.navi.kulkee(px, pz)) continue;
      const toinen = this.k.taloKohdassa(px, pz);
      if (toinen && toinen !== t && !toinen.romahtanut) continue;
      lisaa(px, pz);
    }
    this.navi.avaaRauniot(solut.values());
  }

  paivita(dt) {
    AIKA.value += dt;
    for (const t of this.k.taloLista) {
      const p = t.romahtanut ? 0 : Math.min(1, (t.palot?.length || 0) * 0.45); if (t.u.uPalaa.value !== p) t.u.uPalaa.value = p;
      // fire positions for the window glow (up to 4 per building)
      // (fires inside first, then the windows that lash flame: they light the wall around them too)
      const lahteet = t.ikkunaPalot?.length && (t.palot?.length || 0) < 4 ? [...t.palot, ...t.ikkunaPalot] : t.palot;
      const pv = t.u.uPalot.value, n = t.romahtanut ? 0 : Math.min(4, lahteet?.length || 0);
      if (n || pv[0].w) for (let i = 0; i < 4; i++) { const q = i < n ? lahteet[i] : null; if (q) pv[i].set(q.x, q.y, q.z, Math.min(1.4, 0.5 + (q.teho ?? 1) * 0.6) * (0.45 + 0.55 * Math.min(1.3, q.voima ?? 1))); else pv[i].w = 0; }
      if (t.palot?.length || t.ikkunaPalot?.length) this._ikkunaPalot(t, dt);
    }
    this.k.paivitaEsteet();
    this.herkut.paivita(dt);
    this._narise(dt);
    for (let i = this.viiveet.length - 1; i >= 0; i--) { const q = this.viiveet[i]; q.t -= dt; if (q.t <= 0) { this.viiveet.splice(i, 1); q.f(); } }
    this._paivitaFysiikka(dt);
    this.sortuma.paivitaNojat(dt);
    this.piiput?.paivita(dt);
    this.vaiheet.paivita(dt);
    this.autopalo.paivita(dt);
    this.sisus.elama.paivita(dt);
    this.rontgen.paivita();
    for (let i = this.romahtavat.length - 1; i >= 0; i--) {
      const c = this.romahtavat[i];
      if (c.tapa !== 'vajoaa') { if (this.sortuma.paivita(c, dt)) this.romahtavat.splice(i, 1); continue; }
      c.ika += dt;
      const t = c.t;
      const s = clamp(c.ika / c.kesto, 0, 1);
      // floor by floor (BRIEF: "kerroksittainen lysähdys"): the upper part hangs a moment on each floor, then that floor
      // gives way and it drops one storey in a jolt; every floor that goes blows dust and debris out at the crush line
      const H = t.korkeus - t.leikkaus + 3, tasainen = s * s * H, kerrokset = tasainen / KERROS, nK = Math.floor(kerrokset);
      const pudotus = Math.min(H, (nK + smoothstep(0.3, 1, kerrokset - nK)) * KERROS * 0.75 + tasainen * 0.25);
      if (nK > (c.kerros ?? 0) && s < 0.97) { c.kerros = nK; this._kerrosPettaa(t, s); }
      const kulma = s * c.kulma;
      t.u.uLasku.value = pudotus;
      if (!t.yla.length) t.u.uPalaN.value = 0;
      this._q.setFromAxisAngle(this._ax.set(c.kallistus.z, 0, -c.kallistus.x), kulma);
      const ravistus = (1 - s) * 0.25;
      const M = this._m.makeTranslation(t.x + (R() - 0.5) * ravistus, -pudotus, t.z + (R() - 0.5) * ravistus)
        .multiply(this._m2.makeRotationFromQuaternion(this._q)).multiply(new THREE.Matrix4().makeTranslation(-t.x, 0, -t.z));
      for (const m of t.yla) { m.matrix.multiplyMatrices(M, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
      if (t.yla.length) {   // the ground floor shell slumps a bit too
        const A = new THREE.Matrix4().makeTranslation(t.x, 0, t.z).multiply(new THREE.Matrix4().makeScale(1, 1 - s * 0.76, 1)).multiply(new THREE.Matrix4().makeTranslation(-t.x, 0, -t.z));
        for (const m of t.ala) { m.matrix.multiplyMatrices(A, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
      }
      if (!t.yla.length) {   // low building: crush it
        const sy = 1 - s * 0.72;
        const K = new THREE.Matrix4().makeTranslation(t.x, 0, t.z).multiply(new THREE.Matrix4().makeScale(1, sy, 1)).multiply(new THREE.Matrix4().makeTranslation(-t.x, 0, -t.z));
        for (const m of t.koko) { m.matrix.multiplyMatrices(K, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
        for (const m of t.muut) { m.matrix.multiplyMatrices(K, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
      } else for (const m of t.muut) { m.matrix.multiplyMatrices(M, m.userData.perus); m.matrixWorldNeedsUpdate = true; }
      if (!c.raunioTehty && s > 0.35) {
        c.raunioTehty = true;
        for (const m of t.sisa) m.visible = false;   // counters and tables are under the rubble now
        this._rauniot(t);
      }
      // falling blocks: the upper part breaks into real physics chunks that pile up
      if (this.fys && s < 0.85) {
        const b = t.bbox, tilavuus = (b.x1 - b.x0) * (b.z1 - b.z0) * (t.korkeus - t.leikkaus);
        c.lohkot = c.lohkot ?? Math.round(Math.min(340, Math.max(40, tilavuus / 70)));
        const nyt = Math.round(c.lohkot * dt / (c.kesto * 0.85));
        for (let k = 0; k < Math.max(1, nyt); k++) {
          const x = b.x0 + R() * (b.x1 - b.x0), z = b.z0 + R() * (b.z1 - b.z0);
          if (this.k.taloKohdassa && !this._sisalla(t, x, z)) continue;
          const y = t.leikkaus + 1 + R() * Math.max(1, (t.korkeus - t.leikkaus) * (1 - s));
          // wide variety: thin wall/floor slabs and much smaller angular lumps
          const laatta = R() < 0.45, hk = laatta ? 0.4 + R() * R() * 1.3 : 0.14 + R() * R() * R() * 0.95;
          this.fys.pala({ x, y, z, hx: hk, hy: laatta ? 0.07 + R() * 0.11 : hk * (0.55 + R() * 0.45), hz: hk * (0.55 + R() * 0.6), vx: (x - t.x) * 0.15 + (R() - 0.5) * 2, vy: -2 - R() * 3, vz: (z - t.z) * 0.15 + (R() - 0.5) * 2,
            wx: (R() - 0.5) * 3, wy: (R() - 0.5) * 3, wz: (R() - 0.5) * 3, vari: murskaVari(t), tiheys: 2.4 });
        }
      }
      if (s >= 1) {
        for (const m of [...t.yla, ...t.muut]) m.visible = false;
        this.romahtavat.splice(i, 1);
        this.ef.polyaalto(t, t.vari);
        this._paineaalto(t);
      }
    }
  }
}
