// Vaurion vaiheet: raketti seinään (reikä aukeaa nykäyksin, valuma, roikkuva laatta), sitten ohjus (osa talosta murenee ylhäältä alas).
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  if (process.env.AIKA) await js(`T.P.asetaAika('${process.env.AIKA}')`);
  await js(`T.puhdas(); T.vapaa(${process.env.KAM || '92,13,-50,66,7,-56'})`);
  await sleep(2500);
  const t0 = Date.now(), hetki = async (s, nimi) => { const odota = s * 1000 - (Date.now() - t0); if (odota > 0) await sleep(odota); await kuva(OUT + `/v_${nimi}.jpg`); };
  console.log(await js(`T.ammu('R40', 90, -58, 60, -58, 7.5, 'raketti')`));
  const a = Date.now() - t0;
  for (const [s, n] of [[0.12, 'a1'], [0.6, 'a2'], [1.4, 'a3'], [3.2, 'a4'], [6.5, 'a5']]) await hetki(a / 1000 + s, n);
  console.log(await js(`JSON.stringify({ reiat: T.talo('R40').reiat.map(h => [+h.s.toFixed(2), h.s1]), roikkuu: T.P.tuho.vaiheet.roikkuvat.length, valumat: T.P.tuho.vaiheet.valumat.length })`));
  console.log(await js(`T.ammu('R40', 90, -52, 60, -52, 5, 'ohjus')`));
  const b = Date.now() - t0;
  for (const [s, n] of [[0.25, 'b1'], [0.7, 'b2'], [1.1, 'b3'], [1.5, 'b4'], [2.0, 'b5'], [3.0, 'b6'], [7, 'b7']]) await hetki(b / 1000 + s, n);
  console.log(await js(`JSON.stringify({ palat: T.talo('R40').palat?.map(p => [p.y, +(p.yNyt ?? -1).toFixed(1)]), hp: Math.round(T.talo('R40').hp / T.talo('R40').hpMax * 100), lohkeaa: T.P.tuho.vaiheet.lohkeavat.length, fps: document.getElementById('fps')?.textContent })`));
};
