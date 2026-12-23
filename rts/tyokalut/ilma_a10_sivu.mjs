// A-10 strafe seen side on from a fixed RTS camera (rts-ilma, 23.12.): the 30 mm hits of one gun run on open ground
// next to R34, so the spouts and the dust wall can be compared run to run (the strike camera picks its own angle).
// The strike is ordered for side 1 (the strike camera only follows side 0); the HUD is hidden for the pictures.
// Käyttö: OUT=/kansio node rts/tyokalut/ilma_a10_sivu.mjs [etuliite=a10sivu_] [aika=paiva]
//   kuvat: 1 = 0,5 s ensimmäisestä osumasta, 2 = 1,2 s, 3 = 2,2 s, 4 = 3,5 s, 5 = 6 s, 6 = 9 s
import fs from 'node:fs';
import path from 'node:path';
import { avaa, sleep } from './cdp_lib.mjs';

const [, , etu = 'a10sivu_', aika = 'paiva'] = process.argv;
const OUT = process.env.OUT || '.';
const b = await avaa({ w: 1280, h: 720 });
setTimeout(() => { console.log('AIKAKATKAISU'); b.sulje(); process.exit(2); }, 240000);
try {
  await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
  for (let i = 0; i < 160 && !(await b.arvo('!!window.PELTOSAARI?.ilmatuki')); i++) await sleep(500);
  await b.arvo(`document.querySelector('[data-vaikeus="1"]').click()`);
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  await b.arvo(`window.PELTOSAARI.asetaAika('${aika}')`);
  await sleep(800);
  console.log(await b.arvo(`(() => { const P = window.PELTOSAARI, k = P.kartta; P.peli.hiekka = true; P.komentaja.paivita = () => {};
    const t = k.taloLista.find((t) => t.id === 'R34');
    // the open spot nearest R34 whose whole 80 m north-south strafe line (and 7 m either side) is clear of houses
    let paras = null;
    for (let dx = -90; dx <= 90; dx += 5) for (let dz = -90; dz <= 90; dz += 5) {
      const x = t.x + dx, z = t.z + dz; let vapaa = true;
      for (let s = -44; s <= 44 && vapaa; s += 4) for (const v of [-7, 0, 7]) if (k.taloKohdassa(x + v, z + s)) { vapaa = false; break; }
      const d = Math.hypot(dx, dz);
      if (vapaa && (!paras || d < paras.d)) paras = { x, z, d };
    }
    window.__p = paras;
    const I = P.peli.iskut, f = I._tykinosuma.bind(I);
    window.__osumat = 0; I._tykinosuma = (...a) => { if (!window.__osumat++) window.__eka = performance.now(); return f(...a); };
    I.tilaa(1, 'a10', paras.x, paras.z);
    const m = I.merkit[I.merkit.length - 1];
    // side on to the line, low, from whichever side has a clear view (no house or roof between the camera and the line);
    // the RTS camera is replaced by a fixed pose for the test (it climbs over roofs by itself)
    const et = ${+(process.env.ET || 42)}, h = ${+(process.env.KORKEUS || 8)}, ehd = [Math.PI / 2, -Math.PI / 2, 1.1, -1.1, 2.0, -2.0].map((d) => m.suunta + d).map((ki) => {
      const cx = paras.x + Math.sin(ki) * et, cz = paras.z + Math.cos(ki) * et;
      let n = 0; for (const s of [-25, -10, 0, 10, 25]) if (!k.osuma(cx, h, cz, paras.x + m.dx * s, 3, paras.z + m.dz * s)) n++;
      return { cx, cz, n };
    }).sort((a, b) => b.n - a.n);
    const c = ehd[0], r = P.rtsk;
    r.paivita = function () { const K = P.kamera; K.position.set(c.cx, h, c.cz); K.lookAt(paras.x, 5, paras.z); K.fov = 42; K.near = 0.5; K.far = 3000; K.updateProjectionMatrix(); K.updateMatrixWorld();
      this.kohde.set(paras.x, 0, paras.z); this.varjo.x = paras.x; this.varjo.z = paras.z; this.varjo.sade = 120; this.sumuEtaisyys = 300; };
    document.getElementById('hud').style.display = 'none';
    return 'kohde ' + paras.x.toFixed(0) + ',' + paras.z.toFixed(0) + ' suunta ' + m.suunta.toFixed(2) + ' näkyvyys ' + c.n + '/5'; })()`));
  for (let i = 0; i < 600 && !(await b.arvo('window.__osumat > 0')); i++) await sleep(50);
  const t0 = Date.now();
  let n = 1;
  for (const s of [0.5, 1.2, 2.2, 3.5, 6, 9]) {
    while (Date.now() - t0 < s * 1000) await sleep(20);
    const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    fs.writeFileSync(path.join(OUT, `${etu}${n++}.jpg`), Buffer.from(r.data, 'base64'));
  }
  console.log(await b.arvo(`JSON.stringify({ osumia: window.__osumat, savu: window.PELTOSAARI.ef.savu.n, pilvet: window.PELTOSAARI.ef.pilvet.n })`));
} catch (e) { console.log('TESTI KESKEYTYI:', e.message); }
console.log('virheet:', JSON.stringify(b.virheet.slice(0, 8)));
b.sulje();
process.exit(0);
