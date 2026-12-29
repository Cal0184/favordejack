#!/usr/bin/env python3
"""
Wikidot de Bonfyr · construye wikidot/data/*.json a partir de fuentes abiertas.

Solo se usa en desarrollo (no se sube al servidor). Fuentes:

  * Texto en español: traducción comunitaria del SRD 5.1 para Foundry VTT
    https://github.com/HonzoNebro/dnd5e-es-compendium  (carpeta es/compendium)
  * Datos estructurados (nivel, escuela, rareza…): 5e-database, SRD 2014
    https://github.com/5e-bits/5e-database  (carpeta src/2014/en)
  * Orden e índice de la wiki: portada de dnd5e.wikidot.com guardada por el dueño
    (solo nombres y enlaces; el texto de los libros no se copia).

El contenido de reglas es el System Reference Document 5.1 de Wizards of the Coast,
publicado con licencia Creative Commons Attribution 4.0 (CC BY 4.0).

Uso:
  python3 -I construir.py <dnd5e-es-compendium> <5e-database> <portada.htm> <salida>
"""
import html
import json
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ES, DB, PORTADA, SALIDA = (Path(a) for a in sys.argv[1:5])

sys.path.insert(0, str(Path(__file__).resolve().parent))
from diccionario import (  # noqa: E402
    CLASES, CLASES_FUERA, ESCUELAS, RAREZAS, TIPOS_OBJETO, OBJETOS_PADRE, SUBCLASES_SRD,
    RAZAS, REGLAS_GRUPOS, traducir_nombre_indice,
)


def cargar_es(nombre):
    return json.loads((ES / 'es' / 'compendium' / f'dnd5e.{nombre}.json').read_text('utf-8'))['entries']


def cargar_db(nombre):
    return json.loads((DB / 'src' / '2014' / 'en' / f'5e-SRD-{nombre}.json').read_text('utf-8'))


def slug(texto):
    t = unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def clave(texto):
    """Normaliza un nombre para emparejar (sin tildes, sin paréntesis, minúsculas)."""
    t = re.sub(r'\(.*?\)', '', texto)
    return slug(t)


def norm_en(texto):
    return re.sub(r'[^a-z0-9+]+', ' ', texto.lower().replace('’', "'")).strip()


# ------------------------------------------------------------------ limpieza HTML

PERMITIDAS = {
    'p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot',
    'tr', 'th', 'td', 'caption', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'hr', 'span', 'a', 'div',
}
VACIAS = {'br', 'hr'}
ATRIBUTOS = {'span': {'class', 'data-tirada'}, 'a': {'data-wd'}, 'td': {'colspan', 'rowspan'}, 'th': {'colspan', 'rowspan'}}


class Limpiador(HTMLParser):
    """Deja solo etiquetas y atributos de la lista; todo lo demás se convierte en texto."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.pila = []

    def handle_starttag(self, tag, attrs):
        if tag == 'h1':
            tag = 'h2'
        if tag not in PERMITIDAS:
            return
        permit = ATRIBUTOS.get(tag, set())
        partes = [tag]
        for k, v in attrs:
            if k in permit and v is not None:
                if k == 'class' and v != 'wd-dado':
                    continue
                partes.append(f'{k}="{html.escape(v, quote=True)}"')
        self.out.append('<' + ' '.join(partes) + '>')
        if tag not in VACIAS:
            self.pila.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag in VACIAS:
            self.out.append(f'<{tag}>')

    def handle_endtag(self, tag):
        if tag == 'h1':
            tag = 'h2'
        if tag not in PERMITIDAS or tag in VACIAS or tag not in self.pila:
            return
        while self.pila:
            t = self.pila.pop()
            self.out.append(f'</{t}>')
            if t == tag:
                break

    def handle_data(self, data):
        self.out.append(html.escape(data, quote=False))

    def resultado(self):
        while self.pila:
            self.out.append(f'</{self.pila.pop()}>')
        return ''.join(self.out)


def limpiar(fragmento):
    p = Limpiador()
    p.feed(fragmento)
    p.close()
    texto = p.resultado()
    texto = re.sub(r'<p>\s*</p>', '', texto)
    return texto.strip()


# ------------------------------------------------------------------ enlaces internos

ENLACES = {}  # (paquete, clave del nombre en español) -> "categoria:id"


def registrar(paquete, nombre_es, destino):
    ENLACES.setdefault((paquete, clave(nombre_es)), destino)


def convertir_marcas(texto, propio=None):
    """Pasa las marcas de Foundry a HTML propio.

    @Compendium[dnd5e.spells.ID]{Nombre} → enlace interno si existe, si no texto en cursiva.
    [[/r 2d6]] → ficha de dado que se puede tirar.
    propio(paquete, id, nombre) permite a una página resolver sus propios enlaces (rasgos de clase).
    """
    def compendio(m):
        paquete, ident, nombre = m.group(1), m.group(2), m.group(3)
        if propio:
            r = propio(paquete, ident, nombre)
            if r:
                return r
        destino = ENLACES.get((paquete, clave(nombre)))
        if destino:
            return f'<a data-wd="{destino}">{html.escape(nombre, quote=False)}</a>'
        return f'<em>{html.escape(nombre, quote=False)}</em>'

    # Enlaces de Foundry ya convertidos a HTML: se pasan a la marca @Compendium.
    texto = re.sub(
        r'<a [^>]*data-pack="dnd5e\.([a-z]+)"[^>]*data-id="([A-Za-z0-9]+)"[^>]*>(?:\s*<i[^>]*></i>)?\s*(.*?)</a>',
        lambda m: f'@Compendium[dnd5e.{m.group(1)}.{m.group(2)}]{{{m.group(3).strip()}}}', texto, flags=re.S)
    texto = re.sub(r'@Compendi(?:um|o)\[(?:dnd5e|world)\.([a-z]+)\.([A-Za-z0-9]+)\]\{([^}]*)\}', compendio, texto)
    texto = re.sub(r'@(?:Compendi(?:um|o)|JournalEntry|UUID)\[[^\]]*\]\{([^}]*)\}', r'<em>\1</em>', texto)
    texto = re.sub(r'@(?:Compendi(?:um|o)|JournalEntry|UUID)\[[^\]]*\]', '', texto)

    def dado(m):
        expr = re.sub(r'\s+', '', m.group(1))
        expr = re.sub(r'\[[^\]]*\]', '', expr)  # quita etiquetas tipo 1d6[fuego]
        if not re.fullmatch(r'[0-9dDkhl+\-*/()]+', expr):
            return html.escape(m.group(1))
        return f'<span class="wd-dado" data-tirada="{expr}">{expr}</span>'

    texto = re.sub(r'\[\[/r\s*([^\]]+)\]\]', dado, texto)
    texto = texto.replace('&nbsp;{creature}&nbsp;', ' la criatura ').replace('{creature}', 'la criatura')
    return texto


# ------------------------------------------------------------------ traducción de metadatos de conjuros

def unidades(t):
    t = t.replace('feet', 'pies').replace('foot', 'pie').replace('miles', 'millas').replace('mile', 'milla')
    return t


def tiempo_lanzamiento(t):
    tabla = {
        '1 action': '1 acción', '1 bonus action': '1 acción adicional', '1 reaction': '1 reacción',
        '1 minute': '1 minuto', '10 minutes': '10 minutos', '1 hour': '1 hora', '8 hours': '8 horas',
        '12 hours': '12 horas', '24 hours': '24 horas',
    }
    return tabla.get(t, t)


def alcance(t):
    tabla = {'Touch': 'Toque', 'Self': 'Personal', 'Sight': 'Vista', 'Special': 'Especial', 'Unlimited': 'Ilimitado'}
    return tabla.get(t, unidades(t))


def duracion(t):
    tabla = {'Instantaneous': 'Instantáneo', 'Until dispelled': 'Hasta ser disipado', 'Special': 'Especial'}
    if t in tabla:
        return tabla[t]
    t2 = t.replace('Up to ', 'Hasta ')
    for en, es in (('minutes', 'minutos'), ('minute', 'minuto'), ('hours', 'horas'), ('hour', 'hora'),
                   ('rounds', 'asaltos'), ('round', 'asalto'), ('days', 'días'), ('day', 'día')):
        t2 = re.sub(rf'\b{en}\b', es, t2)
    return t2


# ------------------------------------------------------------------ conjuros

# La traducción de la comunidad repite algunos nombres; se usa el del SRD 5.1 oficial en español.
NOMBRES_CONJUROS = {
    'Arcane Hand': 'Mano arcana',  # la comunidad la llama «Mano de mago», igual que Mage Hand
}


def construir_conjuros():
    es = cargar_es('spells')
    idx = {norm_en(k): k for k in es}
    datos = cargar_db('Spells')
    salida = []
    usados = {}
    for s in datos:
        k = idx.get(norm_en(s['name']))
        e = es[k] if k else None
        nombre = NOMBRES_CONJUROS.get(s['name']) or (e['name'] if e else s['name'])
        ident = slug(nombre)
        if ident in usados:  # dos conjuros con la misma dirección: uno taparía al otro
            sys.exit(f'Conjuros con el mismo nombre: {usados[ident]} y {s["name"]} → «{nombre}». '
                     'Añade uno a NOMBRES_CONJUROS.')
        usados[ident] = s['name']
        registrar('spells', nombre, f'conjuros:{ident}')
        salida.append({'_e': e, '_s': s, 'id': ident, 'n': nombre})

    resultado = []
    for x in salida:
        e, s = x['_e'], x['_s']
        html_txt = limpiar(convertir_marcas(e['description'])) if e else ''
        material = (e or {}).get('material') or ''
        comp = ', '.join(s['components'])
        if 'M' in s['components'] and material:
            comp += f' ({material})'
        clases = sorted({CLASES[c['name']] for c in s['classes'] if c['name'] in CLASES})
        resultado.append({
            'id': x['id'], 'n': x['n'], 'en': s['name'], 'nivel': s['level'],
            'escuela': ESCUELAS[s['school']['name']], 'clases': clases,
            'tiempo': tiempo_lanzamiento(s['casting_time']), 'alcance': alcance(s['range']),
            'comp': comp, 'duracion': duracion(s['duration']), 'conc': bool(s['concentration']),
            'ritual': bool(s['ritual']), 'html': html_txt,
            'wikidot': f"https://dnd5e.wikidot.com/spell:{s['index']}",
        })
    resultado.sort(key=lambda r: (r['nivel'], clave(r['n'])))
    return resultado


# ------------------------------------------------------------------ objetos mágicos

def construir_objetos():
    es = cargar_es('items')
    idx = {norm_en(k): k for k in es}
    datos = cargar_db('Magic-Items')
    res = []
    for m in datos:
        if m['variant']:
            continue
        if m['name'] in OBJETOS_PADRE:
            nombre, fuente = OBJETOS_PADRE[m['name']]
            e = es[fuente]
        else:
            k = idx.get(norm_en(m['name']))
            if not k:
                print('  objeto sin traducción:', m['name'], file=sys.stderr)
                continue
            e = es[k]
            nombre = e['name']
        nombre = re.sub(r'\s*\((?:[A-Z][a-z]+ ?)+\)$', '', nombre) if re.search(r'\([A-Z][a-z]+ [A-Z]', nombre) else nombre
        ident = slug(nombre)
        registrar('items', e['name'], f'objetos:{ident}')
        res.append({'_e': e, 'id': ident, 'n': nombre, 'en': m['name'],
                    'tipo': TIPOS_OBJETO.get(m['equipment_category']['name'], m['equipment_category']['name']),
                    'rareza': RAREZAS.get(m['rarity']['name'], m['rarity']['name']),
                    'sintonia': 'requires attunement' in ' '.join(m.get('desc', [])[:1]).lower(),
                    'variantes': [v['name'] for v in m.get('variants', [])]})
    # variantes en español: usar el nombre traducido de cada variante cuando exista
    for r in res:
        vs = []
        for v in r.pop('variantes'):
            k = idx.get(norm_en(v))
            vs.append(es[k]['name'] if k else None)
        r['variantes'] = [v for v in vs if v]
    salida = []
    for r in res:
        e = r.pop('_e')
        r['html'] = limpiar(convertir_marcas(e['description']))
        r['wikidot'] = 'https://dnd5e.wikidot.com/wondrous-items'
        salida.append(r)
    salida.sort(key=lambda r: clave(r['n']))
    # ids únicos
    vistos = {}
    for r in salida:
        if r['id'] in vistos:
            vistos[r['id']] += 1
            r['id'] = f"{r['id']}-{vistos[r['id']]}"
        else:
            vistos[r['id']] = 1
    return salida


# ------------------------------------------------------------------ reglas (capítulos del SRD)

def construir_reglas():
    es = cargar_es('rules')
    res = []
    for k, e in es.items():
        if k.startswith('*'):
            continue
        nombre = re.sub(r'^\d+\.\s*', '', e['name']).strip()
        nombre = re.sub(r'^Ap[eé]ndice [A-Z]+-?[A-Z]?:\s*', '', nombre)
        ident = slug(nombre)
        registrar('rules', e['name'], f'reglas:{ident}')
        registrar('rules', nombre, f'reglas:{ident}')
        res.append({'_e': e, 'id': ident, 'n': nombre, 'en': k, 'grupo': REGLAS_GRUPOS.get(k, 'Otras reglas')})
    return res


def terminar_reglas(res):
    salida = []
    for r in res:
        e = r.pop('_e')
        r['html'] = limpiar(convertir_marcas(e['description']))
        salida.append(r)
    orden = list(dict.fromkeys(REGLAS_GRUPOS.values())) + ['Otras reglas']
    salida.sort(key=lambda r: (orden.index(r['grupo']) if r['grupo'] in orden else 99, clave(r['n'])))
    return salida


# ------------------------------------------------------------------ clases

def construir_clases(indice):
    es = cargar_es('classes')
    rasgos = cargar_es('classfeatures')
    por_nombre = {}
    for k, v in rasgos.items():
        por_nombre.setdefault(clave(v['name']), v)
        por_nombre.setdefault(clave(k), v)
    res = []
    for en, v in es.items():
        nombre = CLASES[en]
        ident = slug(nombre)
        orden = []
        vistos = {}

        def propio(paquete, rid, etiqueta):
            if paquete != 'classfeatures':
                return None
            if rid not in vistos:
                base = re.sub(r'\s*\(.*?\)\s*$', '', etiqueta).strip()
                r = por_nombre.get(clave(base))
                vistos[rid] = (base, r)
                orden.append(rid)
            base, r = vistos[rid]
            if not r:
                return f'<em>{html.escape(etiqueta, quote=False)}</em>'
            return f'<a data-wd="clases:{ident}#r-{rid.lower()}">{html.escape(etiqueta, quote=False)}</a>'

        cuerpo = limpiar(convertir_marcas(v['description'], propio))
        secciones = []
        for rid in orden:
            base, r = vistos[rid]
            if not r:
                continue
            secciones.append({'id': f'r-{rid.lower()}', 'n': base, 'html': limpiar(convertir_marcas(r['description']))})
        res.append({
            'id': ident, 'n': nombre, 'en': en, 'html': cuerpo, 'rasgos': secciones,
            'subclase_srd': SUBCLASES_SRD.get(en, ''),
            'otras': indice.get('subclases', {}).get(en, []),
            'wikidot': f'https://dnd5e.wikidot.com/{en.lower()}',
        })
        registrar('classes', nombre, f'clases:{ident}')
    res.sort(key=lambda r: clave(r['n']))
    fuera = [{'id': slug(n), 'n': n, 'en': en, 'otras': indice.get('subclases', {}).get(en, []),
              'wikidot': f"https://dnd5e.wikidot.com/{'blood-hunter' if en == 'Blood' else en.lower()}"}
             for en, n in CLASES_FUERA.items()]
    for en in ('Mystic',):
        if indice.get('subclases', {}).get(en):
            fuera.append({'id': 'mistico', 'n': 'Místico (UA)', 'en': en, 'otras': indice['subclases'][en],
                          'wikidot': 'https://dnd5e.wikidot.com/mystic'})
    return {'srd': res, 'fuera': fuera}


# ------------------------------------------------------------------ razas, trasfondos, dotes

def construir_razas():
    es = cargar_es('races')
    res = []
    for en, (nombre, subrazas) in RAZAS.items():
        e = es[en]
        ident = slug(nombre)
        partes = [limpiar(convertir_marcas(e['description']))]
        subs = []
        for sub_en in subrazas:
            s = es.get(sub_en)
            if s:
                subs.append({'n': s['name'], 'html': limpiar(convertir_marcas(s['description']))})
        res.append({'id': ident, 'n': nombre, 'en': en, 'html': partes[0], 'subrazas': subs,
                    'wikidot': f"https://dnd5e.wikidot.com/lineage:{slug(en)}"})
        registrar('races', nombre, f'razas:{ident}')
    return res


def construir_trasfondos():
    es = cargar_es('backgrounds')
    e = es['Acolyte']
    rasgo = es.get('Shelter of the Faithful')
    html_txt = limpiar(convertir_marcas(e['description']))
    if rasgo:
        html_txt += '<h3>' + html.escape(rasgo['name']) + '</h3>' + limpiar(convertir_marcas(rasgo['description']))
    return [{'id': 'acolito', 'n': e['name'], 'en': 'Acolyte', 'html': html_txt,
             'wikidot': 'https://dnd5e.wikidot.com/background:acolyte'}]


def construir_dotes():
    # El SRD 5.1 solo trae una dote; traducción propia del texto de 5e-database (CC BY 4.0).
    return [{
        'id': 'apresador', 'n': 'Apresador', 'en': 'Grappler',
        'html': (
            '<p><em>Requisito: Fuerza 13 o superior.</em></p>'
            '<p>Has desarrollado las habilidades necesarias para defenderte en la lucha cuerpo a cuerpo. '
            'Obtienes los siguientes beneficios:</p>'
            '<ul><li>Tienes ventaja en las tiradas de ataque contra una criatura a la que estés agarrando.</li>'
            '<li>Puedes usar tu acción para intentar inmovilizar a una criatura agarrada por ti. Para hacerlo, '
            'haz otra prueba de agarre. Si tienes éxito, tanto tú como la criatura quedáis apresados hasta que '
            'el agarre termine.</li></ul>'
        ),
        'wikidot': 'https://dnd5e.wikidot.com/feat:grappler',
    }]


# ------------------------------------------------------------------ índice de la portada de la wiki

def leer_portada():
    s = PORTADA.read_text('utf-8', errors='replace')
    s = s[s.find('id="page-content"'):]
    fin = s.find('id="page-options-bottom')
    if fin > 0:
        s = s[:fin]
    toks = []
    for m in re.finditer(r'<(h[1-6])[^>]*>(.*?)</\1>|<a [^>]*href="([^"]*)"[^>]*>(.*?)</a>', s, flags=re.S):
        if m.group(1):
            toks.append(('H', re.sub('<[^>]+>', '', html.unescape(m.group(2))).strip(), ''))
        else:
            toks.append(('A', re.sub('<[^>]+>', '', html.unescape(m.group(4))).strip(), m.group(3)))
    return toks


def construir_indice():
    """Agrupa los enlaces de la portada por categoría, con el mismo orden que la wiki."""
    toks = leer_portada()
    grupos = {'razas': [], 'trasfondos': [], 'dotes': [], 'dotes_raciales': [], 'objetos': [], 'varios': []}
    subclases = {}
    grupo = ''
    seccion = None
    clase_actual = None
    bloque = ''
    for tipo, texto, url in toks:
        if tipo == 'H':
            if texto in ('.', ''):
                continue
            m = re.match(r'^The (\w+)', texto)
            if m and (m.group(1) in CLASES or m.group(1) in CLASES_FUERA):
                clase_actual, seccion, grupo = m.group(1), 'subclases', 'Publicadas'
                continue
            if texto == 'Items':
                seccion, grupo = 'objetos', ''
                continue
            if texto == 'Feats':
                seccion, grupo = 'dotes', (bloque if seccion == 'extra' else '')
                continue
            if texto == 'Racial Feats':
                seccion, grupo = 'dotes_raciales', ''
                continue
            if texto in ('Homebrew Subclasses', 'Archived Unearthed Arcana'):
                seccion, grupo, clase_actual = 'extra', '', None
                bloque = 'Homebrew' if texto.startswith('Homebrew') else 'Unearthed Arcana archivado'
                continue
            if texto == 'Miscellaneous':
                seccion, grupo, clase_actual = 'varios', '', None
                continue
            if seccion == 'extra':
                if texto in CLASES or texto in CLASES_FUERA or texto in ('Mystic', 'Rune Scribe'):
                    clase_actual, grupo = texto, bloque
                elif texto == 'Feats':
                    seccion, grupo = 'dotes', bloque
                elif texto == 'Backgrounds':
                    seccion, grupo = 'trasfondos_ua', bloque
                continue
            if texto in ('All Lineages',):
                seccion, grupo = 'razas', ''
                continue
            if texto in ('Common Backgrounds',):
                seccion, grupo = 'trasfondos', ''
                continue
            if len(texto) < 60:
                grupo = texto
            continue
        if not url.startswith('https://dnd5e.wikidot.com/') or '#' in url:
            if seccion == 'razas' and '#toc' in url and url.startswith('https://dnd5e.wikidot.com/lineage'):
                grupo = texto
            continue
        ruta = url.split('dnd5e.wikidot.com/', 1)[1]
        if ruta.startswith('spells'):
            continue  # las listas de conjuros se reemplazan por los filtros propios
        if seccion == 'trasfondos' and grupo in ('Setting Specific', 'Common Backgrounds'):
            grupo = 'Published'
        g = bloque if (grupo == 'Backgrounds' and bloque) else grupo
        entrada = {'id': slug(ruta), 'n': traducir_nombre_indice(texto), 'en': texto, 'url': url, 'grupo': traducir_nombre_indice(g)}
        if ruta.startswith('lineage:'):
            grupos['razas'].append(entrada)
        elif ruta.startswith('background:') or ruta == 'this-is-your-life':
            grupos['trasfondos'].append(entrada)
        elif ruta.startswith('feat:'):
            (grupos['dotes_raciales'] if seccion == 'dotes_raciales' else grupos['dotes']).append(entrada)
        elif seccion == 'objetos':
            grupos['objetos'].append(entrada)
        elif seccion in ('subclases', 'extra') and clase_actual:
            subclases.setdefault(clase_actual, []).append(entrada)
        else:
            grupos['varios'].append(entrada)
    grupos['subclases'] = subclases
    return grupos


# ------------------------------------------------------------------ principal

def escribir(nombre, datos):
    ruta = SALIDA / f'{nombre}.json'
    ruta.write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print(f'  {ruta.name}: {ruta.stat().st_size // 1024} KB')


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    indice = construir_indice()
    # Primero se registran los nombres (para enlazar entre categorías) y luego se escribe el HTML.
    reglas = construir_reglas()
    conjuros = construir_conjuros()
    objetos = construir_objetos()
    razas = construir_razas()
    clases = construir_clases(indice)
    reglas = terminar_reglas(reglas)
    # Segunda pasada para conjuros: ya existen los destinos de objetos y reglas.
    conjuros = construir_conjuros()
    objetos = construir_objetos()

    escribir('conjuros', conjuros)
    escribir('clases', clases)
    escribir('razas', {'srd': razas, 'indice': indice['razas']})
    escribir('trasfondos', {'srd': construir_trasfondos(), 'indice': indice['trasfondos']})
    escribir('dotes', {'srd': construir_dotes(), 'indice': indice['dotes'], 'raciales': indice['dotes_raciales']})
    escribir('objetos', {'srd': objetos, 'indice': indice['objetos']})
    escribir('reglas', reglas)
    escribir('varios', indice['varios'])
    # El bestiario (monstruos.json) lo hace bestiario.py; el índice de consulta rápida junta todo.
    import indice as indice_rapido  # mismo directorio
    indice_rapido.main()


if __name__ == '__main__':
    main()
