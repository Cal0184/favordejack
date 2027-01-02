<?php
declare(strict_types=1);
// Lista cerrada. El texto íntegro de la página se queda en el navegador.
function ficha_review(mixed $raw): array {
    if ($raw === '') return [];
    if (!is_string($raw) || strlen($raw)>196608) throw new RuntimeException('Acorta el texto antes de comparar.');
    $values=json_decode($raw,true,4);
    if (!is_array($values)) throw new RuntimeException('No se pudo leer la revisión.');
    $allowed=["CharacterName", "ClassLevel", "Race", "Background", "Alignment", "PlayerName", "STRscore", "DEXscore", "CONscore", "INTscore", "WISscore", "CHAscore", "AC", "HPMax", "CurrentHP", "TempHP", "Init", "Speed", "ProfBonus", "PWP", "HitDiceTotal", "ExperiencePoints", "Age", "Height", "Weight", "Hair", "Eyes", "Skin", "Backstory", "PersonalityTraits", "Ideals", "Bonds", "Flaws", "FeaturesTraits", "ProfsLangs", "Allies", "Equipment", "Treasure", "ArmorWorn", "Attack1", "Attack2", "Attack3", "Acrobatics", "Athletics", "Arcana", "Deception", "History", "Performance", "Intimidation", "Investigation", "SleightofHand", "Medicine", "Nature", "Perception", "Insight", "Persuasion", "Religion", "Stealth", "Survival", "AnHan"];
    foreach ($values as $key=>&$v) {
        if (!in_array($key,$allowed,true)||!is_string($v)||str_contains($v,chr(0))) throw new RuntimeException('Campo no válido.');
        $v=trim(str_replace("\r\n","\n",$v));
        if (str_ends_with($key,'score') && $v!=='' && (!ctype_digit($v)||(int)$v<1||(int)$v>30)) throw new RuntimeException('Las características deben estar entre 1 y 30.');
        $max=match($key){
            'Equipment','Treasure','Backstory','PersonalityTraits','Ideals','Bonds','Flaws','FeaturesTraits','ProfsLangs','Allies'=>60000,
            'TempHP'=>2000, 'Age'=>50, 'Race'=>100, default=>150
        };
        if (mb_strlen($v)>$max) throw new RuntimeException('Un dato de la ficha excede el tamaño permitido.');
    }
    unset($v);
    if (($values['CharacterName']??'')==='') throw new RuntimeException('Indica el nombre del personaje.');
    return $values;
}

// Contrato edpj de Archivos V3. Misma revisión y mismo formato que caracteristicas.php.
const FICHA_ARCH_FIELDS=['shortName'=>'Nombre','name'=>'NombreCompleto','height'=>'Altura','age'=>'Edad','sex'=>'Sexo','race'=>'Raza','raceType'=>'TipoRaza','class'=>'Clase','level'=>'Nivel','feats'=>'Dotes','threat'=>'NivelAmenaza','state'=>'Estado','str'=>'Fuerza','dex'=>'Destreza','con'=>'Constitucion','int'=>'Inteligencia','wis'=>'Sabiduria','cha'=>'Carisma','description'=>'Descripcion','biography'=>'Biografia','portrait'=>'PortraitUrl'];
function ficha_record(mysqli $db,string $id):array {
    $row=favor_version_fila($db,"SELECT pp.*,p.ID AS Pid,p.Nombre,p.Descripcion,p.Estado AS Actual,p.DuenoReal,p.PortraitUrl,p.IconUrl,pp.ID AS Perfil
        FROM Personaje p LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID
        WHERE p.ID=? AND p.Tipo='PJ' AND p.FusionadoEn IS NULL FOR UPDATE",[$id]);
    if(!$row || $row['Pid']!==$id || isset(guild_removed_profiles($db)[$id]) || (!$row['Perfil']&&str_starts_with($id,'arch-')))throw new RuntimeException('Este personaje ya no está disponible.');
    $row['Estado']=$row['Actual'];
    $row['NombreCompleto']=$row['NombreCompleto']?:$row['Nombre'];
    $row['PortraitUrl']=$row['PortraitUrl']?:$row['IconUrl'];
    $values=[];
    foreach(FICHA_ARCH_FIELDS as $k=>$col)$values[$k]=(string)($row[$col]??'');
    return [$row,$values,hash('sha256',favor_version_json([$values,$row['DuenoReal'],$row['Perfil']]))];
}
function ficha_changes(array $in,array $old):array {
    $limits=['shortName'=>100,'name'=>150,'height'=>12,'age'=>50,'sex'=>30,'race'=>100,'raceType'=>100,'class'=>150,'level'=>3,'feats'=>3,'threat'=>50,'state'=>50,'description'=>255,'biography'=>60000];
    $changes=[];
    foreach(FICHA_ARCH_FIELDS as $key=>$column){
        if($key==='portrait'||!array_key_exists($key,$in))continue;
        if(!is_string($in[$key]))throw new RuntimeException('Formato incorrecto.');
        $v=trim(str_replace("\r\n","\n",$in[$key]));
        if($v===trim(str_replace("\r\n","\n",$old[$key])))continue;
        if(in_array($key,['name','shortName'],true)&&$v==='')throw new RuntimeException('Completa ambos nombres.');
        if($key==='state'&&!isset(FAVOR_ESTADOS[$v]))throw new RuntimeException('Estado inválido.');
        if($key==='height'&&$v!==''&&!preg_match('/^\d{1,2}(?:\.\d{1,2})?$/D',$v))throw new RuntimeException('Revisa la altura en metros.');
        if(in_array($key,['level','feats','str','dex','con','int','wis','cha'],true)&&$v!==''){
            if(!ctype_digit($v)||(int)$v>($key==='feats'?99:30))throw new RuntimeException('Revisa nivel, dotes y características.');
        }
        if(mb_strlen($v)>($limits[$key]??3))throw new RuntimeException('El campo '.$column.' es demasiado largo.');
        $changes[$key]=$v;
    }
    return $changes;
}

function ficha_propose(mysqli $db,array $user,string $id,array $profile,array $fields):bool {
    $key='edpj:'.hash('sha256',$id);
    [$row,$values,$rev]=ficha_record($db,$id);
    if (!$user['playerId']||$row['DuenoReal']!==$user['playerId']) throw new RuntimeException('Solo el dueño puede proponer cambios.');
    $input=[];
    foreach(FICHA_ARCH_FIELDS as $k=>$col) {
        $value=$profile[$col]??null;
        if(in_array($col,$fields,true)&&$value!==null&&$value!=='')$input[$k]=(string)$value;
    }
    $changes=ficha_changes($input,$values);
    if(!$changes)return false;
    if(favor_version_fila($db,'SELECT Valor FROM FavorMeta WHERE Clave=? FOR UPDATE',[$key]))throw new RuntimeException('Ya hay una propuesta pendiente. Conserva los datos del Archivo o espera al DM.');
    $payload=favor_version_json(['id'=>$id,'owner'=>$user['playerId'],'author'=>$user['displayName'],'name'=>$values['name'],'request'=>bin2hex(random_bytes(16)),'revision'=>$rev,'before'=>array_intersect_key($values,$changes),'changes'=>$changes]);
    if(strlen($payload)>65000)throw new RuntimeException('Acorta la biografía para enviar la propuesta.');
    favor_version_q($db,'INSERT INTO FavorMeta(Clave,Valor) VALUES(?,?)',[$key,$payload])->close();
    return true;
}
