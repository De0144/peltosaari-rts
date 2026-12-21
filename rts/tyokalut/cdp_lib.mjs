// Pieni CDP-apukirjasto valvojan kuvakaappauksille (ei kosketa käyttäjän selainta)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siivoaOrvot, vartioi } from './chrome_vahti.mjs';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function avaa({ w = 1600, h = 900 } = {}) {
  const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const PORT = 9800 + Math.floor(Math.random() * 150);
  siivoaOrvot();
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'valvoja-shot-'));
  const proc = spawn(CH, ['--headless=new', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${prof}`,
    `--remote-debugging-port=${PORT}`, `--window-size=${w},${h}`, '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', detached: true });
  const lopeta = vartioi(proc, prof);
  const getJson = async (p) => { for (let i = 0; i < 60; i++) { try { return await (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); } catch { await sleep(250); } } throw new Error('CDP ei vastaa'); };
  const page = (await getJson('/json')).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const virheet = []; const kuuntelijat = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    for (const f of kuuntelijat) f(m);   // CDP events, e.g. Page.screencastFrame (traileri.mjs)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') virheet.push('poikkeus: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') virheet.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const arvo = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r?.result?.value ?? r?.exceptionDetails?.text; };
  const kuva = async (tiedosto) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }); fs.writeFileSync(tiedosto, Buffer.from(r.data, 'base64')); };
  const sulje = () => { try { ws.close(); } catch {} lopeta(); };
  return { send, arvo, kuva, sulje, virheet, kuuntele: (f) => kuuntelijat.push(f) };
}
