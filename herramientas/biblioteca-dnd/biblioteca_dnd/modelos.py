"""Modelos de traducción de Argos Translate: listar, descargar e instalar.

Los paquetes .argosmodel son gratuitos (licencia libre) y se publican en el índice oficial
https://github.com/argosopentech/argospm-index. Se guardan en la carpeta «modelos» de la
herramienta y se descomprimen ahí; no hace falta instalar el programa Argos Translate.
"""
from __future__ import annotations

import json
import logging
import re
import shutil
import time
import zipfile
from pathlib import Path

from .traductor.motores.argos import buscar_paquete, extraer_paquete
from .util import formato_duracion


def _version(texto: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", str(texto))) or (0,)


def indice_paquetes(url: str, tiempo_espera: int = 30) -> list[dict]:
    import requests

    r = requests.get(url, timeout=tiempo_espera, headers={"User-Agent": "BibliotecaDnD/1.0"})
    r.raise_for_status()
    datos = r.json()
    return datos if isinstance(datos, list) else datos.get("packages", [])


def elegir_paquete(paquetes: list[dict], origen: str, destino: str) -> dict | None:
    candidatos = [p for p in paquetes if p.get("from_code") == origen and p.get("to_code") == destino
                  and p.get("type", "translate") == "translate"
                  and any(str(l).startswith("http") for l in p.get("links", []))]
    if not candidatos:
        return None
    return max(candidatos, key=lambda p: _version(p.get("package_version", "0")))


def descargar(url: str, destino: Path, log: logging.Logger, tiempo_espera: int = 60) -> Path:
    """Descarga con barra de progreso a «destino» (primero a .part, después se renombra)."""
    import requests

    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".part")
    inicio = time.monotonic()
    with requests.get(url, stream=True, timeout=tiempo_espera, headers={"User-Agent": "BibliotecaDnD/1.0"}) as r:
        r.raise_for_status()
        total = int(r.headers.get("Content-Length") or 0)
        hecho, ultimo = 0, 0.0
        with open(parcial, "wb") as f:
            for bloque in r.iter_content(chunk_size=1 << 16):
                if not bloque:
                    continue
                f.write(bloque)
                hecho += len(bloque)
                ahora = time.monotonic()
                if ahora - ultimo >= 2 or (total and hecho >= total):
                    ultimo = ahora
                    mb = hecho / 1_048_576
                    if total:
                        log.info(f"  {mb:6.1f} de {total / 1_048_576:.1f} MB ({hecho * 100 // total} %)")
                    else:
                        log.info(f"  {mb:6.1f} MB")
    if not zipfile.is_zipfile(parcial):
        parcial.unlink(missing_ok=True)
        raise RuntimeError("Lo descargado no es un paquete válido (no es un ZIP). Prueba de nuevo más tarde.")
    parcial.replace(destino)
    log.info(f"  Descargado en {formato_duracion(time.monotonic() - inicio)}: {destino.name}")
    return destino


def instalar(cfg, log: logging.Logger, origen: str | None = None, destino: str | None = None) -> Path:
    origen = origen or cfg["general"]["idioma_origen"]
    destino = destino or cfg["general"]["idioma_destino"]
    modelos = cfg.carpeta("modelos")
    ya = buscar_paquete(modelos, origen, destino)
    url_indice = cfg["motores"]["argos"]["indice_url"]
    log.info(f"Buscando el modelo {origen}→{destino} en el índice de Argos…")
    try:
        paquete = elegir_paquete(indice_paquetes(url_indice), origen, destino)
    except Exception as e:
        if ya:
            log.info(f"No pude consultar el índice ({e}); sigo con el modelo ya instalado: {ya}")
            return ya
        raise RuntimeError(f"No pude descargar el índice de modelos de Argos: {e}") from e
    if paquete is None:
        raise RuntimeError(f"El índice de Argos no tiene un modelo {origen}→{destino}.")
    version = str(paquete.get("package_version", ""))
    if ya:
        meta = json.loads((ya / "metadata.json").read_text(encoding="utf-8"))
        if _version(meta.get("package_version", "0")) >= _version(version):
            log.info(f"Ya está instalado (versión {meta.get('package_version')}): {ya}")
            return ya
    enlace = next(l for l in paquete["links"] if str(l).startswith("http"))
    nombre = enlace.rsplit("/", 1)[-1] or f"translate-{origen}_{destino}.argosmodel"
    log.info(f"Descargando {nombre} (versión {version}; puede tardar unos minutos)…")
    archivo = descargar(enlace, modelos / nombre, log)
    carpeta = extraer_paquete(archivo, modelos)
    log.info(f"Modelo instalado en {carpeta}")
    return carpeta


def instalar_desde_archivo(cfg, log: logging.Logger, ruta: str | Path) -> Path:
    ruta = Path(ruta).expanduser()
    if not ruta.exists():
        raise RuntimeError(f"No existe el archivo {ruta}.")
    if not zipfile.is_zipfile(ruta):
        raise RuntimeError(f"{ruta.name} no es un paquete .argosmodel válido.")
    modelos = cfg.carpeta("modelos")
    copia = modelos / (ruta.stem + ".argosmodel")
    if ruta.resolve() != copia.resolve():
        shutil.copyfile(ruta, copia)
    carpeta = extraer_paquete(copia, modelos)
    meta = json.loads((carpeta / "metadata.json").read_text(encoding="utf-8"))
    log.info(f"Modelo {meta.get('from_code')}→{meta.get('to_code')} (versión {meta.get('package_version')}) "
             f"instalado en {carpeta}")
    return carpeta


def instalados(cfg) -> list[dict]:
    modelos = cfg.ruta("modelos")
    salida = []
    if modelos.exists():
        for meta in sorted(modelos.rglob("metadata.json")):
            try:
                datos = json.loads(meta.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            salida.append({"de": datos.get("from_code"), "a": datos.get("to_code"),
                           "version": datos.get("package_version"), "carpeta": str(meta.parent)})
    return salida
