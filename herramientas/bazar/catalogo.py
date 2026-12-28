#!/usr/bin/env python3
"""
Carga local repetible del catálogo de El Bazar de Scrachy.

    python3 herramientas/bazar/catalogo.py
    python3 herramientas/bazar/catalogo.py --local ruta/a/wikidot/data/reglas.json

Lee herramientas/bazar/fuente.json (la escribe una persona) y genera:
  · tiendas/bazar/productos.json  → lo que vende la tienda (siempre igual para la misma fuente)
  · docs/BAZAR-CATALOGO.md         → recuento, paquetes, exclusiones, variantes y contraste

No descarga nada: si Wikidot desaparece, la tienda sigue con productos.json.
--local contrasta precios y pesos con la tabla «Equipo de aventurero» de los
datos locales de Bonfyr (SRD en español del módulo Wikidot).
Sale con código 1 si encuentra un error (IDs o nombres repetidos, precios
ilegibles, componentes que no existen…). Solo usa la biblioteca estándar.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
FUENTE = RAIZ / 'herramientas/bazar/fuente.json'
SALIDA = RAIZ / 'tiendas/bazar/productos.json'
INFORME = RAIZ / 'docs/BAZAR-CATALOGO.md'
TIENDA = 'bazar'

errores: list[str] = []


def error(msg: str) -> None:
    errores.append(msg)


def norm(texto: str) -> str:
    """minúsculas y sin tildes (igual que la búsqueda de la tienda)."""
    t = unicodedata.normalize('NFD', str(texto).lower())
    return ''.join(c for c in t if unicodedata.category(c) != 'Mn')


def cobre(coste: str | None, donde: str) -> int | None:
    """«2 gp» → 200, «5 sp» → 50, «1 cp» → 1. None = sin precio."""
    if coste is None:
        return None
    m = re.fullmatch(r'\s*([\d.,]+)\s*(gp|sp|cp)\s*', str(coste))
    if not m:
        error(f'{donde}: precio ilegible «{coste}»')
        return None
    n = float(m.group(1).replace(',', ''))
    valor = round(n * {'gp': 100, 'sp': 10, 'cp': 1}[m.group(2)])
    if valor <= 0:
        error(f'{donde}: precio cero o negativo «{coste}» (una entrada sin precio va con null, nunca con 0)')
    return valor


def libras(peso: str | None, donde: str) -> float | None:
    """«2 lb.» → 2, «-» → 0 (despreciable), None → sin dato."""
    if peso is None:
        return None
    if str(peso).strip() in ('-', '—'):
        return 0.0
    m = re.match(r'\s*([\d.]+)\s*lbs?\.?', str(peso))
    if not m:
        error(f'{donde}: peso ilegible «{peso}»')
        return None
    return float(m.group(1))


def etiqueta_cobre(c: int) -> str:
    po, pl, pc = c // 100, c % 100 // 10, c % 10
    partes = []
    if po:
        partes.append(f'{po:,}'.replace(',', '.') + ' po')
    if pl:
        partes.append(f'{pl} pl')
    if pc:
        partes.append(f'{pc} pc')
    return ' '.join(partes) or '0 po'


def num(x: float) -> str:
    return (f'{x:.2f}'.rstrip('0').rstrip('.')).replace('.', ',')


def texto_peso(peso: float | None, lote: int = 1) -> str:
    if peso is None:
        return 'Peso: sin dato.'
    if peso == 0:
        return 'Peso: despreciable.'
    return f'Peso: {num(peso)} lb' + (f' por cada {lote}.' if lote > 1 else '.')


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--local', type=Path, help='wikidot/data/reglas.json para contrastar con los datos locales')
    args = ap.parse_args()

    fuente = json.loads(FUENTE.read_text(encoding='utf-8'))
    cats = {c['clave']: c for c in fuente['categorias']}
    orden_cat = list(cats)

    # ---- objetos ------------------------------------------------------
    por_id: dict[str, dict] = {}
    vistos_es: dict[str, str] = {}
    vistos_en: dict[str, str] = {}
    for o in fuente['objetos']:
        oid = o['id']
        if not re.fullmatch(r'bzr-[a-z0-9-]{2,60}', oid):
            error(f'{oid}: ID no válido (bzr-…, minúsculas, números y guiones)')
        if oid in por_id:
            error(f'{oid}: ID repetido')
        if o['cat'] not in cats:
            error(f'{oid}: categoría desconocida {o["cat"]}')
        for campo, vistos in (('es', vistos_es), ('en', vistos_en)):
            k = norm(o[campo])
            if k in vistos:
                error(f'{oid}: nombre {campo} repetido con {vistos[k]} («{o[campo]}»)')
            vistos[k] = oid
        o['_cobre'] = cobre(o.get('coste'), oid)
        o['_peso'] = libras(o.get('peso'), oid)
        if o.get('venta', True) and o['_cobre'] is None:
            error(f'{oid}: está a la venta sin precio (pon «venta»: false y un motivo)')
        if not o.get('venta', True) and not o.get('motivo'):
            error(f'{oid}: fuera de la venta sin motivo')
        por_id[oid] = o

    comps = {c['id']: c for c in fuente['componentes']}
    externos = fuente.get('externos', {})

    # Catálogos de las otras tiendas (para reutilizar IDs y revisar variantes).
    otros = cargar_otros_catalogos()

    productos: list[dict] = []
    for o in fuente['objetos']:
        if not o.get('venta', True):
            continue
        cat = cats[o['cat']]
        lote = int(o.get('lote', 1))
        nombre_entrega = o.get('entrega') or o['es']
        extra = []
        if o.get('capacidad'):
            extra.append(f'Capacidad: {o["capacidad"]}.')
        if o.get('usos'):
            extra.append(f'Usos: {o["usos"]}.')
        peso_pieza = o['_peso'] / lote if (o['_peso'] is not None and lote > 1) else o['_peso']
        p = {
            'id': o['id'],
            'name': o['es'],
            'en': o['en'],
            'alias': o.get('alias', []),
            'cat': o['cat'],
            'category': cat['nombre'],
            'price': etiqueta_cobre(o['_cobre']),
            'copper': o['_cobre'],
            'peso': o['_peso'],
            'unidad': o.get('unidad', '1 unidad'),
            'lote': lote,
            'description': o['desc'],
            'fuente': o.get('fuente', 'wikidot'),
            'inventoryCategory': cat['inventario'],
            'fallback': f'assets/iconos/{o["cat"]}.svg',
            'entrega': {
                'nombre': nombre_entrega,
                'cantidad': lote,
                'peso': peso_pieza,
                'descripcion': '\n'.join([o['desc'], *extra, texto_peso(o['_peso'], lote)]),
            },
        }
        if o.get('capacidad'):
            p['capacidad'] = o['capacidad']
        if o.get('usos'):
            p['usos'] = o['usos']
        productos.append(p)
    vendibles = {p['id']: p for p in productos}

    # ---- paquetes -----------------------------------------------------
    paquetes = []
    for k in fuente['paquetes']:
        pid = k['id']
        if pid in por_id or pid in vendibles:
            error(f'{pid}: ID de paquete repetido')
        contenido = []
        sin_peso, sin_precio = [], []
        peso_total, valor_suelto = 0.0, 0
        for fila in k['contenido']:
            ref, cant = fila[0], int(fila[1])
            nota = fila[2] if len(fila) > 2 else ''
            renombre = fila[3] if len(fila) > 3 else ''
            if cant < 1:
                error(f'{pid}: cantidad no válida en {ref}')
            if ref in vendibles:
                v = vendibles[ref]
                e = v['entrega']
                c = {
                    'id': ref,
                    'nombre': renombre or e['nombre'],
                    'cantidad': cant * e['cantidad'],
                    'peso': None if v['peso'] is None else v['peso'] * cant,
                    'precio': v['copper'] * cant,
                    'vendible': True,
                    'inventoryCategory': v['inventoryCategory'],
                    'descripcion': e['descripcion'],
                    'imagen': f'tiendas/{TIENDA}/{v["fallback"]}',
                }
                valor_suelto += v['copper'] * cant
            elif ref in externos:
                x = externos[ref]
                tienda, xid = ref.split(':', 1)
                existente = otros.get(tienda, {}).get(xid)
                if not existente:
                    error(f'{pid}: el componente {ref} ya no existe en {x["tienda"]}')
                    continue
                peso = libras(x.get('peso'), ref)
                c = {
                    'id': xid,
                    'tienda': tienda,
                    'nombre': existente.get('name') or x['es'],
                    'cantidad': cant,
                    'peso': None if peso is None else peso * cant,
                    'precio': None,
                    'vendible': False,
                    'inventoryCategory': 'Utilidad',
                    'descripcion': '\n'.join([x['desc'], texto_peso(peso)]),
                    'imagen': '',
                    'nota': f'mismo objeto que vende {x["tienda"]} ({existente.get("price", "")}); aquí solo va dentro del paquete',
                }
                sin_precio.append(c['nombre'])
            elif ref in comps:
                x = comps[ref]
                c = {
                    'id': f'{pid}-{ref}',
                    'nombre': x['es'],
                    'cantidad': cant,
                    'peso': None,
                    'precio': None,
                    'vendible': False,
                    'inventoryCategory': 'Utilidad',
                    'descripcion': '\n'.join([x['desc'], 'Peso: sin dato.']),
                    'imagen': f'tiendas/{TIENDA}/assets/iconos/paquetes.svg',
                    'nota': 'solo viene en el paquete: no tiene precio suelto',
                }
                sin_precio.append(c['nombre'])
            else:
                error(f'{pid}: componente desconocido {ref}')
                continue
            if nota:
                c['nota'] = (c.get('nota', '') + '; ' if c.get('nota') else '') + nota
            if c['peso'] is None:
                sin_peso.append(c['nombre'])
            else:
                peso_total += c['peso']
            contenido.append(c)
        precio = cobre(k['coste'], pid)
        resumen = ', '.join((f'{c["cantidad"]} × ' if c['cantidad'] > 1 else '') + c['nombre'] for c in contenido)
        p = {
            'id': pid,
            'name': k['es'],
            'en': k['en'],
            'alias': [],
            'cat': 'paquetes',
            'category': cats['paquetes']['nombre'],
            'price': etiqueta_cobre(precio or 0),
            'copper': precio,
            'peso': round(peso_total, 2),
            'pesoParcial': bool(sin_peso),
            'sinPeso': sin_peso,
            'unidad': '1 paquete',
            'lote': 1,
            'description': f'Se cobra una sola vez y en el Inventario entra su contenido, listo para usar: {resumen}.',
            'fuente': 'wikidot',
            'inventoryCategory': 'Utilidad',
            'fallback': 'assets/iconos/paquetes.svg',
            'contenido': contenido,
            'valorSuelto': valor_suelto,
            'sinPrecio': sin_precio,
        }
        paquetes.append(p)

    # Orden: paquetes primero y luego las categorías en su orden; dentro, como en la fuente.
    todos = paquetes + sorted(productos, key=lambda p: orden_cat.index(p['cat']))
    ids = [p['id'] for p in todos]
    if len(ids) != len(set(ids)):
        error('IDs repetidos en la salida')

    # IDs que estaban en la versión anterior y ya no (un carrito viejo los quitaría).
    perdidos = []
    if SALIDA.exists():
        try:
            antes = {p['id'] for p in json.loads(SALIDA.read_text(encoding='utf-8'))}
            perdidos = sorted(antes - set(ids))
        except (ValueError, KeyError, TypeError):
            pass

    variantes = revisar_variantes(todos, otros)
    contraste = contrastar_local(args.local, fuente) if args.local else None

    if errores:
        print('ERRORES:', *errores, sep='\n  · ', file=sys.stderr)
        return 1

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(todos, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    INFORME.write_text(informe(fuente, todos, variantes, contraste, perdidos), encoding='utf-8')
    print(f'{len(todos)} productos ({len(paquetes)} paquetes) → {SALIDA.relative_to(RAIZ)}')
    print(f'Informe → {INFORME.relative_to(RAIZ)}' + ('' if contraste else ' (sin contraste local: usa --local)'))
    if perdidos:
        print('Aviso: estos IDs ya no están:', ', '.join(perdidos))
    return 0


def cargar_otros_catalogos() -> dict[str, dict[str, dict]]:
    out: dict[str, dict[str, dict]] = {}
    for f in sorted((RAIZ / 'tiendas').glob('*/productos.json')):
        if f.parent.name == TIENDA:
            continue
        clave = {'balas-y-sangre': 'balas-y-sangre', 'ladamadelasllamas': 'dama-de-las-llamas', 'lapocionpicante': 'pocion-picante',
                 'lavaritaeconomica': 'varita-economica', 'cazadepieles': 'caza-de-pieles'}.get(f.parent.name, f.parent.name)
        try:
            out[clave] = {str(p['id']): p for p in json.loads(f.read_text(encoding='utf-8')) if isinstance(p, dict) and p.get('id')}
        except ValueError:
            pass
    g = RAIZ / 'tiendas/gremio/catalogo.json'
    if g.exists():
        try:
            data = json.loads(g.read_text(encoding='utf-8'))
            lista = data if isinstance(data, list) else data.get('objetos', data.get('items', []))
            out['tienda-del-gremio'] = {str(i): {'name': x.get('nombre') or x.get('name', ''), 'id': str(i)} for i, x in enumerate(lista) if isinstance(x, dict)}
        except (ValueError, AttributeError):
            pass
    e = RAIZ / 'tiendas/emporio/data/catalog.semilla.json'
    if e.exists():
        try:
            out['nuevo-emporio'] = {str(k): {'name': v.get('name', ''), 'price': v.get('price', '')} for k, v in json.loads(e.read_text(encoding='utf-8')).items() if isinstance(v, dict)}
        except (ValueError, AttributeError):
            pass
    a = RAIZ / 'armeria/data/armamento.json'
    if a.exists():
        try:
            out['armeria'] = {'arm-' + o['clave']: {'name': o['nombre'], 'price': o.get('coste', '')} for o in json.loads(a.read_text(encoding='utf-8'))['objetos']}
        except (ValueError, KeyError):
            pass
    return out


VACIAS = {'de', 'del', 'la', 'el', 'los', 'las', 'y', 'o', 'con', 'para', 'por', 'un', 'una', 'kit'}


def nucleo(nombre: str) -> str:
    """Primera palabra con sentido del nombre («Foco arcano: varita» → «varita», «Cuerda de seda» → «cuerda»)."""
    nombre = re.sub(r'^[^:]*:\s*', '', str(nombre))
    for w in re.findall(r'[a-zñ]+', norm(nombre)):
        if w not in VACIAS:
            return w[:-1] if w.endswith('s') and len(w) > 4 else w
    return ''


def revisar_variantes(todos: list[dict], otros: dict[str, dict[str, dict]]) -> list[tuple[str, str, list[str], bool]]:
    """Productos de otras tiendas cuyo nombre empieza igual: se revisan y NO se fusionan (salvo reutilización explícita).
    Devuelve [(producto del bazar, tienda, [nombres parecidos], ¿mismo nombre exacto?)]."""
    reutilizados = {(c.get('tienda'), c['id']) for p in todos for c in p.get('contenido', []) if c.get('tienda')}
    filas = []
    for p in todos:
        if p['cat'] == 'paquetes':
            continue
        mio = nucleo(p['name'])
        exacto_mio = norm(re.sub(r'\s*\(.*\)', '', p['name'])).strip()
        for tienda, cat in otros.items():
            parecidos, exacto = [], False
            for oid, o in cat.items():
                nombre = str(o.get('name', ''))
                if not nombre or (tienda, oid) in reutilizados or nucleo(nombre) != mio:
                    continue
                parecidos.append(nombre)
                exacto = exacto or norm(re.sub(r'\s*\(.*\)', '', nombre)).strip() == exacto_mio
            if parecidos:
                filas.append((p['name'], tienda, sorted(set(parecidos)), exacto))
    return filas


def contrastar_local(ruta: Path, fuente: dict) -> dict:
    """Compara precio y peso con la tabla «Equipo de aventurero» del SRD en español de Bonfyr."""
    reglas = json.loads(ruta.read_text(encoding='utf-8'))
    fila_html = next((r['html'] for r in reglas if r.get('id') == 'equipo-de-aventurero'), '')
    filas = {}
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', fila_html, re.S):
        celdas = [html.unescape(re.sub(r'<[^>]+>', '', c)).strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S)]
        if len(celdas) == 3 and celdas[1] and celdas[0] != 'Artículo':
            filas[celdas[0]] = celdas[1:]
    paquetes_txt = re.sub(r'<[^>]+>', '', html.unescape(fila_html))

    def cobre_local(t: str) -> int | None:
        m = re.match(r'\s*([\d.]+)\s*(pg|po|pc|PC|pl|velocidad(?:es)?)', t)
        if not m:
            return None
        u = m.group(2).lower()
        return int(float(m.group(1)) * (100 if u in ('pg', 'po') else 1 if u == 'pc' else 10))

    def peso_local(t: str) -> float | None:
        t = t.replace('½', '.5').replace('1/2', '0.5').replace('1/4', '0.25').strip()
        if t in ('—', '-', ''):
            return 0.0
        m = re.match(r'([\d.]+)', t)
        return float(m.group(1)) if m else None

    iguales, distintos, sin_local = 0, [], []
    usadas = set()
    for o in fuente['objetos']:
        nombre = o.get('local')
        if not nombre:
            sin_local.append(o['es'])
            continue
        if nombre not in filas:
            distintos.append((o['es'], 'no encontré la fila local «' + nombre + '»', ''))
            continue
        usadas.add(nombre)
        c_ref, p_ref = cobre(o.get('coste'), o['id']), libras(o.get('peso'), o['id'])
        c_loc, p_loc = cobre_local(filas[nombre][0]), peso_local(filas[nombre][1])
        dif = []
        if c_ref != c_loc:
            dif.append(f'precio: referencia {etiqueta_cobre(c_ref or 0) if c_ref else "sin precio"} / local «{filas[nombre][0]}»')
        if p_ref != p_loc:
            dif.append(f'peso: referencia {num(p_ref) if p_ref is not None else "sin dato"} lb / local «{filas[nombre][1]}»')
        if dif:
            distintos.append((o['es'], '; '.join(dif), o.get('fuente', 'wikidot')))
        else:
            iguales += 1
    paquetes = []
    for k in fuente['paquetes']:
        m = re.search(re.escape(k['local'].split('(')[0].strip()) + r'\s*\(([^)]*)\)', paquetes_txt)
        local = m.group(1) if m else '¿?'
        c_loc = cobre_local(local) if m else None
        paquetes.append((k['es'], k['coste'], local, c_loc == cobre(k['coste'], k['id'])))
    solo_local = sorted(n for n in filas if n not in usadas)
    return {'iguales': iguales, 'distintos': distintos, 'sin_local': sin_local, 'solo_local': solo_local, 'paquetes': paquetes}


def informe(fuente: dict, todos: list[dict], variantes: list, contraste: dict | None, perdidos: list[str]) -> str:
    ref = fuente['referencia']
    cats = fuente['categorias']
    fuera = [o for o in fuente['objetos'] if not o.get('venta', True)]
    l = ['# El Bazar de Scrachy · catálogo', '',
         f'Generado por `herramientas/bazar/catalogo.py` a partir de `herramientas/bazar/fuente.json`. No lo edites a mano: cambia la fuente y vuelve a ejecutar el script.', '',
         f'- Referencia: [{ref["url"]}]({ref["url"]}) ({ref["edicion"]}), comprobada el {ref["comprobada"]}. Tablas: {", ".join(ref["tablas"])}.',
         f'- Datos locales contrastados: {ref["local"]}.',
         '- Precios en cobre exacto (1 po = 10 pl = 100 pc), igual que la Banca. Peso «—» de la tabla = despreciable (0); «sin dato» = la referencia no lo da (nunca se toma como 0).',
         '- Lo que no tiene precio no se vende suelto (nunca se regala).', '',
         '## Recuento por categoría', '', '| Categoría | A la venta | Fuera de la venta |', '|---|---:|---:|']
    total = 0
    for c in cats:
        n = sum(1 for p in todos if p['cat'] == c['clave'])
        f = sum(1 for o in fuera if o['cat'] == c['clave'])
        total += n
        l.append(f'| {c["nombre"]} | {n} | {f or ""} |')
    l += [f'| **Total** | **{total}** | **{len(fuera)}** |', '']

    l += ['## Paquetes', '', 'Se cobra el precio del paquete una vez. El Inventario recibe sus componentes (no el paquete), así que el peso no se cuenta dos veces.', '']
    for p in (p for p in todos if p['cat'] == 'paquetes'):
        peso = f'{num(p["peso"])} lb' + (f' + sin dato ({", ".join(p["sinPeso"])})' if p['pesoParcial'] else '')
        l.append(f'### {p["name"]} ({p["en"]}) · {p["price"]} · {peso}')
        l.append('')
        for c in p['contenido']:
            precio = etiqueta_cobre(c['precio']) if c['precio'] else 'sin precio suelto'
            l.append(f'- {c["cantidad"]} × {c["nombre"]} — {precio}' + (f' ({c["nota"]})' if c.get('nota') else ''))
        l.append(f'- Por separado costaría {etiqueta_cobre(p["valorSuelto"])}' + (f' sin contar {", ".join(p["sinPrecio"])}.' if p['sinPrecio'] else '.'))
        l.append('')

    l += ['## Fuera de la venta (exclusiones justificadas)', '']
    for o in fuera:
        l.append(f'- **{o["es"]}** ({o["en"]}, {o.get("coste") or "sin precio"}): {o["motivo"]}')
    l.append('')

    extra = [o for o in fuente['objetos'] if o.get('fuente') == 'local']
    l += ['## A la venta aunque no estén en la tabla de Wikidot', '',
          'Están en la tabla «Equipo de aventurero» de los datos locales de Bonfyr (SRD) y son suministros cotidianos:', '']
    l += [f'- {o["es"]} ({o["en"]}, {o["coste"]}, {o.get("peso")})' for o in extra]
    l.append('')

    nombres_tienda = {'balas-y-sangre': 'Balas y Sangre', 'caza-de-pieles': 'Caza de Pieles', 'dama-de-las-llamas': 'La Dama de las Llamas',
                      'pocion-picante': 'La Poción Picante', 'varita-economica': 'La Varita Económica', 'tienda-del-gremio': 'Tienda del Gremio',
                      'nuevo-emporio': "El Emporio de Ecix's", 'armeria': 'Armas y Armaduras'}
    notas = {o['es']: o['mismoNombre'] for o in fuente['objetos'] if o.get('mismoNombre')}
    l += ['## Variantes revisadas (no se fusionan)', '',
          'Objetos de otras tiendas cuyo nombre empieza igual. Se revisaron uno a uno: son cosas distintas (mágicas, armas o trampas especiales), así que cada uno conserva su ID y su tienda.', '']
    for mio, tienda, suyos, exacto in variantes:
        muestra = ', '.join(f'«{n}»' for n in suyos[:4]) + (f' y {len(suyos) - 4} más' if len(suyos) > 4 else '')
        linea = f'- {mio} ≠ {muestra} ({nombres_tienda.get(tienda, tienda)})'
        if exacto:
            linea += ' **· mismo nombre:** ' + notas.get(mio, 'revisar')
        l.append(linea)
    l += ['', 'Reutilizado por ID: el **Kit de disfraz** del Paquete de artista es `bys-kit-de-disfraz` de Balas y Sangre (no se vende suelto aquí).', '']

    if contraste:
        l += ['## Contraste con los datos locales', '',
              f'- Filas iguales en precio y peso: {contraste["iguales"]}.', '']
        if contraste['distintos']:
            l += ['Diferencias (manda la referencia salvo que una regulación de la campaña diga otra cosa; no hay ninguna que toque estos objetos):', '']
            l += [f'- {a}: {b}' for a, b, _ in contraste['distintos']]
            l.append('')
        l += ['Paquetes (precio de la referencia / texto local):', '']
        l += [f'- {a}: {b} / «{c}» ' + ('✓' if ok else '≠') for a, b, c, ok in contraste['paquetes']]
        l.append('')
        if contraste['solo_local']:
            l += ['Filas locales sin pareja en la fuente: ' + ', '.join(contraste['solo_local']) + '.', '']
    else:
        l += ['## Contraste con los datos locales', '', 'No se contrastó en esta ejecución (falta `--local`).', '']

    l += ['## Sin verificar', '',
          '- Los textos de reglas en español están redactados a partir de la referencia y del SRD local; no son una traducción oficial.',
          '- El Paquete de diplomático trae «lacre» y «jabón» sin cantidad: se entrega 1 de cada uno.',
          '- Los componentes sin precio ni peso en la referencia (cordel, caja de limosnas, incienso, incensario, vestiduras, bolsita de arena, cuchillo pequeño) quedan como «sin dato»: el peso de esos paquetes se muestra como parcial.',
          '- Los objetos de Dragonlance se revisaron por su resumen en la página; no se venden.', '']
    if perdidos:
        l += ['## IDs retirados respecto a la versión anterior', '', ', '.join(perdidos), '']
    return '\n'.join(l)


if __name__ == '__main__':
    sys.exit(main())
