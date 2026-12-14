# Plan de implementación por fases

> Cada fase es **independiente, comprobable y reversible**: se puede subir sola, tiene una prueba de aceptación y una forma de volver atrás.
> Reglas comunes: probar primero en una copia local con un volcado reciente; antes de subir, «Exportar todo» + copia de BD en aaPanel; solo cambios aditivos; cada fase = un PR + un zip creado con `herramientas/empaquetar.sh` + `COMO-SUBIR.md`; cada fase empieza solo con la autorización explícita de Cal.

## Principios obligatorios (correcciones de Cal, 07-12-2026)

Valen para **todas** las fases y tienen prioridad sobre cualquier detalle de abajo:

1. **Saldos**: nunca se suman automáticamente los saldos de dos filas duplicadas. El admin ve ambos saldos y elige cuál es el correcto (o escribe el valor); la diferencia queda registrada como `Movimiento` de corrección.
2. **SQL + JSON con recuperación**: toda operación que toque la base y archivos JSON se registra antes en un diario (estado `pendiente`), aplica los cambios de forma idempotente y se marca `completa`. Si algo falla a medias, una rutina de admin la termina o la revierte desde el diario.
3. **Deshacer sin pisar**: deshacer una fusión compara cada fila con su huella del momento de la fusión. Lo que se modificó después no se sobrescribe: se muestra al admin como conflicto para decidir.
4. **Corrección ≠ versión**: una corrección menor (errata, dato mal escrito) edita la versión actual y queda en un registro de cambios; una **nueva versión histórica** (subir de nivel, reimportar ficha, cambio de clase…) es una acción explícita que conserva la anterior.
5. **Migraciones controladas**: los cambios de estructura solo se ejecutan desde el panel de admin (o la terminal), con respaldo previo. Una petición normal de un jugador **nunca** crea ni altera tablas.
6. **Conflictos de Git**: cada conflicto se revisa uno a uno y se documenta en el commit antes de resolverlo.
7. **Datos vivos**: ningún despliegue sobrescribe datos de producción (`herramientas/datos-vivos.txt`; los paquetes se crean con `herramientas/empaquetar.sh`).
8. **Nada se pierde**: se conservan todas las funcionalidades, la estética, la música y las animaciones.

## Calendario propuesto para los dos días

| Día | Mañana | Tarde |
|---|---|---|
| 1 | Fase 0 (hecha) | Fase 1 (migraciones controladas) + Fase 2 (diagnóstico de identidad) |
| 2 | Fase 3 (servicio único de personaje) | Fase 4 (fusión de gemelos: ensayo local y, si pasa, producción par a par) |

Las fases 5 a 8 quedan preparadas para después: dependen de que 3 y 4 estén asentadas en producción.

---

## Fase 0 · Punto de partida fiable — HECHA (07-12-2026, ver FASE-0.md)

GitHub = servidor (PR #24 y #21 unidos, conflictos revisados uno a uno), comparación del servidor con GitHub, datos vivos fuera de Git, `herramientas/empaquetar.sh`, `admin/verificar.php` (solo lectura), entorno de pruebas local, pruebas de humo (también en GitHub Actions) y procedimiento de respaldo y restauración (`RESPALDO-Y-RESTAURACION.md`).

## Fase 1 · Migraciones controladas (cierra C2)

**Objetivo**: que ninguna petición de jugador cree o altere tablas, y que los cambios de estructura se apliquen solo cuando el admin lo decide.

1. `instalar/migraciones/NNN-nombre.php`: migraciones numeradas e idempotentes. La 001 reúne, sin cambiarlas, todas las funciones `*_ensure_schema` actuales.
2. `includes/esquema.php`: `favor_esquema_version($db)` lee `FavorMeta.schema_version` (una consulta, cacheada por petición). Las funciones `*_ensure_schema` dejan de ejecutar `CREATE/ALTER/SHOW COLUMNS`: solo comprueban esa versión.
3. Si el código necesita una versión mayor que la de la base, la web sigue funcionando con lo que hay y el panel del DM muestra «Hay N migraciones pendientes».
4. `admin/migraciones.php` (solo admin): lista pendientes, exige un respaldo reciente («Exportar todo» de menos de 1 h), ejecuta con `GET_LOCK` y registra el resultado. También por terminal: `php instalar/migrar.php`.
5. El instalador de una web nueva ejecuta todas las migraciones.

**Aceptación**: en el entorno de pruebas, el registro de consultas de una visita normal tiene 0 `CREATE`/`ALTER`/`SHOW COLUMNS`; una base vieja muestra «migraciones pendientes» y sigue funcionando; ejecutar dos veces no cambia nada.
**Reversión**: subir los archivos anteriores; las migraciones son aditivas y las tablas no cambian.

**Estado (2026-12-07): hecha y subida al servidor.** Diferencias con lo previsto: las funciones `*_ensure_*` no consultan la versión, quedan vacías (ni una consulta por visita); restaurar un paquete en `admin/respaldo.php` también migra. Detalle y pruebas en `docs/FASE-1.md`.

## Fase 2 · Diagnóstico de identidad (solo lectura)

**Objetivo**: saber exactamente qué personajes están duplicados antes de tocar nada.

1. `admin/identidad.php` (solo admin): lista los pares sospechosos (mismo nombre normalizado, nombre completo parecido) con, por cada fila, dueño, grupo, estado, saldo, nº de movimientos, objetos, relaciones, misiones, ficha, y referencias en los JSON (compras, pedidos, descuentos, crónicas).
2. Propone el ID que sobrevive (el que tiene más referencias) y avisa de los conflictos (saldo en ambas filas, misma relación por los dos lados…).
3. El DM marca cada par como «Es el mismo» / «Son distintos». Se guarda en una tabla nueva `PersonajeFusionPropuesta` (aditiva, creada con una migración desde el panel).
4. Informe exportable (CSV).

**Aceptación**: los 36 pares conocidos aparecen; ninguna escritura salvo la propuesta.
**Reversión**: borrar la página; la tabla nueva no la usa nadie más.

**Estado (2026-12-07): hecha en GitHub y en local, pendiente de subir.** Además de los 36 pares de mismo nombre, con el volcado del 12-10 aparecen 16 pares más (nombre completo o una letra distinta) que la web no reconoce como gemelos. Detalle en `docs/FASE-2.md`.

## Fase 3 · Servicio único de personaje (sin cambiar datos)

**Objetivo**: que todos los módulos lean y comprueben permisos por un solo camino.

1. `includes/personaje.php` (ver IDENTIDAD-PERSONAJES.md §3) + tabla `PersonajeAlias` vacía (creada con una migración desde el panel, principio 5).
2. Sustituir, módulo a módulo, las 4 comprobaciones de permiso y las búsquedas de personaje por el servicio. Orden: Inventario → Relaciones → Tiendas → Archivos → Banca.
3. El ID de un personaje nuevo lo genera el servidor (la Banca deja de inventarlo).
4. «Importar ficha» y Archivos crean personajes con las mismas reglas que la Banca (límite de 5, tipo, estado). Es un cambio de comportamiento: se confirma con Cal antes de activarlo.

**Aceptación**: el script de humo da los mismos resultados que antes; pruebas manuales: jugador edita lo suyo y no lo ajeno, admin todo.
**Reversión**: subir los archivos anteriores (no hay cambios de datos).

**Estado (2026-12-08): pasos 1–4 hechos en GitHub y en local, pendientes de subir. El paso 4 lo autorizó Cal el 2026-12-08 (Archivos ya era solo del DM; «Importar ficha» ahora respeta el límite de 5).** De paso se arregló un fallo que impedía a los jugadores crear personajes en la Banca. Detalle en `docs/FASE-3.md`.

## Fase 4 · Fusión de gemelos (cambio de datos, reversible)

**Requisitos**: fases 0–3 en producción; respaldo hecho; ensayo completo en local con el volcado del mismo día.

1. Migración (desde el panel, principio 5): tablas `PersonajeFusion` (diario: ID, Origen, Destino, Estado `pendiente|completa|deshecha|fallida`, Fecha, Autor, `Antes` JSON con cada fila tocada **y su huella**, `CambiosJson` con cada archivo y clave tocados) y columna `Personaje.FusionadoEn` (NULL).
2. Pantalla «Fusionar» en `admin/identidad.php`, solo para pares confirmados:
   - muestra ambos saldos lado a lado y **el admin elige** cuál vale o escribe el correcto (principio 1); si cambia el del destino se registra un `Movimiento` de corrección con motivo «Fusión: saldo elegido por el DM»;
   - si ambos tienen expediente o ficha, el admin elige cuál queda como actual; el otro se guarda en `Antes` (y como versión cuando exista la fase 6).
3. Ejecución (principio 2):
   1. se copian los JSON afectados (`compras.json`, `descuentos.json`, `pedidos.json`, `cronicas.json`) a `respaldos/fusiones/<id>/`;
   2. se escribe el diario en estado `pendiente`;
   3. **una transacción SQL**: reapunta `Movimiento`, `InventarioItem`, `PersonajeRelacion` (respetando el par único A<B), `MisionPersonaje`, `MisionPago`, `GremioOferta`, `GremioRegistro`; aplica el saldo elegido; inserta `PersonajeAlias(origen → destino)`; marca `Personaje.FusionadoEn` en el origen (no se borra);
   4. reapunta los JSON con su bloqueo, de forma idempotente (cambiar el ID origen por el destino; repetirlo no hace nada);
   5. diario → `completa`.
   - Si falla el paso 3, no cambió nada (rollback) y el diario queda `fallida`. Si falla el 4, el panel muestra «fusión a medias» con **Reanudar** (repite el paso 4) o **Revertir** (restaura los JSON copiados y deshace el SQL con el procedimiento de abajo).
4. «Deshacer» (principio 3): para cada fila guardada en `Antes` compara su huella actual con la del momento de la fusión.
   - Sin cambios: se restaura.
   - Con cambios posteriores (por ejemplo, un movimiento nuevo de la Banca o un objeto editado): no se toca; el admin ve la lista de conflictos y decide fila a fila.
   - Las filas creadas después de la fusión (un movimiento nuevo del destino) nunca se mueven solas.

**Aceptación**: tras fusionar, el personaje aparece una vez en Banca, Archivos, Inventario, Relaciones, Tablón y Crónicas; el enlace viejo `hoja.php?id=<origen>` abre el destino; el saldo es el elegido; simular un fallo entre el SQL y los JSON y comprobar «Reanudar» y «Revertir»; deshacer sin cambios posteriores deja todo idéntico (comparar volcados); deshacer con un movimiento nuevo muestra el conflicto y no lo pisa.
**Reversión**: «Deshacer» por par, o restaurar el respaldo del día.

**Estado (2026-12-14): en producción. Cal hizo las fusiones a mano desde el panel (diciembre).** Detalle en `docs/FASE-4.md`. Desde la versión 6 del esquema las fusiones y su deshacer quedan en solo lectura.

## Fase 5 · Estado y dueño separados

1. Columnas `Personaje.Estado` y `Personaje.Tipo` (migración desde el panel), rellenadas desde la lógica actual de `estado.php`.
2. Banca y Relaciones muestran «Muertos», «Personajes Fuera» y «NPC» como filtros por `Estado`/`Tipo`.
3. Doble escritura durante una versión: se sigue moviendo al grupo viejo y escribiendo `PersonajePerfil.Estado`.
4. Cuando todo funcione, se deja de mover `Personaje.Jugador` (los grupos quedan como filas inactivas, no se borran).

**Aceptación**: cambiar el estado en Archivos o en Banca da el mismo resultado en todas las secciones; el dueño real no cambia.
**Reversión**: mientras dure la doble escritura, subir los archivos anteriores.

**Estado (2026-12-14): hecha por Cal con ChatGPT Codex; el código está en el servidor (migración 005: confirmar en Migraciones que está aplicada). Código traído del servidor a GitHub el 2026-12-14; ver `docs/TRASPASO-CODEX-2026-12-14.md`.**

## Fase 6 · Versiones históricas

1. Migración controlada: `PersonajeVersion` + `Personaje.VersionActual` + `MisionPersonaje.VersionID` (NULL) + `PersonajeCambio` (registro de correcciones: quién, cuándo, campo, antes, después).
2. Versión 1 de cada personaje desde `PersonajePerfil` + `PersonajeFicha`.
3. Dos acciones distintas (principio 4):
   - **Corregir** (por defecto al editar el expediente): cambia la versión actual y anota cada campo en `PersonajeCambio`. No crea versión.
   - **Nueva versión** (botón explícito; también al reimportar una ficha o subir de nivel): congela la actual y crea la siguiente, con una nota («Sube a nivel 6», «Cambio de clase»).
4. `PersonajePerfil` se mantiene como copia de la versión actual para no romper módulos.
5. Al empezar una misión se guarda `VersionID` (y se siguen rellenando los *Snapshot*).
6. Archivos: pestaña «Historial» con las versiones, sus correcciones y comparación entre dos versiones, con la estética y animaciones actuales.

**Aceptación**: corregir una errata no crea versión y queda en el registro; reimportar una ficha conserva la anterior; las misiones viejas siguen mostrando nivel y clase de entonces.
**Reversión**: tablas y columnas nuevas, ignorables; `PersonajePerfil` sigue siendo la fuente de los módulos.

**Estado (2026-12-14): hecha por Cal con ChatGPT Codex; el código está en el servidor (migración 006, historial de imágenes: confirmar que está aplicada). Código traído del servidor a GitHub el 2026-12-14.**

## Fase 7 · Datos de personaje fuera de los JSON

Mover a tablas `Compra`, `PedidoEmporio` y `DescuentoUso` lo que hoy está en `compras.json`, `pedidos.json` y `descuentos.json`, para que compra, cobro y registro vayan en una sola transacción (y desaparezca el riesgo de reembolso doble al deshacer). Importación con verificación de totales; los JSON se dejan como copia de solo lectura.

## Fase 8 · Pendientes de auditorías anteriores

Lo que queda de `informe-web/todo-informe-2026-11-11.md` y de la auditoría del 29-10 (D2/D3, E1, F2, G, H): motor común para las 4 tiendas antiguas, sacar del repo los datos que la web modifica (`regulations.json`, `catalog.json`), páginas de error, peso de imágenes, limpieza de archivos obsoletos y los puntos de seguridad del informe privado. Cada punto es pequeño e independiente.

---

## Dependencias entre fases

```
F0 ─► F1 ─► F2 ─► F3 ─► F4 ─► F5 ─► F6
                     └──────────► F7
F8: independiente (cada punto por separado), después de F0
```
