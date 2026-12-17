// #1 Pylväikkö pettää: R51:n maantasoon osumia molemmille pitkille sivuille, kuvat romahduksen iän mukaan.
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  if (process.env.AIKA) await js(`T.P.asetaAika('${process.env.AIKA}')`);
  const [kx, kz] = (process.env.XZ || '58,20').split(',').map(Number);
  await js(`T.puhdas(); T.kamera(${kx}, ${kz}, ${process.env.ET || 85}, ${process.env.KA || 0.45}, ${process.env.KI || 1.2})`);
  if (process.env.KAM) await js(`T.vapaa(${process.env.KAM})`);
  await sleep(2500);
  const pisteet = [[75, 13.2], [40, 20.6], [75, 28], [40, 13.2]];
  let n = 0;
  for (const [x, z] of pisteet) {
    if (n === 3) { await kuva(OUT + '/i_a.jpg'); await js(`T.hidasta(0.2)`); }
    for (let k = 0; k < 2 && !(await js(`T.talo("R51")._pettaa`)); k++) { await js(`T.ammu('R51', ${x}, ${z + k * 0.8}, 58.6, ${z + k * 0.8})`); await sleep(n === 3 ? 1200 : 500); }
    n++;
  }
  const odota = async (ika) => { for (let i = 0; i < 400; i++) { const v = await js(`T.P.tuho.romahtavat[0]?.ika ?? (T.talo('R51').romahtanut ? 99 : -1)`); if (v >= ika) return v; await sleep(40); } };
  for (const ika of (process.env.IAT || '0.5,0.95,1.5,2.2,3.0,3.8,4.3').split(',').map(Number)) { await odota(ika); await kuva(OUT + `/i_i${ika.toFixed(2)}.jpg`); }
  await js(`T.hidasta(1)`);
  await sleep(2500); await kuva(OUT + '/i_z1.jpg');
  await sleep(5000); await kuva(OUT + '/i_z2.jpg');
};
