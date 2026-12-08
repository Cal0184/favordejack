# Fase 4 · Fusión de gemelos (2026-12-07)

Preparada y ensayada **solo en local**. En producción no se ha fusionado nada: hace falta subir el código, aplicar la migración 004, que el DM marque cada par en «Identidad de personajes» y, para cada par, su confirmación en la pantalla de fusión.

## 1. Qué cambia

| Qué | Dónde |
|---|---|
| Tabla `PersonajeFusion` (diario) y columna `Personaje.FusionadoEn`, vacías | `instalar/migraciones/004-fusion-personajes.php` |
| Servicio de fusión: vista previa, fusionar, reanudar, deshacer | `includes/fusion.php` (nuevo) |
| Pantalla «Fusión de personajes» con vista previa, elecciones y diario | `admin/fusion.php` (nueva); botón «Fusionar…» en los pares marcados «Es el mismo» de `admin/identidad.php`; enlace «Fusiones» en el panel |
| Las listas de personajes ocultan las filas fusionadas (`favor_personaje_sql_vigente()`): Banca (lista, destinos de transferencia, límite de 5), Archivos, Relaciones, Tablón, Crónicas, Inventario, tiendas, Emporio, descuentos, importar ficha, Identidad. Antes de aplicar la 004 la condición es siempre verdadera: nada cambia | `includes/personaje.php` y esos módulos |
| La caché de alias se vacía al fusionar o deshacer | `includes/personaje.php` |

## 2. Cómo funciona una fusión

El DM elige **qué fila se conserva** (en Identidad) y, en la vista previa:
- **Saldo**: el del destino o el del origen. **Nunca se suman.** Si cambia, queda un movimiento de corrección «Fusión #N: saldo elegido por el DM».
- **Lugar en la Banca** (jugador o grupo, visible, orden): el de una de las dos filas.
- Si las dos tienen **expediente** o **ficha importada**: cuál queda a la vista; la otra queda guardada en la fila oculta.

Orden de ejecución (principio 2):
1. Respaldo «Exportar todo» de menos de una hora (si no, el botón no se activa).
2. Diario en `pendiente` y copia de los 4 JSON en `respaldos/fusiones/<id>/`.
3. **Una transacción**: pasan al destino `Movimiento`, `InventarioItem`, `GremioOferta`, `GremioRegistro`, `GremioAlmacen` (procedencia), `MisionPersonaje`, `MisionPago` y `PersonajeRelacion`; expediente y ficha; campos vacíos del destino (descripción, notas, imágenes) se completan con los del origen; saldo elegido; alias origen → destino; `FusionadoEn` en el origen. La fila origen **no se borra**. El diario se actualiza dentro de la misma transacción.
4. El PDF de la ficha sigue a la ficha. Los JSON (`compras`, `pedidos`, `descuentos`, `cronicas`) se cambian uno por uno con el mismo candado que usa su módulo; cada cambio queda en el diario con su huella.
5. Diario → `completa`.

Lo que no se puede mover sin borrar algo (los dos en la misma misión, los dos cobraron la misma misión, una relación entre los propios gemelos, un descuento usado por los dos, los dos en el mismo evento de Crónicas) **se queda en la fila oculta** y se lista en la vista previa y en el informe.

**Si algo falla**: en el paso 3, rollback y diario `fallida` (no cambió nada). En el paso 4, diario `pendiente` con el error y botones **Reanudar** (termina los archivos; repetirlo no duplica nada) o **Deshacer**.

**Deshacer** (principio 3): solo devuelve lo que sigue exactamente como lo dejó la fusión (cada fila por su clave y su ID actual; perfiles, fichas y JSON por huella; saldo si no cambió). Lo que alguien cambió después **no se toca** y aparece como aviso en el informe. Si el saldo cambió, se avisa para revisarlo a mano. Una fusión deshecha no se borra del diario.

Diferencias con el plan: no hay campo para escribir un saldo distinto de los dos (se corrige después en la Banca, como siempre); «Revertir» es el mismo «Deshacer», porque restaurar las copias de los JSON pisaría compras hechas después.

## 3. Pruebas (local)

| Prueba | Resultado |
|---|---|
| `herramientas/pruebas/fusion.php` (datos inventados, par Aria; también en CI) | 35/35: impedimentos; fallo simulado entre base y archivos → `pendiente`, JSON intactos, copia hecha, Reanudar → `completa`; resultado en SQL y JSON; deshacer sin cambios = idéntico; deshacer con saldo y compra cambiados después → 2 avisos y no los pisa; fallo dentro de la transacción → `fallida` sin cambios |
| La misma prueba con el volcado del 12-10 (Alaztor y Dante, en los dos sentidos) | correcta |
| Ensayo completo con el volcado del 12-10: fusionar los 36 gemelos | 36 completas, 34 correcciones de saldo; 204 → 168 filas visibles; pares en Identidad 52 → 15; humo igual que antes (las 5 diferencias de siempre, propias de los datos) |
| Deshacer las 36 | 0 avisos; personajes, movimientos, objetos, misiones, relaciones, expedientes, fichas y alias **idénticos** al volcado original |
| Flujo web como DM (curl): vista previa, fusionar, `hoja.php?id=<origen>` abre el destino (200), deshacer | correcto |
| Código nuevo con la base en versión 3 (sin la 004) | humo 61/61 y la pantalla de fusión pide aplicar la migración |
| `humo.php` (61/61), `migraciones.sh`, `identidad.sh`, `personaje.sh` | correctos |

## 4. Pasos en producción (cuando el dueño lo autorice)

1. Subir el paquete y aplicar la migración 004 en Panel del DM → Migraciones (solo crea la tabla y la columna, vacías).
2. En Identidad de personajes, marcar cada par («Es el mismo» + ID a conservar).
3. Hacer «Exportar todo» y fusionar **un par** desde su botón «Fusionar…». Comprobar Banca, Archivos y la hoja. Si algo no gusta, «Deshacer».
4. Seguir par a par.
