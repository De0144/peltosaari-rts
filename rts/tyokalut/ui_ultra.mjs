// UI-alueen testit (Ultra 23.12.): oikea sarake, minikartta, loppukortti, vinkit ja klikkauspalaute, ikonit.
// Mykistetty headless-Chrome omalla profiililla (ei käyttäjän selainta eikä sovelluksen selainpaneelia).
// Käyttö: OUT=/kansio node rts/tyokalut/ui_ultra.mjs <testi> [koko=1920x1080] [polku=rts] [lisä]
//   sarake            26 lisäryhmää: #oikea mahtuu ikkunaan, sisältö ei valu laatikon yli (alle 800 px:n ikkunassa
//                     koko sarake vierii), #joukot vierii, viimeinen siru valitsee ryhmän, korttien nimet eivät
//                     katkea, pilkku korostaa Ohjus-kortin (vain rts)
//   minikartta [sek]  bottitaistelu sek s, minikartan kuva, piirtoaika (100 kutsua), pohjan rakennusaika,
//                     päämajan vinoneliön klikkaus → R34
//   loppu [voitto|tappio]  loppuruudun opasiteetti ajan funktiona (välähdys?), näkymätön kortti ei ota klikkauksia
//                     (oikea klikkaus napin kohtaan 0,8 s:n kohdalla), kuva elokuvatilassa, napit, elokuvasta
//                     poistuminen näppäimellä (kortti pysyy näkyvissä), PELAA UUDELLEEN
//   vinkit            vinkki Jättipommin päällä, latautuvan tuen sekunnit, kielto-klikkaus, Z-valinta, title-attribuutit
//   ikonit            kameranauhan, yläpalkin ja aloitusruudun rajatut kuvat + nappien toiminta
// Tulostaa mittaukset ja selaimen virheet (tyhjä lista = puhdas ajo). Kuvat: OUT/ui_<testi>_<koko>*.jpg
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { siivoaOrvot, vartioi } from './chrome_vahti.mjs';

const [, , TESTI = 'sarake', KOKO = '1920x1080', POLKU = 'rts', LISA = ''] = process.argv;
const [W, H] = KOKO.split('x').map(Number);
const OUT = process.env.OUT || os.tmpdir();
const URL_ = process.env.URL || `http://localhost:8770/${POLKU}/`;
const DPR = +(process.env.DPR || 1);   // DPR=2: a Retina screen like the user's MacBook (minimap canvas at 2.25–3x)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('AIKAKATKAISU'); process.exit(2); }, +(process.env.RAJA || 420) * 1000);   // never hang

async function avaa(w, h) {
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
  let id = 0; const odottaa = new Map(), virheet = [], loki = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && odottaa.has(m.id)) { odottaa.get(m.id)(m.result ?? m.error); odottaa.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') virheet.push('poikkeus: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled') {
      const txt = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200);
      if (m.params.type === 'error') virheet.push('console.error: ' + txt); else loki.push(txt);
    }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; odottaa.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: DPR, mobile: false });
  const arvo = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r?.result?.value ?? r?.exceptionDetails?.exception?.description ?? r?.exceptionDetails?.text; };
  const kuva = async (nimi, clip) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = path.join(OUT, `ui_${TESTI}_${KOKO}${DPR !== 1 ? '@' + DPR : ''}${POLKU === 'rts' ? '' : '_' + POLKU}${nimi}.jpg`); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
  const sulje = () => { try { ws.close(); } catch {} lopeta(); };
  return { send, arvo, kuva, sulje, virheet, loki };
}

const b = await avaa(W, H);
const odota = async (ehto, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.arvo(ehto)) return true; await sleep(100); } console.log('EI EHTOA:', ehto); return false; };
const nappi = async (code, key, mod = 0) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, modifiers: mod, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, modifiers: mod }); };
const hiiri = (type, x, y, button = 'none', extra = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1, ...extra });
const klikkaa = async (x, y) => { await hiiri('mouseMoved', x, y); await hiiri('mousePressed', x, y, 'left', { buttons: 1 }); await sleep(40); await hiiri('mouseReleased', x, y, 'left'); };
const keski = async (sel) => JSON.parse(await b.arvo(`JSON.stringify((() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } : null; })())`));
const tulos = (nimi, ok, tieto = '') => console.log(`${ok ? 'OK  ' : 'VIKA'} ${nimi}${tieto ? ' – ' + tieto : ''}`);

async function aloita({ ohjeOhi = true } = {}) {
  await b.send('Page.navigate', { url: URL_ });
  if (!await odota('!!window.PELTOSAARI?.hud', 90000)) throw new Error('peli ei latautunut');
  if (POLKU === 'rts') await odota('!!window.PELTOSAARI?.ilmatuki', 20000);
  await sleep(1200);
  await b.arvo(`try { localStorage.setItem('peltosaari-rts-opastus', '${ohjeOhi ? 'ohi' : ''}'); } catch {} document.querySelector('#aloitus [data-vaikeus="1"]').click()`);
  await odota(`document.getElementById('aloitus').hidden`, 20000);
  await sleep(1500);
}

try {
  if (TESTI === 'sarake') {
    await aloita();
    const n = await b.arvo(`(async () => { const { RYHMAT } = await import('/${POLKU}/src/saannot.js'); const P = window.PELTOSAARI.peli; for (let i = 0; i < 26; i++) P.synny(0, RYHMAT[i % 7]); return P.ryhmat.filter((r) => r.puoli === 0 && r.elossa.length).length; })()`);
    await sleep(1500);
    const m = JSON.parse(await b.arvo(`JSON.stringify((() => {
      const oe = document.getElementById('oikea'), o = oe.getBoundingClientRect(), k = document.getElementById('joukot');
      // content, not just the column box: the panels (and #joukot inside its panel) can run past the box
      const sisalto = Math.round(Math.max(...[...oe.children, k].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.getBoundingClientRect().bottom)));
      const vierii = getComputedStyle(oe).overflowY === 'auto' && oe.scrollHeight > oe.clientHeight;
      const nimet = [...document.querySelectorAll('#oikea .kortti')].map((c) => { const r = c.getBoundingClientRect(), n = c.querySelector('.ni').getBoundingClientRect(); return { nimi: c.querySelector('.ni').textContent, ok: n.left >= r.left + 0.5 && n.right <= r.right - 0.5, yli: Math.round(Math.max(r.left - n.left, n.right - r.right) * 10) / 10, rivi: Math.round(r.top), sar: Math.round(r.left) }; });
      return { uiz: getComputedStyle(document.documentElement).getPropertyValue('--uiz'), oikeaBottom: Math.round(o.bottom), sisalto, vierii, ikkuna: innerHeight, scroll: [k.scrollHeight, k.clientHeight], sirut: document.querySelectorAll('.jchip').length, nimet };
    })())`));
    console.log('ryhmiä', n, 'uiz', m.uiz, 'sirut', m.sirut);
    tulos('#oikea-laatikko mahtuu ikkunaan', m.oikeaBottom <= m.ikkuna, `alareuna ${m.oikeaBottom} / ${m.ikkuna}`);
    // under 800 px the whole column scrolls (style.css media query): content past the box is fine only then
    tulos('sisältö mahtuu laatikkoon tai koko sarake vierii', m.sisalto <= m.oikeaBottom + 1 || m.vierii, m.vierii ? `sarake vierii (sisältö ${m.sisalto})` : `sisällön alareuna ${m.sisalto} / laatikko ${m.oikeaBottom}`);
    tulos('#joukot vierii tai mahtuu kokonaan', m.scroll[0] > m.scroll[1] || m.vierii || m.sisalto <= m.ikkuna, m.scroll[0] > m.scroll[1] ? `vierii: scrollHeight ${m.scroll[0]} > clientHeight ${m.scroll[1]}` : m.vierii ? 'koko sarake vierii' : `kaikki ${m.sirut} sirua näkyvissä`);
    const yli = m.nimet.filter((q) => !q.ok);
    tulos('korttien nimet mahtuvat', !yli.length, yli.map((q) => `${q.nimi} +${q.yli}px`).join(', ') || `${m.nimet.length} korttia`);
    const tuki = m.nimet.filter((q) => ['Raketti-isku', 'A-10 Warthog', 'Syöksypommi', 'Palopommit', 'Jättipommi', 'Savuverho', 'Ohjus', 'UAV · Hellfire'].includes(q.nimi));
    const rivit = [...new Set(tuki.map((q) => q.rivi))];
    console.log('TUKI-rivit:', rivit.map((r) => tuki.filter((q) => q.rivi === r).map((q) => q.nimi).join(' | ')).join('  //  '));
    await b.kuva('');
    // the last chip: scroll it into view, it is the topmost element there, a real click selects its squad
    await b.arvo(`(() => { const s = [...document.querySelectorAll('#joukot .jchip')].pop(); s.scrollIntoView({ block: 'nearest' }); return 1; })()`);
    await sleep(300);
    const s = JSON.parse(await b.arvo(`JSON.stringify((() => { const s = [...document.querySelectorAll('#joukot .jchip')].pop(), r = s.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; window.__siru = s; return { x, y, paalla: y > 0 && y < innerHeight && document.elementFromPoint(x, y)?.closest('.jchip') === s, kutsu: s._r.kutsu }; })())`));
    await klikkaa(s.x, s.y); await sleep(400);
    const val = await b.arvo(`(() => { const r = window.__siru._r; const h = window.PELTOSAARI.hud; return h.valitut.size === r.elossa.length && r.elossa.every((u) => h.valitut.has(u)); })()`);
    tulos('viimeinen siru klikattavissa ja valitsee', s.paalla && val, `${s.kutsu}: päällimmäinen ${s.paalla}, valittu ${val}`);
    await b.kuva('_vieritetty');
    if (POLKU === 'rts') {
      await b.arvo(`window.PELTOSAARI.hud.valitse([])`);
      await nappi('Comma', ','); await sleep(700);
      const oh = await b.arvo(`document.querySelector('[data-ilma="ohjus"]').classList.contains('valittu')`);
      tulos('pilkku korostaa Ohjus-kortin', oh === true);
      await b.kuva('_ohjus');
      await nappi('Escape', 'Escape'); await sleep(300);
    }
  } else if (TESTI === 'minikartta') {
    await aloita();
    const sek = +(LISA || 40);
    const pohja = await odota('window.PELTOSAARI.hud.mkMaski', 15000);
    console.log('maskipohja', pohja ? `${await b.arvo('window.PELTOSAARI.hud.mkMaski.w')}×${await b.arvo('window.PELTOSAARI.hud.mkMaski.h')}, rakennus ${await b.arvo('window.PELTOSAARI.hud.mkPohjaMs')} ms` : 'PUUTTUU', '| loki:', b.loki.filter((l) => l.includes('minikartta')).join(' / '));
    // a bot plays our side at 3x so both sides spread out, then: two collapsed buildings (one of them L-shaped) and a fire
    await b.arvo(`(async () => { const { Komentaja } = await import('/${POLKU}/src/komentaja.js'); const { SIM_ASKEL } = await import('/${POLKU}/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); window.__bot = setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
    await sleep(sek * 1000);
    await b.arvo(`(() => { clearInterval(window.__bot); document.querySelector('button[data-nopeus="1"]')?.click(); const P = window.PELTOSAARI, t = P.kartta.taloLista;
      const valitse = (id) => t.find((q) => q.id === id);
      for (const id of ['R57', 'R48']) { const q = valitse(id); if (q && !q.romahtanut) P.tuho.romahda(q); }
      const pal = valitse('R59') || t[5]; if (pal && !pal.romahtanut) P.tuho._sytyta(pal, 0.5);
      return 1; })()`);
    await sleep(2500);
    const mk = await keski('#mk-kanvas');
    const rajaa = { x: mk.l - 4, y: mk.t - 4, width: mk.w + 8, height: mk.h + 8 };
    await b.kuva('', null); await b.kuva('_rajaus', rajaa);
    // another camera turn: the P and the diamonds turn with the map
    await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kierto = k.kiTavoite = 0.6; return 1; })()`); await sleep(800);
    await b.kuva('_kierto', rajaa);
    await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kierto = k.kiTavoite = 0; return 1; })()`); await sleep(800);
    await b.kuva('_pohjoinen', rajaa);
    await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kierto = k.kiTavoite = Math.PI / 2; return 1; })()`); await sleep(600);
    // draw time: 100 calls (JS only), and 100 calls with one forced flush at the end (rasterisation included)
    const aika = JSON.parse(await b.arvo(`JSON.stringify((() => { const h = window.PELTOSAARI.hud, g = h.mk;
      h._piirraMinikartta(); g.getImageData(0, 0, 1, 1);
      let t0 = performance.now(); for (let i = 0; i < 100; i++) h._piirraMinikartta(); const js = (performance.now() - t0) / 100;
      t0 = performance.now(); for (let i = 0; i < 100; i++) h._piirraMinikartta(); g.getImageData(0, 0, 1, 1); const kaikki = (performance.now() - t0) / 100;
      return { js: Math.round(js * 1000) / 1000, kaikki: Math.round(kaikki * 1000) / 1000, yksikot: window.PELTOSAARI.peli.yksikot().filter((u) => u.tila !== 'kuollut').length };
    })())`));
    tulos('_piirraMinikartta alle 0,5 ms (100 kutsun ka., performance.now)', aika.js < 0.5, `JS ${aika.js} ms (headlessin ohjelmistorasterointi mukaan ${aika.kaikki} ms; oikealla GPU:lla rasterointi ei ole pääsäikeellä), ${aika.yksikot} yksikköä`);
    // the headquarters diamond, clicked: back to R34 within 6 m
    const kl = JSON.parse(await b.arvo(`JSON.stringify((() => { const h = window.PELTOSAARI.hud, t = window.PELTOSAARI.peli.puolet[0].paamaja, c = document.getElementById('mk-kanvas').getBoundingClientRect();
      const U = (t.x - (${-348})) / 1140 * h.mkW - h.mkW / 2, V = (t.z - (${-372})) / 748 * h.mkH - h.mkH / 2, k = h.rtsk.kierto, co = Math.cos(k), si = Math.sin(k);
      const cx = 150 + co * U - si * V, cy = 150 + si * U + co * V;
      const e = { clientX: c.left + cx / 300 * c.width, clientY: c.top + cy / 300 * c.height }, p = h._mkMaailmaan(e);
      return { id: t.id, d: Math.round(Math.hypot(p.x - t.x, p.z - t.z) * 10) / 10 }; })())`));
    tulos('päämajan vinoneliön klikkaus osuu päämajaan', kl.d <= 6, `${kl.id}, ero ${kl.d} m`);
    // collapsed and burning buildings: outline or bounding box, and where they are in the last crop (kierto pi/2)
    const polku = await b.arvo(`(() => { const h = window.PELTOSAARI.hud, c = document.getElementById('mk-kanvas').getBoundingClientRect(), k = h.rtsk.kierto, co = Math.cos(k), si = Math.sin(k);
      const t = window.PELTOSAARI.kartta.taloLista.filter((q) => q.romahtanut || q.palot?.length);
      return t.map((q) => { const U = (q.x + 348) / 1140 * h.mkW - h.mkW / 2, V = (q.z + 372) / 748 * h.mkH - h.mkH / 2;
        return q.id + (q.romahtanut ? ' sortunut' : ' palaa') + ':' + (h._mkPolut.get(q) ? 'muoto' : 'bbox') + ' @' + Math.round((150 + co * U - si * V) / 300 * c.width + 4) + ',' + Math.round((150 + si * U + co * V) / 300 * c.height + 4); }).join(', '); })()`);
    console.log('sortuneet ja palavat (rajauskuvan css-px):', polku);
  } else if (TESTI === 'loppu') {
    const voitto = (LISA || 'voitto') === 'voitto';
    await aloita();
    // a short bot battle so the statistics have something in them
    await b.arvo(`(async () => { const { Komentaja } = await import('/${POLKU}/src/komentaja.js'); const { SIM_ASKEL } = await import('/${POLKU}/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); window.__bot = setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
    await sleep(+(process.env.TAISTELU || 25) * 1000);
    await b.arvo(`clearInterval(window.__bot); window.__vanha = 1; window.PELTOSAARI.peli.loppu = { voitto: ${voitto}, aika: window.PELTOSAARI.peli.aika }; 1`);
    // opacity, visibility and whether PELAA UUDELLEEN takes a click there (elementFromPoint at the button's centre)
    const loppuTila = async () => JSON.parse(await b.arvo(`JSON.stringify((() => { const l = document.getElementById('loppu'), r = l.querySelector('.ruutu')?.getBoundingClientRect(), n = l.querySelector('[data-uusinta]')?.getBoundingClientRect();
      const nx = n ? n.left + n.width / 2 : 0, ny = n ? n.top + n.height / 2 : 0;
      return { op: l.hidden ? -1 : Math.round(Number(getComputedStyle(l).opacity) * 100) / 100, vis: getComputedStyle(l).visibility, elo: document.body.classList.contains('elokuva'), x: r ? Math.round(r.left) : null,
        osuu: !!n && !!document.elementFromPoint(nx, ny)?.closest('[data-uusinta]'), nx: Math.round(nx), ny: Math.round(ny) }; })())`));
    const t1 = Date.now(), rivit = [];
    for (const t of [0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.4, 4.5, 6.0, 7.0, 8.0, 9.5]) {
      while ((Date.now() - t1) / 1000 < t) await sleep(25);
      rivit.push({ t, ...(await loppuTila()) });
      if (t === 0.8) await klikkaa(rivit.at(-1).nx, rivit.at(-1).ny);   // a battle click where the unseen PELAA UUDELLEEN sits
    }
    console.log('opasiteetti (H = visibility hidden, E = elokuva, * = nappi ottaa klikkauksen):', rivit.map((q) => `${q.t}s ${q.op < 0 ? 'piilo' : q.op}${q.vis === 'hidden' ? 'H' : ''}${q.elo ? 'E' : ''}${q.osuu ? '*' : ''}@${q.x}`).join(' | '));
    let nakyi = false, valahdys = false;
    for (const q of rivit) { if (q.op > 0.05) nakyi = true; else if (nakyi) valahdys = true; }
    const eka = rivit.find((q) => q.op > 0.05);
    tulos('kortti tulee esiin vain kerran (ei välähdystä)', nakyi && !valahdys, `ensimmäinen näkyvä ${eka ? eka.t + ' s' : '–'}${POLKU === 'rts' ? ', elokuva alkoi ' + (rivit.find((q) => q.elo)?.t ?? '–') + ' s' : ''}`);
    // the 2.2 s delay: unseen buttons must not take clicks (elokuva.css's own 5 s opacity-0 phase is checked apart)
    const ansa = rivit.filter((q) => q.t < 2.1 && q.osuu && q.op < 0.05), sivuSama = await b.arvo('window.__vanha === 1');
    tulos('näkymätön kortti ei ota klikkauksia 2,2 s:n viiveessä', !ansa.length && sivuSama, ansa.length ? 'nappi osuu: ' + ansa.map((q) => q.t + ' s').join(', ') : sivuSama ? 'klikkaus 0,8 s:n kohdalla meni peliin, sivu ei latautunut' : 'klikkaus latasi sivun');
    const eloAnsa = rivit.filter((q) => q.t >= 2.1 && q.elo && q.osuu && q.op < 0.05);
    if (eloAnsa.length) console.log(`tieto: elokuvan oma vaihe (elokuva.css, opacity 0 ja klikattava, oli jo ennen) ${eloAnsa[0].t}–${eloAnsa.at(-1).t} s`);
    await sleep(500);
    const m = JSON.parse(await b.arvo(`JSON.stringify((() => { const r = document.querySelector('#loppu .ruutu'), k = r.getBoundingClientRect();
      const napit = [...r.querySelectorAll('.lk-napit button')].map((n) => { const q = n.getBoundingClientRect(); return { teksti: n.innerText.replace(/\\n/g, ' / '), top: Math.round(q.top), w: Math.round(q.width), mahtuu: n.scrollWidth <= n.clientWidth }; });
      const tekstit = [...r.querySelectorAll('.lk-luvut b, .lk-luvut span, .lk-ryhmat li > *')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 20));
      return { kortti: [Math.round(k.left), Math.round(k.top), Math.round(k.right), Math.round(k.bottom)], napit, tilastot: !!r.querySelector('.tilastot'), ryhmat: r.querySelectorAll('.lk-ryhmat li').length, katkeaa: tekstit, ikkuna: [innerWidth, innerHeight] }; })())`));
    console.log('kortti', JSON.stringify(m.kortti), 'ikkuna', m.ikkuna.join('×'), 'tilastot', m.tilastot, 'ryhmärivejä', m.ryhmat);
    const [n1, n2] = m.napit;
    tulos('napit samalla rivillä ja yhtä leveät', n1 && n2 && n1.top === n2.top && Math.abs(n1.w - n2.w) <= 1, m.napit.map((n) => `${n.teksti} ${n.w}px y${n.top}`).join(' · '));
    tulos('napin teksti ei katkea', m.napit.every((n) => n.mahtuu));
    tulos('tilastoteksti ei katkea', !m.katkeaa.length, m.katkeaa.join(', '));
    tulos('kortti mahtuu ikkunaan', m.kortti[1] >= 0 && m.kortti[3] <= m.ikkuna[1], `y ${m.kortti[1]}–${m.kortti[3]} / ${m.ikkuna[1]}`);
    await b.kuva(`_${voitto ? 'voitto' : 'tappio'}`);
    if (await b.arvo(`document.body.classList.contains('elokuva')`)) {
      // leaving the end film with a key: the card stays (a CSS fade used to restart and hide it for another 2.2 s)
      await nappi('KeyQ', 'q');
      const t2 = Date.now(), jalk = [];
      for (const t of [0.1, 0.8, 1.6, 2.5]) { while ((Date.now() - t2) / 1000 < t) await sleep(25); jalk.push({ t, ...(await loppuTila()) }); }
      tulos('kortti pysyy näkyvissä, kun elokuvasta poistutaan näppäimellä', jalk.every((q) => !q.elo && q.op > 0.95 && q.osuu), jalk.map((q) => `${q.t}s ${q.op}${q.elo ? 'E' : ''}`).join(' | '));
      await b.kuva(`_${voitto ? 'voitto' : 'tappio'}_nappaimen_jalkeen`);
    }
    // PELAA UUDELLEEN: sets heti in sessionStorage and reloads; the new page starts the same game by itself
    const uusiNappi = await keski('#loppu [data-uusinta]');
    await b.arvo('window.__vanha = 1');
    await klikkaa(uusiNappi.x, uusiNappi.y);
    const uusi = await odota('!window.__vanha && !!window.PELTOSAARI?.hud', 60000);
    const alkoi = uusi && await odota(`document.getElementById('aloitus').hidden`, 20000);
    tulos('PELAA UUDELLEEN lataa sivun ja aloittaa saman pelin', uusi && alkoi, `uusi sivu ${uusi}, aloitusruutu ohitettu ${alkoi}, tallessa ${await b.arvo(`sessionStorage.getItem('peltosaari-rts-uusinta')`)}`);
  } else if (TESTI === 'vinkit') {
    await aloita();
    const vinkki = async () => JSON.parse(await b.arvo(`JSON.stringify((() => { const v = document.getElementById('vinkki'); if (!v || v.hidden) return { nakyy: false }; const r = v.getBoundingClientRect(); return { nakyy: true, teksti: v.innerText.replace(/\\n/g, ' / '), l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; })())`));
    // 1) Jättipommi costs more than we have: the tooltip says what is missing, left of the card
    const jp = await keski('[data-tuki="isopommi"]');
    await hiiri('mouseMoved', jp.x - 30, jp.y + 40); await sleep(150); await hiiri('mouseMoved', jp.x, jp.y); await sleep(320);
    let v = await vinkki();
    tulos('vinkki Jättipommin päällä', v.nakyy && /Puuttuu/.test(v.teksti) && v.r <= jp.l, v.nakyy ? `"${v.teksti}" oikea reuna ${v.r} ≤ kortin vasen ${Math.round(jp.l)}` : 'ei näy');
    await b.kuva('_jattipommi');
    // 2) a refused click: the card shakes (.kielto) and a message comes; the tooltip is back at once
    const viestit0 = await b.arvo('window.PELTOSAARI.peli.viestit.length');
    await hiiri('mousePressed', jp.x, jp.y, 'left', { buttons: 1 });
    const kielto = await b.arvo(`document.querySelector('[data-tuki="isopommi"]').classList.contains('kielto')`);
    await hiiri('mouseReleased', jp.x, jp.y, 'left'); await sleep(120);
    const viesti = await b.arvo(`(() => { const v = window.PELTOSAARI.peli.viestit; return v.length > ${viestit0} ? v[v.length - 1].teksti : ''; })()`);
    const kielto2 = await b.arvo(`document.querySelector('[data-tuki="isopommi"]').classList.contains('kielto')`);
    v = await vinkki();
    tulos('kielto-klikkaus: tärinä, viesti ja vinkki', (kielto || kielto2) && !!viesti && v.nakyy, `kielto ${kielto || kielto2}, viesti "${viesti}", vinkki ${v.nakyy}`);
    await sleep(60); await b.kuva('_kielto');
    // 3) a charging strike: seconds on the card and in the tooltip count down
    await b.arvo(`window.PELTOSAARI.peli.puolet[0].tukiAj.raketit = 40; 1`);
    const rk = await keski('[data-tuki="raketit"]');
    await hiiri('mouseMoved', rk.x, rk.y); await sleep(450);
    const s1 = { kortti: await b.arvo(`document.querySelector('[data-tuki="raketit"] .sek').textContent`), vinkki: (await vinkki()).teksti };
    await sleep(2200);
    const s2 = { kortti: await b.arvo(`document.querySelector('[data-tuki="raketit"] .sek').textContent`), vinkki: (await vinkki()).teksti };
    const luku = (s) => +(String(s).match(/(\d+) s/) || [])[1], lat = (s) => +(String(s).match(/Latautuu (\d+) s/) || [])[1];
    tulos('latautuvan tuen sekunnit laskevat (kortti ja vinkki)', luku(s2.kortti) < luku(s1.kortti) && lat(s2.vinkki) < lat(s1.vinkki), `kortti ${s1.kortti} → ${s2.kortti}, vinkki "${s1.vinkki}" → "${s2.vinkki}"`);
    await b.kuva('_lataus');
    // 4) Z: the rocket card is marked while aiming, Esc clears it (supplies and charge first)
    await b.arvo(`(() => { const P = window.PELTOSAARI.peli.puolet[0]; P.tukiAj.raketit = 0; P.tarvikkeet = Math.max(P.tarvikkeet, 900); return 1; })()`);
    await hiiri('mouseMoved', W * 0.45, H * 0.5); await sleep(300);
    await nappi('KeyZ', 'z'); await sleep(300);
    const val1 = await b.arvo(`document.querySelector('[data-tuki="raketit"]').classList.contains('valittu') && window.PELTOSAARI.hud.tila === 'raketit'`);
    await b.kuva('_tahtays');
    await nappi('Escape', 'Escape'); await sleep(250);
    const val2 = await b.arvo(`document.querySelector('[data-tuki="raketit"]').classList.contains('valittu')`);
    tulos('Z korostaa Raketti-iskun kortin, Esc poistaa', val1 === true && val2 === false, `tähtäys ${val1}, Escin jälkeen ${val2}`);
    // 5) Z while charging: no aiming, the card shakes
    await b.arvo(`window.PELTOSAARI.peli.puolet[0].tukiAj.raketit = 30; 1`);
    await nappi('KeyZ', 'z'); await sleep(60);
    const z2 = await b.arvo(`JSON.stringify({ tila: window.PELTOSAARI.hud.tila, kielto: document.querySelector('[data-tuki="raketit"]').classList.contains('kielto'), viesti: window.PELTOSAARI.peli.viestit.at(-1)?.teksti })`);
    const z2o = JSON.parse(z2);
    tulos('Z latautuvalla: ei tähtäystä, kortti tärisee', z2o.tila === null && z2o.kielto, `tila ${z2o.tila}, kielto ${z2o.kielto}, viesti "${z2o.viesti}"`);
    // 6) a purchase flashes the card; a squad chip and a top-bar button show their own tooltips
    const ost = await keski('[data-osta="kivaari"]');
    await klikkaa(ost.x, ost.y); await sleep(40);
    tulos('onnistunut osto välähtää (.ok)', await b.arvo(`document.querySelector('[data-osta="kivaari"]').classList.contains('ok')`));
    await sleep(600);
    const siru = await keski('#joukot .jchip');
    await hiiri('mouseMoved', siru.x, siru.y); await sleep(350);
    v = await vinkki();
    tulos('JOUKOT-sirun vinkki', v.nakyy && v.r <= siru.l + 1, v.teksti);
    await b.kuva('_siru');
    const tauko = await keski('[data-nopeus="0"]');
    await hiiri('mouseMoved', tauko.x, tauko.y); await sleep(350);
    v = await vinkki();
    tulos('yläpalkin napin vinkki alla', v.nakyy && v.t >= tauko.b, `"${v.teksti}" y ${v.t} ≥ ${Math.round(tauko.b)}`);
    if (POLKU === 'rts') {
      const oh = await keski('[data-ilma="ohjus"]');
      await hiiri('mouseMoved', oh.x, oh.y); await sleep(350);
      v = await vinkki();
      tulos('ILMA-ASEET-kortin vinkki', v.nakyy, v.teksti);
    }
    await hiiri('mouseMoved', W * 0.4, H * 0.5); await sleep(300);
    const jaljella = await b.arvo(`JSON.stringify({ kortit: document.querySelectorAll('#hud .kortti[title]').length, sirut: document.querySelectorAll('#hud .jchip[title]').length, vinkki: !document.getElementById('vinkki').hidden })`);
    const j = JSON.parse(jaljella);
    tulos('ei natiivi-titleä korteissa eikä siruissa, vinkki piiloon', j.kortit === 0 && j.sirut === 0 && !j.vinkki, jaljella);
  } else if (TESTI === 'ikonit') {
    await b.send('Page.navigate', { url: URL_ });
    if (!await odota('!!window.PELTOSAARI?.hud', 90000)) throw new Error('peli ei latautunut');
    await sleep(1500);
    const rajaa = async (sel, nimi, reuna = 6) => { const r = await keski(sel); if (r) await b.kuva(nimi, { x: Math.max(0, r.l - reuna), y: Math.max(0, r.t - reuna), width: r.w + 2 * reuna, height: r.h + 2 * reuna }); };
    await rajaa('#aloitus .ruutu', '_aloitus');
    await b.arvo(`try { localStorage.setItem('peltosaari-rts-opastus', 'ohi'); } catch {} document.querySelector('#aloitus [data-vaikeus="1"]').click()`);
    await odota(`document.getElementById('aloitus').hidden`, 20000); await sleep(1500);
    await rajaa('#kamerat', '_kamerat', 4);
    const yp = await keski('#ylapalkki .lohko');
    await b.kuva('_ylapalkki', { x: 0, y: 0, width: Math.ceil(yp.r + 10), height: Math.ceil(yp.b + 4) });
    // the camera buttons: hold = turn / tilt, release = stop; street level; pause; compass drag
    const kv = await keski('[data-kam="vasen"]');
    await hiiri('mouseMoved', kv.x, kv.y); await hiiri('mousePressed', kv.x, kv.y, 'left', { buttons: 1 }); await sleep(150);
    const k1 = await b.arvo('window.PELTOSAARI.rtsk.ohjaus.kierto');
    await hiiri('mouseReleased', kv.x, kv.y, 'left'); await sleep(100);
    const k2 = await b.arvo('window.PELTOSAARI.rtsk.ohjaus.kierto');
    tulos('vasen kiertonappi: pohjassa kierto 1, irti 0', k1 === 1 && k2 === 0, `${k1} → ${k2}`);
    const ka0 = await b.arvo('window.PELTOSAARI.rtsk.kaTavoite');
    const kk = await keski('[data-kam="katu"]'); await klikkaa(kk.x, kk.y); await sleep(300);
    const ka1 = await b.arvo('window.PELTOSAARI.rtsk.kaTavoite');
    tulos('katutasonappi vaihtaa kallistuksen', Math.abs(ka1 - ka0) > 0.1, `kaTavoite ${(+ka0).toFixed(2)} → ${(+ka1).toFixed(2)}`);
    await klikkaa(kk.x, kk.y); await sleep(300);
    const tk = await keski('[data-nopeus="0"]'); await klikkaa(tk.x, tk.y); await sleep(200);
    tulos('taukonappi pysäyttää pelin', (await b.arvo('window.PELTOSAARI.hud.nopeus')) === 0);
    await b.kuva('_ylapalkki_tauko', { x: 0, y: 0, width: Math.ceil(yp.r + 10), height: Math.ceil(yp.b + 4) });
    const n1 = await keski('[data-nopeus="1"]'); await klikkaa(n1.x, n1.y); await sleep(200);
    const ki0 = await b.arvo('window.PELTOSAARI.rtsk.kiTavoite');
    const ko = await keski('#kompassi');
    await hiiri('mouseMoved', ko.x, ko.y); await hiiri('mousePressed', ko.x, ko.y, 'left', { buttons: 1 });
    for (let i = 1; i <= 8; i++) { await hiiri('mouseMoved', ko.x + i * 6, ko.y, 'left', { buttons: 1 }); await sleep(20); }
    await hiiri('mouseReleased', ko.x + 48, ko.y, 'left'); await sleep(200);
    const ki1 = await b.arvo('window.PELTOSAARI.rtsk.kiTavoite');
    tulos('kompassin raahaus kiertää', Math.abs(ki1 - ki0) > 0.3, `kiTavoite ${(+ki0).toFixed(2)} → ${(+ki1).toFixed(2)}`);
    // icon-only buttons keep a name for screen readers after our tooltip has taken their title (hud.js _titleVinkiksi)
    for (const k of ['vasen', 'oikea', 'ylos', 'alas', 'pohjoinen', 'katu']) { const p = await keski(`[data-kam="${k}"]`); await hiiri('mouseMoved', p.x, p.y); await sleep(60); }
    await hiiri('mouseMoved', 600, 600);
    const animet = JSON.parse(await b.arvo(`JSON.stringify([...document.querySelectorAll('#kamerat button, #ylapalkki [data-nopeus="0"]')].map((n) => ({ k: n.dataset.kam || 'tauko', title: n.hasAttribute('title'), aria: n.getAttribute('aria-label') || '', vinkki: !!n.dataset.vinkki })))`));
    tulos('kuvakenapeilla on nimi vinkin jälkeen (aria-label)', animet.every((q) => q.aria || q.title), animet.map((q) => `${q.k}: ${q.aria ? q.aria.slice(0, 16) + '…' : q.title ? 'title' : 'EI NIMEÄ'}`).join(' · '));
    // a squad goes into the base: its chip gets the house mark
    await b.arvo(`(() => { const P = window.PELTOSAARI.peli, r = P.ryhmat.find((q) => q.puoli === 0 && !q.vaunu); P.kaskeTalo(r.elossa, P.puolet[0].paamaja); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
    const sisalla = await odota(`!!document.querySelector('.jchip.talossa')`, 45000);
    await b.arvo(`document.querySelector('button[data-nopeus="1"]')?.click()`);
    tulos('talossa-merkki sirussa', sisalla);
    await rajaa('#joukot-paneeli', '_joukot', 4);
    await b.arvo(`document.getElementById('b-ohje').click()`); await sleep(500);
    await b.kuva('_ohjeet');
  } else if (TESTI === 'hudab') {
    // HUD cost A/B: VANHA (copy with the old UI files) and UUSI side by side, measured in turns. Per call: hud.paivita(1/60)
    // + a forced style/layout (what the browser does every frame after the HUD's DOM writes); the panels and the minimap
    // refresh every 12th call (0.2 s) as in the game. Also the minimap alone (JS, and with its rasterisation forced).
    const VANHA = process.env.VANHA || 'http://localhost:8813/rts/';
    const sivut = { vanha: await avaa(W, H), uusi: b };
    const valmistele = async (s, url) => {
      await s.send('Page.navigate', { url });
      const t0 = Date.now(); while (Date.now() - t0 < 90000 && !(await s.arvo('!!window.PELTOSAARI?.hud'))) await sleep(300);
      await sleep(1500);
      await s.arvo(`try { localStorage.setItem('peltosaari-rts-opastus', 'ohi'); } catch {} document.querySelector('#aloitus [data-vaikeus="1"]').click()`);
      await sleep(2500);
      await s.arvo(`(async () => { const { RYHMAT } = await import('/rts/src/saannot.js'); const X = window.PELTOSAARI, P = X.peli; for (let i = 0; i < 20; i++) P.synny(0, RYHMAT[i % 7]);
        X.hud.valitse(P.sotilaat.filter((u) => u.puoli === 0 && u.elossa).slice(0, 25)); X.hud.nopeus = 0; X.hud._nopeusNapit(); return 1; })()`);
      await sleep(2500);
    };
    await valmistele(sivut.vanha, VANHA); await valmistele(sivut.uusi, URL_);
    const MITTAA = `(() => { const h = window.PELTOSAARI.hud, o = document.getElementById('oikea'), ts = [];
      for (let k = 0; k < 6; k++) { const t0 = performance.now(); for (let i = 0; i < 24; i++) { h.paivita(1 / 60); o.getBoundingClientRect(); } ts.push((performance.now() - t0) / 24); }
      ts.sort((a, b) => a - b); return ts[3]; })()`;
    const MK = `(() => { const h = window.PELTOSAARI.hud, g = h.mk; h._piirraMinikartta(); g.getImageData(0, 0, 1, 1);
      let t0 = performance.now(); for (let i = 0; i < 40; i++) h._piirraMinikartta(); const js = (performance.now() - t0) / 40;
      t0 = performance.now(); for (let i = 0; i < 40; i++) h._piirraMinikartta(); g.getImageData(0, 0, 1, 1); return [js, (performance.now() - t0) / 40]; })()`;
    const t = { vanha: [], uusi: [] }, mk = { vanha: [], uusi: [] };
    const N = +(LISA || 10);
    for (let k = 0; k < N; k++) for (const n of k % 2 ? ['uusi', 'vanha'] : ['vanha', 'uusi']) { t[n].push(await sivut[n].arvo(MITTAA)); mk[n].push(await sivut[n].arvo(MK)); }
    const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
    console.log(`hud.paivita + layout (ms/ruutu, mediaani ${N} purskeesta): vanha ${med(t.vanha).toFixed(3)} -> uusi ${med(t.uusi).toFixed(3)} (ero ${(med(t.uusi) - med(t.vanha)).toFixed(3)})`);
    console.log(`minikartta JS (ms/piirto): vanha ${med(mk.vanha.map((q) => q[0])).toFixed(3)} -> uusi ${med(mk.uusi.map((q) => q[0])).toFixed(3)} | rasterointi mukaan (yksi luku / 40 piirtoa): vanha ${med(mk.vanha.map((q) => q[1])).toFixed(3)} -> uusi ${med(mk.uusi.map((q) => q[1])).toFixed(3)}`);
    console.log('virheet vanha:', JSON.stringify(sivut.vanha.virheet.slice(0, 4)));
    sivut.vanha.sulje();
  } else if (TESTI === 'talopolku') {
    // the outline paths the minimap uses for collapsed/burning buildings, 8x over the mask base, red = the path
    await aloita();
    await odota('window.PELTOSAARI.hud.mkMaski', 15000);
    const ids = (LISA || 'R57,R48,R59,R41,R49').split(',');
    const url = await b.arvo(`(() => { const h = window.PELTOSAARI.hud, Z = 8, ids = ${JSON.stringify(ids)};
      const c = document.createElement('canvas'); c.width = 240 * ids.length; c.height = 260; const g = c.getContext('2d');
      g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
      ids.forEach((id, n) => { const t = window.PELTOSAARI.kartta.taloLista.find((q) => q.id === id); if (!t) return;
        const cx = (t.x + 348) / 1140 * h.mkW, cz = (t.z + 372) / 748 * h.mkH;
        g.save(); g.beginPath(); g.rect(n * 240, 0, 236, 236); g.clip(); g.translate(n * 240 + 118, 118); g.scale(Z, Z); g.translate(-cx, -cz);
        g.drawImage(h.mkPohja, 0, 0, h.mkW, h.mkH);
        const p = h._mkTaloPolku(t); g.fillStyle = 'rgba(255,40,40,.55)'; if (p) g.fill(p);
        const b = t.bbox, X = (x) => (x + 348) / 1140 * h.mkW, Zz = (z) => (z + 372) / 748 * h.mkH;
        g.strokeStyle = '#ffd040'; g.lineWidth = 0.15; g.strokeRect(X(b.x0), Zz(b.z0), X(b.x1) - X(b.x0), Zz(b.z1) - Zz(b.z0));
        g.restore(); g.fillStyle = '#ddd'; g.font = '14px sans-serif'; g.fillText(id + (p ? '' : ' (ei polkua)'), n * 240 + 6, 252); });
      return c.toDataURL('image/png'); })()`);
    const f = path.join(OUT, `ui_talopolku_${KOKO}.png`);
    fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
    console.log('kuva', f, '(punainen = polku, keltainen = bbox)');
  } else {
    console.log('tuntematon testi', TESTI);
  }
} catch (e) { console.log('KESKEYTYI:', e.message); }
console.log('virheet:', JSON.stringify(b.virheet.slice(0, 8)));
b.sulje();
process.exit(0);
