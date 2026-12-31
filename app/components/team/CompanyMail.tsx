'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Archive,ArchiveRestore,ArrowLeft,Check,ChevronLeft,ChevronRight,Download,Inbox,Mail,MailOpen,MailPlus,Paperclip,Plus,RefreshCw,Reply,Send,Settings2,X} from 'lucide-react'
import {api,jsonBody} from '../api'
import {useI18n} from '../i18n'
import {words,timelineStamp} from '../../lib/journey'
import './company-mail.css'

type Box={id:string;email:string;member:string;root:boolean;active:boolean}
type Item={id:string;box:string;state:'received'|'pending'|'accepted'|'blocked'|'review';unread:boolean;sent:boolean;archived:boolean;at:number;
  from:string;to:string;reply:string;name:string;subject:string;excerpt:string;files:{name:string;size:number}[]}
type Message=Item&{text:string}
type Board={domain:string;admin:boolean;canSend:boolean;boxes:Box[];unread:number;roster:{name:string;key:string;role:string}[];rows:Item[];more:boolean}
type Draft={address:string;to:string;subject:string;text:string;nonce:string;replyTo?:string}
type Folder='inbox'|'sent'|'archive'
const blank=(address:string):Draft=>({address,to:'',text:'',subject:'',nonce:crypto.randomUUID()})
const request=<T,>(input:unknown)=>api<T>('/api/bos/mail',{method:'POST',...jsonBody(input)})
const size=(n:number)=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'
const failure=(err:unknown)=>(err as {code?:string})?.code

export default function CompanyMail({manage,compose}:{manage:boolean;compose:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const [book,setBook]=useState<Board>(),[page,move]=useState(0),[folder,change]=useState<Folder>('inbox')
  const [address,filter]=useState(''),[tick,refresh]=useState(0),[busy,wait]=useState(false),[loading,start]=useState(true)
  const [note,inform]=useState(''),[error,fail]=useState(''),[aliases,settings]=useState(manage)
  const [open,read]=useState<Message>(),[draft,write]=useState<Draft>(),[review,verify]=useState(false)
  const [user,choose]=useState('owner'),[alias,edit]=useState('')
  const shortcut=useRef(compose),inFlight=useRef(false)
  const [query,search]=useState('')
  const date=timelineStamp(locale)
  const title=(m:Item)=>m.subject||w('Без теми','Без темы','No subject','ללא נושא')
  const labels={inbox:w('Вхідні','Входящие','Inbox','נכנס'),sent:w('Надіслані','Отправленные','Sent','נשלח'),archive:w('Архів','Архив','Archive','ארכיון')}
  const statuses={received:'',accepted:w('Прийнято сервісом','Принято сервисом','Accepted by service','התקבל בשירות'),
    pending:w('Перевіряється','Проверяется','Pending','ממתין'),blocked:w('Відхилено','Отклонено','Rejected','נדחה'),
    review:w('Потребує звірки','Требует сверки','Needs review','דורש בדיקה')}
  const reload=w('Оновити','Обновить','Refresh','רענון'),back=w('Назад','Назад','Back','חזרה')
  const writeLabel=w('Написати','Написать','Compose','כתיבה'),boxLabel=w('Адреси','Адреса','Addresses','כתובות')
  const empty=w('Немає листів','Нет писем','No messages','אין הודעות')
  const problem=w('Не вдалося завантажити пошту. Оновіть сторінку.','Не удалось загрузить почту. Обновите страницу.','Mail unavailable. Refresh to try again.','הדואר אינו זמין. יש לרענן.')
  const uncertain=w('Перевірте «Надіслані» перед повтором. Сервіс міг прийняти лист.','Проверьте «Отправленные» перед повтором. Письмо могло быть принято.','Check Sent before retrying. The provider may have accepted the email.','לפני ניסיון חוזר בדקו את דואר נשלח. ייתכן שההודעה התקבלה.')
  const refreshList=()=>refresh(n=>n+1)
  useEffect(()=>{
    let stop=false
    start(true)
    request<Board>({action:'list',address,page,folder}).then(b=>{
      if(stop)return
      setBook(b)
      if(!b.admin)settings(false)
      if(shortcut.current&&b.canSend){
        shortcut.current=false
        const src=b.boxes.find(x=>x.active)
        if(src)write(blank(src.id))
      }
    }).catch(()=>{if(!stop){setBook(undefined);read(undefined);fail(problem)}}).finally(()=>{if(!stop)start(false)})
    return ()=>{stop=true}
  },[address,page,folder,tick,problem])
  useEffect(()=>{
    if(aliases||draft||open)return
    const sync=()=>{if(!document.hidden&&!inFlight.current)refreshList()}
    const timer=setInterval(sync,60000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
  },[aliases,draft,open])
  useEffect(()=>{
    if(!draft||!draft.text&&!draft.subject&&!draft.to)return
    const ask=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',ask)
    return ()=>window.removeEventListener('beforeunload',ask)
  },[draft])
  const action=async(run:()=>Promise<void>,sending=false)=>{
    if(inFlight.current)return
    wait(true);inFlight.current=true;inform('');fail('')
    try{await run()}catch(e){
      if(failure(e)==='existing_address')fail(w('Адреса вже є у списку','Адрес уже есть в списке','Address already exists','הכתובת קיימת'))
      else if(failure(e)==='mail_limit')fail(w('Досягнуто ліміту. Зачекайте хвилину.','Достигнут лимит. Подождите минуту.','Rate limit reached. Wait a minute.','הגעתם למגבלה. המתינו דקה.'))
      else if(sending&&failure(e)!=='invalid_mail')fail(uncertain)
      else fail(w('Перевірте дані або оновіть список.','Проверьте данные или обновите список.','Check the details or refresh the list.','בדקו את הפרטים או רעננו את הרשימה.'))
    }finally{wait(false);inFlight.current=false}
  }
  const go=(f:Folder,keep=false)=>{
    if(busy)return
    read(undefined);settings(false);change(f);move(0);search('');refreshList()
    if(!keep){inform('');fail('')}
  }
  const readOne=(id:string)=>void action(async()=>{
    const letter=await request<Message>({action:'open',id})
    read(letter);refreshList()
  })
  const mark=(m:Message,flag:'archived'|'unread')=>void action(async()=>{
    await request({action:'mark',flag,value:!m[flag],id:m.id})
    read(undefined);refreshList()
  })
  const add=(e:FormEvent)=>{
    e.preventDefault()
    void action(async()=>{
      await request({action:'create',local:alias,member:user})
      edit('');choose('owner');inform(w('Адреса активна','Адрес активен','Address enabled','הכתובת פעילה'));refreshList()
    })
  }
  const toggle=(b:Box)=>void action(async()=>{
    await request({action:'toggle',id:b.id,enable:!b.active});refreshList()
  })
  const send=()=>void action(async()=>{
    if(!draft||!review)return
    const r=await request<{state:Item['state']}>({action:'send',...draft,confirm:true})
    if(r.state==='accepted')inform(statuses.accepted)
    else fail(r.state==='blocked'?statuses.blocked:uncertain)
    verify(false);write(undefined);read(undefined);filter('');search('');change('sent');move(0);refreshList()
  },true)
  const download=(id:string,index:number)=>void action(async()=>{
    const r=await request<{name:string;base64:string;size:number}>({action:'file',id,index})
    const link=document.createElement('a'),raw=atob(r.base64)
    const url=URL.createObjectURL(new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:'application/octet-stream'}))
    link.href=url;link.download=r.name;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),20000)
  })
  const active=book?.boxes.filter(b=>b.active)||[],selected=active.find(b=>b.id===address)||active[0]
  const fresh=(m?:Message)=>{
    if(!selected)return
    verify(false);settings(false);inform('');fail('')
    write(m?{...blank(m.box),to:m.reply,subject:(/^re:/i.test(m.subject)?m.subject:'Re: '+title(m)).slice(0,210),replyTo:m.id}:blank(selected.id))
  }
  const visible=(book?.rows||[]).filter(m=>[m.subject,m.to,m.name,m.from,m.excerpt].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="bm-office" data-private="true" aria-label="bOS Mail" aria-busy={busy||loading}>
    {!draft&&<header className="bm-tools">
      <span className="bm-brand"><Mail size={18}/><bdi>{book?.domain||'bOS Mail'}</bdi></span>
      <button className="ym-btn" type="button" aria-label={reload} title={reload} disabled={loading||busy} onClick={()=>{inform('');fail('');refreshList()}}><RefreshCw size={17}/></button>
      {book?.admin&&<button type="button" className="ym-btn" disabled={busy} aria-pressed={aliases} onClick={()=>{read(undefined);settings(!aliases);fail('');inform('')}}><Settings2 size={16}/> {boxLabel}</button>}
      {book?.canSend&&selected&&<button type="button" className="ym-btn ym-primary" disabled={busy} onClick={()=>fresh()}><MailPlus size={17}/> {writeLabel}</button>}
    </header>}
    {error&&<p role="alert" className="bm-warn">{error}</p>}
    {note&&<p role="status" className="bm-saved"><Check size={16}/> {note}</p>}
    {!book&&loading&&<p role="status">{w('Завантажую пошту…','Загружаю почту…','Loading mail…','טוענים דואר…')}</p>}
    {book&&draft&&<form className="bm-section bm-write" onSubmit={e=>{e.preventDefault();if(!review)verify(true)}}>
      <div className="bm-tools">
        <h2>{review?w('Перевірте лист','Проверьте письмо','Review message','בדיקת הודעה'):draft.replyTo?w('Відповідь','Ответ','Reply','תשובה'):writeLabel}</h2>
        <button className="ym-btn" type="button" disabled={busy} onClick={()=>{
          if(review){verify(false);return}
          if((draft.text||draft.subject)&&!confirm(w('Закрити без збереження?','Закрыть без сохранения?','Discard this draft?','לוותר על הטיוטה?')))return
          write(undefined);fail('')
        }}>{review?<ArrowLeft size={17}/>:<X size={17}/>} {review?back:w('Закрити','Закрыть','Close','סגירה')}</button>
      </div>
      <label>{w('Від кого','От кого','From','מאת')}
        <select dir="ltr" disabled={review||!!draft.replyTo||busy} value={draft.address} onChange={e=>write({...draft,address:e.target.value})}>
          {active.map(a=><option value={a.id} key={a.id}>{a.email}</option>)}</select></label>
      <label>{w('Кому','Кому','To','אל')}
        <input dir="ltr" required autoComplete="off" type="email" maxLength={254} readOnly={review||!!draft.replyTo||busy}
          value={draft.to} onChange={e=>write({...draft,to:e.target.value})}/></label>
      <label>{w('Тема','Тема','Subject','נושא')}
        <input required dir="auto" autoComplete="off" maxLength={210} readOnly={review||busy} value={draft.subject} onChange={e=>write({...draft,subject:e.target.value})}/></label>
      <label>{w('Текст листа','Текст письма','Message','הודעה')}
        <textarea required dir="auto" maxLength={24000} rows={8} readOnly={review||busy} value={draft.text} onChange={e=>write({...draft,text:e.target.value})}/></label>
      <div className="bm-tools">
        {review?<button type="button" key="confirm" className="ym-btn ym-primary" disabled={busy} onClick={send}><Send size={16}/> {w('Надіслати','Отправить','Send','שליחה')}</button>:
          <button type="submit" key="review" className="ym-btn ym-primary" disabled={busy||!draft.text.trim()||!draft.subject.trim()||!draft.to}><Check size={17}/> {w('Перевірити','Проверить','Review','בדיקה')}</button>}
      </div>
    </form>}
    {book&&!draft&&aliases&&book.admin&&<div className="bm-section">
      <div className="bm-tools"><h2>{boxLabel}</h2><button className="ym-btn" onClick={()=>go('inbox')} type="button"><ArrowLeft size={16}/> {labels.inbox}</button></div>
      <p>{w('Кожну адресу бачать власник і призначений учасник. Листи залишаються у просторі.',
        'Адрес видят владелец и назначенный участник. Письма остаются в пространстве.',
        'The owner and the assigned member can read each address. Mail stays in the workspace.',
        'הבעלים והמשתמש המשויך יכולים לקרוא כל תיבה. הדואר נשאר בסביבת העבודה.')}</p>
      <form className="bm-alias" onSubmit={add}>
        <label>{w('Нова адреса','Новый адрес','New address','כתובת חדשה')}
          <span dir="ltr"><input required type="text" autoComplete="off" autoCapitalize="none" maxLength={64} pattern="[a-z0-9]+(?:(?:[._]|-)[a-z0-9]+)*" value={alias}
            onChange={e=>edit(e.target.value.toLowerCase())}/><bdi>@{book.domain}</bdi></span></label>
        <label>{w('Доступ','Доступ','Access','גישה')}
          <select value={user} onChange={e=>choose(e.target.value)}><option value="owner">{w('Лише власник','Только владелец','Owner only','הבעלים בלבד')}</option>
            {book.roster.map(p=><option key={p.key} value={p.key}>{p.name} · {p.role}</option>)}</select></label>
        <button type="submit" className="ym-btn ym-primary" disabled={!alias||busy}><Plus size={17}/> {w('Додати адресу','Добавить адрес','Add address','הוספת כתובת')}</button>
      </form>
      {book.boxes.map(b=><div key={b.id} className="bm-account"><div>
        <bdi dir="ltr">{b.email}</bdi>
        <small>{b.member==='owner'?w('Власник','Владелец','Owner','בעלים'):book.roster.find(p=>p.key===b.member)?.name||w('Учасник неактивний','Участник неактивен','Inactive member','משתמש לא פעיל')}</small>
      </div><span className="bm-pill" data-on={b.active}>{b.active?w('Активна','Активен','Active','פעילה'):w('Вимкнено','Отключен','Disabled','מושבתת')}</span>
        {!b.root&&<button type="button" className="ym-btn" disabled={busy} onClick={()=>toggle(b)}>{b.active?w('Вимкнути','Отключить','Disable','השבתה'):w('Увімкнути','Включить','Enable','הפעלה')}</button>}
      </div>)}
    </div>}
    {book&&!draft&&!aliases&&(book.boxes.length===0?
      <div className="bm-empty"><MailOpen/><p>{w('Власник ще не призначив вам адресу.','Владелец ещё не назначил вам адрес.','The owner has not assigned you an address yet.','טרם הוקצתה לך כתובת דוא״ל.')}</p></div>:
      <div className="bm-panel" data-reading={!!open}>
        <aside>
          <nav aria-label="bOS Mail">
            {(['inbox','sent','archive'] as const).map(f=><button type="button" key={f} onClick={()=>go(f)} disabled={busy} aria-pressed={folder===f}>
              {f==='inbox'?<Inbox size={16}/>:f==='sent'?<Send size={15}/>:<Archive size={16}/>} {labels[f]}
              {f==='inbox'&&!!book.unread&&<span className="bm-pill" data-on="true">{book.unread}</span>}</button>)}
          </nav>
          {book.boxes.length>1&&<select dir="ltr" aria-label={boxLabel} value={address} disabled={busy} onChange={e=>{filter(e.target.value);go(folder)}}>
            <option value="">{w('Усі адреси','Все адреса','All addresses','כל הכתובות')}</option>
            {book.boxes.map(b=><option value={b.id} key={b.id}>{b.email}</option>)}</select>}
          <input type="search" autoComplete="off" value={query} placeholder={w('Пошук на сторінці','Поиск на странице','Search this page','חיפוש בעמוד')} onChange={e=>search(e.target.value)}/>
          <div className="bm-scroll">
            {!visible.length&&<p className="bm-empty">{loading?'…':empty}</p>}
            {visible.map(r=><button key={r.id} type="button" className="bm-letter" aria-pressed={open?.id===r.id} disabled={busy} data-unread={r.unread} onClick={()=>readOne(r.id)}>
              <div><bdi dir="auto">{r.sent?r.to:(r.name||r.from||'—')}</bdi><time>{new Date(r.at).toLocaleDateString(locale,{day:'2-digit',month:'short'})}</time></div>
              <strong dir="auto">{!!r.files.length&&<Paperclip size={14}/>} {title(r)}</strong>
              <small dir="auto">{r.sent&&statuses[r.state]+' · '}{r.excerpt}</small>
            </button>)}
          </div>
          {(book.more||page>0)&&<div className="bm-tools">
            <button type="button" className="ym-btn" disabled={busy||!page} onClick={()=>{read(undefined);move(page-1)}} aria-label={back}><ChevronLeft size={17}/></button>
            <span>{page+1}</span>
            <button type="button" className="ym-btn" disabled={busy||!book.more} onClick={()=>{read(undefined);move(page+1)}} aria-label={w('Далі','Далее','Next','הבא')}><ChevronRight size={17}/></button></div>}
        </aside>
        <article>
          {open?<><div className="bm-tools">
            <button type="button" className="ym-btn" disabled={busy} onClick={()=>read(undefined)} aria-label={back} title={back}><ArrowLeft size={17}/></button>
            {book.canSend&&!open.sent&&open.reply&&active.some(x=>x.id===open.box)&&
              <button className="ym-btn ym-primary" type="button" disabled={busy} onClick={()=>fresh(open)}><Reply size={17}/> {w('Відповісти','Ответить','Reply','תשובה')}</button>}
            {!open.sent&&<button type="button" className="ym-btn" disabled={busy} onClick={()=>mark(open,'unread')}>
              <Mail size={16}/> {w('Як непрочитаний','Как непрочитанное','Mark unread','סימון כלא נקרא')}</button>}
            <button type="button" className="ym-btn" disabled={busy} onClick={()=>mark(open,'archived')}>
              {open.archived?<><ArchiveRestore size={16}/> {w('Відновити','Вернуть','Restore','שחזור')}</>:<><Archive size={16}/> {labels.archive}</>}</button>
          </div>
          <div className="bm-head">
            <h2 dir="auto">{title(open)}</h2>
            <time>{date(open.at)}</time>
            {open.sent&&<span className="bm-pill" data-on={open.state==='accepted'}>{statuses[open.state]}</span>}
            {open.name&&<strong dir="auto">{open.name}</strong>}
            <p dir="ltr"><bdi>{open.from}</bdi> → <bdi>{open.to}</bdi></p>
            {!open.sent&&open.reply&&open.reply!==open.from&&<p>Reply-To <bdi>{open.reply}</bdi></p>}
          </div>
          <pre className="bm-message" dir="auto">{open.text}</pre>
          {!!open.files.length&&<div className="bm-tools bm-files">{open.files.map((file,index)=>
            <button type="button" className="ym-btn" key={index} disabled={busy} onClick={()=>download(open.id,index)}>
              <Download size={16}/><bdi>{file.name}</bdi> <small>{size(file.size)}</small></button>)}</div>}
          </>:<div className="bm-empty"><MailOpen size={29}/>
            <strong>{address||book.boxes.length===1?<bdi>{book.boxes.find(b=>b.id===address)?.email||selected?.email}</bdi>:labels[folder]}</strong>
            <p>{visible.length?w('Оберіть лист, щоб прочитати','Выберите письмо для чтения','Select a message to read','בחרו הודעה לקריאה'):empty}</p>
          </div>}
        </article>
      </div>)}
  </section>
}
