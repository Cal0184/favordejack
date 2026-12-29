<?php
declare(strict_types=1);

/*
 * Pruebas de la página del Archivo de Tiradas (tiradas/) y de su matemática.
 *
 *   php herramientas/pruebas/archivo-tiradas-pagina.php                       # solo matemática
 *   php herramientas/pruebas/archivo-tiradas-pagina.php http://127.0.0.1:8080 # + API con sesión
 *
 * La parte de API necesita la base LOCAL bonfyr_pruebas con la migración 012:
 * mete unas pocas generaciones con Fuente = 'prueba-pagina' y las borra al final.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__, 2));
require_once 'includes/tiradas-mate.php';

$fallos = 0;
function ok(bool $c, string $m): void { global $fallos; echo ($c ? '  ✓ ' : '  ✗ ') . $m . "\n"; if (!$c) $fallos++; }
function cerca(float $a, float $b, float $tol = 1e-9): bool { return abs($a - $b) <= $tol; }

echo "Matemática exacta\n";
$clasico = favor_mate_generacion(favor_mate_metodo('4d6-menor'));
ok(cerca($clasico['mediaValor'], 15869 / 1296), '4d6 sin el menor: media por atributo = 15869/1296 = 12,2446');
ok(cerca($clasico['mediaTotal'], 6 * 15869 / 1296, 1e-7), '4d6 sin el menor: media por generación = 73,4676');
ok(round($clasico['mediaTotal'], 4) === 73.4676 && round($clasico['mediaValor'], 4) === 12.2446, 'coincide con la referencia del encargo (12,2446 y 73,4676)');
$pv = favor_mate_valor(favor_mate_metodo('4d6-menor'));
ok(cerca($pv[18], 21 / 1296) && cerca($pv[3], 1 / 1296), 'P(18) = 21/1296 y P(3) = 1/1296');
foreach (['4d6-menor', '4d6-menor-min8', '4d6-menor-min8-reroll', '3d6'] as $c) {
    $g = favor_mate_generacion(favor_mate_metodo($c));
    ok(cerca(array_sum($g['total']), 1.0, 1e-9) && cerca(array_sum($g['valorFinal']), 1.0, 1e-9) && cerca(array_sum($g['mods']), 1.0, 1e-9), "$c: las distribuciones suman 1");
}
// Sin reroll, el total debe ser la convolución de 6 valores (camino independiente).
$conv = [0 => 1.0];
for ($i = 0; $i < 6; $i++) {
    $n = [];
    foreach ($conv as $a => $p) foreach ($pv as $v => $q) $n[$a + $v] = ($n[$a + $v] ?? 0) + $p * $q;
    $conv = $n;
}
$maxDif = 0.0;
foreach ($conv as $t => $p) $maxDif = max($maxDif, abs($p - ($clasico['total'][$t] ?? 0)));
ok($maxDif < 1e-12, 'total sin reroll = convolución de seis valores (diferencia máx. ' . sprintf('%.1e', $maxDif) . ')');
$min8 = favor_mate_generacion(favor_mate_metodo('4d6-menor-min8'));
ok(cerca($min8['valor'][8], array_sum(array_filter($pv, static fn($k) => $k <= 8, ARRAY_FILTER_USE_KEY))), 'mínimo 8: todo lo que da 3–8 cuenta como 8');
ok(min(array_keys($min8['total'])) === 48, 'mínimo 8: la peor generación posible suma 48');
// Con reroll: comprobación por simulación (mejor decisión = cambiar el menor si el reroll es mayor).
$casa = favor_mate_generacion(favor_mate_metodo('4d6-menor-min8-reroll'));
mt_srand(12345);
$suma = 0; $n = 60000; $cambios = 0;
$tirar = static function (): int { $d = [mt_rand(1, 6), mt_rand(1, 6), mt_rand(1, 6), mt_rand(1, 6)]; sort($d); return max(8, $d[1] + $d[2] + $d[3]); };
for ($i = 0; $i < $n; $i++) {
    $v = [$tirar(), $tirar(), $tirar(), $tirar(), $tirar(), $tirar()];
    $r = $tirar();
    $m = min($v);
    if ($r > $m) { $suma += array_sum($v) - $m + $r; $cambios++; } else $suma += array_sum($v);
}
$mediaSim = $suma / $n;
$error = 4 * $casa['desvTotal'] / sqrt($n);
ok(abs($mediaSim - $casa['mediaTotal']) < $error, sprintf('tirada diaria: media exacta %.4f ≈ simulada %.3f (±%.3f)', $casa['mediaTotal'], $mediaSim, $error));
ok(abs($cambios / $n - $casa['probCambio']) < 0.01, sprintf('tirada diaria: P(el reroll mejora) exacta %.4f ≈ simulada %.4f', $casa['probCambio'], $cambios / $n));
ok($casa['mediaTotal'] > $min8['mediaTotal'] && $min8['mediaTotal'] > $clasico['mediaTotal'], 'el reroll y el mínimo 8 suben la media (clásico < mínimo 8 < diaria)');
$caras = favor_mate_caras(favor_mate_metodo('4d6-menor'));
ok(cerca(array_sum($caras['descartados']), 1.0) && cerca(array_sum($caras['usados']), 1.0) && cerca($caras['descartados'][1], 671 / 1296), 'caras: descartado = el menor de 4 (P(1) = 671/1296)');
ok(favor_mate_mod(8) === -1 && favor_mate_mod(9) === -1 && favor_mate_mod(10) === 0 && favor_mate_mod(18) === 4 && favor_mate_mod(3) === -4, 'modificadores 5e (8→−1, 10→0, 18→+4, 3→−4)');
ok(cerca(favor_mate_percentil([1 => .5, 2 => .5], 2), 75.0), 'percentil a mitad de empate');
ok(favor_mate_metodo_codigo('diaria') === '4d6-menor-min8-reroll' && favor_mate_metodo('desconocido') === null, 'alias y métodos desconocidos');

$base = $argv[1] ?? '';
if ($base === '') { echo $fallos ? "\n$fallos fallos.\n" : "\nTodo bien.\n"; exit($fallos ? 1 : 0); }

echo "\nAPI del Archivo de Tiradas\n";
require_once 'includes/tiradas-archivo.php';
$db = favor_db();
if ((string)$db->query('SELECT DATABASE()')->fetch_row()[0] !== 'bonfyr_pruebas') { fwrite(STDERR, "Solo corre contra la base local bonfyr_pruebas.\n"); exit(2); }
if (!favor_archivo_lista($db)) { fwrite(STDERR, "Falta la migración 012 en la base de pruebas.\n"); exit(2); }
$jugJ = (string)$db->query("SELECT Jugador FROM Usuario WHERE Username='jugadora'")->fetch_row()[0];
$dmJ = (string)$db->query("SELECT Jugador FROM Usuario WHERE Username='dm'")->fetch_row()[0];
$db->query("DELETE FROM TiradaEstadistica WHERE Fuente = 'prueba-pagina'");
$antes = (int)$db->query("SELECT COUNT(*) FROM TiradaEstadistica WHERE JugadorID = '" . $db->real_escape_string($jugJ) . "' AND Vinculo <> 'revisar'")->fetch_row()[0];

$ins = $db->prepare("INSERT INTO TiradaEstadistica (Fuente, OrigenID, JugadorID, Metodo, Estado, Vinculo, LanzadaEn, DiaChile, Dados, Reroll, Cambiado, V1, V2, V3, V4, V5, V6, Total, SumaMods) VALUES ('prueba-pagina', ?, ?, '4d6-menor-min8-reroll', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
$poner = static function (string $origen, string $jug, string $estado, string $vinculo, string $cuando, array $v, ?int $cambiado = null) use ($ins): void {
    $dados = json_encode(array_map(static fn($x) => ['dados' => [6, 5, 3, 1], 'descartado' => 3, 'suma' => 14, 'valor' => $x, 'subido' => false], $v));
    $reroll = json_encode(['dados' => [4, 4, 4, 1], 'descartado' => 3, 'suma' => 12, 'valor' => 12, 'subido' => false]);
    $dia = substr($cuando, 0, 10);
    $total = array_sum($v);
    $mods = array_sum(array_map('favor_mate_mod', $v));
    [$a, $b, $c, $d, $e, $f] = $v;
    $ins->bind_param('ssssssssiiiiiiiii', $origen, $jug, $estado, $vinculo, $cuando, $dia, $dados, $reroll, $cambiado, $a, $b, $c, $d, $e, $f, $total, $mods);
    $ins->execute();
};
// jugadora: dos generaciones idénticas (deben seguir siendo dos), una pendiente y una «revisar» que nunca debe salir.
$poner('p1', $jugJ, 'completa', 'auto', '2026-01-02 13:00:00', [18, 17, 16, 15, 14, 13]);
$poner('p2', $jugJ, 'completa', 'auto', '2026-01-03 13:00:00', [18, 17, 16, 15, 14, 13]);
$poner('p3', $jugJ, 'pendiente', 'auto', '2026-01-04 13:00:00', [8, 9, 10, 11, 12, 13]);
$poner('p4', $jugJ, 'completa', 'revisar', '2026-01-05 13:00:00', [3, 3, 3, 3, 3, 3]);
$poner('p5', $dmJ, 'completa', 'auto', '2026-01-02 14:00:00', [10, 10, 10, 10, 10, 10]);

final class Cliente
{
    private string $jar;
    public function __construct(private string $base) { $this->jar = tempnam(sys_get_temp_dir(), 'tiradas'); }
    public function __destruct() { @unlink($this->jar); }
    public function pedir(string $ruta, ?array $post = null): array
    {
        $ch = curl_init(rtrim($this->base, '/') . '/' . ltrim($ruta, '/'));
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $this->jar, CURLOPT_COOKIEFILE => $this->jar, CURLOPT_TIMEOUT => 30]);
        if ($post !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post)); }
        $b = (string)curl_exec($ch);
        $c = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        return [$c, $b];
    }
    public function json(string $ruta): array { [$c, $b] = $this->pedir($ruta); $j = json_decode($b, true); return [$c, is_array($j) ? $j : []]; }
    public function entrar(string $u): bool
    {
        [, $html] = $this->pedir('login.php');
        if (!preg_match('/name="csrf" value="([^"]+)"/', $html, $m)) return false;
        [$c] = $this->pedir('login.php', ['csrf' => html_entity_decode($m[1]), 'username' => $u, 'password' => getenv('BONFYR_CLAVE_PRUEBA') ?: 'prueba-local-123', 'next' => '/']);
        return $c === 302 || $c === 303;
    }
}

try {
    $anon = new Cliente($base);
    [$c] = $anon->json('tiradas/api.php?accion=inicio');
    ok($c === 401, 'sin sesión: la API responde 401');
    [$c, $html] = $anon->pedir('tiradas/');
    ok($c === 200 && str_contains($html, 'Entra con tu cuenta') && !preg_match('/(Fatal error|Warning:|Notice:)/', $html), 'sin sesión: la página invita a entrar');

    $j = new Cliente($base);
    ok($j->entrar('jugadora'), 'entra la jugadora de prueba');
    [$c, $html] = $j->pedir('tiradas/');
    ok($c === 200 && str_contains($html, 'ta-pestanas') && !preg_match('/(Fatal error|Warning:|Notice:)/', $html), 'página con sesión sin errores de PHP');
    [$c, $ini] = $j->json('tiradas/api.php?accion=inicio');
    ok($c === 200 && ($ini['ok'] ?? false) && $ini['lista'] === true && $ini['propio'] === true, 'inicio: archivo propio y tabla lista');
    ok(($ini['resumen']['registros'] ?? -1) === $antes + 3, 'inicio: la fila «revisar» no cuenta (' . ($ini['resumen']['registros'] ?? '?') . ')');
    ok(isset($ini['mate']['4d6-menor-min8-reroll']['total']) && round($ini['mate']['4d6-menor']['mediaTotal'], 4) === 73.4676, 'inicio: trae la matemática exacta de los métodos');
    ok(($ini['jugadores'] ?? null) === [], 'inicio: un jugador no recibe la lista de jugadores');
    [$c] = $j->json('tiradas/api.php?accion=inicio&jugador=' . rawurlencode($dmJ));
    ok($c === 403, 'un jugador no puede abrir el archivo de otro (403)');
    [$c, $s] = $j->json('tiradas/api.php?accion=serie');
    $mias = array_values(array_filter($s['registros'] ?? [], static fn($r) => $r['fuente'] === 'prueba-pagina'));
    ok(count($mias) === 3, 'serie: 3 generaciones propias de prueba (sin la de «revisar» ni la del DM)');
    ok(count(array_filter($mias, static fn($r) => $r['v'] === [18, 17, 16, 15, 14, 13])) === 2, 'serie: las dos tiradas idénticas siguen siendo dos registros');
    ok(isset($mias[0]['d'][0][0]) && $mias[0]['d'][0][0] === [6, 5, 3, 1] && $mias[0]['d'][0][1] === 3, 'serie: lleva los dados y el descartado');
    ok(!array_key_exists('original', $mias[0]) && !str_contains(json_encode($s), 'Original'), 'serie: no expone el registro original');
    [$c, $h] = $j->json('tiradas/api.php?accion=historial&estado=todas&desde=2026-01-01&hasta=2026-01-31');
    ok(($h['total'] ?? 0) === 3 && count($h['registros']) === 3, 'historial: filtro de fechas + todas = 3');
    [$c, $h] = $j->json('tiradas/api.php?accion=historial&estado=pendiente&desde=2026-01-01&hasta=2026-01-31');
    ok(($h['total'] ?? 0) === 1 && $h['registros'][0]['estado'] === 'pendiente', 'historial: filtro de estado');
    [$c, $h] = $j->json('tiradas/api.php?accion=historial&totalMin=93&totalMax=93&desde=2026-01-01&hasta=2026-01-31');
    ok(($h['total'] ?? 0) === 2, 'historial: rango de total');
    [$c, $h] = $j->json('tiradas/api.php?accion=historial&seleccion=peores&estado=todas');
    ok(count($h['registros'] ?? []) <= 10 && ($h['total'] ?? 99) <= 10, 'historial: «las 10 peores» no pasa de 10');
    [$c, $h] = $j->json('tiradas/api.php?accion=historial&pagina=999');
    ok(($h['pagina'] ?? 0) === ($h['paginas'] ?? -1), 'historial: una página de más se ajusta a la última');
    [$c, $g] = $j->json('tiradas/api.php?accion=gremio&metodo=4d6-menor-min8-reroll');
    $sinNombres = !preg_match('/"(nombre|JugadorID|id)"/', json_encode($g['jugadores'] ?? []));
    ok(($g['ok'] ?? false) && $g['yo'] !== null && $g['nJugadores'] >= 2 && $sinNombres, 'gremio: comparativa anónima (sin nombres ni IDs)');
    [$c] = $j->json('tiradas/api.php?accion=gremio&metodo=' . rawurlencode("x' OR 1=1"));
    ok($c === 400, 'gremio: método raro rechazado');

    $dm = new Cliente($base);
    ok($dm->entrar('dm'), 'entra el DM de prueba');
    [$c, $o] = $dm->json('tiradas/api.php?accion=inicio&jugador=' . rawurlencode($jugJ));
    ok($c === 200 && ($o['jugador']['id'] ?? '') === $jugJ && $o['propio'] === false && count($o['jugadores']) >= 1, 'el DM abre el archivo de la jugadora y ve la lista');
    [$c] = $dm->json('tiradas/api.php?accion=inicio&jugador=' . rawurlencode('<b>'));
    ok($c === 403, 'el DM: ID de jugador inválido rechazado');
} finally {
    $db->query("DELETE FROM TiradaEstadistica WHERE Fuente = 'prueba-pagina'");
}
echo $fallos ? "\n$fallos fallos.\n" : "\nTodo bien.\n";
exit($fallos ? 1 : 0);
