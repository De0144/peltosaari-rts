// The whole mix in a real battle, without ears (muted headless): the bot plays the player side, the camera follows the
// front, and the pre-limiter output is analysed second by second (RMS, loudest 50 ms, spectral centroid, share above
// 4 kHz); every started voice is counted per key. The limiter starts at -9 dBFS.
// Usage (game server on :8770): node rts/aanet/mittaa_taistelu.mjs [sekunnit=60] [lammitys_s=50] [yo=0] [rauha=0]
// rauha=1: no bot and no camera following, the camera stays at home: the quiet suburb between the fights.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const S = Number(process.argv[2] || 60), L = Number(process.argv[3] || 50), YO = process.argv[4] === '1', RAUHA = process.argv[5] === '1';
const KOHDE = `(() => { const P = window.PELTOSAARI, el = P.peli.sotilaat.filter((s) => s.hp > 0), a = el.filter((s) => s.puoli === 0), e = el.filter((s) => s.puoli === 1);
  if (!a.length || !e.length) return 0; let best = null, bd = 1e9;
  for (const s of a) for (const t of e) { const d = Math.hypot(s.x - t.x, s.z - t.z); if (d < bd) { bd = d; best = [s, t]; } }
  P.rtsk.kohde.set((best[0].x + best[1].x) / 2, 0, (best[0].z + best[1].z) / 2); P.rtsk.etTavoite = 110; return Math.round(bd); })()`;
const b = await avaa({ w: 1280, h: 720 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  if (YO) await b.arvo(`window.PELTOSAARI.vaihdaYo?.()`);
  // peace: the world stands still (no AI, no fire), game time runs: only the suburb's own sounds are heard
  if (RAUHA) await b.arvo(`(() => { const P = window.PELTOSAARI; P.peli.askel = function (dt) { this.aika += dt; }; P.komentaja.paivita = () => {}; return 1; })()`);
  if (!RAUHA) await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
  for (let t = 0; t < (RAUHA ? 0 : L); t += 5) { await sleep(5000); await b.arvo(KOHDE); }
  await b.arvo(`document.querySelector('button[data-nopeus="1"]')?.click()`);
  await b.arvo(`(() => { const a = window.PELTOSAARI.peli.aani, ctx = a.ctx; a.herata?.(); ctx.resume?.();
    window.__lask = {}; const o = a.soita.bind(a); a.soita = (n, ...r) => { const v = o(n, ...r); if (v) window.__lask[n] = (window.__lask[n] || 0) + 1; if (v && window.__sek) window.__sek.add(n); return v; };
    const sp = ctx.createScriptProcessor(4096, 2, 2), nolla = ctx.createGain(); nolla.gain.value = 0; a.tilaLP.connect(sp); sp.connect(nolla); nolla.connect(ctx.destination);
    const N = 4096, sr = ctx.sampleRate, fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a2 = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a2 * k), s = Math.sin(a2 * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } };
    let sek = { e: 0, n: 0, pk: 0, s: 0, sf: 0, y: 0, w: [] }; window.__sekunnit = []; window.__sek = new Set();
    sp.onaudioprocess = (ev) => { const l = ev.inputBuffer.getChannelData(0), r = ev.inputBuffer.getChannelData(1), re = new Float32Array(N), im = new Float32Array(N);
      const w = Math.floor(sr * 0.05); let acc = 0;
      for (let i = 0; i < N; i++) { const m = (l[i] + r[i]) / 2, q = (l[i] * l[i] + r[i] * r[i]) / 2; sek.e += q; sek.n++; acc += q; if (i >= w) { const j = i - w; acc -= (l[j] * l[j] + r[j] * r[j]) / 2; } if (i >= w - 1) sek.pk = Math.max(sek.pk, acc / w); re[i] = m * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); }
      fft(re, im); for (let k = 2; k < N / 2; k++) { const f = k * sr / N, e = re[k] * re[k] + im[k] * im[k]; sek.s += e; sek.sf += e * f; if (f > 4000) sek.y += e; }
      if (sek.n >= sr) { window.__sekunnit.push({ rms: 10 * Math.log10(sek.e / sek.n + 1e-12), pk: 10 * Math.log10(sek.pk + 1e-12), c: sek.s ? sek.sf / sek.s : 0, y: sek.s ? 10 * Math.log10(sek.y / sek.s + 1e-9) : -99, aanet: [...window.__sek] }); window.__sek = new Set(); sek = { e: 0, n: 0, pk: 0, s: 0, sf: 0, y: 0 }; } };
    return 1; })()`);
  const etaisyydet = [];
  for (let t = 0; t < S; t += 3) { await sleep(3000); etaisyydet.push(RAUHA ? '-' : await b.arvo(KOHDE)); }
  const r = JSON.parse(await b.arvo(`JSON.stringify({ s: window.__sekunnit || [], l: window.__lask || {} })`));
  if (!r.s.length) { console.log('ei mittausta', b.virheet); process.exit(1); }
  const s = r.s.filter((q) => q.rms > -90), q = (a, p) => { const v = [...a].sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; };
  const f = (x) => x.toFixed(1);
  console.log(`${RAUHA ? 'rauha' : 'taistelu'} ${YO ? 'yö' : 'päivä'}, ${s.length} s, etäisyys rintamaan ${etaisyydet.join(',')} m`);
  console.log(`RMS mediaani ${f(q(s.map((x) => x.rms), 0.5))}  95 % ${f(q(s.map((x) => x.rms), 0.95))} dBFS | 50 ms huippu mediaani ${f(q(s.map((x) => x.pk), 0.5))}  max ${f(Math.max(...s.map((x) => x.pk)))} | sekunteja huippu > -9 (limitteri): ${s.filter((x) => x.pk > -9).length}`);
  console.log(`painopiste mediaani ${q(s.map((x) => x.c), 0.5).toFixed(0)} Hz  95 % ${q(s.map((x) => x.c), 0.95).toFixed(0)} | >4 kHz mediaani ${f(q(s.map((x) => x.y), 0.5))} dB  95 % ${f(q(s.map((x) => x.y), 0.95))}`);
  console.log('eniten soineet:', Object.entries(r.l).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${k} ${v}`).join(', '));
  const terav = [...s].sort((a, b) => b.y - a.y).slice(0, 5), kov = [...s].sort((a, b) => b.pk - a.pk).slice(0, 5);
  console.log('terävimmät sekunnit:'); for (const x of terav) console.log(`  >4k ${f(x.y)} dB, c ${x.c.toFixed(0)} Hz, huippu ${f(x.pk)}: ${x.aanet.join(' ')}`);
  console.log('kovimmat sekunnit:'); for (const x of kov) console.log(`  huippu ${f(x.pk)}, c ${x.c.toFixed(0)} Hz: ${x.aanet.join(' ')}`);
  console.log('virheet', [...new Set(b.virheet)].slice(0, 4));
} finally { b.sulje(); }
