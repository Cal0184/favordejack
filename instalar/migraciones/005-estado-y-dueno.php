<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }
require_once __DIR__ . '/../../includes/estado.php';
return [
    'titulo' => 'Estado, tipo y dueño real independientes (transición compatible)',
    'ejecutar' => static function (mysqli $db): array {
        // Una fusión interrumpida debe terminarse antes de cambiar el esquema.
        $n = (int)$db->query("SELECT COUNT(*) FROM PersonajeFusion WHERE Estado='pendiente'")->fetch_row()[0];
        if ($n) throw new RuntimeException('Hay fusiones pendientes. Reanúdalas o reviértelas antes de migrar.');
        favor_mig_columna($db,'Personaje','Estado','varchar(50) NULL DEFAULT NULL');
        favor_mig_columna($db,'Personaje','Tipo','varchar(10) NULL DEFAULT NULL');
        favor_mig_columna($db,'Personaje','DuenoReal','varchar(5) NULL DEFAULT NULL');
        $db->begin_transaction();
        try {
            $rows = $db->query('SELECT p.ID,p.Jugador,p.JugadorOriginal,p.Activo,p.FusionadoEn,j.Nombre AS JugadorNombre,jo.Nombre AS OriginalNombre,pp.Estado AS EstadoPerfil,pp.Categoria FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador LEFT JOIN Jugador jo ON jo.ID=p.JugadorOriginal LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID')->fetch_all(MYSQLI_ASSOC);
            $st = $db->prepare('UPDATE Personaje SET Estado=?,Tipo=?,DuenoReal=? WHERE ID=?');
            $sin = 0; $count = 0;
            foreach ($rows as $r) {
                $v = favor_estado_identidad_legacy($r);
                $dueno = $v['dueno'] !== '' ? $v['dueno'] : null;
                $st->bind_param('ssss',$v['estado'],$v['tipo'],$dueno,$r['ID']); $st->execute(); $count++;
                if ($dueno === null && $v['tipo'] === 'PJ' && $r['FusionadoEn'] === null) $sin++;
            }
            $st->close(); $db->commit();
        } catch (Throwable $e) { $db->rollback(); throw $e; }
        return ["$count registros inicializados (incluye los históricos ocultos).", "$sin personajes vigentes sin dueño verificable: no se inventó ninguno.", 'Sin cambios de saldo, movimientos, IDs, expedientes, visibilidad ni grupos históricos.'];
    },
];
