
const book=document.querySelector('main'),modal=document.querySelector('dialog'),mobile=matchMedia('(max-aspect-ratio:1/1)'),step=()=>mobile.matches?1:2;
const {entries,choices,posters,dm,csrf,limits}=JSON.parse(document.querySelector('#mem').textContent);
const labels={fecha:'Fecha del acontecimiento',causa:'Causa de muerte o desaparición',mision:'Última misión',epitafio:'Epitafio',palabras:'Últimas palabras',recuerdos:'Recuerdos',historia:'Historia',legado:'Legado'};
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const prev=document.querySelector('#prev'),next=document.querySelector('#next');
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function folio(n){return n<1?'':n>3999?String(n):[[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']].reduce((s,[v,c])=>{const k=Math.floor(n/v);n%=v;return s+c.repeat(k)},'')}
let n=Math.max(0,entries.findIndex(e=>e.id===new URLSearchParams(location.search).get('id'))),x;
function show(html){
 modal.querySelector('div').innerHTML=html;
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
modal.onclick=e=>{if(!e.target.closest('article'))modal.close()};
function info(e){
 const v=e.datos;
 const notes=['causa','mision','recuerdos','historia','legado'].filter(k=>v[k]).map(k=>'<h3>'+labels[k]+'</h3><p>'+esc(v[k])+'</p>').join('');
 show(`<article class="leyenda manuscrito">
 <div class="estampa">${e.src?'<button class="ampliar" aria-label="Ampliar imagen"><img alt="'+esc(e.nombre)+'" src="'+esc(e.src)+'"><span>⤢ Ampliar imagen</span></button>':'<span class="flor">❦</span>'}</div>
 <div class="relato"><small>✦ &nbsp; ${esc(e.tipo)} ${v.fecha?' · '+esc(v.fecha):''} &nbsp; ✦</small>
 <h2>${esc(e.nombre)}</h2>
 ${v.epitafio?'<blockquote>'+esc(v.epitafio)+'</blockquote>':''}
 ${v.palabras?'<h3>Últimas palabras</h3><blockquote>«'+esc(v.palabras)+'»</blockquote>':''}
 ${notes||(!v.epitafio&&!v.palabras?'<p class="vacio">Su nombre perdura en los archivos del gremio.</p>':'')}
 <footer><a href="index.php?character=${encodeURIComponent(e.id)}">Ver expediente</a>${e.can?'<button class="escribir">✒ Editar leyenda</button>':''}</footer></div></article>`);
 const pen=modal.querySelector('.escribir'),zoom=modal.querySelector('.ampliar');
 if(pen)pen.onclick=()=>edit(e);
 if(zoom)zoom.onclick=()=>{show('<img alt="'+esc(e.nombre)+'" src="'+esc(e.src)+'">');modal.querySelector('img').onclick=ev=>{ev.stopPropagation();info(e)}};
}
function choose(){
 const states=[...new Set(choices.map(c=>c.estado))];
 show(`<article class="manuscrito escriba"><small>✦ Archivo del DM ✦</small><h2>Elegir aventurero</h2>
 <input type="search" placeholder="Nombre del personaje o jugador" aria-label="Buscar aventurero">
 <div class="par"><select aria-label="Estado"><option value="">Todos los estados</option>${states.map(s=>'<option>'+esc(s)+'</option>').join('')}</select>
 <select aria-label="Inscripción"><option value="">Todos</option><option value="no">Sin inscribir</option><option value="si">En el Memorial</option></select></div><div class="candidatos"></div></article>`);
 const [search,state,listed]=modal.querySelectorAll('input,select'),list=modal.querySelector('.candidatos');
 const norm=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 function filter(){
  list.replaceChildren();
  for(const c of choices){
   if(!norm(c.nombre+' '+(c.owner||'')).includes(norm(search.value.trim()))||(state.value&&state.value!==c.estado)||(listed.value&&!!c.tipo!==(listed.value==='si')))continue;
   const row=document.createElement('button');
   row.innerHTML='<b>'+esc(c.nombre)+'</b><span>'+esc([c.owner,c.estado,c.tipo?'Inscrito':''].filter(Boolean).join(' · '))+'</span>';
   row.onclick=()=>edit(c);list.append(row);
  }
  if(!list.children.length)list.textContent='No hay coincidencias.';
 }
 search.oninput=state.onchange=listed.onchange=filter;filter();search.focus();
}
function edit(e){
 const field=k=>`<label>${labels[k]}<textarea rows="${limits[k]>400?3:1}" maxlength="${limits[k]}" name="${k}">${esc(e.datos[k])}</textarea></label>`;
 show(`<article class="manuscrito escriba"><small>✦ ${e.tipo?'Editar leyenda':'Inscribir en el Memorial'} ✦</small><h2>${esc(e.nombre)}</h2>
 <form><input type="hidden" name="id" value="${esc(e.id)}">
 ${dm?'<label>Categoría del recuerdo<select name="categoria"><option value="Auto">Según estado oficial</option><option>Muerto</option><option>Desaparecido</option><option>Ascendido</option><option>Legado</option></select></label><small>El estado oficial no cambia.</small>':''}
 ${field('fecha')}${field('epitafio')}
 <details><summary>Cartel del aventurero</summary>
 <select name="coleccion" aria-label="Cartel"><option value="">Conservar actual</option><option value="auto">Detectar por nombre</option>${posters.map(file=>'<option>'+esc(file)+'</option>').join('')}</select>
 <label>Subir otro cartel (hasta 8 MB)<input type="file" name="archivo" accept="image/png,image/jpeg,image/webp"></label><img hidden alt="Vista previa"></details>
 <details><summary>Última misión, causa y últimas palabras</summary>${field('mision')}${field('causa')}${field('palabras')}</details>
 <details><summary>Recuerdos, historia y legado</summary>${field('recuerdos')}${field('historia')}${field('legado')}</details>
 <p role="alert"></p><button type="submit">Guardar recuerdo</button></form></article>`);
 const form=modal.querySelector('form'),f=form.elements,img=form.querySelector('img');
 let temp;modal.onclose=()=>{if(temp)URL.revokeObjectURL(temp)};
 if(dm)f.categoria.value=e.datos.categoria||(e.tipo?'Auto':'Muerto');
 function preview(src){img.hidden=!src;if(src)img.src=src;else img.removeAttribute('src')}
 preview(e.src);
 f.coleccion.onchange=()=>{f.archivo.value='';const v=f.coleccion.value;preview(v==='auto'?'':v?'memorial/'+encodeURIComponent(v):e.src)};
 f.archivo.onchange=()=>{const file=f.archivo.files[0];if(file){f.coleccion.value='';if(temp)URL.revokeObjectURL(temp);temp=URL.createObjectURL(file);preview(temp)}};
 form.onsubmit=async ev=>{
  ev.preventDefault();const b=form.querySelector('[type=submit]');b.disabled=true;
  const data=new FormData(form);data.set('csrf',csrf);data.set('rev',e.rev);
  try{
   const result=await (await fetch('memorial.php',{method:'POST',body:data})).json();
   if(!result.ok)throw Error(result.error);
   location.replace('memorial.php?id='+encodeURIComponent(e.id));
  }catch(err){form.querySelector('p').textContent=err.message;b.disabled=false}
 };
}
if(dm&&choices.length)document.querySelector('#add').onclick=choose;
function draw(){
 n-=n%step();
 document.querySelectorAll('section').forEach((page,j)=>{
  const e=entries[n+j];
  if(!e){page.innerHTML='<div class="blank">❦'+(!entries.length&&!j?'<span>Aún no hay recuerdos inscritos.</span>':'')+'</div>';return}
  page.innerHTML=(e.src?'<button class="poster '+(e.poster?'cartel':'grabado')+'"><img src="'+esc(e.src)+'" alt="Leer leyenda de '+esc(e.nombre)+'"><strong>'+esc(e.nombre)+'</strong></button>':'<button class="blank">'+esc(e.nombre)+'<span>'+esc(e.tipo)+'</span>❦</button>')+
  '<aside><button aria-label="Recuerdos">i</button><small>· '+folio(n+j+1)+' ·</small>'+(e.can?'<button aria-label="Editar"><svg viewBox="0 0 24 24" width="55%" fill="currentColor"><path d="M2 22L17 6 6 15Q5 3 22 2L20 9 15 11 19 11Q15 17 8 17L3 23Z"/></svg></button>':'')+'</aside>';
  const [zoom,note,pen]=page.querySelectorAll('button');
  zoom.onclick=()=>info(e);
  const image=zoom.querySelector('img');
  if(image)image.onerror=()=>{
   if(e.fallback&&e.src!==e.fallback){zoom.className='poster grabado';e.poster=false;image.src=e.src=e.fallback;return}
   e.src='';zoom.className='blank';zoom.textContent=e.nombre;
  };
  note.onclick=()=>info(e);
  if(pen){pen.title='Editar leyenda';pen.onclick=()=>edit(e)}
 });
 prev.hidden=n===0;next.hidden=n+step()>=entries.length;
}
// Paso de página V4: una hoja real con dos caras (anverso = página que se va,
// reverso = página que llega) que gira sobre el lomo, con sombras que se mueven.
let turning=null;
function face(page,idx,full){
 const sheet=document.createElement('div');
 sheet.className='leaf';sheet.inert=true;
 sheet.style.backgroundPosition=full||idx?'right':'left';
 sheet.style.left=full?'0':idx?'50%':'0';
 sheet.style.transformOrigin=full?'left':idx?'left':'right';
 if(!full&&!idx)sheet.classList.add('lomo-der');
 for(const child of page.children)sheet.append(child.cloneNode(true));
 const shade=document.createElement('i');shade.className='sombra-hoja';sheet.append(shade);
 return sheet;
}
function move(d){
 const dest=n+d*step();
 if(dest<0||dest>=entries.length)return;
 if(turning)turning();
 const pages=[...book.querySelectorAll('section')];
 const single=mobile.matches,side=d>0?1:0;
 // Copias de lo que se ve ahora, antes de dibujar las páginas nuevas.
 const front=face(pages[single?0:side],side,single);
 const rest=single?null:face(pages[1-side],1-side,false);
 const old=single?face(pages[0],0,true):null;
 n=dest;draw();
 if(reduce)return;
 const back=single?null:face(pages[1-side],1-side,false);
 const sheet=document.createElement('div');sheet.className='hoja';sheet.inert=true;
 const cast=document.createElement('div');cast.className='sombra-mesa';
 if(single){cast.style.left='0';cast.style.width='100%'}else{cast.style.left=side?'50%':'0';if(!side)cast.classList.add('izq')}
 const time=single?720:980,ease='cubic-bezier(.42,.02,.3,1)',parts=[];
 const finish=()=>{parts.forEach(a=>a.cancel());[sheet,cast,rest,old].forEach(el=>el?.remove());turning=null};
 if(single){
  // En móvil (una sola página): la hoja vieja se levanta y se va por el lomo (prev: la nueva entra).
  sheet.style.transformOrigin='0 50%';
  if(d>0){
   sheet.append(front);
   book.append(cast,sheet);
  }else{
   sheet.append(face(pages[0],0,true));
   book.append(old,cast,sheet);
  }
  const out=[{transform:'rotateY(0)'},{transform:'rotateY(-62deg) skewY(-2deg)',offset:.45},{transform:'rotateY(-178deg)'}];
  parts.push(sheet.animate(d>0?out:[...out].reverse(),{duration:time,easing:ease,fill:'both'}));
 }else{
  // Escritorio: la hoja gira 180° alrededor del lomo, llevando la página vieja por delante
  // y descubriendo la nueva por detrás. La página del otro lado se queda quieta hasta que la hoja cae.
  back.classList.add('reverso');back.style.transform='rotateY('+(side?180:-180)+'deg)';
  sheet.append(front,back);
  book.append(rest,cast,sheet);
  const sign=side?-1:1;
  parts.push(sheet.animate([
   {transform:'rotateY(0) translateZ(0)'},
   {transform:'rotateY('+sign*55+'deg) translateZ(18px) skewY('+(-sign*1.5)+'deg)',offset:.35},
   {transform:'rotateY('+sign*125+'deg) translateZ(18px) skewY('+(sign*1.5)+'deg)',offset:.68},
   {transform:'rotateY('+sign*180+'deg) translateZ(0)'}
  ],{duration:time,easing:ease,fill:'both'}));
  parts.push(front.querySelector('.sombra-hoja').animate([{opacity:0},{opacity:.55,offset:.5},{opacity:.55}],{duration:time,easing:ease,fill:'both'}));
  parts.push(back.querySelector('.sombra-hoja').animate([{opacity:.55},{opacity:.55,offset:.5},{opacity:0}],{duration:time,easing:ease,fill:'both'}));
 }
 parts.push(cast.animate([{opacity:0},{opacity:.6,offset:.3},{opacity:0}],{duration:time,easing:ease,fill:'both'}));
 parts[0].onfinish=finish;
 turning=finish;
}
prev.onclick=()=>move(-1);next.onclick=()=>move(1);mobile.onchange=draw;
onkeydown=e=>{if(!modal.open&&['ArrowLeft','ArrowRight'].includes(e.key))move(e.key==='ArrowLeft'?-1:1)};
book.ontouchstart=e=>x=e.touches[0].clientX;book.ontouchend=e=>{let delta=x-e.changedTouches[0].clientX;if(Math.abs(delta)>48)move(Math.sign(delta))};
draw();
function abrirTomo(){
 if(reduce||location.search)return;
 let c=document.createElement('div');c.className='cover';c.innerHTML='<svg viewBox="0 0 100 100" fill="currentColor"><path d="M50 8Q24 40 50 40Q72 40 50 8M39 44H61V76H39ZM23 78H77L67 85H33ZM16 33L22 39 16 45 10 39ZM84 33L90 39 84 45 78 39Z"/></svg>' ;c.style.pointerEvents='none';book.append(c);
 if(!mobile.matches)book.animate([{clipPath:'inset(0 0 0 50%)',translate:'-25% 0'},{clipPath:'inset(0 0 0 50%)',offset:.38},{clipPath:'inset(0)',translate:'0 0'}],1150);
 c.animate([{transform:'rotateY(0)'},{transform:'rotateY(0)',offset:.22},{transform:'rotateY(-175deg)',opacity:0}],1150).onfinish=()=>c.remove()
}
// Pantalla de carga: una vela encendida mientras llegan el fondo y los carteles.
// Se retira cuando todo cargó (o a los 5 s como mucho) y entonces se abre el tomo.
(function(){
 const veil=document.querySelector('#carga');
 if(!veil){abrirTomo();return}
 let done=false;
 const listo=()=>{
  if(done)return;done=true;
  veil.classList.add('fuera');
  setTimeout(()=>{veil.remove();abrirTomo()},reduce?0:650);
 };
 if(document.readyState==='complete')setTimeout(listo,reduce?0:500);
 else addEventListener('load',()=>setTimeout(listo,reduce?0:350),{once:true});
 setTimeout(listo,5000);
})();
// Polvo dorado que flota a la luz de las velas (se detiene si la pestaña no se ve).
(function(){
 const canvas=document.querySelector('.ambiente canvas');
 if(!canvas||reduce)return;
 const ctx=canvas.getContext('2d');let w,h,motes=[];
 const size=()=>{const r=Math.min(devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=w*r;canvas.height=h*r;ctx.setTransform(r,0,0,r,0,0)};
 const nuevo=y=>({x:Math.random()*w,y:y??h+10,r:.6+Math.random()*1.8,v:.12+Math.random()*.35,s:Math.random()*6.28,a:.25+Math.random()*.5});
 size();addEventListener('resize',size);
 for(let i=0;i<Math.round(Math.min(60,w/22));i++)motes.push(nuevo(Math.random()*h));
 function frame(t){
  ctx.clearRect(0,0,w,h);
  for(const m of motes){
   m.y-=m.v;m.x+=Math.sin(t/2400+m.s)*.25;
   if(m.y<-10)Object.assign(m,nuevo());
   const glow=m.a*(.65+.35*Math.sin(t/700+m.s));
   ctx.beginPath();ctx.fillStyle='rgba(255,206,128,'+glow.toFixed(3)+')';ctx.shadowColor='rgba(255,170,70,.8)';ctx.shadowBlur=6;
   ctx.arc(m.x,m.y,m.r,0,6.283);ctx.fill();
  }
  if(!document.hidden)requestAnimationFrame(frame);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestAnimationFrame(frame)});
 requestAnimationFrame(frame);
})();
