"""Comprueba que la traducción conserva todas las cifras del original."""
from __future__ import annotations

import re
from collections import Counter

SEPARADOR_MILES = re.compile(r"(?<=\d)[.,](?=\d{3}\b)")
NUMERO = re.compile(r"\d+")


def cifras(texto: str, ignorar: re.Pattern | None = None) -> Counter:
    if ignorar is not None:
        texto = ignorar.sub(" ", texto)
    texto = SEPARADOR_MILES.sub("", texto)
    return Counter(n.lstrip("0") or "0" for n in NUMERO.findall(texto))


def comparar(original: str, traducido: str, ignorar: re.Pattern | None = None) -> str:
    """Devuelve un aviso si faltan o sobran cifras, o «» si todo cuadra."""
    a = cifras(original, ignorar)
    b = cifras(traducido, ignorar)
    faltan = a - b
    sobran = b - a
    if not faltan and not sobran:
        return ""
    partes = []
    if faltan:
        partes.append("faltan " + ", ".join(sorted(faltan.elements(), key=lambda x: (len(x), x))))
    if sobran:
        partes.append("sobran " + ", ".join(sorted(sobran.elements(), key=lambda x: (len(x), x))))
    return "cifras distintas: " + "; ".join(partes)
