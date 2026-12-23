// Ultra 23.12.: palon savun hehku alta: palava R40 (4 paloa), päivä ja yö, lähi / keski / kauka / RTS 170 m.
// OUT=… TAG=… [URL=…] node rts/tyokalut/tuho3.mjs rts/tyokalut/tuho3/savuhehku.mjs
const OUT = process.env.OUT, TAG = process.env.TAG;
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`); await sleep(1500);
  await js(`T.P.asetaAika('paiva'); T.puhdas()`);
  const k = (n) => kuva(OUT + `/${TAG}_${n}.jpg`);
  console.log(await js(`(() => { const t = T.talo('R40'); t.hp = t.hpMax * 0.5; t._vaihe = t.vaiheet.length;
    for (const [z, y] of [[-60, 4], [-54, 10], [-48, 7]]) T.ammu('R40', 90, z, 60, z, y, 'raketti');
    t._vaihe = t.vaiheet.length; while (t.palot.length < 4) T.P.tuho._sytyta(t, 0.75); return t.palot.map(p => p.luonne).join(','); })()`));
  await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(12000); await k('sh_keski_paiva');
  await js(`T.P.asetaAika('yo')`); await sleep(3500); await k('sh_keski_yo');
  await js(`T.vapaa(100,16,-40,66,8,-55)`); await sleep(2500); await k('sh_lahi_yo');
  await js(`T.vapaa(250,70,160,60,40,-60)`); await sleep(3000); await k('sh_kauka_yo');
  await js(`delete T.P.rtsk.paivita; T.kamera(85, -45, 170, 0.95)`); await sleep(2500); await k('sh_rts_yo');
  await js(`T.P.asetaAika('paiva')`); await sleep(2500); await k('sh_rts_paiva');
};
