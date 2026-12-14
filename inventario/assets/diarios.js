'use strict';

/*
 * Diarios del personaje (pestaña «Diarios» del Inventario).
 * Estantería de cuadernos → libro abierto (índice + página) → editor con formato.
 * El HTML de las páginas llega SANEADO desde el servidor (includes/diarios.php);
 * todo lo demás se pinta con textContent.
 */
(() => {
    const configNode = document.getElementById('inventoryConfig');
    if (!configNode) return;
    const config = JSON.parse(configNode.textContent || '{}');
    const $ = (id) => document.getElementById(id);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const dom = {
        tabs: $('workspaceTabs'),
        tabInventario: $('tabInventario'),
        tabDiarios: $('tabDiarios'),
        count: $('diaryCount'),
        inventoryPanel: $('inventoryPanel'),
        panel: $('diaryPanel'),
        shelfView: $('diaryShelfView'),
        ownerName: $('diaryOwnerName'),
        newDiaryBtn: $('newDiaryBtn'),
        state: $('diaryState'),
        shelf: $('diaryShelf'),
        bookView: $('diaryBookView'),
        backBtn: $('diaryBackBtn'),
        editCoverBtn: $('diaryEditCoverBtn'),
        newEntryBtn: $('newEntryBtn'),
        book: $('diaryBook'),
        bookVisibility: $('diaryBookVisibility'),
        bookTitle: $('diaryBookTitle'),
        index: $('diaryIndex'),
        indexEmpty: $('diaryIndexEmpty'),
        rightPage: $('diaryRightPage'),
        entryView: $('diaryEntryView'),
        entryDate: $('diaryEntryDate'),
        entryTitle: $('diaryEntryTitle'),
        entryContent: $('diaryEntryContent'),
        prevBtn: $('diaryPrevBtn'),
        nextBtn: $('diaryNextBtn'),
        pageNumber: $('diaryPageNumber'),
        entryActions: $('diaryEntryActions'),
        editEntryBtn: $('diaryEditEntryBtn'),
        moveUpBtn: $('diaryMoveUpBtn'),
        moveDownBtn: $('diaryMoveDownBtn'),
        deleteEntryBtn: $('diaryDeleteEntryBtn'),
        editor: $('diaryEditor'),
        editorTitle: $('diaryEditorTitle'),
        editorDate: $('diaryEditorDate'),
        toolbar: $('diaryToolbar'),
        editorBody: $('diaryEditorBody'),
        imageInput: $('diaryImageInput'),
        imageMenu: $('diaryImageMenu'),
        editorStatus: $('diaryEditorStatus'),
        editorCancel: $('diaryEditorCancel'),
        editorSave: $('diaryEditorSave'),
        modal: $('diaryModal'),
        modalTitle: $('diaryModalTitle'),
        form: $('diaryForm'),
        titleInput: $('diaryTitleInput'),
        formError: $('diaryFormError'),
        deleteBtn: $('diaryDeleteBtn'),
        saveBtn: $('diarySaveBtn'),
        toastStack: $('toastStack'),
    };
    if (!dom.panel || !dom.tabs) return;

    const state = {
        character: null,
        canEdit: false,
        ready: true,
        diaries: [],
        diary: null,
        entries: [],
        page: 0,
        tab: 'inventario',
        editing: null, // {entryId} mientras se escribe
        dirty: false,
        savedRange: null,
        selectedImage: null,
        loadToken: 0,
        modalDiaryId: 0,
    };

    /* ---------------- utilidades ---------------- */

    function toast(message, kind = 'success') {
        if (!dom.toastStack) return;
        const node = document.createElement('div');
        node.className = `toast toast--${kind}`;
        node.textContent = message;
        dom.toastStack.append(node);
        window.setTimeout(() => {
            node.classList.add('toast--leaving');
            window.setTimeout(() => node.remove(), 220);
        }, 3200);
    }

    async function apiGet(action, params = {}) {
        const url = new URL(config.apiUrl || 'api.php', window.location.href);
        url.searchParams.set('action', action);
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
        const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'No fue posible cargar los diarios.');
        return payload.data;
    }

    async function apiPost(action, fields = {}) {
        const form = new FormData();
        form.set('action', action);
        form.set('csrf', config.csrf || '');
        form.set('characterId', state.character?.id || '');
        Object.entries(fields).forEach(([k, v]) => form.set(k, v));
        const response = await fetch(config.apiUrl || 'api.php', {
            method: 'POST', body: form, headers: { Accept: 'application/json' }, credentials: 'same-origin',
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'No fue posible guardar.');
        return payload;
    }

    function formatDate(value) {
        if (!value) return '';
        const d = new Date(value.replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function confirmLeave() {
        if (!state.editing || !state.dirty) return true;
        return window.confirm('Tienes cambios sin guardar en esta página. ¿Descartarlos?');
    }

    /* ---------------- pestañas ---------------- */

    function setTab(tab, { focus = false } = {}) {
        if (tab === state.tab) return;
        if (tab !== 'diarios' && !confirmLeave()) return;
        if (tab !== 'diarios') stopEditing();
        state.tab = tab;
        const diaries = tab === 'diarios';
        dom.tabInventario.setAttribute('aria-selected', diaries ? 'false' : 'true');
        dom.tabDiarios.setAttribute('aria-selected', diaries ? 'true' : 'false');
        dom.inventoryPanel.hidden = diaries;
        dom.panel.hidden = !diaries;
        if (diaries) {
            dom.panel.classList.remove('is-entering');
            void dom.panel.offsetWidth;
            dom.panel.classList.add('is-entering');
            if (focus) dom.tabDiarios.focus();
        }
        const url = new URL(window.location.href);
        if (diaries) url.hash = 'diarios'; else url.hash = '';
        window.history.replaceState(window.history.state, '', url);
    }

    dom.tabs.addEventListener('click', (event) => {
        const button = event.target.closest('[data-tab]');
        if (button) setTab(button.dataset.tab);
    });

    /* ---------------- estantería ---------------- */

    function updateCount() {
        const n = state.diaries.length;
        dom.count.hidden = n === 0;
        dom.count.textContent = String(n);
    }

    function renderShelf() {
        dom.shelf.replaceChildren();
        dom.newDiaryBtn.hidden = !state.canEdit || !state.ready;
        updateCount();
        if (!state.ready) {
            dom.state.textContent = 'Los diarios aún no están activados. El DM debe aplicar la migración 007 en Panel del DM → Migraciones.';
            return;
        }
        if (!state.diaries.length) {
            dom.state.textContent = state.canEdit
                ? 'Todavía no hay diarios. Crea el primero y empieza a escribir la historia de tu personaje.'
                : 'Este personaje no tiene diarios públicos.';
        } else {
            dom.state.textContent = '';
        }
        const fragment = document.createDocumentFragment();
        state.diaries.forEach((diary, index) => {
            const book = document.createElement('button');
            book.type = 'button';
            book.className = `diary-cover diary-cover--${diary.color}`;
            book.dataset.diaryId = String(diary.id);
            book.style.animationDelay = `${Math.min(index, 12) * 45}ms`;
            book.setAttribute('aria-label', `Abrir el diario «${diary.title}»`);

            const band = document.createElement('span');
            band.className = 'diary-cover__band';
            band.setAttribute('aria-hidden', 'true');
            const emblem = document.createElement('span');
            emblem.className = 'diary-cover__emblem';
            emblem.setAttribute('aria-hidden', 'true');
            emblem.textContent = '✦';
            const title = document.createElement('strong');
            title.className = 'diary-cover__title';
            title.textContent = diary.title;
            const meta = document.createElement('small');
            meta.className = 'diary-cover__meta';
            meta.textContent = `${diary.pages} ${diary.pages === 1 ? 'página' : 'páginas'}`;
            const lock = document.createElement('span');
            lock.className = 'diary-cover__lock';
            lock.textContent = diary.visibility === 'publico' ? '📜 Público' : '🔒 Privado';
            book.append(band, emblem, title, meta, lock);
            fragment.append(book);
        });
        if (state.canEdit) {
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'diary-cover diary-cover--nuevo';
            add.dataset.newDiary = '1';
            add.innerHTML = '<span class="diary-cover__plus" aria-hidden="true">＋</span><strong class="diary-cover__title">Nuevo diario</strong>';
            fragment.append(add);
        }
        dom.shelf.append(fragment);
    }

    async function loadDiaries() {
        const character = state.character;
        if (!character) return;
        const token = ++state.loadToken;
        dom.state.textContent = 'Buscando diarios…';
        dom.shelf.replaceChildren();
        try {
            const data = await apiGet('diaries', { characterId: character.id });
            if (token !== state.loadToken) return;
            state.ready = data.ready !== false;
            state.canEdit = !!data.canEdit;
            state.diaries = data.diaries || [];
            renderShelf();
        } catch (error) {
            if (token !== state.loadToken) return;
            dom.state.textContent = error.message;
        }
    }

    dom.shelf.addEventListener('click', (event) => {
        const add = event.target.closest('[data-new-diary]');
        if (add) { openDiaryModal(null); return; }
        const cover = event.target.closest('[data-diary-id]');
        if (cover) openDiary(Number(cover.dataset.diaryId), cover);
    });
    dom.newDiaryBtn.addEventListener('click', () => openDiaryModal(null));

    /* ---------------- modal de tapa ---------------- */

    function openDiaryModal(diary) {
        state.modalDiaryId = diary?.id || 0;
        dom.modalTitle.textContent = diary ? 'Editar tapa' : 'Nuevo diario';
        dom.titleInput.value = diary?.title || '';
        const color = diary?.color || 'cuero';
        dom.form.querySelectorAll('input[name="diaryColor"]').forEach((r) => { r.checked = r.value === color; });
        const vis = diary?.visibility || 'privado';
        dom.form.querySelectorAll('input[name="diaryVisibility"]').forEach((r) => { r.checked = r.value === vis; });
        dom.deleteBtn.hidden = !diary;
        dom.formError.hidden = true;
        dom.modal.hidden = false;
        document.body.classList.add('modal-open');
        window.setTimeout(() => dom.titleInput.focus(), 40);
    }

    function closeDiaryModal() {
        dom.modal.hidden = true;
        document.body.classList.remove('modal-open');
    }

    dom.modal.addEventListener('click', (event) => {
        if (event.target.closest('[data-close-diary]')) closeDiaryModal();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !dom.modal.hidden) closeDiaryModal();
    });

    dom.form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = dom.titleInput.value.trim();
        if (!title) { dom.formError.textContent = 'Ponle un título al diario.'; dom.formError.hidden = false; return; }
        dom.saveBtn.disabled = true;
        try {
            const color = dom.form.querySelector('input[name="diaryColor"]:checked')?.value || 'cuero';
            const visibility = dom.form.querySelector('input[name="diaryVisibility"]:checked')?.value || 'privado';
            const response = await apiPost('diary_save', { diaryId: String(state.modalDiaryId), title, color, visibility });
            state.diaries = response.data.diaries || [];
            closeDiaryModal();
            toast(response.message || 'Diario guardado.');
            if (state.diary && state.diary.id === response.data.id) {
                const fresh = state.diaries.find((d) => d.id === state.diary.id);
                if (fresh) { state.diary = fresh; renderBookHeader(); }
            }
            renderShelf();
            if (!state.modalDiaryId) {
                const cover = dom.shelf.querySelector(`[data-diary-id="${response.data.id}"]`);
                openDiary(response.data.id, cover);
            }
        } catch (error) {
            dom.formError.textContent = error.message;
            dom.formError.hidden = false;
        } finally {
            dom.saveBtn.disabled = false;
        }
    });

    dom.deleteBtn.addEventListener('click', async () => {
        const diary = state.diaries.find((d) => d.id === state.modalDiaryId);
        if (!diary) return;
        if (!window.confirm(`¿Retirar «${diary.title}» de la estantería? El DM puede recuperarlo si fue un error.`)) return;
        try {
            const response = await apiPost('diary_delete', { diaryId: String(diary.id) });
            state.diaries = response.data.diaries || [];
            closeDiaryModal();
            closeBook();
            renderShelf();
            toast(response.message || 'Diario retirado.');
        } catch (error) {
            dom.formError.textContent = error.message;
            dom.formError.hidden = false;
        }
    });

    /* ---------------- libro abierto ---------------- */

    function renderBookHeader() {
        const diary = state.diary;
        if (!diary) return;
        dom.book.className = `diary-book diary-book--${diary.color}`;
        dom.bookTitle.textContent = diary.title;
        dom.bookVisibility.textContent = diary.visibility === 'publico' ? '📜 Diario público' : '🔒 Diario privado';
        dom.editCoverBtn.hidden = !state.canEdit;
        dom.newEntryBtn.hidden = !state.canEdit;
    }

    function renderIndex() {
        dom.index.replaceChildren();
        dom.indexEmpty.hidden = state.entries.length > 0;
        state.entries.forEach((entry, i) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.page = String(i);
            button.className = i === state.page ? 'is-current' : '';
            const title = document.createElement('span');
            title.textContent = entry.title || 'Sin título';
            const dots = document.createElement('i');
            dots.setAttribute('aria-hidden', 'true');
            const num = document.createElement('b');
            num.textContent = String(i + 1);
            button.append(title, dots, num);
            if (entry.date) button.title = entry.date;
            li.append(button);
            dom.index.append(li);
        });
    }

    function renderEntry() {
        const entry = state.entries[state.page];
        dom.entryActions.hidden = !state.canEdit || !entry;
        if (!entry) {
            dom.entryDate.textContent = '';
            dom.entryTitle.textContent = state.canEdit ? 'Una página en blanco' : 'Sin páginas';
            dom.entryContent.innerHTML = state.canEdit
                ? '<p class="diary-blank">Pulsa «Nueva página» para escribir la primera entrada.</p>'
                : '<p class="diary-blank">Este diario todavía está en blanco.</p>';
            dom.pageNumber.textContent = '';
            dom.prevBtn.disabled = true;
            dom.nextBtn.disabled = true;
            return;
        }
        dom.entryDate.textContent = entry.date || formatDate(entry.updated);
        dom.entryTitle.textContent = entry.title || 'Sin título';
        // entry.html viene saneado por el servidor (lista blanca en includes/diarios.php).
        dom.entryContent.innerHTML = entry.html || '<p class="diary-blank">(Página vacía)</p>';
        dom.pageNumber.textContent = `${state.page + 1} / ${state.entries.length}`;
        dom.prevBtn.disabled = state.page <= 0;
        dom.nextBtn.disabled = state.page >= state.entries.length - 1;
        dom.moveUpBtn.disabled = state.page <= 0;
        dom.moveDownBtn.disabled = state.page >= state.entries.length - 1;
    }

    function turnTo(page) {
        if (page < 0 || page >= state.entries.length || page === state.page) return;
        if (!confirmLeave()) return;
        stopEditing();
        const forward = page > state.page;
        const apply = () => {
            state.page = page;
            renderIndex();
            renderEntry();
        };
        if (reduceMotion) { apply(); return; }
        const leaf = dom.rightPage;
        leaf.classList.remove('flip-out-next', 'flip-out-prev', 'flip-in-next', 'flip-in-prev');
        void leaf.offsetWidth;
        leaf.classList.add(forward ? 'flip-out-next' : 'flip-out-prev');
        window.setTimeout(() => {
            apply();
            leaf.classList.remove('flip-out-next', 'flip-out-prev');
            void leaf.offsetWidth;
            leaf.classList.add(forward ? 'flip-in-next' : 'flip-in-prev');
            window.setTimeout(() => leaf.classList.remove('flip-in-next', 'flip-in-prev'), 320);
        }, 260);
    }

    async function openDiary(diaryId, coverNode) {
        const diary = state.diaries.find((d) => d.id === diaryId);
        if (!diary) return;
        if (coverNode && !reduceMotion) {
            coverNode.classList.add('is-opening');
            await new Promise((r) => window.setTimeout(r, 380));
        }
        try {
            const data = await apiGet('diary', { characterId: state.character.id, diaryId });
            state.diary = data.diary;
            state.entries = data.entries || [];
            state.canEdit = !!data.canEdit;
            state.page = 0;
            dom.shelfView.hidden = true;
            dom.bookView.hidden = false;
            renderBookHeader();
            renderIndex();
            renderEntry();
            stopEditing();
            dom.book.classList.remove('is-opening');
            void dom.book.offsetWidth;
            dom.book.classList.add('is-opening');
            dom.bookView.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            coverNode?.classList.remove('is-opening');
        }
    }

    function closeBook() {
        stopEditing();
        state.diary = null;
        state.entries = [];
        dom.bookView.hidden = true;
        dom.shelfView.hidden = false;
    }

    dom.backBtn.addEventListener('click', () => {
        if (!confirmLeave()) return;
        closeBook();
        renderShelf();
    });
    dom.editCoverBtn.addEventListener('click', () => openDiaryModal(state.diary));
    dom.index.addEventListener('click', (event) => {
        const button = event.target.closest('[data-page]');
        if (button) turnTo(Number(button.dataset.page));
    });
    dom.prevBtn.addEventListener('click', () => turnTo(state.page - 1));
    dom.nextBtn.addEventListener('click', () => turnTo(state.page + 1));
    dom.book.addEventListener('keydown', (event) => {
        if (state.editing) return;
        if (event.target.closest('input,textarea,[contenteditable="true"]')) return;
        if (event.key === 'ArrowLeft') turnTo(state.page - 1);
        if (event.key === 'ArrowRight') turnTo(state.page + 1);
    });

    /* ---------------- editor ---------------- */

    function startEditing(entry) {
        state.editing = { entryId: entry?.id || 0 };
        state.dirty = false;
        dom.editorTitle.value = entry?.title || '';
        dom.editorDate.value = entry?.date || '';
        dom.editorBody.innerHTML = entry?.html || '<p><br></p>';
        dom.entryView.hidden = true;
        dom.editor.hidden = false;
        dom.imageMenu.hidden = true;
        dom.editorStatus.textContent = 'Ctrl+S guarda.';
        dom.book.classList.add('is-writing');
        try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) { /* navegador antiguo */ }
        window.setTimeout(() => (entry ? dom.editorBody : dom.editorTitle).focus(), 30);
    }

    function stopEditing() {
        state.editing = null;
        state.dirty = false;
        state.selectedImage = null;
        dom.editor.hidden = true;
        dom.entryView.hidden = false;
        dom.imageMenu.hidden = true;
        dom.book.classList.remove('is-writing');
    }

    dom.newEntryBtn.addEventListener('click', () => {
        if (!confirmLeave()) return;
        startEditing(null);
    });
    dom.editEntryBtn.addEventListener('click', () => startEditing(state.entries[state.page]));
    dom.editorCancel.addEventListener('click', () => {
        if (!confirmLeave()) return;
        stopEditing();
        renderEntry();
    });
    [dom.editorTitle, dom.editorDate].forEach((input) => input.addEventListener('input', () => { state.dirty = true; }));
    dom.editorBody.addEventListener('input', () => { state.dirty = true; });

    async function saveEntry() {
        if (!state.editing || !state.diary) return;
        dom.editorSave.disabled = true;
        dom.editorStatus.textContent = 'Guardando…';
        try {
            const response = await apiPost('entry_save', {
                diaryId: String(state.diary.id),
                entryId: String(state.editing.entryId),
                title: dom.editorTitle.value.trim(),
                date: dom.editorDate.value.trim(),
                html: dom.editorBody.innerHTML,
            });
            const entry = response.data.entry;
            const idx = state.entries.findIndex((e) => e.id === entry.id);
            if (idx >= 0) {
                state.entries[idx] = entry;
                state.page = idx;
            } else {
                state.entries.push(entry);
                state.page = state.entries.length - 1;
            }
            syncDiaryPages();
            stopEditing();
            renderIndex();
            renderEntry();
            toast(response.message || 'Página guardada.');
        } catch (error) {
            dom.editorStatus.textContent = error.message;
            toast(error.message, 'error');
        } finally {
            dom.editorSave.disabled = false;
        }
    }

    function syncDiaryPages() {
        if (!state.diary) return;
        state.diary.pages = state.entries.length;
        const d = state.diaries.find((x) => x.id === state.diary.id);
        if (d) d.pages = state.entries.length;
    }

    dom.editor.addEventListener('submit', (event) => { event.preventDefault(); saveEntry(); });
    dom.editor.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveEntry();
        }
    });

    dom.deleteEntryBtn.addEventListener('click', async () => {
        const entry = state.entries[state.page];
        if (!entry) return;
        if (!window.confirm(`¿Arrancar la página «${entry.title}»? El DM puede recuperarla si fue un error.`)) return;
        try {
            const response = await apiPost('entry_delete', { diaryId: String(state.diary.id), entryId: String(entry.id) });
            state.entries = response.data.entries || [];
            state.page = Math.max(0, Math.min(state.page, state.entries.length - 1));
            syncDiaryPages();
            renderIndex();
            renderEntry();
            toast(response.message || 'Página arrancada.');
        } catch (error) {
            toast(error.message, 'error');
        }
    });

    async function movePage(delta) {
        const from = state.page;
        const to = from + delta;
        if (to < 0 || to >= state.entries.length) return;
        const order = state.entries.map((e) => e.id);
        [order[from], order[to]] = [order[to], order[from]];
        try {
            const response = await apiPost('entry_order', { diaryId: String(state.diary.id), order: order.join(',') });
            state.entries = response.data.entries || [];
            state.page = to;
            renderIndex();
            renderEntry();
        } catch (error) {
            toast(error.message, 'error');
        }
    }
    dom.moveUpBtn.addEventListener('click', () => movePage(-1));
    dom.moveDownBtn.addEventListener('click', () => movePage(1));

    /* --- formato --- */

    function saveRange() {
        const sel = window.getSelection();
        if (sel && sel.rangeCount && dom.editorBody.contains(sel.anchorNode)) {
            state.savedRange = sel.getRangeAt(0).cloneRange();
        }
    }
    function restoreRange() {
        dom.editorBody.focus();
        if (!state.savedRange) return;
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(state.savedRange);
    }
    document.addEventListener('selectionchange', () => { if (state.editing) saveRange(); });

    function currentBlock() {
        const sel = window.getSelection();
        let node = sel && sel.anchorNode;
        while (node && node !== dom.editorBody) {
            if (node.nodeType === 1 && /^(P|H2|H3|LI|BLOCKQUOTE|FIGURE)$/.test(node.tagName)) return node;
            node = node.parentNode;
        }
        return null;
    }

    function applyInk(cls) {
        restoreRange();
        const sel = window.getSelection();
        if (!sel.rangeCount || sel.isCollapsed) { toast('Selecciona el texto que quieres colorear.', 'error'); return; }
        const range = sel.getRangeAt(0);
        const fragment = range.extractContents();
        // Quita tintas anteriores dentro de la selección para no anidarlas.
        fragment.querySelectorAll?.('span[class*="tinta-"]').forEach((s) => s.replaceWith(...s.childNodes));
        if (cls) {
            const span = document.createElement('span');
            span.className = cls;
            span.append(fragment);
            range.insertNode(span);
            sel.removeAllRanges();
            const r = document.createRange();
            r.selectNodeContents(span);
            sel.addRange(r);
        } else {
            range.insertNode(fragment);
        }
        state.dirty = true;
    }

    dom.toolbar.addEventListener('mousedown', (event) => {
        // Que pulsar un botón no quite la selección del texto.
        if (event.target.closest('button')) event.preventDefault();
    });

    dom.toolbar.addEventListener('click', (event) => {
        const ink = event.target.closest('[data-ink]');
        if (ink) { applyInk(ink.dataset.ink); return; }
        const button = event.target.closest('[data-cmd]');
        if (!button) return;
        const cmd = button.dataset.cmd;
        restoreRange();
        if (cmd === 'image') { dom.imageInput.click(); return; }
        if (cmd === 'h2' || cmd === 'h3' || cmd === 'p' || cmd === 'blockquote') {
            const block = currentBlock();
            const target = block && block.tagName.toLowerCase() === cmd && cmd !== 'p' ? 'p' : cmd;
            document.execCommand('formatBlock', false, target);
        } else if (cmd === 'center') {
            const block = currentBlock();
            if (block) block.classList.toggle('al-centro');
        } else if (cmd === 'hr') {
            document.execCommand('insertHTML', false, '<hr><p><br></p>');
        } else {
            document.execCommand(cmd, false, null);
        }
        state.dirty = true;
        saveRange();
    });

    /* --- imágenes --- */

    function loadImage(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No pude leer la imagen.')); };
            img.src = url;
        });
    }

    // Se achica en el navegador (máx. 1600 px) para que la subida sea liviana.
    async function shrink(file) {
        if (file.type === 'image/gif' || file.size < 350_000) return file;
        const img = await loadImage(file);
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.86));
        if (!blob) return file;
        return new File([blob], 'imagen.webp', { type: blob.type || 'image/webp' });
    }

    dom.imageInput.addEventListener('change', async () => {
        const file = dom.imageInput.files?.[0];
        dom.imageInput.value = '';
        if (!file) return;
        dom.editorStatus.textContent = 'Subiendo imagen…';
        try {
            const small = await shrink(file);
            const response = await apiPost('diary_image', { image: small });
            const figure = document.createElement('figure');
            figure.className = 'diary-figura img-media';
            const img = document.createElement('img');
            img.src = response.data.url;
            img.alt = '';
            const caption = document.createElement('figcaption');
            caption.textContent = 'Escribe un pie de imagen…';
            figure.append(img, caption);
            restoreRange();
            const block = currentBlock();
            if (block && block.parentNode === dom.editorBody) {
                block.after(figure);
            } else if (block) {
                block.closest('ul,ol,blockquote,figure')?.after(figure) || dom.editorBody.append(figure);
            } else {
                dom.editorBody.append(figure);
            }
            const after = document.createElement('p');
            after.append(document.createElement('br'));
            figure.after(after);
            state.dirty = true;
            dom.editorStatus.textContent = 'Imagen añadida. Pulsa sobre ella para cambiar su tamaño.';
        } catch (error) {
            dom.editorStatus.textContent = error.message;
            toast(error.message, 'error');
        }
    });

    dom.editorBody.addEventListener('click', (event) => {
        const img = event.target.closest('img');
        if (!img) { dom.imageMenu.hidden = true; state.selectedImage = null; return; }
        state.selectedImage = img.closest('figure') || img;
        const box = dom.editor.getBoundingClientRect();
        const r = img.getBoundingClientRect();
        dom.imageMenu.style.left = `${Math.max(8, r.left - box.left + r.width / 2)}px`;
        dom.imageMenu.style.top = `${Math.max(8, r.top - box.top + 8)}px`;
        dom.imageMenu.hidden = false;
    });

    dom.imageMenu.addEventListener('click', (event) => {
        const button = event.target.closest('[data-size]');
        const target = state.selectedImage;
        if (!button || !target) return;
        const size = button.dataset.size;
        if (size === 'quitar') {
            target.remove();
        } else if (target.tagName === 'FIGURE') {
            target.classList.remove('img-pequena', 'img-media', 'img-completa');
            target.classList.add(size);
        }
        state.dirty = true;
        state.selectedImage = null;
        dom.imageMenu.hidden = true;
    });

    // Al pegar, solo texto limpio (evita estilos extraños de Word o de otras webs).
    dom.editorBody.addEventListener('paste', (event) => {
        const text = event.clipboardData?.getData('text/plain');
        if (text === undefined) return;
        event.preventDefault();
        document.execCommand('insertText', false, text);
    });

    window.addEventListener('beforeunload', (event) => {
        if (state.editing && state.dirty) {
            event.preventDefault();
            event.returnValue = '';
        }
    });

    /* ---------------- cambio de personaje ---------------- */

    document.addEventListener('inventario:personaje', (event) => {
        const { character } = event.detail || {};
        if (!character) return;
        const changed = !state.character || state.character.id !== character.id;
        state.character = character;
        dom.ownerName.textContent = character.name;
        if (!changed) return;
        closeBook();
        state.diaries = [];
        updateCount();
        loadDiaries();
        if (window.location.hash === '#diarios') setTab('diarios');
    });
})();
