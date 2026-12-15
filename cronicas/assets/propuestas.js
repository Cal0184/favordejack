(()=>{
'use strict';
const {csrf,admin,base,timelines}=window.CRONICAS;
const open=document.querySelector('#proponer');
if(!open)return;
const modal=document.createElement('dialog');
modal.id='sugerencias';
modal.innerHTML='<button class="btn" aria-label="Cerrar">×</button><h2></h2><div></div><p role="alert"></p>';
document.body.append(modal);
modal.querySelector('button').onclick=()=>modal.close();
modal.addEventListener('keydown',e=>e.stopPropagation());
const body=modal.querySelector('div'),title=modal.querySelector('h2'),msg=modal.querySelector('p');
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let known={},items=[];
async function request(action,data=new FormData()){
 data.set('csrf',csrf);data.set('action',action);
 const r=await fetch('api.php',{method:'POST',body:data});
 const result=await r.json();
 if(!result.ok)throw Error(result.error);
 return result;
}
function list(history=false){
 if(!admin)return;
 msg.textContent='';
 title.textContent=history?'Historial de sugerencias':'Sugerencias pendientes';
 body.innerHTML='<button class="btn" id="nueva">Sugerir acontecimiento</button> <button class="btn" id="historial">'+(history?'Ver pendientes':'Ver historial')+'</button>';
 body.querySelector('#nueva').onclick=()=>form();
 body.querySelector('#historial').onclick=()=>list(!history);
 const rows=items.filter(i=>history?i.status!=='Pendiente':i.status==='Pendiente');
 if(!rows.length)body.insertAdjacentHTML('beforeend','<p>No hay sugerencias para mostrar.</p>');
 for(const p of rows){
  const row=document.createElement('article');
  row.innerHTML='<b>'+esc(p.event.name)+'</b> · '+esc(p.event.year)+'<p>'+esc(p.status)+' · '+esc(p.by)+'</p>';
  if(history){
   row.innerHTML+='<details><summary>Leer propuesta</summary><p>'+esc(p.event.when)+'</p><p>'+esc(p.event.summary)+'</p><p>'+esc(p.event.characters.map(c=>known[c.id]||c.name||c.id).join(', '))+'</p><p>'+esc(p.event.notes)+'</p><p>'+esc(p.reason)+'</p></details>';
  }else{
   const review=document.createElement('button');review.className='btn';review.textContent='Revisar';review.onclick=()=>form(p);row.append(review);
  }
  body.append(row);
 }
 modal.scrollTop=0;
}
function picker(f,chars){
 const selected=new Set(chars.filter(c=>c.id).map(c=>String(c.id)));
 const search=f.querySelector('#buscar-pj'),filter=f.querySelector('#filtro-pj'),results=f.querySelector('#resultados-pj'),tags=f.querySelector('#elegidos');
 const normalize=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function render(){
  const query=normalize(search.value);
  tags.replaceChildren();results.replaceChildren();
  for(const id of selected){
   const el=document.createElement('button');el.type='button';el.textContent=(known[id]||id)+' ×';el.onclick=()=>{selected.delete(id);render()};tags.append(el);
  }
  for(const [id,name] of Object.entries(known)){
   if(!normalize(name).includes(query)||(filter.value==='selected'&&!selected.has(id))||(filter.value==='free'&&selected.has(id)))continue;
   const label=document.createElement('label'),box=document.createElement('input');
   box.type='checkbox';box.value=id;box.checked=selected.has(id);
   box.onchange=()=>{const y=results.scrollTop;box.checked?selected.add(id):selected.delete(id);render();results.scrollTop=y;[...results.querySelectorAll('input')].find(i=>i.value===id)?.focus({preventScroll:true})};
   label.append(box,document.createTextNode(' '+name));results.append(label);
  }
  if(!results.childElementCount)results.textContent='Sin coincidencias';
 }
 search.oninput=filter.onchange=render;
 search.onkeydown=ev=>{if(ev.key==='Enter')ev.preventDefault()};
 render();return selected;
}
async function load(newForm=false){
 msg.textContent='';title.textContent='Consultando el archivo…';body.replaceChildren();
 if(!modal.open)modal.showModal();
 try{
  ({items,known}=await request('proposals'));
  if(newForm)form();else list();
 }catch(e){msg.textContent=e.message}
}
open.onclick=()=>load(!admin);
function form(p){
 const e=p?.event||{},chars=e.characters||[];
 title.textContent=p?'Revisar acontecimiento':'Sugerir acontecimiento';
 msg.textContent='';
 body.innerHTML=`${admin?'<button class="btn" type="button" id="pendientes">Ver pendientes</button>':''}
 <form><label>Título<input name="name" required maxlength="140" value="${esc(e.name)}"></label>
 <div class="fecha"><label>Año<input name="year" type="number" required min="-1000000" max="1000000" placeholder="1492" value="${esc(e.year)}"></label>
 <label>Día y mes (opcional)<input name="when" maxlength="100" placeholder="14 de Mirtul" value="${esc(e.when)}"></label></div>
 <label>¿Qué ocurrió?<textarea name="summary" required rows="3" maxlength="7800">${esc(e.summary)}</textarea></label>
 <fieldset><legend>Personajes involucrados</legend>
 <div class="filtros"><input id="buscar-pj" type="search" aria-label="Buscar personaje" placeholder="Buscar por nombre…"><select id="filtro-pj" aria-label="Filtrar personajes"><option value="">Todos</option><option value="selected">Elegidos</option><option value="free">Sin elegir</option></select></div>
 <div id="elegidos"></div><div id="resultados-pj"></div></fieldset>
 <details ${p?'open':''}><summary>Imagen, otros nombres y notas</summary>
 <label>Otros nombres, separados por comas<input name="others" maxlength="1000" value="${esc(chars.filter(c=>!c.id).map(c=>c.name).join(', '))}"></label>
 ${e.image?'<img alt="Imagen propuesta" src="'+esc(base+e.image)+'"><label><input type="checkbox" name="removeImage"> Retirar imagen</label>':''}
 <label>Imagen opcional · hasta 8 MB<input type="file" name="file" accept="image/jpeg,image/webp,image/png,image/gif"></label>
 <label>Información adicional para el administrador<textarea name="notes" maxlength="2000">${esc(e.notes)}</textarea></label></details>
 ${p?`<label>Línea temporal<select name="timelineId">${timelines.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===e.timelineId?'selected':'')+'>'+esc(t.name)+'</option>').join('')}</select></label>
 <label>Motivo de rechazo opcional<input name="reason" maxlength="600"></label>
 <button class="btn" value="approve">Aprobar y publicar</button> <button class="btn" formnovalidate value="reject">Rechazar</button>`:'<button class="btn" value="propose">Enviar sugerencia</button>'}
 </form>`;
 modal.scrollTop=0;
 if(admin)body.querySelector('#pendientes').onclick=()=>{msg.textContent='';list()};
 const f=body.querySelector('form');
 const selected=picker(f,chars);
 f.onsubmit=async ev=>{
  ev.preventDefault();
  const action=ev.submitter?.value;
  if(action==='approve'&&!confirm('¿Publicar este acontecimiento en la línea oficial?'))return;
  if(!action||f.dataset.busy)return;
  const data=new FormData(f);
  data.set('id',p?.id||'');
  const chars=[...selected].map(id=>({id}));
  data.get('others').split(',').map(n=>n.trim()).filter(Boolean).forEach(name=>chars.push({name}));
  data.set('characters',JSON.stringify(chars));
  f.dataset.busy='1';msg.textContent='Guardando…';
  try{
   await request(action,data);
   if(action==='approve'){location.reload();return}
   if(admin)await load();
   else{
    msg.textContent='';title.textContent='Sugerencia enviada';
    body.innerHTML='<p>El editor la revisará antes de incorporarla a las Crónicas.</p><button type="button" class="btn" id="listo">Cerrar</button>';
    body.querySelector('#listo').onclick=()=>modal.close();
    modal.scrollTop=0;
   }
  }catch(err){msg.textContent=err.message;delete f.dataset.busy}
 };
}
})();
