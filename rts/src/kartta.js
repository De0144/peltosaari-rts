// Loads the Peltosaari map from export/ue/ (tracked in git, so a fresh clone on the PC works without Blender):
// every mesh once in peltosaari_ue_meshit.glb + sijoittelu.json (where the copies go). Builds buildings as
// separate meshes (they get damaged), props as InstancedMeshes (trees fall, cars burn), and the collision BVHs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { RAUNIO } from './saannot.js';
import { kasvinOsat } from './kasvit.js';
import { autonGeo } from './autot.js';

const UE = '../export/ue/';
const EXP = '../export/';

// Blender (X east, Y north, Z up) -> three (x, y up, z south). Instance matrices are in Blender space.
const C = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const Ci = C.clone().invert();

const MAA = new Set(['Alueet', 'Tiet', 'Rautatie', 'Vesi']);
const VARJOT = new Set(['Rakennukset', 'Piha_Kasvillisuus', 'Piha_Autot', 'Piha_Jatekatokset', 'Kitti_yksityiskohdat', 'Piha_Valaisimet', 'Piha_Lipputangot']);
const LAJI = {
  Piha_Autot: 'auto', Piha_Aidat: 'aita', Piha_Valaisimet: 'tolppa', Piha_Lipputangot: 'tolppa', Piha_Kyltit: 'pikku',
  Piha_Penkit: 'pikku', Piha_Roskakorit: 'pikku', Piha_Pyorat: 'pikku', Piha_Pyykkitelineet: 'pikku', Piha_Mattotelineet: 'pikku',
  Piha_Keinut: 'pikku', Piha_Leikkipaikat: 'pikku', Piha_Rojut: 'pikku', Piha_Muut: 'pikku', Piha_Liikenne: 'pikku',
  Piha_Jatekatokset: 'katos',
};

// Draw calls (performance): a building or prop is one mesh per material. Plain untextured parts of the same mesh are
// merged into one with vertex colours (matte, metal, clear glass, see-through). The merged material keeps all the names
// so the regexes in tuho.js and yovalot.js still work; lit-window and cut-surface materials stay separate.
// parts that lie flush on a wall or inside it add nothing to the shadow map
const VARJOTTOMAT = /Lasi|Leikkaus|Lamppu|Teksti|Juliste|Nayteikkuna|Muraali/;
const MAAN_MESHIT = /^SM_(Alue|Tiet|Telluskatu|Raiteet|Purot|Maa)/;
const yhdMat = new Map();
function yhdistaryhma(m, auto) {
  if (auto && !m.map && m.isMeshStandardMaterial && !m.transparent) return 'auto';   // a parked car is one draw call
  if (m.map || m.emissiveMap || m.normalMap || /Lasi_valo|Lasi_parveke|Leikkaus|Vesi|Suihku/.test(m.name || '') || !m.isMeshStandardMaterial) return null;
  if (m.emissive && m.emissive.getHex() && m.emissiveIntensity > 0.5) return null;
  if (m.transparent) return 'lapi';
  if (/Lasi/.test(m.name || '') && !/Auto/.test(m.name)) return 'lasi';
  return (m.metalness >= 0.45 && !/Auto/.test(m.name || '') ? 'metalli' : 'matta') + m.side;
}
function yhdista(nimi, osat) {
  if (MAAN_MESHIT.test(nimi) || osat.length < 2 || osat.some((o) => Array.isArray(o.mat))) return osat;
  const ryhmat = new Map(), muut = [];
  for (const o of osat) {
    const r = yhdistaryhma(o.mat, /^SM_auto/.test(nimi));
    if (!r) { muut.push(o); continue; }
    if (!ryhmat.has(r)) ryhmat.set(r, []);
    ryhmat.get(r).push(o);
  }
  for (const [avain, lista] of ryhmat) {
    if (lista.length < 2) { muut.push(...lista); continue; }
    const geot = lista.map((o) => {
      const g = new THREE.BufferGeometry();
      const n = o.geo.attributes.position.count;
      g.setAttribute('position', o.geo.attributes.position.clone()); g.setAttribute('normal', o.geo.attributes.normal.clone());
      const lasi = avain === 'auto' && /Auto_lasi/.test(o.mat.name || '');
      const c = lasi ? new THREE.Color(0.075, 0.11, 0.15) : o.mat.color, v = o.geo.attributes.color, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r * (v ? v.getX(i) : 1), c.g * (v ? v.getY(i) : 1), c.b * (v ? v.getZ(i) : 1)], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      g.setIndex(o.geo.index ? [...o.geo.index.array] : [...Array(n).keys()]);
      if (o.rel) g.applyMatrix4(o.rel);
      return g;
    });
    const nimet = [...new Set(lista.map((o) => o.mat.name))].join(' ');
    let mat = yhdMat.get(avain + '|' + nimet);
    if (!mat) {
      const e = lista[0].mat;
      mat = new THREE.MeshStandardMaterial({
        name: nimet, vertexColors: true, side: e.side,
        roughness: avain === 'auto' ? 0.3 : avain === 'lasi' ? 0.07 : avain.startsWith('metalli') ? 0.45 : avain === 'lapi' ? 0.15 : 0.78,
        metalness: avain === 'auto' ? 0.18 : avain === 'lasi' ? 0.12 : avain.startsWith('metalli') ? 0.6 : 0.05,
        transparent: avain === 'lapi', opacity: avain === 'lapi' ? e.opacity : 1, depthWrite: avain !== 'lapi',
      });
      if (avain === 'auto' || avain === 'lasi') mat.userData.kiiltava = true;   // reflects the sky (kartta.heijastus)
      yhdMat.set(avain + '|' + nimet, mat);
    }
    let geo = mergeGeometries(geot);
    if (avain === 'auto') geo = uusiAuto(nimi, geo, lista, geot) || pyorilla(geo);
    muut.push({ geo, mat, rel: null });
  }
  return muut;
}

/** The kit's box car -> a rounded body of the same size, paint and heading (autot.js). */
function uusiAuto(nimi, kori, lista, geot) {
  const malli = nimi.match(/^SM_auto_([a-z]+)_v/)?.[1], mi = lista.findIndex((o) => /Auto_maali/.test(o.mat.name || '')), ti = lista.findIndex((o) => /takavalo/.test(o.mat.name || ''));
  if (!malli || mi < 0) return null;
  kori.computeBoundingBox();
  const b = kori.boundingBox, koko = b.getSize(new THREE.Vector3()), keski = b.getCenter(new THREE.Vector3()), pitkin = koko.x >= koko.z;
  let takana = 1;
  if (ti >= 0) { geot[ti].computeBoundingBox(); const c = geot[ti].boundingBox.getCenter(new THREE.Vector3()); takana = (pitkin ? c.x - keski.x : c.z - keski.z) >= 0 ? 1 : -1; }
  const c = lista[mi].mat.color;
  const g = autonGeo(malli, pitkin ? koko.x : koko.z, pitkin ? koko.z : koko.x, koko.y, [c.r, c.g, c.b], takana);
  if (!pitkin) g.rotateY(-Math.PI / 2);
  g.translate(keski.x, b.min.y, keski.z);
  return g;
}

/** Tyres and hubcaps that read in close shots (the kit's wheels hide inside the body). Geometry is in glTF space: y up. */
function pyorilla(kori) {
  kori.computeBoundingBox();
  const b = kori.boundingBox, koko = b.getSize(new THREE.Vector3()), keski = b.getCenter(new THREE.Vector3());
  const pitkin = koko.x >= koko.z;   // length axis
  const L = pitkin ? koko.x : koko.z, W = pitkin ? koko.z : koko.x;
  if (L < 3 || L > 7) return kori;
  const osat = [kori];
  const lisaa = (g, u, sivu, vari) => {
    g.deleteAttribute('uv');
    g.translate(keski.x + (pitkin ? u : sivu), b.min.y + 0.31, keski.z + (pitkin ? sivu : u));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(vari, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    osat.push(g);
  };
  // a disc facing outwards from the given side (cheap: 1 040 parked cars share these triangles)
  const kiekko = (r, n, s) => { const g = new THREE.CircleGeometry(r, n); g.rotateY(pitkin ? (s > 0 ? 0 : Math.PI) : s * Math.PI / 2); return g; };
  for (const u of [-L * 0.31, L * 0.31]) for (const s of [-1, 1]) {
    const kumi = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 10, 1, true);
    if (pitkin) kumi.rotateX(Math.PI / 2); else kumi.rotateZ(Math.PI / 2);
    lisaa(kumi, u, s * (W / 2 - 0.09), [0.012, 0.012, 0.013]);
    lisaa(kiekko(0.31, 10, s), u, s * (W / 2 + 0.01), [0.012, 0.012, 0.013]);
    lisaa(kiekko(0.17, 8, s), u, s * (W / 2 + 0.018), [0.32, 0.33, 0.35]);
  }
  return mergeGeometries(osat);
}

/**
 * Relief for a wall texture: a normal map from the texture's own brightness (mortar joints, pebbles, panel seams), so
 * the sun rakes across the surface instead of lighting a flat picture. suunta -1 = bright is low (mortar in brick).
 */
const _kohot = new Map();
function kohokuva(map, suunta, voima) {
  const kuva = map.image;
  if (!kuva || !kuva.width) return null;
  if (!_kohot.has(kuva)) {
    const w = Math.min(512, kuva.width), h = Math.min(512, kuva.height);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(kuva, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), p = d.data, k = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) k[i] = (p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) / 255;
    const K = (x, y) => k[((y + h) % h) * w + (x + w) % w];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (K(x + 1, y) - K(x - 1, y)) * suunta * voima * 2.2, dy = (K(x, y + 1) - K(x, y - 1)) * suunta * voima * 2.2;
      const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      p[i] = (-dx / l * 0.5 + 0.5) * 255; p[i + 1] = (-dy / l * 0.5 + 0.5) * 255; p[i + 2] = (1 / l * 0.5 + 0.5) * 255; p[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    _kohot.set(kuva, c);
  }
  const t = new THREE.CanvasTexture(_kohot.get(kuva));
  t.flipY = map.flipY; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.repeat.copy(map.repeat); t.offset.copy(map.offset); t.rotation = map.rotation; t.center.copy(map.center);
  t.channel = map.channel; t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * Windows are not one flat colour: each pane (pair of triangles) gets its own tint: dark rooms, drawn curtains, blinds.
 * vari = the material's colour when the geometry has no vertex colours yet.
 */
function ikkunaVarit(geo, vari) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const p = g.attributes.position, n = p.count, vanha = g.attributes.color, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 6) {
    let cx = 0, cy = 0, cz = 0; const m = Math.min(6, n - i);
    for (let k = 0; k < m; k++) { cx += p.getX(i + k); cy += p.getY(i + k); cz += p.getZ(i + k); }
    const s = Math.sin(Math.round(cx / m * 4) * 12.9898 + Math.round(cy / m * 4) * 78.233 + Math.round(cz / m * 4) * 37.719) * 43758.5453, r = s - Math.floor(s), r2 = (r * 97) % 1;
    const savy = r < 0.56 ? [0.55 + r2 * 0.7, 0.55 + r2 * 0.7, 0.6 + r2 * 0.7] : r < 0.72 ? [3.2, 3.0, 2.6] : r < 0.84 ? [2.2, 2.3, 2.4] : r < 0.93 ? [1.9, 1.45, 1.0] : [0.3, 0.3, 0.32];
    for (let k = 0; k < m; k++) {
      const b = vanha ? [vanha.getX(i + k), vanha.getY(i + k), vanha.getZ(i + k)] : [vari.r, vari.g, vari.b];
      a.set([Math.min(0.6, b[0] * savy[0]), Math.min(0.6, b[1] * savy[1]), Math.min(0.6, b[2] * savy[2])], (i + k) * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Thin bars along the top and bottom edge of every upright pane (pair of triangles) of a glass geometry. */
function profiilit(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, osat = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i + 5 < p.count; i += 6) {
    let y0 = 1e9, y1 = -1e9, paras = -1;
    const pts = []; for (let k = 0; k < 6; k++) { pts.push(new THREE.Vector3().fromBufferAttribute(p, i + k)); y0 = Math.min(y0, pts[k].y); y1 = Math.max(y1, pts[k].y); }
    for (const q of pts) for (const r of pts) { const d = Math.hypot(q.x - r.x, q.z - r.z); if (d > paras) { paras = d; a.copy(q); b.copy(r); } }
    if (paras < 0.5 || y1 - y0 < 0.3) continue;
    v.set(b.x - a.x, 0, b.z - a.z);
    const kulma = Math.atan2(-v.z, v.x);
    for (const [y, h] of [[y1, 0.07], [y0, 0.05]]) {
      const laatikko = new THREE.BoxGeometry(paras, h, 0.09).toNonIndexed(); laatikko.deleteAttribute('uv');
      laatikko.rotateY(kulma); laatikko.translate((a.x + b.x) / 2, y, (a.z + b.z) / 2);
      osat.push(laatikko);
    }
  }
  return osat.length ? mergeGeometries(osat) : null;
}

/** A tiny sky (gradient and a bright horizon) for the reflections on car paint, car glass and windows. */
function heijastusKartta(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 v; void main(){ vec3 d = normalize(v); float y = d.y;
  vec3 c = y > 0.0 ? mix(vec3(1.05, 1.02, 0.98), vec3(0.3, 0.45, 0.75), pow(y, 0.45)) : mix(vec3(0.35, 0.33, 0.3), vec3(0.06, 0.06, 0.06), min(1.0, -y * 3.0));
  c *= 1.0 - 0.5 * step(abs(y - 0.04), 0.035) * step(0.3, fract(atan(d.z, d.x) * 7.0));   // a dark band of houses and trees
  gl_FragColor = vec4(c, 1.0); }`,
  })));
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return t;
}

export async function lataaKartta(renderer, scene, edistyma = () => {}) {
  const hae = (n) => fetch(n).then((r) => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.json(); });
  const loader = new GLTFLoader();
  const osuus = { m: 0, c: 0 };
  const taivasKuva = heijastusKartta(renderer);
  const ilmoita = () => edistyma(osuus.m * 0.88 + osuus.c * 0.12);
  const [sij, pd, tormays, navi, gm, gc] = await Promise.all([
    hae(UE + 'sijoittelu.json'), hae(UE + 'peltosaari_pelidata.json'), hae(EXP + 'peltosaari_tormays.json'), hae(EXP + 'peltosaari_navi.json'),
    loader.loadAsync(UE + 'peltosaari_ue_meshit.glb', (e) => { if (e.total) { osuus.m = e.loaded / e.total; ilmoita(); } }),
    loader.loadAsync(UE + 'peltosaari_ue_tormays.glb', (e) => { if (e.total) { osuus.c = e.loaded / e.total; ilmoita(); } }),
  ]);

  // --- materials: cheaper standard materials, filtering ---------------------------------------------------------
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const korvatut = new Map(), kiiltavat = [];
  const kasittele = (mat) => {
    if (korvatut.has(mat)) return korvatut.get(mat);
    let uusi = mat;
    if (mat.isMeshPhysicalMaterial) {
      uusi = new THREE.MeshStandardMaterial({
        name: mat.name, color: mat.color, roughness: mat.roughness, metalness: mat.metalness, map: mat.map,
        emissive: mat.emissive, emissiveIntensity: mat.emissiveIntensity, side: mat.side,
      });
      if (mat.transmission > 0) { uusi.transparent = true; uusi.opacity = 0.6; uusi.roughness = 0.15; uusi.depthWrite = false; }
    }
    const nimi = uusi.name || '';
    // balcony glazing you can see through (Telluskatu 4: clear upper panes, smoked lower band; käyttäjä 17.12.: "the big
    // tower building doesn't look like it does in real life"): the loggia's back wall, doors and slabs show behind it
    const pl = /Lasi_parveke_tumma/.test(nimi) ? [0x0b0e12, 0.8] : /Lasi_parveke_sininen/.test(nimi) ? [0x9fb4c4, 0.2] : /Lasi_parveke/.test(nimi) ? [0x8ea0ac, 0.26] : null;
    if (pl) {
      uusi = new THREE.MeshStandardMaterial({ name: nimi, color: pl[0], transparent: true, opacity: pl[1], roughness: 0.04, metalness: 0.35, depthWrite: false, side: THREE.DoubleSide });
      uusi.userData.kiiltava = true; kiiltavat.push(uusi);
    } else if (/Lasi/.test(nimi) && !/Auto/.test(nimi) && uusi.isMeshStandardMaterial && !uusi.map) {   // window panes mirror the sky
      if (uusi === mat) uusi = mat.clone();
      uusi.roughness = 0.06; uusi.metalness = 0.25; uusi.userData.kiiltava = true; kiiltavat.push(uusi);
    }
    if (uusi.map && !uusi.normalMap && /Tiili|Pesubetoni|Betoni|Elementti|Rappaus|Poimupelti|kiveys|Asfaltti|Parveke|Lauta/i.test(nimi)) {
      const nk = kohokuva(uusi.map, /Tiili/.test(nimi) ? -1 : 1, /Pesubetoni/.test(nimi) ? 2.2 : /Tiili/.test(nimi) ? 1.6 : 1.3);
      if (nk) { if (uusi === mat) uusi = mat.clone(); uusi.normalMap = nk; uusi.normalScale = new THREE.Vector2(1, 1); }
    }
    for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap']) if (uusi[k]) uusi[k].anisotropy = aniso;
    korvatut.set(mat, uusi);
    return uusi;
  };

  // ground variation (käyttäjä: "maaston vaihtelu"): world-space dirt/damp blotches and grit on every ground surface,
  // worn brown patches on grass, oil stains and patched squares on asphalt. No textures needed.
  const maaKorvatut = new Map();
  const maaMat = (mat) => {
    if (Array.isArray(mat)) return mat.map(maaMat);
    if (maaKorvatut.has(mat)) return maaKorvatut.get(mat);
    if (/Vesi/.test(mat.name || '')) { maaKorvatut.set(mat, mat); return mat; }
    const nurmi = /Nurmi|Metsa/.test(mat.name || '') ? 1 : 0, asfaltti = /Asfaltti/.test(mat.name || '') ? 1 : 0;
    const m = mat.clone();
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMaa;')
        .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 _mp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  _mp = instanceMatrix * _mp;
  #endif
  vMaa = (modelMatrix * _mp).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vMaa;
float mhash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float mkohina(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mhash(i), mhash(i + vec2(1.0, 0.0)), f.x), mix(mhash(i + vec2(0.0, 1.0)), mhash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 q = vMaa.xz;
    float iso = mkohina(q * 0.035) * 0.6 + mkohina(q * 0.11 + 7.3) * 0.4;
    float pieni = mkohina(q * 0.9 + 3.1) * 0.6 + mkohina(q * 3.7) * 0.4;
    diffuseColor.rgb *= mix(0.72, 1.06, iso) * mix(0.9, 1.05, pieni);
    ${nurmi ? 'float kulunut = smoothstep(0.5, 0.18, iso + (pieni - 0.5) * 0.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.2) * (0.8 + 0.4 * pieni), kulunut * 0.55);' : ''}
    float lahella = 1.0 - smoothstep(0.02, 0.3, fwidth(q.x) + fwidth(q.y));   // fine detail fades out before it shimmers
    ${nurmi ? `float korsi = mkohina(q * vec2(23.0, 31.0)) * 0.5 + mkohina(q * 57.0) * 0.5;
    diffuseColor.rgb *= 1.0 + (korsi - 0.5) * 0.6 * lahella;
    float kuiva = smoothstep(0.42, 0.8, mkohina(q * 0.06 + 31.0) + (pieni - 0.5) * 0.2);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.13, 0.6), kuiva * 0.5);
    diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.6, 0.7, mkohina(q * 0.7 + 19.0));
    diffuseColor.rgb *= 1.0 + 0.045 * sin(dot(q, vec2(0.8, 0.6)) * 3.9) * (1.0 - kulunut) * smoothstep(0.3, 0.7, mkohina(q * 0.02 + 3.0));` : ''}
    ${asfaltti ? `diffuseColor.rgb *= 1.0 + (mkohina(q * 41.0) - 0.5) * 0.3 * lahella;
    float rako = abs(mkohina(q * 0.55 + 3.0) - 0.5) + abs(mkohina(q * 2.3 + 9.0) - 0.5) * 0.35;
    diffuseColor.rgb *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.014, rako)) * smoothstep(0.0, 0.5, lahella + 0.3);` : ''}
    ${asfaltti ? 'float oljy = smoothstep(0.78, 0.95, mkohina(q * 0.45 + 11.0)); diffuseColor.rgb *= 1.0 - oljy * 0.35; float paikka = step(0.86, mhash(floor(q / 3.0) + 0.5)); diffuseColor.rgb *= 1.0 - paikka * 0.12;' : ''}
  }`);
    };
    m.customProgramCacheKey = () => 'maa3-' + nurmi + asfaltti + (mat.map ? 'k' : 'e');
    maaKorvatut.set(mat, m);
    return m;
  };

  // --- meshes by name ----------------------------------------------------------------------------------------------
  gm.scene.updateMatrixWorld(true);
  const meshit = new Map(), lasiVc = new Map();
  const punaProfiili = new THREE.MeshStandardMaterial({ name: 'Kit_Lista_punainen_profiili', color: new THREE.Color(0.42, 0.035, 0.03), roughness: 0.45, metalness: 0.3 });
  for (const o of gm.scene.children) {
    const osat = [];
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    o.traverse((c) => {
      if (!c.isMesh) return;
      const rel = new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld);
      const identiteetti = rel.equals(new THREE.Matrix4());
      osat.push({ geo: c.geometry, mat: Array.isArray(c.material) ? c.material.map(kasittele) : kasittele(c.material), rel: identiteetti ? null : rel });
    });
    const valmiit = kasvinOsat(o.name) || yhdista(o.name, osat);   // trees and bushes are rebuilt (kasvit.js)
    if (/^SM_R\d/.test(o.name)) for (const q of valmiit) {
      const n = q.mat.name || '';
      if (Array.isArray(q.mat) || !/Lasi/.test(n) || /Lasi_valo|Lasi_parveke/.test(n) || q.mat.map) continue;
      q.geo = ikkunaVarit(q.geo, q.mat.vertexColors ? null : q.mat.color);
      if (!q.mat.vertexColors) {
        if (!lasiVc.has(q.mat)) { const m = q.mat.clone(); m.vertexColors = true; m.color.set(0xffffff); m.userData.kiiltava = true; kiiltavat.push(m); lasiVc.set(q.mat, m); }
        q.mat = lasiVc.get(q.mat);
      }
    }
    // Telluskatu 4: the red aluminium profiles along the top and bottom of every smoked balcony pane
    if (/^SM_R41_/.test(o.name)) for (const q of [...valmiit]) if (/Lasi_parveke_tumma/.test(q.mat.name || '')) {
      const g = profiilit(q.geo);
      if (g) valmiit.push({ geo: g, mat: punaProfiili, rel: q.rel });
    }
    meshit.set(o.name, valmiit);
  }

  // --- buildings ---------------------------------------------------------------------------------------------------
  const talot = new Map();
  const bboxTalo = new Map();
  for (const r of tormays.kategoriat.rakennukset) {
    const id = r.src.split(' ')[0];
    let b = r.bbox;   // Blender [x0, y0, x1, y1]
    if (!b && r.c && r.size) {   // box part (e.g. a colonnade): rotated box -> AABB
      const c = Math.abs(Math.cos(r.yaw || 0)), s = Math.abs(Math.sin(r.yaw || 0));
      const hx = (r.size[0] * c + r.size[1] * s) / 2, hy = (r.size[0] * s + r.size[1] * c) / 2;
      b = [r.c[0] - hx, r.c[1] - hy, r.c[0] + hx, r.c[1] + hy];
    }
    if (!b) continue;
    const v = { x0: b[0], x1: b[2], z0: -b[3], z1: -b[1], korkeus: r.korkeus };
    const vanha = bboxTalo.get(id);
    if (vanha) { vanha.x0 = Math.min(vanha.x0, v.x0); vanha.x1 = Math.max(vanha.x1, v.x1); vanha.z0 = Math.min(vanha.z0, v.z0); vanha.z1 = Math.max(vanha.z1, v.z1); vanha.korkeus = Math.max(vanha.korkeus, v.korkeus); }
    else bboxTalo.set(id, v);
  }
  for (const [id, t] of Object.entries(sij.talot)) {
    const bb = bboxTalo.get(id) || (() => {
      const m = sij.meshit[t.ala || t.koko];
      return m ? { x0: m.bbox[0][0], x1: m.bbox[1][0], z0: -m.bbox[1][1], z1: -m.bbox[0][1], korkeus: t.korkeus } : null;
    })();
    if (!bb) continue;
    talot.set(id, {
      id, nimi: t.nimi.replace(/^R\d+[A-Z]?\s*/, '').replace(/ ?(yes|carport|garage|garages|shed|retail|commercial)_\d+.*$/, '').trim() || id,
      korkeus: t.korkeus, leikkaus: t.leikkaus_z || 3.5, bbox: bb,
      x: (bb.x0 + bb.x1) / 2, z: (bb.z0 + bb.z1) / 2,
      ala: [], yla: [], koko: [], sisa: [], muut: [], col: [], bvh: null,
    });
  }

  // --- instances ---------------------------------------------------------------------------------------------------
  const kartta = new THREE.Group(); kartta.name = 'kartta';
  scene.add(kartta);
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  const matriisi = (inst, kohde) => {
    _p.set(inst[0], inst[1], inst[2]); _q.set(inst[4], inst[5], inst[6], inst[3]); _s.set(inst[7], inst[8], inst[9]);
    _m.compose(_p, _q, _s);
    return kohde.multiplyMatrices(C, _m).multiply(Ci);
  };
  const tuhottavat = [];   // registry of destructible prop instances
  const maaMeshit = [];    // ground surfaces (what an explosion lands on)
  let kolmiot = 0, piirrot = 0;
  for (const g of sij.ryhmat) {
    const osat = meshit.get(g.mesh);
    if (!osat) { console.warn('mesh puuttuu', g.mesh); continue; }
    const varjo = VARJOT.has(g.ryhma);
    // roof structures, the mural, the Piletti terrace and shop signs have no `talo` in the export: tie them to their
    // building by name, so they come down with it instead of hanging in the air
    const nimiTalo = g.talo ? null : g.mesh.match(/^SM_(R\d+[A-Z]?)_/)?.[1]
      || (/^SM_teksti_(Piletti|PELTOSAAREN)/.test(g.mesh) ? 'R49' : /^SM_teksti_K_Market/.test(g.mesh) ? 'R38' : null);
    const talo = talot.get(g.talo || nimiTalo) || null;
    if (g.instanssit.length === 1 || nimiTalo) {   // building parts get their own meshes (they move in a collapse)
      for (const inst of g.instanssit) for (const o of osat) {
        const M = matriisi(inst, new THREE.Matrix4());
        const mesh = new THREE.Mesh(o.geo, o.mat);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(M); if (o.rel) mesh.matrix.multiply(o.rel);
        mesh.castShadow = varjo && !VARJOTTOMAT.test(o.mat.name || ''); mesh.receiveShadow = true;
        mesh.name = g.mesh;
        kartta.add(mesh); piirrot++;
        kolmiot += (o.geo.index ? o.geo.index.count : o.geo.attributes.position.count) / 3;
        if (MAA.has(g.ryhma)) { mesh.material = maaMat(mesh.material); maaMeshit.push(mesh); }
        if (talo) {
          mesh.userData.perus = mesh.matrix.clone();
          const lista = talo[g.osa] || talo.muut;
          lista.push(mesh);
        }
      }
      continue;
    }
    // many copies -> one InstancedMesh per primitive
    const n = g.instanssit.length;
    const matsit = g.instanssit.map((inst) => matriisi(inst, new THREE.Matrix4()));
    const im = osat.map((o) => {
      const m = new THREE.InstancedMesh(o.geo, o.mat, n);
      for (let i = 0; i < n; i++) {
        _m2.copy(matsit[i]); if (o.rel) _m2.multiply(o.rel);
        m.setMatrixAt(i, _m2);
      }
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = varjo; m.receiveShadow = true;
      if (o.varjoMat) m.customDepthMaterial = o.varjoMat;   // leaf cards: the texture cuts the shadow
      m.name = g.mesh;
      m.computeBoundingSphere();
      kartta.add(m); piirrot++;
      kolmiot += n * (o.geo.index ? o.geo.index.count : o.geo.attributes.position.count) / 3;
      return m;
    });
    let laji = LAJI[g.ryhma];
    if (g.ryhma === 'Piha_Kasvillisuus') laji = /pensas|paju|kukka|heina/i.test(g.mesh + (g.proto || '')) ? 'pensas' : 'puu';
    if (laji) {
      for (let i = 0; i < n; i++) {
        const e = matsit[i].elements;
        tuhottavat.push({ laji, mesh: g.mesh, im, i, x: e[12], y: e[13], z: e[14], perus: matsit[i], rel: osat.map((o) => o.rel), tila: 0 });
      }
    }
  }

  // --- building trim: eaves and plinths from each building's own outline --------------------------------------------
  // (käyttäjä 17.12.: "It still looks like Minecraft") The cut surface at 3.5 m is the footprint: its boundary edges
  // give a sheet-metal eave that overhangs the wall top (a shadow line under it, a broken silhouette from above) and a
  // dark plinth band along the ground with gaps at the doors. The trim joins the building's mesh lists before tuho.js
  // patches them, so holes, fires and collapses treat it as part of the house.
  {
    const ovet = new Map();
    const lisaaOvi = (id, x, z) => { if (!ovet.has(id)) ovet.set(id, []); ovet.get(id).push([x, z]); };
    for (const o of navi.ovet || []) lisaaOvi(o.talo.split(' ')[0], o.p[0], -o.p[1]);
    for (const v of pd.vallattavat_talot || []) for (const o of v.ovet || []) lisaaOvi(v.id, o.p[0], -o.p[1]);
    const listaMat = new THREE.MeshStandardMaterial({ name: 'Kit_Hionta_lista', vertexColors: true, roughness: 0.7, metalness: 0.15 });
    const PELTI = [0.13, 0.135, 0.14], ALA = [0.05, 0.05, 0.052], SOKKELI = [0.17, 0.165, 0.16];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const t of talot.values()) {
      if (t.korkeus > 20 || t.korkeus < 5 || /^R(38|49)$/.test(t.id)) continue;   // the towers and the shops have their own tops
      const m = t.yla.find((q) => /Leikkaus/.test(q.material.name || ''));
      if (!m) continue;
      // boundary edges of the cut surface, with the outward direction
      const p = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : p.count, reunat = new Map();
      const av = (v) => Math.round(v.x * 50) + ',' + Math.round(v.z * 50);
      for (let i = 0; i + 2 < n; i += 3) {
        const k = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(m.matrix));
        for (let j = 0; j < 3; j++) {
          const A = k[j], B = k[(j + 1) % 3], C = k[(j + 2) % 3], ka = av(A), kb = av(B);
          if (ka === kb) continue;
          const avain = ka < kb ? ka + '|' + kb : kb + '|' + ka, e = reunat.get(avain);
          if (e) e.n++; else reunat.set(avain, { n: 1, A, B, C });
        }
      }
      const ylaOsat = [], alaOsat = [];
      const laatikko = (lista, L, h, d, cx, cy, cz, kulma, vari, alaVari = null) => {
        const g = new THREE.BoxGeometry(L, h, d).toNonIndexed(); g.deleteAttribute('uv');
        const nn = g.attributes.normal, col = new Float32Array(nn.count * 3);
        for (let i = 0; i < nn.count; i++) col.set(alaVari && nn.getY(i) < -0.5 ? alaVari : vari, i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.rotateY(kulma); g.translate(cx, cy, cz); lista.push(g);
      };
      for (const e of reunat.values()) {
        if (e.n !== 1) continue;
        a.copy(e.A); b.copy(e.B); c.copy(e.C);
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
        if (L < 0.08) continue;
        let nx = dz / L, nz = -dx / L;
        if ((c.x - a.x) * nx + (c.z - a.z) * nz > 0) { nx = -nx; nz = -nz; }   // away from the triangle = outwards
        const kulma = Math.atan2(-dz, dx), kx = (a.x + b.x) / 2, kz = (a.z + b.z) / 2;
        // eave: fascia board with a dark soffit, overhanging 0.32 m
        const R = 0.32;
        laatikko(ylaOsat, L + R * 2, 0.16, R + 0.06, kx + nx * (R / 2 - 0.03), t.korkeus + 0.03, kz + nz * (R / 2 - 0.03), kulma, PELTI, ALA);
        // plinth: skip the stretch in front of each door
        const aukot = [];
        for (const [ox, oz] of ovet.get(t.id) || []) {
          const s = ((ox - a.x) * dx + (oz - a.z) * dz) / L, et = Math.abs((ox - a.x) * nx + (oz - a.z) * nz);
          if (et < 2.2 && s > -1.2 && s < L + 1.2) aukot.push([s - 1.2, s + 1.2]);
        }
        aukot.sort((q, r) => q[0] - r[0]);
        let alku = 0;
        for (const [s0, s1] of [...aukot, [L, L]]) {
          const loppu = Math.min(L, s0);
          if (loppu - alku > 0.15) {
            const sk = (alku + loppu) / 2;
            laatikko(alaOsat, loppu - alku + (aukot.length ? 0 : 0.14), 0.55, 0.14, a.x + dx / L * sk + nx * 0.03, 0.275, a.z + dz / L * sk + nz * 0.03, kulma, SOKKELI);
          }
          alku = Math.max(alku, s1);
        }
      }
      for (const [lista, osat] of [[t.yla, ylaOsat], [t.ala, alaOsat]]) {
        if (!osat.length) continue;
        const mesh = new THREE.Mesh(mergeGeometries(osat), listaMat);
        mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'SM_' + t.id + '_lista';   // the dark soffit reads as the shadow line: no shadow pass needed
        mesh.userData.perus = mesh.matrix.clone();
        kartta.add(mesh); lista.push(mesh); piirrot++;
      }
    }
  }

  // --- collision BVHs ----------------------------------------------------------------------------------------------
  gc.scene.updateMatrixWorld(true);
  const staattiset = [];
  const colNimet = [];
  gc.scene.traverse((o) => {
    if (!o.isMesh) return;
    colNimet.push(o.name);
    const nimi = o.name;
    if (/^COL_raja/.test(nimi)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const lkm = idx ? idx.count : pos.count;
    const a = new Float32Array(lkm * 3), v = new THREE.Vector3();
    for (let i = 0; i < lkm; i++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z;
    }
    // the two shops with interiors are exported as shared meshes: give their walls and furniture back to the buildings,
    // so they take hits, the men inside can shoot out, and nothing invisible is left standing after a collapse
    if (/^COL_kuoret/.test(nimi)) {
      const kuoret = ['R38', 'R49'].map((id) => talot.get(id)).filter(Boolean), osat = new Map();
      for (let i = 0; i < a.length; i += 9) {
        const x = (a[i] + a[i + 3] + a[i + 6]) / 3, z = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
        const t = kuoret.find((q) => x > q.bbox.x0 - 1 && x < q.bbox.x1 + 1 && z > q.bbox.z0 - 1 && z < q.bbox.z1 + 1) || null;
        if (!osat.has(t)) osat.set(t, []);
        for (let k = 0; k < 9; k++) osat.get(t).push(a[i + k]);
      }
      for (const [t, l] of osat) (t ? t.col : staattiset).push(new Float32Array(l));
      return;
    }
    const m = nimi.replace(/\.?\d{3}$/, '').match(/^COL_(R\d+[A-Z]?)(_|$)/);
    const sisa = /^COL_sisa_KMarket/i.test(nimi) ? 'R38' : /^COL_sisa_Piletti/i.test(nimi) ? 'R49' : null;
    const t = sisa ? talot.get(sisa) : m && (talot.get(m[1]) || talot.get(m[1].replace(/[A-Z]$/, '')));
    if (t) t.col.push(a); else staattiset.push(a);
  });
  const bvhListasta = (lista) => {
    let n = 0; for (const a of lista) n += a.length;
    const kaikki = new Float32Array(n); let off = 0;
    for (const a of lista) { kaikki.set(a, off); off += a.length; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(kaikki, 3));
    return new MeshBVH(geo);
  };
  const staattinen = bvhListasta(staattiset);
  for (const t of talot.values()) {
    if (t.col.length) t.bvh = bvhListasta(t.col);
    t.col = null;
  }

  for (const m of [...yhdMat.values(), ...kiiltavat]) if (m.userData.kiiltava) { m.envMap = taivasKuva; m.envMapIntensity = 0.9; }

  return new Kartta({ kartta, talot, tuhottavat, maaMeshit, staattinen, pd, sij, tormays, navi, tilasto: { kolmiot: Math.round(kolmiot), piirrot, colNimet } });
}

const _ray = new THREE.Ray(), _dir = new THREE.Vector3();

const PINTA = [[/Asfaltti/, 'asfaltti'], [/Betonikiveys|Laituri|kiveys/i, 'kiveys'], [/Sora|Raide/, 'sora'], [/Vesi/, 'vesi'], [/Nurmi|Metsa/, 'nurmi']];
const _rc = new THREE.Raycaster();

export class Kartta {
  constructor(o) { Object.assign(this, o); this.taloLista = [...this.talot.values()]; this._pinnat = new Map(); }

  /** Strength of the sky reflections (time of day); the materials may have been cloned by tuho.js. */
  heijastus(k) {
    this.kartta.traverse((o) => { if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m.userData.kiiltava) m.envMapIntensity = k; });
  }

  /** Light quality mode: drop the reflections altogether (about 1 ms of GPU). */
  heijastuksetPaalle(paalle) {
    if (paalle === !this._eiHeijastuksia) return;
    this._eiHeijastuksia = !paalle;
    this.kartta.traverse((o) => {
      if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m.userData.kiiltava) continue;
        if (!paalle && m.envMap) { this._taivasKuva = m.envMap; m.envMap = null; m.needsUpdate = true; }
        else if (paalle && !m.envMap) { m.envMap = this._taivasKuva; m.needsUpdate = true; }
      }
    });
  }

  /** Ground surface type under (x, z): asfaltti | kiveys | sora | vesi | nurmi (cached per 2 m cell). */
  pinta(x, z) {
    const a = Math.floor(x / 2) * 100000 + Math.floor(z / 2);
    if (this._pinnat.has(a)) return this._pinnat.get(a);
    _rc.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
    _rc.far = 80;
    const h = _rc.intersectObjects(this.maaMeshit, false)[0];
    let tyyppi = 'nurmi';
    if (h) {
      const m = Array.isArray(h.object.material) ? h.object.material[h.face?.materialIndex ?? 0] : h.object.material;
      for (const [re, t] of PINTA) if (re.test(m?.name || '')) { tyyppi = t; break; }
    }
    this._pinnat.set(a, tyyppi);
    return tyyppi;
  }

  /**
   * A destroyed prop (fence panel, car, shelter, post, tree, bench) stops being an obstacle: the triangles of its
   * collision box are squashed to nothing. Returns the removed box in scene coordinates, or null.
   */
  poistaEste(e) {
    const laji = { aita: 'aidat', auto: 'autot', katos: 'jatekatokset', tolppa: 'tolpat', puu: 'puut', pikku: 'kalusteet' }[e.laji];
    if (!laji) return null;
    if (!this._esteet) this._indeksoiEsteet();
    let paras = null, pd = 1e9;
    const ex = Math.floor(e.x / 8), ez = Math.floor(e.z / 8);
    for (let i = ex - 1; i <= ex + 1; i++) for (let j = ez - 1; j <= ez + 1; j++) for (const q of this._esteet.get(i * 10000 + j) || []) {
      if (q.laji !== laji || q.pois) continue;
      const [u, v] = q.paikallinen(e.x, e.z);
      if (Math.abs(u) > q.hx + 0.7 || Math.abs(v) > q.hz + 0.7) continue;
      const d = Math.hypot(e.x - q.x, e.z - q.z);
      if (d < pd) { pd = d; paras = q; }
    }
    if (!paras) return null;
    paras.pois = true;
    const P = this.staattinen.geometry.attributes.position.array, m = 0.12;
    for (let i = Math.floor((paras.x - 8) / 8); i <= Math.floor((paras.x + 8) / 8); i++)
      for (let j = Math.floor((paras.z - 8) / 8); j <= Math.floor((paras.z + 8) / 8); j++)
        for (const o of this._kolmiot.get(i * 10000 + j) || []) {
          let sisalla = true;
          for (let k = 0; k < 9 && sisalla; k += 3) {
            const [u, v] = paras.paikallinen(P[o + k], P[o + k + 2]), y = P[o + k + 1];
            sisalla = Math.abs(u) <= paras.hx + m && Math.abs(v) <= paras.hz + m && y >= paras.y0 - m && y <= paras.y1 + m;
          }
          if (sisalla) for (let k = 3; k < 9; k++) P[o + k] = P[o + (k % 3)];
        }
    this._refit = true;
    return paras;
  }

  _indeksoiEsteet() {
    const lisaa = (map, x, z, v) => { const a = Math.floor(x / 8) * 10000 + Math.floor(z / 8); if (!map.has(a)) map.set(a, []); map.get(a).push(v); };
    this._esteet = new Map(); this._kolmiot = new Map();
    for (const [laji, lista] of Object.entries(this.tormays.kategoriat)) for (const r of lista) {
      if (!r.c || !r.size || laji === 'raja' || laji === 'rakennukset') continue;
      const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0), x = r.c[0], z = -r.c[1];
      lisaa(this._esteet, x, z, { laji, x, z, y0: r.c[2] - r.size[2] / 2, y1: r.c[2] + r.size[2] / 2, hx: r.size[0] / 2, hz: r.size[1] / 2,
        paikallinen: (px, pz) => { const dx = px - x, dy = z - pz; return [dx * c + dy * s, dy * c - dx * s]; } });
    }
    const P = this.staattinen.geometry.attributes.position.array;
    for (let o = 0; o < P.length; o += 9) lisaa(this._kolmiot, P[o], P[o + 2], o);
  }

  /** Apply the removals made since the last frame to the collision tree. */
  paivitaEsteet() { if (this._refit) { this._refit = false; this.staattinen.refit(); } }

  /** Is (x, y, z) in a part of the building that has fallen? */
  poissa(t, x, y, z) {
    if (!t?.palat) return false;
    for (const q of t.palat) if (y > q.y + 0.4 && Math.hypot(x - q.x, z - q.z) < q.r * 0.92) return true;
    return false;
  }

  /** Height of the exposed floor at (x, z): the roof, or where the fallen part was cut off. */
  lattia(t, x, z) {
    let y = t.korkeus;
    for (const q of t.palat || []) if (Math.hypot(x - q.x, z - q.z) < q.r * 0.92) y = Math.min(y, q.y);
    return y;
  }

  /** A part fell: the cached ground-surface and window answers for this building are stale. */
  lohkaise(t) { for (const u of t.sisalla) u._ikk = null; }

  /** First hit on a building's shell that still exists (the ray sits in _ray). */
  _talonOsuma(t, max) {
    if (!t.palat) return t.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, max);
    let paras = null;
    for (const h of t.bvh.raycast(_ray, THREE.DoubleSide, 0, max)) if ((!paras || h.distance < paras.distance) && !this.poissa(t, h.point.x, h.point.y, h.point.z)) paras = h;
    return paras;
  }

  /** Buildings whose 2D box (grown by r) touches the segment's box. */
  _talotJanalla(ax, az, bx, bz, r, fn) {
    const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
    for (const t of this.taloLista) {
      const b = t.bbox;
      if (b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1) continue;
      if (fn(t)) return true;
    }
    return false;
  }

  /**
   * First solid hit on the segment a -> b, or null. ohita = building to ignore (a shooter inside it).
   * Collapsed buildings only block with their broken wall stumps.
   */
  osuma(ax, ay, az, bx, by, bz, ohita = null, vainTalot = false) {
    _dir.set(bx - ax, by - ay, bz - az);
    const pituus = _dir.length();
    if (pituus < 1e-4) return null;
    _ray.origin.set(ax, ay, az); _ray.direction.copy(_dir).multiplyScalar(1 / pituus);
    let paras = null;
    if (!vainTalot) {
      const h = this.staattinen.raycastFirst(_ray, THREE.DoubleSide, 0, pituus);
      if (h) paras = { etaisyys: h.distance, piste: h.point.clone(), normaali: h.face ? h.face.normal.clone() : null, talo: null };
      if (paras && paras.normaali && paras.normaali.dot(_ray.direction) > 0) paras.normaali.negate();
    }
    this._talotJanalla(ax, az, bx, bz, 1, (t) => {
      if (t === ohita || !t.bvh) return false;
      const max = paras ? paras.etaisyys : pituus;
      const h = this._talonOsuma(t, max);
      if (!h) return false;
      if (t.romahtanut && h.point.y > RAUNIO.muuri) return false;
      paras = { etaisyys: h.distance, piste: h.point.clone(), normaali: h.face ? h.face.normal.clone() : null, talo: t };
      if (paras.normaali && paras.normaali.dot(_ray.direction) > 0) paras.normaali.negate();
      return false;
    });
    return paras;
  }

  nakyy(ax, ay, az, bx, by, bz, ohita = null) { return !this.osuma(ax, ay, az, bx, by, bz, ohita); }

  /** Building whose footprint contains (x, z) (ray from above against its collision), or null. */
  taloKohdassa(x, z) {
    for (const t of this.taloLista) {
      const b = t.bbox;
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || !t.bvh) continue;
      _ray.origin.set(x, 80, z); _ray.direction.set(0, -1, 0);
      const h = t.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, 90);
      if (h && h.point.y > 0.5) return t;
    }
    return null;
  }

  /** Roof / ground height under (x, z): highest building or 0. */
  korkeus(x, z) {
    let y = 0;
    for (const t of this.taloLista) {
      const b = t.bbox;
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || !t.bvh) continue;
      _ray.origin.set(x, 80, z); _ray.direction.set(0, -1, 0);
      const h = t.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, 90);
      if (h) y = Math.max(y, t.romahtanut ? Math.min(h.point.y, t.raunio * 0.42) : t.palat ? Math.min(h.point.y, this.lattia(t, x, z)) : h.point.y);
    }
    return y;
  }
}
