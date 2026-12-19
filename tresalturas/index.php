<?php
declare(strict_types=1);

/*
 * Tres Alturas · ajedrez de tres planos de Waterdeep (juego propio del gremio).
 * Todo ocurre en el navegador: no escribe en la base de datos ni en archivos.
 * La partida en curso se guarda en el propio navegador (localStorage).
 */
require_once dirname(__DIR__) . '/includes/paths.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once __DIR__ . '/piezas.php';

header('Cache-Control: no-store');
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0b0806">
<title>Tres Alturas · Favor de Jack</title>
<?php favor_head('Tres Alturas · Favor de Jack', 'Ajedrez de tres planos sobre Waterdeep: Las Agujas, Las Calles y Bajomontaña.'); ?>
<link rel="stylesheet" href="<?= favor_h(favor_static('tresalturas/juego.css')) ?>">
</head>
<body class="ta-body">
<?php favor_site_bar(); ?>

<main class="ta">
    <header class="ta-cabecera">
        <div>
            <p class="ta-antetitulo">Juego de mesa del gremio</p>
            <h1>Tres Alturas</h1>
            <p class="ta-lema">Cielo, calles y subsuelo de Waterdeep. Captura al Gobernador rival.</p>
        </div>
        <nav class="ta-acciones" aria-label="Partida">
            <button type="button" class="favor-btn" id="taNueva">Nueva partida</button>
            <button type="button" class="favor-btn" id="taDeshacer">Deshacer</button>
            <a class="favor-btn" href="reglas.php">Reglas</a>
        </nav>
    </header>

    <section class="ta-estado" aria-live="polite">
        <span class="ta-turno" id="taTurno"></span>
        <span class="ta-aviso" id="taAviso"></span>
    </section>

    <nav class="ta-saltos" id="taSaltos" aria-label="Ir a un plano">
        <a href="#taPlano0" data-plano="0">Agujas <b></b></a>
        <a href="#taPlano1" data-plano="1">Calles <b></b></a>
        <a href="#taPlano2" data-plano="2">Bajomontaña <b></b></a>
    </nav>

    <div class="ta-mesa">
        <div class="ta-planos" id="taPlanos"></div>

        <aside class="ta-lateral">
            <section class="ta-ficha" id="taFicha" aria-live="polite">
                <h2>Pieza</h2>
                <p class="ta-ficha-vacia">Toca una pieza para ver adónde puede ir.</p>
            </section>
            <section class="ta-capturas">
                <h2>Capturas</h2>
                <div><span class="ta-cap-bando">Alba</span> <span id="taCap0" class="ta-cap-lista"></span></div>
                <div><span class="ta-cap-bando">Ocaso</span> <span id="taCap1" class="ta-cap-lista"></span></div>
            </section>
            <section class="ta-registro">
                <h2>Registro</h2>
                <ol id="taRegistro"></ol>
            </section>
        </aside>
    </div>
</main>

<dialog class="ta-dialogo" id="taDialogo">
    <form method="dialog" id="taFormNueva">
        <h2>Nueva partida</h2>
        <fieldset>
            <legend>Rival</legend>
            <label><input type="radio" name="modo" value="local" checked> Dos jugadores en este dispositivo</label>
            <label><input type="radio" name="modo" value="ia"> Contra la IA</label>
        </fieldset>
        <fieldset class="ta-solo-ia">
            <legend>Tú juegas con</legend>
            <label><input type="radio" name="lado" value="0" checked> Alba (oro, empieza)</label>
            <label><input type="radio" name="lado" value="1"> Ocaso (sombra)</label>
        </fieldset>
        <fieldset class="ta-solo-ia">
            <legend>Dificultad</legend>
            <label><input type="radio" name="nivel" value="1"> Aprendiz</label>
            <label><input type="radio" name="nivel" value="2" checked> Veterano</label>
            <label><input type="radio" name="nivel" value="3"> Maestro</label>
        </fieldset>
        <div class="ta-dialogo-botones">
            <button type="button" class="favor-btn" value="cancelar" id="taCancelar">Cancelar</button>
            <button type="submit" class="favor-btn ta-primario" value="ok">Empezar</button>
        </div>
    </form>
</dialog>

<script id="taPiezas" type="application/json"><?= json_encode(TA_PIEZAS, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="<?= favor_h(favor_static('tresalturas/motor.js')) ?>"></script>
<script src="<?= favor_h(favor_static('tresalturas/juego.js')) ?>"></script>
</body>
</html>
