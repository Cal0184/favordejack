<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

require_once __DIR__ . '/auth.php';
require_once dirname(__DIR__) . '/includes/assets.php';
require_once dirname(__DIR__) . '/includes/migrations.php';
require_once dirname(__DIR__) . '/includes/ficha-import.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';

favor_session_start();
$self = favor_base_path() . 'archivosdelgremio/importar-ficha.php';
$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_base_path() . 'login.php?next=' . rawurlencode($self), true, 303);
    exit;
}
$isAdmin = ($user['role'] ?? '') === 'admin';
$csrf = favor_csrf();
// Leer y procesar el PDF tarda: la sesión se suelta ya y solo se reabre un
// instante para apuntar o quitar la subida pendiente.
favor_session_close();

function h(mixed $value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Imagen de la categoría, la misma que usa el Inventario. */
function category_image(string $category): string
{
    $n = ficha_fold($category);
    $file = str_contains($n, 'arma') ? 'item-arma' : (str_contains($n, 'magic') ? 'item-magico' : (str_contains($n, 'vanidad') ? 'item-vanidad' : 'item-utilidad'));
    return favor_base_path() . 'inventario/assets/items/' . $file . '.webp';
}

function ability_mod(?int $score): string
{
    if ($score === null) return '';
    $m = (int)floor(($score - 10) / 2);
    return $m >= 0 ? '+' . $m : (string)$m;
}

$step = 'upload';
$error = '';
$parsed = null;
$plan = null;
$result = null;
$token = '';
$characters = [];
$players = [];
$target = 'existing';
$selectedId = (string)($_GET['character'] ?? '');
$selectedPlayer = (string)($user['playerId'] ?? '');

try {
    $db = favor_db();
    favor_ensure_schema($db);
    ficha_ensure_schema($db);
    ficha_cleanup_pending();
    $characters = ficha_editable_characters($db, $user);
    $players = ficha_players($db, $user);

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (!$_POST && !$_FILES) throw new RuntimeException('La solicitud excede el límite del servidor. Prueba con un PDF más pequeño.');
        favor_verify_csrf((string)($_POST['csrf'] ?? ''));
        $action = (string)($_POST['step'] ?? '');
        $pending = $_SESSION['ficha_import'] ?? [];

        if ($action === 'preview' && isset($_FILES['ficha']) && ($_FILES['ficha']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $file = $_FILES['ficha'];
            $code = (int)$file['error'];
            if ($code === UPLOAD_ERR_INI_SIZE || $code === UPLOAD_ERR_FORM_SIZE) throw new RuntimeException('El PDF pesa más de lo que el servidor permite subir.');
            if ($code !== UPLOAD_ERR_OK || !is_uploaded_file((string)$file['tmp_name'])) throw new RuntimeException('No se pudo subir el archivo (código ' . $code . ').');
            if ((int)$file['size'] > FICHA_MAX_BYTES) throw new RuntimeException('El PDF debe pesar menos de 15 MB.');
            $bytes = (string)file_get_contents((string)$file['tmp_name']);
            $review = ficha_review($_POST['recognized'] ?? '');
            if (!preg_match('~%%EOF~', substr($bytes, -4096))) throw new RuntimeException('El documento está incompleto. Vuelve a exportarlo como PDF.');
            $parsed = ficha_interpret(array_replace(FichaPdfReader::fields($bytes, (bool)$review), $review));
            if (count($parsed['items']) > 300) throw new RuntimeException('Se detectaron más de 300 objetos. Revisa el texto del equipo.');
            $token = bin2hex(random_bytes(16));
            if (!@move_uploaded_file((string)$file['tmp_name'], ficha_storage_dir() . '/tmp-' . $token . '.pdf')) {
                throw new RuntimeException('El servidor no pudo guardar el PDF temporalmente.');
            }
            $entry = ['review' => $review, 'user' => (int)$user['id'], 'file' => (string)$file['name']];
            favor_session_write(static function () use ($token, $entry): void {
                $list = array_slice((array)($_SESSION['ficha_import'] ?? []), -4, null, true);
                $list[$token] = $entry;
                $_SESSION['ficha_import'] = $list;
            });
            $matches = array_filter($characters, static fn($c) => ficha_guess_character([$c], (string)$parsed['name']) !== null);
            $guess = count($matches) === 1 ? reset($matches)['ID'] : null;
            if ($selectedId === '' || !in_array($selectedId, array_column($characters, 'ID'), true)) $selectedId = (string)($_POST['character'] ?? '');
            if ($selectedId === '' || !in_array($selectedId, array_column($characters, 'ID'), true)) $selectedId = (string)$guess;
            $target = $selectedId !== '' || $characters ? 'existing' : 'new';
            // Con el personaje ya elegido, se vuelve a leer recordando lo que se corrigió la última vez.
            if ($selectedId !== '') $parsed = ficha_interpret(array_replace(FichaPdfReader::fields($bytes, (bool)$review), $review), ficha_ctx_reglas_previas($db, $selectedId));
            $step = 'preview';
        } elseif ($action === 'preview' || $action === 'apply') {
            $token = (string)($_POST['token'] ?? '');
            $path = ficha_storage_dir() . '/tmp-' . preg_replace('~[^a-f0-9]~', '', $token) . '.pdf';
            if (!isset($pending[$token]) || (int)$pending[$token]['user'] !== (int)$user['id'] || !is_file($path)) {
                throw new RuntimeException('La subida caducó. Vuelve a elegir el PDF.');
            }
            $review = $pending[$token]['review'] ?? [];
            $target = ($_POST['target'] ?? '') === 'new' ? 'new' : 'existing';
            $selectedId = (string)($_POST['characterId'] ?? '');
            if (!in_array($selectedId, array_column($characters, 'ID'), true)) $selectedId = '';
            // Lectura por contexto: reglas recordadas del personaje + lo elegido a mano en esta vista previa.
            $parsed = ficha_interpret(
                array_replace(FichaPdfReader::fields((string)file_get_contents($path), (bool)$review), $review),
                $target === 'existing' ? ficha_ctx_reglas_previas($db, $selectedId) : [],
                ficha_ctx_forzar_post($_POST['lectura'] ?? [])
            );
            $selectedPlayer = (string)($_POST['playerId'] ?? $selectedPlayer);
            $step = 'preview';

            if ($action === 'apply') {
                if ($target === 'existing' && !in_array($selectedId, array_column($characters, 'ID'), true)) {
                    throw new RuntimeException('Elige el personaje que quieres actualizar.');
                }
                $result = ficha_apply($db, $user, $parsed, [
                    'target' => $target,
                    'characterId' => $selectedId,
                    'playerId' => $selectedPlayer,
                    // En el expediente, cada dato trae "sheet" (usar la ficha) o "keep" (dejar lo actual).
                    'fields' => array_keys(array_filter((array)($_POST['field'] ?? []), static fn($v) => $v === 'sheet')),
                    'items' => array_map('intval', (array)($_POST['items'] ?? [])),
                    'itemActions' => array_map('strval', (array)($_POST['itemAction'] ?? [])),
                ], $path);
                favor_session_write(static function () use ($token): void {
                    $list = (array)($_SESSION['ficha_import'] ?? []);
                    unset($list[$token]);
                    $_SESSION['ficha_import'] = $list;
                });
                $step = 'done';
            }
        } else {
            throw new RuntimeException('Elige un PDF para subir.');
        }
    }

    if ($step === 'preview') {
        $plan = ficha_plan($db, $parsed, $target === 'existing' && $selectedId !== '' ? $selectedId : null);
    }
    $db->close();
} catch (Throwable $e) {
    $error = $e instanceof RuntimeException ? $e->getMessage() : 'Ocurrió un error inesperado. Inténtalo otra vez.';
    if (!$e instanceof RuntimeException) error_log('importar-ficha: ' . $e);
    if ($step === 'preview' && $plan === null && $parsed !== null && isset($db)) {
        try { $plan = ficha_plan($db, $parsed, $target === 'existing' && $selectedId !== '' ? $selectedId : null); } catch (Throwable) { $step = 'upload'; }
    } elseif ($step !== 'preview') {
        $step = 'upload';
    }
}

$sheet = $parsed['sheet'] ?? [];
$base = favor_base_path();
$stepNo = ['upload' => 1, 'preview' => 2, 'done' => 3][$step] ?? 1;
$groups = ['nuevo' => [], 'distinto' => [], 'igual' => [], 'conjuro' => [], 'dinero' => []];
foreach ($plan['items'] ?? [] as $it) $groups[$it['status']][] = $it;
$fieldsNew = array_filter($plan['fields'] ?? [], static fn($f) => $f['isNew']);
$fieldsDiff = array_filter($plan['fields'] ?? [], static fn($f) => !$f['isNew']);
$ctxTipos = ficha_ctx_tipos();
$ctxBlocks = $parsed['blocks'] ?? [];
$ctxByField = [];
foreach ($ctxBlocks as $b) $ctxByField[$b['casilla']][] = $b;
$ctxReview = count(array_filter($ctxBlocks, static fn($b) => $b['confianza'] === 'baja'));
$ctxRemembered = count(array_filter($ctxBlocks, static fn($b) => $b['origen'] === 'recordado'));
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#271621">
    <title>Importar ficha · Favor de Jack</title>
    <link rel="icon" href="<?= h($base) ?>favicon.ico">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="ficha.css?v=<?= (int)@filemtime(__DIR__ . '/ficha.css') ?>">
    <style>:root{--bg-image:url("<?= h($base) ?>inventario/assets/ui/inventory-bg.webp");--paper-image:url("<?= h($base) ?>inventario/assets/ui/inventory-parchment.webp")}</style>
<?php favor_head('Importar ficha · Archivos del Gremio'); ?>
</head>
<body>
<?php favor_site_bar(); ?>


<main class="fx-wrap">
    <ol class="fx-steps" aria-label="Pasos">
        <?php foreach ([1 => 'Leer ficha', 2 => 'Revisar cambios', 3 => 'Listo'] as $n => $label): ?>
            <li class="<?= $n === $stepNo ? 'on' : ($n < $stepNo ? 'done' : '') ?>"<?= $n === $stepNo ? ' aria-current="step"' : '' ?>><i><?= $n < $stepNo ? '✓' : $n ?></i><span><?= h($label) ?></span></li>
        <?php endforeach; ?>
    </ol>

    <?php if ($error !== ''): ?><div class="fx-alert" role="alert"><span aria-hidden="true">⚠</span><div><?= h($error) ?></div></div><?php endif; ?>

<?php if ($step === 'upload'): ?>
    <form class="fx-card" method="post" enctype="multipart/form-data" id="uploadForm">
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="step" value="preview">
        <input type="hidden" name="character" value="<?= h($selectedId) ?>">
        <input type="hidden" name="recognized" id="recognized">
        <div id="reader">
            <div class="front">
                <span>✦ &nbsp; Archivos del Gremio &nbsp; ✦</span>
                <h1>Importar ficha</h1>
                <p>Lee tu ficha de D&amp;D y revisa los datos antes de guardarlos.</p>
            </div>
            <label class="fx-drop" id="drop">
                <svg width="65" height="65" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <path d="M16 5h22l11 11v40H16z M38 5v12h11 M22 23h20 M22 29h14 M22 35h8 M22 41h7"/>
                  <circle cx="43" cy="42" r="11" fill="#f6e8c8"/><path d="m51 50 10 10M43 36v12m-6-6h12"/>
                </svg>
                <strong>Arrastra aquí tu ficha</strong>
                <span>PDF rellenable, impreso o escaneado · Hasta 15 MB</span>
                <span class="fx-btn fx-btn--primary">Elegir PDF</span>
                <input type="file" name="ficha" id="fileInput" accept="application/pdf,.pdf" required>
            </label>
            <div id="reset" hidden><span id="filename"></span><button id="changePDF" type="button">Cambiar PDF</button></div>
            <progress id="spin" hidden aria-label="Procesando"></progress>
            <div id="status" role="status"></div>
            <button id="fallback" class="fx-btn fx-btn--primary">Leer formulario PDF</button>
            <div id="review" hidden>
                <div class="spread" id="spread">
                    <aside>
                        <div class="tools"><button type="button" id="prev" aria-label="Página anterior">‹</button><span id="pageNo"></span><button type="button" id="following" aria-label="Página siguiente">›</button><button type="button" id="zoom">Ampliar</button></div>
                        <div id="view"></div>
                        <button type="button" id="scan">Buscar datos faltantes con OCR</button>
                        <details><summary>Ver o pegar texto</summary>
                        <textarea id="transcript" aria-label="Texto de la ficha" rows="7" placeholder="Nombre: Elara&#10;Clase: Barda 5&#10;Fuerza: 12"></textarea>
                        <button type="button" id="parse">Completar campos vacíos</button></details>
                    </aside>
                    <section><h2 id="total" tabindex="-1"></h2>
                        <p>Comprueba las cifras y los datos marcados con «posición». Deja en blanco lo que desconozcas.</p>
                        <div id="editor"></div>
                    </section>
                </div>
                <div class="fx-actionbar"><p id="hint">Indica el nombre para seguir.</p>
                <button class="fx-btn fx-btn--primary" id="next" disabled>Comparar cambios →</button></div>
            </div>
            <p class="foot">El reconocimiento se realiza en tu dispositivo. El PDF se envía al gremio al comparar cambios.</p>
            <p class="foot">Español e inglés · Hasta 10 páginas de texto u OCR · La escritura a mano puede fallar.</p>
        </div>
    </form>
    <script type="module" src="lector/lectura.js?v=<?= (int)filemtime(__DIR__.'/lector/lectura.js') ?>"></script>

<?php elseif ($step === 'done' && $result): ?>
    <div class="fx-card">
        <div class="fx-head"><span class="ico" aria-hidden="true">✦</span><h2>Ficha guardada</h2></div>
        <p class="fx-lead">Esto es lo que se actualizó:</p>
        <ul class="fx-done">
            <?php foreach ($result['summary'] as $line): ?><li><?= h($line) ?></li><?php endforeach; ?>
        </ul>
        <div class="fx-links">
            <a class="fx-btn fx-btn--primary" href="<?= h($base) ?>archivosdelgremio/?character=<?= h(rawurlencode($result['id'])) ?>">Ver en el Archivo</a>
            <a class="fx-btn" href="<?= h($base) ?>archivosdelgremio/hoja.php?id=<?= h(rawurlencode($result['id'])) ?>">📜 Ver hoja</a>
            <a class="fx-btn" href="<?= h($base) ?>inventario/?character=<?= h(rawurlencode($result['id'])) ?>">▣ Inventario</a>
            <a class="fx-btn fx-btn--ghost" href="<?= h($self) ?>">Importar otra ficha</a>
        </div>
    </div>

<?php elseif ($step === 'preview' && $plan): ?>
    <form method="post" id="importForm">
        <p class="fx-note">Al confirmar se reemplazarán la hoja y el PDF anteriores. Marca solo los objetos que quieras añadir.</p>
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <input type="hidden" name="token" value="<?= h($token) ?>">
        <input type="hidden" name="step" value="apply" id="stepField">

        <section class="fx-card">
            <div class="fx-hero">
                <div>
                    <span class="fx-eyebrow">Ficha leída</span>
                    <h1><?= h($parsed['name'] ?: 'Sin nombre') ?></h1>
                    <div class="sub"><?= h(implode(' · ', array_filter([
                        trim(($parsed['profile']['Clase'] ?? '') . (($parsed['profile']['Nivel'] ?? null) ? ' nivel ' . $parsed['profile']['Nivel'] : '')),
                        $parsed['profile']['Raza'] ?? '', $sheet['trasfondo'] ?? '', $sheet['alineamiento'] ?? '',
                    ]))) ?></div>
                    <div class="fx-pills">
                        <?php foreach (['ca' => 'CA', 'pgMax' => 'PG', 'velocidad' => 'Velocidad', 'iniciativa' => 'Iniciativa'] as $k => $label): ?>
                            <?php if (($sheet[$k] ?? '') !== ''): ?><span class="fx-pill gold"><?= h($label) ?> <?= h($sheet[$k]) ?></span><?php endif; ?>
                        <?php endforeach; ?>
                        <?php if ($parsed['playerName'] !== ''): ?><span class="fx-pill mute">Jugador en la ficha: <?= h($parsed['playerName']) ?></span><?php endif; ?>
                    </div>
                </div>
            </div>
            <div class="fx-stats">
                <?php foreach (['Fuerza' => 'FUE', 'Destreza' => 'DES', 'Constitucion' => 'CON', 'Inteligencia' => 'INT', 'Sabiduria' => 'SAB', 'Carisma' => 'CAR'] as $col => $abbr): $v = $parsed['profile'][$col] ?? null; ?>
                    <div class="fx-stat"><b><?= $abbr ?></b><span><?= $v === null ? '—' : (int)$v ?></span><small><?= h(ability_mod($v)) ?></small></div>
                <?php endforeach; ?>
            </div>
        </section>

        <section class="fx-card">
            <div class="fx-head"><span class="ico" aria-hidden="true">⚑</span><h2>¿De quién es esta ficha?</h2></div>
            <p class="fx-lead"><?= $selectedId === '' && $characters ? 'No hay una coincidencia única. Elige tu personaje o marca Crear si todavía no está en el gremio.' : 'Comprueba el destino antes de confirmar.' ?></p>
            <div class="fx-choices">
                <label class="fx-choice">
                    <span class="t"><input type="radio" name="target" value="existing" <?= $target === 'existing' ? 'checked' : '' ?> <?= $characters ? '' : 'disabled' ?>> Actualizar un personaje</span>
                    <p>Se comparan sus datos con la ficha y tú decides qué cambia.</p>
                    <select class="fx-select" name="characterId" data-replan aria-label="Personaje a actualizar">
                        <option value="">— Elige un personaje —</option>
                        <?php foreach ($characters as $c): ?>
                            <option value="<?= h($c['ID']) ?>" <?= $c['ID'] === $selectedId ? 'selected' : '' ?>><?= h(ficha_character_label($c)) ?></option>
                        <?php endforeach; ?>
                    </select>
                </label>
                <label class="fx-choice">
                    <span class="t"><input type="radio" name="target" value="new" <?= $target === 'new' ? 'checked' : '' ?>> Crear a <?= h($parsed['name'] ?: 'un personaje nuevo') ?></span>
                    <p>Nace en la Banca con 0 monedas, con su expediente y su inventario.</p>
                    <select class="fx-select" name="playerId" aria-label="Jugador del personaje nuevo">
                        <?php foreach ($players as $p): ?>
                            <option value="<?= h($p['ID']) ?>" <?= $p['ID'] === $selectedPlayer ? 'selected' : '' ?>>Jugador: <?= h($p['Nombre'] . ((int)$p['Activo'] === 1 ? '' : ' (inactivo)')) ?></option>
                        <?php endforeach; ?>
                    </select>
                </label>
            </div>
            <noscript><p><button type="submit" class="fx-btn" onclick="document.getElementById('stepField').value='preview'">Ver cambios para esta elección</button></p></noscript>
        </section>

        <section class="fx-card">
            <div class="fx-head"><span class="ico" aria-hidden="true">✒</span><h2>Expediente del Archivo</h2></div>
            <?php if ($target === 'new'): ?>
                <p class="fx-lead">Es un personaje nuevo: su expediente se escribe con estos datos de la ficha.</p>
                <div class="fx-rows">
                    <?php foreach ($plan['fields'] as $f): ?>
                        <div class="fx-row"><div class="lbl"><?= h($f['label']) ?></div><div class="fx-new"><span class="v fx-text"><?= h(mb_strimwidth($f['new'], 0, 400, '…', 'UTF-8')) ?></span></div></div>
                    <?php endforeach; ?>
                </div>
            <?php elseif (!$plan['fields']): ?>
                <p class="fx-lead">Todo coincide: el expediente ya tiene los mismos datos que la ficha. No se cambiará nada.</p>
            <?php else: ?>
                <p class="fx-lead"><?php if (!$isAdmin): ?>El DM debe aprobar los cambios al expediente. La hoja y los objetos elegidos se guardan al confirmar.<?php endif; ?> En cada dato marca qué versión quieres conservar; los datos que no aparecen aquí ya coinciden y no se tocan.</p>
                <div class="fx-summary">
                    <?php if ($fieldsNew): ?><span class="fx-pill"><?= count($fieldsNew) ?> dato(s) que faltan en el Archivo</span><?php endif; ?>
                    <?php if ($fieldsDiff): ?><span class="fx-pill warn"><?= count($fieldsDiff) ?> dato(s) distintos</span><?php endif; ?>
                </div>
                <div class="fx-rows">
                    <?php foreach (array_merge($fieldsNew, $fieldsDiff) as $f): $long = mb_strlen($f['old']) > 160 || mb_strlen($f['new']) > 160; ?>
                        <fieldset class="fx-row" style="border:1px solid var(--line);margin:0">
                            <legend class="sr-only"><?= h($f['label']) ?></legend>
                            <div class="lbl"><?= h($f['label']) ?><br><span class="fx-pill <?= $f['isNew'] ? '' : 'warn' ?>"><?= $f['isNew'] ? 'Falta en el Archivo' : 'Distinto' ?></span></div>
                            <div class="fx-opts">
                                <label class="fx-opt<?= $long ? ' long' : '' ?>">
                                    <input type="radio" name="field[<?= h($f['col']) ?>]" value="keep" <?= $f['useSheet'] ? '' : 'checked' ?>>
                                    <span class="k"><?= $f['isNew'] ? 'Dejar vacío' : 'Conservar lo del Archivo' ?></span>
                                    <span class="v<?= $f['old'] === '' ? ' empty' : '' ?>"><?= $f['old'] === '' ? '(sin dato)' : h(mb_strimwidth($f['old'], 0, 600, '…', 'UTF-8')) ?></span>
                                </label>
                                <label class="fx-opt<?= $long ? ' long' : '' ?>">
                                    <input type="radio" name="field[<?= h($f['col']) ?>]" value="sheet" <?= $f['useSheet'] ? 'checked' : '' ?>>
                                    <span class="k"><?= $f['isNew'] ? 'Añadir de la ficha' : 'Usar lo de la ficha' ?></span>
                                    <span class="v"><?= h(mb_strimwidth($f['new'], 0, 600, '…', 'UTF-8')) ?></span>
                                </label>
                            </div>
                        </fieldset>
                    <?php endforeach; ?>
                </div>
            <?php endif; ?>
        </section>

        <?php if ($ctxBlocks): ?>
        <section class="fx-card fx-ctx" id="lectura">
            <div class="fx-head"><span class="ico" aria-hidden="true">🔍</span><h2>Lectura por contexto</h2></div>
            <p class="fx-lead">Cada jugador usa las casillas a su manera. Leí cada trozo de texto por lo que dice, no por la casilla donde está, y lo mandé a su sitio. Si alguno no está bien, cámbialo: <?= $target === 'existing' ? 'la próxima vez que importes la ficha de este personaje lo recordaré.' : 'al guardar se recuerda para la próxima importación.' ?></p>
            <div class="fx-summary">
                <?php foreach (ficha_ctx_resumen($ctxBlocks) as $tipo => $n): ?><span class="fx-pill mute"><?= h($ctxTipos[$tipo][0]) ?> <?= (int)$n ?></span><?php endforeach; ?>
                <?php if ($ctxReview): ?><span class="fx-pill warn"><?= $ctxReview ?> para revisar</span><?php endif; ?>
                <?php if ($ctxRemembered): ?><span class="fx-pill gold"><?= $ctxRemembered ?> como la última vez</span><?php endif; ?>
            </div>
            <?php foreach ($ctxByField as $casilla => $list): $dudas = count(array_filter($list, static fn($b) => $b['confianza'] === 'baja')); ?>
                <details class="fx-more fx-ctx-field"<?= $dudas ? ' open' : '' ?>>
                    <summary><?= h($casilla) ?> <span class="fx-muted">· <?= count($list) ?> trozo(s)<?= $dudas ? ' · ' . $dudas . ' para revisar' : '' ?></span></summary>
                    <div class="inner">
                        <?php foreach ($list as $b): $excerpt = ($b['titulo'] !== '' ? $b['titulo'] . ': ' : '') . $b['texto']; $long = mb_strlen($excerpt) > 220; ?>
                            <div class="fx-ctx-row conf-<?= h($b['confianza']) ?>">
                                <div class="txt">
                                    <?php if ($b['titulo'] !== ''): ?><b><?= h($b['titulo']) ?></b><?php endif; ?>
                                    <?php if ($long): ?>
                                        <details><summary><?= h(mb_strimwidth(str_replace("\n", ' · ', $b['texto']), 0, 200, '…', 'UTF-8')) ?></summary><div class="fx-text"><?= h($b['texto']) ?></div></details>
                                    <?php else: ?>
                                        <div class="fx-text"><?= h($b['texto']) ?></div>
                                    <?php endif; ?>
                                    <small class="why"><?= $b['confianza'] === 'baja' ? '¿Seguro? ' : '' ?><?= h($b['motivo'] !== '' ? ucfirst($b['motivo']) : 'Sin pistas claras') ?>.</small>
                                </div>
                                <label class="dest">
                                    <span class="sr-only">Destino de este trozo</span>
                                    <select class="fx-select" name="lectura[<?= h($b['id']) ?>]" data-ctx data-was="<?= h($b['tipo']) ?>">
                                        <?php foreach ($ctxTipos as $k => [$label, $dest]): ?>
                                            <option value="<?= h($k) ?>" <?= $k === $b['tipo'] ? 'selected' : '' ?>><?= h($label . ' → ' . $dest) ?></option>
                                        <?php endforeach; ?>
                                    </select>
                                </label>
                            </div>
                        <?php endforeach; ?>
                    </div>
                </details>
            <?php endforeach; ?>
            <p class="fx-muted" style="margin-top:12px">Nada se pierde: el texto original de cada casilla también queda guardado en la Hoja.</p>
        </section>
        <?php endif; ?>

        <section class="fx-card">
            <div class="fx-head"><span class="ico" aria-hidden="true">▣</span><h2>Inventario</h2></div>
            <p class="fx-lead">Elige los objetos que quieres añadir. El dinero permanece en la Banca.</p>

            <?php if ($groups['nuevo']): ?>
                <div class="fx-group">
                    <h3>Objetos disponibles <span class="n"><?= count($groups['nuevo']) ?></span></h3>
                    <div class="fx-items">
                        <?php foreach ($groups['nuevo'] as $it): ?>
                            <label class="fx-item">
                                <input type="checkbox" name="items[]" value="<?= (int)$it['index'] ?>" data-key="<?= h(ficha_fold($it['name'])) ?>" aria-label="Añadir <?= h($it['name']) ?>">
                                <img src="<?= h(category_image($it['category'])) ?>" alt="" loading="lazy">
                                <span><span class="nm"><?= h($it['name']) ?></span><?php if ($it['description'] !== ''): ?><span class="ds"><?= h(mb_strimwidth($it['description'], 0, 240, '…', 'UTF-8')) ?></span><?php endif; ?><?php if (!in_array($it['source'], ['Equipo', 'Ataques', 'Armadura'], true)): ?><span class="ds">Leído en «<?= h($it['source']) ?>»</span><?php endif; ?></span>
                                <span class="meta"><span class="fx-qty">×<?= (int)$it['quantity'] ?></span><span class="fx-pill mute"><?= h($it['category']) ?></span><?php if ($it['equipped']): ?><span class="fx-pill">Equipado</span><?php endif; ?></span>
                            </label>
                        <?php endforeach; ?>
                    </div>
                </div>
            <?php endif; ?>

            <?php if ($groups['distinto']): ?>
                <div class="fx-group">
                    <h3>Ya los tiene, pero con diferencias <span class="n"><?= count($groups['distinto']) ?></span></h3>
                    <div class="fx-items">
                        <?php foreach ($groups['distinto'] as $it): ?>
                            <div class="fx-item conflict">
                                <span aria-hidden="true">⚖</span>
                                <img src="<?= h(category_image($it['category'])) ?>" alt="" loading="lazy">
                                <span class="nm"><?= h($it['name']) ?></span>
                                <span class="meta"><span class="fx-pill warn">¿Qué hacemos?</span></span>
                                <div class="fx-diffs">
                                    <?php foreach ($it['diffs'] as $d): ?><div><?= h($d['label']) ?>: en el inventario <s><?= h($d['old'] !== '' ? $d['old'] : '(vacío)') ?></s>, en la ficha <strong><?= h($d['new']) ?></strong></div><?php endforeach; ?>
                                    <div class="fx-seg" role="radiogroup" aria-label="Qué hacer con <?= h($it['name']) ?>">
                                        <label><input type="radio" name="itemAction[<?= (int)$it['index'] ?>]" value="keep" checked> Dejarlo como está</label>
                                        <label><input type="radio" name="itemAction[<?= (int)$it['index'] ?>]" value="update"> Actualizar con la ficha</label>
                                        <label><input type="radio" name="itemAction[<?= (int)$it['index'] ?>]" value="add"> Añadir otro aparte</label>
                                    </div>
                                </div>
                            </div>
                        <?php endforeach; ?>
                    </div>
                </div>
            <?php endif; ?>

            <?php if ($groups['igual']): ?>
                <details class="fx-more">
                    <summary>Ya están en el inventario, iguales (<?= count($groups['igual']) ?>): no se tocan</summary>
                    <div class="inner fx-chips"><?php foreach ($groups['igual'] as $it): ?><span class="fx-chip"><?= h($it['name']) ?></span><?php endforeach; ?></div>
                </details>
            <?php endif; ?>

            <?php if ($groups['conjuro'] || $groups['dinero']): ?>
                <details class="fx-more">
                    <summary>No son objetos (<?= count($groups['conjuro']) + count($groups['dinero']) ?>): no van al inventario</summary>
                    <div class="inner">
                        <?php if ($groups['conjuro']): ?>
                            <p class="fx-muted">Estos parecen <strong>conjuros</strong>: se guardan en la Hoja del personaje. Si alguno sí es un objeto (un pergamino, por ejemplo), márcalo.</p>
                            <div class="fx-items">
                                <?php foreach ($groups['conjuro'] as $it): ?>
                                    <label class="fx-item off">
                                        <input type="checkbox" name="items[]" value="<?= (int)$it['index'] ?>" data-key="<?= h(ficha_fold($it['name'])) ?>" aria-label="Añadir <?= h($it['name']) ?> como objeto">
                                        <img src="<?= h(category_image('Objeto mágico')) ?>" alt="" loading="lazy">
                                        <span class="nm"><?= h($it['name']) ?></span>
                                        <span class="meta"><span class="fx-pill">Conjuro</span></span>
                                    </label>
                                <?php endforeach; ?>
                            </div>
                        <?php endif; ?>
                        <?php if ($groups['dinero']): ?>
                            <p class="fx-muted">Esto es <strong>dinero</strong>: no se toca, cada jugador lo lleva en la Banca Digital.</p>
                            <div class="fx-chips"><?php foreach ($groups['dinero'] as $it): ?><span class="fx-chip"><?= h($it['name']) ?></span><?php endforeach; ?></div>
                        <?php endif; ?>
                    </div>
                </details>
            <?php endif; ?>

            <?php if (!$plan['items']): ?><p class="fx-muted">La ficha no trae objetos.</p><?php endif; ?>
        </section>

        <section class="fx-card">
            <div class="fx-head"><span class="ico" aria-hidden="true">📜</span><h2>Hoja del personaje</h2></div>
            <p class="fx-lead">Todo lo demás queda guardado y se ve en el Archivo con el botón «Hoja»:</p>
            <div class="fx-chips">
                <?php foreach (['salvaciones' => 'Salvaciones', 'habilidades' => 'Habilidades', 'ataques' => 'Ataques', 'rasgos' => 'Rasgos', 'personalidad' => 'Personalidad', 'competenciasIdiomas' => 'Idiomas y competencias'] as $k => $label): ?>
                    <?php if (!empty($sheet[$k])): ?><span class="fx-chip"><?= h($label) ?></span><?php endif; ?>
                <?php endforeach; ?>
                <?php if (!empty($sheet['conjuros']['lista'])): ?><span class="fx-chip">Conjuros <small><?= count($sheet['conjuros']['lista']) ?></small></span><?php endif; ?>
                <?php foreach (['vida_temporal' => 'PG temporales por conjuro', 'bonificador' => 'Bonificadores', 'recurso' => 'Recursos', 'nota' => 'Notas', 'apariencia' => 'Aspecto y cicatrices', 'enlace' => 'Enlaces'] as $k => $label): $n = ficha_ctx_resumen($ctxBlocks)[$k] ?? 0; ?>
                    <?php if ($n): ?><span class="fx-chip"><?= h($label) ?> <small><?= (int)$n ?></small></span><?php endif; ?>
                <?php endforeach; ?>
                <span class="fx-chip">PDF original</span>
            </div>
            <p class="fx-muted" style="margin-top:12px">El dinero de la ficha no se toca: cada jugador lo lleva en la Banca Digital.</p>
        </section>

        <div class="fx-actionbar">
            <p id="actionSummary">Revisa y confirma. Puedes volver a importar la ficha cuando quieras.</p>
            <div class="btns">
                <a class="fx-btn fx-btn--ghost" href="<?= h($self) ?>">Cancelar</a>
                <button class="fx-btn fx-btn--primary" type="submit">Guardar ficha</button>
            </div>
        </div>
    </form>
    <script>
        (function () {
            var form = document.getElementById('importForm');
            function replan() { document.getElementById('stepField').value = 'preview'; form.submit(); }
            form.querySelectorAll('input[name=target]').forEach(function (el) { el.addEventListener('change', replan); });
            form.querySelector('[data-replan]').addEventListener('change', function () {
                form.querySelector('input[name=target][value=existing]').checked = true;
                replan();
            });
            function count() {
                var n = form.querySelectorAll('input[name="items[]"]:checked').length;
                var f = form.querySelectorAll('input[name^="field["][value=sheet]:checked').length;
                var parts = [];
                if (form.querySelector('input[name=target][value=new]:checked')) parts.push('el personaje nuevo con su expediente');
                if (f) parts.push(f + ' dato(s) del expediente<?= $isAdmin ? '' : ' para revisión del DM' ?>');
                if (n) parts.push(n + ' objeto(s) nuevos');
                document.getElementById('actionSummary').textContent = parts.length ? 'Se guardarán ' + parts.join(' y ') + ', más la Hoja.' : 'Solo se guardará la Hoja del personaje.';
            }
            // Lectura por contexto: si un trozo entra o sale del inventario, se recalcula la lista de objetos
            // conservando los objetos ya marcados.
            var memo = 'ficha-marcados-' + form.querySelector('[name=token]').value;
            try {
                var prev = JSON.parse(sessionStorage.getItem(memo) || 'null');
                if (prev) {
                    form.querySelectorAll('input[name="items[]"][data-key]').forEach(function (el) { el.checked = prev.indexOf(el.dataset.key) !== -1; });
                    sessionStorage.removeItem(memo);
                }
            } catch (e) {}
            form.querySelectorAll('[data-ctx]').forEach(function (el) {
                el.addEventListener('change', function () {
                    var inv = ['objeto', 'equipado'];
                    if (inv.indexOf(el.dataset.was) === -1 && inv.indexOf(el.value) === -1) return;
                    try {
                        var keys = [];
                        form.querySelectorAll('input[name="items[]"]:checked[data-key]').forEach(function (c) { keys.push(c.dataset.key); });
                        sessionStorage.setItem(memo, JSON.stringify(keys));
                    } catch (e) {}
                    form.action = location.pathname + location.search + '#lectura';
                    replan();
                });
            });
            form.addEventListener('change', count); count();
            form.addEventListener('submit', function (ev) {
                if (document.getElementById('stepField').value !== 'apply') return;
                var t = form.querySelector('input[name=target]:checked');
                if (t && t.value === 'existing' && !form.querySelector('[name=characterId]').value) {
                    ev.preventDefault();
                    alert('Elige el personaje que quieres actualizar o marca «Crear».');
                }
            });
        })();
    </script>
<?php endif; ?>
</main>
</body>
</html>
