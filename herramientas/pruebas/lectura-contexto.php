<?php
declare(strict_types=1);

/**
 * Pruebas de la lectura por contexto de fichas (includes/ficha-contexto.php).
 * Sin base de datos: casillas inventadas con los usos reales que se vieron en las fichas del gremio.
 *   php herramientas/pruebas/lectura-contexto.php
 */

require dirname(__DIR__, 2) . '/includes/ficha-pdf.php';

$ok = 0;
$fail = 0;
function check(string $what, bool $cond): void
{
    global $ok, $fail;
    echo ($cond ? '  ✓ ' : '  ✗ ') . $what . "\n";
    $cond ? $ok++ : $fail++;
}
function tipos(array $bloques, string $campo): array
{
    return array_values(array_map(static fn($b) => $b['tipo'], array_filter($bloques, static fn($b) => $b['campo'] === $campo)));
}

$f = [
    'CharacterName' => 'Prueba', 'ClassLevel' => 'Clérigo 7', 'STRscore' => '12',
    // PG temporales usados para lo que da cada conjuro de vida temporal.
    'TempHP' => "Moneda Token: +16 (67)\nVida Falsa:         1d4+4",
    // Rasgos adicionales con objetos equipados y una nota.
    'Feat+Traits' => "Equipado:\n• Anillo de protección +1\n• Capa élfica\n• Botas de zancada\n\n----\nComprar rollos de contrahechizo.",
    // Página de trasfondo con conjuros.
    'Backstory' => "Nací en una familia de pescadores y mi madre me crió sola.\n\nNivel 1:\n____\nCurar heridas:\nTiempo de lanzamiento: 1 acción\nAlcance: Toque\nComponentes: V, S\nDuración: Instantáneo\n\nRecuperas 1d8 + tu modificador.",
    'Equipment' => "• Mochila\n• 50 pies de cuerda\n• 3 antorchas\n• Bolsa con mi dinero",
    'Allies' => "Cicatrices:\n\n- Garrazo en el pecho\n\n- Espadazo en el brazo",
    'Treasure' => "Salvación de conjuros: 16\nAtaque de conjuros: +8",
];

echo "Lectura por contexto\n";
$b = ficha_ctx_leer($f);
check('PG temporales «Nombre: valor» → PG temporales de conjuro', tipos($b, 'TempHP') === ['vida_temporal']);
$pares = ficha_ctx_pares($b[0]['texto']);
check('se separan nombre y valor (Vida Falsa → 1d4+4)', ($pares[1]['nombre'] ?? '') === 'Vida Falsa' && ($pares[1]['valor'] ?? '') === '1d4+4');
check('objetos bajo «Equipado:» en Rasgos adicionales → objeto equipado', in_array('equipado', tipos($b, 'Feat+Traits'), true));
check('la nota «Comprar…» no es un objeto', in_array('nota', tipos($b, 'Feat+Traits'), true));
check('el trasfondo trae historia y un conjuro', in_array('historia', tipos($b, 'Backstory'), true) && in_array('conjuro', tipos($b, 'Backstory'), true));
check('la descripción tras la tarjeta del conjuro sigue siendo del conjuro', count(array_filter($b, static fn($x) => $x['campo'] === 'Backstory' && $x['tipo'] === 'conjuro')) === 1);
check('cicatrices en Aliados → aspecto (también «Espadazo»)', tipos($b, 'Allies') === ['apariencia']);
check('CD y ataque de conjuros en Tesoro → bonificador, no objeto', tipos($b, 'Treasure') === ['bonificador']);

$p = ficha_interpret($f);
$names = array_column($p['items'], 'name');
check('inventario: anillo equipado leído en Rasgos adicionales', (bool)array_filter($p['items'], static fn($i) => str_starts_with($i['name'], 'Anillo de protección') && $i['equipped']));
check('inventario: nada de «Vida Falsa» ni «Salvación de conjuros»', !array_filter($names, static fn($n) => str_contains($n, 'Vida') || str_contains($n, 'Salvación')));
check('conjuros: «Curar heridas» en la lista', in_array('Curar heridas', $p['sheet']['conjuros']['lista'] ?? [], true));
check('biografía sin el texto del conjuro', str_contains($p['profile']['Biografia'], 'pescadores') && !str_contains($p['profile']['Biografia'], 'lanzamiento'));
check('PG temporales numéricos: la casilla de texto no se copia como número', !isset($p['sheet']['pgTemporales']));
$f2 = $f; $f2['TempHP'] = '12';
check('PG temporales «12» sigue siendo un número', (ficha_interpret($f2)['sheet']['pgTemporales'] ?? '') === '12');

echo "Memoria de correcciones\n";
$id = $b[0]['id'];
$forzado = ficha_ctx_leer($f, [], [$id => 'nota']);
$reglas = ficha_ctx_reglas($forzado);
check('la corrección a mano se guarda como regla', ($reglas['TempHP|moneda token'] ?? '') === 'nota');
$otra = $f; $otra['TempHP'] = "Moneda Token: +18 (70)\nVida Falsa: 1d4+5";   // siguiente nivel: cambian los números
$b2 = ficha_ctx_leer($otra, $reglas);
check('en la siguiente importación se aplica sola', tipos($b2, 'TempHP')[0] === 'nota' && $b2[0]['origen'] === 'recordado');
check('las reglas recordadas se conservan al volver a guardar', (ficha_ctx_reglas($b2, $reglas)['TempHP|moneda token'] ?? '') === 'nota');

echo "\nResultado: $ok correctas, $fail con fallo.\n";
exit($fail ? 1 : 0);
