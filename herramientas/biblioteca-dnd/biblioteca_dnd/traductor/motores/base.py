"""Interfaz común de los motores de traducción."""
from __future__ import annotations

import logging


class MotorNoDisponible(Exception):
    """El motor no se puede usar (falta instalar algo, el programa no está abierto…)."""


class Motor:
    nombre = "base"
    # True en los modelos de lenguaje: entienden instrucciones y pares de marcadores en la frase.
    es_llm = False
    # True durante una segunda oportunidad: los motores que pueden variar su salida (Ollama) lo hacen.
    variar = False
    # False en el motor «diccionario»: devuelve el inglés a propósito (no es un fallo).
    traduce = True

    def __init__(self, cfg_motor: dict, general: dict, log: logging.Logger):
        self.cfg = cfg_motor
        self.origen = general.get("idioma_origen", "en")
        self.destino = general.get("idioma_destino", "es")
        self.log = log

    def preparar(self) -> None:
        """Comprueba que el motor funciona y carga lo necesario. Lanza MotorNoDisponible."""

    def firma(self) -> str:
        """Identifica motor + modelo (la memoria de traducción guarda por firma)."""
        return self.nombre

    def traducir(self, textos: list[str], glosario: list[list[tuple[str, str]]] | None = None) -> list[str]:
        """Traduce una lista de textos. `glosario[i]` = pares (inglés, español) útiles para textos[i]."""
        raise NotImplementedError

    def cerrar(self) -> None:
        pass
