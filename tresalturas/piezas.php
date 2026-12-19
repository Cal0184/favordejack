<?php
declare(strict_types=1);

/*
 * Tres Alturas · las piezas: dibujo (trazo SVG de 24×24) y reglas en pocas
 * palabras. Lo usan el tablero (index.php → juego.js) y la página de reglas.
 * La clave es la letra que usa el motor (motor.js, TIPOS[..].letra).
 * Las reglas de verdad están en motor.js: si cambias una, cambia la otra.
 */
const TA_PIEZAS = [
    'G' => [
        'nombre' => 'Gobernador',
        'cantidad' => 1,
        'inicio' => 'Las Calles',
        'icono' => 'M4 17h16l-1.6-9.5-4.2 4.2L12 5.5l-2.2 6.2-4.2-4.2z M5 20.5h14',
        'regla' => 'Avanza 1 casilla en cualquier dirección. También puede subir o bajar al plano de al lado, a la misma casilla. Si lo capturan, su bando pierde.',
    ],
    'C' => [
        'nombre' => 'Capitán',
        'cantidad' => 2,
        'inicio' => 'Las Calles',
        'icono' => 'M12 3l7 3v5.5c0 4.8-3 7.8-7 9.5-4-1.7-7-4.7-7-9.5V6z M8 10.5l4 3 4-3',
        'regla' => 'Se desliza hasta 3 casillas en línea recta o en diagonal, sin saltar. No cambia de plano.',
    ],
    'R' => [
        'nombre' => 'Arcanista',
        'cantidad' => 2,
        'inicio' => 'Las Calles',
        'icono' => 'M12 3l2.4 5.3 5.8.6-4.3 3.9 1.2 5.7L12 15.6l-5.1 2.9 1.2-5.7-4.3-3.9 5.8-.6z',
        'regla' => 'Se desliza en diagonal todo lo que quiera dentro de su plano. Paso arcano: se traslada a la misma casilla de cualquier otro plano si está vacía (así no captura).',
    ],
    'B' => [
        'nombre' => 'Ballestero',
        'cantidad' => 2,
        'inicio' => 'Las Calles',
        'icono' => 'M4 9c4.5-4 11.5-4 16 0 M4 9l8 3.5L20 9 M12 4v16 M9.5 17.5 12 20l2.5-2.5',
        'regla' => 'Camina 1 casilla en cualquier dirección, pero nunca captura caminando. Dispara sin moverse: elimina a un rival a 2 casillas en línea recta o diagonal (con la casilla del medio vacía), o al rival que esté justo encima o justo debajo de él.',
    ],
    'U' => [
        'nombre' => 'Guardia',
        'cantidad' => 7,
        'inicio' => 'Las Calles',
        'icono' => 'M12 2.5l3 5.5H9z M12 8v13.5 M8.5 14h7',
        'regla' => 'Avanza 1 casilla hacia el bando rival y captura 1 casilla en diagonal hacia adelante. Si llega a la última fila, asciende a Capitán. No cambia de plano.',
    ],
    'H' => [
        'nombre' => 'Halcón',
        'cantidad' => 3,
        'inicio' => 'Las Agujas',
        'icono' => 'M2.5 8.5c4 0 7 2.2 9.5 6 2.5-3.8 5.5-6 9.5-6-2.6 2.8-4.6 6.2-5.6 10.5H8.1C7.1 14.7 5.1 11.3 2.5 8.5z',
        'regla' => 'En Las Agujas vuela 1 o 2 casillas en cualquier dirección. Picado: captura a un rival de Las Calles que esté justo debajo o en cruz alrededor de esa casilla, y se queda abajo. En Las Calles anda 1 casilla y puede volver a subir a la casilla de encima si está libre.',
    ],
    'E' => [
        'nombre' => 'Aeronave',
        'cantidad' => 2,
        'inicio' => 'Las Agujas',
        'icono' => 'M3.5 9c0-3 3.8-5 8.5-5s8.5 2 8.5 5-3.8 5-8.5 5-8.5-2-8.5-5z M8 14l1 4h6l1-4 M9 18h6 M3.5 9h17',
        'regla' => 'En Las Agujas se desliza hasta 3 casillas en línea recta (no en diagonal). Desembarca bajando a Las Calles, a la misma casilla, si está vacía. En Las Calles se desliza hasta 2 casillas en línea recta y puede volver a subir.',
    ],
    'M' => [
        'nombre' => 'Minero',
        'cantidad' => 4,
        'inicio' => 'Bajomontaña',
        'icono' => 'M3 9.5c5-5.2 13-5.2 18 0 M12.5 5.3 8.5 21',
        'regla' => 'Avanza 1 casilla en línea recta y captura 1 casilla en diagonal, en cualquier sentido. Abre túneles: sube a Las Calles o baja a Bajomontaña, a la misma casilla, moviendo o capturando.',
    ],
    'K' => [
        'nombre' => 'Acechador',
        'cantidad' => 2,
        'inicio' => 'Bajomontaña',
        'icono' => 'M2 12c3-4.8 6.6-7 10-7s7 2.2 10 7c-3 4.8-6.6 7-10 7s-7-2.2-10-7z M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
        'regla' => 'Salta exactamente 2 casillas en línea recta o en diagonal, por encima de lo que haya. Emboscada: desde Bajomontaña sale a Las Calles en una de las 4 casillas en cruz junto a la de arriba (puede capturar). Desde Las Calles vuelve a bajar a la casilla de abajo si está vacía.',
    ],
];

function ta_icono(string $letra, string $clase = 'ta-icono'): string
{
    $d = TA_PIEZAS[$letra]['icono'] ?? '';
    return '<svg class="' . htmlspecialchars($clase, ENT_QUOTES, 'UTF-8') . '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' . $d . '"/></svg>';
}
