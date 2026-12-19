"""Registro de progreso y errores: consola (breve) + archivo en «registros/» (detallado)."""
from __future__ import annotations

import logging
import sys
import time
from pathlib import Path

from .util import formato_duracion, sello


def preparar_consola() -> None:
    """Windows: fuerza UTF-8 para que se vean bien las tildes y la «ñ»."""
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass


def crear_registro(carpeta: Path, fase: str, detallado: bool = False) -> logging.Logger:
    carpeta.mkdir(parents=True, exist_ok=True)
    log = logging.getLogger(f"biblioteca.{fase}.{sello()}")
    log.setLevel(logging.DEBUG)
    log.propagate = False

    consola = logging.StreamHandler(sys.stdout)
    consola.setLevel(logging.DEBUG if detallado else logging.INFO)
    consola.setFormatter(logging.Formatter("%(message)s"))
    log.addHandler(consola)

    archivo = carpeta / f"{fase}-{sello()}.log"
    manejador = logging.FileHandler(archivo, encoding="utf-8")
    manejador.setLevel(logging.DEBUG)
    manejador.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(message)s", "%Y-%m-%d %H:%M:%S"))
    log.addHandler(manejador)
    log.archivo = archivo  # type: ignore[attr-defined]
    return log


def cerrar_registro(log: logging.Logger) -> None:
    for h in list(log.handlers):
        h.close()
        log.removeHandler(h)


class Progreso:
    """Muestra «[12/340] texto · quedan ~18 min» sin llenar la pantalla."""

    def __init__(self, total: int, log: logging.Logger, cada_segundos: float = 2.0):
        self.total = max(total, 0)
        self.log = log
        self.inicio = time.monotonic()
        self.ultimo = 0.0
        self.cada = cada_segundos
        self.hechos = 0

    def avanzar(self, texto: str = "", forzar: bool = False) -> None:
        self.hechos += 1
        ahora = time.monotonic()
        if not forzar and ahora - self.ultimo < self.cada and self.hechos < self.total:
            return
        self.ultimo = ahora
        transcurrido = ahora - self.inicio
        resto = ""
        if 0 < self.hechos < self.total:
            restante = transcurrido / self.hechos * (self.total - self.hechos)
            resto = f" · quedan ~{formato_duracion(restante)}"
        self.log.info(f"  [{self.hechos}/{self.total}] {texto}{resto}")

    def duracion(self) -> str:
        return formato_duracion(time.monotonic() - self.inicio)
