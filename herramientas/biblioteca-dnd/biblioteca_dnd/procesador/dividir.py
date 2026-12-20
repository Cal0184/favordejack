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
    grupo: str = ""      # encabezado superior («Capítulo 2: Objetos») → subcategoría


NEGRITA_ENCABEZADO = re.compile(r"(?m)^(#{1,6})[ \t]+(?:\*\*|__)(.+?)(?:\*\*|__)[ \t]*$")


def limpiar_encabezados(md: str) -> str:
    """«## **Título**» (típico de los PDF) → «## Título»."""
    return NEGRITA_ENCABEZADO.sub(r"\1 \2", md)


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


def titulos_nivel_1(md: str) -> list[str]:
    """Textos de los encabezados «# …» (fuera de los bloques de código)."""
    salida, en_codigo = [], False
    for l in md.split("\n"):
        if l.startswith("```"):
            en_codigo = not en_codigo
        m = None if en_codigo else ENCABEZADO.match(l)
        if m and len(m.group(1)) == 1:
            salida.append(m.group(2))
    return salida


def bajar_encabezados(md: str) -> str:
    """«# Sección» → «## Sección» (y así todos, hasta «######»): deja el «#» libre para el título."""
    salida, en_codigo = [], False
    for l in md.split("\n"):
        if l.startswith("```"):
            en_codigo = not en_codigo
        m = None if en_codigo else ENCABEZADO.match(l)
        if m:
            l = "#" * min(len(m.group(1)) + 1, 6) + " " + m.group(2)
        salida.append(l)
    return "\n".join(salida)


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
    """nivel 0 = todo el documento es una entrada; 1-6 = una entrada por encabezado de ese nivel o
    superior. Los encabezados sin texto propio («Capítulo 2») no son entradas: pasan a ser el grupo
    (subcategoría) de las que siguen."""
    md = limpiar_encabezados(md)
    if nivel <= 0:
        texto, pagina = quitar_marcas(md)
        return [Parte(titulo_doc, texto, pagina)]
    partes: list[Parte] = []
    titulo, nivel_actual, lineas, pagina_actual, pagina_parte = None, 0, [], "", ""
    grupos: list[tuple[int, str]] = []   # (nivel, título) de los encabezados abiertos
    en_codigo = False

    def grupo_de(n: int) -> str:
        anteriores = [t for nv, t in grupos if nv < n]
        return anteriores[-1] if anteriores else ""

    def cerrar():
        texto = "\n".join(_renivelar(lineas)).strip()
        if not texto:
            return
        if titulo is None:
            if len(re.sub(r"\W", "", texto)) < 200:
                return  # una portada o un índice cortos no merecen entrada propia
            partes.append(Parte(f"{titulo_doc} (introducción)", texto + "\n", pagina_parte))
            return
        cuerpo = "\n".join(l for l in lineas[1:] if not MARCA.match(l))
        if not tiene_letras(cuerpo):
            return  # solo el encabezado: queda como grupo de las siguientes
        partes.append(Parte(titulo, texto + "\n", pagina_parte, grupo_de(nivel_actual)))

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
            nivel_actual = len(m.group(1))
            while grupos and grupos[-1][0] >= nivel_actual:
                grupos.pop()
            grupos.append((nivel_actual, titulo))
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
