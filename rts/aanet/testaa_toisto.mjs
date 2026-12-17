// Repetition (muted headless): node rts/aanet/testaa_toisto.mjs – each frequent key is played 60 times; how often the
// very same file follows itself with the old random pick and with the round-robin bag (aani._pussista), and the fire
// crackle's buffers. Also: a soldier's death thud lands when the fall ends (0.55 s of game time, hahmot.js).
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2500);
const r = await b.arvo(`(async () => { const { AANET } = await import('/rts/src/aani.js'); const P = window.PELTOSAARI, a = P.peli.aani; a.herata?.(); await a.ctx.resume?.();
  const AV = ['rk', 'kk', 'osuma', 'luoti_snap', 'betoni_pala', 'romusade', 'lasi', 'lasi_kilina', 'romu', 'osuma_keho', 'seina_rapina', 'sirpaleet', 'askel_asfaltti', 'askel_nurmi', 'ruumis', 'kuolema', 'parahdus'];
  const tulos = {};
  for (const k of AV) { const kerr = AANET[k]?.kerrokset?.[0]; if (!kerr) continue; const lista = kerr.t.filter((t) => a.puskurit.has(t));
    let vanha = 0, uusi = 0, e1 = null, e2 = null; const pussi = {};
    for (let i = 0; i < 60; i++) { const v = lista[(Math.random() * lista.length) | 0]; if (v === e1) vanha++; e1 = v; const u = a._pussista(pussi, lista); if (u === e2) uusi++; e2 = u; }
    tulos[k] = [lista.length, vanha, uusi]; }
  // crackle buffers used in 40 calls
  const kayt = new Set(); const o = a._aani.bind(a); a._aani = (buf, p, opt) => { if (opt?.avain === '_ratina') kayt.add(buf); return o(buf, p, opt); };
  for (let i = 0; i < 40; i++) a._ratina(a.korva.x + 10, a.korva.z, 1); a._aani = o;
  // death thud timing (game time)
  const s = P.peli.sotilaat.find((q) => q.tila === 'ok' && !q.talo); let lyonti = null; const t0 = P.peli.aika; const os = a.soita.bind(a);
  a.soita = (n, ...q) => { if (n === 'ruumis' && lyonti === null) lyonti = P.peli.aika - t0; return os(n, ...q); };
  P.rtsk.kohde.set(s.x, 0, s.z); await new Promise((f) => setTimeout(f, 300));
  P.peli._kuole(s, s.x + 5, s.z, false); const maahan = s._maahan - t0;
  await new Promise((f) => setTimeout(f, 2500)); a.soita = os;
  return JSON.stringify({ tulos, ratina_puskureita: kayt.size, kaatuminen_alkaa: maahan.toFixed(2), tomahdys: lyonti === null ? null : lyonti.toFixed(2), maassa: (maahan + 0.55).toFixed(2) }); })()`);
const t = JSON.parse(r);
console.log('avain              tiedostoja  sama peräkkäin / 60: vanha  uusi');
let V = 0, U = 0; for (const [k, [n, v, u]] of Object.entries(t.tulos)) { V += v; U += u; console.log(k.padEnd(20), String(n).padStart(6), String(v).padStart(22), String(u).padStart(5)); }
console.log(`yhteensä vanha ${V}, uusi ${U}; rätinän puskureita käytössä ${t.ratina_puskureita} (ennen 1)`);
console.log(`kuolema: kaatuminen alkaa ${t.kaatuminen_alkaa} s, ruumis maassa ${t.maassa} s, tömähdys ${t.tomahdys} s (pelin aikaa)`);
const ok = U === 0 && t.ratina_puskureita >= 3 && t.tomahdys !== null && Math.abs(t.tomahdys - t.maassa) < 0.15 && !b.virheet.length;
console.log(ok ? 'OK' : 'VIRHE', b.virheet); b.sulje(); process.exit(ok ? 0 : 1);
