// A network-free ChatGPT Apps SDK resource. The sole action is a host
// tool call for the same, role-filtered snapshot with a new interval.
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
export const activityMarkup=String.raw`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;color-scheme:light dark;font:14px/1.45 system-ui,-apple-system,sans-serif;--bg:#fcfcfe;--panel:#f4f4fa;--fg:#1a2030;--muted:#535f76;--edge:#dbdeea;--accent:#5d46ac;--chip:#edeafa;color:var(--fg);background:var(--bg);font-variant-numeric:tabular-nums}
@media(prefers-color-scheme:dark){body{--bg:#12141d;--panel:#1a1d2b;--fg:#f3f5ff;--muted:#b3b9cd;--edge:#303448;--accent:#c6bbff;--chip:#302c49}}
[hidden]{display:none!important}main{padding:16px;max-width:880px;margin:auto}header,.row,.foot,button,.tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header,.row,.foot{justify-content:space-between}h1{font-size:16px;letter-spacing:-.03em;line-height:1.3;margin:0}header span,#status,small,.foot{color:var(--muted);font-size:12px}
button,select{cursor:pointer;background:var(--panel);color:var(--fg);border:1px solid var(--edge);font:inherit;font-size:13px;border-radius:10px;padding:7px 10px;justify-content:center;min-height:36px}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}button:hover{background:var(--chip)}:disabled{opacity:.52;cursor:default}
strong{font-size:24px;line-height:1.2;font-weight:650;letter-spacing:-.04em}#status{padding:24px 12px;text-align:center}
.totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding-block:16px}
.totals span{display:grid;align-content:start;gap:3px;padding-inline:12px;border-inline-start:1px solid var(--edge);overflow-wrap:anywhere}
.totals span:first-child{padding-inline-start:0;border:0}
.scene{display:grid;grid-template-columns:1.3fr 1fr;border:1px solid var(--edge);border-radius:16px;overflow:hidden;background:var(--panel)}
.map{position:relative;min-width:0;background:radial-gradient(ellipse at 42% 34%,#272944,#10121e);padding:10px 0}
canvas{display:block;width:100%;height:100%;position:absolute;inset:0}
#places{padding:10px;display:grid;gap:2px;align-content:center}
#places button{background:transparent;display:flex;flex-wrap:nowrap;gap:8px;justify-content:flex-start;border:1px solid transparent;min-height:31px;padding:5px 8px;text-align:start}
#places button b{margin-inline-start:auto}#places button[aria-pressed=true]{background:var(--bg);border-color:var(--edge)}
.dot{height:9px;width:9px;border-radius:3px;box-shadow:inset 0 0 0 1px #10121e30}
#trail{display:grid;gap:8px;margin:14px 0 8px}
#caption{display:flex;gap:7px;font-size:13px;flex-wrap:wrap;align-items:baseline}time{color:var(--muted)}
input{min-width:40px;width:100%;accent-color:var(--accent);margin:0}.index{white-space:nowrap;color:var(--muted);font-size:12px}
.foot{border-block-start:1px solid var(--edge);padding-block-start:10px;margin-block-start:12px;gap:6px 12px}
#breakdown{display:flex;gap:4px 12px;flex-wrap:wrap}
#note{margin:12px 0 0;color:var(--muted);font-size:13px}
#play{padding:5px 10px;min-height:32px;color:var(--accent);font-weight:550;background:var(--chip);border:none}
#rangeBox{display:grid;grid-template-columns:auto minmax(40px,1fr) auto;gap:10px;align-items:center}
@media(max-width:465px){main{padding:12px}.scene{grid-template-columns:1fr}.map{min-height:180px}#places{grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;padding:6px}
#places button{font-size:12px;padding:4px 5px}h1{font-size:15px}.totals span{padding-inline:7px}.totals{padding-block:12px}strong{font-size:20px}button,select{padding:6px 8px}}
header,.tools{flex-wrap:wrap}
#live{color:var(--muted);gap:5px}
#live[aria-pressed=true]{color:var(--accent);background:var(--chip)}
#live::before{content:'';height:7px;width:7px;border-radius:20px;background:currentColor}
#live[aria-pressed=true]::before{background:#20b592}
@media(max-width:465px){.tools{gap:4px}#live{font-size:12px}}
</style></head>
<body><main><header><div><h1 id="heading">bOS</h1><span id="stamp"></span></div>
<div class="tools"><button id="live" type="button" aria-pressed="false" hidden></button><select id="interval" disabled></select><button id="refresh" disabled></button></div></header>
<div id="status" role="status"></div>
<section id="content" hidden>
<div class="totals"><span><strong id="total"></strong><small id="logs"></small></span><span><strong id="count"></strong><small id="people"></small></span><span><strong id="checks"></strong><small id="agent"></small></span></div>
<div class="scene"><div class="map"><canvas id="map" aria-hidden="true"></canvas></div><div id="places"></div></div>
<div id="trail" hidden><div class="row"><div id="caption" role="status"></div><small id="summary"></small></div>
<div id="rangeBox"><button id="play"></button><input id="range" type="range" min="0" step="1"><span class="index" id="position"></span></div></div>
<p id="note"></p>
<div class="foot"><div id="breakdown"></div></div>
</section>
</main><script>
(()=>{
'use strict'
const labels={
 uk:['Робота команди','Моя робота','Перевіряю журнал…','Відкрий приватний простір bOS і повтори перевірку.','Дані не підтверджено. Онови картку.','Оновити','Період','15 хв','1 год','8 год','24 год','Записи','Учасники','Події Dot','Простір','Завдання','Продажі','Трафік','Фінанси','Дія на сервері','Навігація','Позначка','Подія Dot','Відтворити','Пауза','Останні події','За цей період записів немає.','У цьому розділі немає подій серед останніх записів.','Подія','Стан на','Показано','із'],
 en:['Team activity','My activity','Checking the log…','Open your private bOS workspace and retry.','Unverified data. Refresh this card.','Refresh','Interval','15 min','1 hour','8 hours','24 hours','Log entries','Participants','Dot events','Workspace','Tasks','Sales','Traffic','Finance','Server action','Navigation','Manual marker','Dot event','Replay','Pause','Latest events','No entries in this period.','No events in this area among the latest entries.','Event','As of','Showing','of'],
 ru:['Работа команды','Моя работа','Проверяю журнал…','Открой личное пространство bOS и повтори проверку.','Нет подтверждения. Обнови карточку.','Обновить','Период','15 мин','1 час','8 часов','24 часа','Записи','Участники','События Dot','Пространство','Задачи','Продажи','Трафик','Финансы','Действие на сервере','Навигация','Отметка','Событие Dot','Повтор','Пауза','Последние события','За этот период записей нет.','В последних записях нет событий этого раздела.','Событие','По состоянию на','Показано','из'],
 he:['פעילות הצוות','הפעילות שלי','בודק את היומן…','יש לפתוח את מרחב העבודה הפרטי של bOS ולנסות שוב.','הנתונים לא אומתו. יש לרענן את הכרטיס.','רענון','טווח','15 דקות','שעה','8 שעות','24 שעות','רשומות','משתתפים','אירועי Dot','מרחב','משימות','מכירות','תנועה','כספים','פעולת שרת','ניווט','סימון','אירוע Dot','הפעלה','השהיה','אירועים אחרונים','אין רשומות בתקופה זו.','אין אירועים באזור זה בין הרשומות האחרונות.','אירוע','נכון ל','מוצג','מתוך']
}
const $=id=>document.getElementById(id),put=(id,val)=>{$(id).textContent=String(val)}
const areas=['dot','workspace','plan','sales','traffic','finance'],kinds=['committed','navigation','declared','agent']
const palette=['#b8a1ff','#7dd5ff','#74dfc9','#f6a97e','#93aaff','#f0c974'],periods=[15,60,480,1440]
let lang='en',label=labels.en,arr=[],ix=0,now,filter='',timer,host=false,ready=false,disposed=false,counter=1,pending=0,timeout
const post=data=>{if(!disposed&&parent!==window)parent.postMessage({jsonrpc:'2.0',...data},'*')}
const name=k=>k==='dot'?'Dot':label[13+areas.indexOf(k)]
const clock=n=>new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(n)
const whole=n=>Number.isSafeInteger(n)&&n>=0
const measure=(record,list,n)=>record&&Object.keys(record).length===list.length&&list.every(k=>whole(record[k]))&&list.reduce((v,k)=>v+record[k],0)===n
function verified(d){
 return d&&d.status==='verified'&&['team','mine'].includes(d.scope)&&periods.includes(d.minutes)&&whole(d.total)&&whole(d.at)&&d.at>0&&d.at<=8640000000000000&&
   whole(d.participants)&&d.participants<=d.total&&measure(d.places,areas,d.total)&&measure(d.kinds,kinds,d.total)&&
   Array.isArray(d.recent)&&d.recent.length===Math.min(d.total,12)&&d.recent.every((e,i)=>e&&areas.includes(e.area)&&kinds.includes(e.kind)&&whole(e.at)&&e.at>=d.at-60000*d.minutes&&e.at<=(d.recent[i-1]?.at??d.at))
}

const liveLabels={uk:['Наживо','Поновити наживо'],ru:['В эфире','Возобновить'],en:['Live','Resume live'],he:['בשידור חי','חזרה לשידור חי']}
let inView=false,enabled=false,initial=false,until=0,poll,background=false
let newest=0,invalidated=false
// A host can replay the original tool output when restoring an iframe.
// Never let that overwrite a newer check, a replay or an access failure.
function pushed(reply){
 if(disposed||pending)return
 const d=reply?.structuredContent||reply
 if(verified(d)&&initial&&(d.at<newest||d.at===newest&&(invalidated||!!now)||!visible()||timer))return
 show(reply)
}
const canRead=()=>host||typeof window.openai?.callTool==='function'
function liveButton(){
 const b=$('live')
 b.title=enabled?({uk:'Призупинити оновлення',en:'Pause updates',ru:'Приостановить обновления',he:'השהיית עדכונים'})[lang]:liveLabels[lang][1]
 b.hidden=!now||!canRead()
 b.setAttribute('aria-pressed',String(enabled))
 put('live',liveLabels[lang][enabled?0:1])
}
function pauseLive(){
 enabled=false;clearTimeout(poll)
 if(background&&pending){pending=0;clearTimeout(timeout);background=false;state()}
 liveButton()
}
function visible(){return !disposed&&inView&&!document.hidden}
function syncLive(){
 clearTimeout(poll)
 if(!enabled||!now||!canRead()||!visible()||pending||timer)return
 if(performance.now()>=until){pauseLive();return}
 poll=setTimeout(()=>{
   if(enabled&&visible()&&!pending&&!timer&&now&&canRead()){
     if(performance.now()>=until)pauseLive()
     else query(true)
   }
 },6000)
}
function resumeLive(){
 enabled=true;until=performance.now()+900000;liveButton();syncLive()
}
function visibility(){
 if(!visible()){
   clearTimeout(poll)
   if(background&&pending){clearTimeout(timeout);pending=0;background=false;state()}
   stop()
 }else syncLive()
}
const seen=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
 inView=entries[entries.length-1].isIntersecting
 visibility()
}):null
if(seen)seen.observe(document.documentElement);else inView=true
$('live').onclick=()=>{
 if(enabled)pauseLive()
 else{stop();resumeLive();if(!pending)query(true)}
}

function locale(l){
 const code=String(l||navigator.language).toLowerCase().split('-')[0]
 lang=Object.hasOwn(labels,code)?code:'en';label=labels[lang]
 document.documentElement.lang=lang;document.documentElement.dir=lang==='he'?'rtl':'ltr'
 put('refresh',label[5]);$('interval').setAttribute('aria-label',label[6])
 $('interval').replaceChildren(...periods.map((v,i)=>new Option(label[i+7],String(v))))
 $('interval').value=String(now?.minutes||60);$('range').setAttribute('aria-label',label[28])
 put('logs',label[11]);put('people',label[12]);put('agent',label[13])
 if(now&&!pending)show(now,true);else if(!now)put('status',label[2])
 liveButton()
}
function state(){
 const b=canRead()
 $('refresh').disabled=$('interval').disabled=!b||!!pending&&!background
 liveButton()
}
function stop(){clearInterval(timer);timer=null;put('play','▷ '+label[23])}
function show(data,preserve=false){
 if(disposed)return
 const d=data?.structuredContent||data
 const auto=background,retain=preserve||auto
 clearTimeout(timeout);pending=0;background=false;stop();state()
 if(!verified(d)||auto&&(d.minutes!==now?.minutes||d.scope!==now?.scope||d.at<now.at)){
   pauseLive();initial=true;invalidated=true
   $('content').hidden=true;$('status').hidden=false
   put('status',d?.status==='panel_required'?label[3]:label[4]);put('stamp','');put('heading','bOS');now=undefined;arr=[];liveButton()
   return
 }
 const same=auto&&now&&d.total===now.total&&d.participants===now.participants&&
   JSON.stringify([now.kinds,now.places,now.recent])===JSON.stringify([d.kinds,d.places,d.recent])
 newest=Math.max(newest,d.at);invalidated=false
 now=d;if(!retain)filter=''
 $('content').hidden=false;$('status').hidden=true
 if(!initial){
   initial=true
   // A historic conversation can mount many old cards. Only a just-issued
   // snapshot may start following, and only while the host displays it.
   if(Math.abs(Date.now()-d.at)<45000)resumeLive()
 }
 liveButton();syncLive()
 if(same){put('stamp',label[29]+' '+clock(d.at));return}
 put('heading',label[d.scope==='team'?0:1]);put('stamp',label[29]+' '+clock(d.at));$('interval').value=String(d.minutes)
 put('total',d.total);put('count',d.participants);put('checks',d.kinds.agent)
 $('places').replaceChildren(...areas.map((a,i)=>{
   const b=document.createElement('button'),v=document.createElement('b'),m=document.createElement('span')
   b.type='button';b.dataset.area=a;m.className='dot';m.style.backgroundColor=palette[i];v.textContent=String(d.places[a])
   b.append(m,document.createTextNode(name(a)),v)
   b.onclick=()=>{filter=filter===a?'':a;select()}
   return b
 }))
 $('breakdown').replaceChildren(...kinds.slice(0,3).map((a,i)=>{
   const v=document.createElement('span');v.textContent=label[i+19]+' · '+d.kinds[a];return v
 }))
 select()
}
function select(){
 stop()
 arr=now.recent.slice().reverse().filter(e=>!filter||e.area===filter)
 $('trail').hidden=arr.length===0;$('note').hidden=!!arr.length
 put('note',now.total?label[27]:label[26])
 $('play').disabled=$('range').disabled=arr.length<2
 $('range').max=String(Math.max(0,arr.length-1))
 for(const b of $('places').children)b.setAttribute('aria-pressed',String(filter===b.dataset.area))
 put('summary',label[30]+' '+arr.length+' '+label[31]+' '+(filter?now.places[filter]:now.total))
 step(Math.max(0,arr.length-1))
}
function step(n){
 ix=n;$('range').value=String(n)
 const e=arr[n]
 if(e){
   const t=document.createElement('time'),b=document.createElement('b')
   t.textContent=clock(e.at);b.textContent=name(e.area)
   $('caption').replaceChildren(t,b,document.createTextNode(label[19+kinds.indexOf(e.kind)]))
   put('position',(n+1)+' / '+arr.length)
 }
 draw()
}
$('range').oninput=e=>{pauseLive();stop();step(Number(e.target.value))}
$('play').onclick=()=>{
 pauseLive()
 if(timer){stop();return}
 if(ix>=arr.length-1)step(0)
 put('play','Ⅱ '+label[24])
 timer=setInterval(()=>{if(++ix>=arr.length-1)stop();step(Math.min(ix,arr.length-1))},1050)
}
// Bars and the marker are projected from one common 3D grid. Do not generate
// activity on an empty time range.
function draw(){
 if(!now||disposed)return
 const c=$('map'),w=c.clientWidth,h=c.clientHeight,k=Math.min(2,window.devicePixelRatio||1)
 if(!w||!h)return
 c.width=Math.floor(w*k);c.height=Math.floor(h*k)
 const g=c.getContext('2d');if(!g)return
 const z=Math.min(w/282,h/212)
 g.scale(k*z,k*z);g.translate(w/(z*2),h/(z*2)+23)
 const point=(x,y,l=0)=>[(x-y)*50,(x+y)*32-l]
 function path(points,color,stroke){
   g.beginPath()
   for(const [x,y] of points)g.lineTo(x,y)
   if(color){g.closePath();g.fillStyle=color;g.fill()}
   if(stroke){g.strokeStyle=stroke;g.stroke()}
 }
 for(let i=-6;i<=6;i++){
   path([point(i/2,-3),point(i/2,3)],null,'#3b3e5860')
   path([point(-3,i/2),point(3,i/2)],null,'#3b3e5860')
 }
 const maximum=Math.max(1,...Object.values(now.places))
 const highlighted=arr[ix]?.area||filter
 const m=[]
 for(const i of [0,1,3,2,4,5]){
   const a=areas[i],x=i%3-1,y=Math.floor(i/3)-.5
   const selected=highlighted===a,value=now.places[a]
   const top=4+value/maximum*27
   const tint=palette[i],hue=value||selected?tint:'#5a6485'
   g.globalAlpha=filter&&a!==filter ? .38 : 1
   const square=l=>[point(x-.36,y-.36,l),point(x+.36,y-.36,l),point(x+.36,y+.36,l),point(x-.36,y+.36,l)]
   const base=square(0),upper=square(top)
   g.shadowColor=selected?tint:'#03040d';g.shadowBlur=selected?16:6
   path(base,'#111420');g.shadowBlur=0
   path([base[3],base[2],upper[2],upper[3]],hue+'63',hue+'70')
   path([base[1],base[2],upper[2],upper[1]],hue+'35',hue+'54')
   path(upper,value?hue:'#30384f',selected?'#fff':hue)
   const pos=point(x,y,top)
   g.textAlign='center';g.textBaseline='middle';g.font='600 12px system-ui';g.fillStyle=value?'#151829':'#bbc4de'
   g.fillText(String(value),pos[0],pos[1],46)
   if(selected&&arr[ix])m.push(pos)
 }
 g.globalAlpha=1
 if(m.length){
   const [x,y]=m[0];g.translate(x,y-20);g.fillStyle='#efeaff';g.shadowBlur=12;g.shadowColor='#ad91ff'
   if(arr[ix].kind==='agent'){
     g.beginPath();g.roundRect(-13,-12,26,17,7);g.fill();g.shadowBlur=0;g.fillStyle='#1f2040'
     g.beginPath();g.roundRect(-10,-10,20,13,6);g.fill();g.fillStyle='#8de5fa'
     g.fillRect(-6,-6,3,5);g.fillRect(3,-6,3,5)
   }else{
     g.beginPath();g.arc(0,-10,4,0,Math.PI*2);g.fill()
     g.beginPath();g.roundRect(-7,-4,14,7,[6,6,2,2]);g.fill()
   }
 }
}
function query(auto=false){
 if(disposed||!canRead())return
 if(!auto&&pending&&background){clearTimeout(timeout);pending=0}
 if(pending)return
 clearTimeout(poll)
 const id=pending=++counter
 background=auto
 stop();state();if(!auto)put('stamp',label[2])
 const args={minutes:Number($('interval').value)},name='bos_workspace_activity'
 timeout=setTimeout(()=>{if(id===pending)show(null)},13000)
 if(host)post({id,method:'tools/call',params:{name,arguments:args}})
 else Promise.resolve().then(()=>window.openai.callTool(name,args)).then(r=>{if(id===pending)show(r)},()=>{if(id===pending)show(null)})
}
$('interval').onchange=$('refresh').onclick=()=>query()
const observer=new ResizeObserver(()=>{draw();if(ready)post({method:'ui/notifications/size-changed',params:{height:Math.ceil(document.body.getBoundingClientRect().height)}})})
observer.observe(document.body)
document.addEventListener('visibilitychange',visibility)
addEventListener('message',e=>{
 if(disposed||e.source!==parent||e.data?.jsonrpc!=='2.0')return
 const {id,result,method,params,error}=e.data
 if(id===1&&result&&!ready){ready=true;host=!!result.hostCapabilities?.serverTools;locale(result.hostContext?.locale);state();post({method:'ui/notifications/initialized',params:{}})}
 else if(!method&&pending&&id===pending)show(error?null:result)
 else if(method==='ui/notifications/tool-result')pushed(params)
 else if(method==='ui/notifications/tool-cancelled')show(null)
 else if(method==='ui/notifications/host-context-changed'&&params?.locale)locale(params.locale)
 else if(method==='ui/resource-teardown'){pauseLive();stop();clearTimeout(timeout);observer.disconnect();seen?.disconnect();post({id,result:{}});disposed=true;pending=0;now=undefined;arr=[]}
})
addEventListener('openai:set_globals',e=>{if(e.detail?.globals?.toolOutput)pushed(e.detail.globals.toolOutput)})
locale(window.openai?.locale);state();if(window.openai?.toolOutput)show(window.openai.toolOutput)
post({id:1,method:'ui/initialize',params:{protocolVersion:'2026-01-26',appInfo:{name:'bos-work-pulse',version:'${workspaceVersion}'},appCapabilities:{}}})
})()
</script></body></html>`
