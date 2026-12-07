# Plan de implementación por fases

> Cada fase es **independiente, comprobable y reversible**: se puede subir sola, tiene una prueba de aceptación y una forma de volver atrás.
> Reglas comunes: probar primero en una copia local con un volcado reciente; antes de subir, «Exportar todo» + copia de BD en aaPanel; solo cambios aditivos; cada fase = un PR + un zip con `COMO-SUBIR.md`.

## Calendario propuesto para los dos días

| Día | Mañana | Tarde |
|---|---|---|
| 1 | Fase 0 (poner al día GitHub y entorno de pruebas) | Fase 1 (versión de esquema) + Fase 2 (diagnóstico de identidad) |
| 2 | Fase 3 (servicio único de personaje) | Fase 4 (fusión de gemelos: ensayo local y, si pasa, producción par a par) |

Las fases 5 a 8 quedan preparadas para después: dependen de que 3 y 4 estén asentadas en producción.

---

## Fase 0 · Punto de partida fiable (sin cambios funcionales)

**Objetivo**: que GitHub sea igual al servidor y poder probar sin tocar producción.

1. PR que lleve a `main` lo que ya está en vivo: PR #24 (incluye #17, #18 y #19) y PR #21. Los 4 conflictos de `merge-tree` son falsos (commits duplicados): se resuelven tomando el lado de la rama.
2. Comparar el servidor con ese `main` (descargar el sitio desde aaPanel y `diff`) para detectar cambios hechos a mano.
3. Comprobar en producción, con phpMyAdmin y solo lectura: qué claves foráneas existen (`information_schema.KEY_COLUMN_USAGE`), versión de MariaDB, filas por tabla.
4. Entorno local: MariaDB + `php -S` con un volcado reciente (las contraseñas de prueba se cambian en local).
5. Script de humo `herramientas/humo.php` (solo lectura): abre cada página y API pública y comprueba código 200 y JSON válido.

**Aceptación**: `main` = servidor; el script de humo pasa en local.
**Reversión**: no cambia nada en producción.

## Fase 1 · Versión de esquema (cierra C2)

**Objetivo**: dejar de crear/alterar tablas en cada petición y tener migraciones numeradas.

1. `includes/esquema.php` con `favor_esquema_al_dia($db)`: lee `FavorMeta.schema_version`; si es menor que la del código, ejecuta las migraciones pendientes con `GET_LOCK` y la actualiza.
2. `instalar/migraciones/001-base.php`: reúne, sin cambiarlas, todas las funciones `*_ensure_schema` actuales (son idempotentes).
3. Las funciones viejas pasan a comprobar primero `schema_version` (una consulta cacheada) en lugar de `CREATE/SHOW COLUMNS`.

**Aceptación**: el script de humo pasa; el registro de consultas muestra 0 `CREATE`/`SHOW COLUMNS` en una visita normal.
**Reversión**: subir los archivos anteriores; las tablas no cambian.

## Fase 2 · Diagnóstico de identidad (solo lectura)

**Objetivo**: saber exactamente qué personajes están duplicados antes de tocar nada.

1. `admin/identidad.php` (solo admin): lista los pares sospechosos (mismo nombre normalizado, nombre completo parecido) con, por cada fila, dueño, grupo, estado, saldo, nº de movimientos, objetos, relaciones, misiones, ficha, y referencias en los JSON (compras, pedidos, descuentos, crónicas).
2. Propone el ID que sobrevive (el que tiene más referencias) y avisa de los conflictos (saldo en ambas filas, misma relación por los dos lados…).
3. El DM marca cada par como «Es el mismo» / «Son distintos». Se guarda en una tabla nueva `PersonajeFusionPropuesta` (aditiva).
4. Informe exportable (CSV).

**Aceptación**: los 36 pares conocidos aparecen; ninguna escritura salvo la propuesta.
**Reversión**: borrar la página; la tabla nueva no la usa nadie más.

## Fase 3 · Servicio único de personaje (sin cambiar datos)

**Objetivo**: que todos los módulos lean y comprueben permisos por un solo camino.

1. `includes/personaje.php` (ver IDENTIDAD-PERSONAJES.md §3) + tabla `PersonajeAlias` vacía.
2. Sustituir, módulo a módulo, las 4 comprobaciones de permiso y las búsquedas de personaje por el servicio. Orden: Inventario → Relaciones → Tiendas → Archivos → Banca.
3. El ID de un personaje nuevo lo genera el servidor (la Banca deja de inventarlo).
4. «Importar ficha» y Archivos crean personajes con las mismas reglas que la Banca (límite de 5, tipo, estado).

**Aceptación**: el script de humo da los mismos resultados que antes; pruebas manuales: jugador edita lo suyo y no lo ajeno, admin todo.
**Reversión**: subir los archivos anteriores (no hay cambios de datos).

## Fase 4 · Fusión de gemelos (cambio de datos, reversible)

**Requisitos**: fases 0–3 en producción; respaldo hecho; ensayo completo en local con el volcado del mismo día.

1. Tabla `PersonajeFusion` (ID, Origen, Destino, Fecha, Autor, `Antes` JSON con todas las filas y fragmentos JSON tocados, `Deshecha`).
2. Columna `Personaje.FusionadoEn` (NULL por defecto).
3. Botón «Fusionar» en `admin/identidad.php`, solo para pares confirmados. En **una transacción**:
   - copia `PersonajePerfil`/`PersonajeFicha` al destino si no tiene; si ambos tienen, conserva el del destino y guarda el otro como versión (cuando exista la fase 6) o en `Antes`;
   - suma saldos solo si ambos tienen (avisando) y registra un `Movimiento` de tipo `correction` con motivo «Fusión»;
   - reapunta `Movimiento`, `InventarioItem`, `PersonajeRelacion` (cuidando el par único A<B), `MisionPersonaje`, `MisionPago`, `GremioOferta`, `GremioRegistro`;
   - reapunta los JSON (con su bloqueo) **después** del commit, registrándolo en `PersonajeFusion`;
   - inserta `PersonajeAlias(origen → destino)` y marca `Personaje.FusionadoEn` en el origen (no se borra).
4. Botón «Deshacer» que restaura desde `Antes`.

**Aceptación**: tras fusionar, el personaje aparece una vez en Banca, Archivos, Inventario, Relaciones, Tablón y Crónicas; el enlace viejo `hoja.php?id=<origen>` abre el destino; «Deshacer» deja todo como estaba (comparar volcados antes/después en local).
**Reversión**: «Deshacer» por par, o restaurar el respaldo del día.

## Fase 5 · Estado y dueño separados

1. Columnas `Personaje.Estado` y `Personaje.Tipo`, rellenadas desde la lógica actual de `estado.php`.
2. Banca y Relaciones muestran «Muertos», «Personajes Fuera» y «NPC» como filtros por `Estado`/`Tipo`.
3. Doble escritura durante una versión: se sigue moviendo al grupo viejo y escribiendo `PersonajePerfil.Estado`.
4. Cuando todo funcione, se deja de mover `Personaje.Jugador` (los grupos quedan como filas inactivas, no se borran).

**Aceptación**: cambiar el estado en Archivos o en Banca da el mismo resultado en todas las secciones; el dueño real no cambia.
**Reversión**: mientras dure la doble escritura, subir los archivos anteriores.

## Fase 6 · Versiones históricas

1. Tabla `PersonajeVersion` + `Personaje.VersionActual` + `MisionPersonaje.VersionID` (NULL).
2. Migración: versión 1 de cada personaje desde `PersonajePerfil` + `PersonajeFicha`.
3. Importar ficha, editar expediente y subir de nivel crean una versión nueva; `PersonajePerfil` se mantiene como copia de la actual.
4. Al empezar una misión se guarda `VersionID` (y se siguen rellenando los *Snapshot*).
5. Archivos: pestaña «Historial» con las versiones y comparación entre dos.

**Aceptación**: reimportar una ficha conserva la anterior en el historial; las misiones viejas siguen mostrando nivel y clase de entonces.
**Reversión**: tablas y columnas nuevas, ignorables; `PersonajePerfil` sigue siendo la fuente de los módulos.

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
