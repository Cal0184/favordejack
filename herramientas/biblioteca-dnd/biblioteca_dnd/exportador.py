"""Fase 4 · Exportación de la biblioteca.

Genera en «salida/biblioteca/»:
  markdown/<categoría>/<id>.md   una entrada por archivo, con enlaces internos reconstruidos
  json/<categoría>/<id>.json     lo mismo en JSON (con el texto original si se pidió)
  indice-maestro.json · INDICE.md  índice de todo, por categoría y subcategoría
  biblioteca.sqlite              base de datos con búsqueda de texto completo (FTS5)
  mariadb/biblioteca-mariadb.sql tablas e inserciones para MariaDB (sin borrar nada)
  bonfyr/privado/<cat>/<id>.json formato de «Mi biblioteca» del Wikidot de Bonfyr
y los ZIP «salida/biblioteca-dnd-<fecha>.zip» y «salida/mi-biblioteca-bonfyr-<fecha>.zip».
"""
from __future__ import annotations

import logging
import os
import re
import shutil
import sqlite3
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

from . import __version__
from .clasificacion import Clasificador
from .indexador import cargar_indice
from .modelo import CATEGORIAS, NOMBRE_CATEGORIA, NOMBRE_ORIGEN, Entrada, listar_entradas
from .util import ahora_iso, escribir_json, escribir_texto, front_matter, sello, slug

ENLACE_MD = re.compile(r"(?<!!)\[([^\]\n]+)\]\((https?://[^)\s]+)\)")
URL_BONFYR = re.compile(r"^https://dnd5e\.wikidot\.com/[A-Za-z0-9:_\-/#]*$")
LIMITE_BONFYR = 400_000      # bytes por texto (wikidot/lib.php, WD_TEXTO_MAX)
LIMITE_NOTAS = 20_000


# ---------------------------------------------------------------------------- enlaces

class Enlazador:
    def __init__(self, cfg, originales: dict[str, Entrada]):
        self.c = Clasificador(cfg)
        self.mapa: dict[str, str] = {}
        for clave, e in originales.items():
            if e.url and self.c.es_del_sitio(e.url):
                self.mapa.setdefault(self.c.nombre_pagina(self.c.url_canonica(e.url)), clave)
        self.reconstruidos = 0
        self.fuera: list[dict] = []

    def reescribir(self, contenido: str, desde: str) -> tuple[str, list[str]]:
        internos: list[str] = []

        def cambiar(m):
            texto, url = m.group(1), m.group(2)
            if not self.c.es_del_sitio(url):
                return m.group(0)
            pagina = self.c.nombre_pagina(self.c.url_canonica(url))
            destino = self.mapa.get(pagina)
            if destino and destino != desde:
                self.reconstruidos += 1
                if destino not in internos:
                    internos.append(destino)
                return f"[{texto}](../{destino}.md)"
            if not destino:
                self.fuera.append({"desde": desde, "pagina": pagina, "url": url})
            return m.group(0)

        return ENLACE_MD.sub(cambiar, contenido), internos


# ---------------------------------------------------------------------------- formato Bonfyr

def a_formato_bonfyr(md: str) -> str:
    """Markdown → el formato sencillo que muestra «Mi biblioteca» (#, ##, ###, **, *, -, |)."""
    salida, en_codigo = [], False
    for linea in md.split("\n"):
        if linea.lstrip().startswith("```"):
            en_codigo = not en_codigo
            continue
        if not en_codigo:
            linea = re.sub(r"^#{4,6}\s+", "### ", linea)
            linea = re.sub(r"^\s*>\s?", "", linea)
            linea = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", linea)
            linea = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", linea)
            linea = re.sub(r"\*\*\*(.+?)\*\*\*", r"**\1**", linea)
            linea = re.sub(r"~~(.+?)~~", r"\1", linea)
            linea = re.sub(r"(?<![\w\\])_(?=\S)(.+?)(?<=\S)_(?!\w)", r"*\1*", linea)
            linea = re.sub(r"</?(sup|sub)>", "", linea)
            if linea.lstrip().startswith("|"):
                linea = linea.replace("<br>", " / ").replace("\\|", "/")
            linea = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|>~])", r"\1", linea)
        salida.append(linea)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(salida)).strip() + "\n"


def sin_titulo(md: str) -> str:
    """Quita el «# Título» del principio: «Mi biblioteca» ya muestra el nombre arriba de la ficha."""
    return re.sub(r"\A\s*#\s[^\n]*\n*", "", md, count=1)


def _recortar_bytes(texto: str, limite: int) -> str:
    datos = texto.encode("utf-8")
    if len(datos) <= limite:
        return texto
    return datos[:limite].decode("utf-8", errors="ignore")


def _partir(texto: str, limite: int) -> list[str]:
    """Divide un texto muy largo en trozos que caben en «Mi biblioteca» (por párrafos)."""
    if len(texto.encode("utf-8")) <= limite:
        return [texto]
    trozos, actual = [], ""
    for parrafo in texto.split("\n\n"):
        candidato = (actual + "\n\n" + parrafo) if actual else parrafo
        if len(candidato.encode("utf-8")) > limite and actual:
            trozos.append(actual)
            actual = parrafo
        else:
            actual = candidato
    if actual:
        trozos.append(actual)
    return [_recortar_bytes(t, limite) for t in trozos]


# ---------------------------------------------------------------------------- SQL

def _sql(valor) -> str:
    if valor is None:
        return "NULL"
    if isinstance(valor, bool):
        return "1" if valor else "0"
    if isinstance(valor, (int, float)):
        return str(valor)
    texto = str(valor)
    texto = (texto.replace("\\", "\\\\").replace("'", "\\'").replace("\0", "\\0")
             .replace("\n", "\\n").replace("\r", "\\r").replace("\x1a", "\\Z"))
    return f"'{texto}'"


def _fecha_sql(iso: str) -> str:
    m = re.match(r"(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})", iso or "")
    return f"{m.group(1)} {m.group(2)}" if m else "1970-01-01 00:00:00"


def sql_mariadb(registros: list[dict], prefijo: str) -> str:
    e, l = f"{prefijo}Entrada", f"{prefijo}Enlace"
    lineas = [
        "-- Biblioteca D&D · exportación para MariaDB 10.5 o superior (utf8mb4).",
        f"-- Generado: {ahora_iso()} · {len(registros)} entradas.",
        "-- Solo crea las tablas si faltan e inserta o actualiza filas: no borra nada.",
        "-- En Bonfyr, una tabla nueva entra solo con una migración numerada (011 o más) aprobada por el dueño.",
        "SET NAMES utf8mb4;",
        "",
        f"CREATE TABLE IF NOT EXISTS `{e}` (",
        "  `Clave` VARCHAR(100) NOT NULL,",
        "  `ID` VARCHAR(80) NOT NULL,",
        "  `Categoria` VARCHAR(20) NOT NULL,",
        "  `Titulo` VARCHAR(200) NOT NULL,",
        "  `TituloOriginal` VARCHAR(200) NOT NULL DEFAULT '',",
        "  `Subcategoria` VARCHAR(160) NOT NULL DEFAULT '',",
        "  `Origen` VARCHAR(12) NOT NULL DEFAULT 'oficial',",
        "  `Fuente` VARCHAR(160) NOT NULL DEFAULT '',",
        "  `Pagina` VARCHAR(20) NOT NULL DEFAULT '',",
        "  `Url` VARCHAR(255) NOT NULL DEFAULT '',",
        "  `Idioma` VARCHAR(5) NOT NULL DEFAULT 'es',",
        "  `Traducida` TINYINT(1) NOT NULL DEFAULT 0,",
        "  `Revisar` TINYINT(1) NOT NULL DEFAULT 0,",
        "  `Contenido` MEDIUMTEXT NOT NULL,",
        "  `ContenidoOriginal` MEDIUMTEXT NULL,",
        "  `Hash` CHAR(40) NOT NULL DEFAULT '',",
        "  `Actualizado` DATETIME NOT NULL,",
        "  PRIMARY KEY (`Clave`),",
        "  KEY `idx_categoria` (`Categoria`, `Subcategoria`),",
        "  KEY `idx_origen` (`Origen`),",
        "  FULLTEXT KEY `ft_busqueda` (`Titulo`, `TituloOriginal`, `Contenido`)",
        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;",
        "",
        f"CREATE TABLE IF NOT EXISTS `{l}` (",
        "  `Desde` VARCHAR(100) NOT NULL,",
        "  `Hacia` VARCHAR(100) NOT NULL,",
        "  PRIMARY KEY (`Desde`, `Hacia`)",
        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;",
        "",
        "START TRANSACTION;",
    ]
    columnas = ["Clave", "ID", "Categoria", "Titulo", "TituloOriginal", "Subcategoria", "Origen", "Fuente",
                "Pagina", "Url", "Idioma", "Traducida", "Revisar", "Contenido", "ContenidoOriginal", "Hash", "Actualizado"]
    actualizar = ", ".join(f"`{c}` = VALUES(`{c}`)" for c in columnas[1:])
    for r in registros:
        valores = [
            r["clave"], r["id"], r["categoria"], r["titulo"][:200], r["titulo_original"][:200], r["subcategoria"][:160],
            r["origen"], r["fuente"][:160], r["pagina"][:20], r["url"][:255], r["idioma"], r["traducida"], r["revisar"],
            r["contenido"], r.get("contenido_original"), r["hash"], _fecha_sql(r["actualizado"]),
        ]
        lineas.append(f"INSERT INTO `{e}` (" + ", ".join(f"`{c}`" for c in columnas) + ") VALUES ("
                      + ", ".join(_sql(v) for v in valores) + f") ON DUPLICATE KEY UPDATE {actualizar};")
    for r in registros:
        for destino in r["enlaces_internos"]:
            lineas.append(f"INSERT IGNORE INTO `{l}` (`Desde`, `Hacia`) VALUES ({_sql(r['clave'])}, {_sql(destino)});")
    lineas += ["COMMIT;", ""]
    return "\n".join(lineas)


def crear_sqlite(ruta: Path, registros: list[dict], indice_wd: dict | None, glosario_terminos) -> bool:
    tmp = ruta.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(str(tmp))
    try:
        db.executescript("""
            CREATE TABLE info (clave TEXT PRIMARY KEY, valor TEXT);
            CREATE TABLE categoria (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, orden INTEGER NOT NULL);
            CREATE TABLE entrada (
                clave TEXT PRIMARY KEY, id TEXT NOT NULL, categoria TEXT NOT NULL REFERENCES categoria(id),
                titulo TEXT NOT NULL, titulo_original TEXT, subcategoria TEXT, subcategoria_original TEXT,
                origen TEXT NOT NULL, fuente TEXT, pagina TEXT, url TEXT, idioma TEXT, traducida INTEGER,
                revisar INTEGER, desactualizada INTEGER, contenido TEXT NOT NULL, contenido_original TEXT,
                hash TEXT, actualizado TEXT, ruta_markdown TEXT, ruta_json TEXT);
            CREATE INDEX entrada_cat ON entrada(categoria, subcategoria);
            CREATE TABLE enlace (desde TEXT NOT NULL, hacia TEXT NOT NULL, PRIMARY KEY (desde, hacia));
            CREATE TABLE etiqueta (clave TEXT NOT NULL, etiqueta TEXT NOT NULL, PRIMARY KEY (clave, etiqueta));
            CREATE TABLE glosario (en TEXT NOT NULL, es TEXT NOT NULL, seccion TEXT, tipo TEXT);
            CREATE TABLE wikidot_pagina (pagina TEXT PRIMARY KEY, titulo TEXT, titulo_es TEXT, categoria TEXT,
                subcategoria TEXT, origen TEXT, url TEXT, clave_biblioteca TEXT);
        """)
        db.execute("INSERT INTO info VALUES ('generado', ?), ('version_herramienta', ?)", (ahora_iso(), __version__))
        db.executemany("INSERT INTO categoria VALUES (?, ?, ?)",
                       [(c, NOMBRE_CATEGORIA[c], i) for i, c in enumerate(CATEGORIAS)])
        db.executemany(
            "INSERT INTO entrada VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [(r["clave"], r["id"], r["categoria"], r["titulo"], r["titulo_original"], r["subcategoria"],
              r["subcategoria_original"], r["origen"], r["fuente"], r["pagina"], r["url"], r["idioma"],
              int(r["traducida"]), int(r["revisar"]), int(r["desactualizada"]), r["contenido"],
              r.get("contenido_original"), r["hash"], r["actualizado"], r["ruta_markdown"], r["ruta_json"])
             for r in registros])
        db.executemany("INSERT OR IGNORE INTO enlace VALUES (?, ?)",
                       [(r["clave"], d) for r in registros for d in r["enlaces_internos"]])
        db.executemany("INSERT OR IGNORE INTO etiqueta VALUES (?, ?)",
                       [(r["clave"], t) for r in registros for t in r["etiquetas"]])
        db.executemany("INSERT INTO glosario VALUES (?, ?, ?, ?)",
                       [(t.en, t.es, t.seccion, t.tipo) for t in glosario_terminos])
        if indice_wd:
            incluidas = {r["pagina_wikidot"]: r["clave"] for r in registros if r.get("pagina_wikidot")}
            db.executemany("INSERT OR IGNORE INTO wikidot_pagina VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                           [(p, d["titulo"], d.get("titulo_es", ""), d["categoria"], d["subcategoria"], d["origen"],
                             d["url"], incluidas.get(p)) for p, d in indice_wd.get("paginas", {}).items()])
        fts = True
        try:
            db.execute("CREATE VIRTUAL TABLE busqueda USING fts5(clave UNINDEXED, titulo, titulo_original, contenido, "
                       "tokenize = 'unicode61 remove_diacritics 2')")
            db.executemany("INSERT INTO busqueda VALUES (?, ?, ?, ?)",
                           [(r["clave"], r["titulo"], r["titulo_original"], r["contenido"]) for r in registros])
        except sqlite3.OperationalError:
            fts = False  # SQLite sin FTS5: la base funciona igual, sin búsqueda de texto completo
        db.commit()
    finally:
        db.close()
    os.replace(tmp, ruta)
    return fts


# ---------------------------------------------------------------------------- índice maestro

def indice_markdown(registros: list[dict], resumen: dict) -> str:
    lineas = [
        "# Biblioteca D&D 5e · Índice maestro", "",
        f"Generado: {resumen['generado']} · {resumen['total']} entradas · {resumen['traducidas']} traducidas"
        f" · {resumen['revisar']} para revisar", "",
    ]
    marca = {"homebrew": " · `Homebrew`", "ua": " · `UA`", "oficial": ""}
    por_cat = defaultdict(list)
    for r in registros:
        por_cat[r["categoria"]].append(r)
    for cat in CATEGORIAS:
        lista = por_cat.get(cat)
        if not lista:
            continue
        lineas += [f"## {NOMBRE_CATEGORIA[cat]} ({len(lista)})", ""]
        por_sub = defaultdict(list)
        for r in lista:
            por_sub[r["subcategoria"] or "General"].append(r)
        for sub in sorted(por_sub, key=lambda s: (s == "General", s.lower())):
            if len(por_sub) > 1 or sub != "General":
                lineas += [f"### {sub}", ""]
            for r in sorted(por_sub[sub], key=lambda x: x["titulo"].lower()):
                original = f" · *{r['titulo_original']}*" if r["titulo_original"] and r["titulo_original"] != r["titulo"] else ""
                aviso = " · ⚠ revisar" if r["revisar"] else ""
                sin = " · (sin traducir)" if not r["traducida"] else ""
                lineas.append(f"- [{r['titulo']}]({r['ruta_markdown']}){original}{marca[r['origen']]}{sin}{aviso}")
            lineas.append("")
    return "\n".join(lineas)


# ---------------------------------------------------------------------------- principal

def _zip(carpeta: Path, destino: Path, raiz: str) -> None:
    tmp = destino.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for ruta in sorted(carpeta.rglob("*")):
            if ruta.is_file():
                z.write(ruta, f"{raiz}/{ruta.relative_to(carpeta).as_posix()}")
    os.replace(tmp, destino)


def exportar(cfg, log: logging.Logger, sin_zip: bool = False) -> dict:
    trabajo = cfg.carpeta("trabajo")
    originales = {e.clave: e for e in map(Entrada.desde_archivo, listar_entradas(trabajo / "entradas"))}
    if not originales:
        log.info("No hay entradas que exportar. Ejecuta antes la fase 2 (procesar).")
        return {"total": 0}
    traducidas = {}
    for ruta in listar_entradas(trabajo / "traducidas"):
        e = Entrada.desde_archivo(ruta)
        if e.clave in originales:
            traducidas[e.clave] = e
    ex = cfg["exportar"]
    log.info(f"Fase 4 · Exportando {len(originales)} entradas ({len(traducidas)} traducidas)…")

    salida = cfg.carpeta("salida")
    bib = salida / "biblioteca"
    if bib.exists():
        try:
            shutil.rmtree(bib)
        except OSError as e:
            raise RuntimeError(f"No pude limpiar {bib}: ¿hay un archivo abierto ahí? ({e})") from e
    enlazador = Enlazador(cfg, originales)
    clasif = enlazador.c
    registros = []
    ahora = ahora_iso()
    for clave in sorted(originales):
        orig = originales[clave]
        tr = traducidas.get(clave)
        final = tr or orig
        desactualizada = bool(tr and tr.hash != orig.hash)
        contenido, internos = enlazador.reescribir(final.contenido, clave)
        avisos = list(final.extra.get("avisos") or [])
        if desactualizada:
            avisos.insert(0, "El original cambió después de traducirlo: vuelve a ejecutar «traducir».")
        r = {
            "clave": clave, "id": orig.id, "categoria": orig.categoria, "titulo": final.titulo,
            "titulo_original": orig.titulo_original or orig.titulo, "subcategoria": final.subcategoria,
            "subcategoria_original": orig.subcategoria, "origen": orig.origen, "fuente": final.fuente,
            "fuente_original": orig.fuente, "pagina": orig.pagina, "url": orig.url, "idioma": final.idioma,
            "traducida": tr is not None, "revisar": bool(final.extra.get("revisar")) or desactualizada,
            "desactualizada": desactualizada, "avisos": avisos, "motor": final.extra.get("motor", ""),
            "etiquetas": orig.etiquetas, "archivo": orig.archivo, "hash": orig.hash, "actualizado": ahora,
            "contenido": contenido, "enlaces_internos": internos,
            "pagina_wikidot": clasif.nombre_pagina(clasif.url_canonica(orig.url)) if orig.url and clasif.es_del_sitio(orig.url) else "",
            "ruta_markdown": f"markdown/{clave}.md", "ruta_json": f"json/{clave}.json",
        }
        if ex.get("incluir_original", True) and tr is not None:
            r["contenido_original"] = orig.contenido
        registros.append(r)

        meta = {k: r[k] for k in ("id", "titulo", "titulo_original", "categoria", "subcategoria", "origen", "fuente",
                                  "pagina", "url", "idioma", "etiquetas")}
        meta.update({"enlaces": internos, "traducida": r["traducida"], "revisar": r["revisar"], "avisos": avisos[:20]})
        escribir_texto(bib / "markdown" / f"{clave}.md", front_matter(meta) + "\n" + contenido.strip() + "\n")
        escribir_json(bib / "json" / f"{clave}.json", {k: v for k, v in r.items() if k not in ("ruta_json",)})

    # Índice maestro
    indice_wd = cargar_indice(cfg)
    incluidas = {r["pagina_wikidot"] for r in registros if r["pagina_wikidot"]}
    pendientes = []
    if indice_wd:
        for pag, d in sorted(indice_wd.get("paginas", {}).items()):
            if pag not in incluidas and d.get("tipo") == "entrada":
                pendientes.append({"pagina": pag, "titulo": d["titulo"], "titulo_es": d.get("titulo_es", ""),
                                   "categoria": d["categoria"], "origen": d["origen"], "url": d["url"]})
    duplicados = defaultdict(list)
    for r in registros:
        duplicados[(r["categoria"], slug(r["titulo_original"]))].append(r["clave"])
    resumen = {
        "generado": ahora, "version_herramienta": __version__, "total": len(registros),
        "traducidas": sum(1 for r in registros if r["traducida"]),
        "revisar": sum(1 for r in registros if r["revisar"]),
        "por_categoria": dict(Counter(r["categoria"] for r in registros)),
        "por_origen": {NOMBRE_ORIGEN[o]: n for o, n in Counter(r["origen"] for r in registros).items()},
    }
    maestro = {
        **resumen,
        "categorias": [
            {"id": c, "nombre": NOMBRE_CATEGORIA[c], "entradas": [
                {k: r[k] for k in ("clave", "id", "titulo", "titulo_original", "subcategoria", "origen", "fuente",
                                   "idioma", "traducida", "revisar", "ruta_markdown", "ruta_json")}
                for r in sorted(registros, key=lambda x: x["titulo"].lower()) if r["categoria"] == c]}
            for c in CATEGORIAS if any(r["categoria"] == c for r in registros)
        ],
        "enlaces": {"reconstruidos": enlazador.reconstruidos, "a_paginas_fuera_de_la_biblioteca": enlazador.fuera[:5000]},
        "wikidot": {"paginas_en_indice": len(indice_wd.get("paginas", {})) if indice_wd else 0,
                    "incluidas": len(incluidas), "pendientes": pendientes},
        "posibles_duplicados": [v for v in duplicados.values() if len(v) > 1],
    }
    escribir_json(bib / "indice-maestro.json", maestro)
    escribir_texto(bib / "INDICE.md", indice_markdown(registros, resumen))
    if indice_wd:
        escribir_json(bib / "indice-wikidot.json", indice_wd)
    log.info(f"  Markdown y JSON: {len(registros)} entradas · {enlazador.reconstruidos} enlaces internos reconstruidos")

    # SQLite
    if ex.get("sqlite", True):
        from .glosario import Glosario
        try:
            terminos = Glosario.cargar(cfg.ruta("diccionario")).terminos
        except Exception:
            terminos = []
        fts = crear_sqlite(bib / "biblioteca.sqlite", registros, indice_wd, terminos)
        log.info(f"  SQLite: biblioteca.sqlite{'' if fts else ' (sin búsqueda FTS5: tu Python no la trae)'}")

    # MariaDB
    if ex.get("mariadb", True):
        escribir_texto(bib / "mariadb" / "biblioteca-mariadb.sql", sql_mariadb(registros, ex.get("prefijo_tablas", "Biblioteca")))
        log.info("  MariaDB: mariadb/biblioteca-mariadb.sql")

    # Bonfyr («Mi biblioteca»)
    n_bonfyr = 0
    if ex.get("bonfyr", True):
        n_bonfyr = _exportar_bonfyr(bib / "bonfyr" / "privado", registros, ex.get("autor_bonfyr", "Biblioteca D&D"), ahora)
        log.info(f"  Bonfyr «Mi biblioteca»: {n_bonfyr} archivos en bonfyr/privado/")

    escribir_texto(bib / "LEEME.md", _leeme(resumen))
    zips = []
    if ex.get("zip", True) and not sin_zip:
        marca = sello()
        nombre = ex.get("nombre", "biblioteca-dnd")
        destino = salida / f"{nombre}-{marca}.zip"
        _zip(bib, destino, "biblioteca")
        zips.append(destino)
        if n_bonfyr:
            destino_b = salida / f"mi-biblioteca-bonfyr-{marca}.zip"
            _zip(bib / "bonfyr" / "privado", destino_b, "privado")
            zips.append(destino_b)
        for z in zips:
            log.info(f"  ZIP: {z} ({z.stat().st_size // 1024} KB)")
    log.info("")
    log.info(f"Exportación lista: {resumen['total']} entradas ({resumen['traducidas']} traducidas, "
             f"{resumen['revisar']} para revisar) en {bib}")
    return {**resumen, "zips": [str(z) for z in zips], "bonfyr": n_bonfyr}


def _id_bonfyr(ident: str) -> str:
    """Id válido para wikidot/lib.php: ^[a-z0-9][a-z0-9-]{0,119}$."""
    limpio = re.sub(r"-{2,}", "-", re.sub(r"[^a-z0-9-]+", "-", ident.lower())).strip("-")
    return limpio[:120].rstrip("-") or "entrada"


def _exportar_bonfyr(carpeta: Path, registros: list[dict], autor: str, ahora: str) -> int:
    n = 0
    usados: set[str] = set()
    for r in registros:
        traduccion = a_formato_bonfyr(sin_titulo(r["contenido"])) if r["traducida"] else ""
        original = a_formato_bonfyr(sin_titulo(r.get("contenido_original") or (r["contenido"] if not r["traducida"] else "")))
        trozos = _partir(traduccion, LIMITE_BONFYR) if traduccion else [""]
        notas = [f"Importado con Biblioteca D&D {__version__} el {ahora[:10]}."]
        if r["motor"]:
            notas.append(f"Traducción automática: {r['motor']}.")
        if r["origen"] != "oficial":
            notas.append(f"Origen: {NOMBRE_ORIGEN[r['origen']]}.")
        if r["avisos"]:
            notas.append("Revisar:\n" + "\n".join(f"- {a}" for a in r["avisos"][:30]))
        texto_notas = _recortar_bytes("\n".join(notas), LIMITE_NOTAS)
        base = _id_bonfyr(r["id"])
        for k, trozo in enumerate(trozos, 1):
            ident = base if len(trozos) == 1 else f"{base[:110]}-{k}"
            extra = 2
            while f"{r['categoria']}/{ident}" in usados:   # ids únicos por categoría
                ident = f"{(base if len(trozos) == 1 else base[:110] + '-' + str(k))[:112]}-x{extra}"
                extra += 1
            usados.add(f"{r['categoria']}/{ident}")
            titulo = r["titulo"] if len(trozos) == 1 else f"{r['titulo']} ({k}/{len(trozos)})"
            datos = {
                "id": ident, "cat": r["categoria"], "n": titulo[:160], "en": r["titulo_original"][:160],
                "grupo": r["subcategoria"][:80], "libro": r["fuente"][:120], "pagina": str(r["pagina"])[:20],
                "url": r["url"] if URL_BONFYR.match(r["url"] or "") else "",
                "original": _recortar_bytes(original, LIMITE_BONFYR) if k == 1 else "",
                "traduccion": trozo, "notas": texto_notas,
                "creado": ahora, "actualizado": ahora, "autor": autor,
            }
            escribir_json(carpeta / r["categoria"] / f"{ident}.json", datos)
            n += 1
    return n


def _leeme(resumen: dict) -> str:
    return f"""# Biblioteca D&D 5e (exportación)

Generada el {resumen['generado']} con la herramienta Biblioteca D&D {resumen['version_herramienta']}.
{resumen['total']} entradas, {resumen['traducidas']} traducidas, {resumen['revisar']} para revisar.

| Carpeta o archivo | Para qué sirve |
|---|---|
| `INDICE.md` | Índice para leer (ábrelo con cualquier visor de Markdown, Obsidian o VS Code) |
| `markdown/` | Una entrada por archivo, con enlaces internos entre entradas |
| `json/` | Lo mismo en JSON (también el texto original en inglés) |
| `indice-maestro.json` | Índice completo para programas (categorías, enlaces, pendientes de la wiki) |
| `indice-wikidot.json` | El índice de la fase 1 (nombres y enlaces de dnd5e.wikidot.com) |
| `biblioteca.sqlite` | Base de datos con búsqueda de texto completo (tabla `busqueda`) |
| `mariadb/biblioteca-mariadb.sql` | Tablas e inserciones para MariaDB (no borra nada) |
| `bonfyr/privado/` | Formato de «Mi biblioteca» del Wikidot de Bonfyr |

Uso personal. El texto proviene de tus propios archivos; el índice de la wiki solo guarda nombres y enlaces.
"""
