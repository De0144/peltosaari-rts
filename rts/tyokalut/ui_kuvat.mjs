// UI-kuvat (iskut 2 / KÄSKY 5): käyttöliittymän tilat 1080p:llä ja 1440p:llä mykistetyllä headless-Chromella.
// Käyttö: OUT=/kansio node rts/tyokalut/ui_kuvat.mjs <etuliite> [1920x1080|2560x1440]
// Pohjana ilmatesti.mjs:n avaus. Oma Chrome (--mute-audio) laajalla porttivälillä,
// jotta rinnakkaisten sessioiden testit eivät osu samaan selaimeen. Kuvat otetaan pelin tilan mukaan, ei kellon.
// Käyttö: OUT=/kansio node rts/tyokalut/ilmatesti.mjs <tila> [etuliite] [talo=R24] [aika=paiva]
//   tilat: drooni | uav | a10 | pommi | palopommi | isopommi | ohjus | viive
// Tulostaa lopuksi kohdetalon tilan ja selaimen virheet (tyhjä lista = puhdas ajo).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siivoaOrvot, vartioi } from './chrome_vahti.mjs';

const [, , etu = 'ui', koko = '1920x1080'] = process.argv;
const [W, H] = koko.split('x').map(Number);
const OUT = process.env.OUT || os.tmpdir();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function avaa(w = 1280, h = 720) {
  const PORT = 21000 + Math.floor(Math.random() * 20000);
  siivoaOrvot();
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ilmatesti-'));
  const proc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${prof}`, `--remote-debugging-port=${PORT}`, `--window-size=${w},${h}`, '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', detached: true });
  const lopeta = vartioi(proc, prof);
  let sivu;
  for (let i = 0; i < 60 && !sivu; i++) { try { sivu = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(sivu.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const odottaa = new Map(), virheet = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && odottaa.has(m.id)) { odottaa.get(m.id)(m.result ?? m.error); odottaa.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') virheet.push('poikkeus: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') virheet.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; odottaa.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const arvo = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r?.result?.value ?? r?.exceptionDetails?.text; };
  const kuva = async (nimi) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }); fs.writeFileSync(path.join(OUT, `${etu}${nimi}.jpg`), Buffer.from(r.data, 'base64')); };
  const sulje = () => { try { ws.close(); } catch {} lopeta(); };
  return { send, arvo, kuva, sulje, virheet };
}

const b = await avaa(W, H);
const odota = async (ehto, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.arvo(ehto)) return true; await sleep(50); } console.log('ei ehtoa:', ehto); return false; };
const nappi = async (code, key, mod = 0) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, modifiers: mod }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, modifiers: mod }); };
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  if (!await odota('!!window.PELTOSAARI?.ilmatuki', 60000)) throw new Error('peli ei latautunut');
  await sleep(1500); await b.kuva('_1_aloitus');
  await b.arvo("try { localStorage.removeItem('peltosaari-rts-opastus'); } catch {} document.querySelector('[data-vaikeus=\"1\"]').click()");
  await sleep(3500); await b.kuva('_2_paiva');
  await nappi('KeyA', 'a', 2); await sleep(900); await b.kuva('_3_valinta');
  await b.arvo("document.getElementById('b-ohje').click()"); await sleep(700); await b.kuva('_4_ohjeet');
  await b.arvo("document.getElementById('ohje').click()"); await sleep(300);
  await b.arvo("window.PELTOSAARI.asetaAika('yo')"); await sleep(2500); await b.kuva('_5_yo');
  await b.arvo("window.PELTOSAARI.asetaAika('paiva'); window.PELTOSAARI.peli.hiekka = true; window.PELTOSAARI.ilmatuki.aloitaDrooni()"); await sleep(2500); await b.kuva('_6_uav');
  await nappi('Escape', 'Escape'); await sleep(800);
  await b.arvo("window.PELTOSAARI.peli.loppu = { voitto: true, aika: window.PELTOSAARI.peli.aika }"); await sleep(7000); await b.kuva('_7_loppu');
} catch (e) { console.log('KESKEYTYI:', e.message); }
console.log('virheet:', JSON.stringify(b.virheet.slice(0, 8)));
b.sulje();
