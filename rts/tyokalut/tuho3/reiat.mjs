// Ultra 23.12.: reiän reuna, noki, lohkeamat ja ikkunasirut lähikuvana (päivä/yö) ja RTS-etäisyydeltä. Palot ensin katolle,
// jotta liekit eivät peitä reikiä. OUT=… TAG=… [URL=…] node rts/tyokalut/tuho3.mjs rts/tyokalut/tuho3/reiat.mjs
const OUT = process.env.OUT, TAG = process.env.TAG;
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`); await sleep(1500);
  await js(`T.P.asetaAika('paiva'); T.puhdas()`);
  const k = (n) => kuva(OUT + `/${TAG}_${n}.jpg`);
  console.log(await js(`(() => { const t = T.talo('R40'); t._vaihe = t.vaiheet.length; t.hp = t.hpMax * 0.7;
    T.P.tuho._sytyta(t, 0.6); T.P.tuho._sytyta(t, 0.6);
    const tulos = [];
    for (const [z, y] of [[-60, 4], [-50, 7], [-44, 10]]) tulos.push(T.ammu('R40', 90, z, 60, z, y, 'kranaatti'));
    t._vaihe = t.vaiheet.length;
    const o = T.P.kartta.osuma(90, 7, -50, 60, 7, -50, null, true);
    window.__p = o.piste; window.__n = o.normaali;
    return tulos.join(',') + ' palot ' + t.palot.length + ' reiat ' + t.reiat.length + ' piste ' + [o.piste.x, o.piste.y, o.piste.z].map((v) => v.toFixed(1)) + ' n ' + [o.normaali.x, o.normaali.z].map((v) => v.toFixed(2)); })()`));
  const lahi = `(() => { const p = window.__p, n = window.__n; T.vapaa(p.x + n.x * 13 - n.z * 5, p.y + 1.5, p.z + n.z * 13 + n.x * 5, p.x, p.y - 0.5, p.z); return 1; })()`;
  await js(lahi); await sleep(9000); await js(`T.hidasta(0)`); await sleep(600); await k('reika_paiva');
  await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(1200); await k('reika_keski_paiva');
  await js(`delete T.P.rtsk.paivita; T.kamera(85, -45, 170, 0.95)`); await sleep(1500); await k('reika_rts_paiva');
  await js(`T.P.asetaAika('yo')`); await js(lahi); await sleep(2500); await k('reika_yo');
  await js(`delete T.P.rtsk.paivita; T.kamera(85, -45, 170, 0.95)`); await sleep(1500); await k('reika_rts_yo');
  await js(`delete T.P.rtsk.paivita; T.kamera(90, -45, 90, 0.95)`); await sleep(1500); await k('reika_rts90_yo');
};
