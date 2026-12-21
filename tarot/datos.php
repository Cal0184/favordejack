<?php
declare(strict_types=1);

/*
 * Tarot de Per-Favore · entrega los catálogos al navegador.
 *
 * Las reglas de Nginx de Bonfyr bloquean cualquier .json pedido directamente
 * (protegen los datos vivos), así que el mazo, las tiradas y los textos se
 * sirven desde aquí. Solo estos tres archivos, de solo lectura y públicos.
 *
 *   datos.php?f=mazo|tiradas|textos[&v=versión]
 *
 * Con ?v= (la versión que pone index.php según la fecha de los archivos) el
 * navegador lo guarda un año; al cambiar un archivo cambia la versión.
 */

$archivos = [
    'mazo' => __DIR__ . '/mazo/mazo.json',
    'tiradas' => __DIR__ . '/datos/tiradas.json',
    'textos' => __DIR__ . '/datos/interpretaciones.json',
];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$f = (string)($_GET['f'] ?? '');
$ruta = $archivos[$f] ?? '';
if ($ruta === '' || !is_file($ruta)) {
    http_response_code(404);
    header('Cache-Control: no-store');
    echo '{"ok":false,"error":"Ese catálogo no existe."}';
    exit;
}

$mtime = (int)filemtime($ruta);
$etag = '"' . $f . '-' . $mtime . '-' . filesize($ruta) . '"';
header('ETag: ' . $etag);
header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
header(isset($_GET['v']) ? 'Cache-Control: public, max-age=31536000, immutable' : 'Cache-Control: no-cache');
header('Vary: Accept-Encoding');

if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
    http_response_code(304);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD') exit;

// Comprimido si el navegador lo acepta (los textos pesan ~240 KB sin comprimir).
if (!ini_get('zlib.output_compression') && function_exists('ob_gzhandler')) ob_start('ob_gzhandler');
readfile($ruta);
