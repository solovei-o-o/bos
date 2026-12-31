import {useEffect,useId,useState} from 'react'
import {ArrowRight,Bot,Check,ChevronDown,ChevronLeft,ChevronRight,Database,Layers,LoaderCircle,LockKeyhole,Pause,Play,Plus,Search,Send,Settings2,Sparkles,UserRound} from 'lucide-react'
import {maxChildren,maxQuestion,readyFor,inactive,external,vendor,isCloud,type Agent,type Assignment} from '../../../lib/agents/catalog'
import {Btn,Icon,ModuleIcon,Pager,useHub} from './shared'
import {service} from './labels'

function CoreIcon(){
  const id=useId()
  return <svg className="ah-orb" viewBox="0 0 84 78" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1="0" x2="0.8" y1="0.05" y2="1">
        <stop stopColor="#f4f2ff"/><stop offset=".44" stopColor="#b2a1ff"/><stop offset="1" stopColor="#7467f7"/>
      </linearGradient>
    </defs>
    <g fill="none" stroke="#cbc0ff" strokeWidth="1">
      <ellipse cx="42" cy="39" rx="39" ry="15" transform="rotate(-32 42 39)" opacity=".58"/>
      <ellipse cx="42" cy="39" rx="39" ry="15" transform="rotate(32 42 39)" opacity=".38"/>
    </g>
    <g stroke="#dfd5ff" strokeWidth=".94" strokeLinejoin="round">
      <path d="M42 13 65 26 65 52 42 65 19 52 19 26Z" fill={'url(#'+id+')'}/>
      <path d="M19 26 42 39 42 65 19 52Z" fill="#6a59d5"/>
      <path d="M65 26 42 39 42 65 65 52Z" fill="#443895"/>
      <path d="M42 13 42 39M19 52 42 39 65 52" strokeOpacity=".35" fill="none"/>
      <path d="M42 26 53 33 53 45 42 52 31 45 31 33Z" fill="#d0c8ff"/>
      <path d="M31 33 42 39 53 33 42 26Z" fill="#fffbff"/>
      <path d="M53 33 42 39 42 52 53 45Z" fill="#9482ff"/>
    </g>
    <g className="ah-moon" fill="#e1dcff"><circle r="2.3" cx="68" cy="17"/><circle r="1.7" cx="16" cy="61"/></g>
  </svg>
}
function Branch({list,focus,personal}:{list:Agent[];focus:string;personal:boolean}){
  const {t,l,select,open,data,person}=useHub()
  const [offset,set]=useState(0)
  const Glyph=personal?UserRound:Layers
  const p=Math.min(offset,Math.max(0,Math.ceil(list.length/5)-1))
  const active=list.slice(5*p,5*p+5)
  return <section className="ah-branch" data-kind={personal?'employee':'module'} data-empty={!list.length}>
    <h3><Glyph size={15}/><span>{personal?l.people:l.module}</span><bdi>{list.length}</bdi></h3>
    <div className="ah-nodes">
      {active.map(a=><button type="button" className="ah-node" key={a.id} onClick={()=>select(a.id)}
        aria-pressed={a.id===focus} data-agent-id={a.id}>
        <ModuleIcon area={a.module} person={personal}/>
        <span className="ah-name"><strong dir="auto" title={a.name}>{a.name}</strong>
          <small>{personal?person(a.member)+' · ':''}{l.names[a.module]}</small></span>
        {a.available?<ChevronRight className="ep-direction" size={14}/>:<Pause size={13} aria-label={l.off}/>}
      </button>)}
      {!list.length&&data.owner?<button type="button" className="ah-empty" onClick={()=>open({form:'agent',personal})}>
        <Plus size={16}/>{personal?t('Призначити людині','Назначить человеку','Assign to a person','שיוך לאדם'):t('Підключити модуль','Добавить модуль','Add a module','חיבור רכיב')}</button>
      :!list.length&&<small>{t('Агентів ще немає','Пока нет агентов','No agents yet','טרם נוספו סוכנים')}</small>}
    </div>
    <Pager t={t} page={p} pages={Math.ceil(list.length/5)} select={set}/>
  </section>
}
export function Diagram({selected:n}:{selected:Agent}){
  const {data,t,l,nodes,select}=useHub()
  const root=nodes.get('core')!
  const [filter,search]=useState('')
  const clean=filter.normalize('NFKC').toLowerCase().trim().split(/\s+/)
  const list=data.agents.filter(a=>{
    const term=[a.name,l.skills[a.skill],l.names[a.module],data.people.find(p=>p.id===a.member)?.name].join(' ').normalize('NFKC').toLowerCase()
    return clean.every(k=>term.includes(k))
  })
  const live=data.jobs.filter(row=>!inactive(row.state)).length
  return <div className="ah-stage">
    <div className="ah-tree" data-live={live>0}>
      <div className="ep-between ah-map-top">
        <bdi><Bot size={16}/>{data.agents.length}</bdi>
        {!!live&&<span className="ah-status"><LoaderCircle size={14} className="ep-spin"/>{l.state.running} · {live}</span>}
        {data.agents.length>6&&<label><Search size={16}/>
          <input type="search" value={filter} onChange={e=>search(e.target.value)}
            aria-label={t('Знайти агента','Найти агента','Find agent','חיפוש סוכן')}
            placeholder={t('Людина, модуль, агент','Человек, модуль, агент','Person, module, agent','אדם, רכיב, סוכן')}/></label>}
      </div>
      <button type="button" className="ah-root" data-agent-id="core" onClick={()=>select('core')} aria-pressed={root.id===n.id}>
        <CoreIcon/><span><strong dir="auto">{root.name}</strong><small>{t('Оркестратор','Оркестратор','Orchestrator','מנהל הסוכנים')}</small></span>
        <span className="ah-pin" data-enabled={root.available}/>
      </button>
      <div className="ah-lanes">
        <Branch list={list.filter(a=>a.kind==='module')} focus={n.id} personal={false}/>
        <Branch list={list.filter(a=>a.kind==='employee')} focus={n.id} personal/>
      </div>
    </div>
    <aside className="ep-stack ah-inspector" key={n.id}>
      <Description a={n}/>
      <Ask a={n}/>
    </aside>
  </div>
}
function Description({a}:{a:Agent}){
  const {profiles,data,l,t,open,person}=useHub()
  return <>
    <div className="ep-between">
      <div className="ep-row"><span className="ep-tag" data-state={a.available?'active':'paused'}>{!a.enabled?l.off:a.available?l.on:l.unavailable}</span>
        <small>{a.kind==='employee'?person(a.member):l.kinds[a.kind]}</small></div>
      {data.owner&&<Icon quiet title={l.configure} data-agent-action="edit" onClick={()=>open({form:'agent',node:a})}><Settings2 size={17}/></Icon>}
    </div>
    <div className="ep-stack compact ah-intro">
      <h2 dir="auto">{a.name}</h2>
      <small>{l.names[a.module]} · {l.skills[a.skill]}</small>
      <p className="ah-source">{service(t,profiles.get(a.provider))}</p>
    </div>
    {a.mine&&<button type="button" className="ah-memory" onClick={()=>open({form:'memory',node:a})}>
      <Database size={16}/><span>{l.memory}</span><b>{a.memory}</b><small>{a.days?a.days+' '+l.days:l.empty}</small><ChevronRight size={14} className="ep-direction"/>
    </button>}
  </>
}
export function Ask({a,assignment,draft='',line,updateDraft}:{a:Agent;assignment?:Assignment;draft?:string;line?:string;updateDraft?:(text:string)=>void}){
  const {t,l,data,profiles,change,open,locale,busy,notify,go}=useHub()
  const [content,store]=useState(assignment?.text??draft),[saved,update]=useState<string[]>(),[permit,approve]=useState('')
  const text=updateDraft?draft:content
  const edit=updateDraft??store
  const root=a.id==='core',delegating=!a.mine&&data.owner
  const peers=root?data.agents.filter(n=>n.id!=='core'&&readyFor(n,data.key)):[]
  const picks=(saved??data.team).filter(k=>peers.some(p=>p.id===k))
  const modules=peers.filter(n=>picks.includes(n.id))
  const targets=delegating?[]:[...modules,a]
  const shared=modules.filter(a=>a.kind==='module').map(a=>a.id)
  const dirty=shared.length!==data.team.length||shared.some(id=>!data.team.includes(id))
  const currentUserOnly=shared.length!==modules.length
  const sources=targets.flatMap(n=>profiles.get(n.provider)??[])
  const cloud=sources.filter(external)
  const needsConsent=sources.some(p=>p.kind!=='metrics')
  const fingerprint=JSON.stringify([data.revision,targets.map(n=>n.id),text.trim()])
  useEffect(()=>{approve('')},[fingerprint])
  const direct=[...new Set(cloud.map(p=>isCloud(p.kind)?vendor[p.kind]:'Vast.ai'))]
  const allowed=a.available&&sources.length===targets.length&&data.edit&&!busy&&(!needsConsent||permit===fingerprint)&&!!text.trim()&&text.length<=maxQuestion&&
    !(root&&!modules.length&&a.provider==='metrics'&&!data.areas.includes('tasks'))
  const request=async()=>{
    if(!allowed)return
    if(delegating){
      await change({action:'assign',agent:a.id,revision:data.revision,text:text.trim()},()=>{
        notify(t('Доручення передано','Поручение передано','Assignment sent','המשימה נשלחה'));go('requests')
      })
    }else{
      await change({action:'run',agent:a.id,text:text.trim(),lang:locale,revision:data.revision,
        children:modules.map(m=>m.id),...(line?{line}:{}),paid:needsConsent,flow:assignment?.id??null,version:assignment?.version??0},r=>{
        approve('');edit('');open({form:'run',id:r.id})
      })
    }
  }
  if(!a.available&&cloud.length&&(!data.remoteAI||cloud.some(s=>isCloud(s.kind)&&!data.outbound.includes(s.kind))))return <p className="ep-hint">{
    t('Доступ до зовнішньої моделі обмежено. Можна працювати з доступним локальним агентом.','Доступ к внешней модели ограничен.','External model access is restricted. You can still use an available local agent.','הגישה למודל חיצוני מוגבלת.')}</p>
  if(a.link==='device')return <p className="ep-hint">{t('Агент створений. Для доручень підтвердьте пристрій працівника на карті доступу.',
    'Подтвердите устройство сотрудника на карте доступа.','Agent prepared. Approve an employee device in Access map before sending work.',
    'לפני הקצאת משימות יש לאשר מכשיר במפת הגישה.')}</p>
  if(!a.available)return <p className="ep-hint">{a.link==='stale'?
    t('Профіль змінився. Призначте окремого агента.','Создайте нового агента для этого профиля.','The account changed. Assign a new agent.','החשבון השתנה. יש להקצות סוכן חדש.'):
    t('Перевірте права, стан агента й підключення моделі.','Проверьте доступ и модель.','Check access, agent status and model connection.','בדקו גישה וחיבור מודל.')}</p>
  if(!data.edit)return <small><LockKeyhole size={15}/> {l.readOnly}</small>
  return <form className="ep-stack ah-ask" onSubmit={e=>{e.preventDefault();void request()}}>
    {root&&peers.length>0&&<details className="ah-choose" open={peers.length<=4||undefined}>
      <summary><ChevronDown size={16}/>{t('Залучити агентів','Привлечь агентов','Include agents','שיתוף סוכנים')}<bdi>{modules.length} / {Math.min(maxChildren,peers.length)}</bdi></summary>
      <div>{peers.map(child=>{
        const chosen=modules.includes(child)
        return <label className="ep-check" key={child.id}>
          <input type="checkbox" checked={chosen} disabled={!chosen&&modules.length>=maxChildren}
            onChange={()=>{approve('');update(chosen?picks.filter(k=>k!==child.id):[...picks,child.id])}}/>
          <span><bdi>{child.name}</bdi><small>{service(t,profiles.get(child.provider))}</small></span>
        </label>
      })}</div>
      {data.owner&&!line&&dirty&&!currentUserOnly&&
        <Btn quiet data-agent-action="default" disabled={busy} onClick={()=>void change({
          action:'group',revision:data.revision,members:shared
        },()=>{update(undefined);notify(l.updated)})}>{shared.length?
          t('За замовчуванням для команди','По умолчанию для команды','Set as team default','הגדרה כברירת מחדל לצוות'):
          t('Скинути типовий вибір','Сбросить выбор','Clear team default','איפוס ברירת המחדל')}</Btn>}
    </details>}
    {root&&!modules.length&&a.provider==='metrics'&&<small className="ep-tag" data-core-default>
      {data.areas.includes('tasks')?t('За замовчуванням — доступні вам завдання','По умолчанию — доступные задачи',
        'Using tasks you can access','המשימות שבאפשרותך לראות'):t('Виберіть агентів для звіту','Выберите агентов для отчёта',
        'Select agents to include in the report','בחרו סוכנים לדוח')}</small>}
    {!assignment&&<label>{delegating?l.assign:l.prompt}
      <textarea data-agent-prompt rows={3} value={text} onChange={e=>{approve('');edit(e.target.value)}} required maxLength={maxQuestion}
        placeholder={delegating?t('Що має перевірити колега?','Что проверить коллеге?','What should your teammate review?','מה לבדוק?'):
          t('Що змінилося з минулої перевірки?','Что изменилось с прошлой проверки?','What changed since the last run?','מה השתנה מאז הבדיקה?')}
        onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void request()}}}/>
    </label>}
    {text.length>maxQuestion&&<div role="alert" className="ep-notice">{t('Скоротіть запит','Сократите запрос','Shorten the request','יש לקצר את הבקשה')} · {text.length} / {maxQuestion}</div>}
    {delegating?<small>{t('Колега вирішить, чи запускати свого агента і чим поділитися.','Коллега решает, запускать ли агента и чем делиться.',
      'Your teammate chooses whether to run their agent and what to share.','חבר הצוות מחליט אם להפעיל ומה לשתף.')}</small>:needsConsent?
      <div className="ep-stack compact ah-consent" data-agent-compute={cloud.length?'external':'company'}>
        {cloud.length>0&&<p>{direct.join(', ')} · {t('Запити з текстом завдання й показниками','Запросы с текстом задания и показателями',
          'Calls with request text and counters','קריאות עם השאלה והמדדים')} · {cloud.length}</p>}
        {sources.some(p=>p.compute==='vast')&&<p data-vast-notice>{t(
          'Модель працює на орендованому GPU Vast.ai. Запит може запустити його й нарахування за час роботи.',
          'Запрос может включить арендованный GPU Vast.ai и оплату времени работы.',
          'This may start the leased Vast.ai GPU and incur runtime charges.',
          'הבקשה עשויה להפעיל את המעבד השכור ב־Vast.ai ולהתחיל חיוב לפי זמן.')}</p>}
        <CallPreview targets={targets}/>
        <label className="ep-check"><input type="checkbox" checked={permit===fingerprint} onChange={e=>approve(e.target.checked?fingerprint:'')}/>
          {cloud.length?t('Дозволяю цей запуск і можливу оплату','Разрешаю запуск и возможную оплату',
            'Allow this run and possible charges','אישור הרצה וחיוב אפשרי'):
            t('Дозволяю цей запуск на сервері компанії','Разрешаю этот запуск на сервере компании',
              'Allow this run on the company server','אישור הרצה זו בשרת החברה')}</label>
      </div>:<small>{t('Локальний звіт за лічильниками. Текст зберігається як назва запиту.','Локальный отчёт. Текст остаётся названием запроса.',
        'Local counts only. The request becomes the report title.','מדדים מקומיים בלבד. השאלה משמשת ככותרת.')}</small>}
    <div className="ep-between">
      <small>{delegating?l.kinds.employee:l.calls+' · '+targets.length}</small>
      <Btn primary type="submit" disabled={!allowed} data-agent-action="run">
        {busy?<LoaderCircle size={16} className="ep-spin"/>:delegating?<Send size={16}/>:needsConsent?<Sparkles size={16}/>:<Play size={15}/>}
        {delegating?l.assign:l.run}
      </Btn>
    </div>
  </form>
}

function CallPreview({targets}:{targets:Agent[]}){
  const {profiles,t,l}=useHub()
  const plan=targets.flatMap(agent=>{
    const provider=profiles.get(agent.provider)
    return provider&&provider.kind!=='metrics'?[{agent,provider}]:[]
  })
  const limited=[...new Set(plan.map(row=>row.provider))].filter(p=>p.limit>0)
  return <details className="ah-disclosure" data-agent-payload>
    <summary><ChevronDown size={15}/>{t('Що отримають моделі','Что получат модели','What each model receives','מה יקבל כל מודל')}</summary>
    <small>{t('Кожна отримає текст запиту, час і числові показники перелічених розділів. Врахуйте це, якщо в запиті є особисті дані.',
      'Каждая получит текст запроса, время и числовые показатели указанных разделов. Проверьте текст на личные данные.',
      'Each receives the request text, timestamps and counts for the listed areas. Check the text for personal information.',
      'כל מודל יקבל את תוכן הבקשה, זמנים וספירות של האזורים המפורטים. בדקו שאין מידע אישי בבקשה.')}</small>
    <ol>{plan.map(({agent,provider})=>{
      const areas=agent.kind==='core'?targets:[agent]
      return <li key={agent.id}>
        <strong><bdi>{agent.name}</bdi> · {isCloud(provider.kind)?vendor[provider.kind]:provider.compute==='vast'?'Vast.ai':l.local}</strong>
        <bdi dir="ltr">{provider.model}</bdi>
        <small>{[...new Set(areas.map(n=>l.names[n.module]))].join(' · ')}</small>
      </li>
    })}</ol>
    {limited.map(p=><small key={p.id} data-agent-cap>
      <bdi>{p.name}</bdi> · {l.calls} · {plan.filter(row=>row.provider===p).length}
      {' · '}{t('За сьогодні','Сегодня','Used today','בשימוש היום')} (UTC) · {p.used}/{p.limit}
    </small>)}
  </details>
}
