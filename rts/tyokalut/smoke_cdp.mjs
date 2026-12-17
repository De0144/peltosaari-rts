// Valvojan savutesti (CDP): lataa pelin headless-Chromella erillisellä profiililla, odottaa että peli käynnistyy,
// kerää poikkeukset/console.error/404:t. Ei kosketa käyttäjän selainta eikä sovelluksen selainpaneelia.
// Käyttö: node smoke_cdp.mjs [odotus_s=60]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siivoaOrvot, vartioi } from './chrome_vahti.mjs';

const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL_ = 'http://localhost:8770/rts/';
const WAIT_S = Number(process.argv[2] || 60);
const SOAK = Number(process.argv[3] || 0); // s: pitkä kestotesti 3x nopeudella (muistin ja virheiden seuranta)
const PORT = 9400 + Math.floor(Math.random() * 400);
siivoaOrvot();
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'valvoja-cdp-'));
const proc = spawn(CH, ['--headless=new', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${prof}`,
  `--remote-debugging-port=${PORT}`, '--window-size=1280,720', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', detached: true });
const lopetaChrome = vartioi(proc, prof); // tappaa Chromen myös, jos tämä prosessi tapetaan kesken
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(p) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}${p}`); return await r.json(); } catch { await sleep(250); }
  }
  throw new Error('CDP ei vastaa');
}
const out = { virheet: [], varoitukset: 0, verkko: [], tila: null, fps: null, lataus_s: null };
const t0 = Date.now();
let ws;
const dog = setTimeout(() => { lopetaChrome(); console.log('SMOKE-CDP: watchdog-aikakatkaisu (peli tai Chrome jumissa)'); process.exit(2); }, (WAIT_S + 45 + SOAK + 20) * 1000);
try {
  const targets = await getJson('/json');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      out.virheet.push(`poikkeus: ${(d.exception?.description || d.text || '').split('\n')[0]} @${(d.url || '').split('/').slice(-2).join('/')}:${d.lineNumber}`.slice(0, 260));
    } else if (m.method === 'Runtime.consoleAPICalled') {
      const t = m.params.type;
      const txt = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 220);
      if (t === 'error') out.virheet.push('console.error: ' + txt);
      else if (t === 'warning') out.varoitukset++;
    } else if (m.method === 'Log.entryAdded') {
      const e = m.params.entry;
      if (e.level === 'error' && !String(e.url || '').includes('favicon.ico')) out.virheet.push(`log: ${e.text} ${e.url || ''}`.slice(0, 240));
    } else if (m.method === 'Network.responseReceived') {
      const r = m.params.response;
      if (r.status >= 400 && !r.url.includes('favicon.ico')) out.verkko.push(`${r.status} ${r.url.replace('http://localhost:8770/', '')}`);
    } else if (m.method === 'Network.loadingFailed') {
      out.verkko.push(`FAIL ${m.params.errorText}`);
    }
  };
  await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
  await send('Page.navigate', { url: URL_ });
  let state = null;
  while ((Date.now() - t0) / 1000 < WAIT_S) {
    await sleep(1500);
    const r = await send('Runtime.evaluate', {
      expression: `JSON.stringify({valmis: !!window.PELTOSAARI, teksti: document.getElementById('lataus-teksti')?.textContent})`,
      returnByValue: true,
    });
    try { state = JSON.parse(r.result.value); } catch { /* sivu vielä latautumassa */ }
    if (state?.valmis) { out.lataus_s = Math.round((Date.now() - t0) / 1000); break; }
    if (out.virheet.length && (Date.now() - t0) / 1000 > 15) break;
  }
  out.tila = state;
  if (state?.valmis) {
    // aloitusruutu (#aloitus, 16.12.): klikkaa vaikeusnappi, jotta simulaatio oikeasti käynnistyy
    const st = await send('Runtime.evaluate', {
      expression: `(() => { const b = document.querySelector('#aloitus [data-vaikeus].oletus') || document.querySelector('#aloitus [data-vaikeus]'); if (!b) return 'ei aloitusnappia'; b.click(); return 'aloitettu: ' + b.textContent.trim().slice(0, 20); })()`,
      returnByValue: true,
    });
    out.aloitus = st?.result?.value;
    await sleep(10000); // anna pelin pyöriä ja kerätä virheet
    await send('Runtime.evaluate', { expression: `window.PELTOSAARI?.vaihdaYo?.()`, returnByValue: true }); // yötila päälle
    await sleep(5000);
    if (SOAK > 0) {
      await send('Runtime.evaluate', { expression: `document.querySelector('button[data-nopeus="3"]')?.click()`, returnByValue: true });
      const mem = async () => {
        const r = await send('Runtime.evaluate', { expression: `JSON.stringify({heap: Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6), fps: (document.getElementById('fps')?.textContent || '').replace(' FPS', ''), kello: document.getElementById('kello')?.textContent})`, returnByValue: true });
        try { return JSON.parse(r.result.value); } catch { return {}; }
      };
      const samples = [await mem()];
      const ts = Date.now();
      while ((Date.now() - ts) / 1000 < SOAK) { await sleep(Math.min(20000, (SOAK * 1000) / 4)); samples.push(await mem()); }
      out.soak = samples.map((x) => `${x.kello}·${x.fps}fps·${x.heap}MB`).join(' → ');
    }
    const r = await send('Runtime.evaluate', {
      expression: `JSON.stringify({fps: document.getElementById('fps')?.textContent, kello: document.getElementById('kello')?.textContent, hudNakyy: !document.getElementById('hud')?.hidden})`,
      returnByValue: true,
    });
    try { Object.assign(out, JSON.parse(r.result.value)); } catch { /* ignore */ }
  }
} catch (e) {
  out.virheet.push('smoke-skripti: ' + e.message);
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  lopetaChrome();
}
const tila = out.tila?.valmis ? `käynnistyi ${out.lataus_s} s, ${out.aloitus ?? '?'}, ${out.fps ?? '?'} (headless), kello ${out.kello ?? '?'} (yötila testattu)${out.soak ? ' | KESTOTESTI 3×: ' + out.soak : ''}` : `EI KÄYNNISTYNYT (${out.tila?.teksti ?? 'ei tilaa'})`;
console.log(`SMOKE-CDP ${Math.round((Date.now() - t0) / 1000)} s | ${tila} | virheitä ${out.virheet.length}, 404/FAIL ${out.verkko.length}, varoituksia ${out.varoitukset}`);
for (const v of [...new Set(out.virheet)].slice(0, 6)) console.log('   ', v);
for (const v of [...new Set(out.verkko)].slice(0, 6)) console.log('    verkko:', v);
process.exit(0);
