#!/usr/bin/env python3
"""Bestiario del Wikidot: los monstruos del SRD 5.1 (reglas de 2014) en español.

Fuentes, ambas con licencia CC BY 4.0 de Wizards of the Coast:
  · SRD_CC_v5.1_ES.pdf, la traducción oficial (https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1_ES.pdf)
    → todos los textos en español (nombres, rasgos, acciones…).
  · 5e-bits/5e-database, src/2014/en/5e-SRD-Monsters.json → datos en inglés (tamaño, tipo,
    desafío, PX…) para los filtros y para comprobar que los números coinciden.

El SRD en español usa metros (1,5 m por cada 5 pies). El resto del Wikidot y la campaña usan
pies, así que las distancias se pasan a pies y se comprueban contra el texto inglés.

Uso (solo en tu PC; necesita «pip install pdfplumber»):
    python3 wikidot/herramientas/bestiario.py SRD_CC_v5.1_ES.pdf 5e-SRD-Monsters.json [dnd5e.monsters.json]
El tercer archivo (opcional) es el compendio de HonzoNebro/dnd5e-es-compendium: sus nombres
ayudan a elegir entre perfiles idénticos en inglés (los enjambres de insectos).
Escribe wikidot/data/monstruos.json (y vuelve a generar indice.json) y avisa de lo que no pudo
comprobar: las diferencias que quedan son erratas de 5e-bits (el SRD en español es el bueno).
"""
import html
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / 'data'

# Páginas del PDF: «Monstruos (A)» a «(Z)» y los apéndices MM-A (criaturas diversas) y MM-B (PNJ).
PAGINAS = list(range(282, 389)) + list(range(397, 438))

# Grupos del SRD (encabezados de 14 pt en el PDF) y qué monstruos los forman (índice de 5e-bits).
GRUPOS = {
    'Ángeles': {'deva', 'planetar', 'solar'},
    'Cienos': {'black-pudding', 'gelatinous-cube', 'gray-ooze', 'ochre-jelly'},
    'Demonios': {'balor', 'dretch', 'glabrezu', 'hezrou', 'marilith', 'nalfeshnee', 'quasit', 'vrock'},
    'Diablos': {'barbed-devil', 'bearded-devil', 'bone-devil', 'chain-devil', 'erinyes', 'horned-devil',
                'ice-devil', 'imp', 'lemure', 'pit-fiend'},
    'Dinosaurios': {'plesiosaurus', 'triceratops', 'tyrannosaurus-rex'},
    'Dragones cromáticos': {f'{e}{c}-dragon' if e != 'wyrmling' else f'{c}-dragon-wyrmling'
                            for c in ('black', 'blue', 'green', 'red', 'white')
                            for e in ('ancient-', 'adult-', 'young-', 'wyrmling')},
    'Dragones metálicos': {f'{e}{c}-dragon' if e != 'wyrmling' else f'{c}-dragon-wyrmling'
                           for c in ('brass', 'bronze', 'copper', 'gold', 'silver')
                           for e in ('ancient-', 'adult-', 'young-', 'wyrmling')},
    'Elementales': {'air-elemental', 'earth-elemental', 'fire-elemental', 'water-elemental'},
    'Esfinges': {'androsphinx', 'gynosphinx'},
    'Esqueletos': {'skeleton', 'minotaur-skeleton', 'warhorse-skeleton'},
    'Genios': {'djinni', 'efreeti'},
    'Gigantes': {'cloud-giant', 'fire-giant', 'frost-giant', 'hill-giant', 'stone-giant', 'storm-giant'},
    'Gólems': {'clay-golem', 'flesh-golem', 'iron-golem', 'stone-golem'},
    'Gules': {'ghast', 'ghoul'},
    'Hongos': {'shrieker', 'violet-fungus'},
    'Licántropos': {'werebear', 'wereboar', 'wererat', 'weretiger', 'werewolf'},
    'Mephits': {'dust-mephit', 'ice-mephit', 'magma-mephit', 'steam-mephit'},
    'Momias': {'mummy', 'mummy-lord'},
    'Nagas': {'guardian-naga', 'spirit-naga'},
    'Objetos animados': {'animated-armor', 'flying-sword', 'rug-of-smothering'},
    'Sagas': {'green-hag', 'night-hag', 'sea-hag'},
    'Plantilla de semidragón': {'half-red-dragon-veteran'},
    'Vampiros': {'vampire', 'vampire-spawn'},
    'Zombis': {'zombie', 'ogre-zombie'},
}
SECCIONES = {'MM-A': 'Criaturas diversas', 'MM-B': 'Personajes no jugadores'}

TAMANOS = {'Tiny': 'Diminuto', 'Small': 'Pequeño', 'Medium': 'Mediano', 'Large': 'Grande',
           'Huge': 'Enorme', 'Gargantuan': 'Gargantuesco'}
TIPOS = {
    'aberration': 'Aberración', 'beast': 'Bestia', 'celestial': 'Celestial', 'construct': 'Autómata',
    'dragon': 'Dragón', 'elemental': 'Elemental', 'fey': 'Feérico', 'fiend': 'Infernal', 'giant': 'Gigante',
    'humanoid': 'Humanoide', 'monstrosity': 'Monstruosidad', 'ooze': 'Cieno', 'plant': 'Planta',
    'undead': 'Muerto viviente', 'swarm of Tiny beasts': 'Enjambre de bestias',
}
CAMPOS = ['Clase de Armadura', 'Puntos de golpe', 'Velocidad', 'Tiradas de salvación', 'Habilidades',
          'Vulnerabilidad a daño', 'Resistencia a daño', 'Inmunidad a daño', 'Inmunidad a estados',
          'Sentidos', 'Idiomas', 'Desafío']
SECCION_ACCIONES = {'Acciones': 'acciones', 'Reacciones': 'reacciones', 'Acciones legendarias': 'legendarias'}

# Estados (apéndice MdJ-A) que se enlazan dentro de los textos: forma → id en reglas.json.
ESTADOS = {
    'agarrad': 'agarrado', 'apresad': 'apresado', 'asustad': 'asustado', 'aturdid': 'aturdido',
    'cegad': 'cegado', 'ensordecid': 'ensordecido', 'envenenad': 'envenenado', 'hechizad': 'hechizado',
    'incapacitad': 'incapacitado', 'paralizad': 'paralizado', 'petrificad': 'petrificado',
    'derribad': 'tumbado',
}
ESTADOS_INV = {'inconsciente': 'inconsciente', 'invisible': 'invisible'}


# ------------------------------------------------------------------ utilidades
def slug(texto):
    t = unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def ancla(texto):
    """Igual que ancla() de wikidot.js: sin tildes, minúsculas, lo demás a guiones."""
    t = ''.join(c for c in unicodedata.normalize('NFD', texto) if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def norm(texto):
    return ancla(texto).replace('-', ' ')


def numero(texto):
    return float(texto.replace(',', '.'))


def a_pulgadas(m):
    """«30 cm» → «1 pie»; «5 cm» → «2 pulgadas» (el SRD en español usa 30 cm por pie y 2,5 cm por pulgada)."""
    cm = numero(m.group(1))
    if abs(cm / 30 - round(cm / 30)) < 0.01:
        n = int(round(cm / 30))
        return f"{n} pie{'s' if n != 1 else ''}"
    pulg = cm / 2.5
    if abs(pulg - round(pulg)) < 0.01:
        n = int(round(pulg))
        return f"{n} pulgada{'s' if n != 1 else ''}"
    return m.group(0)


def pies_de(metros):
    """Pies enteros de una medida en metros (el SRD en español usa 0,3 m por pie), o None."""
    pies = numero(metros) / 0.3
    return int(round(pies)) if abs(pies - round(pies)) < 0.01 else None


def a_pies(m):
    """«1,5 m» → «5 pies»; «45/180 m» → «150/600 pies»; «1,5 km» → «1 milla»."""
    nums, unidad = m.group(1), m.group(2)
    partes = nums.split('/')
    if unidad.startswith('k'):
        millas = [numero(p) / 1.5 for p in partes]
        if any(abs(x - round(x)) > 0.01 for x in millas):
            return m.group(0)
        txt = '/'.join(str(int(round(x))) for x in millas)
        return f"{txt} milla{'s' if millas[-1] != 1 else ''}"
    pies = [pies_de(p) for p in partes]
    if None in pies:
        return m.group(0)
    return '/'.join(str(x) for x in pies) + (' pie' if pies == [1] else ' pies')


def a_pies_rango(m):
    """«entre 4,5 y 6 m» → «entre 15 y 20 pies»; «de 1,5 a 6 m» → «de 5 a 20 pies»."""
    a, b = pies_de(m.group(1)), pies_de(m.group(3))
    if a is None or b is None:
        return m.group(0)
    return f'{a} {m.group(2)} {b} pies'


def a_libras(m):
    """«0,5 kg» → «1 libra» (el SRD en español usa 0,5 kg por libra)."""
    lb = numero(m.group(1)) * 2
    if abs(lb - round(lb)) > 0.01:
        return m.group(0)
    n = int(round(lb))
    return f"{n} libra{'s' if n != 1 else ''}"


def a_galones(m):
    """«4 litros» → «1 galón» (el SRD en español usa 4 litros por galón)."""
    gal = numero(m.group(1)) / 4
    if abs(gal - round(gal)) > 0.01:
        return m.group(0)
    n = int(round(gal))
    return f"{n} galón" if n == 1 else f"{n} galones"


RE_METROS = re.compile(r'(\d+(?:,\d+)?(?:/\d+(?:,\d+)?)?)\s?(km|m|metros?)(?![a-záéíóúñ])')
RE_RANGO = re.compile(r'(\d+(?:,\d+)?) (y|a|o) (\d+(?:,\d+)?)\s?(?:m|metros)(?![a-záéíóúñ])')


def metros_a_pies(texto):
    """Pasa las medidas métricas del SRD en español a las imperiales que usa el resto de la Wikidot."""
    texto = re.sub(r'(\d+(?:,\d+)?)\s?cm\b', a_pulgadas, texto)
    texto = re.sub(r'(\d+(?:,\d+)?)\s?kg\b', a_libras, texto)
    texto = re.sub(r'(\d+(?:,\d+)?)\s?litros?\b', a_galones, texto)
    texto = RE_RANGO.sub(a_pies_rango, texto)
    return RE_METROS.sub(a_pies, texto)


def pies_en(texto):
    """Números de pies de un texto inglés (para comprobar la conversión)."""
    out = []
    for m in re.finditer(r'(\d+)(?:/(\d+))?(?:[ -])(?:ft\b|feet|foot)', texto):
        out.append(int(m.group(1)))
        if m.group(2):
            out.append(int(m.group(2)))
    return out


def pies_es(texto):
    out = []
    for m in re.finditer(r'(\d+)(?:/(\d+))? pies?\b', texto):
        out.append(int(m.group(1)))
        if m.group(2):
            out.append(int(m.group(2)))
    return out


# ------------------------------------------------------------------ lectura del PDF
def estilo(fontname, size):
    f = fontname.split('+')[-1]
    b, i = 'Bold' in f, 'Italic' in f
    if size >= 17:
        return 'H1'
    if size < 8.5:
        return 'PIE'
    if b and size >= 11.5:
        return 'N12'
    if b and size >= 10.5:
        return 'N11'
    if not b and 13 <= size < 17:
        return 'G'
    if not b and not i and 10.5 <= size < 13:
        return 'V'
    if b and i:
        return 'BI'
    if b:
        return 'B'
    if i:
        return 'I'
    return 'R'


def unir(parrafo, tramos):
    """Añade a un párrafo los tramos de una línea, uniendo los cortes con guion de fin de línea
    («mágica-» + «mente» → «mágicamente»)."""
    for e, t in tramos:
        if parrafo:
            ue, ut = parrafo[-1]
            if ue == e and re.search(r'[a-záéíóúñü]-$', ut) and re.match(r'[a-záéíóúñü]', t):
                parrafo[-1][1] = ut[:-1] + t
                continue
        parrafo.append([e, t])


def unir_texto(a, b):
    if re.search(r'[a-záéíóúñü]-$', a) and re.match(r'[a-záéíóúñü]', b):
        return a[:-1] + b
    return f'{a} {b}' if a else b


def es_caja(w):
    """Los recuadros de ambientación (y la plantilla de semidragón) usan la fuente Cambria."""
    return 'Cambria' in w['fontname']


def leer_cajas(p, pn):
    """Párrafos de los recuadros en Cambria. Sus palabras en negrita están desplazadas en vertical,
    así que se leen en el orden del flujo del PDF y no por posición."""
    mitad = p.width / 2
    palabras = [w for w in p.extract_words(extra_attrs=['fontname', 'size'], use_text_flow=True, x_tolerance=1.5)
                if es_caja(w) and w['top'] < 735]
    lineas = []
    for w in palabras:
        f = w['fontname'].split('+')[-1]
        e = 'BI' if 'Bold' in f and 'Italic' in f else 'B' if 'Bold' in f else 'I' if 'Italic' in f else 'R'
        l = lineas[-1] if lineas else None
        if (l is None or w['x0'] < l['x1'] - 1
                or (e == 'R' and l['reg'] is not None and abs(w['top'] - l['reg']) > 2.5)):
            l = {'x0': w['x0'], 'x1': w['x1'], 'top': w['top'], 'reg': None, 'tramos': []}
            lineas.append(l)
        if l['tramos'] and l['tramos'][-1][0] == e:
            l['tramos'][-1][1] += ' ' + w['text']
        else:
            l['tramos'].append([e, w['text']])
        l['x1'] = w['x1']
        if e == 'R' and l['reg'] is None:
            l['reg'] = w['top']
    bases = {}
    for l in lineas:
        l['col'] = 0 if l['x0'] < mitad else 1
        bases[l['col']] = min(bases.get(l['col'], 9999), l['x0'])
    parrafos, prev = [], None
    for l in lineas:
        top = l['reg'] if l['reg'] is not None else l['top']
        nuevo = prev is None or l['x0'] > bases[l['col']] + 5
        if not nuevo:
            ptop = prev['reg'] if prev['reg'] is not None else prev['top']
            salto = l['col'] != prev['col'] or not 0 < top - ptop < 16
            nuevo = salto and bool(re.search(r'[.:!?»”)]$', prev['tramos'][-1][1]))
        if nuevo:
            parrafos.append({'pag': pn, 'col': l['col'], 'top': top, 'caja': True, 'tramos': [],
                             'sangria': False, 'peq': False})
        unir(parrafos[-1]['tramos'], [list(t) for t in l['tramos']])
        prev = l
    for par in parrafos:
        par['texto'] = ' '.join(t for _, t in par['tramos'])
    return parrafos


def leer_lineas(pdf, paginas):
    """Líneas en orden de lectura (columna izquierda y luego derecha), con sus tramos de estilo.
    Los párrafos de los recuadros en Cambria se intercalan en su columna según su altura."""
    todas = []
    for pn in paginas:
        p = pdf.pages[pn - 1]
        mitad = p.width / 2
        palabras = [w for w in p.extract_words(extra_attrs=['fontname', 'size'], x_tolerance=1.5)
                    if not es_caja(w) and w['top'] < 735]
        cajas = leer_cajas(p, pn)
        for col in (0, 1):
            ws = [w for w in palabras if (w['x0'] < mitad) == (col == 0)]
            ws.sort(key=lambda w: (round(w['top']), w['x0']))
            lineas = []
            for w in ws:
                if lineas and abs(lineas[-1]['top'] - w['top']) <= 2.5:
                    lineas[-1]['ws'].append(w)
                else:
                    lineas.append({'top': w['top'], 'ws': [w]})
            xs = Counter(round(min(x['x0'] for x in l['ws']), 0) for l in lineas)
            base = min((x for x, n in xs.items() if n >= 3), default=min(xs) if xs else 0)
            columna = []
            for l in lineas:
                l['ws'].sort(key=lambda w: w['x0'])
                tramos = []
                for w in l['ws']:
                    e = estilo(w['fontname'], w['size'])
                    if tramos and tramos[-1][0] == e:
                        tramos[-1][1] += ' ' + w['text']
                    else:
                        tramos.append([e, w['text']])
                x0 = l['ws'][0]['x0']
                columna.append({
                    'pag': pn, 'col': col, 'top': l['top'], 'sangria': x0 - base > 5,
                    'peq': min(w['size'] for w in l['ws']) < 9.5, 'tramos': tramos,
                    'texto': ' '.join(t for _, t in tramos),
                    'ws': [(w['x0'], w['x1'], estilo(w['fontname'], w['size']), w['text']) for w in l['ws']],
                })
            columna += [c for c in cajas if c['col'] == col]
            columna.sort(key=lambda l: l['top'])
            todas += columna
    return todas


# ------------------------------------------------------------------ análisis de los perfiles
class Monstruo:
    def __init__(self, nombre, pag, grupo, seccion):
        self.n = nombre
        self.pag = pag
        self.grupo = grupo
        self.seccion = seccion
        self.linea = ''
        self.campos = {}
        self.car = []
        self.listas = {'rasgos': [], 'acciones': [], 'reacciones': [], 'legendarias': []}
        self.leg_intro = []
        self.variantes = []
        self.desc = []
        self.sub = ''


def tabla_nueva(l):
    """Tabla pequeña (la plantilla de semidragón): columnas según los huecos de la cabecera."""
    cols, x1 = [], None
    for x0, fin, _, t in l['ws']:
        if x1 is None or x0 - x1 > 6:
            cols.append([x0, t])
        else:
            cols[-1][1] += ' ' + t
        x1 = fin
    return {'tabla': True, 'xs': [c[0] for c in cols], 'cab': [c[1] for c in cols], 'filas': []}


def tabla_fila(tabla, l):
    celdas = [''] * len(tabla['xs'])
    for x0, _, _, t in l['ws']:
        k = max([i for i, x in enumerate(tabla['xs']) if x0 >= x - 3] or [0])
        celdas[k] = unir_texto(celdas[k], t)
    if tabla['filas'] and sum(1 for c in celdas if c) < len(celdas):
        # Celda partida en dos líneas: se une a la fila anterior.
        for k, c in enumerate(celdas):
            if c:
                tabla['filas'][-1][k] = unir_texto(tabla['filas'][-1][k], c)
    else:
        tabla['filas'].append(celdas)


def analizar(lineas):
    monstruos, avisos = [], []
    grupos_desc, secciones_desc, cajas = {}, {}, []
    m = None
    grupo = ''
    subgrupo = ''        # colores de los dragones («Dragón azul»…)
    seccion = 'Monstruos'
    estado = None        # grupo · tipo · campos · car · rasgos · acciones · reacciones · legendarias · variante
    campo = None
    item = None          # {'n':…, 'parrafos': [[tramos]]}
    lista_conjuros = False
    sub_opciones = False  # opciones con sangría francesa dentro de una acción (armas de aliento)
    variante = None
    tabla = None
    previa_caja = False

    def cerrar():
        nonlocal m, item, variante, sub_opciones
        if m is not None:
            monstruos.append(m)
        m, item, variante, sub_opciones = None, None, None, False

    def siguiente(i):
        for l in lineas[i + 1:]:
            if l['tramos'] and l['tramos'][0][0] != 'PIE':
                return l
        return None

    for i, l in enumerate(lineas):
        tr = [list(t) for t in l['tramos']]
        if not tr:
            continue
        e0, t0 = tr[0]
        if e0 == 'PIE':
            continue
        if l.get('caja'):
            # Recuadro de ambientación. Fuera de un perfil se coloca ya en su grupo o apéndice (para
            # respetar el orden con las tablas); al final se mueve a su monstruo si nombra a alguno.
            bloque, lugar = {'p': tr}, None
            if m is None:
                lugar = grupos_desc.setdefault(grupo, []) if grupo else secciones_desc.setdefault(seccion, [])
                lugar.append(bloque)
            cajas.append({'bloque': bloque, 'lugar': lugar, 'pag': l['pag'], 'cont': previa_caja})
            previa_caja = True
            tabla = None
            continue
        previa_caja = False
        if not l['peq']:
            tabla = None
        if e0 == 'H1':
            # «Monstruos (B)», «Apéndice MM-A: Criaturas diversas»…: cierra el grupo anterior.
            cerrar()
            grupo = subgrupo = ''
            estado = 'grupo'
            for clave, nombre in SECCIONES.items():
                if clave in l['texto']:
                    seccion = nombre
            continue
        if e0 == 'G':
            cerrar()
            grupo = l['texto'].strip()
            subgrupo = ''
            grupos_desc.setdefault(grupo, [])
            estado = 'grupo'
            continue
        if e0 == 'N12':
            if m is not None and estado == 'tipo' and not m.linea:
                m.n += ' ' + l['texto'].strip()   # nombre en dos líneas
                continue
            cerrar()
            m = Monstruo(l['texto'].strip(), l['pag'], grupo, seccion)
            m.sub = subgrupo
            estado, campo = 'tipo', None
            continue
        if e0 == 'V' and not l['texto'].startswith('Variante'):
            cerrar()
            subgrupo = l['texto'].strip()
            estado = 'grupo'
            continue
        if e0 == 'V' and m is not None:
            variante = {'n': l['texto'].strip(), 'parrafos': []}
            m.variantes.append(variante)
            estado = 'variante'
            continue
        if m is None:
            # Texto fuera de un perfil: descripción del grupo (tablas de la plantilla de semidragón).
            if estado == 'grupo' and grupo:
                d = grupos_desc[grupo]
                if l['peq']:
                    if tabla is None:
                        tabla = tabla_nueva(l)
                        d.append(tabla)
                    else:
                        tabla_fila(tabla, l)
                    continue
                if e0 in ('R', 'I', 'B', 'BI'):
                    if not d or d[-1].get('tabla') or l['sangria'] or e0 == 'BI':
                        d.append({'p': []})
                    unir(d[-1]['p'], tr)
                    continue
            avisos.append(f'p. {l["pag"]}: texto fuera de los perfiles: «{l["texto"][:60]}»')
            continue
        if estado == 'variante':
            if l['peq']:
                if not variante['parrafos'] or l['sangria']:
                    variante['parrafos'].append([])
                unir(variante['parrafos'][-1], tr)
                continue
            estado = 'acciones'
        if estado == 'tipo':
            if all(e == 'I' for e, _ in tr):
                m.linea = unir_texto(m.linea, l['texto'])
                continue
            estado = 'campos'
        if e0 == 'B' and re.match(r'^FUE DES CON', t0):
            estado = 'car'
            continue
        if estado == 'car':
            nums = re.findall(r'(\d+)\s*\(\s*[+−-]\s*\d+\s*\)', l['texto'])
            if len(nums) == 6:
                m.car = [int(x) for x in nums]
            else:
                avisos.append(f'{m.n}: no leí las características en «{l["texto"]}»')
            estado = 'campos'
            continue
        if e0 == 'B' and estado in ('campos', 'tipo'):
            etiqueta = t0.rstrip(':').strip()
            if etiqueta in CAMPOS:
                campo = etiqueta
                m.campos[campo] = ' '.join(t for _, t in tr[1:]).strip()
                if campo == 'Desafío':
                    estado = 'rasgos'
                continue
        if estado == 'campos' and e0 == 'R':
            if campo in m.campos:
                m.campos[campo] = unir_texto(m.campos[campo], l['texto'])
            else:
                avisos.append(f'{m.n}: texto antes de los campos: «{l["texto"][:60]}»')
            continue
        if e0 == 'N11':
            clave = l['texto'].strip()
            if clave in SECCION_ACCIONES:
                estado = SECCION_ACCIONES[clave]
                item, sub_opciones = None, False
                continue
            avisos.append(f'{m.n}: encabezado desconocido «{clave}»')
            continue
        if estado in ('rasgos', 'acciones', 'reacciones'):
            if (e0 == 'BI' and item is not None and not item['n'].endswith('.')
                    and not any(item['parrafos'])):
                # Nombre partido en dos líneas: «Nube de tinta (se recarga tras un descanso corto» + «o largo).»
                item['n'] = unir_texto(item['n'], t0.strip())
                item['parrafos'] = [tr[1:]]
                continue
            en_negrita = e0 == 'B' and t0.strip().endswith('.')
            if e0 == 'BI' or en_negrita:
                sig = siguiente(i)
                if en_negrita and item is not None and (
                        sub_opciones or (sig is not None and sig['sangria'] and not sig.get('caja'))):
                    # Opción de una acción («Aliento de relámpago.» dentro de «Armas de aliento»):
                    # va en negrita y con sangría francesa.
                    sub_opciones = True
                    item['parrafos'].append([['B', t0.strip()]] + tr[1:])
                    continue
                item = {'n': t0.strip(), 'parrafos': [tr[1:]]}
                m.listas[estado].append(item)
                lista_conjuros = sub_opciones = False
                continue
            if item is None:
                avisos.append(f'{m.n}: texto suelto en {estado}: «{l["texto"][:60]}»')
                continue
            texto = l['texto']
            ultimo = ' '.join(t for _, t in item['parrafos'][-1]).rstrip()
            empieza_lista = re.match(r'^(Trucos|Nivel \d|A voluntad|\d+/día|\d+ veces)', texto)
            if ultimo.endswith(':') and empieza_lista:
                lista_conjuros = True
            if sub_opciones:
                if not l['sangria']:
                    item['parrafos'].append([])
            elif lista_conjuros:
                if not l['sangria']:
                    item['parrafos'].append([])
            elif l['sangria']:
                item['parrafos'].append([])
            unir(item['parrafos'][-1], tr)
            continue
        if estado == 'legendarias':
            if e0 == 'B':
                item = {'n': t0.strip(), 'parrafos': [tr[1:]]}
                m.listas['legendarias'].append(item)
                continue
            if item is None:
                unir(m.leg_intro, tr)
            else:
                unir(item['parrafos'][-1], tr)
            continue
        avisos.append(f'{m.n}: línea sin ubicar ({estado}): «{l["texto"][:70]}»')
    cerrar()
    asignar_cajas(cajas, monstruos, grupos_desc, secciones_desc, avisos)
    return monstruos, grupos_desc, secciones_desc, avisos


def singulares(palabra):
    """Formas singulares posibles de una palabra normalizada («capitanes» → capitanes, capitane, capitan)."""
    out = {palabra}
    if palabra.endswith('s'):
        out.add(palabra[:-1])
    if palabra.endswith('es'):
        out.add(palabra[:-2])
    return out


def frases_negrita(tramos):
    return [t for e, t in tramos if e in ('B', 'BI')]


def asignar_cajas(cajas, monstruos, grupos_desc, secciones_desc, avisos):
    """Cada párrafo de ambientación va al monstruo que nombra en negrita («Las **águilas gigantes**…»);
    los párrafos que siguen sin nombre van al mismo destino; el resto, al grupo o al apéndice."""
    nombres = {}
    for m in monstruos:
        nombres.setdefault(tuple(norm(m.n).split()), []).append(m)

    def buscar(frase):
        pal = norm(frase).split()
        for clave, ms in nombres.items():
            if len(clave) == len(pal) and all(c in singulares(p) for c, p in zip(clave, pal)):
                return ms
        # «fanáticos» → «Sectario fanático»: final del nombre, si solo hay uno.
        finales = [ms for clave, ms in nombres.items() if len(clave) > len(pal)
                   and all(c in singulares(p) for c, p in zip(clave[-len(pal):], pal))]
        return finales[0] if len(finales) == 1 else []

    def quitar(c):
        if c['lugar'] is not None:
            c['lugar'][:] = [b for b in c['lugar'] if b is not c['bloque']]

    destino, ultimo = None, None
    for c in cajas:
        tramos = c['bloque']['p']
        if c['cont'] and ultimo is not None and re.match(r'[a-záéíóúñü]', tramos[0][1]):
            unir(ultimo, tramos)   # párrafo partido entre dos páginas
            quitar(c)
            continue
        encontrados = []
        for f in frases_negrita(tramos):
            for m in buscar(f):
                if m not in encontrados:
                    encontrados.append(m)
        if encontrados:
            destino = ('monstruos', encontrados)
        elif not (c['cont'] and destino):
            if c['lugar'] is None:
                destino = None
                avisos.append(f'p. {c["pag"]}: recuadro sin destino: «{" ".join(t for _, t in tramos)[:80]}»')
                continue
            destino = ('lugar', c['lugar'])
        tipo, valor = destino
        ultimo = tramos
        if tipo == 'monstruos':
            quitar(c)
            for m in valor:
                m.desc.append(tramos)
        elif valor is not c['lugar']:
            quitar(c)
            valor.append(c['bloque'])


# ------------------------------------------------------------------ HTML
CONJUROS = {}   # nombre normalizado → id (wikidot/data/conjuros.json)
# Nombres del SRD oficial en español que la Wikidot traduce de otra forma.
ALIAS_CONJUROS = {
    'festin de heroes': 'festin de los heroes',
    'proteccion contra veneno': 'proteccion contra el veneno',
    'alzar a los muertos': 'revivir a los muertos',
    'escudo de fe': 'escudo de la fe',
    'infligir heridas': 'inflingir heridas',
}
ESTADO_IDS = {}  # id de estado → id en reglas.json


def dados(texto_html):
    def repl(m):
        expr = m.group(0)
        limpia = expr.replace('−', '-').replace(' ', '')
        return f'<span class="wd-dado" data-tirada="{limpia}">{expr}</span>'
    return re.sub(r'\b\d+d\d+(?:\s?[+−-]\s?\d+)?\b', repl, texto_html)


def enlazar_estados(texto_html):
    def repl(m):
        palabra = m.group(0)
        base = palabra.lower()
        destino = None
        for raiz, id_ in ESTADOS.items():
            if re.fullmatch(raiz + r'(?:o|a|os|as)', base):
                destino = id_
        if base.rstrip('s') in ESTADOS_INV:
            destino = ESTADOS_INV[base.rstrip('s')]
        if base in ('inconscientes', 'invisibles'):
            destino = base[:-1]
        rid = ESTADO_IDS.get(destino or '')
        return f'<a data-wd="reglas:{rid}">{palabra}</a>' if rid else palabra
    patron = r'\b(?:' + '|'.join(ESTADOS) + r')(?:o|a|os|as)\b|\b(?:inconscientes?|invisibles?)\b'
    # Solo fuera de etiquetas (el texto ya está escapado y sin otros enlaces).
    partes = re.split(r'(<[^>]+>)', texto_html)
    dentro_a = False
    for i, p in enumerate(partes):
        if p.startswith('<'):
            if p.startswith('<a'):
                dentro_a = True
            elif p.startswith('</a'):
                dentro_a = False
            continue
        if not dentro_a:
            partes[i] = re.sub(patron, repl, p, flags=re.I)
    return ''.join(partes)


def tramos_html(tramos, avisos, quien):
    """Tramos de estilo → HTML (cursiva, negrita, conjuros enlazados, dados y estados)."""
    piezas = []
    for e, t in tramos:
        if piezas and piezas[-1][0] == e:
            piezas[-1][1] += ' ' + t
        else:
            piezas.append([e, t])
    out = []
    for e, t in piezas:
        t = metros_a_pies(t)
        h = html.escape(t, quote=False)
        if e == 'I':
            # Listas de conjuros: «mano de mago , prestidigitación» → enlaces a cada conjuro.
            trozos = re.split(r'(\s*,\s*)', h)
            res = []
            for tz in trozos:
                limpio = tz.strip()
                if limpio and limpio != ',' and norm(html.unescape(limpio)) in CONJUROS:
                    res.append(tz.replace(limpio, f'<a data-wd="conjuros:{CONJUROS[norm(html.unescape(limpio))]}">{limpio}</a>'))
                else:
                    res.append(tz)
            out.append(f"<em>{''.join(res)}</em>")
        elif e in ('B', 'BI', 'N11'):
            out.append(f'<strong>{h}</strong>')
        else:
            out.append(h)
    txt = ' '.join(out)
    txt = re.sub(r'\s+([,.;:)])', r'\1', txt)
    txt = re.sub(r'([(])\s+', r'\1', txt)
    txt = re.sub(r'</em>\s*<em>', ' ', txt)
    txt = dados(txt)
    txt = enlazar_estados(txt)
    return txt.strip()


def bloques_html(bloques, avisos, quien):
    """Párrafos y tablas de una descripción de grupo o apéndice → HTML."""
    out = []
    for b in bloques:
        if b.get('tabla'):
            cab = ''.join(f'<th>{html.escape(metros_a_pies(c), quote=False)}</th>' for c in b['cab'])
            filas = ''.join('<tr>' + ''.join(f'<td>{html.escape(metros_a_pies(c), quote=False)}</td>' for c in f) + '</tr>'
                            for f in b['filas'])
            out.append(f'<table><thead><tr>{cab}</tr></thead><tbody>{filas}</tbody></table>')
        elif b.get('p'):
            out.append(f'<p>{tramos_html(b["p"], avisos, quien)}</p>')
    return ''.join(out)


def item_json(item, avisos, quien):
    nombre = metros_a_pies(item['n']).strip()
    nombre = re.sub(r'\.$', '', nombre)
    parrafos = [p for p in item['parrafos'] if p]
    cuerpo = ''.join(f'<p>{tramos_html(p, avisos, quien)}</p>' for p in parrafos)
    return {'n': nombre, 'html': cuerpo}


# ------------------------------------------------------------------ emparejar con 5e-bits
def firma_es(m):
    pg = re.match(r'(\d+)', m.campos.get('Puntos de golpe', ''))
    return (tuple(m.car), int(pg.group(1)) if pg else 0)


def firma_en(x):
    return ((x['strength'], x['dexterity'], x['constitution'], x['intelligence'], x['wisdom'], x['charisma']),
            x['hit_points'])


def vd_texto(cr):
    return {0.125: '1/8', 0.25: '1/4', 0.5: '1/2'}.get(cr, str(int(cr)))


def textos_en(x):
    partes = [x.get('languages', '')]
    partes += [f'{k} {v}' for k, v in (x.get('speed') or {}).items()]
    partes += [f'{k} {v}' for k, v in (x.get('senses') or {}).items() if k != 'passive_perception']
    for k in ('special_abilities', 'actions', 'reactions', 'legendary_actions'):
        for a in x.get(k) or []:
            partes.append(a.get('desc', ''))
    return ' '.join(str(p) for p in partes)


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    import pdfplumber  # solo hace falta para reconstruir el bestiario

    pdf_es, json_en = Path(sys.argv[1]), Path(sys.argv[2])
    en = json.loads(json_en.read_text('utf-8'))

    for s in json.loads((DATOS / 'conjuros.json').read_text('utf-8')):
        CONJUROS[norm(s['n'])] = s['id']
    for oficial, nuestro in ALIAS_CONJUROS.items():
        if nuestro in CONJUROS:
            CONJUROS[oficial] = CONJUROS[nuestro]
        else:
            print(f'Aviso: el alias «{oficial}» apunta a un conjuro que no existe ({nuestro})')
    for r in json.loads((DATOS / 'reglas.json').read_text('utf-8')):
        if r.get('grupo') == 'Condiciones':
            ESTADO_IDS[slug(r['n'])] = r['id']

    with pdfplumber.open(str(pdf_es)) as pdf:
        lineas = leer_lineas(pdf, PAGINAS)
    monstruos, grupos_desc, secciones_desc, avisos = analizar(lineas)

    # Las formas de licántropos y vampiros son una sola entrada en el SRD en español.
    familias = ('werebear', 'wereboar', 'wererat', 'weretiger', 'werewolf', 'vampire')

    def base(x):
        i = x['index']
        for f in familias:
            if i.startswith(f + '-') and i != 'vampire-spawn':
                return f
        return i

    por_firma, por_car = {}, {}
    for x in en:
        por_firma.setdefault(firma_en(x), []).append(x)
        por_car.setdefault(firma_en(x)[0], []).append(x)
    # Nombres de la traducción comunitaria (opcional) para elegir entre perfiles idénticos.
    pistas = {}
    if len(sys.argv) > 3:
        for nombre_en, v in json.loads(Path(sys.argv[3]).read_text('utf-8'))['entries'].items():
            pistas[norm(v.get('name', ''))] = nombre_en
    usados = set()
    salida, ids = [], set()
    miembros = {i: g for g, xs in GRUPOS.items() for i in xs}
    todos_idx = {base(x) for x in en}
    for g, xs in GRUPOS.items():
        for i in xs - todos_idx:
            avisos.append(f'Grupo {g}: «{i}» no está en 5e-bits')

    for m in monstruos:
        quien = m.n
        candidatos = [x for x in por_firma.get(firma_es(m), []) if base(x) not in usados]
        if not candidatos:
            # Algún dato de 5e-bits difiere del SRD (p. ej., los PG del sectario fanático): solo características.
            candidatos = [x for x in por_car.get(tuple(m.car), []) if base(x) not in usados]
            if len(candidatos) == 1:
                avisos.append(f'{m.n}: emparejado solo por características con {candidatos[0]["name"]} (PG {firma_es(m)[1]} ≠ {candidatos[0]["hit_points"]})')
            else:
                avisos.append(f'SIN PAREJA en inglés: {m.n} (p. {m.pag}) firma {firma_es(m)}')
                continue
        if len(candidatos) > 1:
            pista = pistas.get(norm(m.n))
            elegidos = [x for x in candidatos if x['name'] == pista] or [x for x in candidatos if base(x) == x['index']] or candidatos
            if len({base(x) for x in candidatos}) > 1 and not pista:
                avisos.append(f'{m.n}: varios perfiles iguales en inglés, elijo {elegidos[0]["name"]}')
            candidatos = elegidos
        x = dict(candidatos[0])
        x['index'] = base(x)
        x['name'] = re.sub(r',\s*[\w ]+ Form$', '', x['name'])
        usados.add(x['index'])
        forma = x['index'] in familias

        grupo = m.grupo if miembros.get(x['index']) == m.grupo else ''
        id_ = slug(m.n)
        while id_ in ids:
            id_ += '-2'
        ids.add(id_)

        campos = {k: metros_a_pies(re.sub(r'\s+', ' ', v)).strip() for k, v in m.campos.items()}
        ca = re.match(r'(\d+)', campos.get('Clase de Armadura', ''))
        rasgos = [item_json(i, avisos, quien) for i in m.listas['rasgos']]
        acciones = [item_json(i, avisos, quien) for i in m.listas['acciones']]
        reacciones = [item_json(i, avisos, quien) for i in m.listas['reacciones']]
        legendarias = [item_json(i, avisos, quien) for i in m.listas['legendarias']]
        # Ancla de cada rasgo o acción (#/monstruos/<id>/<ancla>), única dentro del monstruo.
        usadas = set()
        for it in rasgos + acciones + reacciones + legendarias:
            raiz = 'm-' + ancla(it['n'])
            a, k = raiz, 2
            while a in usadas:
                a, k = f'{raiz}-{k}', k + 1
            usadas.add(a)
            it['a'] = a
        variantes = [{'n': v['n'], 'html': ''.join(f'<p>{tramos_html(p, avisos, quien)}</p>' for p in v['parrafos'] if p)}
                     for v in m.variantes]
        tipo_en = x['type'] if not str(x['type']).startswith('swarm') else 'swarm of Tiny beasts'
        e = {
            'id': id_, 'n': m.n, 'en': x['name'], 'idx': x['index'],
            'grupo': grupo, 'sub': m.sub if grupo else '', 'seccion': m.seccion, 'pag': m.pag,
            'linea': m.linea,
            'tam': TAMANOS.get(x['size'], x['size']),
            'tipo': TIPOS.get(tipo_en, tipo_en),
            'ca': int(ca.group(1)) if ca else x['armor_class'][0]['value'],
            'pg': x['hit_points'],
            'car': m.car,
            'campos': [[k, campos[k]] for k in CAMPOS if k in campos and k != 'Desafío'],
            'vd': vd_texto(x['challenge_rating']), 'vdn': x['challenge_rating'], 'px': x['xp'],
            'bc': x.get('proficiency_bonus'),
            'rasgos': rasgos, 'acciones': acciones, 'reacciones': reacciones,
            'leg_intro': tramos_html(m.leg_intro, avisos, quien) if m.leg_intro else '',
            'legendarias': legendarias,
            'variantes': variantes,
            'conjuros': any('onjuros' in r['n'] for r in rasgos),
            'desc': ''.join(f'<p>{tramos_html(d, avisos, quien)}</p>' for d in m.desc),
        }
        for k in ('variantes', 'desc', 'sub'):
            if not e[k]:
                del e[k]

        # Comprobaciones contra el inglés: CA, desafío y distancias.
        cas = {a['value'] for a in x['armor_class']}
        if e['ca'] not in cas:
            avisos.append(f'{m.n}: CA {e["ca"]} ≠ {sorted(cas)} en inglés')
        desafio = campos.get('Desafío', '')
        if not desafio.startswith(e['vd'] + ' '):
            avisos.append(f'{m.n}: desafío «{desafio}» ≠ {e["vd"]}')
        texto_es = ' '.join([campos.get('Velocidad', ''), campos.get('Sentidos', ''), campos.get('Idiomas', '')]
                            + [i['html'] for i in rasgos + acciones + reacciones + legendarias])
        texto_es = re.sub(r'<[^>]+>', '', texto_es)
        a, b = Counter(pies_en(textos_en(x))), Counter(pies_es(texto_es))
        a.pop(0, None)
        b.pop(0, None)
        if a != b and not forma:
            falta, sobra = a - b, b - a
            avisos.append(f'{m.n}: pies distintos al inglés · solo en inglés {dict(falta)} · solo en español {dict(sobra)}')
        resto = re.sub(r'<[^>]+>', '', ' '.join([texto_es, e.get('desc', '')] + [v['html'] for v in e.get('variantes', [])]))
        if re.search(r'\d\s?(m|km|metros?|cm|kg|litros?)\b|\d,\d+ (y|a|o) \d+ pies', resto):
            avisos.append(f'{m.n}: quedan medidas métricas sin convertir: '
                          + ', '.join(sorted(set(re.findall(r'[\d,/]+\s?(?:m|km|metros?|cm|kg|litros?)\b|\d,\d+ (?:y|a|o) \d+ pies', resto)))))
        salida.append(e)

    for x in en:
        if base(x) not in usados:
            avisos.append(f'Falta en español: {x["name"]} ({x["index"]})')

    grupos = {g: bloques_html(bs, avisos, g) for g, bs in grupos_desc.items()}
    secciones = {sec: bloques_html(bs, avisos, sec) for sec, bs in secciones_desc.items()}
    for nombre, h in list(grupos.items()) + list(secciones.items()):
        if re.search(r'\d\s?(m|km|metros?|cm|kg)\b', re.sub(r'<[^>]+>', '', h)):
            avisos.append(f'{nombre}: quedan medidas métricas sin convertir')
    salida.sort(key=lambda e: ancla(e['n']))
    datos = {'srd': salida, 'grupos': {g: h for g, h in grupos.items() if h},
             'secciones': {sec: h for sec, h in secciones.items() if h}}
    destino = DATOS / 'monstruos.json'
    destino.write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    print(f'{len(salida)} monstruos → {destino} ({destino.stat().st_size // 1024} KB)')
    import indice  # índice de consulta rápida (mismo directorio)
    indice.main()
    if avisos:
        print(f'\n{len(avisos)} avisos:')
        for a in avisos:
            print(' ·', a)


if __name__ == '__main__':
    main()
