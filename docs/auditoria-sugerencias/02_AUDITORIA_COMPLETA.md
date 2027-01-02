# Auditoría completa

_Auditoría de sugerencias de la comunidad · corte del archivo: 2026-12-31 · redactada el 2027-01-02_

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

Orden: implementadas, parciales, pendientes, descartadas, fuera del proyecto, aclaración. La valoración general es una media ponderada (utilidad 25 %, impacto 20 %, viabilidad técnica 15 %, facilidad 15 %, compatibilidad 15 %, mantenimiento 10 %) y solo se calcula para propuestas parciales o pendientes; con una cifra decimal para no aparentar más precisión de la que hay.

**Despliegue**: «producción» = comprobado en https://bonfyr.cl el 2027-01-02 o en notas verificadas del proyecto; «rama» = código en un PR abierto, no comprobado en vivo; «ninguno» = no hay código.


---

# SUG-001 — Rediseño del lanzador de dados (modos, controles, dados visuales)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-05
- **Mensajes**: #123 (2026-12-05, Cal (DM), id `1578624495969763449`), #131 (2026-12-15, Cal (DM), id `1582191954274418769`), #140 (2026-12-17, Cal (DM), id `1583200481768120503`)
- **Relacionados**: #84 (2026-08-25, Cal (DM), id `1541884648727121930`)
- **Categoría**: Dados
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 3

## Sugerencia original

> #123: En el tirador de dados: quitar los botones de "Lanzar denuevo y cambiar dados" y poner alli lo de modo de tirada - hacerlo todo mas bonito. mover el tipo de tirada: Normal - ventaja - desventja a un espacio mas entendible.  mejorar todo
> #131: 3- sacar utilidad del roll dice del google
> #140: Tire los dados visualmente

## Interpretación y necesidad real

Que tirar sea claro y bonito: modo Normal/Ventaja/Desventaja visible, sin botones confusos y con dados que se vean rodar (como el lanzador de Google).

## Estado actual en Bonfyr

El lanzador V3 quitó «Lanzar de nuevo» y «Cambiar dados» y colocó el modo de tirada junto al resultado; la mesa 3D con física y la «mano de dados» llegaron con el PR #34. En la web en vivo se ve «Modo de tirada: Normal / Ventaja / Desventaja» y no aparecen los botones retirados. El #84 (mover «Lanzar de nuevo») quedó obsoleto: ver SUG-070.

## Evidencia encontrada en el repositorio

- `docs/TRASPASO-CODEX-2026-12-14.md` (main) — V1–V3 del lanzador
- `rolldice/mesa.js` (PR #34) — mesa 3D con física
- En vivo: <https://bonfyr.cl/rolldice/> — modo de tirada visible, sin «Lanzar de nuevo»

## Veredicto final

Cumplida. Solo falta fusionar el PR #34 (y su cadena #42/#52) en main para que GitHub refleje lo que ya está en vivo.

---

# SUG-002 — Tirada de estadísticas controlada (una al día)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-18
- **Mensajes**: #144 (2026-12-18, Cal (DM), id `1583605113778475223`), #57 (2025-11-07, Miembro B, id `1436337707524816926`), #58 (2025-11-07, Miembro A, id `1436344084447887383`)
- **Categoría**: Dados
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —

## Sugerencia original

> #144: Tirada diaria
> #57: Restringuirle al Cal las tiradas de estadisticas y que solo las pueda hacer una vez a la semana (es por su bien)
> #58: Apoyo la mocion de dar un coldown a tiradas de dados

## Interpretación y necesidad real

Bajo la broma («restringirle al Cal las tiradas… una vez a la semana») hay una necesidad real: que las tiradas de estadísticas no se repitan hasta que salga una buena. Cal lo pidió después en serio como «Tirada diaria».

## Estado actual en Bonfyr

La tirada diaria de stats (4d6, mínimo 8, una al día en hora de Chile, aviso a Discord) existe en el PR #42 y el 29-12-2026 se comprobó que los archivos de rolldice/ del servidor son idénticos a esa rama. El PR #50/#51 (Archivo de Tiradas) guarda el historial pero no está subido (/tiradas/ no responde en vivo).

## Evidencia encontrada en el repositorio

- `includes/tirada-diaria.php` (PR #42) — regla de una tirada al día
- En vivo: <https://bonfyr.cl/rolldice/> — «Tirada diaria de stats» con sesión

## Veredicto final

Cumplida con cadencia diaria (no semanal). Si la mesa quiere semanal es un cambio de una constante, pero es decisión de Cal.

---

# SUG-003 — Sugerir sucesos y nota de discrepancias en la Línea de Tiempo

- **Autor original**: Cal (DM)
- **Fecha**: 2026-11-23
- **Mensajes**: #117 (2026-11-23, Cal (DM), id `1574551102786113679`), #106 (2026-10-30, Cal (DM), id `1565717009273196648`)
- **Categoría**: Crónicas
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 3

## Sugerencia original

> #117: Que en la linea de tiempo haya un apartado para sugerir sucesos
> #106: Añadir nota diciendo algo por el estilo de   "Pueden haber discrepancias temporales de algunos eventos, pues los registros oficiales extraídos de algunos integrantes del gremio pueden llegar a ser dudosos o mal elaborados debido a varios factores (uso de alucinógenos, estado de ebriedad, entre otros)"

## Interpretación y necesidad real

Que los jugadores aporten acontecimientos sin poder publicar directo, y que la crónica advierta con humor que las fechas pueden no cuadrar.

## Estado actual en Bonfyr

«Sugerir acontecimiento» con bandeja del DM (aprobar, corregir, rechazar) y el aviso animado con el texto exacto pedido por Cal.

## Evidencia encontrada en el repositorio

- `cronicas/propuestas.php` (main) — propuestas en FavorMeta (crp:)
- `cronicas/index.php:82` (main) — aviso de discrepancias

## Veredicto final

Cumplida. La otra mitad del #107 (eras sin fecha) está en SUG-030.

---

# SUG-004 — Tarot de Per-Favore

- **Autor original**: Miembro A
- **Fecha**: 2026-11-14
- **Mensajes**: #114 (2026-11-14, Miembro A, id `1571008315754815601`)
- **Categoría**: Juegos y cartas
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —

## Sugerencia original

> #114: simulador de tarot en la pagina de bonfire

## Interpretación y necesidad real

Un simulador de tarot en la web, con el mazo propio del gremio.

## Estado actual en Bonfyr

Módulo tarot/ (78 cartas, mesa, 21 tiradas, biblioteca, diario, carta del día). Enlazado desde el Hub en vivo. El PR #45 sigue abierto: el código en vivo no está en main.

## Evidencia encontrada en el repositorio

- `tarot/js/app.js` (PR #45) — módulo
- En vivo: <https://bonfyr.cl/tarot/> — enlace en el Hub

## Veredicto final

Cumplida. Fusionar #45.

---

# SUG-005 — Las notas de Biscochos

- **Autor original**: Miembro A
- **Fecha**: 2026-11-14
- **Mensajes**: #115 (2026-11-14, Miembro A, id `1571009169719427153`)
- **Categoría**: Contenido oculto
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #115: las notas de biscochos

## Interpretación y necesidad real

Una página escondida con las notas de un personaje (Biscochos).

## Estado actual en Bonfyr

Página oculta biscochos/ con visibilidad por nota; el Hub en vivo tiene el enlace discreto «Un cuaderno olvidado bajo la mesa».

## Evidencia encontrada en el repositorio

- `biscochos/biscochos.js` (PR #31) — módulo
- En vivo: <https://bonfyr.cl/biscochos/> — enlace oculto en el Hub

## Veredicto final

Cumplida. Fusionar #31.

---

# SUG-006 — Varias versiones del mismo personaje sin duplicarlo

- **Autor original**: Cal (DM)
- **Fecha**: 2026-11-26
- **Mensajes**: #121 (2026-11-26, Cal (DM), id `1575330154794975245`)
- **Categoría**: Archivos / identidad
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #121: En el archivo poder tener multiples versiones del mismo pj pero solo habiendo uno

## Interpretación y necesidad real

Un personaje único con historial (versiones, retratos) en vez de varias fichas sueltas.

## Estado actual en Bonfyr

Operación Bonfyr: identidad única (51 fusiones hechas), versiones históricas con la migración 006 (esquema v6) e historial de retratos. El PR #53 añade historial a las fusiones.

## Evidencia encontrada en el repositorio

- `includes/versiones.php:7` (main) — versiones disponibles desde esquema 6
- `instalar/migraciones/006-versiones-personajes.php` (main) — tabla de versiones
- `includes/historial-imagenes.php` (main) — historial de retratos

## Veredicto final

Cumplida.

---

# SUG-007 — Apartado para los personajes muertos

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-05
- **Mensajes**: #125 (2026-12-05, Cal (DM), id `1578628661123350561`)
- **Categoría**: Archivos
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 2

## Sugerencia original

> #125: apartado de gente muerta.

## Interpretación y necesidad real

Un lugar digno para recordar a los caídos.

## Estado actual en Bonfyr

«Memorial de los Caídos» (libro con carteles, recuerdos y categorías) enlazado como pestaña en Archivos en vivo.

## Evidencia encontrada en el repositorio

- `archivosdelgremio/memorial.php` (main) — Memorial
- En vivo: <https://bonfyr.cl/archivosdelgremio/> — pestaña Memorial de los Caídos

## Veredicto final

Cumplida.

---

# SUG-008 — Que los jugadores añadan datos de sus personajes (stats, fichas)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-11
- **Mensajes**: #126 (2026-12-11, Cal (DM), id `1580776880741548164`)
- **Categoría**: Archivos
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 2

## Sugerencia original

> #126: que los jugadores puedan añadir datos de sus jugadores: Stats - fichas y cosas asi.

## Interpretación y necesidad real

Que el jugador no dependa del DM para cargar sus datos, pero con control del DM.

## Estado actual en Bonfyr

Importar ficha PDF V4 (formulario, texto y OCR) y «Modificar archivo» con aprobación del DM. El PR #38 añade «Sugerir o enviar información» en cada folio y el #57 marca quién no tiene ficha importada.

## Evidencia encontrada en el repositorio

- `archivosdelgremio/importar-ficha.php` (main) — importador
- `archivosdelgremio/caracteristicas.php` (main) — propuestas de edición con revisión
- `archivosdelgremio/app.js` (PR #57) — «Sin ficha» en la Mesa del Archivero

## Veredicto final

Cumplida. Falta solo que la comunidad lo sepa (ver OPO-04).

---

# SUG-009 — Diario de personajes

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-14
- **Mensajes**: #127 (2026-12-14, Cal (DM), id `1581836204641615915`), #128 (2026-12-14, Cal (DM), id `1582122280538869882`)
- **Categoría**: Inventario / personaje
- **Estado actual**: IMPLEMENTADA · despliegue: rama (PR abierto)
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 2

## Sugerencia original

> #127: Diario de personajes.
> #128: (solo imagen adjunta)

## Interpretación y necesidad real

Un diario por personaje para escribir lo vivido (el #128 adjunta capturas de referencia).

## Estado actual en Bonfyr

Diarios con migración 007 en el PR #33. No pude comprobar en vivo (requiere sesión) y las notas del proyecto dicen que el paquete «inventario-privado» no estaba subido.

## Evidencia encontrada en el repositorio

- `includes/diarios.php` (PR #33) — diarios
- `instalar/migraciones/007-diarios-personaje.php` (PR #33) — migración 007

## Veredicto final

Hecha en código. Pendiente de subir y fusionar.

---

# SUG-010 — Foto de perfil con tu personaje

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-14
- **Mensajes**: #129 (2026-12-14, Cal (DM), id `1582125014357119028`)
- **Categoría**: Cuenta
- **Estado actual**: IMPLEMENTADA · despliegue: rama (PR abierto)
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #129: Dar como opcion ponerse como foto de perfil a tus personajes.

## Interpretación y necesidad real

Elegir uno de tus personajes como imagen de la cuenta.

## Estado actual en Bonfyr

perfil.php del PR #33 permite usar el retrato de un personaje propio.

## Evidencia encontrada en el repositorio

- `perfil.php` (PR #33) — foto desde personaje propio

## Veredicto final

Hecha en código. Pendiente de subir y fusionar.

---

# SUG-011 — Inventario privado y solicitudes para ver el de otros

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-15
- **Mensajes**: #130 (2026-12-15, Cal (DM), id `1582191730172760156`)
- **Categoría**: Inventario / personaje
- **Estado actual**: IMPLEMENTADA · despliegue: rama (PR abierto)
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #130: 1- Inventario: solo ver el de tus pjs. 2- Pedir solicitud para ver inventario de otro jugador

## Interpretación y necesidad real

Privacidad del inventario (no espiar objetos ajenos) con acceso pedido y concedido.

## Estado actual en Bonfyr

PR #33 con la migración 010 (accesos) e includes/inventario-acceso.php. Estadísticas (#54) ya respeta esa privacidad.

## Evidencia encontrada en el repositorio

- `includes/inventario-acceso.php` (PR #33) — accesos
- `instalar/migraciones/010-accesos-inventario.php` (PR #33) — migración 010

## Veredicto final

Hecha en código. Pendiente de subir y fusionar.

---

# SUG-012 — Imágenes de NPC importantes y retratos en grande en Crónicas

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-15
- **Mensajes**: #132 (2026-12-15, Cal (DM), id `1582192216468627511`), #133 (2026-12-15, Cal (DM), id `1582192386409500715`)
- **Categoría**: Crónicas
- **Estado actual**: IMPLEMENTADA · despliegue: rama (PR abierto)
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #132: 4- Meter imagen de los personajes imporantes: Javier- Skamos - etc
> #133: 5- Precionar pjs de las croncias ver su imagen en grande

## Interpretación y necesidad real

Ver la cara de los NPC clave (Javier, Skamos…) y ampliar cualquier retrato de la crónica.

## Estado actual en Bonfyr

PR #28: clic en un personaje del evento abre su retrato grande; «figures» da imagen a nombres libres. El PR #55 añade expediente propio para NPC en Archivos. Faltan las imágenes, que tiene que subir Cal.

## Evidencia encontrada en el repositorio

- `cronicas/assets/cronicas.js:74` (PR #28) — imágenes para nombres libres
- `archivosdelgremio/app.js` (PR #55) — NPC con expediente

## Veredicto final

Hecha en código; falta contenido (imágenes) y subir el paquete.

---

# SUG-013 — Dama de las Llamas vende armas, fotos de productos y «Volver arriba»

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-15
- **Mensajes**: #134 (2026-12-15, Cal (DM), id `1582192629842710570`), #135 (2026-12-15, Cal (DM), id `1582192872307032115`), #136 (2026-12-15, Cal (DM), id `1582193072605761669`)
- **Categoría**: Tiendas
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #134: 6- meter en la damas con llamas comprar armas
> #135: 7- meter imagenes para las tienda
> #136: 8- en las tiendas botones para volver arriba

## Interpretación y necesidad real

Comprar armas del compendio, ver qué se compra y no perderse en catálogos largos.

## Estado actual en Bonfyr

PR #30 (mostrador de la Dama con las armas de Armas y Armaduras, fotos de producto del admin, botón «Volver arriba»); en vivo como parte del paquete acumulado de Caza de Pieles según las notas del proyecto. El mapa en vivo muestra la Dama como herrería.

## Evidencia encontrada en el repositorio

- `tiendas/ladamadelasllamas/index.php` (PR #30) — mostrador
- En vivo: <https://bonfyr.cl/mapa/> — tiendas activas

## Veredicto final

Cumplida. Las fotos dependen de que Cal las suba.

---

# SUG-014 — Wikidot / compendio 5e del gremio y su diseño

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-17
- **Mensajes**: #138 (2026-12-17, Cal (DM), id `1583006915577909349`), #141 (2026-12-17, Cal (DM), id `1583201233324220638`)
- **Categoría**: Wikidot
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —

## Sugerencia original

> #138: Wikidot Favor de Jack
> #141: Cambiar diseño del wikidot

## Interpretación y necesidad real

Tener las reglas a mano en español, dentro de Bonfyr, con estética propia.

## Estado actual en Bonfyr

wikidot/ (SRD 2014 en español, bestiario, Ctrl+K, tarjetas flotantes, diseño «Índice del erudito», biblioteca privada del DM) en la barra en vivo. Repartido en la cadena #36 → #41 → #44 → #46, ninguno en main.

## Evidencia encontrada en el repositorio

- `wikidot/index.php` (PR #36) — compendio
- `wikidot/assets/wikidot.css` (PR #41) — diseño 03
- En vivo: <https://bonfyr.cl/wikidot/> — en la barra

## Veredicto final

Cumplida. La parte «D&D Beyond propio» sigue en SUG-021.

---

# SUG-015 — Pantalla de inicio por secciones y botón «Tiendas»

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-28
- **Mensajes**: #151 (2026-12-28, Cal (DM), id `1587257955039056054`), #152 (2026-12-28, Cal (DM), id `1587257982016553134`)
- **Categoría**: Navegación
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —

## Sugerencia original

> #151: Pantalla de inicio hacer secciones no todos los botones de una.
> #152: Añadir boton de "Tiendas"

## Interpretación y necesidad real

Que el inicio no sea un muro de botones.

## Estado actual en Bonfyr

En vivo: pestañas Personaje / Gremio / Biblioteca / Taberna y sección Tiendas con buscador. Es el PR #56 (abierto).

## Evidencia encontrada en el repositorio

- `index.php` (PR #56) — lista única de pestañas
- En vivo: <https://bonfyr.cl/> — pestañas y Tiendas

## Veredicto final

Cumplida. Fusionar #56.

---

# SUG-016 — Buff de Blood Hunter: todos los estilos de combate

- **Autor original**: Cal (DM)
- **Fecha**: 2026-09-11
- **Mensajes**: #104 (2026-09-11, Cal (DM), id `1548036496110395442`)
- **Categoría**: Reglas de la casa
- **Estado actual**: IMPLEMENTADA · despliegue: producción
- **Prioridad**: -
- **Complejidad**: -
- **Valoración general**: —
- **Reacciones en Discord**: 1

## Sugerencia original

> #104: Buffear blood hunter: todos los estilos de combate

## Interpretación y necesidad real

Regla de la casa para la clase Blood Hunter.

## Estado actual en Bonfyr

En el reglamento en vivo hay un Buff «Desbloquenado Estilo Combate» (parche v1.9). El título tiene una errata («Desbloquenado»). Es dato vivo (regulations.json), no está en Git.

## Evidencia encontrada en el repositorio

- En vivo: <https://bonfyr.cl/regulaciones/> — Buff en vivo

## Veredicto final

Cumplida como regla. Corregir la errata desde el editor de Regulaciones.

---

# SUG-017 — Enciclopedia del mundo para jugadores (wiki de lore)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-28
- **Mensajes**: #150 (2026-12-28, Cal (DM), id `1587184794071204034`)
- **Categoría**: Lore y mundo
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P1
- **Complejidad**: M
- **Valoración general**: 8.1 (U9 I9 V8 F6 C9 M6)

## Sugerencia original

> #150: Hacer una wiki del mundo por que soy wn y se me olvidan cosas

## Interpretación y necesidad real

«Hacer una wiki del mundo porque soy wn y se me olvidan cosas»: necesidad de consultar quién es quién, qué pasó, dónde y qué relación hay. La pide el propio DM, así que la usarían jugadores y DM. Interpretación mía: no es una wiki en blanco, es juntar lo que ya está repartido.

## Estado actual en Bonfyr

La información existe pero está dispersa o cerrada: (1) timetoplay/ es una «Wiki de Waterdeep» estática, escrita a mano en HTML y **solo para el admin**; (2) Archivos tiene personajes, NPC, relaciones y misiones; (3) Crónicas tiene los acontecimientos; (4) el Mapa tiene «La ciudad» con distritos y lugares; (5) la biblioteca de Wikidot tiene fichas «Varios». No hay una vista única, ni búsqueda que cruce todo, ni páginas de facciones/lugares para jugadores.

## Evidencia encontrada en el repositorio

- `timetoplay/index.php:23` (main) — solo admin
- `timetoplay/contenido.php:11` (main) — wiki estática del DM
- `mapa/ciudad.js` (PR #30) — guía «La ciudad»
- `wikidot/assets/consulta.js` (PR #36) — Ctrl+K y tarjetas flotantes reutilizables

## Evaluación técnica

Encaja perfecto con la arquitectura (PHP + JSON con flock, como Crónicas). No necesita tecnología nueva. El riesgo principal es de contenido, no técnico: mezclar secretos del DM con lo público. Por eso la wiki del DM (timetoplay) no se debe abrir tal cual.

## Solución recomendada

«Enciclopedia del Gremio»: entradas tipadas (Lugar, Facción, NPC, Objeto, Concepto) guardadas en un JSON vivo, cada una con visibilidad (pública / solo DM) y enlaces a lo que ya existe (ID de Personaje, evento de Crónicas, lugar del mapa). Las páginas de personaje y evento no se duplican: se enlazan. La búsqueda Ctrl+K de Wikidot se amplía para incluir estas entradas.

Reutiliza: Editor visual de Regulaciones (PR #21), flujo de propuestas de Crónicas, consulta.js de Wikidot, mapa/waterdeep.json, favor_personaje_sql_vigente().

Ampliaciones futuras: Propuestas de jugadores con el flujo de Crónicas; migrar secciones de timetoplay marcándolas «solo DM»; enlace desde eventos de Crónicas y marcadores del mapa; «Lo último que pasó» en la portada.

## MVP

enciclopedia/index.php con lista + ficha de entrada; tipos Lugar y Facción; edición solo admin con el editor visual de Regulaciones; búsqueda por nombre; enlaces a Archivos y Crónicas. Sin migración (JSON vivo en enciclopedia/data/ con su regla Nginx).

## Dependencias y riesgos

- Dependencias: Regla Nginx nueva. Recomendable tener fusionada la cadena de Wikidot (#36→#46) para reutilizar la búsqueda.
- Riesgos: Filtrar spoilers si la visibilidad no se aplica en el servidor; contenido que nadie mantiene. Mitigación: visibilidad comprobada en PHP, nada público por defecto.

## Criterios de aceptación

- [ ] Un jugador sin sesión ve solo entradas públicas; una entrada «solo DM» da 403 aunque se pida por API.
- [ ] Buscar el nombre de un lugar desde Ctrl+K devuelve su entrada.
- [ ] Una entrada de Facción enlaza a los personajes de Archivos que la tienen, sin copiar sus datos.
- [ ] El JSON vivo queda fuera de Git y de los paquetes (datos-vivos.txt) y su carpeta da 403/404 desde el navegador.

## Veredicto final

La mejor oportunidad de la auditoría: la pide el DM, resuelve olvidos de todos y casi todo el material ya existe.

---

# SUG-018 — Tablas oficiales de críticos y pifias (y tirarlas desde Dados)

- **Autor original**: Miembro A
- **Fecha**: 2026-08-25
- **Mensajes**: #85 (2026-08-25, Miembro A, id `1541884712115507344`), #31 (2024-12-15, Cal (DM), id `1317697361929179197`), #33 (2025-01-29, Cal (DM), id `1333990902875815936`), #47 (2025-05-12, Miembro E, id `1371282912137187360`), #62 (2026-03-02, Cal (DM), id `1477864970883563550`), #64 (2026-03-06, Cal (DM), id `1479288729654001765`), #82 (2026-08-17, Cal (DM), id `1538734845256273961`), #103 (2026-09-07, Cal (DM), id `1546312094654275584`), #105 (2026-10-29, Cal (DM), id `1565410675277172817`)
- **Categoría**: Reglas de la casa
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P1
- **Complejidad**: S
- **Valoración general**: 8.1 (U8 I7 V9 F8 C9 M8)
- **Reacciones en Discord**: 6

## Sugerencia original

> #85: hacer oficial las pifias del cal
> #31: Buffear Pifia de 4 y 6
> #33: Buffer critico de 4-6 para enemigos sin armas
> #47: Sugerencia para efecto critico de "Rotura de Armadura" En vez de ser un -5 al Ac por todo el combate, que sea de la siguiente forma  Reduce el AC en 1d4 + 1  En los siguientes turnos, al final del turno de aquel que recibió la Rotura de defensa, recupera 1 AC que haya perdido por este efecto
> … y 5 mensaje(s) más.

## Interpretación y necesidad real

Es el tema que más vuelve (9 mensajes entre dic-2024 y oct-2026, casi todos de Cal): la mesa usa críticos y pifias propias («las pifias del Cal») y efectos como «Rotura de armadura» o «Desarme», pero no están escritas en un lugar oficial. «Hacer oficial las pifias del cal» (💖) pide exactamente eso. Las propuestas concretas (pifia de 4 y 6, crítico 4–6 sin armas, el 20 de 20, pifias de magia, pifia de smite contra uno mismo) son decisiones de mesa.

## Estado actual en Bonfyr

El lanzador avisa a Discord de un 20 o un 1 natural, pero no hay ninguna tabla de críticos ni pifias en la web. El reglamento en vivo no tiene regla de críticos ni de pifias (solo menciones de pasada). Regulaciones ya tiene editor, categorías y pestañas Buff/Nerf/Baneo.

## Evidencia encontrada en el repositorio

- `rolldice/jack-features.js:111` (main) — aviso de 20/1 natural
- `regulaciones/data/regulations.semilla.json` (main) — sin reglas de pifia
- En vivo: <https://bonfyr.cl/regulaciones/> — sin críticos ni pifias

## Evaluación técnica

Lo difícil no es técnico: es que Cal cierre las tablas (hay 👎2 en «Buffear pifia de 4 y 6», así que conviene votarlas). Publicarlas es contenido en Regulaciones (cero código). Tirar la tabla desde Dados es pequeño: reutiliza el motor y el aviso de Discord existentes.

## Solución recomendada

Paso 1 (contenido): una regla «Críticos y pifias de la casa» con tablas d20 por tipo (arma, sin armas, magia) en Regulaciones. Paso 2 (código): al sacar 20 o 1 natural, Dados ofrece «Tirar en la tabla» y muestra el efecto (y lo manda a Discord si está activado).

Reutiliza: Regulaciones (editor y categorías), rolldice/jack-features.js (detección de 20/1), includes/discord.php.

Ampliaciones futuras: Tablas editables como datos (JSON) para que Dados las lea; efectos con duración (p. ej. Rotura de armadura: −(1d4+1) CA que se recupera de a 1).

## MVP

Solo el paso 1: las tablas publicadas y enlazadas desde Dados.

## Dependencias y riesgos

- Dependencias: Decisión de Cal sobre el contenido de las tablas.
- Riesgos: Volver a discutir reglas en la web: que la web muestre solo lo aprobado por Cal.

## Criterios de aceptación

- [ ] Existe en Regulaciones una regla con las tablas aprobadas, visible sin sesión.
- [ ] Con el paso 2: un 1 natural en 1d20 muestra «Tirar en la tabla» y el resultado sale de la tabla publicada.
- [ ] Una tirada normal no muestra el botón.

## Veredicto final

Ganancia rápida de verdad: mucho uso en mesa, casi sin desarrollo. Bloqueada solo por decidir las tablas.

---

# SUG-019 — Proponer y registrar reglas de la casa desde la web

- **Autor original**: Propuesta del auditor (derivada)
- **Fecha**: 2025-01-16
- **Mensajes**: —
- **Relacionados**: #108 (2026-11-07, Miembro A, id `1568445190832787487`), #38 (2025-03-09, Miembro A, id `1348123585461358644`), #49 (2025-05-31, Miembro E, id `1378185060922036224`), #79 (2026-07-12, Miembro E, id `1525712042219143329`), #110 (2026-11-07, Cal (DM), id `1568445267831951462`), #109 (2026-11-07, Miembro A, id `1568445204850278455`), #111 (2026-11-07, Miembro A, id `1568445278107992104`), #32 (2025-01-16, Miembro E, id `1329286557403713547`), #65 (2026-05-04, Cal (DM), id `1500905724816130068`), #50 (2025-06-26, Miembro G, id `1387603977352511610`)
- **Categoría**: Reglas de la casa
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P2
- **Complejidad**: M
- **Valoración general**: 7.3 (U7 I7 V8 F6 C9 M7)

## Sugerencia original

> #108: Traer bufeos de la nueva version
> #38: Buffear silvery bards
> #49: Buffear el dote Martial Adept para que sean 2 dados en vez de 1
> #79: Bufear el dote "Medium Armor Master" añadiendole un bono de + 1 a DEX o FUE   Los beneficios que tiene pueden ser interesantes de usar, dándole un nicho interesante a las armaduras medias, pero por si solo es algo difícil de usar bien.  Ya que, si estás usando armadura media lo más seguro es que una de tus stats principales es fuerza, a su vez que tienes un poco de destreza.  Y tener este dote por
> … y 6 mensaje(s) más.

## Interpretación y necesidad real

Propuesta mía a partir del patrón: más de un tercio de las sugerencias reales son cambios de reglas (Silvery Barbs, dotes, paladines, monjes, caída, Tasha…). Se discuten en Discord y se pierden. La necesidad es un proceso: proponer → votar → decidir → registrar.

## Estado actual en Bonfyr

La mitad final existe: Regulaciones tiene pestañas Reglas/Buffs/Nerfs/Baneos y Patch Notes editables. Falta la mitad inicial (proponer y ver el estado de cada propuesta).

## Evidencia encontrada en el repositorio

- `regulaciones/data/regulations.semilla.json` (main) — pestañas buff/nerf/ban
- `regulaciones/parches.php` (main) — Patch Notes
- `cronicas/propuestas.php` (main) — patrón de propuestas reutilizable

## Evaluación técnica

Encaja con el patrón de propuestas de Crónicas (FavorMeta + bandeja del DM), sin migración. El voto puede quedarse en Discord al principio.

## Solución recomendada

Botón «Proponer un cambio» en Regulaciones: tipo (buff/nerf/baneo/regla), regla afectada, propuesta, motivo. El DM la ve en una bandeja, la aprueba (crea o edita la regla y una nota de parche) o la rechaza con motivo. Lista pública de propuestas con su estado.

Reutiliza: cronicas/propuestas.php (FavorMeta), regulaciones/api.php, includes/discord.php.

Ampliaciones futuras: Votos 👍/👎 por cuenta; publicar la propuesta en un canal de Discord; enlazar la regla aprobada con su propuesta.

## MVP

Formulario + bandeja del DM + lista de estados. Sin votos.

## Dependencias y riesgos

- Dependencias: Ninguna técnica.
- Riesgos: Ruido y bromas en el formulario (el canal de Discord tiene muchas). Mitigación: requiere sesión y solo el DM publica.

## Criterios de aceptación

- [ ] Un jugador con sesión envía una propuesta y la ve como «Pendiente».
- [ ] El DM la aprueba y aparece en la pestaña correspondiente + entrada en Patch Notes.
- [ ] Sin sesión no se puede enviar (403) y la API exige CSRF.

## Veredicto final

Útil y barato; ordena la fuente principal de sugerencias. No urgente.

---

# SUG-020 — Calidad de la piel con tirada de desollar (piel «exquisita»)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-18
- **Mensajes**: #142 (2026-12-18, Cal (DM), id `1583283956651130961`)
- **Categoría**: Tiendas
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P2
- **Complejidad**: S
- **Valoración general**: 7.4 (U6 I6 V9 F8 C9 M8)

## Sugerencia original

> #142: Implementar la ezquisita piel con tirada de dado

## Interpretación y necesidad real

Que la calidad de una piel salga de una tirada (con una categoría superior «exquisita»), no solo del criterio del DM.

## Estado actual en Bonfyr

Caza de Pieles está en vivo con carteles, compra y trofeos. La calidad existe (Destrozada → Excelente, con multiplicador de precio), pero la elige quien ofrece/tasa; no hay tirada ni categoría «Exquisita». Los productos de la tienda hablan de «tiradas de desollar» que la web no hace.

## Evidencia encontrada en el repositorio

- `includes/caza.php:40` (PR #37) — calidades fijas sin tirada
- `tiendas/cazadepieles/productos.json` (PR #37) — objetos que mejoran la tirada

## Evaluación técnica

Pequeño: una tirada d20 + modificador (y ventaja si el inventario tiene el cuchillo de desollar) que propone la calidad; el DM confirma. Sin BD nueva.

## Solución recomendada

Al ofrecer una pieza, botón «Tirar para desollar»: d20 + mod (el jugador lo escribe) con ventaja si tiene la herramienta; tabla de resultados → calidad propuesta; el DM la ve y puede corregir.

Reutiliza: includes/caza.php, motor de Dados.

Ampliaciones futuras: Leer el modificador de la hoja importada; usar el motor 3D de Dados.

## MVP

Tirada + tabla + nueva calidad «Exquisita» (×2, por ejemplo) guardada en la oferta.

## Dependencias y riesgos

- Dependencias: Tabla de resultados decidida por Cal.
- Riesgos: Trampas (repetir la tirada): guardar la tirada con la oferta y permitir una sola.

## Criterios de aceptación

- [ ] Una oferta guarda la tirada y la calidad resultante; no se puede tirar dos veces para la misma pieza.
- [ ] Con la herramienta en el inventario la tirada es con ventaja.
- [ ] El DM puede cambiar la calidad antes de pagar.

## Veredicto final

Buena relación valor/esfuerzo; completa una tienda que ya gusta.

---

# SUG-021 — «D&D Beyond propio»: hoja viva, creador y texto editable con el original

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-17
- **Mensajes**: #137 (2026-12-17, Cal (DM), id `1583006668269289584`), #146 (2026-12-20, Cal (DM), id `1584256053653016660`)
- **Categoría**: Fichas
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: rama (PR abierto)
- **Prioridad**: P2
- **Complejidad**: XL
- **Valoración general**: 6.7 (U9 I8 V6 F3 C7 M4)

## Sugerencia original

> #137: DndBeyond Favor de Jack?
> #146: En la ficha online poder tú modificar el texto de las habilidades y conjuros. Pero habiendo un botón para ver el texto original.

## Interpretación y necesidad real

Una ficha online que calcule sola y donde el jugador pueda reescribir el texto de sus habilidades y conjuros sin perder el original (#146: «habiendo un botón para ver el texto original»).

## Estado actual en Bonfyr

Hay hoja de ruta de 6 fases aprobada por Cal. Fase 1 (Consulta rápida) hecha en #36. Fase 2 (Hoja viva) con modelo y prototipo fuera del repositorio; Fase 3 (Creador) con prototipo v7 en archivos del proyecto y solo creador/biblioteca.php en #36. Ninguna guarda en la cuenta todavía. La hoja actual (hoja.php) muestra lo importado, no permite reescribir textos.

## Evidencia encontrada en el repositorio

- `archivosdelgremio/hoja.php` (main) — hoja de solo lectura
- `creador/biblioteca.php` (PR #36) — datos para el creador

## Evaluación técnica

Es el proyecto más grande del repositorio y el de mayor riesgo de mantenimiento (reglas 5e, cálculos, datos). El #146 es barato si se diseña dentro de la hoja viva: guardar «texto propio» al lado de la referencia al texto del SRD, nunca sobrescribirlo.

## Solución recomendada

Seguir la hoja de ruta existente, pero cerrando la Fase 2 antes de abrir más frentes. Para el #146: tabla aditiva de personalizaciones (PersonajeTexto: personaje, tipo, clave de la regla, texto propio, fecha) y un botón «Ver original» que lee wikidot/data.

Reutiliza: PersonajeFicha, wikidot/data/*.json, favor_personaje_puede_editar().

Ampliaciones futuras: Resto de fases 2–6 de la hoja de ruta.

## MVP

En hoja.php, para cada rasgo/conjuro importado: «Editar mi versión» / «Ver original». Solo el dueño o el DM.

## Dependencias y riesgos

- Dependencias: Fusionar la cadena de Wikidot; decisión de Cal sobre el modelo de la hoja viva (pendiente desde 2026-12-20).
- Riesgos: Alcance infinito; divergencia entre texto propio y reglas. Migración nueva (013+) con respaldo.

## Criterios de aceptación

- [ ] El dueño guarda su texto; el original sigue disponible con un clic.
- [ ] Otro jugador no puede editarlo (403).
- [ ] Borrar la personalización vuelve al texto original.

## Veredicto final

Vale la pena, pero como proyecto por fases y con la Fase 2 como única prioridad del bloque.

---

# SUG-022 — Archivos del Gremio cómodo en el celular

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-18
- **Mensajes**: #143 (2026-12-18, Cal (DM), id `1583593656131264687`)
- **Categoría**: Archivos
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P2
- **Complejidad**: S
- **Valoración general**: 7.7 (U7 I7 V9 F7 C9 M8)

## Sugerencia original

> #143: En celular mejorar la visual del archivo.

## Interpretación y necesidad real

La mayoría consulta desde el teléfono en la mesa; Archivos es lo que más se abre.

## Estado actual en Bonfyr

archivosdelgremio/style.css tiene 30 reglas @media, pero el historial de Git no muestra ninguna pasada de diseño móvil de Archivos después del pedido (18-12-2026); las últimas son de octubre (barra común, móvil de Dados/Regulaciones/Inventario). Los PR #38/#54/#55/#57/#58 cambian mucho Archivos y no he comprobado su vista móvil en un teléfono real.

## Evidencia encontrada en el repositorio

- `archivosdelgremio/style.css` (main) — 30 reglas @media

## Evaluación técnica

Pequeño si se hace después de fusionar la cadena de Archivos (#32→#58); antes sería trabajo doble.

## Solución recomendada

Pasada de diseño móvil a 390 px y 360 px de índice, folio, Mesa del Archivero y Estadísticas, con capturas antes/después y una prueba Playwright de desbordamiento horizontal.

Reutiliza: herramientas/pruebas (Playwright), favor-ui.

Ampliaciones futuras: Folio en una columna con pestañas; modo «mesa de juego» con lo esencial.

## MVP

Sin desbordamiento horizontal y botones de ≥ 44 px en índice y folio.

## Dependencias y riesgos

- Dependencias: Fusionar la cadena de PR de Archivos.
- Riesgos: Romper la estética aprobada: capturas para Cal antes de subir.

## Criterios de aceptación

- [ ] A 390 px no hay scroll horizontal en índice, folio y Mesa del Archivero.
- [ ] Los botones principales miden al menos 44 × 44 px.
- [ ] Cal aprueba las capturas.

## Veredicto final

Barato y de uso diario. Hacerlo justo después de consolidar Archivos.

---

# SUG-023 — Encargos: conseguir objetos a cambio de dinero u objetos

- **Autor original**: Miembro A
- **Fecha**: 2024-01-14
- **Mensajes**: #1 (2024-01-14, Miembro A, id `1195964272757461134`)
- **Categoría**: Tablón
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: M
- **Valoración general**: 6.1 (U6 I5 V7 F5 C8 M6)

## Sugerencia original

> #1: Encargos:buscar una cantidad de objetos (en partidas) a cambio de dinero o items

## Interpretación y necesidad real

Misiones de recolección con recompensa, además de las misiones narrativas.

## Estado actual en Bonfyr

El Tablón publica misiones con recompensa (texto y monedas con pago automático al completar) y avisa en Discord. Caza de Pieles ya hace «encargos de Mathius» con entrega y compra. Lo que falta es genérico: entregar un objeto concreto del Inventario y recibir la recompensa en objetos.

## Evidencia encontrada en el repositorio

- `includes/tablon.php:111` (main) — recompensas
- `includes/recompensas.php` (main) — pago automático
- `includes/caza.php:38` (PR #37) — encargos con entrega

## Evaluación técnica

La mecánica de entrega de Caza de Pieles se puede generalizar, pero toca dinero e inventario: usar includes/compras.php y una sola transacción.

## Solución recomendada

Tipo de misión «Encargo» con lista de objetos pedidos; el jugador entrega desde su Inventario; el DM confirma; pago con el motor de recompensas (monedas u objeto).

Reutiliza: Tablón, includes/recompensas.php, includes/compras.php, flujo de ofertas de caza.php.

Ampliaciones futuras: Entrega verificada desde el Inventario y recompensa en objetos.

## MVP

Publicar encargos como misión normal con etiqueta «Encargo» y recompensa en texto (ya posible hoy, sin código).

## Dependencias y riesgos

- Dependencias: Ninguna.
- Riesgos: Duplicar dinero u objetos si no es atómico.

## Criterios de aceptación

- [ ] Entregar un objeto lo quita del Inventario y la recompensa entra una sola vez.
- [ ] Deshacer desde el panel del DM restaura ambas cosas.

## Veredicto final

La necesidad ya se cubre a mano; automatizarla es secundario.

---

# SUG-024 — Imagen propia para objetos del Inventario

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-19
- **Mensajes**: #145 (2026-12-19, Cal (DM), id `1583765911259578409`)
- **Categoría**: Inventario / personaje
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: S
- **Valoración general**: 7.2 (U6 I5 V9 F8 C9 M8)

## Sugerencia original

> #145: Inventario añadir imagen del objeto

## Interpretación y necesidad real

Ver el objeto, no solo su nombre.

## Estado actual en Bonfyr

InventarioItem ya tiene ImageUrl: el formulario acepta «Imagen propia» como enlace o ruta, y las compras copian la imagen del producto. Sin imagen se usa la de su categoría. Lo que falta: subir una imagen desde el teléfono y elegir una del catálogo (tiendas, Armas y Armaduras) sin copiar rutas a mano.

## Evidencia encontrada en el repositorio

- `inventario/index.php:265` (main) — campo de imagen
- `includes/compras.php:134` (main) — la compra copia la imagen
- `includes/assets.php:60` (main) — rutas permitidas

## Evaluación técnica

Subida con GD→WebP ya existe en otros módulos; selector de catálogo = leer productos.json y armamento.json.

## Solución recomendada

Botón «Subir imagen» (WebP ≤ 512 px en media/items/) y «Elegir del catálogo» con buscador.

Reutiliza: includes/imagenes.php, armeria/img/armas, media/shops.

Ampliaciones futuras: Subida propia con su regla de tamaño y limpieza.

## MVP

Elegir del catálogo (sin subidas, sin nuevas carpetas).

## Dependencias y riesgos

- Dependencias: Fusionar #33 (Inventario) primero para no chocar.
- Riesgos: Espacio en disco y contenido inapropiado en subidas: límite de tamaño y solo dueño/DM.

## Criterios de aceptación

- [ ] Elegir «Espada larga» del catálogo guarda su imagen en el objeto.
- [ ] Una subida de más de 2 MB o que no sea imagen se rechaza.

## Veredicto final

Mejora de calidad de vida barata, sobre todo el selector de catálogo.

---

# SUG-025 — Pantallas de carga con consejos (y «Limpa comiendo maní»)

- **Autor original**: Miembro A
- **Fecha**: 2026-11-23
- **Mensajes**: #119 (2026-11-23, Miembro A, id `1574556585639022683`), #118 (2026-11-23, Cal (DM), id `1574551684007600280`)
- **Categoría**: Experiencia
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: S
- **Valoración general**: 6.5 (U4 I5 V9 F8 C8 M8)
- **Reacciones en Discord**: 1

## Sugerencia original

> #119: Añadir consejos en las pantallas de carga
> #118: En las pantallas de carga un Limpa comiendo mani

## Interpretación y necesidad real

Aprovechar la espera para enseñar reglas o curiosidades y dar personalidad (el #118 pide una ilustración concreta de un personaje).

## Estado actual en Bonfyr

Hay pantallas de carga por módulo (vela del Memorial, portada de Crónicas, animación de Banca) pero no un componente común ni consejos. En el traspaso de Codex las «pantallas de carga personalizadas» quedaron fuera de alcance.

## Evidencia encontrada en el repositorio

- `cronicas/index.php:78` (main) — portada de Crónicas
- `archivosdelgremio/memorial/libro.js:174` (PR #32) — vela del Memorial

## Evaluación técnica

Los consejos pueden salir gratis del resumen de cada regla de Regulaciones. La ilustración de Limpa es arte que tiene que aportar Cal.

## Solución recomendada

Componente común «Consejo del gremio» (una línea al azar de una lista + resúmenes de Regulaciones) que usan los cargadores existentes. No añadir esperas artificiales.

Reutiliza: regulations.json (summary), cargadores actuales.

Ampliaciones futuras: Ilustraciones animadas (Limpa) si Cal las aporta.

## MVP

Consejo aleatorio en los cargadores ya existentes.

## Dependencias y riesgos

- Dependencias: Ninguna.
- Riesgos: Hacer la web más lenta: el consejo solo aparece si la carga ya dura.

## Criterios de aceptación

- [ ] Durante una carga existente se ve un consejo distinto en cada visita.
- [ ] No aumenta el tiempo de carga.

## Veredicto final

Detalle simpático; hacer solo si sobra tiempo.

---

# SUG-026 — Botón «Ir al inicio» al cambiar la contraseña

- **Autor original**: Cal (DM)
- **Fecha**: 2026-08-25
- **Mensajes**: #86 (2026-08-25, Cal (DM), id `1541944172968419448`)
- **Categoría**: Cuenta
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: XS
- **Valoración general**: 7.5 (U5 I4 V10 F10 C10 M10)

## Sugerencia original

> #86: Al hacer el cambio de contraseñas, añadir un boton que te lleve directo al Home

## Interpretación y necesidad real

Tras poner la contraseña nueva (sobre todo la primera vez, con la temporal), el jugador no sabe a dónde ir.

## Estado actual en Bonfyr

La barra común siempre tiene el emblema que lleva al inicio, pero el aviso «Contraseña actualizada.» no ofrece un botón y quien venía obligado desde el login se queda en Mi cuenta.

## Evidencia encontrada en el repositorio

- `cuenta.php:34` (main) — aviso sin botón
- `includes/site.php:204` (main) — enlace al inicio en la barra

## Evaluación técnica

Una línea de HTML. Cuidado: el PR #47 también toca cuenta.php.

## Solución recomendada

En el aviso de éxito, botón «Ir al inicio» (y «Volver a donde estaba» si llegó con ?next=).

Reutiliza: favor_base_path().

Ampliaciones futuras: Redirigir sola tras 3 s cuando el cambio era obligatorio.

## MVP

El botón «Ir al inicio».

## Dependencias y riesgos

- Dependencias: #47.
- Riesgos: Conflicto con #47: hacerlo sobre esa rama o después de fusionarla.

## Criterios de aceptación

- [ ] Tras cambiar la contraseña aparece «Ir al inicio» y lleva a /.
- [ ] Con contraseña incorrecta no aparece.

## Veredicto final

Ganancia rápida trivial.

---

# SUG-027 — Guía de lugares del mundo y rutas de personajes (la «guía turística de Capa Roja»)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-09-01
- **Mensajes**: #91 (2026-09-01, Cal (DM), id `1544169496661467146`)
- **Categoría**: Lore y mundo
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: M
- **Valoración general**: 6.3 (U6 I6 V7 F5 C8 M6)

## Sugerencia original

> #91: Un guia de turistas en que muestre los lugares donde estuvo capa roja

## Interpretación y necesidad real

Ver en el mapa por dónde pasó un personaje (el ejemplo es Capa Roja) y qué ocurrió en cada sitio. Lectura mía: es el cruce mapa × crónica.

## Estado actual en Bonfyr

El mapa en vivo tiene «La ciudad» con distritos y lugares; Crónicas tiene eventos con personajes. Pero un evento no tiene lugar y un lugar no tiene eventos.

## Evidencia encontrada en el repositorio

- `mapa/waterdeep.json` (PR #30) — lugares por distrito
- `cronicas/assets/cronicas.js:250` (main) — eventos sin campo de lugar

## Evaluación técnica

Añadir un campo opcional «lugar» (id de waterdeep.json) a los eventos es pequeño; la vista de ruta es moderada.

## Solución recomendada

Campo «Lugar» en eventos; en el mapa, un lugar muestra sus eventos; en Archivos/Crónicas, «Ver su ruta» pinta en el mapa los lugares de los eventos de un personaje, en orden.

Reutiliza: mapa/ciudad.js, cronicas/lib.php.

Ampliaciones futuras: Ruta animada; lugares fuera de Waterdeep.

## MVP

Campo lugar + lista de eventos en el lugar del mapa.

## Dependencias y riesgos

- Dependencias: SUG-017 (enciclopedia) comparte el concepto de «Lugar».
- Riesgos: Eventos antiguos sin lugar: el campo es opcional.

## Criterios de aceptación

- [ ] Un evento con lugar aparece al abrir ese lugar en el mapa.
- [ ] «Ver su ruta» muestra solo eventos publicados.

## Veredicto final

Buena idea mal planteada como «guía turística»; hacerla junto a la enciclopedia.

---

# SUG-028 — Tablón de misiones visible en Roll20

- **Autor original**: Cal (DM)
- **Fecha**: 2026-11-23
- **Mensajes**: #116 (2026-11-23, Cal (DM), id `1574550847562711213`)
- **Categoría**: Integraciones
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: DESCARTAR
- **Complejidad**: L
- **Valoración general**: 3.5 (U5 I4 V2 F2 C4 M2)

## Sugerencia original

> #116: Que en el roll20 se puedan ver las misiones del tablon de la pagina

## Interpretación y necesidad real

Ver las misiones sin salir de la mesa virtual.

## Estado actual en Bonfyr

El Tablón ya publica cada misión en Discord (evento «misiones») y ahora exige sesión. Roll20 solo se enlaza.

## Evidencia encontrada en el repositorio

- `tablon/api.php:89` (main) — aviso a Discord
- `docs/ARQUITECTURA.md` (main) — solo enlaces

## Evaluación técnica

Según la documentación de Roll20, los scripts Mod requieren suscripción Pro y no pueden hacer peticiones HTTP, así que Roll20 no puede leer el Tablón por sí mismo. Habría que copiar a mano o con un programa externo, frágil y contra lo que permite la plataforma.

## Solución recomendada

No integrar. Alternativa barata: botón «Copiar para Roll20» que genera el texto/imagen del cartel para pegarlo en un handout, y usar el aviso de Discord que ya existe.

Reutiliza: tablon/tablon.js.

Ampliaciones futuras: Exportar el cartel como imagen.

## MVP

Botón «Copiar cartel» (texto) en cada misión.

## Dependencias y riesgos

- Dependencias: Ninguna.
- Riesgos: Integración real: coste (Pro) y mantenimiento alto.

## Criterios de aceptación

- [ ] «Copiar cartel» copia título, recompensa y descripción en texto plano.

## Veredicto final

Descartar la integración; como mucho el botón de copiar (XS).

---

# SUG-029 — Cartas del Favor de Jack (mazo propio y cartas de personaje con fusiones)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-01-01
- **Mensajes**: #60 (2026-01-01, Cal (DM), id `1456114269996454022`), #51 (2025-09-28, Cal (DM), id `1421651608290201630`), #52 (2025-09-28, Cal (DM), id `1421652705344098304`), #53 (2025-09-28, Miembro B, id `1421974791501516953`), #61 (2026-01-12, Miembro G, id `1460074041095491746`)
- **Categoría**: Juegos y cartas
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P4
- **Complejidad**: M
- **Valoración general**: 5.3 (U4 I5 V7 F5 C7 M5)
- **Reacciones en Discord**: 1

## Sugerencia original

> #60: Hacer un deck de cartas del Favor de jack - Per-favore
> #51: Hacer cartas yugioh y Fusiones con Chat GPT
> #52: Transformaciones: Ritual Allon Monstruo XYZ Allon: Cartas De equipo: Pluma Keigo Allon Extra Deck: con formas
> #53: tu jurai que Allon podria ser un arquetipo de mazo completo
> … y 1 mensaje(s) más.

## Interpretación y necesidad real

Cal propone un mazo del Favor de Jack y cartas «tipo Yu-Gi-Oh» de personajes con transformaciones y fusiones (el ejemplo es Allon). El #61 pide una carta para su personaje. Es coleccionismo y orgullo de personaje, no una mecánica de la campaña.

## Estado actual en Bonfyr

Existen dos juegos de cartas propios en vivo: Tarot de Per-Favore (PR #45) y «El Ante de los Dragones» en /dragones/, que **no está en el repositorio** (solo en el servidor). No hay cartas de personaje.

## Evidencia encontrada en el repositorio

- `tarot/js/app.js` (PR #45) — mazo propio
- En vivo: <https://bonfyr.cl/dragones/> — juego de cartas en vivo, fuera de Git

## Evaluación técnica

Una «carta de personaje» generada con datos de Archivos (retrato, clase, nivel, atributos) es un SVG/Canvas sin BD. Reglas de combate y fusiones entre cartas sería un juego nuevo entero. Evitar copiar el marco, nombres o mecánicas de Yu-Gi-Oh: diseño propio.

## Solución recomendada

«Carta del aventurero»: botón en el folio que genera una carta descargable con diseño propio a partir del expediente.

Reutiliza: Archivos (expediente, historial de retratos), «Descargar retrato» del PR #38.

Ampliaciones futuras: Variantes (versiones históricas = «formas»); álbum del gremio.

## MVP

Carta PNG descargable desde el folio con retrato, nombre, clase, nivel y 6 atributos.

## Dependencias y riesgos

- Dependencias: Poner /dragones/ en Git (OPO-01).
- Riesgos: Crecer hacia un juego completo sin uso real.

## Criterios de aceptación

- [ ] Desde el folio se descarga una carta con los datos actuales del expediente.
- [ ] Un personaje sin retrato usa su icono.

## Veredicto final

Diversión de bajo coste si se limita a la carta descargable.

---

# SUG-030 — Eras y arcos en la Línea de Tiempo (sucesos sin fecha exacta)

- **Autor original**: Cal (DM)
- **Fecha**: 2026-10-30
- **Mensajes**: #107 (2026-10-30, Cal (DM), id `1565717030127280310`)
- **Categoría**: Crónicas
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: S
- **Valoración general**: 6.7 (U6 I5 V8 F7 C8 M7)

## Sugerencia original

> #107: Y Puede haber crónicas sin fecha específica y que se mida el tiempo en eventos "Arco inicio" "arco capucha roja" "arco de los dioses" y así

## Interpretación y necesidad real

Medir el tiempo por arcos («Arco inicio», «Arco Capucha Roja», «Arco de los dioses») cuando no hay año fiable.

## Estado actual en Bonfyr

Cada evento necesita un año numérico para colocarse; hay líneas paralelas con inicio/fin, que pueden imitar arcos, pero no hay eventos sin fecha ni bandas de arco.

## Evidencia encontrada en el repositorio

- `cronicas/assets/cronicas.js:250` (main) — posición por año obligatoria
- `cronicas/assets/cronicas.js:66` (main) — líneas paralelas

## Evaluación técnica

Cambio aditivo en cronicas.json (campo arco + lista de arcos con orden) y en el dibujo.

## Solución recomendada

Lista de arcos con orden y rango de años opcional; los eventos pueden tener arco y año opcional; sin año se dibujan dentro de la banda de su arco.

Reutiliza: cronicas/lib.php, cronicas.js.

Ampliaciones futuras: Vista «por arcos» tipo capítulos.

## MVP

Bandas de arco de color detrás de la línea principal + filtro por arco.

## Dependencias y riesgos

- Dependencias: Fusionar #28 (Crónicas) antes.
- Riesgos: Romper los eventos existentes: año sigue funcionando igual.

## Criterios de aceptación

- [ ] Un evento sin año pero con arco se muestra dentro de su banda.
- [ ] Los eventos actuales no cambian de posición.

## Veredicto final

Útil para el DM; pequeño.

---

# SUG-031 — Bestiario propio y generador de bloques de estadísticas

- **Autor original**: Miembro E
- **Fecha**: 2025-02-09
- **Mensajes**: #34 (2025-02-09, Miembro E, id `1337964442750550107`), #35 (2025-02-09, Miembro E, id `1337964834985214064`), #5 (2024-02-04, Miembro A, id `1203543353472319549`)
- **Categoría**: Herramientas del DM
- **Estado actual**: PARCIALMENTE IMPLEMENTADA · despliegue: producción
- **Prioridad**: P3
- **Complejidad**: M
- **Valoración general**: 6.0 (U6 I5 V7 F5 C8 M5)

## Sugerencia original

> #34: https://discord.gg/ReNfmdMtUy  Es un link a un servidor donde están probando un bot de discord que te genera statblocks  https://www.instagram.com/reel/DF0jQO5OQnb/?igsh=MTYzandpbm9rb3phOQ==
> #35: Un ejemplo
> #5: bestiario de the wirtcher 3

## Interpretación y necesidad real

Crear monstruos propios con un bloque de estadísticas bonito (el #34–35 muestra un bot que los genera) y, en 2024, tener criaturas de The Witcher 3.

## Estado actual en Bonfyr

Wikidot tiene bestiario SRD con filtros y bloque de estadísticas, y el DM tiene una biblioteca privada de fichas en texto. No hay editor de monstruos con campos.

## Evidencia encontrada en el repositorio

- `wikidot/data/monstruos.json` (PR #36) — bestiario SRD
- `wikidot/herramientas/bestiario.py` (PR #36) — construcción del bestiario
- `docs/WIKIDOT.md` (PR #44) — biblioteca privada del admin

## Evaluación técnica

Un formulario que produzca el mismo JSON que monstruos.json permite reutilizar el dibujo del bloque. El contenido de The Witcher es propiedad de terceros: solo adaptaciones privadas del DM, no publicarlo.

## Solución recomendada

«Criatura propia» en la biblioteca del DM con campos del bloque y vista idéntica al bestiario; visibilidad DM/pública.

Reutiliza: wikidot.js (vistaMonstruo), wikidot/api.php (biblioteca privada).

Ampliaciones futuras: Calcular CR aproximado; enlazar con generador de encuentros (SUG-032).

## MVP

Formulario de criatura + vista de bloque, solo DM.

## Dependencias y riesgos

- Dependencias: Fusionar la cadena de Wikidot.
- Riesgos: Derechos de autor de bestiarios ajenos.

## Criterios de aceptación

- [ ] El DM crea una criatura y se ve con el mismo bloque que las del SRD.
- [ ] Sin sesión de DM no aparece.

## Veredicto final

Útil para los DM; después de la enciclopedia.

---

# SUG-032 — Herramientas del DM: tabla de clima y encuentros aleatorios

- **Autor original**: Miembro B
- **Fecha**: 2024-01-26
- **Mensajes**: #2 (2024-01-26, Miembro B, id `1200475190346383400`), #3 (2024-01-27, Miembro A, id `1200812306695716974`)
- **Categoría**: Herramientas del DM
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P2
- **Complejidad**: M
- **Valoración general**: 7.0 (U7 I6 V8 F6 C8 M7)

## Sugerencia original

> #2: Tabla de clima
> #3: añadir encuentros ramdoms en tus partidas one-shots desde una pequena batalla hasta npc amistosos o vendedores esto lo decide un dado

## Interpretación y necesidad real

Generadores rápidos para improvisar: clima del día y encuentros decididos por dado (combate, NPC amistoso, vendedor), pensados para one-shots.

## Estado actual en Bonfyr

No existe. «clima» solo aparece en textos del SRD. La Fase 5 de la hoja de ruta (herramientas del DM) lo tiene previsto sin empezar.

## Evidencia encontrada en el repositorio

- `wikidot/data/monstruos.json` (PR #36) — criaturas con CR para alimentar encuentros

## Evaluación técnica

Páginas sin BD: tablas en JSON y tiradas con el motor de Dados. Los encuentros pueden filtrar el bestiario por CR y entorno.

## Solución recomendada

«Mesa del DM»: generador de clima por estación (d20) y tabla de encuentros por distrito/entorno que combina monstruos del bestiario, NPC de Archivos y tiendas del mapa.

Reutiliza: Motor de Dados, wikidot/data/monstruos.json, mapa/waterdeep.json.

Ampliaciones futuras: Constructor de encuentros por dificultad (Fase 5); iniciativa.

## MVP

Dos tablas editables por el DM y un botón «Tirar» cada una.

## Dependencias y riesgos

- Dependencias: Cadena de Wikidot fusionada.
- Riesgos: Pocos usuarios (solo DM).

## Criterios de aceptación

- [ ] El DM tira clima y obtiene un resultado de la tabla de la estación elegida.
- [ ] Un encuentro «Combate CR 3» devuelve criaturas del bestiario con ese CR.

## Veredicto final

Buena herramienta para varios DM; tamaño moderado.

---

# SUG-033 — Compatibilidad de armas con dotes (Polearm Master, Armas gemelas…)

- **Autor original**: Miembro E
- **Fecha**: 2025-03-18
- **Mensajes**: #39 (2025-03-18, Miembro E, id `1351407132683141222`), #40 (2025-03-18, Miembro E, id `1351583917701857280`), #41 (2025-03-18, Cal (DM), id `1351571270701158512`)
- **Categoría**: Armas y Armaduras
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P2
- **Complejidad**: S
- **Valoración general**: 7.8 (U7 I6 V9 F9 C9 M8)
- **Reacciones en Discord**: 1

## Sugerencia original

> #39: Permitir la compatibilidad de ciertas armas del drive de "armas y armaduras" con dotes que están hechos para ser usados con varias armas de cierto arquetipo/categoría   Por ejemplo la Naginata que se pueda usar con Polearm Mastery, que es un dote que va de usar lanzas y bastones
> #40: Continuando con mi punto anterior  Hacer una hoja de documento simple, que tenga una hoja para cada dote que tenga efectos con diferentes armas (de los cuales creo que son solo como 3 o 4), y ahí listar las armas que podrían verse compatibles con dichos dotes
> #41: Que las armas que tengan un dote Específico sean aceptados. Ejemplo: Armas Gemelas

## Interpretación y necesidad real

Las armas homebrew del Word (p. ej. Naginata) no dicen con qué dotes funcionan; hoy se discute caso a caso. Se pide una lista oficial por dote.

## Estado actual en Bonfyr

El compendio (185 armas) tiene propiedades, requisitos, notas y atributo de ataque, pero ningún campo de dotes compatibles. El admin ya puede crear propiedades y notas desde la web.

## Evidencia encontrada en el repositorio

- `armeria/data/armamento.json` (main) — existe la Naginata, sin dotes
- `armeria/api.php:220` (main) — el admin crea propiedades
- `instalar/migraciones/001-esquema-inicial.php:297` (main) — tabla de propiedades

## Evaluación técnica

MVP sin código: crear propiedades «Apta: Polearm Master», «Apta: Armas gemelas»… y asignarlas. Después, un filtro «Compatible con dote» y una etiqueta en la ficha del arma.

## Solución recomendada

Etiquetas de dote como propiedades especiales + filtro en el compendio + aviso en la ficha del arma. Cal decide la lista.

Reutiliza: armeria/api.php (propiedad), ArmaPropiedad, ArmaObjetoPropiedad.

Ampliaciones futuras: Enlace al dote en Wikidot con tarjeta flotante.

## MVP

Las propiedades creadas y asignadas desde el admin actual (0 código).

## Dependencias y riesgos

- Dependencias: Decisión de Cal sobre qué armas son compatibles.
- Riesgos: Cambiar armamento.json dispara reimportación: hacerlo desde la web, no editando el JSON.

## Criterios de aceptación

- [ ] Filtrar «Polearm Master» lista la Naginata y las armas de asta aprobadas.
- [ ] La ficha del arma muestra sus dotes compatibles.

## Veredicto final

Ganancia rápida: resuelve discusiones de mesa con casi nada de desarrollo.

---

# SUG-034 — Calendario del mundo y paso del tiempo entre partidas

- **Autor original**: Cal (DM)
- **Fecha**: 2026-08-30
- **Mensajes**: #87 (2026-08-30, Cal (DM), id `1543770798223794278`), #88 (2026-08-30, Cal (DM), id `1543771260327305396`)
- **Relacionados**: #112 (2026-11-07, Miembro G, id `1568445687748759575`)
- **Categoría**: Lore y mundo
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P3
- **Complejidad**: M
- **Valoración general**: 6.3 (U6 I6 V7 F6 C7 M6)

## Sugerencia original

> #87: Si pasa una semana sin partida, que pase una semana en el mundo del rol
> #88: - Time Skip entre partida de 5 dias. - Organizar los pasos de tiempo entre DM's

## Interpretación y necesidad real

Que el tiempo del mundo avance con el real (una semana sin partida = una semana en el mundo, saltos de 5 días) y que los DM se coordinen. El #112 pide eventos locales inventados (p. ej. «Día del pescao con papas»), que encajan en un calendario.

## Estado actual en Bonfyr

No existe fecha del mundo. Crónicas usa años de campaña; Estadísticas documenta que «fecha del mundo» no se registra.

## Evidencia encontrada en el repositorio

- `docs/ESTADISTICAS.md` (PR #54) — datos que faltan registrar

## Evaluación técnica

La regla de tiempo es decisión de mesa. La herramienta es un calendario (año 1495 DR según el canon) con «hoy en el mundo», festividades y sesiones.

## Solución recomendada

Calendario de Harptos simplificado con fecha actual del mundo que el DM avanza (o que avanza sola según la regla elegida), festivos propios y registro de qué DM jugó qué días.

Reutiliza: FavorMeta o JSON vivo, Crónicas.

Ampliaciones futuras: Avance automático; ligar eventos de Crónicas a fechas; reservas de DM.

## MVP

Fecha actual del mundo visible en el Hub + el DM la avanza a mano + lista de festivos.

## Dependencias y riesgos

- Dependencias: Decisión de Cal sobre la regla de tiempo.
- Riesgos: Que nadie lo actualice.

## Criterios de aceptación

- [ ] El Hub muestra la fecha del mundo.
- [ ] El DM la avanza y queda registro.
- [ ] Los festivos del día aparecen.

## Veredicto final

Bueno para la coherencia entre varios DM; después de la enciclopedia.

---

# SUG-035 — Nuevas tiendas temáticas: baratijas «tipo Temu», ropa para rolear, comida y taberna

- **Autor original**: Miembro E
- **Fecha**: 2024-07-28
- **Mensajes**: #11 (2024-07-28, Miembro E, id `1266962459655278623`), #149 (2026-12-28, Cal (DM), id `1587174094078476300`), #102 (2026-09-05, Miembro A, id `1545918693429485670`), #7 (2024-02-05, Miembro A, id `1203904595273977897`), #8 (2024-06-30, Miembro A, id `1256815346086711367`), #9 (2024-07-28, Miembro A, id `1266962124672860193`), #10 (2024-07-28, Miembro D, id `1266962138728235039`), #12 (2024-07-28, Miembro F, id `1266964531670814793`), #13 (2024-07-28, Miembro F, id `1266964563585273906`), #16 (2024-08-08, Miembro F, id `1270900381613953124`), #17 (2024-08-08, Miembro A, id `1270900476153696287`)
- **Categoría**: Tiendas
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P3
- **Complejidad**: S
- **Valoración general**: 6.8 (U5 I5 V9 F8 C9 M7)

## Sugerencia original

> #11: Una lista de ítems knock off con utilidades pequeñas pero relativamente inútiles  Tipo como el equivalente a una tienda mágica pero de Temu
> #149: Tienda de ropa para rolear
> #102: anadir el menu de dungeon meshi
> #7: agregar choripans
> … y 7 mensaje(s) más.

## Interpretación y necesidad real

Tres ideas con el mismo fondo: objetos para rolear que no son de combate. (a) «Tienda mágica de Temu»: baratijas con utilidades pequeñas; (b) ropa para rolear (Cal); (c) las bromas de comida chilena (choripán, churrasco, completos, salchipapas, batidos…) y el «menú de Dungeon Meshi» apuntan, leídas con generosidad, a una carta de taberna y cocina con partes de monstruo. Interpretación mía para (c): son mayormente bromas.

## Estado actual en Bonfyr

Hay 8 tiendas en vivo; ninguna de ropa ni de comida, y no hay baratijas de broma (el Bazar de Scrachy vende equipo 5e y paquetes). El Hub ya tiene una pestaña «Taberna» (juegos).

## Evidencia encontrada en el repositorio

- `includes/tiendas.php` (main) — motor común de tiendas
- `tiendas/bazar/productos.json` (PR #49) — última tienda añadida
- En vivo: <https://bonfyr.cl/mapa/> — 8 tiendas, sin ropa ni comida

## Evaluación técnica

Crear tiendas es barato con el motor común; lo caro es el contenido (catálogo, precios, imágenes). Una sola tienda nueva que mezcle baratijas y ropa tiene más sentido que tres.

## Solución recomendada

Una tienda «de variedades» (ropa, baratijas con efectos menores) y, si Cal quiere, una carta de taberna en la pestaña Taberna que use las partes de Caza de Pieles como ingredientes.

Reutiliza: includes/tiendas.php, tiendas/tienda.js, includes/compras.php, mapa/tiendas.json.

Ampliaciones futuras: Cocina con ingredientes de Caza de Pieles; ropa que cambia la apariencia en el folio.

## MVP

Tienda con productos.json y 20–30 objetos, registrada en mapa/tiendas.json.

## Dependencias y riesgos

- Dependencias: Catálogo de Cal.
- Riesgos: Inflar el número de tiendas sin uso.

## Criterios de aceptación

- [ ] La tienda aparece en el mapa y en la ventana Tiendas.
- [ ] Comprar cobra en Banca y entrega en Inventario en una transacción.

## Veredicto final

Barato si Cal aporta el catálogo; no es prioridad.

---

# SUG-036 — Akinator de personajes

- **Autor original**: Cal (DM)
- **Fecha**: 2026-12-31
- **Mensajes**: #153 (2026-12-31, Cal (DM), id `1588232298153906307`)
- **Categoría**: Juegos y cartas
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P4
- **Complejidad**: M
- **Valoración general**: 5.5 (U4 I5 V7 F5 C7 M6)

## Sugerencia original

> #153: Hacer un akinator de todos los personajes

## Interpretación y necesidad real

Un juego que adivine un personaje del gremio con preguntas («¿es elfo?», «¿está muerto?»).

## Estado actual en Bonfyr

No existe, pero los datos sí: expediente con raza, tipo de raza, clase, nivel, sexo, altura, edad, estado, atributos. Estadísticas muestra que faltan datos en bastantes fichas («calculado con 98 de 141» en un ejemplo de la documentación).

## Evidencia encontrada en el repositorio

- `includes/versiones.php:23` (main) — campos del expediente
- `docs/ESTADISTICAS.md` (PR #54) — «desconocido ≠ 0», datos incompletos

## Evaluación técnica

Técnicamente es un árbol de preguntas en JS sobre el censo que ya sirve Estadísticas (sin BD ni IA). El límite es la calidad de datos: con campos vacíos falla.

## Solución recomendada

Juego en la pestaña Taberna: elige la pregunta que mejor divide a los candidatos; usa solo campos con ≥ 80 % de datos; si duda, pregunta por estado o jugador.

Reutiliza: API base de Estadísticas (includes/estadisticas.php).

Ampliaciones futuras: Aprender preguntas nuevas del DM; incluir NPC.

## MVP

Preguntas sí/no sobre raza, clase, estado y sexo; adivina entre los personajes vigentes.

## Dependencias y riesgos

- Dependencias: Fusionar #54.
- Riesgos: Exponer datos que hoy son privados (atributos de tiradas): usar solo campos públicos del expediente.

## Criterios de aceptación

- [ ] Con datos completos adivina en ≤ 10 preguntas en la mayoría de los casos.
- [ ] No usa datos privados.

## Veredicto final

Juego divertido y barato sobre datos existentes; de paso motiva a completar fichas. Largo plazo.

---

# SUG-037 — Selector de personajes tipo videojuego, con música

- **Autor original**: Cal (DM)
- **Fecha**: 2026-11-26
- **Mensajes**: #122 (2026-11-26, Cal (DM), id `1575337989436080251`)
- **Categoría**: Experiencia
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P4
- **Complejidad**: M
- **Valoración general**: 5.2 (U4 I5 V7 F5 C6 M5)

## Sugerencia original

> #122: Hacer el selector de personajes version pagina con musica y que las imagenes aparezcan: Reactivo y que tenga la musica

## Interpretación y necesidad real

Una pantalla para «elegir personaje» con retratos que reaccionan y música. Falta saber para qué se elige (¿solo vitrina? ¿personaje activo para Dados e Inventario?). Reinterpretación mía: un selector de «personaje activo» que usen todos los módulos sería útil además de bonito.

## Estado actual en Bonfyr

No existe; quedó fuera de alcance en el traspaso de Codex. La Forja de Héroes (selector-estadisticas/) es otra cosa: tiradas de atributos.

## Evidencia encontrada en el repositorio

- `docs/TRASPASO-CODEX-2026-12-14.md` (main) — fuera de alcance

## Evaluación técnica

Sin BD si el personaje activo se guarda en la sesión/localStorage. Reutiliza retratos e historial.

## Solución recomendada

Pantalla «Elige tu aventurero» (personajes propios, retrato grande, tema musical) que fija el personaje activo para Dados, Inventario y Tirada diaria.

Reutiliza: Archivos, historial de retratos, reproductor del Hub.

Ampliaciones futuras: Tema musical por personaje.

## MVP

Vitrina con tus personajes y música, que guarda el activo en localStorage.

## Dependencias y riesgos

- Dependencias: Aclarar con Cal el propósito.
- Riesgos: Música automática molesta: siempre con botón.

## Criterios de aceptación

- [ ] El personaje elegido aparece preseleccionado en Dados e Inventario.

## Veredicto final

Largo plazo; vale más si sirve como «personaje activo».

---

# SUG-038 — Mesa virtual propia («recrear Roll20 en la Banca»)

- **Autor original**: Miembro A
- **Fecha**: 2026-12-23
- **Mensajes**: #147 (2026-12-23, Miembro A, id `1585151846077698200`)
- **Categoría**: Integraciones
- **Estado actual**: PENDIENTE · despliegue: ninguno
- **Prioridad**: P4
- **Complejidad**: XXL
- **Valoración general**: 4.2 (U6 I7 V3 F1 C3 M2)

## Sugerencia original

> #147: recrear el rol 20 en banca online

## Interpretación y necesidad real

Dejar de depender de Roll20. Puede ser broma, pero la necesidad (mesa, mapa y fichas en el mismo lugar) es real.

## Estado actual en Bonfyr

No existe; la hoja de ruta del «D&D Beyond propio» dejó explícitamente fuera un VTT propio (mantener Roll20).

## Evidencia encontrada en el repositorio

- `docs/ARQUITECTURA.md` (main) — Roll20 solo con enlaces

## Evaluación técnica

Un VTT de verdad exige tiempo real (WebSockets), y la arquitectura es PHP sin procesos persistentes en aaPanel: cambio de plataforma. No compite con Roll20 en nada útil.

## Solución recomendada

Si algún día: «tablero sencillo» sin tiempo real: mapa de imagen + fichas arrastrables que guarda el DM y los jugadores ven refrescando cada pocos segundos.

Reutiliza: Archivos (iconos), Mapa (imágenes).

Ampliaciones futuras: Niebla de guerra, medir distancias.

## MVP

Tablero de una escena, fichas de personajes de Archivos, movimiento por el DM.

## Dependencias y riesgos

- Dependencias: Mesa compartida de Dados (Fase 4 de la hoja de ruta).
- Riesgos: Enorme coste y mantenimiento.

## Criterios de aceptación

- [ ] Un jugador ve la posición que dejó el DM en menos de 5 s.

## Veredicto final

No ahora. Experimento solo después de todo lo demás.

---

# Resto de propuestas

Las propuestas fuera del proyecto, descartadas, obsoletas y pendientes de aclaración se registran en [04_DESCARTADAS.md](04_DESCARTADAS.md).
