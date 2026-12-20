"""Menú y órdenes de la herramienta.

Sin argumentos abre un menú. También acepta órdenes (útil para automatizar):

  iniciar.bat                         menú
  iniciar.bat indexar [--desde-archivo portada.html] [--profundidad 1|2|3] [--limite N]
  iniciar.bat descargar [--categoria clases …] [--origen oficial|homebrew|ua] [--limite N] [--forzar]
                                      guarda en tu PC el texto de las páginas del índice
  iniciar.bat procesar [--forzar]
  iniciar.bat traducir [--motor ollama|argos|libretranslate|diccionario] [--forzar] [--limite N]
                       [--categoria conjuros --categoria dotes …]
                       [--defectuosas]              solo las entradas con avisos o error
                       [--entrada spell:fireball]   solo esa entrada (muestra el resultado)
  iniciar.bat exportar [--sin-zip]
  iniciar.bat todo [--indexar] [--descargar] [--motor …] [--sin-zip]      fases 2, 3 y 4 seguidas
  iniciar.bat estado
  iniciar.bat probar-motor [--motor …] ["texto en inglés"]
  iniciar.bat modelos [listar | instalar | desde-archivo RUTA]
  iniciar.bat preparar

Opciones generales: --config otro.toml · --detallado (todos los mensajes también en pantalla).
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

from . import __version__
from .config import ErrorConfig, cargar
from .modelo import CATEGORIAS, NOMBRE_CATEGORIA, ORIGENES, Entrada, listar_entradas
from .registro import cerrar_registro, crear_registro, preparar_consola
from .util import formato_duracion, leer_json

# Texto propio (no sale de ningún libro) para probar el traductor con cifras, pies y términos.
TEXTO_PRUEBA = (
    "The goblin shaman casts a 2nd-level spell. Each creature within 30 feet of it must succeed on "
    "a DC 13 Wisdom saving throw or be frightened until the end of its next turn. "
    "*Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 7 (2d6) slashing damage, "
    "and the target is knocked prone. The cloak costs 50 gp and weighs 3 pounds."
)

LEEME_ENTRADA = """Copia aquí los archivos que quieras convertir en entradas de la biblioteca:
  .html / .htm   páginas guardadas desde el navegador (Ctrl+S, «Página web, completa» o «solo HTML»)
  .md            Markdown
  .txt           texto
  .pdf           PDF con texto (los escaneados sin texto no se pueden leer)

Puedes ordenar en subcarpetas. El nombre de la subcarpeta ayuda a clasificar:
  conjuros, clases, razas, trasfondos, dotes, objetos, reglas, varios   → categoría
  homebrew, ua                                                          → origen
  ejemplo: entrada\\homebrew\\conjuros\\mi-conjuro.md

Los archivos o carpetas que empiezan por «_» se ignoran.
"""


# ---------------------------------------------------------------------------- utilidades

def _hay(modulo: str) -> bool:
    try:
        return importlib.util.find_spec(modulo) is not None
    except (ImportError, ValueError):
        return False


def _abrir(ruta: Path) -> None:
    ruta.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        os.startfile(str(ruta))  # type: ignore[attr-defined]
    else:
        print(f"Carpeta: {ruta}")


def comprobar_motor(cfg, nombre: str) -> tuple[bool, str]:
    """¿Está listo el motor? (sin cargar el modelo, para que sea rápido)."""
    opciones = cfg["motores"].get(nombre, {})
    if nombre == "diccionario":
        return True, "listo (solo cambia los términos del diccionario)"
    if nombre == "argos":
        if not (_hay("ctranslate2") and _hay("sentencepiece")):
            return False, "falta instalarlo: vuelve a ejecutar instalar.bat y responde «S» al traductor Argos"
        from .traductor.motores.argos import buscar_paquete
        paquete = buscar_paquete(cfg.ruta("modelos"), cfg["general"]["idioma_origen"], cfg["general"]["idioma_destino"])
        if not paquete:
            return False, "falta el modelo inglés→español: menú 8 (o «iniciar.bat modelos instalar»)"
        meta = leer_json(paquete / "metadata.json", {}) or {}
        return True, f"listo (modelo {meta.get('from_code')}→{meta.get('to_code')} versión {meta.get('package_version')})"
    import requests
    url = str(opciones.get("url", "")).rstrip("/")
    if nombre == "ollama":
        try:
            r = requests.get(f"{url}/api/tags", timeout=3)
            r.raise_for_status()
            nombres = [m.get("name", "") for m in r.json().get("models", [])]
        except Exception:
            return False, f"Ollama no responde en {url} (¿está abierto?)"
        modelo = opciones.get("modelo", "")
        if modelo in nombres or (":" not in modelo and f"{modelo}:latest" in nombres):
            return True, f"listo (modelo {modelo})"
        return False, f"Ollama funciona pero falta el modelo: ejecuta «ollama pull {modelo}»"
    if nombre == "libretranslate":
        try:
            requests.get(f"{url}/languages", timeout=3).raise_for_status()
            return True, f"listo ({url})"
        except Exception:
            return False, f"LibreTranslate no responde en {url}"
    return False, "motor desconocido"


# ---------------------------------------------------------------------------- órdenes

def cmd_indexar(cfg, log, args) -> int:
    from .indexador import indexar
    indexar(cfg, log, desde_archivo=args.desde_archivo, profundidad=args.profundidad, limite=args.limite)
    return 0


def cmd_descargar(cfg, log, args) -> int:
    from .descargas import descargar
    r = descargar(cfg, log, categorias=args.categoria, origenes=args.origen, limite=args.limite, forzar=args.forzar)
    return 1 if r.get("errores") else 0


def cmd_procesar(cfg, log, args) -> int:
    from .procesador import procesar
    cuenta = procesar(cfg, log, forzar=args.forzar)
    return 1 if cuenta.get("errores") else 0


def cmd_traducir(cfg, log, args) -> int:
    from .traductor import traducir
    r = traducir(cfg, log, motor=args.motor, forzar=args.forzar, limite=args.limite, categorias=args.categoria,
                 defectuosas=getattr(args, "defectuosas", False), entradas=getattr(args, "entrada", None))
    return 1 if r.get("error") else 0  # motor no disponible o entradas con error


def cmd_exportar(cfg, log, args) -> int:
    from .exportador import exportar
    exportar(cfg, log, sin_zip=args.sin_zip)
    return 0


def cmd_todo(cfg, log, args) -> int:
    from .exportador import exportar
    from .procesador import procesar
    from .traductor import traducir
    codigo = 0
    if args.indexar:
        from .indexador import indexar
        try:
            indexar(cfg, log)
        except Exception as e:
            log.error(f"La fase 1 falló ({e}); sigo con mis archivos.")
            codigo = 1
        log.info("")
    if args.descargar:
        from .descargas import descargar
        try:
            if descargar(cfg, log).get("errores"):
                codigo = 1
        except Exception as e:
            log.error(f"No pude descargar las páginas de la wiki ({e}); sigo con lo que ya tengo.")
            codigo = 1
        log.info("")
    cuenta = procesar(cfg, log)
    if cuenta.get("errores"):
        codigo = 1
    log.info("")
    r = traducir(cfg, log, motor=args.motor)
    if r.get("error"):
        log.warning("Sigo con la exportación sin traducir lo pendiente.")
        codigo = 1
    log.info("")
    exportar(cfg, log, sin_zip=args.sin_zip)
    return codigo


def lineas_estado(cfg) -> list[str]:
    from .indexador import cargar_indice
    from .procesador import TIPOS, archivos_entrada

    l = [f"Biblioteca D&D {__version__} · {cfg.base}",
         f"Configuración: {cfg.archivo.name if cfg.archivo else 'valores por defecto (no hay config.toml)'}"]
    indice = cargar_indice(cfg)
    if indice:
        r = indice["resumen"]
        o = r["por_origen"]
        l.append(f"Índice de la wiki: {r['paginas']} páginas (oficial {o['oficial']}, homebrew {o['homebrew']}, "
                 f"UA {o['ua']}) · {r['excluidas_2024']} excluidas (2024) · {indice['generado'][:16].replace('T', ' ')}")
        from .descargas import guardadas
        n = len(guardadas(cfg, indice))
        l.append(f"Páginas de la wiki guardadas en tu PC: {n} de {r['paginas']}"
                 + ("" if n >= r["paginas"] else " (opción 1 del menú para guardar las que faltan)"))
    else:
        l.append("Índice de la wiki: todavía no (opción 1 del menú)")

    entrada = cfg.ruta("entrada")
    tipos = Counter(TIPOS[p.suffix.lower()] for p in archivos_entrada(entrada))
    l.append(f"Archivos en «entrada»: {sum(tipos.values())}"
             + (f" ({', '.join(f'{k} {v}' for k, v in sorted(tipos.items()))})" if tipos else ""))

    trabajo = cfg.ruta("trabajo")
    entradas = [Entrada.desde_archivo(p) for p in listar_entradas(trabajo / "entradas")]
    por_cat = Counter(e.categoria for e in entradas)
    l.append(f"Entradas procesadas: {len(entradas)}"
             + (f" ({', '.join(f'{NOMBRE_CATEGORIA[c].lower()} {por_cat[c]}' for c in CATEGORIAS if por_cat[c])})" if entradas else ""))
    estado = (leer_json(trabajo / "estado-traduccion.json", {}) or {}).get("entradas", {})
    hechas = avisos = errores = pendientes = 0
    for e in entradas:
        datos = estado.get(e.clave)
        existe = (trabajo / "traducidas" / f"{e.clave}.md").exists()
        if e.idioma == "es" and not datos:
            continue
        if datos and existe and datos.get("hash") == e.hash and datos.get("estado") in ("ok", "avisos"):
            hechas += 1
            avisos += datos.get("estado") == "avisos"
        else:
            pendientes += 1
            errores += bool(datos and datos.get("estado") == "error")
    l.append(f"Traducidas: {hechas} ({avisos} con avisos para revisar) · pendientes: {pendientes}"
             + (f" ({errores} con error)" if errores else "")
             + (" · para repetir solo las defectuosas: opción 3 → D" if avisos or errores else ""))
    salida = cfg.ruta("salida")
    zips = sorted(salida.glob("*.zip"), key=lambda p: p.stat().st_mtime) if salida.exists() else []
    l.append(f"Última exportación: {zips[-1].name}" if zips else "Exportación: todavía no (opción 4)")

    motor = cfg["traduccion"]["motor"]
    _, texto = comprobar_motor(cfg, motor)
    l.append(f"Motor de traducción «{motor}»: {texto}")
    pdf = "PyMuPDF" if _hay("pymupdf4llm") and _hay("pymupdf") else ("pypdf (solo texto)" if _hay("pypdf") else "no instalado")
    l.append(f"Lectura de PDF: {pdf}")
    return l


def cmd_estado(cfg, log, args) -> int:
    for linea in lineas_estado(cfg):
        log.info(linea)
    return 0


def cmd_probar(cfg, log, args) -> int:
    from .traductor import probar_motor
    texto = args.texto or TEXTO_PRUEBA
    log.info("Original:")
    log.info(f"  {texto}")
    resultado = probar_motor(cfg, log, texto, args.motor)
    log.info("Traducción:")
    for linea in resultado.strip().splitlines():
        log.info(f"  {linea}")
    return 0


def cmd_modelos(cfg, log, args) -> int:
    from . import modelos
    accion = args.accion or "listar"
    if accion == "instalar":
        modelos.instalar(cfg, log)
    elif accion == "desde-archivo":
        if not args.ruta:
            log.error("Indica el archivo: iniciar.bat modelos desde-archivo C:\\ruta\\translate-en_es.argosmodel")
            return 1
        modelos.instalar_desde_archivo(cfg, log, args.ruta)
    else:
        lista = modelos.instalados(cfg)
        if not lista:
            log.info("No hay modelos de Argos en la carpeta «modelos». Instala uno con «modelos instalar».")
        for m in lista:
            log.info(f"  {m['de']}→{m['a']} versión {m['version']} · {m['carpeta']}")
        ok, texto = comprobar_motor(cfg, "argos")
        log.info(f"Motor argos: {texto}")
    return 0


def cmd_preparar(cfg, log, args) -> int:
    for clave in ("entrada", "trabajo", "salida", "indice", "registros", "modelos", "diccionario"):
        cfg.carpeta(clave)
    leeme = cfg.ruta("entrada") / "_LEEME.txt"
    if not leeme.exists():
        leeme.write_text(LEEME_ENTRADA, encoding="utf-8")
    dicc = cfg.ruta("diccionario")
    for ejemplo in sorted(dicc.glob("*.ejemplo.json")):
        destino = dicc / ejemplo.name.replace(".ejemplo", "")
        if not destino.exists():
            shutil.copyfile(ejemplo, destino)
            log.info(f"Creado {destino.name} (tus cambios al diccionario van ahí)")
    log.info(f"Carpetas listas en {cfg.base}")
    log.info("Módulos instalados:")
    for modulo, para in (("requests", "indexar y descargar modelos"), ("bs4", "leer HTML"),
                         ("pymupdf4llm", "leer PDF (recomendado)"), ("pypdf", "leer PDF (básico)"),
                         ("ctranslate2", "traductor Argos"), ("sentencepiece", "traductor Argos")):
        log.info(f"  {'sí' if _hay(modulo) else 'no'} · {modulo} ({para})")
    return 0


ORDENES = {
    "indexar": cmd_indexar, "descargar": cmd_descargar, "procesar": cmd_procesar, "traducir": cmd_traducir,
    "exportar": cmd_exportar, "todo": cmd_todo, "estado": cmd_estado, "probar-motor": cmd_probar,
    "modelos": cmd_modelos, "preparar": cmd_preparar,
}


def crear_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="iniciar.bat", description="Biblioteca D&D 5e en español (herramienta local).")
    p.add_argument("--config", help="otro archivo de configuración (por defecto config.toml)")
    p.add_argument("--detallado", action="store_true", help="muestra también los mensajes de detalle")
    p.add_argument("--version", action="version", version=f"Biblioteca D&D {__version__}")
    sub = p.add_subparsers(dest="orden", metavar="orden")

    s = sub.add_parser("indexar", help="fase 1: índice de la navegación de dnd5e.wikidot.com")
    s.add_argument("--desde-archivo", help="portada guardada (.html) en vez de descargarla")
    s.add_argument("--profundidad", type=int, choices=(1, 2, 3),
                   help="1 = solo portada · 2 = también las listas (por defecto) · 3 = también los enlaces de cada entrada")
    s.add_argument("--limite", type=int, default=0, help="profundidad 3: revisar como mucho N entradas")

    s = sub.add_parser("descargar", help="fase 1: guarda en tu PC el texto de las páginas del índice")
    s.add_argument("--categoria", action="append", choices=CATEGORIAS,
                   help="solo esta categoría (se puede repetir; «clases» incluye las subclases)")
    s.add_argument("--origen", action="append", choices=ORIGENES, help="solo este origen (se puede repetir)")
    s.add_argument("--limite", type=int, default=0, help="descarga como mucho N páginas en esta pasada")
    s.add_argument("--forzar", action="store_true", help="vuelve a descargar también las ya guardadas")

    s = sub.add_parser("procesar", help="fase 2: convierte los archivos de «entrada» a Markdown")
    s.add_argument("--forzar", action="store_true", help="vuelve a procesar también los archivos sin cambios")

    s = sub.add_parser("traducir", help="fase 3: traduce las entradas al español")
    s.add_argument("--motor", help="ollama, argos, libretranslate o diccionario")
    s.add_argument("--forzar", action="store_true", help="vuelve a traducir también lo ya traducido")
    s.add_argument("--limite", type=int, default=0, help="traduce como mucho N entradas en esta pasada")
    s.add_argument("--categoria", action="append", choices=CATEGORIAS, help="solo esta categoría (se puede repetir)")
    s.add_argument("--defectuosas", action="store_true",
                   help="solo las entradas con avisos o error (se vuelven a pedir al motor lo que falló)")
    s.add_argument("--entrada", action="append",
                   help="solo esta entrada: página de la wiki (spell:fireball), clave o título; se puede repetir")

    s = sub.add_parser("exportar", help="fase 4: JSON, Markdown, SQLite, MariaDB, «Mi biblioteca» y ZIP")
    s.add_argument("--sin-zip", action="store_true", help="no crear los ZIP")

    s = sub.add_parser("todo", help="fases 2, 3 y 4 seguidas")
    s.add_argument("--indexar", action="store_true", help="hacer antes también la fase 1")
    s.add_argument("--descargar", action="store_true", help="guardar antes el texto de las páginas del índice")
    s.add_argument("--motor", help="motor de traducción para esta vez")
    s.add_argument("--sin-zip", action="store_true")

    sub.add_parser("estado", help="resumen de lo hecho y de lo pendiente")

    s = sub.add_parser("probar-motor", help="traduce un texto de prueba")
    s.add_argument("texto", nargs="?", help="texto en inglés (si falta, uno de ejemplo)")
    s.add_argument("--motor")

    s = sub.add_parser("modelos", help="modelos de Argos: listar, instalar o desde-archivo RUTA")
    s.add_argument("accion", nargs="?", choices=("listar", "instalar", "desde-archivo"))
    s.add_argument("ruta", nargs="?")

    sub.add_parser("preparar", help="crea las carpetas y comprueba lo instalado")
    return p


def avisar_cambios(cfg) -> None:
    """Una vez, tras poner al día un config.toml antiguo."""
    if cfg.cambios:
        print(f"Tu config.toml se puso al día para la versión {__version__} "
              f"(copia del anterior: config.toml.antes-1.2.0):")
        for c in cfg.cambios:
            print(f"  · {c}")
        cfg.cambios = []


V3 = ("bonfyr_v3.py", "Menu-V3.bat", "Probar-V3.bat")


def retirar_complemento_v3(base: Path) -> list[str]:
    """El complemento V3 ya está dentro del programa: sus archivos se apartan (no se borran) a
    «complemento-v3-retirado/» para que solo quede iniciar.bat. Usarlo encima de esta versión fallaría."""
    presentes = [n for n in V3 if (base / n).is_file()]
    if not presentes:
        return []
    destino = base / "complemento-v3-retirado"
    destino.mkdir(exist_ok=True)
    movidos = []
    for nombre in presentes:
        final = destino / nombre
        if final.exists():
            final = destino / f"{Path(nombre).stem}-{os.getpid()}{Path(nombre).suffix}"
        try:
            (base / nombre).replace(final)
            movidos.append(nombre)
        except OSError:
            pass
    return movidos


def _parcheado() -> bool:
    """¿Lo abrió Menu-V3.bat (el complemento cambia las piezas del programa por las suyas)?"""
    from . import procesador, traductor
    return (traductor.Traductor.__name__ != "Traductor" or traductor.Protector.__name__ != "Protector"
            or procesador.Procesador.__name__ != "Procesador")


def ejecutar(orden: str, args, cfg=None) -> int:
    cfg = cfg or (cargar(args.config) if args.config else cargar())
    avisar_cambios(cfg)
    log = crear_registro(cfg.carpeta("registros"), orden, getattr(args, "detallado", False))
    try:
        return ORDENES[orden](cfg, log, args)
    except KeyboardInterrupt:
        log.warning("Interrumpido. Lo hecho hasta ahora quedó guardado.")
        return 130
    except Exception as e:
        from .traductor.motores import MotorNoDisponible
        if isinstance(e, (MotorNoDisponible, ErrorConfig)):
            log.error(str(e))
        else:
            log.error(f"Error: {e}")
            log.debug("detalle", exc_info=True)
        log.error(f"Detalle en {log.archivo}")  # type: ignore[attr-defined]
        return 1
    finally:
        cerrar_registro(log)


# ---------------------------------------------------------------------------- menú

def _preguntar(texto: str, defecto: str = "") -> str:
    try:
        r = input(texto).strip()
    except EOFError:
        raise SystemExit(0)
    return r or defecto


def _args(**valores) -> argparse.Namespace:
    base = dict(config=None, detallado=False, desde_archivo=None, profundidad=None, limite=0, forzar=False,
                motor=None, categoria=None, origen=None, sin_zip=False, indexar=False, descargar=False, texto=None,
                accion=None, ruta=None, defectuosas=False, entrada=None)
    base.update(valores)
    return argparse.Namespace(**base)


def _menu_wiki(cfg, args) -> None:
    """Opción 1: el índice de la wiki y, si quieres, la copia de sus páginas en tu PC."""
    from .descargas import pendientes_por_categoria
    from .indexador import cargar_indice

    indice = cargar_indice(cfg)
    actualizar = True
    if indice:
        fecha = indice["generado"][:16].replace("T", " ")
        resp = _preguntar(f"Ya tienes un índice ({indice['resumen']['paginas']} páginas, {fecha}). "
                          "Enter = usarlo · A = actualizarlo antes: ")
        actualizar = resp.lower().startswith("a")
    if actualizar:
        print("Lee la portada y las listas de la wiki (solo nombres y enlaces, con pausas entre pedidos).")
        ruta = _preguntar("Enter = descargar de la web · o escribe la ruta de una portada guardada (.html): ")
        if ejecutar("indexar", _args(desde_archivo=ruta.strip('"') or None, detallado=args.detallado), cfg) != 0:
            return
    faltan = pendientes_por_categoria(cfg)
    total = sum(faltan.values())
    if not total:
        print("\nYa tienes guardado en tu PC el texto de todas las páginas del índice.")
        return
    pausa = max(float(cfg["indexar"]["pausa_segundos"]), 0.5)
    print(f"\nPuedes guardar en tu PC el texto de {total} páginas (unos {formato_duracion(total * pausa)}) "
          "para que tu biblioteca no dependa de la wiki:")
    print("  " + " · ".join(f"{c} {faltan[c]}" for c in CATEGORIAS if faltan[c]))
    resp = _preguntar("Enter = todas · escribe categorías (p. ej. «clases» = clases y subclases) · N = ahora no: ")
    if resp.lower() in ("n", "no"):
        return
    categorias = [c for c in re.split(r"[\s,;]+", resp.lower()) if c] or None
    desconocidas = [c for c in categorias or [] if c not in CATEGORIAS]
    if desconocidas:
        print(f"No conozco: {', '.join(desconocidas)}. Las categorías son: {', '.join(CATEGORIAS)}.")
        return
    ejecutar("descargar", _args(categoria=categorias, detallado=args.detallado), cfg)


def menu(args) -> int:
    while True:
        try:
            cfg = cargar(args.config) if args.config else cargar()
        except ErrorConfig as e:
            print(f"\nError en la configuración: {e}")
            _preguntar("Corrige config.toml y pulsa Enter para reintentar (o cierra la ventana)… ")
            continue
        avisar_cambios(cfg)
        print()
        print("=" * 64)
        print(f"  Biblioteca D&D 5e · herramienta local {__version__}")
        print("=" * 64)
        print("  1. Fase 1 · La wiki: índice y copia de sus páginas en tu PC (dnd5e.wikidot.com)")
        print("  2. Fase 2 · Procesar mis archivos (carpeta «entrada»)")
        print("  3. Fase 3 · Traducir al español")
        print("  4. Fase 4 · Exportar (JSON, Markdown, SQLite, MariaDB y ZIP)")
        print("  5. Hacer 2, 3 y 4 seguidas")
        print("  6. Ver estado")
        print("  7. Probar el traductor con un texto")
        print("  8. Descargar el modelo del traductor opcional Argos (sin tarjeta gráfica)")
        print("  9. Abrir la carpeta «entrada»")
        print(" 10. Abrir la carpeta «salida»")
        print("  0. Salir")
        opcion = _preguntar("\nElige una opción: ")
        print()
        motor_cfg = cfg["traduccion"]["motor"]
        if opcion == "0":
            return 0
        if opcion == "1":
            _menu_wiki(cfg, args)
        elif opcion == "2":
            ejecutar("procesar", _args(detallado=args.detallado), cfg)
        elif opcion in ("3", "5"):
            motor = _preguntar(f"Motor (Enter = {motor_cfg}; otros: ollama, argos, libretranslate, diccionario): ", motor_cfg)
            if opcion == "3":
                resp = _preguntar("Enter = todas las pendientes · D = solo las defectuosas (con avisos o error) · "
                                  "un número = cuántas · o el nombre de una entrada para probarla (p. ej. spell:fireball): ")
                if resp.lower() in ("d", "defectuosas"):
                    valores = dict(defectuosas=True)
                elif resp.isdigit():
                    valores = dict(limite=int(resp))
                elif resp:
                    valores = dict(entrada=[resp])
                else:
                    valores = {}
                ejecutar("traducir", _args(motor=motor, detallado=args.detallado, **valores), cfg)
            else:
                ejecutar("todo", _args(motor=motor, detallado=args.detallado), cfg)
        elif opcion == "4":
            ejecutar("exportar", _args(detallado=args.detallado), cfg)
        elif opcion == "6":
            ejecutar("estado", _args(), cfg)
        elif opcion == "7":
            texto = _preguntar("Texto en inglés (Enter = uno de ejemplo): ")
            motor = _preguntar(f"Motor (Enter = {motor_cfg}): ", motor_cfg)
            ejecutar("probar-motor", _args(texto=texto or None, motor=motor), cfg)
        elif opcion == "8":
            ruta = _preguntar("Enter = descargar de internet · o escribe la ruta de un .argosmodel ya descargado: ")
            if ruta:
                ejecutar("modelos", _args(accion="desde-archivo", ruta=ruta.strip('"')), cfg)
            else:
                ejecutar("modelos", _args(accion="instalar"), cfg)
        elif opcion == "9":
            _abrir(cfg.ruta("entrada"))
            continue
        elif opcion == "10":
            _abrir(cfg.ruta("salida"))
            continue
        else:
            print("Opción no válida.")
            continue
        _preguntar("\nPulsa Enter para volver al menú… ")


def main(argv: list[str] | None = None) -> int:
    preparar_consola()
    if _parcheado():
        print("Esta versión ya trae dentro las mejoras del complemento V3. Abre iniciar.bat "
              "(Menu-V3.bat y Probar-V3.bat ya no hacen falta: para probar una entrada, opción 3 y escribe spell:fireball).")
        return 2
    args = crear_parser().parse_args(argv)
    from .config import BASE
    base = Path(args.config).expanduser().resolve().parent if args.config else BASE
    movidos = retirar_complemento_v3(base)
    if movidos:
        print(f"El complemento V3 ya está dentro del programa: aparté {', '.join(movidos)} en la carpeta "
              "«complemento-v3-retirado» (puedes borrarla). Desde ahora solo hace falta iniciar.bat.")
    if not args.orden:
        try:
            return menu(args)
        except KeyboardInterrupt:
            return 0
    try:
        return ejecutar(args.orden, args)
    except ErrorConfig as e:
        print(f"Error en la configuración: {e}", file=sys.stderr)
        return 2
