// Caza de Pieles: mostrador (con ../tienda.js y ../compra.js), carteles de caza
// (cada encargo es una misión del Tablón), compra de pieles, muro de trofeos y
// el libro del DM. Los datos llegan en #cazaData y se refrescan con api.php.
(() => {
'use strict';
const T = window.FavorTienda;
if (!T) return;
const esc = T.esc;
const norm = T.norm;
const $ = id => document.getElementById(id);

let cfg = {};
try { cfg = JSON.parse($('cazaData')?.textContent || '{}') || {}; } catch (_) { cfg = {}; }
let estado = cfg.estado || {};
let buyers = window.FavorCompra ? window.FavorCompra.buyers() : [];

const po = n => `${Number(n || 0).toLocaleString('es-CL')} po`;
const coins = c => (window.FavorCompra ? window.FavorCompra.coins(c) : po(Math.round(c / 100)));
function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }

// ------------------------------------------------------------------ Mathius
const murmullos = [
    '«Shhh… no despiertes a Bartolomé. Es el lobo de la tercera percha.»',
    '«¿Oyes eso? Es la señora Pelusa. Dice que hoy vas a comprar algo.»',
    '«Una piel bien curtida dura más que un matrimonio. Y huele mejor.»',
    '«¡Ja! ¡JA! …No, nada. Me acordé de un oso.»',
    '«Rojita, no mires así al cliente. Rojita es celosa, ¿sabes?»',
    '«Trae la piel entera. ENTERA. Los agujeros se los dejo a los sastres.»',
    '«Los cebos no mienten. Los cazadores sí. Sobre todo sobre el tamaño de la presa.»',
    '«Si ves un dragón tortuga, salúdalo de mi parte. Desde lejos. Muy lejos.»',
    '«Yo no hablo solo. Hablo con las pieles. Es muy distinto.»',
    '«La medalla del pastel de carne no se come. Lo digo por experiencia.»',
    '«¿Plumas de búho? Cuéntalas delante de mí. Una por una.»',
    '«El mejor cuchillo es el que no se resbala. El segundo mejor es el que corta.»',
];
let murmullo = 0;
function otroMurmullo() {
    murmullo = (murmullo + 1 + Math.floor(Math.random() * (murmullos.length - 1))) % murmullos.length;
    return murmullos[murmullo];
}
$('heroBocadillo')?.addEventListener('click', e => {
    const b = e.currentTarget;
    b.textContent = otroMurmullo();
    b.classList.remove('nuevo'); void b.offsetWidth; b.classList.add('nuevo');
});
$('mathiusBoton')?.addEventListener('click', () => { const q = $('mathiusFrase'); if (q) q.textContent = otroMurmullo(); });

// ------------------------------------------------------------------ Mostrador
const CAT_ICON = { 'Rastreo y detección': '⌖', 'Trampas y mecanismos': '⚙', 'Cebos y atractivos': '❦', 'Herramientas de desuello': '⚔', 'Medallas': '✪' };
const magico = p => p.inventoryCategory === 'Objeto mágico';
const productos = () => shop.products;
function producto(id) { return productos().find(p => p.id === id) || null; }
/** Carteles que recomiendan este objeto. */
function cartelesQueUsan(id) { return (estado.carteles || []).filter(c => (c.equipo || []).includes(id) && c.estado !== 'oculto'); }

const shop = T.create({
    storageKey: 'cdp:favorites',
    fallback: 'assets/placeholders/rastreo.svg',
    searchText: p => [p.name, p.category, p.lore, p.efecto, p.uso, p.tags || []],
    count: n => `${n} ${n === 1 ? 'objeto' : 'objetos'}`,
    favoriteText: {
        on: p => `Mathius te aparta: ${p.name}`,
        off: p => `${p.name} vuelve a su percha`,
    },
    card: (p, t) => `
        <article class="etiqueta">
            ${magico(p) ? '<span class="etiqueta-magia">Mágico</span>' : ''}
            <div class="etiqueta-media">${t.img(p)}${t.favButton(p)}</div>
            <span class="etiqueta-cat">${esc(CAT_ICON[p.category] || '✦')} ${esc(p.category)}</span>
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.efecto || p.lore || '')}</p>
            ${(p.tags || []).length ? `<div class="etiqueta-tags">${p.tags.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
            <div class="etiqueta-pie">
                <span class="precio">${esc(p.price)}</span>
                <button class="etiqueta-abrir" type="button" data-open="${esc(p.id)}">Examinar</button>
            </div>
        </article>`,
    detail: (p, t) => {
        const reglas = [['Uso', p.uso], ['Efecto', p.efecto], ['Duración', p.duracion], ['Usos', p.usos]].filter(([, v]) => v);
        const usan = cartelesQueUsan(p.id);
        return `
        <article class="detalle">
            <div class="detalle-media">${t.img(p)}</div>
            <div class="detalle-body">
                <span class="etiqueta-cat">${esc(CAT_ICON[p.category] || '✦')} ${esc(p.category)}${magico(p) ? ' · Mágico' : ''}</span>
                <h2 id="modalTitle">${esc(p.name)}</h2>
                <span class="precio">${esc(p.price)}</span>
                ${p.lore ? `<p class="detalle-lore">${esc(p.lore)}</p>` : ''}
                ${reglas.length ? `<div class="detalle-reglas"><dl>${reglas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>` : ''}
                ${p.nota ? `<p class="detalle-nota">${esc(p.nota)}</p>` : ''}
                ${usan.length ? `<p class="detalle-presas">Mathius lo recomienda para: ${usan.map(c => `<button type="button" data-ver-cartel="${esc(c.id)}">${esc(c.nombre)}</button>`).join('')}</p>` : ''}
                ${t.buyBox(p)}
            </div>
        </article>`;
    },
});

// ------------------------------------------------------------------ Carteles
/** Escena del cartel: aros de diana, montañas nevadas, pinos y tierra (como un cartel de temporada de caza). */
function escena() {
    const pinos = [];
    for (let i = 0; i < 11; i++) {
        const x = 6 + i * 28.8 + (i % 2 ? 5 : 0), h = 22 + (i * 7) % 12, y = 236;
        pinos.push(`M${x} ${y - h}l${h * .42} ${h}h${-h * .84}z`);
    }
    return `<svg viewBox="0 0 300 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <g style="fill:none;stroke:var(--crema-c)" stroke-width="9">${[118, 96, 74, 52, 30].map(r => `<circle cx="150" cy="112" r="${r}"/>`).join('')}</g>
        <circle cx="150" cy="112" r="10" style="fill:var(--crema-c)"/>
        <path d="M-5 214 L48 150 L78 178 L122 120 L160 166 L196 132 L238 178 L262 154 L305 196 L305 250 L-5 250Z" style="fill:var(--tinta-c);opacity:.9"/>
        <path d="M122 120 L109 136 L118 133 L124 140 L131 133 L136 138 Z M196 132 L186 144 L194 142 L199 148 L205 142 Z M48 150 L39 161 L46 159 L51 164 Z" style="fill:var(--crema-c)"/>
        <rect x="-5" y="234" width="310" height="20" style="fill:var(--tinta-c)"/>
        <path d="${pinos.join('')}" style="fill:var(--crema-c)"/>
    </svg>`;
}

function estrellas(n) {
    return `<span class="estrellas" aria-label="Peligro ${n} de 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
}

function papel(c) {
    let sello = '';
    if (c.cazado) sello = '<span class="sello sello-cazado">Cobrado</span>';
    else if (c.activa) sello = '<span class="sello sello-caceria">En cacería</span>';
    else if (c.estado === 'cerrado') sello = '<span class="sello sello-cerrado">Temporada cerrada</span>';
    const img = c.imagenUrl ? `<img src="${esc(c.imagenUrl)}" alt="" loading="lazy">` : '';
    return `<div class="papel">
        <div class="papel-arriba"><span class="papel-kicker">Se busca</span><span class="papel-nombre">${esc(c.nombre)}</span></div>
        <div class="papel-escena">${escena()}${img}</div>
        <div class="papel-cinta"><small>Recompensa</small><b>${c.recompensa > 0 ? esc(po(c.recompensa)) : 'A convenir'}</b></div>
        <div class="papel-pie">${estrellas(c.peligro)}<span>${c.vd !== '' ? 'VD ' + esc(c.vd) : esc(c.tipo || '')}</span></div>
        ${sello}
    </div>`;
}

function cartelHtml(c, i = 0, grande = false) {
    const giro = grande ? 0 : ((hash(c.id) % 9) - 4) * 0.55;
    const cls = ['cartel', 'peligro-' + c.peligro];
    if (c.estado === 'oculto') cls.push('cartel-oculto');
    let pie = '';
    if (!grande) {
        if (c.activa) pie = `<p class="cartel-grupo">En cacería: <b>${esc(c.activa.grupo.map(g => g.name).join(', ') || '—')}</b></p>`;
        else if (c.cazas > 0) pie = `<p class="cartel-grupo"><span class="cartel-veces">Cobrado ${c.cazas} ${c.cazas === 1 ? 'vez' : 'veces'}</span></p>`;
    }
    return `<article class="${cls.join(' ')}" style="--giro:${giro.toFixed(2)}deg;--retraso:${Math.min(i, 20) * 0.04}s">
        <span class="clavo" aria-hidden="true"></span>
        ${c.urgente && !c.cazado ? '<span class="cartel-urgente">¡Urgente!</span>' : ''}
        ${c.estado === 'oculto' ? '<span class="cartel-etiqueta-dm">Oculto</span>' : ''}
        ${grande ? `<div class="cartel-boton">${papel(c)}</div>` : `<button class="cartel-boton" type="button" data-ver-cartel="${esc(c.id)}" aria-label="Ver el cartel: ${esc(c.nombre)}">${papel(c)}</button>`}
        ${pie}
    </article>`;
}

let vista = 'todos';
function cartelesFiltrados() {
    const peligro = Number($('filtroPeligro')?.value || 0);
    const orden = $('ordenCarteles')?.value || 'peligro';
    const list = (estado.carteles || []).filter(c => {
        if (peligro && c.peligro !== peligro) return false;
        if (vista === 'libres') return c.estado === 'abierto' && !c.activa && !c.cazado;
        if (vista === 'caceria') return !!c.activa;
        if (vista === 'cazados') return c.cazas > 0;
        return true;
    });
    const by = {
        peligro: (a, b) => a.peligro - b.peligro || a.recompensa - b.recompensa,
        'peligro-desc': (a, b) => b.peligro - a.peligro || b.recompensa - a.recompensa,
        'recompensa-desc': (a, b) => b.recompensa - a.recompensa,
        nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es'),
    }[orden];
    list.sort((a, b) => (b.urgente && !b.cazado) - (a.urgente && !a.cazado) || (a.estado === 'oculto') - (b.estado === 'oculto') || by(a, b));
    return list;
}
function renderCarteles() {
    const muro = $('muroCarteles');
    if (!muro) return;
    const list = cartelesFiltrados();
    muro.innerHTML = list.map((c, i) => cartelHtml(c, i)).join('');
    $('muroVacio').hidden = list.length > 0;
}
document.querySelectorAll('.carteles-filtros [data-vista]').forEach(b => b.addEventListener('click', () => {
    vista = b.dataset.vista;
    document.querySelectorAll('.carteles-filtros [data-vista]').forEach(x => x.classList.toggle('active', x === b));
    renderCarteles();
}));
$('filtroPeligro')?.addEventListener('change', renderCarteles);
$('ordenCarteles')?.addEventListener('change', renderCarteles);

// ------------------------------------------------------------------ Cartel abierto
const cartelModal = $('cartelModal');
let cartelAbierto = '';
let focoPrevio = null;
const misIds = () => new Set(buyers.map(b => b.id));

function opcionesPersonajes(excluir = new Set()) {
    const list = buyers.filter(b => !excluir.has(b.id));
    const varios = new Set(list.map(b => b.playerName)).size > 1;
    const elegido = window.FavorCompra?.chosen?.() || '';
    return list.map(b => `<option value="${esc(b.id)}"${b.id === elegido ? ' selected' : ''}>${esc(b.name)}${varios ? ' · ' + esc(b.playerName) : ''}</option>`).join('');
}

function bloqueCaceria(c) {
    const login = `<a href="${esc(cfg.login || '#')}">Inicia sesión</a>`;
    if (c.activa) {
        const a = c.activa;
        const mios = misIds();
        const grupo = a.grupo.map(g => `<li>${g.portrait ? `<img src="${esc(g.portrait)}" alt="">` : `<span class="inicial">${esc((g.name || '?').charAt(0))}</span>`}${esc(g.name)}${g.player ? ` <small>· ${esc(g.player)}</small>` : ''}${mios.has(g.id) ? ` <button type="button" data-salir="${esc(g.id)}" data-mision="${a.mision}" title="Dejar la cacería">dejar</button>` : ''}</li>`).join('');
        const libres = opcionesPersonajes(new Set(a.grupo.map(g => g.id)));
        let unirse = '';
        if (!cfg.user) unirse = `<p class="aviso">${login} para unirte con tu personaje.</p>`;
        else if (libres) unirse = `<div class="fila"><select data-unirse-char aria-label="Personaje que se une">${libres}</select><button type="button" class="boton-mini" data-unirse="${a.mision}">Unirme a la cacería</button></div>`;
        let dm = '';
        if (cfg.admin) {
            dm = `<div class="dm-caja"><h4>DM · terminar el encargo</h4>
                <div class="fila"><label class="campo" style="flex:0 0 150px"><span>Recompensa (po)</span><input type="number" min="0" step="1" data-dm-recompensa value="${esc(String(c.recompensa || ''))}"></label>
                <label class="campo" style="flex:1 1 220px"><span>Nota (va a la misión)</span><input type="text" maxlength="500" data-dm-nota placeholder="Ej.: piel entera, calidad buena"></label></div>
                <div class="fila"><button type="button" class="boton-mini verde" data-terminar="Completada" data-mision="${a.mision}">Cumplido: pagar a repartir</button>
                <button type="button" class="boton-mini" data-terminar="Fallida" data-mision="${a.mision}">Fallido</button>
                <button type="button" class="boton-mini rojo" data-terminar="Cancelada" data-mision="${a.mision}">Anular</button></div>
                <p class="aviso">La recompensa se reparte a partes iguales entre el grupo, una sola vez (igual que en el Tablón).</p></div>`;
        }
        return `<div class="caceria"><h3>En cacería desde el ${esc(a.fecha)}</h3>
            <ul class="grupo">${grupo || '<li>Sin cazadores</li>'}</ul>
            ${unirse}
            <p class="aviso"><a href="${esc(cfg.tablon || '#')}">Ver la misión en el Tablón</a> · cuando el DM la dé por cumplida, la recompensa llega a la Banca de cada cazador.</p>
            ${dm}<p class="aviso" data-msg aria-live="polite"></p></div>`;
    }
    if (c.cazado) return `<div class="caceria"><h3>Presa cobrada</h3><p>Esta presa era única y ya fue cazada${c.ultimas[0] ? ` por <b>${esc(c.ultimas[0].grupo.map(g => g.name).join(', '))}</b> el ${esc(c.ultimas[0].fecha)}` : ''}. Mathius ya no busca otra.</p></div>`;
    if (c.estado !== 'abierto') return `<div class="caceria"><h3>Temporada cerrada</h3><p>Mathius no acepta cazadores para este cartel por ahora.</p></div>`;
    if (!cfg.user) return `<div class="caceria"><h3>Aceptar el encargo</h3><p>${login} para aceptarlo con tu personaje.</p></div>`;
    if (!buyers.length) return '<div class="caceria"><h3>Aceptar el encargo</h3><p>No tienes personajes activos en la Banca.</p></div>';
    return `<div class="caceria"><h3>Aceptar el encargo</h3>
        <p>La cacería quedará clavada en el Tablón de misiones con tu personaje. Otros jugadores pueden unirse después.</p>
        <div class="fila"><select data-aceptar-char aria-label="Personaje que acepta">${opcionesPersonajes()}</select>
        <button type="button" class="button primary" data-aceptar="${esc(c.id)}" data-confirmar="¿Seguro? Pulsa otra vez para aceptar">Aceptar el encargo</button></div>
        <p class="aviso" data-msg aria-live="polite"></p></div>`;
}

function equipoHtml(c) {
    const items = (c.equipo || []).map(producto).filter(Boolean);
    if (!items.length) return '';
    const carrito = window.FavorCompra?.cartEnabled?.();
    return `<div class="cartel-bloque"><h3>Equipo que recomienda Mathius</h3><div class="equipo">${items.map(p => `
        <div class="equipo-item"><img src="${esc(p.image || p.fallback || '')}" alt="" loading="lazy">
            <div><b title="${esc(p.name)}">${esc(p.name)}</b><small>${esc(p.price)}</small></div>
            <button type="button" data-ver-producto="${esc(p.id)}" title="Ver ${esc(p.name)}">Ver</button>
            ${carrito ? `<button type="button" data-al-carrito="${esc(p.id)}" title="Añadir al carrito">🛒</button>` : ''}
        </div>`).join('')}</div></div>`;
}

function historialHtml(c) {
    const filas = (cfg.admin ? (c.historial || []) : c.ultimas || []).map(h => `<li><b>${esc(h.fecha)}</b> · ${esc(h.grupo.map(g => g.name).join(', ') || 'sin grupo')}${cfg.admin ? ` · ${esc(h.estado)}${h.nota ? ' · ' + esc(h.nota) : ''} · misión #${h.mision}` : ''}</li>`);
    if (!filas.length) return '';
    return `<div class="cartel-bloque"><h3>${cfg.admin ? 'Historial de encargos' : 'Cazado antes por'}</h3><ul class="historial">${filas.join('')}</ul></div>`;
}

function abrirCartel(id, empujarHash = true) {
    const c = (estado.carteles || []).find(x => x.id === id);
    if (!c || !cartelModal) return;
    if (!cartelModal.classList.contains('open')) focoPrevio = document.activeElement;
    cartelAbierto = id;
    const piel = c.piel > 0 ? `<div><span>Paga por la pieza suelta</span><strong>${esc(po(c.piel))}</strong><small>en calidad normal</small></div>` : '';
    $('cartelContenido').innerHTML = `
        <div class="cartel-grande">
            <div>${cartelHtml(c, 0, true)}</div>
            <div class="cartel-info">
                <h2 id="cartelTitulo">${esc(c.nombre)}</h2>
                <p class="cartel-sub">${[c.tipo, c.vd !== '' ? 'VD ' + c.vd : '', c.peligroNombre].filter(Boolean).map(esc).join(' · ')}</p>
                <div class="cartel-paga">
                    <div><span>Recompensa del encargo</span><strong>${c.recompensa > 0 ? esc(po(c.recompensa)) : 'A convenir'}</strong><small>a repartir entre el grupo</small></div>
                    ${piel}
                </div>
                ${c.pide ? `<div class="cartel-bloque"><h3>Lo que pide</h3><p>${esc(c.pide)}</p></div>` : ''}
                ${c.zona ? `<div class="cartel-bloque"><h3>Dónde buscar</h3><p>${esc(c.zona)}</p></div>` : ''}
                ${c.texto ? `<div class="cartel-bloque"><p class="cartel-murmullo">${esc(c.texto)}</p></div>` : ''}
                ${c.consejo ? `<div class="cartel-bloque"><h3>Consejo del curtidor</h3><p>${esc(c.consejo)}</p></div>` : ''}
                ${cfg.admin && c.secreto ? `<div class="cartel-bloque cartel-secreto"><h3>Notas del DM (solo tú)</h3><p>${esc(c.secreto)}</p></div>` : ''}
                ${equipoHtml(c)}
                ${bloqueCaceria(c)}
                ${historialHtml(c)}
                ${cfg.admin ? `<div class="fila"><button type="button" class="boton-mini" data-editar-cartel="${esc(c.id)}">Editar cartel</button></div>` : ''}
            </div>
        </div>`;
    cartelModal.classList.add('open');
    cartelModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    if (empujarHash) history.replaceState(null, '', '#cartel-' + id);
    cartelModal.querySelector('.modal-close')?.focus({ preventScroll: true });
}
function cerrarCartel() {
    if (!cartelModal?.classList.contains('open')) return;
    cartelModal.classList.remove('open');
    cartelModal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.open')) document.body.classList.remove('modal-open');
    cartelAbierto = '';
    if (location.hash.startsWith('#cartel-')) history.replaceState(null, '', location.pathname + location.search + '#carteles');
    if (focoPrevio instanceof HTMLElement) focoPrevio.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ API
async function api(action, body = {}) {
    let j;
    try {
        const r = await fetch(cfg.api, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf || '' }, body: JSON.stringify({ action, ...body }) });
        j = await r.json();
    } catch (_) { j = { ok: false, error: 'No pude conectar. Revisa tu conexión e inténtalo otra vez.' }; }
    if (!j || !j.ok) throw new Error(j?.error || 'Mathius no entendió el pedido.');
    aplicar(j);
    return j;
}
function aplicar(j) {
    if (Array.isArray(j.carteles)) {
        estado = { ...estado, carteles: j.carteles, trofeos: j.trofeos || [], misPieles: j.misPieles || [], admin: j.admin || estado.admin };
    }
    if (Array.isArray(j.buyers)) buyers = j.buyers;
    renderTodo();
}
function aviso(scope, texto, tipo = '') {
    const p = scope?.querySelector('[data-msg]') || scope?.querySelector('.aviso:last-child');
    if (p) { p.textContent = texto; p.className = 'aviso ' + tipo; }
    else shop.showToast(texto);
}
/** Botones que piden un segundo clic para confirmar (sin ventanas del navegador). */
function confirmado(btn) {
    if (!btn.dataset.confirmar || btn.dataset.armado === '1') return true;
    btn.dataset.armado = '1';
    btn.dataset.textoOriginal = btn.textContent;
    btn.textContent = btn.dataset.confirmar;
    setTimeout(() => { if (btn.isConnected && btn.dataset.armado === '1') { btn.dataset.armado = ''; btn.textContent = btn.dataset.textoOriginal; } }, 4000);
    return false;
}
async function accion(btn, fn) {
    if (!confirmado(btn)) return;
    const scope = btn.closest('.caceria, .pieza-dm, .mesa, .editor, .libro-panel') || document;
    btn.disabled = true;
    try {
        const j = await fn();
        shop.showToast(j.message || 'Hecho.');
        if (cartelAbierto) abrirCartel(cartelAbierto, false);
    } catch (e) {
        aviso(scope, e.message, 'error');
        btn.disabled = false;
        btn.dataset.armado = '';
        if (btn.dataset.textoOriginal) btn.textContent = btn.dataset.textoOriginal;
    }
}

// ------------------------------------------------------------------ Pieles
const CALIDADES = estado.calidades || {};
function tarifa() {
    const tabla = $('tarifaTabla');
    if (!tabla) return;
    const cal = estado.calidades || CALIDADES;
    const notas = Object.values(cal).filter(c => c.mult !== 1).map(c => `${c.nombre} ×${String(c.mult).replace('.', ',')}`);
    const nota = $('tarifaCalidades');
    if (nota) nota.textContent = `Calidad: ${notas.join(' · ')}. Curtida: +${Math.round(((estado.curtida || 1.25) - 1) * 100)} %.`;
    const list = (estado.carteles || []).filter(c => c.piel > 0 && c.estado !== 'oculto').sort((a, b) => a.piel - b.piel);
    tabla.innerHTML = list.map(c => `
        <div class="tarifa-fila">
            ${c.miniUrl ? `<img src="${esc(c.miniUrl)}" alt="" loading="lazy">` : '<span></span>'}
            <div><b>${esc(c.nombre)}</b><small>${esc(c.pide || '')}</small></div>
            <div class="tarifa-precio"><strong>${esc(po(c.piel))}</strong><small>buena ${esc(po(Math.round(c.piel * 1.25)))}</small></div>
        </div>`).join('') || '<p class="vacio">Mathius todavía no puso precios.</p>';
}

let piezas = [];
function formPieles() {
    const box = $('formPieles');
    if (!box) return;
    if (!cfg.user) { box.innerHTML = `<p><a href="${esc(cfg.login || '#')}">Inicia sesión</a> para llevarle una pieza a Mathius.</p>`; return; }
    if (!buyers.length) { box.innerHTML = '<p>No tienes personajes activos en la Banca.</p>'; return; }
    if (box.dataset.listo) return;
    box.dataset.listo = '1';
    const presas = (estado.carteles || []).filter(c => c.estado !== 'oculto' && c.piel > 0);
    const cal = estado.calidades || CALIDADES;
    box.innerHTML = `
        <label class="campo"><span>Personaje</span><select data-p-char>${buyers.length > 1 ? '<option value="">— Elige personaje —</option>' : ''}${opcionesPersonajes()}</select></label>
        <label class="campo"><span>Pieza de su Inventario</span><select data-p-item disabled><option value="">Elige primero el personaje</option></select></label>
        <label class="campo"><span>¿De qué presa es?</span><select data-p-presa><option value="">Otra / no sé</option>${presas.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></label>
        <label class="campo"><span>Calidad</span><select data-p-calidad>${Object.entries(cal).map(([k, c]) => `<option value="${esc(k)}"${k === 'normal' ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-p-curtida> Está curtida (con el Kit de curtiduría)</label>
        <label class="check"><input type="checkbox" data-p-preservada> Está preservada (Kit de preservación)</label>
        <label class="campo"><span>Nota para Mathius (opcional)</span><textarea maxlength="300" data-p-nota placeholder="Ej.: la cazamos en el Bosque de Ardeep"></textarea></label>
        <p class="estimado" data-p-estimado hidden></p>
        <button type="button" class="button primary" data-p-enviar disabled>Llevársela a Mathius</button>
        <p class="aviso" data-msg aria-live="polite"></p>`;
    const sel = box.querySelector('[data-p-char]');
    if (sel.value) cargarPiezas(sel.value);
}
async function cargarPiezas(charId) {
    const box = $('formPieles');
    const item = box.querySelector('[data-p-item]');
    item.disabled = true;
    item.innerHTML = '<option value="">Buscando en su mochila…</option>';
    if (!charId) { item.innerHTML = '<option value="">Elige primero el personaje</option>'; return; }
    let j;
    try {
        const r = await fetch(`${cfg.api}?action=piezas&character=${encodeURIComponent(charId)}`, { credentials: 'same-origin' });
        j = await r.json();
    } catch (_) { j = { ok: false, error: 'No pude leer su Inventario.' }; }
    if (!j.ok) { item.innerHTML = `<option value="">${esc(j.error || 'No pude leer su Inventario.')}</option>`; return; }
    piezas = j.items || [];
    if (!piezas.length) { item.innerHTML = '<option value="">Su Inventario está vacío</option>'; return; }
    const op = p => `<option value="${p.id}"${p.equipped || p.pending ? ' disabled' : ''}>${esc(p.name)}${p.qty > 1 ? ' ×' + p.qty : ''}${p.equipped ? ' (equipada)' : ''}${p.pending ? ' (ya en tasación)' : ''}</option>`;
    const pieles = piezas.filter(p => p.pelt), otras = piezas.filter(p => !p.pelt);
    item.innerHTML = '<option value="">— Elige la pieza —</option>'
        + (pieles.length ? `<optgroup label="Pieles y trofeos">${pieles.map(op).join('')}</optgroup>` : '')
        + (otras.length ? `<optgroup label="Otras cosas">${otras.map(op).join('')}</optgroup>` : '');
    item.disabled = false;
    estimar();
}
function estimar() {
    const box = $('formPieles');
    if (!box?.querySelector('[data-p-item]')) return;
    const itemId = Number(box.querySelector('[data-p-item]').value || 0);
    const presaSel = box.querySelector('[data-p-presa]');
    const c = (estado.carteles || []).find(x => x.id === presaSel.value);
    const cal = (estado.calidades || {})[box.querySelector('[data-p-calidad]').value] || { mult: 1 };
    const curt = box.querySelector('[data-p-curtida]').checked ? (estado.curtida || 1.25) : 1;
    const out = box.querySelector('[data-p-estimado]');
    if (c && c.piel > 0) {
        out.hidden = false;
        out.textContent = `Mathius suele pagar unas ${coins(Math.round(c.piel * 100 * cal.mult * curt))} por algo así. El precio final lo pone el DM.`;
    } else {
        out.hidden = !itemId;
        out.textContent = 'Mathius la mirará y el DM pondrá el precio.';
    }
    box.querySelector('[data-p-enviar]').disabled = !itemId;
}
/** Si el nombre de la pieza menciona una presa («Piel de lobo»), la elige sola. */
function adivinarPresa(nombre) {
    const n = norm(nombre);
    const c = (estado.carteles || []).filter(x => x.piel > 0).sort((a, b) => b.nombre.length - a.nombre.length).find(x => n.includes(norm(x.nombre)) || n.includes(norm(x.nombre.split(' ')[0])));
    return c ? c.id : '';
}
document.addEventListener('change', e => {
    const box = $('formPieles');
    if (!box || !box.contains(e.target)) return;
    if (e.target.matches('[data-p-char]')) { window.FavorCompra?.choose?.(e.target.value); cargarPiezas(e.target.value); return; }
    if (e.target.matches('[data-p-item]')) {
        const p = piezas.find(x => String(x.id) === e.target.value);
        const presa = p ? adivinarPresa(p.name) : '';
        if (presa) box.querySelector('[data-p-presa]').value = presa;
    }
    estimar();
});

function misPieles() {
    const ul = $('misPieles');
    if (!ul) return;
    const titulo = document.querySelector('.mis-piezas-titulo');
    const list = estado.misPieles || [];
    if (titulo) titulo.hidden = !cfg.user;
    if (!cfg.user) { ul.innerHTML = ''; return; }
    const txt = { pendiente: 'Mathius la está mirando', pagada: 'Pagada', rechazada: 'No la quiso', retirada: 'Retirada', anulada: 'Venta deshecha' };
    ul.innerHTML = list.map(o => `<li><b>${esc(o.item)}</b> · ${esc(o.characterName)}<span class="insignia ${esc(o.estado)}">${esc(txt[o.estado] || o.estado)}</span>
        <br><small>${esc(o.at)} · ${esc(o.calidad)}${o.curtida ? ', curtida' : ''}${o.preservada ? ', preservada' : ''}${o.precio ? ' · ' + esc(o.precio) : ''}${o.notaDM ? ' · «' + esc(o.notaDM) + '»' : ''}</small>
        ${o.estado === 'pendiente' ? ` <button type="button" class="boton-mini" data-retirar="${esc(o.id)}">Retirarla</button>` : ''}</li>`).join('') || '<li class="vacio">Todavía no le llevaste nada.</li>';
}

// ------------------------------------------------------------------ Trofeos
function trofeos() {
    const box = $('trofeosLista');
    if (!box) return;
    const list = estado.trofeos || [];
    box.innerHTML = list.map((t, i) => `
        <article class="trofeo"><span class="trofeo-pos">${i + 1}</span>
            ${t.portrait ? `<img class="trofeo-retrato" src="${esc(t.portrait)}" alt="">` : `<span class="trofeo-retrato">${esc((t.name || '?').charAt(0))}</span>`}
            <div><h3>${esc(t.name)}</h3>${t.player ? `<small>${esc(t.player)}</small>` : ''}
                <div class="trofeo-cifras"><span>${t.cazas} ${t.cazas === 1 ? 'caza' : 'cazas'}</span><span>${t.puntos} ★</span>${t.pieles ? `<span>${t.pieles} ${t.pieles === 1 ? 'pieza' : 'piezas'}</span>` : ''}</div></div>
            ${t.presas.length ? `<p class="trofeo-presas">${t.presas.map(esc).join(' · ')}</p>` : ''}
        </article>`).join('') || '<p class="trofeos-vacio">«La pared está vacía… ¡vacía! Tráeme algo y te cuelgo aquí.» — Mathius</p>';
}

// ------------------------------------------------------------------ Libro del DM
function libro() {
    const adm = estado.admin;
    if (!cfg.admin || !adm) return;
    const pend = adm.pendientes || [];
    $('dmPendientesN').textContent = String(pend.length);
    const badge = $('dmBadge');
    if (badge) { badge.textContent = String(pend.length); badge.hidden = !pend.length; }
    $('dmPendientes').innerHTML = pend.map(o => `
        <div class="pieza-dm" data-pieza="${esc(o.id)}">
            <p><b>${esc(o.item)}</b> · ${esc(o.characterName)} <small>(${esc(o.playerName)})</small></p>
            <p>${esc(o.cartelNombre || 'Presa sin indicar')} · ${esc(o.calidad)}${o.curtida ? ', curtida' : ''}${o.preservada ? ', preservada' : ''} · ${esc(o.at)}</p>
            ${o.nota ? `<p>«${esc(o.nota)}»</p>` : ''}
            ${o.descripcion ? `<details><summary>Descripción en su Inventario</summary>${esc(o.descripcion)}</details>` : ''}
            <div class="fila"><label class="campo"><span>Precio (po)</span><input type="text" inputmode="decimal" data-dm-precio value="${o.sugerido ? esc(String(o.sugerido / 100).replace('.', ',')) : ''}" placeholder="0"></label>
            <label class="campo" style="flex:1 1 160px"><span>Nota</span><input type="text" maxlength="300" data-dm-nota></label></div>
            <div class="fila"><button type="button" class="boton-mini verde" data-pagar="${esc(o.id)}">Pagar y quitar del Inventario</button><button type="button" class="boton-mini rojo" data-rechazar="${esc(o.id)}">No la compra</button></div>
            ${o.sugeridoTexto ? `<p class="aviso">Sugerido por la tarifa: ${esc(o.sugeridoTexto)}</p>` : '<p class="aviso" data-msg></p>'}
        </div>`).join('') || '<p class="vacio">No hay nada en la mesa de Mathius.</p>';
    const activas = (estado.carteles || []).filter(c => c.activa);
    $('dmCacerias').innerHTML = activas.map(c => `<div class="pieza-dm"><p><b>${esc(c.nombre)}</b> · misión #${c.activa.mision} · desde el ${esc(c.activa.fecha)}</p><p>${esc(c.activa.grupo.map(g => g.name).join(', ') || 'sin grupo')}</p><div class="fila"><button type="button" class="boton-mini" data-ver-cartel="${esc(c.id)}">Abrir cartel</button></div></div>`).join('') || '<p class="vacio">Nadie está cazando ahora.</p>';
    const txt = { pagada: 'Pagada', rechazada: 'Rechazada', retirada: 'Retirada', anulada: 'Deshecha' };
    $('dmResueltas').innerHTML = (adm.resueltas || []).map(o => `<div class="pieza-dm"><p><b>${esc(o.item)}</b> · ${esc(o.characterName)}<span class="insignia ${esc(o.estado)}">${esc(txt[o.estado] || o.estado)}</span></p><p>${esc(o.cerrado || o.at)}${o.precio ? ' · ' + esc(o.precio) : ''}${o.notaDM ? ' · «' + esc(o.notaDM) + '»' : ''}</p>${o.estado === 'pagada' ? `<div class="fila"><button type="button" class="boton-mini" data-deshacer="${esc(o.id)}" data-confirmar="¿Seguro? Pulsa otra vez">Deshacer (devuelve la pieza y quita el oro)</button></div><p class="aviso" data-msg></p>` : ''}</div>`).join('') || '<p class="vacio">Sin ventas todavía.</p>';
    $('dmRegistro').innerHTML = (adm.registro || []).map(r => `<li>${esc(r.texto)} <small>· ${esc(r.por)} · ${esc(new Date(r.at).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }))}</small></li>`).join('') || '<li class="vacio">Vacío.</li>';
}

// ------------------------------------------------------------------ Editor de carteles (DM)
const editorModal = $('editorModal');
function imagenesConocidas() {
    const m = new Map();
    (estado.carteles || []).forEach(c => { if (c.imagen && c.imagenUrl) m.set(c.imagen, { url: c.imagenUrl, nombre: c.nombre }); });
    return m;
}
function abrirEditor(id) {
    if (!editorModal) return;
    const c = (estado.carteles || []).find(x => x.id === id) || { id: '', nombre: '', imagen: '', tipo: 'Bestia', vd: '', peligro: 1, recompensa: 0, piel: 0, pide: '', zona: '', texto: '', consejo: '', secreto: '', equipo: [], estado: 'abierto', unico: false, urgente: false };
    const imgs = imagenesConocidas();
    const estados = estado.admin?.estados || { abierto: 'Abierto', cerrado: 'Temporada cerrada', oculto: 'Oculto' };
    const grupos = {};
    productos().forEach(p => { (grupos[p.category] ||= []).push(p); });
    $('editorContenido').innerHTML = `
        <form class="editor" data-editor="${esc(c.id)}">
            <h2 id="editorTitulo">${c.id ? 'Editar cartel' : 'Nuevo cartel'}</h2>
            <div class="editor-vista" data-vista-previa></div>
            <div class="editor-campos">
                <label class="campo"><span>Nombre de la presa</span><input name="nombre" maxlength="80" required value="${esc(c.nombre)}"></label>
                <label class="campo"><span>Tipo</span><input name="tipo" maxlength="40" value="${esc(c.tipo)}" placeholder="Bestia, Dragón…"></label>
                <label class="campo"><span>Imagen</span><select name="imagen">${[...imgs].map(([k, v]) => `<option value="${esc(k)}"${k === c.imagen ? ' selected' : ''}>${esc(v.nombre)}</option>`).join('')}${c.imagen && !imgs.has(c.imagen) ? `<option value="${esc(c.imagen)}" selected>Actual</option>` : ''}</select></label>
                <label class="campo"><span>…o subir otra (PNG sin fondo queda mejor)</span><input type="file" accept="image/png,image/webp,image/jpeg" data-subir-imagen></label>
                <label class="campo"><span>VD (0, 1/8, 1/4, 1/2, 1–30)</span><input name="vd" maxlength="4" value="${esc(c.vd)}"></label>
                <label class="campo"><span>Peligro</span><select name="peligro">${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n === c.peligro ? ' selected' : ''}>${'★'.repeat(n)} ${esc((estado.peligros || {})[n] || '')}</option>`).join('')}</select></label>
                <label class="campo"><span>Recompensa del encargo (po)</span><input name="recompensa" type="number" min="0" step="1" value="${esc(String(c.recompensa))}"></label>
                <label class="campo"><span>Paga por la pieza suelta (po)</span><input name="piel" type="number" min="0" step="1" value="${esc(String(c.piel))}"></label>
                <label class="campo ancho"><span>Lo que pide</span><input name="pide" maxlength="300" value="${esc(c.pide)}"></label>
                <label class="campo ancho"><span>Dónde buscar</span><input name="zona" maxlength="200" value="${esc(c.zona)}"></label>
                <label class="campo ancho"><span>Lo que murmura Mathius</span><textarea name="texto" maxlength="600">${esc(c.texto)}</textarea></label>
                <label class="campo ancho"><span>Consejo del curtidor</span><textarea name="consejo" maxlength="400">${esc(c.consejo)}</textarea></label>
                <label class="campo ancho"><span>Notas del DM (solo las ves tú)</span><textarea name="secreto" maxlength="1200">${esc(c.secreto || '')}</textarea></label>
                <div class="campo ancho"><span>Equipo recomendado (hasta 6)</span><div class="editor-equipo">${Object.entries(grupos).map(([g, ps]) => ps.map(p => `<label><input type="checkbox" name="equipo" value="${esc(p.id)}"${(c.equipo || []).includes(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`).join('')).join('')}</div></div>
                <label class="campo"><span>Estado</span><select name="estado">${Object.entries(estados).map(([k, v]) => `<option value="${esc(k)}"${k === c.estado ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
                <div class="campo"><span>Opciones</span>
                    <label class="check"><input type="checkbox" name="unico"${c.unico ? ' checked' : ''}> Presa única (al cazarla queda «Cobrado»)</label>
                    <label class="check"><input type="checkbox" name="urgente"${c.urgente ? ' checked' : ''}> Urgente (va primero, con cinta roja)</label></div>
            </div>
            <div class="editor-botones"><p class="aviso" data-msg aria-live="polite"></p><button type="button" class="boton-mini" data-close-editor>Cancelar</button><button type="submit" class="button primary">Guardar cartel</button></div>
        </form>`;
    previa();
    editorModal.classList.add('open');
    editorModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    editorModal.querySelector('input[name="nombre"]')?.focus();
}
function datosEditor(form) {
    const f = new FormData(form);
    return {
        id: form.dataset.editor || '',
        nombre: f.get('nombre') || '', tipo: f.get('tipo') || '', imagen: f.get('imagen') || '', vd: f.get('vd') || '',
        peligro: Number(f.get('peligro') || 1), recompensa: Number(f.get('recompensa') || 0), piel: Number(f.get('piel') || 0),
        pide: f.get('pide') || '', zona: f.get('zona') || '', texto: f.get('texto') || '', consejo: f.get('consejo') || '', secreto: f.get('secreto') || '',
        equipo: f.getAll('equipo').slice(0, 6), estado: f.get('estado') || 'abierto', unico: f.get('unico') === 'on', urgente: f.get('urgente') === 'on',
    };
}
const subidas = new Map();
function previa() {
    const form = editorModal?.querySelector('form[data-editor]');
    if (!form) return;
    const d = datosEditor(form);
    const url = subidas.get(d.imagen) || imagenesConocidas().get(d.imagen)?.url || '';
    form.querySelector('[data-vista-previa]').innerHTML = cartelHtml({ ...d, nombre: d.nombre || 'Nombre', imagenUrl: url, cazado: false, activa: null, cazas: 0 }, 0, true);
}
function cerrarEditor() {
    if (!editorModal?.classList.contains('open')) return;
    editorModal.classList.remove('open');
    editorModal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.open')) document.body.classList.remove('modal-open');
}
editorModal?.addEventListener('input', previa);
editorModal?.addEventListener('change', async e => {
    if (!e.target.matches('[data-subir-imagen]') || !e.target.files?.[0]) return;
    const form = e.target.closest('form');
    const fd = new FormData();
    fd.append('action', 'imagen');
    fd.append('nombre', form.querySelector('[name="nombre"]').value || 'presa');
    fd.append('imagen', e.target.files[0]);
    aviso(form, 'Subiendo imagen…');
    let j;
    try {
        const r = await fetch(cfg.api, { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': cfg.csrf || '' }, body: fd });
        j = await r.json();
    } catch (_) { j = { ok: false, error: 'No pude subir la imagen.' }; }
    if (!j.ok) { aviso(form, j.error || 'No pude subir la imagen.', 'error'); return; }
    subidas.set(j.imagen, j.url);
    const sel = form.querySelector('[name="imagen"]');
    sel.insertAdjacentHTML('beforeend', `<option value="${esc(j.imagen)}">Nueva imagen</option>`);
    sel.value = j.imagen;
    aviso(form, j.message, 'ok');
    previa();
});
editorModal?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target;
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
        const j = await api('guardar_cartel', { cartel: datosEditor(form) });
        shop.showToast(j.message);
        cerrarEditor();
        if (j.cartel) abrirCartel(j.cartel);
    } catch (err) {
        aviso(form, err.message, 'error');
        btn.disabled = false;
    }
});

// ------------------------------------------------------------------ Clics
document.addEventListener('click', e => {
    const t = e.target;
    const ver = t.closest('[data-ver-cartel]');
    if (ver) { e.preventDefault(); shop.closeModal(); abrirCartel(ver.dataset.verCartel); return; }
    if (t.closest('[data-close-cartel]')) { cerrarCartel(); return; }
    if (t.closest('[data-close-editor]')) { cerrarEditor(); return; }
    const vp = t.closest('[data-ver-producto]');
    if (vp) { cerrarCartel(); shop.openProduct(vp.dataset.verProducto); return; }
    const car = t.closest('[data-al-carrito]');
    if (car) {
        const p = producto(car.dataset.alCarrito);
        const err = p && window.FavorCompra ? window.FavorCompra.addToCart(p, 1) : 'No se pudo.';
        shop.showToast(err || `${p.name} va al carrito 🛒`);
        return;
    }
    const ed = t.closest('[data-editar-cartel]');
    if (ed) { cerrarCartel(); abrirEditor(ed.dataset.editarCartel); return; }
    if (t.closest('#nuevoCartel')) { abrirEditor(''); return; }

    const acep = t.closest('[data-aceptar]');
    if (acep) {
        const ch = acep.closest('.caceria').querySelector('[data-aceptar-char]')?.value || '';
        accion(acep, () => api('aceptar', { cartel: acep.dataset.aceptar, character: ch }));
        return;
    }
    const uni = t.closest('[data-unirse]');
    if (uni) {
        const ch = uni.closest('.caceria').querySelector('[data-unirse-char]')?.value || '';
        accion(uni, () => api('unirse', { mision: Number(uni.dataset.unirse), character: ch }));
        return;
    }
    const sal = t.closest('[data-salir]');
    if (sal) { accion(sal, () => api('salir', { mision: Number(sal.dataset.mision), character: sal.dataset.salir })); return; }
    const ter = t.closest('[data-terminar]');
    if (ter) {
        const caja = ter.closest('.dm-caja');
        if (!ter.dataset.confirmar) ter.dataset.confirmar = ter.dataset.terminar === 'Completada' ? '¿Seguro? Pulsa otra vez para pagar' : '¿Seguro? Pulsa otra vez';
        accion(ter, () => api('terminar', { mision: Number(ter.dataset.mision), estado: ter.dataset.terminar, recompensa: caja.querySelector('[data-dm-recompensa]')?.value || '', nota: caja.querySelector('[data-dm-nota]')?.value || '' }));
        return;
    }
    const env = t.closest('[data-p-enviar]');
    if (env) {
        const box = $('formPieles');
        accion(env, async () => {
            const j = await api('ofrecer', {
                character: box.querySelector('[data-p-char]').value,
                item: Number(box.querySelector('[data-p-item]').value || 0),
                cartel: box.querySelector('[data-p-presa]').value,
                calidad: box.querySelector('[data-p-calidad]').value,
                curtida: box.querySelector('[data-p-curtida]').checked,
                preservada: box.querySelector('[data-p-preservada]').checked,
                nota: box.querySelector('[data-p-nota]').value,
            });
            box.querySelector('[data-p-nota]').value = '';
            aviso(box, j.message, 'ok');
            await cargarPiezas(box.querySelector('[data-p-char]').value);
            return j;
        });
        return;
    }
    const ret = t.closest('[data-retirar]');
    if (ret) { accion(ret, () => api('retirar', { id: ret.dataset.retirar })); return; }
    const pag = t.closest('[data-pagar]');
    if (pag) {
        const caja = pag.closest('.pieza-dm');
        accion(pag, () => api('pagar', { id: pag.dataset.pagar, precio: caja.querySelector('[data-dm-precio]').value, nota: caja.querySelector('[data-dm-nota]').value }));
        return;
    }
    const rec = t.closest('[data-rechazar]');
    if (rec) {
        const caja = rec.closest('.pieza-dm');
        accion(rec, () => api('rechazar', { id: rec.dataset.rechazar, nota: caja.querySelector('[data-dm-nota]').value }));
        return;
    }
    const des = t.closest('[data-deshacer]');
    if (des) { accion(des, () => api('deshacer', { id: des.dataset.deshacer })); }
});
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (editorModal?.classList.contains('open')) cerrarEditor();
    else if (cartelModal?.classList.contains('open')) cerrarCartel();
});
// Al cambiar de comprador en una ficha, las listas de personajes siguen al mismo.
document.addEventListener('favor:comprador', () => { if (cartelAbierto) abrirCartel(cartelAbierto, false); });
document.addEventListener('favor:compra', e => { if (Array.isArray(e.detail?.buyers)) buyers = e.detail.buyers; });

// ------------------------------------------------------------------ Todo junto
function contadores() {
    const cs = estado.carteles || [];
    const set = (id, v) => { const el = $(id); if (el) el.textContent = String(v); };
    set('statAbiertos', cs.filter(c => c.estado === 'abierto' && !c.cazado && !c.activa).length);
    set('statCaceria', cs.filter(c => c.activa).length);
    set('statCazas', cs.reduce((n, c) => n + (c.cazas || 0), 0));
}
function renderTodo() {
    renderCarteles();
    tarifa();
    formPieles();
    misPieles();
    trofeos();
    libro();
    contadores();
}
renderTodo();
// Enlace directo a un cartel: …/cazadepieles/#cartel-lobo
const deep = location.hash.match(/^#cartel-([a-z0-9-]+)$/);
if (deep) abrirCartel(deep[1], false);
})();
