import {useEffect,useRef,useState,useLayoutEffect} from 'react'
import {Activity,ChevronRight,Plus,ArrowUp,Copy,X,Reply,Trash2,Check,CheckCheck,SquarePen,ThumbsUp,ThumbsDown,Clipboard,ShieldCheck,Clock3,UserRoundPlus,ListChecks,Wallet,CalendarDays,Lock,ArrowDown,SquareArrowOutUpRight,BriefcaseBusiness} from 'lucide-react'
import {Sheet,Send,IconButton,Face,Field,useDesk,sum,formData,clock,day,before,today,Row} from './shared'
import {company} from './client.mjs'
import {ActivitySummary} from './ActivitySummary'
import {activityCommand,invalidRange} from '../lib/activity-command'
import {CheckTrail} from './CheckTrail'
import {isFocusQuery} from '../components/team/space/focus-session.ts'
import {offerDot,stopOffer,useOffer} from '../lib/dot-exchange.ts'
import {transferFor} from '../lib/dot-channel.ts'
import {DotChannel,useDotProbe} from '../components/team/DotChannel.tsx'
export const dotURL='https://chatgpt.com/dots'
export function Welcome(){
 const {s,w,t,show,go,prepare,composer,joy,workLoading,workError,showActivity,canPreview,journal}=useDesk()
 const history=s.suite&&canPreview
 const report=history&&journal.period===60&&!journal.filter?journal.live?.data?.totals:null
 const list=sum(s)
 const guest=s.me.role==='owner'&&s.people.filter(p=>p.active).length===1
 const name=s.me.name.split(/\s+/)[0]
 const text=guest?t('Запроси команду або сплануй свій день.','Invite your team or plan your day.','Пригласи команду или спланируй свой день.','אפשר להזמין את הצוות או לתכנן את היום שלך.'):
   history?t('Переглянь зміни або постав мені завдання.','Catch up or give me a task.','Посмотри изменения или дай мне задание.','אפשר להתעדכן או לתת לי משימה.'):
   list.length?t('Почнімо з найважливішого.','Let’s start with the priority.','Начнём с самого важного.','נתחיל במה שהכי חשוב.'):
   t('У черзі все спокійно. Що хочеш зробити сьогодні?','Your queue is clear. What would you like to do today?','В очереди всё спокойно. Что хочешь сделать сегодня?','התור פנוי. מה תרצו לעשות היום?')
 const plan=()=>prepare(t('Допоможи визначити пріоритети на сьогодні. Запропонуй перший крок і що варто відкласти.','Help me prioritize today. Suggest a first step and what can wait.','Помоги расставить приоритеты на сегодня. Предложи первый шаг и что отложить.','עזרו לתעדף את היום ולבחור צעד ראשון ומה יכול להמתין.'),true)
 return <div className="welcome-dot">
  <button className="hero-bot" aria-label={w('ask')} onClick={()=>composer.current?.focus()}><span className="orbit-lines"/><Face size={112} lit joy={joy}/></button>
  <h2>{w(before())}, <bdi>{name}</bdi></h2>
  <p>{workError?t('Не вдалося оновити план.','The plan could not be refreshed.','Не удалось обновить план.','עדכון התוכנית נכשל.'):workLoading?t('Перевіряю план…','Checking your plan…','Проверяю план…','בודק את התוכנית…'):text}</p>
  {history?<button type="button" className="catch-up" data-bos="catch-up" onClick={()=>showActivity(60,'')}>
    <Activity size={18}/><span>{t('Що змінилося за годину?','What changed in the last hour?','Что изменилось за час?','מה השתנה בשעה האחרונה?')}</span>
    {report&&<b>{report.total}</b>}<ChevronRight size={16}/>
  </button>:list[0]&&<Row item={list[0]} small/>}
  <div className="chips center">
    {guest&&<button className="highlight" onClick={()=>go('team')}><UserRoundPlus/>{w('invite')}</button>}
    <button onClick={plan}><CalendarDays/>{w('brief')}</button>
    <button onClick={()=>show('task')}><ListChecks/>{w('task')}</button>
    {s.me.role!=='owner'&&<button onClick={()=>show('cost')}><Wallet/>{w('newExpense')}</button>}
  </div>
 </div>
}
function Text({body}){
 // Link only explicit HTTPS destinations. Messages and assistant output never
 // become executable HTML, tool input or financial decisions.
 return <span className="prose" dir="auto">{body.split(/(https:\/\/[^\s<>"']{1,1024})/gu).map((part,i)=>{
   if(i%2)try{
     const u=new URL(part)
     if(u.protocol==='https:'&&!u.username&&!u.password)return <a href={u.href} target="_blank" rel="noopener noreferrer nofollow" key={i}>{part}</a>
   }catch{}
   return part
 })}</span>
}
function QueueProgress({q,state,latest}){
 const {w,t,l,show,save,s}=useDesk()
 const report=state.result,match=report?.seq===q.seq
 const note=match?report.notice:null
 const exchange=transferFor(report,q.seq)
 const live=report?.subscriptions>0
 const accepted=note?.status==='delivered'
 const taken=exchange&&['received','saving','saved'].includes(exchange.phase)
 const local=useOffer(s.me.id,q.id)
 const starting=local==='starting',own=local==='selected'
 const issue=!exchange&&['lost','stopped','expired','full'].includes(local)
 const title=exchange?.phase==='saving'||exchange?.phase==='saved'?t('Зберігаю відповідь','Saving reply','Сохраняю ответ','שמירת תשובה'):
   taken?t('Dot отримав запит','Dot received your question','Dot получил запрос','Dot קיבל את הבקשה'):
   exchange?.phase==='reading'?t('Передаю запит Dot','Sending your question to Dot','Передаю запрос Dot','מסירת הבקשה ל־Dot'):
   exchange?.phase==='offered'?t('Чекаю на Dot','Waiting for Dot','Жду Dot','ממתין ל־Dot'):
   starting?t('Підключаю Dot','Connecting to Dot','Подключаю Dot','חיבור ל־Dot'):
   issue?t('Запит у bOS','Saved in bOS','Запрос в bOS','הבקשה נשמרה ב־bOS'):
   accepted?t('Сповіщення прийнято','Notification accepted','Уведомление принято','ההתראה התקבלה'):
   note?.status==='retry'?t('Сигнал не доставлено','Notification failed','Сигнал не доставлен','מסירת האות נכשלה'):
   t('Запит у черзі','Request queued','Запрос в очереди','הבקשה בתור')
 const issueText=local==='expired'?t('Час для відповіді минув. Вибери запит ще раз.','The reply window expired. Select this question again.','Время для ответа истекло. Выбери запрос ещё раз.','חלון התשובה פג. יש לבחור שוב.'):
   local==='stopped'?t('Передачу зупинено у цій вкладці.','Stopped sharing in this tab.','Передача остановлена в этой вкладке.','השיתוף נעצר בלשונית זו.'):
   local==='full'?t('Уже вибрано шість запитів. Дочекайся відповіді на один із них.','Six questions selected. Wait for one reply.','Уже выбрано шесть запросов. Дождись одного ответа.','שש בקשות נבחרו. יש להמתין למענה.'):
   t('Зв’язок із Dot перервався. Перевір стан і повтори передачу.','Dot was disconnected. Check the connection and try sharing again.','Связь с Dot потеряна. Проверь подключение и повтори передачу.','החיבור ל־Dot נותק. יש לבדוק ולנסות שוב.')
 const ask=t('Відповідь на вибраний запит можна отримати в робочому треді Codex або в Dot.','Use your working Codex thread or Dot for this selected question.','Работай с выбранным запросом в текущем треде Codex или в Dot.','אפשר לעבוד עם הבקשה בשרשור Codex הנוכחי או ב־Dot.')
 const help=issue?issueText:exchange?
    ((taken||live?'':ask+' ')+t('Залиши вкладку відкритою до відповіді. Доступ до ','Keep this tab open for the reply. Access ends at ','Оставь вкладку открытой до ответа. Доступ до ','יש להשאיר את הלשונית פתוחה. גישה עד ')+clock(exchange.until,l)):
    starting||state.status==='checking'?t('Перевіряю зв’язок із Dot…','Checking Dot…','Проверяю связь с Dot…','בודק חיבור ל־Dot…'):
    state.status==='offline'?t('Не вдалося перевірити зв’язок із ChatGPT.','The ChatGPT connection could not be verified.','Не удалось проверить связь с ChatGPT.','לא ניתן לאמת חיבור ל־ChatGPT.'):
    report?.assist?t('Для приватної відповіді вибери саме цей запит.','Select this question for a private answer.','Выбери этот запрос для личного ответа.','בחרו בבקשה זו לתשובה פרטית.'):
    accepted?t('ChatGPT отримав сповіщення без тексту. Для відповіді потрібен особистий доступ.','ChatGPT received the notification without text. Replies need your permission.','ChatGPT получил уведомление без текста. Для ответа нужен личный доступ.','ChatGPT קיבל התראה ללא תוכן. דרושה הרשאה אישית למענה.'):
    report?.linked?t('ChatGPT бачить кількість запитів. Відповіді на вибрані запити підключаються окремо.','ChatGPT can check counts. Enable replies for selected questions separately.','ChatGPT видит количество запросов. Ответы на выбранные запросы подключаются отдельно.','ChatGPT יכול לראות מספרים. יש להפעיל בנפרד מענה לבקשות נבחרות.'):
    t('Запит збережено. Підключи особистий ChatGPT, щоб отримати відповідь тут.','Question saved. Connect your ChatGPT account to receive a reply here.','Запрос сохранён. Подключи свой ChatGPT для получения ответа здесь.','הבקשה נשמרה. יש לחבר את חשבון ChatGPT לקבלת תשובה כאן.')
 const detail=latest||!!exchange||starting||issue
 const selected=starting||own||!!exchange
 const connect=latest&&s.suite&&!report?.assist&&state.status==='verified'
 return <div className="waiting" data-signal={note?.status||'queued'} data-exchange={exchange?.phase||local||'private'} data-open={detail}>
   <div className="line"><Face size={32} lit={!!accepted||!!exchange}/><b role={detail?'status':undefined}>{title}</b>
     <time>{clock(exchange?.at||note?.at||q.at,l)}</time>
     <div className="spacer"/>
     <IconButton label={w('cancel')} onClick={()=>save('closeBrief',{id:q.id})}><X size={15}/></IconButton>
   </div>
   {detail&&<>
    <div className="dot-route" aria-label={w('private')}>
     <span data-done="yes"><Check/>bOS</span><i/>
     {note&&<><span data-done={accepted?'yes':'no'}>{accepted?<Check/>:<Clock3/>}ChatGPT</span><i/></>}
     <span data-done={taken?'yes':'no'}>{taken?<Check/>:<Clock3/>}Dot</span><i/>
     <span><Reply/>{t('Відповідь','Reply','Ответ','תשובה')}</span>
    </div>
    <p>{help}</p>
   </>}
   <div className="chips">
     {report?.assist&&!selected&&<button type="button" className="highlight" data-select-request onClick={()=>offerDot(s.me,q)}><Reply/>{t('Дати Dot цей запит','Share this with Dot','Передать этот запрос Dot','שיתוף הבקשה עם Dot')}</button>}
     {connect&&<button className="highlight" type="button" data-channel-setup onClick={()=>window.dispatchEvent(new Event('bos:show-channel'))}><ShieldCheck/>{report.linked?
       t('Підключити відповіді','Enable replies','Подключить ответы','הפעלת מענה'):t('Підключити ChatGPT','Connect ChatGPT','Подключить ChatGPT','חיבור ל־ChatGPT')}</button>}
     {own&&!taken&&<button type="button" className="subtle" data-offer-stop onClick={()=>stopOffer(q.id)}>{t('Зупинити передачу','Stop sharing','Остановить передачу','עצירת השיתוף')}</button>}
     {state.status==='offline'&&<button type="button" className="highlight" onClick={state.refresh}>{w('retry')}</button>}
     {detail&&!taken&&(!live||!selected)&&<a className="subtle" href={dotURL} target="_blank" rel="noopener noreferrer" data-personal-dot>
       <SquareArrowOutUpRight size={16}/>Dot · ChatGPT
     </a>}
     {!selected&&<details className="bos-extra-reply">
       <summary>{t('Інші дії','More actions','Другие действия','פעולות נוספות')}</summary>
       <button type="button" className="subtle" onClick={()=>show('paste',{q})}><Clipboard/>{w('paste')}</button>
     </details>}
   </div>
 </div>
}
function Brief({q,state,latest}){
 const {w,t,l,show,save,copy}=useDesk()
 return <div className="exchange">
  <div className="chat-line own"><div className="balloon"><Text body={q.text}/><footer><time>{q.context&&<BriefcaseBusiness size={14}/>} {clock(q.at,l)}</time></footer></div></div>
  {q.status==='open'?<QueueProgress q={q} state={state} latest={latest}/>:q.status==='answered'?<article className="answer"><Face size={39} lit/><div className="grow">
    <div className="line"><b>{q.via==='manual'?t('Додано вручну','Added manually','Добавлено вручную','נוסף ידנית'):q.via==='mcp'?'Dot · MCP':'Dot · WebMCP'}</b><time>{clock(q.answered,l)}</time></div>
    <Text body={q.answer}/>
    {q.applied?<div className="draft applied"><CheckCheck size={18}/><span><b>{w('doneLabel')} · {clock(q.applied.at,l)}</b><small>{q.proposal.title}</small></span></div>:q.proposal&&<button className="draft" onClick={()=>show(q.proposal.type==='message'?'share':q.proposal.type,{...q.proposal,brief:q.id})}><SquarePen size={18}/><span><b>{w('draft')}</b><small>{q.proposal.title}</small></span></button>}
    <div className="tools"><IconButton label={w('copy')} onClick={()=>copy(q.answer)}><Copy/></IconButton>
     <IconButton label={w('rateGood')} aria-pressed={q.rating===1} onClick={()=>save('rate',{id:q.id,rating:q.rating===1?0:1})}><ThumbsUp/></IconButton>
     <IconButton label={w('rateBad')} aria-pressed={q.rating===-1} onClick={()=>save('rate',{id:q.id,rating:q.rating===-1?0:-1})}><ThumbsDown/></IconButton>
     <IconButton label={w('task')} onClick={()=>show('task',{title:q.answer.slice(0,125)})}><ListChecks/></IconButton>
     <IconButton label={w('forget')} onClick={()=>show('confirm',{action:'forget',data:{id:q.id},label:w('forget'),body:q.text})}><Trash2/></IconButton>
    </div></div>
   </article>:<div className="line minor">{w('cancelled')}<IconButton label={w('forget')} onClick={()=>save('forget',{id:q.id})}><Trash2 size={16}/></IconButton></div>}
 </div>
}

export function EditText({type,o}){
 const {s,w,t,save,close}=useDesk()
 const paste=type==='paste'
 const submit=async e=>{
   const f=formData(e)
   if(await save(paste?'paste':'message',{...f,...(paste?{id:o.q.id}:{brief:o.brief})},w('doneLabel')))close()
 }
 return <Sheet title={paste?w('paste'):w('draft')}><form className="stack" onSubmit={submit}>
  {type==='share'&&<Field label={t('Отримувач','Recipient','Получатель','נמען')}><select name="to" defaultValue={o.to||""}><option value="">{w('general')}</option>{s.people.filter(m=>m.active&&m.id!==s.me.id).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>}
  <textarea data-initial name={paste?'answer':'text'} aria-label={w('message')} required maxLength={paste?5400:3200} defaultValue={o.title||''} rows={6} placeholder={paste?w('pasteHint'):w('thread')}/>
  <Send>{w(type==='share'?'send':'save')}</Send>
 </form></Sheet>
}
export function Conversation(){
 const {s,t,w,l,go,save,show,composer,busy,context,toggleContext,text,setText,loadMore,read,mark,since,visible}=useDesk()
 const [jump,skip]=useState(false)
 const key='dot'
 const rows=s.briefs.filter(q=>q.status!=='forgotten').sort((a,b)=>a.at-b.at||a.seq-b.seq)
 const recent=rows.at(-1)
 const latestOpen=rows.findLast(r=>r.status==='open')
 const {dotChannel:channel,dotCount:count,reading}=useDesk()
 const {summary,showActivity,hideActivity,journal}=useDesk()
 const [peek,inspect]=useState(0)
 const [withDot,forward]=useState(true)
 const ready=!!channel.result?.assist
 const badPeriod=!!s.suite&&invalidRange(text)
 const probe=useDotProbe(text,!!s.suite,context,channel,l)
 const scroll=useRef(null),stick=useRef(true),page=useRef(null)
 const lastRead=read[key]||0
 const latest=rows.reduce((seq,m)=>Math.max(seq,m.status==='answered'?m.answeredSeq||m.seq:0),0)
 useEffect(()=>{
   if(!visible||latest<=lastRead||jump)return
   let id
   const schedule=()=>{
     clearTimeout(id)
     if(!document.hidden)id=setTimeout(()=>{
       if(stick.current&&!document.hidden&&!document.querySelector('dialog[open]'))mark(key,latest)
     },850)
   }
   schedule()
   document.addEventListener('visibilitychange',schedule)
   window.addEventListener('focus',schedule)
   document.addEventListener('close',schedule,true)
   return ()=>{clearTimeout(id);document.removeEventListener('visibilitychange',schedule);window.removeEventListener('focus',schedule);document.removeEventListener('close',schedule,true)}
 },[visible,key,lastRead,latest,jump,mark])
 const more=s.more.brief
 function toEnd(){const node=scroll.current;if(node){node.scrollTop=node.scrollHeight;stick.current=true;skip(false)}}
 useLayoutEffect(()=>{stick.current=true;toEnd()},[key])
 useLayoutEffect(()=>{
   if(page.current){const n=scroll.current;n.scrollTop=n.scrollHeight-page.current;page.current=null;return}
   if(stick.current)toEnd()
   else skip(true)
 },[recent?.id,recent?.status,rows.length,key,reading.run?.start,reading.stage,summary,summary&&journal.scene?.totals.minutes])
 useLayoutEffect(()=>{
   const el=composer.current
   if(el){el.style.height='auto';el.style.height=Math.min(126,el.scrollHeight)+'px'}
 },[text,key])
 const submit=async()=>{
   const clean=text.trim()
   if(!clean||busy||badPeriod)return
   const period=s.suite&&activityCommand(clean)
   if(period){stick.current=true;showActivity(period,'');setText('');return}
   if(s.suite&&isFocusQuery(clean,company)){
     if(summary)hideActivity()
     stick.current=true
     reading.start();setText('');return
   }
   if(probe.check){if(summary)hideActivity();inspect(p=>p+1);setText('');return}
   if(clean.startsWith('/')){
     if(clean==='/'){show('commands');return}
     if(clean==='/today'){show('daily');setText('');return}
     const [,cmd,rest]=/^\/(\S*)\s*(.*)$/s.exec(clean)
     if(cmd==='task'||cmd==='cost'){show(cmd,{title:rest.slice(0,145)});setText('');return}
     if(!rest&&['dot','team','chat','tasks','space','finance'].includes(cmd)){setText('');go(cmd==='finance'?'costs':cmd,true,true);return}
   }
   stick.current=true
   const ok=await save('ask',{text:clean,context},undefined,ready&&withDot)
   if(ok){
     if(summary)hideActivity()
     setText(prev=>prev===text?'':prev)
     toggleContext(false)
     if(!matchMedia('(pointer:coarse)').matches)composer.current?.focus()
     requestAnimationFrame(toEnd)
   }
 }
 const previous=async()=>{
   page.current=scroll.current.scrollHeight-scroll.current.scrollTop
   if(!await loadMore('brief'))page.current=null
 }
 return <div className="talk personal">
  <section className="messages" ref={scroll} aria-label="Dot" tabIndex={0} onScroll={e=>{
     const node=e.currentTarget
     stick.current=node.scrollTop+node.clientHeight>node.scrollHeight-65
     if(stick.current)skip(false)
   }}>
   <div className="thread">
    {since>0&&!rows.length&&s.events.some(e=>e.seq>since&&e.actor!==s.me.id)&&<button className="subtle earlier" onClick={()=>show('daily')}><CalendarDays size={16}/>{t('Що змінилося','What’s new','Что изменилось','מה השתנה')}</button>}
    {more&&<button className="subtle earlier" onClick={previous}>{w('previous')}</button>}
    {!rows.length&&!summary&&!reading.run&&<Welcome/>}
    {rows.map((r,i)=><div key={r.id} className="thread-line">
      {(!i||day(r.at,l,true)!==day(rows[i-1].at,l,true))&&<div className="date-divider">{day(r.at,l,true)}</div>}
      <Brief q={r} state={channel} latest={latestOpen===r}/>
    </div>)}
    <CheckTrail/>
    <ActivitySummary/>
   </div>
  </section>
  <div className="write-zone">
   {jump&&<IconButton className="back-latest" label={w('now')} onClick={toEnd}><ArrowDown/></IconButton>}
   {text==='/'&&<div className="commands chips">{[...(s.suite?['activity']:[]),'task','cost','today','chat','space','dot'].map(cmd=><button key={cmd} onClick={()=>{setText('');if(cmd==='activity'){stick.current=true;showActivity()}else if(cmd==='today')show('daily');else if(['task','cost'].includes(cmd))show(cmd);else go(cmd,true,true)}}>/{cmd} · {w(cmd==='cost'?'newExpense':cmd==='activity'?'timeline':cmd)}</button>)}</div>}
   {badPeriod&&<div className="commands chips" role="status" aria-label={w('timeline')}>
     {['15m','1h','8h','24h'].map(t=><button key={t} onClick={()=>{setText('/activity '+t);composer.current?.focus()}}>/activity {t}</button>)}
   </div>}
   {probe.hint}
   <div className="compose">
     <textarea dir="auto" ref={composer} rows={1} value={text} maxLength={3600} aria-label={w('ask')} placeholder={w('ask')} onChange={e=>setText(e.target.value)}
       onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&(e.metaKey||e.ctrlKey||!matchMedia('(pointer:coarse)').matches)){e.preventDefault();void submit()}}}/>
     <div className="tools">
      <IconButton label={w('new')} onClick={()=>show('commands')}><Plus size={21}/></IconButton>
      <button className="context" aria-pressed={context} onClick={()=>context?toggleContext(false):show('context')} title={w('context')} aria-label={w('context')}><BriefcaseBusiness size={16}/><span>{t('Контекст','Context','Контекст','הקשר')}</span>{context&&<Check size={14}/>}</button>
      {ready&&<button type="button" className="context assist-switch" aria-pressed={withDot} onClick={()=>forward(v=>!v)}
        title={t('Дозволити Dot прочитати цей запит і відповісти приватно','Let Dot read this question and reply privately','Разрешить Dot прочесть запрос и ответить лично','לאפשר ל־Dot לקרוא ולענות בפרטי')}>
        <Reply size={15}/>Dot{withDot&&<Check size={14}/>}</button>}
      <div className="spacer"/>{s.suite?<DotChannel state={channel} locale={l} counter={count} peek={peek}/>:<div className="mode-name"><Lock size={13}/><span>Dot</span></div>}
      <IconButton className="send" label={probe.check?probe.label:w('send')} disabled={busy||!text.trim()||badPeriod} onClick={submit}><ArrowUp size={21}/></IconButton>
     </div>
   </div>
   <div className="helper-line">{(rows.length>0||!matchMedia('(min-width:1120px)').matches)&&<button onClick={()=>show('daily')}><CalendarDays size={14}/>{w('session')}</button>}<button onClick={()=>show('help')}><ShieldCheck size={14}/>{t('Як працює Dot','How Dot works','Как работает Dot','איך Dot עובד')}</button></div>
  </div>
 </div>
}
