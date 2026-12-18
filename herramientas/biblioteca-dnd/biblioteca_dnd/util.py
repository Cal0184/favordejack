"""Funciones de apoyo: textos, rutas, escritura segura (temporal + rename) y front matter."""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any

# Nombres que Windows no deja usar como archivo (con cualquier extensión).
RESERVADOS_WINDOWS = {
    "con", "prn", "aux", "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}


def slug(texto: str, maximo: int = 80) -> str:
    """Identificador seguro para archivos y URLs: minúsculas, sin tildes, guiones."""
    t = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode()
    t = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")
    t = t[:maximo].strip("-") or "entrada"
    if t in RESERVADOS_WINDOWS:
        t += "-x"
    return t


def ahora_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def sello() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def sha1_texto(texto: str) -> str:
    return hashlib.sha1(texto.encode("utf-8")).hexdigest()


def sha1_archivo(ruta: Path) -> str:
    h = hashlib.sha1()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()


def normalizar_espacios(texto: str) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()


def tiene_letras(texto: str) -> bool:
    return any(c.isalpha() for c in texto or "")


def escribir_texto(ruta: Path, texto: str) -> None:
    """Escritura segura: archivo temporal + reemplazo (nunca queda un archivo a medias)."""
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_name(f".{ruta.name}.{os.getpid()}.tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)
    # En Windows, un antivirus o un editor abierto pueden bloquear el archivo un instante.
    for intento in range(5):
        try:
            os.replace(tmp, ruta)
            return
        except PermissionError:
            if intento == 4:
                tmp.unlink(missing_ok=True)
                raise
            time.sleep(0.3 * (intento + 1))


def escribir_json(ruta: Path, datos: Any, compacto: bool = False) -> None:
    if compacto:
        texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    else:
        texto = json.dumps(datos, ensure_ascii=False, indent=2)
    escribir_texto(ruta, texto + "\n")


def leer_json(ruta: Path, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return defecto


def leer_texto(ruta: Path) -> str:
    """Lee un archivo de texto probando UTF-8 (con o sin BOM) y luego Windows-1252."""
    datos = Path(ruta).read_bytes()
    for codificacion in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return datos.decode(codificacion)
        except UnicodeDecodeError:
            continue
    return datos.decode("utf-8", errors="replace")


# ------------------------------------------------------------------ front matter

def front_matter(meta: dict) -> str:
    """Cabecera YAML compatible: cada valor va en JSON (también es YAML válido)."""
    lineas = ["---"]
    for clave, valor in meta.items():
        if valor is None or valor == "" or valor == [] or valor == {}:
            continue
        lineas.append(f"{clave}: {json.dumps(valor, ensure_ascii=False)}")
    lineas.append("---")
    return "\n".join(lineas) + "\n"


def separar_front_matter(texto: str) -> tuple[dict, str]:
    """Devuelve (metadatos, cuerpo). Acepta nuestro formato y YAML sencillo «clave: valor»."""
    texto = texto.lstrip("\ufeff")
    if not texto.startswith("---"):
        return {}, texto
    m = re.match(r"^---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|$)", texto, flags=re.S)
    if not m:
        return {}, texto
    meta: dict = {}
    for linea in m.group(1).splitlines():
        if not linea.strip() or linea.lstrip().startswith("#") or ":" not in linea:
            continue
        clave, _, valor = linea.partition(":")
        clave, valor = clave.strip(), valor.strip()
        if not clave:
            continue
        try:
            meta[clave] = json.loads(valor)
        except ValueError:
            if valor.startswith("[") and valor.endswith("]"):
                meta[clave] = [v.strip().strip("'\"") for v in valor[1:-1].split(",") if v.strip()]
            else:
                meta[clave] = valor.strip("'\"")
    return meta, texto[m.end():]


def ruta_relativa(ruta: Path, base: Path) -> str:
    try:
        return Path(ruta).resolve().relative_to(Path(base).resolve()).as_posix()
    except ValueError:
        return Path(ruta).as_posix()


def formato_duracion(segundos: float) -> str:
    segundos = int(max(0, segundos))
    h, resto = divmod(segundos, 3600)
    m, s = divmod(resto, 60)
    if h:
        return f"{h} h {m:02d} min"
    if m:
        return f"{m} min {s:02d} s"
    return f"{s} s"
