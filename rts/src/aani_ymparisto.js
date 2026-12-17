// The living suburb around the ear (owned by the sound session): traffic on Hj. Elomaan katu in the north, the trains on
// the line west of the blocks, wind between the facades, crows and gulls by day, dogs and a far siren by night, rain
// ticking on the window sills and the buzz of a street lamp. Synthesized or from files already in the game.
// Called by aani.js every 0.2 s. Everything goes into the ambience bus (paused = silent, mixer "Ympäristö").

import { kaukoisku } from './taivas.js';

const dB = (x) => Math.pow(10, x / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = Math.random;
const vali = (a, b) => a + R() * (b - a);

// map coordinates (x = east, z = south): the main road along the north edge
const TIE_Z = -325, TIE_X = [-300, 700];

export class Ymparisto {
  constructor(aani) {
    this.a = aani;
    const ctx = this.ctx = aani.ctx;
    this.ulos = aani.bussit.ymparisto;
    this.kohina = this._puskuri(4, (d) => { for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; });
    this.ruskea = this._puskuri(6, (d) => { let y = 0; for (let i = 0; i < d.length; i++) { y = (y + 0.02 * (R() * 2 - 1)) / 1.02; d[i] = y * 3.5; } });
    this.varikset = [0, 1, 2].map(() => this._varis());
    this.lokit = [0, 1].map(() => this._lokki());
    this.pellit = [0, 1, 2, 3, 4].map(() => this._pelti());
    this.liikenne = this._silmukka(this.ruskea, 'lowpass', 500, 0.5);
    this.tuuli1 = this._silmukka(this.kohina, 'bandpass', 380, 9);
    this.tuuli2 = this._silmukka(this.kohina, 'bandpass', 640, 12);
    this.lamppu = this._hurina();
    this.puuska = 0.5; this.aalto = 0.5;
    const t = this._aika();
    this.seur = { lintu: t + vali(3, 9), auto: t + vali(2, 8), koira: t + vali(20, 60), sireeni: t + vali(60, 180), sota: t + vali(4, 10), poliisi: t + vali(25, 70), halytys: t + vali(90, 200) };
    this.lamput = new Map();                       // 30 m grid of street lamps
    for (const v of aani.kartta?.pd?.valot || []) {
      const x = v.p[0], z = -v.p[1], k = `${Math.floor(x / 30)},${Math.floor(z / 30)}`;
      if (!this.lamput.has(k)) this.lamput.set(k, []);
      this.lamput.get(k).push({ x, z });
    }
  }

  _aika() { return this.a.peli ? this.a.peli.aika : this.ctx.currentTime; }
  _puskuri(s, taytto) {
    const b = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * s), this.ctx.sampleRate);
    taytto(b.getChannelData(0));
    return b;
  }
  _silmukka(puskuri, tyyppi, f, q) {
    const ctx = this.ctx, s = ctx.createBufferSource(), suodin = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = puskuri; s.loop = true; suodin.type = tyyppi; suodin.frequency.value = f; suodin.Q.value = q; g.gain.value = 0;
    s.connect(suodin); suodin.connect(g); g.connect(pan); pan.connect(this.ulos); s.start(0, R() * puskuri.duration);
    return { s, suodin, g, pan };
  }
  _hurina() {
    const ctx = this.ctx, o = ctx.createOscillator(), suodin = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    o.type = 'sawtooth'; o.frequency.value = 100; suodin.type = 'bandpass'; suodin.frequency.value = 700; suodin.Q.value = 1.4; g.gain.value = 0;
    o.connect(suodin); suodin.connect(g); g.connect(pan); pan.connect(this.ulos); o.start();
    return { g, pan };
  }

  // ------------------------------------------------------------------------------------------------ synthesized voices
  _huippu(d, p = 0.6) { let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < d.length; i++) d[i] *= p / (m || 1); }
  _resonaattori(x, f, leveys) {
    const sr = this.ctx.sampleRate, r = Math.exp(-Math.PI * leveys / sr), a1 = 2 * r * Math.cos(2 * Math.PI * f / sr), a2 = -r * r;
    const y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = (1 - r) * x[i] + a1 * (y[i - 1] || 0) + a2 * (y[i - 2] || 0);
    return y;
  }
  /** Hooded crow: 2-4 rough caws, a buzzing source through two formants. */
  _varis() {
    const sr = this.ctx.sampleRate, n = 2 + ((R() * 3) | 0), kesto = vali(0.22, 0.34), tauko = vali(0.1, 0.18);
    const x = new Float32Array(Math.floor(sr * (n * (kesto + tauko) + 0.1)));
    for (let k = 0; k < n; k++) {
      const i0 = Math.floor(sr * k * (kesto + tauko)), L = Math.floor(sr * kesto), f0 = vali(480, 560);
      let vaihe = 0;
      for (let i = 0; i < L; i++) {
        const u = i / L, t = i / sr;
        vaihe += f0 * (1.05 - 0.22 * u + 0.02 * (R() - 0.5)) / sr;
        const env = Math.min(1, u / 0.08) * Math.pow(1 - u, 0.6);
        x[i0 + i] = env * (0.65 + 0.35 * Math.sin(2 * Math.PI * 72 * t)) * ((vaihe % 1) * 2 - 1 + 0.7 * (R() * 2 - 1));
      }
    }
    const a = this._resonaattori(x, 1150, 220), b = this._resonaattori(x, 2150, 380);
    const buf = this.ctx.createBuffer(1, x.length, sr), d = buf.getChannelData(0);
    for (let i = 0; i < x.length; i++) d[i] = a[i] + 0.7 * b[i];
    this._huippu(d);
    return buf;
  }
  /** Herring gull: a falling series of "keow" cries. */
  _lokki() {
    const sr = this.ctx.sampleRate, n = 3 + ((R() * 3) | 0), x = new Float32Array(Math.floor(sr * (n * 0.46 + 0.3)));
    for (let k = 0; k < n; k++) {
      const i0 = Math.floor(sr * k * 0.46), L = Math.floor(sr * (k ? vali(0.24, 0.3) : 0.42)), huippu = vali(1300, 1550) * (1 - 0.03 * k);
      let vaihe = 0;
      for (let i = 0; i < L; i++) {
        const u = i / L, f = u < 0.25 ? huippu * (0.65 + 1.4 * u) : huippu * (1 - 0.42 * (u - 0.25));
        vaihe += 2 * Math.PI * f / sr;
        const env = Math.min(1, u / 0.1) * Math.pow(1 - u, 0.8) * (1 - 0.12 * k);
        x[i0 + i] = env * (Math.sin(vaihe) + 0.7 * Math.sin(2 * vaihe) + 0.45 * Math.sin(3 * vaihe) + 0.15 * (R() * 2 - 1));
      }
    }
    const a = this._resonaattori(x, 2600, 1400);
    const buf = this.ctx.createBuffer(1, x.length, sr), d = buf.getChannelData(0);
    for (let i = 0; i < x.length; i++) d[i] = x[i] * 0.25 + a[i];
    this._huippu(d);
    return buf;
  }
  /** One raindrop on a tin window sill: a few short metal modes. */
  _pelti() {
    const sr = this.ctx.sampleRate;
    const moodit = [0, 1, 2].map(() => ({ f: vali(1700, 5200), tau: vali(0.003, 0.012), g: vali(0.4, 1) }));
    return this._puskuri(0.06, (d) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        let y = (R() * 2 - 1) * Math.exp(-t / 0.0007);
        for (const m of moodit) y += m.g * Math.sin(2 * Math.PI * m.f * t) * Math.exp(-t / m.tau);
        d[i] = y * 0.25;
      }
    });
  }

  // ------------------------------------------------------------------------------------------------ frame (5 Hz)
  /** kova = how much fighting is going on (0..1); it pushes the everyday sounds away. */
  paivita(kova, sataa, yo) {
    const a = this.a, e = a.korva, t = this.ctx.currentTime, nyt = this._aika();
    if (a._tauko) return;
    const rauha = 1 - clamp(kova * 2.5, 0, 1), lahella = clamp(1 - (e.E - 90) / 320, 0.15, 1);
    this.puuska = clamp(this.puuska + (R() - 0.5) * 0.16, 0, 1);
    this.aalto = clamp(this.aalto + (R() - 0.5) * 0.08, 0, 1);

    // traffic: a low wash from the north, darker and weaker with distance
    const tx = clamp(e.x, TIE_X[0], TIE_X[1]), dt = Math.hypot(e.x - tx, e.z - TIE_Z, e.h);
    this.tieTaso = 1 / (1 + dt / 220);
    this.liikenne.g.gain.setTargetAtTime(dB(-25) * this.tieTaso * (yo ? 0.4 : 1) * (0.7 + 0.6 * this.aalto) * (0.45 + 0.55 * rauha), t, 0.6);
    this.liikenne.suodin.frequency.setTargetAtTime(clamp(900 - dt, 260, 800) * (sataa ? 1.5 : 1), t, 0.6);
    this.liikenne.pan.pan.setTargetAtTime(this._pan(tx, TIE_Z) * 0.7, t, 0.4);
    if (nyt > this.seur.auto) { this.seur.auto = nyt + (yo ? vali(25, 70) : vali(7, 22)); this._ohiajo(dt, sataa); }

    // wind squeezing between the blocks: two narrow bands that wander with the gusts
    const suljettu = a._solu ? a._solu.suljettu : 0.3;
    const tuuli = dB(sataa ? -19 : -24) * (0.25 + suljettu) * lahella * (0.5 + 0.5 * rauha) * this.puuska * this.puuska;
    this.tuuli1.g.gain.setTargetAtTime(tuuli, t, 0.7);
    this.tuuli2.g.gain.setTargetAtTime(tuuli * 0.6 * this.aalto, t, 0.9);
    this.tuuli1.suodin.frequency.setTargetAtTime(300 + 260 * this.puuska, t, 0.8);
    this.tuuli2.suodin.frequency.setTargetAtTime(520 + 420 * this.aalto, t, 1);

    if (nyt > this.seur.lintu) {
      this.seur.lintu = nyt + vali(6, 17);
      if (!yo && rauha > 0.6) this._linnut(sataa);
    }
    if (nyt > this.seur.koira) {
      this.seur.koira = nyt + (yo ? vali(25, 70) : vali(50, 130));
      if (rauha > 0.4) { const s = R() * 6.283, d = vali(90, 210); a.soita('koira', e.x + Math.cos(s) * d, e.z + Math.sin(s) * d, { voima: 0.8 }); }
    }
    if (nyt > this.seur.sireeni) {
      this.seur.sireeni = nyt + vali(150, 330);
      if (yo && rauha > 0.6) this._kaukoSireeni();
    }
    this._kaukosota(nyt, kova, yo);
    this._juna(nyt, t, rauha);
    this._pelastyneet();
    if (sataa) this._sadePellit(t, lahella);
    this._lamppu(t, yo, lahella, rauha);
  }

  _pan(x, z) {
    const e = this.a.korva, oikea = (x - e.x) * Math.cos(e.kierto) - (z - e.z) * Math.sin(e.kierto);
    return clamp(oikea / Math.max(60, Math.hypot(x - e.x, z - e.z)), -0.9, 0.9);
  }

  /** A car passes on the main road: a swelling rush that pans across. */
  _ohiajo(d, sataa) {
    const ctx = this.ctx, t = ctx.currentTime, kesto = vali(4, 6.5), taso = dB(sataa ? -17 : -20) / (1 + d / 120);
    if (taso < 0.004) return;
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = sataa ? this.kohina : this.ruskea; s.loop = true; bp.type = 'bandpass'; bp.Q.value = 0.7;
    const f = sataa ? 1700 : clamp(800 - d, 220, 600), suunta = R() < 0.5 ? -1 : 1;
    bp.frequency.setValueAtTime(f * 0.7, t); bp.frequency.linearRampToValueAtTime(f * 1.25, t + kesto * 0.45); bp.frequency.linearRampToValueAtTime(f * 0.6, t + kesto);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(taso, t + kesto * 0.45); g.gain.linearRampToValueAtTime(0, t + kesto);
    pan.pan.setValueAtTime(-0.8 * suunta, t); pan.pan.linearRampToValueAtTime(0.8 * suunta, t + kesto);
    s.connect(bp); bp.connect(g); g.connect(pan); pan.connect(this.ulos); s.start(t, R() * 3); s.stop(t + kesto + 0.1);
    s.onended = () => { for (const n of [s, bp, g, pan]) n.disconnect(); };
  }

  /**
   * Crows (sometimes answering each other) and now and then gulls. With the visible flocks (elava.js) the calls come from
   * them; without, from somewhere around the yard.
   */
  _linnut(sataa) {
    const a = this.a, e = a.korva, parvet = window.PELTOSAARI?.elava?.linnut?.parvet;
    let x, z, lokki;
    if (parvet) {
      const lahella = parvet.map((p) => ({ p, ...this._parvi(p) })).filter((q) => q.p.tila !== 'pako' && Math.hypot(q.x - e.x, q.z - e.z) < 160);
      if (!lahella.length) return;
      const q = lahella[(R() * lahella.length) | 0];
      x = q.x; z = q.z; lokki = q.p.lokki;
    } else {
      const s = R() * 6.283, d = vali(20, 95);
      x = e.x + Math.cos(s) * d; z = e.z + Math.sin(s) * d; lokki = R() < 0.22;
    }
    this._huuto(x, z, lokki, 0, sataa ? 0.6 : 1);
    if (!lokki && R() < 0.45) this._huuto(x + vali(-6, 6), z + vali(-6, 6), false, vali(1.2, 2.6), 0.75);
  }

  _parvi(p) { return p.tila === 'maassa' ? { x: p.x, z: p.z } : { x: p.kx, z: p.kz }; }

  _huuto(x, z, lokki, viive, voima, nopeus = 1) {
    const a = this.a, p = a._paikka(x, z), lista = lokki ? this.lokit : this.varikset;
    a._aani(lista[(R() * lista.length) | 0], p, { avain: '_lintu', bussi: 'ymparisto', gain: p.g * dB(lokki ? -17 : -13) * voima, nopeus: nopeus * vali(0.92, 1.08), viive, heij: 0.9, kaiku: 0.6, prio: 1 });
  }

  /** A flock takes off in fright: a clatter of wings and alarmed calls. */
  _pelastyneet() {
    const parvet = window.PELTOSAARI?.elava?.linnut?.parvet;
    if (!parvet) return;
    const e = this.a.korva;
    for (const p of parvet) {
      const pako = p.tila === 'pako';
      if (pako && !p._aaniPako) {
        const { x, z } = this._parvi(p), d = Math.hypot(x - e.x, z - e.z);
        if (d < 110 && this.a._paikka(x, z).g > 0.02) {
          this._siivet(x, z, d, p.n);
          this._huuto(x, z, p.lokki, vali(0.1, 0.4), 1, 1.12);
          if (R() < 0.6) this._huuto(x, z, p.lokki, vali(0.7, 1.4), 0.8, 1.15);
        }
      }
      p._aaniPako = pako;
    }
  }

  _siivet(x, z, d, n) {
    const ctx = this.ctx, t = ctx.currentTime, taso = dB(-19) / (1 + d / 30), pan = ctx.createStereoPanner();
    pan.pan.value = this._pan(x, z); pan.connect(this.ulos);
    for (let i = 0; i < Math.min(28, n * 3); i++) {
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), t0 = t + Math.pow(R(), 1.6) * 1.3;
      s.buffer = this.kohina; bp.type = 'bandpass'; bp.frequency.value = vali(700, 1900); bp.Q.value = 1.1;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(taso * vali(0.4, 1) * (1 - (t0 - t) / 1.8), t0 + 0.012); g.gain.linearRampToValueAtTime(0, t0 + 0.05);
      s.connect(bp); bp.connect(g); g.connect(pan); s.start(t0, R() * 3); s.stop(t0 + 0.07);
      s.onended = () => { s.disconnect(); bp.disconnect(); g.disconnect(); };
    }
    setTimeout(() => pan.disconnect(), 2500);
  }

  /** Far away something has happened again: a siren rises and dies somewhere in town. */
  _kaukoSireeni() {
    const ctx = this.ctx, t = ctx.currentTime;
    const buf = this.a.puskurit.get('v2/sireeni_1') || this.a.puskurit.get('v2/sireeni_2');
    if (!buf) return;
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), k = ctx.createGain();
    s.buffer = buf; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 1100; pan.pan.value = vali(-0.7, 0.7); k.gain.value = 0.8;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(dB(-31), t + 5); g.gain.setTargetAtTime(0, t + 9, 3);
    s.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.ulos); g.connect(k); k.connect(this.a.kaiut.kauko);
    s.start(t); s.stop(t + 22);
    s.onended = () => { for (const n of [s, lp, g, pan, k]) n.disconnect(); };
  }

  /**
   * The war never stops somewhere else in town: rifle and machine-gun bursts, mortars and bombs beyond the blocks, police
   * sirens, now and then an air-raid howl, shouting without words. Busier at night and when the fight is on.
   */
  _kaukosota(nyt, kova, yo) {
    if (nyt > this.seur.sota) {
      this.seur.sota = nyt + vali(2.5, 9) * (yo ? 0.75 : 1) * (1 - 0.35 * kova) * (1 + 1.2 * clamp(1 - kova * 2.5, 0, 1));   // peace: sparser, the suburb's own quiet between
      // [bank key or file, weight, level dB, lowpass Hz, repeats]
      const valinta = [
        ['rk_sarja_kauko', 4, -17, 2600, 3], ['kk_sarja_kauko', 2.5, -17, 2400, 2], ['rk_keski_takana', 2, -19, 2000, 5],
        ['rajahdys_kauko', 2.5, -15, 900, 1], ['rajahdys_iso_kauko', 1, -13, 600, 1],
        ['tykki_kauko', 1.2, -16, 900, 2], ['grad_iskusarja_kauko', 0.5, -14, 800, 1], ['vihu_karjunta', 0.5, -24, 1500, 1],
        ['rynnakko', 0.35, -26, 1400, 1], ['auto_tankki', 0.4, -20, 900, 1], ['jyly_kauko', 1.2, -14, 700, 1],
      ];
      let r = R() * valinta.reduce((q, v) => q + v[1], 0), k = valinta[0];
      for (const v of valinta) { r -= v[1]; if (r <= 0) { k = v; break; } }
      const [nimi, , taso, fc, toisto] = k, suunta = vali(-0.85, 0.85), syvyys = vali(0.45, 1);
      // a heavy hit beyond the blocks flashes on the sky first (taivas.js), its sound follows
      let viive = /^(rajahdys|tykki|grad|jyly)/.test(nimi) ? kaukoisku(suunta, 1400 - 1050 * syvyys) : 0;
      for (let i = 0, n = 1 + ((R() * toisto) | 0); i < n; i++) {
        this._kaukaa(this._puskurit(nimi), taso - 7 * (1 - syvyys) + vali(-3, 1), fc * syvyys, suunta + vali(-0.1, 0.1), viive);
        viive += nimi === 'rk_keski_takana' ? vali(0.08, 0.3) : vali(0.5, 2);
      }
    }
    if (nyt > this.seur.poliisi) {
      this.seur.poliisi = nyt + (yo ? vali(35, 90) : vali(70, 160));
      this._kaukaa(this._puskurit('poliisi_sireeni'), -19 + vali(-4, 1), 2200, vali(-0.8, 0.8), 0, 2.5);
    }
    if (nyt > this.seur.halytys) {
      this.seur.halytys = nyt + vali(140, 320);
      if (kova > 0.15 || yo) this._kaukaa(this._puskurit(R() < 0.6 ? 'ilmahalytys' : 'autohalytin'), -20, 1500, vali(-0.8, 0.8), 0, 3);
    }
  }

  /** A random loaded file of a bank key (all its layers' files) or of the V2 batch by name. */
  _puskurit(nimi) {
    this._pankki || (this._pankki = new Map());
    let lista = this._pankki.get(nimi);
    if (!lista || !lista.length) {
      lista = [...this.a.puskurit.keys()].filter((n) => n.replace(/^.*\//, '').replace(/_\d+$/, '') === nimi);
      this._pankki.set(nimi, lista);
    }
    return this.a.puskurit.get(lista[(R() * lista.length) | 0]);
  }

  /** One far event: muffled, placed in the stereo picture, mostly reverb of the town. */
  _kaukaa(buf, taso, fc, pan, viive = 0, nousu = 0.01) {
    if (!buf) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.02 + viive;
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), k = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = vali(0.9, 1.05) * this.a._r;
    lp.type = 'lowpass'; lp.frequency.value = fc; lp.Q.value = 0.4; p.pan.value = clamp(pan, -0.95, 0.95); k.gain.value = 0.7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(dB(taso), t + nousu);
    s.connect(lp); lp.connect(g); g.connect(p); p.connect(this.ulos); g.connect(k); k.connect(this.a.kaiut.kauko);
    s.start(t);
    s.onended = () => { for (const n of [s, lp, g, p, k]) n.disconnect(); };
  }

  /**
   * The trains you see (ymparisto.js, west of the map): a rumble and the clack of the wheel pairs follow the nearest wagon,
   * and the recorded pass-by plays once when a train comes close.
   */
  _juna(nyt, t, rauha) {
    const j = window.PELTOSAARI?.ymp?.juna, e = this.a.korva;
    if (!this.kiskot) {
      if (!j) return;
      this.jyrina = this._silmukka(this.ruskea, 'lowpass', 300, 0.7);
      this.kiskot = this._silmukka(this._kolkutus(), 'lowpass', 2500, 0.5);
    }
    let paras = null, min = 1e9;
    if (j?.liikkeella) for (const v of j.vaunut) {
      if (!v.visible) continue;
      const d = Math.hypot(v.position.x - e.x, v.position.z - e.z);
      if (d < min) { min = d; paras = v.position; }
    }
    const d = paras ? Math.hypot(min, e.h) : 1e9, taso = paras ? (0.45 + 0.55 * rauha) / (1 + Math.pow(d / 150, 1.6)) : 0;
    this.jyrina.g.gain.setTargetAtTime(dB(-12) * taso, t, 0.5);
    this.kiskot.g.gain.setTargetAtTime(dB(-17) * taso / (1 + d / 250), t, 0.5);
    if (!paras) return;
    const pan = this._pan(paras.x, paras.z);
    this.jyrina.suodin.frequency.setTargetAtTime(clamp(900 - d * 2, 180, 700), t, 0.4);
    this.kiskot.suodin.frequency.setTargetAtTime(clamp(7000 / (1 + d / 90), 700, 6000), t, 0.4);
    this.kiskot.s.playbackRate.setTargetAtTime(j.nopeus / 20, t, 0.5);      // one 20 m wagon per loop second
    this.jyrina.pan.pan.setTargetAtTime(pan, t, 0.3);
    this.kiskot.pan.pan.setTargetAtTime(pan, t, 0.3);
    if (this.junaKerta !== j.kerta && d < 260 && rauha > 0.3) {
      this.junaKerta = j.kerta;
      const buf = this.a.puskurit.get('v2/ymparisto_juna_' + (1 + (j.kerta % 2))) || this.a.puskurit.get('v2/ymparisto_juna_1');
      if (!buf) return;
      const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
      s.buffer = buf; g.gain.value = dB(-14) / (1 + d / 220); p.pan.value = pan;
      s.connect(g); g.connect(p); p.connect(this.ulos); s.start(t);
      s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); };
    }
  }

  /** One second of wheels over rail joints: two bogies, two axles each. */
  _kolkutus() {
    const sr = this.ctx.sampleRate;
    return this._puskuri(1, (d) => {
      for (const [alku, g] of [[0.02, 1], [0.13, 0.8], [0.52, 0.95], [0.63, 0.75]]) {
        const i0 = Math.floor(alku * sr);
        for (let i = 0; i < sr * 0.08; i++) {
          const t = i / sr;
          d[i0 + i] += g * ((R() * 2 - 1) * Math.exp(-t / 0.006) * 0.5 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.018) + 0.3 * Math.sin(2 * Math.PI * 1450 * t) * Math.exp(-t / 0.009)) * 0.45;
        }
      }
    });
  }

  /** Drops ticking on the tin sills of the nearest walls. */
  _sadePellit(t, lahella) {
    const a = this.a, e = a.korva;
    if (lahella < 0.3 || !a.kartta) return;
    const nyt = this._aika();
    if (!this.seinat || nyt > this.seur.seinat || Math.hypot(e.x - this.seinatKohta.x, e.z - this.seinatKohta.z) > 8) {
      this.seur.seinat = nyt + 3; this.seinatKohta = { x: e.x, z: e.z };
      this.seinat = [];
      for (const tl of a.kartta.taloLista) {
        const b = tl.bbox, x = clamp(e.x, b.x0, b.x1), z = clamp(e.z, b.z0, b.z1);
        if (!tl.romahtanut && Math.hypot(x - e.x, z - e.z) < 45) this.seinat.push({ x, z });
      }
    }
    if (!this.seinat.length) return;
    const ctx = this.ctx;
    for (let i = 0, n = 1 + ((R() * 3) | 0); i < n; i++) {
      const q = this.seinat[(R() * this.seinat.length) | 0], x = q.x + vali(-6, 6), z = q.z + vali(-6, 6);
      const s = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner();
      s.buffer = this.pellit[(R() * this.pellit.length) | 0]; s.playbackRate.value = vali(0.85, 1.2);
      g.gain.value = dB(-19) * vali(0.3, 1) * lahella / (1 + Math.hypot(x - e.x, z - e.z) / 14);
      pan.pan.value = this._pan(x, z);
      s.connect(g); g.connect(pan); pan.connect(this.ulos); s.start(t + R() * 0.2);
      s.onended = () => { s.disconnect(); g.disconnect(); pan.disconnect(); };
    }
  }

  _lamppu(t, yo, lahella, rauha) {
    const e = this.a.korva;
    let paras = null, min = 20;
    if (yo && lahella > 0.6 && !this.a._pimea) {
      const cx = Math.floor(e.x / 30), cz = Math.floor(e.z / 30);
      for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const v of this.lamput.get(`${cx + i},${cz + k}`) || []) {
        const d = Math.hypot(v.x - e.x, v.z - e.z);
        if (d < min) { min = d; paras = v; }
      }
    }
    this.lamppu.g.gain.setTargetAtTime(paras ? dB(-41) * (1 - min / 20) * lahella * rauha : 0, t, 0.4);
    if (paras) this.lamppu.pan.pan.setTargetAtTime(this._pan(paras.x, paras.z), t, 0.2);
  }
}
