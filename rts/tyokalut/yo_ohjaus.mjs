// Night controls and AI checks (real key and mouse events, muted headless): node rts/tyokalut/yo_ohjaus.mjs [kuvakansio]
// Å flare, Shift+F weapon lights, the selection-panel buttons, AI flare, kiosks as obstacles, AI shelling a kiosk,
// neon dying in a blackout. Prints OK/VIRHE per check.
import { avaa, sleep } from './cdp_lib.mjs';
const OUT = process.argv[2];
const b = await avaa();
await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-aika="yo"]')?.click()`); await sleep(800);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(2500);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
const js = (s) => b.arvo(`(async () => { const P = window.PELTOSAARI, peli = P.peli, hud = P.hud, yv = P.ef.yovalot, mu = yv.muuntamot; ${s} })()`);
const tulos = [];
const tarkista = (nimi, ok, lisa = '') => { tulos.push(ok); console.log(ok ? 'OK   ' : 'VIRHE', nimi, lisa); };
const nappain = async (code, key, shift = false) => {
  const m = shift ? 8 : 0;
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, modifiers: m, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, modifiers: m });
};
const klikkaa = async (x, y, button = 'left') => {
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1, buttons: button === 'left' ? 1 : 2 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
};
// world point -> screen pixel
const ruutuun = async (x, z) => JSON.parse(await js(`const v = new (P.kamera.position.constructor)(${x}, 0.2, ${z}).project(P.kamera); const r = P.renderer.domElement.getBoundingClientRect(); return JSON.stringify({ x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height });`));
const katso = (x, z, et = 140) => js(`P.rtsk.kohde.set(${x}, 0, ${z}); P.rtsk.etTavoite = P.rtsk.etaisyys = ${et}; return 1;`);

// 1) Å + click: the player's mortar squad fires an illumination round
await js(`const { RYHMAT } = await import('/rts/src/saannot.js'); peli.synny(0, RYHMAT.find((r) => r.id === 'heitin')); window._krh = peli.ryhmat[peli.ryhmat.length - 1]; return 1;`);
await sleep(1500);
const k = JSON.parse(await js(`const c = window._krh.keski; hud.valitse(window._krh.jasenet); return JSON.stringify({ x: c.x + 50, z: c.z + 30 });`));
await katso(k.x, k.z);
await sleep(1200);
await nappain('BracketLeft', 'å');
tarkista('Å asettaa valoammustilan', (await js(`return hud.tila;`)) === 'valoammus');
const p = await ruutuun(k.x, k.z);
await klikkaa(p.x, p.y);
await sleep(300);
tarkista('klikkaus antaa käskyn', (await js(`return window._krh.jasenet.some((s) => s.kasky?.tyyppi === 'valo') || peli.ammukset.some((a) => a.laji === 'valo') || peli.valoammukset.length > 0;`)) === true);
let auki = false;
for (let i = 0; i < 20 && !auki; i++) { await sleep(500); auki = await js(`return peli.valoammukset.some((f) => f.puoli === 0);`); }
tarkista('soihtu aukeaa', auki, await js(`return JSON.stringify(peli.valoammukset.map((f) => [f.x | 0, f.z | 0]));`));
if (OUT) await b.kuva(`${OUT}/yo_ohjaus_1_valoammus.jpg`);
await sleep(1000);
await js(`hud.valitse(window._krh.jasenet); hud._paivitaValinta(true); return 1;`);
tarkista('VALOAMMUS-nappi latautuu', (await js(`return document.querySelector('[data-toiminto="valoammus"]')?.disabled;`)) === true, await js(`return document.querySelector('[data-toiminto="valoammus"]')?.textContent;`));

// 2) Shift+F and the ASEVALOT button for rifle squads
await js(`hud.valitse(peli.sotilaat.filter((s) => s.puoli === 0 && !s.r.heitin && !s.r.laakari)); return 1;`);
await sleep(300);
const kohde0 = await js(`return P.rtsk.kohde.x.toFixed(1) + ',' + P.rtsk.kohde.z.toFixed(1);`);
await nappain('KeyF', 'F', true);
await sleep(500);
tarkista('Shift+F ei siirrä kameraa', kohde0 === await js(`return P.rtsk.kohde.x.toFixed(1) + ',' + P.rtsk.kohde.z.toFixed(1);`));
tarkista('Shift+F sytyttää', await js(`return peli.ryhmat.filter((r) => r.puoli === 0 && r.jasenet.some((s) => !s.r.heitin && !s.r.laakari)).every((r) => r.valo);`));
tarkista('valot päällä sotilailla', (await js(`return peli.sotilaat.filter((s) => s.valoPaalla).length;`)) > 0);
await nappain('KeyF', 'F', true);
await sleep(400);
tarkista('Shift+F sammuttaa', await js(`return peli.ryhmat.filter((r) => r.puoli === 0).every((r) => !r.valo);`));
await js(`hud._paivitaValinta(true); return 1;`);
await sleep(300);
await js(`document.querySelector('[data-toiminto="asevalo"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('[data-toiminto="asevalo"]').click(); return 1;`);
await sleep(400);
tarkista('ASEVALOT-nappi sytyttää', await js(`return peli.ryhmat.filter((r) => r.puoli === 0 && r.jasenet.some((s) => !s.r.heitin && !s.r.laakari)).some((r) => r.valo);`));

// 3) the kiosks block the walk grid
tarkista('muuntamot ovat esteitä', await js(`return mu.lista.every((m) => !P.navi.kulkee(m.x, m.z));`));

// 4) AI flare: an AI squad shot at from the dark gets one over the shooter
const ai = JSON.parse(await js(`
  const { RYHMAT } = await import('/rts/src/saannot.js');
  peli.synny(1, RYHMAT.find((r) => r.id === 'heitin')); const h = peli.ryhmat[peli.ryhmat.length - 1];
  peli.synny(1, RYHMAT.find((r) => r.id === 'kivaari')); const k = peli.ryhmat[peli.ryhmat.length - 1];
  const m = mu.lista[2];
  for (const [r, dx] of [[h, -120], [k, -30]]) for (const s of r.jasenet) { s.x = m.x + dx + Math.random() * 3; s.z = m.z + 40 + Math.random() * 3; s.polku = null; s.kasky = null; s.liikkuu = false; }
  window._aiH = h; window._aiK = k;
  const ampuja = peli.sotilaat.find((s) => s.puoli === 0 && s.toimii);
  for (const s of k.jasenet) s.uhka = { x: m.x + 40, z: m.z + 90, t: peli.aika, lahde: ampuja };
  window._uhka = setInterval(() => { for (const s of k.jasenet) s.uhka = { x: m.x + 40, z: m.z + 90, t: peli.aika, lahde: ampuja }; }, 500);
  return JSON.stringify({ x: m.x, z: m.z });`));
// (komentaja.js keeps moving the new squad about; hold the crew in place so the peli.js rule is what gets tested)
await js(`window._pito = setInterval(() => { for (const s of window._aiH.jasenet) { if (s.liikkuu || s.polku) peli.pysayta(s); } }, 200); return 1;`);
let aiValo = false;
for (let i = 0; i < 24 && !aiValo; i++) { await sleep(500); aiValo = await js(`return peli.valoammukset.some((f) => f.puoli === 1) || peli.ammukset.some((a) => a.laji === 'valo' && a.puoli === 1);`); }
tarkista('AI ampuu valoammuksen', aiValo);
await js(`clearInterval(window._uhka); for (const s of window._aiK.jasenet) s.uhka = null; return 1;`);

// 5) AI shells the substation ahead of a sneaking squad
await js(`window._aiH.kyky = {}; for (const s of window._aiH.jasenet) s.heitinAj = 0; window._aiK._hiipii = { t: null, x: ${ai.x} + 12, z: ${ai.z}, n: 5, alku: peli.aika }; return 1;`);
let ammuttu = false;
for (let i = 0; i < 30 && !ammuttu; i++) { await sleep(500); ammuttu = await js(`return peli.ammukset.some((a) => a.puoli === 1 && a.laji === 'kranaatti' && Math.hypot(a.ex - ${ai.x}, a.ez - ${ai.z}) < 25) || mu.lista[2].hp < 260;`); }
tarkista('AI pommittaa muuntamoa', ammuttu, await js(`const s = window._aiH.jasenet[0]; return 'hp ' + Math.round(mu.lista[2].hp) + ' liikkuu ' + s.liikkuu + ' polku ' + !!s.polku + ' kasky ' + JSON.stringify(s.kasky?.tyyppi) + ' aj ' + s.heitinAj.toFixed(1) + ' tila ' + s.tila + ' d ' + Math.hypot(s.x - ${ai.x}, s.z - ${ai.z}).toFixed(0) + ' pim ' + !!peli._pimennettava(s);`));
await js(`window._aiK._hiipii = null; clearInterval(window._pito); return 1;`);

// 6) neon: the kiosk feeding R49 goes and Piletti's sign dies
const neon = JSON.parse(await js(`const t = P.kartta.talot.get('R49'); const m = mu.lista.find((q) => q.talot.includes(t)); const ennen = P.maamerkit.neonit.kyltit.filter((k) => k.talo === t).map((k) => k.elossa.filter(Boolean).length);
  mu.tuhoa(m, peli); window._m49 = m; return JSON.stringify({ x: m.x, z: m.z, ennen });`));
await katso(-12, 4, 70);
await sleep(700);
if (OUT) await b.kuva(`${OUT}/yo_ohjaus_2_neon_sammuu.jpg`);
await sleep(3500);
const jalkeen = JSON.parse(await js(`const t = P.kartta.talot.get('R49'); return JSON.stringify(P.maamerkit.neonit.kyltit.filter((k) => k.talo === t).map((k) => k.elossa.filter(Boolean).length));`));
tarkista('neon sammuu sähkökatkossa', jalkeen.every((n) => n === 0), `ennen ${neon.ennen} jälkeen ${jalkeen}`);
if (OUT) await b.kuva(`${OUT}/yo_ohjaus_3_neon_pimea.jpg`);
console.log('virheet', JSON.stringify(b.virheet.slice(0, 5)));
console.log(tulos.every(Boolean) ? 'KAIKKI OK' : `${tulos.filter((x) => !x).length} VIRHETTÄ`);
b.sulje(); process.exit(0);
