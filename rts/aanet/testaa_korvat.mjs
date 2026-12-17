// Hearing gives in only near the player's own men (muted headless): node rts/aanet/testaa_korvat.mjs
// (a) a blast next to own soldiers -> muffle + ringing, (b) among enemies right under the camera -> nothing,
// (c) an empty spot under the camera -> nothing.
import { avaa, sleep } from '../tyokalut/cdp_lib.mjs';
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI?.peli?.aani?.valmis')) break; }
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(3000);
const js = (s) => b.arvo(`(async () => { const P = window.PELTOSAARI, peli = P.peli, a = peli.aani; a.herata?.(); await a.ctx.resume?.(); ${s} })()`);
await js(`window._k = []; const o = a._korvat.bind(a); a._korvat = (v, vv, soi) => { window._k.push({ v: +v.toFixed(2), soi: !!soi }); return o(v, vv, soi); }; return 1;`);
const tapaus = async (nimi, valinta, odotus) => {
  const r = JSON.parse(await js(`window._k = []; a._viimKorva = -99; a._viimSoi = -99;
    const kaikki = peli.yksikot().filter((u) => u.tila !== 'kuollut');
    const omat = kaikki.filter((u) => u.puoli === 0), vihut = kaikki.filter((u) => u.puoli !== 0);
    const kaukana = (x, z) => kaikki.every((u) => Math.hypot(u.x - x, u.z - z) > 60);
    let x, z;
    ${valinta}
    P.rtsk.kohde.set(x, 0, z); P.rtsk.etTavoite = P.rtsk.etaisyys = 40;
    await new Promise((f) => setTimeout(f, 400));
    a.rajahdys(x, z, 1.2, 'asfaltti');
    await new Promise((f) => setTimeout(f, 300));
    return JSON.stringify({ x: Math.round(x), z: Math.round(z), korvat: window._k, soi: a._viimSoi > 0 });`));
  const ok = odotus ? r.korvat.length > 0 && r.soi : r.korvat.length === 0;
  console.log(ok ? 'OK   ' : 'VIRHE', nimi, JSON.stringify(r));
  return ok;
};
const t = [];
t.push(await tapaus('(a) omien vieressä → vaimenee ja soi', `const u = omat[0]; x = u.x + 3; z = u.z;`, true));
t.push(await tapaus('(b) vihollisten keskellä kameran alla → ei', `const u = vihut.find((v) => omat.every((q) => Math.hypot(q.x - v.x, q.z - v.z) > 40)); x = u.x + 2; z = u.z;`, false));
t.push(await tapaus('(c) tyhjä alue kameran alla → ei', `for (let i = 0; i < 400 && x === undefined; i++) { const xx = (Math.random() - 0.5) * 600, zz = (Math.random() - 0.5) * 600; if (kaukana(xx, zz)) { x = xx; z = zz; } }`, false));
console.log('virheet', b.virheet);
b.sulje();
process.exit(t.every(Boolean) && !b.virheet.length ? 0 : 1);
