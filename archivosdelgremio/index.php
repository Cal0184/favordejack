<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

require_once __DIR__ . '/auth.php';
require_once dirname(__DIR__) . '/includes/assets.php';
require_once dirname(__DIR__) . '/includes/imagenes.php';
require_once dirname(__DIR__) . '/includes/migrations.php';
require_once dirname(__DIR__) . '/includes/ficha-import.php';
require_once dirname(__DIR__) . '/includes/versiones.php';
require_once dirname(__DIR__) . '/includes/historial-imagenes.php';
require_once dirname(__DIR__) . '/includes/estado.php';
require_once dirname(__DIR__) . '/includes/recompensas.php';
require_once dirname(__DIR__) . '/includes/biblioteca.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
guild_session_start();
$csrf = guild_csrf();
$isAdmin = guild_is_admin();
$isLogged = guild_is_logged_in();
$sessionUser = guild_user();
$adminUser = guild_admin_user();
favor_session_close();

function h(?string $value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function clean(?string $value): string {
    return trim((string)$value);
}

function portrait_url(?string $url): string {
    // Todas las imágenes de jugadores y personajes viven en media/ (fase 2);
    // favor_asset_url() traduce las rutas antiguas de bancadigital/.
    $value = trim(str_replace('\\', '/', (string)$url));
    return $value === '' ? '' : favor_asset_url($value);
}

/**
 * Proporción ancho/alto del retrato (solo archivos propios del sitio). El expediente
 * la usa para ensanchar la columna del retrato antes de que llegue la imagen: así
 * los retratos anchos llenan el alto sin recortarse y el folio no cambia al cargar.
 */
function portrait_ratio(?string $url): ?float {
    $path = favor_asset_db_path($url);
    if ($path === '' || preg_match('#^(?:https?://|data:)#i', $path)) return null;
    $file = dirname(__DIR__) . '/' . rawurldecode((string)strtok($path, '?#'));
    if (!is_file($file)) return null;
    $size = @getimagesize($file);
    if (!$size || empty($size[0]) || empty($size[1])) return null;
    return round($size[0] / $size[1], 3);
}


$characters = [];
$players = [];
$missions = [];
$error = '';
$missionsInstalled = false;
$versionesDisponibles = false;

try {
    $dbPath = __DIR__ . '/../bancadigital/db.php';
    if (!is_file($dbPath)) {
        throw new RuntimeException('No se encontró ' . favor_base_path() . 'bancadigital/db.php');
    }

    /** @var mysqli $db */
    $db = require $dbPath;
    if (!$db instanceof mysqli) {
        throw new RuntimeException('db.php no devolvió una conexión mysqli válida.');
    }
    favor_ensure_schema($db);
    guild_ensure_profile_category_schema($db);
    $versionesDisponibles = favor_versiones_disponibles($db);

    $playerResult = $db->query('SELECT ID, Nombre, Handle, Activo, Orden FROM Jugador ORDER BY COALESCE(Orden,9999), Nombre');
    while ($playerRow = $playerResult->fetch_assoc()) {
        $players[] = [
            'id' => (string)$playerRow['ID'],
            'name' => clean($playerRow['Nombre'] ?? ''),
            'handle' => clean($playerRow['Handle'] ?? ''),
            'active' => (bool)$playerRow['Activo'],
        ];
    }
    $playerResult->free();

    $sql = <<<'SQL'
SELECT
    p.ID,
    p.Jugador,
    p.Nombre,
    p.Descripcion,
    p.Notas,
    p.IconUrl,
    p.PortraitUrl,
    p.Orden,
    p.Activo,
    j.Nombre AS JugadorNombre,
    jo.Nombre AS OriginalNombre,
    j.Handle AS JugadorHandle,
    pp.NombreCompleto,
    pp.Altura,
    pp.Edad,
    pp.Sexo,
    pp.Raza,
    pp.TipoRaza,
    pp.Clase,
    pp.Nivel,
    pp.Fuerza,
    pp.Destreza,
    pp.Constitucion,
    pp.Inteligencia,
    pp.Sabiduria,
    pp.Carisma,
    pp.Dotes,
    pp.NivelAmenaza,
    pp.Estado,
    pp.Categoria,
    pp.Biografia,
    pp.Actualizado,
    pp.ID AS PerfilID
FROM Personaje p
LEFT JOIN PersonajePerfil pp ON pp.ID = p.ID
LEFT JOIN Jugador j ON j.ID = p.Jugador
LEFT JOIN Jugador jo ON jo.ID = p.JugadorOriginal
WHERE /*vigente*/1=1
ORDER BY COALESCE(j.Orden,9999), COALESCE(p.Orden,9999), COALESCE(NULLIF(pp.NombreCompleto,''),p.Nombre)
SQL;
    $sql = str_replace('/*vigente*/1=1', favor_personaje_sql_vigente($db, 'p'), $sql); // fase 4: sin filas fusionadas

    // Personajes creados en la Banca que aún no tienen expediente también salen
    // (con su mismo ID): al guardarlos se crea el expediente. No salen los de
    // grupos especiales, ni los que ya tienen su ficha «gemela» en Archivos, ni
    // los que el archivero retiró a propósito («Retirar de Archivos»): los
    // creados aquí (ID arch-…) siempre nacen con expediente, así que sin él es
    // que se retiraron; los demás quedan apuntados en FavorMeta.
    $estados = favor_estado_todos($db);
    $removed = guild_removed_profiles($db);
    $result = $db->query($sql);
    while ($row = $result->fetch_assoc()) {
        $pending = $row['PerfilID'] === null;
        $est = $estados[(string)$row['ID']] ?? null;
        if ($pending && (!$est || $est['especial'] || $est['npc'] || $est['gemelos']
            || str_starts_with((string)$row['ID'], 'arch-') || isset($removed[(string)$row['ID']]))) continue;
        if ($pending || !empty($est['canonico'])) $row['Estado'] = $est['estado'];
        if (!empty($est['canonico'])) $row['Categoria'] = $est['npc'] ? 'NPC' : 'Personaje';
        $characters[] = [
            'pendingProfile' => $pending,
            'versionesDisponibles' => $versionesDisponibles,
            'id' => (string)$row['ID'],
            'playerId' => !empty($est['canonico']) ? (string)$est['duenoReal'] : (string)$row['Jugador'],
            'name' => clean($row['NombreCompleto'] ?? '') ?: clean($row['Nombre'] ?? ''),
            'shortName' => clean($row['Nombre'] ?? ''),
            // En un grupo (Muertos, Personajes Fuera…) se muestra el dueño real si está anotado.
            'player' => !empty($est['canonico']) ? ($est['duenoNombre'] ?: ($est['npc'] ? 'NPC' : 'Sin propietario registrado')) : (($est && $est['especial'] && clean($row['OriginalNombre'] ?? '') !== '')
                ? clean($row['OriginalNombre'])
                : (clean($row['JugadorNombre'] ?? '') ?: clean($row['Jugador'] ?? ''))),
            'handle' => clean($row['JugadorHandle'] ?? ''),
            'portrait' => portrait_url($row['PortraitUrl'] ?? ''),
            'portraitRatio' => portrait_ratio($row['PortraitUrl'] ?? ''),
            'icon' => portrait_url($row['IconUrl'] ?? ''),
            // Miniatura para tarjetas y listas; el retrato entero solo en el expediente.
            'thumb' => favor_thumb_url((string)(($row['PortraitUrl'] ?? '') ?: ($row['IconUrl'] ?? ''))),
            'description' => clean($row['Descripcion'] ?? ''),
            'biography' => clean($row['Biografia'] ?? ''),
            'height' => $row['Altura'] !== null ? (string)$row['Altura'] : '',
            'age' => clean($row['Edad'] ?? ''),
            'sex' => clean($row['Sexo'] ?? ''),
            'race' => clean($row['Raza'] ?? ''),
            'raceType' => clean($row['TipoRaza'] ?? ''),
            'class' => clean($row['Clase'] ?? ''),
            'level' => $row['Nivel'] !== null ? (string)$row['Nivel'] : '',
            'str' => $row['Fuerza'] !== null ? (string)$row['Fuerza'] : '',
            'dex' => $row['Destreza'] !== null ? (string)$row['Destreza'] : '',
            'con' => $row['Constitucion'] !== null ? (string)$row['Constitucion'] : '',
            'int' => $row['Inteligencia'] !== null ? (string)$row['Inteligencia'] : '',
            'wis' => $row['Sabiduria'] !== null ? (string)$row['Sabiduria'] : '',
            'cha' => $row['Carisma'] !== null ? (string)$row['Carisma'] : '',
            'feats' => $row['Dotes'] !== null ? (string)$row['Dotes'] : '',
            'threat' => clean($row['NivelAmenaza'] ?? ''),
            'state' => clean($row['Estado'] ?? '') ?: 'Activo',
            'category' => clean($row['Categoria'] ?? '') ?: 'Personaje',
            'updated' => clean($row['Actualizado'] ?? ''),
        ];
    }
    $result->free();

    // Historial exclusivamente visual: solo enviar galerías con dos o más imágenes distintas.
    $imageHistories = [];
    if ($versionesDisponibles) {
        try {
            $imageHistories = favor_historial_imagenes_listar($db, array_column($characters, 'id'), $isAdmin);
        } catch (Throwable $e) {
            // Un problema de historial no debe impedir abrir los Archivos.
            error_log('Historial de imágenes: '.$e->getMessage());
        }
    }
    foreach ($characters as &$characterRef) {
        $characterRef['imageHistory'] = $imageHistories[$characterRef['id']] ?? [];
    }
    unset($characterRef);

    // Personajes con ficha PDF importada (botón "Hoja" en el folio).
    ficha_ensure_schema($db);
    try { ficha_pdf_secure_all(); } catch (Throwable $e) { error_log('fichas: ' . $e->getMessage()); }
    $sheetIds = [];
    $sheetResult = $db->query('SELECT PersonajeID FROM PersonajeFicha');
    while ($sheetRow = $sheetResult->fetch_row()) $sheetIds[(string)$sheetRow[0]] = true;
    $sheetResult->free();
    foreach ($characters as &$characterRef) $characterRef['hasSheet'] = isset($sheetIds[$characterRef['id']]);
    unset($characterRef);

    $tableCheck = $db->query("SHOW TABLES LIKE 'Mision'");
    $hasMission = $tableCheck && $tableCheck->num_rows > 0;
    if ($tableCheck) $tableCheck->free();
    $tableCheck = $db->query("SHOW TABLES LIKE 'MisionPersonaje'");
    $hasMissionPerson = $tableCheck && $tableCheck->num_rows > 0;
    if ($tableCheck) $tableCheck->free();
    $missionsInstalled = $hasMission && $hasMissionPerson;

    if ($missionsInstalled) {
        favor_recompensas_schema($db);
        $missionRows = [];
        $res = $db->query(
            'SELECT ID, Nombre, Fecha, Tipo, Estado, Descripcion, RecompensaGeneral, RecompensaCantidad, RecompensaMoneda, RecompensaModo, CreadoPor, Creado, Actualizado ' .
            'FROM Mision ORDER BY COALESCE(Fecha, DATE(Creado)) DESC, ID DESC'
        );
        while ($row = $res->fetch_assoc()) {
            $id = (int)$row['ID'];
            $missionRows[$id] = [
                'id' => $id,
                'name' => (string)$row['Nombre'],
                'date' => (string)($row['Fecha'] ?? ''),
                'type' => (string)$row['Tipo'],
                'state' => (string)$row['Estado'],
                'description' => (string)($row['Descripcion'] ?? ''),
                'generalReward' => (string)$row['RecompensaGeneral'],
                'rewardAmount' => $row['RecompensaCantidad'] !== null ? (int)$row['RecompensaCantidad'] : null,
                'rewardCoin' => (string)$row['RecompensaMoneda'],
                'rewardMode' => (string)$row['RecompensaModo'],
                'createdBy' => (string)$row['CreadoPor'],
                'created' => (string)$row['Creado'],
                'updated' => (string)$row['Actualizado'],
                'participants' => [],
            ];
        }
        $res->free();

        if ($missionRows) {
            $res = $db->query(
                'SELECT mp.MisionID, mp.PersonajeID, mp.NombreSnapshot, mp.ClaseSnapshot, mp.NivelSnapshot, mp.Recompensa, mp.Notas, ' .
                ($versionesDisponibles ? 'mp.VersionID, v.Retrato AS RetratoHistorico, ' : 'NULL AS VersionID, NULL AS RetratoHistorico, ') .
                'COALESCE(NULLIF(pp.NombreCompleto,\'\'),p.Nombre,mp.NombreSnapshot) AS NombreActual, p.PortraitUrl ' .
                'FROM MisionPersonaje mp ' .
                'LEFT JOIN Personaje p ON p.ID = mp.PersonajeID ' .
                'LEFT JOIN PersonajePerfil pp ON pp.ID = mp.PersonajeID ' .
                ($versionesDisponibles ? 'LEFT JOIN PersonajeVersion v ON v.ID=mp.VersionID AND v.PersonajeID=mp.PersonajeID ' : '') .
                'ORDER BY mp.MisionID DESC, NombreActual'
            );
            while ($row = $res->fetch_assoc()) {
                $missionId = (int)$row['MisionID'];
                if (!isset($missionRows[$missionId])) continue;
                $missionRows[$missionId]['participants'][] = [
                    'id' => (string)$row['PersonajeID'],
                    'name' => clean($row['NombreSnapshot'] ?? '') ?: clean($row['NombreActual'] ?? ''),
                    'versionId' => (string)($row['VersionID'] ?? ''),
                    'snapshotName' => (string)$row['NombreSnapshot'],
                    'class' => (string)$row['ClaseSnapshot'],
                    'level' => $row['NivelSnapshot'] !== null ? (string)$row['NivelSnapshot'] : '',
                    'reward' => (string)$row['Recompensa'],
                    'notes' => (string)($row['Notas'] ?? ''),
                    'portrait' => favor_thumb_url((string)(($row['RetratoHistorico'] ?? '') ?: ($row['PortraitUrl'] ?? ''))),
                ];
            }
            $res->free();
        }
        // Biblioteca: cada misión completada tiene su libro (modelo y orden fijos).
        $books = favor_biblioteca_sync_seguro($db);
        foreach ($books as $bookMissionId => $book) {
            if (isset($missionRows[$bookMissionId])) $missionRows[$bookMissionId]['book'] = $book;
        }
        $missions = array_values($missionRows);
    }

    $db->close();
} catch (Throwable $e) {
    http_response_code(500);
    $error = $e->getMessage();
}
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#2b1a10">
    <title>Archivos del Gremio · Favor de Jack</title>
    <meta name="guild-build" content="3.7-paths">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css<?= favor_v(__DIR__ . '/style.css') ?>&amp;rev=sin-ficha-2">
    <link rel="stylesheet" href="biblioteca.css<?= favor_v(__DIR__ . '/biblioteca.css') ?>">
    <style>
    /* Visor de imágenes en la capa superior nativa; nunca forma parte del folio. */
    .history-dialog{position:fixed;inset:0;margin:auto;padding:0;border:1px solid #a58148;border-radius:12px;width:min(1080px,calc(100% - 32px));height:min(850px,calc(100% - 32px));max-width:none;max-height:none;background:#221810;color:#f2e1bc;box-shadow:0 22px 80px #000a;overflow:hidden}
    .history-dialog::backdrop{background:#100c09d9;backdrop-filter:blur(3px)}
    .history-dialog [hidden]{display:none!important}
    .history-viewer{height:100%;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;gap:10px;padding:16px;box-sizing:border-box}
    .history-header{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}
    .history-header h2{margin:0;color:#f1d49a;font:600 clamp(1rem,3vw,1.45rem)/1.25 'Cinzel',Georgia,serif;overflow-wrap:anywhere}
    .history-header p{margin:3px 0 0;color:#c9b594;font-size:.9rem}
    .history-control{border:1px solid #957342;background:#3e2b1b;color:#f3e0b6;padding:7px 12px;border-radius:6px;font:inherit;font-size:.9rem;cursor:pointer;min-height:38px}
    .history-control:disabled{opacity:.42;cursor:default}
    .history-control:focus-visible,.history-thumb:focus-visible{outline:2px solid #f9d48c;outline-offset:2px}
    .history-stage{min-height:0;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
    .history-stage.is-comparing{grid-template-columns:repeat(2,minmax(0,1fr))}
    .history-stage figure{display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;min-width:0;margin:0;background:#110e0b;border:1px solid #715537;border-radius:6px;overflow:hidden}
    .history-stage img{display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;object-position:center;filter:none}
    .history-stage figcaption{padding:5px;text-align:center;color:#eddbb7;background:#302116;font-size:.9rem}
    .history-image-unavailable{display:grid;place-items:center;padding:12px;text-align:center}
    .history-order{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px dashed #6e5232}
    .history-order[hidden]{display:none}
    .history-order-hint{color:#d8c39a;font-size:.86rem;font-style:italic}
    .history-control.primary{background:#8a5b25;border-color:#e0b46a}
    .history-control.danger{background:#5a1f1a;border-color:#b0574a}
    .history-thumb.is-hidden{opacity:.45;filter:grayscale(.8)}
    .history-tools{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}
    .history-counter{min-width:3.6ch;text-align:center;font-variant-numeric:tabular-nums}
    .history-thumbs{position:relative;display:flex;gap:8px;overflow-x:auto;min-width:0;padding:3px 3px 6px;scrollbar-width:thin;scrollbar-color:#98764b #322216}
    .history-thumb{display:grid;gap:3px;flex:0 0 90px;min-width:0;padding:4px;border:1px solid #755c3c;background:#302116;color:#e9d6b0;border-radius:5px;cursor:pointer;font:inherit;font-size:.8rem;text-align:center}
    .history-thumb img{width:100%;height:74px;object-fit:contain;background:#15110d;display:block}
    .history-thumb[aria-pressed="true"]{border-color:#f1c978;box-shadow:inset 0 0 0 1px #f1c978;background:#503922}
    @media(max-width:600px){.history-dialog{width:calc(100% - 12px);height:calc(100% - 12px);border-radius:8px}.history-viewer{padding:10px;gap:7px}.history-thumb{flex-basis:72px}.history-thumb img{height:56px}.history-control{padding:6px 8px;font-size:.83rem}.history-stage{gap:5px}}
    </style>
<?php favor_head('Archivos del Gremio · Favor de Jack'); ?>
</head>
<body>
<?php favor_site_bar(); ?>
<div class="wood-backdrop" aria-hidden="true"></div>

<header class="guild-header">
    <div class="header-beam">

        <div class="guild-brand">
            <span class="brand-ornament" aria-hidden="true">❦</span>
            <div>
                <p>Biblioteca y Archivo Mayor</p>
                <h1>Archivos del Gremio</h1>
            </div>
            <span class="brand-ornament mirror" aria-hidden="true">❦</span>
        </div>
    </div>

    <nav class="book-tabs" aria-label="Secciones de los archivos">
        <button type="button" class="book-tab active" data-view="characters">Personajes</button>
        <!-- Gráficos y Estadísticas son ahora una sola página (Estadísticas del Gremio). -->
        <a class="book-tab relation-link stats-link" href="estadisticas/">Gráficos y estadísticas</a>
        <button type="button" class="book-tab" data-view="missions">Registro de Misiones</button>
        <a class="book-tab relation-link" href="memorial.php">Memorial de los Caídos</a>
        <a class="book-tab relation-link" href="relaciones.php">Relaciones</a>
        <?php if ($isLogged): ?><a class="book-tab relation-link" href="importar-ficha.php">Importar ficha</a><?php endif; ?>
        <?php if ($isAdmin): ?>
            <button type="button" class="book-tab admin-tab" data-view="admin">Mesa del Archivero</button>
        <?php endif; ?>
    </nav>
</header>

<main class="library-shell">
    <?php if ($error !== ''): ?>
        <section class="parchment error-sheet">
            <h2>No se pudieron abrir los archivos</h2>
            <p><?= h($error) ?></p>
        </section>
    <?php else: ?>
        <section class="view active" id="view-characters" data-view-panel="characters">
            <div class="open-book character-book">
                <div class="book-page book-page-left">
                    <div class="page-heading">
                        <span class="chapter-mark">I</span>
                        <div>
                            <p class="overline">Índice de aventureros</p>
                            <h2>Personajes</h2>
                            <p>Expedientes conservados por el gremio. Selecciona un retrato para abrir su ficha.</p>
                        </div>
                    </div>

                    <div class="toolbar parchment-controls">
                        <label class="search-box">
                            <span aria-hidden="true">⌕</span>
                            <input id="searchInput" type="search" placeholder="Buscar nombre, jugador, raza o clase…" autocomplete="off">
                        </label>
                        <select id="classFilter" aria-label="Filtrar por clase"><option value="">Todas las clases</option></select>
                        <select id="playerFilter" aria-label="Filtrar por jugador"><option value="">Todos los jugadores</option></select>
                        <select id="categoryFilter" aria-label="Filtrar por tipo"><option value="">Todos los tipos</option><option value="Personaje">Personajes</option><option value="NPC">NPC</option></select>
                        <button type="button" class="ink-button subtle" id="clearFilters">Limpiar</button>
                    </div>
                    <p class="result-line" id="resultCount"><?= count($characters) ?> personajes en el índice</p>
                </div>

                <div class="book-page book-page-right character-catalogue-page">
                    <div class="character-catalogue">
                        <button class="catalog-arrow catalog-arrow-prev" id="characterPrev" type="button" aria-label="Página anterior" title="Página anterior">‹</button>

                        <div class="catalog-viewport">
                            <div id="characterGrid" class="character-grid" aria-live="polite"></div>
                            <div id="emptyState" class="empty-state" hidden>
                                <span>❧</span>
                                <h3>No encontramos ese expediente</h3>
                                <p>Prueba con otro término o limpia los filtros.</p>
                            </div>
                        </div>

                        <button class="catalog-arrow catalog-arrow-next" id="characterNext" type="button" aria-label="Página siguiente" title="Página siguiente">›</button>
                    </div>

                    <div class="catalog-footer" id="characterPager" aria-live="polite">
                        <span class="catalog-page-label" id="characterPageLabel">Página 1 de 1</span>
                        <div class="catalog-dots" id="characterPageDots" aria-label="Páginas del catálogo"></div>
                    </div>
                </div>
            </div>
        </section>

        <section class="view" id="view-charts" data-view-panel="charts" hidden>
            <div class="open-book charts-book">
                <div class="book-page">
                    <div class="page-heading compact">
                        <span class="chapter-mark">II</span>
                        <div>
                            <p class="overline">Censo del gremio</p>
                            <h2>Clases más jugadas</h2>
                            <p>Distribución calculada directamente desde los expedientes actuales. <a class="stats-more" href="estadisticas/">Ver todas las estadísticas del gremio</a></p>
                        </div>
                    </div>
                    <div class="chart-list" id="classChart"></div>
                </div>
                <div class="book-page">
                    <div class="page-heading compact">
                        <span class="chapter-mark">III</span>
                        <div>
                            <p class="overline">Censo del gremio</p>
                            <h2>Razas más jugadas</h2>
                            <p>Las razas más frecuentes entre los personajes registrados.</p>
                        </div>
                    </div>
                    <div class="chart-list" id="raceChart"></div>
                </div>
            </div>

            <div class="height-ledger parchment">
                <div class="page-heading compact height-heading">
                    <span class="chapter-mark">IV</span>
                    <div>
                        <p class="overline">Galería de proporciones</p>
                        <h2>Comparación de alturas</h2>
                        <p>Todos los personajes con altura registrada, colocados sobre la misma escala. Los retratos están escalados según su altura real. Haz clic en un personaje para abrir su expediente.</p>
                    </div>
                </div>
                <div class="height-scroll" id="heightScroll">
                    <div class="height-stage" id="heightChart" aria-label="Comparación de alturas de los personajes"></div>
                </div>
            </div>
        </section>

        <section class="view" id="view-missions" data-view-panel="missions" hidden>
            <div class="mission-library" id="missionLibrary">
                <header class="library-head">
                    <div class="library-title">
                        <p class="overline">Biblioteca del gremio</p>
                        <h2>Archivo de Misiones</h2>
                    </div>
                    <?php if ($missionsInstalled): ?>
                        <div class="library-tools">
                            <div class="library-search" role="search">
                                <label class="search-box"><span aria-hidden="true">⌕</span><input id="missionSearch" type="search" placeholder="Buscar misión o personaje…" autocomplete="off" aria-label="Buscar misión o personaje" aria-controls="libraryResults"></label>
                                <div class="library-results" id="libraryResults" role="listbox" aria-label="Misiones encontradas" hidden></div>
                            </div>
                            <p class="library-count" id="libraryCount" aria-live="polite"></p>
                            <button type="button" class="library-mode" id="libraryMode" aria-pressed="false">Ver como lista</button>
                        </div>
                    <?php endif; ?>
                </header>

                <?php if (!$missionsInstalled): ?>
                    <div class="notice-sheet">
                        <strong>El libro de misiones todavía no está instalado.</strong>
                        <p>Importa <code>archivosdelgremio_misiones.sql</code> una sola vez en phpMyAdmin.</p>
                    </div>
                <?php else: ?>
                    <div class="bookcase-stage" id="bookcaseStage"></div>
                    <nav class="shelf-nav" id="shelfNav" aria-label="Estanterías">
                        <button type="button" class="shelf-btn shelf-first" id="shelfFirst" aria-label="Primera estantería">« Primera</button>
                        <button type="button" class="shelf-btn" id="shelfPrev" aria-label="Estantería anterior"><span aria-hidden="true">◀</span> Anterior</button>
                        <span class="shelf-indicator" id="shelfIndicator" aria-live="polite"></span>
                        <button type="button" class="shelf-btn" id="shelfNext" aria-label="Estantería siguiente">Siguiente <span aria-hidden="true">▶</span></button>
                    </nav>
                    <p class="library-aside" id="libraryAside" hidden></p>

                    <div class="mission-ledger parchment" id="missionListWrap" hidden>
                        <div id="missionList" class="mission-list"></div>
                        <div id="missionEmpty" class="empty-state" hidden><span>✒</span><h3>El libro está vacío</h3><p>Aún no hay misiones registradas.</p></div>
                    </div>
                <?php endif; ?>
            </div>
        </section>

        <?php if ($isAdmin): ?>
        <section class="view" id="view-admin" data-view-panel="admin" hidden>
            <div class="admin-desk parchment">
                <div class="admin-heading">
                    <div class="admin-heading-seal" aria-hidden="true">✒</div>
                    <div class="admin-heading-text">
                        <p class="overline">Acceso del archivero</p>
                        <h2>Mesa del Archivero</h2>
                        <p>Expedientes, propuestas de los jugadores y misiones, en un solo escritorio. Sesión: <strong><?= h((string)($adminUser['username'] ?? 'admin')) ?></strong></p>
                    </div>
                    <button class="ink-button danger-outline" id="adminLogout" type="button">Cerrar sesión</button>
                </div>

                <div class="admin-tabs" role="tablist" aria-label="Secciones de la mesa">
                    <button class="admin-section-tab active" type="button" data-admin-panel="characters">Expedientes</button>
                    <button class="admin-section-tab" type="button" data-admin-panel="requests">Propuestas de jugadores <span class="admin-tab-count" id="adminRequestCount" hidden>0</span></button>
                    <button class="admin-section-tab" type="button" data-admin-panel="missions">Misiones</button>
                </div>

                <div class="admin-panel active" data-admin-content="characters">
                    <div class="admin-character-dashboard">
                        <div class="admin-stat-grid" id="adminCharacterStats" aria-label="Resumen de expedientes"></div>

                        <div class="admin-actions-row admin-character-actions">
                            <button class="ink-button" type="button" id="newCharacter">+ Añadir personaje</button>
                            <button class="ink-button" type="button" id="newNpc">+ NPC rápido</button>
                            <a class="ink-button" href="importar-ficha.php">📜 Importar ficha PDF</a>
                            <span>Crear el personaje, su expediente y su retrato desde una sola pantalla, o leerlo de su ficha PDF.</span>
                        </div>
                        <?php if (!$versionesDisponibles): ?>
                        <p class="admin-desk-note"><strong>Historial de retratos pendiente de activar.</strong> Aplica la migración 006 en <a href="<?= h(favor_url('admin/migraciones.php')) ?>">Panel del DM → Migraciones</a>.</p>
                        <?php else: ?>
                        <p class="admin-desk-note">Al cambiar un retrato se conserva el anterior: «Historial de imágenes» aparece cuando hay imágenes distintas guardadas. Toca una cifra del resumen para filtrar la lista.</p>
                        <?php endif; ?>

                        <div class="admin-filter-panel">
                            <label class="admin-search-box">
                                <span aria-hidden="true">⌕</span>
                                <input id="adminCharacterSearch" type="search" placeholder="Buscar nombre, jugador, raza o clase…" autocomplete="off">
                            </label>

                            <details class="admin-more-filters" id="adminMoreFilters">
                            <summary>Más filtros</summary>
                            <div class="admin-filter-grid">
                                <label>
                                    <span>Jugador</span>
                                    <select id="adminPlayerFilter"><option value="">Todos</option></select>
                                </label>
                                <label>
                                    <span>Estado</span>
                                    <select id="adminStateFilter"><option value="">Todos</option></select>
                                </label>
                                <label>
                                    <span>Clase</span>
                                    <select id="adminClassFilter"><option value="">Todas</option></select>
                                </label>
                                <label>
                                    <span>Tipo</span>
                                    <select id="adminCategoryFilter"><option value="">Todos</option><option value="Personaje">Personajes</option><option value="NPC">NPC</option></select>
                                </label>
                                <label>
                                    <span>Ordenar</span>
                                    <select id="adminSort">
                                        <option value="name-asc">Nombre A–Z</option>
                                        <option value="name-desc">Nombre Z–A</option>
                                        <option value="player">Jugador</option>
                                        <option value="state">Estado</option>
                                        <option value="updated">Última actualización</option>
                                    </select>
                                </label>
                            </div>

                            <div class="admin-filter-flags">
                                <label class="admin-check"><input id="adminMissingImage" type="checkbox"> <span>Solo sin imagen</span></label>
                                <label class="admin-check"><input id="adminIncomplete" type="checkbox"> <span>Solo datos incompletos</span></label>
                                <label class="admin-check"><input id="adminNoSheet" type="checkbox"> <span>Solo sin ficha importada</span></label>
                                <button class="ink-button subtle" id="adminClearFilters" type="button">Limpiar filtros</button>
                            </div>
                            </details>
                        </div>

                        <div class="admin-list-heading">
                            <p id="adminCharacterCount">0 expedientes</p>
                            <label class="admin-page-size">Mostrar
                                <select id="adminPageSize">
                                    <option value="24">24</option>
                                    <option value="48">48</option>
                                    <option value="96">96</option>
                                    <option value="all">Todos</option>
                                </select>
                            </label>
                        </div>

                        <div class="admin-list" id="adminCharacterList"></div>
                        <div class="admin-list-empty" id="adminCharacterEmpty" hidden>
                            <strong>No encontramos expedientes con esos filtros.</strong>
                            <span>Prueba otro nombre o limpia los filtros.</span>
                        </div>
                        <div class="admin-pagination" id="adminPagination" aria-label="Paginación de expedientes"></div>
                    </div>
                </div>

                <div class="admin-panel" data-admin-content="requests" hidden>
                    <p class="admin-desk-note">Lo que los jugadores envían con «Sugerir o enviar información» desde el expediente de su personaje. Nada cambia hasta que lo apruebas.</p>
                    <div class="admin-request-list" id="adminRequestList"><p class="admin-desk-note">Cargando propuestas…</p></div>
                </div>

                <div class="admin-panel" data-admin-content="missions" hidden>
                    <?php if ($missionsInstalled): ?>
                        <div class="admin-actions-row"><button class="ink-button" type="button" id="newMission">+ Nueva misión</button></div>
                        <section class="mission-drafts" id="missionDrafts" hidden aria-labelledby="missionDraftsTitle">
                            <h3 id="missionDraftsTitle">Borradores <span id="missionDraftsCount">0</span></h3>
                            <p>Misiones a medio escribir. Se guardan solas mientras escribes; continúa cuando quieras.</p>
                            <div class="mission-drafts-list" id="missionDraftsList"></div>
                        </section>
                        <div class="admin-list" id="adminMissionList"></div>
                    <?php else: ?>
                        <div class="notice-sheet"><strong>Primero importa el SQL de misiones.</strong></div>
                    <?php endif; ?>
                </div>
            </div>
        </section>
        <?php endif; ?>
    <?php endif; ?>
</main>

<div class="modal" id="characterModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-character></div>
    <article class="folio-modal" role="dialog" aria-modal="true" aria-labelledby="characterModalName">
        <button class="modal-close" type="button" data-close-character aria-label="Cerrar">×</button>
        <div id="characterModalContent"></div>
    </article>
</div>

<div class="modal" id="adminModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-admin></div>
    <article class="admin-modal-card" role="dialog" aria-modal="true" aria-labelledby="adminModalTitle">
        <button class="modal-close" type="button" data-close-admin aria-label="Cerrar">×</button>
        <div id="adminModalContent"></div>
    </article>
</div>

<dialog class="history-dialog" id="portraitHistoryDialog" aria-labelledby="portraitHistoryTitle">
    <div class="history-viewer">
        <header class="history-header">
            <div><h2 id="portraitHistoryTitle">Historial de imágenes</h2><p id="portraitHistoryName"></p></div>
            <button class="history-control" type="button" id="portraitHistoryClose" aria-label="Cerrar historial">Cerrar ×</button>
        </header>
        <div class="history-stage" id="portraitHistoryStage"></div>
        <div class="history-tools">
            <button class="history-control" type="button" id="portraitHistoryPrev" aria-label="Imagen anterior">‹ Anterior</button>
            <span class="history-counter" id="portraitHistoryCounter" aria-live="polite"></span>
            <button class="history-control" type="button" id="portraitHistoryNext" aria-label="Imagen siguiente">Siguiente ›</button>
            <button class="history-control" type="button" id="portraitHistoryCompare" aria-pressed="false">Comparar con la actual</button>
        </div>
        <div class="history-thumbs" id="portraitHistoryThumbs" aria-label="Seleccionar imagen"></div>
        <?php if ($isAdmin): ?><div class="history-order" id="portraitHistoryOrder" hidden></div><?php endif; ?>
    </div>
</dialog>

<div class="book-card" id="bookCard" role="tooltip" hidden></div>

<div class="modal book-modal" id="bookModal" aria-hidden="true">
    <div class="modal-backdrop" data-close-book></div>
    <article class="book-modal-card" role="dialog" aria-modal="true" aria-labelledby="bookModalTitle">
        <button class="modal-close" type="button" data-close-book aria-label="Cerrar">×</button>
        <div id="bookModalContent"></div>
    </article>
</div>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>
window.GUILD_STATE = <?= json_encode([
    'characters' => $characters,
    'players' => $players,
    'missions' => $missions,
    'missionsInstalled' => $missionsInstalled,
    'versionesDisponibles' => $versionesDisponibles,
    'isAdmin' => $isAdmin,
    'isLogged' => $isLogged,
    'user' => $sessionUser,
    'csrf' => $csrf,
    'api' => 'api.php',
    'libraryCapacity' => FAVOR_BIBLIOTECA_CAPACIDAD,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
</script>
<script>window.ARCHIVOS_STATS_V = <?= json_encode((string)@filemtime(__DIR__ . '/estadisticas/motor.js')) ?>;</script>
<script src="app.js<?= favor_v(__DIR__ . '/app.js') ?>&amp;rev=sin-ficha-2"></script>
<script src="biblioteca.js<?= favor_v(__DIR__ . '/biblioteca.js') ?>"></script>
</body>
</html>
