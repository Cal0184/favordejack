/*
 * Estadísticas del Gremio · motor de cálculo (sin interfaz).
 *
 * Lo usan la página de Estadísticas y el folio de cada personaje en Archivos.
 * Todo se calcula con los datos reales que entrega api.php: un valor que no
 * existe es null y NUNCA cuenta como 0. Cada resultado lleva su cobertura
 * («calculado con 87 de 132 personajes») para que se vea cuánto falta.
 */
(function (global) {
    'use strict';

    const AB = [
        {k: 'fue', n: 'Fuerza', c: 'FUE', i: 'martillo'},
        {k: 'des', n: 'Destreza', c: 'DES', i: 'pluma'},
        {k: 'con', n: 'Constitución', c: 'CON', i: 'corazon'},
        {k: 'int', n: 'Inteligencia', c: 'INT', i: 'libro'},
        {k: 'sab', n: 'Sabiduría', c: 'SAB', i: 'ojo'},
        {k: 'car', n: 'Carisma', c: 'CAR', i: 'corona'},
    ];
    const ESTADOS = ['Activo', 'Retirado', 'Desaparecido', 'Schrödinger', 'Muerto'];
    const COBRE = {ppt: 1000, po: 100, pl: 10, pc: 1};

    /* ------------------------------------------------------- números */
    const mod = s => (s == null ? null : Math.floor((s - 10) / 2));
    const signo = n => (n == null ? '—' : (n > 0 ? '+' + n : String(n)));
    const nums = arr => arr.filter(v => typeof v === 'number' && Number.isFinite(v));
    function media(arr) { const a = nums(arr); return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null; }
    function suma(arr) { return nums(arr).reduce((s, v) => s + v, 0); }
    function cuantil(sorted, q) {
        if (!sorted.length) return null;
        const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
    }
    function resumen(arr) {
        const a = nums(arr).slice().sort((x, y) => x - y);
        if (!a.length) return {n: 0, media: null, mediana: null, min: null, max: null, q1: null, q3: null, desv: null};
        const m = media(a);
        const desv = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
        return {n: a.length, media: m, mediana: cuantil(a, .5), min: a[0], max: a[a.length - 1], q1: cuantil(a, .25), q3: cuantil(a, .75), desv};
    }
    /** Porcentaje de valores estrictamente menores + la mitad de los iguales (rango percentil). */
    function percentil(arr, v) {
        const a = nums(arr);
        if (!a.length || v == null) return null;
        let menor = 0, igual = 0;
        a.forEach(x => { if (x < v) menor++; else if (x === v) igual++; });
        return Math.round(((menor + igual / 2) / a.length) * 100);
    }
    /** Puesto con empates: 1 + cuántos tienen un valor estrictamente mejor. */
    function puesto(arr, v, mayor = true) {
        if (v == null) return null;
        return 1 + nums(arr).filter(x => (mayor ? x > v : x < v)).length;
    }
    function gini(arr) {
        const a = nums(arr).filter(v => v >= 0).sort((x, y) => x - y);
        const n = a.length, t = suma(a);
        if (n < 2 || t <= 0) return null;
        let acc = 0;
        a.forEach((v, i) => { acc += (2 * (i + 1) - n - 1) * v; });
        return acc / (n * t);
    }
    function lorenz(arr) {
        const a = nums(arr).filter(v => v >= 0).sort((x, y) => x - y);
        const t = suma(a);
        let acc = 0;
        const pts = [{x: 0, y: 0}];
        a.forEach((v, i) => { acc += v; pts.push({x: (i + 1) / a.length, y: t ? acc / t : 0}); });
        return pts;
    }
    const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
    const fmt = (n, dec = 1) => (n == null ? '—' : Number(n).toLocaleString('es-CL', {maximumFractionDigits: dec, minimumFractionDigits: 0}));
    function po(cobre) {
        if (cobre == null) return '—';
        const v = cobre / 100;
        return (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('es-CL') : v.toLocaleString('es-CL', {maximumFractionDigits: 2})) + ' po';
    }
    const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    /* ------------------------------------------------------- reglas 5e */
    const bonComp = nivel => (nivel ? 2 + Math.floor((nivel - 1) / 4) : null);
    function magiaDe(p, crit) {
        const clases = (p.clases || []).map(c => c.clase);
        if (!clases.length && p.clase) clases.push(p.clase);
        const tipos = clases.map(c => (crit.clases || {})[c]?.magia || 'desconocida');
        if (!clases.length) return {tipo: 'desconocida', aptitud: null};
        const orden = ['completa', 'pacto', 'media', 'ninguna', 'desconocida'];
        const tipo = tipos.sort((a, b) => orden.indexOf(a) - orden.indexOf(b))[0];
        const cl = clases.find(c => (crit.clases || {})[c]?.magia === tipo);
        return {tipo, aptitud: cl ? (crit.clases[cl].aptitud || null) : null, clase: cl || null, multiclase: clases.length > 1};
    }
    /** Nivel de conjuro más alto según la tabla de su clase (solo clase única y nivel conocido). */
    function nivelConjuroMax(tipo, nivel) {
        if (!nivel) return null;
        if (tipo === 'completa') return Math.min(9, Math.ceil(nivel / 2));
        if (tipo === 'pacto') return Math.min(5, Math.ceil(nivel / 2));
        if (tipo === 'media') return nivel < 2 ? 0 : Math.min(5, Math.floor((nivel - 1) / 4) + 1);
        return 0;
    }

    /* ------------------------------------------------------- filtros */
    function filtrosVacios() {
        return {buscar: '', jugador: '', estados: ESTADOS.slice(), npc: false, raza: '', linaje: '', clase: '', nivelMin: '', nivelMax: '',
            multiclase: '', sexo: '', hoja: '', desde: '', hasta: ''};
    }
    function cumple(p, f) {
        if (!f) return true;
        if (!f.npc && p.npc) return false;
        if (f.estados && f.estados.length < ESTADOS.length && !f.estados.includes(p.estado)) return false;
        if (f.jugador && p.jugador !== f.jugador) return false;
        if (f.raza && p.raza !== f.raza) return false;
        if (f.linaje && p.linaje !== f.linaje) return false;
        if (f.clase && !(p.clases || []).some(c => c.clase === f.clase) && p.clase !== f.clase) return false;
        if (f.nivelMin !== '' && f.nivelMin != null && !(p.nivel >= Number(f.nivelMin))) return false;
        if (f.nivelMax !== '' && f.nivelMax != null && !(p.nivel != null && p.nivel <= Number(f.nivelMax))) return false;
        if (f.multiclase === 'si' && !p.multiclase) return false;
        if (f.multiclase === 'no' && p.multiclase) return false;
        if (f.sexo && p.sexo !== f.sexo) return false;
        if (f.hoja === 'si' && !p.hoja) return false;
        if (f.desde && !(p.primera && p.primera.f >= f.desde)) return false;
        if (f.hasta && !(p.primera && p.primera.f <= f.hasta)) return false;
        if (f.buscar) {
            const q = fold(f.buscar);
            if (!fold(p.nombre + ' ' + p.corto).includes(q)) return false;
        }
        return true;
    }
    const filtrar = (lista, f) => lista.filter(p => cumple(p, f));
    function cobertura(lista, getter) {
        const con = lista.filter(p => { const v = getter(p); return v != null && v !== '' && !(Array.isArray(v) && !v.length); });
        return {n: con.length, total: lista.length, lista: con};
    }
    function contar(lista, getter) {
        const m = new Map();
        lista.forEach(p => {
            let v = getter(p);
            (Array.isArray(v) ? v : [v]).forEach(x => {
                if (x == null || x === '') return;
                if (!m.has(x)) m.set(x, []);
                m.get(x).push(p.id);
            });
        });
        return [...m.entries()].map(([label, ids]) => ({label, value: ids.length, ids}))
            .sort((a, b) => b.value - a.value || String(a.label).localeCompare(String(b.label), 'es'));
    }

    /* ------------------------------------------------------- atributos */
    const abValores = p => AB.map(a => p.ab?.[a.k]).filter(v => v != null);
    const abCompleto = p => abValores(p).length === 6;
    function perfilAtributos(p) {
        if (!abCompleto(p)) return null;
        const v = AB.map(a => p.ab[a.k]);
        const r = resumen(v);
        const mejor = AB.filter(a => p.ab[a.k] === r.max).map(a => a.k);
        const peor = AB.filter(a => p.ab[a.k] === r.min).map(a => a.k);
        return {suma: suma(v), sumaMod: suma(v.map(mod)), desv: r.desv, rango: r.max - r.min, mejor, peor, media: r.media};
    }

    /* ------------------------------------------------------- roles */
    function valorHoja(p, campo) { return p.hoja ? p.hoja[campo] ?? null : null; }
    function evaluarRol(p, rol, crit) {
        let puntos = 0, posibles = 0, faltanPts = 0;
        const razones = [], faltan = [];
        const clases = (p.clases || []).map(c => c.clase).concat(p.clase && !(p.clases || []).length ? [p.clase] : []);
        for (const r of rol.reglas || []) {
            const pts = Number(r.puntos || 1);
            if (r.tipo === 'clase') {
                if (!clases.length) { faltan.push('clase'); faltanPts += pts; continue; }
                posibles += pts;
                const hit = clases.filter(c => (r.valores || []).includes(c));
                if (hit.length) { puntos += pts; razones.push('Clase ' + hit.join('/')); }
            } else if (r.tipo === 'atributo') {
                if (r.solo_con_clase && !clases.some(c => r.solo_con_clase.includes(c))) continue;
                const v = p.ab?.[r.atributo];
                if (v == null) { faltan.push(r.atributo.toUpperCase()); faltanPts += pts; continue; }
                posibles += pts;
                if (v >= r.min) { puntos += pts; razones.push(r.atributo.toUpperCase() + ' ' + v + ' ≥ ' + r.min); }
            } else if (r.tipo === 'aptitud_magica') {
                const m = magiaDe(p, crit);
                if (!m.aptitud) continue;
                const v = p.ab?.[m.aptitud];
                if (v == null) { faltan.push(m.aptitud.toUpperCase()); faltanPts += pts; continue; }
                posibles += pts;
                if (v >= r.min) { puntos += pts; razones.push('Aptitud mágica ' + m.aptitud.toUpperCase() + ' ' + v); }
            } else if (r.tipo === 'hoja') {
                const v = valorHoja(p, r.campo);
                if (v == null) { faltan.push(r.campo); faltanPts += pts; continue; }
                posibles += pts;
                if (v >= r.min) { puntos += pts; razones.push(r.campo.toUpperCase() + ' ' + v); }
            } else if (r.tipo === 'habilidad') {
                const h = p.hoja?.hab?.[r.habilidad];
                if (!h) { faltanPts += pts; continue; }
                posibles += pts;
                if (!r.competente || h.c) { puntos += pts; razones.push('Competente en ' + r.habilidad); }
            } else if (r.tipo === 'conjuro') {
                const l = (p.hoja?.magia?.lista || []).map(fold);
                if (!l.length) { faltanPts += pts; continue; }
                posibles += pts;
                if ((r.contiene || []).some(c => l.some(x => x.includes(fold(c))))) { puntos += pts; razones.push('Tiene conjuros de ese tipo'); }
            }
        }
        const umbral = Number(rol.umbral || 1);
        const ok = puntos >= umbral;
        return {id: rol.id, ok, puntos, umbral, posibles, razones, faltan, insuficiente: !ok && puntos + faltanPts >= umbral};
    }
    function roles(p, crit) { return (crit.roles || []).map(r => evaluarRol(p, r, crit)); }

    /* ------------------------------------------------------- misiones */
    function estadoMision(e) {
        const k = fold(e);
        if (k.startsWith('complet')) return 'exito';
        if (k.startsWith('fall') || k.startsWith('fracas')) return 'fracaso';
        if (k.startsWith('cancel') || k.startsWith('abandon')) return 'abandonada';
        if (k.startsWith('en curso')) return 'curso';
        return 'pendiente';
    }
    function indiceMisiones(mis) {
        const porPj = new Map();
        const pares = new Map();
        (mis?.misiones || []).forEach(m => {
            const e = estadoMision(m.estado);
            const ids = [...new Set(m.p.map(x => x.id).filter(Boolean))];
            ids.forEach(id => {
                if (!porPj.has(id)) porPj.set(id, {n: 0, exito: 0, fracaso: 0, abandonada: 0, curso: 0, pendiente: 0, misiones: [], comp: new Map(), racha: 0, rachaMax: 0});
                const r = porPj.get(id);
                r.n++; r[e]++;
                r.misiones.push(m);
                ids.forEach(o => { if (o !== id) r.comp.set(o, (r.comp.get(o) || 0) + 1); });
            });
            for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
                const k = [ids[i], ids[j]].sort().join('|');
                if (!pares.has(k)) pares.set(k, {a: k.split('|')[0], b: k.split('|')[1], n: 0, exito: 0, fin: 0});
                const pr = pares.get(k);
                pr.n++;
                if (e === 'exito') pr.exito++;
                if (e === 'exito' || e === 'fracaso') pr.fin++;
            }
        });
        porPj.forEach(r => {
            const fin = r.misiones.filter(m => ['exito', 'fracaso'].includes(estadoMision(m.estado)))
                .sort((a, b) => String(a.fecha || a.creada).localeCompare(String(b.fecha || b.creada)));
            let racha = 0;
            fin.forEach(m => { racha = estadoMision(m.estado) === 'exito' ? racha + 1 : 0; r.rachaMax = Math.max(r.rachaMax, racha); });
            r.racha = racha;
            const fechas = r.misiones.map(m => m.fecha).filter(Boolean).sort();
            r.primera = fechas[0] || null;
            r.ultima = fechas[fechas.length - 1] || null;
            r.terminadas = r.exito + r.fracaso;
        });
        return {porPj, pares};
    }

    /* ------------------------------------------------------- economía */
    function indiceEconomia(eco) {
        const out = new Map();
        if (!eco) return out;
        Object.entries(eco.saldos || {}).forEach(([id, c]) => {
            const m = eco.movimientos?.[id];
            const por = m?.por || {};
            const ingresos = (por.ingreso || 0) + (por.mision || 0) + (por.venta || 0) + (por.reembolso || 0);
            const gastos = -((por.gasto || 0) + (por.tienda || 0));
            out.set(id, {saldo: c, mov: m?.n || 0, ingresos, gastos, mision: por.mision || 0, tienda: -(por.tienda || 0), inicial: por.inicial || 0,
                transferido: 0, recibido: 0, primero: m?.primero || null});
        });
        (eco.transferencias || []).forEach(t => {
            if (out.has(t.de)) out.get(t.de).transferido += t.c;
            if (out.has(t.a)) out.get(t.a).recibido += t.c;
        });
        return out;
    }

    /* ------------------------------------------------------- relaciones */
    function indiceRelaciones(rel, personajes) {
        const porPj = new Map();
        const jug = new Map(personajes.map(p => [p.id, p.jugador]));
        (rel?.relaciones || []).forEach(r => {
            [[r.a, r.b], [r.b, r.a]].forEach(([x, y]) => {
                if (!porPj.has(x)) porPj.set(x, {n: 0, por: {}, con: [], jugadores: new Set(), cruzadas: 0});
                const e = porPj.get(x);
                e.n++;
                e.por[r.v] = (e.por[r.v] || 0) + 1;
                e.con.push({id: y, v: r.v, tipo: r.tipo});
                if (jug.get(y)) e.jugadores.add(jug.get(y));
                if (jug.get(x) && jug.get(y) && jug.get(x) !== jug.get(y)) e.cruzadas++;
            });
        });
        return porPj;
    }
    /** Grupos conectados (componentes) de la red de relaciones. */
    function componentes(ids, rels) {
        const padre = new Map(ids.map(i => [i, i]));
        const raiz = x => { while (padre.get(x) !== x) { padre.set(x, padre.get(padre.get(x))); x = padre.get(x); } return x; };
        rels.forEach(r => { if (padre.has(r.a) && padre.has(r.b)) padre.set(raiz(r.a), raiz(r.b)); });
        const g = new Map();
        ids.forEach(i => { const r = raiz(i); if (!g.has(r)) g.set(r, []); g.get(r).push(i); });
        return [...g.values()].filter(x => x.length > 1).sort((a, b) => b.length - a.length);
    }
    /** Intermediación (Brandes, sin pesos): quién une grupos que si no estarían separados. */
    function intermediacion(ids, rels) {
        const ady = new Map(ids.map(i => [i, []]));
        rels.forEach(r => { if (ady.has(r.a) && ady.has(r.b)) { ady.get(r.a).push(r.b); ady.get(r.b).push(r.a); } });
        const cb = new Map(ids.map(i => [i, 0]));
        ids.forEach(s => {
            if (!ady.get(s).length) return;
            const pila = [], pred = new Map(), sigma = new Map(), dist = new Map();
            ids.forEach(v => { pred.set(v, []); sigma.set(v, 0); dist.set(v, -1); });
            sigma.set(s, 1); dist.set(s, 0);
            const cola = [s];
            while (cola.length) {
                const v = cola.shift(); pila.push(v);
                ady.get(v).forEach(w => {
                    if (dist.get(w) < 0) { cola.push(w); dist.set(w, dist.get(v) + 1); }
                    if (dist.get(w) === dist.get(v) + 1) { sigma.set(w, sigma.get(w) + sigma.get(v)); pred.get(w).push(v); }
                });
            }
            const delta = new Map(ids.map(v => [v, 0]));
            while (pila.length) {
                const w = pila.pop();
                pred.get(w).forEach(v => delta.set(v, delta.get(v) + (sigma.get(v) / sigma.get(w)) * (1 + delta.get(w))));
                if (w !== s) cb.set(w, cb.get(w) + delta.get(w));
            }
        });
        cb.forEach((v, k) => cb.set(k, v / 2));
        return cb;
    }

    /* ------------------------------------------------------- contexto */
    /**
     * Junta todo lo cargado en un objeto con índices. `ds` = {base, eco, inv, mis, rel, hist}.
     * `lista` = personajes ya filtrados (los récords y curiosidades usan esa lista).
     */
    function contexto(ds, lista) {
        const base = ds.base;
        const ctx = {
            base, lista, crit: base.criterios || {},
            porId: new Map(base.personajes.map(p => [p.id, p])),
            jugadores: new Map(base.jugadores.map(j => [j.id, j])),
            eco: ds.eco ? indiceEconomia(ds.eco) : null,
            mis: ds.mis ? indiceMisiones(ds.mis) : null,
            rel: ds.rel ? indiceRelaciones(ds.rel, base.personajes) : null,
            inv: ds.inv && !ds.inv.bloqueado ? indiceInventario(ds.inv) : null,
            ds,
        };
        ctx.ids = new Set(lista.map(p => p.id));
        return ctx;
    }
    function indiceInventario(inv) {
        const porPj = new Map();
        (inv.detalle || []).forEach(it => {
            if (!porPj.has(it.p)) porPj.set(it.p, {filas: 0, unidades: 0, distintos: new Set(), magicos: 0, pociones: 0, valor: 0, sinValor: 0, cat: {}});
            const r = porPj.get(it.p);
            r.filas++; r.unidades += it.q; r.distintos.add(it.k);
            if (it.mag) r.magicos += it.q;
            if (it.poc) r.pociones += it.q;
            if (it.val != null) r.valor += it.val * it.q; else r.sinValor++;
            r.cat[it.cat] = (r.cat[it.cat] || 0) + it.q;
        });
        return {porPj, visibles: new Set(inv.visibles || [])};
    }

    /* ------------------------------------------------------- Salón de la Fama */
    const RECORDS = [
        // Atributos
        {id: 'titan', cat: 'Atributos', t: 'El Titán', d: 'Mayor Fuerza', ico: 'martillo', f: p => p.ab?.fue, u: ''},
        {id: 'relampago', cat: 'Atributos', t: 'El Relámpago', d: 'Mayor Destreza', ico: 'rayo', f: p => p.ab?.des},
        {id: 'inquebrantable', cat: 'Atributos', t: 'El Inquebrantable', d: 'Mayor Constitución', ico: 'goliat', f: p => p.ab?.con},
        {id: 'erudito', cat: 'Atributos', t: 'El Erudito', d: 'Mayor Inteligencia', ico: 'libro', f: p => p.ab?.int},
        {id: 'sabio', cat: 'Atributos', t: 'El Sabio', d: 'Mayor Sabiduría', ico: 'ojo', f: p => p.ab?.sab},
        {id: 'magnetico', cat: 'Atributos', t: 'El Magnético', d: 'Mayor Carisma', ico: 'estrella', f: p => p.ab?.car},
        {id: 'coloso', cat: 'Atributos', t: 'El Coloso', d: 'Mayor suma de los seis atributos', ico: 'torre', f: p => perfilAtributos(p)?.suma},
        {id: 'equilibrado', cat: 'Atributos', t: 'El Equilibrado', d: 'Atributos más parejos (menor desviación)', ico: 'balanza', f: p => perfilAtributos(p)?.desv, menor: true, dec: 2},
        {id: 'especialista', cat: 'Atributos', t: 'El Especialista', d: 'Mayor distancia entre su mejor y su peor atributo', ico: 'diana', f: p => perfilAtributos(p)?.rango},
        // Combate (hoja importada)
        {id: 'muralla', cat: 'Combate', t: 'La Muralla', d: 'Mayor clase de armadura', ico: 'escudo', f: p => p.hoja?.ca, fuente: 'hoja'},
        {id: 'inmortal', cat: 'Combate', t: 'El Inmortal', d: 'Más puntos de golpe máximos', ico: 'corazon', f: p => p.hoja?.pg, fuente: 'hoja'},
        {id: 'impaciente', cat: 'Combate', t: 'El Impaciente', d: 'Mayor iniciativa', ico: 'reloj', f: p => p.hoja?.ini, fuente: 'hoja', signo: true},
        {id: 'velocista', cat: 'Combate', t: 'El Velocista', d: 'Mayor velocidad', ico: 'bota', f: p => p.hoja?.vel, fuente: 'hoja', u: ' pies'},
        {id: 'vigilante', cat: 'Combate', t: 'El Vigilante', d: 'Mayor percepción pasiva', ico: 'ojo', f: p => p.hoja?.pp, fuente: 'hoja'},
        {id: 'poliglota', cat: 'Combate', t: 'El Políglota', d: 'Más idiomas conocidos', ico: 'pergamino', f: p => (p.hoja?.textoCompetencias ? p.hoja.idiomas.length : null), fuente: 'hoja'},
        {id: 'versado', cat: 'Combate', t: 'El Versado', d: 'Más habilidades con competencia', ico: 'libro', f: p => (p.hoja?.hab ? Object.values(p.hoja.hab).filter(h => h.c).length : null), fuente: 'hoja'},
        // Economía
        {id: 'magnate', cat: 'Economía', t: 'El Magnate', d: 'Mayor riqueza disponible en la Banca', ico: 'monedas', f: (p, c) => c.eco?.get(p.id)?.saldo, dinero: true, req: 'eco'},
        {id: 'derrochador', cat: 'Economía', t: 'El Derrochador', d: 'Mayor gasto registrado', ico: 'jarra', f: (p, c) => { const e = c.eco?.get(p.id); return e && e.gastos > 0 ? e.gastos : null; }, dinero: true, req: 'eco'},
        {id: 'mercenario', cat: 'Economía', t: 'El Mercenario', d: 'Más oro cobrado por misiones en la Banca', ico: 'espadas', f: (p, c) => { const e = c.eco?.get(p.id); return e && e.mision > 0 ? e.mision : null; }, dinero: true, req: 'eco'},
        {id: 'mecenas', cat: 'Economía', t: 'El Mecenas', d: 'Más dinero transferido a otros personajes', ico: 'monedas', f: (p, c) => { const e = c.eco?.get(p.id); return e && e.transferido > 0 ? e.transferido : null; }, dinero: true, req: 'eco'},
        {id: 'coleccionista', cat: 'Economía', t: 'El Coleccionista', d: 'Más objetos distintos en el inventario', ico: 'llave', f: (p, c) => c.inv?.porPj.get(p.id)?.distintos.size ?? null, req: 'inv', privado: true},
        {id: 'acaparador', cat: 'Economía', t: 'El Acaparador', d: 'Más objetos mágicos', ico: 'orbe', f: (p, c) => { const x = c.inv?.porPj.get(p.id); return x && x.magicos > 0 ? x.magicos : null; }, req: 'inv', privado: true},
        // Aventuras
        {id: 'veterano', cat: 'Aventuras', t: 'El Veterano', d: 'Más misiones registradas', ico: 'bandera', f: (p, c) => c.mis?.porPj.get(p.id)?.n ?? null, req: 'mis'},
        {id: 'infalible', cat: 'Aventuras', t: 'El Infalible', d: 'Mejor porcentaje de éxito', ico: 'copa', f: (p, c) => { const r = c.mis?.porPj.get(p.id); const min = Number(c.crit.salon?.muestra_minima_misiones || 3); return r && r.terminadas >= min ? Math.round((r.exito / r.terminadas) * 100) : null; }, u: ' %', req: 'mis', muestra: true},
        {id: 'camarada', cat: 'Aventuras', t: 'El Camarada', d: 'Más compañeros distintos de misión', ico: 'jarra', f: (p, c) => { const r = c.mis?.porPj.get(p.id); return r && r.comp.size ? r.comp.size : null; }, req: 'mis'},
        {id: 'invicto', cat: 'Aventuras', t: 'El Invicto', d: 'Racha más larga de misiones exitosas seguidas', ico: 'llama', f: (p, c) => { const r = c.mis?.porPj.get(p.id); return r && r.rachaMax ? r.rachaMax : null; }, req: 'mis'},
        {id: 'fundador', cat: 'Aventuras', t: 'El Fundador', d: 'Primera aparición documentada en la web', ico: 'columna', f: p => (p.primera ? Date.parse(p.primera.f) : null), menor: true, fecha: true},
        {id: 'curtido', cat: 'Aventuras', t: 'El Curtido', d: 'Nivel más alto registrado', ico: 'estrella', f: p => p.nivel},
        // Relaciones
        {id: 'popular', cat: 'Relaciones', t: 'El Popular', d: 'Más lazos de amistad y alianza', ico: 'corazon', f: (p, c) => { const r = c.rel?.get(p.id); const n = r ? (r.por.amistad || 0) + (r.por.aliados || 0) : 0; return n || null; }, req: 'rel'},
        {id: 'problematico', cat: 'Relaciones', t: 'El Problemático', d: 'Más rivalidades y enemistades', ico: 'espadas', f: (p, c) => { const r = c.rel?.get(p.id); const n = r ? (r.por.rivalidad || 0) + (r.por.enemistad || 0) : 0; return n || null; }, req: 'rel'},
        {id: 'diplomatico', cat: 'Relaciones', t: 'El Diplomático', d: 'Más lazos con personajes de otros jugadores', ico: 'red', f: (p, c) => { const r = c.rel?.get(p.id); return r && r.cruzadas ? r.cruzadas : null; }, req: 'rel'},
        {id: 'patriarca', cat: 'Relaciones', t: 'El Patriarca', d: 'Más lazos familiares', ico: 'arbol', f: (p, c) => c.rel?.get(p.id)?.por.familia || null, req: 'rel'},
        // Curiosas
        {id: 'gigante', cat: 'Curiosos', t: 'El Gigante', d: 'Mayor altura', ico: 'torre', f: p => p.altura, u: ' m', dec: 2},
        {id: 'diminuto', cat: 'Curiosos', t: 'El Diminuto', d: 'Menor altura', ico: 'regla', f: p => p.altura, menor: true, u: ' m', dec: 2},
        {id: 'anciano', cat: 'Curiosos', t: 'El Anciano', d: 'Mayor edad', ico: 'reloj', f: p => p.edad, u: ' años'},
        {id: 'benjamin', cat: 'Curiosos', t: 'El Benjamín', d: 'Menor edad', ico: 'vela', f: p => p.edad, menor: true, u: ' años'},
    ];
    function valorRecord(r, v) {
        if (v == null) return '—';
        if (r.dinero) return po(v);
        if (r.fecha) return new Date(v).toLocaleDateString('es-CL', {day: 'numeric', month: 'short', year: 'numeric'});
        return (r.signo ? signo(v) : fmt(v, r.dec ?? 1)) + (r.u || '');
    }
    /** Ganadores (con empates) de cada récord sobre la lista dada. */
    function salon(ctx) {
        return RECORDS.map(r => {
            if (r.req && !ctx[r.req]) return {...r, estado: 'sin-cargar', ganadores: [], n: 0};
            const vals = ctx.lista.map(p => ({p, v: r.f(p, ctx)})).filter(x => x.v != null && Number.isFinite(x.v));
            if (!vals.length) return {...r, estado: 'sin-datos', ganadores: [], n: 0, total: ctx.lista.length};
            const mejor = r.menor ? Math.min(...vals.map(x => x.v)) : Math.max(...vals.map(x => x.v));
            const ganadores = vals.filter(x => x.v === mejor).map(x => x.p);
            const orden = vals.slice().sort((a, b) => (r.menor ? a.v - b.v : b.v - a.v));
            return {...r, estado: 'ok', valor: mejor, texto: valorRecord(r, mejor), ganadores, n: vals.length, total: ctx.lista.length,
                podio: orden.slice(0, 5).map(x => ({p: x.p, v: x.v, texto: valorRecord(r, x.v)}))};
        });
    }

    /* ------------------------------------------------------- Curiosidades */
    function nombre(ctx, id) { const p = ctx.porId.get(id); return p ? p.nombre : 'alguien'; }
    function lista2(nombres) {
        if (nombres.length <= 1) return nombres.join('');
        return nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1];
    }
    function curiosidades(ctx) {
        const L = ctx.lista.filter(p => !p.npc);
        const out = [];
        const add = (id, texto, ids = [], peso = 1, detalle = '') => { if (texto) out.push({id, texto, ids, peso, detalle}); };
        const conAb = L.filter(abCompleto);
        if (conAb.length >= 5) {
            AB.forEach(a => {
                const n = conAb.filter(p => p.ab[a.k] > 16);
                const pc = pct(n.length, conAb.length);
                if (n.length && pc >= 8) add('ab16-' + a.k, `El ${fmt(pc, 0)} % del gremio tiene ${a.n} superior a 16.`, n.map(p => p.id), 1.2, `Calculado con ${conAb.length} personajes con los seis atributos.`);
            });
            // Comparaciones contraintuitivas: más CAR 18+ que INT 16+ (o cualquier par así).
            const umbrales = [[18, 16], [16, 14]];
            outer: for (const [u1, u2] of umbrales) for (const a of AB) for (const b of AB) {
                if (a.k === b.k) continue;
                const na = conAb.filter(p => p.ab[a.k] >= u1).length, nb = conAb.filter(p => p.ab[b.k] >= u2).length;
                if (na > nb && na >= 3) { add('cmp-' + a.k + b.k, `El gremio tiene más personajes con ${a.n} ${u1}+ (${na}) que con ${b.n} ${u2}+ (${nb}).`, [], 1.3); break outer; }
            }
            const medias = AB.map(a => ({a, m: media(conAb.map(p => p.ab[a.k]))})).sort((x, y) => y.m - x.m);
            add('ab-top', `El atributo más alto del gremio en promedio es ${medias[0].a.n} (${fmt(medias[0].m)}); el más sacrificado, ${medias[5].a.n} (${fmt(medias[5].m)}).`, [], 1);
            // Atributos idénticos
            const firmas = new Map();
            conAb.forEach(p => { const k = AB.map(a => p.ab[a.k]).join('-'); if (!firmas.has(k)) firmas.set(k, []); firmas.get(k).push(p.id); });
            firmas.forEach((ids, k) => { if (ids.length >= 2) add('gemelos-' + k, `${lista2(ids.map(i => nombre(ctx, i)))} tienen exactamente los mismos seis atributos (${k.replace(/-/g, ' · ')}).`, ids, 1.6); });
            const todos14 = conAb.filter(p => AB.every(a => p.ab[a.k] >= 14));
            if (todos14.length && todos14.length <= 5) add('todos14', `${lista2(todos14.map(p => p.nombre))} ${todos14.length === 1 ? 'no tiene' : 'no tienen'} ningún atributo por debajo de 14.`, todos14.map(p => p.id), 1.4);
            const con8 = conAb.filter(p => AB.some(a => p.ab[a.k] <= 8));
            if (con8.length) add('dump8', `${con8.length} de ${conAb.length} aventureros tienen al menos un atributo en 8 o menos.`, con8.map(p => p.id), .9);
            const veinte = conAb.filter(p => AB.some(a => p.ab[a.k] >= 20));
            if (veinte.length) add('veinte', `${veinte.length === 1 ? 'Solo ' + veinte[0].nombre + ' tiene' : veinte.length + ' personajes tienen'} algún atributo en 20 o más.`, veinte.map(p => p.id), 1.3);
            // Clase con la mejor media de un atributo
            const porClase = contar(conAb, p => p.clase).filter(x => x.value >= 3 && fold(x.label) !== 'multiclase');
            if (porClase.length >= 2) {
                const a = AB[Math.floor(Date.now() / 86400000) % 6];
                const best = porClase.map(x => ({c: x.label, m: media(x.ids.map(i => ctx.porId.get(i).ab[a.k]))})).sort((x, y) => y.m - x.m)[0];
                add('clase-ab-' + a.k, `Entre las clases con 3 o más miembros, ${best.c} es la de ${a.n} media más alta (${fmt(best.m)}).`, porClase.find(x => x.label === best.c).ids, 1.1);
            }
        }
        // Razas y clases únicas, combinaciones
        const razas = contar(L, p => p.raza);
        razas.filter(r => r.value === 1).slice(0, 12).forEach(r => add('raza1-' + r.label, `${nombre(ctx, r.ids[0])} es el único personaje de raza ${r.label} registrado en el gremio.`, r.ids, .9));
        const clases = contar(L, p => p.clase).filter(c => fold(c.label) !== 'multiclase');
        clases.filter(c => c.value === 1).forEach(c => add('clase1-' + c.label, `Solo hay un personaje de clase ${c.label} en todo el registro: ${nombre(ctx, c.ids[0])}.`, c.ids, 1));
        if (razas.length && clases.length) {
            const topR = razas.slice(0, 3).map(r => r.label), topC = clases.slice(0, 6).map(c => c.label);
            // Una sola frase por raza, con todas las clases populares que nunca ha tenido.
            topR.forEach(r => {
                const nunca = topC.filter(c => !L.some(p => p.raza === r && p.clase === c));
                if (nunca.length) add('combo0-' + r, `Ningún personaje ${r} ha sido jamás ${lista2(nunca)}, aunque son de las razas y clases más populares del gremio.`, [], 1.2);
            });
            const combos = contar(L.filter(p => p.raza && p.clase), p => p.raza + ' ' + p.clase);
            if (combos[0] && combos[0].value >= 3) add('combo-top', `La combinación más repetida es ${combos[0].label}: ${combos[0].value} personajes.`, combos[0].ids, 1);
        }
        const conClase = L.filter(p => p.clase);
        const cats = contar(conClase, p => p.clase);
        if (cats[0]) add('clase-top', `${cats[0].label} es la clase más jugada: ${cats[0].value} de ${conClase.length} personajes con clase (${fmt(pct(cats[0].value, conClase.length), 0)} %).`, cats[0].ids, .8);
        // Jugadores
        const porJug = contar(L.filter(p => p.jugador), p => p.jugador);
        porJug.forEach(j => {
            const pjs = j.ids.map(i => ctx.porId.get(i));
            const cl = pjs.map(p => p.clase).filter(Boolean);
            const jn = ctx.jugadores.get(j.label)?.nombre || j.label;
            if (cl.length >= 4 && new Set(cl).size === cl.length) add('jug-sinrep-' + j.label, `${jn} ha creado ${cl.length} personajes con clase sin repetir ninguna.`, j.ids, 1.4);
            const muertos = pjs.filter(p => p.estado === 'Muerto');
            if (muertos.length >= 3) add('jug-muertos-' + j.label, `${jn} ha perdido ${muertos.length} personajes: descansan en el Memorial de los Caídos.`, muertos.map(p => p.id), .9);
            const rz = pjs.map(p => p.raza).filter(Boolean);
            if (rz.length >= 4 && new Set(rz).size === 1) add('jug-raza-' + j.label, `Todos los personajes con raza de ${jn} son ${rz[0]}.`, j.ids, 1.2);
        });
        if (porJug[0]) add('jug-top', `${ctx.jugadores.get(porJug[0].label)?.nombre || porJug[0].label} es quien más personajes ha registrado: ${porJug[0].value}.`, porJug[0].ids, .8);
        // Estados
        const muertos = L.filter(p => p.estado === 'Muerto');
        if (L.length) add('muertos', `El ${fmt(pct(muertos.length, L.length), 0)} % de los aventureros registrados ha caído (${muertos.length} de ${L.length}).`, muertos.map(p => p.id), .9);
        const schr = L.filter(p => p.estado === 'Schrödinger');
        if (schr.length) add('schr', `${schr.length} personajes están en estado «Schrödinger»: nadie sabe si siguen vivos.`, schr.map(p => p.id), 1.1);
        // Alturas y edades
        const alt = L.filter(p => p.altura != null).sort((a, b) => a.altura - b.altura);
        if (alt.length >= 2 && alt[alt.length - 1].altura >= alt[0].altura * 1.8) add('alt-doble', `${alt[alt.length - 1].nombre} (${fmt(alt[alt.length - 1].altura, 2)} m) mide ${fmt(alt[alt.length - 1].altura / alt[0].altura, 1)} veces lo que ${alt[0].nombre} (${fmt(alt[0].altura, 2)} m).`, [alt[0].id, alt[alt.length - 1].id], 1.3);
        const ed = L.filter(p => p.edad != null && p.estado === 'Activo').sort((a, b) => b.edad - a.edad);
        if (ed.length >= 3 && ed[0].edad > suma(ed.slice(1).map(p => p.edad))) add('edad-todos', `${ed[0].nombre} tiene más años (${fmt(ed[0].edad, 0)}) que todos los demás aventureros activos juntos.`, [ed[0].id], 1.5);
        else if (ed.length >= 3) add('edad-media', `La edad media de los aventureros activos con edad registrada es ${fmt(media(ed.map(p => p.edad)), 0)} años; el mayor es ${ed[0].nombre} (${fmt(ed[0].edad, 0)}).`, [ed[0].id], .8);
        // Hojas: idiomas, habilidades
        const hojas = L.filter(p => p.hoja?.textoCompetencias);
        if (hojas.length >= 2) {
            const idi = contar(hojas, p => p.hoja.idiomas);
            idi.filter(i => i.value <= 3 && i.label !== 'Común').forEach(i => add('idioma-' + i.label, `Solo ${i.value === 1 ? 'un aventurero habla' : i.value + ' aventureros hablan'} ${i.label}: ${lista2(i.ids.map(x => nombre(ctx, x)))}.`, i.ids, 1.1, `Entre los ${hojas.length} personajes con hoja importada.`));
        }
        const conHab = L.filter(p => p.hoja?.hab);
        if (conHab.length >= 3) {
            Object.keys(ctx.base.habilidades || {}).forEach(h => {
                const comp = conHab.filter(p => p.hoja.hab[h]?.c);
                if (!comp.length) add('hab0-' + h, `Ninguno de los ${conHab.length} aventureros con hoja importada es competente en ${h}.`, [], 1.3);
                else if (comp.length === 1) add('hab1-' + h, `${comp[0].nombre} es el único competente en ${h} entre los ${conHab.length} con hoja importada.`, [comp[0].id], 1.2);
            });
        }
        // Misiones
        if (ctx.mis) {
            const pares = [...ctx.mis.pares.values()].sort((a, b) => b.n - a.n);
            if (pares[0] && pares[0].n >= 2) add('par-top', `${nombre(ctx, pares[0].a)} y ${nombre(ctx, pares[0].b)} han participado juntos en ${pares[0].n} misiones.`, [pares[0].a, pares[0].b], 1.5);
            const ms = ctx.ds.mis?.misiones || [];
            const comp = ms.filter(m => estadoMision(m.estado) === 'exito');
            if (ms.length) add('mis-total', `El tablón ha registrado ${ms.length} misiones; ${comp.length} terminaron con éxito.`, [], .7);
            const sin = L.filter(p => p.estado === 'Activo' && !ctx.mis.porPj.has(p.id));
            if (sin.length && L.filter(p => p.estado === 'Activo').length) add('mis-sin', `${sin.length} aventureros activos aún no aparecen en ninguna misión registrada.`, sin.map(p => p.id), .8);
        }
        // Economía
        if (ctx.eco) {
            const ricos = L.map(p => ({p, s: ctx.eco.get(p.id)?.saldo})).filter(x => x.s != null).sort((a, b) => b.s - a.s);
            const total = suma(ricos.map(x => x.s));
            if (ricos.length >= 3 && total > 0) {
                add('rico-pct', `${ricos[0].p.nombre} posee el ${fmt(pct(ricos[0].s, total), 0)} % de todo el dinero del gremio (${po(ricos[0].s)}).`, [ricos[0].p.id], 1.4);
                let acc = 0, k = 0;
                while (k < ricos.length && acc < total / 2) { acc += ricos[k].s; k++; }
                add('rico-mitad', `La mitad del dinero del gremio está en manos de solo ${k} de ${ricos.length} personajes.`, ricos.slice(0, k).map(x => x.p.id), 1.3);
                const cero = ricos.filter(x => x.s === 0);
                if (cero.length) add('rico-cero', `${cero.length} personajes tienen la bolsa completamente vacía.`, cero.map(x => x.p.id), .9);
            }
            const tr = ctx.ds.eco?.transferencias || [];
            if (tr.length) add('trans', `Se han hecho ${tr.length} transferencias entre personajes por un total de ${po(suma(tr.map(t => t.c)))}.`, [], .9);
        }
        // Relaciones
        if (ctx.rel) {
            const rels = ctx.ds.rel?.relaciones || [];
            const tipos = contar(rels.map(r => ({id: r.a, v: r.v})), r => r.v);
            if (tipos[0]) add('rel-top', `El vínculo más común registrado es «${ctx.ds.rel.vinculos?.[tipos[0].label]?.[0] || tipos[0].label}» (${tipos[0].value} de ${rels.length}).`, [], .8);
            const cruz = rels.filter(r => ctx.porId.get(r.a)?.jugador && ctx.porId.get(r.a)?.jugador !== ctx.porId.get(r.b)?.jugador);
            if (rels.length) add('rel-cruz', `${cruz.length} de las ${rels.length} relaciones unen personajes de jugadores distintos.`, [], 1);
        }
        return out;
    }
    /** Elige la siguiente curiosidad evitando repetir las ya vistas (localStorage). */
    function siguienteCuriosidad(lista, vistas) {
        if (!lista.length) return null;
        let cand = lista.filter(c => !vistas.includes(c.id));
        if (!cand.length) cand = lista;
        const total = cand.reduce((s, c) => s + c.peso, 0);
        let r = Math.random() * total;
        for (const c of cand) { r -= c.peso; if (r <= 0) return c; }
        return cand[cand.length - 1];
    }

    /* ------------------------------------------------------- frases del folio */
    function frasesPersonaje(p, ctx) {
        const L = ctx.lista.filter(x => !x.npc);
        const out = [];
        const add = (texto, tipo = 'dato', ids = []) => out.push({texto, tipo, ids});
        const ranking = [];
        if (abCompleto(p)) {
            AB.forEach(a => {
                const vals = L.map(x => x.ab?.[a.k]).filter(v => v != null);
                const v = p.ab[a.k];
                const pu = puesto(vals, v);
                const pcl = percentil(vals, v);
                const m = media(vals);
                let pares = [];
                if (p.nivel) pares = L.filter(x => x.id !== p.id && x.nivel === p.nivel && x.ab?.[a.k] != null);
                ranking.push({a, v, puesto: pu, de: vals.length, percentil: pcl, dif: m == null ? null : v - m, media: m,
                    difNivel: pares.length >= 2 ? v - media(pares.map(x => x.ab[a.k])) : null, nNivel: pares.length});
            });
            const top = ranking.filter(r => r.de >= 5 && r.puesto <= Math.max(1, Math.ceil(r.de * .1)));
            top.forEach(r => add(`${p.nombre} se encuentra entre el 10 % de personajes con mayor ${r.a.n} (${r.v}, puesto ${r.puesto} de ${r.de}).`, 'destacado'));
            ranking.filter(r => r.difNivel != null && Math.abs(r.difNivel) >= 2).slice(0, 2).forEach(r => add(`Su ${r.a.n} está ${fmt(Math.abs(r.difNivel), 1)} puntos ${r.difNivel > 0 ? 'por encima' : 'por debajo'} del promedio de los personajes de nivel ${p.nivel} (${r.nNivel}).`));
            const perf = perfilAtributos(p);
            const mejor = AB.find(a => a.k === perf.mejor[0]);
            const peor = AB.find(a => a.k === perf.peor[0]);
            if (perf.rango >= 8) add(`Perfil muy especializado: ${perf.rango} puntos entre su mejor atributo (${mejor.n}) y el peor (${peor.n}).`);
            else if (perf.rango <= 3) add(`Atributos muy equilibrados: solo ${perf.rango} puntos separan el mejor del peor.`);
            const iguales = L.filter(x => x.id !== p.id && abCompleto(x) && AB.every(a => x.ab[a.k] === p.ab[a.k]));
            if (iguales.length) add(`Tiene exactamente los mismos atributos que ${lista2(iguales.map(x => x.nombre))}.`, 'curioso', iguales.map(x => x.id));
        }
        if (p.hoja?.hab) {
            const conHab = L.filter(x => x.hoja?.hab);
            Object.entries(p.hoja.hab).forEach(([h, v]) => {
                if (v.v == null) return;
                const mejores = conHab.filter(x => x.id !== p.id && x.hoja.hab[h]?.v != null && x.hoja.hab[h].v >= v.v);
                if (conHab.length >= 4 && mejores.length <= 2 && v.v >= 5) add(`${mejores.length === 0 ? 'Nadie más' : 'Solo otros ' + (mejores.length === 1 ? 'un aventurero' : 'dos aventureros')} con hoja ${mejores.length === 0 ? 'iguala' : 'igualan o superan'} su ${h} (${signo(v.v)}).`, 'destacado', mejores.map(x => x.id));
            });
        }
        if (p.raza) {
            const misma = L.filter(x => x.raza === p.raza);
            if (misma.length === 1) add(`Es el único personaje de raza ${p.raza} del gremio.`, 'curioso');
            if (p.clase) {
                const combo = L.filter(x => x.id !== p.id && x.raza === p.raza && x.clase === p.clase);
                if (!combo.length) add(`Ningún otro personaje combina ${p.raza} y ${p.clase}.`, 'curioso');
                else if (combo.length <= 4) add(`Comparte raza y clase con ${lista2(combo.map(x => x.nombre))}.`, 'dato', combo.map(x => x.id));
            }
        }
        if (p.clase && fold(p.clase) !== 'multiclase' && L.filter(x => x.clase === p.clase).length === 1) add(`Es el único personaje de clase ${p.clase} registrado.`, 'curioso');
        const recs = salon(ctx).filter(r => r.estado === 'ok' && r.ganadores.some(g => g.id === p.id));
        recs.forEach(r => add(`Récord del Salón de la Fama: «${r.t}» — ${r.d.toLowerCase()} (${r.texto}).`, 'record'));
        if (ctx.mis?.porPj.has(p.id)) {
            const r = ctx.mis.porPj.get(p.id);
            const comp = [...r.comp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
            add(`${r.n} ${r.n === 1 ? 'misión registrada' : 'misiones registradas'} (${r.exito} con éxito${r.fracaso ? ', ' + r.fracaso + (r.fracaso === 1 ? ' fallida' : ' fallidas') : ''}).`, 'dato');
            if (comp.length) add(`Compañeros más habituales: ${comp.map(([id, n]) => nombre(ctx, id) + ' (' + n + ')').join(', ')}.`, 'dato', comp.map(c => c[0]));
        }
        if (ctx.eco?.get(p.id)) {
            const e = ctx.eco.get(p.id);
            const saldos = L.map(x => ctx.eco.get(x.id)?.saldo).filter(v => v != null);
            const pu = puesto(saldos, e.saldo);
            const tot = suma(saldos);
            if (saldos.length >= 3) add(`Tiene ${po(e.saldo)} en la Banca: puesto ${pu} de ${saldos.length}${tot ? ' (' + fmt(pct(e.saldo, tot), 1) + ' % del dinero del gremio)' : ''}.`, 'dato');
        }
        return {frases: out, ranking};
    }

    global.BonfyrMotor = {
        AB, ESTADOS, COBRE, mod, signo, media, suma, resumen, percentil, puesto, gini, lorenz, pct, fmt, po, fold,
        bonComp, magiaDe, nivelConjuroMax, filtrosVacios, cumple, filtrar, cobertura, contar,
        abCompleto, abValores, perfilAtributos, roles, evaluarRol, estadoMision, indiceMisiones, indiceEconomia,
        indiceRelaciones, componentes, intermediacion, contexto, RECORDS, salon, curiosidades, siguienteCuriosidad, frasesPersonaje, lista2,
    };
})(typeof window !== 'undefined' ? window : globalThis);
