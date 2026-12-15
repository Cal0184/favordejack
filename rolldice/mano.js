// «Mano de dados»: tirada rápida al estilo del lanzador de dados de Google.
// Se tocan varios dados para juntarlos (1d20 + 2d6…), se ajusta un modificador
// y se lanzan todos a la vez. Reutiliza el lanzador de fórmulas existente
// (rollDiceExpression), así que conserva la animación, el modo ventaja/desventaja,
// el historial, «Lanzar de nuevo» y «Guardar tirada actual».
(() => {
    const panel = document.getElementById('jack_pool_panel');
    if (!panel) return;

    const CLAVE = 'favor-dados-mano';
    const MAX_DADOS = 100;
    const MAX_MOD = 999;
    const chips = document.getElementById('jack_pool_chips');
    const modOut = document.getElementById('jack_pool_mod');
    const rollBtn = document.getElementById('jack_pool_roll');
    const clearBtn = document.getElementById('jack_pool_clear');

    // Orden en que se añadieron los tipos de dado → cantidad.
    let mano = [];
    let mod = 0;

    function leer() {
        try {
            const d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
            if (!d || !Array.isArray(d.mano)) return;
            mano = d.mano
                .map(g => ({ caras: Number(g.caras), cantidad: Number(g.cantidad) }))
                .filter(g => Number.isInteger(g.caras) && g.caras > 0 && g.caras <= 100
                    && Number.isInteger(g.cantidad) && g.cantidad > 0);
            mod = Math.max(-MAX_MOD, Math.min(MAX_MOD, Number(d.mod) || 0));
        } catch (e) { /* sin almacenamiento: mano vacía */ }
    }

    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify({ mano, mod })); } catch (e) { /* ignorar */ }
    }

    function totalDados() {
        return mano.reduce((s, g) => s + g.cantidad, 0);
    }

    function formula() {
        let f = mano.map(g => `${g.cantidad}d${g.caras}`).join('+');
        if (mod) f += (mod > 0 ? '+' : '') + mod;
        return f;
    }

    function textoMod() {
        return (mod >= 0 ? '+' : '−') + Math.abs(mod);
    }

    function pintar() {
        chips.textContent = '';
        if (!mano.length) {
            const vacio = document.createElement('span');
            vacio.className = 'jack-pool-empty';
            vacio.textContent = 'Tu mano está vacía: toca un dado.';
            chips.append(vacio);
        }
        mano.forEach(g => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'jack-pool-chip';
            b.dataset.caras = String(g.caras);
            b.title = `Quitar un d${g.caras}`;
            b.setAttribute('aria-label', `${g.cantidad} d${g.caras}. Quitar uno`);
            const t = document.createElement('span');
            t.textContent = `${g.cantidad}d${g.caras}`;
            const x = document.createElement('span');
            x.className = 'jack-pool-chip-x';
            x.setAttribute('aria-hidden', 'true');
            x.textContent = '×';
            b.append(t, x);
            chips.append(b);
        });
        modOut.textContent = textoMod();
        const n = totalDados();
        rollBtn.disabled = n === 0;
        clearBtn.disabled = n === 0 && mod === 0;
        rollBtn.textContent = n ? `Lanzar la mano · ${n} ${n === 1 ? 'dado' : 'dados'}` : 'Lanzar la mano';
        panel.querySelectorAll('.jack-pool-add').forEach(btn => {
            const g = mano.find(x => x.caras === Number(btn.dataset.sides));
            btn.classList.toggle('en-mano', !!g);
            btn.dataset.cantidad = g ? String(g.cantidad) : '';
        });
        guardar();
    }

    function anadir(caras) {
        if (totalDados() >= MAX_DADOS) return;
        const g = mano.find(x => x.caras === caras);
        if (g) g.cantidad++;
        else mano.push({ caras, cantidad: 1 });
        pintar();
    }

    function quitar(caras) {
        const g = mano.find(x => x.caras === caras);
        if (!g) return;
        g.cantidad--;
        if (g.cantidad <= 0) mano = mano.filter(x => x !== g);
        pintar();
    }

    function lanzar() {
        if (!totalDados() || typeof window.rollDiceExpression !== 'function') return;
        const input = document.getElementById('jack_expression_input');
        if (!input) return;
        input.value = formula();
        window.rollDiceExpression();
    }

    panel.addEventListener('click', ev => {
        const add = ev.target.closest('.jack-pool-add');
        if (add) { anadir(Number(add.dataset.sides)); return; }
        const chip = ev.target.closest('.jack-pool-chip');
        if (chip) { quitar(Number(chip.dataset.caras)); return; }
        const m = ev.target.closest('[data-mod]');
        if (m) {
            mod = Math.max(-MAX_MOD, Math.min(MAX_MOD, mod + Number(m.dataset.mod)));
            pintar();
        }
    });
    // Clic derecho sobre un dado del selector: quitar uno (como atajo).
    panel.querySelectorAll('.jack-pool-add').forEach(btn => {
        btn.addEventListener('contextmenu', ev => {
            if (!btn.classList.contains('en-mano')) return;
            ev.preventDefault();
            quitar(Number(btn.dataset.sides));
        });
    });
    rollBtn.addEventListener('click', lanzar);
    clearBtn.addEventListener('click', () => { mano = []; mod = 0; pintar(); });

    leer();
    pintar();
})();
