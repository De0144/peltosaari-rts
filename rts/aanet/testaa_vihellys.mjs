// The bomb whistle is back as before e2de04d (muted headless): node rts/aanet/testaa_vihellys.mjs – orders every air
// strike (A-10, bomb, fire bomb, the big bomb, rockets): the whistle file plays forwards (no '#r' reversed version)
// and no synthesized oscillator slides in pitch above 300 Hz (käyttäjä 18.12.: "WIUU WIUU, se on huono").
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2500);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
const r = await b.arvo(`(async () => { const P = window.PELTOSAARI, peli = P.peli, a = peli.aani; a.herata?.(); await a.ctx.resume?.();
  peli.hiekka = true; const k = a.korva, kohde = { x: k.x + 40, z: k.z + 20 };
  const soi = {}, isku = {}; let liuku = 0, takaperin = 0; const nimi = new Map(); for (const [n, buf] of a.puskurit) nimi.set(buf, n);
  const os = a.soita.bind(a); a.soita = (n, ...q) => { const v = os(n, ...q); if (v) soi[n] = (soi[n] || 0) + 1; return v; };
  const oi = a.isku.bind(a); a.isku = (n, ...q) => { isku[n] = (isku[n] || 0) + 1; return oi(n, ...q); };
  const oa = a._aani.bind(a); a._aani = (buf, p, opt) => { if (opt?.avain === 'pommi_vihellys' && /#r/.test(nimi.get(buf) || '')) takaperin++; return oa(buf, p, opt); };
  const oc = a.ctx.createOscillator.bind(a.ctx); a.ctx.createOscillator = () => { const o = oc(); const er = o.frequency.exponentialRampToValueAtTime.bind(o.frequency), sv = o.frequency.setValueAtTime.bind(o.frequency); o.frequency.setValueAtTime = (f, ...q) => { o._f0 = f; return sv(f, ...q); }; o.frequency.exponentialRampToValueAtTime = (f, ...q) => { if (f > 300 || (o._f0 ?? o.frequency.value) > 300) { liuku++; const m = (new Error().stack.split(String.fromCharCode(10))[2] || "").trim().split(" ")[1]; (window.__mista ||= {})[m] = (window.__mista[m] || 0) + 1; } return er(f, ...q); }; return o; };
  for (const laji of ['a10', 'pommi', 'palopommi', 'isopommi', 'raketit']) { try { peli.kaytaTuki(0, laji, kohde.x + Math.random() * 30, kohde.z + Math.random() * 30); } catch (e) { soi['VIRHE ' + laji] = String(e).slice(0, 80); } await new Promise((f) => setTimeout(f, 300)); }
  await new Promise((f) => setTimeout(f, 22000));
  return JSON.stringify({ isku, vihellykset: { pommi_vihellys: soi.pommi_vihellys || 0, vihellys: soi.vihellys || 0 }, liukuvia_oskillaattoreita: liuku, takaperin, mista: window.__mista, rajahdyksia: (soi.rajahdys || 0) + (soi.rajahdys_iso || 0) + (soi.rajahdys_pieni || 0), virheet: Object.keys(soi).filter((q) => q.startsWith('VIRHE')) }); })()`);
console.log(r, 'virheet', b.virheet);
const t = JSON.parse(r), ok = t.vihellykset.pommi_vihellys > 0 && t.takaperin === 0 && t.liukuvia_oskillaattoreita === 0 && !t.virheet.length && !b.virheet.length;
console.log(ok ? 'OK' : 'VIRHE'); b.sulje(); process.exit(ok ? 0 : 1);
