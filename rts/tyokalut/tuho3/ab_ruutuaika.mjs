// Tuhon A/B-ruutuaika: kaksi pelikopiota rinnakkain SAMASSA tuhotilanteessa, tauotettuna. Mitataan KOKO piirtoketju
// niin kuin main.js piirtää ruudun (jalki.piirra: N8AO + läpinäkyvien kohde + bloom + jälkikäsittely), vuorotellen purske
// kerrallaan, jotta muiden prosessien kuorma osuu kumpaankin. (puut_ruutuaika.mjs mittaa vain scene-renderöinnin ilman
// jälkikäsittelyä, joten se ei näe jalki.js:n muutoksia.)
// Sama tilanne molemmille: R40:een ammutaan samat kolme reikää, sitten hiukkasaltaat tyhjennetään ja täytetään samalla
// siemenellä (savupatsas, pölypilvi, 3D-pallot, liekit, kraatterit) ja kaksi paloa reikiin. Pelin oma satunnaisuus kuluu
// ruutuajoituksen mukaan, joten ilman tätä sivujen hiukkasmäärät erosivat jopa kaksinkertaisesti.
//   VANHA=http://localhost:8805/vanha/rts/ UUSI=http://localhost:8805/uusi/rts/ node rts/tyokalut/tuho3/ab_ruutuaika.mjs [purskeet=8]
import { avaa, sleep } from '../cdp_lib.mjs';
const PURSKEET = +(process.argv[2] || 8);
const URLT = { vanha: process.env.VANHA || 'http://localhost:8805/vanha/rts/', uusi: process.env.UUSI || 'http://localhost:8770/rts/' };
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, +(process.env.RAJA || 420) * 1000);
const REIAT = `(() => { const P = window.PELTOSAARI, t = P.kartta.talot.get('R40');
  t._vaihe = t.vaiheet.length; t.hp = t.hpMax * 0.7;
  for (const [z, y] of [[-60, 4], [-50, 7], [-44, 10]]) { const o = P.kartta.osuma(90, y, z, 60, y, z, null, true); if (o && o.talo === t) P.peli._rajahda('kranaatti', o.piste.x, o.piste.y, o.piste.z, 0, t, o.normaali); }
  t._vaihe = t.vaiheet.length; return t.reiat.length; })()`;
const TAYTA = `(() => { const P = window.PELTOSAARI, ef = P.ef, t = P.kartta.talot.get('R40');
  P.hud.nopeus = 0;
  let s = 12345; const R = () => { s = (s + 0x6D2B79F5) >>> 0; let q = s; q = Math.imul(q ^ (q >>> 15), q | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  for (const p of [ef.savu, ef.tuli, ef.liekit, ef.pilvet]) p.n = 0;
  ef.tulimassa.o.length = 0; ef.lennot.length = 0; ef.romut.length = 0; ef.jaljet.length = 0;
  for (const q of t.palot) q.poistettu = true; t.palot.length = 0; ef.lahteet.length = 0;
  const reiat = t.reiat.slice(0, 2);
  for (const h of reiat) t.palot.push(ef.lahde({ laji: 'palo', x: h.x + 0.7, y: h.y, z: h.z, sade: 2.2, teho: 0.9, luonne: 'roihu' }));
  const ika = (p, a, b) => { for (let i = 0; i < p.n; i++) p.ika[i] = p.elin[i] * (a + (b - a) * R()); };
  for (let i = 0; i < 700; i++) { const h = reiat[i % reiat.length], y = h.y + R() * 60;   // smoke column over the fires
    ef.savu.lisaa({ x: h.x + (R() - 0.5) * (4 + y * 0.3) + y * 0.3, y, z: h.z + (R() - 0.5) * (4 + y * 0.3), elin: 20, k0: 2 + y * 0.12, k1: 8 + y * 0.2, a: 0.45, hav: 0.5, c0: [0.07, 0.065, 0.06], c1: [0.3, 0.29, 0.28], katto: 60, kierto: R() * 6.28 }); }
  for (let i = 0; i < 500; i++) ef.savu.lisaa({ x: 100 + R() * 50, y: R() * 8, z: -40 + R() * 22, elin: 12, k0: 3, k1: 7, a: 0.4, hav: 0.45, c0: [0.2, 0.17, 0.14], c1: [0.24, 0.21, 0.18], maa: true, kierto: R() * 6.28 });   // dust over the lawn
  ika(ef.savu, 0.15, 0.7);
  for (let i = 0; i < 40; i++) ef.pilvet.lisaa({ x: 100 + R() * 50, y: 1 + R() * 6, z: -40 + R() * 22, elin: 12, k0: 2, k1: 5, a: 0.6, hav: 0.5, litea: 0.8, c0: [0.25, 0.22, 0.18], c1: [0.26, 0.24, 0.215], maa: true });
  ika(ef.pilvet, 0.2, 0.6);
  for (let i = 0; i < 120; i++) { const h = reiat[i % reiat.length]; ef.tulimassa.lisaa({ x: h.x + 1 + R(), y: h.y + R() * 6, z: h.z + (R() - 0.5) * 3, vy: 2, elin: 1, k0: 1.5 + R() * 2, k1: 3 + R() * 2, kuumuus: 0.8, liekki: 0.9, savy: 0 }); }
  for (const o of ef.tulimassa.o) o.ika = o.elin * (0.1 + 0.6 * R());
  for (let i = 0; i < 80; i++) { const h = reiat[i % reiat.length]; ef.liekit.lisaa({ x: h.x + 1 + R(), y: h.y + R() * 4, z: h.z + (R() - 0.5) * 3, elin: 0.8, k0: 2.5, k1: 1, a: 0.5, hav: 0.3, c0: [1, 0.7, 0.3], c1: [0.8, 0.2, 0.03] }); }
  ika(ef.liekit, 0.15, 0.6);
  for (let i = 0; i < 9; i++) ef.rajahdys(100 + (i % 5) * 9, 0.2, -32 + (i % 2) * 7, i < 5 ? 'raketti' : 'kranaatti');   // craters on the lawn (their particles are cleared below)
  for (const p of [ef.savu, ef.tuli]) {}
  return JSON.stringify({ savu: ef.savu.n, pilvet: ef.pilvet.n, massa: ef.tulimassa.o.length, liekit: ef.liekit.n, reiat: t.reiat.length }); })()`;
// the blasts above (for their decals) also emitted random particles: drop everything past the seeded ones
const SIIVOA = `(() => { const ef = window.PELTOSAARI.ef; ef.savu.n = 1200; ef.pilvet.n = 40; ef.tuli.n = 0; ef.liekit.n = 80; ef.tulimassa.o.length = 120; ef.lennot.length = 0; ef.romut.length = 0; ef.kuoret.forEach((k) => { k.t = k.kesto; k.m.visible = false; }); ef.renkaat.forEach((r) => { r.t = r.kesto; r.m.visible = false; }); ef.aallot.length = 0; ef.salamat.length = 0; ef.valot.forEach((w) => { w.t = 0; w.l.intensity = 0; }); ef.tarisee = 0; return 1; })()`;
const sivut = {};
for (const [nimi, url] of Object.entries(URLT)) {
  const b = sivut[nimi] = await avaa({ w: 1600, h: 900 });
  await b.send('Page.navigate', { url });
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI').catch(() => false)) break; }
  await sleep(2500);
  await b.arvo(`document.querySelector('#b-hiekka')?.click()`); await sleep(1500);
  await b.arvo(`(() => { const P = window.PELTOSAARI; P.asetaAika('paiva'); P.laatu.valitse('taysi'); P.laatu.tapa = 'mittaus'; for (const e of document.body.children) if (e.tagName !== 'CANVAS') e.style.visibility = 'hidden'; return 1; })()`);
  console.log(nimi, 'reikiä', await b.arvo(REIAT));
}
await sleep(1500);
for (const [nimi, b] of Object.entries(sivut)) { console.log(nimi, await b.arvo(TAYTA)); await b.arvo(SIIVOA); }
// GPU time of each frame (EXT_disjoint_timer_query_webgl2): CPU wall time under six other agents' load swung by +-15 ms,
// the GPU's own time for the same commands is far steadier. Results become readable only in a later task: LUE reads them.
const MITTAA = `(() => { const P = window.PELTOSAARI, r = P.renderer, gl = r.getContext(), px = new Uint8Array(4), ts = [], j = P.hud.jalki;
  const e = gl.getExtension('EXT_disjoint_timer_query_webgl2'); window.__q = [];
  gl.getParameter(e.GPU_DISJOINT_EXT);
  for (let i = 0; i < 20; i++) {
    const q = i >= 4 && e ? gl.createQuery() : null; if (q) gl.beginQuery(e.TIME_ELAPSED_EXT, q);
    const t0 = performance.now(); j.piirra(P.scene, P.kamera, performance.now() / 1000, P.ef);
    if (q) { gl.endQuery(e.TIME_ELAPSED_EXT); window.__q.push(q); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t0); }
  ts.splice(0, 4); ts.sort((a, b) => a - b);
  return JSON.stringify({ ms: ts[8], savu: P.ef.savu.n, pilvet: P.ef.pilvet.n, massa: P.ef.tulimassa.o.length }); })()`;
const LUE = `(() => { const gl = window.PELTOSAARI.renderer.getContext(), e = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (gl.getParameter(e.GPU_DISJOINT_EXT)) return -1;
  const a = []; for (const q of window.__q) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) a.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
  a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : -2; })()`;
const NAKYMAT = { rts170: [85, -45, 170, 0.95, 'paiva'], rts90: [80, -50, 90, 0.75, 'paiva'], lahi: [68, -52, 45, 0.45, 'paiva'], yo170: [85, -45, 170, 0.95, 'yo'], yo_lahi: [68, -52, 45, 0.45, 'yo'] };
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const tulos = {};
for (const [v, [x, z, et, ka, aika]] of Object.entries(NAKYMAT)) {
  for (const b of Object.values(sivut)) await b.arvo(`(() => { const P = window.PELTOSAARI, k = P.rtsk; P.asetaAika('${aika}'); k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = ${et}; k.kaTavoite = k.kallistus = ${ka}; k.kiTavoite = k.kierto = 0; return 1; })()`);
  await sleep(2500);
  const t = { vanha: [], uusi: [] }, g = { vanha: [], uusi: [] }, tiedot = {};
  for (let k = 0; k < PURSKEET; k++) for (const nimi of k % 2 ? ['uusi', 'vanha'] : ['vanha', 'uusi']) {
    const o = JSON.parse(await sivut[nimi].arvo(MITTAA)); t[nimi].push(o.ms); tiedot[nimi] = o;
    await sleep(150); const gm = await sivut[nimi].arvo(LUE); if (gm > 0) g[nimi].push(gm);
  }
  tulos[v] = { t, g };
  console.log(v.padEnd(8), 'GPU mediaani', med(g.vanha).toFixed(2), '->', med(g.uusi).toFixed(2), 'ms (paras', Math.min(...g.vanha).toFixed(2), '->', Math.min(...g.uusi).toFixed(2), ', n', g.vanha.length, g.uusi.length,
    ') | seinäkello', med(t.vanha).toFixed(1), '->', med(t.uusi).toFixed(1), 'ms | savu', tiedot.vanha.savu, '/', tiedot.uusi.savu, 'massa', tiedot.vanha.massa, '/', tiedot.uusi.massa);
}
if (process.env.KUVAT) for (const [n, b] of Object.entries(sivut)) await b.kuva(`${process.env.KUVAT}/ab_${n}.jpg`);
for (const [n, b] of Object.entries(sivut)) { console.log('virheet', n, JSON.stringify(b.virheet.slice(0, 3))); b.sulje(); }
process.exit(0);
