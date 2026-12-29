// Mesa de dados (V7): mano de dados + bandeja 3D con física.
//
// - Los dados de «Elige el dado del destino» se juntan en una mano (1d20 + 2d6 + 3),
//   como en el lanzador de Google, y se lanzan todos a la vez.
// - Con animación, todos los dados ruedan a la vez en una bandeja 3D con física
//   (three.js + cannon-es, en rolldice/vendor/dados3d/). Con ventaja/desventaja
//   ruedan dos juegos en paralelo (A y B) y se marca el que se conserva.
// - El resultado de cada dado 3D es la cara que queda arriba. Los dados que la
//   bandeja no tiene (d2, personalizados) usan un azar criptográfico sin sesgo.
// - Si el navegador no tiene WebGL, todo sigue funcionando con la animación
//   anterior (o con el resumen escrito para fórmulas mixtas).
// Se apoya en las funciones de dice.js y jack-features.js (historial, guardadas,
// modo de tirada, aviso de críticos en Discord).

const $ = (id) => document.getElementById(id);
const mesa = $('mesa3d');
const escena = $('dice_animation_scene');

const CON_3D = new Set([4, 6, 8, 10, 12, 20, 100]);
const MAX_3D = 30; // por bandeja; con más dados se muestra el resumen escrito
const CLAVES = {
    mano: 'favor-dados-mano',
    color: 'favor-dados-color'
};
const COLORES = {
    rubi: { name: 'jack-rubi', foreground: '#f6dc8c', background: '#6a1a20', outline: '#2a0b0b', edge: '#4a0f14', texture: 'none', material: 'glass' },
    obsidiana: { name: 'jack-obsidiana', foreground: '#efc66a', background: '#17130f', outline: '#000000', edge: '#2b2118', texture: 'none', material: 'glass' },
    esmeralda: { name: 'jack-esmeralda', foreground: '#f3e4b5', background: '#1d4a37', outline: '#07160f', edge: '#123325', texture: 'none', material: 'glass' },
    hueso: { name: 'jack-hueso', foreground: '#3b2414', background: '#e6d8bb', outline: '#fff6e2', edge: '#c9b590', texture: 'none', material: 'glass' }
};

function leer(clave, porDefecto) {
    try { const v = localStorage.getItem(clave); return v === null ? porDefecto : JSON.parse(v); } catch (e) { return porDefecto; }
}
function guardar(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin almacenamiento */ }
}

// ---------- Azar justo (sin sesgo de módulo) ----------
function azar(caras) {
    caras = Math.max(1, Math.floor(caras));
    if (!window.crypto || !crypto.getRandomValues) return 1 + Math.floor(Math.random() * caras);
    const limite = Math.floor(0x100000000 / caras) * caras;
    const buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limite);
    return 1 + (buf[0] % caras);
}

// Número al azar en [0, 1) con el azar criptográfico (o Math.random si no hay).
function azarReal() {
    if (!window.crypto || !crypto.getRandomValues) return Math.random();
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
}

// Orientación inicial uniforme para un dado 3D (auditoría 2026-12-29).
// El motor gira cada dado al salir sobre un eje con x, y, z siempre positivos,
// así que todos empiezan «mirando» hacia el mismo lado. Con un solo dado eso se
// notaba: en 20 000 tiradas simuladas el d10 sacaba impares un 9 % más, el d4
// sacaba 4 un 8 % más y el d6, d12 y d100 también se desviaban. Con una
// orientación uniforme (cuaternión de Shoemake) la desviación desaparece.
// Se devuelve como eje + ángulo porque es lo que espera spawnDice (a × 2π).
function orientacionAzar() {
    const u1 = azarReal(), u2 = azarReal(), u3 = azarReal();
    const r1 = Math.sqrt(1 - u1), r2 = Math.sqrt(u1);
    let x = r1 * Math.sin(2 * Math.PI * u2), y = r1 * Math.cos(2 * Math.PI * u2);
    let z = r2 * Math.sin(2 * Math.PI * u3), w = r2 * Math.cos(2 * Math.PI * u3);
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }   // q y −q son el mismo giro
    const angulo = 2 * Math.acos(Math.min(1, w));
    const s = Math.sqrt(Math.max(0, 1 - w * w));
    if (s < 1e-6) return { x: 0, y: 0, z: 1, a: 0 };
    return { x: x / s, y: y / s, z: z / s, a: angulo / (2 * Math.PI) };
}

// Resultado con la misma forma que jackRollParsedExpression (historial, paneles…).
function resolver(parsed, valorDe) {
    let total = 0;
    const groups = parsed.terms.map((term) => {
        if (term.type === 'constant') {
            const contribution = term.sign * term.value;
            total += contribution;
            return { ...term, contribution };
        }
        const rolls = [];
        let rawSubtotal = 0;
        for (let i = 0; i < term.amount; i++) {
            const v = valorDe(term.sides);
            rolls.push(v);
            rawSubtotal += v;
        }
        const contribution = term.sign * rawSubtotal;
        total += contribution;
        return { ...term, rolls, rawSubtotal, contribution };
    });
    return { total, groups };
}
window.jackRollParsedExpression = (parsed) => resolver(parsed, azar);

// ---------- La mano ----------
let mano = [];            // [{caras, cantidad}] en el orden en que se añadieron
let ultimaAccion = 'mano'; // 'mano' (se editó) o 'tirada' (se lanzó algo)
let ultimo = null;         // última expresión lanzada (parsed)

(function cargarMano() {
    const d = leer(CLAVES.mano, null);
    if (!d || !Array.isArray(d.mano)) return;
    mano = d.mano
        .map((g) => ({ caras: Number(g.caras), cantidad: Number(g.cantidad) }))
        .filter((g) => Number.isInteger(g.caras) && g.caras >= 1 && g.caras <= 120 && Number.isInteger(g.cantidad) && g.cantidad > 0)
        .slice(0, 12);
    const mod = Number(d.mod);
    if (Number.isInteger(mod) && Math.abs(mod) <= 999) ponerModificador(mod);
})();

function ponerModificador(mod) {
    diceAdvantageAmount = mod;
    diceAdvantageSign = mod < 0 ? '-' : '+';
    const input = $('diceAdvantageAmountInput');
    if (input) input.value = `${mod < 0 ? '-' : '+'}${Math.abs(mod)}`;
}

function dadosEnMano() { return mano.reduce((s, g) => s + g.cantidad, 0); }

function formulaMano() {
    if (!mano.length) return '';
    let f = mano.map((g) => `${g.cantidad}d${g.caras}`).join('+');
    const mod = Number(diceAdvantageAmount) || 0;
    if (mod) f += (mod > 0 ? '+' : '') + mod;
    return f;
}

function pintarMano() {
    const n = dadosEnMano();
    const lanzar = $('mesa_lanzar');
    if (lanzar) {
        lanzar.disabled = n === 0;
        lanzar.textContent = n ? `Lanzar ${formulaMano()}` : 'Lanzar';
    }
    const vaciar = $('mesa_vaciar');
    if (vaciar) vaciar.disabled = n === 0 && !diceAdvantageAmount;
    // Contador sobre cada dado del selector.
    document.querySelectorAll('.dice_roll_button_container .dice_roll_button').forEach((btn) => {
        const caras = carasDeBoton(btn);
        const g = mano.find((x) => x.caras === caras);
        btn.classList.toggle('mesa-en-mano', !!g);
        if (g) btn.dataset.cantidad = String(g.cantidad); else delete btn.dataset.cantidad;
        btn.classList.remove('jack-selected-die');
    });
    guardar(CLAVES.mano, { mano, mod: Number(diceAdvantageAmount) || 0 });
}

function carasDeBoton(btn) {
    const oc = btn.getAttribute('onclick') || '';
    const m = oc.match(/rollDice\((\d+)\)/);
    if (m) return Number(m[1]);
    if (oc.includes('customRollDice')) {
        const v = parseInt($('dice_roll_button_custom_input')?.value, 10);
        return Number.isInteger(v) ? Math.min(Math.max(v, 1), 120) : 16;
    }
    return 0;
}

function anadir(caras) {
    if (dadosEnMano() >= 120) return;
    const g = mano.find((x) => x.caras === caras);
    if (g) g.cantidad++;
    else if (mano.length < 12) mano.push({ caras, cantidad: 1 });
    ultimaAccion = 'mano';
    pintarMano();
}

function quitar(caras) {
    const g = mano.find((x) => x.caras === caras);
    if (!g) return;
    g.cantidad--;
    if (g.cantidad <= 0) mano = mano.filter((x) => x !== g);
    ultimaAccion = 'mano';
    pintarMano();
}

function vaciarMano() {
    mano = [];
    ponerModificador(0);
    ultimaAccion = 'mano';
    pintarMano();
}

function tirarMano() {
    const f = formulaMano();
    if (!f) return;
    try { lanzar(jackParseExpression(f)); } catch (e) { jackExpressionError(e.message); }
}

// La mano solo admite dados que suman; las fórmulas con dados restados van al campo de fórmula.
function manoDesde(parsed) {
    if (parsed.terms.some((t) => t.type === 'dice' && t.sign < 0)) return null;
    const nueva = [];
    let mod = 0;
    parsed.terms.forEach((t) => {
        if (t.type === 'constant') { mod += t.sign * t.value; return; }
        const g = nueva.find((x) => x.caras === t.sides);
        if (g) g.cantidad += t.amount; else nueva.push({ caras: t.sides, cantidad: t.amount });
    });
    if (nueva.length > 12 || Math.abs(mod) > 999 || nueva.some((g) => g.caras > 120)) return null;
    return { mano: nueva, mod };
}

// ---------- Motor 3D ----------
let motor = null;          // clase DiceBox, o false si no hay WebGL
let cargandoMotor = null;
const bandejas = {};       // A y B
let color = COLORES[leer(CLAVES.color, 'rubi')] ? leer(CLAVES.color, 'rubi') : 'rubi';

function hayWebGL() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
}

function cargarMotor() {
    if (motor !== null) return Promise.resolve(motor);
    if (cargandoMotor) return cargandoMotor;
    if (!mesa || !hayWebGL()) { motor = false; return Promise.resolve(false); }
    const url = new URL(mesa.dataset.motor, document.baseURI).href;
    cargandoMotor = import(url)
        .then((m) => (motor = m.default))
        .catch((e) => { console.warn('Dados 3D no disponibles:', e); motor = false; return false; });
    return cargandoMotor;
}

function colorDe(set) {
    if (set === 'A') return COLORES[color];
    return color === 'hueso' ? COLORES.rubi : COLORES.hueso; // B contrasta con A
}

async function bandeja(set) {
    if (bandejas[set]) return bandejas[set];
    const cont = $(set === 'A' ? 'mesa3d_a' : 'mesa3d_b');
    const box = new motor(`#${cont.id}`, {
        assetPath: new URL('vendor/dados3d/', import.meta.url).href,
        sounds: false,
        volume: 60,
        shadows: true,
        theme_surface: 'red-felt',
        theme_customColorset: colorDe(set),
        light_intensity: 0.8,
        strength: 1.1,
        baseScale: 100
    });
    // Cámara un poco más alta: los dados altos junto a las paredes no se cortan.
    const dimensionar = box.setDimensions.bind(box);
    box.setDimensions = function (e) {
        dimensionar(e);
        this.camera.position.z = this.cameraHeight.max * 1.2;
        this.camera.far = this.cameraHeight.max * 1.7;
        this.camera.updateProjectionMatrix();
        this.renderer.render(this.scene, this.camera);
    };
    // El motor escucha «resize» de la ventana y rehace las paredes aunque los dados
    // estén rodando (en el móvil pasa al mostrar u ocultar la barra del navegador).
    // Se quita: el tamaño lo ajusta ajustarTamano(), solo con los dados quietos.
    box.resizeWorld = () => {};
    // Cada dado sale con una orientación al azar uniforme (ver orientacionAzar).
    // Se cambia en los vectores del lanzamiento: la simulación y la animación
    // usan los mismos, así que lo que se ve sigue siendo lo que cuenta.
    const vectores = box.getNotationVectors.bind(box);
    box.getNotationVectors = function (...args) {
        const lanzamiento = vectores(...args);
        (lanzamiento && lanzamiento.vectors || []).forEach((v) => {
            if (v.type !== 'd2') v.axis = orientacionAzar();
        });
        return lanzamiento;
    };
    await box.initialize();
    box._jackColor = colorDe(set).name;
    bandejas[set] = box;
    new ResizeObserver(() => ajustarTamano(box)).observe(cont);
    return box;
}

function ajustarTamano(box) {
    const c = box.container;
    if (box.rolling) { box._jackRedimensionar = true; return; }
    box._jackRedimensionar = false;
    if (!c.clientWidth || !c.clientHeight) return;
    if (box.renderer.domElement.width === c.clientWidth && box.renderer.domElement.height === c.clientHeight) return;
    box.setDimensions({ x: c.clientWidth, y: c.clientHeight });
}

// Dados más pequeños en bandejas chicas o con muchos dados.
function escalar(box, nDados) {
    const c = box.container;
    let s = Math.min(c.clientWidth, c.clientHeight) * 0.27;
    if (nDados > 16) s *= 0.68; else if (nDados > 8) s *= 0.82;
    s = Math.round(Math.max(36, Math.min(92, s)));
    const f = box.DiceFactory;
    if (f.baseScale !== s) {
        f.baseScale = s;
        f.geometries = {};
        f.materials_cache = {};
    }
}

async function prepararColor(box, set) {
    const c = colorDe(set);
    if (box._jackColor === c.name) return;
    await box.updateConfig({ theme_customColorset: c });
    box._jackColor = c.name;
}

function activarSonido(box) {
    if (box.sounds || box._jackSonando) return;
    box._jackSonando = true;
    box.loadSounds().then(() => { box.sounds = true; }).catch(() => {});
}

// Notación para la bandeja: un d100 son dos dados (decenas + unidades).
function dados3D(parsed) {
    const tipos = new Map();
    parsed.terms.forEach((t) => {
        if (t.type !== 'dice' || !CON_3D.has(t.sides)) return;
        if (t.sides === 100) {
            tipos.set('d100', (tipos.get('d100') || 0) + t.amount);
            tipos.set('d10', (tipos.get('d10') || 0) + t.amount);
        } else {
            tipos.set(`d${t.sides}`, (tipos.get(`d${t.sides}`) || 0) + t.amount);
        }
    });
    return tipos;
}
function cuenta3D(parsed) { let n = 0; dados3D(parsed).forEach((v) => { n += v; }); return n; }

// Lanza en una bandeja y devuelve { resultado, fin } en el acto: la física se
// simula primero (por eso el resultado ya se conoce) y luego se reproduce.
async function rodar(set, parsed) {
    const box = await bandeja(set);
    await prepararColor(box, set);
    if (box.rolling) { box.clearDice(); box.rolling = false; } // tirada anterior interrumpida
    ajustarTamano(box);
    const tipos = dados3D(parsed);
    let n = 0; tipos.forEach((v) => { n += v; });
    escalar(box, n);
    activarSonido(box);
    const notacion = [...tipos].map(([tipo, cant]) => `${cant}${tipo}`).join('+');
    const fin = box.roll(notacion);
    // Los dados que la bandeja no tiene se sortean una sola vez y se reutilizan.
    const fuera = [];
    resolver(parsed, (caras) => { if (!CON_3D.has(caras)) fuera.push(azar(caras)); return 0; });
    // valores: [tipo, cara, índice del dado en la bandeja]. El resultado guarda en
    // «dados3d» qué dados de la bandeja forman cada tirada (para poder quitarlos).
    const calcular = (valores) => {
        const colas = {};
        valores.forEach(([tipo, v, i]) => { (colas[tipo] = colas[tipo] || []).push([Number(v), i]); });
        const otros = fuera.slice();
        const dados3d = [];
        const res = resolver(parsed, (caras) => {
            const usados = [];
            const sacar = (tipo, max) => {
                const par = (colas[tipo] || []).shift();
                if (par) usados.push(par[1]);
                const v = par && par[0];
                return Number.isInteger(v) && v >= 1 && v <= max ? v : azar(max);
            };
            let v;
            if (!CON_3D.has(caras)) v = otros.shift();
            else if (caras === 100) {
                const dec = sacar('d100', 100);  // 10…90, y 100 = «00»
                const uni = sacar('d10', 10);    // 1…9, y 10 = «0»
                v = (dec % 100) + (uni % 10) || 100;
            } else v = sacar(`d${caras}`, caras);
            dados3d.push(usados);
            return v;
        });
        res.dados3d = dados3d;
        return res;
    };
    // Lo que calculó la simulación (por si hay que mostrarlo antes de que paren)…
    const simulado = [];
    box.getDiceResults().sets.forEach((s) => s.rolls.forEach((x) => simulado.push([s.type, x.value, x.id])));
    // …y la cara que de verdad quedó arriba al detenerse cada dado: lo que se ve es lo que cuenta.
    const final = () => calcular(box.diceList.map((d, i) => [d.notation.type, d.getFaceValue().value, i]));
    return { resultado: calcular(simulado), final, fin };
}

// ---------- Escena ----------
function mostrarMesa(si, doble = false) {
    if (!mesa) return;
    escena?.classList.remove('mesa3d-reposo');
    mesa.hidden = !si;
    mesa.classList.toggle('doble', !!doble);
    $('mesa3d_b').hidden = !doble;
    const wrapper = $('dice_wrapper');
    const sombra = escena?.querySelector(':scope > .s_d_container');
    if (si) {
        // Primero se limpian las escenas antiguas (vuelven a mostrar el dado CSS)…
        if (typeof jackHideDualDiceStage === 'function') jackHideDualDiceStage();
        $('jack_expression_stage')?.remove();
        // …y después se oculta el dado CSS bajo la bandeja.
        if (wrapper) wrapper.style.display = 'none';
        if (sombra) sombra.style.display = 'none';
    }
    escena?.classList.toggle('mesa3d-activa', !!si);
    $('dice_log_container')?.classList.toggle('con-mesa3d', !!si);
}

function extrasTexto(res) {
    return res.groups.filter((g) => g.type === 'constant' || !CON_3D.has(g.sides)).map((g) => {
        if (g.type === 'constant') return `${g.sign < 0 ? '−' : '+'}${g.value}`;
        return `${g.sign < 0 ? '−' : ''}${g.amount}d${g.sides}: ${g.rolls.join(', ')}`;
    });
}

function pintarExtras(res) {
    const caja = $('mesa3d_extra');
    if (!caja) return;
    caja.replaceChildren(...extrasTexto(res).map((t) => {
        const s = document.createElement('span');
        s.textContent = t;
        return s;
    }));
}

function estado(texto) {
    const p = $('mesa3d_estado');
    if (p) p.textContent = texto;
}

// ---------- Lanzar ----------
let pendiente = null;
let enMesa = null; // última tirada que sigue en la bandeja 3D (para quitar dados)

function pintarGanador(first, second, chosen) {
    pintarExtras(chosen);
    const gana = !second ? '' : (chosen === first ? 'A' : 'B');
    $('mesa3d_a').classList.toggle('gana', gana === 'A');
    $('mesa3d_a').classList.toggle('pierde', gana === 'B');
    $('mesa3d_b').classList.toggle('gana', gana === 'B');
    $('mesa3d_b').classList.toggle('pierde', gana === 'A');
}

function elegir(first, second, modo) {
    if (!second) return { chosen: first, comparisonText: '' };
    const chosen = modo === 'advantage'
        ? (first.total >= second.total ? first : second)
        : (first.total <= second.total ? first : second);
    return { chosen, comparisonText: `${jackModeLabel(modo)}: A ${first.total} / B ${second.total} → ${chosen.total}` };
}

function revelar(datos) {
    if (datos.hecho) return;
    datos.hecho = true;
    clearTimeout(datos.reloj);
    Object.values(bandejas).forEach((box) => { if (box._jackRedimensionar) setTimeout(() => ajustarTamano(box), 0); });
    if (pendiente === datos) pendiente = null;
    const { parsed, first, second, modo, con3D } = datos;
    const { chosen, comparisonText } = elegir(first, second, modo);
    jackLastRollKind = 'expression';
    jackLastExpression = parsed.normalized;
    jackLastExpressionResult = { parsed, first, second, chosen };

    const main = $('dice_main_result_container');
    const compact = $('roll_history_container');
    if (main) main.style.display = 'block';
    if (compact) compact.style.display = 'none';

    jackPopulateExpressionResultPanels(parsed, chosen);
    updateJackRollModeDetail(false);
    const detalle = $('jack_roll_mode_detail')?.querySelector('span:last-child');
    if (detalle) detalle.textContent = comparisonText || `Fórmula: ${jackExpressionBreakdownText(chosen)}`;

    if (con3D) {
        enMesa = { parsed, first, second, modo, deLaMano: esDeLaMano(parsed) };
        pintarGanador(first, second, chosen);
        estado(`Total ${chosen.total} · toca un dado para quitarlo`);
    } else {
        enMesa = null;
        mostrarMesa(false);
        jackRenderExpressionStage(parsed, chosen, comparisonText);
    }
    window.jackAddExpressionHistory(parsed, chosen, comparisonText);
    jackAddExpressionCompactHistory(parsed, chosen);
    triggerMainElementAnimation('animation');
    avisarCritico(parsed, chosen, modo);
}

// Un 20 o un 1 natural en un único d20 se avisa en Discord (si el DM lo activó).
function avisarCritico(parsed, chosen, modo) {
    const cfg = window.FAVOR_DADOS;
    if (!cfg || !cfg.aviso) return;
    const dados = parsed.terms.filter((t) => t.type === 'dice');
    if (dados.length !== 1 || dados[0].sides !== 20 || dados[0].amount !== 1 || dados[0].sign < 0) return;
    const g = chosen.groups.find((x) => x.type === 'dice');
    const die = g?.rolls?.[0];
    if (die !== 20 && die !== 1) return;
    fetch(cfg.aviso, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf },
        body: JSON.stringify({ die, total: chosen.total, label: parsed.normalized, mode: modo }),
        credentials: 'same-origin'
    }).catch(() => {});
}

function etiquetaLanzando(parsed) {
    const label = `${parsed.normalized}${jackRollMode === 'normal' ? '' : ` · ${jackModeLabel()}`}`;
    ['roll_animation_element_name_left_text_main', 'roll_history_element_name_left_text_main'].forEach((id) => {
        const el = $(id); if (el) el.textContent = label;
    });
    ['roll_animation_element_result_center_text_main', 'roll_history_element_result_center_text_main'].forEach((id) => {
        const el = $(id); if (el) el.textContent = 'Lanzando…';
    });
    ['roll_animation_element_result_left_text_main', 'roll_history_element_result_left_text_main'].forEach((id) => {
        const el = $(id); if (el) el.textContent = '…';
    });
}

// Sin WebGL: una tirada de un solo tipo de dado usa la animación clásica.
const rollDiceClasico = window.rollDice;
function lanzarClasico(parsed) {
    const dados = parsed.terms.filter((t) => t.type === 'dice');
    if (dados.length !== 1 || dados[0].sign < 0 || dados[0].amount > 120 || dados[0].sides > 120) return false;
    const mod = parsed.terms.filter((t) => t.type === 'constant').reduce((s, t) => s + t.sign * t.value, 0);
    if (Math.abs(mod) > 999) return false;
    mostrarMesa(false);
    diceAmount = dados[0].amount;
    const amountInput = $('diceAmountInput');
    if (amountInput) amountInput.value = diceAmount;
    const modoAntes = diceAdvantageAmount;
    ponerModificador(mod);
    rollDiceClasico(dados[0].sides);
    // El modificador de la mano no cambia por lanzar una fórmula.
    if (mod !== modoAntes) { ponerModificador(modoAntes); }
    return true;
}

async function lanzar(parsed) {
    if (pendiente) revelar(pendiente);
    enMesa = null;
    ultimo = parsed;
    ultimaAccion = 'tirada';
    jackExpressionError('');
    goToSection('rollSection');
    cancelPreviousAnimations();

    const modo = jackRollMode;
    const animar = rollMode === 'animation';
    if (animar && motor === null) {
        etiquetaLanzando(parsed);
        await cargarMotor();
    }

    const n3d = cuenta3D(parsed);
    const con3D = animar && motor && n3d > 0 && n3d <= MAX_3D;

    if (animar && !motor && lanzarClasico(parsed)) return;

    rollIndex++;
    if (!con3D) {
        revelar({ parsed, modo, con3D: false, first: resolver(parsed, azar), second: modo !== 'normal' ? resolver(parsed, azar) : null });
        return;
    }

    const datos = { parsed, modo, con3D: true };
    pendiente = datos;
    mostrarMesa(true, modo !== 'normal');
    ['mesa3d_a', 'mesa3d_b'].forEach((id) => $(id).classList.remove('gana', 'pierde'));
    $('mesa3d_extra').replaceChildren();
    estado('Lanzando…');
    etiquetaLanzando(parsed);
    try {
        const a = await rodar('A', parsed);
        const b = modo !== 'normal' ? await rodar('B', parsed) : null;
        datos.first = a.resultado;
        datos.second = b ? b.resultado : null;
        if (datos.hecho) return;
        // Se revela al detenerse los dados (o, como mucho, a los 9 s).
        datos.reloj = setTimeout(() => revelar(datos), 9000);
        Promise.all([a.fin, b && b.fin]).then(() => {
            if (datos.hecho) return;
            datos.first = a.final();
            if (b) datos.second = b.final();
            revelar(datos);
        });
    } catch (e) {
        console.warn('Fallo de la bandeja 3D:', e);
        motor = false;
        if (pendiente === datos) pendiente = null;
        datos.hecho = true;
        mostrarMesa(false);
        revelar({ parsed, modo, con3D: false, first: resolver(parsed, azar), second: modo !== 'normal' ? resolver(parsed, azar) : null });
    }
}

// ---------- Quitar un dado tocándolo en la bandeja ----------
function dadoBajo(box, ev) {
    const canvas = box.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    const enPantalla = (v) => { const p = v.clone().project(box.camera); return [(p.x + 1) / 2 * r.width, (1 - p.y) / 2 * r.height]; };
    let mejor = -1;
    let dist = Infinity;
    box.diceList.forEach((d, i) => {
        if (!d.parent || d.getLastValue().reason === 'remove') return;
        const [cx, cy] = enPantalla(d.position);
        const borde = d.position.clone();
        borde.x += box.DiceFactory.baseScale;
        const [bx, by] = enPantalla(borde);
        const radio = Math.max(18, Math.hypot(bx - cx, by - cy));
        const dd = Math.hypot(x - cx, y - cy);
        if (dd <= radio && dd < dist) { dist = dd; mejor = i; }
    });
    return mejor;
}

// Ubica la tirada (grupo, posición) que formó un dado de la bandeja.
function tiradaDe(res, indice) {
    let k = 0;
    for (let gi = 0; gi < res.groups.length; gi++) {
        const g = res.groups[gi];
        if (g.type !== 'dice') continue;
        for (let ri = 0; ri < g.rolls.length; ri++, k++) {
            if ((res.dados3d[k] || []).includes(indice)) return { gi, ri, k };
        }
    }
    return null;
}

function sinTirada(res, gi, ri) {
    const groups = res.groups.map((g) => (g.type === 'dice' ? { ...g, rolls: g.rolls.slice() } : { ...g }));
    const g = groups[gi];
    let k = 0;
    for (let i = 0; i < gi; i++) if (groups[i].type === 'dice') k += groups[i].rolls.length;
    k += ri;
    const dados3d = res.dados3d.slice();
    const quitados = dados3d.splice(k, 1)[0] || [];
    const [v] = g.rolls.splice(ri, 1);
    g.amount -= 1;
    g.rawSubtotal -= v;
    g.contribution = g.sign * g.rawSubtotal;
    const quedan = groups.filter((x) => x.type !== 'dice' || x.amount > 0);
    const total = quedan.reduce((sum, x) => sum + x.contribution, 0);
    return { res: { total, groups: quedan, dados3d }, quitados };
}

function esDeLaMano(parsed) {
    const f = formulaMano();
    if (!f) return false;
    try { return jackParseExpression(f).normalized === parsed.normalized; } catch (e) { return false; }
}

function parsedDe(res) {
    const terms = res.groups.map((g) => (g.type === 'dice'
        ? { type: 'dice', sign: g.sign, amount: g.amount, sides: g.sides }
        : { type: 'constant', sign: g.sign, value: g.value }));
    const normalized = terms.map((t, i) => {
        const pre = t.sign < 0 ? '-' : (i === 0 ? '' : '+');
        return t.type === 'dice' ? `${pre}${t.amount}d${t.sides}` : `${pre}${t.value}`;
    }).join('') || '0';
    return { terms, normalized, totalDice: terms.reduce((n, t) => n + (t.type === 'dice' ? t.amount : 0), 0) };
}

let quitando = false;

function puedeQuitar(set) {
    const box = bandejas[set];
    return !quitando && !pendiente && enMesa && box && !box.rolling ? box : null;
}

async function quitarDadoEn(set, ev) {
    const box = puedeQuitar(set);
    if (!box) return;
    const indice = dadoBajo(box, ev);
    if (indice < 0) return;
    quitando = true;
    try { await quitarDado(set, indice); } finally { quitando = false; }
}

async function quitarDado(set, indice) {
    const propio = set === 'A' ? enMesa.first : enMesa.second;
    if (!propio) return;
    const pos = tiradaDe(propio, indice);
    if (!pos) return;
    const caras = propio.groups[pos.gi].sides;

    // En ventaja/desventaja se quita el mismo dado de los dos juegos.
    const cambios = [['A', enMesa.first], ['B', enMesa.second]].filter(([, r]) => r).map(([s, r]) => [s, sinTirada(r, pos.gi, pos.ri)]);
    for (const [s, { quitados }] of cambios) {
        const b = bandejas[s];
        const vivos = quitados.filter((i) => b.diceList[i] && b.diceList[i].parent);
        if (vivos.length) await b.remove(vivos);
    }
    const first = cambios[0][1].res;
    const second = cambios[1] ? cambios[1][1].res : null;
    const parsed = parsedDe(first);
    const { chosen, comparisonText } = elegir(first, second, enMesa.modo);
    // Si la tirada salió de la mano, la mano también pierde ese dado (así «Lanzar» lo repite sin él).
    if (enMesa.deLaMano) quitar(caras);
    enMesa = { parsed, first, second, modo: enMesa.modo, deLaMano: enMesa.deLaMano };
    ultimo = parsed.totalDice ? parsed : null;
    jackLastExpression = parsed.normalized;
    jackLastExpressionResult = { parsed, first, second, chosen };

    jackPopulateExpressionResultPanels(parsed, chosen);
    const detalle = $('jack_roll_mode_detail')?.querySelector('span:last-child');
    if (detalle) detalle.textContent = comparisonText || `Fórmula: ${jackExpressionBreakdownText(chosen)}`;
    pintarGanador(first, second, chosen);
    estado(`Quitaste un d${caras} · total ${chosen.total}`);
}

// ---------- Enganches con el lanzador existente ----------
// En escritorio la página no se desplaza al lanzar ni al elegir dados: solo se acerca
// lo justo si la bandeja (o el selector) no se ve. En móvil sigue la hoja inferior.
const irOriginal = window.goToSection;
window.goToSection = function (seccion) {
    if (matchMedia('(max-width: 819px)').matches) return irOriginal(seccion);
    const escena = $('dice_animation_scene');
    const el = seccion === 'rollSection'
        ? (escena && escena.offsetParent ? escena : $('dice_log_container'))
        : $('dice_attribute_container');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const alto = window.innerHeight;
    const seVe = r.height > alto ? (r.top >= 0 && r.top < alto * 0.3) : (r.top >= 0 && r.bottom <= alto);
    if (!seVe) el.scrollIntoView({ behavior: 'smooth', block: r.height > alto ? 'start' : 'nearest' });
};

window.rollDiceExpression = function () {
    const input = $('jack_expression_input');
    let parsed;
    try {
        parsed = jackParseExpression(input ? input.value : '');
    } catch (e) {
        jackExpressionError(e.message || 'No pude interpretar esa tirada.');
        return;
    }
    if (input) input.value = parsed.normalized;
    lanzar(parsed);
};

// Tocar un dado del selector lo añade a la mano.
window.rollDice = function (caras) {
    if (caras === 'clickDice') return window.rollAgain();
    caras = Number(caras);
    if (!Number.isInteger(caras) || caras < 1) return;
    anadir(caras);
};

window.rollAgain = function () {
    if (ultimo) return lanzar(ultimo);
    if (dadosEnMano()) return tirarMano();
    anadir(20);
    return tirarMano();
};

['addDiceAdvantageAmount', 'updateDiceAdvantageAmount'].forEach((nombre) => {
    const original = window[nombre];
    if (typeof original !== 'function') return;
    window[nombre] = function (...args) {
        const r = original.apply(this, args);
        ultimaAccion = 'mano';
        pintarMano();
        return r;
    };
});

const resetAntes = window.resetDiceAttributes;
window.resetDiceAttributes = function () {
    resetAntes();
    vaciarMano();
};

const toggleAntes = window.toggleAnimationHistory;
window.toggleAnimationHistory = function () {
    toggleAntes();
    const r = jackLastExpressionResult;
    if (rollMode === 'animation' && motor && r && ultimo && cuenta3D(ultimo) > 0 && cuenta3D(ultimo) <= MAX_3D && bandejas.A) {
        mostrarMesa(true, !!r.second);
    }
};

// «Guardar tirada actual»: la mano si fue lo último que se tocó; si no, lo último lanzado.
const guardarAntes = window.saveCurrentRoll;
window.saveCurrentRoll = function () {
    if (ultimaAccion === 'mano' && dadosEnMano()) {
        jackLastRollKind = 'expression';
        jackLastExpression = jackParseExpression(formulaMano()).normalized;
    }
    return guardarAntes();
};

window.loadSavedRoll = function (id, rollNow = false) {
    const preset = jackStorageRead().find((item) => item.id === id);
    if (!preset) return;
    setAdvantageMode(preset.mode || 'normal');
    let parsed = null;
    try {
        parsed = (preset.type === 'expression' || preset.expression)
            ? jackParseExpression(preset.expression || '')
            : jackParseExpression(`${Number(preset.amount) || 1}d${Number(preset.sides) || 20}${Number(preset.modifier) ? (Number(preset.modifier) < 0 ? '' : '+') + Number(preset.modifier) : ''}`);
    } catch (e) { return; }
    const m = manoDesde(parsed);
    if (m) {
        mano = m.mano;
        ponerModificador(m.mod);
        ultimaAccion = 'mano';
        pintarMano();
    } else {
        const input = $('jack_expression_input');
        if (input) input.value = parsed.normalized;
    }
    if (rollNow) lanzar(parsed);
    else goToSection('selectDice');
};

// ---------- Controles de la mesa ----------
function pintarTitulos() {
    document.querySelectorAll('.dice_roll_button_container .dice_roll_button').forEach((btn) => {
        const caras = carasDeBoton(btn);
        if (caras) btn.title = `Añadir un d${caras} (clic derecho: quitar uno)`;
    });
}

document.querySelectorAll('.dice_roll_button_container .dice_roll_button').forEach((btn) => {
    btn.addEventListener('contextmenu', (ev) => {
        const caras = carasDeBoton(btn);
        if (!mano.some((g) => g.caras === caras)) return;
        ev.preventDefault();
        quitar(caras);
    });
});

$('mesa_lanzar')?.addEventListener('click', tirarMano);
$('mesa_vaciar')?.addEventListener('click', vaciarMano);
$('dice_roll_button_custom_input')?.addEventListener('change', () => { pintarTitulos(); pintarMano(); });

const selColor = $('mesa_color');
if (selColor) {
    selColor.value = color;
    selColor.addEventListener('change', () => {
        color = COLORES[selColor.value] ? selColor.value : 'rubi';
        guardar(CLAVES.color, color);
        pintarMuestras();
    });
}
// Muestras de color grandes (más visibles que el desplegable, que queda oculto).
const muestras = document.querySelectorAll('.mesa-muestra[data-color]');
function pintarMuestras() {
    muestras.forEach((b) => b.setAttribute('aria-checked', b.dataset.color === color ? 'true' : 'false'));
}
muestras.forEach((b) => b.addEventListener('click', () => {
    if (!COLORES[b.dataset.color]) return;
    color = b.dataset.color;
    guardar(CLAVES.color, color);
    if (selColor) selColor.value = color;
    pintarMuestras();
}));
pintarMuestras();

// Tocar un dado de la bandeja lo quita (como en el lanzador de Google).
mesa?.addEventListener('click', (ev) => {
    const caja = ev.target.closest('.mesa3d-bandeja');
    if (caja) quitarDadoEn(caja.dataset.set, ev);
});
// Con ratón, la mano del cursor avisa de qué dado se puede quitar.
mesa?.addEventListener('mousemove', (ev) => {
    const caja = ev.target.closest('.mesa3d-bandeja');
    if (!caja) return;
    const box = puedeQuitar(caja.dataset.set);
    caja.style.cursor = box && dadoBajo(box, ev) >= 0 ? 'pointer' : '';
});

pintarTitulos();
pintarMano();

// Antes de la primera tirada no se enseña el dado antiguo (ya no se usa con la bandeja 3D).
if (mesa && hayWebGL()) escena?.classList.add('mesa3d-reposo');

// El motor se descarga cuando la página ya está quieta, para no retrasarla.
const precargar = () => cargarMotor();
if ('requestIdleCallback' in window) requestIdleCallback(precargar, { timeout: 4000 });
else setTimeout(precargar, 2000);

// Para las pruebas automáticas.
window.favorMesa = { lanzar: (f) => lanzar(jackParseExpression(f)), mano: () => mano.map((g) => ({ ...g })), cargarMotor };
