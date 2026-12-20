<?php
declare(strict_types=1);

header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/migrations.php';
require_once dirname(__DIR__) . '/includes/tablon.php';

favor_session_start();
$user = favor_current_user();
$isAdmin = $user !== null && ($user['role'] ?? '') === 'admin';
$csrf = $isAdmin ? favor_csrf() : '';
favor_session_close();

$missions = [];
$players = [];
$error = '';
$excAvailable = false;
$rewardDefaults = TABLON_RECOMPENSAS;
if ($user) {
    try {
        $db = favor_db();
        favor_ensure_schema($db);
        tablon_ensure_schema($db);
        $missions = tablon_misiones($db);
        $excAvailable = tablon_excepcional_disponible($db);
        if ($isAdmin) {
            $players = tablon_jugadores($db);
            $rewardDefaults = tablon_recompensas($db);
        }
        $db->close();
    } catch (Throwable $e) {
        $error = 'No pude leer el tablón: ' . $e->getMessage();
    }
}

// Solo los datos del tablón (o de la Historia), para refrescar sin recargar la página.
if ($user && (isset($_GET['datos']) || isset($_GET['historia']))) {
    header('Content-Type: application/json; charset=utf-8');
    $out = ['ok' => $error === '', 'missions' => $missions, 'error' => $error];
    if (isset($_GET['historia']) && $error === '') {
        try {
            $db = favor_db();
            $out['history'] = tablon_historia($db);
            $db->close();
        } catch (Throwable $e) {
            $out = ['ok' => false, 'error' => 'No pude leer la historia: ' . $e->getMessage()];
        }
    }
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$fonts = [];
foreach (TABLON_LETRAS as $k => [$label, $family]) $fonts[] = ['id' => $k, 'name' => $label, 'family' => $family];
$inks = [];
foreach (TABLON_TINTAS as $k => [$label, $color]) $inks[] = ['id' => $k, 'name' => $label, 'color' => $color];
$sizes = [];
foreach (TABLON_TAMANOS as $k => [$label, $width]) $sizes[] = ['id' => $k, 'name' => $label, 'width' => $width];

$surface = '';
foreach (['webp', 'jpg', 'png'] as $ext) {
    if (is_file(__DIR__ . '/papeles/tablon.' . $ext)) { $surface = favor_static('tablon/papeles/tablon.' . $ext); break; }
}

$boot = [
    'admin' => $isAdmin,
    'csrf' => $csrf,
    'api' => favor_url('tablon/api.php'),
    'data' => favor_url('tablon/?datos=1'),
    'historyUrl' => favor_url('tablon/?historia=1'),
    'star' => favor_static('tablon/papeles/estrella.webp'),
    'maxStars' => TABLON_MAX_ESTRELLAS,
    'papers' => tablon_papeles(),
    'sizes' => $sizes,
    'fonts' => $fonts,
    'inks' => $inks,
    'missions' => $missions,
    'players' => $players,
    // Misiones excepcionales
    'excAvailable' => $excAvailable,
    'excWidth' => TABLON_EXC_ANCHO,
    'excScale' => TABLON_EXC_ESCALA,
    'templates' => tablon_plantillas(),
    'templateRatio' => round(TABLON_PLANTILLA_RATIO, 4),
    'defaultTemplate' => TABLON_PLANTILLA_PREDETERMINADA,
    'seal' => favor_static('tablon/excepcionales/sello.webp'),
    'effects' => array_map(static fn(string $k, array $e): array => ['id' => $k, 'name' => $e[0], 'color' => $e[1]], array_keys(TABLON_EFECTOS), TABLON_EFECTOS),
    'blends' => array_map(static fn(string $k, string $n): array => ['id' => $k, 'name' => $n], array_keys(TABLON_MEZCLAS), TABLON_MEZCLAS),
    'rewardDefaults' => $rewardDefaults,
];
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#1c1009">
<title>Tablón de Misiones · Favor de Jack</title>
<?php favor_head('Tablón de Misiones · Favor de Jack', 'Las misiones del gremio: publicadas, en curso y terminadas.'); ?>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amatic+SC:wght@700&family=Cinzel:wght@600;700;900&family=Cinzel+Decorative:wght@700&family=Caveat:wght@500;700&family=IM+Fell+English:ital@0;1&family=Tangerine:wght@700&display=swap">
<link rel="stylesheet" href="<?= favor_h(favor_static('tablon/tablon.css')) ?>">
<?php if ($user): ?><script src="<?= favor_h(favor_static('tablon/tablon.js')) ?>" defer></script><?php endif; ?>
</head>
<body class="tablon-page<?= $isAdmin ? ' is-admin' : '' ?>">
<?php favor_site_bar(); ?>

<main class="tablon-shell">
    <header class="tablon-head">
        <div class="tablon-sign">
            <span class="tablon-sign-nail" aria-hidden="true"></span>
            <h1>Tablón de Misiones</h1>
            <p>Trabajos, encargos y favores para el gremio</p>
            <span class="tablon-sign-nail" aria-hidden="true"></span>
        </div>
        <?php if ($user): ?>
        <div class="tablon-tools">
            <p class="tablon-counts" id="tablon-counts" aria-live="polite"></p>
            <button type="button" class="tablon-btn" id="tablon-history">📜 Historia</button>
            <?php if ($isAdmin): ?>
                <button type="button" class="tablon-btn tablon-btn-main" id="tablon-new">＋ Ingresar misión</button>
            <?php endif; ?>
        </div>
        <?php endif; ?>
    </header>

    <?php if (!$user): ?>
        <section class="tablon-guest">
            <h2>El tablón es solo para miembros del gremio</h2>
            <p>Entra con tu cuenta para revisar las misiones.</p>
            <a class="tablon-btn tablon-btn-main" href="<?= favor_h(favor_url('login.php?next=' . rawurlencode((string)($_SERVER['REQUEST_URI'] ?? '')))) ?>">Entrar</a>
        </section>
    <?php else: ?>
        <?php if ($error !== ''): ?><p class="tablon-error" role="alert"><?= favor_h($error) ?></p><?php endif; ?>
        <p class="tablon-hint"><?= $isAdmin ? 'Arrastra los papeles para acomodarlos. Tócalos para iniciar, terminar o eliminar una misión.' : 'Toca un papel para leer la misión completa.' ?><span class="tablon-hint-mobile"> Desliza el tablón hacia los lados para verlo completo.</span></p>
        <div class="tablon-scroll" tabindex="0" role="region" aria-label="Tablón de misiones (desliza o usa las flechas para ver más)">
            <div class="tablon-board<?= $surface !== '' ? ' has-image' : '' ?>" id="tablon-board"<?= $surface !== '' ? ' style="background-image:url(\'' . favor_h($surface) . '\')"' : '' ?>>
                <div class="tablon-surface" id="tablon-surface">
                    <p class="tablon-empty" id="tablon-empty" hidden><?= $isAdmin ? 'El tablón está vacío. Usa «Ingresar misión» para clavar el primer papel.' : 'Por ahora no hay misiones en el tablón.' ?></p>
                </div>
                <span class="tablon-bolt b1"></span><span class="tablon-bolt b2"></span><span class="tablon-bolt b3"></span><span class="tablon-bolt b4"></span>
            </div>
        </div>
        <p class="tablon-toast" id="tablon-toast" role="status" aria-live="polite" hidden></p>
    <?php endif; ?>
</main>

<?php if ($user): ?>
<!-- Ver una misión -->
<dialog class="tablon-dialog" id="dlg-view" aria-labelledby="view-title">
    <div class="dlg-body dlg-view">
        <div class="view-paper" id="view-paper"></div>
        <div class="view-info">
            <div class="view-exc-head" id="view-exc-head" hidden aria-hidden="true"><span>Misión excepcional</span></div>
            <p class="view-state" id="view-state"></p>
            <h2 id="view-title"></h2>
            <p class="view-reward" id="view-reward"></p>
            <dl class="view-facts" id="view-facts"></dl>
            <div class="view-details" id="view-details"></div>
            <div class="view-party" id="view-party"></div>
            <p class="view-reason" id="view-reason"></p>
            <p class="view-meta" id="view-meta"></p>
            <div class="view-actions" id="view-actions"></div>
        </div>
    </div>
    <button type="button" class="dlg-close" data-close aria-label="Cerrar">×</button>
</dialog>

<!-- Historia: misiones que ya pasaron -->
<dialog class="tablon-dialog dlg-wide" id="dlg-history" aria-labelledby="history-title">
    <div class="dlg-body">
        <h2 id="history-title">Historia del tablón</h2>
        <p class="history-hint">Misiones completadas, fallidas y eliminadas, aunque ya no estén clavadas. Toca una para verla en grande.</p>
        <div class="history-tools">
            <div class="seg" id="history-filter" role="group" aria-label="Filtrar por estado">
                <button type="button" data-filter="" aria-pressed="true">Todas</button>
                <button type="button" data-filter="Completada" aria-pressed="false">Completadas</button>
                <button type="button" data-filter="Fallida" aria-pressed="false">Fallidas</button>
                <button type="button" data-filter="Cancelada" aria-pressed="false">Eliminadas</button>
                <button type="button" data-filter="excepcional" aria-pressed="false">👑 Excepcionales</button>
            </div>
            <input type="search" id="history-search" placeholder="Buscar misión o personaje…" aria-label="Buscar en la historia">
        </div>
        <div class="history-grid" id="history-grid" aria-live="polite"></div>
    </div>
    <button type="button" class="dlg-close" data-close aria-label="Cerrar">×</button>
</dialog>

<?php if ($isAdmin): ?>
<!-- Ingresar / editar misión -->
<dialog class="tablon-dialog dlg-wide" id="dlg-edit" aria-labelledby="edit-title">
    <form class="dlg-body dlg-edit" id="edit-form" novalidate>
        <div class="edit-fields">
            <h2 id="edit-title">Ingresar misión</h2>
            <fieldset>
                <legend>Categoría</legend>
                <div class="seg" id="cat-choices">
                    <button type="button" data-category="normal" aria-pressed="true">📜 Misión normal</button>
                    <button type="button" data-category="excepcional" aria-pressed="false"<?= $excAvailable ? '' : ' disabled title="Falta aplicar la migración 011 en Panel del DM → Migraciones"' ?>>👑 Misión excepcional</button>
                </div>
                <?php if (!$excAvailable): ?><small class="edit-hint">Las misiones excepcionales se activan al aplicar la migración 011 (Panel del DM → Migraciones).</small><?php endif; ?>
            </fieldset>
            <fieldset class="normal-only">
                <legend>Tipo de misión</legend>
                <div class="seg" id="kind-choices">
                    <button type="button" data-kind="aviso" aria-pressed="true">📜 Aviso</button>
                    <button type="button" data-kind="caza" aria-pressed="false">🎯 Caza de cabezas</button>
                </div>
            </fieldset>
            <div class="hunt-fields normal-only" id="hunt-fields" hidden>
                <label>Imagen de la criatura <span class="req">*</span>
                    <input type="file" name="image" accept="image/png,image/jpeg,image/webp">
                    <small>PNG con fondo transparente o una ilustración. También puedes subir un cartel completo y elegir el papel «Cartel propio».</small>
                </label>
                <p class="hunt-upload" id="hunt-upload" role="status" hidden></p>
                <fieldset><legend>Dificultad</legend><div class="seg stars-seg" id="star-choices"></div></fieldset>
            </div>
            <fieldset class="edit-papers normal-only">
                <legend>Papel</legend>
                <div class="paper-choices" id="paper-choices"></div>
            </fieldset>
            <label><span id="name-label">Título</span> <span class="req">*</span><input name="name" maxlength="160" required placeholder="Ej.: Lobos en el camino de Bruschk"></label>
            <label><span id="text-label">Texto del papel</span> <span class="req" id="text-req">*</span><textarea name="text" rows="5" maxlength="1200" required placeholder="Lo que se lee en el papel clavado."></textarea></label>
            <p class="edit-warn" id="edit-warn" hidden>El texto es largo para este papel y quedará muy chico. Prueba un papel o tamaño más grande, o acórtalo.</p>
            <div class="edit-row">
                <label>Recompensa<input name="reward" maxlength="255" placeholder="Ej.: 200 monedas de oro"></label>
                <label>Tipo<input name="type" maxlength="80" placeholder="Ej.: Caza, Escolta…"></label>
            </div>
            <div class="edit-row edit-coins">
                <label>Pago en la Banca <small>(opcional)</small><input name="rewardAmount" type="number" min="0" max="10000000" step="1" inputmode="numeric" placeholder="Ej.: 200"></label>
                <label>Moneda<select name="rewardCoin"><option value="po">PO</option><option value="pl">PL</option><option value="pc">PC</option></select></label>
                <label>Reparto<select name="rewardMode"><option value="personaje">por personaje</option><option value="total">total a repartir</option></select></label>
            </div>
            <p class="edit-hint">Al marcarla «Completada», cada personaje del grupo recibe el pago una sola vez en su historial de la Banca. Vacío = sin pago automático.</p>
            <details class="edit-defaults" id="edit-defaults">
                <summary>Recompensas habituales <small>(se proponen al crear una misión)</small></summary>
                <div class="edit-row edit-row-3">
                    <label>Misión normal (PO)<input name="defNormal" type="number" min="0" max="10000000" inputmode="numeric"></label>
                    <label>Misión excepcional (PO)<input name="defExc" type="number" min="0" max="10000000" inputmode="numeric"></label>
                    <button type="button" class="tablon-btn" id="defaults-save">Guardar</button>
                </div>
            </details>
            <label>Más detalles <small>(no va en el papel; se ve al abrir la misión)</small><textarea name="details" rows="3" maxlength="20000" placeholder="Quién la encarga, pistas, condiciones…"></textarea></label>
            <?php if ($excAvailable): ?>
            <div class="exc-fields" id="exc-fields" hidden>
                <fieldset>
                    <legend>Cartel</legend>
                    <div class="seg" id="mode-choices">
                        <button type="button" data-mode="auto" aria-pressed="true">🖋 Cartel automático</button>
                        <button type="button" data-mode="propio" aria-pressed="false">🖼 Cartel personalizado (PNG/WebP)</button>
                    </div>
                </fieldset>
                <div class="exc-auto" id="exc-auto">
                    <fieldset>
                        <legend>Plantilla</legend>
                        <div class="style-choices" id="style-choices"></div>
                    </fieldset>
                    <label>Ilustración central <small>(opcional · PNG, WebP o JPG)</small>
                        <input type="file" name="art" accept="image/png,image/jpeg,image/webp">
                    </label>
                    <p class="hunt-upload" id="art-upload" role="status" hidden></p>
                    <button type="button" class="tablon-btn exc-mini" id="art-remove" hidden>Quitar ilustración</button>
                    <div class="exc-sliders">
                        <label>Tamaño de la imagen <output id="out-artSize"></output><input type="range" name="artSize" min="30" max="250" step="1"></label>
                        <label>Mover a los lados <output id="out-artX"></output><input type="range" name="artX" min="-60" max="60" step="1"></label>
                        <label>Mover arriba/abajo <output id="out-artY"></output><input type="range" name="artY" min="-60" max="60" step="1"></label>
                        <label>Tamaño del título <output id="out-titleSize"></output><input type="range" name="titleSize" min="50" max="180" step="1"></label>
                    </div>
                    <label>Mezcla de la ilustración<select name="blend" id="blend-select"></select></label>
                    <div class="exc-checks">
                        <label class="check"><input type="checkbox" name="showCategory"> Mostrar «Misión excepcional»</label>
                        <label class="check"><input type="checkbox" name="showReward"> Mostrar la recompensa</label>
                        <label class="check"><input type="checkbox" name="showSeal"> Mostrar el sello</label>
                    </div>
                </div>
                <div class="exc-own" id="exc-own" hidden>
                    <label>Imagen del cartel completo <span class="req">*</span>
                        <input type="file" name="own" accept="image/png,image/webp">
                        <small>PNG o WebP con fondo transparente, con todo el diseño (título, recompensa…). Se muestra tal cual: sin papel detrás, sin textos encima y con su proporción original.</small>
                    </label>
                    <p class="hunt-upload" id="own-upload" role="status" hidden></p>
                </div>
                <div class="edit-row">
                    <label>Solicitante<input name="requester" maxlength="160" placeholder="Ej.: Axe Rein"></label>
                    <label>Ubicación o destino<input name="destination" maxlength="200" placeholder="Ej.: Firehammer Hold, Forlorn Hills"></label>
                </div>
                <div class="edit-row edit-row-3">
                    <label>Participantes mín.<input name="minPlayers" type="number" min="1" max="30" inputmode="numeric"></label>
                    <label>Participantes máx.<input name="maxPlayers" type="number" min="1" max="30" inputmode="numeric"></label>
                    <label>Duración estimada<input name="duration" maxlength="80" placeholder="Ej.: 4-5 sesiones"></label>
                </div>
                <label>Requisitos especiales <small>(opcional)</small><textarea name="requirements" rows="2" maxlength="4000"></textarea></label>
                <label>Advertencias <small>(opcional)</small><textarea name="warnings" rows="2" maxlength="4000"></textarea></label>
                <fieldset>
                    <legend>Efectos especiales</legend>
                    <div class="seg" id="effect-choices"></div>
                    <div class="exc-fx-tune" id="fx-tune">
                        <label class="inline">Color <input type="color" name="effectColor"></label>
                        <div class="seg" id="level-choices">
                            <button type="button" data-level="1" aria-pressed="true">Discreto</button>
                            <button type="button" data-level="2" aria-pressed="false">Medio</button>
                            <button type="button" data-level="3" aria-pressed="false">Intenso</button>
                        </div>
                    </div>
                </fieldset>
                <label>Tamaño en el tablón <output id="out-scale"></output><input type="range" name="scale" min="60" max="200" step="5"><small>100 % = un 30 % más grande que un papel normal. También se cambia arrastrando la esquina del cartel en el tablón.</small></label>
            </div>
            <?php endif; ?>
            <div class="edit-row edit-looks normal-only">
                <fieldset><legend>Tamaño</legend><div class="seg" id="size-choices"></div></fieldset>
                <fieldset class="text-only"><legend>Letra</legend><div class="seg" id="font-choices"></div></fieldset>
                <fieldset class="text-only"><legend>Tinta</legend><div class="seg" id="ink-choices"></div></fieldset>
            </div>
            <p class="dlg-error" id="edit-error" role="alert" hidden></p>
            <div class="dlg-actions">
                <button type="button" class="tablon-btn" data-close>Cancelar</button>
                <button type="submit" class="tablon-btn tablon-btn-main" id="edit-submit">Clavar en el tablón</button>
            </div>
        </div>
        <div class="edit-preview">
            <p class="edit-preview-label">Así se verá</p>
            <div class="edit-preview-stage" id="edit-preview"></div>
        </div>
    </form>
    <button type="button" class="dlg-close" data-close aria-label="Cerrar">×</button>
</dialog>

<!-- Iniciar misión: armar el grupo -->
<dialog class="tablon-dialog dlg-wide" id="dlg-start" aria-labelledby="start-title">
    <div class="dlg-body dlg-start">
        <h2 id="start-title">Iniciar misión</h2>
        <p class="start-hint">Elige un jugador y arrastra sus personajes al papel de la misión (o tócalos).</p>
        <div class="start-players" id="start-players" role="tablist" aria-label="Jugadores"></div>
        <div class="start-main">
            <div class="start-chars" id="start-chars" aria-live="polite"></div>
            <div class="start-drop" id="start-drop">
                <p class="start-drop-title" id="start-drop-title"></p>
                <div class="start-party" id="start-party"></div>
                <p class="start-drop-empty" id="start-drop-empty">Suelta aquí a los personajes</p>
            </div>
        </div>
        <p class="dlg-error" id="start-error" role="alert" hidden></p>
        <div class="dlg-actions">
            <button type="button" class="tablon-btn" data-close>Cancelar</button>
            <button type="button" class="tablon-btn tablon-btn-main" id="start-submit">Iniciar misión</button>
        </div>
    </div>
    <button type="button" class="dlg-close" data-close aria-label="Cerrar">×</button>
</dialog>

<!-- Confirmar (eliminar, terminar, descolgar) -->
<dialog class="tablon-dialog dlg-small" id="dlg-ask" aria-labelledby="ask-title">
    <form class="dlg-body" id="ask-form">
        <h2 id="ask-title"></h2>
        <p id="ask-text"></p>
        <label id="ask-field" hidden><span id="ask-label"></span><textarea name="note" rows="3" maxlength="500"></textarea></label>
        <p class="dlg-error" id="ask-error" role="alert" hidden></p>
        <div class="dlg-actions">
            <button type="button" class="tablon-btn" data-close>Cancelar</button>
            <button type="submit" class="tablon-btn tablon-btn-main" id="ask-submit"></button>
        </div>
    </form>
</dialog>
<?php endif; ?>

<script id="tablon-data" type="application/json"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?></script>
<?php endif; ?>
</body>
</html>
