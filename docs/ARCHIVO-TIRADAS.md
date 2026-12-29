# Archivo de Tiradas (historial de tiradas de estadísticas)

Recoge cada generación de estadísticas de cada jugador en la tabla `TiradaEstadistica` (migración 012).
Una fila = una generación completa de seis valores, con sus dados originales y **antes** de bonos raciales, dotes u objetos.

## Auditoría de fuentes (2026-12-28)

| Fuente | ¿Tiene tiradas de estadísticas? | Qué se hace |
|---|---|---|
| `admin/data/tirada-diaria.json` (Dados → «Tirada diaria de stats», PR #42) | **Sí.** `historial` = tiradas terminadas; `usuarios[id].pendiente` = tirada lanzada que espera el reroll. Guarda cuenta (`Usuario.ID`), día de Chile, hora UTC, los 4 dados de cada valor, el reroll, la decisión y los finales. | Se importa entera. Es la única fuente real. |
| Forja de Héroes (`selector-estadisticas/`) | No genera tiradas: analiza números que el jugador pega, y los guarda solo en el `localStorage` de su navegador, sin dados, sin fecha y sin cuenta. | No recuperable desde el servidor. |
| Historial de la página Dados (V3) | Tiradas normales (no de estadísticas), en `localStorage` de cada navegador (51 últimas). | Fuera de alcance: no son generaciones de stats y no están en el servidor. |
| Discord (canal «stats») | Solo recibe avisos por webhook; un webhook no puede leer mensajes. | No recuperable sin un bot con permiso de lectura. |
| Fichas de Archivos / Importar ficha PDF | Guardan los valores **finales**, ya con bonos y mejoras. | No sirven: no son las tiradas originales. |
| Base de datos (`instalar/migraciones/001…`) | No hay ninguna tabla de tiradas de estadísticas. | — |

### Qué falta y por qué
- **Todo lo anterior a la tirada diaria** (antes de que se subiera el PR #42): las tiradas se hacían a mano, en Roll20, en papel o en la Forja, y el servidor nunca las guardó.
- **Tiradas diarias más allá de las 500 más recientes**: el JSON guarda como máximo 500 en `historial`. Desde esta actualización cada tirada se copia a la base al momento, así que ya no se pierden; las que hubieran salido del JSON antes de importar no se pueden recuperar (con el ritmo actual no debería haber ninguna).
- **Personaje asociado**: la tirada diaria es por cuenta, no por personaje. `PersonajeID` queda vacío salvo que el admin lo asigne.
- **Tiradas descartadas**: el único descarte que existe es el reroll no usado y el dado más bajo de cada valor; ambos se guardan.

## Cómo funciona
- **Registro automático**: `rolldice/diaria.php` llama a `favor_tiradas_registrar_diaria()` al lanzar (estado `pendiente`) y al decidir el reroll (`completa`). Si la base falla o falta la migración, la tirada no se pierde ni se bloquea: sigue en el JSON y la recoge la siguiente sincronización.
- **Sin duplicados**: clave única `(Fuente, OrigenID)` + `INSERT IGNORE`. Dos tiradas con los mismos números tienen distinto `OrigenID` y son dos filas.
- **Dueño**: `Usuario.ID` (de la tirada) → `Usuario.Jugador`. Nunca por nombre. Si la cuenta o su jugador no existen → `Vinculo='revisar'`.
- **Corrección a mano** (Admin → Archivo de Tiradas → Revisión): fija cuenta y personaje, queda `Vinculo='manual'` y ninguna importación lo pisa.
- **Lotes y reanudación**: cada lote (100) es una petición corta sin sesión abierta. `TiradaSincronizacion.Avance` guarda por dónde va; una ejecución sin avance en 10 minutos aparece como «interrumpida» con botón «Reanudar». Reprocesar es inofensivo.
- **La fuente nunca se modifica.** `Original` guarda el registro tal cual.

## Columnas para quien lea la tabla
`Estado`: `completa` · `pendiente` (falta decidir el reroll; `V1…V6` son los valores sin reroll) · `incompleta` (datos rotos o faltantes; lo que falta queda `NULL`, no se inventa).
`Vinculo`: `auto` · `manual` · `revisar` (no mostrar al jugador).
`Metodo`: `4d6-menor-min8-reroll`.

## Pruebas
`php herramientas/pruebas/archivo-tiradas.php` (base local `bonfyr_pruebas`, en CI).

## Reversión
El código se revierte restaurando los archivos de `version-anterior.zip`. Para quitar también las tablas (solo si se quiere eliminar la función, con respaldo «Exportar todo» antes), en phpMyAdmin:

```sql
DROP TABLE TiradaSincronizacion;
DROP TABLE TiradaEstadistica;
```

No afecta a nada más: la tirada diaria sigue funcionando con su JSON y el historial se puede volver a importar. La versión del esquema queda en 12 (inofensivo).
