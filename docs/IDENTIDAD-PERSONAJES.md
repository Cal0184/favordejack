# Identidad única de personajes: diagnóstico y diseño

> Objetivo: que **cada personaje tenga una sola identidad**, compartida por todos los módulos, con **versiones históricas** (nivel, clase, ficha, retrato… a lo largo de la campaña).

## 1. Cómo funciona hoy

- La tabla `Personaje` es la identidad: todas las tablas apuntan a `Personaje.ID`. Eso es una buena base.
- Pero **la misma persona de la campaña puede tener dos filas** en `Personaje`:
  - una creada por la **Banca** (IDs `char-<jugador>-<nombre>` históricos, hoy UUID generado en el navegador), que lleva el oro y los movimientos;
  - otra creada por **Archivos del Gremio** o **Importar ficha** (`arch-<28 hex>`), que lleva el expediente (`PersonajePerfil`, `PersonajeFicha`) con `Activo = 0` para no salir en la Banca.
- `includes/estado.php` intenta tratarlas como una sola («gemelos»): agrupa por `Personaje.Nombre` normalizado y solo empareja si hay **exactamente** una fila de Banca y una de Archivos con ese nombre. Si el nombre se repite o se escribió distinto, no las une.

### Cifras (volcado 12-10-2026)

| Dato | Valor |
|---|---|
| Filas en `Personaje` | 204 |
| Pares con el mismo nombre (una fila de Archivos + una de Banca) | **36** (72 filas para 36 personajes) |
| Movimientos de Banca que apuntan a una fila «gemela» | 37 de 123 |
| Filas activas en Banca sin expediente | 61 |
| Expedientes con `Activo = 0` (solo Archivos) | 107 |

Además, el diagnóstico de la fase 2 (`admin/identidad.php`) encuentra en ese volcado **16 pares más** que hoy no se tratan como gemelos: nombre de una fila = nombre completo (o su primera palabra) de la otra (9) o nombres con una letra de diferencia (7). Total: 52 pares para revisar.

En 35 de los 36 pares, la fila de Banca está en el grupo «Muertos» o «Personajes Fuera» y la de Archivos conserva el dueño real: el duplicado nace sobre todo al **archivar** personajes.

## 2. Problemas concretos

| # | Problema | Dónde |
|---|---|---|
| I1 | **Filas duplicadas** de un mismo personaje (Banca vs Archivos) | `Personaje` |
| I2 | **El estado se guarda moviendo de dueño**: morir o retirarse cambia `Personaje.Jugador` a un «jugador» falso (Muertos/Personajes Fuera); el dueño real queda en `JugadorOriginal` (columna añadida después) | `bancadigital/api.php`, `includes/estado.php` |
| I3 | **El estado vive en 4 sitios**: `PersonajePerfil.Estado`, grupo de `Jugador`, `Personaje.Activo`, `JugadorOriginal` | `estado.php` |
| I4 | **NPC en 2 sitios**: grupo «NPC» o `PersonajePerfil.Categoria='NPC'` | `favor_npc_ids()` |
| I5 | **Emparejamiento por nombre** en al menos 7 lugares: gemelos (`estado.php`), ocultar duplicados en Relaciones y Crónicas, adivinar personaje al importar ficha, evitar duplicados al crear en Archivos, primera carga de descuentos, tarifas del Gremio (nombre de objeto) | varios |
| I6 | (fase 3: los personajes nuevos de la Banca reciben `p-…` del servidor) **3 formatos de ID** (`char-…`, `arch-…`, UUID) y el ID nuevo de la Banca **lo inventa el navegador** (el servidor acepta cualquier `[A-Za-z0-9_-]{1,100}`) | `bancadigital/app.php`, `api.php` |
| I7 | **Datos repetidos**: nombre en 5 sitios (`Personaje.Nombre`, `PersonajePerfil.NombreCompleto`, `PersonajeFicha.Datos.nombre`, `MisionPersonaje.NombreSnapshot`, JSON de compras/pedidos/descuentos); clase/nivel en 3; retrato en `IconUrl`+`PortraitUrl` y en una carpeta derivada del nombre con **dos reglas de slug distintas** (Banca y Archivos) | varios |
| I8 | **Sin historial**: `PersonajePerfil` y `PersonajeFicha` se sobrescriben; reimportar una ficha borra la anterior. Solo `MisionPersonaje` guarda una foto (nombre/clase/nivel) | Archivos, importar ficha |
| I9 | **Reglas que se saltan**: crear por «Importar ficha» no aplica el límite de 5 personajes activos ni la lógica de NPC/estado; crear en Archivos con estado «Muerto» no lo coloca en el grupo de la Banca | `ficha-import.php`, `archivosdelgremio/api.php` |
| I10 | ~~**Cuatro comprobaciones de permiso** distintas~~ (fase 3: las cuatro llaman a `favor_personaje_puede_editar()`) para «¿puede este usuario editar este personaje?» | `can_access_character`, `inv_can_edit`, `ficha_can_edit`, `rel_can_edit` |

## 3. Modelo objetivo

Principio: **una fila en `Personaje` = un personaje de la campaña**. Todo lo demás cuelga de su ID. Los cambios son **aditivos**: nada se borra; las columnas viejas se mantienen hasta que el modelo nuevo esté probado.

```
Jugador (solo personas reales)
   │ 1:N
Personaje  ← identidad única (ID estable, generado por el servidor)
   ├─ Tipo        'PJ' | 'NPC'                    (nuevo; reemplaza grupo NPC + Categoria)
   ├─ Estado      Activo|Retirado|Desaparecido|Schrödinger|Muerto (nuevo; fuente única)
   ├─ Jugador     dueño real SIEMPRE (no se mueve al morir)
   ├─ Slug        carpeta estable de imágenes (nuevo)
   ├─ VersionActual → PersonajeVersion.ID          (nuevo)
   │
   ├─ PersonajeVersion (nuevo, 1:N)  historial
   │     ID, PersonajeID, Numero, Fecha, Origen (archivos|ficha_pdf|banca|dm|mision|migracion),
   │     NombreCompleto, Raza, Clase, Nivel, 6 atributos, Biografia, PortraitUrl,
   │     Datos (JSON de la ficha), ArchivoPDF, CreadoPor, Nota
   │
   ├─ PersonajeAlias (nuevo)  AliasID → PersonajeID  (IDs antiguos que siguen funcionando)
   ├─ PersonajeFusion (nuevo) diario de cada fusión: «antes» + huellas + cambios en JSON → reanudar o deshacer
   ├─ PersonajeCambio (nuevo) correcciones menores (campo, antes, después, quién)
   │
   ├─ PersonajePerfil   = copia de la versión actual (se mantiene para no romper módulos)
   ├─ Movimiento, InventarioItem, PersonajeRelacion, MisionPersonaje(+VersionID), MisionPago,
   │  GremioOferta, GremioRegistro → todos por Personaje.ID
   └─ JSON (compras, pedidos, descuentos, crónicas) → por Personaje.ID, nombre solo como texto de muestra
```

### Decisiones de diseño

1. **Saldos**: nunca se suman. El admin ve los dos saldos y elige el correcto; el cambio queda como `Movimiento` de corrección.
2. **Qué ID sobrevive al fusionar un par**: el que tenga más referencias (normalmente el de la Banca, por los movimientos). El otro pasa a `PersonajeAlias`, así cualquier enlace viejo (`hoja.php?id=arch-…`) sigue funcionando. Su fila **no se borra**: queda marcada como fusionada (`FusionadoEn` = ID destino) y fuera de todas las listas.
3. **Un único servicio** `includes/personaje.php` que todos los módulos usan:
   - `favor_personaje_resolver($id)` → ID canónico (sigue alias).
   - `favor_personaje_obtener($id)` / `favor_personaje_listar($filtros)`.
   - `favor_personaje_puede_editar($user, $id)` (reemplaza las 4 funciones de permiso).
   - `favor_personaje_crear($datos)` con todas las reglas (límite de 5, tipo, estado, ID del servidor).
   - `favor_personaje_cambiar_estado($id, $estado)` (reemplaza mover de dueño).
   - `favor_personaje_nueva_version($id, $origen, $datos)`.
4. **Estado y dueño separados**: la Banca dibuja «Muertos» y «Personajes Fuera» como **filtros** por `Personaje.Estado`, no como jugadores. Durante una transición se sigue escribiendo también en el modelo viejo (doble escritura) para poder volver atrás.
5. **Versiones**: una **corrección menor** edita la versión actual y queda en un registro de cambios (`PersonajeCambio`); una **nueva versión** (subir de nivel, reimportar ficha, cambio de clase) es una acción explícita y la anterior queda intacta. `MisionPersonaje.VersionID` recuerda con qué versión fue a cada misión (las columnas *Snapshot* se conservan).
6. **Nada de emparejar por nombre** para la identidad. El nombre solo sirve para **proponer** fusiones que el DM confirma a mano.
7. **IDs nuevos los genera el servidor** (`p-` + 24 hex, por ejemplo). Los existentes no se renombran.

## 4. Migración segura (resumen; detalle en PLAN-IMPLEMENTACION.md)

1. Página de diagnóstico (solo lectura) que lista pares sospechosos con lo que cuelga de cada fila.
2. El DM confirma o descarta cada par.
3. Fusión **par a par**, con diario `PersonajeFusion` (recuperable si falla entre el SQL y los JSON) y «Deshacer» que no pisa cambios posteriores.
4. Ensayo completo en una copia local de la base antes de producción.

## 5. Qué NO hacer

- No borrar filas `arch-` ni `char-`.
- No renombrar IDs existentes (rompe enlaces, rutas de imágenes y JSON).
- No fusionar automáticamente por nombre.
- No quitar `JugadorOriginal`, los grupos de la Banca ni `PersonajePerfil` hasta que todos los módulos usen el servicio nuevo y se haya comprobado en producción.
