import {useCallback,useEffect,useMemo,useState} from 'react'
import {ArrowRight,Globe2,Check,ChevronRight,Clock3,Eye,LifeBuoy,ListChecks,MousePointer2,Paperclip,Send,ShieldCheck,X} from 'lucide-react'
import {errorMessage,Loading,Notice,usePolling,useTerms} from './common'
import {careCaption,careTopics,type CareProps,type CareScreen,type CareState,type Item,type RequestKind} from './care-model'
import {Pages,UploadView} from './Documents'
import {Accounts,Bonds,Payment,BookPicker,Watch} from './Practice'
import Lab from './Lab'
import type {Topic} from './types'
import './care.css'

export default function Care(p:CareProps){
  const {send,d,run,show,route}=p
  const {title,w,locale}=useTerms()
  const [before,page]=useState<string>(),[notify,toast]=useState('')
  const guest=d.self.side==='client'
  const history=before&&route==='activity'?before:undefined
  const tail=d.events.at(-1)?.seq
  const read=useCallback((abort:AbortSignal)=>send<CareScreen>('care',{op:'view',before:history},abort),[send,history])
  const {data:screen,error,refresh}=usePolling(read,4000)
  useEffect(()=>{refresh()},[tail,refresh])
  useEffect(()=>{if(route!=='activity')page(undefined);toast('')},[route])
  const f=useMemo(()=>new Intl.NumberFormat(locale,{currency:'USD',style:'currency',maximumFractionDigits:2}),[locale])
  if(error)return <Notice message={errorMessage(w,error)} retry={refresh}/>
  if(!screen)return <Loading/>
  const active=screen.accounts.find(b=>b.id===p.book)??screen.accounts[0]
  const state:CareState={...p,screen,guest,usd:n=>f.format(n/100),active,go:v=>{page(undefined);show(v)},
    perform:async(op,args={})=>{
      toast('')
      const ok=await run('care',{op,...args})
      refresh()
      if(ok&&['guide','verify','exercise'].includes(op))toast(w('Надіслано в кабінет клієнта.','Отправлено в кабинет клиента.','Sent to the client portal.','נשלח לחשבון הלקוח.'))
      return !!ok
    }}
  const queue=route==='payments'?screen.pending.filter(r=>['deposit','withdraw'].includes(r.kind)):
    route==='lab'?screen.pending.filter(r=>r.kind==='exercise'):route==='care'?screen.pending:[]
  const list=route==='activity'?screen.requests:queue
  return <section className="bc-care bs-block" data-bs="support" data-section={route}>
    <nav className="bs-tabs" aria-label={title.care}>
      {(['care',...careTopics] as const).filter(k=>k==='care'||k==='activity'||guest&&screen.ready).map(k=>
        <button type="button" key={k} aria-current={k===route?'page':undefined} className="bs-text" data-bs={'go-'+k} data-guide={k}
          onClick={()=>state.go(k)}>{title[k]}</button>)}
    </nav>
    {route==='care'&&<div className="bs-between">
      <div className="bs-row"><LifeBuoy size={19}/><strong>{guest?d.case.manager||d.brand.company:d.case.name}</strong></div>
      {d.browse&&(!guest||d.browse.window)&&<button type="button" data-bs="browse-tab" onClick={()=>show('browser')}><Globe2 size={15}/>Custom URL</button>}
      <button type="button" className="bs-text" onClick={()=>show('messages')}>{title.messages}<ChevronRight size={16}/></button>
    </div>}
    {!guest&&route==='care'&&<Composer {...state}/>}
    {notify&&<small role="status" className="bs-row bs-good"><Check size={14}/>{notify}</small>}
    {screen.ready&&route!=='activity'&&route!=='lab'&&<>
      {guest&&(!screen.enrolled||route==='accounts'||route==='care')&&<Accounts {...state}/>}
      {guest&&route==='payments'&&screen.enrolled&&<Payment {...state}/>}
      {guest&&route==='bonds'&&screen.enrolled&&<><BookPicker {...state}/><Bonds {...state}/></>}
      {!guest&&screen.shared&&active&&<Watch {...state}/>}
    </>}
    {guest&&route==='lab'&&screen.ready&&<Lab {...state}/>}
    {(list.length>0||route==='care'||route==='activity')&&<div className="bs-compact">
      <span className="bs-eyebrow"><ListChecks size={15}/>{route==='activity'?title.activity:w('Відкриті запити','Открытые запросы','Open requests','בקשות פתוחות')} · {list.length}</span>
      {list.map(r=><Request {...state} key={r.id+'-'+r.revision} item={r}/>)}
      {!list.length&&<p className="bc-empty">{w('Нові запити з’являться тут.','Новые запросы появятся здесь.','New requests will appear here.','בקשות חדשות יופיעו כאן.')}</p>}
    </div>}
    {route==='activity'?<div className="bs-between">
      {history&&<button type="button" data-bs="history-first" onClick={()=>page(undefined)}>{w('Спочатку','К началу','Newest','החדשות ביותר')}</button>}
      {screen.more&&<button type="button" data-bs="history-older" onClick={()=>page(list.at(-1)!.id)}>{w('Раніші','Ранее','Older','קודמות')}</button>}
    </div>:!!screen.requests.length&&<button className="bs-line-item" type="button" onClick={()=>state.go('activity')}>
      <Clock3 size={16}/><span>{title.activity} · {careCaption(w,screen.requests[0].kind,screen.requests[0].state)}</span><ChevronRight size={14}/></button>}
  </section>
}
function Composer(p:CareState){
  const {title,c,w}=useTerms(),[kind,pick]=useState<RequestKind>('guide')
  const {screen,loading,perform}=p
  const [name,rename]=useState(''),[description,edit]=useState(''),[target,set]=useState<Topic>('documents')
  const [label,call]=useState(''),[ttl,limit]=useState(3600),[symbol,choose]=useState('AAPL')
  const routes:Topic[]=['documents','messages','decisions','home',...(screen.ready?['terminal','watchlist','alerts','portfolio','orders','ledger','accounts','bonds','payments','lab','activity'] as const:[])]
  return <form className="bs-block bs-inset" onSubmit={async e=>{
    e.preventDefault()
    if(await perform(kind,{title:name.trim(),text:description.trim(),...(kind==='guide'?{ttl,button:label.trim()||title[target],target}:kind==='exercise'?{ttl,symbol}: {})})){
      rename('');edit('');call('')
    }
  }}>
    <div className="bs-tabs">{(['guide','verify','exercise'] as const).filter(k=>screen.ready||k!=='exercise').map(k=>
      <button key={k} type="button" className="bs-text" data-bs={'compose-'+k} aria-pressed={kind===k} onClick={()=>pick(k)}>
        {k==='guide'?<MousePointer2 size={15}/>:k==='verify'?<ShieldCheck size={15}/>:<ListChecks size={15}/>}{careCaption(w,k)}
      </button>)}</div>
    <label>{c.title}<input required value={name} maxLength={80} data-bs="care-title" onChange={e=>rename(e.target.value)}/></label>
    <label>{kind==='verify'?w('Яку сторінку треба додати','Какую страницу нужно добавить','Page to supply','איזה עמוד לצרף'):w('Що потрібно зробити','Что нужно сделать','What to do','מה לעשות')}
      <textarea value={description} data-bs="care-text" maxLength={760} required rows={2} onChange={e=>edit(e.target.value)}/></label>
    {kind==='guide'&&<div className="bs-pair"><label>{w('Розділ','Раздел','Destination','יעד')}
      <select data-bs="care-target" value={target} onChange={e=>set(e.target.value as Topic)}>{routes.map(k=><option value={k} key={k}>{title[k]}</option>)}</select></label>
      <label>{w('Текст кнопки','Текст кнопки','Button label','כיתוב הכפתור')}<input placeholder={title[target]} data-bs="care-button" maxLength={46} value={label} onChange={e=>call(e.target.value)}/></label></div>}
    {kind==='exercise'&&<label>{w('Інструмент · тренажер','Инструмент · тренажёр','Practice instrument','נכס לתרגול')}
      <select data-bs="care-instrument" dir="ltr" value={symbol} onChange={e=>choose(e.target.value)}>{['AAPL','MSFT','NVDA','TSLA','EURUSD','BTCUSD'].map(s=><option key={s}>{s}</option>)}</select></label>}
    <div className="bs-between">
      {kind!=='verify'&&<select data-bs="care-ttl" aria-label={w('Термін дії','Срок действия','Expires in','תוקף')} value={ttl} onChange={e=>limit(Number(e.target.value))}>
        <option value="900">15 min</option><option value="3600">1 h</option><option value="14400">4 h</option><option value="86400">24 h</option></select>}
      <button type="submit" className="bs-primary" data-bs="care-send" disabled={loading||!name.trim()||!description.trim()}><Send size={14}/>{c.send}</button>
    </div>
    <small>{w('Клієнт сам обирає дію. Не просіть паролі, коди чи реквізити.','Действие выбирает клиент. Не запрашивайте пароли, коды и реквизиты.','The client chooses the action. Never request passwords, codes or payment details.','הלקוח בוחר את הפעולה. אין לבקש סיסמאות, קודים או פרטי תשלום.')}</small>
  </form>
}
function Request({item,...p}:CareState&{item:Item}){
  const {title,c,date,w}=useTerms()
  const {guest,perform,screen,loading,d,show,usd,select}=p
  const {id,revision,body,answer,kind,state,expires}=item
  const active=state==='open'||state==='started',sent=state==='sent'
  const payment=kind==='withdraw'||kind==='deposit'
  const [note,edit]=useState(''),[file,set]=useState(''),[inspect,view]=useState(false),[seen,mark]=useState(false)
  const [adding,add]=useState(false)
  const files=d.files.filter(f=>f.side==='client')
  const page=files.find(f=>f.id===answer.file?.id&&f.hash===answer.file?.hash)
  const respond=(choice:string)=>perform('respond',{choice,id,revision,...(choice==='submit'?{file}:{})})
  const review=(choice:string)=>perform('review',{id,revision,choice,note:note.trim(),...(payment?{paper:true,confirm:true}:{})})
  const ready=!loading&&(!sent||kind==='exercise'||!!page&&seen)
  return <article className="bs-inset bs-block bc-entry" data-request={kind} data-state={state}>
    <div className="bs-between"><b className={!active&&!sent?'bs-accent':''}>{careCaption(w,kind,state)}</b>
      <small>{date(item.updated)}</small></div>
    {body.title&&<bdi>{body.title}</bdi>}
    {body.text&&<p className="bs-pre" dir="auto">{body.text}</p>}
    {body.symbol&&<strong dir="ltr">{body.symbol} · DEMO</strong>}
    {payment&&<strong dir="ltr">Main · {usd(body.cents!)} · {body.channel==='crypto'?'Crypto':'Bank'} · DEMO</strong>}
    {answer.exercise&&<div className="bs-compact" data-bs="exercise-reply">
      <bdi>{answer.exercise.terms.rule} · {answer.exercise.terms.period} · {usd(answer.exercise.scores.net)} · DEMO</bdi>
      <small>{w('Просадка','Просадка','Drawdown','ירידה')} {answer.exercise.scores.worst/100}% · {w('Комісії','Комиссии','Fees','עמלות')} {usd(answer.exercise.scores.fees)}</small>
      {answer.exercise.comment&&<p className="bs-pre" dir="auto">{answer.exercise.comment}</p>}
    </div>}
    {answer.receipt&&<small dir="ltr">DEMO · #{answer.receipt.slice(0,8)}</small>}
    {answer.note&&<p className="bs-pre" dir="auto">{answer.note}</p>}
    {expires&&active&&<small><Clock3 size={12}/> {date(expires)} · {body.target&&title[body.target]}</small>}
    {page&&<>
      <button type="button" data-bs="care-file" onClick={()=>view(!inspect)}><Eye size={15}/><bdi>{page.title}</bdi></button>
      {inspect&&<Pages file={page} send={p.send} seen={()=>mark(true)}/>}
    </>}
    {active&&adding&&guest&&kind==='verify'&&<UploadView run={p.run} loading={p.loading} close={key=>{if(key)set(key);add(false)}}/>}
    {active&&!adding&&guest&&!payment&&<div className="bs-row">
      {kind==='verify'?<>
        <button data-bs="care-upload" type="button" onClick={()=>add(true)}><Paperclip size={14}/>{title.documents}</button>
        {!!files.length&&<>
          <label>{w('Файл для перевірки','Файл для проверки','File to check','קובץ לבדיקה')}
            <select data-bs="submission" value={file} onChange={e=>set(e.target.value)}><option value="">—</option>{files.map(v=><option key={v.id} value={v.id}>{v.title} · {v.hash.slice(0,6)}</option>)}</select></label>
          <button type="button" className="bs-primary" data-bs="care-submit" disabled={loading||!file} onClick={()=>void respond('submit')}>{c.send}</button>
        </>}
      </>:body.target&&<button className="bs-primary" type="button" data-bs="care-open" disabled={loading} onClick={async()=>{
        if(state==='started'||await respond('open')){
          if(body.symbol)select(body.symbol)
          show(body.target!)
        }
      }}>{body.button||title[body.target]}<ArrowRight className="bs-flip" size={14}/></button>}
      <button className="bs-text" type="button" data-bs="care-dismiss" disabled={loading} onClick={()=>void respond('dismiss')}>{c.decline}</button>
    </div>}
    {active&&payment===guest&&<div className="bs-row">
      <button type="button" data-bs="care-cancel" disabled={loading} onClick={()=>void perform('cancel',{id,revision})}><X size={14}/>{c.cancel}</button>
    </div>}
    {!guest&&(sent||active&&payment&&screen.canCheck)&&<div className="bs-compact">
      {sent&&kind==='verify'&&!seen&&<small>{w('Переглянь усі сторінки перед рішенням.','Просмотрите все страницы перед решением.','View every page before deciding.','יש לעיין בכל העמודים לפני החלטה.')}</small>}
      <label>{w('Відповідь клієнту','Ответ клиенту','Reply to client','תשובה ללקוח')}
        <input data-bs="care-note" maxLength={460} value={note} onChange={e=>edit(e.target.value)}/></label>
      <div className="bs-row">
        <button type="button" className="bs-primary" data-bs="care-approve" disabled={!ready||payment&&!screen.ready} onClick={()=>void review('approve')}>
          <Check size={14}/>{c.accept}{payment?' · DEMO':''}</button>
        <button type="button" data-bs="care-decline" disabled={!ready||!note.trim()} onClick={()=>void review('decline')}>{c.decline}</button>
      </div>
    </div>}
  </article>
}
