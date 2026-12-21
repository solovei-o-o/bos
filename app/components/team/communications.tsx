'use client'
import {usePrepared} from './messenger-state'
import type {Position} from '../../lib/team-roles'
import {jobLabel} from '../../lib/server-seat'
import {ui} from '../i18n/interface'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import type {requests} from '../../server/team/google-requests'
import {useState,type FormEvent} from 'react'
import {ArrowRight,ArrowUpRight,AtSign,MailPlus,Plus,RefreshCw,Send,Trash2,UserRoundCog} from 'lucide-react'
import {Personal,usePersonal} from './personal'
import {useCommsCounts} from '../comms/indicators'
import {departments,roomNames} from '../../lib/team'
import {api,jsonBody} from '../api'
import type {staff} from '../../server/team/access'
import type {directory,mail} from '../../server/team/workspace'
import {f,Integration,Modal,send,stamp,State,team,uid,useAction,useLoad,type Desk} from './tools'

type Roster=Extract<Awaited<ReturnType<typeof staff>>,{people:unknown}>&{googleRequests?:Awaited<ReturnType<typeof requests>>}
type Person=Roster['people'][number]
type Accounts=Extract<Awaited<ReturnType<typeof directory>>,{users:unknown}>
type User=Accounts['users'][number]
type Inbox=Extract<Awaited<ReturnType<typeof mail>>,{rows:unknown}>
type Message=Inbox['rows'][number]

export default function Communications({desk,view,sharedMail}:{desk:Desk;view:'mail'|'directory'|'staff';sharedMail:boolean}){
  const [personal,show]=usePersonal()
  const counts=useCommsCounts()
  if(view==='staff')return <Staff/>
  const linked=desk.google.connected.includes(view)
  return <div className="ym-stack">
    {view==='mail'&&<nav className="ym-row ym-wrap" aria-label={ui("Поштові скриньки")}>
      <button className="ym-btn" aria-pressed={!personal} onClick={()=>show(false)}>Gmail</button>
      <button className="ym-btn" aria-pressed={personal} onClick={()=>show(true)}>{ui("Внутрішня пошта")}
        {!!counts?.mail&&<span className="ym-count">{counts.mail}</span>}</button>
    </nav>}
    {view==='mail'&&personal?<Personal shared={sharedMail}/>:<>
    <section className="ym-card" data-orbit-connect={!linked?view:undefined}><Integration desk={desk} purpose={view}/></section>
    {linked?(view==='mail'?<Mailbox/>:<Directory/>):
      <section className="ym-card ym-stack"><h2>{view==='mail'?ui('Корпоративна пошта'):ui('Керування акаунтами')}</h2>
        <p>{view==='mail'?ui('Під’єднайте свою робочу адресу, щоб читати вхідні та надсилати листи з Gmail і підтверджених аліасів.'):
          ui('Під’єднайте обліковий запис адміністратора Google Workspace, щоб створювати, призупиняти та відновлювати акаунти й керувати аліасами.')}</p>
      </section>}</>}
  </div>
}
function Staff(){
  const query=useLoad<Roster>(team+'staff',20000),[person,choose]=useState<Person>()
  const w=words(useI18n().locale),approval=useAction(()=>query.revalidate())
  const answer=(request:Awaited<ReturnType<typeof requests>>[number],action:'accept'|'reject')=>{
    const confirmText=action==='accept'?w('Дозволити вхід через Google?','Разрешить вход через Google?','Allow Google sign-in?','לאפשר כניסה דרך Google?'):
      w('Відхилити запит?','Отклонить запрос?','Decline the request?','לדחות את הבקשה?')
    if(confirm(confirmText+'\n'+request.name+'\n'+request.email))void approval.run(async()=>{
      await send(team+'google-requests',{member:request.member,id:request.id,action})
      query.revalidate()
    })
  }
  const [search,setSearch]=useState('')
  const label=(p:Person)=>jobLabel(p.project??(p.role==='buying_head'?'meta_ads':p.role as Position))??ui(roomNames[p.department])
  const rows=query.data?.people.filter(p=>[p.name,label(p),p.google,p.chatgpt,ui(roomNames[p.department])].some(v=>v?.toLowerCase().includes(search.toLowerCase())))
  return <div className="ym-stack">
    <div className="ym-between ym-wrap"><input type="search" data-orbit="staff" value={search} onChange={e=>setSearch(e.target.value)} placeholder={ui("Ім’я або пошта")} aria-label={ui("Пошук у команді")}/>
      <a className="ym-link" href="/access">{ui("Способи входу ")}<ArrowUpRight size={15}/></a></div>
    <State query={query}/>
    {approval.feedback}
    {!query.error&&!!query.data?.googleRequests?.length&&<section className="ym-card ym-stack">
      <h3>{w('Підтверджені адреси Google','Подтверждённые адреса Google','Verified Google addresses','כתובות Google מאומתות')}</h3>
      <small>{w('Звірте ім’я та адресу. Погодження додає вхід до чинного профілю. Роль і права збережуться.',
        'Сверьте имя и адрес. Подтверждение добавит вход в действующий профиль. Роль и права сохранятся.',
        'Match each name to its address. Approval enables sign-in with the existing role and permissions.',
        'בדקו שכל שם תואם לכתובת. האישור מאפשר כניסה בהרשאות ובתפקיד הקיימים.')}</small>
      {query.data.googleRequests.map(r=><div key={r.id} className="ym-between ym-wrap">
        <div><bdi>{r.name}</bdi><br/><bdi dir="ltr">{r.email}</bdi></div>
        <div className="ym-row">
          <button className="ym-btn" disabled={approval.busy} onClick={()=>answer(r,'reject')}>{w('Відхилити','Отклонить','Decline','דחייה')}</button>
          <button className="ym-btn ym-primary" disabled={approval.busy} onClick={()=>answer(r,'accept')}>{w('Погодити','Подтвердить','Approve','אישור')}</button>
        </div>
      </div>)}
    </section>}
    <section className="ym-card">
      {rows?.map(p=><button className="ym-person ym-between" key={p.id} disabled={p.protected} onClick={()=>choose(p)}>
        <div><b>{p.name}</b><small>{label(p)}{label(p)!==ui(roomNames[p.department])?' · '+ui(roomNames[p.department]):''}{p.approver?ui(' · погоджує витрати'):''}</small></div>
        <div><small>Google · {p.google??'—'}<br/>ChatGPT · {p.chatgpt??'—'}</small></div>
        <UserRoundCog size={18}/></button>)}
      {!rows?.length&&<p className="ym-empty">{ui("Немає співробітників за цим запитом.")}</p>}
    </section>
    {person&&query.data&&<EditPerson person={person} close={()=>choose(undefined)} domain={query.data.domain}/>}
  </div>
}
function EditPerson({person:p,close,domain}:{person:Person;close:()=>void;domain:string}){
  const action=useAction()
  function edit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    const email=f(form,'google').toLowerCase()||null
    if(email!==p.google&&!confirm(ui('Змінити доступ через Google? Чинні підключення цього профілю буде скинуто.')))return
    void action.run(async()=>{
      await send(team+'staff',{member:p.id,department:p.project??f(form,'department'),approver:['devops','founder_assistant'].includes(p.role)||form.has('approver'),google:email,revision:p.revision})
      close()
    })
  }
  function bind(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const email=f(new FormData(e.currentTarget),'chatgpt').toLowerCase()||null
    if(email!==p.chatgpt&&!confirm(ui('Змінити адресу входу через ChatGPT для ')+p.name+'?'))return
    void action.run(async()=>{
      await api('/api/leadgen/access/members/'+encodeURIComponent(p.id)+'/chatgpt',{method:'PUT',...jsonBody({revision:p.crmRevision,chatgptEmail:email})})
      close()
    })
  }
  return <Modal title={p.name} onClose={close} busy={action.busy}>
    <form className="ym-form" onSubmit={edit}>
      <label>{ui("Відділ")}<select name="department" disabled={!!p.project} defaultValue={p.department}>{departments.filter(id=>!['garage','adu'].includes(id)||id===p.project).map(id=><option key={id} value={id}>{ui(roomNames[id])}</option>)}</select></label>
      <small>{ui("Відділ визначає приватну гілку чату. Права на CRM та гаманці зберігаються окремо.")}</small>
      <label className="ym-checkbox"><input type="checkbox" defaultChecked={p.approver} disabled={['project_manager','devops','founder_assistant'].includes(p.role)} name="approver"/>{ui("Погоджує витрати свого відділу")}</label>
      <label>{ui("Адреса Google · @")}{domain}<input type="email" name="google" defaultValue={p.google??''}/></label>
      <button className="ym-btn ym-primary" disabled={action.busy}>{ui("Зберегти профіль")}</button>
    </form>
    <form className="ym-form" onSubmit={bind}>
      <label>{ui("Адреса входу через ChatGPT")}<input type="email" name="chatgpt" defaultValue={p.chatgpt??''}/></label>
      <button className="ym-btn" disabled={action.busy}>{ui("Зберегти прив’язку ChatGPT")}</button>
    </form>
    {action.feedback}
  </Modal>
}
function Pages({stack,set,next}:{stack:string[];set:(v:string[])=>void;next?:string}){
  return stack.length||next?<div className="ym-row">
    <button className="ym-btn" disabled={!stack.length} onClick={()=>set(stack.slice(0,-1))}>{ui("Назад")}</button>
    <span>{stack.length+1}</span><button className="ym-btn" disabled={!next} onClick={()=>next&&set([...stack,next])}>{ui("Далі")}</button>
  </div>:null
}
function Directory(){
  const [stack,setStack]=useState<string[]>([]),[user,setUser]=useState<User|'new'>()
  const query=useLoad<Accounts>(team+'directory'+(stack.length?'?pageToken='+encodeURIComponent(stack.at(-1)!):''))
  const [search,setSearch]=useState('')
  const rows=query.data?.users.filter(u=>[u.email,u.name,...u.aliases].some(s=>s.toLowerCase().includes(search.toLowerCase())))
  return <>
    <div className="ym-between ym-wrap">
      <input type="search" data-orbit="directory" placeholder={ui("Ім’я, пошта, аліас")} value={search} onChange={e=>setSearch(e.target.value)} aria-label={ui("Пошук на сторінці Google")}/>
      <button className="ym-btn ym-primary" onClick={()=>setUser('new')}><Plus size={16}/>{ui("Створити акаунт")}</button>
    </div>
    <State query={query}/>
    <section className="ym-card">{rows?.map(u=><button key={u.email} className="ym-person ym-between" disabled={u.protected} onClick={()=>setUser(u)}>
      <div><b>{u.name}</b><small>{u.email}</small></div><div>{!!u.aliases.length&&<small>{u.aliases.join(', ')}</small>}</div>
      <span className="ym-tag" data-state={u.suspended?'declined':'active'}>{u.protected?ui('Адміністратор'):u.suspended?ui('Призупинено'):ui('Активний')}</span>
    </button>)}</section>
    <Pages stack={stack} set={setStack} next={query.data?.next}/>
    <small>{ui("Акаунти Google та доступ до Workspace bOS керуються окремо. Зміни в каталозі Google не змінюють ролі CRM.")}</small>
    {user&&<EditAccount user={user} close={()=>setUser(undefined)}/>}
  </>
}
function EditAccount({user,close}:{user:User|'new';close:()=>void}){
  const action=useAction()
  const [id]=useState(uid)
  function save(payload:object){
    void action.run(async()=>{await send(team+'directory',{...payload,id});close()})
  }
  const create=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    save({action:'create',email:f(form,'email'),given:f(form,'given'),family:f(form,'family'),password:String(form.get('password'))})
  }
  return <Modal title={user==='new'?ui('Новий Google-акаунт'):user.email} onClose={close} busy={action.busy}>
    {user==='new'?<form className="ym-form" onSubmit={create}>
      <div className="ym-pair"><label>{ui("Ім’я")}<input name="given" required maxLength={60}/></label><label>{ui("Прізвище")}<input name="family" required maxLength={60}/></label></div>
      <label>{ui("Корпоративна пошта")}<input type="email" name="email" required/></label>
      <label>{ui("Тимчасовий пароль")}<input name="password" type="password" autoComplete="new-password" minLength={14} maxLength={100} required/></label>
      <small>{ui("Користувач змінить пароль під час першого входу. Додаткова ліцензія може бути платною.")}</small>
      <button className="ym-btn ym-primary" disabled={action.busy}>{ui("Створити в Google")}</button>
    </form>:<div className="ym-form">
      <h3>{ui("Аліаси")}</h3>
      {user.aliases.map(alias=><div key={alias} className="ym-between"><span>{alias}</span><button className="ym-icon" type="button" aria-label={ui('Видалити ')+alias}
        disabled={action.busy} onClick={()=>{if(confirm(ui('Видалити аліас ')+alias+'?'))save({action:'alias',alias,email:user.email,remove:true})}}><Trash2 size={16}/></button></div>)}
      <form className="ym-form" onSubmit={e=>{e.preventDefault();save({action:'alias',email:user.email,alias:f(new FormData(e.currentTarget),'alias'),remove:false})}}>
        <label>{ui("Новий аліас")}<input name="alias" type="email" required/></label>
        <button className="ym-btn" disabled={action.busy}><AtSign size={16}/>{ui("Додати аліас")}</button>
      </form>
      <button className="ym-btn" disabled={action.busy} onClick={()=>{
        if(confirm((user.suspended?ui('Відновити'):ui('Призупинити'))+ui(' доступ до Google для ')+user.email+'?'))save({action:'suspend',email:user.email,suspended:!user.suspended})
      }}>{user.suspended?ui('Відновити акаунт'):ui('Призупинити акаунт')}</button>
    </div>}{action.feedback}
  </Modal>
}

function Mailbox(){
  const [folder,setFolder]=useState('INBOX'),[stack,setStack]=useState<string[]>([])
  const [message,open]=useState<string>(),[compose,write]=useState<Partial<Message>|undefined>(()=>new URLSearchParams(location.search).get('create')==='email'?{}:undefined)
  const query=useLoad<Inbox>(team+'mail?'+new URLSearchParams({folder,...(stack.length?{pageToken:stack.at(-1)!}:{})}),90000)
  const single=useLoad<Message>(message?team+'mail?id='+encodeURIComponent(message):null)
  const [notice,setNotice]=useState('')
  return <>
    <div className="ym-between ym-wrap"><div className="ym-row ym-wrap">
      {['INBOX','SENT'].map(id=><button className="ym-btn" key={id} aria-pressed={folder===id} onClick={()=>{setStack([]);setFolder(id)}}>{id==='INBOX'?ui('Вхідні'):ui('Надіслані')}</button>)}
      <button className="ym-icon" aria-label={ui("Оновити пошту")} onClick={query.retry}><RefreshCw size={16}/></button></div>
      <button data-orbit="mail" className="ym-btn ym-primary" disabled={!query.data} onClick={()=>{setNotice('');write({})}}><MailPlus size={16}/>{ui("Написати")}</button></div>
    <State query={query}/>{notice&&<p className="ym-success" role="status">{ui(notice)}</p>}
    <section className="ym-card">{query.data?.rows.map(m=><button key={m.id} className="ym-person ym-mail-row ym-between" onClick={()=>open(m.id)}>
      <div><small>{folder==='SENT'?m.to:m.from}</small><b>{m.unread&&<span className="ym-unread" aria-label={ui("Непрочитаний")} role="img"/>}{m.subject}</b><p>{m.snippet}</p></div>
      <small>{m.date?stamp(new Date(m.date).toISOString()):''}</small><ArrowRight size={16}/></button>)}
      {query.data&&!query.data.rows.length&&<p className="ym-empty">{ui("Листів у цій папці немає.")}</p>}
    </section>
    <Pages stack={stack} set={setStack} next={query.data?.next}/>
    {message&&<Modal title={single.data?.subject??ui('Лист')} onClose={()=>open(undefined)}><State query={single}/>
      {single.data&&<div className="ym-form"><small>{single.data.from} → {single.data.to}</small>
        <p className="ym-mail-body" dir="auto">{single.data.body||single.data.snippet}</p>
        <div className="ym-between ym-wrap">
          {folder==='INBOX'&&<button className="ym-btn" onClick={()=>{write(single.data);open(undefined)}}>{ui("Відповісти")}</button>}
          <a className="ym-link" href={'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(query.data?.from[0]??'')+'#all/'+message} target="_blank" rel="noreferrer">{ui("У Gmail з вкладеннями ")}<ArrowUpRight size={15}/></a>
        </div>
      </div>}</Modal>}
    {compose&&query.data&&<Compose from={query.data.from} original={compose} close={()=>write(undefined)}
      complete={()=>{write(undefined);setNotice(ui('Лист надіслано.'));setStack([]);setFolder('SENT')}}/>}
  </>
}
function Compose({original,from,close,complete}:{original:Partial<Message>;from:string[];close:()=>void;complete:()=>void}){
  const brief=usePrepared('mail',!original.from&&!original.subject)
  const [id]=useState(uid),action=useAction()
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    void action.run(async()=>{
      await send(team+'mail',{id,from:f(data,'from'),to:f(data,'to'),subject:f(data,'subject'),body:f(data,'body')})
      complete()
    },'','sent')
  }
  return <Modal hint="mail" title={ui("Новий лист")} onClose={close} busy={action.busy}>
    <form className="ym-form" data-orbit-form="mail" onSubmit={submit}>
      <label>{ui("Від")}<select name="from" defaultValue={from.find(email=>email===(original.to?.match(/<([^>]+)>/)?.[1]??original.to)?.toLowerCase())}>{from.map(address=><option key={address}>{address}</option>)}</select></label>
      <label>{ui("Кому")}<input name="to" type="email" required defaultValue={original.from?.match(/<([^>]+)>/)?.[1]??original.from}/></label>
      <label>{ui("Тема")}<input name="subject" maxLength={180} required defaultValue={original.subject?(/^re:/i.test(original.subject)?original.subject:'Re: '+original.subject).slice(0,180):brief?.title??''}/></label>
      <label>{ui("Текст листа")}<textarea dir="auto" name="body" defaultValue={brief?.body} required maxLength={25000} rows={7}/></label>
      {action.feedback}
      <button className="ym-btn ym-primary" disabled={action.busy}><Send size={16}/>{ui("Надіслати")}</button>
    </form>
  </Modal>
}
