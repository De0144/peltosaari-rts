import { avaa, sleep } from './cdp_lib.mjs';
const OUT = process.argv[2];
const variantit = [
  { nimi: 'paiva', aika: 'paiva', saa: 'pouta', kuvat: [75, 135, 195] },
  { nimi: 'yo_sade', aika: 'yo', saa: 'sade', kuvat: [80, 150] },
];
const KOHDE = `(() => {
  const P = window.PELTOSAARI.peli;
  const el = P.sotilaat.filter((s) => s.hp > 0);
  const a = el.filter((s) => s.puoli === 0), e = el.filter((s) => s.puoli === 1);
  if (!a.length || !e.length) return null;
  let best = null;
  for (const s of a) for (const t of e) { const d = Math.hypot(s.x - t.x, s.z - t.z); if (!best || d < best.d) best = { d, x: (s.x + t.x) / 2, z: (s.z + t.z) / 2 }; }
  return JSON.stringify(best);
})()`;
for (const v of variantit) {
  const b = await avaa();
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
  await sleep(3500);
  if (v.nimi === 'paiva') await b.kuva(`${OUT}/rts_esimaku_0_aloitusruutu.jpg`);
  await b.arvo(`document.querySelector('#aloitus [data-aika="${v.aika}"]')?.click()`);
  await b.arvo(`document.querySelector('#aloitus [data-saa="${v.saa}"]')?.click()`);
  await sleep(1500);
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`);
  await sleep(1000);
  await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 'bot'; })()`);
  const t0 = Date.now();
  let n = 0;
  for (const t of v.kuvat) {
    while ((Date.now() - t0) / 1000 < t) {
      await sleep(4000);
      const h = await b.arvo(KOHDE);
      if (h && h.startsWith('{')) { const { x, z } = JSON.parse(h); await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${x}, 0, ${z}); k.etTavoite = 95; k.kaTavoite = 0.9; })()`); }
    }
    await sleep(1500);
    n++;
    await b.kuva(`${OUT}/rts_esimaku_${v.nimi}_${n}.jpg`);
    console.log('kuva', v.nimi, n, 'kello', await b.arvo(`document.getElementById('kello')?.textContent`), 'sotilaita', await b.arvo(`window.PELTOSAARI.peli.sotilaat.filter(s => s.hp > 0).length`));
  }
  console.log('virheet', v.nimi, b.virheet.slice(0, 3));
  b.sulje();
}
process.exit(0);
