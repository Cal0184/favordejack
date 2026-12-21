<?php
declare(strict_types=1);

/*
 * Tarot de Per-Favore · API JSON ({ok, …} o {ok:false, error}).
 *
 * GET  ?accion=estado                      cuenta, personajes propios, CSRF, fecha de Bonfyr
 * GET  ?accion=diario[&personaje=ID]       lista del diario (resúmenes)
 * GET  ?accion=lectura&id=N                una lectura completa (instantánea)
 * GET  ?accion=dia&personaje=ID            carta del día ya fijada (o null)
 * POST accion=guardar   {lectura, personaje}
 * POST accion=notas     {id, notas}
 * POST accion=favorita  {id, favorita}
 * POST accion=borrar    {id}
 * POST accion=importar  {lecturas: [...]}  (pasar el diario local a la cuenta)
 * POST accion=dia       {personaje, carta, invertida, arte}  (la primera del día gana)
 *
 * Todo es privado por cuenta: nadie lee ni cambia el diario de otra cuenta, ni
 * siquiera el admin. Un personaje solo se usa si la cuenta puede editarlo
 * (favor_personaje_puede_editar) y su ID pasa por favor_personaje_resolver.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/personaje.php';
require_once __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function tarot_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$entrada = [];
if ($metodo === 'POST') {
    $raw = (string)file_get_contents('php://input', false, null, 0, 2_000_000);
    $entrada = json_decode($raw, true);
    if (!is_array($entrada)) tarot_out(['ok' => false, 'error' => 'Petición no válida.'], 400);
}
$accion = (string)($metodo === 'POST' ? ($entrada['accion'] ?? '') : ($_GET['accion'] ?? 'estado'));

favor_session_start();
try {
    $user = $metodo === 'POST' ? favor_current_user(true) : favor_current_user();
    $csrf = $user ? favor_csrf() : '';
    if ($metodo === 'POST') {
        if (!$user) tarot_out(['ok' => false, 'error' => 'Inicia sesión para guardar en tu cuenta. Sin sesión, el diario se guarda solo en este navegador.'], 401);
        favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
    }
} catch (Throwable $e) {
    favor_session_close();
    tarot_out(['ok' => false, 'error' => $e->getMessage()], $metodo === 'POST' ? 403 : 503);
}
favor_session_close(); // libera la sesión: el resto no la necesita

if ($accion === 'estado') {
    $out = ['ok' => true, 'hoy' => tarot_hoy(), 'zona' => TAROT_ZONA, 'usuario' => null, 'personajes' => [], 'csrf' => ''];
    if ($user) {
        $out['usuario'] = ['nombre' => (string)$user['displayName'], 'admin' => ($user['role'] ?? '') === 'admin'];
        $out['csrf'] = $csrf;
        try {
            $db = favor_db();
            $sql = 'SELECT p.ID, p.Nombre, p.PortraitUrl, p.IconUrl FROM Personaje p WHERE p.Jugador = ? AND p.Activo = 1 AND '
                . favor_personaje_sql_vigente($db, 'p') . ' ORDER BY p.Orden, p.Nombre LIMIT 40';
            $st = $db->prepare($sql);
            $jug = (string)$user['playerId'];
            $st->bind_param('s', $jug);
            $st->execute();
            foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $r) {
                $out['personajes'][] = ['id' => (string)$r['ID'], 'nombre' => (string)$r['Nombre']];
            }
            $st->close();
        } catch (Throwable $e) {
            error_log('Tarot estado: ' . $e->getMessage());
            $out['avisoPersonajes'] = 'No se pudo leer la lista de personajes.';
        }
    }
    tarot_out($out);
}

if (!$user) tarot_out(['ok' => false, 'error' => 'Inicia sesión para ver el diario de tu cuenta.'], 401);
$uid = (int)$user['id'];

/** El personaje existe pero esta cuenta no puede usarlo: se responde 403. */
final class TarotProhibido extends InvalidArgumentException {}

/** Personaje de la petición: '' (ninguno) o un ID que la cuenta puede usar. Devuelve [id, nombre]. */
function tarot_personaje(array $user, mixed $id): array
{
    $id = trim((string)(is_scalar($id) ? $id : ''));
    if ($id === '') return ['', ''];
    if (!favor_personaje_id_valido($id)) throw new InvalidArgumentException('Personaje no válido.');
    $db = favor_db();
    $p = favor_personaje_obtener($db, $id);
    if (!$p) throw new InvalidArgumentException('Ese personaje no existe.');
    if (!favor_personaje_puede_editar($user, $p)) throw new TarotProhibido('Ese personaje no es tuyo.');
    return [(string)$p['ID'], (string)$p['Nombre']];
}

try {
    switch ($accion) {
        case 'diario': {
            $filtro = isset($_GET['personaje']) && $_GET['personaje'] !== '' ? tarot_personaje($user, $_GET['personaje'])[0] : null;
            $data = tarot_cargar($uid);
            $lista = [];
            foreach (array_reverse($data['lecturas']) as $l) {
                if ($filtro !== null && $l['personaje'] !== $filtro) continue;
                $lista[] = tarot_resumen($l);
            }
            tarot_out(['ok' => true, 'lecturas' => $lista]);
        }
        case 'lectura': {
            $id = (int)($_GET['id'] ?? 0);
            foreach (tarot_cargar($uid)['lecturas'] as $l) {
                if ((int)$l['id'] === $id) tarot_out(['ok' => true, 'lectura' => $l]);
            }
            tarot_out(['ok' => false, 'error' => 'Esa lectura no existe en tu diario.'], 404);
        }
        case 'dia': {
            if ($metodo === 'GET') {
                [$pj] = tarot_personaje($user, $_GET['personaje'] ?? '');
                $hoy = tarot_hoy();
                $data = tarot_cargar($uid);
                tarot_out(['ok' => true, 'hoy' => $hoy, 'carta' => $data['dias'][$pj . '|' . $hoy] ?? null]);
            }
            [$pj, $pjNombre] = tarot_personaje($user, $entrada['personaje'] ?? '');
            $carta = tarot_id_carta($entrada['carta'] ?? '');
            if ($carta === '') throw new InvalidArgumentException('Carta no válida.');
            $hoy = tarot_hoy();
            $nueva = [
                'carta' => $carta, 'invertida' => !empty($entrada['invertida']),
                'arte' => tarot_texto($entrada['arte'] ?? '', 160), 'fecha' => $hoy,
                'personaje' => $pj, 'personajeNombre' => $pjNombre, 'creada' => date('c'),
            ];
            $guardada = tarot_modificar($uid, static function (array &$d) use ($pj, $hoy, $nueva): array {
                $clave = $pj . '|' . $hoy;
                if (!isset($d['dias'][$clave])) $d['dias'][$clave] = $nueva;
                // Se conservan las 400 cartas del día más recientes de la cuenta (la lectura completa va al diario).
                if (count($d['dias']) > 400) $d['dias'] = array_slice($d['dias'], -400, null, true);
                return $d['dias'][$clave];
            });
            tarot_out(['ok' => true, 'hoy' => $hoy, 'carta' => $guardada, 'yaExistia' => $guardada['carta'] !== $carta || $guardada['invertida'] !== $nueva['invertida']]);
        }
        case 'guardar': {
            [$pj, $pjNombre] = tarot_personaje($user, $entrada['personaje'] ?? '');
            $datos = tarot_limpiar_lectura($entrada['lectura'] ?? null);
            $notas = tarot_texto($entrada['notas'] ?? '', TAROT_MAX_NOTAS);
            $res = tarot_modificar($uid, static function (array &$d) use ($pj, $pjNombre, $datos, $notas): array {
                if (count($d['lecturas']) >= TAROT_MAX_LECTURAS) {
                    throw new RangeException('Tu diario llegó a ' . TAROT_MAX_LECTURAS . ' lecturas. Borra alguna antigua para guardar más.');
                }
                $id = ++$d['contador'];
                $l = ['id' => $id, 'creada' => date('c'), 'personaje' => $pj, 'personajeNombre' => $pjNombre,
                      'favorita' => false, 'notas' => $notas, 'datos' => $datos];
                $d['lecturas'][] = $l;
                return tarot_resumen($l);
            });
            tarot_out(['ok' => true, 'lectura' => $res]);
        }
        case 'notas':
        case 'favorita': {
            $id = (int)($entrada['id'] ?? 0);
            $res = tarot_modificar($uid, static function (array &$d) use ($id, $accion, $entrada): ?array {
                foreach ($d['lecturas'] as &$l) {
                    if ((int)$l['id'] !== $id) continue;
                    if ($accion === 'notas') $l['notas'] = tarot_texto($entrada['notas'] ?? '', TAROT_MAX_NOTAS);
                    else $l['favorita'] = !empty($entrada['favorita']);
                    $l['editada'] = date('c');
                    return tarot_resumen($l);
                }
                return null;
            });
            if (!$res) tarot_out(['ok' => false, 'error' => 'Esa lectura no existe en tu diario.'], 404);
            tarot_out(['ok' => true, 'lectura' => $res]);
        }
        case 'borrar': {
            $id = (int)($entrada['id'] ?? 0);
            $ok = tarot_modificar($uid, static function (array &$d) use ($id): bool {
                $antes = count($d['lecturas']);
                $d['lecturas'] = array_values(array_filter($d['lecturas'], static fn($l) => (int)$l['id'] !== $id));
                return count($d['lecturas']) < $antes;
            });
            if (!$ok) tarot_out(['ok' => false, 'error' => 'Esa lectura no existe en tu diario.'], 404);
            tarot_out(['ok' => true]);
        }
        case 'importar': {
            $lista = array_slice(is_array($entrada['lecturas'] ?? null) ? $entrada['lecturas'] : [], 0, 200);
            $limpias = [];
            foreach ($lista as $l) {
                if (!is_array($l)) continue;
                try {
                    [$pj, $pjNombre] = tarot_personaje($user, $l['personaje'] ?? '');
                } catch (InvalidArgumentException) {
                    [$pj, $pjNombre] = ['', ''];
                }
                try {
                    $limpias[] = ['personaje' => $pj, 'personajeNombre' => $pjNombre, 'favorita' => !empty($l['favorita']),
                        'notas' => tarot_texto($l['notas'] ?? '', TAROT_MAX_NOTAS), 'datos' => tarot_limpiar_lectura($l['datos'] ?? null),
                        'creada' => preg_match('/^\d{4}-\d{2}-\d{2}T[\d:+\-.Z]+$/', (string)($l['creada'] ?? '')) ? (string)$l['creada'] : date('c')];
                } catch (InvalidArgumentException) {
                    continue;
                }
            }
            $n = tarot_modificar($uid, static function (array &$d) use ($limpias): int {
                $n = 0;
                foreach ($limpias as $l) {
                    if (count($d['lecturas']) >= TAROT_MAX_LECTURAS) break;
                    $d['lecturas'][] = ['id' => ++$d['contador']] + $l;
                    $n++;
                }
                usort($d['lecturas'], static fn($a, $b) => strcmp($a['creada'], $b['creada']) ?: $a['id'] <=> $b['id']);
                return $n;
            });
            tarot_out(['ok' => true, 'importadas' => $n]);
        }
    }
    tarot_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
} catch (InvalidArgumentException | RangeException $e) {
    tarot_out(['ok' => false, 'error' => $e->getMessage()], $e instanceof TarotProhibido ? 403 : 400);
} catch (Throwable $e) {
    error_log('Tarot API: ' . $e->getMessage());
    tarot_out(['ok' => false, 'error' => 'No se pudo completar la operación del Tarot.'], 500);
}
