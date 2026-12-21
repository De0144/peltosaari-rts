// Kosketuslevyn kameraohjauksen testi (mykistetty headless): node rts/tyokalut/kamera_kosketuslevy.mjs
// Synteettiset wheel-tapahtumat CDP:llä (Input.dispatchMouseEvent mouseWheel + modifiers), murto-osadeltat kuten
// macOS-kosketuslevyltä. Mittaa kameran etäisyyden katsepisteeseen ja korkeuden ennen ja jälkeen jokaisen syötteen.
// Käyttäjä 18.12.2026: "touchbard on vaan liikkumiseen control pohjassa se pyörii ja vaikka shifti pohjassa se zoomaa."
import { avaa, sleep } from './cdp_lib.mjs';
const b = await avaa({ w: 1600, h: 900 });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(3000);
await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
await b.arvo(`(() => { window.PELTOSAARI.hud.nopeus = 0; return 1; })()`);
const MOD = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const tila = async () => JSON.parse(await b.arvo(`(() => { const k = window.PELTOSAARI.rtsk, p = k.k.position;
  return JSON.stringify({ katto: k.esteKorkeus(p.x, p.z), mpx: k._metriaPikselille(), et: Math.hypot(p.x - k.kohde.x, p.y - 1.7 * k.matala, p.z - k.kohde.z), kork: p.y, ki: k.kierto, ka: k.kallistus, etT: k.etTavoite, x: k.kohde.x, z: k.kohde.z }); })()`));
const aseta = (v) => b.arvo(`(() => { const k = window.PELTOSAARI.rtsk; k.kohde.set(${v.x}, 0, ${v.z}); k.etTavoite = k.etaisyys = ${v.et}; k.kaTavoite = k.kallistus = ${v.ka}; k.kiTavoite = k.kierto = ${v.ki}; return 1; })()`);
const rulla = (dx, dy, modifiers = 0) => b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 450, deltaX: dx, deltaY: dy, modifiers });
const nappi = (tyyppi) => b.send('Input.dispatchKeyEvent', { type: tyyppi, key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: tyyppi === 'keyDown' ? MOD.ctrl : 0 });
// a trackpad swipe: ~60 events/s, fractional deltas, then a decaying momentum tail
async function pyyhkaise(sek, dx, dy, modifiers = 0, valvo = null) {
  const n = Math.round(sek * 60);
  for (let i = 0; i < n; i++) {
    const hanta = i > n * 0.75 ? Math.pow(0.9, i - n * 0.75) : 1;
    await rulla(dx * hanta + Math.sin(i) * 0.37, dy * hanta + Math.cos(i * 1.3) * 0.41, modifiers);
    await sleep(1000 / 60);
    if (valvo && i % 3 === 0) valvo(await tila());
  }
  await sleep(700);
}
const tulos = [];
let virheita = 0;
const kirjaa = (nimi, ok, teksti) => { tulos.push(`${ok ? 'OK  ' : 'VIKA'} ${nimi}: ${teksti}`); if (!ok) virheita++; };
const f = (x) => x.toFixed(2);

// 1) plain swipe 3 s across the blocks at several zooms: distance and height must not move
const r41 = JSON.parse(await b.arvo(`JSON.stringify((({x,z}) => ({x,z}))(window.PELTOSAARI.kartta.talot.get('R41')))`));
// the camera sits east of the look point (kierto PI/2): start west of R41 and swipe so ~140 m of blocks pass under the lens
for (const et of [170, 60, 35, 20]) {
  await aseta({ x: r41.x - 90, z: r41.z + 20, et, ka: 0.95, ki: Math.PI / 2 }); await sleep(1500);
  const a = await tila(); let mi = { et: a.et, kork: a.kork }, ma = { ...mi }, katto = 0;
  const px = 140 / (180 * 0.85 * a.mpx);   // px per event for ~140 m over the 3 s swipe
  await pyyhkaise(3, px * 0.95, px * 0.3, 0, (t) => { katto = Math.max(katto, t.katto); mi = { et: Math.min(mi.et, t.et), kork: Math.min(mi.kork, t.kork) }; ma = { et: Math.max(ma.et, t.et), kork: Math.max(ma.kork, t.kork) }; });
  const l = await tila();
  const vaihtelu = Math.max(ma.et - mi.et, ma.kork - mi.kork, Math.abs(l.et - a.et), Math.abs(l.kork - a.kork));
  kirjaa(`pyyhkäisy, zoom ${et}`, vaihtelu < 0.05 && Math.hypot(l.x - a.x, l.z - a.z) > 5,
    `siirtyi ${f(Math.hypot(l.x - a.x, l.z - a.z))} m, korkein katto linssin alla ${f(katto)} m; etäisyys ${f(a.et)} → ${f(l.et)} (vaihteluväli ${f(mi.et)}–${f(ma.et)}), korkeus ${f(a.kork)} → ${f(l.kork)} (vaihteluväli ${f(mi.kork)}–${f(ma.kork)})`);
}
// 2) Ctrl (real key down) + swipe: the angle turns, the distance stays
await aseta({ x: r41.x, z: r41.z, et: 120, ka: 0.95, ki: Math.PI / 2 }); await sleep(1500);
{ const a = await tila(); await nappi('keyDown'); await pyyhkaise(1, 3, 0.4, MOD.ctrl); await nappi('keyUp'); await sleep(600); const l = await tila();
  kirjaa('Ctrl + vaakapyyhkäisy', Math.abs(l.ki - a.ki) > 0.3 && Math.abs(l.et - a.et) < 0.5, `kierto ${f(a.ki)} → ${f(l.ki)}, etäisyys ${f(a.et)} → ${f(l.et)}`); }
{ const a = await tila(); await nappi('keyDown'); await pyyhkaise(1, 0.3, 3, MOD.ctrl); await nappi('keyUp'); await sleep(600); const l = await tila();
  kirjaa('Ctrl + pystypyyhkäisy', Math.abs(l.ki - a.ki) > 0.3 && Math.abs(l.et - a.et) < 0.5, `kierto ${f(a.ki)} → ${f(l.ki)}, etäisyys ${f(a.et)} → ${f(l.et)}`); }
// 3) Shift + swipe: zoom (vertical, and the horizontal form macOS turns Shift + vertical into)
for (const [nimi, dx, dy] of [['Shift + pystypyyhkäisy', 0.2, 3], ['Shift + vaaka (macOS:n muunnos)', 3, 0]]) {
  await aseta({ x: r41.x, z: r41.z, et: 120, ka: 0.95, ki: Math.PI / 2 }); await sleep(1200);
  const a = await tila(); await pyyhkaise(1, dx, dy, MOD.shift); const l = await tila();
  kirjaa(nimi, Math.abs(l.et - a.et) > 10 && Math.abs(l.ki - a.ki) < 0.01, `etäisyys ${f(a.et)} → ${f(l.et)}, kierto ${f(a.ki)} → ${f(l.ki)}`);
}
// 4) pinch: wheel with ctrlKey but no Control keydown
await aseta({ x: r41.x, z: r41.z, et: 120, ka: 0.95, ki: Math.PI / 2 }); await sleep(1200);
{ const a = await tila(); for (let i = 0; i < 40; i++) { await rulla(0, 2.4 + Math.sin(i) * 0.3, MOD.ctrl); await sleep(16); } await sleep(700); const l = await tila();
  kirjaa('nipistys (ctrlKey ilman näppäintä)', Math.abs(l.et - a.et) > 10 && Math.abs(l.ki - a.ki) < 0.01, `etäisyys ${f(a.et)} → ${f(l.et)}, kierto ${f(a.ki)} → ${f(l.ki)}`); }
// 5) mouse wheel notches (deltaY 100, no deltaX): still pans, no zoom
await aseta({ x: r41.x - 100, z: r41.z, et: 120, ka: 0.95, ki: Math.PI / 2 }); await sleep(1200);
{ const a = await tila(); for (let i = 0; i < 6; i++) { await rulla(0, 100); await sleep(80); } await sleep(700); const l = await tila();
  kirjaa('hiiren rulla', Math.abs(l.et - a.et) < 0.05 && Math.hypot(l.x - a.x, l.z - a.z) > 5, `siirtyi ${f(Math.hypot(l.x - a.x, l.z - a.z))} m, etäisyys ${f(a.et)} → ${f(l.et)}`); }
// 6) Alt + swipe still rotates
{ const a = await tila(); await pyyhkaise(0.5, 3, 0, MOD.alt); const l = await tila();
  kirjaa('Alt + pyyhkäisy', Math.abs(l.ki - a.ki) > 0.2, `kierto ${f(a.ki)} → ${f(l.ki)}`); }
console.log(tulos.join('\n'));
console.log('sivun virheet', JSON.stringify(b.virheet.slice(0, 5)));
console.log(virheita ? `${virheita} VIKAA` : 'KAIKKI OK');
b.sulje(); process.exit(virheita ? 1 : 0);
