// Tarot de Per-Favore · vistas (lectura, guía de tiradas, biblioteca y diario).
// Todo texto que va a innerHTML pasa por esc().

import { esc } from './mesa.js';
import { citar } from './interpretacion.js';
import { PREGUNTAS } from './oraculo.js';

export const normalizar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const fechaLarga = (iso) => { try { return new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };

// ---------- Panel de la lectura ----------
export function htmlLectura({ res, datos, ampliada, guardada, tiradaDef, srcMini, sesion, notas, favorita, estadoGuardado, pregunta }) {
  const sino = res.sino && res.sino.valor ? `<div class="respuesta-sino"><strong>${{ si: 'Sí', no: 'No', matiz: 'Depende' }[res.sino.valor]}</strong><span class="texto-lectura">${esc(res.sino.texto.replace(/^(Sí|No|Depende)[,.]?\s*/, ''))}</span></div>` : '';
  const balanza = tiradaDef?.balanza && !guardada && !(res.sino && Number.isInteger(res.sino.fiel))
    ? `<div class="respuesta-sino"><p style="margin:0 0 .5rem">Elige qué platillo da la respuesta:</p><div class="fila">${res.cartas.map((c, i) => `<button type="button" class="boton" data-fiel="${i}">${esc(c.posicion)}: ${esc(citar(c))}</button>`).join('')}</div></div>` : '';
  const cab = `<div class="lectura-cab"><div><h2>${esc(datos.tiradaNombre)}</h2><div class="lectura-meta">${guardada ? `Guardada el ${esc(fechaLarga(guardada.creada))}${guardada.personajeNombre ? ' · ' + esc(guardada.personajeNombre) : ''} · no se vuelve a sortear` : `${datos.mazo === 'mayores' ? 'Solo Arcanos Mayores' : 'Mazo completo'} · ${res.cartas.length} ${res.cartas.length === 1 ? 'carta' : 'cartas'}`}</div>
    <p class="pregunta-mostrada"${pregunta ? '' : ' hidden'}>${pregunta ? `«${esc(pregunta)}»` : ''}</p></div>
    ${res.modo !== 'ninguna' ? `<div class="segmentado" role="group" aria-label="Extensión de la lectura"><button type="button" data-ampliada="0" aria-pressed="${!ampliada}">Breve</button><button type="button" data-ampliada="1" aria-pressed="${!!ampliada}">Ampliada</button></div>` : ''}</div>`;

  let cuerpo = '';
  if (res.modo === 'ninguna') {
    cuerpo = `<p class="aviso-estado">Tirada sin interpretación: la mesa decide qué significan.</p><div class="cartas-lectura">${res.cartas.map((c) => fichaCarta(c, srcMini, false)).join('')}</div>`;
  } else if (!ampliada) {
    cuerpo = `${sino}${balanza}<div class="texto-lectura">${res.breve.lineas.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      <div class="sintesis"><div class="conclusion texto-lectura"><b>En resumen.</b> ${esc(res.sintesis.conclusion.texto)}</div></div>`;
  } else {
    cuerpo = `${sino}${balanza}<div class="cartas-lectura">${res.cartas.map((c) => fichaCarta(c, srcMini, true)).join('')}</div>
      <div class="sintesis"><h3>${res.modo === 'narrativa' ? 'Lo que cuentan juntas (posibilidades narrativas)' : 'Lo que cuentan juntas'}</h3><div class="texto-lectura">
      ${res.sintesis.observaciones.length ? res.sintesis.observaciones.map((o) => `<p class="obs">${esc(o.texto)}${o.cartas.length || o.apoyo ? `<span class="apoyo">Se apoya en: ${o.cartas.length ? o.cartas.map(esc).join(', ') : esc(o.apoyo)}</span>` : ''}</p>`).join('') : '<p class="obs">Las cartas no forman un patrón marcado: cada una habla por su posición.</p>'}
      <p class="conclusion"><b>Conclusión.</b> ${esc(res.sintesis.conclusion.texto)}<span class="apoyo">Se apoya en: ${res.sintesis.conclusion.cartas.map(esc).join(', ')}</span></p></div></div>`;
  }

  const acciones = `<div class="acciones-lectura">
    ${guardada ? '' : `<button type="button" class="boton boton-principal" data-accion="guardar"${estadoGuardado === 'guardada' ? ' disabled' : ''}>${estadoGuardado === 'guardada' ? 'Guardada en el diario' : 'Guardar en el diario'}</button>`}
    <button type="button" class="boton" data-accion="exportar">Exportar imagen</button>
    ${'speechSynthesis' in globalThis && res.modo !== 'ninguna' ? '<button type="button" class="boton" data-accion="escuchar" aria-pressed="false">Escuchar lectura</button>' : ''}
    <button type="button" class="boton" data-accion="copiar">Copiar texto</button>
    ${guardada ? `<button type="button" class="boton" data-accion="favorita" aria-pressed="${!!favorita}">${favorita ? '★ Favorita' : '☆ Marcar favorita'}</button><button type="button" class="boton boton-peligro" data-accion="borrar">Borrar del diario</button><button type="button" class="boton" data-accion="volver-diario">Volver al diario</button>` : ''}
    <button type="button" class="boton boton-suave" data-accion="nueva">Nueva lectura</button>
  </div><p class="aviso-estado" id="estado-guardado" role="status">${guardada ? '' : sesion ? 'Las lecturas se guardan solo si pulsas «Guardar», en tu cuenta y de forma privada.' : 'Sin sesión: si guardas, la lectura queda solo en este navegador.'}</p>`;

  const notasHtml = (guardada || estadoGuardado === 'guardada') ? `<div class="notas-campo"><label class="campo"><span>Notas (privadas)</span><textarea id="notas" maxlength="4000" placeholder="Lo que pasó después, lo que te sugirió…">${esc(notas || '')}</textarea></label><button type="button" class="boton" data-accion="guardar-notas">Guardar notas</button></div>` : '';

  const oraculo = res.modo === 'ninguna' ? '' : `<section class="oraculo" aria-labelledby="oraculo-t"><h3 id="oraculo-t">Preguntar al oráculo</h3>
    <p class="aviso">Oráculo local: responde con reglas fijas sobre estas mismas cartas y sus posiciones. No lee el texto de tu pregunta ni usa inteligencia artificial, y nunca cambia la tirada.</p>
    <div class="oraculo-preguntas">${PREGUNTAS.map((p) => `<button type="button" class="chip" data-oraculo="${p.id}">${esc(p.texto)}</button>`).join('')}</div>
    <div class="oraculo-dos" hidden id="oraculo-dos"><label>Carta <select id="or-a">${res.cartas.map((c, i) => `<option value="${i}">${esc(c.posicion)}: ${esc(citar(c))}</option>`).join('')}</select></label><label>y <select id="or-b">${res.cartas.map((c, i) => `<option value="${i}"${i === 1 ? ' selected' : ''}>${esc(c.posicion)}: ${esc(citar(c))}</option>`).join('')}</select></label><button type="button" class="boton" data-oraculo="relacion-ok">Preguntar</button></div>
    <div class="oraculo-chat" id="oraculo-chat" aria-live="polite"></div></section>`;

  return cab + cuerpo + acciones + notasHtml + oraculo;
}

function fichaCarta(c, srcMini, completa) {
  return `<article class="carta-lectura${c.invertida ? ' inv' : ''}">
    <img src="${esc(srcMini(c.id))}" alt="" width="74" height="111" loading="lazy">
    <div><h3>${esc(c.posicion)}: ${esc(c.nombre)} <span class="etiqueta${c.invertida ? ' inv' : ''}">${c.invertida ? 'Invertida' : 'Al derecho'}</span></h3>
    ${c.desc ? `<p class="pos-desc">${esc(c.desc)}</p>` : ''}
    ${c.nota ? `<p class="pos-desc">${esc(c.nota)}</p>` : ''}
    ${completa ? `<div class="claves">${(c.claves || []).map((k) => `<span class="etiqueta">${esc(k)}</span>`).join('')}</div>
    <div class="texto-lectura"><p>${esc(c.texto)}</p>${c.aclaratoria ? `<p class="aclaratoria">${esc(c.aclaratoria.texto)}</p>` : ''}<p><em>${esc(c.pregunta)}</em></p></div>` : ''}
    <button type="button" class="enlace" data-ficha="${esc(c.id)}">Ver la carta en la biblioteca</button></div></article>`;
}

// ---------- Guía de tiradas ----------
export function diagrama(posiciones, alto = 120) {
  if (!posiciones.length) return `<div class="diagrama" style="height:${alto}px;display:grid;place-items:center;color:var(--texto-2);font-size:.85rem">De 1 a 8 cartas, a tu manera</div>`;
  const xs = posiciones.map((p) => p.x); const ys = posiciones.map((p) => p.y);
  const minX = Math.min(...xs); const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX; const spanY = Math.max(...ys) - minY;
  const w = Math.min(34, alto / ((spanY * 1.25 + 1.5)) / 1, 240 / (spanX * 1.15 + 1));
  const h = w * 1.5; const ux = w * 1.15; const uy = h * 1.2;
  const ancho = spanX * ux + w;
  return `<div class="diagrama" style="height:${(spanY * uy + h).toFixed(0)}px;width:${ancho.toFixed(0)}px;margin:.2rem auto" aria-hidden="true">${posiciones.map((p, i) => `<i class="${p.cruzada ? 'cruz' : ''}" style="left:${((p.x - minX) * ux).toFixed(1)}px;top:${((p.y - minY) * uy).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px">${i + 1}</i>`).join('')}</div>`;
}

export function htmlGuia(cat, actual) {
  const grupos = cat.tiradas.grupos.map((g) => {
    const lista = cat.tiradas.tiradas.filter((t) => t.grupo === g.id);
    return `<section class="grupo-tiradas"><h3>${esc(g.nombre)}</h3><div class="lista-tiradas">${lista.map((t) => `
      <article class="ficha-tirada${t.id === actual ? ' actual' : ''}">
        <h4>${esc(t.nombre)}</h4>
        ${diagrama(t.posiciones)}
        <p>${esc(t.proposito)}</p>
        <details><summary>Posiciones y cómo se lee</summary>
          ${t.posiciones.length ? `<ol>${t.posiciones.map((p) => `<li><b>${esc(p.nombre)}</b>: ${esc(p.desc)}</li>`).join('')}</ol>` : ''}
          <p>${esc(t.logica)}</p></details>
        <button type="button" class="boton${t.id === actual ? '' : ' boton-principal'}" data-usar="${esc(t.id)}">${t.id === actual ? 'Tirada elegida' : 'Usar esta tirada'}</button>
      </article>`).join('')}</div></section>`;
  }).join('');
  const glosario = `<section class="glosario" id="glosario"><h3 style="font-family:var(--titulo);color:var(--bronce-2)">Glosario breve</h3><dl>${cat.tiradas.glosario.map((g) => `<dt>${esc(g.termino)}</dt><dd>${esc(g.def)}</dd>`).join('')}</dl></section>`;
  return `<h2>Tiradas</h2><p class="aviso-estado">Elige una tirada para la mesa. Cada diagrama muestra dónde va cada carta; abre «Posiciones» para ver qué significa cada lugar.</p>${grupos}${glosario}`;
}

// ---------- Biblioteca ----------
export function htmlBibliotecaMarco() {
  return `<h2>Biblioteca</h2>
  <div class="filtros" role="search">
    <label class="sr" for="bib-buscar">Buscar carta</label><input type="search" id="bib-buscar" placeholder="Buscar en español o inglés (p. ej. «ermitano», «tower», «transición»)">
    <label class="sr" for="bib-filtro">Filtrar</label>
    <select id="bib-filtro" class="chip"><option value="">Todas (78)</option><option value="mayor">Arcanos Mayores</option><option value="Copas">Copas</option><option value="Oros">Oros</option><option value="Espadas">Espadas</option><option value="Bastos">Bastos</option><option value="fav">Favoritas</option><option value="alt">Con ilustración alternativa</option></select>
  </div><div class="rejilla" id="bib-rejilla"></div><p class="vacio-msg" id="bib-vacio" hidden>Ninguna carta coincide con la búsqueda.</p>`;
}

export function filtrarCartas(cat, texto, filtro, favs) {
  const q = normalizar(texto);
  return cat.mazo.cartas.filter((c) => {
    if (filtro === 'mayor' && c.arcano !== 'mayor') return false;
    if (['Copas', 'Oros', 'Espadas', 'Bastos'].includes(filtro) && c.palo !== filtro) return false;
    if (filtro === 'fav' && !favs.has(c.id)) return false;
    if (filtro === 'alt' && !cat.alternativas.has(c.id)) return false;
    if (!q) return true;
    const t = cat.textos?.[c.id];
    const pajar = normalizar([c.nombre, c.titulo, c.derecho, c.invertido, c.personaje, t?.tema, ...(t?.derecho.claves || []), ...(t?.invertido.claves || [])].join(' '));
    return q.split(/\s+/).every((p) => pajar.includes(p));
  });
}

export function htmlRejilla(lista, srcMini, favs) {
  return lista.map((c) => `<button type="button" class="miniatura" data-carta="${esc(c.id)}" aria-label="${esc(c.nombre)}, ${esc(c.titulo)}${favs.has(c.id) ? ', favorita' : ''}">
    <span class="img"><img src="${esc(srcMini(c.id))}" alt="" width="205" height="308" loading="lazy" decoding="async"></span>
    ${favs.has(c.id) ? '<span class="fav" aria-hidden="true">★</span>' : ''}
    <span class="nom">${esc(c.nombre)}</span> <span class="en" lang="en">${esc(c.titulo)}</span></button>`).join('');
}

/** Ficha completa de una carta (biblioteca o detalle). */
export function htmlFicha({ carta, texto, srcArte, invertidaVista, fav, alternativa, arteElegido, srcMiniAlt, srcMiniBase, contexto, mapa }) {
  const o = invertidaVista ? texto.invertido : texto.derecho;
  const bloque = (t, titulo) => `<section><h4>${titulo}</h4><dl>
    <dt>Palabras clave</dt><dd>${t.claves.map(esc).join(' · ')}</dd>
    <dt>Significado</dt><dd>${esc(t.significado)}</dd>
    <dt>Tensión o advertencia</dt><dd>${esc(t.tension)}</dd>
    <dt>Consejo</dt><dd>${esc(t.consejo)}</dd>
    <dt>Como recurso o aliado</dt><dd>${esc(t.recurso)}</dd>
    <dt>Como desenlace</dt><dd>${esc(t.desenlace)}</dd>
    <dt>Pregunta de reflexión</dt><dd><em>${esc(t.pregunta)}</em></dd>
    <dt>Para tu personaje</dt><dd>${esc(t.personaje)}</dd>
    <dt>Sí o no</dt><dd>${{ si: 'Sí', no: 'No', matiz: 'Depende' }[t.sino]}: ${esc(t.sino_motivo)}</dd></dl></section>`;
  const variantes = alternativa ? `<div><h4 style="font-family:var(--titulo);color:var(--bronce-2);margin:.8rem 0 .2rem">Ilustración</h4>
    <div class="variantes" role="group" aria-label="Elegir ilustración">
      <button type="button" class="variante" data-arte="" aria-pressed="${!arteElegido}"><img src="${esc(srcMiniBase)}" alt="" loading="lazy">Predeterminada</button>
      <button type="button" class="variante" data-arte="${esc(alternativa.id)}" aria-pressed="${arteElegido === alternativa.id}"><img src="${esc(srcMiniAlt)}" alt="" loading="lazy">Alternativa</button>
      <button type="button" class="boton" data-comparar>Comparar</button>
    </div><p class="aviso-estado">La ilustración elegida se usa en tus próximas tiradas. Las lecturas guardadas conservan la que tenían.</p></div>` : '';
  return `<div class="dlg-cab"><h2 id="dlg-carta-titulo">${esc(carta.nombre)}</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
  ${contexto ? `<p class="sub" style="margin-top:0">${contexto}</p>` : ''}
  <div class="detalle">
    <div><div class="detalle-img${invertidaVista ? ' inv' : ''}" id="detalle-img"><img src="${esc(srcArte)}" alt="${esc(carta.nombre)}${invertidaVista ? ' (invertida)' : ''}: ${esc(texto.escena)}" width="1024" height="1536"></div>
      <div class="fila" style="justify-content:center;margin-top:.6rem">
        <button type="button" class="chip" data-orientar aria-pressed="${invertidaVista}">${invertidaVista ? 'Viendo invertida' : 'Ver invertida'}</button>
        <button type="button" class="chip" data-fav aria-pressed="${fav}">${fav ? '★ Favorita' : '☆ Favorita'}</button>
      </div>${mapa || ''}</div>
    <div>
      <h3>${esc(carta.nombre)} <span class="etiqueta${invertidaVista ? ' inv' : ''}">${invertidaVista ? 'Invertida' : 'Al derecho'}</span></h3>
      <p class="sub"><span lang="en">${esc(carta.titulo)}</span> · ${carta.arcano === 'mayor' ? `Arcano Mayor ${carta.valor}` : `${esc(carta.palo)} · ${carta.valor <= 10 ? carta.valor : ['Sota', 'Caballero', 'Reina', 'Rey'][carta.valor - 11]}`}${carta.personaje ? ` · Retrata a ${esc(carta.personaje)}` : ''}</p>
      <p class="texto-lectura" style="margin-top:0">${esc(texto.escena)}</p>
      <p class="texto-lectura"><b>${esc(o.breve)}</b></p>
      ${variantes}
      <div class="ambas" style="margin-top:.8rem">${bloque(texto.derecho, 'Al derecho')}${bloque(texto.invertido, 'Invertida')}</div>
      <div class="detalle-nav"><button type="button" class="boton" data-nav="-1">‹ Anterior</button><button type="button" class="boton" data-nav="1">Siguiente ›</button></div>
    </div></div>`;
}

// ---------- Diario ----------
export function htmlDiarioMarco({ tipo, sesion, personajes, tiradas, hayLocales }) {
  return `<h2>Diario</h2>
  <div class="diario-aviso">${tipo === 'servidor'
    ? 'Tu diario es privado: se guarda en tu cuenta de Bonfyr y solo tú lo ves. Las lecturas se guardan cuando pulsas «Guardar».'
    : `${sesion ? 'No se pudo conectar con el servidor: estás viendo el diario de este navegador.' : 'Sin sesión, el diario se guarda solo en este navegador (si borras sus datos, se pierde).'} Puedes exportarlo a un archivo e importarlo en otro dispositivo.`}
    ${tipo === 'servidor' && hayLocales ? '<br><button type="button" class="enlace" data-subir-locales>Tienes lecturas guardadas en este navegador: pasarlas a tu cuenta</button>' : ''}</div>
  <div class="filtros">
    <label class="sr" for="dia-buscar">Buscar en el diario</label><input type="search" id="dia-buscar" placeholder="Buscar por pregunta, carta o notas">
    <select id="dia-tirada" class="chip" aria-label="Tipo de tirada"><option value="">Todas las tiradas</option>${tiradas.map((t) => `<option value="${esc(t.id)}">${esc(t.nombre)}</option>`).join('')}</select>
    ${personajes.length ? `<select id="dia-personaje" class="chip" aria-label="Personaje"><option value="*">Todos los personajes</option><option value="">Sin personaje</option>${personajes.map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select>` : ''}
    <label class="check chip"><input type="checkbox" id="dia-fav"> Solo favoritas</label>
    ${tipo === 'local' ? '<button type="button" class="boton" data-exportar-diario>Exportar</button><label class="boton" style="cursor:pointer">Importar<input type="file" accept="application/json,.json" data-importar-diario hidden></label>' : ''}
  </div><div class="entradas" id="dia-lista"><p class="vacio-msg">Cargando…</p></div>`;
}

export function htmlEntradas(lista, srcMiniPath) {
  if (!lista.length) return '<p class="vacio-msg">No hay lecturas que coincidan. Las que guardes aparecerán aquí.</p>';
  return lista.map((l) => `<article class="entrada">
    <div><h3>${l.favorita ? '★ ' : ''}${esc(l.tiradaNombre || l.tirada)}</h3>
      <div class="meta">${esc(fechaLarga(l.creada))}${l.personajeNombre ? ' · ' + esc(l.personajeNombre) : ''}</div>
      ${l.pregunta ? `<p class="pregunta">«${esc(l.pregunta)}»</p>` : ''}
      <div class="minis">${l.cartas.slice(0, 13).map((c) => `<img class="${c.invertida ? 'inv' : ''}" src="${esc(srcMiniPath(c.mini))}" alt="${esc(c.posicion)}: ${esc(c.nombre)}${c.invertida ? ' invertida' : ''}" title="${esc(c.posicion)}: ${esc(c.nombre)}" loading="lazy" width="34" height="51">`).join('')}</div>
      ${l.notas ? `<p class="meta">Notas: ${esc(l.notas)}${l.notas.length >= 160 ? '…' : ''}</p>` : ''}</div>
    <div class="entrada-botones"><button type="button" class="boton" data-abrir="${l.id}">Abrir</button><button type="button" class="boton" data-fav-dia="${l.id}" aria-pressed="${l.favorita}">${l.favorita ? '★' : '☆'}<span class="sr"> favorita</span></button><button type="button" class="boton boton-peligro" data-borrar="${l.id}">Borrar</button></div>
  </article>`).join('');
}
