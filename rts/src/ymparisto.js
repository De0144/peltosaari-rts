// The world around the game map, from the same OSM extract (rts/data/ymparisto.json, rts/tyokalut/tee_ymparisto.py):
// ground painted on one canvas, the real buildings around the district (windows, lit at night), forests, the railway
// with trains, street lights and the chimney. Visual only: no collision, no game rules, uses only Math.random().
// (c) OpenStreetMap contributors, ODbL.
import * as THREE from 'three';
import { paivitaKasvit, metsaPuut, KASVI } from './kasvit.js';
import { HEHKU } from './yovalot.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ALUE = { x0: -900, x1: 1500, z0: -1200, z1: 800 };   // painted ground (metres, x east, z south)
const PX = 3072;                                             // canvas width in pixels
const RUUTU = 480;                                          // tree instances are split into cells for frustum culling

const arvo = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // stable hash

// ------------------------------------------------------------------------------------------------ colours from the map
/** Colours of the map's ground materials, and for grass, asphalt and gravel their textures with the mean texture colour
 *  (linear, from a 64 x 64 reduction: a 1 x 1 drawImage only samples the middle) -> v.lahi = { nurmi: {map, ka}, ... }. */
function karttaVarit(kartta) {
  const v = { nurmi: '#5d6b45', asfaltti: '#4a4a4d', metsa: '#3d4a30', sora: '#7c766b', vesi: '#2f4650', kiveys: '#8a837a', lahi: {} };
  const lahde = { nurmi: /Nurmi/, asfaltti: /Asfaltti/, metsa: /Metsa/, sora: /Sora/, vesi: /Vesi/ };
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const g = c.getContext('2d', { willReadFrequently: true });
  const c16 = document.createElement('canvas'); c16.width = c16.height = 64;
  const g16 = c16.getContext('2d', { willReadFrequently: true }), lin = new THREE.Color();
  for (const [avain, re] of Object.entries(lahde)) {
    let mat = null;
    for (const m of kartta.maaMeshit) {
      for (const x of (Array.isArray(m.material) ? m.material : [m.material])) if (re.test(x.name || '')) { mat = x; break; }
      if (mat) break;
    }
    if (!mat) continue;
    const col = mat.color.clone();
    if (mat.map?.image) {
      g.drawImage(mat.map.image, 0, 0, 1, 1);
      const p = g.getImageData(0, 0, 1, 1).data;
      col.multiply(new THREE.Color().setRGB(p[0] / 255, p[1] / 255, p[2] / 255, THREE.SRGBColorSpace));
      if (/nurmi|asfaltti|sora/.test(avain)) {
        g16.clearRect(0, 0, 64, 64); g16.drawImage(mat.map.image, 0, 0, 64, 64);
        const q = g16.getImageData(0, 0, 64, 64).data, ka = new THREE.Color(0, 0, 0);
        for (let i = 0; i < q.length; i += 4) ka.add(lin.setRGB(q[i] / 255, q[i + 1] / 255, q[i + 2] / 255, THREE.SRGBColorSpace));
        ka.multiplyScalar(1 / 4096);
        if (Math.min(ka.r, ka.g, ka.b) > 0.002) v.lahi[avain] = { map: mat.map, ka };
      }
    }
    v[avain] = '#' + col.getHexString(THREE.SRGBColorSpace);
  }
  return v;
}

/**
 * The painted ground outside the map gets the map's own look: up close the grass, asphalt and gravel textures of the map
 * (divided by their mean colour, so the painted tone stays), further out the dry patches and darker clumps of the map's
 * lawns and oil stains and patches on paved ground (from kartta.js, MAA_GLSL): at the game camera's 170 m the 2-3 m
 * textures are flat in their mipmaps. Green, dark grey or other is read from the painted colour itself. The rain darkens
 * the material colour (saa.js), which this multiplies.
 */
/** Four channels of tileable value noise (16 cells across, 8 px a cell): texture fetches instead of hashing in the shader. */
function kohinaKuva() {
  const N = 128, S = 16, d = new Uint8Array(N * N * 4), solut = Array.from({ length: S * S * 4 }, (_, i) => arvo(i + 7.7));
  const h = (i, j, c) => solut[((i % S) * S + (j % S)) * 4 + c];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * S, fy = y / N * S, ix = Math.floor(fx), iy = Math.floor(fy);
    let u = fx - ix, w = fy - iy; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
    for (let c = 0; c < 4; c++) {
      const a = h(ix, iy, c), b = h(ix + 1, iy, c), e = h(ix, iy + 1, c), f = h(ix + 1, iy + 1, c);
      d[(y * N + x) * 4 + c] = Math.round(255 * ((a + (b - a) * u) * (1 - w) + (e + (f - e) * u) * w));
    }
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function maanTarkkuus(mat, lahi) {
  const valkoinen = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); valkoinen.needsUpdate = true;
  const koh = { value: kohinaKuva() };
  const osa = (n) => ({ map: { value: lahi[n]?.map ?? valkoinen }, ka: { value: lahi[n]?.ka ?? new THREE.Color(1, 1, 1) } });
  const n = osa('nurmi'), a = osa('asfaltti'), so = osa('sora');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uYNurmi: n.map, uYNurmiKa: n.ka, uYAsf: a.map, uYAsfKa: a.ka, uYSora: so.map, uYSoraKa: so.ka, uYKoh: koh });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vYmp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vYmp = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vYmp;
uniform sampler2D uYNurmi, uYAsf, uYSora, uYKoh; uniform vec3 uYNurmiKa, uYAsfKa, uYSoraKa;
float yhash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }   // no sine: cheaper`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    // the canvas is 0.78 m a pixel and blurs when magnified: unsharp mask against its next mip level, so road and field
    // edges stay crisp. Only big steps (an edge, not the canvas grain, which would show the pixel grid) and only where
    // the canvas is magnified (further out the mipmaps are the right answer)
    {
      vec3 _kb = textureLod(map, vMapUv, 1.0).rgb * diffuse, _d = diffuseColor.rgb - _kb;
      float _reuna = smoothstep(0.16, 0.32, length(_d) / max(length(_kb), 0.01));
      float _suur = 1.0 - smoothstep(0.35, 0.9, fwidth(vMapUv.x) * ${PX.toFixed(1)});
      diffuseColor.rgb = max(diffuseColor.rgb + _d * 1.1 * _reuna * _suur, 0.0);
    }
    vec3 c = diffuseColor.rgb;
    vec2 q = vYmp;
    float vih = smoothstep(0.012, 0.035, c.g - 0.5 * (c.r + c.b));     // painted green (lawn, forest, field) vs grey
    float tumma = smoothstep(0.11, 0.06, dot(c, vec3(0.2126, 0.7152, 0.0722)));   // dark grey = asphalt, lighter = gravel
    float pxm = fwidth(q.x) + fwidth(q.y);   // metres per pixel
    float lahella = 1.0 - smoothstep(0.04, 0.15, pxm);   // the textures only up close: at the game camera they are flat in their mipmaps
    if (lahella > 0.0) {
      vec3 harmaa = mix(texture2D(uYSora, q * 0.5).rgb / uYSoraKa, texture2D(uYAsf, q * 0.5).rgb / uYAsfKa, tumma);
      diffuseColor.rgb *= mix(vec3(1.0), mix(harmaa, texture2D(uYNurmi, q / 3.0).rgb / uYNurmiKa, vih), lahella);
    }
    // noise (value noise in a texture, cells of 1 / scale metres): dry patches 0.06, clumps, stains and mottling 0.37,
    // grass blades / asphalt grain 8 (a pixel at the game camera; the mipmaps fade it further out, no shimmer)
    vec4 k1 = texture2D(uYKoh, q * (0.06 / 16.0) + 0.31), k2 = texture2D(uYKoh, q * (0.37 / 16.0) + 0.19), k4 = texture2D(uYKoh, q * (8.0 / 16.0) + 0.07);
    // small mottling and grass blades / asphalt grain as on the map (mean 1): the canvas alone is smooth at 0.78 m a pixel
    diffuseColor.rgb *= (0.9 + 0.15 * k2.a) / 0.975 * (1.0 + (mix(k4.b, k4.g, vih) - 0.5) * mix(0.3 * tumma, 0.6, vih));
    float kuiva = smoothstep(0.42, 0.8, k1.r);
    vec3 nurmiK = mix(vec3(1.0), vec3(1.3, 1.13, 0.6), kuiva * 0.5) * (1.0 - 0.17 * smoothstep(0.48, 0.74, k2.g));
    float harmaaK = (1.0 - 0.3 * smoothstep(0.78, 0.95, k2.b)) * (1.0 - 0.12 * step(0.86, yhash(floor(q / 3.0) + 0.5)));
    diffuseColor.rgb *= mix(vec3(harmaaK), nurmiK, vih) * 1.03;   // about 1 on average
  }`);
  };
  mat.customProgramCacheKey = () => 'ymp-maa';
}
const savy = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };

/** Point-in-polygon test for the district outline. */
const sisalla = (raja) => (x, z) => {
  let s = false;
  for (let i = 0, j = raja.length - 1; i < raja.length; j = i++) {
    const [ax, az] = raja[i], [bx, bz] = raja[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) s = !s;
  }
  return s;
};

// ------------------------------------------------------------------------------------------------------------- ground
function polku(g, pts, sulje) {
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (sulje) g.closePath();
}

function maalaaMaa(d, v) {
  const s = PX / (ALUE.x1 - ALUE.x0);
  const c = document.createElement('canvas'); c.width = PX; c.height = Math.round((ALUE.z1 - ALUE.z0) * s);
  const g = c.getContext('2d');
  g.setTransform(s, 0, 0, s, -ALUE.x0 * s, -ALUE.z0 * s);
  g.fillStyle = v.nurmi; g.fillRect(ALUE.x0, ALUE.z0, ALUE.x1 - ALUE.x0, ALUE.z1 - ALUE.z0);
  // big soft fields and woods in the unmapped outskirts, so no direction ends in a flat green sheet
  for (let i = 0; i < 700; i++) {
    const x = ALUE.x0 + arvo(i) * (ALUE.x1 - ALUE.x0), z = ALUE.z0 + arvo(i + 9000) * (ALUE.z1 - ALUE.z0), r = 25 + arvo(i + 5000) * 70;
    g.fillStyle = [savy(v.nurmi, 1.18), savy(v.nurmi, 0.82), v.metsa, savy(v.sora, 0.8)][i % 4];
    g.globalAlpha = 0.45; g.beginPath(); g.ellipse(x, z, r, r * (0.4 + arvo(i + 77)), arvo(i + 3) * 3.14, 0, 6.283); g.fill();
  }
  g.globalAlpha = 1;
  const TAYTTO = {
    asuin: savy(v.nurmi, 0.93), teollisuus: savy(v.sora, 0.72), nurmi: savy(v.nurmi, 1.12), pelto: '#8d8352', metsa: v.metsa,
    pensas: savy(v.metsa, 1.2), suo: '#56583a', urheilu: '#8a5f49', sora: v.sora, asfaltti: savy(v.asfaltti, 1.08), vesi: v.vesi,
  };
  const jarjestys = ['asuin', 'teollisuus', 'pelto', 'nurmi', 'metsa', 'pensas', 'suo', 'sora', 'urheilu', 'asfaltti', 'vesi'];
  for (const laji of jarjestys) {
    g.fillStyle = TAYTTO[laji];
    for (const a of d.alueet) {
      if (a.l !== laji) continue;
      g.beginPath(); polku(g, a.p, true);
      for (const r of a.r || []) polku(g, r, true);
      g.fill('evenodd');
    }
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  // water
  g.strokeStyle = v.vesi;
  for (const p of d.purot) { g.lineWidth = p.w; g.beginPath(); polku(g, p.p); g.stroke(); }
  // roads: kerb first, then the surface; centre lines on the wider streets
  for (const t of d.tiet) { if (t.w < 3) continue; g.strokeStyle = savy(v.sora, 0.72); g.lineWidth = t.w + 1.1; g.beginPath(); polku(g, t.p); g.stroke(); }
  for (const t of d.tiet) {
    g.strokeStyle = t.w >= 3.5 ? v.asfaltti : t.k === 'path' || t.k === 'track' ? savy(v.sora, 1.05) : savy(v.asfaltti, 1.25);
    g.lineWidth = t.w; g.beginPath(); polku(g, t.p); g.stroke();
  }
  g.strokeStyle = 'rgba(214,210,196,0.55)'; g.lineWidth = 0.25; g.setLineDash([3, 6]);
  for (const t of d.tiet) if (t.w >= 6) { g.beginPath(); polku(g, t.p); g.stroke(); }
  g.setLineDash([]);
  // railway yard: ballast, sleepers, two rails
  g.strokeStyle = '#5d554b'; g.lineWidth = 6.5; for (const r of d.radat) { g.beginPath(); polku(g, r); g.stroke(); }
  g.strokeStyle = '#3f342b'; g.lineWidth = 2.6; g.setLineDash([0.5, 0.6]); g.lineCap = 'butt';
  for (const r of d.radat) { g.beginPath(); polku(g, r); g.stroke(); }
  g.setLineDash([]); g.lineCap = 'round';
  for (const r of d.radat) {
    for (const o of [-0.76, 0.76]) {
      g.strokeStyle = '#8a8076'; g.lineWidth = 0.22; g.beginPath();
      for (let i = 0; i < r.length; i++) {
        const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        g[i ? 'lineTo' : 'moveTo'](r[i][0] - dz / l * o, r[i][1] + dx / l * o);
      }
      g.stroke();
    }
  }
  g.strokeStyle = '#8f8a83'; g.lineWidth = 5;
  for (const r of d.laiturit) { g.beginPath(); polku(g, r); g.stroke(); }
  // building plots: a paler apron around every footprint
  g.strokeStyle = 'rgba(120,112,100,0.55)'; g.lineWidth = 3;
  for (const t of d.talot) { g.beginPath(); polku(g, t.p, true); g.stroke(); }
  // grit and damp patches like on the game map (screen-space independent: drawn once)
  g.setTransform(1, 0, 0, 1, 0, 0);
  const n = document.createElement('canvas'); n.width = n.height = 256;
  const ng = n.getContext('2d'), kuva = ng.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const k = 90 + Math.random() * 90; kuva.data.set([k, k, k, 255], i * 4); }
  ng.putImageData(kuva, 0, 0);
  g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.6;
  g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 0.45;
  g.drawImage(n, 0, 0, 48, 40, 0, 0, c.width, c.height);   // large blurry blotches
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  return c;
}

/**
 * The painted ground as a mesh in world coordinates: the area rectangle with the district cut out (inset by 4 m, so
 * the seam stays under the map's own ground). Under the map it was shaded for nothing, and its shader is no longer cheap.
 */
function maanGeometria(raja) {
  let r = raja.slice();
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  let ala = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; ala += a[0] * b[1] - b[0] * a[1]; }
  const sisaan = (ex, ez) => (ala > 0 ? [-ez, ex] : [ez, -ex]);
  const reika = r.map((q, i) => {
    const p = r[(i + r.length - 1) % r.length], n = r[(i + 1) % r.length];
    const l1 = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, l2 = Math.hypot(n[0] - q[0], n[1] - q[1]) || 1;
    const n1 = sisaan((q[0] - p[0]) / l1, (q[1] - p[1]) / l1), n2 = sisaan((n[0] - q[0]) / l2, (n[1] - q[1]) / l2);
    const mx = n1[0] + n2[0], mz = n1[1] + n2[1], ml = Math.hypot(mx, mz) || 1, k = 4 / Math.max(0.4, (mx * n1[0] + mz * n1[1]) / ml);
    return new THREE.Vector2(q[0] + mx / ml * k, q[1] + mz / ml * k);
  });
  const ulko = [[ALUE.x0, ALUE.z0], [ALUE.x1, ALUE.z0], [ALUE.x1, ALUE.z1], [ALUE.x0, ALUE.z1]].map(([x, z]) => new THREE.Vector2(x, z));
  const kolmiot = THREE.ShapeUtils.triangulateShape(ulko, [reika]), kaikki = [...ulko, ...reika];
  const pos = [], uv = [], nor = [];
  for (const t of kolmiot) {
    const [a, b, c] = t.map((i) => kaikki[i]);
    const ylos = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0;
    for (const q of ylos ? [a, b, c] : [a, c, b]) {
      pos.push(q.x, 0, q.y); nor.push(0, 1, 0);
      uv.push((q.x - ALUE.x0) / (ALUE.x1 - ALUE.x0), 1 - (q.y - ALUE.z0) / (ALUE.z1 - ALUE.z0));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------------------------------------- buildings
const SEINAT = {
  kerros: ['#b6a68c', '#c3bcae', '#9d9488', '#87594b', '#a8977b', '#cfc9bb'],
  pien: ['#7b4034', '#ad9870', '#cfc7b4', '#6d7b72', '#8d6a4c', '#8e4f3f'],
  halli: ['#7e868c', '#9a9a95', '#6f7d86', '#8e877c'],
};
const KATOT = ['#38393c', '#44403d', '#2f3235', '#5a3129', '#3d4640'];

function talojenGeometria(talot) {
  const pos = [], nor = [], col = [], ikk = [];
  const vari = new THREE.Color();
  const lisaa = (p, n, c, i) => { pos.push(...p); nor.push(...n); col.push(c.r, c.g, c.b); ikk.push(...i); };
  talot.forEach((t, k) => {
    let p = t.p;
    let ala = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; ala += a[0] * b[1] - b[0] * a[1]; }
    if (ala < 0) p = [...p].reverse();                                   // counter-clockwise in (x, z)
    const pieni = /house|detached|terrace|hut|shed|garage|semidet/.test(t.t) || (t.t === 'yes' && Math.abs(ala) / 2 < 180);
    const iso = /industrial|warehouse|retail|commercial|hangar|service/.test(t.t);
    const paletti = iso ? SEINAT.halli : pieni ? SEINAT.pien : SEINAT.kerros;
    const seina = new THREE.Color(t.t === 'train_station' ? '#c9a45c' : paletti[Math.floor(arvo(k) * paletti.length)]);
    const katto = new THREE.Color(KATOT[Math.floor(arvo(k + 31) * KATOT.length)]);
    const h = t.h, ikkunat = !/garage|shed|carport|roof|hut|industrial|warehouse/.test(t.t);
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 0.3) continue;
      const n = [dz / l, 0, -dx / l];
      vari.copy(seina).multiplyScalar(0.94 + arvo(k * 13 + i) * 0.1);
      // aIkk: x = window bays along this wall (whole bays of about 3.3 m, so no half windows at the corners), y = height,
      // z = seed of the wall's windows (1..2), 0.01 = a wall without windows (still gets the plinth), 0 = roof
      const lkm = ikkunat && l >= 2.6 ? Math.max(1, Math.round(l / 3.3)) : 0, siemen = lkm ? 1 + ((arvo(k + 5) + i * 0.37) % 1) : 0.01;
      const q = [[a[0], 0, a[1], 0, 0], [b[0], 0, b[1], lkm, 0], [b[0], h, b[1], lkm, h], [a[0], h, a[1], 0, h]];
      for (const j of [0, 2, 1, 0, 3, 2]) lisaa([q[j][0], q[j][1], q[j][2]], n, vari, [q[j][3], q[j][4], siemen]);
    }
    if (pieni && p.length === 4) {   // gable roof, ridge along the longer side
      const l01 = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), l12 = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]);
      const [A, B, C, D] = l01 >= l12 ? p : [p[1], p[2], p[3], p[0]];
      const nousu = Math.min(l01, l12) * 0.32;
      const R1 = [(A[0] + D[0]) / 2, h + nousu, (A[1] + D[1]) / 2], R2 = [(B[0] + C[0]) / 2, h + nousu, (B[1] + C[1]) / 2];
      const Av = [A[0], h, A[1]], Bv = [B[0], h, B[1]], Cv = [C[0], h, C[1]], Dv = [D[0], h, D[1]];
      const kolmio = (x, y, z, c) => {
        const e1 = new THREE.Vector3().subVectors(new THREE.Vector3(...y), new THREE.Vector3(...x));
        const e2 = new THREE.Vector3().subVectors(new THREE.Vector3(...z), new THREE.Vector3(...x));
        const n = e1.cross(e2).normalize(), kaanna = n.y < -0.01;
        if (kaanna) n.negate();
        for (const v of kaanna ? [x, z, y] : [x, y, z]) lisaa(v, n.toArray(), c, [0, 0, 0]);
      };
      kolmio(Av, R2, Bv, katto); kolmio(Av, R1, R2, katto); kolmio(Cv, R1, Dv, katto); kolmio(Cv, R2, R1, katto);
      kolmio(Av, Dv, R1, seina); kolmio(Bv, R2, Cv, seina);
    } else {
      const v2 = p.map((q) => new THREE.Vector2(q[0], q[1]));
      for (const tri of THREE.ShapeUtils.triangulateShape(v2, [])) {
        const [a, b, c] = tri.map((i) => p[i]);
        const ylos = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
        for (const q of ylos ? [a, b, c] : [a, c, b]) lisaa([q[0], h, q[1]], [0, 1, 0], katto, [0, 0, 0]);
      }
      // flat roofs get a parapet strip and a few boxes
      if (!pieni && Math.abs(ala) / 2 > 300) {
        const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
        for (let j = 0; j < 2; j++) laatikko(lisaa, cx + (arvo(k + j) - 0.5) * 10, h, cz + (arvo(k + j + 2) - 0.5) * 10, 3, 1.6, 2.4, katto.clone().multiplyScalar(1.5));
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aIkk', new THREE.Float32BufferAttribute(ikk, 3));
  g.computeBoundingSphere();
  return g;
}
function laatikko(lisaa, x, y, z, w, h, d, c) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) lisaa([p.getX(i) + x, p.getY(i) + y + h / 2, p.getZ(i) + z], [n.getX(i), n.getY(i), n.getZ(i)], c, [0, 0, 0]);
}

/** Procedural windows on the walls (whole bays per wall, light frame, glass that takes the sky's tone by day), a darker
 *  plinth; some windows lit at night. */
function taloMateriaali(uYo) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uYo = uYo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aIkk; varying vec3 vIkk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIkk = aIkk;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vIkk; uniform float uYo; float vValo = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  if (vIkk.z > 0.005 && vIkk.y < 0.55) diffuseColor.rgb *= 0.62;   // plinth
  if (vIkk.z > 0.5) {
    vec2 q = vec2(vIkk.x, (vIkk.y - 0.5) / 2.85);
    vec2 f = fract(q), w = fwidth(q);
    #define IKK_LAATIKKO(x0, x1, y0, y1) (smoothstep(x0 - w.x, x0 + w.x, f.x) * (1.0 - smoothstep(x1 - w.x, x1 + w.x, f.x)) * smoothstep(y0 - w.y, y0 + w.y, f.y) * (1.0 - smoothstep(y1 - w.y, y1 + w.y, f.y)))
    float kauko = smoothstep(0.35, 0.8, max(w.x, w.y)), ala = step(0.0, q.y);
    float ikk = mix(IKK_LAATIKKO(0.3, 0.7, 0.3, 0.76), 0.184, kauko) * ala, lasi = mix(IKK_LAATIKKO(0.33, 0.67, 0.33, 0.73), 0.136, kauko) * ala;
    float h = fract(sin(dot(floor(q) + floor(vIkk.z * 91.0), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.56), (ikk - lasi) * 0.85);   // frame
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.06, 0.075), vec3(0.30, 0.34, 0.39), (0.25 + 0.4 * fract(h * 7.0)) * (1.0 - uYo)), lasi);
    vValo = lasi * step(0.8, h) * (0.5 + fract(h * 17.0));
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(1.0, 0.62, 0.28) * vValo * uYo * 1.5;`);
  };
  m.customProgramCacheKey = () => 'ymp-talo';
  return m;
}

// -------------------------------------------------------------------------------------------------------------- trees
function varita(geo, hex, vaihtelu = 0.12) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 1 + (arvo(i) - 0.5) * vaihtelu * 2; a.set([c.r * k, c.g * k, c.b * k], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
/** Tree positions: woods dense, scrub and parks sparse, yards a few, unmapped outskirts in clumps. */
function puidenPaikat(d) {
  // occupancy mask (2 m): no trees on roads, rails, water, buildings or inside the game district
  const w = Math.ceil((ALUE.x1 - ALUE.x0) / 2), h = Math.ceil((ALUE.z1 - ALUE.z0) / 2);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(0.5, 0, 0, 0.5, -ALUE.x0 / 2, -ALUE.z0 / 2);
  g.fillStyle = g.strokeStyle = '#f00'; g.lineCap = 'round';
  g.beginPath(); polku(g, d.raja, true); g.fill(); g.lineWidth = 6; g.stroke();
  for (const t of d.tiet) { g.lineWidth = t.w + 4; g.beginPath(); polku(g, t.p); g.stroke(); }
  for (const r of d.radat) { g.lineWidth = 11; g.beginPath(); polku(g, r); g.stroke(); }
  for (const p of d.purot) { g.lineWidth = p.w + 3; g.beginPath(); polku(g, p.p); g.stroke(); }
  g.lineWidth = 5;
  for (const t of d.talot) { g.beginPath(); polku(g, t.p, true); g.fill(); g.stroke(); }
  for (const a of d.alueet) if (['vesi', 'asfaltti', 'pelto', 'urheilu'].includes(a.l)) { g.beginPath(); polku(g, a.p, true); g.fill(); }
  const varattu = g.getImageData(0, 0, w, h).data;
  // land class map (8 m): which area a candidate falls in
  const w2 = Math.ceil(w / 4), h2 = Math.ceil(h / 4);
  const c2 = document.createElement('canvas'); c2.width = w2; c2.height = h2;
  const g2 = c2.getContext('2d', { willReadFrequently: true });
  g2.setTransform(1 / 8, 0, 0, 1 / 8, -ALUE.x0 / 8, -ALUE.z0 / 8);
  const LUOKKA = { metsa: 40, pensas: 80, suo: 80, nurmi: 120, asuin: 160, teollisuus: 200, pelto: 240 };
  for (const laji of ['asuin', 'teollisuus', 'pelto', 'nurmi', 'suo', 'pensas', 'metsa']) {
    g2.fillStyle = `rgb(${LUOKKA[laji]},0,0)`;
    for (const a of d.alueet) if (a.l === laji) { g2.beginPath(); polku(g2, a.p, true); g2.fill(); }
  }
  const luokat = g2.getImageData(0, 0, w2, h2).data;
  const TIHEYS = { 40: 0.85, 80: 0.3, 120: 0.04, 160: 0.09, 200: 0.015, 240: 0, 0: 0.06 };
  const lista = [];
  const ASKEL = 7;
  let i = 0;
  for (let z = ALUE.z0; z < ALUE.z1; z += ASKEL) {
    for (let x = ALUE.x0; x < ALUE.x1; x += ASKEL, i++) {
      const px = x + (arvo(i) - 0.5) * 6, pz = z + (arvo(i + 100000) - 0.5) * 6;
      const mx = Math.floor((px - ALUE.x0) / 2), mz = Math.floor((pz - ALUE.z0) / 2);
      if (mx < 0 || mz < 0 || mx >= w || mz >= h || varattu[(mz * w + mx) * 4 + 3] > 100) continue;
      const k = (Math.floor((pz - ALUE.z0) / 8) * w2 + Math.floor((px - ALUE.x0) / 8)) * 4;
      let tiheys = TIHEYS[luokat[k]] ?? 0.05;
      // outskirts without OSM data: forest clumps
      if (!luokat[k] && (px < -520 || px > 1160 || pz > 560)) tiheys = Math.sin(px * 0.017) * Math.sin(pz * 0.013) + Math.sin((px + pz) * 0.007) > 0.1 ? 0.7 : 0.03;
      if (arvo(i + 200000) > tiheys) continue;
      lista.push({ x: px, z: pz, laji: arvo(i + 300000) < 0.6 ? 0 : 1, koko: 0.7 + arvo(i + 400000) * 0.75, pensas: luokat[k] === 80 });
    }
  }
  return lista;
}

// ------------------------------------------------------------------------------------------------------------- trains
function vaunuGeometria(tyyppi, k) {
  const osat = [], valot = [];
  const box = (w, h, d, x, y, z, hex) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); g.deleteAttribute('uv'); osat.push(varita(g.toNonIndexed(), hex, 0.05)); };
  const pyorat = () => { for (const x of [-7, -5, 5, 7]) box(1.1, 0.9, 2.5, x, 0.75, 0, '#1a1a1c'); box(17, 0.35, 2.6, 0, 1.3, 0, '#232326'); };
  pyorat();
  if (tyyppi === 'veturi') {
    box(17, 2.6, 3, 0, 2.8, 0, '#8d1f1c'); box(17.05, 0.4, 3.05, 0, 2.0, 0, '#d9d5ca'); box(12, 0.7, 2.4, 0, 4.4, 0, '#55585c');
    box(2.6, 1.0, 3.06, 7.0, 3.5, 0, '#15181c'); box(2.6, 1.0, 3.06, -7.0, 3.5, 0, '#15181c');
    for (const x of [-8.55, 8.55]) for (const z of [-0.9, 0.9]) valot.push([x, 2.2, z]);
  } else if (tyyppi === 'matkustaja') {
    box(18.4, 2.7, 3, 0, 2.85, 0, '#d8d6cd'); box(18.45, 0.55, 3.05, 0, 2.05, 0, '#2f6b3f'); box(17.6, 0.4, 2.6, 0, 4.35, 0, '#7a7d80');
    for (let i = -7; i <= 7; i += 1.75) box(1.25, 0.95, 3.04, i, 3.25, 0, '#1c242b');
    for (let i = -7; i <= 7; i += 1.75) for (const z of [-1.54, 1.54]) valot.push([i, 3.25, z, 1.1, 0.8]);
  } else if (tyyppi === 'kontti') {
    const C = ['#8a3b24', '#2d4d6e', '#6e6f6a', '#946a1f', '#3f5b45'];
    box(8.2, 2.6, 2.8, -4.4, 2.8, 0, C[k % C.length]); box(8.2, 2.6, 2.8, 4.4, 2.8, 0, C[(k * 3 + 1) % C.length]);
  } else {   // timber wagon
    for (const x of [-8, -3, 2, 7]) for (const z of [-1.35, 1.35]) box(0.2, 2.4, 0.2, x, 2.6, z, '#4a4a4c');
    for (let i = 0; i < 14; i++) {
      const g = new THREE.CylinderGeometry(0.34, 0.34, 16.5, 6); g.rotateZ(Math.PI / 2);
      g.translate(0, 1.85 + Math.floor(i / 5) * 0.62, -1.05 + (i % 5) * 0.52); g.deleteAttribute('uv');
      osat.push(varita(g.toNonIndexed(), i % 3 ? '#6b4a2c' : '#8a6a45', 0.25));
    }
  }
  return { geo: mergeGeometries(osat), valot };
}

class Juna {
  constructor(scene, reitti, uYo) {
    // extend both ends straight so the train enters and leaves far outside the view
    const p = reitti.map((q) => new THREE.Vector2(q[0], q[1]));
    const jatka = (a, b) => b.clone().add(b.clone().sub(a).setLength(900));
    p.unshift(jatka(p[1], p[0])); p.push(jatka(p[p.length - 2], p[p.length - 1]));
    this.p = p; this.s = [0];
    for (let i = 1; i < p.length; i++) this.s.push(this.s[i - 1] + p[i].distanceTo(p[i - 1]));
    this.pituus = this.s[this.s.length - 1];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
    this.valoMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    this.uYo = uYo;
    this.ryhma = new THREE.Group(); this.ryhma.visible = false; scene.add(this.ryhma);
    this.vaunut = [];
    this.odotus = 6; this.suunta = 1; this.kerta = 0; this.matka = 0; this.nopeus = 16;
    this.paikka = new THREE.Vector3(); this.liikkeella = false;
  }
  _kokoa() {
    const tavara = this.kerta % 2 === 1;
    this.ryhma.clear();
    for (const v of this.vaunut) v.geometry.dispose();
    this.vaunut = [];
    const tyypit = ['veturi'];
    const n = tavara ? 9 : 4;
    for (let i = 0; i < n; i++) tyypit.push(tavara ? (i % 3 === 2 ? 'tukki' : 'kontti') : 'matkustaja');
    tyypit.forEach((t, k) => {
      const { geo, valot } = vaunuGeometria(t, k + this.kerta);
      const m = new THREE.Mesh(geo, this.mat);
      m.castShadow = true; m.receiveShadow = true;
      if (valot.length) {
        const vg = mergeGeometries(valot.map(([x, y, z, w = 0.3, h = 0.3]) => { const g = new THREE.BoxGeometry(w, h, 0.05); g.translate(x, y, z); return g; }));
        const v = new THREE.Mesh(vg, this.valoMat); v.name = 'valot'; m.add(v);
      }
      this.ryhma.add(m); this.vaunut.push(m);
    });
    this.nopeus = tavara ? 13 : 24;
    this.junanPituus = tyypit.length * 20;
  }
  _kohta(s, ulos) {
    const S = this.s;
    let a = 0, b = S.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (S[m] > s) b = m; else a = m; }
    const t = (s - S[a]) / (S[b] - S[a] || 1);
    return ulos.copy(this.p[a]).lerp(this.p[b], t);
  }
  paivita(dt) {
    if (!this.liikkeella) {
      this.odotus -= dt;
      if (this.odotus > 0 || !dt) return;
      this._kokoa();
      this.liikkeella = true; this.matka = 700; this.ryhma.visible = true;
    }
    this.matka += this.nopeus * dt;
    if (this.matka > this.pituus + this.junanPituus - 500) {
      this.liikkeella = false; this.ryhma.visible = false; this.kerta++; this.suunta = -this.suunta;
      this.odotus = 25 + Math.random() * 60;
      return;
    }
    for (let i = 0; i < this.vaunut.length; i++) {
      const s0 = this.matka - i * 20;
      const m = this.vaunut[i];
      m.visible = s0 > 0 && s0 < this.pituus;
      if (!m.visible) continue;
      const s = this.suunta > 0 ? s0 : this.pituus - s0;
      this._kohta(Math.max(0, s - 6), J1); this._kohta(Math.min(this.pituus, s + 6), J2);
      m.position.set((J1.x + J2.x) / 2, 0, (J1.y + J2.y) / 2);
      m.rotation.y = -Math.atan2(J2.y - J1.y, J2.x - J1.x);
      const v = m.getObjectByName('valot');
      if (v) v.visible = this.uYo.value > 0.2;
      if (!i) this.paikka.copy(m.position);
    }
  }
}
const J1 = new THREE.Vector2(), J2 = new THREE.Vector2();

// ------------------------------------------------------------------------------------------------------------ traffic
const AUTOJA = 70;
/** Cars on the streets around the district (never inside it): right-hand lane, random turns, headlights at night. */
class Liikenne {
  constructor(scene, d, sisalla) {
    const solmut = new Map();
    const solmu = ([x, z]) => {
      const a = `${x},${z}`;
      if (!solmut.has(a)) solmut.set(a, { x, z, nap: [], sisalla: sisalla(x, z) });
      return solmut.get(a);
    };
    for (const t of d.tiet) {
      if (t.w < 6) continue;
      for (let i = 1; i < t.p.length; i++) {
        const a = solmu(t.p[i - 1]), b = solmu(t.p[i]);
        if (a === b || a.sisalla || b.sisalla) continue;
        const l = Math.hypot(b.x - a.x, b.z - a.z), v = t.w >= 8 ? 13 : 8;
        a.nap.push({ b, l, v }); b.nap.push({ b: a, l, v });
      }
    }
    this.solmut = [...solmut.values()].filter((n) => n.nap.length);
    const osa = (w, h, dp, x, y, z, k) => {
      const g = new THREE.BoxGeometry(w, h, dp).toNonIndexed(); g.translate(x, y, z); g.deleteAttribute('uv');
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(k), 3));
      return g;
    };
    // nose towards +x
    const kori = mergeGeometries([osa(4.3, 0.7, 1.8, 0, 0.72, 0, 1), osa(2.3, 0.62, 1.7, -0.25, 1.36, 0, 0.35), osa(2.0, 0.08, 1.72, -0.3, 1.7, 0, 1),
      osa(0.7, 0.62, 1.95, 1.4, 0.34, 0, 0.06), osa(0.7, 0.62, 1.95, -1.4, 0.34, 0, 0.06)]);
    const etu = mergeGeometries([osa(0.08, 0.18, 0.34, 2.17, 0.8, 0.6, 1), osa(0.08, 0.18, 0.34, 2.17, 0.8, -0.6, 1)]);
    const taka = mergeGeometries([osa(0.08, 0.18, 0.3, -2.17, 0.84, 0.62, 1), osa(0.08, 0.18, 0.3, -2.17, 0.84, -0.62, 1)]);
    const kiila = new THREE.PlaneGeometry(11, 4.6); kiila.rotateX(-Math.PI / 2); kiila.translate(7.4, 0.06, 0);
    this.kori = new THREE.InstancedMesh(kori, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 }), AUTOJA);
    this.etu = new THREE.InstancedMesh(etu, new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.0, 3.0) }), AUTOJA);
    this.taka = new THREE.InstancedMesh(taka, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.08, 0.05) }), AUTOJA);
    this.keila = new THREE.InstancedMesh(kiila, new THREE.MeshBasicMaterial({ map: hehkuTekstuuri(), color: new THREE.Color(0.2, 0.18, 0.12), transparent: true, depthWrite: false, ...HEHKU, fog: false }), AUTOJA);
    const VARIT = [0xc9ccd0, 0x1d1f23, 0x7a1f1a, 0x24406b, 0x6d7278, 0xe6e4dc, 0x2f4a36, 0x8a7a55];
    const c = new THREE.Color();
    this.autot = [];
    for (let i = 0; i < AUTOJA && this.solmut.length; i++) {
      this.kori.setColorAt(i, c.setHex(VARIT[Math.floor(Math.random() * VARIT.length)]));
      this.autot.push(this._uusi({}));
    }
    for (const m of [this.kori, this.etu, this.taka, this.keila]) { m.count = this.autot.length; m.frustumCulled = false; scene.add(m); }
    this.kori.castShadow = true; this.kori.receiveShadow = true;
    this._M = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._y = new THREE.Vector3(0, 1, 0); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.asetaYo(false);
  }
  _uusi(a) {
    const n = this.solmut[Math.floor(Math.random() * this.solmut.length)];
    const k = n.nap[Math.floor(Math.random() * n.nap.length)];
    return Object.assign(a, { a: n, k, u: Math.random() * k.l, vauhti: 0.8 + Math.random() * 0.4, suunta: null });
  }
  asetaYo(yo) { this.etu.visible = this.taka.visible = this.keila.visible = yo; }
  paivita(dt) {
    this.autot.forEach((a, i) => {
      a.u += a.k.v * a.vauhti * dt;
      while (a.u > a.k.l) {
        a.u -= a.k.l;
        const tulo = a.a; a.a = a.k.b;
        const jatko = a.a.nap.filter((k) => k.b !== tulo);
        if (jatko.length) {
          // mostly straight on
          const sx = a.a.x - tulo.x, sz = a.a.z - tulo.z;
          jatko.sort((p, q) => ((q.b.x - a.a.x) * sx + (q.b.z - a.a.z) * sz) / q.l - ((p.b.x - a.a.x) * sx + (p.b.z - a.a.z) * sz) / p.l);
          a.k = jatko[Math.random() < 0.72 ? 0 : Math.floor(Math.random() * jatko.length)];
        } else { this._uusi(a); break; }   // dead end: reappear elsewhere
      }
      const dx = (a.k.b.x - a.a.x) / a.k.l, dz = (a.k.b.z - a.a.z) / a.k.l;
      const x = a.a.x + dx * a.u - dz * 1.6, z = a.a.z + dz * a.u + dx * 1.6;   // right-hand lane
      const kulma = Math.atan2(-dz, dx);
      if (a.suunta === null) a.suunta = kulma;
      let ero = kulma - a.suunta; ero = Math.atan2(Math.sin(ero), Math.cos(ero));
      a.suunta += ero * Math.min(1, dt * 6);
      this._q.setFromAxisAngle(this._y, a.suunta);
      this._M.compose(this._p.set(x, -0.08, z), this._q, this._s);
      for (const m of [this.kori, this.etu, this.taka, this.keila]) m.setMatrixAt(i, this._M);
    });
    for (const m of [this.kori, this.etu, this.taka, this.keila]) m.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------------------ the whole thing
function hehkuTekstuuri() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export async function lataaYmparisto(scene, kartta) {
  const r = await fetch('data/ymparisto.json');
  if (!r.ok) throw new Error(`ymparisto.json: ${r.status}`);
  return new Ymparisto(scene, await r.json(), kartta);
}

export class Ymparisto {
  constructor(scene, d, kartta) {
    this.data = d;
    this.uYo = { value: 0 };
    const v = karttaVarit(kartta);
    const ryhma = new THREE.Group(); ryhma.name = 'ymparisto'; scene.add(ryhma);
    this.ryhma = ryhma;

    // the far plain (to the horizon) and the painted ground around the district
    const laaja = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), new THREE.MeshStandardMaterial({ color: new THREE.Color(v.nurmi).multiplyScalar(0.85), roughness: 0.97 }));
    laaja.rotation.x = -Math.PI / 2; laaja.position.y = -0.6;
    const tex = new THREE.CanvasTexture(maalaaMaa(d, v));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const maa = new THREE.Mesh(maanGeometria(d.raja), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    maanTarkkuus(maa.material, v.lahi);
    maa.position.y = -0.1;
    maa.receiveShadow = true;
    ryhma.add(laaja, maa);
    this.maaMat = maa.material;

    const talot = new THREE.Mesh(talojenGeometria(d.talot), taloMateriaali(this.uYo));
    talot.castShadow = true; talot.receiveShadow = true;
    ryhma.add(talot);
    this._rakennaKorkeudet(d.talot);

    // forests: a spruce and a broadleaf made of a few leaf cards (kasvit.js), instanced per cell
    const { geot, mat: puuMat } = metsaPuut();
    this.puuMat = puuMat;
    const ruudut = new Map();
    const paikat = puidenPaikat(d);
    for (const p of paikat) {
      const laji = p.laji === 0 && !p.pensas && arvo(p.x * 7.3 + p.z * 3.1) < 0.36 ? 2 : p.laji;   // a third of the conifers are pines
      const a = `${Math.floor(p.x / RUUTU)},${Math.floor(p.z / RUUTU)},${laji}`;
      if (!ruudut.has(a)) ruudut.set(a, []);
      ruudut.get(a).push(p);
    }
    this.puuRuudut = [];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(), c = new THREE.Color();
    const ylos = new THREE.Vector3(0, 1, 0);
    for (const [avain, lista] of ruudut) {
      const im = new THREE.InstancedMesh(geot[+avain.split(',')[2]], puuMat, lista.length);
      lista.forEach((p, i) => {
        const k = p.pensas ? p.koko * 0.45 : p.koko;
        q.setFromAxisAngle(ylos, arvo(i + 7) * 6.283);
        im.setMatrixAt(i, M.compose(t.set(p.x, -0.1, p.z), q, s.set(k, k * (0.85 + arvo(i + 11) * 0.3), k)));
        const kirk = 0.78 + arvo(i + 13) * 0.36, kelta = arvo(i + 17);
        im.setColorAt(i, c.setRGB(kirk * (0.94 + 0.14 * kelta), kirk, kirk * (0.96 - 0.14 * kelta)));
      });
      im.computeBoundingSphere();
      im.receiveShadow = true;
      ryhma.add(im);
      this.puuRuudut.push(im);
    }
    this.puita = paikat.length;

    this.juna = new Juna(ryhma, d.junareitti, this.uYo);
    this.liikenne = new Liikenne(ryhma, d, sisalla(d.raja));
    this.liikenne.paivita(0.016);
    this._katuvalot(ryhma, d);
    this._piiput(ryhma, d);
  }

  /** Coarse height grid for the camera (so it does not sink into an outside building). */
  _rakennaKorkeudet(talot) {
    this._korkeudet = new Map();
    for (const t of talot) {
      const xs = t.p.map((p) => p[0]), zs = t.p.map((p) => p[1]);
      for (let x = Math.floor(Math.min(...xs) / 8); x <= Math.floor(Math.max(...xs) / 8); x++) {
        for (let z = Math.floor(Math.min(...zs) / 8); z <= Math.floor(Math.max(...zs) / 8); z++) {
          const a = x * 100000 + z;
          this._korkeudet.set(a, Math.max(this._korkeudet.get(a) || 0, t.h));
        }
      }
    }
  }
  korkeus(x, z) { return this._korkeudet.get(Math.floor(x / 8) * 100000 + Math.floor(z / 8)) || 0; }

  _katuvalot(ryhma, d) {
    const paikat = [];
    const g = (x, z) => Math.floor(x / 20) * 100000 + Math.floor(z / 20);
    const varattu = new Set();
    const onSisalla = sisalla(d.raja);
    for (const t of d.tiet) {
      if (t.w < 6) continue;
      let kertyma = 0;
      for (let i = 1; i < t.p.length; i++) {
        const [ax, az] = t.p[i - 1], [bx, bz] = t.p[i];
        const l = Math.hypot(bx - ax, bz - az);
        for (let u = 32 - kertyma; u < l; u += 32) {
          const x = ax + (bx - ax) * u / l - (bz - az) / l * (t.w / 2 + 1), z = az + (bz - az) * u / l + (bx - ax) / l * (t.w / 2 + 1);
          if (!varattu.has(g(x, z)) && !onSisalla(x, z)) { varattu.add(g(x, z)); paikat.push([x, z]); }
        }
        kertyma = (kertyma + l) % 32;
      }
    }
    const n = Math.max(1, paikat.length);
    this.lamput = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.2, 1.0) }), n);
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.lammet = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: hehkuTekstuuri(), color: new THREE.Color(0.1, 0.068, 0.033), transparent: true, depthWrite: false, ...HEHKU, fog: false }), n);
    const M = new THREE.Matrix4();
    paikat.forEach(([x, z], i) => {
      this.lamput.setMatrixAt(i, M.makeTranslation(x, 7, z));
      this.lammet.setMatrixAt(i, M.makeScale(26, 1, 26).setPosition(x, 0.02, z));
    });
    for (const m of [this.lamput, this.lammet]) { m.visible = false; m.frustumCulled = false; m.count = paikat.length; ryhma.add(m); }
  }

  /** The heating plant chimney west of the station, with its slow smoke plume. */
  _piiput(ryhma, d) {
    this.savut = [];
    const tex = hehkuTekstuuri();
    for (const [x, z] of d.piiput) {
      const runko = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, 48, 12), new THREE.MeshStandardMaterial({ color: 0x8a4a38, roughness: 0.95 }));
      runko.position.set(x, 24, z); runko.castShadow = true;
      ryhma.add(runko);
      for (const y of [42, 46.5]) {
        const vyo = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.78, 1.2, 12), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 }));
        vyo.position.set(x, y, z); ryhma.add(vyo);
      }
      for (let i = 0; i < 26; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xb9bbbe, transparent: true, depthWrite: false, opacity: 0 }));
        s.userData = { x, z, t: i / 26 };
        ryhma.add(s); this.savut.push(s);
      }
    }
  }

  /** ikkunat = how brightly the lit windows outside glow (dusk has some, night all). */
  asetaYo(yo, ikkunat = yo ? 1 : 0) {
    this.uYo.value = ikkunat;
    KASVI.uYo.value = yo ? 1 : 0;   // trees: no light through the leaves at night
    this.lamput.visible = yo; this.lammet.visible = yo;
    this.liikenne.asetaYo(yo || ikkunat > 0.4);
    for (const s of this.savut) s.material.color.setHex(yo ? 0x39414f : 0xb9bbbe);
  }

  /** dt = game time step (0 when paused), tuuli = wind vector, taso = quality level of laatu.js. */
  paivita(dt, tuuli, taso = 0) {
    if (taso !== this._taso) {
      this._taso = taso;
      for (const im of this.puuRuudut) im.visible = taso < 2;   // the far forests are the heaviest part out there
    }
    this.juna.paivita(dt);
    if (!dt) return;
    paivitaKasvit(dt);
    this.liikenne.paivita(dt);
    for (const s of this.savut) {
      const u = s.userData;
      u.t = (u.t + dt * 0.035) % 1;
      const t = u.t, k = 4 + t * 26;
      s.position.set(u.x + tuuli.x * t * 110 + Math.sin(t * 17 + u.x) * t * 5, 49 + Math.sqrt(t) * 30, u.z + tuuli.z * t * 110 + Math.cos(t * 13) * t * 5);
      s.scale.set(k, k, 1);
      s.material.opacity = 0.55 * Math.min(1, t * 8) * (1 - t);
    }
  }
}

/** Flat roofs of the game map: weathered roofing felt (blotches, ponding stains, grit) on every upward face of the
 *  building materials. Call after tuho.js has patched them (needs its vMaailma). */
export const KATTOKULUMA = { value: 1 };
export function kattopinnat(scene) {
  const nahty = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const mat of [].concat(o.material)) {
      if (nahty.has(mat) || !mat.customProgramCacheKey?.().startsWith('talo-') || /Lasi|Teksti|Lamppu|Sisa/.test(mat.name)) continue;
      nahty.add(mat);
      const vanha = mat.onBeforeCompile, avain = mat.customProgramCacheKey.bind(mat);
      mat.onBeforeCompile = (sh, r) => {
        vanha?.call(mat, sh, r);
        sh.uniforms.uKatto = KATTOKULUMA;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uKatto;
float khash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float kkoh(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(khash(i), khash(i + vec2(1.0, 0.0)), f.x), mix(khash(i + vec2(0.0, 1.0)), khash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
  if (uKatto > 0.5 && vMaailma.y > 2.6 && normalize(cross(dFdx(vMaailma), dFdy(vMaailma))).y > 0.92) {
    vec2 q = vMaailma.xz;
    float iso = kkoh(q * 0.17) * 0.65 + kkoh(q * 0.61 + 5.0) * 0.35;
    float lammikko = kkoh(q * 0.11 + 11.0) + (kkoh(q * 0.8) - 0.5) * 0.18;
    diffuseColor.rgb *= mix(0.8, 1.22, iso);
    diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.68, 0.74, lammikko);
    diffuseColor.rgb *= 1.0 + 0.14 * smoothstep(0.62, 0.67, lammikko) * (1.0 - smoothstep(0.68, 0.71, lammikko));   // dried dirt ring
    float lahella = 1.0 - smoothstep(0.1, 0.35, fwidth(q.x) + fwidth(q.y));
    diffuseColor.rgb *= 1.0 + (kkoh(q * 6.0) - 0.5) * 0.36 * lahella;
  }`);
      };
      mat.customProgramCacheKey = () => avain() + '-katto';
    }
  });
}
