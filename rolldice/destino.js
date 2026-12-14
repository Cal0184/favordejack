(()=>{
 const mq=matchMedia('(max-width:819px)');
 const panel=document.getElementById('jack_roll_mode_panel');
 function place(){document.getElementById(mq.matches?'mode-mobile':'mode-desktop').append(panel)}
 place();mq.addEventListener('change',place);
 for(const button of panel.querySelectorAll('button')){
  const sync=()=>button.setAttribute('aria-pressed',String(button.classList.contains('active')));
  sync();new MutationObserver(sync).observe(button,{attributes:true,attributeFilter:['class']});
 }
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 document.querySelectorAll('.jack-right-column [id$="result_left_text_main"]').forEach(total=>{
  new MutationObserver(()=>{
   const digits=total.textContent.trim().length;
   total.style.setProperty('--size',digits>5?'1.25rem':digits>3?'1.8rem':'2.65rem');
   if(!reduced.matches)total.animate([{transform:'scale(.92)',filter:'brightness(1.6)'},{transform:'scale(1.04)'},{transform:'none'}],{duration:350,easing:'ease-out'});
  }).observe(total,{subtree:true,childList:true,characterData:true});
 });
})();
// El selector de animación llama a goToSection incluso sin tirar.
// Mantener el selector de dados a la vista al cambiar esta preferencia.
document.querySelector('.dice_roll_style_selector_container')?.addEventListener('click',()=>{
 if(matchMedia('(max-width:819px)').matches) {
  document.body.classList.remove('jack-roll-open');
 }
});

const animSwitch=document.querySelector('.dice_roll_style_selector_container');
function syncAnimation(){
 const active=window.rollMode==='animation';
 animSwitch.setAttribute('aria-checked',String(active));
 animSwitch.querySelector('.anim-status').textContent=active?'Activada':'Instantánea';
}
new MutationObserver(syncAnimation).observe(document.querySelector('#dice_roll_style_check_box_toggle_animation_history'),{attributes:true,attributeFilter:['class']});
syncAnimation();
// Se guardan únicamente valores ya calculados por el lanzador, nunca HTML.
(()=>{
 const key='favor:historial:v1:'+document.querySelector('[data-historial]').dataset.historial;
 const limit=maxHistorySize+maxExtendedHistorySize;
 const log=document.querySelector('#e_dice_log_container');
 const compact=document.querySelector('#roll_history_element_container');
 let rows=[];
 try{
  const stored=JSON.parse(localStorage.getItem(key)||'[]');
  if(Array.isArray(stored))rows=stored.filter(r=>r&&Number.isSafeInteger(r.n)&&r.n>0&&typeof r.label==='string'&&Number.isFinite(r.total)).slice(0,limit);
 }catch{}
 function render(r,small=false){
  const row=document.createElement('div');
  row.className='jack-past'+(small?' compact':'');
  row.id=(small?'history_element_':'e_dice_log_element_')+r.n;
  const date=document.createElement('time'),total=document.createElement('b'),detail=document.createElement('small');
  date.textContent='#'+r.n+' · '+r.date;
  total.textContent=r.total;detail.textContent=r.detail;
  row.append(date,total,document.createTextNode(r.label),detail);return row;
 }
 if(rows.length){
  rollIndex=rows[0].n;
  log.replaceChildren(...rows.map(r=>render(r)));
  compact.replaceChildren(...rows.slice(0,maxHistorySize).map(r=>render(r,true)));
  const pill=document.querySelector('.jack-last-roll');
  if(pill){pill.hidden=false;pill.querySelector('b').textContent=rows[0].total;pill.querySelector('span').textContent='Ver historial';
   pill.addEventListener('click',()=>{if(rollIndex===initial)requestAnimationFrame(()=>log.scrollIntoView({block:'nearest'}))});
   new MutationObserver(()=>{if(rollIndex===initial&&pill.querySelector('b').textContent!==String(rows[0].total))pill.querySelector('b').textContent=rows[0].total}).observe(pill,{attributes:true,attributeFilter:['hidden']});
  }
 }
 const initial=rollIndex;
 // La tirada anterior se muestra aparte del estado matemático de la siguiente.
 const prior=document.createElement('div');
 prior.className='prior-total';
 if(rows.length){
  const last=rows[0],title=document.createElement('span'),value=document.createElement('b'),label=document.createElement('strong');
  title.textContent='Última tirada';value.textContent=last.total;label.textContent=last.label;
  prior.append(value,title,label);
  document.getElementById('dice_log_container').prepend(prior);
 }
 function keep(label,total,detail){
  if(!rollIndex||rows[0]?.n===rollIndex)return;
  prior.remove();
  rows.unshift({n:rollIndex,date:new Date().toLocaleString('es-CL'),label,total,detail});
  rows.length=Math.min(limit,rows.length);
  try{localStorage.setItem(key,JSON.stringify(rows))}catch{}
  const caption=document.querySelector('.jack-last-roll span');if(caption)caption.textContent='Ver última tirada';
 }
 const basic=window.logFunction;
 window.logFunction=function(...args){
  const result=basic.apply(this,args);
  keep(jackRollLabel(),rollResult[0],jackRollMode==='normal'?rollResult.slice(1).join(' · '):jackRollPairs.map(p=>p.a+'/'+p.b+' → '+p.chosen).join(' · '));
  return result;
 };
 const formula=window.jackAddExpressionHistory;
 window.jackAddExpressionHistory=function(parsed,chosen,comparison){
  const result=formula.apply(this,arguments);
  keep(parsed.normalized+' · '+jackModeLabel(),chosen.total,[jackExpressionBreakdownText(chosen),comparison].filter(Boolean).join(' · '));
  return result;
 };
})();

