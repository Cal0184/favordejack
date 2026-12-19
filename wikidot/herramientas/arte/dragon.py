"""Dragón grabado panorámico de la portada de la Wikidot (arte original, procedimental)."""
import sys, numpy as np, cv2
import os
AQUI = os.path.dirname(os.path.abspath(__file__))
ARTE = os.path.normpath(os.path.join(AQUI, '..', '..', 'assets', 'arte'))
PRUEBAS = os.path.join(AQUI, 'pruebas')  # vistas previas (no se suben)
sys.path.insert(0, AQUI)
from grabado import Lienzo, bezier, suave, rotar, cinta, param_cinta2 as param_cinta

S = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
SOLO = sys.argv[2] if len(sys.argv) > 2 else ''
L = Lienzo(2000, 1000, S)
LUZ = (-0.62, -0.58, 0.53)

# ------------------------------------------------------------------ cabeza (marco local)
ORIG = np.array([618.0, 250.0])   # punta del hocico
ANG = 14.0                        # nuca más baja que el hocico: ruge hacia arriba a la izquierda
ESC = 1.62
P = 5.4                           # paso de la trama principal
def H(pts):
    return rotar(np.asarray(pts, float) * ESC, ANG) + ORIG

craneo_l = np.vstack([
    suave([(-6, 2), (-2, -9), (10, -16), (32, -20), (62, -27), (100, -38), (128, -48), (150, -64), (172, -76), (200, -80),
           (236, -74), (268, -62), (292, -40), (304, -10), (300, 22), (288, 48)], 170),
    suave([(288, 48), (250, 54), (214, 50), (170, 40), (120, 29), (70, 20), (32, 14), (8, 10), (-6, 2)], 110)])
encia_sup_l = suave([(212, 50), (170, 40), (120, 29), (70, 20), (32, 14), (12, 11)], 80)
BISAGRA = np.array([222.0, 52.0]); APERTURA = -27.0
def J(pts):
    return rotar(np.asarray(pts, float), APERTURA, BISAGRA)
mandibula_l = J(np.vstack([
    suave([(292, 62), (256, 58), (220, 54), (180, 46), (130, 38), (80, 32), (42, 30), (20, 32), (12, 40)], 100),
    suave([(12, 40), (26, 50), (72, 60), (136, 72), (196, 82), (246, 86), (280, 78), (292, 62)], 100)]))
encia_inf_l = J(suave([(220, 56), (180, 48), (130, 40), (80, 34), (42, 32), (22, 33)], 80))
boca_l = np.vstack([suave([(226, 54), (170, 42), (120, 31), (70, 22), (32, 16), (14, 13)], 60),
                    suave([(14, 13), (44, 40), (56, 62)], 12),
                    J(suave([(24, 36), (42, 34), (80, 36), (130, 42), (180, 50), (226, 58)], 60)),
                    [[246, 60]]])

def dientes(encia, n, largo, signo, colmillos=(), ancho=6.5):
    out = []
    E = np.asarray(encia)
    arco = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(E, axis=0), axis=1))]); arco /= arco[-1]
    for k, t in enumerate(np.linspace(0.04, 0.9, n)):
        p = np.array([np.interp(t, arco, E[:, 0]), np.interp(t, arco, E[:, 1])])
        q = np.array([np.interp(t + 0.01, arco, E[:, 0]), np.interp(t + 0.01, arco, E[:, 1])])
        tg = (q - p) / (np.linalg.norm(q - p) + 1e-9); nr = np.array([-tg[1], tg[0]]) * signo
        c = k in colmillos
        l = largo * (1.75 if c else 1.0) * (0.72 + 0.4 * np.sin(np.pi * t)) * (0.85 + 0.3 * ((k * 7) % 3) / 2)
        b = ancho * (1.4 if c else 1.0)
        punta = p + nr * l - tg * l * 0.2
        out.append(suave([p - tg * b, (p - tg * b * 0.35) + nr * l * 0.55, punta, (p + tg * b * 0.45) + nr * l * 0.5, p + tg * b], 24))
    return out

def pinta_cuerno(espina, base):
    E, w, tg, nr, poli = cinta(H(espina), [base * ESC, base * ESC * 0.8, base * ESC * 0.52, base * ESC * 0.22, 0.0], 200)
    m = L.mascara(poli); L.tapar(m)
    u, v, ww, largo = param_cinta(L, E, w, nr)
    lu = np.clip(0.5 - 0.62 * v, 0, 1)
    tono = 0.12 + 0.88 * (1 - lu) ** 1.4
    anillos = L.lineas(u + 9 * np.sqrt(np.clip(1 - v * v, 0, 1)), 8.5, 0.3 + 0.6 * tono, umbral=0.25, maxw=0.42)
    L.pintar(np.maximum(anillos, L.lineas(v * ww * 0.5, 3.4, tono, umbral=0.3)), m)
    L.pintar(L.contorno(m, 1.4 + 2.2 * np.clip(v, 0, 1)))

def pua(a, b, p, curva=0.12):
    a, b, p = map(lambda z: np.asarray(z, float), (a, b, p))
    eje = p - (a + b) / 2; l = np.linalg.norm(eje); nr = np.array([-eje[1], eje[0]]) / (l + 1e-9)
    izq = bezier(a, a + eje * 0.55 + nr * l * curva, p, n=24)
    der = bezier(p, b + eje * 0.5 + nr * l * curva * 0.6, b, n=24)
    return np.vstack([izq, der[1:]])

def pinta_pua(poli, tono=0.6, paso=3.2):
    m = L.mascara(poli); L.tapar(m)
    a, p = poli[0], poli[len(poli) // 2]
    eje = np.degrees(np.arctan2(p[1] - a[1], p[0] - a[0]))
    cx, cy = poli[:, 0].mean(), poli[:, 1].mean()
    t = np.deg2rad(eje + 90); lado = np.clip(((L.X - cx) * np.cos(t) + (L.Y - cy) * np.sin(t)) / 8 + 0.5, 0, 1)
    L.pintar(L.lineas(L.angulo(eje), paso, tono * lado + 0.08, umbral=0.18), m)
    L.pintar(L.contorno(m, 1.4))

def trama_volumen(m, R, ang, paso, k=0.7, suav=2.5, umbral=0.2, cruce=0.42, borde=2.6):
    """Líneas paralelas al eje que se curvan con el volumen (trama de contorno cruzado)."""
    n, d = L.normal_inflada(m, R, suav)
    lz = L.luz(n, LUZ)
    tono = 0.06 + 0.94 * (1 - lz) ** 1.05
    t = np.deg2rad(ang)
    perp = -L.X * np.sin(t) + L.Y * np.cos(t)
    h = np.sqrt(np.clip(1 - (1 - np.clip(d / R, 0, 1)) ** 2, 0, 1)) * R
    L.pintar(L.lineas(perp - k * h, paso, tono, umbral=umbral), m)
    L.pintar(L.lineas(L.angulo(ang + 68), paso, tono - cruce, umbral=0.22), m)
    L.pintar(L.contorno(m, 1.5 + borde * (1 - lz)))
    return tono

def dibujar_cabeza():
    pinta_cuerno([(250, -70), (300, -118), (366, -158), (446, -168)], 34)
    pinta_cuerno([(292, -26), (346, -38), (404, -30), (462, -6)], 25)
    for a, b, p in [((302, 4), (302, 28), (368, 26)), ((298, 30), (292, 50), (352, 72)), ((286, 50), (274, 66), (318, 104))]:
        pinta_pua(H(pua(a, b, p)))
    craneo = H(craneo_l); mand = H(mandibula_l); boca = H(boca_l)
    m_boca = L.mascara(boca); m_cr = L.mascara(craneo); m_mand = L.mascara(mand)
    # interior de la boca
    L.tapar(m_boca)
    t = np.full_like(L.X, 0.94)
    L.pintar(np.maximum(L.lineas(L.angulo(28), 3.4, t), L.lineas(L.angulo(-38), 3.4, t * 0.95)), m_boca)
    lengua = H(np.vstack([J(suave([(214, 60), (170, 54), (126, 46), (92, 34), (72, 20), (60, 6), (46, -6)], 60)),
                          J(suave([(54, 6), (66, 22), (94, 42), (132, 52), (176, 60), (214, 66)], 60))]))
    m_len = L.mascara(lengua) * m_boca; L.tapar(m_len)
    nl, _ = L.normal_inflada(m_len, 7, 1.0)
    L.pintar(L.lineas(L.angulo(ANG - 22), 3.2, 0.25 + 0.75 * (1 - L.luz(nl, LUZ))), m_len)
    L.pintar(L.contorno(m_len, 1.3))
    # mandíbula inferior
    L.tapar(m_mand)
    trama_volumen(m_mand, 22, ANG + APERTURA, P, k=0.6)
    for x0 in (60, 105, 150, 195, 240):
        L.trazo(H(J(bezier((x0, 44 + x0 * 0.1), (x0 + 9, 58 + x0 * 0.08), (x0 + 3, 74 + x0 * 0.05), n=20))), 1.9, 0.3)
    for a, b, p in [((150, 76), (176, 80), (196, 112)), ((196, 82), (222, 84), (246, 114)), ((236, 84), (260, 82), (290, 108))]:
        pinta_pua(H(J(pua(a, b, p))), tono=0.75)
    # dientes
    for tri in dientes(H(encia_sup_l), 12, 14 * ESC, -1, colmillos=(1, 2), ancho=5.4 * ESC) + \
               dientes(H(encia_inf_l)[::-1], 11, 12 * ESC, -1, colmillos=(1,), ancho=5 * ESC):
        m = L.mascara(tri); L.tapar(m); L.pintar(L.contorno(m, 1.15))
        lado = (L.X > tri[:, 0].mean()).astype(np.float32)
        L.pintar(L.lineas(L.angulo(85), 2.3, np.full_like(L.X, 0.42)) * lado, m)
    # cráneo
    L.tapar(m_cr)
    trama_volumen(m_cr, 36, ANG - 4, P, k=0.75)
    # escudos del hocico (fila de bultos) y escamas de mejilla
    for x in np.arange(30, 128, 15):
        L.trazo(H(bezier((x, -24 - x * 0.13), (x + 7.5, -16 - x * 0.13), (x + 15, -24 - x * 0.13), n=12)), 1.3, 1.3, wmed=2.0)
    for fila, (x0, x1, y) in enumerate([(40, 140, -6), (190, 286, 16), (200, 292, 34)]):
        for x in np.arange(x0, x1, 15):
            L.trazo(H(bezier((x, y - 5), (x + 7.5, y + 4), (x + 15, y - 5), n=12)), 1.2, 1.2, wmed=1.9)
    # ceja y ojo
    ceja = H(suave([(146, -54), (170, -76), (204, -86), (240, -80), (222, -66), (190, -56), (162, -46)], 90, cerrado=True))
    m = L.mascara(ceja); L.tapar(m)
    L.pintar(L.lineas(L.angulo(ANG + 105), 3.0, np.full_like(L.X, 0.62)), m); L.pintar(L.contorno(m, 1.7))
    for a, b, p in [((176, -78), (192, -84), (204, -114)), ((206, -84), (222, -82), (244, -108))]:
        pinta_pua(H(pua(a, b, p)))
    ojo = H(suave([(168, -48), (186, -58), (208, -58), (220, -50), (202, -42), (182, -42)], 60, cerrado=True))
    m = L.mascara(ojo); L.tapar(m)
    sup = H([(0, -56)])[0, 1]
    L.pintar(L.lineas(L.angulo(ANG), 2.2, 0.35 + 0.65 * np.clip((sup + 22 - L.Y) / 16, 0, 1)), m)
    L.pintar(L.contorno(m, 2.3))
    L.pintar(L.mascara(H(suave([(196, -57), (200, -50), (196, -43), (192, -50)], 30, cerrado=True))))
    L.trazo(H(bezier((164, -38), (190, -32), (222, -40), n=30)), 2.4, 0.3)
    L.trazo(H(bezier((230, -44), (262, -40), (290, -22), n=30)), 2.6, 0.3)    # pómulo
    L.trazo(H(bezier((8, -6), (16, -14), (30, -13), (28, -5), n=30)), 3.0, 0.6)  # fosa nasal
    pinta_pua(H(pua((2, -12), (20, -18), (2, -44), curva=-0.15)))             # cuerno nasal
    pinta_pua(H(pua((40, -22), (56, -26), (46, -44), curva=-0.1)), tono=0.5)
    L.trazo(H(bezier((214, 50), (240, 42), (272, 38), (296, 42), n=40)), 2.5, 0.4)


# ------------------------------------------------------------------ cuello
def dibujar_cuello():
    espina = [(990, 380), (1090, 372), (1186, 424), (1252, 530), (1292, 680), (1312, 840), (1322, 1010)]
    anchos = [176, 200, 232, 268, 300, 322, 330]
    E, w, tg, nr, poli = cinta(espina, anchos, 500)
    arco = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(E, axis=0), axis=1))])
    for k, s in enumerate(np.arange(60, arco[-1] - 250, 74)):
        i = min(int(np.searchsorted(arco, s)), len(E) - 2)
        base = E[i] - nr[i] * (w[i] / 2 - 8)
        alto = (64 + 66 * np.sin(np.pi * min(1, s / (arco[-1] * 0.72)))) * (1.0 if k % 2 == 0 else 0.86)
        d = -nr[i] * alto + tg[i] * alto * 0.62
        pinta_pua(pua(base - tg[i] * 24, base + tg[i] * 24, base + d, curva=0.2), tono=0.8, paso=3.4)
    m = L.mascara(poli); L.tapar(m)
    u, v, ww, largo = param_cinta(L, E, w, nr)
    vc = np.clip(v, -0.995, 0.995)
    idx = np.clip(np.searchsorted(arco, u), 0, len(E) - 1)
    nz = np.sqrt(1 - vc ** 2)
    n = np.stack([nr[idx, 0] * vc, nr[idx, 1] * vc, nz])
    lz = L.luz(n, LUZ)
    tono = 0.14 + 0.86 * (1 - lz)
    alrededor = np.arcsin(vc) * ww / 2
    ventral = np.clip((v - 0.30) / 0.06, 0, 1); dorsal = 1 - ventral
    # escamas: arco inferior de cada una + 2-3 arcos concéntricos hacia dentro
    RL, CW = 30.0, 38.0
    r = u / RL; fr = r - np.floor(r)
    c = alrededor / CW + 0.5 * (np.floor(r) % 2); fc = c - np.floor(c) - 0.5
    borde_e = 1.0 - 0.6 * (2 * fc) ** 2
    dentro = (borde_e - fr) * RL                    # distancia (unidades) hacia dentro desde el arco
    arco_esc = np.clip((1.3 + 1.2 * tono - np.abs(dentro)) * L.S + 0.5, 0, 1)
    conc = L.lineas(dentro, 4.2, (tono * 1.05) * (dentro > 0) * (dentro < 13), umbral=0.18, maxw=0.6)
    escamas = np.maximum(arco_esc, conc)
    # placas de la garganta: una línea por placa y dos finas por debajo
    fp = u + 18 * (1 - np.clip(v, 0, 1)) ** 2
    q = fp / 26.0; fq = q - np.floor(q)
    lim = np.minimum(fq, 1 - fq) * 26.0
    placa = np.clip((1.0 + 0.9 * tono - lim) * L.S + 0.5, 0, 1)
    placa_t = L.lineas(fq * 26.0, 3.4, (0.25 + 0.75 * tono) * (fq * 26.0 < 8.5), umbral=0.2, maxw=0.42)
    sombra = L.lineas(alrededor * 0.8 - 0.3 * u, 4.6, tono - 0.5, umbral=0.2)
    L.pintar(np.maximum.reduce([escamas * dorsal, np.maximum(placa, placa_t) * ventral, sombra]), m)
    costura = np.clip((1.6 - np.abs((v - 0.30) * ww / 2)) * L.S + 0.5, 0, 1)
    L.pintar(costura, m)
    L.pintar(L.contorno(m, 2.0 + 3.2 * (1 - lz)))

# ------------------------------------------------------------------ ala
def dibujar_ala():
    S0, E0, W0 = np.array([1350., 640.]), np.array([1440., 330.]), np.array([1596., 122.])
    dedos = [np.array(p, float) for p in [(1996, 30), (2034, 240), (1966, 436), (1810, 560)]]
    B = np.array([1410., 780.])
    memb = [bezier(W0, (W0 + dedos[0]) / 2 + (0, -24), dedos[0], n=40)]
    for a, b in zip(dedos, dedos[1:] + [B]):
        mid = (a + b) / 2; hacia = W0 - mid; hacia /= np.linalg.norm(hacia)
        memb.append(bezier(a, mid + hacia * np.linalg.norm(b - a) * 0.3, b, n=40)[1:])
    memb.append(bezier(B, S0, n=6)[1:]); memb.append(bezier(S0, E0, W0, n=30)[1:])
    m = L.mascara(np.vstack(memb)); L.tapar(m)
    ang = np.arctan2(L.Y - W0[1], L.X - W0[0]); r = np.hypot(L.X - W0[0], L.Y - W0[1])
    angs = [np.arctan2(d[1] - W0[1], d[0] - W0[0]) for d in dedos] + [np.arctan2(B[1] - W0[1], B[0] - W0[0])]
    panel = np.zeros_like(ang)
    for a0, a1 in zip(angs, angs[1:]):
        dd = (ang >= a0) & (ang < a1); panel[dd] = ((ang - a0) / (a1 - a0))[dd]
    tono = 0.24 + 0.55 * panel ** 1.5 + 0.22 * np.clip((L.Y - 250) / 450, 0, 1)
    rmin = np.maximum(r, 60)
    rayos = L.lineas(ang * 380, 4.8, tono * np.clip((r - 40) / 90, 0, 1), umbral=0.14, gradiente=rmin / 380)
    L.pintar(rayos, m)
    L.pintar(L.contorno(m, 2.0))
    for a, b in zip(dedos, dedos[1:] + [B]):                       # venas del ala
        mid = (a + b) / 2
        L.trazo(bezier(W0 + (mid - W0) * 0.25, W0 + (mid - W0) * 0.6 + (0, 10), W0 + (mid - W0) * 0.86, n=30), 1.8, 0.3)
    def hueso(p0, p1, w0, w1, comba=0.05):
        mid = (p0 + p1) / 2; d = p1 - p0; nrm = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        E, w, tg, nr, poli = cinta([p0, mid + nrm * np.linalg.norm(d) * comba, p1], [w0, (w0 + w1) / 2, w1], 120)
        mm = L.mascara(poli); L.tapar(mm)
        u, v, ww, _ = param_cinta(L, E, w, nr)
        lu = np.clip(0.5 - 0.6 * v, 0, 1); tn = 0.15 + 0.85 * (1 - lu) ** 1.2
        L.pintar(L.lineas(v * ww / 2, 2.6, tn, umbral=0.3), mm)
        L.pintar(L.contorno(mm, 1.3 + 1.5 * np.clip(v, 0, 1)))
    for d in dedos:
        hueso(W0, d, 15, 5, comba=-0.035)
    hueso(E0, W0, 30, 20)
    hueso(S0, E0, 40, 30)
    pinta_pua(pua(W0 + (-9, -6), W0 + (12, -12), W0 + (-30, -58), curva=-0.22), tono=0.75)

# ------------------------------------------------------------------ nubes
def cumulo(cx, cy, ancho, alto, n=7, semilla=1, borde=1.4, fuerza=1.0):
    rng = np.random.default_rng(semilla)
    bultos = []
    for k in range(n):
        a = np.pi * (1.0 + 1.0 * (k + 0.5 * rng.random()) / n)
        rr = alto * (0.34 + 0.3 * rng.random())
        bultos.append((cx + np.cos(a) * ancho * 0.48, cy + np.sin(a) * alto * 0.5 + rr * 0.45, rr))
    for k in range(max(2, n // 2)):
        bultos.append((cx + (rng.random() - 0.5) * ancho * 0.7, cy + alto * (0.2 + 0.25 * rng.random()), alto * (0.3 + 0.2 * rng.random())))
    mascaras = []
    union = np.zeros_like(L.X)
    for bx, by, rr in bultos:
        circ = np.array([(bx + rr * np.cos(t), by + rr * 0.9 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 48, endpoint=False)])
        mm = L.mascara(suave(circ, 140, cerrado=True)); mascaras.append(mm); union = np.maximum(union, mm)
    L.tapar(union)
    cubierto = np.zeros_like(L.X)
    sombra = np.zeros_like(L.X)
    orden = sorted(range(len(bultos)), key=lambda i: -(bultos[i][1] + bultos[i][2] * 0.3))   # de delante hacia atrás
    px = 1.0 / L.S
    for i in orden:
        bx, by, rr = bultos[i]; mm = mascaras[i]
        dx = (L.X - bx) / rr; dy = (L.Y - by) / (rr * 0.9)
        rad = np.sqrt(dx * dx + dy * dy)
        abajo = np.clip(0.35 * dx + 0.95 * dy, 0, 1)
        dist_borde = (1 - rad) * rr
        arco = np.clip((borde * (0.35 + 1.1 * abajo) - np.abs(dist_borde)) / px + 0.5, 0, 1) * (abajo > 0.12) * (1 - cubierto)
        L.pintar(arco * union)
        sombra = np.maximum(sombra, abajo * np.clip(1 - dist_borde / (rr * 0.5), 0, 1) * mm * (1 - cubierto))
        cubierto = np.maximum(cubierto, mm)
    L.pintar(L.lineas(L.Y + 2.5 * np.sin(L.X / 37), 4.4, fuerza * sombra, umbral=0.14, maxw=0.5), union)
    L.pintar(L.contorno(union, borde * 0.8))

def dibujar_fondo():
    sierra = np.array([(1470, 1000), (1490, 812), (1536, 760), (1566, 772), (1612, 716), (1646, 744), (1690, 690), (1736, 726), (1790, 680), (1850, 716), (1910, 676), (1960, 700), (2010, 684), (2010, 1000)], float)
    m = L.mascara(sierra); L.tapar(m)
    lado = np.clip(np.sin(L.X / 23.0) * 0.5 + 0.5, 0, 1)
    L.pintar(L.lineas(L.angulo(70), 4.4, 0.16 + 0.3 * lado, umbral=0.15, maxw=0.45), m)
    L.pintar(L.contorno(m, 1.0))
    cumulo(1930, 630, 200, 70, 6, 3, 1.2, 0.7)
    cumulo(1770, 650, 160, 56, 5, 4, 1.2, 0.7)
    risco = suave([(1560, 1010), (1586, 912), (1630, 850), (1690, 812), (1748, 786), (1820, 776), (1890, 758), (1950, 740), (2012, 734), (2012, 1010)], 220)
    m = L.mascara(risco); L.tapar(m)
    nn, d = L.normal_inflada(m, 70, 4.0)
    tono = 0.22 + 0.78 * (1 - L.luz(nn, LUZ))
    ruido = cv2.GaussianBlur(np.random.default_rng(7).random(L.X.shape).astype(np.float32), (0, 0), 6 * L.S)
    L.pintar(L.lineas(L.angulo(-62) + 0.5 * d + 60 * ruido, 4.4, tono, umbral=0.18), m)
    L.pintar(L.lineas(L.angulo(28), 4.4, tono - 0.42, umbral=0.22), m)
    L.pintar(L.contorno(m, 1.8))
    for x0, y0 in [(1640, 890), (1720, 860), (1800, 840), (1890, 812), (1690, 940), (1850, 910), (1950, 860)]:
        L.trazo(suave([(x0, y0), (x0 + 12, y0 + 22), (x0 + 4, y0 + 48), (x0 + 16, y0 + 76)], 30), 2.4, 0.3)
    def torre(x0, x1, y0, y1, almenas=True, techo=None, ventanas=True):
        cuerpo = [(x0, y1), (x0, y0)]
        if almenas:
            k = max(3, int((x1 - x0) // 9)); paso = (x1 - x0) / k
            for i in range(k):
                xa = x0 + i * paso
                cuerpo += [(xa, y0 - 8), (xa + paso * 0.5, y0 - 8), (xa + paso * 0.5, y0)] if i % 2 == 0 else [(xa + paso * 0.5, y0)]
        cuerpo += [(x1, y0), (x1, y1)]
        mm = L.mascara(np.array(cuerpo, float)); L.tapar(mm)
        rel = np.clip((L.X - x0) / (x1 - x0), 0, 1)
        L.pintar(L.lineas(L.X, 2.6, 0.08 + 0.92 * rel ** 1.4, umbral=0.2), mm)
        L.pintar(L.lineas(L.Y, 9.0, 0.5 * np.ones_like(L.X), umbral=0.2, maxw=0.12), mm)   # hiladas
        L.pintar(L.contorno(mm, 1.2))
        if techo:
            t = np.array([(x0 - 5, y0), ((x0 + x1) / 2, y0 - techo), (x1 + 5, y0)], float)
            mt = L.mascara(t); L.tapar(mt)
            L.pintar(L.lineas(L.angulo(-75), 2.6, 0.25 + 0.75 * rel, umbral=0.15), mt); L.pintar(L.contorno(mt, 1.2))
        if ventanas:
            for yv in np.arange(y0 + 18, y1 - 14, 30):
                xm = (x0 + x1) / 2
                L.pintar(L.mascara(suave([(xm - 2.2, yv + 11), (xm - 2.2, yv), (xm, yv - 3), (xm + 2.2, yv), (xm + 2.2, yv + 11)], 20)))
    torre(1712, 1990, 724, 790, almenas=True, ventanas=False)
    torre(1726, 1756, 664, 770, almenas=False, techo=48)
    torre(1812, 1876, 610, 760, almenas=True)
    torre(1846, 1866, 566, 616, almenas=False, techo=36, ventanas=False)
    torre(1932, 1966, 650, 760, almenas=False, techo=54)
    L.trazo(np.array([(1856, 530), (1856, 500)]), 1.4)
    L.pintar(L.mascara(np.array([(1856, 500), (1880, 506), (1856, 514)], float)))

def dibujar_frente():
    cumulo(1880, 930, 330, 120, 8, 11, 1.9)
    cumulo(1560, 960, 360, 120, 8, 12, 1.9)
    cumulo(1240, 960, 360, 120, 8, 13, 1.9)
    cumulo(940, 980, 300, 100, 7, 14, 1.8)
    cumulo(700, 1000, 240, 80, 6, 15, 1.6)
    cumulo(1420, 870, 260, 90, 7, 16, 1.8)
    cumulo(1110, 890, 220, 80, 6, 17, 1.7)

def componer():
    dibujar_fondo()
    dibujar_ala()
    dibujar_cuello()
    dibujar_cabeza()
    dibujar_frente()
    x = L.X; y = L.Y
    fade = np.clip((x - 330) / 260, 0, 1) ** 1.3 * np.clip((1000 - y) / 140, 0, 1)
    return fade

if SOLO == 'cabeza':
    dibujar_cabeza()
    os.makedirs(PRUEBAS, exist_ok=True)
    L.salida(os.path.join(PRUEBAS, 'prueba-cabeza.png'), int(2000 * S))

if SOLO == 'todo':
    f = componer()
    os.makedirs(PRUEBAS, exist_ok=True)
    L.salida(os.path.join(PRUEBAS, 'prueba-todo.png'), int(2000 * S), desvanecer=f)

if SOLO == 'final':
    f = componer()
    for ancho, nombre in [(1600, 'dragon-1600.webp'), (800, 'dragon-800.webp')]:
        L.salida(os.path.join(ARTE, nombre), ancho, desvanecer=f, calidad=80)
