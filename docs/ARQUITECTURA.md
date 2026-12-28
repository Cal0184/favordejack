# Arquitectura de Bonfyr.cl («Favor de Jack»)

> Estado descrito: código en vivo en https://bonfyr.cl a 07-12-2026.
> Escrito para cualquier persona o asistente que continúe el proyecto.
> Ver también: [BASE-DE-DATOS.md](BASE-DE-DATOS.md) · [IDENTIDAD-PERSONAJES.md](IDENTIDAD-PERSONAJES.md) · [PLAN-IMPLEMENTACION.md](PLAN-IMPLEMENTACION.md) · [../CLAUDE.md](../CLAUDE.md)

## 1. Qué es

Portal web de una campaña de Dungeons & Dragons: banca de monedas de los personajes, expedientes (fichas), inventario, tiendas, tablón de misiones, relaciones entre personajes, reglamento, línea temporal y mapa de Waterdeep. Lo usan unos 15 jugadores y un DM (admin).

## 2. Tecnologías

| Capa | Qué se usa |
|---|---|
| Servidor | Ubuntu ARM64 con aaPanel, **Nginx** (sin Apache: los `.htaccess` del repo **no se aplican**), PHP 8.4, MariaDB 11.8 |
| Backend | PHP plano, sin framework ni Composer. Cada carpeta es una página (`index.php`) y casi siempre una API (`api.php`) que responde JSON |
| Base de datos | MySQL/MariaDB vía `mysqli` con sentencias preparadas. Sin ORM. Migraciones numeradas en `instalar/migraciones/` (fase 1); las visitas nunca crean ni alteran tablas |
| Datos en archivos | Varios `.json` escritos por la web con `flock` + archivo temporal + `rename` (tiendas, Emporio, descuentos, crónicas, reglamento) |
| Frontend | HTML generado por PHP + JavaScript sin framework (vanilla) + CSS propio por módulo. Sin build (no hay npm/webpack) |
| Imágenes | WebP generado con GD al subir; miniaturas en `media/mini/` |
| Integraciones | Discord (webhook para avisos), Roll20 (**solo enlaces** a la campaña, sin API) |
| CI | `.github/workflows/quality-security.yml`: `php -l` a todos los `.php`, valida todos los `.json` y escaneo de secretos con gitleaks |
| Despliegue | **Manual**: se sube un `.zip` por el administrador de archivos de aaPanel. No hay despliegue desde Git |

## 3. Estructura de carpetas

```
/                     Hub (index.php), login.php, logout.php, cuenta.php, perfil.php, olvide-clave.php
includes/             Librería común (ver §5)
admin/                Panel del DM (index.php), respaldo.php (exportar/restaurar), verificar.php (solo lectura), imagenes.php (herramienta única de la fase 2)
herramientas/         Solo desarrollo: datos-vivos.txt, empaquetar.sh, comparar-servidor.py, entorno-local.sh, pruebas/ (no se suben, salvo datos-vivos.txt)
docs/                 Esta documentación
bancadigital/         Banca Digital: app.php (página, ~2800 líneas con CSS/JS dentro), api.php
archivosdelgremio/    Archivos del Gremio: expedientes, misiones (biblioteca), relaciones.php, hoja.php, importar-ficha.php
inventario/           Inventario por personaje: index.php, api.php, assets/
tablon/               Tablón de misiones (y «Caza de cabezas»)
tiendas/              5 tiendas antiguas + Emporio de Ecix's (emporio/) + Tienda del Gremio (gremio/) + Caza de Pieles (cazadepieles/) + El Bazar de Scrachy (bazar/); comprar.php, descuentos.php
armeria/              Armas y Armaduras (compendio, admin) + data/armamento.json + img/armas/
regulaciones/         Reglamento (data/regulations.json) + Patch Notes
cronicas/             Línea temporal (data/cronicas.json, media/cronicas/)
mapa/                 Mapa de Waterdeep + tiendas.json (registro de tiendas para el mapa)
rolldice/             Dados (tiradas guardadas, aviso de críticos a Discord)
timetoplay/           Wiki privada del DM (solo admin)
instalar/             Instalador web + esquema.sql (instalación nueva)
media/                Imágenes de personajes, iconos, perfiles, miniaturas (subidas: fuera de Git)
respaldos/            Paquetes de exportación (fuera de Git)
```

## 4. Módulos y responsabilidades

| Módulo | Ruta | Responsabilidad | Guarda en | Permisos |
|---|---|---|---|---|
| Hub | `index.php` | Portada con tarjetas a cada módulo y enlace a Roll20 | — | Público |
| Autenticación | `includes/auth.php`, `login.php`, `cuenta.php`, `olvide-clave.php`, `includes/clave.php` | Una sesión para toda la web, PBKDF2-SHA256, bloqueo por intentos (`LoginIntento`), CSRF, solicitud de contraseña temporal (`ClaveSolicitud`) | `Usuario`, `LoginIntento`, `ClaveSolicitud` | — |
| Banca Digital | `bancadigital/` | Monedas por personaje, movimientos, transferencias, orden y grupos (Muertos / Personajes Fuera / NPC) | `Jugador`, `Personaje`, `Movimiento` | Lectura pública; escribir: dueño o admin |
| Archivos del Gremio | `archivosdelgremio/` | Expedientes (perfil, estado, retrato), importar ficha PDF, hoja, registro/biblioteca de misiones | `Personaje`, `PersonajePerfil`, `PersonajeFicha`, `Mision`, `MisionPersonaje`, `MisionBorrador`, `MisionLibro`, PDFs en `fichas/` | Lectura pública; escribir: admin (importar: dueño o admin) |
| Relaciones | `archivosdelgremio/relaciones.php` | Vínculos A⇄B entre personajes | `PersonajeRelacion` | Escribir: dueño del personaje o admin |
| Inventario | `inventario/` | Objetos por personaje | `InventarioItem` | Lectura pública; escribir: dueño o admin |
| Tiendas antiguas | `tiendas/<tienda>/`, `tiendas/comprar.php`, `includes/tiendas.php` | Catálogo fijo y compra → cobra en Banca + objeto en Inventario | `productos.json` (lectura), `tiendas/compras.json`, `tiendas/descuentos.json` + BD | Comprar: dueño o admin |
| Emporio | `tiendas/emporio/` | Cartas con stock, pedidos, duplicados de imagen | `data/catalog.json` (stock), `data/pedidos.json`, `huellas*.json` + BD | Comprar: dueño o admin; gestionar: admin |
| Tienda del Gremio | `tiendas/gremio/`, `includes/gremio.php` | Comprar del almacén y vender al gremio | `GremioAlmacen`, `GremioTarifa`, `GremioOferta`, `GremioRegistro` | Dueño o admin |
| Caza de Pieles | `tiendas/cazadepieles/`, `includes/caza.php` | Mostrador (motor común), carteles de caza que crean misiones del Tablón, compra de pieles tasadas por el DM, trofeos | `data/carteles.json`, `data/encargos.json` (semilla `carteles.semilla.json`) + `Mision`, `MisionPersonaje`, `MisionPago`, `InventarioItem`, Banca | Aceptar/unirse/ofrecer: dueño o admin; terminar, tasar y editar carteles: admin |
| El Bazar de Scrachy | `tiendas/bazar/` (página + `api.php`), `includes/bazar.php`, nombre en `includes/bazar-nombre.php` | Equipo de aventura de 5e 2014: lista de expedición por personaje, paquetes que entregan su contenido, recibo. Compra todo o nada con token (sin cobro doble), candado por cuenta y total esperado (409 si el precio cambió) | `productos.json` (lectura; se genera con `herramientas/bazar/catalogo.py` desde `herramientas/bazar/fuente.json`, ver `docs/BAZAR-CATALOGO.md`), `tiendas/compras.json` + Banca e `InventarioItem` | Comprar: dueño o admin; anular: admin (panel) |
| Descuentos del DM | `includes/descuentos.php`, `tiendas/descuentos.php` | Un descuento por personaje y tienda | `tiendas/descuentos.json` | Admin |
| Tablón de misiones | `tablon/`, `includes/tablon.php`, `includes/recompensas.php` | Misiones (borrador → tablón → en curso → completada), pago automático de recompensas | `Mision`, `MisionPersonaje`, `MisionPago` | Ver: público; gestionar: admin |
| Armas y Armaduras | `armeria/`, `includes/armeria.php` | Compendio de armas con atributo de ataque | `Arma*` (8 tablas), importa `data/armamento.json` | Ver: público; editar: admin |
| Regulaciones | `regulaciones/` | Reglamento en forma de libro y Patch Notes editables | `data/regulations.json` | Editar: admin |
| Línea temporal | `cronicas/` | Eventos, líneas, música e imágenes | `data/cronicas.json`, `media/cronicas/` | Editar: admin |
| Mapa | `mapa/` | Mapa de Waterdeep con sellos de tiendas | `mapa/tiendas.json` | Público |
| Dados | `rolldice/` | Tiradas, tiradas guardadas por cuenta, aviso de críticos | `TiradaGuardada` | Guardar: con sesión |
| Panel del DM | `admin/index.php` | Pedidos y compras, deshacer, oro en lote, pago de misiones, estados, Discord | BD + JSON | Admin |
| Respaldo | `admin/respaldo.php`, `includes/respaldo.php` | Exportar/restaurar todo (SQL + datos), comprobar integridad, añadir claves foráneas | `respaldos/` | Admin |
| Verificar versión | `admin/verificar.php` | Solo lectura: huellas de archivos (comparar con GitHub), claves foráneas, filas por tabla, banderas | — | Admin |
| Roll20 | enlaces en `index.php` y `mapa/index.php` | Abrir la campaña | — | — |

**No existe** pantalla de administración de usuarios: las cuentas se crean y desactivan en phpMyAdmin.

## 5. Librería común (`includes/`)

| Archivo | Qué ofrece |
|---|---|
| `paths.php` | `favor_base_path()`: la web funciona en raíz o subcarpeta |
| `config.php` | Lee `config.local.php` (fuera de Git) |
| `auth.php` | Sesión, `favor_db()`, `favor_current_user()` (relee la cuenta en cada POST), `favor_require_login/admin()`, CSRF, login |
| `site.php` | Barra común (menú, iconos, contexto de página) |
| `assets.php` | Validación de rutas de imagen, versionado de assets |
| `personaje.php` | Servicio único (fase 3): `favor_personaje_resolver()` (alias), `favor_personaje_obtener()`, `favor_personaje_puede_editar()` (la única regla de permiso), `favor_personaje_nuevo_id()` |
| `identidad.php` | Diagnóstico de pares duplicados (fase 2, solo lectura) |
| `fusion.php` | Fusión de gemelos (fase 4): vista previa, fusionar en una transacción + JSON con diario, reanudar y deshacer sin pisar cambios. La usa `admin/fusion.php` |
| `esquema.php` | Migraciones: versión del esquema (`FavorMeta.schema_version`), pendientes, `favor_migrar()` con bloqueo y registro en `FavorMigracion` |
| `migrations.php` | `favor_ensure_schema()`: vacía desde la fase 1 (se conserva por compatibilidad) |
| `estado.php` | Estado unificado del personaje y detección de «gemelos» por nombre (ver IDENTIDAD) |
| `integridad.php` | Informe de huérfanos y botón para añadir 4 claves foráneas |
| `compras.php` | Cobro en Banca + alta en Inventario en una transacción; ajustes de oro del DM |
| `tiendas.php`, `descuentos.php`, `gremio.php` | Motor de tiendas, descuentos y Gremio |
| `tablon.php`, `recompensas.php`, `biblioteca.php` | Misiones, pagos, estanterías de la biblioteca |
| `ficha-pdf.php`, `ficha-import.php` | Lector propio de formularios PDF e importación de fichas |
| `respaldo.php`, `imagenes.php`, `discord.php`, `emojis.php`, `auth-widget.php` | Respaldo, miniaturas, webhook, emojis, botón de cuenta |

## 6. Conexiones entre módulos

```
                 ┌────────────── Usuario ──► Jugador ◄── (grupos falsos: NPC, Muertos, Personajes Fuera)
                 │                              │
 Autenticación ──┘                              ▼
                                         Personaje (ID = identidad)  ◄──────────────┐
    ┌──────────────┬──────────────┬─────────┼──────────────┬───────────────┐       │
    ▼              ▼              ▼         ▼              ▼               ▼       │
 Movimiento   PersonajePerfil  PersonajeFicha InventarioItem PersonajeRelacion MisionPersonaje/MisionPago
  (Banca)      (Archivos)      (PDF import)  (Inventario)   (Relaciones)     (Tablón/Biblioteca)
    ▲                                            ▲
    └──── compras.php ◄── Tiendas, Emporio, Gremio (cobran y entregan en una transacción)
                          + JSON: compras.json, pedidos.json, descuentos.json (guardan ID y NOMBRE copiado)
 Crónicas (cronicas.json) ── referencia Personaje.ID o un nombre libre
 estado.php ── lee Personaje + Jugador + PersonajePerfil y sincroniza estado Banca⇄Archivos
```

Puntos clave:

- `Personaje.ID` ya es la clave que usan **todas** las tablas. El problema no es la falta de una clave común, sino que **un mismo personaje real puede tener dos filas** (ver IDENTIDAD-PERSONAJES.md).
- Banca y Archivos escriben ambos en `Personaje`; `estado.php` los mantiene coherentes con heurísticas de nombre.
- Las tiendas mezclan BD (transacción) y JSON (sin transacción); la coherencia se logra con deshacer manual.

## 7. Flujo de una petición típica

1. `index.php` o `api.php` del módulo hace `require` de `includes/auth.php` (y otros).
2. `favor_current_user()` lee la sesión y, en POST, relee la cuenta en la BD; la sesión se libera enseguida (`favor_session_close()`).
3. Las funciones `*_ensure_schema()` que aún se llaman no hacen nada desde la fase 1: la estructura la ponen las migraciones.
4. Escrituras: comprobar CSRF (`favor_verify_csrf`) → comprobar dueño/admin → sentencias preparadas.
5. Respuesta JSON `{ok:true,…}` o `{ok:false,error}`.

## 8. Despliegue y entornos

- **Servidor en vivo**: copia manual de zips. Contiene `main` + PR #17, #18, #19, #24 y #21; desde la Fase 0 (07-12-2026) la rama de la Fase 0 los une y, al fusionarla, `main` = servidor. Comprobado: 79 de 80 archivos estáticos idénticos (el 80.º, `archivosdelgremio/ficha.css`, es una versión antigua en el servidor). Los `.php` se comparan con `admin/verificar.php` + `herramientas/comparar-servidor.py`.
- **Reglas Nginx** (aaPanel → Sitio → URL rewrite): bloquean `.json`, `.md`, `.txt`, `respaldos/`, `fichas/`, `data/`… Comprobado 07-12-2026: `tiendas/compras.json`, `cronicas/data/cronicas.json` y `inventario/CHECKSUMS-SHA256.txt` dan 4xx. Toda carpeta privada nueva necesita su regla Nginx.
- **Entorno de pruebas y humo**: `herramientas/entorno-local.sh` + `herramientas/pruebas/humo.php`, también en GitHub Actions (ver PRUEBAS-Y-DESPLIEGUE.md).
- **Respaldos**: aaPanel (BD diaria) + «Exportar todo» en `admin/respaldo.php` (ver RESPALDO-Y-RESTAURACION.md).
- **Despliegue**: zip creado con `herramientas/empaquetar.sh` (solo lo cambiado, nunca datos vivos de `herramientas/datos-vivos.txt`).
