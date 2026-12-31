import {useWorkspaceStamp} from '../chat/clock'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {BadgeCheck,Bot,Clock3,Fingerprint,FolderPlus,GitFork,History,Layers3,LoaderCircle,Monitor,Network,RefreshCw,Search,Shield,Trash2,UsersRound} from 'lucide-react'
import {words,type Language} from '../../../lib/journey'
import {calculate,positions,sameTarget} from '../../../lib/identity/access'
import type {AgentAudience} from '../../../lib/agents/catalog'
import type {Page as Destination} from '../../../lib/team-navigation'
import {api,jsonBody} from '../../api'
import {AddBrowser,Btn,Icon,MyProfile,Panel} from './controls'
import {labels,problem,refName,role,type Catalog,type Editor,type T,type TargetRef} from './labels'
import {endpoint,recognize,type BrowserResult} from './browser'
import {Tree,Bounds} from './Network'
import {PolicyForm,Audience} from './Policy'
import '../enterprise/enterprise.css'
import './identity.css'

type Props={locale:Language;open:(href:string)=>void;pages:Destination[];install?:(audience:AgentAudience)=>void}
type Tab='network'|'groups'|'rules'|'devices'|'history'
const all:TargetRef={target:'all',id:'*'}
const groupRef=(id:string)=>({id,target:'group' as const})
function actionName(t:T,action:string){
  const l=labels(t)
  const verbs:Record<string,string>={approve:l.authorize,revoke:l.revoke,request:l.request,enroll:l.request,signOut:l.signOut,
    restore:t('Скинуто довіру після відновлення','Доверие сброшено после восстановления','Trust reset on restore','האימות אופס בשחזור'),
    reset:t('Знято правило','Правило снято','Rule removed','כלל הוסר'),set:t('Змінено правило','Правило изменено','Rule saved','כלל נשמר'),
    edit:t('Змінено категорію','Категория обновлена','Category updated','קטגוריה עודכנה'),remove:l.remove,create:l.newGroup}
  return verbs[action]??action
}
export default function AccessMap({locale,open,pages,install}:Props){
  const date=useWorkspaceStamp(locale)
  const t=useMemo(()=>words(locale),[locale]),l=labels(t)
  const [data,set]=useState<Catalog>(),[me,identify]=useState<BrowserResult|null>()
  const [tab,go]=useState<Tab>('network'),[find,search]=useState('')
  const [filter,scope]=useState<TargetRef>(),[person,pick]=useState(''),[device,browser]=useState('')
  const [editor,modal]=useState<Editor>(),[enroll,ask]=useState(false),[busy,lock]=useState(false)
  const [error,fail]=useState(''),[message,say]=useState('')
  const sequence=useRef(0),working=useRef(false),pending=useRef<{raw:string;id:string}|undefined>(undefined)
  const reload=useCallback(async()=>{
    const n=++sequence.current
    try{
      const session=await recognize()
      if(n!==sequence.current)return
      identify(session)
      if(!session?.owner){set(undefined);return}
      const record=await api<Catalog>(endpoint+'?view=directory',{cache:'no-store'})
      if(n!==sequence.current)return
      set(before=>before?.revision===record.revision?before:record)
      fail('')
    }catch(err){
      if(n!==sequence.current)return
      if([401,403].includes((err as {status:number}).status)){identify(null);set(undefined)}
      fail(problem(t,err))
    }
  },[t])
  useEffect(()=>{
    if(editor||enroll)return
    void reload()
    const timer=setInterval(()=>{if(!document.hidden)void reload()},14000)
    return ()=>{++sequence.current;clearInterval(timer)}
  },[reload,editor,enroll])
  useEffect(()=>{
    if(message){const h=setTimeout(()=>say(''),3400);return ()=>clearTimeout(h)}
  },[message])
  function choose(key:string,screen=''){pick(key);browser(screen)}
  function show(next:Tab,filter?:TargetRef){
    search('');scope(filter);choose('');go(next)
  }
  function edit(r:Editor){fail('');pending.current=undefined;modal(r)}
  async function save(change:object){
    if(!data||working.current)return
    working.current=true;lock(true);fail('')
    const record={...change,revision:data.revision},raw=JSON.stringify(record)
    if(pending.current?.raw!==raw)pending.current={raw,id:crypto.randomUUID()}
    try{
      const result=await api<{id:string}>(endpoint,{method:'POST',...jsonBody({...record,requestId:pending.current.id})})
      modal(undefined)
      pending.current=undefined
      say(t('Зміни збережено','Сохранено','Changes saved','השינויים נשמרו'))
      if(editor?.mode==='group')show('groups')
      if(editor?.mode==='remove')show('groups')
      if(editor?.mode==='approve')show('devices')
      if(editor?.mode==='rule'&&editor.target==='device'&&result.id===me?.device?.id)
        window.dispatchEvent(new Event('bos:access-changed'))
      await reload()
    }catch(err){fail(problem(t,err))}finally{lock(false);working.current=false}
  }
  function failed(){return <div className="ep-notice" role="alert">{error||t('Потрібно увійти','Войдите','Sign in required','נדרשת כניסה')}
    <Btn onClick={reload}><RefreshCw size={14}/>{l.check}</Btn></div>}
  function landing(){
    if(!me)return me===null||error?failed():<div className="ep-wait"><LoaderCircle size={18} className="ep-spin"/></div>
    const add=<AddBrowser t={t} me={me} refresh={reload} done={v=>{identify(v);ask(false);void reload()}}/>
    if(!me.owner)return <section className="ep-stack">
      <div className="ep-between"><h2><Fingerprint size={20}/>{me.user}</h2><MyProfile me={me} t={t}/></div>
      <Bounds t={t} e={me.policy}/>
      {add}
    </section>
    if(!data)return error?failed():<div className="ep-wait"><LoaderCircle size={18} className="ep-spin"/></div>
    const active=data!,count=active.devices.filter(d=>d.status==='pending').length
    const nav=[
      ['network',Network,t('Зв’язки','Связи','Relationships','קשרים')],
      ['groups',Layers3,l.groups],
      ['rules',Shield,l.rules],
      ['devices',Monitor,l.devices],
      ['history',History,t('Журнал','Журнал','History','יומן')]
    ] as const
    function line(ref:TargetRef){
      const size=Audience({data:active,scope:ref}).length
      const settings=active.rules.find(r=>sameTarget(ref,r))?.rule
      const title=refName(ref,active,t)
      return <div key={ref.target+ref.id} className="ia-entry">
        <button type="button" className="ia-entry-label" onClick={()=>show('network',ref)}><span className="ia-avatar">
          {ref.target==='role'?<BadgeCheck size={18}/>:ref.target==='group'?<Layers3 size={18}/>:<UsersRound size={18}/>}</span>
          <span><strong dir="auto">{title}</strong><small>{l.team} · {size}</small></span></button>
        <span className="ep-tag" data-state={settings?'active':'default'}>{settings?l.mode[settings.mode]+' · '+l.fronts[settings.front]:l.baseline}</span>
        <div className="ep-end">
          {!!size&&install&&(ref.target==='group'||ref.target==='role')&&<Btn quiet data-iam-kit={ref.target}
            onClick={()=>install(ref.target==='group'?{group:ref.id}:{position:ref.id})}><Bot size={15}/>{t('Агенти','Агенты','Agents','סוכנים')}</Btn>}
          {ref.target==='group'&&<Btn quiet onClick={()=>edit({...ref,mode:'group'})}>{l.team}</Btn>}
          <Btn data-iam={'rule-'+ref.id} onClick={()=>edit({...ref,mode:'rule'})}><Shield size={14}/>{l.rules}</Btn>
          {ref.target==='group'&&<Icon quiet title={l.remove+' · '+title} onClick={()=>edit({...ref,mode:'remove'})}><Trash2 size={15}/></Icon>}
        </div>
      </div>
    }
    const shown=active.users.filter(u=>active.devices.some(d=>d.member===u.id))
    const list=active.devices.filter(d=>shown.some(u=>u.id===d.member))
    return <>
      <div className="ep-between ia-header">
        <div className="ia-tabs" aria-label={l.permissions}>{nav.map(([key,Symbol,label])=><button type="button" data-iam={key}
          aria-pressed={tab===key} key={key} onClick={()=>show(key)}><Symbol size={15}/>{label}
          {key==='devices'&&!!count&&<bdi>{count}</bdi>}</button>)}</div>
        <div className="ep-row">
          <Icon quiet title={l.check} onClick={reload}><RefreshCw size={16}/></Icon>
          {tab==='network'&&pages.some(p=>p.id==='processStudio')&&<Btn quiet onClick={()=>open('/crm?view=processStudio&start=organization')}><GitFork size={15}/>Studio</Btn>}
          {tab==='devices'&&!me.device&&<Btn primary onClick={()=>ask(true)}><Fingerprint size={15}/>{l.request}</Btn>}
          {['network','groups'].includes(tab)&&<Btn primary data-iam="new" onClick={()=>edit({...groupRef(''),mode:'group'})}><FolderPlus size={16}/>{l.newGroup}</Btn>}
        </div>
      </div>
      {error&&!editor&&failed()}
      {tab==='network'?<>
        <div className="ep-between"><div className="ia-search"><Search size={16}/>
          <input type="search" value={find} onChange={e=>{search(e.target.value);choose('')}} placeholder={l.find} aria-label={l.find}/></div>
          <div className="ep-row"><Btn quiet onClick={()=>edit({...all,mode:'rule'})}><Shield size={15}/>{l.all}</Btn>
          {!!count&&<Btn onClick={()=>show('devices')}><Clock3 size={15}/>{l.status.pending} · {count}</Btn>}</div>
        </div>
        <Tree t={t} data={active} filter={filter} scope={ref=>show('network',ref)} pick={choose} query={find} keyId={person} edit={edit} device={device} install={install}/>
      </>:tab==='groups'?<>
        <div className="ep-between"><h3>{l.groups} · {active.groups.length}</h3>
        <p>{t('Людина може бути в кількох категоріях. Спільними залишаться найвужчі права.',
          'Если у человека несколько категорий, действуют самые узкие права.',
          'People can belong to several categories. Only shared permissions remain.',
          'ניתן להשתייך למספר קטגוריות. רק הרשאות חופפות נותרות.')}</p></div>
        {active.groups.length?<section className="ia-list">{active.groups.map(g=>line(groupRef(g.id)))}</section>:
          <div className="ep-empty"><Layers3 size={22}/><strong>{t('Об’єднайте людей зі спільними потребами','Сгруппируйте людей по доступу','Group people who need the same access','ארגון לפי גישה נדרשת')}</strong>
            <p>{t('Наприклад, партнери з читанням власних завдань.','Например, партнёры с чтением своих задач.','For example, partners who may only read their tasks.','לדוגמה, שותפים שקוראים את המשימות שלהם.')}</p></div>}
      </>:tab==='rules'?<>
        <p>{t('Права діють разом. Інтерфейс обирається від загального до конкретного. Пріоритет має браузер, потім людина, категорія й роль.',
          'Права пересекаются. Интерфейс выбирается по приоритету браузера, сотрудника, категории и роли.',
          'Permissions intersect. Browser layout takes precedence, then person, category and role.',
          'ההרשאות מצטברות כמגבלות. קדימות התצוגה היא דפדפן, עובד, קטגוריה ותפקיד.')}</p>
        <section className="ia-list">{line(all)}{positions.map(id=>line({id,target:'role'}))}</section>
        {active.rules.some(r=>r.target==='member'||r.target==='device')&&<section className="ia-list">
          {active.rules.filter(r=>r.target==='member'||r.target==='device').map(r=>line(r))}</section>}
      </>:tab==='devices'?<>
        <div className="ep-between"><h3>{l.browsers} · {list.length}</h3><MyProfile me={me} t={t}/></div>
        {list.length?<section className="ia-list">{[...list].sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')).map(d=>{
          const u=active.users.find(u=>u.id===d.member)!
          return <div className="ia-entry" key={d.id}>
            <button type="button" className="ia-entry-label" onClick={()=>{show('network');choose(u.id,d.id)}}>
              <span className="ia-avatar"><Monitor size={17}/></span>
              <span><strong dir="auto">{d.name}</strong><small>{refName({target:'member',id:d.member},active,t)} · {date(new Date(d.last))}</small></span>
            </button>
            <span className="ep-tag" data-state={d.status==='approved'?'active':d.status==='pending'?'paused':''}>
              {l.status[d.status]}{d.status==='approved'?' · '+l.fronts[calculate(active,u,d.id).front]:''}</span>
            <div className="ep-end">
              {d.status!=='revoked'&&<Btn quiet onClick={()=>edit({mode:'revoke',target:'device',id:d.id})}>{l.revoke}</Btn>}
              {d.status!=='revoked'&&<Btn primary={d.status==='pending'} onClick={()=>edit({target:'device',mode:d.status==='pending'?'approve':'rule',id:d.id})}>
                {d.status==='pending'?l.authorize:l.front}</Btn>}
              {d.status==='revoked'&&active.rules.some(r=>r.target==='device'&&r.id===d.id)&&<Btn
                onClick={()=>edit({target:'device',mode:'rule',id:d.id})}>{l.rules}</Btn>}
            </div>
          </div>
        })}</section>:<div className="ep-empty"><Monitor size={21}/><strong>{t('Додайте перший браузер','Добавьте браузер','Pair your first browser','הוספת דפדפן ראשון')}</strong>
          <p>{t('Учасники додають браузер у своїй карті доступу. Тут ви підтверджуєте запити й задаєте вигляд для кожного пристрою.',
            'Запросы от участников появятся здесь.','Teammates pair browsers in their access map. Approve here and choose their layout.',
            'אשרו בקשות ממשתמשים ובחרו תצוגה.')}</p></div>}
      </>:<section className="ia-list">{active.history.length?active.history.map(h=><div key={h.seq} className="ia-entry">
        <div><small>{date(new Date(h.at))} · {refName({target:'member',id:h.member},active,t)}</small>
        <strong>{actionName(t,h.action)}</strong></div><bdi>{refName(h,active,t)}</bdi>
        <small>#{h.seq}</small></div>):<p className="ep-empty">{t('Змін ще немає','Нет изменений','No changes yet','אין שינויים')}</p>}</section>}
      {editor&&<PolicyForm t={t} editor={editor} close={()=>{modal(undefined);fail('')}} data={active} busy={busy} save={save} error={error}/>}
      {enroll&&<Panel t={t} title={l.request} close={()=>ask(false)}>{add}</Panel>}
      {message&&<div className="ep-toast" role="status">{message}</div>}
    </>
  }
  return <section className="ep ia" dir={locale==='he'?'rtl':'ltr'} data-bos="access-map">{landing()}</section>
}
