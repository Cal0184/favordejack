<?php
declare(strict_types=1);

/*
 * API del panel «Archivo de Tiradas» (solo administradores).
 *   GET  ?accion=estado               totales, pendientes de sincronizar, última sincronización, ejecuciones
 *   GET  ?accion=filas&filtro=…&pagina=N   filas del Archivo (revisar | incompletas | pendientes | todas)
 *   GET  ?accion=ejecucion&id=N       informe de una ejecución (con su detalle de errores)
 *   POST {accion:"iniciar", modo}     simulacion | recuperacion | sincronizacion → procesa el primer lote
 *   POST {accion:"lote", id}          siguiente lote (también para reanudar una interrumpida)
 *   POST {accion:"vincular", fila, usuario, personaje}   corrige el dueño a mano
 * Los POST llevan la cabecera X-CSRF-Token. La sesión se cierra antes de
 * trabajar para no bloquear otras pestañas del admin.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/tiradas-estadistica.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');

function ta_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
favor_session_start();
try {
    $user = favor_current_user(true);
} catch (Throwable $e) {
    ta_out(['ok' => false, 'error' => 'No se pudo comprobar tu cuenta.'], 503);
}
if (!$user) ta_out(['ok' => false, 'error' => 'Inicia sesión.'], 401);
if (($user['role'] ?? '') !== 'admin') ta_out(['ok' => false, 'error' => 'Solo para administradores.'], 403);
$input = [];
if ($metodo === 'POST') {
    try {
        favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
    } catch (Throwable $e) {
        ta_out(['ok' => false, 'error' => $e->getMessage()], 403);
    }
    $input = json_decode((string)file_get_contents('php://input'), true);
    $input = is_array($input) ? $input : [];
} elseif ($metodo !== 'GET') {
    ta_out(['ok' => false, 'error' => 'Método no permitido.'], 405);
}
favor_session_close();

/** Ejecución lista para la interfaz (el detalle va como lista, no como texto). */
function ta_run(array $run): array
{
    $run['Detalle'] = json_decode((string)($run['Detalle'] ?? ''), true) ?: [];
    return $run;
}
$autor = (string)($user['username'] ?? 'admin');
$accion = (string)($metodo === 'POST' ? ($input['accion'] ?? '') : ($_GET['accion'] ?? 'estado'));

try {
    $db = favor_db();
    if (!favor_tiradas_lista($db)) {
        ta_out(['ok' => false, 'sinMigrar' => true, 'error' => 'Falta aplicar la migración 012 (Admin → Migraciones).'], 409);
    }

    if ($accion === 'estado') {
        favor_tiradas_marcar_interrumpidas($db);
        $tot = $db->query("SELECT COUNT(*) AS filas,
            SUM(Estado='completa') AS completas, SUM(Estado='pendiente') AS pendientes, SUM(Estado='incompleta') AS incompletas,
            SUM(Vinculo='revisar') AS revisar, SUM(Vinculo='manual') AS manuales, COUNT(DISTINCT JugadorID) AS jugadores
            FROM TiradaEstadistica")->fetch_assoc();
        $fuenteError = '';
        $enFuente = 0;
        $sinSinc = 0;
        try {
            $enFuente = count(favor_tiradas_fuente_diaria());
            $sinSinc = favor_tiradas_sin_sincronizar($db);
        } catch (Throwable $e) {
            $fuenteError = $e->getMessage();
        }
        $ultima = $db->query("SELECT ID, Modo, Fin FROM TiradaSincronizacion WHERE Estado='terminada' AND Modo<>'simulacion' ORDER BY Fin DESC, ID DESC LIMIT 1")->fetch_assoc();
        $ejec = $db->query('SELECT ID, Modo, Estado, Autor, Inicio, Fin, Avance, TotalFuente, Encontrados, Importados, Actualizados, Existentes, Ambiguos, Incompletos, Errores
            FROM TiradaSincronizacion ORDER BY ID DESC LIMIT 15')->fetch_all(MYSQLI_ASSOC);
        $metodos = $db->query('SELECT Metodo, COUNT(*) AS n FROM TiradaEstadistica GROUP BY Metodo')->fetch_all(MYSQLI_ASSOC);
        ta_out([
            'ok' => true,
            'totales' => array_map('intval', $tot),
            'fuente' => ['archivo' => 'admin/data/tirada-diaria.json', 'existe' => is_file(FAVOR_DIARIA_FILE), 'tiradas' => $enFuente, 'error' => $fuenteError, 'tope' => FAVOR_DIARIA_HISTORIAL_MAX],
            'sinSincronizar' => $sinSinc,
            'ultima' => $ultima,
            'ejecuciones' => $ejec,
            'metodos' => $metodos,
            'nombresMetodos' => favor_tiradas_metodos(),
        ]);
    }

    if ($accion === 'filas') {
        $filtros = [
            'revisar' => "t.Vinculo='revisar'",
            'incompletas' => "t.Estado='incompleta'",
            'pendientes' => "t.Estado='pendiente'",
            'manuales' => "t.Vinculo='manual'",
            'todas' => '1=1',
        ];
        $filtro = (string)($_GET['filtro'] ?? 'revisar');
        $where = $filtros[$filtro] ?? $filtros['revisar'];
        $pagina = max(1, (int)($_GET['pagina'] ?? 1));
        $porPagina = 50;
        $offset = ($pagina - 1) * $porPagina;
        $total = (int)$db->query("SELECT COUNT(*) FROM TiradaEstadistica t WHERE $where")->fetch_row()[0];
        $stmt = $db->prepare("SELECT t.ID, t.Fuente, t.OrigenID, t.UsuarioID, t.JugadorID, t.PersonajeID, t.Metodo, t.Estado, t.Vinculo,
                t.LanzadaEn, t.ElegidaEn, t.DiaChile, t.NombreVisible, t.Dados, t.Reroll, t.Cambiado, t.V1, t.V2, t.V3, t.V4, t.V5, t.V6,
                t.Total, t.Promedio, t.Maximo, t.Minimo, t.SumaMods, t.Nota,
                u.Username, j.Nombre AS JugadorNombre, p.Nombre AS PersonajeNombre
            FROM TiradaEstadistica t
            LEFT JOIN Usuario u ON u.ID = t.UsuarioID
            LEFT JOIN Jugador j ON j.ID = t.JugadorID
            LEFT JOIN Personaje p ON p.ID = t.PersonajeID
            WHERE $where ORDER BY t.LanzadaEn DESC, t.ID DESC LIMIT ? OFFSET ?");
        $stmt->bind_param('ii', $porPagina, $offset);
        $stmt->execute();
        $filas = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        foreach ($filas as &$f) {
            $f['Dados'] = json_decode((string)$f['Dados'], true);
            $f['Reroll'] = json_decode((string)$f['Reroll'], true);
        }
        unset($f);
        $cuentas = [];
        if ($pagina === 1) {
            $cuentas = $db->query('SELECT u.ID, u.Username, u.Activo, j.ID AS JugadorID, j.Nombre AS JugadorNombre FROM Usuario u LEFT JOIN Jugador j ON j.ID = u.Jugador ORDER BY j.Nombre, u.Username')->fetch_all(MYSQLI_ASSOC);
        }
        ta_out(['ok' => true, 'filas' => $filas, 'total' => $total, 'pagina' => $pagina, 'porPagina' => $porPagina, 'cuentas' => $cuentas]);
    }

    if ($accion === 'ejecucion') {
        $run = favor_tiradas_ejecucion($db, (int)($_GET['id'] ?? 0));
        if (!$run) ta_out(['ok' => false, 'error' => 'Esa ejecución no existe.'], 404);
        ta_out(['ok' => true, 'ejecucion' => ta_run($run)]);
    }

    if ($accion === 'iniciar') {
        $modo = (string)($input['modo'] ?? '');
        if (!in_array($modo, ['simulacion', 'recuperacion', 'sincronizacion'], true)) ta_out(['ok' => false, 'error' => 'Modo desconocido.'], 400);
        $enCurso = $db->query("SELECT ID FROM TiradaSincronizacion WHERE Estado='en-curso' AND Modo<>'simulacion' AND Actualizado > NOW() - INTERVAL " . FAVOR_TIRADAS_INTERRUMPIDA . " SECOND LIMIT 1")->fetch_row();
        if ($enCurso && $modo !== 'simulacion') ta_out(['ok' => false, 'error' => 'Ya hay una importación en curso (n.º ' . (int)$enCurso[0] . '). Espera a que termine o reanúdala.'], 409);
        $id = favor_tiradas_iniciar($db, $modo, $autor, count(favor_tiradas_fuente_diaria()));
        ta_out(['ok' => true, 'ejecucion' => ta_run(favor_tiradas_lote($db, $id))]);
    }

    if ($accion === 'lote') {
        ta_out(['ok' => true, 'ejecucion' => ta_run(favor_tiradas_lote($db, (int)($input['id'] ?? 0)))]);
    }

    if ($accion === 'vincular') {
        $r = favor_tiradas_vincular($db, (int)($input['fila'] ?? 0), (int)($input['usuario'] ?? 0), (string)($input['personaje'] ?? ''), $autor);
        ta_out($r);
    }
} catch (RuntimeException $e) {
    ta_out(['ok' => false, 'error' => $e->getMessage()], 409);
} catch (Throwable $e) {
    error_log('Archivo de Tiradas (admin): ' . $e->getMessage());
    ta_out(['ok' => false, 'error' => 'Error interno: ' . $e->getMessage()], 500);
}
ta_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
