// Frame-time breakdown during a fight (muted headless): node rts/tyokalut/profiili.mjs [paiva|yo|molemmat] [sekuntia]
// Wraps each subsystem's update (prototype methods) with performance.now(), and the final draw with gl.finish() so
// the draw entry ≈ CPU submit + GPU work. Prints ms/frame per subsystem, draw calls, triangles and lights.
import { avaa, sleep } from './cdp_lib.mjs';
const AJAT = (process.argv[2] || 'molemmat') === 'molemmat' ? ['paiva', 'yo'] : [process.argv[2]];
const MITTA = +(process.argv[3] || 8);
for (const aika of AJAT) {
  const b = await avaa({ w: 1600, h: 900 });
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
  await sleep(3000);
  await b.arvo(`window._pinot = []; addEventListener('error', (e) => { if (window._pinot.length < 2) window._pinot.push(String(e.error?.stack || e.message).slice(0, 600)); }); 1`);
  await b.arvo(`document.querySelector('#aloitus [data-aika="${aika}"]')?.click()`); await sleep(800);
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1500);
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);   // the auto guard would drop to the light mode in headless
  if (aika === 'paiva') console.log('GPU', await b.arvo(`(() => { const gl = window.PELTOSAARI.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })()`));
  // fight: the bot plays the player side at 3x until there is a battle, then 1x for the measurement
  await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
  await sleep(95000);
  await b.arvo(`(() => { const P = window.PELTOSAARI, peli = P.peli; const el = peli.sotilaat.filter((s) => s.hp > 0);
    let best = null, bn = 0; for (const s of el) { const n = el.filter((q) => q.puoli !== s.puoli && Math.hypot(q.x - s.x, q.z - s.z) < 90).length; if (n > bn) { bn = n; best = s; } }
    if (best) { P.rtsk.kohde.set(best.x, 0, best.z); P.rtsk.etTavoite = 120; P.rtsk.kaTavoite = 0.95; }
    document.querySelector('button[data-nopeus="1"]')?.click(); return 1; })()`);
  await sleep(3000);
  const tulos = await b.arvo(`(async () => {
    const P = window.PELTOSAARI, aika = {}, kerrat = {};
    const kaari = (olio, metodi, nimi, finish = false) => {
      if (!olio || !olio[metodi]) return;
      const alkup = olio[metodi]; const gl = P.renderer.getContext();
      olio[metodi] = function (...a) { const t = performance.now(); const r = alkup.apply(this, a); if (finish) gl.finish(); aika[nimi] = (aika[nimi] || 0) + performance.now() - t; return r; };
    };
    const M = async (f) => import('/rts/src/' + f);
    const { SotilasPiirto, VaunuPiirto } = await M('yksikot.js'); const { Keilat } = await M('keilat.js'); const { Jalki } = await M('jalki.js');
    kaari(SotilasPiirto.prototype, 'paivita', 'piirto.sotilaat'); kaari(Keilat.prototype, 'paivita', ' ..keilat'); kaari(VaunuPiirto.prototype, 'paivita', 'piirto.vaunut');
    kaari(P.renderer, 'render', 'PIIRTO renderer.render (CPU+GPU, finish)', true);   // jalki.piirra is wrapped per instance elsewhere
    for (const [o, m, n] of [[P.peli, 'askel', 'peli.askel'], [P.komentaja, 'paivita', 'komentaja'], [P.tuho, 'paivita', 'tuho'], [P.ef.yovalot, 'paivita', 'yovalot'],
      [P.ef.yovalot, 'paivitaPalot', 'yovalot.palot+soihdut+muuntamot'], [P.sade, 'paivita', 'sade'], [P.ymp, 'paivita', 'ymparisto'], [P.elava, 'paivita', 'elava'], [P.maamerkit, 'paivita', 'maamerkit'],
      [P.paineaalto, 'paivita', 'paineaalto'], [P.asukkaat, 'paivita', 'asukkaat'], [P.virka, 'paivita', 'virka'], [P.bussi, 'paivita', 'bussi'], [P.siviilit, 'paivita', 'siviilit'],
      [P.fys, 'paivita', 'fysiikka'], [P.ef, 'paivita', 'efektit'], [P.rtsk, 'paivita', 'kamera'], [P.hud, 'paivita', 'hud'], [P.navi, 'paivita', 'navi'], [P.laatu, 'paivita', 'laatu']]) kaari(o, m, n);
    await new Promise((r) => setTimeout(r, 1500));
    for (const k in aika) aika[k] = 0;
    const info = P.renderer.info; info.autoReset = false;
    let ruutuja = 0, kutsut = 0, kolmiot = 0; const t0 = performance.now(); let e = t0; const valit = [];
    await new Promise((r) => { const f = (n) => { valit.push(n - e); e = n; ruutuja++; kutsut += info.render.calls; kolmiot += info.render.triangles; info.reset(); if (n - t0 < ${MITTA * 1000}) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    let valoja = 0, varjo = 0; P.scene.traverse((o) => { if (o.isLight && o.visible) { valoja++; if (o.castShadow) varjo++; } });
    const rivit = Object.entries(aika).sort((a, b) => b[1] - a[1]).map(([k, v]) => k.padEnd(34) + (v / ruutuja).toFixed(2) + ' ms');
    valit.sort((a, b) => a - b);
    return [ 'ruutu ka ' + ((performance.now() - t0) / ruutuja).toFixed(1) + ' ms, mediaani ' + valit[valit.length >> 1].toFixed(1) + ', ruutuja ' + ruutuja,
      'piirtokutsuja/ruutu ' + Math.round(kutsut / ruutuja) + ', kolmioita ' + Math.round(kolmiot / ruutuja / 1000) + ' k, valoja ' + valoja + ' (varjo ' + varjo + '), ohjelmia ' + info.programs.length,
      'sotilaita ' + P.peli.sotilaat.filter((s) => s.hp > 0).length + ', siviileja nakyvissa ' + P.siviilit.nakyvissa + ', savua ' + P.ef.savu.n + ', tulta ' + P.ef.tuli.n + ', lahteita ' + P.ef.lahteet.length + ', laatu ' + P.laatu.taso,
      ...rivit ].join('\\n');
  })()`);
  console.log('==== ' + aika.toUpperCase() + ' ====\n' + tulos);
  console.log('virheet', JSON.stringify(b.virheet.slice(0, 3)), await b.arvo('JSON.stringify(window._pinot)'));
  b.sulje();
}
process.exit(0);
