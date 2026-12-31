import {useId,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {BadgeCheck,Bot,ChevronRight,Clock3,Fingerprint,Folder,Monitor,Network,Table2,ShieldCheck,UsersRound} from 'lucide-react'
import type {AgentAudience} from '../../../lib/agents/catalog'
import {applies,calculate,features,fields,type User,type Effective} from '../../../lib/identity/access'
import {Matrix} from './Matrix'
import {Btn,Icon,Pager} from './controls'
import {labels,refName,role,sections,type Editor,type Catalog,type T,type TargetRef} from './labels'
type Edge={a:string;b:string;kind:'role'|'group'|'device';user:string}
type Connection=Edge&{d:string}
type Props={t:T;data:Catalog;query:string;filter?:TargetRef;scope:(f?:TargetRef)=>void;
  pick:(key:string,device?:string)=>void;edit:(action:Editor)=>void;keyId:string;device?:string;install?:(audience:AgentAudience)=>void}
const pos=(n:DOMRect,area:DOMRect,left:boolean)=>({x:(left?n.left:n.right)-area.left,y:n.top+n.height/2-area.top})
const node=(k:string,id:string)=>k+'/'+id
const match=(data:Catalog,user:User,f?:TargetRef)=>!f||f.target==='all'&&user.id!=='@owner'||
  f.target==='group'&&data.groups.some(g=>g.id===f.id&&g.members.includes(user.id))||
  f.target==='role'&&f.id===user.role||f.target==='member'&&f.id===user.id
export function initials(name:string){
  return name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]??'').join('').toLocaleUpperCase()
}
const pageSize=6
export function Tree({t,data,filter,scope,pick,edit,query,keyId,device,install}:Props){
  const me=data.users.find(u=>u.id===keyId)
  const l=labels(t)
  const [matrix,compare]=useState(false)
  const [lines,draw]=useState<Connection[]>([]),ref=useRef<HTMLDivElement>(null)
  const uid=useId()
  const subset=useMemo(()=>{
    const clean=(s:string)=>s.toLocaleLowerCase().normalize('NFKC').replaceAll(/[^\p{L}\d]+/gu,' ').trim()
    const terms=clean(query).split(' ')
    return data.users.filter(u=>{
      if(!match(data,u,filter))return false
      if(!query.trim())return true
      const label=clean([u.name,u.role,role(t,u.role),u.unit,...u.roles.map(r=>r.name),
        ...data.groups.filter(g=>g.members.includes(u.id)).map(g=>g.name),
        ...data.devices.filter(d=>d.member===u.id&&d.status!=='revoked').map(d=>d.name)].join(' '))
      return terms.every(q=>label.includes(q))
    })
  },[data,query,filter,t])
  const p=Math.max(0,Math.floor(subset.findIndex(u=>u.id===keyId)/pageSize))
  const {items,roles,groups,devices,edges,total,screenCount}=useMemo(()=>{
    const items=subset.slice(pageSize*p,pageSize*p+pageSize)
    const roles=[...new Set(items.map(u=>u.role))]
    const focus=items.find(u=>u.id===keyId)??items.find(u=>u.id!=='@owner')??items[0]
    const all=data.groups.filter(g=>items.some(u=>g.members.includes(u.id)))
      .sort((a,b)=>Number(b.members.includes(focus?.id??''))-Number(a.members.includes(focus?.id??'')))
    const groups=all.slice(0,Math.max(3,8-roles.length))
    const screens=data.devices.filter(d=>items.some(u=>u.id===d.member)&&d.status!=='revoked')
    // Dense offices keep the same node coordinates and a bounded graph.
    // Always include the selected browser. The Devices tab lists all rows.
    const devices=screens.length<=8?screens:[...screens].sort((a,b)=>{
      const rank=(d:typeof a)=>d.id===device?3:d.member===focus?.id?2:d.status==='pending'?1:0
      return rank(b)-rank(a)
    }).slice(0,8)
    const edges:Edge[]=[]
    for(const u of items){
      const person=node('person',u.id)
      edges.push({a:node('role',u.role),b:person,kind:'role',user:u.id})
      for(const g of groups)if(g.members.includes(u.id))edges.push({a:node('group',g.id),b:person,kind:'group',user:u.id})
      for(const d of devices)if(d.member===u.id)edges.push({a:person,b:node('device',d.id),kind:'device',user:u.id})
    }
    return {items,roles,groups,devices,edges,total:all.length,screenCount:screens.length}
  },[data,subset,keyId,device,p])
  const selected=items.find(u=>u.id===keyId)??items.find(u=>u.id!=='@owner')??items[0]
  useLayoutEffect(()=>{
    const area=ref.current
    if(!area)return
    const resize=()=>{
      const rect=area.getBoundingClientRect()
      const rtl=getComputedStyle(area).direction==='rtl'
      const nodes=new Map(Array.from(area.querySelectorAll<HTMLElement>('[data-vertex]')).map(v=>[v.dataset.vertex,v.getBoundingClientRect()]))
      const result:Connection[]=[]
      for(const edge of edges){
        const src=nodes.get(edge.a),to=nodes.get(edge.b)
        if(!src||!to)continue
        const a=pos(src,rect,rtl),b=pos(to,rect,!rtl)
        if((b.x-a.x)*(rtl?-1:1)<=0)continue
        const x=(a.x+b.x)/2
        result.push({...edge,d:`M ${a.x} ${a.y} C ${x} ${a.y}, ${x} ${b.y}, ${b.x} ${b.y}`})
      }
      draw(result)
    }
    const observer=new ResizeObserver(resize)
    observer.observe(area)
    area.querySelectorAll('[data-vertex],.ia-axis').forEach(el=>observer.observe(el))
    resize()
    return ()=>observer.disconnect()
  },[edges,device,matrix])
  const picked=filter?.target==='group'||filter?.target==='role'
  const dot=(ref:TargetRef)=>data.rules.some(r=>r.target===ref.target&&r.id===ref.id)
    ?<span className="ia-dot" role="img" aria-label={l.rules} title={l.rules}/>:null
  function group(ref:TargetRef,count:number,on:boolean){
    const Glyph=ref.target==='role'?BadgeCheck:Folder
    const title=refName(ref,data,t)
    return <button type="button" className="ia-leaf" data-vertex={node(ref.target,ref.id)} key={ref.id} title={title}
      data-tone={ref.target} data-linked={on} aria-pressed={filter?.id===ref.id}
      onClick={()=>scope(filter?.id===ref.id?undefined:ref)}>
      <Glyph size={16}/><span>{title}</span>{dot(ref)}<bdi>{count}</bdi>
    </button>
  }
  return <section className="ia-graph">
    <div className="ep-between ia-topline">
      <div className="ep-row"><span className="ia-total"><UsersRound size={15}/>{subset.length} / {data.users.length}</span>
        {filter&&<Btn onClick={()=>scope()}>{refName(filter,data,t)} ×</Btn>}
        {!filter&&!matrix&&<span className="ia-key"><i/>{t('Власне правило','Своё правило','Custom rule','כלל מותאם')}</span>}
        {picked&&filter?.id!=='owner'&&<Btn quiet onClick={()=>edit({...filter,mode:'rule'})}><ShieldCheck size={14}/>{l.rules}</Btn>}
        {filter?.target==='group'&&<Btn quiet onClick={()=>edit({...filter,mode:'group'})}>{l.edit}</Btn>}
      </div>
      <div className="ep-row">
        {!matrix&&<Pager t={t} page={p} pages={Math.ceil(subset.length/pageSize)} select={n=>pick(subset[n*pageSize]!.id)}/>}
        <div className="ia-tabs ia-view" role="group" aria-label={t('Вигляд','Вид','View','תצוגה')}>
          <button type="button" aria-pressed={!matrix} onClick={()=>compare(false)} data-iam="links">
            <Network size={14}/>{t('Схема','Схема','Map','מפה')}</button>
          <button type="button" aria-pressed={matrix} onClick={()=>compare(true)} data-iam="matrix">
            <Table2 size={14}/>{t('Матриця','Матрица','Matrix','מטריצה')}</button>
        </div>
      </div>
    </div>
    {matrix?<Matrix data={data} t={t} users={subset} key={query} pick={(key,d)=>{pick(key,d);compare(false)}}/>:
      !selected?<div className="ep-empty"><strong>{t('Нікого не знайдено','Никого не найдено','No matches','לא נמצאו תוצאות')}</strong></div>:
    <div className="ia-forest" ref={ref}>
      <svg className="ia-threads" aria-hidden="true" focusable="false">
        <defs><linearGradient id={uid}><stop offset="0%" stopColor="var(--accent)"/><stop offset="100%" stopColor="var(--ia-mint)"/></linearGradient></defs>
        {[false,true].map(active=><g key={String(active)} data-active={active}>
          {lines.filter(e=>active===(e.user===selected.id)).map(e=><path key={e.a+e.b} d={e.d} data-kind={e.kind}
            stroke={active?e.kind==='device'?'url(#'+uid+')':e.kind==='group'?'var(--ia-azure)':'var(--accent)':'var(--ep-edge)'}/>)}
        </g>)}
      </svg>
      <div className="ia-axis ia-origin"><h3>{l.roles}</h3>
        {roles.map(r=>group({target:'role',id:r},data.users.filter(u=>u.role===r).length,selected.role===r))}
        {groups.length>0&&<h3>{l.groups}</h3>}
        {groups.map(g=>group({target:'group',id:g.id},data.users.filter(u=>g.members.includes(u.id)).length,g.members.includes(selected.id)))}
        {total>groups.length&&<small>{t('Категорій на сторінці','Категорий на странице','Categories in view','קטגוריות בתצוגה')} · {groups.length} / {total}</small>}
      </div>
      <div className="ia-axis ia-centre"><h3>{l.team}</h3>
        {items.map(user=>{
          const id=user.id,focus=id===selected.id
          const own=user.id==='@owner'
          const name=own?role(t,'owner'):user.name
          const disabled=data.rules.some(r=>r.rule.mode==='blocked'&&match(data,user,r))
          const pending=devices.some(d=>d.member===id&&d.status==='pending')
          return <button className="ia-user" type="button" data-vertex={node('person',id)} key={id}
             aria-pressed={focus} data-disabled={disabled} onClick={()=>pick(id)}>
            <span className="ia-avatar">{own?<ShieldCheck size={18}/>:initials(name)}</span>
            <span><strong dir="auto">{name}</strong><small>{own?'bOS':role(t,user.role)}</small></span>
            {dot({target:'member',id})}
            {disabled?<span title={l.disabled} className="ia-stop"/>:pending?<Clock3 size={15} className="ia-amber"/>:<ChevronRight size={14} className="ep-direction"/>}
          </button>
        })}
      </div>
      <div className="ia-axis ia-sinks"><h3>{l.browsers}{screenCount>devices.length&&<small>{devices.length} / {screenCount}</small>}</h3>
        {devices.map(d=>{
          const user=data.users.find(u=>u.id===d.member)!
          const front=l.fronts[calculate(data,user,d.id).front]
          return <button key={d.id} type="button" className="ia-user ia-screen" data-vertex={node('device',d.id)}
            onClick={()=>pick(d.member,d.id)} data-linked={d.member===selected.id} aria-pressed={device===d.id&&keyId===d.member}>
            {d.status==='pending'?<Clock3 size={17} className="ia-amber"/>:<Monitor size={17}/>}
            <span><strong dir="auto">{d.name}</strong><small>{d.status==='pending'?l.status.pending:front}</small></span>
            {dot({target:'device',id:d.id})}
          </button>
        })}
        {!devices.length&&<div className="ia-empty"><Monitor size={20}/>
          <p>{t('Ці люди ще не додали браузери.','У этих людей нет браузеров.','No browsers paired on this page.','טרם שויכו דפדפנים.')}</p></div>}
      </div>
    </div>}
    {!matrix&&selected&&<Person data={data} t={t} user={selected} device={me===selected?device:undefined} install={install} pick={pick} edit={edit}/>}
  </section>
}

export function Bounds({t,e}:{t:T;e:Effective}){
  const l=labels(t)
  return <>
    <div className="ia-kpis">
      <div><small>{l.front}</small><strong>{l.fronts[e.front]}</strong></div>
      <div><small>{l.methods}</small><strong>{e.methods.map(m=>l.methodsList[m]).join(', ')||'—'}</strong></div>
      <div><small>{l.device}</small><strong>{e.requiresProof?t('Підтверджений','Подтверждённое','Approved','מאושר'):t('Будь-який','Любое','Any','כל מכשיר')}</strong></div>
      <div><small>{t('Записи','Записи','Records','רשומות')}</small><strong>{e.scope==='mine'?l.mine:l.baseline}</strong></div>
    </div>
    {e.blocked&&<div className="ep-notice">{e.blocked==='device'?t('Потрібен підтверджений браузер','Нужен подтверждённый браузер','Approved browser required','נדרש דפדפן מאושר'):e.blocked==='conflict'?
      t('Немає спільного способу входу','Нет общего способа входа','No shared sign-in method','אין שיטת כניסה משותפת'):e.blocked==='method'?
      t('Оберіть дозволений спосіб входу','Используйте разрешённый способ','Use an allowed method','יש לבחור שיטת כניסה אחרת'):l.disabled}</div>}
    {e.conflict&&<div className="ep-notice">{t('Категорії задають різні інтерфейси. Діє «Фокус».','Конфликт категорий. Действует «Фокус».','Categories disagree. Focus applies.','קיים הבדל בין קטגוריות. מצב מיקוד פעיל.')}</div>}
  </>
}
function Person({t,data,user,device,edit,pick,install}:{t:T;install?:Props['install'];data:Catalog;user:User;device?:string;edit:Props['edit'];pick:Props['pick']}){
  const l=labels(t),names=sections(t)
  const d=data.devices.find(v=>v.id===device&&v.member===user.id),id=user.id,owner=id==='@owner'
  const ref:TargetRef=d?{target:'device',id:d.id}:{target:'member',id}
  const e=calculate(data,user,d?.id),rules=applies(data,user,d?.id)
  const pending=d?.status==='pending'
  const groups=data.groups.filter(g=>g.members.includes(id))
  const selected=rules.filter(r=>r.rule.mode==='selected')
  function reason(f:typeof features[number]){
    if(e.mode==='blocked')return l.disabled
    if(!data.active.includes(f))return t('Не встановлено','Не установлено','Not installed','לא מותקן')
    const due=selected.filter(r=>r.rule.rights[f]===e.rights[f])
    if(e.rights[f]===0&&due.length===0)return t('Межа ролі або даних','Роль или данные','Role or data limit','מגבלת תפקיד או נתונים')
    return due.length?due.map(r=>refName(r,data,t)).join(', '):l.baseline
  }
  return <section className="ep-stack ia-outcome">
    <div className="ep-between"><div className="ep-row">
      <h3>{refName({target:'member',id},data,t)} {d&&<>· {d.name}</>}</h3><span className="ep-tag">{l.mode[e.mode]}</span></div>
      <div className="ep-row">
        {d&&<Btn quiet onClick={()=>pick(id)}>{l.user}</Btn>}
        {!owner&&!d&&install&&<Btn quiet data-iam-kit="person" onClick={()=>install({recipient:id})}><Bot size={15}/>
          {t('Додати агента','Добавить агента','Add agent','הוספת סוכן')}</Btn>}
        {!owner&&!d&&<Btn quiet onClick={()=>edit({...ref,mode:'signOut'})}>{l.signOut}</Btn>}
        {d&&d.status!=='revoked'&&<Btn quiet onClick={()=>edit({...ref,mode:'revoke'})}>{l.revoke}</Btn>}
        {(!owner||!!d)&&d?.status!=='revoked'&&<Btn primary onClick={()=>edit({...ref,mode:pending?'approve':'rule'})}>
          <Fingerprint size={15}/>{pending?l.authorize:d?l.front+' · '+l.permissions:l.permissions}</Btn>}
      </div>
    </div>
    <div className="ep-row ia-via">
      <Btn quiet onClick={()=>{if(!owner)edit({mode:'rule',target:'role',id:user.role})}} disabled={owner}><BadgeCheck size={15}/>{role(t,user.role)}</Btn>
      {groups.map(g=><Btn key={g.id} quiet onClick={()=>edit({mode:'rule',target:'group',id:g.id})}><Folder size={14}/>{g.name}</Btn>)}
      {user.roles.map(r=><span key={r.id} className="ep-tag">Studio · {r.name}</span>)}
      {d&&!pending&&<code dir="ltr">{d.code}</code>}
    </div>
    {pending?<div className="ep-hint">{t('Звірте код із людиною перед наданням доступу.','Сверьте код с человеком до выдачи доступа.','Compare the code with the person before approval.','יש לאמת את הקוד עם העובד לפני אישור.')}</div>:
      <><Bounds t={t} e={e}/>
      <div className="ep-row"><small>{t('Правила, що діють','Действующие правила','Applied rules','כללים פעילים')} · {rules.length}</small>
        {rules.map(r=><button type="button" className="ep-link" key={r.target+r.id} onClick={()=>edit({...r,mode:'rule'})}>{refName(r,data,t)}</button>)}
      </div>
      {e.mode==='selected'&&<>
        <div className="ia-caps">{features.map(f=><div key={f}><span>{names[f]}</span>
          <b data-level={e.rights[f]}>{l.levels[e.rights[f]]}</b><small>{reason(f)}</small></div>)}</div>
        <div className="ep-row">{fields.map(f=><span className="ep-tag" data-state={e.fields.includes(f)?'active':'paused'} key={f}>
          {l.fields[f]} · {e.fields.includes(f)?l.levels[1]:l.levels[0]}</span>)}</div>
      </>}
      </>}
  </section>
}
