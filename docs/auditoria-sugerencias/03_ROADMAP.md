# Hoja de ruta

_Auditoría de sugerencias de la comunidad · corte del archivo: 2026-12-31 · redactada el 2027-01-02_

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

## Principio de orden

Primero consolidar la base (el repositorio tiene que ser igual al servidor), después las ganancias rápidas que casi no tocan código, luego el bloque «mundo» (enciclopedia + lugares + arcos + calendario), que comparte modelo de datos y se diseña una sola vez, y al final el proyecto grande de fichas. Los juegos y experimentos van al final porque no resuelven problemas de la campaña.

```
OPO-01 consolidar ──┬─► ganancias rápidas (SUG-026, SUG-033, SUG-018 paso 1, OPO-02, OPO-04)
                    ├─► SUG-022 Archivos móvil ─► OPO-06 completar expedientes ─► SUG-036 Akinator
                    ├─► SUG-017 Enciclopedia ─► SUG-027 lugares/rutas ─► SUG-034 calendario
                    │                        └─► SUG-030 arcos (necesita #28)
                    ├─► SUG-019 propuestas de reglas (reutiliza el patrón de Crónicas)
                    └─► SUG-021 Hoja viva (Fase 2) ─► SUG-032 Mesa del DM (Fase 5) ─► SUG-038 VTT (experimento)
```

## 1. Mejoras inmediatas (1–2 semanas)

| Orden | Trabajo | Tipo | Motivo |
|---|---|---|---|
| 1 | **OPO-01** Consolidar `main`: comprobar huellas del servidor, fusionar por cadenas los PR que ya están en vivo, traer `/dragones/` a Git | Técnico | Cada nueva función parte hoy de una base distinta a producción |
| 2 | **OPO-02** Corregir la errata «Desbloquenado Estilo Combate» | Contenido (editor) | 1 minuto |
| 3 | **SUG-026** Botón «Ir al inicio» tras cambiar la contraseña | XS | Sobre la rama del PR #47 para no chocar |
| 4 | **SUG-033 (MVP)** Crear propiedades «Apta: …» y asignarlas | Configuración, 0 código | Decide Cal qué armas |
| 5 | **SUG-018 paso 1** Publicar las tablas de críticos y pifias en Regulaciones | Contenido | Decide Cal; conviene una votación rápida en Discord |
| 6 | **OPO-04** Responder en el canal qué está hecho, con enlaces (16 implementadas) | Comunicación | Cierra el ciclo y evita pedidos repetidos |

## 2. Corto plazo (1–2 meses)

| Orden | Trabajo | Complejidad | Depende de |
|---|---|---|---|
| 1 | **SUG-017** Enciclopedia del mundo (MVP: Lugar y Facción, solo admin edita) | M | OPO-01, regla Nginx |
| 2 | **SUG-022** Pasada de diseño móvil de Archivos | S | Cadena de Archivos fusionada |
| 3 | **SUG-020** Tirada de desollar y calidad «Exquisita» | S | Tabla de Cal |
| 4 | **SUG-018 paso 2** «Tirar en la tabla» desde Dados | S | Paso 1 |
| 5 | **SUG-033** Filtro «compatible con dote» en el compendio | S | MVP hecho |
| 6 | **SUG-019** Proponer cambios de reglas desde Regulaciones | M | — |
| 7 | **OPO-06** Campaña «completa tu expediente» con las cifras de Estadísticas | S | #54 y #57 fusionados |

## 3. Medio plazo (2–4 meses)

| Trabajo | Complejidad | Nota |
|---|---|---|
| **SUG-021** Hoja viva (Fase 2 de la hoja de ruta) + texto propio de rasgos y conjuros | XL | Único proyecto grande del periodo; requiere la aprobación pendiente del modelo |
| **SUG-027** Lugar en los eventos + «Ver su ruta» en el mapa | M | Reutiliza el tipo «Lugar» de la enciclopedia |
| **SUG-030** Arcos en la Línea de Tiempo | S | Después de fusionar #28 |
| **SUG-034** Calendario del mundo | M | Regla de tiempo decidida por Cal |
| **SUG-032** Mesa del DM: clima y encuentros | M | Usa el bestiario |
| **SUG-031** Criaturas propias en la biblioteca del DM | M | Junto a SUG-032 |
| **SUG-024** Imagen de objeto desde el catálogo | S | Después de #33 |
| **SUG-025** Consejos en las pantallas de carga | S | Relleno entre tareas |

## 4. Largo plazo

SUG-035 (tienda de variedades: ropa y baratijas, solo con catálogo de Cal), SUG-023 (encargos con entrega verificada), SUG-029 (carta del aventurero descargable), SUG-036 (Akinator, cuando los expedientes estén completos), SUG-037 (selector de personaje activo).

## 5. Proyectos experimentales

SUG-038 tablero virtual sencillo sin tiempo real, solo si tras la Fase 4 (mesa compartida de Dados) sigue habiendo interés. Aparcado: integración del Tablón con Roll20 (SUG-028, solo un botón «Copiar cartel») y monetización (SUG-039, descartada).

## Qué desarrollar juntos

- **Bloque mundo**: SUG-017 + SUG-027 + SUG-030 + SUG-034 comparten las entidades Lugar, Facción, Arco y Fecha del mundo. Diseñar ese modelo una vez.
- **Bloque reglas**: SUG-018 + SUG-019 + OPO-02 viven en Regulaciones; las tablas de SUG-018 pueden ser la primera propuesta que pase por SUG-019.
- **Bloque fichas**: SUG-021 + OPO-06 + SUG-036: mejores datos de expediente alimentan la hoja, las estadísticas y los juegos.
- **Bloque DM**: SUG-031 + SUG-032 (criaturas y encuentros usan el mismo bestiario).
