// Frame time of the UAV thermal picture in two copies of the game side by side (rts-ilma, 23.12.): both pages enter
// the drone view and draw lampo.piirra in a tight loop, measured in turns burst by burst (load from other processes hits
// both alike), like puut_ruutuaika.mjs does for the command view.
//   VANHA=http://localhost:8809/rts/ UUSI=http://localhost:8770/rts/ node rts/tyokalut/ilma_uav_ab.mjs [bursts=8] [aika=yo]
import { avaa, sleep } from './cdp_lib.mjs';
const PURSKEET = +(process.argv[2] || 8), AIKA = process.argv[3] || 'yo';
const URLT = { vanha: process.env.VANHA || 'http://localhost:8809/rts/', uusi: process.env.UUSI || 'http://localhost:8770/rts/' };
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, +(process.env.RAJA || 330) * 1000);
const sivut = {};
for (const [nimi, url] of Object.entries(URLT)) {
  const b = sivut[nimi] = await avaa({ w: 1600, h: 900 });
  await b.send('Page.navigate', { url });
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.ilmatuki').catch(() => false)) break; }
  await sleep(3000);
  for (let i = 0; i < 30; i++) {
    await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
    if (await b.arvo(`document.getElementById('aloitus').hidden && !window.PELTOSAARI.elokuva.paalla`)) break;
  }
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
  await b.arvo(`(() => { const P = window.PELTOSAARI; P.asetaAika('${AIKA}'); P.peli.hiekka = true; P.komentaja.paivita = () => {}; P.peli.puolet[0].tarvikkeet = 5000;
    P.rtsk.katso(60, -14); P.ilmatuki.aloitaDrooni(); return 1; })()`);
}
await sleep(4000);
for (const b of Object.values(sivut)) await b.arvo(`(() => { window.PELTOSAARI.hud.nopeus = 0; return 1; })()`);
await sleep(1500);
const MITTAA = `(() => { const P = window.PELTOSAARI, r = P.renderer, gl = r.getContext(), px = new Uint8Array(4), ts = [], L = P.ilmatuki.lampo;
  r.info.autoReset = false;
  for (let i = 0; i < 24; i++) { r.info.reset(); const t0 = performance.now(); L.piirra(P.scene, P.kamera, P.peli.aika + i * 0.016, P.ef); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t0); }
  const kolmiot = Math.round(r.info.render.triangles / 1000), kutsut = r.info.render.calls; r.info.autoReset = true;
  ts.splice(0, 4); ts.sort((a, b) => a - b); return JSON.stringify({ ms: ts[10], kolmiot, kutsut, paalla: P.ilmatuki.drooni.paalla }); })()`;
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const t = { vanha: [], uusi: [] }, tiedot = {};
for (let k = 0; k < PURSKEET; k++) for (const nimi of k % 2 ? ['uusi', 'vanha'] : ['vanha', 'uusi']) {
  const o = JSON.parse(await sivut[nimi].arvo(MITTAA)); t[nimi].push(o.ms); tiedot[nimi] = o;
}
console.log(`UAV ${AIKA}`.padEnd(11), 'mediaani', med(t.vanha).toFixed(1), '->', med(t.uusi).toFixed(1), 'ms | paras', Math.min(...t.vanha).toFixed(1), '->', Math.min(...t.uusi).toFixed(1),
  'ms | kolmiot', tiedot.vanha.kolmiot, '->', tiedot.uusi.kolmiot, 'k | kutsut', tiedot.vanha.kutsut, '->', tiedot.uusi.kutsut, '| drooni', tiedot.vanha.paalla, tiedot.uusi.paalla);
for (const b of Object.values(sivut)) { console.log('virheet', JSON.stringify(b.virheet.slice(0, 3))); b.sulje(); }
process.exit(0);
