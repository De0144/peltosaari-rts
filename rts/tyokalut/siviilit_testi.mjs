// Civilians under fire (muted headless): node rts/tyokalut/siviilit_testi.mjs [kuvakansio]
// fleeing away from a blast, deaths (blast, bullets, collapse), bodies and blood, balcony watchers coming out.
import { avaa, sleep } from './cdp_lib.mjs';
const OUT = process.argv[2];
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2000);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
const js = (s) => b.arvo(`(async () => { const P = window.PELTOSAARI, peli = P.peli, S = P.siviilit, A = P.asukkaat; ${s} })()`);
const tulos = [];
const tarkista = (nimi, ok, lisa = '') => { tulos.push(ok); console.log(ok ? 'OK   ' : 'VIRHE', nimi, lisa); };
await sleep(6000);
// balconies: few out before anything happens
const ennen = await js(`return A.parveke.filter((h) => A._ulkona(h)).length + '/' + A.parveke.length;`);
// a blast in the middle of the busiest street spot
const p = JSON.parse(await js(`const k = S.kavelijat.filter((h) => h.tila === 'kulkee'); let best = null, bn = 0;
  for (const h of k) { const n = k.filter((q) => Math.hypot(q.x - h.x, q.z - h.z) < 25).length; if (n > bn) { bn = n; best = h; } }
  window._lahella = k.filter((q) => Math.hypot(q.x - best.x, q.z - best.z) < 60 && Math.hypot(q.x - best.x, q.z - best.z) > 14).map((q) => ({ q, d: Math.hypot(q.x - best.x, q.z - best.z) }));
  P.rtsk.kohde.set(best.x, 0, best.z); P.rtsk.etTavoite = P.rtsk.etaisyys = 75; P.rtsk.kaTavoite = P.rtsk.kallistus = 1.0;
  return JSON.stringify({ x: best.x, z: best.z, n: bn, lahella: window._lahella.length });`));
console.log('räjähdys', p);
await sleep(1500);
await js(`window._k0 = S.kuolleita; peli._rajahda('kranaatti', ${p.x}, 0.2, ${p.z}, 1); return 1;`);
await sleep(300);
if (OUT) await b.kuva(`${OUT}/siviilit_1_rajahdys.jpg`);
tarkista('räjähdys tappaa lähellä olevia', (await js(`return S.kuolleita - window._k0;`)) > 0, await js(`return (S.kuolleita - window._k0) + ' kuoli, ruumiita ' + S.ruumiit.length;`));
await sleep(2500);
const pako = await js(`const l = window._lahella.filter(({ q }) => q.tila !== 'sisalla'); const kauemmas = l.filter(({ q, d }) => Math.hypot(q.x - ${p.x}, q.z - ${p.z}) > d + 3).length; return kauemmas + '/' + l.length;`);
const [kau, kaikki] = pako.split('/').map(Number);
tarkista('ihmiset juoksevat poispäin', kaikki === 0 || kau / kaikki >= 0.6, pako + ' kauempana kuin räjähdyshetkellä');
if (OUT) await b.kuva(`${OUT}/siviilit_2_pako.jpg`);
await sleep(4000);
const jalkeen = await js(`return A.parveke.filter((h) => A._ulkona(h)).length + '/' + A.parveke.length;`);
tarkista('parvekkeille tulee katsojia', +jalkeen.split('/')[0] > +ennen.split('/')[0], `ennen ${ennen}, jälkeen ${jalkeen}`);
tarkista('vain osa parvekkeista käytössä ennen', +ennen.split('/')[0] <= 0.2 * +ennen.split('/')[1] + 2, ennen);
// stray bullets
const luoti = await js(`const h = S.kavelijat.find((q) => q.tila === 'kulkee'); const k0 = S.kuolleita; for (let i = 0; i < 12; i++) P.ef.luoti(h.x - 30, 1.2, h.z, h.x + 30, 1.2, h.z, false); return S.kuolleita - k0;`);
tarkista('harhaluoti voi tappaa', luoti > 0, luoti + ' kuoli');
// a collapse
const rom = await js(`const t = P.kartta.taloLista.find((t) => !t.romahtanut && [...S._ulkona()].some((h) => h.x > t.bbox.x0 - 6 && h.x < t.bbox.x1 + 6 && h.z > t.bbox.z0 - 6 && h.z < t.bbox.z1 + 6));
  if (!t) return 'ei ehdokasta'; const k0 = S.kuolleita; P.tuho.romahda(t); await new Promise((r) => setTimeout(r, 1500)); return (S.kuolleita - k0) + ' ' + (t.nimi || t.id);`);
tarkista('sortuma hautaa', parseInt(rom) > 0, rom);
await js(`const r = S.ruumiit[S.ruumiit.length - 1]; P.rtsk.kohde.set(r.x, 0, r.z); P.rtsk.etTavoite = P.rtsk.etaisyys = 32; P.rtsk.kaTavoite = P.rtsk.kallistus = 1.1; return 1;`);
await sleep(2500);
if (OUT) await b.kuva(`${OUT}/siviilit_3_ruumiit.jpg`);
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
console.log(tulos.every(Boolean) ? 'KAIKKI OK' : `${tulos.filter((x) => !x).length} VIRHETTÄ`);
b.sulje(); process.exit(0);
