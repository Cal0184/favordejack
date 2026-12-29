/*
 * Estadísticas del Gremio · iconografía propia.
 *
 * Iconos SVG en línea, todos con la misma rejilla (24 × 24), el mismo trazo
 * (1,6 px, extremos redondeados) y el color del texto que los rodea
 * (currentColor), para que parezcan grabados con la misma pluma.
 * Nada de emojis: si un nombre no existe, se devuelve una cadena vacía
 * (o la silueta neutra, en razas y clases).
 *
 * Uso: BonfyrIconos.svg('escudo'), BonfyrIconos.raza('Alto Elfo'),
 *      BonfyrIconos.clase('Paladín').
 */
(function (global) {
    'use strict';

    const P = {
        /* ---- linajes */
        humano: '<circle cx="12" cy="7.5" r="3.6"/><path d="M5 21c0-4.4 3.1-7.6 7-7.6s7 3.2 7 7.6"/>',
        elfo: '<path d="M9 21c-3-2.6-4-6.6-2.4-10.4C8.4 6.6 13 4.2 21 2.5c-2.3 3.3-3.4 6-4.4 8.6 1.2 2.6.8 5.6-1.4 7.8-1.9 1.9-4.2 2.6-6.2 2.1z"/><path d="M10.5 14.5c1.3-1.3 3-1.4 4.2-.4"/>',
        semielfo: '<path d="M15.5 21v-3.2c2.4-1 4-3.4 4-6.3 0-4.2-3.2-7.5-7.3-7.5-3.7 0-6.6 2.7-7 6.3L3.6 13.4l1.9.8V17c0 1.2.9 2 2 2H10v2"/><path d="M14.5 9.5 18.8 4.2l-.6 5.4"/>',
        enano: '<path d="M4 15a8 8 0 0 1 16 0z"/><path d="M3 15h18M12 7v14"/><path d="M5 11.5 2 7.5M19 11.5l3-4"/><path d="M8.5 15v4c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2v-4"/>',
        tiefling: '<path d="M6 21v-2.5a6 6 0 0 1 12 0V21"/><path d="M8.4 13.6C5.2 12 3.9 8 5.6 3.2c.9 3.8 2.8 6 5.4 7.1"/><path d="M15.6 13.6c3.2-1.6 4.5-5.6 2.8-10.4-.9 3.8-2.8 6-5.4 7.1"/>',
        aasimar: '<ellipse cx="12" cy="4" rx="3.4" ry="1.3"/><path d="M12 9.5C9 7.2 5.2 7 2 8.6c2 1 3.1 3 3.2 5.6 2.5.2 5-1 6.8-4.7zM12 9.5c3-2.3 6.8-2.5 10-.9-2 1-3.1 3-3.2 5.6-2.5.2-5-1-6.8-4.7z"/><path d="M12 9.5V21M9.5 21h5"/>',
        draconido: '<path d="M3 14.5 8 12l2.4-6.5 2.4 4.3 6.2.9 2.9 3.1-4.3 1.3-2.9 3.4H10.6L8.8 22 7 17.3z"/><path d="M10.4 5.5 9.8 2.5M12.8 9.8l-.3-3"/><circle cx="14.6" cy="12.2" r=".9"/>',
        goliat: '<path d="M2 20 8.5 9l4 6.5 3-4.5L22 20z"/><path d="M6.6 12.3 8.5 13.6l1.6-1.6"/>',
        tabaxi: '<path d="M5 21c0-6 1.6-9.6 3.8-11.6L7.7 3.5l4.1 3.2h.4l4.1-3.2-1.1 5.9C17.4 11.4 19 15 19 21"/><path d="M9.5 13.2h.01M14.5 13.2h.01"/><path d="M11 16h2l-1 1.2z"/><path d="M8 17.5 4.5 17M16 17.5l3.5-.5"/>',
        firbolg: '<path d="M12 21v-8"/><path d="M12 13c-3.3 0-5.4-2.2-6.3-6.2M8.4 10.4 4.6 9.6M6.4 7.8 5 5"/><path d="M12 13c3.3 0 5.4-2.2 6.3-6.2M15.6 10.4l3.8-.8M17.6 7.8 19 5"/><path d="M9 21c0-2 1.3-3.6 3-3.6s3 1.6 3 3.6"/><path d="M12 9.5c-1.6-1.2-1.8-3.4 0-5.5 1.8 2.1 1.6 4.3 0 5.5z"/>',
        cambion: '<path d="M12 7.5V21"/><path d="M12 9C10 6 6.3 5 2 6c1.1 2 1.1 4 .1 6.2 2-.9 3.4-.2 4.3.9.9-1 2.6-1.4 5.6-4.1zM12 9c2-3 5.7-4 10-3-1.1 2-1.1 4-.1 6.2-2-.9-3.4-.2-4.3.9-.9-1-2.6-1.4-5.6-4.1z"/><path d="M10.4 7.3 9.4 4M13.6 7.3l1-3.3"/>',
        linaje: '<path d="M12 3 19 6v5c0 5-3 8.2-7 10-4-1.8-7-5-7-10V6z"/><circle cx="12" cy="10" r="2.4"/><path d="M8.2 17c.6-2.2 2-3.4 3.8-3.4s3.2 1.2 3.8 3.4"/>',

        /* ---- clases y oficios */
        espadas: '<path d="M4 3.5 15 14.5M15 14.5l-2.2 2.2M15 14.5l2.2-2.2M16.6 16.6l3.6 3.6"/><path d="M20 3.5 9 14.5M9 14.5l2.2 2.2M9 14.5l-2.2-2.2M7.4 16.6l-3.6 3.6"/>',
        hacha: '<path d="M6 21 16 4"/><path d="M12.6 3.6c2.8-1.8 6.3-1.2 8.4 1.4l-3.3 5.6c-1.5-1.8-3.6-2.5-6-2.3z"/>',
        arco: '<path d="M5 3c8.8 1.2 14.8 7.2 16 16"/><path d="M5 3l16 16"/><path d="M3 21 14.5 9.5M14.5 9.5l.6-3M14.5 9.5l3-.6"/>',
        baston: '<path d="M6 21 18 3"/><path d="M15.4 5.6l3.4 2.2M8.6 18.4l-3.4-2.2"/><circle cx="18.6" cy="3.6" r="1.2"/>',
        laud: '<ellipse cx="9" cy="15" rx="5" ry="5.6" transform="rotate(-45 9 15)"/><path d="M12.6 11.4 20 4M18 2.6l3.4 3.4"/><circle cx="8.6" cy="15.4" r="1.4"/>',
        sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
        daga: '<path d="M12 2l2 4v8h-4V6z"/><path d="M7.5 14h9M12 14v5"/><circle cx="12" cy="20.6" r="1.3"/>',
        llama: '<path d="M12 21.5c-3.9 0-6.3-2.8-6.3-6.1 0-4.3 4.2-6.2 4.2-11.4 3 1.8 4.4 4.2 4.4 7.2 1-.8 1.8-2 2-3.8 2 2 2.3 5 2.3 7.9 0 3.4-2.6 6.2-6.6 6.2z"/><path d="M12 21.5c-1.5 0-2.6-1-2.6-2.5 0-1.6 1.6-2.6 2.6-4.8 1 2.2 2.6 3.2 2.6 4.8 0 1.5-1.1 2.5-2.6 2.5z"/>',
        escudo: '<path d="M12 3 19 6v5c0 5-3 8.2-7 10-4-1.8-7-5-7-10V6z"/>',
        paladin: '<path d="M12 3 19 6v5c0 5-3 8.2-7 10-4-1.8-7-5-7-10V6z"/><path d="M12 7.5v9.5M8.5 11h7"/>',
        ojo: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r=".9"/>',
        engranaje: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.2"/><path d="M12 2.5v3.3M12 18.2v3.3M2.5 12h3.3M18.2 12h3.3M5.3 5.3l2.3 2.3M16.4 16.4l2.3 2.3M5.3 18.7l2.3-2.3M16.4 7.6l2.3-2.3"/>',
        hoja: '<path d="M4.5 19.5C4.5 10.5 10 4 20 4c0 10-6.5 15.5-15.5 15.5z"/><path d="M4.5 19.5 14.5 9.5M9.5 14.5h4M12 12V8.5"/>',
        libro: '<path d="M3 5c3-1.2 6-1 9 1 3-2 6-2.2 9-1v14c-3-1.2-6-1-9 1-3-2-6-2.2-9-1z"/><path d="M12 6v14"/>',
        gota: '<path d="M12 3c3.2 4.6 6 7.8 6 11.6a6 6 0 0 1-12 0C6 10.8 8.8 7.6 12 3z"/><path d="M9.2 15a2.9 2.9 0 0 0 2.4 2.8"/>',
        mascaras: '<path d="M3 4.5h9v5a4.5 4.5 0 0 1-9 0z"/><path d="M12 10h9v5a4.5 4.5 0 0 1-9 0z"/><path d="M5.4 7.6h1.2M8.4 7.6h1.2M14.4 13.1h1.2M17.4 13.1h1.2M5.8 11.2c.9.7 2.5.7 3.4 0M14.8 17.6c.9-.7 2.5-.7 3.4 0"/>',
        orbe: '<circle cx="12" cy="10" r="6.2"/><path d="M7 21h10M9.2 15.6 8.4 21M14.8 15.6l.8 5.4"/><path d="M9.6 8.4a2.8 2.8 0 0 1 2.6-2.2"/>',
        martillo: '<path d="M3.6 9.2 9.2 3.6l4.6 4.6-5.6 5.6z"/><path d="M11.5 10.5 20.5 19.5"/><path d="M6.4 6.4l2.6 2.6"/>',

        /* ---- atributos y récords */
        pluma: '<path d="M20.5 3.5C12 3.5 6 9.5 5 19"/><path d="M20.5 3.5c0 7.5-5.2 12.6-12.6 13.4"/><path d="M10 12h5M3.5 21 6 17.5"/>',
        corazon: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
        corona: '<path d="M3 17.5h18L19.4 6.5 15 10.5l-3-6-3 6-4.4-4z"/><path d="M3 21h18"/><circle cx="12" cy="13.6" r="1"/>',
        estrella: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6.1L12 16.5l-5.4 3 1.2-6.1-4.5-4.1 6.1-.7z"/>',
        rayo: '<path d="M13.5 2 5 14h6.2L10 22l9-12.4h-6.3z"/>',
        diana: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1"/>',
        torre: '<path d="M7 21V9.5h10V21"/><path d="M6 9.5V4.5h2.2v2h2.2v-2h3.2v2h2.2v-2H18v5"/><path d="M10 21v-3.6a2 2 0 0 1 4 0V21M4.5 21h15"/>',
        balanza: '<path d="M12 3v17M7.5 20.5h9M4 7h16"/><path d="M6.5 7 3.5 13.2a3 3 0 0 0 6 0zM17.5 7l-3 6.2a3 3 0 0 0 6 0z"/><circle cx="12" cy="4" r="1"/>',
        bota: '<path d="M7.5 3h6v9.2l5.6 2.8c1.2.6 1.9 1.6 1.9 3V20H5v-3.4l2.5-2.2z"/><path d="M5 17.6h16"/>',
        regla: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
        reloj: '<path d="M6 3h12M6 21h12"/><path d="M7.5 3c0 5 4.5 6 4.5 9s-4.5 4-4.5 9M16.5 3c0 5-4.5 6-4.5 9s4.5 4 4.5 9"/><path d="M9.6 18.6h4.8"/>',
        vela: '<path d="M9 10h6v11H9zM7 21h10"/><path d="M12 3c1.5 2 2.1 3.1 2.1 4.2a2.1 2.1 0 0 1-4.2 0c0-1.1.6-2.2 2.1-4.2z"/>',
        cruz: '<path d="M12 3v18M7 8.5h10"/><path d="M9 21h6"/>',
        calavera: '<path d="M5 11a7 7 0 0 1 14 0c0 2.6-1 4.2-2.5 5.2V19.5h-9v-3.3C6 15.2 5 13.6 5 11z"/><circle cx="9.5" cy="11" r="1.6"/><circle cx="14.5" cy="11" r="1.6"/><path d="M10.6 19.5v-2M13.4 19.5v-2M12 13.4l-.8 1.6h1.6z"/>',
        copa: '<path d="M7 3.5h10v5.2a5 5 0 0 1-10 0z"/><path d="M7 5.5H4.2A3.3 3.3 0 0 0 7.4 10M17 5.5h2.8a3.3 3.3 0 0 1-3.2 4.5M12 13.7V18M8 21h8M9.5 18h5"/>',
        bandera: '<path d="M5 21.5V2.5"/><path d="M5 4h12.5L14.6 8l2.9 4H5"/>',
        columna: '<path d="M3.5 7 12 3l8.5 4z"/><path d="M6 7v11M10 7v11M14 7v11M18 7v11M3 21h18M4.2 18h15.6"/>',
        arbol: '<path d="M12 21.5V14M12 15.5 8.6 12.6M12 14l3.4-2.4"/><path d="M12 2.5A5.2 5.2 0 0 0 6.8 7.6a4.3 4.3 0 0 0 1.1 7.2h8.2a4.3 4.3 0 0 0 1.1-7.2A5.2 5.2 0 0 0 12 2.5z"/><path d="M8.5 21.5h7"/>',
        jarra: '<path d="M5 6h10v14.5H5z"/><path d="M15 9h2.3a3 3 0 0 1 0 6H15"/><path d="M5 9.5h10M5 6c0-1.6 1.6-2.6 2.8-1.8C8.6 3 10.4 2.7 11.5 3.8 12.8 3 15 3.8 15 6"/>',
        red: '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="12" cy="18.5" r="2.2"/><circle cx="12" cy="10.5" r="1.6"/><path d="M7 7l3.6 2.6M17 7l-3.4 2.6M12 12.1v4.2M6 8l4.9 8.4M18 8l-4.9 8.4"/>',
        gente: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20.5c0-3.7 2.8-6.4 6.2-6.4s6.2 2.7 6.2 6.4"/><circle cx="17" cy="9" r="2.5"/><path d="M15.6 14.4c3.1 0 5.6 2.2 5.6 5.6"/>',
        pergamino: '<path d="M6.5 4H17a2 2 0 0 1 2 2v12.5a2 2 0 0 0 2 2H8.5a2 2 0 0 1-2-2z"/><path d="M6.5 4a2 2 0 0 0-2 2v1.4h2M10 9h5.5M10 12.5h5.5M10 16h3.5"/>',
        llave: '<circle cx="7" cy="12" r="4.2"/><circle cx="7" cy="12" r="1.3"/><path d="M11.2 12H21M17.2 12v3.2M20.2 12v2.2"/>',
        pocion: '<path d="M10 3h4M10.5 3v5.2L5.3 16.8A3 3 0 0 0 7.9 21h8.2a3 3 0 0 0 2.6-4.2L13.5 8.2V3"/><path d="M7.2 14.6h9.6"/>',
        bolsa: '<path d="M9 7.2C7.8 5.2 8.8 3 12 3s4.2 2.2 3 4.2"/><path d="M8 7.2h8c3 3 4.8 7 4 10.8-.6 2.2-3.2 3.2-8 3.2s-7.4-1-8-3.2c-.8-3.8 1-7.8 4-10.8z"/><path d="M9.8 10.2h4.4"/>',
        cofre: '<path d="M3 10.5a4.5 4.5 0 0 1 4.5-4.5h9a4.5 4.5 0 0 1 4.5 4.5V20H3z"/><path d="M3 12.5h18M10.8 11.2h2.4v3.4h-2.4zM7.5 6v14M16.5 6v14"/>',
        monedas: '<ellipse cx="12" cy="5.8" rx="7" ry="2.6"/><path d="M5 5.8v4.1c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V5.8M5 9.9V14c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V9.9M5 14v4.1c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V14"/>',
        gema: '<path d="M6.2 4h11.6L21 9l-9 11.5L3 9z"/><path d="M3 9h18M9 4l3 5 3-5M12 9v11.5M7 9l5 11.5L17 9"/>',
        dado: '<path d="M12 2.2 20.8 7.2v9.6L12 21.8l-8.8-5V7.2z"/><path d="M12 2.2 7 15.2h10zM3.2 7.2 7 15.2M20.8 7.2 17 15.2M7 15.2l5 6.6 5-6.6"/>',
        brujula: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4 13.6 13.6 8.4 15.6l2-5.2z"/><path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21"/>',
        mapa: '<path d="M3 6.2 9 4l6 2.2L21 4v13.8L15 20l-6-2.2L3 20z"/><path d="M9 4v13.8M15 6.2V20"/>',
        compas: '<circle cx="12" cy="4.6" r="1.6"/><path d="M11.2 6.1 6 20.5M12.8 6.1 18 20.5M8.2 14.4h7.6"/>',
        grafica: '<path d="M3 20.5h18M3.5 3.5v17"/><path d="M6 16l4-5 3.4 2.8L19 6.5M15.6 6.5H19V10"/>',
        calendario: '<path d="M4 6h16v14.5H4zM4 10.2h16M8 3v5M16 3v5"/><path d="M8 14h2M14 14h2M8 17h2"/>',
        candado: '<path d="M5.5 11h13v10h-13z"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2.4"/>',
        lupa: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2 21 21"/>',
        cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
        izq: '<path d="M15 5l-7 7 7 7"/>',
        der: '<path d="M9 5l7 7-7 7"/>',
        mas: '<path d="M12 5v14M5 12h14"/>',
        check: '<path d="M5 12.5l4.6 4.6L19 7.5"/>',
        alerta: '<path d="M12 3.2 21.5 20H2.5z"/><path d="M12 10v4.6M12 17.4v.4"/>',
        /* ornamento de manuscrito (sustituye al ❦ tipográfico) */
        floron: '<path d="M12 4.2c-2.8 2.7-2.8 5.6 0 7.8 2.8-2.2 2.8-5.1 0-7.8z"/><path d="M12 12c-2.6-1.4-5.6-.8-8 2.2 2.6 1.4 5.6.8 8-2.2zM12 12c2.6-1.4 5.6-.8 8 2.2-2.6 1.4-5.6.8-8-2.2z"/><path d="M12 12v7.8M9.6 19.8h4.8"/>'
    };

    /** <svg> listo para insertar. Nombre desconocido = cadena vacía (nunca un emoji). */
    function svg(nombre, clase) {
        const d = P[nombre];
        if (!d) return '';
        return `<svg class="ico${clase ? ' ' + clase : ''}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
    }
    const tiene = n => Object.prototype.hasOwnProperty.call(P, n);

    const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    /* Raza → motivo. Las que no tienen dibujo propio usan la silueta neutra «linaje». */
    const RAZAS = [
        ['semielfo', 'semielfo'], ['semi-elfo', 'semielfo'], ['medio elfo', 'semielfo'],
        ['elfo', 'elfo'], ['eladrin', 'elfo'], ['drow', 'elfo'], ['shadar', 'elfo'],
        ['enano', 'enano'], ['duergar', 'enano'],
        ['tiefling', 'tiefling'], ['cambion', 'cambion'], ['aasimar', 'aasimar'],
        ['draconido', 'draconido'], ['dragon', 'draconido'],
        ['goliat', 'goliat'], ['tabaxi', 'tabaxi'], ['firbolg', 'firbolg'],
        ['humano', 'humano']
    ];
    function claveRaza(r) {
        const f = fold(r);
        const x = RAZAS.find(([k]) => f.includes(k));
        return x ? x[1] : 'linaje';
    }
    const CLASES = {
        guerrero: 'espadas', barbaro: 'hacha', explorador: 'arco', monje: 'baston', bardo: 'laud', clerigo: 'sol',
        picaro: 'daga', hechicero: 'llama', paladin: 'paladin', brujo: 'ojo', artifice: 'engranaje', druida: 'hoja',
        mago: 'libro', 'blood hunter': 'gota', 'cazador de sangre': 'gota', multiclase: 'mascaras', mistico: 'orbe'
    };
    function claveClase(c) {
        const f = fold(c);
        if (CLASES[f]) return CLASES[f];
        const k = Object.keys(CLASES).find(x => f.includes(x));
        return k ? CLASES[k] : 'escudo';
    }

    global.BonfyrIconos = {
        svg, tiene,
        raza: (r, clase) => svg(claveRaza(r), clase),
        clase: (c, clase) => svg(claveClase(c), clase),
        claveRaza, claveClase,
        nombres: () => Object.keys(P)
    };
})(window);
