# Wikidot de Bonfyr · cómo está hecha y cómo se ve

Guía corta para quien vaya a mejorar el aspecto de la Wikidot (otra persona, ChatGPT u otro
asistente). Describe la estructura, no el contenido. Estado: PR #36, diciembre de 2026. Si el
código y esta guía no coinciden, manda el código.

**Qué es.** Un compendio de D&D 5e (reglas de 2014) en español dentro de Bonfyr.cl, en
`/wikidot/`: conjuros, clases, razas, trasfondos, dotes, objetos mágicos, bestiario, reglas y un
índice de lo que no está en el SRD. El admin tiene además una biblioteca privada.

**Cómo está hecha.** PHP 8 sin framework, JavaScript y CSS sin librerías ni paso de compilación.
La parte pública no usa la base de datos: lee archivos JSON. La página es una sola: el HTML de
cada sección lo pinta `wikidot.js` según la dirección después del `#`.

## 1. Archivos

```
wikidot/
├─ index.php        Esqueleto HTML de la página + datos de arranque (#wd-boot)
├─ api.php          Entrega los JSON (?datos=…&v=…) y guarda la biblioteca privada (solo admin)
├─ lib.php          Constantes y funciones PHP (categorías, direcciones, guardado seguro)
├─ assets/
│  ├─ wikidot.css   Estilos de la Wikidot (solo se cargan en esta página)
│  ├─ wikidot.js    Router por # y todas las vistas (plantillas HTML)
│  ├─ consulta.css  Fichas emergentes y buscador Ctrl + K (se cargan en TODO el sitio)
│  └─ consulta.js   Lógica de lo anterior
├─ data/*.json      Contenido. Se genera con herramientas/; no se edita a mano
├─ herramientas/    Scripts Python que generan data/ (no se suben al servidor)
└─ privado/         Biblioteca privada del admin (dato vivo: fuera de Git y de los zip)
```

Archivos comunes del sitio que la Wikidot usa:

- `includes/site.php`: `favor_head()` pone las fuentes (Cinzel y EB Garamond), `assets/favor-ui.css`,
  `assets/favor-ui.js` y la consulta rápida (`favor_consulta_tags()`); `favor_site_bar()` pinta la
  barra superior del sitio (y en el móvil, la barra inferior `.favor-tabbar`).
- `assets/favor-ui.css`: estilos de esa barra y reglas comunes (por ejemplo, el marco de foco).

## 2. Esqueleto de la página (`index.php`)

```html
<body class="wd-body">
  <!-- barra común del sitio: favor_site_bar() -->
  <main class="wd" id="wd">
    <header class="wd-head">
      <a class="wd-title" href="#/">
        <span class="wd-seal"><!-- libro en SVG --></span>
        <span><h1>Wikidot</h1><small>Compendio de D&D 5e · reglas de 2014</small></span>
      </a>
      <label class="wd-search"><svg>…</svg><input type="search" id="wd-q"></label>
    </header>
    <nav class="wd-tabs" id="wd-tabs"><!-- pestañas: <a href="#/conjuros" aria-current="page"><svg/><span>Conjuros</span></a> --></nav>
    <section class="wd-vista" id="wd-vista"><!-- aquí pinta wikidot.js cada vista --></section>
    <footer class="wd-pie"><!-- atribución del SRD (licencia CC BY 4.0): obligatoria --></footer>
  </main>
  <div class="wd-toast" id="wd-toast" hidden><!-- resultado de una tirada de dados --></div>
  <script type="application/json" id="wd-boot">{"datos": {…direcciones de los JSON…}, "api": "api.php", "admin": false, "csrf": ""}</script>
</body>
```

## 3. Rutas y vistas (`wikidot.js`)

| Dirección | Vista (función) | Qué se ve |
|---|---|---|
| `#/` | `vistaInicio` | Portada con tarjetas de categorías |
| `#/conjuros`, `#/conjuros/<id>` | `vistaConjuros`, `vistaConjuro` | Lista con filtros, ficha |
| `#/clases`, `#/clases/<id>/<rasgo>` | `vistaClases`, `vistaClase` | Clases, ficha con índice de rasgos |
| `#/razas`, `#/trasfondos`, `#/dotes` (+`/<id>`) | `vistaSimple` | Lista y ficha |
| `#/objetos`, `#/objetos/<id>` | `vistaObjetos`, `vistaObjeto` | Lista con filtros, ficha |
| `#/monstruos`, `#/monstruos/<id>/<rasgo>` | `vistaMonstruos`, `vistaMonstruo` | Bestiario con filtros, bloque de estadísticas |
| `#/reglas`, `#/reglas/<id>/<apartado>` | `vistaReglas` | Grupos de reglas, lectura con menú lateral |
| `#/varios` | `vistaVarios` | Índice de páginas fuera del SRD |
| `#/buscar/<texto>` | `vistaBuscar` | Resultados (nombres y apartados) |
| `#/biblioteca`, `#/p/<cat>/<id>`, `#/nueva/<cat>` | `vistaBiblioteca`, `vistaPrivada` | Biblioteca privada (solo admin) |

Flujo: `router()` lee el `#`, la vista escribe `$vista.innerHTML`, `anclarTitulos()` da un `id` a los
títulos (`h-…`) y, si la dirección trae un tercer tramo, `irAncla()` baja hasta él y lo resalta
(`.wd-resalte`). Todo texto se escapa con `esc()`; el HTML que viene de los datos pasa por
`seguro()` (lista blanca de etiquetas).

### HTML de cada tipo de vista (simplificado)

```html
<!-- Común a casi todas -->
<nav class="wd-migas"><a href="#/">Inicio</a> › <a href="#/conjuros">Conjuros</a> › <span>Bola de fuego</span></nav>

<!-- Portada -->
<div class="wd-portada">
  <p class="wd-intro">…</p>  <p class="wd-nota">… <kbd>Ctrl</kbd> + <kbd>K</kbd> …</p>
  <div class="wd-cartas">
    <a class="wd-carta" href="#/conjuros"><span class="wd-carta-icono"><svg/></span>
      <span class="wd-carta-txt"><strong>Conjuros</strong><small>descripción</small></span>
      <span class="wd-carta-num">319</span></a>
  </div>
</div>

<!-- Lista con filtros (conjuros, objetos, bestiario) -->
<div class="wd-barra">
  <div class="wd-chips"><button aria-pressed="true">Todas</button>…</div>
  <div class="wd-filtros"><input type="search"> <select>…</select> <label class="wd-check"><input type="checkbox"> Ritual</label></div>
</div>
<div class="wd-niveles" role="tablist"><button role="tab" aria-selected="true">Todos</button><button role="tab">Trucos</button>…</div>
<p class="wd-cuenta">317 de 317 monstruos</p>   <!-- objetos, bestiario y búsqueda -->
<h2 class="wd-subt">Nivel 1 <small>…</small></h2>
<div class="wd-tabla"><table class="wd-lista"><thead>…</thead>
  <tbody><tr><td><a href="#/conjuros/…">Nombre</a> <span class="wd-tag">R</span></td><td>…</td></tr></tbody></table></div>
<!-- el bestiario usa además table.wd-lista-mon, .wd-mon-en (nombre en inglés), td.wd-c-num y td.wd-c-vd -->

<!-- Ficha (pergamino): conjuro, objeto, raza, dote… -->
<article class="wd-ficha">            <!-- .wd-ficha-ancha en reglas y clases -->
  <header><h2>Bola de fuego</h2><p class="wd-en">Fireball</p><p class="wd-linea">Evocación de nivel 3</p></header>
  <dl class="wd-datos"><div><dt>Tiempo de lanzamiento</dt><dd>1 acción</dd></div>…</dl>
  <div class="wd-texto"><p>… <span class="wd-dado" data-tirada="8d6">8d6</span> …</p></div>
  <p class="wd-listas"><strong>Listas de conjuros:</strong> <button class="wd-link">Mago</button>…</p>
</article>

<!-- Clase: índice de rasgos y cada rasgo -->
<nav class="wd-indice-rasgos"><strong>Rasgos:</strong> <a href="#/clases/mago/r-…">…</a>…</nav>
<section class="wd-rasgo" id="r-…"><h3>…</h3><div class="wd-texto">…</div></section>

<!-- Monstruo (bloque de estadísticas) -->
<article class="wd-ficha wd-mon">
  <header><h2>…</h2><p class="wd-en">…</p><p class="wd-linea">Dragón Enorme, caótico malvado</p></header>
  <div class="wd-mon-bloque"><p><strong>Clase de Armadura</strong> 19</p>…</div>
  <div class="wd-mon-car"><div><strong>FUE</strong><span>27</span><span class="wd-dado wd-mod" data-tirada="1d20+8">(+8)</span></div>…</div>
  <div class="wd-mon-bloque"><!-- salvaciones, habilidades, sentidos, idiomas, desafío --></div>
  <div class="wd-texto wd-mon-texto">
    <div class="wd-mon-item" id="m-…"><p><strong class="wd-mon-n"><em>Nombre del rasgo</em>.</strong> …</p></div>
    <h3 class="wd-mon-sec">Acciones</h3>  <div class="wd-mon-item">…</div>
  </div>
  <aside class="wd-mon-variante"><h3>Variante: …</h3><div class="wd-texto">…</div></aside>
  <section class="wd-mon-desc"><h3>Descripción</h3><div class="wd-texto">…</div></section>
  <details class="wd-original"><summary>Sobre …</summary><div class="wd-texto">…</div></details>
  <footer><small class="wd-nota">SRD 5.1 en español, página …</small></footer>
</article>

<!-- Reglas -->
<div class="wd-reglas"><section class="wd-grupo"><h3>Combate</h3><ul><li><a>…</a></li></ul></section></div>
<div class="wd-lectura"><aside class="wd-lateral"><strong>Grupo</strong><a aria-current="page">…</a></aside>
  <article class="wd-ficha wd-ficha-ancha">…</article></div>

<!-- Índice de lo que no está en el SRD -->
<section class="wd-indice"><h2>…</h2><p class="wd-nota">…</p>
  <div class="wd-grupo"><h3>…</h3><ul><li><a>…</a> <small>nombre en inglés</small></li></ul></div></section>

<!-- Búsqueda -->
<ul class="wd-resultados"><li><a>…</a> <span class="wd-tag">Conjuro</span> <small>…</small></li></ul>
```

Otros estados: `.wd-cargando`, `.wd-vacio`, `.wd-error`. Biblioteca privada (admin): `.wd-editor`,
`.wd-campos`, `.wd-area`, `.wd-original`, `.wd-notas`, `.wd-privado`, `.wd-lista-simple`, `.wd-tiene`,
botones `.wd-btn`, `.wd-btn-oro`, `.wd-btn-peligro`, `.wd-acciones`. Enlaces externos: `.wd-ext`,
`.wd-mini-ext`, `.wd-link`.

## 4. Estilos (`wikidot.css`)

Idea visual: «biblioteca del gremio». Madera oscura y dorado (como Armas y Armaduras) para el marco,
y fichas de pergamino claro para leer textos largos. Sin imágenes: todo son degradados de CSS. El
bestiario añade las líneas rojas de los bloques de estadísticas.

```css
:root{
  --wd-stone:#17120e;  --wd-wood:#2a1b11;  --wd-wood-2:#3a2616;            /* fondos */
  --wd-gold:#c9a15c;   --wd-gold-2:#e4c27f; --wd-gold-soft:rgba(201,161,92,.35); --wd-gold-line:rgba(201,161,92,.55);
  --wd-ink:#efe2c6;    --wd-muted:#b9a684;                                  /* texto sobre madera */
  --wd-parch:#f1e6c9;  --wd-parch-2:#e6d5ab; --wd-parch-ink:#2b1d10; --wd-parch-muted:#6b5337; /* pergamino */
  --wd-red:#7d2417;    --wd-r:6px;                                          /* rojo de fichas, radio */
  --wd-title:'Cinzel',Georgia,serif;  --wd-font:'EB Garamond',Georgia,'Times New Roman',serif;
}
```

El archivo está ordenado por bloques con comentarios: cabecera, pestañas, comunes, portada,
filtros, tablas de lista, ficha (pergamino), bestiario, índice externo, reglas, búsqueda, pie y
aviso, biblioteca privada.

- **Móvil**: un solo corte, `@media (max-width:760px)`. En el móvil el sitio tiene una barra
  inferior (`.favor-tabbar`); por eso `.wd-toast` está a 84 px del borde de abajo.
- **Movimiento**: hay `@media (prefers-reduced-motion:reduce)`; respétalo en animaciones nuevas.
- **Capas (z-index)**: barra del sitio 9000; aviso `.wd-toast` 60; fichas emergentes 10100 y
  buscador 10110. Todo lo que deba quedar encima de la barra necesita más de 10050.
- **Foco**: `favor-ui.css` pone a todo lo enfocable un marco dorado con `!important`
  (accesibilidad). No lo quites; si un caso necesita otro aspecto, sobrescríbelo solo ahí.
- **Caché**: CSS y JS se cargan con `?v=<fecha del archivo>` (`favor_v()` / `favor_static()`), así que
  al subir una versión nueva el navegador la toma sola. Cloudflare guarda los archivos estáticos;
  si algo se ve viejo: «Purge Everything».

## 5. Consulta rápida en todo el sitio (`consulta.js` / `consulta.css`)

`favor_head()` añade los dos archivos en todas las páginas, con la configuración en el atributo
`data-consulta` del `<script>` (`{"base":"/","v":{…fecha de cada JSON…}}`). Clases con prefijo
`fdj-` para no chocar con otras páginas; los colores están escritos en el archivo, no dependen de
`wikidot.css`.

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

<!-- Buscador Ctrl + K -->
<div class="fdj-paleta"><div class="fdj-p-caja">
  <label class="fdj-p-buscar"><span class="fdj-p-lupa">⌕</span><input type="search"></label>
  <ul class="fdj-p-lista"><li aria-selected="true"><strong>…</strong> <span class="fdj-t-tag">…</span><small>…</small></li></ul>
  <footer class="fdj-p-pie"><span><kbd>↑</kbd><kbd>↓</kbd> elegir…</span><button class="fdj-p-ajuste">Fichas al pasar el ratón: sí (apagar)</button></footer>
</div></div>
```

- Solo se marcan elementos sin hijos cuyo texto entero es un nombre del índice; nunca enlaces,
  botones, formularios, el menú ni texto oculto. Un contenedor con `data-consulta-no` queda fuera.
- En la propia Wikidot no se marca nada: allí la ficha emergente sale en los enlaces `a[data-wd]`.
- Cada navegador recuerda si están apagadas: `localStorage` clave `fdj-consulta`.
- Otras páginas pueden abrir el buscador con `window.FavorConsulta.abrir()`.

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

1. **El pie con la atribución del SRD**: lo exige la licencia CC BY 4.0. Se puede cambiar su
   aspecto, no quitarlo ni cambiar el texto.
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
  emergentes). Si cambia el HTML, la plantilla está en la función `vista…` de `wikidot.js`.
- Probar en escritorio y en móvil (390 px de ancho), con la consola sin errores.
- Comprobar: `php -l` en los PHP tocados y `node --check` en los JS.
- Entrega: solo los archivos tocados, con sus rutas, más un `COMO-SUBIR.md` con pasos simples
  (el dueño los sube con el administrador de archivos de aaPanel).
