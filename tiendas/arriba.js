/*
 * Botón «Volver arriba» de las tiendas. Aparece al bajar por el catálogo y
 * sube al principio de la página. Se pone con:
 *   <script src="../arriba.js" defer></script>
 * Lleva su propio estilo; cada tienda puede cambiar los colores con
 * --arriba-fondo, --arriba-color y --arriba-borde.
 */
(() => {
'use strict';
if (document.querySelector('.volver-arriba')) return;

const css = document.createElement('style');
css.textContent = `.volver-arriba{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom));z-index:9300;width:48px;height:48px;display:grid;place-items:center;padding:0;border:1px solid var(--arriba-borde,rgba(217,181,106,.6));border-radius:50%;background:var(--arriba-fondo,rgba(18,12,8,.9));color:var(--arriba-color,#e6c38a);box-shadow:0 6px 18px rgba(0,0,0,.45);cursor:pointer;opacity:0;visibility:hidden;transform:translateY(10px);transition:opacity .2s,transform .2s,visibility .2s}
.volver-arriba.visible{opacity:1;visibility:visible;transform:none}
.volver-arriba:hover{transform:translateY(-2px)}
.volver-arriba:focus-visible{outline:3px solid var(--arriba-color,#e6c38a);outline-offset:3px}
.volver-arriba svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
body.modal-open .volver-arriba{opacity:0;visibility:hidden}
@media (max-width:819px){.volver-arriba{bottom:calc(var(--favor-tab-h,64px) + 16px + env(safe-area-inset-bottom));width:44px;height:44px}}
@media (prefers-reduced-motion:reduce){.volver-arriba{transition:none}}`;
document.head.appendChild(css);

const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'volver-arriba';
btn.title = 'Volver arriba';
btn.setAttribute('aria-label', 'Volver arriba');
btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
document.body.appendChild(btn);

let ticking = false;
function update() {
    ticking = false;
    btn.classList.toggle('visible', window.scrollY > Math.max(480, window.innerHeight * 0.8));
}
window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
}, { passive: true });
update();

btn.addEventListener('click', () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    // El teclado también vuelve arriba: al primer enlace de la página.
    const first = document.querySelector('.favor-skip, .favor-bar a, header a, main a');
    if (first instanceof HTMLElement) first.focus({ preventScroll: true });
});
})();
