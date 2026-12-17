// Sirens and the helicopter of the emergency services (owned by the sound session). Whoever moves a vehicle calls
// aani.ajoneuvo(obj) every frame (obj: {x, z, tyyppi: 'poliisi' | 'paloauto' | 'ambulanssi', v, rikki}) or
// aani.kopteri(x, z); silence follows by itself when the calls stop. Recorded loops (v2/sireeni_*, v2/kopteri_*) with a
// doppler shift from the radial speed and the town's echo; a parked vehicle lets its siren wind down after a moment,
// one after another.

const dB = (x) => Math.pow(10, x / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = Math.random;
// loop, level dB (loops are normalised to -20 dBFS RMS), the level distance cannot take it under
const LAJIT = { poliisi: ['sireeni_poliisi', -2, 0.03], ambulanssi: ['sireeni_ambulanssi', -3, 0.03], paloauto: ['sireeni_paloauto', -2, 0.03], kopteri: ['kopteri', 2, 0.14] };

export class Ajoneuvoaanet {
  constructor(aani) { this.a = aani; this.lista = new Map(); }

  nahty(olio, avain = olio) {
    let o = this.lista.get(avain);
    if (!o) {
      if (this.lista.size >= 6 || this.a.ctx.state !== 'running') return;
      o = this._luo(olio.tyyppi || 'poliisi');
      if (!o) return;
      this.lista.set(avain, o);
    }
    o.olio = olio; o.nahty = performance.now();
  }

  _luo(tyyppi) {
    const a = this.a, ctx = a.ctx;
    const laji = /kopteri|heli/i.test(tyyppi) ? 'kopteri' : /palo/i.test(tyyppi) ? 'paloauto' : /ambu/i.test(tyyppi) ? 'ambulanssi' : 'poliisi';
    const [nimi, taso, lattia] = LAJIT[laji];
    const lista = [...a.puskurit.keys()].filter((n) => n.startsWith(`v2/${nimi}_`));
    if (!lista.length) return null;
    const s = ctx.createBufferSource(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), k = ctx.createGain();
    s.buffer = a.puskurit.get(lista[(R() * lista.length) | 0]); s.loop = true;
    g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 3000; k.gain.value = laji === 'kopteri' ? 0.15 : 0.3;
    s.connect(g); g.connect(lp); lp.connect(pan); pan.connect(a.bussit.ymparisto); lp.connect(k); k.connect(a.kaiut.kauko);
    s.start(ctx.currentTime, R() * s.buffer.duration);
    return { s, g, lp, pan, k, kopteri: laji === 'kopteri', taso: dB(taso), lattia, nopeus: laji === 'kopteri' ? 1 : 0.96 + R() * 0.08, seisoo: 0, viive: 1.5 + R() * 5, d: null, soi: 1 };
  }

  /** Every 0.2 s from aani.js. */
  paivita() {
    const a = this.a, t = a.ctx.currentTime, nyt = performance.now();
    for (const [avain, o] of this.lista) {
      const q = o.olio;
      if (nyt - o.nahty > 900 || q.rikki) {
        o.g.gain.setTargetAtTime(0, t, 0.3);
        if (o.loppu && nyt > o.loppu) { o.s.stop(); for (const n of [o.s, o.g, o.lp, o.pan, o.k]) n.disconnect(); this.lista.delete(avain); }
        o.loppu ??= nyt + 1800;
        continue;
      }
      o.loppu = undefined;
      const p = a._paikka(q.x, q.z);
      const vr = o.d === null ? 0 : clamp((p.dg - o.d) / 0.2, -40, 40);       // doppler: how fast the distance changes
      o.d = p.dg;
      // a parked car's siren winds down: pitch and level sink together
      if (!o.kopteri) { o.seisoo = Math.abs(q.v ?? 1) < 0.3 ? o.seisoo + 0.2 : 0; o.soi = o.seisoo > o.viive ? 0 : 1; }
      o.g.gain.setTargetAtTime(Math.max(p.g, o.lattia) * o.taso * o.soi, t, o.soi ? 0.25 : 0.5);
      o.s.playbackRate.setTargetAtTime(o.nopeus * a._r * (1 - vr / 343) * (o.soi ? 1 : 0.55), t, o.soi ? 0.15 : 0.6);
      o.lp.frequency.setTargetAtTime(clamp(p.fc * 1.5, 900, 7000), t, 0.25);
      o.pan.pan.setTargetAtTime(p.pan, t, 0.2);
    }
  }
}
