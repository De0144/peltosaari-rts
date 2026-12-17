// Peltosaari-RTS sound engine (WebAudio). Design and reasoning: rts/aanet/AANISUUNNITTELU.md.
//  - ear = the camera target on the ground with a virtual height that grows with zoom: zoomed in = intimate and
//    local, zoomed out = wider, flatter, more distant
//  - per voice: distance gain, air absorption (low-pass from ISO 9613-1), building occlusion, real propagation delay
//    (343 m/s, flash first, boom later), stereo pan in camera space
//  - space from the map (aani_tila.js): slapback taps + flutter of the courtyard around the ear on a shared bus, the
//    source's own echo taps for loud events, synthetic convolution reverbs (courtyard, town, room)
//  - bullets: a synthetic N-wave crack when a supersonic round passes the ear, ahead of the muzzle report
//  - voice budget with priorities, ducking after big blasts, battle bed + positional loops (fires, tank engines)
// The engine runs its own frame loop and finds the game through window.PELTOSAARI, so main.js needs no changes.
import { Akustiikka } from './aani_tila.js';
import { Ymparisto } from './aani_ymparisto.js';
import { Kuittaukset } from './aani_kuittaus.js';
import { Ajoneuvoaanet } from './aani_ajoneuvot.js';
import { Kuuntelu } from './kuuntelu.js';

const C = 343;
const MAX_AANET = 56;
const dB = (x) => Math.pow(10, x / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = Math.random;
const vali = (a, b) => a + R() * (b - a);
const trapetsi = (d, [a0, a1, b1, b0]) => d <= a0 || d >= b0 ? 0 : d < a1 ? (d - a0) / (a1 - a0) : d <= b1 ? 1 : (b0 - d) / (b0 - b1);
const v1 = (n, k) => Array.from({ length: k }, (_, i) => `v1/${n}_${i + 1}`);
const v2a = (n, ...k) => k.map((i) => `v2_aani/${n}_${i}`);   // wordless voices + beds + music (session rts-jatko)
const v2 = (n, k = 4) => Array.from({ length: k }, (_, i) => `v2/${n}_${i + 1}`);   // V2 batch (GENEROINNIT_V2.json)
const v2s = (n, ...k) => k.map((i) => `v2/${n}_${i}`);
// file flags (see _kasittele): name#h8 = only the tail after the last moment within 8 dB of the loudest, name#r = reversed
const liput = (t, l) => t.map((n) => `${n}#${l}`);
// perspectives (tuomarit 1 & 2): near = dry body + the engine's map-derived space, mid = baked (in sight / behind a block),
// far = baked. Baked layers get almost no extra reverb and a lighter air filter (the distance is already in the file).
const LAHI = [0, 0, 85, 115], KESKI = [85, 115, 260, 340], KAUKO = [260, 340, 1e9, 1e9];
const nakyy = (o, p) => !p || p.peitto < 0.5, takana = (o, p) => !!p && p.peitto >= 0.5;
const LEIVOTTU = { kaiku: 0.15, heij: 0.3, eiKaikuja: true, leivottu: true };
const TAKANA = { ...LEIVOTTU, peittoLeivottu: true };
const RK_TAKANA = v2s('rk_keski_takana', 1, 2, 3, 5, 6, 7, 8);

/**
 * Sound bank: key -> { kerrokset: [layer], ...options }.
 * layer: t = files (aanet/<t>.mp3), db = level, et = [a0, a1, b1, b0] effective-distance trapezoid (m) for perspective
 *        layers, nop = [min, max] playback rate, viive = s, tod = probability, ehto = (o) => bool (e.g. surface),
 *        kaiku / heij = send multipliers, bussi, verho = [rise, hold, decay tau] s: the engine's own envelope for flat
 *        textures, huipusta = s: start this long before the file's loudest moment.
 * key:   bussi, max (voices), prio (1-5), valimatka (s between triggers), sarja (s: one trigger per burst within 6 m),
 *        kaiku (reverb send), heij (ear courtyard), kaiut (the source's own echo taps), luoti (bullet m/s -> crack),
 *        stereo (keep stereo), pituus (trim, s), fc (an extra low-pass, Hz: o.fc overrides it).
 * Files: v1 = the first batch (see v1/ANALYYSI.md), v2 = V2 batches 1 and 2 (GENEROINNIT_V2.json), v2_aani = voices, music.
 */
export const AANET = {
  // small arms (v1 files carry ~1 s of baked tail and are dark: keep the engine's space light)
  rk: { bussi: 'ase', max: 16, prio: 2, valimatka: 0.012, luoti: 715, kaiku: 0.55, heij: 0.9, kerrokset: [
    { t: v2('rk_runko_lahi', 12), db: -7, et: LAHI, pituus: 0.35 },
    { t: v2('rk_keski_nakyva', 8), db: -8, et: KESKI, ehto: nakyy, ...LEIVOTTU },
    { t: RK_TAKANA, db: -7, et: KESKI, ehto: takana, ...TAKANA },
    { t: RK_TAKANA, db: -6, et: KAUKO, nop: [0.84, 0.94], ...LEIVOTTU },
    { t: v1('rk', 3), db: -7, ehto: (o, p) => !!o.vara },
  ] },
  // group fire beyond the near zone: one baked burst carries a whole burst (suunnitelma B)
  rk_sarja: { bussi: 'ase', max: 5, prio: 2, kerrokset: [
    { t: v2('rk_sarja_keski'), db: -5, et: [0, 0, 260, 340], ...LEIVOTTU },
    { t: v2('rk_sarja_kauko'), db: -5, et: KAUKO, ...LEIVOTTU },
  ] },
  kk_sarja: { bussi: 'ase', max: 4, prio: 2, kerrokset: [
    { t: v2('kk_sarja_keski_nakyva', 8), db: -4, et: [0, 0, 260, 340], ...LEIVOTTU },
    { t: v2('kk_sarja_kauko'), db: -4, et: KAUKO, ...LEIVOTTU },
  ] },
  pistooli: { bussi: 'ase', max: 6, prio: 1, kaiku: 0.5, heij: 0.7, kerrokset: [
    { t: v2('pistooli_runko_lahi'), db: -12, et: [0, 0, 70, 100], pituus: 0.3 },
    { t: v2('rk_keski_nakyva', 8), db: -15, et: [70, 100, 1e9, 1e9], nop: [1.2, 1.32], ...LEIVOTTU },
  ] },
  kk: { bussi: 'ase', max: 10, prio: 2, valimatka: 0.02, luoti: 825, kaiku: 0.55, heij: 0.9, kerrokset: [
    { t: v2('kk_runko_lahi', 12), db: -6, et: LAHI, pituus: 0.5 },
    { t: v2('rk_keski_nakyva', 8), db: -8, et: KESKI, ehto: nakyy, nop: [0.84, 0.92], ...LEIVOTTU },
    { t: RK_TAKANA, db: -7, et: KESKI, ehto: takana, nop: [0.84, 0.92], ...TAKANA },
    { t: RK_TAKANA, db: -6, et: KAUKO, nop: [0.78, 0.86], ...LEIVOTTU },
  ] },
  tark: { bussi: 'ase', max: 3, prio: 3, luoti: 830, kaiku: 0.5, heij: 1, kaiut: true, kerrokset: [
    { t: v2('tark_runko_lahi'), db: -2.5, et: [0, 0, 110, 150], pituus: 0.6 },
    { t: v2('rk_keski_nakyva', 8), db: -4, et: [110, 150, 240, 320], nop: [0.78, 0.86], ...LEIVOTTU },
    { t: v2('tark_kauko'), db: -5, et: [240, 320, 1e9, 1e9], ...LEIVOTTU },
  ] },
  sinko: { bussi: 'ase', max: 4, prio: 4, kaiku: 0.35, heij: 0.8, kaiut: true, kerrokset: [{ t: v2('sinko_laukaisu_lahi'), db: -1, pituus: 1.4 }] },
  sinko_lento: { bussi: 'ase', max: 2, prio: 3, valimatka: 0.3, kaiku: 0.2, heij: 0.5, kerrokset: [{ t: v2('sinko_lento'), db: -8 }] },
  sinko_osuma: { bussi: 'rajahdys', max: 2, prio: 4, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('sinko_osuma_panssari'), db: -2 }] },
  sinko_lataus: { bussi: 'ase', max: 2, prio: 1, valimatka: 0.5, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('sinko_lataus'), db: -17 }] },
  heitin_tulo: { bussi: 'rajahdys', max: 3, prio: 6, kaiku: 0.1, heij: 0.3, kerrokset: [{ t: v2s('heitin_tulo', 2, 3, 4), db: -7 }] },
  heitin: { bussi: 'ase', max: 3, prio: 3, kaiku: 0.4, heij: 0.7, kaiut: true, kerrokset: [{ t: v1('heitin', 2), db: -4 }] },
  tykki: { bussi: 'ase', max: 3, prio: 5, kaiku: 0.35, heij: 0.9, kaiut: true, kerrokset: [
    { t: v2('tykki_laukaisu_lahi'), db: 3, et: [0, 0, 150, 220], pituus: 1.6 },
    { t: v2('tykki_kauko'), db: 1, et: [150, 220, 1e9, 1e9], ...LEIVOTTU },
  ] },
  rk_lipas: { bussi: 'ase', max: 2, prio: 1, valimatka: 0.4, kaiku: 0.2, heij: 0.5, kerrokset: [{ t: v2('rk_lipas'), db: -19 }] },
  lennatys: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 0.15, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('ihminen_lennatys'), db: -10 }] },
  yska: { bussi: 'ihmiset', max: 2, prio: 1, valimatka: 0.8, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('ihminen_yska'), db: -14 }] },
  talo_sisasortuma: { bussi: 'tuho', max: 1, prio: 3, valimatka: 4, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('talo_sisasortuma'), db: -8 }] },
  luoti_snap: { bussi: 'ase', max: 3, prio: 3, kerrokset: [{ t: v2('luoti_snap'), db: -8 }] },
  osuma_keho: { bussi: 'ihmiset', max: 3, prio: 2, valimatka: 0.05, kaiku: 0.2, heij: 0.4, kerrokset: [{ t: v2('osuma_keho'), db: -12 }] },
  palo_leimahdus: { bussi: 'tuho', max: 2, prio: 2, valimatka: 1.5, kaiku: 0.4, heij: 0.6, kerrokset: [{ t: v2('palo_leimahdus'), db: -9 }] },
  // taking a building: the door, the stairwell
  ovi_potku: { bussi: 'tuho', max: 2, prio: 2, valimatka: 0.6, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('ovi_potku'), db: -9 }] },
  ovi_rappu: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.8, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('ovi_rappu'), db: -13 }] },
  // footsteps (hahmot.js step cycle): only close to the camera, quiet; gear rattles now and then on a run
  askel_asfaltti: { bussi: 'ihmiset', max: 6, prio: 1, kaiku: 0.05, heij: 0.25, kerrokset: [{ t: v2s('askel_asfaltti', 2, 3, 4), db: -21, nop: [0.85, 1.1], pituus: 0.18 }] },
  askel_nurmi: { bussi: 'ihmiset', max: 6, prio: 1, kaiku: 0.04, heij: 0.15, fc: 3000, kerrokset: [{ t: v2s('askel_nurmi', 1, 3, 4), db: -22, nop: [0.85, 1.05], pituus: 0.2 }] },
  varuste_kolina: { bussi: 'ihmiset', max: 2, prio: 1, valimatka: 0.25, kaiku: 0.05, heij: 0.2, fc: 4000, kerrokset: [{ t: v2s('varuste_kolina', 1, 3, 4), db: -27, nop: [0.9, 1.1], pituus: 0.35 }] },
  porras: { bussi: 'ihmiset', max: 1, prio: 1, valimatka: 1.5, kaiku: 0.15, heij: 0.4, kerrokset: [{ t: v2('ihminen_porras'), db: -15 }] },
  tykki_lataus: { bussi: 'ase', max: 2, prio: 1, valimatka: 0.5, kaiku: 0.15, heij: 0.4, kerrokset: [{ t: v2('tykki_lataus'), db: -15 }] },
  vihellys: { bussi: 'rajahdys', max: 4, prio: 4, kaiku: 0.15, heij: 0.2, kerrokset: [{ t: v1('vihellys', 3), db: -5 }] },
  ohilento: { bussi: 'ase', max: 3, prio: 2, valimatka: 0.08, kaiku: 0.1, heij: 0.3, kerrokset: [{ t: v1('ohilento', 3), db: -14 }] },
  osuma: { bussi: 'ase', max: 6, prio: 1, valimatka: 0.03, kaiku: 0.3, heij: 0.6, kerrokset: [
    { t: v1('osuma_betoni', 3), db: -14, nop: [0.9, 1.15], ehto: (o) => !o.pinta || o.pinta === 'talo' },
    { t: v2('osuma_asfaltti'), db: -14, ehto: (o) => o.pinta === 'asfaltti' || o.pinta === 'kiveys' },
    { t: v2('osuma_metalli'), db: -13, ehto: (o) => o.pinta === 'metalli' },
    { t: v2('osuma_maa'), db: -14, ehto: (o) => !!o.pinta && !['talo', 'asfaltti', 'kiveys', 'metalli'].includes(o.pinta) },
  ] },
  // explosions (v1: 6-14 s of baked tail -> little extra reverb)
  rajahdys_pieni: { bussi: 'rajahdys', max: 5, prio: 3, kaiku: 0.3, heij: 0.7, kaiut: true, kerrokset: [
    { t: v2('rajahdys_pieni_lahi', 8), db: -3, et: [0, 0, 80, 120], pituus: 1.3 },
    { t: v2('rajahdys_keski_nakyva', 8), db: -5, et: [80, 120, 280, 380], nop: [1.08, 1.18], ehto: nakyy, ...LEIVOTTU },
    { t: v2('rajahdys_keski_takana'), db: -5, et: [80, 120, 280, 380], nop: [1.08, 1.18], ehto: takana, ...TAKANA },
    { t: v2('rajahdys_kauko'), db: -3, et: [280, 380, 1e9, 1e9], nop: [1.05, 1.15], ...LEIVOTTU },
  ] },
  rajahdys: { bussi: 'rajahdys', max: 6, prio: 4, kaiku: 0.25, heij: 0.6, kaiut: true, kerrokset: [
    { t: v2('rajahdys_lahi', 12), db: 1.5, et: [0, 0, 90, 130], pituus: 1.4 },
    { t: v2('rajahdys_sisalla'), db: -3.5, et: [0, 0, 110, 160], lisa: true, ehto: (o) => o.pinta === 'talo', pituus: 1.4 },
    { t: v2('rajahdys_keski_nakyva', 8), db: 0.5, et: [90, 130, 300, 420], ehto: nakyy, ...LEIVOTTU },
    { t: v2('rajahdys_keski_takana'), db: 0.5, et: [90, 130, 300, 420], ehto: takana, ...TAKANA },
    { t: v2('rajahdys_kauko'), db: 4, et: [300, 420, 1e9, 1e9], ...LEIVOTTU },
    { t: v2('paukku_lahi'), db: -5, et: [0, 0, 70, 95], lisa: true, eiKaikuja: true, pituus: 1.2 },
  ] },
  rajahdys_iso: { bussi: 'rajahdys', max: 6, prio: 5, kaiku: 0.2, heij: 0.5, kaiut: true, kerrokset: [
    { t: v2('rajahdys_iso_lahi'), db: 4.5, et: [0, 0, 110, 160], pituus: 1.9 },
    { t: v2('rajahdys_lahi', 12), db: -1, et: [0, 0, 110, 160], lisa: true, nop: [0.78, 0.86], pituus: 1.4 },
    { t: v2('rajahdys_keski_nakyva', 8), db: 3, et: [110, 160, 320, 450], nop: [0.86, 0.94], ehto: nakyy, ...LEIVOTTU },
    { t: v2('rajahdys_keski_takana'), db: 3, et: [110, 160, 320, 450], nop: [0.86, 0.94], ehto: takana, ...TAKANA },
    { t: v2('rajahdys_iso_kauko'), db: 8, et: [320, 450, 1e9, 1e9], ...LEIVOTTU },
    { t: v2('paukku_lahi'), db: -2, et: [0, 0, 80, 110], lisa: true, eiKaikuja: true, nop: [0.84, 0.94], pituus: 1.4 },
  ] },
  auto_rajahdys: { bussi: 'rajahdys', max: 3, prio: 4, kaiku: 0.2, heij: 0.5, kaiut: true, kerrokset: [{ t: v1('auto_rajahdys', 3), db: 0 }] },
  vesi: { bussi: 'rajahdys', max: 3, prio: 3, kaiku: 0.25, heij: 0.4, kerrokset: [{ t: v1('vesi', 2), db: -2 }] },
  raketit: { bussi: 'rajahdys', max: 2, prio: 4, kaiku: 0.1, heij: 0, kerrokset: [{ t: [...v1('raketit', 3), ...v2('grad_salvo_kauko')], db: -9 }] },
  // destruction
  grad_isku: { bussi: 'rajahdys', max: 1, prio: 4, valimatka: 7, kaiku: 0.1, heij: 0.1, kerrokset: [{ t: v2('grad_iskusarja_kauko'), db: 0 }] },
  vaunu_kipinat: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.3, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('vaunu_osuma_luodit'), db: -12 }] },
  juna: { stereo: true, kerrokset: [{ t: v2('ymparisto_juna', 2), db: -18 }] },   // played by aani_ymparisto.js (moves along the track)
  // the collapse files are flat 7-8 s roars: the engine gives them the shape of the event (verho), transients get the space
  romahdus: { bussi: 'tuho', max: 2, prio: 5, kaiku: 0.1, heij: 0.1, kerrokset: [
    { t: v2('romahdus_jyry', 8), db: -7, et: [0, 0, 200, 300], verho: [0.35, 1.6, 0.75] },
    { t: v2('romahdus_kauko'), db: -7, et: [200, 300, 1e9, 1e9], ...LEIVOTTU },
  ] },
  romahdus_pohja: { bussi: 'tuho', max: 2, prio: 5, kaiku: 0.05, heij: 0.05, kerrokset: [{ t: v2('romahdus_pohja', 3), db: -9, verho: [0.5, 1.9, 1.0] }] },
  romahdus_jalki: { bussi: 'tuho', max: 2, prio: 3, valimatka: 0.8, kaiku: 0.12, heij: 0.2, kerrokset: [{ t: v2('romahdus_jalki', 3), db: -11, verho: [0.4, 2.2, 1.3] }] },
  romahdus_murtuma: { bussi: 'tuho', max: 2, prio: 4, kaiku: 0.25, heij: 0.4, kerrokset: [{ t: v2('romahdus_murtuma'), db: -7, et: [0, 0, 180, 260] }] },
  romahdus_isku: { bussi: 'tuho', max: 2, prio: 5, kaiku: 0.3, heij: 0.5, kaiut: true, kerrokset: [{ t: v2('romahdus_isku'), db: -7, et: [0, 0, 200, 300] }] },
  narina: { bussi: 'tuho', max: 2, prio: 2, valimatka: 1.6, kaiku: 0.4, heij: 0.7, kerrokset: [
    { t: v2s('talo_narina', 5, 6, 7, 8), db: -7 },                      // deep groan of bending steel
    { t: v2s('talo_narina', 1, 2, 3, 4), db: -12, tod: 0.5, viive: 0.2 },  // pops and trickling grit
    { t: v2('rauta_vaanto', 3), db: -12, tod: 0.35, viive: 0.3, verho: [0.05, 0.6, 0.4] },           // girders twisting
  ] },
  talo_raudoitus: { bussi: 'tuho', max: 2, prio: 2, valimatka: 1.2, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('talo_raudoitus'), db: -14 }] },
  talo_seinaisku_betoni: { bussi: 'tuho', max: 3, prio: 3, valimatka: 0.08, kaiku: 0.4, heij: 0.7, kerrokset: [{ t: v2('talo_seinaisku_betoni'), db: -5, pituus: 1.0 }] },
  talo_seinaisku_tiili: { bussi: 'tuho', max: 3, prio: 3, valimatka: 0.08, kaiku: 0.4, heij: 0.7, kerrokset: [{ t: v2('talo_seinaisku_tiili'), db: -5, pituus: 1.0 }] },
  seina_murenee: { bussi: 'tuho', max: 4, prio: 2, valimatka: 0.15, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v1('seina_murenee', 3), db: -9 }] },
  // V2 batch 1 (suunnitelma B prompts): debris by surface and wall material, glass, aftermath
  pinta_asfaltti: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.1, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('pinta_asfaltti'), db: -22.5 }] },
  pinta_nurmi: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.1, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('pinta_nurmi'), db: -22.5 }] },
  pinta_sora: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.1, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('pinta_sora'), db: -23.5 }] },
  seina_betoni: { bussi: 'tuho', max: 3, prio: 3, valimatka: 0.1, kaiku: 0.4, heij: 0.7, kerrokset: [{ t: v2('seina_betoni'), db: -17 }] },
  seina_tiili: { bussi: 'tuho', max: 3, prio: 3, valimatka: 0.1, kaiku: 0.4, heij: 0.7, kerrokset: [{ t: v2('seina_tiili'), db: -17 }] },
  seina_pelti: { bussi: 'tuho', max: 2, prio: 3, valimatka: 0.1, kaiku: 0.4, heij: 0.7, kerrokset: [{ t: v2('seina_pelti'), db: -18 }] },
  seina_rapina: { bussi: 'tuho', max: 3, prio: 1, valimatka: 0.2, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('seina_rapina'), db: -26 }] },
  betoni_pala: { bussi: 'tuho', max: 4, prio: 1, valimatka: 0.06, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('betoni_pala'), db: -14 }] },
  betoni_pala_iso: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.1, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('betoni_pala_iso'), db: -6 }] },
  lasi: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.15, kaiku: 0.35, heij: 0.8, kerrokset: [{ t: v2('lasi'), db: -7.5 }] },
  lasi_paineaalto: { bussi: 'tuho', max: 2, prio: 3, valimatka: 0.4, kaiku: 0.35, heij: 0.8, kerrokset: [{ t: v2('lasi_paineaalto'), db: -15.5 }] },
  // glass tinkle: 92 / min at night was too much even though quiet (17.12. ilta) -> sparser and less regular: at most one
  // per 0.9 s, and only 55 % of the calls get through
  lasi_kilina: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.9, kaiku: 0.2, heij: 0.4, fc: 7000, kerrokset: [{ t: v2('lasi_kilina'), db: -27, tod: 0.55, nop: [0.88, 1.14] }] },
  ikkunat_helisee: { bussi: 'tuho', max: 2, prio: 2, valimatka: 0.5, kaiku: 0.1, heij: 0.2, kerrokset: [{ t: v2('ikkunat_helisee'), db: -10 }] },
  sirpaleet: { bussi: 'rajahdys', max: 2, prio: 3, valimatka: 0.2, kaiku: 0.1, heij: 0.3, fc: 4200, kerrokset: [{ t: v2('sirpaleet'), db: -4 }] },   // near the ear: no hiss on top (17.12. ilta)
  romu: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.12, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('romu'), db: -6 }] },
  auto_tankki: { bussi: 'rajahdys', max: 2, prio: 3, valimatka: 0.3, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('auto_tankki'), db: -4 }] },
  vaunu_tuho: { bussi: 'rajahdys', max: 2, prio: 5, kaiku: 0.3, heij: 0.6, kaiut: true, kerrokset: [{ t: v2('vaunu_tuho'), db: 3 }] },
  vaunu_kypsyy: { bussi: 'rajahdys', max: 2, prio: 3, kaiku: 0.4, heij: 0.6, kerrokset: [{ t: v2('vaunu_kypsyy', 2), db: -5 }] },
  jyrays_puu: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.15, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('jyrays_puu'), db: -13 }] },
  jyrays_metalli: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.15, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('jyrays_metalli'), db: -13 }] },
  puu_kaatuu: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.2, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('puu_kaatuu'), db: -7 }] },
  puu_lehdet: { bussi: 'tuho', max: 3, prio: 1, valimatka: 0.2, kaiku: 0.2, heij: 0.4, kerrokset: [{ t: v2('puu_lehdet'), db: -15 }] },
  puu_isku: { bussi: 'tuho', max: 3, prio: 2, valimatka: 0.2, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('puu_isku'), db: -8 }] },
  kranaatti_sokka: { bussi: 'ase', max: 2, prio: 1, valimatka: 0.3, kaiku: 0.2, heij: 0.4, kerrokset: [{ t: v2('kranaatti_sokka'), db: -15 }] },
  kranaatti_kolahdus: { bussi: 'ase', max: 3, prio: 6, valimatka: 0.1, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('kranaatti_kolahdus'), db: -1.5 }] },
  ruumis: { bussi: 'ihmiset', max: 3, prio: 1, valimatka: 0.1, kaiku: 0.25, heij: 0.4, kerrokset: [{ t: v2('ruumis'), db: -13 }] },
  ruumis_lentaa: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 0.15, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('ruumis_lentaa'), db: -10 }] },
  palo_poksahdus: { bussi: 'tuho', max: 2, prio: 1, valimatka: 0.8, kaiku: 0.35, heij: 0.6, kerrokset: [{ t: v2('palo_poksahdus'), db: -20 }] },
  koira: { bussi: 'ymparisto', max: 1, prio: 1, valimatka: 6, kaiku: 0.4, heij: 0.4, kerrokset: [{ t: v2('koira'), db: -12 }] },
  savu: { bussi: 'ase', max: 2, prio: 1, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('savu'), db: -15 }] },
  savu_ilmaraja: { bussi: 'ase', max: 3, prio: 1, valimatka: 0.2, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('savu_ilmaraja'), db: -16 }] },
  // what an explosion throws and breaks, and its far roll
  romusade: { bussi: 'tuho', max: 4, prio: 3, valimatka: 0.35, kaiku: 0.25, heij: 0.4, kerrokset: [{ t: v2('romusade'), db: -8, verho: [0.02, 0.55, 0.75] }] },
  jyly_kauko: { bussi: 'rajahdys', max: 2, prio: 4, valimatka: 1.2, kaiku: 0.2, heij: 0.2, kerrokset: [{ t: v2('jyly_kauko', 3), db: 5 }] },
  betoni_rusahdus: { bussi: 'tuho', max: 4, prio: 4, valimatka: 0.12, kaiku: 0.2, heij: 0.35, kerrokset: [{ t: v2('betoni_rusahdus'), db: -7, verho: [0.004, 0.3, 0.35] }] },
  rauta_vaanto: { bussi: 'tuho', max: 2, prio: 4, valimatka: 0.4, kaiku: 0.15, heij: 0.25, kerrokset: [{ t: v2('rauta_vaanto', 3), db: -9, verho: [0.05, 0.9, 0.55] }] },
  // air strikes (rts-lento), missiles and drone (rts-drooni): played through isku()
  a10_lahestyminen: { bussi: 'rajahdys', max: 1, prio: 5, valimatka: 3, kaiku: 0.15, heij: 0.2, kerrokset: [{ t: v2('a10_lahestyminen', 2), db: -4 }] },
  a10_tykki: { bussi: 'ase', max: 2, prio: 6, valimatka: 0.8, kaiku: 0.3, heij: 0.8, kerrokset: [{ t: v2s('a10_tykki', 2, 4), db: 6 }] },
  a10_ylilento: { bussi: 'ase', max: 1, prio: 5, valimatka: 3, kaiku: 0.2, heij: 0.3, kerrokset: [{ t: v2('a10_ylilento', 2), db: -1, huipusta: 0.6 }] },
  a10_kaarto: { bussi: 'ase', max: 1, prio: 4, valimatka: 3, kaiku: 0.25, heij: 0.3, kerrokset: [{ t: v2('a10_kaarto'), db: -1, nop: [0.95, 1.05] }] },   // breaking away, flares out
  pommi_vihellys: { bussi: 'rajahdys', max: 3, prio: 6, valimatka: 0.3, kaiku: 0.1, heij: 0.2, kerrokset: [{ t: liput(v2('pommi_vihellys', 3), 'r'), db: -6 }] },
  isopommi: { bussi: 'rajahdys', max: 3, prio: 6, valimatka: 0.15, kaiku: 0.25, heij: 0.35, kerrokset: [
    { t: v2('isopommi', 3), db: 2.5 },
    { t: v2('rajahdys_iso_lahi'), db: -1, lisa: true, nop: [0.7, 0.78], et: [0, 0, 160, 260] },
    { t: v2('rajahdys_iso_kauko'), db: 2, lisa: true, et: [260, 400, 1e9, 1e9], ...LEIVOTTU },
  ] },
  ohjus_laukaisu: { bussi: 'ase', max: 2, prio: 4, valimatka: 0.3, kaiku: 0.3, heij: 0.5, kerrokset: [{ t: v2('ohjus_laukaisu', 2), db: -4 }] },
  ohjus_lento: { bussi: 'ase', max: 3, prio: 4, valimatka: 0.3, kaiku: 0.1, heij: 0.3, kerrokset: [{ t: liput(v2('ohjus_lento', 3), 'r'), db: -4 }] },
  ohjus_osuma: { bussi: 'rajahdys', max: 3, prio: 5, valimatka: 0.15, kaiku: 0.25, heij: 0.5, kaiut: true, kerrokset: [
    { t: v2('ohjus_osuma', 3), db: 3, verho: [0.003, 0.4, 0.5], eiKaikuja: true },      // the files roar on for 2 s: keep it tight
    { t: v2('rajahdys_lahi', 12), db: -3, lisa: true, et: [0, 0, 110, 160], pituus: 1.4 },
    { t: v2('paukku_lahi'), db: -6, lisa: true, eiKaikuja: true, et: [0, 0, 60, 90], pituus: 1.2 },
  ] },
  jarea_tykki: { bussi: 'ase', max: 3, prio: 5, valimatka: 0.9, kaiku: 0.4, heij: 0.9, kerrokset: [{ t: v2s('jarea_tykki', 1, 4), db: 4, nop: [0.925, 0.945] }] },
  drooni_hurina: { silmukka: true, kerrokset: [{ t: v2('drooni_hurina', 2) }] },
  // night (rts-yo): a flare shell opens high up, a substation dies, the whole district goes dark, a weapon light clicks
  valoammus: { bussi: 'ase', max: 2, prio: 3, valimatka: 0.4, kaiku: 0.5, heij: 0.4, kerrokset: [{ t: v2('valoammus', 3), db: -8 }] },
  muuntamo: { bussi: 'tuho', max: 2, prio: 5, valimatka: 0.5, kaiku: 0.3, heij: 0.6, kerrokset: [{ t: v2('muuntamo', 3), db: 1, verho: [0.005, 2.2, 0.4] }] },
  muuntamo_ketju: { bussi: 'tuho', max: 1, prio: 6, valimatka: 3, kaiku: 0.5, heij: 0.3, kerrokset: [{ t: v2('muuntamo_ketju', 2), db: -3, verho: [0.02, 2.4, 0.9] }] },
  asevalo: { bussi: 'ase', max: 2, prio: 1, valimatka: 0.08, kaiku: 0.1, heij: 0.2, kerrokset: [{ t: v2('klikki'), db: -20, et: [0, 0, 75, 115] }] },
  // civilians (rts-maailma): a short wordless cry when one dies, a muffled one under rubble; heard only nearby
  siviili_kuolee: { bussi: 'ihmiset', max: 2, prio: 3, valimatka: 0.2, kaiku: 0.45, heij: 0.6, kerrokset: [
    { t: [...v2a('kiljunta', 1, 2, 3, 4), ...v2a('parahdus', 1, 2, 3, 4)], db: -6, et: [0, 0, 60, 110], nop: [1.02, 1.22], pituus: 1.1 },
  ] },
  siviili_hautautuu: { bussi: 'ihmiset', max: 1, prio: 1, valimatka: 1.5, kaiku: 0.2, heij: 0.2, kerrokset: [{ t: v2a('kuolinhuuto', 1, 2, 3, 4), db: -14, et: [0, 0, 35, 70], tod: 0.5, nop: [0.95, 1.15], pituus: 1.2 }] },
  // gore (rts-yo, siviilit.js): a wet spray where a body is hit, a body torn apart, a thrown body landing; the crowd's
  // wordless panic once per blast (o.n = how many run, sets the level and how long it carries)
  veri_suihku: { bussi: 'ihmiset', max: 2, prio: 1, valimatka: 0.12, kaiku: 0.1, heij: 0.3, kerrokset: [{ t: v2('veri_suihku'), db: -7, nop: [0.9, 1.15], pituus: 0.55 }] },
  ruumis_repeaa: { bussi: 'ihmiset', max: 2, prio: 3, valimatka: 0.2, kaiku: 0.25, heij: 0.5, kerrokset: [
    { t: v2('ruumis_repeaa'), db: -2, nop: [0.88, 1.1], pituus: 1.3 },
    { t: v2('ruumis_lentaa'), db: -9, et: [0, 0, 40, 80], nop: [0.8, 1] },
  ] },
  ruumis_putoaa: { bussi: 'ihmiset', max: 3, prio: 2, valimatka: 0.08, kaiku: 0.2, heij: 0.4, kerrokset: [{ t: v2('ruumis_putoaa'), db: -6, nop: [0.85, 1.1], pituus: 0.7 }] },
  pako: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 3, kaiku: 0.5, heij: 0.7, kerrokset: [{ t: v2('pako'), db: -1, nop: [0.95, 1.06], verho: [0.25, 3.2, 1.4] }] },
  // emergency services (aani_ajoneuvot.js)
  sireeni_poliisi: { silmukka: true, kerrokset: [{ t: v2s('sireeni_poliisi', 1) }] },
  sireeni_ambulanssi: { silmukka: true, kerrokset: [{ t: v2s('sireeni_ambulanssi', 2) }] },
  sireeni_paloauto: { silmukka: true, kerrokset: [{ t: v2('sireeni_paloauto', 2) }] },
  kopteri: { silmukka: true, kerrokset: [{ t: v2('kopteri', 2) }] },
  // the answer of the walls around a shooter: which one depends on how tight the place is (laukaus)
  kaiku_kuja: { bussi: 'ase', max: 3, prio: 2, valimatka: 0.22, kaiku: 0.25, heij: 0.2, kerrokset: [{ t: liput(v2('kaiku_kuja'), 'h3'), db: -14 }] },
  kaiku_piha: { bussi: 'ase', max: 3, prio: 2, valimatka: 0.35, kaiku: 0.25, heij: 0.2, kerrokset: [{ t: liput(v2('kaiku_piha'), 'h3'), db: -15 }] },
  kaiku_katu: { bussi: 'ase', max: 2, prio: 2, valimatka: 0.8, kaiku: 0.25, heij: 0.2, kerrokset: [{ t: liput(v2('kaiku_katu'), 'h9'), db: -18 }] },
  // far-away war and town (aani_ymparisto.js)
  poliisi_sireeni: { bussi: 'ymparisto', max: 1, prio: 2, kerrokset: [{ t: v2('poliisi_sireeni', 3), db: -12 }] },
  ilmahalytys: { bussi: 'ymparisto', max: 1, prio: 2, kerrokset: [{ t: v2('ilmahalytys', 2), db: -13 }] },
  // people and radio
  // wordless human sounds (käyttäjä: "tarviin vaan huutoa, kuolemis ääniä, sodan ääniä, kiljumista karjumista")
  huuto: { bussi: 'ihmiset', max: 2, prio: 3, valimatka: 0.6, kaiku: 0.5, heij: 0.8, kerrokset: [{ t: v1('huuto', 4), db: -12 }] },
  parahdus: { bussi: 'ihmiset', max: 3, prio: 3, valimatka: 0.12, kaiku: 0.45, heij: 0.6, kerrokset: [{ t: v2a('parahdus', 1, 2, 3, 4), db: -4 }] },
  kiljunta: { bussi: 'ihmiset', max: 2, prio: 3, valimatka: 0.9, kaiku: 0.6, heij: 0.7, kerrokset: [{ t: v2a('kiljunta', 1, 2, 3, 4), db: -7 }] },
  kuolema: { bussi: 'ihmiset', max: 3, prio: 3, valimatka: 0.2, kaiku: 0.5, heij: 0.6, kerrokset: [{ t: v2a('kuolinhuuto', 1, 2, 3, 4), db: -7 }] },
  korina: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 1, kaiku: 0.25, heij: 0.3, kerrokset: [{ t: v2a('kuolinkorina', 1, 2, 3, 4), db: -5 }] },
  karjunta: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 1.2, kaiku: 0.6, heij: 0.8, kerrokset: [{ t: v2a('karjunta', 1, 2, 3, 4), db: -7 }] },
  rynnakko: { bussi: 'ihmiset', max: 1, prio: 3, valimatka: 5, kaiku: 0.7, heij: 0.9, kerrokset: [{ t: v2a('rynnakko', 1, 2, 3, 4), db: -6 }] },
  parahdus_vihu: { bussi: 'ihmiset', max: 3, prio: 3, valimatka: 0.12, kaiku: 0.45, heij: 0.6, kerrokset: [{ t: v2('vihu_parahdus'), db: -4 }] },
  kuolema_vihu: { bussi: 'ihmiset', max: 3, prio: 3, valimatka: 0.2, kaiku: 0.5, heij: 0.6, kerrokset: [{ t: v2('vihu_kuolinhuuto'), db: -7 }] },
  karjunta_vihu: { bussi: 'ihmiset', max: 2, prio: 2, valimatka: 1.2, kaiku: 0.6, heij: 0.8, kerrokset: [{ t: v2('vihu_karjunta'), db: -7 }] },
  rynnakko_vihu: { bussi: 'ihmiset', max: 1, prio: 3, valimatka: 5, kaiku: 0.7, heij: 0.9, kerrokset: [{ t: v2('vihu_rynnakko'), db: -6 }] },
  tuska: { silmukka: true, kerrokset: [{ t: v2a('tuska', 1, 2, 3, 4) }] },
  lipputanko: { silmukka: true, stereo: true, kerrokset: [{ t: v2('ymparisto_lipputanko', 2) }] },
  linnut: { silmukka: true, stereo: true, kerrokset: [{ t: v2('ymparisto_linnut', 2) }] },
  matto_kivaari: { silmukka: true, kerrokset: [{ t: v2('matto_kivaari', 1) }] },
  matto_kk: { silmukka: true, kerrokset: [{ t: v2('matto_kk', 2) }] },
  matto_raskas: { silmukka: true, kerrokset: [{ t: v2('matto_raskas', 2) }] },
  sade: { silmukka: true, stereo: true, kerrokset: [{ t: v2('ymparisto_sade', 2) }] },
  tuuli: { silmukka: true, stereo: true, kerrokset: [{ t: v2('ymparisto_tuuli', 2) }] },
  kortteli: { silmukka: true, stereo: true, kerrokset: [{ t: v2('ymparisto_kortteli', 2) }] },
  huudot_kaukaa: { silmukka: true, stereo: true, kerrokset: [{ t: v2a('huudot_kaukaa', 2, 3) }] },
  sota_hiljainen: { silmukka: true, stereo: true, kerrokset: [{ t: v2a('sota_hiljainen', 1, 3) }] },
  radio: { bussi: 'ui', max: 1, prio: 3, kerrokset: [{ t: v2('radio'), db: -14 }] },
  radio_hairio: { bussi: 'ui', max: 1, prio: 3, kerrokset: [{ t: v2('radio_hairio'), db: -16 }] },
  radio_halytys: { bussi: 'ui', max: 1, prio: 6, kerrokset: [{ t: v2('radio_halytys'), db: -8 }] },
  klikki: { bussi: 'ui', max: 2, prio: 1, kerrokset: [{ t: v2('klikki'), db: -14 }] },
  // loops (positional loops are driven by _paivitaSilmukat, beds by _paivitaTaustat)
  palo: { silmukka: true, kerrokset: [{ t: v2('palo', 2) }] },
  palo_kauko: { silmukka: true, kerrokset: [{ t: v2('palo_kauko', 2) }] },
  kytee: { silmukka: true, kerrokset: [{ t: v2('kytee', 2) }] },
  vaunu_moottori: { silmukka: true, kerrokset: [{ t: v2('vaunu_moottori', 2) }] },
  vaunu_ajo: { silmukka: true, kerrokset: [{ t: v2('vaunu_ajo', 2) }] },
  vaunu_telat: { silmukka: true, kerrokset: [{ t: v2('vaunu_telat', 2) }] },
  vaunu_torni: { silmukka: true, kerrokset: [{ t: v2('vaunu_torni', 2) }] },
  savu_suhina: { silmukka: true, kerrokset: [{ t: v2('savu_suhina', 2) }] },
  autohalytin: { silmukka: true, kerrokset: [{ t: v2('autohalytin') }] },
  sireeni: { silmukka: true, kerrokset: [{ t: v2('sireeni', 2) }] },
};

// bus base levels; the player's mixer (Shift+M) scales them: efektit = ase/rajahdys/tuho/ui, ihmiset, musiikki, ymparisto
// airborne sounds: the floor the distance cannot take them under, the longest travel delay and the darkest they get
const ILMA = {
  a10_lahestyminen: { vahint: 0.5, viive: 0, fc: 6000 },
  a10_tykki: { vahint: 0.9, viive: 0, fc: 6000, katko: 1.32 },        // loud wherever you are, at once (käyttäjä 17.12.)      // iskut.js fires for 46 x 0.028 s
  a10_ylilento: { vahint: 0.6, viive: 0, fc: 7000 },
  a10_kaarto: { vahint: 0.45, viive: 0, fc: 6000 },
  pommi_vihellys: { vahint: 0.5, viive: 0, fc: 8000, loppuun: 1.6 },   // seconds to the impact unless o.kesto says
  isopommi: { vahint: 0.3, viive: 1.25, fc: 1200 },
  ohjus_laukaisu: { vahint: 0.3, viive: 0.3, fc: 3000 },
  ohjus_lento: { vahint: 0.45, viive: 0, fc: 8000, loppuun: 1.5 },
  ohjus_osuma: { vahint: 0.2, viive: 1.25, fc: 1500 },
  jarea_tykki: { vahint: 0.45, viive: 0.6, fc: 3500 },
  valoammus: { vahint: 0.2, viive: 0.8, fc: 4500 },                      // o.korkeus: opens ~80 m up, heard far, not loud
  muuntamo: { vahint: 0, viive: 1.25, fc: 0 },                           // o.voima 0..1
  muuntamo_ketju: { vahint: 0.45, viive: 0, fc: 3500 },                  // the third substation: the whole district goes dark
  asevalo: { vahint: 0, viive: 0, fc: 0 },                               // o.paalla
  siviili_kuolee: { maa: true },
  siviili_hautautuu: { maa: true },
  veri_suihku: { maa: true },
  ruumis_repeaa: { maa: true },
  ruumis_putoaa: { maa: true },
  pako: { maa: true },
};

// fire characters (efektit.js lahde o.luonne): level, flicker depth, pitch shift, how often it pops, share of crackle
// bursts among the pops, when its roar is heard close by
const LUONNE = {
  roihu: { taso: 1.2, lepatus: 0.1, nopeus: -0.06, tiheys: 1.2, ratina: 0.3, roihu: 1.1 },
  lepatus: { taso: 1, lepatus: 0.1, nopeus: 0, tiheys: 1, ratina: 0.3, roihu: 1.8 },
  kipina: { taso: 0.9, lepatus: 0.1, nopeus: 0.08, tiheys: 1.5, ratina: 0.6, roihu: 2.2 },
  kytee: { taso: 0.5, lepatus: 0.1, nopeus: -0.1, tiheys: 0.4, ratina: 0.15, roihu: 9 },
  pieni: { taso: 0.8, lepatus: 0.1, nopeus: 0.08, tiheys: 0.9, ratina: 0.35, roihu: 9 },
};

const BUSSIT = { ase: 1, rajahdys: 1, tuho: 0.9, ihmiset: 0.85, ymparisto: 0.8, ui: 0.7, musiikki: 0.55 };
const MASTER = 1.3;
const SAADOT = [['master', 'Kokonais'], ['efektit', 'Efektit'], ['ihmiset', 'Huudot'], ['musiikki', 'Musiikki'], ['ymparisto', 'Ympäristö']];

// synthetic IRs: rt = mid-band decay (s), tumma = high-band decay relative to rt, esi = pre-delay, kasvu = build-up time
const KAIUT = {
  piha: { rt: 1.5, tumma: 0.45, esi: 0.012, kasvu: 0.006, taso: 0.55, varhaiset: [[0.021, 0.5], [0.037, 0.35], [0.058, 0.3], [0.083, 0.22], [0.11, 0.16]] },
  kauko: { rt: 3.4, tumma: 0.28, esi: 0.045, kasvu: 0.16, taso: 0.6, varhaiset: [] },
  huone: { rt: 0.5, tumma: 0.55, esi: 0.003, kasvu: 0.002, taso: 0.6, varhaiset: [[0.006, 0.6], [0.011, 0.45], [0.017, 0.3]] },
};

export class Aani {
  constructor(rtsk, kamera) {
    this.rtsk = rtsk; this.kamera = kamera;
    const AC = window.AudioContext || window.webkitAudioContext;
    try { this.ctx = new AC({ sampleRate: 32000, latencyHint: 'interactive' }); } catch { this.ctx = new AC(); }
    this.puskurit = new Map();
    this.aanet = new Set();
    this.maarat = new Map();
    this.viim = new Map();
    this.sarjat = new Map();
    this.kokoaja = new Map();
    this.korva = { x: 0, z: 0, h: 56, makeup: 1, kierto: 0, E: 170 };
    this.akt = { lahi: 0, kauko: 0, kevyt: 0, raskas: 0, kx: 0, kz: 0, rx: 0, rz: 0 };   // k/r x, z: where the far light / heavy fire comes from
    this._heijTap = [];                                    // times of sounds sent to the ear's courtyard within 120 m (density duck)
    this.sil = {};
    this.halytykset = [];
    this.taustat = {};
    this._peittoMuisti = new Map();
    this._pamausAika = 0;
    this._jono = [];                 // [{t: game time, f}]: delays follow pause, game speed and slow motion
    this._r = 1;                     // playback rate of everything (slow motion < 1)
    this._elokuva = false;
    this._kuulija = null;            // director camera override of the ear
    this._rakennaVerkko();
    this._synteesi();
    this._lataa();
    this._mikseri();
    this._edellinen = performance.now();
    const kehys = () => { requestAnimationFrame(kehys); this._kehys(); };
    requestAnimationFrame(kehys);
  }

  herata() { if (this.ctx.state !== 'running') this.ctx.resume(); }

  // ------------------------------------------------------------------------------------------------ mixer (M, Shift+M)
  _mikseri() {
    let tal = {};
    try { tal = JSON.parse(localStorage.getItem('peltosaari_aani') || '{}'); } catch { /* fresh */ }
    this.tasot = { master: 1, efektit: 1, ihmiset: 1, musiikki: 1, ymparisto: 1, ...(tal.tasot || {}) };
    this.mykka = !!tal.mykka;
    this._sovellaTasot();
    // browsers start audio suspended: wake on the first click or key press anywhere
    for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => this.herata(), { capture: true });
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
      if (e.shiftKey) { this._paneeli(); return; }
      this.mykka = !this.mykka; this._sovellaTasot(); this._tallenna();
      this._ilmoita(this.mykka ? 'Äänet pois · M' : 'Äänet päällä · M (Shift+M mikseri)');
    });
  }
  _sovellaTasot() {
    const t = this.ctx.currentTime, T = this.tasot;
    this.master.gain.setTargetAtTime(this.mykka ? 0 : MASTER * T.master, t, 0.04);
    for (const [n, perus] of Object.entries(BUSSIT)) {
      const k = n === 'musiikki' ? T.musiikki : n === 'ihmiset' ? T.ihmiset : n === 'ymparisto' ? T.ymparisto : T.efektit;
      const tauko = this._tauko && n !== 'ui' && n !== 'musiikki' ? 0 : 1;     // paused: the battle falls silent
      const e = (this._elokuva ? ({ ymparisto: 0.6, ui: 0.3 }[n] ?? 1) : 1) * (this._uav ? ({ musiikki: 0, ymparisto: 0.45, ihmiset: 0.6 }[n] ?? 1) : 1);
      this.bussit[n].gain.setTargetAtTime(perus * k * tauko * e, t, tauko ? 0.04 : 0.05);
    }
  }
  _tallenna() { try { localStorage.setItem('peltosaari_aani', JSON.stringify({ tasot: this.tasot, mykka: this.mykka })); } catch { /* private mode */ } }
  _ilmoita(teksti) {
    let d = this._ilmoitusDiv;
    if (!d) {
      d = this._ilmoitusDiv = document.createElement('div');
      Object.assign(d.style, { position: 'fixed', left: '50%', top: '64px', transform: 'translateX(-50%)', padding: '6px 14px', background: 'rgba(12,14,16,0.82)',
        color: '#d9dcd6', font: '600 12px/1.3 ui-monospace, Menlo, monospace', letterSpacing: '0.08em', border: '1px solid rgba(255,255,255,0.12)', zIndex: 60, pointerEvents: 'none', transition: 'opacity .4s' });
      document.body.appendChild(d);
    }
    d.textContent = teksti; d.style.opacity = 1;
    clearTimeout(this._ilmoitusAj); this._ilmoitusAj = setTimeout(() => { d.style.opacity = 0; }, 1600);
  }
  _paneeli() {
    if (this._paneeliDiv) { this._paneeliDiv.remove(); this._paneeliDiv = null; return; }
    const d = this._paneeliDiv = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', left: '50%', top: '64px', transform: 'translateX(-50%)', padding: '10px 14px 8px', background: 'rgba(12,14,16,0.9)',
      color: '#d9dcd6', font: '600 11px/1.2 ui-monospace, Menlo, monospace', letterSpacing: '0.06em', border: '1px solid rgba(255,255,255,0.14)', zIndex: 61, minWidth: '240px' });
    d.innerHTML = '<div style="margin-bottom:6px;opacity:.7">ÄÄNET · Shift+M sulkee · M mykistää</div>';
    for (const [k, nimi] of SAADOT) {
      const rivi = document.createElement('label');
      Object.assign(rivi.style, { display: 'grid', gridTemplateColumns: '78px 1fr 34px', alignItems: 'center', gap: '8px', margin: '4px 0' });
      const arvo = document.createElement('span'); arvo.style.textAlign = 'right';
      const liuku = document.createElement('input'); liuku.type = 'range'; liuku.min = 0; liuku.max = 150; liuku.value = Math.round(this.tasot[k] * 100);
      liuku.style.width = '100%';
      const nayta = () => { arvo.textContent = liuku.value; };
      liuku.addEventListener('input', () => { this.tasot[k] = liuku.value / 100; nayta(); this._sovellaTasot(); this._tallenna(); });
      liuku.addEventListener('keydown', (e) => e.stopPropagation());
      nayta();
      rivi.append(Object.assign(document.createElement('span'), { textContent: nimi }), liuku, arvo);
      d.appendChild(rivi);
    }
    document.body.appendChild(d);
  }

  // ------------------------------------------------------------------------------------------------ graph
  _rakennaVerkko() {
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = MASTER;
    this.korvaLP = ctx.createBiquadFilter(); this.korvaLP.type = 'lowpass'; this.korvaLP.frequency.value = 16000; this.korvaLP.Q.value = 0.5;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.22;
    this.tilaLP = ctx.createBiquadFilter(); this.tilaLP.type = 'lowpass'; this.tilaLP.frequency.value = 16000; this.tilaLP.Q.value = 0.6;   // slow motion, cinema
    this.master.connect(this.korvaLP); this.korvaLP.connect(this.tilaLP); this.tilaLP.connect(lim); lim.connect(ctx.destination);
    this.kaikuUlos = [];
    // reverbs
    this.kaiut = {};
    for (const [n, k] of Object.entries(KAIUT)) {
      const sisaan = ctx.createGain(), conv = ctx.createConvolver(), ulos = ctx.createGain();
      conv.normalize = false; conv.buffer = this._ir(k); ulos.gain.value = k.taso;
      sisaan.connect(conv); conv.connect(ulos); ulos.connect(this.master);
      this.kaikuUlos.push([ulos, k.taso]);
      this.kaiut[n] = sisaan;
    }
    // wind and turbulence make far sounds sway 2-6 dB over 0.2-2 s (suunnitelma B 1.5): two slow sines, shared
    const huojunta = ctx.createGain(); huojunta.gain.value = dB(1.5) - 1;
    for (const [f, a] of [[0.37, 0.6], [0.83, 0.4]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * (0.9 + R() * 0.2); g.gain.value = a; o.connect(g); g.connect(huojunta); o.start();
    }
    // buses (each with a duck stage); far voices enter through the swaying stage
    this.bussit = {};
    for (const [n, taso] of Object.entries(BUSSIT)) {
      const g = ctx.createGain(), duck = ctx.createGain(), tuuli = ctx.createGain();
      g.gain.value = taso; g.connect(duck); duck.connect(this.master);
      tuuli.gain.value = 1; huojunta.connect(tuuli.gain); tuuli.connect(g);
      g.duck = duck; g.tuuli = tuuli; this.bussit[n] = g;
    }
    // courtyard around the ear: up to 6 slapback taps + a flutter loop between parallel facades
    this.heijIn = ctx.createGain();
    const hlp = ctx.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 4200; hlp.Q.value = 0.5;
    const hulos = this.heijUlos = ctx.createGain(); hulos.gain.value = 1;
    const hkaiku = ctx.createGain(); hkaiku.gain.value = 0.35;
    this.heijIn.connect(hlp); hulos.connect(this.master); hulos.connect(hkaiku); hkaiku.connect(this.kaiut.piha);
    this.tapit = [];
    for (let i = 0; i < 6; i++) {
      const d = ctx.createDelay(1.5), g = ctx.createGain(), p = ctx.createStereoPanner();
      g.gain.value = 0; hlp.connect(d); d.connect(g); g.connect(p); p.connect(hulos);
      this.tapit.push({ d, g, p, kulma: 0 });
    }
    const fD = ctx.createDelay(1.2), fLP = ctx.createBiquadFilter(), fG = ctx.createGain(), fOut = ctx.createGain();
    fLP.type = 'lowpass'; fLP.frequency.value = 3000; fLP.Q.value = 0.4;
    fG.gain.value = 0; fOut.gain.value = 0;
    hlp.connect(fD); fD.connect(fLP); fLP.connect(fG); fG.connect(fD); fLP.connect(fOut); fOut.connect(hulos);
    this.flutter = { fD, fG, fOut };
  }

  /** Synthetic stereo impulse response: three bands with their own decay, pre-delay, build-up, discrete early taps. */
  _ir({ rt, tumma, esi, kasvu, varhaiset }) {
    const sr = this.ctx.sampleRate, L = Math.floor((rt * 1.3 + esi) * sr);
    const buf = this.ctx.createBuffer(2, L, sr);
    const aLo = 1 - Math.exp(-2 * Math.PI * 420 / sr), aHi = 1 - Math.exp(-2 * Math.PI * 2800 / sr);
    const kL = -6.91 / (rt * 1.25), kM = -6.91 / rt, kH = -6.91 / (rt * tumma);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lo = 0, hi = 0;
      const e0 = Math.floor(esi * sr * (ch ? 1.07 : 1));
      for (let i = e0; i < L; i++) {
        const n = R() * 2 - 1;
        lo += aLo * (n - lo); hi += aHi * (n - hi);
        const t = (i - e0) / sr;
        d[i] = (lo * Math.exp(kL * t) * 1.3 + (hi - lo) * Math.exp(kM * t) + (n - hi) * Math.exp(kH * t) * 0.7) * (1 - Math.exp(-t / kasvu));
      }
      for (const [t, g] of varhaiset) {
        const i0 = Math.floor((t * (ch ? 1.04 : 0.96)) * sr);
        for (let i = 0; i < 40 && i0 + i < L; i++) d[i0 + i] += g * (R() * 2 - 1) * Math.exp(-i / 9) * 3;
      }
      let e = 0; for (let i = 0; i < L; i++) e += d[i] * d[i];
      const s = 1 / Math.sqrt(e || 1);
      for (let i = 0; i < L; i++) d[i] *= s;
    }
    return buf;
  }

  /** Engine-made sounds: supersonic N-wave cracks. */
  _synteesi() {
    const sr = this.ctx.sampleRate;
    for (let v = 0; v < 4; v++) {
      const L = Math.floor(sr * 0.12), b = this.ctx.createBuffer(1, L, sr), d = b.getChannelData(0);
      const T = Math.max(4, Math.round((0.00022 + v * 0.00007) * sr)), i0 = 6;
      for (let i = 0; i <= T; i++) d[i0 + i] = 1 - 2 * i / T;            // the N: sharp rise, linear fall, sharp return
      let s = 0;
      for (let i = 0; i < L; i++) {
        const t = i / sr;
        s = s * 0.55 + (R() * 2 - 1) * 0.45;                              // bright snap + short air rush
        d[i] += s * (0.5 * Math.exp(-t / 0.0018) + 0.06 * Math.exp(-t / 0.025));
      }
      let pk = 0; for (let i = 0; i < L; i++) pk = Math.max(pk, Math.abs(d[i]));
      for (let i = 0; i < L; i++) d[i] *= 0.9 / pk;
      this.puskurit.set('_pamaus_' + v, b);
    }
  }

  // ------------------------------------------------------------------------------------------------ loading
  async _lataa() {
    const stereo = new Set(), nimet = new Set(), silmukat = new Set(), pituudet = new Map();
    for (const a of Object.values(AANET)) for (const k of a.kerrokset) for (const t of k.t) { nimet.add(t); if (a.stereo) stereo.add(t); if (a.silmukka) silmukat.add(t); if (k.pituus) pituudet.set(t, Math.min(pituudet.get(t) ?? 99, k.pituus)); }
    const jono = [...nimet];
    let i = 0;
    const tyo = async () => {
      while (i < jono.length) {
        const n = jono[i++];
        try {
          const [tied, lippu] = n.split('#');
          const r = await fetch(`aanet/${tied}.mp3`);
          if (!r.ok) continue;
          const b = await this.ctx.decodeAudioData(await r.arrayBuffer());
          this.puskurit.set(n, this._kasittele(b, stereo.has(n), silmukat.has(n), pituudet.get(n) || 0, lippu));
        } catch { /* missing or undecodable: silent */ }
      }
    };
    await Promise.all(Array.from({ length: 6 }, tyo));
    this.valmis = true;
  }

  /**
   * Mono for positional sounds (half the memory), silence cut from both ends, loudness-normalised: one-shots by their
   * loudest 50 ms (-10 dBFS RMS), loops by overall RMS (-20 dBFS), peaks capped at -0.5 dBFS. Loops get a 40 ms
   * equal-power crossfade of their end into their start so the seam cannot click.
   */
  _kasittele(b, stereo, silmukka = false, pituus = 0, lippu = '') {
    const ch = stereo ? Math.min(2, b.numberOfChannels) : 1;
    const L0 = b.length, data = [];
    for (let c = 0; c < ch; c++) data.push(new Float32Array(L0));
    for (let c = 0; c < b.numberOfChannels; c++) {
      const src = b.getChannelData(c), dst = data[stereo ? Math.min(c, ch - 1) : 0], k = stereo ? 1 : 1 / b.numberOfChannels;
      for (let i = 0; i < L0; i++) dst[i] += src[i] * k;
    }
    let pk = 0;
    for (const d of data) for (let i = 0; i < L0; i++) pk = Math.max(pk, Math.abs(d[i]));
    if (!pk) return b;
    let L = L0, A = 0;
    if (!stereo && !silmukka) {
      const raja = pk * 0.001;                         // -60 dB tail
      while (L > 1 && Math.abs(data[0][L - 1]) < raja) L--;
      L = Math.min(L0, L + Math.floor(b.sampleRate * 0.03));
      // leading silence (several files start 0.2-0.8 s late): keep 4 ms before the first sample above -40 dB
      const r2 = pk * 0.01; while (A < L - 1 && Math.abs(data[0][A]) < r2) A++; A = Math.max(0, A - Math.floor(b.sampleRate * 0.004));
    }
    // dry near bodies: the engine supplies the space, so the file's own tail is cut short (pituus, s)
    if (pituus && !stereo && !silmukka) L = Math.min(L, A + Math.floor(b.sampleRate * pituus));
    // flags: 'h<dB>' keeps only what follows the last 10 ms within <dB> of the loudest (the echo without the shot that made
    // it); 'r' takes the file from its loudest moment on and turns it around (a rush that swells and stops dead)
    let takaperin = false, nousu = 0;
    if (lippu && !stereo && !silmukka) {
      const n10 = Math.floor(b.sampleRate * 0.01), d0 = data[0], E = [];
      let huippu = 0, ih = A;
      for (let i = A; i + n10 <= L; i += n10) { let e = 0; for (let j = 0; j < n10; j++) e += d0[i + j] * d0[i + j]; E.push(e); if (e > huippu) { huippu = e; ih = i; } }
      if (lippu[0] === 'h') {
        const raja = huippu * Math.pow(10, -Number(lippu.slice(1)) / 10);
        let viim = A;
        E.forEach((e, q) => { if (e >= raja) viim = A + (q + 1) * n10; });
        A = Math.max(A, Math.min(L - n10 * 8, viim + Math.floor(b.sampleRate * 0.012))); nousu = Math.floor(b.sampleRate * 0.02);
      } else if (lippu === 'r') { A = ih; takaperin = true; }
      pk = 0; for (let i = A; i < L; i++) pk = Math.max(pk, Math.abs(d0[i]));      // the level of what is left
    }
    // loudness
    const sr = b.sampleRate, w = Math.floor(sr * 0.05);
    let rms = 0;
    if (silmukka) { let e = 0, n = 0; for (const d of data) for (let i = 0; i < L0; i++) { e += d[i] * d[i]; n++; } rms = Math.sqrt(e / n); }
    else for (let i = A; i + w <= L; i += w >> 1) { let e = 0; for (const d of data) for (let j = 0; j < w; j++) e += d[i + j] * d[i + j]; rms = Math.max(rms, Math.sqrt(e / (w * data.length))); }
    const k = Math.min(0.94 / pk, rms > 0 ? (silmukka ? 0.1 : 0.316) / rms : 1);
    const F = silmukka ? Math.min(Math.floor(sr * 0.04), (L - A) >> 3) : 0;
    const out = this.ctx.createBuffer(ch, L - A - F, sr), hv = Math.floor(sr * (pituus ? Math.min(0.12, pituus * 0.35) : 0.025));
    for (let c = 0; c < ch; c++) {
      const o = out.getChannelData(c), d = data[c], N = L - A - F;
      for (let i = 0; i < N; i++) o[i] = (takaperin ? d[L - 1 - i] : d[A + i]) * k * (stereo || silmukka || i < N - hv ? 1 : (N - i) / hv) * (i < nousu ? i / nousu : 1);
      for (let i = 0; i < F; i++) {   // seam: the dropped tail fades into the head
        const u = (i + 0.5) / F;
        o[i] = (d[A + i] * Math.sin(u * Math.PI / 2) + d[A + N + i] * Math.cos(u * Math.PI / 2)) * k;
      }
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------------ listener
  _kehys() {
    const nyt = performance.now();
    const dt = Math.min(0.1, (nyt - this._edellinen) / 1000);
    this._edellinen = nyt;
    const P = window.PELTOSAARI;
    if (P && !this.peli) { this.peli = P.peli; this.ef = P.ef; this.tuho = P.tuho; this.kartta = P.kartta; this.hud = P.hud; this.aku = new Akustiikka(P.kartta); }
    const kk = this._kuulija, e = this.korva;
    const k = kk || this.rtsk.kohde, E = kk ? kk.etaisyys : this.rtsk.etaisyys, kierto = kk ? kk.kierto : this.rtsk.kierto;
    e.x = k.x; e.z = k.z; e.E = E;
    e.h = clamp(E * 0.33, 6, 170);
    e.makeup = clamp(Math.pow(e.h / 56, 0.4), 0.75, 1.6);
    if (Math.abs(e.kierto - kierto) > 0.05) { e.kierto = kierto; this._solu = null; }
    if (this.ctx.state !== 'running') return;
    if (this._hidasLoppu && this.ctx.currentTime >= this._hidasLoppu) this.normaali();
    this._puraJono();
    this._askeleet();
    const el = this._musa && this._musa.el;
    if (el && Math.abs(el.playbackRate - this._r) > 0.004) el.playbackRate = Math.abs(el.playbackRate - this._r) < 0.02 ? this._r : el.playbackRate + (this._r - el.playbackRate) * Math.min(1, dt * 8);
    const f = Math.exp(-dt / 4);
    this.akt.lahi *= f; this.akt.kauko *= f; this.akt.kevyt *= f; this.akt.raskas *= f;
    this.akt.kx *= f; this.akt.kz *= f; this.akt.rx *= f; this.akt.rz *= f;
    if (this.aku) {
      const c = this.aku.kohta(e.x, e.z);
      if (c !== this._solu) { this._solu = c; this._asetaHeijastukset(c); }
    }
    this._aj = (this._aj || 0) - dt;
    if (this._aj <= 0 && this.valmis) {
      this._aj = 0.2; this._aj0 = (this._aj0 || 0) + 1;   // update counter (per-update caches)
      const tauko = this.hud && this.hud.nopeus === 0;
      if (tauko !== this._tauko) { this._tauko = tauko; this._asetaTauko(tauko); }
      this._paivitaSilmukat();
      this._paivitaTaustat();
      // courtyard density duck: past 5 events a second within 120 m the slapbacks would smear into a wash (-0.5 dB each, max -8)
      const nyt = this.ctx.currentTime; while (this._heijTap.length && nyt - this._heijTap[0] > 1) this._heijTap.shift();
      this.heijUlos.gain.setTargetAtTime(dB(-clamp((this._heijTap.length - 5) * 0.5, 0, 8)), nyt, 0.25);
      this._paivitaAmmukset();
      if (this._peittoMuisti.size > 400) this._peittoMuisti.clear();
    }
  }

  /**
   * How big a fire is (~0.3..4): strength x radius x the fire's own scale (efektit.js lahde: koko, voima). Its character
   * (o.luonne: roihu | lepatus | kipina | kytee | pieni) shapes the sound through LUONNE.
   */
  _palonKoko(o) { return (o.teho ?? 0.7) * (o.sade || 1.5) * (o.koko ?? 1) * (LUONNE[o.luonne]?.taso ?? 1); }
  /**
   * How strongly it burns right now: the fire's own per-frame strength (o.voima 0.06..1.6: a guttering fire nearly dies
   * and flares up again), a smouldering one's sudden flare (o.leimu), and a little breath of our own.
   */
  _lepatus(o) {
    const L = LUONNE[o.luonne] || LUONNE.pieni;
    o._lep = clamp((o._lep ?? 1) + (R() - 0.5) * L.lepatus, 1 - L.lepatus, 1 + L.lepatus);
    return (o.voima ?? 1) * o._lep * (1 + 0.8 * (o.leimu || 0));
  }
  /** How much the burning windows around a house fire add to its size (each window +0.22 within 16 m, at most +1.2),
   *  so the roar grows as the fire spreads window to window. Counted once per update. */
  _ikkunatLahella(o) {
    if (this._ikkLaskettu !== this._aj0) { this._ikkLaskettu = this._aj0; this._ikkunat = this.ef.lahteet.filter((q) => q.laji === 'ikkunapalo' && !q.poistettu); }
    let n = 0; for (const q of this._ikkunat) if (Math.abs(q.x - o.x) < 16 && Math.abs(q.z - o.z) < 16) n += q.kasvu ?? 1;
    return Math.min(1.2, 0.22 * n);
  }
  /** One burning window (efektit 'ikkunapalo'): its own gusting (o.voima) drives it. Sooty smoke (savy 0) sounds low and
   *  thick, a dry-wood blaze (savy 1) higher and brighter; a strong gust blows a puff of flame out of the hole. */
  _ikkunaAani(o) {
    const v = o.voima ?? 0, q = o.savy ?? 0.5;
    if (v > 1.05 && !(o._puuska > 0)) { o._puuska = 2.5; this.soita('palo_leimahdus', o.x, o.z, { voima: 0.4, nopeus: 0.8 + 0.25 * q, fc: 2500 + 2000 * q }); }
    o._puuska = (o._puuska || 0) - 0.2;
    if (R() > 0.12 * v) return;
    if (R() < 0.6) this.soita('palo_poksahdus', o.x, o.z, { voima: 0.55 + 0.3 * v, nopeus: 0.75 + 0.3 * q, fc: 2400 + 2200 * q });
    else this._ratina(o.x, o.z, 0.6 + 0.6 * v, q < 0.4);
  }
  /** Footsteps: soldiers walking within 32 m of the ear, only when zoomed in (E < 140). The step follows hahmot.js's own
   *  cycle (phase aika * f + vaihe, a foot lands every half turn), so it lands with the picture; a runner's gear
   *  rattles every few steps. Cheap: a box test per soldier, at most 8 per frame. */
  _askeleet() {
    const P = this.peli, e = this.korva;
    if (!P || this._tauko) return;
    for (const s of P.sotilaat) {                        // thrown bodies: the thud when the flight ends (peli.js)
      if (s.lento) { s._lensi = true; continue; }
      if (s._lensi) { s._lensi = false; this.soita(R() < 0.5 ? 'ruumis_lentaa' : 'lennatys', s.x, s.z, { voima: vali(0.85, 1.05) }); }
    }
    if (e.E > 140) return;
    let n = 0;
    for (const s of P.sotilaat) {
      if (!s.liikkuu || s.talo || s.tila === 'kuollut') { s._askel = undefined; continue; }
      const dx = s.x - e.x, dz = s.z - e.z;
      if (dx > 32 || dx < -32 || dz > 32 || dz < -32) { s._askel = undefined; continue; }
      const juoksee = s.juoksee, f = juoksee ? 9.5 : s.asento === 'kyykky' ? 7 : 7.5;
      const i = Math.floor((P.aika * f + (s.vaihe || 0) - Math.PI / 2) / Math.PI);
      if (s._askel === i) continue;
      const uusi = s._askel !== undefined;
      s._askel = i;
      if (!uusi || ++n > 8) continue;
      const pinta = this.kartta?.pinta?.(s.x, s.z), voima = juoksee ? 1 : s.asento === 'kyykky' ? 0.5 : 0.7;
      this.soita(pinta === 'nurmi' || pinta === 'sora' ? 'askel_nurmi' : 'askel_asfaltti', s.x, s.z, { voima });
      if (juoksee && (i & 3) === 0) this.soita('varuste_kolina', s.x, s.z, { voima: 0.8 });
    }
  }
  /** A storey gives way in a floor-by-floor collapse (tuho._kerrosPettaa, efektit 3): the upper part slams down one
   *  floor, each slam a little duller as the stack shortens (s 0..1 = how far down), with concrete grinding and the
   *  windows of that floor bursting. r = the building's half width (bigger house, deeper slam). */
  kerros(x, z, s = 0.5, r = 10) {
    const p = this._paikka(x, z), v = clamp(0.65 + 0.35 * (1 - s), 0.6, 1) * clamp(r / 12, 0.75, 1.25);
    this.soita('romahdus_isku', x, z, { voima: v, nopeus: vali(0.82, 0.98) - 0.08 * s });
    this.soita('betoni_rusahdus', x, z, { voima: 0.8 * v, viive: vali(0.03, 0.1) });
    this.soita('romahdus_murtuma', x, z, { voima: 0.55 * v, viive: vali(0.15, 0.4) });
    if (R() < 0.55) this.soita('lasi', x + vali(-r, r), z + vali(-r, r), { voima: 0.6, viive: vali(0, 0.12) });
    if (p.deff < 220) this._subIsku(clamp(0.45 * v * (1 - p.deff / 220) + 0.08, 0.1, 0.6), 0.45, p.viive);
    return 1;
  }
  /** A burst of wood and plaster crackle: the thunder's tearing snaps sped up into a fire's spitting. */
  _ratina(x, z, k, tumma = false) {
    if (!this._ukkoset) this._ukkoset = [0, 1, 2].map(() => this._ukkosPuskuri());
    // four different crackle buffers in a round robin, each entered at a random point (one buffer was the same 96 % in a row)
    const bs = (this._ukkoset.rasahdykset ||= [0, 1, 2, 3].map(() => this._rasahdysPuskuri())), b = bs[this._pussista(this._ratinaPussi ||= {}, [0, 1, 2, 3])], p = this._paikka(x, z);
    if (p.g < 0.005) return;
    this._aani(b, p, { avain: '_ratina', bussi: 'tuho', alkukohta: vali(0, 0.18), gain: p.g * dB(tumma ? -15 : -17) * clamp(0.6 + 0.25 * k, 0.6, 1.3), nopeus: tumma ? vali(0.9, 1.25) : vali(1.35, 1.95) - 0.12 * k, fc: Math.min(p.fc, tumma ? 2600 : 4500), viive: 0, heij: 0.5, kaiku: 0.3, prio: 1 });
  }

  /** Courtyard around the ear: delay, level and direction of each tap, flutter period. */
  _asetaHeijastukset(c) {
    const t = this.ctx.currentTime, e = this.korva;
    this.tapit.forEach((tp, i) => {
      const s = c.tapit[i];
      if (!s) { tp.g.gain.setTargetAtTime(0, t, 0.08); return; }
      tp.d.delayTime.setTargetAtTime(s.viive, t, 0.06);
      tp.g.gain.setTargetAtTime(s.g * 0.85, t, 0.08);
      tp.p.pan.setTargetAtTime(clamp(0.8 * Math.cos(s.kulma + e.kierto), -0.9, 0.9), t, 0.08);
    });
    const fl = c.flutter, F = this.flutter;
    if (fl) {
      F.fD.delayTime.setTargetAtTime(2 * fl.leveys / C, t, 0.06);
      // real flutter needs walls close together; across a wide yard the echo comes back once or twice, not as a machine-like train
      const kapea = clamp(1.4 - fl.leveys / 45, 0.2, 1);
      F.fG.gain.setTargetAtTime(clamp(0.4 * fl.laatu * kapea, 0, 0.42), t, 0.1);
      F.fOut.gain.setTargetAtTime(clamp(0.3 * fl.laatu * (0.5 + 0.5 * kapea), 0, 0.3), t, 0.1);
    } else { F.fG.gain.setTargetAtTime(0, t, 0.1); F.fOut.gain.setTargetAtTime(0, t, 0.1); }
  }

  /** Where a sound at (x, z) sits for the ear: gain, air absorption, occlusion, delay, pan, distance class. */
  _paikka(x, z) {
    const e = this.korva;
    const dx = x - e.x, dz = z - e.z;
    const dg = Math.hypot(dx, dz), deff = Math.hypot(dg, e.h);
    let g = Math.pow(15 / Math.max(15, deff), 0.85) * e.makeup;
    // ISO 9613-1, 20 C / 70 %: ~0.5 dB/100 m at 1 kHz, 2.3 at 4 kHz, 7.7 at 8 kHz -> -3 dB corner ~ 1 kHz * (600/d)^0.76
    let fc = clamp(1000 * Math.pow(600 / Math.max(20, dg + 0.3 * e.h), 0.76), 650, 16000);
    const g0 = g, fc0 = fc;
    const peitto = dg > 12 && this.aku ? this._peitto(x, z) : 0;
    if (peitto > 0) { g *= 1 - 0.55 * peitto; fc = Math.max(380, fc * (1 - 0.7 * peitto)); }
    const oikea = dx * Math.cos(e.kierto) - dz * Math.sin(e.kierto);
    // pan normalised to the visible width (suunnitelma B 4.2): a source at the screen edge pans to the edge at any zoom
    const leveys = 2 * e.E * 0.268 * (innerWidth / Math.max(1, innerHeight));
    const pan = clamp(oikea / Math.max(30, 0.5 * leveys), -0.85, 0.85);
    return { x, z, dg, deff, g, fc, g0, fc0, pan, peitto, viive: Math.min(1.25, dg / C), kaukaisuus: clamp((deff - 45) / 280, 0, 1) };
  }

  _peitto(x, z) {
    const e = this.korva, s = 8;
    const a = (Math.floor(x / s) * 1000 + Math.floor(z / s)) * 1e6 + Math.floor(e.x / s) * 1000 + Math.floor(e.z / s);
    let v = this._peittoMuisti.get(a);
    if (v === undefined) { v = this.aku.peitto(x, z, e.x, e.z); this._peittoMuisti.set(a, v); }
    return v;
  }

  // ------------------------------------------------------------------------------------------------ voices
  /** Round robin for a layer's files (no machine-gun effect, 17.12. ilta): a shuffled bag, every file once before any
   *  repeats, and never the same file twice in a row across a refill. */
  _pussista(k, lista) {
    if (lista.length < 2) return lista[0];
    if (!k._pussi?.length || k._pussiN !== lista.length) {
      const p = lista.slice();
      for (let i = p.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
      if (p[p.length - 1] === k._edellinen) [p[0], p[p.length - 1]] = [p[p.length - 1], p[0]];   // pop() takes from the end
      k._pussi = p; k._pussiN = lista.length;
    }
    return (k._edellinen = k._pussi.pop());
  }
  /** Play key at world (x, z); x = null -> non-positional (UI, radio). o: {voima, nopeus, viive, sisalla, pinta, k}. */
  soita(avain, x = null, z = null, o = {}) {
    if (typeof o === 'number') o = { voima: o };
    const a = AANET[avain];
    if (!a || a.silmukka || this.ctx.state !== 'running') return 0;
    if (o.viive > 0.4 && this.peli) { this._myohemmin(o.viive, () => this.soita(avain, x, z, { ...o, viive: 0 })); return 1; }
    const nyt = this.ctx.currentTime;
    if (a.valimatka && nyt - (this.viim.get(avain) ?? -9) < a.valimatka) return 0;
    if ((this.maarat.get(avain) || 0) >= (a.max || 8)) return 0;
    if (a.sarja && x !== null) {
      const lista = this.sarjat.get(avain) || [];
      const tuore = lista.filter((s) => nyt - s.t < a.sarja);
      if (tuore.some((s) => Math.abs(s.x - x) < 6 && Math.abs(s.z - z) < 6)) { this.sarjat.set(avain, tuore); return 0; }
      tuore.push({ x, z, t: nyt }); this.sarjat.set(avain, tuore);
    }
    const p = o.p || (x === null ? null : this._paikka(x, z));
    const voima = o.voima ?? 1;
    if (p && p.g * voima < 0.003) return 0;
    this.viim.set(avain, nyt);
    let n = 0;
    const ehd = [];
    for (const k of a.kerrokset) {
      if (k.tod !== undefined && R() > k.tod) continue;
      if (k.ehto && !k.ehto(o, p)) continue;
      const w = k.et && p ? trapetsi(p.deff, k.et) : 1;
      if (w < 0.02) continue;
      if (!k.t.some((t) => this.puskurit.has(t))) continue;
      ehd.push([k, w]);
    }
    // one perspective per event: in a cross-fade zone pick near / mid / far by weight instead of playing two at once
    const persp = ehd.filter(([k]) => k.et && !k.lisa);
    let valittu = null;
    if (persp.length > 1) {
      let r = R() * persp.reduce((q, e) => q + e[1], 0);
      for (const e of persp) { r -= e[1]; if (r <= 0) { valittu = e[0]; break; } }
      valittu = valittu || persp[0][0];
    }
    for (const [k, w0] of ehd) {
      let w = w0;
      if (valittu && k.et && !k.lisa) { if (k !== valittu) continue; w = 1; }
      const lista = k.t.filter((t) => this.puskurit.has(t));
      const buf = this.puskurit.get(this._pussista(k, lista));
      const nop = (o.nopeus || 1) * (k.nop ? k.nop[0] + R() * (k.nop[1] - k.nop[0]) : 0.96 + R() * 0.08);
      // baked perspectives already sound far: a lighter air filter, and 'behind a block' files skip the occlusion loss
      const g = p ? (k.peittoLeivottu ? p.g0 * 0.85 : p.g) : 1;
      const fc = p && k.leivottu ? clamp(p.fc0 * 2.2 * (k.peittoLeivottu ? 1 : 1 - 0.7 * p.peitto), 380, 16000) : undefined;
      if (this._aani(buf, p, {
        avain, bussi: k.bussi || a.bussi || 'ase', gain: dB(k.db || 0) * w * voima * g, nopeus: nop, fc: (o.fc ?? a.fc) !== undefined ? Math.min(o.fc ?? a.fc, fc ?? p?.fc ?? 16000) : fc,
        viive: (o.viive || 0) + (k.viive || 0), heij: k.heij ?? a.heij ?? 0.5, kaiku: k.kaiku ?? a.kaiku ?? 0.6,
        kaiut: a.kaiut && !k.eiKaikuja, prio: a.prio || 2, sisalla: o.sisalla, katko: o.katko, loppuun: o.loppuun,
        verho: k.verho ? o.verho || k.verho : undefined, alkukohta: k.huipusta !== undefined ? Math.max(0, this._huippukohta(buf) - k.huipusta) : 0,
      })) n++;
    }
    return n;
  }

  _aani(buf, p, o) {
    const ctx = this.ctx;
    if (this.aanet.size >= MAX_AANET) {
      let heikoin = null;
      for (const v of this.aanet) if (v.prio < 6 && (!heikoin || v.prio * v.gain < heikoin.prio * heikoin.gain)) heikoin = v;   // warnings (prio 6) are never stolen
      if (!heikoin || heikoin.prio * heikoin.gain >= o.prio * o.gain) return false;
      this._lopeta(heikoin);
    }
    let t0 = ctx.currentTime + 0.005 + (o.viive + (p ? p.viive : 0)) / this._r;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.nopeus * this._r;
    const g = ctx.createGain(); g.gain.value = o.gain;
    const solmut = [s, g];
    let paa = g;
    if (p || o.sisalla) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.value = Math.min(p ? (o.fc ?? p.fc) : 16000, o.sisalla ? 2400 : 16000);
      g.connect(lp); paa = lp; solmut.push(lp);
    }
    const pan = ctx.createStereoPanner(); pan.pan.value = p ? p.pan : 0;
    const bussi = this.bussit[o.bussi] || this.bussit.ase;
    s.connect(g); paa.connect(pan); pan.connect(p && p.kaukaisuus > 0.55 ? bussi.tuuli : bussi);
    solmut.push(pan);
    if (p) {
      const e = this.korva;
      const laheta = (kohde, maara) => { if (maara < 0.01) return; const q = ctx.createGain(); q.gain.value = maara; paa.connect(q); q.connect(kohde); solmut.push(q); };
      // a source right at the ear is louder than its reflections; from ~40 m on the walls around the ear answer almost as loud
      laheta(this.heijIn, o.heij * clamp(p.dg / 40, 0.3, 1) * (1 - 0.5 * p.peitto));
      if (p.dg < 120 && o.heij > 0.2 && this._heijTap.length < 200) this._heijTap.push(ctx.currentTime);
      const avoin = this._solu ? this._solu.aukeus : 0.5;
      const wet = o.kaiku * (0.12 + 0.55 * p.kaukaisuus) * (1 + 0.8 * p.peitto) * (0.8 + 0.4 * (e.h / 170));
      laheta(this.kaiut.piha, wet * (1 - p.kaukaisuus) * (1.2 - 0.5 * avoin));
      laheta(this.kaiut.kauko, wet * (0.35 + p.kaukaisuus) * (0.7 + 0.5 * avoin));
      if (o.sisalla) laheta(this.kaiut.huone, 0.7);
      if (o.kaiut && this.aku && p.dg > 15) this._lahdeKaiut(paa, p, solmut, o.gain, o.bussi);
    }
    const v = { s, solmut, prio: o.prio, gain: o.gain, avain: o.avain, nopeus: o.nopeus };
    this.aanet.add(v);
    this.maarat.set(o.avain, (this.maarat.get(o.avain) || 0) + 1);
    s.onended = () => this._poista(v);
    let alku = o.alkukohta || 0;
    if (o.loppuun !== undefined) {                        // must end o.loppuun s from now: skip its start or start it later
      const pit = buf.duration / o.nopeus;
      if (pit > o.loppuun) alku = (pit - o.loppuun) * o.nopeus; else t0 += (o.loppuun - pit) / this._r;
    }
    s.start(t0, alku);
    v.loppu = t0 + (buf.duration - alku) / o.nopeus;
    if (o.verho) {                                        // the engine's envelope over a flat texture: rise, hold, die away
      const [a, pito, tau] = o.verho, r = this._r, te = t0 + (a + pito + 5 * tau) / r;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(o.gain, t0 + a / r); g.gain.setTargetAtTime(0, t0 + (a + pito) / r, tau / r);
      if (te < v.loppu) { s.stop(te); v.loppu = te; }
    }
    if (o.katko && o.katko * o.nopeus < this._hantakohta(buf) - 0.05) {   // a shorter burst than the recorded one: cut it
      const te = t0 + o.katko / this._r, h = this._hantakohta(buf), gs = ctx.createGain();
      s.disconnect(); s.connect(gs); gs.connect(g); solmut.push(gs);
      gs.gain.setValueAtTime(1, te); gs.gain.linearRampToValueAtTime(0, te + 0.045); s.stop(te + 0.05); v.loppu = te + 0.05;
      if (h < buf.duration - 0.25) {                      // ...and the file's own tail rings on from there
        const s2 = ctx.createBufferSource(), g2 = ctx.createGain();
        s2.buffer = buf; s2.playbackRate.value = o.nopeus * this._r;
        g2.gain.setValueAtTime(0, te - 0.01); g2.gain.linearRampToValueAtTime(1, te + 0.04);
        s2.connect(g2); g2.connect(g); solmut.push(s2, g2); s2.start(te - 0.01, h);
        v.loppu = te + (buf.duration - h) / o.nopeus;
      }
    }
    return true;
  }

  /** Where the loudest 50 ms of a buffer begins (s). */
  _huippukohta(buf) {
    if (buf._huippu === undefined) {
      const d = buf.getChannelData(0), w = Math.floor(buf.sampleRate * 0.05);
      let paras = 0, e = 0, ip = 0;
      for (let i = 0; i < d.length; i++) { e += d[i] * d[i]; if (i >= w) e -= d[i - w] * d[i - w]; if (e > paras) { paras = e; ip = i - w; } }
      buf._huippu = Math.max(0, ip) / buf.sampleRate;
    }
    return buf._huippu;
  }
  /** Where a burst's own tail begins: after the last 10 ms within 8 dB of the loudest (s). */
  _hantakohta(buf) {
    if (buf._hanta === undefined) {
      const d = buf.getChannelData(0), n = Math.floor(buf.sampleRate * 0.01), E = [];
      for (let i = 0; i + n <= d.length; i += n) { let e = 0; for (let j = 0; j < n; j++) e += d[i + j] * d[i + j]; E.push(e); }
      const raja = Math.max(...E) * 0.16;
      let viim = 0;
      E.forEach((e, q) => { if (e >= raja) viim = q + 1; });
      buf._hanta = viim * n / buf.sampleRate + 0.02;
    }
    return buf._hanta;
  }

  /** The source's own surroundings: its strongest walls answer (slapbacks) and, between parallel blocks, flutter. */
  _lahdeKaiut(sisaan, p, solmut, gain, bussi) {
    const ctx = this.ctx, c = this.aku.kohta(p.x, p.z), e = this.korva;
    if (!c.tapit.length && !c.flutter) return;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(3200, p.fc); lp.Q.value = 0.4;
    sisaan.connect(lp); solmut.push(lp);
    const bus = this.bussit[bussi] || this.bussit.rajahdys;
    for (const tp of c.tapit.slice(0, 4)) {
      const d = ctx.createDelay(1.5), g = ctx.createGain(), pn = ctx.createStereoPanner();
      d.delayTime.value = tp.viive; g.gain.value = tp.g * 1.1;
      pn.pan.value = clamp(p.pan + 0.3 * Math.cos(tp.kulma + e.kierto), -0.9, 0.9);
      lp.connect(d); d.connect(g); g.connect(pn); pn.connect(bus); g.connect(this.kaiut.kauko);
      solmut.push(d, g, pn);
    }
    const fl = c.flutter;
    if (fl && gain > 0.02) {
      const d = ctx.createDelay(1.2), fb = ctx.createGain(), flp = ctx.createBiquadFilter(), out = ctx.createGain(), pn = ctx.createStereoPanner();
      const kapea = clamp(1.4 - fl.leveys / 45, 0.2, 1);
      d.delayTime.value = 2 * fl.leveys / C; fb.gain.value = clamp(0.42 * fl.laatu * kapea, 0, 0.45);
      flp.type = 'lowpass'; flp.frequency.value = 2600; out.gain.value = 0.5 * fl.laatu * (0.5 + 0.5 * kapea); pn.pan.value = p.pan;
      lp.connect(d); d.connect(flp); flp.connect(fb); fb.connect(d); flp.connect(out); out.connect(pn); pn.connect(bus);
      solmut.push(d, fb, flp, out, pn);
    }
  }

  _poista(v) {
    if (!this.aanet.has(v)) return;
    this.aanet.delete(v);
    this.maarat.set(v.avain, Math.max(0, (this.maarat.get(v.avain) || 1) - 1));
    // keep echo/flutter nodes alive until their tails have died away
    setTimeout(() => { for (const n of v.solmut) try { n.disconnect(); } catch { /* already */ } }, 2500);
  }
  _lopeta(v) {
    try { v.solmut[1].gain.setTargetAtTime(0, this.ctx.currentTime, 0.015); v.s.stop(this.ctx.currentTime + 0.08); } catch { /* not started */ }
    this._poista(v);
  }

  _duck(syvyys, kesto = 1.2, bussit = ['ase', 'ymparisto', 'musiikki', 'ihmiset']) {
    const t = this.ctx.currentTime, g = dB(-syvyys);
    for (const n of bussit) {
      const d = this.bussit[n].duck.gain;
      d.cancelScheduledValues(t); d.setValueAtTime(d.value, t);
      d.setTargetAtTime(Math.min(d.value, g), t, 0.015);
      d.setTargetAtTime(1, t + 0.12, kesto / 3);
    }
  }

  /** A very close blast: the slam comes through whole, then everything goes dull and the ear rings for a while. */
  /**
   * Hearing gives in only when the player's OWN men are caught by the blast (käyttäjä 17.12.: "en haluu että se tulee joka
   * räjähdyksestä, jos omia joukkoja on lähellä ni sit vinkuu korvissa"): the camera's distance plays no part. Returns how
   * close the nearest own soldier or vehicle is, 1 = at the centre .. 0 = at r (m) or none.
   */
  _omatLahella(x, z, r) {
    let l = 0;
    if (this.peli) for (const u of this.peli.yksikot()) {
      if (u.puoli !== 0 || (u.tila === 'kuollut' && u.kuoli !== this.peli.aika)) continue;   // the blast's own dead count
      const d = Math.hypot(u.x - x, u.z - z);
      if (d < r) l = Math.max(l, 1 - d / r);
    }
    return l;
  }
  /** voima 0.3..1.5: how hard the hearing dulls; soi: the ears ring too. The muffle at most every 6 s, the ringing 25 s. */
  _korvat(voima, viive = 0, soi = false) {
    const t = this.ctx.currentTime + viive / this._r + 0.16, f = this.korvaLP.frequency;
    const vinkuu = soi && t - (this._viimSoi ?? -99) >= 25;
    if (!vinkuu && t - (this._viimKorva ?? -99) < 6) return;
    this._viimKorva = t;
    f.cancelScheduledValues(t); f.setValueAtTime(16000, t);
    f.setTargetAtTime(Math.max(550, 3000 - voima * 1900), t, 0.05);
    f.setTargetAtTime(16000, t + 0.2 + 0.35 * voima, 0.8);
    if (!vinkuu) return;
    this._viimSoi = t;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = 3400 + R() * 600; g.gain.value = 0;
    g.gain.setTargetAtTime(dB(-34) * Math.max(voima, 0.8), t + 0.05, 0.05); g.gain.setTargetAtTime(0, t + 0.4, 1.1);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 5);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  _aktiivisuus(x, z, maara) {
    const d = Math.hypot(x - this.korva.x, z - this.korva.z);
    if (d < 160) { this.akt.lahi += maara; return; }
    this.akt.kauko += maara;
    const ux = (x - this.korva.x) / d, uz = (z - this.korva.z) / d;   // the direction, for panning the battle beds
    if (maara >= 1) { this.akt.raskas += maara; this.akt.rx += ux * maara; this.akt.rz += uz * maara; }
    else { this.akt.kevyt += maara; this.akt.kx += ux * maara; this.akt.kz += uz * maara; }
  }

  // ------------------------------------------------------------------------------------------------ game events
  /** Small arms, launchers, guns. (sx, sz) muzzle; (tx, tz) where the round goes (for the supersonic crack). */
  laukaus(tyyppi, sx, sz, tx = null, tz = null, sisalla = false) {
    const avain = AANET[tyyppi] ? tyyppi : 'rk';
    if (this.peli) (this.kuuntelu || (this.kuuntelu = new Kuuntelu(this))).laukaus(avain, sx, sz);   // heard but not seen -> arcs
    this._aktiivisuus(sx, sz, avain === 'tykki' ? 1.5 : avain === 'kk' ? 0.12 : 0.18);
    // zoomed far out, thin out rifle fire: the battle bed carries the mass
    if ((avain === 'rk' || avain === 'pistooli') && this.korva.E > 380 && R() < (this.korva.E - 380) / 400) return;
    if (tx !== null && AANET[avain].luoti) this._luoti(AANET[avain].luoti, sx, sz, tx, tz);
    // group fire beyond the near zone: the first shot of a burst plays one baked burst, the rest of it is swallowed
    if (avain === 'rk' || avain === 'kk') {
      const p = this._paikka(sx, sz);
      if (p.deff > 100) {
        const nyt = this.ctx.currentTime, ck = avain + ((sx / 14) | 0) + '_' + ((sz / 14) | 0), c = this.kokoaja.get(ck);
        if (c && nyt - c.t < (avain === 'kk' ? 1.3 : 0.9)) { if (c.sarja) return; }
        else {
          const sarja = R() < clamp((p.deff - 100) / 30, 0, 1);
          if (this.kokoaja.size > 300) this.kokoaja.clear();
          this.kokoaja.set(ck, { t: nyt, sarja });
          if (sarja && this.soita(avain + '_sarja', sx, sz, { sisalla })) return;
        }
      }
    }
    this.soita(avain, sx, sz, { sisalla });
    if (avain !== 'sinko' && !sisalla) this._valikaiku(avain, sx, sz);
    if (avain === 'rk' && R() < 0.05 && Math.hypot(sx - this.korva.x, sz - this.korva.z) < 60) this._myohemmin(0.9, () => this.soita('rk_lipas', sx, sz));
    if (avain === 'tykki') this._myohemmin(1.2, () => this.soita('tykki_lataus', sx, sz));      // the autoloader cycles
    if (avain === 'sinko') this._myohemmin(1.5, () => this.soita('sinko_lataus', sx, sz));
    if (avain === 'tykki') { const p = this._paikka(sx, sz); if (p.deff < 120) this._duck(4 * (1 - p.deff / 120), 0.8, ['ase', 'ymparisto']); }
  }

  /** Shots between buildings answer back: alley, yard or street, each with its own recorded echoes, never the same twice. */
  _valikaiku(avain, x, z, aina = false) {
    if (!this.aku || (!aina && R() > (avain === 'tykki' || avain === 'tark' ? 0.9 : 0.45))) return;
    if (Math.hypot(x - this.korva.x, z - this.korva.z) > 230) return;
    const c = this.aku.kohta(x, z);
    if (c.suljettu < 0.16) return;
    const kuja = c.lahin < 9 || (c.flutter && c.flutter.leveys < 28);
    const kaiku = kuja ? 'kaiku_kuja' : c.suljettu > 0.45 ? 'kaiku_piha' : 'kaiku_katu';
    const voima = (avain === 'tykki' ? 1.8 : avain === 'pistooli' ? 0.6 : 1) * (0.55 + 0.6 * c.suljettu) * vali(0.7, 1.15);
    this.soita(kaiku, x, z, { voima, nopeus: (avain === 'tykki' ? 0.7 : avain === 'kk' ? 0.88 : 1) * vali(0.84, 1.14) });
  }

  /**
   * Air strikes, missiles and the drone: aani.isku(name, x, z, o), names in ILMA plus 'drooni_hurina'.
   * o: {voima, nopeus, viive, iso}; jarea_tykki {laukauksia} (rounds in the burst), a10_tykki {kesto} (s of fire),
   * ohjus_lento and pommi_vihellys {kesto} (s until the impact: the rush is timed to end there),
   * drooni_hurina {silmukka} on / {lopeta} off. One call per event (a whole cannon burst is one call). Aircraft and their
   * weapons are heard across the whole map: distance only takes the level down to a floor.
   */
  isku(nimi, x = null, z = null, o = {}) {
    if (typeof o === 'number') o = { voima: o };
    if (nimi === 'drooni_hurina') return this._drooni(x, z, o);
    if (nimi === 'uav_lukko') return this._uavLukko(o);
    if (nimi === 'hellfire_laukaisu') return this._hellfire(o);
    const s = ILMA[nimi];
    if (!s || this.ctx.state !== 'running') return 0;
    if (o.viive > 0.4 && this.peli) { this._myohemmin(o.viive, () => this.isku(nimi, x, z, { ...o, viive: 0 })); return 1; }
    // the big bomber sounds heavier; a burst lasts as long as the gun fires; a rush ends at the impact
    if (o.iso && !o.nopeus) o = { ...o, nopeus: 0.84 };
    if (s.katko || o.laukauksia) o = { ...o, katko: o.laukauksia ? o.laukauksia * 0.092 + 0.02 : o.kesto ?? s.katko };
    if (s.loppuun) o = { ...o, loppuun: o.kesto ?? (o.iso ? 4.6 : s.loppuun) };
    if (nimi === 'asevalo') o = { ...o, nopeus: o.paalla === false ? 1.2 : 1.5 };
    if ((nimi === 'siviili_kuolee' || nimi === 'ruumis_repeaa') && !o._porras) {   // many die in one frame: up to two more, staggered
      const t = this._peliAika(), r = (this._ryhmat ||= {})[nimi] ||= { t: -1, n: 0 };
      if (t - r.t < 0.05) {
        if (r.n++ < 2) this._myohemmin(0.15 + 0.4 * r.n + Math.random() * 0.25, () => this.isku(nimi, x, z, { ...o, _porras: true }));
        return 0;
      }
      r.t = t; r.n = 0;
    }
    if (nimi === 'pako') o = { ...o, voima: clamp(0.35 + 0.05 * (o.n || 1), 0.35, 1.1) };
    else if (nimi === 'ruumis_repeaa') o = { ...o, voima: clamp(0.6 + 0.3 * (o.voima ?? 1), 0.7, 1.2) };   // 0.8..2 from the blast
    else if (nimi === 'veri_suihku' || nimi === 'ruumis_putoaa') o = { ...o, voima: clamp(0.45 + 0.55 * (o.voima ?? 1), 0.45, 1) };
    if (nimi === 'muuntamo') { const v = clamp(o.voima ?? 0.7, 0.2, 1); o = { ...o, voima: 0.6 + 0.5 * v, verho: [0.005, 0.7 + 1.7 * v, 0.4], hurina: 0.9 + 1.7 * v }; }
    let p = null;
    if (nimi === 'jarea_tykki' && (o.kauko || document.body.classList.contains('droonissa'))) return this._kaukoTykki(x, z, o);
    if (x !== null && !s.maa) {
      const q = this._paikka(x, z);
      p = { ...q, g: Math.max(q.g, s.vahint), g0: Math.max(q.g0, s.vahint), fc: Math.max(q.fc, s.fc), fc0: Math.max(q.fc0, s.fc), viive: Math.min(q.viive, s.viive), peitto: q.peitto * 0.3 };
    }
    const n = this.soita(nimi, x, z, p ? { ...o, p } : o);
    if (n && nimi === 'pommi_vihellys') this._putoamisvihellys(p, o.loppuun, !!o.iso);
    if (n && nimi === 'valoammus') this._sihina(p, 3.2);
    if (n && nimi === 'muuntamo') {                       // arcs, a thump, sparks, and the transformer's hum winding down
      this._sammuvaHurina(p, o.hurina, 1.8);
      this.neon(x, z, 1);
      if (p.deff < 120) this._subIsku(0.5 * (1 - p.deff / 120), 0.3, p.viive);
    }
    if (nimi === 'muuntamo_ketju') { this._pimea = true; this._sammuvaHurina(null, 0.5, 4, dB(-13)); }   // from here on no mains hum
    if (n && o.laukauksia) this.soita('kaiku_katu', x, z, { voima: 1.6, nopeus: 0.72, viive: o.katko, p });   // the burst rolls away
    if (n && nimi === 'a10_tykki') {                      // the BRRRT owns the moment: everything else steps back, the ground shakes
      this._duck(7, (o.katko || 1.3) + 0.6, ['rajahdys', 'ymparisto', 'musiikki', 'ihmiset']);
      this._subIsku(0.8, (o.katko || 1.3) * 0.9, 0.02);
      this.soita('kaiku_katu', x, z, { voima: 2, nopeus: 0.68, viive: o.katko || 1.3, p });
    }
    if (!n || x === null) return n;
    const iso = nimi === 'isopommi';
    if (iso || nimi === 'ohjus_osuma') {
      const raja = iso ? 300 : 200;
      this._aktiivisuus(x, z, iso ? 6 : 3);
      if (p.deff < raja) {
        const l = 1 - p.deff / raja;
        this._duck((iso ? 12 : 7) * l, iso ? 3 : 1.6);
        this._subIsku((iso ? 0.9 : 0.7) * clamp(l + 0.2, 0, 1), iso ? 1.8 : 0.7, p.viive);
      }
      this.soita('sirpaleet', this.korva.x + (x - this.korva.x) * 0.4, this.korva.z + (z - this.korva.z) * 0.4, { viive: p.viive + 0.1 });
      if (iso) {
        this.soita('romahdus_jalki', x, z, { voima: 0.8, viive: 1.4 });
        this.soita('lasi_paineaalto', x, z, { viive: 0.25 });
        if (this._solu && this._solu.suljettu > 0.15) this.soita('ikkunat_helisee', this.korva.x + vali(-15, 15), this.korva.z + vali(-15, 15), { viive: p.viive + 0.05 });
        this.soita('koira', this.korva.x + vali(-150, 150), this.korva.z + vali(-150, 150), { viive: vali(2.5, 5) });
      }
      const om = this._omatLahella(x, z, iso ? 30 : 18);   // own men within 30 m of the big bomb, 18 m of a missile
      if (om > 0) this._korvat((iso ? 0.9 : 0.6) + 0.5 * om, p.viive, om >= (iso ? 0.3 : 0.5));
    }
    return n;
  }

  /** Burning magnesium under a parachute: a thin flickering hiss that dies away over kesto seconds. */
  _sihina(p, kesto) {
    const ctx = this.ctx, t = ctx.currentTime + 0.05 + (p ? p.viive : 0) / this._r, T = kesto / this._r;
    if (!this._kohinaPuskuri) {
      this._kohinaPuskuri = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const k = this._kohinaPuskuri.getChannelData(0);
      for (let i = 0; i < k.length; i++) k[i] = R() * 2 - 1;
    }
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain(), lfo = ctx.createOscillator(), syv = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = this._kohinaPuskuri; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = vali(4200, 5200); bp.Q.value = 0.9;
    lfo.type = 'sawtooth'; lfo.frequency.value = vali(19, 27); syv.gain.value = 0.3; am.gain.value = 0.7; lfo.connect(syv); syv.connect(am.gain);
    const taso = dB(-27) * (p ? Math.max(p.g, 0.2) : 0.4);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(taso, t + 0.25); g.gain.setTargetAtTime(0, t + 0.5, T / 3.2);
    pan.pan.value = p ? p.pan : 0;
    s.connect(bp); bp.connect(am); am.connect(g); g.connect(pan); pan.connect(this.bussit.ase);
    s.start(t, R()); s.stop(t + T + 0.2); lfo.start(t); lfo.stop(t + T + 0.2);
    s.onended = () => { for (const n of [s, bp, g, am, lfo, syv, pan]) n.disconnect(); };
  }
  /** A transformer's hum winds down in pitch and dies (the whole district's when p is null). */
  _sammuvaHurina(p, viive, kesto, taso = dB(-16)) {
    const ctx = this.ctx, t = ctx.currentTime + 0.01 + viive / this._r, T = kesto / this._r;
    const lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), G = taso * (p ? Math.max(p.g, 0.04) : 0.5);
    lp.type = 'lowpass'; lp.Q.value = 0.7; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(140, t + T);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(G, t + 0.08); g.gain.setTargetAtTime(0, t + T * 0.35, T * 0.28);
    pan.pan.value = p ? p.pan : 0;
    const os = [[100, 'sawtooth', 0.5], [50, 'sine', 0.8], [200.6, 'triangle', 0.25]].map(([f, tyyppi, a]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = tyyppi; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.24, t + T); og.gain.value = a;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + T + 0.1);
      return [o, og];
    });
    lp.connect(g); g.connect(pan); pan.connect(this.bussit.tuho);
    os[0][0].onended = () => { for (const n of [lp, g, pan, ...os.flat()]) n.disconnect(); };
  }
  /** The falling bomb: a thin whistle sliding down in pitch, swelling until the impact cuts it off. */
  _putoamisvihellys(p, kesto, iso) {
    const ctx = this.ctx, t = ctx.currentTime + 0.01, T = Math.max(0.5, kesto / this._r);
    const g = ctx.createGain(), bp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), k = ctx.createGain(), huojunta = ctx.createOscillator(), syv = ctx.createGain();
    const f0 = iso ? vali(1500, 1700) : vali(2300, 2700), f1 = iso ? vali(480, 560) : vali(850, 1000), taso = dB(-22) * (p ? Math.max(p.g, 0.45) : 0.6);
    bp.type = 'bandpass'; bp.Q.value = 3; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + T);
    g.gain.setValueAtTime(taso * 0.03, t); g.gain.exponentialRampToValueAtTime(taso, t + T - 0.04); g.gain.linearRampToValueAtTime(0, t + T);
    pan.pan.value = p ? p.pan : 0; k.gain.value = 0.35;
    huojunta.frequency.value = vali(5, 8); syv.gain.value = 18; huojunta.connect(syv);
    const aanet = [1, 1.012, 2.01].map((m, i) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = i === 2 ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f0 * m, t); o.frequency.exponentialRampToValueAtTime(f1 * m, t + T);
      syv.connect(o.frequency); og.gain.value = i === 2 ? 0.25 : 0.5; o.connect(og); og.connect(bp);
      o.start(t); o.stop(t + T + 0.05);
      return [o, og];
    });
    bp.connect(g); g.connect(pan); pan.connect(this.bussit.rajahdys); g.connect(k); k.connect(this.kaiut.kauko);
    huojunta.start(t); huojunta.stop(t + T + 0.05);
    aanet[0][0].onended = () => { for (const n of [g, bp, pan, k, huojunta, syv, ...aanet.flat()]) n.disconnect(); };
  }
  /**
   * The gunship's cannon heard from far below: a low rumbling burp, all its brightness taken by the distance, heard at
   * once (the hits come seconds later with the shells: rajahdys(..., 'tykki30')).
   */
  _kaukoTykki(x, z, o) {
    const lista = AANET.jarea_tykki.kerrokset[0].t.filter((n) => this.puskurit.has(n));
    if (!lista.length || this.ctx.state !== 'running') return 0;
    const buf = this.puskurit.get(lista[(R() * lista.length) | 0]), q = x === null ? null : this._paikka(x, z);
    const p = { ...(q || this._paikka(this.korva.x, this.korva.z)), g: 0.3 * clamp(0.6 + (o.voima ?? 0.3), 0.6, 1.3), fc: 1500, fc0: 1500, viive: 0, peitto: 0, kaukaisuus: 1 };
    const katko = o.laukauksia ? o.laukauksia * 0.092 + 0.02 : undefined;
    const ok = this._aani(buf, p, { avain: 'jarea_tykki', bussi: 'ase', gain: p.g * dB(1), nopeus: 0.8, viive: 0, heij: 0.1, kaiku: 0.7, prio: 4, katko });
    // the long rolling answer of the whole town
    const k2 = AANET.jyly_kauko.kerrokset[0].t.filter((n) => this.puskurit.has(n));
    this._subIsku(0.55, (katko || 1) * 0.8, 0.02);           // the gun's pounding felt in the chest (käyttäjä 17.12.: louder)
    if (k2.length) this._aani(this.puskurit.get(k2[(R() * k2.length) | 0]), { ...p, fc: 400 }, { avain: '_tykkijyly', bussi: 'ase', gain: p.g * dB(-5), nopeus: 1.1, viive: (katko || 1) * 0.6, heij: 0, kaiku: 0.8, prio: 2 });
    return ok ? 1 : 0;
  }
  /** One 30 mm shell bursting: a sharp crack and spray, the walls nearby answering; cheap, there are dozens. */
  _tykki30(x, z, pinta, taloPinta = 'betoni') {
    const p = this._paikka(x, z), nyt = this.ctx.currentTime;
    if (p.g < 0.004) return;
    // a wall answers sharp and hard (higher crack, the wall's own material, glass, slabs); open ground thuds deeper and
    // throws its own surface: dirt and turf, gravel, asphalt chips; water just splashes
    const talo = pinta === 'talo', vesi = pinta === 'vesi', pehmea = pinta === 'nurmi' || pinta === 'sora';
    this._aani(this.puskurit.get('_pamaus_' + ((R() * 4) | 0)), p, { avain: '_t30', bussi: 'rajahdys', gain: p.g * dB(talo ? -6 : pehmea ? -9 : -7), nopeus: talo ? vali(0.75, 0.95) : pehmea ? vali(0.45, 0.6) : vali(0.55, 0.75), viive: 0, heij: talo ? 1 : 0.8, kaiku: 0.4, prio: 3 });
    if (vesi) { this.soita('vesi', x, z, { voima: 0.6, nopeus: 1.3, p }); this._aktiivisuus(x, z, 0.5); return; }
    this.soita('rajahdys_pieni', x, z, { voima: talo ? 0.65 : 0.75, nopeus: talo ? vali(1.35, 1.55) : vali(1.1, 1.3), pinta, p });
    if (talo) {
      this.soita(taloPinta === 'puu' ? 'puu_isku' : 'seina_' + ({ tiili: 'tiili', pelti: 'pelti' }[taloPinta] || 'betoni'), x, z, { voima: 0.95, viive: 0.04 });   // wooden sheds splinter
      if (R() < 0.3) this.soita('lasi', x, z, { voima: 0.7, viive: 0.03 + R() * 0.08 });
      if (R() < 0.25) this.soita('betoni_pala', x, z, { voima: 0.8, viive: 0.25 + R() * 0.3 });
    } else if (R() < 0.6) this.soita({ nurmi: 'pinta_nurmi', sora: 'pinta_sora' }[pinta] || 'pinta_asfaltti', x, z, { voima: 0.85, viive: 0.1 });
    if (nyt - (this._t30Kaiku ?? -9) > 0.8) { this._t30Kaiku = nyt; this._valikaiku('tykki', x, z, true); }   // once per burst
    if (p.deff < 120 && nyt - (this._t30Isku ?? -9) > 0.25) { this._t30Isku = nyt; this._subIsku(0.35 * (1 - p.deff / 120) + 0.1, 0.25, p.viive); }
    this._aktiivisuus(x, z, 0.5);
  }
  /** The operator's room in the drone view: no music, the town far away, the aircraft's hum and radio hiss. */
  _paivitaUav() {
    const uav = document.body.classList.contains('droonissa'), t = this.ctx.currentTime;
    if (uav !== !!this._uav) { this._uav = uav; this._sovellaTasot(); }
    if (!uav && !this._kohinaBed) return;
    if (!this._kohinaBed) {
      const ctx = this.ctx, s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain();
      s.buffer = this._kohina(); s.loop = true; bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.6; hp.type = 'highpass'; hp.frequency.value = 500;
      g.gain.value = 0; am.gain.value = 1;
      s.connect(bp); bp.connect(hp); hp.connect(am); am.connect(g); g.connect(this.bussit.ui); s.start();
      this._kohinaBed = { s, g, am };
    }
    const B = this._kohinaBed;
    B.g.gain.setTargetAtTime(uav ? dB(-36) : 0, t, uav ? 0.6 : 0.3);
    B.am.gain.setTargetAtTime(0.65 + 0.35 * R(), t, 0.08);                       // the hiss breathes
    if (uav && R() < 0.06) this._squelch();
    if (!uav && B.g.gain.value < 0.0005) { B.s.stop(); for (const n of [B.s, B.g, B.am]) n.disconnect(); this._kohinaBed = null; }
  }
  /** The operator's console: two rising beeps when a target locks (three on a person), one low one when it lets go. */
  _uavLukko(o) {
    if (this.ctx.state !== 'running') return 0;
    const paalla = o.paalla !== false, f = paalla ? [1180, 1580, 1580] : [760], n = paalla ? (o.mies ? 3 : 2) : 1;
    for (let i = 0; i < n; i++) this._piippaus(f[i], 0.055, i * 0.085, dB(paalla ? -27 : -30));
    return 1;
  }
  _piippaus(taaj, kesto, viive, taso) {
    const ctx = this.ctx, t = ctx.currentTime + viive, os = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    os.type = 'square'; os.frequency.value = taaj; bp.type = 'bandpass'; bp.frequency.value = taaj; bp.Q.value = 3;   // a small console speaker
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(taso, t + 0.004); g.gain.setValueAtTime(taso, t + kesto); g.gain.linearRampToValueAtTime(0, t + kesto + 0.012);
    os.connect(bp); bp.connect(g); g.connect(this.bussit.ui); os.start(t); os.stop(t + kesto + 0.03);
    os.onended = () => { for (const q of [os, bp, g]) q.disconnect(); };
  }
  /** A Hellfire leaves the drone (UAV view only; elsewhere the caller falls back to ohjus_laukaisu at the target): the
   *  operator hears a release tone, a key-up, and the motor far up and away; then nothing until the impact (o.lento s). */
  _hellfire(o) {
    if (!document.body.classList.contains('droonissa') || this.ctx.state !== 'running') return 0;
    this._piippaus(980, 0.16, 0, dB(-28));
    if (o.laser) this._piippaus(1980, 0.04, 0.22, dB(-33));            // laser designation confirmed
    this._squelch();
    this.soita('ohjus_laukaisu', null, null, { voima: 0.22, nopeus: 0.8, viive: 0.12 });
    return 1;
  }
  /** A radio key-up: a click and a burst of hiss, now and then. */
  _squelch() {
    const ctx = this.ctx, t = ctx.currentTime + R() * 0.15, s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), kesto = vali(0.08, 0.35);
    s.buffer = this._kohina(); bp.type = 'bandpass'; bp.frequency.value = vali(1500, 2800); bp.Q.value = 1.2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(dB(-30), t + 0.004); g.gain.setValueAtTime(dB(-34), t + kesto); g.gain.linearRampToValueAtTime(0, t + kesto + 0.03);
    s.connect(bp); bp.connect(g); g.connect(this.bussit.ui); s.start(t, R() * 0.5); s.stop(t + kesto + 0.05);
    s.onended = () => { for (const n of [s, bp, g]) n.disconnect(); };
  }
  /** The drone overhead hums while someone keeps calling it (o.kesto seconds per call, default 3). */
  _drooni(x, z, o) {
    this._droonit = { x, z, voima: o.voima ?? 1, loppu: o.lopeta ? 0 : o.silmukka ? Infinity : this._peliAika() + (o.kesto ?? 3) };
    this._paivitaDrooni();
    return 1;
  }
  _paivitaDrooni() {
    const d = this._droonit;
    if (!d || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, paalla = d.loppu > this._peliAika();
    const h = this._tausta('drooni_hurina');
    if (!h) return;
    const lahella = d.x === null ? 0.6 : 1 / (1 + Math.hypot(d.x - this.korva.x, d.z - this.korva.z) / 250);
    const taso = this._uav ? dB(-21) : dB(-17) * d.voima * (0.35 + 0.65 * lahella);
    h.g.gain.setTargetAtTime(paalla ? taso * (0.85 + 0.15 * Math.sin(t * 0.7)) : 0, t, paalla ? 0.8 : 1.5);
    h.s.playbackRate.setTargetAtTime(this._r * (1 + 0.03 * Math.sin(t * 0.45)), t, 0.5);    // the slow doppler of the circle
    if (!paalla && t > (h.sammuu ??= t + 6)) { h.s.stop(); h.s.disconnect(); h.g.disconnect(); delete this.taustat.drooni_hurina; this._droonit = null; }
    else if (paalla) h.sammuu = undefined;
  }

  /** Supersonic crack: the bow shock reaches the ear before the muzzle report when a round passes close by. */
  _luoti(v, sx, sz, tx, tz) {
    const e = this.korva, nyt = this.ctx.currentTime;
    if (e.E > 250 || nyt - this._pamausAika < 0.08) return;
    const dx = tx - sx, dz = tz - sz, L0 = Math.hypot(dx, dz);
    if (L0 < 1) return;
    const ux = dx / L0, uz = dz / L0, L = L0 * 1.35;
    const s = clamp((e.x - sx) * ux + (e.z - sz) * uz, 0, L);
    if (s < 18) return;                                   // next to the muzzle the report masks it
    const qx = sx + ux * s, qz = sz + uz * s, d = Math.hypot(e.x - qx, e.z - qz);
    const raja = 12 + e.h * 0.05;
    if (d > raja) return;
    this._pamausAika = nyt;
    const g = dB(-5) * (1 - 0.7 * d / raja) * e.makeup * clamp(70 / (e.h + 14), 0.35, 1);
    const p = { x: qx, z: qz, dg: d, deff: d, g: 1, fc: 16000, pan: clamp(((qx - e.x) * Math.cos(e.kierto) - (qz - e.z) * Math.sin(e.kierto)) / 25, -0.8, 0.8), peitto: 0, viive: 0, kaukaisuus: 0 };
    const viive = s / v + d / C;
    this._aani(this.puskurit.get('_pamaus_' + ((R() * 4) | 0)), p, { avain: '_pamaus', bussi: 'ase', gain: g, nopeus: 0.92 + R() * 0.16, viive, heij: 1, kaiku: 0.25, prio: 3 });
    this.soita('luoti_snap', qx, qz, { p, viive, voima: g });
  }

  /** Explosion. k = size (RAJAHTEET.voima), pinta = surface, laji = explosive (efektit.rajahdys). */
  rajahdys(x, z, k, pinta = 'nurmi', laji = null, taloPinta = 'betoni', luonne = null) {
    if (laji === 'tykki30') return this._tykki30(x, z, pinta, taloPinta);
    let avain = k < 0.6 ? 'rajahdys_pieni' : k < 1.4 ? 'rajahdys' : 'rajahdys_iso';
    if (laji === 'romu') avain = 'auto_rajahdys';
    if (pinta === 'vesi') avain = 'vesi';
    this._aktiivisuus(x, z, 1 + k * 2);
    // a rocket barrage far away is one baked series of impacts; the single blasts would only pile up
    if (laji === 'raketti' && this._paikka(x, z).deff > 320 && this.puskurit.has('v2/grad_iskusarja_kauko_1')) { this.soita('grad_isku', x, z); return; }
    const p = this._paikka(x, z);
    // flash first, boom later: blasts keep their real travel delay further than other sounds
    const myohassa = { ...p, viive: Math.min(2.4, p.dg / C) };
    // the blast's character (efektit 4): a fiery one swells into a long fuel woomph, a dirty one is a duller thump under a
    // shower of earth, a sooty black one a shade lower; the ordinary one stays the hard crack
    const tulinen = luonne?.tuli > 1.2, likainen = luonne?.poly > 1.2, sav = (tulinen ? 0.93 : likainen ? 0.96 : 1) * (luonne?.musta ? 0.95 : 1);
    this.soita(avain, x, z, { voima: (0.75 + k * 0.25) * (likainen ? 0.9 : 1), nopeus: (k > 1.5 ? 0.9 : k < 0.5 ? 1.08 : 1) * sav, pinta, k, p: myohassa });
    if (tulinen && k >= 0.4) {
      this.soita('auto_tankki', x, z, { voima: clamp(0.4 + 0.3 * k, 0.5, 1), nopeus: vali(0.78, 0.9), viive: 0.04, p: myohassa });
      this.soita('palo_leimahdus', x, z, { voima: clamp(0.5 + 0.3 * k, 0.6, 1.2), nopeus: vali(0.75, 0.88), viive: 0.12, p: myohassa });
    }
    if (likainen && k >= 0.4 && p.deff < 220) this.soita({ nurmi: 'pinta_nurmi', sora: 'pinta_sora' }[pinta] || 'pinta_asfaltti', x, z, { voima: clamp(0.7 + 0.4 * k, 0.8, 1.4), nopeus: 0.85, viive: 0.35, p: myohassa });
    if (laji === 'romu') this.soita('auto_tankki', x, z, { voima: 0.8 });
    if ((laji === 'sinko' || laji === 'tykki') && this.peli && this.peli.vaunut.some((v) => Math.hypot(v.x - x, v.z - z) < 3.5)) this.soita('sinko_osuma', x, z);
    if (p.deff < 140) this._duck(clamp(k * 7, 2, 10) * (1 - p.deff / 140), 1 + k);
    if (k >= 0.6 && p.deff < 170) this._subIsku(clamp(k * (1 - p.deff / 170) + 0.1, 0.2, 1.3), 0.35 + 0.4 * k, p.viive);
    else if (p.dg < 18) this._subIsku(0.35, 0.3, p.viive);
    if (k >= 0.6 && p.deff < 260) {                        // the middle distance: it keeps coming down after the bang
      if (R() < 0.8) this.soita('romusade', x, z, { voima: clamp(0.55 + k * 0.4, 0.7, 1.4), viive: vali(0.45, 0.9) });
      if (p.dg >= 38 && R() < 0.55) this.soita('sirpaleet', x, z, { voima: 0.8, viive: 0.05 });
      if (R() < 0.35) this.soita('romu', x + vali(-8, 8), z + vali(-8, 8), { voima: 0.8, viive: vali(0.8, 1.6) });
      if (pinta === 'talo' && R() < 0.65) this.soita('betoni_rusahdus', x, z, { voima: clamp(0.6 + k * 0.3, 0.7, 1.2), viive: 0.06 });
      else if (R() < 0.5 && this._taloLahella(x, z, 18)) {
        this.soita('lasi', x, z, { viive: vali(0.1, 0.35) });
        this.soita('lasi_kilina', x + vali(-5, 5), z + vali(-5, 5), { viive: vali(0.7, 1.5) });
      }
    }
    if (k >= 0.9 && p.deff > 220) this.soita('jyly_kauko', x, z, { voima: clamp(k * 0.8, 0.8, 1.5), viive: 0.12, p: myohassa });
    // what the blast throws: the surface rains back down a moment later, walls shed their material (suunnitelma B 3.7)
    if (p.deff < 170) {
      const sade = { asfaltti: 'pinta_asfaltti', kiveys: 'pinta_asfaltti', nurmi: 'pinta_nurmi', sora: 'pinta_sora' }[pinta]
        || (pinta === 'talo' ? (taloPinta === 'puu' ? 'puu_isku' : 'seina_' + ({ tiili: 'tiili', pelti: 'pelti' }[taloPinta] || 'betoni')) : null);
      if (sade) this.soita(sade, x, z, { voima: clamp(0.5 + k * 0.4, 0.5, 1.3), viive: 0.1 + R() * 0.2 });
      let lasia = false;
      if (pinta === 'talo' && R() < 0.6) { this.soita('lasi', x, z, { viive: 0.04 + R() * 0.12 }); lasia = true; }
      if (k >= 0.95 && R() < 0.5 && this._taloLahella(x, z, 22)) { this.soita('lasi_paineaalto', x, z, { viive: 0.08 + R() * 0.15 }); lasia = true; }
      if (lasia && p.deff < 110 && R() < 0.6) this.soita('lasi_kilina', x + (R() - 0.5) * 8, z + (R() - 0.5) * 8, { viive: 0.8 + R() * 0.8 });
    }
    // the blast wave reaches the ear's own block: old panes and balcony rails buzz; fragments whizz past when close
    if (k >= 0.6 && p.dg < 220 && this._solu && this._solu.suljettu > 0.2 && R() < 0.7)
      this.soita('ikkunat_helisee', this.korva.x + (R() - 0.5) * 30, this.korva.z + (R() - 0.5) * 30, { voima: clamp(k * (1 - p.dg / 220), 0.3, 1), viive: p.viive + 0.03 });
    if (p.dg < 38 && k >= 0.4) this.soita('sirpaleet', this.korva.x + (x - this.korva.x) * 0.3, this.korva.z + (z - this.korva.z) * 0.3, { viive: p.viive * 0.6 });
    // somewhere a dog loses its mind
    if (k >= 0.6 && R() < 0.22) { const a = R() * 6.283, d = 140 + R() * 140; this.soita('koira', this.korva.x + Math.cos(a) * d, this.korva.z + Math.sin(a) * d, { viive: 1.5 + R() * 3 }); }
    // parked cars that survived the blast start howling (the gritty sound of a bombed suburb)
    if (!window.PELTOSAARI?.elava && this.tuho && AANET.autohalytin && this.peli && this.halytykset.length < 4) {
      const ehdokkaat = [];
      this.tuho._esineetLahella(x, z, 30 + k * 18, (e) => { if (e.laji === 'auto' && e.tila === 0 && !this.halytykset.some((h) => h.e === e)) ehdokkaat.push(e); });
      for (const e of ehdokkaat.sort(() => R() - 0.5).slice(0, R() < 0.5 ? 1 : 2))
        this.halytykset.push({ e, loppu: this.peli.aika + 25 + R() * 35, nopeus: 0.94 + R() * 0.12 });
    }
    const om = k >= 0.6 ? this._omatLahella(x, z, 8 + 10 * k) : 0;   // own men within 14 m (k 0.6) .. 23 m (k 1.5); the camera does not count
    if (om > 0) this._korvat(clamp(0.3 + k * om, 0.3, 1.5), p.viive, om >= 0.5 && k >= 0.8);
  }

  osuma(x, y, z, talo) {
    if (Math.hypot(x - this.korva.x, z - this.korva.z) > 70 + this.korva.h * 0.3) return;
    let pinta = 'talo';
    if (!talo && this.peli && this.peli.vaunut.some((v) => v.tila !== 'kuollut' && Math.hypot(v.x - x, v.z - z) < 3)) { this.soita('vaunu_kipinat', x, z); return; }
    if (!talo) {
      if (y > 0.5) return;                                   // a miss into the air
      pinta = this.kartta ? this.kartta.pinta(x, z) : 'nurmi';
      if (this.tuho) this.tuho._esineetLahella(x, z, 2, (e) => { if (e.laji === 'auto') pinta = 'metalli'; });
    }
    this.soita('osuma', x, z, { voima: talo ? 1 : 0.7, pinta });
  }
  /** Incoming mortar bomb: a short tearing rush of air (not a film whistle). */
  vihellys(x, z) { if (!this.soita('heitin_tulo', x, z)) this.soita('vihellys', x, z); }
  /** Smoke: a grenade pops and hisses (the loop follows the smoke source); a support curtain bursts overhead. */
  savu(x, z) { this.soita(this._peliAika() - (this._savuverhoAika ?? -99) < 14 ? 'savu_ilmaraja' : 'savu', x, z); }
  romahdus(x, z, korkeus = 16) {
    // inside a collapse that is already sounding (a tower sitting down, falling segments of a toppling one, the second
    // phase of the same building): the later calls are impacts within it, not a whole new building giving way
    const jo = this._sortumaKaynnissa(x, z);
    if (jo === 'istahdus') return;
    if (jo) { this._tomahdus(x, z, clamp((korkeus - 8) / 18, 0.15, 1)); return; }
    this._merkitseSortuma('romahdus', x, z, 45, 7);
    const koko = clamp(korkeus / 16, 0.75, 1.3), putoaa = Math.sqrt(2 * korkeus / 9.8);
    const hajonta = (r) => [x + vali(-r, r), z + vali(-r, r)];
    // 1) it gives way: a crack, steel groaning, concrete crunching
    this.soita('romahdus_murtuma', x, z);
    this.soita('rauta_vaanto', ...hajonta(6), { voima: koko });
    this.soita('betoni_rusahdus', x, z, { voima: koko, viive: 0.15 });
    this.soita('talo_raudoitus', ...hajonta(8), { voima: 1.3, viive: 0.1 });
    // 2) it comes down: the roar swells while the floors fall and dies once they have landed
    this.soita('romahdus', x, z, { voima: koko, nopeus: korkeus > 22 ? 0.88 : 1, viive: 0.2, verho: [0.2 + putoaa * 0.5, 0.25 + putoaa * 0.3, 0.7] });
    this.soita('romahdus_pohja', x, z, { voima: koko, viive: 0.3, verho: [0.4 + putoaa * 0.4, 0.3 + putoaa * 0.4, 1.0] });
    this.soita('betoni_rusahdus', ...hajonta(10), { voima: koko, viive: putoaa * 0.6 + 0.4 });
    this.soita('seina_betoni', ...hajonta(12), { voima: 1.4, viive: 0.6 + R() * 0.6 });
    this.soita('lasi', ...hajonta(10), { viive: 0.3 + R() * 0.8 });
    this.soita('jyrays_metalli', ...hajonta(10), { voima: 1.2, viive: 0.9 + R() * 0.8 });
    // 3) it lands (the thump in the ground comes with it, see below), 4) the pile settles
    this.soita('romahdus_isku', x, z, { voima: koko, viive: putoaa + 0.3 });
    this.soita('romu', ...hajonta(14), { voima: 0.8, viive: putoaa + 0.5 + R() });
    this.soita('romahdus_jalki', x, z, { voima: koko, viive: putoaa + 0.8 });
    this.soita('rauta_vaanto', ...hajonta(10), { voima: 0.7, viive: putoaa + 1.7 });
    this.soita('seina_rapina', ...hajonta(10), { voima: 1.3, viive: putoaa + 3 + R() * 2 });
    this._aktiivisuus(x, z, 6);
    const p = this._paikka(x, z);
    if (p.deff < 220) this._duck(6 * (1 - p.deff / 220), 3);
    if (p.deff < 260) this._subIsku(clamp(0.8 * koko * (1 - p.deff / 260), 0.15, 0.9), 1.4, p.viive + putoaa + 0.3);
    if (this._elokuva && p.deff < 320) this._infra(clamp(1.2 * (1 - p.deff / 320), 0.25, 1), 4 + korkeus * 0.15);
    // slabs keep crashing down, windows of the neighbours blow out
    const kesto = 3.2 + korkeus * 0.06;
    for (let i = 0; i < 4; i++) this.soita('betoni_pala_iso', ...hajonta(10), { voima: 0.6, viive: 0.4 + R() * kesto });
    if (R() < 0.8) this.soita('lasi_paineaalto', x, z, { viive: 0.2 + R() * 0.5 });
    // survivors cough in the dust cloud
    if (p.deff < 120) for (let i = 0, n = 1 + ((R() * 2) | 0); i < n; i++) this.soita('yska', x + (R() - 0.5) * 30, z + (R() - 0.5) * 30, { viive: 3 + R() * 3 });
    if (this.aku) { this.aku.tyhjenna(); this._solu = null; }
  }
  /**
   * Tower collapses (sortuma.js): aani.sortuma(laji, x, z, o), each sound timed to what is seen.
   *  'istahdus'  the tower sits down: o {korkeus, ketju = 1.1 s of windows bursting roof to street, alku = 1.15 s to the
   *              drop, kesto = 3 s of the drop}. Call once at the start; a romahdus() call for it later is ignored.
   *  'kallistuu' it begins to lean: o {korkeus, noja = 2.2 s before it goes}; x, z = the hinge.
   *  'katkeaa'   a segment snaps off in the air (x, z under the break).
   *  'tomahdus'  a segment lands: o {massa 0..1 = its share of the tower}.
   *  'piippu'    a tall thin thing (chimney, mast) falls: o {korkeus, kesto = s until it hits, suunta [dx, dz]}.
   *  'autoketju' one car of a chain goes up (after the blast itself, which rajahdys() plays): o {i = its place in the chain}.
   */
  sortuma(laji, x, z, o = {}) {
    if (this.ctx.state !== 'running') return 0;
    const h = o.korkeus ?? 23, hajonta = (r) => [x + vali(-r, r), z + vali(-r, r)];
    if (laji === 'istahdus') {
      const ketju = o.ketju ?? 1.1, alku = o.alku ?? 1.15, kesto = o.kesto ?? 3, koko = clamp(h / 20, 0.8, 1.4), maahan = alku + kesto * 0.82;
      this._merkitseSortuma('istahdus', x, z, 50, alku + kesto + 3);
      // the anchors go: steel tears, and the windows burst from the roof down to the street
      this.soita('rauta_vaanto', ...hajonta(5), { voima: 1.2 * koko, verho: [0.05, alku + 0.4, 0.6] });
      this.soita('narina', x, z, { voima: 1.2 });
      const kerrokset = Math.max(3, Math.round((h - 3.5) / 2.85));
      for (let i = 0; i < kerrokset; i++) {
        const tt = i / kerrokset * ketju, [px, pz] = hajonta(9);
        this.soita(i % 2 ? 'lasi_kilina' : 'lasi', px, pz, { voima: 0.6 + 0.4 * (i / kerrokset), viive: tt + 0.02, nopeus: 0.9 + 0.25 * (i / kerrokset) });
      }
      if (R() < 0.8) this.soita('lasi_paineaalto', x, z, { viive: ketju * 0.6 });
      // the ground floor is crushed and the block comes down, faster and faster: the roar swells until it lands
      this.soita('betoni_rusahdus', x, z, { voima: 1.3 * koko, viive: alku - 0.05 });
      this.soita('romahdus', x, z, { voima: koko, nopeus: h > 22 ? 0.88 : 1, viive: alku, verho: [kesto * 0.7, kesto * 0.15, 0.8] });
      this.soita('romahdus_pohja', x, z, { voima: koko, viive: alku + 0.1, verho: [kesto * 0.75, kesto * 0.2, 1.1] });
      this.soita('seina_betoni', ...hajonta(10), { voima: 0.9, viive: alku + kesto * 0.35 });
      this.soita('jyrays_metalli', ...hajonta(10), { voima: 0.8, viive: alku + kesto * 0.5 });
      this.soita('betoni_rusahdus', ...hajonta(10), { voima: 0.6 * koko, viive: alku + kesto * 0.6 });
      // it lands: the thump in the ground, the dust surge rolling out along the streets, the pile settling
      this._myohemmin(maahan, () => this._tomahdus(x, z, 1.1, true));
      this._myohemmin(maahan, () => this._vyoryAani(x, z, 3.5));
      this.soita('romahdus_jalki', x, z, { voima: koko, viive: maahan + 0.9 });
      this.soita('seina_rapina', ...hajonta(10), { voima: 1.3, viive: maahan + 3 + R() * 2 });
      const p = this._paikka(x, z);
      if (this._elokuva && p.deff < 320) this._myohemmin(alku, () => this._infra(clamp(1.2 * (1 - p.deff / 320), 0.25, 1), 4 + h * 0.15));
      if (p.deff < 120) for (let i = 0; i < 2; i++) this.soita('yska', ...hajonta(30), { viive: maahan + 3 + R() * 3 });
      this._aktiivisuus(x, z, 6);
      return 1;
    }
    if (laji === 'kallistuu') {
      const noja = o.noja ?? 2.2, putoaa = 1.25 * Math.sqrt(2 * h / 9.8);
      this._merkitseSortuma('kallistuu', x, z, h + 45, noja + putoaa + 7);
      this.soita('rauta_vaanto', ...hajonta(5), { voima: 1.3, verho: [0.3, noja, 0.7] });
      this.soita('narina', x, z, { voima: 1.3, viive: 0.25 });
      this.soita('talo_raudoitus', ...hajonta(6), { voima: 1.3, viive: noja * 0.45 });
      this.soita('betoni_rusahdus', x, z, { voima: 1.2, viive: noja * 0.75 });        // the crushed edge it hinges on
      this.soita('romahdus_murtuma', x, z, { voima: 1.2, viive: noja });                // ...and it goes
      this._myohemmin(noja, () => this._humaus(x, z, h, putoaa));
      this._aktiivisuus(x, z, 4);
      return 1;
    }
    if (laji === 'katkeaa') {
      this.soita('betoni_rusahdus', x, z, { voima: 1.1, nopeus: vali(0.85, 1) });
      this.soita('rauta_vaanto', x, z, { voima: 0.8, verho: [0.02, 0.35, 0.3] });
      return 1;
    }
    if (laji === 'tomahdus') { this._tomahdus(x, z, clamp(o.massa ?? 0.5, 0.1, 1)); return 1; }
    if (laji === 'piippu') {
      const kesto = o.kesto ?? 1.4 * Math.sqrt(2 * h / 9.8), [dx, dz] = o.suunta || [0, 0];
      const lx = x + dx * h * 0.6, lz = z + dz * h * 0.6;
      this.soita('seina_tiili', x, z, { voima: 1.3 });
      this.soita('narina', x, z, { voima: 0.9, nopeus: 1.2 });
      this._humaus(x, z, h * 0.6, kesto, lx, lz);
      this.soita('seina_tiili', lx, lz, { voima: 1.4, viive: kesto });
      this.soita('romahdus_isku', lx, lz, { voima: 0.6, viive: kesto, nopeus: 1.15 });
      this.soita('betoni_pala', lx, lz, { voima: 1.2, viive: kesto + 0.15 });
      this.soita('romusade', lx, lz, { voima: 0.8, viive: kesto + 0.25 });
      for (const [d, k] of [[0.13, 0.75], [0.33, 0.95]]) {   // the top and middle that snapped off come down just after
        const qx = x + dx * h * k, qz = z + dz * h * k;
        this.soita('seina_tiili', qx, qz, { voima: 0.9, viive: kesto + d, nopeus: 1.1 });
        this.soita('betoni_pala', qx, qz, { voima: 0.9, viive: kesto + d + 0.05 });
      }
      const p = this._paikka(lx, lz);
      if (p.deff < 150) this._subIsku(0.45 * (1 - p.deff / 150) + 0.1, 0.5, p.viive + kesto);
      return 1;
    }
    if (laji === 'rengas') {                             // a burning car's tyre bursts: a sharp bang and a hiss
      const p = this._paikka(x, z);
      if (p.g < 0.004) return 0;
      // käyttäjä 17.12.: "liian terävä" -> a muffled thump (the bang slowed right down, low-passed) and the air rushing out
      this._aani(this.puskurit.get('_pamaus_' + ((R() * 4) | 0)), p, { avain: '_rengas', bussi: 'tuho', gain: p.g * dB(-1), nopeus: vali(0.2, 0.26), fc: Math.min(p.fc, 650), viive: 0, heij: 0.6, kaiku: 0.4, prio: 2 });
      this.soita('palo_leimahdus', x, z, { voima: 0.5, nopeus: vali(0.7, 0.8), fc: 1400, viive: 0.03 });
      this._suhaus(p, vali(0.8, 1.3), dB(-17), [250, 1600]);
      return 1;
    }
    if (laji === 'kaasu') {                              // the gas bottle cabinet: a huge whoomph, bottles whistling away
      this.soita('auto_tankki', x, z, { voima: 1.2, nopeus: 0.75 });
      this.soita('palo_leimahdus', x, z, { voima: 1.4, nopeus: 0.85, viive: 0.08 });
      const p = this._paikka(x, z);
      if (p.deff < 200) this._subIsku(0.9 * (1 - p.deff / 200) + 0.15, 1.1, p.viive);
      for (let i = 0; i < 3; i++) {
        const a = R() * 6.283, d = vali(15, 45);
        this._myohemmin(vali(0.1, 0.7), () => this._viuhahdus(x + Math.cos(a) * d, z + Math.sin(a) * d, vali(0.6, 1.1), true));
      }
      this.soita('romu', x, z, { voima: 1, viive: vali(1, 1.8) });
      return 1;
    }
    if (laji === 'autoketju') {
      const i = o.i ?? 0;
      this.soita('jyrays_metalli', x, z, { voima: 1, viive: 0.15 });
      this.soita('lasi', x, z, { voima: 0.35, fc: 3500, viive: 0.1 + R() * 0.2 });
      if (i % 2 === 0) this.soita('romu', x, z, { voima: 0.8, viive: 0.5 + R() * 0.5 });
      return 1;
    }
    return 0;
  }
  _merkitseSortuma(laji, x, z, r, kesto) {
    const nyt = this._peliAika();
    (this._sortumat ||= []).push({ laji, x, z, r, loppu: nyt + kesto });
    this._sortumat = this._sortumat.filter((q) => q.loppu > nyt);
  }
  _sortumaKaynnissa(x, z) {
    const nyt = this._peliAika();
    for (const q of this._sortumat || []) if (q.loppu > nyt && Math.hypot(q.x - x, q.z - z) < q.r) return q.laji;
    return null;
  }
  /** A heavy piece lands (a falling segment, a tower that has sat down): the thump, concrete, rubble, the ground shakes. */
  _tomahdus(x, z, massa, tausta = false) {
    const hajonta = (r) => [x + vali(-r, r), z + vali(-r, r)], p = this._paikka(x, z);
    this.soita('romahdus_isku', x, z, { voima: 0.7 + 0.5 * massa, nopeus: clamp(1.05 - 0.15 * massa, 0.82, 1.05) });
    this.soita('betoni_rusahdus', ...hajonta(6), { voima: 0.9 + 0.3 * massa, viive: 0.05 });
    this.soita('romusade', ...hajonta(8), { voima: 0.8 + 0.4 * massa, viive: 0.3 });
    for (let i = 0, n = 1 + Math.round(massa * 2); i < n; i++) this.soita('betoni_pala_iso', ...hajonta(10), { voima: 0.6, viive: 0.2 + R() * 1.4 });
    if (!tausta && massa > 0.3 && R() < 0.6) this.soita('romahdus_jalki', x, z, { voima: 0.8, viive: 0.8 });
    if (p.deff < 220) this._duck((4 + 4 * massa) * (1 - p.deff / 220), 2);
    if (p.deff < 260) this._subIsku(clamp((0.35 + 0.65 * massa) * (1 - p.deff / 260) + 0.1, 0.15, 1), 0.9 + 0.8 * massa, p.viive);
    if (this._solu && this._solu.suljettu > 0.15 && p.dg < 200) this.soita('ikkunat_helisee', this.korva.x + vali(-15, 15), this.korva.z + vali(-15, 15), { voima: 0.4 + 0.6 * massa, viive: p.viive + 0.05 });
    const om = this._omatLahella(x, z, 20);
    if (om > 0) this._korvat(0.5 + 0.6 * massa * om, p.viive, om >= 0.5 && massa > 0.5);
    this._aktiivisuus(x, z, 2 + 3 * massa);
    if (this.aku) { this.aku.tyhjenna(); this._solu = null; }
  }
  _kohina() {
    if (!this._kohinaPuskuri) {
      this._kohinaPuskuri = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const k = this._kohinaPuskuri.getChannelData(0);
      for (let i = 0; i < k.length; i++) k[i] = R() * 2 - 1;
    }
    return this._kohinaPuskuri;
  }
  /** Air escaping: bright hiss dying away (a burst tyre). */
  _suhaus(p, kesto, taso, alue = null) {
    const ctx = this.ctx, t = ctx.currentTime + 0.03 + p.viive / this._r, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = this._kohina(); s.loop = true; hp.type = alue ? 'bandpass' : 'highpass'; hp.frequency.value = alue ? Math.sqrt(alue[0] * alue[1]) : 2500;
    if (alue) hp.Q.value = Math.sqrt(alue[0] * alue[1]) / (alue[1] - alue[0]);
    g.gain.setValueAtTime(taso * Math.max(p.g, 0.02), t); g.gain.setTargetAtTime(0, t + 0.05, kesto / 3);
    pan.pan.value = p.pan;
    s.connect(hp); hp.connect(g); g.connect(pan); pan.connect(this.bussit.tuho); s.start(t, R()); s.stop(t + kesto + 0.3);
    s.onended = () => { for (const n of [s, hp, g, pan]) n.disconnect(); };
  }
  /** A huge mass falling through the air: a low rush that swells and drops in pitch until it hits (x1, z1 = where). */
  _humaus(x, z, h, kesto, x1 = null, z1 = null) {
    const ctx = this.ctx, t = ctx.currentTime + 0.02, T = Math.max(0.6, kesto / this._r), p = this._paikka(x, z), p1 = x1 === null ? p : this._paikka(x1, z1);
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), k = ctx.createGain();
    s.buffer = this._kohina(); s.loop = true; s.playbackRate.value = 0.5;
    lp.type = 'lowpass'; lp.Q.value = 0.9; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(900, t + T * 0.8); lp.frequency.exponentialRampToValueAtTime(380, t + T);
    bp.type = 'highpass'; bp.frequency.value = 45;
    const taso = dB(-11) * clamp(h / 25, 0.5, 1.3) * Math.max(p.g, 0.06);
    g.gain.setValueAtTime(taso * 0.02, t); g.gain.exponentialRampToValueAtTime(taso, t + T * 0.95); g.gain.linearRampToValueAtTime(0, t + T + 0.08);
    pan.pan.setValueAtTime(p.pan, t); pan.pan.linearRampToValueAtTime(p1.pan, t + T);
    k.gain.value = 0.3;
    s.connect(lp); lp.connect(bp); bp.connect(g); g.connect(pan); pan.connect(this.bussit.tuho); g.connect(k); k.connect(this.kaiut.kauko);
    s.start(t, R()); s.stop(t + T + 0.15);
    s.onended = () => { for (const n of [s, lp, bp, g, pan, k]) n.disconnect(); };
  }
  /** The dust surge rolling out from the base of a collapse: a dull roar that sweeps past the ear and dies away. */
  _vyoryAani(x, z, kesto) {
    const ctx = this.ctx, t = ctx.currentTime + 0.05, T = kesto / this._r, p = this._paikka(x, z);
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = this._kohina(); s.loop = true; s.playbackRate.value = 0.35;
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(160, t + T);
    const taso = dB(-15) * Math.max(p.g, 0.05) * (p.dg < 90 ? 1.4 : 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(taso, t + 0.35); g.gain.setTargetAtTime(0, t + 0.6, T / 3);
    pan.pan.setValueAtTime(p.pan, t); pan.pan.linearRampToValueAtTime(p.pan * 0.3, t + T);       // it comes towards us and spreads
    s.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.bussit.tuho);
    s.start(t, R()); s.stop(t + T + 0.3);
    s.onended = () => { for (const n of [s, lp, g, pan]) n.disconnect(); };
  }
  /** Lightning d metres away (taivas.js): the thunder arrives at the speed of sound; near = a ripping crack first. */
  ukkonen(d = 600) { this._myohemmin(d / C, () => this._jyrahdys(d)); }
  _jyrahdys(d) {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    if (!this._ukkoset) this._ukkoset = [0, 1, 2].map(() => this._ukkosPuskuri());
    const t = ctx.currentTime + 0.02, lahella = clamp((650 - d) / 400, 0, 1), suunta = (R() - 0.5) * 1.2;
    const soita = (buf, viive, taso, f0, f1, kesto, nopeus, kaiku) => {
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), k = ctx.createGain();
      s.buffer = buf; s.playbackRate.value = nopeus * this._r;
      lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.setValueAtTime(f0, t + viive); lp.frequency.exponentialRampToValueAtTime(f1, t + viive + kesto);
      g.gain.value = taso; p.pan.value = suunta; k.gain.value = kaiku;
      s.connect(lp); lp.connect(g); g.connect(p); p.connect(this.bussit.ymparisto); g.connect(k); k.connect(this.kaiut.kauko);
      s.start(t + viive);
      s.onended = () => { for (const n of [s, lp, g, p, k]) n.disconnect(); };
    };
    const buf = this._ukkoset[(R() * 3) | 0], etaisyys = dB(-5) / (1 + Math.pow(d / 500, 1.5));
    if (lahella > 0) soita(this._ukkoset.rasahdys || (this._ukkoset.rasahdys = this._rasahdysPuskuri()), 0, dB(-6) * lahella, 9000, 1500, 0.8, vali(0.9, 1.1), 0.6);
    soita(buf, lahella > 0 ? 0.12 : 0, etaisyys, clamp(1400 - d, 220, 900), 110, 6, vali(0.85, 1.1), 0.5);
    soita(this._ukkoset[(R() * 3) | 0], vali(1.1, 2.2), etaisyys * 0.5, 380, 90, 6, vali(0.7, 0.85), 0.8);   // rolling on between the blocks
  }
  /** 7 s of rumble: low noise in uneven lumps that die away. */
  _ukkosPuskuri() {
    const sr = this.ctx.sampleRate, b = this.ctx.createBuffer(1, sr * 7, sr), d = b.getChannelData(0);
    const kumpareet = Array.from({ length: 9 }, (_, i) => ({ t: i ? vali(0.2, 4.5) : 0.03, g: i ? vali(0.25, 0.85) : 1, tau: vali(0.25, 0.9) }));
    let y = 0, z = 0, huippu = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      y = (y + 0.04 * (R() * 2 - 1)) / 1.02; z += 0.25 * (y - z);
      let v = 0;
      for (const k of kumpareet) if (t > k.t) v += k.g * Math.min(1, (t - k.t) / 0.05) * Math.exp(-(t - k.t) / k.tau);
      d[i] = z * v * Math.min(1, (7 - t) / 1.5);
      huippu = Math.max(huippu, Math.abs(d[i]));
    }
    for (let i = 0; i < d.length; i++) d[i] *= 0.9 / (huippu || 1);
    return b;
  }
  /** The near strike: a cloth-tearing run of sharp snaps. */
  _rasahdysPuskuri() {
    const sr = this.ctx.sampleRate, b = this.ctx.createBuffer(1, Math.floor(sr * 0.9), sr), d = b.getChannelData(0);
    for (let n = 0, t = 0; n < 26 && t < 0.55; n++, t += vali(0.004, 0.035)) {
      const i0 = Math.floor(t * sr), g = vali(0.25, 0.9) * Math.exp(-t / 0.3), tau = vali(0.002, 0.018) * sr;
      for (let i = 0; i0 + i < d.length && i < tau * 7; i++) d[i0 + i] += g * (R() * 2 - 1) * Math.exp(-i / tau);
    }
    for (let i = 0; i < d.length; i++) d[i] = clamp(d[i], -0.95, 0.95);
    return b;
  }
  /** Emergency vehicles and the helicopter (aani_ajoneuvot.js): call every frame while they are around. */
  ajoneuvo(olio, avain) { (this._ajot || (this._ajot = new Ajoneuvoaanet(this))).nahty(olio, avain ?? olio); }
  kopteri(x, z) { const o = (this._kopteri ||= { tyyppi: 'kopteri' }); o.x = x; o.z = z; this.ajoneuvo(o, 'kopteri'); }   // called every frame: no new object
  /** A neon sign shorts out (neonit.js): spitting sparks over a stuttering mains buzz. */
  neon(x, z, voima = 0.7) {
    if (this.ctx.state !== 'running' || this.ctx.currentTime - (this._viimNeon ?? -9) < 0.25) return;
    this._viimNeon = this.ctx.currentTime;
    if (!this._neonit) this._neonit = [0, 1, 2].map(() => this._neonPuskuri());
    const p = this._paikka(x, z);
    this._aani(this._neonit[(R() * 3) | 0], p, { avain: '_neon', bussi: 'tuho', gain: p.g * dB(-8) * (0.5 + 0.5 * voima), nopeus: vali(0.9, 1.15), viive: 0, heij: 0.6, kaiku: 0.25, prio: 2 });
  }
  _neonPuskuri() {
    const sr = this.ctx.sampleRate, b = this.ctx.createBuffer(1, Math.floor(sr * 1.3), sr), d = b.getChannelData(0);
    let paalla = 1, vaihto = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      if (i >= vaihto) { paalla = R() < 0.6 ? 1 : 0; vaihto = i + sr * vali(0.015, 0.11); }
      const saha = ((t * 100) % 1) * 2 - 1;
      d[i] = paalla * Math.tanh(saha * 3 + 0.6 * (R() * 2 - 1)) * 0.22 * Math.exp(-t / 0.55);
    }
    for (let n = 0; n < 22; n++) {                      // sparks
      const i0 = Math.floor(Math.pow(R(), 1.7) * (d.length - 900)), g = vali(0.3, 0.9) * (1 - i0 / d.length), tau = vali(0.0006, 0.004) * sr;
      for (let i = 0; i < tau * 6; i++) d[i0 + i] = clamp(d[i0 + i] + g * (R() * 2 - 1) * Math.exp(-i / tau), -0.95, 0.95);
    }
    return b;
  }
  /** A tank is knocked out: the hull blast and turret clang, later the ammunition cooks off once or twice. */
  vaunuTuhoutuu(x, z) {
    this.soita('vaunu_tuho', x, z);
    const n = (R() * 3) | 0;
    for (let i = 0; i < n; i++) this._myohemmin(5 + R() * 20, () => this.soita('vaunu_kypsyy', x, z));
  }
  /** A parked car catches fire: the fuel tank's whoomph. */
  autoSyttyy(x, z) {
    this.soita('auto_tankki', x, z, { voima: 0.7, viive: 0.3 + R() * 0.6 });
    // the fire autopalo.js just lit here is a car's: it gets the low, dull car-fire sound (_paivitaSilmukat, the pops)
    if (this.ef) for (const o of this.ef.lahteet) if (o.laji === 'palo' && !o.poistettu && Math.abs(o.x - x) < 2.5 && Math.abs(o.z - z) < 2.5) o.auto = true;
  }
  _taloLahella(x, z, r) {
    if (!this.kartta) return false;
    for (const t of this.kartta.taloLista) { const b = t.bbox; if (!t.romahtanut && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true; }
    return false;
  }
  /**
   * The blow in the chest: a fast punch through a soft clipper (small speakers get its harmonics) and a long low tail,
   * arriving with the blast wave (viive).
   */
  _subIsku(voima, kesto = 0.45, viive = 0) {
    const ctx = this.ctx, t = ctx.currentTime + 0.005 + viive / this._r;
    if (!this._leikkuri) this._leikkuri = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(2.6 * (i / 128 - 1)) / Math.tanh(2.6));
    const o1 = ctx.createOscillator(), e1 = ctx.createGain(), ws = ctx.createWaveShaper(), g1 = ctx.createGain();
    o1.frequency.setValueAtTime(125, t); o1.frequency.exponentialRampToValueAtTime(36, t + 0.12);
    e1.gain.setValueAtTime(0, t); e1.gain.linearRampToValueAtTime(1.2, t + 0.004); e1.gain.setTargetAtTime(0, t + 0.03, 0.06);
    ws.curve = this._leikkuri; g1.gain.value = dB(-18) * Math.min(1.2, voima);
    o1.connect(e1); e1.connect(ws); ws.connect(g1); g1.connect(this.bussit.rajahdys);
    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.frequency.setValueAtTime(48, t); o2.frequency.exponentialRampToValueAtTime(24, t + kesto);
    g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(dB(-18) * voima, t + 0.03); g2.gain.setTargetAtTime(0, t + 0.08, kesto / 2.6);
    o2.connect(g2); g2.connect(this.bussit.rajahdys);
    o1.start(t); o1.stop(t + 0.6); o2.start(t); o2.stop(t + kesto * 2.5);
    o1.onended = () => { for (const n of [o1, e1, ws, g1]) n.disconnect(); };
    o2.onended = () => { o2.disconnect(); g2.disconnect(); };
  }
  /** Cinema: a long ground-shaking rumble under a collapse (45 Hz and its harmonics, so small speakers feel it too). */
  _infra(voima, kesto) {
    const ctx = this.ctx, t = ctx.currentTime + 0.1, g = ctx.createGain(), lp = ctx.createBiquadFilter(), am = ctx.createGain(), lfo = ctx.createOscillator(), syv = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(230, t); lp.frequency.exponentialRampToValueAtTime(80, t + kesto); lp.Q.value = 0.8;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(dB(-19) * voima, t + 0.5); g.gain.setTargetAtTime(0, t + kesto * 0.45, kesto * 0.2);
    am.gain.value = 0.75; lfo.frequency.value = 7.3; syv.gain.value = 0.25; lfo.connect(syv); syv.connect(am.gain);
    const lahteet = [38, 41.5, 67].map((f) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.75, t + kesto); o.connect(lp); return o; });
    lp.connect(am); am.connect(g); g.connect(this.master);
    for (const o of [...lahteet, lfo]) { o.start(t); o.stop(t + kesto * 1.4); }
    lahteet[0].onended = () => { for (const n of [...lahteet, lfo, syv, lp, am, g]) n.disconnect(); };
  }
  /** Cinema: an incoming rocket tears through the air, falling in pitch, loudest just before the impact. */
  _viuhahdus(x, z, aikaa, aina = false) {
    const d = Math.hypot(x - this.korva.x, z - this.korva.z);
    if (d > 400 || this.ctx.state !== 'running' || this.ctx.currentTime - (this._viimViuh ?? -9) < 0.18) return;
    this._viimViuh = this.ctx.currentTime;
    const ctx = this.ctx, t = ctx.currentTime, kesto = clamp(aikaa / this._r, 0.4, 2.5), p = this._paikka(x, z);
    if (!this._kohinaPuskuri) {
      this._kohinaPuskuri = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const k = this._kohinaPuskuri.getChannelData(0);
      for (let i = 0; i < k.length; i++) k[i] = R() * 2 - 1;
    }
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), taso = dB(-6) / (1 + d / 140);
    s.buffer = this._kohinaPuskuri; s.loop = true; bp.type = 'bandpass'; bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(vali(2600, 3400), t); bp.frequency.exponentialRampToValueAtTime(vali(350, 550), t + kesto);
    g.gain.setValueAtTime(0.0005, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, taso), t + kesto * 0.92); g.gain.linearRampToValueAtTime(0, t + kesto);
    pan.pan.setValueAtTime(clamp(-p.pan * 0.6 + (R() - 0.5) * 0.5, -0.9, 0.9), t); pan.pan.linearRampToValueAtTime(p.pan, t + kesto);
    s.connect(bp); bp.connect(g); g.connect(pan); pan.connect(this.bussit.rajahdys); s.start(t, R()); s.stop(t + kesto + 0.05);
    s.onended = () => { for (const n of [s, bp, g, pan]) n.disconnect(); };
  }
  /** The tank runs something over (fence, bike, bench, bush). */
  jyrays(x, z, laji) {
    if (laji === 'pensas') return;
    this.soita(laji === 'aita' ? 'jyrays_puu' : 'jyrays_metalli', x, z, { voima: laji === 'aita' ? 1 : 0.8 });
  }
  /** A shell made a hole: concrete chunks fall down the facade (fall time from the height), sometimes glass. */
  talonReika(x, y, z) {
    const putoaa = Math.sqrt(2 * Math.max(0.5, y) / 9.8);
    const talo = this._taloKohdassa(x, z), mat = talo && talo.pinta;
    if (mat === 'pelti' || mat === 'puu') this.soita('seina_murenee', x, z, { viive: putoaa * 0.6 });
    else this.soita(mat === 'tiili' ? 'talo_seinaisku_tiili' : 'talo_seinaisku_betoni', x, z);
    this.soita('seina_rapina', x, z, { viive: 0.25 + R() * 0.2 });
    for (let i = 0, n = 1 + ((R() * 2) | 0); i < n; i++) this.soita('betoni_pala', x + (R() - 0.5) * 3, z + (R() - 0.5) * 3, { viive: putoaa * (0.8 + R() * 0.6) });
    if (y > 1.5 && R() < 0.55) this.soita('lasi', x, z, { viive: 0.05 + R() * 0.15 });
  }
  _taloKohdassa(x, z) {
    if (!this.kartta) return null;
    for (const t of this.kartta.taloLista) { const b = t.bbox; if (x > b.x0 - 1.5 && x < b.x1 + 1.5 && z > b.z0 - 1.5 && z < b.z1 + 1.5) return t; }
    return null;
  }
  /** Men enter a building: the first one kicks the door in, then boots clatter up the stairwell. */
  taloon(s, t) {
    if (!this.peli || this.peli.aika < 2 || Math.hypot(s.x - this.korva.x, s.z - this.korva.z) > 140) return;
    if (this.peli.aika - (t._aaniOvi ?? -99) < 6) return;
    t._aaniOvi = this.peli.aika;
    this.soita(t.sisalla.length <= 1 ? 'ovi_potku' : 'ovi_rappu', s.x, s.z);
    this.soita('porras', s.x, s.z, { viive: 0.5 });
  }
  talosta(s, t) {
    if (!this.peli || this.peli.aika < 2 || Math.hypot(s.x - this.korva.x, s.z - this.korva.z) > 140) return;
    if (this.peli.aika - (t._aaniOvi2 ?? -99) < 6) return;
    t._aaniOvi2 = this.peli.aika;
    this.soita('ovi_rappu', s.x, s.z, { voima: 0.7 });
  }
  osumaKeho(x, z) { if (Math.hypot(x - this.korva.x, z - this.korva.z) < 60) this.soita('osuma_keho', x, z); }
  /** A building close to collapse creaks (tuho.js, heikko 0..1): bending steel, sometimes a rebar snaps. */
  narahdus(x, y, z, heikko = 0.5) {
    this.soita('narina', x, z, { voima: 0.6 + 0.6 * heikko });
    if (heikko > 0.6 && R() < 0.3) this.soita('talo_raudoitus', x, z, { viive: 0.4 });
    if (heikko > 0.8 && R() < 0.15) this.soita('talo_sisasortuma', x, z, { viive: 0.6 });
  }
  /** A tree or a post starts to topple (w0 = initial angular speed: blast vs. pushed by a tank). */
  kaatuu(x, z, laji, w0 = 0.3) {
    if (laji !== 'puu') return;
    this.soita('puu_kaatuu', x, z, { voima: clamp(0.5 + w0, 0.5, 1.2) });
    this.soita('puu_lehdet', x, z, { viive: 0.3 + R() * 0.3, voima: clamp(0.4 + w0, 0.4, 1.1) });
  }
  /** The crown / pole hits the ground. */
  kaatuuMaahan(x, z, laji, L = 8) { this.soita(laji === 'puu' ? 'puu_isku' : 'jyrays_metalli', x, z, { voima: clamp(L / 10, 0.5, 1.3) }); }
  /**
   * Wordless human sounds (käyttäjä: "ei enempää suomenkielisiä sanahuutoja"): haava = goes down wounded (yelp, often a
   * scream), kuolema = killed (a short death cry, many die silently), lento = thrown by a blast (shriek), vuoto = bled out
   * (a last rattle). The enemy sounds a little lower and farther. Wounded men keep moaning: see the 'tuska' loops.
   */
  huuto(x, z, puoli = 0, laji = 'haava', id = null, kaatuu = true) {
    if (Math.hypot(x - this.korva.x, z - this.korva.z) > 150 + this.korva.h * 0.4) return;
    // the same man keeps the same voice (fixed pitch from his id, suunnitelma A 6.1); the enemy sounds lower and rougher
    const oma = id === null ? R() : ((id * 2654435761) >>> 0) / 4294967296;
    const o = { voima: puoli === 0 ? 1 : 0.85, nopeus: puoli === 0 ? 0.95 + oma * 0.12 : 0.86 + oma * 0.1 };
    const V = puoli === 0 ? '' : '_vihu';
    if (laji === 'haava') { this.soita('parahdus' + V, x, z, o) || this.soita('parahdus', x, z, o); if (R() < 0.45) this.soita('kiljunta', x, z, { ...o, viive: 0.35 + R() * 0.4 }); }
    else if (laji === 'lento') this.soita(R() < 0.7 ? 'kiljunta' : 'kuolema', x, z, o);
    else if (laji === 'vuoto') this.soita('korina', x, z, { ...o, voima: o.voima * 0.8 });
    else if (R() < 0.6) this.soita('kuolema' + V, x, z, o) || this.soita('kuolema', x, z, o);
    // the body hits the ground (gear and rifle clatter); thrown bodies land later and harder
    // (hahmot.js 17.12.: a man tips over in 0.55 s of game time; a thrown body lands when peli.js ends its flight, which
    // _askeleet() notices frame by frame) -> the thud is timed in game time to the picture, at any game speed
    if (laji !== 'lento' && laji !== 'vuoto' && kaatuu) this._myohemmin(0.52, () => this.soita('ruumis', x, z, { voima: vali(0.8, 1), nopeus: vali(0.9, 1.1) }));
  }
  /** A squad is ordered to assault: a ragged roar from the group (not for tanks). */
  rynnakko(x, z, puoli, n = 3) { if (n >= 2) this.soita(puoli === 0 ? 'rynnakko' : 'rynnakko_vihu', x, z, { voima: clamp(n / 5, 0.5, 1) * (puoli === 0 ? 1 : 0.85), nopeus: puoli === 0 ? 1 : 0.93 }); }
  /** A man throws a grenade: sometimes a hoarse bellow. */
  karjaise(x, z, puoli) {
    this.soita('kranaatti_sokka', x, z);
    if (R() < 0.4) this.soita(puoli === 0 ? 'karjunta' : 'karjunta_vihu', x, z, { nopeus: puoli === 0 ? 1 : 0.92, viive: 0.15 });
  }
  /** Game messages (peli.viesti): a short radio squelch for the player's own reports, nothing for enemy chatter. */
  viesti(teksti, puoli) {
    if (this.ctx.state === 'running' && /: (vallattu|menetetty)$/.test(teksti)) (this.kuittaukset || (this.kuittaukset = new Kuittaukset(this))).talo(teksti.endsWith('vallattu'));
    if (puoli === 1) return;
    const nyt = this.ctx.currentTime;
    if (nyt - (this._viestiAika || -9) < 0.6) return;
    this._viestiAika = nyt;
    if (/Ei tarpeeksi|latautuu|Ei savu|Ei käsi/.test(teksti)) { this.soita('klikki', null, null, { nopeus: 0.7 }); return; }
    if (/tulossa/.test(teksti)) return;          // ilmoitus() handles support calls
    // bad news crackles through broken static, routine reports are a clean squelch
    if (/menetetty|tuhottu|romahti/.test(teksti)) this.soita('radio_hairio');
    else this.soita('radio', null, null, { voima: 0.8 });
  }
  ilmoitus(laji, puoli) {
    if (laji === 'raketit') {
      this.soita('radio_halytys');
      this._myohemmin(2.5, () => this.soita('raketit', null, null, { voima: puoli === 0 ? 0.7 : 1 }));
      this._sireeniLoppu = this._peliAika() + 26;
    } else {
      this.soita('radio');
      if (laji === 'savu') this._savuverhoAika = this._peliAika();
    }
  }
  klikki() { this.soita('klikki'); }
  /** An order was given (aani_kuittaus.js): valinta | liiku | hyokkaa | talo | peraanny | seis | osto. */
  kuittaus(laji, yks) { (this.kuittaukset || (this.kuittaukset = new Kuittaukset(this))).kuittaus(laji, yks); }

  // ------------------------------------------------------------------------------------------------ loops and beds
  _silmukkaAani(avain, kanavat = 1) {
    const a = AANET[avain];
    const lista = a.kerrokset[0].t.filter((t) => this.puskurit.has(t));
    if (!lista.length) return null;
    const ctx = this.ctx, buf = this.puskurit.get(lista[(R() * lista.length) | 0]);
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 8000;
    const pan = ctx.createStereoPanner();
    const kaiku = ctx.createGain(); kaiku.gain.value = 0;
    s.connect(g); g.connect(lp); lp.connect(pan); pan.connect(this.bussit.ymparisto); lp.connect(kaiku); kaiku.connect(this.kaiut.kauko);
    s.start(ctx.currentTime + 0.01, R() * buf.duration);
    return { s, g, lp, pan, kaiku, kohde: null, kanavat };
  }

  /** Car alarms: the cars that visibly blink (elava.js), else the ones the engine picked itself. */
  _halyttimet() {
    const h = window.PELTOSAARI?.elava?.halyttimet;
    if (h) return h.paalla.filter((q) => h.t >= q.viive && q.e.tila < 2).map((q) => ({ kohde: q, x: q.e.x, z: q.e.z, voima: 1, nopeus: 0.93 + q.vaihe * 0.14, fc: 4000 }));
    return this.halytykset.filter((q) => q.e.tila === 0 && q.loppu > this.peli.aika).map((q) => ({ kohde: q, x: q.e.x, z: q.e.z, voima: 1, nopeus: q.nopeus, fc: 4000 }));
  }

  /** Assign the loudest positional sources of each kind to a few looping voices (fires, tank engines). */
  _paivitaSilmukat() {
    if (!this.peli || !this.ef) return;
    const t = this.ctx.currentTime;
    const lahteet = {
      // fires: the close crackle and the far roar cross-fade with distance (suunnitelma B 3.9)
      // fires by size (_palonKoko): a small one crackles high and thin, a big one roars low (its roar is heard close by
      // too), a flickering one surges; the far roar takes over with distance (suunnitelma B 3.9)
      palo: this.ef.lahteet.filter((o) => o.laji === 'palo' && !o.poistettu)
        .map((o) => { const k = this._palonKoko(o) + this._ikkunatLahella(o); return { kohde: o, x: o.x, z: o.z, voima: clamp(k / 1.6, 0.25, 1.9) * clamp(this._lepatus(o), 0.05, 2) * (o.auto ? 1.3 : 1), nopeus: o.auto ? 0.84 + 0.04 * R() : clamp(1.18 - 0.13 * k + (LUONNE[o.luonne]?.nopeus ?? 0), 0.78, 1.25), fc: o.auto ? 2400 : undefined, et: [0, 0, 90, 220] }; }),   // a burning car (autopalo.js): a low roar, not a spit (käyttäjä 17.12.: "liian terävä")
      palo_kauko: this.ef.lahteet.filter((o) => o.laji === 'palo' && !o.poistettu && this._palonKoko(o) > 0.8)
        .map((o) => { const k = this._palonKoko(o); return { kohde: o, x: o.x, z: o.z, voima: clamp(k / 2, 0.3, 1.8) * clamp(this._lepatus(o), 0.05, 2), nopeus: clamp(1.08 - 0.06 * k, 0.86, 1.05), et: k > (LUONNE[o.luonne]?.roihu ?? 1.8) ? [0, 0, 1e9, 1e9] : [70, 180, 99999, 99999] }; }),
      kytee: this.ef.lahteet.filter((o) => o.laji === 'kytee' && !o.poistettu)
        .map((o) => ({ kohde: o, x: o.x, z: o.z, voima: 0.7, nopeus: 0.9, et: [0, 0, 60, 130] })),
      vaunu_moottori: this.peli.vaunut.filter((v) => v.tila !== 'kuollut')
        .map((v) => ({ kohde: v, x: v.x, z: v.z, voima: v.liikkuu ? 1 : 0.55, nopeus: v.liikkuu ? 1.0 : 0.82 })),
      vaunu_ajo: this.peli.vaunut.filter((v) => v.tila !== 'kuollut' && v.liikkuu)
        .map((v) => ({ kohde: v, x: v.x, z: v.z, voima: 1, nopeus: 0.96 + (v.id % 5) * 0.02 })),
      vaunu_telat: this.peli.vaunut.filter((v) => v.tila !== 'kuollut' && v.liikkuu)
        .map((v) => ({ kohde: v, x: v.x, z: v.z, voima: 0.9, nopeus: 0.92 + (v.id % 3) * 0.04, et: [0, 0, 160, 320] })),
      vaunu_torni: this.peli.vaunut.filter((v) => { const k = v.tila !== 'kuollut' && Math.abs((v.torni ?? 0) - (v._aaniTorni ?? v.torni ?? 0)) > 0.015; v._aaniTorni = v.torni; return k; })
        .map((v) => ({ kohde: v, x: v.x, z: v.z, voima: 0.8, nopeus: 1, et: [0, 0, 80, 160] })),
      savu_suhina: this.ef.lahteet.filter((o) => (o.laji === 'savuverho' || o.laji === 'savu') && o.ika < 9)
        .map((o) => ({ kohde: o, x: o.x, z: o.z, voima: clamp(1 - o.ika / 9, 0.2, 1), nopeus: 1 })),
      autohalytin: this._halyttimet(),
      // wounded men on the ground keep moaning until a medic gets there or they bleed out
      tuska: this.peli.sotilaat.filter((s) => s.tila === 'kaatunut' && !s.talo)
        .map((s) => ({ kohde: s, x: s.x, z: s.z, voima: s.puoli === 0 ? 1 : 0.8, nopeus: s.puoli === 0 ? 1 : 0.93 })),
    };
    for (const [avain, max] of [['palo', 4], ['palo_kauko', 2], ['kytee', 2], ['vaunu_moottori', 3], ['vaunu_ajo', 2], ['vaunu_telat', 2], ['vaunu_torni', 1], ['tuska', 2], ['savu_suhina', 2], ['autohalytin', 2]]) {
      if (!AANET[avain]) continue;
      const S = this.sil[avain] || (this.sil[avain] = []);
      const ehdokkaat = lahteet[avain].map((q) => ({ ...q, p: this._paikka(q.x, q.z) })).map((q) => ({ ...q, taso: q.p.g * q.voima * (q.et ? trapetsi(q.p.deff, q.et) : 1) }))
        .filter((q) => q.taso > 0.004).sort((a, b) => b.taso - a.taso).slice(0, max);
      for (const v of S) if (!ehdokkaat.some((q) => q.kohde === v.kohde)) v.kohde = null;
      for (const q of ehdokkaat) {
        let v = S.find((w) => w.kohde === q.kohde) || S.find((w) => !w.kohde);
        if (!v && S.length < max) { v = this._silmukkaAani(avain); if (!v) break; S.push(v); }
        if (!v) break;
        v.kohde = q.kohde;
        const db0 = { palo: -7, palo_kauko: -6, kytee: -12, tuska: -7, vaunu_moottori: -4, vaunu_ajo: -4, vaunu_telat: -6, vaunu_torni: -12, savu_suhina: -13, autohalytin: -15 }[avain] ?? -6;
        v.g.gain.setTargetAtTime(dB(db0) * q.taso, t, 0.35);
        v.lp.frequency.setTargetAtTime(Math.min(q.p.fc, q.fc ?? 16000), t, 0.2);
        v.pan.pan.setTargetAtTime(q.p.pan, t, 0.2);
        v.kaiku.gain.setTargetAtTime(0.25 + q.p.kaukaisuus * 0.6, t, 0.3);
        v.s.playbackRate.setTargetAtTime(q.nopeus * this._r, t, 0.3);
      }
      for (const v of S) if (!v.kohde) v.g.gain.setTargetAtTime(0, t, 0.5);
    }
  }

  _tausta(avain) {
    if (this.taustat[avain] !== undefined) return this.taustat[avain];
    const lista = AANET[avain].kerrokset[0].t.filter((n) => this.puskurit.has(n));
    if (!lista.length) return null;
    const s = this.ctx.createBufferSource(); s.buffer = this.puskurit.get(lista[(R() * lista.length) | 0]); s.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0;
    s.playbackRate.value = this._r;
    const pan = this.ctx.createStereoPanner();
    s.connect(g); g.connect(pan); pan.connect(this.bussit.ymparisto); s.start(this.ctx.currentTime + 0.01, R() * s.buffer.duration);
    return (this.taustat[avain] = { s, g, pan });
  }

  /**
   * Beds: an eerie lull (wind, far crackling, a stray shot) when it is quiet, the distant battle and far chaotic shouting
   * when fighting goes on away from the ear (louder zoomed out), and the music, which darkens and swells with the fighting.
   */
  _paivitaTaustat() {
    const t = this.ctx.currentTime, zoom = clamp((this.korva.E - 100) / 400, 0, 1);
    const kova = clamp(this.akt.kauko / 8 + this.akt.lahi / 30, 0, 1);
    const huudot = clamp(this.akt.lahi / 14 + this.akt.kauko / 30, 0, 1);
    const hil = this._tausta('sota_hiljainen'), huu = this._tausta('huudot_kaukaa');
    // the suburb gets its quiet back (17.12. ilta): the far-war bed sits lower, at night lower still
    if (hil) hil.g.gain.setTargetAtTime(dB(this.ef?.yo ? -22 : -20) * (1 - 0.65 * kova), t, 2);
    // sota_kova is gone (judge 2): its baked battle never matched the game; the matto_* beds below follow real fire
    if (huu) huu.g.gain.setTargetAtTime(dB(-19) * huudot, t, 1.5);
    const sade = this._tausta('sade'), tuuli = this._tausta('tuuli'), kort = this._tausta('kortteli');
    const sataa = !!(this.ef && this.ef.sade), yo = !!(this.ef && this.ef.yo);
    if (sade) sade.g.gain.setTargetAtTime(sataa ? dB(-13) : 0, t, 2);
    if (tuuli) tuuli.g.gain.setTargetAtTime(dB(sataa ? -30 : -25) * (1 - 0.5 * kova), t, 2);
    if (kort) kort.g.gain.setTargetAtTime(dB(yo ? -26 : -22) * (this._pimea ? 0.35 : 1), t, 2);   // the town sleeps: its hum drops at night
    // the distant battle by what is being fired: rifles, machine guns, heavy blasts (suunnitelma B, tuomari 2)
    const mk = this._tausta('matto_kivaari'), mkk = this._tausta('matto_kk'), mr = this._tausta('matto_raskas'), lin = this._tausta('linnut');
    const kevyt = clamp(this.akt.kevyt / 6, 0, 1), raskas = clamp(this.akt.raskas / 10, 0, 1), zk = 0.5 + 0.5 * zoom;
    // the beds lean towards where the far fighting is (weighted direction, turned to the screen; never hard to one side)
    const kaanna = (vx, vz, n) => n > 0.05 ? clamp(0.7 * (vx * Math.cos(this.korva.kierto) - vz * Math.sin(this.korva.kierto)) / n, -0.6, 0.6) : 0;
    const pk = kaanna(this.akt.kx, this.akt.kz, this.akt.kevyt), pr = kaanna(this.akt.rx, this.akt.rz, this.akt.raskas);
    for (const [q, v] of [[mk, pk], [mkk, pk], [mr, pr]]) if (q?.pan) q.pan.pan.setTargetAtTime(v, t, 1.2);
    if (mk) mk.g.gain.setTargetAtTime(dB(-17) * kevyt * zk, t, 1.5);
    if (mkk) mkk.g.gain.setTargetAtTime(dB(-19) * clamp(kevyt * 1.5 - 0.4, 0, 1) * zk, t, 1.5);
    if (mr) mr.g.gain.setTargetAtTime(dB(-15) * raskas * zk, t, 2);
    const lip = this._tausta('lipputanko');
    if (lip) lip.g.gain.setTargetAtTime(!sataa ? dB(-30) * (1 - clamp(kova * 3, 0, 1)) : 0, t, 3);
    if (lin) lin.g.gain.setTargetAtTime(!yo && !sataa ? dB(-26) * (1 - clamp(kova * 3, 0, 1)) : 0, t, 3);
    if (this.peli && this.kartta) (this.ymp || (this.ymp = new Ymparisto(this))).paivita(clamp(kova + huudot, 0, 1), sataa, yo);
    const sir = this._tausta('sireeni');
    if (sir) sir.g.gain.setTargetAtTime((this._sireeniLoppu ?? 0) > this._peliAika() ? dB(-20) : 0, t, 2.5);
    this._paivitaDrooni();
    this._paivitaUav();
    this._ajot?.paivita();
    this._paivitaMusiikki(t);
  }

  _paivitaMusiikki(t) {
    const ctx = this.ctx;
    if (!this._musa) {
      const lp = ctx.createBiquadFilter(), g = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4; g.gain.value = 0;
      lp.connect(g); g.connect(this.bussit.musiikki);
      this._musa = { lp, g, taso: 0, huippu: 0, jalkeen: -99, kappale: (R() * 4) | 0 };
      this._seuraavaKappale(1.5);
    }
    const M = this._musa;
    if (M.odottaa && ctx.state === 'running') { const el = M.odottaa; M.odottaa = null; el.play().catch(() => { M.odottaa = el; }); }
    // the next track fades in over the tail of this one: no gap
    if (M.el && M.el.duration > 20 && M.el.currentTime > M.el.duration - 6) this._seuraavaKappale(5);
    const loppu = this.peli && this.peli.loppu;
    if (loppu && !this._loppusoitu) { this._loppusoitu = true; this._loppusointu(loppu.voitto); }
    if (!loppu) this._loppusoitu = false;
    // intensity I: rises in ~3 s, falls over ~15 s (called every 0.2 s); level and brightness follow it without steps
    const raaka = clamp((this.akt.lahi + this.akt.kauko * 0.5) / 12, 0, 1);
    M.taso += (raaka - M.taso) * (raaka > M.taso ? 0.07 : 0.013);
    M.huippu = Math.max(M.huippu, M.taso);
    // after a big fight the silence fills for 25 s
    if (M.huippu > 0.5 && M.taso < 0.25) { M.jalkeen = t; M.huippu = 0; }
    const jalki = clamp((25 - (t - M.jalkeen)) / 8, 0, 1) * clamp((t - M.jalkeen) / 4, 0, 1) * clamp(1 - M.taso * 2, 0, 1);
    const kayra = (x, p) => { for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return p[p.length - 1][1]; };
    let db = kayra(M.taso, [[0, -16], [0.15, -18], [0.4, -20], [0.7, -23.5], [1, -26]]);
    let lp = kayra(M.taso, [[0, 4000], [0.35, 8000], [0.65, 6000], [1, 2500]]);
    db += (-14 - db) * jalki; lp += (6000 - lp) * jalki;
    M.g.gain.setTargetAtTime(loppu ? dB(-30) : dB(db + (this._tauko ? -6 : 0)), t, loppu ? 0.8 : 1.5);
    M.lp.frequency.setTargetAtTime(this._tauko ? 900 : lp, t, 1.5);
    this._jannite(t, loppu ? 0 : M.taso);
  }

  _seuraavaKappale(nousu) {
    const ctx = this.ctx, M = this._musa;
    M.kappale = (M.kappale + 1 + ((R() * 3) | 0)) % 4;
    const el = new Audio(`aanet/v2_aani/musiikki_${M.kappale + 1}.mp3`), g = ctx.createGain();
    el.preservesPitch = false;                     // slow motion lowers the music's pitch too
    const src = ctx.createMediaElementSource(el), t = ctx.currentTime;
    src.connect(g); g.connect(M.lp);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + nousu);
    if (M.vahvistus) { M.vahvistus.gain.cancelScheduledValues(t); M.vahvistus.gain.setValueAtTime(1, t); M.vahvistus.gain.linearRampToValueAtTime(0, t + nousu); }
    el.onended = () => { src.disconnect(); g.disconnect(); if (M.el === el) this._seuraavaKappale(2); };
    el.play().catch(() => { M.odottaa = el; });
    M.el = el; M.vahvistus = g;
  }

  /** A low drone under the music that tightens as the fighting grows (no drums: they would fight the blasts). */
  _jannite(t, I) {
    if (!this._drone) {
      const ctx = this.ctx, lp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), syv = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 140; lp.Q.value = 3; g.gain.value = 0;
      for (const f of [55, 55.4, 82.4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
      lfo.frequency.value = 0.11; syv.gain.value = 40; lfo.connect(syv); syv.connect(lp.frequency); lfo.start();
      lp.connect(g); g.connect(this.bussit.musiikki);
      this._drone = { lp, g };
    }
    const x = clamp((I - 0.12) / 0.7, 0, 1);
    this._drone.g.gain.setTargetAtTime(x > 0 && !this._tauko ? dB(-44 + 8 * x) : 0, t, 2.5);
    this._drone.lp.frequency.setTargetAtTime(120 + 260 * x, t, 3);
  }

  /** The end: a swelling chord. Won: an open major that rises; lost: a low minor that sinks. */
  _loppusointu(voitto) {
    const ctx = this.ctx, t = ctx.currentTime + 0.3;
    this._jymy(t, 70, 36, dB(-12), 0.6, 0.8);
    const savelet = voitto ? [[73.4, 0], [146.8, 0], [220, 0.5], [293.7, 1], [370, 1.5], [440, 2.2], [587.3, 3]] : [[36.7, 0], [73.4, 0], [110, 0.3], [146.8, 0.8], [174.6, 1.4], [138.6, 4]];
    const lp = ctx.createBiquadFilter(), ulos = ctx.createGain(), kaiku = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(voitto ? 2600 : 900, t + 4);
    if (!voitto) lp.frequency.linearRampToValueAtTime(250, t + 11);
    ulos.gain.setValueAtTime(0, t); ulos.gain.linearRampToValueAtTime(dB(-22), t + 2.5); ulos.gain.setTargetAtTime(0, t + 8, 2);
    kaiku.gain.value = 0.5;
    lp.connect(ulos); ulos.connect(this.bussit.musiikki); ulos.connect(kaiku); kaiku.connect(this.kaiut.kauko);
    const lahteet = [];
    for (const [f, viive] of savelet) for (const vire of [-0.997, 1.003]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f * Math.abs(vire);
      if (!voitto) o.frequency.linearRampToValueAtTime(f * Math.abs(vire) * 0.94, t + 14);
      g.gain.setValueAtTime(0, t + viive); g.gain.linearRampToValueAtTime(f < 200 ? 0.5 : 0.3, t + viive + 1.2);
      o.connect(g); g.connect(lp); o.start(t + viive); o.stop(t + 16);
      lahteet.push(o, g);
    }
    lahteet[lahteet.length - 2].onended = () => { for (const n of [...lahteet, lp, ulos, kaiku]) n.disconnect(); };
  }

  /** Incoming rockets: the rising scream, timed to end at the impact. RPG rockets: a whoosh when one passes the ear. */
  _paivitaAmmukset() {
    if (!this.peli) return;
    this.halytykset = this.halytykset.filter((h) => h.e.tila === 0 && h.loppu > this.peli.aika);
    if (this.ef) for (const o of this.ef.lahteet) {
      if (o._aaniNahty || (o.laji !== 'palo' && o.laji !== 'ikkunapalo')) continue;
      o._aaniNahty = true;
      if (this.peli.aika <= 3) continue;
      if (o.laji === 'palo') { this.soita('palo_leimahdus', o.x, o.z, { voima: clamp((o.sade || 1.5) / 2, 0.5, 1.2) }); continue; }
      // a window catches (tuho._ikkunaPalot): the heat bursts the pane, then the flame puffs out of the hole
      const v = clamp(o.teho ?? 0.8, 0.5, 1.2);
      this.soita('lasi', o.x, o.z, { voima: 0.75 * v, nopeus: vali(0.85, 1), viive: vali(0, 0.15) });
      this.soita('lasi_kilina', o.x + (o.nx || 0) * 2, o.z + (o.nz || 0) * 2, { voima: 0.6, viive: vali(0.5, 1.1) });
      this.soita('palo_leimahdus', o.x, o.z, { voima: 0.7 * v, nopeus: vali(0.85, 1.05), viive: vali(0.2, 0.45) });
    }
    // fires: each on its own random clock (never in step with the others), bigger ones more often: a pop, a burst of
    // crackle, or a pane cracking from the heat when the fire is at a wall
    if (this.ef) for (const o of this.ef.lahteet) {
      if (o.laji === 'ikkunapalo' && !o.poistettu && Math.hypot(o.x - this.korva.x, o.z - this.korva.z) < 110) { this._ikkunaAani(o); continue; }
      if (o.laji !== 'palo' || o.poistettu || Math.hypot(o.x - this.korva.x, o.z - this.korva.z) > 110) continue;
      const k = this._palonKoko(o);
      const L = LUONNE[o.luonne] || LUONNE.pieni;
      if (R() > 0.2 * (0.2 + 0.35 * k) * L.tiheys) continue;
      const r = (o.sade || 1.5) * 0.8, x = o.x + vali(-r, r), z = o.z + vali(-r, r), u = R();
      if (o.auto) {                                       // a burning car: dull pops, low crackle and gulps of flame, no glass
        if (u < 0.55) this.soita('palo_poksahdus', x, z, { voima: 0.75, nopeus: vali(0.72, 0.88), fc: 2000 });
        else if (u < 0.8) this._ratina(x, z, k, true);
        else this.soita('palo_leimahdus', x, z, { voima: 0.35, nopeus: vali(0.68, 0.8), fc: 1500 });
        continue;
      }
      if (u < 0.85 - L.ratina) this.soita('palo_poksahdus', x, z, { voima: clamp(0.6 + 0.3 * k, 0.6, 1.4), nopeus: clamp(1.1 - 0.12 * k, 0.8, 1.1), fc: 3800 });
      else if (u < 0.85) this._ratina(x, z, k);
      else if (o.talo || o.y > 1.5 || this._taloLahella(o.x, o.z, 3)) this.soita(R() < 0.6 ? 'lasi_kilina' : 'lasi', x, z, { voima: 0.45 + 0.15 * k });
    }
    for (const a of this.peli.ammukset) {
      // the wordless warning: the grenade clunks onto the asphalt and rattles just before it goes off
      if (a.laji === 'kasikranaatti' && !a._aani && a.T - a.t < 0.45) {
        a._aani = true;
        if (Math.hypot(a.ex - this.korva.x, a.ez - this.korva.z) < 120) this.soita('kranaatti_kolahdus', a.ex, a.ez);
        continue;
      }
      if (a.laji === 'sinko' && !a._aani && AANET.sinko_lento) {
        if (Math.hypot(a.x - this.korva.x, a.z - this.korva.z) < 45 + this.korva.h * 0.15) { a._aani = true; this.soita('sinko_lento', a.x, a.z); }
        continue;
      }
      // cinema: the rocket itself is heard tearing through the air on its way in
      if (this._elokuva && a.laji === 'raketti' && !a._viuh && a.T - a.t < 1.5) { a._viuh = true; this._viuhahdus(a.ex, a.ez, a.T - a.t); }
      if (a.laji !== 'raketti' || a._aani) continue;
      const jaljella = a.T - a.t;
      if (jaljella > 1.9) continue;
      a._aani = true;
      if (Math.hypot(a.ex - this.korva.x, a.ez - this.korva.z) > 320) continue;
      this.soita('vihellys', a.ex, a.ez, { voima: 0.7, nopeus: 0.85 + R() * 0.1, viive: Math.max(0, jaljella - 1.5) });
    }
  }

  _asetaTauko() { this._sovellaTasot(); }

  // ------------------------------------------------------------------------------------------------ game-time queue
  _peliAika() { return this.peli ? this.peli.aika : this.ctx.currentTime; }
  _myohemmin(sek, f) { if (this._jono.length < 120) this._jono.push({ t: this._peliAika() + sek, f }); }
  _puraJono() {
    if (!this._jono.length) return;
    const nyt = this._peliAika(), erat = this._jono.filter((j) => j.t <= nyt);
    if (!erat.length) return;
    this._jono = this._jono.filter((j) => j.t > nyt);
    for (const j of erat) if (nyt - j.t < 5) j.f();
  }

  // ------------------------------------------------------------------------------------------------ cinema (director camera)
  /**
   * Slow motion: everything drops in pitch (0.5-0.75) and closes behind a low-pass, a heartbeat thuds at the start.
   * kerroin = game speed (0..1), kesto = real seconds (0 = until normaali()).
   */
  hidasta(kerroin = 0.3, kesto = 0) {
    const uusi = this._r === 1;
    this._r = 0.5 + 0.25 * clamp(kerroin, 0, 1);
    this._hidasLoppu = kesto > 0 ? this.ctx.currentTime + kesto : 0;
    this._rampit(0.12);
    if (uusi && this.ctx.state === 'running') this._sydan();
  }
  normaali() {
    if (this._r === 1) return;
    this._r = 1; this._hidasLoppu = 0;
    this._rampit(0.25);
  }
  /** Letterbox: drier and a little closed, ambience and radio step back. */
  elokuva(paalla) {
    this._elokuva = !!paalla;
    const t = this.ctx.currentTime, k = this._elokuva ? 0.55 : 1;
    for (const [g, taso] of this.kaikuUlos) g.gain.setTargetAtTime(taso * k, t, 0.2);
    this.heijUlos.gain.setTargetAtTime(k, t, 0.2);
    this._rampit(0.25);
    this._sovellaTasot();
  }
  /** The ear for a camera that does not move the game camera; kuulija(null) hands it back. */
  kuulija(x, z, etaisyys = 60, kierto = 0) { this._kuulija = x === null || x === undefined ? null : { x, z, etaisyys, kierto }; }

  _rampit(tau) {
    const t = this.ctx.currentTime, r = this._r;
    this.tilaLP.frequency.cancelScheduledValues(t);
    this.tilaLP.frequency.setTargetAtTime(r < 1 ? 1500 : this._elokuva ? 8000 : 16000, t, tau);
    for (const v of this.aanet) v.s.playbackRate.setTargetAtTime(v.nopeus * r, t, tau);
    for (const b of Object.values(this.taustat)) b.s.playbackRate.setTargetAtTime(r, t, tau);
    for (const S of Object.values(this.sil)) for (const v of S) v.s.playbackRate.setTargetAtTime(r, t, tau);
  }

  /** Two heartbeats (lub-dub) under a slow sink: triangle waves so that laptop speakers carry the harmonics too. */
  _sydan() {
    const t0 = this.ctx.currentTime + 0.02;
    for (const [d, f, a] of [[0, 72, -13], [0.24, 62, -16], [1.15, 68, -17], [1.39, 58, -20]]) this._jymy(t0 + d, f, f * 0.55, dB(a), 0.11);
    this._jymy(t0, 90, 36, dB(-18), 0.7);
  }
  /** One low hit: a falling triangle with a fast attack, straight to the master (not slowed, not muffled away). */
  _jymy(t, f0, f1, gain, tau, kaiku = 0) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + tau * 3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.setTargetAtTime(0, t + 0.03, tau);
    o.connect(g); g.connect(this.master);
    let q = null;
    if (kaiku) { q = ctx.createGain(); q.gain.value = kaiku; g.connect(q); q.connect(this.kaiut.kauko); }
    o.start(t); o.stop(t + 0.1 + tau * 7);
    o.onended = () => { o.disconnect(); g.disconnect(); q?.disconnect(); };
  }

  /**
   * Title-card sting, synthesized: a quiet swell (two detuned saws and air behind an opening low-pass) into a low hit that
   * rings in the far reverb. Returns the seconds until the hit: show the card there. kortti({ nousu: 0 }) = hit at once.
   */
  kortti({ nousu = 0.9, voima = 1 } = {}) {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return nousu;
    const t0 = ctx.currentTime + 0.02, ti = t0 + nousu;
    if (nousu > 0.05) {
      const lp = ctx.createBiquadFilter(), g = ctx.createGain(), q = ctx.createGain();
      lp.type = 'lowpass'; lp.Q.value = 1.1; lp.frequency.setValueAtTime(140, t0); lp.frequency.exponentialRampToValueAtTime(1100, ti);
      g.gain.setValueAtTime(0.0005, t0); g.gain.exponentialRampToValueAtTime(dB(-21) * voima, ti); g.gain.setTargetAtTime(0, ti, 0.05);
      q.gain.value = 0.7; lp.connect(g); g.connect(this.master); g.connect(q); q.connect(this.kaiut.kauko);
      const lahteet = [55, 55.6].map((f) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; return o; });
      const n = ctx.createBufferSource(), ng = ctx.createGain(), b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
      n.buffer = b; n.loop = true; ng.gain.value = 0.35; n.connect(ng); ng.connect(lp); lahteet.push(n);
      for (const o of lahteet) { if (o !== n) o.connect(lp); o.start(t0); o.stop(ti + 0.4); }
      n.onended = () => { for (const x of [...lahteet, ng, lp]) x.disconnect(); setTimeout(() => { g.disconnect(); q.disconnect(); }, 500); };
    }
    this._jymy(ti, 65, 30, dB(-13) * voima, 0.55, 0.8);
    this._jymy(ti, 190, 60, dB(-20) * voima, 0.09, 1);       // the attack that small speakers hear
    return nousu;
  }
}
