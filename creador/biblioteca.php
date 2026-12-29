<?php
declare(strict_types=1);

/*
 * Creador de Hojas · números de la Biblioteca del gremio.
 *
 * Las fichas de wikidot/privado/ (razas, trasfondos, subclases) traen solo texto. Aquí se leen
 * del texto en inglés los números que el creador necesita: mejora de características, tamaño,
 * velocidades, visión en la oscuridad, habilidades e idiomas. Lo que no se puede leer con
 * seguridad queda en «revisar» para que el jugador lo anote a mano (y el DM lo vea).
 *
 * El resultado se guarda en wikidot/privado/_creador.json (dato vivo, dentro de la carpeta ya
 * bloqueada) y se rehace solo cuando cambia alguna ficha o el permiso de lectura.
 */

const CRD_BIBLIOTECA_VERSION = 5;
const CRD_CAR = ['strength' => 'fue', 'dexterity' => 'des', 'constitution' => 'con',
    'intelligence' => 'int', 'wisdom' => 'sab', 'charisma' => 'car'];
const CRD_HAB = ['acrobatics' => 'acrobacias', 'animal handling' => 'animales', 'arcana' => 'arcanos',
    'athletics' => 'atletismo', 'deception' => 'engano', 'history' => 'historia', 'insight' => 'perspicacia',
    'intimidation' => 'intimidacion', 'investigation' => 'investigacion', 'medicine' => 'medicina',
    'nature' => 'naturaleza', 'perception' => 'percepcion', 'performance' => 'interpretacion',
    'persuasion' => 'persuasion', 'religion' => 'religion', 'sleight of hand' => 'manos', 'stealth' => 'sigilo',
    'survival' => 'supervivencia'];
const CRD_IDIOMAS = ['common' => 'Común', 'dwarvish' => 'Enano', 'elvish' => 'Élfico', 'giant' => 'Gigante',
    'gnomish' => 'Gnomo', 'goblin' => 'Goblin', 'halfling' => 'Mediano', 'orc' => 'Orco', 'abyssal' => 'Abisal',
    'celestial' => 'Celestial', 'draconic' => 'Dracónico', 'deep speech' => 'Habla profunda', 'infernal' => 'Infernal',
    'primordial' => 'Primordial', 'sylvan' => 'Silvano', 'undercommon' => 'Infracomún', 'aquan' => 'Acuano',
    'auran' => 'Aurano', 'ignan' => 'Ignano', 'terran' => 'Terrano', 'gith' => 'Gith', 'druidic' => 'Druídico',
    "thieves' cant" => 'Jerga de ladrones', 'sphinx' => 'Esfinge', 'minotaur' => 'Minotauro',
    'leonin' => 'Leonino', 'quori' => 'Quori', 'kraul' => 'Kraul', 'loxodon' => 'Loxodonte', 'merfolk' => 'Tritón',
    'vedalken' => 'Vedalken', 'aarakocra' => 'Aarakocra', 'grung' => 'Grung', 'kenku' => 'Kenku'];
const CRD_NUMEROS = ['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'a' => 1, 'an' => 1, 'any' => 1];
const CRD_CLASES = ['barbarian' => 'barbaro', 'bard' => 'bardo', 'warlock' => 'brujo', 'cleric' => 'clerigo',
    'druid' => 'druida', 'ranger' => 'explorador', 'fighter' => 'guerrero', 'sorcerer' => 'hechicero',
    'wizard' => 'mago', 'monk' => 'monje', 'paladin' => 'paladin', 'rogue' => 'picaro', 'artificer' => 'artifice',
    'blood' => 'cazador-de-sangre', 'mystic' => 'mistico'];

/** Divide un texto Markdown en secciones por sus títulos «## » y «### ». */
function crd_secciones(string $md): array
{
    $out = [['nivel' => 1, 'titulo' => '', 'cuerpo' => '']];
    foreach (preg_split('/\R/u', $md) ?: [] as $linea) {
        if (preg_match('/^(#{2,3})\s+(.+?)\s*#*$/u', $linea, $m)) {
            $out[] = ['nivel' => strlen($m[1]), 'titulo' => trim(str_replace('*', '', $m[2])), 'cuerpo' => ''];
        } else {
            $out[count($out) - 1]['cuerpo'] .= $linea . "\n";
        }
    }
    return $out;
}

/** Los rasgos de una sección: viñetas «- **Nombre.** texto» (o párrafos «***Nombre.*** texto»). */
function crd_rasgos(string $cuerpo): array
{
    $out = [];
    foreach (preg_split('/\R/u', $cuerpo) ?: [] as $linea) {
        if (preg_match('/^\s{0,1}(?:[-*]\s+)?\*{2,3}([^*]{2,80}?)[.:]\*{2,3}\s*(.*)$/u', $linea, $m)) {
            $out[] = ['n' => trim($m[1]), 't' => trim($m[2])];
        } elseif ($out && trim($linea) !== '' && preg_match('/^\s+[-*]\s+/u', $linea)) {
            $out[count($out) - 1]['t'] .= ' ' . trim(preg_replace('/^\s+[-*]\s+/u', '', $linea));
        }
    }
    return $out;
}

function crd_rasgo(array $rasgos, string $patron): ?string
{
    foreach ($rasgos as $r) {
        if (preg_match($patron, $r['n'])) return $r['t'];
    }
    return null;
}

/** Lista de habilidades nombradas en un texto («Perception and Stealth», «Acrobatics, Athletics»). */
function crd_habilidades(string $t): array
{
    $out = [];
    foreach (CRD_HAB as $en => $id) {
        if (preg_match('/\b' . preg_quote($en, '/') . '\b/i', $t)) $out[] = $id;
    }
    return $out;
}

/** Mejora de características. Devuelve ['car' => [...]] y/o ['car_elige' => [...]] o null. */
function crd_mejora(string $t): ?array
{
    $t = str_replace(['’', '*'], ["'", ''], $t);
    $out = [];
    // Mejora libre (Monstruos del multiverso y posteriores): +2/+1, y a veces también +1/+1/+1.
    if (preg_match('/increase one (?:ability )?score by 2,? and (?:increase )?a different (?:one|score) by 1(,? or (?:you )?increase three different scores by 1)?/i', $t, $m)) {
        return ['car_flexible' => !empty($m[1]) ? ['2+1', '1+1+1'] : ['2+1']];
    }
    if (preg_match('/ability scores each increase by 1/i', $t)) {
        return ['car' => array_fill_keys(array_values(CRD_CAR), 1)];
    }
    $nombres = implode('|', array_keys(CRD_CAR));
    // «Your Dexterity and Wisdom scores each increase by 1», «Your Strength, Constitution, and Charisma scores…»
    if (preg_match_all('/\b((?:(?:' . $nombres . '),?\s+(?:and\s+)?)+(?:' . $nombres . ')) scores (?:each )?increase by (\d)/i', $t, $mm, PREG_SET_ORDER)) {
        foreach ($mm as $m) {
            preg_match_all('/' . $nombres . '/i', $m[1], $nn);
            foreach ($nn[0] as $n) $out['car'][CRD_CAR[strtolower($n)]] = (int)$m[2];
        }
    }
    if (preg_match_all('/\b(' . $nombres . ') score (?:increases|increase|is increased) by (\d)/i', $t, $mm, PREG_SET_ORDER)) {
        foreach ($mm as $m) $out['car'][CRD_CAR[strtolower($m[1])]] = (int)$m[2];
    }
    // «one other ability score of your choice increases by 1», «Two different ability scores of your choice increase by 1»
    if (preg_match('/\b(one|two|three)(?: other| different)* ability scores? (?:of your choice )?(?:each )?increases? by (\d)/i', $t, $m)) {
        $out['car_elige'] = ['elige' => CRD_NUMEROS[strtolower($m[1])], 'bono' => (int)$m[2]];
    }
    return $out ?: null;
}

/** Idiomas: ['idiomas' => [...], 'idiomas_elige' => n]. */
function crd_idiomas(string $t): array
{
    $out = [];
    if (preg_match('/speak, read, and write ([^.]+)/i', $t, $m)) $t = $m[1];
    // «One of your choice of Celestial, Draconic, Goblin, or Minotaur», «Choose two of the following: …»
    if (preg_match('/\b(one|two|three)\b[^.:]*?(?:of your choice of|of the following|of)\s*:?\s*([^.]+)/i', $t, $m)) {
        $de = [];
        foreach (CRD_IDIOMAS as $en => $es) {
            if (preg_match('/\b' . preg_quote($en, '/') . '\b/i', $m[2])) $de[] = $es;
        }
        if (count($de) > 1) return ['idiomas_elige' => CRD_NUMEROS[strtolower($m[1])], 'idiomas_de' => $de];
    }
    foreach (CRD_IDIOMAS as $en => $es) {
        if (preg_match('/\b' . preg_quote($en, '/') . '\b(?! (?:languages?|of your choice))/i', $t)) $out['idiomas'][] = $es;
    }
    if (preg_match('/\b(one|two|three|an?)\s+(?:other|extra|additional)?\s*languages?\b(?! you (?:already )?know)/i', $t, $m)
        || preg_match('/\b(one|two|three)\s+(?:of your choice|languages? of your choice)/i', $t, $m)) {
        $out['idiomas_elige'] = CRD_NUMEROS[strtolower($m[1])] ?? 1;
    }
    return $out;
}

/** Los números de un bloque de rasgos de raza. */
function crd_numeros_raza(array $rasgos): array
{
    $d = [];
    $asi = crd_rasgo($rasgos, '/^ability score increase/i');
    if ($asi !== null && ($m = crd_mejora($asi))) $d += $m;
    if (($t = crd_rasgo($rasgos, '/^size$/i')) !== null) {
        $tam = [];
        if (preg_match('/\bsmall\b/i', $t)) $tam[] = 'Pequeño';
        if (preg_match('/\bmedium\b/i', $t)) $tam[] = 'Mediano';
        if ($tam) $d['tam'] = $tam;
    }
    $todo = implode("\n", array_map(static fn(array $r): string => $r['n'] . '. ' . $r['t'], $rasgos));
    if (($t = crd_rasgo($rasgos, '/^speed$/i')) !== null || preg_match('/walking speed is \d+/i', $todo)) {
        $t ??= $todo;
        if (preg_match('/walking speed (?:is|of) (\d+)/i', $t, $m)) $d['vel'] = (int)$m[1];
        foreach (['vuelo' => 'flying', 'trepar' => 'climbing', 'nado' => 'swimming'] as $k => $en) {
            if (preg_match('/' . $en . ' speed (?:of |equal to )?(\d+|your walking speed)/i', $todo, $m)) {
                $d[$k] = ctype_digit($m[1]) ? (int)$m[1] : ($d['vel'] ?? 'igual');
            }
        }
    }
    if (($t = crd_rasgo($rasgos, '/darkvision/i')) !== null && preg_match('/(\d+) feet/i', $t, $m)) $d['vision'] = (int)$m[1];
    $hab = [];
    $elige = null;
    foreach ($rasgos as $r) {
        $t = $r['t'];
        if (preg_match('/proficiency (?:in|with) (one|two|three) (?:of the following )?skills?(?: of your choice)?(?:[:,] ([^.]+))?/i', $t, $m)) {
            $de = isset($m[2]) ? crd_habilidades($m[2]) : [];
            $elige = ['elige' => CRD_NUMEROS[strtolower($m[1])], 'de' => $de ?: array_values(CRD_HAB)];
        } elseif (preg_match('/proficiency (?:in|with) the ([A-Za-z ,]+?) skills?\b/i', $t, $m)) {
            $hab = array_merge($hab, crd_habilidades($m[1]));
        }
    }
    if ($hab) $d['habilidades'] = array_values(array_unique($hab));
    if (crd_rasgo($rasgos, '/^feats?$/i') !== null) $d['dote'] = 1;
    // Cómo suele verse: el texto (en español si lo hay) de los rasgos «Age» y «Size».
    foreach (['edad' => '/^age$/i', 'tamano' => '/^size$/i'] as $k => $pat) {
        foreach ($rasgos as $r) {
            if (preg_match($pat, $r['n'])) $d['aspecto'][$k] = mb_substr(trim($r['es_t'] ?? $r['t']), 0, 400);
        }
    }
    // Y solo los números (edad adulta, vida, altura en pulgadas, peso en libras): datos, no texto.
    $num = crd_aspecto_numeros((string)crd_rasgo($rasgos, '/^age$/i'), (string)crd_rasgo($rasgos, '/^size$/i'));
    if ($num) $d['aspectoNum'] = $num;
    if ($elige) $d['habilidades_elige'] = $elige;
    if (($t = crd_rasgo($rasgos, '/^languages?$/i')) !== null) $d += crd_idiomas($t);
    $d['rasgos'] = array_values(array_map(static fn(array $r): string => $r['es'] ?? $r['n'], array_filter($rasgos,
        static fn(array $r): bool => !preg_match('/^(ability score increase|age|alignment|size|speed|languages?|creature type|type)$/i', $r['n']))));
    return $d;
}

/**
 * Una raza de la biblioteca: sus versiones (una por libro, «## ») y, dentro, sus subrazas («### »).
 * Una versión sin rasgos propios (p. ej. «Explorer's Guide to Wildemount» con solo una subraza)
 * toma la base de la primera versión que sí los tiene.
 */
function crd_raza(array $e): array
{
    $secs = crd_secciones((string)($e['original'] ?? ''));
    $secsEs = crd_secciones((string)($e['traduccion'] ?? ''));
    // La traducción conserva títulos y viñetas: si cuadran, los nombres en español salen de ahí.
    $alineadas = count($secsEs) === count($secs);
    $versiones = [];
    $actual = null;
    foreach ($secs as $k => $s) {
        $rasgos = crd_rasgos($s['cuerpo']);
        $n_es = $alineadas ? rtrim($secsEs[$k]['titulo'], ' .:') : '';
        if ($alineadas) {
            $rEs = crd_rasgos($secsEs[$k]['cuerpo']);
            if (count($rEs) === count($rasgos)) {
                foreach ($rasgos as $j => $r) { $rasgos[$j]['es'] = $rEs[$j]['n']; $rasgos[$j]['es_t'] = $rEs[$j]['t']; }
            }
        }
        if ($s['nivel'] <= 2) {
            if ($actual) $versiones[] = $actual;
            $actual = ['titulo' => $s['titulo'] ?: (string)($e['libro'] ?? ''), 'base' => crd_numeros_raza($rasgos), 'subrazas' => []];
            continue;
        }
        $num = crd_numeros_raza($rasgos);
        if (count($num) === 1 && !$num['rasgos']) continue; // título de tabla o de nota, sin rasgos
        if ($actual === null) $actual = ['titulo' => (string)($e['libro'] ?? ''), 'base' => ['rasgos' => []], 'subrazas' => []];
        $sinBase = !isset($actual['base']['car']) && !isset($actual['base']['car_flexible']) && !isset($actual['base']['vel']);
        if ($sinBase && empty($actual['subrazas']) && preg_match('/(traits|features|rasgos)$/i', $s['titulo'])) {
            $actual['base'] = array_merge($actual['base'], $num); // «Autognome Traits», «Zendikar Features»: es la base
            continue;
        }
        $num['reemplaza'] = (bool)preg_match('/\breplace/i', $s['cuerpo']);
        $actual['subrazas'][] = ['n' => $n_es !== '' ? $n_es : $s['titulo'], 'en' => $s['titulo']] + $num;
    }
    if ($actual) $versiones[] = $actual;
    $versiones = array_values(array_filter($versiones, static fn(array $v): bool => count($v['base']) > 1 || $v['subrazas']));
    $plantilla = null;
    foreach ($versiones as $v) {
        if (isset($v['base']['vel'])) { $plantilla = $v['base']; break; }
    }
    foreach ($versiones as &$v) {
        if ($plantilla && !isset($v['base']['vel']) && $v['subrazas']) {
            $v['base'] = array_merge($plantilla, array_filter($v['base'], static fn($x): bool => $x !== []));
            $v['hereda'] = true;
        }
        $v['revisar'] = crd_revisar_raza($v);
    }
    unset($v);
    return ['id' => $e['id'], 'n' => (string)$e['n'], 'en' => (string)($e['en'] ?? ''), 'libro' => (string)($e['libro'] ?? ''),
        'grupo' => rtrim((string)($e['grupo'] ?? ''), ' .'), 'ua' => str_ends_with((string)$e['id'], '-ua') || str_contains((string)$e['id'], '-ua-'), 'versiones' => $versiones];
}

function crd_revisar_raza(array $v): array
{
    $b = $v['base'];
    $falta = [];
    $tieneCar = isset($b['car']) || isset($b['car_elige']) || isset($b['car_flexible']);
    foreach ($v['subrazas'] as $s) $tieneCar = $tieneCar || isset($s['car']) || isset($s['car_elige']) || isset($s['car_flexible']);
    if (!$tieneCar) $falta[] = 'mejora de características';
    if (!isset($b['vel'])) $falta[] = 'velocidad';
    if (!isset($b['tam'])) $falta[] = 'tamaño';
    if (!isset($b['idiomas']) && !isset($b['idiomas_elige'])) $falta[] = 'idiomas';
    return $falta;
}

/** Un trasfondo de la biblioteca: «**Skill Proficiencies:** …», «**Equipment:** …». */
function crd_trasfondo(array $e): array
{
    $o = str_replace('’', "'", (string)($e['original'] ?? ''));
    $campo = static function (string $md, string $etq): ?string {
        return preg_match('/^\*\*' . $etq . ':?\*\*:?\s*(.+)$/mi', $md, $m) ? trim($m[1]) : null;
    };
    $n = trim(preg_replace('/^(?:Antecedentes?|Trasfondo)\s*:\s*/iu', '', (string)$e['n']), " \"'");
    $en = trim(preg_replace('/^Background\s*:\s*/i', '', (string)($e['en'] ?? '')));
    if (mb_strlen($n) > 40 && $en !== '') $n = $en; // traducción automática que se fue en explicaciones
    $d = ['id' => $e['id'], 'n' => $n, 'en' => $en, 'libro' => (string)($e['libro'] ?? ''), 'grupo' => mb_strlen((string)($e['grupo'] ?? '')) <= 40 ? rtrim((string)($e['grupo'] ?? ''), ' .') : ''];
    $falta = [];
    $hab = $campo($o, 'Skill Proficiencies');
    if ($hab !== null) {
        $d['habilidades'] = crd_habilidades(preg_replace('/(?:one|two) (?:of your choice )?(?:from|among)[^.;]*/i', '', $hab));
        if (preg_match('/\b(one|two)\b[^.]*?(?:choice|from|among)\s*:?\s*([^.;]*)/i', $hab, $m)) {
            $de = crd_habilidades($m[2]);
            $d['habilidades_elige'] = ['elige' => CRD_NUMEROS[strtolower($m[1])], 'de' => $de ?: array_values(CRD_HAB)];
        }
        if (count($d['habilidades']) + ($d['habilidades_elige']['elige'] ?? 0) !== 2) $falta[] = 'habilidades';
    } else {
        $falta[] = 'habilidades';
    }
    if (($t = $campo($o, 'Languages') ?? $campo($o, 'Language Proficiencies')) !== null) $d += crd_idiomas($t);
    if (($t = $campo($o, 'Tool Proficiencies')) !== null) $d['herramientas_en'] = $t;
    if (($t = $campo($o, 'Equipment')) !== null) {
        // La wiki mete la ficha emergente del objeto en el texto: «A crowbarValue:2gp Weight:5lbs, …».
        $t = trim(preg_replace('/\s*Value:\s*\S+\s*Weight:\s*\S+/i', '', $t));
        $d['equipo_en'] = $t;
        if (preg_match('/(?:containing|with)\s+(\d+)\s*gp\b/i', $t, $m) || preg_match_all('/(\d+)\s*gp\b/i', $t, $mm) && ($m = [0, end($mm[1])])) {
            $d['po'] = (int)$m[1];
        }
    } else {
        $falta[] = 'equipo';
    }
    $tr = (string)($e['traduccion'] ?? '');
    foreach (['herramientas' => 'Competencias? con herramientas', 'equipo' => 'Equipo', 'idiomas_texto' => 'Idiomas'] as $k => $etq) {
        if (preg_match('/^\*\*' . $etq . ':?\*\*:?\s*(.+)$/miu', $tr, $m)) {
            // Quita el valor y el peso que la ficha emergente de la wiki dejó en el texto.
            $d[$k] = crd_sin_valor_peso($m[1]);
        }
    }
    if (preg_match('/^##\s*Feature:\s*(.+)$/mi', $o, $m)) $d['rasgo_en'] = trim($m[1]);
    $sug = crd_sugeridas($o, $tr);
    if ($sug) $d['sugeridas'] = $sug;
    if (preg_match('/^##\s*(?:Rasgo|Característica|Atributo)[^:]*:\s*(.+)$/miu', $tr, $m) && mb_strlen($m[1]) <= 60) {
        $d['rasgo'] = rtrim(trim($m[1]), ' .');
    }
    if (($dote = crd_dote_trasfondo($o)) !== null) $d['dote'] = $dote;
    $d['revisar'] = $falta;
    return $d;
}

/**
 * Números del aspecto leídos del texto en inglés de «Age» y «Size». Solo lo que se lee con seguridad:
 * si el texto no trae la cifra, no se inventa (p. ej. «live less than a century» queda sin número).
 */
function crd_aspecto_numeros(string $edad, string $tam): array
{
    $d = [];
    $edad = str_replace(',', '', $edad);
    if ($edad !== '') {
        if (preg_match('/(?:same rate as humans|as humans do|like humans)/i', $edad)) $d['adultoHumano'] = true;
        preg_match_all('/(?<![\d.])(\d{1,4})(?!\d|\.\d)/', $edad, $mm, PREG_OFFSET_CAPTURE);
        $nums = [];
        foreach ($mm[1] as [$v, $pos]) {
            if ((int)$v < 1 || (int)$v > 2000) continue;
            // La palabra clave más cercana antes de la cifra decide si es la edad adulta o la vida.
            $antes = strtolower(substr($edad, max(0, $pos - 50), min(50, $pos)));
            $dist = static function (string $re) use ($antes): int {
                if (!preg_match_all($re, $antes, $k, PREG_OFFSET_CAPTURE)) return 999;
                $ult = end($k[0]);
                return strlen($antes) - (int)$ult[1];
            };
            $dv = $dist('/live|lives|lifespan|life span|old|die|longer than|exceed|century/');
            $da = $dist('/adult|matur|young until|age of|grown|reach/');
            $nums[] = ['v' => (int)$v, 'tipo' => ($dv === 999 && $da === 999) ? '' : ($dv < $da ? 'vida' : 'adulto')];
        }
        $ad = array_values(array_filter($nums, static fn($n) => $n['tipo'] === 'adulto'));
        $vi = array_values(array_filter($nums, static fn($n) => $n['tipo'] === 'vida'));
        if ($vi) $d['vida'] = max(array_column($vi, 'v'));
        // La última cifra de adultez («…a los 3 años tienen el tamaño de un niño, y son adultos a los 15») y menor que la vida.
        $ad = array_values(array_filter($ad, static fn($n) => !isset($d['vida']) || $n['v'] < $d['vida']));
        if ($ad) $d['adulto'] = end($ad)['v'];
        if (!$ad && !$vi && count($nums) >= 2) { $d['adulto'] = $nums[0]['v']; $d['vida'] = max(array_column($nums, 'v')); }
        if (isset($d['vida'], $d['adulto']) && $d['vida'] <= $d['adulto']) unset($d['vida']);
    }
    $tam = str_replace(',', '', $tam);
    if ($tam !== '') {
        $pies = '(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)';
        $n = static fn(string $x): float => is_numeric($x) ? (float)$x : (float)(['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8][strtolower($x)] ?? 0);
        if (preg_match('/(?:between|from)\s+(?:about\s+|roughly\s+|under\s+|barely\s+)?' . $pies . '(?:\s*(?:feet|foot))?\s*(?:and|to)\s+(?:about\s+|over\s+|well over\s+)?' . $pies . '\s*(?:feet|foot)/i', $tam, $m)) {
            $a = (int)round($n($m[1]) * 12); $b = (int)round($n($m[2]) * 12);
            if ($a > 0 && $b >= $a) $d['altura'] = [$a, $b];
        } elseif (preg_match('/(?:about|around|averag\w*|roughly|nearly|almost|over|well over|stand)\s+(?:about\s+)?' . $pies . '\s*(?:feet|foot)\s*tall/i', $tam, $m)) {
            $a = (int)round($n($m[1]) * 12);
            if ($a > 0) $d['altura'] = [$a, $a];
        }
        if (preg_match('/between\s+(\d+)\s*(?:pounds\s*)?and\s+(\d+)\s*pounds/i', $tam, $m)) {
            if ((int)$m[2] >= (int)$m[1]) $d['peso'] = [(int)$m[1], (int)$m[2]];
        } elseif (preg_match('/(\d+)\s*pounds/i', $tam, $m)) {
            $d['peso'] = [(int)$m[1], (int)$m[1]];
        }
    }
    return $d;
}

/**
 * La dote que da un trasfondo, leída del texto en inglés: «You gain the Tough feat», «You gain the Lucky,
 * Magic Initiate, or Skilled feat (your choice)». Las «Crónicas heroicas» pueden darla según una tabla.
 */
function crd_dote_trasfondo(string $o): ?array
{
    $o = str_replace('’', "'", $o);
    $slug = static fn(string $x): string => 'feat-' . trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower($x)), '-');
    foreach (preg_split('/\R/', $o) ?: [] as $linea) {
        if (str_starts_with(ltrim($linea), '|')) continue; // en una tabla (Crónicas heroicas) depende de la tirada
        if (preg_match('/you gain the ([A-Za-z][^.]{1,90}?) feat\b/i', $linea, $m)) {
            $ops = preg_split('/\s*,\s*(?:or\s+)?|\s+or\s+/', trim($m[1])) ?: [];
            $ops = array_values(array_filter(array_map('trim', $ops), static fn($x) => $x !== '' && mb_strlen($x) <= 40));
            if ($ops) return ['en' => $ops, 'ids' => array_map($slug, $ops), 'elige' => count($ops) > 1];
        }
    }
    if (preg_match('/^\s*\|.*\bthe ([A-Za-z][A-Za-z\' ]{2,40}) feat\b/mi', $o)) return ['en' => [], 'ids' => [], 'tabla' => true];
    return null;
}

/** Quita el valor y el peso que la ficha emergente de la wiki dejó en el texto traducido. */
function crd_sin_valor_peso(string $v): string
{
    $mon = '(?:\s*\(individualmente\))?(?:\s*(?:po|pp|pc|pe|ppt|gp|sp|cp)\b|\s*(?:monedas?|piezas?|céntimos?|sellos?)\s+de\s+(?:oro|plata|cobre|electro|platino))?';
    $v = preg_replace([
        '/\s*\((?:valor|value)\s*:[^)]*\)/iu',
        '/[,.]?\s*valor\s*:\s*[\d.,\/]+' . $mon . '\.?(?:\s*,?\s*peso\s*:\s*[\d.,\/\-–]*\s*(?:libras?|lb)?\.?)?/iu',
        '/[,.]?\s*peso\s*:\s*[\d.,\/\-–]+\s*(?:libras?|lb)?\.?/iu',
        '/[,.]?\s*\d+\s*libras?\.?/iu',
        '/\s*\d+\s*(?:pp|pc|po)\s*\((?:con un peso|el peso)[^)]*\)/iu',
    ], '', $v);
    $v = preg_replace(['/(\p{Ll}|\d|\))(\p{Lu})/u', '/\s+([,.])/u', '/([,.])[,.]+/u'], ['$1. $2', '$1', '$1'], (string)$v);
    return trim((string)$v, " ,");
}

/** Clases que no están en el SRD y cuya página completa trae la biblioteca. */
const CRD_CLASES_BIBLIOTECA = ['artificer' => 'artifice', 'blood-hunter' => 'cazador-de-sangre', 'mystic' => 'mistico'];

/** Tablas «| d8 | … |» de un texto Markdown: [['titulo' => …, 'filas' => [...]], …]. */
function crd_tablas_d(string $md): array
{
    $out = [];
    $actual = null;
    foreach (preg_split('/\R/u', $md) ?: [] as $linea) {
        $l = trim($linea);
        if (preg_match('/^\|\s*d\d+\s*\|\s*([^|]+?)\s*\|/iu', $l, $m)) {
            if ($actual) $out[] = $actual;
            $actual = ['titulo' => rtrim($m[1], ' .'), 'filas' => []];
        } elseif ($actual && preg_match('/^\|\s*\d+\s*\|\s*(.+?)\s*\|?\s*$/u', $l, $m)) {
            $actual['filas'][] = trim($m[1]);
        } elseif ($actual && !str_starts_with($l, '|')) {
            $out[] = $actual;
            $actual = null;
        }
    }
    if ($actual) $out[] = $actual;
    return $out;
}

/** Rasgos de personalidad, ideales, vínculos y defectos sugeridos por un trasfondo. */
function crd_sugeridas(string $original, string $traduccion): array
{
    $en = crd_tablas_d($original);
    $es = crd_tablas_d($traduccion);
    $tipos = ['personalidad' => ['/personality/i', 2], 'ideales' => ['/^ideals?$/i', 1], 'vinculos' => ['/^bonds?$/i', 1], 'defectos' => ['/^flaws?$/i', 1]];
    $out = [];
    foreach ($en as $i => $t) {
        foreach ($tipos as $k => [$pat, $elige]) {
            if (!preg_match($pat, $t['titulo']) || isset($out[$k])) continue;
            $filas = (count($es) === count($en) && count($es[$i]['filas']) === count($t['filas'])) ? $es[$i]['filas'] : $t['filas'];
            if ($filas) $out[$k] = ['elige' => $elige, 'de' => $filas];
        }
    }
    return $out;
}

/** Subclase de la biblioteca: la clase sale del id («rogue-thief», «blood-hunter-…»). */
function crd_subclase(array $e): ?array
{
    $id = (string)$e['id'];
    $pref = strtok($id, '-');
    if (!isset(CRD_CLASES[$pref]) || !str_contains($id, '-') || $id === 'blood-hunter') return null; // «bard», «blood-hunter»: la clase
    return ['id' => $id, 'clase' => CRD_CLASES[$pref], 'n' => preg_replace('/^[^:]+:\s*/u', '', (string)$e['n']),
        'libro' => (string)($e['libro'] ?? ''), 'ua' => (bool)preg_match('/-ua(-|$)/', $id),
        'rasgos' => crd_rasgos_subclase((string)($e['original'] ?? ''), (string)($e['traduccion'] ?? ''))];
}

/** Rasgos de una subclase por nivel: títulos «### » y el nivel que nombra su primera frase. */
function crd_rasgos_subclase(string $original, string $traduccion): array
{
    $en = array_values(array_filter(crd_secciones($original), static fn(array $x): bool => $x['nivel'] === 3));
    $es = array_values(array_filter(crd_secciones($traduccion), static fn(array $x): bool => $x['nivel'] === 3));
    $out = [];
    foreach ($en as $i => $x) {
        $nivel = preg_match('/\b(\d{1,2})(?:st|nd|rd|th) level/i', mb_substr($x['cuerpo'], 0, 400), $m) ? (int)$m[1] : null;
        $n = count($es) === count($en) ? rtrim($es[$i]['titulo'], ' .') : $x['titulo'];
        $out[] = ['n' => $n !== '' ? $n : $x['titulo'], 'nivel' => $nivel];
    }
    return $out;
}

/** La primera tabla Markdown cuyo encabezado empieza por «Level»/«Nivel»: filas de celdas. */
function crd_tabla_niveles(string $md): array
{
    $filas = [];
    foreach (preg_split('/\R/u', $md) ?: [] as $linea) {
        if (!str_starts_with(trim($linea), '|')) {
            if ($filas) break;
            continue;
        }
        $celdas = array_map('trim', explode('|', trim(trim($linea), '|')));
        if (!$filas && !preg_match('/^(level|nivel)/iu', $celdas[0])) continue;
        if (preg_match('/^-{3,}$/', $celdas[0])) continue;
        $filas[] = $celdas;
    }
    return $filas;
}

/** Artífice, Cazador de sangre o Místico: los mismos números que las clases del SRD. */
function crd_clase(array $e): ?array
{
    $cid = CRD_CLASES_BIBLIOTECA[(string)$e['id']] ?? null;
    if ($cid === null) return null;
    $o = str_replace('’', "'", (string)($e['original'] ?? ''));
    $tr = (string)($e['traduccion'] ?? '');
    $campo = static fn(string $md, string $etq): ?string => preg_match('/^\*\*' . $etq . ':?\*\*:?\s*(.+)$/miu', $md, $m) ? trim($m[1]) : null;
    $d = ['id' => $cid, 'biblioteca' => $e['id'], 'n' => (string)$e['n'], 'en' => (string)($e['en'] ?? ''), 'libro' => (string)($e['libro'] ?? '')];
    $falta = [];
    if (preg_match('/Hit Dice:?\*\*:?\s*1d(\d+)/i', $o, $m)) $d['dg'] = (int)$m[1]; else $falta[] = 'dado de golpe';
    $salv = [];
    foreach (CRD_CAR as $en => $k) {
        if (preg_match('/\b' . $en . '\b/i', (string)$campo($o, 'Saving Throws'))) $salv[] = $k;
    }
    if (count($salv) === 2) $d['salv'] = $salv; else $falta[] = 'salvaciones';
    $hab = (string)$campo($o, 'Skills');
    if (preg_match('/choose (one|two|three|four)/i', $hab, $m)) {
        $d['habilidades'] = ['elige' => CRD_NUMEROS[strtolower($m[1])], 'de' => crd_habilidades($hab) ?: array_values(CRD_HAB)];
    } else {
        $falta[] = 'habilidades';
    }
    foreach (['armadura' => ['Armor', 'Armadura'], 'arma' => ['Weapons', 'Armas'], 'herramienta' => ['Tools', 'Herramientas']] as $k => [$en, $es]) {
        $t = $campo($tr, $es) ?? $campo($o, $en);
        if ($t !== null) $d['competencias_texto'][$k] = rtrim($t, '.');
    }
    // Equipo: viñetas bajo «### Equipment» (en español si la traducción tiene las mismas).
    $lista = static function (string $md, string $titulo): array {
        if (!preg_match('/^###\s*' . $titulo . '\s*$(.*?)(?=^#{2,3}\s)/msiu', $md . "\n## ", $m)) return [];
        preg_match_all('/^\s*[-*]\s+(.+)$/mu', $m[1], $mm);
        return array_map('trim', $mm[1]);
    };
    $eqEn = $lista($o, 'Equipment');
    $eqEs = $lista($tr, 'Equipo');
    $d['equipo_texto'] = count($eqEs) === count($eqEn) && $eqEs ? $eqEs : $eqEn;
    if (preg_match('/(\d+d\d+)\s*[x×]\s*10\b/i', $o, $m)) $d['oro'] = ['dados' => $m[1], 'por' => 10];
    if (preg_match('/\b(Intelligence|Wisdom|Charisma) is your spellcasting ability/i', $o, $m)) {
        $d['conjuros'] = ['car' => CRD_CAR[strtolower($m[1])], 'modo' => 'preparados'];
    }
    // Tabla de niveles.
    $tEn = crd_tabla_niveles($o);
    $tEs = crd_tabla_niveles($tr);
    if (count($tEn) === 21) {
        $cab = array_map('strtolower', $tEn[0]);
        $colRasgos = array_search('features', $cab, true);
        $colEs = $tEs && count($tEs) === 21 ? $colRasgos : false;
        $ordinal = static fn(string $c): ?int => preg_match('/^([1-9])(?:st|nd|rd|th)$/', $c, $m) ? (int)$m[1] : null;
        for ($n = 1; $n <= 20; $n++) {
            $f = $tEn[$n];
            $fila = ['bc' => (int)ltrim((string)($f[1] ?? '2'), '+')];
            $rEn = array_filter(array_map('trim', explode(',', (string)($f[$colRasgos] ?? ''))), static fn($x) => $x !== '' && $x !== '-');
            $rEs = $colEs !== false ? array_map(static fn($x) => rtrim(trim($x), '.'), explode(',', (string)($tEs[$n][$colEs] ?? ''))) : [];
            $fila['rasgos'] = array_values(array_map(static fn($x, $i) => ['n' => count($rEs) === count($rEn) && $rEs[$i] !== '' ? $rEs[$i] : $x],
                $rEn, array_keys(array_values($rEn))));
            foreach ($rEn as $r) {
                if (preg_match('/ability score improvement/i', $r)) $fila['mejora'] = true;
                if (!isset($d['subclase']) && preg_match('/^[A-Za-z ]+ (specialist|order|archetype|tradition|discipline)$/i', $r)) {
                    $d['subclase'] = ['nivel' => $n, 'n' => $r];
                }
            }
            $esp = [];
            foreach ($cab as $i => $c) {
                $v = (string)($f[$i] ?? '');
                if (($nv = $ordinal($c)) !== null) $esp[$nv - 1] = ctype_digit($v) ? (int)$v : 0;
                elseif ($c === 'cantrips known' && ctype_digit($v)) $fila['trucos'] = (int)$v;
                elseif ($c === 'spells known' && ctype_digit($v)) $fila['conocidos'] = (int)$v;
                elseif ($i > 1 && $i !== $colRasgos && $c !== '' && $v !== '' && $v !== '-') $fila['clase'][$tEn[0][$i]] = $v;
            }
            while ($esp && !end($esp)) array_pop($esp);
            if ($esp) $fila['espacios'] = array_values($esp);
            $d['niveles'][$n] = $fila;
        }
    } else {
        $falta[] = 'tabla de niveles';
    }
    if (isset($d['conjuros'], $d['niveles'])) {
        foreach ($d['niveles'] as $n => $f) { if (!empty($f['espacios'])) { $d['conjuros']['desde'] = $n; break; } }
    }
    $d['revisar'] = $falta;
    return $d;
}

/**
 * Todo lo que el creador ofrece de la biblioteca, con caché en privado/_creador.json.
 * $admin = true incluye las fichas no compartidas (el DM las ve todas).
 */
function crd_biblioteca(bool $admin): array
{
    $lib = dirname(__DIR__) . '/wikidot/gremio-lib.php';
    $vacio = ['clases' => [], 'razas' => [], 'trasfondos' => [], 'subclases' => [], 'dotes' => []];
    if (!is_file($lib)) return $vacio;
    require_once $lib;
    if (!is_dir(WD_PRIVADO)) return $vacio;
    $firma = [CRD_BIBLIOTECA_VERSION, is_file(WD_ACCESO) ? filemtime(WD_ACCESO) : 0];
    foreach (['razas', 'trasfondos', 'clases', 'dotes'] as $cat) {
        $dir = WD_PRIVADO . '/' . $cat;
        $archivos = glob($dir . '/*.json') ?: [];
        $firma[] = $cat . ':' . count($archivos) . ':' . (is_dir($dir) ? filemtime($dir) : 0) . ':' . max(array_map('filemtime', $archivos ?: [__FILE__]));
    }
    $firma = sha1(json_encode($firma));
    $cache = WD_PRIVADO . '/_creador.json';
    $todo = is_file($cache) ? json_decode((string)file_get_contents($cache), true) : null;
    if (!is_array($todo) || ($todo['firma'] ?? '') !== $firma) {
        $acceso = wd_acceso();
        $todo = ['firma' => $firma, 'clases' => [], 'razas' => [], 'trasfondos' => [], 'subclases' => [], 'dotes' => []];
        $dote = static fn(array $e): array => ['id' => $e['id'], 'n' => preg_replace('/^Dotes?:\s*/iu', '', (string)$e['n']), 'grupo' => (string)($e['grupo'] ?? ''), 'libro' => (string)($e['libro'] ?? '')];
        foreach (['razas' => 'crd_raza', 'trasfondos' => 'crd_trasfondo', 'clases' => 'crd_subclase', 'clases ' => 'crd_clase', 'dotes' => $dote] as $cat => $fn) {
            $destino = ['razas' => 'razas', 'trasfondos' => 'trasfondos', 'clases' => 'subclases', 'clases ' => 'clases', 'dotes' => 'dotes'][$cat];
            $cat = trim($cat);
            foreach (glob(WD_PRIVADO . '/' . $cat . '/*.json') ?: [] as $archivo) {
                $e = json_decode((string)file_get_contents($archivo), true);
                if (!is_array($e) || ($e['cat'] ?? '') !== $cat || basename($archivo) !== ($e['id'] ?? '') . '.json') continue;
                if (!wd_id_valido((string)$e['id']) || $e['id'] === 'lineage') continue; // «lineage»: la página índice de razas
                $r = $fn($e);
                if ($r === null) continue;
                $r['compartida'] = wd_visible($e, $acceso);
                $todo[$destino][] = $r;
            }
        }
        foreach (['clases', 'razas', 'trasfondos', 'subclases', 'dotes'] as $k) {
            usort($todo[$k], static fn(array $a, array $b): int => strnatcasecmp($a['n'], $b['n']));
        }
        try {
            wd_con_candado(static fn() => wd_escribir_json($cache, $todo));
        } catch (Throwable $e) {
            error_log('creador: no pude guardar la caché: ' . $e->getMessage());
        }
    }
    unset($todo['firma']);
    if (!$admin) {
        foreach ($todo as $k => $lista) {
            $todo[$k] = array_values(array_filter($lista, static fn(array $x): bool => $x['compartida']));
        }
    }
    return $todo;
}
