// Etiquetas explícitas y posiciones de la hoja. Un modificador nunca es una puntuación.
export const groups = {
 'Personaje':{CharacterName:'Nombre del personaje',ClassLevel:'Clase y nivel',Race:'Raza o especie',Background:'Trasfondo',Alignment:'Alineamiento',PlayerName:'Jugador'},
 'Características':{STRscore:'Fuerza',DEXscore:'Destreza',CONscore:'Constitución',INTscore:'Inteligencia',WISscore:'Sabiduría',CHAscore:'Carisma'},
 'Combate':{AC:'Clase de armadura',HPMax:'PG máximos',CurrentHP:'PG actuales',TempHP:'PG temporales',Init:'Iniciativa',Speed:'Velocidad',ProfBonus:'Bonif. de competencia',PWP:'Percepción pasiva',HitDiceTotal:'Dados de golpe',ExperiencePoints:'Experiencia'},
 'Apariencia':{Age:'Edad',Height:'Altura',Weight:'Peso',Hair:'Pelo',Eyes:'Ojos',Skin:'Piel'},
 'Historia y rasgos':{Backstory:'Historia del personaje',PersonalityTraits:'Rasgos de personalidad',Ideals:'Ideales',Bonds:'Vínculos',Flaws:'Defectos',FeaturesTraits:'Rasgos y atributos',ProfsLangs:'Competencias e idiomas',Allies:'Aliados'},
 'Equipo y tesoro':{Equipment:'Equipo',Treasure:'Tesoro',ArmorWorn:'Armadura equipada',Attack1:'Ataque 1',Attack2:'Ataque 2',Attack3:'Ataque 3'},
 'Habilidades':{Acrobatics:'Acrobacias',Athletics:'Atletismo',Arcana:'Conocimiento arcano',Deception:'Engaño',History:'Historia',Performance:'Interpretación',Intimidation:'Intimidación',Investigation:'Investigación',SleightofHand:'Juego de manos',Medicine:'Medicina',Nature:'Naturaleza',Perception:'Percepción',Insight:'Perspicacia',Persuasion:'Persuasión',Religion:'Religión',Stealth:'Sigilo',Survival:'Supervivencia',AnHan:'Trato con animales'}
};
export const labels=Object.assign({},...Object.values(groups));
// PG temporales también es de varias líneas: hay quien apunta ahí lo que da cada conjuro de vida temporal.
export const long=new Set([...Object.keys(groups['Historia y rasgos']),'Equipment','Treasure','TempHP']);
const other={
 CharacterName:'nombre|nombre de personaje|character name|personaje|name',ClassLevel:'clase|class|class & level|class and level|class level|clase / nivel|clase nivel',Level:'nivel|level|lvl|nv',
 PlayerName:'nombre del jugador|nombre de jugador|player name|player',Race:'especie|raza|species|race|linaje',Alignment:'alignment',Background:'background',
 STRscore:'fue|str|strength',DEXscore:'des|dex|dexterity',CONscore:'con|constitution',INTscore:'int|intelligence',WISscore:'sab|wis|wisdom',CHAscore:'car|cha|charisma',
 AC:'ca|ac|armor class|clase de armadura ca',HPMax:'max hp|hp max|pg max|hit point maximum|maximum hit points|puntos de golpe maximos|maximo de puntos de golpe|puntos de vida maximos|pg|hp|puntos de golpe',
 CurrentHP:'current hp|current hit points|puntos de golpe actuales',TempHP:'temporary hit points|temp hp',Speed:'speed',Init:'initiative',PWP:'passive perception|sabiduria pasiva',ProfBonus:'proficiency bonus|bonificador de competencia|bono de competencia',HitDiceTotal:'hit dice',ExperiencePoints:'experience points|puntos de experiencia|xp',
 Age:'age',Height:'height|estatura',Weight:'weight',Hair:'cabello|hair',Skin:'skin',Eyes:'eyes',
 Backstory:'biografia|historia personal|backstory|character backstory',FeaturesTraits:'features & traits|rasgos y caracteristicas',ProfsLangs:'languages|idiomas|other proficiencies & languages',PersonalityTraits:'personality traits',Ideals:'ideals',Bonds:'bonds',Flaws:'flaws',Allies:'allies & organizations|aliados y organizaciones',
 Equipment:'equipment|equipamiento|inventario',Treasure:'treasure',ArmorWorn:'armor worn',SleightofHand:'sleight of hand',AnHan:'animal handling'
};
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const dict=new Map();
for(const key of [...Object.keys(labels),'Level']){
 for(const alias of [labels[key],key,...(other[key]||'').split('|')])if(alias)dict.set(fold(alias),key);
}
const match=new RegExp('(?:^|[\\s|;,•])('+[...dict.keys()].sort((a,b)=>b.length-a.length).join('|').replaceAll('.','\\.')+')(?=$|[\\s:：=|;,.–-])','g');
const skills=new Set(Object.keys(groups.Habilidades));
const numeric=new Set(['AC','HPMax','TempHP','CurrentHP','PWP','Level','Init','ProfBonus',...skills]);
function clean(key,val){
 const v=val.replace(/^[\s:：=|•.]+|[\s|;•,]+$/g,'').trim();
 if(!v||dict.has(fold(v)))return '';
 if(key.endsWith('score')){
  const n=v.match(/^(?:[+-]\d+\s+)?(\d{1,2})(?!\d)/)?.[1];
  return +n>=1&&+n<=30?n:'';
 }
 if(numeric.has(key)){
  const n=v.match(/^(?:\([a-z]{3}\)\s*)?([+-]?\d{1,4})(?!\d)/i)?.[1];
  if(!n||key==='Level'&&(+n<1||+n>30))return '';
  return n;
 }
 if(key==='Age'||key==='Height'||key==='Speed'||key==='Weight'||key==='ExperiencePoints')return /\d/.test(v)&&v.length<=36?v:'';
 return v.length<=(long.has(key)?60000:120)&&/\p{L}/u.test(v)?v:'';
}
export function identify(rows,fields={}){
 const data={},sources={},rank={};
 function put(k,v,source,priority){
  if(!v||rank[k]>=priority)return;
  data[k]=v;sources[k]=source;rank[k]=priority;
 }
 for(const [name,list] of Object.entries(fields)){
  const raw=name.split('.').pop().trim(), key=dict.get(fold(raw));
  const value=list.find(x=>typeof x.value==='string'&&x.value.trim())?.value;
  if(key&&value&&value!=='Off'){
   const native=key===raw&&!key.endsWith('score');
   put(key,native?value.trim():clean(key,value),'Formulario',native||raw===key?6:5);
  }
 }
 // Las secciones de texto libre pueden abarcar varias líneas consecutivas.
 let block=null,pending=null;
 for(const row of rows){
  const text=row.text.normalize('NFC').replace(/[−]/g,'-').replace(/\s+/g,' ').trim();
  const hits=[...fold(text).matchAll(match)];
  if(pending&&pending.source===row.source&&!hits.length&&!text.includes('|')){
   put(pending.key,clean(pending.key,text),row.source,2);
  }
  pending=null;
  if(block&&block.source===row.source&&!hits.length&&text&&!text.includes('|')&&text.length<500&&block.lines<30){
   if(data[block.key]&&sources[block.key]===row.source&&rank[block.key]<5)data[block.key]+='\n'+text;
   else put(block.key,text,row.source,2);
   block.lines++;continue;
  }
  block=null;
  for(const [i,m] of hits.entries()){
   const key=dict.get(m[1]), end=m.index+m[0].length;
   let rest=text.slice(end,hits[i+1]?.index).trim();
   if(key==='History'&&/^[:=]\s*\p{L}/u.test(rest)){put('Backstory',clean('Backstory',rest),row.source,3);continue}
   if(key==='ClassLevel'&&/^(y|and|&|\/)$/i.test(rest))continue;
   // Las preposiciones y los nombres comunes dentro de la prosa no son etiquetas.
   if(m.index>0&&i===0&&!/^[:=]/.test(rest)&&!numeric.has(key)&&!key.endsWith('score'))continue;
   if(key==='CharacterName'&&/^(de|del|bonif|ataque|attack|atk)\b/i.test(rest))continue;
   if(long.has(key)&&hits.length>1&&/^:/.test(rest)&&!text.includes('|'))rest=text.slice(end);
   if(long.has(key)&&hits.length===1&&!text.includes('|')&&(!rest||/^:/.test(rest)))block={source:row.source,key,lines:0};
   if(!row.cells&&!long.has(key)&&hits.length===1&&m.index===0&&/^[:=]?$/.test(rest))pending={key,source:row.source};
   let value=clean(key,rest);
   if(!value&&hits.length===1&&(numeric.has(key)||key.endsWith('score')))value=clean(key,text.slice(0,m.index));
   put(key,value,row.source,/^[:=]/.test(rest)?4:3);
   if(long.has(key)&&value)break;
  }
 }
 // En las fichas impresas los rótulos suelen ir debajo del dato.
 for(const cell of rows.flatMap(r=>r.cells||[])){
  const k=dict.get(fold(cell.t.replace(/:$/,'').trim()));
  if(!k||data[k]||long.has(k)||skills.has(k)||rank.CharacterName>=5&&rank.ClassLevel>=5)continue;
  const near=rows.filter(r=>r.source===cell.source&&Math.abs(r.y-cell.y)>cell.h*.55&&Math.abs(r.y-cell.y)<cell.h*(k.endsWith('score')?7:3.7))
   .flatMap(r=>r.cells).filter(c=>Math.abs(c.x-cell.x)<Math.max(cell.w*.6,cell.h*2.3)&&!dict.has(fold(c.t))&&!/[:=]/.test(c.t))
   .sort((a,b)=>distance(a)-distance(b));
  function distance(c){return Math.abs(c.y-cell.y)+Math.abs(c.x-cell.x)+(c.y>cell.y&&!k.endsWith('score')?cell.h:0)}
  for(const c of near){
   const v=clean(k,c.t);
   if(v){put(k,v,cell.source+' · posición',1);break}
  }
 }
 if(data.Level&&!/\d/.test(data.ClassLevel||'')){
  data.ClassLevel=((data.ClassLevel||'')+' '+data.Level).trim();sources.ClassLevel ||= sources.Level;
 }
 delete data.Level;
 return {data,sources};
}
export function lines(cells,source){
 const rows=[];
 for(const c of cells.sort((a,b)=>a.y-b.y)){
  let r=rows.at(-1);
  if(!r||Math.abs(r.y-c.y)>Math.max(2,c.h*.44))rows.push(r={y:c.y,cells:[],source});
  r.cells.push({...c,source});
 }
 for(const row of rows){
  const parts=[];
  for(const c of row.cells.sort((a,b)=>a.x-b.x)){
   const last=parts.at(-1),gap=last?c.x-c.w/2-last.x-last.w/2:Infinity;
   if(last&&gap<c.h*.72&&gap>-c.h*.4){
    last.t+=(gap<c.h*.1?'':' ')+c.t;
    last.x+=(gap+c.w)/2;last.w+=gap+c.w;
   }else parts.push(c);
  }
  row.cells=parts;row.text=parts.map(c=>c.t).join(' | ');
 }
 return rows;
}
