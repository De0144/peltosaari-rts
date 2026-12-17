// Bottipeli NORMAALI: botti pelaajana, 3x nopeus, AIKA s oikeaa aikaa. Raportoi kellon, joukot, sortumat ja virheet.
export default async ({ js, sleep, b }) => {
  await js(`document.querySelector('#aloitus [data-vaikeus="1"]')?.click()`);
  await sleep(1000);
  await js(`(async () => { const { Komentaja } = await import('/rts/src/komentaja.js'); const { SIM_ASKEL } = await import('/rts/src/saannot.js'); const bot = new Komentaja(T.P.peli, 0); setInterval(() => { try { bot.paivita(SIM_ASKEL); } catch (e) { console.error('bot', e); } }, 33); document.querySelector('button[data-nopeus="3"]')?.click(); return 'bot'; })()`);
  const kesto = +(process.env.AIKA || 180);
  for (let s = 0; s < kesto; s += 30) {
    await sleep(30000);
    console.log(await js(`JSON.stringify({ kello: document.getElementById('kello')?.textContent, omat: T.P.peli.sotilaat.filter(s => s.hp > 0 && s.puoli === 0).length, vihu: T.P.peli.sotilaat.filter(s => s.hp > 0 && s.puoli === 1).length,
      romahtaneet: T.P.kartta.taloLista.filter(t => t.romahtanut).length, lohkoja: T.P.kartta.taloLista.filter(t => t.palat?.length).length, palot: T.P.ef.lahteet.filter(s => s.laji === 'palo').length,
      autoja: T.P.kartta.tuhottavat.filter(e => e.laji === 'auto' && e.tila >= 2).length, roikkuu: T.P.tuho.vaiheet.roikkuvat.length, valumat: T.P.tuho.vaiheet.valumat.length, fps: document.getElementById('fps')?.textContent, loppu: !document.getElementById('loppu')?.hidden })`), 'virheitä', b.virheet.length);
  }
};
