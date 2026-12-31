import {useState} from 'react'
import {Check,Layers,LoaderCircle,PackagePlus,Users} from 'lucide-react'
import {external,maxChildren,maxInstall,memories,specialties,type Area,type AgentAudience,type BlueprintItem,type Skill} from '../../../lib/agents/catalog'
import {Btn,Failure,Panel,useHub,ModuleIcon} from './shared'
import {service} from './labels'
import {role} from '../identity/labels'

const focus:Record<Area,Skill>={tasks:'plan',processes:'review',leads:'brief',registry:'review',studio:'plan',ledger:'review',people:'brief'}
type Template={key:string;label:string;modules:Area[]}
export function Bundle({recipient,group,position,startPersonal}:AgentAudience&{startPersonal?:boolean}){
  const {t,l,busy,close,data,change,profiles,select,notify}=useHub()
  const [personal,split]=useState(!!(recipient||group||position||startPersonal)),[dirty,touch]=useState(false)
  const [provider,choose]=useState('metrics'),[days,keep]=useState(7)
  const [area,connect]=useState<Area>(data.areas[0]??'tasks'),[skill,work]=useState<Skill>('plan')
  const [category,filter]=useState(group??''),[people,invite]=useState<string[]>(recipient?[recipient]:[])
  const [job,narrow]=useState(position??'')
  const [mode,pick]=useState('team'),[selected,mark]=useState<Area[]|undefined>()
  const [linked,join]=useState(true)
  const sets:Template[]=[
    {key:'team',label:t('Операції','Операции','Operations','תפעול'),modules:['tasks','processes','studio']},
    {key:'sales',label:t('Відділ продажів','Отдел продаж','Sales','מכירות'),modules:['leads','tasks','registry']},
    {key:'review',label:t('Контроль','Контроль','Oversight','בקרה'),modules:['ledger','registry','processes','people']}
  ]
  const using=profiles.get(provider)
  const eligible=(m:Area,id:string)=>data.areas.includes(m)&&
    !data.agents.some(n=>n.module===m&&n.member===id&&n.name===build(m,id?skill:focus[m]))
  const build=(m:Area,s:Skill)=>(l.names[m]+' · '+l.skills[s]).slice(0,58)
  const modules=selected??sets.find(s=>s.key===mode)!.modules.filter(m=>eligible(m,''))
  const tag=data.categories.find(g=>g.id===category)
  const visible=data.people.filter(s=>s.id!==data.key&&(!recipient||recipient===s.id)&&(!job||s.role===job)&&(!category||tag?.members.includes(s.id)))
  const remote=using&&external(using)
  const can=(s:typeof data.people[number])=>s.modules.includes(area)&&(!remote||s.cloud.includes(area))&&eligible(area,s.id)
  const permitted=visible.filter(can)
  const crew=permitted.filter(n=>people.includes(n.id))
  const items:BlueprintItem[]=personal?
    crew.map(p=>({member:p.id,module:area,skill,name:build(area,skill)})):
    modules.filter(m=>eligible(m,'')).map(module=>({member:'',module,skill:focus[module],name:build(module,focus[module])}))
  const include=linked&&!personal&&items.length+data.team.length<=maxChildren
  const allowed=items.length>0&&items.length<=maxInstall&&!!using?.ready&&!busy
  const all=permitted.length>0&&crew.length===permitted.length
  const tip=t('Змінити модель або пам’ять окремого агента можна після встановлення.',
    'Модель и память каждого агента можно изменить позже.','You can change each agent’s model and retention later.',
    'ניתן לשנות את המודל ואת משך השמירה לכל סוכן בהמשך.')
  return <Panel t={t} busy={busy} dirty={dirty} close={close} wide
    title={t('Встановити комплект','Установить набор','Install a set','התקנת ערכה')}>
    <form className="ep-stack ah-bundle" onChange={()=>touch(true)} onSubmit={e=>{
      e.preventDefault()
      if(!allowed)return
      void change({action:'bundle',revision:data.revision,provider,days,items,useByDefault:include},r=>{
        select(r.id)
        notify(t('Агентів встановлено','Агентов установлено','Agents installed','הסוכנים הותקנו')+' · '+items.length)
      })
    }}>
      <div className="ah-tabs">
        <Btn quiet aria-pressed={!personal} onClick={()=>split(false)}><Layers size={16}/>{l.kinds.module}</Btn>
        <Btn quiet data-kit-team aria-pressed={personal} onClick={()=>split(true)}><Users size={16}/>
          {t('Співробітники','Сотрудники','Teammates','חברי צוות')}</Btn>
      </div>
      {personal?<div className="ep-stack compact">
        <div className="ep-two">
          <label>{l.kinds.module}<select data-kit-module value={area} onChange={e=>{connect(e.target.value as Area);invite(recipient?[recipient]:[])}}>
            {data.areas.map(s=><option key={s} value={s}>{l.names[s]}</option>)}
          </select></label>
          <label>{l.skill}<select value={skill} onChange={e=>work(e.target.value as Skill)}>
            {specialties.map(s=><option key={s} value={s}>{l.skills[s]}</option>)}
          </select></label>
        </div>
        <div className="ep-between">
          {!recipient&&<label>{t('Категорія','Категория','Category','קטגוריה')}
            <select data-kit-category value={category} onChange={e=>{filter(e.target.value);invite([])}}>
              <option value="">{t('Усі працівники','Все сотрудники','All teammates','כל העובדים')}</option>
              {data.categories.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
              {category&&!tag&&<option value={category} disabled>{l.unavailable}</option>}
            </select>
          </label>}
          {!recipient&&<label>{t('Роль','Роль','Role','תפקיד')}
            <select data-kit-position value={job} onChange={e=>{narrow(e.target.value);invite([])}}>
              <option value="">{t('Усі ролі','Все роли','All roles','כל התפקידים')}</option>
              {Array.from(new Set(data.people.filter(s=>s.id!==data.key).map(s=>s.role).concat(job?[job]:[]))).map(r=>
                <option key={r} value={r}>{role(t,r)}</option>)}
            </select>
          </label>}
          <Btn quiet data-agent-action="bundle-all" disabled={!permitted.length||permitted.length>maxInstall}
            onClick={()=>{invite(all?[]:permitted.map(p=>p.id));touch(true)}}>
            {all?t('Зняти вибір','Снять выбор','Deselect','ביטול הבחירה'):t('Вибрати всіх доступних','Выбрать доступных','Select eligible','בחירת כל הזכאים')} · {permitted.length}
          </Btn>
        </div>
        {!visible.length?<p>{t('Немає інших активних працівників','Нет других активных сотрудников','No other active employees','אין עובדים פעילים אחרים')}</p>:
          <div className="ah-choices" data-kit-list>{visible.map(s=><label key={s.id}>
            <input type="checkbox" checked={can(s)&&people.includes(s.id)}
              disabled={!can(s)||!people.includes(s.id)&&crew.length>=maxInstall}
              onChange={e=>invite(e.target.checked?[...people,s.id]:people.filter(i=>i!==s.id))}/>
            <span><bdi>{s.name}</bdi><small>{role(t,s.role)}</small></span>
            {!can(s)&&<small>{!eligible(area,s.id)?t('Вже є','Уже есть','Installed','מותקן'):
              !s.modules.includes(area)?t('Бракує доступу','Нет доступа','Restricted','מוגבל'):l.unavailable}</small>}
          </label>)}</div>}
        <small>{t('Окремий агент і приватна пам’ять для кожного. Доручення запускає сам співробітник.',
          'У каждого своя память. Задания запускает сотрудник.','Private memory per person. Only the recipient can start their agent.',
          'זיכרון נפרד לכל אדם. רק הנמען יכול להפעיל את הסוכן שלו.')}</small>
      </div>:<>
        <div className="ep-row">{sets.map(p=><Btn quiet key={p.key} data-kit-template={p.key}
          aria-pressed={mode===p.key&&!selected} onClick={()=>{pick(p.key);mark(undefined);touch(true)}}>{p.label}</Btn>)}</div>
        <div className="ah-choices" data-kit-list>
          {data.areas.map(m=><label key={m}>
            <input type="checkbox" disabled={!eligible(m,'')} checked={modules.includes(m)}
              onChange={e=>mark(e.target.checked?[...modules,m]:modules.filter(s=>s!==m))}/>
            <ModuleIcon area={m}/><span>{l.names[m]}<small>{l.skills[focus[m]]}</small></span>
            {!eligible(m,'')&&<Check size={16} aria-label={t('Вже є','Уже есть','Installed','מותקן')}/>}
          </label>)}
        </div>
        <label className="ep-check"><input type="checkbox" checked={include}
          disabled={items.length+data.team.length>maxChildren} onChange={e=>join(e.target.checked)}/>
          {t('Додати до типового запуску Core','Включать в обычный запуск Core','Include in the default Core selection','הוספה לברירת המחדל של Core')}
          {' · '}{items.length+data.team.length}/{maxChildren}
        </label>
      </>}
      <div className="ep-two">
        <label>{l.model}<select data-kit-provider value={provider} onChange={e=>{choose(e.target.value);invite([])}}>
          {data.providers.map(p=><option value={p.id} key={p.id} disabled={!p.ready}>
            {service(t,p)}{p.ready?'':' · '+l.unavailable}</option>)}
        </select></label>
        <label>{l.memory}<select value={days} onChange={e=>keep(Number(e.target.value))}>
          {memories.map(s=><option value={s} key={s}>{s?s+' '+l.days:l.empty}</option>)}
        </select></label>
      </div>
      <small>{tip}</small>
      <Failure/>
      <div className="ep-between"><small>{t('Без запитів до ШІ під час встановлення','Без запросов к ИИ при установке',
        'No model calls during setup','אין קריאות למודל בהתקנה')}</small>
        <Btn primary type="submit" disabled={!allowed} data-agent-action="install-set">
          {busy?<LoaderCircle className="ep-spin" size={16}/>:<PackagePlus size={16}/>}
          {t('Встановити','Установить','Install','התקנה')} · {items.length}
        </Btn>
      </div>
    </form>
  </Panel>
}
