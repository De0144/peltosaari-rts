// Ruutuajat isoissa sortumissa: tyhjäkäynti, torni kaatuu (R41 pohjoiseen R40:n päälle), torni istuu (R51), parkkikentän ketju.
// Tavallinen RTS-kamera, laatu TÄYSI, normaali nopeus. Tulos: keskiarvo-fps ja hitain 1 % joka ikkunasta.
export default async ({ js, sleep }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  await js(`T.P.laatu.valitse('taysi'); window.__ft = []; (function f(t) { window.__ft.push(t); requestAnimationFrame(f); })(performance.now())`);
  const ikkuna = async (nimi, s) => {
    const a = await js(`performance.now()`); await sleep(s * 1000);
    console.log(nimi, await js(`(() => { const t = window.__ft.filter(v => v >= ${a}); const d = []; for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]); d.sort((x, y) => x - y);
      const ka = d.reduce((x, y) => x + y, 0) / d.length, p99 = d[Math.floor(d.length * 0.99)], max = d[d.length - 1];
      return JSON.stringify({ fps: +(1000 / ka).toFixed(1), hitain1pros_fps: +(1000 / p99).toFixed(1), pisin_ms: +max.toFixed(0), ruutuja: d.length, palat: T.P.fys.palat.length, aktiivisia: T.P.fys.aktiivisia }); })()`));
  };
  await js(`T.kamera(60, -20, 150, 0.9, 1.57)`); await sleep(3000);
  await ikkuna('tyhjäkäynti', 4);
  for (let k = 0; k < 6 && !(await js(`T.talo('R41').romahtanut`)); k++) { await js(`T.ammu('R41', ${60 + (k % 3 - 1) * 5}, -31, ${60 + (k % 3 - 1) * 5}, -13.6, ${1.5 + (k % 2) * 4}, 'ohjus')`); await sleep(500); }
  console.log(await js(`JSON.stringify(T.P.tuho.romahtavat.map(c => c.tapa))`));
  await ikkuna('torni kaatuu (R41 -> R40)', 9);
  await ikkuna('  jälkipöly', 6);
  if (process.env.VAIN === 'kaato') return;
  for (const [x, z] of [[75, 13.2], [40, 20.6], [75, 28], [40, 13.2], [40, 28]]) for (let k = 0; k < 2 && !(await js(`T.talo("R51")._pettaa`)); k++) { await js(`T.ammu('R51', ${x}, ${z + k * 0.8}, 58.6, ${z + k * 0.8})`); await sleep(300); }
  await sleep(900);
  console.log(await js(`JSON.stringify(T.P.tuho.romahtavat.map(c => c.tapa))`));
  await ikkuna('torni istuu (R51)', 7);
  await js(`T.kamera(192, 238, 110, 0.9, 1.57)`); await sleep(2500);
  await js(`T.isku('kasikranaatti', 191.8, 0.5, 238.6)`);
  await ikkuna('parkkikentän ketju 0-12 s', 12);
  await ikkuna('parkkikentän ketju 12-30 s', 18);
  console.log('laatu', await js(`T.P.laatu.taso`));
};
