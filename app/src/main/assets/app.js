const $=id=>document.getElementById(id), DAY=86400000, labels={fixed:'Nacimiento obligatorio',flex:'Nacimiento flexible',extra:'Cuidado hasta 8 años',milk:'Lactancia',vac:'Vacaciones'};
const parse=s=>new Date(s+'T00:00:00Z'),iso=d=>d.toISOString().slice(0,10),add=(s,n)=>iso(new Date(+parse(s)+n*DAY)),diff=(a,b)=>Math.round((parse(b)-parse(a))/DAY)+1,esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={birth:'2027-03-17',names:['Progenitor 1','Progenitor 2'],milk:[14,14],holidays:'',periods:[]};try{const x=JSON.parse(localStorage.getItem('familia-plan-v1'));if(x&&validState(x))state=x}catch{}
// The birth date determines entitlement. The separate dates below govern requests.
const EXTRA_RETROACTIVE_BIRTH = '2024-08-02';
const PREVIOUS_REFORM = '2025-07-31';
const REFORM = '2026-11-26';
const BASE_CARE_REQUEST = '2026-01-01';
const ADDITIONAL_CARE_REQUEST = '2027-03-01';

function entitlement(birth) {
  const birthWeeks = birth >= PREVIOUS_REFORM ? 17 : 16;
  const careWeeks = birth >= REFORM ? 3 : birth >= EXTRA_RETROACTIVE_BIRTH ? 2 : 0;
  return {birthWeeks, careWeeks};
}

function migrateRules() {
  delete state.weeks;
  delete state.ruleVersion;
}
migrateRules();
function validState(x){return (x.fixedOverrides===undefined||(Array.isArray(x.fixedOverrides)&&x.fixedOverrides.length===2&&x.fixedOverrides.every(p=>p===null||(p&&Number.isFinite(+parse(p.start))&&Number.isFinite(+parse(p.end))&&p.start<=p.end&&diff(p.start,p.end)<3000))))&& /^\d{4}-\d{2}-\d{2}$/.test(x.birth)&&Number.isFinite(+parse(x.birth))&&Array.isArray(x.names)&&x.names.length===2&&x.names.every(n=>typeof n==='string')&&Array.isArray(x.milk)&&x.milk.length===2&&x.milk.every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&typeof x.holidays==='string'&&Array.isArray(x.periods)&&x.periods.length<1000&&x.periods.every(p=>[0,1].includes(p.person)&&['flex','extra','milk','vac'].includes(p.type)&&typeof p.id==='string'&&typeof p.note==='string'&&Number.isFinite(+parse(p.start))&&Number.isFinite(+parse(p.end))&&p.start<=p.end&&diff(p.start,p.end)<3000)}
let month=state.birth.slice(0,7)+'-01',view='both',editing=null,picking=null,hoverDate=null,individualPerson=0,individualMonth=state.birth.slice(0,7)+'-01';const anniversary=(years)=>{let d=parse(state.birth);d.setUTCFullYear(d.getUTCFullYear()+years);return iso(d)};const monthLimit=()=>{let d=parse(state.birth);d.setUTCMonth(d.getUTCMonth()+9);return iso(d)};
function workday(s){let d=parse(s).getUTCDay();return d!==0&&d!==6&&!state.holidays.split(',').map(x=>x.trim()).includes(s)}
function count(p){if(!['milk','vac'].includes(p.type))return diff(p.start,p.end);let n=0;for(let s=p.start;s<=p.end;s=add(s,1))if(workday(s))n++;return n}
function fixedPeriod(person){const p=state.fixedOverrides?.[person];return {id:'fixed'+person,person,type:'fixed',start:p?.start||state.birth,end:p?.end||add(state.birth,41),note:p?.note||''}}
function fixedDays(person){return count(fixedPeriod(person))}
function all(){return [0,1].map(fixedPeriod).concat(state.periods)}

function active(p,s){return p.start<=s&&p.end>=s&&(!['milk','vac'].includes(p.type)||workday(s))}
function used(person,type,exclude){return state.periods.filter(p=>p.person===person&&p.type===type&&p.id!==exclude).reduce((n,p)=>n+count(p),0)}
function allowance(p){
  const {birthWeeks, careWeeks} = entitlement(state.birth);
  return {flex:Math.max(0,birthWeeks*7-fixedDays(p.person)),extra:careWeeks*7,milk:state.milk[p.person]}[p.type];
}
function globalCap(){
  const {birthWeeks, careWeeks} = entitlement(state.birth);
  return (birthWeeks+careWeeks)*7;
}

// Count the part of a (possibly crossing) care period before the additional week can be requested.
function daysBeforeAdditionalCare(p) {
  if (p.start >= ADDITIONAL_CARE_REQUEST) return 0;
  const end = p.end < ADDITIONAL_CARE_REQUEST ? p.end : add(ADDITIONAL_CARE_REQUEST,-1);
  return diff(p.start,end);
}
function earlyCareRemaining(p) {
  const usedBefore = state.periods
    .filter(q=>q.person===p.person&&q.type==='extra'&&q.id!==p.id)
    .reduce((days,q)=>days+daysBeforeAdditionalCare(q),0);
  return Math.max(0,14-usedBefore);
}
function careDateError(p) {
  if (p.start < state.birth) return 'El cuidado debe empezar a partir del nacimiento.';
  if (p.start < BASE_CARE_REQUEST) return 'Las dos semanas de cuidado se pueden solicitar desde el 1 de enero de 2026.';
  if (daysBeforeAdditionalCare(p) > earlyCareRemaining(p)) {
    return 'Antes del 1 de marzo de 2027 solo se pueden planificar dos semanas de cuidado. Reserva la semana adicional a partir de esa fecha.';
  }
  return '';
}
function earliestCareDate() {
  return state.birth > BASE_CARE_REQUEST ? state.birth : BASE_CARE_REQUEST;
}
function totalBirth(person,exclude){return all().filter(p=>p.person===person&&['fixed','flex','extra'].includes(p.type)&&p.id!==exclude).reduce((n,p)=>n+count(p),0)}
function globalRemaining(p){return Math.max(0,globalCap()-totalBirth(p.person,p.id))}
function remaining(p){let cap=allowance(p);let own=cap===undefined?Infinity:Math.max(0,cap-used(p.person,p.type,p.id));return ['flex','extra'].includes(p.type)?Math.min(own,globalRemaining(p)):own}
function syncTypeOptions(){let person=Number($('person').value),p=formValue();for(let o of Array.from($('type').options||[])){o.disabled=['flex','extra','milk'].includes(o.value)&&remaining({...p,person,type:o.value})===0}if(!editing&&((['flex','extra'].includes(p.type)&&globalRemaining(p)===0)||(p.type==='milk'&&remaining(p)===0))){$('type').value=p.type==='milk'?'vac':remaining({...p,type:'milk'})>0?'milk':'vac'}$('permissionStatus').textContent=state.names[person]+': '+totalBirth(person)+' / '+globalCap()+' días naturales de nacimiento y cuidado.'+(totalBirth(person)>=globalCap()?(remaining({person,type:'milk'})===0?' Nacimiento, cuidado y lactancia agotados: solo puedes añadir vacaciones.':' Bolsa de nacimiento y cuidado completa: solo puedes añadir lactancia o vacaciones.')+' Los tramos guardados se pueden editar.':'')}

function businessEnd(start,n){if(!start||!n)return '';let s=start,c=0;for(let i=0;i<1000;i++,s=add(s,1)){if(workday(s)&&++c===n)return s}return ''}
function lastAllowed(p){let rem=remaining(p);if(!p.start||rem===0)return '';let limit=p.type==='milk'?businessEnd(p.start,rem):Number.isFinite(rem)?add(p.start,rem-1):'';let age=p.type==='flex'?add(anniversary(1),-1):p.type==='extra'?add(anniversary(8),-1):'';if(p.type==='extra'&&p.start<ADDITIONAL_CARE_REQUEST){
  const early=earlyCareRemaining(p);
  if(early<diff(p.start,add(ADDITIONAL_CARE_REQUEST,-1))){
    const earlyLimit=add(p.start,early-1);
    if(!limit||earlyLimit<limit)limit=earlyLimit;
  }
}return age&&(!limit||age<limit)?age:limit}
function validate(p){if(!p.start||!p.end||!Number.isFinite(+parse(p.start))||!Number.isFinite(+parse(p.end)))return 'Selecciona dos fechas válidas.';if(p.end<p.start)return 'La fecha final debe ser igual o posterior a la inicial.';if(diff(p.start,p.end)>=3000)return 'El tramo debe durar menos de 3000 días.';if(p.type==='extra'&&allowance(p)>0){const error=careDateError(p);if(error)return error}if(['fixed','flex','extra'].includes(p.type)&&count(p)>globalRemaining(p))return 'Este tramo supera el total de '+globalCap()+' días de nacimiento y cuidado. Quedan '+globalRemaining(p)+' días para esta persona.';let cap=allowance(p);if(cap!==undefined&&count(p)>remaining(p))return 'Quedan '+remaining(p)+' días '+(p.type==='milk'?'laborables':'naturales')+' de este permiso. Reduce el tramo o edita otro ya guardado.';if(p.type==='flex'&&p.end>=anniversary(1))return 'Este permiso debe terminar antes del primer cumpleaños.';if(p.type==='extra'&&p.end>=anniversary(8))return 'Este permiso debe terminar antes de cumplir 8 años.';if(!count(p))return 'El tramo no contiene días computables.';return ''}
function syncLimits(autofill=false){syncTypeOptions();let p=formValue();$('fixedControls').hidden=p.type!=='fixed';$('person').disabled=p.type==='fixed';$('type').disabled=p.type==='fixed';let end=$('end'),rem=remaining(p),max=lastAllowed(p);$('start').min=p.type==='extra'?earliestCareDate():'';end.min=p.start||'';end.max=max;end.readOnly=p.type==='milk';end.disabled=rem===0;$('submit').disabled=rem===0;if(rem===0){end.value='';return}if(p.type==='milk'){end.value=businessEnd(p.start,rem)}else if(autofill&&p.type==='extra'){end.value=max&&max>=p.start?max:''}else if(autofill&&p.type==='flex'){let proposed=add(p.start,Math.min(7,rem)-1);end.value=max&&proposed>max?max:proposed}else if(max&&end.value>max){end.value=max}if(p.start&&end.value&&end.value<p.start&&(!max||max>=p.start))end.value=p.start}
function dateDisabled(s,person=null){let p=formValue();if(person!==null)p.person=person;if(p.type==='vac')return false;if(remaining(p)===0)return true;if(p.type==='extra'&&(s<earliestCareDate()||(s<ADDITIONAL_CARE_REQUEST&&earlyCareRemaining(p)===0)))return true;let age=p.type==='flex'?anniversary(1):p.type==='extra'?anniversary(8):'';if(age&&s>=age)return true;if(picking&&p.type!=='milk'){let max=lastAllowed({...p,start:picking});return s<picking||(max&&s>max)}return false}

function planningWarning(p){if(p.type==='fixed'&&(p.start!==state.birth||count(p)!==42))return 'Fechas personalizadas para simular: la referencia obligatoria sigue siendo 42 días desde el nacimiento. El saldo flexible descuenta la duración elegida.';if(!p.start||!p.end||!Number.isFinite(+parse(p.start))||!Number.isFinite(+parse(p.end)))return 'Selecciona dos fechas válidas.';if(p.end<p.start)return 'La fecha final debe ser igual o posterior a la inicial.';if(diff(p.start,p.end)>3000)return 'El tramo es demasiado largo.';if(p.start<state.birth)return 'Tramo anterior al nacimiento: se guarda como planificación personalizada. Confirma con RR. HH. si corresponde anticipar el permiso.';if(all().some(q=>q.person===p.person&&q.id!==p.id&&q.start<=p.end&&q.end>=p.start&&overlap(p,q)))return p.start<=add(state.birth,41)?'Este tramo coincide con las 6 semanas obligatorias ya añadidas. Se guarda, pero revisa el solapamiento.':'Este tramo coincide con otro de esta persona. Se guarda como planificación personalizada; revisa el solapamiento.';if(['flex','extra'].includes(p.type)&&diff(p.start,p.end)%7)return 'Se guardará el tramo con las fechas elegidas. Para solicitar este permiso, revisa el requisito de semanas completas (7 días o múltiplos de 7).' ;if(p.type==='flex'&&p.end>=anniversary(1))return 'El permiso del primer año debe finalizar antes del primer cumpleaños.';if(p.type==='extra'&&p.end>=anniversary(8))return 'Este permiso debe finalizar antes de cumplir 8 años.';if(p.type==='milk'&&p.end>=monthLimit())return 'Revisa con RR. HH. la lactancia desde los 9 meses; este plan usa el límite general de 9 meses.';let cap=allowance(p);if(cap!==undefined&&used(p.person,p.type,p.id)+count(p)>cap)return 'El tramo supera el saldo: quedan '+Math.max(0,cap-used(p.person,p.type,p.id))+' días '+(['milk','vac'].includes(p.type)?'laborables':'naturales')+' de este tipo. Los 140 días son una referencia de cálculo, no una bolsa única de permiso.';if(!count(p))return 'El tramo no contiene días computables.';return ''}
function overlap(a,b){for(let s=a.start>b.start?a.start:b.start;s<=(a.end<b.end?a.end:b.end);s=add(s,1))if(active(a,s)&&active(b,s))return true;return false}
function save(){try{localStorage.setItem('familia-plan-v1',JSON.stringify(state))}catch{$('error').textContent='No se ha podido guardar en este dispositivo. Exporta una copia.'}}
function shiftBirth(nextBirth,remember=true){
if(!/^\d{4}-\d{2}-\d{2}$/.test(nextBirth)||!Number.isFinite(+parse(nextBirth)))return false;
const oldBirth=state.birth,delta=Math.round((parse(nextBirth)-parse(oldBirth))/DAY);if(!delta)return true;
const shifted=JSON.parse(JSON.stringify(state));shifted.birth=nextBirth;
const shiftPeriod=p=>p?{...p,start:add(p.start,delta),end:add(p.end,delta)}:null;
try{shifted.periods=state.periods.map(shiftPeriod);if(state.fixedOverrides)shifted.fixedOverrides=state.fixedOverrides.map(shiftPeriod);if(!validState(shifted))return false}catch{return false}
shifted.birthShiftUndo=remember?{from:oldBirth,to:nextBirth}:null;
const workingChanged=state.periods.filter(p=>['milk','vac'].includes(p.type)&&count(p)!==count(shiftPeriod(p))).length;
let draftStart=$('start').value,draftEnd=$('end').value;state=shifted;$('birth').value=nextBirth;
if(draftStart)$('start').value=add(draftStart,delta);if(draftEnd)$('end').value=add(draftEnd,delta);if(picking)picking=add(picking,delta);if(hoverDate)hoverDate=add(hoverDate,delta);
month=nextBirth.slice(0,7)+'-01';individualMonth=month;save();render();
$('birthShiftStatus').textContent='Todos los periodos se han desplazado '+Math.abs(delta)+' días '+(delta>0?'hacia delante':'hacia atrás')+'. Se conservan las separaciones y la duración en días naturales. Los festivos mantienen su fecha.'+(workingChanged?' Revisa lactancia y vacaciones: ha cambiado el número de días laborables en '+workingChanged+' tramos.':'');return true;
}
function updateShiftUndo(){let undo=state.birthShiftUndo;$('undoBirthShift').hidden=!(undo&&undo.to===state.birth);}

function hydrate(){['birth','holidays'].forEach(k=>$(k).value=state[k]);[0,1].forEach(i=>{$('name'+i).value=state.names[i];$('milk'+i).value=state.milk[i]});$('start').value=add(state.birth,42);$('end').value=add(state.birth,48)}
function render(){
  const {birthWeeks,careWeeks}=entitlement(state.birth);
  $('entitlement').textContent=(state.birth<'2021-01-01'?'Simulación para una fecha anterior al régimen contemplado. ': '')+
    (birthWeeks+careWeeks)+' semanas por persona: '+birthWeeks+' durante el primer año (6 obligatorias + '+(birthWeeks-6)+' flexibles)'+
    (careWeeks?' y '+careWeeks+' de cuidado hasta los 8 años.':'.')+
    (careWeeks===3?' La tercera semana de cuidado se puede solicitar desde el 1 de marzo de 2027.':
     careWeeks===2?' Las semanas de cuidado se pueden solicitar desde el 1 de enero de 2026.':'');
  updateShiftUndo();syncLimits();let chosen=$('person').value;$('person').innerHTML=state.names.map((n,i)=>`<option value="${i}">${esc(n)}</option>`).join('');$('person').value=chosen||'0';document.querySelector('.l0').textContent=state.names[0];document.querySelector('.l1').textContent=state.names[1];$('balances').innerHTML=[0,1].filter(i=>view==='both'||view==i).map(i=>`<article class="balance p${i}"><div class="balance-title"><strong><i class="persondot"></i>${esc(state.names[i])}</strong><span class="badge">${totalBirth(i)} / ${globalCap()} días naturales</span></div><div class="numbers"><div><strong>${balanceDays(remaining({person:i,type:'flex'}))}</strong><span>Primer año pendientes</span></div><div><strong>${balanceDays(remaining({person:i,type:'extra'}))}</strong><span>Hasta los 8 años</span></div><div><strong>${state.milk[i]-used(i,'milk')}<small> días</small></strong><span>Lactancia pendiente</span></div></div><div class="bar"><i style="width:${Math.min(100,(fixedDays(i)+used(i,'flex')+used(i,'extra'))/globalCap()*100)}%"></i></div></article>`).join('');$('balances').style.gridTemplateColumns=view==='both'?'':'1fr';calendar();periods();estimate();}
function calendar(){let date=parse(month),y=date.getUTCFullYear(),m=date.getUTCMonth(),offset=(date.getUTCDay()+6)%7,last=new Date(Date.UTC(y,m+1,0)).getUTCDate();$('monthTitle').textContent=new Intl.DateTimeFormat('es',{month:'long',year:'numeric',timeZone:'UTC'}).format(date);let html='';for(let i=0;i<offset;i++)html+='<div class="day blank"></div>';for(let d=1;d<=last;d++){let s=iso(new Date(Date.UTC(y,m,d))),ps=all().filter(p=>active(p,s));html+=`<button class="day ${!workday(s)?'weekend':''} ${picking===s?'selected':''} ${s===add(state.birth,139)?'target-day':''}" data-date="${s}" ${dateDisabled(s)?'disabled':''} aria-label="${s}" title="${esc(daySummary(s))}"><b>${d}</b>${ps.map(p=>`<span class="tag p${p.person} ${p.type}" title="${esc(state.names[p.person]+' · '+labels[p.type])}">${esc(state.names[p.person])} · ${p.type==='fixed'?'Inicial · '+count(p)+' d.':labels[p.type]}</span>`).join('')}</button>`}while((offset+last)%7){html+='<div class="day blank"></div>';last++}$('calendar').innerHTML=html;individualCalendar();$('jumpMonth').value=month.slice(0,7);updateCounter(hoverDate||$('end').value||state.birth);let end=add(anniversary(1),-1),covered=0,both=0,firstGap='';for(let s=state.birth;s<=end;s=add(s,1)){let a=all().some(p=>p.person===0&&active(p,s)),b=all().some(p=>p.person===1&&active(p,s));if(a||b)covered++;else if(!firstGap)firstGap=s;if(a&&b)both++}$('coverage').innerHTML=`<strong>Primer año: ${covered} de ${diff(state.birth,end)} días con algún permiso planificado.</strong><br>${both} días con ambos de permiso. ${firstGap?'Primer día sin permiso planificado: '+fmt(firstGap)+'.':'Todo el primer año tiene permiso planificado.'}<br><span class="hint">Cuenta permisos efectivos, no descansos habituales ni disponibilidad real para cuidar.</span>`}
function individualCalendar(){
$('individualPerson').innerHTML=state.names.map((n,i)=>`<option value="${i}">${esc(n)}</option>`).join('');$('individualPerson').value=String(individualPerson);$('individualJump').value=individualMonth.slice(0,7);
let date=parse(individualMonth),y=date.getUTCFullYear(),m=date.getUTCMonth(),offset=(date.getUTCDay()+6)%7,last=new Date(Date.UTC(y,m+1,0)).getUTCDate();$('individualMonthTitle').textContent=new Intl.DateTimeFormat('es',{month:'long',year:'numeric',timeZone:'UTC'}).format(date);let html='<div class="day blank"></div>'.repeat(offset);
for(let d=1;d<=last;d++){let s=iso(new Date(Date.UTC(y,m,d))),ps=all().filter(p=>p.person===individualPerson&&active(p,s));html+=`<button class="day ${!workday(s)?'weekend':''} ${picking===s?'selected':''} ${s===add(state.birth,139)?'target-day':''}" data-date="${s}" ${dateDisabled(s,individualPerson)?'disabled':''} aria-label="${s}" title="${esc(daySummary(s))}"><b>${d}</b>${ps.map(p=>`<span class="tag p${p.person} ${p.type}" title="${esc(labels[p.type])}">${p.type==='fixed'?'Inicial · '+count(p)+' d.':labels[p.type]}</span>`).join('')}</button>`}
let trailing=(7-(offset+last)%7)%7;html+='<div class="day blank"></div>'.repeat(trailing);$('individualCalendar').innerHTML=html;
$('individualSummary').textContent=state.names[individualPerson]+' · Inicial: '+fixedDays(individualPerson)+' días · Flexible pendiente: '+remaining({person:individualPerson,type:'flex'})+' días';
}

function fmt(s){return new Intl.DateTimeFormat('es',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(parse(s))}
function periods(){$('periods').innerHTML=all().filter(p=>view==='both'||p.person==view).sort((a,b)=>a.start.localeCompare(b.start)||a.person-b.person).map(p=>`<div class="period"><i class="persondot" style="background:${p.person?'#9671b1':'#287b66'}"></i><div class="details"><strong>${esc(state.names[p.person])} · ${labels[p.type]}</strong><p>${fmt(p.start)} — ${fmt(p.end)} · ${count(p)} días ${['milk','vac'].includes(p.type)?'laborables':'naturales'}</p>${p.note?'<p>'+esc(p.note)+'</p>':''}${(validate(p)||planningWarning(p))?'<p style="color:#a4342b">Revisar: '+esc(validate(p)||planningWarning(p))+'</p>':''}</div>${p.type==='fixed'?`<button data-edit="${p.id}">Editar fechas</button><button data-restore="${p.person}">Restablecer 6 semanas</button>`:`<button data-edit="${esc(p.id)}">Editar</button><button data-delete="${esc(p.id)}">Eliminar</button>`}</div>`).join('')}
function formValue(){return {id:editing||crypto.randomUUID(),person:Number($('person').value),type:$('type').value,start:$('start').value,end:$('end').value,note:$('note').value.trim()}}
function balanceDays(n){return (n<0?'−':'')+Math.floor(Math.abs(n)/7)+'<small> sem.'+(Math.abs(n)%7?' '+Math.abs(n)%7+' d.':'')+'</small>'}
function duration(n){return Math.floor(n/7)+' semanas'+(n%7?' y '+n%7+' días':'')}
function daySummary(s){if(s<state.birth)return fmt(s)+' · anterior al nacimiento';let n=diff(state.birth,s);return fmt(s)+' · '+duration(n)+' · '+n+' / 140 días naturales desde el nacimiento (ambos incluidos)'}
function updateCounter(s){if(s)$('individualCounter').textContent=daySummary(s);const box=$('dateCounter');if(!s)return;let n=diff(state.birth,s),range='';if(picking){let a=picking<s?picking:s,b=picking>s?picking:s;range='<p class="range-summary">Tramo desde '+fmt(a)+' hasta '+fmt(b)+': <strong>'+duration(diff(a,b))+' · '+diff(a,b)+' días naturales</strong></p>'}box.classList.toggle('over-target',n>140);box.innerHTML=n<1?'<strong>'+esc(fmt(s))+'</strong><p>Fecha anterior al nacimiento.</p>':'<div class="counter-top"><span>'+esc(fmt(s))+'</span><span>DESDE EL NACIMIENTO</span></div><div class="counter-total"><strong>'+duration(n)+'</strong><span><b>'+n+'</b> / 140 días naturales</span></div><div class="counter-track"><i style="width:'+Math.min(100,n/140*100)+'%"></i></div><p>'+(n===140?'Objetivo alcanzado: 20 semanas completas.':n<140?'Faltan '+(140-n)+' días para 20 semanas.':'Supera la referencia de 20 semanas en '+(n-140)+' días.')+' Inicio: '+fmt(state.birth)+'. Día 140: '+fmt(add(state.birth,139))+'.</p>'+range+'<small>Fechas inicial y final incluidas. Este contador mide tiempo transcurrido; no suma permisos consumidos ni convierte lactancia en días naturales.</small>'}
function estimate(){ $('error').textContent='';let p=formValue(),ok=p.start&&p.end&&p.end>=p.start;$('estimate').textContent=ok?duration(diff(p.start,p.end))+' · '+diff(p.start,p.end)+' días naturales'+(['milk','vac'].includes(p.type)?' · '+count(p)+' días laborables computables':'')+' · fechas incluidas':'';$('selectionHelp').textContent=(Number.isFinite(remaining(p))?'Disponible para este tramo: '+remaining(p)+' días '+(p.type==='milk'?'laborables':'naturales')+'. ':'')+(ok?(validate(p)||planningWarning(p)):'')+(p.type==='milk'?' Fin calculado automáticamente; incluye el primer día laborable y excluye fines de semana y festivos introducidos.':'');if(ok)updateCounter(p.end)}

function reset() {editing=null;picking=null;if($('type').value==='fixed')$('type').value='flex';$('applyBoth').checked=true;syncLimits();$('formTitle').textContent='Añadir periodo';$('submit').textContent='Añadir al plan';$('cancel').hidden=true;$('note').value='';$('error').textContent=''}
$('form').onsubmit=e=>{e.preventDefault();let p=formValue(),error=validate(p);$('error').textContent=error;if(error)return;if(p.type==='fixed'){state.fixedOverrides=state.fixedOverrides||[null,null];let persons=$('applyBoth').checked?[0,1]:[p.person];persons.forEach(i=>state.fixedOverrides[i]={start:p.start,end:p.end,note:p.note})}else{state.periods=state.periods.filter(x=>x.id!==editing);state.periods.push(p)}month=p.start.slice(0,7)+'-01';save();reset();render()};$('cancel').onclick=()=>{reset();render()};$('calendar').onclick=e=>{let b=e.target.closest('[data-date]');if(!b||dateDisabled(b.dataset.date))return;let s=b.dataset.date;if($('type').value==='milk'){$('start').value=s;picking=null;syncLimits(true)}else if(!picking){picking=s;$('start').value=s;$('end').value=s;syncLimits(true)}else{$('end').value=s;picking=null;syncLimits()}hoverDate=s;estimate();calendar()};$('periods').onclick=e=>{if(e.target.dataset.restore!==undefined){let person=Number(e.target.dataset.restore);if(state.fixedOverrides)state.fixedOverrides[person]=null;reset();save();render();return}let id=e.target.dataset.delete;if(id){state.periods=state.periods.filter(p=>p.id!==id);if(editing===id)reset();save();render()}id=e.target.dataset.edit;if(id){let p=all().find(p=>p.id===id);if(!p)return;editing=id;['person','type','start','end','note'].forEach(k=>$(k).value=p[k]);$('formTitle').textContent='Editar periodo';$('submit').textContent='Guardar cambios';$('cancel').hidden=false;picking=null;syncLimits();estimate();calendar();$('form').scrollIntoView({behavior:'smooth',block:'center'})}};
function move(n){let d=parse(month);d.setUTCMonth(d.getUTCMonth()+n);month=iso(d);calendar()}$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);$('today').onclick=()=>{month=state.birth.slice(0,7)+'-01';calendar()};$('options').onclick=()=>$('opts').hidden=!$('opts').hidden;function page(p){$('plan').hidden=p!=='plan';$('guide').hidden=p!=='guide';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p))}document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));$('legal').onclick=e=>{e.preventDefault();page('guide')};$('print').onclick=()=>{page('plan');if(window.AndroidPlanner){requestAnimationFrame(()=>AndroidPlanner.printPlan())}else{window.print()}};
['birth','holidays','name0','name1','milk0','milk1'].forEach(id=>$(id).onchange=()=>{if(id==='birth'){if(!shiftBirth($(id).value)){$(id).value=state.birth;$('birthShiftStatus').textContent='La fecha no es válida. El plan se conserva sin cambios.'}return}else if(id.startsWith('name'))state.names[+id.slice(-1)]=$(id).value.trim()||'Progenitor '+(+id.slice(-1)+1);else if(id.startsWith('milk')){const n=Number($(id).value);if(!Number.isInteger(n)||n<0||n>100){$(id).reportValidity();return}state.milk[+id.slice(-1)]=n}else state[id]=$(id).value;save();render()});['start','end','type','person'].forEach(k=>$(k).onchange=()=>{picking=null;syncLimits(k!=='end');estimate();calendar()});
$('export').onclick=()=>{const json=JSON.stringify(state,null,2);if(window.AndroidPlanner){AndroidPlanner.exportPlan(json);return}let url=URL.createObjectURL(new Blob([json],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='plan-familiar.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};$('import').onclick=()=>$('file').click();$('file').onchange=async()=>{try{let x=JSON.parse(await $('file').files[0].text());if(!validState(x))throw Error();state=x;migrateRules();month=state.birth.slice(0,7)+'-01';reset();hydrate();save();render()}catch{$('error').textContent='El archivo no contiene un plan válido.'}$('file').value=''};hydrate();render();

$('calendar').onpointerover=e=>{let b=e.target.closest('[data-date]');if(!b||hoverDate===b.dataset.date)return;hoverDate=b.dataset.date;updateCounter(hoverDate)};
$('calendar').onfocusin=e=>{let b=e.target.closest('[data-date]');if(b){hoverDate=b.dataset.date;updateCounter(hoverDate)}};
$('jumpMonth').onchange=()=>{if(/^\d{4}-\d{2}$/.test($('jumpMonth').value)){month=$('jumpMonth').value+'-01';calendar()}};
$('targetDate').onclick=()=>{hoverDate=add(state.birth,139);month=hoverDate.slice(0,7)+'-01';calendar();updateCounter(hoverDate)};

$('individualPerson').onchange=()=>{individualPerson=Number($('individualPerson').value);individualCalendar()};
function moveIndividual(n){let d=parse(individualMonth);d.setUTCMonth(d.getUTCMonth()+n);individualMonth=iso(d);individualCalendar()}
$('individualPrev').onclick=()=>moveIndividual(-1);$('individualNext').onclick=()=>moveIndividual(1);
$('individualToday').onclick=()=>{individualMonth=state.birth.slice(0,7)+'-01';individualCalendar()};
$('individualJump').onchange=()=>{if(/^\d{4}-\d{2}$/.test($('individualJump').value)){individualMonth=$('individualJump').value+'-01';individualCalendar()}};
$('individualCalendar').onclick=e=>{let b=e.target.closest('[data-date]');if(!b||dateDisabled(b.dataset.date,individualPerson))return;if(Number($('person').value)!==individualPerson){reset();$('person').value=String(individualPerson);syncLimits()}$('calendar').onclick(e)};
$('individualCalendar').onpointerover=$('calendar').onpointerover;
$('individualCalendar').onfocusin=$('calendar').onfocusin;

$('undoBirthShift').onclick=()=>{let undo=state.birthShiftUndo;if(undo&&undo.to===state.birth)shiftBirth(undo.from,false)};
