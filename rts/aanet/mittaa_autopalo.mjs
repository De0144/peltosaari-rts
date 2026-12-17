// Burning-car sounds without ears: each event through the whole engine graph in a muted headless Chrome, 25 m away.
// Reports the loudest 50 ms (dBFS before the limiter), the spectral centroid and the share of energy above 4 kHz
// around the loudest moment (sharpness). Usage (game server on :8770): node rts/aanet/mittaa_autopalo.mjs [toistot=3]
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const TOISTOT = Number(process.argv[2] || 3), D = 25;
const TAPAHTUMAT = {
  syttyy: 'a.soita("palo_leimahdus", X, Z, { voima: 0.6 }); a.autoSyttyy(X, Z);',
  rengas: 'a.sortuma("rengas", X, Z);',
  poksahdus: 'a.soita("palo_poksahdus", X, Z, AUTO ? { voima: 0.75, nopeus: 0.8, fc: 2000 } : { voima: 0.9, nopeus: 1.13 });',
  ratina: 'a._ratina(X, Z, 1, AUTO);',
  tankki: 'a.rajahdys(X, Z, 0.8, "asfaltti", "romu"); a.sortuma("autoketju", X, Z, { i: 0 });',
  palo: 'SILMUKKA',
};
const b = await avaa({ w: 1280, h: 720 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus]').click()`);
  await sleep(1500);
  await b.arvo(`(()=>{
    const P = window.PELTOSAARI, a = P.peli.aani, ctx = a.ctx;
    P.peli.askel = function (dt) { this.aika += dt; }; P.komentaja.paivita = () => {};
    a._paivitaTaustat = () => {};   // _paivitaAmmukset stays: it plays each fire's pops and crackle
    window.__ymp = a.bussit.ymparisto.gain.value;                              // fire loops play on the ambience bus
    for (const n of ['ymparisto', 'musiikki']) a.bussit[n].gain.cancelScheduledValues(0), a.bussit[n].gain.value = 0;
    for (const x of Object.values(a.taustat)) x.g.gain.cancelScheduledValues(0), x.g.gain.value = 0;
    window.__lahteet = P.ef.lahteet.splice(0);                                   // no other fires
    const M = { x: 0, z: 0 }; a.kuulija(M.x, M.z, 80, 0); window.__m = M;
    const sp = ctx.createScriptProcessor(2048, 2, 2), nolla = ctx.createGain(); nolla.gain.value = 0;
    a.tilaLP.connect(sp); sp.connect(nolla); nolla.connect(ctx.destination);
    window.__paloja = null;
    sp.onaudioprocess = (e) => { if (!window.__paloja) return; const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), m = new Float32Array(l.length); for (let i = 0; i < l.length; i++) m[i] = (l[i] + r[i]) / 2; window.__paloja.push(m); };
    const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a2 = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a2 * k), s = Math.sin(a2 * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } };
    window.__mittaa = async (koodi, ms) => {
      for (const v of [...a.aanet]) a._lopeta(v);
      a.viim.clear(); a.maarat.clear(); a.sarjat.clear(); a.kokoaja.clear(); a._jono.length = 0; a._sortumat = [];
      P.ef.lahteet.length = 0;
      await new Promise((r) => setTimeout(r, 1500));
      window.__paloja = [];
      const X = M.x + ${D}, Z = M.z, F = { x: X, z: Z, laji: 'palo', sade: 1.2, teho: 0.85, auto: true };
      a.bussit.ymparisto.gain.value = koodi === 'SILMUKKA' ? window.__ymp : 0;
      if (koodi === 'SILMUKKA') P.ef.lahteet.push({ laji: 'palo', x: X, y: 0.8, z: Z, sade: 1.2, teho: 0.85, auto: true, kesto: 99, ika: 0, voima: 1 });
      else new Function('a', 'X', 'Z', 'F', 'AUTO', koodi)(a, X, Z, F, a.autoSyttyy.toString().includes('o.auto'));
      await new Promise((r) => setTimeout(r, ms));
      P.ef.lahteet.length = 0;
      const P2 = window.__paloja; window.__paloja = null;
      const n = P2.reduce((q, x) => q + x.length, 0), y = new Float32Array(n); let o = 0; for (const x of P2) { y.set(x, o); o += x.length; }
      const w = Math.floor(ctx.sampleRate * 0.05); let max = 0, s = 0, im = 0;
      for (let i = 0; i < n; i++) { s += y[i] * y[i]; if (i >= w) s -= y[i - w] * y[i - w]; if (i >= w - 1 && s / w > max) { max = s / w; im = i; } }
      // spectrum: energy-weighted over 4096-sample frames from 0.1 s before the peak to 0.6 s after (the whole loop for fire)
      const N = 4096, a0 = koodi === 'SILMUKKA' ? 0 : Math.max(0, im - Math.floor(ctx.sampleRate * 0.15)), a1 = koodi === 'SILMUKKA' ? n - N : Math.min(n - N, im + Math.floor(ctx.sampleRate * 0.6));
      let sum = 0, sumf = 0, yli = 0;
      for (let st = a0; st <= a1; st += N / 2) {
        const re = new Float32Array(N), imv = new Float32Array(N);
        for (let i = 0; i < N; i++) re[i] = y[st + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
        fft(re, imv);
        for (let k = 2; k < N / 2; k++) { const f = k * ctx.sampleRate / N, e = re[k] * re[k] + imv[k] * imv[k]; sum += e; sumf += e * f; if (f > 4000) yli += e; }
      }
      return [max > 0 ? 10 * Math.log10(max) : -120, sum ? sumf / sum : 0, sum ? 10 * Math.log10(yli / sum + 1e-12) : -99];
    };
  })()`);
  console.log(`tapahtuma (${D} m)    huippu   painopiste Hz   >4 kHz dB`);
  for (const [nimi, koodi] of Object.entries(TAPAHTUMAT)) {
    const v = [];
    for (let i = 0; i < TOISTOT; i++) v.push(await b.arvo(`window.__mittaa(${JSON.stringify(koodi)}, ${koodi === 'SILMUKKA' ? 6000 : 2500})`));
    const med = (j) => v.map((q) => q[j]).sort((x, y) => x - y)[v.length >> 1];
    console.log(nimi.padEnd(20), med(0).toFixed(1).padStart(7), med(1).toFixed(0).padStart(14), med(2).toFixed(1).padStart(11));
  }
  console.log('virheet', [...new Set(b.virheet)].slice(0, 6));
} finally { b.sulje(); }
