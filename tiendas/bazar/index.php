<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/includes/auth-widget.php';
require_once dirname(__DIR__, 2) . '/includes/bazar.php';
favor_session_start();
$user = $GLOBALS['__favor_auth_widget_user'] ?? null;
$compra = favor_tienda_client($user, FAVOR_BAZAR_SHOP);
favor_session_close();
// La barra común vuelve al mapa (como Caza de Pieles, esta página no está en la lista de includes/site.php).
$GLOBALS['favor_back'] = ['mapa/', 'al mapa'];

$productos = favor_bazar_productos();
$categorias = [
    'paquetes' => 'Paquetes de equipo', 'comunes' => 'Objetos comunes', 'utilizables' => 'Objetos utilizables', 'ropa' => 'Ropa',
    'arcanos' => 'Focos arcanos', 'druidicos' => 'Focos druídicos', 'sagrados' => 'Símbolos sagrados', 'recipientes' => 'Recipientes', 'municion' => 'Munición',
];
$frases = [
    '¿Otra vez sin cuerda? Menos mal que te conozco.',
    'Antorchas a cobre. La oscuridad, gratis… y mira cómo acaba la gente.',
    'Si vuelves vivo, me cuentas. Si no, me quedo con la anécdota.',
    'Ración de diez días. Por si la «misión rápida» se alarga, como siempre.',
    'Todo lo que pesa se paga; lo que pesa poco, también.',
];

$datos = [
    'nombre' => FAVOR_BAZAR_NOMBRE,
    'mercader' => FAVOR_BAZAR_MERCADER,
    'api' => 'api.php',
    'productos' => $productos,
    'categorias' => $categorias,
    'error' => $productos ? '' : 'No pude cargar el catálogo del bazar.',
    'inventario' => favor_url('inventario/'),
];
$json = static fn(array $v): string => (string)json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
$h = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$media = favor_base_path() . 'media/shops/bazar/';
$v = static fn(string $file): string => favor_v(dirname(__DIR__, 2) . '/media/shops/bazar/' . $file);
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#1a110c">
    <title><?= $h(FAVOR_BAZAR_NOMBRE) ?> · Favor de Jack</title>
    <link rel="stylesheet" href="style.css<?= favor_v(__DIR__ . '/style.css') ?>">
<?php favor_head(FAVOR_BAZAR_NOMBRE . ' · Favor de Jack', FAVOR_BAZAR_MERCADER . ' vende cuerdas, antorchas, raciones y paquetes de expedición en Waterdeep. Prepara la lista y paga todo de una vez.'); ?>
    <link rel="preload" as="image" href="<?= $h($media . 'escenario-800.webp' . $v('escenario-800.webp')) ?>" media="(max-width: 999px)">
    <link rel="preload" as="image" href="<?= $h($media . 'escenario.webp' . $v('escenario.webp')) ?>" media="(min-width: 1000px)">
</head>
<body class="bazar">
<?php favor_site_bar(); ?>
<main id="bazar" class="bazar-main">
    <header class="mostrador" aria-labelledby="bazar-titulo">
        <picture class="mostrador-fondo" aria-hidden="true">
            <source media="(max-width: 999px)" srcset="<?= $h($media . 'escenario-800.webp' . $v('escenario-800.webp')) ?>">
            <img src="<?= $h($media . 'escenario.webp' . $v('escenario.webp')) ?>" alt="" width="1254" height="1254" fetchpriority="high" decoding="async">
        </picture>
        <div class="mostrador-texto">
            <p class="mostrador-sobre">Suministros de aventura · Waterdeep</p>
            <h1 id="bazar-titulo"><?= $h(FAVOR_BAZAR_NOMBRE) ?></h1>
            <nav class="mostrador-nav" aria-label="Volver">
                <a href="<?= $h(favor_url('mapa/')) ?>">Volver al mapa</a>
                <a href="<?= $h(favor_url('')) ?>">Ir al Hub</a>
            </nav>
        </div>
        <figure class="mercader">
            <img src="<?= $h($media . 'scrachy-380.webp' . $v('scrachy-380.webp')) ?>" srcset="<?= $h($media . 'scrachy-380.webp' . $v('scrachy-380.webp')) ?> 1x, <?= $h($media . 'scrachy.webp' . $v('scrachy.webp')) ?> 2x" alt="<?= $h(FAVOR_BAZAR_MERCADER) ?>, el mercader, sostiene una moneda junto al mostrador" width="172" height="380" decoding="async">
            <figcaption class="mercader-frase"><span class="sr-only"><?= $h(FAVOR_BAZAR_MERCADER) ?> dice: </span><q id="bazar-frase"><?= $h($frases[0]) ?></q></figcaption>
        </figure>
    </header>

    <div class="bazar-cuerpo">
        <section class="catalogo" aria-labelledby="catalogo-titulo">
            <h2 id="catalogo-titulo" class="sr-only">Catálogo</h2>
            <form class="filtros" id="filtros" role="search" autocomplete="off">
                <div class="buscar">
                    <label for="q" class="sr-only">Buscar en el bazar (español o inglés)</label>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
                    <input id="q" type="search" placeholder="Buscar: cuerda, rope, antorcha…" enterkeyhint="search">
                </div>
                <div class="chips" id="chips" role="group" aria-label="Categorías"></div>
                <details class="mas-filtros" id="mas-filtros">
                    <summary>Precio, peso y orden</summary>
                    <div class="mas-filtros-cuerpo">
                        <label>Precio desde (po) <input id="pmin" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></label>
                        <label>hasta (po) <input id="pmax" type="number" inputmode="decimal" min="0" step="0.01" placeholder="sin límite"></label>
                        <label>Peso máximo (lb) <input id="wmax" type="number" inputmode="decimal" min="0" step="0.5" placeholder="sin límite"></label>
                        <label>Ordenar
                            <select id="orden">
                                <option value="">Como en el mostrador</option>
                                <option value="nombre">Nombre (A–Z)</option>
                                <option value="precio">Precio: de menor a mayor</option>
                                <option value="-precio">Precio: de mayor a menor</option>
                                <option value="peso">Peso: de menor a mayor</option>
                                <option value="-peso">Peso: de mayor a menor</option>
                            </select>
                        </label>
                    </div>
                </details>
                <div class="filtros-pie">
                    <p id="resultado" class="resultado" aria-live="polite"></p>
                    <button type="button" id="limpiar" class="boton-texto">Limpiar filtros</button>
                </div>
            </form>
            <div id="lista" class="lista" aria-live="off"></div>
        </section>

        <aside class="expedicion" id="expedicion" aria-labelledby="expedicion-titulo">
            <div class="expedicion-caja">
                <div class="expedicion-cabeza">
                    <h2 id="expedicion-titulo">Lista de expedición</h2>
                    <button type="button" class="cerrar-hoja" id="cerrar-lista" aria-label="Cerrar la lista">×</button>
                </div>
                <div id="quien" class="quien"></div>
                <div id="lineas" class="lineas"></div>
                <dl id="totales" class="totales"></dl>
                <p id="aviso-lista" class="aviso" role="status"></p>
                <div class="expedicion-botones">
                    <button type="button" class="boton-principal" id="pagar">Revisar y pagar</button>
                    <button type="button" class="boton-texto" id="vaciar">Vaciar la lista</button>
                </div>
                <div id="ultimo-recibo" class="ultimo-recibo" hidden></div>
            </div>
        </aside>
    </div>
</main>

<div class="barra-lista" id="barra-lista" hidden>
    <span class="barra-total"><strong id="barra-total">0 po</strong> <span id="barra-cuenta">Lista vacía</span></span>
    <button type="button" class="boton-principal" id="abrir-lista" aria-controls="expedicion" aria-expanded="false">Ver lista</button>
</div>

<dialog class="ficha" id="ficha" aria-labelledby="ficha-titulo"></dialog>
<dialog class="ficha confirmar" id="confirmar" aria-labelledby="confirmar-titulo"></dialog>
<dialog class="ficha recibo" id="recibo" aria-labelledby="recibo-titulo"></dialog>
<div class="sr-only" id="anuncio" aria-live="polite"></div>

<script id="bazarData" type="application/json"><?= $json($datos + ['frases' => $frases]) ?></script>
<script id="favorCompra" type="application/json"><?= $json($compra) ?></script>
<script src="app.js<?= favor_v(__DIR__ . '/app.js') ?>" defer></script>
<script src="../arriba.js<?= favor_v(dirname(__DIR__) . '/arriba.js') ?>" defer></script>
</body>
</html>
