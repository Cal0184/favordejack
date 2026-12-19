"""Fase 1 · Índice de la navegación pública de dnd5e.wikidot.com.

Guarda solo nombres, categorías, subcategorías, enlaces y relaciones entre páginas. El texto de las
páginas lo guarda aparte la orden «descargar» (descargas.py): las de la profundidad 3 se leen aquí solo
para sacar sus enlaces y se descartan.

Profundidad:
  1 = solo la portada (el menú de la wiki).
  2 = la portada + las páginas «lista» (todos los conjuros, linajes, objetos, clases…). Por defecto.
  3 = además abre cada entrada para registrar a qué otras páginas enlaza (lento: ~1 h con pausa de 2 s).

Si la web no responde o prefieres no conectarte, guarda la portada desde el navegador
(Ctrl+S, «Página web, solo HTML») y usa: indexar --desde-archivo portada.html
"""
from __future__ import annotations

import logging
import re
import time
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from urllib import robotparser
from urllib.parse import urlsplit

from .clasificacion import Clasificador
from .glosario import Glosario
from .modelo import CATEGORIAS, NOMBRE_CATEGORIA
from .util import ahora_iso, escribir_json, escribir_texto, leer_json, leer_texto, normalizar_espacios, sha1_texto

ENCABEZADOS = ("h1", "h2", "h3", "h4", "h5", "h6")


@dataclass
class Enlace:
    texto: str
    url: str                      # canónica, sin fragmento
    url_cruda: str
    pagina: str = ""              # nombre de página Wikidot («spell:fireball»)
    secciones: list = field(default_factory=list)
    pestana: str = ""
    grupo: str = ""
    padre: str = ""               # página del encabezado que lo contiene (p. ej. la clase)
    en_encabezado: bool = False
    ancla: str = ""
    interno: bool = True


@dataclass
class PaginaAnalizada:
    url: str
    titulo: str
    enlaces: list


# ---------------------------------------------------------------------------- análisis HTML

def _bs(html: str):
    from bs4 import BeautifulSoup
    return BeautifulSoup(html, "html.parser")


def titulo_de_pagina(soup) -> str:
    for sel in ("#page-title", "h1#page-title", "meta[property='og:title']"):
        nodo = soup.select_one(sel)
        if nodo:
            t = nodo.get("content") if nodo.name == "meta" else nodo.get_text(" ", strip=True)
            if t and t.strip():
                return normalizar_espacios(t)
    if soup.title and soup.title.string:
        return normalizar_espacios(re.split(r"\s+[-|–]\s+", soup.title.string)[0])
    return ""


def analizar_html(html: str, url_pagina: str, clasif: Clasificador) -> PaginaAnalizada:
    """Recorre el contenido en orden: encabezados, pestañas y enlaces con su contexto."""
    soup = _bs(html)
    titulo = titulo_de_pagina(soup)
    cont = soup.select_one("#page-content") or soup.select_one("main") or soup.body or soup
    for basura in cont.select("script, style, noscript, iframe, .wd-adunit, #toc, "
                              ".collapsible-block-folded, .page-options-bottom, .footnotes-footer"):
        basura.decompose()

    # Pestañas de Wikidot ([[tabview]]): cada panel → su etiqueta.
    pestanas: dict[int, str] = {}
    for navset in cont.select("div.yui-navset"):
        nombres = [li.get_text(" ", strip=True) for li in navset.select(":scope > ul.yui-nav > li")]
        paneles = navset.select(":scope > div.yui-content > div")
        for nombre, panel in zip(nombres, paneles):
            pestanas[id(panel)] = nombre

    def pestana_de(nodo) -> str:
        for padre in nodo.parents:
            if id(padre) in pestanas:
                return pestanas[id(padre)]
        return ""

    url_base = clasif.url_canonica(url_pagina)
    pila: list[tuple[int, str, str]] = []   # (nivel, texto, página enlazada en el encabezado)
    grupo = ""
    enlaces: list[Enlace] = []
    for el in cont.find_all(list(ENCABEZADOS) + ["a"]):
        if el.name in ENCABEZADOS:
            texto = normalizar_espacios(el.get_text(" ", strip=True))
            if not texto or texto in (".",):
                continue
            nivel = int(el.name[1])
            while pila and pila[-1][0] >= nivel:
                pila.pop()
            pagina_enc = ""
            a = el.find("a", href=True)
            if a:
                u = clasif.url_canonica(a["href"], url_pagina)
                if clasif.es_del_sitio(u) and u != url_base:
                    pagina_enc = clasif.nombre_pagina(u)
            pila.append((nivel, texto, pagina_enc))
            grupo = ""
            continue

        href = (el.get("href") or "").strip()
        if not href or href.lower().startswith(("javascript:", "mailto:", "tel:")):
            continue
        texto = normalizar_espacios(el.get_text(" ", strip=True)) or normalizar_espacios(el.get("title", ""))
        if not texto:
            continue
        url = clasif.url_canonica(href, url_pagina)
        ancla = clasif.fragmento(href)
        if url == url_base and (href.startswith("#") or ancla):
            continue  # índice interno de la misma página (#toc3)
        en_enc = el.find_parent(list(ENCABEZADOS)) is not None
        secciones = [t for _, t, _ in pila]
        padre = ""
        for _, _, pag in reversed(pila):
            if pag:
                padre = pag
                break
        interno = clasif.es_del_sitio(url)
        pagina = clasif.nombre_pagina(url) if interno else ""
        if en_enc and padre == pagina:
            # El enlace del propio encabezado (p. ej. «The Wizard») tiene como padre al anterior.
            anteriores = [p for _, _, p in pila[:-1] if p]
            padre = anteriores[-1] if anteriores else ""
        e = Enlace(texto=texto, url=url, url_cruda=href, pagina=pagina, secciones=secciones,
                   pestana=pestana_de(el), grupo=grupo, padre=padre, en_encabezado=en_enc,
                   ancla=ancla, interno=interno)
        if interno and ancla and pagina != "inicio":
            grupo = texto  # «Common», «Exotic»…: etiqueta de grupo para lo que sigue
        enlaces.append(e)
    return PaginaAnalizada(url=url_base, titulo=titulo, enlaces=enlaces)


# ---------------------------------------------------------------------------- descargas

class Descargador:
    """Descarga respetuosa: robots.txt, pausa entre pedidos, reintentos y caché local."""

    def __init__(self, cfg, log: logging.Logger):
        import requests

        self.cfg = cfg["indexar"]
        self.log = log
        self.cache = cfg.carpeta("cache") / "paginas"
        self.cache.mkdir(parents=True, exist_ok=True)
        self.sesion = requests.Session()
        self.sesion.headers.update({
            "User-Agent": self.cfg["agente"],
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "en",
        })
        self.pausa = float(self.cfg["pausa_segundos"])
        self._ultimo = 0.0
        self._robots: dict[str, robotparser.RobotFileParser | None] = {}
        self.pedidos = 0

    def _ruta_cache(self, url: str) -> Path:
        return self.cache / f"{sha1_texto(url)[:20]}.html"

    def _permitido(self, url: str) -> bool:
        if not self.cfg.get("respetar_robots", True):
            return True
        partes = urlsplit(url)
        raiz = f"{partes.scheme}://{partes.netloc}"
        if raiz not in self._robots:
            rp = robotparser.RobotFileParser()
            try:
                r = self.sesion.get(raiz + "/robots.txt", timeout=self.cfg["tiempo_espera"])
                if r.status_code == 200:
                    rp.parse(r.text.splitlines())
                    espera = rp.crawl_delay(self.cfg["agente"]) or rp.crawl_delay("*")
                    if espera:
                        self.pausa = max(self.pausa, float(espera))
                else:
                    rp = None
            except Exception as e:  # sin robots.txt accesible: se sigue con la pausa normal
                self.log.debug(f"robots.txt no disponible ({e})")
                rp = None
            self._robots[raiz] = rp
        rp = self._robots[raiz]
        return True if rp is None else rp.can_fetch(self.cfg["agente"], url)

    def obtener(self, url: str, cache: bool = True) -> str | None:
        ruta = self._ruta_cache(url)
        if cache and self.cfg.get("usar_cache", True) and ruta.exists():
            edad_h = (time.time() - ruta.stat().st_mtime) / 3600
            if edad_h < float(self.cfg.get("cache_horas", 168)):
                self.log.debug(f"caché: {url}")
                return ruta.read_text(encoding="utf-8")
        if not self._permitido(url):
            self.log.warning(f"  robots.txt no permite leer {url}: se omite.")
            return None
        import requests

        espera = 1.0
        for intento in range(int(self.cfg["reintentos"]) + 1):
            falta = self.pausa - (time.monotonic() - self._ultimo)
            if falta > 0:
                time.sleep(falta)
            self._ultimo = time.monotonic()
            try:
                r = self.sesion.get(url, timeout=self.cfg["tiempo_espera"])
                self.pedidos += 1
            except requests.RequestException as e:
                self.log.warning(f"  Error de red con {url}: {e} (intento {intento + 1})")
                time.sleep(espera)
                espera *= 2
                continue
            if r.status_code == 200:
                if not r.encoding or r.encoding.lower() == "iso-8859-1":
                    r.encoding = "utf-8"
                if cache:
                    ruta.write_text(r.text, encoding="utf-8")
                return r.text
            if r.status_code in (404, 410):
                self.log.warning(f"  No existe: {url} ({r.status_code})")
                return None
            if r.status_code in (429, 500, 502, 503, 504):
                pausa = r.headers.get("Retry-After")
                segundos = float(pausa) if pausa and pausa.isdigit() else espera * 5
                self.log.warning(f"  El sitio pide esperar ({r.status_code}). Pausa de {segundos:.0f} s…")
                time.sleep(min(segundos, 300))
                espera *= 2
                continue
            self.log.warning(f"  Respuesta {r.status_code} de {url}")
            return None
        self.log.error(f"  No pude descargar {url} tras varios intentos.")
        return None


# ---------------------------------------------------------------------------- índice

class ConstructorIndice:
    def __init__(self, cfg, clasif: Clasificador, glosario: Glosario | None, log: logging.Logger):
        self.cfg = cfg
        self.c = clasif
        self.glosario = glosario
        self.log = log
        self.paginas: dict[str, dict] = {}
        self.relaciones: set[tuple[str, str, str]] = set()
        self.apariciones: dict[str, list] = defaultdict(list)
        self.variantes: dict[str, set] = defaultdict(set)
        self.excluidas: dict[str, dict] = {}
        self.externos: dict[str, str] = {}
        self.arbol: list[dict] = []

    # .................................................................. registro de enlaces

    def _titulo_es(self, texto: str) -> str:
        """«The Wizard» → «Mago», «Owlin (UA)» → «Búhoide»: sin artículo ni marca de origen."""
        if not self.glosario:
            return ""
        for candidato in (texto, re.sub(r"\s*\((?:ua|hb|homebrew|unearthed arcana)\)\s*$", "", texto, flags=re.I)):
            for c in (candidato, re.sub(r"^the\s+", "", candidato, flags=re.I)):
                es = self.glosario.titulo(c)
                if es:
                    return es
        return ""

    def registrar(self, e: Enlace, desde: str, tipo: str, cat_lista: str = "", origen_lista: str = "") -> str | None:
        textos = [e.texto] + list(e.secciones) + [e.pestana, e.grupo]
        motivo = self.c.motivo_2024(e.url_cruda if not e.interno else e.url, textos)
        if motivo:
            self.excluidas.setdefault(e.url, {"url": e.url, "texto": e.texto, "motivo": motivo, "desde": desde})
            return None
        if not e.interno:
            if e.url.startswith("http"):
                self.externos.setdefault(e.url, e.texto)
            return None
        if e.ancla:
            return None  # «lineage#toc0»: solo etiqueta de grupo
        pag = e.pagina
        if self.c.es_ignorada(pag):
            return None
        self.variantes[pag].add(e.url_cruda)
        ruta = [s for s in e.secciones] + [x for x in (e.pestana, e.grupo) if x]
        origen = self.c.origen(pag, [e.texto], e.secciones + [e.pestana, e.grupo])
        if origen == "oficial" and origen_lista in ("ua", "homebrew"):
            origen = origen_lista
        categoria = self.c.categoria(pag, e.secciones + [e.pestana], defecto=cat_lista) or "varios"
        sub = e.pestana or e.grupo or (e.secciones[-1] if e.secciones else "")
        if e.en_encabezado and e.secciones and sub == e.secciones[-1]:
            sub = e.secciones[-2] if len(e.secciones) > 1 else ""
        if categoria == "clases":
            # Subclase → el nombre de su clase («artificer:alchemist» → «Artificer»); la clase, sin subcategoría.
            sub = pag.split(":", 1)[0].replace("-", " ").title() if ":" in pag else ""
        p = self.paginas.get(pag)
        if p is None:
            p = self.paginas[pag] = {
                "pagina": pag, "url": self.c.url_de_pagina(pag), "titulo": e.texto,
                "titulo_es": self._titulo_es(e.texto), "categoria": categoria, "subcategoria": sub,
                "origen": origen, "tipo": "lista" if self.c.es_lista(pag) else "entrada",
                "otros_titulos": [], "aparece_en": [], "enlaza_a": [], "enlazada_desde": [],
            }
        else:
            if e.texto != p["titulo"] and e.texto not in p["otros_titulos"]:
                p["otros_titulos"].append(e.texto)
            if not p["subcategoria"] and sub:
                p["subcategoria"] = sub
            if p["origen"] == "oficial" and origen != "oficial":
                p["origen"] = origen
        lugar = {"desde": desde, "ruta": ruta}
        if lugar not in p["aparece_en"]:
            p["aparece_en"].append(lugar)
        self.apariciones[pag].append((desde, " > ".join(ruta), e.texto))
        origen_rel = e.padre if (e.padre and e.padre != pag and tipo != "enlace") else desde
        if origen_rel != pag:
            self.relaciones.add((origen_rel, pag, "subpagina" if e.padre and origen_rel == e.padre else tipo))
        return pag

    # .................................................................. árbol de la portada

    def _nodo(self, nodos: list, nombre: str) -> dict:
        nodo = next((n for n in nodos if n.get("titulo") == nombre and "hijos" in n), None)
        if nodo is None:
            nodo = {"titulo": nombre, "titulo_es": self._titulo_es(nombre), "hijos": []}
            nodos.append(nodo)
        return nodo

    def agregar_al_arbol(self, e: Enlace, pag: str | None) -> None:
        """Árbol del menú de la portada: secciones → (pestaña) → (grupo) → enlaces."""
        nodos = self.arbol
        if e.en_encabezado and e.secciones:
            # Encabezado con enlace («The Wizard» → /wizard): el nodo de la sección guarda la página.
            for nombre in list(e.secciones[:-1]) + [x for x in (e.pestana,) if x]:
                nodos = self._nodo(nodos, nombre)["hijos"]
            nodo = self._nodo(nodos, e.secciones[-1])
            if pag:
                nodo["pagina"] = pag
            return
        for nombre in list(e.secciones) + [x for x in (e.pestana, e.grupo) if x]:
            nodos = self._nodo(nodos, nombre)["hijos"]
        if pag and not any(n.get("pagina") == pag and n.get("titulo") == e.texto for n in nodos):
            p = self.paginas[pag]
            nodos.append({"titulo": e.texto, "pagina": pag, "categoria": p["categoria"], "origen": p["origen"]})

    # .................................................................. resultado

    def duplicados(self) -> dict:
        repetidos = []
        for pag, lista in self.apariciones.items():
            por_pagina = defaultdict(list)
            for desde, ruta, texto in lista:
                por_pagina[desde].append(ruta or texto)
            for desde, rutas in por_pagina.items():
                if len(rutas) > 1:
                    repetidos.append({"pagina": pag, "en": desde, "veces": len(rutas), "ubicaciones": rutas})
        variantes = [
            {"pagina": pag, "direcciones": sorted(v)} for pag, v in self.variantes.items()
            if len({x.rstrip("/") for x in v}) > 1
        ]
        por_titulo = defaultdict(list)
        for pag, p in self.paginas.items():
            por_titulo[re.sub(r"\W+", " ", re.sub(r"\(.*?\)", "", p["titulo"])).strip().lower()].append(pag)
        mismo_titulo = [
            {"titulo": t, "paginas": [{"pagina": x, "origen": self.paginas[x]["origen"],
                                        "categoria": self.paginas[x]["categoria"]} for x in sorted(ps)]}
            for t, ps in sorted(por_titulo.items()) if len(ps) > 1
        ]
        return {
            "repetidos_en_una_pagina": sorted(repetidos, key=lambda d: d["pagina"]),
            "variantes_de_direccion": variantes,
            "mismo_titulo": mismo_titulo,
        }

    def resultado(self, profundidad: int, fuente: str) -> dict:
        for origen_rel, destino, _ in self.relaciones:
            if origen_rel in self.paginas and destino not in self.paginas[origen_rel]["enlaza_a"]:
                self.paginas[origen_rel]["enlaza_a"].append(destino)
            if destino in self.paginas and origen_rel not in self.paginas[destino]["enlazada_desde"]:
                self.paginas[destino]["enlazada_desde"].append(origen_rel)
        resumen = {
            "paginas": len(self.paginas),
            "por_categoria": {c: sum(1 for p in self.paginas.values() if p["categoria"] == c) for c in CATEGORIAS},
            "por_origen": {o: sum(1 for p in self.paginas.values() if p["origen"] == o) for o in ("oficial", "homebrew", "ua")},
            "relaciones": len(self.relaciones),
            "excluidas_2024": len(self.excluidas),
            "externos": len(self.externos),
        }
        dup = self.duplicados()
        resumen["duplicados"] = {k: len(v) for k, v in dup.items()}
        return {
            "version": 1,
            "generado": ahora_iso(),
            "sitio": self.c.sitio,
            "fuente": fuente,
            "profundidad": profundidad,
            "nota": "Índice de navegación: solo nombres, categorías y enlaces (sin el texto de las páginas).",
            "resumen": resumen,
            "arbol": self.arbol,
            "paginas": dict(sorted(self.paginas.items())),
            "relaciones": [{"desde": a, "hacia": b, "tipo": t} for a, b, t in sorted(self.relaciones)],
            "duplicados": dup,
            "excluidas": sorted(self.excluidas.values(), key=lambda d: d["url"]),
            "externos": [{"url": u, "texto": t} for u, t in sorted(self.externos.items())],
        }


# ---------------------------------------------------------------------------- informe legible

def indice_a_markdown(indice: dict, guardadas: set | None = None) -> str:
    """Informe legible del índice; marca las páginas cuyo texto ya está guardado en tu PC."""
    r = indice["resumen"]
    guardadas = guardadas or set()
    lineas = [
        "# Índice de dnd5e.wikidot.com",
        "",
        f"Generado: {indice['generado']} · profundidad {indice['profundidad']} · fuente: {indice['fuente']}",
        "",
        f"- Páginas: **{r['paginas']}** (oficial {r['por_origen']['oficial']}, homebrew {r['por_origen']['homebrew']}, "
        f"UA {r['por_origen']['ua']})",
        f"- Relaciones entre páginas: {r['relaciones']}",
        f"- Excluidas por ser reglas de 2024: {r['excluidas_2024']}",
        f"- Duplicados: {r['duplicados']['repetidos_en_una_pagina']} repetidos en una misma página, "
        f"{r['duplicados']['variantes_de_direccion']} con varias direcciones, "
        f"{r['duplicados']['mismo_titulo']} títulos compartidos",
        f"- Texto guardado en tu PC: {len(guardadas)} de {r['paginas']} páginas (orden «descargar»)",
        "",
    ]
    marca = {"homebrew": " `HB`", "ua": " `UA`", "oficial": ""}
    for cat in CATEGORIAS:
        paginas = [p for p in indice["paginas"].values() if p["categoria"] == cat]
        if not paginas:
            continue
        lineas += [f"## {NOMBRE_CATEGORIA[cat]} ({len(paginas)})", ""]
        por_sub = defaultdict(list)
        for p in paginas:
            por_sub[p["subcategoria"] or "General"].append(p)
        for sub in sorted(por_sub, key=lambda x: (x != "General", x.lower())):
            lineas.append(f"### {sub}")
            lineas.append("")
            for p in sorted(por_sub[sub], key=lambda x: x["titulo"].lower()):
                es = f" — {p['titulo_es']}" if p.get("titulo_es") and p["titulo_es"] != p["titulo"] else ""
                en_pc = " · guardada en tu PC" if p["pagina"] in guardadas else ""
                lineas.append(f"- [{p['titulo']}]({p['url']}){es}{marca[p['origen']]}{en_pc}")
            lineas.append("")
    if indice["excluidas"]:
        lineas += ["## Excluidas (reglas de 2024)", ""]
        lineas += [f"- {e['texto']} — {e['url']} ({e['motivo']})" for e in indice["excluidas"]]
        lineas.append("")
    return "\n".join(lineas)


# ---------------------------------------------------------------------------- orquestación

def indexar(cfg, log: logging.Logger, desde_archivo: str | None = None, profundidad: int | None = None,
            limite: int = 0) -> dict:
    clasif = Clasificador(cfg)
    try:
        glosario = Glosario.cargar(cfg.ruta("diccionario"))
    except Exception as e:  # el índice funciona aunque el diccionario tenga un error
        log.warning(f"No pude leer el diccionario ({e}); los títulos en español quedarán vacíos.")
        glosario = None
    prof = int(profundidad if profundidad is not None else cfg["indexar"]["profundidad"])
    constructor = ConstructorIndice(cfg, clasif, glosario, log)
    carpeta = cfg.carpeta("indice")
    descargador = None

    # 1) Portada
    if desde_archivo:
        ruta = Path(desde_archivo)
        log.info(f"Fase 1 · Leyendo la portada guardada: {ruta.name}")
        html = leer_texto(ruta)
        fuente = f"archivo {ruta.name}"
        if prof > 1:
            log.info("  (con --desde-archivo la profundidad 2 y 3 sí se conecta a la web para las listas)")
    else:
        log.info(f"Fase 1 · Indexando {clasif.sitio} (profundidad {prof})")
        descargador = Descargador(cfg, log)
        html = descargador.obtener(clasif.sitio)
        fuente = "web"
        if html is None:
            raise RuntimeError("No pude leer la portada. Revisa tu conexión o usa «indexar --desde-archivo».")
    portada = analizar_html(html, clasif.sitio, clasif)
    for e in portada.enlaces:
        pag = constructor.registrar(e, "inicio", "menu")
        if pag or (e.en_encabezado and e.interno):
            constructor.agregar_al_arbol(e, pag)
    log.info(f"  Portada: {len(portada.enlaces)} enlaces, {len(constructor.paginas)} páginas, "
             f"{len(constructor.excluidas)} excluidas (2024).")

    # 2) Páginas «lista»
    if prof >= 2:
        if descargador is None:
            descargador = Descargador(cfg, log)
        listas = [p for p, d in constructor.paginas.items() if d["tipo"] == "lista"]
        log.info(f"  Profundidad 2: {len(listas)} páginas lista (pausa de {descargador.pausa:g} s entre pedidos)…")
        for i, pag in enumerate(listas, 1):
            datos = constructor.paginas[pag]
            html = descargador.obtener(datos["url"])
            if html is None:
                continue
            analizada = analizar_html(html, datos["url"], clasif)
            nuevos = 0
            for e in analizada.enlaces:
                antes = len(constructor.paginas)
                constructor.registrar(e, pag, "lista", cat_lista=datos["categoria"], origen_lista=datos["origen"])
                nuevos += len(constructor.paginas) - antes
            log.info(f"  [{i}/{len(listas)}] {pag}: {len(analizada.enlaces)} enlaces, {nuevos} páginas nuevas")

    # 3) Enlaces dentro de cada entrada (sin guardar su texto)
    if prof >= 3:
        progreso_ruta = carpeta / ".profundidad3.json"
        hechos: dict = leer_json(progreso_ruta, {}) or {}
        entradas = [p for p, d in sorted(constructor.paginas.items()) if d["tipo"] == "entrada"]
        if limite:
            entradas = entradas[:limite]
        log.info(f"  Profundidad 3: {len(entradas)} entradas ({len(hechos)} ya revisadas antes)…")
        for i, pag in enumerate(entradas, 1):
            if pag not in hechos:
                html = descargador.obtener(constructor.paginas[pag]["url"], cache=False)
                if html is None:
                    hechos[pag] = []
                else:
                    analizada = analizar_html(html, constructor.paginas[pag]["url"], clasif)
                    hechos[pag] = [{"texto": e.texto, "url": e.url_cruda} for e in analizada.enlaces if e.interno]
                    del html, analizada
                if i % 10 == 0:
                    escribir_json(progreso_ruta, hechos, compacto=True)
            for x in hechos[pag]:
                url = clasif.url_canonica(x["url"], constructor.paginas[pag]["url"])
                e = Enlace(texto=x["texto"], url=url, url_cruda=x["url"], pagina=clasif.nombre_pagina(url),
                           ancla=clasif.fragmento(x["url"]))
                constructor.registrar(e, pag, "enlace", cat_lista="", origen_lista="")
            if i % 25 == 0:
                log.info(f"  [{i}/{len(entradas)}] {pag}")
        escribir_json(progreso_ruta, hechos, compacto=True)

    indice = constructor.resultado(prof, fuente)
    escribir_json(carpeta / "indice-wikidot.json", indice)
    from .descargas import guardadas  # aquí y no arriba: descargas.py importa este módulo
    escribir_texto(carpeta / "indice-wikidot.md", indice_a_markdown(indice, guardadas(cfg, indice)))
    r = indice["resumen"]
    log.info("")
    log.info(f"Índice listo: {r['paginas']} páginas · oficial {r['por_origen']['oficial']}, "
             f"homebrew {r['por_origen']['homebrew']}, UA {r['por_origen']['ua']} · "
             f"{r['relaciones']} relaciones · {r['excluidas_2024']} excluidas (2024)")
    log.info(f"  {carpeta / 'indice-wikidot.json'}")
    log.info(f"  {carpeta / 'indice-wikidot.md'} (para leer)")
    if descargador:
        log.debug(f"pedidos a la web: {descargador.pedidos}")
    return indice


def cargar_indice(cfg) -> dict | None:
    return leer_json(cfg.ruta("indice") / "indice-wikidot.json")
