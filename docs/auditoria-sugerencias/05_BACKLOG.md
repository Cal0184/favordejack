# Backlog (formato listo para Jira)

_Auditoría de sugerencias de la comunidad · corte del archivo: 2026-12-31 · redactada el 2027-01-02_

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

Cada tarea es independiente y lista para copiar a Jira. Prioridad y complejidad siguen la auditoría. «Ref. código» apunta a archivos que existen hoy; «Ref. Discord» son números de mensaje de `registro-mensajes.csv` (el ID de Discord está en `06_SUGERENCIAS.json`).

## Épicas

| Épica | Tareas |
|---|---|
| PLAT — Plataforma y repositorio | BON-01 |
| REG — Reglas de la casa | BON-02, BON-05, BON-06, BON-11 |
| ARM — Armas y Armaduras | BON-04, BON-07 |
| MUN — Mundo y lore | BON-08, BON-09, BON-16, BON-17, BON-18 |
| ARC — Archivos y fichas | BON-10, BON-13, BON-14, BON-21 |
| TIE — Tiendas e inventario | BON-12, BON-20, BON-24 |
| DM — Herramientas del DM | BON-19, BON-22 |
| COM — Comunidad y experiencia | BON-03, BON-15, BON-23, BON-25 |

---

### BON-01 · Consolidar `main` con el servidor
- **Épica**: PLAT · **Prioridad**: P0 · **Complejidad**: M · **Dependencias**: ninguna
- **Descripción**: dejar `main` igual a producción fusionando los PR ya subidos y trayendo a Git lo que solo está en el servidor.
- **Subtareas**: (1) exportar huellas con `admin/verificar.php`; (2) `herramientas/comparar-servidor.py` contra cada rama; (3) fusionar por cadenas desde la base, resolviendo conflictos uno a uno y explicándolos en el commit; (4) PR con `/dragones/` y otras carpetas solo del servidor; (5) CI verde.
- **Criterios**: sin diferencias de código entre `main` y el servidor; lista de PR abiertos = lista de PR no subidos.
- **Ref. código**: `admin/verificar.php`, `herramientas/comparar-servidor.py`, `docs/PRUEBAS-Y-DESPLIEGUE.md` · **Ref.**: OPO-01

### BON-02 · Corregir la errata del buff de Blood Hunter
- **Épica**: REG · **Prioridad**: P3 · **Complejidad**: XS
- **Descripción**: renombrar «Desbloquenado Estilo Combate» a «Desbloqueando estilos de combate» desde el editor de Regulaciones.
- **Criterios**: el título correcto se ve en /regulaciones/.
- **Ref. código**: `regulaciones/api.php` · **Ref. Discord**: #104

### BON-03 · Botón «Ir al inicio» al cambiar la contraseña
- **Épica**: COM · **Prioridad**: P3 · **Complejidad**: XS · **Dependencias**: PR #47
- **Historia**: como jugador que acaba de cambiar su contraseña temporal, quiero un botón al inicio para seguir usando la web.
- **Subtareas**: añadir el enlace en el aviso de éxito de `cuenta.php`; respetar `?next=` si existe.
- **Criterios**: aparece solo tras un cambio correcto y lleva a `/`.
- **Ref. código**: `cuenta.php:34` · **Ref. Discord**: #86

### BON-04 · Etiquetar armas compatibles con dotes (configuración)
- **Épica**: ARM · **Prioridad**: P2 · **Complejidad**: XS (sin código)
- **Historia**: como jugador con Polearm Master, quiero saber qué armas del compendio me sirven sin preguntar en Discord.
- **Subtareas**: Cal decide la lista por dote; crear propiedades «Apta: Polearm Master», «Apta: Armas gemelas»…; asignarlas desde el admin.
- **Criterios**: la Naginata muestra «Apta: Polearm Master».
- **Ref. código**: `armeria/api.php:220` (acción `propiedad`) · **Ref. Discord**: #39, #40, #41

### BON-05 · Publicar las tablas de críticos y pifias de la casa
- **Épica**: REG · **Prioridad**: P1 · **Complejidad**: S (contenido)
- **Historia**: como jugador, quiero ver la tabla oficial de pifias antes de arriesgarme.
- **Subtareas**: recopilar las propuestas (#31, #33, #47, #62, #64, #82, #103, #105); votación en Discord; Cal aprueba; crear la regla en Regulaciones (arma, sin armas, magia); nota en Patch Notes.
- **Criterios**: regla visible sin sesión; Patch Notes con la fecha.
- **Ref. código**: `regulaciones/index.php`, `regulaciones/parches.php` · **Ref. Discord**: #85 y relacionados

### BON-06 · «Tirar en la tabla» al sacar 20 o 1 natural
- **Épica**: REG · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: BON-05
- **Subtareas**: tablas como JSON de datos; botón tras un 20/1 natural en 1d20; resultado en pantalla y en el aviso de Discord si está activado; prueba de humo.
- **Criterios**: el botón aparece solo con 20/1 natural en un único d20; el efecto sale de la tabla publicada.
- **Ref. código**: `rolldice/jack-features.js:111`, `includes/discord.php`

### BON-07 · Filtro «compatible con dote» en Armas y Armaduras
- **Épica**: ARM · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: BON-04
- **Criterios**: elegir un dote filtra la lista; la ficha del arma enlaza al dote de Wikidot.
- **Ref. código**: `armeria/assets/armeria.js`, `armeria/index.php`

### BON-08 · Enciclopedia del mundo (MVP)
- **Épica**: MUN · **Prioridad**: P1 · **Complejidad**: M · **Dependencias**: BON-01, regla Nginx
- **Historia**: como jugador (y como DM), quiero buscar un lugar o una facción y ver qué sé de ellos y quién se relaciona.
- **Subtareas**: `enciclopedia/index.php` + `api.php`; JSON vivo con `flock` + temporal + `rename` en `enciclopedia/data/` (añadir a `herramientas/datos-vivos.txt`); tipos Lugar y Facción; visibilidad pública/DM comprobada en PHP; editor visual de Regulaciones; enlaces a Personaje.ID y eventos de Crónicas; tarjeta en el Hub; regla Nginx y comprobación 403; pruebas de humo de permisos.
- **Criterios**: ver SUG-017.
- **Ref. código**: `timetoplay/index.php`, `cronicas/lib.php`, `includes/personaje.php` · **Ref. Discord**: #150

### BON-09 · Enciclopedia en la búsqueda Ctrl+K
- **Épica**: MUN · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: BON-08, cadena Wikidot en `main`
- **Criterios**: Ctrl+K devuelve entradas públicas de la enciclopedia; nunca las del DM sin sesión de admin.
- **Ref. código**: `wikidot/assets/consulta.js` (PR #36)

### BON-10 · Diseño móvil de Archivos del Gremio
- **Épica**: ARC · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: BON-01
- **Subtareas**: capturas a 390 y 360 px (índice, folio, Mesa del Archivero, Estadísticas); corregir desbordes; prueba Playwright sin scroll horizontal; capturas para Cal.
- **Criterios**: ver SUG-022.
- **Ref. código**: `archivosdelgremio/style.css`, `archivosdelgremio/app.js` · **Ref. Discord**: #143

### BON-11 · Proponer cambios de reglas desde Regulaciones
- **Épica**: REG · **Prioridad**: P2 · **Complejidad**: M
- **Historia**: como jugador, quiero proponer un buff o nerf y ver si se aprobó, sin que se pierda en Discord.
- **Subtareas**: formulario (sesión + CSRF); almacenamiento en FavorMeta como las propuestas de Crónicas; bandeja del DM; aprobar crea/edita la regla y la nota de parche; lista pública de estados; aviso a Discord opcional.
- **Criterios**: ver SUG-019.
- **Ref. código**: `cronicas/propuestas.php`, `regulaciones/api.php`

### BON-12 · Tirada de desollar y calidad «Exquisita» en Caza de Pieles
- **Épica**: TIE · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: tabla de Cal
- **Subtareas**: nueva calidad en `FAVOR_CAZA_CALIDADES`; tirada guardada con la oferta (una por pieza); ventaja si el inventario tiene la herramienta; el DM puede corregir.
- **Criterios**: ver SUG-020.
- **Ref. código**: `includes/caza.php:40` (PR #37) · **Ref. Discord**: #142

### BON-13 · Avisar al dueño de los datos que faltan en su expediente
- **Épica**: ARC · **Prioridad**: P2 · **Complejidad**: S · **Dependencias**: #54, #57
- **Criterios**: el dueño ve en su folio qué campos faltan; el DM ve el porcentaje completo del gremio.
- **Ref. código**: `includes/estadisticas.php` (PR #54) · **Ref.**: OPO-06

### BON-14 · Texto propio de rasgos y conjuros con «Ver original»
- **Épica**: ARC · **Prioridad**: P2 · **Complejidad**: M (dentro de la Fase 2, XL en total) · **Dependencias**: aprobación del modelo de la hoja viva; migración 013+ con respaldo
- **Historia**: como jugador, quiero reescribir cómo funciona mi rasgo a mi manera sin perder el texto oficial.
- **Subtareas**: migración aditiva `PersonajeTexto`; API con `favor_personaje_puede_editar()`; botones en `hoja.php`; borrar = volver al original.
- **Criterios**: ver SUG-021.
- **Ref. código**: `archivosdelgremio/hoja.php` · **Ref. Discord**: #146

### BON-15 · Anunciar lo implementado y mostrar «Novedades»
- **Épica**: COM · **Prioridad**: P2 · **Complejidad**: XS + S
- **Subtareas**: mensaje en el canal con la lista de SUG implementadas (desde `06_SUGERENCIAS.json`); bloque con las 3 últimas Patch Notes en el Hub; envío al webhook de Discord al publicar un parche.
- **Criterios**: el Hub muestra los 3 últimos parches; publicar un parche avisa en Discord.
- **Ref. código**: `regulaciones/parches.php`, `includes/discord.php`, `index.php` (PR #56) · **Ref.**: OPO-03, OPO-04

### BON-16 · Lugar en los eventos de Crónicas y «Ver su ruta»
- **Épica**: MUN · **Prioridad**: P3 · **Complejidad**: M · **Dependencias**: BON-08
- **Criterios**: ver SUG-027.
- **Ref. código**: `cronicas/lib.php`, `mapa/ciudad.js` (PR #30) · **Ref. Discord**: #91

### BON-17 · Arcos en la Línea de Tiempo
- **Épica**: MUN · **Prioridad**: P3 · **Complejidad**: S · **Dependencias**: PR #28
- **Criterios**: ver SUG-030.
- **Ref. código**: `cronicas/assets/cronicas.js:250` · **Ref. Discord**: #107

### BON-18 · Calendario del mundo
- **Épica**: MUN · **Prioridad**: P3 · **Complejidad**: M · **Dependencias**: regla de tiempo de Cal
- **Criterios**: ver SUG-034.
- **Ref. Discord**: #87, #88, #112

### BON-19 · Mesa del DM: clima y encuentros
- **Épica**: DM · **Prioridad**: P2 · **Complejidad**: M · **Dependencias**: cadena Wikidot en `main`
- **Criterios**: ver SUG-032.
- **Ref. código**: `wikidot/data/monstruos.json` (PR #36) · **Ref. Discord**: #2, #3

### BON-20 · Imagen del objeto desde el catálogo
- **Épica**: TIE · **Prioridad**: P3 · **Complejidad**: S · **Dependencias**: PR #33
- **Criterios**: ver SUG-024.
- **Ref. código**: `inventario/index.php:265`, `includes/assets.php:60` · **Ref. Discord**: #145

### BON-21 · Carta del aventurero descargable
- **Épica**: ARC · **Prioridad**: P4 · **Complejidad**: S
- **Criterios**: ver SUG-029.
- **Ref. Discord**: #60, #51

### BON-22 · Criaturas propias en la biblioteca del DM
- **Épica**: DM · **Prioridad**: P3 · **Complejidad**: M · **Dependencias**: cadena Wikidot
- **Criterios**: ver SUG-031.
- **Ref. código**: `wikidot/api.php` (PR #36) · **Ref. Discord**: #34, #35, #5

### BON-23 · Consejos en las pantallas de carga
- **Épica**: COM · **Prioridad**: P3 · **Complejidad**: S
- **Criterios**: ver SUG-025.
- **Ref. Discord**: #119, #118

### BON-24 · Tienda de variedades (ropa y baratijas)
- **Épica**: TIE · **Prioridad**: P3 · **Complejidad**: S · **Dependencias**: catálogo de Cal
- **Criterios**: ver SUG-035.
- **Ref. código**: `includes/tiendas.php`, `tiendas/tienda.js` · **Ref. Discord**: #11, #149

### BON-25 · Botón «Copiar cartel» en el Tablón (para Roll20)
- **Épica**: COM · **Prioridad**: P4 · **Complejidad**: XS
- **Criterios**: copia título, recompensa y descripción en texto plano.
- **Ref. código**: `tablon/tablon.js` · **Ref. Discord**: #116

No se crean tareas para SUG-036 (Akinator), SUG-037 (selector), SUG-038 (VTT) ni SUG-023 (encargos con entrega) hasta que se acabe lo anterior; están en la hoja de ruta de largo plazo.
