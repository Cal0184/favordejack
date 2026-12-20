"""Motor «diccionario»: no traduce frases, solo aplica el diccionario y las reglas de cifras.

Sirve para probar la herramienta sin instalar nada y para revisar el diccionario: el resultado
queda en inglés salvo los términos conocidos.
"""
from __future__ import annotations

from .base import Motor


class MotorDiccionario(Motor):
    nombre = "diccionario"
    traduce = False

    def traducir(self, textos, glosario=None):
        return list(textos)
