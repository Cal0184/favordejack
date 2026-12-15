// La Dama de las Llamas: lo propio de la tienda. El resto lo hace ../tienda.js.
//
// Con más de 200 piezas el catálogo funciona como el mostrador de un juego de rol:
// estantes (Armas › Marciales…), filtros con contador (tipo de daño, propiedades,
// Fuerza/Destreza, requisitos de armadura, precio), «Solo lo que puedo pagar» con el
// oro del personaje elegido, vista Vitrina o Lista (columnas ordenables), «Ver más»
// por tandas y comparar hasta 3 piezas lado a lado.
(() => {
'use strict';

const { esc, norm } = FavorTienda;
const isArcane = p => p.category === 'Mejoras mágicas';
const isSteel = p => !!p.armeria; // arma, armadura o escudo del compendio Armas y Armaduras
const isArmor = p => p.kind === 'armadura' || p.kind === 'escudo';

/** «2 Cobre», «5 Plata», «15 Oro» → oro, para ordenar por precio. */
function goldValue(v) {
    if (typeof v === 'number') return v;
    const n = norm(v);
    const m = n.match(/(\d+(?:[.,]\d+)?)\s*(platino|oro|plata|cobre|po|pp|pc)?/);
    if (!m) return Number.POSITIVE_INFINITY;
    const x = Number(m[1].replace(',', '.'));
    return x * ({ platino: 10, cobre: 0.01, pc: 0.01, plata: 0.1, pp: 0.1 }[m[2]] ?? 1);
}
/** Precio en cobre (el mismo que cobra la Banca). */
function copperOf(p) {
    const c = window.FavorCompra?.unitCopper?.(p);
    if (Number.isFinite(c)) return c;
    const g = goldValue(p.price);
    return Number.isFinite(g) ? Math.round(g * 100) : null;
}

// ---------------------------------------------------------------- estado
const VIEW_KEY = 'ddl:vista';
const PAGE = { grid: 24, list: 50 };
const COMPARE_MAX = 3;
const state = {
    shelf: 'todo', sub: '',
    dmg: new Set(), props: new Set(), armor: new Set(),
    attack: '', price: '', afford: false,
    shown: 0, sig: '', compare: [], propsAll: false,
};
let shop = null; // lo que devuelve FavorTienda.create (aún no existe en el primer pintado)
let allProducts = [];

function savedView() {
    try { const v = localStorage.getItem(VIEW_KEY); return v === 'grid' || v === 'list' ? v : ''; } catch (_) { return ''; }
}
/** Vitrina para objetos y mejoras (tienen dibujo y texto); Lista para el resto, salvo que la persona elija. */
function currentView() {
    return savedView() || (state.shelf === 'objetos' || state.shelf === 'mejoras' ? 'grid' : 'list');
}

// ---------------------------------------------------------------- estantes
const SHELVES = [
    { key: 'todo', label: 'Todo el mostrador', icon: '◈', test: () => true },
    { key: 'armas', label: 'Armas', icon: '⚔', test: p => p.kind === 'arma' },
    { key: 'armaduras', label: 'Armaduras y escudos', icon: '⛨', test: isArmor },
    { key: 'objetos', label: 'Objetos mágicos', icon: '✧', test: p => p.category === 'Objetos mágicos' },
    { key: 'mejoras', label: 'Mejoras de Axe', icon: '✦', test: isArcane },
];
const shelfOf = key => SHELVES.find(s => s.key === key) || SHELVES[0];
/** «Armas marciales a distancia» → «Marciales a distancia». */
function shortGroup(g) {
    const s = String(g || '').replace(/^(armas|armaduras)\s+/i, '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Otros';
}
/** Subestantes (en el orden del compendio) de un estante con piezas de Armas y Armaduras. */
function subShelves(key) {
    const out = [];
    allProducts.forEach(p => {
        if (!isSteel(p) || !shelfOf(key).test(p) || !p.sub || out.some(s => s.sub === p.sub)) return;
        out.push({ sub: p.sub, label: shortGroup(p.group) });
    });
    return out;
}
const inShelf = p => shelfOf(state.shelf).test(p) && (!state.sub || p.sub === state.sub);

// ---------------------------------------------------------------- filtros
const DMG_ORDER = ['cortante', 'perforante', 'contundente', 'fuego'];
const PRICES = [
    { v: '1', label: 'Hasta 1 po', min: 0, max: 100 },
    { v: '10', label: '1 a 10 po', min: 101, max: 1000 },
    { v: '50', label: '10 a 50 po', min: 1001, max: 5000 },
    { v: '200', label: '50 a 200 po', min: 5001, max: 20000 },
    { v: 'mas', label: 'Más de 200 po', min: 20001, max: Infinity },
];
const ARMOR_REQ = [
    { v: 'sigilo', label: 'Sin desventaja en Sigilo', test: p => !p.stealth },
    { v: 'fuerza', label: 'Sin Fuerza mínima', test: p => !p.str },
];
const ATTACK = [
    { v: 'FUE', label: 'Fuerza', test: p => ['FUE', 'FUE/DES', 'MODOS'].includes(p.attack) },
    { v: 'DES', label: 'Destreza', test: p => ['DES', 'FUE/DES', 'MODOS'].includes(p.attack) },
];
const weaponsShelf = () => state.shelf === 'armas';
const armorShelf = () => state.shelf === 'armaduras';

/** Cada grupo de filtros: cuándo se ve, sus opciones y si una pieza cumple. */
const GROUPS = {
    dmg: {
        label: 'Tipo de daño', visible: weaponsShelf,
        options: () => {
            const seen = new Set(); allProducts.forEach(p => (p.dmg || []).forEach(d => seen.add(d)));
            return [...seen].sort((a, b) => (DMG_ORDER.indexOf(a) + 1 || 99) - (DMG_ORDER.indexOf(b) + 1 || 99))
                .map(v => ({ v, label: v.charAt(0).toUpperCase() + v.slice(1) }));
        },
        // Varios tipos: vale cualquiera de ellos («cortante o perforante»).
        match: p => !state.dmg.size || (p.dmg || []).some(d => state.dmg.has(d)),
        matchOne: (p, v) => (p.dmg || []).includes(v),
        isOn: v => state.dmg.has(v), toggle: v => toggleSet(state.dmg, v), active: () => state.dmg.size > 0,
    },
    attack: {
        label: 'Se usa con', visible: weaponsShelf,
        options: () => ATTACK,
        match: p => !state.attack || ATTACK.find(a => a.v === state.attack).test(p),
        matchOne: (p, v) => ATTACK.find(a => a.v === v).test(p),
        isOn: v => state.attack === v, toggle: v => { state.attack = state.attack === v ? '' : v; }, active: () => !!state.attack,
    },
    props: {
        label: 'Propiedades', visible: weaponsShelf, many: true,
        options: () => {
            const n = new Map(); allProducts.forEach(p => (p.props || []).forEach(x => n.set(x, (n.get(x) || 0) + 1)));
            return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => ({ v, label: v }));
        },
        // Varias propiedades: la pieza debe tenerlas todas («Sutil» y «Ligera»).
        match: p => [...state.props].every(x => (p.props || []).includes(x)),
        matchOne: (p, v) => (p.props || []).includes(v),
        isOn: v => state.props.has(v), toggle: v => toggleSet(state.props, v), active: () => state.props.size > 0,
    },
    armor: {
        label: 'Requisitos', visible: armorShelf,
        options: () => ARMOR_REQ,
        match: p => [...state.armor].every(v => ARMOR_REQ.find(a => a.v === v).test(p)),
        matchOne: (p, v) => ARMOR_REQ.find(a => a.v === v).test(p),
        isOn: v => state.armor.has(v), toggle: v => toggleSet(state.armor, v), active: () => state.armor.size > 0,
    },
    price: {
        label: 'Precio', visible: () => true,
        options: () => PRICES,
        match: p => !state.price || inPrice(p, state.price),
        matchOne: (p, v) => inPrice(p, v),
        isOn: v => state.price === v, toggle: v => { state.price = state.price === v ? '' : v; }, active: () => !!state.price,
    },
};
function toggleSet(set, v) { if (set.has(v)) set.delete(v); else set.add(v); }
function inPrice(p, v) {
    const r = PRICES.find(x => x.v === v), c = copperOf(p);
    return !!r && c !== null && c >= r.min && c <= r.max;
}

// ---------------------------------------------------------------- comprador
function buyer() {
    const F = window.FavorCompra;
    if (!F?.buyers) return null;
    const id = F.chosen?.();
    return F.buyers().find(b => b.id === id) || null;
}
/** ¿Le alcanza al personaje elegido? (null si no hay personaje o la pieza no tiene precio) */
function canPay(p, b = buyer()) {
    const c = copperOf(p);
    return b && c !== null ? b.copper >= c : null;
}
const affordMatch = p => !state.afford || canPay(p) === true;

// ---------------------------------------------------------------- búsqueda (para los contadores)
const searchInput = document.getElementById('searchInput');
const searchText = p => [p.name, p.category, p.group, p.price, p.description, p.appliesTo, p.properties || [], p.tags || [], p.props || [], p.dmg || [], p.variants || []];
function baseMatch(p) {
    const q = norm(searchInput?.value || '').trim();
    if (shop?.favoritesOnly?.() && !shop.isFavorite(p.id)) return false;
    return !q || norm(searchText(p).flat().join(' ')).includes(q);
}
/** Cumple todos los filtros salvo el grupo indicado (para contar las opciones de ese grupo). */
function matchExcept(p, skip) {
    return inShelf(p) && affordMatch(p) && Object.entries(GROUPS).every(([k, g]) => k === skip || !g.visible() || g.match(p));
}

// ---------------------------------------------------------------- tarjetas, filas y fichas
function tags(p) {
    if (isSteel(p)) return (p.tags || []).filter(Boolean).slice(0, 3).map(x => `<span>${esc(x)}</span>`).join('');
    const list = [];
    if (p.appliesTo) list.push(p.appliesTo);
    if (Array.isArray(p.properties)) list.push(...p.properties.slice(0, 2));
    if (Array.isArray(p.variants) && p.variants.length) list.push(`${p.variants.length} variantes`);
    return list.slice(0, 3).map(x => `<span>${esc(x)}</span>`).join('');
}
/** Lo principal de una pieza en pocas palabras: «1d8 cortante», «CA 14», «CA +2». */
function statLine(p) {
    if (p.kind === 'arma') return p.dice ? `${p.dice} ${(p.dmg || []).join(' / ')}`.trim() : (p.tags?.[0] || '—');
    if (isArmor(p)) return p.ca ? `CA ${p.ca}` : '—';
    return p.appliesTo || (p.variants?.length ? `${p.variants.length} variantes` : '—');
}
function priceHtml(p) {
    const ok = canPay(p);
    const b = ok === false ? buyer() : null;
    return `<span class="product-price${ok === false ? ' is-short' : ''}"${b ? ` title="${esc(b.name)} no tiene suficiente oro"` : ''}>${esc(p.price)}</span>`;
}
function compareToggle(p, compact = false) {
    if (!isSteel(p)) return '';
    const on = state.compare.includes(p.id);
    return `<label class="compare-toggle${compact ? ' compact' : ''}"><input type="checkbox" data-compare="${esc(p.id)}"${on ? ' checked' : ''}> <span>Comparar</span></label>`;
}
/** Botón rápido «añadir al carrito» de la Lista (solo con sesión y personaje). */
function cartButton(p) {
    if (!window.FavorCompra?.cartEnabled?.() || copperOf(p) === null) return '';
    return `<button type="button" class="row-cart" data-add-cart="${esc(p.id)}" title="Añadir al carrito" aria-label="Añadir ${esc(p.name)} al carrito">🛒<span aria-hidden="true">+</span></button>`;
}
function card(p, { img, favButton }) {
    const t = tags(p);
    return `<article class="product-card${isSteel(p) ? ' steel-card' : ''}${canPay(p) === false ? ' is-short' : ''}" data-category="${esc(p.category)}" style="--accent:${isArcane(p) ? '#65d8d2' : isSteel(p) ? '#c9c2b4' : '#b97a37'}">
        <div class="product-media">${img(p)}
            ${favButton(p)}
        </div>
        <div class="product-body">
            <div class="product-meta"><span class="product-category">${esc(isSteel(p) ? p.group || p.category : p.category)}</span>${priceHtml(p)}</div>
            <h3>${esc(p.name)}</h3>
            ${t ? `<div class="product-tags">${t}</div>` : ''}
            <p class="product-description">${esc(p.description || '')}</p>
            ${compareToggle(p)}
            <button class="product-open" type="button" data-open="${esc(p.id)}">${isArcane(p) ? 'Revisar mejora' : isSteel(p) ? 'Ver y comprar' : 'Inspeccionar pieza'}</button>
        </div>
    </article>`;
}
function row(p, { favButton }) {
    const fb = esc(p.fallback || 'assets/placeholders/objeto-magico.svg');
    const props = isSteel(p) ? (p.props || []) : (p.properties || []);
    const chips = props.slice(0, 3).map(x => `<i>${esc(x)}</i>`).join('') + (props.length > 3 ? `<i class="more">+${props.length - 3}</i>` : '');
    return `<div class="row${canPay(p) === false ? ' is-short' : ''}${isArcane(p) ? ' arcane' : ''}" role="listitem">
        <button class="row-open row-cols" type="button" data-open="${esc(p.id)}">
            <span class="row-thumb"><img src="${esc(p.thumb || p.image || p.fallback || '')}" data-fallback="${fb}" alt="" loading="lazy"></span>
            <span class="row-name"><strong>${esc(p.name)}</strong><small>${esc(isSteel(p) ? p.group : p.category)}</small></span>
            <span class="row-stat">${esc(statLine(p))}</span>
            <span class="row-props">${chips || '<i class="none">—</i>'}</span>
            ${priceHtml(p).replace('product-price', 'row-price')}
        </button>
        <span class="row-tools">${cartButton(p)}${compareToggle(p, true)}${favButton(p)}</span>
    </div>`;
}
function sortArrow(keys) {
    const s = document.getElementById('sortSelect')?.value || 'default';
    const i = keys.indexOf(s);
    return i < 0 ? '' : ` <b aria-hidden="true">${s.endsWith('-asc') ? '▲' : '▼'}</b>`;
}
function listHead() {
    const statSort = armorShelf() ? 'ca-desc' : 'damage-desc';
    return `<div class="row-head">
        <div class="row-cols">
            <span></span>
            <button type="button" data-sort-col="name">Nombre${sortArrow(['name-asc'])}</button>
            <button type="button" data-sort-col="${statSort}">${armorShelf() ? 'CA' : weaponsShelf() ? 'Daño' : 'Daño / CA'}${sortArrow([statSort])}</button>
            <span>Propiedades</span>
            <button type="button" class="col-price" data-sort-col="price">Precio${sortArrow(['price-asc', 'price-desc'])}</button>
        </div>
        <span class="row-tools">${window.FavorCompra?.cartEnabled?.() ? 'Carrito · ' : ''}Comparar</span>
    </div>`;
}

/** Pinta la lista entera: cabecera (en Lista), una tanda de piezas y «Ver más». */
function renderList(list, tools) {
    const view = currentView();
    const grid = document.getElementById('productGrid');
    grid?.classList.toggle('is-list', view === 'list');
    if (view === 'list') grid?.setAttribute('role', 'list'); else grid?.removeAttribute('role');
    const sig = JSON.stringify([state.shelf, state.sub, [...state.dmg], [...state.props], [...state.armor], state.attack, state.price, state.afford,
        searchInput?.value || '', document.getElementById('sortSelect')?.value, shop?.favoritesOnly?.(), view]);
    if (sig !== state.sig) { state.sig = sig; state.shown = PAGE[view]; }
    const part = list.slice(0, state.shown);
    const rest = list.length - part.length;
    const more = rest > 0 ? `<div class="more-row"><button type="button" class="show-more" data-more>Ver ${Math.min(PAGE[view], rest)} más <small>· quedan ${rest}</small></button></div>` : '';
    if (view === 'list') return listHead() + part.map(p => row(p, tools)).join('') + more;
    return part.map(p => card(p, tools)).join('') + more;
}

function detail(p, { img, buyBox }) {
    const list = isSteel(p) ? [p.group, ...(p.tags || [])].filter(Boolean) : (Array.isArray(p.properties) ? p.properties : []);
    const props = list.length ? `<div class="detail-properties">${list.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
    const variants = Array.isArray(p.variants) && p.variants.length ? `<div class="detail-variants">${p.variants.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
    const cmp = isSteel(p) ? `<div class="detail-compare">${compareToggle(p)}</div>` : '';
    return `<article class="detail${isSteel(p) ? ' steel-detail' : ''}" data-arcane="${isArcane(p) ? 'true' : 'false'}">
        <div class="detail-media">${img(p)}</div>
        <div class="detail-body">
            <span class="product-category">${esc(p.category)}</span>
            <h2 id="modalTitle">${esc(p.name)}</h2>
            <div class="detail-price">${esc(p.price)}</div>
            ${p.appliesTo ? `<div class="detail-properties"><span>Aplicable a: ${esc(p.appliesTo)}</span></div>` : ''}
            ${props}${variants}
            <div class="detail-description"><p>${esc(p.description).replaceAll('\n', '<br>')}</p></div>
            ${cmp}
            ${buyBox(p)}
        </div>
    </article>`;
}

// ---------------------------------------------------------------- panel de estantes y filtros
const tree = document.getElementById('shelfTree');
const facetBox = document.getElementById('facetBox');
const chipsBox = document.getElementById('activeChips');
const shelfChips = document.getElementById('shelfChips');
const buyerLine = document.getElementById('buyerLine');

function renderTree() {
    if (!tree) return;
    const count = (key, sub = '') => allProducts.filter(p => baseMatch(p) && shelfOf(key).test(p) && (!sub || p.sub === sub)).length;
    tree.innerHTML = `<p class="panel-title">Estantes</p><ul class="shelf-tree">${SHELVES.map(s => {
        const on = state.shelf === s.key && !state.sub;
        const subs = s.key === 'armas' || s.key === 'armaduras' ? subShelves(s.key) : [];
        return `<li><button type="button" class="shelf-btn${on ? ' active' : ''}${state.shelf === s.key ? ' open' : ''}" data-shelf="${s.key}" aria-pressed="${on}">
            <span class="shelf-ico" aria-hidden="true">${s.icon}</span>${esc(s.label)}<span class="n">${count(s.key)}</span></button>
            ${subs.length ? `<ul>${subs.map(x => {
                const sOn = state.shelf === s.key && state.sub === x.sub;
                return `<li><button type="button" class="shelf-sub${sOn ? ' active' : ''}" data-shelf="${s.key}" data-sub="${esc(x.sub)}" aria-pressed="${sOn}">${esc(x.label)}<span class="n">${count(s.key, x.sub)}</span></button></li>`;
            }).join('')}</ul>` : ''}</li>`;
    }).join('')}</ul>`;
    if (shelfChips) {
        shelfChips.innerHTML = SHELVES.map(s => `<button type="button" class="shelf-chip${state.shelf === s.key ? ' active' : ''}" data-shelf="${s.key}" aria-pressed="${state.shelf === s.key}"><span aria-hidden="true">${s.icon}</span> ${esc(s.key === 'todo' ? 'Todo' : s.label)}</button>`).join('');
    }
}

function renderFacets() {
    if (!facetBox) return;
    const pool = allProducts.filter(baseMatch);
    let html = '';
    for (const [key, g] of Object.entries(GROUPS)) {
        if (!g.visible()) continue;
        const ctx = pool.filter(p => matchExcept(p, key));
        let opts = g.options().map(o => ({ ...o, n: ctx.filter(p => g.matchOne(p, o.v)).length, on: g.isOn(o.v) }))
            .filter(o => o.n > 0 || o.on);
        if (!opts.length) continue;
        let extra = '';
        if (g.many && !state.propsAll && opts.length > 9) {
            const hidden = opts.slice(9).filter(o => !o.on);
            opts = opts.slice(0, 9).concat(opts.slice(9).filter(o => o.on));
            if (hidden.length) extra = `<button type="button" class="facet-more" data-props-all>Ver ${hidden.length} más</button>`;
        }
        html += `<fieldset class="facet" data-group="${key}"><legend>${esc(g.label)}</legend><div class="facet-opts">${opts.map(o =>
            `<button type="button" class="facet-opt${o.on ? ' on' : ''}" data-facet="${key}" data-value="${esc(o.v)}" aria-pressed="${o.on}">${esc(o.label)}<span class="n">${o.n}</span></button>`).join('')}${extra}</div></fieldset>`;
    }
    const b = buyer();
    if (b) {
        html += `<fieldset class="facet"><legend>Tu bolsa</legend><button type="button" class="afford${state.afford ? ' on' : ''}" data-afford aria-pressed="${state.afford}">
            <span class="switch" aria-hidden="true"></span><span>Solo lo que <b>${esc(b.name)}</b> puede pagar</span></button></fieldset>`;
    }
    if (!weaponsShelf() && !armorShelf()) {
        html += `<p class="facet-hint">Entra en <button type="button" data-shelf="armas">Armas</button> o <button type="button" data-shelf="armaduras">Armaduras</button> para filtrar por daño, propiedades, Fuerza/Destreza o requisitos.</p>`;
    }
    facetBox.innerHTML = `<p class="panel-title">Filtrar</p>${html}`;
}

/** Fichas de los filtros puestos, cada una con su ×. */
function renderChips() {
    if (!chipsBox) return;
    const chips = [];
    if (state.shelf !== 'todo') {
        const sub = state.sub ? subShelves(state.shelf).find(s => s.sub === state.sub) : null;
        chips.push({ k: 'shelf', label: shelfOf(state.shelf).label + (sub ? ` › ${sub.label}` : '') });
    }
    for (const [key, g] of Object.entries(GROUPS)) {
        if (!g.visible() || !g.active()) continue;
        g.options().filter(o => g.isOn(o.v)).forEach(o => chips.push({ k: key, v: o.v, label: o.label }));
    }
    if (state.afford && buyer()) chips.push({ k: 'afford', label: `Alcanza a ${buyer().name}` });
    chipsBox.innerHTML = chips.map(c => `<button type="button" class="active-chip" data-chip="${c.k}"${c.v !== undefined ? ` data-value="${esc(c.v)}"` : ''} aria-label="Quitar filtro: ${esc(c.label)}">${esc(c.label)} <span aria-hidden="true">×</span></button>`).join('');
    const n = chips.length;
    const badge = document.getElementById('filtersCount');
    if (badge) { badge.textContent = n ? String(n) : ''; badge.hidden = !n; }
}

function renderBuyer() {
    if (!buyerLine) return;
    const F = window.FavorCompra;
    const list = F?.buyers?.() || [];
    if (!F?.user || !list.length) { buyerLine.hidden = true; return; }
    const b = buyer();
    const many = list.some(o => o.playerName !== list[0].playerName);
    buyerLine.hidden = false;
    buyerLine.innerHTML = `<label><span>Comprando como</span><select id="buyerSelect">${b ? '' : '<option value="">— Elige personaje —</option>'}${list.map(o =>
        `<option value="${esc(o.id)}"${b && b.id === o.id ? ' selected' : ''}>${esc(o.name)}${many ? ' · ' + esc(o.playerName) : ''}</option>`).join('')}</select></label>
        ${b ? `<span class="purse">Lleva <b>${esc(F.coins(b.copper))}</b></span>` : '<span class="purse">Elige un personaje para ver qué le alcanza.</span>'}`;
}

function afterRender() {
    syncViewButtons();
    renderTree();
    renderFacets();
    renderChips();
    renderCompare();
    const apply = document.getElementById('sheetApply');
    const n = document.getElementById('resultsCount')?.textContent || '';
    if (apply) apply.textContent = `Ver ${n}`;
}

// ---------------------------------------------------------------- comparar
const tray = document.getElementById('compareTray');
function renderCompare() {
    if (!tray) return;
    state.compare = state.compare.filter(id => allProducts.some(p => p.id === id));
    const items = state.compare.map(id => allProducts.find(p => p.id === id));
    tray.hidden = !items.length;
    document.body.classList.toggle('has-compare', !!items.length);
    if (!items.length) { tray.innerHTML = ''; return; }
    tray.innerHTML = `<span class="tray-title">Comparar <small>${items.length}/${COMPARE_MAX}</small></span>
        <div class="tray-items">${items.map(p => `<span class="tray-item"><img src="${esc(p.thumb || p.image || p.fallback || '')}" alt="">${esc(p.name)}<button type="button" data-compare-remove="${esc(p.id)}" aria-label="Quitar ${esc(p.name)} de la comparación">×</button></span>`).join('')}</div>
        <button type="button" class="tray-go" data-compare-go${items.length < 2 ? ' disabled' : ''}>${items.length < 2 ? 'Elige otra pieza' : 'Comparar ahora'}</button>
        <button type="button" class="tray-clear" data-compare-clear aria-label="Vaciar comparación">Vaciar</button>`;
}
function toggleCompare(id, on) {
    const has = state.compare.includes(id);
    if (on && !has) {
        if (state.compare.length >= COMPARE_MAX) { shop?.showToast(`Puedes comparar hasta ${COMPARE_MAX} piezas. Quita una primero.`); return false; }
        state.compare.push(id);
    }
    if (!on && has) state.compare = state.compare.filter(x => x !== id);
    return true;
}
/** Tabla lado a lado; resalta el mejor valor de cada fila (más daño, más CA, menos precio…). */
function compareHtml() {
    const items = state.compare.map(id => allProducts.find(p => p.id === id)).filter(Boolean);
    const anyWeapon = items.some(p => p.kind === 'arma'), anyArmor = items.some(isArmor);
    const best = (vals, high) => {
        const nums = vals.filter(v => Number.isFinite(v));
        if (nums.length < 2 || new Set(nums).size < 2) return -Infinity;
        return high ? Math.max(...nums) : Math.min(...nums);
    };
    const rows = [];
    const add = (label, cells, nums = null, high = true) => {
        const b = nums ? best(nums, high) : -Infinity;
        rows.push(`<tr><th scope="row">${esc(label)}</th>${cells.map((c, i) => `<td${nums && nums[i] === b ? ' class="best"' : ''}>${c}</td>`).join('')}</tr>`);
    };
    add('Precio', items.map(p => esc(p.price)), items.map(copperOf), false);
    add('Estante', items.map(p => esc(p.group || p.category)));
    if (anyWeapon) {
        add('Daño', items.map(p => p.kind === 'arma' ? esc(statLine(p)) : '—'));
        add('Daño medio', items.map(p => Number.isFinite(p.avg) ? esc(String(p.avg).replace('.', ',')) : '—'), items.map(p => p.avg ?? NaN), true);
        add('Se usa con', items.map(p => esc({ FUE: 'Fuerza', DES: 'Destreza', 'FUE/DES': 'Fuerza o Destreza', MODOS: 'Según el modo' }[p.attack] || '—')));
        add('Propiedades', items.map(p => (p.props || []).length ? p.props.map(x => `<i>${esc(x)}</i>`).join(' ') : '—'));
        add('Alcance', items.map(p => esc(p.alcance || '—')));
    }
    if (anyArmor) {
        // Solo se resalta la CA si todas son del mismo tipo (una armadura no se compara con el +2 de un escudo).
        const kinds = new Set(items.filter(isArmor).map(p => p.kind));
        add('Clase de Armadura', items.map(p => esc(p.ca || '—')), kinds.size === 1 ? items.map(p => isArmor(p) ? (p.caNum ?? NaN) : NaN) : null, true);
        add('Fuerza mínima', items.map(p => isArmor(p) ? esc(p.str ? String(p.str) : 'No') : '—'));
        add('Sigilo', items.map(p => isArmor(p) ? (p.stealth ? 'Desventaja' : 'Normal') : '—'));
    }
    const b = buyer();
    if (b) add(`¿Alcanza a ${b.name}?`, items.map(p => canPay(p, b) ? '<span class="yes">Sí</span>' : '<span class="no">No</span>'));
    return `<section class="compare-sheet">
        <p class="product-category">Mesa de Gaston</p>
        <h2 id="modalTitle">Comparar piezas</h2>
        <div class="compare-scroll"><table class="compare-table">
            <thead><tr><td></td>${items.map(p => `<th scope="col"><img src="${esc(p.image || p.fallback || '')}" data-fallback="${esc(p.fallback || '')}" alt=""><span>${esc(p.name)}</span></th>`).join('')}</tr></thead>
            <tbody>${rows.join('')}</tbody>
            <tfoot><tr><td></td>${items.map(p => `<td><button type="button" class="compare-buy" data-open="${esc(p.id)}">Ver y comprar</button></td>`).join('')}</tr></tfoot>
        </table></div>
        <p class="compare-note">En dorado, el mejor valor de cada fila.</p>
    </section>`;
}
function openCompare() {
    const modal = document.getElementById('productModal'), content = document.getElementById('modalContent');
    if (!modal || !content || state.compare.length < 2) return;
    content.innerHTML = compareHtml();
    content.querySelectorAll('img[data-fallback]').forEach(im => im.addEventListener('error', () => { if (im.dataset.fallback) im.src = im.dataset.fallback; }, { once: true }));
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    modal.querySelector('.modal-close')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- panel en el celular
function openSheet(on) {
    document.body.classList.toggle('sheet-open', on);
    document.getElementById('filtersOpen')?.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) document.getElementById('shelfPanel')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- arranque
shop = FavorTienda.create({
    storageKey: 'ddl:favorites',
    fallback: 'assets/placeholders/objeto-magico.svg',
    searchText,
    price: goldValue,
    count: n => `${n} ${n === 1 ? 'pieza' : 'piezas'}`,
    favoriteText: { on: p => `${p.name} marcado para revisar`, off: p => `${p.name} retirado de favoritos` },
    filter: p => inShelf(p) && affordMatch(p) && Object.values(GROUPS).every(g => !g.visible() || g.match(p)),
    sorters: {
        'damage-desc': (a, b) => (b.avg ?? -1) - (a.avg ?? -1) || String(a.name).localeCompare(String(b.name), 'es'),
        'ca-desc': (a, b) => (b.caNum ?? -99) - (a.caNum ?? -99) || (a.kind === b.kind ? 0 : a.kind === 'armadura' ? -1 : 1),
    },
    isFiltered: () => state.shelf !== 'todo' || state.afford || Object.values(GROUPS).some(g => g.visible() && g.active()),
    onClear: () => {
        Object.assign(state, { shelf: 'todo', sub: '', attack: '', price: '', afford: false, propsAll: false });
        state.dmg.clear(); state.props.clear(); state.armor.clear();
    },
    list: (list, tools) => { allProducts = tools.products; return renderList(list, tools); },
    afterRender,
    card,
    detail,
});
allProducts = shop.products;

function setShelf(key, sub = '') {
    if (state.shelf !== key) { state.dmg.clear(); state.props.clear(); state.armor.clear(); state.attack = ''; state.propsAll = false; }
    state.shelf = key; state.sub = sub;
    shop.render();
}

document.addEventListener('click', e => {
    const t = e.target;
    const shelfBtn = t.closest('[data-shelf]');
    if (shelfBtn) {
        const key = shelfBtn.dataset.shelf, sub = shelfBtn.dataset.sub || '';
        // Pulsar otra vez el subestante elegido vuelve al estante entero.
        if (sub && state.shelf === key && state.sub === sub) setShelf(key, ''); else setShelf(key, sub);
        return;
    }
    const jump = t.closest('[data-jump-shelf]');
    if (jump) { setShelf(jump.dataset.jumpShelf); return; }
    const facet = t.closest('[data-facet]');
    if (facet) { GROUPS[facet.dataset.facet]?.toggle(facet.dataset.value); shop.render(); return; }
    if (t.closest('[data-props-all]')) { state.propsAll = true; renderFacets(); return; }
    if (t.closest('[data-afford]')) { state.afford = !state.afford; shop.render(); return; }
    const chip = t.closest('[data-chip]');
    if (chip) {
        const k = chip.dataset.chip;
        if (k === 'shelf') setShelf('todo');
        else if (k === 'afford') { state.afford = false; shop.render(); }
        else { GROUPS[k]?.toggle(chip.dataset.value); shop.render(); }
        return;
    }
    const addCart = t.closest('[data-add-cart]');
    if (addCart) {
        const p = allProducts.find(x => x.id === addCart.dataset.addCart);
        const err = p ? window.FavorCompra?.addToCart(p, 1) : 'No encontré esa pieza.';
        shop.showToast(err || `${p.name} al carrito`);
        return;
    }
    if (t.closest('[data-more]')) { state.shown += PAGE[currentView()]; shop.render(); return; }
    const view = t.closest('[data-view]');
    if (view) { try { localStorage.setItem(VIEW_KEY, view.dataset.view); } catch (_) {} syncViewButtons(); shop.render(); return; }
    const col = t.closest('[data-sort-col]');
    if (col) {
        const sel = document.getElementById('sortSelect');
        let v = col.dataset.sortCol;
        if (v === 'name') v = 'name-asc';
        if (v === 'price') v = sel?.value === 'price-asc' ? 'price-desc' : 'price-asc';
        if (sel) sel.value = sel.value === v && v !== 'price-asc' && v !== 'price-desc' ? 'default' : v;
        shop.render();
        return;
    }
    const rm = t.closest('[data-compare-remove]');
    if (rm) { toggleCompare(rm.dataset.compareRemove, false); shop.render(); return; }
    if (t.closest('[data-compare-clear]')) { state.compare = []; shop.render(); return; }
    if (t.closest('[data-compare-go]')) { openCompare(); return; }
    if (t.closest('#filtersOpen')) { openSheet(true); return; }
    if (t.closest('[data-sheet-close]')) { openSheet(false); }
});
document.addEventListener('change', e => {
    const cb = e.target.closest('[data-compare]');
    if (cb) {
        if (!toggleCompare(cb.dataset.compare, cb.checked)) cb.checked = false;
        // Mantiene igual la casilla de la ficha y la de la lista.
        document.querySelectorAll(`[data-compare="${CSS.escape(cb.dataset.compare)}"]`).forEach(x => { x.checked = state.compare.includes(cb.dataset.compare); });
        shop.render();
        return;
    }
    if (e.target.id === 'buyerSelect') window.FavorCompra?.choose(e.target.value);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('sheet-open')) openSheet(false); });
// Cambió el personaje (aquí o en una ficha) o se compró algo: el oro cambia.
document.addEventListener('favor:comprador', () => { renderBuyer(); shop.render(); });
document.addEventListener('favor:compra', () => { renderBuyer(); shop.render(); });

function syncViewButtons() {
    const v = currentView();
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v ? 'true' : 'false'));
}
renderBuyer();
shop.render();
})();
