// Civilian death sounds actually play (muted headless): node rts/aanet/testaa_siviilit.mjs
// Wraps aani.soita, kills civilians with a blast and with stray bullets, and checks which sounds started.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
const js = (s) => b.arvo(`(async () => { const P = window.PELTOSAARI, peli = P.peli, S = P.siviilit, a = P.peli.aani; ${s} })()`);
await sleep(5000);
console.log('ctx', await js(`a.herata?.(); await a.ctx.resume?.(); return a.ctx.state + ' herätetty ' + !!a.herata;`));
await js(`window._soi = []; const o = a.soita.bind(a); a.soita = (n, ...r) => { const v = o(n, ...r); window._soi.push(n + ':' + (v ? 1 : 0)); return v; }; return 1;`);
const p = JSON.parse(await js(`const k = S.kavelijat.filter((h) => h.tila === 'kulkee'); let best = k[0], bn = 0;
  for (const h of k) { const n = k.filter((q) => Math.hypot(q.x - h.x, q.z - h.z) < 25).length; if (n > bn) { bn = n; best = h; } }
  P.rtsk.kohde.set(best.x, 0, best.z); P.rtsk.etTavoite = P.rtsk.etaisyys = 60; return JSON.stringify({ x: best.x, z: best.z, n: bn });`));
await sleep(1500);
await js(`window._k0 = S.kuolleita; peli._rajahda('kranaatti', ${p.x}, 0.2, ${p.z}, 1); return 1;`);
await sleep(2500);
console.log('räjähdys: kuoli', await js(`return S.kuolleita - window._k0;`));
console.log('soi', await js(`return window._soi.filter((s) => /^(siviili|veri|ruumis|pako)/.test(s)).join(' ');`));
await js(`window._h = S.kavelijat.find((q) => q.tila === 'kulkee'); P.rtsk.kohde.set(window._h.x, 0, window._h.z); return 1;`);
await sleep(800);
await js(`window._soi = []; window._k0 = S.kuolleita; const h = window._h; for (let i = 0; i < 12; i++) P.ef.luoti(h.x - 30, 1.2, h.z, h.x + 30, 1.2, h.z, false); return 1;`);
await sleep(1500);
console.log('luodit: kuoli', await js(`return S.kuolleita - window._k0;`), 'soi', await js(`return window._soi.filter((s) => /^(siviili|veri|ruumis|pako)/.test(s)).join(' ');`));
console.log('virheet', b.virheet?.slice(0, 5));
b.sulje();
