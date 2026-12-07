# Fase 0 · Punto de partida fiable (07-12-2026)

> Autorizada por Cal el 07-12-2026, exclusivamente la Fase 0. **No se ejecutó ninguna migración ni fusión, y no se tocó producción** (solo lecturas GET anónimas desde el navegador).
> Todo está en la rama `claude/project-thread-u2b15d` (PR #25). Cada commit es independiente y se puede revertir solo.

## 1. Resumen

| Objetivo | Estado |
|---|---|
| 1. Sincronizar el repositorio con el servidor | ✓ PR #24 (con #17, #18, #19) y #21 unidos; al fusionar el PR #25, `main` = servidor |
| 2. Cambios en producción que no están en GitHub | ✓ estáticos (79/80 iguales); ✱ PHP pendiente de que Cal suba `verificar.php` y mande las huellas |
| 3. Proteger los datos vivos | ✓ fuera de Git + lista única + empaquetador que los excluye + comprobación en CI |
| 4. Entorno de pruebas | ✓ `herramientas/entorno-local.sh` con datos inventados (o un volcado) |
| 5. Pruebas básicas de funcionamiento | ✓ `herramientas/pruebas/humo.php` (local 54, producción solo lectura) y GitHub Actions |
| 6. Procedimiento de respaldo y restauración | ✓ `docs/RESPALDO-Y-RESTAURACION.md` |
| 7. Documentación técnica | ✓ plan con las 8 correcciones, CLAUDE.md, arquitectura, base de datos, pruebas y despliegue |

## 2. Cambios (por commit)

1. **Unir PR #24 (con #17, #18, #19)**. `git merge-tree` dio 4 conflictos; se revisaron **uno a uno** (`archivosdelgremio/api.php` ×2, `archivosdelgremio/app.js`, `archivosdelgremio/index.php`, `tablon/api.php`): en los cuatro el lado de `main` estaba vacío (commits duplicados con otro hash) y la rama solo añadía la biblioteca. Cada archivo resuelto es **idéntico** al de la rama del PR #24, y el árbol completo = PR #24 + los commits de mantenimiento de `main` + la documentación.
2. **Unir PR #21** (editor de Patch Notes): sin conflictos; los 7 archivos idénticos a la rama.
3. **Datos vivos y verificación**:
   - `regulaciones/data/regulations.json`, `tiendas/emporio/data/catalog.json` (stock) y `huellas.json` (caché) salen de Git → copias `*.semilla.json`. `favor_dato_vivo()` crea el archivo vivo desde la semilla **solo si no existe** (en el servidor existen: no cambia nada).
   - `herramientas/datos-vivos.txt`, `comprobar-datos-vivos.sh` (CI), `empaquetar.sh` (zip sin datos vivos, sin borrar nada, con `version.txt`).
   - `admin/verificar.php` (admin, solo lectura): huellas de los archivos + resumen de la base (claves foráneas, filas, banderas). `herramientas/comparar-servidor.py` compara esas huellas con un commit.
4. **Entorno de pruebas y humo**: `entorno-local.sh`, `pruebas/datos-prueba.sql`, `pruebas/crear-usuarios.php` (se niega a usar una base que no sea de pruebas), `pruebas/humo.php`, `.github/workflows/humo.yml`.
5. **Documentación**: principios obligatorios en el plan (las 8 correcciones), Fase 1 rehecha como «migraciones controladas desde el panel», Fase 4 con saldo elegido por el admin + diario SQL/JSON + deshacer sin pisar, Fase 6 con «corregir» ≠ «nueva versión»; `RESPALDO-Y-RESTAURACION.md`, `PRUEBAS-Y-DESPLIEGUE.md`, `CLAUDE.md` actualizado.
6. **CI**: ajuste del flujo de humo (avisos de arranque del PHP del runner).

## 3. Pruebas realizadas

| Prueba | Resultado |
|---|---|
| `php -l` a todos los `.php` tras unir las ramas | Sin errores |
| Árbol resultante vs ramas #24 y #21 (archivo por archivo) | Idéntico salvo `main` + docs + Fase 0 |
| Archivos estáticos (80 `.js`/`.css`/`.svg`) del servidor vs Git, por SHA-256 desde el navegador | 79 iguales; `archivosdelgremio/ficha.css` en el servidor es la versión del 13-10 (cabecera fija), Git tiene la del 27-10 |
| Humo local (54 comprobaciones: páginas, APIs, jugadora, DM, inventario crear/borrar, permisos, CSRF) | 54/54 |
| Humo en GitHub Actions (MariaDB 11.8, PHP 8.4) | 54/54 (ver el PR) |
| Producción, solo lectura y sin sesión: 20 páginas, 3 APIs, 5 páginas de admin, 19 rutas privadas | 47/47 (las privadas dan 403/404) |
| `empaquetar.sh` en seco | Solo los archivos cambiados; datos vivos y docs excluidos; nunca lista datos vivos para borrar |
| `comprobar-datos-vivos.sh` | Ningún dato vivo en Git |
| `verificar.php` + `comparar-servidor.py` en local | 575 iguales, detecta el único archivo cambiado |

No se pudo ejecutar: las pruebas que escriben (inventario, sesión) contra producción, a propósito; la comparación de los `.php` del servidor (necesita el paso de Cal).

## 4. Problemas pendientes

| # | Pendiente | Quién |
|---|---|---|
| 1 | Subir `subir-al-servidor/fase0-verificar/` (2 archivos nuevos) y mandar las huellas → comparar todos los `.php` y ver las claves foráneas reales | Cal, luego Claude |
| 2 | Fusionar el PR #25 en `main` y cerrar los PR #17, #21 y #24 (quedan incluidos) | Cal |
| 3 | `archivosdelgremio/ficha.css` antiguo en el servidor (la cabecera de Hoja/Importar ficha se queda fija al bajar). Se corrige subiendo el de Git cuando Cal quiera | Cal (decisión) |
| 4 | Repositorio público con la wiki del DM; Banca legible sin sesión | Cal (decisión) |
| 5 | Webhook de Discord: confirmar rotación (to-do del 11-11) | Cal |
| 6 | Paquete con los cambios de código de la Fase 0 (`favor_dato_vivo`, semillas) **después** de comparar los `.php` | Claude |

## 5. Archivos

**Nuevos**: `admin/verificar.php`, `herramientas/datos-vivos.txt`, `herramientas/comprobar-datos-vivos.sh`, `herramientas/empaquetar.sh`, `herramientas/comparar-servidor.py`, `herramientas/entorno-local.sh`, `herramientas/pruebas/{datos-prueba.sql,crear-usuarios.php,humo.php}`, `.github/workflows/humo.yml`, `regulaciones/data/regulations.semilla.json`, `tiendas/emporio/data/catalog.semilla.json`, `docs/{FASE-0,RESPALDO-Y-RESTAURACION,PRUEBAS-Y-DESPLIEGUE}.md`.
**Modificados (código)**: `includes/paths.php` (+`favor_dato_vivo`), `regulaciones/lib.php` y `tiendas/emporio/lib.php` (+1 línea cada uno), `.gitignore`.
**Fuera de Git (siguen en el servidor, intactos)**: `regulaciones/data/regulations.json`, `tiendas/emporio/data/catalog.json`, `tiendas/emporio/data/huellas.json`.
**Documentación**: `CLAUDE.md`, `docs/*`.
**Traídos de los PR #17/#18/#19/#24/#21**: los de esos PR (ya están en el servidor).
