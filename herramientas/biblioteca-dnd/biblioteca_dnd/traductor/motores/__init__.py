"""Registro de motores de traducción. Para añadir otro: crea una clase hija de Motor y agrégala aquí."""
from __future__ import annotations

import logging

from .argos import MotorArgos
from .base import Motor, MotorNoDisponible
from .diccionario import MotorDiccionario
from .libretranslate import MotorLibreTranslate
from .ollama import MotorOllama

MOTORES = {
    "argos": "Argos Translate (sin conexión, gratis; recomendado)",
    "ollama": "Ollama con un modelo local (mejor calidad, necesita una buena tarjeta gráfica)",
    "libretranslate": "Servidor LibreTranslate local",
    "diccionario": "Solo el diccionario (prueba sin traductor)",
}


def crear_motor(nombre: str, cfg, log: logging.Logger) -> Motor:
    opciones = cfg["motores"].get(nombre)
    if opciones is None:
        raise MotorNoDisponible(f"No conozco el motor «{nombre}». Opciones: {', '.join(MOTORES)}.")
    general = cfg["general"]
    if nombre == "argos":
        return MotorArgos(opciones, general, log, cfg.ruta("modelos"))
    if nombre == "ollama":
        return MotorOllama(opciones, general, log)
    if nombre == "libretranslate":
        return MotorLibreTranslate(opciones, general, log)
    if nombre == "diccionario":
        return MotorDiccionario(opciones, general, log)
    raise MotorNoDisponible(f"El motor «{nombre}» no está implementado.")


__all__ = ["Motor", "MotorNoDisponible", "MOTORES", "crear_motor"]
