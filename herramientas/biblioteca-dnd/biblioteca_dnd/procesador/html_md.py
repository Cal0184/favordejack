"""HTML → Markdown estructurado.

Quita publicidad, menús, pies de página y scripts; conserva encabezados, párrafos, listas
(también anidadas), tablas (con colspan/rowspan), citas, enlaces, imágenes, notas y las
pestañas y bloques plegables de Wikidot.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

from ..util import normalizar_espacios

ELIMINAR = {
    "script", "style", "noscript", "iframe", "object", "embed", "form", "button", "input", "select",
    "textarea", "svg", "canvas", "template", "link", "meta", "head", "audio", "video", "map",
}
CONTENEDORES = {
    "div", "section", "article", "main", "center", "figure", "details", "body", "html", "header",
    "footer", "aside", "nav", "fieldset", "span-bloque",
}
ENCABEZADOS = {"h1": 1, "h2": 2, "h3": 3, "h4": 4, "h5": 5, "h6": 6}
BLOQUES = set(ENCABEZADOS) | {"p", "ul", "ol", "table", "blockquote", "pre", "hr", "dl"} | CONTENEDORES

# Publicidad y navegación de Wikidot y de webs comunes.
BASURA_WIKIDOT = [
    ".wd-adunit", "[id^='wad-']", "[class*='adunit']", "[id*='google_ads']", "[class*='advert']",
    "[id*='advert']", ".ads", ".ad-slot", "#header", "#top-bar", "#side-bar", "#navi-bar", "#navi-bar-shadow",
    "#footer", "#license-area", "#page-info", "#page-options-container", "#page-options-bottom",
    ".page-options-bottom", "#action-area", "#action-area-top", ".page-rate-widget-box", ".creditRate",
    "#login-status", "#search-top-box", "#account-topbutton", "#toc", ".footer-wikiwalk-nav",
    ".collapsible-block-folded", ".collapsible-block-unfolded-link", "#breadcrumbs", ".page-tags",
    "#page-title", ".printuser", ".error-block", "#odialog-container", "#extrac-div-1", "#extrac-div-2",
]
BASURA_GENERICA = [
    "nav", "header", "footer", "aside", "[role='navigation']", "[role='banner']", "[role='contentinfo']",
    "[aria-hidden='true']", ".cookie", "[class*='cookie']", "[class*='newsletter']", "[class*='share']",
    "[class*='sponsor']", "[class*='promo']", ".sidebar", "#sidebar", ".breadcrumb", ".breadcrumbs",
]
RAIZ_CONTENIDO = ["#page-content", "main", "article", "[role='main']", "#content", ".content", "#main"]


@dataclass
class Documento:
    titulo: str
    markdown: str
    url: str = ""
    fuente: str = ""
    etiquetas: list = field(default_factory=list)
    migas: list = field(default_factory=list)
    meta: dict = field(default_factory=dict)
    es_wikidot: bool = False


# ---------------------------------------------------------------------------- metadatos

def _url_del_documento(soup: BeautifulSoup, html: str) -> str:
    m = re.search(r"<!--\s*saved from url=\(\d+\)(\S+?)\s*-->", html[:3000], re.I)
    if m:
        return m.group(1)
    for sel, attr in (("link[rel='canonical']", "href"), ("meta[property='og:url']", "content")):
        nodo = soup.select_one(sel)
        if nodo and nodo.get(attr):
            return nodo[attr]
    sitio = re.search(r"WIKIREQUEST\.info\.siteUnixName\s*=\s*\"([a-z0-9-]+)\"", html)
    pagina = re.search(r"WIKIREQUEST\.info\.requestPageName\s*=\s*\"([^\"]+)\"", html)
    if sitio and pagina:
        nombre = "" if pagina.group(1) in ("start", "") else pagina.group(1)
        return f"https://{sitio.group(1)}.wikidot.com/{nombre}"
    base = soup.select_one("base[href]")
    return base["href"] if base else ""


SEPARADOR_TITULO = r"\s+[-|–—]\s+"


def nombre_sitio(soup: BeautifulSoup) -> str:
    """Nombre del sitio («DND 5th Edition» en la cabecera de Wikidot). Nunca es el título de una página."""
    og = soup.select_one("meta[property='og:site_name']")
    if og and og.get("content", "").strip():
        return normalizar_espacios(og["content"])
    for sel in ("#header h1", "#header .site-name", "#site-name"):
        nodo = soup.select_one(sel)
        if nodo and nodo.get_text(strip=True):
            return normalizar_espacios(nodo.get_text(" ", strip=True))
    return ""


def _sin_sitio(texto: str, sitio: str) -> str:
    """«Fireball - DND 5th Edition» → «Fireball» (también «Sitio - Página»); el nombre del sitio solo → «»."""
    texto = normalizar_espacios(texto or "")
    if not sitio:
        return texto
    s = re.escape(sitio)
    texto = re.sub(rf"(?:{SEPARADOR_TITULO}){s}$|^{s}(?:{SEPARADOR_TITULO})", "", texto, flags=re.I).strip()
    return "" if texto.casefold() == sitio.casefold() else texto


def _titulo(soup: BeautifulSoup) -> str:
    """Título de la página: el de Wikidot (#page-title, o .page-title en dnd5e.wikidot.com), og:title,
    el primer <h1> del contenido y el <title> sin el nombre del sitio (en Wikidot solo el <title>: allí los
    <h1> son secciones). Nunca el <h1> de la cabecera del sitio ni el nombre del sitio:
    por eso todas las páginas de la wiki salían como «DND 5th Edition»."""
    sitio = nombre_sitio(soup)
    for sel in ("#page-title", ".page-title", "meta[property='og:title']"):
        nodo = soup.select_one(sel)
        if nodo:
            texto = nodo.get("content", "") if nodo.name == "meta" else nodo.get_text(" ", strip=True)
            texto = _sin_sitio(texto, sitio)
            if texto:
                return texto

    def de_h1() -> str:
        for h1 in soup.find_all("h1"):
            if h1.find_parent(id="header") or h1.find_parent(["header", "nav"]):
                continue
            texto = _sin_sitio(h1.get_text(" ", strip=True), sitio)
            if texto:
                return texto
        return ""

    def de_title() -> str:
        if not (soup.title and soup.title.string):
            return ""
        texto = _sin_sitio(soup.title.string, sitio)
        if texto and not sitio:  # sin nombre de sitio conocido: «Página - Sitio» es lo habitual
            texto = normalizar_espacios(re.split(SEPARADOR_TITULO, texto)[0])
        return texto

    # En Wikidot los <h1> del contenido son secciones («Class Features»): sin título, mejor el del índice.
    orden = (de_title,) if soup.select_one("#page-content") else (de_h1, de_title)
    for buscar in orden:
        texto = buscar()
        if texto:
            return texto
    return ""


titulo_html = _titulo


# ---------------------------------------------------------------------------- conversión

def _escapar(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("*", "\\*").replace("`", "\\`")


def _envolver(marca: str, texto: str) -> str:
    interior = texto.strip()
    if not interior:
        return texto
    antes = texto[: len(texto) - len(texto.lstrip())]
    despues = texto[len(texto.rstrip()):]
    return f"{antes}{marca}{interior}{marca}{despues}"


class Conversor:
    def __init__(self, url_base: str = "", conservar_imagenes: bool = True):
        self.url_base = url_base
        self.imagenes = conservar_imagenes
        self.nivel = 1  # último nivel de encabezado escrito (para las pestañas)

    # .................................................................. bloques

    def convertir(self, raiz: Tag) -> str:
        bloques = self._bloques(raiz)
        md = "\n\n".join(b.rstrip() for b in bloques if b and b.strip())
        md = re.sub(r"\n{3,}", "\n\n", md)
        return md.strip() + "\n"

    def _bloques(self, nodo: Tag) -> list[str]:
        salida: list[str] = []
        linea: list[str] = []

        def vaciar() -> None:
            texto = "".join(linea)
            linea.clear()
            for parte in texto.split("\n"):
                parte = normalizar_espacios(parte)
                if parte:
                    salida.append(_proteger_inicio(parte))

        for hijo in nodo.children:
            if isinstance(hijo, Comment):
                continue
            if isinstance(hijo, NavigableString):
                linea.append(_escapar(re.sub(r"\s+", " ", str(hijo))))
                continue
            if not isinstance(hijo, Tag) or hijo.name in ELIMINAR:
                continue
            nombre = hijo.name
            clases = hijo.get("class") or []
            if nombre in ENCABEZADOS:
                vaciar()
                texto = normalizar_espacios(self._en_linea(hijo).replace("\n", " "))
                if texto:
                    self.nivel = ENCABEZADOS[nombre]
                    salida.append("#" * self.nivel + " " + texto)
            elif nombre == "p":
                vaciar()
                for parte in self._en_linea(hijo).split("\n"):
                    parte = normalizar_espacios(parte)
                    if parte:
                        salida.append(_proteger_inicio(parte))
            elif nombre == "br":
                linea.append("\n")
            elif nombre in ("ul", "ol"):
                vaciar()
                lista = self._lista(hijo)
                if lista:
                    salida.append(lista)
            elif nombre == "table":
                vaciar()
                salida.extend(self._tabla(hijo))
            elif nombre == "blockquote":
                vaciar()
                interior = "\n\n".join(self._bloques(hijo))
                if interior.strip():
                    salida.append("\n".join(("> " + l) if l else ">" for l in interior.split("\n")))
            elif nombre == "pre":
                vaciar()
                salida.append("```\n" + hijo.get_text().strip("\n") + "\n```")
            elif nombre == "hr":
                vaciar()
                salida.append("---")
            elif nombre == "dl":
                vaciar()
                salida.extend(self._definiciones(hijo))
            elif nombre == "div" and "yui-navset" in clases:
                vaciar()
                salida.extend(self._pestanas(hijo))
            elif nombre == "div" and "footnotes-footer" in clases:
                vaciar()
                salida.extend(self._notas(hijo))
            elif nombre in CONTENEDORES or (nombre == "span" and hijo.find(list(BLOQUES))):
                vaciar()
                salida.extend(self._bloques(hijo))
            else:
                linea.append(self._en_linea(hijo))
        vaciar()
        return salida

    def _pestanas(self, navset: Tag) -> list[str]:
        nombres = [li.get_text(" ", strip=True) for li in navset.select(":scope > ul.yui-nav > li")]
        paneles = navset.select(":scope > div.yui-content > div")
        nivel = min(self.nivel + 1, 6)
        salida = []
        for i, panel in enumerate(paneles):
            nombre = nombres[i] if i < len(nombres) else f"Pestaña {i + 1}"
            salida.append("#" * nivel + " " + _escapar(nombre))
            guardado = self.nivel
            self.nivel = nivel
            salida.extend(self._bloques(panel))
            self.nivel = guardado
        return salida

    def _notas(self, nodo: Tag) -> list[str]:
        salida = ["**Notas**"]
        for nota in nodo.select(".footnote-footer"):
            texto = normalizar_espacios(self._en_linea(nota).replace("\n", " "))
            if texto:
                salida.append(texto)
        return salida if len(salida) > 1 else []

    def _definiciones(self, dl: Tag) -> list[str]:
        salida = []
        for hijo in dl.find_all(["dt", "dd"], recursive=False):
            texto = normalizar_espacios(self._en_linea(hijo).replace("\n", " "))
            if texto:
                salida.append(f"**{texto}**" if hijo.name == "dt" else texto)
        return salida

    def _lista(self, lista: Tag) -> str:
        ordenada = lista.name == "ol"
        try:
            numero = int(lista.get("start", 1))
        except ValueError:
            numero = 1
        lineas = []
        for li in lista.find_all("li", recursive=False):
            partes, sublistas = [], []
            for hijo in li.children:
                if isinstance(hijo, Tag) and hijo.name in ("ul", "ol"):
                    sub = self._lista(hijo)
                    if sub:
                        sublistas.append(sub)
                elif isinstance(hijo, Tag) and hijo.name in ("p", "div"):
                    partes.append(" " + self._en_linea(hijo) + " ")
                elif isinstance(hijo, Comment):
                    continue
                elif isinstance(hijo, NavigableString):
                    partes.append(_escapar(re.sub(r"\s+", " ", str(hijo))))
                elif isinstance(hijo, Tag) and hijo.name not in ELIMINAR:
                    partes.append(self._en_linea(hijo))
            texto = normalizar_espacios("".join(partes).replace("\n", " "))
            marca = f"{numero}." if ordenada else "-"
            numero += 1
            if texto or sublistas:
                lineas.append(f"{marca} {texto}".rstrip())
                sangria = " " * (len(marca) + 1)
                for sub in sublistas:
                    lineas.extend(sangria + l for l in sub.split("\n"))
        return "\n".join(lineas)

    def _tabla(self, tabla: Tag) -> list[str]:
        filas = [tr for tr in tabla.find_all("tr") if tr.find_parent("table") is tabla]
        matriz: list[list[str]] = []
        pendientes: dict[int, list] = {}  # columna → [filas que faltan, texto]
        for tr in filas:
            fila: list[str] = []
            col = 0
            celdas = tr.find_all(["td", "th"], recursive=False)
            idx = 0
            while idx < len(celdas) or col in pendientes:
                if col in pendientes:
                    fila.append("")
                    pendientes[col][0] -= 1
                    if pendientes[col][0] <= 0:
                        del pendientes[col]
                    col += 1
                    continue
                celda = celdas[idx]
                idx += 1
                texto = self._celda(celda)
                try:
                    cs = max(1, min(int(celda.get("colspan", 1)), 50))
                    rs = max(1, min(int(celda.get("rowspan", 1)), 500))
                except ValueError:
                    cs, rs = 1, 1
                for k in range(cs):
                    fila.append(texto if k == 0 else "")
                    if rs > 1:
                        pendientes[col] = [rs - 1, ""]
                    col += 1
            if any(c.strip() for c in fila):
                matriz.append(fila)
        if not matriz:
            return []
        columnas = max(len(f) for f in matriz)
        salida = []
        titulo = tabla.find("caption")
        if titulo and titulo.get_text(strip=True):
            salida.append(f"**{normalizar_espacios(self._en_linea(titulo))}**")
        if columnas == 1:
            # Una sola columna: mejor como lista que como tabla.
            salida.append("\n".join(f"- {f[0]}" for f in matriz if f and f[0]))
            return salida
        # Fila de título que ocupa todo el ancho (habitual en Wikidot): va como texto en negrita.
        if len(matriz) > 1 and sum(1 for c in matriz[0] if c.strip()) == 1 and len(matriz[0]) >= columnas and matriz[0][0].strip():
            salida.append(f"**{matriz[0][0].strip()}**")
            matriz = matriz[1:]
        matriz = [f + [""] * (columnas - len(f)) for f in matriz]
        lineas = ["| " + " | ".join(matriz[0]) + " |", "| " + " | ".join(["---"] * columnas) + " |"]
        lineas += ["| " + " | ".join(f) + " |" for f in matriz[1:]]
        salida.append("\n".join(lineas))
        return salida

    def _celda(self, celda: Tag) -> str:
        partes = []
        for hijo in celda.children:
            if isinstance(hijo, Tag) and hijo.name in ("ul", "ol"):
                partes.append("<br>".join("• " + normalizar_espacios(self._en_linea(li).replace("\n", " "))
                                          for li in hijo.find_all("li", recursive=False)))
                partes.append("\n")
            elif isinstance(hijo, Tag) and hijo.name in ("p", "div"):
                partes.append(self._en_linea(hijo) + "\n")
            elif isinstance(hijo, Comment):
                continue
            elif isinstance(hijo, NavigableString):
                partes.append(_escapar(re.sub(r"\s+", " ", str(hijo))))
            elif isinstance(hijo, Tag) and hijo.name not in ELIMINAR:
                partes.append(self._en_linea(hijo))
        texto = "".join(partes)
        lineas = [normalizar_espacios(l) for l in texto.split("\n")]
        return "<br>".join(l for l in lineas if l).replace("|", "\\|")

    # .................................................................. en línea

    def _url(self, href: str) -> str:
        return urljoin(self.url_base, href) if self.url_base else href

    def _en_linea(self, nodo) -> str:
        if isinstance(nodo, Comment):
            return ""
        if isinstance(nodo, NavigableString):
            return _escapar(re.sub(r"\s+", " ", str(nodo)))
        if not isinstance(nodo, Tag) or nodo.name in ELIMINAR:
            return ""
        nombre = nodo.name
        if nombre == "br":
            return "\n"
        interior = "".join(self._en_linea(h) for h in nodo.children)
        if nombre in ("strong", "b"):
            return _envolver("**", interior) if "\n" not in interior.strip() else interior
        if nombre in ("em", "i", "cite", "var"):
            return _envolver("*", interior) if "\n" not in interior.strip() else interior
        if nombre in ("s", "del", "strike"):
            return _envolver("~~", interior)
        if nombre in ("code", "kbd", "samp", "tt"):
            texto = nodo.get_text()
            return f"`{texto}`" if texto.strip() else ""
        if nombre in ("sup", "sub"):
            texto = interior.strip()
            return f"<{nombre}>{texto}</{nombre}>" if texto else ""
        if nombre == "img":
            if not self.imagenes:
                return ""
            src = nodo.get("src") or ""
            alt = normalizar_espacios(nodo.get("alt") or "")
            if not src or src.startswith("data:"):
                return alt
            return f"![{alt}]({self._url(src)})"
        if nombre == "a":
            href = (nodo.get("href") or "").strip()
            texto = interior.strip()
            if not texto:
                return ""
            if not href or href.lower().startswith(("javascript:", "mailto:")) or href.startswith("#"):
                return interior
            url = self._url(href)
            if self.url_base and url.split("#")[0] == self.url_base.split("#")[0] and "#" in href:
                return interior
            return f"[{texto}]({url})"
        if nombre in ("p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6"):
            return interior + "\n"
        return interior


def _proteger_inicio(linea: str) -> str:
    """Evita que una línea de texto normal se lea como lista o encabezado."""
    if re.match(r"^(#{1,6}\s|[-+]\s|\d+[.)]\s|>\s?)", linea):
        return "\\" + linea
    return linea


# ---------------------------------------------------------------------------- API

def convertir_html(html: str, url_archivo: str = "", conservar_imagenes: bool = True,
                   selectores_extra: list | None = None) -> Documento:
    soup = BeautifulSoup(html, "html.parser")
    url = _url_del_documento(soup, html) or url_archivo
    titulo = _titulo(soup)
    sitio = nombre_sitio(soup)
    es_wikidot = bool(soup.select_one("#page-content")) and ("wikidot" in html[:20000].lower())
    etiquetas = [normalizar_espacios(a.get_text()) for a in soup.select(".page-tags a")
                 if a.get_text(strip=True) and not a.get_text(strip=True).startswith("system:")]
    migas = [normalizar_espacios(a.get_text()) for a in soup.select("#breadcrumbs a") if a.get_text(strip=True)]

    raiz = None
    for sel in RAIZ_CONTENIDO:
        raiz = soup.select_one(sel)
        if raiz:
            break
    raiz = raiz or soup.body or soup
    for sel in BASURA_WIKIDOT + (BASURA_GENERICA if not es_wikidot else []) + list(selectores_extra or []):
        for nodo in raiz.select(sel):
            if nodo is not raiz:
                nodo.decompose()
    # Bloques plegables: se queda el contenido desplegado.
    for bloque in raiz.select(".collapsible-block"):
        abierto = bloque.select_one(".collapsible-block-unfolded")
        if abierto:
            bloque.replace_with(abierto)
    base = url if url.startswith("http") else ""
    md = Conversor(base, conservar_imagenes).convertir(raiz)
    fuente = ""
    m = re.search(r"^\**\s*(?:Source|Fuente)\s*:?\s*\**\s*:?\s*(.+)$", md[:2000], re.M | re.I)
    if m:
        fuente = re.sub(r"[*_\[\]]|\(http[^)]*\)", "", m.group(1)).strip()
    if not titulo and not es_wikidot:  # en Wikidot el primer «#» es una sección, no el título
        m = re.search(r"^#\s+(.+)$", md, re.M)
        titulo = _sin_sitio(m.group(1), sitio) if m else ""
    return Documento(titulo=titulo, markdown=md, url=url if url.startswith("http") else "", fuente=fuente,
                     etiquetas=etiquetas, migas=migas, meta={"sitio": sitio} if sitio else {},
                     es_wikidot=es_wikidot)


def es_url_http(url: str) -> bool:
    return urlsplit(url).scheme in ("http", "https")
