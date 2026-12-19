"""Fase 3 · Traducción local por lotes.

* Lee «trabajo/entradas/**.md» y escribe «trabajo/traducidas/<categoría>/<id>.md».
* Respeta el diccionario de D&D, las cifras y las distancias en pies (ver proteccion.py).
* Cada frase traducida se guarda al momento en «trabajo/memoria-traduccion.sqlite»: si se corta,
  vuelve a ejecutar «traducir» y sigue donde iba. Las entradas ya traducidas (y sin cambios)
  se saltan; usa --forzar para repetirlas.
* Errores y avisos (cifras distintas, marcadores perdidos) van al registro y a la cabecera de
  cada entrada («revisar: true»), y a «registros/avisos-traduccion.md».
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import time

from ..glosario import Glosario
from ..modelo import Entrada, listar_entradas
from ..registro import Progreso
from ..util import ahora_iso, escribir_json, escribir_texto, leer_json, tiene_letras
from .markdown_seg import reensamblar, segmentar
from .memoria import Memoria
from .motores import MotorNoDisponible, crear_motor
from .proteccion import Protector, cargar_reglas_extra
from .verificacion import comparar

VERSION_PROTECCION = "1"
# Sube cuando cambia cómo se arma una entrada traducida (p. ej. el título): se rehacen las entradas,
# pero las frases siguen saliendo de la memoria (que solo depende de VERSION_PROTECCION y del motor).
VERSION_ENTRADA = "2"
IGNORAR_CIFRAS = re.compile(r"\]\([^)]*\)|https?://\S+|<!--.*?-->")
NIVEL = re.compile(r"^(\d+)(?:st|nd|rd|th)[ -]level$", re.I)


class Traductor:
    def __init__(self, cfg, log: logging.Logger, motor: str | None = None):
        self.cfg = cfg
        self.log = log
        self.nombre_motor = motor or cfg["traduccion"]["motor"]
        self.motor = crear_motor(self.nombre_motor, cfg, log)
        opciones = cfg["motores"][self.nombre_motor]
        carpeta = cfg.ruta("diccionario")
        self.glosario = Glosario.cargar(carpeta)
        self.protector = Protector(
            self.glosario, formato=opciones.get("marcador", "⟦{n}⟧"),
            modo_enfasis="en_linea" if self.motor.es_llm else "partes",
            enmascarar_terminos=bool(opciones.get("enmascarar_terminos", True)),
            mostrar_original=cfg["traduccion"]["mostrar_original"],
            miles_con_punto=bool(cfg["traduccion"].get("miles_con_punto", True)),
            mecanicas_extra=cargar_reglas_extra(carpeta, "mecanicas.json"),
            correcciones_extra=cargar_reglas_extra(carpeta, "correcciones.json"),
        )
        self.memoria: Memoria | None = None
        self.firma = ""
        self.firma_estado = ""
        self.reintentos = int(cfg["traduccion"].get("reintentos", 2))

    def preparar(self) -> None:
        self.motor.preparar()
        self.firma = f"{self.motor.firma()}|p{VERSION_PROTECCION}|{self.protector.formato}"
        # Las entradas se rehacen si cambia el diccionario o la configuración de traducción
        # (las frases ya traducidas salen de la memoria, así que es rápido).
        huella = hashlib.sha1()
        carpeta = self.cfg.ruta("diccionario")
        for nombre in ("dnd5e-es.json", "personal.json", "mecanicas.json", "correcciones.json"):
            ruta = carpeta / nombre
            if ruta.exists():
                huella.update(ruta.read_bytes())
        huella.update(json.dumps(self.cfg["traduccion"], sort_keys=True).encode())
        self.firma_estado = f"{self.firma}|e{VERSION_ENTRADA}|d{huella.hexdigest()[:12]}"
        self.memoria = Memoria(self.cfg.carpeta("trabajo") / "memoria-traduccion.sqlite", guardar_cada=20)

    def cerrar(self) -> None:
        if self.memoria:
            self.memoria.cerrar()
            self.memoria = None
        self.motor.cerrar()

    # .................................................................. traducción con memoria

    def _mt(self, textos: list[str], pares: list[list]) -> list[str]:
        resultados: list[str | None] = [None] * len(textos)
        claves = [t if not pares[i] else t + "\x00" + json.dumps(pares[i], ensure_ascii=False) for i, t in enumerate(textos)]
        faltan = []
        for i, clave in enumerate(claves):
            r = self.memoria.obtener(self.firma, clave)
            if r is None:
                faltan.append(i)
            else:
                resultados[i] = r
        lote = 16 if not self.motor.es_llm else 1
        for k in range(0, len(faltan), lote):
            grupo = faltan[k:k + lote]
            for intento in range(self.reintentos + 1):
                try:
                    salida = self.motor.traducir([textos[i] for i in grupo], [pares[i] for i in grupo])
                    break
                except Exception as e:
                    if intento == self.reintentos:
                        raise
                    self.log.warning(f"    El motor falló ({e}); reintento {intento + 1} de {self.reintentos}…")
                    time.sleep(2 * (intento + 1))
            for i, s in zip(grupo, salida):
                resultados[i] = s
                self.memoria.guardar(self.firma, claves[i], s)
        self.memoria.confirmar()
        return [r if r is not None else "" for r in resultados]

    def _pares(self, texto: str) -> list:
        if not self.motor.es_llm:
            return []
        return [(t.en, t.es) for t in self.glosario.relevantes(texto)]

    def _traducir_protegidos(self, protegidos: list, avisos: list[str]) -> list[str]:
        marca = self.protector.re_marca
        necesitan = [i for i, p in enumerate(protegidos) if tiene_letras(marca.sub("", p.texto))]
        mt = dict(zip(necesitan, self._mt([protegidos[i].texto for i in necesitan],
                                          [self._pares(protegidos[i].texto) for i in necesitan])))
        finales = []
        for i, p in enumerate(protegidos):
            final, faltan = self.protector.restaurar(mt.get(i, p.texto), p)
            if faltan:
                final = self._rescate(p, avisos)
            if self.cfg["traduccion"].get("verificar_cifras", True):
                aviso = comparar(p.original, final, IGNORAR_CIFRAS)
                if aviso:
                    avisos.append(f"«{_corto(p.original)}»: {aviso}")
            finales.append(final)
        return finales

    def _rescate(self, p, avisos: list[str]) -> str:
        """El motor perdió marcadores: se intenta sin cursivas ni enlaces; si no, queda el original."""
        simple = self.protector.proteger(p.original, set(), en_parte=True)
        try:
            salida = self.motor.traducir([simple.texto], [self._pares(simple.texto)])[0]
        except Exception as e:
            avisos.append(f"«{_corto(p.original)}»: sin traducir (el motor falló: {e})")
            return p.original
        final, faltan = self.protector.restaurar(salida, simple)
        if faltan:
            avisos.append(f"«{_corto(p.original)}»: sin traducir (el motor borró marcadores)")
            return p.original
        avisos.append(f"«{_corto(p.original)}»: traducido sin cursivas ni enlaces (formato simplificado)")
        return final

    # .................................................................. una entrada

    def _proteger_titulo(self, texto: str):
        """El título lleva al final su original completo: sin «(Original)» de cada nombre por dentro."""
        previo = self.protector.mostrar_original
        self.protector.mostrar_original = "nunca"
        try:
            return self.protector.proteger(texto, set())
        finally:
            self.protector.mostrar_original = previo

    def _corto_titulo(self, texto: str) -> str:
        if not texto:
            return ""
        m = NIVEL.match(texto.strip())
        if m:
            return f"Nivel {m.group(1)}"
        return self.glosario.titulo(texto)

    def traducir_entrada(self, entrada: Entrada) -> tuple[Entrada, list[str]]:
        destino = self.cfg["general"]["idioma_destino"]
        avisos: list[str] = []
        if entrada.idioma == destino:
            copia = Entrada.desde_texto(entrada.a_texto())
            copia.extra.update({"traducido": ahora_iso(), "motor": "ya estaba en español"})
            return copia, avisos
        vistos: set[str] = set()
        mostrar = self.protector.mostrar_original
        plantilla, unidades = segmentar(entrada.contenido)
        titulo_es = self._corto_titulo(entrada.titulo)

        # 1. Unidades que son un término completo del diccionario (títulos, celdas, elementos).
        directas: dict[int, str] = {}
        indice_h1 = None
        for i, u in enumerate(unidades):
            if u.tipo == "titulo" and indice_h1 is None and u.texto.strip() == entrada.titulo.strip():
                indice_h1 = i
            if u.tipo in ("titulo", "celda", "lista"):
                r = self.glosario.exacto(u.texto, preferir="nombre" if u.tipo == "titulo" else "termino")
                if r:
                    directas[i] = r[0] if not u.texto.rstrip().endswith(":") else r[0] + ":"
        # 2. Protección (en orden, para «Bola de fuego (Fireball)» solo la primera vez).
        protegidos, pendientes = [], []
        for i, u in enumerate(unidades):
            if i in directas:
                continue
            if i == indice_h1:
                protegidos.append(self._proteger_titulo(u.texto))
            else:
                protegidos.append(self.protector.proteger(u.texto, vistos))
            pendientes.append(i)
        # 3. Cursivas, negritas y enlaces que se traducen aparte (modo «partes»).
        partes = []
        for p in protegidos:
            for m in p.marcadores:
                if m.sub and not self.protector.resolver_exacto(m, vistos):
                    partes.append(m)
        if partes:
            sub = [self.protector.proteger(m.sub, vistos, en_parte=True) for m in partes]
            for m, texto in zip(partes, self._traducir_protegidos(sub, avisos)):
                m.resuelto = texto
        # 4. Las unidades.
        traducciones = [""] * len(unidades)
        for i, texto in directas.items():
            traducciones[i] = texto
        for i, texto in zip(pendientes, self._traducir_protegidos(protegidos, avisos)):
            traducciones[i] = _mayuscula_inicial(unidades[i].texto, texto)
        # 5. Título de la entrada.
        if not titulo_es:
            if indice_h1 is not None:
                titulo_es = traducciones[indice_h1]
            else:
                titulo_es = self._traducir_protegidos([self._proteger_titulo(entrada.titulo)], avisos)[0]
        titulo_es = (titulo_es or entrada.titulo).strip()
        if indice_h1 is not None:
            traducciones[indice_h1] = titulo_es
            if mostrar != "nunca" and titulo_es.lower() != entrada.titulo.lower():
                traducciones[indice_h1] = f"{titulo_es} ({entrada.titulo})"
        contenido = reensamblar(plantilla, traducciones)

        # 6. Metadatos.
        sub_es = ""
        if entrada.subcategoria:
            sub_es = self._corto_titulo(entrada.subcategoria) or self._traducir_protegidos(
                [self.protector.proteger(entrada.subcategoria, set())], [])[0]
        fuente_es = self.glosario.titulo(entrada.fuente) if entrada.fuente else ""
        nueva = Entrada.desde_texto(entrada.a_texto())
        nueva.titulo = titulo_es
        nueva.titulo_original = entrada.titulo_original or entrada.titulo
        nueva.subcategoria = sub_es or entrada.subcategoria
        if sub_es and sub_es != entrada.subcategoria:
            nueva.extra["subcategoria_original"] = entrada.subcategoria
        if fuente_es:
            nueva.fuente = fuente_es
            nueva.extra["fuente_original"] = entrada.fuente
        nueva.contenido = contenido
        nueva.idioma = destino
        nueva.extra.update({"traducido": ahora_iso(), "motor": self.motor.firma(),
                            "revisar": bool(avisos), "avisos": avisos[:50]})
        return nueva, avisos


INICIO_MARCAS = re.compile(r"^[\s*_\[(«\"'¡¿]*")


def _mayuscula_inicial(original: str, traducido: str) -> str:
    """«*1st-level evocation*» → «*Evocación de nivel 1*»: si el original no empezaba en minúscula,
    la traducción tampoco (sin contar cursivas, negritas ni corchetes)."""
    a = INICIO_MARCAS.match(original).end()
    if a >= len(original) or original[a].islower():
        return traducido
    b = INICIO_MARCAS.match(traducido).end()
    if b < len(traducido) and traducido[b].islower():
        return traducido[:b] + traducido[b].upper() + traducido[b + 1:]
    return traducido


def _corto(texto: str, n: int = 70) -> str:
    texto = " ".join(texto.split())
    return texto if len(texto) <= n else texto[: n - 1] + "…"


# ---------------------------------------------------------------------------- orquestación

def traducir(cfg, log: logging.Logger, motor: str | None = None, forzar: bool = False, limite: int = 0,
             categorias: list[str] | None = None) -> dict:
    trabajo = cfg.carpeta("trabajo")
    origen = trabajo / "entradas"
    destino = trabajo / "traducidas"
    ruta_estado = trabajo / "estado-traduccion.json"
    estado = leer_json(ruta_estado, {}) or {}
    estado.setdefault("entradas", {})

    archivos = listar_entradas(origen)
    if categorias:
        archivos = [a for a in archivos if a.parent.name in categorias]
    if not archivos:
        log.info("No hay entradas para traducir. Primero ejecuta la fase 2 (procesar).")
        return {"traducidas": 0}

    t = Traductor(cfg, log, motor)
    log.info(f"Fase 3 · Traducción con el motor «{t.nombre_motor}» · diccionario: {len(t.glosario)} términos")
    try:
        t.preparar()
    except MotorNoDisponible as e:
        log.error(f"No se puede traducir: {e}")
        return {"error": str(e)}

    pendientes = []
    for ruta in archivos:
        entrada = Entrada.desde_archivo(ruta)
        previo = estado["entradas"].get(entrada.clave, {})
        salida = destino / entrada.categoria / f"{entrada.id}.md"
        if (not forzar and salida.exists() and previo.get("hash") == entrada.hash
                and previo.get("firma") == t.firma_estado and previo.get("estado") in ("ok", "avisos")):
            continue
        pendientes.append(entrada)
    ya = len(archivos) - len(pendientes)
    if limite:
        pendientes = pendientes[:limite]
    log.info(f"  {len(archivos)} entradas · {ya} ya traducidas · {len(pendientes)} por traducir ahora")
    if not pendientes:
        t.cerrar()
        return {"traducidas": 0, "ya_traducidas": ya}

    progreso = Progreso(len(pendientes), log, cada_segundos=0)
    cuenta = {"ok": 0, "avisos": 0, "error": 0}
    errores_seguidos = 0
    todas_las_advertencias = []
    try:
        for entrada in pendientes:
            inicio = time.monotonic()
            try:
                nueva, avisos = t.traducir_entrada(entrada)
                escribir_texto(destino / nueva.categoria / f"{nueva.id}.md", nueva.a_texto())
                tipo = "avisos" if avisos else "ok"
                estado["entradas"][entrada.clave] = {
                    "hash": entrada.hash, "firma": t.firma_estado, "estado": tipo, "avisos": len(avisos),
                    "fecha": ahora_iso(), "error": "",
                }
                cuenta[tipo] += 1
                errores_seguidos = 0
                if avisos:
                    todas_las_advertencias.append((entrada.clave, avisos))
                    for a in avisos:
                        log.debug(f"    aviso {entrada.clave}: {a}")
                segundos = time.monotonic() - inicio
                marca = f" · {len(avisos)} aviso(s)" if avisos else ""
                progreso.avanzar(f"{entrada.clave} → {nueva.titulo} ({segundos:.1f} s{marca})", forzar=True)
            except MotorNoDisponible:
                raise
            except Exception as e:
                cuenta["error"] += 1
                errores_seguidos += 1
                estado["entradas"][entrada.clave] = {
                    "hash": entrada.hash, "firma": t.firma_estado, "estado": "error", "avisos": 0,
                    "fecha": ahora_iso(), "error": str(e),
                }
                log.error(f"  ERROR en {entrada.clave}: {e}")
                log.debug("detalle", exc_info=True)
                progreso.avanzar(f"{entrada.clave} (error)", forzar=True)
                if errores_seguidos >= 5:
                    log.error("  Cinco errores seguidos: se detiene la traducción. Revisa el motor y vuelve a intentar.")
                    break
            escribir_json(ruta_estado, estado)
    except KeyboardInterrupt:
        log.warning("")
        log.warning("Traducción en pausa. Lo traducido quedó guardado: vuelve a ejecutar «traducir» para seguir.")
    finally:
        escribir_json(ruta_estado, estado)
        t.cerrar()
        _escribir_avisos(cfg, todas_las_advertencias)

    log.info("")
    log.info(f"Traducción lista en {progreso.duracion()}: {cuenta['ok']} sin avisos, {cuenta['avisos']} con avisos "
             f"(marcadas «revisar»), {cuenta['error']} con error.")
    log.info(f"  {destino}")
    if todas_las_advertencias:
        log.info(f"  Avisos: {cfg.ruta('registros') / 'avisos-traduccion.md'}")
    return cuenta


def _escribir_avisos(cfg, lista) -> None:
    if not lista:
        return
    ruta = cfg.carpeta("registros") / "avisos-traduccion.md"
    previo = ruta.read_text(encoding="utf-8") if ruta.exists() else "# Avisos de traducción\n"
    lineas = [previo.rstrip(), "", f"## {ahora_iso()}", ""]
    for clave, avisos in lista:
        lineas.append(f"- **{clave}**")
        lineas += [f"  - {a}" for a in avisos[:20]]
    escribir_texto(ruta, "\n".join(lineas) + "\n")


def probar_motor(cfg, log: logging.Logger, texto: str, motor: str | None = None) -> str:
    """Traduce un texto de prueba con todo el proceso (diccionario, cifras, formato)."""
    t = Traductor(cfg, log, motor)
    t.preparar()
    try:
        entrada = Entrada(id="prueba", titulo="Prueba", categoria="varios", contenido=texto)
        nueva, avisos = t.traducir_entrada(entrada)
        for a in avisos:
            log.info(f"  aviso: {a}")
        return nueva.contenido
    finally:
        t.cerrar()
