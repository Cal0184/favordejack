# Estadísticas del Gremio

Página `archivosdelgremio/estadisticas/` (pestaña «Estadísticas» en Archivos) y bloque
«✶ Estadísticas del gremio» dentro de cada folio. Solo lee datos: no crea tablas, no
escribe en la base y no toca expedientes.

## Piezas

| Archivo | Qué hace |
|---|---|
| `includes/estadisticas.php` | Motor del servidor: censo, lectura de hojas importadas, Banca, Inventario, misiones, relaciones, historia, caché |
| `archivosdelgremio/estadisticas/api.php` | `GET ?parte=base\|economia\|inventario\|misiones\|relaciones\|historia\|tiradas`; `POST accion=criterios` (DM + CSRF) |
| `archivosdelgremio/estadisticas/motor.js` | Cálculos en el navegador: filtros, rankings con empates, roles, Salón de la Fama, curiosidades, frases del folio |
| `archivosdelgremio/estadisticas/graficos.js` | Gráficos propios en SVG/HTML (barras, columnas, apiladas, radar, líneas, mapa de calor, dispersión, cajas, árbol, calendario, red, registro censal, estandartes, mosaico, tesoros, medidor, dona), con tooltip, teclado, leyenda y «Ver como tabla» |
| `archivosdelgremio/estadisticas/iconos.js` | Iconografía propia: iconos SVG de trazo único (rejilla 24 × 24, trazo 1,6, `currentColor`) para linajes, clases, atributos, récords y controles. **El módulo no usa emojis**: un nombre desconocido no pinta nada y las razas o clases sin dibujo usan la silueta neutra |
| `archivosdelgremio/estadisticas/app.js` + `index.php` + `style.css` | Página: 14 secciones, filtros globales, comparador, cajón de personajes |
| `archivosdelgremio/estadisticas/criterios.semilla.json` | Criterios editables (alias de escritura, linajes, magia por clase, funciones del gremio, muestra mínima) |

## Reglas de los datos

- **El censo es el mismo que el de Archivos**: filas vigentes (`favor_personaje_sql_vigente`),
  sin pendientes especiales, sin gemelos `arch-` ni retirados del catálogo. Los grupos
  «NPC», «Muertos», «Personajes Fuera» y «Retirados» no son jugadores; el dueño es el
  dueño real que calcula `includes/estado.php`. Los NPC quedan fuera salvo que se marque «Incluir NPC».
- **Desconocido ≠ 0**: «?», «-», «desconocido»… cuentan como dato que falta; cada tarjeta
  dice con cuántos personajes se calculó («Calculado con 98 de 141»).
- **Atributos**: son los del expediente (o la hoja importada). La tirada original sale del
  Archivo de Tiradas (si está instalado) y solo la ve su jugador o el DM. No hay atributos
  «efectivos» con objetos porque no se registran.
- **Banca**: disponible = saldo; ingresos = abonos + recompensas + ventas + reembolsos.
  Transferencias, cambios de moneda, saldos iniciales y ajustes de fusiones no son dinero
  nuevo. Las dos mitades de una transferencia se emparejan por fecha exacta.
- **Inventario (privado)**: sin sesión, bloqueado. Con sesión, totales anónimos del gremio
  (los nombres de objetos solo si los tienen 2 o más personajes) y detalle únicamente de los
  personajes propios, con acceso concedido o, para el DM, todos. Precio desconocido ≠ 0.
  Los récords de inventario solo los ve el DM.
- **Historia**: solo lo que tiene fecha guardada (primera huella en la web, versiones del
  expediente, `NivelSnapshot` de misiones, fecha de los objetos). Muertes y retiros por
  fecha no se pueden calcular: el estado no guarda cuándo cambió.

## Caché

Cada parte se guarda en `admin/data/estadisticas/cache-<parte>.json` (dato vivo, ya fuera
de Git y protegido por la regla de `admin/data/`). La clave es una huella con
`CHECKSUM TABLE` de las tablas usadas + fechas de los JSON y del propio motor: cualquier
cambio en Banca, misiones, expedientes, relaciones… invalida la caché sola. La API manda
`ETag` y responde 304 si nada cambió. Los criterios editados por el DM se guardan en
`admin/data/estadisticas/criterios.json` (borrarlo = volver a los de fábrica).

## Pruebas

```bash
node herramientas/pruebas/estadisticas-motor.js          # cálculos (sin BD)
php herramientas/pruebas/humo.php http://127.0.0.1:8080  # incluye permisos de la API
```

## Datos que convendría empezar a registrar

Subclase, gremio/facción, fecha de cambio de estado, fecha de ingreso en la campaña (y año
del mundo), origen, deidad, resistencias, dificultad y resultado por participante de las
misiones, rareza en el Inventario. Todo sería aditivo (migración nueva tras las 007–012 y
con respaldo). La lista también está en la sección «Historia → Lo que falta registrar».

## Maqueta y centrado

- Maqueta «B», elegida por el dueño el 29-dic-2026: los marcapáginas de Archivos cuelgan bajo el título como cintas (en el flujo de la página, sin columna lateral), el libro mide hasta 1600 px y queda centrado con el título. Por debajo de 901 px los marcapáginas vuelven a la barra inferior, que se desliza si no caben.
- Las 14 secciones van en una rejilla de 7 × 2 desde 900 px (sin pestañas recortadas); en móvil son una barra deslizable con flechas (teclado: flechas, Inicio y Fin).
- Tarjetas de cifras: 6 por fila desde 1200 px (Panorama = 6 × 2), 4 por fila en tabletas y 2 en móvil.
- Causa del descentrado original: el libro se centraba en «ventana menos 218 px de marcapáginas» y el título en la ventana completa (109 px de desfase).
- Comprobación: `medirCentrado()` del encargo en 2560, 1920, 1600, 1366, 1280, 1024, 768, 390 y 360 px: 0 px de desfase en todas.

## Gráficos fusionados

- La antigua pestaña «Gráficos» de Archivos ya no existe: el marcapáginas se llama «Gráficos y estadísticas» y abre esta página. Los enlaces viejos `archivosdelgremio/?view=charts` redirigen a `estadisticas/#demografia`.
- Clases y razas más jugadas ya estaban (estandartes y registro censal). La comparación de alturas a escala (retratos recortados por su margen transparente, estilos `.height-*` de Archivos) está en Demografía, filtrable, con «Solo personajes activos» marcado por defecto como antes. El marcado de la vista vieja sigue en `archivosdelgremio/index.php` sin enlace.
