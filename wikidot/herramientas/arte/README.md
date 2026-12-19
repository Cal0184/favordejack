# Arte de la Wikidot (diseño 03, «Índice del erudito»)

Todo el arte de la Wikidot es **original y se genera con código** (tramas de líneas al estilo de un
grabado). No hay imágenes de terceros ni de las láminas de referencia. Estos scripts sirven para
volver a generarlo o retocarlo; no se suben al servidor.

| Script | Genera | Notas |
|---|---|---|
| `dragon.py` | `assets/arte/dragon-1600.webp` y `dragon-800.webp` | Dragón de la portada (también lo usa la ficha de los dragones). Unos 90 s con escala 1.6. |
| `hacer_iconos.py` | `assets/iconos.svg` | Sprite con los 9 símbolos de categoría y los iconos de datos (`ico-…`). Usa `iconos_cat.py` y `svgico.py`. |
| `papel.py` | `assets/arte/papel.webp` | Textura de papel muy tenue (320 px, sin costuras). |
| `grabado.py` | — | Funciones comunes: lienzo, máscaras, tramas, curvas. |

Requisitos: Python 3.10+ con `numpy`, `opencv-python-headless`, `scipy`, `shapely` y `pillow`.

```bash
cd wikidot/herramientas/arte
python3 dragon.py 1.6 final      # dragón (1.6 = escala de dibujo; da los mismos archivos que hay en assets/)
python3 dragon.py 0.5 todo       # vista previa rápida en pruebas/ (también: 0.5 cabeza)
python3 hacer_iconos.py          # iconos + hoja de prueba pruebas/iconos.html
python3 papel.py                 # textura de papel + vista previa en pruebas/
```

La carpeta `pruebas/` es solo para mirar el resultado; no se sube ni se guarda en Git.

**Al cambiar una imagen**: `wikidot.css` pide `arte/…webp?v=1` y las fuentes con `?v=1`. Si
regeneras el dragón o el papel, sube ese número (`?v=2`) en `wikidot.css`; si no, Cloudflare y los
navegadores seguirán mostrando la versión vieja. `iconos.svg` no lo necesita: `index.php` le pone
la fecha del archivo (`favor_v()`).

Las fuentes de `assets/fuentes/` son EB Garamond (licencia SIL OFL 1.1, texto en
`assets/fuentes/OFL.txt`): un recorte latino de la versión variable para las negritas 700–800 y la
cursiva, que Google Fonts no carga en `favor_head()`.
