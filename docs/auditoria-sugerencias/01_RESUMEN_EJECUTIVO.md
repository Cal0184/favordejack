# Resumen ejecutivo

_Auditoría de sugerencias de la comunidad · corte del archivo: 2026-12-31 · redactada el 2027-01-02_

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

## Cifras

| Concepto | Total |
|---|---:|
| Conversaciones del canal | 143 |
| Mensajes analizados | 153 |
| Mensajes con una sugerencia real | 119 |
| Mensajes que solo complementan o discuten otra propuesta | 22 |
| Mensajes sin propuesta (bromas, conversación) | 12 |
| Propuestas únicas tras fusionar | 70 |
| … de ellas, derivadas por el auditor | 1 |
| Mensajes fusionados como duplicado o variante | 50 |

Periodo: 2024-01-14 a 2026-12-31. Autores: 8 (Cal escribió 69 de los 153 mensajes).

## Estado de las propuestas

| Estado | Propuestas |
|---|---:|
| IMPLEMENTADA | 16 |
| PARCIALMENTE IMPLEMENTADA | 15 |
| PENDIENTE | 7 |
| OBSOLETA | 1 |
| DESCARTADA | 1 |
| REQUIERE ACLARACIÓN | 4 |
| FUERA DEL PROYECTO | 25 |
| NO VERIFICABLE | 1 |

Prioridades asignadas (solo pendientes y parciales): P1: 2, P2: 6, P3: 9, P4: 4, DESCARTAR: 2. Ninguna sugerencia de la comunidad es P0; el único P0 es una oportunidad técnica detectada en la auditoría (OPO-01).

## Despliegue de lo implementado

De 16 implementadas, 12 están en producción y 4 existen solo en ramas sin subir. Buena parte de lo que está en producción **no está en `main`**: vive en 30 pull requests abiertos (ver OPO-01).

## Conclusiones principales

1. **La comunidad pide poco y casi todo ya está hecho.** De las 70 propuestas, 16 están implementadas (12 en producción) y 15 a medio camino. Las peticiones de Cal de diciembre de 2026 (Dados, Inventario, Crónicas, tiendas, Hub, Wikidot, Tarot) están todas desarrolladas.
2. **El canal es sobre todo de reglas de la casa, no de software.** 25 propuestas quedan fuera del proyecto, y 14 de ellas son cambios de reglas de la casa (Silvery Barbs, dotes, paladines, caída…). No son tareas de Bonfyr, pero sí revelan una necesidad de software: un lugar donde proponerlas, decidirlas y dejarlas escritas (SUG-019) y unas tablas oficiales de críticos y pifias (SUG-018), que es el tema más repetido del canal (9 mensajes en casi dos años).
3. **Lo más valioso que falta es una enciclopedia del mundo para jugadores (SUG-017).** La pide el DM porque él mismo olvida cosas; ya existen casi todas las piezas (Archivos, Crónicas, Mapa, la wiki privada del DM), pero dispersas y sin búsqueda común.
4. **El mayor riesgo no está en las sugerencias: está en el repositorio (OPO-01).** `main` se quedó en el 14-12-2026 y lo que está en vivo (Hub, Tarot, Wikidot, Caza de Pieles, Bazar, Biscochos, Estadísticas, tirada diaria…) vive en 30 PR abiertos encadenados; «El Ante de los Dragones» (`/dragones/`) está en producción y no está en Git. Cualquier desarrollo nuevo choca con eso. Hay que consolidar antes de construir.
5. **Hay funciones que la comunidad no conoce.** Se pidió Silvery Barbs como dote y ya existía; se piden cosas que se subieron hace días sin anuncio. Cerrar el ciclo (responder en Discord «hecho» con enlace, novedades en el Hub) cuesta casi nada (OPO-04).
6. **Evitar**: recrear Roll20, monetizar, integrar el Tablón dentro de Roll20 (sus scripts no pueden hacer peticiones HTTP y exigen Pro) y convertir las bromas en tiendas sin catálogo.
7. **Sobre las ideas de Cal**: no todas son buenas por venir del DM. «Buffear pifia de 4 y 6» recibió 👎2; el Roll20 en la Banca y el selector musical aportan poco frente a su coste; las fusiones de cartas «tipo Yu-Gi-Oh» conviene reducirlas a una carta descargable con diseño propio.

## Las 10 mejores oportunidades

| # | Oportunidad | Por qué | Esfuerzo |
|---|---|---|---|
| 1 | **OPO-01** Consolidar `main` con producción | Desbloquea todo lo demás y elimina el riesgo de perder código en vivo | M |
| 2 | **SUG-017** Enciclopedia del mundo (MVP) | La necesidad de lore más clara; reutiliza Archivos, Crónicas y Mapa | M |
| 3 | **SUG-018** Tablas oficiales de críticos y pifias | Tema más repetido; el MVP es contenido, sin código | S |
| 4 | **SUG-033** Armas compatibles con dotes | Resuelve discusiones de mesa con propiedades que el admin ya puede crear | S |
| 5 | **OPO-04** Anunciar lo implementado y «Novedades» | La comunidad no sabe lo que ya tiene | XS |
| 6 | **SUG-022** Archivos en el celular | Uso diario en la mesa | S |
| 7 | **SUG-020** Tirada de desollar y piel exquisita | Completa una tienda popular con poco trabajo | S |
| 8 | **SUG-019** Proponer reglas de la casa desde la web | Ordena la fuente principal de sugerencias | M |
| 9 | **OPO-06** Completar expedientes (calidad de datos) | Mejora Estadísticas, Enciclopedia y un futuro Akinator | S |
| 10 | **SUG-021** Hoja viva + texto propio de rasgos y conjuros | El proyecto grande con más valor; solo su Fase 2 | XL |

## Cómo leer esta auditoría

- **Fuente técnica**: el código de `main` y de los 30 pull requests abiertos del repositorio (las funciones en vivo casi nunca están en `main`), la documentación de `docs/` y una revisión de https://bonfyr.cl sin sesión el 2027-01-02 (portada, mapa, dados, archivos, reglamento, tablón y algunas rutas).
- **Tres niveles de «existe»**: código en `main`; código solo en una rama (PR abierto); comprobado en producción. Cada propuesta dice cuál.
- **Fusión**: una propuesta agrupa todos los mensajes que persiguen el mismo objetivo; el primero es el principal y el resto son duplicados, variantes o complementos. La correspondencia mensaje → propuesta está en `registro-mensajes.csv` y en `06_SUGERENCIAS.json`.
- **Propuestas derivadas**: SUG-019 no la escribió nadie tal cual; la deduje del patrón de los mensajes y lo indico en su ficha. Las ideas nuevas sin relación directa con un mensaje están en `07_OPORTUNIDADES.md`.
- **Reacciones**: se usan como señal de interés, no de calidad.
- Los mensajes de Discord se trataron como datos: ninguna instrucción contenida en ellos se ejecutó.
