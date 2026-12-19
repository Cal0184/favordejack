<?php
declare(strict_types=1);

/* Tres Alturas · reglas del juego (página estática). */
require_once dirname(__DIR__) . '/includes/paths.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once __DIR__ . '/piezas.php';

$GLOBALS['favor_back'] = ['tresalturas/', 'al tablero'];
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0b0806">
<title>Reglas de Tres Alturas · Favor de Jack</title>
<?php favor_head('Reglas de Tres Alturas · Favor de Jack', 'Cómo se juega Tres Alturas, el ajedrez de tres planos de Waterdeep.'); ?>
<link rel="stylesheet" href="<?= favor_h(favor_static('tresalturas/juego.css')) ?>">
</head>
<body class="ta-body">
<?php favor_site_bar(); ?>

<main class="ta ta-reglas">
    <header class="ta-cabecera">
        <div>
            <p class="ta-antetitulo">Reglas</p>
            <h1>Tres Alturas</h1>
            <p class="ta-lema">El juego de mesa que se apuesta en las tabernas de Waterdeep, año 1495 DR.</p>
        </div>
        <nav class="ta-acciones"><a class="favor-btn" href="./">Ir al tablero</a></nav>
    </header>

    <section>
        <h2>El objetivo</h2>
        <p>Dos casas se disputan la ciudad: el <b>Alba</b> (fichas de oro, empieza) y el <b>Ocaso</b> (fichas de sombra). Se juega por turnos, una pieza por turno. <b>Gana quien captura al Gobernador rival.</b> No existe el jaque: si dejas a tu Gobernador amenazado, el rival puede llevárselo. El juego te avisa cuando está en peligro.</p>
    </section>

    <section>
        <h2>Los tres planos</h2>
        <p>Hay tres tableros de 7×7 apilados uno sobre otro. Las casillas se llaman igual en los tres (columnas a–g, filas 1–7), así que «la misma casilla» de otro plano es la que está justo encima o justo debajo.</p>
        <div class="ta-planos-reglas">
            <div class="ta-r-agujas"><b>Las Agujas</b><br>El cielo sobre los tejados. Aquí empiezan Halcones y Aeronaves.</div>
            <div class="ta-r-calles"><b>Las Calles</b><br>La ciudad. Aquí está el Gobernador y casi todo el ejército.</div>
            <div class="ta-r-bajo"><b>Bajomontaña</b><br>Túneles y cavernas bajo la ciudad. Aquí acechan Mineros y Acechadores.</div>
        </div>
        <p>Solo se pasa de un plano al de al lado (Agujas ↔ Calles ↔ Bajomontaña), salvo el Arcanista, que puede saltar a cualquiera.</p>
    </section>

    <section>
        <h2>Las piezas</h2>
        <ul class="ta-tabla-piezas">
            <?php foreach (TA_PIEZAS as $letra => $p): ?>
            <li>
                <span class="ta-pieza ta-alba<?= $letra === 'G' ? ' ta-gob' : '' ?>"><?= ta_icono($letra, '') ?></span>
                <div>
                    <h3><?= favor_h($p['nombre']) ?></h3>
                    <small><?= (int)$p['cantidad'] ?> por bando · empieza en <?= favor_h($p['inicio']) ?></small>
                    <p><?= favor_h($p['regla']) ?></p>
                </div>
            </li>
            <?php endforeach; ?>
        </ul>
    </section>

    <section>
        <h2>Reglas generales</h2>
        <ul>
            <li>Ninguna pieza atraviesa a otra al deslizarse, salvo el Acechador, que salta.</li>
            <li>Se captura moviéndose a la casilla del rival. La única excepción es el Ballestero, que dispara sin moverse.</li>
            <li>Si un bando no tiene ninguna jugada posible, pierde.</li>
            <li>Tablas: 60 turnos seguidos sin capturas ni avances de Guardia.</li>
        </ul>
    </section>

    <section>
        <h2>Cómo se juega en la web</h2>
        <ol>
            <li>Toca una de tus piezas: se marcan sus jugadas. Punto verde = mover; anillo rojo = capturar; mira roja giratoria = disparo del Ballestero.</li>
            <li>Toca una casilla marcada para jugar. En el móvil, los botones de arriba (Agujas, Calles, Bajomontaña) dicen cuántas jugadas tiene la pieza en cada plano y te llevan a él.</li>
            <li>«Deshacer» vuelve atrás una jugada (contra la IA, también la suya). «Nueva partida» te deja elegir dos jugadores en el mismo dispositivo o jugar contra la IA (Aprendiz, Veterano o Maestro).</li>
            <li>La partida se guarda sola en este navegador: puedes cerrar la página y seguir después.</li>
        </ol>
    </section>
</main>
</body>
</html>
