import {useState} from 'react'
import {CheckCircle2,ChevronRight,PackagePlus,Send,Users} from 'lucide-react'
import {maxChildren,maxQuestion,type Assignment} from '../../../lib/agents/catalog'
import {Btn,Failure,Panel,Status,useHub} from './shared'
import {service} from './labels'

export function Dispatch(){
  const {t,l,busy,close,data,change,nodes,profiles,open,notify}=useHub()
  const [picked,set]=useState<Record<string,string>>({})
  const [text,edit]=useState(''),[category,select]=useState('')
  const recipients=data.people.flatMap(p=>{
    const agents=data.agents.filter(a=>a.kind==='employee'&&a.member===p.id&&!a.mine&&a.available)
    return agents.length?[{...p,agents}]:[]
  })
  const chosen=Object.values(picked),count=chosen.length
  const filter=data.categories.find(g=>g.id===category)
  const visible=recipients.filter(p=>!filter||picked[p.id]||filter.members.includes(p.id))
  const choose=(member:string,agent:string)=>{
    const all={...picked}
    if(agent)all[member]=agent
    else delete all[member]
    set(all)
  }
  return <Panel t={t} busy={busy} dirty={!!count||!!text} close={close} wide
    title={t('Доручити команді','Поручить команде','Assign to team','הקצאה לצוות')}>
    {recipients.length===0?<div className="ep-stack">
      <small>{t('Спершу призначте працівникам персональних агентів з правом запуску.',
        'Назначьте сотрудникам личных агентов с правом запуска.','First install personal agents for teammates with permission to run them.',
        'תחילה הקצו סוכנים אישיים עם הרשאת הפעלה.')}</small>
      <Btn primary onClick={()=>open({form:'bundle',startPersonal:true})}><PackagePlus size={16}/>{l.people}</Btn>
    </div>:<form data-assign-team className="ep-stack" onSubmit={e=>{
      e.preventDefault()
      if(!count||!text.trim()||busy)return
      const request=count===1?{action:'assign',agent:chosen[0]}:{action:'dispatch',agents:chosen}
      void change({...request,text:text.trim(),revision:data.revision},()=>{
        close()
        notify(t('Надіслано в bOS','Отправлено в bOS','Sent in bOS','נשלח בתוך bOS')+' · '+count)
      })
    }}>
      <label>{l.prompt}<textarea dir="auto" maxLength={maxQuestion} rows={3} value={text} required
        onChange={e=>edit(e.target.value)}
        placeholder={t('Що змінилося за день і де потрібна моя допомога?','Что изменилось и где нужна моя помощь?',
          'What changed today and where do you need my help?','מה השתנה היום והיכן נדרשת עזרה?')}/></label>
      <div className="ep-between">
        {data.categories.length>0?<label>{t('Категорія','Категория','Category','קטגוריה')}
          <select value={category} onChange={e=>select(e.target.value)}>
            <option value="">{t('Усі категорії','Все категории','All categories','כל הקטגוריות')}</option>
            {data.categories.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>:<strong>{l.people}</strong>}
        <span className="ep-tag"><Users size={15}/><bdi>{count} / {maxChildren}</bdi></span>
      </div>
      <div className="ah-dispatch-picker">
        {visible.length===0&&<small>{l.unavailable}</small>}
        {visible.map(p=>{
          const value=picked[p.id]||p.agents[0].id
          const a=nodes.get(value)!
          return <div key={p.id} data-selected={!!picked[p.id]}>
            <label className="ep-check">
              <input type="checkbox" checked={!!picked[p.id]} disabled={!picked[p.id]&&count===maxChildren}
                onChange={e=>choose(p.id,e.target.checked?value:'')}/><span dir="auto">{p.name}</span>
            </label>
            <div className="ah-name">
              {p.agents.length>1?<select disabled={!picked[p.id]} aria-label={p.name+' · '+l.people} value={value}
                onChange={e=>choose(p.id,e.target.value)}>{p.agents.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select>
                :<strong dir="auto">{a.name}</strong>}
              <small>{l.names[a.module]} · {service(t,profiles.get(a.provider))}</small>
            </div>
          </div>
        })}
      </div>
      <small>{t('Кожен отримає своє доручення в bOS. Запуск і надсилання звіту учасник підтверджує окремо.',
        'Каждый получит личное поручение в bOS. Запуск и отправку отчёта он подтверждает отдельно.',
        'Each person receives a private request in bOS and chooses when to run it and what to share.',
        'כל משתתף יקבל בקשה פרטית ויחליט בנפרד אם להפעיל ולשתף דוח.')}</small>
      <Failure/>
      <div className="ep-between">
        <small>{chosen.map(key=>data.people.find(p=>p.id===nodes.get(key)?.member)?.name).join(' · ')}</small>
        <Btn type="submit" disabled={!count||!text.trim()||busy} primary><Send size={15}/>{l.assign} · {count}</Btn>
      </div>
    </form>}
  </Panel>
}

export function byDispatch(items:Assignment[]){
  const buckets=new Map<string,Assignment[]>()
  for(const item of items){
    const key=item.dispatch??item.id
    if(!buckets.has(key))buckets.set(key,[])
    buckets.get(key)!.push(item)
  }
  return Array.from(buckets.values())
}

export function TeamReceipt({items}:{items:Assignment[]}){
  const {t,nodes,person,l,open,stamp}=useHub()
  const {participants=items.length,text}=items[0]
  const shared=items.filter(r=>r.state==='shared')
  const expired=participants-items.length
  const [expand,toggle]=useState(false)
  const recent=items.map(x=>x.updated).sort().at(-1)!
  return <article className="ah-dispatch" data-team-receipt>
    <div className="ep-between">
      <span className="ep-row"><Users size={16}/><small>{stamp(recent)}</small></span>
      <span className="ah-dispatch-count"><CheckCircle2 size={15}/>{t('Звітів отримано','Получено отчётов','Reports received','דוחות שהתקבלו')}
        <bdi>{shared.length} / {participants}</bdi></span>
    </div>
    <strong dir="auto">{text}</strong>
    <div className="ah-dispatch-lanes">
      {items.map(r=><button type="button" key={r.id} data-delivery={r.state} onClick={()=>open({form:'request',id:r.id})}>
        <span className="ah-name"><strong dir="auto">{person(r.member)}</strong>
          <small dir="auto">{nodes.get(r.agent)?.name??l.unavailable}</small><Status value={r.state}/></span>
        <ChevronRight className="ep-direction" size={15}/>
      </button>)}
    </div>
    {expired>0&&<small>{t('Термін зберігання минув','Срок хранения истёк','Expired','פג תוקף')} · {expired}</small>}
    {shared.length>0&&<>
      <Btn quiet aria-expanded={expand} onClick={()=>toggle(!expand)}>{expand?t('Згорнути зведення','Свернуть сводку','Collapse summary','צמצום הסיכום'):
        t('Зведення команди','Сводка команды','Team summary','סיכום צוות')}</Btn>
      {expand&&<div className="ah-dispatch-reports">
        {shared.map(r=><section key={r.id}><strong dir="auto">{person(r.member)}</strong><p dir="auto">{r.shared}</p></section>)}
      </div>}
    </>}
  </article>
}
