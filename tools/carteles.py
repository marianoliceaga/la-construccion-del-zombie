#!/usr/bin/env python3
"""Carteles con los nombres reales de los comercios de la Peatonal Sarmiento, tomados de OpenStreetMap.

Uso: python3 tools/carteles.py data-raw/osm.xml public/mapa.json

Agrega a mapa.json la clave 'carteles': [{'n': nombre, 'c': rubro, 'x': x, 'y': y}, ...]
y la zona que cubren ('zonaCarteles': polígono de la peatonal), donde el juego deja de poner
los carteles genéricos por rubro.
"""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET

osm, salida = sys.argv[1], sys.argv[2]
mapa = json.load(open(salida))
LAT0, LON0 = mapa['origin']
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 110540.0


def proy(lat, lon):
    return ((lon - LON0) * KX, (lat - LAT0) * KY)


def dentro(x, y, P):
    c = False
    for i in range(len(P)):
        (xi, yi), (xj, yj) = P[i], P[i - 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
    return c


def dist_seg(px, py, a, b):
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


# la Peatonal Sarmiento: el polígono peatonal que pasa frente a la Legislatura
PEATONAL = None
for p in mapa['ped']:
    o = p['o'] if isinstance(p, dict) else p
    P = [(o[i], o[i + 1]) for i in range(0, len(o), 2)]
    if dentro(380, -80, P):
        PEATONAL = P
if PEATONAL is None:
    sys.exit('no encontré la Peatonal Sarmiento en mapa.ped')

# rubro (para el estilo del cartel) según las etiquetas de OSM
RUBROS = [
    ('amenity', 'cafe', 'cafe'), ('amenity', 'restaurant', 'resto'), ('amenity', 'fast_food', 'rapida'),
    ('amenity', 'bar', 'bar'), ('amenity', 'pub', 'bar'), ('amenity', 'ice_cream', 'helados'),
    ('amenity', 'bank', 'banco'), ('amenity', 'pharmacy', 'farmacia'), ('shop', 'bakery', 'panaderia'),
    ('shop', 'wine', 'vinoteca'), ('shop', 'books', 'libreria'), ('shop', 'clothes', 'ropa'),
    ('shop', 'bag', 'ropa'), ('shop', 'outdoor', 'ropa'), ('shop', 'mobile_phone', 'celulares'),
    ('shop', 'computer', 'electro'), ('shop', 'travel_agency', 'turismo'), ('office', 'travel_agent', 'turismo'),
    ('amenity', 'internet_cafe', 'electro'), ('amenity', 'payment_centre', 'pagos'), ('office', 'financial', 'pagos'),
    ('tourism', 'hostel', 'hostel'), ('tourism', 'hotel', 'hotel'),
]
# lo que no lleva cartel de comercio (edificios públicos, iglesias, datos sueltos)
EXCLUIR = re.compile(r'^(Mapa |Wine shop in|Locutorio|Información|Centro de visualizacion)', re.I)

# nombres como se leen en el cartel
RENOMBRAR = {
    'Pago Fácil, Western Union': 'Pago Fácil · Western Union', 'Aerolíneas Argentina': 'Aerolíneas Argentinas',
    'Hipotecario': 'Banco Hipotecario', 'Treiding Computacion': 'Treiding Computación',
}

nodos = {}
raiz = ET.parse(osm).getroot()
for n in raiz.iter('node'):
    nodos[n.get('id')] = (float(n.get('lat')), float(n.get('lon')))

carteles = []
for el in raiz:
    if el.tag not in ('node', 'way'):
        continue
    t = {e.get('k'): e.get('v') for e in el.findall('tag')}
    nombre = t.get('name')
    if not nombre or EXCLUIR.search(nombre):
        continue
    rubro = next((r for k, v, r in RUBROS if t.get(k) == v), None)
    if not rubro:
        continue
    if el.tag == 'node':
        x, y = proy(*nodos[el.get('id')])
    else:
        ids = [n.get('ref') for n in el.findall('nd') if n.get('ref') in nodos]
        if not ids:
            continue
        pts = [proy(*nodos[i]) for i in ids]
        x, y = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    d = min(dist_seg(x, y, PEATONAL[i], PEATONAL[i - 1]) for i in range(len(PEATONAL)))
    if d > 16:
        continue
    nombre = re.sub(r'\s*\(.*?\)', '', nombre).strip()
    nombre = RENOMBRAR.get(nombre, nombre)
    # el mismo comercio cargado dos veces (por ejemplo panadería y café): uno solo
    if any(c['n'] == nombre and math.hypot(c['x'] - x, c['y'] - y) < 60 for c in carteles):
        continue
    carteles.append({'n': nombre, 'c': rubro, 'x': round(x, 1), 'y': round(y, 1)})

carteles.sort(key=lambda c: c['x'])
mapa['carteles'] = carteles
mapa['zonaCarteles'] = [round(v, 1) for p in PEATONAL for v in p]
json.dump(mapa, open(salida, 'w'), separators=(',', ':'), ensure_ascii=False)
print(f'carteles: {len(carteles)} en la Peatonal Sarmiento')
for c in carteles:
    print(f"  {c['x']:7.1f} {c['y']:7.1f}  {c['c']:10s} {c['n']}")
