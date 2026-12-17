// Sotilaspiirron ruutuaika A/B (mykistetty headless): node rts/tyokalut/hahmot_mittaa.mjs <urlA> <urlB> [kierrokset] [sotilaita]
// Joka kierroksella sivu ladataan, peli pysäytetään ja kartalle asetetaan N sotilasta taisteluasennoissa (juoksee,
// tähtää, makaa, kuollut) kameran eteen. Tiukka silmukka: piirto.paivita() + renderer.render() + readPixels, 60 ruutua.
// Tulostaa mediaanit: koko ruutu ja pelkkä paivita (CPU). Versiot vuorotellen, jotta koneen kuorma jakautuu tasan.
import { avaa, sleep } from './cdp_lib.mjs';
const [A, B] = [process.argv[2], process.argv[3]], KIERROKSET = +(process.argv[4] || 3), N = +(process.argv[5] || 200);
const tulos = { [A]: [], [B]: [] };
for (let k = 0; k < KIERROKSET; k++) for (const url of [A, B]) {
  const b = await avaa({ w: 1600, h: 900 });
  await b.send('Page.navigate', { url });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
  await sleep(3000);
  await b.arvo(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`); await sleep(1200);
  await b.arvo(`document.getElementById('opastus-ohita')?.click()`);
  await b.arvo(`window.PELTOSAARI.laatu.valitse('taysi')`);
  const r = await b.arvo(`(async () => {
    const P = window.PELTOSAARI, peli = P.peli; const { RYHMAT } = await import('/rts/src/saannot.js');
    P.hud.nopeus = 0; peli.nakyvissa = () => true;
    const k = peli.puolet[0].kokoon, kivaari = RYHMAT.find((r) => r.id === 'kivaari');
    let i = 0;
    while (peli.sotilaat.length < ${N}) { const r = peli.synny(i % 2, kivaari); for (const s of r.jasenet) peli.pysayta(s); i++; }
    peli.sotilaat.forEach((s, j) => {
      const a = j * 2.399, d = Math.sqrt(j) * 1.6; s.x = k.x + Math.cos(a) * d; s.z = k.z + Math.sin(a) * d; s.y = 0; s.suunta = a;
      const t = j % 6; s.liikkuu = t < 2; s.juoksee = t === 0; s.kohde = t === 2 || t === 3 ? peli.sotilaat[(j + 1) % peli.sotilaat.length] : null; s.kohdeNakyy = !!s.kohde;
      s.asento = t === 3 ? 'kyykky' : t === 4 ? 'maassa' : 'seiso'; if (t === 5 && j % 12 === 5) { s.tila = 'kuollut'; s.kuoli = peli.aika - 5; }
    });
    const rk = P.rtsk; rk.kohde.set(k.x, 0, k.z); rk.etTavoite = rk.etaisyys = 45; rk.kaTavoite = rk.kallistus = 0.8;
    await new Promise((r) => setTimeout(r, 1500));
    const piirto = P.elokuva.piirto, gl = P.renderer.getContext(), px = new Uint8Array(4), kaikki = [], pv = [];
    const nak = () => true;
    for (let f = 0; f < 70; f++) {
      const t0 = performance.now();
      piirto.paivita(peli.sotilaat, nak, peli.aika + f * 0.016);
      const t1 = performance.now();
      P.renderer.render(P.scene, P.kamera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (f >= 10) { kaikki.push(performance.now() - t0); pv.push(t1 - t0); }
    }
    const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    return JSON.stringify({ ruutu: med(kaikki), paivita: med(pv), n: peli.sotilaat.length, kutsut: P.renderer.info.render.calls });
  })()`);
  console.log(url, r);
  try { tulos[url].push(JSON.parse(r)); } catch { }
  b.sulje();
}
for (const u of [A, B]) {
  const t = tulos[u]; if (!t.length) continue;
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  console.log(u, 'ruutu mediaani', med(t.map((x) => x.ruutu)).toFixed(2), 'ms, paivita', med(t.map((x) => x.paivita)).toFixed(2), 'ms, kutsuja', t[0].kutsut);
}
process.exit(0);
