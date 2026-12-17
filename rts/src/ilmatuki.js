// Air weapons added on top of the game (loaded from index.html like puolustus.js): the guided missile (key ,) and the
// armed UAV view (key -). This file hooks into the running game through public methods on the instances:
// tuho.paivita (game-time clock), rtsk.paivita (camera), elokuva.kerroin (slow motion), jalki.piirra (thermal view).
import * as THREE from 'three';
import { RAJAHTEET } from './saannot.js';
import { Sirpaleet } from './sirpaleet.js';
import { Ohjus } from './ohjus.js';
import { Lampo } from './lampo.js';
import { Drooni } from './drooni.js';
import { Iskukamera, iskutehoste } from './iskukamera.js';

Object.assign(RAJAHTEET, {
  ohjus:    { sade: 12,  vahinko: 230, talo: 2600, reika: 4.6, voima: 2.2,  ajoneuvo: 900 },
  hellfire: { sade: 7.5, vahinko: 200, talo: 700,  reika: 2.4, voima: 1.5,  ajoneuvo: 800 },
  tykki30:  { sade: 3.2, vahinko: 80,  talo: 55,   reika: 0.55, voima: 0.22, ajoneuvo: 55 },
});
const HINNAT = { ohjus: { nimi: 'Ohjus', hinta: 300, lataus: 60, nappi: ',' }, drooni: { nimi: 'UAV · Hellfire', hinta: 350, lataus: 100, nappi: '-' } };
const IKONIT = {
  ohjus: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 3c-3 .4-5.6 1.8-7.6 3.8L7 13.2l3.8 3.8 6.4-6.4c2-2 3.4-4.6 3.8-7.6zM6.3 14l-3 .8 2.2 1.1zM10 17.7l-.8 3-1.1-2.2zM5.6 16.9l1.5 1.5L3 21z"/></svg>',
  drooni: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4v12M2 11h20M8.5 19.5L12 16l3.5 3.5"/><circle cx="12" cy="6" r="1.6" fill="currentColor"/></svg>',
};

function kaynnista(P) {
  const jalki = P.elokuva.jalki;
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'ilmatuki.css' });
  document.head.appendChild(css);
  const sirpaleet = new Sirpaleet({ scene: P.scene, ef: P.ef, navi: P.navi });
  const lampo = new Lampo(P.renderer, P.scene, P.peli);
  const tila = { aj: { ohjus: 0, drooni: 0 }, aika: 0, tahtaa: false, talletus: null };

  // ---------------------------------------------------------------- camera handover
  const talleta = () => { tila.talletus ||= { kx: P.rtsk.kohde.x, kz: P.rtsk.kohde.z, varjo: { ...P.rtsk.varjo }, sumu: P.rtsk.sumuEtaisyys }; };
  const palauta = () => {
    const t = tila.talletus; tila.talletus = null;
    if (t) { P.rtsk.kohde.set(t.kx, 0, t.kz); Object.assign(P.rtsk.varjo, t.varjo); P.rtsk.sumuEtaisyys = t.sumu; }
    P.kamera.fov = 30; P.kamera.updateProjectionMatrix();
    P.rtsk.napit.clear();
  };
  const ohjus = new Ohjus({
    P, sirpaleet,
    kameraAlkoi: () => { talleta(); document.body.classList.add('ohjuskamera'); },
    kameraPaattyi: () => { document.body.classList.remove('ohjuskamera'); elokuvaPalkit.hidden = true; palauta(); },
  });
  const drooni = new Drooni({ P, sirpaleet, lampo, drooniPaattyi: (k) => { palauta(); P.rtsk.katso(k.x, k.z); } });

  // the called strikes (iskut.js): spectacle on every hit, a follow camera for the player's own
  const iskukamera = new Iskukamera({
    P,
    varattu: () => drooni.paalla || ohjus.kamera || P.elokuva.paalla || !!P.peli.loppu,
    himmenna: () => ohjus._himmenna(),
    alkoi: () => { talleta(); peru(); document.body.classList.add('ohjuskamera'); elokuvaPalkit.hidden = false; },
    paattyi: () => { document.body.classList.remove('ohjuskamera'); elokuvaPalkit.hidden = true; palauta(); },
  });
  const iskut = P.peli.iskut;
  iskut.tehoste = (laji, p, d, talo, vaihe) => {
    iskutehoste({ P, sirpaleet, ohjus }, laji, p, d, talo, vaihe);
    if (iskukamera.kamera) ohjus._himmenna();
  };
  iskut.onKone = (laji, puoli, k, x, z) => iskukamera.alku(laji, puoli, k, x, z);
  iskut.onPommi = (pommi, k) => iskukamera.pommiAlas(pommi, k);
  iskut.onOsuma = (laji, x, y, z) => iskukamera.osuma(x, z);

  const tuhoPaivita = P.tuho.paivita.bind(P.tuho);
  P.tuho.paivita = (dt) => {
    tuhoPaivita(dt);
    ohjus.paivita(dt);
    drooni.paivita(dt);
    sirpaleet.paivita(dt);
    paivitaNapit();
  };
  const rtskPaivita = P.rtsk.paivita.bind(P.rtsk);
  P.rtsk.paivita = (dt, tarisee) => {
    if (drooni.paalla) drooni.ajaKameraa(dt, P.kamera, P.rtsk);
    else if (!ohjus.ajaKameraa(dt, P.kamera, P.rtsk) && !iskukamera.ajaKameraa(dt, P.kamera, P.rtsk)) rtskPaivita(dt, tarisee);
  };
  const kerroin = P.elokuva.kerroin.bind(P.elokuva);
  P.elokuva.kerroin = (dt) => {
    const h = ohjus.kamera ? ohjus.hidastus : iskukamera.kamera ? iskukamera.hidastus : 1;
    if (P.fys) P.fys.world.timestep = Math.max(1 / 240, h / 60);   // physics stays smooth in slow motion
    return kerroin(dt) * h;
  };
  // the destruction replay (uusinta.js) stays out of the way while these weapons show the hit themselves
  const uusinta = P.uusinta;
  if (uusinta?.tapahtuma) {
    const tapahtuma = uusinta.tapahtuma.bind(uusinta);
    uusinta.tapahtuma = (...a) => { if (!ohjus.kamera && !drooni.paalla && !iskukamera.kamera) tapahtuma(...a); };
  }
  const piirra = jalki.piirra.bind(jalki);
  jalki.piirra = (scene, kamera, aika, ef) => (drooni.paalla ? lampo.piirra(scene, kamera, aika, ef) : piirra(scene, kamera, aika, ef));

  // ---------------------------------------------------------------- buttons, costs, cooldowns
  const tuki = document.getElementById('tuki');
  const otsake = Object.assign(document.createElement('div'), { className: 'otsake', textContent: 'ILMA-ASEET' });
  const kortit = Object.assign(document.createElement('div'), { className: 'kortit', id: 'ilma' });
  kortit.innerHTML = Object.entries(HINNAT).map(([k, v]) => `<button class="kortti" data-ilma="${k}" title="${v.nimi} (${v.nappi})">
    <span class="ik">${IKONIT[k]}</span><span class="ni">${v.nimi}</span><span class="hi">${v.hinta}</span><span class="na">${v.nappi}</span><span class="aj"></span></button>`).join('');
  tuki.after(otsake, kortit);
  kortit.querySelectorAll('[data-ilma]').forEach((b) => b.addEventListener('click', () => { b.blur(); kaynnistaAse(b.dataset.ilma); }));

  function paivitaNapit() {
    const peli = P.peli, dt = Math.max(0, peli.aika - tila.aika);
    tila.aika = peli.aika;
    for (const k in tila.aj) tila.aj[k] = Math.max(0, tila.aj[k] - dt);
    for (const b of kortit.children) {
      const k = b.dataset.ilma, v = HINNAT[k], aj = tila.aj[k];
      const pois = !peli.hiekka && (peli.puolet[0].tarvikkeet < v.hinta || aj > 0);
      if (b.disabled !== pois) b.disabled = pois;
      const hinta = peli.hiekka ? 'VAPAA' : String(v.hinta), hi = b.querySelector('.hi');
      if (hi.textContent !== hinta) hi.textContent = hinta;
      b.querySelector('.aj').style.height = `${peli.hiekka ? 0 : aj / v.lataus * 100}%`;
      b.classList.toggle('valittu', k === 'ohjus' && tila.tahtaa);
    }
  }

  const saa = (k) => {
    const peli = P.peli, v = HINNAT[k];
    if (peli.hiekka) return true;
    if (tila.aj[k] > 0) { peli.viesti(`${v.nimi} latautuu (${Math.ceil(tila.aj[k])} s)`, 0); return false; }
    if (peli.puolet[0].tarvikkeet < v.hinta) { peli.viesti(`${v.nimi}: tarvitaan ${v.hinta} tarviketta`, 0); return false; }
    return true;
  };
  const maksa = (k) => { if (!P.peli.hiekka) { P.peli.puolet[0].tarvikkeet -= HINNAT[k].hinta; tila.aj[k] = HINNAT[k].lataus; } };
  const estetty = () => iskukamera.kamera || P.elokuva.paalla || P.peli.loppu || !document.getElementById('aloitus').hidden;

  function kaynnistaAse(k) {
    if (estetty() || drooni.paalla) return;
    if (k === 'ohjus') { if (tila.tahtaa) peru(); else if (saa('ohjus')) aloitaTahtays(); }
    else if (saa('drooni')) {
      peru(); ohjus.ohita(); iskukamera.ohita(); talleta(); maksa('drooni');
      P.hud.asetaTila?.(null);
      drooni.aloita();
    }
  }

  // ---------------------------------------------------------------- missile targeting
  const rengasGeo = new THREE.RingGeometry(0.86, 1, 48); rengasGeo.rotateX(-Math.PI / 2);
  const merkki = new THREE.Group(); merkki.visible = false;
  const aine = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.62, 0.1), transparent: true, depthTest: false, toneMapped: false, fog: false });
  const r1 = new THREE.Mesh(rengasGeo, aine), r2 = new THREE.Mesh(rengasGeo, aine), piste = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), aine);
  for (const m of [r1, r2, piste]) { m.renderOrder = 30; merkki.add(m); }
  P.scene.add(merkki);
  const leima = Object.assign(document.createElement('div'), { id: 'ohjus-leima', hidden: true });
  const elokuvaPalkit = Object.assign(document.createElement('div'), { id: 'ohjus-palkit', hidden: true, innerHTML: '<i></i><i></i><span>mikä tahansa näppäin tai klikkaus: takaisin komentoon</span>' });
  document.body.append(leima, elokuvaPalkit);

  const osoite = (cx, cy) => {
    const r = P.renderer.domElement.getBoundingClientRect();
    const o = P.kamera.position;
    const d = new THREE.Vector3((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5).unproject(P.kamera).sub(o).normalize();
    const h = P.kartta.osuma(o.x, o.y, o.z, o.x + d.x * 900, o.y + d.y * 900, o.z + d.z * 900);
    if (h) return { x: h.piste.x, y: h.piste.y, z: h.piste.z, talo: h.talo, normaali: h.normaali };
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, y: 0, z: o.z + d.z * t, talo: null, normaali: null };
  };
  let hiiri = { x: innerWidth / 2, y: innerHeight / 2 };
  const naytaMerkki = () => {
    if (!tila.tahtaa) return;
    requestAnimationFrame(naytaMerkki);
    const a = ohjus.kamera ? null : osoite(hiiri.x, hiiri.y);
    merkki.visible = !!a; leima.hidden = !a;
    if (!a) return;
    const t = performance.now() / 1000, koko = Math.max(2.2, P.kamera.position.distanceTo(piste.position) * 0.018);
    merkki.position.set(a.x, a.y + 0.15, a.z);
    r1.scale.setScalar(koko * (1.15 + Math.sin(t * 6) * 0.12)); r2.scale.setScalar(koko * 0.5);
    piste.position.y = 1.2 + Math.sin(t * 6) * 0.3;
    // on a wall the rings lie against it
    const n = a.normaali;
    merkki.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n || new THREE.Vector3(0, 1, 0));
    if (n) merkki.position.set(a.x + n.x * 0.2, a.y + n.y * 0.2, a.z + n.z * 0.2);
    leima.style.transform = `translate(${hiiri.x + 22}px, ${hiiri.y + 14}px)`;
    if (t - (tila.maaliAj || 0) > 0.2) { tila.maaliAj = t; tila.maali = ohjus.maalittaja(a); }
    const m = tila.maali;
    leima.innerHTML = `OHJUS → ${a.talo ? `${a.talo.id}${a.talo.nimi ? ' ' + a.talo.nimi : ''}` : 'MAASTO'}<small>KÄRKI: ${tila.viive ? 'VIIVE (räjähtää sisällä)' : 'SUORA'} · T vaihtaa</small>`
      + `<small class="${m ? 'ok' : 'ei'}">${m ? `LASER: ${m.u.ryhma?.tyyppi?.nimi || 'ryhmä'} ${Math.round(m.d)} m` : 'EI MAALITTAJAA – hajonta n. 10 m'}</small><small>vasen: laukaise · oikea / Esc: peru</small>`;
  };
  function aloitaTahtays() {
    tila.tahtaa = true; P.hud.asetaTila?.(null); document.body.classList.add('ohjustahtays');
    requestAnimationFrame(naytaMerkki);
  }
  function peru() {
    tila.tahtaa = false; merkki.visible = false; leima.hidden = true; document.body.classList.remove('ohjustahtays');
  }
  function laukaise(cx, cy) {
    const a = osoite(cx, cy);
    if (!a || !saa('ohjus')) return;
    maksa('ohjus'); peru();
    iskukamera.ohita();
    ohjus.laukaise({ x: a.x, y: a.y, z: a.z, talo: a.talo, normaali: a.normaali?.clone() || null, viive: !!tila.viive }, true);
    elokuvaPalkit.hidden = !ohjus.kamera;
    P.peli.viesti('Ohjus matkalla', 0, { x: a.x, z: a.z });
  }

  addEventListener('pointermove', (e) => { hiiri = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerdown', (e) => {
    if (drooni.paalla) return;
    if (ohjus.kamera || iskukamera.kamera) { e.stopImmediatePropagation(); e.preventDefault(); ohjus.ohita(); iskukamera.ohita(); return; }
    if (!tila.tahtaa) return;
    if (e.button === 2) { e.stopImmediatePropagation(); e.preventDefault(); peru(); return; }
    if (e.target !== P.renderer.domElement) return;
    if (e.button !== 0 || e.altKey || P.rtsk.napit.has('Space')) return;   // camera drags still work while aiming
    e.stopImmediatePropagation(); e.preventDefault();
    hiiri = { x: e.clientX, y: e.clientY };
    laukaise(e.clientX, e.clientY);
  }, true);
  addEventListener('keydown', (e) => {
    if (drooni.paalla || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
    if (ohjus.kamera || iskukamera.kamera) {
      if (e.code === 'KeyM') return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (!e.repeat) { ohjus.ohita(); iskukamera.ohita(); }
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Comma') kaynnistaAse('ohjus');
    else if (e.code === 'Slash') { e.preventDefault(); kaynnistaAse('drooni'); }
    else if (e.code === 'Escape' && tila.tahtaa) { e.stopImmediatePropagation(); peru(); }
    else if (e.code === 'KeyT' && tila.tahtaa) { e.stopImmediatePropagation(); tila.viive = !tila.viive; P.peli.aani?.klikki?.(); }
    else if (tila.tahtaa && /^Key[RGVCZX]$/.test(e.code)) peru();   // another order takes over
  }, true);

  // ---------------------------------------------------------------- instructions
  const sarake = document.querySelector('#ohje .sarakkeet > div:last-child');
  if (sarake) sarake.insertAdjacentHTML('beforeend', `<h3>ILMA-ASEET</h3>
    <p><kbd>,</kbd> ohjus: valitse kohta (seinä, katto tai maasto) ja klikkaa. Kamera seuraa ohjusta osumaan asti; mikä tahansa näppäin tai klikkaus ohittaa. Sirpaleet lentävät ohjuksen tulokulman mukaan.</p>
    <p>Ohjusta tähdätessä <kbd>T</kbd> vaihtaa kärjen: <b>suora</b> repii seinän auki, <b>viive</b> pureutuu sisään ja räjähtää huone huoneelta (tappaa sisällä olevat, talo jää usein palamaan). Ohjus seuraa <b>laseria</b>: joku omista pitää nähdä kohde. Jos maalittaja kaatuu tai näköyhteys katkeaa, ohjus harhautuu; ilman maalittajaa se hajoaa n. 10 m.</p>
    <p><b>Ilmaiskut (TUKI):</b> A-10 ja pommit merkitään ensin värisavulla, ja kone tulee nuolien osoittamaa linjaa n. 10 s päästä (tuuli siirtää osumaa hieman). Vihollinen väistää savua. Kamera seuraa konetta ja pommia; mikä tahansa näppäin tai klikkaus ohittaa.</p>
    <p><kbd>-</kbd> UAV: lämpökameranäkymä, <kbd>1</kbd> Hellfire (5 kpl), <kbd>2</kbd> 30 mm (300 laukausta, pidä pohjassa). Ammukset ovat ilmassa 3,5 s. <kbd>F</kbd> tai keskinappi lukitsee kohteen (Hellfire seuraa laseria, 30 mm johtaa liikkuvaa), <kbd>Ctrl</kbd>+rulla tai <kbd>Z</kbd> zoom, rulla tai <kbd>W A S D</kbd> siirrä, <kbd>T</kbd> WHOT/BHOT, <kbd>Esc</kbd> poistu. Omat vilkkuvat; räjähteet eivät erota omia vihollisesta.</p>`);

  P.ilmatuki = { ohjus, iskukamera, drooni, sirpaleet, lampo, tila, laukaise: (k) => ohjus.laukaise(k, true), aloitaDrooni: () => kaynnistaAse('drooni') };
}

const odota = () => (window.PELTOSAARI?.elokuva ? kaynnista(window.PELTOSAARI) : setTimeout(odota, 150));
odota();
