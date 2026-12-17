// #3 Rakenneröntgen: R41:een kaksi ohjusta maantasoon itäpuolelle (pylväät poikki, reiät), § pohjassa, kursori R41:n päällä.
const OUT = process.env.OUT || '/private/tmp/claude-501/s/872884690173/scratchpad/k';
export default async ({ js, sleep, kuva, b }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`);
  await sleep(1500);
  await js(`T.P.laatu.valitse('taysi'); T.kamera(58, -8, 120, 0.75, 1.2)`);
  await sleep(2500);
  await js(`T.ammu('R41', 75, -18, 60, -18, 1.5, 'raketti')`); await sleep(400);
  await js(`T.ammu('R41', 75, -6, 60, -6, 1.5, 'raketti')`); await sleep(400);
  await js(`T.ammu('R41', 75, -12, 60, -12, 12, 'raketti')`); await sleep(400);
  await js(`T.ammu('R51', 40, 20, 58, 20, 7, 'kranaatti')`);
  await sleep(6000);
  await kuva(OUT + '/r_0.jpg');
  const [x, y] = JSON.parse(await js(`(() => { const p = new T.P.kamera.position.constructor(60, 10, -13).project(T.P.kamera); return JSON.stringify([(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]); })()`));
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Backquote', key: '§' });
  await sleep(1500);
  await kuva(OUT + '/r_1.jpg');
  console.log(await js(`JSON.stringify({ v: (await import('/rts/src/rontgen.js')).RONTGEN.value, teksti: T.P.tuho.rontgen.teksti.textContent })`));
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Backquote', key: '§' });
  await sleep(1200);
  console.log(await js(`(await import('/rts/src/rontgen.js')).RONTGEN.value`));
};
