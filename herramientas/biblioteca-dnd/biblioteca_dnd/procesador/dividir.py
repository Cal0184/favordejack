"""Divide un documento largo (un capítulo, un libro) en una entrada por encabezado."""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..util import tiene_letras

MARCA = re.compile(r"^<!-- pagina: (\d+) -->\s*$")
ENCABEZADO = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")


@dataclass
class Parte:
    titulo: str
    markdown: str
    pagina: str = ""


def _renivelar(lineas: list[str]) -> list[str]:
    """El primer encabezado pasa a ser «#» y los demás suben lo mismo (mínimo «#»)."""
    niveles = [len(m.group(1)) for l in lineas if (m := ENCABEZADO.match(l))]
    if not niveles:
        return lineas
    resta = min(niveles) - 1
    if resta <= 0:
        return lineas
    salida, en_codigo = [], False
    for l in lineas:
        if l.startswith("```"):
            en_codigo = not en_codigo
        m = None if en_codigo else ENCABEZADO.match(l)
        if m:
            nivel = max(1, len(m.group(1)) - resta)
            l = "#" * nivel + " " + m.group(2)
        salida.append(l)
    return salida


def quitar_marcas(md: str) -> tuple[str, str]:
    """Quita las marcas de página y devuelve (texto, primera página)."""
    primera = ""
    lineas = []
    for l in md.split("\n"):
        m = MARCA.match(l)
        if m:
            primera = primera or m.group(1)
            continue
        lineas.append(l)
    texto = re.sub(r"\n{3,}", "\n\n", "\n".join(lineas)).strip() + "\n"
    return texto, primera


def dividir(md: str, nivel: int, titulo_doc: str) -> list[Parte]:
    if nivel <= 0:
        texto, pagina = quitar_marcas(md)
        return [Parte(titulo_doc, texto, pagina)]
    partes: list[Parte] = []
    titulo, lineas, pagina_actual, pagina_parte = None, [], "", ""
    en_codigo = False

    def cerrar():
        texto = "\n".join(_renivelar(lineas)).strip()
        if not texto:
            return
        if titulo is None:
            if len(re.sub(r"\W", "", texto)) < 200:
                return  # una portada o un índice cortos no merecen entrada propia
            partes.append(Parte(f"{titulo_doc} (introducción)", texto + "\n", pagina_parte))
        else:
            partes.append(Parte(titulo, texto + "\n", pagina_parte))

    for l in md.split("\n"):
        m_pag = MARCA.match(l)
        if m_pag:
            pagina_actual = m_pag.group(1)
            if not lineas:
                pagina_parte = pagina_actual
            continue
        if l.startswith("```"):
            en_codigo = not en_codigo
        m = None if en_codigo else ENCABEZADO.match(l)
        if m and len(m.group(1)) <= nivel and tiene_letras(m.group(2)):
            cerrar()
            titulo = re.sub(r"[*_`]", "", m.group(2)).strip()
            lineas = [l]
            pagina_parte = pagina_actual
            continue
        if not lineas and not l.strip():
            continue
        if not lineas:
            pagina_parte = pagina_actual
        lineas.append(l)
    cerrar()
    if not partes:
        texto, pagina = quitar_marcas(md)
        return [Parte(titulo_doc, texto, pagina)]
    return partes
