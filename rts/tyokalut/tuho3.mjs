// Tuho 3 -session hiljainen kuvaustyökalu (headless, mykistetty). Käyttö:
//   node rts/tyokalut/tuho3.mjs <skenaario.mjs> [leveys korkeus]
// Skenaario-moduuli vie oletuksena async-funktion ({ b, sleep, js, kuva }) => {...}.
// js(lauseke) ajaa sivulla; sivulla on apuri window.T (ks. APURI alla).
import { avaa, sleep } from './cdp_lib.mjs';
import path from 'node:path';
const [, , skenaario, w = 1600, h = 900] = process.argv;
const APURI = `window.T = {
  P: window.PELTOSAARI,
  talo(id) { return this.P.kartta.talot.get(id); },
  kamera(x, z, et = 90, ka = 0.75, ki = null) { const k = this.P.rtsk; k.kohde.set(x, 0, z); k.etTavoite = k.etaisyys = et; k.kaTavoite = k.kallistus = ka; if (ki !== null) { k.kiTavoite = k.kierto = ki; } },
  vapaa(px, py, pz, tx, ty, tz) {   // free camera for a shot: bypasses the RTS camera (haze, shadows and sound still follow the target)
    const k = this.P.rtsk, c = this.P.kamera;
    k.kohde.set(tx, 0, tz); k.varjo = { x: tx, z: tz, sade: 170 }; k.sumuEtaisyys = k.etaisyys = Math.hypot(px - tx, py - ty, pz - tz);
    k.paivita = () => { c.position.set(px, py, pz); c.lookAt(tx, ty, tz); };
  },
  puhdas() { this.P.laatu.valitse('taysi'); for (const e of document.body.children) if (e.tagName !== 'CANVAS') e.style.visibility = 'hidden'; },   // no HUD, no quality guard
  hidasta(k) { this.P.hud.nopeus = k; },
  isku(laji, x, y, z) { this.P.peli._rajahda(laji, x, y, z, 0); },
  ammu(id, ax, az, bx, bz, y = 1.5, laji = 'raketti') {   // straight shot from (ax, az) towards (bx, bz) at height y
    const t = this.talo(id), o = this.P.kartta.osuma(ax, y, az, bx, y, bz, null, true);
    if (!o || o.talo !== t) return 'ohi';
    this.P.peli._rajahda(laji, o.piste.x, o.piste.y, o.piste.z, 0, t, o.normaali); return 'ok';
  },
  osuma(id, kulma, y, laji = 'raketti') {   // shoot a ray at building id from direction kulma (rad) at height y
    const t = this.talo(id), r = Math.max(t.bbox.x1 - t.bbox.x0, t.bbox.z1 - t.bbox.z0) / 2 + 9, ax = t.x + Math.cos(kulma) * r, az = t.z + Math.sin(kulma) * r;
    const o = this.P.kartta.osuma(ax, y, az, t.x, y, t.z, null, true);
    if (!o || o.talo !== t) return 'ohi';
    this.P.peli._rajahda(laji, o.piste.x, o.piste.y, o.piste.z, 0, t, o.normaali); return [o.piste.x, o.piste.y, o.piste.z].map((v) => v.toFixed(1)).join(',');
  },
};`;
const b = await avaa({ w: +w, h: +h });
await b.send('Page.navigate', { url: process.env.URL || 'http://localhost:8770/rts/' });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await b.arvo('!!window.PELTOSAARI')) break; }
await sleep(2500);
const js = (e) => b.arvo(e);
await js(APURI);
const kuva = async (nimi) => { await b.kuva(nimi); console.log('kuva', path.basename(nimi)); };
const mod = await import(path.resolve(skenaario));
try { await mod.default({ b, sleep, js, kuva }); } catch (e) { console.log('skenaariovirhe', e); }
console.log('virheet:', b.virheet.length ? [...new Set(b.virheet)].slice(0, 8) : 'ei');
b.sulje();
process.exit(0);
