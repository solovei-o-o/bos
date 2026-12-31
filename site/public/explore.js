'use strict'
// This preview has no account or API. It reuses the office's physical
// scene. All names and situations belong to the fictional walkthrough.
;(()=>{
 const panel=$('#preview3d'),open=$('#open3d'),world=$('#map-world'),alt=$('#map-alt')
 const toggle=$('#map-list'),pause=$('#map-pause'),bar=$('#map-bar'),action=$('#map-action')
 const locale=(uk,en,he,ru)=>[uk,en,he,ru][codes.indexOf(lang)]
 const messages=()=>({
  open:locale('Огляд 3D','3D tour','סיור בתלת־ממד','Обзор 3D'),
  left:locale('Повернути ліворуч','Rotate left','סיבוב שמאלה','Повернуть влево'),
  right:locale('Повернути праворуч','Rotate right','סיבוב ימינה','Повернуть вправо'),
  in:locale('Наблизити','Zoom in','התקרבות','Приблизить'),
  out:locale('Віддалити','Zoom out','התרחקות','Отдалить'),
  tilt:locale('Змінити кут','Tilt view','שינוי זווית','Изменить угол'),
  home:locale('До огляду','Reset view','איפוס תצוגה','Общий вид'),
  next:locale('Наступна зона','Next station','התחנה הבאה','Следующая зона'),
  prev:locale('Попередня зона','Previous station','התחנה הקודמת','Предыдущая зона'),
  helping:locale('Обери зону або поверни сцену стрілками','Pick a station or rotate with arrow keys','אפשר לבחור תחנה או לסובב בעזרת החצים','Выбери зону или поверни сцену стрелками'),
  still:locale('Зупинити рух','Pause animation','עצירת התנועה','Остановить движение'),
  move:locale('Увімкнути рух','Resume animation','הפעלת התנועה','Включить движение'),
  list:locale('Показати список зон','Show station list','רשימת תחנות','Список зон'),
  broken:locale('3D зараз недоступний. Обери зону зі списку.','3D is unavailable. Pick a station from this list.','התצוגה התלת־ממדית אינה זמינה. אפשר לבחור תחנה ברשימה.','3D сейчас недоступен. Выбери зону из списка.'),
  chat:locale('До розмови','Try the chat','מעבר לשיחה','К разговору'),
  workspace:locale('До офісу','Enter the office','כניסה למשרד','В офис'),
  install:locale('Встановлення','How to install','התקנה','Установка'),
  product:locale('Переглянути','See product','לצפייה','Посмотреть'),
  loading:locale('Готуємо простір…','Preparing the space…','מכינים את המרחב…','Готовим пространство…')
 })
 const rooms=()=>({
  workspace:[
   ['agent',locale('Помічник','Assistant','עוזר','Помощник'),
    locale('Обери місце в офісі. У чаті спробуй узгодити зустріч від імені Марти й Олега.','Pick a desk, or try arranging a meeting as Marta and Oleh in the chat.','אפשר לבחור עמדה או לתאם פגישה בשיחה בין מרתה לאולג.','Выбери место в офисе. В чате договорись о встрече от лица Марты и Олега.'),'chat'],
   ['tasks',locale('Завдання','Tasks','משימות','Задачи'),
    locale('Олег має відповісти Марті до обіду. На дошці видно відповідального й термін.','Oleh needs to reply to Marta before lunch. The board shows who owns the task and when it’s due.','אולג אמור לענות למרתה עד הצהריים. בלוח מופיעים האחראי והמועד.','Олегу нужно ответить Марте до обеда. На доске видны ответственный и срок.'),3],
   ['agenda',locale('Календар','Calendar','יומן','Календарь'),
    locale('Олег пропонує два варіанти. Який час підійде Марті? Перевір це з її помічником.','Oleh offers two times. Check with Marta’s assistant to see which one works for her.','אולג מציע שני מועדים. בודקים עם העוזר של מרתה מה מתאים לה.','Олег предлагает два времени. Спроси помощника Марты, какое ей подходит.'),'chat'],
   ['sales','CRM',
    locale('Марта залишила заявку. Узгодь з нею час у розмові, де збережеться спільне рішення.','Marta sent an inquiry. Agree on a time in the conversation and keep a shared record.','מרתה שלחה פנייה. מתאמים שעה בשיחה שבה ההחלטה נשמרת לשני הצדדים.','Марта оставила заявку. Согласуй время в чате, где сохранится общее решение.'),'chat'],
   ['team',locale('Команда','Team','צוות','Команда'),
    locale('Олег може покликати колегу. Особисті поради Марти залишаються з нею.','Oleh can bring in a teammate. Marta keeps her assistant’s suggestions private.','אולג יכול לצרף עמית. ההמלצות של העוזר של מרתה נשארות פרטיות.','Олег может позвать коллегу. Личные советы Марты остаются у неё.'),'chat'],
   ['focus',locale('Мій день','My day','היום שלי','Мой день'),
    locale('Обери одне завдання й увімкни таймер. Познач результат, коли перевіриш роботу.','Pick a task, start a timer and record the result once you’ve reviewed it.','בוחרים משימה ומפעילים טיימר. מסמנים תוצאה לאחר הבדיקה.','Выбери задачу, включи таймер и отметь результат после проверки.'),3],
   ['traffic','Tracker',
    locale('З якої сторінки прийшла Марта? Подивись, скільки відвідувачів кампанії залишили заявку.','Where did Marta come from? See how many visitors from a campaign sent an inquiry.','מאיזה עמוד הגיעה מרתה? אפשר לראות כמה מבקרים בקמפיין שלחו פנייה.','С какой страницы пришла Марта? Посмотри, сколько посетителей кампании оставили заявку.'),2]
  ],
  core:[
   ['nucleus','bOS Core',locale('Власник обирає інструменти й права. Перейди до 3D-офісу, щоб побачити, як ними користується команда.','The owner chooses tools and permissions. Enter the 3D office to see how the team works.','בעלי העסק בוחרים כלים והרשאות. במשרד התלת־ממדי אפשר לראות איך הצוות עובד.','Владелец выбирает инструменты и права. Загляни в 3D-офис команды.'),'workspace'],
   ['sales','CRM',locale('Менеджер бачить, хто чекає на відповідь. Після зустрічі можна надіслати документ на підпис.','See who is waiting for a reply. After the meeting, send a document for signature.','רואים מי ממתין לתשובה. לאחר הפגישה ניתן לשלוח מסמך לחתימה.','Менеджер видит, кто ждёт ответа. После встречи можно отправить документ на подпись.'),1],
   ['traffic','Tracker',locale('Баєр готує сторінку й форму у Studio. Власник перевіряє зміни перед запуском.','The buyer builds a page and form in Studio. The owner reviews the changes before launch.','מכינים עמוד וטופס בסטודיו. בעלי העסק בודקים את השינויים לפני ההשקה.','Байер готовит страницу и форму в Studio. Владелец проверяет изменения перед запуском.'),2],
   ['trading','Trading',locale('Перевір заявку на купівлю та комісію у тренувальному портфелі з віртуальними коштами.','Preview an order and its fee in a practice portfolio with simulated funds.','בודקים הוראת קנייה ועמלה בתיק לתרגול בכסף וירטואלי.','Проверь заявку на покупку и комиссию в учебном портфеле с виртуальными средствами.'),4],
   ['office','Workspace',locale('В одній кімнаті можна побачити розклад, почати роботу над завданням і написати колезі.','View your schedule, focus on a task or message a teammate in the same room.','רואים את היומן, מתמקדים במשימה ושולחים הודעה לעמית מאותו חדר.','В одной комнате можно увидеть расписание, начать задачу и написать коллеге.'),'workspace'],
   ['access',locale('Доступ','Access','גישה','Доступ'),
    locale('Кожен приєднується під своїм іменем. Помічник отримує лише погоджені дозволи на обмежений час.','Each person joins with their own account. The assistant receives only approved, time-limited permissions.','כל אדם מצטרף בחשבון אישי. העוזר מקבל רק הרשאות שאושרו לזמן מוגבל.','Каждый входит под своим именем. Помощник получает только одобренные права на ограниченный срок.'),'team'],
   ['links',locale('Сервіси','Services','שירותים','Сервисы'),
    locale('Компанія налаштовує сервіси на своєму сервері. Кожен підключає власний профіль окремо.','The company configures services on its server. Each person links their own account separately.','החברה מגדירה שירותים בשרת שלה. כל אדם מחבר את החשבון האישי בנפרד.','Компания настраивает сервисы на своём сервере. Каждый подключает личный профиль отдельно.'),'server']
  ]
 })
 const label=(button,text)=>{
  button.title=text
  button.setAttribute('aria-label',text)
 }
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 let source,view,scene='workspace',spot=0,serial=0,plain=false,moving=true,words,stations
 function fetchScene(){
   if(source)return source
   const script=document.createElement('script')
   script.src=document.querySelector('[data-hub]')?'/spatial.js':'./spatial.js'
   source=new Promise((done,fail)=>{
     script.onload=()=>done(window.bOSScene)
     script.onerror=()=>{script.remove();source=undefined;fail(new Error('scene'))}
     document.head.append(script)
   })
   return source
 }
 const command=(name,image)=>name.querySelector('use').setAttribute('href','#'+image)
 function buttons(){
   label(toggle,plain?words.open:words.list)
   command(toggle,plain?'cube':'list')
   label(pause,moving?words.still:words.move)
   command(pause,moving?'pause':'play')
   pause.hidden=motion.matches
 }
 function update(){
   const [,title,note,dest]=stations[spot]
   $('#map-count').textContent=(spot+1)+' / '+stations.length
   $('#map-copy h3').textContent=title
   $('#map-copy p').textContent=note
   $('#map-action span').textContent=words[dest]||(typeof dest==='number'?words.product:words.install)
   each('[data-stop]',node=>node.setAttribute('aria-pressed',String(Number(node.dataset.stop)===spot)))
 }
 function choose(i,jump=false){
   spot=(i+stations.length)%stations.length
   update()
   if(view){
     view.select(spot)
     if(jump)view.control(spot?'guide':'home')
   }else if(plain)alt.querySelector('[data-stop="'+spot+'"]')?.scrollIntoView({block:'nearest'})
 }
 function pin(item,i){
   const b=document.createElement('button')
   b.type='button'
   b.dataset.stop=String(i)
   if(!plain)b.dataset.seat=String(i)
   b.dir='auto'
   b.setAttribute('aria-label',item[1])
   b.title=item[1]
   const n=document.createElement('b')
   n.textContent=String(i+1)
   const name=document.createElement('span')
   name.textContent=item[1]
   b.append(n,name)
   b.onclick=()=>choose(i)
   return b
 }
 function release(discard=false){
   serial++
   view?.release(discard)
   view=null
   world.replaceChildren()
   alt.querySelector('div').replaceChildren()
   panel.removeAttribute('data-ready')
 }
 async function build(failed=false){
   release(plain||failed)
   const id=serial
   stations=rooms()[scene]
   world.hidden=plain
   bar.hidden=plain
   alt.hidden=!plain
   alt.querySelector('p').hidden=!failed
   alt.querySelector('p').textContent=words.broken
   world.setAttribute('aria-label','bOS '+(scene==='workspace'?'Workspace':'Core'))
   each('[data-scene]',b=>b.setAttribute('aria-pressed',String(b.dataset.scene===scene)))
   const host=plain?alt.querySelector('div'):world
   host.replaceChildren(...stations.map(pin))
   buttons()
   update()
   if(plain)return
   const busy=document.createElement('span')
   busy.textContent=words.loading
   world.append(busy)
   const unavailable=()=>{
     if(id!==serial||!panel.open)return
     const focus=world.contains(document.activeElement)
     plain=true
     build(true)
     if(focus)toggle.focus()
   }
   try{
     const lib=await fetchScene()
     if(id!==serial||!panel.open)return
     view=lib.mount({host:world,scene,shapes:stations.map(s=>s[0]),focus:spot,move:moving,
       pick:i=>choose(i),broken:unavailable,ready:()=>{
         if(id===serial){busy.remove();panel.dataset.ready=scene}
       }})
   }catch{unavailable()}
 }
 function switchTo(next){
   if(next===scene)return
   scene=next;spot=0;build()
 }
 function prepare(){
   words=messages()
   $('#open3d span').textContent=words.open
   label($('#map-close'),t('close'))
   label($('#previous3d'),words.prev)
   label($('#next3d'),words.next)
   $('#map-hint').textContent=words.helping
   each('[data-cam]',b=>label(b,words[b.dataset.cam]))
   buttons()
 }
 open.onclick=()=>{
   scene='workspace';spot=0;plain=false
   prepare()
   open.focus({preventScroll:true})
   panel.showModal()
   build()
 }
 $('#map-close').onclick=()=>panel.close()
 panel.addEventListener('close',()=>{if(!panel.open)release(true)})
 panel.addEventListener('click',e=>{if(e.target===panel)panel.close()})
 each('[data-scene]',b=>b.onclick=()=>switchTo(b.dataset.scene))
 each('[data-cam]',b=>b.onclick=()=>view?.control(b.dataset.cam))
 toggle.onclick=()=>{plain=!plain;build()}
 pause.onclick=()=>{moving=!moving;view?.motion(moving);buttons()}
 motion.addEventListener('change',buttons)
 $('#previous3d').onclick=()=>choose(spot-1,true)
 $('#next3d').onclick=()=>choose(spot+1,true)
 panel.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   if(/^[1-7]$/.test(e.key))choose(+e.key-1,true)
   else if(['[',']'].includes(e.key))choose(spot+(e.key==='['?-1:1),true)
   else if(!plain){
     const cam=({ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'up',Home:'home','+':'in','=':'in','-':'out',f:'focus',F:'focus'})[e.key]
     if(!cam)return
     view?.control(cam)
   }else return
   e.preventDefault()
 })
 action.onclick=()=>{
   const dest=stations[spot][3]
   if(dest==='workspace')return switchTo('workspace')
   panel.close()
   let target
   if(dest==='chat')target=$('#exchange')
   else if(typeof dest==='number'){
     show(dest)
     target=$('[data-product="'+modules[dest]+'"]')
   }else{
     setMode(dest==='server'?2:1)
     target=$('[data-mode][aria-pressed=true]')
   }
   target.focus({preventScroll:true})
   target.scrollIntoView({block:'center'})
 }
 prepare()
 $('#language').addEventListener('change',prepare)
})()

if(document.querySelector('[data-hub]')&&location.hash==='#demo')location.replace(document.querySelector('#workspace-demo').href)
const anchors={'#tools':'products','#process':'tour','#questions':'install'}
if(anchors[location.hash])document.getElementById(anchors[location.hash]).scrollIntoView()
