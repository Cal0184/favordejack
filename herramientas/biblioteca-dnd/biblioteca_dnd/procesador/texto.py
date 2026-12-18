"""TXT → Markdown y normalización de archivos Markdown."""
from __future__ import annotations

import re

from ..util import separar_front_matter
from .html_md import Documento

VINETA = re.compile(r"^\s*[•●▪◦\-–*]\s+")
NUMERO = re.compile(r"^\s*(\d{1,3})[.)]\s+")


def _es_titulo(bloque: list[str], siguiente: list[str] | None) -> int:
    """Nivel de encabezado (1-3) si el bloque parece un título, si no 0."""
    if len(bloque) != 1:
        if len(bloque) == 2 and re.fullmatch(r"=+", bloque[1].strip()):
            return 1
        if len(bloque) == 2 and re.fullmatch(r"-+", bloque[1].strip()):
            return 2
        return 0
    linea = bloque[0].strip()
    if not linea or len(linea) > 80 or linea.endswith((".", ",", ";", ":")) or VINETA.match(linea):
        return 0
    letras = [c for c in linea if c.isalpha()]
    if len(letras) < 3:
        return 0
    if all(c.isupper() for c in letras):
        return 2
    palabras = linea.split()
    if len(palabras) <= 8 and sum(1 for p in palabras if p[0].isupper()) >= max(1, len(palabras) - 2) and siguiente:
        if sum(len(l) for l in siguiente) > len(linea) * 2:
            return 3
    return 0


def _tabla(bloque: list[str]) -> str | None:
    if len(bloque) < 2 or not all("\t" in l for l in bloque):
        return None
    filas = [[c.strip() for c in l.split("\t")] for l in bloque]
    n = max(len(f) for f in filas)
    if n < 2:
        return None
    filas = [f + [""] * (n - len(f)) for f in filas]
    lineas = ["| " + " | ".join(filas[0]) + " |", "| " + " | ".join(["---"] * n) + " |"]
    lineas += ["| " + " | ".join(f) + " |" for f in filas[1:]]
    return "\n".join(lineas)


def texto_a_markdown(texto: str) -> str:
    texto = texto.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    bloques: list[list[str]] = []
    actual: list[str] = []
    for linea in texto.split("\n"):
        if linea.strip():
            actual.append(linea.rstrip())
        elif actual:
            bloques.append(actual)
            actual = []
    if actual:
        bloques.append(actual)

    salida = []
    for i, bloque in enumerate(bloques):
        siguiente = bloques[i + 1] if i + 1 < len(bloques) else None
        if bloque[0].lstrip().startswith(("#", "|", "```", ">")):
            salida.append("\n".join(bloque))
            continue
        tabla = _tabla(bloque)
        if tabla:
            salida.append(tabla)
            continue
        nivel = _es_titulo(bloque, siguiente)
        if nivel:
            titulo = bloque[0].strip()
            if titulo.isupper():
                titulo = titulo.capitalize()
            salida.append("#" * nivel + " " + titulo)
            continue
        if all(VINETA.match(l) or NUMERO.match(l) for l in bloque if l.strip()) or VINETA.match(bloque[0]) or NUMERO.match(bloque[0]):
            lineas = []
            for l in bloque:
                if VINETA.match(l):
                    lineas.append("- " + VINETA.sub("", l).strip())
                elif NUMERO.match(l):
                    lineas.append(NUMERO.sub(lambda m: f"{m.group(1)}. ", l).strip())
                elif lineas:
                    lineas[-1] += " " + l.strip()
            salida.append("\n".join(lineas))
            continue
        # Párrafo: las líneas cortadas a mano se unen (respetando palabras partidas con guion).
        parrafo = ""
        for l in bloque:
            l = l.strip()
            if parrafo.endswith("-") and l[:1].islower():
                parrafo = parrafo[:-1] + l
            else:
                parrafo = (parrafo + " " + l).strip()
        salida.append(parrafo)
    return "\n\n".join(salida).strip() + "\n"


def convertir_txt(texto: str, nombre: str) -> Documento:
    """Si el texto empieza con un título, ese es el título de la entrada (como «#»);
    si no, el nombre del archivo («notas-del-dm» → «Notas del dm»)."""
    md = texto_a_markdown(texto)
    m = re.match(r"^#{1,6}\s+(.+)$", md, re.M)
    if m and m.start() == 0:
        titulo = m.group(1).strip()
        md = "# " + titulo + md[m.end():]
    else:
        titulo = re.sub(r"[-_]+", " ", nombre).strip()
        titulo = titulo[:1].upper() + titulo[1:]
    return Documento(titulo=titulo, markdown=md)


def convertir_md(texto: str, nombre: str) -> Documento:
    meta, cuerpo = separar_front_matter(texto)
    cuerpo = cuerpo.replace("\r\n", "\n").replace("\r", "\n")
    titulo = str(meta.get("titulo") or meta.get("title") or "")
    if not titulo:
        m = re.search(r"^#\s+(.+?)\s*#*$", cuerpo, re.M)
        titulo = m.group(1).strip() if m else nombre
    fuente = str(meta.get("fuente") or meta.get("source") or "")
    if not fuente:
        m = re.search(r"^\**\s*(?:Source|Fuente)\s*:?\**\s*:?\s*(.+)$", cuerpo[:2000], re.M | re.I)
        if m:
            fuente = re.sub(r"[*_\[\]]|\(http[^)]*\)", "", m.group(1)).strip()
    url = str(meta.get("url") or meta.get("source_url") or "")
    etiquetas = meta.get("etiquetas") or meta.get("tags") or []
    if isinstance(etiquetas, str):
        etiquetas = [t.strip() for t in etiquetas.split(",") if t.strip()]
    return Documento(titulo=titulo, markdown=cuerpo.strip() + "\n", url=url, fuente=fuente,
                     etiquetas=list(etiquetas), meta=meta)
