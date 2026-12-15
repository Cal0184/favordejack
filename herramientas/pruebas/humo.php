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
    public function pedir(string $ruta, ?array $post = null, array $cabeceras = []): array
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
        if ($post !== null) {
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post));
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
function api(Navegador $n, string $ruta, ?array $post = null, array $cab = []): array
{
    [$c, $b] = $n->pedir($ruta, $post, $cab);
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
    'tiendas/emporio/', 'tiendas/gremio/',
];

$anon = new Navegador($base);
echo "Bonfyr · pruebas de humo contra $base" . ($produccion ? " (solo lectura)" : '') . "\n\n1. Páginas públicas\n";
foreach ($publicas as $p) pagina($anon, $p);

echo "\n2. APIs públicas (lectura)\n";
$estado = api($anon, 'bancadigital/api.php?action=state');
prueba('Banca devuelve jugadores y personajes', !empty($estado['players']) && !empty($estado['characters']));
$invAnon = api($anon, 'inventario/api.php?action=bootstrap');
prueba('Inventario sin sesión no muestra a nadie', !empty($invAnon['data']['needLogin']) && empty($invAnon['data']['players']) && empty($invAnon['data']['characters']));
api($anon, 'armeria/api.php?action=catalogo');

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
// Diarios del personaje (migración 007): crear, escribir con saneado, privacidad.
$d = api($jug, 'inventario/api.php', ['action' => 'diary_save', 'csrf' => $csrf, 'characterId' => $propio, 'title' => 'Diario de humo', 'color' => 'vino', 'visibility' => 'privado']);
$diarioId = (int)($d['data']['id'] ?? 0);
prueba('crea un diario en su personaje', $diarioId > 0);
if ($diarioId) {
    $e = api($jug, 'inventario/api.php', ['action' => 'entry_save', 'csrf' => $csrf, 'characterId' => $propio, 'diaryId' => (string)$diarioId,
        'title' => 'Página 1', 'html' => '<p>Hola <b>mundo</b><script>alert(1)</script><img src=x onerror=alert(1)></p>']);
    $html = (string)($e['data']['entry']['html'] ?? '');
    prueba('la página se guarda saneada (sin script ni onerror)', $html === '<p>Hola <strong>mundo</strong></p>', $html);
    [$c] = $anon->pedir('inventario/api.php?action=diaries&characterId=' . $propio);
    prueba('sin sesión no se ven los diarios (401)', $c === 401, "código $c");
    [$c] = $anon->pedir('inventario/api.php?action=diary&characterId=' . $propio . '&diaryId=' . $diarioId);
    prueba('un diario no se puede leer sin sesión (401)', $c === 401, "código $c");
    api($jug, 'inventario/api.php', ['action' => 'diary_delete', 'csrf' => $csrf, 'characterId' => $propio, 'diaryId' => (string)$diarioId]);
}
[$c] = $jug->pedir('inventario/api.php', ['action' => 'diary_save', 'csrf' => $csrf, 'characterId' => $ajeno, 'title' => 'No debería']);
prueba('no puede crear diarios en un personaje ajeno (403)', $c === 403, "código $c");
// Inventario privado: el ajeno no se ve hasta que el dueño (o el DM) acepta la solicitud.
$boot = api($jug, 'inventario/api.php?action=bootstrap');
prueba('al entrar se muestran sus propios personajes', ($boot['data']['selectedPlayerId'] ?? '') !== '' && ($boot['data']['selectedPlayerId'] ?? '') === ($boot['data']['ownPlayerId'] ?? 'x'));
$ajenoInv = api($jug, 'inventario/api.php?action=inventory&characterId=' . $ajeno);
prueba('el inventario ajeno está cerrado (sin objetos)', ($ajenoInv['data']['canView'] ?? true) === false && empty($ajenoInv['data']['items']));
$pedido = api($jug, 'inventario/api.php', ['action' => 'access_request', 'csrf' => $csrf, 'characterId' => $ajeno, 'message' => 'Para repartir el botín']);
prueba('pide acceso al inventario ajeno', ($pedido['data']['access'] ?? '') === 'pendiente');

echo "\n5. DM (admin)\n";
$dm = new Navegador($base);
prueba('inicia sesión', entrar($dm, 'dm', $clave));
$stDm = api($dm, 'bancadigital/api.php?action=state');
$csrfDm = (string)($stDm['csrf'] ?? '');
$bandeja = api($dm, 'inventario/api.php?action=access_inbox');
$solicitud = null;
foreach (($bandeja['data']['incoming'] ?? []) as $sol) if (($sol['characterId'] ?? '') === $ajeno && ($sol['state'] ?? '') === 'pendiente') $solicitud = $sol;
prueba('el DM ve la solicitud pendiente', $solicitud !== null);
if ($solicitud) {
    api($dm, 'inventario/api.php', ['action' => 'access_respond', 'csrf' => $csrfDm, 'id' => (string)$solicitud['id'], 'decision' => 'aceptar']);
    $visto = api($jug, 'inventario/api.php?action=inventory&characterId=' . $ajeno);
    prueba('aceptada la solicitud, la jugadora ve ese inventario', ($visto['data']['canView'] ?? false) === true && ($visto['data']['canEdit'] ?? true) === false);
    api($dm, 'inventario/api.php', ['action' => 'access_respond', 'csrf' => $csrfDm, 'id' => (string)$solicitud['id'], 'decision' => 'quitar']);
    $cerrado = api($jug, 'inventario/api.php?action=inventory&characterId=' . $ajeno);
    prueba('al quitar el acceso se vuelve a cerrar', ($cerrado['data']['canView'] ?? true) === false);
}
foreach (['admin/', 'admin/respaldo.php', 'admin/verificar.php', 'admin/migraciones.php', 'admin/identidad.php', 'admin/fusion.php', 'tiendas/descuentos.php', 'timetoplay/', 'tiendas/emporio/admin.php'] as $p) pagina($dm, $p);
[$c, $b] = $dm->pedir('admin/migraciones.php');
prueba('Migraciones muestra la versión del esquema', $c === 200 && str_contains($b, 'Versión de la base'), "código $c");
[$c, $b] = $dm->pedir('admin/verificar.php?descargar=1');
$h = json_decode($b, true);
prueba('verificar.php descarga huellas válidas', $c === 200 && !empty($h['archivos']['index.php']), "código $c");
prueba('las huellas no incluyen datos vivos', is_array($h) && !isset($h['archivos']['config.local.php']) && !isset($h['archivos']['regulaciones/data/regulations.json']));

echo "\nResultado: $pasadas correctas, $fallos con fallo.\n";
exit($fallos ? 1 : 0);
