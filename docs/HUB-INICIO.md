# Pantalla de inicio (Hub)

Rediseño de diciembre de 2026 a partir del diseño aprobado por el dueño (1536 × 1024).

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.php` | Página. Arriba está `$hubSecciones`: **la única lista** de pestañas y accesos. |
| `assets/hub.css` | Estilos del Hub (variables con las medidas de la referencia). |
| `assets/hub.js` | Música, pestañas y ventana «Tiendas». Sin dependencias. |
| `assets/emblema-dorado.webp` | El emblema del gremio en dorado sobre transparente (sale de `logo-favor-de-jack.webp`). |
| `includes/tiendas-directorio.php` | Directorio de tiendas para la ventana: lee `mapa/tiendas.json`, igual que el mapa. |

No se tocó `includes/site.php` ni `assets/favor-ui.*`: el Hub solo ajusta la barra común con CSS
(`body.hub-page`) y coloca el reproductor dentro de ella con un script en línea.

## Añadir un módulo

Una línea en `$hubSecciones`: `['Nombre', 'carpeta/', 'icono']`. El botón aparece solo si existe
`carpeta/index.php` o `carpeta/index.html` (nunca botones rotos). Los iconos son `<symbol>` de
48 × 48 con trazo 1.6 en `$hubIconos`.

## Decisiones

- **Estadísticas** apunta a `archivosdelgremio/estadisticas/` (son parte de Archivos del Gremio).
- **Creador de Personajes** aparece solo cuando exista `creador/index.php` (hoy no está subido).
- **Forja de Héroes** (`selector-estadisticas/`) existía en el servidor sin acceso desde el Hub: va en Biblioteca.
- **Mapa y tiendas**: sigue siendo el portal Waterdeep. La ventana «Tiendas» usa la misma fuente
  y el mismo filtro que `mapa/index.php` (activas, con página y ubicadas). No carga productos;
  los retratos se piden al abrir la ventana.
- **Las notas de Biscochos**: se conserva el acceso discreto bajo los botones.
- En el Hub se ocultan los accesos de la barra superior y la barra inferior del móvil: el Hub ya
  los muestra todos. El perfil (con administración y cierre de sesión) sigue en la barra, también en el móvil.
- Pestaña recordada en `sessionStorage` (`bonfyr.hub.seccion`); se puede enlazar con `/#gremio`, `/#taberna`…
- Volumen de la música: misma clave de antes (`bonfyr.musica.volumen`).
