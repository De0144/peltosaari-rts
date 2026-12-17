// Hiljainen headless-testi ilma-aseille ja iskuille (rts-drooni). Oma Chrome (--mute-audio) laajalla porttivälillä,
// jotta rinnakkaisten sessioiden testit eivät osu samaan selaimeen. Kuvat otetaan pelin tilan mukaan, ei kellon.
// Käyttö: OUT=/kansio node rts/tyokalut/ilmatesti.mjs <tila> [etuliite] [talo=R24] [aika=paiva]
//   tilat: drooni | uav | a10 | pommi | palopommi | isopommi | ohjus | viive
// Tulostaa lopuksi kohdetalon tilan ja selaimen virheet (tyhjä lista = puhdas ajo).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siivoaOrvot, vartioi } from './chrome_vahti.mjs';

const [, , tila = 'ohjus', etu = tila[0].toUpperCase(), taloId = 'R24', aika = 'paiva'] = process.argv;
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

const b = await avaa();
const odota = async (ehto, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.arvo(ehto)) return true; await sleep(25); } console.log('ei ehtoa:', ehto); return false; };
const sarja = async (ehdot) => { let n = 1; for (const e of ehdot) { await odota(e); await b.kuva(n++); } };
const hiiri = (tyyppi, x, y, button = 'left') => b.send('Input.dispatchMouseEvent', { type: tyyppi, x, y, button, buttons: tyyppi === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const nappi = async (code, key) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key }); };
const ruudulle = async (lauseke) => JSON.parse(await b.arvo(`(() => { const P = window.PELTOSAARI, p = ${lauseke}; const v = P.kamera.position.clone().set(p.x, p.y, p.z).project(P.kamera); return JSON.stringify({ x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }); })()`));

try {
  await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
  if (!await odota('!!window.PELTOSAARI?.ilmatuki', 60000)) throw new Error('peli ei latautunut: ' + await b.arvo("document.getElementById('lataus-teksti')?.textContent"));
  await b.arvo("document.querySelector('[data-vaikeus=\"1\"]').click()");
  await b.arvo(`window.PELTOSAARI.asetaAika('${aika}')`);
  await sleep(800);
  // sandbox, target building, its facade point seen from the south, enemies beside it, own men with a line of sight
  console.log(await b.arvo(`(() => { const P = window.PELTOSAARI, k = P.kartta; P.peli.hiekka = true; P.komentaja.paivita = () => {};
    const t = k.taloLista.find((t) => t.id === '${taloId}'); const y = t.korkeus * 0.6, h = k.osuma(t.x + 12, y, t.z + 60, t.x, y, t.z, null, true);
    window.__t = h.talo; window.__k = { x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: h.talo, normaali: h.normaali.clone() };
    const aseta = (lista, x, z) => lista.forEach((s, i) => { const q = P.navi.lahin(x + (i % 5) * 2, z + Math.floor(i / 5) * 2, 20); if (q) { s.x = q.x; s.z = q.z; s.polku = null; s.kasky = null; } });
    aseta(P.peli.sotilaat.filter((s) => s.puoli === 1), h.piste.x + 8, h.piste.z + 14);
    aseta(P.peli.sotilaat.filter((s) => s.puoli === 0 && !s.talo).slice(0, 5), h.piste.x + 6, h.piste.z + 42);
    P.rtsk.katso(h.piste.x, h.piste.z + 10); window.__o = P.ilmatuki.ohjus; window.__i = () => P.ilmatuki.iskukamera.c;
    return 'kohde ' + h.talo.id + ' (' + h.talo.korkeus.toFixed(0) + ' m), maalittaja ' + (window.__o.maalittaja(window.__k) ? 'on' : 'EI'); })()`));
  await sleep(1200);

  if (tila === 'drooni') {
    await b.arvo('window.PELTOSAARI.peli.hiekka = false; window.PELTOSAARI.peli.puolet[0].tarvikkeet = 5000; window.PELTOSAARI.ilmatuki.aloitaDrooni()');
    await sleep(2500); await b.kuva(1);
    let p = await ruudulle('({ x: window.__t.x, y: window.__t.korkeus, z: window.__t.z })');
    await hiiri('mouseMoved', p.x, p.y, 'none'); await sleep(900);
    await hiiri('mousePressed', p.x, p.y); await sleep(100); await hiiri('mouseReleased', p.x, p.y);      // Hellfire onto the roof
    await sleep(900); await b.kuva(2);
    await odota('!window.PELTOSAARI.ilmatuki.drooni.ammukset.length'); await sleep(120); await b.kuva(3);
    await sleep(500); await b.kuva(4); await sleep(1600); await b.kuva(5);
    await nappi('Digit2', '2');
    p = await ruudulle('({ x: window.__k.x + 10, y: 0, z: window.__k.z + 15 })');
    await hiiri('mouseMoved', p.x, p.y, 'none'); await sleep(900);
    await hiiri('mousePressed', p.x, p.y);                                                                  // 30 mm, trigger held
    await sleep(1800); await b.kuva(6);                                                                     // shells on their way down, nothing has landed yet
    await odota('window.PELTOSAARI.ilmatuki.drooni.viimeisinViive > 0'); await sleep(700); await b.kuva(7);
    console.log('viive laukauksesta ensimmäiseen osumaan (s):', await b.arvo('window.PELTOSAARI.ilmatuki.drooni.viimeisinViive.toFixed(2)'));
    await hiiri('mouseMoved', p.x + 110, p.y - 40, 'left'); await sleep(1500); await b.kuva(8);             // walk the fire sideways
    await hiiri('mouseReleased', p.x + 110, p.y - 40);
    await nappi('KeyZ', 'z'); await sleep(1600); await b.kuva(9);
    console.log(await b.arvo("(() => { const P = window.PELTOSAARI, d = P.ilmatuki.drooni; return JSON.stringify({ hellfire: d.hellfire, ptr: d.ptr, kuumia: d.kuumat.count, kuolleita: P.peli.sotilaat.filter((s) => s.tila === 'kuollut').length }); })()"));
    await nappi('Escape', 'Escape'); await sleep(1200);
    console.log('poistuttu:', await b.arvo("JSON.stringify({ paalla: window.PELTOSAARI.ilmatuki.drooni.paalla, fov: window.PELTOSAARI.kamera.fov, hud: getComputedStyle(document.getElementById('hud')).display })"));
  } else if (tila === 'raskas') {   // frame times through a heavy strike series: big bomb + A-10 + 2 missiles within 20 s
    if (process.env.MITTAA) console.log('ajastetaan:', await b.arvo(`(() => { const P = window.PELTOSAARI, T = window.__aj = {}; let n = 0;
      const kaari = (o, nimi, m) => { const f = o?.[m]; if (typeof f !== 'function' || f.__k) return; const g = function (...a) { const t0 = performance.now(); try { return f.apply(this, a); } finally { const d = performance.now() - t0; const k = T[nimi + '.' + m] ||= { max: 0, sum: 0, at: 0 }; k.sum += d; if (d > k.max) { k.max = d; k.at = P.peli.aika; } } }; g.__k = 1; o[m] = g; n++; };
      for (const [nimi, o] of Object.entries(P)) if (o && typeof o === 'object') for (const m of ['paivita', 'romahda', 'rajahdys', '_rajahda', 'askel', '_osu', '_vaiheet', '_ikkunat', '_jattiosuma', '_tykinosuma', 'lisaaReika', 'render', 'piirra']) kaari(o, nimi, m);
      kaari(P.ilmatuki.ohjus, 'ohjus', '_osu'); kaari(P.ilmatuki.ohjus, 'ohjus', '_vaiheet'); kaari(P.ilmatuki.ohjus, 'ohjus', 'paivita'); kaari(P.peli.iskut, 'iskut', 'paivita'); kaari(P.peli.iskut, 'iskut', '_jattiosuma'); kaari(P.ef, 'ef', 'paivita'); kaari(P.renderer, 'renderer', 'render');
      return n; })()`));
    await b.arvo(`(() => { const P = window.PELTOSAARI, ajat = window.__ajat = [], tap = window.__tap = []; let ed = performance.now(); ${process.env.LAATU_VAPAA ? '' : "if (P.laatu) P.laatu.tapa = 'mittaus';"}   // the quality guard's own steps (shader recompiles) are not what is measured
      window.__huippu = { savu: 0, pilvet: 0, tuli: 0 };
      const silmukka = (t) => { ajat.push([t - ed, P.peli.aika]); ed = t; const h = window.__huippu; h.savu = Math.max(h.savu, P.ef.savu.n); h.pilvet = Math.max(h.pilvet, P.ef.pilvet.n); h.tuli = Math.max(h.tuli, P.ef.tuli.n); if (!window.__seis) requestAnimationFrame(silmukka); }; requestAnimationFrame(silmukka);
      const muut = P.kartta.taloLista.filter((t) => t !== window.__t && !t.romahtanut && t.korkeus > 8).map((t) => ({ t, d: Math.hypot(t.x - window.__t.x, t.z - window.__t.z) })).filter((q) => q.d > 60 && q.d < 160).sort((a, b) => a.d - b.d);
      window.__m = muut.map((q) => q.t);
      const osat = '${process.env.OSAT || 'iao'}';
      if (osat.includes('i')) { P.peli.kaytaTuki(0, 'isopommi', window.__t.x, window.__t.z); tap.push(['isopommi tilattu', P.peli.aika]); }
      if (osat.includes('a')) { P.peli.kaytaTuki(0, 'a10', window.__m[0].x, window.__m[0].z); tap.push(['a10 tilattu', P.peli.aika]); }
      const ammu = (talo, nimi) => { const y = talo.korkeus * 0.6, h = P.kartta.osuma(talo.x + 10, y, talo.z + 60, talo.x, y, talo.z, null, true); if (h) { P.ilmatuki.ohjus.laukaise({ x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: h.talo, normaali: h.normaali.clone() }, false); tap.push([nimi, P.peli.aika]); } };
      if (osat.includes('o')) setTimeout(() => ammu(window.__m[1] || window.__m[0], 'ohjus 1'), 4000);  if (osat.includes('o')) setTimeout(() => ammu(window.__m[2] || window.__m[0], 'ohjus 2'), 7000);
      return 'ok ' + muut.length; })()`);
    for (const [ms, n] of [[5000, 1], [5000, 2], [5000, 3], [5000, 4], [4000, 5]]) { await sleep(ms); if (!process.env.EIKUVIA) await b.kuva(n); }
    console.log(await b.arvo(`(() => { const P = window.PELTOSAARI; window.__seis = true; const a = window.__ajat.slice(5).map((q) => q[0]), j = a.slice().sort((x, y) => x - y), med = j[j.length >> 1];
      const piikit = window.__ajat.slice(5).filter((q) => q[0] > 2 * med).sort((x, y) => y[0] - x[0]).slice(0, 10).map((q) => q[0].toFixed(0) + 'ms@' + q[1].toFixed(1));
      const aj = Object.entries(window.__aj || {}).sort((x, y) => y[1].max - x[1].max).slice(0, 12).map(([k, v]) => k + ' max ' + v.max.toFixed(0) + 'ms@' + v.at.toFixed(1) + ' sum ' + v.sum.toFixed(0));
      return JSON.stringify({ laatu: { loki: P.laatu.loki, esilammitys: P.laatu.esilammitys }, huippu: window.__huippu, aj, ruutuja: a.length, mediaani: med.toFixed(1), p95: j[Math.floor(j.length * 0.95)].toFixed(1), max: j[j.length - 1].toFixed(0), yli2x: a.filter((x) => x > 2 * med).length, piikit, tapahtumat: window.__tap.map((q) => q[0] + '@' + q[1].toFixed(1)) }); })()`));
  } else if (tila === 'uav') {   // the look: lock, zoom step and refocus, laser-guided Hellfire on a man, BHOT
    await b.arvo('window.PELTOSAARI.peli.hiekka = false; window.PELTOSAARI.peli.puolet[0].tarvikkeet = 5000; window.PELTOSAARI.ilmatuki.aloitaDrooni()');
    await sleep(2500); await b.kuva(1);
    const vih = "window.PELTOSAARI.peli.sotilaat.find((s) => s.puoli === 1 && s.tila !== 'kuollut' && !s.talo)";
    let p = await ruudulle(`(() => { const s = ${vih}; return { x: s.x, y: 1, z: s.z }; })()`);
    await hiiri('mouseMoved', p.x, p.y, 'none'); await sleep(700);
    await nappi('KeyF', 'f'); await sleep(1800); await b.kuva(2);
    console.log('lukko:', await b.arvo("(() => { const L = window.PELTOSAARI.ilmatuki.drooni.lukko; return L ? (L.u ? 'mies ' + L.u.id : 'piste') : 'EI'; })()"));
    await nappi('KeyZ', 'z'); await sleep(60); await b.kuva(3);                 // the lens step: blurred
    await sleep(900); await b.kuva(4);                                          // refocused
    await nappi('Digit1', '1'); await nappi('Space', ' '); await sleep(1500); await b.kuva(5);   // Hellfire riding the laser
    await odota('!window.PELTOSAARI.ilmatuki.drooni.ammukset.length'); await sleep(150); await b.kuva(6);
    await sleep(2200); await b.kuva(7);
    await nappi('KeyT', 't'); await sleep(900); await b.kuva(8);
    await nappi('KeyF', 'f'); await nappi('KeyZ', 'z'); await sleep(900); await b.kuva(9);
    console.log(await b.arvo("(() => { const P = window.PELTOSAARI, d = P.ilmatuki.drooni; return JSON.stringify({ hellfire: d.hellfire, lukko: !!d.lukko, kuolleita: P.peli.sotilaat.filter((s) => s.tila === 'kuollut').length, hud: document.querySelector('#drooni .oikea')?.textContent }); })()"));
    await nappi('Escape', 'Escape'); await sleep(800);
  } else if (tila === 'ohjus' || tila === 'viive') {
    if (process.env.SAVU) {   // a smoke screen across the laser's line, to see the beam in it
      console.log('savu:', await b.arvo(`(() => { const P = window.PELTOSAARI, m = window.__o.maalittaja(window.__k)?.u; if (!m) return 'ei maalittajaa'; const x = (m.x + window.__k.x) / 2, z = (m.z + window.__k.z) / 2;
        P.ef.lahde({ laji: 'savuverho', x, y: 0, z, sade: 3, teho: 1, kesto: 40 }); P.peli.savut.push({ x, z, r: 8, loppu: P.peli.aika + 40 }); return 'verho ' + x.toFixed(0) + ',' + z.toFixed(0); })()`));
      await sleep(5000);
    }
    console.log('laukaisu:', await b.arvo(`(() => { try { window.__o.laukaise({ ...window.__k, viive: ${tila === 'viive'} }, true); document.getElementById('ohjus-palkit').hidden = false; return 'ok, lennossa ' + window.__o.lennot.length + ', kamera ' + window.__o.kamera; } catch (e) { return String(e.stack).slice(0, 400); } })()`));
    const katto = "(() => { const t = window.__t, m = [...t.yla, ...t.koko][0]; return 'katon skaala ' + m.scale.y.toFixed(4); })()";
    if (tila === 'ohjus') await sarja(['window.__o.lennot[0]?.t > 1.2', 'window.__o.lennot[0]?.t > 3.4', 'window.__o.lennot[0]?.t > 5.3', 'window.__o.kam?.osui > 0.12', 'window.__o.kam?.osui > 0.55', 'window.__o.kam?.osui > 1.2', 'window.__o.kam?.osui > 2.2', 'window.__o.kam?.osui > 4.2']);
    else {
      await sarja(['window.__o.lennot[0]?.t > 5.3', 'window.__o.kam?.osui > 0.35', 'window.__o.kam?.toinen > 0.1']);
      for (const [e, n] of [['window.__o.kam?.toinen > 0.7', 4], ['window.__o.kam?.toinen > 1.5', 5], ['window.__o.kam?.toinen > 3.2', 6]]) { await odota(e); await b.kuva(n); console.log(e.slice(-12), await b.arvo(katto)); }
    }
    await odota('!window.__o.kam'); await sleep(2500); await b.kuva(9); console.log('lopuksi', await b.arvo(katto));
    if (tila === 'ohjus') {   // the multi-phase break-up, run directly on the facade whatever the missile hit
      console.log('vaiheet:', await b.arvo("(() => { try { const t = window.__t; window.__r0 = t.reiat.length; window.__o._vaiheet(t, new window.__k.normaali.constructor(window.__k.x, window.__k.y, window.__k.z), window.__k.normaali); return 'ajossa, ajastimia ' + window.__o.viiveet.length; } catch (e) { return String(e.stack).slice(0, 400); } })()"));
      await sleep(1300); await b.kuva('v1'); await sleep(1500); await b.kuva('v2'); await sleep(1800);
      console.log('vaiheiden jälkeen:', await b.arvo("JSON.stringify({ reikia: window.__r0 + ' -> ' + window.__t.reiat.length, palat: window.__t.palat?.length, ajastimia: window.__o.viiveet.length })"));
    }
  } else {
    console.log('tilattu:', await b.arvo(`window.PELTOSAARI.peli.kaytaTuki(0, '${tila}', window.__t.x, window.__t.z)`));
    await sleep(4500); await b.kuva(1);                                                                      // marker smoke and the approach line
    await odota('!!window.__i()'); await sleep(1600); await b.kuva(2);
    await sarja([]);
    const ehdot = tila === 'a10' ? ['window.__i()?.k.s > -200', 'window.__i()?.k.s > -150', 'window.__i()?.k.s > -90', 'window.__i()?.k.s > -20', 'window.__i()?.osui > 1.2', 'window.__i()?.osui > 3.5']
      : tila === 'palopommi' ? ['!!window.__i()?.pommi', 'window.__i()?.osui > 0.2', 'window.__i()?.osui > 1.2', 'window.__i()?.osui > 2.4', 'window.__i()?.osui > 4', 'window.__i()?.osui > 5']
        : ['!!window.__i()?.pommi', 'window.__i()?.pommi?.t / window.__i()?.pommi?.kesto > 0.4', 'window.__i()?.osui > 0.12', 'window.__i()?.osui > 0.7', 'window.__i()?.osui > 2', 'window.__i()?.osui > 4'];
    let n = 3;
    for (const e of ehdot) { await odota(e); await b.kuva(n++); }
    await odota('!window.__i()'); await sleep(1500); await b.kuva(9);
  }
  console.log(await b.arvo("JSON.stringify({ talo: window.__t.id, hp: Math.round(window.__t.hp), max: Math.round(window.__t.hpMax), palat: window.__t.palat?.length, palot: window.__t.palot.length, romahti: window.__t.romahtanut, fps: document.getElementById('fps').textContent })"));
} catch (e) { console.log('TESTI KESKEYTYI:', e.message); }
console.log('virheet:', JSON.stringify(b.virheet.slice(0, 8)));
b.sulje();
