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

// Ground mask (käyttäjä 17.12.: "It still looks like Minecraft"): the ground is separate flat polygons (lawn, asphalt,
// gravel) that met in razor-sharp straight lines. One top-down picture of the whole district, drawn once at load time
// and blurred, tells every ground fragment how many metres it is from the nearest hard surface (R), whether that edge
// has a kerb (G), from gravel (B) and from a building wall (A). Every ground shader computes the same edge strip from
// it (bare sand, worn grass, kerb stone, a gravel strip along the walls), so the polygon seams disappear under it.
// A second, coarser mask (R = forest floor, G = lawn, B = water) blends the lawn and forest-floor textures over a few
// metres and draws a muddy, ragged waterline on both sides of the water polygons.
const MASKI = { x0: -352, z0: -376, w: 1150, h: 760, mpp: 0.35, sigma: 0.5 };
const MASKI2 = { mpp: 1.0, sigma: 1.3 };
const MAA_U = {
  uMaaMaski: { value: null }, uMaaMaski2: { value: null },
  uMaaAlue: { value: new THREE.Vector4(MASKI.x0, MASKI.z0 + MASKI.h, 1 / MASKI.w, 1 / MASKI.h) },
  uNurmiKa: { value: new THREE.Color(0.3, 0.36, 0.2) }, uMetsaKa: { value: new THREE.Color(0.22, 0.26, 0.15) },   // mean texture colours
};
// The ground layers: every mesh is flattened to one common height (they were up to 10 cm apart, and every step drew a
// dark ambient-occlusion hairline along the paths, kerbs and lawns: N8AO sees any depth step, even a polygonOffset).
// Which layer is on top comes from the drawing order instead: the ground is drawn first of all opaque things, layer
// by layer in this order, with the depth test always passing (but writing depth, so everything after it is hidden below ground as
// before). Layers lie 0.02 mm apart in the same order, for passes that draw with their own material (distance pass)
// and for Kartta.pinta().
const MAA_KERROS = [
  ['SM_Maa_Peltosaari', 0], ['SM_Alue_asuinalue', 0], ['SM_Alue_rata_alue', 1], ['SM_Alue_nurmi', 2], ['SM_Alue_puisto', 2],
  ['SM_Alue_metsa', 3], ['SM_Alue_pensaikko', 3], ['SM_Alue_urheilu', 3], ['SM_Alue_vesi', 4], ['SM_Purot', 4],
  ['SM_Alue_pysakointi', 5], ['SM_Alue_aukio', 6], ['SM_Tiet_polut', 6], ['SM_Tiet_huoltotiet', 7], ['SM_Tiet_asuinkadut', 7],
  ['SM_Tiet_kokoojakadut', 7], ['SM_Tiet_kevyt_liikenne', 7], ['SM_Telluskatu', 8],
];
const MAA_TASO = new Map(MAA_KERROS.map(([n, t], i) => [n, { y: 0.008 + i * 0.00002, taso: t, jarj: i }]));
// The pond and the brooks: a calm surface with the sky's sheen (the reflections follow the time of day at 0.55 of the
// windows' strength) and a faint ripple that drifts; the clock is set when a water mesh is drawn.
const VESI_AIKA = { value: 0 };
const VESI_VAREILY = `#include <normal_fragment_maps>
  {
    vec2 q = vMaa.xz; float e = 0.12;
    vec2 t1 = vec2(0.11, 0.07) * uVesiAika, t2 = vec2(-0.08, 0.05) * uVesiAika;
    float pxv = fwidth(q.x) + fwidth(q.y), wH = 1.0 - smoothstep(0.08, 0.3, pxv), wK = 1.0 - smoothstep(0.3, 1.2, pxv);   // no shimmer far away
    if (wK > 0.0) {   // (a broad third swell would tilt the surface by almost nothing: left out, 6 noise reads per pixel)
      #define VH(p) (mkohina((p) * 1.9 + vec2(3.0, 7.0) + t1) * 0.6 * wK + mkohina((p) * vec2(5.3, 4.1) + vec2(11.0, 2.0) + t2) * 0.3 * wH)
      float h0 = VH(q), hx = VH(q + vec2(e, 0.0)), hz = VH(q + vec2(0.0, e));
      #undef VH
      float kk = 0.04 * (1.0 - gRanta);   // still mud at the waterline
      vec3 nW = normalize(vec3(-(hx - h0) / e * kk, 1.0, -(hz - h0) / e * kk));
      normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
    }
  }`;
const vesiKello = () => { VESI_AIKA.value = performance.now() / 1000; };

/** Draws ground (and buildings) from above in painter's order, blurs it, returns the mipmapped texture. */
function piirraMaski(renderer, kohteet, mpp, sigma) {
  const W = Math.round(MASKI.w / mpp), H = Math.round(MASKI.h / mpp);
  const mats = new Map();
  const sc = new THREE.Scene();
  for (const { mesh, c, jarj } of kohteet) {
    const avain = c.join(',');
    if (!mats.has(avain)) mats.set(avain, new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Vector4(...c) } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec4 c; void main(){ gl_FragColor = c; }',
    }));
    const k = new THREE.Mesh(mesh.geometry, mats.get(avain));
    k.matrixAutoUpdate = false; k.matrix.copy(mesh.matrix); k.matrixWorldNeedsUpdate = true; k.frustumCulled = false; k.renderOrder = jarj;
    sc.add(k);
  }
  const cam = new THREE.OrthographicCamera(-MASKI.w / 2, MASKI.w / 2, MASKI.h / 2, -MASKI.h / 2, 1, 200);
  cam.position.set(MASKI.x0 + MASKI.w / 2, 120, MASKI.z0 + MASKI.h / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z);
  cam.updateMatrixWorld(true);
  const rt = (o) => new THREE.WebGLRenderTarget(W, H, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, ...o });
  const a = rt({ samples: 4 }), b = rt({}), c = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  for (const x of [a, b, c]) { x.texture.wrapS = x.texture.wrapT = THREE.ClampToEdgeWrapping; x.texture.colorSpace = THREE.NoColorSpace; }
  c.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  renderer.setRenderTarget(a); renderer.render(sc, cam);
  // separable Gaussian blur: the blurred coverage is a smooth distance field around every edge
  const spx = sigma / mpp, R = Math.ceil(spx * 3);
  const painot = []; let summa = 0;
  for (let i = -R; i <= R; i++) { const p = Math.exp(-i * i / (2 * spx * spx)); painot.push(p); summa += p; }
  const sumu = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec4 s = vec4(0.0);
${painot.map((p, i) => `  s += texture2D(t, vUv + d * ${(i - R).toFixed(1)}) * ${(p / summa).toFixed(6)};`).join('\n')}
  gl_FragColor = s; }`,
  });
  const sc2 = new THREE.Scene(), nelio = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sumu); nelio.frustumCulled = false; sc2.add(nelio);
  const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  sumu.uniforms.t.value = a.texture; sumu.uniforms.d.value.set(1 / W, 0); renderer.setRenderTarget(b); renderer.render(sc2, cam2);
  sumu.uniforms.t.value = b.texture; sumu.uniforms.d.value.set(0, 1 / H); renderer.setRenderTarget(c); renderer.render(sc2, cam2);
  a.dispose(); b.dispose(); sumu.dispose(); nelio.geometry.dispose(); for (const m of mats.values()) m.dispose();
  return c;
}

// --- shore: reed beds and stones along the water's edge --------------------------------------------------------------
// The pond and the brooks ended in bare mud on straight polygon sides with sharp corners. Along every boundary edge of
// the water polygons (an edge with one triangle), every 0.9 m: reeds in patches 0.15-1.25 m out into the water, now
// and then a stone on the waterline. None where the land side is water too (brook meets pond) or where a path or road
// runs along or across. Two InstancedMeshes, nothing destructible, no shadows from the reeds.
/** Triangles (flat x1,z1,x2,z2,x3,z3 list) in 2 m cells: (x, z) => inside one of them? */
function kolmioHaku(t) {
  const solut = new Map(), K = 2;
  for (let i = 0; i < t.length; i += 6) {
    const a0 = Math.floor(Math.min(t[i], t[i + 2], t[i + 4]) / K), a1 = Math.floor(Math.max(t[i], t[i + 2], t[i + 4]) / K);
    const b0 = Math.floor(Math.min(t[i + 1], t[i + 3], t[i + 5]) / K), b1 = Math.floor(Math.max(t[i + 1], t[i + 3], t[i + 5]) / K);
    if ((a1 - a0 + 1) * (b1 - b0 + 1) > 20000) continue;
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const k = a * 100003 + b; if (!solut.has(k)) solut.set(k, []); solut.get(k).push(i); }
  }
  return (x, z) => {
    for (const i of solut.get(Math.floor(x / K) * 100003 + Math.floor(z / K)) || []) {
      const x1 = t[i], z1 = t[i + 1], x2 = t[i + 2], z2 = t[i + 3], x3 = t[i + 4], z3 = t[i + 5];
      const d1 = (x - x2) * (z1 - z2) - (x1 - x2) * (z - z2), d2 = (x - x3) * (z2 - z3) - (x2 - x3) * (z - z3), d3 = (x - x1) * (z3 - z1) - (x3 - x1) * (z - z1);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    }
    return false;
  };
}
/** One reed clump: 20 thin blades leaning out, olive at the foot, pale or straw at the tip; normals mostly up. */
function kaislaGeo() {
  let sd = 11;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const pos = [], nor = [], col = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < 20; i++) {
    const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * 0.25, x0 = Math.cos(a) * rr, z0 = Math.sin(a) * rr;
    const H = 0.8 + rnd() * 0.9, kal = 0.1 + rnd() * 0.35, w = (0.04 + rnd() * 0.02) / 2, kb = rnd() * 6.283;
    const px = Math.cos(kb) * w, pz = Math.sin(kb) * w;
    const v = [[x0 - px, 0, z0 - pz], [x0 + px, 0, z0 + pz], [x0 + Math.cos(a) * kal, H, z0 + Math.sin(a) * kal]];
    e1.set(v[1][0] - v[0][0], 0, v[1][2] - v[0][2]); e2.set(v[2][0] - v[0][0], v[2][1], v[2][2] - v[0][2]);
    n.crossVectors(e1, e2).normalize().multiplyScalar(0.4); n.y += 0.6; n.normalize();
    const karki = rnd() < 0.3 ? [0.55, 0.5, 0.3] : [0.45, 0.45, 0.22];
    for (const [k, p] of v.entries()) { pos.push(...p); nor.push(n.x, n.y, n.z); col.push(...(k < 2 ? [0.16, 0.2, 0.08] : karki)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function rantaKasvit(maaMeshit, kartta) {
  const t0 = performance.now(), v = new THREE.Vector3();
  const kolmiot = (m, suodatin = null) => {
    const p = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : p.count, out = [];
    for (let i = 0; i + 2 < n; i += 3) {
      const k = [];
      for (let j = 0; j < 3; j++) { v.fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(m.matrix); k.push(v.x, v.z); }
      if (!suodatin || suodatin(k)) out.push(...k);
    }
    return out;
  };
  const vedet = maaMeshit.filter((m) => [m.material].flat().some((x) => /Vesi/.test(x.name || '')));
  if (!vedet.length) return { ms: 0, kaislat: 0, kivet: 0, piirrot: 0, kolmiot: 0 };
  const vesi = vedet.flatMap((m) => kolmiot(m));
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < vesi.length; i += 2) { x0 = Math.min(x0, vesi[i]); x1 = Math.max(x1, vesi[i]); z0 = Math.min(z0, vesi[i + 1]); z1 = Math.max(z1, vesi[i + 1]); }
  const lahella = (k) => Math.max(k[0], k[2], k[4]) > x0 - 5 && Math.min(k[0], k[2], k[4]) < x1 + 5 && Math.max(k[1], k[3], k[5]) > z0 - 5 && Math.min(k[1], k[3], k[5]) < z1 + 5;
  const vedessa = kolmioHaku(vesi);
  const tiella = kolmioHaku(maaMeshit.filter((m) => /^SM_(Tiet|Telluskatu)|aukio|pysakointi/.test(m.name)).flatMap((m) => kolmiot(m, lahella)));
  const h = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
  const laikku = (x, z) => 0.5 + 0.25 * Math.sin(x * 0.21 + z * 0.13) + 0.25 * Math.sin(x * 0.07 - z * 0.19 + 1.7);
  const vapaa = (x, z, r) => !tiella(x, z) && !tiella(x + r, z) && !tiella(x - r, z) && !tiella(x, z + r) && !tiella(x, z - r);   // no blade or stone over a path
  const kaislat = [], kivet = [];
  for (const m of vedet) {
    // boundary edges, outwards = away from the triangle's third corner = to land
    const t = kolmiot(m), reunat = new Map(), av = (i) => Math.round(t[i] * 20) + ',' + Math.round(t[i + 1] * 20);
    for (let i = 0; i < t.length; i += 6) for (let j = 0; j < 3; j++) {
      const a = i + j * 2, b = i + ((j + 1) % 3) * 2, c = i + ((j + 2) % 3) * 2, ka = av(a), kb = av(b);
      if (ka === kb) continue;
      const k = ka < kb ? ka + '|' + kb : kb + '|' + ka, e = reunat.get(k);
      if (e) e.n++; else reunat.set(k, { n: 1, a, b, c });
    }
    for (const e of reunat.values()) {
      if (e.n !== 1) continue;
      const ax = t[e.a], az = t[e.a + 1], dx = t[e.b] - ax, dz = t[e.b + 1] - az, L = Math.hypot(dx, dz);
      if (L < 0.2) continue;
      let nx = dz / L, nz = -dx / L;
      if ((t[e.c] - ax) * nx + (t[e.c + 1] - az) * nz > 0) { nx = -nx; nz = -nz; }
      for (let s = 0.45; s < L; s += 0.9) {
        const x = ax + dx / L * s, z = az + dz / L * s, r = h(x, z);
        if (vedessa(x + nx * 1.5, z + nz * 1.5) || [0, 0.5, 1, 1.5].some((d) => tiella(x + nx * d, z + nz * d))) continue;
        const k = laikku(x, z);
        if (k > 0.55) for (let j = 0; j < 2; j++) {
          const r2 = h(x + j * 3.1, z - j * 1.7), sis = 0.15 + r2 * 1.1;
          const px = x - nx * sis + (h(z, x + j) - 0.5) * 0.6, pz = z - nz * sis + (h(x - j, z) - 0.5) * 0.6;
          if (vapaa(px, pz, 0.9)) kaislat.push([px, pz, r2]);
        } else if (k < 0.32 && r < 0.3) {
          const o = h(z + 1, x) * 1.2 - 0.15, px = x + nx * o, pz = z + nz * o;
          if (vapaa(px, pz, 0.7)) kivet.push([px, pz, h(x + 5.3, z - 2.1)]);
        }
      }
    }
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const tulos = { kaislat: kaislat.length, kivet: kivet.length, piirrot: 0, kolmiot: 0 };
  if (kaislat.length) {
    // two-sided blades lit by their own up-tilted normal from both sides (the flip would turn the back side black)
    const mat = new THREE.MeshStandardMaterial({ name: 'Kit_Hionta_kaisla', vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(vNormal);'); };
    mat.customProgramCacheKey = () => 'kaisla1';
    const g = kaislaGeo(), im = new THREE.InstancedMesh(g, mat, kaislat.length);
    kaislat.forEach(([x, z, r], i) => { Q.setFromAxisAngle(Y, r * 6.283); const s = 0.75 + r * 0.6; S.set(s, s * (0.8 + r * 0.5), s); T.set(x, 0, z); im.setMatrixAt(i, M.compose(T, Q, S)); });
    im.castShadow = false; im.receiveShadow = true; im.name = 'SM_ranta_kaislat'; im.computeBoundingSphere();
    kartta.add(im); tulos.piirrot++; tulos.kolmiot += kaislat.length * 20;
  }
  if (kivet.length) {
    const g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = 0.82 + 0.36 * h(p.getX(i) * 7.1, p.getZ(i) * 5.3 + p.getY(i)); p.setXYZ(i, p.getX(i) * f, Math.max(-0.1, p.getY(i) * f * 0.6), p.getZ(i) * f); }
    g.deleteAttribute('uv'); g.computeVertexNormals();
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ name: 'Kit_Hionta_rantakivi', roughness: 0.85 }), kivet.length);
    kivet.forEach(([x, z, r], i) => {
      Q.setFromAxisAngle(Y, r * 6.283); const s = 0.5 + r * 1.1; S.set(s, s, s * (0.7 + r * 0.5)); T.set(x, -0.06 * s, z); im.setMatrixAt(i, M.compose(T, Q, S));
      const k = 0.8 + h(z, x + 3.3) * 0.35; im.setColorAt(i, c.setRGB(0.155 * k, 0.144 * k * (0.96 + r * 0.08), 0.122 * k));
    });
    im.castShadow = true; im.receiveShadow = true; im.name = 'SM_ranta_kivet'; im.computeBoundingSphere();
    kartta.add(im); tulos.piirrot++; tulos.kolmiot += kivet.length * g.attributes.position.count / 3;
  }
  tulos.ms = performance.now() - t0;
  return tulos;
}

/** Mean colour of a ground material (texture x colour), linear. */
function keskiVari(mat) {
  const col = mat.color.clone();
  const img = mat.map?.image;
  if (img) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 1, 1);
    const p = g.getImageData(0, 0, 1, 1).data;
    col.multiply(new THREE.Color().setRGB(p[0] / 255, p[1] / 255, p[2] / 255, THREE.SRGBColorSpace));
  }
  return col;
}

function rakennaMaaMaski(renderer, maaMeshit, talot) {
  const t0 = performance.now();
  const vanha = { rt: renderer.getRenderTarget(), vari: renderer.getClearColor(new THREE.Color()), alfa: renderer.getClearAlpha(), auto: renderer.autoClear, varjot: renderer.shadowMap.autoUpdate };
  renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setClearColor(0x000000, 0);
  const nimi = (m) => (Array.isArray(m.material) ? m.material[0] : m.material).name || '';
  const jarj = (m) => MAA_TASO.get(m.name)?.jarj ?? 50;
  // fine mask: hard surface, kerb, gravel, building
  const k1 = maaMeshit.map((m) => {
    const n = nimi(m);
    const c = /Asfaltti|Betonikiveys|kiveys|Laituri/i.test(n) ? (/asuinkadut|kokoojakadut|pysakointi|Telluskatu|aukio/.test(m.name) ? [1, 1, 0, 0] : [1, 0, 0, 0])
      : /Sora|Raide/.test(n) ? [0, 0, 1, 0] : [0, 0, 0, 0];
    return { mesh: m, c, jarj: jarj(m) };
  });
  for (const t of talot.values()) for (const m of [...t.ala, ...t.koko]) k1.push({ mesh: m, c: [0, 0, 0, 1], jarj: 100 });
  const c1 = piirraMaski(renderer, k1, MASKI.mpp, MASKI.sigma);
  // coarse mask: forest floor vs lawn (anything else counts as neither)
  const k2 = maaMeshit.map((m) => ({ mesh: m, c: /Metsa/.test(nimi(m)) ? [1, 0, 0, 0] : /Nurmi/.test(nimi(m)) ? [0, 1, 0, 0] : /Vesi/.test(nimi(m)) ? [0, 0, 1, 0] : [0, 0, 0, 0], jarj: jarj(m) }));
  const c2 = piirraMaski(renderer, k2, MASKI2.mpp, MASKI2.sigma);
  const px = new Uint8Array(4); renderer.readRenderTargetPixels(c2, 1, 1, 1, 1, px);   // wait for the GPU: honest timing
  renderer.setRenderTarget(vanha.rt); renderer.setClearColor(vanha.vari, vanha.alfa); renderer.autoClear = vanha.auto; renderer.shadowMap.autoUpdate = vanha.varjot;
  MAA_U.uMaaMaski.value = c1.texture; MAA_U.uMaaMaski2.value = c2.texture;
  const nm = maaMeshit.find((m) => /Kit_Nurmi/.test(nimi(m))), mm = maaMeshit.find((m) => /Kit_Metsa/.test(nimi(m)));
  if (nm && mm) { MAA_U.uNurmiKa.value.copy(keskiVari(nm.material)); MAA_U.uMetsaKa.value.copy(keskiVari(mm.material)); }
  return { ms: performance.now() - t0, kohde: c1, kohde2: c2 };
}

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
      if (/^SM_R\d/.test(nimi)) g.setAttribute('aOsa', new THREE.BufferAttribute(new Float32Array(n).fill(/Katto|Huopa/.test(o.mat.name || '') ? 1 : 0), 1));   // roof felt (talon koukku)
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
  const p = g.attributes.position, n = p.count, vanha = g.attributes.color, a = new Float32Array(n * 3), ru = new Float32Array(n);
  for (let i = 0; i < n; i += 6) {
    let cx = 0, cy = 0, cz = 0; const m = Math.min(6, n - i);
    for (let k = 0; k < m; k++) { cx += p.getX(i + k); cy += p.getY(i + k); cz += p.getZ(i + k); }
    const s = Math.sin(Math.round(cx / m * 4) * 12.9898 + Math.round(cy / m * 4) * 78.233 + Math.round(cz / m * 4) * 37.719) * 43758.5453, r = s - Math.floor(s), r2 = (r * 97) % 1;
    for (let k = 0; k < m; k++) ru[i + k] = r;
    const savy = r < 0.56 ? [0.55 + r2 * 0.7, 0.55 + r2 * 0.7, 0.6 + r2 * 0.7] : r < 0.72 ? [3.2, 3.0, 2.6] : r < 0.84 ? [2.2, 2.3, 2.4] : r < 0.93 ? [1.9, 1.45, 1.0] : [0.3, 0.3, 0.32];
    for (let k = 0; k < m; k++) {
      const b = vanha ? [vanha.getX(i + k), vanha.getY(i + k), vanha.getZ(i + k)] : [vari.r, vari.g, vari.b];
      a.set([Math.min(0.6, b[0] * savy[0]), Math.min(0.6, b[1] * savy[1]), Math.min(0.6, b[2] * savy[2])], (i + k) * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.setAttribute('aRuutu', new THREE.BufferAttribute(ru, 1));   // the pane's own random number (talon koukku: curtains, reflections)
  return g;
}
/** The same per-pane random number for the lit-at-night panes (they keep their own material and colour). */
function ruutuSiemen(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = p.count, ru = new Float32Array(n);
  for (let i = 0; i < n; i += 6) {
    let cx = 0, cy = 0, cz = 0; const m = Math.min(6, n - i);
    for (let k = 0; k < m; k++) { cx += p.getX(i + k); cy += p.getY(i + k); cz += p.getZ(i + k); }
    const s = Math.sin(Math.round(cx / m * 4) * 12.9898 + Math.round(cy / m * 4) * 78.233 + Math.round(cz / m * 4) * 37.719) * 43758.5453;
    for (let k = 0; k < m; k++) ru[i + k] = s - Math.floor(s);
  }
  g.setAttribute('aRuutu', new THREE.BufferAttribute(ru, 1));
  return g;
}

/**
 * Stairwells lit at night (the blocks were black boxes with a few flats lit): the half-landing panes above the stair
 * doors (kit_facades.entrance: 0.84 m wide, under 1 m high, from 1.5 m up; door glass is 0.64 m, flat windows 1.5 m)
 * move from the plain glass to the same object's night-lit glass (Lasi_valo2, else Lasi_valo), so yovalot.js lights
 * them with the flats, power cuts and collapses included, and no draw call is added. About 70 % of the stairwells, the
 * whole column alike. aRuutu 2..2.5 marks them (talon koukku: one even cool light instead of a room).
 */
const _pv = new THREE.Vector3();
function porrasIkkunat(osat) {
  const nimi = (q) => (Array.isArray(q.mat) ? '' : q.mat.name || '');
  const valo = osat.find((q) => /Lasi_valo2/.test(nimi(q))) || osat.find((q) => /Lasi_valo/.test(nimi(q)));
  if (!valo || valo.geo.index || !valo.geo.attributes.aRuutu) return 0;
  let n = 0;
  for (const q of osat) {
    if (q === valo || !/Lasi/.test(nimi(q)) || /Lasi_valo|parveke|Auto/.test(nimi(q))) continue;
    const g = q.geo, p = g.attributes.position, ru = g.attributes.aRuutu;
    if (g.index || !ru || !g.attributes.normal) continue;
    const valitut = [];
    for (let i = 0; i + 5 < p.count; i += 6) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < 6; k++) {
        _pv.fromBufferAttribute(p, i + k); if (q.rel) _pv.applyMatrix4(q.rel);
        x0 = Math.min(x0, _pv.x); x1 = Math.max(x1, _pv.x); y0 = Math.min(y0, _pv.y); y1 = Math.max(y1, _pv.y); z0 = Math.min(z0, _pv.z); z1 = Math.max(z1, _pv.z);
      }
      if (Math.abs(Math.hypot(x1 - x0, z1 - z0) - 0.84) > 0.04 || y1 - y0 < 0.3 || y1 - y0 > 0.97 || y0 < 1.5) continue;
      if (tHash(Math.round((x0 + x1) / 2) + ',' + Math.round((z0 + z1) / 2)) >= 0.7) continue;   // one answer per column
      valitut.push(i);
    }
    if (!valitut.length) continue;
    // into the lit glass: its own attributes (position and normal in its space, the stairwell mark, the rest zero)
    const T = q.rel || valo.rel ? new THREE.Matrix4().copy(valo.rel || new THREE.Matrix4()).invert().multiply(q.rel || new THREE.Matrix4()) : null;
    const N3 = T ? new THREE.Matrix3().getNormalMatrix(T) : null;
    const lisa = new THREE.BufferGeometry(), m = valitut.length * 6;
    for (const [an, va] of Object.entries(valo.geo.attributes)) {
      const arr = new va.array.constructor(m * va.itemSize), s = va.itemSize;
      valitut.forEach((i, j) => {
        for (let k = 0; k < 6; k++) {
          const d = (j * 6 + k) * s;
          if (an === 'position' || an === 'normal') {
            _pv.fromBufferAttribute(g.attributes[an], i + k);
            if (T) { if (an === 'position') _pv.applyMatrix4(T); else _pv.applyMatrix3(N3).normalize(); }
            arr[d] = _pv.x; arr[d + 1] = _pv.y; arr[d + 2] = _pv.z;
          } else if (an === 'aRuutu') arr[d] = 2 + ru.getX(i + k) * 0.5;
        }
      });
      lisa.setAttribute(an, new THREE.BufferAttribute(arr, s, va.normalized));
    }
    valo.geo = mergeGeometries([valo.geo, lisa]);
    // and out of the plain glass
    const pois = new Set(valitut), jaa = new THREE.BufferGeometry();
    for (const [an, a] of Object.entries(g.attributes)) {
      const s = a.itemSize, arr = new a.array.constructor((p.count - m) * s);
      let o = 0;
      for (let i = 0; i < p.count; i += 6) {
        if (pois.has(i)) continue;
        const loppu = Math.min(p.count, i + 6);
        arr.set(a.array.subarray(i * s, loppu * s), o); o += (loppu - i) * s;
      }
      jaa.setAttribute(an, new THREE.BufferAttribute(arr, s, a.normalized));
    }
    q.geo = jaa;
    n += valitut.length;
  }
  return n;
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

// --- buildings: every house its own look ---------------------------------------------------------------------------
// (käyttäjä 17.12.: "nyt tuo näyttää aivan liian palikka Minecraft Roblox meiningiltä") tuho.js patches every building
// material; its koukku calls taloKoukku, which adds the house's own surface under tuho's weathering: felt-roll roofs with
// seams, repairs, dried puddles, moss and drains; a per-house shade of brick or concrete; a shade per facade panel;
// darker soffits under the balcony slabs. Object space (= world at rest), so the pattern stays put in a collapse.
function tHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100003) / 100003; }
const TALO_V = 'attribute float aOsa; varying vec3 vObj; varying vec3 vObjN; varying float vOsa;';
const TALO_F = `varying vec3 vObj; varying vec3 vObjN; varying float vOsa;
uniform vec3 uTSavy, uKSavy, uKKoko; uniform vec4 uKAks; uniform float uTSiemen, uKSammal;
float tHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.13))) * 43758.5453); }
float tKoh(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const ALAPINTA = 'diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(-0.9, -0.5, normalize(vObjN).y)) * vec3(0.46, 0.44, 0.4);';   // soffits and slab undersides: shaded concrete, a touch cool
// Brick from the game camera (käyttäjä: "It still looks like Minecraft"): the pale mortar covers about a quarter of the
// texture, so its mips average the red brick to a grey violet. Past about 1-3 cm per pixel the colour is pulled to a
// thin-jointed brick: (0.9 x brick + 0.1 x mortar) / whole texture, linear means measured from the textures (the dark
// brick keeps 15 % mortar so the R51 west wall does not go black). Up close the joints stay grey.
const TIILI_K = [[/Tiili_punainen/, [0.915, 0.769, 0.741]], [/Tiili_oranssi/, [0.986, 0.901, 0.843]], [/Tiili_tumma/, [0.8, 0.72, 0.68]]];
const tiiliK = (mat) => new THREE.Vector3(...(TIILI_K.find(([re]) => re.test(mat.name || ''))?.[1] || [1, 1, 1]));
// Warm light bounced off the sunlit ground onto every wall (the shaded side was lit by the blue sky alone and read
// grey-blue): tied to the sun's colour and height, so it is orange in the evening and nothing under the moon, strongest
// at the foot of the wall.
const POMPPU = `{
  float seina = 1.0 - smoothstep(0.35, 0.75, abs(normalize(vObjN).y));
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), aur = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) aur += directionalLights[i].color * max(dot(directionalLights[i].direction, upV), 0.0);
  #endif
  irradiance += aur * vec3(0.13, 0.07, 0.03) * seina * mix(1.0, 0.45, clamp(vObj.y / 14.0, 0.0, 1.0));
}
#include <lights_fragment_end>`;
const SEINA_GLSL = (p, tiili) => `{
  vec3 n = normalize(vObjN);
  ${tiili ? 'diffuseColor.rgb *= mix(vec3(1.0), uTiiliK, smoothstep(0.008, 0.03, length(fwidth(vObj))));   // (outside any branch: fwidth)' : ''}
  float pv = 0.5;
  if (abs(n.y) < 0.5) {   // one shade per panel (concrete elements 3.6 x 2.98 m) or per brick bay
    vec2 tg = normalize(vec2(-n.z, n.x));
    pv = tHash(vec2(floor(dot(vObj.xz, tg) / ${p[0].toFixed(2)} + 0.02), floor(vObj.y / ${p[1].toFixed(2)})) + uTSiemen);
  }
  diffuseColor.rgb *= uTSavy * (1.0 + (pv - 0.5) * ${p[2].toFixed(3)});
  ${ALAPINTA}
}`;
const KATTO_GLSL = `{
  vec3 n = normalize(vObjN);
  ${ALAPINTA}
  vec2 d = vObj.xz - uKAks.xy;
  float u = dot(d, uKAks.zw), v = dot(d, vec2(-uKAks.w, uKAks.z));
  float pxm = fwidth(u) + fwidth(v);
  float katto = step(0.5, vOsa) * smoothstep(0.6, 0.8, n.y) * step(2.0, vObj.y);
  if (katto > 0.0) {
    float aa = max(pxm * 1.2, 0.012);
    vec3 c = diffuseColor.rgb * uKSavy;
    // re-roofed in sections over the years: each a different black, the newest nearly black, the oldest faded brown
    float os = tHash(vec2(floor(u / uKKoko.z + 0.37), uTSiemen + 11.0));
    c *= mix(vec3(0.74, 0.74, 0.76), vec3(1.22, 1.17, 1.08), os);
    // grime band along the parapet (dirt and needles collect at the edge) and a pale flashing upstand right at it
    float reuna = min(uKKoko.x - abs(u), uKKoko.y - abs(v));
    c *= 1.0 - 0.28 * (1.0 - smoothstep(0.25, 1.6, reuna + (tKoh(vObj.xz * 0.8) - 0.5) * 0.6));
    c = mix(c, vec3(0.34, 0.34, 0.33), (1.0 - smoothstep(0.12, 0.12 + aa, reuna)) * step(0.0, reuna));
    float lah = 1.0 - smoothstep(0.05, 0.3, pxm);
    // felt rolls about 1 m wide along the building, each its own shade; roll ends staggered every 9.5 m
    float sv = v / 0.96, kaista = floor(sv), fv = fract(sv);
    c *= 1.0 + (tHash(vec2(kaista, uTSiemen)) - 0.5) * 0.12;
    float sauma = 1.0 - smoothstep(0.03, 0.03 + aa, fv);                                   // the lap: a pale bead
    float varjo = smoothstep(0.03, 0.03 + aa, fv) * (1.0 - smoothstep(0.07, 0.07 + aa * 2.0, fv));
    float pu = fract((u + tHash(vec2(kaista, 3.0)) * 9.5) / 9.5) * 9.5;
    float paa = 1.0 - smoothstep(0.025, 0.025 + aa, pu);
    c *= 1.0 + (0.3 * max(sauma, paa) - 0.2 * varjo) * lah;
    // repairs: a newer, blacker patch over two rolls, now and then an older pale one
    vec2 pc = vec2(u / 2.6, sv * 0.5), pf = fract(pc);
    float h = tHash(floor(pc) + uTSiemen * 1.7);
    if (h > 0.9) {
      vec2 e = min(pf, 1.0 - pf) * vec2(2.6, 1.92);
      c *= mix(1.0, h > 0.955 ? 0.6 : 1.2, smoothstep(0.15, 0.15 + aa, min(e.x, e.y)));
    }
    // dust where puddles dried, with a darker tide mark
    float pl = tKoh(vObj.xz * 0.21 + uTSiemen) * 0.7 + (lah > 0.0 ? tKoh(vObj.xz * 0.9) : 0.5) * 0.3;   // the fine part only up close
    c = mix(c, c * vec3(1.32, 1.28, 1.18), smoothstep(0.58, 0.78, pl) * 0.55);
    c *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.03 + aa, abs(pl - 0.58))) * lah;
    // moss on some old roofs
    if (uKSammal > 0.0) {
      float sa = smoothstep(0.55, 0.85, tKoh(vObj.xz * 0.13 + 7.0 + uTSiemen)) * uKSammal;
      c = mix(c, vec3(0.13, 0.145, 0.07) * (0.8 + 0.4 * tKoh(vObj.xz * 3.0)), sa * 0.65);
    }
    // roof drains on the middle line every 11 m: a black grate, a metal ring and a wet stain around
    float du = (fract(u / 11.0 + 0.5) - 0.5) * 11.0, rr = length(vec2(du, v));
    c *= 1.0 - 0.32 * (1.0 - smoothstep(0.3, 1.9, rr));
    c = mix(c, vec3(0.3, 0.3, 0.31), 1.0 - smoothstep(0.21, 0.21 + aa, rr));
    c = mix(c, vec3(0.03), 1.0 - smoothstep(0.15, 0.15 + aa, rr));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, katto);
  }
}`;
// windows: every pane its own (ikkunaVarit gives the tint and aRuutu): curtain folds or blinds in the bright panes,
// the pane tilted a hair so the sky reflection differs from its neighbours, some panes dusty and duller
const LASI_GLSL = `{
  float r = vRuutu, r2 = fract(r * 97.0), r3 = fract(r * 13.7);
  vec3 n = normalize(vObjN);
  float sx = dot(vObj.xz, normalize(vec2(-n.z, n.x)));
  float lahi = 1.0 - smoothstep(0.03, 0.12, fwidth(sx) + fwidth(vObj.y));
  float verho = step(0.56, r) * step(r, 0.72) + step(0.84, r) * step(r, 0.93);
  float sale = step(0.72, r) * step(r, 0.84);
  if (r > 0.995 || r < 0.004) verho = 0.0;
  diffuseColor.rgb *= 1.0 + verho * (0.32 * smoothstep(-0.3, 0.8, sin(sx * (18.0 + r2 * 14.0) + r * 40.0)) - 0.16) * lahi;
  diffuseColor.rgb *= 1.0 + sale * (0.3 * step(0.42, fract(vObj.y * (7.0 + r3 * 4.0))) - 0.15) * lahi;
  diffuseColor.rgb *= 0.86 + 0.28 * r3;   // a little lighter or darker room behind
}`;
const taloLaji = (mat) => {
  const n = mat.name || '';
  if (/Katto|Huopa/.test(n)) return 'k';
  if (/Lasi/.test(n) && !/parveke|Auto/.test(n) && !mat.map) return 'l';
  if (mat.map && /Tiili/.test(n)) return 't';
  if (mat.map && /Pesubetoni|Betoni|Elementti|Rappaus/.test(n)) return 'e';
  if (mat.map && /Poimupelti|Parveke/.test(n)) return 'p';
  if (mat.vertexColors && !/Lasi/.test(n)) return 'm';
  return '';
};
const PANEELI = { t: [7.2, 1000, 0.07], e: [3.6, 2.98, 0.12], p: [2.4, 1000, 0.08] };
function taloKoukku(sh, mat, h) {
  const l = taloLaji(mat);
  if (!l) return;
  Object.assign(sh.uniforms, h);
  const lasi = l === 'l', tiili = l === 't';
  if (tiili) sh.uniforms.uTiiliK = { value: tiiliK(mat) };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + TALO_V + (lasi ? '\nattribute float aRuutu; varying float vRuutu;' : ''))
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = transformed; vObjN = objectNormal; vOsa = aOsa;' + (lasi ? ' vRuutu = aRuutu;' : ''));
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + TALO_F + (lasi ? '\nvarying float vRuutu;' : '') + (tiili ? '\nuniform vec3 uTiiliK;' : ''))
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + (lasi ? LASI_GLSL : l === 'k' ? KATTO_GLSL : l === 'm' ? '{' + ALAPINTA + '}' : SEINA_GLSL(PANEELI[l], tiili)));
  if (!lasi) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', POMPPU);
  if (lasi) sh.fragmentShader = sh.fragmentShader
    // a pane is never quite flush with its neighbours: the reflection of the sky shifts from pane to pane
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + (vec3(fract(vRuutu * 31.7), fract(vRuutu * 57.3), fract(vRuutu * 7.9)) - 0.5) * 0.09);')
    // and some panes are dusty: duller, softer reflections
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor * (0.6 + 2.6 * fract(vRuutu * 23.1) * fract(vRuutu * 23.1)), 0.02, 0.4);')
    // stairwell panes (aRuutu 2..2.5, porrasIkkunat): one even cool light at night, set before tuho.js's broken glass,
    // fire and x-ray lines (they follow this include) and kept past yovalot.js's room tint (it goes in front of the
    // lighting include after this hook: no curtains, no telly)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (vRuutu > 1.5) totalEmissiveRadiance = vec3(0.25, 0.37, 0.55) * dot(emissive, vec3(0.2126, 0.7152, 0.0722));')
    .replace('#include <lights_physical_fragment>', '  vec3 porrasValo = totalEmissiveRadiance;\n#include <lights_physical_fragment>\n  if (vRuutu > 1.5) totalEmissiveRadiance = porrasValo;');
}
const _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3();
/** The direction of a building's longest outline edge (the felt rolls run along it). */
function taloAkseli(t) {
  const b = t.bbox;
  let kulma = (b.x1 - b.x0) >= (b.z1 - b.z0) ? 0 : Math.PI / 2;
  const m = [...t.yla, ...t.ala, ...t.koko].find((q) => [q.material].flat().some((x) => /Leikkaus/.test(x.name || '')));
  if (!m) return { kulma, x: t.x, z: t.z, hu: Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2, hv: Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2 };
  const p = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : p.count, reunat = new Map();
  const av = (v) => Math.round(v.x * 50) + ',' + Math.round(v.z * 50);
  for (let i = 0; i + 2 < n; i += 3) for (let j = 0; j < 3; j++) {
    _a1.fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j); _a2.fromBufferAttribute(p, idx ? idx.getX(i + (j + 1) % 3) : i + (j + 1) % 3);
    const ka = av(_a1), kb = av(_a2);
    if (ka === kb) continue;
    const k = ka < kb ? ka + '|' + kb : kb + '|' + ka, e = reunat.get(k);
    if (e) e.n++; else reunat.set(k, { n: 1, dx: _a2.x - _a1.x, dz: _a2.z - _a1.z });
  }
  let paras = 0;
  for (const e of reunat.values()) { const L = Math.hypot(e.dx, e.dz); if (e.n === 1 && L > paras) { paras = L; kulma = Math.atan2(e.dz, e.dx); } }
  // the outline's extent in that frame: centre and half sizes (the roof's edge band and drain line come from these)
  const c = Math.cos(kulma), s = Math.sin(kulma);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let i = 0; i < p.count; i++) {
    _a1.fromBufferAttribute(p, i);
    const u = _a1.x * c + _a1.z * s, v = -_a1.x * s + _a1.z * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
  return { kulma, x: uc * c - vc * s, z: uc * s + vc * c, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 };
}
// grime under the windows: rain runs off each sill and down the wall, heaviest from its ends; a shadow line right under
// the sill flashing. Four variants on one canvas, drawn as quads on the wall plane (found by a ray against the building's
// own collision shell: the panes sit in recesses).
let _likaTex = null;
function likaKuva() {
  if (_likaTex) return _likaTex;
  const W = 512, H = 256, a = new Float32Array(W * H);
  let sd = 7;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let k = 0; k < 4; k++) {
    const x0 = k * 128;
    for (let y = 0; y < H; y++) {   // sill shadow + a faint wash under the whole sill
      const t = y / H, v = 0.42 * Math.exp(-t / 0.02) + 0.3 * Math.max(0, 1 - t / (0.55 + k * 0.12)) ** 1.5;
      for (let x = 2; x < 126; x++) a[y * W + x0 + x] += v * Math.min(1, Math.min(x - 2, 125 - x) / 10);
    }
    const n = 6 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {   // drips, most of them from the ends of the flashing
      const paa = rnd() < 0.6, x = paa ? (rnd() < 0.5 ? 6 + rnd() * 14 : 108 + rnd() * 14) : 10 + rnd() * 108;
      const lev = 1.5 + rnd() * (paa ? 6 : 3.5), pit = (0.5 + rnd() * 0.5) * H, voima = 0.35 + rnd() * (paa ? 0.5 : 0.3);
      for (let y = 0; y < pit; y++) {
        const f = voima * Math.min(1, y / 10) * (1 - y / pit) ** 0.6 * (0.75 + 0.25 * Math.sin(y * 0.21 + i));
        const xc = x + Math.sin(y * 0.03 + i) * 1.5;
        for (let dx = -Math.ceil(lev * 2); dx <= Math.ceil(lev * 2); dx++) {
          const xi = Math.round(xc + dx);
          if (xi < 1 || xi > 126) continue;
          a[y * W + x0 + xi] += f * Math.exp(-(dx * dx) / (lev * lev));
        }
      }
    }
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), d = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255; d.data[i * 4 + 3] = Math.min(1, a[i]) * 255; }
  g.putImageData(d, 0, 0);
  _likaTex = new THREE.CanvasTexture(c);
  _likaTex.colorSpace = THREE.SRGBColorSpace; _likaTex.anisotropy = 4;
  return _likaTex;
}
const _ry = new THREE.Ray(), _rv = new THREE.Vector3();
function ikkunaLika(t, kartta, mat) {
  if (!t.bvh) return 0;
  const osat = { ala: [], yla: [], koko: [] };
  const cx = t.x, cz = t.z, P = [];
  for (const lista of ['ala', 'yla', 'koko']) for (const m of t[lista]) {
    if (Array.isArray(m.material) || !/Lasi/.test(m.material.name || '') || /parveke|Auto/.test(m.material.name)) continue;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position;
    for (let i = 0; i + 5 < p.count; i += 6) {
      let y0 = 1e9, y1 = -1e9, paras = -1, ax = 0, az = 0, bx = 0, bz = 0;
      for (let k = 0; k < 6; k++) { const y = p.getY(i + k); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      for (let k = 0; k < 6; k++) for (let j = k + 1; j < 6; j++) {
        const d = Math.hypot(p.getX(i + k) - p.getX(i + j), p.getZ(i + k) - p.getZ(i + j));
        if (d > paras) { paras = d; ax = p.getX(i + k); az = p.getZ(i + k); bx = p.getX(i + j); bz = p.getZ(i + j); }
      }
      if (paras < 0.3 || paras > 4 || y1 - y0 < 0.35 || y0 < 1.2) continue;   // ground-floor shop windows and doors: none
      let nx = (bz - az) / paras, nz = -(bx - ax) / paras;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
      // the wall just under the sill, from 1.2 m outside
      _ry.origin.set(mx + nx * 1.2, y0 - 0.25, mz + nz * 1.2); _ry.direction.set(-nx, 0, -nz);
      const o = t.bvh.raycastFirst(_ry, THREE.DoubleSide, 0.5, 1.65);
      if (!o) continue;
      const sisaan = 1.2 - o.distance;   // wall plane in front of the glass by 0..0.45 m
      if (sisaan < -0.05 || sisaan > 0.45) continue;
      P.push([mx + nx * (sisaan + 0.012), mz + nz * (sisaan + 0.012), y0 - 0.015, paras, nx, nz, lista === 'koko' ? 'koko' : (y0 > t.leikkaus ? 'yla' : 'ala')]);
    }
  }
  let piirrot = 0;
  for (const [x, z, y, L, nx, nz, lista] of P) {
    const r = tHash(x.toFixed(1) + z.toFixed(1) + y.toFixed(1)), k = Math.floor(r * 4), H = 0.7 + ((r * 7.13) % 1) * 0.6, W = L * 0.98;
    const tx = -nz, tz = nx, u0 = k / 4 + 0.004, u1 = (k + 1) / 4 - 0.004;
    const v = [[-W / 2, 0, u0, 1], [W / 2, 0, u1, 1], [W / 2, -H, u1, 0], [-W / 2, -H, u0, 0]].map(([s, dy, u, vv]) => [x + tx * s, y + dy, z + tz * s, u, vv]);
    osat[lista].push(v);
  }
  for (const [lista, q] of Object.entries(osat)) {
    if (!q.length) continue;
    const pos = new Float32Array(q.length * 12), nor = new Float32Array(q.length * 12), uv = new Float32Array(q.length * 8), idx = [];
    q.forEach((v, i) => {
      const ex = v[1][0] - v[0][0], ez = v[1][2] - v[0][2], l = Math.hypot(ex, ez) || 1;
      for (let j = 0; j < 4; j++) { pos.set(v[j].slice(0, 3), i * 12 + j * 3); nor.set([ez / l, 0, -ex / l], i * 12 + j * 3); uv.set([v[j][3], v[j][4]], i * 8 + j * 2); }
      idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, mat);
    mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'SM_' + t.id + '_lika';
    mesh.renderOrder = 1;
    mesh.userData.perus = mesh.matrix.clone();
    kartta.add(mesh); t[lista].push(mesh); piirrot++;
  }
  return piirrot;
}
// entrances: a concrete step at every stair door and a wall lamp where the door light is (yovalot.js lights the door
// lights at night: its glow sphere sits in this lamp's globe)
const _rs = new THREE.Ray();
function seinaLahin(t, x, y, z, max) {
  let paras = null;
  for (let a = 0; a < 16; a++) {
    _rs.origin.set(x, y, z); _rs.direction.set(Math.cos(a * Math.PI / 8), 0, Math.sin(a * Math.PI / 8));
    const o = t.bvh.raycastFirst(_rs, THREE.DoubleSide, 0, max);
    if (!o || (paras && o.distance >= paras.d)) continue;
    let nx = -_rs.direction.x, nz = -_rs.direction.z;
    const fn = o.face?.normal;
    if (fn && Math.abs(fn.y) < 0.5) { const l = Math.hypot(fn.x, fn.z); nx = fn.x / l; nz = fn.z / l; if (nx * _rs.direction.x + nz * _rs.direction.z > 0) { nx = -nx; nz = -nz; } }
    paras = { d: o.distance, x: o.point.x, z: o.point.z, nx, nz };
  }
  return paras;
}
function sisaankaynnit(t, kartta, ovet, valot, mat) {
  if (!t.bvh || !ovet.length) return 0;
  const osat = [];
  const laatikko = (L, h, d, cx, cy, cz, nx, nz, vari) => {
    const g = new THREE.BoxGeometry(L, h, d).toNonIndexed(); g.deleteAttribute('uv');
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(vari, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.rotateY(Math.atan2(-nx, -nz)); g.translate(cx, cy, cz); osat.push(g);
  };
  for (const [x, z] of ovet) {
    const w = seinaLahin(t, x, 1.0, z, 3.2);
    if (!w) continue;
    // step: 2 m wide, 1 m out, 16 cm high, a darker worn top edge is left to the AO
    laatikko(2.0, 0.16, 1.0, w.x + w.nx * 0.5, 0.08, w.z + w.nz * 0.5, w.nx, w.nz, [0.4, 0.39, 0.37]);
    // the door light nearest this door, if it hangs on the wall: back plate, arm and an opal globe
    let v = null, vd = 3.5;
    for (const q of valot) { const d = Math.hypot(q.x - w.x, q.z - w.z); if (d < vd) { vd = d; v = q; } }
    if (!v) continue;
    const s = seinaLahin(t, v.x, v.y, v.z, 1.4);
    if (!s) continue;
    laatikko(0.22, 0.3, 0.05, s.x + s.nx * 0.025, v.y, s.z + s.nz * 0.025, s.nx, s.nz, [0.06, 0.06, 0.065]);
    if (s.d > 0.18) laatikko(0.06, 0.06, s.d - 0.08, s.x + s.nx * (s.d - 0.08) / 2, v.y + 0.02, s.z + s.nz * (s.d - 0.08) / 2, s.nx, s.nz, [0.06, 0.06, 0.065]);
    const pallo = new THREE.SphereGeometry(0.12, 10, 6).toNonIndexed(); pallo.deleteAttribute('uv');
    const pc = new Float32Array(pallo.attributes.position.count * 3);
    for (let i = 0; i < pallo.attributes.position.count; i++) pc.set([0.8, 0.79, 0.74], i * 3);
    pallo.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    pallo.translate(v.x, v.y, v.z); osat.push(pallo);
  }
  if (!osat.length) return 0;
  const mesh = new THREE.Mesh(mergeGeometries(osat), mat);
  mesh.matrixAutoUpdate = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'SM_' + t.id + '_ovi';
  mesh.userData.perus = mesh.matrix.clone();
  kartta.add(mesh); (t.ala.length ? t.ala : t.koko).push(mesh);
  return 1;
}
function taloHionta(talot, kartta, navi, pd) {
  let piirrot = 0;
  const oviMat = new THREE.MeshStandardMaterial({ name: 'Kit_Hionta_ovi', vertexColors: true, roughness: 0.8, metalness: 0.05 });
  const ovet = new Map();
  for (const o of navi.ovet || []) { const id = o.talo.split(' ')[0]; if (!ovet.has(id)) ovet.set(id, []); ovet.get(id).push([o.p[0], -o.p[1]]); }
  const oviValot = (pd.valot || []).filter((v) => /ovi/i.test(v.nimi || '')).map((v) => ({ x: v.p[0], y: v.p[2], z: -v.p[1] }));
  const likaMat = new THREE.MeshStandardMaterial({ name: 'Kit_Hionta_lika', color: 0x231f1b, map: likaKuva(), transparent: true, depthWrite: false, roughness: 0.95,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const t of talot.values()) {
    piirrot += ikkunaLika(t, kartta, likaMat);
    piirrot += sisaankaynnit(t, kartta, ovet.get(t.id) || [], oviValot, oviMat);
    const r = (k) => tHash(t.id + k);
    const kirk = 0.74 + r('a') * 0.44, lammin = (r('b') - 0.5) * 0.24;
    const kg = 0.68 + r('c') * 0.7, kb = (r('d') - 0.5) * 0.22, ak = taloAkseli(t), kulma = ak.kulma;
    const h = {
      uTSavy: { value: new THREE.Vector3(kirk * (1 + lammin), kirk, kirk * (1 - lammin)) },
      uKSavy: { value: new THREE.Vector3(kg * (1 + kb), kg, kg * (1 - kb)) },
      uKAks: { value: new THREE.Vector4(ak.x, ak.z, Math.cos(kulma), Math.sin(kulma)) },
      uKKoko: { value: new THREE.Vector3(ak.hu, ak.hv, 9 + r('h') * 16) },   // half sizes, renovation section length
      uTSiemen: { value: Math.floor(r('e') * 97) },
      uKSammal: { value: r('f') < 0.35 ? 0.4 + r('g') * 0.6 : 0 },
    };
    t.koukku = (sh, mat) => taloKoukku(sh, mat, h);
    t.koukku.avain = (mat) => { const l = taloLaji(mat); return l ? '-th' + l : ''; };
    // a roof material that was not merged has no roof flag yet
    for (const m of [...t.ala, ...t.yla, ...t.koko]) {
      if (Array.isArray(m.material) || m.geometry.attributes.aOsa || !/Katto|Huopa/.test(m.material.name || '')) continue;
      m.geometry.setAttribute('aOsa', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count).fill(1), 1));
    }
  }
  return piirrot;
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
  // shared by every ground material and the water: world position, the masks, noise, mask -> metres, the waterline
  const MAA_GLSL = `varying vec3 vMaa;
uniform sampler2D uMaaMaski, uMaaMaski2; uniform vec4 uMaaAlue; uniform vec3 uNurmiKa, uMetsaKa, uKuivaVari; uniform float uKuivaKarheus;
float gMaaReuna, gRanta;
float mhash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float mkohina(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mhash(i), mhash(i + vec2(1.0, 0.0)), f.x), mix(mhash(i + vec2(0.0, 1.0)), mhash(i + vec2(1.0, 1.0)), f.x), f.y); }
// blurred coverage (0..1) -> signed metres from its 0.5 contour (the Gaussian edge profile is close to a logistic curve)
float metrit(float v){ v = clamp(v, 0.006, 0.994); return ${(MASKI.sigma / 1.702).toFixed(4)} * log(v / (1.0 - v)); }
float metrit2(float v){ v = clamp(v, 0.006, 0.994); return ${(MASKI2.sigma / 1.702).toFixed(4)} * log(v / (1.0 - v)); }
vec2 maaUv(vec2 q){ return vec2((q.x - uMaaAlue.x) * uMaaAlue.z, (uMaaAlue.y - q.y) * uMaaAlue.w); }
// signed metres from the ragged waterline (+ into the water); the same on both sides of the water polygon's edge
float rantaS(vec4 m2, vec2 q, float pxm){ return metrit2(m2.b) * sqrt(1.0 + 0.1 * pxm * pxm) + (mkohina(q * 0.7 + 23.0) - 0.5) * 0.9 + (mkohina(q * 2.9 + 5.0) - 0.5) * 0.3; }
// wet mud at the waterline: 1 within about 0.2 m of it, nothing past 0.6 m (the brook is only a few metres wide)
float rantaMutaa(float s){ return 1.0 - smoothstep(0.2, 0.6, abs(s)); }
vec3 rantaMuta(vec2 q){ return vec3(0.075, 0.07, 0.052) * (0.8 + 0.4 * mkohina(q * 5.3 + 1.0)); }`;
  const maaVertex = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMaa;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 _mp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  _mp = instanceMatrix * _mp;
  #endif
  vMaa = (modelMatrix * _mp).xyz;`);
  };
  const maaKorvatut = new Map();
  const maaMat = (mat, taso = 0) => {
    if (Array.isArray(mat)) return mat.map((x) => maaMat(x, taso));
    const avain = mat.uuid + '|' + taso;
    if (maaKorvatut.has(avain)) return maaKorvatut.get(avain);
    // see MAA_KERROS; depthFunc Always instead of depthTest false: with the test off WebGL writes no depth either
    const syvyys = (m) => { if (taso && !m.transparent) m.depthFunc = THREE.AlwaysDepth; return m; };
    if (/Vesi/.test(mat.name || '')) {   // water: lighter, browner shallows towards the shore and the same mud line as the land
      const v = syvyys(mat.clone()), kuivaV = { value: mat.color.clone() };
      v.roughness = 0.05; v.userData.kiiltava = true; v.userData.heijastusK = 0.55; kiiltavat.push(v);   // the sky in the pond (envMap set below)
      v.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, MAA_U); sh.uniforms.uKuivaVari = kuivaV; sh.uniforms.uKuivaKarheus = { value: mat.roughness }; sh.uniforms.uVesiAika = VESI_AIKA;
        maaVertex(sh);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + MAA_GLSL + '\nuniform float uVesiAika;')
          .replace('#include <normal_fragment_maps>', VESI_VAREILY)
          .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 q = vMaa.xz;
    float pxm = fwidth(q.x) + fwidth(q.y);
    float s = rantaS(texture2D(uMaaMaski2, maaUv(q)), q, pxm);
    float matala = 1.0 - smoothstep(0.2, 3.2, s);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.2, 0.9) + vec3(0.035, 0.03, 0.015), matala * 0.65);
    gRanta = rantaMutaa(s);
    diffuseColor.rgb = mix(diffuseColor.rgb, rantaMuta(q) * (diffuse / max(uKuivaVari, vec3(0.002))), gRanta);
  }`)
          // mud has no water sheen: fade the specular out (a roughness ramp instead drew a bright streak under a low sun)
          .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularColorBlended *= 1.0 - smoothstep(0.0, 0.25, gRanta);\n  material.specularF90 *= 1.0 - smoothstep(0.0, 0.25, gRanta);');
      };
      v.customProgramCacheKey = () => 'vesi3';
      maaKorvatut.set(avain, v); return v;
    }
    const n = mat.name || '';
    const nurmi = /Nurmi|Metsa/.test(n) ? 1 : 0, metsa = /Metsa/.test(n) ? 1 : 0, asfaltti = /Asfaltti/.test(n) ? 1 : 0;
    const kova = /Asfaltti|Betonikiveys|kiveys|Laituri/i.test(n) ? 1 : 0, sora = /Sora|Raide/.test(n) ? 1 : 0;
    const m = syvyys(mat.clone());
    const kuiva = { vari: { value: mat.color.clone() }, karheus: { value: mat.roughness } };   // rain (saa.js) darkens colour and roughness
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, MAA_U);
      sh.uniforms.uKuivaVari = kuiva.vari; sh.uniforms.uKuivaKarheus = kuiva.karheus;
      maaVertex(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + MAA_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 q = vMaa.xz;
    float iso = mkohina(q * 0.035) * 0.6 + mkohina(q * 0.11 + 7.3) * 0.4;
    float pieni = mkohina(q * 0.9 + 3.1) * 0.6 + mkohina(q * 3.7) * 0.4;
    diffuseColor.rgb *= mix(0.72, 1.06, iso) * mix(0.9, 1.05, pieni);
    ${nurmi ? 'float kulunut = smoothstep(0.5, 0.18, iso + (pieni - 0.5) * 0.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.2) * (0.8 + 0.4 * pieni), kulunut * 0.55);' : ''}
    float pxm = fwidth(q.x) + fwidth(q.y);                     // metres per pixel
    float lahella = 1.0 - smoothstep(0.02, 0.3, pxm);   // fine detail fades out before it shimmers
    ${nurmi ? `float korsi = mkohina(q * vec2(23.0, 31.0)) * 0.5 + mkohina(q * 57.0) * 0.5;
    diffuseColor.rgb *= 1.0 + (korsi - 0.5) * 0.6 * lahella;
    float kuiva = smoothstep(0.42, 0.8, mkohina(q * 0.06 + 31.0) + (pieni - 0.5) * 0.2);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.13, 0.6), kuiva * 0.5);
    float laikku = mkohina(q * 0.37 + 19.0 + (pieni - 0.5) * 1.6) * 0.65 + mkohina(q.yx * 1.3 + 4.0) * 0.35;   // soft darker clumps, no hard outline
    diffuseColor.rgb *= 1.0 - 0.17 * smoothstep(0.48, 0.74, laikku);
    diffuseColor.rgb *= 1.0 + 0.045 * sin(dot(q, vec2(0.8, 0.6)) * 3.9) * (1.0 - kulunut) * smoothstep(0.3, 0.7, mkohina(q * 0.02 + 3.0));` : ''}
    ${asfaltti ? `diffuseColor.rgb *= 1.0 + (mkohina(q * 41.0) - 0.5) * 0.3 * lahella;
    float rako = abs(mkohina(q * 0.55 + 3.0) - 0.5) + abs(mkohina(q * 2.3 + 9.0) - 0.5) * 0.35;
    diffuseColor.rgb *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.014, rako)) * smoothstep(0.0, 0.5, lahella + 0.3);` : ''}
    ${asfaltti ? 'float oljy = smoothstep(0.78, 0.95, mkohina(q * 0.45 + 11.0)); diffuseColor.rgb *= 1.0 - oljy * 0.35; float paikka = step(0.86, mhash(floor(q / 3.0) + 0.5)); diffuseColor.rgb *= 1.0 - paikka * 0.12;' : ''}

    vec2 maUv = maaUv(q);
    vec3 marka = diffuse / max(uKuivaVari, vec3(0.002));   // < 1 when the rain darkens the material: the strips follow
    gRanta = 0.0;
    ${nurmi ? `// lawn <-> forest floor: both sides fade towards the other's mean colour over a ragged band a few metres wide
    vec4 m2 = texture2D(uMaaMaski2, maUv);
    {
      float pehmea = m2.r + m2.g;
      if (pehmea > 0.03) {
        float dm = metrit2(m2.r / pehmea) * sqrt(1.0 + 0.1 * pxm * pxm);
        dm += (mkohina(q * 0.33 + 71.0) - 0.5) * 2.4 + (mkohina(q * 1.4 + 13.0) - 0.5) * 0.8;
        float s = smoothstep(-1.7, 1.7, dm);   // 0 lawn .. 1 forest floor
        ${metsa ? 'diffuseColor.rgb *= mix(uNurmiKa / max(uMetsaKa, vec3(0.002)), vec3(1.0), s);' : 'diffuseColor.rgb *= mix(vec3(1.0), uMetsaKa / max(uNurmiKa, vec3(0.002)), s);'}
      }
    }
    // waterline: mud right at the water, lusher darker grass a couple of metres up the bank
    if (m2.b > 0.004) {
      float s = rantaS(m2, q, pxm);
      gRanta = rantaMutaa(s);
      float rehea = (1.0 - smoothstep(0.0, 2.4, -s)) * (1.0 - gRanta);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.88, 0.66), rehea);
      diffuseColor.rgb = mix(diffuseColor.rgb, rantaMuta(q) * marka, gRanta);
    }` : ''}
    // --- edges from the shared ground mask: the same strip is computed on both sides of every polygon seam ---------
    vec4 mk = texture2D(uMaaMaski, maUv);
    float lev = sqrt(1.0 + 0.64 * pxm * pxm);                  // far away the mask is read from a blurrier mip: keep metres honest
    float dKova = metrit(mk.r) * lev, dSora = metrit(mk.b) * lev, dTalo = metrit(mk.a) * lev;
    float kantti = smoothstep(0.4, 0.7, mk.g / max(mk.r, 0.03));   // 1 where the hard surface has a kerb (streets, car parks)
    float pk = fwidth(dKova) * 0.75 + 0.003;                 // derivatives must stay outside the branch
    float peitto = 0.0;
    float reunalla = max(max(mk.r * (1.0 - mk.r), mk.b * (1.0 - mk.b)), mk.a * (1.0 - mk.a));
    if (reunalla > 0.004 || mk.a > 0.5) {                     // most of the ground is far from any edge: skip the noise there
    float nr = mkohina(q * 1.9 + 5.0) * 0.6 + mkohina(q * 6.1 + 2.0) * 0.4;   // ragged outline
    float nw = smoothstep(0.3, 0.75, mkohina(q * 0.12 + 41.0));               // where the wear is wide
    vec3 hiekka = mix(vec3(0.20, 0.175, 0.135), vec3(0.31, 0.28, 0.225), pieni) * mix(0.8, 1.06, iso);
    hiekka = mix(vec3(0.105, 0.098, 0.078) * (0.8 + 0.4 * pieni), hiekka, 0.25 + 0.75 * nw);   // narrow wear = dark soil, wide wear = pale sand (no drawn outline)
    hiekka *= (1.0 + (mkohina(q * 37.0) - 0.5) * 0.4 * lahella) * marka;
    ${nurmi ? `float x = min(-dKova, -dSora);                 // metres to the nearest path, road or gravel
    float wS = mix(0.14, 0.8, nw) * mix(1.0, 0.5, kantti);   // the mask only knows the nearest 1.5 m: every band must end before that
    peitto = 1.0 - smoothstep(0.07, 0.07 + wS, x + (nr - 0.5) * wS * smoothstep(0.04, 0.3, x));
    // thin, yellowed grass a little further out
    float ohut = (1.0 - smoothstep(0.1, 0.45 + wS, x)) * (1.0 - peitto);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.1, 0.7) + hiekka * 0.25, ohut * (0.35 + 0.4 * nr));` : ''}
    ${kova ? `float wH = mix(0.08, 0.42, nw);
    peitto = 1.0 - smoothstep(0.07, 0.07 + wH, dKova - (nr - 0.5) * wH * 1.3 * smoothstep(0.04, 0.2, dKova));
    peitto = max(peitto, 0.45 * (1.0 - smoothstep(0.15, 1.3, dKova)) * smoothstep(0.5, 0.78, nr));   // sand drifting in from the verge` : ''}
    ${sora ? `float wG = mix(0.06, 0.3, nw);
    peitto = 1.0 - smoothstep(0.07, 0.07 + wG, dSora - (nr - 0.5) * wG * 1.3 * smoothstep(0.04, 0.2, dSora));` : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb, hiekka, peitto);
    ${nurmi ? `// crushed-stone strip along the building walls (and bare ground under a building that has come down)
    float sep = 1.0 - smoothstep(0.40, 0.47, -dTalo + (nr - 0.5) * 0.06);
    vec3 sepeli = vec3(0.21, 0.205, 0.195) * (0.72 + 0.56 * mkohina(q * 31.0) * lahella + 0.28 * (1.0 - lahella)) * mix(0.85, 1.05, iso) * marka;
    diffuseColor.rgb = mix(diffuseColor.rgb, sepeli, sep); peitto = max(peitto, sep);` : ''}
    }
    // kerb stone: a pale band on the seam, a dirt line in the gutter and a shadow line on the verge side
    float kivi = kantti * smoothstep(-0.07 - pk, -0.07 + pk, dKova) * (1.0 - smoothstep(0.10 - pk, 0.10 + pk, dKova));
    float ura = kantti * smoothstep(0.10 - pk, 0.10 + pk, dKova) * (1.0 - smoothstep(0.14, 0.30, dKova));
    float varjo = kantti * (1.0 - smoothstep(-0.07 - pk, -0.07 + pk, dKova)) * smoothstep(-0.20, -0.10, dKova);
    diffuseColor.rgb *= 1.0 - 0.45 * ura - 0.4 * varjo;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.335, 0.32) * (0.86 + 0.22 * mhash(floor(q * 1.1))) * (0.9 + 0.2 * pieni) * marka, kivi);
    gMaaReuna = max(max(peitto, kivi), gRanta);
  }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.92 * min(1.0, roughness / max(uKuivaKarheus, 0.01)), gMaaReuna);')
      // the strip must shade the same on both sides of the seam: no asphalt bump map under the sand
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, gMaaReuna));');
    };
    m.customProgramCacheKey = () => 'maa10-' + nurmi + metsa + asfaltti + kova + sora + (mat.map ? 'k' : 'e');
    maaKorvatut.set(avain, m);
    return m;
  };

  // --- meshes by name ----------------------------------------------------------------------------------------------
  gm.scene.updateMatrixWorld(true);
  const meshit = new Map(), lasiVc = new Map();
  let porrasRuudut = 0;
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
    if (/^SM_R\d/.test(o.name)) {
      for (const q of valmiit) {
        const n = q.mat.name || '';
        if (Array.isArray(q.mat) || !/Lasi/.test(n) || /Lasi_parveke/.test(n) || q.mat.map) continue;
        if (/Lasi_valo/.test(n)) { q.geo = ruutuSiemen(q.geo); continue; }
        q.geo = ikkunaVarit(q.geo, q.mat.vertexColors ? null : q.mat.color);
        if (!q.mat.vertexColors) {
          if (!lasiVc.has(q.mat)) { const m = q.mat.clone(); m.vertexColors = true; m.color.set(0xffffff); m.userData.kiiltava = true; kiiltavat.push(m); lasiVc.set(q.mat, m); }
          q.mat = lasiVc.get(q.mat);
        }
      }
      porrasRuudut += porrasIkkunat(valmiit);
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
        if (MAA.has(g.ryhma)) {
          const kerros = MAA_TASO.get(g.mesh);
          if (kerros) {   // one flat layer (see MAA_KERROS): no steps between the ground layers
            const p = mesh.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) p.setY(i, 0);
            p.needsUpdate = true; mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
            mesh.matrix.elements[13] = kerros.y; mesh.userData.maaJarj = kerros.jarj;
            mesh.renderOrder = -100 + kerros.jarj;
          }
          mesh.material = maaMat(mesh.material, kerros ? 1 : 0); maaMeshit.push(mesh);
          if ([mesh.material].flat().some((x) => /Vesi/.test(x.name || ''))) mesh.onBeforeRender = vesiKello;
        }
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

  const maaMaski = rakennaMaaMaski(renderer, maaMeshit, talot);   // before the trim meshes join the building lists
  const ranta = rantaKasvit(maaMeshit, kartta);
  piirrot += ranta.piirrot; kolmiot += ranta.kolmiot;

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
    const PELLIT = [[0.13, 0.135, 0.14], [0.3, 0.305, 0.31], [0.11, 0.08, 0.062], [0.2, 0.205, 0.21], [0.075, 0.075, 0.08]], ALA = [0.05, 0.05, 0.052], SOKKELI = [0.17, 0.165, 0.16];   // galvanised, dark grey, brown, black flashing
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const t of talot.values()) {
      if (t.korkeus > 20 || t.korkeus < 5 || /^R(38|49)$/.test(t.id)) continue;   // the towers and the shops have their own tops
      const PELTI = PELLIT[Math.floor(tHash(t.id + 'p') * PELLIT.length)];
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
      // the roof itself at the top (felt faces up at the eave height): an edge of the 3.5 m outline only gets an eave
      // where the roof really ends there (not over a recessed entrance or a passage the upper floors cover), and an
      // eave only runs past its corner where that corner is convex (no stubs poking out of the inside corners)
      const katot = [];
      for (const q of [...t.yla, ...t.koko]) {
        const mats = [q.material].flat(), ao = q.geometry.attributes.aOsa;
        if (!ao && !mats.some((x) => /Katto|Huopa/.test(x.name || ''))) continue;
        const qp = q.geometry.attributes.position, qi = q.geometry.index, qn = qi ? qi.count : qp.count;
        for (let i = 0; i + 2 < qn; i += 3) {
          const ii = [0, 1, 2].map((j) => qi ? qi.getX(i + j) : i + j);
          if (ao && ii.some((j) => ao.getX(j) < 0.5)) continue;
          const v = ii.map((j) => [qp.getX(j), qp.getY(j), qp.getZ(j)]);
          if (v.some((w) => Math.abs(w[1] - t.korkeus) > 0.45)) continue;
          katot.push(v[0][0], v[0][2], v[1][0], v[1][2], v[2][0], v[2][2]);
        }
      }
      const katolla = (x, z) => {
        for (let i = 0; i < katot.length; i += 6) {
          const x1 = katot[i], z1 = katot[i + 1], x2 = katot[i + 2], z2 = katot[i + 3], x3 = katot[i + 4], z3 = katot[i + 5];
          const d1 = (x - x2) * (z1 - z2) - (x1 - x2) * (z - z2), d2 = (x - x3) * (z2 - z3) - (x2 - x3) * (z - z3), d3 = (x - x1) * (z3 - z1) - (x3 - x1) * (z - z1);
          if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
        }
        return false;
      };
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
        const R = 0.32, tx = dx / L, tz = dz / L;
        const reunalla = !katot.length || (katolla(kx - nx * 0.2, kz - nz * 0.2) && !katolla(kx + nx * 0.2, kz + nz * 0.2));
        if (reunalla) {
          const ja = !katot.length || !katolla(a.x - tx * R * 0.6 + nx * R * 0.5, a.z - tz * R * 0.6 + nz * R * 0.5) ? R : 0;   // convex corner: run past it
          const jb = !katot.length || !katolla(b.x + tx * R * 0.6 + nx * R * 0.5, b.z + tz * R * 0.6 + nz * R * 0.5) ? R : 0;
          const sk = (jb - ja) / 2;
          laatikko(ylaOsat, L + ja + jb, 0.16, R + 0.06, kx + tx * sk + nx * (R / 2 - 0.03), t.korkeus + 0.03, kz + tz * sk + nz * (R / 2 - 0.03), kulma, PELTI, ALA);
        }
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

  const _th = performance.now();
  piirrot += taloHionta(talot, kartta, navi, pd);
  const taloMs = performance.now() - _th;

  for (const m of [...yhdMat.values(), ...kiiltavat]) if (m.userData.kiiltava) { m.envMap = taivasKuva; m.envMapIntensity = 0.9 * (m.userData.heijastusK ?? 1); }

  return new Kartta({ kartta, talot, tuhottavat, maaMeshit, staattinen, pd, sij, tormays, navi, maaMaski, tilasto: { kolmiot: Math.round(kolmiot), piirrot, colNimet, maaMaskiMs: Math.round(maaMaski.ms), taloMs: Math.round(taloMs), porrasRuudut, rantaMs: Math.round(ranta.ms), rantaKaislat: ranta.kaislat, rantaKivet: ranta.kivet } });
}

const _ray = new THREE.Ray(), _dir = new THREE.Vector3();

const PINTA = [[/Asfaltti/, 'asfaltti'], [/Betonikiveys|Laituri|kiveys/i, 'kiveys'], [/Sora|Raide/, 'sora'], [/Vesi/, 'vesi'], [/Nurmi|Metsa/, 'nurmi']];
const _rc = new THREE.Raycaster();

export class Kartta {
  constructor(o) { Object.assign(this, o); this.taloLista = [...this.talot.values()]; this._pinnat = new Map(); }

  /** Strength of the sky reflections (time of day); the materials may have been cloned by tuho.js. */
  heijastus(k) {
    this._heijastus = k;
    if (this._eiHeijastuksia) k = 0;
    this.kartta.traverse((o) => { if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m.userData.kiiltava) m.envMapIntensity = k * (m.userData.heijastusK ?? 1); });
  }

  /**
   * Light quality mode: the reflections go to zero strength. (Taking the sky map off saved about 1 ms of GPU but
   * recompiled every shiny material at the quality step - a 0.3-0.8 s freeze, measured 17.12. - so the map stays.)
   */
  heijastuksetPaalle(paalle) {
    if (paalle === !this._eiHeijastuksia) return;
    this._eiHeijastuksia = !paalle;
    this.heijastus(this._heijastus ?? 0.9);
  }

  /** Ground surface type under (x, z): asfaltti | kiveys | sora | vesi | nurmi (cached per 2 m cell). */
  pinta(x, z) {
    const a = Math.floor(x / 2) * 100000 + Math.floor(z / 2);
    if (this._pinnat.has(a)) return this._pinnat.get(a);
    _rc.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
    _rc.far = 80;
    // the ground layers lie at one height: of the hits at the same height the upper layer (MAA_KERROS order) wins
    const osumat = _rc.intersectObjects(this.maaMeshit, false);
    let h = osumat[0];
    for (const o of osumat) if (o.distance - osumat[0].distance < 0.001 && (o.object.userData.maaJarj ?? -1) > (h.object.userData.maaJarj ?? -1)) h = o;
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
