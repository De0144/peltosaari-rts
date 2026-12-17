// Burning windows are heard (muted headless): node rts/aanet/testaa_ikkunapalo.mjs – a house fire with windows catching
// one by one: each new window bursts its pane and puffs, the windows crackle, and the house's roar grows with them.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(3000);
const r = await b.arvo(`(async () => { const P = window.PELTOSAARI, a = P.peli.aani, ef = P.ef; a.herata?.(); await a.ctx.resume?.();
  const k = a.korva, x = k.x + 20, z = k.z; window._soi = {}; const o = a.soita.bind(a); a.soita = (n, ...r) => { const v = o(n, ...r); if (v) window._soi[n] = (window._soi[n] || 0) + 1; return v; };
  const palo = ef.lahde({ laji: 'palo', x, y: 3, z, sade: 2, teho: 0.8, kesto: 999, luonne: 'roihu' });
  const koko = () => +(a._palonKoko(palo) + a._ikkunatLahella(palo)).toFixed(2);
  await new Promise((f) => setTimeout(f, 1500)); const k0 = koko();
  for (let i = 0; i < 5; i++) { ef.lahde({ laji: 'ikkunapalo', x: x + i * 3 - 6, y: 6, z: z + 5, nx: 0, nz: 1, teho: 0.9 }); await new Promise((f) => setTimeout(f, 1200)); }
  await new Promise((f) => setTimeout(f, 6000)); const k1 = koko();
  return JSON.stringify({ koko_ennen_ikkunoita: k0, koko_5_ikkunaa: k1, soi: window._soi }); })()`);
console.log(r, 'virheet', b.virheet);
const t = JSON.parse(r), ok = t.koko_5_ikkunaa > t.koko_ennen_ikkunoita + 0.5 && t.soi.lasi >= 3 && t.soi.palo_leimahdus >= 3 && (t.soi.palo_poksahdus || 0) > 0 && !b.virheet.length;
console.log(ok ? 'OK' : 'VIRHE'); b.sulje(); process.exit(ok ? 0 : 1);
