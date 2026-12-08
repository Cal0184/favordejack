# Fase 2 · Diagnóstico de identidad (2026-12-07)

Autorizada por el dueño el 2026-12-07 («quiero que sigas»). Hecha en GitHub y probada en local. Es **solo lectura**: no une, no mueve y no cambia ningún personaje.

## 1. Qué hace

`admin/identidad.php` (solo admin; enlace «Identidad de personajes» en el Panel del DM):

- **Pares sospechosos** de ser el mismo personaje, por tres motivos: mismo nombre normalizado; el nombre de una fila es el nombre completo (o su primera palabra) de la otra; nombres de 5+ letras con una letra de diferencia. Un nombre repetido más de 6 veces no genera pares. El parecido de nombres **solo propone**: decide el DM.
- Por cada fila: ID y su formato, nombre completo, dueño real (o «sin registrar» si está en un grupo sin `JugadorOriginal`), grupo, estado, si está en la Banca, clase y nivel, saldo, y el número de referencias: movimientos, objetos, relaciones, misiones, pagos de misión, ficha, expediente, Gremio (ofertas, registro, procedencia del Almacén) y JSON (compras, pedidos del Emporio, descuentos, crónicas).
- **Propuesta** de ID a conservar: el que tiene más referencias; a igualdad, el que tiene expediente o ficha.
- **Conflictos**: saldo en las dos filas (recordando que nunca se suman), dueños distintos, dos fichas o dos expedientes, relación entre las dos filas, relaciones con los mismos personajes, descuento gastado en la misma tienda por las dos, estados distintos.
- El DM marca **«Es el mismo» / «Son distintos»**, el ID que conservaría y una nota. Se guarda en `PersonajeFusionPropuesta` (migración 002). Se puede quitar la decisión.
- **Informe CSV** (`?csv=1`, separador `;`, UTF-8, celdas protegidas contra fórmulas).

Código: `includes/identidad.php` (lectura; los JSON se leen directamente, sin cargar los módulos, y nunca se escriben), `admin/identidad.php`, `instalar/migraciones/002-propuestas-fusion.php`.

## 2. Pruebas

| Prueba | Resultado |
|---|---|
| `humo.php` local | 59/59 |
| `identidad.sh`: abrir la página y el CSV con el registro de consultas activo | 0 escrituras |
| `identidad.sh`: guardar y quitar una decisión | solo escribe en `PersonajeFusionPropuesta`; los personajes siguen igual; con CSRF falso no se guarda |
| `migraciones.sh` con la 002 | 0 sentencias de estructura en visitas; repetir no cambia nada; base vieja vuelve a la versión 2 |
| Volcado real del 12-10 | 204 filas, **52 pares**: los **36** gemelos conocidos + 16 que la web no reconoce (9 por nombre completo, 7 por una letra) |
| Sin la migración 002 | la página se consulta igual y avisa de que hay que aplicarla para guardar |

## 3. Al subirlo

1. Respaldo («Exportar todo») → subir el paquete → Panel del DM → Migraciones → aplicar la **002** (crea la tabla vacía).
2. Panel del DM → Identidad de personajes: revisar los pares y marcar cada uno. No hay prisa: nada cambia hasta la fase 4, que se hará aparte y con confirmación.

**Vuelta atrás**: subir los archivos anteriores. La tabla `PersonajeFusionPropuesta` puede quedarse; nadie más la usa.

## 4. Lo que deja preparado para las fases siguientes

- Fase 4 (fusión) solo actuará sobre pares marcados «Es el mismo», con el ID elegido por el DM y eligiendo el saldo correcto (nunca suma).
- Antes de la fase 4 hacen falta las 4 claves foráneas que faltan (`InventarioItem`, `PersonajeFicha`, `PersonajeRelacion` A/B), con una migración tras revisar huérfanos.
