"""PDF → Markdown.

Usa PyMuPDF (pymupdf4llm), que reconoce columnas, encabezados por tamaño de letra, listas y
tablas, y quita los encabezados y pies de página repetidos. Si no está instalado, usa pypdf
(solo texto) y quita a mano las líneas que se repiten en casi todas las páginas.
Cada página deja una marca «<!-- pagina: N -->» para saber en qué página empieza cada entrada.
"""
from __future__ import annotations

import logging
import re
from collections import Counter
from pathlib import Path

from .html_md import Documento
from .texto import texto_a_markdown

MARCA_PAGINA = "<!-- pagina: {} -->"


def convertir_pdf(ruta: Path, cfg_procesar: dict, log: logging.Logger) -> Documento:
    try:
        return _con_pymupdf(ruta, cfg_procesar, log)
    except ImportError:
        log.debug("PyMuPDF no está instalado; se usa pypdf (solo texto).")
    try:
        return _con_pypdf(ruta, log)
    except ImportError:
        raise RuntimeError("Para leer PDF instala el soporte de PDF: vuelve a ejecutar instalar.bat "
                           "y responde «S» a la pregunta del PDF.") from None


def _titulo_pdf(meta: dict | None, ruta: Path) -> str:
    titulo = ((meta or {}).get("title") or "").strip()
    if titulo and not re.match(r"^(untitled|microsoft word|documento\d*|\W*)$", titulo, re.I):
        return titulo
    return ruta.stem.replace("_", " ").strip()


def _con_pymupdf(ruta: Path, cfg: dict, log: logging.Logger) -> Documento:
    import pymupdf  # noqa: F401  (el import falla antes si no está)
    import pymupdf4llm

    quitar = bool(cfg.get("pdf_quitar_encabezados", True))
    doc = pymupdf.open(str(ruta))
    try:
        titulo = _titulo_pdf(doc.metadata, ruta)
        opciones = dict(page_chunks=True, header=not quitar, footer=not quitar,
                        use_ocr=bool(cfg.get("pdf_ocr", False)), show_progress=False)
        try:
            trozos = pymupdf4llm.to_markdown(doc, **opciones)
        except TypeError:
            # Versiones antiguas de pymupdf4llm no tienen header/footer/use_ocr.
            trozos = pymupdf4llm.to_markdown(doc, page_chunks=True)
    finally:
        doc.close()
    partes = []
    for i, trozo in enumerate(trozos if isinstance(trozos, list) else [{"text": trozos}], 1):
        meta = trozo.get("metadata") or {}
        numero = meta.get("page") or meta.get("page_number") or i
        texto = (trozo.get("text") or "").strip()
        texto = re.sub(r"(?m)^\s*-{3,}\s*$\n?(?=\s*$)", "", texto)
        partes.append(MARCA_PAGINA.format(numero) + "\n\n" + texto)
    md = "\n\n".join(partes)
    md = _limpiar_md_pdf(md)
    log.debug(f"PDF {ruta.name}: {len(partes)} páginas con PyMuPDF")
    return Documento(titulo=titulo, markdown=md)


def _con_pypdf(ruta: Path, log: logging.Logger) -> Documento:
    from pypdf import PdfReader

    lector = PdfReader(str(ruta))
    paginas = [(p.extract_text() or "") for p in lector.pages]
    repetidas = _lineas_repetidas(paginas)
    partes = []
    for i, texto in enumerate(paginas, 1):
        lineas = [l for l in texto.splitlines() if _normalizar_linea(l) not in repetidas]
        partes.append(MARCA_PAGINA.format(i) + "\n\n" + texto_a_markdown("\n".join(lineas)))
    titulo = _titulo_pdf({"title": (lector.metadata or {}).get("/Title", "")} if lector.metadata else None, ruta)
    log.debug(f"PDF {ruta.name}: {len(paginas)} páginas con pypdf")
    return Documento(titulo=titulo, markdown=_limpiar_md_pdf("\n\n".join(partes)))


def _normalizar_linea(linea: str) -> str:
    return re.sub(r"\d+", "#", linea.strip().lower())


def _lineas_repetidas(paginas: list[str]) -> set[str]:
    """Encabezados y pies: líneas (con números normalizados) presentes en ≥ 30 % de las páginas."""
    if len(paginas) < 4:
        return set()
    cuenta = Counter()
    for texto in paginas:
        lineas = [l for l in texto.splitlines() if l.strip()]
        candidatas = {_normalizar_linea(l) for l in lineas[:3] + lineas[-3:]}
        cuenta.update(candidatas)
    umbral = max(3, int(len(paginas) * 0.3))
    return {l for l, n in cuenta.items() if n >= umbral and len(l) < 120}


def _limpiar_md_pdf(md: str) -> str:
    md = md.replace("\u00ad", "")                      # guiones blandos
    md = re.sub(r"(\w)-\n(\w)", r"\1\2", md)           # palabras cortadas al final de línea
    md = re.sub(r"[ \t]+\n", "\n", md)
    md = re.sub(r"\n{3,}", "\n\n", md)
    return md.strip() + "\n"
