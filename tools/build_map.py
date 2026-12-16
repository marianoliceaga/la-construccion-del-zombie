"""Convierte datos de OpenStreetMap del microcentro de Mendoza en un JSON compacto
para el juego: calles, manzanas, veredas, acequias, árboles, lotes de edificios,
plazas, comercios e intersecciones. Coordenadas en metros: x = este, y = norte,
origen en el Escudo Provincial de la Plaza Independencia."""
import json, math, random, sys, heapq
import xml.etree.ElementTree as ET
from collections import defaultdict
from shapely.geometry import LineString, Polygon, Point, MultiPolygon, box
from shapely.ops import unary_union, polygonize
from shapely import affinity

SRC = sys.argv[1]
OUT = sys.argv[2]
random.seed(1861)  # año del terremoto de Mendoza

LAT0, LON0 = -32.8895651, -68.8453472  # Escudo Provincial (nodo OSM 1729134140)
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 110540.0

# Rectángulo jugable (metros). Fuera de él hay vallas y niebla.
PLAY = (-930.0, -800.0, 1150.0, 700.0)
WORLD = box(PLAY[0] - 170, PLAY[1] - 170, PLAY[2] + 170, PLAY[3] + 170)

WIDTH = {  # ancho de calzada (cordón a cordón), metros
    'primary': 17.0, 'trunk': 18.0, 'secondary': 13.0, 'tertiary': 11.0,
    'residential': 9.5, 'unclassified': 9.0, 'living_street': 6.5, 'pedestrian': 11.0,
}
SIDEWALK = 3.4
ACEQ_W = 0.8
ACEQ_LIP = 0.18
CORNER_CLEAR = 7.0


def xy(lat, lon):
    return ((lon - LON0) * KX, (lat - LAT0) * KY)


root = ET.parse(SRC).getroot()
NODES = {}
NODE_TAGS = {}
for n in root.findall('node'):
    NODES[n.get('id')] = xy(float(n.get('lat')), float(n.get('lon')))
    t = {x.get('k'): x.get('v') for x in n.findall('tag')}
    if t:
        NODE_TAGS[n.get('id')] = t

WAYS = []
for w in root.findall('way'):
    t = {x.get('k'): x.get('v') for x in w.findall('tag')}
    refs = [nd.get('ref') for nd in w.findall('nd') if nd.get('ref') in NODES]
    WAYS.append((w.get('id'), t, refs))

# ---------------------------------------------------------------- calles
names = []
name_idx = {}


def nidx(nm):
    nm = nm or ''
    if nm not in name_idx:
        name_idx[nm] = len(names)
        names.append(nm)
    return name_idx[nm]


streets = []  # (LineString, width, type, name)
for wid, t, refs in WAYS:
    hw = t.get('highway')
    if hw not in WIDTH or len(refs) < 2:
        continue
    if t.get('area') == 'yes':
        continue
    width = WIDTH[hw]
    if t.get('lanes'):
        try:
            width = max(width, min(22.0, 3.3 * float(t['lanes']) + 2.0))
        except ValueError:
            pass
    pts = [NODES[r] for r in refs]
    ls = LineString(pts)
    if not ls.intersects(WORLD):
        continue
    streets.append((ls, width, hw, t.get('name', ''), refs))

print('calles', len(streets))

# Caras (manzanas) por poligonización de los ejes de calle
merged = unary_union([s[0] for s in streets])
faces = [f for f in polygonize(merged) if f.area > 40]
print('caras', len(faces))

# Superficie de calzada
road_polys = []
for ls, width, hw, nm, refs in streets:
    road_polys.append(ls.buffer(width / 2.0, cap_style=2, join_style=2, mitre_limit=3))
roads = unary_union(road_polys)
ped_roads = unary_union([ls.buffer(width / 2.0 + 0.5, cap_style=2, join_style=2)
                         for ls, width, hw, nm, refs in streets if hw == 'pedestrian'])

# Parques
parks = []
grass = []
for wid, t, refs in WAYS:
    if len(refs) < 4 or refs[0] != refs[-1]:
        continue
    poly = Polygon([NODES[r] for r in refs])
    if not poly.is_valid:
        poly = poly.buffer(0)
    if t.get('leisure') == 'park' and poly.area > 1500:
        parks.append((poly, t.get('name', '')))
    elif t.get('landuse') == 'grass' or (t.get('leisure') == 'park' and poly.area <= 1500):
        grass.append(poly)
water = []
for wid, t, refs in WAYS:
    if t.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1]:
        p = Polygon([NODES[r] for r in refs])
        if p.is_valid and p.intersects(WORLD):
            water.append(p)


# Senderos peatonales (para el trazado de las plazas que en OSM no tienen el césped dibujado)
FOOT = []
for wid, t, refs in WAYS:
    if t.get('highway') in ('footway', 'path') and t.get('area') != 'yes' and len(refs) > 1:
        FOOT.append(LineString([NODES[r] for r in refs]))
# Puntos que el césped deja libres (monumentos, juegos, bebederos)
HUECOS = []
for nid, t in NODE_TAGS.items():
    if t.get('tourism') == 'artwork' or t.get('historic') in ('memorial', 'monument'):
        HUECOS.append(Point(NODES[nid]).buffer(4.0))
    elif t.get('leisure') == 'playground':
        HUECOS.append(Point(NODES[nid]).buffer(7.0))


def rnd(v):
    return round(v, 1)


def ring(coords):
    c = list(coords)
    if len(c) > 1 and c[0] == c[-1]:
        c = c[:-1]
    out = []
    for x, y in c:
        out += [rnd(x), rnd(y)]
    return out


def polys_of(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]


def poly_json(p):
    p = p.simplify(0.15)
    o = {'o': ring(p.exterior.coords)}
    if p.interiors:
        o['h'] = [ring(i.coords) for i in p.interiors]
    return o


# ---------------------------------------------------------------- emblemáticos
LAND = {'160979123': 'teatro', '161862221': 'legislatura', '1297761348': 'sanfrancisco', '160945401': 'jesuitas',
        '160945403': 'correo', '169108599': 'pasaje', '1488472983': 'gomez', '222644513': 'loreto',
        '173937955': 'agustinalvarez', '173937954': 'pasadocuyano', '128241058': 'eca',
        '179344888': 'hipotecario', '250705132': 'buci', '250705135': 'bolsa'}
# atrios delante de la fachada (Jesuitas hacia San Martín, jardín del Colegio Agustín Álvarez sobre Chile,
# patio del Museo del Pasado Cuyano sobre Montevideo):
# dirección y largo
ATRIOS = {'160945401': (0.9767, -0.2158, 28), '173937955': (0.9759, -0.2183, 12), '173937954': (0.2125, 0.977, 8)}
PATIOS = set()  # plantas en U cuya envolvente se despeja
# predios cuyo terreno queda libre
SITIOS = set()
# emblemáticos que en OSM son solo un nodo: planta rectangular sobre la línea de edificación de la
# calle nombrada, centrada frente al nodo (frente y fondo en metros)
NODOS = {'3195533122': ('teatromendoza', 'San Juan', 18.0, 44.0), '1735909033': ('bolsa2', 'España', 20.0, 24.0)}
landmarks = []
land_polys = []
site_polys = []
for wid, t, refs in WAYS:
    if wid in SITIOS and len(refs) > 3:
        site_polys.append(Polygon([NODES[r] for r in refs]))
    if wid in LAND and len(refs) > 3:
        landmarks.append({'k': LAND[wid], 'p': ring([NODES[r] for r in refs])})
        land_polys.append(Polygon([NODES[r] for r in refs]).buffer(1.5))
        if wid in PATIOS:
            land_polys.append(Polygon([NODES[r] for r in refs]).convex_hull.buffer(1.0))
        if wid in ATRIOS:
            # atrio delante de la fachada: se despejan los lotes hasta la calle
            dx, dy, d = ATRIOS[wid]
            pg = Polygon([NODES[r] for r in refs])
            land_polys.append(unary_union([pg, affinity.translate(pg, dx * d, dy * d)]).convex_hull)
for nid, (k, calle_n, frente, fondo) in NODOS.items():
    if nid not in NODES:
        continue
    pn = Point(NODES[nid])
    cand = [s for s in streets if s[3] == calle_n]
    if not cand:
        continue
    ls, width = min(((s[0], s[1]) for s in cand), key=lambda s: s[0].distance(pn))
    d0 = ls.project(pn)
    a, b = ls.interpolate(max(0.0, d0 - 1)), ls.interpolate(min(ls.length, d0 + 1))
    L = math.hypot(b.x - a.x, b.y - a.y)
    ux, uy = (b.x - a.x) / L, (b.y - a.y) / L
    c = ls.interpolate(d0)
    nx, ny = -uy, ux
    if (pn.x - c.x) * nx + (pn.y - c.y) * ny < 0:
        nx, ny = -nx, -ny
    off = width / 2 + ACEQ_LIP + ACEQ_W + SIDEWALK
    f0, f1 = off, off + fondo
    h = frente / 2
    pts = [(c.x + ux * s * h + nx * o, c.y + uy * s * h + ny * o) for s, o in ((-1, f0), (1, f0), (1, f1), (-1, f1))]
    landmarks.append({'k': k, 'p': ring(pts)})
    land_polys.append(Polygon(pts).buffer(1.5))
LAND_U = unary_union(land_polys) if land_polys else None
SITE_U = unary_union(site_polys) if site_polys else None
if SITE_U is not None:
    LAND_U = unary_union([LAND_U, SITE_U]) if LAND_U is not None else SITE_U

# ---------------------------------------------------------------- manzanas
blocks = []
all_curbs = []
aceq = []
trees = []
lots = []
plazas = []
islands = []
interiores = []  # manzana dentro de la línea de edificación

for f in faces:
    if not f.intersects(WORLD):
        continue
    curb_g = f.difference(roads)
    for curb in polys_of(curb_g):
        if curb.area < 25:
            continue
        # cordones redondeados
        c2 = curb.buffer(-2.5, join_style=2).buffer(2.5, join_style=1, resolution=4)
        if c2.is_empty or c2.area < 25:
            islands.append(curb)
            all_curbs.append(curb)
            continue
        curb = max(polys_of(c2), key=lambda p: p.area)
        all_curbs.append(curb)
        cen = curb.representative_point()
        park_name = None
        for pp, pn in parks:
            if pp.contains(cen) or (pp.intersection(curb).area > 0.5 * curb.area):
                park_name = pn or 'Plaza'
                break
        inner = curb.buffer(-(ACEQ_LIP + ACEQ_W), join_style=2)
        if inner.is_empty or curb.area < 300:
            islands.append(curb)
            all_curbs.append(curb)
            continue

        # ---- acequias a lo largo de cada lado (no en esquinas, no en peatonales)
        ext = list(curb.exterior.coords)
        if not curb.exterior.is_ccw:
            ext = ext[::-1]
        chans = []
        coords = ext[:-1]
        n = len(coords)
        # segmentos largos (lados de la manzana)
        for i in range(n):
            a = coords[i]
            b = coords[(i + 1) % n]
            L = math.dist(a, b)
            if L < CORNER_CLEAR * 2 + 4:
                continue
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            nx, ny = -uy, ux  # hacia adentro (CCW)
            off = ACEQ_LIP + ACEQ_W / 2
            a2 = (a[0] + ux * CORNER_CLEAR + nx * off, a[1] + uy * CORNER_CLEAR + ny * off)
            b2 = (b[0] - ux * CORNER_CLEAR + nx * off, b[1] - uy * CORNER_CLEAR + ny * off)
            mid = ((a[0] + b[0]) / 2 - nx * 3, (a[1] + b[1]) / 2 - ny * 3)
            if ped_roads.contains(Point(mid)):
                continue
            seg = LineString([a2, b2])
            chans.append(seg)
            aceq.append([rnd(a2[0]), rnd(a2[1]), rnd(b2[0]), rnd(b2[1])])
            # plátanos sobre el borde interno de la acequia
            tl = seg.length
            k = 0.0 + random.uniform(1.5, 4.5)
            toff = ACEQ_W / 2 + 0.55
            while k < tl - 1.0:
                px = a2[0] + ux * k + nx * toff
                py = a2[1] + uy * k + ny * toff
                if random.random() > 0.08:
                    trees.append([rnd(px), rnd(py), round(random.uniform(0.75, 1.25), 2)])
                k += random.uniform(7.5, 10.5)
        chan_polys = unary_union([s.buffer(ACEQ_W / 2, cap_style=2) for s in chans]) if chans else None
        side = curb.difference(chan_polys) if chan_polys is not None else curb

        if park_name:
            inner_p = curb.buffer(-(ACEQ_LIP + ACEQ_W + 2.2), join_style=2)
            if not inner_p.is_empty:
                g_in = sum(g.intersection(inner_p).area for g in grass if g.intersects(inner_p))
                fws = [f for f in FOOT if f.intersects(inner_p)]
                if g_in < 0.15 * inner_p.area and len(fws) >= 5:
                    # trazado real: el césped es lo que dejan los senderos de OSM, las fuentes y los monumentos
                    libre = unary_union([f.buffer(1.7, cap_style=2) for f in fws] + [w.buffer(2.5) for w in water]
                                        + [h for h in HUECOS if h.intersects(inner_p)])
                    for gp in polys_of(inner_p.difference(libre)):
                        if gp.area > 20:
                            grass.append(gp)
                elif g_in < 0.15 * inner_p.area:
                    c = inner_p.centroid
                    R = 400
                    paths = unary_union([
                        LineString([(c.x - R, c.y), (c.x + R, c.y)]).buffer(2.2),
                        LineString([(c.x, c.y - R), (c.x, c.y + R)]).buffer(2.2),
                        LineString([(c.x - R, c.y - R), (c.x + R, c.y + R)]).buffer(1.6),
                        LineString([(c.x - R, c.y + R), (c.x + R, c.y - R)]).buffer(1.6),
                        c.buffer(9),
                        inner_p.exterior.buffer(2.0),
                    ])
                    for gp in polys_of(inner_p.difference(paths)):
                        if gp.area > 20:
                            grass.append(gp)
            plazas.append({'name': park_name, 'side': [poly_json(p) for p in polys_of(side)],
                           'inner': poly_json(curb.buffer(-(ACEQ_LIP + ACEQ_W + 2.2), join_style=2))
                           if not curb.buffer(-(ACEQ_LIP + ACEQ_W + 2.2)).is_empty else None})
            continue

        blines = polys_of(curb.buffer(-(ACEQ_LIP + ACEQ_W + SIDEWALK), join_style=2))
        interiores.extend(blines)
        blocks.append({'side': [poly_json(p) for p in polys_of(side)]})
        bid = len(blocks) - 1
        for bl in blines:
            if bl.area < 60:
                continue
            bl = bl.simplify(0.4)
            depth = random.uniform(16, 24)
            core = bl.buffer(-depth, join_style=2)
            band = bl.difference(core) if not core.is_empty else bl
            ex = list(bl.exterior.coords)
            if not bl.exterior.is_ccw:
                ex = ex[::-1]
            m = len(ex) - 1
            claimed = None
            # edificio de esquina primero: los lados se procesan en orden
            for i in range(m):
                a = ex[i]
                b = ex[i + 1]
                L = math.dist(a, b)
                if L < 3:
                    continue
                ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
                nx, ny = -uy, ux
                t = 0.0
                while t < L - 0.5:
                    w = random.uniform(7, 16)
                    if L - (t + w) < 5:
                        w = L - t
                    t0, t1 = t - (0.0 if t > 0 else 40), t + w + (40 if t + w >= L - 0.01 else 0)
                    strip = Polygon([
                        (a[0] + ux * t0 - nx * 1, a[1] + uy * t0 - ny * 1),
                        (a[0] + ux * t1 - nx * 1, a[1] + uy * t1 - ny * 1),
                        (a[0] + ux * t1 + nx * 60, a[1] + uy * t1 + ny * 60),
                        (a[0] + ux * t0 + nx * 60, a[1] + uy * t0 + ny * 60),
                    ])
                    piece = band.intersection(strip)
                    if claimed is not None:
                        piece = piece.difference(claimed)
                    if LAND_U is not None and piece.intersects(LAND_U) and not piece.is_empty:
                        # lo que pisa un emblemático se recorta y el resto sigue siendo lote, salvo que sea una
                        # astilla o que el lote quede casi todo bajo el emblemático (esquinas, patios, atrios)
                        if piece.intersection(LAND_U).area > 0.5 * piece.area:
                            piece = Polygon()
                        else:
                            piece = piece.difference(LAND_U)
                        piece = unary_union([q for q in polys_of(piece) if q.area > 30 and not q.buffer(-2.2).is_empty])
                    for pc in polys_of(piece):
                        if pc.area < 12:
                            continue
                        pc = pc.simplify(0.3)
                        if pc.is_empty or not isinstance(pc, Polygon):
                            continue
                        cx, cy = pc.centroid.x, pc.centroid.y
                        dcen = math.hypot(cx - 380, cy + 60)  # el centro comercial (San Martín y Sarmiento)
                        r = random.random()
                        if r < 0.03 + 0.08 * max(0, 1 - dcen / 900):
                            floors = random.randint(10, 20)
                        elif r < 0.30:
                            floors = random.randint(4, 9)
                        else:
                            floors = random.randint(1, 3)
                        lots.append({
                            'p': ring(pc.exterior.coords),
                            'f': floors,
                            's': random.randint(0, 7),
                            'e': [rnd(a[0] + ux * max(t, 0)), rnd(a[1] + uy * max(t, 0)), rnd(ux), rnd(uy)],
                        })
                    claimed = strip if claimed is None else claimed.union(strip)
                    t += w
            # interior de la manzana (patios / techos bajos)
            if not core.is_empty:
                if SITE_U is not None:
                    core = core.difference(SITE_U)
                for cp in polys_of(core):
                    if cp.area > 40:
                        lots.append({'p': ring(cp.simplify(0.5).exterior.coords), 'f': 0, 's': 0, 'e': None})

print('manzanas', len(blocks), 'plazas', len(plazas), 'islas', len(islands), 'lotes', len(lots), 'acequias', len(aceq), 'arboles', len(trees))

# ---------------------------------------------------------------- plazas emblemáticas
# Las cinco plazas fundacionales con su aspecto actual: monumentos, fuentes, árboles de OSM (las palmeras
# canarias de la plaza Chile), bancos, faroles y juegos.
PLAZAS = {'Plaza Independencia': 'independencia', 'Plaza San Martín': 'sanmartin', 'Plaza Chile': 'chile',
          'Plaza Italia': 'italia', 'Plaza España': 'espana'}
PALMAS = {'chile': 0.35, 'independencia': 0.06, 'espana': 0.05}  # proporción de palmeras entre los árboles
park_k = [(pp, PLAZAS[pn]) for pp, pn in parks if pn in PLAZAS]


def plaza_de(x, y, margen=2.0):
    pt = Point(x, y)
    for pp, k in park_k:
        if pp.buffer(margen).contains(pt):
            return k
    return None


plaza_det = {'monumentos': [], 'fuentes': [], 'faroles': [], 'juegos': [], 'gradas': []}
MONUS = {'1896973748': 'sanmartin', '1748621359': 'amistad', '1752496627': 'loba', '1809930000': 'friso'}
for nid, t in NODE_TAGS.items():
    x, y = NODES[nid]
    k = plaza_de(x, y)
    if not k:
        continue
    if nid in MONUS:
        plaza_det['monumentos'].append({'k': MONUS[nid], 'x': rnd(x), 'y': rnd(y)})
    elif t.get('tourism') == 'artwork' and t.get('artwork_type') == 'statue':
        plaza_det['monumentos'].append({'k': 'busto', 'x': rnd(x), 'y': rnd(y)})
    elif t.get('leisure') == 'playground':
        plaza_det['juegos'].append([rnd(x), rnd(y)])
    elif t.get('highway') == 'street_lamp':
        plaza_det['faroles'].append([rnd(x), rnd(y), k])
for wid, t, refs in WAYS:
    if len(refs) < 4:
        continue
    pg = Polygon([NODES[r] for r in refs])
    if not pg.is_valid:
        continue
    k = plaza_de(pg.centroid.x, pg.centroid.y)
    if not k:
        continue
    if t.get('historic') == 'memorial':
        plaza_det['monumentos'].append({'k': 'hermandad', 'p': ring(pg.exterior.coords)})
    elif t.get('natural') == 'water':
        c = pg.centroid
        estilo = {'espana': 'azulejo', 'chile': 'mosaico', 'italia': 'dante'}.get(k, 'bandera' if t.get('name') == 'Fuente de la Bandera' else 'simple')
        plaza_det['fuentes'].append({'k': estilo, 'x': rnd(c.x), 'y': rnd(c.y), 'o': ring(pg.exterior.coords)})
    elif t.get('amenity') == 'theatre' or t.get('building') == 'grandstand':
        plaza_det['gradas'].append(ring(pg.exterior.coords))
    elif t.get('leisure') == 'playground':
        plaza_det['juegos'].append([rnd(pg.centroid.x), rnd(pg.centroid.y)])
# faroles a lo largo de los senderos de las plazas que no los tienen en OSM
con_faroles = {f[2] for f in plaza_det['faroles']}
for pp, k in park_k:
    if k in con_faroles:
        continue
    inner = pp.buffer(-4)
    lado = 1
    for f in FOOT:
        if not f.intersects(inner):
            continue
        seg = f.intersection(inner)
        for ls in (seg.geoms if hasattr(seg, 'geoms') else [seg]):
            if not isinstance(ls, LineString) or ls.length < 8:
                continue
            d = 5.0
            while d < ls.length - 3:
                p0, p1 = ls.interpolate(d), ls.interpolate(min(ls.length, d + 0.5))
                L = math.hypot(p1.x - p0.x, p1.y - p0.y) or 1
                nx, ny = -(p1.y - p0.y) / L * lado, (p1.x - p0.x) / L * lado
                px, py = p0.x + nx * 2.1, p0.y + ny * 2.1
                cerca = any(f2[2] == k and abs(f2[0] - px) < 9 and math.hypot(f2[0] - px, f2[1] - py) < 9 for f2 in plaza_det['faroles'])
                if math.hypot(px, py) > 14 and not cerca:
                    plaza_det['faroles'].append([rnd(px), rnd(py), k])
                lado = -lado
                d += 22.0
# árboles de OSM dentro de las plazas (con su especie: las palmeras se dibujan aparte)
osm_trees = []
for nid, t in NODE_TAGS.items():
    if t.get('natural') == 'tree':
        x, y = NODES[nid]
        if plaza_de(x, y):
            if any(w.buffer(1.0).contains(Point(x, y)) for w in water):
                continue  # mapeados dentro del agua de una fuente
            palma = t.get('leaf_type') == 'palm' or t.get('genus') in ('Phoenix', 'Washingtonia')
            osm_trees.append([rnd(x), rnd(y), round(random.uniform(1.0, 1.3), 2)] + ([3] if palma else []))
trees += osm_trees

# Árboles en plazas
grass_out = []
for g in grass:
    if g.intersects(WORLD) and g.area > 15:
        grass_out.append(poly_json(g))
        # árboles dentro del césped
        minx, miny, maxx, maxy = g.bounds
        kp = plaza_de(g.centroid.x, g.centroid.y, 5)
        cnt = int(g.area / 140)
        tries = 0
        placed = 0
        while placed < cnt and tries < cnt * 10:
            tries += 1
            px, py = random.uniform(minx, maxx), random.uniform(miny, maxy)
            if g.buffer(-2).contains(Point(px, py)) and math.hypot(px, py) > 26:
                if any(math.hypot(px - o[0], py - o[1]) < 5 for o in osm_trees):
                    continue
                if any(w.buffer(2.0).contains(Point(px, py)) for w in water):
                    continue  # el césped de OSM a veces pasa por debajo de las fuentes
                tr = [rnd(px), rnd(py), round(random.uniform(0.9, 1.5), 2)]
                if kp and random.random() < PALMAS.get(kp, 0):
                    tr.append(3)
                trees.append(tr)
                placed += 1

# ---------------------------------------------------------------- bancos y canteros
bancos = []
plaza_polys = [pp for pp, pn in parks]
for g in grass:
    if not g.intersects(WORLD) or g.area < 60:
        continue
    if not any(pp.buffer(5).contains(g.centroid) for pp in plaza_polys):
        continue
    ex = list(g.exterior.coords)
    if not g.exterior.is_ccw:
        ex = ex[::-1]
    for i in range(len(ex) - 1):
        a, b = ex[i], ex[i + 1]
        L = math.dist(a, b)
        if L < 9:
            continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        k = random.uniform(3, 6)
        while k < L - 3:
            # afuera del césped (normal hacia la derecha en CCW)
            px = a[0] + ux * k + uy * 1.3
            py = a[1] + uy * k - ux * 1.3
            if math.hypot(px, py) > 14:
                bancos.append([rnd(px), rnd(py), round(math.atan2(uy, ux), 3), 0])
            k += random.uniform(11, 17)
# bancos de OSM en las plazas, mirando al sendero (el respaldo hacia el césped más cercano)
for nid, t in NODE_TAGS.items():
    if t.get('amenity') != 'bench':
        continue
    x, y = NODES[nid]
    if not plaza_de(x, y) or any(math.hypot(x - b[0], y - b[1]) < 4 for b in bancos):
        continue
    pt = Point(x, y)
    cerca = min((g for g in grass if g.distance(pt) < 12), key=lambda g: g.distance(pt), default=None)
    ang = 0.0
    if cerca is not None:
        from shapely.ops import nearest_points
        q = nearest_points(cerca.exterior, pt)[0]
        dx, dy = q.x - x, q.y - y
        if math.hypot(dx, dy) > 0.01:
            ang = math.atan2(-dx, dy)
    bancos.append([rnd(x), rnd(y), round(ang, 3), 0])
# en la plaza España los bancos son de mampostería revestida en azulejos sevillanos
for b in bancos:
    if b[3] == 0 and plaza_de(b[0], b[1]) == 'espana':
        b[3] = 3
for ls, width, hw, nm, refs in streets:
    if hw != 'pedestrian':
        continue
    L = ls.length
    k = 10.0
    tipo = 1
    while k < L - 10:
        p0 = ls.interpolate(k)
        p1 = ls.interpolate(min(L, k + 1))
        ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
        if PLAY[0] < p0.x < PLAY[2] and PLAY[1] < p0.y < PLAY[3]:
            bancos.append([rnd(p0.x), rnd(p0.y), round(ang, 3), tipo])
        tipo = 2 if tipo == 1 else 1
        k += 13.0

# ---------------------------------------------------------------- plazoleta Pellegrini
# Alem entre Primitivo de la Reta y San Juan; al sur, el callejón adoquinado (Vicente López y Planes).
# Remodelada en 2020 respetando su fisonomía: solado de baldosas graníticas de 64 panes como las veredas de
# Alem, fuente y glorieta de mármol blanco de Carrara, pérgolas, bancos y farolas de hierro forjado,
# balaustrada con cadenas en la entrada, canteros con flores y palmeras.
# Se arma al final y con su propio azar: el resto del mapa queda idéntico.
PELL = '160945399'
pell = next((Polygon([NODES[r] for r in refs]) for wid, t, refs in WAYS if wid == PELL), None)
pell_det = None
if pell is not None:
    callejon = 'Vicente López y Planes'
    otras = unary_union([ls.buffer(w / 2.0 + ACEQ_LIP + ACEQ_W + SIDEWALK, cap_style=2, join_style=2)
                         for ls, w, hw, nm, refs in streets if nm != callejon and ls.distance(pell) < 40])
    calz = unary_union([ls.buffer(w / 2.0, cap_style=2) for ls, w, hw, nm, refs in streets if nm == callejon])
    pz = pell.intersection(unary_union(all_curbs)).difference(otras).difference(calz)
    pz = max(polys_of(pz), key=lambda q: q.area).buffer(-0.3, join_style=2).buffer(0.3, join_style=2).simplify(0.2)
    # lo que había: césped de OSM, lotes, árboles y la acequia y vereda del callejón (la plaza llega al adoquín)
    grass_out = [g for g in grass_out if Polygon(list(zip(g['o'][0::2], g['o'][1::2]))).intersection(pell).area < 0.5 * pell.area]
    trees = [t for t in trees if not pz.buffer(0.6).contains(Point(t[0], t[1]))]
    aceq = [a for a in aceq if not pz.buffer(1.0).contains(Point((a[0] + a[2]) / 2, (a[1] + a[3]) / 2))]
    bancos = [b for b in bancos if not pz.buffer(0.5).contains(Point(b[0], b[1]))]
    nuevos = []
    for lt in lots:
        lp = Polygon(list(zip(lt['p'][0::2], lt['p'][1::2])))
        if not lp.intersects(pz):
            nuevos.append(lt)
            continue
        resto = [q for q in polys_of(lp.difference(pz.buffer(0.2, join_style=2))) if q.area > 30 and not q.buffer(-2.2).is_empty]
        for q in resto:
            q = q.simplify(0.3)
            # al sur, sobre el callejón, viviendas bajas
            nuevos.append(dict(lt, p=ring(q.exterior.coords), f=min(lt['f'], 2) if lt['f'] else 0))
    lots = nuevos
    for b in blocks:
        lados = []
        for sd in b['side']:
            g = Polygon(list(zip(sd['o'][0::2], sd['o'][1::2])), [list(zip(h[0::2], h[1::2])) for h in sd.get('h', [])])
            if g.intersects(pz):
                lados += [poly_json(q) for q in polys_of(g.buffer(0).difference(pz)) if q.area > 1]
            else:
                lados.append(sd)
        b['side'] = lados
    plazas.append({'name': 'Plazoleta Pellegrini', 'side': [poly_json(pz)], 'inner': None})

    # marco local: s a lo largo de Alem (hacia San Juan), t hacia el callejón
    ex = list(pz.exterior.coords)
    norte = max(zip(ex, ex[1:]), key=lambda ab: (math.dist(*ab) > 30, (ab[0][1] + ab[1][1]) / 2))  # el borde sobre Alem
    a0, b0 = sorted(norte, key=lambda q: q[0])
    L0 = math.dist(a0, b0)
    ux, uy = (b0[0] - a0[0]) / L0, (b0[1] - a0[1]) / L0
    nx, ny = uy, -ux
    P = lambda s, t: (a0[0] + ux * s + nx * t, a0[1] + uy * s + ny * t)
    st = lambda x, y: ((x - a0[0]) * ux + (y - a0[1]) * uy, (x - a0[0]) * nx + (y - a0[1]) * ny)
    PZ_ST = Polygon([st(x, y) for x, y in ex])
    s0, t0, s1, t1 = PZ_ST.bounds

    def hondo(s):  # borde sur (callejón) en s
        cut = PZ_ST.intersection(LineString([(s, -5), (s, 60)]))
        return cut.bounds[3] if not cut.is_empty else 0
    # eje mayor entre las dos entradas laterales, a media profundidad
    eW = (s0 + 0.5, hondo(s0 + 1.0) / 2)
    sE = max(x for x, y in PZ_ST.exterior.coords if y < 2)  # esquina NE
    eE = (sE - 2.0, hondo(sE - 2.0) / 2)
    ang_eje = math.atan2(eE[1] - eW[1], eE[0] - eW[0])
    def eje(s):
        return eW[1] + (s - eW[0]) * math.tan(ang_eje)
    sF = s0 + (s1 - s0) * 0.5
    F = (sF, eje(sF))  # fuente: en el cruce del eje con el paso de Alem al callejón
    RP = 5.4  # explanada de la fuente
    eje_ln = LineString([(s0 - 3, eje(s0 - 3)), (s1 + 3, eje(s1 + 3))])
    cruz = LineString([(sF, -3), (sF, hondo(sF) + 3)])
    pisado = unary_union([eje_ln.buffer(1.7, cap_style=2), cruz.buffer(1.3, cap_style=2), Point(F).buffer(RP, 24)])
    canteros = [q for q in polys_of(PZ_ST.buffer(-0.55, join_style=2).difference(pisado)) if q.area > 6]
    rp = random.Random(1929)  # año de su inauguración
    ag = lambda o: [v for s, t in o for v in (rnd(P(s, t)[0]), rnd(P(s, t)[1]))]
    for q in canteros:
        q = q.buffer(-0.25, join_style=1).buffer(0.25, join_style=1) if not q.buffer(-0.25).is_empty else q
        if q.is_empty:
            continue
        grass_out.append({'o': ag(list(q.exterior.coords)[:-1])})
    # fuente octogonal de mármol de Carrara, con taza central
    agua = Polygon([(F[0] + math.cos(k * math.pi / 4 + math.pi / 8) * 2.45, F[1] + math.sin(k * math.pi / 4 + math.pi / 8) * 2.45) for k in range(8)])
    agua_m = Polygon([P(s, t) for s, t in agua.exterior.coords])
    water.append(agua_m)
    fx, fy = P(*F)
    plaza_det['fuentes'].append({'k': 'carrara', 'x': rnd(fx), 'y': rnd(fy), 'o': ring(agua_m.exterior.coords)})
    # pérgolas de columnas de mármol y vigas de hierro, sobre el eje, una de cada lado de la fuente
    per = []
    for sc in (s0 + (sF - s0) * 0.38, sF + (s1 - sF) * 0.6):
        x, y = P(sc, eje(sc))
        per.append([rnd(x), rnd(y), round(math.atan2(uy, ux) + ang_eje * -1 + 0.0, 4), 9.0, 3.3])
    # entradas: Alem (principal, con las cadenas), callejón, Primitivo de la Reta y San Juan
    ents = {'N': (sF, 0.0, 3.2), 'S': (sF, hondo(sF), 2.6), 'W': (eW[0] - 0.5, eW[1], 3.4), 'E': (sE + 1, eE[1], 3.4)}
    huecos = unary_union([Point(s, t).buffer(w / 2 + 0.2, 8) for s, t, w in ents.values()])
    anillo = PZ_ST.buffer(-0.25, join_style=2).exterior
    bal = []
    resto = anillo.difference(huecos)
    for ln in (resto.geoms if hasattr(resto, 'geoms') else [resto]):
        if isinstance(ln, LineString) and ln.length > 1:
            bal.append(ag(list(ln.coords)))
    # cadenas de la entrada principal: de los pilares de la balaustrada a dos bolardos sobre la vereda de Alem
    cad = []
    for sg in (-1, 1):
        sx = sF + sg * (3.2 / 2 + 0.25)
        x0_, y0_ = P(sx, 0.25)
        x1_, y1_ = P(sx + sg * 0.6, -2.1)
        cad.append([rnd(x0_), rnd(y0_), rnd(x1_), rnd(y1_)])
    # flores en el borde de los canteros (geranios, petunias, copetes, lavanda)
    flores = []
    for q in canteros:
        bq = q.buffer(-0.5, join_style=2)
        for g in polys_of(bq):
            ln = g.exterior
            d = 0.3
            while d < ln.length - 0.6:
                p0, p1 = ln.interpolate(d), ln.interpolate(min(ln.length, d + 1.0))
                if PZ_ST.exterior.distance(p0) < 1.2 or PZ_ST.exterior.distance(p1) < 1.2:
                    d += 1.05  # contra la balaustrada, césped solo: las flores bordean los senderos
                    continue
                (xa, ya), (xb, yb) = P(p0.x, p0.y), P(p1.x, p1.y)
                flores.append([rnd((xa + xb) / 2), rnd((ya + yb) / 2), round(math.atan2(yb - ya, xb - xa), 3),
                               round(math.hypot(xb - xa, yb - ya), 2), rp.randrange(4)])
                d += 1.05
    # palmeras: cuatro en diagonal alrededor de la fuente y una en cada extremo
    cands = [(F[0] + math.cos(a) * 7.6, F[1] + math.sin(a) * 7.6) for a in (0.7, 2.44, 3.84, 5.58)]
    cands += [(s0 + 6, eje(s0 + 6) + 4.2), (s1 - 9, eje(s1 - 9) + 6.5), (s1 - 9, eje(s1 - 9) - 4.0)]
    for c in cands:
        if any(q.buffer(-1.1).contains(Point(c)) for q in canteros):
            x, y = P(*c)
            trees.append([rnd(x), rnd(y), round(rp.uniform(1.05, 1.3), 2), 3])
    # bancos de hierro forjado: rodeando la fuente y bajo las pérgolas, mirando al paso
    def banco(s, t, ds, dt):
        x, y = P(s, t)
        dx, dy = ux * ds + nx * dt, uy * ds + ny * dt
        bancos.append([rnd(x), rnd(y), round(math.atan2(dx, -dy), 3), 4])
    for a in (0.785, 2.356, 3.927, 5.498):
        banco(F[0] + math.cos(a) * 4.5, F[1] + math.sin(a) * 4.5, -math.cos(a), -math.sin(a))
    for px_, py_, ang_, Lp, Wp in per:
        sc, tc = st(px_, py_)
        for k in (-1, 1):
            for sg in (-1, 1):
                banco(sc + k * 2.3, tc + sg * 1.15, 0, -sg)
    # farolas: en las bocas del paso transversal, en la entrada principal y en las laterales
    far = []
    for sg in (-1, 1):
        for tt in (F[1] - RP - 0.4, F[1] + RP + 0.4):
            far.append((F[0] + sg * 1.9, tt))
        far.append((sF + sg * 2.4, 1.0))
    far += [(eW[0] + 1.6, eW[1] - 2.2), (eE[0] - 1.4, eE[1] + 2.2)]
    for s, t in far:
        x, y = P(s, t)
        plaza_det['faroles'].append([rnd(x), rnd(y), 'pellegrini'])
    plaza_det['pellegrini'] = {'bal': bal, 'cad': cad, 'per': per, 'flores': flores}
    print('pellegrini', round(pz.area), 'canteros', len(canteros), 'flores', len(flores), 'bancos', 12, 'tramos', len(bal))

# ---------------------------------------------------------------- intersecciones y grafo
deg = defaultdict(set)
node_streets = defaultdict(set)
adj = defaultdict(list)
for ls, width, hw, nm, refs in streets:
    for i, r in enumerate(refs):
        node_streets[r].add(nm)
        if i > 0:
            a, b = refs[i - 1], refs[i]
            d = math.dist(NODES[a], NODES[b])
            adj[a].append((b, d))
            adj[b].append((a, d))
            deg[a].add(b)
            deg[b].add(a)

inters = []
for nid, nb in deg.items():
    nms = [x for x in node_streets[nid] if x]
    if len(nb) >= 3 and len(set(nms)) >= 2:
        x, y = NODES[nid]
        if PLAY[0] < x < PLAY[2] and PLAY[1] < y < PLAY[3]:
            inters.append((nid, x, y, sorted(set(nms))))

# Distancia por calles desde cada nodo hasta el escudo
dist = {}
pq = []
for nid in adj:
    x, y = NODES[nid]
    d0 = math.hypot(x, y)
    if d0 < 160:
        dist[nid] = d0
        heapq.heappush(pq, (d0, nid))
while pq:
    d, u = heapq.heappop(pq)
    if d > dist.get(u, 1e18):
        continue
    for v, w in adj[u]:
        nd = d + w
        if nd < dist.get(v, 1e18):
            dist[v] = nd
            heapq.heappush(pq, (nd, v))

inter_out = []
for nid, x, y, nms in inters:
    inter_out.append({'x': rnd(x), 'y': rnd(y), 'n': [nidx(s) for s in nms], 'd': round(dist.get(nid, -1))})

# ---------------------------------------------------------------- comercios
CATS = {
    ('amenity', 'pharmacy'): 'farmacia', ('shop', 'kiosk'): 'kiosco', ('shop', 'newsagent'): 'kiosco',
    ('shop', 'convenience'): 'almacen', ('shop', 'books'): 'libreria', ('shop', 'stationery'): 'libreria',
    ('amenity', 'cafe'): 'cafe', ('amenity', 'restaurant'): 'resto', ('amenity', 'fast_food'): 'rapida',
    ('amenity', 'ice_cream'): 'helados', ('shop', 'bakery'): 'panaderia', ('amenity', 'bank'): 'banco',
    ('shop', 'clothes'): 'ropa', ('shop', 'shoes'): 'calzado', ('shop', 'optician'): 'optica',
    ('amenity', 'bar'): 'bar', ('amenity', 'pub'): 'bar', ('tourism', 'hotel'): 'hotel',
    ('shop', 'mobile_phone'): 'celulares', ('shop', 'electronics'): 'electro', ('shop', 'computer'): 'electro',
    ('shop', 'hairdresser'): 'peluqueria', ('shop', 'copyshop'): 'fotocopias', ('shop', 'hardware'): 'ferreteria',
    ('shop', 'supermarket'): 'super', ('shop', 'jewelry'): 'joyeria', ('amenity', 'payment_centre'): 'pagos',
    ('shop', 'travel_agency'): 'turismo', ('tourism', 'hostel'): 'hostel', ('shop', 'wine'): 'vinoteca',
}
shops = []
for nid, t in NODE_TAGS.items():
    for (k, v), cat in CATS.items():
        if t.get(k) == v:
            x, y = NODES[nid]
            if PLAY[0] < x < PLAY[2] and PLAY[1] < y < PLAY[3]:
                shops.append([cat, rnd(x), rnd(y)])
            break

# ---------------------------------------------------------------- calles (para minimapa y HUD)
street_out = []
for ls, width, hw, nm, refs in streets:
    c = ls.intersection(WORLD.buffer(60))
    for g in ([c] if isinstance(c, LineString) else list(getattr(c, 'geoms', []))):
        if isinstance(g, LineString) and len(g.coords) > 1:
            street_out.append({'n': nidx(nm), 'w': width, 't': hw[0:3], 'p': ring(g.coords) if False else
                               [v for xy_ in g.coords for v in (rnd(xy_[0]), rnd(xy_[1]))]})


ground = unary_union([f for f in faces] + [roads]).intersection(WORLD)
curbs_u = unary_union(all_curbs)
asphalt = ground.difference(curbs_u)
ped_area = ped_roads.intersection(asphalt)
asphalt = asphalt.difference(ped_roads)
# callejones adoquinados (living_street de adoquín: el de la plazoleta Pellegrini, el pasaje Rubén Lemos)
SETT = [(t.get('name', ''), LineString([NODES[r] for r in refs])) for wid, t, refs in WAYS
        if t.get('highway') == 'living_street' and t.get('surface') == 'sett' and len(refs) > 1]
SETT_N = {nm for nm, ln in SETT}
adoq = unary_union([ln.buffer(WIDTH['living_street'] / 2.0, cap_style=2, join_style=2, mitre_limit=3) for nm, ln in SETT]).intersection(asphalt) if SETT else Polygon()
asphalt = asphalt.difference(adoq)
print('asfalto', len(polys_of(asphalt)))

for so in street_out:
    if so['t'] == 'liv' and names[so['n']] in SETT_N:
        so['a'] = 1  # adoquín: sin líneas pintadas
out = {
    'origin': [LAT0, LON0], 'play': PLAY, 'names': names,
    'streets': street_out, 'blocks': blocks, 'plazas': plazas,
    'islands': [poly_json(p) for p in islands if p.intersects(WORLD)],
    'aceq': aceq, 'trees': trees, 'lots': lots, 'grass': grass_out,
    'water': [poly_json(p) for p in water], 'bancos': bancos, 'plazaDet': plaza_det, 'inters': inter_out, 'shops': shops,
    'landmarks': landmarks, 'asphalt': [poly_json(p) for p in polys_of(asphalt) if p.area > 2],
    'ped': [poly_json(p) for p in polys_of(ped_area) if p.area > 2],
    'adoq': [poly_json(p) for p in polys_of(adoq) if p.area > 2],
}
with open(OUT, 'w') as fh:
    json.dump(out, fh, separators=(',', ':'), ensure_ascii=False)
print('json', OUT)
