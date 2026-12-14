<?php
declare(strict_types=1);
require_once dirname(__DIR__).'/includes/paths.php';
$id = trim((string)($_GET['id'] ?? ''));
$query = preg_match('/^[A-Za-z0-9_-]{1,100}$/D', $id)
    ? '?'.http_build_query(['character'=>$id,'imagenes'=>'1']) : '';
header('Cache-Control: no-store');
header('Location: '.favor_url('archivosdelgremio/'.$query), true, 302);
exit;
