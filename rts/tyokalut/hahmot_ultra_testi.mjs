// Hahmot ultra 23.12. (mykistetty headless): node rts/tyokalut/hahmot_ultra_testi.mjs [kuvakansio] [url]
// Evakot kuolevat ja pakenevat räjähdyksestä, harhaluoti tappaa evakon, kantajan kaatuessa kannettu jää maahan,
// verilammikko kuolleen ja haavoittuneen sotilaan alla, kävelijät eivät jää kraatteriin eikä uusi reitti kulje sen läpi.
// Ajat pelin ajassa (kone voi olla kuormitettu). Laatu TÄYSI (KEVYT-tilassa siviilit eivät liiku).
import { avaa, sleep } from './cdp_lib.mjs';
const OUT = process.argv[2], URL = process.argv[3] || 'http://localhost:8770/rts/';
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: URL });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
const js = (s) => b.arvo(`(async () => { try { const P = window.PELTOSAARI, peli = P.peli, S = P.siviilit, A = P.asukkaat; ${s} } catch (e) { return 'VIRHE ' + (e.stack || e); } })()`);
const odota = async (s, maxWall = 300) => { const t0 = +(await js(`return peli.aika;`)); for (let i = 0; i < maxWall * 4; i++) { await sleep(250); if (+(await js(`return peli.aika;`)) - t0 >= s) return; } };
const tulos = [];
const tarkista = (nimi, ok, lisa = '') => { tulos.push(ok); console.log(ok ? 'OK   ' : 'VIRHE', nimi, lisa); };
const nopeus = (n) => b.arvo(`document.querySelector('button[data-nopeus="${n}"]')?.click()`);

// 1. evacuation, then a grenade into the densest part of the gathered group
await js(`A.evakuoi(P.kartta.talot.get('R57') || P.kartta.taloLista[20]); return 1;`);
await nopeus(3);
for (let i = 0; i < 120; i++) { await sleep(1000); const s = await js(`const g = A.ryhmat[0]; const p = A.pakolaiset.filter((h) => h.ryhma === g); return p.filter((h) => h.tila === 'paikalla').length + '/' + p.length;`); const [a, c] = s.split('/').map(Number); if (c && a >= c - 1) break; }
await nopeus(1);
const k = JSON.parse(await js(`const g = A.ryhmat[0], p = A.pakolaiset.filter((h) => h.ryhma === g && h.tila === 'paikalla'); let best = null, bn = -1;
  for (const h of p) { const n = p.filter((q) => Math.hypot(q.x - h.x, q.z - h.z) < 6).length; if (n > bn) { bn = n; best = h; } }
  const x = best.x + 1, z = best.z + 1; window._EV = { x, z, g, k0: S.kuolleita, r0: S.ruumiit.length };
  P.rtsk.kohde.set(x, 0, z); P.rtsk.etTavoite = P.rtsk.etaisyys = 40; P.rtsk.kaTavoite = P.rtsk.kallistus = 0.8; for (const id of ['hud','viestit','joukot','opastus']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; }
  peli._rajahda('kranaatti', x, 0.2, z, 1); return JSON.stringify({ n: p.length, lahella6m: bn });`));
console.log('evakkoryhmä', JSON.stringify(k));
await odota(5);
const e5 = JSON.parse(await js(`const { x, z, g, k0, r0 } = window._EV, el = A.pakolaiset.filter((h) => h.ryhma === g && h.tila !== 'kuollut' && h.tila !== 'ovella');
  return JSON.stringify({ kuolleita: S.kuolleita - k0, ruumiita: S.ruumiit.length - r0, eloon: el.length, alle8: el.filter((h) => Math.hypot(h.x - x, h.z - z) < 8).length, min: el.length ? Math.min(...el.map((h) => Math.hypot(h.x - x, h.z - z))) : 99 });`));
if (OUT) await b.kuva(`${OUT}/hahmot_ultra_evakko_5s.jpg`);
tarkista('räjähdys tappaa evakkoja', e5.kuolleita > 0 && e5.ruumiita > 0, `${e5.kuolleita} kuoli, ${e5.ruumiita} ruumista`);
tarkista('kukaan ei jää kraatterin viereen (5 s)', e5.alle8 === 0, `alle 8 m: ${e5.alle8}`);
tarkista('eloonjääneet kaukana (5 s, >= 13 m)', e5.min >= 13, `lähin ${e5.min.toFixed(1)} m, eloon ${e5.eloon}`);
await odota(30);
const e30 = JSON.parse(await js(`const { x, z, g } = window._EV, el = A.pakolaiset.filter((h) => h.ryhma === g && h.tila !== 'kuollut' && h.tila !== 'ovella');
  return JSON.stringify({ eloon: el.length, paikalla: el.filter((h) => h.tila === 'paikalla').length, min: el.length ? Math.min(...el.map((h) => Math.hypot(h.x - x, h.z - z))) : 99, kohde: Math.hypot(g.kohde.x - x, g.kohde.z - z) });`));
tarkista('ryhmä kokoontuu muualle (35 s)', e30.eloon === 0 || (e30.min >= 15 && e30.kohde >= 30 && e30.paikalla >= Math.ceil(e30.eloon * 0.6)), `paikalla ${e30.paikalla}/${e30.eloon}, uusi paikka ${e30.kohde.toFixed(0)} m räjähdyksestä, lähin ${e30.min.toFixed(0)} m`);
// 2. stray bullets through a living evacuee
const luoti = await js(`A.evakuoi(P.kartta.taloLista[40]); await new Promise((r) => setTimeout(r, 6000)); const h = A.pakolaiset.find((q) => q.tila === 'paikalla' || q.tila === 'kulkee'); if (!h) return 'ei elävää';
  let i = 0; for (; i < 20 && h.tila !== 'kuollut'; i++) P.ef.luoti(h.x - 30, 1.2, h.z, h.x + 30, 1.2, h.z, false); return h.tila + ' ' + i;`);
tarkista('harhaluoti tappaa evakon', luoti.startsWith('kuollut'), luoti);
// 3. a carrier shot: the carried one is left lying
const kanto = await js(`const k = A.pakolaiset.find((q) => q.uhri && q.tila !== 'kuollut' && q.tila !== 'ovella' && q.pari.tila !== 'kuollut'); if (!k) return 'ei paria';
  const r0 = S.ruumiit.length; S.kuole(k.pari, { vx: 0, vz: 0, vy: 0, osuma: { x: k.pari.x, y: 1.2, z: k.pari.z } }); await new Promise((r) => setTimeout(r, 800));
  return (S.ruumiit.length - r0) + ' ' + (k.uhri === null) + ' ' + k.tyyppi;`);
tarkista('kantajan kaatuessa kannettu jää maahan', kanto === 'ei paria' || kanto.startsWith('2 true'), kanto);
// 4. soldiers' blood pools: the dead 6 decals, the wounded every 6 s until patched up
console.log(await js(`const { RYHMAT } = await import(location.pathname + 'src/saannot.js'); peli.nakyvissa = () => true;
  const r = peli.synny(0, RYHMAT.find((r) => r.id === 'kivaari')), k = peli.puolet[0].kokoon, [a, c] = r.jasenet;
  for (const s of [a, c]) { peli.pysayta(s); s.kasky = null; s.x = k.x + 5 + (s === c ? 3 : 0); s.z = k.z + 5; }
  a.tila = 'kaatunut'; a.hp = 1; a.vuoto = 999; a.vuotoSeis = false; a.asento = 'maassa'; a._maahan = peli.aika; a.hoitaja = { id: -1, tila: 'ok' };   // (nobody comes to help)
  peli.vahingoita(c, 999, null); if (c.tila !== 'kuollut') peli.vahingoita(c, 999, null); window._L = { a, c }; return 'sotilaat ' + a.id + ' ' + c.id;`));
await odota(13);
const l1 = JSON.parse(await js(`const { a, c } = window._L; const r = { haav: a._lamm || 0, kuollut: c._lamm || 0 }; a.vuotoSeis = true; return JSON.stringify(r);`));
await odota(13);
const l2 = +(await js(`return window._L.a._lamm || 0;`));
tarkista('lammikko kuolleen alla (6 tarraa)', l1.kuollut === 6, `${l1.kuollut}`);
tarkista('lammikko kasvaa haavoittuneen alla ja pysähtyy hoidossa', l1.haav >= 2 && l1.haav <= 4 && l2 === l1.haav, `13 s: ${l1.haav}, hoidettu +13 s: ${l2}`);
// 5. walkers: nobody stops in a crater, no new route through one (60 s at 3x after three blasts)
await js(`const k = S.kavelijat.filter((h) => h.tila === 'kulkee'); const tehty = [];
  for (let j = 0; j < 3; j++) { let best = null, bn = 0; for (const h of k) { if (tehty.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 60)) continue; const n = k.filter((q) => Math.hypot(q.x - h.x, q.z - h.z) < 25).length; if (n > bn) { bn = n; best = h; } }
    if (!best) break; tehty.push(best); peli._rajahda('kranaatti', best.x, 0.2, best.z, 1); }
  window._T0 = peli.aika; window._r0 = new Map(S.kavelijat.map((h) => [h, h.r])); window._st = { seisoo: 0, kraatterissa: 0, uudet: 0, lapi: 0 }; return 1;`);
await nopeus(3);
for (let i = 0; i < 500; i++) {
  await sleep(300);
  const t = await js(`const st = window._st;
    for (const h of S.kavelijat) {
      if (h.tila === 'seisoo') { st.seisoo++; if (S._kraatterissa(h.x, h.z)) st.kraatterissa++; }
      if (h.r && h.tila === 'kulkee' && h.r !== window._r0.get(h)) { window._r0.set(h, h.r); st.uudet++; for (let j = 0; j < h.r.p.length; j += 2) if (S._kraatterissa(h.r.p[j].x, h.r.p[j].z)) { st.lapi++; break; } }
    }
    return peli.aika - window._T0;`);
  if (+t >= 60) break;
}
await nopeus(1);
const st = JSON.parse(await js(`return JSON.stringify(window._st);`));
tarkista('kukaan ei pysähdy kraatteriin (60 s)', st.kraatterissa === 0, `${st.kraatterissa}/${st.seisoo} pysähdystä`);
tarkista('uusi reitti ei kulje kraatterin läpi', st.lapi === 0, `${st.lapi}/${st.uudet} reittiä`);
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
console.log(tulos.every(Boolean) ? 'KAIKKI OK' : `${tulos.filter((x) => !x).length} VIRHETTÄ`);
b.sulje(); process.exit(0);
