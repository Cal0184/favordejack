# Guía para asistentes y desarrolladores · Bonfyr.cl («Favor de Jack»)

Portal de una campaña de D&D en PHP 8 + MariaDB, sin framework ni build. En vivo en https://bonfyr.cl (aaPanel + **Nginx**).
Lee primero `docs/ARQUITECTURA.md`; lo hecho con Codex (fases 5 y 6, Memorial, Crónicas V2, Dados V3, Archivos V3, Fichas V4) está en `docs/TRASPASO-CODEX-2026-12-14.md`; para tocar personajes, `docs/IDENTIDAD-PERSONAJES.md`; para la hoja de ruta, `docs/PLAN-IMPLEMENTACION.md`; para la Wikidot (compendio, bestiario y consulta rápida), `docs/WIKIDOT.md`.

## Reglas que no se negocian

1. **No exponer secretos.** `config.local.php`, `admin/data/discord.json`, volcados `.sql` con usuarios y los zips de `respaldos/` nunca van a Git ni a un mensaje. El repositorio puede ser público.
2. **Nada destructivo en producción.** Sin `DROP`, `DELETE` masivo ni renombrar `Personaje.ID`. Cambios de esquema solo aditivos y probados antes en local con un volcado.
3. **Nginx ignora `.htaccess`.** Cualquier archivo o carpeta privada nueva necesita su regla en aaPanel (Sitio → URL rewrite) y comprobarla desde el navegador (debe dar 403/404).
4. **Datos vivos** (lista única: `herramientas/datos-vivos.txt`): los escribe la web y **nunca** van en Git ni en un paquete. Crear los paquetes con `herramientas/empaquetar.sh`. En Git solo hay semillas `*.semilla.json`. `armeria/data/armamento.json` dispara una reimportación si cambia.
5. **Conservar funcionalidades, estética, música y animaciones** (Banca, Crónicas, Tablón…): el dueño las quiere.
6. Mantener el comportamiento existente salvo petición explícita; cambios pequeños y localizados.
7. **Migraciones controladas**: ninguna petición de jugador crea ni altera tablas; los cambios de estructura se ejecutan desde el panel con respaldo previo.
8. **Fusiones de personajes**: nunca sumar saldos automáticamente; diario recuperable entre SQL y JSON; deshacer sin pisar cambios posteriores. Ver `docs/PLAN-IMPLEMENTACION.md` (principios).
9. **Corrección ≠ versión**: corregir un dato no crea versión histórica; una versión nueva es una acción explícita.
10. Cada fase del plan empieza solo con la autorización explícita del dueño. Nada de migraciones ni fusiones en producción sin ella.

## Cómo se trabaja

- **Idioma**: interfaz, comentarios y documentación en español.
- **Entrega**: cada cambio va como PR en GitHub **y** como zip con solo los archivos tocados + `COMO-SUBIR.md` con pasos sencillos (el dueño sube por el administrador de archivos de aaPanel).
- **`main` debe ser igual al servidor.** Comprobarlo con `/admin/verificar.php` (versión + huellas) y `herramientas/comparar-servidor.py`.
- **Conflictos de Git**: revisar cada uno por separado y explicar la resolución en el commit.
- **Pruebas locales**: `herramientas/entorno-local.sh` y `php herramientas/pruebas/humo.php http://127.0.0.1:8080` (ver `docs/PRUEBAS-Y-DESPLIEGUE.md`). Respaldo: `docs/RESPALDO-Y-RESTAURACION.md`.
- **CI**: `quality-security.yml` (`php -l`, JSON, gitleaks) y `humo.yml` (datos vivos fuera de Git + pruebas de humo). Deben pasar.

## Convenciones del código

- Cada módulo: `carpeta/index.php` (página) + `carpeta/api.php` (JSON `{ok, …}` o `{ok:false, error}`).
- Incluir `includes/auth.php`; usuario con `favor_current_user()`; `favor_require_login()` / `favor_require_admin()`; toda escritura con `favor_verify_csrf()` y comprobación de dueño.
- BD con `favor_db()` y **siempre** sentencias preparadas.
- JSON escritos por la web: con bloqueo (`flock`) + archivo temporal + `rename` (ver `includes/tiendas.php`, `tiendas/emporio/lib.php`).
- Movimientos de dinero e inventario: usar `includes/compras.php` (una transacción).
- Personajes (fase 3): permiso **solo** con `favor_personaje_puede_editar()`; todo ID que llegue en una petición pasa por `favor_personaje_resolver()` (sigue `PersonajeAlias`); IDs nuevos con `favor_personaje_nuevo_id()`. Toda **lista** de personajes añade `favor_personaje_sql_vigente($db, 'p')` (oculta las filas fusionadas). Fusiones (fase 4): solo con `includes/fusion.php` desde `admin/fusion.php`; desde la versión 6 del esquema están en solo lectura (protegen las versiones históricas). Ver `includes/personaje.php`. Estado: `includes/estado.php`.
- Esquema (fase 1, hecha): la estructura **solo** se cambia con migraciones numeradas `instalar/migraciones/NNN-nombre.php` (idempotentes y aditivas), aplicadas desde `admin/migraciones.php` o `php instalar/migrar.php`. Las funciones `*_ensure_*` de los módulos ya no hacen nada; no añadir `CREATE/ALTER` en código de petición. Ver `includes/esquema.php`.
- Escapar todo lo que va a `innerHTML` (`esc()` en JS, `h()` en PHP).

## Personajes (lo más delicado)

- `Personaje.ID` es la identidad que usan todas las tablas. Hay IDs `char-…`, `arch-…` y UUID; **no** cambiarlos.
- Un mismo personaje puede tener **dos filas** (Banca y Archivos, «gemelos» por nombre). No crear más duplicados: buscar antes de crear.
- «Muertos», «Personajes Fuera» y «NPC» son filas de `Jugador` que hacen de grupos; el dueño real está en `Personaje.JugadorOriginal`.
- No emparejar personajes por nombre en código nuevo.
