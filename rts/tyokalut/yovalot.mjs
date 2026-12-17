// Night-fight check (valoammus, asevalot, muuntamo): node rts/tyokalut/yovalot.mjs <kansio> [osa,osa...]
// osat: soihtu, keilat, muuntamo, botti (default: all). Muted headless Chrome, see LUEMINUT.md.
import { avaa, sleep } from './cdp_lib.mjs';
const OUT = process.argv[2] || '.';
const osat = (process.argv[3] || 'soihtu,keilat,muuntamo,botti').split(',');
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-aika="yo"]')?.click()`);
await sleep(800);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`);
await sleep(2500);
const js = (s) => b.arvo(`(() => { const P = window.PELTOSAARI, peli = P.peli, k = P.rtsk, yv = P.ef.yovalot; ${s} })()`);
const katso = (x, z, et = 110, ka = 0.9) => js(`k.kohde.set(${x}, 0, ${z}); k.etTavoite = ${et}; k.etaisyys = ${et}; k.kaTavoite = ${ka}; k.kallistus = ${ka}; return 1;`);
console.log('muuntamot', await js(`return JSON.stringify(yv.muuntamot.lista.map((m) => [Math.round(m.x), Math.round(m.z), m.nimi, m.lamput.length, m.talot.length]));`));

if (osat.includes('soihtu')) {
  // a mortar squad fires an illumination round over the men in front of the HQ
  const ok = await b.arvo(`(async () => { const { RYHMAT } = await import('/rts/src/saannot.js'); const P = window.PELTOSAARI, peli = P.peli; const ennen = peli.ryhmat.length; peli.synny(0, RYHMAT.find((r) => r.id === 'heitin')); const r = peli.ryhmat[peli.ryhmat.length - 1]; window._krh = r; return r.jasenet.length + ' miesta, heitin ' + r.jasenet.some((s) => s.r.heitin); })()`);
  console.log('heitinryhma', ok);
  await sleep(1500);
  const kohde = JSON.parse(await js(`const c = window._krh.keski; return JSON.stringify({ x: c.x + 45, z: c.z + 25 });`));
  await katso(kohde.x, kohde.z, 150, 0.95);
  console.log('kasky', await js(`return peli.kaskeValoammus(window._krh.jasenet, ${kohde.x}, ${kohde.z});`));
  await sleep(1500); await b.kuva(`${OUT}/yo_valoammus_0_ennen.jpg`);
  for (let i = 0; i < 20; i++) { await sleep(500); if (await js(`return peli.valoammukset.length;`)) break; }
  console.log('soihtuja', await js(`return JSON.stringify(peli.valoammukset.map((f) => [f.x | 0, f.y | 0, f.z | 0]));`));
  await sleep(2500); await b.kuva(`${OUT}/yo_valoammus_1.jpg`);
  await katso(kohde.x, kohde.z, 230, 1.3);
  await sleep(6000); await b.kuva(`${OUT}/yo_valoammus_2_matala.jpg`);
  await katso(kohde.x, kohde.z, 240, 0.8);
  await sleep(5000); await b.kuva(`${OUT}/yo_valoammus_3_kaukaa.jpg`);
  console.log('valaistu omia', await js(`return peli.sotilaat.filter((s) => s.puoli === 0 && peli.valaistu(s)).length + '/' + peli.sotilaat.filter((s) => s.puoli === 0).length;`));
  await sleep(12000);
  console.log('soihtuja lopuksi', await js(`return peli.valoammukset.length + ' kuu ' + JSON.stringify(yv.kuu.suunta.toArray().map((v) => +v.toFixed(2))) + ' teho ' + yv.kuu.valo.intensity;`));
}
if (osat.includes('keilat')) {
  // every player squad switches its lights on and walks into a smoke screen
  const c = JSON.parse(await js(`const t = peli.puolet[0].kokoon; const y = peli.sotilaat.filter((s) => s.puoli === 0 && s.toimii);
    peli.kaskeValo(y); const dx = 30 - t.x, dz = 0 - t.z, l = Math.hypot(dx, dz);
    const x = t.x + dx / l * 30, z = t.z + dz / l * 30; peli._savu(x, z); peli._savu(x + 9, z + 4);
    peli.kaskeLiiku(y, x + dx / l * 14, z + dz / l * 14); return JSON.stringify({ x, z });`));
  await katso(c.x, c.z, 75, 1.2);
  await sleep(5000); await b.kuva(`${OUT}/yo_keilat_1.jpg`);
  await sleep(4000); await b.kuva(`${OUT}/yo_keilat_2_savussa.jpg`);
  await katso(c.x, c.z, 45, 1.38);
  await sleep(2500); await b.kuva(`${OUT}/yo_keilat_3_katutaso.jpg`);
  console.log('valot paalla', await js(`return peli.sotilaat.filter((s) => s.valoPaalla).length + ', kartioita ' + P.scene.children.filter((o) => o.isInstancedMesh && o.material.uniforms?.uSavuja).map((o) => o.count);`));
}
if (osat.includes('muuntamo')) {
  const m = JSON.parse(await js(`const t = peli.puolet[0].paamaja; const m = yv.muuntamot.lahin(t.x, t.z); return JSON.stringify({ x: m.x, z: m.z, i: m.i });`));
  await katso(m.x, m.z, 150, 0.95);
  await sleep(2500); await b.kuva(`${OUT}/yo_muuntamo_0_ennen.jpg`);
  console.log('valaistuja ruutuja ennen', await js(`let n = 0; for (const [k, l] of peli._valoRuudut) if (l.some((i) => yv.palaa(i))) n++; return n;`));
  await js(`peli._rajahda('kranaatti', ${m.x} + 0.5, 0.2, ${m.z}, 0); return 1;`);
  await sleep(450); await b.kuva(`${OUT}/yo_muuntamo_1_kaari.jpg`);
  await katso(m.x, m.z, 60, 1.0);
  await sleep(1100); await b.kuva(`${OUT}/yo_muuntamo_2_kaari.jpg`);
  await sleep(700); await b.kuva(`${OUT}/yo_muuntamo_3_lahelta.jpg`);
  await katso(m.x, m.z, 150, 0.95);
  await sleep(5000); await b.kuva(`${OUT}/yo_muuntamo_4_pimea.jpg`);
  console.log('valaistuja ruutuja jalkeen', await js(`let n = 0; for (const [k, l] of peli._valoRuudut) if (l.some((i) => yv.palaa(i))) n++; return n + ', tuhottu ' + yv.muuntamot.tuhotut + ', sammuneita ' + yv.sammuneet.size;`));
  // two more: the chain takes the whole district
  await js(`for (const q of yv.muuntamot.lista.filter((q) => !q.tuhottu).slice(0, 2)) peli._rajahda('kranaatti', q.x, 0.2, q.z, 0); return 1;`);
  await katso(30, 0, 420, 0.75);
  await sleep(3000); await b.kuva(`${OUT}/yo_muuntamo_5_ketju.jpg`);
  await sleep(9000); await b.kuva(`${OUT}/yo_muuntamo_6_koko_lahio_pimea.jpg`);
  console.log('ketjun jalkeen', await js(`return 'tuhottu ' + yv.muuntamot.tuhotut + ', sammuneita ' + yv.sammuneet.size + '/' + yv.paikat.length;`));
}
if (osat.includes('botti')) {
  await b.arvo(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(window.PELTOSAARI.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 'bot'; })()`);
  for (let i = 0; i < 9; i++) {
    await sleep(10000);
    console.log('botti', await b.arvo(`document.getElementById('kello')?.textContent`), await js(`return 'sotilaita ' + peli.sotilaat.filter((s) => s.hp > 0).length + ', valot ' + peli.sotilaat.filter((s) => s.valoPaalla).length + ', keilassa ' + peli._keilassa.size + ', soihtuja ' + peli.valoammukset.length + ', ' + document.getElementById('fps')?.textContent;`));
    if (i === 5 || i === 8) {
      const h = await js(`const el = peli.sotilaat.filter((s) => s.hp > 0 && s.valoPaalla); if (!el.length) return null; return JSON.stringify({ x: el[0].x, z: el[0].z });`);
      if (h) { const { x, z } = JSON.parse(h); await katso(x, z, 80, 1.1); await sleep(1200); await b.kuva(`${OUT}/yo_botti_${i}.jpg`); }
    }
  }
}
console.log('virheet', JSON.stringify(b.virheet.slice(0, 6)));
b.sulje();
process.exit(0);
