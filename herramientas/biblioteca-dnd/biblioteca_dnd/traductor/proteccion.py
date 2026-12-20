"""Protección del texto antes de traducir y reconstrucción después.

Lo que el traductor no debe tocar se cambia por marcadores numerados («[0]», «[1]»…):
código, HTML, direcciones, imágenes, dados («2d6 + 3»), CD/CA, «+5 a impactar», monedas,
distancias en pies (se conservan en pies: «30 feet» → «30 pies»), radios, alturas y áreas
(«20-foot-radius sphere» → «esfera de 20 pies de radio»), duraciones, niveles de conjuro, daño,
salvaciones y pruebas, los nombres de los campos («**Range:**» → «**Alcance:**») y los términos del
diccionario. Después se reponen (cada marcador exactamente una vez; si no, la frase se rescata) y
se corrigen los artículos según el género del término («un [3]» → «una tirada de salvación»).

Cursivas, negritas y enlaces:
  * modo «partes» (Argos, LibreTranslate): su texto se traduce aparte y se vuelve a envolver.
  * modo «en_linea» (Ollama y otros modelos de lenguaje): las marcas van como pares de marcadores
    dentro de la frase y el modelo traduce todo junto.
"""
from __future__ import annotations

import json
import re
from collections import Counter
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


# ---------------------------------------------------------------------------- medidas, áreas y reglas
# Van antes que las de arriba (que son más generales). Cada regla: (patrón, reemplazo, género, opciones);
# el género puede depender de la coincidencia. Opciones: «frase» = mayúscula si empieza la oración;
# «adj» = adjetivo («a 10-foot pole»): lleva «de» delante si el traductor lo pone tras el sustantivo.

GUION = "[-‑–]"
PIE_C = rf"{GUION}(?:foot|feet)"          # «20-foot»
PIES_S = r"\s*(?:feet|foot|ft\.?)"        # «20 feet», «20 ft.»
FORMAS = {  # forma de área → (singular, plural, género)
    "sphere": ("esfera", "esferas", "f"), "cylinder": ("cilindro", "cilindros", "m"),
    "hemisphere": ("hemisferio", "hemisferios", "m"), "cone": ("cono", "conos", "m"),
    "cube": ("cubo", "cubos", "m"), "line": ("línea", "líneas", "f"), "square": ("cuadrado", "cuadrados", "m"),
    "circle": ("círculo", "círculos", "m"), "emanation": ("emanación", "emanaciones", "f"),
}
FORMA_RE = rf"(?P<forma>(?:{'|'.join(FORMAS)})s?)"
MEDIDAS = {"high": "altura", "tall": "altura", "deep": "profundidad", "long": "longitud", "wide": "ancho",
           "thick": "grosor"}
MEDIDA_RE = "|".join(MEDIDAS)
TIEMPOS = {  # unidad → (singular, plural)
    "bonus action": ("acción adicional", "acciones adicionales"), "action": ("acción", "acciones"),
    "reaction": ("reacción", "reacciones"), "round": ("asalto", "asaltos"), "minute": ("minuto", "minutos"),
    "hour": ("hora", "horas"), "day": ("día", "días"), "week": ("semana", "semanas"), "month": ("mes", "meses"),
    "year": ("año", "años"),
}
TIEMPO_RE = "|".join(TIEMPOS)
CARACTERISTICAS = {"strength": "Fuerza", "dexterity": "Destreza", "constitution": "Constitución",
                   "intelligence": "Inteligencia", "wisdom": "Sabiduría", "charisma": "Carisma"}
CAR_RE = "|".join(CARACTERISTICAS)
HABILIDADES = {
    "acrobatics": "Acrobacias", "animal handling": "Trato con Animales", "arcana": "Conocimiento Arcano",
    "athletics": "Atletismo", "deception": "Engaño", "history": "Historia", "insight": "Perspicacia",
    "intimidation": "Intimidación", "investigation": "Investigación", "medicine": "Medicina", "nature": "Naturaleza",
    "perception": "Percepción", "performance": "Interpretación", "persuasion": "Persuasión", "religion": "Religión",
    "sleight of hand": "Juego de Manos", "stealth": "Sigilo", "survival": "Supervivencia",
}
HAB_RE = "|".join(sorted(HABILIDADES, key=len, reverse=True))
TIPOS_DANO = {"acid": "de ácido", "bludgeoning": "contundente", "cold": "de frío", "fire": "de fuego",
              "force": "de fuerza", "lightning": "de relámpago", "necrotic": "necrótico", "piercing": "perforante",
              "poison": "de veneno", "psychic": "psíquico", "radiant": "radiante", "slashing": "cortante",
              "thunder": "de trueno"}
DANO_RE = "|".join(TIPOS_DANO)
DADO = r"\d*d\d+(?:\s*[+−-]\s*\d+)?"
ATAQUES = {"melee or ranged weapon attack": "ataque con arma cuerpo a cuerpo o a distancia",
           "melee weapon attack": "ataque con arma cuerpo a cuerpo", "ranged weapon attack": "ataque con arma a distancia",
           "melee spell attack": "ataque de conjuro cuerpo a cuerpo", "ranged spell attack": "ataque de conjuro a distancia"}
ATAQUE_RE = "|".join(ATAQUES)


def _forma(nombre: str) -> tuple[str, str]:
    """«spheres» → («esferas», «f»)."""
    clave = nombre.lower()
    plural = clave not in FORMAS
    singular, plural_es, gen = FORMAS[clave[:-1] if plural else clave]
    return (plural_es if plural else singular), gen


def _plural(n: str, singular: str, plural: str) -> str:
    return f"{_miles(n)} {singular if n == '1' else plural}"


def _mecanicas_medidas() -> list[tuple]:
    """Distancias, áreas y duraciones: siempre (el traductor podría pasarlas a metros u horas)."""
    I = re.I
    return [
        # «10-foot-radius, 40-foot-high cylinder» → «cilindro de 10 pies de radio y 40 pies de altura»
        (re.compile(rf"\b(\d+){PIE_C}{GUION}radius,?\s+(\d+){PIE_C}{GUION}(?:high|tall)\s+cylinders?\b", I),
         lambda m: f"cilindro de {_pies(m[1])} de radio y {_pies(m[2])} de altura", "m", "frase"),
        # «20-foot-radius sphere» → «esfera de 20 pies de radio»
        (re.compile(rf"\b(\d+){PIE_C}[-‑– ](radius|diameter)\s+{FORMA_RE}\b", I),
         lambda m: f"{_forma(m['forma'])[0]} de {_pies(m[1])} de {'radio' if m[2].lower() == 'radius' else 'diámetro'}",
         lambda m: _forma(m["forma"])[1], "frase"),
        # «15-foot cone» → «cono de 15 pies»
        (re.compile(rf"\b(\d+){PIE_C}\s+{FORMA_RE}\b", I),
         lambda m: f"{_forma(m['forma'])[0]} de {_pies(m[1])}", lambda m: _forma(m["forma"])[1], "frase"),
        # «a 20-foot radius» → «un radio de 20 pies»
        (re.compile(rf"\b(\d+){PIE_C}[-‑– ](radius|diameter)\b", I),
         lambda m: f"{'radio' if m[2].lower() == 'radius' else 'diámetro'} de {_pies(m[1])}", "m", "frase"),
        # «30-foot-long» (adjetivo) / «30 feet long» → «30 pies de longitud»
        (re.compile(rf"\b(\d+){PIE_C}{GUION}({MEDIDA_RE})\b", I),
         lambda m: f"{_pies(m[1])} de {MEDIDAS[m[2].lower()]}", "", "adj"),
        (re.compile(rf"\b(\d[\d,]*){PIES_S}\s+({MEDIDA_RE})\b", I),
         lambda m: f"{_pies(_miles(m[1]))} de {MEDIDAS[m[2].lower()]}", "", ""),
        (re.compile(rf"\b(\d+){PIE_C}{GUION}square\b", I), lambda m: f"{_pies(m[1])} de lado", "", "adj"),
        # «within 30 feet» → «a 30 pies o menos»
        (re.compile(rf"\bwithin\s+(\d[\d,]*){PIES_S}(?![\w-])", I),
         lambda m: f"a {_pies(_miles(m[1]))} o menos", "", "frase"),
        # «a 10-foot pole» → «una pértiga de 10 pies»
        (re.compile(rf"\b(\d+){PIE_C}(?![\w-])", I), lambda m: _pies(m[1]), "", "adj"),
        # «a spell slot of 4th level or higher» · «for each slot level above 3rd»
        (re.compile(r"\ba spell slot of (\d+)(?:st|nd|rd|th) level or higher\b", I),
         lambda m: f"un espacio de conjuro de nivel {m[1]} o superior", "", "frase"),
        (re.compile(r"\bfor each slot level above (\d+)(?:st|nd|rd|th)\b", I),
         lambda m: f"por cada nivel del espacio de conjuro por encima del nivel {m[1]}", "", "frase"),
        # Duraciones y tiempos de lanzamiento: «1 action», «10 minutes», «24 hours»
        (re.compile(rf"\b(\d[\d,]*)\s+({TIEMPO_RE})(s?)\b", I),
         lambda m: _plural(m[1], *TIEMPOS[m[2].lower()]), "", ""),
    ]


def _mecanicas_reglas() -> list[tuple]:
    """Frases de reglas con su traducción oficial (daño, salvaciones, pruebas, ataques).
    Se pueden desactivar con [traduccion] proteger_reglas = false."""
    I = re.I
    return [
        # «8d6 fire damage» / «7 (2d6 + 3) slashing damage» → «8d6 de daño de fuego»
        (re.compile(rf"(?<![\w/])(?:(\d+)\s*\(\s*({DADO})\s*\)|({DADO}))\s+({DANO_RE})\s+damage\b", I),
         lambda m: (f"{m[1]} ({_dado(m[2])})" if m[1] else _dado(m[3])) + f" de daño {TIPOS_DANO[m[4].lower()]}", "", ""),
        (re.compile(rf"\b({DANO_RE})\s+damage\b", I), lambda m: f"daño {TIPOS_DANO[m[1].lower()]}", "m", "frase"),
        # «10 temporary hit points», «2d8 hit points»
        (re.compile(rf"(?<![\w/])(\d[\d,]*|{DADO})\s+(temporary\s+)?hit points?\b", I),
         lambda m: f"{_miles(m[1]) if 'd' not in m[1].lower() else _dado(m[1])} "
                   f"{'punto' if m[1] == '1' else 'puntos'} de golpe{' temporales' if m[2] else ''}", "", ""),
        (re.compile(r"\bhalf as much damage on a successful one\b", I),
         lambda m: "la mitad de ese daño si la supera", "f", "frase"),
        (re.compile(r"\bhalf as much damage on a successful (?:save|saving throw)\b", I),
         lambda m: "la mitad de ese daño si tiene éxito en la tirada de salvación", "f", "frase"),
        (re.compile(r"\bon a failed (?:save|saving throw)\b", I), lambda m: "si falla la tirada de salvación", "", "frase"),
        (re.compile(r"\bon a successful (?:save|saving throw)\b", I),
         lambda m: "si tiene éxito en la tirada de salvación", "", "frase"),
        # «DC 15 Dexterity saving throw» → «tirada de salvación de Destreza CD 15»
        (re.compile(rf"\b(?:DC\s?(\d+)\s+)?({CAR_RE})\s+saving throw(s?)\b", I),
         lambda m: f"{'tiradas' if m[3] else 'tirada'} de salvación de {CARACTERISTICAS[m[2].lower()]}"
                   + (f" CD {m[1]}" if m[1] else ""), "f", "frase"),
        # «DC 13 Wisdom (Perception) check» → «prueba de Sabiduría (Percepción) CD 13»
        (re.compile(rf"\b(?:DC\s?(\d+)\s+)?({CAR_RE})\s*(?:\(\s*({HAB_RE})\s*\)\s*)?check(s?)\b", I),
         lambda m: f"{'pruebas' if m[4] else 'prueba'} de {CARACTERISTICAS[m[2].lower()]}"
                   + (f" ({HABILIDADES[m[3].lower()]})" if m[3] else "") + (f" CD {m[1]}" if m[1] else ""), "f", "frase"),
        (re.compile(r"\bspell save DC\b", I), lambda m: "CD de salvación de conjuros", "f", "frase"),
        (re.compile(r"\bspell attack modifier\b", I), lambda m: "modificador de ataque de conjuros", "m", "frase"),
        (re.compile(rf"\b({ATAQUE_RE})(s?)\b", I),
         lambda m: ATAQUES[m[1].lower()].replace("ataque ", "ataques ", 1) if m[2] else ATAQUES[m[1].lower()],
         "m", "frase"),
    ]


# Nombres de campo al empezar una línea («**Casting Time:** 1 action», «***At Higher Levels.***»).
CAMPOS = {
    "casting time": "Tiempo de lanzamiento", "range": "Alcance", "components": "Componentes", "duration": "Duración",
    "source": "Fuente", "at higher levels": "A niveles superiores", "spell lists": "Listas de conjuros",
    "spell list": "Lista de conjuros", "classes": "Clases", "school": "Escuela", "level": "Nivel",
    "ritual": "Ritual", "prerequisite": "Prerrequisito", "prerequisites": "Prerrequisitos",
    "hit dice": "Dados de golpe", "hit points": "Puntos de golpe", "hit points at 1st level": "Puntos de golpe a nivel 1",
    "hit points at higher levels": "Puntos de golpe a niveles superiores", "proficiencies": "Competencias",
    "armor": "Armadura", "weapons": "Armas", "tools": "Herramientas", "saving throws": "Tiradas de salvación",
    "skills": "Habilidades", "equipment": "Equipo", "armor class": "Clase de Armadura", "speed": "Velocidad",
    "challenge": "Desafío", "senses": "Sentidos", "languages": "Idiomas", "damage resistances": "Resistencias al daño",
    "damage immunities": "Inmunidades al daño", "damage vulnerabilities": "Vulnerabilidades al daño",
    "condition immunities": "Inmunidades a estados", "ability score increase": "Mejora de puntuación de característica",
    "ability score increases": "Mejoras de puntuación de característica", "age": "Edad", "alignment": "Alineamiento",
    "size": "Tamaño", "skill proficiencies": "Competencias en habilidades",
    "tool proficiencies": "Competencias con herramientas", "feature": "Rasgo",
    "suggested characteristics": "Características sugeridas", "personality trait": "Rasgo de personalidad",
    "ideal": "Ideal", "bond": "Vínculo", "flaw": "Defecto", "cost": "Coste", "weight": "Peso",
    "properties": "Propiedades", "damage": "Daño", "rarity": "Rareza", "proficiency bonus": "Bonificador por competencia",
    "spellcasting ability": "Característica para lanzar conjuros", "spell save dc": "CD de salvación de conjuros",
    "spell attack modifier": "Modificador de ataque de conjuros", "special": "Especial", "benefit": "Beneficio",
    "variant": "Variante", "darkvision": "Visión en la oscuridad", "note": "Nota", "notes": "Notas",
    "creature type": "Tipo de criatura", "type": "Tipo", "subtype": "Subtipo",
}
# Valores fijos de esos campos («**Range:** Self (15-foot cone)» → «Personal»).
VALORES_CAMPO = {
    "self": "Personal", "touch": "Toque", "sight": "Vista", "unlimited": "Ilimitado", "special": "Especial",
    "instantaneous": "Instantáneo", "until dispelled or triggered": "Hasta que se disipe o se active",
    "until dispelled": "Hasta que se disipe", "permanent": "Permanente", "concentration": "Concentración",
}
CAMPO_RE = re.compile(
    r"^(?P<a>\*{1,3}|_{1,2})?(?P<l>" + "|".join(sorted(map(re.escape, CAMPOS), key=len, reverse=True)) + r")"
    r"(?:(?P<p1>[:.])(?P<b1>\*{1,3}|_{1,2})?|(?P<b2>\*{1,3}|_{1,2})(?P<p2>[:.]))(?=\s|$)", re.I)
VALOR_RE = re.compile(r"\s*(" + "|".join(sorted(map(re.escape, VALORES_CAMPO), key=len, reverse=True))
                      + r")(?=\s*(?:\(|,|;|$))", re.I)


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
    origen: str = ""        # el texto inglés que reemplaza (para rescatar una oración)
    lado: str = ""          # «abre» / «cierra»: pares de cursivas, negritas y enlaces (modo en_linea)
    frase: bool = False     # mayúscula si queda al empezar una oración
    adjetivo: bool = False  # «a 10-foot pole»: lleva «de» si el traductor lo pone tras el sustantivo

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
    """«[{n}]» → acepta también «[ 3 ]» y «\\[3\\]» (algunos modelos escapan los corchetes)."""
    antes, _, despues = formato.partition("{n}")
    return re.compile(r"\\?" + re.escape(antes.strip()) + r"\s*(\d{1,3})\s*\\?" + re.escape(despues.strip()))


# Palabras tras las que un adjetivo de medida no lleva «de» («un [0] poste», «de [0]»).
SIN_DE = {"de", "del", "a", "al", "en", "un", "una", "unos", "unas", "el", "la", "los", "las", "lo", "cada", "su", "sus",
          "este", "esta", "estos", "estas", "ese", "esa", "esos", "esas", "aquel", "aquella", "otro", "otra", "y", "e",
          "o", "u", "con", "por", "para", "hasta", "sobre", "entre", "mide", "miden", "tiene", "tienen", "es", "son",
          "está", "están", "mediante", "sin", "tu", "tus", "mi", "mis", "nuestro", "nuestra", "dicho", "dicha"}
MARCAS_INICIO = "*_[(«\"'“¡¿ \t"


def inicio_de_frase(previo: str) -> bool:
    """¿Lo que viene después de «previo» empieza una oración? (sin contar «*», «[» ni comillas)."""
    t = previo.rstrip(MARCAS_INICIO)
    return not t or t.endswith((".", "!", "?", ":"))


def mayuscula_inicial(texto: str) -> str:
    """Primera letra en mayúscula, saltando «*», «[», comillas…"""
    for i, c in enumerate(texto):
        if c.isalpha():
            return texto[:i] + c.upper() + texto[i + 1:] if c.islower() else texto
        if c not in MARCAS_INICIO:
            return texto
    return texto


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
    def __init__(self, glosario: Glosario, formato: str = "[{n}]", modo_enfasis: str = "partes",
                 enmascarar_terminos: bool = True, mostrar_original: str = "primera",
                 miles_con_punto: bool = True, mecanicas_extra=None, correcciones_extra=None,
                 proteger_reglas: bool = True, proteger_campos: bool = True):
        global MILES_CON_PUNTO
        MILES_CON_PUNTO = miles_con_punto
        self.glosario = glosario
        self.formato = formato
        self.re_marca = patron_marcador(formato)
        self.modo = modo_enfasis
        self.enmascarar_terminos = enmascarar_terminos
        self.mostrar_original = mostrar_original
        self.proteger_campos = proteger_campos
        # Las del usuario (mecanicas.json) primero: mandan sobre las incorporadas.
        self.mecanicas = ([(p, r, "", "") for p, r in (mecanicas_extra or [])] + _mecanicas_medidas()
                          + (_mecanicas_reglas() if proteger_reglas else [])
                          + [(p, r, g, "") for p, r, g in _mecanicas_incorporadas()])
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
        t = self.re_marca.sub(lambda m: self._marca(marcas, Marcador(valor=m.group(0), origen=m.group(0))), t)
        # 1. Código, HTML, imágenes, direcciones y caracteres escapados.
        for patron in (re.compile(r"`[^`\n]+`"), re.compile(r"</?[a-zA-Z][^>\n]*>"),
                       re.compile(r"!\[[^\]\n]*\]\([^)\s]+\)"), re.compile(r"<https?://[^>\s]+>"),
                       re.compile(r"(?<!\()https?://[^\s)\]]+"), re.compile(r"\\[\\`*_{}\[\]()#+\-.!|>~]")):
            t = self._fuera(t, patron, lambda m: self._marca(marcas, Marcador(valor=m.group(0), origen=m.group(0))))
        # 1b. Nombre de campo al empezar («**Range:** Self») con su traducción oficial.
        if self.proteger_campos:
            t = self._campo(t, marcas)
        # 2. Enlaces y énfasis.
        if en_parte:
            t = quitar_enfasis(t)
        elif self.modo == "partes":
            t = self._fuera(t, ENLACE, lambda m: self._marca(marcas, Marcador(
                sub=m.group(1), envoltura="[{}](" + m.group(2) + (m.group(3) or "") + ")", preferir="nombre",
                origen=m.group(0))))
            for patron, envoltura, preferir in ENFASIS:
                t = self._fuera(t, patron, lambda m, e=envoltura, p=preferir: self._marca(
                    marcas, Marcador(sub=m.group(1), envoltura=e, preferir=p, origen=m.group(0))))
        else:  # en_linea: pares de marcadores alrededor del texto
            def enlace(m):
                cierre = "](" + m.group(2) + (m.group(3) or "") + ")"
                a = self._marca(marcas, Marcador(valor="[", origen="[", lado="abre"))
                b = self._marca(marcas, Marcador(valor=cierre, origen=cierre, lado="cierra"))
                return f"{a}{m.group(1)}{b}"
            t = self._fuera(t, ENLACE, enlace)
            for patron, envoltura, _ in ENFASIS:
                marca = envoltura.split("{}")[0]

                def par(m, marca=marca):
                    a = self._marca(marcas, Marcador(valor=marca, origen=marca, lado="abre"))
                    b = self._marca(marcas, Marcador(valor=marca, origen=marca, lado="cierra"))
                    return f"{a}{m.group(1)}{b}"
                t = self._fuera(t, patron, par)
        # 3. Mecánicas (pies, áreas, dados, CD, daño, salvaciones, duraciones, monedas, niveles…).
        for patron, reemplazo, gen, opciones in self.mecanicas:
            def mec(m, r=reemplazo, g=gen, o=opciones):
                valor = r(m) if callable(r) else m.expand(r)
                origen = m.group(0)
                # «… 30 ft.» al final de una frase: el punto queda fuera para no unir dos frases.
                punto = ""
                if origen.endswith(".") and not valor.endswith("."):
                    resto = m.string[m.end():]
                    if not resto.strip() or resto.lstrip()[:1].isupper() or resto[:1] == "\n":
                        punto, origen = ".", origen[:-1]
                marca = self._marca(marcas, Marcador(
                    valor=valor, genero=g(m) if callable(g) else g, plural=valor.split(" ")[0].endswith("s"),
                    origen=origen, frase="frase" in o, adjetivo="adj" in o))
                return marca + punto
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
                        valor=es, sufijo=sufijo, genero=genero(es), plural=plural, termino=termino, origen=original)))
                    pos = inicio + b
            nuevo.append(t[pos:])
            t = "".join(nuevo)
        t = self._renumerar(t, marcas)
        return Protegido(original=texto, texto=t, marcadores=marcas)

    def _renumerar(self, t: str, marcas: list) -> str:
        """Los marcadores quedan numerados por orden de aparición ([0], [1], [2]…): así el traductor
        los ve en orden y es más fácil revisar el registro."""
        orden: list[int] = []
        for i in self.ids(t):
            if i not in orden:
                orden.append(i)
        orden += [i for i in range(len(marcas)) if i not in orden]
        if orden == list(range(len(marcas))):
            return t
        nuevo = {viejo: k for k, viejo in enumerate(orden)}
        marcas[:] = [marcas[i] for i in orden]
        return self.re_marca.sub(lambda m: self.formato.format(n=nuevo[int(m.group(1))]), t)

    def _campo(self, t: str, marcas: list) -> str:
        """«**Casting Time:** 1 action» → «[0] 1 action» con [0] = «**Tiempo de lanzamiento:**»;
        «**Range:** Self (…)» protege también «Self» → «Personal»."""
        m = CAMPO_RE.match(t)
        if not m:
            return t
        a, b = m["a"] or "", m["b1"] or m["b2"] or ""
        punto = m["p1"] or m["p2"]
        if b and not a:
            return t  # «Range**:» sin abrir: no es un campo
        if a and b != a:
            return t
        if not a and punto != ":":
            return t  # «Range. …» sin negrita no es un campo; «Range: …» sí
        es = CAMPOS[m["l"].lower()]
        valor = a + es + (punto + b if m["p1"] else b + punto)
        salida = self._marca(marcas, Marcador(valor=valor, origen=m.group(0)))
        resto = t[m.end():]
        v = VALOR_RE.match(resto)
        if v:
            espacio = resto[:v.start(1)]
            salida += espacio + self._marca(marcas, Marcador(valor=VALORES_CAMPO[v[1].lower()], origen=v[1]))
            resto = resto[v.end():]
        return salida + resto

    def ingles(self, texto: str, marcas: list) -> str:
        """El texto protegido con cada marcador cambiado por su original en inglés."""
        def poner(m):
            i = int(m.group(1))
            return marcas[i].origen if i < len(marcas) and marcas[i].origen else m.group(0)
        return self.re_marca.sub(poner, texto)

    def ids(self, texto: str) -> list[int]:
        return [int(m.group(1)) for m in self.re_marca.finditer(texto)]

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

    def restaurar(self, traducido: str, protegido: Protegido,
                  esperados: list[int] | None = None) -> tuple[str, list[int]]:
        """Repone los marcadores. Devuelve (texto, problemas): los marcadores que faltan, se repiten o
        no existen. Cada uno debe aparecer exactamente una vez (los de «esperados», si se indican:
        sirve para una sola oración del párrafo)."""
        marcas = protegido.marcadores
        esperados = list(range(len(marcas))) if esperados is None else list(esperados)
        # «[ 3 ]» o «\[3\]» → «[3]»
        texto = self.re_marca.sub(lambda m: self.formato.format(n=int(m.group(1))), traducido)
        cuenta = Counter(self.ids(texto))
        validos = set(esperados)
        problemas = sorted({i for i in validos if cuenta[i] != 1} | {i for i in cuenta if i not in validos})
        texto = self._espacios_en_pares(texto, marcas)
        texto = self._articulos(texto, marcas)
        salida: list[str] = []
        pos = 0
        for m in self.re_marca.finditer(texto):
            salida.append(texto[pos:m.start()])
            pos = m.end()
            i = int(m.group(1))
            if i >= len(marcas):
                salida.append(m.group(0))
                continue
            marca = marcas[i]
            valor = marca.final()
            previo = "".join(salida)
            if marca.adjetivo:
                valor = self._de_adjetivo(previo, valor)
            if (marca.termino is not None or marca.sub or marca.frase) and inicio_de_frase(previo):
                valor = mayuscula_inicial(valor)
            salida.append(valor)
        salida.append(texto[pos:])
        return self.pulir("".join(salida)), problemas

    def _espacios_en_pares(self, texto: str, marcas: list) -> str:
        """«un [3] texto [4] más» → «un [3]texto[4] más»: los espacios quedan fuera de las cursivas,
        negritas y enlaces (si no, «* texto *» no se lee como cursiva)."""
        def alternativa(lado: str) -> str:
            return "|".join(re.escape(self.formato.format(n=i)) for i, m in enumerate(marcas) if m.lado == lado)

        abre, cierra = alternativa("abre"), alternativa("cierra")
        if abre:
            texto = re.sub(rf"(?P<antes>[^\s(\[«\"'“¡¿*_]?)(?P<m>{abre})[ \t]+",
                           lambda m: m["antes"] + (" " if m["antes"] else "") + m["m"], texto)
        if cierra:
            texto = re.sub(rf"[ \t]+(?P<m>{cierra})(?P<despues>[^\s)\]»\"'”.,;:!?*_]?)",
                           lambda m: m["m"] + (" " + m["despues"] if m["despues"] else ""), texto)
        return texto

    @staticmethod
    def _de_adjetivo(previo: str, valor: str) -> str:
        """«una pértiga [0]» → «una pértiga de 10 pies»; «un [0]» o «de [0]» quedan igual."""
        m = re.search(r"([^\W\d_]+)[ \t]*$", previo)
        if m and m.group(1).lower() not in SIN_DE:
            return "de " + valor
        return valor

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
        t = re.sub(r"\b([Nn])ivel[ \t]+nivel(?=[ \t]+\d)", r"\1ivel", t)     # «nivel nivel 4»
        t = re.sub(r"\b([Dd])e[ \t]+de\b", r"\1e", t)                           # «de de 10 pies»
        t = re.sub(r"(?m)^([*_]*)(?:Source|Origen)([*_]*:|:[*_]*)", r"\1Fuente\2", t)
        t = re.sub(r"(?m)^([*_]*)Rango([*_]*:|:[*_]*)", r"\1Alcance\2", t)
        t = re.sub(r"\b1 pies\b", "1 pie", t)
        t = re.sub(r"[ \t]+([,.;:!?)])", r"\1", t)
        t = re.sub(r"([(¿¡])\s+", r"\1", t)
        t = re.sub(r"[ \t]{2,}", " ", t)
        for patron, reemplazo in self.correcciones:
            t = patron.sub(reemplazo, t)
        return t.strip()
