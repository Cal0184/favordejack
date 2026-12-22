"""Iconos grabados en SVG: contornos + tramas recortadas con shapely. viewBox 0 0 100 100."""
import numpy as np
from shapely.geometry import Polygon, LineString, MultiLineString, Point, box
from shapely.ops import unary_union
from shapely import affinity
import sys
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from grabado import suave, bezier, rotar

LUZ = np.array([-0.6, -0.8])  # luz desde arriba a la izquierda

def poli(pts, n=None, cerrado=True):
    P = np.asarray(pts, float)
    if n: P = suave(P, n, cerrado=cerrado)
    return Polygon(P).buffer(0)

def elipse(cx, cy, rx, ry, ang=0, n=72):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    P = np.stack([rx * np.cos(t), ry * np.sin(t)], 1)
    if ang: P = rotar(P, ang)
    return Polygon(P + (cx, cy))

def circulo(cx, cy, r, n=72):
    return elipse(cx, cy, r, r, 0, n)

def rect(x0, y0, x1, y1):
    return box(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))

class Icono:
    def __init__(self, ident, espejo=False):
        self.id = ident; self.espejo = espejo
        self.trazos = []     # (ancho, [lista de coords]) líneas abiertas
        self.rellenos = []   # polígonos sólidos
        self.tapado = []     # (geom) regiones que tapan lo anterior (orden de pintura)

    # ---- capas: lo que se añade después tapa lo anterior
    def tapar(self, geom):
        g = geom.buffer(0)
        nuevos = []
        for w, coords in self.trazos:
            ls = LineString(coords).difference(g)
            for parte in getattr(ls, 'geoms', [ls]):
                if parte.length > 0.05: nuevos.append((w, list(parte.coords)))
        self.trazos = nuevos
        self.rellenos = [r.difference(g) for r in self.rellenos if not r.difference(g).is_empty]

    def linea(self, pts, w=1.6):
        self.trazos.append((w, [tuple(p) for p in np.asarray(pts, float)]))

    def curva(self, *ctrl, w=1.6, n=24):
        self.linea(bezier(*ctrl, n=n), w)

    def contorno(self, geom, w=2.4):
        for g in getattr(geom, 'geoms', [geom]):
            if g.is_empty: continue
            self.linea(list(g.exterior.coords), w)
            for i in g.interiors: self.linea(list(i.coords), w * 0.8)

    def relleno(self, geom):
        self.rellenos.append(geom.buffer(0))

    def trama(self, region, ang, paso, w=0.9, desde=None):
        """Líneas paralelas dentro de la región."""
        if region.is_empty: return
        x0, y0, x1, y1 = region.bounds
        c = np.array([(x0 + x1) / 2, (y0 + y1) / 2]); R = np.hypot(x1 - x0, y1 - y0) / 2 + 2
        t = np.deg2rad(ang); d = np.array([np.cos(t), np.sin(t)]); n = np.array([-d[1], d[0]])
        for k in np.arange(-R, R + 0.01, paso):
            p0 = c + n * k - d * R; p1 = c + n * k + d * R
            seg = LineString([tuple(p0), tuple(p1)]).intersection(region)
            for s in getattr(seg, 'geoms', [seg]):
                if s.geom_type == 'LineString' and s.length > 0.6:
                    self.linea(list(s.coords), w)

    def sombra(self, geom, dist=6, ang=None, paso=2.2, w=0.85, cruz=False):
        """Trama en la media luna del lado opuesto a la luz."""
        off = -LUZ / np.linalg.norm(LUZ) * dist
        media = geom.difference(affinity.translate(geom, -off[0], -off[1]))
        if ang is None: ang = 60
        self.trama(media, ang, paso, w)
        if cruz:
            media2 = geom.difference(affinity.translate(geom, -off[0] * 0.5, -off[1] * 0.5))
            self.trama(media2, ang - 75, paso * 1.15, w * 0.9)
        return media

    def svg(self, precision=1):
        f = lambda v: (f'{v:.{precision}f}').rstrip('0').rstrip('.')
        por_ancho = {}
        for w, coords in self.trazos:
            if len(coords) < 2: continue
            ls = LineString(coords).simplify(0.18, preserve_topology=False)
            coords = list(ls.coords)
            if len(coords) < 2: continue
            d = 'M' + f(coords[0][0]) + ' ' + f(coords[0][1]) + ''.join('L' + f(x) + ' ' + f(y) for x, y in coords[1:])
            por_ancho.setdefault(round(w, 2), []).append(d)
        partes = []
        for r in self.rellenos:
            for g in getattr(r, 'geoms', [r]):
                if g.is_empty or g.geom_type != 'Polygon': continue
                g = g.simplify(0.15)
                if g.is_empty or g.geom_type != 'Polygon': continue
                anillos = [g.exterior] + list(g.interiors)
                d = ''.join('M' + 'L'.join(f(x) + ' ' + f(y) for x, y in a.coords[:-1]) + 'Z' for a in anillos)
                partes.append(f'<path d="{d}" fill="currentColor" stroke="none"/>')
        for w, ds in sorted(por_ancho.items()):
            partes.append(f'<path d="{"".join(ds)}" stroke-width="{f(w)}"/>')
        tr = ' transform="matrix(-1 0 0 1 100 0)"' if self.espejo else ''
        return (f'<symbol id="{self.id}" viewBox="0 0 100 100"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"{tr}>'
                + ''.join(partes) + '</g></symbol>')
