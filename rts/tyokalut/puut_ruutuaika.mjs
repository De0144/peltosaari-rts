// Frame time of two copies of the game side by side (tight render loop, no post-processing): both pages stay open and
// are measured in turns, burst by burst, so load from other processes hits both alike.
//   node rts/tyokalut/puut_ruutuaika.mjs [bursts per view]
// VANHA=http://localhost:8793/rts/ (copy with the old files), UUSI=http://localhost:8770/rts/. Prints median and best ms.
import { avaa, sleep } from './cdp_lib.mjs';
const PURSKEET = +(process.argv[2] || 8);
const URLT = { vanha: process.env.VANHA || 'http://localhost:8793/rts/', uusi: process.env.UUSI || 'http://localhost:8770/rts/' };
const N = { yleis: [60, -14, 330, 0.8, Math.PI / 2], puisto: [250, -60, 30, 0.55, 0.6], kaukometsa: [60, -14, 420, 0.3, -2.2], silma: [246, -52, 9, 0.05, 2.6] };
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, +(process.env.RAJA || 330) * 1000);   // never hang
const sivut = {};
for (const [nimi, url] of Object.entries(URLT)) {
  const b = sivut[nimi] = await avaa({ w: 1600, h: 900 });
  await b.send('Page.navigate', { url });
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI').catch(() => false)) break; }
  await sleep(3000);
  for (let i = 0; i < 30; i++) {   // under load the start screen can take a while: click until it is gone
    await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
    if (await b.arvo(`document.getElementById('aloitus').hidden && !window.PELTOSAARI.elokuva.paalla`)) break;
  }
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
  await b.arvo(`(() => { window.PELTOSAARI.hud.nopeus = 0; return 1; })()`);
}
const MITTAA = `(() => { const P = window.PELTOSAARI, r = P.renderer, gl = r.getContext(), px = new Uint8Array(4), ts = [];
  r.info.autoReset = false;
  for (let i = 0; i < 24; i++) { r.info.reset(); const t0 = performance.now(); r.render(P.scene, P.kamera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t0); }
  const kolmiot = Math.round(r.info.render.triangles / 1000), kutsut = r.info.render.calls; r.info.autoReset = true;
  ts.splice(0, 4); ts.sort((a, b) => a - b); return JSON.stringify({ ms: ts[10], kolmiot, kutsut }); })()`;
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
for (const [v, [x, z, et, ka, ki]] of Object.entries(N)) {
  for (const b of Object.values(sivut)) await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = ${et}; k.kaTavoite = k.kallistus = ${ka}; k.kiTavoite = k.kierto = ${ki}; return 1; })()`);
  await sleep(3000);
  const t = { vanha: [], uusi: [] }, tiedot = {};
  for (let k = 0; k < PURSKEET; k++) for (const nimi of k % 2 ? ['uusi', 'vanha'] : ['vanha', 'uusi']) {
    const o = JSON.parse(await sivut[nimi].arvo(MITTAA)); t[nimi].push(o.ms); tiedot[nimi] = o;
  }
  console.log(v.padEnd(11), 'mediaani', med(t.vanha).toFixed(1), '->', med(t.uusi).toFixed(1), 'ms | paras', Math.min(...t.vanha).toFixed(1), '->', Math.min(...t.uusi).toFixed(1),
    'ms | kolmiot', tiedot.vanha.kolmiot, '->', tiedot.uusi.kolmiot, 'k | kutsut', tiedot.vanha.kutsut, '->', tiedot.uusi.kutsut);
}
for (const b of Object.values(sivut)) { console.log('virheet', JSON.stringify(b.virheet.slice(0, 3))); b.sulje(); }
process.exit(0);
