const el=id=>document.getElementById(id),params=new URL(location.href).searchParams
const languages=['uk','ru','en','he']
const language=languages.find(l=>l===params.get('lang'))??languages.find(l=>navigator.language.startsWith(l))??'uk'
const t=(...strings)=>strings[languages.indexOf(language)]
document.documentElement.lang=language
document.documentElement.dir=language==='he'?'rtl':'ltr'
el('lang').value=language
const roleNames={
  employee:t('Власник','Владелец','Owner','בעלים'),finance:t('Фінанси','Финансы','Finance','כספים'),
  buyer:t('Баєр','Байер','Buyer','מדיה'),colleague:t('Колега','Коллега','Teammate','עמית'),customer:t('Клієнт','Клиент','Customer','לקוח')
}
const locations={
  space:['Workspace 3D','/crm?view=space'],suite:['bOS Core','/crm?view=suite'],
  finance:['bOS Finance','/crm?view=finance&show=ledger'],
  leads:[t('Заявки','Заявки','Leads','פניות'),'/crm?view=leads'],
  tracker:['Tracker','/buyer?view=traffic&channel=meta'],aio:['AIO','/crm?view=aio'],adspower:['AdsPower','/crm?view=adspower'],
  trading:['bOS Trading','/crm?view=trading'],crm:['CRM','/crm?view=service'],chat:[t('Чати','Чаты','Chats','צ׳אטים'),'/crm?view=chat'],
  plan:[t('Завдання','Задачи','Tasks','משימות'),'/crm?view=plan'],
  customer:[roleNames.customer,'/client?lang='+language]
}
const allowed={employee:['space','suite','finance','tracker','aio','adspower','leads','crm','trading','chat','plan'],
  buyer:['aio','adspower','tracker','space','chat','plan','suite'],finance:['finance','space','chat','plan','suite'],
  colleague:['space','chat','plan','suite'],customer:['customer']}
const role=el('role'),destination=el('destination')
role.setAttribute('aria-label',t('Роль','Роль','Role','תפקיד'))
destination.setAttribute('aria-label',t('Перейти','Перейти','Go to','מעבר'))
for(const [k,v] of Object.entries(roleNames))role.add(new Option(v,k))
const localePath=language==='uk'?'/':'/'+language+'/'
el('install').href=localePath+'install/'
el('install').title=t('Встановити на Mac','Установить на Mac','Install on Mac','התקנה ב־Mac')
el('home').href=localePath
el('note').textContent=t('Тестові дані · лише ця вкладка','Тестовые данные · в этой вкладке','Sample data · this tab only','נתוני דוגמה בכרטיסייה זו')
el('reset').title=t('Почати спочатку','Начать заново','Reset demo','איפוס ההדגמה')
el('reset').setAttribute('aria-label',el('reset').title)
el('task').textContent=t('Отримати завдання','Получить задачу','Receive task','קבלת משימה')
el('retry').textContent=t('Повторити','Повторить','Retry','ניסיון נוסף')
const options=el('options'),actions=el('actions')
options.setAttribute('aria-label',t('Дії в демо','Действия в демо','Demo actions','פעולות בהדגמה'))
el('sample').textContent=el('note').textContent
el('reset').querySelector('span').textContent=el('reset').title
el('lang').setAttribute('aria-label',t('Мова демо','Язык демо','Demo language','שפת ההדגמה'))
const optionsOpen=()=>options.getAttribute('aria-expanded')==='true'
function closeOptions(focus=false){
  if(!optionsOpen())return
  options.setAttribute('aria-expanded','false')
  if(focus)options.focus()
}
options.onclick=()=>options.setAttribute('aria-expanded',String(!optionsOpen()))
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeOptions(true)})
const outside=event=>{if(!options.contains(event.target)&&!actions.contains(event.target))closeOptions()}
document.addEventListener('pointerdown',outside)
document.addEventListener('focusin',outside)
window.addEventListener('blur',()=>{if(document.activeElement?.tagName==='IFRAME')closeOptions()})
matchMedia('(max-width:735px)').addEventListener('change',()=>closeOptions())
const loading=t('Готуємо тестові дані у вкладці…','Готовим тестовые данные во вкладке…','Preparing sample data in this tab…','מכינים נתוני דוגמה בכרטיסייה…')
el('status').textContent=loading
const failure=t('Не вдалося відкрити демо. Спробуйте ще раз.','Не удалось открыть демо. Повторите попытку.','The demo could not load. Please try again.','לא ניתן לפתוח את ההדגמה. נסו שוב.')
const disabled=t('Зовнішні підключення доступні у власному просторі.','Внешние подключения доступны в своём пространстве.','External connections need your own workspace.','חיבורים חיצוניים זמינים בסביבה שלכם.')
const prompt=t('Скинути тестові зміни й почати спочатку?','Сбросить тестовые изменения и начать заново?','Reset demo changes and start over?','לאפס את השינויים בהדגמה ולהתחיל מחדש?')
const stage=el('stage'),splash=el('splash')
const inflight=new Map()
let loadingTimer,toastTimer,current,seq=0,worker,room
const toast=message=>{
  clearTimeout(toastTimer)
  el('notice').hidden=false
  el('notice').textContent=message
  toastTimer=setTimeout(()=>el('notice').hidden=true,5000)
}
function setLoading(on){
  clearTimeout(loadingTimer)
  stage.setAttribute('aria-busy',String(on))
  splash.hidden=!on
  if(on)loadingTimer=setTimeout(failed,42000)
  role.disabled=destination.disabled=el('task').disabled=on
}
function failed(){
  setLoading(true)
  clearTimeout(loadingTimer)
  el('status').textContent=failure
  el('retry').hidden=false
}
function send(packet,done){
  const id=++seq
  inflight.set(id,done)
  worker.postMessage({...packet,id})
  return id
}
function mount(who,key){
  setLoading(true)
  current?.dispose()
  const iframe=document.createElement('iframe'),ids=new Map()
  iframe.title='Money Station · '+roleNames[who]
  role.value=who
  destination.replaceChildren(...allowed[who].map(x=>new Option(locations[x][0],x)))
  destination.value=allowed[who].includes(key)?key:allowed[who][0]
  destination.hidden=who==='customer'
  el('task').hidden=who!=='employee'
  const path=locations[destination.value][1]+(destination.value==='crm'?'&case='+room:'')
  const {port1,port2}=new MessageChannel()
  const dispose=()=>{
    for(const id of ids.values()){worker.postMessage({op:'cancel',id});inflight.delete(id)}
    ids.clear()
    port1.close()
    iframe.remove()
  }
  current={who,port:port1,dispose,iframe,port2,path}
  port1.onmessage=({data:m})=>{
    if(current?.port!==port1)return
    if(m.op==='ready')setLoading(false)
    else if(m.op==='route'&&who!=='customer'){
      const key=m.view==='service'?'crm':m.view==='traffic'?'tracker':m.view
      if(!allowed[who].includes(key)){
        if(!destination.options[0]?.disabled){
          const opt=new Option(t('Перейти…','Перейти…','Go to…','מעבר…'),'')
          opt.disabled=true
          destination.prepend(opt)
        }
        destination.value=''
      }else destination.value=key
    }
    else if(m.op==='failed')failed()
    else if(m.op==='disabled')toast(disabled)
    else if(m.op==='busy')toast(t('Закрийте діалог і повторіть.','Закройте диалог и повторите.','Close the dialog and try again.','סגרו את החלון ונסו שוב.'))
    else if(m.op==='cancel'){
      const id=ids.get(m.id)
      if(id){inflight.delete(id);ids.delete(m.id);worker.postMessage({op:'cancel',id})}
    }else if(m.op==='api'){
      const id=send({...m,role:who},reply=>{ids.delete(m.id);port1.postMessage({...reply,id:m.id})})
      ids.set(m.id,id)
    }
  }
  iframe.src='/demo/desk/'
  stage.replaceChildren(iframe)
}
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==current?.iframe.contentWindow||e.data?.op!=='frame'||!current.port2)return
  e.source.postMessage({op:'seat',lang:language,path:current.path},location.origin,[current.port2])
  current.port2=null
})
role.onchange=()=>mount(role.value)
destination.onchange=()=>{
  const key=destination.value
  current.port.postMessage({op:'goto',path:locations[key][1]+(key==='crm'?'&case='+room:'')})
}
el('task').onclick=()=>{
  closeOptions(true)
  el('task').disabled=true
  send({op:'assign'},r=>{
    el('task').disabled=false
    if(!r.ok)return toast(failure)
    current.port.postMessage({op:'refresh'})
    if(current.who==='employee'){
      destination.value='plan'
      destination.onchange()
      el('task').textContent=t('До завдання','К задаче','View task','למשימה')
    }
  })
}
el('retry').onclick=()=>location.reload()
el('reset').onclick=()=>{if(confirm(prompt))location.reload()}
el('lang').onchange=()=>{
  if(!confirm(prompt)){el('lang').value=language;return}
  params.set('lang',el('lang').value)
  params.set('role',role.value)
  if(destination.value)params.set('view',destination.value)
  location.search=params.toString()
}
try{
  setLoading(true)
  worker=new Worker('/demo/workspace.js',{name:'bOS · Money Station DEMO'})
  worker.onmessage=({data})=>{const f=inflight.get(data.id);inflight.delete(data.id);f?.(data)}
  worker.onerror=failed
  send({op:'boot',lang:language},r=>{
    if(!r.ok)return failed()
    room=r.room
    const who=params.get('role')
    mount(Object.hasOwn(roleNames,who)?who:'employee',params.get('view'))
  })
}catch{failed()}
