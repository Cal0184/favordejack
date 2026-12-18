"""Clasificación común a las fases 1 y 2: URL canónica, categoría, origen y reglas de 2024."""
from __future__ import annotations

import re
from urllib.parse import urljoin, urlsplit, urlunsplit

from .modelo import CATEGORIAS


def _compilar(patrones) -> list[re.Pattern]:
    return [re.compile(p, re.I) for p in patrones or []]


def _alguno(patrones: list[re.Pattern], textos) -> bool:
    for t in textos:
        if not t:
            continue
        for p in patrones:
            if p.search(t):
                return True
    return False


class Clasificador:
    def __init__(self, cfg):
        idx = cfg["indexar"]
        cla = cfg["clasificacion"]
        self.sitio = idx["sitio"].rstrip("/") + "/"
        self.dominios = {d.lower() for d in idx.get("dominios", [])} or {urlsplit(self.sitio).hostname}
        self.ignorar = _compilar(idx.get("ignorar_paginas"))
        self.listas = _compilar(idx.get("paginas_lista"))
        self.p2024 = _compilar(idx.get("patrones_2024"))
        self.excluir_2024 = bool(idx.get("excluir_2024", True))
        self.reglas_origen = {
            origen: {k: _compilar(v) for k, v in cla[origen].items()} for origen in ("ua", "homebrew")
        }
        self.reglas_cat = [
            (r["categoria"], _compilar(r.get("paginas")), _compilar(r.get("secciones")))
            for r in cla["categorias"]
        ]

    # ------------------------------------------------------------------ URLs

    def url_canonica(self, url: str, base: str | None = None) -> str:
        """URL absoluta normalizada: https, sin «www.», sin barra final ni fragmento."""
        if not url:
            return ""
        url = urljoin(base or self.sitio, url.strip())
        partes = urlsplit(url)
        host = (partes.hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        esquema = partes.scheme.lower()
        if host.endswith("wikidot.com") and esquema == "http":
            esquema = "https"
        ruta = partes.path or "/"
        if ruta != "/" and ruta.endswith("/"):
            ruta = ruta.rstrip("/")
        if host.endswith("wikidot.com"):
            ruta = ruta.lower()
        return urlunsplit((esquema, host, ruta, partes.query, ""))

    def fragmento(self, url: str) -> str:
        return urlsplit(url).fragment

    def es_del_sitio(self, url: str) -> bool:
        host = (urlsplit(url).hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        return host in self.dominios

    def nombre_pagina(self, url: str) -> str:
        """«https://dnd5e.wikidot.com/spell:fireball» → «spell:fireball» (portada → «inicio»)."""
        ruta = urlsplit(url).path.strip("/")
        return ruta.lower() or "inicio"

    def url_de_pagina(self, pagina: str) -> str:
        return self.sitio + ("" if pagina == "inicio" else pagina)

    def es_ignorada(self, pagina: str) -> bool:
        return any(p.search(pagina) for p in self.ignorar)

    def es_lista(self, pagina: str) -> bool:
        return any(p.search(pagina) for p in self.listas)

    # ------------------------------------------------------------------ reglas 2024

    def motivo_2024(self, url: str = "", textos=()) -> str:
        """Devuelve el motivo si el enlace es de las reglas de 2024 (y la exclusión está activa)."""
        if not self.excluir_2024:
            return ""
        for p in self.p2024:
            if url and p.search(url):
                return f"reglas 2024 (dirección: {p.pattern})"
            for t in textos:
                if t and p.search(t):
                    return f"reglas 2024 (texto «{t[:60]}»)"
        return ""

    # ------------------------------------------------------------------ origen y categoría

    def origen(self, pagina: str = "", textos=(), secciones=(), etiquetas=()) -> str:
        """«ua», «homebrew» u «oficial». UA se mira primero (hay UA marcado también como homebrew)."""
        for origen in ("ua", "homebrew"):
            r = self.reglas_origen[origen]
            if (_alguno(r["paginas"], [pagina]) or _alguno(r["textos"], textos)
                    or _alguno(r["secciones"], secciones) or _alguno(r["etiquetas"], etiquetas)):
                return origen
        return "oficial"

    def categoria(self, pagina: str = "", secciones=(), defecto: str = "") -> str:
        """Primero por nombre de página (más fiable); después por la sección donde aparece."""
        if pagina:
            for cat, paginas, _ in self.reglas_cat:
                if _alguno(paginas, [pagina]):
                    return cat
        for seccion in reversed([s for s in secciones if s]):
            for cat, _, secs in self.reglas_cat:
                if _alguno(secs, [seccion]):
                    return cat
        return defecto if defecto in CATEGORIAS else ""


# Pistas de contenido para archivos sin dirección ni carpeta: (categoría, patrones en inglés y español).
PISTAS_CONTENIDO = [
    ("conjuros", [r"casting time\s*:", r"tiempo de lanzamiento\s*:", r"\b(cantrip|truco)\b.*\b(evocation|abjuration|conjuration|divination|enchantment|illusion|necromancy|transmutation)\b",
                  r"\b\d+(st|nd|rd|th)-level (evocation|abjuration|conjuration|divination|enchantment|illusion|necromancy|transmutation)\b"]),
    ("dotes", [r"^\s*\**prerequisite", r"^\s*\**requisito"]),
    ("trasfondos", [r"skill proficiencies\s*:", r"competencias en habilidades\s*:"]),
    ("razas", [r"ability score increase", r"mejora de caracter[ií]stica.*\+\d", r"\bdarkvision\b.*\bspeed\b"]),
    ("clases", [r"\bhit dice\s*:", r"\bdados de golpe\s*:", r"\bproficiency bonus\b.*\bfeatures\b"]),
    ("objetos", [r"\bwondrous item\b", r"\bobjeto maravilloso\b", r"requires attunement", r"requiere sintonizaci[oó]n",
                 r"\b(weapon|armor|ring|wand|staff|rod|potion|scroll)\s*\((any|requires)", r"\b(common|uncommon|rare|very rare|legendary)\s*(\(|$)"]),
]


def categoria_por_contenido(texto: str) -> str:
    muestra = texto[:4000]
    mejor, puntos = "", 0
    for cat, patrones in PISTAS_CONTENIDO:
        n = sum(1 for p in patrones if re.search(p, muestra, re.I | re.M))
        if n > puntos:
            mejor, puntos = cat, n
    return mejor
