# Fase 1 · Migraciones controladas (2026-12-07)

Autorizada por el dueño el 2026-12-07. Hecha en GitHub, probada en local y **subida al servidor el 2026-12-07** (16:23 hora de Chile); el dueño aplicó la 001 desde el panel.

## 1. Resumen

Antes, las visitas creaban o alteraban tablas (punto C2): una pasada de las pruebas de humo ejecutaba **68** sentencias de estructura (`CREATE`, `ALTER`, `SHOW COLUMNS`). Ahora son **0**. La estructura solo cambia cuando el admin lo decide, con respaldo previo, una migración a la vez y con registro.

## 2. Cambios

| Qué | Dónde |
|---|---|
| Motor de migraciones: versión (`FavorMeta.schema_version`), pendientes, `favor_migrar()` con `GET_LOCK`, registro en la tabla nueva `FavorMigracion`, ayudas `favor_mig_*` para migraciones idempotentes | `includes/esquema.php` (nuevo) |
| Migración 001: todo lo que hacían las funciones `*_ensure_*`, sin cambios en las definiciones; las cargas de datos de una vez conservan sus banderas | `instalar/migraciones/001-esquema-inicial.php` (nuevo) |
| Página del DM: estado, pendientes, botón que exige un «Exportar todo» de menos de 1 h, resultado y registro | `admin/migraciones.php` (nuevo) |
| Terminal: `php instalar/migrar.php estado` / `aplicar` | `instalar/migrar.php` (nuevo) |
| Las 14 funciones/puntos que creaban tablas quedan vacíos (se conservan para no tocar a quien los llama); Armería conserva la reimportación de `armamento.json` | `includes/{migrations,tablon,recompensas,biblioteca,estado,ficha-import,gremio,armeria,clave,auth}.php`, `archivosdelgremio/{auth,api,relaciones}.php`, `rolldice/guardadas.php` |
| Aviso «Hay N migraciones pendientes» y enlace «Migraciones» | `admin/index.php` |
| Restaurar un paquete migra al terminar | `admin/respaldo.php` |
| El instalador migra después de restaurar | `instalar/index.php` |
| Entorno local: migra; `SIN_MIGRAR=1`; volcados de phpMyAdmin con `USE` ya no se cargan en otra base; cuentas de prueba con un volcado real | `herramientas/entorno-local.sh`, `herramientas/pruebas/crear-usuarios.php` |
| Pruebas | `herramientas/pruebas/migraciones.sh` (nuevo), `humo.php` (+3), `.github/workflows/humo.yml` |

## 3. Pruebas

| Prueba | Resultado |
|---|---|
| `humo.php` local (datos inventados, migrada) | 57/57 |
| `migraciones.sh`: consultas de una pasada completa de humo | 247 consultas, 0 de estructura (antes: 68) |
| `migraciones.sh`: repetir la 001 | «no se cambió nada», estructura idéntica (huella MD5 de columnas e índices) |
| `migraciones.sh`: base sin `schema_version` | sigue funcionando (humo correcto), aparece la 001 pendiente, vuelve a la versión 1 |
| Volcado real del 12-10 (sin tablas de Armería, Gremio, login…) | sin migrar: fallan Armería, Archivos y el inicio de sesión (esperado); tras migrar: 49/54 (las 5 restantes usan IDs de los datos inventados); repetir: sin cambios |
| Panel (navegador): aviso de pendiente → botón desactivado sin respaldo → «Exportar todo» → aplicar → «Listo, versión 1» → aviso desaparece | correcto |
| Producción, solo lectura: `/instalar/…` | 403 (Nginx ya la bloquea; no hace falta regla nueva) |

## 4. Al subirlo al servidor

La base de producción ya tiene toda la estructura de la 001 (comprobado con las huellas del 2026-12-07: todas las tablas y banderas). Subir el código no cambia la base. Después, en Panel del DM → Migraciones, aparece la 001 pendiente: al aplicarla (tras «Exportar todo») solo escribe `schema_version = 1` y una fila en `FavorMigracion`.

**Vuelta atrás**: subir los archivos anteriores. La tabla `FavorMigracion` y la clave `schema_version` pueden quedarse (nadie más las lee).

## 5. Pendiente

- ~~Subir el paquete y aplicar la 001 en producción~~ Hecho el 2026-12-07. Confirmar `schema_version = 1` con las huellas de `admin/verificar.php`.
- `includes/integridad.php` («Añadir la protección» en Respaldo) sigue añadiendo claves foráneas desde su botón; es una acción del admin, no de los jugadores. Pasará a migración cuando se añadan las 4 claves que faltan (antes de la fase 4).
