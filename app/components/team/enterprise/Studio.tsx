import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Archive,BookOpen,Check,ChevronDown,ChevronLeft,ClipboardList,Copy,FileClock,FolderOpen,GitFork,History,Layers,LoaderCircle,MessageSquare,Network,Play,Plus,Redo2,RefreshCw,Save,Send,ShieldCheck,SlidersHorizontal,Undo2,Upload,X} from 'lucide-react'
import {cycles,isChoice,approvals,type Step,type Verb,type TestInput} from '../../../lib/enterprise/graph'
import type {RoleNode} from '../../../lib/enterprise/organization'
import {useDraftGuard} from '../tools'
import {read,route,clean,type Diagram,type Design,type Kind,type Sample,type Mutation,type Drawing} from './model'
import {cyclesFor,symbols} from './labels'
import {Btn,Icon,Tag,Pending,Sheet,code,useApp,Empty} from './shared'
import {Stage} from './Canvas'
import {ReadBlock,StepEditor,RoleEditor,Warnings,PickEntry} from './Inspector'
import {Trials} from './Trials'
import {add,arrange,create,first,isRole,nodes,normalize,patch,remove,refFor,checkDesign,type Link,type Block} from './drawing'
import './studio.css'

type Selection={kind:Kind;id?:string;copy?:Diagram}
type Panel='step'|'trial'|'versions'|'notes'|'settings'
type Menu='folders'|'create'|'publish'|'submit'|'withdraw'|'return'|'archive'
const byState=(r:Drawing)=>r.version===r.live?'live':r.submitted===r.version?'submitted':'draft'
export function Studio({initial,kind}:{initial:string|null;kind:string|null}){
  const {home,t}=useApp()
  const [selection,set]=useState<Selection>(()=>{
    const entry=home.designs.find(d=>d.id===initial)??(!kind&&home.designs[0])
    if(entry)return {kind:entry.kind,id:entry.id}
    return {kind:kind==='organization'&&home.owner?'organization':cycles.find(c=>c===kind)??'funnel'}
  })
  const [key,reset]=useState(0)
  if(!home.canDesign)return <Empty heading={t('Studio недоступна для цієї ролі','Studio недоступна для этой роли','Your role does not include Studio','לתפקיד אין גישה ל-Studio')}/>
  return <Editor key={key} initial={selection} change={s=>{set(s);reset(k=>k+1)}}/>
}
function Editor({initial,change}:{initial:Selection;change:(s:Selection)=>void}){
  const {home,t,busy,post,clear,fail,epoch,stamp,view,open,has}=useApp()
  const [doc,store]=useState<Design>()
  const [id,identify]=useState(initial.id)
  const [error,setError]=useState(''),[loading,wait]=useState(!!id)
  const [body,draw]=useState<Diagram>(()=>initial.copy??create(initial.kind,t))
  const [edited,mark]=useState(!!initial.copy)
  const [selected,highlight]=useState(first(body)??'')
  const [active,pick]=useState<number>()
  const [currency,denominate]=useState('USD')
  const [full,expand]=useState(false),[panel,show]=useState<Panel>('step'),[menu,modal]=useState<Menu>()
  const [port,link]=useState<Link|null>(null),[fit,focus]=useState(0)
  const [replay,start]=useState(0),[moment,advance]=useState(0)
  const [note,write]=useState('')
  const [stale,conflict]=useState(false)
  const [undo,prior]=useState<Diagram[]>([]),[redo,later]=useState<Diagram[]>([])
  const guard=useRef(false),dirty=useRef(edited)
  dirty.current=edited
  useDraftGuard(edited||!!note.trim()||busy)
  const org=body.cycle==='organization'
  const head=!doc||!doc.mine||doc.versions[0]?.version===doc.version
  const author=!home.limits||home.limits.studio===2
  const writable=author&&(!doc||doc.mine&&head)
  const shared=!!doc&&(doc.mine||home.owner&&doc.submitted===doc.version)
  const readOnly=!writable||busy||stale
  const all=nodes(body),node=all.find(n=>n.id===selected)
  const listing=home.designs.find(d=>d.id===id)
  const passed=doc?.tests.some(s=>s.result.state==='completed'&&s.current)&&!edited
  const test=edited?undefined:doc?.tests.find(s=>s.id===active)??doc?.tests[0]
  const trace=test&&'trace' in test.result?test.result.trace:[]
  const check=checkDesign(body,home)
  const issues=check.issues
  const ok=!!body.title.trim()&&all.every(n=>n.title.trim())
  const copy=cyclesFor(t)
  const canLaunch=listing?.canStart&&doc?.live===doc?.version&&!edited
  const title=t('Зберегти','Сохранить','Save','שמירה')
  const status=doc?.live&&doc.version===doc.live?'live':doc?.submitted&&doc.version===doc.submitted?'submitted':'draft'
  const titleFor:Record<Menu,string>={
    folders:t('Мої схеми та публікації','Мои схемы и публикации','Diagrams & releases','תרשימים ופרסומים'),
    create:t('Нова схема','Новая схема','New diagram','תרשים חדש'),
    publish:t('Опублікувати','Опубликовать','Publish','פרסום'),
    submit:t('На розгляд','На проверку','Submit for review','שליחה לבדיקה'),
    archive:t('Архівувати','В архив','Archive','להעביר לארכיון'),
    return:t('На доопрацювання','На доработку','Return for edits','החזרה לעריכה'),
    withdraw:doc?.submitted?t('Відкликати','Отозвать','Withdraw','משיכה'):t('Зняти з публікації','Снять с публикации','Unpublish','ביטול פרסום')
  }
  function ask(){return !(edited||note.trim())||window.confirm(t('Вийти без збереження?','Выйти без сохранения?','Discard unsaved work?','לצאת ללא שמירה?'))}
  function choose(s:Selection){if(!busy&&ask()){clear();change(s)}}
  const picked=(s:Drawing)=>choose({kind:s.kind,id:s.id})
  function apply(d:Design,reset=true){
    store(d);identify(d.id);conflict(false)
    if(reset){
      draw(d.body);highlight(first(d.body)??'');prior([]);later([]);focus(n=>n+1)
      link(null);pick(undefined);denominate(d.tests[0]?.input.currency??'USD')
    }
    dirty.current=false;mark(false);setError('');wait(false)
  }
  async function load(key:string,v?:number,signal?:AbortSignal,background=false){
    try{
      const data=await read<Design>(route('design',{id:key,version:v}),signal)
      if(signal?.aborted)return
      if(background&&dirty.current){
        if(doc&&doc.revision!==data.revision)conflict(true)
        return
      }
      apply(data,!background||doc?.version!==data.version)
    }catch(e){
      if(signal?.aborted)return
      if(!background||['access_denied','not_available','sign_in'].includes(code(e)))setError(code(e))
      else fail(code(e))
    }
  }
  useEffect(()=>{
    if(!id)return
    const request=new AbortController()
    if(!guard.current)void load(id,head?undefined:doc?.version,request.signal,!!doc)
    return ()=>request.abort()
  },[id,epoch])
  useEffect(()=>{
    if(!trace.length){advance(0);return}
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){advance(trace.length);return}
    let current=1
    advance(1)
    const timer=setInterval(()=>{advance(++current);if(current>=trace.length)clearInterval(timer)},Math.min(460,7000/trace.length))
    return ()=>clearInterval(timer)
  },[test?.id,replay])
  useEffect(()=>{
    if(!full)return
    const exit=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!menu&&!port)expand(false)}
    window.addEventListener('keydown',exit)
    return ()=>window.removeEventListener('keydown',exit)
  },[full,menu,port])
  function edit(next:Diagram,id?:string,merge=false){
    if(readOnly||guard.current)return
    if(!merge)prior(old=>[...old.slice(-49),body])
    later([]);draw(next);mark(true);if(id!==undefined)highlight(id)
  }
  function travel(which:'undo'|'redo'){
    const list=which==='undo'?undo:redo
    const next=list.at(-1)
    if(!next||readOnly)return
    if(which==='undo'){prior(list.slice(0,-1));later([...redo,body])}
    else{prior([...undo,body]);later(list.slice(0,-1))}
    draw(next);mark(JSON.stringify(next)!==JSON.stringify(doc?.body));link(null)
    if(!nodes(next).some(n=>n.id===selected))highlight(first(next)??'')
  }
  function select(step:string){
    if(port){
      if(port.id!==step){
        if(port.port==='parent'||port.port==='inherits')edit(patch(body,step,{[port.port]:port.id}),step)
        else edit(patch(body,port.id,{[port.port]:step}),port.id)
      }
      link(null);show('step');return
    }
    highlight(step);show('step')
  }
  function append(op:Verb){
    const next=add(body,node?.id,op,t)
    edit(next.body,next.id);link(null);show('step');focus(n=>n+1)
  }
  function del(n:Block){
    const result=remove(body,n)
    edit(result,first(result)??'');link(null)
  }
  async function persist(){
    if(doc&&!edited)return {id:doc.id,revision:doc.revision}
    if(!ok||readOnly)return
    const payload=normalize(body)
    const saved=await post({action:'save',body:payload,id:id??null,revision:doc?.revision??0},
      t('Версію збережено','Версия сохранена','Version saved','הגרסה נשמרה'))
    if(!saved)return
    identify(saved.id)
    return {id:saved.id,revision:saved.revision!}
  }
  async function act(action:string,params:Record<string,unknown>={}){
    if(guard.current||busy||loading||stale||!author)return
    guard.current=true
    try{
      const ref=await persist()
      if(!ref)return
      if(action!=='save'){
        const res=await post({action,...ref,...params},action==='simulate'?
          t('Симуляцію записано','Тест записан','Simulation saved','ההדמיה נשמרה'):t('Зміни збережено','Изменения сохранены','Changes saved','השינויים נשמרו'))
        if(!res){
          if(!doc||edited)await load(ref.id)
          return
        }
        if(action==='note')write('')
        if(action==='archive'||action==='return'){clear();change({kind:'funnel'});return}
        if(action==='withdraw'&&!doc?.mine){clear();change({kind:'funnel'});return}
        if(action==='simulate'){pick(res.seq);show('trial');start(n=>n+1)}
      }
      modal(undefined)
      const next=await read<Design>(route('design',{id:ref.id}))
      apply(next,false)
      if(edited)draw(next.body)
      if(action==='publish'&&!next.mine)show('step')
    }catch(e){fail(code(e))}finally{guard.current=false}
  }
  function testNow(input:TestInput|Record<string,never>){void act('simulate',{input})}
  function copyDrawing(d:Diagram){
    choose({kind:d.cycle,copy:{...d,title:(d.title+' · '+t('копія','копия','copy','העתק')).slice(0,96)}})
  }
  async function inspectVersion(v:number){
    if(!id||!ask()||busy)return
    clear();write('');wait(true)
    await load(id,v)
  }
  function askAction(which:Menu){clear();modal(which)}
  const panels=[
    ['step',t('Блок','Блок','Block','בלוק'),SlidersHorizontal,true],
    ['trial',t('Тест','Тест','Test','בדיקה'),Play,(!doc||shared)&&head],
    ['versions',t('Версії','Версии','Versions','גרסאות'),FileClock,!!doc?.mine],
    ['notes',t('Нотатки','Заметки','Notes','הערות'),MessageSquare,shared&&head],
    ['settings',t('Схема','Схема','Diagram','תרשים'),GitFork,true]
  ] as const
  if(error)return <div className="ep-stack"><Pending error={error}/><Btn onClick={()=>change({kind:'funnel'})}>Studio</Btn></div>
  if(loading)return <Pending/>
  return <div className={'ep-editor'+(full?' ep-max':'')} aria-busy={busy}>
    <header className="ep-toolbar">
      <div className="ep-row">
        {has('erp')&&<Btn quiet onClick={()=>open('erp')}><ChevronLeft size={16} className="ep-direction"/>ERP</Btn>}
        <h1>Studio</h1>
        <Btn onClick={()=>askAction('folders')}><FolderOpen size={16}/>{home.designs.length}<ChevronDown size={14}/></Btn>
        {author&&<Btn onClick={()=>askAction('create')}><Plus size={16}/>{t('Створити','Создать','New','חדש')}</Btn>}
      </div>
      <div className="ep-row">
        {busy&&<LoaderCircle className="ep-spin" size={17}/>}
        {writable&&<Btn onClick={()=>void act('save')} disabled={busy||stale||!ok||!!doc&&!edited}>
          <Save size={16}/>{title}</Btn>}
        {head&&(shared||!doc)&&<Btn primary={panel!=='trial'&&!passed} disabled={busy||stale} onClick={()=>show('trial')}>
          <Play size={15}/>{t('Симуляція','Симуляция','Simulate','הדמיה')}</Btn>}
        {author&&passed&&shared&&head&&doc?.live!==doc?.version&&(home.owner||!doc?.submitted)&&
          <Btn primary disabled={busy} onClick={()=>askAction(home.owner?'publish':'submit')}><Upload size={15}/>{titleFor[home.owner?'publish':'submit']}</Btn>}
        {!doc?.mine&&!!doc?.submitted&&home.owner&&<Btn onClick={()=>askAction('return')}>{titleFor.return}</Btn>}
        {canLaunch&&<Btn primary onClick={()=>open('erp',{launch:doc!.id})}><Play size={15}/>{t('Почати процес','Запустить процесс','Start process','התחלת תהליך')}</Btn>}
      </div>
    </header>
    {stale&&<div className="ep-row ep-notice" role="alert">{t('З’явилася нова версія. Чернетка збережена на екрані.',
      'Версия обновлена. Ваши правки на экране.','Another session saved a version. Your edits are still on screen.','גרסה חדשה נשמרה. העריכות עדיין על המסך.')}
      <Btn onClick={()=>copyDrawing(body)}>{t('Створити копію','Создать копию','Make a copy','יצירת עותק')}</Btn>
      <Btn onClick={()=>choose({kind:body.cycle,id})}><RefreshCw size={14}/>{t('Перечитати','Обновить','Reload','רענון')}</Btn></div>}
    <div className="ep-builder">
      <section className="ep-draft" aria-label="Studio">
        <div className="ep-titleline">
          <div className="ep-row"><input dir="auto" maxLength={96} required aria-label={t('Назва схеми','Название схемы','Diagram name','שם תרשים')}
            value={body.title} readOnly={readOnly} onChange={e=>edit({...body,title:e.target.value})}/>
            <Tag value={edited?'draft':status}/>{doc&&<small>v{doc.version}{edited?' *':''}</small>}</div>
          <div className="ep-row">
            <Icon quiet disabled={!undo.length||readOnly} onClick={()=>travel('undo')} title={t('Скасувати зміну','Отменить','Undo','ביטול')}><Undo2 size={16}/></Icon>
            <Icon quiet disabled={!redo.length||readOnly} onClick={()=>travel('redo')} title={t('Повторити зміну','Повторить','Redo','שחזור')}><Redo2 size={16}/></Icon>
            <Icon quiet disabled={readOnly} onClick={()=>{edit(arrange(body));focus(n=>n+1)}} title={t('Впорядкувати','Выровнять','Arrange','סידור')}><Layers size={16}/></Icon>
          </div>
        </div>
        <Stage body={body} selected={selected} select={select} readOnly={readOnly} port={port}
          arm={p=>link(p?.id===port?.id&&p?.port===port?.port?null:p)}
          move={(id,pos)=>edit(patch(body,id,pos),id)} errors={issues.map(refFor).filter((s):s is string=>!!s)}
          trace={trace.slice(0,moment)} cursor={moment>0&&moment<trace.length?trace[moment-1]?.step:undefined}
          fit={fit} fullscreen={full} toggleFull={()=>expand(!full)}/>
        <footer className="ep-canvas-footer">
          <Btn quiet onClick={()=>show('settings')}><span className={'ep-dot'+(issues.length?' warn':'')}/>{issues.length?
            t('Перевірити','Проверить','Check','בדיקה')+' · '+issues.length:
            t('Схема зв’язна','Схема связана','Connected','מקושר')} · {all.length}</Btn>
          {!readOnly&&<PickEntry body={body} add={append}/>}
          {!head&&doc?.mine&&<Btn onClick={()=>inspectVersion(doc.versions[0].version)}>{t('Поточна версія','Текущая версия','Latest version','גרסה נוכחית')}</Btn>}
        </footer>
      </section>
      <aside className="ep-inspector">
        <nav className="ep-modes" aria-label={t('Редагування','Правка','Editor','עריכה')}>{panels.map(([key,label,Symbol,visible])=>visible&&
          <button type="button" key={key} aria-pressed={key===panel} onClick={()=>show(key)} title={label}><Symbol size={15}/>{label}</button>)}</nav>
        <div className="ep-controls" key={panel+ (panel==='step'?selected:'')}>
          {panel==='step'&&<>
            {port&&<p className="ep-hint">{t('Оберіть блок на полі або скасуйте зв’язок клавішею Esc.','Выберите блок или нажмите Esc.','Pick the target block or press Esc to cancel.','בחרו יעד או לחצו Esc.')}</p>}
            {node&&writable?<fieldset className="ep-stack" disabled={readOnly}>
              {isRole(node)&&body.cycle==='organization'?<RoleEditor r={node} body={body} save={patchData=>edit(patch(body,node.id,patchData))} remove={()=>del(node)}/>:
               !isRole(node)&&body.cycle!=='organization'?<StepEditor s={node} body={body} currency={currency} save={patchData=>edit(patch(body,node.id,patchData))}
                start={()=>edit({...body,start:node.id})} remove={()=>del(node)}/>:null}
            </fieldset>:node?<ReadBlock id={node.id} body={body} select={select}/>:<p>{t('Додайте блок або оберіть його на полі.','Добавьте или выберите блок.','Add or select a block.','הוסיפו בלוק או בחרו בו.')}</p>}
            <Warnings body={body} issues={issues} select={select}/>
          </>}
          {panel==='trial'&&<Trials key={id??'new'} body={body} active={test} data={edited?[]:doc?.tests??[]} simulate={testNow}
            pick={sample=>pick(sample.id)} select={select} currency={currency} setCurrency={denominate} editable={author&&head&&(shared||!doc)&&!stale&&ok} replay={()=>start(n=>n+1)}/>}
          {panel==='settings'&&<>
            <strong>{copy[body.cycle]}</strong>
            <label>{t('Мета схеми','Цель схемы','Purpose','מטרה')}<textarea maxLength={500} dir="auto" rows={3}
              value={body.summary} disabled={readOnly} onChange={e=>edit({...body,summary:e.target.value})}/></label>
            <Warnings body={body} issues={issues} select={select}/>
            {all.map((n,i)=><Btn quiet key={n.id} onClick={()=>select(n.id)}>{i+1} · <bdi>{n.title}</bdi></Btn>)}
            {body.cycle==='funnel'&&home.hasFunnels&&has('studio')&&<Btn onClick={()=>open('studio')}>{t('Лендинги й форми','Лендинги и формы','Pages & forms','דפים וטפסים')}</Btn>}
            {author&&doc&&!org&&<Btn onClick={()=>copyDrawing(body)}><Copy size={14}/>{t('Зробити копію','Создать копию','Duplicate','שכפול')}</Btn>}
            {author&&doc&&head&&!edited&&((doc.submitted&&doc.mine)||home.owner&&doc.live&&!org&&!doc.submitted)&&<Btn onClick={()=>askAction('withdraw')}>{titleFor.withdraw}</Btn>}
            {author&&doc?.mine&&!doc.live&&!doc.submitted&&head&&!edited&&<Btn danger onClick={()=>askAction('archive')}><Archive size={15}/>{titleFor.archive}</Btn>}
          </>}
          {panel==='versions'&&doc?.mine&&<>
            <strong>{t('Історія версій','История версий','Version history','היסטוריית גרסאות')}</strong>
            {doc.versions.map(v=><Btn key={v.version} aria-pressed={doc.version===v.version} onClick={()=>inspectVersion(v.version)}>
              v{v.version} · {stamp(new Date(v.at))}{v.version===doc.live&&<Tag value="live"/>}</Btn>)}
            {author&&!head&&<Btn primary onClick={()=>{
              const latest=doc.versions[0].version
              store({...doc,version:latest,tests:[]});mark(true);prior([]);later([]);show('step')
            }}>{t('Відновити як чернетку','Вернуть как черновик','Restore as draft','שחזור כטיוטה')}</Btn>}
          </>}
          {panel==='notes'&&doc&&shared&&<>
            <strong>{t('Обговорення версії','Обсуждение версии','Revision notes','הערות גרסה')}</strong>
            <small>{t('Нотатки бачать автор та власник під час перевірки.','При проверке заметки видят автор и владелец.','Visible to the author and owner during review.','גלוי למחבר ולבעלים במהלך הבדיקה.')}</small>
            {doc.notes.map((item,i)=><div className="ep-seat" key={i}>
              <small>v{item.version} · {item.member===home.member?t('Ви','Вы','You','אתם'):item.member==='@owner'?t('Власник','Владелец','Owner','בעלים'):item.member.slice(0,6)} · {stamp(new Date(item.at))}</small>
              <p dir="auto">{item.text}</p></div>)}
            {author&&<form className="ep-stack" onSubmit={e=>{e.preventDefault();void act('note',{text:clean(note)})}}>
              <textarea rows={3} maxLength={700} required aria-label={titleFor.submit} value={note} onChange={e=>write(e.target.value)}/>
              <Btn type="submit" disabled={!note.trim()||busy||edited}><Send size={14}/>{t('Додати нотатку','Добавить заметку','Add note','הוספת הערה')}</Btn></form>}
          </>}
        </div>
      </aside>
    </div>
    {menu&&<Sheet title={titleFor[menu]} wide={menu==='create'||menu==='folders'} close={()=>modal(undefined)}>
      {menu==='create'?<div className="ep-templates">{[...cycles,...home.owner?['organization' as const]:[]].map(kind=>{
        const Symbol=symbols[kind]
        const existing=kind==='organization'?home.designs.find(r=>r.id===home.organization):null
        const n=nodes(create(kind,t)).length
        return <button type="button" key={kind} onClick={()=>existing?picked(existing):choose({kind})}>
          <Symbol size={20}/><b>{copy[kind]}</b><span>{existing?t('Редагувати','Изменить','Edit','עריכה'):kind==='organization'?
            t('Права та зв’язки','Связи и права','Grants & reporting','הרשאות וכפיפות'):t('Кроків','Шагов','Steps','שלבים')+' · '+n}</span>
        </button>
      })}</div>:menu==='folders'?<div className="ep-stack">
        {home.designs.map(row=><button type="button" className="ep-list-item" key={row.id} onClick={()=>picked(row)}>
          <div><b dir="auto">{row.title}</b><small>{copy[row.kind]} · v{row.version} · {stamp(new Date(row.updated))}</small></div>
          <Tag value={byState(row)}/></button>)}
        {!home.designs.length&&<Empty heading={t('Збережені схеми з’являться тут','Здесь будут сохранённые схемы','Saved diagrams will appear here','תרשימים שמורים יופיעו כאן')}/>}
        {author&&<Btn onClick={()=>modal('create')}><Plus size={15}/>{titleFor.create}</Btn>}</div>:
        <div className="ep-stack"><h3 dir="auto">{body.title} · v{doc?.version}</h3>
          {menu==='publish'&&<p>{org?t('Зміняться права ERP. Люди без ролі втратять доступ до дій у цьому модулі. Права власника та базові ролі IAM зберігаються.',
            'Изменятся права ERP. Без роли нельзя будет выполнять действия. Базовые права и владелец сохраняются.',
            'People without a role will lose ERP actions. IAM permissions and owner access stay intact.','משתמשים ללא תפקיד יאבדו פעולות ERP. הרשאות IAM וגישה לבעלים יישמרו.'):
            t('Команда зможе починати роботу за цією версією. Запущені процеси збережуть свою версію.','Новые процессы будут использовать эту версию. Начатые продолжат работу по прежней.',
            'New runs use this version. Existing runs keep their original steps.','תהליכים חדשים ישתמשו בגרסה זו. קיימים ימשיכו לגרסה המקורית.')}</p>}
          {menu==='submit'&&<p>{t('Власник отримає схему, її тести та нотатки цієї версії.','Владелец увидит схему, тесты и заметки этой версии.','The owner can review this version, including tests and notes.','הבעלים יראו גרסה זו עם הבדיקות וההערות.')}</p>}
          {menu==='withdraw'&&!doc?.submitted&&<p>{t('Запуск нових процесів буде недоступний.','Запуск будет закрыт.','New runs will be disabled.','לא ניתן יהיה להתחיל תהליכים חדשים.')}</p>}
          {menu==='publish'&&org&&'access' in check&&check.access.map(a=><div key={a.member} className="ep-between">
            <b>{home.seats.find(s=>s.id===a.member)?.name}</b><span>{a.roles.map(r=>body.cycle==='organization'&&body.roles.find(n=>n.id===r)?.title).join(' · ')||'—'}</span>
          </div>)}
          <div className="ep-end"><Btn onClick={()=>modal(undefined)}>{t('Назад','Назад','Back','חזרה')}</Btn>
            <Btn primary disabled={busy} onClick={()=>void act(menu)}>{titleFor[menu]}</Btn></div>
        </div>}
    </Sheet>}
  </div>
}
