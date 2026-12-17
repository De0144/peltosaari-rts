// Headless-Chromen siivous valvojan testityökaluille (cdp_lib, smoke_cdp, ilmatesti, ui_kuvat).
// Miksi (18.12.): testit käynnistävät Chromen detached-tilassa omaan prosessiryhmäänsä. Jos node tapetaan kesken
// (Bash-aikakatkaisu, session pysäytys, sovelluksen pakkosulku), finally/sulje ei koskaan aja ja Chrome jää
// pyörittämään peliä SwiftShaderilla (CPU:lla) ikuisesti: ~1–2 GB ja tuuletin täysillä per orpo. 15–20 orpoa jumitti koneen.
// Kolme varmistusta:
//  1) siivoaOrvot(): ennen uutta Chromea tapetaan orvot (käynnistänyt node kuollut → ppid 1) ja poistetaan jääneet profiilit.
//     Rinnakkaisten sessioiden käynnissä olevia testejä ei kosketa: niiden node elää.
//  2) vartioi(): exit/SIGINT/SIGTERM/SIGHUP sulkevat Chromen.
//  3) vartioi(): erillinen pieni sh-vahti tappaa Chromen ~2 s kuluessa, jos node kuolee SIGKILLillä (siihen ei voi reagoida).
// Uusi Chromea käynnistävä työkalu: kutsu siivoaOrvot() ennen spawnia ja vartioi(proc, prof) heti sen jälkeen.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ETULIITTEET = ['valvoja-cdp-', 'valvoja-shot-', 'ilmatesti-'];
const TMP = os.tmpdir();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PROFIILI_RE = new RegExp(`--user-data-dir=(${esc(TMP)}/(?:${ETULIITTEET.join('|')})[A-Za-z0-9]+)`);

/** Tappaa orvoiksi jääneet testi-Chromet ja poistaa niiden profiilit. Palauttaa siivottujen selainten määrän. */
export function siivoaOrvot() {
  let rivit;
  try { rivit = execFileSync('/bin/ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n'); } catch { return 0; }
  const profiilit = new Map(); // profiili -> { paa: {pid, ppid} | null, kaikki: [pid] }
  for (const r of rivit) {
    const m = r.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    const p = m && m[3].match(PROFIILI_RE);
    if (!p) continue;
    const e = profiilit.get(p[1]) || { paa: null, kaikki: [] };
    e.kaikki.push(Number(m[1]));
    if (!m[3].includes('--type=')) e.paa = { pid: Number(m[1]), ppid: Number(m[2]) };
    profiilit.set(p[1], e);
  }
  let n = 0;
  for (const [prof, e] of profiilit) {
    if (e.paa && e.paa.ppid !== 1) continue; // käynnistäjä elää → jonkun käynnissä oleva testi
    if (e.paa) { try { process.kill(-e.paa.pid, 'SIGKILL'); } catch { /* ignore */ } }
    for (const pid of e.kaikki) { try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ } }
    fs.rmSync(prof, { recursive: true, force: true });
    n++;
  }
  // profiilikansiot ilman Chromea; vain yli 10 min vanhat, ettei osuta juuri käynnistyvään rinnakkaiseen testiin
  try {
    for (const nimi of fs.readdirSync(TMP)) {
      if (!ETULIITTEET.some((e) => nimi.startsWith(e))) continue;
      const k = path.join(TMP, nimi);
      if (profiilit.has(k)) continue;
      try { if (Date.now() - fs.statSync(k).mtimeMs > 10 * 60e3) fs.rmSync(k, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  if (n) console.error(`chrome_vahti: siivottiin ${n} orvoksi jäänyttä headless-Chromea`);
  return n;
}

const avoimet = new Set();
let kasittelijat = false;
function rekisteroiKasittelijat() {
  if (kasittelijat) return;
  kasittelijat = true;
  const kaikki = () => { for (const f of [...avoimet]) f(); };
  process.on('exit', kaikki);
  for (const [sig, koodi] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(sig, () => { kaikki(); process.exit(koodi); });
}

/** Sitoo Chromen tämän node-prosessin elinikään. Palauttaa lopeta()-funktion (idempotentti): tappaa Chromen ja poistaa profiilin. */
export function vartioi(proc, prof) {
  const lopeta = () => {
    if (!avoimet.delete(lopeta)) return;
    try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* ignore */ }
    try { proc.kill('SIGKILL'); } catch { /* ignore */ }
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* ignore */ }
  };
  avoimet.add(lopeta);
  rekisteroiKasittelijat();
  // Oma prosessiryhmä (detached) → selviää, vaikka node ja sen ryhmä tapettaisiin. Tarkistaa ennen tappoa, että pid on yhä tämä Chrome.
  const vahti = spawn('/bin/sh', ['-c',
    'while kill -0 "$1" 2>/dev/null; do sleep 2; done; '
    + 'if ps -o command= -p "$2" 2>/dev/null | grep -qF -- "$3"; then kill -9 -"$2" 2>/dev/null; kill -9 "$2" 2>/dev/null; fi; rm -rf "$3"',
    'chrome-vahti', String(process.pid), String(proc.pid), prof], { stdio: 'ignore', detached: true });
  vahti.unref();
  return lopeta;
}
