// Hahmot oikeassa taistelussa (mykistetty headless, botti pelaa 3x nopeudella): node rts/tyokalut/hahmot_taistelu.mjs <tag> [sekunnit pilkuilla]
// Kuvaa lähimmän kontaktin läheltä (et 20) annetuilla hetkillä ja mittaa ruutuajan (rAF 4 s) -> renders/palaute/hahmot_taistelu_<tag>_<n>.jpg
import { avaa, sleep } from './cdp_lib.mjs';
const TAG = process.argv[2] || 'x', HETKET = (process.argv[3] || '70,120').split(',').map(Number);
const OUT = new URL('../../renders/palaute', import.meta.url).pathname.replace(/%20/g, ' ');
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
const KOHDE = `(() => { const P = window.PELTOSAARI.peli, el = P.sotilaat.filter((s) => s.hp > 0 && !s.talo);
  const pis = (s) => (P.aika - (s._ampui ?? -99) < 2 ? 3 : 0) + (s.liikkuu ? 1 : 0) + el.filter((u) => Math.hypot(u.x - s.x, u.z - s.z) < 8).length * 0.3;
  let best = null, bp = -1; for (const s of el) { const p = pis(s); if (p > bp) { bp = p; best = s; } }
  return best ? JSON.stringify({ x: best.x, z: best.z, p: bp }) : '' })()`;
const t0 = Date.now(); let n = 0;
for (const t of HETKET) {
  while ((Date.now() - t0) / 1000 < t) await sleep(1000);
  const h = await b.arvo(KOHDE);
  if (h) { const { x, z } = JSON.parse(h); await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = k.etaisyys = 16; k.kaTavoite = k.kallistus = 0.6; return 1; })()`); }
  await sleep(1200);
  await b.arvo(`(() => { for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } return 1; })()`);
  await b.kuva(`${OUT}/hahmot_taistelu_${TAG}_${++n}.jpg`);
  const ft = await b.arvo(`new Promise((r) => { const v = []; let e = performance.now(); const t0 = e; const f = (nyt) => { v.push(nyt - e); e = nyt; if (nyt - t0 < 4000) requestAnimationFrame(f); else { v.sort((a, b) => a - b); r(v[v.length >> 1].toFixed(1) + ' ms mediaani, ' + v.length + ' ruutua'); } }; requestAnimationFrame(f); })`);
  console.log('hetki', t, 's', h, 'ruutu', ft, 'eläviä', await b.arvo(`window.PELTOSAARI.peli.sotilaat.filter(s => s.hp > 0).length`));
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
b.sulje(); process.exit(0);
