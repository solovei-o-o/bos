'use client'
import {useEffect,useState} from 'react'
import {ArrowUpRight,Check,Link2,Link2Off,MessagesSquare,Plus,Reply,Send,EyeOff,Eye,LockKeyhole} from 'lucide-react'
import {chatTarget,type ChatTarget,type Conversation} from '../../../lib/messenger'
import {sourceKey,type ChatSource,type ChatSources,type OutsideLine} from '../../../lib/chat-sources'
import type {SlackThread} from '../../../lib/slack'
import {api,jsonBody} from '../../api'
import type {Brief} from './telegram'
import {clockText,Modal,send,team,useAction} from '../tools'
import {display,when} from './common'
import {say} from './spaces'
import './sources.css'
export const sourcePath=team+'chat-sources'
export const syncLabel=()=>say('Зв’язати чат','Связать чат','Link chat','קישור שיחה')
export const providerName=(r:ChatSource)=>r.provider==='telegram'?'Telegram':'Slack'
export type OpenSource=(row:ChatSource,quote?:string)=>void
export const same=(a?:ChatTarget,b?:ChatTarget)=>!!a&&!!b&&chatTarget(a)===chatTarget(b)
export const linkSource=(r:ChatSource,to:ChatTarget|null,hidden=false)=>send(sourcePath,
  {provider:r.provider,room:r.room,version:r.version,epoch:r.epoch,to,hidden})

export function RemoteRow({row,active,open,manage}:{row:ChatSource;active:boolean;open:OpenSource;manage:()=>void}){
  const service=providerName(row)
  return <div className="im-row im-remote" data-current={active} data-provider={row.provider}>
    <button type="button" className="im-contact" aria-pressed={active} onClick={()=>open(row)}>
      <i className="im-provider" data-provider={row.provider}>{row.provider==='telegram'?<Send size={19}/>:<MessagesSquare size={20}/>}</i>
      <span className="im-glance"><span><bdi>{row.name}</bdi>
        <span className="im-timestamp">{row.at&&<time>{when(new Date(row.at).toISOString())}</time>}</span></span>
        <span><small><em>{service}</em>{row.preview&&<> · <bdi>{row.preview}</bdi></>}</small>
          {!!row.unread&&<sup>{row.unread}</sup>}</span>
      </span>
    </button>
    <button type="button" className="ym-icon" aria-label={syncLabel()+' · '+row.name} title={syncLabel()} onClick={manage}><Link2 size={16}/></button>
  </div>
}
export type PickSource={to?:ChatTarget;from?:ChatSource}
type Props={sources?:ChatSources;rooms:Conversation[];picker:PickSource;close:()=>void;add:(p:'telegram'|'slack')=>void
  open:OpenSource;load:()=>void;telegram:boolean;slack:boolean;failure?:string}
export function LinkSources({sources,rooms,picker:{to,from},close,add,open,load,telegram,slack,failure}:Props){
  const action=useAction(load)
  const title=rooms.find(r=>same(to,r.to))
  const list=(sources?.rows??[]).filter(r=>!from||sourceKey(from)===sourceKey(r))
  const [query,filter]=useState('')
  const save=async(r:ChatSource,target:ChatTarget|null,hide=false)=>{
    if(r.to&&target&&!same(r.to,target)&&!confirm(say('Перенести зв’язок з іншого чату?','Перенести привязку из другого чата?',
      'Move this link from the other chat?','להעביר את הקישור מהשיחה האחרת?')))return
    if(await action.run(()=>linkSource(r,target,hide),'','saved'))close()
  }
  const separate=say('В окремий чат','В отдельный чат','Show separately','להציג בנפרד')
  const hide=say('Прибрати зі списку','Убрать из списка','Hide from list','הסתרה מהרשימה')
  const restore=say('Показати в чатах','Показать в чатах','Show in chats','הצגה בשיחות')
  return <Modal title={syncLabel()} busy={action.busy} onClose={close}>
    <div className="im-link-dialog">
      <bdi>{from?.name??(title&&display(title))}</bdi>
      <p><LockKeyhole size={14}/> {say('Зв’язок бачиш тільки ти на своїх пристроях. Повідомлення не пересилаються автоматично.',
        'Связь видна только тебе на твоих устройствах. Сообщения не пересылаются автоматически.',
        'Only you see the link across your devices. Messages are never forwarded automatically.',
        'רק לך הקישור גלוי במכשירים שלך. ההודעות אינן מועברות אוטומטית.')}</p>
      {!from&&<div className="ym-row">
        {telegram&&<button className="ym-btn" data-chat-folder="telegram" onClick={()=>add('telegram')}><Plus size={15}/>Telegram</button>}
        {slack&&<button className="ym-btn" data-chat-folder="slack" onClick={()=>add('slack')}><Plus size={15}/>Slack</button>}
      </div>}
      {failure&&<p role="alert">{failure} <button type="button" className="ym-link" onClick={load}>{say('Оновити','Обновить','Reload','רענון')}</button></p>}
      {action.feedback}
      {list.map(r=><div className="im-link-row" key={sourceKey(r)}>
        <button type="button" className="ym-link" onClick={()=>{close();open(r)}}><bdi>{r.name}</bdi> <ArrowUpRight size={14}/></button>
        <small>{providerName(r)} {r.to&&' · '+(rooms.filter(c=>same(c.to,r.to)).map(display)[0]||'bOS')}</small>
        {to&&!same(r.to,to)?<button type="button" className="ym-btn" disabled={action.busy} onClick={()=>void save(r,to)}><Link2 size={15}/>{syncLabel()}</button>:
          r.to?<button type="button" className="ym-btn" disabled={action.busy} onClick={()=>void save(r,null)}><Link2Off size={15}/>{separate}</button>:
          <button type="button" className="ym-btn" disabled={action.busy} onClick={()=>void save(r,null,!r.hidden)}>
            {r.hidden?<Eye size={15}/>:<EyeOff size={15}/>}{r.hidden?restore:hide}</button>}
      </div>)}
      {from&&list[0]&&<>
        <input type="search" className="ym-input" aria-label={syncLabel()} value={query} placeholder={say('Знайти чат','Найти чат','Find a chat','חיפוש שיחה')} onChange={e=>filter(e.target.value)}/>
        {rooms.filter(r=>!r.archived&&display(r).toLowerCase().includes(query.trim().toLowerCase())).map(r=><button key={chatTarget(r.to)}
          className="ym-btn" disabled={action.busy||same(r.to,list[0].to)} onClick={()=>void save(list[0],r.to)}>
          {same(r.to,list[0].to)?<Check size={15}/>:<Link2 size={15}/>}<bdi>{display(r)}</bdi></button>)}
      </>}
    </div>
  </Modal>
}

export function ExternalBubble({line:m,open}:{line:OutsideLine;open:OpenSource}){
  return <article className="im-foreign" data-mine={m.mine} data-provider={m.source.provider}>
    <button type="button" onClick={()=>open(m.source)}><bdi>{providerName(m.source)} · {m.source.name}</bdi><LockKeyhole size={12}/></button>
    <bdi>{m.author}</bdi><p dir="auto">{m.text}</p>
    <time dateTime={m.at}>{clockText(m.at)}</time>
    <button type="button" aria-label={say('Відповісти у ','Ответить в ','Reply in ','תגובה ב־')+providerName(m.source)}
      onClick={()=>open(m.source,m.id)}><Reply size={15}/></button>
  </article>
}

// Keep only the page currently on screen. Do not put channel IDs in URLs,
// service-worker caches or browser storage. An ACL failure clears old data.
export function useOutside(rows:ChatSource[],to?:ChatTarget){
  const refs=JSON.stringify(rows.filter(r=>same(r.to,to)&&!r.hidden).map(({provider,epoch,room,name,group,version})=>({provider,epoch,room,name,group,version})))
  const [page,set]=useState<{key:string;lines:OutsideLine[];error:boolean}>()
  useEffect(()=>{
    if(refs==='[]')return
    const entries=JSON.parse(refs) as ChatSource[]
    let call:AbortController|undefined,alive=true
    const run=async()=>{
      if(document.hidden||call)return
      const controller=new AbortController()
      call=controller
      const read=<T,>(key:string,body:object)=>api<T>(team+key,{method:'POST',signal:controller.signal,...jsonBody(body)})
      const values=await Promise.allSettled(entries.map(async source=>{
        if(source.provider==='telegram'){
          const b=await read<Brief>('telegram',{action:'sync',room:source.room})
          if(!b.rooms.some(r=>r.id===source.room&&r.epoch===source.epoch))throw Error('changed')
          return (b.lines??[]).map(m=>({...m,id:m.id,source,at:new Date(m.at).toISOString()}))
        }
        const s=await read<SlackThread>('slack',{action:'room',channel:source.room,stamp:source.epoch})
        if(s.room.id!==source.room)throw Error('changed')
        return s.messages.map(m=>({id:m.ts,at:m.when,author:m.author,source,text:m.text||m.files.join(', '),mine:m.mine,edited:m.edited}))
      }))
      if(controller.signal.aborted||!alive)return
      call=undefined
      const lines=values.flatMap(v=>v.status==='fulfilled'?v.value:[]).sort((a,b)=>a.at.localeCompare(b.at))
      set({key:refs,lines,error:values.some(v=>v.status==='rejected')})
    }
    const visibility=()=>{if(document.hidden){call?.abort();call=undefined;set(undefined)}else void run()}
    void run()
    const timer=setInterval(run,entries.some(e=>e.provider==='slack')?65000:11000)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{alive=false;call?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visibility)}
  },[refs])
  return page?.key===refs?page:undefined
}
