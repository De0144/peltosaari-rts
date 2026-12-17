// Tree session shots (muted headless): node rts/tyokalut/puut_kuvat.mjs <tag> [views,comma] ; YO=yo for night, JS="..." runs in the page before the shots,
// URL=... shoots another copy. -> renders/palaute/puut_<tag>_<view>.jpg
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'x', VAIN = process.argv[3] ? process.argv[3].split(',') : null;
const OUT = process.env.OUT || new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, +(process.env.RAJA || 280) * 1000);   // never hang
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 120; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI').catch(() => false)) break; }
await sleep(3000);
for (let i = 0; i < 30; i++) {   // under load the start screen can take a while: click until it is gone
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
  if (await b.arvo(`document.getElementById('aloitus').hidden && !window.PELTOSAARI.elokuva.paalla`)) break;
}
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
await b.arvo(`(() => { window.PELTOSAARI.hud.nopeus = 0; return 1; })()`);
if (process.env.YO) { await b.arvo(`window.PELTOSAARI.asetaAika('${process.env.YO}')`); }
if (process.env.JS) console.log('JS ->', await b.arvo(process.env.JS));
// x, z, distance, tilt, rotation (camera sits at target + (sin, cos) * distance)
const N = {
  silma: [268, -84, 10, 0.06, 0.9],      // eye level, spruce in a building's shadow
  silma2: [246, -52, 9, 0.05, 2.6],      // eye level under a broadleaf crown
  silma3: [262, -52, 14, 0.08, 4.2],     // eye level, pines
  lajit: [268, -84, 26, 0.3, 0.9],       // birch, spruce, broadleaf, small tree from above
  lahi4: [250, -60, 30, 0.55, 0.6],
  puut: [250, -60, 55, 0.3, 0.6],
  kauas2: [250, -60, 220, 0.45, 0.6],
  yleis: [60, -14, 330, 0.8, Math.PI / 2],
  metsa: [700, 40, 150, 0.22, -Math.PI / 2],
  metsa2: [60, -14, 420, 0.3, -2.2],
};
for (const o of (process.env.OMA || '').split(';').filter(Boolean)) { const [nimi, l] = o.split(':'); N[nimi] = l.split(',').map(Number); }
for (const [nimi, [x, z, et, ka, ki]] of Object.entries(N)) {
  if (VAIN && !VAIN.includes(nimi)) continue;
  await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = ${et}; k.kaTavoite = k.kallistus = ${ka}; k.kiTavoite = k.kierto = ${ki}; return 1; })()`);
  await sleep(2500);
  await b.arvo(`(() => { for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
  await b.kuva(`${OUT}/puut_${TAG}_${nimi}.jpg`);
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
