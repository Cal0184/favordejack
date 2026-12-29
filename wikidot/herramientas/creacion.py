#!/usr/bin/env python3
"""
Wikidot de Bonfyr · construye wikidot/data/creacion.json, los datos con números que usa
el Creador de Hojas (fase 3 de la hoja de ruta).

Solo se usa en desarrollo (no se sube al servidor). Fuentes:

  * Números de reglas (dados de golpe, salvaciones, elecciones de habilidades, equipo
    inicial, espacios de conjuro por nivel, mejoras de raza…): 5e-database, SRD 2014
    https://github.com/5e-bits/5e-database  (carpeta src/2014/en)
  * Nombres en español: los datos ya construidos del Wikidot (wikidot/data/clases.json,
    razas.json, trasfondos.json) y armeria/data/armamento.json (armas y armaduras de la
    campaña, para que el equipo inicial apunte a sus fichas).

No copia texto de reglas: solo números, listas de opciones y nombres. Las descripciones se
leen en el Wikidot. El contenido de reglas es el SRD 5.1 de Wizards of the Coast (CC BY 4.0).

Uso:
  python3 -I creacion.py <carpeta 5e-database/src/2014/en> <raíz del repositorio>
Escribe <raíz>/wikidot/data/creacion.json y avisa de todo lo que no pudo traducir.
"""
import html
import json
import re
import sys
from pathlib import Path

DB, RAIZ = Path(sys.argv[1]), Path(sys.argv[2])
avisos = []


def bits(nombre):
    return json.loads((DB / f'5e-SRD-{nombre}.json').read_text('utf-8'))


def datos(nombre):
    return json.loads((RAIZ / 'wikidot' / 'data' / f'{nombre}.json').read_text('utf-8'))


# ------------------------------------------------------------------ diccionarios
CAR = [('fue', 'Fuerza', 'str'), ('des', 'Destreza', 'dex'), ('con', 'Constitución', 'con'),
       ('int', 'Inteligencia', 'int'), ('sab', 'Sabiduría', 'wis'), ('car', 'Carisma', 'cha')]
CAR_EN = {en: k for k, _, en in CAR}

# Mismos ids que la hoja viva (prototipo v2, constante SK).
HABILIDADES = [
    ('acrobacias', 'Acrobacias', 'des', 'acrobatics'), ('animales', 'Trato con animales', 'sab', 'animal-handling'),
    ('arcanos', 'Conocimiento arcano', 'int', 'arcana'), ('atletismo', 'Atletismo', 'fue', 'athletics'),
    ('engano', 'Engaño', 'car', 'deception'), ('historia', 'Historia', 'int', 'history'),
    ('perspicacia', 'Perspicacia', 'sab', 'insight'), ('intimidacion', 'Intimidación', 'car', 'intimidation'),
    ('investigacion', 'Investigación', 'int', 'investigation'), ('medicina', 'Medicina', 'sab', 'medicine'),
    ('naturaleza', 'Naturaleza', 'int', 'nature'), ('percepcion', 'Percepción', 'sab', 'perception'),
    ('interpretacion', 'Interpretación', 'car', 'performance'), ('persuasion', 'Persuasión', 'car', 'persuasion'),
    ('religion', 'Religión', 'int', 'religion'), ('manos', 'Juego de manos', 'des', 'sleight-of-hand'),
    ('sigilo', 'Sigilo', 'des', 'stealth'), ('supervivencia', 'Supervivencia', 'sab', 'survival'),
]
HAB_EN = {en: k for k, _, _, en in HABILIDADES}

CLASE_ID = {'barbarian': 'barbaro', 'bard': 'bardo', 'warlock': 'brujo', 'cleric': 'clerigo', 'druid': 'druida',
            'ranger': 'explorador', 'fighter': 'guerrero', 'sorcerer': 'hechicero', 'wizard': 'mago',
            'monk': 'monje', 'paladin': 'paladin', 'rogue': 'picaro'}
RAZA_ID = {'dwarf': 'enano', 'elf': 'elfo', 'halfling': 'mediano', 'human': 'humano', 'dragonborn': 'draconido',
           'gnome': 'gnomo', 'half-elf': 'semielfo', 'half-orc': 'semiorco', 'tiefling': 'tiefling'}
SUBRAZA = {'hill-dwarf': ('enano-colinas', 'Enano de las colinas'), 'high-elf': ('alto-elfo', 'Alto elfo'),
           'lightfoot-halfling': ('mediano-piesligeros', 'Mediano piesligeros'),
           'rock-gnome': ('gnomo-rocas', 'Gnomo de las rocas')}

# Nivel en que se elige la subclase y nombre del rasgo (reglas 2014).
SUBCLASE = {'barbaro': (3, 'Senda primaria'), 'bardo': (3, 'Colegio de bardos'), 'brujo': (1, 'Patrón de otro mundo'),
            'clerigo': (1, 'Dominio divino'), 'druida': (2, 'Círculo druídico'), 'explorador': (3, 'Arquetipo de explorador'),
            'guerrero': (3, 'Arquetipo marcial'), 'hechicero': (1, 'Origen hechicero'), 'mago': (2, 'Tradición arcana'),
            'monje': (3, 'Tradición monástica'), 'paladin': (3, 'Juramento sagrado'), 'picaro': (3, 'Arquetipo de pícaro')}
# Oro inicial alternativo al equipo (dados × multiplicador, en po).
ORO = {'barbaro': ('2d4', 10), 'bardo': ('5d4', 10), 'brujo': ('4d4', 10), 'clerigo': ('5d4', 10),
       'druida': ('2d4', 10), 'explorador': ('5d4', 10), 'guerrero': ('5d4', 10), 'hechicero': ('3d4', 10),
       'mago': ('4d4', 10), 'monje': ('5d4', 1), 'paladin': ('5d4', 10), 'picaro': ('4d4', 10)}
# Cómo prepara o conoce conjuros cada clase lanzadora.
LANZADOR = {'bardo': 'conocidos', 'brujo': 'pacto', 'clerigo': 'preparados', 'druida': 'preparados',
            'explorador': 'conocidos', 'hechicero': 'conocidos', 'mago': 'libro', 'paladin': 'preparados'}

# Contadores propios de cada clase (class_specific de 5e-database), con su nombre en español.
CONTADORES = {
    'rage_count': 'Furias', 'rage_damage_bonus': 'Daño de furia', 'brutal_critical_dice': 'Crítico brutal (dados)',
    'bardic_inspiration_die': 'Dado de inspiración bárdica', 'song_of_rest_die': 'Canción de descanso',
    'channel_divinity_charges': 'Canalizar divinidad', 'destroy_undead_cr': 'Destruir muertos vivientes (VD)',
    'wild_shape_max_cr': 'Forma salvaje (VD máximo)', 'wild_shape_swim': 'Forma salvaje: nadar',
    'wild_shape_fly': 'Forma salvaje: volar', 'action_surges': 'Oleada de acción', 'indomitable_uses': 'Indomable',
    'extra_attacks': 'Ataques extra', 'martial_arts': 'Artes marciales', 'ki_points': 'Puntos de ki',
    'unarmored_movement': 'Movimiento sin armadura (pies)', 'aura_range': 'Alcance del aura (pies)',
    'favored_enemies': 'Enemigos predilectos', 'favored_terrain': 'Terrenos predilectos',
    'sneak_attack': 'Ataque furtivo', 'sorcery_points': 'Puntos de hechicería', 'metamagic_known': 'Metamagias',
    'invocations_known': 'Invocaciones', 'arcane_recovery_levels': 'Recuperación arcana (niveles)',
    'magical_secrets_max_5': 'Secretos mágicos (hasta nivel 5)', 'magical_secrets_max_7': 'Secretos mágicos (hasta nivel 7)',
    'magical_secrets_max_9': 'Secretos mágicos (hasta nivel 9)',
    'mystic_arcanum_level_6': 'Arcano místico de nivel 6', 'mystic_arcanum_level_7': 'Arcano místico de nivel 7',
    'mystic_arcanum_level_8': 'Arcano místico de nivel 8', 'mystic_arcanum_level_9': 'Arcano místico de nivel 9',
}

# Competencias que no son habilidades ni salvaciones.
COMPETENCIAS = {
    'light-armor': ('armadura', 'Armaduras ligeras'), 'medium-armor': ('armadura', 'Armaduras medias'),
    'heavy-armor': ('armadura', 'Armaduras pesadas'), 'all-armor': ('armadura', 'Todas las armaduras'),
    'shields': ('armadura', 'Escudos'), 'simple-weapons': ('arma', 'Armas simples'),
    'martial-weapons': ('arma', 'Armas marciales'), 'clubs': ('arma', 'Clavas'), 'daggers': ('arma', 'Dagas'),
    'darts': ('arma', 'Dardos'), 'javelins': ('arma', 'Jabalinas'), 'maces': ('arma', 'Mazas'),
    'quarterstaffs': ('arma', 'Bastones'), 'scimitars': ('arma', 'Cimitarras'), 'sickles': ('arma', 'Hoces'),
    'slings': ('arma', 'Hondas'), 'spears': ('arma', 'Lanzas'), 'crossbows-light': ('arma', 'Ballestas ligeras'),
    'hand-crossbows': ('arma', 'Ballestas de mano'), 'longswords': ('arma', 'Espadas largas'),
    'rapiers': ('arma', 'Espadas roperas'), 'shortswords': ('arma', 'Espadas cortas'),
    'shortbows': ('arma', 'Arcos cortos'), 'longbows': ('arma', 'Arcos largos'),
    'battleaxes': ('arma', 'Hachas de batalla'), 'handaxes': ('arma', 'Hachas de mano'),
    'light-hammers': ('arma', 'Martillos ligeros'), 'warhammers': ('arma', 'Martillos de guerra'),
    'thieves-tools': ('herramienta', 'Herramientas de ladrón'), 'herbalism-kit': ('herramienta', 'Útiles de herborista'),
    'smiths-tools': ('herramienta', 'Herramientas de herrero'), 'brewers-supplies': ('herramienta', 'Útiles de cervecero'),
    'masons-tools': ('herramienta', 'Herramientas de albañil'), 'tinkers-tools': ('herramienta', 'Herramientas de hojalatero'),
    'alchemists-supplies': ('herramienta', 'Útiles de alquimista'), 'calligraphers-supplies': ('herramienta', 'Útiles de calígrafo'),
    'carpenters-tools': ('herramienta', 'Herramientas de carpintero'), 'cartographers-tools': ('herramienta', 'Herramientas de cartógrafo'),
    'cobblers-tools': ('herramienta', 'Herramientas de zapatero'), 'cooks-utensils': ('herramienta', 'Utensilios de cocinero'),
    'glassblowers-tools': ('herramienta', 'Herramientas de soplador de vidrio'), 'jewelers-tools': ('herramienta', 'Herramientas de joyero'),
    'leatherworkers-tools': ('herramienta', 'Herramientas de peletero'), 'painters-supplies': ('herramienta', 'Útiles de pintor'),
    'potters-tools': ('herramienta', 'Herramientas de alfarero'), 'weavers-tools': ('herramienta', 'Herramientas de tejedor'),
    'woodcarvers-tools': ('herramienta', 'Herramientas de tallador'),
    'bagpipes': ('herramienta', 'Gaita'), 'drum': ('herramienta', 'Tambor'), 'dulcimer': ('herramienta', 'Dulcémele'),
    'flute': ('herramienta', 'Flauta'), 'lute': ('herramienta', 'Laúd'), 'lyre': ('herramienta', 'Lira'),
    'horn': ('herramienta', 'Cuerno'), 'pan-flute': ('herramienta', 'Flauta de pan'), 'shawm': ('herramienta', 'Chirimía'),
    'viol': ('herramienta', 'Viola'), 'disguise-kit': ('herramienta', 'Útiles para disfrazarse'),
    'forgery-kit': ('herramienta', 'Útiles de falsificador'), 'navigators-tools': ('herramienta', 'Herramientas de navegante'),
    'poisoners-kit': ('herramienta', 'Útiles de envenenador'),
}

IDIOMAS = {'common': 'Común', 'dwarvish': 'Enano', 'elvish': 'Élfico', 'giant': 'Gigante', 'gnomish': 'Gnomo',
           'goblin': 'Goblin', 'halfling': 'Mediano', 'orc': 'Orco', 'abyssal': 'Abisal', 'celestial': 'Celestial',
           'draconic': 'Dracónico', 'deep-speech': 'Habla profunda', 'infernal': 'Infernal',
           'primordial': 'Primordial', 'sylvan': 'Silvano', 'undercommon': 'Infracomún'}
TAMANOS = {'Small': 'Pequeño', 'Medium': 'Mediano'}
DANO = {'acid': 'ácido', 'lightning': 'relámpago', 'fire': 'fuego', 'poison': 'veneno', 'cold': 'frío'}

RASGOS_RAZA = {
    'darkvision': 'Visión en la oscuridad', 'dwarven-resilience': 'Resistencia enana', 'stonecunning': 'Afinidad con la piedra',
    'dwarven-combat-training': 'Entrenamiento de combate enano', 'tool-proficiency': 'Competencia con herramientas',
    'fey-ancestry': 'Linaje feérico', 'trance': 'Trance', 'keen-senses': 'Sentidos agudos', 'brave': 'Valiente',
    'halfling-nimbleness': 'Agilidad de mediano', 'lucky': 'Afortunado', 'draconic-ancestry': 'Linaje dracónico',
    'breath-weapon': 'Ataque de aliento', 'damage-resistance': 'Resistencia al daño', 'gnome-cunning': 'Astucia de gnomo',
    'skill-versatility': 'Versatilidad con habilidades', 'savage-attacks': 'Ataques salvajes',
    'relentless-endurance': 'Aguante incansable', 'menacing': 'Amenazador', 'hellish-resistance': 'Resistencia infernal',
    'infernal-legacy': 'Legado infernal', 'dwarven-toughness': 'Dureza enana', 'elf-weapon-training': 'Entrenamiento con armas élficas',
    'high-elf-cantrip': 'Truco', 'extra-language': 'Idioma adicional', 'naturally-stealthy': 'Sigiloso por naturaleza',
    'artificers-lore': 'Saber del artífice', 'tinker': 'Manitas',
}
COLORES = {'black': 'Negro', 'blue': 'Azul', 'brass': 'Latón', 'bronze': 'Bronce', 'copper': 'Cobre',
           'gold': 'Oro', 'green': 'Verde', 'red': 'Rojo', 'silver': 'Plata', 'white': 'Blanco'}

# Equipo inicial: nombre en español; si es arma o armadura, su clave en armeria/data/armamento.json.
EQUIPO = {
    'arrow': 'Flechas', 'crossbow-bolt': 'Virotes', 'burglars-pack': 'Equipo de ladrón',
    'diplomats-pack': 'Equipo de diplomático', 'dungeoneers-pack': 'Equipo de explorador de mazmorras',
    'entertainers-pack': 'Equipo de artista', 'explorers-pack': 'Equipo de explorador',
    'priests-pack': 'Equipo de sacerdote', 'scholars-pack': 'Equipo de erudito',
    'clothes-common': 'Ropas comunes', 'component-pouch': 'Saquito de componentes', 'pouch': 'Bolsa',
    'spellbook': 'Libro de conjuros', 'thieves-tools': 'Herramientas de ladrón', 'lute': 'Laúd',
    'alms-box': 'Cepillo de limosnas', 'backpack': 'Mochila', 'ball-bearings-bag-of-1000': 'Bolsa de 1000 canicas',
    'bedroll': 'Saco de dormir', 'bell': 'Campanilla', 'blanket': 'Manta', 'block-of-incense': 'Bloque de incienso',
    'book': 'Libro', 'candle': 'Vela', 'case-map-or-scroll': 'Estuche para mapas o pergaminos', 'censer': 'Incensario',
    'chest': 'Cofre', 'clothes-costume': 'Disfraz', 'clothes-fine': 'Ropas finas', 'crowbar': 'Palanca',
    'disguise-kit': 'Útiles para disfrazarse', 'hammer': 'Martillo', 'ink-1-ounce-bottle': 'Tinta (frasco de 1 onza)',
    'ink-pen': 'Pluma', 'lamp': 'Lámpara', 'lantern-hooded': 'Linterna sorda', 'little-bag-of-sand': 'Bolsita de arena',
    'mess-kit': 'Utensilios de cocina', 'oil-flask': 'Frasco de aceite', 'paper-one-sheet': 'Hoja de papel',
    'parchment-one-sheet': 'Hoja de pergamino', 'perfume-vial': 'Vial de perfume', 'piton': 'Pitones',
    'rations-1-day': 'Raciones (1 día)', 'rope-hempen-50-feet': 'Cuerda de cáñamo (50 pies)',
    'sealing-wax': 'Lacre', 'small-knife': 'Cuchillo pequeño', 'soap': 'Jabón', 'string-10-feet': 'Cordel (10 pies)',
    'tinderbox': 'Yesquero', 'torch': 'Antorchas', 'vestments': 'Vestiduras', 'waterskin': 'Odre',
    'prayer-book': 'Libro de oraciones', 'prayer-wheel': 'Rueda de oraciones', 'incense': 'Incienso',
}
ARMERIA = {
    'chain-mail': 'cota-de-mallas', 'leather-armor': 'cuero', 'scale-mail': 'cota-de-escamas', 'shield': 'escudo',
    'crossbow-light': 'ballesta-ligera', 'dagger': 'daga', 'dart': 'dardo', 'greataxe': 'gran-hacha',
    'handaxe': 'hacha-de-mano', 'javelin': 'jabalina', 'longbow': 'arco-largo', 'longsword': 'espada-larga',
    'mace': 'maza', 'quarterstaff': 'baston', 'rapier': 'espada-ropera', 'scimitar': 'cimitarra',
    'shortbow': 'arco-corto', 'shortsword': 'espada-corta', 'warhammer': 'martillo-de-guerra',
}
# Categorías de equipo a elegir: filtro sobre armamento.json o lista de objetos sueltos.
CATEGORIAS = {
    'simple-weapons': ('Un arma simple', {'armeria': ['simple', 'simple-distancia']}),
    'simple-melee-weapons': ('Un arma simple cuerpo a cuerpo', {'armeria': ['simple']}),
    'martial-weapons': ('Un arma marcial', {'armeria': ['marcial', 'marcial-distancia']}),
    'martial-melee-weapons': ('Un arma marcial cuerpo a cuerpo', {'armeria': ['marcial']}),
    'arcane-foci': ('Un canalizador arcano', {'lista': ['Cristal', 'Orbe', 'Vara', 'Bastón', 'Varita']}),
    'druidic-foci': ('Un canalizador druídico', {'lista': ['Ramita de muérdago', 'Tótem', 'Bastón de madera', 'Varita de tejo']}),
    'holy-symbols': ('Un símbolo sagrado', {'lista': ['Amuleto', 'Emblema', 'Relicario']}),
    'musical-instruments': ('Un instrumento musical', {'lista': ['Gaita', 'Tambor', 'Dulcémele', 'Flauta', 'Laúd',
                                                                'Lira', 'Cuerno', 'Flauta de pan', 'Chirimía', 'Viola']}),
}

armeria = {o['clave']: o for o in json.loads((RAIZ / 'armeria' / 'data' / 'armamento.json').read_text('utf-8'))['objetos']}
equipo_en = {e['index']: e for e in bits('Equipment')}


def objeto(indice, cant=1):
    """Un objeto del equipo inicial en el formato del creador."""
    if indice in ARMERIA:
        clave = ARMERIA[indice]
        if clave not in armeria:
            avisos.append(f'Armería: no existe «{clave}» (para {indice})')
            return {'n': indice, 'cant': cant}
        return {'n': armeria[clave]['nombre'], 'cant': cant, 'armeria': clave}
    if indice not in EQUIPO:
        avisos.append(f'Equipo sin traducir: {indice}')
    o = {'n': EQUIPO.get(indice, indice), 'cant': cant}
    e = equipo_en.get(indice, {})
    if e.get('contents'):
        o['contiene'] = [{'n': EQUIPO.get(c['item']['index'], c['item']['index']), 'cant': c['quantity']}
                         for c in e['contents']]
        for c in e['contents']:
            if c['item']['index'] not in EQUIPO:
                avisos.append(f'Equipo sin traducir (contenido): {c["item"]["index"]}')
    return o


def opcion(op):
    """Convierte una opción de 5e-database ("counted_reference", "multiple", "choice"…) en una lista de piezas."""
    t = op.get('option_type')
    if t == 'counted_reference':
        return [objeto(op['of']['index'], op['count'])]
    if t == 'reference':
        return [objeto(op['item']['index'])]
    if t == 'multiple':
        return [p for it in op['items'] for p in opcion(it)]
    if t == 'choice':
        return [eleccion(op['choice'])]
    avisos.append(f'Opción de equipo desconocida: {t}')
    return []


def eleccion(ch):
    """Una elección: «elige N de estas opciones» o «elige N de esta categoría»."""
    de = ch['from']
    if de['option_set_type'] == 'equipment_category':
        cat = de['equipment_category']['index']
        if cat not in CATEGORIAS:
            avisos.append(f'Categoría de equipo sin traducir: {cat}')
        n, filtro = CATEGORIAS.get(cat, (cat, {}))
        return {'elige': ch['choose'], 'categoria': cat, 'n': n, **filtro}
    return {'elige': ch['choose'], 'opciones': [opcion(o) for o in de['options']]}


def competencia(indice):
    if indice.startswith('skill-'):
        return ('habilidad', HAB_EN[indice[6:]])
    if indice.startswith('saving-throw-'):
        return ('salvacion', CAR_EN[indice[13:]])
    if indice not in COMPETENCIAS:
        avisos.append(f'Competencia sin traducir: {indice}')
    return COMPETENCIAS.get(indice, ('otra', indice))


def lista_competencias(indices):
    out = {}
    for i in indices:
        tipo, valor = competencia(i)
        if tipo != 'salvacion':
            out.setdefault(tipo, []).append(valor)
    return out


def eleccion_competencias(pc):
    """«Elige N habilidades/herramientas de…» (puede anidar, como el monje: herramienta o instrumento)."""
    opciones = []
    for o in pc['from']['options']:
        if o['option_type'] == 'choice':
            sub = eleccion_competencias(o['choice'])
            opciones.extend(sub['de'])
        else:
            opciones.append(competencia(o['item']['index'])[1])
    tipo = competencia(pc['from']['options'][0].get('item', {}).get('index', 'lute'))[0] \
        if pc['from']['options'][0]['option_type'] != 'choice' else 'herramienta'
    return {'tipo': tipo, 'elige': pc['choose'], 'de': opciones}


def texto(h):
    return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h))).strip()


# ------------------------------------------------------------------ rasgos por nivel (tabla española)
def rasgos_por_nivel(clase_es):
    """Lee la tabla de la clase en el Wikidot: {nivel: [{n, id?}]} con los nombres en español."""
    h = clase_es['html']
    tabla = h[h.find('<table'):h.find('</table>')]
    filas = re.findall(r'<tr>(.*?)</tr>', tabla, re.S)
    cab = [texto(c).lower() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', filas[0], re.S)]
    col = next((i for i, c in enumerate(cab) if c.startswith('rasgo')), 2)
    out, nivel = {}, 0
    for f in filas[1:]:
        celdas = re.findall(r'<td[^>]*>(.*?)</td>', f, re.S)
        if len(celdas) <= col:
            continue
        m = re.match(r'\d+', texto(celdas[0]))
        nivel = int(m.group()) if m else nivel + 1  # alguna fila trae la celda del nivel vacía
        lista = []
        for parte in re.split(r',(?![^<]*</a>)', celdas[col]):
            n = texto(parte).strip(' .')
            if not n or n in ('—', '-'):
                continue
            a = re.search(r'data-wd="clases:[^#"]+#([^"]+)"', parte)
            lista.append({'n': n[0].upper() + n[1:], **({'id': a.group(1)} if a else {})})
        out[nivel] = lista
    if len(out) != 20:
        avisos.append(f'{clase_es["id"]}: la tabla de rasgos tiene {len(out)} niveles, no 20')
    return out


# Rasgos de la subclase del SRD: niveles (reglas 2014) en el orden en que el Wikidot los trae,
# más los que faltan en la traducción (solo nombre).
SUB_NIVELES = {'barbaro': [3, 6, 10, 14], 'bardo': [3, 6, 14], 'brujo': [1, 1, 6, 10, 14], 'clerigo': [1, 2, 6, 8, 17],
               'druida': [2, 3, 10, 14], 'explorador': [3, 7, 11, 15], 'guerrero': [3, 7, 10, 15, 18],
               'hechicero': [1, 14, 18], 'mago': [2, 2, 6, 10, 14], 'monje': [3, 6, 11], 'paladin': [3, 3],
               'picaro': [3, 3, 9, 13, 17]}
SUB_FALTAN = {'bardo': [(3, 'Competencias adicionales')], 'druida': [(2, 'Truco adicional')],
              'hechicero': [(6, 'Afinidad elemental')], 'monje': [(17, 'Palma temblorosa')],
              'paladin': [(7, 'Aura de devoción'), (15, 'Pureza de espíritu'), (20, 'Nimbo sagrado')]}
# Regla de la casa (2026-12-22): el dado de Artes marciales del monje sigue la tabla de 2024.
MONJE_ARTES_2024 = [(17, '1d12'), (11, '1d10'), (5, '1d8'), (1, '1d6')]


def rasgos_subclase(cid, ce, tabla):
    en_tabla = {r.get('id') for f in tabla.values() for r in f['rasgos']}
    sub = [r for r in ce['rasgos'] if r['id'] not in en_tabla]
    niveles = SUB_NIVELES[cid]
    if len(sub) != len(niveles):
        avisos.append(f'{cid}: {len(sub)} rasgos de subclase y {len(niveles)} niveles')
    out = [{'n': r['n'], 'nivel': n, 'id': r['id'], 'html': r['html']} for r, n in zip(sub, niveles)]
    out += [{'n': n, 'nivel': lv} for lv, n in SUB_FALTAN.get(cid, [])]
    return sorted(out, key=lambda r: r['nivel'])


# ------------------------------------------------------------------ clases
def clases():
    es = {c['id']: c for c in datos('clases')['srd']}
    niveles = {lv['index']: lv for lv in bits('Levels') if 'subclass' not in lv}
    out = {}
    for c in bits('Classes'):
        cid = CLASE_ID[c['index']]
        ce = es[cid]
        comp = lista_competencias(p['index'] for p in c['proficiencies'])
        elecciones = [eleccion_competencias(pc) for pc in c['proficiency_choices']]
        hab = next(e for e in elecciones if e['tipo'] == 'habilidad')
        if c['index'] == 'bard':  # «tres cualesquiera»
            hab = {'tipo': 'habilidad', 'elige': 3, 'de': [h[0] for h in HABILIDADES]}
        mc = c['multi_classing']
        if mc.get('prerequisites'):
            req = {'todas': {CAR_EN[p['ability_score']['index']]: p['minimum_score'] for p in mc['prerequisites']}}
        else:
            req = {'alguna': {CAR_EN[o['ability_score']['index']]: o['minimum_score']
                              for o in mc['prerequisite_options']['from']['options']}}
        req['competencias'] = lista_competencias(x['index'] for x in mc.get('proficiencies', []))
        req['elige'] = [eleccion_competencias(pc) for pc in mc.get('proficiency_choices', [])]
        if c['index'] == 'bard':  # «una habilidad cualquiera»
            req['elige'] = [{'tipo': 'habilidad', 'elige': 1, 'de': [h[0] for h in HABILIDADES]}] + \
                [e for e in req['elige'] if e['tipo'] != 'habilidad']
        rasgos = rasgos_por_nivel(ce)
        tabla = {}
        for n in range(1, 21):
            lv = niveles[f'{c["index"]}-{n}']
            fila = {'bc': lv['prof_bonus'], 'rasgos': rasgos.get(n, [])}
            if lv.get('ability_score_bonuses') and n > 1 and lv['ability_score_bonuses'] > niveles[f'{c["index"]}-{n - 1}']['ability_score_bonuses']:
                fila['mejora'] = True
            cs = {}
            for k, v in (lv.get('class_specific') or {}).items():
                if k not in CONTADORES:
                    continue
                if isinstance(v, dict) and 'dice_count' in v:
                    v = f'{v["dice_count"]}d{v["dice_value"]}'
                cs[k] = v
            if cs:
                fila['clase'] = cs
            sc = lv.get('spellcasting')
            if sc:
                esp = [sc.get(f'spell_slots_level_{i}', 0) for i in range(1, 10)]
                while esp and not esp[-1]:
                    esp.pop()
                if cid == 'brujo':
                    fila['pacto'] = {'espacios': max(esp) if esp else 0, 'nivel': len(esp)}
                elif esp:
                    fila['espacios'] = esp
                if sc.get('cantrips_known'):
                    fila['trucos'] = sc['cantrips_known']
                if sc.get('spells_known'):
                    fila['conocidos'] = sc['spells_known']
            tabla[n] = fila
        if cid == 'monje':
            for n, fila in tabla.items():
                fila.setdefault('clase', {})['martial_arts'] = next(d for desde, d in MONJE_ARTES_2024 if n >= desde)
        sub_nivel, sub_n = SUBCLASE[cid]
        caster = (c.get('spellcasting') or {}).get('spellcasting_ability', {}).get('index')
        item = {
            'n': ce['n'], 'en': c['name'], 'dg': c['hit_die'],
            'salv': [CAR_EN[s['index']] for s in c['saving_throws']],
            'competencias': comp,
            'habilidades': {'elige': hab['elige'], 'de': hab['de']},
            'herramientas_elige': [e for e in elecciones if e['tipo'] == 'herramienta'] or None,
            'equipo': {
                'fijo': [objeto(e['equipment']['index'], e['quantity']) for e in c['starting_equipment']],
                'elecciones': [eleccion(o) for o in c['starting_equipment_options']],
                'oro': {'dados': ORO[cid][0], 'por': ORO[cid][1]},
            },
            'subclase': {'nivel': sub_nivel, 'n': sub_n, 'srd': ce.get('subclase_srd'), 'rasgos': rasgos_subclase(cid, ce, tabla)},
            'multiclase': req,
            'niveles': tabla,
        }
        if caster:
            item['conjuros'] = {'car': CAR_EN[caster], 'modo': LANZADOR[cid],
                                'desde': next(n for n in range(1, 21) if 'espacios' in tabla[n] or 'pacto' in tabla[n] and tabla[n]['pacto']['espacios'])}
        if item['herramientas_elige'] is None:
            del item['herramientas_elige']
        out[cid] = item
    if len(out) != 12:
        avisos.append(f'Clases: {len(out)} de 12')
    return dict(sorted(out.items()))


# ------------------------------------------------------------------ razas
def mejoras(lista):
    return {CAR_EN[b['ability_score']['index']]: b['bonus'] for b in lista}


def rasgos_raza(trait_refs, traits):
    rasgos, comp, eleg, extra = [], {}, [], {}
    for t in trait_refs:
        idx = t['index']
        tr = traits[idx]
        rasgos.append(RASGOS_RAZA.get(idx) or avisos.append(f'Rasgo de raza sin traducir: {idx}') or idx)
        for k, v in lista_competencias(p['index'] for p in tr.get('proficiencies', [])).items():
            comp.setdefault(k, []).extend(v)
        if tr.get('proficiency_choices'):
            eleg.append(eleccion_competencias(tr['proficiency_choices']))
        ts = tr.get('trait_specific') or {}
        if 'subtrait_options' in ts:  # linaje dracónico
            extra['linajes'] = []
            for o in ts['subtrait_options']['from']['options']:
                sub = traits[o['item']['index']]
                color = o['item']['index'].rsplit('-', 1)[1]
                bw = sub['trait_specific']['breath_weapon']
                extra['linajes'].append({
                    'n': COLORES[color], 'dano': DANO[sub['trait_specific']['damage_type']['index']],
                    'aliento': {'area': f'{bw["area_of_effect"]["size"]} pies ({ "línea" if bw["area_of_effect"]["type"] == "line" else "cono"})',
                                'salv': CAR_EN[bw['dc']['dc_type']['index']]}})
        if 'spell_options' in ts:
            extra['truco'] = {'elige': 1, 'clase': 'mago', 'car': 'int'}
        if idx == 'darkvision':
            extra['vision'] = 60
        if idx == 'dwarven-toughness':
            extra['pg_por_nivel'] = 1
        if idx == 'extra-language':
            extra['idiomas_elige'] = 1
    return rasgos, comp, eleg, extra


def razas():
    es = {r['id']: r for r in datos('razas')['srd']}
    traits = {t['index']: t for t in bits('Traits')}
    subrazas = {s['index']: s for s in bits('Subraces')}
    out = {}
    for r in bits('Races'):
        rid = RAZA_ID[r['index']]
        rasgos, comp, eleg, extra = rasgos_raza(r['traits'], traits)
        item = {'n': es[rid]['n'], 'en': r['name'], 'vel': r['speed'], 'tam': TAMANOS[r['size']],
                'car': mejoras(r['ability_bonuses']), 'idiomas': [IDIOMAS[l['index']] for l in r['languages']],
                'rasgos': rasgos}
        if r.get('ability_bonus_options'):
            o = r['ability_bonus_options']
            item['car_elige'] = {'elige': o['choose'], 'bono': o['from']['options'][0]['bonus'],
                                 'de': [CAR_EN[x['ability_score']['index']] for x in o['from']['options']]}
        if r.get('language_options'):
            item['idiomas_elige'] = r['language_options']['choose']
        if comp:
            item['competencias'] = comp
        if eleg:
            item['elecciones'] = eleg
        item.update(extra)
        if r.get('subraces'):
            item['subrazas'] = {}
            for s in r['subraces']:
                sr = subrazas[s['index']]
                sid, sn = SUBRAZA[s['index']]
                srasgos, scomp, seleg, sextra = rasgos_raza(sr['racial_traits'], traits)
                si = {'n': sn, 'car': mejoras(sr['ability_bonuses']), 'rasgos': srasgos}
                if scomp:
                    si['competencias'] = scomp
                if seleg:
                    si['elecciones'] = seleg
                si.update(sextra)
                item['subrazas'][sid] = si
        item['aspecto'] = ASPECTO[rid]
        out[rid] = item
    return out


# ------------------------------------------------------------------ trasfondos
def trasfondos():
    es = {t['id']: t for t in datos('trasfondos')['srd']}
    out = {}
    for b in bits('Backgrounds'):
        tid = {'acolyte': 'acolito'}[b['index']]
        comp = lista_competencias(p['index'] for p in b['starting_proficiencies'])
        item = {'n': es[tid]['n'], 'en': b['name'], 'habilidades': comp.pop('habilidad', []),
                'equipo': {'fijo': [objeto(e['equipment']['index'], e['quantity']) for e in b['starting_equipment']],
                           'elecciones': [eleccion(o) for o in b.get('starting_equipment_options', [])],
                           'po': b['starting_gold']['quantity']},
                'rasgo': 'Refugio de los fieles'}
        # 5e-database solo trae ropas y bolsa; el resto del equipo del Acólito (SRD 5.1, pág. 60).
        item['equipo']['fijo'] += [objeto('vestments'), objeto('incense', 5)]
        item['equipo']['elecciones'].append({'elige': 1, 'opciones': [[objeto('prayer-book')], [objeto('prayer-wheel')]]})
        if comp:
            item['competencias'] = comp
        if b.get('language_options'):
            item['idiomas_elige'] = b['language_options']['choose']
        if tid == 'acolito':
            item['sugeridas'] = ACOLITO_SUGERIDAS
        out[tid] = item
    return out


# Características sugeridas del Acólito (SRD 5.1), traducidas para el creador.
ACOLITO_SUGERIDAS = {
    'personalidad': {'elige': 2, 'de': [
        'Idolatro a un héroe concreto de mi fe y siempre hablo de sus hazañas y su ejemplo.',
        'Encuentro puntos en común hasta entre los peores enemigos: empatizo con ellos y siempre busco la paz.',
        'Veo presagios en cada suceso. Los dioses intentan hablarnos; solo hay que escuchar.',
        'Nada puede quebrar mi optimismo.',
        'Cito (o cito mal) textos sagrados y proverbios en casi cualquier situación.',
        'Soy tolerante (o intolerante) con otras fes y respeto (o condeno) el culto a otros dioses.',
        'He disfrutado de buena comida, bebida y la alta sociedad de mi templo. La vida dura me irrita.',
        'He pasado tanto tiempo en el templo que tengo poca experiencia tratando con la gente de fuera.']},
    'ideales': {'elige': 1, 'de': [
        'Tradición. Hay que preservar y mantener las antiguas tradiciones de culto y sacrificio. (Legal)',
        'Caridad. Siempre intento ayudar a los necesitados, cueste lo que cueste. (Buena)',
        'Cambio. Debemos ayudar a traer los cambios que los dioses obran en el mundo. (Caótica)',
        'Poder. Espero llegar algún día a la cima de la jerarquía de mi fe. (Legal)',
        'Fe. Confío en que mi deidad guiará mis actos. Si trabajo duro, todo saldrá bien. (Legal)',
        'Aspiración. Busco ser digno del favor de mi dios comparando mis actos con sus enseñanzas. (Cualquiera)']},
    'vinculos': {'elige': 1, 'de': [
        'Daría la vida por recuperar una antigua reliquia de mi fe que se perdió hace mucho.',
        'Algún día me vengaré de la jerarquía corrupta del templo que me tachó de hereje.',
        'Le debo la vida al sacerdote que me acogió cuando murieron mis padres.',
        'Todo lo que hago es por la gente común.',
        'Haré lo que sea por proteger el templo donde serví.',
        'Busco preservar un texto sagrado que mis enemigos consideran herético y quieren destruir.']},
    'defectos': {'elige': 1, 'de': [
        'Juzgo a los demás con dureza, y a mí aún más.',
        'Confío demasiado en quienes tienen poder dentro de la jerarquía de mi templo.',
        'Mi piedad a veces me hace confiar a ciegas en quien dice compartir mi fe.',
        'Soy inflexible en mi manera de pensar.',
        'Desconfío de los desconocidos y espero lo peor de ellos.',
        'Cuando me pongo una meta, me obsesiono con ella a costa de todo lo demás.']},
}

# Cómo suele verse cada raza del SRD (resumen propio de sus datos de edad y tamaño).
ASPECTO = {
    'enano': {'altura': '1,20–1,50 m', 'peso': 'unos 70 kg', 'edad': 'adulto a los 50, vive unos 350 años', 'rasgos': 'robusto y ancho, a menudo con barba larga'},
    'elfo': {'altura': '1,50–1,80 m', 'peso': 'esbelto, 50–65 kg', 'edad': 'adulto hacia los 100, vive hasta 750 años', 'rasgos': 'orejas puntiagudas, rasgos finos, sin vello facial'},
    'mediano': {'altura': 'unos 90 cm', 'peso': 'unos 18 kg', 'edad': 'adulto a los 20, vive unos 150 años', 'rasgos': 'pequeño y ágil, pies descalzos y cabello rizado'},
    'humano': {'altura': '1,50–1,90 m', 'peso': '55–110 kg', 'edad': 'adulto a los 18, vive menos de un siglo', 'rasgos': 'muy variados en piel, pelo y complexión'},
    'draconido': {'altura': 'cerca de 1,85 m', 'peso': 'unos 110 kg', 'edad': 'adulto a los 15, vive unos 80 años', 'rasgos': 'escamas del color de su linaje, cabeza de dragón, sin cola'},
    'gnomo': {'altura': '0,90–1,20 m', 'peso': 'unos 18 kg', 'edad': 'adulto a los 40, vive 350 a 500 años', 'rasgos': 'pequeño, ojos vivaces, nariz grande'},
    'semielfo': {'altura': '1,50–1,80 m', 'peso': '55–80 kg', 'edad': 'adulto a los 20, vive más de 180 años', 'rasgos': 'orejas algo puntiagudas, mezcla de rasgos humanos y élficos'},
    'semiorco': {'altura': '1,50–1,95 m', 'peso': '70–125 kg', 'edad': 'adulto a los 14, rara vez pasa de los 75', 'rasgos': 'piel grisácea o verdosa, colmillos inferiores, complexión fuerte'},
    'tiefling': {'altura': '1,50–1,80 m', 'peso': '55–80 kg', 'edad': 'como un humano', 'rasgos': 'cuernos, cola, ojos de un solo color y piel de rojos a humanos'},
}

salida = {
    'version': 1,
    'fuente': '5e-database (SRD 5.1, CC BY 4.0) + nombres del Wikidot; solo números y nombres',
    'caracteristicas': [{'id': k, 'n': n} for k, n, _ in CAR],
    'habilidades': [{'id': k, 'n': n, 'car': c} for k, n, c, _ in HABILIDADES],
    'metodos': {
        'estandar': [15, 14, 13, 12, 10, 8],
        'puntos': {'total': 27, 'min': 8, 'max': 15, 'coste': {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9}},
        'dados': {'tirada': '4d6', 'descarta': 'menor'},
    },
    'xp': [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000,
           165000, 195000, 225000, 265000, 305000, 355000],
    'contadores': CONTADORES,
    'idiomas': list(IDIOMAS.values()),
    'clases': clases(),
    'razas': razas(),
    'trasfondos': trasfondos(),
}
destino = RAIZ / 'wikidot' / 'data' / 'creacion.json'
destino.write_text(json.dumps(salida, ensure_ascii=False, separators=(',', ':')), 'utf-8')
print(f'{destino}: {destino.stat().st_size // 1024} KB · {len(salida["clases"])} clases, '
      f'{len(salida["razas"])} razas, {len(salida["trasfondos"])} trasfondos')
for a in sorted(set(avisos)):
    print('  aviso:', a)
