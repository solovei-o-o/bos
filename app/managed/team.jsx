import {useEffect,useState} from 'react'
import {roles,handlesTraffic} from '../../engine/managed/seats.mjs'
import {Activity,ClipboardCheck,Settings,Plus,Link2,RotateCw,ShieldCheck,Search,X,Wallet,ListChecks,CalendarDays,ShieldAlert,LogOut,CircleHelp,Boxes,ExternalLink,Check} from 'lucide-react'
import {useDesk,IconButton,Sheet,Send,Field,Toggle,Timeline,person,logos,external,fmt,Avatar,Face,today,day,Row,sum} from './shared'
import {api,company} from './client.mjs'
import {dotURL} from './conversation'
import {edition,levelFor} from '../lib/astra'
import {useWorkPulse} from '../lib/work-pulse'
import {InstallWorkspace} from './InstallWorkspace'
import {Pilot} from '../components/team/pilot'
function MemberHistory({m,source}){
 const {t,l,showActivity}=useDesk()
 const actor=m.role==='owner'?'@owner':m.id
 const point=source?.positions.get(actor)
 const clock=point?new Date(point.at).toLocaleTimeString(l,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):''
 const place=point?.standards?t('Стандарти','Standards','Стандарты','נהלים'):point&&{
   finance:t('Фінанси','Finance','Финансы','כספים'),plan:t('План','Plan','План','תכנון'),
   traffic:t('Трафік','Traffic','Трафик','תנועה'),sales:'CRM',dot:'Dot',workspace:'bOS'
 }[point.place]
 const label=t('Дії у 3D','3D activity','Действия в 3D','פעילות בתלת ממד')
 const title=[m.name,label,place,clock].filter(Boolean).join(' · ')
 return <button type="button" className="person-log" onClick={()=>showActivity(60,actor)}
  data-recent={!!point} title={title} aria-label={title}>
   <Activity size={15}/><span>{place||label}</span>
   {point&&<time dir="ltr" dateTime={new Date(point.at).toISOString()} className="voice-when">{clock}</time>}
 </button>
}
export function Team(){
 const {s,w,t,l,show,changeRoom,visible,apiRead,copy,notice,notifyError,loadMore}=useDesk()
 const [verified,set]=useState(null),[copying,wait]=useState('')
 const owner=s.me.role==='owner',others=roles
 const {data:activity}=useWorkPulse(!!(s.suite&&visible&&owner),s.me.id,owner)
 const copyInvite=async role=>{
   wait(role)
   try{
     const {link}=await api('link',{role})
     if(!await copy(link,w('copiedLink')))show('link',{link,role})
   }catch(e){notifyError(e)}finally{wait('')}
 }
 const check=async()=>{
   try{set(await api('integrity'))}catch(e){notifyError(e)}
 }
 return <div className="scroller"><div className="pane team">
   <header className="section-head"><div><h2>{company}</h2><p>{w('members')} · {s.people.filter(p=>p.active).length}</p></div><span className="mini-label"><ShieldCheck size={16}/>ChatGPT</span></header>
   <div className="collection">
    {s.people.filter(m=>m.active).map(m=><div className="member-row" key={m.id}><Avatar m={m} size={44}/><span className="grow"><b>{m.name}</b><small>{w(m.role)} · {day(m.since,l,true)}</small></span>
     {s.suite&&owner&&<MemberHistory m={m} source={activity}/>}
     {m.id!==s.me.id?<div className="chips">
      <button onClick={()=>changeRoom(m.id)}>{w('write')}</button>
      {owner&&<IconButton label={w('task')} onClick={()=>show('task',{assignee:m.id})}><ListChecks size={18}/></IconButton>}
      {owner&&<IconButton label={w('revoke')} onClick={()=>show('confirm',{label:w('revoke'),body:m.name+' · '+w(m.role),action:'revoke',data:{id:m.id}})}><ShieldAlert size={18}/></IconButton>}
     </div>:<IconButton label={w('profile')} onClick={()=>show('settings')}><Settings size={20}/></IconButton>}
    </div>)}
   </div>
   {s.suite&&<InstallWorkspace/>}
   {owner&&others.some(role=>!s.people.some(m=>m.role===role&&m.active))&&<>
    <h3>{w('invite')}</h3>
    <p>{t('У Sites → Поділитися додай email акаунта ChatGPT з правом перегляду. Якщо під час входу запрошення закрилося, відкрий посилання ще раз. Для повного відкликання прибери доступ і в Sites.',
     'In Sites → Share, add the ChatGPT email as a viewer. Reopen the invitation if sign-in interrupted it. Remove the viewer in Sites too when revoking access.',
     'В Sites → Поделиться добавь email ChatGPT с правом просмотра. Если вход прервал приглашение, открой ссылку повторно. Для полного отзыва удали доступ и в Sites.',
     'ב־Sites ← שיתוף יש להוסיף את כתובת ChatGPT כצופה. אם הכניסה קטעה את ההזמנה יש לפתוח אותה שוב. בעת ביטול יש להסיר גם את הגישה ל־Sites.')}</p>
    <p>{t('Одне посилання для однієї людини на 7 днів. Надішли його особисто. Доступ отримає перший профіль ChatGPT, який прийме запрошення.',
      'One link per person, valid for 7 days. Share it privately. The first ChatGPT profile to accept gets the seat.',
      'Одна ссылка для одного человека на 7 дней. Отправь лично. Доступ получит первый профиль ChatGPT, который примет приглашение.',
      'קישור נפרד לכל אדם, בתוקף לשבעה ימים. יש לשלוח באופן פרטי. פרופיל ChatGPT הראשון שיאשר יקבל את הגישה.')}</p>
    <div className="collection invites">{others.map(role=>{
      if(s.people.some(m=>m.active&&m.role===role))return null
      const until=s.invites[role],ok=until>Date.now()
      return <div key={role} className="member-row"><span className="tile violet">{role==='assistant'?<ClipboardCheck/>:role==='buyer'?<Boxes/>:<Wallet/>}</span><span className="grow"><b>{w(role)}</b>
        <small>{ok?w('expires')+' '+fmt(until,l):w('expired')}</small></span>
        <div className="chips">
         {ok&&<button className="highlight" disabled={!!copying} aria-label={w('inviteLink')+' · '+w(role)} onClick={()=>copyInvite(role)}><Link2/>{copying===role?'…':w('inviteLink')}</button>}
         <button title={w('newInvite')} aria-label={w('newInvite')+' · '+w(role)} onClick={()=>show('confirm',{label:w('newInvite'),action:'issue',data:{role,previous:until},body:w(role)+(ok?' · '+t('Попереднє посилання перестане діяти.','The previous link will stop working.','Предыдущая ссылка перестанет действовать.','הקישור הקודם יפסיק לפעול.'):'')})}><RotateCw/>{!ok&&w('newInvite')}</button>
         {ok&&<IconButton label={w('cancelInvite')+' · '+w(role)} onClick={()=>show('confirm',{label:w('cancelInvite'),body:w(role),action:'cancelInvite',data:{role,previous:until}})}><X/></IconButton>}
        </div></div>
    })}</div>
   </>}
   {s.hasArchive&&<button data-bos="archive" className="subtle" onClick={()=>show('archive')}>{t('Архів перших повідомлень','Early message archive','Архив первых сообщений','ארכיון הודעות ראשונות')}</button>}
   <div className="line wrap"><h3>{t('Журнал доступу й дій','Access and action log','Журнал доступа и действий','יומן גישה ופעולות')}</h3>{owner&&<button className="subtle" onClick={check}><ShieldCheck size={16}/>{t('Перевірити журнал','Verify log','Проверить журнал','אימות היומן')}</button>}</div>
   {verified&&<p role="status" className="minor"><Check size={16}/>{t('Підтверджено цілісність записів','Verified records','Подтверждена целостность записей','רשומות שאומתו')} · {verified.from}–{verified.to}</p>}
   <p className="minor">{t('Журнал показує дії в bOS і натискання ярликів. Вміст сайтів і приватні розмови сюди не потрапляють.',
    'The log shows workspace actions and shortcut clicks. It excludes external page content and private conversations.',
    'Журнал показывает действия в bOS и нажатия ярлыков. Содержимое сайтов и личная переписка исключены.',
    'היומן מציג פעולות במרחב ולחיצות על קיצורים. הוא אינו כולל תוכן חיצוני או שיחות פרטיות.')}</p>
   <Timeline events={s.events}/>
   {s.more.event&&<button className="subtle" onClick={()=>loadMore('event')}>{w('load')}</button>}
 </div></div>
}
export function Preferences(){
 const {s,w,t,l,save,close,testSound,workError,workLoading,full}=useDesk()
 const [prefs,set]=useState({name:s.me.name,language:l,start:'dot',compact:false,contrast:false,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,quiet:false,sound:false,vibrate:false,color:'violet',skin:'lynx',...s.prefs})
 const [changed,mark]=useState(false)
 const setValue=(k,v)=>{mark(true);set(a=>({...a,[k]:v}))}
 const lev=levelFor(s.xp)
 const apply=async e=>{e.preventDefault();if(await save('settings',{prefs}))close()}
 return <Sheet title={w('profile')} detail={w(s.me.role)+' · bOS '+edition}>
  <form className="stack" onSubmit={apply}>
   <div className="profile-face"><span className="face"><Pilot pilot={s.look??prefs} badge={s.look?.badge} level={lev.level} alive joy={prefs.motion}/></span>
    {!workLoading&&!workError&&<div className="grow"><b>{w('level')} {lev.level} · {lev.xp} XP</b><progress value={lev.xp} max={lev.goal}/>
     <small>{w('done')} · {s.wins}</small></div>}
   </div>
   <button type="button" className="btn" data-office="profile" disabled={changed} onClick={()=>full('profile')}>
    <ListChecks size={17}/>{t('Вигляд і гілки розвитку','Appearance and skills','Облик и навыки','מראה ומיומנויות')}
   </button>
   {changed&&<small>{t('Збережи зміни перед переходом.','Save changes before continuing.','Сохрани изменения перед переходом.','שמור שינויים לפני המעבר.')}</small>}
   <Field label={t('Ім’я в команді','Team name','Имя в команде','שם בצוות')}><input name="name" required maxLength={42} value={prefs.name} onChange={e=>setValue('name',e.target.value)}/></Field>
   <div className="fields"><Field label={w('language')}><select value={prefs.language} onChange={e=>setValue('language',e.target.value)}><option value="uk">Українська</option><option value="en">English</option><option value="ru">Русский</option><option value="he">עברית</option></select></Field>
    <Field label={w('first')}><select value={prefs.start} onChange={e=>setValue('start',e.target.value)}>{['dot','chat','tasks','costs','space'].map(k=><option key={k} value={k}>{w(k)}</option>)}</select></Field></div>
    <div>{['compact','contrast','motion','quiet','sound',...('vibrate' in navigator?['vibrate']:[])].map(k=><Toggle key={k} label={w(k)} checked={prefs[k]} disabled={prefs.quiet&&['sound','vibrate'].includes(k)}
     onChange={v=>{setValue(k,v);if(k==='sound'&&v)testSound();if(k==='vibrate'&&v)navigator.vibrate?.(14)}}/>)}</div>
   <div className="line wrap"><a className="subtle" href="/signout-with-chatgpt?return_to=%2F" target="_top"><LogOut size={17}/>{w('logout')}</a><Send>{w('save')}</Send></div>
  </form>
 </Sheet>
}
export function QuickMenu({mode}){
 const {s,w,t,l,go,show,launch,close,prepare,showActivity}=useDesk()
 const [q,set]=useState('')
 const menu=[
   ...[['suite','bOS Core',Boxes,()=>go('suite')],['day',t('Мій день','My day','Мой день','היום שלי'),CalendarDays,()=>go('day')]],
   ...(s.suite?[['activity',s.me.role==='owner'?t('Дії команди','Team activity','Действия команды','פעילות הצוות'):t('Мої дії','My activity','Мои действия','הפעילות שלי'),Activity,()=>showActivity()]]:[]),
   ['today',t('Що змінилося','What’s new','Что изменилось','מה השתנה'),CalendarDays,()=>show('daily')],
   ['task',w('task'),ListChecks,()=>show('task')],['cost',w('newExpense'),Wallet,()=>show('cost')],
   ['message',w('message'),Plus,()=>show('share')],
   ...['dot','chat','tasks','costs','space','team','settings'].map(k=>[k,w(k),logos[k],()=>go(k)]),
   ...Object.entries(handlesTraffic(s.me.role)?external:{}).map(([k,v])=>[k,v,logos[k],()=>launch(k)]),
   ['help',t('Як працює Dot','How Dot works','Как работает Dot','איך Dot עובד'),CircleHelp,()=>show('help')]
 ]
 const filtered=menu.filter(([id,n])=>(id+' '+n).toLocaleLowerCase().includes(q.toLocaleLowerCase().replace(/^\//,'')))
 const matches=q?[...s.tasks,...s.costs,...s.briefs].filter(x=>[x.title,x.notes,x.body,x.text,x.answer,x.campaign].join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase())).slice(0,14):[]
 const execute=x=>{close();x?.()}
 const [idx,index]=useState(0)
 return <Sheet title={w(mode==='more'?'more':mode==='commands'?'new':'search')} cls="palette"><div className="stack">
  <label className="quick-find"><Search size={18}/><input data-initial={mode==='more'?undefined:''} value={q} type="search" aria-label={w('search')} placeholder={w('search')} onChange={e=>{set(e.target.value);index(0)}} onKeyDown={e=>{
    if(e.key==='Enter'&&filtered[idx]){e.preventDefault();execute(filtered[idx][3])}
    if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const n=(idx+(e.key==='ArrowDown'?1:-1)+filtered.length)%Math.max(1,filtered.length);index(n);document.getElementById('cmd'+n)?.scrollIntoView({block:'nearest'})}
   }}/></label>
  <div className="options">{filtered.map(([id,name,Icon,fn],i)=><button id={'cmd'+i} className={idx===i?'selected':''} key={id} onClick={()=>execute(fn)}><Icon/><span className="grow">{name}</span>{['today','task','cost','chat','space'].includes(id)&&<kbd dir="ltr">/{id}</kbd>}</button>)}
  {matches.map(x=><button key={x.id} onClick={()=>x.title?show(x.currency?'bill':'job',{id:x.id}):show('found',{x})}>
   <Search/><span className="grow cut">{x.title||x.body||x.text}</span></button>)}
   {!filtered.length&&!matches.length&&<p>{w('noResults')}</p>}
  </div>
 </div></Sheet>
}
export function Utility({type,o}){
 const {s,w,t,l,save,close,show,copy,toggleContext,since,go,prepare}=useDesk()
 if(type==='archive')return <Archive/>
 if(type==='daily'){
   const queue=sum(s),recent=s.events.filter(e=>e.seq>since&&e.actor!==s.me.id)
   const intro=s.me.role==='buyer'?t('Звір мої дедлайни та витрати на рекламу. Що перевірити в AIO першим?','Review my deadlines and spend. What should I check in AIO first?','Проверь мои сроки и расходы на рекламу. Что посмотреть в AIO сначала?','בדקו את המועדים והוצאות הפרסום שלי. מה לבדוק קודם ב־AIO?'):
      s.me.role==='assistant'?t('Які доручення потребують рішення власника? Покажи строки й наступний крок.','List handoffs awaiting the owner’s decision, with due dates and next steps.','Какие поручения требуют решения владельца? Покажи сроки и следующий шаг.','אילו משימות מחכות להחלטת הבעלים? מה המועד והצעד הבא?'):
      s.me.role==='finance'?t('Які запити ще потрібно перевірити? Розділи погоджені й оплачені за валютою.','Which expenses still need review? Separate approvals from payments by currency.','Какие запросы стоит проверить? Раздели согласованные и оплаченные по валютам.','אילו בקשות צריך לבדוק? הפרידו בין אישורים לתשלומים לפי מטבע.'):
      t('Які рішення зараз залежать від мене? Дай три пріоритети й наступний крок для кожного.','What decisions are waiting for me? Give three priorities and a next step for each.','Какие решения сейчас зависят от меня? Дай три приоритета и следующий шаг для каждого.','אילו החלטות מחכות לי? הציעו שלוש עדיפויות וצעד הבא לכל אחת.')
   return <Sheet title={w('session')} detail={day(Date.now(),l,true)+' · '+w(s.me.role)}>
    <div className="stack daily">
     <div className="line"><Face size={57} lit joy={!queue.length}/><h3>{w('needs')} · {queue.length}</h3></div>
     {queue.slice(0,5).map(x=><Row key={x.id} item={x}/>)}
     <div className="chips"><button className="highlight" onClick={()=>{close();prepare(intro,true)}}><CalendarDays/>{w('brief')} · Dot</button>
      <button onClick={()=>go('tasks')}>{w('tasks')}</button><button onClick={()=>go('costs')}>{w('costs')}</button></div>
     <h4>{since?t('Від останнього візиту','Since your last visit','С прошлого визита','מאז הביקור האחרון'):w('activity')}</h4>
     {recent.length?<Timeline events={recent.slice(0,6)}/>:<p>{t('Нових дій команди поки немає.','No new team activity.','Новых действий команды пока нет.','אין פעילות חדשה בצוות.')}</p>}
     <button className="subtle" onClick={()=>go('space')}><Boxes size={18}/>{w('space')}</button>
    </div>
   </Sheet>
 }
 if(type==='confirm')return <Sheet title={o.label}><div className="stack"><p className="prose" dir="auto">{o.body}</p>
  <div className="line"><button className="subtle" type="button" onClick={close}>{w('cancel')}</button><Send variant={['issue'].includes(o.action)?'cta':'warn'} onClick={async()=>{if(await save(o.action,o.data,w('doneLabel')))close()}}>{o.label}</Send></div></div></Sheet>
 if(type==='link')return <Sheet title={w(o.role)}><div className="stack"><textarea data-initial readOnly dir="ltr" aria-label={w('inviteLink')} value={o.link} onFocus={e=>e.target.select()}/><button className="subtle" onClick={close}>{w('doneLabel')}</button></div></Sheet>
 if(type==='found')return <Sheet title={o.x?.body?w('chat'):'Dot'} detail={fmt(o.x.at,l)}><div className="stack"><p dir="auto" className="prose">{o.x.body||o.x.text}</p><p dir="auto" className="prose">{o.x.answer}</p></div></Sheet>
 if(type==='context')return <Sheet title={w('context')}><div className="stack">
   <p>{t('Додати до цього запиту назви, строки й стани твоїх відкритих завдань і запитів на витрати, суми та валюти? Приватні повідомлення й квитанції залишаються в bOS.',
    'Include titles, due dates, statuses, amounts and currencies from your active work? Personal messages and receipts stay in bOS.',
    'Добавить к запросу названия, сроки, статусы, суммы и валюты твоих активных задач и расходов? Личная переписка и квитанции остаются в bOS.',
    'לצרף כותרות, מועדים, מצבים, סכומים ומטבעות מפעילותך? הודעות אישיות וקבלות נשארות במרחב.')}</p>
   <button className="cta" onClick={()=>{toggleContext(true);close()}}>{w('context')}</button>
 </div></Sheet>
 return <Sheet title="Dot · ChatGPT"><div className="stack help">
   <Face size={77} lit/>
   <p>{t('Напиши запит унизу. За бажанням додай робочий контекст. Запит зберігається в особистій гілці.','Write a question and optionally include work context. It stays in your private thread.','Напиши запрос и при желании добавь рабочий контекст. Он останется в личной ветке.','יש לכתוב בקשה ואפשר להוסיף הקשר. הבקשה תשמר בשיחה הפרטית.')}</p>
   <p>{t(
     'Команда /test перевіряє твій плагін. Команда /focus звіряє завдання, витрати та чергу на сервері без звернення до ШІ. Введи /activity для журналу за годину або /activity 8h для робочого дня.',
     'Use /test to check the plugin. Use /focus to check tasks, expenses and the queue on the server without an AI request. Type /activity for the last hour or /activity 8h for a workday.',
     'Команда /test проверяет плагин. Команда /focus сверяет задачи, расходы и очередь на сервере без запроса к ИИ. Введи /activity для журнала за час или /activity 8h за рабочий день.',
     'הפקודה /test בודקת את התוסף. הפקודה /focus בודקת משימות, הוצאות ותור בשרת ללא פנייה למודל. הפקודה /activity מציגה פעילות בשעה האחרונה ו־/activity 8h בשמונה שעות.')}</p>
   <p>{t(
     'Після дозволу на приватні відповіді ввімкни Dot для вибраного запиту та залиш цю вкладку відкритою. ChatGPT отримає тільки його текст. Завдання й повідомлення колегам підтверджуєш ти.',
     'After authorizing private replies, select Dot for a question and keep this tab open. ChatGPT receives only that text. You confirm tasks and messages to teammates.',
     'После разрешения личных ответов выбери Dot для запроса и оставь вкладку открытой. ChatGPT получит только текст запроса. Задачи и сообщения коллегам подтверждаешь ты.',
     'לאחר אישור לתשובות פרטיות בחרו Dot לבקשה והשאירו לשונית זו פתוחה. ChatGPT מקבל רק את הטקסט שנבחר. משימות והודעות לצוות מחייבות אישור שלכם.')}</p>
   <p className="scope"><ShieldCheck size={16}/>{t('Можливості Dot залежать від твого плану ChatGPT.','Dot availability depends on your ChatGPT plan.','Доступ к Dot зависит от твоего плана ChatGPT.','זמינות Dot תלויה בתוכנית ChatGPT שלך.')}</p>
   <div className="details"><div><span>{w('search')}</span><kbd>⌘ / Ctrl K</kbd></div><div><span>Dot</span><kbd>⌘ / Ctrl J</kbd></div><div><span>{w('actions')}</span><kbd>/</kbd></div></div>
   <a className="cta" href={dotURL} rel="noreferrer noopener" target="_blank">{w('openDot')}<ExternalLink size={17}/></a>
 </div></Sheet>
}

// A prior gateway stored short messages here. They retain their original
// audience and timestamps. All new conversations live in the team messenger.
function Archive(){
 const {t,w,l,s,go}=useDesk()
 const [page,view]=useState(),[busy,wait]=useState(false),[error,fail]=useState(false)
 async function load(signal){
   wait(true);fail(false)
   try{
     const before=page?.list.at(-1)?.seq??s.seq+1
     const part=await api('history',{kind:'archive',before},signal)
     if(!signal?.aborted)view({list:[...(page?.list??[]),...part.list],more:part.more})
   }catch{if(!signal?.aborted)fail(true)}finally{if(!signal?.aborted)wait(false)}
 }
 useEffect(()=>{const c=new AbortController();void load(c.signal);return ()=>c.abort()},[])
 return <Sheet title={t('Архів повідомлень','Message archive','Архив сообщений','ארכיון הודעות')}>
   <div className="stack" aria-busy={busy}>
    <button className="subtle" onClick={()=>go('chat')}>{w('chat')} ↗</button>
    {page?.list.map(m=><article key={m.id}>
      <b dir="auto">{person(s,m.author)?.name||w('team')}</b>
      <small> · {m.room==='team'?w('general'):w('private')} · {fmt(m.at,l)}</small>
      <p dir="auto" className="prose">{m.removed?'—':m.body}</p>
    </article>)}
    {error&&<p role="alert">{w('trying')}</p>}
    {(page?.more||error)&&<button className="subtle" disabled={busy} onClick={()=>load()}>{w('previous')}</button>}
   </div>
 </Sheet>
}
