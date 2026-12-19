#!/usr/bin/env python3
"""Índice de consulta rápida del Wikidot: wikidot/data/indice.json.

Lo usan la búsqueda del Wikidot («En los textos»), la búsqueda rápida (Ctrl+K) y las
fichas emergentes que aparecen al pasar el ratón por un conjuro, objeto, estado o monstruo
en cualquier página del sitio. Se genera solo a partir de los demás archivos de
wikidot/data/ (no necesita internet):

    python3 wikidot/herramientas/indice.py

construir.py y bestiario.py lo vuelven a generar al terminar.

Formato (listas cortas para que pese poco):
  e: [categoría, id, nombre, nombre en inglés, resumen, marcar, [otros nombres]]
     marcar = 1 si el nombre se puede reconocer solo en otras páginas (conjuros, objetos
     mágicos, estados y monstruos, salvo los PNJ y los nombres demasiado comunes).
  h: [categoría, id, ancla, título, nombre de la entrada]
     encabezados de reglas, clases y objetos, y rasgos poco repetidos de los monstruos.
     El ancla es la misma que pone wikidot.js en la página («h-» + texto sin tildes).
"""
import html
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

DATOS = Path(__file__).resolve().parent.parent / 'data'

# Nombres que en otras páginas suelen ser otra cosa (el escudo del inventario, la clase Mago…):
# siguen en la búsqueda, pero no se marcan solos.
NO_MARCAR = {'escudo', 'luz', 'mensaje', 'guia', 'mago', 'alarma', 'saltar', 'disfrazarse', 'santuario',
             'deseo', 'sueno', 'ayuda', 'bendicion', 'perdicion', 'fuego', 'rata', 'gato', 'cabra',
             'lobo', 'cuervo', 'buho', 'aguila', 'rana', 'mula', 'poni', 'oso negro', 'halcon',
             'murcielago', 'babuino', 'lagarto', 'ciervo', 'hiena', 'chacal', 'pulpo', 'tiburon'}


def ancla(texto):
    """Igual que ancla() de wikidot.js: sin tildes, minúsculas, lo demás a guiones."""
    t = ''.join(c for c in unicodedata.normalize('NFD', texto) if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def norm(texto):
    return ancla(texto).replace('-', ' ')


def leer(nombre):
    ruta = DATOS / f'{nombre}.json'
    return json.loads(ruta.read_text('utf-8')) if ruta.is_file() else None


def titulos(fragmentos, usadas):
    """Encabezados h2–h5 en el orden en que wikidot.js los numera (un juego de anclas por página)."""
    out = []
    for frag in fragmentos:
        for m in re.finditer(r'<h[2-5][^>]*>(.*?)</h[2-5]>', frag or '', re.S):
            texto = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', m.group(1)))).strip()
            base = 'h-' + ancla(texto)
            a, k = base, 2
            while a in usadas:
                a, k = f'{base}-{k}', k + 1
            usadas.add(a)
            if texto:
                out.append((a, texto))
    return out


def linea_conjuro(s):
    tipo = f"Truco de {s['escuela'].lower()}" if s['nivel'] == 0 else f"{s['escuela']} de nivel {s['nivel']}"
    return f"{tipo}{' (ritual)' if s.get('ritual') else ''} · {s['tiempo']} · {s['alcance']}"


def main():
    e, h = [], []

    def entrada(cat, x, resumen, marcar=0, alias=()):
        fila = [cat, x['id'], x['n'], x.get('en') or '', resumen, 1 if marcar and norm(x['n']) not in NO_MARCAR else 0]
        if alias:
            fila.append(list(alias))
        e.append(fila)

    for s in leer('conjuros') or []:
        entrada('conjuros', s, linea_conjuro(s), 1)

    d = leer('objetos') or {}
    for x in d.get('srd', []):
        entrada('objetos', x, f"{x['tipo']}, {x['rareza'].lower()}{' (requiere sintonización)' if x.get('sintonia') else ''}", 1)
        for a, t in titulos([x.get('html')], set()):
            h.append(['objetos', x['id'], a, t, x['n']])

    for r in leer('reglas') or []:
        estado = r.get('grupo') == 'Condiciones' and not r['n'].startswith('Apéndice')
        alias = []
        if estado:
            if r['n'].endswith('do'):   # participios: «Envenenada», «Asustada»…
                alias.append(r['n'][:-1] + 'a')
            if r['id'] == 'tumbado':
                alias += ['Derribado', 'Derribada']
        entrada('reglas', r, r.get('grupo') or 'Reglas', estado, alias)
        for a, t in titulos([r.get('html')], set()):
            h.append(['reglas', r['id'], a, t, r['n']])

    d = leer('clases') or {}
    for c in d.get('srd', []):
        entrada('clases', c, f"Clase · subclase del SRD: {c.get('subclase_srd', '')}")
        usadas = set()
        for a, t in titulos([c.get('html')], usadas):
            h.append(['clases', c['id'], a, t, c['n']])
        for r in c.get('rasgos', []):
            h.append(['clases', c['id'], r['id'], r['n'], c['n']])
            for a, t in titulos([r.get('html')], usadas):
                h.append(['clases', c['id'], a, t, c['n']])

    for cat, texto in (('razas', 'Raza'), ('trasfondos', 'Trasfondo'), ('dotes', 'Dote')):
        d = leer(cat) or {}
        for x in d.get('srd', []):
            entrada(cat, x, texto)
            for a, t in titulos([x.get('html')], set()):
                h.append([cat, x['id'], a, t, x['n']])

    d = leer('monstruos') or {}
    veces = Counter(norm(i['n']) for m in d.get('srd', []) for k in ('rasgos', 'acciones', 'reacciones', 'legendarias')
                    for i in m.get(k, []))
    for m in d.get('srd', []):
        entrada('monstruos', m, f"{m['linea']} · VD {m['vd']}", m.get('seccion') != 'Personajes no jugadores')
        for k in ('rasgos', 'acciones', 'reacciones', 'legendarias'):
            for i in m.get(k, []):
                # «Mordisco» sale en cien monstruos: solo se indexan los rasgos propios de pocos.
                if veces[norm(i['n'])] <= 3:
                    h.append(['monstruos', m['id'], i['a'], i['n'], m['n']])

    destino = DATOS / 'indice.json'
    destino.write_text(json.dumps({'e': e, 'h': h}, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    print(f'Índice: {len(e)} entradas y {len(h)} encabezados → {destino} ({destino.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
