// Where does the frame go? (muted headless) node rts/tyokalut/profiili2.mjs [paiva|yo]
// After a bot fight: a CDP CPU profile (JS self time by function) and A/B switches for the GPU side
// (render scale, AO, sun shadows, smoke, civilians) measured as average frame time.
import { avaa, sleep } from './cdp_lib.mjs';
const aika = process.argv[2] || 'yo';
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-aika="${aika}"]')?.click()`); await sleep(800);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1500);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); window._bot = setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 1; })()`);
await sleep(90000);
await b.arvo(`(() => { const P = window.PELTOSAARI, peli = P.peli; const el = peli.sotilaat.filter((s) => s.hp > 0);
  let best = null, bn = 0; for (const s of el) { const n = el.filter((q) => q.puoli !== s.puoli && Math.hypot(q.x - s.x, q.z - s.z) < 90).length; if (n > bn) { bn = n; best = s; } }
  if (best) { P.rtsk.kohde.set(best.x, 0, best.z); P.rtsk.etTavoite = 120; P.rtsk.kaTavoite = 0.95; }
  document.querySelector('button[data-nopeus="1"]')?.click(); return 1; })()`);
await sleep(3000);
const ruutu = (s = 4) => b.arvo(`(async () => { const t = []; let e = performance.now(); const t0 = e; await new Promise((r) => { const f = (n) => { t.push(n - e); e = n; if (n - t0 < ${s} * 1000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); t.sort((a, b) => a - b); return +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(1); })()`);
// CPU profile
await b.send('Profiler.enable'); await b.send('Profiler.setSamplingInterval', { interval: 200 });
await b.send('Profiler.start'); await sleep(6000);
const { profile } = await b.send('Profiler.stop');
const itse = new Map(), kesto = (profile.endTime - profile.startTime) / 1000;
const solmut = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas; const naytteet = profile.samples;
for (let i = 0; i < naytteet.length; i++) {
  const n = solmut.get(naytteet[i]); const cf = n.callFrame;
  const k = (cf.functionName || '(anon)') + ' ' + (cf.url.split('/').pop() || '') + ':' + (cf.lineNumber + 1);
  itse.set(k, (itse.get(k) || 0) + (dt[i] || 0) / 1000);
}
const yht = [...itse.values()].reduce((a, b) => a + b, 0);
console.log(`==== ${aika.toUpperCase()} CPU-profiili ${kesto.toFixed(0)} ms, josta (idle) ${(itse.get('(idle) :0') || 0).toFixed(0)} ms, (program) ${(itse.get('(program) :0') || 0).toFixed(0)}, (garbage collector) ${(itse.get('(garbage collector) :0') || 0).toFixed(0)}`);
for (const [k, v] of [...itse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log(('  ' + k).slice(0, 70).padEnd(70), (v / kesto * 100).toFixed(1).padStart(5) + ' %');
// per-file
const tiedosto = new Map();
for (const [k, v] of itse) { const f = k.split(' ').pop().split(':')[0] || k; tiedosto.set(f, (tiedosto.get(f) || 0) + v); }
console.log('  tiedostoittain: ' + [...tiedosto.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([f, v]) => `${f} ${(v / kesto * 100).toFixed(1)}%`).join(', '));
// GPU-side switches, alternated (A B A B A B) so the fight's drift cancels out
const P = (s) => b.arvo(`(() => { const P = window.PELTOSAARI; ${s}; return 1; })()`);
await P(`P._pr = P.renderer.getPixelRatio(); P.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) P._varjo = o; })`);
console.log('pixelRatio', await b.arvo('window.PELTOSAARI.renderer.getPixelRatio()'), 'devicePixelRatio', await b.arvo('devicePixelRatio'));
const kokeet = [
  ['puolikas resoluutio', `P.renderer.setPixelRatio(P._pr * 0.5); dispatchEvent(new Event('resize'))`, `P.renderer.setPixelRatio(P._pr); dispatchEvent(new Event('resize'))`],
  ['AO pois', `P.hud.jalki.aoPaalla = false`, `P.hud.jalki.aoPaalla = true`],
  ['auringon varjot pois', `P._varjo.castShadow = false`, `P._varjo.castShadow = true`],
  ['savu+tuli+liekit piiloon', `P.ef.savu.mesh.visible = P.ef.tuli.mesh.visible = P.ef.liekit.mesh.visible = false`, `P.ef.savu.mesh.visible = P.ef.tuli.mesh.visible = P.ef.liekit.mesh.visible = true`],
  ['siviilit piiloon', `P.siviilit.vaki.nayta(false); P._sv = P.siviilit.paivita; P.siviilit.paivita = () => {}`, `P.siviilit.paivita = P._sv`],
  ['tulimassa/talopalot piiloon', `P.scene.traverse((o) => { if (/Tulimassa|tulimassa/.test(o.name || o.userData?.nimi || '')) { o.visible = false; (P._tm ??= []).push(o); } })`, `for (const o of P._tm || []) o.visible = true`],
];
for (const [nimi, paalle, pois] of kokeet) {
  const A = [], B = [];
  for (let k = 0; k < 3; k++) { A.push(await ruutu(2.5)); await P(paalle); await sleep(700); B.push(await ruutu(2.5)); await P(pois); await sleep(700); }
  const ka = (v) => (v.reduce((x, y) => x + y, 0) / v.length).toFixed(1);
  console.log(`  ${nimi.padEnd(28)} perus ${ka(A)} ms -> ${ka(B)} ms   (${A.join('/')} | ${B.join('/')})`);
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 3)));
b.sulje(); process.exit(0);
