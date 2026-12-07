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
| `FavorMeta` | Clave/valor: banderas de migración (`estado_v1`, `tablon_v2`, `recompensas_v1`, `relacion_vinculo_v1`, `biblioteca_v1`, `armeria_import`…) y listas (`archivos_retirados`) |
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
| `mapa/tiendas.json` | Registro de tiendas del mapa | — | Segundo registro de tiendas (el otro es `FAVOR_TIENDAS`) |

## 4. Cambios de esquema en tiempo de ejecución

No hay sistema de migraciones. Cada módulo asegura sus tablas al ejecutarse:

| Función | Protegida por bandera `FavorMeta` | Coste |
|---|---|---|
| `favor_ensure_schema()` (`includes/migrations.php`) | **No** (3 `CREATE TABLE IF NOT EXISTS` por petición; la parte de rutas sí) | Banca, Archivos, Inventario, Tablón… |
| `guild_ensure_profile_category_schema()` (`archivosdelgremio/auth.php`) | **No** (`SHOW COLUMNS` por petición) | Archivos |
| `ficha_ensure_schema()` | **No** | Archivos, importar |
| `guild_ensure_mission_drafts()` | **No** | API de Archivos |
| Gremio (4 tablas, `includes/gremio.php`) | **No** (solo `static`) | Cada petición del Gremio |
| `TiradaGuardada` (`rolldice/guardadas.php`) | **No** | Dados |
| `favor_estado_ensure`, tablón, recompensas, vínculo, biblioteca, armería | Sí | Una consulta a `FavorMeta` |

Esto es el punto C2 de la auditoría del 29-10 (sigue abierto). El PLAN, fase 1, lo sustituye por una versión de esquema única.

## 5. Volumen (referencia del volcado del 12-10-2026; el actual será mayor)

- `Personaje`: 204 filas (104 con ID `arch-…`, 97 `char-…`, 3 UUID).
- `PersonajePerfil`: 142 · `Movimiento`: 123 · `InventarioItem`: 14 · `MisionPersonaje`: 8 · `PersonajeRelacion`: 10.
- 16 filas en `Jugador`, de las cuales 3 son grupos (NPC, Muertos, Personajes Fuera).
- 36 pares de filas Archivos/Banca con el mismo nombre (ver IDENTIDAD-PERSONAJES.md).

## 6. Reglas para tocar la base

1. Nunca ejecutar migraciones directamente en producción: probar primero en una copia local con un volcado reciente.
2. Antes de cualquier cambio de datos: «Exportar todo» en `admin/respaldo.php` y copia de la BD en aaPanel (RESPALDO-Y-RESTAURACION.md). `admin/verificar.php` muestra qué claves foráneas existen.
3. Solo cambios **aditivos** (tablas/columnas nuevas, `NULL` o con valor por defecto). Nada de `DROP`/`DELETE` masivo.
4. Todo cambio de esquema nuevo va como migración numerada (PLAN, fase 1), no como `CREATE/ALTER` suelto en un módulo, y se ejecuta desde el panel, nunca durante una petición de un jugador.
5. Lista de datos vivos: `herramientas/datos-vivos.txt`. Todo archivo nuevo que escriba la web se añade ahí, al respaldo y a las reglas Nginx.
6. Toda carpeta o archivo de datos nuevo necesita también su regla Nginx.
