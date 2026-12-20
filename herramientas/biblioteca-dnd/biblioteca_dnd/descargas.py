"""Fase 1 · Guarda en tu PC el texto de las páginas del índice, para no depender de la wiki.

El índice (indexador.py) solo tiene nombres y enlaces. Esta orden descarga las páginas que elijas
(por categoría y por origen: oficial, homebrew o UA) y las deja en «entrada/wikidot/<categoría>/»
como HTML con su dirección, igual que «Guardar como» del navegador. Después la fase 2 las convierte
en entradas de la biblioteca, la 3 las traduce y la 4 cambia los enlaces a la wiki por enlaces a tu
copia. Así una clase enlaza a sus subclases dentro de tu biblioteca, aunque la wiki desaparezca.

Usa el mismo Descargador que el índice: respeta robots.txt, espera entre una página y otra (2 s por
defecto) y aguarda si el sitio pide calma. Se puede cortar cuando quieras: lo ya guardado no se
vuelve a pedir (salvo con «forzar»). Las páginas que ya tienes en «entrada» (guardadas a mano o
sacadas de tus libros con su dirección de la wiki) no se descargan otra vez, para no duplicarlas.
"""
from __future__ import annotations

import logging
import re
from collections import Counter
from pathlib import Path

from .clasificacion import Clasificador
from .indexador import Descargador, cargar_indice, indice_a_markdown
from .modelo import CATEGORIAS, Entrada, listar_entradas
from .registro import Progreso
from .util import escribir_texto, formato_duracion, slug

CARPETA = "wikidot"  # subcarpeta de «entrada» donde quedan las páginas descargadas
NO_EXISTE = re.compile(r"""id=["']404-message["']""", re.I)
DIRECCIONES = (
    re.compile(r"<!--\s*saved from url=\(\d+\)(\S+?)\s*-->", re.I),
    re.compile(r"""<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)""", re.I),
    re.compile(r"""<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']""", re.I),
)


def carpeta_descargas(cfg) -> Path:
    return cfg.ruta("entrada") / CARPETA


def ruta_local(cfg, datos: dict) -> Path:
    """entrada/wikidot/<categoría>/<página>.html («fighter:battle-master» → fighter-battle-master.html)."""
    return carpeta_descargas(cfg) / datos["categoria"] / f"{slug(datos['pagina'])}.html"


def guardadas(cfg, indice: dict) -> set[str]:
    """Páginas del índice que ya tienen su copia en «entrada/wikidot»."""
    return {pag for pag, d in indice.get("paginas", {}).items() if ruta_local(cfg, d).exists()}


def con_direccion(html: str, url: str) -> str:
    """Añade el «saved from url=(NNNN)…» que dejan los navegadores: la fase 2 lo usa para clasificar."""
    marca = f"<!-- saved from url=({len(url):04d}){url} -->"
    m = re.match(r"\s*<!doctype[^>]*>", html, re.I)
    if m:
        return f"{html[:m.end()]}\n{marca}{html[m.end():]}"
    return f"{marca}\n{html}"


def elegir(indice: dict, categorias=None, origenes=None) -> list[dict]:
    """Páginas del índice de esas categorías y orígenes (todas si no se indica), en orden de categoría."""
    orden = {c: i for i, c in enumerate(CATEGORIAS)}
    return sorted(
        (d for d in indice.get("paginas", {}).values()
         if (not categorias or d["categoria"] in categorias) and (not origenes or d["origen"] in origenes)),
        key=lambda d: (orden.get(d["categoria"], len(orden)), d["pagina"]),
    )


def en_tus_archivos(cfg, clasif: Clasificador) -> set[str]:
    """Páginas de la wiki que ya tienes por otra vía en «entrada», para no duplicarlas."""
    from .procesador import TIPOS, archivos_entrada

    paginas: set[str] = set()
    propia = carpeta_descargas(cfg)

    def anotar(url: str) -> None:
        if url and clasif.es_del_sitio(url):
            paginas.add(clasif.nombre_pagina(clasif.url_canonica(url)))

    # 1) Entradas ya procesadas: la fase 2 guardó su dirección y el archivo del que salen.
    for ruta in listar_entradas(cfg.ruta("trabajo") / "entradas"):
        try:
            e = Entrada.desde_archivo(ruta)
        except Exception:  # una entrada estropeada no debe impedir la descarga
            continue
        if not e.archivo.startswith(f"{CARPETA}/"):
            anotar(e.url)
    # 2) HTML de «entrada» que aún no se han procesado.
    for ruta in archivos_entrada(cfg.ruta("entrada")):
        if TIPOS[ruta.suffix.lower()] != "html" or propia in ruta.parents:
            continue
        try:
            inicio = ruta.read_bytes()[:20000].decode("utf-8", "ignore")
        except OSError:
            continue
        for patron in DIRECCIONES:
            m = patron.search(inicio)
            if m:
                anotar(m.group(1))
                break
    return paginas


def pendientes_por_categoria(cfg) -> Counter:
    """Cuántas páginas del índice faltan por guardar, por categoría (vacío si no hay índice)."""
    indice = cargar_indice(cfg)
    if not indice:
        return Counter()
    hechas = guardadas(cfg, indice)
    return Counter(d["categoria"] for pag, d in indice.get("paginas", {}).items() if pag not in hechas)


def actualizar_informe(cfg, indice: dict) -> None:
    """Rehace «indice-wikidot.md» marcando las páginas que ya tienes guardadas."""
    escribir_texto(cfg.carpeta("indice") / "indice-wikidot.md", indice_a_markdown(indice, guardadas(cfg, indice)))


def descargar(cfg, log: logging.Logger, categorias=None, origenes=None, limite: int = 0,
              forzar: bool = False) -> dict:
    indice = cargar_indice(cfg)
    if not indice or not indice.get("paginas"):
        raise RuntimeError("Todavía no hay índice de la wiki: créalo antes "
                           "(opción 1 del menú o «iniciar.bat indexar»).")
    clasif = Clasificador(cfg)
    carpeta = carpeta_descargas(cfg)
    elegidas = elegir(indice, categorias, origenes)
    otras = en_tus_archivos(cfg, clasif)
    repetidas = [d for d in elegidas if d["pagina"] in otras and not ruta_local(cfg, d).exists()]
    pendientes = [d for d in elegidas
                  if d["pagina"] not in otras and (forzar or not ruta_local(cfg, d).exists())]
    ya = len(elegidas) - len(pendientes) - len(repetidas)
    if limite:
        pendientes = pendientes[:limite]
    filtro = ", ".join(categorias or ["todas las categorías"]) + (f" · {', '.join(origenes)}" if origenes else "")
    log.info(f"Fase 1 · Guardar en tu PC el texto de las páginas de la wiki ({filtro})")
    log.info(f"  {len(elegidas)} páginas elegidas · {ya} ya guardadas · {len(repetidas)} ya están en tus "
             f"archivos · {len(pendientes)} por descargar")
    resultado = {"elegidas": len(elegidas), "ya_guardadas": ya, "en_tus_archivos": len(repetidas),
                 "guardadas": 0, "errores": [], "carpeta": str(carpeta)}
    if not pendientes:
        log.info("  No hay nada nuevo que descargar.")
        actualizar_informe(cfg, indice)
        return resultado

    descargador = Descargador(cfg, log)
    log.info(f"  Espera {descargador.pausa:g} s entre páginas: unos "
             f"{formato_duracion(len(pendientes) * max(descargador.pausa, 0.5))} en total.")
    log.info("  Puedes cerrar la ventana o pulsar Ctrl+C cuando quieras: al volver, sigue donde iba.")
    progreso = Progreso(len(pendientes), log, unidad="páginas")
    try:
        for d in pendientes:
            html = descargador.obtener(d["url"], cache=False)
            if html is not None and NO_EXISTE.search(html):
                log.warning(f"  La wiki dice que no existe: {d['url']}")
                html = None
            if html is None:
                resultado["errores"].append(d["pagina"])
            else:
                escribir_texto(ruta_local(cfg, d), con_direccion(html, d["url"]))
                resultado["guardadas"] += 1
            progreso.avanzar(d.get("titulo") or d["pagina"])
    finally:
        actualizar_informe(cfg, indice)  # también si se corta: el informe refleja lo guardado

    errores = resultado["errores"]
    log.info("")
    log.info(f"Listo: {resultado['guardadas']} páginas nuevas en {carpeta} (en {progreso.duracion()}).")
    if errores:
        log.warning(f"  {len(errores)} no se pudieron descargar; se reintentan la próxima vez: "
                    f"{', '.join(errores[:8])}{'…' if len(errores) > 8 else ''}")
    log.info("  Siguiente paso: opción 5 del menú (procesar, traducir y exportar) o «iniciar.bat todo».")
    return resultado
