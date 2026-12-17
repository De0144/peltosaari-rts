// #33 Parkkikentän ketjureaktio: tihein parkkirivi, kranaatti yhteen autoon, kuvat ajan mukaan. Lopuksi kaasupullokaappi.
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  if (process.env.AIKA) await js(`T.P.asetaAika('${process.env.AIKA}')`);
  const a = JSON.parse(await js(`(() => { const A = T.P.kartta.tuhottavat.filter(e => e.laji === 'auto'); let paras = null;
    for (const e of A) { if (Math.abs(e.x) > 250 || Math.abs(e.z) > 250) continue; const n = A.filter(q => Math.hypot(q.x - e.x, q.z - e.z) < 18).length; if (!paras || n > paras.n) paras = { x: e.x, z: e.z, n }; }
    return JSON.stringify(paras); })()`));
  console.log('kenttä', JSON.stringify(a));
  await js(`T.puhdas(); T.vapaa(${process.env.KAM || `${a.x + 26},22,${a.z + 26},${a.x},1,${a.z}`})`);
  await sleep(2500);
  await kuva(OUT + '/a_0.jpg');
  await js(`T.isku('kasikranaatti', ${a.x}, 0.5, ${a.z})`);
  const t0 = Date.now();
  for (const s of (process.env.AJAT || '2,6,10,15,22,32').split(',').map(Number)) {
    const odota = s * 1000 - (Date.now() - t0); if (odota > 0) await sleep(odota);
    await kuva(OUT + `/a_${String(s).padStart(2, '0')}.jpg`);
    console.log(s, await js(`JSON.stringify({ palaa: T.P.kartta.tuhottavat.filter(e => e.laji === 'auto' && e.tila >= 2).length, seurannassa: T.P.tuho.autopalo.palavat.length, polvi: Math.max(0, ...T.P.tuho.autopalo.palavat.map(p => p.polvi)), fps: document.getElementById('fps')?.textContent })`));
  }
  if (process.env.KAASU !== '0') {
    await js(`T.vapaa(-12,8,41,-22,2.5,27)`); await sleep(1500); await kuva(OUT + '/g_0.jpg');
    await js(`T.isku('kranaatti', -20, 0.5, 29)`);
    for (const [s, n] of [[700, 1], [500, 2], [900, 3], [2500, 4]]) { await sleep(s); await kuva(OUT + `/g_${n}.jpg`); }
  }
};
