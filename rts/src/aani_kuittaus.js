// Command acknowledgements and UI sounds (owned by the sound session): wordless, quiet, military radio. A squelch, a
// muffled two-syllable mumble through the radio (no words), gear and boots, an engine blip for tanks; a small chime for a
// captured or lost building. Synthesized, on the UI bus (audible also when paused).

const dB = (x) => Math.pow(10, x / 20);
const R = Math.random;
const vali = (a, b) => a + R() * (b - a);

// mumble contours: [pitch multiplier, length s] per syllable
const HYMINA = {
  valinta: [[1, 0.09], [1.18, 0.11]],          // "yeah?"
  liiku: [[1.05, 0.08], [0.86, 0.12]],         // "roger"
  hyokkaa: [[1.25, 0.1], [1.05, 0.16]],
  talo: [[1, 0.08], [0.9, 0.12]],
  peraanny: [[1.12, 0.1], [0.78, 0.18]],
  seis: [[0.9, 0.13]],
};

export class Kuittaukset {
  constructor(aani) {
    this.a = aani;
    const ctx = this.ctx = aani.ctx;
    this.ulos = aani.bussit.ui;
    this.kohina = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.kohina.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    // the radio: narrow band and a bit of grit
    this.radio = ctx.createBiquadFilter(); this.radio.type = 'highpass'; this.radio.frequency.value = 420;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const rosoa = ctx.createWaveShaper(), k = new Float32Array(257);
    for (let i = 0; i < k.length; i++) { const x = i / 128 - 1; k[i] = Math.tanh(2.5 * x) / Math.tanh(2.5); }
    rosoa.curve = k;
    this.radio.connect(rosoa); rosoa.connect(lp); lp.connect(this.ulos);
    this.viime = {};
  }

  /** laji: valinta | liiku | hyokkaa | talo | peraanny | seis | osto; yks = the units ordered (for voice and tanks). */
  kuittaus(laji, yks = []) {
    const t = this.ctx.currentTime + 0.01;
    if (this.ctx.state !== 'running') return;
    if (t - (this.viime[laji] ?? -9) < (laji === 'valinta' ? 0.45 : 0.25)) return;
    this.viime[laji] = t;
    if (laji === 'osto') { this._metalli(t, 1900, 0.5); this._metalli(t + 0.07, 2900, 0.7); this._piippi(t + 0.14, 880, 0.09, -30); return; }
    const vaunu = yks.length > 0 && yks.every((u) => u.vaunu);
    this.a.soita('klikki', null, null, { voima: 0.6 });
    if (laji === 'hyokkaa') { this._piippi(t, 1250, 0.05, -26); this._piippi(t + 0.09, 940, 0.07, -26); this._metalli(t + 0.22, 1300, 0.9); this._metalli(t + 0.31, 900, 0.9); }
    if (laji === 'peraanny') [880, 700, 560].forEach((f, i) => this._piippi(t + i * 0.09, f, 0.08, -28));
    if (laji === 'seis') this._piippi(t, 620, 0.12, -27);
    if (laji === 'talo') { this._koputus(t + 0.16); this._koputus(t + 0.3); }
    if (vaunu) { if (laji !== 'valinta' || R() < 0.7) this._moottori(t, laji === 'seis' ? 0.7 : 1); return; }
    if (laji !== 'seis') this._varusteet(t + 0.05);
    if (laji === 'liiku') { this._askel(t + 0.2); this._askel(t + 0.42); }
    const tavut = HYMINA[laji];
    if (tavut && R() < 0.75) {
      const id = yks[0]?.ryhma?.id ?? yks[0]?.id ?? 0;                        // the same squad keeps its voice
      this._hymina(t + vali(0.06, 0.12), 108 + ((id * 37) % 46), tavut);
    }
  }

  /** A building changes hands: a warm rising fifth for ours, a falling one when we lose it. */
  talo(oma) {
    const t = this.ctx.currentTime + 0.15;
    const [a, b] = oma ? [392, 587.3] : [392, 261.6];
    this._piippi(t, a, 0.16, -26, 'triangle'); this._piippi(t + 0.17, b, 0.5, -25, 'triangle');
    this._piippi(t + 0.17, b * 2, 0.35, -38);
  }

  _solmut(lahde, t, loppu, ...ketju) {
    let edellinen = lahde;
    for (const n of ketju) { edellinen.connect(n); edellinen = n; }
    lahde.start(t); lahde.stop(loppu);
    lahde.onended = () => { lahde.disconnect(); for (const n of ketju.slice(0, -1)) n.disconnect(); ketju[ketju.length - 1].disconnect?.(); };
  }
  _vahvistus(t, taso, nousu, kesto) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(taso, t + nousu); g.gain.setTargetAtTime(0, t + Math.max(nousu, kesto * 0.6), kesto * 0.2);
    return g;
  }
  _piippi(t, f, kesto, db, tyyppi = 'sine') {
    const o = this.ctx.createOscillator(), g = this._vahvistus(t, dB(db), 0.006, kesto);
    o.type = tyyppi; o.frequency.value = f;
    o.connect(g); g.connect(this.ulos); o.start(t); o.stop(t + kesto * 2.5);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }
  _rapse(t, f, q, taso, kesto) {
    const ctx = this.ctx, s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = this._vahvistus(t, taso, 0.004, kesto);
    s.buffer = this.kohina; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    s.connect(bp); bp.connect(g); g.connect(this.ulos); s.start(t, R() * 0.5); s.stop(t + kesto * 2.5);
    s.onended = () => { s.disconnect(); bp.disconnect(); g.disconnect(); };
  }
  _metalli(t, f, voima) { this._rapse(t, f, 14, dB(-14) * voima, 0.035); this._rapse(t, f * 1.63, 18, dB(-18) * voima, 0.025); }
  _varusteet(t) { this._rapse(t, vali(2200, 3400), 1.2, dB(-27), 0.09); this._rapse(t + vali(0.08, 0.13), vali(1500, 2600), 1.5, dB(-29), 0.07); }
  _askel(t) { this._rapse(t, 140, 1.1, dB(-17), 0.08); this._rapse(t + 0.012, 1100, 0.8, dB(-30), 0.05); }
  _koputus(t) { this._rapse(t, 230, 5, dB(-12), 0.06); this._rapse(t, 620, 3, dB(-22), 0.035); }

  /** A wordless mumble: a buzzing source through two vowel formants, then through the radio. */
  _hymina(t, f0, tavut) {
    const ctx = this.ctx;
    let alku = t;
    for (const [kerroin, kesto] of tavut) {
      const o = ctx.createOscillator(), g = this._vahvistus(alku, dB(-19), 0.018, kesto);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * kerroin * 1.06, alku); o.frequency.linearRampToValueAtTime(f0 * kerroin * 0.95, alku + kesto);
      const muodot = [vali(480, 640), vali(1050, 1350)].map((f, i) => {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = i ? 7 : 4.5; bp.frequency.value = f;
        o.connect(bp); bp.connect(g); return bp;
      });
      g.connect(this.radio);
      o.start(alku); o.stop(alku + kesto * 2);
      o.onended = () => { o.disconnect(); for (const n of muodot) n.disconnect(); g.disconnect(); };
      alku += kesto + 0.02;
    }
    this._rapse(alku + 0.02, 1800, 0.7, dB(-33), 0.06);          // the squelch tail
  }

  /** Tank crews answer with the engine. */
  _moottori(t, korkeus) {
    const buf = this.a.puskurit.get('v2/vaunu_moottori_1');
    if (!buf) return;
    const s = this.ctx.createBufferSource(), g = this._vahvistus(t, dB(-19), 0.15, 1.1);
    s.buffer = buf; s.loop = true;
    s.playbackRate.setValueAtTime(0.9 * korkeus, t); s.playbackRate.linearRampToValueAtTime(1.35 * korkeus, t + 0.5); s.playbackRate.linearRampToValueAtTime(korkeus, t + 1.2);
    s.connect(g); g.connect(this.ulos); s.start(t); s.stop(t + 1.8);
    s.onended = () => { s.disconnect(); g.disconnect(); };
  }
}
