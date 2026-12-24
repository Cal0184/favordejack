# Wikidot de Bonfyr · cómo está hecha y cómo se ve

Guía corta para quien vaya a mejorar el aspecto de la Wikidot (otra persona, ChatGPT u otro
asistente). Describe la estructura, no el contenido. Estado: diseño 03 «Índice del erudito»
(diciembre de 2026, sobre el PR #36). Si el código y esta guía no coinciden, manda el código.

**Qué es.** Un compendio de D&D 5e (reglas de 2014) en español dentro de Bonfyr.cl, en
`/wikidot/`: conjuros, clases, razas, trasfondos, dotes, objetos mágicos, bestiario, reglas y un
índice de lo que no está en el SRD. El admin tiene además una biblioteca privada.

**Cómo está hecha.** PHP 8 sin framework, JavaScript y CSS sin librerías ni paso de compilación.
La parte pública no usa la base de datos: lee archivos JSON. La página es una sola: el HTML de
cada sección lo pinta `wikidot-bonfyr.js` según la dirección después del `#`.

**Biblioteca del gremio (diciembre de 2026).** En el servidor se añadió una versión para todos:
`index.php` carga `assets/wikidot-bonfyr.js` (copia de `wikidot.js` con la biblioteca para quien
inicia sesión, vía `gremio-api.php` + `gremio-lib.php`). Desde el 21-12-2026 ese guion se usa con y
sin sesión; `wikidot.js` queda solo de respaldo (si falta `wikidot-bonfyr.js`). **Los cambios de
diseño se hacen en `wikidot-bonfyr.js`.** `gremio.js` y `gremio.css` no los carga ninguna página.

## 1. Archivos

```
wikidot/
├─ index.php        Esqueleto HTML de la página + datos de arranque (#wd-boot)
├─ api.php          Entrega los JSON (?datos=…&v=…) y guarda la biblioteca privada (solo admin)
├─ lib.php          Constantes y funciones PHP (categorías, direcciones, guardado seguro)
├─ assets/
│  ├─ wikidot.css   Estilos de la Wikidot (solo se cargan en esta página)
│  ├─ wikidot.js    Router por # y todas las vistas (plantillas HTML)
│  ├─ iconos.svg    Sprite de <symbol>: 9 símbolos de categoría (ico-conjuros…ico-varios),
│  │                ico-d20, ico-biblioteca, ico-filtro y los iconos de datos (ico-tiempo…)
│  ├─ arte/         dragon-800/1600.webp (grabado de la portada), dragon-cabeza-550/1100.webp
│  │                (ficha de los dragones) y papel.webp
│  ├─ fuentes/      EB Garamond 700–800 y cursiva, recorte latino (licencia OFL, OFL.txt)
│  ├─ consulta.css  Fichas emergentes y buscador Ctrl + K (se cargan en TODO el sitio)
│  └─ consulta.js   Lógica de lo anterior
├─ data/*.json      Contenido. Se genera con herramientas/; no se edita a mano
├─ herramientas/    Scripts Python que generan data/ y, en arte/, las ilustraciones (no se suben)
└─ privado/         Biblioteca privada del admin (dato vivo: fuera de Git y de los zip)
```

Archivos comunes del sitio que la Wikidot usa (no se tocan desde la Wikidot):

- `includes/site.php`: `favor_head()` pone las fuentes (Cinzel 600 y EB Garamond 400/600),
  `assets/favor-ui.css`, `assets/favor-ui.js` y la consulta rápida (`favor_consulta_tags()`);
  `favor_site_bar()` pinta la barra superior del sitio (y en el móvil, la barra inferior `.favor-tabbar`).
- `assets/favor-ui.css`: estilos de esa barra y reglas comunes (por ejemplo, el marco de foco y los
  44 px mínimos de los botones en pantallas táctiles).

## 2. Esqueleto de la página (`index.php`)

```html
<body class="wd-body">
  <!-- barra común del sitio: favor_site_bar() (oscura, no cambia) -->
  <main class="wd" id="wd" data-modo="portada">   <!-- «portada» o «interior»; lo cambia wikidot.js -->
    <script>/* con un enlace directo (#/conjuros…) pone data-modo="interior" antes del primer pintado */</script>
    <header class="wd-head">
      <div class="wd-head-txt">
        <a class="wd-title" href="#/"><h1>Wikidot</h1></a>
        <span class="wd-filete" aria-hidden="true"><svg class="wd-ico"><use href="assets/iconos.svg?v=…#ico-d20"/></svg></span>
        <p class="wd-sub">Compendio de D&D 5e · Reglas de 2014</p>
        <div class="wd-search" role="search"><svg class="wd-lupa"/><label class="wd-sr" for="wd-q">…</label>
          <input type="search" id="wd-q"><button class="wd-atajo" id="wd-atajo" hidden><kbd>Ctrl K</kbd></button></div>
      </div>
      <div class="wd-grabado" aria-hidden="true"></div>   <!-- dragón de fondo, solo en la portada -->
    </header>
    <nav class="wd-tabs" id="wd-tabs"><!-- categorías: <a href="#/conjuros" aria-current="page"><svg class="wd-ico"/><span>Conjuros</span></a> --></nav>
    <section class="wd-vista" id="wd-vista" aria-live="polite"><!-- aquí pinta wikidot.js cada vista --></section>
  </main>
  <div class="wd-toast" id="wd-toast" role="status" hidden><!-- resultado de una tirada de dados --></div>
  <script type="application/json" id="wd-boot">{"datos": {…}, "api": "api.php", "admin": false, "csrf": "", "iconos": "assets/iconos.svg?v=…"}</script>
</body>
```

- **Dos cabeceras con el mismo HTML.** `data-modo="portada"`: título grande, filete con el d20,
  subtítulo, buscador y el grabado a la derecha. `data-modo="interior"` (cualquier sección): una
  fila con marca, subtítulo y buscador, y debajo las pestañas de categorías. El router lo cambia en
  cada navegación (también con Atrás/Adelante).
- **En la portada no hay pestañas** (el índice de nueve entradas ya lleva a cada sección); solo
  aparece «Mi biblioteca» para el admin.
- `#wd-atajo` se muestra solo con ratón y teclado si existe `window.FavorConsulta`; abre el buscador Ctrl + K.
- **Sin texto de bienvenida ni créditos.** El dueño los quitó el 2026-12-20 (portada y pie
  `.wd-pie`). Si algún día se quieren de vuelta, el texto literal está en el historial de Git:
  `git show 7bf45e5:wikidot/index.php` (pie) y `git show 7bf45e5:wikidot/assets/wikidot.js` (portada).

## 3. Rutas y vistas (`wikidot.js`)

| Dirección | Vista (función) | Qué se ve |
|---|---|---|
| `#/` | `vistaInicio` | Portada: índice de nueve entradas y nota de la consulta rápida |
| `#/conjuros`, `#/conjuros/<id>` | `vistaConjuros`, `vistaConjuro` | Lista con filtros, ficha |
| `#/clases`, `#/clases/<id>/<rasgo>` | `vistaClases`, `vistaClase` | Clases, ficha con índice lateral de rasgos; las subclases van dentro del rasgo del nivel en que se eligen |
| `#/razas`, `#/trasfondos`, `#/dotes` (+`/<id>`) | `vistaSimple` | Lista y ficha |
| `#/objetos`, `#/objetos/<id>` | `vistaObjetos`, `vistaObjeto` | Lista con filtros, ficha |
| `#/monstruos`, `#/monstruos/<id>/<rasgo>` | `vistaMonstruos`, `vistaMonstruo` | Bestiario con filtros, bloque de estadísticas |
| `#/reglas`, `#/reglas/<id>/<apartado>` | `vistaReglas` | Grupos de reglas, lectura con índice lateral |
| `#/varios` | `vistaVarios` | Fichas «Varios» de la biblioteca por tema (sin sesión: índice de la wiki) |
| `#/buscar/<texto>` | `vistaBuscar` | Todos los resultados: el motor de Ctrl + K (nombres y apartados) más la wiki en inglés y la biblioteca privada |
| `#/biblioteca`, `#/p/<cat>/<id>`, `#/nueva/<cat>` | `vistaBiblioteca`, `vistaPrivada` | Biblioteca privada (solo admin) |

Flujo: `router()` lee el `#`, pone `data-modo` en `#wd`, la vista escribe `$vista.innerHTML`,
`anclarTitulos()` da un `id` a los títulos (`h-…`), `marcarOpcionales()` añade la marca «Opcional»,
`prepararDados()` hace enfocables los dados y,
si la dirección trae un tercer tramo, `irAncla()` baja hasta él y lo resalta (`.wd-resalte`). Todo
texto se escapa con `esc()`; el HTML que viene de los datos pasa por `seguro()` (lista blanca).

Piezas reutilizables (úsalas en vistas nuevas en lugar de escribir el HTML a mano):

| Función | Devuelve |
|---|---|
| `ico(id, clase)` | `<svg class="wd-ico"><use href="iconos.svg#ico-<id>"></svg>` con `aria-hidden` |
| `regla(dado)` | Filete decorativo con el d20 (`true`) o con un rombo (`false`) |
| `migas(partes)` | Ruta de migas + enlace «‹ Volver a …» (este se ve solo en el móvil) |
| `cabecera(c, desc, emblema)` | Cabecera de una lista: emblema, título, descripción y filete |
| `cabFicha(emblema, nombre, en, lineaHtml)` | Cabecera de una ficha: emblema, nombre, nombre en inglés, línea de tipo |
| `campoNombre`, `botonFiltros`, `prepararFiltros`, `contarFiltros`, `sinResultados`, `alLimpiar` | Panel de filtros (plegable en el móvil, «Filtros (n)» con la cuenta real) y aviso de lista vacía con «Quitar filtros» |
| `EXT` | Marca de enlace externo: `↗` + texto para lectores de pantalla |
| `aviso(html, dado)` | Aviso inferior (`#wd-toast`) con botón de cerrar |
| `OPCIONAL`, `esOpcional(cat, id)` | Marca `<span class="wd-tag wd-opcional">Opcional</span>` y si una categoría o regla es opcional |

**Reglas opcionales.** Llevan la marca «Opcional»: las dotes (portada, lista y ficha), las reglas
de `REGLAS_OPCIONALES` (`multiclase`, `opciones-de-personalizacion`; también en el índice lateral,
la lista de reglas y la búsqueda), todo título que empieza por «Variante» (también las variantes del
bestiario) y los párrafos que empiezan con «Opcionalmente». `marcarOpcionales(raiz)` lo hace después
de `anclarTitulos()`, así que no cambia ninguna ancla. `consulta.js` tiene su propia copia de
`REGLAS_OPCIONALES` para el buscador: si se añade una regla, cámbiala en los dos archivos.

**Subclases en su nivel** (`subclasesEnSuNivel(c)` en `vistaClase`). Los datos traen las subclases
al final del texto de la clase (dos `h2`: el tipo de subclase y la del SRD). Dentro del rasgo con el
que se elige (Tradición arcana, Juramento sagrado…) queda la explicación del tipo de subclase y
«Elige una subclase»: **todas las subclases como tarjetas iguales** (`elegirSubclase()`), la del SRD
una más, en el lugar de su gemela de la wiki (p. ej. Ladrón = Thief, no se repite ni va primera). Cada una
se lee en su propia página: la del SRD en `#/clases/<id>/sub/srd` (`vistaSubclaseSrd`), las de la
biblioteca en `#/p/clases/<id>`. Al pie de ambas, `pieSubclase()`: «‹ Volver a <clase>» (a
`#/clases/<id>/otras-subclases`) y las demás subclases para saltar entre ellas. Las anclas de la
subclase del SRD (`h-ladron`, `r-…` de sus rasgos) abren esa página, así que los enlaces del
buscador siguen funcionando. Si los datos no encajan, la ficha queda como antes.

**Lo que el SRD no trae** (`completarClase(c)`, diciembre 2026). La línea «Subclase del SRD» ya no
se muestra y el título de esa subclase no queda suelto al final de la clase; «Tu Beneficio del
Pacto» (pactos con el Infernal) se lee en la página del Infernal. «Estilo de combate» muestra solo
las opciones de la propia clase. Con sesión, se lee la ficha de la clase en la biblioteca (`warlock`,
`fighter`…; texto original y traducido van en el mismo orden, se emparejan por sus títulos en
inglés) y se añaden: «Más opciones» en Estilo de combate, Metamagia y Beneficio del Pacto (las que
no están en `SRD_OPCIONES`), «Todas las invocaciones» (ficha `warlock-eldritch-invocations`) y
«Rasgos opcionales» (títulos «(Optional)», anclas `opc-…`, también en el índice lateral). Las notas
de Foundry («Nota de Foundry…», «Puedes arrastrar…») llevan todas el estilo `.wd-foundry`
(`notasFoundry()`), y los «\n» escritos como texto en el SRD se convierten en saltos de línea en
`seguro()`. **Regla de la casa:** el monje usa el dado de Artes Marciales de 2024 (1d6/1d8/1d10/1d12
en los niveles 1/5/11/17; `monjeComo2024()`).

**Clases fuera del SRD** (Artífice, Cazador de sangre, Místico) van en `#/clases` con las demás, en
orden alfabético; su página `#/clases/<ficha>` (`vistaClaseFuera`) muestra la ficha de la biblioteca
(`artificer`, `blood-hunter`, `mystic`) y sus subclases como tarjetas. Sin sesión, la tarjeta abre
la wiki. **El Místico va bajo llave** (`LLAVES` en el JS, `WD_BAJO_LLAVE` en `gremio-lib.php`): sus
fichas (`mystic`, `mystic-…`) no salen en la lista ni se leen sin permiso, aunque estén compartidas.
El jugador pulsa «Pedir permiso al DM» (acción `pedir-llave`); el DM ve las solicitudes al pie de la
página del Místico y las permite, rechaza o quita (`llave-resolver`). Se guardan en
`privado/_llaves.json` (dato vivo).

**Nada sale de Bonfyr para leer** (diciembre 2026). Todo nombre con ficha abre `#/p/<cat>/<id>`
(`fichaLocal()`, también si la ficha está en otra categoría); sin sesión, esa página pide iniciar
sesión (`avisoSesion()`, vuelve a la misma dirección) y, si no está compartida o está bajo llave, lo
explica (`fichaNoLegible()`). Las entradas del índice sin ficha se muestran como texto, sin enlace.
El enlace «Página de origen» a la wiki solo lo ve el DM. Cada categoría muestra al final «Más en la
Biblioteca del gremio» con todas sus fichas que la página no enlaza (`seccionBiblioteca()`; las
gemelas del SRD, mismo nombre en inglés, no se repiten) y cada página del SRD enlaza su gemela de la
biblioteca (`enlaceGemela()`). En `formato()`, los enlaces `[texto](wiki)` van a la ficha de Bonfyr
(o quedan como texto) y los enlaces vacíos `[](…)` no se muestran.

**Ronda del 23-12-2026** (pedido de Cal en 16 puntos):
- **Clases de la biblioteca con la plantilla común** (`clasePlantilla()`): Artífice, Cazador de sangre,
  Místico y Escriba rúnico (`clasesBiblioteca()`, la única clase de la biblioteca sin entrada en el
  índice) se leen como las del SRD: tabla con los rasgos enlazados (`#/clases/<id>/r-<rasgo>`), índice
  lateral, «Rasgos de clase» y «Elige una subclase» dentro del rasgo que la elige (`RASGO_SUBCLASE`).
  Los rasgos se reconocen por la tabla del texto original (inglés). Las fichas de rasgo («Infusiones»,
  «Maldiciones de sangre», «Mutágenos», talentos y disciplinas psiónicas) van en su rasgo
  (`FICHA_DE_RASGO`); las subclases de la biblioteca sin índice (UA), en su clase (`subclasesExtra()`).
  Clases ya no tiene lista «Más en la Biblioteca del gremio».
- **Místico**: el candado se ve siempre (también el DM y quien tiene permiso: `lineaLlave()`,
  `llaveDeFicha()`). El rechazo del DM se guarda en `_llaves.json` (`rechazadas`) y el jugador lo ve.
- **Razas, Trasfondos y Dotes**: un catálogo único alfabético con filtro (`catalogo()`), sin bloques por
  procedencia; la ficha gemela de una entrada oficial se abre desde esa entrada. Nombres visibles
  revisados en `NOMBRE_FICHA` y sin «Antecedentes:» (`sinPrefijo()`), sin cambiar ids.
- **Migas**: una ficha cuelga de su categoría (`migasDeFicha()`), no de «Biblioteca · …». Al volver de
  una ficha a su lista se recuperan filtro y posición (`sessionStorage`: `wd-posiciones`, `wd-filtros`);
  desde la búsqueda global aparece «Volver a los resultados» (`wd-desde-busqueda`).
- **Páginas índice** (Objetos maravillosos, Venenos, Equipo de asedio): cada fila enlaza la ficha del
  objeto (`enlazarHijas()`, por el texto original).
- Sin «SRD» en textos de la interfaz (descripciones, cuentas de la portada, filtros, búsqueda); la
  atribución del bestiario sigue en su pie.

**Ronda del 24-12-2026** (Cal, puntos 17–20):
- **Lectura pública**: el compendio completo se lee sin iniciar sesión. `index.php` carga
  `wikidot-bonfyr.js` para todos (`boot.sesion` dice si hay cuenta; `csrf` solo con sesión) y
  `gremio-api.php` atiende `lista` y `leer` sin cuenta como usuario 0: solo fichas compartidas, nunca
  las notas del DM ni las fichas bajo llave. Todo lo demás (pedir llave, editar, compartir) sigue
  pidiendo sesión y CSRF. El Místico sigue bajo llave: un visitante ve el candado y «inicia sesión».
- **Sin «Biblioteca del gremio»** como sección: no hay pestaña ni enlaces «Ver las N fichas…».
  `#/biblioteca` queda solo para el DM (lista de gestión); a los demás los lleva al índice.
- **Conjuros y Objetos mágicos**: una sola tabla con los oficiales y los de las fichas
  (`fichasDeLista()`); nivel, escuela, ritual, concentración, tiempo, alcance, componentes y clases, o
  tipo, rareza y sintonía, salen de `wd_meta()` en `gremio-lib.php` (leídos de la primera línea del
  texto original y de la traducción). Las páginas que reúnen otras (listas por clase o por libro) van
  plegadas al final (`listaFichas()`).
- **Equipamiento** (`#/equipo`, `EQUIPO`): las diez secciones de equipo normal; sus fichas hijas
  (venenos, asedio) cuelgan de ellas en las migas.
- **Razas y linajes** (`vistaRazas()`): tarjetas por naturaleza y ambientación (`GRUPOS_RAZA`), con
  filtro por nombre y por grupo. **Página única por raza** (`vistaRaza()`, `#/razas/<id>`; las fichas
  `#/p/razas/<id>` llevan ahí): descripción general, rasgos raciales (los oficiales en español si
  existen), «Subrazas y linajes» y «Otras versiones» como desplegables con ancla (`#/razas/<id>/s-…`),
  y «Variantes adicionales» (`VARIANTES_RAZA`: Eladrín, Duergar, las versiones UA…). Los cuatro
  genasi forman `#/razas/genasi`. Resumen y número de subrazas de cada tarjeta: `wd_meta()`.
- **Búsqueda** (`#/buscar/<texto>`): resultados agrupados por categoría (Conjuros, Clases, Subclases,
  Razas, Equipamiento…) con filtros, sin repetir gemelas, en español o inglés.

**Varios** muestra las fichas de esa categoría ordenadas por tema (`TEMAS_VARIOS`).

### HTML de cada tipo de vista (simplificado)

```html
<!-- Común a las vistas interiores -->
<div class="wd-ruta"><a class="wd-volver" href="#/conjuros">Volver a Conjuros</a>
  <nav class="wd-migas"><a href="#/">Inicio</a><span class="wd-sep">›</span><a href="#/conjuros">Conjuros</a><span class="wd-sep">›</span><span aria-current="page">Bola de fuego</span></nav></div>

<!-- Portada: cada entrada es un solo enlace; orden por columnas (Conjuros/Clases/Razas, …) -->
<ul class="wd-entradas"><li><a class="wd-entrada" href="#/conjuros">
  <svg class="wd-ico wd-entrada-ico"/> <span class="wd-entrada-txt"><span class="wd-entrada-n">Conjuros</span>
  <span class="wd-entrada-d">descripción</span><span class="wd-entrada-num">319 en el SRD</span></span>
  <span class="wd-chevron">›</span></a></li>…</ul>
<div class="wd-regla wd-regla-rombo"><i></i></div>
<section class="wd-colofon" aria-label="Consulta rápida"><p class="wd-nota">Consulta rápida: … <kbd>Ctrl</kbd> + <kbd>K</kbd> …</p></section>

<!-- Cabecera de una lista -->
<header class="wd-seccion"><svg class="wd-ico wd-emblema"/><div><h2>Conjuros</h2><p>descripción</p></div></header>
<div class="wd-regla"><svg class="wd-ico"/></div>

<!-- Lista con filtros (conjuros, objetos, bestiario) -->
<div class="wd-barra">                                   <!-- .wd-abierta: panel abierto en el móvil -->
  <button class="wd-btn wd-filtros-boton" aria-expanded="false" aria-controls="wd-panel">Filtros <span class="wd-filtros-n"> (2)</span></button>
  <div class="wd-panel" id="wd-panel"><div class="wd-filtros">
    <label class="wd-campo"><svg class="wd-lupa"/><span class="wd-sr">…</span><input type="search" id="wd-fq"></label>
    <label class="wd-sel"><span class="wd-etq">Clase:</span><select id="wd-fclase">…</select></label>
    <label class="wd-check"><input type="checkbox" id="wd-frit"> Ritual</label></div></div>
  <div class="wd-niveles"><span id="wd-niv-et">Nivel:</span>
    <div class="wd-niveles-tabs" role="tablist" aria-labelledby="wd-niv-et"><button role="tab" aria-selected="true" data-nivel="todos">Todos</button>…</div></div>
</div>
<div id="wd-res">
  <p class="wd-cuenta"><strong>41</strong> conjuros · nivel 3</p>
  <h2 class="wd-subt">Nivel 3 <small>41</small></h2>
  <div class="wd-tabla"><table class="wd-lista"><thead><tr><th scope="col">Conjuro</th>…</tr></thead>
    <tbody><tr><td><a href="#/conjuros/…">Nombre</a> <span class="wd-tag">R</span></td><td data-et="Sintonía:">…</td></tr></tbody></table></div>
  <!-- sin resultados: <div class="wd-vacio">…<button data-limpiar>Quitar filtros y ver la lista completa</button></div> -->
</div>

<!-- Ficha: conjuro, objeto, raza, dote… -->
<article class="wd-ficha">                         <!-- .wd-ficha-ancha en reglas y clases -->
  <header class="wd-ficha-cab"><svg class="wd-ico wd-emblema"/><div class="wd-ficha-tit">
    <h2>Bola de fuego</h2><p class="wd-en" lang="en">Fireball</p><p class="wd-linea">Evocación de nivel 3</p></div></header>
  <dl class="wd-datos"><div><dt><svg class="wd-ico"/>Tiempo de lanzamiento</dt><dd>1 acción</dd></div>…
    <div class="wd-dato-ancho"><dt>…Materiales</dt><dd>…</dd></div></dl>
  <div class="wd-texto"><p>… <span class="wd-dado" data-tirada="8d6" role="button" tabindex="0">8d6</span> …</p></div>
  <p class="wd-listas"><strong>Listas de conjuros:</strong> <button class="wd-link">Mago</button>…</p>
</article>

<!-- Clase y regla: índice lateral (240 px; en el móvil se pliega antes del texto) -->
<div class="wd-lectura">
  <aside class="wd-lateral"><details open><summary>Rasgos de clase</summary>
    <nav><a href="#/clases/mago/r-…" data-sec="r-…" aria-current="location">…</a>…</nav></details></aside>
  <div class="wd-cuerpo"><div class="wd-texto">…</div>
    <section class="wd-rasgo" id="r-…"><h3>…</h3><div class="wd-texto">…</div></section></div>
</div>

<!-- Clase: bloque de subclases dentro del rasgo del nivel en que se elige -->
<section class="wd-rasgo" id="r-…"><h3>Tradición arcana</h3><div class="wd-texto">…</div>
  <section class="wd-subclases" aria-label="Subclases de Mago">
    <p class="wd-subclases-etq">Subclases · se elige en el nivel 2</p>
    <div class="wd-texto"><h4 id="h-tradiciones-arcanas">…</h4>…</div>
    <div class="wd-sub-elegir" id="otras-subclases"><h4>Elige una subclase</h4><p class="wd-nota">…</p>
      <div class="wd-sub-grupo"><h4>Publicadas</h4><ul class="wd-sub-grid">
        <li><a class="wd-sub-carta" href="#/clases/mago/sub/srd"><strong>Escuela de Evocación</strong><small lang="en">…</small></a></li>
        <li><a class="wd-sub-carta wd-sub-ext" href="https://…" target="_blank">…↗</a></li>…</ul></div>…</div></section></section>
<!-- en el índice lateral, «Elegir subclase» lleva class="wd-lat-sub" (sangrada) -->

<!-- Pie de una subclase (SRD o biblioteca); la tarjeta abierta lleva aria-current="page" -->
<nav class="wd-sub-pie" aria-label="Subclases de Mago"><a class="wd-btn wd-sub-volver" href="#/clases/mago/otras-subclases">‹ Volver a Mago</a>
  <h3>Otras subclases de Mago</h3><div class="wd-sub-grupo">…</div></nav>

<!-- Monstruo -->
<article class="wd-ficha wd-mon">
  <div class="wd-mon-cab wd-con-arte">               <!-- .wd-con-arte solo en dragones -->
    <div class="wd-mon-principal"><header class="wd-ficha-cab">…</header>
      <div class="wd-mon-vitales"><div class="wd-mon-vital"><svg/><strong>Clase de Armadura</strong><span>19</span></div>…</div>
      <div class="wd-mon-car" role="table"><div role="row"><div role="cell"><abbr title="Fuerza">FUE</abbr>27
        <span class="wd-dado wd-mod" data-tirada="1d20+8">(+8)</span></div>…</div></div></div>
    <div class="wd-mon-arte" aria-hidden="true"></div></div>
  <div class="wd-mon-bloque wd-mon-campos"><p><strong>Sentidos</strong> …</p>…</div>
  <div class="wd-texto wd-mon-texto wd-mon-cols">   <!-- dos columnas solo si hay rasgos y acciones -->
    <section class="wd-mon-grupo"><h3 class="wd-mon-sec">Rasgos</h3><div class="wd-mon-item" id="m-…">…</div></section>
    <section class="wd-mon-grupo"><h3 class="wd-mon-sec">Acciones</h3>…</section></div>
  <aside class="wd-mon-variante">…</aside> <section class="wd-mon-desc">…</section> <details class="wd-original">…</details>
</article>

<!-- Índices (reglas, fuera del SRD) y búsqueda -->
<div class="wd-reglas"><section class="wd-grupo"><h3>Combate</h3><ul><li><a>…</a></li></ul></section></div>
<section class="wd-indice"><h2>…</h2><div class="wd-grupo"><h3>…</h3><ul><li><a class="wd-ext">…<span class="wd-ext-ico">↗</span></a></li></ul></div></section>
<ul class="wd-resultados"><li><a>…</a> <span class="wd-tag">Conjuro</span> <small>…</small></li></ul>
```

Otros estados: `.wd-cargando`, `.wd-vacio`, `.wd-error`. Biblioteca privada (admin): `.wd-editor`,
`.wd-campos`, `.wd-area`, `.wd-original`, `.wd-notas`, `.wd-privado`, `.wd-lista-simple`, `.wd-tiene`,
botones `.wd-btn`, `.wd-btn-oro` (acción principal, vino) y `.wd-btn-peligro` (borrar: contorno rojo e
icono de papelera), `.wd-acciones`. Enlaces externos: `.wd-ext`, `.wd-mini-ext`, `.wd-link`.

## 4. Estilos (`wikidot.css`)

Idea visual (diseño 03): edición ilustrada de un manual. Papel marfil continuo, tinta vino, el
grabado del dragón en la portada y un símbolo por categoría. La separación se hace con líneas finas
(continuas entre columnas, punteadas entre entradas), filetes con el d20 o un rombo y espacio; sin
paneles negros, marcos dorados, tarjetas flotantes ni sombras fuertes. La barra común de Bonfyr
conserva su aspecto oscuro.

```css
:root{
  --wd-papel:#F6EBD8;  --wd-hoja:#FBF4E8;  --wd-banda:#EEDFC8;        /* papel, lectura/controles, cabecera de tablas */
  --wd-tinta:#2C201B;  --wd-tinta-2:#644B3E;                          /* texto */
  --wd-vino:#751D19;   --wd-vino-2:#821F1C; --wd-vino-osc:#5E1714;    /* títulos y enlaces */
  --wd-borde:#C9AD92;  --wd-borde-ctrl:#886454;                       /* líneas decorativas / controles */
  --wd-sel:#751D19;    --wd-sel-txt:#FFF8EB;  --wd-peligro:#9B2C1F;   /* selección, borrar */
  --wd-texto:'EB Garamond',…;  --wd-etiqueta:'Cinzel',…;              /* lectura / etiquetas cortas */
  --wd-ancho:1240px;  --wd-margen:clamp(16px,3.2vw,40px);  --wd-radio:6px;
  --wd-e1…--wd-e7: 4, 8, 12, 16, 24, 32, 48 px                         /* escala de espacios */
}
```

El archivo está ordenado por bloques con comentarios: fuentes, cabecera común (y sus variantes
`[data-modo]`), pestañas, piezas comunes, portada, filtros, tablas de lista, fichas, bestiario,
índices, búsqueda, biblioteca privada, aviso, consulta rápida dentro de la Wikidot y, al
final, los puntos de corte.

- **Puntos de corte**: 760 px (móvil, el mismo de siempre), 899 px (índice lateral encima del
  texto), 1023 px (portada en dos columnas) y 1100 px (bestiario en dos columnas y grabado en la
  ficha de los dragones). En el móvil el sitio tiene una barra inferior (`.favor-tabbar`); por eso
  `.wd-toast` está a 84 px del borde de abajo. Ninguna vista debe desbordar a lo ancho: las tablas
  anchas se desplazan dentro de `.wd-tabla`.
- **Tipografía**: EB Garamond para leer (18–20 px, interlineado 1,5–1,6, líneas de ≤ 75 caracteres)
  y Cinzel solo en etiquetas cortas (cuentas, FUE…CAR, encabezados de grupo).
- **Imágenes**: el grabado es fondo de `.wd-grabado` (`image-set` 800/1600) y la cabeza de dragón,
  de `.wd-mon-arte` (`image-set` 550/1100, solo desde 1100 px);
  los iconos son `<use>` del sprite y heredan `color`. Todo adorno lleva `aria-hidden` y
  `pointer-events:none` cuando se superpone.
- **Movimiento**: hay `@media (prefers-reduced-motion:reduce)`; respétalo en animaciones nuevas.
- **Capas (z-index)**: barra del sitio 9000; aviso `.wd-toast` 60; fichas emergentes 10100 y
  buscador 10110. Todo lo que deba quedar encima de la barra necesita más de 10050.
- **Foco**: `favor-ui.css` pone a todo lo enfocable un marco dorado con `!important`. Dentro de
  `.wd` se cambia por un marco vino (también con `!important`) porque el dorado no se ve sobre el
  papel. Si un caso necesita otro aspecto, sobrescríbelo solo ahí.
- **Caché**: CSS y JS se cargan con `?v=<fecha del archivo>` (`favor_v()` / `favor_static()`), igual
  que `iconos.svg`. Las imágenes de `arte/` y las fuentes llevan `?v=N` escrito en el CSS (el dragón
  de la portada va en `?v=2`): si se regeneran, sube ese número. Cloudflare guarda los archivos estáticos; si algo se ve viejo:
  «Purge Everything».

## 5. Consulta rápida en todo el sitio (`consulta.js` / `consulta.css`)

`favor_head()` añade los dos archivos en todas las páginas, con la configuración en el atributo
`data-consulta` del `<script>` (`{"base":"/","v":{…fecha de cada JSON…}}`). Clases con prefijo
`fdj-` para no chocar con otras páginas; los colores están escritos en el archivo, no dependen de
`wikidot.css`. **Dentro de la Wikidot** `wikidot.css` las pasa a papel y vino con reglas
`.wd-body .fdj-…`; en el resto del sitio conservan la madera oscura de siempre.

```html
<!-- En cualquier página: un nombre reconocido (el texto completo del elemento) -->
<span class="fx-chip fdj-consulta" data-consulta="conjuros:bola-de-fuego">Bola de fuego</span>

<!-- Ficha emergente, se añade al final del <body> -->
<div class="fdj-tarjeta" role="dialog">
  <header class="fdj-t-cab"><a class="fdj-t-nombre">Bola de fuego</a> <span class="fdj-t-tag">Conjuro</span>
    <small class="fdj-t-en">Fireball</small> <p class="fdj-t-resumen">…</p> <button class="fdj-cerrar">×</button></header>
  <div class="fdj-t-cuerpo"><p class="fdj-t-linea">…</p> <dl class="fdj-t-datos">…</dl> <div class="fdj-t-car">…</div>
    <div class="fdj-t-texto">… <span class="fdj-dado" data-tirada="8d6">8d6</span></div>
    <p class="fdj-tirada"></p> <a class="fdj-t-abrir">Abrir en la Wikidot →</a></div>
</div>

<!-- Buscador Ctrl + K (.fdj-p-con-ficha: desde 960 px, con vista previa a la derecha) -->
<div class="fdj-paleta"><div class="fdj-p-caja fdj-p-con-ficha" role="dialog" aria-modal="true">
  <div class="fdj-p-buscar"><label class="fdj-p-campo"><span class="fdj-p-lupa">⌕</span>
    <input type="search" role="combobox" aria-controls="fdj-p-lista" aria-activedescendant="fdj-op-0"></label>
    <button class="fdj-p-cerrar">Esc</button></div>
  <div class="fdj-p-filtros" role="group"><button aria-pressed="true">Todo <b>12</b></button><button aria-pressed="false">Conjuros <b>5</b></button>…</div>
  <div class="fdj-p-cuerpo">
    <div class="fdj-p-col"><ul class="fdj-p-lista" id="fdj-p-lista" role="listbox">
        <li class="fdj-p-grupo" aria-hidden="true">Conjuros <b>5</b></li>
        <li class="fdj-p-op" role="option" id="fdj-op-0" aria-selected="true"><span class="fdj-p-tit"><strong><mark>Bola</mark> de <mark>fuego</mark></strong>
          <span class="fdj-p-en">Fireball</span> <span class="fdj-t-tag">Conjuro</span></span><small>Evocación de nivel 3 · …</small></li>
        <li class="fdj-p-op fdj-p-op-texto">…<span class="fdj-p-frag">…</span></li>   <!-- coincidencia dentro de un texto -->
        <li class="fdj-p-op fdj-p-mas">Ver los 9 conjuros →</li></ul>
      <div class="fdj-p-ayuda"><!-- sin texto: ayuda y ejemplos (.fdj-p-ejemplos button) --></div></div>
    <aside class="fdj-p-ficha"><!-- vista previa: la misma ficha que la tarjeta emergente, o el apartado --></aside></div>
  <p class="fdj-p-sr" aria-live="polite"><!-- cuenta para lectores de pantalla --></p>
  <footer class="fdj-p-pie"><span><kbd>↑</kbd><kbd>↓</kbd> elegir…</span><button class="fdj-p-ajuste">Fichas al pasar el ratón: sí (apagar)</button></footer>
</div></div>
```

- Solo se marcan elementos sin hijos cuyo texto entero es un nombre del índice; nunca enlaces,
  botones, formularios, el menú ni texto oculto. Un contenedor con `data-consulta-no` queda fuera.
- En la propia Wikidot no se marca nada: allí la ficha emergente sale en los enlaces `a[data-wd]`.
- Cada navegador recuerda si están apagadas: `localStorage` clave `fdj-consulta`.
- Otras páginas pueden abrir el buscador con `window.FavorConsulta.abrir()`; al cerrarlo, el foco
  vuelve al elemento que lo tenía antes. `window.FavorConsulta.buscar(texto)` devuelve los
  resultados del motor (promesa); la página `#/buscar/…` de la Wikidot lo usa, así que las dos
  ordenan igual.

**Motor del buscador** (todo en el navegador, con `indice.json`; sin servidor):

- Busca en el nombre en español, el nombre en inglés, el alias y la línea de resumen (escuela y
  nivel, rareza, tipo y VD…). Cada palabra puede coincidir entera, por el principio, por la raíz
  (`raiz()`: agarre ↔ agarrado, envenenada ↔ envenenado) o con una errata (`distancia()`, una letra
  en palabras de 4 a 6 letras y dos desde 7). Los números deben coincidir exactos («evocación 3»).
- No importa el orden de las palabras ni las tildes. Primero pesan el nombre completo y el principio
  del nombre; los títulos de apartado (`h`) solo salen si su propio título coincide.
- Prefijos de categoría: `conjuro:`, `monstruo:`, `objeto:`, `regla:`, `clase:`, `raza:`,
  `trasfondo:`, `dote:` y `texto:` (también en plural, y `hechizo`, `criatura`, `bestiario`).
  Las fichas de filtro hacen lo mismo con el ratón.
- **Dentro de los textos**: con pocos resultados (o con «Buscar … dentro de todos los textos» o
  `texto:`) carga los ocho JSON y busca en cada apartado; los cortes (`partesDe()`) usan las mismas
  anclas que `anclarTitulos()` e `indice.py`, así que el resultado abre el apartado exacto.
- Sin texto muestra los últimos abiertos (`localStorage` clave `fdj-consulta-recientes`, ocho como
  máximo) y ejemplos. `Ctrl`/`⌘` + `Enter` abre en otra pestaña; la última fila lleva a `#/buscar/…`.
- Todo lo que se pinta pasa por `esc()`; el resaltado (`resaltar()`) escapa letra por letra antes de
  poner `<mark>`.

## 6. Datos (`data/*.json`)

Nginx no entrega archivos `.json`, así que pasan por `api.php?datos=<nombre>&v=<fecha>`. La Wikidot
y la consulta rápida usan la misma dirección y comparten la caché del navegador.

| Archivo | Forma (solo campos) |
|---|---|
| `conjuros.json` | lista de `{id, n, en, nivel, escuela, clases[], tiempo, alcance, comp, duracion, conc, ritual, html}` |
| `objetos.json` | `{srd: [{id, n, en, tipo, rareza, sintonia, variantes, html}], indice: […]}` |
| `clases.json` | `{srd: [{id, n, en, html, rasgos: [{id, n, html}], subclase_srd, otras}], fuera: […]}` |
| `razas.json`, `trasfondos.json`, `dotes.json` | `{srd: [{id, n, en, html, …}], indice: […]}` |
| `reglas.json` | lista de `{id, n, en, grupo, html}` |
| `monstruos.json` | `{srd: [{id, n, en, grupo, seccion, tam, tipo, ca, pg, car[6], campos, vd, px, rasgos[], acciones[], reacciones[], legendarias[], variantes?, desc?}], grupos: {}, secciones: {}}` |
| `indice.json` | `{e: [[cat, id, nombre, inglés, resumen, marcar, alias?]], h: [[cat, id, ancla, título, padre]]}` |
| `varios.json` | lista de `{id, n, en, url, grupo}` |

Dentro de `html` solo hay etiquetas simples (p, strong, em, listas, tablas, h2–h5, blockquote) más
dos marcas propias: enlaces internos `<a data-wd="conjuros:bola-de-fuego">` (también
`clases:mago#r-…`) y dados `<span class="wd-dado" data-tirada="2d6+3">`.

## 7. Lo que no se debe tocar (o solo con cuidado)

1. **Créditos del SRD**: el dueño decidió quitarlos de la página el 2026-12-20 (ver la sección 2).
   No volver a ponerlos ni cambiarlos sin que él lo pida; el texto literal está en el historial de Git.
2. **Los `id` y las anclas** (`#/cat/<id>`, `h-…`, `m-…`, `r-…`, `data-wd`): hay enlaces que dependen
   de ellos en todo el sitio.
3. **`data/*.json` a mano**: se regeneran con `wikidot/herramientas/construir.py` (y `bestiario.py`,
   `indice.py`); un cambio a mano se pierde.
4. **El escape**: todo lo que va a `innerHTML` pasa por `esc()` o `seguro()` (y `h()` en PHP).
5. **`api.php`, `lib.php` y `privado/`**: la biblioteca privada es solo del admin, con CSRF; `privado/`
   es dato vivo (nunca en Git ni en un zip) y Nginx la bloquea.
6. **`favor_head()`, `favor_site_bar()` y `favor-ui.css`** son de todo el sitio: un cambio ahí se ve
   en todas las páginas.
7. **Sin librerías externas, frameworks ni compilación**. Interfaz, comentarios y textos en español.
8. **Conservar funciones, música y animaciones** que ya existen; cambios pequeños y localizados.

## 8. Cómo entregar un cambio visual

- Normalmente basta con tocar `wikidot/assets/wikidot.css` (y `consulta.css` para las fichas
  emergentes). Si cambia el HTML, la plantilla está en la función `vista…` de `wikidot.js`; usa las
  piezas de la sección 3 (`ico`, `cabecera`, `cabFicha`, `migas`, panel de filtros).
- Las ilustraciones se generan con `wikidot/herramientas/arte/` (ver su `README.md`). El dragón de
  la portada y la cabeza de la ficha salen de las láminas 01 y 02 del diseño 03, porque el dueño lo
  pidió (2026-12-19), pasadas a tinta vino sobre fondo transparente; las láminas completas nunca se
  usan como fondo ni para simular botones.
- Probar en 320, 390, 760, 768, 1024 y 1440 px de ancho, con la consola sin errores y sin desborde
  horizontal; con el teclado (Tab, Intro, Escape) y con Ctrl + K (errata, orden de palabras,
  inglés, prefijo `regla:`, búsqueda en los textos y vista previa desde 960 px).
- Comprobar: `php -l` en los PHP tocados, `node --check` en los JS y las pruebas de humo
  (`php herramientas/pruebas/humo.php http://127.0.0.1:8080`).
- Entrega: solo los archivos tocados, con sus rutas, más un `COMO-SUBIR.md` con pasos simples
  (el dueño los sube con el administrador de archivos de aaPanel).
