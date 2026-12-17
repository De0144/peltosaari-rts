#!/usr/bin/env python3
"""Surroundings of the game map for the RTS (offline): data/osm/peltosaari_raw.json -> rts/data/ymparisto.json.
Everything OUTSIDE the game district: buildings (footprint + height), land areas, roads, rails, water, chimneys.
Coordinates are the game's three.js ground plane: x = east, z = SOUTH (metres from Telluskatu).
(c) OpenStreetMap contributors, ODbL.   Usage: python3 -I rts/tyokalut/tee_ymparisto.py"""
import heapq, json, math, os

JUURI = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
els = json.load(open(os.path.join(JUURI, 'data/osm/peltosaari_raw.json')))
if isinstance(els, dict): els = els['elements']
paikallinen = json.load(open(os.path.join(JUURI, 'data/peltosaari_local.json')))
raja = paikallinen['district']['outline']           # Blender x, y

MLAT = 111320.0
MLON = 111320.0 * math.cos(math.radians(60.73545))
solmut = {e['id']: ((e['lon'] - 24.78625) * MLON, (e['lat'] - 60.73545) * MLAT) for e in els if e['type'] == 'node'}
tiet_ = {e['id']: e for e in els if e['type'] == 'way'}

def pisteet(w): return [solmut[n] for n in w.get('nodes', []) if n in solmut]

def sisalla(p, poly):
    x, y = p; s = False
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax: s = not s
    return s

def xz(pts): return [[round(x, 1), round(-y, 1)] for x, y in pts]

def renkaat(rel, rooli):
    """Join the member ways of a multipolygon into closed rings."""
    osat = [pisteet(tiet_[m['ref']]) for m in rel.get('members', []) if m['type'] == 'way' and m.get('role', 'outer') == rooli and m['ref'] in tiet_]
    osat = [o for o in osat if len(o) > 1]
    ulos = []
    while osat:
        r = osat.pop(0)
        while r[0] != r[-1]:
            for i, o in enumerate(osat):
                if o[0] == r[-1]: r = r + o[1:]
                elif o[-1] == r[-1]: r = r + o[::-1][1:]
                elif o[-1] == r[0]: r = o[:-1] + r
                elif o[0] == r[0]: r = o[::-1][:-1] + r
                else: continue
                osat.pop(i); break
            else: break
        ulos.append(r)
    return ulos

def alue_laji(t):
    n, l, v, a = t.get('natural'), t.get('landuse'), t.get('leisure'), t.get('amenity')
    if n == 'water' or l == 'reservoir': return 'vesi'
    if n == 'wetland': return 'suo'
    if n == 'wood' or l == 'forest': return 'metsa'
    if n == 'scrub': return 'pensas'
    if l == 'farmland': return 'pelto'
    if a == 'parking': return 'asfaltti'
    if v in ('pitch', 'track'): return 'urheilu'
    if l in ('grass', 'meadow', 'flowerbed') or n == 'grassland' or v in ('park', 'dog_park'): return 'nurmi'
    if l == 'residential': return 'asuin'
    if l in ('industrial', 'commercial', 'retail', 'construction', 'railway'): return 'teollisuus'
    if n in ('sand', 'scree'): return 'sora'
    return None

TIE_LEVEYS = {'tertiary': 8.0, 'residential': 6.5, 'unclassified': 6.0, 'service': 3.6, 'track': 3.0, 'cycleway': 3.0,
              'footway': 2.2, 'path': 1.6, 'pedestrian': 4.0, 'secondary': 8.5, 'primary': 9.0, 'steps': 1.6}

def korkeus(t):
    try: return float(t['height'].split()[0])
    except (KeyError, ValueError): pass
    try: return float(t['building:levels']) * 2.9 + 1.2
    except (KeyError, ValueError): pass
    return {'apartments': 16, 'house': 5.5, 'detached': 5.5, 'semidetached_house': 5.5, 'terrace': 6, 'garage': 2.8,
            'garages': 3, 'shed': 2.6, 'carport': 2.6, 'roof': 3.5, 'industrial': 8, 'warehouse': 8, 'retail': 6,
            'commercial': 8, 'school': 9, 'church': 14, 'train_station': 9, 'hut': 2.5, 'service': 3.5}.get(t.get('building'), 5.0)

ulos = {'talot': [], 'alueet': [], 'tiet': [], 'radat': [], 'purot': [], 'laiturit': [], 'piiput': []}
for e in els:
    t = e.get('tags') or {}
    if e['type'] == 'node':
        if t.get('man_made') == 'chimney':
            p = solmut[e['id']]
            if not sisalla(p, raja): ulos['piiput'].append(xz([p])[0])
        continue
    if e['type'] == 'relation':
        laji = alue_laji(t)
        if laji:
            for r in renkaat(e, 'outer'):
                ulos['alueet'].append({'l': laji, 'p': xz(r), 'r': [xz(i) for i in renkaat(e, 'inner')]})
        if t.get('building'):
            for r in renkaat(e, 'outer'):
                c = (sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
                if not sisalla(c, raja): ulos['talot'].append({'p': xz(r[:-1]), 'h': round(korkeus(t), 1), 't': t['building']})
        continue
    p = pisteet(e)
    if len(p) < 2: continue
    if t.get('man_made') == 'chimney':
        ulos['piiput'].append(xz([p[0]])[0]); continue
    if t.get('building'):
        r = p[:-1] if p[0] == p[-1] else p
        c = (sum(q[0] for q in r) / len(r), sum(q[1] for q in r) / len(r))
        if len(r) > 2 and not sisalla(c, raja):
            ulos['talot'].append({'p': xz(r), 'h': round(korkeus(t), 1), 't': t['building']})
        continue
    if t.get('railway') == 'rail': ulos['radat'].append(xz(p)); continue
    if t.get('railway') == 'platform': ulos['laiturit'].append(xz(p)); continue
    if t.get('waterway') in ('stream', 'ditch', 'river'):
        ulos['purot'].append({'w': 14 if t['waterway'] == 'river' else 3 if t['waterway'] == 'stream' else 1.5, 'p': xz(p)}); continue
    if t.get('highway') in TIE_LEVEYS and t.get('tunnel') != 'yes':
        if t.get('area') == 'yes': ulos['alueet'].append({'l': 'asfaltti', 'p': xz(p)}); continue
        ulos['tiet'].append({'w': TIE_LEVEYS[t['highway']], 'k': t['highway'], 'p': xz(p), **({'s': 1} if t.get('bridge') else {})}); continue
    laji = alue_laji(t)
    if laji and len(p) > 2: ulos['alueet'].append({'l': laji, 'p': xz(p)})

def junareitti(radat):
    """Longest sensible run for the train: shortest path along the rails from the southern end to the northern end."""
    naapurit = {}
    for r in radat:
        for a, b in zip(r, r[1:]):
            a, b = tuple(a), tuple(b); d = math.dist(a, b)
            naapurit.setdefault(a, []).append((b, d)); naapurit.setdefault(b, []).append((a, d))
    def dijkstra(alku):
        et, edel, jono = {alku: 0.0}, {}, [(0.0, alku)]
        while jono:
            d, u = heapq.heappop(jono)
            if d > et[u]: continue
            for v, w in naapurit[u]:
                if d + w < et.get(v, 1e18): et[v] = d + w; edel[v] = u; heapq.heappush(jono, (d + w, v))
        return et, edel
    lansi = [p for p in naapurit if p[0] < 60]           # the main line runs west of the district
    paras = None
    for alku in sorted(lansi, key=lambda p: -p[1])[:12]:
        et, edel = dijkstra(alku)
        for loppu in sorted((p for p in et if p[0] < 60), key=lambda p: p[1])[:6]:
            matka = alku[1] - loppu[1]
            piste = matka - (et[loppu] - matka) * 2       # far apart, few detours
            if paras is None or piste > paras[0]: paras = (piste, alku, loppu, edel)
    _, alku, loppu, edel = paras
    r = [loppu]
    while r[-1] != alku: r.append(edel[r[-1]])
    r = r[::-1]                                          # south -> north
    for i, p in enumerate(r):
        if p[1] < -620: r = r[:i + 1]; break             # beyond the station curve: cut before the wye
    return [list(p) for p in r]

ulos['junareitti'] = junareitti(ulos['radat'])
ulos['raja'] = xz(raja)
os.makedirs(os.path.join(JUURI, 'rts/data'), exist_ok=True)
kohde = os.path.join(JUURI, 'rts/data/ymparisto.json')
json.dump(ulos, open(kohde, 'w'), separators=(',', ':'))
print({k: len(v) for k, v in ulos.items()}, os.path.getsize(kohde) // 1024, 'kt')
