/* Directorio de la ciudad conectado al plano:
   capas, distritos resaltados, lugares con ficha, buscador y enlaces directos.
   Usa window.WDMap (lo publica app.js) para mover el plano. */
(()=>{
const city=window.WATERDEEP_CITY;
const map=window.WDMap;
if(!city||!map)return;

const board=map.board;
const stage=map.stage;
const shops=Array.isArray(window.WATERDEEP_SHOPS)?window.WATERDEEP_SHOPS:[];
const wards=Array.isArray(city.wards)?city.wards:[];
const places=Array.isArray(city.places)?city.places:[];
const types=city.types||{};
const editing=document.body.classList.contains('editing-map');

const wardById=id=>wards.find(w=>w.id===id);
const placeById=id=>places.find(p=>p.id===id);
const shopById=id=>shops.find(s=>s.id===id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const icon=city.icons||{puerta:'gate',estatua:'statue',edificio:'tower',puerto:'anchor'};

const info=document.getElementById('mapInfo');
const infoKicker=document.getElementById('mapInfoKicker');
const infoTitle=document.getElementById('mapInfoTitle');
const infoBody=document.getElementById('mapInfoBody');
const infoLink=document.getElementById('mapInfoLink');
const zones=[...document.querySelectorAll('[data-ward-zone]')];
const placeMarkers=[...document.querySelectorAll('.place-marker')];
let current=null; // {kind, id}

/* ---------- Capas (se recuerdan en este navegador) ---------- */
const LAYERS_KEY='wd-mapa-capas';
const layerBtns=[...document.querySelectorAll('.layer-btn')];
let saved={};
try{saved=JSON.parse(localStorage.getItem(LAYERS_KEY)||'{}')||{}}catch{saved={}}
function applyLayer(btn,on){
 const layer=btn.dataset.layer;
 btn.setAttribute('aria-pressed',on?'true':'false');
 if(layer==='shops')board.classList.toggle('hide-shops',!on);
 else if(layer==='wards')board.classList.toggle('show-wards',on);
 else board.classList.toggle(`hide-tipo-${layer}`,!on);
}
layerBtns.forEach(btn=>{
 const def=btn.getAttribute('aria-pressed')==='true';
 // En el editor se ve todo para poder ubicarlo.
 applyLayer(btn,editing?true:(typeof saved[btn.dataset.layer]==='boolean'?saved[btn.dataset.layer]:def));
 btn.addEventListener('click',()=>{
   const on=btn.getAttribute('aria-pressed')!=='true';
   applyLayer(btn,on);
   saved[btn.dataset.layer]=on;
   try{localStorage.setItem(LAYERS_KEY,JSON.stringify(saved))}catch{}
 });
});
// Los filtros se pueden plegar (también se recuerda).
const layersBox=document.getElementById('mapLayers');
const layerToggle=document.getElementById('layerToggle');
const FOLD_KEY='wd-mapa-filtros-plegados';
function foldLayers(fold){
 layersBox?.classList.toggle('collapsed',fold);
 layerToggle?.setAttribute('aria-expanded',fold?'false':'true');
}
try{foldLayers(localStorage.getItem(FOLD_KEY)==='1')}catch{}
layerToggle?.addEventListener('click',()=>{
 const fold=!layersBox.classList.contains('collapsed');
 foldLayers(fold);
 try{localStorage.setItem(FOLD_KEY,fold?'1':'0')}catch{}
});
function ensureLayer(layer){
 const btn=layerBtns.find(b=>b.dataset.layer===layer);
 if(btn&&btn.getAttribute('aria-pressed')!=='true')applyLayer(btn,true);
}

/* ---------- Resaltar ---------- */
function highlight(kind,id){
 zones.forEach(z=>z.classList.toggle('is-active',kind==='ward'&&z.dataset.wardZone===id));
 placeMarkers.forEach(m=>m.classList.toggle('is-active',kind==='place'&&m.dataset.placeId===id));
 board.classList.toggle('ward-focus',kind==='ward');
 document.querySelectorAll('[data-fly-ward],[data-fly-place]').forEach(b=>{
   const on=(kind==='ward'&&b.dataset.flyWard===id)||(kind==='place'&&b.dataset.flyPlace===id);
   b.classList.toggle('is-current',on);
 });
}

/* ---------- Ficha del plano ---------- */
function chips(ward,skipPlace){
 if(!ward)return'';
 const s=(ward.tiendas||[]).map(shopById).filter(Boolean);
 const p=(ward.lugares||[]).filter(id=>id!==skipPlace).map(placeById).filter(Boolean);
 let html='';
 if(s.length)html+=`<p class="map-info-sub">Tiendas aquí</p><div class="chip-row">${s.map(x=>`<button type="button" class="map-chip" data-fly-shop="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>`;
 if(p.length)html+=`<p class="map-info-sub">${skipPlace?'Cerca, en el mismo distrito':'Lugares'}</p><div class="chip-row">${p.map(x=>`<button type="button" class="map-chip tipo-${esc(x.tipo)}" data-fly-place="${esc(x.id)}"><svg class="ico" aria-hidden="true"><use href="#ico-${icon[x.tipo]||'tower'}"/></svg> ${esc(x.nombre)}</button>`).join('')}</div>`;
 return html;
}
function showInfo(kind,id){
 if(!info)return;
 let kicker='',title='',body='';
 if(kind==='ward'){
   const w=wardById(id);if(!w)return;
   kicker='Distrito';title=w.nombre;
   body=`<p>${esc(w.resumen)}</p>${chips(w)}`;
 }else{
   const p=placeById(id);if(!p)return;
   const w=wardById(p.distrito);
   kicker=[types[p.tipo]||'Lugar',w?.nombre].filter(Boolean).join(' · ');
   title=p.nombre;
   body=`${p.secreto?'<p class="map-info-secret">Solo lo ves tú (secreto del DM).</p>':''}<p>${esc(p.texto)}</p>`;
   if(w)body+=`<button type="button" class="map-info-ward" data-fly-ward="${esc(w.id)}">Ver el distrito: ${esc(w.nombre)}</button>`;
   body+=chips(w,p.id);
 }
 infoKicker.textContent=kicker;
 infoTitle.textContent=title;
 infoBody.innerHTML=body;
 info.hidden=false;
 info.classList.remove('pop');void info.offsetWidth;info.classList.add('pop');
 current={kind,id};
 setHash(kind==='ward'?'distrito':'lugar',id);
}
function closeInfo(){
 if(!info||info.hidden)return;
 info.hidden=true;current=null;highlight('',null);setHash('',null);
}
document.getElementById('mapInfoClose')?.addEventListener('click',closeInfo);
addEventListener('keydown',e=>{if(e.key==='Escape'&&info&&!info.hidden)closeInfo()});

/* ---------- Enlaces directos (#distrito=…, #lugar=…, #tienda=…) ---------- */
function setHash(key,id){
 const url=key?`#${key}=${encodeURIComponent(id)}`:location.pathname+location.search;
 try{history.replaceState(null,'',url)}catch{}
}
function linkFor(){
 const base=location.href.split('#')[0].replace(/([?&])edit=1(&|$)/,'$1').replace(/[?&]$/,'');
 if(!current)return base;
 return `${base}#${current.kind==='ward'?'distrito':'lugar'}=${encodeURIComponent(current.id)}`;
}
infoLink?.addEventListener('click',async()=>{
 const url=linkFor();let ok=false;
 try{await navigator.clipboard.writeText(url);ok=true}catch{
   const t=document.createElement('textarea');t.value=url;t.style.position='fixed';t.style.opacity='0';
   document.body.appendChild(t);t.select();try{ok=document.execCommand('copy')}catch{}t.remove();
 }
 const label=infoLink.lastChild;
 const old=' Copiar enlace';
 label.textContent=ok?' ¡Enlace copiado!':' No se pudo copiar';
 setTimeout(()=>{label.textContent=old},1800);
});

/* ---------- Volar a… ---------- */
// La ficha tapa un lado del plano: el punto queda en la parte que se ve.
function flyShift(){
 if(map.compact())return[0,info&&!info.hidden?-Math.round(Math.min(info.offsetHeight,map.viewport.clientHeight*.6)/2):0];
 return[info?-Math.round((info.offsetWidth||340)/2):0,0]; // la ficha va a la derecha
}
function bringBoard(){
 if(!map.compact())return;
 const r=board.getBoundingClientRect();
 if(r.top<-40||r.top>innerHeight*.35)board.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
// Los distritos y lugares solo están en el plano completo: si está la vista simple, se vuelve a él.
async function fullMap(){if(map.isSimple?.())await map.setSimple(false)}
async function goWard(id,{fly=true}={}){
 const w=wardById(id);if(!w)return;
 await fullMap();
 showInfo('ward',id);
 if(w.punto){
   if(fly){bringBoard();map.flyTo(w.punto.x,w.punto.y,map.compact()?1.6:Math.max(1.3,Math.min(map.zoom(),1.6)),...flyShift())}
   highlight('ward',id);
 }
}
async function goPlace(id,{fly=true}={}){
 const p=placeById(id);if(!p)return;
 await fullMap();
 ensureLayer(p.tipo);
 showInfo('place',id);
 if(fly){bringBoard();map.flyTo(p.x,p.y,map.compact()?2:Math.max(map.zoom(),1.25),...flyShift())}
 highlight('place',id);
}
function goShop(id){
 if(!shopById(id))return;
 ensureLayer('shops');
 closeInfo();
 map.focusShop(id);
}

document.addEventListener('click',e=>{
 const t=e.target.closest('[data-fly-ward],[data-fly-place],[data-fly-shop]');
 if(!t||editing)return;
 e.preventDefault();
 if(t.dataset.flyWard)goWard(t.dataset.flyWard);
 else if(t.dataset.flyPlace)goPlace(t.dataset.flyPlace);
 else goShop(t.dataset.flyShop);
 if(t.closest('#cityResults'))hideResults();
});

// Lugares del plano: un clic abre su ficha (en el editor lo maneja app.js).
placeMarkers.forEach(m=>m.addEventListener('click',e=>{
 if(editing)return;
 e.preventDefault();e.stopPropagation();
 goPlace(m.dataset.placeId,{fly:false});
}));
// Distritos: con la capa activa se pueden pulsar en el plano.
zones.forEach(z=>z.addEventListener('click',e=>{
 if(editing||!board.classList.contains('show-wards'))return;
 e.stopPropagation();
 highlight('ward',z.dataset.wardZone);showInfo('ward',z.dataset.wardZone);
}));
// Al abrir un distrito en el directorio se marca en el plano (sin moverlo).
document.querySelectorAll('details.ward[data-ward]').forEach(d=>{
 d.addEventListener('toggle',()=>{if(d.open&&!editing)highlight('ward',d.dataset.ward)});
 const s=d.querySelector('summary');
 s?.addEventListener('mouseenter',()=>zones.forEach(z=>z.classList.toggle('is-hover',z.dataset.wardZone===d.dataset.ward)));
 s?.addEventListener('mouseleave',()=>zones.forEach(z=>z.classList.remove('is-hover')));
});

/* ---------- Buscador de la ciudad ---------- */
const search=document.getElementById('citySearch');
const results=document.getElementById('cityResults');
const index=[
 ...wards.map(w=>({kind:'ward',id:w.id,name:w.nombre,sub:'Distrito',text:fold(`${w.nombre} ${w.resumen}`)})),
 ...places.map(p=>({kind:'place',id:p.id,name:p.nombre,sub:[types[p.tipo],wardById(p.distrito)?.nombre].filter(Boolean).join(' · '),tipo:p.tipo,text:fold(`${p.nombre} ${p.texto} ${types[p.tipo]||''}`)})),
 ...shops.map(s=>({kind:'shop',id:s.id,name:s.name,sub:'Tienda',text:fold(`${s.name} ${s.category||''} ${(s.sellers||[]).join(' ')}`)})),
];
function hideResults(){if(results){results.hidden=true;results.innerHTML=''}}
function renderResults(){
 const q=fold(search.value.trim());
 if(q.length<2){hideResults();return}
 const words=q.split(/\s+/);
 const found=index.filter(it=>words.every(w=>it.text.includes(w)))
   .sort((a,b)=>(fold(b.name).startsWith(q)?1:0)-(fold(a.name).startsWith(q)?1:0)).slice(0,12);
 const attr={ward:'data-fly-ward',place:'data-fly-place',shop:'data-fly-shop'};
 const ico={ward:'target',shop:'guild'};
 results.innerHTML=found.length?found.map(it=>`<li><button type="button" class="result-row" ${attr[it.kind]}="${esc(it.id)}"><svg class="ico" aria-hidden="true"><use href="#ico-${it.kind==='place'?(icon[it.tipo]||'tower'):ico[it.kind]}"/></svg><span><strong>${esc(it.name)}</strong><small>${esc(it.sub)}</small></span></button></li>`).join('')
   :'<li class="result-empty">Nada con ese nombre. Prueba con otra palabra.</li>';
 results.hidden=false;
}
search?.addEventListener('input',renderResults);
search?.addEventListener('keydown',e=>{
 if(e.key==='Enter'){e.preventDefault();results?.querySelector('button')?.click()}
 if(e.key==='Escape'){search.value='';hideResults()}
});

/* ---------- Abrir el enlace con el que se llegó ---------- */
function fromHash(){
 const m=/^#(distrito|lugar|tienda)=(.+)$/.exec(location.hash);
 if(!m||editing)return;
 const id=decodeURIComponent(m[2]);
 const tab=document.getElementById('tabCity');
 if(m[1]!=='tienda'&&tab&&tab.getAttribute('aria-selected')!=='true')tab.click();
 if(m[1]==='distrito'){
   const d=document.querySelector(`details.ward[data-ward="${CSS.escape(id)}"]`);
   if(d)d.open=true;
   goWard(id);
 }else if(m[1]==='lugar')goPlace(id);
 else goShop(id);
}
// Después de que app.js centre el plano.
setTimeout(fromHash,260);
addEventListener('hashchange',fromHash);
})();
