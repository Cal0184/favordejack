# Tarot de Per-Favore · adaptador de IA (opcional, NO activado)

El Tarot funciona entero sin IA: la interpretación y el oráculo son reglas locales sobre los textos de
`tarot/datos/interpretaciones.json`, y la web lo dice. Este documento solo fija **cómo** se podría
añadir una lectura con IA más adelante, sin romper nada. No hay código de IA en el módulo, ninguna
clave y ningún servicio de pago activado.

## Reglas que no se negocian

1. **Ninguna clave en el navegador.** La llamada la hace el servidor (PHP). La clave viviría en
   `config.local.php` (fuera de Git, como la de la base de datos).
2. **Apagado por defecto.** Solo se activa si el dueño pone la clave y un interruptor en el panel.
3. **La IA nunca cambia la tirada.** Recibe las cartas ya fijadas; si falla o tarda, se muestra la
   lectura local de siempre.
4. **Consentimiento por lectura.** Un botón «Pedir lectura a la IA (servicio externo)» con una línea
   que diga qué se envía. Por defecto no se envían la pregunta ni el personaje; las notas nunca.
5. **Se nombra como lo que es.** Etiqueta «Generado por IA» en el texto resultante; nada de
   «videntes», voces que fingen una llamada ni personajes inventados.

## Contrato propuesto

Petición del navegador a `tarot/ia.php` (POST, JSON, cabecera `X-CSRF-Token`, sesión obligatoria):

```json
{
  "accion": "leer",
  "tirada": { "id": "celta", "nombre": "Cruz Celta" },
  "cartas": [
    { "puesto": "La situación", "papel": "presente", "carta": "Seis de Espadas", "invertida": false }
  ],
  "pregunta": "",
  "incluirPregunta": false
}
```

Respuesta:

```json
{ "ok": true, "texto": "…", "proveedor": "nombre-del-servicio", "generado": "2026-12-21T12:00:00-03:00" }
```

o `{ "ok": false, "error": "…" }`; ante cualquier error la web muestra la lectura local.

## Lo que haría el servidor

- Comprobar sesión, CSRF, límite por cuenta (por ejemplo 20 al día, con `flock` en `admin/data/tarot/`).
- Enviar solo los datos de la petición, con un texto de sistema que recuerde que es un juego de rol.
- Tiempo máximo de 20 s; sin reintentos automáticos que cuesten dinero.
- Guardar en el diario solo si la persona pulsa «Guardar», como el resto de la lectura.

## Antes de activarlo

Elegir proveedor y revisar su precio y su política de datos con el dueño; añadir el aviso en la
página; probarlo en local con un volcado; y documentar cómo apagarlo (borrar la clave basta).
