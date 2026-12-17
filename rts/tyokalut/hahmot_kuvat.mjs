// Hahmojen lähikuvat (mykistetty headless): node rts/tyokalut/hahmot_kuvat.mjs <tag> [nakymat pilkuilla]
// Pysäyttää pelin, asettaa testiryhmät avoimelle paikalle (seisoo tiheänä, juoksee, ampuu, kuolee) ja kuvaa ne läheltä
// ja RTS-etäisyydeltä; lisäksi siviilijoukko. -> renders/palaute/hahmot_<tag>_<nakyma>.jpg
// URL=http://localhost:8791/rts/ kuvaa toisen kopion (esim. HEAD ennen-kuviin). AIKA=0.4 = animaation hetki (s).
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'ennen';
const VAIN = process.argv[3] ? process.argv[3].split(',') : null;
const OUT = process.env.OUT || new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
if (process.env.YO) await b.arvo(`window.PELTOSAARI.asetaAika('${process.env.YO}')`);
await sleep(500);
const paikka = JSON.parse(await b.arvo(`(async () => {
  const P = window.PELTOSAARI, peli = P.peli; const { RYHMAT } = await import('/rts/src/saannot.js');
  P.hud.nopeus = 0;
  peli.nakyvissa = () => true;
  const k = peli.puolet[0].kokoon;
  // an open spot: the navigable point farthest from obstacles near the rally point
  let best = null, bd = -1;
  for (let i = 0; i < 400; i++) { const x = k.x + (Math.random() - 0.5) * 120, z = k.z + (Math.random() - 0.5) * 120; if (!P.navi.kulkee(x, z)) continue; const e = P.navi.esteelle(x, z); if (e > bd) { bd = e; best = { x, z }; } }
  const X = best.x, Z = best.z, y = 0;
  const hae = (id) => RYHMAT.find((r) => r.id === id);
  const uudet = (puoli, id) => { const r = peli.synny(puoli, hae(id)); for (const s of r.jasenet) { peli.pysayta(s); s.kasky = null; } return r.jasenet; };
  const aika = peli.aika;
  const aseta = (s, x, z, suunta, o = {}) => { s.x = X + x; s.z = Z + z; s.y = 0; s.suunta = suunta; s.liikkuu = false; s.juoksee = false; s.asento = 'seiso'; s.kohde = null; s.kohdeNakyy = false; Object.assign(s, o); };
  const vihu = uudet(1, 'kivaari');
  // A: dense standing squad (overlap test), around (0, 0)
  const a = [...uudet(0, 'kivaari'), ...uudet(0, 'kk')].slice(0, 9);
  a.forEach((s, i) => aseta(s, (i % 3 - 1) * 0.42 + Math.sin(i * 7) * 0.1, Math.floor(i / 3) * 0.42 - 0.4, 0.3 * Math.sin(i * 3)));
  // B: running squad at (+7, 0)
  uudet(0, 'kivaari').forEach((s, i) => aseta(s, 6 + (i % 3) * 1.1, (Math.floor(i / 3)) * 1.3 - 0.6, 0.9, { liikkuu: true, juoksee: true, vaihe: i * 1.7 }));
  // enemy squad 25 m north (red visors), also walking
  vihu.forEach((s, i) => aseta(s, -6 + i * 1.2, 9, Math.PI + 0.3, { liikkuu: i % 2 === 0, juoksee: false, vaihe: i * 2.1 }));
  // C: shooting squad at (-7, 0), aiming at the enemies; one prone, two kneeling
  uudet(0, 'kivaari').forEach((s, i) => aseta(s, -8 + (i % 3) * 1.2, -1 + Math.floor(i / 3) * 1.2, 0.2 - i * 0.1, { kohde: vihu[i % vihu.length], kohdeNakyy: true, _ampui: i % 2 ? aika - 0.03 : -9, asento: i === 0 ? 'maassa' : i < 3 ? 'kyykky' : 'seiso' }));
  // D: dead and dying at (0, -6)
  uudet(0, 'kivaari').forEach((s, i) => aseta(s, -2 + i * 1.3, -6 + (i % 2) * 1.1, i * 1.3, { tila: i < 3 ? 'kuollut' : 'kaatunut', kuoli: aika - 5, asento: 'maassa', _maahan: i === 4 ? aika - 0.22 : -9 }));
  uudet(1, 'kivaari').forEach((s, i) => aseta(s, 3 + i * 1.3, -7 + (i % 2) * 1.2, 2 - i * 1.1, { tila: 'kuollut', kuoli: aika - 5, asento: 'maassa' }));
  window._HX = X; window._HZ = Z;
  // the densest civilian crowd
  const ih = P.siviilit.ihmiset; let c = null, cn = -1;
  for (const h of ih.slice(0, 600)) { const n = ih.filter((q) => Math.hypot(q.x - h.x, q.z - h.z) < 8).length; if (n > cn) { cn = n; c = { x: h.x, z: h.z }; } }
  return JSON.stringify({ X, Z, este: bd, siviilit: c, cn });
})()`));
console.log(JSON.stringify(paikka));
const { X, Z } = paikka;
const N = [
  ['lahi', { x: X, z: Z - 1, et: 13, ka: 0.42, ki: 0.5 }],
  ['ampuu', { x: X - 7, z: Z, et: 8, ka: 0.38, ki: 0.4 }],
  ['juoksee', { x: X + 7, z: Z, et: 8, ka: 0.38, ki: 2.2 }],
  ['tiheä', { x: X, z: Z, et: 6, ka: 0.6, ki: 0.3 }],
  ['kuolleet', { x: X + 1, z: Z - 6.5, et: 9, ka: 0.6, ki: 0.2 }],
  ['maassa', { x: X - 8, z: Z - 0.5, et: 5, ka: 1.1, ki: 1.9 }],
  ['rts', { x: X, z: Z + 1, et: 38, ka: 0.85, ki: 0.5 }],
];
if (paikka.siviilit) N.push(['siviilit', { x: paikka.siviilit.x, z: paikka.siviilit.z, et: 14, ka: 0.45, ki: 0.9 }]);
for (const [nimi, v] of N) {
  if (VAIN && !VAIN.includes(nimi)) continue;
  await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${v.x}, 0, ${v.z}); k.etTavoite = k.etaisyys = ${v.et}; k.kaTavoite = k.kallistus = ${v.ka}; k.kiTavoite = k.kierto = ${v.ki}; return 1; })()`);
  await sleep(1800);
  await b.arvo(`(() => { for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
  await b.kuva(`${OUT}/hahmot_${TAG}_${nimi}.jpg`);
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
