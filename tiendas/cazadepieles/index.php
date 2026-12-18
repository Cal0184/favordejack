<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/includes/auth-widget.php';
require_once dirname(__DIR__, 2) . '/includes/caza.php';
favor_session_start();
$user = $GLOBALS['__favor_auth_widget_user'] ?? null;
$compra = favor_tienda_client($user, FAVOR_CAZA_SHOP);
$csrf = $user ? favor_csrf() : '';
favor_session_close();
$isAdmin = favor_caza_es_admin($user);
// La barra común vuelve al mapa (esta página no está en la lista de includes/site.php).
$GLOBALS['favor_back'] = ['mapa/', 'al mapa'];

$products = [];
$dataError = null;
$decoded = json_decode((string)@file_get_contents(__DIR__ . '/productos.json'), true);
if (is_array($decoded)) {
    $products = favor_tienda_con_fotos(favor_shop_drop_missing_images($decoded, __DIR__), FAVOR_CAZA_SHOP);
} else {
    $dataError = 'No fue posible leer el catálogo de Mathius (productos.json).';
}

$categories = ['Rastreo y detección' => '⌖', 'Trampas y mecanismos' => '⚙', 'Cebos y atractivos' => '❦', 'Herramientas de desuello' => '⚔', 'Medallas' => '✪'];
$counts = array_fill_keys(array_keys($categories), 0);
foreach ($products as $p) {
    $c = (string)($p['category'] ?? '');
    if (isset($counts[$c])) $counts[$c]++;
}

try {
    $estado = favor_caza_estado($user);
} catch (Throwable $e) {
    error_log('Caza de Pieles: ' . $e->getMessage());
    $estado = ['carteles' => [], 'trofeos' => [], 'misPieles' => [], 'calidades' => [], 'curtida' => FAVOR_CAZA_CURTIDA, 'peligros' => FAVOR_CAZA_PELIGROS];
    $dataError = $dataError ?? 'No se pudieron leer los carteles de caza. Inténtalo en un momento.';
}
$abiertos = count(array_filter($estado['carteles'], static fn(array $c): bool => $c['estado'] === 'abierto' && !$c['cazado'] && !$c['activa']));
$enCaceria = count(array_filter($estado['carteles'], static fn(array $c): bool => (bool)$c['activa']));
$cazas = array_sum(array_map(static fn(array $c): int => (int)$c['cazas'], $estado['carteles']));

$shopData = [
    'products' => $products,
    'shop' => ['name' => 'Caza de Pieles', 'seller' => 'Mathius «el Curtidor»', 'backUrl' => favor_base_path() . 'mapa/'],
];
$caza = [
    'api' => 'api.php',
    'csrf' => $csrf,
    'user' => (bool)$user,
    'admin' => $isAdmin,
    'login' => $compra['login'],
    'inventory' => favor_url('inventario/'),
    'tablon' => favor_url('tablon/'),
    'estado' => $estado,
];
$json = static fn(array $v): string => (string)json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
$h = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#1b120c">
    <title>Caza de Pieles · Favor de Jack</title>
    <meta name="description" content="La curtiduría de Mathius «el Curtidor»: rastreo, trampas, cebos, medallas, carteles de caza y compra de pieles.">
    <link rel="icon" href="assets/placeholders/rastreo.svg" type="image/svg+xml">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Cinzel:wght@600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Lobster&family=Oswald:wght@500;600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css<?= favor_v(__DIR__ . '/style.css') ?>">
<?php favor_head('Caza de Pieles · Favor de Jack', 'Mathius «el Curtidor»: trampas, cebos, medallas, carteles de caza y compra de pieles en Waterdeep.'); ?>
</head>
<body>
<?php favor_site_bar(); ?>
<header class="topbar" id="topbar">
    <a class="brand" href="#inicio" aria-label="Ir al inicio de Caza de Pieles">
        <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24"><use href="#ico-piel"/></svg>
        </span>
        <span class="brand-copy">
            <strong>Caza de Pieles</strong>
            <small>Curtiduría de Mathius</small>
        </span>
    </a>
    <nav class="topnav" aria-label="Secciones de la tienda">
        <a href="#mostrador">Mostrador</a>
        <a href="#carteles">Carteles</a>
        <a href="#pieles">Pieles</a>
        <a href="#trofeos">Trofeos</a>
        <a href="#mathius">Mathius</a>
        <?php if ($isAdmin): ?><a href="#libro" class="topnav-dm">Libro del DM<b id="dmBadge" hidden>0</b></a><?php endif; ?>
        <button class="favorites-button" id="favoritesButton" type="button" aria-pressed="false">
            <span class="heart" aria-hidden="true">♥</span><span>Favoritos</span><b id="favoriteCount">0</b>
        </button>
    </nav>
</header>

<main>
    <section class="hero" id="inicio" aria-labelledby="heroTitle">
        <div class="hero-bg" aria-hidden="true"><img src="assets/interior-caza-de-pieles.webp" alt=""></div>
        <div class="hero-shade" aria-hidden="true"></div>
        <div class="hero-motas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="hero-pieles" aria-hidden="true">
            <span class="piel-colgada p1"></span><span class="piel-colgada p2"></span><span class="piel-colgada p3"></span><span class="piel-colgada p4"></span>
        </div>

        <div class="hero-content">
            <p class="hero-estado"><span></span>Abierto · Mathius está despierto (siempre)</p>
            <p class="eyebrow">Distrito del Campo · Curtiduría · Encargos de caza</p>
            <div class="letrero">
                <span class="letrero-cuerda" aria-hidden="true"></span>
                <h1 id="heroTitle">Caza <em>de</em> Pieles</h1>
                <p>Rastreo · Trampas · Cebos · Medallas</p>
            </div>
            <p class="hero-copy">Todo lo que un cazador necesita para seguir un rastro, tender una trampa y volver con la piel entera. Y si vuelves con ella, Mathius te la compra.</p>
            <div class="hero-actions">
                <a class="button primary" href="#mostrador">Ver el mostrador</a>
                <a class="button ghost" href="#carteles">Leer los carteles de caza</a>
            </div>
            <div class="hero-stats" aria-label="Resumen">
                <div><strong><?= count($products) ?></strong><span>Objetos</span></div>
                <div><strong id="statAbiertos"><?= $abiertos ?></strong><span>Carteles libres</span></div>
                <div><strong id="statCaceria"><?= $enCaceria ?></strong><span>En cacería</span></div>
                <div><strong id="statCazas"><?= $cazas ?></strong><span>Presas cobradas</span></div>
            </div>
        </div>

        <div class="hero-mathius">
            <button class="bocadillo" id="heroBocadillo" type="button" aria-live="polite" title="Mathius murmura otra cosa">«Shhh… no despiertes a Bartolomé. Es el lobo de la tercera percha.»</button>
            <img src="../../media/shops/cazadepieles/mathius.webp" alt="Mathius «el Curtidor», un anciano de barba alborotada con un bastón de plumas">
            <div class="placa" aria-hidden="true"><small>El curtidor</small><strong>Mathius</strong></div>
        </div>
    </section>

    <?php if ($dataError): ?>
        <div class="data-error" role="alert"><?= $h($dataError) ?></div>
    <?php endif; ?>

    <!-- ============ Mostrador ============ -->
    <section class="mostrador" id="mostrador" aria-labelledby="catalogTitle">
        <div class="section-heading">
            <div>
                <p class="eyebrow">Colgado de clavos y ganchos</p>
                <h2 id="catalogTitle">El mostrador de Mathius</h2>
                <div class="heading-rule" aria-hidden="true"><span></span></div>
            </div>
            <p class="section-note">Al comprar, el oro sale de la Banca de tu personaje y el objeto entra a su Inventario. Junta varias cosas en el carrito y paga todo de una vez.</p>
        </div>

        <div class="consola">
            <div class="catalog-toolbar">
                <label class="search-box">
                    <span class="search-glyph" aria-hidden="true">⌕</span>
                    <span class="sr-only">Buscar objeto</span>
                    <input id="searchInput" type="search" placeholder="Buscar trampa, cebo, medalla…" autocomplete="off">
                </label>
                <label class="sort-box">
                    <span class="sr-only">Ordenar</span>
                    <select id="sortSelect" aria-label="Ordenar el mostrador">
                        <option value="default">Como los cuelga Mathius</option>
                        <option value="name-asc">Nombre A–Z</option>
                        <option value="price-asc">Precio menor primero</option>
                        <option value="price-desc">Precio mayor primero</option>
                    </select>
                </label>
            </div>
            <div class="category-tabs" role="group" aria-label="Categorías">
                <button class="category-tab active" type="button" data-category="Todos"><i aria-hidden="true">✦</i> Todo <span><?= count($products) ?></span></button>
                <?php foreach ($categories as $cat => $icon): ?>
                <button class="category-tab" type="button" data-category="<?= $h($cat) ?>"><i aria-hidden="true"><?= $icon ?></i> <?= $h($cat) ?> <span><?= $counts[$cat] ?></span></button>
                <?php endforeach; ?>
            </div>
        </div>

        <div class="results-line">
            <span><b id="resultsCount"><?= count($products) ?> objetos</b> sobre el mostrador</span>
            <button class="clear-filters" id="clearFilters" type="button" hidden>Quitar filtros</button>
        </div>
        <div class="product-grid" id="productGrid" aria-live="polite"></div>
        <div class="empty-state" id="emptyState" hidden>
            <strong>Mathius rebusca entre las pieles… y no encuentra eso.</strong>
            <span>Prueba con otro nombre o abre otra percha.</span>
        </div>
    </section>

    <!-- ============ Carteles de caza ============ -->
    <section class="carteles" id="carteles" aria-labelledby="cartelesTitle">
        <div class="section-heading claro">
            <div>
                <p class="eyebrow">Clavados en la pared de tablones</p>
                <h2 id="cartelesTitle">Carteles de caza</h2>
                <div class="heading-rule" aria-hidden="true"><span></span></div>
            </div>
            <p class="section-note">Acepta un cartel con tu personaje y la cacería queda clavada en el <a href="<?= $h(favor_url('tablon/')) ?>">Tablón de misiones</a>. Otros cazadores pueden unirse. Cuando el DM la da por cumplida, la recompensa se reparte entre el grupo en la Banca.</p>
        </div>
        <div class="carteles-filtros" role="group" aria-label="Filtrar carteles">
            <button type="button" class="chip active" data-vista="todos">Todos</button>
            <button type="button" class="chip" data-vista="libres">Libres</button>
            <button type="button" class="chip" data-vista="caceria">En cacería</button>
            <button type="button" class="chip" data-vista="cazados">Cobrados</button>
            <label class="chip-select"><span class="sr-only">Peligro</span>
                <select id="filtroPeligro" aria-label="Peligro">
                    <option value="0">Cualquier peligro</option>
                    <?php foreach (FAVOR_CAZA_PELIGROS as $n => $nombre): ?><option value="<?= $n ?>"><?= str_repeat('★', $n) ?> <?= $h($nombre) ?></option><?php endforeach; ?>
                </select>
            </label>
            <label class="chip-select"><span class="sr-only">Ordenar</span>
                <select id="ordenCarteles" aria-label="Ordenar carteles">
                    <option value="peligro">Menos peligro primero</option>
                    <option value="peligro-desc">Más peligro primero</option>
                    <option value="recompensa-desc">Mejor recompensa</option>
                    <option value="nombre">Nombre</option>
                </select>
            </label>
            <?php if ($isAdmin): ?><button type="button" class="chip chip-dm" id="nuevoCartel">+ Nuevo cartel</button><?php endif; ?>
        </div>
        <div class="muro" id="muroCarteles" aria-live="polite"></div>
        <p class="muro-vacio" id="muroVacio" hidden>No hay carteles con ese filtro.</p>
    </section>

    <!-- ============ Pieles ============ -->
    <section class="pieles" id="pieles" aria-labelledby="pielesTitle">
        <div class="section-heading">
            <div>
                <p class="eyebrow">La mesa de curtir</p>
                <h2 id="pielesTitle">Mathius compra pieles</h2>
                <div class="heading-rule" aria-hidden="true"><span></span></div>
            </div>
            <p class="section-note">Lleva una piel, pluma, colmillo o escama de tu Inventario. Mathius la mira con su lupa y el DM pone el precio: al pagarla sale de tu Inventario y el oro entra a tu Banca.</p>
        </div>
        <div class="pieles-grid">
            <div class="tarifa">
                <h3>Lo que paga Mathius</h3>
                <p class="tarifa-nota">Por pieza en calidad normal. <span id="tarifaCalidades"></span></p>
                <div class="tarifa-tabla" id="tarifaTabla"></div>
            </div>
            <div class="mesa" id="mesaPieles">
                <h3>Llevar una pieza</h3>
                <div id="formPieles"></div>
                <h3 class="mis-piezas-titulo">Tus piezas</h3>
                <ul class="mis-piezas" id="misPieles"></ul>
            </div>
        </div>
    </section>

    <!-- ============ Trofeos ============ -->
    <section class="trofeos" id="trofeos" aria-labelledby="trofeosTitle">
        <div class="section-heading claro">
            <div>
                <p class="eyebrow">Colgados sobre la chimenea</p>
                <h2 id="trofeosTitle">Muro de trofeos</h2>
                <div class="heading-rule" aria-hidden="true"><span></span></div>
            </div>
            <p class="section-note">Los cazadores que más presas le trajeron a Mathius. Cada estrella de peligro cuenta.</p>
        </div>
        <div class="trofeos-lista" id="trofeosLista"></div>
    </section>

    <!-- ============ Mathius ============ -->
    <section class="vendedor" id="mathius" aria-labelledby="mathiusTitle">
        <div class="vendedor-arte">
            <img src="../../media/shops/cazadepieles/mathius.webp" alt="Mathius «el Curtidor»">
            <span class="vendedor-sello" aria-hidden="true">M</span>
        </div>
        <div class="vendedor-copy">
            <p class="eyebrow">Tras el mostrador (y entre las pieles)</p>
            <h2 id="mathiusTitle">Mathius <span>«el Curtidor»</span></h2>
            <p class="vendedor-lead">Un viejo desquiciado llamado simplemente Mathius «el Curtidor»: un anciano de barba alborotada y mirada perdida que vive rodeado de pieles… literalmente. Habla solo, murmura a las pieles colgadas como si fueran sus hijos, y de vez en cuando suelta una carcajada seca que nadie sabe si es de alegría o de locura.</p>
            <div class="vendedor-datos">
                <article><span>Oficio</span><strong>Curtidor y proveedor de cazadores</strong></article>
                <article><span>Compra</span><strong>Pieles, plumas, colmillos y escamas</strong></article>
                <article><span>Habla con</span><strong>Bartolomé, Rojita y la señora Pelusa (pieles)</strong></article>
            </div>
            <div class="vendedor-dialogo">
                <blockquote id="mathiusFrase">«¿Oyes eso? Es la señora Pelusa. Dice que hoy vas a comprar algo.»</blockquote>
                <button type="button" id="mathiusBoton" class="button ghost">Escuchar otro murmullo</button>
            </div>
            <figure class="plano">
                <img src="assets/interior-caza-de-pieles.webp" alt="Plano de la tienda de Mathius visto desde arriba: mostradores, estantes con frascos y alfombras" loading="lazy">
                <figcaption>Plano de la curtiduría</figcaption>
            </figure>
        </div>
    </section>

    <?php if ($isAdmin): ?>
    <!-- ============ Libro del DM ============ -->
    <section class="libro" id="libro" aria-labelledby="libroTitle">
        <div class="section-heading">
            <div>
                <p class="eyebrow">Solo lo ves tú</p>
                <h2 id="libroTitle">Libro de cuentas de Mathius</h2>
                <div class="heading-rule" aria-hidden="true"><span></span></div>
            </div>
            <p class="section-note">Tasar las piezas que traen los jugadores, terminar cacerías y editar carteles. Las cacerías también se terminan desde el <a href="<?= $h(favor_url('tablon/')) ?>">Tablón</a>: es la misma misión.</p>
        </div>
        <div class="libro-grid">
            <div class="libro-panel"><h3>Piezas por tasar <b id="dmPendientesN">0</b></h3><div id="dmPendientes"></div></div>
            <div class="libro-panel"><h3>Cacerías en curso</h3><div id="dmCacerias"></div></div>
            <div class="libro-panel"><h3>Piezas resueltas</h3><div id="dmResueltas"></div></div>
            <div class="libro-panel"><h3>Registro</h3><ol class="registro" id="dmRegistro"></ol></div>
        </div>
    </section>
    <?php endif; ?>
</main>

<footer class="footer">
    <span><b>Caza de Pieles</b> · Curtiduría de Mathius en el Distrito del Campo</span>
    <a href="<?= $h(favor_base_path()) ?>mapa/">Volver al mapa de Waterdeep</a>
</footer>

<!-- Ficha de producto (la usa ../tienda.js) -->
<div class="modal" id="productModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-modal></div>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <button class="modal-close" type="button" data-close-modal aria-label="Cerrar ficha">×</button>
        <div id="modalContent"></div>
    </div>
</div>

<!-- Cartel en grande -->
<div class="modal modal-cartel" id="cartelModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-cartel></div>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="cartelTitulo">
        <button class="modal-close" type="button" data-close-cartel aria-label="Cerrar cartel">×</button>
        <div id="cartelContenido"></div>
    </div>
</div>

<?php if ($isAdmin): ?>
<!-- Editor de carteles (DM) -->
<div class="modal modal-editor" id="editorModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-editor></div>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="editorTitulo">
        <button class="modal-close" type="button" data-close-editor aria-label="Cerrar editor">×</button>
        <div id="editorContenido"></div>
    </div>
</div>
<?php endif; ?>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    <symbol id="ico-piel" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M8 3.5c1.3 1.2 2.6 1.6 4 1.6s2.7-.4 4-1.6c.4 1.7 1.4 2.8 3 3.2-1 1.6-1.4 3.2-1 4.9.5 2.1-.2 4.6-2 5.9l-1 3.5-3-1.6-3 1.6-1-3.5c-1.8-1.3-2.5-3.8-2-5.9.4-1.7 0-3.3-1-4.9 1.6-.4 2.6-1.5 3-3.2z"/><path fill="none" stroke="currentColor" stroke-width="1.6" d="M12 8.5v7M9.6 11.5l2.4 1.4 2.4-1.4"/></symbol>
</svg>

<script id="shopData" type="application/json"><?= $json($shopData) ?></script>
<script id="favorCompra" type="application/json"><?= $json($compra) ?></script>
<script id="cazaData" type="application/json"><?= $json($caza) ?></script>
<script src="../compra.js<?= favor_v(dirname(__DIR__) . '/compra.js') ?>" defer></script>
<script src="../tienda.js<?= favor_v(dirname(__DIR__) . '/tienda.js') ?>" defer></script>
<script src="app.js<?= favor_v(__DIR__ . '/app.js') ?>" defer></script>
<script src="../arriba.js<?= favor_v(dirname(__DIR__) . '/arriba.js') ?>" defer></script>
</body>
</html>
