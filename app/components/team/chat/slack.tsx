'use client'
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowUp,Check,CornerDownRight,Globe2,Hash,LockKeyhole,MessageCircle,MoreHorizontal,
  Paperclip,PenLine,RefreshCw,Search,Trash2,Unplug,UsersRound,X} from 'lucide-react'
import {icons,type SlackIcon,type SlackRoom,type SlackRooms,type SlackStatus,type SlackMessage,type SlackThread} from '../../../lib/slack'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import {api,jsonBody} from '../../api'
import {State,refresh,send,signIn,useAction,useDraftGuard,useLoad} from '../tools'
import {useMessenger,useThreadDraft} from '../messenger-state'
import {useFeedback} from '../feedback'
import {t} from '../astra-text'
import './slack.css'

const path='/api/team/slack'
const useText=()=>words(useI18n().locale)
const empty=()=>{}
const unique=<T,>(rows:T[],key:(v:T)=>string)=>Array.from(new Map(rows.map(r=>[key(r),r])).values())
const add=(old:SlackRooms,data:SlackRooms)=>({...data,rooms:unique([...old.rooms,...data.rooms],r=>r.id)})
function append(old:SlackThread,data:SlackThread){
  const messages=unique([...old.messages,...data.messages],r=>r.ts).sort((a,b)=>Number(a.ts)-Number(b.ts))
  return {...data,root:data.root??old.root,messages}
}
// Read-only calls use POST to keep channel ids, thread ids and paging cursors
// out of URLs, navigation history and reverse-proxy access logs.
function usePage<T extends {next?:string}>(active:boolean,args:object,interval:number,merge:(a:T,b:T)=>T){
  const key=JSON.stringify(args),tr=useText()
  const [state,set]=useState<{key:string;data?:T;error?:string;busy?:boolean}>()
  const ref=useRef<AbortController|null>(null),until=useRef(0)
  const call=useCallback(async(cursor?:string,force=false)=>{
    if(!active||document.hidden||Date.now()<until.current||ref.current&&!force)return
    ref.current?.abort()
    const r=new AbortController()
    ref.current=r
    set(old=>({key,busy:true,data:old?.key===key?old.data:undefined}))
    try{
      const data=await api<T>(path,{method:'POST',signal:r.signal,...jsonBody({...JSON.parse(key),cursor})})
      if(r.signal.aborted)return
      set(old=>({key,data:cursor&&old?.key===key&&old.data?merge(old.data,data):data}))
    }catch(error){
      if(r.signal.aborted)return
      const e=error as {message:string;status?:number;code?:string}
      if(e.status===401){location.replace('/crm');return}
      if(e.status===429)until.current=Date.now()+1000*(Number(e.message.match(/\d+/)?.[0])||60)
      // Discard previously received Slack text if the server cannot verify
      // the current grant or channel membership.
      set({key,error:e.message})
    }finally{if(ref.current===r)ref.current=null}
  },[active,key,merge])
  useEffect(()=>{
    if(!active)return
    const update=()=>void call()
    const handle=window.setInterval(update,interval)
    update()
    document.addEventListener('visibilitychange',update)
    return ()=>{
      clearInterval(handle)
      document.removeEventListener('visibilitychange',update)
      ref.current?.abort();ref.current=null
    }
  },[active,call,interval])
  const result=active&&state?.key===key?state:undefined
  const retry=useCallback(()=>void call(undefined,true),[call])
  const more=result?.data?.next
  return {data:result?.data,busy:!!result?.busy,retry,error:result?.error,
    load:more?<button disabled={result?.busy} className="ym-link bs-more" onClick={()=>void call(more)}>{tr('Ще','Ещё','Load more','עוד')}</button>:null}
}

function SlackBadge(){
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 32 32">
    {['#36c5f0','#2eb67d','#ecb22e','#e01e5a'].map((color,i)=><g key={color} transform={'rotate('+90*i+' 16 16)'} fill={color}>
      <rect x="1" y="9" width="14" height="6" rx="3"/><path d="M15 7h-3a3 3 0 1 1 3-3Z"/>
    </g>)}
  </svg>
}
function SymbolFor({room:r}:{room:SlackRoom}){
  const Icon=r.kind==='direct'?MessageCircle:r.kind==='group'?UsersRound:r.kind==='private'?LockKeyhole:Hash
  return <i data-kind={r.kind}><Icon size={19}/></i>
}
type Props={home:()=>void;initial?:string;epoch?:string;attach?:(channel:SlackRoom,stamp:string)=>void}
export default function SlackPane({home,initial,epoch,attach}:Props){
  const tr=useText()
  const q=useLoad<SlackStatus>(path,60000)
  const [warn,setWarn]=useState(false)
  const action=useAction(q.retry)
  const mark=q.data?.connected?q.data.stamp:undefined
  const {slack,openSlack}=useMessenger()
  const channel=mark&&(!epoch||epoch===mark)?initial??(!attach&&slack?.stamp===mark?slack.channel:undefined):undefined
  const root=slack?.stamp===mark&&slack?.channel===channel?slack?.root:undefined
  const [filter,search]=useState('')
  const list=usePage(!!mark&&!initial,{action:'list',stamp:mark},75000,add)
  const entries=list.data?.rooms.filter(r=>r.name.toLowerCase().includes(filter.trim().toLowerCase()))
  const denied=new URLSearchParams(location.search).get('slack')==='denied'
  const back=tr('Усі чати','Все чаты','All chats','כל הצ׳אטים')
  const remove=tr('Від’єднати Slack','Отключить Slack','Disconnect Slack','ניתוק Slack')
  const connect=tr('Підключити Slack','Подключить Slack','Connect Slack','חיבור Slack')
  const activate=()=>void action.run(()=>signIn('slack','messages'))
  function unlink(){
    if(!mark||!confirm(remove+'?'))return
    void action.run(async()=>{
      const r=await send<{revoked:boolean}>(path,{action:'disconnect',stamp:mark})
      openSlack(undefined)
      setWarn(!r.revoked);refresh()
    })
  }
  const select=(id?:string,root?:string)=>{
    openSlack(id&&mark?{channel:id,stamp:mark,root}:undefined)
  }
  return <div className="bs-slack im-source-panel" data-list={!channel}>
    {!channel&&<div className="im-source-settings" aria-label="Slack">
      <div className="im-list-top">
        <div className="im-tools">
          <button className="ym-icon" onClick={home} title={back} aria-label={back} data-slack="home"><ArrowLeft size={18}/></button>
          <SlackBadge/><h2>Slack</h2>
          {mark&&<><button className="ym-icon" onClick={list.retry} disabled={list.busy} aria-label={tr('Оновити','Обновить','Refresh','רענון')}><RefreshCw size={15}/></button>
            <button className="ym-icon" data-slack="disconnect" aria-label={remove} title={remove} onClick={unlink}><Unplug size={16}/></button></>}
        </div>
        {mark?<label className="ym-dialog-search"><Search size={16}/><input type="search" placeholder={q.data?.title||t('imFind')} aria-label={t('imFind')} maxLength={100} value={filter} onChange={e=>search(e.target.value)}/></label>:<div className="bs-space"/>}
      </div>
      {action.feedback}
      <State query={q}/>
      {warn&&<p className="ym-warning">{tr('Зв’язок видалено. Відклич доступ також у Slack.','Подключение удалено. Отзови доступ также в Slack.','Disconnected here. Also revoke access in Slack.','החיבור הוסר. יש לבטל גישה גם ב־Slack.')}</p>}
      {q.data&&!mark&&<div className="bs-connect">
        <h3>{tr('Робочі розмови','Рабочие чаты','Work conversations','שיחות עבודה')}</h3>
        <p>{tr('Канали й особисті діалоги твого Slack. Команда бачить повідомлення за своїми правами в Slack.',
          'Каналы и переписка из твоего Slack. Доступ к сообщениям определяют права в Slack.',
          'Your Slack channels and DMs. Each person keeps their own Slack access.',
          'הערוצים וההודעות הפרטיות שלך. ההרשאות נקבעות לפי חשבון Slack.')}</p>
        {denied&&<p className="ym-warning">{tr('Перевір робочу адресу та компанію в Slack.','Проверь рабочую почту и компанию в Slack.','Check your work email and Slack workspace.','יש לבדוק את כתובת העבודה וסביבת Slack.')}</p>}
        {q.data.available&&<button className="ym-btn ym-primary" data-slack="connect" onClick={activate} disabled={action.busy}>{connect}</button>}
      </div>}
      {mark&&<><State query={list}/>
        {list.error&&<button className="ym-btn" onClick={activate}>{connect}</button>}
        {entries?.map(r=><div key={r.id} className="im-row bs-room" data-current={channel===r.id}>
          <button data-slack-room={r.id} className="im-contact" aria-pressed={channel===r.id} onClick={()=>attach&&mark?attach(r,mark):select(r.id)}>
            <SymbolFor room={r}/>
            <span className="im-glance"><span><b dir="auto">{r.name}</b>{!!r.unread&&<sup>{r.unread}</sup>}</span>
              <span><small>{r.external?<><Globe2 size={12}/> Slack Connect</>:r.kind==='direct'?t('threadPrivate'):q.data?.title}</small></span>
            </span>
          </button>
        </div>)}
        {entries?.length===0&&<p className="ym-muted bs-connect">{tr('Розмов не знайдено','Нет диалогов','No matches','אין תוצאות')}</p>}
        {list.load}
      </>}
    </div>}
    {channel&&mark&&<Room key={mark+channel+(root??'')} id={channel} stamp={mark} root={root}
        back={()=>{if(root)select(channel);else if(initial){openSlack(undefined);home()}else select()}} discuss={ts=>select(channel,ts)}/>}

  </div>
}

type ChannelView={id:string;stamp:string;root?:string;back:()=>void;discuss:(ts:string)=>void}
function Room({id,stamp,root,back,discuss}:ChannelView){
  const tr=useText(),{locale}=useI18n()
  const q=usePage(true,{action:'room',stamp,channel:id,root},24000,append)
  const target=q.data?.room
  const [open,menu]=useState<string>(),[edit,change]=useState<SlackMessage>(),[updated,setText]=useState('')
  const draft=useThreadDraft(['slack',stamp,id,root??'-'].join(':'))
  useDraftGuard(!!edit&&edit.text!==updated)
  const text=edit?updated:draft.text
  const {cue}=useFeedback()
  const viewport=useRef<HTMLDivElement>(null),near=useRef(true),sent=useRef(false)
  const input=useRef<HTMLTextAreaElement>(null)
  const action=useAction(empty)
  const thread=tr('Гілка','Ветка','Thread','שרשור')
  const ext=tr('Є зовнішні учасники','Есть внешние участники','External participants','משתתפים חיצוניים')
  const ask=tr('Підтвердити дію в спільному каналі Slack Connect?','Подтвердить действие в общем канале Slack Connect?',
    'Confirm this action in a shared Slack Connect channel?','לאשר פעולה בערוץ Slack Connect משותף?')
  const remove=tr('Видалити зі Slack?','Удалить из Slack?','Delete from Slack?','להסיר מ־Slack?')
  const refresh=tr('Оновити','Обновить','Refresh','רענון')
  const title=tr('Повідомлення у Slack','Сообщение в Slack','Message on Slack','הודעה ב־Slack')
  const pending=tr('Підтвердити','Подтвердить','Confirm','אישור')
  const submit=tr('Надіслати у Slack','Отправить в Slack','Send to Slack','שליחה ל־Slack')
  const reaction=(m:SlackMessage,name:string)=>m.reactions.some(k=>k.name===name&&k.mine)
  const final=q.data?.messages.at(-1)?.ts
  useLayoutEffect(()=>{
    const el=viewport.current
    if(!el||!q.data)return
    if(near.current||sent.current){el.scrollTop=el.scrollHeight;sent.current=false}
  },[final,q.data])
  function cancel(){change(undefined);setText('')}
  async function mutate(command:object,accept?:()=>void){
    if(action.busy||!target||target.external&&!confirm(ask))return
    const success=await action.run(()=>send(path,{id:crypto.randomUUID(),stamp,channel:id,external:target.external,...command}))
    if(success){accept?.();menu(undefined);cue('saved');q.retry()}
  }
  const react=(m:SlackMessage,icon:string)=>void mutate({action:'react',icon,ts:m.ts,enabled:!reaction(m,icon)})
  function submitText(){
    if(!text.trim()||text.length>3000)return
    if(edit)void mutate({action:'update',ts:edit.ts,text},cancel)
    else if(draft.requestId)void mutate({action:'send',root,text,id:draft.requestId},()=>{sent.current=true;draft.sent()})
  }
  const lines=q.data?.messages??[]
  function message(m:SlackMessage,first=false){
    const shown=open===m.ts
    const time=new Date(m.when)
    return <article data-slack-ts={m.ts} data-own={m.mine} data-first={first} key={m.ts} className="bs-balloon"
      onContextMenu={e=>{if(!window.getSelection()?.toString()){e.preventDefault();menu(m.ts)}}}>
      <div className="bs-who"><b dir="auto">{m.author}</b>
        <button type="button" className="ym-icon" disabled={action.busy} aria-expanded={shown} aria-label={tr('Дії','Действия','Actions','פעולות')}
          onClick={()=>menu(shown?undefined:m.ts)}><MoreHorizontal size={16}/></button>
      </div>
      <p dir="auto">{m.text}</p>
      {m.files.map((name,i)=><small className="ym-row" key={i}><Paperclip size={14}/><bdi>{name}</bdi></small>)}
      <div className="bs-stamp">
        {m.reactions.map(k=><button key={k.name} className="bs-tag" aria-pressed={k.mine} disabled={action.busy||!Object.hasOwn(icons,k.name)}
          onClick={()=>react(m,k.name)}>{icons[k.name as SlackIcon]||':'+k.name+':'} {k.count}</button>)}
        <time dateTime={m.when} title={time.toLocaleString(locale)}>{m.edited?'✎ ':''}{time.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</time>
      </div>
      {!root&&<button className="bs-replies" disabled={action.busy} data-slack="thread" onClick={()=>discuss(m.ts)}><CornerDownRight size={14}/>
        {m.responses?thread+' · '+m.responses:tr('Відповісти','Ответить','Reply','תגובה')}</button>}
      {shown&&<div className="bs-actions">
        <div>{Object.entries(icons).map(([code,symbol])=><button className="ym-icon" key={code} data-slack-icon={code} aria-pressed={reaction(m,code)}
          disabled={action.busy} onClick={()=>react(m,code)}>{symbol}</button>)}</div>
        {m.mine&&<div><button className="ym-link" disabled={action.busy||!!m.files.length} data-slack="edit"
          onClick={()=>{change(m);setText(m.text);menu(undefined);input.current?.focus()}}><PenLine size={14}/>{tr('Редагувати','Изменить','Edit','עריכה')}</button>
          <button className="ym-link" disabled={action.busy} data-slack="delete"
            onClick={()=>{if(confirm(remove))void mutate({action:'remove',ts:m.ts},()=>{if(edit?.ts===m.ts)cancel()})}}>
            <Trash2 size={14}/>{tr('Видалити','Удалить','Delete','מחיקה')}</button></div>}
      </div>}
    </article>
  }
  return <div className="bs-dialog">
    <header>
      <button className="ym-icon bs-back" data-slack="back" aria-label={t('chatList')} onClick={back}><ArrowLeft size={18}/></button>
      {target&&<SymbolFor room={target}/>}
      <div><strong dir="auto">{target?.name??'Slack'}</strong>
        <small>{root?thread:'Slack'}{target?.external&&' · '+ext}</small></div>
      <button className="ym-icon" disabled={q.busy} title={refresh} aria-label={refresh} onClick={q.retry}><RefreshCw size={16}/></button>
    </header>
    <div className="bs-flow" ref={viewport} role="log" aria-live="polite"
      onScroll={e=>{const el=e.currentTarget;near.current=el.scrollTop+el.clientHeight>el.scrollHeight-62}}>
      <State query={q}/>
      {!root&&q.load}
      {q.data?.root&&message(q.data.root,true)}
      {lines.map((m,i)=>{
        const date=new Date(m.when)
        const show=!i||date.toDateString()!==new Date(lines[i-1].when).toDateString()
        return <div className="bs-block" key={m.ts}>
          {show&&<time className="bs-day">{date.toLocaleDateString(locale,{month:'short',day:'numeric'})}</time>}
          {message(m)}
        </div>
      })}
      {root&&q.load}
      {target&&!lines.length&&<small className="bs-day">{t('imEmpty')}</small>}
    </div>
    {target&&<footer>
      {action.feedback}
      {edit&&<div className="ym-between bs-edit"><PenLine size={15}/><bdi>{edit.text}</bdi>
        <button className="ym-icon" onClick={cancel} aria-label={t('imCancel')}><X size={16}/></button></div>}
      <form onSubmit={e=>{e.preventDefault();submitText()}}>
        <textarea value={text} name="slack" dir="auto" ref={input} aria-label={title} placeholder={root?thread+' · Slack':title}
          autoComplete="off" rows={2} maxLength={3000} disabled={action.busy} onChange={e=>edit?setText(e.target.value):draft.set(e.target.value)}
          onKeyDown={e=>{
            if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.shiftKey&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();submitText()}
          }}/>
        <button type="submit" disabled={!text.trim()||action.busy||text.length>3000} className="ym-icon ym-primary" aria-label={edit?pending:submit}>
          {edit?<Check size={18}/>:<ArrowUp size={19}/>}</button>
      </form>
    </footer>}
  </div>
}
