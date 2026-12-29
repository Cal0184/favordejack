<?php
declare(strict_types=1);

/*
 * API del Archivo de Tiradas (solo lectura; ver includes/tiradas-archivo.php).
 *   GET ?accion=inicio[&jugador=ID]     cabecera, filtros posibles, métodos con su matemática
 *   GET ?accion=serie[&jugador=ID]      todas las generaciones en forma compacta (para los gráficos)
 *   GET ?accion=historial&pagina=N&…    tarjetas paginadas con los filtros en SQL
 *   GET ?accion=gremio&metodo=CÓDIGO    comparativa anónima con el resto del gremio
 * Solo con sesión. Un jugador ve lo suyo; el DM puede pedir ?jugador=.
 */
require_once dirname(__DIR__) . '/includes/tiradas-archivo.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');

function tiradas_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') tiradas_out(['ok' => false, 'error' => 'Método no permitido.'], 405);

favor_session_start();
try {
    $user = favor_current_user();
} catch (Throwable $e) {
    tiradas_out(['ok' => false, 'error' => 'No se pudo comprobar tu cuenta.'], 503);
}
favor_session_close(); // solo lectura: no retener la sesión mientras se calcula
if (!$user) tiradas_out(['ok' => false, 'error' => 'Entra con tu cuenta para ver tu Archivo de Tiradas.'], 401);

try {
    $jugador = favor_archivo_objetivo($user, isset($_GET['jugador']) ? (string)$_GET['jugador'] : null);
} catch (RuntimeException $e) {
    tiradas_out(['ok' => false, 'error' => $e->getMessage()], 403);
}

$accion = (string)($_GET['accion'] ?? 'inicio');
try {
    $db = favor_db();
    $lista = favor_archivo_lista($db);

    if ($accion === 'inicio') {
        $info = favor_archivo_jugador($db, $jugador);
        if (!$info) tiradas_out(['ok' => false, 'error' => 'No existe ese jugador.'], 404);
        $opciones = $lista ? favor_archivo_opciones($db, $jugador) : ['metodos' => [], 'personajes' => [], 'sinPersonaje' => 0];
        // La matemática de cada método presente, y siempre la de la tirada diaria.
        $codigos = array_unique(array_merge(['4d6-menor-min8-reroll', '4d6-menor'], array_column($opciones['metodos'], 'codigo')));
        $mate = [];
        foreach ($codigos as $c) if ($p = favor_mate_paquete($c)) $mate[$c] = $p;
        tiradas_out([
            'ok' => true,
            'lista' => $lista,
            'jugador' => $info,
            'propio' => $jugador === (string)$user['playerId'],
            'admin' => ($user['role'] ?? '') === 'admin',
            'jugadores' => ($user['role'] ?? '') === 'admin' && $lista ? favor_archivo_jugadores($db) : [],
            'resumen' => $lista ? favor_archivo_resumen($db, $jugador) : null,
            'opciones' => $opciones,
            'mate' => $mate,
            'umbral' => ['alto' => FAVOR_ARCHIVO_ALTO, 'bajo' => FAVOR_ARCHIVO_BAJO, 'seleccion' => FAVOR_ARCHIVO_SELECCION],
        ]);
    }
    if (!$lista) tiradas_out(['ok' => true, 'lista' => false, 'registros' => [], 'total' => 0]);

    if ($accion === 'serie') {
        $serie = favor_archivo_serie($db, $jugador);
        $pjs = favor_archivo_nombres_pj($db, array_column($serie['registros'], 'pj'));
        tiradas_out(['ok' => true, 'lista' => true, 'personajes' => (object)$pjs] + $serie);
    }
    if ($accion === 'historial') {
        $f = favor_archivo_filtros($_GET);
        $h = favor_archivo_historial($db, $jugador, $f, (int)($_GET['pagina'] ?? 1));
        $pjs = favor_archivo_nombres_pj($db, array_column($h['registros'], 'pj'));
        tiradas_out(['ok' => true, 'lista' => true, 'personajes' => (object)$pjs] + $h);
    }
    if ($accion === 'gremio') {
        $metodo = favor_mate_metodo_codigo((string)($_GET['metodo'] ?? '4d6-menor-min8-reroll'));
        if (!preg_match('/^[a-z0-9-]{1,40}$/', $metodo)) tiradas_out(['ok' => false, 'error' => 'Método no válido.'], 400);
        tiradas_out(['ok' => true, 'lista' => true] + favor_archivo_gremio($db, $jugador, $metodo));
    }
} catch (Throwable $e) {
    error_log('Archivo de Tiradas: ' . $e->getMessage());
    tiradas_out(['ok' => false, 'error' => 'No se pudo leer el Archivo de Tiradas.'], 500);
}
tiradas_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
