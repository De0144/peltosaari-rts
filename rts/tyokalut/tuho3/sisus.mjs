// #28 Sisätilojen elämä: rakettireikiä R40:n länsiseinään kolmeen kerrokseen, kamera lähellä reikiä (päivä ja yö).
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  await js(`T.puhdas(); T.vapaa(${process.env.KAM || '84,9,-52,67,7.2,-58'})`);
  await sleep(2000);
  for (const [z, y] of [[-62, 4.6], [-58, 7.5], [-54, 4.6], [-60, 10.4]]) { await js(`T.ammu('R40', 80, ${z}, 60, ${z}, ${y}, 'kranaatti')`); await sleep(350); }
  await sleep(9000);
  console.log(await js(`JSON.stringify({ tv: T.P.tuho.sisus.elama.tvt.length, lamput: T.P.tuho.sisus.elama.lamput.length, kaapelit: T.P.tuho.sisus.elama.kaapelit.length, putket: T.P.tuho.sisus.elama.putket.length, huoneita: T.talo('R40')._huoneet?.size })`));
  await kuva(OUT + '/s_paiva.jpg');
  await js(`T.P.asetaAika('yo')`); await sleep(2500);
  await kuva(OUT + '/s_yo.jpg'); await sleep(700); await kuva(OUT + '/s_yo2.jpg');
};
