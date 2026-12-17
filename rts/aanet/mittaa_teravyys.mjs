// Sharpness of every sound key without ears (muted headless): for each AANET key, the spectral centroid and the share of
// energy above 4 kHz of its processed buffers, shifted by the layer's mean playback rate, weighted by the layer level.
// Usage (game server on :8770): node rts/aanet/mittaa_teravyys.mjs [raja_Hz=2500]
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const RAJA = Number(process.argv[2] || 2500);
const b = await avaa({ w: 1280, h: 720 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
  const r = await b.arvo(`(async () => {
    const { AANET } = await import('/rts/src/aani.js'); const a = window.PELTOSAARI.peli.aani;
    const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a2 = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a2 * k), s = Math.sin(a2 * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } };
    const spektri = (buf, nop) => { const y = buf.getChannelData(0), N = 2048, sr = buf.sampleRate; let sum = 0, sumf = 0, yli = 0;
      for (let st = 0; st + N <= Math.min(y.length, sr * 3); st += N) { const re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] = y[st + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im);
        for (let k = 2; k < N / 2; k++) { const f = k * sr / N * nop, e = re[k] * re[k] + im[k] * im[k]; sum += e; sumf += e * f; if (f > 4000) yli += e; } }
      return sum ? [sumf / sum, yli / sum] : null; };
    const out = [];
    for (const [avain, d] of Object.entries(AANET)) {
      let W = 0, C = 0, Y = 0;
      for (const k of d.kerrokset || []) { const nop = k.nop ? (k.nop[0] + k.nop[1]) / 2 : 1, w = Math.pow(10, (k.db || 0) / 20);
        for (const t of k.t || []) { const buf = a.puskurit.get(t); if (!buf) continue; const s = spektri(buf, nop); if (!s) continue; W += w; C += w * s[0]; Y += w * s[1]; } }
      if (W) out.push([avain, Math.round(C / W), +(10 * Math.log10(Y / W + 1e-9)).toFixed(1), d.bussi || (d.silmukka ? 'silmukka' : '')]);
    }
    return JSON.stringify(out.sort((x, y) => y[1] - x[1]));
  })()`);
  const lista = JSON.parse(r);
  console.log('avain                     painopiste Hz  >4 kHz dB  bussi');
  for (const [k, c, y, bu] of lista) if (c >= RAJA) console.log(k.padEnd(26), String(c).padStart(10), String(y).padStart(10), ' ', bu);
  console.log(`(${lista.length} avainta, ${lista.filter((q) => q[1] >= RAJA).length} yli ${RAJA} Hz)`, 'virheet', b.virheet.slice(0, 3));
} finally { b.sulje(); }
