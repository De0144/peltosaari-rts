// #9 Piippu kaatuu: kaksi rakettia (säröt), sitten ohjus juureen pohjoispuolelle -> kaatuu etelään.
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  if (process.env.AIKA) await js(`T.P.asetaAika('${process.env.AIKA}')`);
  await js(`T.puhdas(); T.vapaa(${process.env.KAM || '-268,30,205,-350,17,182'})`);
  await sleep(2500);
  await kuva(OUT + '/p_a.jpg');
  await js(`T.isku('raketti', -350, 1, 163.5)`); await sleep(1200);
  await js(`T.isku('raketti', -350, 1, 163.5)`); await sleep(1500);
  await kuva(OUT + '/p_b_sarot.jpg');
  console.log(await js(`JSON.stringify(T.P.tuho.piiput?.lista.map(p => [Math.round(p.hp), p.sarot, p.tila]))`));
  await js(`T.isku('raketti', -350, 1, 163.5)`); await sleep(1200);
  await js(`T.isku('raketti', -350, 1, 163.5)`); await sleep(1200);
  await js(`T.isku('ohjus', -350, 1, 163.5)`);
  const odota = async (ika) => { for (let i = 0; i < 300; i++) { const v = await js(`(T.P.tuho.piiput.lista[0].tila === 2 ? 99 : T.P.tuho.piiput.lista[0].ika ?? -1)`); if (v >= ika) return v; await sleep(40); } };
  for (const ika of (process.env.IAT || '1.2,2.2,3.0,3.6,4.1,4.6,5.2,6.5').split(',').map(Number)) { await odota(ika); await kuva(OUT + `/p_i${ika.toFixed(1)}.jpg`); console.log(ika, await js(`JSON.stringify([T.P.tuho.piiput.lista[0].th.toFixed(2), T.P.tuho.piiput.lista[0].osat.map(o => o.tila + (o.vapaa ? 'v' : 's'))])`)); }
  await sleep(5000); await kuva(OUT + '/p_z.jpg');
};
