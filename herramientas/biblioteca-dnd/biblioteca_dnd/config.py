"""Configuración: valores por defecto + config.toml (si existe) del usuario.

El archivo config.toml vive junto a iniciar.bat. Si no existe, se crea copiando
config.ejemplo.toml la primera vez. Cualquier clave que falte toma el valor por defecto.
Un config.toml de una versión anterior se pone al día solo (actualizar_config), con copia.
"""
from __future__ import annotations

import copy
import re
import shutil
import tomllib
from pathlib import Path
from typing import Any

BASE = Path(__file__).resolve().parent.parent

DEFECTO: dict[str, Any] = {
    "general": {
        "idioma_origen": "en",
        "idioma_destino": "es",
    },
    "carpetas": {
        "entrada": "entrada",
        "trabajo": "trabajo",
        "salida": "salida",
        "indice": "indice",
        "cache": "cache",
        "registros": "registros",
        "modelos": "modelos",
        "diccionario": "diccionario",
    },
    "indexar": {
        "sitio": "https://dnd5e.wikidot.com/",
        "profundidad": 2,
        "pausa_segundos": 2.0,
        "tiempo_espera": 30,
        "reintentos": 3,
        "respetar_robots": True,
        "usar_cache": True,
        "cache_horas": 168,
        "agente": "BibliotecaDnD/1.0 (indexador de uso personal)",
        "dominios": ["dnd5e.wikidot.com"],
        # Páginas que no son contenido (ayuda de Wikidot, administración, foro…).
        "ignorar_paginas": [
            r"^(system|help|nav|admin|forum|main|legal|css|search|tag|_)[:_]",
            r"^_",
            r"^(start|inicio)$",
        ],
        # Páginas «lista» que se abren en la profundidad 2 para indexar sus enlaces.
        "paginas_lista": [
            r"^spells(:[a-z-]+)?$",
            r"^lineage$",
            r"^backgrounds?$",
            r"^feats?$",
            r"^(wondrous-items|magic-items|adventuring-gear|armor|weapons|firearms|explosives|trinkets|poisons|tools|siege-equipment)$",
            r"^sidekicks$",
            r"^(artificer|barbarian|bard|blood-hunter|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|warlock|wizard|mystic)$",
        ],
        "excluir_2024": True,
        # Se comparan con la URL y con el texto del enlace o de su sección (sin distinguir mayúsculas).
        "patrones_2024": [
            r"dnd2024\.wikidot\.com",
            r"\b2024\b",
            r"\bone[ -]?d(&|n)?d\b",
        ],
    },
    "clasificacion": {
        "ua": {
            "paginas": [r"-ua(-\d+)?$", r":ua-", r"^ua:", r"-ua-"],
            "textos": [r"\(ua\)", r"unearthed arcana"],
            "secciones": [r"^ua$", r"unearthed arcana"],
            "etiquetas": [r"^ua$", r"unearthed-arcana", r"^playtest$"],
        },
        "homebrew": {
            "paginas": [r"-hb(-\d+)?$", r":hb-", r"^homebrew:"],
            "textos": [r"\(homebrew\)", r"\(hb\)"],
            "secciones": [r"homebrew"],
            "etiquetas": [r"^homebrew$", r"^hb$"],
        },
        # El primer patrón que coincide decide la categoría (por nombre de página de Wikidot,
        # por sección del menú o por nombre de carpeta dentro de «entrada»).
        "categorias": [
            {"categoria": "conjuros", "paginas": [r"^spells?(:|$)"],
             "secciones": [r"^spells?$", r"spell list", r"^conjuros$"]},
            {"categoria": "razas", "paginas": [r"^(lineage|lineages|race|races)(:|$)"],
             "secciones": [r"^(races|lineages|all lineages)$", r"^(razas|linajes)$"]},
            {"categoria": "trasfondos", "paginas": [r"^(background|backgrounds)(:|$)", r"^this-is-your-life$"],
             "secciones": [r"backgrounds?", r"heroic chronicle", r"^trasfondos$"]},
            {"categoria": "dotes", "paginas": [r"^(feat|feats)(:|$)"],
             "secciones": [r"feats?$", r"^dotes$"]},
            {"categoria": "clases",
             "paginas": [r"^(artificer|barbarian|bard|blood-hunter|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|warlock|wizard|mystic|rune-scribe)(:|$)"],
             "secciones": [r"^classes$", r"^the [a-z ]+$", r"subclasses", r"^clases$"]},
            {"categoria": "objetos",
             "paginas": [r"^(wondrous-items?|magic-items?|adventuring-gear|armor|weapons?|firearms|explosives|trinkets|poisons|tools|siege-equipment|currency|mounts-and-vehicles|trade-goods|item|items)(:|$)"],
             "secciones": [r"^items$", r"magic items", r"equipment", r"^objetos$"]},
            {"categoria": "reglas",
             "paginas": [r"^(rules?|conditions?|combat|adventuring|spellcasting|ability-scores|resting|multiclassing)(:|$)"],
             "secciones": [r"^rules$", r"^reglas$", r"conditions"]},
            {"categoria": "varios", "paginas": [r"^(sidekicks?|sidekick)(:|$)"], "secciones": [r"miscellaneous", r"^varios$"]},
        ],
    },
    "procesar": {
        # 0 = un archivo es una entrada. 1, 2 o 3 = divide el documento en cada encabezado de ese nivel.
        "dividir_nivel": 0,
        "origen_por_defecto": "oficial",
        "categoria_por_defecto": "varios",
        "pdf_quitar_encabezados": True,
        "pdf_ocr": False,
        "conservar_imagenes": True,
        "excluir_2024": True,
        # Selectores CSS extra a borrar de los HTML (publicidad, menús…).
        "eliminar_selectores": [],
        # Reglas por archivo: [[procesar.reglas]] patron = "libros/*.pdf", dividir_nivel = 2, categoria = "conjuros"
        "reglas": [],
    },
    "traduccion": {
        # ollama (TranslateGemma 12B, predeterminado) · argos (opcional, sin tarjeta gráfica) · libretranslate · diccionario
        "motor": "ollama",
        # «titulo» = «Bola de fuego (Fireball)» solo en el título; «primera» = también la primera
        # vez que aparece cada nombre en el texto; «siempre»; «nunca».
        "mostrar_original": "primera",
        "verificar_cifras": True,
        "miles_con_punto": True,
        "reintentos": 2,
        "guardar_cada": 1,
        # Frases de reglas con su traducción oficial (daño, salvaciones, pruebas, ataques) y nombres
        # de campo («**Range:**» → «**Alcance:**»): el traductor no las toca.
        "proteger_reglas": True,
        "proteger_campos": True,
    },
    "motores": {
        "argos": {
            "paquete": "translate-en_es",
            "indice_url": "https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json",
            "hilos": 0,
            "haz": 4,
            "lote": 32,
            "enmascarar_terminos": True,
            "marcador": "[{n}]",
        },
        "ollama": {
            "url": "http://localhost:11434",
            "modelo": "translategemma:12b",
            "estilo": "translategemma",
            "temperatura": 0.0,
            "temperatura_reintento": 0.3,
            "contexto": 8192,
            "tiempo_espera": 600,
            "mantener_cargado": "15m",
            "enmascarar_terminos": False,
            "marcador": "[{n}]",
        },
        "libretranslate": {
            "url": "http://localhost:5000",
            "clave": "",
            "tiempo_espera": 120,
            "enmascarar_terminos": True,
            "marcador": "[{n}]",
        },
        "diccionario": {
            "enmascarar_terminos": True,
            "marcador": "[{n}]",
        },
    },
    "exportar": {
        "zip": True,
        "sqlite": True,
        "mariadb": True,
        "bonfyr": True,
        "incluir_original": True,
        "prefijo_tablas": "Biblioteca",
        "nombre": "biblioteca-dnd",
        "autor_bonfyr": "Biblioteca D&D (herramienta local)",
    },
}


class ErrorConfig(Exception):
    pass


VERSION_CONFIG = "1.2.0"
BOM = b"\xef\xbb\xbf"
# Marca que deja la puesta al día (y que ya trae config.ejemplo.toml): con ella no se vuelve a aplicar,
# así que si después eliges Argos a propósito, se respeta.
MARCA_CONFIG = f"# Versión de la configuración: {VERSION_CONFIG} (no borres esta línea)"
MARCA_RE = re.compile(r"^\s*#\s*Versi[oó]n de la configuraci[oó]n:\s*(\d+)\.(\d+)", re.M)
# Valores predeterminados antiguos que se cambian por los nuevos (si los cambiaste tú, se respetan).
CAMBIOS_CONFIG = [
    ("traduccion", "motor", "argos", "ollama"),
    ("motores.ollama", "modelo", "translategemma:4b", "translategemma:12b"),
    ("motores.ollama", "marcador", "⟦{n}⟧", "[{n}]"),
    ("motores.diccionario", "marcador", "⟦{n}⟧", "[{n}]"),
]
COMENTARIOS_CONFIG = {
    "# argos           = Argos Translate, sin conexión y gratis (recomendado; se instala con instalar.bat)":
        "# argos           = Argos Translate, sin conexión y gratis (opcional; se instala con instalar.bat)",
    "# ollama          = un modelo local en Ollama (mejor calidad; necesita un buen PC)":
        "# ollama          = TranslateGemma 12B en Ollama (predeterminado; la mejor calidad, tarjeta de 12 GB)",
    "# translategemma:4b (unos 3 GB, sirve en casi cualquier PC) · translategemma:12b (8 GB, mejor)":
        "# translategemma:12b (8 GB, predeterminado) · translategemma:4b (unos 3 GB, para PC más modestos)",
}


def actualizar_config(ruta: Path) -> list[str]:
    """Pone al día un config.toml de una versión anterior sin perder tus cambios ni tus comentarios:
    solo cambia los valores que seguían siendo los predeterminados antiguos (Argos, translategemma:4b,
    marcadores ⟦n⟧). Antes guarda una copia «config.toml.antes-1.2.0» y deja la línea MARCA_CONFIG
    para no repetirlo nunca. Devuelve lo que cambió (la segunda vez, nada)."""
    if not ruta.exists():
        return []
    bruto = ruta.read_bytes()
    try:
        texto = bruto.removeprefix(BOM).decode("utf-8")
    except UnicodeDecodeError:
        return []  # cargar() explica cómo guardarlo bien
    marca = MARCA_RE.search(texto)
    if marca and (int(marca[1]), int(marca[2])) >= tuple(int(x) for x in VERSION_CONFIG.split(".")[:2]):
        return []
    lineas = [x for x in texto.splitlines(keepends=True) if not MARCA_RE.match(x)]
    seccion, hechos, tocado = "", [], False
    for k, linea in enumerate(lineas):
        cuerpo = linea.rstrip("\r\n")
        fin = linea[len(cuerpo):]
        m = re.match(r"^\s*\[([^\[\]]+)\]\s*(?:#.*)?$", cuerpo)
        if m:
            seccion = m[1].strip()
            continue
        if cuerpo.strip() in COMENTARIOS_CONFIG:
            sangria = cuerpo[: len(cuerpo) - len(cuerpo.lstrip())]
            lineas[k] = sangria + COMENTARIOS_CONFIG[cuerpo.strip()] + fin
            tocado = True
            continue
        for sec, clave, viejo, nuevo in CAMBIOS_CONFIG:
            if seccion != sec:
                continue
            m = re.match(rf"^(\s*{re.escape(clave)}\s*=\s*)([\"'])({re.escape(viejo)})\2(.*)$", cuerpo)
            if m:
                lineas[k] = f"{m[1]}{m[2]}{nuevo}{m[2]}{m[4]}{fin}"
                hechos.append(f"[{sec}] {clave}: «{viejo}» → «{nuevo}»")
    copia = ruta.with_name(f"{ruta.name}.antes-{VERSION_CONFIG}")
    if not copia.exists():
        shutil.copyfile(ruta, copia)
    fin = "\r\n" if "\r\n" in texto else "\n"
    cuerpo = MARCA_CONFIG + fin + "".join(lineas)
    ruta.write_bytes((BOM if bruto.startswith(BOM) else b"") + cuerpo.encode("utf-8"))
    return hechos or (["comentarios de los motores"] if tocado else [])


def _mezclar(base: dict, extra: dict) -> dict:
    for clave, valor in extra.items():
        if isinstance(valor, dict) and isinstance(base.get(clave), dict):
            _mezclar(base[clave], valor)
        else:
            base[clave] = valor
    return base


class Config(dict):
    """Diccionario con la configuración final y ayudas para las carpetas."""

    def __init__(self, datos: dict, base: Path, archivo: Path | None):
        super().__init__(datos)
        self.base = base
        self.archivo = archivo
        self.cambios: list[str] = []   # lo que actualizar_config cambió al cargar (para avisar una vez)

    def ruta(self, clave: str) -> Path:
        valor = Path(self["carpetas"][clave])
        return valor if valor.is_absolute() else (self.base / valor)

    def carpeta(self, clave: str) -> Path:
        ruta = self.ruta(clave)
        ruta.mkdir(parents=True, exist_ok=True)
        return ruta


def cargar(archivo: str | Path | None = None, base: Path | None = None, crear: bool = True) -> Config:
    """Con «--config otro.toml», las carpetas relativas se cuentan desde la carpeta de ese archivo."""
    if base:
        base = Path(base)
    elif archivo:
        base = Path(archivo).expanduser().resolve().parent
    else:
        base = BASE
    ruta = Path(archivo) if archivo else base / "config.toml"
    ejemplo = base / "config.ejemplo.toml"
    if not ruta.exists() and crear and ejemplo.exists() and archivo is None:
        shutil.copyfile(ejemplo, ruta)
    cambios = actualizar_config(ruta) if archivo is None else []
    datos = copy.deepcopy(DEFECTO)
    if ruta.exists():
        try:
            # «UTF-8 con BOM» del Bloc de notas también sirve.
            texto = ruta.read_bytes().removeprefix(b"\xef\xbb\xbf").decode("utf-8")
            _mezclar(datos, tomllib.loads(texto))
        except tomllib.TOMLDecodeError as e:
            raise ErrorConfig(f"Hay un error en {ruta.name}: {e}. Revisa comillas y corchetes en esa línea.") from e
        except UnicodeDecodeError as e:
            raise ErrorConfig(f"{ruta.name} no está guardado como UTF-8. En el Bloc de notas: "
                              "Archivo → Guardar como → Codificación: UTF-8.") from e
    else:
        ruta = None
    cfg = Config(datos, base, ruta)
    cfg.cambios = cambios
    validar(cfg)
    return cfg


def validar(cfg: Config) -> None:
    from .modelo import CATEGORIAS, ORIGENES

    motor = cfg["traduccion"]["motor"]
    if motor not in cfg["motores"]:
        raise ErrorConfig(f"El motor «{motor}» no existe. Usa uno de: {', '.join(cfg['motores'])}.")
    if cfg["traduccion"]["mostrar_original"] not in ("titulo", "primera", "siempre", "nunca"):
        raise ErrorConfig("traduccion.mostrar_original debe ser titulo, primera, siempre o nunca.")
    for regla in cfg["clasificacion"]["categorias"]:
        if regla.get("categoria") not in CATEGORIAS:
            raise ErrorConfig(f"Categoría desconocida en clasificacion.categorias: {regla.get('categoria')}. "
                              f"Usa una de: {', '.join(CATEGORIAS)}.")
    if cfg["procesar"]["origen_por_defecto"] not in ORIGENES:
        raise ErrorConfig(f"procesar.origen_por_defecto debe ser uno de: {', '.join(ORIGENES)}.")
    if cfg["procesar"]["categoria_por_defecto"] not in CATEGORIAS:
        raise ErrorConfig(f"procesar.categoria_por_defecto debe ser uno de: {', '.join(CATEGORIAS)}.")
    nivel = cfg["procesar"]["dividir_nivel"]
    if not isinstance(nivel, int) or not 0 <= nivel <= 6:
        raise ErrorConfig("procesar.dividir_nivel debe ser un número entre 0 y 6.")
    for regla in cfg["procesar"]["reglas"]:
        if "patron" not in regla:
            raise ErrorConfig("Cada [[procesar.reglas]] necesita «patron» (por ejemplo \"libros/*.pdf\").")
        if regla.get("categoria") and regla["categoria"] not in CATEGORIAS:
            raise ErrorConfig(f"Categoría desconocida en procesar.reglas: {regla['categoria']}.")
        if regla.get("origen") and regla["origen"] not in ORIGENES:
            raise ErrorConfig(f"Origen desconocido en procesar.reglas: {regla['origen']}.")
