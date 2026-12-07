# Guía para asistentes y desarrolladores · Bonfyr.cl («Favor de Jack»)

Portal de una campaña de D&D en PHP 8 + MariaDB, sin framework ni build. En vivo en https://bonfyr.cl (aaPanel + **Nginx**).
Lee primero `docs/ARQUITECTURA.md`; para tocar personajes, `docs/IDENTIDAD-PERSONAJES.md`; para la hoja de ruta, `docs/PLAN-IMPLEMENTACION.md`.

## Reglas que no se negocian

1. **No exponer secretos.** `config.local.php`, `admin/data/discord.json`, volcados `.sql` con usuarios y los zips de `respaldos/` nunca van a Git ni a un mensaje. El repositorio puede ser público.
2. **Nada destructivo en producción.** Sin `DROP`, `DELETE` masivo ni renombrar `Personaje.ID`. Cambios de esquema solo aditivos y probados antes en local con un volcado.
3. **Nginx ignora `.htaccess`.** Cualquier archivo o carpeta privada nueva necesita su regla en aaPanel (Sitio → URL rewrite) y comprobarla desde el navegador (debe dar 403/404).
4. **Datos vivos que están en Git**: `regulaciones/data/regulations.json`, `tiendas/emporio/data/catalog.json`. **Nunca** incluirlos en un paquete de subida. `armeria/data/armamento.json` dispara una reimportación si cambia.
5. **Conservar las animaciones** (Banca, Crónicas, Tablón…): el dueño las quiere.
6. Mantener el comportamiento existente salvo petición explícita; cambios pequeños y localizados.

## Cómo se trabaja

- **Idioma**: interfaz, comentarios y documentación en español.
- **Entrega**: cada cambio va como PR en GitHub **y** como zip con solo los archivos tocados + `COMO-SUBIR.md` con pasos sencillos (el dueño sube por el administrador de archivos de aaPanel).
- **`main` debe ser igual al servidor.** Antes de empezar, comprobar qué PR están subidos (a 07-12-2026 el servidor tiene además #17, #18, #19, #24 y #21; ver Fase 0 del plan).
- **Pruebas locales**: MariaDB + `php -S localhost:8000` desde la raíz, `config.local.php` copiado de `config.example.php`, volcado importado. Probar como jugador y como admin.
- **CI** (`.github/workflows/quality-security.yml`): `php -l`, JSON válido y gitleaks. Debe pasar.

## Convenciones del código

- Cada módulo: `carpeta/index.php` (página) + `carpeta/api.php` (JSON `{ok, …}` o `{ok:false, error}`).
- Incluir `includes/auth.php`; usuario con `favor_current_user()`; `favor_require_login()` / `favor_require_admin()`; toda escritura con `favor_verify_csrf()` y comprobación de dueño.
- BD con `favor_db()` y **siempre** sentencias preparadas.
- JSON escritos por la web: con bloqueo (`flock`) + archivo temporal + `rename` (ver `includes/tiendas.php`, `tiendas/emporio/lib.php`).
- Movimientos de dinero e inventario: usar `includes/compras.php` (una transacción).
- Estado de personajes: `includes/estado.php` (hasta que exista el servicio único de la fase 3).
- Esquema: hoy cada módulo crea sus tablas con banderas en `FavorMeta`; lo nuevo debe ir como migración numerada (fase 1 del plan).
- Escapar todo lo que va a `innerHTML` (`esc()` en JS, `h()` en PHP).

## Personajes (lo más delicado)

- `Personaje.ID` es la identidad que usan todas las tablas. Hay IDs `char-…`, `arch-…` y UUID; **no** cambiarlos.
- Un mismo personaje puede tener **dos filas** (Banca y Archivos, «gemelos» por nombre). No crear más duplicados: buscar antes de crear.
- «Muertos», «Personajes Fuera» y «NPC» son filas de `Jugador` que hacen de grupos; el dueño real está en `Personaje.JugadorOriginal`.
- No emparejar personajes por nombre en código nuevo.
