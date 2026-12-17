// #2 Torni kaatuu: ohjuksia yhdelle sivulle, kuvat romahduksen iän mukaan (hidastettuna).
// Ympäristö: TALO=R41 SX=-1 SZ=0 (hyökkäyssivu = kaatumissuunta) XZ=46,-13 KI=3.14 ET=105 KA=0.72 IAT=1,2.2,... OUT=kansio
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
const ID = process.env.TALO || 'R41';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  if (process.env.AIKA) await js(`T.P.asetaAika('${process.env.AIKA}')`);
  const t = JSON.parse(await js(`JSON.stringify((({x, z, bbox, korkeus}) => ({x, z, bbox, korkeus}))(T.talo('${ID}')))`));
  const sx = +(process.env.SX ?? 1), sz = +(process.env.SZ ?? 0);
  const [kx, kz] = (process.env.XZ || `${t.x + sx * 12},${t.z + sz * 12}`).split(',').map(Number);
  await js(`T.puhdas(); T.kamera(${kx}, ${kz}, ${process.env.ET || 100}, ${process.env.KA || 0.6}, ${process.env.KI || 0})`);
  if (process.env.KAM) await js(`T.vapaa(${process.env.KAM})`);   // KAM=px,py,pz,tx,ty,tz
  await sleep(2500);
  await kuva(OUT + '/k_a.jpg');
  for (let k = 0; k < 8 && !(await js(`T.talo('${ID}').romahtanut`)); k++) {
    const f = (k % 3 - 1) * 5;
    if (k === 1) await js(`T.hidasta(0.25)`);
    const r = (sx ? (t.bbox.x1 - t.bbox.x0) : (t.bbox.z1 - t.bbox.z0)) / 2 + 5;   // from just outside the facade (a neighbour may stand close)
    const osui = await js(`T.ammu('${ID}', ${t.x + sx * r - sz * f}, ${t.z + sz * r + sx * f}, ${t.x - sz * f}, ${t.z + sx * f}, ${1.5 + (k % 2) * 4}, 'ohjus')`);
    if (osui !== 'ok') console.log('ammu:', osui);
    await sleep(700);
  }
  console.log(await js(`JSON.stringify({ rom: T.talo('${ID}').romahtanut, c: T.P.tuho.romahtavat.map(c => [c.tapa, c.d?.nimi, c.segs?.length]) })`));
  if (!(await js(`T.talo('${ID}').romahtanut`))) return;
  const odota = async (ika) => { for (let i = 0; i < 500; i++) { const v = await js(`T.P.tuho.romahtavat[0]?.ika ?? (T.talo('${ID}').romahtanut ? 99 : -1)`); if (v >= ika) return v; await sleep(40); } };
  for (const ika of (process.env.IAT || '1.0,2.2,3.0,3.6,4.1,4.5,4.9,5.3,5.8,6.5,7.5').split(',').map(Number)) {
    await odota(ika); await kuva(OUT + `/k_i${ika.toFixed(1).padStart(4, '0')}.jpg`);
    console.log(ika, await js(`JSON.stringify(T.P.tuho.romahtavat.map(c => [c.th?.toFixed(2), c.segs?.map(s => s.tila + (s.vapaa ? 'v' : 's'))]))`));
  }
  await js(`T.hidasta(1)`);
  await sleep(4000); await kuva(OUT + '/k_z1.jpg');
  await sleep(6000); await kuva(OUT + '/k_z2.jpg');
  console.log(await js(`JSON.stringify({ kesken: T.P.tuho.romahtavat.length, vauriot: T.P.kartta.taloLista.filter(q => q.hp < q.hpMax).map(q => [q.id, Math.round(q.hp / q.hpMax * 100)]) })`));
};
