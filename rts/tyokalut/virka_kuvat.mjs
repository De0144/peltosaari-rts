// Poliisit, palomiehet ja ensihoitajat lähikuvina (mykistetty headless): node rts/tyokalut/virka_kuvat.mjs <tag>
// Kutsuu saarron ja palokunnan (talo R38:n lähellä), ajaa peliä kunnes palokunta sammuttaa -> renders/palaute/virka_<tag>_*.jpg
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'x';
const OUT = new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
console.log(await b.arvo(`(() => { const P = window.PELTOSAARI; P.virka.saarto(); const t = P.kartta.talot.get('${process.env.TALO || 'R38'}'); P.virka.palokunta(t); document.querySelector('button[data-nopeus="3"]')?.click(); return 'ok ' + !!P.virka.apu; })()`));
for (let i = 0; i < 120; i++) { await sleep(1000); if (await b.arvo(`window.PELTOSAARI.virka.apu?.tila === 'sammuttaa'`)) break; }
await sleep(2000);
await b.arvo(`(() => { const P = window.PELTOSAARI; P.hud.nopeus = 0; for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
const kamera = async (nimi, x, z, et, ka, ki) => { await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = ${et}; k.kaTavoite = k.kallistus = ${ka}; k.kiTavoite = k.kierto = ${ki}; return 1; })()`); await sleep(1800); await b.kuva(`${OUT}/virka_${TAG}_${nimi}.jpg`); };
const A = JSON.parse(await b.arvo(`JSON.stringify((() => { const V = window.PELTOSAARI.virka, a = V.apu; return { tila: a?.tila, x: a?.auto.x, z: a?.auto.z, k: V.konstaapelit.map((k) => [k.x, k.z]).slice(0, 2) }; })())`));
console.log(JSON.stringify(A));
if (A.x !== undefined) { await kamera('palo', A.x, A.z, 13, 0.45, 0.8); await kamera('palo2', A.x, A.z, 11, 0.35, -2.2); }
if (A.k.length) { await kamera('poliisi', A.k[0][0], A.k[0][1], 7, 0.35, 0.7); }
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
