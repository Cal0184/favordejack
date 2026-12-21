# Tarot de Per-Favore · registro de cambios

## 1.0.0 · 21-12-2026 (primera versión)

**Nuevo módulo `tarot/`** (no cambia ninguna tabla ni otro módulo):

- Mesa con barajado en paquetes, cascada y cuadrado; corte interactivo por el canto del mazo;
  abanico curvo con inercia; vuelo desde el punto exacto a su puesto; giro 3D con la cara ya
  decodificada; efectos por palo (onda de agua, brasa, línea fría, destello de metal, halo de los
  Arcanos Mayores); ampliar desde el puesto y volver; recoger la mesa.
- 21 tiradas en 5 grupos: consultas rápidas (carta del día, carta única, sí o no, sí o no en tres
  votos, la balanza), lecturas guiadas (dos de tres cartas, el camino de cinco, la cruz, Cruz Celta,
  el nudo, dos caminos, la luna del mes, la rueda del año), vínculos (el lazo, lo que no se dice, la
  encrucijada del corazón), mesa de rol (El encargo de Per-Favore y mesa sin interpretación) y libre
  (1 a 8 cartas y mi mazo físico).
- 156 textos propios y una síntesis que cambia con el puesto, las relaciones entre cartas y el
  conjunto, y dice en qué cartas se apoya. Lectura breve o ampliada. Oráculo local con preguntas
  guiadas. Narración con la voz del dispositivo. Exportar imagen PNG.
- Biblioteca: búsqueda sin tildes en español e inglés, filtros, favoritas, ambas orientaciones,
  ilustraciones alternativas de Bastos (elegir, comparar, restaurar), enlaces desde la lectura.
- Diario privado por cuenta y personaje (o en el navegador sin sesión) con instantánea que nunca se
  vuelve a sortear, notas, favoritas, búsqueda, filtros, reabrir y borrar con confirmación.
- Carta del día por personaje y fecha de Chile; la primera del día gana, también entre dispositivos.
- Ajustes recordados en el navegador (sin la pregunta): 78 o 22 cartas, invertidas, elección manual o
  al azar, revelar una a una o todas, animación normal, rápida o sin movimiento, sonido y volumen.
- Servidor: `tarot/api.php`, `tarot/lib.php` y `tarot/datos.php`; datos en `admin/data/tarot/`.
- Pruebas: 16 del motor (Node), 6 del almacén (PHP), 52 de punta a punta y 24 estados de
  accesibilidad con axe-core (Chromium), y el Tarot dentro de `herramientas/pruebas/humo.php`; las de
  Node y PHP se suman al CI (`humo.yml`).

**Corregido durante las pruebas** (antes de publicar nada):

- El Ermitaño, cuyo ID lleva «ñ», se perdía al guardar la lectura en la cuenta: ahora los IDs se
  validan contra el catálogo y una carta desconocida rechaza la lectura entera.
- Nginx de bonfyr.cl bloquea los `.json`: el catálogo y los textos llegan por `tarot/datos.php`.
- Textos encimados bajo las cartas en tiradas grandes: ahora se usa una leyenda numerada.
- La rueda del año solapaba cartas: nuevas coordenadas y una prueba que lo vigila en las 21 tiradas.
- Tableta de 768 px y teléfonos bajos (640 px): la mesa cabe sobre la barra de abajo de Bonfyr.
- Lector de pantalla: las cartas reveladas ahora dicen su nombre; Escape sale del modo sin interfaz;
  las miniaturas de la biblioteca dicen también el título en inglés que se ve; los títulos del
  diario siguen el orden correcto.
