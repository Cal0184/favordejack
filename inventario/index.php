<?php
/* INVENTARIO FAVOR DE JACK v13 — estructura limpia */
declare(strict_types=1);

require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/assets.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';

favor_session_start();
$user = favor_current_user();
$csrf = favor_csrf();

if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

$visualAssets = [
    'background' => 'assets/ui/inventory-bg-calido.webp',
    'parchment' => 'assets/ui/inventory-parchment.webp',
    'categories' => [
        'combat' => 'assets/items/item-arma-calido.webp',
        'magic' => 'assets/items/item-magico-calido.webp',
        'vanity' => 'assets/items/item-vanidad-calido.webp',
        'utility' => 'assets/items/item-utilidad-calido.webp',
    ],
];

$initialCharacter = trim((string)($_GET['character'] ?? ''));
$config = [
    'apiUrl' => 'api.php',
    'csrf' => $csrf,
    'initialCharacter' => $initialCharacter,
    'currentUser' => $user ? [
        'username' => (string)($user['username'] ?? ''),
        'role' => (string)($user['role'] ?? ''),
        'playerId' => (string)($user['playerId'] ?? ''),
    ] : null,
    'visualAssets' => $visualAssets,
    'links' => [
        'bank' => favor_base_path() . 'bancadigital/?character=',
        'archive' => favor_base_path() . 'archivosdelgremio/?character=',
    ],
];
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="theme-color" content="#1a140d">
    <title>Inventario · Favor de Jack</title>
    <link rel="stylesheet" href="assets/inventory.css<?= favor_v(__DIR__ . '/assets/inventory.css') ?>">
    <link rel="stylesheet" href="assets/movil.css<?= favor_v(__DIR__ . '/assets/movil.css') ?>">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=EB+Garamond:ital,wght@0,400;0,600;1,400&family=IM+Fell+English:ital@0;1&display=swap">
    <link rel="stylesheet" href="assets/diarios.css<?= favor_v(__DIR__ . '/assets/diarios.css') ?>">
    <style>
        :root{
            --inventory-bg-image:url(<?= json_encode($visualAssets['background'], JSON_UNESCAPED_SLASHES) ?>);
            --inventory-paper-image:url(<?= json_encode($visualAssets['parchment'], JSON_UNESCAPED_SLASHES) ?>);
        }
    </style>
<?php favor_head('Inventario · Favor de Jack'); ?>
</head>
<body>
<?php favor_site_bar(); ?>

<header class="topbar" id="inventoryTopbar">
    <div class="brand" aria-label="Favor de Jack">
        <img class="brand__logo" src="assets/ui/favor-logo.svg" alt="" aria-hidden="true">
        <div class="brand__copy">
            <span class="brand__text">Favor de Jack</span>
            <span class="brand__subtitle">Inventario del Gremio</span>
        </div>
    </div>

    <div class="topbar__ornament" aria-hidden="true">
        <span></span><i>✦</i><span></span>
    </div>

    <div class="topbar__end"></div>
</header>

<main class="inventory-app" id="inventoryApp" aria-busy="true">
    <aside class="character-sidebar" id="inventorySidebar" aria-label="Selector de personaje">
        <div class="sidebar__top">
            <div class="sidebar__title-row">
                <div>
                    <span class="eyebrow">Inventario</span>
                    <h1>Personajes activos</h1>
                </div>
                <button class="icon-button" id="refreshCharactersBtn" type="button" title="Actualizar personajes" aria-label="Actualizar personajes">↻</button>
            </div>

            <label class="player-picker" for="playerSelect">
                <span class="player-picker__icon" aria-hidden="true">♙</span>
                <span class="sr-only">Jugador</span>
                <select id="playerSelect" disabled>
                    <option value="">Cargando jugadores…</option>
                </select>
            </label>

            <button class="access-inbox-btn" id="accessInboxBtn" type="button" hidden>
                <span aria-hidden="true">📨</span> Solicitudes de acceso <b id="accessBadge" hidden>0</b>
            </button>

            <label class="character-search" for="characterSearch">
                <span aria-hidden="true">⌕</span>
                <input id="characterSearch" type="search" placeholder="Buscar personaje" autocomplete="off" disabled>
            </label>
        </div>

        <div class="character-state" id="characterState" role="status">Cargando personajes…</div>
        <div class="character-list" id="characterList" aria-live="polite"></div>

    </aside>

    <section class="inventory-workspace">
        <div class="global-message" id="globalMessage" role="status" aria-live="polite" hidden></div>

        <section class="welcome-state" id="welcomeState">
            <span class="welcome-state__mark" aria-hidden="true">✦</span>
            <span class="eyebrow">Inventario del gremio</span>
            <h2>Elige un personaje</h2>
            <p>Selecciona un personaje activo para abrir su inventario.</p>
        </section>

        <div id="characterWorkspace" hidden>
            <section class="character-sheet">
                <header class="character-hero">
                    <div class="character-hero__watermark" aria-hidden="true">✦</div>
                    <div class="portrait" id="heroPortrait" aria-hidden="true"><span>✦</span></div>
                    <div class="character-hero__identity">
                        <span class="hero-player" id="heroPlayer">Personaje</span>
                        <h2 id="heroName">—</h2>
                        <div class="hero-status" id="heroStatus"></div>
                    </div>
                    <div class="character-hero__actions">
                        <a class="hero-button" id="bankLink" href="#"><span aria-hidden="true">▣</span> Banca</a>
                        <a class="hero-button" id="archiveLink" href="#"><span aria-hidden="true">▤</span> Archivo</a>
                        <a class="hero-button" id="importSheetLink" href="#" hidden><span aria-hidden="true">📜</span> Importar ficha</a>
                        <button class="hero-button hero-button--primary" id="addItemBtn" type="button" hidden><span aria-hidden="true">＋</span> Añadir objeto</button>
                    </div>
                </header>

                <section class="summary-strip" id="inventorySummary" hidden aria-label="Resumen del inventario">
                    <div class="summary-card summary-card--items"><span>Objetos</span><strong id="summaryItems">0</strong></div>
                    <div class="summary-card summary-card--equipped"><span>Equipados</span><strong id="summaryEquipped">0</strong></div>
                    <div class="summary-card summary-card--units"><span>Unidades</span><strong id="summaryUnits">0</strong></div>
                    <div class="summary-card summary-card--categories"><span>Categorías</span><strong id="summaryCategories">0</strong></div>
                </section>
            </section>

            <section class="access-lock" id="accessLock" hidden aria-live="polite">
                <div class="access-lock__seal" aria-hidden="true">🔒</div>
                <h3 id="accessLockTitle">Inventario privado</h3>
                <p id="accessLockText">Solo su dueño puede verlo.</p>
                <label class="sr-only" for="accessMessage">Mensaje para el dueño (opcional)</label>
                <input id="accessMessage" class="access-lock__message" maxlength="300" placeholder="Mensaje para el dueño (opcional)">
                <div class="access-lock__actions">
                    <button class="hero-button hero-button--primary" id="accessRequestBtn" type="button">Pedir acceso</button>
                    <button class="hero-button" id="accessCancelBtn" type="button" hidden>Retirar solicitud</button>
                </div>
            </section>

            <nav class="workspace-tabs" id="workspaceTabs" role="tablist" aria-label="Secciones del personaje">
                <button type="button" role="tab" id="tabInventario" data-tab="inventario" aria-selected="true" aria-controls="inventoryPanel"><span aria-hidden="true">🎒</span> Inventario</button>
                <button type="button" role="tab" id="tabDiarios" data-tab="diarios" aria-selected="false" aria-controls="diaryPanel"><span aria-hidden="true">📖</span> Diarios <b class="workspace-tabs__count" id="diaryCount" hidden></b></button>
            </nav>

            <section class="inventory-panel" id="inventoryPanel" role="tabpanel" aria-labelledby="tabInventario">
                <div class="inventory-filters" id="inventoryFilters" hidden>
                    <label class="search-box" for="itemSearch">
                        <span aria-hidden="true">⌕</span>
                        <input id="itemSearch" type="search" placeholder="Buscar objeto…" autocomplete="off">
                    </label>

                    <button class="filters-toggle" id="filtersToggle" type="button" aria-expanded="false" aria-controls="inventoryFilters"><span aria-hidden="true">⚙</span> Filtros<b id="filtersBadge" hidden></b></button>
                    <label class="sr-only" for="categoryFilter">Categoría</label>
                    <select id="categoryFilter" class="filter-select">
                        <option value="">Todas las categorías</option>
                    </select>

                    <label class="sr-only" for="equipmentFilter">Estado</label>
                    <select id="equipmentFilter" class="filter-select">
                        <option value="all">Todos los estados</option>
                        <option value="equipped">Equipados</option>
                        <option value="unequipped">No equipados</option>
                    </select>

                    <label class="sr-only" for="sortFilter">Orden</label>
                    <select id="sortFilter" class="filter-select">
                        <option value="default">Orden recomendado</option>
                        <option value="name">Nombre A–Z</option>
                        <option value="category">Categoría</option>
                        <option value="quantity">Mayor cantidad</option>
                    </select>

                    <div class="view-switch" aria-label="Vista del inventario">
                        <button type="button" id="cardsViewBtn" data-view="cards" aria-pressed="false"><span aria-hidden="true">▦</span> Tarjetas</button>
                        <button type="button" id="listViewBtn" class="is-active" data-view="list" aria-pressed="true"><span aria-hidden="true">☷</span> Lista</button>
                    </div>

                    <button class="icon-button refresh-inventory" id="refreshInventoryBtn" type="button" title="Actualizar inventario" aria-label="Actualizar inventario"><span aria-hidden="true">↻</span></button>
                </div>

                <div class="inventory-state" id="inventoryState" role="status" aria-live="polite"></div>

                <div class="inventory-list" id="inventoryList" hidden>
                    <div class="inventory-row inventory-row--header" aria-hidden="true">
                        <div>Objeto</div>
                        <div>Categoría</div>
                        <div>Cantidad</div>
                        <div>Equipado</div>
                        <div>Descripción</div>
                        <div>Acciones</div>
                    </div>
                    <div id="itemRows"></div>
                </div>

                <div class="inventory-cards" id="inventoryCards" hidden>
                    <div id="itemCards"></div>
                </div>

                <footer class="inventory-footer" id="inventoryFooter" hidden>
                    <span id="resultCount">0 objetos</span>
                    <nav class="pager" id="itemPager" aria-label="Páginas del inventario"></nav>
                </footer>
            </section>

            <section class="diary-panel" id="diaryPanel" role="tabpanel" aria-labelledby="tabDiarios" hidden>
                <div class="diary-shelf-view" id="diaryShelfView">
                    <header class="diary-shelf__head">
                        <div>
                            <span class="eyebrow">Biblioteca personal</span>
                            <h3>Diarios de <span id="diaryOwnerName">—</span></h3>
                        </div>
                        <button class="hero-button hero-button--primary" id="newDiaryBtn" type="button" hidden><span aria-hidden="true">＋</span> Nuevo diario</button>
                    </header>
                    <div class="diary-state" id="diaryState" role="status" aria-live="polite"></div>
                    <div class="diary-shelf" id="diaryShelf"></div>
                </div>

                <div class="diary-book-view" id="diaryBookView" hidden>
                    <div class="diary-book-bar">
                        <button class="hero-button" id="diaryBackBtn" type="button"><span aria-hidden="true">←</span> Estantería</button>
                        <div class="diary-book-bar__tools" id="diaryBookTools">
                            <button class="hero-button" id="diaryEditCoverBtn" type="button" hidden><span aria-hidden="true">✎</span> Tapa</button>
                            <button class="hero-button hero-button--primary" id="newEntryBtn" type="button" hidden><span aria-hidden="true">＋</span> Nueva página</button>
                        </div>
                    </div>
                    <div class="diary-book" id="diaryBook">
                        <section class="diary-page diary-page--left" aria-label="Índice del diario">
                            <div class="diary-page__inner">
                                <span class="diary-page__eyebrow" id="diaryBookVisibility">Diario</span>
                                <h3 class="diary-page__title" id="diaryBookTitle">—</h3>
                                <div class="diary-ornament" aria-hidden="true">❦</div>
                                <ol class="diary-index" id="diaryIndex"></ol>
                                <p class="diary-index__empty" id="diaryIndexEmpty" hidden>Este diario aún no tiene páginas.</p>
                            </div>
                        </section>
                        <section class="diary-page diary-page--right" id="diaryRightPage" aria-live="polite">
                            <div class="diary-page__inner" id="diaryEntryView">
                                <header class="diary-entry__head">
                                    <span class="diary-entry__date" id="diaryEntryDate"></span>
                                    <h4 class="diary-entry__title" id="diaryEntryTitle"></h4>
                                </header>
                                <article class="diary-content" id="diaryEntryContent"></article>
                                <footer class="diary-entry__foot">
                                    <button class="diary-nav" id="diaryPrevBtn" type="button" aria-label="Página anterior">‹</button>
                                    <span id="diaryPageNumber"></span>
                                    <button class="diary-nav" id="diaryNextBtn" type="button" aria-label="Página siguiente">›</button>
                                </footer>
                                <div class="diary-entry__actions" id="diaryEntryActions" hidden>
                                    <button class="diary-chip" id="diaryEditEntryBtn" type="button">✎ Escribir</button>
                                    <button class="diary-chip" id="diaryMoveUpBtn" type="button" title="Mover antes">↑</button>
                                    <button class="diary-chip" id="diaryMoveDownBtn" type="button" title="Mover después">↓</button>
                                    <button class="diary-chip diary-chip--danger" id="diaryDeleteEntryBtn" type="button">Arrancar página</button>
                                </div>
                            </div>
                            <form class="diary-page__inner diary-editor" id="diaryEditor" hidden>
                                <div class="diary-editor__fields">
                                    <input id="diaryEditorTitle" maxlength="200" placeholder="Título de la página" aria-label="Título de la página">
                                    <input id="diaryEditorDate" maxlength="80" placeholder="Fecha (p. ej. 3 de Mirtul, Año 2)" aria-label="Fecha dentro del juego">
                                </div>
                                <div class="diary-toolbar" id="diaryToolbar" role="toolbar" aria-label="Formato">
                                    <button type="button" data-cmd="h2" title="Título">T</button>
                                    <button type="button" data-cmd="h3" title="Subtítulo">t</button>
                                    <button type="button" data-cmd="p" title="Texto normal">¶</button>
                                    <span class="diary-toolbar__sep"></span>
                                    <button type="button" data-cmd="bold" title="Negrita (Ctrl+B)"><b>N</b></button>
                                    <button type="button" data-cmd="italic" title="Cursiva (Ctrl+I)"><i>K</i></button>
                                    <button type="button" data-cmd="underline" title="Subrayado (Ctrl+U)"><u>S</u></button>
                                    <button type="button" data-cmd="strikeThrough" title="Tachado"><s>T</s></button>
                                    <span class="diary-toolbar__sep"></span>
                                    <button type="button" data-cmd="insertUnorderedList" title="Lista">•</button>
                                    <button type="button" data-cmd="insertOrderedList" title="Lista numerada">1.</button>
                                    <button type="button" data-cmd="blockquote" title="Cita">❝</button>
                                    <button type="button" data-cmd="center" title="Centrar">≡</button>
                                    <button type="button" data-cmd="hr" title="Separador">❦</button>
                                    <span class="diary-toolbar__sep"></span>
                                    <span class="diary-inks" aria-label="Color de tinta">
                                        <button type="button" data-ink="" class="ink ink--negra" title="Tinta negra"></button>
                                        <button type="button" data-ink="tinta-roja" class="ink ink--roja" title="Tinta roja"></button>
                                        <button type="button" data-ink="tinta-azul" class="ink ink--azul" title="Tinta azul"></button>
                                        <button type="button" data-ink="tinta-dorada" class="ink ink--dorada" title="Tinta dorada"></button>
                                        <button type="button" data-ink="tinta-sepia" class="ink ink--sepia" title="Tinta sepia"></button>
                                    </span>
                                    <span class="diary-toolbar__sep"></span>
                                    <button type="button" data-cmd="image" title="Añadir imagen">🖼</button>
                                    <button type="button" data-cmd="undo" title="Deshacer (Ctrl+Z)">↶</button>
                                    <button type="button" data-cmd="redo" title="Rehacer">↷</button>
                                    <input type="file" id="diaryImageInput" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
                                </div>
                                <div class="diary-content diary-content--editing" id="diaryEditorBody" contenteditable="true" spellcheck="true" aria-label="Contenido de la página" data-placeholder="Querido diario…"></div>
                                <div class="diary-image-menu" id="diaryImageMenu" hidden>
                                    <button type="button" data-size="img-pequena">Pequeña</button>
                                    <button type="button" data-size="img-media">Mediana</button>
                                    <button type="button" data-size="img-completa">Completa</button>
                                    <button type="button" data-size="quitar" class="is-danger">Quitar</button>
                                </div>
                                <div class="diary-editor__actions">
                                    <small id="diaryEditorStatus">Ctrl+S guarda.</small>
                                    <button class="button button--secondary" type="button" id="diaryEditorCancel">Cancelar</button>
                                    <button class="button button--primary" type="submit" id="diaryEditorSave">Guardar página</button>
                                </div>
                            </form>
                        </section>
                    </div>
                </div>
            </section>
        </div>
    </section>
</main>

<div class="modal" id="accessModal" hidden>
    <div class="modal__backdrop" data-close-access></div>
    <section class="modal__card access-modal" role="dialog" aria-modal="true" aria-labelledby="accessModalTitle">
        <div class="modal__heading">
            <div>
                <span class="eyebrow">Inventario</span>
                <h2 id="accessModalTitle">Solicitudes de acceso</h2>
            </div>
            <button class="icon-button" type="button" data-close-access aria-label="Cerrar">×</button>
        </div>
        <h3 class="access-modal__subtitle">Quieren ver a tus personajes</h3>
        <div class="access-list" id="accessIncoming"></div>
        <h3 class="access-modal__subtitle">Lo que tú pediste</h3>
        <div class="access-list" id="accessOutgoing"></div>
    </section>
</div>

<div class="modal" id="diaryModal" hidden>
    <div class="modal__backdrop" data-close-diary></div>
    <section class="modal__card" role="dialog" aria-modal="true" aria-labelledby="diaryModalTitle">
        <div class="modal__heading">
            <div>
                <span class="eyebrow">Diarios</span>
                <h2 id="diaryModalTitle">Nuevo diario</h2>
            </div>
            <button class="icon-button" type="button" data-close-diary aria-label="Cerrar">×</button>
        </div>
        <form class="edit-form" id="diaryForm">
            <label class="field field--full">
                <span>Título</span>
                <input id="diaryTitleInput" maxlength="160" required placeholder="Diario de viaje, Cuaderno de hechizos…">
            </label>
            <fieldset class="field field--full diary-colors">
                <legend>Tapa</legend>
                <label><input type="radio" name="diaryColor" value="cuero" checked><span class="diary-swatch diary-swatch--cuero"></span>Cuero</label>
                <label><input type="radio" name="diaryColor" value="vino"><span class="diary-swatch diary-swatch--vino"></span>Vino</label>
                <label><input type="radio" name="diaryColor" value="noche"><span class="diary-swatch diary-swatch--noche"></span>Noche</label>
                <label><input type="radio" name="diaryColor" value="bosque"><span class="diary-swatch diary-swatch--bosque"></span>Musgo</label>
                <label><input type="radio" name="diaryColor" value="ceniza"><span class="diary-swatch diary-swatch--ceniza"></span>Ceniza</label>
                <label><input type="radio" name="diaryColor" value="oro"><span class="diary-swatch diary-swatch--oro"></span>Oro</label>
            </fieldset>
            <fieldset class="field field--full diary-visibility">
                <legend>¿Quién puede leerlo?</legend>
                <label><input type="radio" name="diaryVisibility" value="privado" checked> 🔒 Privado: solo el dueño del personaje y el DM</label>
                <label><input type="radio" name="diaryVisibility" value="publico"> 📜 Público: cualquiera que vea el inventario</label>
            </fieldset>
            <div class="form-error field--full" id="diaryFormError" hidden></div>
            <div class="modal__actions field--full">
                <button class="button button--secondary diary-delete-btn" type="button" id="diaryDeleteBtn" hidden>Retirar diario</button>
                <button class="button button--secondary" type="button" data-close-diary>Cancelar</button>
                <button class="button button--primary" type="submit" id="diarySaveBtn">Guardar</button>
            </div>
        </form>
    </section>
</div>

<div class="modal" id="itemModal" hidden>
    <div class="modal__backdrop" data-close-modal></div>
    <section class="modal__card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="modal__heading">
            <div>
                <span class="eyebrow">Inventario</span>
                <h2 id="modalTitle">Añadir objeto</h2>
            </div>
            <button class="icon-button" type="button" data-close-modal aria-label="Cerrar">×</button>
        </div>

        <form class="edit-form" id="itemForm">
            <input type="hidden" id="itemId" value="0">

            <label class="field">
                <span>Nombre</span>
                <input id="itemName" maxlength="160" required>
            </label>

            <label class="field">
                <span>Categoría</span>
                <select id="itemCategory" required>
                    <option value="Arma / Armadura">Arma / Armadura</option>
                    <option value="Objeto mágico">Objeto mágico</option>
                    <option value="Vanidad">Vanidad</option>
                    <option value="Utilidad" selected>Utilidad</option>
                </select>
            </label>

            <label class="field">
                <span>Cantidad</span>
                <input id="itemQuantity" type="number" min="1" max="9999" value="1" required>
            </label>

            <label class="field field--check">
                <span>Estado</span>
                <span><input id="itemEquipped" type="checkbox"> Equipado</span>
            </label>

            <label class="field field--full">
                <span>Descripción</span>
                <textarea id="itemDescription" maxlength="10000" placeholder="Qué es, para qué sirve, propiedades importantes…"></textarea>
            </label>

            <label class="field field--full">
                <span>Notas privadas</span>
                <textarea id="itemNotes" maxlength="10000" placeholder="Solo visibles para quien puede editar este inventario."></textarea>
            </label>

            <label class="field field--full">
                <span>Imagen propia <em>(opcional)</em></span>
                <input id="itemImage" maxlength="500" placeholder="https://… o ruta de imagen">
                <small>Si está vacío se utiliza automáticamente la imagen visual de su categoría.</small>
            </label>

            <div class="form-error field--full" id="formError" hidden></div>
            <div class="modal__actions field--full">
                <button class="button button--secondary" type="button" data-close-modal>Cancelar</button>
                <button class="button button--primary" id="saveItemBtn" type="submit">Guardar</button>
            </div>
        </form>
    </section>
</div>

<div class="toast-stack" id="toastStack" aria-live="polite" aria-atomic="true"></div>

<script id="inventoryConfig" type="application/json"><?= json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="assets/inventory.js<?= favor_v(__DIR__ . '/assets/inventory.js') ?>" defer></script>
<script src="assets/movil.js<?= favor_v(__DIR__ . '/assets/movil.js') ?>" defer></script>
<script src="assets/diarios.js<?= favor_v(__DIR__ . '/assets/diarios.js') ?>" defer></script>
</body>
</html>
