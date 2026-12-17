// Efektien ennen/jälkeen-kuvat samoista tilanteista: räjähdys maassa (päivä), palava talo päivällä ja yöllä
// (lähi- ja kaukokuva), romahdus. Käyttö: OUT=/kansio TAG=ennen node rts/tyokalut/tuho3.mjs rts/tyokalut/tuho3/efektit.mjs
// OSAT=rpk (r = räjähdys, p = palo, k = romahdus) rajaa.
const OUT = process.env.OUT || '/private/tmp/claude-501/s/342692212726/scratchpad/k';
const TAG = process.env.TAG || 'x', OSAT = process.env.OSAT || 'rpk';
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  await js(`T.P.asetaAika('paiva'); T.puhdas()`);
  const k = async (nimi) => kuva(OUT + `/${TAG}_${nimi}.jpg`);
  if (OSAT.includes('r')) {
    await js(`T.vapaa(112,26,-22,72,3,-50)`);
    await sleep(2500);
    await js(`T.isku('raketti', 76, 0.2, -46)`);
    for (const [ms, n] of [[60, 'r1'], [250, 'r2'], [700, 'r3'], [2000, 'r4'], [5000, 'r5']]) { await sleep(ms); await k(n); }
    await js(`T.isku('ohjus', 84, 0.2, -38)`);
    for (const [ms, n] of [[70, 'r6'], [400, 'r7'], [3000, 'r8']]) { await sleep(ms); await k(n); }
  }
  if (OSAT.includes('v')) {   // six identical rockets side by side: do they look alike?
    await js(`T.vapaa(${process.env.VKAM || '95,34,4,95,1,-42'})`);
    await sleep(2000);
    await js(`for (let i = 0; i < 6; i++) T.isku('raketti', 72 + i * 9, 0.2, -40)`);
    for (const [ms, n] of [[90, 'v1'], [500, 'v2'], [2200, 'v3']]) { await sleep(ms); await k(n); }
    await sleep(6000);
  }
  if (OSAT.includes('y')) {   // night blasts: the flash, hot debris cooling down, the dust lit by the fire
    await js(`T.P.asetaAika('yo')`);
    await js(`T.vapaa(${process.env.VKAM || '95,24,-6,92,1,-42'})`);
    await sleep(2500);
    await js(`T.isku('raketti', 84, 0.2, -40); T.isku('ohjus', 100, 0.2, -44)`);
    for (const [ms, n] of [[80, 'y1'], [400, 'y2'], [1200, 'y3'], [2500, 'y4']]) { await sleep(ms); await k(n); }
    await js(`T.P.asetaAika('paiva')`); await sleep(1500);
  }
  if (OSAT.includes('p')) {
    // a burning block of flats: holes in the east wall, fires at them
    await js(`(() => { const t = T.talo('R40'); t.hp = t.hpMax * 0.5;
      for (const [z, y] of [[-60, 4], [-54, 10], [-48, 7]]) T.ammu('R40', 90, z, 60, z, y, 'raketti');
      while (t.palot.length < 4) T.P.tuho._sytyta(t, 0.75); return t.palot.map(p => p.luonne).join(','); })()`).then(console.log);
    await js(`T.vapaa(100,16,-40,66,8,-55)`);
    await sleep(7000); await k('p1');
    await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(1500); await k('p2');
    await js(`T.P.asetaAika('yo')`);
    await js(`T.vapaa(100,16,-40,66,8,-55)`); await sleep(3500); await k('p3');
    await sleep(400); await k('p3b');
    await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(1500); await k('p4');
    await js(`T.P.asetaAika('paiva')`);
    await sleep(1500);
  }
  if (OSAT.includes('i')) {   // a standing block on fire (no staged collapse): flames from the windows
    await js(`(() => { const t = T.talo('R40'); t._vaihe = t.vaiheet.length; t.hp = t.hpMax * 0.62;
      for (const [z, y] of [[-60, 4], [-50, 7]]) T.ammu('R40', 90, z, 60, z, y, 'kranaatti');
      t._vaihe = t.vaiheet.length; while (t.palot.length < 2) T.P.tuho._sytyta(t, 0.6); return t.palot.length + ' paloa, hp ' + Math.round(t.hp / t.hpMax * 100); })()`).then(console.log);
    await js(`T.vapaa(${process.env.IKAM || '97,9,-70,62,8,-52'})`);
    await sleep(22000); await k('i1');
    console.log('ikkunapaloja', await js(`(T.talo('R40').ikkunaPalot || []).length`));
    await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(1500); await k('i2');
    await js(`T.vapaa(250,70,160,60,40,-60)`); await sleep(12000); await k('i2b');   // the smoke column from afar
    await js(`T.P.asetaAika('yo')`);
    await js(`T.vapaa(${process.env.IKAM || '97,9,-70,62,8,-52'})`); await sleep(3000); await k('i3');
    await js(`T.vapaa(150,48,15,66,12,-55)`); await sleep(1500); await k('i4');
  }
  if (OSAT.includes('k')) {
    await js(`T.vapaa(${process.env.KKAM || '150,40,10,66,8,-55'})`);
    await sleep(800);
    console.log('romahdus', await js(`(() => { const t = T.talo('R40'); T.P.tuho.vahingoita(t, t.hp + 1, null, null, 'ohjus'); return T.P.tuho.romahtavat?.length; })()`));
    for (const [ms, n] of [[700, 'k1'], [700, 'k2'], [800, 'k3'], [1200, 'k4'], [2500, 'k5'], [5000, 'k6']]) { await sleep(ms); await k(n); }
  }
  console.log(await js(`JSON.stringify({ savu: T.P.ef.savu.n, tuli: T.P.ef.tuli.n, liekit: T.P.ef.liekit.n, pilvet: T.P.ef.pilvet.n, massa: T.P.ef.tulimassa.o.length })`));
};
