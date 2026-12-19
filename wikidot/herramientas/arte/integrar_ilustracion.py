"""Convierte una ilustración en tinta sobre fondo claro (por ejemplo, un dragón generado con IA)
en el grabado de la portada de la Wikidot: tinta vino sobre fondo transparente, con fundido hacia
el papel en el borde izquierdo y en el inferior, a 1600 × 800 y 800 × 400 px (proporción 2:1).

Uso:
    python3 integrar_ilustracion.py dragon.png                 # recorte 2:1 automático
    python3 integrar_ilustracion.py dragon.png --recorte 0,120,1536,888
    python3 integrar_ilustracion.py dragon.png --espejo        # si el dragón mira a la derecha
    python3 integrar_ilustracion.py dragon.png --prueba        # solo vistas previas en pruebas/

El tono de la imagen pasa al canal alfa (el papel queda transparente) y el color es siempre la
tinta vino del resto del arte, así combina con el papel y con el modo de impresión. Escribe
assets/arte/dragon-1600.webp y dragon-800.webp; después sube el ?v= de wikidot.css.
"""
import argparse
import os

import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
ARTE = os.path.normpath(os.path.join(AQUI, '..', '..', 'assets', 'arte'))
PRUEBAS = os.path.join(AQUI, 'pruebas')
TINTA = (110, 30, 24)          # el mismo vino que el resto del arte (#6E1E18)
PAPEL = (246, 235, 216)        # --wd-papel, solo para las vistas previas


def luminancia(im):
    a = np.asarray(im.convert('RGB'), np.float32) / 255.0
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def alfa_de_tinta(lum, p_papel=85.0, p_tinta=0.5, umbral=0.05, gamma=0.92):
    """Tono -> opacidad: el papel (percentil alto) queda en 0 y la tinta más oscura en 1."""
    papel = float(np.percentile(lum, p_papel))
    tinta = float(np.percentile(lum, p_tinta))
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


def fundido(h, w, izq=(0.08, 0.34), inf=0.82):
    """Máscara 0..1: se desvanece hacia la izquierda y hacia abajo, con curva suave."""
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    fx = np.clip((x - izq[0]) / (izq[1] - izq[0]), 0, 1)
    fy = np.clip((1.0 - y) / (1.0 - inf), 0, 1)
    suave = lambda t: t * t * (3 - 2 * t)
    return suave(fx) * suave(fy)


def guardar(alfa, ancho, ruta, calidad=80, calidad_alfa=70):
    """El color es siempre TINTA: todo el dibujo vive en el canal alfa.
    alpha_quality 70 pesa la mitad que 90 y a tamaño real no se distingue (40 ya se ve escalonado)."""
    alto = ancho // 2
    a = Image.fromarray(np.clip(alfa * 255 + 0.5, 0, 255).astype(np.uint8), 'L').resize((ancho, alto), Image.LANCZOS)
    rgba = Image.new('RGBA', (ancho, alto), TINTA + (0,))
    rgba.putalpha(a)
    rgba.save(ruta, 'WEBP', quality=calidad, alpha_quality=calidad_alfa, method=6)
    return rgba


def vista_previa(rgba, ruta):
    fondo = Image.new('RGBA', rgba.size, PAPEL + (255,))
    fondo.alpha_composite(rgba)
    fondo.convert('RGB').save(ruta, quality=88)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('imagen')
    ap.add_argument('--recorte', help='x0,y0,x1,y1 en píxeles de la imagen original (se fuerza a 2:1)')
    ap.add_argument('--espejo', action='store_true', help='voltear en horizontal')
    ap.add_argument('--papel', type=float, default=85.0, help='percentil que se toma como papel (85)')
    ap.add_argument('--umbral', type=float, default=0.05, help='opacidad mínima: quita el grano del papel (0.05)')
    ap.add_argument('--gamma', type=float, default=0.92, help='<1 oscurece los grises del rayado, >1 los aclara (0.92)')
    ap.add_argument('--izq', default='0.08,0.34', help='fundido izquierdo: desde,hasta (fracción del ancho)')
    ap.add_argument('--inf', type=float, default=0.82, help='fundido inferior: empieza en esta fracción del alto')
    ap.add_argument('--prueba', action='store_true', help='no tocar assets/: solo vistas previas en pruebas/')
    args = ap.parse_args()

    im = Image.open(args.imagen)
    if args.espejo:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    lum = luminancia(im)
    alfa, papel, tinta = alfa_de_tinta(lum, p_papel=args.papel, umbral=args.umbral, gamma=args.gamma)
    if args.recorte:
        x0, y0, x1, y1 = (int(v) for v in args.recorte.split(','))
        h, w = alfa.shape
        x0, x1 = max(0, x0), min(w, x1)
        alto = min(int(round((x1 - x0) / 2)), h)        # 2:1 a partir del ancho pedido…
        x1 = x0 + alto * 2                               # …sin salirse de la imagen
        y0 = min(max(0, y0), h - alto)
        y1 = y0 + alto
    else:
        x0, y0, x1, y1 = recorte_2a1(alfa)
    alfa = alfa[y0:y1, x0:x1]
    izq = tuple(float(v) for v in args.izq.split(','))
    alfa = alfa * fundido(*alfa.shape, izq=izq, inf=args.inf)
    print(f'papel {papel:.3f} · tinta {tinta:.3f} · recorte {x0},{y0},{x1},{y1} · {alfa.shape[1]}×{alfa.shape[0]} px')

    os.makedirs(PRUEBAS, exist_ok=True)
    destino = PRUEBAS if args.prueba else ARTE
    for ancho in (1600, 800):
        rgba = guardar(alfa, ancho, os.path.join(destino, f'dragon-{ancho}.webp'))
        vista_previa(rgba, os.path.join(PRUEBAS, f'vista-dragon-{ancho}.jpg'))
        print(os.path.join(destino, f'dragon-{ancho}.webp'), os.path.getsize(os.path.join(destino, f'dragon-{ancho}.webp')), 'bytes')


if __name__ == '__main__':
    main()
