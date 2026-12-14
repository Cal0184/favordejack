<?php
declare(strict_types=1);

/*
 * «Las notas de Biscochos»: página oculta (no está en el menú; se llega por un
 * enlace discreto al pie de la portada). Biscochos deja aquí sus comentarios y
 * observaciones sobre los personajes de los jugadores. Escriben el DM y los
 * escribas de Biscochos (BISCOCHOS_ESCRIBAS en includes/biscochos.php).
 */

header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/biscochos.php';

favor_session_start();
$user = favor_current_user();
$isAdmin = biscochos_es_escriba($user); // admin o escriba: ve todo y escribe
$csrf = $isAdmin ? favor_csrf() : '';
favor_session_close();

$tipos = [];
foreach (BISCOCHOS_TIPOS as $k => [$nombre, $icono]) $tipos[] = ['id' => $k, 'nombre' => $nombre, 'icono' => $icono];
$visibilidades = [];
foreach (BISCOCHOS_VISIBILIDADES as $k => $nombre) $visibilidades[] = ['id' => $k, 'nombre' => $nombre];

$boot = [
    'admin' => $isAdmin,
    'csrf' => $csrf,
    'api' => favor_url('biscochos/api.php'),
    'tipos' => $tipos,
    'visibilidades' => $visibilidades,
    'tituloMax' => BISCOCHOS_TITULO_MAX,
    'textoMax' => BISCOCHOS_TEXTO_MAX,
];
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#120c08">
<title>Las notas de Biscochos · Favor de Jack</title>
<?php favor_head('Las notas de Biscochos · Favor de Jack', 'Comentarios y observaciones de Biscochos sobre los aventureros del gremio.'); ?>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Cinzel+Decorative:wght@700&family=IM+Fell+English:ital@0;1&display=swap">
<link rel="stylesheet" href="<?= favor_h(favor_static('biscochos/biscochos.css')) ?>">
<?php if ($user): ?><script src="<?= favor_h(favor_static('biscochos/biscochos.js')) ?>" defer></script><?php endif; ?>
</head>
<body class="bis-page<?= $isAdmin ? ' is-admin' : '' ?>">
<?php favor_site_bar(); ?>

<main class="bis-shell">
    <header class="bis-head">
        <p class="bis-kicker">Cuaderno privado</p>
        <h1>Las notas de Biscochos</h1>
        <p class="bis-sub">Comentarios y observaciones sobre los aventureros del gremio</p>
    </header>

    <?php if (!$user): ?>
        <section class="bis-guest">
            <p>Este cuaderno se cierra solo ante desconocidos.</p>
            <a class="bis-btn bis-btn-main" href="<?= favor_h(favor_url('login.php?next=' . rawurlencode((string)($_SERVER['REQUEST_URI'] ?? '')))) ?>">Entrar</a>
        </section>
    <?php else: ?>
        <div class="bis-book" id="bis-book">
            <aside class="bis-page-left" aria-label="Índice de personajes">
                <div class="bis-index-head">
                    <h2>Índice</h2>
                    <?php if ($isAdmin): ?><button type="button" class="bis-btn bis-btn-main" id="bis-nueva">＋ Nueva nota</button><?php endif; ?>
                </div>
                <label class="bis-search">
                    <span class="sr-only">Buscar personaje</span>
                    <input type="search" id="bis-buscar" placeholder="Buscar personaje…" autocomplete="off">
                </label>
                <ul class="bis-index" id="bis-index" role="list"></ul>
            </aside>
            <section class="bis-page-right" aria-live="polite">
                <div class="bis-sheet" id="bis-sheet">
                    <p class="bis-loading">Abriendo el cuaderno…</p>
                </div>
            </section>
        </div>
        <p class="bis-toast" id="bis-toast" role="status" aria-live="polite" hidden></p>
    <?php endif; ?>
</main>

<?php if ($isAdmin): ?>
<dialog class="bis-dialog" id="bis-dlg" aria-labelledby="bis-dlg-title">
    <form method="dialog" class="bis-form" id="bis-form">
        <h2 id="bis-dlg-title">Nueva nota</h2>
        <label>Personaje
            <select id="f-personaje" required></select>
        </label>
        <div class="bis-form-row">
            <label>Tipo
                <select id="f-tipo"></select>
            </label>
            <label>Quién la puede leer
                <select id="f-vis"></select>
            </label>
        </div>
        <label>Título <small>(opcional)</small>
            <input type="text" id="f-titulo" maxlength="<?= BISCOCHOS_TITULO_MAX ?>" autocomplete="off">
        </label>
        <label>Lo que Biscochos escribe
            <textarea id="f-texto" rows="8" maxlength="<?= BISCOCHOS_TEXTO_MAX ?>" required></textarea>
        </label>
        <p class="bis-form-error" id="f-error" role="alert" hidden></p>
        <div class="bis-form-actions">
            <button type="button" class="bis-btn" id="f-cancelar">Cancelar</button>
            <button type="submit" class="bis-btn bis-btn-main" id="f-guardar">Guardar nota</button>
        </div>
    </form>
</dialog>
<?php endif; ?>

<?php if ($user): ?>
<script>window.BISCOCHOS = <?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
<?php endif; ?>
</body>
</html>
