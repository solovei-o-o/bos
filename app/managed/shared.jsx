import {createContext,useContext,useRef,useLayoutEffect,useState,useEffect} from 'react'
import {X,TriangleAlert,MessageCircle,UsersRound,ListChecks,Wallet,Boxes,Layers,FileCheck2,CheckCircle2,Lock,CalendarDays,Settings,Orbit} from 'lucide-react'
import {Pilot} from '../components/team/pilot'
import {companionFor,levelFor} from '../lib/astra'
export const external={aio:'AIO',adspower:'AdsPower'}
export const Desk=createContext()
export const useDesk=()=>useContext(Desk)
export const initials=n=>n.split(/\s+/).filter(Boolean).slice(0,2).map(x=>Array.from(x)[0]).join('').toUpperCase()
export const person=(s,id)=>s.people.find(m=>m.id===id)
export const today=(n=0)=>{
  let d=new Date()
  d.setDate(d.getDate()+n)
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export const day=(d,l,year=false)=>d?new Intl.DateTimeFormat(l,{day:'numeric',month:'short',year:year?'numeric':undefined}).format(typeof d==='string'?new Date(d+'T12:00'):d):''
export const clock=(n,l)=>new Intl.DateTimeFormat(l,{hour:'2-digit',minute:'2-digit',hour12:false}).format(n)
export const fmt=(n,l)=>day(n,l)+' · '+clock(n,l)
export const before=()=>{const h=new Date().getHours();return h<5?'night':h<12?'morning':h<18?'day':'evening'}
export function dueFor(s,c){
  return c.needsReview||s.me.role==='finance'&&!c.requestedByMe
}
export function tasksFor(s){
  const weights={urgent:3,focus:2,normal:1}
  return s.tasks.filter(a=>!['done','cancelled'].includes(a.status)&&(a.assignee===s.me.id&&a.status!=='review'||a.status==='review'&&a.assignee!==s.me.id&&(a.creator===s.me.id||s.me.role==='owner')))
    .sort((a,b)=>Number(b.status==='review')-Number(a.status==='review')||(a.due||'z').localeCompare(b.due||'z')||weights[b.priority]-weights[a.priority])
}
export const sum=(s)=>[...s.costs.filter(x=>dueFor(s,x)).sort((a,b)=>a.due.localeCompare(b.due)),...tasksFor(s)]
export function useMedia(rule){
  const [on,set]=useState(()=>matchMedia(rule).matches)
  useEffect(()=>{const m=matchMedia(rule),f=()=>set(m.matches);f();m.addEventListener('change',f);return()=>m.removeEventListener('change',f)},[rule])
  return on
}
export const logos={dot:Orbit,chat:MessageCircle,costs:Wallet,tasks:ListChecks,space:Boxes,team:UsersRound,settings:Settings,aio:Boxes,adspower:Layers}
export function IconButton({label,children,className='',...props}){
 return <button type="button" {...props} title={label} aria-label={label} className={'ib '+className}>{children}</button>
}
export function Avatar({m,size=34}){
 if(!m)return null
 return <span className={'avatar tone-'+m.role} style={{width:size,height:size}} aria-hidden="true">{initials(m.name)}</span>
}
export function Face({size,lit=false,joy=false,sad=false,seat}){
 const {s}=useDesk()
 const pref=seat||s.me,lev=seat?1:levelFor(s.xp).level
 return <span className="face" style={{width:size,height:size}}><Pilot pilot={{...companionFor(pref.id),...(seat?{}:s.look??{skin:s.prefs.skin||'lynx',color:s.prefs.color||'violet'})}} alive={lit} joy={joy} sad={sad} level={lev} badge={seat?null:s.look?.badge??null}/></span>
}
export function Pill({label,status,icon:Icon}){
 const {w}=useDesk()
 return <span className={'pill st-'+status}>{Icon&&<Icon size={14}/>}{label||w(status)}</span>
}
export function Empty({icon:Icon=CheckCircle2,title,description,action,children}){
 return <div className="empty"><span className="empty-art"><Icon size={26}/></span><h3>{title}</h3>{description&&<p>{description}</p>}{children}{action}</div>
}
export function Sheet({title,detail,children,cls='',back,onClose}){
 const ref=useRef(null)
 const {w,close,busy,problem}=useDesk()
 const leave=()=>{if(!busy)(onClose||close)()}
 useLayoutEffect(()=>{
   const d=ref.current,last=document.activeElement
   d.showModal()
   const input=d.querySelector('[data-initial]')
   if(input)input.focus({preventScroll:true})
   return ()=>{d.close();if(last?.isConnected)last.focus({preventScroll:true})}
 },[])
 return <dialog ref={ref} className={'sheet '+cls} aria-labelledby="sheet-title" onCancel={e=>{e.preventDefault();leave()}} onClick={e=>{
   if(e.target===ref.current){const r=ref.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)leave()}
 }}>
   <header><div><h2 id="sheet-title">{title}</h2>{detail&&<p>{detail}</p>}</div><IconButton label={w('close')} onClick={leave}><X/></IconButton></header>
   {problem&&<div className="error-note" role="alert"><TriangleAlert size={17}/>{problem}</div>}
   {children}
 </dialog>
}
export function Field({label,full=false,children}){
 return <label className={'field'+(full?' full':'')}><span>{label}</span>{children}</label>
}
export function Send({children,disabled,variant='cta',onClick}){
 const {busy}=useDesk()
 return <button type={onClick?'button':'submit'} className={variant} onClick={onClick} disabled={busy||disabled}>{busy?'…':children}</button>
}
export function Toggle({label,detail,onChange,checked,disabled}){
 return <label className="setting"><span>{label}{detail&&<small>{detail}</small>}</span><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/></label>
}
export function ScopeLine({children}){
 return <p className="scope"><Lock size={14}/>{children}</p>
}
export const formData=e=>{e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget))}
export function Row({item,small=false}){
 const {s,w,l,show}=useDesk()
 const finance=!!item.currency,Icon=finance?Wallet:item.status==='review'?FileCheck2:ListChecks
 const closed=['done','paid','rejected','withdrawn','cancelled'].includes(item.status)
 const due=item.due?item.due===today()?w('today'):day(item.due,l):''
 return <button className={'item'+(small?' small':'')} onClick={()=>show(finance?'bill':'job',{id:item.id})}>
   <span className={'tile '+(finance?'sea':'violet')}><Icon size={19}/></span>
   <span className="grow"><b dir="auto">{item.title}</b><small>
     {!small&&<span>{person(s,finance?item.creator:item.assignee)?.name}</span>}
     {due&&<span className={!closed&&item.due<today()?'late':''}><CalendarDays size={13}/>{due}</span>}
     {small&&w(item.status)}
   </small></span>
   {!finance&&!small&&item.priority!=='normal'&&!closed&&<Pill status={item.priority}/>}
   {finance&&<b dir="ltr" className="price">{new Intl.NumberFormat(l,{maximumFractionDigits:item.decimals,minimumFractionDigits:2}).format(Number(item.minorUnits)/10**item.decimals)+' '+item.currency}</b>}
   {!small&&<Pill status={item.status}/>}
 </button>
}
export function eventLabel(e,w,t){
 const labels={enroll:t('Відкрив простір','Opened the workspace','Открыл пространство','פתיחת המרחב'),
  join:t('Приєднався до команди','Joined the team','В команде','הצטרפות לצוות'),
  launch:t('Перехід у','Opened','Переход в','מעבר אל')+' '+(external[e.detail]||''),task:w('task'),changeTask:t('Оновлено завдання','Updated a task','Задача обновлена','עדכון משימה'),
  message:t('Повідомлення в загальному чаті','Posted in General','Сообщение в общем чате','הודעה בשיחה הכללית'),
  cost:w('newExpense'),issue:w('newInvite'),cancelInvite:w('cancelInvite'),revoke:w('revoke'),review:w('submit'),
  react:t('Реакція на повідомлення','Reacted to a message','Реакция на сообщение','תגובה להודעה'),start:w('doing'),return:w('return'),check:t('Перевірено','Reviewed','Проверено','נבדק'),
  approve:w('approved'),settle:w('paid'),reject:w('rejected'),withdraw:w('withdrawn'),budget:w('budget')+' '+e.detail}
 return labels[e.action]||w(e.action)||w('activity')
}
export function Timeline({events,select,focus}){
 const {s,w,t,l,show,go}=useDesk()
 return <div className="timeline">{events.map(e=>{
    const m=person(s,e.actor),entry=s.tasks.find(x=>x.id===e.target)||s.costs.find(x=>x.id===e.target)
    const jump=()=>entry?show(entry.currency?'bill':'job',{id:e.target}):e.action==='message'?go('chat'):go('space')
    return <button key={e.seq} className={'event'+(focus===e.seq?' selected':'')} onClick={()=>select?select(e):jump()}>
      <Avatar m={m} size={30}/><span className="grow"><b>{eventLabel(e,w,t)}</b><small>{m?.name} {entry?'· '+entry.title:''}</small></span><time title={fmt(e.at,l)}>{day(e.at,l)===day(Date.now(),l)?clock(e.at,l):day(e.at,l)}</time>
    </button>
 })}</div>
}
