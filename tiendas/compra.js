/*
 * Botón «Comprar» de las tiendas temáticas. Cada tienda pone en su ficha
 * FavorCompra.html(producto) y este archivo se encarga del resto: elegir
 * personaje, cantidad y descuento, cobrar en la Banca (tiendas/comprar.php) y
 * avisar de que el objeto ya está en el Inventario.
 * Los datos vienen en <script id="favorCompra" type="application/json">.
 */
(() => {
'use strict';
let cfg = {};
try { cfg = JSON.parse(document.getElementById('favorCompra')?.textContent || '{}') || {}; } catch (_) { cfg = {}; }
let buyers = Array.isArray(cfg.buyers) ? cfg.buyers : [];
const products = new Map();
const KEY = 'favor:comprador';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function coins(copper) {
  const po = Math.floor(copper / 100), pl = Math.floor(copper % 100 / 10), pc = copper % 10, parts = [];
  if (po) parts.push(`${po.toLocaleString('es-CL')} po`); if (pl) parts.push(`${pl} pl`); if (pc) parts.push(`${pc} pc`);
  return parts.join(' ') || '0 po';
}
// Igual que favor_price_copper() en includes/tiendas.php.
function priceCopper(price) {
  const m = String(price ?? '').match(/(\d+(?:[.,]\d+)?)\s*(?:de\s+)?(oro|po|gp|g|plata|pl|sp|cobre|pc|cp)?/i);
  if (!m) return null;
  const n = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  const u = (m[2] || '').toLowerCase();
  const c = Math.round(n * (['plata', 'pl', 'sp'].includes(u) ? 10 : ['cobre', 'pc', 'cp'].includes(u) ? 1 : 100));
  return c > 0 ? c : null;
}
/** Precio en cobre: el del producto si lo trae («copper», p. ej. Armas y Armaduras) o el leído del texto. */
function unitCopper(p) {
  return Number.isInteger(p.copper) && p.copper > 0 ? p.copper : priceCopper(p.price);
}
function chosen() {
  let id = '';
  try { id = localStorage.getItem(KEY) || localStorage.getItem('lpp:buyer') || ''; } catch (_) {}
  return buyers.some(b => b.id === id) ? id : (buyers.length === 1 ? buyers[0].id : '');
}
function remember(id) {
  try { localStorage.setItem(KEY, id); localStorage.setItem('lpp:buyer', id); } catch (_) {}
  // Avisa a la tienda (p. ej. «Solo lo que puedo pagar» de la Dama de las Llamas).
  document.dispatchEvent(new CustomEvent('favor:comprador', { detail: { id } }));
}

/** Solo admin: cambiar o quitar la foto del producto (tiendas/imagen.php). Las armas usan la de Armas y Armaduras. */
function photoHtml(p) {
  if (!cfg.photoUrl || !p || !p.id || p.armeria) return '';
  return `<div class="fphoto" data-fphoto="${esc(p.id)}">
  <span class="fphoto-title">Foto del producto <small>(solo la cambias tú)</small></span>
  <div class="fphoto-row">
   <label class="fphoto-pick"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-fphoto-file hidden><span>${p.photo ? 'Cambiar foto' : 'Subir foto'}</span></label>
   ${p.photo ? '<button type="button" class="fphoto-del" data-fphoto-del>Quitar foto</button>' : ''}
  </div>
  <p class="fphoto-msg" aria-live="polite"></p>
 </div>`;
}

async function sendPhoto(box, file) {
  const p = products.get(box.dataset.fphoto); if (!p) return;
  const msg = box.querySelector('.fphoto-msg');
  const fd = new FormData();
  fd.append('shop', cfg.shop); fd.append('id', p.id);
  if (file) fd.append('foto', file); else fd.append('quitar', '1');
  msg.textContent = file ? 'Subiendo…' : 'Quitando…';
  box.querySelectorAll('input,button').forEach(el => { el.disabled = true; });
  let j = null;
  try {
    const r = await fetch(cfg.photoUrl, { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': cfg.csrf || '' }, body: fd });
    j = await r.json();
  } catch (_) { j = { ok: false, error: 'No pude conectar. Inténtalo otra vez.' }; }
  if (!j || !j.ok) {
    msg.textContent = j?.error || 'No se pudo guardar la foto.';
    box.querySelectorAll('input,button').forEach(el => { el.disabled = false; });
    return;
  }
  p.image = j.image || p.fallback || '';
  p.photo = !!j.image;
  const shop = window.FavorTiendaActual;
  if (shop) { shop.render(); shop.refreshOpen(); }
  const again = document.querySelector(`[data-fphoto="${CSS.escape(p.id)}"] .fphoto-msg`);
  if (again) again.textContent = j.image ? '✓ Foto guardada. Ya la ven todos.' : 'Foto quitada.';
}

function html(p) {
  return buyHtml(p) + photoHtml(p);
}

function buyHtml(p) {
  if (!p || !p.id) return '';
  products.set(p.id, p);
  if (p.available === false) return '<div class="fbuy fbuy-off">Ahora no está a la venta.</div>';
  const unit = unitCopper(p);
  if (unit === null) return '<div class="fbuy fbuy-off">Sin precio: pregúntale al DM.</div>';
  if (!cfg.user) return `<div class="fbuy fbuy-off"><a href="${esc(cfg.login || '#')}">Inicia sesión</a> para comprarlo con tu oro de la Banca.</div>`;
  if (!buyers.length) return '<div class="fbuy fbuy-off">No tienes personajes activos en la Banca para comprar.</div>';
  const sel = chosen();
  const opts = buyers.map(b => `<option value="${esc(b.id)}"${b.id === sel ? ' selected' : ''}>${esc(b.name)}${buyers.some(o => o.playerName !== b.playerName) ? ' · ' + esc(b.playerName) : ''}</option>`).join('');
  return `<div class="fbuy" data-fbuy="${esc(p.id)}">
  <div class="fbuy-row">
   <label class="fbuy-field"><span>Comprar con</span><select data-fbuy-char>${buyers.length > 1 && !sel ? '<option value="">— Elige personaje —</option>' : ''}${opts}</select></label>
   <label class="fbuy-field fbuy-qty"><span>Cantidad</span><input type="number" min="1" max="50" value="1" inputmode="numeric" data-fbuy-qty></label>
  </div>
  <label class="fbuy-discount" hidden><input type="checkbox" data-fbuy-disc> <span></span></label>
  <p class="fbuy-sum" aria-live="polite"></p>
  <button type="button" class="fbuy-btn" data-fbuy-go>Comprar</button>
  ${cfg.cart ? '<button type="button" class="fbuy-cart" data-fbuy-cart>🛒 Añadir al carrito</button><p class="fbuy-cart-msg" aria-live="polite"></p>' : ''}
 </div>`;
}

function refresh(box) {
  const p = products.get(box.dataset.fbuy); if (!p) return;
  const b = buyers.find(x => x.id === box.querySelector('[data-fbuy-char]')?.value);
  const qtyInput = box.querySelector('[data-fbuy-qty]');
  const qty = Math.max(1, Math.min(50, parseInt(qtyInput?.value, 10) || 1));
  const unit = unitCopper(p);
  const disc = box.querySelector('.fbuy-discount'), check = box.querySelector('[data-fbuy-disc]');
  const canDisc = !!(cfg.discount && b && b.discount);
  disc.hidden = !canDisc;
  if (canDisc) disc.querySelector('span').textContent = `Usar su descuento de ${cfg.discount.percent} % en una unidad${cfg.discount.rule ? ' (' + cfg.discount.rule + ')' : ''}. Solo se usa una vez en esta tienda.`;
  if (!canDisc) check.checked = false;
  const off = check.checked ? Math.round(unit * cfg.discount.percent / 100) : 0;
  const total = unit * qty - off;
  const sum = box.querySelector('.fbuy-sum'), btn = box.querySelector('[data-fbuy-go]');
  if (!b) { sum.textContent = 'Elige con qué personaje compras.'; btn.disabled = true; return; }
  const short = b.copper < total;
  sum.innerHTML = `Total <b>${esc(coins(total))}</b>${off ? ` <s>${esc(coins(unit * qty))}</s>` : ''} · ${esc(b.name)} tiene ${esc(coins(b.copper))}${short ? ' <em>· no le alcanza</em>' : ''}`;
  sum.classList.toggle('short', short);
  btn.disabled = short;
  btn.textContent = `Comprar por ${coins(total)}`;
}

async function buy(box) {
  const p = products.get(box.dataset.fbuy); if (!p) return;
  const btn = box.querySelector('[data-fbuy-go]');
  const character = box.querySelector('[data-fbuy-char]')?.value || '';
  const qty = Math.max(1, Math.min(50, parseInt(box.querySelector('[data-fbuy-qty]')?.value, 10) || 1));
  const discount = !!box.querySelector('[data-fbuy-disc]')?.checked;
  btn.disabled = true; btn.textContent = 'Comprando…';
  let j = null;
  try {
    const r = await fetch(cfg.url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf || '' }, body: JSON.stringify({ shop: cfg.shop, item: p.id, qty, character, discount }) });
    j = await r.json();
  } catch (_) { j = { ok: false, error: 'No pude conectar. Revisa tu conexión e inténtalo otra vez.' }; }
  if (!j || !j.ok) {
    let err = box.querySelector('.fbuy-error');
    if (!err) { err = document.createElement('p'); err.className = 'fbuy-error'; err.setAttribute('role', 'alert'); box.appendChild(err); }
    err.textContent = j?.error || 'No se pudo comprar.';
    refresh(box); return;
  }
  if (Array.isArray(j.buyers)) buyers = j.buyers;
  box.outerHTML = `<div class="fbuy fbuy-done" role="status">✓ <strong>${esc(j.character)}</strong> compró ${j.qty > 1 ? esc(j.qty) + ' × ' : ''}${esc(j.item)} por <b>${esc(j.paid)}</b>${j.discount ? ` (con ${esc(j.discount)} % de descuento)` : ''}. Ya está en su <a href="${esc(j.inventory)}">Inventario</a> y el gasto en la Banca.</div>`;
  document.dispatchEvent(new CustomEvent('favor:compra', { detail: j }));
}

document.addEventListener('change', e => {
  const box = e.target.closest('[data-fbuy]'); if (!box) return;
  if (e.target.matches('[data-fbuy-char]')) remember(e.target.value);
  refresh(box);
});
document.addEventListener('input', e => { const box = e.target.closest('[data-fbuy]'); if (box && e.target.matches('[data-fbuy-qty]')) refresh(box); });
document.addEventListener('click', e => {
  const go = e.target.closest('[data-fbuy-go]'); if (go) { e.preventDefault(); buy(go.closest('[data-fbuy]')); return; }
  const add = e.target.closest('[data-fbuy-cart]'); if (add) { e.preventDefault(); addFromBox(add.closest('[data-fbuy]')); return; }
  const del = e.target.closest('[data-fphoto-del]'); if (del) { e.preventDefault(); sendPhoto(del.closest('[data-fphoto]'), null); }
});
document.addEventListener('change', e => {
  if (!e.target.matches('[data-fphoto-file]') || !e.target.files?.[0]) return;
  sendPhoto(e.target.closest('[data-fphoto]'), e.target.files[0]);
});
// Las fichas se dibujan con innerHTML: se completa cada caja nueva al aparecer.
new MutationObserver(() => document.querySelectorAll('[data-fbuy]:not([data-fbuy-ready])').forEach(b => { b.dataset.fbuyReady = '1'; refresh(b); }))
  .observe(document.body, { childList: true, subtree: true });

// ------------------------------------------------------------------ carrito
// Se van juntando piezas (se guardan en este navegador, por tienda) y se paga
// todo de una vez en tiendas/comprar.php: o se cobra todo o no se cobra nada.
const CART_KEY = 'favor:carrito:' + (cfg.shop || '');
const CART_MAX = 30;
let cart = [];
let cartMsg = '';
let cartBusy = false;
function cartOn() { return !!(cfg.cart && cfg.user && buyers.length); }
function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    cart = (Array.isArray(raw) ? raw : []).filter(x => x && typeof x.id === 'string').map(x => ({ ...x, qty: Math.max(1, Math.min(50, parseInt(x.qty, 10) || 1)) })).slice(0, CART_MAX);
  } catch (_) { cart = []; }
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (_) {}
  renderCart();
}
/** El producto tal como está hoy en la tienda (nombre y precio al día). */
function catalogProduct(id) {
  return (window.FavorTiendaActual?.products || []).find(p => p.id === id) || products.get(id) || null;
}
/** Pone nombre, precio e imagen al día y quita lo que la tienda ya no vende. */
function syncCart() {
  const list = window.FavorTiendaActual?.products;
  if (!Array.isArray(list)) return;
  const before = cart.length;
  cart = cart.filter(x => {
    const p = list.find(q => q.id === x.id);
    if (!p || p.available === false || unitCopper(p) === null) return false;
    Object.assign(x, { name: p.name, price: p.price, copper: unitCopper(p), image: p.thumb || p.image || p.fallback || '' });
    return true;
  });
  if (cart.length !== before) { cartMsg = 'Quité del carrito lo que la tienda ya no vende.'; try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (_) {} }
}
const cartUnits = () => cart.reduce((n, x) => n + x.qty, 0);
const cartTotal = () => cart.reduce((n, x) => n + x.copper * x.qty, 0);

function addToCart(p, qty) {
  const unit = unitCopper(p);
  if (unit === null || p.available === false) return 'Esta pieza no se puede añadir.';
  const line = cart.find(x => x.id === p.id);
  if (line) line.qty = Math.min(50, line.qty + qty);
  else {
    if (cart.length >= CART_MAX) return `El carrito admite ${CART_MAX} piezas distintas.`;
    cart.push({ id: p.id, qty: Math.min(50, qty), name: p.name, price: p.price, copper: unit, image: p.thumb || p.image || p.fallback || '' });
  }
  cartMsg = '';
  saveCart();
  fab?.classList.remove('bump'); void fab?.offsetWidth; fab?.classList.add('bump');
  return '';
}
function addFromBox(box) {
  const p = products.get(box.dataset.fbuy); if (!p) return;
  const qty = Math.max(1, Math.min(50, parseInt(box.querySelector('[data-fbuy-qty]')?.value, 10) || 1));
  const err = addToCart(p, qty);
  const msg = box.querySelector('.fbuy-cart-msg');
  if (msg) msg.innerHTML = err ? esc(err) : `✓ Añadido${qty > 1 ? ` (${qty})` : ''}. Llevas ${cartUnits()} en el carrito · <button type="button" data-fcart-open>Ver carrito</button>`;
}

let fab = null, drawer = null;
function buildCart() {
  fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'fcart-fab';
  fab.hidden = true;
  fab.setAttribute('data-fcart-open', '');
  document.body.appendChild(fab);
  drawer = document.createElement('div');
  drawer.className = 'fcart';
  drawer.hidden = true;
  drawer.innerHTML = '<div class="fcart-backdrop" data-fcart-close></div><aside class="fcart-panel" role="dialog" aria-modal="true" aria-labelledby="fcartTitle" tabindex="-1"></aside>';
  document.body.appendChild(drawer);
}
function cartBuyer() {
  const id = chosen();
  return buyers.find(b => b.id === id) || null;
}
function renderCart() {
  if (!fab || !drawer) return;
  const n = cartUnits();
  fab.hidden = !n;
  fab.innerHTML = `<span aria-hidden="true">🛒</span><b>${n}</b><span class="fcart-fab-label">Carrito</span>`;
  fab.setAttribute('aria-label', `Abrir carrito (${n} ${n === 1 ? 'pieza' : 'piezas'})`);
  if (drawer.hidden) return;
  const panel = drawer.querySelector('.fcart-panel');
  const b = cartBuyer();
  const sel = b ? b.id : '';
  const many = buyers.some(o => o.playerName !== buyers[0].playerName);
  const total = cartTotal();
  const top = cart.reduce((m, x) => (x.copper > m ? x.copper : m), 0);
  const canDisc = !!(cfg.discount && b && b.discount && cart.length);
  const discOn = canDisc && !!drawer.dataset.disc;
  const off = discOn ? Math.round(top * cfg.discount.percent / 100) : 0;
  const pay = total - off;
  const short = b ? b.copper < pay : false;
  const lines = cart.map(x => `<li class="fcart-line">
    <img src="${esc(x.image)}" alt="" loading="lazy">
    <div class="fcart-info"><strong>${esc(x.name)}</strong><small>${esc(coins(x.copper))} c/u</small></div>
    <div class="fcart-qty" role="group" aria-label="Cantidad de ${esc(x.name)}">
      <button type="button" data-fcart-dec="${esc(x.id)}" aria-label="Uno menos">−</button>
      <input type="number" min="1" max="50" value="${x.qty}" inputmode="numeric" data-fcart-qty="${esc(x.id)}" aria-label="Cantidad">
      <button type="button" data-fcart-inc="${esc(x.id)}" aria-label="Uno más">+</button>
    </div>
    <span class="fcart-line-total">${esc(coins(x.copper * x.qty))}</span>
    <button type="button" class="fcart-del" data-fcart-del="${esc(x.id)}" aria-label="Quitar ${esc(x.name)}">×</button>
  </li>`).join('');
  panel.innerHTML = `<header class="fcart-head"><h2 id="fcartTitle">Carrito <small>${n} ${n === 1 ? 'pieza' : 'piezas'}</small></h2><button type="button" class="fcart-x" data-fcart-close aria-label="Cerrar carrito">×</button></header>
  ${cart.length ? `<ul class="fcart-lines">${lines}</ul>` : `<p class="fcart-empty">${cartMsg ? '' : 'El carrito está vacío. Abre una pieza y pulsa «Añadir al carrito».'}</p>`}
  ${cartMsg ? `<div class="fcart-msg" role="status">${cartMsg}</div>` : ''}
  ${cart.length ? `<div class="fcart-pay">
    <label class="fcart-field"><span>Pagar con</span><select data-fcart-char>${b ? '' : '<option value="">— Elige personaje —</option>'}${buyers.map(o => `<option value="${esc(o.id)}"${o.id === sel ? ' selected' : ''}>${esc(o.name)}${many ? ' · ' + esc(o.playerName) : ''}</option>`).join('')}</select></label>
    ${canDisc ? `<label class="fcart-disc"><input type="checkbox" data-fcart-disc${discOn ? ' checked' : ''}> <span>Usar su descuento de ${cfg.discount.percent} % en la pieza más cara${cfg.discount.rule ? ' (' + esc(cfg.discount.rule) + ')' : ''}. Solo se usa una vez en esta tienda.</span></label>` : ''}
    <p class="fcart-total">Total <b>${esc(coins(pay))}</b>${off ? ` <s>${esc(coins(total))}</s>` : ''}</p>
    ${b ? `<p class="fcart-purse${short ? ' short' : ''}">${esc(b.name)} tiene ${esc(coins(b.copper))}${short ? ` · le faltan <b>${esc(coins(pay - b.copper))}</b>` : ' · le alcanza'}</p>` : '<p class="fcart-purse">Elige con qué personaje pagas.</p>'}
    <button type="button" class="fcart-go" data-fcart-go${!b || short || cartBusy ? ' disabled' : ''}>${cartBusy ? 'Pagando…' : `Pagar ${esc(coins(pay))}`}</button>
    <button type="button" class="fcart-clear" data-fcart-clear>Vaciar carrito</button>
  </div>` : ''}`;
}
function openCart() {
  if (!drawer) return;
  syncCart();
  drawer.hidden = false;
  document.body.classList.add('fcart-open');
  renderCart();
  drawer.querySelector('.fcart-panel')?.focus({ preventScroll: true });
}
function closeCart() {
  if (!drawer || drawer.hidden) return;
  drawer.hidden = true;
  document.body.classList.remove('fcart-open');
  if (!cart.length) cartMsg = '';
  fab?.focus({ preventScroll: true });
}
function setQty(id, qty) {
  const x = cart.find(l => l.id === id); if (!x) return;
  x.qty = Math.max(1, Math.min(50, qty || 1));
  cartMsg = '';
  saveCart();
}
async function payCart() {
  const b = cartBuyer(); if (!b || !cart.length || cartBusy) return;
  cartBusy = true; renderCart();
  let j = null;
  try {
    const r = await fetch(cfg.url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf || '' },
      body: JSON.stringify({ shop: cfg.shop, character: b.id, discount: !!drawer.dataset.disc, items: cart.map(x => ({ item: x.id, qty: x.qty })) }) });
    j = await r.json();
  } catch (_) { j = { ok: false, error: 'No pude conectar. Revisa tu conexión e inténtalo otra vez.' }; }
  cartBusy = false;
  if (!j || !j.ok) { cartMsg = `<span class="err">${esc(j?.error || 'No se pudo comprar.')}</span> No se cobró nada.`; renderCart(); return; }
  if (Array.isArray(j.buyers)) buyers = j.buyers;
  const units = cartUnits();
  cart = []; delete drawer.dataset.disc;
  cartMsg = `✓ <strong>${esc(j.character)}</strong> compró ${units} ${units === 1 ? 'pieza' : 'piezas'} por <b>${esc(j.paid)}</b>${j.discount ? ` (con ${esc(j.discount)} % de descuento)` : ''}. Ya están en su <a href="${esc(j.inventory || cfg.inventory || '#')}">Inventario</a> y el gasto en la Banca.`;
  saveCart();
  document.dispatchEvent(new CustomEvent('favor:compra', { detail: j }));
  window.FavorTiendaActual?.refreshOpen?.();
}
if (cartOn()) {
  loadCart();
  buildCart();
  renderCart();
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-fcart-open]')) { e.preventDefault(); openCart(); return; }
    if (!drawer || drawer.hidden) return;
    if (t.closest('[data-fcart-close]')) { closeCart(); return; }
    const inc = t.closest('[data-fcart-inc]'); if (inc) { const x = cart.find(l => l.id === inc.dataset.fcartInc); if (x) setQty(x.id, x.qty + 1); return; }
    const dec = t.closest('[data-fcart-dec]'); if (dec) { const x = cart.find(l => l.id === dec.dataset.fcartDec); if (x) setQty(x.id, x.qty - 1); return; }
    const del = t.closest('[data-fcart-del]'); if (del) { cart = cart.filter(l => l.id !== del.dataset.fcartDel); cartMsg = ''; saveCart(); return; }
    if (t.closest('[data-fcart-clear]')) { cart = []; cartMsg = ''; delete drawer.dataset.disc; saveCart(); return; }
    if (t.closest('[data-fcart-go]')) payCart();
  });
  document.addEventListener('change', e => {
    if (!drawer || drawer.hidden) return;
    const q = e.target.closest('[data-fcart-qty]'); if (q) { setQty(q.dataset.fcartQty, parseInt(q.value, 10)); return; }
    if (e.target.matches('[data-fcart-char]')) { remember(e.target.value); renderCart(); return; }
    if (e.target.matches('[data-fcart-disc]')) { if (e.target.checked) drawer.dataset.disc = '1'; else delete drawer.dataset.disc; renderCart(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer && !drawer.hidden) closeCart(); });
  // Otra pestaña cambió el carrito de esta tienda.
  addEventListener('storage', e => { if (e.key === CART_KEY) { loadCart(); renderCart(); } });
  // Una compra suelta cambia el oro: el total del carrito se recalcula.
  document.addEventListener('favor:compra', () => renderCart());
}

const css = document.createElement('style');
css.textContent = `.fbuy{margin:16px 0 4px;padding:14px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:12px;background:color-mix(in srgb,currentColor 6%,transparent);font-size:.95rem;line-height:1.4}
.fbuy-off,.fbuy-done{opacity:.95}.fbuy-done{border-color:#5a8a3d;background:color-mix(in srgb,#5a8a3d 14%,transparent)}
.fbuy a{color:inherit;text-decoration:underline}
.fbuy-row{display:flex;gap:10px;flex-wrap:wrap}.fbuy-field{display:flex;flex-direction:column;gap:4px;flex:1 1 180px;font-size:.82rem;opacity:.95}
.fbuy-qty{flex:0 0 90px}.fbuy select,.fbuy input[type=number]{font:inherit;font-size:.95rem;padding:8px 10px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);background:rgba(0,0,0,.25);color:inherit;width:100%;box-sizing:border-box}
.fbuy select option{color:#222;background:#fff}
.fbuy-discount[hidden]{display:none}.fbuy-discount{display:flex;gap:8px;align-items:flex-start;margin:10px 0 0;font-size:.88rem;cursor:pointer}.fbuy-discount input{margin-top:3px}
.fbuy-sum{margin:10px 0;font-size:.9rem}.fbuy-sum s{opacity:.6}.fbuy-sum.short em{color:#e0705f;font-style:normal;font-weight:700}
.fbuy-btn{font:inherit;font-weight:700;width:100%;padding:11px 14px;border-radius:10px;border:0;cursor:pointer;background:#c49251;color:#1b130b;transition:transform .15s,filter .15s}
.fbuy-btn:hover:not(:disabled){filter:brightness(1.1);transform:translateY(-1px)}.fbuy-btn:disabled{opacity:.5;cursor:not-allowed}
.fbuy-error{margin:8px 0 0;color:#e0705f;font-weight:600}
.fphoto{margin:12px 0 4px;padding:12px 14px;border:1px dashed color-mix(in srgb,currentColor 35%,transparent);border-radius:12px;font-size:.88rem}
.fphoto-title{display:block;margin-bottom:8px;font-weight:700}.fphoto-title small{font-weight:400;opacity:.7}
.fphoto-row{display:flex;gap:8px;flex-wrap:wrap}
.fphoto-pick span,.fphoto-del{display:inline-block;font:inherit;font-weight:700;padding:8px 12px;border-radius:9px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);background:transparent;color:inherit;cursor:pointer}
.fphoto-pick:hover span,.fphoto-del:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
.fphoto-pick:focus-within span{outline:2px solid currentColor;outline-offset:2px}
.fphoto-msg{margin:8px 0 0;min-height:1em;font-size:.84rem}
.fbuy-cart{font:inherit;font-weight:700;width:100%;margin-top:8px;padding:10px 14px;border-radius:10px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);background:transparent;color:inherit;cursor:pointer}
.fbuy-cart:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
.fbuy-cart-msg{margin:8px 0 0;font-size:.86rem}.fbuy-cart-msg:empty{display:none}
.fbuy-cart-msg button{padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
.fcart-fab{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(82px + env(safe-area-inset-bottom));z-index:9300;display:flex;align-items:center;gap:7px;height:48px;padding:0 16px 0 14px;border:1px solid var(--carrito-borde,rgba(217,181,106,.7));border-radius:24px;background:var(--carrito-fondo,rgba(26,17,10,.96));color:var(--carrito-color,#f0d49a);font:700 .9rem/1 Georgia,serif;box-shadow:0 8px 22px rgba(0,0,0,.5);cursor:pointer}
.fcart-fab[hidden]{display:none}
.fcart-fab b{display:inline-grid;min-width:22px;height:22px;place-items:center;padding:0 5px;border-radius:11px;background:var(--carrito-acento,#c4602a);color:#fff;font-size:.75rem}
.fcart-fab.bump{animation:fcart-bump .45s ease}
@keyframes fcart-bump{30%{transform:scale(1.14)}60%{transform:scale(.96)}}
.modal-open .fcart-fab,.fcart-open .fcart-fab{display:none}
.fcart[hidden]{display:none}
.fcart{position:fixed;inset:0;z-index:9600}
.fcart-backdrop{position:absolute;inset:0;background:rgba(4,3,2,.72);backdrop-filter:blur(3px)}
.fcart-panel{position:absolute;top:0;right:0;bottom:0;width:min(430px,100%);display:flex;flex-direction:column;overflow:auto;padding:0 18px 18px;border-left:1px solid var(--carrito-borde,rgba(217,181,106,.5));background:var(--carrito-panel,#15100b);color:#eadbbd;font:15px/1.45 Georgia,serif;box-shadow:-20px 0 50px rgba(0,0,0,.5);outline:0}
.fcart-open{overflow:hidden}
.fcart-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;margin:0 -18px 6px;padding:16px 18px;border-bottom:1px solid rgba(217,181,106,.25);background:inherit}
.fcart-head h2{margin:0;color:#f0d49a;font-size:1.35rem}.fcart-head small{color:#a8957a;font-size:.8rem;font-weight:400}
.fcart-x{width:38px;height:38px;border:1px solid rgba(217,181,106,.4);border-radius:50%;background:transparent;color:#f0d49a;font-size:1.4rem;cursor:pointer}
.fcart-lines{margin:0;padding:0;list-style:none}
.fcart-line{display:grid;grid-template-columns:46px minmax(0,1fr) auto 30px;grid-template-areas:"img info info del" "img qty total del";gap:6px 10px;align-items:center;padding:11px 0;border-bottom:1px solid rgba(217,181,106,.14)}
.fcart-line img{grid-area:img;width:46px;height:46px;object-fit:contain;background:#0b0806;border:1px solid rgba(217,181,106,.2)}
.fcart-info{grid-area:info;min-width:0}.fcart-info strong{display:block;overflow:hidden;color:#f3e3c3;text-overflow:ellipsis;white-space:nowrap}.fcart-info small{color:#a8957a}
.fcart-qty{grid-area:qty;display:inline-flex;align-items:center;width:max-content;border:1px solid rgba(217,181,106,.35);border-radius:8px;overflow:hidden}
.fcart-qty button{width:30px;height:30px;border:0;background:rgba(217,181,106,.08);color:#f0d49a;font-size:1rem;cursor:pointer}
.fcart-qty input{width:42px;height:30px;border:0;background:transparent;color:#f3e3c3;text-align:center;font:inherit;-moz-appearance:textfield}
.fcart-qty input::-webkit-inner-spin-button{appearance:none;margin:0}
.fcart-line-total{grid-area:total;justify-self:end;color:#f0d49a;font-weight:700;white-space:nowrap}
.fcart-del{grid-area:del;width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:#e0805f;font-size:1.3rem;cursor:pointer}
.fcart-del:hover{background:rgba(224,128,95,.12)}
.fcart-empty{margin:26px 0;color:#a8957a;text-align:center}.fcart-empty:empty{display:none}
.fcart-msg{margin:14px 0 4px;padding:11px 12px;border:1px solid rgba(110,160,80,.5);border-radius:10px;background:rgba(90,138,61,.14);font-size:.9rem}
.fcart-msg a{color:inherit;text-decoration:underline}.fcart-msg .err{color:#f08a74;font-weight:700}
.fcart-msg:has(.err){border-color:rgba(224,112,95,.5);background:rgba(224,112,95,.1)}
.fcart-pay{position:sticky;bottom:-18px;margin:auto -18px -18px;padding:14px 18px 18px;border-top:1px solid rgba(217,181,106,.25);background:inherit}
.fcart-field{display:flex;flex-direction:column;gap:4px;font-size:.82rem;color:#bfa985}
.fcart-field select{font:inherit;padding:8px 10px;border-radius:8px;border:1px solid rgba(217,181,106,.35);background:rgba(0,0,0,.3);color:#f3e3c3}
.fcart-field select option{color:#222;background:#fff}
.fcart-disc{display:flex;gap:8px;align-items:flex-start;margin:10px 0 0;font-size:.85rem;cursor:pointer}.fcart-disc input{margin-top:3px}
.fcart-total{margin:12px 0 2px;font-size:1.05rem}.fcart-total b{color:#ffd88f;font-size:1.2rem}.fcart-total s{opacity:.6}
.fcart-purse{margin:0 0 12px;color:#bfa985;font-size:.86rem}.fcart-purse.short{color:#f08a74}
.fcart-go{width:100%;padding:12px 14px;border:0;border-radius:10px;background:var(--carrito-acento,#c4602a);color:#fff6e4;font:700 1rem Georgia,serif;cursor:pointer}
.fcart-go:disabled{opacity:.5;cursor:not-allowed}
.fcart-clear{display:block;margin:10px auto 0;padding:0;border:0;background:none;color:#a8957a;font:inherit;font-size:.82rem;text-decoration:underline;cursor:pointer}
@media (max-width:819px){.fcart-fab{bottom:calc(var(--favor-tab-h,64px) + 74px + env(safe-area-inset-bottom));height:44px;padding:0 13px}.fcart-fab-label{display:none}
.fcart-panel{top:auto;left:0;width:100%;max-height:88vh;border-left:0;border-top:1px solid var(--carrito-borde,rgba(217,181,106,.5));border-radius:16px 16px 0 0;padding-bottom:calc(18px + env(safe-area-inset-bottom))}}
@media (prefers-reduced-motion:reduce){.fcart-fab.bump{animation:none}}`;
document.head.appendChild(css);

window.FavorCompra = {
  html,
  /** Personajes con los que puede comprar (con su oro en cobre) y el elegido. */
  buyers: () => buyers.slice(),
  chosen,
  choose: id => remember(String(id || '')),
  unitCopper,
  coins,
  user: !!cfg.user,
  /** ¿Hay carrito en esta tienda para esta persona? */
  cartEnabled: () => cartOn(),
  /** Añade una pieza al carrito. Devuelve '' o el motivo por el que no se pudo. */
  addToCart: (p, qty = 1) => (cartOn() ? addToCart(p, Math.max(1, Math.min(50, qty))) : 'Inicia sesión para usar el carrito.'),
  openCart: () => openCart(),
};
})();
