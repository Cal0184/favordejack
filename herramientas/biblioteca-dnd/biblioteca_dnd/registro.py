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
    """Muestra «[12/340] texto · 420 palabras/min · quedan ~3 h 10 min (hacia las 21:40)» sin llenar
    la pantalla. Con «pesos» (p. ej. palabras de cada entrada) la velocidad y el tiempo restante se
    calculan por peso y no por número de elementos: una entrada larga no engaña a la estimación."""

    def __init__(self, total: int, log: logging.Logger, cada_segundos: float = 2.0,
                 pesos: list[float] | None = None, unidad: str = ""):
        self.total = max(total, 0)
        self.log = log
        self.inicio = time.monotonic()
        self.ultimo = 0.0
        self.cada = cada_segundos
        self.hechos = 0
        self.pesos = list(pesos) if pesos and len(pesos) == self.total else None
        self.peso_total = sum(self.pesos) if self.pesos else 0.0
        self.peso_hecho = 0.0
        self.unidad = unidad

    def avanzar(self, texto: str = "", forzar: bool = False) -> None:
        if self.pesos and self.hechos < len(self.pesos):
            self.peso_hecho += self.pesos[self.hechos]
        self.hechos += 1
        ahora = time.monotonic()
        if not forzar and ahora - self.ultimo < self.cada and self.hechos < self.total:
            return
        self.ultimo = ahora
        self.log.info(f"  [{self.hechos}/{self.total}] {texto}{self.detalle(ahora - self.inicio)}")

    def detalle(self, transcurrido: float) -> str:
        """« · 420 palabras/min · quedan ~3 h 10 min (hacia las 21:40)»."""
        if transcurrido <= 0 or not 0 < self.hechos:
            return ""
        partes = []
        if self.pesos and self.peso_hecho > 0:
            por_minuto = self.peso_hecho / transcurrido * 60
            partes.append(f"{_numero(por_minuto)} {self.unidad or 'u.'}/min")
            restante = (self.peso_total - self.peso_hecho) / (self.peso_hecho / transcurrido)
        else:
            por_minuto = self.hechos / transcurrido * 60
            if por_minuto < 1:
                partes.append(f"{transcurrido / self.hechos:.0f} s cada una")
            else:
                partes.append(f"{_numero(por_minuto)} {self.unidad}/min" if self.unidad else f"{_numero(por_minuto)}/min")
            restante = transcurrido / self.hechos * (self.total - self.hechos)
        if self.hechos < self.total:
            partes.append(f"quedan ~{formato_duracion(restante)} ({hora_de_fin(restante)})")
        return " · " + " · ".join(partes)

    def duracion(self) -> str:
        return formato_duracion(time.monotonic() - self.inicio)

    def velocidad_media(self) -> str:
        transcurrido = time.monotonic() - self.inicio
        if not self.pesos or transcurrido <= 0 or not self.peso_hecho:
            return ""
        return f"{_numero(self.peso_hecho / transcurrido * 60)} {self.unidad or 'u.'}/min"


def _numero(n: float) -> str:
    """1234.5 → «1.234» · 3.25 → «3,2»."""
    if round(n, 1) >= 100:
        return f"{n:,.0f}".replace(",", ".")
    return f"{n:.1f}".replace(".", ",")


def hora_de_fin(segundos: float) -> str:
    """«hacia las 21:40» o, si es otro día, «hacia el 21/12 a las 14:30» (hora de este PC)."""
    fin = time.localtime(time.time() + max(0.0, segundos))
    if time.strftime("%Y%m%d", fin) == time.strftime("%Y%m%d"):
        return f"hacia las {time.strftime('%H:%M', fin)}"
    return f"hacia el {time.strftime('%d/%m', fin)} a las {time.strftime('%H:%M', fin)}"
