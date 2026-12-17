// Pelin säännöt yhdessä paikassa: yksiköt, aseet, räjähteet, hinnat. Muuta lukuja tästä.
// Clauden ehdotuksia 16.12.2026 (käyttäjä: "build that game", ei lennokkeja, pääpaino talojen tuhossa).

export const SIM_ASKEL = 1 / 30;          // kiinteä simulointiaskel (s): sama siemen + samat käskyt = sama peli

export const PUOLI = { PELAAJA: 0, VIHU: 1 };
export const PUOLEN_NIMI = ['PUOLUSTAJAT', 'KAPINALLISET'];
export const PUOLEN_VARI = ['#7fb0d8', '#d8705a'];

// Päämajat: pelaajan beissi Jupiterinkatu 6 (R34), vihollinen asemalla (R36 Rautatietori 4).
export const PAAMAJA = ['R34', 'R36'];

export const TALOUS = {
  alku: 650,
  tulo_perus: 2.0,        // tarvikkeita / s
  tulo_talo: 0.6,         // + jokaisesta omasta vallattavasta talosta
};

// Aseet. kantama m, vahinko / osuma, sarja = laukauksia sarjassa, vali = s laukausten välillä,
// tauko = s sarjojen välillä, tarkkuus = osumatodennäköisyys 30 m:ssä seisovaan, lamautus = lisäys kohteen lamaannukseen.
export const ASEET = {
  rk:      { nimi: 'Rynnäkkökivääri', kantama: 70,  vahinko: 34,  sarja: 3, vali: 0.11, tauko: 1.3, tarkkuus: 0.42, lamautus: 7,  aani: 'rk' },
  kk:      { nimi: 'Konekivääri',     kantama: 95,  vahinko: 30,  sarja: 9, vali: 0.075, tauko: 1.6, tarkkuus: 0.26, lamautus: 15, aani: 'kk', asettuu: 1.2 },
  tark:    { nimi: 'Tarkkuuskivääri', kantama: 150, vahinko: 120, sarja: 1, vali: 0.1, tauko: 3.6, tarkkuus: 0.8, lamautus: 25, aani: 'tark' },
  pistooli:{ nimi: 'Pistooli',        kantama: 35,  vahinko: 24,  sarja: 2, vali: 0.25, tauko: 1.4, tarkkuus: 0.35, lamautus: 4,  aani: 'rk' },
};

// Räjähteet. sade = vahinkosäde m, vahinko = jalkaväelle keskellä, talo = vahinko taloon, reika = seinään tulevan reiän säde m,
// voima = efektin koko (1 = kranaatinheittimen kranaatti), ajoneuvo = vahinko panssarille suorasta osumasta.
export const RAJAHTEET = {
  kasikranaatti: { sade: 5,   vahinko: 120, talo: 70,   reika: 0.7, voima: 0.45, ajoneuvo: 40 },
  sinko:         { sade: 4.5, vahinko: 130, talo: 260,  reika: 1.3, voima: 0.7,  ajoneuvo: 420 },
  kranaatti:     { sade: 7,   vahinko: 150, talo: 320,  reika: 1.8, voima: 1.0,  ajoneuvo: 160 },
  tykki:         { sade: 5.5, vahinko: 140, talo: 420,  reika: 1.7, voima: 1.1,  ajoneuvo: 380 },
  raketti:       { sade: 10,  vahinko: 210, talo: 420,  reika: 3.0, voima: 1.8,  ajoneuvo: 500 },
  a10:           { sade: 3.5, vahinko: 120, talo: 110,   reika: 0.6, voima: 0.35, ajoneuvo: 260 },  // yksi 30 mm ammus
  pommi:         { sade: 15,  vahinko: 320, talo: 5000,  reika: 5,   voima: 3.0,  ajoneuvo: 1200 },
  palopommi:     { sade: 9,   vahinko: 110, talo: 220,   reika: 1.2, voima: 1.1,  ajoneuvo: 120 },
  isopommi:      { sade: 40,  vahinko: 700, talo: 60000, reika: 9,   voima: 6,    ajoneuvo: 3000 },
  romu:          { sade: 6,   vahinko: 90,  talo: 120,  reika: 1.2, voima: 0.8,  ajoneuvo: 60 },   // auton tai vaunun räjähdys
};

// Jalkaväen roolit (yksi sotilas). ase, erikoiset (kranaatit, savut, singon laukaukset) ja kyvyt.
export const ROOLIT = {
  johtaja:  { nimi: 'Ryhmänjohtaja', ase: 'rk', hp: 100, kranaatit: 2, savut: 2 },
  kivaari:  { nimi: 'Kivääri',       ase: 'rk', hp: 100, kranaatit: 2, savut: 0 },
  kk:       { nimi: 'Konekiväärimies', ase: 'kk', hp: 100, kranaatit: 0, savut: 0 },
  sinko:    { nimi: 'Sinkomies',     ase: 'pistooli', hp: 100, kranaatit: 1, savut: 0, sinko: 5 },
  tark:     { nimi: 'Tarkka-ampuja', ase: 'tark', hp: 90, kranaatit: 0, savut: 1 },
  laakari:  { nimi: 'Lääkintämies',  ase: 'pistooli', hp: 100, kranaatit: 0, savut: 2, laakari: true },
  heitin:   { nimi: 'Heitinmies',    ase: 'pistooli', hp: 100, kranaatit: 0, savut: 0, heitin: true },
};

// Vaikeustasot (aloitusruudun napit, avain = napin data-vaikeus). NORMAALI ei muuta mitään.
// tulo = vihollisen tulokerroin, hitaus = AI:n päätösvälin kerroin, isku = raketti-iskujen välin kerroin,
// ekaIsku = aikaisin raketti-isku (s), pois / lisa = vihollisen aloitusryhmät, pelaaja = pelaajan lisätarvikkeet alussa,
// rauha = sekunnit, joiden ajan vihollinen valtaa vain neutraaleja taloja (ei hyökkää pelaajan taloihin eikä beissiin,
// pysyy 150 m päässä beissistä ja pysähtyy rauhaTalot taloon).
export const VAIKEUS = {
  '0.8':  { nimi: 'HELPPO',   tulo: 0.6, hitaus: 1.8, isku: 2.0,  ekaIsku: 360, pois: ['heitin', 'kk'], lisa: [], pelaaja: 250, rauha: 420, rauhaTalot: 12 },
  '1':    { nimi: 'NORMAALI', tulo: 1,   hitaus: 1,   isku: 1,    ekaIsku: 150, pois: [], lisa: [], pelaaja: 0, rauha: 0 },
  '1.25': { nimi: 'VAIKEA',   tulo: 1.4, hitaus: 0.8, isku: 0.65, ekaIsku: 110, pois: [], lisa: ['kivaari', 'sinko'], pelaaja: 0, rauha: 0 },
};

// Poterot: paikallaan avoimessa maastossa pysyvä sotilas kaivautuu (tai kasaa hiekkasäkit kovalle pinnalle).
// Poterossa oleva on vaikeampi osua ja kestää räjähdyksiä paremmin. Potero jää maastoon kenen tahansa käyttöön.
export const POTERO = { aika: 12, osuma: 0.6, rajahdys: 0.7, max: 400 };

// Kokemus: tapot (vaunu = 3) kirjataan ampujan ryhmälle. Taso 1/2/3 rajoilla, jokainen taso + tarkkuus ja
// nopeampi toipuminen lamaannuksesta.
export const KOKEMUS = { rajat: [3, 8, 15], tarkkuus: 0.1, toipuminen: 0.15 };

// Vajaan ryhmän täydennys: uudet miehet lähtevät beissiltä ja kävelevät ryhmänsä luo.
// hinta / mies = kerroin × ryhmän hinta / miesten määrä, aika = aika_mies × miehet (vähintään 3 s).
export const TAYDENNYS = { kerroin: 1.1, aika_mies: 2.5 };

// Ostettavat ryhmät (tuotanto päämajassa). aika = s, hinta = tarvikkeita.
export const RYHMAT = [
  { id: 'kivaari', nimi: 'Kivääriryhmä',  lyhyt: 'KIV',  hinta: 120, aika: 9,  miehet: ['johtaja', 'kivaari', 'kivaari', 'kivaari', 'kivaari'], kuvake: 'kivaari', nappi: '1' },
  { id: 'kk',      nimi: 'Konekivääri',   lyhyt: 'KK',   hinta: 150, aika: 11, miehet: ['kk', 'kivaari', 'kivaari'], kuvake: 'kk', nappi: '2' },
  { id: 'sinko',   nimi: 'Sinkoryhmä',    lyhyt: 'SINKO', hinta: 160, aika: 12, miehet: ['sinko', 'sinko', 'kivaari'], kuvake: 'sinko', nappi: '3' },
  { id: 'tark',    nimi: 'Tarkka-ampuja', lyhyt: 'TARK', hinta: 110, aika: 10, miehet: ['tark'], kuvake: 'tark', nappi: '4' },
  { id: 'laakari', nimi: 'Lääkintäpari',  lyhyt: 'LÄÄK', hinta: 90,  aika: 8,  miehet: ['laakari', 'laakari'], kuvake: 'laakari', nappi: '5' },
  { id: 'heitin',  nimi: 'Kranaatinheitin', lyhyt: 'KRH', hinta: 200, aika: 14, miehet: ['heitin', 'heitin'], kuvake: 'heitin', nappi: '6' },
  { id: 'vaunu',   nimi: 'Panssarivaunu', lyhyt: 'PSV',  hinta: 480, aika: 24, vaunu: true, kuvake: 'vaunu', nappi: '7' },
];

export const HEITIN = { kantama: 260, minimi: 35, vali: 4.2, lento: 3.0, hajonta: 9, hajonta_min: 3.5 };
// night: illumination round from the mortar (#16), weapon lights (#17), substations that feed the street lights (#8)
export const VALOAMMUS = { korkeus: 80, kesto: 25, lasku: 2.6, sade: 58, lataus: 30, kantama: 300, minimi: 15 };
// weapon light: whoever stands in the beam is lit (seen from full range); in the dark the eye only reaches half of SOTILAS.nako
export const ASEVALO = { kantama: 70, kulma: 0.22, nakyva: 46 };   // m, half-angle (rad), length of the drawn beam (m)
export const MUUNTAMO = { hp: 260, ketju: 3 };          // the third one blown takes the whole district down
export const SINKO = { kantama: 85, minimi: 8, lataus: 6.5, nopeus: 85 };
export const KRANAATTI = { kantama: 26, minimi: 6, vali: 9, lento: 1.1 };

export const VAUNU = {
  hp: 1500, nopeus: 6.5, kaanto: 1.1, torni: 1.6, sade: 2.2,
  tykki: { kantama: 130, lataus: 5.5, nopeus: 260 },
  kk: 'kk',
  raivaa: true,             // jyrää aidat, penkit ja puut
};

// Tukitoiminnot (pelaajan ja vihollisen komentajan käytössä). Ei lennokkeja (käyttäjä 16.12.2026).
export const TUKI = {
  raketit: { nimi: 'Raketti-isku', hinta: 260, latautuminen: 75, viive: 4.0, maara: 16, kesto: 5.5, hajonta: 22, nappi: 'Z' },
  a10:       { nimi: 'A-10 Warthog', hinta: 450, latautuminen: 120, viive: 4.5, hajonta: 14, nappi: '' },
  pommi:     { nimi: 'Syöksypommi', hinta: 350, latautuminen: 90,  viive: 5,   hajonta: 9,  nappi: '' },
  palopommi: { nimi: 'Palopommit',  hinta: 300, latautuminen: 90,  viive: 4.5, hajonta: 24, nappi: '' },
  isopommi:  { nimi: 'Jättipommi',  hinta: 1200, latautuminen: 300, viive: 7.5, hajonta: 40, nappi: '' },
  savuverho: { nimi: 'Savuverho', hinta: 60, latautuminen: 25, viive: 2.5, maara: 6, kesto: 1.5, hajonta: 14, nappi: 'X' },
};

export const SAVU = { sade: 7.5, kesto: 26 };

export const SOTILAS = {
  nopeus: { juoksu: 3.7, kyykky: 1.9, ryomi: 0.7, raahaus: 1.1 },
  silma: { seiso: 1.6, kyykky: 1.05, maassa: 0.35 },
  rinta: { seiso: 1.3, kyykky: 0.85, maassa: 0.25 },
  nako: 95,                   // m: näköetäisyys (sumu, tilannekuva)
  lamaannus_palautuu: 14,     // / s
  haavoittuu: 0.55,           // todennäköisyys, että "kuolettava" osuma vain kaataa (verenvuoto)
  vuoto: 45,                  // s ennen kuin kaatunut kuolee ilman hoitoa
  hoito: 4.5,                 // s lääkintämiehen hoito
  ensiapu: 3.0,               // s kaverin ensiapu (pysäyttää vuodon)
};

// Talot. hp lasketaan pohjan alasta ja korkeudesta; päämajat ovat kestävämpiä.
export const TALO = {
  hp_kerroin: 0.7, hp_min: 900, hp_max: 26000, paamaja_kerroin: 1.6,
  kesto_pieni: 0.8, kesto_iso: 3.0,                       // käyttäjä 16.12.: isot kestävät selvästi, pienet sortuvat helposti
  vaiheet_iso: [0.22, 0.45, 0.68], vaiheet_keski: [0.35, 0.66], vaiheet_pieni: [],   // vauriosuhde, jossa osa sortuu
  palo_lattia: 0.14,                                      // pelkkä palo ei vie isoa taloa tämän alle
  palaa: 0.45,          // vauriosuhde, jonka jälkeen talo alkaa palaa
  palo_perus: 0.0019,   // palava talo menettää näin suuren osan hp_maxista / s ...
  palo_lisa: 0.0008,    // ... + tämä jokaisesta palopesäkkeestä (palava talo romahtaa noin 1-2 minuutissa)
  savu_vahinko: 0.9,    // hp / s sisällä olevalle sotilaalle jokaisesta palopesäkkeestä (savu ja kuumuus)
  romahtaa: 1.0,        // hp 0 -> romahdus
  max_reiat: 28,
  varuskunta_m2: 55,    // yksi sotilas / näin monta kerrosneliötä (max 12)
  varuskunta_max: 12,
  sortuma_sade: 7,      // m talon seinästä: romahdus vahingoittaa ulkona olevia (kaatuvat seinät ja lohkareet)
  sortuma_vahinko: 110, // seinän vieressä, vähenee nollaan sortuma_sade:n päässä (vaunu x2, potero x0,6)
  leviaa_etaisyys: 9,   // palo voi hypätä naapuritaloon, jos seinien väli on enintään näin monta metriä ...
  leviaa_viive: 25,     // ... kun talo on palanut vähintään näin kauan kahdella pesäkkeellä ...
  leviaa_tod: 0.02,     // ... todennäköisyydellä / s (jokainen talo sytyttää enintään yhden naapurin)
  leviaa_ketju: 2,      // palo etenee alkuperäisestä talosta enintään näin monta taloa eteenpäin
};

// How the towers come down (sortuma.js). Slab towers stand on load-bearing anchors in the ground floor: blasts down
// there break them, and with more than `pettaa` of them gone the tower sits down. A tall building wounded on one side
// topples that way instead.
export const TORNI = {
  talot: ['R41', 'R50', 'R51', 'R47'],
  ankkuri_hp: 520,        // one anchor; a blast does RAJAHTEET.talo x (1 - d / ulottuma) to it
  ulottuma: 0.8,          // x RAJAHTEET.sade + 1 m: how far a ground-floor blast reaches the anchors
  pettaa: 0.5,            // share of anchors that must be gone
  viive: 1.0,             // s from the last anchor to the collapse (the frame groans)
  noja_askel: 0.0045, noja_max: 0.016,   // rad of sag per lost anchor (unbalanced) and at most
  kaatuu_korkeus: 20,     // m: buildings at least this tall can topple
  kaatuu_paino: 4,        // least weight of wounds (hole radius, lost anchors) before one-sidedness counts
  kaatuu_epasym: 0.42,    // 0 = wounds all round, 1 = all on one facade
  noja_aika: 2.2, noja_kulma: 0.085,     // the warning lean before gravity takes it: s, rad
  katkeaa: [0.26, 0.42, 0.6],            // hinge angles (rad) at which the joints snap, top one first
  murskaus: 1.1, litistys: 0.14,         // a landed segment is crushed flat in this many s, to this share of its height
  naapuri_vahinko: 2600,  // to a building a segment lands on (through the roof) ...
  naapuri_katto: 0.3,     // ... but never more than this share of its hp per segment
};

// The heating plant chimney (piippu.js): scenery that can be brought down.
export const PIIPPU = {
  hp: 1100,               // a blast does RAJAHTEET.talo x (1 - d / (0.6 x sade + 2.5 m)); cracks show at 2/3 and 1/3
  kanto: 4.5,             // m of stump left standing
  sysays: 0.12,           // rad/s the blast gives it to start with
  katkeaa: [0.45, 0.8],   // hinge angles (rad) at which the top third and the middle snap off
  kesto: 4.6,             // s from the start to the first length landing (for the sound; measured 4.6, the snapped pieces 4.73 and 4.93)
};

// Burning cars (autopalo.js): the fire jumps to the cars parked beside it, so a row goes up one by one.
export const AUTOPALO = {
  vali: 3.4,            // m: cars this close catch fire from a burning one ...
  leviaa: [3, 6],       // ... this many s after it caught ...
  tod: 0.85,            // ... with this probability, times `hiipuu` for every link of the chain (long chains die out)
  hiipuu: 0.8,
  rajahtaa: 0.45,       // share of chain-lit cars whose tank goes (3.5-8 s after catching)
  max: 40,              // cars tracked at once
  kaasu: [-22, 26.4, 0],   // the gas cylinder cage behind the shopping centre (fictional): x, z, rotation
  kaasu_hp: 150,
};

// Ruins are walkable (soldiers only): slow going, but broken concrete to fight from.
export const RAUNIO = {
  nopeus: 0.55,      // movement speed multiplier on rubble
  osuma: 0.55,       // chance to be hit by small arms
  rajahdys: 0.65,    // blast damage
  muuri: 1.0,        // m: height of the broken wall stumps that still stop bullets
};
// Squad abilities with a cooldown per squad.
export const KYVYT = {
  rynnakko:  { kesto: 8, lataus: 45, nopeus: 1.6, lama_max: 25, osuma: 0.6 },      // sprint through fire, harder to hit
  tulisuoja: { kesto: 7, lataus: 40, sade: 9, lama: 26, kantama: 90 },            // pin an area down
};
export const VALTAUS = { sade: 7, nopeus: 7, max: 100, paamaja_kerroin: 0.3 };   // HQs take ~3x longer to capture (no 10 s rush wins)
