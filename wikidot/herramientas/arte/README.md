# Arte de la Wikidot (diseño 03, «Índice del erudito»)

Los símbolos de categoría y la textura del papel son **originales y se generan con código**. El
dragón de la portada y la cabeza de la ficha de los dragones salen de las láminas 01 y 02 del
diseño 03 (`Bonfyr-Diseno-03-Claude.zip`), porque el dueño lo pidió el 2026-12-19: se recortan,
se limpian los restos de la interfaz y se pasan a tinta vino sobre fondo transparente con
`integrar_ilustracion.py`. No hay imágenes de terceros. Estos scripts no se suben al servidor.

| Script | Genera | Notas |
|---|---|---|
| `integrar_ilustracion.py` | `assets/arte/dragon-1600.webp`, `dragon-800.webp`, `dragon-cabeza-1100.webp` y `dragon-cabeza-550.webp` | Pasa una ilustración en tinta sobre fondo claro al formato del arte. Ver más abajo. |
| `dragon.py` | (ya no se usa) | Primer dragón, dibujado con código; quedó como referencia. Si lo vuelves a correr, pisa `dragon-*.webp`. |
| `hacer_iconos.py` | `assets/iconos.svg` | Sprite con los 9 símbolos de categoría y los iconos de datos (`ico-…`). Usa `iconos_cat.py` y `svgico.py`. |
| `papel.py` | `assets/arte/papel.webp` | Textura de papel muy tenue (320 px, sin costuras). |
| `grabado.py` | — | Funciones comunes: lienzo, máscaras, tramas, curvas. |

Requisitos: Python 3.10+ con `numpy`, `opencv-python-headless`, `scipy`, `shapely` y `pillow`.

```bash
cd wikidot/herramientas/arte
python3 hacer_iconos.py          # iconos + hoja de prueba pruebas/iconos.html
python3 papel.py                 # textura de papel + vista previa en pruebas/
```

La carpeta `pruebas/` es solo para mirar el resultado; no se sube ni se guarda en Git.

### El dragón: `integrar_ilustracion.py`

Toma una imagen con el dibujo oscuro sobre fondo claro (una lámina, o una ilustración propia hecha
con IA, idealmente con el dragón mirando a la izquierda) y la deja como el resto del arte: el tono
pasa al canal alfa (el fondo queda transparente), el color es siempre la tinta vino `#6E1E18` y los
bordes se desvanecen hacia el papel (WebP, alfa calidad 70). Si el recorte es más pequeño que el
tamaño mayor, lo amplía con Lanczos y una máscara de enfoque: con estos grabados queda mejor que
Real-ESRGAN, que alisa el rayado y lo deja como pintura.

El arte actual se hizo así, desde la carpeta de las láminas:

```bash
# Portada: 1600 × 646 y 800 × 323. Se borra el buscador «Ctrl K» que tapa las nubes.
python3 integrar_ilustracion.py 01-Portada-y-conjuros.png --recorte 428,40,1122,320 \
    --proporcion libre --borrar 428,248,512,296 --izq 0,0.14 --der 0.955,1 --inf 0.8
# Ficha de los dragones: 1100 × 671 y 550 × 336. Se quita la línea de las pestañas (pasa por
# detrás de un cuerno) y los recuadros de Velocidad y CAR.
python3 integrar_ilustracion.py 02-Fichas.png --recorte 625,819,1122,1122 --proporcion libre \
    --linea 625,831,999,834 --linea 1000,831,1002,833 --linea 1003,831,1008,832 \
    --linea 1017,831,1092,834 --borrar 625,945,717,1122 --borrar 625,1041,733,1122 \
    --izq 0,0.16 --der 0.9,1 --inf 0.92 --nombre dragon-cabeza --anchos 1100,550
```

Con una imagen propia basta con:

```bash
python3 integrar_ilustracion.py ~/dragon.png --prueba     # solo vistas previas en pruebas/
python3 integrar_ilustracion.py ~/dragon.png              # escribe assets/arte/dragon-*.webp
```

Opciones (coordenadas en píxeles de la imagen original): `--recorte x0,y0,x1,y1` (con
`--proporcion 2:1`, la de siempre, se ajusta a 2:1 sin salirse; con `libre` se deja tal cual),
`--borrar` (zona que queda transparente), `--linea` (filas que se rehacen con la de arriba y la de
abajo), `--espejo`, `--papel` (percentil que cuenta como papel), `--umbral` (quita el grano del
fondo), `--gamma` (oscurece o aclara el rayado), `--nitidez` (enfoque tras ampliar), `--izq`, `--der`
e `--inf` (fundidos), `--nombre` y `--anchos` (archivos de salida). Después, en `wikidot.css`, sube
el `?v=` de las reglas que piden esa imagen (`dragon-*` en la portada y el móvil, `dragon-cabeza-*`
en `.wd-con-arte .wd-mon-arte`).

**Al cambiar una imagen**: `wikidot.css` pide cada imagen de `arte/` con `?v=N` (hoy `dragon-*`
va en `?v=2` y el resto en `?v=1`) y las fuentes con `?v=1`. Si regeneras una, sube su número en
`wikidot.css`; si no, Cloudflare y los navegadores seguirán mostrando la versión vieja. `iconos.svg` no lo necesita: `index.php` le pone
la fecha del archivo (`favor_v()`).

Las fuentes de `assets/fuentes/` son EB Garamond (licencia SIL OFL 1.1, texto en
`assets/fuentes/OFL.txt`): un recorte latino de la versión variable para las negritas 700–800 y la
cursiva, que Google Fonts no carga en `favor_head()`.
