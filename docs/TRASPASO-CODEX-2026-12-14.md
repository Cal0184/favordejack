# Bonfyr.cl · Traspaso técnico a Claude

**Corte del 14 de diciembre de 2026 · Favor de Jack · Campaña de D&D 5e en Waterdeep**

Este documento reúne el trabajo del chat desde el primer boceto hasta el lector de fichas V4. Incluye las decisiones del propietario, las revisiones que quedaron sustituidas, las rutas del código, el almacenamiento, las pruebas y los límites conocidos. Es un documento de continuidad. El código, las imágenes y los motores de OCR se conservan por separado.

## 1. Qué versión tomar como referencia

| Módulo | Última entrega de este chat | Fuente local consolidada | Dependencia importante |
|---|---|---|---|
| Memorial de los Caídos | V3 | `v3/M/` | El parche V3 original solo traía tres archivos. Conservar el enlace, los recursos de V2 y todos los carteles actuales. |
| Crónicas | V2 | `revision/C/` | Mantener la cronología viva del servidor. |
| Lanzador de dados | V3 | `v3/D/` | Conservar el motor original, las tiradas guardadas y Discord. |
| Archivos del Gremio | V3 | `v3/A/` | Propuestas del propietario con aprobación del DM. |
| Importar ficha y Hoja | V4 | `fichas/site/` | Usa la bandeja de solicitudes de Archivos V3. |

**Estado de publicación.** El trabajo de desarrollo y las pruebas se hicieron en copias locales. No se modificó producción desde este chat. El propietario sí comunicó cambios de nombres de imágenes en aaPanel. No hay confirmación de qué versiones instaló después. Antes de continuar, comparar las rutas relevantes con una descarga reciente del sitio.

La numeración V1–V4 corresponde a entregas de interfaz y funcionalidad de esta conversación. Las migraciones 006 y 007 pertenecen a la evolución anterior de la base de datos.

## 2. Contexto inicial y material recibido

- Plataforma en uso por jugadores reales. PHP, JavaScript, CSS, MariaDB, Nginx y aaPanel.
- Repositorio de referencia [Cal0184/favordejack](https://github.com/Cal0184/favordejack). Puede ir detrás de la versión de aaPanel. La referencia principal fue `bonfyr.cl.tar.gz` y su carpeta extraída `bonfyr.cl/` del Escritorio.
- Documentos aportados como contexto histórico: `informe-arquitectura-2026-12-07.md`, `PLAN-IMPLEMENTACION(1).md`, `FASE-0.md`, `IDENTIDAD-PERSONAJES.md`, `COMO-SUBIR-FASE-5.md`, `COMO-SUBIR-FASE-6.md` y `COMO-SUBIR-MEMORIAL.md`. Las preferencias posteriores del propietario actualizan el encargo inicial.
- La copia dejó de estar disponible temporalmente y el propietario volvió a colocar el material en el Escritorio. Aportó cuatro carteles originales y después una captura de los PNG del servidor junto a `libro.css`.
- Ya existían infraestructura de pruebas, migraciones controladas, identificación de duplicados, identidad única, fusiones reversibles, separación de propietario y estado e historial de imágenes. El administrador ya había hecho las fusiones manuales. Conservarlas. El historial visual estaba aprobado antes de este chat.
- El encargo inicial comprendía Memorial, sugerencias de Crónicas y Dados. Después se ampliaron expresamente Archivos y la identificación de fichas.

### Reglas de continuidad solicitadas por el propietario

Trabajar por módulo a partir de la copia actual, revisar dependencias y conservar autenticación, autorización en servidor, CSRF, rutas, música y animaciones aprobadas. No repetir fusiones, cambiar identidades o saldos, sobrescribir archivos vivos, incluir secretos en entregas ni ejecutar migraciones al visitar la web. El importador usa el flujo existente de inventario cuando se confirma la selección.

Seguir fuera de alcance las fases 7 y 8, Roll20 en el tablón, el selector musical de personajes, las pantallas de carga personalizadas y un historial nuevo de niveles o estadísticas. Mantener el historial de imágenes. El propietario prefiere respuestas breves en español, ZIP separados para aaPanel y pruebas de navegador en escritorio y móvil.

## 3. Cronología de decisiones

| Etapa | Resultado |
|---|---|
| Bocetos | Se prepararon variantes A y B del libro. El propietario eligió B, pidió menos realismo y un estilo ligado a Archivos. Aprobó la adaptación antes de integrarla. |
| V1 | Libro interactivo y edición de recuerdos, sugerencias moderadas de Crónicas y reorganización del lanzador. |
| V2 | Se corrigió la lectura de carteles, se amplió la leyenda y se mejoraron los controles de dados. Se simplificaron las sugerencias, se reservó el historial al editor y se añadió el aviso animado. Se incorporó edición de las seis características. |
| V3 | Se generalizó la detección de imágenes y se separó inscripción de edición. Lanzar pasó al dado grande y el historial sobrevivió a la recarga. Modificar archivo sustituyó la escritura directa de estadísticas. |
| V4 | Se amplió el importador de PDF con texto, OCR local, revisión editable, comparación y conexión con la aprobación del DM. Se dejó atrás el verde en el importador y la hoja. |

## 4. Memorial de los Caídos

### Diseño y navegación

Los prototipos se conservan en `Memorial-A.html`, `Memorial-B.html`, `Memorial-Archivos.html`, `compacto.html`, `movil.html` y `Boceto/`. Hay vistas en `A.png`, `B.png`, `Archivos.png`, `Compacto.png` y `Movil.png`. La versión aprobada se implementó con elementos interactivos, CSS, JavaScript y recursos gráficos. Los prototipos son referencias de diseño.

Se integró el acceso desde Archivos. El libro se abre al entrar, usa doble página en escritorio y una en móvil, esquinas para pasar las hojas y navegación táctil. Se respetan los carteles completos. El buscador y los filtros de gestión quedan fuera de la lectura normal. Al pulsar se abre la leyenda completa, con posibilidad de ampliar la imagen. Se revisó la presentación de los textos largos y se dio más espacio al nombre. Sin cartel, el retrato se muestra más pequeño, desplazado a la derecha, oscurecido y semitransparente para simular tinta sobre el papel.

### Evolución de la identificación de imágenes

1. V1 incluía una colección de cuatro carteles para vincular manualmente. Los nombres de la copia eran `Aika.png`, `Alaska_1.png`, `Aaron_Lost.png` y `Angela_Lost.png`.
2. Tras el aviso de imágenes ausentes, V2 intentaba una coincidencia única por nombre corto o primer nombre entre esos cuatro personajes. Añadió el retrato o icono como alternativa.
3. La captura de aaPanel mostró más archivos, entre ellos `Aika_Lost.png`, `Aky_Lost.png`, `Artion_Lost.png`, `Catalina_Lost.png` y `Alaska_1.png`. V3 lee la carpeta `archivosdelgremio/memorial/` al abrir la página. Admite PNG, JPG y WebP. Normaliza mayúsculas y tildes.
4. Un cartel explícito disponible tiene prioridad. Después se prefiere el patrón `Nombre_Lost.png`, el sufijo numérico y por último el nombre simple. Las coincidencias ambiguas se resuelven con la pluma, en **Cartel del aventurero**. **Detectar por nombre** permite volver al modo automático. Si falta también el retrato o icono, queda el nombre.
5. El nombre del archivo solo ayuda a mostrar la imagen. La categoría, la identidad y el permiso se determinan por separado.

### Edición y datos

El DM puede inscribir, editar y cambiar la categoría con un formulario filtrable. Las opciones son automática, muerto, desaparecido, ascendido y legado. La categoría conmemorativa no cambia el estado oficial del PJ. El jugador puede modificar la leyenda y el cartel de sus personajes ya incluidos. V3 impide en PHP que se inscriba o cambie la categoría como jugador. El selector presenta nombres legibles y filtros sin exponer al usuario los identificadores internos.

Los campos y sus máximos en caracteres son fecha 100, causa 400, última misión 200, epitafio 700, últimas palabras 1.000, recuerdos 3.000, historia 4.000 y legado 3.000. El permiso del dueño se comprueba contra `DuenoReal`. Se excluyen los fusionados. Las funciones relevantes son `memorialKey`, `memorialCatalog`, `memorialImages`, `editable`, `category`, `prior` y `uploadPoster`.

- Los recuerdos se guardan en `FavorMeta` con clave `mem:` seguida del SHA-256 del ID del personaje.
- Las subidas se guardan en `media/memorial/`. Requieren GD con WebP y permisos de escritura. La colección del libro vive junto a `libro.css` y se conserva además de las subidas.
- La descarga usada correspondía a 006. Se incorporó lectura compatible para una posible tabla anterior `PersonajeMemorial` con `PersonajeID` y campos reconocibles. Solo se probó una simulación. Si el servidor tiene la 007, revisar campos, textos y rutas en una copia antes de editar. No ejecutar otra 007 a ciegas.

## 5. Crónicas

Se integró **Sugerir acontecimiento** en la sección existente. El jugador aporta título, año para ubicar el suceso en la línea temporal y descripción. Puede añadir fecha del mundo, personajes, otros nombres, imagen y notas adicionales. La fecha de fantasía acompaña a la descripción y las notas privadas quedan fuera del relato oficial.

V1 permitía al autor consultar sus sugerencias. A petición posterior, **V2 deja al jugador únicamente el envío**. El editor es la cuenta con rol `admin`. Solo el editor recibe el historial desde el servidor, ve los pendientes, corrige la propuesta, aprueba o rechaza con motivo opcional. La revisión amplió la interfaz y simplificó el formulario. El buscador ignora acentos y conserva las selecciones entre los filtros Todos, Elegidos y Sin elegir.

El aviso animado de la portada conserva la redacción solicitada por el propietario.

> Pueden haber discrepancias temporales de algunos eventos, pues los registros oficiales extraídos de algunos integrantes del gremio pueden llegar a ser dudosos o mal elaborados debido a varios factores (uso de alucinógenos, estado de ebriedad, entre otros)

Las solicitudes pasan por `cronicas/api.php` y `cronicas/propuestas.php`. Se almacenan en `FavorMeta` bajo `crp:` más el ID de la propuesta. Estados Pendiente, Aprobada y Rechazada. La aprobación comprueba el estado y la publicación previa, y registra el ID en `publishedProposals`. Se evita duplicar el evento al repetir una aprobación. Los pendientes no aparecen en la cronología pública.

El archivo vivo `cronicas/data/cronicas.json` se actualiza mediante el guardado de Crónicas al publicar. Conservarlo durante instalación y reversión. Mantener los permisos de escritura de `cronicas/data/` y `media/cronicas/`, así como GD con WebP. Se preservó la estructura de música y animaciones. La reproducción de audio quedó sin verificar.

## 6. Lanzador de dados

- V1 eliminó «Lanzar de nuevo» y «Cambiar dados». Dio prioridad al resultado y reorganizó Normal, Ventaja y Desventaja. El modo aparece bajo el resultado en escritorio y cerca de los controles de preparación en móvil.
- V2 reubicó cantidad y modificador bajo los tipos de dado, amplió el uso lateral del espacio y añadió un interruptor legible para alternar entre animación activada y tirada instantánea. Se introdujo el rótulo semitransparente «Lanzar».
- V3 movió «Lanzar» desde los controles pequeños a la animación grande y retiró el banner «La suerte está echada / El Favor de Jack / Lanza. Mira cómo gira el destino. Acepta el resultado».
- V3 guarda las **51 tiradas más recientes** en `localStorage` por cuenta y navegador, con un historial aparte para invitados. Sobrevive a recargas si el navegador admite almacenamiento. No recupera tiradas perdidas anteriormente ni las sincroniza entre dispositivos. Limpiar el almacenamiento o cerrar una sesión privada puede eliminar el historial local.
- Se mantuvieron las probabilidades, el motor matemático, modificadores, fórmulas, tiradas guardadas y la integración existente con Discord. No se enviaron mensajes reales a Discord ni se validó sincronización de cuenta.

## 7. Archivos del Gremio

V2 añadió edición de Fuerza, Destreza, Constitución, Inteligencia, Sabiduría y Carisma en `PersonajePerfil`. Permitía enteros de 0 a 30 y vaciar un valor. **Ese flujo de escritura directa quedó sustituido en V3**. No reinstalar el endpoint V2 por encima de V3.

V3 incorpora el filtro **Estado del personaje** y el botón **Modificar archivo** para el propietario de un PJ. Puede proponer cambios de nombre corto y completo, estatura, edad, sexo, raza, tipo de raza, clase, nivel, dotes, amenaza, estado, seis características, descripción, biografía y retrato. El formulario deja fuera propietario, categoría PJ/NPC, saldos, inventario y PDF. El panel de administración existente conserva sus funciones.

### Flujo de aprobación

1. `archivosdelgremio/app.js` abre la ficha editable. `caracteristicas.php` comprueba sesión, CSRF, PJ vigente, propiedad real y revisión. Las acciones son `read`, `send`, `list`, `approve` y `reject`.
2. Se guarda una sola solicitud pendiente por PJ en `FavorMeta`, usando `edpj:` más SHA-256 del ID. El contenido incluye ID, dueño, autor, nombre, identificador de solicitud, revisión, valores previos y cambios.
3. El DM entra a **Solicitudes de edición** desde el índice, compara y resuelve. Si cambió el dueño o el expediente, debe descartarse la solicitud desactualizada y pedir otra. Se comprueba la revisión antes de aplicar.
4. Una aprobación de estado usa el servicio de estado existente. Los retratos utilizan `media/characters/propuestas/`, GD y WebP. El flujo de retratos se integra en el historial visual existente. Los cambios propuestos no otorgan autoridad sobre la identidad de otro personaje.

## 8. Fichas V4 · Importación, reconocimiento y hoja

### Punto de partida y nuevo recorrido

El lector PHP previo dependía de nombres específicos de campos rellenables. Rechazaba documentos planos. El análisis local inicial de las diez fichas disponibles encontró 345 campos de formulario por archivo. Ese conteo corresponde a campos presentes, incluidos vacíos.

1. Elegir o arrastrar un PDF. El lector se inicia en el navegador. El importador y la vista Hoja cambiaron a pergamino, tinta, burdeos y detalles de latón. Se retiró la navegación duplicada del importador.
2. PDF.js muestra el documento con paginación y ampliación, lee formularios y extrae texto posicionado. El lector agrupa líneas y asocia etiquetas en español e inglés. Da prioridad a los valores nativos y puede buscar datos sobre o bajo rótulos impresos. Evita tratar un modificador con signo como puntuación de atributo.
3. Cuando falta texto suficiente y no se reconoce un formulario estructurado, se activa OCR. También existe **Buscar datos faltantes con OCR**. Se puede abrir **Ver o pegar texto** y completar campos vacíos. Las correcciones manuales se conservan al completar.
4. La revisión muestra la procedencia y el recuento de campos por grupo. Permite corregir personaje, clase y nivel, raza, trasfondo, alineamiento, jugador, atributos, combate, apariencia, historia, rasgos, equipo, tesoro, ataques y habilidades. La capa PHP conserva la interpretación de campos adicionales de la ficha original, incluidos conjuros y salvaciones. No se garantiza que cualquier diseño plano pueda reconstruir todos esos apartados.
5. Se necesita un nombre para comparar. Al comparar se envían el PDF y los valores revisados al sitio. El texto auxiliar no se envía por separado. La revisión se valida en PHP con una lista cerrada y se asocia a la subida temporal de esa sesión y usuario. El PDF original conserva su contenido.
6. Se propone un personaje editable ante una coincidencia única. Si hay personajes disponibles y la coincidencia es ambigua o falta, se debe elegir el destino o crear uno. Se preservan las comprobaciones de propietario, límite de activos y duplicados del alta existente.
7. El usuario compara los datos del expediente, conserva los antiguos o elige los nuevos y selecciona explícitamente los objetos que quiere incorporar. El dinero queda en Banca. Al confirmar se reemplazan la hoja y el PDF anteriores y se aplican los objetos seleccionados.
8. Para un PJ existente, los cambios al expediente propuestos por el jugador pasan a la bandeja del DM de Archivos V3. **La hoja, el PDF y los objetos elegidos se guardan al confirmar, aunque el expediente esté pendiente.** El DM conserva edición directa. El alta de un personaje nuevo sigue el flujo habitual y no equivale a una solicitud de edición.

### Implementación y límites

| Componente | Responsabilidad |
|---|---|
| `archivosdelgremio/importar-ficha.php` | Inicio, revisión, comparación, destino y confirmación. |
| `archivosdelgremio/lector/lectura.js` | Lectura y representación de páginas, progreso, OCR, edición y envío. |
| `archivosdelgremio/lector/campos.js` | Etiquetas bilingües, agrupación espacial, normalización y prioridades. |
| `includes/ficha-pdf.php` | Lector de formularios PHP y posibilidad de aceptar un documento plano con revisión. |
| `includes/ficha-revision.php` | Validación de valores y creación de propuestas compatibles con `edpj:`. |
| `includes/ficha-import.php` | Plan de comparación, alta, permisos, persistencia, inventario y conexión con propuestas. |
| `archivosdelgremio/hoja.php` y `ficha.css` | Vista de hoja y estilo compartido. |

- Se incorporaron localmente PDF.js 4.10.38, Tesseract.js 6.0.1, núcleo 6.1.2 y modelos de español e inglés de `@tesseract.js-data` 1.0.0, variante `4.0.0_best_int`. Los motores se sirven desde el sitio. El OCR no requiere una API de pago. `pdf-lib` se utilizó para generar casos de prueba.
- Hasta 15 MB por PDF. La lectura de texto y OCR cubre las primeras 10 páginas. Se conserva el documento completo. Máximo de 300 objetos detectados y 192 KiB para la revisión JSON. Las puntuaciones de características del importador admiten 1 a 30. El editor V3 tiene reglas propias.
- Los PDF cifrados requieren una copia sin contraseña. La escritura manuscrita, los escaneos inclinados, borrosos o complejos y las distribuciones poco habituales requieren revisión humana. La entrada principal es un PDF. El texto pegado sirve de ayuda en la revisión.
- Mantener escribible `archivosdelgremio/fichas/`. Los archivos temporales abandonados se limpian en visitas posteriores una vez superadas 24 horas. Revisar límites de carga y petición de PHP y Nginx. Comprobar que el servidor entrega JavaScript, workers y ambos archivos `.traineddata.gz`, y que el navegador admite módulos y WebAssembly.
- El formato de solicitudes se implementó también en `ficha-revision.php`. Si cambia el cálculo de revisión o el esquema de `caracteristicas.php`, verificar ambos flujos juntos para que el DM pueda resolver las propuestas del importador.

## 9. Pruebas realizadas y límites de la verificación

Se usaron PHP 8.3, MariaDB 10.11 y Chrome automatizado con Playwright en un entorno aislado con registros ficticios. Vistas de referencia de 1440 × 950 y 390 × 844 en las primeras entregas, y 1120 × 920 y 390 × 820 para el lector. La vista móvil fue emulada en Chrome. Los servicios temporales de la última prueba se cerraron y su carpeta temporal se eliminó.

| Área | Evidencia local |
|---|---|
| Memorial | Navegación y gesto táctil, ampliación, lectura larga, edición propia, rechazo de escritura ajena y CSRF inválido, subida PNG a WebP, exclusión de fusionados, edición obsoleta, categoría sin cambiar estado, filtros de DM, lectura de carteles de muestra y retrato alternativo. |
| Crónicas | Envío con imagen y personajes, búsqueda, selección persistente, privacidad del historial, bloqueo de publicación directa, aprobación editada, rechazo con motivo y segundo intento de aprobación sin duplicar publicación. |
| Dados | d20, ventaja y desventaja, d6 con modificador, dos d6, cambio instantáneo, repetición desde el dado grande, fórmula `2d8+5`, recarga, historial y total. |
| Archivos | Filtro por estado, edición del dueño, perfil previo ausente, bloqueo de acceso ajeno y CSRF inválido, propuestas duplicadas, aprobación con retrato, rechazo y conservación del dueño al cambiar estado. |
| Fichas | PDF rellenable sintético, texto seleccionable y escaneo limpio. Texto y OCR devolvieron los mismos 14 valores. Se corrigió Fuerza a 16, se aprobó con el DM y se consultó la base ficticia. El valor final fue 16 y el inventario quedó con cero objetos al no marcar ninguno. |
| Compatibilidad | En las diez fichas locales el navegador encontró el nombre y los seis atributos mediante campos nativos. Se recogieron conteos sin enviar esos archivos al servidor de prueba. También se probaron etiquetas inglesas, equipo multilínea, valores en cuadrícula y separación entre puntuaciones y modificadores. |

El resultado de 14 valores coincidentes corresponde a un ejemplo controlado. Los diez documentos de la copia eran rellenables y no constituyen una prueba de precisión sobre diez escaneos. Tampoco se comprobó la 007 real, el conjunto de imágenes actual del servidor, el audio, Discord en vivo, móviles físicos o el despliegue efectivo en producción.

## 10. Material de trabajo y entregas

La carpeta raíz local del proyecto se llama `Actualización Digital Favor de Jack`. Todas las rutas siguientes son relativas a ella. Si Claude recibe solo este documento, necesitará acceso a los archivos pertinentes para modificar el código o reconstruir paquetes.

- **V1** · Fuentes en `M/`, `C/` y `D/`. Empaquetador `empaquetar.py`. Paquetes históricos `01-Memorial.zip`, `02-Cronicas.zip` y `03-Dados.zip`.
- **V2** · Fuentes en `revision/M/`, `revision/C/`, `revision/D/`, `revision/A/`. Empaquetador `revision/entregar.py`. Paquetes históricos `01-Memorial-v2.zip`, `02-Cronicas-v2.zip`, `03-Dados-v2.zip` y `04-Archivos-v2.zip`.
- **V3** · `v3/entregar.py` y guías en `Entrega-3/Memorial.md`, `Entrega-3/Dados.md` y `Entrega-3/Archivos.md`. Paquetes históricos `Memorial-v3.zip`, `Dados-v3.zip` y `Archivos-v3.zip`. El parche del Memorial contenía `memorial.php`, `memorial/libro.js` y `memorial/libro.css` dentro de Archivos.
- **V4** · `fichas/package.py` generó `Fichas-v4.zip` con 22 archivos y volvió a empaquetar Archivos V3 por separado. Se entregaron guía y capturas de inicio, revisión y móvil. Los originales de las vistas están en `fichas/inicio.jpg`, `fichas/text.jpg`, `fichas/form.jpg` y `fichas/scan.jpg`.
- **Estado al redactar el traspaso** · No se encontraron ZIP en el espacio de trabajo revisado. Las rutas de fuentes consolidadas de la sección 1 sí estaban disponibles. La ausencia local de los paquetes no indica qué se instaló en aaPanel. Los scripts de empaquetado comparan con entornos temporales de prueba que pueden haber sido retirados. Revisarlos antes de volver a ejecutarlos.
- **Pruebas reproducibles** · `pruebas/check.cjs`, `extra.cjs`, `revision.cjs`, `tercera.cjs`, `extra3.cjs`, `filtro3.cjs`, `lector.cjs`, `compat.cjs` y `fin.cjs` en la carpeta de pruebas, además de `fichas/cases.mjs`. Las capturas están repartidas en `pruebas/`, `revision/`, `v3/` y `fichas/`. Preparar un entorno local nuevo con datos ficticios para repetir las pruebas. Excluir los scripts de ensayo y sus sesiones simuladas del sitio público.

### Inventario de fuentes consolidadas

Cada ruta se interpreta desde la raíz del sitio después de quitar el prefijo local indicado. Este inventario describe los archivos disponibles. Compararlos con el servidor antes de copiar, especialmente los carteles.

#### v3/M · 10 archivos

- `archivosdelgremio/index.php`
- `archivosdelgremio/memorial.php`
- `archivosdelgremio/memorial/Aaron_Lost.png`
- `archivosdelgremio/memorial/Aika.png`
- `archivosdelgremio/memorial/Alaska_1.png`
- `archivosdelgremio/memorial/Angela_Lost.png`
- `archivosdelgremio/memorial/libro.css`
- `archivosdelgremio/memorial/libro.js`
- `archivosdelgremio/memorial/mesa.png`
- `archivosdelgremio/memorial/tomo.svg`

#### revision/C · 5 archivos

- `cronicas/api.php`
- `cronicas/assets/propuestas.css`
- `cronicas/assets/propuestas.js`
- `cronicas/index.php`
- `cronicas/propuestas.php`

#### v3/D · 3 archivos

- `rolldice/destino.css`
- `rolldice/destino.js`
- `rolldice/index.php`

#### v3/A · 2 archivos

- `archivosdelgremio/app.js`
- `archivosdelgremio/caracteristicas.php`

#### fichas/site · 22 archivos

- `archivosdelgremio/ficha.css`
- `archivosdelgremio/hoja.php`
- `archivosdelgremio/importar-ficha.php`
- `archivosdelgremio/lector/campos.js`
- `archivosdelgremio/lector/eng.traineddata.gz`
- `archivosdelgremio/lector/IDIOMAS.txt`
- `archivosdelgremio/lector/lectura.js`
- `archivosdelgremio/lector/pdf.js`
- `archivosdelgremio/lector/pdf.worker.js`
- `archivosdelgremio/lector/pdfjs-dist-LICENSE.txt`
- `archivosdelgremio/lector/spa.traineddata.gz`
- `archivosdelgremio/lector/tesseract-core-lstm.wasm.js`
- `archivosdelgremio/lector/tesseract-core-simd-lstm.wasm.js`
- `archivosdelgremio/lector/tesseract.js-core-LICENSE.txt`
- `archivosdelgremio/lector/tesseract.js-LICENSE.txt`
- `archivosdelgremio/lector/tesseract.min.js`
- `archivosdelgremio/lector/tesseract.min.js.LICENSE.txt`
- `archivosdelgremio/lector/worker.min.js`
- `archivosdelgremio/lector/worker.min.js.LICENSE.txt`
- `includes/ficha-import.php`
- `includes/ficha-pdf.php`
- `includes/ficha-revision.php`

## 11. Instalación y reversión en aaPanel

1. Identificar qué módulos están instalados. Exportar un respaldo desde el panel del DM y guardar fuera de la carpeta pública las versiones actuales de los archivos que se sustituirán. Comparar cambios hechos después de la copia original.
2. En una copia de prueba, preparar solo las rutas necesarias para cada módulo. Evitar mezclar dos versiones de un mismo archivo. Si se parte de 006 sin Memorial, incluir el acceso desde Archivos y los recursos de la versión consolidada. Si ya está V2, el parche Memorial V3 solo actualiza los tres archivos indicados. Conservar siempre los carteles actuales.
3. Para el lector, comprobar antes que el DM dispone de **Solicitudes de edición** de Archivos V3. Si ya funciona, basta el paquete V4 del lector. Crónicas V2 y Dados V3 se actualizan de forma independiente. No se añadió una migración en estas entregas.
4. Verificar sintaxis y contenido del ZIP, mantener las rutas relativas y extraer en la raíz de bonfyr.cl. Combinar directorios y sustituir únicamente archivos revisados. Retirar el ZIP del servidor y recargar sin caché. No enviar la copia íntegra de aaPanel a terceros porque puede contener configuración privada, respaldos y datos reales.
5. Probar con jugador y DM en la copia. Revisar las esquinas del libro, imágenes, inscripción y permisos, privacidad de las sugerencias, historial de tiradas tras recargar, solicitud de edición y lectura de PDF. Confirmar que las rutas de imágenes, JavaScript y modelos responden correctamente.
6. Para revertir, restaurar el código respaldado y retirar solo archivos añadidos que antes no existían. Conservar la base de datos, carteles, retratos, PDF, recursos de los usuarios y cronología viva. Resolver solicitudes pendientes antes de retirar Archivos V3. Volver a V2 recuperaría la edición directa de atributos. Revertir código no revierte cambios ya guardados ni eventos publicados.

## 12. Puntos que Claude debe confirmar al retomar

- Qué versión corre actualmente en aaPanel y qué archivos se editaron allí después de la descarga.
- Si existe la migración 007 real y cómo son sus datos antes de intervenir en el Memorial.
- Si la bandeja de aprobación de Archivos V3 está operativa junto al lector V4. Una prueba de cambio de un atributo debe llegar al DM una sola vez.
- Si el nuevo trabajo afecta al OCR, usar ejemplos autorizados del formato que falla y separar problemas de extracción, de interpretación de etiquetas y de guardado.
- Si el propietario solo pide continuar una mejora puntual, limitar el trabajo a ese módulo y sus dependencias. Este traspaso documenta el contexto y no autoriza un despliegue en producción.

_Fin del traspaso · 14 de diciembre de 2026._
