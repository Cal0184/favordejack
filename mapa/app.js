(() => {
'use strict';

const viewport=document.getElementById('mapViewport');
const stage=document.getElementById('mapStage');
const image=document.getElementById('mapImage');
const status=document.getElementById('mapStatus');
const resetLabel=document.querySelector('[data-zoom="reset"]');
const markers=[...document.querySelectorAll('.shop-marker')];
const directory=[...document.querySelectorAll('[data-focus-shop]')];
const shops=Array.isArray(window.WATERDEEP_SHOPS)?window.WATERDEEP_SHOPS:[];

if(!viewport||!stage||!image)return;

let zoom=1,baseWidth=1000,activeShop=shops[0]?.id||'';
const coarse=window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches??false;
const narrow=window.matchMedia?.('(max-width: 820px)');
const board=viewport.closest('.map-board');
// En pantallas estrechas el plano nunca es más angosto que la pantalla (sin franjas grises).
const isCompact=()=>narrow?.matches??false;
// En el ordenador se puede alejar hasta ver el plano entero de arriba abajo.
const fitHeightZoom=()=>{const w=baseWidth||1,ratio=(image.naturalHeight||3594)/(image.naturalWidth||2400);return viewport.clientHeight/(w*ratio)};
const minZoom=()=>isCompact()?1:clamp(Math.min(.72,fitHeightZoom()),.3,.72);
const maxZoom=()=>isCompact()?3:2.2;

const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const shopById=id=>shops.find(s=>String(s.id)===String(id));
const markerById=id=>markers.find(m=>m.dataset.shopId===id);

function baseMapWidth(){return isCompact()?viewport.clientWidth:Math.min(1160,Math.max(310,viewport.clientWidth-12))}
function updateStageWidth(preserve=true){
 const prev=stage.getBoundingClientRect(),prevW=prev.width||1,prevH=prev.height||1;
 const cx=(viewport.scrollLeft+viewport.clientWidth/2)/prevW;
 const cy=(viewport.scrollTop+viewport.clientHeight/2)/prevH;
 baseWidth=baseMapWidth();stage.style.width=`${Math.round(baseWidth*zoom)}px`;syncFit();
 requestAnimationFrame(()=>{
   if(!preserve)return;
   const r=stage.getBoundingClientRect();
   viewport.scrollLeft=clamp(cx*r.width-viewport.clientWidth/2,0,Math.max(0,r.width-viewport.clientWidth));
   viewport.scrollTop=clamp(cy*r.height-viewport.clientHeight/2,0,Math.max(0,r.height-viewport.clientHeight));
 });
 if(resetLabel)resetLabel.textContent=`${Math.round(zoom*100)}%`;
}
function setZoom(v){zoom=clamp(v,minZoom(),maxZoom());updateStageWidth(true)}
// Zoom anclado a un punto de la pantalla (los dedos al pellizcar).
function setZoomAt(v,clientX,clientY){
 const next=clamp(v,minZoom(),maxZoom());if(next===zoom)return;
 const vr=viewport.getBoundingClientRect(),r=stage.getBoundingClientRect();
 const px=clientX-vr.left,py=clientY-vr.top;
 const fx=(viewport.scrollLeft+px)/(r.width||1),fy=(viewport.scrollTop+py)/(r.height||1);
 zoom=next;stage.style.width=`${Math.round(baseWidth*zoom)}px`;syncFit();
 const n=stage.getBoundingClientRect();
 if(!isFit()){viewport.scrollLeft=fx*n.width-px;viewport.scrollTop=fy*n.height-py}
 if(resetLabel)resetLabel.textContent=`${Math.round(zoom*100)}%`;
 markers.forEach(m=>{if(m.classList.contains('touch-open'))placeCard(m)});
}
// Ficha de la tienda en móvil: encima o debajo del sello y siempre dentro de la pantalla.
// Móvil sin zoom: el plano entero a la vista y la página se desplaza normal (sin scroll dentro del mapa).
const isFit=()=>isCompact()&&zoom<=1.001;
function syncFit(){board?.classList.toggle('fit',isFit());if(isFit()){viewport.scrollLeft=0;viewport.scrollTop=0}}
function placeCard(marker){
 if(!isCompact())return;
 const card=marker.querySelector('.shop-card');if(!card)return;
 const vr=viewport.getBoundingClientRect(),mr=marker.getBoundingClientRect();
 const mx=mr.left+mr.width/2-vr.left,cw=card.offsetWidth;
 const left=clamp(mx-cw/2,8,Math.max(8,vr.width-cw-8));
 marker.style.setProperty('--card-shift',`${Math.round(left-(mx-cw/2))}px`);
 const below=mr.top-vr.top<card.offsetHeight+16&&mr.bottom-vr.top<vr.height/2;
 marker.classList.toggle('card-below',below);
}
function revealCard(marker){
 if(!isCompact())return;
 const card=marker.querySelector('.shop-card');if(!card)return;
 // Esperar a que termine la animación de la ficha para medirla bien.
 setTimeout(()=>{
   const vr=viewport.getBoundingClientRect(),cr=card.getBoundingClientRect(),mr=marker.getBoundingClientRect();
   const top=Math.min(cr.top,mr.top),bottom=Math.max(cr.bottom,mr.bottom);
   let dy=0;
   const smooth=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
   if(isFit()){
     const bar=document.querySelector('.favor-tabbar'),floor=innerHeight-(bar&&bar.offsetHeight&&getComputedStyle(bar).display!=='none'?bar.offsetHeight:0);
     if(top<8)dy=top-8;else if(bottom>floor-8)dy=bottom-floor+8;
     if(dy)window.scrollBy({top:dy,behavior:smooth});
     return;
   }
   if(top<vr.top+6)dy=top-vr.top-6;else if(bottom>vr.bottom-6)dy=bottom-vr.bottom+6;
   if(dy)viewport.scrollBy({top:dy,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 },220);
}
function openMarker(m){
 markers.forEach(x=>{if(x!==m)x.classList.remove('touch-open')});
 placeCard(m);m.classList.add('touch-open');revealCard(m);
}
function setActive(id){
 activeShop=id;
 markers.forEach(m=>m.classList.toggle('is-active',m.dataset.shopId===id));
 directory.forEach(b=>{const on=b.dataset.focusShop===id;b.classList.toggle('active',on);b.closest('.dir-item')?.classList.toggle('active',on);if(on)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});
 const s=shopById(id);
 if(s&&status){
   const names=(s.sellers||[]).map(x=>x.name).filter(Boolean).join(' · ');
   status.textContent=`${s.name}${names?' · '+names:''}`;
 }
}
function centerShop(id,open=true){
 const s=shopById(id),m=markerById(id);if(!s||!m)return;
 setActive(id);
 requestAnimationFrame(()=>{
   const r=stage.getBoundingClientRect(),x=clamp(Number(s.x)/100,0,1),y=clamp(Number(s.y)/100,0,1);
   viewport.scrollTo({
     left:clamp(x*r.width-viewport.clientWidth/2,0,Math.max(0,r.width-viewport.clientWidth)),
     top:clamp(y*r.height-viewport.clientHeight/2,0,Math.max(0,r.height-viewport.clientHeight)),
     behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'
   });
   if(open){
     if(isCompact())setTimeout(()=>openMarker(m),350);
     else{markers.forEach(x=>{if(x!==m)x.classList.remove('touch-open')});m.classList.add('touch-open');setTimeout(()=>placeDesktopCard(m),420)}
     if(!coarse&&!isCompact())setTimeout(()=>m.classList.remove('touch-open'),2400);
   }
 });
}

// Vuelo suave a un punto del plano (x/y en %), acercando hasta «target».
let flyAnim=0;
function flyTo(xPct,yPct,target=zoom,shiftX=0,shiftY=0){
 cancelAnimationFrame(flyAnim);
 const from=zoom,to=clamp(target,minZoom(),maxZoom());
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const t0=performance.now(),dur=reduce?0:520;
 const step=now=>{
   const k=dur?Math.min(1,(now-t0)/dur):1,e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
   zoom=from+(to-from)*e;stage.style.width=`${Math.round(baseWidth*zoom)}px`;syncFit();
   if(resetLabel)resetLabel.textContent=`${Math.round(zoom*100)}%`;
   const r=stage.getBoundingClientRect(),x=clamp(Number(xPct)/100,0,1),y=clamp(Number(yPct)/100,0,1);
   if(isFit()){
     if(k>=1){const vr=viewport.getBoundingClientRect(),py=vr.top+y*r.height,s=reduce?'auto':'smooth';if(py<60||py>innerHeight-80)window.scrollBy({top:py-innerHeight/2,behavior:s})}
   }else{
     viewport.scrollLeft=clamp(x*r.width-viewport.clientWidth/2-shiftX,0,Math.max(0,r.width-viewport.clientWidth));
     viewport.scrollTop=clamp(y*r.height-viewport.clientHeight/2-shiftY,0,Math.max(0,r.height-viewport.clientHeight));
   }
   if(k<1)flyAnim=requestAnimationFrame(step);
 };
 flyAnim=requestAnimationFrame(step);
}
// Lo que usa ciudad.js (directorio de la ciudad) para mover el plano.
window.WDMap={
 flyTo,
 focusShop:id=>{if(isCompact()&&!isFit()&&board)board.scrollIntoView({block:'start',behavior:'smooth'});centerShop(id)},
 zoom:()=>zoom,
 compact:()=>isCompact(),
 board,viewport,stage
};

document.querySelectorAll('[data-zoom]').forEach(btn=>btn.addEventListener('click',()=>{
 const action=btn.dataset.zoom;
 if(action==='in')setZoom(zoom+.18);
 if(action==='out')setZoom(zoom-.18);
 if(action==='reset'){
   zoom=1;updateStageWidth(false);
   requestAnimationFrame(()=>{if(activeShop)centerShop(activeShop,false)});
 }
}));

directory.forEach(btn=>btn.addEventListener('click',()=>{
 // En móvil la lista se pliega al elegir una tienda, para dejar el plano a la vista.
 if(isCompact())setDirectoryOpen(false);
 if(isCompact()&&!isFit()&&board){
   const r=board.getBoundingClientRect();
   if(r.top<0||r.top>innerHeight*.35)board.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 }
 centerShop(btn.dataset.focusShop||'');
}));

// Ordenador: la ficha se abre hacia donde haya sitio dentro del plano (arriba/abajo, derecha/izquierda).
function placeDesktopCard(marker){
 if(isCompact()||editMode)return;
 const card=marker.querySelector('.shop-card');if(!card)return;
 const vr=viewport.getBoundingClientRect(),mr=marker.getBoundingClientRect();
 const h=card.offsetHeight+12,w=card.offsetWidth+70;
 marker.classList.toggle('open-down',mr.bottom-vr.top<h&&vr.bottom-mr.top>h);
 marker.classList.toggle('open-left',vr.right-mr.right<w&&mr.left-vr.left>w);
}
markers.forEach(marker=>{
 marker.addEventListener('mouseenter',()=>{placeDesktopCard(marker);setActive(marker.dataset.shopId||'')});
 marker.addEventListener('focus',()=>{placeDesktopCard(marker);setActive(marker.dataset.shopId||'')});
 if(coarse){
   marker.addEventListener('click',e=>{
     if(!marker.classList.contains('touch-open')){
       e.preventDefault();
       openMarker(marker);
       setActive(marker.dataset.shopId||'');
     }
   });
 }
});
document.addEventListener('pointerdown',e=>{
 if(coarse&&!e.target.closest('.shop-marker'))markers.forEach(m=>m.classList.remove('touch-open'));
});

// -------- Directorio: buscador y panel desplegable (móvil) --------
const dirPanel=document.getElementById('directory');
const dirToggle=document.getElementById('directoryToggle');
const search=document.getElementById('shopSearch');
const searchEmpty=document.getElementById('searchEmpty');
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function setDirectoryOpen(open){
 if(!dirPanel||!dirToggle)return;
 dirPanel.classList.toggle('open',open);dirToggle.setAttribute('aria-expanded',open?'true':'false');
}
dirToggle?.addEventListener('click',()=>setDirectoryOpen(!dirPanel.classList.contains('open')));
function filterShops(){
 const q=fold(search?.value).trim(),words=q.split(/\s+/).filter(Boolean);let shown=0;
 document.querySelectorAll('.dir-item').forEach(li=>{
   const text=fold(li.dataset.search);
   const hit=words.every(w=>text.includes(w));
   li.hidden=!hit;if(hit)shown++;
 });
 if(searchEmpty)searchEmpty.hidden=shown>0;
}
search?.addEventListener('input',filterShops);
search?.addEventListener('keydown',e=>{
 if(e.key!=='Enter')return;
 e.preventDefault();
 const first=document.querySelector('.dir-item:not([hidden]) [data-focus-shop]');
 if(first)first.click();
});

// -------- Pestañas del directorio: Tiendas / La ciudad --------
const tabs=[...document.querySelectorAll('[data-dir-tab]')];
function showTab(tab,focus=false){
 tabs.forEach(t=>{
   const on=t===tab;
   t.setAttribute('aria-selected',on?'true':'false');t.tabIndex=on?0:-1;
   const panelEl=document.getElementById(t.getAttribute('aria-controls')||'');if(panelEl)panelEl.hidden=!on;
 });
 if(focus)tab.focus();
}
tabs.forEach((t,i)=>{
 t.addEventListener('click',()=>showTab(t));
 t.addEventListener('keydown',e=>{
   if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
   e.preventDefault();showTab(tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length],true);
 });
});

// -------- Ubicar tiendas y lugares (solo admin): /mapa/?edit=1 --------
const params=new URLSearchParams(location.search);
const editCfg=window.WATERDEEP_EDIT||null;
const panel=document.getElementById('coordinatePanel');
const editMode=params.get('edit')==='1'&&!!editCfg&&!!panel;
const editorShop=document.getElementById('editorShop');
const readout=document.getElementById('coordinateReadout');
const saveBtn=document.getElementById('editorSave');
const editStatus=document.getElementById('editorStatus');
let simple=false;
const editLink=document.querySelector('.edit-link');
const moved={},movedPlaces={},movedSimple={};
const cityPlaces=Array.isArray(window.WATERDEEP_CITY?.places)?window.WATERDEEP_CITY.places:[];
const placeMarkers=[...document.querySelectorAll('.place-marker')];
// Lo elegido en el editor: una tienda («id») o un lugar («lugar:id»).
function editTarget(value){
 if(String(value).startsWith('lugar:')){
   const id=value.slice(6),p=cityPlaces.find(x=>x.id===id);
   return p?{kind:'place',data:p,el:placeMarkers.find(m=>m.dataset.placeId===id)}:null;
 }
 const s=shopById(value);return s?{kind:'shop',data:s,el:markerById(value)}:null;
}
function refreshEditor(value){
 const t=editTarget(value);if(!t||!readout)return;
 readout.textContent=`x: ${Number(t.data.x).toFixed(2)} · y: ${Number(t.data.y).toFixed(2)}`;
}
const pendingCount=()=>Object.keys(moved).length+Object.keys(movedPlaces).length+Object.keys(movedSimple).length;
function markDirty(){
 const n=pendingCount();
 if(saveBtn){saveBtn.disabled=n===0;saveBtn.textContent=n?`Guardar posiciones (${n})`:'Guardar posiciones'}
}
function focusEditTarget(value){
 const t=editTarget(value);if(!t)return;
 if(t.kind==='place'&&simple)return;
 if(t.kind==='shop'){setActive(t.data.id);centerShop(t.data.id,false)}
 else{setActive('');flyTo(t.data.x,t.data.y,Math.max(zoom,1.4))}
 placeMarkers.forEach(m=>m.classList.toggle('is-active',t.kind==='place'&&m===t.el));
 refreshEditor(value);
}
if(editMode&&editorShop&&readout){
 panel.hidden=false;stage.style.cursor='crosshair';document.body.classList.add('editing-map');
 const requested=params.get('shop');
 if(requested&&editTarget(requested))editorShop.value=requested;
 focusEditTarget(editorShop.value);

 editorShop.addEventListener('change',()=>focusEditTarget(editorShop.value));
 // En el editor, un clic sobre un sello o un lugar lo elige en vez de abrirlo.
 markers.forEach(m=>m.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();editorShop.value=m.dataset.shopId||'';focusEditTarget(editorShop.value);
 },true));
 placeMarkers.forEach(m=>m.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();editorShop.value='lugar:'+(m.dataset.placeId||'');focusEditTarget(editorShop.value);
 },true));

 stage.addEventListener('click',e=>{
   if(e.target.closest('.shop-marker,.place-marker'))return;
   const r=stage.getBoundingClientRect();
   const x=Number(clamp(((e.clientX-r.left)/r.width)*100,0,100).toFixed(2));
   const y=Number(clamp(((e.clientY-r.top)/r.height)*100,0,100).toFixed(2));
   const t=editTarget(editorShop.value);if(!t||!t.el)return;
   // En la vista simple solo se ubican tiendas (y se guardan aparte, en «simple»).
   if(t.kind==='place'&&simple){if(editStatus)editStatus.textContent='Los lugares se ubican en el mapa completo.';return}
   t.data.x=x;t.data.y=y;
   t.el.style.setProperty('--x',`${x}%`);t.el.style.setProperty('--y',`${y}%`);
   if(t.kind==='shop'){
     t.el.dataset.shopX=String(x);t.el.dataset.shopY=String(y);setActive(t.data.id);
     if(simple){t.data.xs=x;t.data.ys=y;movedSimple[t.data.id]={x,y}}
     else{t.data.xf=x;t.data.yf=y;moved[t.data.id]={x,y}}
   }
   else movedPlaces[t.data.id]={x,y};
   markDirty();refreshEditor(editorShop.value);
   if(editStatus)editStatus.textContent='Sin guardar.';
 });

 saveBtn?.addEventListener('click',async()=>{
   if(!pendingCount())return;
   saveBtn.disabled=true;if(editStatus)editStatus.textContent='Guardando…';
   try{
     const res=await fetch(editCfg.api||'api.php',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
       body:JSON.stringify({action:'guardar_posiciones',csrf:editCfg.csrf||'',posiciones:moved,lugares:movedPlaces,simples:movedSimple})});
     const data=await res.json().catch(()=>({ok:false,error:'Respuesta no válida del servidor.'}));
     if(!data.ok)throw new Error(data.error||'No se pudo guardar.');
     [moved,movedPlaces,movedSimple].forEach(o=>Object.keys(o).forEach(k=>delete o[k]));markDirty();
     if(editStatus)editStatus.textContent=`Guardado (${data.guardadas}). Ya lo ven todos.`;
   }catch(err){
     if(editStatus)editStatus.textContent=err.message||'No se pudo guardar.';markDirty();
   }
 });
 addEventListener('beforeunload',e=>{if(pendingCount()){e.preventDefault();e.returnValue=''}});
}

// Arrastrar el plano con el ratón (en el ordenador).
let drag=null,dragMoved=false;
viewport.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('.shop-marker,.place-marker'))return;
 drag={x:e.clientX,y:e.clientY,l:viewport.scrollLeft,t:viewport.scrollTop};dragMoved=false;
});
addEventListener('pointermove',e=>{
 if(!drag)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!dragMoved&&Math.hypot(dx,dy)<5)return;
 dragMoved=true;viewport.classList.add('dragging');
 viewport.scrollLeft=drag.l-dx;viewport.scrollTop=drag.t-dy;
});
addEventListener('pointerup',()=>{drag=null;viewport.classList.remove('dragging')});
// Tras arrastrar, el clic de soltar no cuenta (p. ej. en el editor de posiciones).
viewport.addEventListener('click',e=>{if(dragMoved){e.stopPropagation();e.preventDefault();dragMoved=false}},true);

// Pellizcar con dos dedos acerca o aleja solo el plano, no toda la página.
let pinch=null;
const touchDist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
viewport.addEventListener('touchstart',e=>{
 if(e.touches.length===2){pinch={dist:touchDist(e.touches)||1,zoom};markers.forEach(m=>m.classList.remove('touch-open'))}
},{passive:true});
viewport.addEventListener('touchmove',e=>{
 if(!pinch||e.touches.length!==2)return;
 e.preventDefault();
 const t=e.touches;
 setZoomAt(pinch.zoom*touchDist(t)/pinch.dist,(t[0].clientX+t[1].clientX)/2,(t[0].clientY+t[1].clientY)/2);
},{passive:false});
// Doble toque: acerca donde tocaste; otro doble toque vuelve al plano entero.
let lastTap=0,lastX=0,lastY=0,multi=false;
viewport.addEventListener('touchstart',e=>{if(e.touches.length>1)multi=true},{passive:true});
viewport.addEventListener('touchend',e=>{
 if(e.touches.length<2)pinch=null;
 if(e.touches.length)return;
 const t=e.changedTouches[0],now=Date.now();
 if(multi||e.target.closest('.shop-marker')){multi=false;lastTap=0;return}
 if(now-lastTap<320&&Math.hypot(t.clientX-lastX,t.clientY-lastY)<30){
   e.preventDefault();lastTap=0;
   if(zoom>1.4){setZoomAt(minZoom(),t.clientX,t.clientY)}else setZoomAt(2.2,t.clientX,t.clientY);
 }else{lastTap=now;lastX=t.clientX;lastY=t.clientY}
},{passive:false});
// Ctrl + rueda (o el gesto de pellizco del trackpad) en el ordenador.
viewport.addEventListener('wheel',e=>{
 if(!e.ctrlKey)return;
 e.preventDefault();
 setZoomAt(zoom*Math.exp(-e.deltaY/300),e.clientX,e.clientY);
},{passive:false});

function syncCompact(){board?.classList.toggle('compact',isCompact());if(isCompact()&&zoom<1)zoom=1}

// -------- Vista simple: el mapa anterior con las ubicaciones de siempre --------
const simpleBtn=document.getElementById('simpleToggle');
const SIMPLE_KEY='wd-mapa-vista-simple';
const fullImg={src:image.getAttribute('src'),srcset:image.getAttribute('srcset')||'',sizes:image.getAttribute('sizes')||'',w:image.getAttribute('width'),h:image.getAttribute('height')};
shops.forEach(s=>{s.xf=s.x;s.yf=s.y});
// «simple» se declara arriba (lo usa también el editor).
function positionShopMarkers(){
 markers.forEach(m=>{
   const s=shopById(m.dataset.shopId);if(!s)return;
   m.style.setProperty('--x',`${s.x}%`);m.style.setProperty('--y',`${s.y}%`);
   m.dataset.shopX=String(s.x);m.dataset.shopY=String(s.y);
 });
}
/** Cambia de plano. Devuelve una promesa que se cumple cuando la imagen nueva ya cargó. */
function setSimple(on,remember=true){
 on=!!on&&!!image.dataset.simpleSrc;
 if(remember&&!editMode){try{localStorage.setItem(SIMPLE_KEY,on?'1':'0')}catch{}}
 if(on===simple)return Promise.resolve();
 simple=on;
 board?.classList.toggle('simple-view',on);
 if(simpleBtn){
   simpleBtn.setAttribute('aria-pressed',on?'true':'false');
   simpleBtn.querySelector('span').textContent=on?'Ver todo':'Vista simple';
 }
 if(editLink)editLink.href=on?'?edit=1&vista=simple':'?edit=1';
 if(editMode)syncEditorMode();
 shops.forEach(s=>{
   const xs=Number(s.xs),ys=Number(s.ys);
   s.x=on&&Number.isFinite(xs)?xs:s.xf;s.y=on&&Number.isFinite(ys)?ys:s.yf;
 });
 positionShopMarkers();
 const loaded=new Promise(res=>image.addEventListener('load',res,{once:true}));
 if(on){
   image.removeAttribute('srcset');image.removeAttribute('sizes');
   image.removeAttribute('width');image.removeAttribute('height');
   image.src=image.dataset.simpleSrc;
 }else{
   if(fullImg.srcset)image.setAttribute('srcset',fullImg.srcset);
   if(fullImg.sizes)image.setAttribute('sizes',fullImg.sizes);
   if(fullImg.w)image.setAttribute('width',fullImg.w);
   if(fullImg.h)image.setAttribute('height',fullImg.h);
   image.src=fullImg.src;
 }
 return loaded.then(()=>{
   zoom=clamp(isCompact()?1:zoom,minZoom(),maxZoom());
   updateStageWidth(false);
   if(activeShop&&!isCompact())requestAnimationFrame(()=>centerShop(activeShop,false));
 });
}
simpleBtn?.addEventListener('click',()=>setSimple(!simple));
// En el editor, la vista simple ubica las tiendas sobre el mapa anterior (los lugares quedan fuera).
function syncEditorMode(){
 const mode=document.getElementById('editorMode');
 if(mode)mode.innerHTML=simple
   ?'Ubicando en el <b>mapa anterior</b> (vista simple): solo tiendas. Pulsa «Ver todo» para volver al mapa completo.'
   :'Ubicando en el <b>mapa completo</b>. Con «Vista simple» (arriba del plano) ubicas las tiendas en el mapa anterior.';
 editorShop?.querySelectorAll('option[value^="lugar:"]').forEach(o=>{o.disabled=simple});
 if(simple&&String(editorShop?.value||'').startsWith('lugar:')){editorShop.value=shops[0]?.id||''}
 focusEditTarget(editorShop?.value||'');
}
window.WDMap.setSimple=setSimple;
window.WDMap.isSimple=()=>simple;
let savedSimple=false;
try{savedSimple=localStorage.getItem(SIMPLE_KEY)==='1'}catch{}
// Un enlace a un lugar o distrito (#lugar=, #distrito=) necesita el plano completo.
if(editMode){if(params.get('vista')==='simple')setSimple(true,false)}
else if(savedSimple&&!/^#(lugar|distrito)=/.test(location.hash))setSimple(true,false);

function init(){
 syncCompact();
 if(coarse&&status&&!status.dataset.touched)status.textContent='Toca un sello; doble toque o dos dedos para acercar.';
 zoom=1;
 updateStageWidth(false);
 requestAnimationFrame(()=>{if(activeShop&&!editMode&&!isCompact())centerShop(activeShop,false)});
}
if(image.complete)init();else image.addEventListener('load',init,{once:true});
let rt=0;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{syncCompact();updateStageWidth(true);markers.forEach(m=>{if(m.classList.contains('touch-open'))placeCard(m)})},100)});
})();