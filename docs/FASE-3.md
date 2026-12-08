# Fase 3 · Servicio único de personaje (2026-12-07)

Parte de «quiero que sigas» del dueño (2026-12-07). Pasos 1–3 hechos en GitHub y probados en local. **No cambia datos.** El paso 4, que cambia comportamiento, espera la confirmación del dueño.

## 1. Qué cambia

| Qué | Dónde |
|---|---|
| Servicio único: `favor_personaje_resolver()` (ID antiguo → ID que vale, siguiendo `PersonajeAlias`), `favor_personaje_obtener()`, `favor_personaje_puede_editar()` (la única regla de permiso: admin, o el jugador dueño de la fila), `favor_personaje_nuevo_id()` | `includes/personaje.php` (nuevo; lo cargan `estado.php` y `ficha-import.php`) |
| Tabla `PersonajeAlias`, vacía | `instalar/migraciones/003-alias-personaje.php` |
| Las 4 reglas de permiso (`can_access_character`, `inv_can_edit`, `ficha_can_edit`, `rel_can_edit`) y las 2 comprobaciones sueltas de la Banca llaman al servicio | Banca, Inventario, importar ficha, Relaciones |
| Todo ID de personaje que llega en una petición pasa por `favor_personaje_resolver()`: Inventario (6 acciones), Relaciones (personaje, otro, volver), Tiendas (comprador), Archivos (guardar expediente), hoja de personaje, importar ficha, Banca (historial, movimiento, transferencia, mover, guardar) | esos módulos |
| **ID del servidor**: un personaje nuevo de la Banca recibe `p-` + 24 hex; el ID que inventaba el navegador ya no se guarda. La página sustituye el provisional por el del servidor. Archivos e importar ficha siguen con `arch-…` (ya los generaba el servidor), ahora desde el servicio | `bancadigital/api.php`, `bancadigital/app.php` |
| **Arreglo**: un jugador no podía crear personajes en la Banca («Commands out of sync» de MySQL al contar sus personajes activos). Fallaba también en el servidor actual | `bancadigital/api.php` |

Mientras `PersonajeAlias` esté vacía, resolver devuelve el mismo ID: todo funciona igual que antes. Servirá en la fase 4 para que los enlaces y datos con el ID de una fila fusionada sigan funcionando.

## 2. Pruebas

| Prueba | Resultado |
|---|---|
| `humo.php` local | 59/59 |
| `personaje.sh` | ID `p-…` del servidor; el del navegador no se guarda; editar conserva el ID; la jugadora no edita lo ajeno y sí lo suyo; el DM todo; un alias temporal funciona en hoja, Inventario, Relaciones y Banca; sin alias, 404 |
| Navegador (Playwright): la jugadora crea un personaje desde la Banca | queda con el ID del servidor en la página y tras recargar; sin errores de consola |
| `migraciones.sh`, `identidad.sh` | correctos (versión 3) |
| Volcado real del 12-10 | mismos resultados que antes (las 5 diferencias son de los datos inventados) |
| El fallo de crear personajes | reproducido con el código del servidor (afba0f7) y corregido |

## 3. Paso 4 · Mismas reglas al crear (2026-12-08, autorizado por el dueño)

- **Importar ficha**: un jugador que ya tiene 5 personajes activos no puede crear uno nuevo desde una ficha (puede actualizar uno existente). Los NPC y las filas fusionadas no cuentan; el DM puede pasar el límite, como en la Banca.
- La cuenta es una sola para los dos sitios: `favor_personaje_activos()` y `FAVOR_PERSONAJE_MAX_ACTIVOS` en `includes/personaje.php` (la Banca la usa en lugar de su consulta propia).
- **Archivos**: crear personajes ahí ya era solo del DM, así que no cambia.
- Tipo y estado: «Importar ficha» ya creaba al personaje visible, «Activo» y de categoría «Personaje», igual que la Banca.
- Prueba: `herramientas/pruebas/limite-personajes.php` (también en CI): con 5 activos la jugadora no puede; un NPC no cuenta; el DM sí puede; no queda ninguna fila a medias.

## 4. Al subirlo

Respaldo → subir el paquete → Migraciones → aplicar la **003** (tabla vacía). Vuelta atrás: subir los archivos anteriores; la tabla puede quedarse.
