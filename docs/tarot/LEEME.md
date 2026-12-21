# Tarot de Per-Favore · cómo está hecho

Módulo de Bonfyr en `tarot/` (página `tarot/index.php`, API `tarot/api.php`). PHP 8 sin framework ni
compilación, JavaScript en módulos ES con un mapa de importación que añade `?v=` a cada archivo
(Cloudflare guarda los estáticos hasta 4 h). Funciona en `/tarot/` y también si la web vive en una
subcarpeta: todas las rutas son relativas a la carpeta del módulo.

## Archivos

| Ruta | Qué es |
|---|---|
| `tarot/index.php` | La página: barra común de Bonfyr, cabecera del Tarot, mesa, tiradas, biblioteca y diario |
| `tarot/api.php` | JSON `{ok, …}` o `{ok:false, error}`: estado, diario, lectura, carta del día, guardar, notas, favorita, borrar, importar |
| `tarot/lib.php` | Almacén del servidor (archivo por cuenta con bloqueo), validación de lecturas y fecha de Chile |
| `tarot/datos.php` | Entrega `mazo`, `tiradas` y `textos` al navegador (Nginx bloquea los `.json` directos) |
| `tarot/mazo/` | El mazo de Cal tal cual: `mazo.json` (catálogo, fuente de verdad), 78 caras 1024×1536, miniaturas 205×308, 5 alternativas de Bastos y `reverso.webp` |
| `tarot/datos/interpretaciones.json` | 156 textos propios: 78 cartas × derecho e invertida (claves, significado, tensión, consejo, recurso, desenlace, pregunta, lectura para personaje, sí/no con motivo, tono) |
| `tarot/datos/tiradas.json` | 21 tiradas con posiciones, papel de cada puesto, coordenadas y glosario |
| `tarot/js/motor.js` | Lectura sin DOM: barajar, cortar, elegir, deshacer, revelar, aclaratoria, serializar |
| `tarot/js/azar.js` | Fisher–Yates con `crypto.getRandomValues` y rechazo (sin sesgo) |
| `tarot/js/interpretacion.js` | Lectura según el puesto, síntesis con apoyo, sí/no, texto para copiar o narrar |
| `tarot/js/oraculo.js` | Oráculo local de preguntas guiadas (reglas fijas, sin IA) |
| `tarot/js/mesa.js` | Mesa, barajado, corte, abanico, vuelos, giro 3D, efectos por palo, zoom |
| `tarot/js/app.js` | Controlador: flujo de la lectura, diario, biblioteca, ajustes, recuperación |
| `tarot/js/vistas.js`, `exportar.js`, `sonido.js`, `persistencia.js` | HTML de paneles, imagen PNG, efectos sintetizados, almacenamiento |
| `tarot/css/tarot.css` | Estilos, todos bajo `.tarot` (no tocan el resto de Bonfyr) |
| `tarot/pruebas/` | `motor.test.mjs` (Node), `servidor.php` (PHP, solo terminal), `e2e.mjs` y `accesibilidad.mjs` (Chromium), `ejemplo-editorial.mjs`; ver `PRUEBAS.md` |

## Reglas del motor

- El mazo se baraja **una vez** al pulsar «Barajar»: en ese momento quedan fijados el orden y la
  orientación de cada carta (50 % independiente si hay invertidas). Las animaciones solo dibujan un
  estado ya decidido; «Saltar animación» no cambia nada.
- Cortar rota el mazo de verdad. Elegir toma la carta del lugar exacto tocado en el mazo restante.
- Deshacer solo vale para la última carta aún boca abajo y la devuelve a su lugar. Una carta revelada
  no se cambia. La aclaratoria sale de arriba del mazo restante.
- Las 5 alternativas solo cambian la ilustración de su carta (`variante_de`); nunca entran al sorteo.
- La lectura en curso se guarda en `sessionStorage`: recargar o cambiar de pestaña no la altera.

## Guardado y privacidad

- **Con sesión**: diario y carta del día en `admin/data/tarot/u<ID>.php`, un archivo por cuenta. La
  carpeta ya es privada (regla Nginx de `admin/data/`), viaja en «Exportar todo» y está en
  `herramientas/datos-vivos.txt`. Cada archivo empieza con `<?php http_response_code(404); exit; ?>`:
  aunque fallara la regla, abrirlo no muestra nada. Escritura con `flock` + temporal + `rename`.
- Nadie lee el diario de otra cuenta, **ni el DM**. Un personaje solo se usa si
  `favor_personaje_puede_editar()` lo permite y su ID pasa por `favor_personaje_resolver()`.
- **Sin sesión**: diario y carta del día en el navegador (`localStorage`), con exportar e importar.
  Si se borran los datos del navegador, se pierden. Al entrar, se pueden pasar a la cuenta.
- La pregunta **nunca** se guarda en preferencias; solo dentro de una lectura que la persona guarda.
- **Sin base de datos ni migraciones.** Las migraciones de Bonfyr son lineales y hay 007–011 en otros
  paquetes sin subir; una 012 subida antes las dejaría saltadas. Por eso el Tarot usa archivos.
- Límites: 400 lecturas por cuenta, 4000 caracteres de notas, 300 de pregunta, 16 cartas por lectura.

## Rendimiento

- Carga inicial sin ninguna cara: solo el reverso (una textura), el catálogo (8 KB comprimido) y las
  tiradas (6 KB). Los textos (77 KB comprimidos) se piden en reposo, antes de la primera lectura.
- Las caras se descargan al revelarse, ya decodificadas antes del giro (sin destello en blanco).
  La biblioteca usa miniaturas con carga diferida; la ficha y el detalle, la imagen grande.
- Animaciones con `transform` y `opacity` (Web Animations API), en pausa si la pestaña se oculta.

## Accesibilidad

- Todo se maneja con teclado: flechas, Inicio, Fin y Re Pág/Av Pág en el abanico; Intro o espacio
  para elegir y revelar; Escape cierra diálogos y sale del modo sin interfaz.
- Una carta boca abajo nunca anuncia cuál es; al revelarse dice puesto, nombre y orientación.
- Título y orientación en texto fuera de la ilustración; la carta invertida gira 180° la imagen.
- Movimiento normal, rápido o sin movimiento; se respeta «reducir movimiento» del sistema.

## Licencias y origen

- Ilustraciones, reverso y palabras clave del mazo: de Cal (Bonfyr-Tarot-v4-Web.zip). No se
  redibujaron ni se taparon textos impresos; no hay marcas de agua.
- Textos de interpretación, tiradas y glosario: escritos para Bonfyr.
- Sonidos: generados en el navegador con Web Audio (sin archivos ni licencias de terceros).
- Fuentes: las mismas de Bonfyr (Cinzel y EB Garamond, Google Fonts, licencia OFL).
