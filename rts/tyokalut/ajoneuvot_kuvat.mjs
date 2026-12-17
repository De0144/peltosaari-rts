// Virka-ajoneuvojen ja panssarivaunun lähikuvat (mykistetty headless): node rts/tyokalut/ajoneuvot_kuvat.mjs <tag>
// -> renders/palaute/ajoneuvot_<tag>_<nakyma>.jpg. URL=… kuvaa toisen kopion.
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'ennen';
const OUT = process.env.OUT || new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
const p = JSON.parse(await b.arvo(`(async () => { try {
  const P = window.PELTOSAARI, peli = P.peli; const A = await import('/rts/src/ajoneuvot.js'); const { RYHMAT } = await import('/rts/src/saannot.js');
  P.hud.nopeus = 0; peli.nakyvissa = () => true;
  const k = peli.puolet[0].kokoon; let best = null, bd = -1;
  for (let i = 0; i < 400; i++) { const x = k.x + (Math.random() - 0.5) * 120, z = k.z + (Math.random() - 0.5) * 120; if (!P.navi.kulkee(x, z)) continue; const e = P.navi.esteelle(x, z); if (e > bd) { bd = e; best = { x, z }; } }
  const X = best.x, Z = best.z;
  ['poliisi', 'ambulanssi', 'paloauto'].forEach((t, i) => { const r = A.reitti([[X - 9 + i * 5, Z - 6], [X - 9 + i * 5, Z + 6]]); const a = new A.Ajoneuvo(P.scene, t, r, { vx: 6 }); a.paivita(0, false); });
  const v = peli.synny(0, RYHMAT.find((r) => r.vaunu || r.id === 'vaunu'));
  if (v.vaunu) { peli.pysayta(v.vaunu); v.vaunu.x = X + 9; v.vaunu.z = Z; v.vaunu.suunta = 0.6; }
  return JSON.stringify({ X, Z });
} catch (e) { return JSON.stringify({ virhe: String(e.stack || e) }); } })()`));
if (p.virhe) { console.log(p.virhe); process.exit(1); }
const N = [['autot', { x: p.X - 4, z: p.Z, et: 16, ka: 0.42, ki: 0.9 }], ['autot2', { x: p.X - 4, z: p.Z, et: 14, ka: 0.3, ki: -2.3 }], ['vaunu', { x: p.X + 9, z: p.Z, et: 13, ka: 0.45, ki: 1.2 }]];
for (const [nimi, v] of N) {
  await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${v.x}, 0, ${v.z}); k.etTavoite = k.etaisyys = ${v.et}; k.kaTavoite = k.kallistus = ${v.ka}; k.kiTavoite = k.kierto = ${v.ki}; for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
  await sleep(1800);
  await b.kuva(`${OUT}/ajoneuvot_${TAG}_${nimi}.jpg`);
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
