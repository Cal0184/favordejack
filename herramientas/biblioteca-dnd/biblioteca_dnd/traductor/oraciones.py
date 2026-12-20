"""División de un párrafo inglés en oraciones (la usan Argos y el rescate de frases del traductor)."""
from __future__ import annotations

import re

ABREVIATURAS = {
    "e.g", "i.e", "etc", "vs", "mr", "mrs", "ms", "dr", "st", "ft", "lb", "lbs", "oz", "pg", "pp", "no", "vol",
    "ch", "fig", "approx", "sq", "cu", "gal", "in", "yd", "mi", "p", "cf", "al", "jr", "sr", "lt", "gen", "capt",
}


def dividir_oraciones(texto: str) -> list[str]:
    """Divide un párrafo inglés en oraciones (sin cortar «30 ft. away» ni «e.g. a dagger»)."""
    oraciones, inicio = [], 0
    # Tras el punto puede haber comillas, paréntesis o un marcador del traductor («italic.[2] Next»).
    cierre = r"(?:[\"'”’)\]]|\[\d{1,3}\]|⟦\d{1,3}⟧)*"
    for m in re.finditer(r"[.!?]+" + cierre + r"\s+(?=[\"“'(\[¿¡]?[A-Z0-9⟦\[])", texto):
        fragmento = texto[inicio:m.end()]
        palabra = re.search(r"([A-Za-z.]+)[.!?]+" + cierre + r"\s+$", fragmento)
        if palabra:
            p = palabra.group(1).lower().rstrip(".")
            if p in ABREVIATURAS or (len(p) == 1 and p.isalpha()):
                continue
        oraciones.append(fragmento.strip())
        inicio = m.end()
    resto = texto[inicio:].strip()
    if resto:
        oraciones.append(resto)
    return oraciones or [texto]
