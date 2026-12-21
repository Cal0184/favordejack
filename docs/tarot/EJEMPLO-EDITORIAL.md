# Ejemplo editorial generado por el motor

Generado con `node tarot/pruebas/ejemplo-editorial.mjs` (motor interp-1); no está escrito a mano.
Las mismas tres cartas cambian de sentido según el puesto y la orientación:

- **Seis de Espadas (Tamara)** como obstáculo usa su *tensión*; como consejo usa su *consejo*.
- **Rey de Bastos (Iván Greco)** como aliado usa su faceta de *recurso*, que no es la misma al derecho que invertido.
- **La Estrella** queda igual en las dos lecturas, como control.

Para verlo en la web: Tiradas → «Mi mazo físico» → Configurar cartas: 3 cartas con los papeles
«Obstáculo» (o «Consejo»), «Recurso o aliado» y «Desenlace»; después «Elegir mis cartas».

## Lectura A · Tamara frena, Iván invertido acompaña

**Lo que frena: Seis de Espadas**

> El escollo tiene forma de «transición». Atención: Las espadas viajan contigo: si cambias de lugar sin revisar lo que cargas, repetirás en la otra orilla los mismos conflictos. Cuidado también con quedarte a la deriva, confundiendo alejarte con avanzar.

**El aliado: Rey de Bastos (invertida)**

> Cuentas con «autoritarismo». Como apoyo, esta mano dura te ofrece un muro firme cuando todo se tambalea: alguien que decide sin titubear y marca límites. Pero es una protección que cobra en obediencia y deja poco espacio para tu propia voz.

**Hacia dónde va: La Estrella**

> Hacia el final del camino se dibuja «esperanza». Se insinúa una etapa de renovación y alivio progresivo. Lo que hoy parece lejano podría acercarse si mantienes el rumbo.

**Lo que cuentan juntas**

- Seis de Espadas frena con «transición», mientras Rey de Bastos (invertida) ofrece «autoritarismo». La salida pasa por apoyarte en lo segundo para atravesar lo primero. _Se apoya en: Seis de Espadas, Rey de Bastos (invertida)._

- **Conclusión.** Elige una meta que te ilusione y da hoy un paso hacia ella. Cuida tu ánimo como cuidarías una lámpara en la noche. _Se apoya en: La Estrella._

## Lectura B · Tamara aconseja, Iván al derecho acompaña

**El consejo: Seis de Espadas**

> El consejo llega desde «transición». Suelta amarras y ponte en marcha hoy: elige una orilla concreta, da el primer paso del traslado y no mires atrás a cada remada.

**El aliado: Rey de Bastos**

> Cuentas con «liderazgo y visión». A tu lado hay una mente que ordena el caos: una visión clara que da sentido al esfuerzo y te presta la seguridad de que alguien sostiene el rumbo.

**Hacia dónde va: La Estrella**

> Hacia el final del camino se dibuja «esperanza». Se insinúa una etapa de renovación y alivio progresivo. Lo que hoy parece lejano podría acercarse si mantienes el rumbo.

**Lo que cuentan juntas**

- Seguir el consejo de Seis de Espadas («transición») es lo que más puede inclinar La Estrella a tu favor. _Se apoya en: Seis de Espadas, La Estrella._

- El conjunto es más luminoso que oscuro: hay más puertas abiertas que cerradas. _Se apoya en: Seis de Espadas, Rey de Bastos, La Estrella._

- **Conclusión.** Suelta amarras y ponte en marcha hoy: elige una orilla concreta, da el primer paso del traslado y no mires atrás a cada remada. Si lo haces, la tendencia de La Estrella gana terreno. _Se apoya en: Seis de Espadas, La Estrella._

## Comprobación

| Qué se compara | Resultado |
|---|---|
| Seis de Espadas como obstáculo frente a como consejo | distintos |
| Rey de Bastos invertido frente a al derecho, como aliado | distintos |
| La Estrella (control, mismo puesto y orientación) | igual, como debe |
| La síntesis cambia con el conjunto | distintos |

La prueba automática equivalente está en `tarot/pruebas/motor.test.mjs` («prueba editorial»).
