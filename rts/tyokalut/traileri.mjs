// Trailer capture (18.12.2026): records ELOKUVA mode (AI vs AI, start-screen button) as a headless-Chrome screencast,
// frame by frame, picture only. The 16.12. trailers' scripts were lost with their session's temp folder; this rebuilds
// the same idea (screencast + ffmpeg). Chrome via avaa() → orphan cleanup and watchdog included.
//   node rts/tyokalut/traileri.mjs <folder> [aika=ilta] [saa=pouta] [seconds=80]
// → <folder>/f_000001.jpg … + ruudut.ffconcat (durations from the screencast timestamps). Editing: see LUEMINUT.md.
import fs from 'node:fs';
import path from 'node:path';
import { avaa, sleep } from './cdp_lib.mjs';

const [OUT, AIKA = 'ilta', SAA = 'pouta', SEK = '80'] = process.argv.slice(2);
if (!OUT) { console.error('käyttö: node traileri.mjs <kansio> [aika] [saa] [sekunnit]'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const b = await avaa({ w: 1280, h: 720 });
try {
  await b.send('Page.navigate', { url: 'http://localhost:8770/rts/' });
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
  await sleep(3000);
  await b.arvo(`document.querySelector('#aloitus [data-aika="${AIKA}"]')?.click()`);
  await b.arvo(`document.querySelector('#aloitus [data-saa="${SAA}"]')?.click()`);
  await sleep(1500);

  const ruudut = [];
  b.kuuntele((m) => {
    if (m.method !== 'Page.screencastFrame') return;
    const { data, metadata, sessionId } = m.params;
    b.send('Page.screencastFrameAck', { sessionId });
    const nimi = `f_${String(ruudut.length + 1).padStart(6, '0')}.jpg`;
    fs.writeFileSync(path.join(OUT, nimi), Buffer.from(data, 'base64'));
    ruudut.push({ nimi, t: metadata.timestamp });
  });
  await b.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await b.arvo(`document.getElementById('b-katsele').click()`);

  const t0 = Date.now();
  let ed = 0;
  while ((Date.now() - t0) / 1000 < +SEK) {
    await sleep(10000);
    console.log(`${Math.round((Date.now() - t0) / 1000)} s: ${ruudut.length} ruutua (${((ruudut.length - ed) / 10).toFixed(1)} fps)`);
    ed = ruudut.length;
  }
  await b.send('Page.stopScreencast');
  await sleep(500);

  const rivit = ['ffconcat version 1.0'];
  for (let i = 0; i < ruudut.length; i++) {
    const d = i + 1 < ruudut.length ? Math.max(0.001, ruudut[i + 1].t - ruudut[i].t) : 1 / 30;
    rivit.push(`file ${ruudut[i].nimi}`, `duration ${d.toFixed(4)}`);
  }
  rivit.push(`file ${ruudut.at(-1).nimi}`);   // concat demuxer: the last file again, otherwise its duration is dropped
  fs.writeFileSync(path.join(OUT, 'ruudut.ffconcat'), rivit.join('\n') + '\n');
  console.log('valmis', ruudut.length, 'ruutua,', (ruudut.at(-1).t - ruudut[0].t).toFixed(1), 's; virheet', b.virheet.slice(0, 5));
} finally {
  b.sulje();
}
process.exit(0);
