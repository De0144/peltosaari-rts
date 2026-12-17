// Footsteps follow the step cycle (muted headless): node rts/aanet/testaa_askeleet.mjs – the camera zooms in on moving
// soldiers; counts footsteps and gear rattles per second and the cost of _askeleet per frame.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) {} }, 33); return 1; })()`);
await sleep(8000);
const r = await b.arvo(`(async () => { const P = window.PELTOSAARI, a = P.peli.aani; a.herata?.(); await a.ctx.resume?.();
  const liikkuvat = P.peli.sotilaat.filter((s) => s.liikkuu && !s.talo && s.tila !== 'kuollut');
  if (!liikkuvat.length) return JSON.stringify({ virhe: 'kukaan ei liiku' });
  const s0 = liikkuvat[0]; const seuraa = setInterval(() => { P.rtsk.kohde.set(s0.x, 0, s0.z); P.rtsk.etTavoite = P.rtsk.etaisyys = 60; }, 50);
  await new Promise((f) => setTimeout(f, 800));
  const lask = {}; const o = a.soita.bind(a); a.soita = (n, ...r) => { const v = o(n, ...r); if (v && /askel|varuste/.test(n)) lask[n] = (lask[n] || 0) + 1; return v; };
  await new Promise((f) => setTimeout(f, 5000)); clearInterval(seuraa);
  const N = 2000, t0 = performance.now(); for (let i = 0; i < N; i++) a._askeleet(); const us = (performance.now() - t0) / N * 1000;
  return JSON.stringify({ liikkuvia: liikkuvat.length, E: a.korva.E.toFixed(0), sekunnissa: Object.fromEntries(Object.entries(lask).map(([k, v]) => [k, +(v / 5).toFixed(1)])), kustannus_us: us.toFixed(1), sotilaita: P.peli.sotilaat.length }); })()`);
console.log(r, 'virheet', b.virheet);
const t = JSON.parse(r); const ok = !b.virheet.length && t.sekunnissa && ((t.sekunnissa.askel_asfaltti || 0) + (t.sekunnissa.askel_nurmi || 0)) > 0.5;
console.log(ok ? 'OK' : 'VIRHE'); b.sulje(); process.exit(ok ? 0 : 1);
