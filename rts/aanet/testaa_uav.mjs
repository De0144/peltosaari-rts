// UAV console sounds (muted headless): node rts/aanet/testaa_uav.mjs – lock beeps and the Hellfire release
// play in the drone view (return 1) and step aside elsewhere (return 0, so drooni.js falls back to ohjus_laukaisu).
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
const js = (s) => b.arvo(`(async () => { const a = window.PELTOSAARI.peli.aani; a.herata?.(); await a.ctx.resume?.(); ${s} })()`);
const r = await js(`const ulos = a.isku('hellfire_laukaisu', null, null, { lento: 4.2, laser: true });
  document.body.classList.add('droonissa');
  const lukko = a.isku('uav_lukko', null, null, { paalla: true, mies: true }), irti = a.isku('uav_lukko', null, null, { paalla: false });
  const hf = a.isku('hellfire_laukaisu', null, null, { lento: 4.2, laser: true });
  await new Promise((f) => setTimeout(f, 1500)); document.body.classList.remove('droonissa');
  return JSON.stringify({ ulos, lukko, irti, hf });`);
console.log(r, 'virheet', b.virheet);
const ok = JSON.parse(r); console.log(ok.ulos === 0 && ok.lukko && ok.irti && ok.hf ? 'OK' : 'VIRHE');
b.sulje();
