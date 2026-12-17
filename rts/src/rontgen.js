// Structure x-ray (IDEAT.md #3), hold § (the key left of 1; X is the smoke screen): buildings turn into a dark
// blueprint, floors and bays drawn as glowing lines in the colour of what is left of them (cyan whole, yellow weak,
// red about to go), holes burning at the rim, the load-bearing columns of the towers standing out through the walls
// (red when broken). The building under the cursor reports its strength, its columns and where it would fall.
import * as THREE from 'three';
import { TORNI } from './saannot.js';

export const RONTGEN = { value: 0 };   // shared by every building material (tuho.js patchaa)

/** Header and colour-pass GLSL for tuho.js. Needs vMaailma, uLasku, uKunto, reuna (hole distance), murtuma. */
export const RONTGEN_YLA = `uniform float uRontgen; uniform float uKunto; float rontgenHehku = 0.0; vec3 rontgenVari = vec3(0.0);`;
export const RONTGEN_VARI = `
  if (uRontgen > 0.0) {
    vec3 lp = vec3(vMaailma.x, vMaailma.y + uLasku, vMaailma.z);
    vec3 lampo = uKunto > 0.5 ? mix(vec3(1.0, 0.75, 0.1), vec3(0.2, 0.85, 1.0), (uKunto - 0.5) * 2.0) : mix(vec3(1.0, 0.12, 0.05), vec3(1.0, 0.75, 0.1), uKunto * 2.0);
    float kerros = 1.0 - smoothstep(0.0, 0.07, abs(fract(lp.y / 2.9 + 0.5) - 0.5) * 2.9);
    float ruutu = 1.0 - smoothstep(0.0, 0.05, min(abs(fract(lp.x / 3.2 + 0.5) - 0.5), abs(fract(lp.z / 3.2 + 0.5) - 0.5)) * 3.2);
    float reika = 1.0 - smoothstep(0.0, 0.5, reuna);
    float halkeama = 1.0 - smoothstep(0.0, 1.2, murtuma);
    rontgenHehku = max(max(kerros, ruutu * 0.45), max(reika, halkeama) * 1.4);
    rontgenVari = mix(lampo, vec3(1.0, 0.3, 0.08), max(reika, halkeama));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.025, 0.045) + lampo * 0.025, uRontgen);
  }`;
export const RONTGEN_HEHKU = `
  if (uRontgen > 0.0) totalEmissiveRadiance = mix(totalEmissiveRadiance, rontgenVari * rontgenHehku * 1.6, uRontgen);`;

const PUOLI = { 'itään': 'itäpuoli', 'länteen': 'länsipuoli', 'pohjoiseen': 'pohjoispuoli', 'etelään': 'eteläpuoli' };

export class Rontgen {
  constructor(tuho, scene) {
    this.T = tuho; this.paalla = false; this._t = performance.now();
    addEventListener('keydown', (e) => { if (e.code === 'Backquote' && e.target.tagName !== 'INPUT') { this.paalla = true; e.preventDefault(); } });
    addEventListener('keyup', (e) => { if (e.code === 'Backquote') this.paalla = false; });
    addEventListener('blur', () => { this.paalla = false; });
    addEventListener('mousemove', (e) => { this.hx = e.clientX; this.hy = e.clientY; });
    // the columns, seen through everything
    const n = TORNI.talot.length * 6;
    this.pylvaat = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.32, 3.4, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }), n);
    this.pylvaat.count = 0; this.pylvaat.renderOrder = 20; this.pylvaat.frustumCulled = false;
    scene.add(this.pylvaat);
    this.teksti = document.createElement('div');
    Object.assign(this.teksti.style, { position: 'fixed', pointerEvents: 'none', zIndex: 40, font: '600 12px/1.45 ui-monospace, Menlo, monospace', color: '#cfe9ff',
      background: 'rgba(4,10,18,0.78)', border: '1px solid rgba(90,170,230,0.45)', padding: '6px 9px', whiteSpace: 'pre', display: 'none', letterSpacing: '0.02em' });
    document.body.appendChild(this.teksti);
    this._m = new THREE.Matrix4(); this._c = new THREE.Color();
  }

  /** Where the building leans if it goes: the same weighing as sortuma.js tapa(), without deciding anything. */
  _suunta(t) {
    const b = t.bbox, hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2, c = (v) => Math.max(-1, Math.min(1, v));
    let vx = 0, vz = 0, p = 0;
    for (const h of t.reiat) { const w = h.s * Math.max(0.25, Math.min(1.25, 1.25 - h.y / t.korkeus)); vx += w * c((h.x - t.x) / hx); vz += w * c((h.z - t.z) / hz); p += w; }
    for (const a of t.ankkurit || []) if (a.hp <= 0) { vx += 3.5 * (a.x - t.x) / hx; vz += 3.5 * (a.z - t.z) / hz; p += 3.5; }
    if (!p) return null;
    const eps = Math.hypot(vx, vz) / p;
    const nimi = Math.abs(vx) >= Math.abs(vz) ? (vx > 0 ? 'itään' : 'länteen') : (vz < 0 ? 'pohjoiseen' : 'etelään');
    return { nimi, eps, paino: p, kaatuu: t.korkeus >= TORNI.kaatuu_korkeus && t.yla.length > 0 && p >= TORNI.kaatuu_paino && eps > TORNI.kaatuu_epasym };
  }

  paivita() {
    const nyt = performance.now(), dt = Math.min(0.1, (nyt - this._t) / 1000); this._t = nyt;   // works while paused too
    const v = RONTGEN.value = Math.max(0, Math.min(1, RONTGEN.value + (this.paalla ? 5 : -4) * dt));
    for (const t of this.T.k.taloLista) if (t.u.uKunto) t.u.uKunto.value = Math.max(0, t.hp / t.hpMax);
    // columns
    let n = 0;
    if (v > 0) for (const t of this.T.sortuma.tornit) {
      if (t.romahtanut) continue;
      for (const a of t.ankkurit) {
        const k = Math.max(0, a.hp / TORNI.ankkuri_hp);
        this.pylvaat.setMatrixAt(n, this._m.makeScale(1, a.hp > 0 ? 1 : 0.35, 1).setPosition(a.x, a.hp > 0 ? 1.7 : 0.6, a.z));
        this.pylvaat.setColorAt(n++, a.hp > 0 ? this._c.setRGB(1.6 - k * 1.4, 0.4 + k * 1.2, 0.25 + k * 1.6) : this._c.setRGB(1.8, 0.1, 0.05));
      }
    }
    this.pylvaat.count = n; this.pylvaat.material.opacity = v * 0.85;
    if (n) { this.pylvaat.instanceMatrix.needsUpdate = true; this.pylvaat.instanceColor.needsUpdate = true; }
    // the building under the cursor
    const P = typeof window !== 'undefined' ? window.PELTOSAARI : null;
    const o = v > 0.5 && this.hx !== undefined ? P?.rtsk?.osoita?.(this.hx, this.hy) : null, t = o?.talo;
    if (!t || t.romahtanut) { this.teksti.style.display = 'none'; return; }
    const rivit = [`${t.nimi || t.id}  ${t.id}`, `kesto      ${Math.max(0, Math.round(t.hp / t.hpMax * 100))} %`];
    if (t.ankkurit) rivit.push(`kantavat   ${t.ankkurit.filter((a) => a.hp > 0).length}/${t.ankkurit.length}${t._pettaa ? '  PETTÄÄ' : ''}`);
    if (t.palat?.length) rivit.push(`sortunut   ${Math.round((t.poisOsuus || 0) * 100)} %`);
    if (t.palot?.length) rivit.push(`palaa      ${t.palot.length} pesäkettä`);
    const s = this._suunta(t);
    if (s && s.kaatuu) rivit.push(`kaatuu     ${s.nimi.toUpperCase()}`);
    else if (s && s.eps > 0.25) rivit.push(`heikoin    ${PUOLI[s.nimi]}`);
    if (t.ankkurit && !t._pettaa) rivit.push(`vinkki     maantaso: ${t.ankkurit.filter((a) => a.hp <= 0).length < 3 ? 'pylväät' : 'vielä yksi pylväs'}`);
    this.teksti.textContent = rivit.join('\n');
    Object.assign(this.teksti.style, { display: 'block', left: `${this.hx + 18}px`, top: `${this.hy + 14}px`, opacity: String(Math.min(1, (v - 0.5) * 3)) });
  }
}
