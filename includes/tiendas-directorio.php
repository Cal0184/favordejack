<?php
declare(strict_types=1);

require_once __DIR__ . '/paths.php';

/*
 * Directorio de tiendas para la ventana «Tiendas» del Hub.
 *
 * Lee la MISMA fuente que el mapa de Waterdeep (mapa/tiendas.json) con el mismo
 * filtro que mapa/index.php: solo tiendas activas («enabled»), con página y
 * ubicadas en el plano. Así no hay dos listados: una tienda nueva en
 * tiendas.json aparece sola en el mapa y en el Hub.
 *
 * Devuelve solo lo necesario para el directorio (nombre, especialidad, retrato
 * y enlace); nunca carga productos ni fotos de objetos.
 */
function favor_tiendas_directorio(): array
{
    $root = dirname(__DIR__);
    $path = $root . '/mapa/tiendas.json';
    if (!is_file($path)) return [];
    $data = json_decode((string)file_get_contents($path), true);
    if (!is_array($data)) return [];

    // El nombre de El Bazar de Scrachy vive en includes/bazar-nombre.php (si existe).
    if (is_file(__DIR__ . '/bazar-nombre.php')) require_once __DIR__ . '/bazar-nombre.php';
    $bazarId = defined('FAVOR_BAZAR_MAPA') ? (string)constant('FAVOR_BAZAR_MAPA') : '';

    $tiendas = [];
    foreach ($data as $shop) {
        if (!is_array($shop) || empty($shop['enabled']) || empty($shop['url']) || !isset($shop['x'], $shop['y'])) continue;

        $id = (string)($shop['id'] ?? '');
        $name = (string)($shop['name'] ?? '');
        $sellers = [];
        $image = '';
        foreach (($shop['sellers'] ?? []) as $i => $seller) {
            if (!is_array($seller)) continue;
            $sellerName = (string)($seller['name'] ?? '');
            if ($id !== '' && $id === $bazarId && $i === 0 && defined('FAVOR_BAZAR_MERCADER')) $sellerName = (string)constant('FAVOR_BAZAR_MERCADER');
            if ($sellerName !== '') $sellers[] = $sellerName;
            if ($image === '' && !empty($seller['image'])) $image = favor_tiendas_imagen((string)$seller['image']);
        }
        if ($id !== '' && $id === $bazarId && defined('FAVOR_BAZAR_NOMBRE')) $name = (string)constant('FAVOR_BAZAR_NOMBRE');

        $url = (string)$shop['url'];
        if (!preg_match('#^(?:[a-z][a-z0-9+.-]*:|//)#i', $url)) $url = favor_url($url);

        $tiendas[] = [
            'id' => $id,
            'nombre' => $name,
            'especialidad' => (string)($shop['category'] ?? ''),
            'url' => $url,
            'imagen' => $image,
            'vendedores' => $sellers,
        ];
    }
    return $tiendas;
}

/** Las imágenes de tiendas.json son relativas a mapa/ («../media/shops/…»): se pasan a la raíz. */
function favor_tiendas_imagen(string $value): string
{
    if ($value === '' || preg_match('#^(?:[a-z][a-z0-9+.-]*:|//|data:)#i', $value)) return $value;
    $value = preg_replace('#^(?:\./)?(?:\.\./)+#', '', $value) ?? $value;
    if (!is_file(dirname(__DIR__) . '/' . ltrim($value, '/'))) return '';
    return favor_url($value);
}
