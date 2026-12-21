# Tarot de Per-Favore · matriz de funciones

Comparación con tres webs de referencia (tarot.run/es/reading/interpretation, tarotap.com/es/draw-cards
y tarotoo.com/es/tarot-gratis) y cómo se adaptó cada idea a Bonfyr. Fecha: 21-12-2026.

**Límite de la investigación.** El proxy de este entorno bloqueó las tres webs en el navegador automático
y en curl (HTTP 403), así que no hubo capturas ni uso interactivo. Se leyó su HTML con una herramienta
de lectura de páginas. Lo que esas webs dibujan con JavaScript (animaciones, abanico, lectura generada)
no se pudo ver. «Origen» indica de dónde viene la idea; nada se copió: textos, diseño, nombres de
tiradas y mecánica son propios.

Columnas: **Origen** (común = en las tres, o el nombre de la web, o «propia» si no está en ninguna) ·
**Valor** para la mesa de Bonfyr · **Adaptación** · **Prueba** (automática: `motor` = Node,
`servidor` = PHP, `e2e` = Chromium; o manual).

## 1. Funciones comunes

| Función | Origen | Valor | Adaptación en Bonfyr | Prueba |
|---|---|---|---|---|
| Barajar y abanico boca abajo de 78 cartas | común | Ritual y elección propia | Barajado Fisher–Yates con azar criptográfico; abanico curvo con inercia en móvil; la carta elegida es la del lugar exacto tocado | motor (Fisher–Yates, uniformidad), e2e (ratón y dedo) |
| Carta única y Pasado · Presente · Futuro | común | Lecturas rápidas | «Carta única» y dos tiradas de tres (tiempo y decisión) | motor (todas las tiradas) |
| Sí o no | común | Respuesta inmediata | Sí/No de 1 carta con criterio editorial por carta y orientación (sí, no o depende, con su motivo) | motor, e2e |
| Interpretación según posición | común | Núcleo de la lectura | Motor local: cada puesto usa una faceta distinta del texto de la carta (tensión, recurso, consejo, desenlace…) | motor (prueba editorial), `EJEMPLO-EDITORIAL.md` |
| Biblioteca de las 78 cartas | común | Aprender y consultar | Búsqueda sin tildes en español e inglés, filtros, favoritas, ambas orientaciones, navegación | e2e |
| Cruz Celta | común | Panorama completo | 10 puestos; la carta que cruza va girada solo al colocarla y se lee con su orientación real | e2e |

## 2. Funciones de una sola web

| Función | Origen | Valor | Adaptación en Bonfyr | Prueba |
|---|---|---|---|---|
| Recorrido guiado: pregunta → tirada → cartas → lectura | tarot.run | Saber qué viene después | Instrucción viva en la mesa en cada paso; pregunta opcional antes o después | e2e |
| Oráculo de seguimiento | tarot.run | Conversar sobre la tirada | Oráculo **local** con preguntas guiadas y reglas fijas sobre esas mismas cartas; dice que no usa IA ni lee la pregunta y nunca cambia la tirada | motor, e2e |
| Carta del día | tarot.run, tarotap | Motivo para volver | Una por **personaje** y fecha de Chile (America/Santiago); se recupera al recargar y desde otro dispositivo; sin sesión, en el navegador | e2e, servidor (medianoche) |
| Usar un mazo físico | tarot.run | Integra la baraja propia | «Mi mazo físico»: escribir las cartas (español o inglés) y su orientación; no se sortea nada | e2e |
| Extracción libre de 1 a 8 cartas | tarotap | Libertad | Tirada libre con nombres y papeles opcionales; configuraciones guardadas | e2e |
| Interruptor de invertidas al 50 % | tarotap | Control | Invertidas al 50 % independiente, fijadas al barajar (no al revelar) | motor |
| 22 o 78 cartas | tarotap | Lecturas simples | «Solo Arcanos Mayores» | e2e |
| Revelar una a una o todas | tarotap | Ritmo | Ambas, más «Saltar animación» sin perder el estado | e2e |
| Pregunta después de revelar | tarotap | Mirar primero | La pregunta se anota sin tocar cartas ni lectura | e2e |
| Dos opciones | tarotap | Decidir | «Dos caminos» (6 cartas) | motor |
| Problema central | tarotap | Separar problema y salida | «El nudo» | motor |
| Mensual y anual | tarotap | Calendario | «La luna del mes» y «La rueda del año» (13 cartas en rueda, sin solaparse) | motor (geometría) |
| Sí/No de tres cartas | tarotap | Respuesta razonada | Votación con desempate por la carta central | motor |
| Elegir en orden por posición | tarotoo | Teatralidad | La mesa marca el puesto que se está llenando | e2e |
| Pregunta opcional de 300 caracteres | tarotoo | Límite claro | 300 caracteres, nunca se guarda sola | servidor |
| Sonido apagado por defecto y preferencias recordadas | tarotoo | Respeto | Efectos sintetizados, volumen y silencio persistentes; nunca toca la música del Hub; preferencias sin la pregunta | manual |
| Diseño de cartas a elegir | tarotoo | Personalizar | Ilustraciones alternativas de 5 cartas de Bastos (elegir, comparar, restaurar); nunca salen como carta aparte | e2e |

## 3. Complementarias (no están en ninguna de las tres)

| Función | Origen | Valor | Adaptación en Bonfyr | Prueba |
|---|---|---|---|---|
| Diario privado con instantánea | propia | Volver a una lectura exacta | Cartas, orientación, ilustración e interpretación guardadas; reabrir nunca vuelve a sortear; notas, favoritas, búsqueda, filtros, borrar con confirmación | e2e, servidor |
| Aislamiento entre cuentas | propia | Privacidad | Un archivo por cuenta; ni el DM ve el diario ajeno | e2e (jugadora y DM) |
| Pasar el diario del navegador a la cuenta | propia | No perder lo hecho sin sesión | Al entrar, un enlace copia las lecturas locales a la cuenta | e2e |
| Mesa de rol | propia | Uso en partida | Sin interpretación, carta aclaratoria del mazo restante, revelar una a una, ocultar la interfaz (Escape la devuelve) | e2e |
| El encargo de Per-Favore | propia | Identidad de la campaña | El encargo, La deuda, El aliado, El precio, El desenlace; se lee como posibilidades narrativas | e2e |
| Vínculos | propia | Relaciones, aliados y rivales | «El lazo», «Lo que no se dice», «La encrucijada del corazón» | motor |
| Balanza | propia | Elegir qué carta responde | Dos platillos; la persona decide cuál da la respuesta | e2e |
| Carta aclaratoria | propia | Matizar un puesto | Sale de arriba del mazo restante y no sustituye a la original | e2e |
| Deshacer la última carta | propia | Corregir un toque | Solo antes de revelar; vuelve a su sitio exacto | motor, e2e |
| Recuperar tras recargar | propia | No perder la tirada | La tirada a medias vuelve idéntica | e2e |
| Exportar imagen | propia | Compartir sin publicar | PNG local; pregunta, personaje y notas fuera por defecto | e2e |
| Narración | propia | Accesibilidad | Voz del dispositivo, se avisa que no es una llamada ni una IA | manual |
| Síntesis con apoyo | propia | Transparencia | Cada observación dice en qué cartas se apoya | motor |
| Movimiento reducido | propia | Accesibilidad | Normal, rápido y sin movimiento; respeta «reducir movimiento» del sistema | e2e |

## 4. Lo que no se adoptó, y por qué

| Idea | Origen | Motivo |
|---|---|---|
| Interpretación por IA | común | El encargo pide no fingir IA. Hay un contrato opcional documentado (`ADAPTADOR-IA.md`), apagado y sin claves en el navegador |
| Voz en vivo o videollamada IA | tarot.run | Sería simular una llamada; la narración usa la voz del dispositivo y lo dice |
| Personajes guía o «videntes» | tarotap, tarotoo | Publicidad y personajes ajenos a la campaña |
| Cuentas, precios, anuncios, rachas | tarotap, tarotoo | Bonfyr ya tiene cuentas; nada de pago ni anuncios |
| Reformular la pregunta automáticamente | tarot.run | Requiere IA |
| Tirada estacional limitada a fechas | tarotap | Poco útil en la mesa; queda como idea |
