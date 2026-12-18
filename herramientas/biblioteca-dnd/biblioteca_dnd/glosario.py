"""Diccionario personalizado de D&D 5e (inglés → español).

Formato de diccionario/dnd5e-es.json (y del opcional diccionario/personal.json, que manda):

{
  "secciones": [
    {"nombre": "reglas", "tipo": "termino", "coincidir": "minusculas", "uso": "texto",
     "entradas": [["saving throw", "tirada de salvación", "saving throws", "tiradas de salvación"]]}
  ]
}

* tipo «termino» (reglas, estados, habilidades…) o «nombre» (conjuros, objetos, clases…).
  Los nombres pueden mostrarse con el original: «Bola de fuego (Fireball)».
* coincidir «minusculas» (sin distinguir mayúsculas) o «exacto» (como está escrito).
* uso «texto» (se busca dentro de las frases) o «titulos» (solo títulos y nombres completos).
* palabra_suelta false: los nombres de una sola palabra («Light», «Shield») solo se usan cuando
  son el texto completo (título, cursiva, enlace, celda), nunca dentro de una frase.
* Cada entrada: [inglés, español] o [inglés, español, plural inglés, plural español]
  (o un objeto {"en", "es", "en_pl", "es_pl"}).
"""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

PALABRA = re.compile(r"(?<![\w'’-])[^\W\d_][\w'’-]*")
FINAL = re.compile(r"[\s.:;,!?]+$")


@dataclass(frozen=True)
class Termino:
    en: str
    es: str
    seccion: str
    tipo: str = "termino"
    coincidir: str = "minusculas"
    uso: str = "texto"
    palabra_suelta: bool = True
    en_pl: str = ""
    es_pl: str = ""

    @property
    def es_nombre(self) -> bool:
        return self.tipo == "nombre"


def _clave(texto: str) -> str:
    t = unicodedata.normalize("NFKC", texto).replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", t).strip().lower()


def _patron(texto: str, sensible: bool) -> re.Pattern:
    partes = [re.escape(p).replace("'", "['’]") for p in texto.split()]
    return re.compile(r"\s+".join(partes) + r"(?![\w'’-])", 0 if sensible else re.I)


MENORES = {"a", "an", "the", "of", "and", "or", "to", "in", "on", "with", "for", "from", "by", "at"}


def _en_titulo(original: str) -> bool:
    """«Advantage» o «Short Rest» (palabra suelta o todas con mayúscula), no «Constitution saving throw»."""
    palabras = [p for p in re.findall(r"[^\W\d_][\w'’-]*", original) if p.lower() not in MENORES]
    return len(palabras) <= 1 or all(p[0].isupper() for p in palabras)


def adaptar_mayuscula(es: str, original: str, es_nombre: bool) -> str:
    """Copia la mayúscula inicial del texto original («Advantage» → «Ventaja»)."""
    if not es or not original:
        return es
    if original[0].isupper() and es[0].islower() and _en_titulo(original):
        return es[0].upper() + es[1:]
    if original[0].islower() and es[0].isupper() and es_nombre:
        # «fireball» en cursiva dentro de una frase → «bola de fuego» (solo la inicial).
        return es[0].lower() + es[1:]
    return es


class Glosario:
    def __init__(self, terminos: list[Termino]):
        self.terminos = terminos
        self._exacto: dict[str, list[tuple[Termino, bool]]] = {}
        self._por_palabra: dict[str, list[tuple[re.Pattern, Termino, bool, int]]] = {}
        for t in terminos:
            for texto, plural in ((t.en, False), (t.en_pl, True)):
                if not texto:
                    continue
                self._exacto.setdefault(_clave(texto), []).append((t, plural))
                if t.uso != "texto":
                    continue
                if not t.palabra_suelta and len(texto.split()) == 1:
                    continue
                primera = PALABRA.match(texto)
                if not primera:
                    continue
                patron = _patron(texto, t.coincidir == "exacto")
                self._por_palabra.setdefault(_clave(primera.group(0)), []).append((patron, t, plural, len(texto)))
        for lista in self._por_palabra.values():
            lista.sort(key=lambda x: -x[3])

    def __len__(self) -> int:
        return len(self.terminos)

    # ------------------------------------------------------------------ carga

    @classmethod
    def cargar(cls, carpeta: Path, archivos=("dnd5e-es.json", "personal.json")) -> "Glosario":
        terminos: dict[tuple[str, str], Termino] = {}
        for nombre in archivos:
            ruta = Path(carpeta) / nombre
            if not ruta.exists():
                continue
            try:
                datos = json.loads(ruta.read_text(encoding="utf-8-sig"))
            except ValueError as e:
                raise ValueError(f"El diccionario {ruta.name} no es un JSON válido: {e}") from e
            for sec in datos.get("secciones", []):
                for e in sec.get("entradas", []):
                    if isinstance(e, dict):
                        en, es, en_pl, es_pl = e.get("en", ""), e.get("es", ""), e.get("en_pl", ""), e.get("es_pl", "")
                    else:
                        e = list(e) + ["", ""]
                        en, es, en_pl, es_pl = e[0], e[1], e[2], e[3]
                    if not en or not es:
                        continue
                    t = Termino(
                        en=en.strip(), es=es.strip(), seccion=sec.get("nombre", ""),
                        tipo=sec.get("tipo", "termino"), coincidir=sec.get("coincidir", "minusculas"),
                        uso=sec.get("uso", "texto"), palabra_suelta=bool(sec.get("palabra_suelta", True)),
                        en_pl=(en_pl or "").strip(), es_pl=(es_pl or "").strip(),
                    )
                    # El archivo personal (que se lee después) reemplaza al general.
                    terminos[(_clave(t.en), t.tipo)] = t
        return cls(list(terminos.values()))

    # ------------------------------------------------------------------ búsquedas

    def exacto(self, texto: str, preferir: str = "nombre") -> tuple[str, Termino] | None:
        """Si el texto completo (sin puntuación final) es un término, devuelve (español, término)."""
        base = FINAL.sub("", texto or "")
        if not base:
            return None
        candidatos = self._exacto.get(_clave(base))
        if not candidatos:
            return None
        # El texto completo se compara sin distinguir mayúsculas («*fireball*» = «Fireball»).
        t, plural = sorted(candidatos, key=lambda c: 0 if c[0].tipo == preferir else 1)[0]
        es = (t.es_pl or t.es) if plural else t.es
        return adaptar_mayuscula(es, base, t.es_nombre), t

    def titulo(self, texto: str) -> str:
        """Traducción de un título o nombre completo, o «» si no está en el diccionario."""
        r = self.exacto(texto, preferir="nombre")
        if not r:
            return ""
        es, t = r
        if es and es[0].islower():
            es = es[0].upper() + es[1:]
        return es

    def buscar(self, texto: str) -> list[tuple[int, int, Termino, bool]]:
        """Apariciones dentro de una frase: [(inicio, fin, término, es_plural)], sin solaparse."""
        hallados = []
        pos = 0
        for m in PALABRA.finditer(texto):
            if m.start() < pos:
                continue
            candidatos = self._por_palabra.get(_clave(m.group(0)))
            if not candidatos:
                continue
            for patron, t, plural, _ in candidatos:
                mm = patron.match(texto, m.start())
                if not mm:
                    continue
                if t.es_nombre and len(t.en.split()) == 1 and _inicio_de_frase(texto, m.start()):
                    continue
                hallados.append((mm.start(), mm.end(), t, plural))
                pos = mm.end()
                break
        return hallados

    def relevantes(self, texto: str, maximo: int = 40) -> list[Termino]:
        vistos, salida = set(), []
        for _, _, t, _ in self.buscar(texto):
            if t.en not in vistos:
                vistos.add(t.en)
                salida.append(t)
        return salida[:maximo]


def _inicio_de_frase(texto: str, i: int) -> bool:
    antes = texto[:i].rstrip()
    return not antes or antes[-1] in ".!?:;\n(\"“«" or antes.endswith("⟧") or antes.endswith("]")
