"""Agrega el Metrotranvía de Mendoza a public/mapa.json.

Uso: python3 tools/tranvia.py data-raw/osm.xml public/mapa.json

Toma las vías `railway=light_rail` y los paradores (`railway=halt|station|tram_stop`) del mismo
extracto de OpenStreetMap que usa build_map.py. Calcula el eje de la doble vía (punto medio entre
las dos vías de OSM), lo centra en el cantero central de calle Belgrano tal como lo arma el mapa
del juego, y saca los árboles y bancos que quedan sobre la traza o sobre los andenes.
Datos © OpenStreetMap (ODbL)."""
import json, math, sys
import xml.etree.ElementTree as ET
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, unary_union

SRC, MAPA = sys.argv[1], sys.argv[2]
LAT0, LON0 = -32.8895651, -68.8453472
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 110540.0
PASO = 4.0          # separación de los puntos del eje (m)
MEDIA_TRAZA = 4.0   # media trocha ocupada por las dos vías y su gálibo (m)
ANDEN = 34.0        # largo de los andenes (una dupla mide ~46 m; los paradores son más cortos)


def xy(lat, lon):
    return ((lon - LON0) * KX, (lat - LAT0) * KY)


root = ET.parse(SRC).getroot()
NODOS, ETIQ = {}, {}
for nd in root.findall('node'):
    NODOS[nd.get('id')] = xy(float(nd.get('lat')), float(nd.get('lon')))
    t = {x.get('k'): x.get('v') for x in nd.findall('tag')}
    if t:
        ETIQ[nd.get('id')] = t
mapa = json.load(open(MAPA))
x0, y0, x1, y1 = mapa['play']

vias = []
for w in root.findall('way'):
    t = {x.get('k'): x.get('v') for x in w.findall('tag')}
    if t.get('railway') != 'light_rail':
        continue
    pts = [NODOS[r.get('ref')] for r in w.findall('nd') if r.get('ref') in NODOS]
    if len(pts) > 1:
        vias.append(LineString(pts))
red = linemerge(unary_union(vias))
lineas = list(red.geoms) if hasattr(red, 'geoms') else [red]
# las dos vías principales son las líneas más largas
lineas.sort(key=lambda l: -l.length)
a, b = lineas[0], lineas[1]

# eje: punto medio entre las dos vías, solo donde corren juntas
eje = []
n = int(a.length / PASO)
for i in range(n + 1):
    p = a.interpolate(i * PASO)
    q = b.interpolate(b.project(p))
    if p.distance(q) > 12:
        continue
    m = ((p.x + q.x) / 2, (p.y + q.y) / 2)
    if x0 - 5 <= m[0] <= x1 + 5 and y0 - 5 <= m[1] <= y1 + 5:
        eje.append(m)
if eje[0][1] > eje[-1][1]:
    eje.reverse()  # de sur a norte

# centrar en el cantero: cortar la perpendicular con el cantero que la contiene
canteros = []
for blk in mapa['blocks']:
    for s in blk['side']:
        o = s['o']
        pol = Polygon([(o[i], o[i + 1]) for i in range(0, len(o), 2)]).buffer(0)
        rr = pol.minimum_rotated_rectangle
        c = list(rr.exterior.coords)
        lados = sorted(math.dist(c[k], c[k + 1]) for k in range(2))
        if lados[0] < 20 and lados[1] > 60:
            canteros.append(pol)
centrado = []
for i, (x, y) in enumerate(eje):
    j0, j1 = max(0, i - 1), min(len(eje) - 1, i + 1)
    dx, dy = eje[j1][0] - eje[j0][0], eje[j1][1] - eje[j0][1]
    L = math.hypot(dx, dy) or 1
    nx, ny = -dy / L, dx / L
    corte = LineString([(x - nx * 12, y - ny * 12), (x + nx * 12, y + ny * 12)])
    nuevo = (x, y)
    for c in canteros:
        if c.contains(Point(x, y)) or c.distance(Point(x, y)) < 2:
            seg = corte.intersection(c)
            if not seg.is_empty and seg.geom_type == 'LineString' and seg.length > 6:
                mx, my = seg.interpolate(0.5, normalized=True).coords[0]
                if math.hypot(mx - x, my - y) < 5:
                    nuevo = (mx, my)
            break
    centrado.append(nuevo)
# suavizar (media móvil) para que el eje no zigzaguee
suave = []
for i in range(len(centrado)):
    vs = centrado[max(0, i - 3): i + 4]
    suave.append((sum(v[0] for v in vs) / len(vs), sum(v[1] for v in vs) / len(vs)))
eje = suave
linea = LineString(eje)

# paradores dentro del área de juego, proyectados sobre el eje
paradas = []
for idn, t in ETIQ.items():
    if t.get('railway') in ('halt', 'station', 'tram_stop'):
        x, y = NODOS[idn]
        if not (x0 + 20 <= x <= x1 - 20 and y0 + 30 <= y <= y1 - 30):
            continue
        s = linea.project(Point(x, y))
        if linea.distance(Point(x, y)) < 25 and 30 < s < linea.length - 30:
            paradas.append({'n': t.get('name', ''), 's': round(s, 1)})

# sacar árboles y bancos sobre la traza y los andenes
zona = linea.buffer(MEDIA_TRAZA, cap_style=2)
for p in paradas:
    sub = LineString([linea.interpolate(p['s'] + k) for k in (-ANDEN / 2 - 3, 0, ANDEN / 2 + 3)])
    zona = zona.union(sub.buffer(MEDIA_TRAZA + 2.4, cap_style=2))
antes = (len(mapa['trees']), len(mapa['bancos']), len(mapa['lots']))
# el generador de lotes llena el cantero con edificios angostos: los que pisan la traza se van
mapa['lots'] = [l for l in mapa['lots']
                if Polygon([(l['p'][i], l['p'][i + 1]) for i in range(0, len(l['p']), 2)]).buffer(0).intersection(zona).area < 1.0]
mapa['trees'] = [t for t in mapa['trees'] if not zona.contains(Point(t[0], t[1]))]
mapa['bancos'] = [b for b in mapa['bancos'] if not zona.contains(Point(b[0], b[1]))]

mapa['tranvia'] = {'eje': [round(v, 2) for p in eje for v in p], 'paradas': paradas}
json.dump(mapa, open(MAPA, 'w'), separators=(',', ':'), ensure_ascii=False)
print(f'eje {len(eje)} puntos ({linea.length:.0f} m), paradas {paradas}, '
      f'árboles {antes[0]}→{len(mapa["trees"])}, bancos {antes[1]}→{len(mapa["bancos"])}, '
      f'lotes {antes[2]}→{len(mapa["lots"])}')
