<?php
declare(strict_types=1);

/**
 * Lectura por contexto de las casillas de texto libre de una ficha.
 *
 * Los jugadores usan las casillas para lo que les sirve: «PG temporales» para
 * apuntar lo que da cada conjuro de vida temporal, «Rasgos adicionales» para
 * los objetos equipados, la página de trasfondo para más conjuros… Aquí no se
 * mira en qué casilla está el texto sino qué es:
 *
 *   1. Cada casilla se corta en trozos (separadores ____, títulos «Nivel 1:»,
 *      párrafos y listas de valores).
 *   2. Cada trozo se puntúa según señales de su contenido (tiempo de lanzamiento,
 *      «+11 Atletismo», «(2 / Largo)», viñetas de objetos, «Cicatriz»…), su
 *      título y, con menos peso, la casilla donde está.
 *   3. Lo que la persona corrigió en la importación anterior de ese personaje
 *      se recuerda (reglas por huella) y se aplica primero.
 *
 * El resultado es una lista de bloques con su tipo, y la vista previa deja
 * cambiar el tipo de cada uno antes de guardar. No toca la base de datos:
 * todo viaja dentro del JSON de la hoja (PersonajeFicha.Datos).
 */

require_once __DIR__ . '/ficha-pdf.php';

/** Tipos posibles: clave => [nombre visible, adónde va]. */
function ficha_ctx_tipos(): array
{
    return [
        'conjuro' => ['Conjuro', 'Hoja · Conjuros'],
        'objeto' => ['Objeto', 'Inventario'],
        'equipado' => ['Objeto equipado', 'Inventario (equipado)'],
        'vida_temporal' => ['PG temporales de un conjuro o rasgo', 'Hoja · Combate'],
        'bonificador' => ['Bonificador o pericia', 'Hoja · Bonificadores'],
        'recurso' => ['Recurso con usos', 'Hoja · Recursos'],
        'rasgo' => ['Rasgo o habilidad', 'Hoja · Rasgos'],
        'competencia' => ['Competencias e idiomas', 'Hoja · Competencias'],
        'historia' => ['Historia', 'Archivo · Biografía'],
        'apariencia' => ['Aspecto o cicatriz', 'Hoja · Aspecto'],
        'nota' => ['Nota del jugador', 'Hoja · Notas'],
        'enlace' => ['Enlace', 'Hoja · Enlaces'],
        'ignorar' => ['No guardar aparte', 'Solo en el texto original'],
    ];
}

/**
 * Casillas que se leen por contexto: clave del PDF => [nombre visible, tipo por defecto].
 * Las casillas «Spells N» / «Spell N» y cualquier otra casilla desconocida con
 * texto largo se añaden solas (ver ficha_ctx_casillas_de()).
 */
function ficha_ctx_casillas(): array
{
    return [
        'TempHP' => ['Puntos de golpe temporales', 'bonificador'],
        'AttacksSpellsMisc' => ['Ataques y conjuros (notas)', 'rasgo'],
        'Equipment' => ['Equipo', 'objeto'],
        'Treasure' => ['Tesoro', 'objeto'],
        'Treasure 2' => ['Tesoro (2)', 'objeto'],
        'FeaturesTraits' => ['Rasgos y atributos', 'rasgo'],
        'Feat+Traits' => ['Rasgos y atributos adicionales', 'nota'],
        'Feat+Traits 2' => ['Rasgos y atributos adicionales (2)', 'nota'],
        'ProfsLangs' => ['Competencias e idiomas', 'competencia'],
        'Allies' => ['Aliados y organizaciones', 'nota'],
        'Backstory' => ['Historia / trasfondo', 'historia'],
        'Backstory 1' => ['Historia / trasfondo (2)', 'historia'],
        'Backstory 2' => ['Historia / trasfondo (3)', 'historia'],
        'Backstory 3' => ['Historia / trasfondo (4)', 'historia'],
    ];
}

/** Casillas de un solo dato que nunca se leen por contexto. */
function ficha_ctx_casillas_fijas(): array
{
    static $set = null;
    if ($set !== null) return $set;
    $set = array_flip(['CharacterName', 'CharacterName 2', 'ClassLevel', 'Race', 'Background', 'Alignment', 'PlayerName',
        'ExperiencePoints', 'AC', 'Init', 'Speed', 'HPMax', 'CurrentHP', 'HitDiceTotal', 'HitDice', 'ProfBonus', 'PWP',
        'PersonalityTraits', 'Ideals', 'Bonds', 'Flaws', 'Age', 'Height', 'Weight', 'Eyes', 'Skin', 'Hair', 'FactionName',
        'ArmorWorn', 'ACworn', 'SpellClass', 'SpellAbility', 'SpellSaveDC', 'SAB', 'Platinum', 'Gold', 'GP', 'Electrum', 'Silver', 'Copper']);
    return $set;
}

/** Casillas con texto que hay que leer en esta ficha, en orden de página. */
function ficha_ctx_casillas_de(array $f): array
{
    $out = [];
    foreach (ficha_ctx_casillas() as $key => [$label, $default]) {
        if (trim((string)($f[$key] ?? '')) !== '') $out[$key] = [$label, $default];
    }
    foreach ($f as $key => $value) {
        $key = (string)$key;
        $value = trim((string)$value);
        if ($value === '' || isset($out[$key]) || isset(ficha_ctx_casillas_fijas()[$key])) continue;
        if (preg_match('~^Spells? ?(\d+)$~', $key, $m)) {
            // Todas las celdas de la página de conjuros se muestran juntas.
            $out[$key] = ['Página de conjuros', 'conjuro'];
        } elseif (mb_strlen($value) >= 40 && str_contains($value, ' ') && !preg_match('~^(Attack|AtkBonus|Damage|Check Box|Text)~', $key)) {
            // Casilla desconocida de otra plantilla: se lee igual, sin tipo preferido.
            $out[$key] = ['Casilla «' . mb_substr($key, 0, 40, 'UTF-8') . '»', 'nota'];
        }
    }
    return $out;
}

/** ¿El texto de PG temporales es solo un número (uso normal de la casilla)? */
function ficha_ctx_es_numero(string $v): bool
{
    return (bool)preg_match('~^\s*[+\-]?\d{1,4}\s*$~u', $v);
}

/* ------------------------------------------------------------ troceado */

function ficha_ctx_separador(string $line): bool
{
    return (bool)preg_match('#^[\s_\-=*~·.•—–]{3,}$#u', $line) && preg_match('#[_\-=*~—–]{3,}#u', $line);
}

/** «Nivel 1: (4)», «Trucos:», «Rasgos», «Cicatrices:» → título (sin los dos puntos). */
function ficha_ctx_titulo(string $line): ?string
{
    $l = trim(ficha_clean_entry($line));
    if ($l === '' || mb_strlen($l) > 48) return null;
    if (preg_match('~^(.{2,44}?)\s*[:;]\s*(\(\s*\d+\s*(?:/\s*\d+)?\s*\))?\s*$~u', $l, $m)) return trim($m[1] . (isset($m[2]) && $m[2] !== '' ? ' ' . $m[2] : ''));
    if (preg_match('~^(nivel|level)\s*\d+\s*(\(\s*\d+\s*\))?$~iu', $l)) return $l;
    $generic = '~^(rasgos?|habilidades|trucos|cantrips|conjuros|hechizos|diario|siempre listos|combate|curacion|dotes?|cicatrices|notas|pensamientos|importante|equipado|equipo|objetos|inventario|recursos)$~u';
    if (preg_match($generic, ficha_fold($l))) return $l;
    return null;
}

/** Línea corta con un valor: «Vida Falsa: 1d4+4», «+11 Atletismo», «Percepción pasiva: 20». */
function ficha_ctx_linea_valor(string $line): bool
{
    $l = trim($line);
    if ($l === '' || mb_strlen($l) > 90) return false;
    return (bool)preg_match('~(^[+\-]\d|[:=]\s*[+\-]?\d|\d*d\d+|[+\-]\d+\b|\(\s*\d+\s*/\s*\pL)~u', $l);
}

/**
 * Corta una casilla en trozos: ['titulo' => ..., 'lineas' => [...]].
 * Un título abre trozo; un separador o una línea en blanco lo cierran.
 */
function ficha_ctx_trozos(string $text): array
{
    $text = str_replace(["\r\n", "\r", "\u{00A0}"], ["\n", "\n", ' '], $text);
    // «Nivel 4: ______Puerta Dimensional»: el separador pegado a otra cosa también corta.
    $text = preg_replace('#[_=]{3,}|-{4,}#u', "\n___\n", $text) ?? $text;
    $units = [];
    $title = '';
    $lines = [];
    $tras = 'inicio';   // qué había antes del trozo: inicio, blanco, separador o titulo
    $next = 'inicio';
    $flush = static function (string $after) use (&$units, &$title, &$lines, &$tras, &$next): void {
        $lines = array_values(array_filter($lines, static fn($l) => $l !== ''));
        if ($lines || $title !== '') {
            $units[] = ['titulo' => $title, 'lineas' => $lines, 'tras' => $title !== '' ? 'titulo' : $tras];
            $tras = $after;
        } elseif ($after === 'separador') {
            $tras = 'separador';
        } elseif ($tras !== 'separador') {
            $tras = $after;
        }
        $title = '';
        $lines = [];
    };
    foreach (explode("\n", $text) as $raw) {
        $trim = trim($raw);
        if ($trim === '') {
            // Una línea en blanco separa párrafos, salvo justo después de un título.
            if ($lines) $flush('blanco');
            continue;
        }
        if (ficha_ctx_separador($trim)) { $flush('separador'); continue; }
        $t = ficha_ctx_titulo($trim);
        if ($t !== null && !ficha_ctx_linea_valor($trim)) {
            $flush('titulo');
            $title = $t;
            continue;
        }
        $lines[] = $trim;
    }
    $flush('fin');

    // Contexto de cada trozo: la última sección sin contenido («Rasgos», «Nivel 1:»)
    // y el último título con contenido («Cicatrices:» seguido de una lista con blancos).
    $out = [];
    $section = '';
    $parent = '';
    foreach ($units as $u) {
        if (!$u['lineas']) { $section = $u['titulo']; $parent = ''; continue; }
        if ($u['tras'] === 'separador') $parent = '';
        $u['seccion'] = $section;
        $u['padre'] = $u['titulo'] === '' ? $parent : '';
        if ($u['titulo'] !== '') $parent = $u['titulo'];
        $out[] = $u;
    }
    return $out;
}

/**
 * Listas de valores («+11 Atletismo», «Canalizar Divinidad (2 / Largo)») se leen
 * línea a línea, porque cada línea puede ser de un tipo distinto.
 */
function ficha_ctx_partir_valores(array $units): array
{
    $out = [];
    foreach ($units as $u) {
        $n = count($u['lineas']);
        $short = $n >= 2 && max(array_map('mb_strlen', $u['lineas'])) <= 90;
        $values = count(array_filter($u['lineas'], 'ficha_ctx_linea_valor'));
        if ($short && $values * 2 >= $n && $u['titulo'] === '') {
            foreach ($u['lineas'] as $k => $l) $out[] = ['titulo' => '', 'lineas' => [$l], 'seccion' => $u['seccion'], 'padre' => $u['padre'], 'tras' => $k ? 'linea' : $u['tras']];
            continue;
        }
        $out[] = $u;
    }
    return $out;
}

/* ------------------------------------------------------------ señales */

function ficha_ctx_habilidades_re(): string
{
    return 'acrobacias|acrobatics|atletismo|athletics|arcan[oa]|engano|deception|historia|history|interpretacion|performance|intimidacion|intimidation|'
        . 'investigacion|investigation|juego de manos|sleight|medicina|medicine|naturaleza|nature|percepcion|pescepcion|perception|perspicacia|insight|'
        . 'persuasion|religion|sigilo|stealth|supervivencia|survival|trato con animales|animal handling|salvacion(?:es)?|saves?|saving|'
        . 'iniciativa|initiative|\bca\b|clase de armadura|fuerza|destreza|constitucion|inteligencia|sabiduria|carisma|\bstr\b|\bdex\b|\bwis\b|\bcha\b|habilidad(?:es)?\b|tiradas? de habilidad';
}

function ficha_ctx_item_re(): string
{
    return '(?<!\pL)(?:mochila|bolsa|saco|cuerda|antorcha|racion|odre|cantimplora|yesquero|kit|herramientas? de|frasco|vial|pocion|pergamino|libro|cuaderno|'
        . 'ropa|traje|capa|manto|botas|guantes|brazal|anillo|amuleto|colgante|collar|periapto|insignia|llave|carta|mapa|piedra|gema|moneda|'
        . 'espada|daga|hacha|arco|ballesta|flecha|virote|lanza|martillo|maza|escudo|armadura|casco|estoque|cimitarra|baston|varita|orbe|'
        . 'instrumento|flauta|laud|guitarra|tambor|ocarina|violin|lampara|linterna|vela|palanca|piton|garfio|tiza|tinta|pluma|papel|jabon|'
        . 'perfume|petaca|monoculo|reloj|espejo|tomahawk|revolver|pistola|cadena|manta|frazada|saco de dormir|bomba|granada|elixir|aceite|acido|antitoxina|veneno|×\s*\d|\bx\s*\d)';
}

/**
 * Puntúa un trozo. Devuelve [tipo => puntos] y los motivos de cada tipo.
 * $campo = clave de la casilla; $def = tipo por defecto de la casilla.
 */
function ficha_ctx_puntuar(array $u, string $campo, string $def): array
{
    $titulo = (string)$u['titulo'];
    $seccion = trim((string)($u['seccion'] ?? '') . ' ' . (string)($u['padre'] ?? ''));
    $lines = $u['lineas'];
    $text = implode("\n", $lines);
    $f = ficha_fold($text);
    $ft = ficha_fold($titulo);
    $fs = ficha_fold($seccion);
    $n = max(1, count($lines));
    $len = mb_strlen($text);
    $s = array_fill_keys(array_keys(ficha_ctx_tipos()), 0.0);
    $why = [];
    $add = static function (string $t, float $p, string $m) use (&$s, &$why): void {
        $s[$t] += $p;
        if ($p > 0 && $m !== '') $why[$t][] = $m;
    };

    // Casilla: peso pequeño; lo que manda es el contenido.
    $spellPage = (bool)preg_match('~^Spells? ?\d+$~', $campo);
    $spellCell = $spellPage && $n === 1 && $titulo === '' && mb_strlen($text) <= 45 && !str_contains($text, ':')
        && !(str_ends_with(trim($text), '.') && preg_match_all('~\pL+~u', $text) >= 4); // «Amelia es muy inteligente.» es una frase
    $add($def, $spellPage && !$spellCell ? 0.5 : 1.5, 'está en su casilla habitual');
    if ($spellPage && !$spellCell) $add('nota', 2, 'en la página de conjuros, pero no es un nombre de conjuro');
    if ($spellCell) $add('conjuro', 2, 'es un nombre suelto en la página de conjuros');

    // Enlaces.
    if (preg_match('~https?://\S+~u', $text)) $add('enlace', 10, 'es una dirección web');

    // Conjuros.
    $card = preg_match_all('~(tiempo de lanzamiento|casting time|alcance\s*:|componentes\s*:|duracion\s*:|range\s*:|components\s*:|duration\s*:|concentracion)~u', $f);
    if ($card) $add('conjuro', min(12, 5 * $card), 'tiene «tiempo de lanzamiento», «alcance» o «componentes»');
    $known = 0;
    foreach ($lines as $l) if (ficha_looks_like_spell(ficha_clean_entry($l))) $known++;
    if ($titulo !== '' && ficha_looks_like_spell($titulo)) $known += 2;
    if ($known) $add('conjuro', $known * 2 >= $n ? 7 : 3, 'nombra conjuros conocidos');
    if (($titulo !== '' && ficha_spell_heading($titulo)) || ($seccion !== '' && ficha_spell_heading($seccion))) {
        $add('conjuro', 4, 'está bajo un título de conjuros («' . ($titulo !== '' ? $titulo : $seccion) . '»)');
    }
    if (preg_match('~\b(nivel|level)\s*[1-9]\b~u', $ft . ' ' . $fs) || preg_match('~^(trucos|cantrips)~u', $ft . ' ' . $fs)) $add('conjuro', 2, '');

    // PG temporales por conjuro o rasgo.
    if (preg_match('~(vida temporal|vida falsa|false life|pg temporal|puntos de golpe temporales|temp(orary)? hp|temporales|armadura de agathys|armor of agathys|heroismo|heroism|aid\b|ayuda\b)~u', $f . ' ' . $ft)) {
        $add('vida_temporal', 5, 'habla de vida o PG temporales');
    }
    $valueLines = count(array_filter($lines, static fn($l) => (bool)preg_match('~^[^:]{2,40}:\s*[+\-]?(\d+|\d*d\d+)~u', $l)));
    if ($campo === 'TempHP' && $valueLines) $add('vida_temporal', 5, 'en «PG temporales», un nombre con su valor');

    // Bonificadores y pericias.
    $skills = preg_match_all('~(' . ficha_ctx_habilidades_re() . ')~u', $f);
    $signed = preg_match_all('~(^|\s|:)[+\-]\d+~u', $f);
    if ($skills && ($signed || preg_match('~(pasiva|pericia|expertise|experto|competencia|ventaja)~u', $f))) {
        $add('bonificador', $len <= 160 ? 6 : 2, 'nombra habilidades o salvaciones con su bono');
    }
    if (preg_match('~(pericia|expertise|a todo|sin competencia|polivalente|maestro de todo|percepcion pasiva|salvacion de conjuros|ataque de conjuros|cd de conjuros)~u', $f)) {
        $add('bonificador', 4, 'es un bono a tiradas');
    }

    // Recursos con usos.
    if (preg_match('~\(\s*\d+\s*/\s*(descanso|largo|corto|dia|des\b|rest|long|short|day)~u', $f . ' ' . $ft)
        || preg_match('~(dados de superioridad|superiority dice|puntos de ki|ki points|puntos de hechiceria|sorcery points|\busos\b|\bcargas\b|espacios de conjuro|spell slots)~u', $f . ' ' . $ft)) {
        $add('recurso', $len <= 120 ? 6 : 1.5, 'lleva la cuenta de usos o cargas');
    }

    // Rasgos y habilidades de clase.
    $verbs = preg_match_all('~\b(puedes|tienes|cuando|una vez|accion|reaccion|descanso|ventaja|tirada|dano|criatura|pies|bonificacion|ataque|turno|you can|when|once)\b~u', $f);
    if ($verbs >= 2 && $len > 60) $add('rasgo', min(6, 1.2 * $verbs), 'describe cómo se usa en juego');
    if (preg_match('~^(rasgos?|habilidades|dotes?|estilo de combate|canalizar divinidad)~u', $fs . ' ' . $ft)) $add('rasgo', 3, 'está bajo «' . ($seccion ?: $titulo) . '»');
    if ($titulo !== '' && $len > 40 && !$card) $add('rasgo', 1, '');

    // Competencias e idiomas.
    if (preg_match_all('~^(armaduras?|armas|herramientas|instrumentos|idiomas?|lenguas|languages|tools|weapons|armor)\b~mu', $f . "\n" . $ft)) {
        $add('competencia', 8, 'lista armaduras, armas, herramientas o idiomas');
    }

    // Objetos.
    $itemLines = 0;
    foreach ($lines as $l) {
        $fl = ficha_fold(ficha_clean_entry($l));
        // «La gema nunca ha sido usada para eso.» es una frase, no un objeto.
        $frase = str_ends_with($fl, '.') && preg_match_all('~\pL+~u', $fl) >= 4;
        if (mb_strlen($fl) <= 60 && !$frase && preg_match('~(' . ficha_ctx_item_re() . ')~u', $fl) && !preg_match('~\b(puedes|cuando|tienes|donde|nunca|no)\b~u', $fl)) $itemLines++;
    }
    $bullets = count(array_filter($lines, static fn($l) => (bool)preg_match('~^[\p{So}•●○■◆▪►\-–—*·]~u', $l)));
    $shortLines = count(array_filter($lines, static fn($l) => mb_strlen($l) <= 50));
    // «Moneda Token: +16 (67)» es un nombre con su valor, no un objeto.
    if ($valueLines === $n) $itemLines = 0;
    $frac = $itemLines / $n;
    if ($itemLines) $add('objeto', $frac >= 0.5 ? min(7, 7 * $frac + ($itemLines >= 2 ? 1 : 0)) : 2 * $frac, 'parecen objetos (' . $itemLines . ' de ' . $n . ' líneas)');
    if ($n >= 3 && $itemLines && $shortLines === $n && $bullets * 2 >= $n && !$known && $valueLines * 2 < $n) $add('objeto', 1.5, 'es una lista corta con viñetas');
    if (preg_match('~(propiedad magica|mientras llevas puesto|mientras lo llevas|requiere sintonia|attunement|objeto maravilloso|wondrous item|al ponerselo|recarga al amanecer)~u', $f)) {
        $add('objeto', 7, 'describe un objeto mágico');
    }
    if (preg_match('~^(equipado|equipo|objetos|inventario|llevo puesto)~u', $ft . ' ' . $fs)) $add('equipado', 5, 'está bajo «' . ($titulo ?: $seccion) . '»');

    // Aspecto, marcas y cicatrices.
    if (preg_match('~(cicatri|marca |marca detras|tatuaje|tatto|tattoo|heridas? de|lleva un|viste |cabello|pelo |ojos |maquillaje|gargantilla)~u', $f . ' ' . $ft)) {
        $add('apariencia', 5, 'describe su aspecto o cicatrices');
    }
    if (preg_match('~(cicatri|marcas|tatuajes|aspecto|apariencia)~u', $fs . ' ' . $ft)) $add('apariencia', 9, 'está bajo «' . $seccion . '»');

    // Historia: prosa en primera o tercera persona sin reglas de juego.
    $bio = preg_match_all('~\b(naci|nacio|nacido|mi madre|mi padre|mis padres|padres|hermanos?|hermana|familia|infancia|creci|crecio|me uni|se unio|su madre|su padre|hijo de|hija de|vivio|vida|recuerdo|anos|pareja|mansion|castillo|casa)\b~u', $f);
    if ($bio) $add('historia', min(6, 1.5 * $bio), 'cuenta la vida del personaje');
    if ($len > 250 && $verbs < 3 && !$card) $add('historia', 2, 'es un relato largo');

    // Notas sueltas: preguntas, pendientes, pistas.
    if (preg_match('~(\?|¿|pregunta|pendiente|recordar|devolver|comprar|importante|pensamientos|no conoce|donde esta|tipografia|acertijo|pista)~u', $f . ' ' . $ft)) {
        $add('nota', 3, 'parece un apunte o pendiente');
    }
    if (preg_match('~(importante|notas|pensamientos|pendientes|rumores|pistas|misiones)~u', $fs)) $add('nota', 5, 'está bajo «' . $seccion . '»');

    // Lo que no aporta: dinero en la Banca y títulos genéricos sin más.
    if (preg_match('~^(bolsa|saco)\s+(con|que contiene|que contenga)\s+(mi|el)\s+dinero~u', ficha_fold(ficha_clean_entry($text))) && $n === 1) {
        $add('ignorar', 9, 'el dinero se lleva en la Banca');
    }

    // Objetos bajo «Equipado:», o escritos en «Rasgos adicionales» (donde se anota lo que se lleva puesto):
    // el mismo trozo, pero equipado.
    $equipHeading = (bool)preg_match('~^(equipado|llevo puesto|objetos equipados)~u', $ft . ' ' . $fs);
    if ($s['objeto'] > 0 && $s['objeto'] >= max($s) && ($equipHeading || str_starts_with($campo, 'Feat+Traits'))) {
        $s['equipado'] = max($s['equipado'], $s['objeto'] + 1);
        $why['equipado'] = array_merge($why['equipado'] ?? [], $why['objeto'] ?? [],
            [$equipHeading ? 'está bajo «' . ($titulo ?: $seccion) . '»' : 'en «Rasgos adicionales» se anota lo que se lleva equipado']);
        $s['objeto'] = 0;
    }
    return [$s, $why];
}

/** Huella de un trozo para recordar correcciones: título o inicio de la primera línea, sin números. */
function ficha_ctx_huella(array $u): string
{
    $base = $u['titulo'] !== '' ? $u['titulo'] : (string)($u['lineas'][0] ?? '');
    $base = ficha_fold(ficha_clean_entry($base));
    if (str_contains($base, ':')) $base = explode(':', $base, 2)[0];
    $base = preg_replace('~[\d+\-()/×x.,;]+~u', ' ', $base) ?? $base;
    $base = trim(preg_replace('~\s+~', ' ', $base) ?? $base);
    return mb_substr($base, 0, 40, 'UTF-8');
}

/**
 * Lee todas las casillas libres. $reglas: correcciones guardadas de la importación
 * anterior («campo|huella» => tipo, «campo|*» => tipo para toda la casilla).
 * $forzar: elecciones de la vista previa (id de bloque => tipo).
 * Devuelve la lista de bloques.
 */
function ficha_ctx_leer(array $f, array $reglas = [], array $forzar = []): array
{
    $tipos = ficha_ctx_tipos();
    $bloques = [];
    foreach (ficha_ctx_casillas_de($f) as $campo => [$etiqueta, $def]) {
        $text = (string)$f[$campo];
        if ($campo === 'TempHP' && ficha_ctx_es_numero($text)) continue;
        $units = ficha_ctx_partir_valores(ficha_ctx_trozos($text));
        $clasif = [];
        foreach ($units as $i => $u) {
            $id = substr(hash('sha256', $campo), 0, 6) . '-' . $i;
            $huella = ficha_ctx_huella($u);
            [$score, $why] = ficha_ctx_puntuar($u, $campo, $def);
            arsort($score);
            $top = (string)array_key_first($score);
            $vals = array_values($score);
            $margin = $vals[0] - ($vals[1] ?? 0);
            $auto = $top;
            $conf = $vals[0] < 3 ? 'baja' : ($margin >= 3 ? 'alta' : ($margin >= 1.2 ? 'media' : 'baja'));
            $motivo = implode('; ', array_slice(array_unique($why[$top] ?? []), 0, 2));
            $origen = 'auto';
            $regla = $reglas[$campo . '|' . $huella] ?? ($reglas[$campo . '|*'] ?? null);
            if (is_string($regla) && isset($tipos[$regla])) {
                $top = $regla;
                $conf = 'alta';
                $motivo = 'Así lo marcaste en la importación anterior';
                $origen = 'recordado';
            }
            $clasif[] = $u + ['tras' => 'inicio', 'padre' => '', 'id' => $id, 'huella' => $huella, 'tipo' => $top, 'auto' => $auto, 'confianza' => $conf, 'motivo' => $motivo, 'origen' => $origen];
        }
        // Un párrafo suelto tras un conjuro o un rasgo (separado solo por una línea en blanco)
        // suele ser la continuación de su descripción.
        for ($i = 1, $m = count($clasif); $i < $m; $i++) {
            $c = $clasif[$i];
            $p = $clasif[$i - 1];
            if ($c['tras'] !== 'blanco' || $c['titulo'] !== '' || $c['origen'] !== 'auto' || $p['tipo'] === $c['tipo']) continue;
            if (!in_array($p['tipo'], ['conjuro', 'rasgo'], true) || in_array($c['tipo'], ['enlace', 'apariencia', 'competencia', 'objeto', 'equipado', 'conjuro'], true)) continue;
            if ($p['tipo'] === 'conjuro' && !preg_match('~(tiempo de lanzamiento|casting time|alcance\s*:|componentes\s*:|duraci[oó]n\s*:)~iu', implode("\n", $p['lineas'])) && empty($p['continua'])) continue;
            $clasif[$i]['tipo'] = $p['tipo'];
            $clasif[$i]['continua'] = true;
            $clasif[$i]['motivo'] = 'sigue a «' . ($p['titulo'] !== '' ? $p['titulo'] : mb_strimwidth((string)$p['lineas'][0], 0, 40, '…', 'UTF-8')) . '»';
        }
        // Junta trozos seguidos del mismo tipo (un párrafo de historia partido en varios, una lista de objetos…).
        $merged = [];
        foreach ($clasif as $c) {
            $prev = $merged ? $merged[count($merged) - 1] : null;
            $separate = in_array($c['tipo'], ['conjuro', 'rasgo'], true) && $c['titulo'] !== '';
            if ($prev && $prev['tipo'] === $c['tipo'] && !$separate && ($c['seccion'] ?? '') === ($prev['seccion'] ?? '') && $c['origen'] === $prev['origen']) {
                $last = &$merged[count($merged) - 1];
                if ($c['titulo'] !== '') $last['lineas'][] = $c['titulo'] . ':';
                $last['lineas'] = array_merge($last['lineas'], $c['lineas']);
                $last['miembros'][] = ['huella' => $c['huella'], 'auto' => $c['auto']];
                if ($c['confianza'] === 'baja') $last['confianza'] = 'baja';
                unset($last);
                continue;
            }
            $c['miembros'] = [['huella' => $c['huella'], 'auto' => $c['auto']]];
            $merged[] = $c;
        }
        foreach ($merged as $b) {
            $elegido = $forzar[$b['id']] ?? null;
            if (is_string($elegido) && isset($tipos[$elegido]) && $elegido !== $b['tipo']) {
                $b['tipo'] = $elegido;
                $b['origen'] = 'manual';
                $b['confianza'] = 'alta';
                $b['motivo'] = 'Elegido a mano';
            }
            $bloques[] = [
                'id' => $b['id'],
                'campo' => $campo,
                'casilla' => $etiqueta,
                'tipo' => $b['tipo'],
                'confianza' => $b['confianza'],
                'origen' => $b['origen'],
                'motivo' => $b['motivo'],
                'titulo' => mb_substr((string)$b['titulo'], 0, 120, 'UTF-8'),
                'seccion' => mb_substr((string)($b['seccion'] ?? ''), 0, 120, 'UTF-8'),
                'texto' => implode("\n", $b['lineas']),
                'miembros' => $b['miembros'],
            ];
        }
    }
    return $bloques;
}

/**
 * Reglas para la próxima importación: solo lo que la persona corrigió
 * (o lo que ya venía recordado y sigue igual). Se guardan en la hoja.
 */
function ficha_ctx_reglas(array $bloques, array $previas = []): array
{
    $reglas = [];
    $porCampo = [];
    foreach ($bloques as $b) {
        $porCampo[$b['campo']][] = $b;
        foreach ($b['miembros'] as $m) {
            $key = $b['campo'] . '|' . $m['huella'];
            if ($m['huella'] === '') continue;
            if ($b['tipo'] !== $m['auto'] || isset($previas[$key])) $reglas[$key] = $b['tipo'];
        }
    }
    // Si toda una casilla se marcó a mano con el mismo tipo, se recuerda la casilla entera.
    foreach ($porCampo as $campo => $list) {
        $tipos = array_unique(array_column($list, 'tipo'));
        $manual = array_filter($list, static fn($b) => $b['origen'] !== 'auto');
        if (count($tipos) === 1 && count($manual) === count($list)) $reglas[$campo . '|*'] = $tipos[0];
        elseif (isset($previas[$campo . '|*']) && count($tipos) === 1 && $tipos[0] === $previas[$campo . '|*']) $reglas[$campo . '|*'] = $tipos[0];
    }
    return array_slice($reglas, 0, 400, true);
}

/* ------------------------------------------------------------ resultados */

/** Nombre de un conjuro: sin viñetas ni pronunciación «(KRIP-aa…)». */
function ficha_ctx_nombre_conjuro(string $s): string
{
    $s = ficha_clean_entry($s);
    $s = trim(preg_replace('~\((?=[^)]*[A-Z]{2,})[^)]*\)~u', '', $s) ?? $s);
    $s = rtrim($s, " .:;");
    return mb_substr($s, 0, 80, 'UTF-8');
}

/** Conjuros de los bloques: ['lista' => nombres, 'detalle' => [[nombre, texto, seccion]]]. */
function ficha_ctx_conjuros(array $bloques): array
{
    $lista = [];
    $detalle = [];
    foreach ($bloques as $b) {
        if ($b['tipo'] !== 'conjuro') continue;
        $lines = explode("\n", $b['texto']);
        $isCard = (bool)preg_match('~(tiempo de lanzamiento|casting time|alcance\s*:|componentes\s*:|duraci[oó]n\s*:)~iu', $b['texto']);
        $short = !$isCard && count(array_filter($lines, static fn($l) => mb_strlen($l) > 70 || str_ends_with(trim($l), ':'))) === 0;
        if ($b['titulo'] !== '' && !$short && ($isCard || mb_strlen($b['texto']) > 80)) {
            $name = ficha_ctx_nombre_conjuro($b['titulo']);
            $lista[] = $name;
            $detalle[] = ['nombre' => $name, 'texto' => $b['texto'], 'seccion' => $b['seccion']];
            continue;
        }
        // Lista de nombres, uno por línea.
        $names = [];
        foreach ($lines as $l) {
            if (mb_strlen($l) > 70 || str_ends_with(trim($l), ':')) { $names = []; break; }
            $nm = ficha_ctx_nombre_conjuro($l);
            if ($nm !== '') $names[] = $nm;
        }
        if ($names) {
            array_push($lista, ...$names);
            continue;
        }
        $name = ficha_ctx_nombre_conjuro($b['titulo'] !== '' ? $b['titulo'] : (string)$lines[0]);
        $lista[] = $name;
        $detalle[] = ['nombre' => $name, 'texto' => $b['texto'], 'seccion' => $b['seccion']];
    }
    $seen = [];
    $unique = [];
    foreach ($lista as $n) {
        $k = ficha_fold($n);
        if ($k === '' || isset($seen[$k])) continue;
        $seen[$k] = true;
        $unique[] = $n;
    }
    return ['lista' => $unique, 'detalle' => $detalle];
}

/** «Moneda Token: +16 (67)» → ['nombre' => 'Moneda Token', 'valor' => '+16 (67)']. */
function ficha_ctx_pares(string $text): array
{
    $out = [];
    foreach (explode("\n", $text) as $l) {
        $l = trim(ficha_clean_entry($l));
        if ($l === '') continue;
        if (preg_match('~^(.{1,60}?)\s*[:=]\s*(.+)$~u', $l, $m)) $out[] = ['nombre' => trim($m[1]), 'valor' => trim($m[2])];
        else $out[] = ['nombre' => $l, 'valor' => ''];
    }
    return $out;
}

/**
 * Objetos de los bloques de tipo objeto / equipado, con el mismo formato que
 * usa ficha_interpret (name, quantity, kind, category, equipped, description, source).
 * Un bloque «Nombre + descripción larga» es un único objeto con su descripción.
 */
function ficha_ctx_objetos(array $bloques): array
{
    $items = [];
    foreach ($bloques as $b) {
        if ($b['tipo'] !== 'objeto' && $b['tipo'] !== 'equipado') continue;
        $equipped = $b['tipo'] === 'equipado';
        $source = $b['casilla'];
        $lines = explode("\n", $b['texto']);
        $prose = array_filter($lines, static fn($l) => mb_strlen($l) > 70 && preg_match('~\s\pL+\s\pL+\s\pL+~u', $l));
        // Una lista con viñetas es una lista de objetos aunque alguno tenga un nombre largo.
        $bulleted = array_filter($lines, static fn($l) => (bool)preg_match('~^[\p{So}•●○■◆▪►\-–—*·]~u', $l));
        if ($bulleted) $prose = [];
        $first = $b['titulo'] !== '' ? $b['titulo'] : (string)$lines[0];
        if ($prose && mb_strlen(ficha_clean_entry($first)) <= 60) {
            // «Periapto de cierre de heridas» + su descripción.
            $desc = $b['titulo'] !== '' ? $b['texto'] : implode("\n", array_slice($lines, 1));
            $name = ficha_clean_entry($first);
            $name = mb_strtoupper(mb_substr($name, 0, 1, 'UTF-8'), 'UTF-8') . mb_substr($name, 1, 159, 'UTF-8');
            $items[] = ['name' => $name, 'quantity' => 1, 'kind' => 'item', 'category' => 'Objeto mágico', 'equipped' => $equipped,
                'description' => mb_substr(trim($desc), 0, 2000, 'UTF-8'), 'source' => $source];
            continue;
        }
        foreach (ficha_split_items(($b['titulo'] !== '' ? $b['titulo'] . ":\n" : '') . $b['texto']) as $it) {
            $category = $it['kind'] === 'spell' ? 'Objeto mágico' : ficha_item_category($it['name']);
            if ($it['kind'] !== 'spell' && str_starts_with($b['campo'], 'Treasure') && $category === 'Utilidad') $category = 'Vanidad';
            $items[] = $it + ['category' => $category, 'equipped' => $equipped && $it['kind'] === 'item', 'description' => '', 'source' => $source];
        }
    }
    return $items;
}

/** Los bloques de un tipo, como texto (para biografía, notas, etc.). */
function ficha_ctx_texto(array $bloques, string $tipo): string
{
    $parts = [];
    foreach ($bloques as $b) {
        if ($b['tipo'] !== $tipo) continue;
        $parts[] = ($b['titulo'] !== '' ? $b['titulo'] . ":\n" : '') . $b['texto'];
    }
    return trim(implode("\n\n", $parts));
}

/** Resumen por tipo para la vista previa: tipo => cantidad de bloques. */
function ficha_ctx_resumen(array $bloques): array
{
    $out = [];
    foreach ($bloques as $b) $out[$b['tipo']] = ($out[$b['tipo']] ?? 0) + 1;
    return $out;
}

/** Bloques guardados en la hoja (sin datos internos). */
function ficha_ctx_para_hoja(array $bloques): array
{
    return array_map(static fn($b) => [
        'campo' => $b['campo'], 'casilla' => $b['casilla'], 'tipo' => $b['tipo'], 'origen' => $b['origen'],
        'titulo' => $b['titulo'], 'seccion' => $b['seccion'], 'texto' => mb_substr($b['texto'], 0, 8000, 'UTF-8'),
    ], $bloques);
}
