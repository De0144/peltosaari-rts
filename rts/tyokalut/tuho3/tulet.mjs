// Tulten luonteet rinnakkain: roihu, lepatus, pieni, kytee, kipina (edessä pienet sade 1.1, takana isot sade 2.2).
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  await js(`T.P.asetaAika('${process.env.AIKA || 'yo'}')`);
  await js(`T.puhdas(); T.vapaa(${process.env.KAM || '41,8,19,40,2,-6'})`);
  await js(`['roihu','lepatus','pieni','kytee','kipina'].forEach((luonne, i) => { T.P.ef.lahde({ laji: 'palo', x: 30 + i * 5, y: 0.3, z: 0, sade: 1.1, teho: 0.8, luonne }); T.P.ef.lahde({ laji: 'palo', x: 30 + i * 5, y: 0.3, z: -9, sade: 2.2, teho: 1, luonne }); })`);
  for (let i = 0; i < 4; i++) { await sleep(i ? 700 : 5000); await kuva(OUT + `/t_${i}.jpg`); }
  console.log(await js(`JSON.stringify(T.P.ef.lahteet.filter(s => s.laji === 'palo').map(s => [s.luonne, +s.voima.toFixed(2)]))`));
};
