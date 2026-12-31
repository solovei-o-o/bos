// Standalone MCP App. No external resources, DOM injection, local storage
// or network access. A visible host can wait on a read-only status cursor.
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {clockLocale,clockOptions,officeZone} from '../../app/lib/workspace-clock.mjs'
export const markup=`<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;color:#f5f6ff;font:500 13px/1.4 system-ui,sans-serif}
main{padding:16px;background:radial-gradient(ellipse at 0% 5%,#2e2f57,transparent 58%),#12182b;border-radius:20px;overflow:hidden}
header,footer,.orbit,.line{display:flex;gap:10px;align-items:center}
.orbit{height:36px;width:36px;border:1px solid #c5bafa88;border-radius:50%;justify-content:center;transform:rotate(-30deg)}
.orbit:before{content:'';position:absolute;width:44px;height:12px;border:1px solid #8aebfc;border-radius:100%}
.orbit:after{content:'';width:17px;height:17px;transform:rotate(9deg);border-radius:5px;background:linear-gradient(145deg,#fff,#a69dfc 53%,#6767ef);box-shadow:0 0 17px #af72ff}
header b{font-size:15px;display:block}#state{color:#cbd2e9}time{margin-inline-start:auto;color:#bec9e3;font-variant-numeric:tabular-nums}
section{margin:16px 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
section>div{background:#a7adff0d;border:1px solid #beccf62e;border-radius:13px;padding:10px;overflow-wrap:anywhere;color:#c5cfe6}
section>div:first-child{background:#928aff19;border-color:#b9acff55}
output{display:block;color:white;font:640 25px/1.35 system-ui}
#queue{color:#ffdc94}#queue[data-clear]{color:#87f4d0}.line{gap:4px;color:#c1cae0;font-size:12px;flex-wrap:wrap}
footer{justify-content:space-between;margin-top:12px}#hint{font-size:12px;color:#b9c3d9}
button{color:#ececff;background:#bfb8ff14;border:1px solid #bfb8ff44;padding:8px 13px;border-radius:12px;cursor:pointer;font:inherit}
button:hover{background:#bfb8ff30}button:focus-visible{outline:2px solid #fefefe}button:disabled{opacity:.55}
[hidden]{display:none!important}@media(max-width:350px){main{padding:11px}footer{flex-wrap:wrap}section>div{padding:7px;font-size:12px}}
@media(prefers-reduced-motion:no-preference){main[data-reading] .orbit{animation:move 3s linear infinite}@keyframes move{to{transform:rotate(330deg)}}}
#life,#item,#work{display:flex;align-items:center;gap:4px 12px;color:#c9d4ee;flex-wrap:wrap;font-size:12px}
#life{margin:0 0 6px}#work{margin-bottom:9px}#work b,#life b{color:#fff;font-variant-numeric:tabular-nums}
#life div:first-child b{color:#ffda99}#work div:nth-child(2) b{color:#87f4d0}
#item{border-block-start:1px solid #becbff24;padding-block-start:9px;margin-bottom:10px;gap:4px}
#item span{display:inline-flex;align-items:center;gap:4px}
#item span:not(:first-child):before{content:'→';color:#818aa9}html[dir=rtl] #item span:not(:first-child):before{content:'←'}
#item span:last-child{color:#c3b4ff}#item time{font-size:11px;color:#bec7dc}
#hint[data-live]{color:#87f4d0}#route{margin-block:4px}
#route:empty{display:none}.orbit{flex-shrink:0}output{font-variant-numeric:tabular-nums;letter-spacing:-.02em}
#route:not(:empty){display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#route span{display:grid;grid-template-columns:6px auto;gap:2px 5px;align-items:center;font-size:12px}
#route span:before{display:block;content:'';height:6px;width:6px;border-radius:50%;background:#7ee9c6}
#route span:after{content:attr(data-clock);grid-column:1/-1;color:#c3cae0;font-size:10px;font-variant-numeric:tabular-nums;direction:ltr}
main[data-reading] #route span:last-child{color:#f9ddaa}
main[data-reading] #route span:last-child:before{background:#ffcf80}
@media(max-width:355px){#route:not(:empty){grid-template-columns:repeat(2,minmax(0,1fr))}}
section{margin:12px 0 9px}#totals div{display:flex;flex-direction:column;justify-content:space-between}
@media(max-width:405px){main{padding:12px}section>div{font-size:12px;padding:7px}.line{font-size:11px}#life{gap:4px 8px}#life,#item{font-size:11px}}
</style></head>
<body><main id="card" aria-busy="false" data-reading>
<header><div class="orbit" aria-hidden="true"></div><div><b>Dot · bOS Cloud</b><div id="state" role="status"></div></div><time id="at"></time></header>
<section id="totals" hidden><div><output id="queue"></output><span id="pending"></span></div><div><output id="tasks"></output><span id="todo"></span></div><div><output id="expenses"></output><span id="requests"></span></div></section>
<div id="life" hidden></div><div id="work" hidden></div><div id="item" role="group" hidden></div>
<div class="line" id="route" role="group"></div>
<footer><span id="hint"></span><button type="button" id="again" hidden></button></footer>
</main><script>
(function(){
'use strict'
const el=id=>document.getElementById(id)
const changed=(id,label)=>{el(id).textContent=label}
const words={
uk:['Перевіряю…','Підсумок отримано','У черзі Dot','Завдання','Запити на витрати','У черзі','План','Вхідні','Звірено','Частина записів','На час перевірки','Відкрити приватну 3D-сцену й повторити','Немає підтвердження','Оновити'],
en:['Checking…','Summary received','Dot queue','Tasks','Expense requests','Queued','Plan','Inbox','Verified','Partial list','At time of check','Open the private 3D scene and retry','Unconfirmed','Refresh'],
ru:['Проверяю…','Итог получен','В очереди Dot','Задачи','Заявки на расходы','В очереди','План','Входящие','Сверено','Часть записей','На момент проверки','Открой приватную 3D-сцену и повтори','Нет подтверждения','Обновить'],
he:['בבדיקה…','הסיכום התקבל','התור של Dot','משימות','בקשות הוצאה','בתור','תוכנית','דואר נכנס','אומת','רשימה חלקית','בזמן הבדיקה','פתחו את המרחב הפרטי ונסו שוב','אין אישור','רענון']}
let labels,last,host=false,seq=1,active=null,ready=false,timeout,disposed=false
const w=i=>labels[i]
const post=o=>{if(!disposed&&parent!==window)parent.postMessage({jsonrpc:'2.0',...o},'*')}
function locale(value){
 const key=String(value||navigator.language).toLowerCase().split('-')[0]
 labels=words[key]||words.en;words2=extra[key]||extra.en
 document.documentElement.lang=words[key]?key:'en'
 document.documentElement.dir=key==='he'?'rtl':'ltr'
 ;['pending','todo','requests','again'].forEach((id,i)=>changed(id,w([2,3,4,13][i])))
 if(last)show(last,true);else changed('state',w(0))
}
const extra={
uk:['На перевірку','З відповіддю','Застосовано','Запит','Відповідь','Останній оновлений запит','Наживо в 3D','Перевірка','Показано останню звірку','Зміни відстежуються'],
en:['For review','Answered','Applied','Requested','Reply','Last updated request','3D live','Check','Last verified result','Watching for updates'],
ru:['На проверку','С ответом','Применено','Запрос','Ответ','Последний обновлённый запрос','В 3D сейчас','Проверка','Последняя сверка','Отслеживаю изменения'],
he:['לבדיקה','נענו','הוחלו','בקשה','תשובה','בקשה שעודכנה לאחרונה','תלת ממד חי','בדיקה','האימות האחרון','מעקב אחר עדכונים']}
const planWords={
  uk:['Заплановано','У роботі','Заблоковано','Виконано','Старт'],
  en:['Planned','Active','Blocked','Done','Start'],
  ru:['Запланировано','В работе','Заблокировано','Выполнено','Старт'],
  he:['מתוכנן','בעבודה','חסום','הושלם','התחלה']}
const plans=()=>planWords[document.documentElement.lang]||planWords.en
let words2=extra.en,after=0,observerId=null,watchdog,waiting,watching=false
const subscriptions=new Map()
// A long poll can legitimately finish without a transition. Bound silence
// separately from each request and resume the existing cursor on a lost
// reply. Never turn a network timeout into another check.
const silence=36000,roundTrip=18000
function resume(){
 if(disposed||document.hidden||!after||last?.status!=='checking')return stale()
 stopWatching()
 wait(100)
}
const w2=i=>words2[i]
const number=n=>Number.isSafeInteger(n)&&n>=0
const style=${JSON.stringify(clockOptions)},clockLang=${JSON.stringify(clockLocale)},officeZone=${JSON.stringify(officeZone)}
const stamp=new Intl.DateTimeFormat(clockLang,style)
const officeStamp=new Intl.DateTimeFormat(clockLang,{...style,timeZone:officeZone})
const currentZone=stamp.resolvedOptions().timeZone
const time=at=>stamp.format(at)
const detail=at=>currentZone+' · '+new Date(at).toISOString()+' · '+officeStamp.format(at)+' '+officeZone
const phaseOrder=['queued','reading','inbox','verified']
const phaseName=i=>i?w(i+5):plans()[4]
const hasBridge=()=>host||typeof window.openai?.callTool==='function'
function stopWatching(){
 clearTimeout(waiting);clearTimeout(watchdog);observerId=null;watching=false
 subscriptions.clear()
 el('hint').removeAttribute('data-live')
}
function stale(){
 stopWatching()
 if(last?.status==='verified')changed('hint',w2(8))
 else if(last?.status==='checking')show({status:'unavailable',steps:last.steps})
}
// Subscribe to real server milestones concurrently. The server sends a
// cumulative prefix, so a faster response is safe to paint immediately.
// Late, hidden and superseded replies cannot rewind the timeline.
function receive(id,data){
 const length=subscriptions.get(id)
 if(!length)return
 subscriptions.delete(id)
 const d=data?.structuredContent||data
 if(!d||d.status==='same'||d.status==='busy'){
   if(!subscriptions.size){clearTimeout(watchdog);wait(100)}
   return
 }
 if(!['checking','verified'].includes(d.status))return stale()
 if(!Array.isArray(d.steps)||d.steps.length!==length||
    (length===4)!==(d.status==='verified')||!number(d.cursor)||d.cursor<=after||
    !d.steps.every((s,i)=>s?.phase===phaseOrder[i]&&number(s.at)&&s.at>0&&
       s.at<=Date.now()+86400000&&(!i||s.at>=d.steps[i-1].at))||
    last.steps.some((step,i)=>step.phase!==d.steps[i]?.phase||step.at!==d.steps[i]?.at))return stale()
 for(const [key,n] of subscriptions)if(n<=length)subscriptions.delete(key)
 if(!subscriptions.size)clearTimeout(watchdog)
 watching=true
 show(d,true)
}
function subscribe(keys){
 if(!Array.isArray(keys)||keys.length!==3||keys[0]!==after||new Set(keys).size!==3||
    !keys.every(n=>number(n)&&n>0))return false
 watchdog=setTimeout(resume,roundTrip)
 keys.forEach((cursor,i)=>{
   const id=++seq
   subscriptions.set(id,i+2)
   if(host)post({id,method:'tools/call',params:{name:'bos_dot_follow',arguments:{after:cursor}}})
   else Promise.resolve().then(()=>window.openai.callTool('bos_dot_follow',{after:cursor})).then(
     result=>receive(id,result),()=>receive(id,null))
 })
 return true
}
function wait(delay=0){
 clearTimeout(waiting)
 if(!after||disposed||document.hidden||active!==null||!hasBridge()||observerId!==null||subscriptions.size)return
 if(!delay&&last?.status==='checking'&&last.steps.length===1&&subscribe(last.watchAfter))return
 const follow=()=>{
   if(disposed||document.hidden||active!==null||observerId!==null||!after)return
   const id=observerId=++seq
   watchdog=setTimeout(resume,roundTrip)
   if(host)post({id,method:'tools/call',params:{name:'bos_dot_follow',arguments:{after}}})
   else Promise.resolve().then(()=>window.openai.callTool('bos_dot_follow',{after})).then(
     result=>{if(id===observerId)update(result)},()=>{if(id===observerId)stale()})
 }
 if(delay)waiting=setTimeout(follow,delay)
 else follow()
}
function update(data){
 clearTimeout(watchdog);observerId=null
 const d=data?.structuredContent||data
 if(!d||!number(d.cursor)||d.cursor<after)return stale()
 if(d.status==='same'&&d.cursor===after){
   if(last?.status==='verified'){
     watching=true;changed('hint',w2(9));el('hint').dataset.live=''
   }
   wait(100);return
 }
 if(d.cursor<=after||!['verified','checking'].includes(d.status))return stale()
 if(last?.status==='checking'&&(!Array.isArray(d.steps)||last.steps.some((step,i)=>
   step.phase!==d.steps[i]?.phase||step.at!==d.steps[i]?.at)))return stale()
 watching=true
 show(d,true)
}
function route(steps){
 const row=el('route')
 if(Array.isArray(steps)&&row.childElementCount===steps.length&&steps.every((s,i)=>
    s?.phase===row.children[i].dataset.phase&&String(s.at)===row.children[i].dataset.at))return
 row.replaceChildren()
 row.setAttribute('aria-label',w2(7))
 if(!Array.isArray(steps)||!steps.length||steps.length>4)return
 let prev=0
 for(const entry of steps){
   const {phase,at}=entry||{}
   const i=phaseOrder.indexOf(phase)
   if(i!==row.childElementCount||!number(at)||!at||at<prev||at>Date.now()+86400000)break
   const item=document.createElement('span')
   item.textContent=phaseName(i)
   item.dataset.phase=phase;item.dataset.at=String(at);item.dataset.clock=time(at)
   item.title=detail(at)
   item.setAttribute('aria-label',item.textContent+' · '+item.title)
   row.appendChild(item)
   prev=at
 }
}
function lifecycle(d){
 const row=el('life'),item=el('item')
 const work=el('work')
 work.replaceChildren();work.hidden=true
 if(d.work&&d.tasks&&['planned','active','blocked'].every(k=>number(d.work[k]))&&
     d.work.planned+d.work.active+d.work.blocked===d.tasks){
   work.hidden=false
   for(const [i,n] of [d.work.planned,d.work.active,d.work.blocked].entries()){
     const cell=document.createElement('div'),count=document.createElement('b')
     count.textContent=String(n)
     cell.append(plans()[i]+' ',count);work.appendChild(cell)
   }
 }
 row.replaceChildren();item.replaceChildren();item.hidden=true
 row.hidden=!['review','answered','applied'].every(k=>number(d[k]))
 if(row.hidden)return
 for(const [i,n] of [d.review,d.answered,d.applied].entries()){
   const cell=document.createElement('div'),count=document.createElement('b')
   count.textContent=String(n)
   cell.append(w2(i)+' ',count);row.appendChild(cell)
 }
 const q=d.latest
 const safe=n=>number(n)&&n>0&&n<=8640000000000000
 if(!q||!safe(q.at)||!['pending','review','answered','applied'].includes(q.phase)||!d[q.phase])return
 if(q.phase!=='pending'&&(!safe(q.answered)||q.answered<q.at))return
 if(q.phase==='applied'&&(!safe(q.applied)||q.applied<q.answered))return
 const line=(label,at)=>{
   const cell=document.createElement('span')
   cell.textContent=label
   if(at){
     const t=document.createElement('time')
     t.dateTime=new Date(at).toISOString()
     t.textContent=time(at)
     t.title=detail(at)
     cell.append(' ',t)
   }
   item.appendChild(cell)
 }
 item.hidden=false
 item.setAttribute('aria-label',w2(5))
 line(w2(3),q.at)
 if(q.phase!=='pending')line(w2(4),q.answered)
 if(q.phase==='review')line(w2(0))
 if(q.phase==='pending')line(w(5))
 if(q.phase==='applied'){
   line(w2(2),q.applied)
   const steps=Array.isArray(q.history)?q.history.slice(-29):[]
   for(const step of [...steps,q.task]){
     const i=['planned','active','blocked','done'].indexOf(step?.phase)
     if(i>=0&&safe(step.at))line(plans()[i],step.at)
   }
 }
}
function reset(){
 stopWatching();after=0
 last=null;el('again').disabled=true;el('card').setAttribute('data-reading','')
 changed('state',w(0));changed('at','');changed('hint','')
 el('at').removeAttribute('datetime');el('at').removeAttribute('title')
 el('totals').hidden=el('life').hidden=el('item').hidden=el('work').hidden=true
 el('route').replaceChildren()
 clearTimeout(timeout);timeout=setTimeout(()=>show({status:'unavailable'}),20000)
}
function show(data,live=false){
 if(disposed||!data)return
 const d=data.structuredContent||data
 if(!live&&after&&number(d.cursor)&&d.cursor<=after)return
 if(!live)stopWatching()
 clearTimeout(timeout);active=null
 after=number(d.cursor)?d.cursor:0
 const checking=after>0&&d.status==='checking'&&Array.isArray(d.steps)&&d.steps.length>0&&d.steps.length<=3&&
   d.steps.every((s,i)=>s?.phase===phaseOrder[i]&&number(s.at)&&s.at>0&&s.at<=Date.now()+86400000&&(!i||s.at>=d.steps[i-1].at))
 const ok=d.status==='verified'&&['tasks','expenses','pending'].every(k=>number(d[k]))&&
   typeof d.at==='string'&&Number.isFinite(Date.parse(d.at))&&d.more===false&&d.partial===false
 last=d;el('card').toggleAttribute('data-reading',checking)
 el('again').disabled=checking;el('again').hidden=!hasBridge()
 el('totals').hidden=!ok;el('life').hidden=el('item').hidden=el('work').hidden=true
 changed('state',checking?phaseName(d.steps.length-1)+' · '+d.steps.length+'/4':w(ok?1:d.status==='panel_required'?11:12))
 changed('hint',ok?watching?w2(6):w(10):'')
 el('hint').toggleAttribute('data-live',watching)
 const instant=ok?Date.parse(d.at):checking?d.steps.at(-1).at:undefined
 changed('at',instant?time(instant):'')
 if(instant){el('at').dateTime=new Date(instant).toISOString();el('at').title=detail(instant)}
 else {el('at').removeAttribute('datetime');el('at').removeAttribute('title')}
 route(ok||checking?d.steps:Array.isArray(d.steps)?d.steps.slice(0,3):[])
 if(checking){
   if(!document.hidden){timeout=setTimeout(stale,silence);wait()}
   const s=d.pickup
   if(d.steps.length===1&&s?.phase==='reading'&&number(s.at)&&s.at>=d.steps[0].at&&s.at<=Date.now()+86400000){
     // Keep the queued cursor for clients on the ordered protocol. Paint
     // the server's second event immediately, before its independent wait.
     queueMicrotask(()=>{
       if(disposed||last!==d)return
       const steps=[...d.steps,{phase:'reading',at:s.at}]
       last={...d,steps}
       changed('state',phaseName(1)+' · 2/4')
       changed('at',time(s.at));el('at').dateTime=new Date(s.at).toISOString();el('at').title=detail(s.at)
       route(steps)
     })
   }
   return
 }
 if(!ok){after=0;return}
 changed('queue',String(d.pending))
 el('queue').toggleAttribute('data-clear',!d.pending)
 changed('tasks',String(d.tasks))
 changed('expenses',String(d.expenses))
 lifecycle(d)
 wait()
}
document.addEventListener('visibilitychange',()=>{
 if(disposed)return
 if(document.hidden){
   if(last?.status==='checking'){clearTimeout(timeout);stopWatching()}
   else stale()
 }else if(after&&last?.status==='checking'){timeout=setTimeout(stale,silence);wait()}
 else if(after&&last?.status==='verified')wait()
})
function message(e){
 if(disposed||e.source!==parent||e.data?.jsonrpc!=='2.0')return
 const {id,method,result,params,error}=e.data
 if(id===1&&result&&!ready){
   ready=true;host=!!result.hostCapabilities?.serverTools
   locale(result.hostContext?.locale);post({method:'ui/notifications/initialized',params:{}})
 }else if(!method&&subscriptions.has(id)){receive(id,error?null:result)}
 else if(observerId!==null&&id===observerId&&!method){update(error?null:result)}
 else if(active!==null&&id===active&&!method){show(error?{}:result||{})}
 else if(method==='ui/notifications/tool-result'&&active===null)show(params)
 else if(method==='ui/notifications/tool-cancelled')show({steps:last?.status==='checking'?last.steps:[]})
 else if(method==='ui/notifications/host-context-changed'&&params?.locale)locale(params.locale)
 else if(method==='ui/resource-teardown'){
   stopWatching();clearTimeout(timeout);observer.disconnect();post({id,result:{}});disposed=true
 }
}
el('again').onclick=async()=>{
 if(active!==null||disposed)return
 reset();const id=active=++seq
 const name='bos_dot_follow',args={after:0}
 if(host)post({id,method:'tools/call',params:{name,arguments:args}})
 else try{const r=await window.openai.callTool(name,args);if(active===id)show(r)}catch{if(active===id)show({})}
}
const observer=new ResizeObserver(()=>{if(ready)post({method:'ui/notifications/size-changed',params:{height:Math.ceil(document.body.getBoundingClientRect().height)}})})
observer.observe(document.body)
window.addEventListener('message',message)
window.addEventListener('openai:set_globals',e=>{if(active===null&&e.detail?.globals?.toolOutput)show(e.detail.globals.toolOutput)})
locale(window.openai?.locale);reset();if(window.openai?.toolOutput)show(window.openai.toolOutput)
post({id:1,method:'ui/initialize',params:{protocolVersion:'2026-01-26',appInfo:{name:'bos-cloud-check',version:'${workspaceVersion}'},appCapabilities:{}}})
})()
</script></body></html>`
