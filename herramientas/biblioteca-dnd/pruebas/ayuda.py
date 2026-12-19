"""Utilidades comunes de las pruebas: un entorno temporal con su config.toml y un registro mudo."""
from __future__ import annotations

import logging
import shutil
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DATOS = Path(__file__).resolve().parent / "datos"
if str(RAIZ) not in sys.path:
    sys.path.insert(0, str(RAIZ))

from biblioteca_dnd.config import cargar  # noqa: E402


def entorno(extra_toml: str = "", con_entrada: bool = True):
    """Carpeta temporal con config.toml (usa el diccionario real) y, si se pide, la entrada de prueba."""
    tmp = Path(tempfile.mkdtemp(prefix="bibdnd-"))
    diccionario = (RAIZ / "diccionario").as_posix()
    (tmp / "config.toml").write_text(f'[carpetas]\ndiccionario = "{diccionario}"\n{extra_toml}\n', encoding="utf-8")
    if con_entrada:
        shutil.copytree(DATOS / "entrada", tmp / "entrada")
    return tmp, cargar(tmp / "config.toml")


def registro(nombre: str = "prueba") -> logging.Logger:
    log = logging.getLogger(f"biblioteca.pruebas.{nombre}")
    log.handlers.clear()
    log.addHandler(logging.NullHandler())
    log.propagate = False
    log.archivo = Path(tempfile.gettempdir()) / "biblioteca-pruebas.log"  # type: ignore[attr-defined]
    return log


def borrar(tmp: Path) -> None:
    shutil.rmtree(tmp, ignore_errors=True)
