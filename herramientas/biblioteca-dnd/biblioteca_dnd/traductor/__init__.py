"""Fase 3 · Traducción local por lotes.

* Lee «trabajo/entradas/**.md» y escribe «trabajo/traducidas/<categoría>/<id>.md».
* Respeta el diccionario de D&D, las cifras y las distancias en pies (ver proteccion.py).
* Cada frase traducida se guarda al momento en «trabajo/memoria-traduccion.sqlite»: si se corta,
  vuelve a ejecutar «traducir» y sigue donde iba. Las entradas ya traducidas (y sin cambios)
  se saltan; usa --forzar para repetirlas.
* Si el motor estropea una frase (pierde o repite marcadores, la deja en inglés o cambia cifras), se
  rescata oración por oración; lo que no se puede rescatar queda en inglés con un aviso.
* Errores y avisos (cifras, dados o distancias que faltan, metros, marcadores perdidos) van al registro
  y a la cabecera de cada entrada («revisar: true»), y a «registros/avisos-traduccion.md».
  «traducir --defectuosas» repite solo esas entradas; «traducir --entrada spell:fireball», solo una.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from collections import Counter

from ..glosario import Glosario
from ..modelo import Entrada, listar_entradas
from ..registro import Progreso
from ..util import ahora_iso, escribir_json, escribir_texto, leer_json, slug, tiene_letras
from .markdown_seg import Unidad, reensamblar, segmentar
from .memoria import Memoria
from .motores import MotorNoDisponible, crear_motor
from .oraciones import dividir_oraciones
from .proteccion import Protector, cargar_reglas_extra
from .verificacion import comparar

# 2 = reglas de la versión 1.2.0 (áreas, radios, duraciones, daño, salvaciones, campos; marcadores [n]).
VERSION_PROTECCION = "2"
# Sube cuando cambia cómo se arma una entrada traducida (p. ej. el título): se rehacen las entradas,
# pero las frases siguen saliendo de la memoria (que solo depende de VERSION_PROTECCION y del motor).
VERSION_ENTRADA = "3"
IGNORAR_CIFRAS = re.compile(r"\]\([^)]*\)|https?://\S+|<!--.*?-->")
NIVEL = re.compile(r"^(\d+)(?:st|nd|rd|th)[ -]level$", re.I)
DADOS = re.compile(r"(?<![\w/])(\d*)d(\d+)(?:\s*([+−-])\s*(\d+))?(?![\w/])", re.I)
PIES_EN = re.compile(r"(?<![\w/.,])(\d[\d,]*)(?:/(\d[\d,]*))?\s*(?:[-‑–]\s*)?(?:feet|foot|ft\b)", re.I)
PIES_ES = re.compile(r"(?<![\w/.,])(\d[\d.]*)(?:/(\d[\d.]*))?\s*pies?\b", re.I)
METRICO_ES = re.compile(r"\b(?:[Mm]etros?|[Kk]il[oó]metros?|[Cc]ent[ií]metros?|[Kk]ilogramos?|[Kk]ilos?|kg|km|cm)\b"
                        r"|(?<=\d)\s?m\b")
METRICO_EN = re.compile(r"\b(?:meters?|metres?|kilometers?|kilometres?|centimeters?|kilograms?|kg|km|cm)\b", re.I)
PALABRAS_EN = set("the and of to you your a an in is that it its for on with as can this be or if each are must "
                  "when at by from has have not which who their they".split())
INICIO_ESTRUCTURA = re.compile(r"^(#{1,6}\s|[-+*]\s|\d{1,3}[.)]\s|>\s?)")
ESTRUCTURA = {"encabezados": re.compile(r"^\s{0,3}#{1,6}\s"),
              "elementos de lista": re.compile(r"^\s*(?:[-*+]|\d{1,3}[.)])\s"),
              "filas de tabla": re.compile(r"^\s*\|")}


class Traductor:
    def __init__(self, cfg, log: logging.Logger, motor: str | None = None):
        if type(self).__name__ == "TraduccionV3":
            raise RuntimeError("El complemento V3 ya está dentro del programa: usa iniciar.bat "
                               "(opción 3 y escribe spell:fireball para probar una entrada).")
        self.cfg = cfg
        self.log = log
        self.nombre_motor = motor or cfg["traduccion"]["motor"]
        self.motor = crear_motor(self.nombre_motor, cfg, log)
        opciones = cfg["motores"][self.nombre_motor]
        carpeta = cfg.ruta("diccionario")
        self.glosario = Glosario.cargar(carpeta)
        self.protector = Protector(
            self.glosario, formato=opciones.get("marcador", "[{n}]"),
            modo_enfasis="en_linea" if self.motor.es_llm else "partes",
            enmascarar_terminos=bool(opciones.get("enmascarar_terminos", True)),
            mostrar_original=cfg["traduccion"]["mostrar_original"],
            miles_con_punto=bool(cfg["traduccion"].get("miles_con_punto", True)),
            mecanicas_extra=cargar_reglas_extra(carpeta, "mecanicas.json"),
            correcciones_extra=cargar_reglas_extra(carpeta, "correcciones.json"),
            proteger_reglas=bool(cfg["traduccion"].get("proteger_reglas", True)),
            proteger_campos=bool(cfg["traduccion"].get("proteger_campos", True)),
        )
        self.memoria: Memoria | None = None
        self.firma = ""
        self.firma_estado = ""
        self.reintentos = int(cfg["traduccion"].get("reintentos", 2))
        # Segunda oportunidad («traducir --defectuosas»): lo que falla se vuelve a pedir al motor (sin
        # memoria) y, en Ollama, con algo de variación para que no salga exactamente lo mismo.
        self.reintento = False
        self._vistos: set[str] = set()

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

    def _mt(self, textos: list[str], pares: list[list], memoria: bool = True, variar: bool = False) -> list[str]:
        """Traduce con la memoria: lo ya traducido sale de ahí; lo nuevo se pide al motor y se guarda.
        memoria=False vuelve a pedirlo al motor (segunda oportunidad)."""
        resultados: list[str | None] = [None] * len(textos)
        claves = [t if not pares[i] else t + "\x00" + json.dumps(pares[i], ensure_ascii=False) for i, t in enumerate(textos)]
        faltan = []
        for i, clave in enumerate(claves):
            r = self.memoria.obtener(self.firma, clave) if memoria else None
            if r is None:
                faltan.append(i)
            else:
                resultados[i] = r
        lote = 16 if not self.motor.es_llm else 1
        self.motor.variar = variar
        try:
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
        finally:
            self.motor.variar = False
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
        verificar = self.cfg["traduccion"].get("verificar_cifras", True)
        finales = []
        for i, p in enumerate(protegidos):
            salida = mt.get(i, p.texto)
            final, problemas = self.protector.restaurar(salida, p)
            if problemas or (i in mt and self._eco(p.texto, salida)):
                final = self._rescate(p, avisos)
            elif verificar and (aviso := comparar(p.original, final, IGNORAR_CIFRAS)):
                final = self._rescate(p, avisos, previa=final, aviso=aviso)
            finales.append(final)
        return finales

    def _rescate(self, p, avisos: list[str], previa: str | None = None, aviso: str = "") -> str:
        """El motor estropeó la frase (perdió o repitió marcadores, la dejó en inglés o cambió cifras):
        se traduce oración por oración. Cada oración prueba 1) con sus marcadores, 2) sin cursivas ni
        enlaces y 3) sin protección, y solo se acepta si pasa las comprobaciones (cifras, dados, pies,
        sin metros). Si nada sirve, esa oración queda en inglés con un aviso. Con «previa» (solo fallaban
        las cifras) se acepta únicamente si todas las oraciones salen bien con sus marcadores; si no,
        queda la traducción anterior con el aviso."""
        oraciones = dividir_oraciones(p.texto)
        # Con una sola oración, el mismo texto daría lo mismo (memoria o modelo sin variación).
        con_marcadores = len(oraciones) > 1 or self.reintento
        if previa is not None and not con_marcadores:
            avisos.append(f"«{_corto(p.original)}»: {aviso}")
            return previa
        partes, formas = [], Counter()
        for o in oraciones:
            try:
                r, forma = self._oracion(o, p, con_marcadores, solo_marcadores=previa is not None)
            except MotorNoDisponible:
                raise
            except Exception as e:
                self.log.debug(f"    rescate: el motor falló ({e})")
                r, forma = None, ""
            if r is None:
                if previa is not None:
                    avisos.append(f"«{_corto(p.original)}»: {aviso}")
                    return previa
                r, forma = self.protector.ingles(o, p.marcadores), "ingles"
                avisos.append(f"«{_corto(r)}»: oración sin traducir (queda en inglés para revisar)")
            partes.append(r)
            formas[forma] += 1
        if formas["simple"]:
            avisos.append(f"«{_corto(p.original)}»: {formas['simple']} oración(es) sin cursivas ni enlaces "
                          "(formato simplificado)")
        if formas["libre"]:
            avisos.append(f"«{_corto(p.original)}»: {formas['libre']} oración(es) traducida(s) sin protección "
                          "(revisa términos y nombres)")
        self.log.debug(f"    rescate por oraciones ({len(oraciones)}): {dict(formas)}")
        return " ".join(partes)

    def _oracion(self, o: str, p, con_marcadores: bool, solo_marcadores: bool = False) -> tuple[str | None, str]:
        """Una oración del texto protegido «o». Devuelve (traducción, cómo) o (None, "")."""
        ingles = self.protector.ingles(o, p.marcadores)
        memoria, variar = not self.reintento, self.reintento
        if con_marcadores:
            salida = self._mt([o], [self._pares(o)], memoria, variar)[0]
            final, problemas = self.protector.restaurar(salida, p, self.protector.ids(o))
            if not problemas and not self._eco(o, salida) and not self._problema(ingles, final):
                return final, "marcadores"
        if solo_marcadores:
            return None, ""
        simple = self.protector.proteger(ingles, set(self._vistos), en_parte=True)
        if tiene_letras(self.protector.re_marca.sub("", simple.texto)):
            salida = self._mt([simple.texto], [self._pares(simple.texto)], memoria, variar)[0]
            final, problemas = self.protector.restaurar(salida, simple)
            if not problemas and not self._eco(simple.texto, salida) and not self._problema(ingles, final):
                return final, "simple"
        salida = self._mt([ingles], [self._pares(ingles)], memoria, variar)[0]
        final = self.protector.pulir(salida)
        igual = getattr(self.motor, "traduce", True) and salida.strip().casefold() == ingles.strip().casefold()
        if not igual and not self._eco(ingles, salida) and not self._problema(ingles, final, estricto=True):
            return final, "libre"
        return None, ""

    def _eco(self, original: str, salida: str) -> bool:
        """¿Volvió el inglés tal cual? (el motor «diccionario» lo hace a propósito)."""
        return getattr(self.motor, "traduce", True) and sin_traducir(original, salida)

    def _problema(self, ingles: str, candidato: str, estricto: bool = False) -> str:
        """Por qué una traducción no sirve («» si sirve). «estricto»: sin protección, también se
        comprueban dados, distancias en pies y que no aparezcan metros ni kilos."""
        c = candidato.strip()
        if not c:
            return "vacía"
        if self._eco(ingles, c):
            return "sin traducir"
        n_en, n_es = len(ingles.split()), len(c.split())
        if n_es * 3 < n_en or n_es > n_en * 3 + 12:
            return "longitud muy distinta"
        if self.cfg["traduccion"].get("verificar_cifras", True):
            aviso = comparar(ingles, c, IGNORAR_CIFRAS)
            if aviso:
                return aviso
        if estricto:
            if PIES_EN.search(ingles) and (not re.search(r"\bpies?\b", c, re.I)
                                           or re.search(r"\b(?:feet|foot|ft)\b", c, re.I)):
                return "distancias sin «pies»"
            if METRICO_ES.search(c) and not METRICO_EN.search(ingles):
                return "aparecen metros o kilos"
            if dados(ingles) != dados(c):
                return "dados distintos"
        return ""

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
        self._vistos = vistos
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
            traducciones[i] = limpiar_unidad(unidades[i], _mayuscula_inicial(unidades[i].texto, texto))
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
        avisos += validar_entrada(entrada.contenido, contenido, self.cfg["traduccion"].get("verificar_cifras", True))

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


def limpiar_unidad(u: Unidad, texto: str) -> str:
    """La traducción de una unidad va en una sola línea y sin marcas que rompan la estructura del
    Markdown: sin saltos de línea, con «|» escapado en las celdas y sin viñetas o «#» añadidos."""
    t = re.sub(r"[ \t]*\n+[ \t]*", " ", texto).strip()
    if u.tipo == "celda":
        return re.sub(r"(?<!\\)\|", r"\\|", t)
    if u.tipo == "titulo":
        return re.sub(r"^#{1,6}\s+", "", t)
    if INICIO_ESTRUCTURA.match(t) and not INICIO_ESTRUCTURA.match(u.texto):
        if u.tipo in ("lista", "cita"):
            return INICIO_ESTRUCTURA.sub("", t, count=1)   # la viñeta ya está en la plantilla
        return "\\" + t                                      # un párrafo no debe volverse lista
    return t


def _palabras(texto: str) -> list[str]:
    return re.findall(r"[a-záéíóúüñ']+", re.sub(r"\[\d+\]|⟦\d+⟧", " ", texto.lower()))


def sin_traducir(original: str, traducido: str) -> bool:
    """¿El motor devolvió el inglés tal cual? Solo cuenta en frases de al menos 4 palabras con
    palabras inglesas comunes (una lista de nombres propios puede quedar igual)."""
    a = _palabras(original)
    return len(a) >= 4 and len(set(a) & PALABRAS_EN) >= 2 and a == _palabras(traducido)


def dados(texto: str) -> Counter:
    """«2d6 + 3», «1d8+2», «d20» → Counter normalizado (sin espacios)."""
    texto = IGNORAR_CIFRAS.sub(" ", texto)
    return Counter(f"{m[1]}d{m[2]}" + (f"{'-' if m[3] in '−-' else '+'}{m[4]}" if m[3] else "")
                   for m in DADOS.finditer(texto))


def _distancias(texto: str, patron: re.Pattern, separador: str) -> Counter:
    texto = IGNORAR_CIFRAS.sub(" ", texto)
    numeros: Counter = Counter()
    for m in patron.finditer(texto):
        for g in (m[1], m[2]):
            if g:
                numeros[g.replace(separador, "").lstrip("0") or "0"] += 1
    return numeros


def validar_entrada(original: str, traducido: str, cifras: bool = True) -> list[str]:
    """Comprobaciones de la entrada completa: que estén todos los dados y distancias del original
    (en pies), que no aparezcan metros ni kilos y que no cambie la estructura (encabezados, listas,
    filas de tabla). Vale para cualquier categoría: no hay reglas para una entrada concreta."""
    avisos = []
    if cifras:
        faltan = dados(original) - dados(traducido)
        if faltan:
            avisos.append("faltan dados: " + ", ".join(sorted(faltan.elements())))
        faltan = _distancias(original, PIES_EN, ",") - _distancias(traducido, PIES_ES, ".")
        if faltan:
            avisos.append("faltan distancias en pies: " + ", ".join(
                f"{n} pies" for n in sorted(faltan.elements(), key=lambda x: (len(x), x))))
        if METRICO_ES.search(traducido) and not METRICO_EN.search(original):
            avisos.append("aparecen metros o kilos: el traductor cambió las unidades")
    lineas_a, lineas_b = original.split("\n"), traducido.split("\n")
    for nombre, patron in ESTRUCTURA.items():
        a = sum(1 for l in lineas_a if patron.match(l))
        b = sum(1 for l in lineas_b if patron.match(l))
        if a != b:
            avisos.append(f"cambió el número de {nombre} ({a} → {b})")
    return avisos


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

def elegir_entradas(archivos: list, nombres: list[str]) -> tuple[list, list[str]]:
    """«spell:fireball», «conjuros/spell-fireball», «spell-fireball» o «Fireball» → sus archivos."""
    datos = [(ruta, Entrada.desde_archivo(ruta)) for ruta in archivos]
    elegidas, no_encontradas = [], []
    for nombre in nombres:
        buscado = nombre.strip().strip('"').strip()
        clave = buscado.lower().replace("\\", "/")
        como_id = slug(buscado)
        encontradas = [r for r, e in datos if e.clave.lower() == clave or e.id == clave]
        encontradas = encontradas or [r for r, e in datos if e.id == como_id
                                      or (e.url and e.url.rstrip("/").lower().endswith("/" + clave))]
        encontradas = encontradas or [r for r, e in datos if buscado.lower() in
                                      (e.titulo.lower(), (e.titulo_original or "").lower())]
        if not encontradas:
            no_encontradas.append(buscado)
        for r in encontradas:
            if r not in elegidas:
                elegidas.append(r)
    return elegidas, no_encontradas


def traducir(cfg, log: logging.Logger, motor: str | None = None, forzar: bool = False, limite: int = 0,
             categorias: list[str] | None = None, defectuosas: bool = False,
             entradas: list[str] | None = None) -> dict:
    """defectuosas: solo las entradas con avisos o error (segunda oportunidad para lo que falló).
    entradas: solo esas (por clave, id, página de la wiki o título), aunque ya estén traducidas."""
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
    if entradas:
        archivos, no_encontradas = elegir_entradas(archivos, entradas)
        for nombre in no_encontradas:
            log.warning(f"  No encuentro la entrada «{nombre}». Escribe su página de la wiki (spell:fireball), "
                        "su clave (conjuros/spell-fireball) o su título en inglés.")
        if not archivos:
            return {"traducidas": 0, "error": "entrada no encontrada"}

    t = Traductor(cfg, log, motor)
    t.reintento = defectuosas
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
        if entradas:
            pass  # las elegidas se traducen siempre
        elif defectuosas:
            if previo.get("estado") not in ("avisos", "error"):
                continue
        elif (not forzar and salida.exists() and previo.get("hash") == entrada.hash
                and previo.get("firma") == t.firma_estado and previo.get("estado") in ("ok", "avisos")):
            continue
        pendientes.append(entrada)
    ya = len(archivos) - len(pendientes)
    if limite:
        pendientes = pendientes[:limite]
    if entradas:
        log.info(f"  {len(pendientes)} entrada(s) elegida(s): {', '.join(e.clave for e in pendientes)}")
    elif defectuosas:
        log.info(f"  {len(pendientes)} entradas con avisos o error para repetir (segunda oportunidad)")
    else:
        log.info(f"  {len(archivos)} entradas · {ya} ya traducidas · {len(pendientes)} por traducir ahora")
    if not pendientes:
        t.cerrar()
        if defectuosas:
            log.info("  No hay entradas con avisos ni errores.")
        return {"traducidas": 0, "ya_traducidas": ya}

    palabras = [max(1, len(e.contenido.split())) for e in pendientes]
    log.info(f"  {sum(palabras):,} palabras en total".replace(",", "."))
    progreso = Progreso(len(pendientes), log, cada_segundos=0, pesos=palabras, unidad="palabras")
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
                if entradas and len(pendientes) == 1:
                    _mostrar(log, nueva, avisos, destino / nueva.categoria / f"{nueva.id}.md")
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
    velocidad = progreso.velocidad_media()
    log.info(f"Traducción lista en {progreso.duracion()}{f' ({velocidad})' if velocidad else ''}: "
             f"{cuenta['ok']} sin avisos, {cuenta['avisos']} con avisos (marcadas «revisar»), {cuenta['error']} con error.")
    log.info(f"  {destino}")
    if todas_las_advertencias:
        log.info(f"  Avisos: {cfg.ruta('registros') / 'avisos-traduccion.md'}")
    if (cuenta["avisos"] or cuenta["error"]) and not entradas:
        log.info("  Para repetir solo esas: menú 3 → D, o «iniciar.bat traducir --defectuosas».")
    return cuenta


def _mostrar(log: logging.Logger, nueva: Entrada, avisos: list[str], ruta) -> None:
    """Prueba de una sola entrada: el resultado en pantalla (y dónde quedó guardado)."""
    log.info("")
    log.info("-" * 64)
    for linea in nueva.contenido.strip().splitlines():
        log.info(linea)
    log.info("-" * 64)
    log.info(f"Avisos del programa: {len(avisos)}")
    for a in avisos:
        log.info(f"  - {a}")
    log.info(f"Guardada en {ruta}")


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
