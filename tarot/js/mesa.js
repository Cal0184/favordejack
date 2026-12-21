// Tarot de Per-Favore · la mesa (escena y animaciones).
//
// La mesa SOLO dibuja: el estado (qué carta, en qué orientación) lo decide el
// motor antes de animar. Todas las animaciones usan transform/opacity con la
// Web Animations API y se pueden saltar (finish) sin perder estado.

import { sonidos } from './sonido.js';

const DUR = { normal: 1, rapida: 0.45, reducida: 0 };
const esperarFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export function cargarImagen(src, ms = 15000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    const t = setTimeout(() => reject(new Error('tiempo')), ms);
    img.onload = () => {
      clearTimeout(t);
      (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(img));
    };
    img.onerror = () => { clearTimeout(t); reject(new Error('no-carga')); };
    img.src = src;
  });
}

export class Mesa {
  constructor(raiz, opciones) {
    this.raiz = raiz;
    this.op = opciones; // {rutaArte(id), nombre(id), palo(id), arcano(id), onElegir(i), onAbrir(pos), onRevelar(pos)}
    this.mesa = raiz.querySelector('#mesa');
    this.zona = raiz.querySelector('.tablero-zona');
    this.tablero = raiz.querySelector('#tablero');
    this.capa = raiz.querySelector('.capa-anim');
    this.mazo = raiz.querySelector('#mazo');
    this.cuentaMazo = raiz.querySelector('.mazo-cuenta');
    this.abanico = raiz.querySelector('#abanico');
    this.pista = this.abanico.querySelector('.pista');
    this.animaciones = new Set();
    this.saltando = false;
    this.velocidad = 'normal';
    this.fan = [];            // elementos del abanico en el orden del mazo restante
    this.foco = -1;
    this.posiciones = [];
    this.ranuras = [];
    this.ocupado = false;
    this._raf = 0;
    this._listeners = [];
    this._instalarAbanico();
    const ro = new ResizeObserver(() => this.reajustar());
    ro.observe(this.mesa); ro.observe(this.zona);
    this._ro = ro;
    this._on(document, 'visibilitychange', () => {
      for (const a of this.animaciones) { if (document.hidden) a.pause(); else a.play(); }
    });
  }

  _on(el, ev, fn, op) { el.addEventListener(ev, fn, op); this._listeners.push([el, ev, fn, op]); }
  destruir() {
    for (const [el, ev, fn, op] of this._listeners) el.removeEventListener(ev, fn, op);
    this._ro.disconnect(); cancelAnimationFrame(this._raf); this.saltar();
  }

  setVelocidad(v) {
    this.velocidad = v in DUR ? v : 'normal';
    this.raiz.style.setProperty('--vel', String(DUR[this.velocidad] || 0.01));
    this.raiz.classList.toggle('sin-movimiento', this.velocidad === 'reducida');
  }
  get f() { return this.saltando ? 0 : DUR[this.velocidad]; }
  get reducida() { return this.velocidad === 'reducida'; }

  esperar(ms) { const d = ms * this.f; return d <= 0 ? Promise.resolve() : new Promise((r) => { const t = setTimeout(r, d); this._esperas = (this._esperas || new Set()).add({ t, r }); }); }

  animar(el, frames, opciones) {
    const dur = (opciones.duration || 300) * this.f;
    if (dur <= 0) return Promise.resolve();
    const a = el.animate(frames, { ...opciones, duration: dur, delay: (opciones.delay || 0) * this.f });
    this.animaciones.add(a);
    if (document.hidden) a.pause();
    return a.finished.catch(() => {}).finally(() => this.animaciones.delete(a));
  }

  /** Termina todas las animaciones en curso (el estado ya está fijado). */
  saltar() {
    this.saltando = true;
    for (const a of [...this.animaciones]) { try { a.finish(); } catch { a.cancel(); } }
    for (const e of this._esperas || []) { clearTimeout(e.t); e.r(); }
    this._esperas = new Set();
    setTimeout(() => { this.saltando = false; }, 0);
  }

  // ---------- Medidas ----------
  medir() {
    const ancho = this.mesa.clientWidth;
    const fw = Math.round(Math.max(58, Math.min(96, ancho * 0.16)));
    this.raiz.style.setProperty('--fw', fw + 'px');
    this.fw = fw;
  }

  dibujarTablero(posiciones) {
    this.posiciones = posiciones;
    this.pies = [];
    this.tablero.innerHTML = '';
    this.ranuras = posiciones.map((p, i) => {
      const r = document.createElement('div');
      r.className = 'ranura' + (p.cruzada ? ' cruzada' : '');
      r.dataset.pos = i;
      r.innerHTML = `<div class="ranura-giro"><div class="ranura-marco"><span>${esc(p.nombre || `Carta ${i + 1}`)}</span></div></div>`
        + `<span class="ranura-num" aria-hidden="true">${i + 1}</span><div class="ranura-pie" aria-hidden="true"></div>`;
      this.tablero.appendChild(r);
      return r;
    });
    this.reajustar();
  }

  reajustar() {
    this.medir();
    const ps = this.posiciones;
    if (!ps.length) return;
    const xs = ps.map((p) => p.x ?? 0); const ys = ps.map((p) => p.y ?? 0);
    const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys);
    const W = Math.max(200, this.zona.clientWidth - 16);
    const H = Math.max(160, this.zona.clientHeight - 16);
    // El pie (nombre, orientación y puesto bajo cada carta) solo cabe si ninguna carta
    // tiene otra justo debajo ni hay cartas en cruz. Si no, se usa la leyenda numerada.
    const cabenPies = !ps.some((p) => p.cruzada) && !ps.some((a, i) => ps.some((b, j) => i !== j
      && Math.abs((a.x ?? 0) - (b.x ?? 0)) < 1.15 && (b.y ?? 0) > (a.y ?? 0) && (b.y ?? 0) - (a.y ?? 0) < 1.6));
    const etiqueta = cabenPies ? 0.42 : 0.12;
    const porAncho = W / ((maxX - minX) * 1.2 + 1.25);
    const porAlto = H / ((maxY - minY) * (1.5 + etiqueta) + 1.5 + etiqueta + 0.15);
    const tope = W < 560 ? 118 : 160;
    const cw = Math.max(24, Math.min(tope, porAncho, porAlto));
    this.cw = cw;
    this.tablero.style.setProperty('--cw', cw.toFixed(1) + 'px');
    this.tablero.classList.toggle('compacto', cw < 66);
    this.tablero.classList.toggle('diminuto', cw < 40);
    this.tablero.classList.toggle('sin-pies', !cabenPies);
    this._leyenda();
    const ux = cw * 1.2; const uy = cw * (1.5 + etiqueta);
    const ancho = (maxX - minX) * ux + cw; const alto = (maxY - minY) * uy + cw * 1.5 + cw * etiqueta;
    this.tablero.style.width = ancho + 'px'; this.tablero.style.height = alto + 'px';
    this.ranuras.forEach((r, i) => {
      const p = ps[i];
      r.style.left = ((p.x - minX) * ux) + 'px';
      r.style.top = ((p.y - minY) * uy) + 'px';
    });
    this.actualizarAbanico();
  }

  marcarSiguiente(i) { this.ranuras.forEach((r, k) => r.classList.toggle('siguiente', k === i)); }

  // ---------- Mazo ----------
  actualizarMazo(n, total) {
    this.mazo.classList.toggle('delgado', n < total * 0.4);
    this.mazo.classList.toggle('vacio', n === 0);
    this.cuentaMazo.textContent = `${n} ${n === 1 ? 'carta' : 'cartas'}`;
    this.mazo.setAttribute('aria-label', `Mazo: ${n} cartas boca abajo`);
  }

  async entrada() {
    this.mesa.classList.add('encendida');
    if (this.reducida) return;
    this.mazo.classList.remove('entra'); void this.mazo.offsetWidth; this.mazo.classList.add('entra');
    setTimeout(() => sonidos.asentar(), 380 * this.f);
  }

  rectMazo() { return this.mazo.getBoundingClientRect(); }

  _naipe(x, y) {
    const n = document.createElement('div');
    n.className = 'naipe';
    n.style.left = x + 'px'; n.style.top = y + 'px';
    this.capa.appendChild(n);
    return n;
  }

  /** Barajado visual: paquetes, cascada intercalada y cuadrar bordes. */
  async barajar() {
    if (this.reducida || this.f === 0) { sonidos.barajar(); return; }
    const capa = this.capa.getBoundingClientRect();
    const m = this.rectMazo();
    const fw = this.fw;
    // Se baraja en el centro de la mesa, a la vista.
    const cx = capa.width / 2 - fw / 2; const cy = Math.max(20, capa.height * 0.42 - fw * 0.75);
    const dx0 = m.left - capa.left - cx; const dy0 = m.top - capa.top - cy;
    const N = 12;
    const naipes = Array.from({ length: N }, (_, i) => { const n = this._naipe(cx, cy - i * 0.6); n.style.zIndex = i; return n; });
    this.mazo.style.visibility = 'hidden';
    // 1. El mazo sube del rincón al centro
    await Promise.all(naipes.map((n) => this.animar(n, [{ transform: `translate(${dx0}px,${dy0}px)` }, { transform: 'translate(0,0)' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' })));
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      sonidos.cortar();
      // 2. Separar en dos paquetes con profundidad
      const sep = fw * 0.78;
      await Promise.all(naipes.map((n, i) => {
        const lado = i % 2 ? 1 : -1;
        return this.animar(n, [{ transform: 'translate(0,0)' }, { transform: `translate(${lado * sep}px, ${-6 - (i >> 1) * 1.2}px) rotate(${lado * 7}deg)` }], { duration: 360, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      }));
      sonidos.barajar();
      // 3. Cascada intercalada hacia el centro (alternando paquetes)
      const orden = naipes.map((n, i) => ({ n, i })).sort((a, b) => (a.i >> 1) - (b.i >> 1) || (a.i % 2) - (b.i % 2));
      await Promise.all(orden.map(({ n, i }, k) => {
        const lado = i % 2 ? 1 : -1;
        n.style.zIndex = 20 + k;
        return this.animar(n, [
          { transform: `translate(${lado * sep}px, ${-6 - (i >> 1) * 1.2}px) rotate(${lado * 7}deg)` },
          { transform: `translate(${lado * sep * 0.35}px, ${-fw * 0.22}px) rotate(${lado * 3}deg)`, offset: 0.55 },
          { transform: `translate(${(k % 3 - 1) * 2}px, ${-k * 0.6}px) rotate(${(k % 2 ? 1.5 : -1.5)}deg)` },
        ], { duration: 300, delay: k * 42, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
      }));
      // 4. Cuadrar los bordes
      await Promise.all(naipes.map((n, i) => this.animar(n, [{ transform: `translate(${(i % 3 - 1) * 2}px, ${-i * 0.6}px) rotate(${(i % 2 ? 1.5 : -1.5)}deg)` }, { transform: `translate(0, ${-i * 0.6}px)` }], { duration: 160, easing: 'ease-out', fill: 'forwards' })));
    }
    // 5. Vuelve al rincón
    await Promise.all(naipes.map((n) => this.animar(n, [{ transform: 'translate(0,0)' }, { transform: `translate(${dx0}px,${dy0}px)` }], { duration: 380, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' })));
    sonidos.asentar();
    naipes.forEach((n) => n.remove());
    this.mazo.style.visibility = '';
  }

  /** Corte visual: la parte de arriba sube, se aparta y vuelve debajo. */
  async animarCorte(fraccion) {
    sonidos.cortar();
    if (this.reducida || this.f === 0) return;
    const capa = this.capa.getBoundingClientRect(); const m = this.rectMazo();
    const x = m.left - capa.left; const y = m.top - capa.top;
    const arriba = this._naipe(x, y); const abajo = this._naipe(x, y);
    arriba.style.zIndex = 2; abajo.style.zIndex = 1;
    const alto = this.fw * 1.1;
    this.mazo.style.visibility = 'hidden';
    await this.animar(arriba, [{ transform: 'none' }, { transform: `translate(${this.fw * 1.1}px, ${-alto * (0.3 + fraccion * 0.3)}px) rotate(8deg)` }], { duration: 320, easing: 'ease-out', fill: 'forwards' });
    arriba.style.zIndex = 0;
    await this.animar(arriba, [{ transform: `translate(${this.fw * 1.1}px, ${-alto * (0.3 + fraccion * 0.3)}px) rotate(8deg)` }, { transform: 'translate(0,2px)' }], { duration: 320, easing: 'ease-in-out', fill: 'forwards' });
    arriba.remove(); abajo.remove();
    this.mazo.style.visibility = '';
  }

  // ---------- Abanico ----------
  _instalarAbanico() {
    const ab = this.abanico;
    let x0 = 0; let s0 = 0; let mov = 0; let arrastre = false; let ultimo = 0; let vel = 0; let t0 = 0; let tipo = '';
    this._on(ab, 'pointerdown', (e) => {
      tipo = e.pointerType; x0 = e.clientX; s0 = ab.scrollLeft; mov = 0; arrastre = false; ultimo = e.clientX; t0 = performance.now(); vel = 0;
      cancelAnimationFrame(this._inercia);
    });
    this._on(ab, 'pointermove', (e) => {
      if (tipo !== 'mouse' || !(e.buttons & 1)) return;
      const dx = e.clientX - x0; mov = Math.max(mov, Math.abs(dx));
      if (mov > 6) { if (!arrastre) ab.setPointerCapture?.(e.pointerId); arrastre = true; ab.classList.add('arrastrando'); ab.scrollLeft = s0 - dx; }
      const t = performance.now(); vel = (e.clientX - ultimo) / Math.max(1, t - t0); ultimo = e.clientX; t0 = t;
    });
    const fin = (e) => {
      if (tipo === 'mouse' && arrastre) {
        ab.classList.remove('arrastrando');
        let v = -vel * 16;
        const paso = () => { if (Math.abs(v) < 0.4) return; ab.scrollLeft += v; v *= 0.93; this._inercia = requestAnimationFrame(paso); };
        paso();
        this._sinClick = true; setTimeout(() => { this._sinClick = false; }, 0);
      }
      if (e.pointerType !== 'mouse' && Math.abs(ab.scrollLeft - s0) > 6) { this._sinClick = true; setTimeout(() => { this._sinClick = false; }, 60); }
    };
    this._on(ab, 'pointerup', fin);
    this._on(ab, 'pointercancel', () => ab.classList.remove('arrastrando'));
    this._on(ab, 'wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && ab.scrollWidth > ab.clientWidth) { ab.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    this._on(ab, 'scroll', () => this.actualizarAbanico(), { passive: true });
    this._on(ab, 'click', (e) => {
      // La carta elegida es la que está bajo el dedo o el puntero (o la enfocada con teclado).
      const bajo = e.detail > 0 ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
      const b = bajo?.closest?.('.naipe-fan'); if (!b || this._sinClick || this.ocupado) return;
      this.op.onElegir(this.fan.indexOf(b));
    });
    this._on(ab, 'pointerover', (e) => { const b = e.target.closest('.naipe-fan'); if (b && e.pointerType === 'mouse') this.enfocar(this.fan.indexOf(b), false); });
    this._on(ab, 'pointerleave', (e) => { if (e.pointerType === 'mouse' && document.activeElement?.closest('.abanico') !== ab) this.enfocar(-1, false); });
    this._on(ab, 'keydown', (e) => {
      if (!this.fan.length) return;
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (k) { e.preventDefault(); this.enfocar(Math.max(0, Math.min(this.fan.length - 1, (this.foco < 0 ? 0 : this.foco + k))), true); }
      else if (e.key === 'Home') { e.preventDefault(); this.enfocar(0, true); }
      else if (e.key === 'End') { e.preventDefault(); this.enfocar(this.fan.length - 1, true); }
      else if ((e.key === 'Enter' || e.key === ' ') && this.foco >= 0 && !this.ocupado) { e.preventDefault(); this.op.onElegir(this.foco); }
    });
    this._on(ab, 'focusin', (e) => { const b = e.target.closest('.naipe-fan'); if (b) { const i = this.fan.indexOf(b); if (i !== this.foco) this.enfocar(i, true); } });
  }

  enfocar(i, mover) {
    this.foco = i;
    this.fan.forEach((b, k) => { b.classList.toggle('foco', k === i); b.tabIndex = k === (i < 0 ? 0 : i) ? 0 : -1; });
    if (i >= 0 && mover) {
      const b = this.fan[i];
      if (document.activeElement !== b) b.focus({ preventScroll: true });
      const x = this._baseX(i) + this.fw / 2 - this.abanico.clientWidth / 2;
      this.abanico.scrollTo({ left: x, behavior: this.reducida ? 'auto' : 'smooth' });
    }
    this.actualizarAbanico();
  }

  _geometria() {
    const n = this.fan.length; const vw = this.abanico.clientWidth; const fw = this.fw;
    const margen = 16;
    let paso = n > 1 ? (vw - margen * 2 - fw) / (n - 1) : 0;
    const min = Math.max(14, fw * (vw < 600 ? 0.3 : 0.27));
    const max = fw * 0.62;
    let pad = margen;
    if (paso >= min) { paso = Math.min(paso, max); pad = (vw - ((n - 1) * paso + fw)) / 2; } else { paso = min; pad = margen; } // los extremos quedan en el borde: no se arrastra al vacío
    return { paso, pad, vw };
  }
  _baseX(i) { const g = this._geometria(); return g.pad + i * g.paso; }

  actualizarAbanico() {
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => {
      const n = this.fan.length; if (!n) return;
      const { paso, pad, vw } = this._geometria();
      this.pista.style.width = Math.max(vw, pad * 2 + (n - 1) * paso + this.fw) + 'px';
      const sl = this.abanico.scrollLeft; const fw = this.fw; const f = this.foco;
      const curva = Math.min(1, vw / 900);
      this._fanRot = [];
      for (let i = 0; i < n; i++) {
        const b = this.fan[i];
        const x = pad + i * paso;
        const c = x + fw / 2 - sl;
        if (c < -fw * 2 || c > vw + fw * 2) { b.style.visibility = 'hidden'; continue; }
        b.style.visibility = '';
        const d = Math.max(-1.25, Math.min(1.25, (c - vw / 2) / (vw / 2)));
        let rot = d * 20 * curva; let y = d * d * fw * 0.45; let ex = 0; let esc = 1;
        if (f >= 0) {
          if (i === f) { y -= fw * 0.3; esc = 1.07; rot *= 0.5; } else {
            const dist = Math.abs(i - f);
            ex = Math.sign(i - f) * Math.min(paso * 1.4, fw * 0.32) * Math.exp(-(dist - 1) / 2.2);
          }
        }
        b.style.left = x + 'px';
        b.style.zIndex = i;
        b.style.transform = `translate(${ex}px, ${y}px) rotate(${rot}deg) scale(${esc})`;
        this._fanRot[i] = rot;
      }
    });
  }

  /** Despliega el abanico desde el mazo, una carta tras otra. */
  async mostrarAbanico(n, total) {
    this.abanico.hidden = false;
    this.mesa.classList.add('eligiendo');
    this.pista.innerHTML = '';
    this.fan = Array.from({ length: n }, (_, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'naipe-fan'; b.tabIndex = i === 0 ? 0 : -1;
      b.setAttribute('aria-label', `Carta boca abajo, lugar ${i + 1} de ${n}`);
      this.pista.appendChild(b);
      return b;
    });
    this.foco = -1;
    this.abanico.setAttribute('aria-label', `Abanico de ${n} cartas boca abajo de un mazo de ${total}. Usa las flechas para recorrerlo y Intro para elegir.`);
    await esperarFrame();
    const g = this._geometria();
    this.pista.style.width = Math.max(g.vw, g.pad * 2 + (n - 1) * g.paso + this.fw) + 'px';
    this.abanico.scrollLeft = Math.max(0, (g.pad * 2 + (n - 1) * g.paso + this.fw - g.vw) / 2);
    this.actualizarAbanico();
    await esperarFrame(); await esperarFrame();
    if (this.f === 0) return;
    sonidos.deslizar();
    const centro = this.abanico.scrollLeft + g.vw / 2 - this.fw / 2;
    const visibles = this.fan.map((b, i) => [b, i]).filter(([b]) => b.style.visibility !== 'hidden');
    await Promise.all(visibles.map(([b, i], k) => {
      const dx = centro - (g.pad + i * g.paso);
      const destino = b.style.transform;
      return this.animar(b, [{ transform: `translate(${dx}px, 30px) rotate(0deg)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: destino, opacity: 1 }], { duration: 520, delay: Math.min(k * 9, 520), easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
    }));
  }

  ocultarAbanico() { this.mesa.classList.remove('eligiendo'); this.abanico.hidden = true; this.pista.innerHTML = ''; this.fan = []; this.foco = -1; }

  /** Abanico del índice dado → ranura `pos`. */
  async volarAlTablero(i, pos) {
    const b = this.fan[i]; const r = this.ranuras[pos];
    if (!b || !r) return;
    // Bloqueo breve contra el doble toque; el vuelo sigue aunque se elija la siguiente.
    this.ocupado = true;
    setTimeout(() => { this.ocupado = false; }, 260);
    const desde = b.getBoundingClientRect();
    const rot = this._fanRot?.[i] || 0;
    const teniaFoco = document.activeElement === b;
    // La carta sale del abanico; el hueco se cierra.
    this.fan.splice(i, 1); b.remove();
    if (teniaFoco) this.abanico.focus({ preventScroll: true });
    this.foco = -1;
    this.abanico.classList.add('recolocando');
    this.fan.forEach((x, k) => x.setAttribute('aria-label', `Carta boca abajo, lugar ${k + 1} de ${this.fan.length}`));
    this.actualizarAbanico();
    setTimeout(() => this.abanico.classList.remove('recolocando'), 360 * Math.max(this.f, 0.01));
    const el = this.crearCarta(pos, null, false);
    await this._vuelo(el, r, desde, rot, true);
  }

  /** Ranura `pos` → abanico (deshacer), en el lugar `i`. */
  async volarAlAbanico(pos, i) {
    const r = this.ranuras[pos];
    const carta = r.querySelector('.carta');
    const desde = carta ? carta.getBoundingClientRect() : r.getBoundingClientRect();
    carta?.remove();
    this._pie(pos, null);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'naipe-fan'; b.tabIndex = -1;
    this.fan.splice(i, 0, b); this.pista.insertBefore(b, this.fan[i + 1] || null); // mismo orden en el DOM que en el mazo
    this.fan.forEach((x, k) => x.setAttribute('aria-label', `Carta boca abajo, lugar ${k + 1} de ${this.fan.length}`));
    this.abanico.classList.add('recolocando');
    this.actualizarAbanico();
    await esperarFrame(); await esperarFrame();
    if (this.f > 0) {
      const hasta = b.getBoundingClientRect();
      const dx = desde.left - hasta.left; const dy = desde.top - hasta.top;
      await this.animar(b, [{ transform: `translate(${dx}px, ${dy}px) scale(${desde.width / hasta.width})` }, { transform: b.style.transform }], { duration: 480, easing: 'cubic-bezier(.3,.7,.3,1)' });
    }
    this.abanico.classList.remove('recolocando');
  }

  /** Mazo → ranura (elección automática o aclaratoria). */
  async volarDesdeMazo(pos, extra = {}) {
    const r = this.ranuras[pos];
    const el = this.crearCarta(pos, null, false, extra);
    await this._vuelo(el, r, this.rectMazo(), 0, true);
  }

  async _vuelo(el, ranura, desde, rotDesde, asentar) {
    sonidos.deslizar();
    const giro = ranura.querySelector('.ranura-giro');
    const cruz = ranura.classList.contains('cruzada') ? 90 : 0;
    if (this.f === 0) { if (asentar) sonidos.colocar(); return; }
    const hasta = ranura.getBoundingClientRect();
    // Las medidas del destino son de la ranura sin girar; el giro se anima.
    const w = parseFloat(getComputedStyle(this.tablero).getPropertyValue('--cw')) || hasta.width;
    const h = w * 1.5;
    const cx = hasta.left + hasta.width / 2; const cy = hasta.top + hasta.height / 2;
    const ox = desde.left + desde.width / 2 - cx; const oy = desde.top + desde.height / 2 - cy;
    const s0 = desde.width / w;
    const mx = ox * 0.45; const my = Math.min(oy, 0) * 0.5 - h * 0.35;
    el.style.visibility = 'hidden';
    const fly = document.createElement('div');
    fly.className = 'vuelo';
    fly.style.cssText = `left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px;--cw:${w}px`;
    fly.innerHTML = '<div class="carta"><div class="carta-giro"><div class="cara dorso"></div></div></div>';
    document.body.appendChild(fly);
    await this.animar(fly, [
      { transform: `translate(${ox}px, ${oy}px) rotate(${rotDesde}deg) scale(${s0})` },
      { transform: `translate(${mx}px, ${my}px) rotate(${(rotDesde + cruz) / 2 - 4}deg) scale(${Math.max(1.1, s0)})`, offset: 0.55 },
      { transform: `translate(0, 0) rotate(${cruz}deg) scale(1)` },
    ], { duration: 640, easing: 'cubic-bezier(.35,.1,.25,1)' });
    fly.remove();
    el.style.visibility = '';
    if (asentar) {
      sonidos.colocar();
      await this.animar(giro, [{ transform: `${cruz ? 'rotate(90deg) ' : ''}scale(1.05)` }, { transform: `${cruz ? 'rotate(90deg) ' : ''}scale(.985)`, offset: 0.6 }, { transform: `${cruz ? 'rotate(90deg) ' : ''}scale(1)` }], { duration: 220, easing: 'ease-out' });
    }
  }

  // ---------- Cartas en el tablero ----------
  crearCarta(pos, datos, revelada, extra = {}) {
    const r = this.ranuras[pos];
    const giro = r.querySelector('.ranura-giro');
    let el = giro.querySelector(extra.aclaratoria ? '.carta.aclara' : '.carta:not(.aclara)');
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'carta' + (extra.aclaratoria ? ' aclara' : '');
      el.innerHTML = '<span class="carta-giro"><span class="cara dorso"></span><span class="cara frente"></span></span>';
      if (extra.aclaratoria) el.style.cssText = 'transform: translate(28%, 22%) rotate(6deg) scale(.82); z-index: 3';
      giro.appendChild(el);
      el.addEventListener('click', () => this.op.onAbrir(pos, !!extra.aclaratoria));
    }
    el.setAttribute('aria-label', `Posición ${pos + 1}, ${this.posiciones[pos]?.nombre || ''}: carta boca abajo`);
    if (datos && revelada) this._ponerCara(el, datos, true);
    return el;
  }

  _ponerCara(el, datos, revelada, img) {
    const frente = el.querySelector('.frente');
    frente.innerHTML = '';
    if (img) { const i = img.cloneNode(); i.alt = ''; i.draggable = false; frente.appendChild(i); } else if (datos.error) {
      frente.innerHTML = `<span class="frente-error">${esc(datos.nombre)}<br><small>(ilustración no disponible)</small></span>`;
    } else {
      const i = document.createElement('img'); i.alt = ''; i.decoding = 'async'; i.src = datos.arte; i.draggable = false;
      i.onerror = () => { frente.innerHTML = `<span class="frente-error">${esc(datos.nombre)}<br><small>(ilustración no disponible)</small></span>`; };
      frente.appendChild(i);
    }
    el.classList.toggle('invertida', !!datos.invertida);
    el.classList.toggle('revelada', !!revelada);
    el.dataset.palo = datos.palo || 'mayor';
    if (revelada) this._etiqueta(el, datos);
  }

  /** Nombre accesible de una carta ya revelada (boca abajo nunca se dice cuál es). */
  _etiqueta(el, datos) {
    const donde = datos.extra?.aclaratoria ? `Aclaratoria de ${datos.posicion}` : datos.posicion;
    el.setAttribute('aria-label', `${donde}: ${datos.nombre}, ${datos.invertida ? 'invertida' : 'al derecho'}. Abrir detalle.`);
  }

  _leyenda() {
    const ley = this.raiz.querySelector('#leyenda'); if (!ley) return;
    const items = (this.pies || []).map((d, i) => d && `<span><b>${i + 1}</b> ${esc(d.nombre)}${d.invertida ? ' <i title="invertida">↺</i>' : ''}</span>`).filter(Boolean);
    const ver = (this.tablero.classList.contains('compacto') || this.tablero.classList.contains('sin-pies')) && items.length > 0;
    ley.hidden = !ver;
    if (ver) ley.innerHTML = items.join('') + '<small>↺ = invertida</small>';
  }

  _pie(pos, datos) {
    this.pies = this.pies || [];
    this.pies[pos] = datos ? { nombre: datos.nombre, invertida: datos.invertida } : null;
    this._leyenda();
    const pie = this.ranuras[pos]?.querySelector('.ranura-pie'); if (!pie) return;
    if (!datos) { pie.innerHTML = ''; return; }
    pie.innerHTML = `<b>${esc(datos.nombre)}</b><span class="orient">${datos.invertida ? 'Invertida' : 'Al derecho'}</span>${datos.cruzada ? ' · en cruz' : ''}<span class="pos"><br>${esc(datos.posicion)}</span>`;
  }

  /** Coloca una carta ya revelada sin animación (restaurar o diario). */
  colocar(pos, datos, revelada) {
    const el = this.crearCarta(pos, null, false, datos.extra || {});
    if (revelada) { this._ponerCara(el, datos, true); if (!datos.extra?.aclaratoria) this._pie(pos, datos); }
  }

  /** Giro 3D con la imagen ya decodificada. */
  async revelar(pos, datos, extra = {}) {
    const r = this.ranuras[pos];
    const el = r.querySelector(extra.aclaratoria ? '.carta.aclara' : '.carta:not(.aclara)') || this.crearCarta(pos, null, false, extra);
    if (el.classList.contains('revelada')) return;
    el.classList.add('cargando');
    let img = null;
    try { img = await cargarImagen(datos.arte); } catch { datos = { ...datos, error: true }; }
    el.classList.remove('cargando');
    this._ponerCara(el, datos, false, img);
    const giro = el.querySelector('.carta-giro');
    sonidos.girar();
    if (this.reducida || this.f === 0) {
      el.classList.add('revelada');
      if (this.reducida && !this.saltando) await this._animarFijo(giro, [{ opacity: 0.2 }, { opacity: 1 }], 220);
    } else {
      el.classList.add('destello');
      await this.animar(giro, [
        { transform: 'rotateY(0deg) translateZ(0) scale(1)' },
        { transform: 'rotateY(95deg) translateZ(24px) scale(1.08)', offset: 0.5 },
        { transform: 'rotateY(180deg) translateZ(0) scale(1)' },
      ], { duration: 760, easing: 'cubic-bezier(.45,.05,.3,1)' });
      el.classList.add('revelada');
      setTimeout(() => el.classList.remove('destello'), 950 * this.f);
      this._efecto(el.closest('.ranura-giro'), datos);
    }
    el.classList.add('revelada');
    this._etiqueta(el, datos);
    if (!extra.aclaratoria) this._pie(pos, datos);
    if (datos.arcano === 'mayor') sonidos.mayor();
    el.focus({ preventScroll: true });
  }

  _animarFijo(el, frames, ms) { const a = el.animate(frames, { duration: ms }); return a.finished.catch(() => {}); }

  _efecto(cont, datos) {
    if (this.reducida) return;
    const tipo = datos.arcano === 'mayor' ? 'mayor' : (datos.palo || '').toLowerCase();
    const e = document.createElement('span');
    e.className = 'efecto efecto-' + tipo;
    if (tipo === 'bastos') for (let i = 0; i < 6; i++) { const s = document.createElement('i'); s.style.left = (10 + i * 15) + '%'; s.style.setProperty('--dx', ((i % 2 ? 1 : -1) * (6 + i * 2)) + 'px'); s.style.animationDelay = (i * 60) + 'ms'; e.appendChild(s); }
    if (tipo === 'mayor') {
      const pts = [[-8, 10], [104, 18], [-10, 70], [106, 82], [46, -8], [50, 104]];
      pts.forEach(([x, y], i) => { const s = document.createElement('i'); s.style.left = x + '%'; s.style.top = y + '%'; s.style.animationDelay = (i * 110) + 'ms'; e.appendChild(s); });
    }
    cont.appendChild(e);
    setTimeout(() => e.remove(), 2400 * Math.max(this.f, 0.1));
  }

  async revelarTodas(lista) {
    // lista: [{pos, datos, extra}] en orden; escalonadas, se pueden saltar.
    const tareas = [];
    for (const [k, t] of lista.entries()) {
      tareas.push(this.revelar(t.pos, t.datos, t.extra));
      if (k < lista.length - 1) await this.esperar(180);
    }
    await Promise.all(tareas);
  }

  /** Reúne las cartas en el mazo y limpia el tablero. */
  async recoger() {
    const cartas = [...this.tablero.querySelectorAll('.carta')];
    sonidos.recoger();
    if (this.f > 0 && cartas.length) {
      const m = this.rectMazo();
      await Promise.all(cartas.map((c, k) => {
        const r = c.getBoundingClientRect();
        return this.animar(c, [{ transform: c.style.transform || 'none', opacity: 1 }, { transform: `translate(${m.left - r.left}px, ${m.top - r.top}px) scale(${m.width / r.width}) rotate(-3deg)`, opacity: 0.2 }], { duration: 480, delay: k * 50, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      }));
    }
    this.tablero.querySelectorAll('.carta').forEach((c) => c.remove());
    this.ranuras.forEach((_, i) => this._pie(i, null));
  }

  rectCarta(pos, aclara = false) {
    const c = this.ranuras[pos]?.querySelector(aclara ? '.carta.aclara' : '.carta:not(.aclara)');
    return c ? c.getBoundingClientRect() : null;
  }

  /** Vuelo de ampliación desde la ranura hasta un rectángulo (detalle) y vuelta. */
  async zoom(desde, hasta, src, invertida, cruz, volver = false) {
    if (!desde || !hasta || this.f === 0) return;
    const fly = document.createElement('div');
    fly.className = 'vuelo';
    fly.style.cssText = `left:${hasta.left}px;top:${hasta.top}px;width:${hasta.width}px;height:${hasta.height}px;border-radius:12px;overflow:hidden;background:#2a2018;box-shadow:0 20px 60px rgba(0,0,0,.6)`;
    fly.innerHTML = `<img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:contain;${invertida ? 'transform:rotate(180deg)' : ''}">`;
    document.body.appendChild(fly);
    const s = desde.width / hasta.width;
    const dx = desde.left + desde.width / 2 - (hasta.left + hasta.width / 2); const dy = desde.top + desde.height / 2 - (hasta.top + hasta.height / 2);
    const a = { transform: `translate(${dx}px, ${dy}px) scale(${cruz ? desde.height / hasta.width : s}) rotate(${cruz ? 90 : 0}deg)` }; const b = { transform: 'none' };
    await this.animar(fly, volver ? [b, a] : [a, b], { duration: 380, easing: 'cubic-bezier(.3,.7,.2,1)' });
    fly.remove();
  }
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
