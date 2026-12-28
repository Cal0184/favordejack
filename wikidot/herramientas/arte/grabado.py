"""Grabado procedural: tramas de líneas moduladas por tono (estilo xilografía).
Coordenadas de diseño en unidades; se rasteriza a escala S (px por unidad)."""
import numpy as np, cv2
from scipy import ndimage as ndi

class Lienzo:
    def __init__(self, ancho, alto, S):
        self.W, self.H, self.S = ancho, alto, S
        self.w, self.h = int(round(ancho * S)), int(round(alto * S))
        self.tinta = np.zeros((self.h, self.w), np.float32)   # cobertura 0..1
        yy, xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        self.X, self.Y = xx / S, yy / S                      # coords de diseño por píxel

    # ---------------------------------------------------------------- máscaras
    def mascara(self, poligonos):
        """Polígono(s) en coords de diseño -> máscara AA float32."""
        if isinstance(poligonos, np.ndarray) and poligonos.ndim == 2: poligonos = [poligonos]
        m = np.zeros((self.h, self.w), np.uint8)
        pts = [np.round(np.asarray(p, np.float64) * self.S * 16).astype(np.int32) for p in poligonos]
        cv2.fillPoly(m, pts, 255, lineType=cv2.LINE_AA, shift=4)
        return m.astype(np.float32) / 255.0

    def tapar(self, m):
        """Lo que está delante borra la tinta de atrás (papel)."""
        self.tinta *= (1.0 - m)

    def pintar(self, cobertura, m=None):
        if m is not None: cobertura = cobertura * m
        self.tinta = np.maximum(self.tinta, np.clip(cobertura, 0, 1))

    # ---------------------------------------------------------------- campos
    def dist_dentro(self, m):
        """Distancia (unidades de diseño) al borde, dentro de la máscara."""
        return ndi.distance_transform_edt(m > 0.5).astype(np.float32) / self.S

    def normal_inflada(self, m, R, suav=3.0):
        """Altura tipo almohada a partir de la distancia al borde -> normales (nx, ny, nz)."""
        d = self.dist_dentro(m)
        t = np.clip(d / R, 0, 1)
        h = np.sqrt(1 - (1 - t) ** 2) * R
        if suav: h = cv2.GaussianBlur(h, (0, 0), suav * self.S)
        gy, gx = np.gradient(h, 1.0 / self.S)
        n = np.stack([-gx, -gy, np.ones_like(h)])
        n /= np.linalg.norm(n, axis=0, keepdims=True)
        return n, d

    @staticmethod
    def luz(n, L=(-0.55, -0.65, 0.52)):
        L = np.asarray(L, np.float32); L /= np.linalg.norm(L)
        return np.clip(n[0] * L[0] + n[1] * L[1] + n[2] * L[2], 0, 1)

    # ---------------------------------------------------------------- tramas
    def lineas(self, fase, paso, tono, umbral=0.12, maxw=0.78, gradiente=None):
        """Líneas en los niveles de 'fase' (unidades), grosor según tono (0..1)."""
        f = fase / paso
        d = np.abs(f - np.floor(f) - 0.5)          # 0 en el centro entre líneas, .5 en la línea
        d = (0.5 - d) * paso                       # distancia a la línea, en unidades
        if gradiente is not None: d = d / np.maximum(gradiente, 1e-3)
        a = np.clip((tono - umbral) / (1 - umbral), 0, 1)
        semi = 0.5 * maxw * paso * a
        px = 1.0 / self.S
        cov = np.clip((semi - d) / px + 0.5, 0, 1)
        cov[a <= 0] = 0
        return cov

    def angulo(self, grados):
        t = np.deg2rad(grados)
        return self.X * np.cos(t) + self.Y * np.sin(t)

    def contorno(self, m, grosor):
        """Línea de contorno dentro del borde; grosor en unidades (escalar o campo)."""
        d = self.dist_dentro(m)
        px = 1.0 / self.S
        return np.clip((grosor - d) / px + 0.5, 0, 1) * (m > 0.02)

    # ---------------------------------------------------------------- trazos
    def trazo(self, pts, w0, w1=None, wmed=None):
        """Trazo de ancho variable (punta afilada si w1=0) a lo largo de una polilínea."""
        pts = np.asarray(pts, np.float64)
        n = len(pts)
        if w1 is None: w1 = w0
        t = np.linspace(0, 1, n)
        w = w0 + (w1 - w0) * t
        if wmed is not None: w = w + (wmed - (w0 + w1) / 2) * np.sin(np.pi * t)
        tg = np.gradient(pts, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9
        nr = np.stack([-tg[:, 1], tg[:, 0]], 1)
        izq = pts + nr * (w[:, None] / 2); der = pts - nr * (w[:, None] / 2)
        poli = np.concatenate([izq, der[::-1]])
        m = self.mascara(poli)
        self.pintar(m)
        return m

    def salida(self, nombre, ancho_final, color=(110, 30, 24), recorte=None, desvanecer=None, calidad=82):
        from PIL import Image
        a = np.clip(self.tinta, 0, 1)
        if desvanecer is not None: a = a * desvanecer
        img = cv2.resize(a, (ancho_final, int(round(ancho_final * self.h / self.w))), interpolation=cv2.INTER_AREA)
        rgba = np.zeros(img.shape + (4,), np.uint8)
        rgba[..., 0], rgba[..., 1], rgba[..., 2] = color
        rgba[..., 3] = np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)
        im = Image.fromarray(rgba, 'RGBA')
        if nombre.endswith('.webp'): im.save(nombre, 'WEBP', quality=calidad, alpha_quality=calidad, method=6)
        else: im.save(nombre)
        return im

# ---------------------------------------------------------------- geometría
def bezier(*ctrl, n=40):
    """Curva de Bézier (cuadrática o cúbica) -> puntos."""
    P = np.asarray(ctrl, np.float64)
    t = np.linspace(0, 1, n)[:, None]
    if len(P) == 2:
        return (1 - t) * P[0] + t * P[1]
    if len(P) == 3:
        return (1 - t) ** 2 * P[0] + 2 * (1 - t) * t * P[1] + t ** 2 * P[2]
    return (1 - t) ** 3 * P[0] + 3 * (1 - t) ** 2 * t * P[1] + 3 * (1 - t) * t ** 2 * P[2] + t ** 3 * P[3]

def suave(pts, n=300, cerrado=False):
    """Catmull-Rom por los puntos dados."""
    P = np.asarray(pts, np.float64)
    if cerrado: P = np.vstack([P[-1], P, P[0], P[1]])
    else: P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    seg = len(P) - 3
    out = []
    for i in range(seg):
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        k = max(2, n // seg)
        t = np.linspace(0, 1, k, endpoint=False)[:, None]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2][None])
    return np.vstack(out)

def rotar(pts, ang, centro=(0, 0)):
    a = np.deg2rad(ang); c, s = np.cos(a), np.sin(a)
    P = np.asarray(pts, np.float64) - centro
    return np.stack([P[:, 0] * c - P[:, 1] * s, P[:, 0] * s + P[:, 1] * c], 1) + centro

def cinta(espina, anchos, n=400):
    """Contorno de una cinta (tubo visto de lado) a lo largo de una espina."""
    E = suave(espina, n)
    w = np.interp(np.linspace(0, 1, len(E)), np.linspace(0, 1, len(anchos)), anchos)
    tg = np.gradient(E, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9
    nr = np.stack([-tg[:, 1], tg[:, 0]], 1)
    return E, w, tg, nr, np.concatenate([E + nr * w[:, None] / 2, (E - nr * w[:, None] / 2)[::-1]])

def param_cinta(L, E, w, nr):
    """Para cada píxel: (u = longitud de arco, v = -1..1 a través, dentro?)."""
    seeds = np.zeros((L.h, L.w), np.int32)
    Ei = np.round(E * L.S).astype(int)
    ok = (Ei[:, 0] >= 0) & (Ei[:, 0] < L.w) & (Ei[:, 1] >= 0) & (Ei[:, 1] < L.h)
    # densificar la espina para que no haya huecos
    seg = np.linalg.norm(np.diff(E, axis=0), axis=1)
    arco = np.concatenate([[0], np.cumsum(seg)])
    dens = max(2, int(arco[-1] * L.S))
    t = np.linspace(0, 1, dens)
    idx_f = t * (len(E) - 1)
    Ed = np.stack([np.interp(idx_f, np.arange(len(E)), E[:, k]) for k in range(2)], 1)
    Edi = np.round(Ed * L.S).astype(int)
    ok = (Edi[:, 0] >= 0) & (Edi[:, 0] < L.w) & (Edi[:, 1] >= 0) & (Edi[:, 1] < L.h)
    lab = np.zeros((L.h, L.w), np.int32)
    lab[Edi[ok, 1], Edi[ok, 0]] = np.nonzero(ok)[0] + 1
    _, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True)
    k = lab[iy, ix] - 1
    fi = idx_f[k]                                   # índice fraccional en E
    i0 = np.clip(np.floor(fi).astype(int), 0, len(E) - 1)
    u = np.interp(fi, np.arange(len(E)), arco)
    ww = np.interp(fi, np.arange(len(E)), w)
    nx = nr[i0, 0]; ny = nr[i0, 1]
    dx = L.X - np.interp(fi, np.arange(len(E)), E[:, 0]); dy = L.Y - np.interp(fi, np.arange(len(E)), E[:, 1])
    v = (dx * nx + dy * ny) / (ww / 2 + 1e-6)
    return u.astype(np.float32), v.astype(np.float32), ww.astype(np.float32), arco[-1]


def param_cinta2(L, E, w, nr, extra=1.15):
    """(u, v) continuos: cada píxel se asigna al tramo (cuadrilátero) que lo contiene."""
    n = len(E)
    lab = np.zeros((L.h, L.w), np.float32)
    for i in range(n - 1):
        a0 = E[i] + nr[i] * w[i] / 2 * extra; a1 = E[i + 1] + nr[i + 1] * w[i + 1] / 2 * extra
        b0 = E[i] - nr[i] * w[i] / 2 * extra; b1 = E[i + 1] - nr[i + 1] * w[i + 1] / 2 * extra
        q = np.round(np.array([a0, a1, b1, b0]) * L.S * 16).astype(np.int32)
        cv2.fillPoly(lab, [q], float(i + 1), shift=4)
    k = lab.astype(np.int32) - 1
    dentro = k >= 0
    k = np.clip(k, 0, n - 2)
    seg = np.linalg.norm(np.diff(E, axis=0), axis=1)
    arco = np.concatenate([[0], np.cumsum(seg)])
    p0x, p0y = E[k, 0], E[k, 1]
    tx, ty = (E[k + 1, 0] - p0x), (E[k + 1, 1] - p0y)
    ln = np.maximum(np.hypot(tx, ty), 1e-6)
    t = np.clip(((L.X - p0x) * tx + (L.Y - p0y) * ty) / (ln * ln), 0, 1)
    u = arco[k] + t * seg[k]
    nx = nr[k, 0] * (1 - t) + nr[k + 1, 0] * t; ny = nr[k, 1] * (1 - t) + nr[k + 1, 1] * t
    ex = p0x + t * tx; ey = p0y + t * ty
    ww = w[k] * (1 - t) + w[k + 1] * t
    v = ((L.X - ex) * nx + (L.Y - ey) * ny) / (ww / 2 + 1e-6)
    v[~dentro] = 9.0
    return u.astype(np.float32), v.astype(np.float32), ww.astype(np.float32), arco[-1]
