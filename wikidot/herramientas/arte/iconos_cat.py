import sys, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from svgico import *
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from shapely import affinity

ICONOS = []
def nuevo(i, espejo=False):
    ic = Icono(i, espejo); ICONOS.append(ic); return ic

# ------------------------------------------------------------ conjuros: libro abierto con estrella
ic = nuevo('ico-conjuros')
def pagina(lado, dy=0, ex=0):
    s_ = -1 if lado == 'i' else 1
    top = bezier((50, 36 + dy), (50 + s_ * 14, 26 + dy), (50 + s_ * 30, 26 + dy), (50 + s_ * (42 + ex), 31 + dy), n=30)
    bot = bezier((50 + s_ * (42 + ex), 72 + dy), (50 + s_ * 30, 67 + dy), (50 + s_ * 14, 70 + dy), (50, 80 + dy), n=30)
    return Polygon(np.vstack([top, bot]))
for dy, ex, w in ((9, 3.5, 2.2), (6, 2.2, 1.0), (3, 1.0, 1.0)):
    for lado in ('i', 'd'):
        g = pagina(lado, dy, ex); ic.tapar(g); ic.contorno(g, w)
for lado in ('i', 'd'):
    g = pagina(lado); ic.tapar(g); ic.contorno(g, 2.4)
    s_ = -1 if lado == 'i' else 1
    for y in np.arange(39, 68, 4.6):
        x0, x1 = 50 + s_ * 8, 50 + s_ * 37
        ic.curva((x0, y + 1.5), ((x0 + x1) / 2, y - 1.2), (x1, y - 0.4), w=0.75, n=10)
    ic.trama(g.intersection(rect(50, 20, 50 + s_ * 7, 90)), 90 + s_ * 6, 1.5, 0.7)
    if s_ > 0: ic.trama(g.difference(affinity.translate(g, -4, -5)), -50, 2.2, 0.7)
ic.linea([(50, 36), (50, 80)], 1.8)
C = np.array([50, 47])
puntas = [(0, 28), (90, 21), (180, 24), (270, 21), (45, 10), (135, 10), (225, 10), (315, 10)]
geo = []
for a, l in puntas:
    t = np.deg2rad(a - 90); p = C + l * np.array([np.cos(t), np.sin(t)])
    q1 = C + 4.6 * np.array([np.cos(t - 0.62), np.sin(t - 0.62)]); q2 = C + 4.6 * np.array([np.cos(t + 0.62), np.sin(t + 0.62)])
    geo.append((p, q1, q2))
estrella = unary_union([Polygon([tuple(C), tuple(q1), tuple(p), tuple(q2)]) for p, q1, q2 in geo])
ic.tapar(estrella.buffer(1.6))
for p, q1, q2 in geo:
    ic.relleno(Polygon([tuple(C), tuple(p), tuple(q2)]))
    ic.linea([tuple(C), tuple(q1), tuple(p), tuple(q2), tuple(C)], 1.2)
for a in range(22, 360, 45):
    t = np.deg2rad(a); ic.linea([(50 + 13 * np.cos(t), 47 + 13 * np.sin(t)), (50 + 19 * np.cos(t), 47 + 19 * np.sin(t))], 0.7)

# ------------------------------------------------------------ clases: yelmo corintio con cimera (mira a la derecha)
ic = nuevo('ico-clases', espejo=True)
cresta = poli([(30, 20), (30, 8), (42, 2), (62, 1), (80, 6), (92, 18), (97, 34), (95, 48), (88, 40), (84, 30), (72, 22), (50, 17)], 140)
ic.contorno(cresta, 2.0)
for k in range(15):
    t = k / 14
    p0 = (33 + 50 * t, 19 + 9 * t ** 1.5)
    p2 = (31 + 64 * t ** 0.85, 5 + 40 * t ** 1.7)
    ic.curva(p0, ((p0[0] + p2[0]) / 2 - 5 + 4 * t, (p0[1] + p2[1]) / 2 - 7 + 3 * t), p2, w=0.85, n=14)
casco = poli([(24, 44), (26, 30), (36, 19), (52, 15), (68, 18), (80, 28), (85, 44), (86, 58), (92, 70), (88, 78), (76, 76), (66, 78),
              (56, 86), (42, 90), (32, 86), (28, 76), (26, 66), (21, 60), (19, 52)], 220)
ic.tapar(casco.buffer(0.5)); ic.contorno(casco, 2.6)
ic.sombra(casco, dist=10, ang=65, paso=1.9, w=0.85, cruz=True)
borde = bezier((22, 42), (44, 38), (66, 40), (82, 46), n=30); ic.linea(borde, 1.3)
ic.linea(bezier((70, 44), (74, 56), (72, 70), (64, 80), n=24), 1.4)
ojo = poli([(22, 47), (34, 45), (46, 45), (51, 48.5), (44, 52), (34, 52), (31, 56), (30, 86), (27.5, 85), (26, 60), (22, 55), (20, 51)], 160)
ic.tapar(ojo); ic.relleno(ojo)
ic.contorno(ojo, 1.0)
nariz = poli([(19, 52), (22, 55), (25, 62), (22, 68), (18, 60)], 40); ic.tapar(nariz); ic.contorno(nariz, 1.6)
ic.linea(bezier((38, 58), (48, 60), (58, 66), (62, 80), n=20), 0.9)

# ------------------------------------------------------------ razas: enano y elfa de perfil (miran a la derecha)
ic = nuevo('ico-razas', espejo=True)
enano = poli([(30, 12), (18, 18), (13, 27), (12, 33), (8, 38), (6, 44), (10, 48), (8, 52), (6, 60), (8, 74), (14, 88), (26, 98), (40, 98),
              (48, 90), (54, 98), (60, 98), (58, 80), (56, 62), (58, 46), (56, 30), (50, 18), (40, 12)], 260)
ic.contorno(enano, 2.2)
barba = poli([(10, 48), (8, 52), (6, 60), (8, 74), (14, 88), (26, 98), (40, 98), (46, 86), (44, 70), (40, 58), (30, 56), (20, 52)], 160)
for k in range(9):
    x = 10 + k * 3.8
    ic.curva((x + 2, 54 + k * 0.4), (x - 2, 68), (x + 3, 82), (x + 1, 94 - abs(k - 4) * 1.5), w=0.85, n=16)
ic.curva((8, 50), (16, 54), (24, 52), (32, 56), w=1.8)
ic.curva((14, 30), (20, 27), (27, 29), w=1.6)
ic.relleno(elipse(20, 34, 2.0, 1.2, -5))
ic.curva((10, 40), (13, 43), (16, 41), w=1.0)
for k in range(6):
    ic.curva((34 + k * 3.5, 14 + k * 0.5), (42 + k * 2, 30), (40 + k * 2.6, 52), w=0.8, n=14)
ic.sombra(enano.difference(barba), dist=7, ang=75, paso=2.0, w=0.75)
elfa = poli([(62, 12), (54, 18), (50, 26), (49, 32), (44, 40), (48, 43), (47, 47), (49, 50), (48, 53), (51, 58), (56, 62), (60, 70), (58, 86), (54, 98),
             (98, 98), (97, 78), (96, 54), (92, 30), (86, 16), (76, 10)], 300)
ic.tapar(elfa.buffer(0.8)); ic.contorno(elfa, 2.4)
pelo = elfa.intersection(Polygon([(64, 6), (100, 6), (100, 100), (74, 100), (78, 70), (72, 46), (64, 30), (60, 16)]))
for k in range(11):
    x = 66 + k * 2.8
    ic.curva((x - 6, 12 + k * 0.8), (x + 4, 36), (x, 66), (x + 3, 96), w=0.8, n=18)
oreja = poli([(70, 40), (82, 24), (88, 16), (84, 32), (76, 46), (71, 47)], 60)
ic.tapar(oreja.buffer(0.7)); ic.contorno(oreja, 1.6); ic.curva((74, 42), (80, 33), (86, 22), w=0.7)
ic.curva((52, 28), (56, 26), (61, 28), w=1.0)
ic.relleno(elipse(56, 32, 2.0, 1.0, -6))
ic.curva((48, 47), (50, 48), (52, 47), w=0.8)
ic.sombra(elfa.difference(pelo), dist=6, ang=80, paso=2.1, w=0.7)

# ------------------------------------------------------------ trasfondos: mochila
ic = nuevo('ico-trasfondos')
rollo = poli([(24, 12), (74, 12), (80, 21), (74, 30), (24, 30), (18, 21)], 80)
ic.contorno(rollo, 2.2)
ic.trama(rollo.intersection(rect(18, 23, 82, 31)), 0, 1.8, 0.8)
for x in (30, 66):
    ic.linea([(x, 11), (x, 31)], 2.0); ic.linea([(x + 2.5, 11), (x + 2.5, 31)], 1.0)
ic.contorno(elipse(76, 21, 4.5, 8.5), 1.2); ic.curva((76, 15), (79, 21), (76, 26), w=0.8)
cuerpo = poli([(22, 30), (78, 30), (82, 50), (84, 78), (78, 90), (22, 90), (16, 78), (18, 50)], 160)
ic.tapar(cuerpo); ic.contorno(cuerpo, 2.5)
ic.sombra(cuerpo, dist=9, ang=60, paso=2.1, w=0.85, cruz=True)
solapa = poli([(21, 31), (79, 31), (80, 46), (72, 56), (50, 62), (28, 56), (20, 46)], 140)
ic.tapar(solapa); ic.contorno(solapa, 2.2)
ic.sombra(solapa, dist=5, ang=55, paso=2.2, w=0.75)
ic.curva((24, 50), (50, 59), (76, 50), w=0.9)
correa = rect(46, 56, 54, 82)
ic.tapar(correa); ic.contorno(correa, 1.5)
hebilla = rect(43, 66, 57, 75)
ic.tapar(hebilla); ic.contorno(hebilla, 1.8); ic.linea([(50, 66), (50, 72)], 1.4)
bolsillo = poli([(28, 68), (42, 68), (42, 86), (28, 86)], None)
ic.contorno(bolsillo, 1.3); ic.trama(rect(28, 80, 42, 86), 0, 1.7, 0.7)
ic.linea([(60, 68), (72, 68)], 1.0)

# ------------------------------------------------------------ dotes: corona de laurel
ic = nuevo('ico-dotes')
for s_ in (-1, 1):
    rama = bezier((50 - s_ * 8, 90), (50 + s_ * 36, 80), (50 + s_ * 44, 44), (50 + s_ * 24, 10), n=80)
    ic.linea(rama, 1.8)
    for k, t in enumerate(np.linspace(0.1, 0.98, 9)):
        i = int(t * (len(rama) - 1)); p = rama[i]; d = rama[min(i + 1, len(rama) - 1)] - rama[max(i - 1, 0)]
        ang = np.degrees(np.arctan2(d[1], d[0]))
        for lado in ((1, -1) if k < 8 else (0,)):
            a = ang + lado * 36 * -s_ if lado else ang
            largo = 15 - 4 * t
            hoja = poli([(0, 0), (largo * 0.35, -largo * 0.17), (largo, 0), (largo * 0.35, largo * 0.17)], 40)
            hoja = affinity.translate(affinity.rotate(hoja, a, origin=(0, 0)), p[0], p[1])
            ic.tapar(hoja); ic.contorno(hoja, 1.3)
            tip = np.array(hoja.exterior.coords)[np.argmax(np.linalg.norm(np.array(hoja.exterior.coords) - p, axis=1))]
            ic.linea([tuple(p), tuple(p + (tip - p) * 0.8)], 0.6)
            sombra = hoja.difference(affinity.translate(hoja, -1.0, -1.6))
            ic.trama(sombra, a + 70, 1.3, 0.55)
for s_ in (-1, 1):
    ic.curva((50, 86), (50 + s_ * 6, 92), (50 + s_ * 12, 97), w=1.6)

# ------------------------------------------------------------ objetos mágicos: frasco
ic = nuevo('ico-objetos')
for a in range(0, 360, 24):
    t = np.deg2rad(a); r0 = 36 if a % 48 == 0 else 38; r1 = 44 if a % 48 == 0 else 41
    if 60 < a < 120: continue
    ic.linea([(50 + r0 * np.cos(t), 58 + r0 * np.sin(t)), (50 + r1 * np.cos(t), 58 + r1 * np.sin(t))], 1.0)
cuerpo = unary_union([circulo(50, 64, 25), rect(43, 24, 57, 46)])
ic.tapar(cuerpo.buffer(1)); ic.contorno(cuerpo, 2.5)
liquido = circulo(50, 64, 25).intersection(Polygon(np.vstack([[(20, 60)], [(x, 60 + 1.6 * np.sin(x / 4)) for x in np.arange(20, 82, 2)], [(82, 60), (82, 95), (20, 95)]])))
ic.trama(liquido, 0, 1.55, 0.95)
ic.trama(liquido.difference(affinity.translate(liquido, -6, -6)), -60, 1.9, 0.8)
ic.curva((26, 60), (50, 57), (74, 60), w=1.2)
brillo = poli([(34, 58), (33, 50), (38, 44), (42, 46), (38, 52), (37, 58)], 40)
ic.tapar(brillo)
for cx, cy, r in [(44, 72, 2.4), (56, 78, 1.8), (50, 68, 1.4)]:
    ic.tapar(circulo(cx, cy, r + 0.6)); ic.contorno(circulo(cx, cy, r), 1.0)
ic.sombra(circulo(50, 64, 25).difference(liquido), dist=7, ang=60, paso=2.2, w=0.75)
labio = rect(41, 21, 59, 26); ic.tapar(labio); ic.contorno(labio, 2.0)
corcho = poli([(44, 21), (45, 10), (55, 10), (56, 21)], None)
ic.tapar(corcho); ic.contorno(corcho, 1.8); ic.trama(corcho, 90, 2.0, 0.8)
for cx, cy, r in [(22, 30, 5), (80, 26, 4), (84, 44, 3)]:
    for a in (0, 90):
        t = np.deg2rad(a); ic.linea([(cx - r * np.cos(t), cy - r * np.sin(t)), (cx + r * np.cos(t), cy + r * np.sin(t))], 1.1)

# ------------------------------------------------------------ bestiario: cabeza de bestia rugiente
ic = nuevo('ico-monstruos', espejo=True)
rng = np.random.default_rng(5)
crin = []
for k, a in enumerate(np.linspace(-150, 200, 30)):
    t = np.deg2rad(a); r = (40 if k % 2 == 0 else 30) + rng.random() * 4
    crin.append((60 + r * np.cos(t), 50 + r * 0.95 * np.sin(t)))
crin = poli(crin, 160)
ic.contorno(crin, 1.8)
for k, a in enumerate(np.linspace(-140, 190, 22)):
    t = np.deg2rad(a)
    p0 = (60 + 14 * np.cos(t), 50 + 14 * np.sin(t)); p1 = (60 + 34 * np.cos(t + 0.12), 50 + 33 * np.sin(t + 0.12))
    ic.curva(p0, ((p0[0] + p1[0]) / 2 + 3 * np.sin(t), (p0[1] + p1[1]) / 2 - 3 * np.cos(t)), p1, w=0.9, n=12)
cabeza = poli([(46, 22), (36, 26), (28, 32), (20, 36), (12, 42), (10, 48), (14, 51), (24, 52), (36, 55), (44, 58), (40, 62), (26, 64), (18, 68),
               (20, 74), (32, 78), (48, 80), (60, 76), (66, 64), (66, 48), (62, 32), (56, 24)], 220)
ic.tapar(cabeza.buffer(0.8)); ic.contorno(cabeza, 2.5)
boca = poli([(14, 51), (26, 53), (38, 56), (43, 59), (36, 61), (24, 63), (19, 66), (17, 60)], 80)
ic.tapar(boca); ic.relleno(boca)
for p in [((18, 51), (20, 59), (22, 51.5)), ((30, 54), (31.5, 59), (33, 54.6))]:
    g = Polygon(p); ic.tapar(g.buffer(0.4)); ic.contorno(g, 0.9)
for p in [((20, 66), (22, 59), (24, 65.5))]:
    g = Polygon(p); ic.tapar(g.buffer(0.4)); ic.contorno(g, 0.9)
ic.sombra(cabeza.difference(boca), dist=8, ang=70, paso=2.1, w=0.8, cruz=True)
ic.relleno(poli([(30, 33), (38, 30), (41, 34), (34, 36)], 30))
ic.curva((26, 30), (34, 26), (44, 28), w=1.6)
ic.curva((12, 44), (16, 41), (20, 42), w=1.4)
ic.curva((22, 38), (30, 42), (34, 50), w=0.9); ic.curva((36, 40), (44, 46), (48, 56), w=0.9)
oreja = poli([(50, 18), (56, 10), (62, 20), (58, 26)], 40); ic.tapar(oreja); ic.contorno(oreja, 1.6)
for x, y in [(22, 46), (25, 47), (28, 46.5)]: ic.relleno(circulo(x, y, 0.6))

# ------------------------------------------------------------ reglas: balanza
ic = nuevo('ico-reglas')
for s in (-1, 1):
    x = 50 + s * 34
    for dx in (-12, 0, 12):
        ic.linea([(x, 28), (x + dx, 62)], 0.9)
    plato = Polygon(np.vstack([[(x - 15, 62)], bezier((x - 15, 62), (x - 10, 74), (x + 10, 74), (x + 15, 62), n=20)]))
    ic.tapar(plato); ic.contorno(plato, 2.0)
    ic.trama(plato.difference(affinity.translate(plato, -4, -3)), 30, 1.8, 0.75)
    ic.linea([(x - 15, 62), (x + 15, 62)], 2.2)
viga = poli([(14, 26), (50, 22), (86, 26), (86, 30), (50, 27), (14, 30)], None)
ic.tapar(viga); ic.contorno(viga, 1.8)
for s in (-1, 1): ic.tapar(circulo(50 + s * 34, 28, 2.4)); ic.contorno(circulo(50 + s * 34, 28, 2.4), 1.4)
poste = rect(47, 20, 53, 84); ic.tapar(poste); ic.contorno(poste, 2.0); ic.trama(rect(50.5, 20, 53, 84), 90, 1.2, 0.7)
ic.tapar(circulo(50, 16, 4.5)); ic.contorno(circulo(50, 16, 4.5), 2.0)
ic.curva((47, 12), (50, 4), (53, 12), w=1.6)
base = poli([(36, 84), (64, 84), (68, 90), (32, 90)], None); ic.tapar(base); ic.contorno(base, 2.0)
pie = rect(26, 90, 74, 95); ic.tapar(pie); ic.contorno(pie, 2.2); ic.trama(pie, 0, 1.6, 0.7)
ic.trama(base.difference(affinity.translate(base, -5, 0)), 80, 1.5, 0.7)

# ------------------------------------------------------------ varios: cofre abierto con monedas
ic = nuevo('ico-varios')
tapa = poli([(16, 42), (14, 28), (22, 16), (50, 10), (78, 16), (86, 28), (84, 42)], 120)
ic.contorno(tapa, 2.3)
interior = poli([(20, 42), (19, 32), (50, 27), (81, 32), (80, 42)], None)
ic.trama(interior, 15, 1.5, 0.9)
ic.trama(tapa.difference(interior).intersection(rect(10, 0, 90, 30)), 70, 2.1, 0.75)
for x in (25, 75): ic.curva((x, 30), (x - (50 - x) * 0.05, 20), (x + (50 - x) * 0.2, 13), w=2.0)
rng = np.random.default_rng(3)
monton = []
for fila, (y, n_, ancho) in enumerate([(50, 8, 62), (45, 7, 52), (40, 5, 38), (35.5, 3, 22)]):
    for k in range(n_):
        cx = 50 - ancho / 2 + ancho * (k + 0.5) / n_ + rng.random() * 2 - 1
        monton.append((cx, y + rng.random() * 1.5))
for cx, cy in monton:
    m = elipse(cx, cy, 4.6, 2.3, rng.random() * 20 - 10); ic.tapar(m.buffer(0.35)); ic.contorno(m, 1.0)
    ic.linea([(cx - 2.2, cy + 0.7), (cx + 2.2, cy + 0.7)], 0.55)
gema = Polygon([(62, 38), (66, 34), (70, 38), (66, 43)]); ic.tapar(gema.buffer(0.4)); ic.contorno(gema, 1.0); ic.relleno(Polygon([(66, 34), (70, 38), (66, 43)]))
caja = rect(14, 52, 86, 90)
ic.tapar(caja); ic.contorno(caja, 2.5)
for y in (62, 72, 82): ic.linea([(15, y), (85, y)], 0.8)
ic.sombra(caja, dist=10, ang=75, paso=2.0, w=0.8)
for x in (20, 73):
    b = rect(x, 52, x + 7, 90); ic.tapar(b); ic.contorno(b, 1.6)
    for y in (57, 85): ic.relleno(circulo(x + 3.5, y, 1.1))
placa = poli([(43, 54), (57, 54), (57, 67), (50, 71), (43, 67)], None)
ic.tapar(placa); ic.contorno(placa, 1.8)
ic.relleno(unary_union([circulo(50, 59.5, 1.9), Polygon([(49, 60.5), (51, 60.5), (52, 65.5), (48, 65.5)])]))
ic.linea([(13, 52), (87, 52)], 2.4)

# ------------------------------------------------------------ d20
ic = nuevo('ico-d20')
Hx = [(50, 6), (88, 28), (88, 72), (50, 94), (12, 72), (12, 28)]
T = [(50, 30), (29, 66), (71, 66)]
ic.relleno(Polygon([T[1], T[2], Hx[3]]).difference(Polygon([T[1], T[2], Hx[3]]).buffer(-3.2)))
for a, b in [(0, 0), (0, 1), (0, 5), (1, 5), (1, 4), (1, 3), (2, 1), (2, 2), (2, 3)]:
    ic.linea([T[a], Hx[b]], 2.0)
ic.contorno(Polygon(T), 2.6)
ic.contorno(Polygon(Hx), 3.0)
ic.trama(Polygon([T[0], Hx[0], Hx[1]]), 60, 3.2, 1.0)
ic.trama(Polygon([T[2], Hx[1], Hx[2]]), 60, 3.2, 1.0)
ic.trama(Polygon([T[2], Hx[2], Hx[3]]), 60, 2.6, 1.0)

# ------------------------------------------------------------ pictogramas de datos
def reloj(ic, rayos=False):
    for y in (12, 88):
        b = rect(24, y - 4, 76, y + 4); ic.tapar(b); ic.contorno(b, 3)
    ic.linea([(30, 16), (30, 84)], 2.4); ic.linea([(70, 16), (70, 84)], 2.4)
    vidrio = poli([(34, 16), (66, 16), (60, 36), (52, 48), (60, 62), (66, 84), (34, 84), (40, 62), (48, 48), (40, 36)], 100)
    ic.tapar(vidrio); ic.contorno(vidrio, 2.6)
    ic.relleno(vidrio.intersection(Polygon([(30, 70), (50, 60), (70, 70), (70, 90), (30, 90)])))
    ic.relleno(vidrio.intersection(Polygon([(40, 30), (60, 30), (50, 46)])))
    ic.linea([(50, 48), (50, 64)], 1.2)
    if rayos:
        for a in range(0, 360, 30):
            if a in (90, 270): continue
            t = np.deg2rad(a); ic.linea([(50 + 40 * np.cos(t), 50 + 42 * np.sin(t)), (50 + 48 * np.cos(t), 50 + 50 * np.sin(t))], 2.0)
ic = nuevo('ico-tiempo'); reloj(ic)
ic = nuevo('ico-duracion'); reloj(ic, rayos=True)
ic = nuevo('ico-alcance')
for r, w in ((36, 3.0), (22, 2.4)): ic.contorno(circulo(50, 50, r), w)
ic.relleno(circulo(50, 50, 6))
for a in (0, 90, 180, 270):
    t = np.deg2rad(a); ic.linea([(50 + 26 * np.cos(t), 50 + 26 * np.sin(t)), (50 + 46 * np.cos(t), 50 + 46 * np.sin(t))], 3.0)
ic = nuevo('ico-componentes')
mano = poli([(60, 8), (68, 12), (52, 56), (44, 52)], None)
ic.contorno(mano, 2.6); ic.trama(mano, 70, 3, 1.0)
cuenco = Polygon(np.vstack([[(14, 50)], bezier((14, 50), (16, 86), (84, 86), (86, 50), n=30)]))
ic.tapar(cuenco); ic.contorno(cuenco, 3.0)
ic.sombra(cuenco, dist=10, ang=60, paso=3.2, w=1.1)
ic.linea([(10, 50), (90, 50)], 3.2)
b = rect(34, 84, 66, 92); ic.tapar(b); ic.contorno(b, 2.6)
ic = nuevo('ico-materiales')
bolsa = poli([(38, 22), (62, 22), (58, 30), (76, 52), (78, 76), (66, 90), (34, 90), (22, 76), (24, 52), (42, 30)], 140)
ic.contorno(bolsa, 3.0); ic.sombra(bolsa, dist=12, ang=60, paso=3.4, w=1.1)
ic.curva((40, 30), (50, 36), (60, 30), w=2.4)
ic.curva((34, 14), (42, 22), (50, 20), w=2.0); ic.curva((50, 20), (58, 16), (64, 10), w=2.0)
ic = nuevo('ico-concentracion')
for r, w in ((40, 2.4), (27, 2.6), (14, 2.8)): ic.contorno(circulo(50, 50, r), w)
ic.relleno(circulo(50, 50, 6))
ic = nuevo('ico-escudo')
esc = Polygon(np.vstack([[(16, 14), (84, 14)], bezier((84, 14), (86, 60), (66, 80), (50, 92), n=24), bezier((50, 92), (34, 80), (14, 60), (16, 14), n=24)[1:]]))
ic.contorno(esc, 3.2); ic.linea([(50, 14), (50, 92)], 2.0)
ic.trama(esc.intersection(rect(50, 10, 90, 96)), 60, 3.2, 1.1)
ic = nuevo('ico-corazon')
cor = Polygon(np.vstack([bezier((50, 90), (10, 62), (4, 36), (26, 20), n=24), bezier((26, 20), (40, 12), (50, 24), (50, 30), n=16)[1:],
                         bezier((50, 30), (50, 24), (60, 12), (74, 20), n=16)[1:], bezier((74, 20), (96, 36), (90, 62), (50, 90), n=24)[1:]]))
ic.contorno(cor, 3.2); ic.sombra(cor, dist=12, ang=60, paso=3.2, w=1.1)
ic = nuevo('ico-velocidad')
for k in range(5):
    y = 30 + k * 11; l = 70 - k * 10
    pluma = poli([(88, 22 + k * 4), (88 - l, y), (88 - l + 6, y + 8), (88, 30 + k * 6)], None)
    ic.tapar(pluma); ic.contorno(pluma, 2.4)
    ic.trama(pluma, -20, 3.2, 0.9)
ic.curva((90, 18), (82, 50), (88, 84), w=3.0)

# ------------------------------------------------------------ biblioteca privada: libro cerrado con cinta y cierre
ic = nuevo('ico-biblioteca')
tapa = poli([(22, 10), (76, 10), (80, 14), (80, 88), (76, 92), (22, 92), (18, 88), (18, 14)], None)
hojas = poli([(76, 14), (84, 18), (84, 92), (78, 96), (24, 96), (22, 92), (76, 92)], None)
ic.contorno(hojas, 1.6); ic.trama(hojas.intersection(rect(76, 10, 90, 100)), 90, 1.6, 0.7)
ic.tapar(tapa); ic.contorno(tapa, 2.6)
ic.sombra(tapa, dist=9, ang=65, paso=2.2, w=0.8)
ic.linea([(28, 10), (28, 92)], 1.6)
marco = rect(36, 24, 68, 52); ic.tapar(marco); ic.contorno(marco, 1.6)
for y in (32, 38, 44): ic.linea([(42, y), (62, y)], 1.0)
cinta = poli([(56, 4), (64, 4), (64, 28), (60, 24), (56, 28)], None)
ic.tapar(cinta); ic.contorno(cinta, 1.4); ic.trama(cinta, 90, 1.6, 0.7)
cierre = rect(74, 46, 86, 60); ic.tapar(cierre); ic.contorno(cierre, 2.0); ic.relleno(circulo(80, 53, 1.8))

# ------------------------------------------------------------ embudo de filtros
ic = nuevo('ico-filtro')
emb = Polygon([(12, 16), (88, 16), (58, 52), (58, 84), (42, 92), (42, 52)])
ic.contorno(emb, 3.6)
