<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once __DIR__ . '/lib.php';
require_once dirname(__DIR__) . '/includes/bazar-nombre.php';
favor_session_start();
favor_session_close();

$shopsPath = __DIR__ . '/tiendas.json';
$allShops = [];
$dataError = null;

if (is_file($shopsPath)) {
    $decoded = json_decode((string)file_get_contents($shopsPath), true);
    if (is_array($decoded)) {
        $allShops = $decoded;
    } else {
        $dataError = 'No fue posible leer tiendas.json.';
    }
} else {
    $dataError = 'No se encontró tiendas.json.';
}

$shops = array_values(array_filter($allShops, static function ($shop): bool {
    return is_array($shop)
        && !empty($shop['enabled'])
        && !empty($shop['url'])
        && isset($shop['x'], $shop['y']);
}));

// Posiciones sobre el plano completo (mapa/data/posiciones.json, las guarda el admin desde el editor).
$positions = mapa_posiciones();
$simplePositions = mapa_posiciones('simple');
foreach ($shops as $i => $shop) {
    // «Vista simple»: el mapa anterior; si el admin no movió la tienda ahí, la ubicación de tiendas.json.
    $simple = $simplePositions[(string)($shop['id'] ?? '')] ?? null;
    $shops[$i]['xs'] = $simple['x'] ?? $shop['x'];
    $shops[$i]['ys'] = $simple['y'] ?? $shop['y'];
    $pos = $positions[(string)($shop['id'] ?? '')] ?? null;
    if ($pos) { $shops[$i]['x'] = $pos['x']; $shops[$i]['y'] = $pos['y']; }
    // «ubicacionPendiente»: sin sello para los jugadores hasta que el DM la coloque en el plano (editor).
    $shops[$i]['pendiente'] = !empty($shop['ubicacionPendiente']) && !$pos;
    // El nombre de El Bazar de Scrachy vive en includes/bazar-nombre.php.
    if ((string)($shop['id'] ?? '') === FAVOR_BAZAR_MAPA) {
        $shops[$i]['name'] = FAVOR_BAZAR_NOMBRE;
        if (isset($shops[$i]['sellers'][0]) && is_array($shops[$i]['sellers'][0])) $shops[$i]['sellers'][0]['name'] = FAVOR_BAZAR_MERCADER;
    }
}
$isAdmin = (($GLOBALS['__favor_auth_widget_user'] ?? null)['role'] ?? '') === 'admin';
$csrf = $isAdmin ? favor_csrf_if_session() : '';

$pendingCount = count(array_filter($allShops, static function ($shop): bool {
    return is_array($shop) && empty($shop['enabled']);
}));

function h(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Las rutas de tiendas.json son relativas a la raíz de la web («tiendas/emporio/»). */
function shopUrl(string $value): string {
    if ($value === '' || preg_match('#^(?:[a-z][a-z0-9+.-]*:|//)#i', $value)) return $value;
    return favor_url($value);
}

function firstChar(string $value): string {
    if ($value === '') return '?';
    return function_exists('mb_substr') ? mb_substr($value, 0, 1, 'UTF-8') : substr($value, 0, 1);
}

function markerClass(array $shop): string {
    $x = (float)($shop['x'] ?? 50);
    $y = (float)($shop['y'] ?? 50);
    $classes = ['shop-marker'];
    if ($x >= 69) $classes[] = 'open-left';
    if ($y <= 18) $classes[] = 'open-down';
    if (!empty($shop['theme'])) $classes[] = 'theme-' . preg_replace('/[^a-z0-9_-]/i', '', (string)$shop['theme']);
    if (!empty($shop['pendiente'])) $classes[] = 'is-pending';
    return implode(' ', $classes);
}

/**
 * Icono medieval de cada comercio. Se puede fijar con «icon» en tiendas.json
 * (swords, tome, anvil, potion, wand, pelt, pack, guild); si no, sale del tema de la tienda.
 */
function shopIcon(array $shop): string {
    $icons = ['swords', 'tome', 'anvil', 'potion', 'wand', 'pelt', 'pack', 'guild'];
    $icon = (string)($shop['icon'] ?? '');
    if (in_array($icon, $icons, true)) return $icon;
    $byTheme = ['blood' => 'swords', 'emporium' => 'tome', 'forge' => 'anvil', 'potion' => 'potion', 'blackmarket' => 'wand', 'hunt' => 'pelt', 'bazaar' => 'pack'];
    return $byTheme[(string)($shop['theme'] ?? '')] ?? 'guild';
}

function iconSvg(array $shop, string $class = 'ico'): string {
    return '<svg class="' . h($class) . '" aria-hidden="true" focusable="false"><use href="#ico-' . shopIcon($shop) . '"/></svg>';
}

function sellerNames(array $shop): array {
    $names = [];
    foreach (($shop['sellers'] ?? []) as $seller) {
        if (is_array($seller) && !empty($seller['name'])) $names[] = (string)$seller['name'];
    }
    return $names;
}

/** Guía de la ciudad (pestaña «La ciudad»): mapa/waterdeep.json, va en Git. */
$guide = [];
if (is_file(__DIR__ . '/waterdeep.json')) {
    $decodedGuide = json_decode((string)file_get_contents(__DIR__ . '/waterdeep.json'), true);
    if (is_array($decodedGuide)) $guide = $decodedGuide;
}
$city = is_array($guide['ciudad'] ?? null) ? $guide['ciudad'] : [];
$wards = array_values(array_filter((array)($guide['distritos'] ?? []), static fn($w): bool => is_array($w) && !empty($w['id']) && !empty($w['nombre'])));
$sections = array_values(array_filter((array)($guide['secciones'] ?? []), static fn($sec): bool => is_array($sec) && !empty($sec['titulo']) && !empty($sec['entradas'])));
$wardNames = [];
foreach ($wards as $ward) $wardNames[(string)$ward['id']] = (string)$ward['nombre'];

/** Lugares de la guía (puertas, estatuas, edificios…). Los «secreto» solo los ve el admin. */
$placePositions = mapa_posiciones('lugares');
$places = [];
foreach ((array)($guide['lugares'] ?? []) as $place) {
    if (!is_array($place) || empty($place['id']) || empty($place['nombre']) || !isset($place['x'], $place['y'])) continue;
    if (!empty($place['secreto']) && !$isAdmin) continue;
    $pos = $placePositions[(string)$place['id']] ?? null;
    $places[] = [
        'id' => (string)$place['id'],
        'nombre' => (string)$place['nombre'],
        'tipo' => in_array($place['tipo'] ?? '', ['puerta', 'estatua', 'edificio', 'templo', 'villa', 'posada', 'puerto'], true) ? (string)$place['tipo'] : 'edificio',
        'distrito' => (string)($place['distrito'] ?? ''),
        'texto' => (string)($place['texto'] ?? ''),
        'x' => $pos['x'] ?? mapa_pct($place['x']),
        'y' => $pos['y'] ?? mapa_pct($place['y']),
        'secreto' => !empty($place['secreto']),
    ];
}
// tipo => [nombre en el directorio, icono, nombre corto de la capa]
$placeTypes = [
    'puerta' => ['Puertas de la ciudad', 'gate', 'Puertas'],
    'estatua' => ['Estatuas Andantes', 'statue', 'Estatuas'],
    'edificio' => ['Edificios y lugares', 'tower', 'Lugares'],
    'templo' => ['Templos', 'temple', 'Templos'],
    'villa' => ['Villas nobles', 'villa', 'Villas'],
    'posada' => ['Posadas y tabernas', 'mug', 'Posadas'],
    'puerto' => ['Puerto e islas', 'anchor', 'Puerto'],
];

/** Distrito de cada tienda: la clave «barrio» de tiendas.json o, si no está, la zona del plano donde cae su sello. */
$shopWardIds = [];
foreach ($shops as $shop) {
    $id = (string)($shop['barrio'] ?? '');
    if (!isset($wardNames[$id])) {
        $id = '';
        foreach ($wards as $ward) {
            if (!empty($ward['zona']) && is_array($ward['zona']) && mapa_punto_en_zona((float)$shop['x'], (float)$shop['y'], $ward['zona'])) { $id = (string)$ward['id']; break; }
        }
    }
    $shopWardIds[(string)$shop['id']] = $id;
}
function shopWard(array $shop, array $wardNames): string {
    return $wardNames[$GLOBALS['shopWardIds'][(string)($shop['id'] ?? '')] ?? ''] ?? '';
}

/** Datos para el JavaScript del directorio de la ciudad (todo se escapa al pintarlo). */
$cityData = ['wards' => [], 'places' => $places, 'types' => array_map(static fn($t) => $t[0], $placeTypes), 'icons' => array_map(static fn($t) => $t[1], $placeTypes)];
foreach ($wards as $ward) {
    $wid = (string)$ward['id'];
    $cityData['wards'][] = [
        'id' => $wid,
        'nombre' => (string)$ward['nombre'],
        'resumen' => (string)($ward['resumen'] ?? ''),
        'punto' => isset($ward['punto']['x'], $ward['punto']['y']) ? ['x' => mapa_pct($ward['punto']['x']), 'y' => mapa_pct($ward['punto']['y'])] : null,
        'zona' => is_array($ward['zona'] ?? null) ? $ward['zona'] : null,
        'tiendas' => array_keys(array_filter($shopWardIds, static fn($w) => $w === $wid)),
        'lugares' => array_values(array_map(static fn($p) => $p['id'], array_filter($places, static fn($p) => $p['distrito'] === $wid))),
    ];
}

function guideIcon(string $icon): string {
    $icon = in_array($icon, ['swords', 'tome', 'anvil', 'potion', 'wand', 'guild'], true) ? $icon : 'guild';
    return '<svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-' . $icon . '"/></svg>';
}

?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#17100b">
<title>Mapa Comercial de Waterdeep · Favor de Jack</title>
<meta name="description" content="Mapa interactivo de las tiendas digitalizadas de Waterdeep.">
<link rel="stylesheet" href="style.css<?= favor_v(__DIR__ . '/style.css') ?>">
<?php favor_head('Mapa comercial de Waterdeep · Favor de Jack', 'Las tiendas de Waterdeep para los aventureros del Favor de Jack.'); ?>
</head>
<body class="map-page">
<?php favor_site_bar(); ?>
<svg class="icon-sprite" aria-hidden="true" focusable="false">
    <symbol id="ico-swords" viewBox="0 0 24 24"><path d="M4 4l10.5 10.5M20 4L9.5 14.5M4 4v3l9 9M20 4v3l-9 9M7 13l4 4M17 13l-4 4M5.5 18.5l2-2M18.5 18.5l-2-2M4 20l2-2M20 20l-2-2"/></symbol>
    <symbol id="ico-tome" viewBox="0 0 24 24"><path d="M5 4.5h11.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11.5"/><path d="M12 6.8l.9 2.1 2.2.2-1.7 1.4.6 2.2-2-1.2-2 1.2.6-2.2-1.7-1.4 2.2-.2z"/></symbol>
    <symbol id="ico-anvil" viewBox="0 0 24 24"><path d="M3 8h13.5c0 2.6 2 3.6 4.5 3.6V13c-3 0-4.6 1.4-5 3H8c-.6-2-2.2-3-4.2-3.6zM9 16l-1.5 4h9L15 16M6 8V5.5M6 5.5h3"/></symbol>
    <symbol id="ico-potion" viewBox="0 0 24 24"><path d="M9.5 3h5M10.5 3v5.2L6 15.4A3.8 3.8 0 0 0 9.3 21h5.4a3.8 3.8 0 0 0 3.3-5.6l-4.5-7.2V3M7.6 14h8.8"/></symbol>
    <symbol id="ico-wand" viewBox="0 0 24 24"><path d="M4 20L15 9M13.5 7.5l3 3M18 2.5v3M16.5 4h3M20.5 8v2.4M19.3 9.2h2.4M11 3.5v2M10 4.5h2"/></symbol>
    <symbol id="ico-pelt" viewBox="0 0 24 24"><path d="M8 3.5c1.3 1.2 2.6 1.6 4 1.6s2.7-.4 4-1.6c.4 1.7 1.4 2.8 3 3.2-1 1.6-1.4 3.2-1 4.9.5 2.1-.2 4.6-2 5.9l-1 3.5-3-1.6-3 1.6-1-3.5c-1.8-1.3-2.5-3.8-2-5.9.4-1.7 0-3.3-1-4.9 1.6-.4 2.6-1.5 3-3.2z"/><path d="M12 8.5v7M9.6 11.5l2.4 1.4 2.4-1.4"/></symbol>
    <symbol id="ico-pack" viewBox="0 0 24 24"><path d="M9 5.5V4.8A1.8 1.8 0 0 1 10.8 3h2.4A1.8 1.8 0 0 1 15 4.8v.7"/><path d="M6.5 9.5A4 4 0 0 1 10.5 5.5h3a4 4 0 0 1 4 4V19a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z"/><path d="M9 21v-5.5h6V21M9 12h6M12 12v1.6"/></symbol>
    <symbol id="ico-guild" viewBox="0 0 24 24"><path d="M12 3l7.5 2.6v5.6c0 4.6-3.2 8-7.5 9.8-4.3-1.8-7.5-5.2-7.5-9.8V5.6zM12 7.5v9M8.5 11h7"/></symbol>
    <symbol id="ico-compass" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="38" stroke-dasharray="1.2 3.2"/><path d="M50 6L56 44 50 50 44 44zM50 94L44 56 50 50 56 56z" fill="currentColor" fill-opacity=".85"/><path d="M6 50L44 44 50 50 44 56zM94 50L56 56 50 50 56 44z" fill="currentColor" fill-opacity=".45"/><path d="M50 50L62 38M50 50L38 62M50 50L62 62M50 50L38 38" stroke-width="2.2"/></symbol>
    <symbol id="ico-gate" viewBox="0 0 24 24"><path d="M3 21V8l3-3 3 3V5l3-2 3 2v3l3-3 3 3v13M3 21h18M9 21v-6a3 3 0 0 1 6 0v6M3 11h6M15 11h6"/></symbol>
    <symbol id="ico-statue" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.2"/><path d="M9.5 21l.8-7-2.3-3.5L10 8h4l2 2.5-2.3 3.5.8 7M7 21h10M12 8v5"/></symbol>
    <symbol id="ico-tower" viewBox="0 0 24 24"><path d="M7 21V9h10v12M6 9V5h2v2h2V5h4v2h2V5h2v4M5 21h14M10.5 21v-4h3v4M11 12h2"/></symbol>
    <symbol id="ico-anchor" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4 14c1 4 4.5 7 8 7s7-3 8-7M4 14l-1.5 2M20 14l1.5 2"/></symbol>
    <symbol id="ico-temple" viewBox="0 0 24 24"><path d="M3 9l9-5 9 5M4 9h16M6.5 9v9M10.5 9v9M13.5 9v9M17.5 9v9M4 18h16M3 21h18"/></symbol>
    <symbol id="ico-villa" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M5 9.5V21h14V9.5M10 21v-5h4v5M8 12.5h2M14 12.5h2"/></symbol>
    <symbol id="ico-mug" viewBox="0 0 24 24"><path d="M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM15 11h2a3 3 0 0 1 0 6h-2M5 12h10M8 3.5c0 1.2 1 1.3 1 2.5M12 3.5c0 1.2 1 1.3 1 2.5"/></symbol>
    <symbol id="ico-layers" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5"/></symbol>
    <symbol id="ico-chevron" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>
    <symbol id="ico-eye" viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></symbol>
    <symbol id="ico-target" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></symbol>
    <symbol id="ico-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>
    <symbol id="ico-search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></symbol>
</svg>

<main class="map-shell">
    <h1 class="sr-only">Mapa de Waterdeep</h1>

    <?php if ($dataError): ?>
        <div class="map-error" role="alert"><?= h($dataError) ?></div>
    <?php endif; ?>

    <div class="map-layout">
        <aside class="directory" id="directory" aria-label="Directorio de tiendas">
            <div class="directory-head">
                <h2>Directorio del gremio</h2>
                <button class="directory-toggle" type="button" id="directoryToggle" aria-expanded="false" aria-controls="directoryBody">
                    <span class="toggle-open">Ver lista</span><span class="toggle-close">Ocultar</span>
                    <b><?= count($shops) ?></b>
                </button>
            </div>

            <div class="directory-body" id="directoryBody">
                <?php if ($wards): ?>
                <div class="dir-tabs" role="tablist" aria-label="Contenido del directorio">
                    <button type="button" role="tab" id="tabShops" aria-selected="true" aria-controls="panelShops" data-dir-tab="shops">Tiendas</button>
                    <button type="button" role="tab" id="tabCity" aria-selected="false" aria-controls="panelCity" data-dir-tab="city" tabindex="-1">La ciudad</button>
                </div>
                <?php endif; ?>
                <div class="dir-panel" id="panelShops" role="tabpanel" aria-labelledby="tabShops">
                <label class="directory-search">
                    <svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-search"/></svg>
                    <span class="sr-only">Buscar tienda</span>
                    <input type="search" id="shopSearch" placeholder="Buscar tienda o servicio" autocomplete="off" enterkeyhint="search">
                </label>

                <ul class="directory-list">
                    <?php foreach ($shops as $shop): ?>
                    <?php
                    $names = sellerNames($shop);
                    $ward = shopWard($shop, $wardNames);
                    $searchText = implode(' ', [(string)$shop['name'], (string)($shop['category'] ?? ''), (string)($shop['description'] ?? ''), implode(' ', $names), $ward]);
                    ?>
                    <?php $sinSello = !empty($shop['pendiente']) && !$isAdmin; ?>
                    <li class="dir-item theme-<?= h((string)($shop['theme'] ?? 'default')) ?><?= !empty($shop['pendiente']) ? ' is-pending' : '' ?>" data-search="<?= h($searchText) ?>">
                        <?php if ($sinSello): ?>
                        <a class="directory-shop" href="<?= h(shopUrl((string)$shop['url'])) ?>"<?= $names ? ' title="' . h(implode(' · ', $names)) . '"' : '' ?>>
                        <?php else: ?>
                        <button class="directory-shop" type="button" data-focus-shop="<?= h((string)$shop['id']) ?>"<?= $names ? ' title="' . h(implode(' · ', $names)) . '"' : '' ?>>
                        <?php endif; ?>
                            <span class="dir-icon"><?= iconSvg($shop) ?></span>
                            <span class="dir-copy">
                                <strong><?= h((string)$shop['name']) ?></strong>
                                <small><?= h((string)$shop['category']) ?></small>
                                <?php if ($names): ?><em><?= h(implode(' · ', $names)) ?></em><?php endif; ?>
                                <?php if (!empty($shop['pendiente'])): ?><i class="dir-ward dir-pending"><?= $isAdmin ? 'Sin ubicar: colócala con «Ubicar tiendas»' : 'Ubicación en el plano por decidir' ?></i>
                                <?php elseif ($ward !== ''): ?><i class="dir-ward"><?= h($ward) ?></i><?php endif; ?>
                            </span>
                        <?php if ($sinSello): ?></a><?php else: ?></button><?php endif; ?>
                        <a class="dir-enter" href="<?= h(shopUrl((string)$shop['url'])) ?>" aria-label="<?= h('Entrar a ' . (string)$shop['name']) ?>">Entrar <span aria-hidden="true">→</span></a>
                    </li>
                    <?php endforeach; ?>
                </ul>
                <p class="directory-empty" id="searchEmpty" hidden>Ninguna tienda coincide con la búsqueda.</p>

                <p class="directory-note">
                    <i class="hint-mouse">Pasa el cursor sobre un sello para ver su ficha y haz clic para entrar. Arrastra el plano para moverte.</i><i class="hint-touch">Toca un sello para ver su ficha y tócalo otra vez para entrar. Pellizca o toca dos veces para acercar.</i><?php if ($pendingCount > 0): ?>
                    <span><?= $pendingCount ?> <?= $pendingCount === 1 ? 'tienda más está' : 'tiendas más están' ?> en camino.</span><?php endif; ?>
                    <?php if ($isAdmin): ?><a class="edit-link" href="?edit=1">Ubicar tiendas y lugares en el plano</a><?php endif; ?>
                </p>
                </div>

                <?php if ($wards): ?>
                <div class="dir-panel city-panel" id="panelCity" role="tabpanel" aria-labelledby="tabCity" hidden>
                    <label class="directory-search city-search">
                        <svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-search"/></svg>
                        <span class="sr-only">Buscar en la ciudad</span>
                        <input type="search" id="citySearch" placeholder="Buscar distrito, lugar o tienda" autocomplete="off" enterkeyhint="search">
                    </label>
                    <ul class="city-results" id="cityResults" hidden></ul>

                    <details class="city-intro">
                        <summary>Waterdeep en datos</summary>
                        <?php if (!empty($city['resumen'])): ?><p><?= h((string)$city['resumen']) ?></p><?php endif; ?>
                        <?php if (!empty($city['datos']) && is_array($city['datos'])): ?>
                        <dl>
                            <?php foreach ($city['datos'] as $dato): if (!is_array($dato)) continue; ?>
                            <div><dt><?= h((string)($dato['etiqueta'] ?? '')) ?></dt><dd><?= h((string)($dato['valor'] ?? '')) ?></dd></div>
                            <?php endforeach; ?>
                        </dl>
                        <?php endif; ?>
                    </details>

                    <h3 class="city-title">Distritos <small>pulsa uno para verlo en el plano</small></h3>
                    <ul class="ward-list">
                        <?php foreach ($wards as $ward): $wid = (string)$ward['id']; $hasPoint = isset($ward['punto']['x']); ?>
                        <li>
                            <details class="ward" data-ward="<?= h($wid) ?>">
                                <summary><span class="ward-icon"><?= guideIcon((string)($ward['icono'] ?? '')) ?></span><strong><?= h((string)$ward['nombre']) ?></strong>
                                    <?php $nShops = count(array_filter($shopWardIds, static fn($w) => $w === $wid)); if ($nShops): ?><em class="ward-count" title="Tiendas en este distrito"><?= $nShops ?></em><?php endif; ?>
                                </summary>
                                <p><?= h((string)($ward['resumen'] ?? '')) ?></p>
                                <div class="ward-links">
                                    <?php if ($hasPoint): ?><button type="button" class="fly-btn" data-fly-ward="<?= h($wid) ?>"><svg class="ico" aria-hidden="true"><use href="#ico-target"/></svg> Ver en el plano</button><?php else: ?><span class="ward-nomap">No aparece en el plano</span><?php endif; ?>
                                </div>
                                <?php $wShops = array_filter($shops, static fn($sh) => ($shopWardIds[(string)$sh['id']] ?? '') === $wid); if ($wShops): ?>
                                <p class="ward-sub">Tiendas</p>
                                <div class="chip-row">
                                    <?php foreach ($wShops as $sh): ?><button type="button" class="map-chip theme-<?= h((string)($sh['theme'] ?? 'default')) ?>" data-fly-shop="<?= h((string)$sh['id']) ?>"><?= iconSvg($sh) ?> <?= h((string)$sh['name']) ?></button><?php endforeach; ?>
                                </div>
                                <?php endif; ?>
                                <?php $wPlaces = array_filter($places, static fn($pl) => $pl['distrito'] === $wid); if ($wPlaces): ?>
                                <p class="ward-sub">Lugares</p>
                                <div class="chip-row">
                                    <?php foreach ($wPlaces as $pl): ?><button type="button" class="map-chip tipo-<?= h($pl['tipo']) ?>" data-fly-place="<?= h($pl['id']) ?>"><svg class="ico" aria-hidden="true"><use href="#ico-<?= h($placeTypes[$pl['tipo']][1]) ?>"/></svg> <?= h($pl['nombre']) ?></button><?php endforeach; ?>
                                </div>
                                <?php endif; ?>
                                <?php if (!empty($ward['lugares']) && is_array($ward['lugares'])): ?>
                                <ul class="ward-places">
                                    <?php foreach ($ward['lugares'] as $place): ?><li><?= h((string)$place) ?></li><?php endforeach; ?>
                                </ul>
                                <?php endif; ?>
                            </details>
                        </li>
                        <?php endforeach; ?>
                    </ul>

                    <?php if ($places): ?>
                    <h3 class="city-title">Lugares destacados</h3>
                    <?php foreach ($placeTypes as $tipo => [$tipoNombre, $tipoIcono]): $list = array_filter($places, static fn($pl) => $pl['tipo'] === $tipo); if (!$list) continue; ?>
                    <p class="ward-sub"><?= h($tipoNombre) ?></p>
                    <ul class="place-list">
                        <?php foreach ($list as $pl): ?>
                        <li><button type="button" class="place-row tipo-<?= h($tipo) ?>" data-fly-place="<?= h($pl['id']) ?>">
                            <span class="place-row-icon"><svg class="ico" aria-hidden="true"><use href="#ico-<?= h($tipoIcono) ?>"/></svg></span>
                            <span><strong><?= h($pl['nombre']) ?><?= $pl['secreto'] ? ' <i class="secret-tag">secreto</i>' : '' ?></strong><small><?= h($wardNames[$pl['distrito']] ?? '') ?></small></span>
                        </button></li>
                        <?php endforeach; ?>
                    </ul>
                    <?php endforeach; ?>
                    <?php endif; ?>

                    <?php foreach ($sections as $section): ?>
                    <h3 class="city-title"><?= h((string)$section['titulo']) ?></h3>
                    <ul class="ward-list">
                        <?php foreach ((array)($section['entradas'] ?? []) as $entry): if (!is_array($entry) || empty($entry['nombre'])) continue; ?>
                        <li>
                            <details class="ward">
                                <?php
                                // Emblema de un gremio (opcional): «simbolo» = ruta relativa a mapa/, solo si el archivo existe.
                                $simbolo = (string)($entry['simbolo'] ?? '');
                                $simboloOk = $simbolo !== '' && preg_match('~^assets/[a-z0-9/_-]+\.(webp|png|jpg)$~', $simbolo) && is_file(__DIR__ . '/' . $simbolo);
                                $sedeId = (string)($entry['distrito'] ?? '');
                                ?>
                                <summary><?php if ($simboloOk): ?><span class="ward-icon guild-seal"><img src="<?= h($simbolo) ?>?v=<?= (int)filemtime(__DIR__ . '/' . $simbolo) ?>" alt="" width="36" height="36" loading="lazy" decoding="async"></span><?php else: ?><span class="ward-icon"><?= guideIcon((string)($entry['icono'] ?? '')) ?></span><?php endif; ?><strong><?= h((string)$entry['nombre']) ?></strong></summary>
                                <?php if (!empty($entry['texto'])): ?><p><?= h((string)$entry['texto']) ?></p><?php endif; ?>
                                <?php if ($sedeId !== '' && isset($wardNames[$sedeId])): ?><p class="guild-ward">Distrito: <button type="button" class="map-chip" data-fly-ward="<?= h($sedeId) ?>"><svg class="ico" aria-hidden="true"><use href="#ico-target"/></svg> <?= h($wardNames[$sedeId]) ?></button></p><?php endif; ?>
                                <?php if (!empty($entry['lista']) && is_array($entry['lista'])): ?>
                                <ul class="ward-places">
                                    <?php foreach ($entry['lista'] as $item): ?><li><?= h((string)$item) ?></li><?php endforeach; ?>
                                </ul>
                                <?php endif; ?>
                            </details>
                        </li>
                        <?php endforeach; ?>
                    </ul>
                    <?php endforeach; ?>
                </div>
                <?php endif; ?>
            </div>
        </aside>

        <section class="map-board" aria-label="Mapa de Waterdeep">
            <div class="map-tools">
                <?php if (is_file(__DIR__ . '/assets/mapa-waterdeep.webp')): ?>
                <button type="button" class="simple-toggle" id="simpleToggle" aria-pressed="false" title="Ver solo el mapa anterior con las tiendas, sin lugares ni distritos"><svg class="ico" aria-hidden="true"><use href="#ico-eye"/></svg><span>Vista simple</span></button>
                <?php endif; ?>
                <div class="zoom-controls" role="group" aria-label="Zoom del mapa">
                    <button type="button" data-zoom="out" aria-label="Alejar">−</button>
                    <button type="button" data-zoom="reset" class="zoom-reset" aria-label="Volver al zoom normal">100%</button>
                    <button type="button" data-zoom="in" aria-label="Acercar">+</button>
                </div>
            </div>

            <svg class="map-compass" aria-hidden="true" focusable="false"><use href="#ico-compass"/></svg>

            <?php if ($wards || $places): ?>
            <div class="map-layers" id="mapLayers">
                <button type="button" class="layer-toggle" id="layerToggle" aria-expanded="true" aria-controls="layerList" title="Mostrar u ocultar los filtros"><svg class="ico" aria-hidden="true"><use href="#ico-layers"/></svg><span>Filtros</span><svg class="ico layer-chevron" aria-hidden="true"><use href="#ico-chevron"/></svg></button>
                <div class="layer-list" id="layerList" role="group" aria-label="Qué mostrar en el plano">
                <button type="button" class="layer-btn" data-layer="shops" aria-pressed="true"><svg class="ico" aria-hidden="true"><use href="#ico-guild"/></svg>Tiendas</button>
                <button type="button" class="layer-btn" data-layer="wards" aria-pressed="false"><svg class="ico" aria-hidden="true"><use href="#ico-target"/></svg>Distritos</button>
                <?php foreach ($placeTypes as $tipo => [$tipoNombre, $tipoIcono, $tipoCapa]): if (!array_filter($places, static fn($pl) => $pl['tipo'] === $tipo)) continue; ?>
                <button type="button" class="layer-btn" data-layer="<?= h($tipo) ?>" aria-pressed="true"><svg class="ico" aria-hidden="true"><use href="#ico-<?= h($tipoIcono) ?>"/></svg><?= h($tipoCapa) ?></button>
                <?php endforeach; ?>
                </div>
            </div>

            <div class="map-info" id="mapInfo" role="dialog" aria-modal="false" aria-labelledby="mapInfoTitle" hidden>
                <button type="button" class="map-info-close" id="mapInfoClose" aria-label="Cerrar">×</button>
                <span class="map-info-kicker" id="mapInfoKicker"></span>
                <strong class="map-info-title" id="mapInfoTitle"></strong>
                <div class="map-info-body" id="mapInfoBody"></div>
                <button type="button" class="map-info-link" id="mapInfoLink"><svg class="ico" aria-hidden="true"><use href="#ico-link"/></svg> Copiar enlace</button>
            </div>
            <?php endif; ?>

            <div class="map-viewport" id="mapViewport" tabindex="0">
                <div class="map-stage" id="mapStage">
                    <?php if ($wards): ?>
                    <svg class="ward-zones" id="wardZones" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <?php foreach ($wards as $ward): if (empty($ward['zona']) || !is_array($ward['zona'])) continue; ?>
                        <polygon data-ward-zone="<?= h((string)$ward['id']) ?>" points="<?= h(implode(' ', array_map(static fn($pt) => mapa_pct($pt[0] ?? 0) . ',' . mapa_pct($pt[1] ?? 0), $ward['zona']))) ?>"/>
                        <?php endforeach; ?>
                    </svg>
                    <?php endif; ?>
                    <?php foreach ($places as $pl): ?>
                    <button type="button" class="place-marker tipo-<?= h($pl['tipo']) ?><?= $pl['secreto'] ? ' is-secret' : '' ?>" data-place-id="<?= h($pl['id']) ?>" style="--x:<?= h((string)$pl['x']) ?>%;--y:<?= h((string)$pl['y']) ?>%;" aria-label="<?= h($pl['nombre']) ?>">
                        <svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-<?= h($placeTypes[$pl['tipo']][1]) ?>"/></svg>
                        <span class="place-label"><?= h($pl['nombre']) ?></span>
                    </button>
                    <?php endforeach; ?>
                    <img class="city-map" id="mapImage" src="assets/waterdeep-plano-2400.webp<?= favor_v(__DIR__ . '/assets/waterdeep-plano-2400.webp') ?>" srcset="assets/waterdeep-plano-1600.webp<?= favor_v(__DIR__ . '/assets/waterdeep-plano-1600.webp') ?> 1600w, assets/waterdeep-plano-2400.webp<?= favor_v(__DIR__ . '/assets/waterdeep-plano-2400.webp') ?> 2400w" sizes="(max-width: 820px) 200vw, 1600px" width="2400" height="3594" alt="Mapa de Waterdeep" draggable="false" data-simple-src="assets/mapa-waterdeep.webp<?= favor_v(__DIR__ . '/assets/mapa-waterdeep.webp') ?>">

                    <?php foreach ($shops as $shop): ?>
                    <?php if (!empty($shop['pendiente']) && !$isAdmin) continue; // sin ubicación aprobada: solo en la lista ?>
                    <?php $sellers = is_array($shop['sellers'] ?? null) ? $shop['sellers'] : []; ?>
                    <a
                        class="<?= h(markerClass($shop)) ?>"
                        href="<?= h(shopUrl((string)$shop['url'])) ?>"
                        data-shop-id="<?= h((string)$shop['id']) ?>"
                        data-shop-x="<?= h((string)$shop['x']) ?>"
                        data-shop-y="<?= h((string)$shop['y']) ?>"
                        style="--x:<?= h((string)$shop['x']) ?>%;--y:<?= h((string)$shop['y']) ?>%;"
                        aria-label="<?= h('Entrar a ' . (string)$shop['name']) ?>"
                    >
                        <span class="shop-pin"><?= iconSvg($shop, 'ico pin-icon') ?></span>
                        <span class="shop-label" aria-hidden="true"><?= h((string)$shop['name']) ?></span>

                        <span class="shop-card">
                            <span class="card-ribbon"><?= h((string)$shop['category']) ?></span>

                            <?php if ($sellers): ?>
                            <span class="seller-row count-<?= min(count($sellers), 2) ?>">
                                <?php foreach (array_slice($sellers, 0, 2) as $seller): ?>
                                <span class="seller-cell">
                                    <span class="seller-portrait">
                                        <span class="portrait-placeholder"><?= h(firstChar((string)($seller['name'] ?? '?'))) ?></span>
                                        <?php if (!empty($seller['image'])): ?>
                                            <img src="<?= h((string)$seller['image']) ?>" alt="" loading="lazy" onerror="<?php if (!empty($seller['fallback'])): ?>this.onerror=null;this.src='<?= h((string)$seller['fallback']) ?>'<?php else: ?>this.remove()<?php endif; ?>">
                                        <?php endif; ?>
                                    </span>
                                    <b><?= h((string)($seller['name'] ?? '')) ?></b>
                                </span>
                                <?php endforeach; ?>
                            </span>
                            <?php endif; ?>

                            <span class="shop-card-copy">
                                <strong><?= h((string)$shop['name']) ?></strong>
                                <span><?= h((string)$shop['description']) ?></span>
                            </span>

                            <span class="shop-enter">Entrar a la tienda <b aria-hidden="true">→</b></span>
                        </span>
                    </a>
                    <?php endforeach; ?>
                </div>
            </div>

            <div class="map-status" aria-live="polite">
                <span id="mapStatus">Pasa sobre un sello comercial.</span>
            </div>
        </section>
    </div>
</main>

<?php if ($isAdmin): ?>
<div class="coordinate-panel" id="coordinatePanel" hidden>
    <strong>UBICAR EN EL PLANO</strong>
    <span id="editorHelp">Elige una tienda o un lugar y haz clic en el plano donde va. Repite con las que quieras y pulsa «Guardar».</span>
    <span class="editor-mode" id="editorMode">Ubicando en el <b>mapa completo</b>. Con «Vista simple» (arriba del plano) ubicas las tiendas en el mapa anterior.</span>
    <select id="editorShop">
        <optgroup label="Tiendas">
        <?php foreach ($shops as $shop): ?>
            <option value="<?= h((string)$shop['id']) ?>"><?= h((string)$shop['name']) ?></option>
        <?php endforeach; ?>
        </optgroup>
        <?php if ($places): ?>
        <optgroup label="Lugares de la ciudad">
        <?php foreach ($places as $pl): ?>
            <option value="lugar:<?= h($pl['id']) ?>"><?= h($pl['nombre']) ?></option>
        <?php endforeach; ?>
        </optgroup>
        <?php endif; ?>
    </select>
    <code id="coordinateReadout">x: -- · y: --</code>
    <div class="coordinate-actions">
        <button type="button" id="editorSave" disabled>Guardar posiciones</button>
        <a href="./">Salir</a>
    </div>
    <span id="editorStatus" role="status"></span>
</div>
<?php endif; ?>

<script>
window.WATERDEEP_SHOPS = <?= json_encode($shops, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
window.WATERDEEP_CITY = <?= json_encode($cityData, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
window.WATERDEEP_EDIT = <?= json_encode($isAdmin ? ['csrf' => $csrf, 'api' => 'api.php'] : null, JSON_HEX_TAG | JSON_HEX_AMP) ?>;
</script>
<script src="app.js<?= favor_v(__DIR__ . '/app.js') ?>" defer></script>
<script src="ciudad.js<?= favor_v(__DIR__ . '/ciudad.js') ?>" defer></script>
</body>
</html>
