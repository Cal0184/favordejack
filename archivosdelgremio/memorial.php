<?php
declare(strict_types=1);
require_once __DIR__.'/auth.php';
require_once dirname(__DIR__).'/includes/imagenes.php';
header('Cache-Control: private, no-store');
function memorialKey(string $name): string {
    $key=strtr(mb_strtolower($name,'UTF-8'),['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ü'=>'u','ñ'=>'n']);
    return trim(preg_replace('/[^\pL\pN]+/u',' ',$key));
}
function memorialCatalog(): array {
    $files=[];
    foreach (scandir(__DIR__.'/memorial')?:[] as $file) {
        if(!preg_match('/^([\pL\pN_ .\x27()-]+)\.(png|webp|jpe?g)$/iuD',$file,$m) || !is_file(__DIR__.'/memorial/'.$file)) continue;
        // Si el mismo cartel está también en WebP (más liviano), se usa solo el WebP.
        if(strtolower($m[2])!=='webp' && is_file(__DIR__.'/memorial/'.$m[1].'.webp')) continue;
        $key=memorialKey($m[1]);
        if(in_array($key,['mesa','libro','tomo','fondo','portada','pergamino'],true))continue;
        $base=preg_replace('/ (lost|death|dead|muerto|desaparecido|[0-9]+)$/uD','',$key);
        if($base==='')continue;
        $files[$file]=['key'=>$base,'rank'=>str_ends_with($key,' lost')?3:($base!==$key?2:1)];
    }
    return $files;
}
function memorialImages(array $rows,array $catalog):array {
    $index=[];
    foreach($rows as $r){
        foreach([$r['corto'],$r['nombre']] as $raw){
            $key=memorialKey((string)$raw);
            $index[$key][$r['ID']]=2;
            $first=explode(' ',$key)[0];
            $index[$first][$r['ID']]??=1;
        }
    }
    $best=[];$images=[];
    foreach($catalog as $file=>$meta){
        $matches=$index[$meta['key']]??[];
        if(!$matches)continue;
        $top=array_keys($matches,max($matches),true);
        if(count($top)!==1)continue;
        $id=$top[0];$score=10*max($matches)+$meta['rank'];
        if($score>($best[$id]??0)){
            $best[$id]=$score;$images[$id]='archivosdelgremio/memorial/'.$file;
        }elseif($best[$id]===$score)unset($images[$id]);
    }
    return $images;
}
const FIELDS = ['fecha'=>100,'causa'=>400,'mision'=>200,'epitafio'=>700,'palabras'=>1000,'recuerdos'=>3000,'historia'=>4000,'legado'=>3000];
function editable(array $row, ?array $user): bool {
    return $user && ($user['role']==='admin' || ($user['playerId']!=='' && $row['DuenoReal']===$user['playerId']));
}
function category(array $r,array $v): string {
    $c=$v['categoria']??'Auto';
    return $c==='Auto' ? (in_array($r['Estado'],['Muerto','Desaparecido'],true)?$r['Estado']:'') : $c;
}
function posterPath(string $v): string {
    $path=ltrim($v,'/');
    if (!preg_match('~^(media/memorial|archivosdelgremio/(memorial|assets|img))/[\pL\pN_ .\x27()/-]+\.(?:png|webp|jpe?g)$~iuD',$path) || str_contains($path,'..')) return '';
    if (is_file(dirname(__DIR__).'/'.$path)) return $path;
    // Carteles guardados como PNG/JPG que luego se pasaron a WebP con el mismo nombre.
    $webp=preg_replace('/\.(?:png|jpe?g)$/iD','.webp',$path);
    return $webp!==$path && is_file(dirname(__DIR__).'/'.$webp)?$webp:'';
}
// Lectura de la edición anterior, si está instalada. Nunca se escribe en esa tabla.
function prior(mysqli $db): array {
    if (!$db->query("SHOW TABLES LIKE 'PersonajeMemorial'")->num_rows) return [];
    $out=[];
    foreach($db->query('SELECT * FROM PersonajeMemorial') as $row){
        $a=[];
        foreach($row as $column=>$value)$a[str_replace('_','',strtolower($column))]=$value;
        $id=$a['personajeid']??$a['idpersonaje']??null;
        if (!$id || isset($out[$id])) throw new RuntimeException('Revisa la estructura de la edición anterior.');
        $v=[];
        foreach(FIELDS as $field=>$limit) $v[$field]=(string)($a[$field]??'');
        $v['palabras']=$a['ultimaspalabras']??$v['palabras'];
        $v['mision']=$a['ultimamision']??$v['mision'];
        $v['fecha']=$a['fechaacontecimiento']??$a['fechaevento']??$a['fechasuceso']??$v['fecha'];
        $v['causa']=$a['causamuerte']??$v['causa'];
        $cat=mb_strtolower((string)($a['categoria']??$a['tipo']??''));
        $v['categoria']=match($cat){
            'muerto','fallecido','muerte'=>'Muerto','desaparecido','desaparicion','desaparición'=>'Desaparecido',
            'ascendido','ascension','ascensión'=>'Ascendido','legado','otro'=>'Legado',default=>'Auto'
        };
        $path=(string)($a['cartel']??$a['cartelurl']??$a['cartelruta']??$a['cartelpath']??$a['rutacartel']??$a['imagenurl']??'');
        $v['cartel']=posterPath($path);
        if (!$v['cartel'] && $path!==''){
            foreach(['media/memorial/','archivosdelgremio/memorial/','archivosdelgremio/'] as $prefix){
                $v['cartel']=posterPath($prefix.$path);
                if($v['cartel'])break;
            }
        }
        if ($path!=='' && !$v['cartel']) error_log('Memorial: cartel anterior no localizado para '.$id);
        $out[$id]=$v;
    }
    return $out;
}
function uploadPoster(array $file): string {
    $tmp=$file['tmp_name']??'';
    if ($file['error']!==UPLOAD_ERR_OK || !is_uploaded_file($tmp) || filesize($tmp)>8388608) throw new DomainException('Sube una imagen de hasta 8 MB.');
    $i=@getimagesize($tmp);
    if (!$i || !in_array($i[2],[IMAGETYPE_PNG,IMAGETYPE_JPEG,IMAGETYPE_WEBP],true) || $i[0]*$i[1]>16000000 || !favor_image_gd_ready() || !($im=favor_image_open($tmp))) throw new DomainException('Usa PNG, JPG o WebP de hasta 16 megapíxeles. Se requiere GD.');
    $path='media/memorial/'.bin2hex(random_bytes(16)).'.webp';
    $dest=dirname(__DIR__).'/'.$path;
    if (!is_dir(dirname($dest))) @mkdir(dirname($dest),0775,true);
    if (!favor_image_save($im,$dest,101)) throw new DomainException('No se pudo guardar el cartel. Revisa media/memorial.');
    return $path;
}
$post=$_SERVER['REQUEST_METHOD']==='POST';
try {
    favor_session_start();
    if ($post) favor_verify_csrf($_POST['csrf']??null);
    $user=$post?favor_require_login():favor_current_user(true);
    $csrf=$user?favor_csrf():'';
    favor_session_close();
    $db=favor_db();
    $old=prior($db);
    $dm=($user['role']??'')==='admin';
    $catalog=memorialCatalog();
    $posters=array_keys($catalog);
    $removed=guild_removed_profiles($db);
    $sql="SELECT p.ID,p.DuenoReal,p.Estado,p.Nombre corto,j.Nombre propietario,p.PortraitUrl,p.IconUrl,COALESCE(NULLIF(pp.NombreCompleto,''),p.Nombre) nombre,m.Valor
        FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.DuenoReal LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID
        LEFT JOIN FavorMeta m ON m.Clave=CONCAT('mem:',SHA2(p.ID,256))
        WHERE p.FusionadoEn IS NULL AND p.Tipo='PJ'";
    $entries=[];$choices=[];
    if ($post) {
        $db->begin_transaction();
        $id=(string)($_POST['id']??'');
        $stmt=$db->prepare($sql.' AND p.ID=? FOR UPDATE');
        $stmt->bind_param('s',$id); $stmt->execute();
        $rows=$stmt->get_result();
    } else $rows=$db->query($sql.' ORDER BY nombre,p.ID');
    // Solo se infiere la ilustración. La identidad y los permisos siempre proceden del ID.
    if (!$post) {
        $rows=$rows->fetch_all(MYSQLI_ASSOC);
        $automatic=memorialImages($rows,$catalog);
    }
    foreach($rows as $r){
        $id=(string)$r['ID'];
        if (isset($removed[$id])) continue;
        $can=editable($r,$user);
        $v=$r['Valor']!==null?json_decode($r['Valor'],true,32,JSON_THROW_ON_ERROR):($old[$id]??[]);
        $rev=hash('sha256',json_encode($v));
        if ($post) {
            if (!$can) break;
            if (!$dm && (!category($r,$v) || isset($_POST['categoria']))) throw new DomainException('Solo el DM puede inscribir o cambiar la categoría.');
            if ($dm && !isset($_POST['categoria'])) throw new DomainException('Elige la categoría.');
            if ($rev!==($_POST['rev']??'')) throw new DomainException('El recuerdo cambió. Recarga antes de editar.');
            $v['categoria']=$dm?$_POST['categoria']:($v['categoria']??'Auto');
            if (!in_array($v['categoria'],['Auto','Muerto','Desaparecido','Ascendido','Legado'],true)) throw new DomainException('Categoría inválida.');
            foreach(FIELDS as $k=>$max){
                $v[$k]=trim((string)($_POST[$k]??''));
                if(mb_strlen($v[$k])>$max) throw new DomainException('Texto demasiado largo en '.$k);
            }
            $file=$_POST['coleccion']??'';
            if($file==='auto')unset($v['cartel']);
            elseif(isset($catalog[$file]))$v['cartel']='archivosdelgremio/memorial/'.$file;
            elseif($file!=='')throw new DomainException('El cartel ya no está disponible.');
            if (($_FILES['archivo']['error']??4)!==4) $v['cartel']=uploadPoster($_FILES['archivo']);
            $value=json_encode($v,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
            $key='mem:'.hash('sha256',$id);
            $q=$db->prepare('INSERT INTO FavorMeta(Clave,Valor) VALUES(?,?) ON DUPLICATE KEY UPDATE Valor=VALUES(Valor)');
            $q->bind_param('ss',$key,$value); $q->execute(); $db->commit();
            header('Content-Type: application/json');echo '{"ok":true}';exit;
        }
        $cat=category($r,$v);
        if (!$dm && !$cat) continue;
        $path=posterPath($v['cartel']??'');
        $path=$path ?: ($automatic[$id]??'');
        $portrait=favor_asset_existing($r['PortraitUrl']) ?: favor_asset_existing($r['IconUrl']);
        $src=$path?favor_url($path):favor_asset_url($portrait);
        $item=['id'=>$id,'nombre'=>$r['nombre'],'estado'=>$r['Estado'],'tipo'=>$cat,'can'=>$can,'rev'=>$rev,'datos'=>$v,'src'=>$src,'poster'=>(bool)$path,'owner'=>$dm?$r['propietario']:'','fallback'=>favor_asset_url($portrait)];
        if ($cat) $entries[]=$item;
        if ($dm) $choices[]=$item;
    }
    if ($post) throw new DomainException('No tienes permiso para editar este personaje.');
} catch(Throwable $e){
    if ($post && isset($db)) $db->rollback();
    error_log('Memorial: '.$e->getMessage());
    http_response_code(400);
    $msg=$e instanceof DomainException?$e->getMessage():'No se pudo abrir o guardar el Memorial. Revisa la sesión y el registro del servidor.';
    if($post){header('Content-Type: application/json');echo json_encode(['error'=>$msg]);}else echo $msg;
    exit;
}
?>
<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Memorial de los Caídos</title>
<link rel="stylesheet" href="memorial/libro.css<?= favor_v(__DIR__.'/memorial/libro.css') ?>">
<div class="ambiente" aria-hidden="true"><i class="vela"></i><i class="vela"></i><canvas></canvas></div>
<div id="carga" role="status"><svg viewBox="0 0 100 150" aria-hidden="true"><circle class="halo" cx="50" cy="40" r="38" fill="#ffb24f" opacity=".7" style="filter:blur(14px)"/><path class="llama" d="M50 6C40 24 36 34 40 42C43 49 57 49 60 42C64 34 60 24 50 6Z" fill="#ffcf73"/><path class="llama" d="M50 22C45 32 44 37 46 41C48 45 52 45 54 41C56 37 55 32 50 22Z" fill="#fff4cf"/><rect x="48.5" y="40" width="3" height="10" fill="#2a170c"/><path d="M33 52H67V136H33Z" fill="#e9d6ae"/><path d="M33 52H67V60C60 58 58 66 53 60C49 56 45 64 40 58C37 55 35 60 33 58Z" fill="#f7ead0"/><path d="M20 136H80L74 146H26Z" fill="#8a5a24"/></svg><p>Abriendo el memorial…</p></div>
<nav><a href="index.php" aria-label="Volver a Archivos">‹ Archivos</a><?php if($choices): ?><button id="add" title="Inscribir o editar un personaje" aria-label="Inscribir o editar un personaje">✒ Inscribir o editar</button><?php endif ?></nav>
<h1>Memorial de los Caídos</h1>
<main class="b"><section></section><section></section><button class="turn" id="prev" aria-label="Anterior"></button><button class="turn" id="next" aria-label="Siguiente"></button></main>
<dialog><button aria-label="Cerrar">×</button><div></div></dialog>
<script id="mem" type="application/json"><?= json_encode(compact('entries','choices','csrf','dm','posters')+['limits'=>FIELDS],JSON_HEX_TAG|JSON_THROW_ON_ERROR) ?></script>
<script src="memorial/libro.js<?= favor_v(__DIR__.'/memorial/libro.js') ?>"></script></html>
