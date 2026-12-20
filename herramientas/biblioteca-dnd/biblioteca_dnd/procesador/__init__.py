"""Fase 2 · Procesamiento de archivos locales (HTML, Markdown, TXT y PDF).

Lee todo lo que pongas en la carpeta «entrada» (puedes ordenar en subcarpetas: el nombre de la
subcarpeta, p. ej. «conjuros» o «spells», ayuda a decidir la categoría) y escribe una entrada
Markdown por tema en «trabajo/entradas/<categoría>/<id>.md», con su cabecera de metadatos.

Solo vuelve a procesar los archivos que cambiaron (huella SHA-1). Las entradas de un archivo que
borres de «entrada» se quitan también de «trabajo/entradas».
"""
from __future__ import annotations

import fnmatch
import logging
import re
from collections import Counter
from pathlib import Path

from ..clasificacion import Clasificador, categoria_por_contenido
from ..indexador import cargar_indice
from ..modelo import Entrada
from ..util import (ahora_iso, escribir_json, escribir_texto, leer_json, leer_texto, normalizar_espacios,
                    ruta_relativa, sha1_archivo, sha1_texto, slug)
from .dividir import Parte, bajar_encabezados, dividir, titulos_nivel_1
from .html_md import Documento, convertir_html
from .pdf import convertir_pdf
from .texto import convertir_md, convertir_txt

# Súbelo cuando cambie la conversión: así las entradas se regeneran solas al actualizar la herramienta.
# 4 = títulos de las páginas de la wiki (antes todas salían como «DND 5th Edition»).
VERSION_PROCESADOR = 4

# Nombres de sitio que nunca son el título de una entrada (además del que trae cada página).
NOMBRES_DE_SITIO = {"dnd 5th edition", "dnd5e", "dnd 5e", "wikidot", "wikidot.com"}

TIPOS = {".html": "html", ".htm": "html", ".xhtml": "html", ".md": "md", ".markdown": "md",
         ".txt": "txt", ".pdf": "pdf"}


def archivos_entrada(carpeta: Path) -> list[Path]:
    """Archivos que se procesan: los de TIPOS, menos los que (o cuya carpeta) empiezan por «_», «.» o «~$»."""
    if not carpeta.exists():
        return []
    return sorted(
        p for p in carpeta.rglob("*")
        if p.is_file() and p.suffix.lower() in TIPOS
        and not any(parte.startswith(("_", ".", "~$")) for parte in p.relative_to(carpeta).parts)
    )

PALABRAS_EN = set("the and of to you your a in is that it for on with as can this be or an if each its are "
                  "creature target spell damage".split())
PALABRAS_ES = set("el la de que y en los las un una por con para se su al del lo como es o sus "
                  "criatura objetivo conjuro daño".split())


def detectar_idioma(texto: str) -> str:
    palabras = re.findall(r"[a-záéíóúñü]+", texto[:20000].lower())
    en = sum(1 for p in palabras if p in PALABRAS_EN)
    es = sum(1 for p in palabras if p in PALABRAS_ES)
    return "es" if es > en * 1.2 else "en"


def _simple(texto: str) -> str:
    return normalizar_espacios(re.sub(r"[*_`\\]", "", texto or "")).casefold()


def es_nombre_de_sitio(texto: str, sitio: str = "") -> bool:
    t = normalizar_espacios(texto or "").casefold()
    return bool(t) and (t in NOMBRES_DE_SITIO or (bool(sitio) and t == sitio.casefold()))


def _reglas_para(rel: str, reglas: list[dict]) -> dict:
    final: dict = {}
    for r in reglas:
        if fnmatch.fnmatch(rel.lower(), str(r["patron"]).lower()):
            final.update({k: v for k, v in r.items() if k != "patron"})
    return final


def _convertir(ruta: Path, tipo: str, cfg, log: logging.Logger) -> Documento:
    p = cfg["procesar"]
    if tipo == "pdf":
        return convertir_pdf(ruta, p, log)
    texto = leer_texto(ruta)
    if tipo == "html":
        return convertir_html(texto, "", p.get("conservar_imagenes", True), p.get("eliminar_selectores"))
    if tipo == "md":
        return convertir_md(texto, ruta.stem)
    return convertir_txt(texto, ruta.stem)


class Procesador:
    def __init__(self, cfg, log: logging.Logger):
        self.cfg = cfg
        self.log = log
        self.clasif = Clasificador(cfg)
        indice = cargar_indice(cfg) or {}
        self.indice = indice.get("paginas", {})
        self.por_titulo: dict[str, list[str]] = {}
        for pag, datos in self.indice.items():
            self.por_titulo.setdefault(datos["titulo"].lower(), []).append(pag)
        self.carpeta_entrada = cfg.carpeta("entrada")
        self.destino = cfg.carpeta("trabajo") / "entradas"
        self.ruta_registro = cfg.carpeta("trabajo") / "registro-procesado.json"
        self.registro = leer_json(self.ruta_registro, {}) or {}
        self.registro.setdefault("archivos", {})
        self.claves_en_uso: dict[str, str] = {}
        for rel, datos in self.registro["archivos"].items():
            for clave in datos.get("entradas", []):
                self.claves_en_uso[clave] = rel

    # .................................................................. una entrada

    def _info_indice(self, url: str, titulo: str) -> tuple[str, dict]:
        if url and self.clasif.es_del_sitio(url):
            pag = self.clasif.nombre_pagina(self.clasif.url_canonica(url))
            return pag, self.indice.get(pag, {})
        candidatos = self.por_titulo.get(titulo.lower(), [])
        if len(candidatos) == 1:
            return candidatos[0], self.indice[candidatos[0]]
        return "", {}

    def _enlaces(self, md: str) -> list[str]:
        paginas = set()
        for url in re.findall(r"\]\((https?://[^)\s]+)\)", md):
            if self.clasif.es_del_sitio(url):
                paginas.add(self.clasif.nombre_pagina(self.clasif.url_canonica(url)))
        return sorted(paginas)

    def _id_libre(self, categoria: str, base: str, rel: str, usadas: set) -> str:
        """Id único: ni de otro archivo ni repetido dentro de este mismo archivo."""
        ident, n = base, 2
        while (self.claves_en_uso.get(f"{categoria}/{ident}", rel) != rel) or f"{categoria}/{ident}" in usadas:
            ident = f"{base[:76]}-{n}"
            n += 1
        return ident

    def construir(self, parte: Parte, doc: Documento, rel: str, reglas: dict, una_sola: bool,
                  usadas: set | None = None) -> Entrada:
        p = self.cfg["procesar"]
        sitio = doc.meta.get("sitio", "")
        titulo = normalizar_espacios(reglas.get("titulo") or parte.titulo or doc.titulo or Path(rel).stem)
        url = doc.url if una_sola else ""
        pag, info = self._info_indice(url, titulo)
        if pag and not url:
            url = self.clasif.url_de_pagina(pag)
        # Título que no sirve (vacío, el nombre del sitio o el del archivo): el del índice de la wiki.
        generico = es_nombre_de_sitio(titulo, sitio) or titulo.casefold() == Path(rel).stem.casefold()
        if generico and not reglas.get("titulo") and normalizar_espacios(info.get("titulo", "")):
            titulo = normalizar_espacios(info["titulo"])
        # Subcarpetas de «entrada» (p. ej. «homebrew/conjuros»): la más interna manda en la categoría.
        carpetas = rel.split("/")[:-1]
        categoria = (reglas.get("categoria") or doc.meta.get("categoria") or info.get("categoria")
                     or self.clasif.categoria(pag if pag else "", carpetas)
                     or categoria_por_contenido(parte.markdown) or p["categoria_por_defecto"])
        origen = reglas.get("origen") or doc.meta.get("origen") or info.get("origen") or ""
        if not origen:
            origen = self.clasif.origen(pag, [titulo, doc.fuente], doc.migas + carpetas, doc.etiquetas)
            if origen == "oficial":
                origen = p["origen_por_defecto"]
        md = parte.markdown
        m = re.match(r"\s*#\s+(.+?)\s*(?:\n|$)", md)
        if m and es_nombre_de_sitio(m.group(1), sitio):
            md = md[m.end():].lstrip("\n")  # «# DND 5th Edition» no es el título de la entrada
        if doc.es_wikidot and una_sola:
            # Página de la wiki con secciones «#» («Class Features»): bajan un nivel y el título va arriba.
            cuerpo = md
            m = re.match(r"\s*#\s+(.+?)\s*(?:\n|$)", cuerpo)
            if m and _simple(m.group(1)) == _simple(titulo):
                cuerpo = cuerpo[m.end():]
            if titulos_nivel_1(cuerpo):
                md = f"# {titulo}\n\n{bajar_encabezados(cuerpo).lstrip()}"
        if not re.match(r"^\s*#\s", md):
            md = f"# {titulo}\n\n{md}"
        ident = self._id_libre(categoria, slug(pag if (pag and una_sola) else titulo), rel, usadas or set())
        return Entrada(
            id=ident, titulo=titulo, categoria=categoria, contenido=md,
            titulo_original=titulo, subcategoria=str(reglas.get("subcategoria") or doc.meta.get("subcategoria")
                                                     or info.get("subcategoria") or parte.grupo or ""),
            origen=origen, fuente=str(reglas.get("fuente") or doc.fuente or ""), pagina=parte.pagina,
            url=url, archivo=rel, idioma=str(reglas.get("idioma") or doc.meta.get("idioma") or detectar_idioma(md)),
            etiquetas=list(doc.etiquetas), enlaces=self._enlaces(md), hash=sha1_texto(titulo + "\n" + md),
            extra={"procesado": ahora_iso()},
        )

    # .................................................................. un archivo

    def _borrar(self, claves: list[str], conservar: set[str] = frozenset()) -> None:
        for clave in claves:
            if clave in conservar:
                continue
            (self.destino / f"{clave}.md").unlink(missing_ok=True)
            self.claves_en_uso.pop(clave, None)

    def procesar_archivo(self, ruta: Path, rel: str, tipo: str) -> tuple[str, int]:
        previo = self.registro["archivos"].get(rel, {})
        reglas = _reglas_para(rel, self.cfg["procesar"].get("reglas", []))
        doc = _convertir(ruta, tipo, self.cfg, self.log)
        if self.cfg["procesar"].get("excluir_2024", True):
            motivo = self.clasif.motivo_2024(doc.url, [doc.titulo, doc.fuente] + doc.etiquetas)
            if motivo and not reglas.get("incluir_2024"):
                self._borrar(previo.get("entradas", []))
                return f"excluido: {motivo}", 0
        nivel = int(reglas.get("dividir_nivel", self.cfg["procesar"]["dividir_nivel"]))
        partes = dividir(doc.markdown, nivel, doc.titulo or ruta.stem)
        nuevas: list[str] = []
        for parte in partes:
            entrada = self.construir(parte, doc, rel, reglas, una_sola=len(partes) == 1, usadas=set(nuevas))
            escribir_texto(self.destino / entrada.categoria / f"{entrada.id}.md", entrada.a_texto())
            self.claves_en_uso[entrada.clave] = rel
            nuevas.append(entrada.clave)
        self._borrar(previo.get("entradas", []), conservar=set(nuevas))
        self.registro["archivos"][rel] = {"entradas": nuevas}
        return "ok", len(nuevas)

    # .................................................................. todo

    def ejecutar(self, forzar: bool = False) -> Counter:
        if self.registro.get("version") != VERSION_PROCESADOR:
            if self.registro["archivos"]:
                self.log.info("  La herramienta cambió desde la última vez: se procesa todo de nuevo.")
            forzar = True
            self.registro["version"] = VERSION_PROCESADOR
        archivos = archivos_entrada(self.carpeta_entrada)
        cuenta: Counter = Counter()
        self.log.info(f"Fase 2 · Procesando {len(archivos)} archivos de «{self.carpeta_entrada.name}»…")
        if not archivos:
            self.log.info(f"  No hay archivos en {self.carpeta_entrada}. Copia ahí tus HTML, Markdown, TXT o PDF.")
            if self.registro["archivos"]:
                # Carpeta vacía o movida: no se borra nada de lo ya procesado por si fue un error.
                self.log.warning("  La carpeta está vacía: conservo las entradas ya procesadas.")
            return cuenta
        vistos = set()
        for i, ruta in enumerate(archivos, 1):
            rel = ruta_relativa(ruta, self.carpeta_entrada)
            vistos.add(rel)
            huella = sha1_archivo(ruta)
            previo = self.registro["archivos"].get(rel)
            if (not forzar and previo and previo.get("hash") == huella and previo.get("estado") in ("ok", "excluido")
                    and all((self.destino / f"{c}.md").exists() for c in previo.get("entradas", []))):
                cuenta["sin cambios"] += 1
                continue
            try:
                estado, n = self.procesar_archivo(ruta, rel, TIPOS[ruta.suffix.lower()])
                datos = self.registro["archivos"].setdefault(rel, {"entradas": []})
                datos.update({"hash": huella, "procesado": ahora_iso(),
                              "estado": "ok" if estado == "ok" else "excluido", "motivo": "" if estado == "ok" else estado})
                if estado == "ok":
                    cuenta["procesados"] += 1
                    cuenta["entradas"] += n
                    self.log.info(f"  [{i}/{len(archivos)}] {rel} → {n} entrada(s)")
                else:
                    datos["entradas"] = []
                    cuenta["excluidos (2024)"] += 1
                    self.log.info(f"  [{i}/{len(archivos)}] {rel} → {estado}")
            except Exception as e:  # un archivo con problemas no detiene a los demás
                cuenta["errores"] += 1
                self.registro["archivos"].setdefault(rel, {"entradas": []}).update(
                    {"hash": huella, "procesado": ahora_iso(), "estado": "error", "motivo": str(e)})
                self.log.error(f"  [{i}/{len(archivos)}] ERROR en {rel}: {e}")
                self.log.debug("detalle", exc_info=True)
            escribir_json(self.ruta_registro, self.registro)
        for rel in [r for r in self.registro["archivos"] if r not in vistos]:
            self._borrar(self.registro["archivos"][rel].get("entradas", []))
            del self.registro["archivos"][rel]
            cuenta["quitados"] += 1
            self.log.info(f"  {rel} ya no está en «entrada»: sus entradas se quitaron.")
        escribir_json(self.ruta_registro, self.registro)
        return cuenta


def procesar(cfg, log: logging.Logger, forzar: bool = False) -> Counter:
    proc = Procesador(cfg, log)
    cuenta = proc.ejecutar(forzar)
    total = sum(1 for _ in proc.destino.rglob("*.md")) if proc.destino.exists() else 0
    resumen = ", ".join(f"{k}: {v}" for k, v in cuenta.items()) or "nada que hacer"
    log.info("")
    log.info(f"Procesamiento listo ({resumen}). Entradas en total: {total}.")
    log.info(f"  {proc.destino}")
    return cuenta
