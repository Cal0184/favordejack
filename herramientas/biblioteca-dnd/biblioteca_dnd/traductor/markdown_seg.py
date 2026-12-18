"""Divide un Markdown en unidades traducibles (títulos, párrafos, elementos de lista, celdas de
tabla, citas) y lo vuelve a armar con las traducciones, sin tocar la estructura."""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..util import tiene_letras

TITULO = re.compile(r"^(\s{0,3}#{1,6}\s+)(.*?)(\s+#+)?\s*$")
LISTA = re.compile(r"^(\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?)(.*)$")
CITA = re.compile(r"^(\s*(?:>\s?)+)(.*)$")
SEPARADOR_TABLA = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$")
REGLA = re.compile(r"^\s*([-*_])(\s*\1){2,}\s*$")
SOLO_IMAGEN = re.compile(r"^\s*!\[[^\]]*\]\([^)]*\)\s*$")
HTML_LINEA = re.compile(r"^\s*(<!--.*-->|</?[a-zA-Z][^>]*>)\s*$")
# Línea que empieza con una etiqueta en negrita («**Range:** 60 feet»): no se une a la anterior.
CAMPO = re.compile(r"^\s*(\*\*|__)\S")


@dataclass
class Unidad:
    texto: str
    tipo: str  # titulo | parrafo | lista | celda | cita


def _celdas(linea: str) -> list[str]:
    return re.split(r"(?<!\\)\|", linea)


def segmentar(md: str) -> tuple[list[list], list[Unidad]]:
    """Devuelve (plantilla, unidades). La plantilla es una lista de líneas; cada línea es una
    lista de piezas: texto literal (str) o el número de una unidad (int)."""
    lineas = md.split("\n")
    plantilla: list[list] = []
    unidades: list[Unidad] = []

    def pieza(texto: str, tipo: str):
        if tiene_letras(texto):
            unidades.append(Unidad(texto, tipo))
            return len(unidades) - 1
        return texto

    i = 0
    while i < len(lineas):
        l = lineas[i]
        if l.lstrip().startswith(("```", "~~~")):
            cierre = l.lstrip()[:3]
            plantilla.append([l])
            i += 1
            while i < len(lineas):
                plantilla.append([lineas[i]])
                if lineas[i].lstrip().startswith(cierre):
                    i += 1
                    break
                i += 1
            continue
        if not l.strip() or REGLA.match(l) or SOLO_IMAGEN.match(l) or HTML_LINEA.match(l):
            plantilla.append([l])
            i += 1
            continue
        m = TITULO.match(l)
        if m:
            plantilla.append([m.group(1), pieza(m.group(2), "titulo"), m.group(3) or ""])
            i += 1
            continue
        if l.lstrip().startswith("|"):
            if SEPARADOR_TABLA.match(l):
                plantilla.append([l])
            else:
                piezas: list = []
                for k, celda in enumerate(_celdas(l)):
                    if k:
                        piezas.append("|")
                    contenido = celda.strip()
                    if contenido:
                        antes = celda[: len(celda) - len(celda.lstrip())]
                        despues = celda[len(celda.rstrip()):]
                        piezas += [antes, pieza(contenido, "celda"), despues]
                    else:
                        piezas.append(celda)
                plantilla.append(piezas)
            i += 1
            continue
        m = LISTA.match(l)
        if m:
            plantilla.append([m.group(1), pieza(m.group(2), "lista")])
            i += 1
            continue
        m = CITA.match(l)
        if m:
            plantilla.append([m.group(1), pieza(m.group(2), "cita")])
            i += 1
            continue
        # Párrafo: se juntan las líneas seguidas (salvo un salto forzado con dos espacios o «\»).
        partes = [l.strip()]
        while (i + 1 < len(lineas) and lineas[i + 1].strip() and not _especial(lineas[i + 1])
               and not lineas[i].endswith(("  ", "\\")) and not CAMPO.match(lineas[i + 1])):
            i += 1
            partes.append(lineas[i].strip())
        plantilla.append([pieza(" ".join(partes), "parrafo")])
        i += 1
    return plantilla, unidades


def _especial(l: str) -> bool:
    return bool(TITULO.match(l) or LISTA.match(l) or CITA.match(l) or l.lstrip().startswith(("|", "```", "~~~"))
                or REGLA.match(l) or HTML_LINEA.match(l))


def reensamblar(plantilla: list[list], traducciones: list[str]) -> str:
    salida = []
    for piezas in plantilla:
        salida.append("".join(traducciones[p] if isinstance(p, int) else p for p in piezas))
    return "\n".join(salida)
