<?php
declare(strict_types=1);
if (!function_exists('cr_respond')) {http_response_code(404);exit;}
function cr_proposal_store(mysqli $db,string $key,array $p,bool $insert=false): void {
    $json=json_encode($p,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
    if(strlen($json)>64000) throw new RuntimeException('Reduce el texto de la sugerencia.');
    $q=$db->prepare($insert?'INSERT INTO FavorMeta (Valor,Clave) VALUES (?,?)':'UPDATE FavorMeta SET Valor=? WHERE Clave=?');
    $q->bind_param('ss',$json,$key);$q->execute();
}
function cr_proposal_event(array $in,string $image,mysqli $db): array {
    $in['characters']=json_decode((string)($in['characters']??'[]'),true);
    if(!is_array($in['characters'])||count($in['characters'])>60) throw new RuntimeException('Revisa los personajes (máximo 60).');
    $in['image']=$image;
    $in['draft']=false;
    $in['music']='';
    $event=cr_clean_event($in,cr_load(),cr_characters($db));
    if($event['summary']==='')throw new RuntimeException('Describe el acontecimiento.');
    if(count($event['characters'])!==count($in['characters']))throw new RuntimeException('Revisa los personajes repetidos o que ya no están disponibles.');
    if(!empty($in['removeImage']))$event['image']='';
    if(($_FILES['file']['error']??4)!==4){
        $file=$_FILES['file'];
        cr_upload_ok($file);
        $size=@getimagesize($file['tmp_name']);
        if(!$size||$size[0]*$size[1]>16000000||$file['size']>8388608)throw new RuntimeException('La imagen debe pesar hasta 8 MB y tener hasta 16 megapíxeles.');
        $event['image']=cr_save_image($file);
    }
    return $event+['when'=>cr_str($in,'when',100),'notes'=>cr_str($in,'notes',2000)];
}
function cr_propose(array $in,array $user): never {
    $action=$in['action'];
    $admin=$user['role']==='admin';
    $db=favor_db();
    if($action==='proposals'){
        $items=[];
        if ($admin) {
            $published=cr_load()['publishedProposals']??[];
            foreach($db->query("SELECT Valor FROM FavorMeta WHERE Clave LIKE 'crp:%' ORDER BY Actualizado DESC") as $row){
                $item=json_decode($row['Valor'],true,32,JSON_THROW_ON_ERROR);
                if(isset($published[$item['id']]))$item['status']='Aprobada';
                unset($item['author']);
                $items[]=$item;
            }
        }
        cr_respond(true,['items'=>$items,'known'=>array_map(static fn($c)=>$c['name'],cr_characters($db))]);
    }
    if($action==='propose'){
        $id=cr_id();
        $p=['id'=>$id,'author'=>$user['id'],'by'=>$user['displayName'],'status'=>'Pendiente','event'=>cr_proposal_event($in,'',$db)];
        cr_proposal_store($db,'crp:'.$id,$p,true);
        cr_respond(true);
    }
    if(!$admin)cr_respond(false,['error'=>'Solo el administrador puede revisar.'],403);
    $id=(string)($in['id']??'');
    if(!preg_match('/^[a-f0-9]{16}$/D',$id))throw new RuntimeException('Sugerencia inválida.');
    $key='crp:'.$id;
    $db->begin_transaction();
    try{
        $q=$db->prepare('SELECT Valor FROM FavorMeta WHERE Clave=? FOR UPDATE');
        $q->bind_param('s',$key);$q->execute();
        $p=json_decode($q->get_result()->fetch_row()[0]??'null',true);
        if(($p['status']??'')!=='Pendiente'||isset(cr_load()['publishedProposals'][$id]))throw new RuntimeException('La sugerencia ya se resolvió o no existe.');
        if($action==='reject'){
            $p['status']='Rechazada';$p['reason']=cr_str($in,'reason',600);
        }else{
            $e=cr_proposal_event($in,$p['event']['image'],$db);
            $p['event']=$e;$p['status']='Aprobada';
            $e['summary']=($e['when']!==''?$e['when']."\n\n":'').$e['summary'];
            if(mb_strlen($e['summary'])>8000)throw new RuntimeException('Acorta la descripción para incluir la fecha.');
            unset($e['when'],$e['notes']);
            // El evento y su marca se publican en la misma escritura, incluso si luego falla el COMMIT.
            cr_update(static function(array $data)use($id,$e):array{
                if(is_file(CR_FILE)){
                    $original=json_decode((string)file_get_contents(CR_FILE),true);
                    if(!is_array($original['events']??null)) throw new RuntimeException('No se pudo leer la línea temporal. No se publicó el evento.');
                }
                if(isset($data['publishedProposals'][$id])||in_array($id,array_column($data['events'],'id'),true))throw new RuntimeException('Ya se publicó.');
                if(!in_array($e['timelineId'],array_column($data['timelines'],'id'),true))throw new RuntimeException('Esa línea ya no existe.');
                $data['events'][]=['id'=>$id,'updated'=>date('Y-m-d')]+$e;
                $data['publishedProposals'][$id]=true;
                return $data;
            });
        }
        cr_proposal_store($db,$key,$p);
        $db->commit();
    }catch(Throwable $err){$db->rollback();throw $err;}
    cr_respond(true);
}
