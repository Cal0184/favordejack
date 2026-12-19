"""Motor «argos»: modelos de Argos Translate (gratuitos, sin conexión) con CTranslate2.

Usa directamente CTranslate2 + SentencePiece (unos 40 MB) en vez del paquete completo
argostranslate (que arrastra PyTorch, más de 1 GB). Lee los paquetes .argosmodel oficiales:
  * de la carpeta «modelos» de esta herramienta (los instala «iniciar.bat modelos instalar»), o
  * de la carpeta de Argos Translate si ya lo tenías instalado (%USERPROFILE%\\.local\\share\\argos-translate\\packages).
Si un paquete usa BPE en vez de SentencePiece y tienes argostranslate instalado, se usa ese.
"""
from __future__ import annotations

import json
import os
import re
import zipfile
from pathlib import Path

from .base import Motor, MotorNoDisponible

ABREVIATURAS = {
    "e.g", "i.e", "etc", "vs", "mr", "mrs", "ms", "dr", "st", "ft", "lb", "lbs", "oz", "pg", "pp", "no", "vol",
    "ch", "fig", "approx", "sq", "cu", "gal", "in", "yd", "mi", "p", "cf", "al", "jr", "sr", "lt", "gen", "capt",
}


def dividir_oraciones(texto: str) -> list[str]:
    """Divide un párrafo inglés en oraciones (sin cortar «30 ft. away» ni «e.g. a dagger»)."""
    oraciones, inicio = [], 0
    for m in re.finditer(r"[.!?]+[\"'”’)\]]*\s+(?=[\"“'(\[]?[A-Z0-9⟦\[])", texto):
        fragmento = texto[inicio:m.end()]
        palabra = re.search(r"([A-Za-z.]+)[.!?]+[\"'”’)\]]*\s+$", fragmento)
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


def _carpetas_argos() -> list[Path]:
    rutas = []
    if os.environ.get("ARGOS_PACKAGES_DIR"):
        rutas.append(Path(os.environ["ARGOS_PACKAGES_DIR"]))
    rutas.append(Path.home() / ".local" / "share" / "argos-translate" / "packages")
    return rutas


def extraer_paquete(archivo: Path, destino: Path) -> Path:
    """Descomprime un .argosmodel en destino/<nombre> y devuelve la carpeta con metadata.json."""
    carpeta = destino / archivo.stem
    with zipfile.ZipFile(archivo) as z:
        for nombre in z.namelist():
            ruta = (carpeta / nombre).resolve()
            if not str(ruta).startswith(str(carpeta.resolve())):
                raise MotorNoDisponible(f"El paquete {archivo.name} tiene rutas no válidas.")
        z.extractall(carpeta)
    for meta in carpeta.rglob("metadata.json"):
        return meta.parent
    raise MotorNoDisponible(f"{archivo.name} no parece un paquete de Argos (no tiene metadata.json).")


def buscar_paquete(modelos: Path, origen: str, destino: str) -> Path | None:
    candidatos = []
    if modelos.exists():
        for archivo in sorted(modelos.glob("*.argosmodel")):
            if not (modelos / archivo.stem).exists():
                try:
                    extraer_paquete(archivo, modelos)
                except (zipfile.BadZipFile, MotorNoDisponible):
                    continue
        candidatos += [m.parent for m in modelos.rglob("metadata.json")]
    for carpeta in _carpetas_argos():
        if carpeta.exists():
            candidatos += [m.parent for m in carpeta.glob("*/metadata.json")]
    for c in candidatos:
        try:
            meta = json.loads((c / "metadata.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if meta.get("from_code") == origen and meta.get("to_code") == destino and (c / "model").exists():
            return c
    return None


class MotorArgos(Motor):
    nombre = "argos"

    def __init__(self, cfg_motor, general, log, carpeta_modelos: Path):
        super().__init__(cfg_motor, general, log)
        self.carpeta_modelos = carpeta_modelos
        self.paquete: Path | None = None
        self.version = ""
        self._traductor = None
        self._sp = None
        self._argos_completo = None
        self.prefijo = ""

    def preparar(self):
        self.paquete = buscar_paquete(self.carpeta_modelos, self.origen, self.destino)
        if self.paquete is None:
            raise MotorNoDisponible(
                f"No encontré el modelo de Argos {self.origen}→{self.destino}. Instálalo con "
                "«iniciar.bat modelos instalar» (o pon el archivo .argosmodel en la carpeta «modelos»).")
        meta = json.loads((self.paquete / "metadata.json").read_text(encoding="utf-8"))
        self.version = str(meta.get("package_version", ""))
        self.prefijo = meta.get("target_prefix", "") or ""
        sp = self.paquete / "sentencepiece.model"
        try:
            import ctranslate2
        except ImportError:
            raise MotorNoDisponible("Falta CTranslate2. Vuelve a ejecutar instalar.bat y elige el traductor Argos.") from None
        if not sp.exists():
            try:
                import argostranslate.translate as at  # noqa: F401
                self._argos_completo = at
                return
            except ImportError:
                raise MotorNoDisponible("Este modelo necesita el paquete argostranslate completo "
                                        "(pip install argostranslate).") from None
        try:
            import sentencepiece
        except ImportError:
            raise MotorNoDisponible("Falta SentencePiece. Vuelve a ejecutar instalar.bat.") from None
        hilos = int(self.cfg.get("hilos", 0) or 0)
        self._traductor = ctranslate2.Translator(str(self.paquete / "model"), device="cpu",
                                                 inter_threads=1, intra_threads=hilos)
        self._sp = sentencepiece.SentencePieceProcessor(model_file=str(sp))
        self.log.debug(f"Argos: paquete {self.paquete} (versión {self.version})")

    def firma(self):
        return f"argos:{self.origen}-{self.destino}:{self.version}"

    def _trozos(self, oracion: str) -> list[str]:
        """Oraciones larguísimas (tablas pegadas, listas sin puntos) se cortan en «;» o «,»."""
        if len(self._sp.encode(oracion, out_type=str)) <= 200:
            return [oracion]
        partes = re.split(r"(?<=[;,])\s+", oracion)
        trozos, actual = [], ""
        for p in partes:
            if actual and len(self._sp.encode(actual + " " + p, out_type=str)) > 200:
                trozos.append(actual)
                actual = p
            else:
                actual = (actual + " " + p).strip()
        if actual:
            trozos.append(actual)
        return trozos

    def traducir(self, textos, glosario=None):
        if self._argos_completo is not None:
            return [self._argos_completo.translate(t, self.origen, self.destino) for t in textos]
        piezas: list[tuple[int, str]] = []
        for i, texto in enumerate(textos):
            for oracion in dividir_oraciones(texto):
                for trozo in self._trozos(oracion):
                    piezas.append((i, trozo))
        if not piezas:
            return list(textos)
        tokens = [self._sp.encode(p, out_type=str) for _, p in piezas]
        opciones = dict(beam_size=int(self.cfg.get("haz", 4)), num_hypotheses=1, replace_unknowns=True,
                        max_batch_size=int(self.cfg.get("lote", 32)), length_penalty=0.2)
        if self.prefijo:
            opciones["target_prefix"] = [[self.prefijo]] * len(tokens)
        resultados = self._traductor.translate_batch(tokens, **opciones)
        salida = [[] for _ in textos]
        for (i, _), r in zip(piezas, resultados):
            hip = list(r.hypotheses[0])
            if self.prefijo and hip and hip[0] == self.prefijo:
                hip = hip[1:]
            salida[i].append("".join(hip).replace("▁", " ").strip())
        return [" ".join(s) for s in salida]
