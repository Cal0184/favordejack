<?php
declare(strict_types=1);
// Reemplaza la antigua escritura directa de estadísticas.
require_once __DIR__.'/auth.php';
require_once dirname(__DIR__).'/includes/estado.php';
require_once dirname(__DIR__).'/includes/versiones.php';
require_once dirname(__DIR__).'/includes/imagenes.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
const ARCH_FIELDS=['shortName'=>'Nombre','name'=>'NombreCompleto','height'=>'Altura','age'=>'Edad','sex'=>'Sexo','race'=>'Raza','raceType'=>'TipoRaza','class'=>'Clase','level'=>'Nivel','feats'=>'Dotes','threat'=>'NivelAmenaza','state'=>'Estado','str'=>'Fuerza','dex'=>'Destreza','con'=>'Constitucion','int'=>'Inteligencia','wis'=>'Sabiduria','cha'=>'Carisma','description'=>'Descripcion','biography'=>'Biografia','portrait'=>'PortraitUrl'];
function finishRequest(array $out): never {
    echo json_encode(['ok'=>true]+$out,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);exit;
}
function archiveRecord(mysqli $db,string $id):array {
    $row=favor_version_fila($db,"SELECT pp.*,p.ID AS Pid,p.Nombre,p.Descripcion,p.Estado AS Actual,p.DuenoReal,p.PortraitUrl,p.IconUrl,pp.ID AS Perfil
        FROM Personaje p LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID
        WHERE p.ID=? AND p.Tipo='PJ' AND p.FusionadoEn IS NULL FOR UPDATE",[$id]);
    if(!$row || $row['Pid']!==$id || isset(guild_removed_profiles($db)[$id]) || (!$row['Perfil']&&str_starts_with($id,'arch-')))throw new DomainException('Este personaje ya no está disponible.');
    $row['Estado']=$row['Actual'];
    $row['NombreCompleto']=$row['NombreCompleto']?:$row['Nombre'];
    $row['PortraitUrl']=$row['PortraitUrl']?:$row['IconUrl'];
    $values=[];
    foreach(ARCH_FIELDS as $k=>$col)$values[$k]=(string)($row[$col]??'');
    return [$row,$values,hash('sha256',favor_version_json([$values,$row['DuenoReal'],$row['Perfil']]))];
}
function archivePortrait(array $file):string {
    $path=$file['tmp_name']??'';
    if($file['error']!==0||!is_uploaded_file($path)||filesize($path)>12582912)throw new DomainException('El retrato debe pesar hasta 12 MB.');
    $i=@getimagesize($path);
    if(!$i||!in_array($i[2],[IMAGETYPE_PNG,IMAGETYPE_JPEG,IMAGETYPE_WEBP],true)||$i[0]*$i[1]>16000000||!favor_image_gd_ready()||!($img=favor_image_open($path)))throw new DomainException('Usa JPG, PNG o WebP de hasta 16 megapíxeles.');
    $rel='media/characters/propuestas/'.bin2hex(random_bytes(16)).'.webp';
    $target=dirname(__DIR__).'/'.$rel;
    if(!is_dir(dirname($target)))@mkdir(dirname($target),0775,true);
    if(!favor_image_save(favor_image_fit($img,900,1400),$target,90))throw new DomainException('No se guardó el retrato.');
    return $rel;
}
function archiveChanges(array $in,array $old):array {
    $limits=['shortName'=>100,'name'=>150,'height'=>12,'age'=>50,'sex'=>30,'race'=>100,'raceType'=>100,'class'=>150,'level'=>3,'feats'=>3,'threat'=>50,'state'=>50,'description'=>255,'biography'=>60000];
    $changes=[];
    foreach(ARCH_FIELDS as $key=>$column){
        if($key==='portrait'||!array_key_exists($key,$in))continue;
        if(!is_string($in[$key]))throw new DomainException('Formato incorrecto.');
        $v=trim(str_replace("\r\n","\n",$in[$key]));
        if($v===trim(str_replace("\r\n","\n",$old[$key])))continue;
        if(in_array($key,['name','shortName'],true)&&$v==='')throw new DomainException('Completa ambos nombres.');
        if($key==='state'&&!isset(FAVOR_ESTADOS[$v]))throw new DomainException('Estado inválido.');
        if($key==='height'&&$v!==''&&!preg_match('/^\d{1,2}(?:\.\d{1,2})?$/D',$v))throw new DomainException('Revisa la altura en metros.');
        if(in_array($key,['level','feats','str','dex','con','int','wis','cha'],true)&&$v!==''){
            if(!ctype_digit($v)||(int)$v>($key==='feats'?99:30))throw new DomainException('Revisa nivel, dotes y características.');
        }
        if(mb_strlen($v)>($limits[$key]??3))throw new DomainException('El campo '.$column.' es demasiado largo.');
        $changes[$key]=$v;
    }
    return $changes;
}
function applyRecord(mysqli $db,string $id,array $row,array $values,array $changes,string $author):void {
    $v=array_replace($values,$changes);
    if(isset($changes['shortName'])&&favor_version_fila($db,'SELECT ID FROM Personaje WHERE DuenoReal=? AND ID<>? AND FusionadoEn IS NULL AND LOWER(TRIM(Nombre))=LOWER(TRIM(?)) LIMIT 1',[$row['DuenoReal'],$id,$v['shortName']])) throw new DomainException('El jugador ya tiene un personaje con ese nombre.');
    if(isset($changes['portrait'])){
        if(!is_file(dirname(__DIR__).'/'.$v['portrait']))throw new DomainException('Falta el retrato enviado.');
        favor_version_preparar($db,$id,$author);
        favor_version_q($db,'UPDATE Personaje SET PortraitUrl=? WHERE ID=?',[$v['portrait'],$id])->close();
    }
    if(isset($changes['shortName'])||isset($changes['description'])){
        favor_version_q($db,'UPDATE Personaje SET Nombre=?,Descripcion=? WHERE ID=?',[$v['shortName'],$v['description'],$id])->close();
    }
    $cols=[];$params=[];$updates=[];
    foreach(ARCH_FIELDS as $k=>$col){
        if(in_array($k,['shortName','description','portrait'],true))continue;
        $cols[]=$col;
        $params[]=($v[$k]===''&&in_array($k,['height','level','feats','str','dex','con','int','wis','cha'],true))?null:$v[$k];
        if(array_key_exists($k,$changes))$updates[]=$col.'=VALUES('.$col.')';
    }
    if(!$row['Perfil']||$updates){
        $sql='INSERT INTO PersonajePerfil (ID,Categoria,'.implode(',',$cols).") VALUES (?,'Personaje',".implode(',',array_fill(0,count($params),'?')).')';
        if($updates)$sql.=' ON DUPLICATE KEY UPDATE '.implode(',',$updates);
        favor_version_q($db,$sql,[$id,...$params])->close();
    }
    if(isset($changes['state']))favor_estado_aplicar_v5($db,$id,$v['state'],'PJ');
    if(isset($changes['portrait']))favor_version_registrar($db,$id,'archivos',$author,'Retrato aprobado por el DM',true,false);
}
try{
    if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('Método no permitido.');
    $in=$_POST?:json_decode((string)file_get_contents('php://input'),true);
    favor_verify_csrf($in['csrf']??null);
    $user=favor_require_login();favor_session_close();
    $dm=$user['role']==='admin';
    $action=$in['action']??'';
    $db=favor_db();
    if($action==='list'&&$dm){
        $items=[];
        foreach($db->query("SELECT Valor FROM FavorMeta WHERE Clave LIKE 'edpj:%' ORDER BY Actualizado") as $row){
            $item=json_decode($row['Valor'],true,32,JSON_THROW_ON_ERROR);
            if(isset($item['changes']['portrait']))$item['preview']=favor_asset_url($item['changes']['portrait']);
            $items[]=$item;
        }
        finishRequest(['items'=>$items]);
    }
    $id=(string)($in['id']??'');
    if($id===''||!in_array($action,['read','send','approve','reject'],true))throw new DomainException('Acción no válida. Recarga la página.');
    $review=in_array($action,['approve','reject'],true);
    if($review&&!$dm)throw new DomainException('Solo el DM puede resolver una solicitud.');
    $key='edpj:'.hash('sha256',$id);
    $db->begin_transaction();
    // Bloquear siempre en el mismo orden. Se permite descartar solicitudes obsoletas.
    favor_version_fila($db,'SELECT ID FROM Personaje WHERE ID=? FOR UPDATE',[$id]);
    $pending=favor_version_fila($db,'SELECT Valor FROM FavorMeta WHERE Clave=? FOR UPDATE',[$key]);
    $p=$pending?json_decode($pending['Valor'],true,32,JSON_THROW_ON_ERROR):null;
    if($review&&(!$p||$p['request']!==($in['request']??'')||$p['id']!==$id))throw new DomainException('La solicitud cambió o ya fue resuelta.');
    if($action!=='reject')[$row,$values,$rev]=archiveRecord($db,$id);
    if(!$review){
        if($user['playerId']===''||$row['DuenoReal']!==$user['playerId'])throw new DomainException('Solo puede proponer cambios el propietario.');
        if($action==='read'){
            $db->commit();finishRequest(['values'=>$values,'revision'=>$rev,'pending'=>(bool)$p,'preview'=>favor_asset_url($values['portrait']),'states'=>array_keys(FAVOR_ESTADOS)]);
        }
        if($p)throw new DomainException('Ya hay una solicitud pendiente para este personaje.');
        if(($in['revision']??'')!==$rev)throw new DomainException('El expediente cambió. Vuelve a abrirlo.');
        $changes=archiveChanges($in,$values);
        if(($_FILES['file']['error']??4)!==4)$changes['portrait']=$newFile=archivePortrait($_FILES['file']);
        if(!$changes)throw new DomainException('Modifica al menos un campo.');
        $payload=favor_version_json(['id'=>$id,'owner'=>$user['playerId'],'author'=>$user['displayName'],'name'=>$values['name'],'request'=>bin2hex(random_bytes(16)),'revision'=>$rev,'before'=>array_intersect_key($values,$changes),'changes'=>$changes]);
        if(strlen($payload)>65000)throw new DomainException('La propuesta excede el espacio disponible. Acorta la biografía.');
        favor_version_q($db,'INSERT INTO FavorMeta(Clave,Valor) VALUES(?,?)',[$key,$payload])->close();
    }else{
        if($action==='approve'){
            if($p['owner']!==$row['DuenoReal']||$p['revision']!==$rev)throw new DomainException('El expediente o el propietario cambió. Rechaza la solicitud y pide una nueva.');
            applyRecord($db,$id,$row,$values,$p['changes'],$user['username']);
        }
        favor_version_q($db,'DELETE FROM FavorMeta WHERE Clave=?',[$key])->close();
    }
    $db->commit();
    if($action==='reject'&&preg_match('~^media/characters/propuestas/[a-f0-9]{32}\.webp$~D',$p['changes']['portrait']??''))@unlink(dirname(__DIR__).'/'.$p['changes']['portrait']);
    finishRequest([]);
}catch(Throwable $e){
    if(isset($db))$db->rollback();
    if(isset($newFile))@unlink(dirname(__DIR__).'/'.$newFile);
    http_response_code(400);
    if($e instanceof DomainException||get_class($e)===RuntimeException::class)$msg=$e->getMessage();
    else{error_log('Propuesta de archivo: '.$e->getMessage());$msg='No se pudo procesar la solicitud.';}
    echo json_encode(['ok'=>false,'error'=>$msg]);
}
