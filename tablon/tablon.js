/* Tablón de misiones · Favor de Jack */
(() => {
    'use strict';

    const S = JSON.parse(document.getElementById('tablon-data').textContent);
    const $ = (sel, root = document) => root.querySelector(sel);
    const board = $('#tablon-surface');
    const papers = Object.fromEntries(S.papers.map(p => [p.id, p]));
    const sizes = Object.fromEntries(S.sizes.map(s => [s.id, s]));
    const fonts = Object.fromEntries(S.fonts.map(f => [f.id, f]));
    const inks = Object.fromEntries(S.inks.map(i => [i.id, i]));
    const STAMPS = {Completada: ['COMPLETADA', 'ok'], Fallida: ['NO COMPLETADA', 'bad']};
    const templates = Object.fromEntries((S.templates || []).map(t => [t.id, t]));
    const effects = Object.fromEntries((S.effects || []).map(e => [e.id, e]));
    let missions = S.missions;
    let animate = {};   // id → 'stamp' | 'break' | 'pin', para la animación del siguiente dibujo

    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const byId = id => missions.find(m => m.id === id);

    async function api(action, payload = {}) {
        const res = await fetch(S.api, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            credentials: 'same-origin',
            body: JSON.stringify({...payload, action, csrf: S.csrf}),
        });
        let data = null;
        try { data = await res.json(); } catch (e) { /* respuesta vacía */ }
        if (!data || !data.ok) throw new Error(data && data.error ? data.error : 'El servidor no respondió. Inténtalo otra vez.');
        return data;
    }

    async function reload() {
        const res = await fetch(S.data, {credentials: 'same-origin', cache: 'no-store'});
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || 'No pude leer el tablón.');
        missions = data.missions;
        drawBoard();
    }

    function toast(text) {
        const el = $('#tablon-toast');
        if (!el) return;
        el.textContent = text;
        el.hidden = false;
        el.classList.remove('show');
        void el.offsetWidth;
        el.classList.add('show');
        clearTimeout(toast.t);
        toast.t = setTimeout(() => { el.hidden = true; }, Math.max(3800, String(text).length * 60));
    }

    /* ---------- Papel ---------- */

    // Un papel con su texto. opts.width en % del contenedor (tablón) o null (ocupa su caja).
    function paperHTML(m, {onBoard = false} = {}) {
        if (m.category === 'excepcional' && m.poster) return excHTML(m, {onBoard});
        // Caza de cabezas: imagen de la criatura + estrellas. Con papel 0 la imagen ya es el cartel.
        const hunt = m.kind === 'caza' && !!m.image;
        const own = hunt && m.paper === 0;
        const p = own
            ? {img: m.image, broken: m.image, ratio: m.imageRatio, brokenRatio: m.imageRatio, box: [5, 8, 7, 8], brokenBox: [5, 8, 7, 8], scale: 1}
            : (papers[m.paper] || S.papers[0]);
        const broken = m.state === 'Cancelada';
        const [t, r, b, l] = broken ? p.brokenBox : p.box;
        const ratio = broken ? p.brokenRatio : p.ratio;
        const font = fonts[m.font] || S.fonts[0];
        const ink = inks[m.ink] || S.inks[0];
        const stamp = STAMPS[m.state];
        const party = m.party || [];
        const shown = party.slice(0, 4);
        const style = onBoard
            ? `--x:${m.x};--y:${m.y};--w:${((sizes[m.size] || sizes[2]).width * (p.scale || 1)).toFixed(2)};--rot:${m.rot}deg;--ratio:${ratio};z-index:${10 + m.layer}`
            : `--ratio:${ratio}`;
        const stars = hunt ? `<div class="hunt-stars" aria-label="Dificultad ${m.stars} de ${S.maxStars}">${`<img src="${esc(S.star)}" alt="" draggable="false">`.repeat(Math.max(1, m.stars || 1))}</div>` : '';
        const content = hunt
            ? `<div class="paper-hunt" style="top:${t}%;right:${r}%;bottom:${b}%;left:${l}%">${own ? '' : `<img class="hunt-img" src="${esc(m.image)}" alt="" draggable="false">`}${stars}</div>`
            : `<div class="paper-ink">
                <div class="paper-text" style="top:${t}%;right:${r}%;bottom:${b}%;left:${l}%;font-family:${esc(font.family)};color:${esc(ink.color)}">
                    <div class="paper-fit">
                        <h3>${esc(m.name)}</h3>
                        <p>${esc(m.text)}</p>
                        ${m.reward ? `<p class="paper-reward">Paga: ${esc(m.reward)}</p>` : ''}
                    </div>
                </div>
            </div>`;
        return `<div class="paper${broken ? ' is-broken' : ''}${own && broken ? ' is-torn' : ''}${hunt ? ' is-hunt' : ''} state-${esc(m.state).replace(/\s+/g, '-').toLowerCase()}${onBoard ? ' on-board' : ''}" data-id="${m.id}" style="${style}"${onBoard ? ` role="button" tabindex="0" aria-label="${esc(m.name)} · ${esc(m.state)}"` : ''}>
            <img class="paper-img" src="${esc(broken ? p.broken : p.img)}" alt="" draggable="false">
            ${content}
            ${shown.length ? `<div class="paper-party">${shown.map(c => `<span class="paper-face" title="${esc(c.name)}">${c.portrait ? `<img src="${esc(c.portrait)}" alt="" draggable="false" loading="lazy">` : `<b>${esc((c.short || c.name).charAt(0))}</b>`}</span>`).join('')}${party.length > shown.length ? `<span class="paper-face more">+${party.length - shown.length}</span>` : ''}</div>` : ''}
            ${stamp ? `<span class="paper-stamp ${stamp[1]}">${stamp[0]}</span>` : ''}
            ${m.state === 'En curso' ? '<span class="paper-ribbon">En curso</span>' : ''}
        </div>`;
    }

    /* ---------- Misiones excepcionales ---------- */

    // Texto de la recompensa: el escrito o, si no hay, el pago en la Banca.
    function rewardText(m) {
        if (m.reward) return m.reward;
        if (!m.rewardAmount) return '';
        return `${Number(m.rewardAmount).toLocaleString('es-CL')} ${String(m.rewardCoin || 'po').toUpperCase()} ${m.rewardMode === 'total' ? 'en total' : 'por aventurero'}`;
    }

    // Número pseudoaleatorio estable por misión (las partículas no saltan al redibujar).
    const seeded = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const RUNES = ['M2 0V10M2 3L7 0M2 6L7 3', 'M1 0V10M1 0L6 3L1 6L6 10', 'M3 0V10M0 2L6 8M6 2L0 8', 'M0 10L3 0L6 10M1 6H5', 'M3 0V10M3 4L0 1M3 4L6 1', 'M0 0L6 10M6 0L0 10M0 5H6'];

    // Capa de efectos: solo transform/opacity animados (barato en móviles); pointer-events: none.
    function fxHTML(m, c) {
        if (!c.effect || c.effect === 'ninguno') return '';
        const rnd = seeded((m.id || 7) * 131 + c.effect.length);
        const n = [0, 6, 10, 14][c.effectLevel] || 6;
        let parts = '';
        if (['brasas', 'cenizas', 'arcano'].includes(c.effect)) {
            for (let i = 0; i < n; i++) {
                const x = (4 + rnd() * 92).toFixed(1), y = (c.effect === 'arcano' ? 6 + rnd() * 88 : c.effect === 'brasas' ? 70 + rnd() * 26 : 2 + rnd() * 30).toFixed(1);
                parts += `<i style="--px:${x}%;--py:${y}%;--d:${(rnd() * 6).toFixed(2)}s;--t:${(4 + rnd() * 4).toFixed(2)}s;--s:${(0.6 + rnd() * 0.9).toFixed(2)};--dx:${((rnd() - 0.5) * 14).toFixed(1)}cqw"></i>`;
            }
        } else if (c.effect === 'runas') {
            const spots = [[8, 14], [92, 22], [6, 52], [94, 60], [10, 88], [90, 90], [50, 4], [50, 97], [4, 32], [96, 40], [8, 72], [92, 78], [30, 2], [70, 98]];
            for (let i = 0; i < Math.min(n, spots.length); i++) {
                const [x, y] = spots[(i * 5 + (m.id || 0)) % spots.length];
                parts += `<svg viewBox="-1 -1 8 12" style="--px:${x}%;--py:${y}%;--d:${(rnd() * 7).toFixed(2)}s;--t:${(5 + rnd() * 3).toFixed(2)}s"><path d="${RUNES[(i + (m.id || 0)) % RUNES.length]}"/></svg>`;
            }
        } else if (c.effect === 'metal') {
            parts = '<b class="exc-sheen"></b>';
        }
        return `<div class="exc-fx" aria-hidden="true">${parts}</div>`;
    }

    function excHTML(m, {onBoard = false} = {}) {
        const c = m.poster;
        const tpl = templates[c.style] || templates[S.defaultTemplate] || S.templates[S.templates.length - 1];
        const own = c.mode === 'propio' && !!c.ownUrl;
        const ratio = own ? (c.ownRatio || 0.7) : S.templateRatio;
        const broken = m.state === 'Cancelada';
        const stamp = STAMPS[m.state];
        const party = m.party || [];
        const shown = party.slice(0, 5);
        const fx = effects[c.effect] ? c.effect : 'ninguno';
        const mask = own ? c.ownUrl : tpl.img;
        const vars = `--ratio:${ratio};--fx:${esc(c.effectColor || '#f0c060')};--lvl:${c.effectLevel || 1};--mask:url('${esc(mask)}')`;
        const style = onBoard
            ? `--x:${m.x};--y:${m.y};--w:${(S.excWidth * (m.scale || 1)).toFixed(2)};--rot:${m.rot}deg;z-index:${10 + m.layer};${vars}`
            : vars;
        const box = (z, k = 'top') => `top:${z[0]}%;bottom:${(100 - z[1]).toFixed(2)}%;left:${z[2]}%;right:${z[3]}%`;
        const H = 100 / ratio;   // alto del cartel en cqw
        let body;
        if (own) {
            body = `<img class="paper-img exc-own-img" src="${esc(c.ownUrl)}" alt="" draggable="false">`;
        } else {
            const reward = c.showReward ? rewardText(m) : '';
            const blend = c.blend === 'auto' ? (tpl.dark ? 'normal' : 'fundir') : c.blend;
            const art = c.artUrl
                ? `<div class="exc-ill${tpl.arch ? ' is-arch' : ''}" style="${box(tpl.ill)}"><img class="blend-${esc(blend)}" src="${esc(c.artUrl)}" alt="" draggable="false" style="--as:${(c.artSize || 100) / 100};--ax:${c.artX || 0}%;--ay:${c.artY || 0}%"></div>`
                : '';
            body = `<img class="paper-img exc-tpl" src="${esc(tpl.img)}" alt="" draggable="false">
                ${art}
                ${c.showCategory ? `<div class="exc-cat" style="top:${tpl.cat[0]}%;height:${(tpl.cat[1] - tpl.cat[0]).toFixed(2)}%;font-size:${((tpl.cat[1] - tpl.cat[0]) / 100 * H * 0.62).toFixed(2)}cqw"><span>Misión excepcional</span></div>` : ''}
                <div class="exc-title" style="${box(tpl.title)};--ts:${(c.titleSize || 100) / 100}"><h3>${esc(m.name)}</h3></div>
                ${reward ? `<div class="exc-reward" style="${box(tpl.reward)}"><p>${esc(reward)}</p></div>` : ''}
                ${c.showSeal && S.seal ? `<img class="exc-seal" src="${esc(S.seal)}" alt="" draggable="false" style="top:${tpl.seal[0]}%;width:${tpl.seal[1]}%">` : ''}`;
        }
        const cls = ['paper', 'exc', own ? 'exc-own' : `exc-t${tpl.id}`, !own && tpl.dark ? 'exc-dark' : 'exc-light', `fx-${fx}`,
            broken ? 'is-broken is-torn' : '', `state-${String(m.state).replace(/\s+/g, '-').toLowerCase()}`, onBoard ? 'on-board' : ''].filter(Boolean).join(' ');
        return `<div class="${cls}" data-id="${m.id}" style="${style}"${onBoard ? ` role="button" tabindex="0" aria-label="Misión excepcional: ${esc(m.name)} · ${esc(m.state)}"` : ''}>
            <div class="exc-body">${body}</div>
            ${broken ? '' : fxHTML(m, c)}
            ${shown.length ? `<div class="paper-party">${shown.map(p => `<span class="paper-face" title="${esc(p.name)}">${p.portrait ? `<img src="${esc(p.portrait)}" alt="" draggable="false" loading="lazy">` : `<b>${esc((p.short || p.name).charAt(0))}</b>`}</span>`).join('')}${party.length > shown.length ? `<span class="paper-face more">+${party.length - shown.length}</span>` : ''}</div>` : ''}
            ${stamp ? `<span class="paper-stamp exc-stamp ${stamp[1]}"><i>✦</i>${stamp[0]}<i>✦</i></span>` : ''}
            ${m.state === 'En curso' ? '<span class="paper-ribbon exc-ribbon">En curso</span>' : ''}
            ${onBoard && S.admin ? '<span class="exc-resize" title="Arrastra para cambiar el tamaño" aria-hidden="true"></span>' : ''}
        </div>`;
    }

    // Título y recompensa del cartel automático: el más grande que quepa en su zona
    // (en cqw), multiplicado por el «tamaño del título» elegido.
    function fitBox(box, inner, lo, hi) {
        if (!box || !inner) return;
        let best = lo;
        for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) / 2;
            box.style.fontSize = mid + 'cqw';
            if (inner.scrollHeight <= box.clientHeight + 1 && inner.scrollWidth <= box.clientWidth + 1) { best = mid; lo = mid; } else { hi = mid; }
        }
        return best * 0.97;
    }

    function fitExc(el) {
        if (el.clientWidth < 20) return null;
        const t = el.querySelector('.exc-title');
        if (t) {
            const best = fitBox(t, t.firstElementChild, 2, 16);
            t.style.fontSize = (best * (parseFloat(t.style.getPropertyValue('--ts')) || 1)).toFixed(3) + 'cqw';
        }
        const r = el.querySelector('.exc-reward');
        if (r) r.style.fontSize = Math.min(7, fitBox(r, r.firstElementChild, 2, 9)).toFixed(3) + 'cqw';
        return null;
    }

    // Achica el texto hasta que cabe en el papel. Se busca directo en cqw (% del ancho
    // del papel), así no hay que recalcularlo cuando cambia el tamaño de la pantalla.
    function fit(paperEl) {
        if (paperEl.classList.contains('exc')) return fitExc(paperEl);
        const box = paperEl.querySelector('.paper-text');
        const inner = paperEl.querySelector('.paper-fit');
        if (!box || !inner || paperEl.clientWidth < 20) return null;
        let lo = 2, hi = 16, best = lo;
        for (let i = 0; i < 14; i++) {
            const mid = (lo + hi) / 2;
            box.style.fontSize = mid + 'cqw';
            if (inner.scrollHeight <= box.clientHeight + 1 && inner.scrollWidth <= box.clientWidth + 1) { best = mid; lo = mid; } else { hi = mid; }
        }
        // Un poco de margen: al girar o redondear píxeles una línea puede saltar.
        best *= 0.97;
        box.style.fontSize = best.toFixed(3) + 'cqw';
        return best / 100;
    }

    function fitAll(root = document) {
        root.querySelectorAll('.paper').forEach(fit);
    }

    /* ---------- Tablón ---------- */

    function drawBoard() {
        board.querySelectorAll('.paper').forEach(el => el.remove());
        board.insertAdjacentHTML('beforeend', missions.map(m => paperHTML(m, {onBoard: true})).join(''));
        board.querySelectorAll('.paper').forEach(el => {
            fit(el);
            const a = animate[el.dataset.id];
            if (a) el.classList.add('anim-' + a);
        });
        animate = {};
        $('#tablon-empty').hidden = missions.length > 0;
        const count = s => missions.filter(m => m.state === s).length;
        const parts = [['Publicada', 'publicada', 'publicadas'], ['En curso', 'en curso', 'en curso'], ['Completada', 'completada', 'completadas'], ['Fallida', 'fallida', 'fallidas']]
            .map(([s, one, many]) => [count(s), one, many]).filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
        $('#tablon-counts').textContent = parts.join(' · ');
    }

    // Arrastrar papeles (solo DM). Un toque sin moverse abre la misión.
    function setupBoardPointer() {
        let drag = null;
        let resize = null;
        board.addEventListener('pointermove', e => {
            if (!resize || e.pointerId !== resize.pointer) return;
            // El cartel crece desde el centro: la esquina avanza la mitad de lo que crece.
            const d = ((e.clientX - resize.sx) + (e.clientY - resize.sy) * 0.7) * 2 / resize.rect.width * 100;
            const w = Math.max(S.excWidth * S.excScale[0], Math.min(S.excWidth * S.excScale[1], resize.w + d));
            resize.scale = +(w / S.excWidth).toFixed(2);
            resize.el.style.setProperty('--w', w.toFixed(2));
        });
        const endResize = async e => {
            if (!resize || e.pointerId !== resize.pointer) return;
            const r = resize;
            resize = null;
            r.el.classList.remove('is-resizing');
            if (!r.scale || r.scale === r.m.scale) return;
            r.m.scale = r.scale;
            fit(r.el);
            try {
                const res = await api('resize', {id: r.m.id, scale: r.scale});
                r.m.layer = res.layer;
                r.el.style.zIndex = 10 + res.layer;
            } catch (err) {
                toast(err.message);
                reload().catch(() => {});
            }
        };
        board.addEventListener('pointerup', endResize);
        board.addEventListener('pointercancel', endResize);
        board.addEventListener('pointerdown', e => {
            const el = e.target.closest('.paper.on-board');
            if (!el || e.button > 0) return;
            // Esquina de un cartel excepcional: cambiar su tamaño (solo DM).
            if (S.admin && e.target.closest('.exc-resize')) {
                e.preventDefault();
                const m = byId(+el.dataset.id);
                if (!m) return;
                resize = {el, m, sx: e.clientX, sy: e.clientY, w: S.excWidth * (m.scale || 1), rect: board.getBoundingClientRect(), pointer: e.pointerId};
                el.classList.add('is-resizing');
                el.setPointerCapture(e.pointerId);
                return;
            }
            const rect = board.getBoundingClientRect();
            drag = {el, id: +el.dataset.id, sx: e.clientX, sy: e.clientY, rect, moved: false, pointer: e.pointerId};
            if (S.admin) el.setPointerCapture(e.pointerId);
        });
        board.addEventListener('pointermove', e => {
            if (resize) return;
            if (!drag || !S.admin || e.pointerId !== drag.pointer) return;
            const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
            if (!drag.moved && Math.hypot(dx, dy) < 6) return;
            if (!drag.moved) {
                drag.moved = true;
                drag.el.classList.add('is-dragging');
                drag.el.style.zIndex = 9999;
            }
            const m = byId(drag.id);
            drag.x = Math.max(2, Math.min(98, m.x + dx / drag.rect.width * 100));
            drag.y = Math.max(3, Math.min(97, m.y + dy / drag.rect.height * 100));
            drag.el.style.setProperty('--x', drag.x);
            drag.el.style.setProperty('--y', drag.y);
        });
        const end = async e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            const d = drag;
            drag = null;
            if (!d.moved) {
                if (e.type === 'pointerup') openView(d.id);
                return;
            }
            d.el.classList.remove('is-dragging');
            const m = byId(d.id);
            m.x = +d.x.toFixed(2);
            m.y = +d.y.toFixed(2);
            try {
                const r = await api('move', {id: d.id, x: m.x, y: m.y});
                m.layer = r.layer;
                d.el.style.zIndex = 10 + r.layer;
            } catch (err) {
                toast(err.message);
                reload().catch(() => {});
            }
        };
        board.addEventListener('pointerup', end);
        board.addEventListener('pointercancel', end);
        board.addEventListener('keydown', e => {
            const el = e.target.closest('.paper.on-board');
            if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openView(+el.dataset.id); }
        });
    }

    /* ---------- Diálogos ---------- */

    function openDialog(dlg) {
        if (!dlg.open) dlg.showModal();
        requestAnimationFrame(() => fitAll(dlg));
    }
    document.addEventListener('click', e => {
        const closer = e.target.closest('[data-close]');
        if (closer) closer.closest('dialog').close();
        else if (e.target.tagName === 'DIALOG') e.target.close();   // clic fuera del cuadro
    });

    function showError(el, msg) {
        el.textContent = msg;
        el.hidden = !msg;
    }

    const fmtDate = v => {
        if (!v) return '';
        const d = new Date(String(v).replace(' ', 'T'));
        return isNaN(d) ? v : d.toLocaleDateString('es-CL', {day: 'numeric', month: 'long', year: 'numeric'});
    };

    let viewing = null;   // misión abierta (puede venir de la Historia y no estar en el tablón)

    function openView(idOrMission) {
        const m = typeof idOrMission === 'object' ? idOrMission : byId(idOrMission);
        if (!m) return;
        viewing = m;
        const dlg = $('#dlg-view');
        const exc = m.category === 'excepcional' && !!m.poster;
        dlg.classList.toggle('is-exc', exc);
        $('#view-exc-head').hidden = !exc;
        $('#view-paper').innerHTML = paperHTML(m);
        $('#view-state').innerHTML = `<span class="chip chip-${esc(m.state).replace(/\s+/g, '-').toLowerCase()}">${m.state === 'Cancelada' ? 'Eliminada' : esc(m.state)}</span>${m.type ? ` <span class="chip">${esc(m.type)}</span>` : ''}`;
        $('#view-title').textContent = m.name;
        const coinPay = m.rewardAmount ? `${Number(m.rewardAmount).toLocaleString('es-CL')} ${esc(String(m.rewardCoin || 'po').toUpperCase())} ${m.rewardMode === 'total' ? 'en total, a repartir' : 'por personaje'}` : '';
        $('#view-reward').innerHTML = exc
            ? [rewardText(m) ? `<span class="view-exc-reward"><small>Recompensa</small>${esc(rewardText(m))}</span>` : '', coinPay && m.reward ? `<span class="view-exc-pay"><b>Pago en la Banca:</b> ${coinPay}</span>` : ''].join('')
            : [m.reward ? `<b>Recompensa:</b> ${esc(m.reward)}` : '', coinPay ? `<b>Pago en la Banca:</b> ${coinPay}` : ''].filter(Boolean).join('<br>');
        $('#view-facts').innerHTML = exc ? factsHTML(m) : '';
        $('#view-details').innerHTML = exc
            ? `<div class="view-text view-rich">${richText(m.text)}</div>${m.poster.requirements ? `<section class="view-box view-req"><h3>Requisitos especiales</h3><div class="view-rich">${richText(m.poster.requirements)}</div></section>` : ''}${m.poster.warnings ? `<section class="view-box view-warn"><h3>⚠ Advertencias</h3><div class="view-rich">${richText(m.poster.warnings)}</div></section>` : ''}${m.details ? `<p class="view-more">${esc(m.details)}</p>` : ''}`
            : `${m.kind === 'caza' ? `<p class="view-stars">Dificultad: ${'★'.repeat(m.stars || 1)}${'☆'.repeat(Math.max(0, S.maxStars - (m.stars || 1)))}</p>` : ''}<p class="view-text">${esc(m.text)}</p>${m.details ? `<p class="view-more">${esc(m.details)}</p>` : ''}`;
        $('#view-party').innerHTML = m.party.length
            ? `<h3>Grupo</h3><ul>${m.party.map(c => `<li>${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : `<span class="face-fallback">${esc((c.short || c.name).charAt(0))}</span>`}<span>${esc(c.name)}${c.player ? `<small>${esc(c.player)}</small>` : ''}</span></li>`).join('')}</ul>`
            : '';
        const reasonLabel = m.state === 'Cancelada' ? 'Motivo' : 'Nota del DM';
        $('#view-reason').innerHTML = m.reason ? `<b>${reasonLabel}:</b> ${esc(m.reason)}` : '';
        $('#view-meta').textContent = [m.createdBy ? 'Clavada por ' + m.createdBy : '', fmtDate(m.date || m.created), m.onBoard === false ? 'Ya no está en el tablón' : ''].filter(Boolean).join(' · ');
        $('#view-actions').innerHTML = S.admin ? actionsFor(m) : '';
        openDialog(dlg);
        dlg.scrollTop = 0;
    }

    // Descripción con formato sencillo: párrafos, saltos de línea, **negrita** y *cursiva*.
    function richText(text) {
        return String(text || '').trim().split(/\n\s*\n/).map(par => `<p>${esc(par)
            .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/\n/g, '<br>')}</p>`).join('');
    }

    function factsHTML(m) {
        const c = m.poster;
        const n = (m.party || []).length;
        const range = c.minPlayers && c.maxPlayers ? (c.minPlayers === c.maxPlayers ? `${c.minPlayers}` : `${c.minPlayers} a ${c.maxPlayers}`)
            : c.minPlayers ? `Mínimo ${c.minPlayers}` : c.maxPlayers ? `Hasta ${c.maxPlayers}` : '';
        const players = [range ? `${range} aventureros` : '', n ? `${n} en el grupo` : ''].filter(Boolean).join(' · ');
        return [['Solicitante', c.requester], ['Destino', c.destination], ['Duración estimada', c.duration], ['Participantes', players]]
            .filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    }

    function actionsFor(m) {
        const b = (act, label, cls = '') => `<button type="button" class="tablon-btn ${cls}" data-act="${act}" data-id="${m.id}">${label}</button>`;
        if (m.onBoard === false) return b('pin', '📌 Volver a colgar en el tablón', 'tablon-btn-main');
        const list = {
            'Publicada': [b('start', '⚔ Iniciar misión', 'tablon-btn-main'), b('edit', 'Editar'), b('break', 'Eliminar', 'danger')],
            'En curso': [b('finish-ok', '✔ Completada', 'tablon-btn-main'), b('finish-bad', '✘ Fallida'), b('start', 'Cambiar grupo'), b('edit', 'Editar'), b('break', 'Eliminar', 'danger')],
            'Completada': [b('reopen', 'Volver a «En curso»'), b('edit', 'Editar'), b('unpin', 'Descolgar del tablón')],
            'Fallida': [b('reopen', 'Volver a «En curso»'), b('edit', 'Editar'), b('unpin', 'Descolgar del tablón')],
            'Cancelada': [b('restore', 'Arreglar el papel'), b('unpin', 'Descolgar del tablón')],
        };
        return (list[m.state] || [b('edit', 'Editar'), b('unpin', 'Descolgar del tablón')]).join('');
    }

    /* ---------- Historia ---------- */

    let history = [];
    let historyFilter = '';

    async function loadHistory() {
        const grid = $('#history-grid');
        try {
            const res = await fetch(S.historyUrl, {credentials: 'same-origin', cache: 'no-store'});
            const data = await res.json();
            if (!data.ok) throw new Error(data.error || 'No pude leer la historia.');
            history = data.history || [];
            drawHistory();
        } catch (err) {
            grid.innerHTML = `<p class="history-empty">${esc(err.message)}</p>`;
        }
    }

    function drawHistory() {
        const q = $('#history-search').value.trim().toLowerCase();
        const list = history.filter(m => (!historyFilter || m.state === historyFilter || (historyFilter === 'excepcional' && m.category === 'excepcional'))
            && (!q || [m.name, m.text, m.type, m.poster ? m.poster.requester : '', m.poster ? m.poster.destination : '', ...m.party.map(c => c.name)].join(' ').toLowerCase().includes(q)));
        const grid = $('#history-grid');
        grid.innerHTML = list.length ? list.map(m => `<button type="button" class="history-card${m.category === 'excepcional' ? ' is-exc' : ''}" data-hid="${m.id}">
                <span class="history-paper">${paperHTML(m)}</span>
                <span class="history-info">
                    <strong>${esc(m.name)}</strong>
                    <span class="chip chip-${esc(m.state).replace(/\s+/g, '-').toLowerCase()}">${m.state === 'Cancelada' ? 'Eliminada' : esc(m.state)}</span>
                    <small>${esc(fmtDate(m.date || m.updated))}${m.party.length ? ' · ' + esc(m.party.map(c => c.short || c.name).join(', ')) : ''}</small>
                </span>
            </button>`).join('')
            : `<p class="history-empty">${history.length ? 'Ninguna misión coincide con la búsqueda.' : 'Todavía no hay misiones terminadas.'}</p>`;
        requestAnimationFrame(() => fitAll(grid));
    }

    function setupHistory() {
        $('#tablon-history').addEventListener('click', () => {
            $('#history-grid').innerHTML = '<p class="history-empty">Cargando…</p>';
            $('#dlg-history').showModal();
            loadHistory();
        });
        $('#history-filter').addEventListener('click', e => {
            const btn = e.target.closest('[data-filter]');
            if (!btn) return;
            historyFilter = btn.dataset.filter;
            document.querySelectorAll('#history-filter [data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
            drawHistory();
        });
        $('#history-search').addEventListener('input', drawHistory);
        $('#history-grid').addEventListener('click', e => {
            const card = e.target.closest('[data-hid]');
            const m = card && history.find(x => x.id === +card.dataset.hid);
            if (m) openView(m);
        });
    }

    /* ---------- Acciones del DM ---------- */

    function setupAdmin() {
        $('#tablon-new').addEventListener('click', () => openEdit(null));

        $('#view-actions').addEventListener('click', e => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const m = byId(+btn.dataset.id) || (viewing && viewing.id === +btn.dataset.id ? viewing : null);
            if (!m) return;
            const act = btn.dataset.act;
            if (act === 'pin') run(() => api('pin', {id: m.id}), [m.id, 'pin']);
            if (act === 'edit') { $('#dlg-view').close(); openEdit(m); }
            if (act === 'start') { $('#dlg-view').close(); openStart(m); }
            if (act === 'break') ask({
                title: 'Eliminar misión', text: `El papel de «${m.name}» quedará roto en el tablón. Los jugadores verán el motivo.`,
                label: 'Motivo (opcional)', button: 'Romper el papel', danger: true,
                run: note => api('break', {id: m.id, reason: note}), anim: [m.id, 'break'],
            });
            if (act === 'finish-ok' || act === 'finish-bad') {
                const ok = act === 'finish-ok';
                ask({
                    title: ok ? 'Misión completada' : 'Misión fallida', text: `Se pondrá el sello ${ok ? '«COMPLETADA»' : '«NO COMPLETADA»'} en «${m.name}».`,
                    label: 'Nota (opcional)', button: ok ? 'Poner sello' : 'Marcar como fallida',
                    run: note => api('finish', {id: m.id, state: ok ? 'Completada' : 'Fallida', note}), anim: [m.id, 'stamp'],
                });
            }
            if (act === 'reopen') run(() => api('finish', {id: m.id, state: 'En curso', note: ''}));
            if (act === 'restore') run(() => api('restore', {id: m.id}), [m.id, 'pin']);
            if (act === 'unpin') ask({
                title: 'Descolgar del tablón', text: `«${m.name}» deja de verse en el tablón, pero sigue guardada en el Registro de Misiones de Archivos del Gremio.`,
                button: 'Descolgar', run: () => api('unpin', {id: m.id}),
            });
        });

        setupEdit();
        setupStart();

        $('#ask-form').addEventListener('submit', async e => {
            e.preventDefault();
            const a = ask.current;
            if (!a) return;
            const btn = $('#ask-submit');
            btn.disabled = true;
            try {
                const r = await a.run($('#ask-form').note.value.trim());
                $('#dlg-ask').close();
                $('#dlg-view').close();
                if (a.anim) animate[a.anim[0]] = a.anim[1];
                await reload();
                if ($('#dlg-history').open) loadHistory();
                toast(r.message || 'Listo.');
            } catch (err) {
                showError($('#ask-error'), err.message);
            } finally {
                btn.disabled = false;
            }
        });
    }

    function ask(a) {
        ask.current = a;
        $('#ask-title').textContent = a.title;
        $('#ask-text').textContent = a.text;
        $('#ask-field').hidden = !a.label;
        $('#ask-label').textContent = a.label || '';
        $('#ask-form').note.value = '';
        const btn = $('#ask-submit');
        btn.textContent = a.button;
        btn.classList.toggle('danger', !!a.danger);
        showError($('#ask-error'), '');
        $('#dlg-ask').showModal();
    }

    async function run(fn, anim) {
        try {
            const r = await fn();
            $('#dlg-view').close();
            if (anim) animate[anim[0]] = anim[1];
            await reload();
            if ($('#dlg-history').open) loadHistory();
            toast(r.message || 'Listo.');
        } catch (err) {
            toast(err.message);
        }
    }

    /* Ingresar / editar */

    // Achica la imagen en el navegador antes de subirla (máx. 1000 × 1500, WebP con
    // transparencia): así una ilustración pesada no choca con el límite de subida del hosting.
    async function shrinkImage(file, maxW = 1000, maxH = 1500) {
        try {
            const bmp = await createImageBitmap(file);
            const scale = Math.min(1, maxW / bmp.width, maxH / bmp.height);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(bmp.width * scale);
            canvas.height = Math.round(bmp.height * scale);
            canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
            let blob = await new Promise(ok => canvas.toBlob(ok, 'image/webp', 0.88));
            // Navegadores sin WebP devuelven PNG.
            if (!blob) blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
            if (!blob || blob.size >= file.size) return file;
            return new File([blob], 'caza.' + (blob.type === 'image/webp' ? 'webp' : 'png'), {type: blob.type});
        } catch (e) {
            return file;   // si el navegador no puede, se sube tal cual
        }
    }

    let draft = null;

    function setupEdit() {
        const form = $('#edit-form');
        const seg = (el, items, key, render) => {
            el.innerHTML = items.map(it => `<button type="button" data-${key}="${it.id}" aria-pressed="false">${render(it)}</button>`).join('');
            el.addEventListener('click', e => {
                const btn = e.target.closest(`[data-${key}]`);
                if (!btn) return;
                const v = btn.dataset[key];
                if (key === 'category') return setCategory(v);
                if (['mode', 'style', 'effect', 'level'].includes(key)) {
                    const P = draft.poster;
                    if (key === 'effect' && (!P.effectColor || P.effectColor === (effects[P.effect] || {}).color)) P.effectColor = (effects[v] || {}).color || P.effectColor;
                    if (key === 'level') P.effectLevel = +v; else P[key] = key === 'style' ? +v : v;
                    return syncEdit();
                }
                draft[key] = key === 'size' || key === 'paper' || key === 'stars' ? +v : v;
                syncEdit();
            });
        };
        // Papel 0 = «Cartel propio»: solo en cazas, la imagen subida es el cartel completo.
        seg($('#paper-choices'), [...S.papers, {id: 0, name: 'Cartel propio'}], 'paper', p => p.id === 0
            ? `<span class="own-poster" aria-hidden="true">🖼</span><span>${esc(p.name)}</span>`
            : `<img src="${esc(p.img)}" alt=""><span>${esc(p.name)}</span>`);
        seg($('#kind-choices'), [{id: 'aviso', label: '📜 Aviso'}, {id: 'caza', label: '🎯 Caza de cabezas'}], 'kind', k => k.label);
        const starItems = Array.from({length: S.maxStars}, (_, i) => ({id: i + 1}));
        seg($('#star-choices'), starItems, 'stars', s => `${'★'.repeat(s.id)}`);
        seg($('#cat-choices'), [{id: 'normal', label: '📜 Misión normal'}, {id: 'excepcional', label: '👑 Misión excepcional'}], 'category', k => k.label);
        if (!S.excAvailable) $('#cat-choices [data-category="excepcional"]').disabled = true;
        if (S.excAvailable) {
            seg($('#mode-choices'), [{id: 'auto', label: '🖋 Cartel automático'}, {id: 'propio', label: '🖼 Cartel personalizado (PNG/WebP)'}], 'mode', k => k.label);
            seg($('#style-choices'), S.templates, 'style', t => `<img src="${esc(t.img)}" alt="" loading="lazy"><span>${String(t.id).padStart(2, '0')} · ${esc(t.name)}</span>`);
            seg($('#effect-choices'), S.effects, 'effect', e => esc(e.name));
            seg($('#level-choices'), [{id: 1, n: 'Discreto'}, {id: 2, n: 'Medio'}, {id: 3, n: 'Intenso'}], 'level', l => l.n);
            $('#blend-select').innerHTML = S.blends.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
            // Ilustración central y cartel propio: se suben apenas se eligen (a media/carteles/).
            const upload = async (input, own, status) => {
                const file = input.files[0];
                if (!file) return;
                status.hidden = false;
                if (own && !/^image\/(png|webp)$/.test(file.type)) { status.textContent = 'El cartel propio debe ser PNG o WebP con transparencia.'; input.value = ''; return; }
                status.textContent = 'Subiendo imagen…';
                const fd = new FormData();
                fd.set('action', 'image');
                fd.set('csrf', S.csrf);
                fd.set('dest', 'cartel');
                fd.set('own', own ? '1' : '0');
                fd.set('name', draft.name || file.name.replace(/\.[^.]+$/, ''));
                fd.set('image', await shrinkImage(file, 1400, 2000));
                try {
                    const res = await fetch(S.api, {method: 'POST', body: fd, credentials: 'same-origin'});
                    let data = null;
                    try { data = await res.json(); } catch (e) { /* respuesta vacía */ }
                    if (!data || !data.ok) throw new Error(data && data.error ? data.error : 'No se pudo subir la imagen. Puede que pese demasiado.');
                    const P = draft.poster;
                    if (own) Object.assign(P, {own: data.path, ownUrl: data.url, ownRatio: data.ratio});
                    else Object.assign(P, {art: data.path, artUrl: data.url, artRatio: data.ratio});
                    status.textContent = 'Imagen lista ✔';
                    syncEdit();
                } catch (ex) {
                    status.textContent = ex.message;
                }
                input.value = '';
            };
            form.art.addEventListener('change', () => upload(form.art, false, $('#art-upload')));
            form.own.addEventListener('change', () => upload(form.own, true, $('#own-upload')));
            $('#art-remove').addEventListener('click', () => { Object.assign(draft.poster, {art: '', artUrl: ''}); syncEdit(); });
        }
        // Recompensas habituales (se proponen al crear).
        form.defNormal.value = S.rewardDefaults.normal;
        form.defExc.value = S.rewardDefaults.excepcional;
        $('#defaults-save').addEventListener('click', async () => {
            try {
                const r = await api('defaults', {normal: +form.defNormal.value || 0, excepcional: +form.defExc.value || 0});
                S.rewardDefaults = r.rewards;
                toast(r.message);
            } catch (ex) {
                showError($('#edit-error'), ex.message);
            }
        });

        // Subir la imagen de la criatura apenas se elige.
        form.image.addEventListener('change', async () => {
            const file = form.image.files[0];
            if (!file) return;
            const status = $('#hunt-upload');
            status.hidden = false;
            status.textContent = 'Subiendo imagen…';
            const fd = new FormData();
            fd.set('action', 'image');
            fd.set('csrf', S.csrf);
            fd.set('name', draft.name || file.name.replace(/\.[^.]+$/, ''));
            fd.set('image', await shrinkImage(file));
            try {
                const res = await fetch(S.api, {method: 'POST', body: fd, credentials: 'same-origin'});
                let data = null;
                try { data = await res.json(); } catch (e) { /* respuesta vacía */ }
                if (!data || !data.ok) throw new Error(data && data.error ? data.error : 'No se pudo subir la imagen. Puede que pese demasiado.');
                draft.imagePath = data.path;
                draft.image = data.url;
                draft.imageRatio = data.ratio;
                status.textContent = 'Imagen lista ✔';
                drawPreview();
            } catch (ex) {
                status.textContent = ex.message;
            }
            form.image.value = '';
        });
        seg($('#size-choices'), S.sizes, 'size', s => esc(s.name));
        seg($('#font-choices'), S.fonts, 'font', f => `<span style="font-family:${esc(f.family)}">${esc(f.name)}</span>`);
        seg($('#ink-choices'), S.inks, 'ink', i => `<i style="background:${esc(i.color)}"></i>${esc(i.name)}`);

        let raf = 0;
        form.addEventListener('input', e => {
            if (e.target && (e.target.name === 'defNormal' || e.target.name === 'defExc')) return;
            for (const k of ['name', 'text', 'reward', 'type', 'details', 'rewardAmount', 'rewardCoin', 'rewardMode']) draft[k] = form[k].value;
            if (S.excAvailable && draft.category === 'excepcional') {
                const P = draft.poster;
                for (const k of ['requester', 'destination', 'duration', 'requirements', 'warnings', 'blend', 'effectColor']) P[k] = form[k].value;
                for (const k of ['minPlayers', 'maxPlayers']) P[k] = form[k].value === '' ? null : +form[k].value;
                for (const k of ['artSize', 'artX', 'artY', 'titleSize']) P[k] = +form[k].value;
                for (const k of ['showReward', 'showCategory', 'showSeal']) P[k] = form[k].checked;
                draft.scale = +form.scale.value / 100;
                syncOutputs();
            }
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(drawPreview);
        });

        form.addEventListener('submit', async e => {
            e.preventDefault();
            const err = $('#edit-error');
            const hunt = draft.kind === 'caza' && draft.category !== 'excepcional';
            if (draft.category === 'excepcional' && draft.poster.mode === 'propio' && !draft.poster.own) return showError(err, 'Sube la imagen del cartel personalizado (PNG o WebP transparente).');
            if (hunt && !draft.imagePath) return showError(err, 'Sube la imagen de la criatura.');
            if (!draft.name.trim() || (!hunt && !draft.text.trim())) return showError(err, hunt ? 'Falta el nombre de la criatura.' : 'Falta el título o el texto del papel.');
            const btn = $('#edit-submit');
            btn.disabled = true;
            try {
                const exc = draft.category === 'excepcional';
                const r = await api('save', {id: draft.id, name: draft.name, text: draft.text, reward: draft.reward, rewardAmount: draft.rewardAmount ?? '', rewardCoin: draft.rewardCoin || 'po', rewardMode: draft.rewardMode || 'personaje', type: draft.type, details: draft.details, paper: draft.paper, size: draft.size, font: draft.font, ink: draft.ink, kind: draft.kind, image: draft.imagePath || '', stars: draft.stars,
                    category: exc ? 'excepcional' : 'normal', poster: exc ? draft.poster : null, scale: draft.scale || 1});
                $('#dlg-edit').close();
                animate[r.id] = draft.id ? '' : 'pin';
                await reload();
                toast(r.message);
            } catch (ex) {
                showError(err, ex.message);
            } finally {
                btn.disabled = false;
            }
        });
    }

    function openEdit(m) {
        draft = m ? {...m} : {id: 0, kind: 'aviso', name: '', text: '', reward: '', type: '', details: '', paper: 1, size: 2, font: 'pluma', ink: 'negra', image: '', imagePath: '', imageRatio: 1, stars: 1, state: 'Publicada', party: [],
            category: 'normal', rewardAmount: S.rewardDefaults.normal || '', rewardCoin: 'po', rewardMode: 'personaje'};
        if (!draft.stars) draft.stars = 1;
        draft.category = draft.category === 'excepcional' ? 'excepcional' : 'normal';
        draft.poster = {...posterDefaults(), ...(m && m.poster ? m.poster : {})};
        draft.scale = m && m.scale ? m.scale : 1;
        for (const id of ['#art-upload', '#own-upload']) if ($(id)) $(id).hidden = true;
        $('#hunt-upload').hidden = true;
        const form = $('#edit-form');
        for (const k of ['name', 'text', 'reward', 'type', 'details']) form[k].value = draft[k] || '';
        form.rewardAmount.value = draft.rewardAmount ? String(draft.rewardAmount) : '';
        form.rewardCoin.value = draft.rewardCoin || 'po';
        form.rewardMode.value = draft.rewardMode || 'personaje';
        fillPoster();
        $('#edit-title').textContent = m ? 'Editar misión' : 'Ingresar misión';
        $('#edit-submit').textContent = m ? 'Guardar cambios' : 'Clavar en el tablón';
        showError($('#edit-error'), '');
        syncEdit();
        openDialog($('#dlg-edit'));
        drawPreview();
        form.name.focus();
    }

    function posterDefaults() {
        const fx = (S.effects || []).find(e => e.id === 'ninguno');
        return {mode: 'auto', style: S.defaultTemplate, requester: '', destination: '', minPlayers: null, maxPlayers: null, duration: '', requirements: '', warnings: '',
            art: '', artUrl: '', artRatio: 1, artSize: 100, artX: 0, artY: 0, blend: 'auto', titleSize: 100, showReward: true, showCategory: true, showSeal: true,
            own: '', ownUrl: '', ownRatio: 0.7, effect: 'ninguno', effectColor: fx ? fx.color : '#e9b44c', effectLevel: 1};
    }

    // Pasa el cartel del borrador a los campos del formulario.
    function fillPoster() {
        if (!S.excAvailable) return;
        const form = $('#edit-form');
        const P = draft.poster;
        for (const k of ['requester', 'destination', 'duration', 'requirements', 'warnings', 'blend', 'effectColor']) form[k].value = P[k] ?? '';
        for (const k of ['minPlayers', 'maxPlayers']) form[k].value = P[k] ?? '';
        for (const k of ['artSize', 'artX', 'artY', 'titleSize']) form[k].value = P[k];
        for (const k of ['showReward', 'showCategory', 'showSeal']) form[k].checked = !!P[k];
        form.scale.value = Math.round((draft.scale || 1) * 100);
        syncOutputs();
    }

    function syncOutputs() {
        const form = $('#edit-form');
        const set = (id, v) => { const o = $('#out-' + id); if (o) o.textContent = v; };
        set('artSize', form.artSize.value + ' %');
        set('artX', form.artX.value);
        set('artY', form.artY.value);
        set('titleSize', form.titleSize.value + ' %');
        set('scale', form.scale.value + ' %');
    }

    // Cambiar de categoría. En una misión nueva, si el pago es el habitual de la otra
    // categoría (o está vacío), se propone el habitual de esta.
    function setCategory(cat) {
        if (cat === 'excepcional' && !S.excAvailable) return;
        const form = $('#edit-form');
        const other = cat === 'excepcional' ? S.rewardDefaults.normal : S.rewardDefaults.excepcional;
        if (!draft.id && (String(draft.rewardAmount || '') === '' || +draft.rewardAmount === +other)) {
            draft.rewardAmount = (cat === 'excepcional' ? S.rewardDefaults.excepcional : S.rewardDefaults.normal) || '';
            form.rewardAmount.value = draft.rewardAmount;
        }
        draft.category = cat;
        if (cat === 'excepcional') draft.kind = 'aviso';
        syncEdit();
    }

    function syncEdit() {
        const exc = draft.category === 'excepcional';
        document.querySelectorAll('#dlg-edit .normal-only').forEach(el => { el.hidden = exc; });
        if ($('#exc-fields')) {
            const P = draft.poster;
            $('#exc-fields').hidden = !exc;
            $('#exc-auto').hidden = P.mode === 'propio';
            $('#exc-own').hidden = P.mode !== 'propio';
            $('#art-remove').hidden = !P.art;
            $('#fx-tune').hidden = P.effect === 'ninguno';
            for (const key of ['mode', 'style', 'effect']) document.querySelectorAll(`[data-${key}]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(P[key]))));
            document.querySelectorAll('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.level === +P.effectLevel)));
            if ($('#edit-form').effectColor.value !== P.effectColor) $('#edit-form').effectColor.value = P.effectColor;
        }
        document.querySelectorAll('[data-category]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.category === draft.category)));
        $('#edit-form').text.maxLength = exc ? 8000 : 1200;
        if (exc) {
            $('#name-label').textContent = 'Nombre de la misión';
            $('#text-label').textContent = 'Descripción completa (se lee al abrir el cartel)';
            $('#text-req').hidden = false;
            for (const key of ['size', 'font', 'ink', 'kind', 'stars', 'paper']) document.querySelectorAll(`[data-${key}]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(draft[key]))));
            return drawPreview();
        }
        const hunt = draft.kind === 'caza';
        // «Cartel propio» solo existe en las cazas.
        if (!hunt && draft.paper === 0) draft.paper = 1;
        $('#hunt-fields').hidden = !hunt;
        document.querySelectorAll('#dlg-edit .text-only').forEach(el => { el.hidden = hunt; });
        document.querySelectorAll('#dlg-edit fieldset.normal-only').forEach(el => { el.hidden = false; });
        $('#paper-choices [data-paper="0"]').hidden = !hunt;
        $('#name-label').textContent = hunt ? 'Nombre de la criatura' : 'Título';
        $('#text-label').textContent = hunt ? 'Descripción (se ve al abrir la misión)' : 'Texto del papel';
        $('#text-req').hidden = hunt;
        for (const key of ['paper', 'size', 'font', 'ink', 'kind', 'stars']) {
            document.querySelectorAll(`[data-${key}]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(draft[key]))));
        }
        drawPreview();
    }

    function drawPreview() {
        const stage = $('#edit-preview');
        if (draft.category === 'excepcional' && draft.poster) {
            const preview = {...draft, category: 'excepcional', name: draft.name || 'Nombre de la misión', state: draft.id ? draft.state : 'Publicada'};
            stage.innerHTML = paperHTML(preview);
            stage.classList.add('is-exc');
            const el = stage.querySelector('.paper');
            // Sin la escala del tablón: la vista previa muestra el cartel completo lo más grande posible.
            el.style.width = '100%';
            fit(el);
            $('#edit-warn').hidden = true;
            return;
        }
        stage.classList.remove('is-exc');
        const hunt = draft.kind === 'caza';
        const preview = {...draft, name: draft.name || (hunt ? 'Nombre de la criatura' : 'Título de la misión'), text: draft.text || (hunt ? 'Sube la imagen de la criatura para verla aquí.' : 'Aquí va el texto del papel…'), state: draft.id ? draft.state : 'Publicada'};
        // Sin imagen todavía, «Cartel propio» se muestra con el primer papel.
        if (hunt && !draft.image && preview.paper === 0) preview.paper = 1;
        stage.innerHTML = paperHTML(preview);
        // La vista previa respeta el tamaño elegido: más chico = menos espacio para el texto.
        const el = stage.querySelector('.paper');
        const scale = preview.paper === 0 ? 1 : (papers[preview.paper].scale || 1);
        el.style.width = Math.min(100, sizes[draft.size].width * scale / sizes[3].width * 100) + '%';
        const ratio = fit(el);
        $('#edit-warn').hidden = hunt || ratio === null || ratio > 0.045 || !draft.text;
    }

    /* Iniciar misión: arrastrar personajes */

    let startMission = null;
    let party = [];
    const chars = Object.fromEntries(S.players.flatMap(p => p.characters.map(c => [c.id, {...c, player: p.name}])));

    function setupStart() {
        const playersEl = $('#start-players');
        playersEl.innerHTML = S.players.map(p => `<button type="button" role="tab" class="start-player" data-player="${esc(p.id)}" aria-selected="false" style="--bg:${esc(p.bg || '#22402F')}">
            <span class="start-player-face">${p.icon ? `<img src="${esc(p.icon)}" alt="">` : esc(p.emoji || p.name.charAt(0))}</span><span>${esc(p.name)}</span></button>`).join('');
        playersEl.addEventListener('click', e => {
            const btn = e.target.closest('[data-player]');
            if (btn) showPlayer(btn.dataset.player);
        });

        // Arrastre con puntero (sirve con ratón y con el dedo). Un toque sin arrastrar
        // también agrega o quita al personaje.
        const dlg = $('#dlg-start');
        const drop = $('#start-drop');
        let drag = null;
        dlg.addEventListener('pointerdown', e => {
            const card = e.target.closest('.char-card');
            if (!card || e.button > 0) return;
            drag = {card, id: card.dataset.char, sx: e.clientX, sy: e.clientY, ghost: null, pointer: e.pointerId, fromParty: !!card.closest('#start-party')};
            card.setPointerCapture(e.pointerId);
        });
        dlg.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            if (!drag.ghost) {
                if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
                drag.ghost = drag.card.cloneNode(true);
                drag.ghost.classList.add('char-ghost');
                dlg.appendChild(drag.ghost);
            }
            drag.ghost.style.left = e.clientX + 'px';
            drag.ghost.style.top = e.clientY + 'px';
            drop.classList.toggle('is-over', overDrop(e));
        });
        const overDrop = e => {
            const r = drop.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        };
        const end = e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            const d = drag;
            drag = null;
            drop.classList.remove('is-over');
            if (d.ghost) {
                d.ghost.remove();
                const inside = overDrop(e);
                if (inside && !party.includes(d.id)) addToParty(d.id);
                if (!inside && d.fromParty) removeFromParty(d.id);
            } else if (e.type === 'pointerup') {
                party.includes(d.id) ? removeFromParty(d.id) : addToParty(d.id);
            }
        };
        dlg.addEventListener('pointerup', end);
        dlg.addEventListener('pointercancel', end);
        dlg.addEventListener('keydown', e => {
            const card = e.target.closest('.char-card');
            if (card && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                const id = card.dataset.char;
                party.includes(id) ? removeFromParty(id) : addToParty(id);
            }
        });

        $('#start-submit').addEventListener('click', async () => {
            const btn = $('#start-submit');
            btn.disabled = true;
            try {
                const r = await api('start', {id: startMission.id, party});
                $('#dlg-start').close();
                animate[startMission.id] = 'pin';
                await reload();
                toast(r.message);
            } catch (err) {
                showError($('#start-error'), err.message);
            } finally {
                btn.disabled = false;
            }
        });
    }

    const charCard = (c, inParty) => `<div class="char-card${inParty ? ' in-party' : ''}${['Muerto', 'Retirado'].includes(c.state) ? ' is-out' : ''}" data-char="${esc(c.id)}" tabindex="0" role="button" aria-pressed="${inParty}" title="${esc(c.name)}">
        <span class="char-face">${c.portrait ? `<img src="${esc(c.portrait)}" alt="" draggable="false">` : `<b>${esc((c.short || c.name).charAt(0))}</b>`}</span>
        <span class="char-name">${esc(c.short || c.name)}${c.class ? `<small>${esc(c.class)}</small>` : ''}${c.state && c.state !== 'Activo' ? `<small class="char-state">${esc(c.state)}</small>` : ''}</span>
        ${inParty ? '<span class="char-remove" aria-hidden="true">×</span>' : ''}
    </div>`;

    const outRank = c => ({Retirado: 1, Muerto: 2}[c.state] || 0);

    function showPlayer(pid) {
        document.querySelectorAll('.start-player').forEach(b => b.setAttribute('aria-selected', String(b.dataset.player === pid)));
        const p = S.players.find(x => x.id === pid);
        $('#start-chars').innerHTML = p
            ? `<p class="start-chars-title">Personajes de ${esc(p.name)}</p><div class="char-grid">${[...p.characters].sort((a, b) => outRank(a) - outRank(b)).map(c => charCard(c, party.includes(c.id))).join('')}</div>`
            : '<p class="start-chars-title">Toca el retrato de un jugador para ver sus personajes.</p>';
        showPlayer.current = pid;
    }

    function drawParty() {
        const list = party.map(id => chars[id] || {id, name: id, short: id});
        $('#start-party').innerHTML = list.map(c => charCard(c, true)).join('');
        $('#start-drop-empty').hidden = party.length > 0;
        $('#start-drop-title').textContent = `${startMission.name} · ${party.length} ${party.length === 1 ? 'personaje' : 'personajes'}`;
        if (showPlayer.current) showPlayer(showPlayer.current);
    }

    function addToParty(id) {
        if (!party.includes(id)) party.push(id);
        drawParty();
        const card = $(`#start-party [data-char="${CSS.escape(id)}"]`);
        if (card) card.classList.add('anim-pin');
    }

    function removeFromParty(id) {
        party = party.filter(x => x !== id);
        drawParty();
    }

    function openStart(m) {
        startMission = m;
        // Personajes que ya no están en la lista de jugadores (p. ej. de un NPC) se conservan.
        for (const c of m.party) if (!chars[c.id]) chars[c.id] = c;
        party = m.party.map(c => c.id);
        $('#start-title').textContent = m.state === 'En curso' ? 'Cambiar grupo' : 'Iniciar misión';
        $('#start-submit').textContent = m.state === 'En curso' ? 'Guardar grupo' : 'Iniciar misión';
        showError($('#start-error'), '');
        showPlayer.current = null;
        showPlayer(null);
        drawParty();
        $('#dlg-start').showModal();
    }

    // Un retrato que no carga se cambia por la inicial (o el emoji del jugador).
    document.addEventListener('error', e => {
        const img = e.target;
        if (!(img instanceof HTMLImageElement) || img.classList.contains('paper-img')) return;
        const holder = img.closest('.start-player-face,.char-face,.paper-face,.view-party li');
        if (!holder) return;
        const label = img.closest('[title]')?.title || img.closest('.start-player')?.textContent || img.closest('li')?.textContent || '?';
        const b = document.createElement(holder.matches('li') ? 'span' : 'b');
        if (holder.matches('li')) b.className = 'face-fallback';
        b.textContent = img.closest('.start-player') ? (S.players.find(p => p.id === img.closest('.start-player').dataset.player)?.emoji || label.trim().charAt(0)) : label.trim().charAt(0);
        img.replaceWith(b);
    }, true);

    /* ---------- Inicio ---------- */

    drawBoard();
    setupBoardPointer();
    setupHistory();
    if (S.admin) setupAdmin();
    // Las letras de Google llegan después: se vuelve a ajustar el texto.
    if (document.fonts) {
        document.fonts.ready.then(() => fitAll());
        document.fonts.addEventListener('loadingdone', () => fitAll());
    }
    // Si el papel cambia mucho de tamaño (girar el móvil) se reajusta.
    let lastW = board.clientWidth;
    window.addEventListener('resize', () => {
        if (Math.abs(board.clientWidth - lastW) > 80) { lastW = board.clientWidth; fitAll(board); }
    });
})();
