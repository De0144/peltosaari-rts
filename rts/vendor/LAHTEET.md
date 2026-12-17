# Peltosaari-RTS: ulkoiset kirjastot (rts/vendor/)

Hyväksytyt lisenssit (käyttäjä 16.12.2026 päämajan kautta): MIT, Apache-2.0, BSD, Zlib, CC0. GPL-koodia ei kopioida.
Jokaisen kansion LICENSE-tiedosto on alkuperäinen.

| Kansio | Lähde | Versio | Lisenssi | Käyttö pelissä |
|---|---|---|---|---|
| `three/` | github.com/mrdoob/three.js | r187 | MIT | renderöinti; `examples/jsm/postprocessing/Pass.js` lisätty 16.12. (N8AO tarvitsee) |
| `three-mesh-bvh/` | github.com/gkjohnson/three-mesh-bvh | – | MIT | talojen törmäys- ja näkyvyyssäteet |
| `rapier/` | github.com/dimforge/rapier.js (@dimforge/rapier3d-compat) | – | Apache-2.0 | fysiikka: lohkareet, autot, romu |
| `n8ao/` | github.com/N8python/n8ao (`dist/N8AO.js`) | 2.1.1 | CC0-1.0 | ambient occlusion (`src/jalki.js`, O-näppäin päälle/pois). `postprocessing-shim.js` on oma tynkä: N8AO tuo pmndrs/postprocessingin Passin vain N8AOPostPassia varten, jota peli ei käytä |

## Tarkistettu, ei otettu käyttöön (16.12.2026)

| Repo | Lisenssi | Miksi ei (vielä) |
|---|---|---|
| pmndrs/postprocessing | Zlib | oma jälkikäsittely (`jalki.js`) riittää; N8AOPass toimii ilman |
| Alchemist0823/three.quarks | MIT | oma efektijärjestelmä on viritetty käyttäjän palautteella; vaihto olisi iso uudelleenkirjoitus |
| creativelifeform/three-nebula | MIT | sama kuin yllä |
| Mugen87/yuka | MIT | pelin AI on oma; Yukan ohjauskäyttäytymisiä (steering) voi käyttää mallina |
| isaac-mason/recast-navigation-js, isaac-mason/navcat | MIT | navmesh + crowd; nykyinen 1 m ruudukko-A* riittää toistaiseksi |
| 0beqz/realism-effects | MIT | SSGI/TRAA liian raskas RTS-näkymään |
| lampe-games/godot-open-rts | MIT | Godot-peli, vain mallina RTS-logiikkaan |
| FarazzShaikh/THREE-CustomShaderMaterial | MIT | materiaalipaikkaus tehdään `onBeforeCompile`:lla |
