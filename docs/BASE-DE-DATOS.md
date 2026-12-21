# Base de datos y almacenamiento

> Estado: 07-12-2026. Motor: MariaDB 11.8, InnoDB, `utf8mb4_unicode_ci`.
> El esquema de una instalación nueva está en `instalar/esquema.sql`, pero **la fuente real es el código**: muchas tablas y columnas se crean en tiempo de ejecución (ver §4).

## 1. Tablas por dominio

### Identidad y cuentas
| Tabla | Clave | Columnas relevantes | Notas |
|---|---|---|---|
| `Usuario` | `ID` int | `Username` (único), `PasswordHash`, `Salt`, `PasswordIterations`, `Jugador` → `Jugador.ID`, `Rol` (player/admin), `Activo`, `PasswordHint` | Una cuenta por jugador. Sin pantalla de alta |
| `Jugador` | `ID` varchar(5) (`J001`, `CPINT`…) | `Nombre`, `Handle`, `Emoji`, `IconBg`, `IconUrl`, `Orden`, `Activo` | **También guarda tres grupos que no son jugadores**: «NPC», «Muertos», «Personajes Fuera» |
| `LoginIntento` | `Clave` | `Fallos`, `BloqueadoHasta` | Freno a la fuerza bruta |
| `ClaveSolicitud` | `ID` | `Usuario`, `Estado` | «Olvidé mi contraseña» → el DM da una temporal |

### Personaje (núcleo)
| Tabla | Clave | Columnas relevantes | Quién escribe |
|---|---|---|---|
| `Personaje` | `ID` varchar(100) | `Jugador` (dueño **o grupo**), `JugadorOriginal` (dueño real cuando está en un grupo; columna añadida en ejecución), `Nombre`, `Platino/Oro/Plata/Cobre` (saldo), `Descripcion`, `Notas`, `IconUrl`, `PortraitUrl`, `Orden`, `Activo` | Banca, Archivos, importar ficha, estado.php, compras |
| `PersonajePerfil` | `ID` → `Personaje.ID` (1:1) | `NombreCompleto`, `Raza`, `Clase`, `Nivel`, 6 atributos, `Dotes`, `NivelAmenaza`, `Estado`, `Categoria` (Personaje/NPC; columna añadida en ejecución), `Biografia` | Archivos, importar ficha, estado.php |
| `PersonajeFicha` | `PersonajeID` (1:1) | `Datos` (JSON: nombre, perfil, hoja, objetos), `Archivo` (PDF) | Importar ficha. **Se sobrescribe** en cada importación |
| `PersonajeRelacion` | `ID` | `PersonajeA` < `PersonajeB` (único), `Tipo`, `Vinculo`, `Nota` | Relaciones |

### Economía
| Tabla | Columnas relevantes | Notas |
|---|---|---|
| `Movimiento` | `ID` (texto), `Personaje`, `Fecha`, `Tipo` (add/spend/exchange/initial/correction), `Delta*`, `Saldo*` (saldo tras el movimiento), `Motivo`, `Autor` | Historial de la Banca. El saldo vigente vive además en `Personaje` |
| `InventarioItem` | `PersonajeID`, `Nombre`, `Categoria`, `Cantidad`, `Equipado`, `Descripcion`, `Notas`, `ImageUrl`, `CreadoPor` | |
| `GremioAlmacen` | `Nombre`, `Existencias`, `PrecioVenta`, `Origen`, `ProcedenciaPersonaje`, `ProcedenciaNombre` | Tienda del Gremio |
| `GremioTarifa` | `Clave` (nombre de objeto normalizado), `PrecioCompra` | Precio fijo de recompra **por nombre de objeto** |
| `GremioOferta` | `PersonajeID`, `PersonajeNombre`, `InventarioID`, `Estado`, `Precio` | Ventas de jugadores al gremio |
| `GremioRegistro` | `PersonajeID`, `PersonajeNombre`, `Movimiento`, `InventarioID`, `Anulado` | Libro de operaciones del Gremio |

### Misiones
| Tabla | Columnas relevantes | Notas |
|---|---|---|
| `Mision` | `Nombre`, `Fecha`, `Tipo`, `Estado`, `Descripcion`, `RecompensaGeneral` + columnas del tablón añadidas en ejecución (`EnTablon`, `Papel`, `Tamano`, `Letra`, recompensas en monedas…) | |
| `MisionPersonaje` | (`MisionID`, `PersonajeID`), `NombreSnapshot`, `ClaseSnapshot`, `NivelSnapshot`, `Recompensa` | **Única forma de historial de personaje que existe hoy** |
| `MisionPago` | `MisionID`+`PersonajeID` (único), `MovimientoID`, `Cobre` | Evita pagar dos veces |
| `MisionBorrador` | `MisionID`, `Datos` (JSON) | Borradores del DM |
| `MisionLibro` | `MisionID`, `Modelo`, `Orden` | Biblioteca de misiones (PR #17) |

### Otros
| Tabla | Notas |
|---|---|
| `PersonajeAlias` | Fase 3: ID antiguo → ID que vale (lo sigue `favor_personaje_resolver()`). Una fila por fusión (migración 003) |
| `PersonajeFusion` | Fase 4: diario de fusiones (origen, destino, estado `pendiente/completa/deshecha/fallida`, paso, opciones, `Antes`, `Cambios` con huellas, informe). Nunca se borra (migración 004) |
| `Personaje.FusionadoEn` | Fase 4: fecha en que la fila se fusionó en otra. La fila se conserva; las listas la ocultan con `favor_personaje_sql_vigente()` (migración 004) |
| `PersonajeFusionPropuesta` | Fase 2: decisión del DM sobre cada par sospechoso (`mismo`/`distintos`, ID a conservar, nota). Solo anotación; no la usa ningún otro módulo (migración 002) |
| `FavorMigracion` | Registro de migraciones ejecutadas (número, resultado, detalle, autor, duración) |
| `FavorMeta` | Clave/valor: `schema_version`, banderas de migración (`estado_v1`, `tablon_v2`, `recompensas_v1`, `relacion_vinculo_v1`, `biblioteca_v1`, `armeria_import`…) y listas (`archivos_retirados`) |
| `TiradaGuardada` | Tiradas guardadas **por cuenta** (no por personaje) |
| `ArmaCategoria`, `ArmaRegla`, `ArmaPropiedad`, `ArmaObjeto`, `ArmaObjetoPropiedad`, `ArmaAtaqueModo`, `ArmaRequisito`, `ArmaNota` | Compendio de armas (PR #19). No se relacionan con personajes |

## 2. Relaciones (claves foráneas)

`instalar/esquema.sql` declara claves foráneas hacia `Personaje(ID)` con `ON UPDATE CASCADE` desde `InventarioItem`, `MisionPersonaje`, `Movimiento`, `PersonajeFicha`, `PersonajePerfil` (con `ON DELETE CASCADE`) y `PersonajeRelacion`; y `Personaje.Jugador`, `Usuario.Jugador` → `Jugador(ID)`.

**Pero**: la base del servidor viene de la instalación original (sin claves). Las claves solo existen si el DM pulsó «Añadir la protección» en Respaldo (`includes/integridad.php`, que además solo cubre 4 de ellas). Comprobado en producción el 2026-12-07 (`admin/verificar.php`):

| Existe | Falta |
|---|---|
| `MisionPersonaje` (personaje y misión), `Movimiento.Personaje`, `PersonajePerfil.ID`, `Personaje.Jugador`, `Usuario.Jugador`, `MisionLibro`, tablas `Arma*` | `InventarioItem.PersonajeID`, `PersonajeFicha.PersonajeID`, `PersonajeRelacion.PersonajeA`, `PersonajeRelacion.PersonajeB` |

Consecuencia para la fase 4: al fusionar, inventario, ficha y relaciones **no** se actualizan solos; el servicio debe moverlos explícitamente (o añadir antes esas claves con una migración de la fase 1, tras limpiar huérfanos).

`GremioOferta`, `GremioRegistro`, `MisionPago`, `PersonajeFicha` (en instalaciones viejas) y todos los JSON **no tienen clave foránea**.

## 3. Datos fuera de la base (archivos JSON)

| Archivo | Contenido | ¿Referencia personajes? | Riesgo |
|---|---|---|---|
| `tiendas/compras.json` | Compras de las tiendas antiguas (máx. 2000) | ID + **nombre copiado** | Las compras más viejas se pierden; deshacer usa el nombre copiado |
| `tiendas/descuentos.json` | Descuentos usados `used[tienda][PersonajeID]` + registro | ID + nombre copiado | Primera carga empareja **por nombre** |
| `tiendas/emporio/data/catalog.json` | Catálogo y **stock** del Emporio | — | Fuera de Git desde la Fase 0 (semilla: `catalog.semilla.json`) |
| `tiendas/emporio/data/pedidos.json` | Pedidos del Emporio (sin límite) | ID + nombre + oro copiados | Crece sin fin |
| `tiendas/emporio/data/huellas*.json` | Caché de huellas de imágenes | — | Regenerable; fuera de Git |
| `cronicas/data/cronicas.json` | Eventos y líneas de tiempo | `{id}` o `{name}` libre | Nombres libres no se enlazan a la identidad |
| `regulaciones/data/regulations.json` | Reglamento + Patch Notes | — | Fuera de Git desde la Fase 0 (semilla: `regulations.semilla.json`) |
| `armeria/data/armamento.json` | Fuente del compendio de armas | — | Si cambia, se reimporta solo (respeta lo editado) |
| `admin/data/discord.json` | Webhook de Discord | — | Secreto: solo protegido por regla Nginx |
| `admin/data/tirada-diaria.json` | Tirada diaria de stats (última fecha y reroll pendiente por cuenta + historial de 500) | `Usuario.ID` + nombre copiado | Dentro de `admin/data/` (ya protegida por Nginx); sin migración |
| `mapa/tiendas.json` | Registro de tiendas del mapa | — | Segundo registro de tiendas (el otro es `FAVOR_TIENDAS`) |

## 4. Migraciones (fase 1, 2026-12-07)

Antes cada módulo creaba o alteraba sus tablas durante las visitas (punto C2: 68 sentencias de estructura en una pasada de las pruebas de humo). Desde la fase 1:

- **Versión del esquema**: `FavorMeta.schema_version` (0 si nunca se migró). El código conoce la versión más alta de `instalar/migraciones/`.
- **Migraciones**: `instalar/migraciones/NNN-nombre.php` devuelven `['titulo', 'ejecutar' => fn(mysqli): array]`. Siempre **idempotentes y aditivas** (`IF NOT EXISTS`, comprobar columna/índice con `favor_mig_*` de `includes/esquema.php`). Las cargas de datos de una sola vez conservan su bandera de `FavorMeta`.
- **001-esquema-inicial**: reúne sin cambios todo lo que hacían `favor_ensure_schema`, `guild_ensure_profile_category_schema`, `guild_ensure_mission_drafts`, `rel_ensure_vinculo`, `favor_estado_ensure`, `ficha_ensure_schema`, `favor_recompensas_schema`, `tablon_ensure_schema`, `favor_biblioteca_schema`, `favor_gremio_ensure` (+ catálogo inicial), `armeria_ensure_schema` (solo estructura; la reimportación de `armamento.json` sigue igual), `favor_reset_table`, `favor_login_table` y `TiradaGuardada`. En una base que ya lo tiene todo no cambia nada.
- **Quién las ejecuta**: el admin en `admin/migraciones.php` (exige un «Exportar todo» de menos de 1 h), la terminal (`php instalar/migrar.php estado|aplicar`), el instalador después de restaurar y `admin/respaldo.php` después de restaurar un paquete. Una sola a la vez (`GET_LOCK`); cada ejecución queda en la tabla `FavorMigracion`.
- Las funciones `*_ensure_*` siguen existiendo (vacías) para no tocar a quien las llama.
- **Base sin migrar**: la web usa lo que hay. Si faltan tablas (p. ej. una base importada a mano por phpMyAdmin desde un volcado antiguo), esas partes fallan hasta migrar, incluido el inicio de sesión si falta `LoginIntento`: en ese caso, `php instalar/migrar.php aplicar` desde la terminal de aaPanel. La base de producción (2026-12-07) ya tiene toda la estructura de la 001.
- `instalar/esquema.sql` + migraciones = esquema completo. `instalar/` está bloqueada en Nginx.

Nueva migración: copiar el patrón de la 001 con el número siguiente, probar con `herramientas/pruebas/migraciones.sh` y con un volcado real, y anotar aquí.

## 5. Volumen (referencia del volcado del 12-10-2026; el actual será mayor)

- `Personaje`: 204 filas (104 con ID `arch-…`, 97 `char-…`, 3 UUID).
- `PersonajePerfil`: 142 · `Movimiento`: 123 · `InventarioItem`: 14 · `MisionPersonaje`: 8 · `PersonajeRelacion`: 10.
- 16 filas en `Jugador`, de las cuales 3 son grupos (NPC, Muertos, Personajes Fuera).
- 36 pares de filas Archivos/Banca con el mismo nombre (ver IDENTIDAD-PERSONAJES.md).

## 6. Reglas para tocar la base

1. Nunca ejecutar migraciones directamente en producción: probar primero en una copia local con un volcado reciente.
2. Antes de cualquier cambio de datos: «Exportar todo» en `admin/respaldo.php` y copia de la BD en aaPanel (RESPALDO-Y-RESTAURACION.md). `admin/verificar.php` muestra qué claves foráneas existen.
3. Solo cambios **aditivos** (tablas/columnas nuevas, `NULL` o con valor por defecto). Nada de `DROP`/`DELETE` masivo.
4. Todo cambio de esquema nuevo va como migración numerada (§4), no como `CREATE/ALTER` suelto en un módulo, y se ejecuta desde el panel, nunca durante una petición de un jugador.
5. Lista de datos vivos: `herramientas/datos-vivos.txt`. Todo archivo nuevo que escriba la web se añade ahí, al respaldo y a las reglas Nginx.
6. Toda carpeta o archivo de datos nuevo necesita también su regla Nginx.
