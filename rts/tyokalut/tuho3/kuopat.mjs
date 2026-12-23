// Ultra 23.12. (korjaus): 30 mm:n kuopat RTS-etäisyydeltä. OSAT=j: katselmoijan kiinteä 14 kuopan A-10-jono (siemen 7,
// oletusväri eli kutsu kuten iskut.js) + 4 dronen kokoista, kuvat 170 m ja 90 m ja lähikuva. OSAT=a: oikea A-10-isku
// nurmelle ja parkkipaikalle (iskut.js:n oma reitti), kuvat ohilennon jälkeen.
// OUT=… TAG=… [URL=…] [OSAT=ja] node rts/tyokalut/tuho3.mjs rts/tyokalut/tuho3/kuopat.mjs
const OUT = process.env.OUT, TAG = process.env.TAG, OSAT = process.env.OSAT || 'j';
const maara = `(() => { const k = T.P.ef.kraatterit; return k.isot ? 'isot ' + k.isot.mesh.count + ', pienet ' + k.pienet.mesh.count : 'kraattereita ' + k.mesh.count; })()`;
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`); await sleep(1500);
  await js(`T.P.asetaAika('paiva'); T.puhdas()`);
  const k = (n) => kuva(OUT + `/${TAG}_${n}.jpg`);
  if (OSAT.includes('j')) {
    console.log(await js(`(() => { const ef = T.P.ef; let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 14; i++) ef.kraatterit.lisaa(104 + i * 2.6, -36 + i * 1.3, 0.9 + R() * 0.8);
      for (let i = 0; i < 4; i++) ef.kraatterit.lisaa(112 + i * 4, -16, 1.3 + R() * 0.8);
      return 'ok'; })()`), await js(maara));
    await js(`T.kamera(122, -27, 170, 0.95)`); await sleep(2500); await k('a10_170');
    await js(`T.kamera(122, -27, 90, 0.8)`); await sleep(2000); await k('a10_90');
    await js(`T.vapaa(126, 9, -12, 118, 0, -27)`); await sleep(2000); await k('a10_lahi');
    if (OSAT.includes('a')) { await js(`delete T.P.rtsk.paivita`); }
  }
  if (OSAT.includes('a')) {
    // a lawn north of the crater field and the parking lot west of it (kraatterit.mjs: 76,-46 / 84,-38 is asphalt)
    await js(`T.kamera(100, -60, 170, 0.95)`); await sleep(1500);
    console.log(await js(`T.P.peli.kaytaTuki(0, 'a10', 112, -64)`));
    for (let i = 0; i < 40; i++) { await sleep(1000); if (await js(`T.P.ef.kraatterit.pienet ? T.P.ef.kraatterit.pienet.mesh.count > 10 : T.P.ef.kraatterit.mesh.count > 10`)) break; }
    await sleep(9000); console.log(await js(maara));
    await js(`T.kamera(100, -60, 170, 0.95)`); await sleep(1500); await k('isku_170');
    await js(`T.kamera(100, -60, 90, 0.8)`); await sleep(1500); await k('isku_90');
  }
};
