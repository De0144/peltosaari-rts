// Ultra 23.12.: kraatterit nurmella ja asfaltilla, A-10:n kuoppajono (oletusväri), RTS 170/90 m ja lähikuvat, yön paineaaltorengas.
// OUT=… TAG=… [URL=…] node rts/tyokalut/tuho3.mjs rts/tyokalut/tuho3/kraatterit.mjs
const OUT = process.env.OUT, TAG = process.env.TAG;
export default async ({ js, sleep, kuva }) => {
  await js(`document.querySelector('#b-hiekka')?.click()`); await sleep(1500);
  await js(`T.P.asetaAika('paiva'); T.puhdas()`);
  const k = (n) => kuva(OUT + `/${TAG}_${n}.jpg`);
  await js(`T.kamera(118, -30, 170, 0.95)`); await sleep(1500);
  await js(`for (let i = 0; i < 9; i++) T.isku('raketti', 100 + (i % 5) * 9, 0.2, -36 + Math.floor(i / 5) * 12 + (i % 2) * 4)`);
  await js(`for (let i = 0; i < 4; i++) T.isku('kranaatti', 106 + i * 9, 0.2, -12)`);
  await js(`T.isku('raketti', 76, 0.2, -46); T.isku('raketti', 84, 0.2, -38)`);
  console.log(await js(`(() => { const ef = T.P.ef; for (let i = 0; i < 8; i++) ef.kraatterit.lisaa(150 + i * 2.2, -30 + i * 1.1, 0.9 + Math.random() * 0.8); for (let i = 0; i < 3; i++) ef.kraatterit.lisaa(150 + i * 4, -18, 1.3 + Math.random() * 0.8); const kr = ef.kraatterit; return kr.isot ? 'isot ' + kr.isot.mesh.count + ', pienet ' + kr.pienet.mesh.count : kr.mesh.count; })()`));
  await sleep(1200); await k('kr_isku');
  await sleep(14000); await js(`T.hidasta(0)`); await sleep(500);
  await k('kr_rts170');
  await js(`T.kamera(112, -28, 90, 0.8)`); await sleep(1500); await k('kr_rts90');
  await js(`T.vapaa(118, 22, 2, 118, 0, -26)`); await sleep(1500); await k('kr_lahi');
  await js(`T.vapaa(92, 14, -30, 80, 0, -44)`); await sleep(1500); await k('kr_asfaltti');
  await js(`T.vapaa(162, 10, -14, 154, 0, -26)`); await sleep(1500); await k('kr_a10');
  await js(`T.hidasta(1); T.P.asetaAika('yo'); T.vapaa(95, 24, -6, 92, 1, -42)`); await sleep(2500);
  await js(`T.isku('raketti', 84, 0.2, -40)`); await sleep(120); await k('kr_yo_rengas');
};
