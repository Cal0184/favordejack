"""Protección del texto antes de traducir y reconstrucción después.

Lo que el traductor no debe tocar se cambia por marcadores numerados («[0]», «⟦1⟧»…):
código, HTML, direcciones, imágenes, dados («2d6 + 3»), CD/CA, «+5 a impactar», monedas,
distancias en pies (se conservan en pies: «30 feet» → «30 pies»), niveles de conjuro y los
términos del diccionario. Después se reponen y se corrigen los artículos según el género del
término («un [3]» → «una tirada de salvación»).

Cursivas, negritas y enlaces:
  * modo «partes» (Argos, LibreTranslate): su texto se traduce aparte y se vuelve a envolver.
  * modo «en_linea» (Ollama y otros modelos de lenguaje): las marcas van como pares de marcadores
    dentro de la frase y el modelo traduce todo junto.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from ..glosario import FINAL, Glosario, Termino, adaptar_mayuscula

# ---------------------------------------------------------------------------- género

FEMENINAS = {
    "clase", "muerte", "suerte", "fuente", "llave", "nube", "noche", "parte", "gente", "torre", "sangre",
    "mente", "piel", "luz", "voz", "cruz", "red", "sed", "pared", "vez", "mano", "imagen", "flor", "miel",
    "sal", "leche", "carne", "nieve", "hambre", "ley", "serpiente", "liebre", "frase", "base", "cárcel",
    "salvación", "visión", "acción", "reacción", "concentración", "ilusión", "evocación", "abjuración",
    "conjuración", "adivinación", "transmutación", "nigromancia", "sintonización", "dote", "dotes",
}
MASCULINAS = {
    "día", "mapa", "problema", "sistema", "tema", "planeta", "idioma", "clima", "drama", "poema", "enigma",
    "carisma", "aroma", "dogma", "fantasma", "druida", "paladín", "pícaro", "mago", "brujo", "monje",
    "guerrero", "explorador", "bárbaro", "bardo", "clérigo", "hechicero", "artífice", "kobold", "tritón",
    "golpe", "puente", "diente", "monte", "bosque", "nombre", "hombre", "lince", "aceite", "cofre",
}
# Femeninas con «a» tónica: en singular llevan «el» / «un» («el arma», «un hacha»).
A_TONICA = {"arma", "agua", "hacha", "alma", "ala", "área", "águila", "arpa", "hambre", "aula", "asa", "hada"}


def genero(es: str, explicito: str = "") -> str:
    if explicito in ("m", "f"):
        return explicito
    palabra = (es.split() or [""])[0].lower().strip("¡¿«»\"'()")
    if not palabra:
        return ""
    if palabra in FEMENINAS:
        return "f"
    if palabra in MASCULINAS:
        return "m"
    if palabra.endswith(("a", "ión", "dad", "tad", "tud", "umbre", "ez", "sis", "itis")):
        return "f"
    return "m"


# ---------------------------------------------------------------------------- mecánicas

UNIDADES_MONEDA = {"cp": "pc", "sp": "pp", "ep": "pe", "gp": "po", "pp": "ppt"}
ESCUELAS = {
    "abjuration": "abjuración", "conjuration": "conjuración", "divination": "adivinación",
    "enchantment": "encantamiento", "evocation": "evocación", "illusion": "ilusión",
    "necromancy": "nigromancia", "transmutation": "transmutación",
}
ESCUELA_RE = "|".join(ESCUELAS)
PIES = r"(?:feet|foot|ft\.?)(?![\w-])"


def _cap(texto: str, como: str) -> str:
    return texto[0].upper() + texto[1:] if como[:1].isupper() and texto else texto


def _pies(n: str) -> str:
    return f"{n} pie" if n == "1" else f"{n} pies"


def _mecanicas_incorporadas() -> list[tuple[re.Pattern, object, str]]:
    """(patrón, reemplazo, género). Todas son frases «neutras» que no cambian la gramática."""
    I = re.I
    return [
        (re.compile(r"\b(\d+)(?:st|nd|rd|th)[- ]level spell slots\b", I),
         lambda m: f"espacios de conjuro de nivel {m[1]}", "m"),
        (re.compile(r"\b(\d+)(?:st|nd|rd|th)[- ]level spell slot\b", I),
         lambda m: f"espacio de conjuro de nivel {m[1]}", "m"),
        (re.compile(r"\b(\d+)(?:st|nd|rd|th)[- ]level spells\b", I), lambda m: f"conjuros de nivel {m[1]}", "m"),
        (re.compile(r"\b(\d+)(?:st|nd|rd|th)[- ]level spell\b", I), lambda m: f"conjuro de nivel {m[1]}", "m"),
        (re.compile(rf"\b(\d+)(?:st|nd|rd|th)-level ({ESCUELA_RE})\b", I),
         lambda m: _cap(f"{ESCUELAS[m[2].lower()]} de nivel {m[1]}", m[2]), "f"),
        (re.compile(rf"\b({ESCUELA_RE}) cantrip\b", I), lambda m: _cap(f"truco de {ESCUELAS[m[1].lower()]}", m[1]), "m"),
        (re.compile(r"\b(\d+)(?:st|nd|rd|th) level\b", I), lambda m: f"nivel {m[1]}", "m"),
        # Ordinal suelto («1st» en una tabla de niveles → «1.º»); «3rd-level …» lo resuelve el traductor.
        (re.compile(r"\b(\d+)(?:st|nd|rd|th)\b(?![- ]level)", I), lambda m: f"{m[1]}.º", ""),
        # Dados: «7 (2d6 + 3)», «1d8+2», «d20».
        (re.compile(r"\b(\d+)\s*\((\d*d\d+(?:\s*[+−-]\s*\d+)?)\)"), lambda m: f"{m[1]} ({_dado(m[2])})", ""),
        (re.compile(r"(?<![\w/])(\d*d\d+(?:\s*[+−-]\s*\d+)?)(?![\w/])"), lambda m: _dado(m[1]), ""),
        (re.compile(r"([+−-]\d+)\s+to\s+hit\b", I), lambda m: f"{m[1]} a impactar", ""),
        (re.compile(rf"\breach\s+(\d+)\s*{PIES}", I), lambda m: f"alcance {_pies(m[1])}", "m"),
        (re.compile(rf"\brange\s+(\d+)/(\d+)\s*{PIES}", I), lambda m: f"alcance {m[1]}/{m[2]} pies", "m"),
        (re.compile(r"\bDC\s?(\d+)\b"), lambda m: f"CD {m[1]}", "f"),
        (re.compile(r"\bAC\s?(\d+)\b"), lambda m: f"CA {m[1]}", "f"),
        (re.compile(r"\bHit:"), lambda m: "Impacto:", ""),
        (re.compile(r"\bMiss:"), lambda m: "Fallo:", ""),
        (re.compile(r"\b(\d[\d,]*)\s?(cp|sp|ep|gp|pp)\b"),
         lambda m: f"{_miles(m[1])} {UNIDADES_MONEDA[m[2]]}", ""),
        (re.compile(rf"\b(\d+)/(\d+)\s*{PIES}", I), lambda m: f"{m[1]}/{m[2]} pies", ""),
        (re.compile(rf"\b(\d[\d,]*)\s*{PIES}", I), lambda m: _pies(_miles(m[1])), ""),
        (re.compile(r"\b(\d[\d,]*)\s*(?:miles?|mi\.)(?![\w-])", I),
         lambda m: f"{_miles(m[1])} milla" if m[1] == "1" else f"{_miles(m[1])} millas", ""),
        (re.compile(r"\b(\d[\d,/]*)\s*(?:pounds?|lbs?\.?)(?![\w-])", I),
         lambda m: f"{_miles(m[1])} libra" if m[1] == "1" else f"{_miles(m[1])} libras", ""),
        (re.compile(r"\b\d{1,3}(?:,\d{3})+\b"), lambda m: _miles(m[0]), ""),
    ]


MILES_CON_PUNTO = True


def _miles(n: str) -> str:
    if MILES_CON_PUNTO and re.fullmatch(r"\d{1,3}(?:,\d{3})+", n):
        return n.replace(",", ".")
    return n


def _dado(expr: str) -> str:
    expr = expr.replace("−", "-")
    return re.sub(r"\s*([+-])\s*", r" \1 ", expr).strip()


def cargar_reglas_extra(carpeta: Path, nombre: str) -> list[tuple[re.Pattern, str]]:
    """Reglas del usuario: diccionario/mecanicas.json o correcciones.json → [[patrón, reemplazo], …]."""
    ruta = Path(carpeta) / nombre
    if not ruta.exists():
        return []
    datos = json.loads(ruta.read_text(encoding="utf-8-sig"))
    reglas = []
    for r in datos.get("reglas", []):
        patron, reemplazo = (r["patron"], r["reemplazo"]) if isinstance(r, dict) else (r[0], r[1])
        reglas.append((re.compile(patron), reemplazo))
    return reglas


# ---------------------------------------------------------------------------- marcadores

@dataclass
class Marcador:
    valor: str = ""
    sub: str = ""
    envoltura: str = "{}"
    sufijo: str = ""
    preferir: str = "nombre"
    genero: str = ""
    plural: bool = False
    resuelto: str | None = None
    termino: Termino | None = None

    def final(self) -> str:
        if self.sub:
            texto = self.resuelto if self.resuelto is not None else self.sub
            return self.envoltura.replace("{}", texto) + self.sufijo
        return self.valor + self.sufijo


@dataclass
class Protegido:
    original: str
    texto: str
    marcadores: list


def patron_marcador(formato: str) -> re.Pattern:
    antes, _, despues = formato.partition("{n}")
    return re.compile(re.escape(antes.strip()) + r"\s*(\d{1,3})\s*" + re.escape(despues.strip()))


ENFASIS = [
    (re.compile(r"\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*"), "***{}***", "termino"),
    (re.compile(r"\*\*(?=\S)(.+?)(?<=\S)\*\*"), "**{}**", "termino"),
    (re.compile(r"(?<![*\\\w])\*(?=\S)(.+?)(?<=[^\s\\])\*(?![*\w])"), "*{}*", "nombre"),
    (re.compile(r"(?<![\w\\])_(?=\S)(.+?)(?<=\S)_(?!\w)"), "_{}_", "nombre"),
    (re.compile(r"~~(?=\S)(.+?)(?<=\S)~~"), "~~{}~~", "termino"),
]
ENLACE = re.compile(r"(?<!!)\[([^\]\n]+)\]\(([^)\s]+)(\s+\"[^\"]*\")?\)")


def quitar_enfasis(texto: str) -> str:
    for patron, _, _ in ENFASIS:
        texto = patron.sub(lambda m: m.group(1), texto)
    return ENLACE.sub(lambda m: m.group(1), texto)


class Protector:
    def __init__(self, glosario: Glosario, formato: str = "⟦{n}⟧", modo_enfasis: str = "partes",
                 enmascarar_terminos: bool = True, mostrar_original: str = "primera",
                 miles_con_punto: bool = True, mecanicas_extra=None, correcciones_extra=None):
        global MILES_CON_PUNTO
        MILES_CON_PUNTO = miles_con_punto
        self.glosario = glosario
        self.formato = formato
        self.re_marca = patron_marcador(formato)
        self.modo = modo_enfasis
        self.enmascarar_terminos = enmascarar_terminos
        self.mostrar_original = mostrar_original
        self.mecanicas = _mecanicas_incorporadas() + [(p, r, "") for p, r in (mecanicas_extra or [])]
        self.correcciones = correcciones_extra or []

    # .................................................................. ayudas

    def _marca(self, marcadores: list, m: Marcador) -> str:
        marcadores.append(m)
        return self.formato.format(n=len(marcadores) - 1)

    def _fuera(self, texto: str, patron: re.Pattern, fn) -> str:
        """Aplica patron.sub(fn) solo al texto que no es ya un marcador."""
        partes, pos = [], 0
        for m in self.re_marca.finditer(texto):
            partes.append(patron.sub(fn, texto[pos:m.start()]))
            partes.append(m.group(0))
            pos = m.end()
        partes.append(patron.sub(fn, texto[pos:]))
        return "".join(partes)

    def valor_glosario(self, t: Termino, original: str, plural: bool, vistos: set) -> tuple[str, str]:
        es = (t.es_pl or t.es) if plural else t.es
        es = adaptar_mayuscula(es, original, t.es_nombre)
        sufijo = ""
        if t.es_nombre and self.mostrar_original in ("primera", "siempre") and es.lower() != original.lower():
            if self.mostrar_original == "siempre" or t.en.lower() not in vistos:
                sufijo = f" ({original})"
        if t.es_nombre:
            vistos.add(t.en.lower())
        return es, sufijo

    # .................................................................. proteger

    def proteger(self, texto: str, vistos: set, en_parte: bool = False) -> Protegido:
        marcas: list[Marcador] = []
        t = texto

        # 0. Texto que ya parece un marcador («[1]» de una nota) se protege tal cual.
        t = self.re_marca.sub(lambda m: self._marca(marcas, Marcador(valor=m.group(0))), t)
        # 1. Código, HTML, imágenes, direcciones y caracteres escapados.
        for patron in (re.compile(r"`[^`\n]+`"), re.compile(r"</?[a-zA-Z][^>\n]*>"),
                       re.compile(r"!\[[^\]\n]*\]\([^)\s]+\)"), re.compile(r"<https?://[^>\s]+>"),
                       re.compile(r"(?<!\()https?://[^\s)\]]+"), re.compile(r"\\[\\`*_{}\[\]()#+\-.!|>~]")):
            t = self._fuera(t, patron, lambda m: self._marca(marcas, Marcador(valor=m.group(0))))
        # 2. Enlaces y énfasis.
        if en_parte:
            t = quitar_enfasis(t)
        elif self.modo == "partes":
            t = self._fuera(t, ENLACE, lambda m: self._marca(marcas, Marcador(
                sub=m.group(1), envoltura="[{}](" + m.group(2) + (m.group(3) or "") + ")", preferir="nombre")))
            for patron, envoltura, preferir in ENFASIS:
                t = self._fuera(t, patron, lambda m, e=envoltura, p=preferir: self._marca(
                    marcas, Marcador(sub=m.group(1), envoltura=e, preferir=p)))
        else:  # en_linea: pares de marcadores alrededor del texto
            def enlace(m):
                a = self._marca(marcas, Marcador(valor="["))
                b = self._marca(marcas, Marcador(valor="](" + m.group(2) + (m.group(3) or "") + ")"))
                return f"{a}{m.group(1)}{b}"
            t = self._fuera(t, ENLACE, enlace)
            for patron, envoltura, _ in ENFASIS:
                marca = envoltura.split("{}")[0]

                def par(m, marca=marca):
                    a = self._marca(marcas, Marcador(valor=marca))
                    b = self._marca(marcas, Marcador(valor=marca))
                    return f"{a}{m.group(1)}{b}"
                t = self._fuera(t, patron, par)
        # 3. Mecánicas (pies, dados, CD, monedas, niveles…).
        for patron, reemplazo, gen in self.mecanicas:
            def mec(m, r=reemplazo, g=gen):
                valor = r(m) if callable(r) else m.expand(r)
                marca = self._marca(marcas, Marcador(valor=valor, genero=g, plural=valor.split(" ")[0].endswith("s")))
                # «… 30 ft.» al final de una frase: el punto queda fuera para no unir dos frases.
                if m.group(0).endswith(".") and not valor.endswith("."):
                    resto = m.string[m.end():]
                    if not resto.strip() or resto.lstrip()[:1].isupper() or resto[:1] == "\n":
                        return marca + "."
                return marca
            t = self._fuera(t, patron, mec)
        # 4. Diccionario.
        if self.glosario:
            libres = self._tramos_libres(t)
            nuevo, pos = [], 0
            for inicio, fin in libres:
                for a, b, termino, plural in self.glosario.buscar(t[inicio:fin]):
                    if not (termino.es_nombre or self.enmascarar_terminos):
                        continue
                    original = t[inicio + a:inicio + b]
                    es, sufijo = self.valor_glosario(termino, original, plural, vistos)
                    nuevo.append(t[pos:inicio + a])
                    nuevo.append(self._marca(marcas, Marcador(
                        valor=es, sufijo=sufijo, genero=genero(es), plural=plural, termino=termino)))
                    pos = inicio + b
            nuevo.append(t[pos:])
            t = "".join(nuevo)
        return Protegido(original=texto, texto=t, marcadores=marcas)

    def _tramos_libres(self, t: str) -> list[tuple[int, int]]:
        tramos, pos = [], 0
        for m in self.re_marca.finditer(t):
            if m.start() > pos:
                tramos.append((pos, m.start()))
            pos = m.end()
        if pos < len(t):
            tramos.append((pos, len(t)))
        return tramos

    # .................................................................. partes (cursivas, enlaces)

    def resolver_exacto(self, marcador: Marcador, vistos: set) -> bool:
        """Cursiva, negrita o enlace que es un término completo del diccionario («*fireball*»)."""
        texto = marcador.sub
        base = FINAL.sub("", texto)
        final = texto[len(base):]
        r = self.glosario.exacto(base, preferir=marcador.preferir) if self.glosario else None
        if not r:
            return False
        es, termino = r
        _, sufijo = self.valor_glosario(termino, base, False, vistos)
        marcador.resuelto = es + final
        marcador.sufijo = sufijo
        marcador.genero = genero(es)
        return True

    # .................................................................. restaurar

    def restaurar(self, traducido: str, protegido: Protegido) -> tuple[str, list[int]]:
        marcas = protegido.marcadores
        texto = self._articulos(traducido, marcas)
        usados: set[int] = set()

        def poner(m):
            i = int(m.group(1))
            if i >= len(marcas):
                return m.group(0)
            usados.add(i)
            valor = marcas[i].final()
            inicio = texto[:m.start()].rstrip()
            if (not inicio or inicio.endswith((".", "!", "?", ":"))) and valor[:1].islower():
                if marcas[i].termino is not None or marcas[i].sub:
                    valor = valor[0].upper() + valor[1:]
            return valor

        resultado = self.re_marca.sub(poner, texto)
        faltan = [i for i in range(len(marcas)) if i not in usados]
        return self.pulir(resultado), faltan

    def _articulos(self, texto: str, marcas: list) -> str:
        """«un [3]» → «una [3]» si el término es femenino; también el/la, del/de la, al/a la."""
        patron = re.compile(r"\b(?P<art>[Uu]nos|[Uu]nas|[Uu]na|[Uu]n|[Ee]l|[Ll]os|[Ll]as|[Ll]a|[Dd]el|[Dd]e [Ll]a|"
                            r"[Dd]e [Ll]os|[Dd]e [Ll]as|[Aa]l|[Aa] [Ll]a|[Aa] [Ll]os|[Aa] [Ll]as)\s+(?P<m>"
                            + self.re_marca.pattern + ")")

        def corregir(m):
            try:
                marca = marcas[int(m.group(m.re.groups))]
            except (IndexError, ValueError):
                return m.group(0)
            if not marca.genero:
                return m.group(0)
            art = m.group("art")
            bajo = art.lower()
            plural = marca.plural
            cabeza = (marca.final().split() or [""])[0].lower()
            fem = marca.genero == "f" and not (not plural and cabeza in A_TONICA)
            if bajo in ("un", "una", "unos", "unas"):
                nuevo = ("unas" if fem else "unos") if plural else ("una" if fem else "un")
            elif bajo in ("el", "la", "los", "las"):
                nuevo = ("las" if fem else "los") if plural else ("la" if fem else "el")
            elif bajo.startswith("de") or bajo == "del":
                nuevo = ("de las" if fem else "de los") if plural else ("de la" if fem else "del")
            else:
                nuevo = ("a las" if fem else "a los") if plural else ("a la" if fem else "al")
            if art[0].isupper():
                nuevo = nuevo[0].upper() + nuevo[1:]
            return f"{nuevo} {m.group('m')}"

        return patron.sub(corregir, texto)

    def pulir(self, texto: str) -> str:
        """Correcciones finales del español (y las del usuario en correcciones.json)."""
        t = texto
        t = re.sub(r"(?<=\d)(\)?)\s+(daño)\b", r"\1 de \2", t)
        t = re.sub(r"\bde de daño\b", "de daño", t)
        t = re.sub(r"\b([Hh])echizos\b", lambda m: "Conjuros" if m[1] == "H" else "conjuros", t)
        t = re.sub(r"\b([Hh])echizo\b", lambda m: "Conjuro" if m[1] == "H" else "conjuro", t)
        t = re.sub(rf"\b(\d+)\s*{PIES}", lambda m: _pies(m[1]), t)
        t = re.sub(r"\b(\d+)\.?\s?(?:er|ero|ro|do|to|vo|no|º|°|o)\s+nivel\b", r"nivel \1", t)
        t = re.sub(r"\b1 pies\b", "1 pie", t)
        t = re.sub(r"[ \t]+([,.;:!?)])", r"\1", t)
        t = re.sub(r"([(¿¡])\s+", r"\1", t)
        t = re.sub(r"[ \t]{2,}", " ", t)
        for patron, reemplazo in self.correcciones:
            t = patron.sub(reemplazo, t)
        return t.strip()
