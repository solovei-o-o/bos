import {useEffect,useId,useState} from 'react'
import {ArrowRight,ArrowUpRight,Check,ChevronDown,ChevronRight,Clock3,Database,History,Inbox,Network,Send,ShieldCheck,Square,Trash2} from 'lucide-react'
import {inactive,maxQuestion,type Assignment,type Facts,type Point,type Timeline,type Step,type Agent} from '../../../lib/agents/catalog'
import {Btn,ModuleIcon,Panel,Failure,Status,useHub,Wait,useResource,type Editor} from './shared'
import {Ask} from './Diagram'
import {Answer} from './Answer'
import {Sources,sourceText} from './Sources'
import {byDispatch,TeamReceipt} from './Dispatch'
import {SampleControl,Trend} from './Trend'
import {reason} from './labels'
function Empty({inbox=false}:{inbox?:boolean}){
  const {t,l,go}=useHub()
  return <section className="ep-empty">
    {inbox?<Inbox size={24}/>:<History size={24}/>}
    <strong>{inbox?t('Доручень поки немає','Поручений пока нет','No assignments yet','אין משימות'):
      t('Запусків поки немає','Запусков пока нет','No runs yet','עדיין אין הרצות')}</strong>
    <Btn onClick={()=>go('map')}><Network size={15}/>{l.map}</Btn>
  </section>
}
export function Activity(){
  const {t,l,data,nodes,open,stamp}=useHub()
  return <div className="ep-stack">
    <div className="ep-between">
      <h3>{t('Мої запуски','Мои запуски','My runs','ההרצות שלי')} · 24 {t('год','ч','h','שעות')}</h3>
      <Btn quiet onClick={()=>open({form:'forget'})}><Trash2 size={15}/>{l.forget}</Btn>
    </div>
    {!data.jobs.length?<Empty/>:<div className="ah-list">
      {data.jobs.map(row=><button type="button" className="ah-card" key={row.id} onClick={()=>open({form:'run',id:row.id})}>
        <ModuleIcon area={nodes.get(row.agent)?.module??'core'}/>
        <span className="ah-name"><strong>{nodes.get(row.agent)?.name??l.unavailable}</strong>
          <small>{stamp(row.started)} · {row.id.slice(0,8)}</small></span>
        <span>{row.active} / {row.total}</span>
        <Status value={row.state}/><ChevronRight size={16} className="ep-direction"/>
      </button>)}
    </div>}
    <small>{t('Останні 25 запусків у межах поточного доступу. Запити та відповіді видаляються через 24 години.',
      'Последние 25 запусков. Запросы и ответы удаляются через 24 часа.',
      'Latest 25 runs within your current permissions. Questions and replies expire after 24 hours.',
      '25 ההרצות האחרונות לפי הרשאות נוכחיות. התוכן נמחק אחרי 24 שעות.')}</small>
  </div>
}
export function Assignments(){
  const {t,l,data,nodes,person,open,stamp}=useHub()
  return <div className="ep-stack">
    <div className="ep-between"><h3>{l.requests}</h3>
      <small>{t('Видаляються через 7 днів після оновлення','Удаляются через 7 дней после обновления',
        'Expire 7 days after the latest update','נמחקות 7 ימים אחרי העדכון האחרון')}</small>
    </div>
    {!data.requests.length?<Empty inbox/>:<div className="ah-list">
      {byDispatch(data.requests).map(items=>{
        const r=items[0]
        if(r.dispatch)return <TeamReceipt key={r.dispatch} items={items}/>
        return <button type="button" key={r.id} className="ah-card" data-delivery={r.state}
        onClick={()=>open({form:'request',id:r.id})}>
        <ModuleIcon area={nodes.get(r.agent)?.module??'core'} person/>
        <span className="ah-name">
          <strong dir="auto">{r.text}</strong>
          <small>{r.mine?l.kinds.core:person(r.member)} → {nodes.get(r.agent)?.name??l.unavailable} · {stamp(r.updated)}</small>
        </span>
        <Status value={r.state}/><ChevronRight size={16} className="ep-direction"/>
      </button>})}
    </div>}
    <p>{t('Особисті відповіді залишаються в автора. До власника потрапляє тільки звіт, який людина вирішить надіслати.',
      'Владелец получает только отправленный человеком отчёт.','Only the report a teammate chooses to send reaches the owner.',
      'הבעלים מקבלים רק דוח שנשלח במפורש.')}</p>
  </div>
}
function Numbers({items}:{items:Point[]}){
  const {l}=useHub()
  return <div className="ah-numbers">{items.map(p=>{
    const change=p.before===undefined?null:p.value-p.before
    return <div key={p.key}><small>{l.metrics[p.key]}</small>
      <span><b>{p.value}</b>{change!==null&&<bdi title={String(p.before)}>{change>0?'+':''}{change}</bdi>}</span></div>
  })}</div>
}
function Metrics({facts:f}:{facts:Facts}){
  const {l,t,stamp}=useHub()
  return <div className="ep-stack compact">
    {f.area==='ledger'&&<small>{l.names.ledger} · {f.at.slice(0,7)} UTC</small>}
    <Numbers items={f.items}/>
    {f.prior&&<small>{t('Зміна з','Изменение с','Change since','שינוי מאז')} {stamp(f.prior)}</small>}
  </div>
}
function Memory({a:initial}:{a:Agent}){
  const {l,t,open,close,stamp,nodes}=useHub()
  const a=nodes.get(initial.id)??initial
  const {payload,error}=useResource<{history:{at:string;items:Point[]}[]}>('?view=memory&id='+a.id,Date.parse(a.last)||0)
  return <Panel t={t} title={l.memory+' · '+a.name} close={close} wide>
    <section className="ep-stack">
      <p>{t('Лише ваші показники в поточних межах доступу. Тексти запитів і відповідей до пам’яті не додаються.',
        'Здесь только ваши показатели. Без текстов переписки.',
        'Your counts under your current permissions. Requests and replies are excluded from memory.',
        'המדדים שלך בלבד. הטקסטים אינם נשמרים כזיכרון.')}</p>
      <SampleControl a={a}/>
      <Failure/>
      {payload&&<Trend history={payload.history}/>}
      <div className="ep-between"><small><Clock3 size={14}/> {a.days?a.days+' '+l.days:l.empty}</small>
        <Btn quiet onClick={()=>open({form:'forget',node:a})}><Trash2 size={15}/>{l.forget}</Btn></div>
      {error?<div className="ep-notice">{error}</div>:!payload?<Wait/>:!payload.history.length?
        <div className="ep-empty"><Database size={20}/>{t('Спостережень поки немає','Пока нет наблюдений','No observations yet','עדיין אין תצפיות')}</div>:
        payload.history.map((r,i)=><div className="ep-stack compact ah-point" key={r.at+i}>
          <small>{stamp(r.at)}</small><Numbers items={r.items}/></div>)}
    </section>
  </Panel>
}
function ProcessStep({s,promoted=false,marker}:{s:Step;promoted?:boolean;marker?:string}){
  const {l,t}=useHub()
  const head=<span className="ep-between">
    <span className="ep-row"><ModuleIcon area={s.module}/>
      <span className="ah-name"><strong dir="auto">{s.name}</strong><small>{l.names[s.module]} · {s.model}</small></span>
    </span>
    <span className="ep-row"><Status value={s.phase}/>{marker&&<ChevronDown size={16}/>}</span>
  </span>
  const content=<>
    {s.facts&&s.facts.area!==s.module&&<h3>{l.names[s.facts.area]}</h3>}
    {s.facts&&<Metrics facts={s.facts}/>}
    {!promoted&&s.message&&<Answer step={s}/>}
    {s.costNano!==undefined&&<small>OpenRouter · {t('Кредити','Кредиты','Credits','קרדיטים')} · <bdi dir="ltr">{(s.costNano/1e9).toLocaleString('en-US',{maximumFractionDigits:9})}</bdi></small>}
    {s.input!==null&&s.output!==null&&<small>{s.input+s.output} {l.tokens} · {s.input} ↑ {s.output} ↓</small>}
  </>
  if(!marker)return <section className="ah-step" data-agent-phase={s.phase}>{head}{content}</section>
  return <details className="ah-step" data-agent-phase={s.phase} id={marker}>
    <summary>{head}</summary>
    <div className="ep-stack compact">{content}</div>
  </details>
}
function Job({id}:{id:string}){
  const {t,l,busy,close}=useHub()
  return <Panel t={t} title={l.result+' · '+id.slice(0,8)} close={close} busy={busy} wide>
    <JobResult id={id}/>
  </Panel>
}
export function JobResult({id,task}:{id:string;task?:(title:string)=>void}){
  const {t,l,data,busy,open,change,stamp}=useHub()
  const [epoch,bump]=useState(0)
  const prefix=useId()+'-receipt-'
  const {payload:r,error}=useResource<Timeline>('?view=run&id='+id,epoch)
  const active=r&&!inactive(r.state)
  const answer=r?.state==='ready'&&r.steps.at(-1)?.message?r.steps.at(-1):undefined
  const assignment=data.requests.find(d=>d.id===r?.flow&&d.mine)
  useEffect(()=>{
    if(!active)return
    const handle=setTimeout(()=>{if(!document.hidden)bump(x=>x+1)},640)
    const update=()=>{if(!document.hidden)bump(x=>x+1)}
    document.addEventListener('visibilitychange',update)
    return ()=>{clearTimeout(handle);document.removeEventListener('visibilitychange',update)}
  },[active,r])
  return <>
    {error?<div className="ep-notice" role="alert">{error}</div>:!r?<Wait/>:<div className="ep-stack">
      <div className="ep-between" aria-live="polite">
        <div className="ep-row"><Status value={r.state}/><strong>{r.active} / {r.total}</strong><small>{stamp(r.started)}</small></div>
        {active&&<Btn onClick={()=>change({action:'cancel',id},()=>bump(x=>x+1))} disabled={busy}><Square size={13}/>{l.stop}</Btn>}
        {!active&&assignment?.state==='review'&&<Btn primary onClick={()=>open({form:'request',id:assignment.id})}>
          {l.review}<ArrowRight size={15}/></Btn>}
      </div>
      <p className="ah-message" dir="auto">{r.text}</p>
      {r.error&&<p className="ep-notice" role="alert">{reason(t,r.error)}</p>}
      <Failure/>
      {answer&&<Sources steps={r.steps} prefix={prefix}/>}
      {answer&&<Answer step={answer} summary/>}
      {task&&r.state==='ready'&&<Btn quiet data-core-task onClick={()=>task(r.text.replace(/\s+/gu,' ').trim().slice(0,118))}>
        {t('Створити завдання із запиту','Создать задачу из запроса','Draft a task from my request','יצירת טיוטת משימה מהבקשה שלי')}<ArrowRight size={15}/></Btn>}
      {answer&&<h3>{t('Етапи виконання','Этапы выполнения','Execution steps','שלבי הביצוע')}</h3>}
      <div className="ah-steps">{r.steps.map(s=><ProcessStep key={s.ordinal} s={s} promoted={s===answer} marker={answer?prefix+s.ordinal:undefined}/>)}</div>
    </div>}
  </>
}
function Draft({item:r}:{item:Assignment}){
  const {l,t,busy,data,change}=useHub()
  const {payload,error}=useResource<Timeline>('?view=run&id='+r.run)
  const [text,edit]=useState('')
  if(error)return <div className="ep-notice">{error}</div>
  const step=payload?.steps.at(-1)
  if(!step)return <Wait/>
  const facts=step.facts?sourceText(step.facts,l):''
  return <div className="ep-stack">
    <ProcessStep s={step}/>
    {data.edit&&<form className="ep-stack" onSubmit={e=>{
      e.preventDefault()
      if(text.trim())void change({action:'share',id:r.id,version:r.version,text:text.trim()})
    }}>
      <label>{t('Звіт власнику','Отчёт владельцу','Report to owner','דוח לבעלים')}
        <textarea rows={4} maxLength={maxQuestion} value={text} onChange={e=>edit(e.target.value)} required/>
      </label>
      <small>{t('Власник отримає тільки текст із цього поля.','Владелец получит только текст из этого поля.',
        'Only the text in this field will reach the owner.','רק הטקסט בשדה יועבר לבעלים.')}</small>
      <div className="ep-between">
        <Btn quiet data-append-figures disabled={!facts||text.includes(facts)||text.length+facts.length+(text?1:0)>maxQuestion}
          onClick={()=>edit(text?text+'\n'+facts:facts)}>
          {t('Додати показники','Добавить показатели','Insert figures','הוספת מדדים')}</Btn>
        <Btn primary type="submit" disabled={busy||!text.trim()}><Send size={15}/>{t('Надіслати власнику','Отправить владельцу','Send to owner','שליחה לבעלים')}</Btn>
      </div>
    </form>}
  </div>
}
function Request({id}:{id:string}){
  const {t,l,nodes,busy,close,open,change,data,person}=useHub()
  const r=data.requests.find(j=>j.id===id),agent=r&&nodes.get(r.agent)
  return <Panel t={t} title={l.requests+' · '+(agent?.name??l.unavailable)} close={close} busy={busy}>
    {r?<div className="ep-stack">
      <div className="ep-between"><b>{r.mine?l.kinds.core:person(r.member)}</b><Status value={r.state}/></div>
      <p dir="auto" className="ah-message">{r.text}</p>
      {r.shared&&<div className="ep-stack"><strong>{l.result}</strong><p className="ah-message" dir="auto">{r.shared}</p></div>}
      {r.mine&&r.state==='waiting'&&agent&&<Ask a={agent} assignment={r}/>}
      {r.mine&&r.state==='running'&&r.run&&<Btn onClick={()=>open({form:'run',id:r.run!})}>{l.activity}<ArrowUpRight size={15}/></Btn>}
      {r.mine&&r.state==='review'&&r.run&&<Draft item={r}/>}
      {r.outgoing&&r.state==='review'&&<small><ShieldCheck size={14}/> {t('Колега перевіряє результат.','Коллега проверяет результат.',
        'Your teammate is reviewing the result.','חבר הצוות בודק את התוצאה.')}</small>}
      <Failure/>
      {['waiting','review'].includes(r.state)&&<div className="ep-end">
        <Btn quiet onClick={()=>change({action:r.mine?'decline':'recall',id,version:r.version})}
          disabled={busy}>{r.mine?t('Відхилити','Отклонить','Decline','דחייה'):l.cancel}</Btn>
      </div>}
    </div>:<small>{l.unavailable}</small>}
  </Panel>
}
export function Inspect({editor:e}:{editor:Editor}){
  if(e.form==='run')return <Job id={e.id}/>
  if(e.form==='memory')return <Memory a={e.node}/>
  if(e.form==='request')return <Request id={e.id}/>
  return null
}
