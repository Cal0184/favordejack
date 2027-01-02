# Lectura por contexto de las fichas

Los jugadores usan las casillas de texto libre de la ficha 5e para lo que les sirve:
«Puntos de golpe temporales» para lo que da cada conjuro de vida temporal, «Rasgos y
atributos adicionales» para los objetos equipados, la página de trasfondo o la de
conjuros para notas, más conjuros, cicatrices… Por eso la importación ya no decide por
la casilla sino por lo que dice cada trozo de texto.

Código: `includes/ficha-contexto.php` (sin base de datos), usado por `ficha_interpret()`
en `includes/ficha-pdf.php`. Prueba: `php herramientas/pruebas/lectura-contexto.php` (en CI).

## Cómo funciona

1. **Casillas que se leen**: PG temporales (si no es solo un número), notas de ataques,
   equipo, tesoro, rasgos, rasgos adicionales, competencias, aliados, historia, todas las
   celdas de la página de conjuros y cualquier casilla desconocida con texto largo.
2. **Trozos**: cada casilla se corta por separadores (`____`, `----`), títulos
   («Nivel 1:», «Cicatrices:», «Rasgos»), líneas en blanco y listas de valores
   («+11 Atletismo», «Vida Falsa: 1d4+4», que se leen línea a línea).
3. **Tipo de cada trozo** por puntos: conjuro, objeto, objeto equipado, PG temporales de
   un conjuro o rasgo, bonificador, recurso con usos, rasgo, competencias, historia,
   aspecto o cicatriz, nota, enlace o «no guardar aparte». La casilla solo suma un poco;
   mandan el contenido y el título. Cada trozo lleva su confianza (alta, media, baja) y
   el motivo que se muestra en la vista previa.
4. **Vista previa** (`archivosdelgremio/importar-ficha.php`, tarjeta «Lectura por
   contexto»): se puede cambiar el destino de cada trozo. Si entra o sale del
   inventario, la página se recalcula conservando los objetos marcados.
5. **Memoria por personaje**: las correcciones se guardan en la hoja
   (`PersonajeFicha.Datos` → `hoja.lecturaReglas`, «casilla|huella» => tipo). La huella
   es el título o el inicio de la primera línea sin números, así que «Moneda Token: +16»
   y «Moneda Token: +18» son el mismo trozo en la siguiente importación.

## Qué se guarda

- Inventario: solo los objetos que se marcan (igual que antes), vengan de la casilla que vengan.
- Archivo: la biografía es solo lo leído como historia (antes se copiaba la casilla entera).
- Hoja: `hoja.lectura` (todos los trozos con su tipo), `hoja.conjuros.detalle` (tarjetas de
  conjuro), y `hoja.php` muestra PG temporales por conjuro, bonificadores, recursos, rasgos,
  marcas y cicatrices, notas, enlaces y el texto original de cada casilla.
- Sin migración: todo va dentro del JSON que ya existía. Las hojas importadas antes se ven como antes.
