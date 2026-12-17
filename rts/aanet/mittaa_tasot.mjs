// Level check without ears: plays the key sounds through the whole engine graph in a muted headless Chrome and reads the
// loudest 50 ms (RMS, dBFS, before the limiter) at 40 m and 200 m in the open. Beds and music are computed from their
// gains. Usage (game server on :8770):  node rts/aanet/mittaa_tasot.mjs [toistot=3] [avain,avain]
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const TOISTOT = Number(process.argv[2] || 3);
// key -> target at 40 m (dBFS, tolerance +-5); null = report only
const AANI40 = {
  rk: -30, kk: -30, tark: -26, pistooli: -34, tykki: -18, sinko: -24, heitin: -24, rk_sarja: -30, kk_sarja: -30,
  rajahdys_pieni: -22, rajahdys: -18, rajahdys_iso: -14, auto_rajahdys: -18, vaunu_tuho: -14, romahdus: -16, romahdus_isku: -18,
  talo_seinaisku_betoni: -26, lasi: -28, betoni_pala_iso: -28, romu: -28, sirpaleet: -28,
  parahdus: -30, kuolema: -30, kiljunta: -30, parahdus_vihu: -30, kuolema_vihu: -30, karjunta: -30, rynnakko: -28,
  osuma: -36, osuma_keho: -36, ovi_potku: -28, narina: -30, kranaatti_kolahdus: -26, heitin_tulo: -28,
  radio: -28, radio_halytys: -26, klikki: -34,
  '_isku:siviili_kuolee': -30, '_isku:siviili_hautautuu': -40, '_isku:veri_suihku': -34, '_isku:ruumis_repeaa': -28,
  '_isku:ruumis_putoaa': -34, '_isku:pako': -34,
};
const KAUKO = ['rk', 'kk', 'tark', 'tykki', 'rk_sarja', 'kk_sarja', 'rajahdys_pieni', 'rajahdys', 'rajahdys_iso', 'romahdus', 'kuolema', 'raketit', 'grad_isku'];

const b = await avaa({ w: 1280, h: 720 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus]').click()`);
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift' });
  await sleep(1500);
  await b.arvo(`(()=>{
    const P = window.PELTOSAARI, a = P.peli.aani, ctx = a.ctx;
    P.peli.askel = function (dt) { this.aika += dt; }; P.komentaja.paivita = () => {};   // frozen world, but game time runs (delayed sounds)          // frozen game: only the measured sound plays
    a._paivitaTaustat = () => {}; a._paivitaSilmukat = () => {}; a._paivitaAmmukset = () => {};
    for (const n of ['ymparisto', 'musiikki']) a.bussit[n].gain.cancelScheduledValues(0), a.bussit[n].gain.value = 0;
    for (const x of Object.values(a.taustat)) x.g.gain.cancelScheduledValues(0), x.g.gain.value = 0;
    // an open spot with 200 m of clear line to the east-ish
    let paras = null;
    for (let x = -150; x <= 150 && !paras; x += 15) for (let z = -150; z <= 150 && !paras; z += 15) for (let s = 0; s < 16; s++) {
      const dx = Math.cos(s * Math.PI / 8), dz = Math.sin(s * Math.PI / 8);
      if (a.aku.peitto(x + dx * 40, z + dz * 40, x, z) === 0 && a.aku.peitto(x + dx * 200, z + dz * 200, x, z) === 0) { paras = { x, z, dx, dz }; break; }
    }
    window.__m = paras || { x: 0, z: 0, dx: 1, dz: 0 };
    a.kuulija(window.__m.x, window.__m.z, 80, 0);
    const sp = ctx.createScriptProcessor(2048, 2, 2), nolla = ctx.createGain(); nolla.gain.value = 0;
    a.tilaLP.connect(sp); sp.connect(nolla); nolla.connect(ctx.destination);
    window.__paloja = null;
    sp.onaudioprocess = (e) => { if (!window.__paloja) return; const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), m = new Float32Array(l.length); for (let i = 0; i < l.length; i++) m[i] = (l[i] * l[i] + r[i] * r[i]) / 2; window.__paloja.push(m); };
    window.__mittaa = async (avain, d, ms) => {
      const M = window.__m;
      for (const v of [...a.aanet]) a._lopeta(v);
      a.viim.clear(); a.maarat.clear(); a.sarjat.clear(); a.kokoaja.clear(); a._jono.length = 0; a._sortumat = [];
      await new Promise((r) => setTimeout(r, 1500));                   // tails of the previous sound
      window.__paloja = [];
      if (avain.startsWith('_raj:')) { const [, k, e] = avain.split(':'); d = +e; a.rajahdys(M.x + M.dx * d, M.z + M.dz * d, +k, 'asfaltti'); ms = 3000; }
      else if (avain === '_romahdus') a.romahdus(M.x + M.dx * d, M.z + M.dz * d, 18);
      else if (avain.startsWith('_rajl:')) { const [, k, tuli, poly] = avain.split(':'); a.rajahdys(M.x + M.dx * d, M.z + M.dz * d, +k, 'asfaltti', null, 'betoni', { tuli: +tuli, poly: +poly, musta: false }); ms = 3000; }
      else if (avain === '_kerros') a.kerros(M.x + M.dx * d, M.z + M.dz * d, 0.3, 12);
      else if (avain.startsWith('_isku:')) a.isku(avain.slice(6), M.x + M.dx * d, M.z + M.dz * d);
      else if (avain === '_kortti') a.kortti();
      else if (avain === '_sydan') a._sydan();
      else if (avain === 'radio' || avain === 'klikki' || avain === 'radio_halytys' || avain === 'raketit') a.soita(avain);
      else a.soita(avain, M.x + M.dx * d, M.z + M.dz * d, { pinta: 'asfaltti' });
      await new Promise((r) => setTimeout(r, ms + d / 343 * 1000));
      const P2 = window.__paloja; window.__paloja = null;
      const n = P2.reduce((q, x) => q + x.length, 0), y = new Float32Array(n); let o = 0; for (const x of P2) { y.set(x, o); o += x.length; }
      const w = Math.floor(ctx.sampleRate * 0.05); let max = 0, s = 0;
      for (let i = 0; i < n; i++) { s += y[i]; if (i >= w) s -= y[i - w]; if (i >= w - 1) max = Math.max(max, s / w); }
      return max > 0 ? 10 * Math.log10(max) : -120;
    };
  })()`);
  const mittaa = async (avain, d, ms = 1500) => {
    const v = [];
    for (let i = 0; i < TOISTOT; i++) v.push(await b.arvo(`window.__mittaa('${avain}', ${d}, ${ms}).catch((e) => String(e.stack).slice(0, 300))`));
    v.sort((x, y) => x - y);
    return { med: v[v.length >> 1], min: v[0], max: v[v.length - 1] };
  };
  const f = (x) => (x === undefined ? '' : typeof x === 'number' ? x.toFixed(1) : String(x)).padStart(7);
  console.log('avain                    40 m    min    max  tavoite   ero   200 m');
  const lista = [...new Set([...Object.keys(AANI40), ...KAUKO, '_kortti', '_sydan', '_romahdus'])];
  const VAIN = process.argv[3]?.split(',');
  for (const avain of VAIN ?? lista) {
    const ms = avain === '_kortti' ? 2500 : /romahdus|raketit|grad/.test(avain) ? 3000 : 1500;
    const l = await mittaa(avain, 40, ms), k = KAUKO.includes(avain) ? await mittaa(avain, 200, ms) : null;
    const t = AANI40[avain] ?? undefined, ero = t === undefined ? undefined : l.med - t;
    console.log(avain.padEnd(22), f(l.med), f(l.min), f(l.max), f(t), f(ero), k ? f(k.med) : '', ero !== undefined && Math.abs(ero) > 5 ? '  <<<' : '');
  }
  // beds and music: loop files are normalised to -20 dBFS RMS, so the level follows from the gains
  const M = 20 * Math.log10(1.3), Y = 20 * Math.log10(0.8), MU = 20 * Math.log10(0.55);
  console.log('\nPedit (RMS): tuuli', (-20 - 25 + Y + M).toFixed(1), ' kortteli', (-20 - 22 + Y + M).toFixed(1), ' sade', (-20 - 13 + Y + M).toFixed(1), ' matto_kivaari enint.', (-20 - 17 + Y + M).toFixed(1), ' matto_raskas enint.', (-20 - 15 + Y + M).toFixed(1));
  console.log('Musiikki (RMS, tiedostot ~ -15): RAUHA', (-15 - 16 + MU + M).toFixed(1), ' TAISTELU', (-15 - 20 + MU + M).toFixed(1), ' KAAOS', (-15 - 26 + MU + M).toFixed(1));
  console.log('virheet', [...new Set(b.virheet)].slice(0, 6));
} finally { b.sulje(); }
