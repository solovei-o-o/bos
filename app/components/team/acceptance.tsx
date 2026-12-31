'use client'
import {useState,type FormEvent} from 'react'
import {CheckCheck,ChevronDown,Plus,UserRoundPlus} from 'lucide-react'
import type {reviewRoster} from '../../server/team/acceptance'
import {dayOffset,kyivDay} from '../../lib/team'
import {ui} from '../i18n/interface'
import {f,Modal,send,State,team,uid,useAction,useLoad} from './tools'

type Project={id:string;role:string;commands:string[]}
type Session={owner:boolean;actorId:string;projects:Project[];fields:Record<string,string[]>;labels:Record<string,string>}
type People=Awaited<ReturnType<typeof reviewRoster>>
type Row=Record<string,string|number>
type Snapshot={board:Record<string,Row[]>&{scale:{stage:string;version:number;history:Row[]}}
  wallet:{xp:number;credits:number;reserved:number;available:number}}
type Preview={ticket?:string;projectId:string;command:string;args:Row}
const root='/api/office/'
const failure:Record<string,string>={
  invalid_input:'Перевірте значення, дати й ідентифікатори.',invalid_state:'Ця дія недоступна для поточного стану запису.',
  forbidden:'Для цієї дії потрібен інший учасник із відповідними правами.',expired:'Час підтвердження минув. Перевірте дію ще раз.',
  insufficient_balance:'Недостатньо доступних кредитів.',stale_version:'Запис змінився. Оновіть дані та повторіть дію.',
  conflict:'Запис змінився. Оновіть дані та повторіть дію.',
}
async function officeWrite<T=unknown>(method:string,value:unknown){
  try{return await send<T>(root+method,value)}
  catch(err){
    const code=(err as {code?:string}).code
    throw new Error((code&&Object.hasOwn(failure,code)?failure[code]:null)??'Не вдалося зберегти зміни. Спробуйте ще раз.')
  }
}
const fields:Record<string,string>={
  objectiveId:'ID цілі',sprintId:'ID спринту',workId:'ID роботи',rewardId:'ID винагороди',
  reservationId:'ID резерву',title:'Назва',goal:'Ціль спринту',assigneeId:'Виконавець',criteria:'Критерії приймання',
  xp:'Досвід (XP)',credits:'Кредити',amount:'Кількість кредитів',cost:'Вартість у кредитах',expectedVersion:'Поточна версія',
  decision:'Рішення',evidenceRef:'ID доказу виконання',reviewRef:'ID рішення перевірки',reasonRef:'ID обґрунтування',
  actorId:'Співробітник',projectId:'Проєкт',role:'Права',status:'Стан',version:'Версія',
  principleId:'Ціль хартії',startsOn:'Початок спринту',endsOn:'Останній день спринту',improvement:'Поліпшення після ретроспективи',
  beneficiaryId:'ID отримувача',held:'Зміна резерву',entryId:'ID запису',requestId:'ID запиту',
  decisionId:'ID рішення',context:'Контекст рішення',options:'Варіанти, кожен з нового рядка',
  tradeoff:'Компроміс і наслідки',chosen:'Обраний варіант',rollback:'План відкату',stage:'Стадія',
  appealId:'ID апеляції',workVersion:'Версія роботи',outcome:'Рішення за апеляцією',resolutionRef:'ID відповіді на апеляцію',
  command:'Дія',sequence:'Номер',
}
const statuses:Record<string,string>={
  open:'Відкрито',returned:'На доопрацюванні',submitted:'На перевірці',accepted:'Прийнято',reversed:'Скасовано',
  closed:'Закрито',resolved:'Розглянуто',reserved:'Зарезервовано',redeemed:'Видано',refunded:'Повернуто',
}
const stages={idea:'Ідея',pilot:'Пілот',replication:'Повторення в іншій команді',portfolio:'Портфель'}
const choices:Record<string,Record<string,string>>={
  role:{staff:'Виконавець',lead:'Керівник',reviewer:'Перевіряльник',disabled:'Відкликати доступ'},
  decision:{accept:'Прийняти',return:'Повернути на доопрацювання'},
  principleId:{income:'Чистий дохід компанії',wellbeing:'Благополуччя працівників',satisfaction:'Задоволення працівників',reputation:'Загальна репутація'},
  outcome:{upheld:'Задовольнити',denied:'Відхилити'},stage:stages,status:statuses,
}
const sections:Record<string,string>={work:'Роботи',sprints:'Спринти',objectives:'Цілі',decisions:'Рішення',
  appeals:'Апеляції',rewards:'Винагороди',reservations:'Резерви',history:'Історія нарахувань'}
const ids:Record<string,string>={workId:'work',objectiveId:'objectives',sprintId:'sprints',decisionId:'decisions',
  appealId:'appeals',rewardId:'rewards',reservationId:'reservations'}
const generated:Record<string,string>={'objective.create':'objectiveId','work.create':'workId','sprint.create':'sprintId',
  'reward.define':'rewardId','decision.record':'decisionId','appeal.submit':'appealId','credits.reserve':'reservationId'}
const numeric=['xp','credits','expectedVersion','amount','cost']
const longFields=['goal','criteria','improvement','context','options','tradeoff','rollback']
const caption=(row:Row)=>String(row.title||row.goal||row.chosen||row.workId||row.rewardId||row.appealId||row.reservationId||row.entryId||'')
const display=(name:string,value:string|number,people:People,session:Session)=>{
  if(name==='command')return ui(session.labels[value]||String(value))
  if(['actorId','assigneeId','beneficiaryId'].includes(name))return people.find(m=>m.id===value)?.name||value
  return choices[name]?.[value]?ui(choices[name][value]):String(value)
}

function Details({row,people,session}:{row:Row;people:People;session:Session}){
  return <dl className="ya-review-fields">{Object.entries(row).filter(([k,v])=>fields[k]&&v!=null)
    .map(([k,v])=><div key={k}><dt>{ui(fields[k])}</dt><dd dir="auto">{display(k,v,people,session)}</dd></div>)}</dl>
}

type Context={project:Project;session:Session;people:People;snapshot:Snapshot}
function Command({project,session,people,snapshot,access,close,saved}:{access:boolean;close:()=>void;saved:()=>void}&Context){
  const action=useAction()
  const commands=project.commands.filter(c=>session.fields[c]?.length)
  const [command,select]=useState(access?'member':commands[0])
  const [selection,pick]=useState<Record<string,string>>({})
  const [code]=useState(uid)
  const [draft,setDraft]=useState<Preview>()
  const names=access?['projectId','actorId','role']:session.fields[command]||[]
  const {board}=snapshot
  const name=access?ui('Доступ до перевірки робіт'):ui(session.labels[command])
  const next=Object.keys(stages)[Object.keys(stages).indexOf(board.scale.stage)+1]
  const ownerChoice=access?people:people.filter(p=>p.id!==session.actorId&&['staff','lead'].includes(p.role))
  function control(key:string){
    const value=selection[key]||''
    const change=(v:string)=>pick(prev=>({...prev,[key]:v}))
    if(key==='assigneeId'||key==='actorId')return <select name={key} value={value} required onChange={e=>change(e.target.value)}>
      <option value="">{ui('Виберіть співробітника')}</option>{ownerChoice.map(p=>
        <option key={p.id} value={p.id}>{p.name}{p.role!=='disabled'?' · '+ui(choices.role[p.role]):''}</option>)}</select>
    if(key==='projectId')return <input name={key} required defaultValue={project.id} maxLength={120} dir="ltr" pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{0,119}"/>
    if(key==='chosen'){
      const alternatives=[...new Set((selection.options||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean))]
      return <select name={key} required value={alternatives.includes(value)?value:''} onChange={e=>change(e.target.value)}>
        <option value="">{ui('Оберіть варіант')}</option>{alternatives.map(v=><option key={v} value={v}>{v}</option>)}</select>
    }
    if(choices[key])return <select name={key} value={value} required onChange={e=>change(e.target.value)}>
      <option value="">{ui('Оберіть варіант')}</option>
      {Object.entries(choices[key]).filter(([v])=>key!=='stage'||v===next).map(([v,label])=>
        <option key={v} value={v}>{ui(label)}</option>)}</select>
    if(ids[key]){
      const rows=board[ids[key]].filter(row=>{
        if(key==='sprintId')return row.status==='open'
        if(key!=='workId')return true
        if(command==='work.submit')return row.assigneeId===session.actorId&&['open','returned'].includes(String(row.status))
        if(command==='work.review')return row.status==='submitted'&&row.assigneeId!==session.actorId&&row.createdBy!==session.actorId
        if(command==='award.reverse')return row.status==='accepted'&&row.assigneeId!==session.actorId&&row.reviewedBy!==session.actorId
        return true
      })
      return <select name={key} value={value} required onChange={e=>{
        const selected=e.target.value,row=rows.find(r=>r[key]===selected)
        const version:Record<string,string>=command==='scale.advance'||command==='work.carryover'&&key==='sprintId'?{}:{expectedVersion:String(row?.version||'')}
        pick(prev=>({...prev,[key]:selected,...version,...(key==='rewardId'?{amount:String(row?.cost||'')}:{})}))
      }}>
        <option value="">{rows.length?ui('Оберіть запис'):ui('Записів поки немає.')}</option>
        {rows.map(row=><option key={row[key]} value={row[key]}>{caption(row)}{row.status?' · '+display('status',row.status,people,session):''}</option>)}
      </select>
    }
    if(key==='startsOn'||key==='endsOn')return <input type="date" required name={key} defaultValue={dayOffset(kyivDay(),key==='startsOn'?0:6)}/>
    if(numeric.includes(key))return <input type="number" name={key} required min={['credits','xp'].includes(key)?0:1}
      max={key==='expectedVersion'?undefined:1000000} readOnly={key==='expectedVersion'}
      value={key==='expectedVersion'&&command==='scale.advance'?board.scale.version:value} onChange={e=>change(e.target.value)}/>
    if(longFields.includes(key))return <textarea required rows={3} name={key} value={value} maxLength={600} onChange={e=>change(e.target.value)}/>
    const ref=key.endsWith('Ref')
    return <input required name={key} dir="auto" maxLength={ref?120:600} placeholder={ref?'record-217':undefined}
      pattern={ref?'[A-Za-z0-9][A-Za-z0-9._:\\-]{0,119}':undefined}/>
  }
  function preview(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=new FormData(e.currentTarget),args:Row={}
    for(const key of names){
      if(key==='projectId')continue
      args[key]=key===generated[command]?code:numeric.includes(key)?Number(f(form,key)):f(form,key)
    }
    const request={projectId:access?f(form,'projectId'):project.id,command,args}
    if(access){setDraft(request);return}
    void action.run(async()=>setDraft(await officeWrite<Preview>('preview',request)))
  }
  function confirm(){
    if(!draft)return
    void action.run(async()=>{
      if(access)await officeWrite('member',{projectId:draft.projectId,...draft.args})
      else await officeWrite('confirm',{ticket:draft.ticket})
      saved()
    })
  }
  const noAssignee=names.some(s=>s==='actorId'||s==='assigneeId')&&!ownerChoice.length
  return <Modal title={draft?ui('Підтвердити дію'):name} busy={action.busy} onClose={close}>
    <form className="ym-form" hidden={!!draft} onSubmit={preview}>
      {!access&&<label>{ui('Дія')}<select value={command} disabled={action.busy}
        onChange={e=>{select(e.target.value);pick({});action.clear()}}>
        {commands.map(c=><option key={c} value={c}>{ui(session.labels[c])}</option>)}
      </select></label>}
      {names.filter(key=>key!==generated[command]).map(key=>
        <label key={command+key}>{ui(fields[key])}{control(key)}</label>)}
      {noAssignee&&<p className="ym-muted">{ui('Спочатку надайте виконавцю доступ до проєкту.')}</p>}
      <button type="submit" className="ym-btn ym-primary" disabled={action.busy||noAssignee}>{ui('Перевірити')}</button>
    </form>
    {draft&&<div className="ym-stack">
      <h3>{name}</h3>
      <Details row={{projectId:draft.projectId,...draft.args}} people={people} session={session}/>
      <div className="ym-row ym-wrap">
        <button type="button" className="ym-btn" disabled={action.busy} onClick={()=>{setDraft(undefined);action.clear()}}>{ui('Назад')}</button>
        <button type="button" className="ym-btn ym-primary" disabled={action.busy} onClick={confirm}>{ui('Підтвердити')}</button>
      </div>
    </div>}
    {action.feedback}
  </Modal>
}

function ProjectBoard({project,session}:{project:Project;session:Session}){
  const assignment=project.commands.includes('work.create')
  const list=useLoad<Snapshot>(root+'board?projectId='+encodeURIComponent(project.id),15000)
  const roster=useLoad<People>(assignment?team+'review-roster?project='+encodeURIComponent(project.id):null,30000)
  const [mode,setMode]=useState<'access'|'action'>()
  const [notice,done]=useState(false)
  const people=roster.data??[],snapshot=list.data
  const open=(name:'access'|'action')=>{done(false);setMode(name)}
  if(!snapshot)return <State query={list}/>
  const {board,wallet}=snapshot
  return <>
    <div className="ym-between ym-wrap">
      <div className="ym-row"><CheckCheck size={19}/><h2>{ui('Результати проєкту')}</h2></div>
      <div className="ym-row ym-wrap">
        {session.owner&&<button type="button" className="ym-btn" disabled={!roster.data} onClick={()=>open('access')}>
          <UserRoundPlus size={16}/>{ui('Доступ до перевірки робіт')}</button>}
        {project.commands.some(c=>session.fields[c]?.length>0)&&<button type="button" className="ym-btn ym-primary"
          onClick={()=>open('action')}><Plus size={16}/>{ui('Вибрати дію')}</button>}
      </div>
    </div>
    <State query={list}/>{assignment&&<State query={roster}/>}
    {notice&&<p className="ym-success" role="status">{ui('Зміни збережено.')}</p>}
    <div className="ym-stats">
      {([['Стадія',ui(stages[board.scale.stage as keyof typeof stages])],['Досвід (XP)',wallet.xp],
        ['Доступні кредити',wallet.available],['Зарезервовано',wallet.reserved]] as const).map(([k,v])=>
        <div className="ym-card" key={k}><small>{ui(k)}</small><h3>{v}</h3></div>)}
    </div>
    <div className="ya-review-grid">
      {Object.entries(sections).filter(([k])=>board[k]?.length||['work','sprints','objectives'].includes(k)).map(([key,title])=>
        <section key={key} className="ym-card ym-stack">
          <div className="ym-between"><h2>{ui(title)}</h2><small>{board[key].length}</small></div>
          {!board[key].length&&<p className="ym-muted">{ui('Записів поки немає.')}</p>}
          {board[key].map((row,i)=><details key={String(row.entryId||row[Object.keys(ids).find(k=>ids[k]===key)||'']||i)}>
            <summary><span dir="auto">{row.command?display('command',row.command,people,session):caption(row)}</span>
              {row.status&&<small>{display('status',row.status,people,session)}</small>}<ChevronDown size={16}/></summary>
            <Details row={row} people={people} session={session}/>
          </details>)}
        </section>)}
      {!!board.scale.history.length&&<section className="ym-card ym-stack">
        <h2>{ui('Етапи проєкту')}</h2>{board.scale.history.map(row=><Details key={row.version} row={row} session={session} people={people}/>)}
      </section>}
    </div>
    {mode&&<Command access={mode==='access'} project={project} snapshot={snapshot} people={people} session={session}
      close={()=>setMode(undefined)} saved={()=>{setMode(undefined);done(true)}}/>}
  </>
}

export default function Acceptance(){
  const query=useLoad<Session>(root+'session',15000)
  const [selected,choose]=useState('')
  const session=query.data
  const project=session?.projects.find(p=>p.id===selected)??session?.projects[0]
  return <div className="ym-stack ya-review">
    <State query={query}/>
    {session&&project&&<>
      <div className="ym-row ym-wrap">
        <label className="ym-row">{ui('Проєкт')}
          <select data-orbit="review" value={project.id} onChange={e=>choose(e.target.value)}>
            {session.projects.map(p=><option key={p.id} value={p.id}>{p.id==='corporation'?'Workspace bOS':p.id}</option>)}
          </select>
        </label>
        <small>{ui(choices.role[project.role]||'Власник')}</small>
      </div>
      <ProjectBoard key={project.id+':'+project.role} session={session} project={project}/>
    </>}
  </div>
}
