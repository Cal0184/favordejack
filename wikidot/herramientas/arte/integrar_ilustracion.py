"""Convierte una ilustración en tinta sobre fondo claro en arte de la Wikidot: tinta vino sobre fondo
transparente, con fundidos hacia el papel, en dos tamaños WebP (pantallas normales y de alta densidad).

Sirve para el dragón de la portada (dragon-1600.webp y dragon-800.webp) y para la cabeza de la ficha
de los dragones (dragon-cabeza-*.webp). La fuente puede ser una imagen propia (por ejemplo, hecha con
IA) o un recorte de las láminas del diseño 03, que es de donde sale el arte actual (el dueño lo pidió
el 2026-12-19). Los comandos exactos del arte actual están en README.md.

Uso:
    python3 integrar_ilustracion.py dragon.png                 # recorte 2:1 automático
    python3 integrar_ilustracion.py dragon.png --prueba        # solo vistas previas en pruebas/
    python3 integrar_ilustracion.py dragon.png --espejo        # si el dragón mira a la derecha
    python3 integrar_ilustracion.py lamina.png --recorte 428,40,1122,320 --proporcion libre \\
        --borrar 428,248,512,296 --izq 0,0.14 --der 0.955,1 --inf 0.8

Todas las coordenadas (--recorte, --borrar, --linea) son píxeles de la imagen original, antes de voltearla.
El tono pasa al canal alfa (el papel queda transparente) y el color es siempre la tinta vino del resto
del arte, así combina con el papel y con el modo de impresión. Si el recorte es más pequeño que el
tamaño mayor pedido, se amplía (Lanczos) y se le devuelve la nitidez con una máscara de enfoque: con
grabados funciona mejor que los ampliadores con IA, que alisan el rayado. Después de cambiar una
imagen hay que subir su ?v= en wikidot.css.
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageFilter

AQUI = os.path.dirname(os.path.abspath(__file__))
ARTE = os.path.normpath(os.path.join(AQUI, '..', '..', 'assets', 'arte'))
PRUEBAS = os.path.join(AQUI, 'pruebas')
TINTA = (110, 30, 24)          # el mismo vino que el resto del arte (#6E1E18)
PAPEL = (246, 235, 216)        # --wd-papel, solo para las vistas previas


def luminancia(im):
    a = np.asarray(im.convert('RGB'), np.float32) / 255.0
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def niveles(lum, p_papel=85.0, p_tinta=0.5):
    """Tono del papel (percentil alto) y de la tinta más oscura (percentil bajo)."""
    return float(np.percentile(lum, p_papel)), float(np.percentile(lum, p_tinta))


def alfa_de_tinta(lum, p_papel=85.0, p_tinta=0.5, umbral=0.05, gamma=0.92, nivel=None):
    """Tono -> opacidad: el papel queda en 0 y la tinta más oscura en 1. `nivel` = (papel, tinta)
    medidos aparte (sin restos de interfaz ni el sobreimpulso del enfoque); si falta, se miden aquí."""
    papel, tinta = nivel or niveles(lum, p_papel, p_tinta)
    a = np.clip((papel - lum) / max(papel - tinta, 1e-3), 0.0, 1.0)
    a = np.clip((a - umbral) / (1.0 - umbral), 0.0, 1.0)  # quita el grano del papel
    return a ** gamma, papel, tinta


def recorte_2a1(alfa):
    """Ventana 2:1 que contiene más tinta (a todo lo ancho si la imagen es más alta que 2:1)."""
    h, w = alfa.shape
    if w / h >= 2.0:
        ancho, alto = int(round(h * 2)), h
        perfil = alfa.sum(axis=0)
        acum = np.concatenate([[0], np.cumsum(perfil)])
        x0 = int(np.argmax(acum[ancho:] - acum[:-ancho]))
        return x0, 0, x0 + ancho, alto
    ancho, alto = w, int(round(w / 2))
    perfil = alfa.sum(axis=1)
    acum = np.concatenate([[0], np.cumsum(perfil)])
    y0 = int(np.argmax(acum[alto:] - acum[:-alto]))
    return 0, y0, ancho, y0 + alto


def ajustar_recorte(caja, w, h, proporcion):
    """Recorte pedido, dentro de la imagen; con proporción 2:1 manda el ancho."""
    x0, y0, x1, y1 = caja
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    if proporcion == 'libre':
        return x0, y0, x1, y1
    alto = min(int(round((x1 - x0) / 2)), h)
    x1 = x0 + alto * 2
    y0 = min(y0, h - alto)
    return x0, y0, x1, y0 + alto


def ampliar(im, ancho, nitidez):
    """Lanczos hasta `ancho` y máscara de enfoque proporcional al aumento (solo si hace falta)."""
    if im.width >= ancho:
        return im, 1.0
    f = ancho / im.width
    im = im.resize((ancho, int(round(im.height * f))), Image.LANCZOS)
    if nitidez > 0:
        im = im.filter(ImageFilter.UnsharpMask(radius=0.85 * f, percent=int(nitidez), threshold=3))
    return im, f


def quitar_lineas(im, cajas):
    """Rellena cada caja con la interpolación vertical entre la fila de arriba y la de abajo: quita una
    línea horizontal de la interfaz que pasa por detrás del dibujo sin dejar un hueco en él."""
    a = np.asarray(im, np.float32).copy()
    h = a.shape[0]
    for x0, y0, x1, y1 in cajas:
        if y0 < 1 or y1 >= h - 1:
            raise SystemExit(f'La línea {x0},{y0},{x1},{y1} necesita una fila libre arriba y otra abajo')
        arriba, abajo = a[y0 - 1, x0:x1 + 1].copy(), a[y1 + 1, x0:x1 + 1].copy()
        n = y1 - y0 + 2
        for i, y in enumerate(range(y0, y1 + 1), start=1):
            a[y, x0:x1 + 1] = arriba * (1 - i / n) + abajo * (i / n)
    return Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8), 'RGB')


def mascara_borrado(h, w, cajas, borde):
    """1 donde se conserva y 0 en las cajas (restos de la interfaz de una lámina), con borde suave."""
    m = np.full((h, w), 255, np.uint8)
    for x0, y0, x1, y1 in cajas:
        m[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = 0
    im = Image.fromarray(m, 'L')
    if borde > 0:
        im = im.filter(ImageFilter.GaussianBlur(borde))
    return np.asarray(im, np.float32) / 255.0


def fundido(h, w, izq=(0.08, 0.34), inf=0.82, der=None):
    """Máscara 0..1 que se desvanece hacia la izquierda, hacia abajo y, si se pide, hacia la derecha."""
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    suave = lambda t: t * t * (3 - 2 * t)
    m = suave(np.clip((x - izq[0]) / max(izq[1] - izq[0], 1e-6), 0, 1))
    if inf < 1.0:
        m = m * suave(np.clip((1.0 - y) / (1.0 - inf), 0, 1))
    if der:
        m = m * suave(np.clip((der[1] - x) / max(der[1] - der[0], 1e-6), 0, 1))
    return m


def guardar(alfa, ancho, ruta, calidad=80, calidad_alfa=70):
    """El color es siempre TINTA: todo el dibujo vive en el canal alfa.
    alpha_quality 70 pesa la mitad que 90 y a tamaño real no se distingue (40 ya se ve escalonado)."""
    alto = int(round(ancho * alfa.shape[0] / alfa.shape[1]))
    a = Image.fromarray(np.clip(alfa * 255 + 0.5, 0, 255).astype(np.uint8), 'L').resize((ancho, alto), Image.LANCZOS)
    rgba = Image.new('RGBA', (ancho, alto), TINTA + (0,))
    rgba.putalpha(a)
    rgba.save(ruta, 'WEBP', quality=calidad, alpha_quality=calidad_alfa, method=6)
    return rgba


def vista_previa(rgba, ruta):
    fondo = Image.new('RGBA', rgba.size, PAPEL + (255,))
    fondo.alpha_composite(rgba)
    fondo.convert('RGB').save(ruta, quality=88)


def numeros(texto, cuantos, tipo=float):
    v = tuple(tipo(p) for p in texto.split(','))
    if len(v) != cuantos:
        raise SystemExit(f'Se esperaban {cuantos} números separados por comas: {texto}')
    return v


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('imagen')
    ap.add_argument('--recorte', help='x0,y0,x1,y1 en píxeles de la imagen original')
    ap.add_argument('--proporcion', choices=('2:1', 'libre'), default='2:1',
                    help='2:1 ajusta el recorte a esa proporción (portada); libre lo deja tal cual')
    ap.add_argument('--borrar', action='append', default=[], metavar='x0,y0,x1,y1',
                    help='zona que se vuelve transparente (restos de texto o de botones); se puede repetir')
    ap.add_argument('--linea', action='append', default=[], metavar='x0,y0,x1,y1',
                    help='filas y0..y1 (incluidas) entre x0 y x1 que se rehacen con la fila de arriba y la de abajo; se puede repetir')
    ap.add_argument('--espejo', action='store_true', help='voltear en horizontal')
    ap.add_argument('--nitidez', type=float, default=130, help='enfoque tras ampliar, en %% (130; 0 = nada)')
    ap.add_argument('--papel', type=float, default=85.0, help='percentil que se toma como papel (85)')
    ap.add_argument('--umbral', type=float, default=0.05, help='opacidad mínima: quita el grano del papel (0.05)')
    ap.add_argument('--gamma', type=float, default=0.92, help='<1 oscurece los grises del rayado, >1 los aclara (0.92)')
    ap.add_argument('--izq', default='0.08,0.34', help='fundido izquierdo: desde,hasta (fracción del ancho)')
    ap.add_argument('--der', help='fundido derecho: desde,hasta (por ejemplo 0.95,1); sin él, borde recto')
    ap.add_argument('--inf', type=float, default=0.82, help='fundido inferior: empieza en esta fracción del alto (1 = sin fundido)')
    ap.add_argument('--nombre', default='dragon', help='nombre de los archivos: <nombre>-<ancho>.webp (dragon)')
    ap.add_argument('--anchos', default='1600,800', help='anchos de salida en px, el mayor primero (1600,800)')
    ap.add_argument('--prueba', action='store_true', help='no tocar assets/: solo vistas previas en pruebas/')
    args = ap.parse_args()

    anchos = sorted({int(v) for v in args.anchos.split(',')}, reverse=True)
    im = Image.open(args.imagen).convert('RGB')
    if args.linea:
        im = quitar_lineas(im, [numeros(v, 4, int) for v in args.linea])
    if args.recorte:
        caja = ajustar_recorte(numeros(args.recorte, 4, int), im.width, im.height, args.proporcion)
    else:
        caja = recorte_2a1(alfa_de_tinta(luminancia(im), p_papel=args.papel, umbral=args.umbral, gamma=args.gamma)[0])
    x0, y0, x1, y1 = caja
    original = im.crop(caja)
    borrar = [numeros(b, 4, int) for b in args.borrar]
    en_recorte = lambda f: [tuple(int(round(v)) for v in ((bx0 - x0) * f, (by0 - y0) * f, (bx1 - x0) * f, (by1 - y0) * f))
                            for bx0, by0, bx1, by1 in borrar]

    # Niveles de papel y tinta medidos en el recorte original, sin las zonas que se borran.
    lum0 = luminancia(original)
    util = mascara_borrado(*lum0.shape, en_recorte(1.0), borde=0) > 0.5
    nivel = niveles(lum0[util], args.papel)

    trozo, f = ampliar(original, anchos[0], args.nitidez)
    alfa, papel, tinta = alfa_de_tinta(luminancia(trozo), umbral=args.umbral, gamma=args.gamma, nivel=nivel)
    if borrar:
        alfa = alfa * mascara_borrado(*alfa.shape, en_recorte(f), borde=2 * f)
    if args.espejo:
        alfa = alfa[:, ::-1]
    der = numeros(args.der, 2) if args.der else None
    alfa = alfa * fundido(*alfa.shape, izq=numeros(args.izq, 2), inf=args.inf, der=der)
    print(f'papel {papel:.3f} · tinta {tinta:.3f} · recorte {x0},{y0},{x1},{y1} · ampliado ×{f:.2f} '
          f'· {alfa.shape[1]}×{alfa.shape[0]} px')

    os.makedirs(PRUEBAS, exist_ok=True)
    destino = PRUEBAS if args.prueba else ARTE
    for ancho in anchos:
        ruta = os.path.join(destino, f'{args.nombre}-{ancho}.webp')
        rgba = guardar(alfa, ancho, ruta)
        vista_previa(rgba, os.path.join(PRUEBAS, f'vista-{args.nombre}-{ancho}.jpg'))
        print(ruta, f'{rgba.width}×{rgba.height}', os.path.getsize(ruta), 'bytes')


if __name__ == '__main__':
    main()
