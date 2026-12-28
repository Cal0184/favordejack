<?php
declare(strict_types=1);

/*
 * Pruebas de aceptación de El Bazar de Scrachy (SOLO en el entorno LOCAL).
 *
 *   php herramientas/pruebas/bazar.php http://127.0.0.1:8080
 *
 * Necesita el entorno de herramientas/entorno-local.sh (base «bonfyr_pruebas»,
 * cuentas jugadora/dm). Cambia saldos de los personajes de prueba, compra de
 * verdad y, para simular que el Inventario falla, pone un instante un
 * disparador de prueba en InventarioItem que luego quita. Por eso se niega a
 * correr si la base no es «bonfyr_pruebas». Nunca contra bonfyr.cl.
 */

if (PHP_SAPI !== 'cli') exit("Solo desde la terminal.\n");
$base = rtrim((string)($argv[1] ?? 'http://127.0.0.1:8080'), '/');
$clave = getenv('BONFYR_CLAVE_PRUEBAS') ?: 'prueba-local-123';
$raiz = dirname(__DIR__, 2);
require_once $raiz . '/includes/auth.php';

$db = favor_db();
$nombreBase = (string)($db->query('SELECT DATABASE()')->fetch_row()[0] ?? '');
if ($nombreBase !== 'bonfyr_pruebas') exit("Esta prueba cambia saldos: solo corre contra la base local «bonfyr_pruebas» (ahora: «{$nombreBase}»).\n");

$pasadas = 0;
$fallos = 0;
function prueba(string $nombre, bool $ok, string $detalle = ''): void
{
    global $pasadas, $fallos;
    if ($ok) { $pasadas++; echo "  ✓ $nombre\n"; return; }
    $fallos++;
    echo "  ✗ $nombre" . ($detalle !== '' ? " — $detalle" : '') . "\n";
}

final class Cliente
{
    private string $jar;
    public string $csrf = '';
    public function __construct(private string $base) { $this->jar = (string)tempnam(sys_get_temp_dir(), 'bazar'); }
    public function __destruct() { @unlink($this->jar); }
    public function curl(string $ruta, ?string $cuerpo = null, array $cab = [], bool $form = false): CurlHandle
    {
        $ch = curl_init($this->base . '/' . ltrim($ruta, '/'));
        $cab = $form ? $cab : array_merge(['Content-Type: application/json'], $cab);
        if ($this->csrf !== '') $cab[] = 'X-CSRF-Token: ' . $this->csrf;
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $this->jar, CURLOPT_COOKIEFILE => $this->jar, CURLOPT_TIMEOUT => 30, CURLOPT_HTTPHEADER => $cab]);
        if ($cuerpo !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, $cuerpo); }
        return $ch;
    }
    /** @return array{0:int,1:array} */
    public function pedir(string $ruta, ?array $json = null, array $cab = []): array
    {
        $ch = $this->curl($ruta, $json === null ? null : (string)json_encode($json), $cab);
        $b = (string)curl_exec($ch);
        $c = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        return [$c, (array)json_decode($b, true)];
    }
    public function entrar(string $usuario, string $clave): bool
    {
        $ch = $this->curl('login.php', null, [], true);
        $html = (string)curl_exec($ch);
        if (!preg_match('/name="csrf" value="([^"]+)"/', $html, $m)) return false;
        $ch = $this->curl('login.php', http_build_query(['csrf' => html_entity_decode($m[1]), 'username' => $usuario, 'password' => $clave, 'next' => '/']), [], true);
        curl_exec($ch);
        $ok = in_array((int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE), [302, 303], true);
        $ch = $this->curl('tiendas/bazar/', null, [], true);
        $html = (string)curl_exec($ch);
        if (preg_match('/<script id="favorCompra" type="application\/json">(.*?)<\/script>/s', $html, $m)) $this->csrf = (string)(json_decode($m[1], true)['csrf'] ?? '');
        return $ok && $this->csrf !== '';
    }
}

$brisa = 'char-j901-brisa';
$cardo = 'char-j901-cardo';
$borin = 'char-j902-borin';
function poner_saldo(string $id, int $po, int $pl = 0, int $pc = 0): void
{
    global $db;
    $st = $db->prepare('UPDATE Personaje SET Platino = 0, Oro = ?, Plata = ?, Cobre = ? WHERE ID = ?');
    $st->bind_param('iiis', $po, $pl, $pc, $id);
    $st->execute();
}
function saldo(string $id): int
{
    global $db;
    $st = $db->prepare('SELECT Platino * 1000 + Oro * 100 + Plata * 10 + Cobre FROM Personaje WHERE ID = ?');
    $st->bind_param('s', $id);
    $st->execute();
    return (int)($st->get_result()->fetch_row()[0] ?? -1);
}
function filas(string $id, string $nombre): array
{
    global $db;
    $st = $db->prepare('SELECT COUNT(*), COALESCE(SUM(Cantidad), 0) FROM InventarioItem WHERE PersonajeID = ? AND Nombre = ?');
    $st->bind_param('ss', $id, $nombre);
    $st->execute();
    $r = $st->get_result()->fetch_row();
    return [(int)$r[0], (int)$r[1]];
}
function movimientos(string $id): int
{
    global $db;
    $st = $db->prepare('SELECT COUNT(*) FROM Movimiento WHERE Personaje = ?');
    $st->bind_param('s', $id);
    $st->execute();
    return (int)$st->get_result()->fetch_row()[0];
}
function pedido(string $personaje, array $items, int $esperado, ?string $token = null): array
{
    return ['character' => $personaje, 'items' => array_map(static fn($k, $v) => ['item' => $k, 'qty' => $v], array_keys($items), $items), 'token' => $token ?? ('prueba-' . bin2hex(random_bytes(10))), 'esperado' => $esperado];
}
const COMPRAR = 'tiendas/bazar/api.php?action=comprar';

// Comprobación previa de las columnas que se miran aquí.
$cols = [];
foreach ($db->query('SHOW COLUMNS FROM InventarioItem')->fetch_all() as $c) $cols[] = $c[0];
foreach (['PersonajeID', 'Nombre', 'Cantidad'] as $c) if (!in_array($c, $cols, true)) exit("InventarioItem no tiene la columna $c: revisa la prueba.\n");

echo "El Bazar de Scrachy · pruebas de aceptación contra $base (base $nombreBase)\n\n";
$jug = new Cliente($base);
prueba('la jugadora inicia sesión', $jug->entrar('jugadora', $clave));
$dm = new Cliente($base);
prueba('el DM inicia sesión', $dm->entrar('dm', $clave));

// Segundo personaje de la jugadora para probar el cambio de personaje (solo en la base de pruebas).
$st = $db->prepare("INSERT IGNORE INTO Personaje (ID, Jugador, Nombre, Platino, Oro, Plata, Cobre, Descripcion, Notas, IconUrl, PortraitUrl, Activo, Estado, Orden) VALUES (?, 'J901', 'Cardo', 0, 0, 0, 0, '', '', '', '', 1, 'Activo', 2)");
$st->bind_param('s', $cardo);
$st->execute();
poner_saldo($brisa, 50);
poner_saldo($cardo, 1, 2, 5);
[$antesAntorcha] = filas($brisa, 'Antorcha');

echo "\n1. Dos paquetes de explorador a 10 po\n";
$antesMov = movimientos($brisa);
[$c, $r] = $jug->pedir(COMPRAR, pedido($brisa, ['bzr-pack-explorer' => 2], 2000));
prueba('se compra (200)', $c === 200 && !empty($r['ok']), "código $c: " . ($r['error'] ?? ''));
prueba('se cobran 20 po una sola vez', saldo($brisa) === 3000 && movimientos($brisa) === $antesMov + 1, 'saldo ' . saldo($brisa));
$entregado = [];
foreach (($r['recibo']['entregado'] ?? []) as $e) $entregado[$e['nombre']] = $e['cantidad'];
prueba('entran 20 antorchas y 2 cuerdas de cáñamo de 50 pies', ($entregado['Antorcha'] ?? 0) === 20 && ($entregado['Cuerda de cáñamo (50 pies)'] ?? 0) === 2);
prueba('en el Inventario: 20 antorchas más', filas($brisa, 'Antorcha')[1] >= 20 && filas($brisa, 'Antorcha')[0] === $antesAntorcha + 1);
prueba('no entra el paquete además de su contenido', filas($brisa, 'Paquete de explorador') === [0, 0]);
prueba('el peso no se cuenta dos veces (2 × 59 lb = 118 lb)', ($r['recibo']['peso'] ?? null) == 118, 'peso ' . json_encode($r['recibo']['peso'] ?? null));
$reciboPaquetes = (string)($r['recibo']['id'] ?? '');

echo "\n2. Tres velas\n";
[$c, $r] = $jug->pedir(COMPRAR, pedido($brisa, ['bzr-candle' => 3], 3));
prueba('3 velas cuestan 3 pc', $c === 200 && ($r['recibo']['total'] ?? null) === 3 && saldo($brisa) === 2997, "código $c, saldo " . saldo($brisa));

echo "\n3. Saldo insuficiente\n";
$antesMov = movimientos($cardo);
[$c, $r] = $jug->pedir(COMPRAR, pedido($cardo, ['bzr-spyglass' => 1], 100000));
prueba('Cardo no puede pagar un catalejo (400) y no se cobra nada', $c === 400 && saldo($cardo) === 125 && movimientos($cardo) === $antesMov, "código $c: " . ($r['error'] ?? ''));
prueba('no entra nada a su Inventario', filas($cardo, 'Catalejo') === [0, 0]);

echo "\n4. Cambio de personaje\n";
[$c, $r] = $jug->pedir(COMPRAR, pedido($cardo, ['bzr-candle' => 3], 3));
prueba('la misma lista la paga Cardo, no Brisa', $c === 200 && saldo($cardo) === 122 && saldo($brisa) === 2997 && ($r['recibo']['personajeId'] ?? '') === $cardo);
[$c, $r] = $jug->pedir(COMPRAR, pedido($borin, ['bzr-candle' => 1], 1));
prueba('no puede pagar con el personaje de otro jugador', $c === 400 && empty($r['ok']), "código $c");

echo "\n5. Reenvío, doble clic y compras simultáneas\n";
$p = pedido($brisa, ['bzr-chalk' => 2], 2);
[$c1, $r1] = $jug->pedir(COMPRAR, $p);
[$c2, $r2] = $jug->pedir(COMPRAR, $p);
prueba('reenviar la misma compra devuelve el mismo recibo sin cobrar', $c1 === 200 && $c2 === 200 && !empty($r2['repetida']) && ($r1['recibo']['id'] ?? 1) === ($r2['recibo']['id'] ?? 2) && saldo($brisa) === 2995);
// Cinco envíos a la vez del mismo pedido (doble clic, reintentos).
$p = pedido($brisa, ['bzr-chalk' => 1], 1);
$mh = curl_multi_init();
$hs = [];
for ($i = 0; $i < 5; $i++) { $hs[] = $h = $jug->curl(COMPRAR, (string)json_encode($p)); curl_multi_add_handle($mh, $h); }
do { curl_multi_exec($mh, $vivos); curl_multi_select($mh); } while ($vivos > 0);
$ids = [];
foreach ($hs as $h) { $j = json_decode((string)curl_multi_getcontent($h), true); if (!empty($j['ok'])) $ids[] = $j['recibo']['id']; }
prueba('5 envíos simultáneos del mismo pedido: un solo cobro', count(array_unique($ids)) === 1 && saldo($brisa) === 2994, 'recibos ' . count(array_unique($ids)) . ', saldo ' . saldo($brisa));
// Dos compras distintas a la vez y dinero para una sola.
poner_saldo($cardo, 15);
$mh = curl_multi_init();
$hs = [];
for ($i = 0; $i < 2; $i++) { $hs[] = $h = $jug->curl(COMPRAR, (string)json_encode(pedido($cardo, ['bzr-pack-dungeoneer' => 1], 1200))); curl_multi_add_handle($mh, $h); }
do { curl_multi_exec($mh, $vivos); curl_multi_select($mh); } while ($vivos > 0);
$oks = 0;
foreach ($hs as $h) if (!empty(json_decode((string)curl_multi_getcontent($h), true)['ok'])) $oks++;
prueba('dos compras a la vez con dinero para una: solo pasa una y el saldo no queda negativo', $oks === 1 && saldo($cardo) === 300, "pasaron $oks, saldo " . saldo($cardo));

echo "\n6. Cantidades y mercancías no válidas\n";
foreach ([0, -1, 1.5, '2', 51, null] as $mala) {
    [$c] = $jug->pedir(COMPRAR, ['character' => $brisa, 'items' => [['item' => 'bzr-candle', 'qty' => $mala]], 'token' => 'prueba-' . bin2hex(random_bytes(8)), 'esperado' => 1]);
    prueba('cantidad ' . var_export($mala, true) . ' rechazada (400)', $c === 400, "código $c");
}
[$c, $r] = $jug->pedir(COMPRAR, pedido($brisa, ['bzr-poison-basic' => 1], 10000));
prueba('el veneno (fuera de venta) no se puede comprar', $c === 400, "código $c");
[$c] = $jug->pedir('tiendas/comprar.php', ['shop' => 'bazar', 'character' => $brisa, 'items' => [['item' => 'bzr-candle', 'qty' => 1]]]);
prueba('el bazar no cobra por tiendas/comprar.php (sin token ni precio esperado)', $c === 400, "código $c");

echo "\n7. Precio cambiado entre la lista y el pago\n";
$archivo = $raiz . '/tiendas/bazar/productos.json';
$original = (string)file_get_contents($archivo);
try {
    $lista = json_decode($original, true);
    foreach ($lista as &$x) if ($x['id'] === 'bzr-candle') { $x['copper'] = 2; $x['price'] = '2 pc'; }
    unset($x);
    file_put_contents($archivo, json_encode($lista, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    $antes = saldo($brisa);
    [$c, $r] = $jug->pedir(COMPRAR, pedido($brisa, ['bzr-candle' => 3], 3));
    prueba('con el precio viejo pide confirmar (409) y trae el precio nuevo', $c === 409 && ($r['code'] ?? '') === 'precio' && ($r['precios']['bzr-candle'] ?? 0) === 2 && ($r['total'] ?? 0) === 6, "código $c");
    prueba('…y no cobra nada', saldo($brisa) === $antes);
    [$c] = $jug->pedir(COMPRAR, pedido($brisa, ['bzr-candle' => 3], 6));
    prueba('al reconfirmar con el precio nuevo se compra', $c === 200 && saldo($brisa) === $antes - 6);
} finally {
    file_put_contents($archivo, $original);
}

echo "\n8. El Inventario falla al entregar\n";
$antes = saldo($brisa);
$antesMov = movimientos($brisa);
[$antesFilas] = filas($brisa, 'Antorcha');
[$antesSaco] = filas($brisa, 'Saco de dormir');
// Disparador SOLO de esta prueba: rechaza meter antorchas a Brisa (el saco de dormir, que va antes, sí entra).
$p = pedido($brisa, ['bzr-pack-explorer' => 1], 1000);
try {
    $db->query("DROP TRIGGER IF EXISTS prueba_bazar_falla");
    $db->query("CREATE TRIGGER prueba_bazar_falla BEFORE INSERT ON InventarioItem FOR EACH ROW BEGIN IF NEW.Nombre = 'Antorcha' AND NEW.PersonajeID = 'char-j901-brisa' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fallo simulado de la prueba del bazar'; END IF; END");
    $conFallo = true;
} catch (mysqli_sql_exception $e) {
    $conFallo = false;
    echo "  · omitida: esta base no deja crear el disparador de prueba (" . $e->getMessage() . ")\n";
}
if ($conFallo) try {
    [$c, $r] = $jug->pedir(COMPRAR, $p);
    prueba('la compra falla con un mensaje claro', $c === 500 && str_contains((string)($r['error'] ?? ''), 'no se cobró'), "código $c");
    prueba('no se cobra ni queda movimiento en la Banca', saldo($brisa) === $antes && movimientos($brisa) === $antesMov);
    prueba('no queda nada a medias en el Inventario', filas($brisa, 'Antorcha')[0] === $antesFilas && filas($brisa, 'Saco de dormir')[0] === $antesSaco);
    $hayRegistro = false;
    foreach ((array)json_decode((string)@file_get_contents($raiz . '/tiendas/compras.json'), true) as $x) if (($x['token'] ?? '') === $p['token']) $hayRegistro = true;
    prueba('no queda registrada como compra', !$hayRegistro);
} finally {
    $db->query('DROP TRIGGER IF EXISTS prueba_bazar_falla');
}
[$c] = $jug->pedir(COMPRAR, $p);
prueba('al volver a intentarlo (mismo pedido) se compra bien', $c === 200 && saldo($brisa) === $antes - 1000);

echo "\n9. Recibos\n";
[$c, $r] = $jug->pedir('tiendas/bazar/api.php?action=recibo&id=' . $reciboPaquetes);
prueba('al recargar se recupera el recibo de los paquetes', $c === 200 && ($r['recibo']['total'] ?? 0) === 2000 && ($r['recibo']['estado'] ?? '') === 'hecha');
[$c] = $jug->pedir('tiendas/bazar/api.php?action=recibo&id=c000000-000000');
prueba('un recibo que no existe da 404', $c === 404, "código $c");
[$c] = $jug->pedir('tiendas/bazar/api.php?action=recibo&id=../compras');
prueba('un id raro da 404', $c === 404, "código $c");
$anon = new Cliente($base);
[$c] = $anon->pedir('tiendas/bazar/api.php?action=recibo&id=' . $reciboPaquetes);
prueba('sin sesión no se ve el recibo (401)', $c === 401, "código $c");

echo "\n10. Las otras tiendas siguen funcionando\n";
poner_saldo($brisa, 100);
$antes = saldo($brisa);
[$c, $r] = $jug->pedir('tiendas/comprar.php', ['shop' => 'balas-y-sangre', 'character' => $brisa, 'item' => 'bys-pistola-palma', 'qty' => 1]);
prueba('Balas y Sangre vende una pistola de palma (50 po)', $c === 200 && !empty($r['ok']) && saldo($brisa) === $antes - 5000, "código $c: " . ($r['error'] ?? ''));

echo "\n11. El DM anula la compra de los paquetes\n";
$antes = saldo($brisa);
[$sacosAntes] = filas($brisa, 'Saco de dormir');
$ch = $dm->curl('admin/', null, [], true);
$html = (string)curl_exec($ch);
$csrfDm = preg_match('/name="csrf" value="([^"]+)"/', $html, $m) ? html_entity_decode($m[1]) : '';
$ch = $dm->curl('admin/', http_build_query(['csrf' => $csrfDm, 'action' => 'undo', 'kind' => 'tienda', 'id' => $reciboPaquetes]), [], true);
curl_exec($ch);
prueba('se devuelven las 20 po', saldo($brisa) === $antes + 2000, 'saldo ' . saldo($brisa));
prueba('y se quita el contenido entregado (la fila de 2 sacos de dormir)', filas($brisa, 'Saco de dormir')[0] === $sacosAntes - 1, 'filas ' . filas($brisa, 'Saco de dormir')[0] . ' de ' . $sacosAntes);
[$c, $r] = $jug->pedir('tiendas/bazar/api.php?action=recibo&id=' . $reciboPaquetes);
prueba('el recibo queda como anulado', ($r['recibo']['estado'] ?? '') === 'anulada');

echo "\nResultado: $pasadas correctas, $fallos con fallo.\n";
exit($fallos ? 1 : 0);
