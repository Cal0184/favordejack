/*
 * Pruebas del motor de Estadísticas del Gremio (sin navegador ni base de datos).
 *   node herramientas/pruebas/estadisticas-motor.js
 * Usa un censo inventado SOLO para la prueba (no se guarda en ningún sitio).
 */
'use strict';
const path = require('path');
require(path.join(__dirname, '../../archivosdelgremio/estadisticas/motor.js'));
const M = globalThis.BonfyrMotor;
let fallos = 0, ok = 0;
const prueba = (n, c, d = '') => { if (c) { ok++; console.log('  ✓ ' + n); } else { fallos++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

console.log('Matemática');
prueba('media ignora desconocidos (null no cuenta como 0)', M.media([10, null, 20]) === 15);
prueba('resumen sin datos devuelve null, no 0', M.resumen([null, undefined]).media === null);
prueba('mediana par', M.resumen([1, 2, 3, 4]).mediana === 2.5);
prueba('modificador 5e', M.mod(10) === 0 && M.mod(15) === 2 && M.mod(8) === -1 && M.mod(20) === 5);
prueba('bonificador de competencia', M.bonComp(1) === 2 && M.bonComp(5) === 3 && M.bonComp(17) === 6);
prueba('puesto con empates (dos en 18 comparten el 1.º)', M.puesto([18, 18, 15], 18) === 1 && M.puesto([18, 18, 15], 15) === 3);
prueba('gini: todos iguales = 0', M.gini([5, 5, 5, 5]) === 0);
prueba('gini: uno lo tiene todo ≈ (n-1)/n', Math.abs(M.gini([0, 0, 0, 100]) - 0.75) < 1e-9);
prueba('monedas: 1 pp = 10 po = 1000 pc', M.po(1000).includes('10') && M.po(1000).includes('po'));

console.log('Censo y filtros');
const pj = (id, o) => ({id, nombre: id, corto: id, jugador: 'J1', estado: 'Activo', npc: false, ab: {}, clases: [], ...o});
const ab = (f, d, c, i, s, ca) => ({fue: f, des: d, con: c, int: i, sab: s, car: ca});
const base = {
    personajes: [
        pj('a', {jugador: 'J1', clase: 'Guerrero', clases: [{clase: 'Guerrero', nivel: 5}], nivel: 5, raza: 'Humano', ab: ab(18, 12, 16, 8, 10, 10)}),
        pj('b', {jugador: 'J2', clase: 'Mago', clases: [{clase: 'Mago', nivel: 5}], nivel: 5, raza: 'Elfo', ab: ab(8, 14, 12, 18, 12, 10)}),
        pj('c', {jugador: 'J2', clase: 'Pícaro', clases: [{clase: 'Pícaro', nivel: 3}], nivel: 3, raza: 'Mediano', ab: ab(18, 16, 10, 12, 10, 14), estado: 'Muerto'}),
        pj('d', {jugador: null, clase: 'Bardo', npc: true, ab: ab(10, 10, 10, 10, 10, 20)}),
        pj('e', {jugador: 'J1', clase: null, raza: null}),
    ],
    jugadores: [{id: 'J1', nombre: 'Uno'}, {id: 'J2', nombre: 'Dos'}],
    criterios: {clases: {Guerrero: {dado: 10, magia: 'ninguna'}, Mago: {dado: 6, magia: 'completa', aptitud: 'int'}}, roles: [], salon: {muestra_minima_misiones: 3}},
};
const f = M.filtrosVacios();
const L = M.filtrar(base.personajes, f);
prueba('los NPC quedan fuera por defecto', !L.some(p => p.npc) && L.length === 4);
prueba('incluir NPC los suma', M.filtrar(base.personajes, {...f, npc: true}).length === 5);
prueba('filtros combinados (jugador + estado)', M.filtrar(base.personajes, {...f, jugador: 'J2', estados: ['Activo']}).map(p => p.id).join() === 'b');
prueba('cobertura cuenta solo datos reales', M.cobertura(L, p => p.raza).n === 3);
prueba('magia del Mago por su clase', M.magiaDe(base.personajes[1], base.criterios).tipo === 'completa');
prueba('nivel de conjuro máximo de un lanzador completo de nivel 5 = 3', M.nivelConjuroMax('completa', 5) === 3);

console.log('Salón de la Fama y curiosidades');
const ctx = M.contexto({base, mis: {misiones: [
    {id: 1, estado: 'Completada', fecha: '2026-10-01', p: [{id: 'a'}, {id: 'b'}]},
    {id: 2, estado: 'Fallida', fecha: '2026-10-08', p: [{id: 'a'}, {id: 'c'}]},
    {id: 3, estado: 'Completada', fecha: '2026-10-15', p: [{id: 'a'}, {id: 'b'}]},
]}}, L);
const salon = M.salon(ctx);
const titan = salon.find(r => r.id === 'titan');
prueba('El Titán muestra el empate a 18 (a y c)', titan && titan.estado === 'ok' && titan.ganadores.map(p => p.id).sort().join() === 'a,c', JSON.stringify(titan && titan.ganadores.map(p => p.id)));
prueba('el NPC con CAR 20 no gana El Magnético sin incluir NPC', salon.find(r => r.id === 'magnetico').ganadores.every(p => !p.npc));
const veterano = salon.find(r => r.id === 'veterano');
prueba('El Veterano = a con 3 misiones', veterano && veterano.ganadores[0].id === 'a' && veterano.valor === 3);
const infalible = salon.find(r => r.id === 'infalible');
prueba('El Infalible exige 3 misiones terminadas', !infalible || infalible.estado !== 'ok' || infalible.ganadores.every(p => ctx.mis.porPj.get(p.id).terminadas >= 3));
const par = ctx.mis.pares.get('a|b');
prueba('matriz de coincidencias: a y b juntos 2 veces, 100 % de éxito', par && par.n === 2 && par.exito === 2 && par.fin === 2);
prueba('racha de éxitos de a = 1 (la fallida cortó)', ctx.mis.porPj.get('a').racha === 1);
const cur = M.curiosidades(ctx);
prueba('las curiosidades tienen id y texto', cur.every(c => c.id && c.texto));
const vista = cur.map(c => c.id).slice(0, Math.max(0, cur.length - 1));
const sig = M.siguienteCuriosidad(cur, vista);
prueba('«descubrir otra» evita las ya vistas', !sig || !vista.includes(sig.id) || cur.length <= 1);
const fr = M.frasesPersonaje(base.personajes[0], ctx);
prueba('frases del folio: ranking de los seis atributos', fr.ranking.length === 6);
prueba('el personaje sin datos no recibe frases inventadas', M.frasesPersonaje(base.personajes[4], ctx).frases.every(x => !/atributo|Fuerza/.test(x.texto)));

console.log(`\nResultado: ${ok} correctas, ${fallos} con fallo.`);
process.exit(fallos ? 1 : 0);
