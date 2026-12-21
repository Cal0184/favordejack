// Tarot de Per-Favore · persistencia.
//
// - Preferencias, favoritos, arte elegido y configuraciones libres: localStorage
//   (nunca la pregunta).
// - Lectura en curso: sessionStorage (sobrevive a recargar la pestaña, no a
//   cerrarla), para no perder una tirada a medias.
// - Diario y carta del día: en el servidor (api.php) si hay sesión; sin sesión,
//   en este navegador (localStorage), con exportar/importar en JSON.

const P = 'bonfyr-tarot:';
const leerLS = (k, def) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : def; } catch { return def; } };
const escribirLS = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };

export const PREFS_DEF = { mazo: 'completo', invertidas: true, eleccion: 'manual', velocidad: 'normal', sonido: true, volumen: 0.5, revelar: 'una', personaje: '' };

export function prefs() {
  const p = { ...PREFS_DEF, ...leerLS('prefs', {}) };
  // Desde 2026-12-21 el sonido viene encendido: se enciende una vez a quien lo tenía apagado por el valor antiguo.
  if (!leerLS('prefs-sonido-v2', false)) { p.sonido = true; escribirLS('prefs-sonido-v2', true); }
  if (!leerLS('prefs-velocidad-elegida', false) && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) p.velocidad = 'reducida';
  return p;
}
export function guardarPrefs(p) {
  const { mazo, invertidas, eleccion, velocidad, sonido, volumen, revelar, personaje } = p;
  escribirLS('prefs', { mazo, invertidas, eleccion, velocidad, sonido, volumen, revelar, personaje });
}
export const marcarVelocidadElegida = () => escribirLS('prefs-velocidad-elegida', true);

export const favoritos = () => new Set(leerLS('favoritos', []));
export const guardarFavoritos = (s) => escribirLS('favoritos', [...s]);
export const artes = () => leerLS('arte', {});            // id de carta -> id de alternativa
export const guardarArtes = (a) => escribirLS('arte', a);
export const configsLibres = () => leerLS('libres', []);
export const guardarConfigsLibres = (l) => escribirLS('libres', l.slice(0, 20));

// Lectura en curso
export function guardarEnCurso(estado) { try { sessionStorage.setItem(P + 'en-curso', JSON.stringify(estado)); } catch { /* sin espacio: se ignora */ } }
export function leerEnCurso() { try { const v = sessionStorage.getItem(P + 'en-curso'); return v ? JSON.parse(v) : null; } catch { return null; } }
export function borrarEnCurso() { try { sessionStorage.removeItem(P + 'en-curso'); } catch { /* nada */ } }

// ---------- Servidor ----------
export class Servidor {
  constructor(base) { this.base = base; this.csrf = ''; this.usuario = null; this.disponible = false; }
  async pedir(url, opciones = {}, intentos = 2) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(url, { credentials: 'same-origin', signal: ctrl.signal, ...opciones });
      const j = await r.json().catch(() => ({ ok: false, error: 'Respuesta no válida del servidor.' }));
      if (!j.ok) { const e = new Error(j.error || 'Error del servidor'); e.status = r.status; throw e; }
      return j;
    } catch (e) {
      if (e.name === 'AbortError' && intentos > 1) return this.pedir(url, opciones, intentos - 1);
      if (e.name === 'AbortError') throw new Error('El servidor tarda demasiado. Revisa tu conexión.');
      if (e instanceof TypeError) throw new Error('Sin conexión con el servidor.');
      throw e;
    } finally { clearTimeout(t); }
  }
  get(accion, params = {}) {
    const q = new URLSearchParams({ accion, ...params });
    return this.pedir(`${this.base}api.php?${q}`);
  }
  post(accion, datos = {}) {
    return this.pedir(`${this.base}api.php`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': this.csrf }, body: JSON.stringify({ accion, ...datos }) }, 1);
  }
  async iniciar() {
    try {
      const j = await this.get('estado');
      this.usuario = j.usuario; this.csrf = j.csrf; this.hoy = j.hoy; this.personajes = j.personajes || []; this.disponible = true;
    } catch { this.disponible = false; this.usuario = null; this.personajes = []; }
    return this;
  }
}

// ---------- Fecha de Bonfyr ----------
export function hoyBonfyr(fecha = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
  } catch { return fecha.toISOString().slice(0, 10); }
}

// ---------- Diario: misma interfaz para servidor y navegador ----------
export class DiarioLocal {
  constructor() { this.tipo = 'local'; }
  _todo() { return leerLS('diario', { contador: 0, lecturas: [], dias: {} }); }
  _guardar(d) { if (!escribirLS('diario', d)) throw new Error('El navegador no deja guardar más (almacenamiento lleno).'); }
  async listar() { return this._todo().lecturas.slice().reverse().map(resumen); }
  async ver(id) { const l = this._todo().lecturas.find((x) => x.id === id); if (!l) throw new Error('Esa lectura no está en este navegador.'); return l; }
  async guardar(datos, personaje = '', personajeNombre = '', notas = '') {
    const d = this._todo();
    const l = { id: ++d.contador, creada: new Date().toISOString(), personaje, personajeNombre, favorita: false, notas, datos };
    d.lecturas.push(l); this._guardar(d); return resumen(l);
  }
  async cambiar(id, cambio) { const d = this._todo(); const l = d.lecturas.find((x) => x.id === id); if (!l) throw new Error('No encontrada'); Object.assign(l, cambio, { editada: new Date().toISOString() }); this._guardar(d); return resumen(l); }
  notas(id, notas) { return this.cambiar(id, { notas: String(notas).slice(0, 4000) }); }
  favorita(id, favorita) { return this.cambiar(id, { favorita: !!favorita }); }
  async borrar(id) { const d = this._todo(); d.lecturas = d.lecturas.filter((x) => x.id !== id); this._guardar(d); }
  async diaVer(personaje, hoy) { return this._todo().dias[`${personaje}|${hoy}`] || null; }
  async diaFijar(personaje, hoy, carta) {
    const d = this._todo(); const k = `${personaje}|${hoy}`;
    if (!d.dias[k]) d.dias[k] = { ...carta, fecha: hoy, personaje, creada: new Date().toISOString() };
    const claves = Object.keys(d.dias); if (claves.length > 120) for (const c of claves.slice(0, claves.length - 120)) delete d.dias[c];
    this._guardar(d); return d.dias[k];
  }
  exportar() { return { formato: 'bonfyr-tarot-diario', version: 1, exportado: new Date().toISOString(), ...this._todo() }; }
  importar(json) {
    if (!json || json.formato !== 'bonfyr-tarot-diario' || !Array.isArray(json.lecturas)) throw new Error('Ese archivo no es un diario del Tarot.');
    const d = this._todo(); let n = 0;
    for (const l of json.lecturas) {
      if (!l?.datos?.cartas?.length) continue;
      if (d.lecturas.some((x) => x.creada === l.creada && JSON.stringify(x.datos.cartas) === JSON.stringify(l.datos.cartas))) continue;
      d.lecturas.push({ ...l, id: ++d.contador }); n++;
    }
    d.lecturas.sort((a, b) => String(a.creada).localeCompare(String(b.creada)));
    this._guardar(d); return n;
  }
  todasParaSubir() { return this._todo().lecturas; }
  vaciarLecturas() { const d = this._todo(); d.lecturas = []; this._guardar(d); }
}

export class DiarioServidor {
  constructor(srv) { this.srv = srv; this.tipo = 'servidor'; }
  async listar() { return (await this.srv.get('diario')).lecturas; }
  async ver(id) { return (await this.srv.get('lectura', { id })).lectura; }
  async guardar(datos, personaje = '', _n = '', notas = '') { return (await this.srv.post('guardar', { lectura: datos, personaje, notas })).lectura; }
  async notas(id, notas) { return (await this.srv.post('notas', { id, notas })).lectura; }
  async favorita(id, favorita) { return (await this.srv.post('favorita', { id, favorita })).lectura; }
  async borrar(id) { await this.srv.post('borrar', { id }); }
  async diaVer(personaje) { return (await this.srv.get('dia', { personaje })).carta; }
  async diaFijar(personaje, _hoy, carta) { return (await this.srv.post('dia', { personaje, carta: carta.carta, invertida: carta.invertida, arte: carta.arte })).carta; }
  async importar(lecturas) { return (await this.srv.post('importar', { lecturas })).importadas; }
}

function resumen(l) {
  return {
    id: l.id, creada: l.creada, personaje: l.personaje, personajeNombre: l.personajeNombre || '',
    tirada: l.datos.tirada, tiradaNombre: l.datos.tiradaNombre, pregunta: l.datos.pregunta || '',
    favorita: !!l.favorita, notas: String(l.notas || '').slice(0, 160),
    cartas: l.datos.cartas.map((c) => ({ id: c.id, nombre: c.nombre, invertida: c.invertida, mini: c.mini, posicion: c.posicion })),
  };
}
