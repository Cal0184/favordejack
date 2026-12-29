# Archivo de Tiradas · la página del jugador (`tiradas/`)

La página **solo lee** la tabla `TiradaEstadistica` (migración 012, ver
`docs/ARCHIVO-TIRADAS.md`). No escribe nada, no crea tablas y no tiene datos
vivos propios.

## Archivos

| Archivo | Qué hace |
|---|---|
| `tiradas/index.php` | Marco de la página (cabecera, pestañas, filtros). |
| `tiradas/api.php` | JSON de solo lectura: `inicio`, `serie`, `historial`, `gremio`. |
| `tiradas/tiradas.js` | Pestañas, filtros, tarjetas, designios, comparar. |
| `tiradas/graficos.js` | Gráficos SVG hechos a mano (sin librerías). |
| `tiradas/tiradas.css` | Estética del gremio, animaciones, móvil, movimiento reducido. |
| `includes/tiradas-archivo.php` | Consultas (preparadas) y permisos. |
| `includes/tiradas-mate.php` | Probabilidades **exactas** de cada método. |
| `herramientas/pruebas/archivo-tiradas-pagina.php` | Pruebas (matemática + API). |
| `herramientas/pruebas/sembrar-archivo-tiradas.php` | Datos de prueba, **solo** base local `bonfyr_pruebas`. |

## Permisos

- Hace falta sesión. Cada jugador ve solo las filas con su `JugadorID`.
- El DM puede abrir cualquier archivo con `?jugador=ID` (selector arriba a la derecha).
- Las filas con `Vinculo = 'revisar'` nunca salen en la página.
- La comparativa con el gremio da promedios y puntos sin nombres ni IDs.

## Matemática

- 4d6 sin el menor: 12,2446 por atributo y 73,4676 por generación (exacto: 15869/1296).
- Tirada diaria (mínimo 8 + reroll): se recorren los 8 008 multiconjuntos de seis
  valores × 11 rerolls con su peso multinomial. Para el reroll se supone la decisión
  que más suma (cambiar el menor si el reroll es mayor); la página lo explica.
- Método nuevo: añadirlo en `favor_mate_metodos()` con su regla. Un método
  desconocido se muestra sin referencia teórica (estado vacío propio).
- Los paquetes de probabilidades se guardan en la carpeta temporal del servidor
  y se rehacen solos cuando cambia `includes/tiradas-mate.php`.

## Rendimiento

- Al abrir solo se pide `inicio` (cabecera con agregados SQL y la matemática).
- La serie compacta se pide la primera vez que se abre una pestaña con gráficos
  y se reutiliza para todos los filtros (se filtra en el navegador).
- El historial se pagina en SQL (12 por página) con los mismos filtros.
