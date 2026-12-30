(() => {
    'use strict';

    const FAVOR_BASE = new URL('../', document.currentScript.src).pathname; // raíz de la web, sea cual sea la carpeta
    const S = window.GUILD_STATE || {};
    const characters = Array.isArray(S.characters) ? S.characters : [];
    const players = Array.isArray(S.players) ? S.players : [];
    const missions = Array.isArray(S.missions) ? S.missions : [];
    const isAdmin = !!S.isAdmin;
    const isLogged = !!S.isLogged;

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[c]));
    const normalize = value => String(value ?? '')
        .toLocaleLowerCase('es')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const toast = $('#toast');
    let toastTimer;
    function showToast(message, bad = false) {
        if (!toast) return;
        toast.textContent = message;
        toast.classList.toggle('bad', bad);
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
    }

    async function post(payload) {
        const res = await fetch(S.api || 'api.php', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            credentials: 'same-origin',
            body: JSON.stringify({...payload, csrf: S.csrf})
        });
        let data = {};
        try { data = await res.json(); } catch (_) {}
        if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo completar la acción.');
        return data;
    }


    async function postForm(formData) {
        formData.set('csrf', S.csrf || '');
        const res = await fetch(S.api || 'api.php', {
            method: 'POST',
            credentials: 'same-origin',
            body: formData
        });
        let data = {};
        try { data = await res.json(); } catch (_) {}
        if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo completar la acción.');
        return data;
    }

    function resolveAssetSrc(src) {
        const value = String(src || '').trim().replace(/\\/g, '/');
        if (!value) return '';
        if (/^(https?:|data:)/i.test(value)) return value;

        // Todas las imágenes de jugadores y personajes viven en media/ (fase 2).
        let path = value.startsWith(FAVOR_BASE) ? value.slice(FAVOR_BASE.length) : value;
        if (path.startsWith('/')) return path;
        path = path.replace(/^(?:bancadigital\/)?(icons|characters)\//, 'media/$1/');
        return path.startsWith('media/') ? FAVOR_BASE + path : value;
    }

    // Tarjetas y listas usan la miniatura (thumb); el expediente abierto, el retrato entero.
    function imageHtml(character, extra = '', full = false) {
        const src = resolveAssetSrc((full ? '' : character?.thumb) || character?.portrait || character?.icon || '');
        if (!src) return `<div class="placeholder-art ${extra}" aria-hidden="true">✦</div>`;
        return `<img class="${extra}" src="${esc(src)}" alt="${esc(character.name || '')}" loading="lazy" onerror="this.outerHTML='<div class=&quot;placeholder-art&quot; aria-hidden=&quot;true&quot;>✦</div>'">`;
    }

    // Descarga del retrato a tamaño completo (cualquiera que vea el expediente).
    function portraitDownloadName(c, src) {
        const ext = (String(src).split(/[?#]/)[0].match(/\.(webp|png|jpe?g|gif)$/i) || ['', 'webp'])[1].toLowerCase();
        const base = String(c?.name || 'retrato').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'retrato';
        return `${base}.${ext}`;
    }
    function portraitDownloadLink(c, buttonClass = 'portrait-download') {
        const src = resolveAssetSrc(c?.portrait || c?.icon || '');
        if (!src) return '';
        return `<a class="${buttonClass}" href="${esc(src)}" download="${esc(portraitDownloadName(c, src))}" title="Descargar el retrato de ${esc(c.name || '')}">⤓ Descargar retrato</a>`;
    }

    // El historial usa un diálogo independiente: no modifica las dimensiones del folio.
    function portraitHistory(c) {
        const list = Array.isArray(c?.imageHistory) ? c.imageHistory : [];
        return list.length > 1 ? list : [];
    }
    function portraitHistoryButton(c, buttonClass = 'mini-button') {
        const list = portraitHistory(c);
        const visibles = list.filter(item => !item.oculta).length;
        return list.length ? `<button type="button" class="${buttonClass}" data-image-history="${esc(c.id)}" aria-haspopup="dialog">Historial de imágenes (${visibles})</button>` : '';
    }
    const historyDialog = $('#portraitHistoryDialog');
    const historyThumbs = $('#portraitHistoryThumbs');
    const historyStage = $('#portraitHistoryStage');
    const historyCompare = $('#portraitHistoryCompare');
    const historyPrev = $('#portraitHistoryPrev');
    const historyNext = $('#portraitHistoryNext');
    let historyItems = [], historyIndex = 0, historyCurrent = -1, historyComparing = false;
    let historyCharacter = '', historyFocus = null, historyLockedScroll = false;
    // Orden fijado por el DM: la galería va de la imagen original a la más nueva.
    let historyOrdered = false, historyEditing = false, historyCharacterId = '', historySaved = [], historyConfirmDelete = '';
    function labelHistoryItems() {
        let previous = 0, puesto = 0;
        historyItems.forEach(item => {
            // Las quitadas del historial solo las ve el DM y no cuentan en la numeración.
            if (item.oculta) { item.label = 'Quitada (solo DM)'; return; }
            if (historyOrdered || historyEditing) {
                const base = ++puesto === 1 ? 'Original' : `Etapa ${puesto}`;
                item.label = item.current ? `${base} · Actual` : base;
            } else {
                item.label = item.current ? 'Actual' : `Anterior ${++previous}`;
            }
        });
        historyCurrent = historyItems.findIndex(item => item.current);
    }
    function renderHistoryThumbs() {
        historyThumbs.innerHTML = historyItems.map((item,i) => `<button type="button" class="history-thumb${item.oculta ? ' is-hidden' : ''}" data-history-index="${i}" aria-pressed="false"><img src="${esc(item.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(item.label)}</span></button>`).join('');
    }
    const historyOrderBar = $('#portraitHistoryOrder');
    function renderHistoryOrderBar() {
        if (!historyOrderBar) return;
        historyOrderBar.hidden = !isAdmin;
        if (!isAdmin) return;
        historyOrderBar.innerHTML = historyEditing
            ? `<span class="history-order-hint">Ordena de la imagen original a la más nueva. Elige una imagen y muévela:</span>
               <button class="history-control" type="button" data-history-move="first">Hacer original</button>
               <button class="history-control" type="button" data-history-move="-1">‹ Antes</button>
               <button class="history-control" type="button" data-history-move="1">Después ›</button>
               <button class="history-control primary" type="button" data-history-order="save">Guardar orden</button>
               <button class="history-control" type="button" data-history-order="cancel">Cancelar</button>
               ${historyOrdered ? '<button class="history-control" type="button" data-history-order="reset">Volver al orden automático</button>' : ''}`
            : `<span class="history-order-hint">${historyOrdered ? 'Orden fijado por el DM: de la original a la más nueva.' : 'Orden automático (la actual primero).'}</span>
               <button class="history-control" type="button" data-history-order="edit">Ordenar imágenes (DM)</button>
               ${(() => {
                   const item = historyItems[historyIndex];
                   if (!item) return '';
                   if (item.current) return '<span class="history-order-hint">Es el retrato que se muestra ahora.</span>';
                   const confirmar = historyConfirmDelete === item.key;
                   return `${item.oculta ? '<button class="history-control" type="button" data-history-hide="0">Mostrar de nuevo</button>' : ''}
                       <button class="history-control primary" type="button" data-history-portrait="use">Usar como retrato actual</button>
                       <button class="history-control danger" type="button" data-history-portrait="delete">${confirmar ? 'Confirmar: eliminar para siempre' : 'Eliminar imagen'}</button>
                       ${confirmar ? '<button class="history-control" type="button" data-history-portrait="keep">No eliminar</button>' : ''}`;
               })()}`;
    }

    function historyFigure(item) {
        const figure = document.createElement('figure');
        const img = document.createElement('img');
        const unavailable = document.createElement('span');
        const caption = document.createElement('figcaption');
        img.alt = `${historyCharacter} · ${item.label}`;
        img.referrerPolicy = 'no-referrer';
        unavailable.textContent = 'Imagen no disponible';
        unavailable.className = 'history-image-unavailable';
        unavailable.hidden = true;
        img.addEventListener('error', () => { img.hidden = true; unavailable.hidden = false; }, {once:true});
        caption.textContent = item.label;
        figure.append(img, unavailable, caption);
        img.src = item.src;
        return figure;
    }
    function renderHistorySelection(index, scrollThumb = true) {
        if (!historyItems.length) return;
        historyIndex = Math.max(0, Math.min(index, historyItems.length - 1));
        const comparison = historyComparing && historyCurrent >= 0 && historyIndex !== historyCurrent;
        historyStage.classList.toggle('is-comparing', comparison);
        historyStage.replaceChildren(...(comparison ? [historyFigure(historyItems[historyCurrent]), historyFigure(historyItems[historyIndex])] : [historyFigure(historyItems[historyIndex])]));
        historyPrev.disabled = historyIndex === 0;
        historyNext.disabled = historyIndex === historyItems.length - 1;
        historyCompare.hidden = historyCurrent < 0;
        historyCompare.disabled = historyIndex === historyCurrent;
        historyCompare.setAttribute('aria-pressed', String(comparison));
        historyCompare.textContent = comparison ? 'Ver una imagen' : 'Comparar con la actual';
        $('#portraitHistoryCounter').textContent = `${historyIndex + 1} / ${historyItems.length}`;
        if (historyConfirmDelete && historyItems[historyIndex]?.key !== historyConfirmDelete) historyConfirmDelete = '';
        if (isAdmin && !historyEditing) renderHistoryOrderBar();
        $$('.history-thumb', historyThumbs).forEach((button, i) => {
            button.setAttribute('aria-pressed', String(i === historyIndex));
            if (i === historyIndex && scrollThumb) {
                const offset = button.offsetLeft;
                if (offset < historyThumbs.scrollLeft) historyThumbs.scrollLeft = offset;
                else if (offset + button.offsetWidth > historyThumbs.scrollLeft + historyThumbs.clientWidth) historyThumbs.scrollLeft = offset + button.offsetWidth - historyThumbs.clientWidth;
            }
        });
    }
    function openPortraitHistory(c, trigger = null) {
        const list = portraitHistory(c);
        if (!historyDialog || !list.length || historyDialog.open) return;
        historyCharacter = c.name || 'Personaje';
        historyCharacterId = c.id;
        historyItems = list.map(item => ({src: resolveAssetSrc(item.url), current: !!item.current, key: item.key || '', oculta: !!item.oculta, label: ''}));
        historyOrdered = list.some(item => item.ordenDm);
        historyEditing = false;
        labelHistoryItems();
        historyComparing = false;
        historyFocus = trigger || document.activeElement;
        $('#portraitHistoryName').textContent = historyCharacter;
        renderHistoryThumbs();
        renderHistoryOrderBar();
        historyLockedScroll = !document.body.classList.contains('modal-open');
        if (historyLockedScroll) setModalOpen(true);
        historyDialog.showModal();
        historyThumbs.scrollLeft = 0;
        renderHistorySelection(historyCurrent >= 0 ? historyCurrent : 0);
        $('#portraitHistoryClose').focus({preventScroll:true});
    }
    historyThumbs?.addEventListener('click', e => {
        const button = e.target.closest('[data-history-index]');
        if (button) renderHistorySelection(Number(button.dataset.historyIndex));
    });
    historyOrderBar?.addEventListener('click', async e => {
        const portraitAction = e.target.closest('[data-history-portrait]')?.dataset.historyPortrait;
        if (portraitAction && !historyEditing) {
            const item = historyItems[historyIndex];
            if (!item?.key || item.current) return;
            if (portraitAction === 'keep') { historyConfirmDelete = ''; renderHistoryOrderBar(); return; }
            // Eliminar pide un segundo clic: no se puede deshacer desde la web.
            if (portraitAction === 'delete' && historyConfirmDelete !== item.key) { historyConfirmDelete = item.key; renderHistoryOrderBar(); return; }
            const fd = new FormData();
            fd.set('action', portraitAction === 'use' ? 'use_portrait' : 'delete_portrait');
            fd.set('id', historyCharacterId);
            fd.set('key', item.key);
            e.target.disabled = true;
            try {
                const data = await postForm(fd);
                showToast(data.message || 'Listo.');
                // Recarga con el historial abierto para ver el retrato y la galería al día.
                setTimeout(() => { location.href = `${location.pathname}?character=${encodeURIComponent(historyCharacterId)}&imagenes=1`; }, 600);
            } catch (err) {
                showToast(err.message, true);
                historyConfirmDelete = '';
                renderHistoryOrderBar();
            }
            return;
        }
        const hide = e.target.closest('[data-history-hide]')?.dataset.historyHide;
        if (hide !== undefined && !historyEditing) {
            const item = historyItems[historyIndex];
            if (!item?.key || item.current) return;
            const fd = new FormData();
            fd.set('action', 'hide_portrait');
            fd.set('id', historyCharacterId);
            fd.set('key', item.key);
            fd.set('hide', hide);
            e.target.disabled = true;
            try {
                const data = await postForm(fd);
                showToast(data.message || 'Listo.');
                item.oculta = hide === '1';
                const c = characters.find(x => x.id === historyCharacterId);
                if (c) c.imageHistory = historyItems.map(i => ({url: i.src, current: i.current, key: i.key, oculta: i.oculta, ordenDm: historyOrdered}));
                labelHistoryItems(); renderHistoryThumbs(); renderHistorySelection(historyIndex);
                // El botón del expediente muestra la cuenta de imágenes visibles.
                document.querySelectorAll(`[data-image-history="${CSS.escape(historyCharacterId)}"]`).forEach(b => { if (c) b.outerHTML = portraitHistoryButton(c, b.className); });
            } catch (err) {
                showToast(err.message, true);
                e.target.disabled = false;
            }
            return;
        }
        const move = e.target.closest('[data-history-move]')?.dataset.historyMove;
        const action = e.target.closest('[data-history-order]')?.dataset.historyOrder;
        if (move && historyEditing) {
            const from = historyIndex;
            const to = move === 'first' ? 0 : Math.max(0, Math.min(historyItems.length - 1, from + Number(move)));
            if (to === from) return;
            const [item] = historyItems.splice(from, 1);
            historyItems.splice(to, 0, item);
            labelHistoryItems(); renderHistoryThumbs(); renderHistorySelection(to);
            return;
        }
        if (action === 'edit') {
            historySaved = historyItems.slice();
            historyEditing = true;
            // Al empezar a ordenar desde el orden automático, se propone de la más vieja a la actual.
            if (!historyOrdered) historyItems.reverse();
            labelHistoryItems(); renderHistoryThumbs(); renderHistoryOrderBar(); renderHistorySelection(0);
        } else if (action === 'cancel') {
            historyItems = historySaved.slice(); historyEditing = false;
            labelHistoryItems(); renderHistoryThumbs(); renderHistoryOrderBar(); renderHistorySelection(Math.max(0, historyCurrent));
        } else if (action === 'save' || action === 'reset') {
            const fd = new FormData();
            fd.set('action', 'save_portrait_order');
            fd.set('id', historyCharacterId);
            fd.set('keys', JSON.stringify(action === 'save' ? historyItems.map(item => item.key).filter(Boolean) : []));
            e.target.disabled = true;
            try {
                const data = await postForm(fd);
                showToast(data.message || 'Orden guardado.');
                const c = characters.find(x => x.id === historyCharacterId);
                if (action === 'save') {
                    historyOrdered = true;
                    if (c) c.imageHistory = historyItems.map((item, i) => ({url: item.src, current: item.current, key: item.key, oculta: item.oculta, puesto: i + 1, ordenDm: true}));
                } else {
                    historyOrdered = false;
                    // Orden automático: la actual primero y luego las demás de la más nueva a la más vieja.
                    historyItems.sort((a, b) => (b.current - a.current));
                    if (c) c.imageHistory = historyItems.map(item => ({url: item.src, current: item.current, key: item.key, oculta: item.oculta}));
                }
                historyEditing = false;
                labelHistoryItems(); renderHistoryThumbs(); renderHistoryOrderBar(); renderHistorySelection(Math.max(0, historyCurrent));
            } catch (err) {
                showToast(err.message, true);
                e.target.disabled = false;
            }
        }
    });
    historyPrev?.addEventListener('click', () => renderHistorySelection(historyIndex - 1));
    historyNext?.addEventListener('click', () => renderHistorySelection(historyIndex + 1));
    historyCompare?.addEventListener('click', () => {
        historyComparing = !historyComparing;
        renderHistorySelection(historyIndex, false);
    });
    $('#portraitHistoryClose')?.addEventListener('click', () => historyDialog.close());
    historyDialog?.addEventListener('click', e => { if (e.target === historyDialog) historyDialog.close(); });
    historyDialog?.addEventListener('close', () => {
        historyStage.replaceChildren();
        historyThumbs.replaceChildren();
        if (historyLockedScroll) setModalOpen(false);
        historyLockedScroll = false;
        if (historyFocus?.isConnected) historyFocus.focus({preventScroll:true});
        historyFocus = null;
    });
    // Capturar Escape antes de los demás modales: cerrar solo la galería.
    document.addEventListener('keydown', e => {
        if (!historyDialog?.open) return;
        if (e.key === 'Escape') {
            e.preventDefault(); e.stopImmediatePropagation(); historyDialog.close();
        } else if (['ArrowLeft','ArrowRight'].includes(e.key)) {
            e.preventDefault(); e.stopImmediatePropagation();
            renderHistorySelection(historyIndex + (e.key === 'ArrowRight' ? 1 : -1));
        }
    }, true);
    document.addEventListener('click', e => {
        const button = e.target.closest('[data-image-history]');
        if (!button) return;
        const c = characters.find(x => x.id === button.dataset.imageHistory);
        if (c) openPortraitHistory(c, button);
    });

    // ------------------------------------------------------------
    // Navegación por secciones
    // ------------------------------------------------------------
    function switchView(name) {
        $$('[data-view-panel]').forEach(panel => {
            const active = panel.dataset.viewPanel === name;
            panel.hidden = !active;
            panel.classList.toggle('active', active);
        });
        $$('.book-tab[data-view]').forEach(btn => btn.classList.toggle('active', btn.dataset.view === name));
        if (name === 'charts') renderCharts();
        if (name === 'missions') renderMissions();
        if (name === 'admin' && isAdmin) renderAdminLists();
        window.scrollTo({top: 0, behavior: 'smooth'});
    }
    $$('.book-tab[data-view]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));

    // ------------------------------------------------------------
    // Personajes
    // ------------------------------------------------------------
    function isActiveCharacter(character) {
        return normalize(character?.state || 'Activo') === 'activo';
    }

    const grid = $('#characterGrid');
    const searchInput = $('#searchInput');
    const classFilter = $('#classFilter');
    const playerFilter = $('#playerFilter');
    const categoryFilter = $('#categoryFilter');
    const stateFilter=document.createElement('select');
    stateFilter.id='stateFilter';
    stateFilter.setAttribute('aria-label','Estado del personaje');
    stateFilter.append(new Option('Estado del personaje',''));
    for(const value of [...new Set(characters.map(c=>c.state).filter(Boolean))].sort())stateFilter.append(new Option(value,value));
    categoryFilter.after(stateFilter);
    // Ficha PDF importada: los NPC no la necesitan, así que no cuentan como «sin ficha».
    const needsSheet = c => (c.category || 'Personaje') !== 'NPC';
    const sheetFilter = document.createElement('select');
    sheetFilter.id = 'sheetFilter';
    sheetFilter.setAttribute('aria-label', 'Ficha importada');
    const withSheetCount = characters.filter(c => c.hasSheet).length;
    const withoutSheetCount = characters.filter(c => needsSheet(c) && !c.hasSheet).length;
    sheetFilter.append(
        new Option('Ficha importada', ''),
        new Option(`Con ficha importada (${withSheetCount})`, 'con'),
        new Option(`Sin ficha importada (${withoutSheetCount})`, 'sin')
    );
    stateFilter.after(sheetFilter);

    const archiveLabels={shortName:'Nombre corto',name:'Nombre completo',race:'Raza',raceType:'Tipo de raza',age:'Edad',sex:'Sexo',height:'Altura (m)',class:'Clase',level:'Nivel',feats:'Dotes',threat:'Nivel de amenaza',state:'Estado',str:'Fuerza',dex:'Destreza',con:'Constitución',int:'Inteligencia',wis:'Sabiduría',cha:'Carisma',description:'Descripción corta',biography:'Biografía y notas',portrait:'Retrato'};
    const archiveDialog=document.createElement('dialog');
    archiveDialog.id='archivoSolicitud';
    archiveDialog.setAttribute('aria-labelledby','solicitudTitulo');
    document.body.append(archiveDialog);
    archiveDialog.addEventListener('keydown',e=>e.stopPropagation());
    const style=document.createElement('style');
    style.textContent=`
      #archivoSolicitud{position:fixed;margin:auto;inset:0;width:min(94vw,820px);max-height:90dvh;overflow:auto;overscroll-behavior:contain;background:radial-gradient(ellipse at top,#fff1cd,#ddc493);color:#382111;padding:0;border:5px double #825328;box-shadow:0 20px 65px #10070488;font:18px Georgia,serif}
      #archivoSolicitud::backdrop{background:#130b06cf;backdrop-filter:blur(3px)}
      #archivoSolicitud header{position:sticky;top:0;background:#4a1c22;color:#f4dfb4;padding:14px 18px;display:flex;gap:10px;align-items:center;justify-content:space-between;z-index:2}
      #archivoSolicitud h2{margin:0;overflow-wrap:anywhere;font:600 21px Cinzel,Georgia,serif}
      #archivoSolicitud header button{font-size:26px;border:0;background:none;color:inherit;cursor:pointer}
      #archivoSolicitud section{padding:clamp(14px,3vw,28px)}
      #archivoSolicitud .grupo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px}
      #archivoSolicitud label{display:block;font-size:16px}
      #archivoSolicitud :is(input,select,textarea){display:block;max-width:100%;width:100%;min-width:0;margin-top:5px;padding:9px;border:1px solid #a67d49;background:#fffae7;border-radius:4px;color:#321f16;font:16px Georgia}
      #archivoSolicitud h3{color:#6c2630;border-bottom:1px solid #aa8250;padding:5px 0;margin:22px 0 12px;font-size:19px}
      #archivoSolicitud article{overflow-wrap:anywhere;padding:12px;background:#fff4d550;border:1px solid #b38f60;border-radius:6px;margin-bottom:16px}
      #archivoSolicitud .diff{display:grid;grid-template-columns:1fr 1fr;gap:14px;white-space:pre-wrap;font-size:16px;line-height:1.45}
      #archivoSolicitud .diff span{min-width:0;padding:9px;background:#fff8e297}
      #archivoSolicitud .diff b{display:block;font-size:13px;color:#77352c}
      #archivoSolicitud img{width:100%;max-height:210px;object-fit:contain}
      #archivoSolicitud footer{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
      #archivoSolicitud [role=alert]{color:#76222c;font-weight:bold}
      @media(max-width:500px){#archivoSolicitud .grupo{grid-template-columns:repeat(2,minmax(0,1fr))}#archivoSolicitud .diff{grid-template-columns:1fr}}
    `;
    document.head.append(style);
    function archiveOpen(title,html){
        archiveDialog.innerHTML='<header><h2 id="solicitudTitulo">'+esc(title)+'</h2><button type="button" aria-label="Cerrar">×</button></header><section>'+html+'<p role="alert"></p></section>';
        $('header button',archiveDialog).onclick=()=>archiveDialog.close();
        if(!archiveDialog.open)archiveDialog.showModal();
        archiveDialog.scrollTop=0;
    }
    async function archiveApi(action,id='',body=new FormData()){
        body.set('action',action);body.set('id',id);body.set('csrf',S.csrf);
        const res=await fetch('caracteristicas.php',{method:'POST',body,credentials:'same-origin'});
        const data=await res.json();
        if(!data.ok)throw Error(data.error||'No se pudo procesar el expediente.');
        return data;
    }
    async function proposeFile(c){
        try{
            const {values,states,pending,revision,preview}=await archiveApi('read',c.id);
            if(pending){archiveOpen(c.name,'<p>El DM aún está revisando tu solicitud.</p>');return}
            const group=(title,keys)=>'<h3>'+title+'</h3><div class="grupo">'+keys.map(k=>{
                const number=['height','level','feats','str','dex','con','int','wis','cha'].includes(k);
                const input=k==='state'?'<select name="state">'+states.map(s=>'<option '+(s===values.state?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select>':
                    '<input name="'+k+'" value="'+esc(values[k])+'" '+(number?'type="number" min="0" step="'+(k==='height'?'0.01':'1')+'"':'')+(['name','shortName'].includes(k)?' required':'')+'>';
                return '<label>'+archiveLabels[k]+input+'</label>';
            }).join('')+'</div>';
            archiveOpen('Modificar archivo · '+c.name,`<form>
             <p>Tu expediente conservará los datos actuales hasta que el DM apruebe la propuesta.</p>
             ${group('Identidad y aspecto',['shortName','name','race','raceType','sex','age','height'])}
             ${group('Aventurero',['class','level','feats','threat','state'])}
             ${group('Características',['str','dex','con','int','wis','cha'])}
             <h3>Historia</h3>
             <label>Descripción corta<textarea name="description" maxlength="255">${esc(values.description)}</textarea></label>
             <label>Biografía y notas<textarea name="biography" rows="5">${esc(values.biography)}</textarea></label>
             <h3>Retrato</h3>${preview?'<img alt="Retrato actual" src="'+esc(preview)+'">':''}
             <label>Reemplazar imagen (opcional)<input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
             <footer><button class="ink-button" type="submit">Enviar al DM</button></footer></form>`);
            const form=$('form',archiveDialog);
            form.onsubmit=async ev=>{
                ev.preventDefault();const fd=new FormData(form);fd.set('revision',revision);
                const btn=$('button',form);btn.disabled=true;
                try{
                    await archiveApi('send',c.id,fd);
                    archiveOpen('Solicitud enviada','<p>El DM recibirá los cambios para revisarlos.</p>');
                    if(isAdmin)refreshInbox();
                }catch(e){$('[role=alert]',archiveDialog).textContent=e.message;btn.disabled=false;archiveDialog.scrollTop=archiveDialog.scrollHeight}
            };
        }catch(e){showToast(e.message,true)}
    }
    // Propuestas de los jugadores: se revisan dentro de la Mesa del Archivero
    // (pestaña «Propuestas de jugadores»); la pestaña lateral muestra cuántas hay.
    function setRequestBadges(n) {
        const count = $('#adminRequestCount');
        if (count) { count.textContent = n; count.hidden = !n; }
        const tab = $('.book-tab.admin-tab');
        if (tab) {
            let badge = $('.admin-tab-count', tab);
            if (!badge) { badge = document.createElement('span'); badge.className = 'admin-tab-count'; tab.append(badge); }
            badge.textContent = n; badge.hidden = !n;
            badge.title = n + (n === 1 ? ' propuesta pendiente' : ' propuestas pendientes');
        }
    }
    async function refreshInbox() {
        const list = $('#adminRequestList');
        try {
            const {items} = await archiveApi('list');
            setRequestBadges(items.length);
            if (!list) return;
            list.innerHTML = items.length ? items.map((p, i) => {
                const c = characters.find(x => x.id === p.id);
                const thumb = c ? resolveAssetSrc(c.thumb || c.portrait || c.icon) : '';
                const n = Object.keys(p.changes).length;
                return `<article class="admin-request">
                    <header>${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : '<span class="admin-thumb admin-thumb-empty" aria-hidden="true">✦</span>'}
                        <div><h3>${esc(p.name)}</h3><p>Propuesta de ${esc(p.author)} · ${n} ${n === 1 ? 'cambio' : 'cambios'}</p></div></header>
                    ${Object.entries(p.changes).map(([k, v]) => {
                        const old = k === 'portrait' ? resolveAssetSrc(c?.portrait || '') : p.before[k];
                        const print = x => !x ? '—' : k === 'portrait' ? '<img alt="Retrato" src="' + esc(x) + '">' : esc(x);
                        return '<h4>' + esc(archiveLabels[k]) + '</h4><div class="diff"><span><b>Actual al enviar</b>' + print(old) + '</span><span><b>Propuesta</b>' + print(k === 'portrait' ? p.preview : v) + '</span></div>';
                    }).join('')}
                    <footer><button class="ink-button" type="button" data-i="${i}" value="approve">Aprobar</button><button class="ink-button subtle" type="button" data-i="${i}" value="reject">Rechazar</button></footer>
                    <p role="alert"></p></article>`;
            }).join('') : '<div class="admin-request-empty"><strong>No hay propuestas pendientes.</strong><span>Cuando un jugador envíe información de su personaje aparecerá aquí.</span></div>';
            $$('[data-i]', list).forEach(btn => btn.onclick = async () => {
                const p = items[btn.dataset.i], article = btn.closest('article');
                if (!confirm((btn.value === 'approve' ? '¿Aprobar' : '¿Rechazar') + ' los cambios de ' + p.name + '?')) return;
                const fd = new FormData(); fd.set('request', p.request);
                $$('button', article).forEach(b => b.disabled = true);
                try {
                    await archiveApi(btn.value, p.id, fd);
                    if (btn.value === 'approve') { sessionStorage.setItem('guildReturnView', 'admin-requests'); location.reload(); }
                    else { showToast('Propuesta rechazada.'); refreshInbox(); }
                } catch (e) { $('[role=alert]', article).textContent = e.message; $$('button', article).forEach(b => b.disabled = false); }
            });
        } catch (e) {
            if (list) list.innerHTML = '<div class="notice-sheet">' + esc(e.message) + '</div>';
            else showToast(e.message, true);
        }
    }
    if (isAdmin) refreshInbox();

    const resultCount = $('#resultCount');
    const emptyState = $('#emptyState');
    const characterPrev = $('#characterPrev');
    const characterNext = $('#characterNext');
    const characterPageLabel = $('#characterPageLabel');
    const characterPageDots = $('#characterPageDots');
    const CHARACTER_PAGE_SIZE = 6;
    let characterPage = 0;

    function uniqueSorted(values) {
        return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', {sensitivity: 'base'}));
    }
    function fillSelect(select, values) {
        if (!select) return;
        values.forEach(value => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });
    }
    fillSelect(classFilter, uniqueSorted(characters.map(c => c.class)));
    fillSelect(playerFilter, uniqueSorted(characters.map(c => c.player)));

    function characterCard(c) {
        const subtitleBase = [c.race, c.class].filter(Boolean).join(' · ') || 'Expediente sin clasificar';
        const npcBase = [c.race, c.class].filter(x => !isUnknownValue(x)).join(' · ');
        const subtitle = c.category === 'NPC' ? (npcBase ? `NPC · ${npcBase}` : 'NPC') : subtitleBase;
        const inactiveClass = isActiveCharacter(c) ? '' : ' is-inactive';
        return `
            <article class="character-card${inactiveClass}" tabindex="0" role="button" data-character-id="${esc(c.id)}" aria-label="Abrir expediente de ${esc(c.name)}">
                <div class="card-art">${imageHtml(c)}</div>
                <div class="card-caption">
                    <h3 class="card-name">${esc(c.name)}</h3>
                    <p class="card-subtitle">${esc(subtitle)}</p>
                </div>
            </article>`;
    }

    function characterMatches(c) {
        const q = normalize(searchInput?.value || '');
        if (classFilter?.value && c.class !== classFilter.value) return false;
        if (playerFilter?.value && c.player !== playerFilter.value) return false;
        if (stateFilter.value && c.state!==stateFilter.value) return false;
        if (sheetFilter.value === 'con' && !c.hasSheet) return false;
        if (sheetFilter.value === 'sin' && (c.hasSheet || !needsSheet(c))) return false;
        if (categoryFilter?.value && (c.category || 'Personaje') !== categoryFilter.value) return false;
        if (!q) return true;
        return normalize([c.name, c.shortName, c.player, c.handle, c.race, c.raceType, c.class, c.threat, c.state, c.category].join(' ')).includes(q);
    }

    function filteredCharacters() {
        return characters.filter(characterMatches);
    }

    function animateCharacterPage(direction = 0) {
        if (!grid || !direction) return;
        grid.classList.remove('page-forward', 'page-back');
        void grid.offsetWidth;
        grid.classList.add(direction > 0 ? 'page-forward' : 'page-back');
    }

    function renderCharacterPager(total, pageCount) {
        const hasCharacters = total > 0;
        if (characterPrev) {
            characterPrev.hidden = !hasCharacters || pageCount <= 1;
            characterPrev.disabled = characterPage <= 0;
        }
        if (characterNext) {
            characterNext.hidden = !hasCharacters || pageCount <= 1;
            characterNext.disabled = characterPage >= pageCount - 1;
        }
        if (characterPageLabel) {
            characterPageLabel.textContent = hasCharacters ? `Página ${characterPage + 1} de ${pageCount}` : 'Sin páginas';
        }
        if (characterPageDots) {
            characterPageDots.innerHTML = hasCharacters && pageCount > 1
                ? Array.from({length: pageCount}, (_, i) => `
                    <button type="button" class="catalog-dot${i === characterPage ? ' active' : ''}" data-character-page="${i}" aria-label="Ir a la página ${i + 1}" ${i === characterPage ? 'aria-current="page"' : ''}></button>`).join('')
                : '';
        }
    }

    function renderCharacters(direction = 0, resetPage = false) {
        if (!grid) return;
        const visible = filteredCharacters();
        const pageCount = Math.max(1, Math.ceil(visible.length / CHARACTER_PAGE_SIZE));
        if (resetPage) characterPage = 0;
        characterPage = Math.min(Math.max(characterPage, 0), pageCount - 1);

        const start = characterPage * CHARACTER_PAGE_SIZE;
        const current = visible.slice(start, start + CHARACTER_PAGE_SIZE);
        grid.innerHTML = current.map(characterCard).join('');
        animateCharacterPage(direction);

        if (resultCount) {
            const shownFrom = visible.length ? start + 1 : 0;
            const shownTo = visible.length ? Math.min(start + CHARACTER_PAGE_SIZE, visible.length) : 0;
            const filterType = categoryFilter?.value || '';
            const singular = filterType === 'NPC' ? 'NPC' : (filterType === 'Personaje' ? 'personaje' : 'expediente');
            const plural = filterType === 'NPC' ? 'NPC' : (filterType === 'Personaje' ? 'personajes' : 'expedientes');
            const sheetNote = sheetFilter.value === 'sin' ? ' sin ficha importada' : (sheetFilter.value === 'con' ? ' con ficha importada' : '');
            resultCount.textContent = visible.length
                ? `${visible.length} ${visible.length === 1 ? singular : plural}${sheetNote} · mostrando ${shownFrom}–${shownTo}`
                : `0 ${plural}${sheetNote} en el índice`;
        }
        if (emptyState) emptyState.hidden = visible.length > 0;
        renderCharacterPager(visible.length, pageCount);
    }

    [searchInput, classFilter, playerFilter, categoryFilter, stateFilter, sheetFilter].forEach(control => control?.addEventListener(control.tagName === 'INPUT' ? 'input' : 'change', () => renderCharacters(0, true)));
    $('#clearFilters')?.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        if (classFilter) classFilter.value = '';
        if (playerFilter) playerFilter.value = '';
        if (categoryFilter) categoryFilter.value = '';
        stateFilter.value='';
        sheetFilter.value = '';
        renderCharacters(0, true);
    });

    characterPrev?.addEventListener('click', () => {
        if (characterPage <= 0) return;
        characterPage -= 1;
        renderCharacters(-1);
    });
    characterNext?.addEventListener('click', () => {
        const pageCount = Math.ceil(filteredCharacters().length / CHARACTER_PAGE_SIZE);
        if (characterPage >= pageCount - 1) return;
        characterPage += 1;
        renderCharacters(1);
    });
    characterPageDots?.addEventListener('click', e => {
        const dot = e.target.closest('[data-character-page]');
        if (!dot) return;
        const nextPage = Number(dot.dataset.characterPage);
        if (!Number.isInteger(nextPage) || nextPage === characterPage) return;
        const direction = nextPage > characterPage ? 1 : -1;
        characterPage = nextPage;
        renderCharacters(direction);
    });

    const characterModal = $('#characterModal');
    const characterModalContent = $('#characterModalContent');
    const infoBox = (label, value) => value ? `<div class="info-box"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>` : '';
    const statBox = (label, value) => `<div class="stat-box"><span>${esc(label)}</span><strong>${value !== '' ? esc(value) : '—'}</strong></div>`;

    // Al abrir un modal la página pierde su barra de scroll: guardamos su hueco
    // para que el libro y los marcadores de fondo no se ensanchen ni se muevan.
    function setModalOpen(open) {
        const root = document.documentElement;
        if (open && !document.body.classList.contains('modal-open')) {
            root.classList.toggle('keep-gutter', window.innerWidth > root.clientWidth);
        }
        document.body.classList.toggle('modal-open', open);
        if (!open) root.classList.remove('keep-gutter');
    }

    // Proporción del retrato (ancho/alto) para que la columna se adapte a la imagen.
    function folioRatioStyle(c) {
        const r = Number(c?.portraitRatio);
        return r > 0 && r < 5 ? ` style="--retrato:${r.toFixed(3)}"` : '';
    }
    // Expediente de NPC: solo lo que se sepa. Los NPC no usan Banca ni inventario
    // (Cal, 29-10-2026), así que su folio no muestra esos botones ni casillas vacías.
    function npcFolioHtml(c) {
        const v = value => isUnknownValue(value) ? '' : String(value).trim();
        const raceLine = [v(c.race), v(c.raceType)].filter(Boolean).join(' · ');
        const classLine = [v(c.class), v(c.level) ? `Nivel ${v(c.level)}` : ''].filter(Boolean).join(' · ');
        const subtitle = [raceLine, classLine].filter(Boolean).join(' — ');
        const linked = v(c.player) && normalize(c.player) !== 'npc' ? c.player : '';
        const info = [
            infoBox('Sexo', v(c.sex)), infoBox('Edad', v(c.age)), infoBox('Altura', v(c.height) ? `${v(c.height)} m` : ''),
            infoBox('Raza', v(c.race)), infoBox('Tipo de raza', v(c.raceType)), infoBox('Clase', v(c.class)), infoBox('Dotes', v(c.feats))
        ].join('');
        const stats = ['str','dex','con','int','wis','cha'].some(k => v(c[k]));
        const text = c.biography || c.description;
        return `
            <div class="folio-grid folio-npc"${folioRatioStyle(c)}>
                <div class="folio-art${isActiveCharacter(c) ? '' : ' is-inactive'}">${imageHtml(c, '', true)}${portraitDownloadLink(c)}</div>
                <div class="folio-content">
                    <p class="folio-kicker">Expediente de NPC${linked ? ` · ligado a ${esc(linked)}` : ''}</p>
                    <h2 class="folio-name" id="characterModalName">${esc(c.name)}</h2>
                    ${subtitle ? `<p class="folio-subtitle">${esc(subtitle)}</p>` : ''}
                    ${portraitHistoryButton(c, 'folio-action')}
                    <div class="status-line">
                        <span class="wax-label">NPC</span>
                        ${c.state && c.state !== 'Activo' ? `<span class="wax-label state">${esc(c.state)}</span>` : ''}
                        ${v(c.threat) ? `<span class="wax-label">Amenaza · ${esc(c.threat)}</span>` : ''}
                    </div>
                    ${info ? `<div class="info-grid">${info}</div>` : ''}
                    ${stats ? `<h3 class="section-title">Características</h3>
                    <div class="stats-grid">
                        ${statBox('FUE', v(c.str))}${statBox('DES', v(c.dex))}${statBox('CON', v(c.con))}
                        ${statBox('INT', v(c.int))}${statBox('SAB', v(c.wis))}${statBox('CAR', v(c.cha))}
                    </div>` : ''}
                    ${text ? `<h3 class="section-title">Notas del expediente</h3><div class="folio-text">${esc(text)}</div>` : '<p class="folio-npc-empty">El gremio aún no ha anotado nada sobre este NPC.</p>'}
                    <div class="folio-actions">
                        <a class="folio-action" href="relaciones.php?character=${encodeURIComponent(c.id)}">⌁ Relaciones</a>
                        ${c.hasSheet ? `<a class="folio-action" href="hoja.php?id=${encodeURIComponent(c.id)}">📜 Hoja</a>` : ''}
                    </div>
                    ${c.updated ? `<p class="folio-footer">Última anotación: ${esc(c.updated)}</p>` : ''}
                </div>
            </div>`;
    }
    // Sin ficha importada: el DM y el dueño ven el atajo para importarla; el resto, solo el aviso.
    function sheetMissingHtml(c) {
        const canImport = isAdmin || (isLogged && S.user?.playerId && c.playerId === S.user.playerId);
        return canImport
            ? `<a class="folio-action sheet-missing" href="importar-ficha.php?character=${encodeURIComponent(c.id)}" title="Este personaje aún no tiene ficha PDF importada">📜 Importar su ficha</a>`
            : '<span class="folio-action sheet-missing" title="Este personaje aún no tiene ficha PDF importada">📜 Sin ficha importada</span>';
    }
    function openCharacter(c) {
        if (!characterModal || !characterModalContent || !c) return;
        const raceLine = [c.race, c.raceType].filter(Boolean).join(' · ');
        const classLine = [c.class, c.level ? `Nivel ${c.level}` : ''].filter(Boolean).join(' · ');
        const text = c.biography || c.description;
        characterModalContent.innerHTML = c.category === 'NPC' ? npcFolioHtml(c) : `
            <div class="folio-grid"${folioRatioStyle(c)}>
                <div class="folio-art${isActiveCharacter(c) ? '' : ' is-inactive'}">${imageHtml(c, '', true)}${portraitDownloadLink(c)}</div>
                <div class="folio-content">
                    <p class="folio-kicker">Archivo de ${esc(c.player || 'miembro desconocido')}</p>
                    <h2 class="folio-name" id="characterModalName">${esc(c.name)}</h2>
                    <p class="folio-subtitle">${esc([raceLine, classLine].filter(Boolean).join(' — ') || 'Información no registrada')}</p>
                    ${portraitHistoryButton(c, 'folio-action')}
                    <div class="status-line">
                        ${c.category === 'NPC' ? '<span class="wax-label">NPC</span>' : ''}
                        ${c.state ? `<span class="wax-label state">${esc(c.state)}</span>` : ''}
                        ${c.threat ? `<span class="wax-label">Amenaza · ${esc(c.threat)}</span>` : ''}
                    </div>
                    <div class="info-grid">
                        ${infoBox('Jugador', c.player)}
                        ${infoBox('Sexo', c.sex)}
                        ${infoBox('Edad', c.age)}
                        ${infoBox('Altura', c.height ? `${c.height} m` : '')}
                        ${infoBox('Raza', c.race)}
                        ${infoBox('Tipo de raza', c.raceType)}
                        ${infoBox('Clase', c.class)}
                        ${infoBox('Dotes', c.feats)}
                    </div>
                    <h3 class="section-title">Características</h3>
                    <div class="stats-grid">
                        ${statBox('FUE', c.str)}${statBox('DES', c.dex)}${statBox('CON', c.con)}
                        ${statBox('INT', c.int)}${statBox('SAB', c.wis)}${statBox('CAR', c.cha)}
                    </div>
                    ${text ? `<h3 class="section-title">Notas del expediente</h3><div class="folio-text">${esc(text)}</div>` : ''}
                    <div class="folio-actions">
                        <a class="folio-action primary" href="${FAVOR_BASE}bancadigital/?character=${encodeURIComponent(c.id)}">◈ Ir a su Banca</a>
                        <a class="folio-action" href="${FAVOR_BASE}inventario/?character=${encodeURIComponent(c.id)}">▣ Inventario</a>
                        <a class="folio-action" href="relaciones.php?character=${encodeURIComponent(c.id)}">⌁ Relaciones</a>
                        ${c.hasSheet ? `<a class="folio-action" href="hoja.php?id=${encodeURIComponent(c.id)}">📜 Hoja</a>` : sheetMissingHtml(c)}
                        <a class="folio-action" href="estadisticas/#comparador=${encodeURIComponent(c.id)}">⚖ Comparar</a>
                    </div>
                    <details class="folio-stats" data-character="${esc(c.id)}">
                        <summary>Estadísticas del gremio</summary>
                        <div class="folio-stats-body"><p class="folio-stats-wait">Abre para calcular su posición en el gremio.</p></div>
                    </details>
                    ${c.updated ? `<p class="folio-footer">Última anotación: ${esc(c.updated)}</p>` : ''}
                </div>
            </div>`;
        // «Sugerir o enviar información»: el dueño propone cambios que revisa el DM;
        // el DM puede completar el expediente de cualquier personaje (también NPC).
        const isOwner = isLogged && c.category !== 'NPC' && S.user?.playerId && c.playerId === S.user.playerId;
        if (isOwner || isAdmin) {
            const box = document.createElement('div');
            box.className = 'folio-contribute';
            box.innerHTML = `<button class="folio-action primary" type="button">✎ Sugerir o enviar información</button>
                <small>${isAdmin ? 'Como DM, lo que guardes queda en el expediente al instante.' : 'El DM revisará tu propuesta antes de añadirla al expediente.'}</small>`;
            $('button', box).onclick = () => {
                if (isAdmin) { closeCharacter(); openCharacterAdminForm(c, {volverAlFolio: true}); }
                else proposeFile(c);
            };
            const anchor = $('.stats-grid', characterModalContent);
            if (anchor) anchor.after(box);
            else $('.folio-actions', characterModalContent)?.before(box);
        }
        // Si el retrato aún no ha llegado, al cargar no debe agrandar el folio
        // (movía "Ir a su Banca" bajo el cursor y sacaba una barra de scroll).
        const portrait = $('.folio-art img', characterModalContent);
        if (portrait && !portrait.naturalWidth) {
            const art = portrait.parentElement;
            art.classList.add('is-pending');
            // Cuando llega se muestra entero, pero nunca bajo el cursor: si está sobre los
            // botones, espera a que salga de ellos.
            portrait.addEventListener('load', () => {
                const actions = $('.folio-actions', characterModalContent);
                const release = () => art.classList.remove('is-pending');
                if (actions?.matches(':hover')) actions.addEventListener('pointerleave', release, { once: true });
                else release();
            }, { once: true });
        }
        const statsBox = $('.folio-stats', characterModalContent);
        statsBox?.addEventListener('toggle', () => { if (statsBox.open) folioStats(statsBox, c.id); });
        characterModal.classList.add('open');
        characterModal.setAttribute('aria-hidden', 'false');
        setModalOpen(true);
        history.replaceState(null, '', `#personaje=${encodeURIComponent(c.id)}`);
    }
    /* Estadísticas personales dentro del folio (Estadísticas del Gremio).
       Se cargan solo al abrir el desplegable: el motor y los datos se piden
       una vez y se reutilizan para los demás folios. */
    let statsCarga = null;
    function cargarStats() {
        if (statsCarga) return statsCarga;
        const motor = window.BonfyrMotor ? Promise.resolve() : new Promise((ok, mal) => {
            const sc = document.createElement('script');
            sc.src = 'estadisticas/motor.js?v=' + encodeURIComponent(window.ARCHIVOS_STATS_V || '1');
            sc.onload = ok; sc.onerror = mal;
            document.head.appendChild(sc);
        });
        const parte = n => fetch('estadisticas/api.php?parte=' + n, {credentials: 'same-origin'}).then(r => r.json()).then(j => (j.ok ? j.datos : null)).catch(() => null);
        statsCarga = Promise.all([motor, parte('base'), parte('misiones'), parte('economia'), parte('relaciones')])
            .then(([, base, mis, eco, rel]) => {
                if (!base) throw new Error('sin datos');
                const M = window.BonfyrMotor;
                const lista = M.filtrar(base.personajes, M.filtrosVacios());
                return {M, base, ctx: M.contexto({base, mis, eco, rel}, lista)};
            });
        statsCarga.catch(() => { statsCarga = null; });
        return statsCarga;
    }
    async function folioStats(box, id) {
        const body = $('.folio-stats-body', box);
        if (box.dataset.listo) return;
        body.innerHTML = '<p class="folio-stats-wait">El archivero está comparando expedientes…</p>';
        try {
            const {M, base, ctx} = await cargarStats();
            const p = base.personajes.find(x => x.id === id);
            if (!p) { body.innerHTML = '<p class="folio-stats-wait">Este expediente no entra en el censo de estadísticas.</p>'; return; }
            const {frases, ranking} = M.frasesPersonaje(p, ctx);
            const tabla = ranking.length ? `<table class="folio-stats-rank"><thead><tr><th>Atributo</th><th>Valor</th><th>Puesto</th><th>Percentil</th><th>Frente a la media</th></tr></thead><tbody>${ranking.map(r => `<tr><th scope="row">${esc(r.a.n)}</th><td>${r.v}</td><td>${r.puesto} de ${r.de}</td><td>${r.percentil == null ? '—' : Math.round(r.percentil)}</td><td>${r.dif == null ? '—' : (r.dif >= 0 ? '+' : '') + M.fmt(r.dif, 1)}</td></tr>`).join('')}</tbody></table>` : '';
            body.innerHTML = (frases.length ? `<ul class="folio-stats-frases">${frases.map(f => `<li class="${esc(f.tipo)}">${esc(f.texto)}</li>`).join('')}</ul>` : '<p class="folio-stats-wait">Aún no hay datos suficientes para compararlo con el gremio.</p>')
                + tabla + `<p class="folio-stats-more"><a href="estadisticas/#comparador=${encodeURIComponent(id)}">Compararlo con otros</a> · <a href="estadisticas/">Todas las estadísticas</a></p>`;
            box.dataset.listo = '1';
        } catch (e) {
            body.innerHTML = '<p class="folio-stats-wait">No se pudieron calcular las estadísticas. Inténtalo de nuevo en un momento.</p>';
        }
    }
    function closeCharacter() {
        characterModal?.classList.remove('open');
        characterModal?.setAttribute('aria-hidden', 'true');
        setModalOpen(false);
        if (location.hash.startsWith('#personaje=')) history.replaceState(null, '', location.pathname + location.search);
    }
    grid?.addEventListener('click', e => {
        const card = e.target.closest('[data-character-id]');
        if (card) openCharacter(characters.find(c => c.id === card.dataset.characterId));
    });
    grid?.addEventListener('keydown', e => {
        if (!['Enter', ' '].includes(e.key)) return;
        const card = e.target.closest('[data-character-id]');
        if (!card) return;
        e.preventDefault();
        openCharacter(characters.find(c => c.id === card.dataset.characterId));
    });
    $$('[data-close-character]').forEach(el => el.addEventListener('click', closeCharacter));

    // ------------------------------------------------------------
    // Gráficos
    // ------------------------------------------------------------
    let chartsRendered = false;
    function countBy(field) {
        const map = new Map();
        characters.forEach(c => {
            const value = String(c[field] || '').trim();
            if (!value) return;
            map.set(value, (map.get(value) || 0) + 1);
        });
        return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
    }
    function chartHtml(rows) {
        if (!rows.length) return '<div class="chart-empty">No hay datos suficientes.</div>';
        const max = Math.max(...rows.map(([, n]) => n));
        return rows.map(([label, count]) => `
            <div class="chart-row">
                <div class="chart-label" title="${esc(label)}">${esc(label)}</div>
                <div class="chart-track"><div class="chart-bar" style="width:${Math.max(4, (count / max) * 100)}%"></div></div>
                <div class="chart-count">${count}</div>
            </div>`).join('');
    }
    function normalizedHeightMeters(value) {
        const n = Number(value);
        if (!Number.isFinite(n) || n <= 0) return null;
        if (n > 20) return n / 100;
        return n;
    }

    function heightPersonHtml(c, heightPx) {
        const inactiveClass = isActiveCharacter(c) ? '' : ' is-inactive';
        // En el comparador usamos PortraitUrl, no IconUrl: los iconos suelen ser
        // recortes de rostro y no sirven para representar una estatura.
        const src = c.portrait || '';
        const fallback = `<span class="height-fallback" ${src ? 'hidden' : ''} aria-hidden="true">
            <svg viewBox="0 0 100 300" role="presentation" focusable="false">
                <circle cx="50" cy="28" r="24"></circle>
                <path d="M38 54 C28 63 23 83 22 111 L7 164 C4 174 9 181 17 180 L34 128 L36 181 L30 292 L47 292 L51 195 L56 292 L73 292 L66 181 L68 128 L84 180 C93 181 97 174 94 164 L78 111 C77 83 72 63 62 54 Z"></path>
            </svg>
        </span>`;
        const portrait = src ? `<img class="height-photo" src="${esc(src)}" alt="" decoding="async" data-height-photo>` : '';
        const cm = Math.round(normalizedHeightMeters(c.height) * 100);
        return `
            <button type="button" class="height-person${inactiveClass}" data-height-character="${esc(c.id)}" data-height-px="${heightPx}" style="--person-height:${heightPx}px" title="${esc(c.name)} · ${cm} cm">
                <span class="height-value">${cm} cm</span>
                <span class="height-portrait" aria-hidden="true">${portrait}${fallback}</span>
                <span class="height-name">${esc(c.name)}</span>
                <span class="height-player">${esc(c.player || '')}</span>
            </button>`;
    }

    // Devuelve el rectángulo de píxeles realmente visibles del retrato. Esto
    // evita que un PNG/WebP con margen transparente altere la escala.
    // Si la imagen es externa y el navegador bloquea la lectura del canvas,
    // simplemente usamos sus dimensiones completas.
    function visibleImageBounds(img) {
        const nw = img.naturalWidth || 0;
        const nh = img.naturalHeight || 0;
        if (!nw || !nh) return {left: 0, top: 0, right: 1, bottom: 1};

        const sampleH = Math.min(420, nh);
        const sampleW = Math.max(1, Math.round(nw * (sampleH / nh)));
        const canvas = document.createElement('canvas');
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (!ctx) return {left: 0, top: 0, right: 1, bottom: 1};

        try {
            ctx.clearRect(0, 0, sampleW, sampleH);
            ctx.drawImage(img, 0, 0, sampleW, sampleH);
            const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
            let minX = sampleW, minY = sampleH, maxX = -1, maxY = -1;
            // alpha > 18 ignora píxeles casi transparentes del antialiasing.
            for (let y = 0; y < sampleH; y += 1) {
                for (let x = 0; x < sampleW; x += 1) {
                    if (data[(y * sampleW + x) * 4 + 3] <= 18) continue;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
            if (maxX < minX || maxY < minY) return {left: 0, top: 0, right: 1, bottom: 1};
            return {
                left: minX / sampleW,
                top: minY / sampleH,
                right: (maxX + 1) / sampleW,
                bottom: (maxY + 1) / sampleH
            };
        } catch (_) {
            return {left: 0, top: 0, right: 1, bottom: 1};
        }
    }

    function fitHeightPhoto(img) {
        const person = img.closest('.height-person');
        const frame = img.closest('.height-portrait');
        if (!person || !frame || !img.naturalWidth || !img.naturalHeight) return;

        const targetHeight = Number(person.dataset.heightPx || 0);
        if (!targetHeight) return;

        const b = visibleImageBounds(img);
        const contentH = Math.max(.05, b.bottom - b.top);
        const contentW = Math.max(.05, b.right - b.left);
        const naturalRatio = img.naturalWidth / img.naturalHeight;

        // La altura VISIBLE del personaje es exactamente la altura calculada
        // por la regla del gráfico. El tamaño del archivo deja de importar.
        const fullRenderedHeight = targetHeight / contentH;
        const fullRenderedWidth = fullRenderedHeight * naturalRatio;
        const visibleWidth = fullRenderedWidth * contentW;

        frame.style.width = `${Math.max(20, visibleWidth)}px`;
        frame.style.height = `${targetHeight}px`;
        img.style.width = `${fullRenderedWidth}px`;
        img.style.height = `${fullRenderedHeight}px`;
        img.style.left = `${-fullRenderedWidth * b.left}px`;
        img.style.top = `${-fullRenderedHeight * b.top}px`;

        // Cada personaje reserva el ancho real de su ilustración para que armas,
        // alas o capas no se monten encima del siguiente retrato.
        const slot = Math.max(76, Math.ceil(visibleWidth + 18));
        person.style.width = `${slot}px`;
        person.style.flexBasis = `${slot}px`;
        person.classList.add('height-image-ready');
    }

    function bindHeightPhotos() {
        const stage = $('#heightChart');
        if (!stage) return;
        $$('[data-height-photo]', stage).forEach(img => {
            const fit = () => fitHeightPhoto(img);
            if (img.complete && img.naturalWidth) fit();
            else img.addEventListener('load', fit, {once: true});
            img.addEventListener('error', () => {
                img.hidden = true;
                const fallback = img.nextElementSibling;
                if (fallback) fallback.hidden = false;
            }, {once: true});
        });
    }

    function renderHeightChart() {
        const el = $('#heightChart');
        if (!el) return;
        const rows = characters
            .filter(isActiveCharacter)
            .map(c => ({...c, _h: normalizedHeightMeters(c.height)}))
            .filter(c => c._h && c._h >= .4 && c._h <= 3.5)
            .sort((a, b) => a._h - b._h || a.name.localeCompare(b.name, 'es'));

        if (!rows.length) {
            el.innerHTML = '<div class="chart-empty height-empty">No hay alturas registradas.</div>';
            return;
        }

        const maxCm = Math.max(200, Math.ceil(Math.max(...rows.map(c => c._h * 100)) / 10) * 10 + 10);
        // Escala más compacta: se ven más personajes a la vez sin perder detalle.
        const plotHeight = Math.min(540, Math.max(420, Math.round(maxCm * 2.2)));
        const pxPerCm = plotHeight / maxCm;
        el.style.setProperty('--height-plot-px', `${plotHeight}px`);
        el.style.setProperty('--height-max-cm', String(maxCm));

        // La regla (cm) queda fija a la izquierda al desplazar; la cuadrícula
        // va dentro del área de personajes y se estira con ellos, sean cuantos sean.
        const lines = [];
        const labels = [];
        for (let cm = 0; cm <= maxCm; cm += 10) {
            const bottom = cm * pxPerCm;
            lines.push(`<div class="height-grid-line${cm % 50 === 0 ? ' major' : ''}" style="bottom:${bottom}px"></div>`);
            if (cm % 20 === 0) labels.push(`<span style="bottom:${bottom}px">${cm} cm</span>`);
        }
        const people = rows.map(c => heightPersonHtml(c, Math.round(c._h * 100 * pxPerCm))).join('');
        el.innerHTML = `<div class="height-axis" aria-hidden="true">${labels.join('')}</div>
            <div class="height-plot"><div class="height-grid">${lines.join('')}</div><div class="height-people">${people}</div></div>`;
        bindHeightPhotos();
    }

    function renderCharts() {
        if (chartsRendered) return;
        const classChart = $('#classChart');
        const raceChart = $('#raceChart');
        if (classChart) classChart.innerHTML = chartHtml(countBy('class'));
        if (raceChart) raceChart.innerHTML = chartHtml(countBy('race'));
        renderHeightChart();
        chartsRendered = true;
    }

    $('#heightChart')?.addEventListener('click', e => {
        const target = e.target.closest('[data-height-character]');
        if (!target) return;
        const c = characters.find(x => x.id === target.dataset.heightCharacter);
        if (c) openCharacter(c);
    });

    // ------------------------------------------------------------
    // Misiones públicas
    // ------------------------------------------------------------
    const missionList = $('#missionList');
    const missionSearch = $('#missionSearch');
    const missionEmpty = $('#missionEmpty');

    function formatDate(value) {
        if (!value) return 'Fecha no registrada';
        const date = new Date(`${value}T12:00:00`);
        return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-CL', {day: '2-digit', month: 'long', year: 'numeric'});
    }
    function missionEntry(m) {
        const participants = (m.participants || []).map(p => `
            <button type="button" class="participant-chip" data-participant-id="${esc(p.id)}" data-participant-version="${esc(p.versionId || '')}" title="${esc(p.reward || '')}">
                ${p.portrait ? `<img src="${esc(p.portrait)}" alt="">` : ''}
                <span><strong>${esc(p.name)}</strong>${p.class || p.level ? `<small>${esc([p.class, p.level ? `Nivel ${p.level}` : ''].filter(Boolean).join(' · '))}</small>` : ''}${p.reward ? `<small>${esc(p.reward)}</small>` : ''}</span>
            </button>`).join('');
        return `
            <article class="mission-entry" data-mission-search="${esc(normalize([m.name, m.type, m.state, ...(m.participants || []).map(p => p.name)].join(' ')))}">
                <div class="mission-top">
                    <div>
                        <h3>${esc(m.name)}</h3>
                        <p class="mission-meta">${esc(formatDate(m.date))}${m.type ? ` · ${esc(m.type)}` : ''}</p>
                    </div>
                    <span class="mission-status">${esc(m.state || 'Registrada')}</span>
                </div>
                ${m.description ? `<div class="mission-description">${esc(m.description)}</div>` : ''}
                ${m.generalReward ? `<div class="general-reward"><strong>Recompensa general:</strong> ${esc(m.generalReward)}</div>` : ''}
                ${m.rewardAmount ? `<div class="general-reward"><strong>Pago en la Banca:</strong> ${esc(Number(m.rewardAmount).toLocaleString('es-CL'))} ${esc(String(m.rewardCoin || 'po').toUpperCase())} ${m.rewardMode === 'total' ? 'en total, a repartir' : 'por personaje'}</div>` : ''}
                ${participants ? `<div class="participant-list">${participants}</div>` : '<p class="mission-meta">Sin participantes registrados.</p>'}
            </article>`;
    }
    function renderMissions() {
        if (!missionList) return;
        const q = normalize(missionSearch?.value || '');
        const visible = missions.filter(m => !q || normalize([m.name, m.type, m.state, m.description, m.generalReward, ...(m.participants || []).flatMap(p => [p.name, p.reward])].join(' ')).includes(q));
        missionList.innerHTML = visible.map(missionEntry).join('');
        if (missionEmpty) missionEmpty.hidden = visible.length > 0;
    }
    missionSearch?.addEventListener('input', renderMissions);
    missionList?.addEventListener('click', e => {
        const chip = e.target.closest('[data-participant-id]');
        if (!chip) return;
        const c = characters.find(c => c.id === chip.dataset.participantId);
        if (c) openCharacter(c);
    });

    // ------------------------------------------------------------
    // Admin modal / sesión
    // ------------------------------------------------------------
    const adminModal = $('#adminModal');
    const adminModalContent = $('#adminModalContent');
    function openAdminModal(html) {
        if (!adminModal || !adminModalContent) return;
        adminModalContent.innerHTML = html;
        adminModal.classList.add('open');
        adminModal.setAttribute('aria-hidden', 'false');
        setModalOpen(true);
    }
    // Antes de cerrar, el formulario abierto puede guardar su borrador.
    let adminModalBeforeClose = null;
    function closeAdminModal() {
        if (adminModalBeforeClose) {
            const before = adminModalBeforeClose;
            adminModalBeforeClose = null;
            try { before(); } catch (_) {}
        }
        adminModal?.classList.remove('open');
        adminModal?.setAttribute('aria-hidden', 'true');
        setModalOpen(false);
    }
    // Pulsar fuera del formulario ya NO lo cierra (se perdía todo lo escrito):
    // solo × , «Cancelar/Cerrar» o Esc. Fuera, la tarjeta se sacude como aviso.
    $$('[data-close-admin]').forEach(el => {
        if (el.classList.contains('modal-backdrop')) {
            el.addEventListener('click', () => {
                const card = adminModal?.querySelector('.admin-modal-card');
                if (!card) return;
                card.classList.remove('nudge');
                void card.offsetWidth;
                card.classList.add('nudge');
                showToast('Para cerrar usa × o «Cerrar». Lo escrito no se pierde.');
            });
        } else {
            el.addEventListener('click', closeAdminModal);
        }
    });

    $('#adminLogout')?.addEventListener('click', () => {
        // Cierra sesión con el formulario de la barra común (POST con token).
        if (window.favorLogout) window.favorLogout();
        else window.location.href = FAVOR_BASE + 'logout.php';
    });

    // ------------------------------------------------------------
    // Panel Admin
    // ------------------------------------------------------------
    $$('.admin-section-tab').forEach(btn => btn.addEventListener('click', () => {
        $$('.admin-section-tab').forEach(x => x.classList.toggle('active', x === btn));
        $$('[data-admin-content]').forEach(panel => {
            const active = panel.dataset.adminContent === btn.dataset.adminPanel;
            panel.hidden = !active;
            panel.classList.toggle('active', active);
        });
    }));

    const ADMIN_PROFILE_FIELDS = ['height','age','sex','race','raceType','class','str','dex','con','int','wis','cha','threat'];
    const ADMIN_STANDARD_STATES = ['Activo','Retirado','Muerto','Schrödinger'];

    const ADMIN_STANDARD_CLASSES = [
        '?',
        'Artífice',
        'Bárbaro',
        'Bardo',
        'Brujo',
        'Clérigo',
        'Druida',
        'Explorador',
        'Guerrero',
        'Hechicero',
        'Mago',
        'Monje',
        'Paladín',
        'Pícaro',
        'Multiclase',
        'Blood Hunter'
    ];

    const ADMIN_THREAT_LEVELS = [
        '?',
        'Simple',
        'Común',
        'Difícil',
        'Asking for BAN'
    ];
    let adminPage = 1;
    let adminFiltersReady = false;
    const ADMIN_FILTER_STORAGE_KEY = 'guildAdminFilters';

    function getAdminFilterState() {
        return {
            search: $('#adminCharacterSearch')?.value || '',
            player: $('#adminPlayerFilter')?.value || '',
            state: $('#adminStateFilter')?.value || '',
            className: $('#adminClassFilter')?.value || '',
            category: $('#adminCategoryFilter')?.value || '',
            sort: $('#adminSort')?.value || 'name-asc',
            missingImage: !!$('#adminMissingImage')?.checked,
            incomplete: !!$('#adminIncomplete')?.checked,
            pageSize: $('#adminPageSize')?.value || '24',
            page: adminPage
        };
    }

    function saveAdminFilterState() {
        if (!isAdmin) return;
        try {
            sessionStorage.setItem(ADMIN_FILTER_STORAGE_KEY, JSON.stringify(getAdminFilterState()));
        } catch (_) {}
    }

    function restoreAdminFilterState() {
        let saved = null;
        try {
            saved = JSON.parse(sessionStorage.getItem(ADMIN_FILTER_STORAGE_KEY) || 'null');
        } catch (_) {}
        if (!saved || typeof saved !== 'object') return;

        const setValue = (selector, value) => {
            const el = $(selector);
            if (!el || value === undefined || value === null) return;
            el.value = String(value);
        };

        setValue('#adminCharacterSearch', saved.search || '');
        setValue('#adminPlayerFilter', saved.player || '');
        setValue('#adminStateFilter', saved.state || '');
        setValue('#adminClassFilter', saved.className || '');
        setValue('#adminCategoryFilter', saved.category || '');
        setValue('#adminSort', saved.sort || 'name-asc');
        setValue('#adminPageSize', saved.pageSize || '24');

        if ($('#adminMissingImage')) $('#adminMissingImage').checked = !!saved.missingImage;
        if ($('#adminIncomplete')) $('#adminIncomplete').checked = !!saved.incomplete;

        const more = $('#adminMoreFilters');
        if (more && (saved.player || saved.state || saved.className || saved.category || saved.missingImage || saved.incomplete || (saved.sort && saved.sort !== 'name-asc'))) more.open = true;
        const savedPage = Number(saved.page);
        adminPage = Number.isFinite(savedPage) && savedPage > 0 ? savedPage : 1;
    }

    function isUnknownValue(value) {
        const raw = String(value ?? '').trim();
        if (!raw) return true;
        const n = normalize(raw);
        return ['?','??','???','-','—','n/a','na','desconocido','desconocida','sin registrar'].includes(n);
    }

    function hasCharacterImage(c) {
        return !!String(c?.portrait || c?.icon || '').trim();
    }

    function adminCompleteness(c) {
        const known = ADMIN_PROFILE_FIELDS.filter(field => !isUnknownValue(c?.[field])).length;
        return {known, total: ADMIN_PROFILE_FIELDS.length, complete: known === ADMIN_PROFILE_FIELDS.length};
    }

    function isIncompleteCharacter(c) {
        if (c?.category === 'NPC') return false; // a un NPC no le falta nada: sus datos son opcionales
        return !adminCompleteness(c).complete;
    }

    function adminStatusClass(state) {
        const n = normalize(state || '');
        if (n === 'activo' || n === 'vivo') return 'active';
        if (n === 'retirado') return 'retired';
        if (n === 'muerto') return 'dead';
        if (n === 'schrodinger') return 'schrodinger';
        return 'other';
    }

    function adminCharacterRow(c) {
        const completeness = adminCompleteness(c);
        const missingImage = !hasCharacterImage(c);
        const status = c.state || 'Sin estado';
        const thumb = c.thumb || c.portrait || c.icon;
        return `
            <div class="admin-row admin-character-row${isActiveCharacter(c) ? '' : ' is-inactive'}">
                ${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : '<div class="admin-thumb admin-thumb-empty" aria-hidden="true">✦</div>'}
                <div class="admin-row-main">
                    <div class="admin-row-titleline">
                        <h3>${esc(c.name)}</h3>
                        ${c.category === 'NPC' ? '<span class="admin-status-chip npc">NPC</span>' : ''}
                        <span class="admin-status-chip ${adminStatusClass(status)}">${esc(status)}</span>
                    </div>
                    <p>${c.category === 'NPC'
                        ? esc([normalize(c.player) === 'npc' || !c.player ? 'NPC del gremio' : `Ligado a ${c.player}`, ...[c.race, c.class].filter(x => !isUnknownValue(x))].join(' · '))
                        : `${esc(c.player || 'Sin jugador')} · ${esc(c.race || 'Sin raza')} · ${esc(c.class || 'Sin clase')}`}</p>
                    <div class="admin-row-notes">
                        ${missingImage ? '<span class="admin-warning-chip">Sin imagen</span>' : ''}
                        ${c.category === 'NPC' ? '<span class="admin-ok-chip">NPC · datos opcionales</span>' : !completeness.complete ? `<span class="admin-warning-chip">Datos ${completeness.known}/${completeness.total}</span>` : '<span class="admin-ok-chip">Ficha base completa</span>'}
                    </div>
                </div>
                <div class="admin-row-actions">
                    <button class="mini-button admin-edit-button" type="button" data-edit-character="${esc(c.id)}">Editar expediente</button>
                    <button class="mini-button" type="button" data-view-character="${esc(c.id)}">Ver expediente</button>
                    ${portraitDownloadLink(c, 'mini-button')}
                    ${portraitHistory(c).length ? `<button class="mini-button" type="button" data-image-history="${esc(c.id)}">Historial de imágenes (${portraitHistory(c).length})</button>` : ''}
                </div>
            </div>`;
    }

    function adminMissionRow(m) {
        return `
            <div class="admin-row">
                <div class="admin-thumb" style="display:grid;place-items:center;font-size:1.35rem">✒</div>
                <div><h3>${esc(m.name)}</h3><p>${esc(formatDate(m.date))} · ${(m.participants || []).length} participantes</p></div>
                <div class="admin-row-actions">
                    <button class="mini-button" type="button" data-edit-mission="${m.id}">Editar</button>
                    <button class="mini-button danger" type="button" data-delete-mission="${m.id}">Eliminar</button>
                </div>
            </div>`;
    }

    function fillAdminSelect(select, values) {
        if (!select) return;
        const first = select.querySelector('option');
        select.innerHTML = first ? first.outerHTML : '<option value="">Todos</option>';
        uniqueSorted(values).forEach(value => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });
    }

    function ensureAdminFiltersInitialized() {
        if (!isAdmin || adminFiltersReady) return;
        fillAdminSelect($('#adminPlayerFilter'), characters.map(c => c.player).filter(Boolean));
        fillAdminSelect($('#adminStateFilter'), characters.map(c => c.state).filter(Boolean));
        fillAdminSelect($('#adminClassFilter'), characters.map(c => c.class).filter(Boolean));
        restoreAdminFilterState();

        const rerender = () => {
            adminPage = 1;
            saveAdminFilterState();
            renderAdminCharacters();
        };
        $('#adminCharacterSearch')?.addEventListener('input', rerender);
        ['#adminPlayerFilter','#adminStateFilter','#adminClassFilter','#adminCategoryFilter','#adminSort','#adminMissingImage','#adminIncomplete','#adminPageSize']
            .forEach(sel => $(sel)?.addEventListener('change', rerender));
        $('#adminClearFilters')?.addEventListener('click', () => {
            const search = $('#adminCharacterSearch');
            if (search) search.value = '';
            ['#adminPlayerFilter','#adminStateFilter','#adminClassFilter','#adminCategoryFilter'].forEach(sel => { if ($(sel)) $(sel).value = ''; });
            if ($('#adminSort')) $('#adminSort').value = 'name-asc';
            if ($('#adminMissingImage')) $('#adminMissingImage').checked = false;
            if ($('#adminIncomplete')) $('#adminIncomplete').checked = false;
            if ($('#adminPageSize')) $('#adminPageSize').value = '24';
            adminPage = 1;
            try { sessionStorage.removeItem(ADMIN_FILTER_STORAGE_KEY); } catch (_) {}
            renderAdminCharacters();
            search?.focus();
        });
        $('#adminPagination')?.addEventListener('click', e => {
            const btn = e.target.closest('[data-admin-page]');
            if (!btn || btn.disabled) return;
            const next = Number(btn.dataset.adminPage);
            if (!Number.isFinite(next)) return;
            adminPage = next;
            saveAdminFilterState();
            renderAdminCharacters();
            $('#adminCharacterList')?.scrollIntoView({behavior:'smooth', block:'start'});
        });
        adminFiltersReady = true;
    }

    function renderAdminStats() {
        const el = $('#adminCharacterStats');
        if (!el) return;
        const countState = state => characters.filter(c => normalize(c.state) === normalize(state)).length;
        const stats = [
            ['Total', characters.length, 'Todos los expedientes', 'all'],
            ['Activos', characters.filter(isActiveCharacter).length, 'Personajes actuales', 'state:Activo'],
            ['Retirados', countState('Retirado'), 'Fuera de actividad', 'state:Retirado'],
            ['Muertos', countState('Muerto'), 'Archivo histórico', 'state:Muerto'],
            ['Schrödinger', countState('Schrödinger'), 'Estado incierto', 'state:Schrödinger'],
            ['NPC', characters.filter(c => (c.category || 'Personaje') === 'NPC').length, 'Expedientes no jugadores', 'npc'],
            ['Sin imagen', characters.filter(c => !hasCharacterImage(c)).length, 'Pendientes de retrato', 'noimage'],
            ['Incompletos', characters.filter(isIncompleteCharacter).length, 'Faltan datos base', 'incomplete'],
        ];
        el.innerHTML = stats.map(([label, value, note, filter]) => `
            <button class="admin-stat-card" type="button" data-quick-filter="${esc(filter)}" title="Mostrar: ${esc(label.toLowerCase())}">
                <span>${esc(label)}</span>
                <strong>${value}</strong>
                <small>${esc(note)}</small>
            </button>`).join('');
    }

    // Las cifras del resumen funcionan como filtros rápidos de la lista.
    $('#adminCharacterStats')?.addEventListener('click', e => {
        const card = e.target.closest('[data-quick-filter]');
        if (!card) return;
        $('#adminClearFilters')?.click();
        $('#adminCharacterSearch')?.blur(); // «Limpiar filtros» enfoca la búsqueda: en el móvil abría el teclado.
        const f = card.dataset.quickFilter;
        if (f.startsWith('state:')) {
            const select = $('#adminStateFilter');
            const option = [...(select?.options || [])].find(o => o.value && normalize(o.value) === normalize(f.slice(6)));
            if (option) { select.value = option.value; select.dispatchEvent(new Event('change')); }
        } else if (f === 'npc') {
            const select = $('#adminCategoryFilter');
            if (select) { select.value = 'NPC'; select.dispatchEvent(new Event('change')); }
        } else if (f === 'noimage' || f === 'incomplete') {
            const box = $(f === 'noimage' ? '#adminMissingImage' : '#adminIncomplete');
            if (box) { box.checked = true; box.dispatchEvent(new Event('change')); }
        }
        if (f !== 'all') { const more = $('#adminMoreFilters'); if (more) more.open = true; }
        $('#adminCharacterList')?.scrollIntoView({behavior: 'smooth', block: 'start'});
    });

    function filteredAdminCharacters() {
        const q = normalize($('#adminCharacterSearch')?.value || '');
        const player = $('#adminPlayerFilter')?.value || '';
        const state = $('#adminStateFilter')?.value || '';
        const cls = $('#adminClassFilter')?.value || '';
        const category = $('#adminCategoryFilter')?.value || '';
        const missingImage = !!$('#adminMissingImage')?.checked;
        const incomplete = !!$('#adminIncomplete')?.checked;
        const sort = $('#adminSort')?.value || 'name-asc';

        const rows = characters.filter(c => {
            if (player && c.player !== player) return false;
            if (state && c.state !== state) return false;
            if (cls && c.class !== cls) return false;
            if (category && (c.category || 'Personaje') !== category) return false;
            if (missingImage && hasCharacterImage(c)) return false;
            if (incomplete && !isIncompleteCharacter(c)) return false;
            if (!q) return true;
            return normalize([c.name,c.shortName,c.player,c.handle,c.race,c.raceType,c.class,c.state,c.threat,c.category].join(' ')).includes(q);
        });

        const byText = (a, b, field) => String(a[field] || '').localeCompare(String(b[field] || ''), 'es', {sensitivity:'base'});
        rows.sort((a,b) => {
            if (sort === 'name-desc') return byText(b,a,'name');
            if (sort === 'player') return byText(a,b,'player') || byText(a,b,'name');
            if (sort === 'state') return byText(a,b,'state') || byText(a,b,'name');
            if (sort === 'updated') return String(b.updated || '').localeCompare(String(a.updated || '')) || byText(a,b,'name');
            return byText(a,b,'name');
        });
        return rows;
    }

    function renderAdminPagination(totalRows, pageSize) {
        const el = $('#adminPagination');
        if (!el) return;
        if (!Number.isFinite(pageSize) || totalRows <= pageSize) {
            el.innerHTML = '';
            return;
        }
        const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
        adminPage = Math.min(Math.max(1, adminPage), totalPages);
        const start = Math.max(1, adminPage - 2);
        const end = Math.min(totalPages, start + 4);
        const first = Math.max(1, end - 4);
        const nums = [];
        for (let page = first; page <= end; page++) {
            nums.push(`<button type="button" data-admin-page="${page}" class="${page === adminPage ? 'current' : ''}">${page}</button>`);
        }
        el.innerHTML = `
            <button type="button" data-admin-page="${adminPage - 1}" ${adminPage <= 1 ? 'disabled' : ''}>‹ Anterior</button>
            ${nums.join('')}
            <button type="button" data-admin-page="${adminPage + 1}" ${adminPage >= totalPages ? 'disabled' : ''}>Siguiente ›</button>
            <span>Página ${adminPage} de ${totalPages}</span>`;
    }

    function renderAdminCharacters() {
        if (!isAdmin) return;
        ensureAdminFiltersInitialized();
        renderAdminStats();
        const charList = $('#adminCharacterList');
        if (!charList) return;

        const rows = filteredAdminCharacters();
        const pageValue = $('#adminPageSize')?.value || '24';
        const pageSize = pageValue === 'all' ? Infinity : Math.max(1, Number(pageValue) || 24);
        const totalPages = Number.isFinite(pageSize) ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
        adminPage = Math.min(Math.max(1, adminPage), totalPages);
        const visible = Number.isFinite(pageSize) ? rows.slice((adminPage - 1) * pageSize, adminPage * pageSize) : rows;

        charList.innerHTML = visible.map(adminCharacterRow).join('');
        const empty = $('#adminCharacterEmpty');
        if (empty) empty.hidden = rows.length > 0;
        const count = $('#adminCharacterCount');
        if (count) count.textContent = `${rows.length} de ${characters.length} ${rows.length === 1 ? 'expediente' : 'expedientes'}`;
        renderAdminPagination(rows.length, pageSize);
    }

    function renderAdminLists() {
        if (!isAdmin) return;
        renderAdminCharacters();
        const missionAdminList = $('#adminMissionList');
        if (missionAdminList) missionAdminList.innerHTML = missions.length ? missions.map(adminMissionRow).join('') : '<div class="notice-sheet">Todavía no hay misiones registradas.</div>';
        loadMissionDrafts();
    }

    function resolvePortraitPreview(value) {
        return resolveAssetSrc(value);
    }

    function characterEditForm(c = null) {
        const isNew = !c;
        const model = c || {
            id:'', playerId:'', player:'', shortName:'', name:'', portrait:'', icon:'', description:'', biography:'',
            height:'', age:'', sex:'', race:'', raceType:'', class:'?', level:'', feats:'', threat:'?', state:'Activo', category:'Personaje',
            str:'', dex:'', con:'', int:'', wis:'', cha:''
        };
        const field = (label, name, value = '', type = 'text') => `<div class="form-field"><label>${esc(label)}</label><input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}"></div>`;
        const states = [...ADMIN_STANDARD_STATES];
        if (model.state && !states.includes(model.state)) states.push(model.state);
        const preview = model.portrait || model.icon || '';
        const playerOptions = players.map(p => `<option value="${esc(p.id)}" ${model.playerId === p.id ? 'selected' : ''}>${esc(p.name)}${p.active ? '' : ' · inactivo'}</option>`).join('');
        return `
            <h2 id="adminModalTitle">${isNew ? 'Nuevo expediente' : 'Editar expediente'}</h2>
            <p>${isNew ? 'Crea el personaje en la Banca y su ficha del Archivo al mismo tiempo.' : `${esc(model.name)} · Los cambios se guardan directamente en MySQL.`}</p>
            <form class="admin-form" id="characterEditForm" data-id="${esc(model.id)}" enctype="multipart/form-data">
                <div class="admin-edit-summary">
                    <div class="admin-portrait-preview" id="adminPortraitPreview">
                        ${preview ? `<img src="${esc(preview)}" alt="Vista previa de ${esc(model.name)}">` : '<span>Sin imagen</span>'}
                    </div>
                    <div>
                        <strong>${isNew ? 'Retrato del personaje' : esc(model.player || 'Jugador no registrado')}</strong>
                        <p>Selecciona o arrastra un JPG, PNG o WebP. La web lo enviará sola al servidor y guardará su ruta.</p>
                        ${!isNew && model.versionesDisponibles ? '<p class="help-text">Al cambiar el retrato y guardar, la imagen anterior se conservará en el historial.</p>' : ''}
                    </div>
                </div>

                ${isNew ? '' : portraitHistoryButton(model)}

                <label class="portrait-upload-zone" id="portraitUploadZone" for="adminPortraitFile">
                    <input id="adminPortraitFile" name="portraitFile" type="file" accept="image/jpeg,image/png,image/webp" hidden>
                    <span class="portrait-upload-icon">✦</span>
                    <strong id="portraitUploadTitle">${preview ? 'Cambiar retrato' : 'Seleccionar retrato'}</strong>
                    <span id="portraitUploadText">Haz clic aquí o arrastra la imagen. Máximo 12 MB.</span>
                </label>

                <div class="form-grid">
                    ${isNew ? `<div class="form-field"><label>Jugador</label><select name="playerId" required><option value="">Selecciona un jugador…</option>${playerOptions}</select></div>` : ''}
                    ${field('Nombre corto', 'shortName', model.shortName)}
                    ${field('Nombre completo', 'name', model.name)}
                    <div class="form-field"><label>Altura (m)</label><input name="height" type="number" min="0" step="0.01" value="${esc(model.height)}"></div>
                    ${field('Edad', 'age', model.age)}
                    ${field('Sexo', 'sex', model.sex)}
                    ${field('Raza', 'race', model.race)}
                    ${field('Tipo de raza', 'raceType', model.raceType)}
                    <div class="form-field"><label>Clase</label><select name="class">${(() => {
                        const values = [...ADMIN_STANDARD_CLASSES];
                        if (model.class && !values.includes(model.class)) values.push(model.class);
                        return values.map(v => `<option value="${esc(v)}" ${model.class === v ? 'selected' : ''}>${esc(v)}${!ADMIN_STANDARD_CLASSES.includes(v) ? ' · valor anterior' : ''}</option>`).join('');
                    })()}</select></div>
                    ${field('Nivel', 'level', model.level, 'number')}
                    ${field('Dotes', 'feats', model.feats, 'number')}
                    <div class="form-field"><label>Nivel de amenaza</label><select name="threat">${(() => {
                        const values = [...ADMIN_THREAT_LEVELS];
                        if (model.threat && !values.includes(model.threat)) values.push(model.threat);
                        return values.map(v => `<option value="${esc(v)}" ${model.threat === v ? 'selected' : ''}>${esc(v)}${!ADMIN_THREAT_LEVELS.includes(v) ? ' · valor anterior' : ''}</option>`).join('');
                    })()}</select></div>
                    <div class="form-field"><label>Estado</label><select name="state">${states.map(v => `<option value="${esc(v)}" ${model.state === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
                    <div class="form-field"><label>Tipo de expediente</label><select name="category"><option value="Personaje" ${model.category !== 'NPC' ? 'selected' : ''}>Personaje</option><option value="NPC" ${model.category === 'NPC' ? 'selected' : ''}>NPC</option></select><span class="help-text">Puedes cambiar un expediente existente, como Lustia, de Personaje a NPC sin perder sus datos. En un NPC todos los datos son opcionales: lo que quede vacío o en «?» no se muestra en su expediente.</span></div>
                </div>
                <div class="form-grid three">
                    ${field('FUE', 'str', model.str, 'number')}${field('DES', 'dex', model.dex, 'number')}${field('CON', 'con', model.con, 'number')}
                    ${field('INT', 'int', model.int, 'number')}${field('SAB', 'wis', model.wis, 'number')}${field('CAR', 'cha', model.cha, 'number')}
                </div>
                <details class="admin-advanced-path">
                    <summary>Ruta manual de imagen (opcional)</summary>
                    <div class="form-field"><label>Ruta del retrato</label><input id="adminPortraitInput" name="portrait" value="${esc(model.portrait)}" placeholder="media/characters/jugador/personaje.webp"><span class="help-text">Solo hace falta si quieres conservar o escribir una ruta manual. Una imagen subida tiene prioridad.</span></div>
                </details>
                <div class="form-field"><label>Descripción corta</label><textarea name="description">${esc(model.description)}</textarea></div>
                <div class="form-field"><label>Biografía / notas del archivo</label><textarea name="biography">${esc(model.biography)}</textarea></div>
                ${isNew ? '' : `<div class="admin-danger-zone">
                    <div><strong>Zona delicada</strong><span>Quitar el perfil lo saca de Archivos del Gremio, pero no borra el personaje ni su dinero de la Banca.</span></div>
                    <button type="button" class="mini-button danger" data-remove-character="${esc(model.id)}">Quitar del archivo</button>
                </div>`}
                <div class="form-actions"><button type="button" class="ink-button subtle" data-modal-cancel>Cancelar</button><button class="ink-button" type="submit">${isNew ? 'Crear personaje' : 'Guardar expediente'}</button></div>
            </form>`;
    }

    function bindPortraitUpload() {
        const input = $('#adminPortraitFile');
        const zone = $('#portraitUploadZone');
        const routeInput = $('#adminPortraitInput');
        const box = $('#adminPortraitPreview');
        const title = $('#portraitUploadTitle');
        const text = $('#portraitUploadText');
        if (!input || !zone || !box) return;

        let objectUrl = '';
        const previewFile = file => {
            if (!file) return;
            if (!/^image\/(jpeg|png|webp)$/i.test(file.type || '')) {
                showToast('Usa una imagen JPG, PNG o WebP.', true);
                input.value = '';
                return;
            }
            if (file.size > 12 * 1024 * 1024) {
                showToast('La imagen supera el máximo de 12 MB.', true);
                input.value = '';
                return;
            }
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = URL.createObjectURL(file);
            box.innerHTML = `<img src="${esc(objectUrl)}" alt="Vista previa del retrato">`;
            if (title) title.textContent = 'Retrato listo para subir';
            if (text) text.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
        };

        input.addEventListener('change', () => previewFile(input.files?.[0]));
        ['dragenter','dragover'].forEach(type => zone.addEventListener(type, e => {
            e.preventDefault();
            zone.classList.add('dragging');
        }));
        ['dragleave','drop'].forEach(type => zone.addEventListener(type, e => {
            e.preventDefault();
            zone.classList.remove('dragging');
        }));
        zone.addEventListener('drop', e => {
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            try {
                const transfer = new DataTransfer();
                transfer.items.add(file);
                input.files = transfer.files;
            } catch (_) {}
            previewFile(file);
        });

        const updateRoutePreview = () => {
            if (input.files?.length) return;
            const src = resolvePortraitPreview(routeInput?.value || '');
            if (!src) {
                box.innerHTML = '<span>Sin imagen</span>';
                return;
            }
            box.innerHTML = `<img src="${esc(src)}" alt="Vista previa">`;
            const img = $('img', box);
            img?.addEventListener('error', () => { box.innerHTML = '<span>No se pudo cargar</span>'; }, {once:true});
        };
        routeInput?.addEventListener('input', updateRoutePreview);
    }

    function bindNewCharacterNameSync() {
        const form = $('#characterEditForm');
        if (!form || form.dataset.id) return;
        const shortName = $('[name="shortName"]', form);
        const fullName = $('[name="name"]', form);
        let shortTouched = false;
        shortName?.addEventListener('input', () => { shortTouched = true; });
        fullName?.addEventListener('input', () => {
            if (!shortTouched && shortName) shortName.value = fullName.value.trim().split(/\s+/)[0] || '';
        });
    }

    function openCharacterAdminForm(c = null, opciones = {}) {
        openAdminModal(characterEditForm(c));
        $('[data-modal-cancel]')?.addEventListener('click', closeAdminModal);
        bindPortraitUpload();
        bindNewCharacterNameSync();
        $('#characterEditForm')?.addEventListener('submit', async ev => {
            ev.preventDefault();
            const form = ev.currentTarget;
            const submit = $('button[type="submit"]', form);
            const fd = new FormData(form);
            fd.set('action', 'save_character');
            if (c?.id) fd.set('id', c.id); else fd.delete('id');
            if (submit) {
                submit.disabled = true;
                submit.textContent = c ? 'Guardando…' : 'Creando…';
            }
            try {
                const data = await postForm(fd);
                saveAdminFilterState();
                showToast(data.message || (c ? 'Expediente actualizado.' : 'Personaje creado.'));
                if (opciones.volverAlFolio && c?.id) {
                    // Desde el expediente: al recargar se vuelve a abrir el mismo folio.
                    history.replaceState(null, '', `${location.pathname}${location.search}#personaje=${encodeURIComponent(c.id)}`);
                } else {
                    sessionStorage.setItem('guildReturnView', 'admin');
                }
                location.reload();
            } catch (err) {
                showToast(err.message, true);
                if (submit) {
                    submit.disabled = false;
                    submit.textContent = c ? 'Guardar expediente' : 'Crear personaje';
                }
            }
        });
    }

    $('#newCharacter')?.addEventListener('click', () => openCharacterAdminForm(null));

    // NPC rápido: nombre e imagen (y, si se quiere, una línea y a quién está ligado).
    // Usa el mismo guardado que el formulario completo; lo demás se puede añadir después.
    function npcQuickForm() {
        const npcGroup = players.find(p => ['npc','npcs'].includes(normalize(p.name)));
        const special = ['npc','npcs','muertos','personajes fuera'];
        const options = players.filter(p => p.active && !special.includes(normalize(p.name)))
            .map(p => `<option value="${esc(p.id)}">NPC de ${esc(p.name)}</option>`).join('');
        return `
            <h2 id="adminModalTitle">Nuevo NPC</h2>
            <p>Basta con el nombre y la imagen. Los demás datos son opcionales y se pueden añadir después con «Editar expediente».</p>
            <form class="admin-form npc-quick-form" id="npcQuickForm" enctype="multipart/form-data">
                <div class="admin-edit-summary">
                    <div class="admin-portrait-preview" id="adminPortraitPreview"><span>Sin imagen</span></div>
                    <div>
                        <strong>Imagen del NPC</strong>
                        <p>Selecciona o arrastra un JPG, PNG o WebP (máximo 12 MB).</p>
                    </div>
                </div>
                <label class="portrait-upload-zone" id="portraitUploadZone" for="adminPortraitFile">
                    <input id="adminPortraitFile" name="portraitFile" type="file" accept="image/jpeg,image/png,image/webp" hidden>
                    <span class="portrait-upload-icon">✦</span>
                    <strong id="portraitUploadTitle">Seleccionar imagen</strong>
                    <span id="portraitUploadText">Haz clic aquí o arrastra la imagen.</span>
                </label>
                <div class="form-grid">
                    <div class="form-field"><label>Nombre</label><input name="name" required maxlength="150" autocomplete="off"></div>
                    <div class="form-field"><label>Ligado a</label><select name="playerId" ${npcGroup ? '' : 'required'}>
                        ${npcGroup ? `<option value="${esc(npcGroup.id)}">Nadie (NPC del gremio)</option>` : '<option value="">Elige un jugador…</option>'}
                        ${options}
                    </select></div>
                </div>
                <div class="form-field"><label>Una línea sobre el NPC (opcional)</label><input name="description" maxlength="255" placeholder="Tabernero de La Bandera Rota, debe favores a Jack…"></div>
                <input type="hidden" name="category" value="NPC">
                <input type="hidden" name="state" value="Activo">
                <input type="hidden" name="class" value="">
                <input type="hidden" name="threat" value="">
                <div class="form-actions"><button type="button" class="ink-button subtle" data-modal-cancel>Cancelar</button><button class="ink-button" type="submit">Crear NPC</button></div>
            </form>`;
    }
    function openNpcQuickForm() {
        openAdminModal(npcQuickForm());
        $('[data-modal-cancel]')?.addEventListener('click', closeAdminModal);
        bindPortraitUpload();
        $('#npcQuickForm')?.addEventListener('submit', async ev => {
            ev.preventDefault();
            const form = ev.currentTarget;
            const submit = $('button[type="submit"]', form);
            const fd = new FormData(form);
            fd.set('action', 'save_character');
            fd.set('shortName', String(fd.get('name') || '').trim());
            if (submit) { submit.disabled = true; submit.textContent = 'Creando…'; }
            try {
                const data = await postForm(fd);
                saveAdminFilterState();
                showToast(data.message || 'NPC creado.');
                sessionStorage.setItem('guildReturnView', 'admin');
                location.reload();
            } catch (err) {
                showToast(err.message, true);
                if (submit) { submit.disabled = false; submit.textContent = 'Crear NPC'; }
            }
        });
    }
    $('#newNpc')?.addEventListener('click', openNpcQuickForm);

    $('#adminCharacterList')?.addEventListener('click', e => {
        const view = e.target.closest('[data-view-character]');
        if (view) {
            const c = characters.find(x => x.id === view.dataset.viewCharacter);
            if (c) openCharacter(c);
            return;
        }
        const edit = e.target.closest('[data-edit-character]');
        if (!edit) return;
        const c = characters.find(x => x.id === edit.dataset.editCharacter);
        if (c) openCharacterAdminForm(c);
    });

    adminModalContent?.addEventListener('click', async e => {
        const remove = e.target.closest('[data-remove-character]');
        if (!remove) return;
        const c = characters.find(x => x.id === remove.dataset.removeCharacter);
        if (!c) return;
        const ok = confirm(`¿Quitar a ${c.name} de Archivos del Gremio?\n\nEsto NO lo borrará de la Banca. Solo elimina su PersonajePerfil.`);
        if (!ok) return;
        try {
            const data = await post({action: 'remove_character_profile', id: c.id});
            showToast(data.message || 'Expediente quitado del archivo.');
            location.reload();
        } catch (err) { showToast(err.message, true); }
    });

    // ------------------------------------------------------------
    // Registro de misiones: formulario, borradores y filtros
    // ------------------------------------------------------------
    // Copia de seguridad en este navegador por si se corta la red o se cierra
    // la página antes de que el borrador llegue al servidor.
    const DRAFT_LOCAL_KEY = 'guildMissionDraftLocal';
    let missionDrafts = [];
    let missionFormDirty = false;

    function readLocalDraft() {
        try { return JSON.parse(localStorage.getItem(DRAFT_LOCAL_KEY) || 'null'); } catch (_) { return null; }
    }
    function writeLocalDraft(value) {
        try {
            if (value) localStorage.setItem(DRAFT_LOCAL_KEY, JSON.stringify(value));
            else localStorage.removeItem(DRAFT_LOCAL_KEY);
        } catch (_) {}
    }
    function draftHasContent(d) {
        if (!d) return false;
        return ['name', 'type', 'description', 'generalReward'].some(k => String(d[k] || '').trim() !== '')
            || (Array.isArray(d.participants) && d.participants.length > 0);
    }
    function formatDraftDate(value, ts = 0) {
        const d = ts ? new Date(ts * 1000) : new Date(String(value || '').replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return String(value || '');
        return d.toLocaleString('es-CL', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
    }
    function nowTime() {
        return new Date().toLocaleTimeString('es-CL', {hour: '2-digit', minute: '2-digit'});
    }

    function upsertDraft(draft) {
        missionDrafts = [draft, ...missionDrafts.filter(d => d.id !== draft.id)];
        renderMissionDrafts();
    }
    function removeDraft(id) {
        missionDrafts = missionDrafts.filter(d => d.id !== id);
        renderMissionDrafts();
    }

    async function loadMissionDrafts() {
        if (!$('#missionDrafts')) return;
        const local = readLocalDraft();
        if (local && draftHasContent(local.data)) {
            try {
                await post({action: 'save_mission_draft', draftId: local.draftId || 0, missionId: local.missionId || 0, data: local.data});
                writeLocalDraft(null);
            } catch (_) { /* se reintenta la próxima vez */ }
        }
        try {
            const data = await post({action: 'list_mission_drafts'});
            missionDrafts = Array.isArray(data.drafts) ? data.drafts : [];
        } catch (_) {
            missionDrafts = [];
        }
        renderMissionDrafts();
    }

    function renderMissionDrafts() {
        const box = $('#missionDrafts');
        const list = $('#missionDraftsList');
        if (!box || !list) return;
        box.hidden = missionDrafts.length === 0;
        const count = $('#missionDraftsCount');
        if (count) count.textContent = String(missionDrafts.length);
        list.innerHTML = missionDrafts.map(d => {
            const m = d.missionId ? missions.find(x => Number(x.id) === Number(d.missionId)) : null;
            const parts = Array.isArray(d.data?.participants) ? d.data.participants.length : 0;
            const kind = m ? `Cambios sin guardar de «${esc(m.name)}»` : 'Misión nueva';
            return `
                <div class="mission-draft-row">
                    <div class="mission-draft-text">
                        <strong>${esc(d.name || d.data?.name || 'Misión sin nombre')}</strong>
                        <small>${kind} · ${parts} ${parts === 1 ? 'participante' : 'participantes'} · ${esc(formatDraftDate(d.updated, d.ts))}${d.author ? ' · ' + esc(d.author) : ''}</small>
                    </div>
                    <div class="mission-draft-actions">
                        <button type="button" class="ink-button" data-continue-draft="${d.id}">Continuar</button>
                        <button type="button" class="ink-button subtle" data-discard-draft="${d.id}">Descartar</button>
                    </div>
                </div>`;
        }).join('');
    }

    $('#missionDraftsList')?.addEventListener('click', async e => {
        const cont = e.target.closest('[data-continue-draft]');
        if (cont) {
            const d = missionDrafts.find(x => String(x.id) === cont.dataset.continueDraft);
            if (!d) return;
            const m = d.missionId ? missions.find(x => Number(x.id) === Number(d.missionId)) : null;
            openMissionEditor(m || null, d);
            return;
        }
        const del = e.target.closest('[data-discard-draft]');
        if (del) {
            const d = missionDrafts.find(x => String(x.id) === del.dataset.discardDraft);
            if (!d || !confirm(`¿Descartar el borrador «${d.name || 'Misión sin nombre'}»? Se borra lo escrito en él.`)) return;
            try {
                await post({action: 'delete_mission_draft', draftId: d.id});
                removeDraft(d.id);
                showToast('Borrador descartado.');
            } catch (err) { showToast(err.message, true); }
        }
    });

    function missionForm(mission, draft = null) {
        const players = uniqueSorted(characters.map(c => c.player));
        const isEdit = Number(mission.id) > 0;
        return `
            <h2 id="adminModalTitle">${isEdit ? 'Editar misión' : 'Nueva misión'}</h2>
            <p>El registro guarda una copia del nombre, clase y nivel que tenía cada personaje al participar.</p>
            ${draft ? `<p class="draft-banner">✎ Continúas un borrador guardado el ${esc(formatDraftDate(draft.updated, draft.ts))}</p>` : ''}
            <form class="admin-form" id="missionEditForm" data-id="${Number(mission.id) || 0}">
                <div class="form-grid">
                    <div class="form-field"><label>Nombre de la misión</label><input name="name" value="${esc(mission.name)}" required></div>
                    <div class="form-field"><label>Fecha</label><input name="date" type="date" value="${esc(mission.date)}"></div>
                    <div class="form-field"><label>Tipo</label><input name="type" value="${esc(mission.type)}" placeholder="Investigación, combate, rescate…"></div>
                    <div class="form-field"><label>Estado</label><select name="state">${['Publicada','En curso','Completada','Fallida','Cancelada'].map(v => `<option ${mission.state === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
                    <div class="form-field full"><label>Recompensa general</label><input name="generalReward" value="${esc(mission.generalReward)}" placeholder="200 po por aventurero, objeto mágico…"></div>
                    <div class="form-field full"><label>Recompensa en monedas (se paga en la Banca)</label>
                        <div class="reward-coins">
                            <input name="rewardAmount" type="number" min="0" max="10000000" step="1" inputmode="numeric" value="${mission.rewardAmount ? Number(mission.rewardAmount) : ''}" placeholder="Ej.: 200" aria-label="Cantidad">
                            <select name="rewardCoin" aria-label="Moneda">${[['po','PO'],['pl','PL'],['pc','PC']].map(([v, t]) => `<option value="${v}" ${(mission.rewardCoin || 'po') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
                            <select name="rewardMode" aria-label="Reparto">${[['personaje','por personaje'],['total','total a repartir']].map(([v, t]) => `<option value="${v}" ${(mission.rewardMode || 'personaje') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
                        </div>
                        <p class="help-text">Al guardar la misión como «Completada» cada participante la recibe una sola vez en su historial. Vacío = sin pago automático.</p>
                    </div>
                    <div class="form-field full"><label>Descripción</label><textarea name="description">${esc(mission.description)}</textarea></div>
                </div>

                <section class="participant-selector">
                    <div class="participant-selector-head">
                        <div>
                            <label for="participantPlayerFilter">Añadir participantes</label>
                            <p>Filtra por jugador y por estado. Toca un personaje para añadirlo o quitarlo.</p>
                        </div>
                        <select id="participantPlayerFilter">
                            <option value="">Todos los jugadores</option>
                            ${players.map(player => `<option value="${esc(player)}">${esc(player)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="participant-filters">
                        <div class="participant-state-filter" role="group" aria-label="Estado del personaje">
                            <button type="button" data-participant-state="active">Activos <b></b></button>
                            <button type="button" data-participant-state="inactive">No activos <b></b></button>
                            <button type="button" data-participant-state="all">Todos <b></b></button>
                        </div>
                        <label class="participant-search"><span aria-hidden="true">⌕</span><input type="search" id="participantSearch" placeholder="Buscar personaje…" autocomplete="off" aria-label="Buscar personaje"></label>
                    </div>
                    <div class="participant-picker" id="participantPicker"></div>
                </section>

                <section class="selected-participants-block">
                    <div class="selected-participants-title">
                        <label>Participantes seleccionados</label>
                        <span id="participantSelectedCount">0</span>
                    </div>
                    <div class="participant-selected" id="participantSelected"></div>
                </section>

                <div class="form-actions mission-form-actions">
                    <span class="draft-status" id="missionDraftStatus" aria-live="polite">${draft ? 'Borrador guardado' : 'Se guarda como borrador mientras escribes.'}</span>
                    <button type="button" class="ink-button subtle draft-discard" id="missionDraftDiscard" ${draft ? '' : 'hidden'}>Descartar borrador</button>
                    <button type="button" class="ink-button subtle" data-modal-cancel>Cerrar</button>
                    <button class="ink-button" type="submit">Guardar misión</button>
                </div>
            </form>`;
    }

    function bindMissionForm(mission, draft = null, reuseDraftId = 0) {
        const form = $('#missionEditForm');
        if (!form) return;
        $('[data-modal-cancel]')?.addEventListener('click', closeAdminModal);

        const missionId = Number(mission?.id || 0);
        const selected = new Map((mission?.participants || []).map(p => [p.id, {
            id: p.id,
            reward: p.reward || '',
            notes: p.notes || ''
        }]));
        const filter = $('#participantPlayerFilter', form);
        const search = $('#participantSearch', form);
        const picker = $('#participantPicker', form);
        const selectedBox = $('#participantSelected', form);
        const count = $('#participantSelectedCount', form);
        const statusEl = $('#missionDraftStatus', form);
        const discardBtn = $('#missionDraftDiscard', form);
        let stateFilter = 'active';
        try { stateFilter = sessionStorage.getItem('guildParticipantState') || 'active'; } catch (_) {}
        try { if (filter) filter.value = sessionStorage.getItem('guildParticipantPlayer') || ''; } catch (_) {}
        if (filter && ![...filter.options].some(o => o.value === filter.value)) filter.value = '';

        function syncSelectedInputs() {
            $$('[data-selected-participant]', selectedBox).forEach(row => {
                const id = row.dataset.selectedParticipant;
                const item = selected.get(id);
                if (!item) return;
                item.reward = $('[data-selected-reward]', row)?.value || '';
                item.notes = $('[data-selected-notes]', row)?.value || '';
            });
        }

        function matchesState(c) {
            if (stateFilter === 'all') return true;
            return (stateFilter === 'active') === isActiveCharacter(c);
        }

        function renderPicker() {
            if (!picker) return;
            const player = filter?.value || '';
            const q = normalize(search?.value || '');
            const pool = characters.filter(c => !player || c.player === player);
            const active = pool.filter(isActiveCharacter).length;
            const counts = {active, inactive: pool.length - active, all: pool.length};
            $$('[data-participant-state]', form).forEach(btn => {
                const on = btn.dataset.participantState === stateFilter;
                btn.classList.toggle('active', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                const b = $('b', btn);
                if (b) b.textContent = String(counts[btn.dataset.participantState] ?? 0);
            });
            const available = pool
                .filter(matchesState)
                .filter(c => !q || normalize(`${c.name} ${c.player} ${c.class || ''}`).includes(q));
            if (!available.length) {
                picker.innerHTML = `<div class="participant-picker-empty">${pool.length ? 'Ningún personaje coincide con el filtro.' : 'Ese jugador no tiene personajes en los archivos.'}</div>`;
                return;
            }
            picker.innerHTML = available.map(c => {
                const chosen = selected.has(c.id);
                const inactive = !isActiveCharacter(c);
                const sub = [player ? '' : c.player, c.class || 'Sin clase'].filter(Boolean).join(' · ');
                return `
                    <button type="button" class="participant-pick-card ${chosen ? 'chosen' : ''}${inactive ? ' is-inactive' : ''}" data-pick-participant="${esc(c.id)}" aria-pressed="${chosen ? 'true' : 'false'}">
                        <span class="participant-pick-portrait">${(c.thumb || c.portrait) ? `<img src="${esc(c.thumb || c.portrait)}" alt="" loading="lazy">` : '✦'}</span>
                        <span><strong>${esc(c.name)}</strong><small>${esc(sub)}${inactive ? ` · <em>${esc(c.state || 'Inactivo')}</em>` : ''}</small></span>
                        <b>${chosen ? 'Quitar' : 'Añadir'}</b>
                    </button>`;
            }).join('');
        }

        function renderSelected() {
            if (!selectedBox) return;
            syncSelectedInputs();
            const items = [...selected.values()].map(p => ({...p, character: characters.find(c => c.id === p.id)})).filter(x => x.character);
            if (count) count.textContent = String(items.length);
            selectedBox.innerHTML = items.length ? items.map(({id, reward, notes, character: c}) => `
                <div class="participant-selected-row" data-selected-participant="${esc(id)}">
                    <div class="participant-selected-person">
                        <span class="participant-pick-portrait">${(c.thumb || c.portrait) ? `<img src="${esc(c.thumb || c.portrait)}" alt="" loading="lazy">` : '✦'}</span>
                        <span><strong>${esc(c.name)}</strong><small>${esc(c.player)} · ${esc(c.class || 'Sin clase')}</small></span>
                    </div>
                    <input type="text" data-selected-reward placeholder="Recompensa individual" value="${esc(reward)}">
                    <input type="text" data-selected-notes placeholder="Notas" value="${esc(notes)}">
                    <button type="button" class="participant-remove" data-remove-participant="${esc(id)}" aria-label="Quitar a ${esc(c.name)}">×</button>
                </div>`).join('') : '<div class="participant-picker-empty">Todavía no has añadido participantes.</div>';
        }

        // ---- Borrador automático ----
        let draftId = draft?.id || reuseDraftId || 0;
        let saving = false;
        let again = false;
        let timer = null;

        function snapshot() {
            syncSelectedInputs();
            const data = Object.fromEntries(new FormData(form).entries());
            data.participants = [...selected.values()];
            return data;
        }
        function setStatus(text, bad = false) {
            if (!statusEl) return;
            statusEl.textContent = text;
            statusEl.classList.toggle('bad', bad);
        }

        let lastSaved = '';
        async function saveDraft() {
            clearTimeout(timer);
            timer = null;
            const data = snapshot();
            const json = JSON.stringify(data);
            if (json === lastSaved) { missionFormDirty = false; return; }
            if (!draftId && !draftHasContent(data)) { missionFormDirty = false; writeLocalDraft(null); return; }
            writeLocalDraft({draftId, missionId, data, t: Date.now()});
            if (saving) { again = true; return; }
            saving = true;
            setStatus('Guardando borrador…');
            try {
                const r = await post({action: 'save_mission_draft', draftId, missionId, data});
                draftId = r.draft.id;
                lastSaved = json;
                missionFormDirty = false;
                writeLocalDraft(null);
                upsertDraft(r.draft);
                setStatus(`Borrador guardado · ${nowTime()}`);
                if (discardBtn) discardBtn.hidden = false;
            } catch (_) {
                setStatus('Sin conexión: el borrador queda en este navegador y se subirá después.', true);
            } finally {
                saving = false;
                if (again) { again = false; saveDraft(); }
            }
        }
        function changed() {
            missionFormDirty = true;
            const data = snapshot();
            if (draftId || draftHasContent(data)) {
                writeLocalDraft({draftId, missionId, data, t: Date.now()});
                setStatus('Cambios sin guardar…');
            }
            clearTimeout(timer);
            timer = setTimeout(saveDraft, 1500);
        }

        filter?.addEventListener('change', () => {
            try { sessionStorage.setItem('guildParticipantPlayer', filter.value); } catch (_) {}
            renderPicker();
        });
        search?.addEventListener('input', renderPicker);
        form.addEventListener('click', e => {
            const btn = e.target.closest('[data-participant-state]');
            if (!btn) return;
            stateFilter = btn.dataset.participantState;
            try { sessionStorage.setItem('guildParticipantState', stateFilter); } catch (_) {}
            renderPicker();
        });
        picker?.addEventListener('click', e => {
            const btn = e.target.closest('[data-pick-participant]');
            if (!btn) return;
            syncSelectedInputs();
            const id = btn.dataset.pickParticipant;
            if (selected.has(id)) selected.delete(id);
            else selected.set(id, {id, reward: '', notes: ''});
            renderSelected();
            renderPicker();
            changed();
        });
        selectedBox?.addEventListener('click', e => {
            const btn = e.target.closest('[data-remove-participant]');
            if (!btn) return;
            syncSelectedInputs();
            selected.delete(btn.dataset.removeParticipant);
            renderSelected();
            renderPicker();
            changed();
        });
        // Solo los campos de la misión cuentan como cambios (no los filtros).
        form.addEventListener('input', e => {
            if (e.target.closest('.participant-selector')) return;
            changed();
        });
        form.addEventListener('change', e => {
            if (e.target.closest('.participant-selector')) return;
            changed();
        });

        discardBtn?.addEventListener('click', async () => {
            if (!confirm('¿Descartar este borrador y cerrar? Lo escrito desde la última vez que guardaste la misión se pierde.')) return;
            clearTimeout(timer);
            try {
                if (draftId) await post({action: 'delete_mission_draft', draftId});
                removeDraft(draftId);
            } catch (err) { showToast(err.message, true); return; }
            writeLocalDraft(null);
            missionFormDirty = false;
            adminModalBeforeClose = null;
            closeAdminModal();
            showToast('Borrador descartado.');
        });

        renderSelected();
        renderPicker();
        lastSaved = JSON.stringify(snapshot());
        missionFormDirty = false;

        adminModalBeforeClose = () => {
            const json = JSON.stringify(snapshot());
            if (json !== lastSaved && (draftId || draftHasContent(JSON.parse(json)))) {
                saveDraft();
                showToast('Guardado como borrador. Lo encuentras en «Borradores».');
            }
            clearTimeout(timer);
            missionFormDirty = false;
        };

        form.addEventListener('submit', async e => {
            e.preventDefault();
            clearTimeout(timer);
            syncSelectedInputs();
            const payload = Object.fromEntries(new FormData(form).entries());
            payload.participants = [...selected.values()];
            const submit = $('button[type="submit"]', form);
            if (submit) { submit.disabled = true; submit.textContent = 'Guardando…'; }
            try {
                const saved = await post({action: 'save_mission', id: Number(form.dataset.id || 0), draftId, ...payload});
                if (saved.rewardNote) sessionStorage.setItem('guildToast', saved.rewardNote);
                writeLocalDraft(null);
                missionFormDirty = false;
                adminModalBeforeClose = null;
                sessionStorage.setItem('guildReturnView', 'admin');
                showToast('Misión guardada.');
                location.reload();
            } catch (err) {
                showToast(err.message, true);
                if (submit) { submit.disabled = false; submit.textContent = 'Guardar misión'; }
            }
        });
    }

    function openMissionEditor(mission = null, draft = null, reuseDraftId = 0) {
        const base = mission || {id: 0, name: '', date: '', type: '', state: 'Completada', description: '', generalReward: '', participants: []};
        const model = draft
            ? {...base, ...draft.data, id: base.id, participants: Array.isArray(draft.data?.participants) ? draft.data.participants : []}
            : base;
        openAdminModal(missionForm(model, draft));
        bindMissionForm(model, draft, reuseDraftId);
    }

    window.addEventListener('beforeunload', e => {
        if (!missionFormDirty || !adminModal?.classList.contains('open')) return;
        e.preventDefault();
        e.returnValue = '';
    });

    $('#newMission')?.addEventListener('click', () => openMissionEditor());
    $('#adminMissionList')?.addEventListener('click', async e => {
        const edit = e.target.closest('[data-edit-mission]');
        if (edit) {
            const m = missions.find(x => String(x.id) === edit.dataset.editMission);
            if (!m) return;
            const d = missionDrafts.find(x => Number(x.missionId) === Number(m.id));
            if (d && confirm(`Tienes un borrador sin guardar de «${m.name}» (${formatDraftDate(d.updated, d.ts)}).\n\nAceptar: continuar el borrador.\nCancelar: abrir la misión tal como está guardada.`)) {
                openMissionEditor(m, d);
            } else {
                openMissionEditor(m, null, d ? d.id : 0);
            }
            return;
        }
        const del = e.target.closest('[data-delete-mission]');
        if (del) {
            const m = missions.find(x => String(x.id) === del.dataset.deleteMission);
            if (!m || !confirm(`¿Eliminar la misión “${m.name}”?`)) return;
            try {
                await post({action: 'delete_mission', id: m.id});
                showToast('Misión eliminada.');
                location.reload();
            } catch (err) { showToast(err.message, true); }
        }
    });

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (adminModal?.classList.contains('open')) closeAdminModal();
        else if (characterModal?.classList.contains('open')) closeCharacter();
    });

    // Inicio
    renderCharacters();
    renderMissions();
    if (isAdmin) renderAdminLists();

    const pendingToast = sessionStorage.getItem('guildToast');
    if (pendingToast) {
        sessionStorage.removeItem('guildToast');
        showToast(pendingToast, /^No se pudo/.test(pendingToast));
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast?.classList.remove('show'), 9000);
    }

    // La biblioteca del Archivo de Misiones (biblioteca.js) reutiliza estas piezas.
    window.GuildArchive = {
        missions, characters, isAdmin, esc, normalize, formatDate, missionEntry,
        openCharacter, setModalOpen, switchView,
        openMissionEditor: isAdmin ? openMissionEditor : null,
    };

    const returnView = sessionStorage.getItem('guildReturnView');
    if (returnView) {
        sessionStorage.removeItem('guildReturnView');
        if (returnView === 'admin' && isAdmin) switchView('admin');
        if (returnView === 'admin-requests' && isAdmin) { switchView('admin'); $('[data-admin-panel="requests"]')?.click(); }
    }

    const requestedView = new URLSearchParams(location.search).get('view');
    if (isAdmin && requestedView === 'admin') switchView('admin');
    // Enlaces desde Estadísticas del Gremio: ?view=missions abre el Registro de Misiones.
    // «Gráficos» se fusionó con Estadísticas: los enlaces viejos (?view=charts) llevan allí.
    if (requestedView === 'charts') { location.replace('estadisticas/#demografia'); return; }
    if (requestedView === 'missions') switchView(requestedView);
    const requestedCharacter = new URLSearchParams(location.search).get('character');
    if (requestedCharacter) {
        const c = characters.find(x => x.id === requestedCharacter);
        if (c) {
            openCharacter(c);
            if (new URLSearchParams(location.search).get('imagenes') === '1') {
                openPortraitHistory(c, $('[data-image-history]', characterModalContent));
            }
        }
    } else if (location.hash.startsWith('#personaje=')) {
        const id = decodeURIComponent(location.hash.slice('#personaje='.length));
        const c = characters.find(x => x.id === id);
        if (c) openCharacter(c);
    }
})();
