# Auditoría técnica de Bonfyr.cl · 07-12-2026

> Auditoría de solo lectura: no se cambió código, datos ni servidor. Base: código en vivo (= `main` + PR #17, #18, #19, #24 y #21, comprobado desde fuera), volcado de la base del 12-10-2026 (solo recuentos) y las auditorías anteriores (29-10, 01-11 y 11-11), que no se repiten aquí.
> Documentación técnica: [ARQUITECTURA](ARQUITECTURA.md) · [BASE-DE-DATOS](BASE-DE-DATOS.md) · [IDENTIDAD-PERSONAJES](IDENTIDAD-PERSONAJES.md) · [PLAN-IMPLEMENTACION](PLAN-IMPLEMENTACION.md) · [CLAUDE.md](../CLAUDE.md)

> **Actualización 07-12-2026 (Fase 0)**: D1 (GitHub ≠ servidor), D2 (datos vivos en Git), D9 (sin entorno de pruebas) y D10 (sin registro de versión) quedan resueltos o mitigados; ver [FASE-0.md](FASE-0.md).

## 1. Resumen

- **La base es sana para el objetivo**: todas las tablas ya apuntan a `Personaje.ID`. No hace falta rehacer la web, sino **unir las filas duplicadas** de un mismo personaje y separar «estado» de «dueño».
- **El problema principal es la duplicación**: en el volcado del 12-10 hay **36 personajes con dos filas** (una de Banca y una de Archivos). 35 de ellos nacen al archivar personajes como Muertos o Personajes Fuera. Hoy se mantienen «unidos» con una heurística por nombre que falla si el nombre cambia o se repite.
- **No existe historial**: reimportar una ficha o editar un expediente sobrescribe lo anterior.
- **GitHub no refleja el servidor**: en vivo están los PR #17, #18, #19, #24 y #21, que siguen abiertos; `main` va por detrás.
- Recomendación para los dos días: fases 0 a 4 del plan (poner al día GitHub, versión de esquema, diagnóstico, servicio único de personaje y fusión reversible de gemelos). Versiones históricas (fase 6) justo después.

## 2. Leyenda de clasificación

- **Gravedad**: Alta (pérdida o fuga de datos, bloquea el objetivo) · Media (errores visibles, riesgo acotado) · Baja (mantenimiento, comodidad).
- **Dificultad**: Muy baja (minutos) · Baja (< 2 h) · Media (medio día) · Alta (1 día o más).
- **Fase**: fase del plan (`docs/PLAN-IMPLEMENTACION.md`) donde se resuelve. «Ya» = acción de Cal sin código.

## 3. Identidad de personajes y datos

| ID | Problema | Gravedad | Dificultad | Impacto | Dependencias | Fase |
|---|---|---|---|---|---|---|
| I1 | **Filas duplicadas** de un mismo personaje (Banca `char-…` / UUID y Archivos `arch-…`): 36 pares en el volcado del 12-10; 37 de 123 movimientos apuntan a una de esas filas | **Alta** | Alta | Datos repartidos, listados repetidos, enlaces que no coinciden | F0–F3 | 2 + 4 |
| I2 | **El estado se guarda cambiando de dueño**: morir o retirarse mueve `Personaje.Jugador` a un jugador falso (Muertos / Personajes Fuera / NPC) y el dueño real queda en `JugadorOriginal` | **Alta** | Media | Permisos y listados por jugador incorrectos; origen de I1 | F3 | 5 |
| I3 | Estado en 4 sitios y NPC en 2 (`PersonajePerfil.Estado`, grupo, `Activo`, `JugadorOriginal`; grupo NPC o `Categoria`) | Media | Media | Incoherencias entre secciones | I2 | 5 |
| I4 | **Emparejamiento por nombre** en 7 lugares (gemelos, Relaciones, Crónicas, importar ficha, alta en Archivos, descuentos, tarifas del Gremio) | Media | Media | Uniones erróneas o perdidas | F3 | 3 |
| I5 | **Sin historial de versiones**: `PersonajePerfil` y `PersonajeFicha` se sobrescriben; solo `MisionPersonaje` guarda nombre/clase/nivel de entonces | **Alta** (para el objetivo) | Alta | No se puede ver la evolución del personaje | F4 | 6 |
| I6 | 3 formatos de ID y el ID nuevo de la Banca **lo genera el navegador** | Media | Baja | IDs imprevisibles | — | 3 |
| I7 | Datos repetidos: nombre en 5 sitios, clase/nivel en 3, retrato en 2 columnas + carpeta por nombre con 2 reglas de *slug* | Media | Media | Cambios que no se propagan | F3 | 3 / 6 |
| I8 | «Importar ficha» crea personajes **saltándose** el límite de 5 activos y la lógica de NPC/estado; alta en Archivos con estado «Muerto» no se coloca en la Banca | Media | Baja | Reglas incoherentes | F3 | 3 |
| I9 | Cuatro funciones distintas de permiso «¿puede editar este personaje?» | Media | Baja | Riesgo de que una quede mal | — | 3 |
| I10 | JSON de compras, pedidos y descuentos copian el **nombre** del personaje; Crónicas admite nombres libres | Baja | Media | Nombres viejos tras renombrar o fusionar | F4 | 4 / 7 |

## 4. Seguridad

Los hallazgos de seguridad (13 puntos, gravedad, dificultad y fase) están en el **informe privado del proyecto**, no en este repositorio, porque el repositorio es público. Resumen sin detalles: no hay contraseñas, hashes ni webhooks en el historial de Git; la protección de los datos privados del servidor depende de reglas Nginx manuales (los `.htaccess` no se aplican); y hay puntos de gravedad media en tiendas, importación de fichas y subida de imágenes que se resuelven en las fases 3, 7 y 8.

Lo que está bien (no tocar): contraseñas PBKDF2-SHA256 con sal, bloqueo por intentos, sesión `HttpOnly` + `SameSite=Lax`, CSRF en las escrituras, la cuenta se relee en cada POST, sentencias preparadas, subidas re-codificadas a WebP.


## 5. Base de datos, consistencia y despliegue

| ID | Problema | Gravedad | Dificultad | Impacto | Dependencias | Fase |
|---|---|---|---|---|---|---|
| D1 | **GitHub ≠ servidor**: en vivo están #17, #18, #19, #24 y #21 (abiertos); merge con 4 conflictos falsos por commits duplicados | **Alta** | Baja | Cualquier trabajo nuevo parte de una base equivocada | — | 0 |
| D2 | **Datos vivos dentro de Git**: `regulaciones/data/regulations.json` (reglas y Patch Notes editados desde la web) y `tiendas/emporio/data/catalog.json` (stock). Un zip o un *pull* pisa los datos reales | **Alta** | Baja | Pérdida de ediciones y stock | — | 0 (aviso) / 8 |
| D3 | **Sin sistema de migraciones**: unas 12 funciones crean o alteran tablas en tiempo de ejecución; 6 sin bandera (C2, abierto desde el 29-10) | Media | Media | Consultas extra en cada visita; esquema real desconocido | — | 1 |
| D4 | Claves foráneas solo si se pulsó «Añadir la protección»; `integridad.php` cubre 4 de 9 relaciones | Media | Baja | Huérfanos posibles; la fusión necesita saber cuáles hay | — | 0 / 4 |
| D5 | Tiendas: BD (transacción) + JSON (sin transacción) con compensación manual | Media | Alta | Estados a medias si algo falla | — | 7 |
| D6 | `compras.json` se recorta a 2000 compras; `pedidos.json` crece sin límite | Baja | Baja | Las compras viejas no se pueden deshacer | — | 7 |
| D7 | Columna `Platino` todavía leída y escrita aunque el platino se retiró | Baja | Baja | Confusión | — | 8 |
| D8 | Sin pantalla de **gestión de usuarios**: altas y bajas por phpMyAdmin | Media | Media | Riesgo al editar la BD a mano | F3 | 8 |
| D9 | Sin entorno de pruebas ni pruebas automáticas (el CI solo comprueba sintaxis, JSON y secretos) | Media | Media | Cada subida es una prueba en producción | — | 0 |
| D10 | Despliegue manual por zip, sin registro de qué versión está subida | Media | Media | Regresiones (ya pasó con fichas v2 el 27-10) | D1 | 0 |

## 6. Rendimiento

| ID | Problema | Gravedad | Dificultad | Fase |
|---|---|---|---|---|
| P1 | `favor_estado_todos()` carga todos los personajes y se llama varias veces por petición (una por personaje en `save_characters`; abre una 2.ª conexión desde Inventario) | Media | Baja | 3 |
| P2 | Emporio: cada visita recorre la carpeta de 140 cartas (27 MB) y calcula duplicados; hasta 1,5 s si falta la caché | Media | Media | 8 |
| P3 | Archivos: la portada incrusta todos los personajes y misiones en el HTML y renombra PDFs de `fichas/` en cada carga | Media | Baja | 3 / 8 |
| P4 | Banca: `app.php` de 2800 líneas con CSS y JS dentro (no se cachean) | Baja | Media | 8 |
| P5 | Consultas N+1 al guardar participantes de misiones; consultas por elemento en bucles de la Banca | Baja | Baja | 8 |
| P6 | Pesos: `cronicas/musica/tema.mp3` 3,5 MB; fondos y cartas de tiendas (ver to-do del 11-11) | Baja | Baja | 8 |
| P7 | Esquema en cada petición (ver D3) | Media | Media | 1 |

## 7. Código redundante u obsoleto

| ID | Qué | Fase |
|---|---|---|
| R1 | 4 tiendas antiguas casi idénticas (`index.php` de 218–287 líneas cada una, `app.js`/`style.css` propios); La Poción Picante no usa `tienda.js` | 8 |
| R2 | Registro de tiendas duplicado: `FAVOR_TIENDAS` (`includes/tiendas.php`) y `mapa/tiendas.json` | 8 |
| R3 | Funciones repetidas: `h()` ×3 + `hr()`, dos `respond()`, `db()` que duplica `favor_db()`, 4 normalizadores de nombre, 4 comprobaciones de permiso, alias `guild_*` de `favor_*`, `inv_close_session` | 3 |
| R4 | Código muerto: acciones `save_players`/`save_characters` de la Banca (nadie las llama), `admin_login` (siempre 409), «cancelar pedido» del Emporio y lista de pedidos pendientes del panel (los pedidos ya nacen entregados), `$_SESSION['banca_user']` | 8 |
| R5 | Archivos sobrantes: `tiendas/lapocionpicante/registro-descuentos.json` (semilla ya usada), `inventario/CHECKSUMS-SHA256.txt`, `admin/imagenes.php` (herramienta de una vez), stubs `bancadigital/login.php`/`logout.php`/`cambiar-clave.php`, todos los `.htaccess` (Nginx), entradas viejas de `.gitignore` | 8 |

## 8. Funcionalidades incompletas

- **Roll20**: solo hay dos enlaces a la campaña (`index.php:432`, `mapa/index.php:83`); no hay integración (API, importación de personajes ni sincronización). Si se quiere, va **después** de la identidad única (fase 6), porque necesita un ID estable para enlazar cada personaje con su hoja de Roll20.
- **Usuarios**: sin alta, baja ni cambio de rol desde la web (D8).
- **Gremio**: sus compras no salen en la lista de compras del Panel del DM.
- **Tablón**: si el pago de recompensas falla, la misión queda Completada sin pagar (se ve en la revisión del panel, pero no se reintenta solo).
- **Integridad**: no revisa `Movimiento` ni `MisionPersonaje`.
- **Tiradas guardadas** por cuenta, no por personaje.
- Pendientes de contenido del to-do del 11-11 (evento de prueba de Crónicas, pestaña Baneos vacía, efecto del Pergamino Bola de Fuego, precios de 29 cartas…).

## 9. Riesgos de modificación (qué romper sería grave)

| Zona | Por qué es delicada | Precaución |
|---|---|---|
| `includes/estado.php` | Mueve personajes entre jugadores y escribe en Archivos y Banca a la vez | Cambiar solo tras el servicio único (F3) y con doble escritura (F5) |
| `includes/compras.php` | Toca saldo, movimientos e inventario de todas las tiendas | No tocar en F0–F4; pruebas de compra/deshacer en local |
| `Personaje.ID` | Está en 9 tablas, 4 JSON, rutas de imágenes y URLs | Nunca renombrar; usar alias |
| `regulations.json`, `catalog.json` | Datos vivos en Git | **Nunca incluirlos en un zip de subida** |
| `armeria/data/armamento.json` | Cambiarlo dispara una reimportación automática | Solo cambiarlo a propósito |
| Reglas Nginx | La única protección real de los datos privados | Cada carpeta privada nueva → regla nueva y prueba con el navegador |
| Animaciones (Banca, Crónicas, Tablón…) | Cal quiere conservarlas | No quitarlas al optimizar |

## 10. Plan de implementación

Resumen (detalle, pruebas de aceptación y reversión en `docs/PLAN-IMPLEMENTACION.md`):

| Fase | Qué | Cambia datos | Reversión | Día |
|---|---|---|---|---|
| 0 | GitHub = servidor (PR con #24 + #21), entorno local, comprobar claves foráneas, script de humo | No | Nada que revertir | 1 |
| 1 | Versión de esquema y migraciones numeradas (cierra C2) | No | Subir archivos anteriores | 1 |
| 2 | Página de diagnóstico de identidad (solo lectura) y confirmación de pares por el DM | Solo tabla nueva de propuestas | Quitar la página | 1 |
| 3 | Servicio único de personaje (`includes/personaje.php`), permisos únicos, IDs del servidor, `PersonajeAlias` | No | Subir archivos anteriores | 2 |
| 4 | Fusión de gemelos par a par, en transacción, con registro y «Deshacer» | Sí (reversible) | «Deshacer» o respaldo | 2 |
| 5 | Estado y dueño separados (`Personaje.Estado`, `Tipo`), con doble escritura | Columnas nuevas | Archivos anteriores | Después |
| 6 | Versiones históricas (`PersonajeVersion`, historial en Archivos) | Tablas nuevas | Ignorar tablas | Después |
| 7 | Compras, pedidos y descuentos de JSON a tablas | Tablas nuevas | JSON intactos | Después |
| 8 | Pendientes de auditorías anteriores y de este informe (cada uno por separado) | Según el punto | Por punto | Después |

## 11. Qué necesito de Cal para empezar

1. Un **volcado reciente** de la base (aaPanel → Base de datos → Respaldo) para el ensayo local de las fases 2 y 4.
2. Visto bueno para empezar por la fase 0.
