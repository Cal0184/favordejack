<?php
declare(strict_types=1);

/*
 * Pruebas de humo de Bonfyr.cl: «¿se abre todo y funciona lo básico?».
 *
 *   php herramientas/pruebas/humo.php http://127.0.0.1:8080            # entorno local (datos de prueba)
 *   php herramientas/pruebas/humo.php https://bonfyr.cl --produccion   # SOLO LECTURA
 *
 * Local: abre cada página y API, entra como «jugadora» y «dm», crea y borra
 * un objeto de prueba en el Inventario y comprueba permisos y CSRF.
 * --produccion: solo peticiones GET anónimas (no inicia sesión ni escribe) y
 * comprueba que los datos privados NO se pueden descargar (403/404).
 * Sale con código 1 si algo falla.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

$base = rtrim((string)($argv[1] ?? ''), '/');
$produccion = in_array('--produccion', $argv, true);
if ($base === '' || !preg_match('#^https?://#', $base)) {
    fwrite(STDERR, "Uso: php herramientas/pruebas/humo.php <url-base> [--produccion]\n");
    exit(2);
}
$clave = getenv('BONFYR_CLAVE_PRUEBA') ?: 'prueba-local-123';
$fallos = 0;
$pasadas = 0;

final class Navegador
{
    private string $jar;
    public function __construct(private string $base)
    {
        $this->jar = tempnam(sys_get_temp_dir(), 'humo');
    }
    public function __destruct() { @unlink($this->jar); }
    /** @return array{0:int,1:string,2:string} [código, cuerpo, content-type] */
    public function pedir(string $ruta, ?array $post = null, array $cabeceras = [], ?string $crudo = null): array
    {
        $ch = curl_init($this->base . '/' . ltrim($ruta, '/'));
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_COOKIEJAR => $this->jar,
            CURLOPT_COOKIEFILE => $this->jar,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_USERAGENT => 'bonfyr-humo/1.0',
            CURLOPT_HTTPHEADER => $cabeceras,
        ]);
        if ($post !== null || $crudo !== null) {
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $crudo ?? http_build_query((array)$post));
        }
        $cuerpo = curl_exec($ch);
        $codigo = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $tipo = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        curl_close($ch);
        return [$codigo, is_string($cuerpo) ? $cuerpo : '', $tipo];
    }
}

function prueba(string $nombre, bool $ok, string $detalle = ''): void
{
    global $fallos, $pasadas;
    if ($ok) { $pasadas++; echo "  ✓ $nombre\n"; return; }
    $fallos++;
    echo "  ✗ $nombre" . ($detalle !== '' ? " — $detalle" : '') . "\n";
}

/** Una página sana: 200, HTML y sin errores de PHP visibles. */
function pagina(Navegador $n, string $ruta, int $esperado = 200): string
{
    [$c, $b] = $n->pedir($ruta);
    $error = preg_match('/(Fatal error|Parse error|Warning:|Deprecated:|Notice:|Uncaught )/', $b, $m) ? $m[1] : '';
    prueba("página $ruta → $esperado", $c === $esperado && $error === '', "código $c" . ($error ? ", aparece «{$error}»" : ''));
    return $b;
}

/** Una API JSON con ok=true. */
function api(Navegador $n, string $ruta, ?array $post = null, array $cab = [], ?string $crudo = null): array
{
    [$c, $b] = $n->pedir($ruta, $post, $cab, $crudo);
    $j = json_decode($b, true);
    $ok = $c === 200 && is_array($j) && ($j['ok'] ?? null) === true;
    prueba("api $ruta" . ($post !== null ? ' (POST ' . ($post['action'] ?? '') . ')' : ''), $ok, "código $c: " . mb_substr(trim(strip_tags($b)), 0, 160));
    return is_array($j) ? $j : [];
}

function entrar(Navegador $n, string $usuario, string $clave): bool
{
    [, $html] = $n->pedir('login.php');
    if (!preg_match('/name="csrf" value="([^"]+)"/', $html, $m)) return false;
    [$c] = $n->pedir('login.php', ['csrf' => html_entity_decode($m[1]), 'username' => $usuario, 'password' => $clave, 'next' => '/']);
    return $c === 303 || $c === 302;
}

$publicas = [
    '', 'login.php', 'olvide-clave.php',
    'bancadigital/', 'archivosdelgremio/', 'archivosdelgremio/relaciones.php',
    'inventario/', 'tablon/', 'regulaciones/', 'regulaciones/parches.php', 'cronicas/', 'mapa/', 'rolldice/', 'armeria/',
    'tiendas/lavaritaeconomica/', 'tiendas/lapocionpicante/', 'tiendas/ladamadelasllamas/', 'tiendas/balas-y-sangre/',
    'tiendas/emporio/', 'tiendas/gremio/', 'tiendas/cazadepieles/', 'tiendas/bazar/',
];

$anon = new Navegador($base);
echo "Bonfyr · pruebas de humo contra $base" . ($produccion ? " (solo lectura)" : '') . "\n\n1. Páginas públicas\n";
foreach ($publicas as $p) pagina($anon, $p);

echo "\n2. APIs públicas (lectura)\n";
$estado = api($anon, 'bancadigital/api.php?action=state');
prueba('Banca devuelve jugadores y personajes', !empty($estado['players']) && !empty($estado['characters']));
api($anon, 'inventario/api.php?action=bootstrap');
api($anon, 'armeria/api.php?action=catalogo');
$caza = api($anon, 'tiendas/cazadepieles/api.php?action=estado');
prueba('Caza de Pieles muestra sus carteles (sin secretos del DM)', !empty($caza['carteles']) && !isset($caza['pendientes']) && !isset($caza['carteles'][0]['secreto']));
$bazar = api($anon, 'tiendas/bazar/api.php?action=catalogo');
$explorador = null;
foreach (($bazar['productos'] ?? []) as $pr) if (($pr['id'] ?? '') === 'bzr-pack-explorer') $explorador = $pr;
prueba('El Bazar de Scrachy: catálogo con más de 100 mercancías', count($bazar['productos'] ?? []) > 100);
prueba('El Bazar de Scrachy: el paquete de explorador cuesta 10 po y trae 10 antorchas', ($explorador['copper'] ?? 0) === 1000
    && in_array(['Antorcha', 10], array_map(static fn($c) => [$c['nombre'] ?? '', $c['cantidad'] ?? 0], (array)($explorador['contenido'] ?? [])), true));
[$c] = $anon->pedir('tiendas/bazar/api.php?action=comprar', null, ['Content-Type: application/json'], '{}');
prueba('El Bazar de Scrachy: sin sesión no se compra (401)', $c === 401, "código $c");

echo "\n3. Páginas de admin sin sesión: no deben abrirse\n";
foreach (['admin/', 'admin/respaldo.php', 'admin/verificar.php', 'admin/migraciones.php', 'admin/identidad.php', 'admin/fusion.php', 'tiendas/descuentos.php', 'timetoplay/'] as $p) {
    [$c] = $anon->pedir($p);
    prueba("$p sin sesión → redirige o prohíbe", in_array($c, [302, 303, 401, 403, 404], true), "código $c");
}

if ($produccion) {
    echo "\n4. Datos privados: no deben descargarse (servidor real con Nginx)\n";
    $privados = [
        'tiendas/compras.json', 'tiendas/descuentos.json', 'cronicas/data/cronicas.json',
        'regulaciones/data/regulations.json', 'tiendas/emporio/data/catalog.json', 'tiendas/emporio/data/pedidos.json',
        'admin/data/discord.json', 'respaldos/', 'archivosdelgremio/fichas/', 'instalar/esquema.sql',
        'herramientas/datos-vivos.txt', 'version.txt', 'CLAUDE.md', 'docs/ARQUITECTURA.md', 'armeria/data/armamento.json',
        'inventario/CHECKSUMS-SHA256.txt', '.git/config', 'config.example.php',
        'instalar/migrar.php', 'instalar/migraciones/001-esquema-inicial.php',
        'tiendas/cazadepieles/data/carteles.json', 'tiendas/cazadepieles/data/encargos.json',
    ];
    foreach ($privados as $p) {
        [$c, $b] = $anon->pedir($p);
        $vacio = trim($b) === '' || stripos($b, '<html') !== false;
        prueba("$p → no se entrega", in_array($c, [403, 404], true) || ($c === 200 && str_ends_with($p, '.php') && $vacio), "código $c");
    }
    echo "\nResultado: $pasadas correctas, $fallos con fallo.\n";
    exit($fallos ? 1 : 0);
}

echo "\n4. Jugadora\n";
$jug = new Navegador($base);
prueba('inicia sesión', entrar($jug, 'jugadora', $clave));
$st = api($jug, 'bancadigital/api.php?action=state');
$csrf = (string)($st['csrf'] ?? '');
prueba('recibe token CSRF', $csrf !== '');
pagina($jug, 'archivosdelgremio/hoja.php?id=arch-0000000000000000000000000001');
pagina($jug, 'archivosdelgremio/importar-ficha.php');
pagina($jug, 'perfil.php');
pagina($jug, 'cuenta.php');
$propio = 'char-j901-brisa';
$ajeno = 'char-j902-borin';
$nombre = 'Objeto de humo ' . bin2hex(random_bytes(3));
api($jug, 'inventario/api.php', ['action' => 'save', 'csrf' => $csrf, 'characterId' => $propio, 'name' => $nombre, 'category' => 'Utilidad', 'quantity' => 2]);
$inv = api($jug, 'inventario/api.php?action=inventory&characterId=' . $propio);
$item = null;
foreach (($inv['data']['items'] ?? []) as $it) if (($it['name'] ?? '') === $nombre) $item = $it;
prueba('el objeto nuevo aparece en su inventario', $item !== null);
if ($item) {
    api($jug, 'inventario/api.php', ['action' => 'delete', 'csrf' => $csrf, 'characterId' => $propio, 'id' => (string)$item['id']]);
    $inv = api($jug, 'inventario/api.php?action=inventory&characterId=' . $propio);
    $sigue = false;
    foreach (($inv['data']['items'] ?? []) as $it) if (($it['name'] ?? '') === $nombre) $sigue = true;
    prueba('el objeto de prueba se borró', !$sigue);
}
[$c] = $jug->pedir('inventario/api.php', ['action' => 'save', 'csrf' => $csrf, 'characterId' => $ajeno, 'name' => 'No debería', 'quantity' => 1]);
prueba('no puede tocar el inventario de otro jugador (403)', $c === 403, "código $c");
[$c] = $jug->pedir('inventario/api.php', ['action' => 'save', 'csrf' => 'token-falso', 'characterId' => $propio, 'name' => 'No debería', 'quantity' => 1]);
prueba('sin CSRF válido se rechaza (403)', $c === 403, "código $c");
[$c] = $jug->pedir('admin/verificar.php');
prueba('un jugador no entra al panel de admin (403)', $c === 403, "código $c");

// Caza de Pieles: aceptar un encargo crea su misión en el Tablón; al dejarlo, se cancela.
pagina($jug, 'tiendas/cazadepieles/');
$cazaApi = 'tiendas/cazadepieles/api.php';
[$c] = $jug->pedir($cazaApi, ['action' => 'aceptar', 'cartel' => 'zorro', 'character' => $propio], ['X-CSRF-Token: token-falso']);
prueba('Caza de Pieles: sin CSRF válido se rechaza (403)', $c === 403, "código $c");
[$c, $b] = $jug->pedir($cazaApi, ['action' => 'aceptar', 'cartel' => 'zorro', 'character' => $ajeno], ['X-CSRF-Token: ' . $csrf]);
prueba('Caza de Pieles: no acepta encargos con un personaje ajeno', $c === 400 && str_contains($b, '"ok":false'), "código $c");
$r = api($jug, $cazaApi, ['action' => 'aceptar', 'cartel' => 'zorro', 'character' => $propio], ['X-CSRF-Token: ' . $csrf]);
$mision = 0;
foreach (($r['carteles'] ?? []) as $ct) if (($ct['id'] ?? '') === 'zorro') $mision = (int)($ct['activa']['mision'] ?? 0);
prueba('Caza de Pieles: el encargo queda como misión en curso', $mision > 0);
if ($mision) {
    $tab = api($jug, 'tablon/?datos=1');
    $enTablon = false;
    foreach (($tab['missions'] ?? []) as $m) if ((int)($m['id'] ?? 0) === $mision) $enTablon = true;
    prueba('Caza de Pieles: la misión aparece en el Tablón', $enTablon);
    api($jug, $cazaApi, ['action' => 'salir', 'mision' => $mision, 'character' => $propio], ['X-CSRF-Token: ' . $csrf]);
}

// El Bazar de Scrachy: todo o nada, sin cobro doble y con el precio del servidor.
pagina($jug, 'tiendas/bazar/');
$bazarApi = 'tiendas/bazar/api.php?action=comprar';
$bazarPedido = static fn(array $extra = []): string => (string)json_encode($extra + ['character' => $propio, 'items' => [['item' => 'bzr-candle', 'qty' => 3]], 'token' => 'humo-' . bin2hex(random_bytes(8)), 'esperado' => 3]);
$saldo = static function (Navegador $n, string $id): ?int {
    [, $b] = $n->pedir('tiendas/bazar/api.php?action=compradores');
    foreach ((array)(json_decode($b, true)['compradores'] ?? []) as $x) if (($x['id'] ?? '') === $id) return (int)$x['copper'];
    return null;
};
$json = ['Content-Type: application/json'];
[$c] = $jug->pedir($bazarApi, null, array_merge($json, ['X-CSRF-Token: token-falso']), $bazarPedido());
prueba('Bazar: sin CSRF válido se rechaza (403)', $c === 403, "código $c");
[$c, $b] = $jug->pedir($bazarApi, null, array_merge($json, ['X-CSRF-Token: ' . $csrf]), $bazarPedido(['character' => $ajeno]));
prueba('Bazar: no paga con un personaje ajeno', $c === 400 && str_contains($b, '"ok":false'), "código $c");
foreach ([0, -1, 1.5, '2', 51] as $mala) {
    [$c] = $jug->pedir($bazarApi, null, array_merge($json, ['X-CSRF-Token: ' . $csrf]), $bazarPedido(['items' => [['item' => 'bzr-candle', 'qty' => $mala]]]));
    prueba('Bazar: cantidad ' . var_export($mala, true) . ' rechazada', $c === 400, "código $c");
}
[$c, $b] = $jug->pedir($bazarApi, null, array_merge($json, ['X-CSRF-Token: ' . $csrf]), $bazarPedido(['esperado' => 2]));
prueba('Bazar: si el total cambió pide confirmar otra vez (409) sin cobrar', $c === 409 && str_contains($b, '"code":"precio"'), "código $c");
$antes = $saldo($jug, $propio);
$pedido = $bazarPedido();
$compra = api($jug, $bazarApi, null, array_merge($json, ['X-CSRF-Token: ' . $csrf]), $pedido);
prueba('Bazar: 3 velas cuestan 3 pc', ($compra['recibo']['total'] ?? null) === 3 && $antes !== null && $saldo($jug, $propio) === $antes - 3);
$otra = api($jug, $bazarApi, null, array_merge($json, ['X-CSRF-Token: ' . $csrf]), $pedido);
prueba('Bazar: reenviar la misma compra no cobra otra vez', !empty($otra['repetida']) && $saldo($jug, $propio) === $antes - 3);
$recibo = (string)($compra['recibo']['id'] ?? '');
if ($recibo !== '') api($jug, 'tiendas/bazar/api.php?action=recibo&id=' . $recibo);

echo "\n5. DM (admin)\n";
$dm = new Navegador($base);
prueba('inicia sesión', entrar($dm, 'dm', $clave));
foreach (['admin/', 'admin/respaldo.php', 'admin/verificar.php', 'admin/migraciones.php', 'admin/identidad.php', 'admin/fusion.php', 'tiendas/descuentos.php', 'timetoplay/', 'tiendas/emporio/admin.php'] as $p) pagina($dm, $p);
[$c, $b] = $dm->pedir('admin/migraciones.php');
prueba('Migraciones muestra la versión del esquema', $c === 200 && str_contains($b, 'Versión de la base'), "código $c");
[$c, $b] = $dm->pedir('admin/verificar.php?descargar=1');
$h = json_decode($b, true);
prueba('verificar.php descarga huellas válidas', $c === 200 && !empty($h['archivos']['index.php']), "código $c");
prueba('las huellas no incluyen datos vivos', is_array($h) && !isset($h['archivos']['config.local.php']) && !isset($h['archivos']['regulaciones/data/regulations.json']));
if ($recibo !== '') {
    // El DM anula la compra de velas del bazar: se devuelven los 3 pc.
    [, $b] = $dm->pedir('admin/');
    $csrfDm = preg_match('/name="csrf" value="([^"]+)"/', $b, $m) ? html_entity_decode($m[1]) : '';
    [$c] = $dm->pedir('admin/', ['csrf' => $csrfDm, 'action' => 'undo', 'kind' => 'tienda', 'id' => $recibo]);
    prueba('Bazar: el DM anula la compra y se devuelve el dinero', in_array($c, [200, 302, 303], true) && $saldo($jug, $propio) === $antes, "código $c");
}

echo "\nResultado: $pasadas correctas, $fallos con fallo.\n";
exit($fallos ? 1 : 0);
