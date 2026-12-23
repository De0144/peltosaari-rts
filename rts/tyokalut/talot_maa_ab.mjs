// Talot/maa/vesi (Ultra 23.12.): lisäysten hinta SAMAN sivun sisällä, kun kone on kuormitettu (kahden Chromen A/B
// seuraa silloin sivujen järjestystä eikä koodia). Uusi kartta.js ladataan kerran; tila B kääntää ohjelmat uudelleen ilman
// talojen maaheijastetta (POMPPU) ja tiilikerrointa, ilman veden väreilyä ja envMapia ja piilottaa rannan kaislat ja kivet.
// Tilat vuorottelevat, GPU-aika EXT_disjoint_timer_query_webgl2:lla. Leikattavat merkkijonot ovat kartta.js:n koodia:
// päivitä ne, jos koukkua muutetaan.
//   URL=http://localhost:8770/rts/ OSA=kaikki|talo|vesi|ranta KIERROKSET=10 NAKYMAT="kortteli:330,-100,150,0.6,1.0;peli:353.5,-94.2,170,0.95,1.5708" \
//   node rts/tyokalut/talot_maa_ab.mjs   -> purskeminimien parierojen mediaani = arvio lisäysten GPU-hinnasta (ms)
import { avaa, sleep } from './cdp_lib.mjs';
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, 1200000);
const N = Object.fromEntries(process.env.NAKYMAT.split(';').map((o) => { const [n, l] = o.split(':'); return [n, l.split(',').map(Number)]; }));
const K = +(process.env.KIERROKSET || 6); const OSA = process.env.OSA || 'kaikki';
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 150; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI').catch(() => false)) break; }
await sleep(3000);
for (let i = 0; i < 30; i++) { await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200); if (await b.arvo(`document.getElementById('aloitus').hidden && !window.PELTOSAARI.elokuva.paalla`)) break; }
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
await b.arvo(`(() => { window.PELTOSAARI.hud.nopeus = 0; return 1; })()`);
console.log(await b.arvo(`(() => { const P = window.PELTOSAARI, K = P.kartta; window.__B = false; window.__OSA = '${OSA}'; const mats = new Set(); let talo = 0, vesi = 0;
  const leikkaa = (s, alku, loppu, korvaa) => { const i = s.indexOf(alku); if (i < 0) return s; const j = s.indexOf(loppu, i); return j < 0 ? s : s.slice(0, i) + korvaa + s.slice(j + loppu.length); };
  K.kartta.traverse((o) => { if (!o.material) return; for (const m of [o.material].flat()) { if (mats.has(m) || !m.onBeforeCompile) continue; mats.add(m);
    const vanha = m.onBeforeCompile, avain = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
    const onVesi = /Vesi/.test(m.name || ''); if (onVesi) { m.userData.__env = m.envMap; vesi++; } else talo++;
    m.onBeforeCompile = (sh, r) => { vanha.call(m, sh, r); if (!window.__B) return;
      let f = sh.fragmentShader;
      if (window.__OSA === 'kaikki' || window.__OSA === 'talo') f = leikkaa(f, '{\\n  float seina = 1.0 - smoothstep(0.35, 0.75, abs(normalize(vObjN).y));', '#include <lights_fragment_end>', '#include <lights_fragment_end>');
      if (window.__OSA === 'kaikki' || window.__OSA === 'talo') f = f.replace('diffuseColor.rgb *= mix(vec3(1.0), uTiiliK, smoothstep(0.008, 0.03, length(fwidth(vObj))));', '');
      if (window.__OSA === 'kaikki' || window.__OSA === 'vesi') f = leikkaa(f, '#include <normal_fragment_maps>\\n  {\\n    vec2 q = vMaa.xz; float e = 0.12;', 'normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);\\n    }\\n  }', '#include <normal_fragment_maps>');
      sh.fragmentShader = f; };
    m.customProgramCacheKey = () => avain() + (window.__B ? '-B' : ''); } });
  window.__vaihda = (B) => { window.__B = B; for (const m of mats) { if (/Vesi/.test(m.name || '') && (window.__OSA === 'kaikki' || window.__OSA === 'vesi')) m.envMap = B ? null : m.userData.__env; m.needsUpdate = true; }
    for (const n of ['SM_ranta_kaislat', 'SM_ranta_kivet']) { const o = K.kartta.getObjectByName(n); if (o) o.visible = !B || !(window.__OSA === 'kaikki' || window.__OSA === 'ranta'); } };
  return 'kaarittu ' + talo + ' materiaalia + vesi ' + vesi; })()`));
const MITTAA = `(async () => { const P = window.PELTOSAARI, r = P.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4), gpu = [], cpu = [];
  for (let i = 0; i < 4; i++) { r.render(P.scene, P.kamera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  for (let i = 0; i < 14; i++) {
    const q = gl.createQuery(); const t0 = performance.now();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q); r.render(P.scene, P.kamera); gl.endQuery(ext.TIME_ELAPSED_EXT);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); cpu.push(performance.now() - t0);
    let ok = false; for (let k = 0; k < 50 && !ok; k++) { ok = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); if (!ok) await new Promise((res) => setTimeout(res, 2)); }
    if (ok && !gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  }
  gpu.sort((a, b) => a - b); cpu.sort((a, b) => a - b);
  return JSON.stringify({ gpu: gpu[gpu.length >> 1] ?? -1, gpuMin: gpu[0] ?? -1, cpu: cpu[cpu.length >> 1] }); })()`;
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
for (const [v, [x, z, et, ka, ki]] of Object.entries(N)) {
  await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = ${et}; k.kaTavoite = k.kallistus = ${ka}; k.kiTavoite = k.kierto = ${ki}; return 1; })()`);
  await sleep(3000);
  const t = { A: { gpu: [], min: [], cpu: [] }, B: { gpu: [], min: [], cpu: [] } };
  for (let k = 0; k < K; k++) for (const tila of k % 2 ? ['B', 'A'] : ['A', 'B']) {
    await b.arvo(`(() => { window.__vaihda(${tila === 'B'}); const P = window.PELTOSAARI; P.renderer.compile(P.scene, P.kamera); return 1; })()`);
    await sleep(300);
    const o = JSON.parse(await b.arvo(MITTAA)); t[tila].gpu.push(o.gpu); t[tila].min.push(o.gpuMin); t[tila].cpu.push(o.cpu);
  }
  const d = t.A.gpu.map((g, i) => g - t.B.gpu[i]), dm = t.A.min.map((g, i) => g - t.B.min[i]);
  console.log(v.padEnd(9), 'GPU mediaani pois', med(t.B.gpu).toFixed(2), '-> paalla', med(t.A.gpu).toFixed(2), 'ms | parien ero mediaani', med(d).toFixed(2), 'ms | purskeminimien parierot mediaani', med(dm).toFixed(2), 'ms (pois', med(t.B.min).toFixed(2), '-> paalla', med(t.A.min).toFixed(2), ') | paras pois', Math.min(...t.B.min).toFixed(2), '-> paalla', Math.min(...t.A.min).toFixed(2), '| seinakello', med(t.B.cpu).toFixed(1), '->', med(t.A.cpu).toFixed(1));
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 3)));
b.sulje(); process.exit(0);
