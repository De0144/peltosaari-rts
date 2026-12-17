// The shape of an event without ears: plays game sound calls through the whole engine in a muted headless Chrome and
// prints the level over time (one character per 100 ms, 6 dB per step, top = -6 dBFS before the limiter).
// Usage (game server on :8770):  node rts/aanet/muoto.mjs <seconds> "name=js" ["name=js" ...]
// In the js: a = the sound engine, X/Z = a point 40 m from the ear in the open, E = the ear {x, z}.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const S = Number(process.argv[2] || 6), TAPAUKSET = process.argv.slice(3).map((t) => [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]);
const b = await avaa({ w: 960, h: 540 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus]').click()`);
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift' });
  await sleep(1500);
  await b.arvo(`(()=>{
    const P = window.PELTOSAARI, a = P.peli.aani, ctx = a.ctx;
    P.peli.askel = function (dt) { this.aika += dt; }; P.komentaja.paivita = () => {};   // frozen world (effects and air strikes still run), game time runs
    a._paivitaTaustat = () => {}; a._paivitaSilmukat = () => {}; a._paivitaAmmukset = () => {};
    for (const n of ['ymparisto', 'musiikki']) a.bussit[n].gain.cancelScheduledValues(0), a.bussit[n].gain.value = window.__ymp ? 0.8 : 0;
    for (const x of Object.values(a.taustat)) x.g.gain.cancelScheduledValues(0), x.g.gain.value = 0;
    let M = null;
    for (let x = -150; x <= 150 && !M; x += 15) for (let z = -150; z <= 150 && !M; z += 15) for (let s = 0; s < 16; s++) {
      const dx = Math.cos(s * Math.PI / 8), dz = Math.sin(s * Math.PI / 8);
      if (a.aku.peitto(x + dx * 40, z + dz * 40, x, z) === 0 && a.aku.peitto(x + dx * 200, z + dz * 200, x, z) === 0) { M = { x, z, dx, dz }; break; }
    }
    window.__m = M || { x: 0, z: 0, dx: 1, dz: 0 };
    a.kuulija(window.__m.x, window.__m.z, 80, 0);
    const sp = ctx.createScriptProcessor(2048, 2, 2), nolla = ctx.createGain(); nolla.gain.value = 0;
    a.tilaLP.connect(sp); sp.connect(nolla); nolla.connect(ctx.destination);
    window.__e = null;
    sp.onaudioprocess = (e) => { if (!window.__e) return; const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1); let s = 0; for (let i = 0; i < l.length; i++) s += (l[i] * l[i] + r[i] * r[i]) / 2; window.__e.push(s / l.length); };
    window.__muoto = async (koodi, ms) => {
      const M = window.__m, E = { x: M.x, z: M.z }, X = M.x + M.dx * 40, Z = M.z + M.dz * 40;
      for (const v of [...a.aanet]) a._lopeta(v);
      a.viim.clear(); a.maarat.clear(); a.sarjat.clear(); a.kokoaja.clear(); a._jono.length = 0; a._sortumat = [];
      await new Promise((r) => setTimeout(r, 1800));
      window.__e = [];
      new Function('a', 'X', 'Z', 'E', 'M', koodi)(a, X, Z, E, M);
      const t0 = performance.now();
      while (performance.now() - t0 < ms) { a._puraJono?.(); await new Promise((r) => setTimeout(r, 50)); }
      const e = window.__e; window.__e = null;
      return e;
    };
  })()`);
  const MERKIT = ' ▁▂▃▄▅▆▇█', lohko = 2048 / 32000;
  for (const [nimi, koodi] of TAPAUKSET) {
    const e = await b.arvo(`window.__muoto(${JSON.stringify(koodi)}, ${S * 1000})`);
    const n = Math.max(1, Math.round(0.1 / lohko)), rivit = [];
    for (let i = 0; i + n <= e.length; i += n) rivit.push(10 * Math.log10(e.slice(i, i + n).reduce((q, v) => q + v, 0) / n + 1e-12));
    const huippu = Math.max(...e.map((v) => 10 * Math.log10(v + 1e-12)));
    console.log(`${nimi.padEnd(18)} huippu ${huippu.toFixed(1).padStart(6)} |${rivit.map((d) => MERKIT[Math.max(0, Math.min(8, Math.round((d + 54) / 6)))]).join('')}|`);
  }
  console.log('virheet', [...new Set(b.virheet)].slice(0, 6));
} finally { b.sulje(); }
