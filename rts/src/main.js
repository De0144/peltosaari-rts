// Peltosaari RTS: loading, lights, fixed-step simulation loop, rendering.
import * as THREE from 'three';
import { lataaKartta } from './kartta.js';
import { Navi } from './navi.js';
import { Efektit, TUULI } from './efektit.js';
import { Tuho } from './tuho.js';
import { Peli } from './peli.js';
import { Komentaja } from './komentaja.js';
import { SotilasPiirto, VaunuPiirto } from './yksikot.js';
import { RtsKamera } from './kamera.js';
import { Jalki } from './jalki.js';
import { Hud } from './hud.js';
import { Elokuva } from './elokuva.js';
import { Laatu } from './laatu.js';
import { Aani } from './aani.js';
import { luoFysiikka } from './fysiikka.js';
import { Yovalot } from './yovalot.js';
import { Sade } from './saa.js';
import { Poterot } from './poterot.js';
import { lataaYmparisto, kattopinnat } from './ymparisto.js';
import { Taivas, AJAT, KIERTO } from './taivas.js';
import { Elava } from './elava.js';
import { Maamerkit } from './maamerkit.js';
import { Paineaalto } from './paineaalto.js';
import { Asukkaat } from './asukkaat.js';
import { Virka } from './virka.js';
import { Bussi } from './bussi.js';
import { Siviilit } from './siviilit.js';
import { SIM_ASKEL, RYHMAT } from './saannot.js';

const $ = (id) => document.getElementById(id);
const tila = (t, p = null) => { $('lataus-teksti').textContent = t; if (p !== null) $('lataus-palkki').style.width = `${Math.round(p * 100)}%`; };

async function kaynnista() {
  const canvas = $('peli');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xaab7c2);
  scene.fog = new THREE.FogExp2(0xb3bcc4, 0.0019);
  const kamera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 5, 4000);

  // low warm sun from the west-north-west (as in the map renders), cool sky fill
  const aurinkoSuunta = new THREE.Vector3(-0.86, 0.5, -0.32).normalize();
  const aurinko = new THREE.DirectionalLight(0xffe0bc, 3.2);
  aurinko.castShadow = true;
  aurinko.shadow.mapSize.set(4096, 4096);
  const sc = aurinko.shadow.camera; sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 900;
  aurinko.shadow.bias = -0.0004; aurinko.shadow.normalBias = 0.05;
  scene.add(aurinko, aurinko.target);
  const taivas = new THREE.HemisphereLight(0xc4d4e6, 0x5a5044, 1.25);
  scene.add(taivas);

  tila('Ladataan Peltosaarta…', 0);
  const kartta = await lataaKartta(renderer, scene, (p) => tila('Ladataan Peltosaarta…', p * 0.9));
  tila('Rakennetaan kulkuverkkoa…', 0.92);
  await new Promise((r) => setTimeout(r, 20));
  const navi = new Navi(kartta.navi, kartta.tormays);
  const ef = new Efektit(scene, aurinkoSuunta);
  const tuho = new Tuho(kartta, ef, scene, navi, kartta.pd);
  const yovalot = new Yovalot(scene, kartta.pd, kartta);
  ef.yovalot = yovalot;   // muzzle flashes light the ground at night
  yovalot.kuu = { valo: aurinko, suunta: aurinkoSuunta };   // illumination rounds lean the moon: the shadows swing with the flare
  const sade = new Sade(scene, kartta);
  tila('Fysiikka…', 0.95);
  const fys = await luoFysiikka(kartta, scene);
  tuho.fys = fys; ef.fys = fys;
  const peli = new Peli({ kartta, navi, tuho, ef, pd: kartta.pd });
  const poterot = new Poterot(scene, peli);
  const komentaja = new Komentaja(peli);
  const ymp = await lataaYmparisto(scene, kartta);   // the world beyond the map edges
  const piirto = new SotilasPiirto(scene);
  const vaunuPiirto = new VaunuPiirto(scene);
  const rtsk = new RtsKamera(kamera, canvas);
  rtsk.kartta = kartta;
  rtsk.esteKorkeus = (x, z) => Math.max(kartta.korkeus(x, z), ymp.korkeus(x, z));
  sade.marka(ymp.maaMat); sade.liitaValot(yovalot);
  const elava = new Elava({ scene, kartta, ymp, ef, yovalot, rtsk, tuuli: TUULI });
  const maamerkit = new Maamerkit({ scene, kartta, ef });
  const paineaalto = new Paineaalto({ scene, kartta, ef, yovalot });
  kattopinnat(scene);
  const siviilit = new Siviilit({ scene, kartta, navi, peli, ef, kamera });
  const asukkaat = new Asukkaat({ scene, kartta, navi, peli, ef, siviilit });
  const virka = new Virka({ scene, kartta, navi, peli, ef, siviilit, yovalot });
  const bussi = new Bussi({ scene, kartta, navi, peli, ef, siviilit });
  const jalki = new Jalki(renderer);
  const aani = new Aani(rtsk, kamera);
  ef.aani = aani; peli.aani = aani;
  const hud = new Hud({ peli, kartta, navi, kamera, rtsk, scene, renderer, jalki, aani });

  // starting forces
  const hae = (id) => RYHMAT.find((r) => r.id === id);
  for (const id of ['kivaari', 'kivaari', 'kk', 'sinko', 'laakari']) peli.synny(0, hae(id));
  for (const id of ['kivaari', 'kivaari', 'kk', 'sinko', 'heitin']) peli.synny(1, hae(id));
  peli.viestit.length = 0;
  peli.viesti('Valtaa talot. Ota asema (R36). Pidä beissi (R34).', 0);
  const hq = peli.puolet[0].paamaja;
  rtsk.katso(hq.x - 40, hq.z + 5);

  const elokuva = new Elokuva({ peli, tuho, ef, navi, fys, kartta, kamera, rtsk, hud, jalki, komentaja, piirto, scene });

  const laatu = new Laatu({ renderer, jalki, aurinko, sade, peli });

  // shader warm-up so the first explosion does not stall
  tila('Valmistellaan…', 0.97);
  renderer.compile(scene, kamera);
  $('lataus').hidden = true;
  // start screen: briefing + enemy strength (multiplies enemy income); the click also unlocks audio
  hud.nopeus = 0; hud._nopeusNapit();
  $('aloitus').hidden = false;
  for (const b of $('aloitus').querySelectorAll('[data-saa]')) b.addEventListener('click', () => {
    sade.aseta(b.dataset.saa === 'sade'); ef.sade = sade.paalla; taivaankupu.pilvinen(sade.paalla);
    for (const c of $('aloitus').querySelectorAll('[data-saa]')) c.classList.toggle('oletus', c === b);
  });
  for (const b of $('aloitus').querySelectorAll('[data-aika]')) b.addEventListener('click', () => {
    asetaAika(b.dataset.aika);
    for (const c of $('aloitus').querySelectorAll('[data-aika]')) c.classList.toggle('oletus', c === b);
  });
  for (const b of $('aloitus').querySelectorAll('[data-vaikeus]')) b.addEventListener('click', () => {
    peli.asetaVaikeus(b.dataset.vaikeus);
    $('aloitus').hidden = true;
    aani?.herata?.();
    hud.nopeus = 1; hud._nopeusNapit();
    hud.aloitaOpastus();
  });

  $('b-katsele').addEventListener('click', () => {
    peli.asetaVaikeus('1');
    $('aloitus').hidden = true;
    aani?.herata?.();
    elokuva.katsele();
  });

  // times of day (N steps through them, taivas.js): at night the fires, explosions, tracers and visors carry the image
  const taivaankupu = new Taivas(scene);
  let aika = 'paiva', sumuKerroin = 1;
  const asetaAika = (nimi) => {
    const v = AJAT[nimi], yolla = nimi === 'yo';
    aika = nimi;
    aurinko.color.setHex(v.aurinko[0]); aurinko.intensity = v.aurinko[1];
    aurinkoSuunta.set(...v.suunta).normalize();   // shared with the smoke shading
    taivas.color.setHex(v.taivas[0]); taivas.groundColor.setHex(v.taivas[1]); taivas.intensity = v.taivas[2];
    scene.background.setHex(v.sumu); scene.fog.color.setHex(v.sumu); renderer.toneMappingExposure = v.valotus; sumuKerroin = v.sumuKerroin;
    const u = ef.savu.mat.uniforms; u.uValo.value.setRGB(...v.savuValo); u.uVarjo.value.setRGB(...v.savuVarjo); u.uSumu.value.setRGB(...v.savuSumu);
    ef.valoKerroin = v.valot ?? 1;
    yovalot.aseta(yolla);
    sade.yo = yolla;
    ymp.asetaYo(yolla, v.ikkunat);
    taivaankupu.aseta(v); taivaankupu.pilvinen(sade.paalla);
    elava.asetaAika(nimi);
    maamerkit.asetaYo(yolla);
    kartta.heijastus(yolla ? 0.1 : nimi === 'paiva' ? 0.9 : 0.7);
    ef.yo = yolla;   // for the sound engine and others
    peli.yo = yolla;  // night vision rules (peli.nakee)
  };
  const vaihdaYo = () => asetaAika(aika === 'yo' ? 'paiva' : 'yo');
  asetaAika('paiva');
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && !e.repeat) { asetaAika(KIERTO[(KIERTO.indexOf(aika) + 1) % KIERTO.length]); peli.viesti(AJAT[aika].nimi, null); }
    if (e.code === 'KeyU' && !e.repeat) { sade.aseta(!sade.paalla); ef.sade = sade.paalla; taivaankupu.pilvinen(sade.paalla); peli.viesti(sade.paalla ? 'Sade' : 'Pouta', null); }
  });

  window.PELTOSAARI = { asukkaat, virka, bussi, paineaalto, siviilit, maamerkit, elava, ymp, laatu, elokuva, peli, kartta, navi, tuho, ef, hud, rtsk, renderer, scene, kamera, komentaja, fys, sade, vaihdaYo, asetaAika };
  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    kamera.aspect = innerWidth / innerHeight; kamera.updateProjectionMatrix();
    jalki.koko();
  });

  let edellinen = performance.now(), kertyma = 0, fpsAika = 0, fpsN = 0;
  const silmukka = () => {
    requestAnimationFrame(silmukka);
    const nyt = performance.now();
    const dt = Math.min(0.1, (nyt - edellinen) / 1000);
    edellinen = nyt;
    const hid = elokuva.kerroin(dt);   // 0 in photo mode
    const n = elokuva.lammitys ? 0 : hud.nopeus * hid;
    const askella = (h) => { peli.askel(h); komentaja.paivita(h); elokuva.botti?.paivita(h); };
    if (hid < 1 && n > 0 && n < 1) { askella(dt * n); kertyma = 0; }   // small steps: smooth slow motion
    else kertyma += dt * n;
    let askeleet = 0;
    while (kertyma >= SIM_ASKEL && askeleet < 6) {
      askella(SIM_ASKEL);
      kertyma -= SIM_ASKEL; askeleet++;
    }
    if (askeleet === 6) kertyma = 0;
    navi.paivita(6);
    const vdt = dt * (n ? Math.min(n, 2) : 0);
    tuho.paivita(vdt);
    yovalot.paivita(dt);
    yovalot.paivitaPalot(dt, ef);
    sade.paivita(dt * hid, rtsk.kohde, ef, laatu.taso >= 2 ? 1e9 : rtsk.etaisyys, scene.fog.color);
    ymp.paivita(vdt, TUULI, laatu.taso);
    taivaankupu.paivita(dt, kamera);
    taivaankupu.myrsky(vdt, sade.paalla, kamera, aani);
    elava.paivita(vdt, sade.paalla, laatu.taso);
    maamerkit.paivita(vdt);
    paineaalto.paivita(vdt);
    kartta.heijastuksetPaalle(laatu.taso < 2);
    asukkaat.paivita(vdt);
    virka.paivita(vdt, peli.yo, aika === 'ilta', laatu.taso >= 2);
    bussi.paivita(vdt, peli.yo, laatu.taso >= 2);
    siviilit.paivita(vdt, peli.yo, sade.paalla, laatu.taso >= 2);
    poterot.paivita();
    fys.paivita(vdt, (e, M) => tuho._asetaMatriisi(e, M));
    ef.paivita(vdt, kamera);
    if (!vdt) ef.valotHiipuvat(dt);
    if (elokuva.paalla) elokuva.paivita(dt); else rtsk.paivita(dt, ef.tarisee);
    // haze tied to zoom: the same look at the focus point whether zoomed in or out (no white-out when zoomed far)
    const sumu = 0.0019 * sumuKerroin * 170 / Math.max(60, elokuva.paalla ? rtsk.etaisyys : rtsk.sumuEtaisyys);
    scene.fog.density = sumu;
    ef.savu.mat.uniforms.uSumuTiheys.value = sumu;
    const nakyy = elokuva.paalla ? () => true : (u) => peli.nakyvissa(u);   // the film sees everything
    piirto.paivita(peli.sotilaat, nakyy, peli.aika);
    vaunuPiirto.paivita(peli.vaunut, nakyy, peli.aika);
    // sun + shadow box follow the view
    const k = elokuva.paalla ? rtsk.kohde : rtsk.varjo;
    aurinko.target.position.set(k.x, 0, k.z);
    aurinko.position.set(k.x + aurinkoSuunta.x * 400, aurinkoSuunta.y * 400, k.z + aurinkoSuunta.z * 400);
    const laaja = elokuva.paalla ? clamp2(rtsk.etaisyys * 0.95, 90, 340) : rtsk.varjo.sade;
    if (Math.abs(sc.right - laaja) > 5) { sc.left = -laaja; sc.right = laaja; sc.top = laaja; sc.bottom = -laaja; sc.updateProjectionMatrix(); }
    hud.paivita(dt);
    jalki.filmi = elokuva.paalla;
    jalki.piirra(scene, kamera, nyt / 1000, n ? ef : null);   // paused: no frozen full-screen flash / shock distortion
    laatu.paivita(dt);
    fpsAika += dt; fpsN++;
    if (fpsAika > 1) { $('fps').textContent = `${Math.round(fpsN / fpsAika)} FPS`; fpsAika = 0; fpsN = 0; }
  };
  silmukka();
}
const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));

kaynnista().catch((e) => { console.error(e); tila('Virhe: ' + e.message); });
