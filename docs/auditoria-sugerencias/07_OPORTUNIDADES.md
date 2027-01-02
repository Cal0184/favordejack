# Oportunidades detectadas por la auditoría

_Auditoría de sugerencias de la comunidad · corte del archivo: 2026-12-31 · redactada el 2027-01-02_

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

Ideas que **nadie pidió** en el canal y que salen de revisar el código y la web. Se separan de las sugerencias de la comunidad a propósito.

## OPO-01 — Consolidar `main` con lo que está en producción · P0 · M

- **Hallazgo**: `main` termina en el PR #27 (14-12-2026). Hay 30 PR abiertos, muchos encadenados (Archivos #32→#38→#54→#55→#57/#58; Wikidot #36→#41→#44→#46; Dados #34→#42→#50→#51/#52; Mapa y tiendas #30→#37→#48→#49). En vivo están, por lo menos, el Hub (#56), Tarot (#45), Wikidot, Caza de Pieles, Bazar (#49), emblemas de gremios (#48), Biscochos (#31), Estadísticas (#54) y la tirada diaria (#42). El Archivo de Tiradas (#50/#51) no está en vivo.
- **Además**: `/dragones/` («El Ante de los Dragones») responde en producción y no existe en el repositorio.
- **Por qué importa**: CLAUDE.md exige que `main` sea igual al servidor. Hoy cada tarea nueva parte de una base que no es la real, los paquetes acumulados pueden pisar archivos y un error en el servidor no tendría copia en Git.
- **Propuesta**: comparar huellas con `admin/verificar.php` y `herramientas/comparar-servidor.py`; fusionar por cadenas, de la base hacia arriba, solo lo que está en vivo; dejar abiertos los que no (p. ej. #50/#51); abrir un PR que traiga `/dragones/` y cualquier otra carpeta solo del servidor, como se hizo con el PR #27.
- **Aceptación**: `comparar-servidor.py` sin diferencias de código; los PR que siguen abiertos son exactamente los que no están subidos.

## OPO-02 — Errata en el reglamento en vivo · P3 · XS

El Buff «Desbloquenado Estilo Combate» debería decir «Desbloqueando». Se corrige desde el editor de Regulaciones (dato vivo).

## OPO-03 — Responder a cada sugerencia en Discord con su estado · P2 · XS

Con `06_SUGERENCIAS.json` se puede publicar en el canal, una vez, una lista «hecho / en camino / no se hará y por qué». Después, etiquetar cada sugerencia nueva con su ID (SUG-071…). Evita repetir pedidos y muestra que el canal sirve.

## OPO-04 — «Novedades» visibles en el Hub · P2 · S

Las Patch Notes ya existen (`regulaciones/parches.php`). Mostrar las 3 últimas en el Hub (y mandarlas al canal de Discord con el webhook existente) resuelve el problema de descubrimiento: se pidió Silvery Barbs como dote y ya existía; se piden funciones que ya están subidas.

## OPO-05 — Un solo componente de «propuestas con aprobación del DM» · P3 · M

Hoy hay tres flujos parecidos: propuestas de Crónicas (`crp:` en FavorMeta), solicitudes de edición de Archivos (`edpj:`) y, si se hace SUG-019, propuestas de reglas. Unificarlos en una bandeja del DM con un formato común reduce deuda técnica y da al DM un único lugar donde revisar.

## OPO-06 — Campaña «completa tu expediente» · P2 · S

Estadísticas ya calcula cuántos personajes tienen cada dato y la Mesa del Archivero (#57) señala quién no tiene ficha importada. Un aviso al dueño («a tu personaje le falta raza y altura») mejora Estadísticas, la futura enciclopedia y haría viable el Akinator (SUG-036).

## OPO-07 — Exportar retratos como emoji o sticker de Discord · P4 · XS

Respuesta barata al pedido de emojis de personajes (SUG-040): botón del DM que descarga el icono del personaje a 128 × 128 PNG (las miniaturas ya se generan en `media/mini/`). Subirlo a Discord sigue siendo manual.

## OPO-08 — Repetir esta auditoría cada trimestre · P3 · XS

El JSON normalizado conserva los ID de Discord como texto y los ID de propuesta estables. Una nueva exportación del canal se puede cruzar con este archivo para procesar solo los mensajes nuevos.
