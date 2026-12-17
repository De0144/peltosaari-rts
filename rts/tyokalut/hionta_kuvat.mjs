// Hionta-session kuvat ja ruutuaika (mykistetty headless): node rts/tyokalut/hionta_kuvat.mjs <tag> [mittaa 1/0] [nakymat pilkuilla]; YO=yo vaihtaa yöhön
// -> renders/palaute/hionta_<tag>_<nakyma>.jpg (yleis, katu, r41, r41ita, r51, puut, autot, kortteli, reuna, piha, metsa, kantti, metsa2)
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'ennen', MITTAA = process.argv[3] !== '0';
const VAIN = process.argv[4] ? process.argv[4].split(',') : null;
const OUT = process.env.OUT || new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
await b.arvo(`(() => { const P = window.PELTOSAARI; P.hud.nopeus = 0; return 1; })()`);
if (process.env.YO) { await b.arvo(`window.PELTOSAARI.asetaAika('${process.env.YO}')`); await b.arvo(`window.PELTOSAARI.hud.nopeus = 1`); }
const talo = async (id) => JSON.parse(await b.arvo(`JSON.stringify((({x,z,korkeus,bbox}) => ({x,z,korkeus,bbox}))(window.PELTOSAARI.kartta.talot.get('${id}')))`));
const r41 = await talo('R41'), r51 = await talo('R51'), r38 = await talo('R38');
console.log('R41', JSON.stringify(r41), 'R51', JSON.stringify(r51), 'tilasto', await b.arvo('JSON.stringify(window.PELTOSAARI.kartta.tilasto)'));
// kierto: camera sits at kohde + (sin, cos)*et ; kierto PI/2 = camera east of target
const auto = JSON.parse(await b.arvo(`(() => { const a = window.PELTOSAARI.kartta.tuhottavat.filter(e => e.laji === 'auto'); let best = null, bn = -1; for (const e of a.slice(0, 400)) { const n = a.filter(q => Math.hypot(q.x - e.x, q.z - e.z) < 12).length; if (n > bn) { bn = n; best = e; } } return JSON.stringify({ x: best.x, z: best.z }); })()`));
const N = [
  ['yleis', { x: r41.x, z: r41.z, et: 330, ka: 0.8, ki: Math.PI / 2 }],
  ['katu', { x: r38.x - 30, z: r38.z + 12, et: 60, ka: 0.16, ki: -Math.PI / 2 }],
  ['r41', { x: r41.x, z: r41.z, y: 12, et: 75, ka: 0.32, ki: -Math.PI / 2 }],
  ['r41ita', { x: r41.x, z: r41.z, et: 80, ka: 0.4, ki: Math.PI / 2 - 0.5 }],
  ['r51', { x: r51.x, z: r51.z, et: 80, ka: 0.4, ki: Math.PI / 2 }],
  ['puut', { x: 250, z: -60, et: 55, ka: 0.3, ki: 0.6 }],
  ['autot', { x: auto.x, z: auto.z, et: 17, ka: 0.42, ki: 2.2 }],
  ['kortteli', { x: 330, z: -100, et: 150, ka: 0.6, ki: 1.0 }],
  ['reuna', { x: 262, z: -52, et: 75, ka: 0.7, ki: 0.6 }],
  ['piha', { x: 250, z: -60, et: 26, ka: 1.0, ki: 0.6 }],
  ['metsa', { x: 700, z: 40, et: 150, ka: 0.22, ki: -Math.PI / 2 }],
  ['kantti', { x: auto.x + 16, z: auto.z, et: 30, ka: 0.8, ki: 2.2 }],
  ['metsa2', { x: r41.x, z: r41.z, et: 420, ka: 0.3, ki: -2.2 }],
];
// URL=http://localhost:8791/rts/ shoots another copy (e.g. the committed version for before shots); OMA="nimi:x,z,et,ka,ki;nimi2:..." adds free views
for (const o of (process.env.OMA || '').split(';').filter(Boolean)) { const [nimi, l] = o.split(':'); const [x, z, et, ka, ki] = l.split(',').map(Number); N.push([nimi, { x, z, et, ka, ki }]); }
for (const [nimi, v] of N) {
  if (VAIN && !VAIN.includes(nimi)) continue;
  await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${v.x}, 0, ${v.z}); k.etTavoite = k.etaisyys = ${v.et}; k.kaTavoite = k.kallistus = ${v.ka}; k.kiTavoite = k.kierto = ${v.ki}; return 1; })()`);
  await sleep(2500);
  await b.arvo(`(() => { for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
  await b.kuva(`${OUT}/hionta_${TAG}_${nimi}.jpg`);
  if (MITTAA && ['yleis', 'katu', 'kortteli'].includes(nimi)) {
    const t = await b.arvo(`(async () => { const P = window.PELTOSAARI, gl = P.renderer.getContext(), info = P.renderer.info; info.autoReset = false; info.reset();
      let n = 0, kutsut = 0, kolmiot = 0; const valit = []; let e = performance.now(); const t0 = e;
      await new Promise((r) => { const f = (nyt) => { gl.finish(); valit.push(nyt - e); e = nyt; n++; kutsut += info.render.calls; kolmiot += info.render.triangles; info.reset(); if (nyt - t0 < 5000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
      info.autoReset = true; valit.sort((a, b) => a - b);
      return 'ruutu ka ' + ((performance.now() - t0) / n).toFixed(1) + ' ms, mediaani ' + valit[n >> 1].toFixed(1) + ' ms, kutsuja ' + Math.round(kutsut / n) + ', kolmioita ' + Math.round(kolmiot / n / 1000) + ' k, laatu ' + P.laatu.taso; })()`);
    console.log(nimi, t);
  }
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
