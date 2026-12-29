<?php
declare(strict_types=1);

/*
 * Fusión de personajes duplicados (fase 4 del plan).
 *
 * Une dos filas de Personaje que son el mismo personaje (los «gemelos» de
 * la Banca y Archivos): la fila ORIGEN pasa todo lo suyo a la fila DESTINO.
 *
 * Reglas del dueño (docs/PLAN-IMPLEMENTACION.md, principios):
 *   - Los saldos nunca se suman: el DM elige cuál vale. Si cambia, queda un
 *     movimiento de corrección en la Banca.
 *   - Nada se borra. La fila origen se queda, marcada con FusionadoEn, y su
 *     ID sigue funcionando gracias a PersonajeAlias.
 *   - Diario recuperable entre SQL y JSON (tabla PersonajeFusion): primero
 *     se copian los JSON a respaldos/fusiones/<id>/, después una sola
 *     transacción SQL y luego los JSON, uno por uno y con candado. Si algo
 *     falla a mitad, la fusión queda «pendiente» y se puede reanudar o
 *     deshacer.
 *   - Deshacer solo devuelve lo que sigue igual que lo dejó la fusión. Lo
 *     que alguien cambió después NO se pisa: se informa.
 *   - Solo el admin, solo pares marcados «mismo» en Identidad de personajes,
 *     y nunca durante la visita de un jugador.
 *   - Con el historial de versiones (esquema 6): las versiones del origen se
 *     quedan con su ID (no se mueven ni se borran); no se fusiona un origen
 *     con misiones ligadas a una de sus versiones; los cambios del destino
 *     quedan en el registro de correcciones de su versión actual (no crean
 *     versión nueva). Solo se deshacen las fusiones hechas ya con versiones.
 */

require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/estado.php';
require_once __DIR__ . '/esquema.php';
require_once __DIR__ . '/respaldo.php';
require_once __DIR__ . '/compras.php';
require_once __DIR__ . '/versiones.php';

const FAVOR_FUSION_LOCK = 'bonfyr_fusion';
const FAVOR_FUSION_VERSION = 4;

/** Archivos JSON con IDs de personaje (los mismos que cuenta Identidad). */
const FAVOR_FUSION_JSON = [
    'compras' => 'tiendas/compras.json',
    'pedidos' => 'tiendas/emporio/data/pedidos.json',
    'descuentos' => 'tiendas/descuentos.json',
    'cronicas' => 'cronicas/data/cronicas.json',
];

/** Tablas cuyas filas pasan del origen al destino: tabla => [clave, columna]. */
const FAVOR_FUSION_TABLAS = [
    'Movimiento' => ['ID', 'Personaje'],
    'InventarioItem' => ['ID', 'PersonajeID'],
    'GremioOferta' => ['ID', 'PersonajeID'],
    'GremioRegistro' => ['ID', 'PersonajeID'],
    'GremioAlmacen' => ['ID', 'ProcedenciaPersonaje'],
];

/** Campos de texto del destino que se rellenan con los del origen solo si están vacíos. */
const FAVOR_FUSION_RELLENAR = ['Descripcion', 'Notas', 'IconUrl', 'PortraitUrl'];

/** Lugar en la Banca (se toma entero de una de las dos filas). */
const FAVOR_FUSION_BANCA = ['Jugador', 'JugadorOriginal', 'Activo', 'Orden'];

function favor_fusion_disponible(mysqli $db): bool
{
    return favor_esquema_version($db) >= FAVOR_FUSION_VERSION;
}

function favor_fusion_raiz(): string
{
    return favor_backup_root();
}

/* ---------- lectura ---------- */

function favor_fusion_q(mysqli $db, string $sql, array $params = []): mysqli_stmt
{
    $stmt = $db->prepare($sql);
    if ($params) $stmt->bind_param(str_repeat('s', count($params)), ...array_map('strval', $params));
    $stmt->execute();
    return $stmt;
}

function favor_fusion_una(mysqli $db, string $sql, array $params = []): ?array
{
    $stmt = favor_fusion_q($db, $sql, $params);
    $row = $stmt->get_result()->fetch_assoc() ?: null;
    $stmt->close();
    return $row;
}

function favor_fusion_todas(mysqli $db, string $sql, array $params = []): array
{
    $stmt = favor_fusion_q($db, $sql, $params);
    $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
    $stmt->close();
    return $rows;
}

function favor_fusion_tabla_existe(mysqli $db, string $tabla): bool
{
    return (bool)favor_fusion_una($db, 'SELECT 1 AS ok FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1', [$tabla]);
}

/** Huella de una fila sin las columnas de fecha automática (cambian solas). */
function favor_fusion_huella(?array $fila, array $sin = ['ID', 'PersonajeID', 'Creado', 'Actualizado']): string
{
    if ($fila === null) return '';
    foreach ($sin as $c) unset($fila[$c]);
    ksort($fila);
    return sha1((string)json_encode(array_map(static fn($v) => $v === null ? null : (string)$v, $fila), JSON_UNESCAPED_UNICODE));
}

function favor_fusion_personaje(mysqli $db, string $id, bool $bloquear = false): ?array
{
    return favor_fusion_una($db, 'SELECT * FROM Personaje WHERE ID=? LIMIT 1' . ($bloquear ? ' FOR UPDATE' : ''), [$id]);
}

function favor_fusion_perfil(mysqli $db, string $id): ?array
{
    return favor_fusion_una($db, 'SELECT * FROM PersonajePerfil WHERE ID=? LIMIT 1', [$id]);
}

function favor_fusion_ficha(mysqli $db, string $id): ?array
{
    if (!favor_fusion_tabla_existe($db, 'PersonajeFicha')) return null;
    return favor_fusion_una($db, 'SELECT * FROM PersonajeFicha WHERE PersonajeID=? LIMIT 1', [$id]);
}

/** ¿Es este «jugador» uno de los grupos (NPC, Muertos, Personajes Fuera, Retirados)? */
function favor_fusion_es_grupo(mysqli $db, string $jugadorId): bool
{
    require_once __DIR__ . '/estado.php';
    $j = favor_fusion_una($db, 'SELECT Nombre FROM Jugador WHERE ID=? LIMIT 1', [$jugadorId]);
    return $j !== null && in_array(favor_estado_clave((string)$j['Nombre']), FAVOR_ESTADO_GRUPOS, true);
}

function favor_fusion_saldo(array $p): array
{
    return ['ppt' => (int)$p['Platino'], 'po' => (int)$p['Oro'], 'pl' => (int)$p['Plata'], 'pc' => (int)$p['Cobre']];
}

function favor_fusion_saldo_texto(array $s): string
{
    $t = [];
    foreach (['ppt' => 'ppt', 'po' => 'po', 'pl' => 'pp', 'pc' => 'pc'] as $k => $u) if ((int)$s[$k] !== 0) $t[] = (int)$s[$k] . ' ' . $u;
    return $t ? implode(', ', $t) : '0';
}

/** Decisión del DM para el par (de PersonajeFusionPropuesta), o null. */
function favor_fusion_decision(mysqli $db, string $a, string $b): ?array
{
    if (!favor_fusion_tabla_existe($db, 'PersonajeFusionPropuesta')) return null;
    [$x, $y] = strcmp($a, $b) < 0 ? [$a, $b] : [$b, $a];
    return favor_fusion_una($db, 'SELECT * FROM PersonajeFusionPropuesta WHERE PersonajeA=? AND PersonajeB=? LIMIT 1', [$x, $y]);
}

/** Un ID de fusión activo (no deshecho) en que participa $id, o null. */
function favor_fusion_activa(mysqli $db, string $id): ?array
{
    return favor_fusion_una($db, "SELECT * FROM PersonajeFusion WHERE (Origen=? OR Destino=?) AND Estado IN ('pendiente','completa') ORDER BY ID DESC LIMIT 1", [$id, $id]);
}

/**
 * Comprueba que el par se puede fusionar. Devuelve la lista de problemas
 * (vacía = se puede).
 */
function favor_fusion_impedimentos(mysqli $db, string $origen, string $destino): array
{
    $p = [];
    if (!favor_fusion_disponible($db)) return ['Falta aplicar la migración 004 (Panel del DM → Migraciones).'];
    if ($origen === '' || $destino === '' || $origen === $destino) return ['Elige dos personajes distintos.'];
    $o = favor_fusion_personaje($db, $origen);
    $d = favor_fusion_personaje($db, $destino);
    if (!$o || !$d) return ['Uno de los dos personajes no existe.'];
    if ($o['FusionadoEn'] !== null) $p[] = 'El origen ya está fusionado en otro personaje.';
    if ($d['FusionadoEn'] !== null) $p[] = 'El destino ya está fusionado en otro personaje: elige el que se conservó.';
    if (favor_personaje_resolver($db, $origen) !== $origen || favor_personaje_resolver($db, $destino) !== $destino) $p[] = 'Uno de los dos ya es un alias de otro personaje.';
    foreach ([$origen, $destino] as $id) {
        $f = favor_fusion_activa($db, $id);
        if ($f && $f['Estado'] === 'pendiente') $p[] = 'Hay una fusión pendiente (#' . (int)$f['ID'] . ') con este personaje: reanúdala o deshazla primero.';
    }
    if (favor_versiones_disponibles($db)) {
        // Una misión ligada a una versión del origen dejaría de encontrar su retrato
        // histórico si pasara al destino (la versión es del origen).
        $conVersion = favor_fusion_una($db, 'SELECT COUNT(*) AS n FROM MisionPersonaje WHERE PersonajeID=? AND VersionID IS NOT NULL', [$origen]);
        if ((int)($conVersion['n'] ?? 0) > 0) $p[] = '«' . $o['Nombre'] . '» tiene ' . (int)$conVersion['n'] . ' misión(es) ligadas a una de sus versiones históricas: esta fusión todavía no se puede hacer sin perderlas.';
    }
    $dec = favor_fusion_decision($db, $origen, $destino);
    if (!$dec || $dec['Decision'] !== 'mismo') $p[] = 'Primero marca el par como «el mismo personaje» en Identidad de personajes.';
    elseif ((string)$dec['Conservar'] !== $destino) $p[] = 'En Identidad de personajes elegiste conservar el otro ID: cámbialo allí o elige el otro sentido.';
    return array_values(array_unique($p));
}

/* ---------- vista previa ---------- */

/** Qué pasará si se fusiona: filas que se mueven, las que se quedan (choques) y elecciones posibles. */
function favor_fusion_vista_previa(mysqli $db, string $origen, string $destino): array
{
    $o = favor_fusion_personaje($db, $origen);
    $d = favor_fusion_personaje($db, $destino);
    if (!$o || !$d) throw new RuntimeException('Uno de los dos personajes no existe.');
    $mover = [];
    foreach (FAVOR_FUSION_TABLAS as $t => [$pk, $col]) {
        if (!favor_fusion_tabla_existe($db, $t)) continue;
        $mover[$t] = (int)(favor_fusion_una($db, "SELECT COUNT(*) AS n FROM `$t` WHERE `$col`=?", [$origen])['n'] ?? 0);
    }
    $plan = favor_fusion_plan_choques($db, $origen, $destino);
    $mover['MisionPersonaje'] = count($plan['misiones']);
    $mover['MisionPago'] = count($plan['pagos']);
    $mover['PersonajeRelacion'] = count($plan['relaciones']);
    $json = favor_fusion_json_contar($origen);
    return [
        'origen' => $o, 'destino' => $d,
        'perfil' => ['origen' => favor_fusion_perfil($db, $origen), 'destino' => favor_fusion_perfil($db, $destino)],
        'ficha' => ['origen' => favor_fusion_ficha($db, $origen) !== null, 'destino' => favor_fusion_ficha($db, $destino) !== null],
        'saldo' => ['origen' => favor_fusion_saldo($o), 'destino' => favor_fusion_saldo($d)],
        'mover' => $mover,
        'quedan' => $plan['quedan'],
        'json' => $json,
        'impedimentos' => favor_fusion_impedimentos($db, $origen, $destino),
    ];
}

/**
 * Filas con choque de clave única: no se pueden mover sin borrar algo, así
 * que se quedan en el origen (oculto) y se informa.
 */
function favor_fusion_plan_choques(mysqli $db, string $origen, string $destino): array
{
    $out = ['misiones' => [], 'pagos' => [], 'relaciones' => [], 'quedan' => []];
    if (favor_fusion_tabla_existe($db, 'MisionPersonaje')) {
        foreach (favor_fusion_todas($db, 'SELECT o.MisionID, (SELECT COUNT(*) FROM MisionPersonaje d WHERE d.MisionID=o.MisionID AND d.PersonajeID=?) AS choque FROM MisionPersonaje o WHERE o.PersonajeID=?', [$destino, $origen]) as $r) {
            if ((int)$r['choque'] > 0) $out['quedan'][] = 'Misión #' . (int)$r['MisionID'] . ': los dos ya estaban apuntados (queda una sola vez, la del destino).';
            else $out['misiones'][] = (int)$r['MisionID'];
        }
    }
    if (favor_fusion_tabla_existe($db, 'MisionPago')) {
        foreach (favor_fusion_todas($db, 'SELECT o.ID, o.MisionID, (SELECT COUNT(*) FROM MisionPago d WHERE d.MisionID=o.MisionID AND d.PersonajeID=?) AS choque FROM MisionPago o WHERE o.PersonajeID=?', [$destino, $origen]) as $r) {
            if ((int)$r['choque'] > 0) $out['quedan'][] = 'Pago de la misión #' . (int)$r['MisionID'] . ': los dos cobraron (el del origen queda en su historial; no se suma).';
            else $out['pagos'][] = (int)$r['ID'];
        }
    }
    if (favor_fusion_tabla_existe($db, 'PersonajeRelacion')) {
        foreach (favor_fusion_todas($db, 'SELECT ID, PersonajeA, PersonajeB FROM PersonajeRelacion WHERE PersonajeA=? OR PersonajeB=?', [$origen, $origen]) as $r) {
            $otro = (string)$r['PersonajeA'] === $origen ? (string)$r['PersonajeB'] : (string)$r['PersonajeA'];
            if ($otro === $destino || $otro === $origen) { $out['quedan'][] = 'Relación #' . (int)$r['ID'] . ' entre los dos gemelos: queda en el origen.'; continue; }
            $existe = favor_fusion_una($db, 'SELECT ID FROM PersonajeRelacion WHERE (PersonajeA=? AND PersonajeB=?) OR (PersonajeA=? AND PersonajeB=?) LIMIT 1', [$destino, $otro, $otro, $destino]);
            if ($existe) { $out['quedan'][] = 'Relación #' . (int)$r['ID'] . ': el destino ya tiene una relación con ese personaje (#' . (int)$existe['ID'] . ').'; continue; }
            $out['relaciones'][] = ['id' => (int)$r['ID'], 'col' => (string)$r['PersonajeA'] === $origen ? 'PersonajeA' : 'PersonajeB'];
        }
    }
    return $out;
}

/* ---------- diario ---------- */

function favor_fusion_leer(mysqli $db, int $id): ?array
{
    $f = favor_fusion_una($db, 'SELECT * FROM PersonajeFusion WHERE ID=? LIMIT 1', [$id]);
    if (!$f) return null;
    foreach (['Opciones', 'Antes', 'Cambios', 'Informe'] as $c) $f[$c] = json_decode((string)$f[$c], true) ?: [];
    return $f;
}

function favor_fusion_lista(mysqli $db, int $limite = 50): array
{
    if (!favor_fusion_disponible($db)) return [];
    return favor_fusion_todas($db, 'SELECT f.ID, f.Origen, f.Destino, f.Estado, f.Paso, f.Error, f.Autor, f.DeshechoPor, f.Creado, f.Actualizado, '
        . 'po.Nombre AS OrigenNombre, pd.Nombre AS DestinoNombre FROM PersonajeFusion f '
        . 'LEFT JOIN Personaje po ON po.ID=f.Origen LEFT JOIN Personaje pd ON pd.ID=f.Destino ORDER BY f.ID DESC LIMIT ' . max(1, $limite));
}

function favor_fusion_guardar(mysqli $db, int $id, array $campos): void
{
    $sets = [];
    $vals = [];
    foreach ($campos as $c => $v) {
        $sets[] = "`$c`=?";
        $vals[] = is_array($v) ? (string)json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : (string)$v;
    }
    $vals[] = (string)$id;
    favor_fusion_q($db, 'UPDATE PersonajeFusion SET ' . implode(',', $sets) . ' WHERE ID=?', $vals)->close();
}

/* ---------- archivos JSON ---------- */

function favor_fusion_json_ruta(string $clave): string
{
    return favor_fusion_raiz() . '/' . FAVOR_FUSION_JSON[$clave];
}

/** Lee, cambia y guarda un JSON con el mismo candado que usa su módulo (<archivo>.lock). */
function favor_fusion_json_cambiar(string $clave, callable $cambio): mixed
{
    $file = favor_fusion_json_ruta($clave);
    if (!is_file($file)) return null; // sin archivo: nada que cambiar
    $lock = @fopen($file . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de ' . FAVOR_FUSION_JSON[$clave] . '.');
    try {
        flock($lock, LOCK_EX);
        $data = json_decode((string)file_get_contents($file), true);
        if (!is_array($data)) throw new RuntimeException(FAVOR_FUSION_JSON[$clave] . ' no se puede leer: no se tocó.');
        $resultado = null;
        $nuevo = $cambio($data, $resultado);
        if ($nuevo !== $data) {
            $json = json_encode($nuevo, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
            if ($json === false || @file_put_contents($tmp, $json . ($clave === 'cronicas' ? "\n" : '')) === false || !@rename($tmp, $file)) {
                @unlink($tmp);
                throw new RuntimeException('No pude guardar ' . FAVOR_FUSION_JSON[$clave] . '. Revisa los permisos.');
            }
        }
        return $resultado;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function favor_fusion_json_huella(mixed $v): string
{
    return sha1((string)json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}

/** Cuántas referencias al origen hay en cada JSON (para la vista previa). */
function favor_fusion_json_contar(string $origen): array
{
    $n = [];
    foreach (FAVOR_FUSION_JSON as $clave => $_) {
        $file = favor_fusion_json_ruta($clave);
        $data = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
        $c = 0;
        if (is_array($data)) {
            if ($clave === 'compras' || $clave === 'pedidos') {
                foreach ($data as $r) if (is_array($r) && (string)($r['characterId'] ?? '') === $origen) $c++;
            } elseif ($clave === 'descuentos') {
                foreach ((array)($data['used'] ?? []) as $lista) if (is_array($lista) && array_key_exists($origen, $lista)) $c++;
                foreach ((array)($data['log'] ?? []) as $r) if (is_array($r) && (string)($r['characterId'] ?? '') === $origen) $c++;
            } else {
                foreach ((array)($data['events'] ?? []) as $e) foreach ((array)($e['characters'] ?? []) as $ch) if (is_array($ch) && (string)($ch['id'] ?? '') === $origen) $c++;
            }
        }
        $n[$clave] = $c;
    }
    return $n;
}

/**
 * Cambia origen → destino en una lista de registros con characterId.
 * Guarda la huella de cada registro tal como quedó, para deshacer solo si nadie lo tocó después.
 */
function favor_fusion_json_lista(array $lista, string $origen, string $destino, array &$cambios): array
{
    foreach ($lista as $i => $r) {
        if (!is_array($r) || (string)($r['characterId'] ?? '') !== $origen) continue;
        $r['characterId'] = $destino;
        $lista[$i] = $r;
        $cambios[] = ['huella' => favor_fusion_json_huella($r)];
    }
    return $lista;
}

/** Deshace en una lista: el registro con characterId=destino cuya huella coincide vuelve al origen. */
function favor_fusion_json_lista_deshacer(array $lista, string $origen, string $destino, array $cambios, array &$conflictos, string $donde): array
{
    $pendientes = [];
    foreach ($cambios as $c) $pendientes[(string)$c['huella']] = ($pendientes[(string)$c['huella']] ?? 0) + 1;
    foreach ($lista as $i => $r) {
        if (!is_array($r) || (string)($r['characterId'] ?? '') !== $destino) continue;
        $h = favor_fusion_json_huella($r);
        if (empty($pendientes[$h])) continue;
        $pendientes[$h]--;
        $r['characterId'] = $origen;
        $lista[$i] = $r;
    }
    $faltan = array_sum($pendientes);
    if ($faltan > 0) $conflictos[] = "$donde: $faltan registro(s) cambiaron o ya no existen después de la fusión; se dejaron como están.";
    return $lista;
}

/** Paso de archivos: cada JSON por separado, con candado. Idempotente (lo ya hecho no se repite). */
function favor_fusion_paso_json(mysqli $db, int $id, string $origen, string $destino, array $cambios): array
{
    foreach (array_keys(FAVOR_FUSION_JSON) as $clave) {
        $nuevos = favor_fusion_json_cambiar($clave, static function (array $data, &$hechos) use ($clave, $origen, $destino): array {
            $hechos = [];
            if ($clave === 'compras' || $clave === 'pedidos') return favor_fusion_json_lista($data, $origen, $destino, $hechos);
            if ($clave === 'descuentos') {
                foreach ((array)($data['used'] ?? []) as $tienda => $lista) {
                    if (!is_array($lista) || !array_key_exists($origen, $lista)) continue;
                    if (array_key_exists($destino, $lista)) {
                        $hechos[] = ['tienda' => (string)$tienda, 'choque' => true];
                        continue; // los dos ya lo usaron: el del origen se queda (no se pierde)
                    }
                    $data['used'][$tienda][$destino] = $lista[$origen];
                    unset($data['used'][$tienda][$origen]);
                    $hechos[] = ['tienda' => (string)$tienda, 'valor' => $lista[$origen]];
                }
                if (isset($data['log']) && is_array($data['log'])) {
                    $log = [];
                    $data['log'] = favor_fusion_json_lista($data['log'], $origen, $destino, $log);
                    foreach ($log as $l) $hechos[] = $l + ['log' => true];
                }
                return $data;
            }
            // Crónicas: en cada evento, el origen pasa a ser el destino (si el destino ya estaba, se queda una vez).
            foreach ((array)($data['events'] ?? []) as $i => $e) {
                if (!is_array($e) || !is_array($e['characters'] ?? null)) continue;
                $antes = $e;
                $ids = array_map(static fn($c) => is_array($c) ? (string)($c['id'] ?? '') : '', $e['characters']);
                if (!in_array($origen, $ids, true)) continue;
                if (in_array($destino, $ids, true)) { $hechos[] = ['evento' => (string)($e['id'] ?? $i), 'choque' => true]; continue; }
                foreach ($e['characters'] as $k => $c) if (is_array($c) && (string)($c['id'] ?? '') === $origen) $e['characters'][$k]['id'] = $destino;
                $data['events'][$i] = $e;
                $hechos[] = ['evento' => (string)($e['id'] ?? $i), 'antes' => favor_fusion_json_huella($antes), 'despues' => favor_fusion_json_huella($e)];
            }
            return $data;
        });
        if ($nuevos) {
            $cambios['json'][$clave] = array_merge($cambios['json'][$clave] ?? [], $nuevos);
            favor_fusion_guardar($db, $id, ['Cambios' => $cambios, 'Paso' => 'json-' . $clave]);
        }
    }
    return $cambios;
}

/** Deshace los JSON. Devuelve los conflictos (lo que no se devolvió porque cambió después). */
function favor_fusion_json_deshacer(string $origen, string $destino, array $cambios): array
{
    $conflictos = [];
    foreach ((array)($cambios['json'] ?? []) as $clave => $lista) {
        if (!isset(FAVOR_FUSION_JSON[$clave]) || !$lista) continue;
        $nombre = FAVOR_FUSION_JSON[$clave];
        if (!is_file(favor_fusion_json_ruta($clave))) { $conflictos[] = "$nombre ya no existe: no se devolvió nada."; continue; }
        favor_fusion_json_cambiar($clave, static function (array $data, &$r) use ($clave, $lista, $origen, $destino, $nombre, &$conflictos): array {
            if ($clave === 'compras' || $clave === 'pedidos') return favor_fusion_json_lista_deshacer($data, $origen, $destino, $lista, $conflictos, $nombre);
            if ($clave === 'descuentos') {
                $log = array_values(array_filter($lista, static fn($c) => !empty($c['log'])));
                if ($log && is_array($data['log'] ?? null)) $data['log'] = favor_fusion_json_lista_deshacer($data['log'], $origen, $destino, $log, $conflictos, $nombre . ' (historial)');
                foreach ($lista as $c) {
                    if (!empty($c['log']) || !empty($c['choque'])) continue;
                    $t = (string)$c['tienda'];
                    $actual = $data['used'][$t] ?? null;
                    if (!is_array($actual) || !array_key_exists($destino, $actual) || $actual[$destino] !== $c['valor'] || array_key_exists($origen, $actual)) {
                        $conflictos[] = "$nombre: el descuento de «{$t}» cambió después de la fusión; se dejó como está.";
                        continue;
                    }
                    $data['used'][$t][$origen] = $actual[$destino];
                    unset($data['used'][$t][$destino]);
                }
                return $data;
            }
            foreach ($lista as $c) {
                if (!empty($c['choque'])) continue;
                $hecho = false;
                foreach ((array)($data['events'] ?? []) as $i => $e) {
                    if (!is_array($e) || (string)($e['id'] ?? $i) !== (string)$c['evento']) continue;
                    if (favor_fusion_json_huella($e) !== $c['despues']) break;
                    foreach ($e['characters'] as $k => $ch) if (is_array($ch) && (string)($ch['id'] ?? '') === $destino) $e['characters'][$k]['id'] = $origen;
                    $data['events'][$i] = $e;
                    $hecho = true;
                    break;
                }
                if (!$hecho) $conflictos[] = "$nombre: el evento «{$c['evento']}» cambió después de la fusión; se dejó como está.";
            }
            return $data;
        });
    }
    return $conflictos;
}

/* ---------- PDF de la ficha ---------- */

/** PDF de la ficha de un personaje (ruta relativa a la raíz) o ''. */
function favor_fusion_pdf(string $id): string
{
    $dir = favor_fusion_raiz() . '/archivosdelgremio/fichas';
    $safe = (string)preg_replace('~[^A-Za-z0-9_-]~', '_', $id);
    foreach (array_merge(glob($dir . '/' . $safe . '-*.pdf') ?: [], is_file($dir . '/' . $safe . '.pdf') ? [$dir . '/' . $safe . '.pdf'] : []) as $f) {
        if (basename($f) === $safe . '.pdf' || preg_match('~^' . preg_quote($safe, '~') . '-[a-f0-9]{24}\.pdf$~', basename($f))) {
            return substr($f, strlen(favor_fusion_raiz()) + 1);
        }
    }
    return '';
}

function favor_fusion_pdf_nuevo(string $id): string
{
    return 'archivosdelgremio/fichas/' . preg_replace('~[^A-Za-z0-9_-]~', '_', $id) . '-' . bin2hex(random_bytes(12)) . '.pdf';
}

/** El PDF sigue a la ficha: lista de renombres [de, a] hechos. */
function favor_fusion_paso_pdf(string $origen, string $destino, string $ficha): array
{
    $hechos = [];
    $raiz = favor_fusion_raiz() . '/';
    $po = favor_fusion_pdf($origen);
    $pd = favor_fusion_pdf($destino);
    $mover = [];
    if ($ficha === 'movida' && $po !== '' && $pd === '') $mover[] = [$po, favor_fusion_pdf_nuevo($destino)];
    if ($ficha === 'intercambiada') {
        if ($po !== '') $mover[] = [$po, favor_fusion_pdf_nuevo($destino)];
        if ($pd !== '') $mover[] = [$pd, favor_fusion_pdf_nuevo($origen)];
    }
    foreach ($mover as [$de, $a]) {
        if (@rename($raiz . $de, $raiz . $a)) $hechos[] = [$de, $a];
    }
    return $hechos;
}

/* ---------- fusionar ---------- */

/**
 * Fusiona $origen en $destino. $opciones:
 *   saldo  'destino'|'origen'  cuál vale (nunca se suman)
 *   banca  'destino'|'origen'  de qué fila sale el lugar en la Banca (jugador, grupo, visible, orden)
 *   perfil 'destino'|'origen'  expediente de Archivos si los dos tienen
 *   ficha  'destino'|'origen'  ficha importada si los dos tienen
 * Devuelve el ID del diario. Lanza excepción si no se pudo (y nada cambió).
 */
function favor_fusion_ejecutar(mysqli $db, string $origen, string $destino, array $opciones, string $autor): int
{
    $op = [];
    foreach (['saldo', 'banca', 'perfil', 'ficha'] as $k) $op[$k] = ($opciones[$k] ?? 'destino') === 'origen' ? 'origen' : 'destino';

    $lock = favor_fusion_una($db, 'SELECT GET_LOCK(?, 5) AS ok', [FAVOR_FUSION_LOCK]);
    if ((int)($lock['ok'] ?? 0) !== 1) throw new RuntimeException('Hay otra fusión en curso. Espera un momento.');
    try {
        $imp = favor_fusion_impedimentos($db, $origen, $destino);
        if ($imp) throw new RuntimeException(implode(' ', $imp));

        // 1. Lo que había antes (para el diario y para deshacer).
        $antes = [
            'origen' => favor_fusion_personaje($db, $origen),
            'destino' => favor_fusion_personaje($db, $destino),
            'perfilOrigen' => favor_fusion_perfil($db, $origen),
            'perfilDestino' => favor_fusion_perfil($db, $destino),
            'fichaOrigen' => favor_fusion_ficha($db, $origen),
            'fichaDestino' => favor_fusion_ficha($db, $destino),
            'json' => [],
        ];
        foreach (FAVOR_FUSION_JSON as $clave => $rel) {
            $f = favor_fusion_json_ruta($clave);
            $antes['json'][$clave] = is_file($f) ? sha1_file($f) : '';
        }
        $vacio = json_encode([]);
        favor_fusion_q($db, "INSERT INTO PersonajeFusion (Origen, Destino, Estado, Paso, Opciones, Antes, Cambios, Informe, Autor) VALUES (?,?,'pendiente','inicio',?,?,?,?,?)", [
            $origen, $destino, json_encode($op), json_encode($antes, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $vacio, $vacio, mb_substr($autor, 0, 100, 'UTF-8'),
        ])->close();
        $id = (int)$db->insert_id;

        // 2. Copia de los JSON antes de tocarlos (respaldos/ es privada).
        $dir = favor_backup_dir() . '/fusiones/' . $id;
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            favor_fusion_guardar($db, $id, ['Estado' => 'fallida', 'Error' => 'No pude crear respaldos/fusiones/. Nada cambió.']);
            throw new RuntimeException('No pude crear la carpeta respaldos/fusiones/. Nada cambió.');
        }
        foreach (FAVOR_FUSION_JSON as $clave => $rel) {
            $f = favor_fusion_json_ruta($clave);
            if (is_file($f) && !@copy($f, $dir . '/' . basename($rel))) {
                favor_fusion_guardar($db, $id, ['Estado' => 'fallida', 'Error' => 'No pude copiar ' . $rel . '. Nada cambió.']);
                throw new RuntimeException('No pude copiar ' . $rel . ' a respaldos/fusiones/. Nada cambió.');
            }
        }
        favor_fusion_guardar($db, $id, ['Paso' => 'respaldo']);

        // 3. Base de datos: todo o nada.
        try {
            $cambios = favor_fusion_paso_sql($db, $id, $origen, $destino, $op, $antes, $autor);
        } catch (Throwable $e) {
            favor_fusion_guardar($db, $id, ['Estado' => 'fallida', 'Error' => mb_substr('Base de datos: ' . $e->getMessage() . ' (no cambió nada)', 0, 500, 'UTF-8')]);
            throw new RuntimeException('La fusión no se hizo (la base quedó como estaba): ' . $e->getMessage(), 0, $e);
        }

        // 4. Archivos. Si falla, queda «pendiente» para reanudar o deshacer.
        favor_fusion_completar($db, $id, $origen, $destino, $cambios);
        return $id;
    } finally {
        favor_fusion_q($db, 'SELECT RELEASE_LOCK(?)', [FAVOR_FUSION_LOCK])->close();
    }
}

/** Una transacción: mueve las filas, aplica las elecciones, crea el alias y marca el origen. */
function favor_fusion_paso_sql(mysqli $db, int $id, string $origen, string $destino, array $op, array $antes, string $autor): array
{
    $cambios = ['tablas' => [], 'misiones' => [], 'relaciones' => [], 'perfil' => '', 'ficha' => '', 'rellenos' => [], 'banca' => null, 'saldo' => null, 'pdf' => [], 'json' => [], 'quedan' => []];
    $db->begin_transaction();
    try {
        $o = favor_fusion_personaje($db, $origen, true);
        $d = favor_fusion_personaje($db, $destino, true);
        if (!$o || !$d || $o['FusionadoEn'] !== null || $d['FusionadoEn'] !== null) throw new RuntimeException('Los personajes cambiaron mientras tanto. Vuelve a cargar la página.');

        foreach (FAVOR_FUSION_TABLAS as $t => [$pk, $col]) {
            if (!favor_fusion_tabla_existe($db, $t)) continue;
            $ids = array_map(static fn($r) => (string)$r[$pk], favor_fusion_todas($db, "SELECT `$pk` FROM `$t` WHERE `$col`=? FOR UPDATE", [$origen]));
            if (!$ids) continue;
            favor_fusion_q($db, "UPDATE `$t` SET `$col`=? WHERE `$col`=?", [$destino, $origen])->close();
            $cambios['tablas'][$t] = $ids;
        }
        $plan = favor_fusion_plan_choques($db, $origen, $destino);
        $cambios['quedan'] = $plan['quedan'];
        foreach ($plan['misiones'] as $m) favor_fusion_q($db, 'UPDATE MisionPersonaje SET PersonajeID=? WHERE MisionID=? AND PersonajeID=?', [$destino, $m, $origen])->close();
        $cambios['misiones'] = $plan['misiones'];
        foreach ($plan['pagos'] as $p) favor_fusion_q($db, 'UPDATE MisionPago SET PersonajeID=? WHERE ID=? AND PersonajeID=?', [$destino, $p, $origen])->close();
        if ($plan['pagos']) $cambios['tablas']['MisionPago'] = array_map('strval', $plan['pagos']);
        foreach ($plan['relaciones'] as $r) favor_fusion_q($db, "UPDATE PersonajeRelacion SET `{$r['col']}`=? WHERE ID=?", [$destino, $r['id']])->close();
        $cambios['relaciones'] = $plan['relaciones'];

        // Expediente (PersonajePerfil) y ficha importada (PersonajeFicha).
        foreach ([['perfil', 'PersonajePerfil', 'ID', $antes['perfilOrigen'], $antes['perfilDestino']], ['ficha', 'PersonajeFicha', 'PersonajeID', $antes['fichaOrigen'], $antes['fichaDestino']]] as [$k, $t, $pk, $fo, $fd]) {
            if ($fo && !$fd) {
                favor_fusion_q($db, "UPDATE `$t` SET `$pk`=? WHERE `$pk`=?", [$destino, $origen])->close();
                $cambios[$k] = 'movida';
            } elseif ($fo && $fd && $op[$k] === 'origen') {
                favor_fusion_intercambiar($db, $t, $pk, $origen, $destino, $fo, $fd);
                $cambios[$k] = 'intercambiada';
            }
        }

        // Datos de la fila: rellenar vacíos del destino; lugar en la Banca si se eligió el del origen.
        $sets = [];
        $vals = [];
        foreach (FAVOR_FUSION_RELLENAR as $c) {
            if (trim((string)($d[$c] ?? '')) === '' && trim((string)($o[$c] ?? '')) !== '') {
                $sets[] = "`$c`=?";
                $vals[] = (string)$o[$c];
                $cambios['rellenos'][$c] = ['antes' => $d[$c], 'despues' => (string)$o[$c]];
            }
        }
        if ($op['banca'] === 'origen') {
            $antesB = [];
            $despuesB = [];
            foreach (FAVOR_FUSION_BANCA as $c) { $antesB[$c] = $d[$c]; $despuesB[$c] = $o[$c]; }
            // El dueño real no se pierde: si el lugar del origen es un grupo (Muertos,
            // Personajes Fuera…) sin dueño anotado, se anota el del destino.
            if (trim((string)($despuesB['JugadorOriginal'] ?? '')) === '' && favor_fusion_es_grupo($db, (string)$o['Jugador'])) {
                $dueno = favor_fusion_es_grupo($db, (string)$d['Jugador']) ? (string)($d['JugadorOriginal'] ?? '') : (string)$d['Jugador'];
                if ($dueno !== '') $despuesB['JugadorOriginal'] = $dueno;
            }
            if ($antesB != $despuesB) {
                foreach (FAVOR_FUSION_BANCA as $c) {
                    if ($despuesB[$c] === null) $sets[] = "`$c`=NULL";
                    else { $sets[] = "`$c`=?"; $vals[] = (string)$despuesB[$c]; }
                }
                $cambios['banca'] = ['antes' => $antesB, 'despues' => $despuesB];
            }
        }
        if ($sets) {
            $vals[] = $destino;
            favor_fusion_q($db, 'UPDATE Personaje SET ' . implode(',', $sets) . ' WHERE ID=?', $vals)->close();
        }

        // Saldo: el que el DM eligió. Nunca se suman. Si cambia, movimiento de corrección.
        $so = favor_fusion_saldo($o);
        $sd = favor_fusion_saldo($d);
        if ($op['saldo'] === 'origen' && $so !== $sd) {
            $mov = favor_bank_movement($db, $destino, $sd, $so, 'correction',
                'Fusión #' . $id . ': saldo elegido por el DM (el de «' . $o['Nombre'] . '», ' . favor_fusion_saldo_texto($so) . '; no se suman)', $autor);
            $cambios['saldo'] = ['antes' => $sd, 'despues' => $so, 'movimiento' => $mov];
        }

        // El ID del origen sigue funcionando: apunta al destino.
        favor_fusion_q($db, "INSERT INTO PersonajeAlias (AliasID, PersonajeID, Origen) VALUES (?, ?, 'fusion')", [$origen, $destino])->close();
        favor_fusion_q($db, 'UPDATE Personaje SET FusionadoEn=NOW() WHERE ID=?', [$origen])->close();

        if (favor_estado_v5($db)) {
            favor_estado_refrescar_identidad($db, $destino, true);
            $nuevo = favor_fusion_personaje($db, $destino);
            $campos = array_flip(['Estado','Tipo','DuenoReal']);
            $cambios['identidad5'] = ['antes' => array_intersect_key($d, $campos), 'despues' => array_intersect_key($nuevo, $campos)];
        }
        if (favor_versiones_disponibles($db)) {
            // Lo que cambió en el destino (expediente, retrato…) queda como corrección
            // de su versión actual. Las versiones del origen se quedan con su ID.
            favor_version_registrar($db, $destino, 'fusion', $autor, 'Fusión #' . $id . ' con «' . $o['Nombre'] . '» (' . $origen . ')');
            $cambios['versiones'] = true;
        }
        $cambios['despues'] = [
            'destino' => favor_fusion_huella(favor_fusion_personaje($db, $destino), ['ID', 'Creado', 'Actualizado']),
            'perfilOrigen' => favor_fusion_huella(favor_fusion_perfil($db, $origen)),
            'perfilDestino' => favor_fusion_huella(favor_fusion_perfil($db, $destino)),
            'fichaOrigen' => favor_fusion_huella(favor_fusion_ficha($db, $origen)),
            'fichaDestino' => favor_fusion_huella(favor_fusion_ficha($db, $destino)),
        ];
        // El diario se actualiza dentro de la misma transacción: o todo o nada.
        favor_fusion_guardar($db, $id, ['Cambios' => $cambios, 'Paso' => 'sql']);
        $db->commit();
        favor_personaje_cache_alias(true);
    } catch (Throwable $e) {
        $db->rollback();
        throw $e;
    }
    return $cambios;
}

/** Intercambia el contenido (no la clave) de dos filas de PersonajePerfil o PersonajeFicha. */
function favor_fusion_intercambiar(mysqli $db, string $tabla, string $pk, string $a, string $b, array $filaA, array $filaB): void
{
    $cols = array_values(array_filter(array_keys($filaA), static fn($c) => $c !== $pk && $c !== 'Actualizado'));
    foreach ([[$a, $filaB], [$b, $filaA]] as [$id, $fila]) {
        $sets = [];
        $vals = [];
        foreach ($cols as $c) {
            if ($fila[$c] === null) $sets[] = "`$c`=NULL";
            else { $sets[] = "`$c`=?"; $vals[] = (string)$fila[$c]; }
        }
        $vals[] = $id;
        favor_fusion_q($db, "UPDATE `$tabla` SET " . implode(',', $sets) . " WHERE `$pk`=?", $vals)->close();
    }
}

/** Pasos de archivos (PDF y JSON) y cierre. Si algo falla, queda «pendiente» con el error. */
function favor_fusion_completar(mysqli $db, int $id, string $origen, string $destino, array $cambios): void
{
    try {
        if (empty($cambios['pdfHecho'])) {
            $cambios['pdf'] = favor_fusion_paso_pdf($origen, $destino, (string)$cambios['ficha']);
            $cambios['pdfHecho'] = true;
            favor_fusion_guardar($db, $id, ['Cambios' => $cambios, 'Paso' => 'pdf']);
        }
        static $simulado = false; // solo pruebas (herramientas/pruebas/fusion.php): falla una vez
        if (!$simulado && defined('FAVOR_FUSION_PRUEBA_FALLO') && FAVOR_FUSION_PRUEBA_FALLO === $id) {
            $simulado = true;
            throw new RuntimeException('Fallo simulado (prueba) entre la base y los archivos.');
        }
        $cambios = favor_fusion_paso_json($db, $id, $origen, $destino, $cambios);
        favor_fusion_guardar($db, $id, ['Estado' => 'completa', 'Paso' => 'fin', 'Error' => '', 'Informe' => favor_fusion_informe($cambios)]);
    } catch (Throwable $e) {
        favor_fusion_guardar($db, $id, ['Error' => mb_substr('Archivos: ' . $e->getMessage(), 0, 500, 'UTF-8')]);
        throw new RuntimeException('La base ya se fusionó, pero faltan archivos: ' . $e->getMessage() . ' Usa «Reanudar» o «Deshacer» en el diario (#' . $id . ').', 0, $e);
    }
}

/** Reanuda una fusión que quedó pendiente después de la base de datos. */
function favor_fusion_reanudar(mysqli $db, int $id): void
{
    $f = favor_fusion_leer($db, $id);
    if (!$f || $f['Estado'] !== 'pendiente') throw new RuntimeException('Esa fusión no está pendiente.');
    if (in_array($f['Paso'], ['inicio', 'respaldo'], true)) {
        // Se cortó antes de la base de datos: no cambió nada.
        favor_fusion_guardar($db, $id, ['Estado' => 'fallida', 'Error' => 'Se interrumpió antes de tocar la base: no cambió nada.']);
        return;
    }
    $lock = favor_fusion_una($db, 'SELECT GET_LOCK(?, 5) AS ok', [FAVOR_FUSION_LOCK]);
    if ((int)($lock['ok'] ?? 0) !== 1) throw new RuntimeException('Hay otra fusión en curso. Espera un momento.');
    try {
        favor_fusion_completar($db, $id, (string)$f['Origen'], (string)$f['Destino'], $f['Cambios']);
    } finally {
        favor_fusion_q($db, 'SELECT RELEASE_LOCK(?)', [FAVOR_FUSION_LOCK])->close();
    }
}

/** Resumen legible de lo que hizo la fusión. */
function favor_fusion_informe(array $c): array
{
    $t = [];
    foreach ((array)($c['tablas'] ?? []) as $tabla => $ids) $t[] = count($ids) . " fila(s) de $tabla pasaron al destino.";
    if (!empty($c['misiones'])) $t[] = count($c['misiones']) . ' misión(es) pasaron al destino.';
    if (!empty($c['relaciones'])) $t[] = count($c['relaciones']) . ' relación(es) pasaron al destino.';
    if (!empty($c['perfil'])) $t[] = 'Expediente de Archivos: ' . ($c['perfil'] === 'movida' ? 'pasó al destino.' : 'se usó el del origen (el otro queda guardado en el origen).');
    if (!empty($c['ficha'])) $t[] = 'Ficha importada: ' . ($c['ficha'] === 'movida' ? 'pasó al destino.' : 'se usó la del origen (la otra queda guardada en el origen).');
    if (!empty($c['rellenos'])) $t[] = 'Datos vacíos del destino completados: ' . implode(', ', array_keys($c['rellenos'])) . '.';
    if (!empty($c['banca'])) $t[] = 'Lugar en la Banca tomado del origen.';
    if (!empty($c['saldo'])) $t[] = 'Saldo: ' . favor_fusion_saldo_texto($c['saldo']['antes']) . ' → ' . favor_fusion_saldo_texto($c['saldo']['despues']) . ' (movimiento de corrección).';
    if (!empty($c['pdf'])) $t[] = count($c['pdf']) . ' PDF de ficha renombrado(s).';
    foreach ((array)($c['json'] ?? []) as $clave => $l) {
        $n = count(array_filter($l, static fn($x) => empty($x['choque'])));
        $ch = count($l) - $n;
        if ($n) $t[] = "$n referencia(s) en " . FAVOR_FUSION_JSON[$clave] . ' pasaron al destino.';
        if ($ch) $t[] = "$ch referencia(s) en " . FAVOR_FUSION_JSON[$clave] . ' se quedaron en el origen (el destino ya estaba).';
    }
    foreach ((array)($c['quedan'] ?? []) as $q) $t[] = 'Se quedó en el origen: ' . $q;
    return $t ?: ['No había nada que mover.'];
}

/* ---------- deshacer ---------- */

/**
 * Deshace una fusión completa o pendiente. Solo devuelve lo que sigue
 * exactamente como lo dejó la fusión; lo demás se informa y no se toca.
 * Devuelve la lista de conflictos.
 */
function favor_fusion_deshacer(mysqli $db, int $id, string $autor): array
{
    $lock = favor_fusion_una($db, 'SELECT GET_LOCK(?, 5) AS ok', [FAVOR_FUSION_LOCK]);
    if ((int)($lock['ok'] ?? 0) !== 1) throw new RuntimeException('Hay otra fusión en curso. Espera un momento.');
    try {
        $f = favor_fusion_leer($db, $id);
        if (!$f || !in_array($f['Estado'], ['pendiente', 'completa'], true)) throw new RuntimeException('Esa fusión no se puede deshacer (no está completa ni pendiente).');
        if (in_array($f['Paso'], ['inicio', 'respaldo'], true)) {
            favor_fusion_guardar($db, $id, ['Estado' => 'fallida', 'Error' => 'Se interrumpió antes de tocar la base: no cambió nada.']);
            return [];
        }
        $origen = (string)$f['Origen'];
        $destino = (string)$f['Destino'];
        $c = $f['Cambios'];
        $antes = $f['Antes'];
        $versiones = favor_versiones_disponibles($db);
        // Las fusiones anteriores al historial no guardaron qué pasó con las versiones.
        if ($versiones && empty($c['versiones'])) throw new RuntimeException('Esta fusión se hizo antes del historial de versiones: deshacerla podría romper versiones históricas y sus misiones, así que sigue bloqueada.');

        // Primero los archivos (si fallan, la base sigue fusionada y coherente).
        $conflictos = favor_fusion_json_deshacer($origen, $destino, $c);
        $raiz = favor_fusion_raiz() . '/';
        foreach (array_reverse((array)($c['pdf'] ?? [])) as [$de, $a]) {
            if (is_file($raiz . $a) && !file_exists($raiz . $de) && @rename($raiz . $a, $raiz . $de)) continue;
            $conflictos[] = "PDF $a: cambió después de la fusión; se dejó como está.";
        }

        $db->begin_transaction();
        try {
            $d = favor_fusion_personaje($db, $destino, true);
            favor_fusion_personaje($db, $origen, true);
            $identidadCambiada = false;
            $restauroPerfil = false;
            $restauroBanca = false;
            if (favor_estado_v5($db) && isset($c['identidad5']['despues'])) {
                foreach ($c['identidad5']['despues'] as $col => $valor) {
                    if ((string)($d[$col] ?? '') !== (string)$valor) $identidadCambiada = true;
                }
                if ($identidadCambiada) $conflictos[] = 'Estado, tipo o propietario cambiaron después de la fusión; se conservaron.';
            }
            foreach ((array)($c['tablas'] ?? []) as $t => $ids) {
                if (!isset(FAVOR_FUSION_TABLAS[$t]) && $t !== 'MisionPago') continue;
                [$pk, $col] = FAVOR_FUSION_TABLAS[$t] ?? ['ID', 'PersonajeID'];
                $no = 0;
                foreach ($ids as $rid) {
                    if ($t === 'MisionPago') {
                        $m = favor_fusion_una($db, 'SELECT MisionID FROM MisionPago WHERE ID=? AND PersonajeID=?', [$rid, $destino]);
                        if (!$m || favor_fusion_una($db, 'SELECT ID FROM MisionPago WHERE MisionID=? AND PersonajeID=?', [$m['MisionID'], $origen])) { $no++; continue; }
                    }
                    $st = favor_fusion_q($db, "UPDATE `$t` SET `$col`=? WHERE `$pk`=? AND `$col`=?", [$origen, $rid, $destino]);
                    if ($st->affected_rows < 1) $no++;
                    $st->close();
                }
                if ($no) $conflictos[] = "$t: $no fila(s) cambiaron o se borraron después de la fusión; se dejaron como están.";
            }
            $no = 0;
            foreach ((array)($c['misiones'] ?? []) as $m) {
                if (favor_fusion_una($db, 'SELECT 1 AS x FROM MisionPersonaje WHERE MisionID=? AND PersonajeID=?', [$m, $origen])) { $no++; continue; }
                // Si después se ligó a una versión del destino, se queda en el destino.
                if ($versiones && favor_fusion_una($db, 'SELECT 1 AS x FROM MisionPersonaje WHERE MisionID=? AND PersonajeID=? AND VersionID IS NOT NULL', [$m, $destino])) { $no++; continue; }
                $st = favor_fusion_q($db, 'UPDATE MisionPersonaje SET PersonajeID=? WHERE MisionID=? AND PersonajeID=?', [$origen, $m, $destino]);
                if ($st->affected_rows < 1) $no++;
                $st->close();
            }
            if ($no) $conflictos[] = "Misiones: $no cambiaron después de la fusión; se dejaron como están.";
            $no = 0;
            foreach ((array)($c['relaciones'] ?? []) as $r) {
                $fila = favor_fusion_una($db, 'SELECT PersonajeA, PersonajeB FROM PersonajeRelacion WHERE ID=?', [$r['id']]);
                if (!$fila || (string)$fila[$r['col']] !== $destino) { $no++; continue; }
                $otro = $r['col'] === 'PersonajeA' ? (string)$fila['PersonajeB'] : (string)$fila['PersonajeA'];
                if (favor_fusion_una($db, 'SELECT ID FROM PersonajeRelacion WHERE (PersonajeA=? AND PersonajeB=?) OR (PersonajeA=? AND PersonajeB=?) LIMIT 1', [$origen, $otro, $otro, $origen])) { $no++; continue; }
                favor_fusion_q($db, "UPDATE PersonajeRelacion SET `{$r['col']}`=? WHERE ID=?", [$origen, $r['id']])->close();
            }
            if ($no) $conflictos[] = "Relaciones: $no cambiaron después de la fusión; se dejaron como están.";

            foreach ([['perfil', 'PersonajePerfil', 'ID', 'Expediente'], ['ficha', 'PersonajeFicha', 'PersonajeID', 'Ficha importada']] as [$k, $t, $pk, $nombre]) {
                $hd = $k === 'perfil' ? favor_fusion_perfil($db, $destino) : favor_fusion_ficha($db, $destino);
                $ho = $k === 'perfil' ? favor_fusion_perfil($db, $origen) : favor_fusion_ficha($db, $origen);
                $igualD = favor_fusion_huella($hd) === ($c['despues'][$k . 'Destino'] ?? '');
                $igualO = favor_fusion_huella($ho) === ($c['despues'][$k . 'Origen'] ?? '');
                if ($k === 'perfil' && $identidadCambiada) continue;
                if (($c[$k] ?? '') === 'movida') {
                    if ($igualD && $ho === null) { favor_fusion_q($db, "UPDATE `$t` SET `$pk`=? WHERE `$pk`=?", [$origen, $destino])->close(); if ($k === 'perfil') $restauroPerfil = true; }
                    else $conflictos[] = "$nombre: cambió después de la fusión; se dejó en el destino.";
                } elseif (($c[$k] ?? '') === 'intercambiada') {
                    if ($igualD && $igualO && $hd && $ho) { favor_fusion_intercambiar($db, $t, $pk, $origen, $destino, $ho, $hd); if ($k === 'perfil') $restauroPerfil = true; }
                    else $conflictos[] = "$nombre: cambió después de la fusión; no se intercambió de vuelta.";
                }
            }

            $sets = [];
            $vals = [];
            foreach ((array)($c['rellenos'] ?? []) as $col => $r) {
                if ((string)($d[$col] ?? '') !== (string)$r['despues']) { $conflictos[] = "$col del destino cambió después de la fusión; se dejó como está."; continue; }
                if ($r['antes'] === null) $sets[] = "`$col`=NULL";
                else { $sets[] = "`$col`=?"; $vals[] = (string)$r['antes']; }
            }
            if (!empty($c['banca'])) {
                $igual = !$identidadCambiada;
                foreach (FAVOR_FUSION_BANCA as $col) if ((string)($d[$col] ?? '') !== (string)($c['banca']['despues'][$col] ?? '')) $igual = false;
                if ($igual) {
                    $restauroBanca = true;
                    foreach (FAVOR_FUSION_BANCA as $col) {
                        $v = $c['banca']['antes'][$col];
                        if ($v === null) $sets[] = "`$col`=NULL";
                        else { $sets[] = "`$col`=?"; $vals[] = (string)$v; }
                    }
                } else {
                    $conflictos[] = 'El lugar en la Banca del destino cambió después de la fusión; se dejó como está.';
                }
            }
            if ($sets) {
                $vals[] = $destino;
                favor_fusion_q($db, 'UPDATE Personaje SET ' . implode(',', $sets) . ' WHERE ID=?', $vals)->close();
            }
            if (!empty($c['saldo'])) {
                $ahora = favor_fusion_saldo($d);
                if ($ahora == $c['saldo']['despues']) {
                    favor_bank_movement($db, $destino, $ahora, $c['saldo']['antes'], 'correction', 'Fusión #' . $id . ' deshecha: vuelve el saldo anterior', $autor);
                } else {
                    $conflictos[] = 'El saldo del destino cambió después de la fusión (' . favor_fusion_saldo_texto($ahora) . '); no se tocó. Revísalo a mano en la Banca.';
                }
            }

            favor_fusion_q($db, 'DELETE FROM PersonajeAlias WHERE AliasID=? AND PersonajeID=?', [$origen, $destino])->close();
            favor_fusion_q($db, 'UPDATE Personaje SET FusionadoEn=NULL WHERE ID=?', [$origen])->close();
            if (favor_estado_v5($db)) {
                // El origen mantenía sus datos canónicos ocultos; solo se recalcula
                // si volvió un expediente o si se trata de una fusión anterior a 005.
                if ($restauroPerfil || !isset($c['identidad5'])) favor_estado_refrescar_identidad($db, $origen, true);
                if (!$identidadCambiada) {
                    $puedeRestaurar = isset($c['identidad5']['antes'])
                        && (empty($c['banca']) || $restauroBanca)
                        && (empty($c['perfil']) || $restauroPerfil);
                    if ($puedeRestaurar) {
                        $v = $c['identidad5']['antes'];
                        $st = $db->prepare('UPDATE Personaje SET Estado=?,Tipo=?,DuenoReal=? WHERE ID=?');
                        $st->bind_param('ssss', $v['Estado'], $v['Tipo'], $v['DuenoReal'], $destino);
                        $st->execute(); $st->close();
                    } elseif ($restauroBanca || $restauroPerfil) {
                        favor_estado_refrescar_identidad($db, $destino, true);
                    }
                }
            }
            if ($versiones) {
                foreach ([$destino, $origen] as $vid) favor_version_registrar($db, $vid, 'fusion', $autor, 'Fusión #' . $id . ' deshecha');
            }
            $informe = $f['Informe'];
            $informe[] = 'Deshecha por ' . $autor . ' el ' . date('Y-m-d H:i') . ($conflictos ? ' con avisos:' : ' sin avisos.');
            foreach ($conflictos as $x) $informe[] = '⚠ ' . $x;
            favor_fusion_guardar($db, $id, ['Estado' => 'deshecha', 'Paso' => 'deshecha', 'Error' => '', 'DeshechoPor' => mb_substr($autor, 0, 100, 'UTF-8'), 'Informe' => $informe]);
            $db->commit();
            favor_personaje_cache_alias(true);
        } catch (Throwable $e) {
            $db->rollback();
            throw new RuntimeException('No se pudo deshacer la base de datos (quedó fusionada): ' . $e->getMessage(), 0, $e);
        }
        return $conflictos;
    } finally {
        favor_fusion_q($db, 'SELECT RELEASE_LOCK(?)', [FAVOR_FUSION_LOCK])->close();
    }
}
