import {groups,labels,long,identify,lines} from './campos.js?v=2';
const $=id=>document.getElementById(id), form=$('uploadForm'),input=$('fileInput'),drop=$('drop');
const base=new URL('.',import.meta.url).href;
let documentPDF,page=1,serial=0,renderId=0,worker=null,dirty=new Set(), busy=false;
const controls=new Map();
for(const [title,group] of Object.entries(groups)){
 const box=document.createElement('details'),heading=document.createElement('summary'),grid=document.createElement('div');
 box.open=['Personaje','Características','Combate'].includes(title);
 grid.className='read-grid'+(title==='Características'?' scores':'');
 box.append(heading,grid);$('editor').append(box);
 for(const [key,name] of Object.entries(group)){
  const label=document.createElement('label'),field=document.createElement(long.has(key)?'textarea':'input'),small=document.createElement('small');
  label.append(name,field,small);grid.append(label);
  field.placeholder=key==='ClassLevel'?'Ej. Bardo 5':'—';field.autocomplete='off';
  if(long.has(key)){label.className='wide';field.rows=4}
  if(key.endsWith('score'))Object.assign(field,{type:'number',min:1,max:30});
  field.maxLength=long.has(key)?60000:key==='Age'?50:key==='Race'?100:150;field.id='read-'+key;
  field.oninvalid=()=>{box.open=true};
  field.oninput=()=>{field.setCustomValidity('');dirty.add(key);small.textContent='Editado';counts()};
  controls.set(key,{field,small});
 }
 function count(){const keys=Object.keys(group);heading.textContent=title+'   ·   '+keys.filter(k=>controls.get(k).field.value.trim()).length+'/'+keys.length}
 box.update=count;count();
}
function counts(){
 for(const box of $('editor').children)box.update();
 const count=[...controls.values()].filter(c=>c.field.value.trim()).length;
 $('total').textContent=count?count+' datos para revisar':'Sin coincidencias. Escribe los datos o prueba el OCR.';
 const named=controls.get('CharacterName').field.value.trim();
 $('next').disabled=busy||!named;
 $('hint').textContent=named?'Revisa los datos de '+named+' antes de comparar.':'Indica el nombre para seguir.';
}
function populate(result,fill=false){
 for(const [key,{field,small}] of controls){
  if(dirty.has(key)||(fill&&field.value))continue;
  field.value=result.data[key]||'';
  if(field.value.length>field.maxLength)field.setCustomValidity('Acorta el campo a '+field.maxLength+' caracteres.');
  else field.setCustomValidity('');
  small.textContent=field.value?result.sources[key]:'';
 }
 counts();
}
function status(msg){$('status').textContent=msg}
function working(flag){
 busy=flag;$('spin').hidden=!flag;$('scan').disabled=flag||!documentPDF;
 $('reader').setAttribute('aria-busy',String(flag));counts()
}
async function draw(n){
 const id=++renderId;page=n;
 $('pageNo').textContent=n+' / '+documentPDF.numPages;
 $('prev').disabled=n===1;$('following').disabled=n===documentPDF.numPages;
 const p=await documentPDF.getPage(n);
 const c=await raster(p,1150);
 if(id===renderId)$('view').replaceChildren(c)
}
async function raster(p,size){
 const v=p.getViewport({scale:1}),s=size/Math.max(v.width,v.height);
 const viewport=p.getViewport({scale:s}),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
 return canvas;
}
async function scan(p,number,ticket){
 const active=()=>ticket===serial;
 status('Preparando reconocimiento en español e inglés…');
 if(!active())throw Error();
 if(!worker){
  if(!window.Tesseract)await new Promise((ok,fail)=>{
   const s=document.createElement('script');s.src=base+'tesseract.min.js';s.onload=ok;s.onerror=fail;document.head.append(s)
  });
  if(!active())throw Error();
  const w=await Tesseract.createWorker(['spa','eng'],1,{
   workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base,langPath:base,cacheMethod:'none',
   logger:m=>{if(active()&&m.status==='recognizing text')status('OCR · Página '+currentScan+' de '+documentPDF.numPages+' · '+Math.round(m.progress*100)+' %')}
  });
  if(!active()){w.terminate();throw Error()}
  worker=w;
  await w.setParameters({tessedit_pageseg_mode:'11'});
 }
 currentScan=number;
 const canvas=await raster(p,2300);
 if(!active())throw Error();
 const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true});
 canvas.width=0;
 const source='OCR · p. '+number;
 const cells=[];
 for(const b of data.blocks||[])for(const para of b.paragraphs)for(const line of para.lines){
  const {x0,x1,y0,y1}=line.bbox;
  cells.push({x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,h:y1-y0,t:line.text.trim()})
 }
 return cells.length?lines(cells,source):data.text.split('\n').map(text=>({text,source}));
}
let currentScan=1;
function stop(){
 serial++;renderId++;worker?.terminate();worker=null;
 documentPDF?.destroy();documentPDF=null;dirty.clear();populate({data:{}});
 $('view').replaceChildren();$('review').hidden=true;$('transcript').value='';
 $('reset').hidden=true;status('');working(false);drop.hidden=false;
}
$('changePDF').onclick=()=>{stop();input.value=''};
async function read(force=false){
 const file=input.files[0];if(!file)return;
 if(!force)stop();
 const ticket=++serial;
 if(file.size>15*1024*1024||!file.name.toLowerCase().endsWith('.pdf')){status('Elige un PDF de hasta 15 MB.');input.value='';return}
 drop.hidden=true;$('reset').hidden=false;$('filename').textContent=file.name;
 working(true);status('Abriendo el documento…');
 let rows=[],fields={},note='',ocr=0,usable=false;
 try{
  const pdf=await import('./pdf.js');
  if(ticket!==serial)return;
  pdf.GlobalWorkerOptions.workerSrc=base+'pdf.worker.js';
  if(!force){
   const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,enableXfa:false,useSystemFonts:true}).promise;
   if(ticket!==serial){doc.destroy();return}
   documentPDF=doc;
   await draw(1);
  }
  usable=true;
  fields=await documentPDF.getFieldObjects().catch(()=>null)||{};
  if(ticket!==serial)return;
  const structured=Object.keys(identify([],fields).data).length>=3;
  const limit=Math.min(documentPDF.numPages,10);
  for(let n=1;n<=limit;n++){
   if(ticket!==serial)return;
   const p=await documentPDF.getPage(n),v=p.getViewport({scale:1});
   status('Leyendo página '+n+' de '+limit+'…');
   const text=await p.getTextContent();
   const cells=text.items.filter(i=>i.str?.trim()).slice(0,8000).map(i=>{
    const [x,y]=v.convertToViewportPoint(i.transform[4],i.transform[5]);
    return {x:x+i.width/2,y,w:i.width,h:i.height||10,t:i.str.trim()}
   });
   if(ticket!==serial)return;
   const pageRows=lines(cells,'PDF · p. '+n);
   const sparse=cells.map(c=>c.t).join('').length<55;
   if(force||(!structured&&sparse&&Object.keys(identify(pageRows).data).length<2)){
    try{rows.push(...await scan(p,n,ticket));ocr++}
    catch{note='No se pudo completar el OCR. Revisa el texto y completa lo que falta.'}
   }
   if(!force)rows.push(...pageRows);
  }
  if(documentPDF.numPages>limit)note+=' Se analizaron las primeras 10 páginas.';
 }catch(e){
  if(ticket!==serial)return;
  if(!usable&&['PasswordException','InvalidPDFException'].includes(e.name)){
   stop();input.value='';status('PDF protegido o ilegible. Guarda una copia sin contraseña e inténtalo otra vez.');return
  }
  note='Lectura parcial. Puedes completar los campos o pegar el texto.';
 }finally{
  if(ticket===serial){worker?.terminate();worker=null;working(false)}
 }
 if(ticket!==serial)return;
 const result=identify(rows,fields);
 $('transcript').value=rows.map(r=>r.text).join('\n').slice(0,160000);
 populate(result,force);
 $('review').hidden=false;
 if(innerWidth<=780&&!force)$('total').scrollIntoView({block:'center'});
 status([Object.keys(fields).length?'Formulario':'',ocr?ocr+' pág. con OCR':rows.length?'Texto del PDF':'',note].filter(Boolean).join(' · '));
}
$('scan').onclick=()=>read(true);
$('prev').onclick=()=>draw(page-1);$('following').onclick=()=>draw(page+1);
$('zoom').onclick=()=>$('view').classList.toggle('zoom');
$('parse').onclick=()=>{populate(identify($('transcript').value.split('\n').map(text=>({text,source:'Texto pegado'}))),true);status('Se completaron los campos disponibles. Revisa el resultado.')};
input.onchange=()=>read();
drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};
drop.ondragleave=()=>drop.classList.remove('drag');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');if(e.dataTransfer.files.length){input.files=e.dataTransfer.files;read()}};
form.onsubmit=e=>{
 if(busy||$('next').disabled){e.preventDefault();return}
 const payload={};
 for(const [key,{field}] of controls)if(field.value.trim()||dirty.has(key))payload[key]=field.value.trim();
 const json=JSON.stringify(payload);
 if(new Blob([json]).size>196608){e.preventDefault();status('Acorta los textos antes de comparar.');$('status').scrollIntoView();return}
 $('recognized').value=json;$('next').disabled=true;status('Preparando comparación…');
};
window.addEventListener('pageshow',e=>{if(e.persisted){working(false);status('Revisa los valores antes de continuar.')}});
$('fallback').hidden=true;
