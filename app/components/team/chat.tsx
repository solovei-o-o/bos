'use client'
import {inspect as inspectObject} from '../../lib/scene-actions'
import {watchReads} from '../../lib/refresh-loop.ts'
import {lazy,Suspense,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {Link2,Archive,ArchiveRestore,ArrowLeft,AtSign,Bell,BellOff,Bookmark,CheckCheck,ChevronRight,Hash,LockKeyhole,MessageCircle,MessagesSquare,
  Pin,PinOff,Pencil,Search,SquarePen,UsersRound,X} from 'lucide-react'
import {ServiceContact} from '../service/Signal'
import {chatTarget,iconFor,type ChatFolder,type ChatHit,type ChatTarget,type Conversation,type DialogList} from '../../lib/messenger'
import {roomLabel} from '../../lib/team'
import {api,jsonBody} from '../api'
import {ui} from '../i18n/interface'
import {WorkMenuButton} from '../work-menu/context'
import {PilotBadge,useAstra} from './companion'
import {t} from './astra-text'
import JourneyView from './journey'
import {chatLink,selection,type ThreadChoice,useMessenger} from './messenger-state'
import {providerName,linkSource,LinkSources,RemoteRow,sourcePath,syncLabel,same,type PickSource,type OpenSource} from './chat/sources'
import {type ChatSource,type ChatSources,sourceKey} from '../../lib/chat-sources'
import {canNavigate,send,State,useAction,useLoad,type Desk} from './tools'
import {useChatClock} from './chat/clock'
import {Avatar,chats,Counts,display,notifyInbox,optionsFor,pretty,previewText,Receipt,useInboxRefresh,writing} from './chat/common'
import {NewChat,say} from './chat/spaces'
import {SearchResults} from './chat/search'
import {ConversationView} from './chat/conversation'
import './messenger.css'
import './chat/chats.css'

const TelegramPane=lazy(()=>import('./chat/telegram'))
const SlackPane=lazy(()=>import('./chat/slack'))
type Props={desk:Desk;target?:ThreadChoice;onChoose?:(value:ThreadChoice)=>void}
type Folder='all'|'unread'|'groups'|'people'|'archived'|'saved'|'attention'|`folder:${string}`
const folders=[['all','imAll'],['unread','imUnread'],['groups','imRooms'],['people','imPeople']] as const
const needle=(q:string)=>q.trim().normalize('NFKC').toLowerCase()
export default function Chat({desk,target,onChoose}:Props){
  const {when}=useChatClock()
  const {query:{data:pet}}=useAstra()
  const {drafts,remember,outbox,live,openSlack}=useMessenger()
  useSyncExternalStore(outbox.subscribe,outbox.snapshot,outbox.snapshot)
  const params=new URLSearchParams(location.search)
  const selected=target??selection(params,desk.rooms.map(r=>r.id))
  const {recipient,revision,thread,list,people,room,pane,assistant,tour}=selected
  const personal=!!recipient||!!thread
  const pilot=!!assistant&&!personal&&!room&&!list&&!people
  const allowed=!!room&&desk.rooms.some(r=>r.id===room)
  const state=chatLink(selected)
  const [remote,focus]=useState<{row:ChatSource;quote?:string;state:string}>()
  const [picker,manage]=useState<PickSource>()
  const [pending,setPending]=useState<ChatTarget>()
  const current=remote?.state===state?remote:undefined
  const telegram=!!desk.frontierStatus,slack=!!desk.slack
  const available=telegram||slack
  const connecting=selected.telegram&&telegram||selected.slack&&slack
  const panel=current?.row.provider??(selected.telegram&&telegram?'telegram':selected.slack&&slack?'slack':undefined)
  const empty=!panel&&!pilot&&!allowed&&!personal
  const [folder,setFolder]=useState<Folder>(people&&!personal?'people':'all')
  const [creating,create]=useState<true|ChatFolder>()
  const [filter,setFilter]=useState('')
  const [limit,cap]=useState(100)
  const [origin,returnTo]=useState<{key:string;room:ThreadChoice;id:string}>()
  const from=origin?.key===state?origin:undefined
  const [hit,aim]=useState<{key:string;id:string}>()
  const input=useRef<HTMLInputElement>(null),nav=useRef<HTMLElement>(null)
  const search=needle(filter)
  const preview=tour&&!search&&folder==='all'
  const query=useLoad<DialogList>(preview?null:chats+'?limit='+limit,live?24000:4300)
  useInboxRefresh(query.revalidate)
  const action=useAction(()=>notifyInbox(true))
  const overview=!panel&&(!!selected.list||empty)
  // A Telegram sync already refreshes this list. Keep the slower fallback
  // only outside that view or when no account is linked.
  const linked=useLoad<ChatSources>(telegram&&!preview?sourcePath:null,overview?data=>data?.telegram?0:40000:40000)
  const sources=linked.error?[]:linked.data?.rows??[]
  const updateSources=linked.revalidate
  const syncOpen=!!linked.data?.telegram&&overview
  useEffect(()=>{
    if(!syncOpen)return
    return watchReads(async signal=>{
      try{await api('/api/team/telegram',{method:'POST',signal,...jsonBody({action:'sync'})})}catch{/* Access is rechecked on every list read. */}
      finally{if(!signal.aborted)updateSources()}
    },19000).stop
  },[syncOpen,updateSources])
  const forTarget=(to:ChatTarget)=>sources.find(r=>!r.hidden&&same(to,r.to))
  const visible=sources.filter(r=>!r.hidden&&!r.to&&
    (folder==='all'||folder==='unread'&&!!r.unread||folder===(r.group?'groups':'people'))&&needle(r.name+' '+r.provider+' '+(r.preview??'')).includes(search))
  const connect=useAction(linked.retry)
  const external:OpenSource=(row,quote)=>{
    if(panel&&!canNavigate())return
    manage(undefined);openSlack(undefined);focus({row,quote,state})
  }
  const backRemote=()=>{
    focus(undefined);openSlack(undefined);linked.retry()
    if(!current&&connecting){choose(pending?optionsFor(pending):{list:true});if(pending)manage({to:pending});setPending(undefined)}
  }
  const data=query.data
  const binder=useLoad<{folders:ChatFolder[]}>(preview?null:'/api/team/folders',live?30000:20000)
  useInboxRefresh(binder.revalidate)
  const custom=binder.data?.folders.find(f=>'folder:'+f.id===folder)
  const startRoom=(to?:ChatTarget)=>choose(to?optionsFor(to):{list:true})
  useEffect(()=>{remember(selection(new URL(state,location.origin).searchParams,desk.rooms.map(r=>r.id)))},[remember,state,desk.rooms])
  useEffect(()=>{
    if(data)for(const r of data.rows)outbox.absorb(r.to,r.draft)
  },[outbox,data])
  const choose=(to:ThreadChoice,jump?:string)=>{
    if(panel&&!canNavigate())return
    inspectObject('messages')
    focus(undefined);openSlack(undefined);manage(undefined)
    returnTo(undefined);remember(to);setFilter('')
    setFolder(to.people&&!to.recipient?'people':'all')
    aim(jump?{id:jump,key:chatLink(to)}:undefined)
    if(onChoose)onChoose(to)
    else{
      history.replaceState(history.state,'',chatLink(to))
      window.dispatchEvent(new Event('ym:section'))
    }
  }
  const jump=(m:ChatHit)=>choose(optionsFor(m.to),m.id)
  const name=pet?.pilot.name??'Astra'
  const anchored=useMemo(()=>selected.at?{id:selected.at}:undefined,[selected.at])
  const specialized=folder==='saved'||folder==='attention'
  const personalCount=data?.rows.reduce((n,r)=>n+(r.attention||0),0)??0
  const unread=(data?.rows??[]).reduce((n,r)=>n+r.unread,0)
  const archived=(data?.rows??[]).filter(r=>r.archived)
  const rows=(data?.rows??[]).filter(row=>{
    const to=row.to
    if('room' in to&&!desk.rooms.some(r=>r.id===to.room))return false
    if(custom)return custom.targets.includes(chatTarget(to))&&needle(display(row)).includes(search)
    if(folder==='archived')return !!row.archived&&needle(display(row)).includes(search)
    if(search)return needle(display(row)+' '+(forTarget(to)?.name??'')).includes(search)
    if(row.archived&&folder==='all')return false
    return folder==='all'?!!(forTarget(to)||row.at||row.pinned||row.draft.at||row.typing.length||'room' in to||outbox.get(to,row.draft).file):
      folder==='unread'?row.unread>0:folder==='groups'?'room' in to:folder==='people'?'peer' in to:false
  })
  const active=(r:Conversation)=>panel?false:'room' in r.to?room===r.to.room:recipient===r.to.peer&&(revision===undefined||revision===r.to.revision)||!!thread&&r.thread===thread
  const change=(r:Conversation,key:'pin'|'mute'|'archive')=>{
    void action.run(async()=>{
      await send(chats,{action:key,to:r.to,enabled:key==='pin'?!r.pinned:key==='archive'?!r.archived:!r.muted})
    })
  }
  const suggestions=(data?.rows??[]).filter(r=>'peer' in r.to&&!r.at&&!r.archived).slice(0,4)
  const icon=<button type="button" className="or-chat-tab" data-orbit="talk"
    aria-label={t('orChat')} aria-pressed={pilot&&!panel} onClick={()=>choose({assistant:true})}>
    <span className="im-assistant"><PilotBadge name={name}/></span><span><b><bdi>{name}</bdi></b>
      {drafts.get('assistant')?.text?<small className="ym-draft">{t('savedText')}</small>:<small>{t('assistName')}</small>}
    </span><ChevronRight size={16}/>
  </button>
  function folderOf(key:Folder){
    setFolder(key);setFilter('')
    nav.current?.scrollTo(0,0)
    if(key==='people')input.current?.focus()
  }
  const peerURL=recipient?'peer='+encodeURIComponent(recipient)+(revision===undefined?'':'&revision='+revision):thread?'thread='+encodeURIComponent(thread):''
  const source=allowed?'room='+room:peerURL
  const backLabel=t(from?'imBackRoom':'chatList')

  return <div className="ym-messenger or-chat" data-list={empty} data-private={pilot&&!panel} data-compact={!!target} data-human={!!source||!!panel}>
    <nav ref={nav} className={'ym-conversations'+(preview?' or-room-map':'')} aria-label={t('chatList')}>
      {preview?<>{icon}<h3>{t('roomsTitle')}</h3>
        {desk.rooms.map(r=><button type="button" data-channel={r.id} key={r.id} onClick={()=>choose({room:r.id})}>
          <i>{r.id==='general'?<Hash size={19}/>:<LockKeyhole size={16}/>}</i>
          <b>{r.space?.title??ui(roomLabel(r.id))}</b><Counts n={r.unread}/>
        </button>)}
        <button className="ym-people-toggle" onClick={()=>choose({people:true})}><UsersRound size={16}/>{t('dmTitle')}</button>
      </>:<>
        <div className="im-list-top">
          <div className="im-tools"><h2>{t(folder==='archived'?'imArchived':'imDesk')}</h2>
            {(!!archived.length||folder==='archived')&&<button type="button" className="ym-icon" title={t('imArchived')}
              aria-label={t('imArchived')} aria-pressed={folder==='archived'} data-chat-folder="archived"
              onClick={()=>folderOf(folder==='archived'?'all':'archived')}><Archive size={18}/></button>}
            <button type="button" className="ym-icon im-attention" aria-label={t('imForMe')} title={t('imMentionsBlurb')}
              aria-pressed={folder==='attention'} data-new={!!personalCount} data-chat-folder="attention"
              onClick={()=>folderOf(folder==='attention'?'all':'attention')}><AtSign size={18}/></button>
            <button className="ym-icon" aria-label={t('imSaved')} title={t('imSaved')} aria-pressed={folder==='saved'}
              data-chat-folder="saved" onClick={()=>folderOf(folder==='saved'?'all':'saved')}><Bookmark size={18}/></button>
            <button type="button" className="ym-icon" aria-label={t('imNew')} title={t('imNew')} data-chat-new onClick={()=>create(true)}>
              <SquarePen size={18}/></button>
          </div>
          <label className="ym-dialog-search"><Search size={16}/><input ref={input} type="search" value={filter}
            aria-label={t('imFind')} placeholder={t(folder==='attention'?'imForMe':folder==='saved'?'imSaved':folder==='people'?'roomSearch':'imFind')} maxLength={120}
            onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&filter){e.preventDefault();e.stopPropagation();setFilter('')}}}/>
            {filter&&<button type="button" aria-label={t('imCancel')} onClick={()=>{setFilter('');input.current?.focus()}}><X size={16}/></button>}
          </label>
          <div className="im-tabs">
            {available&&<button type="button" className="im-sources-add" title={syncLabel()} aria-label={syncLabel()} data-attach-chat
              onClick={()=>manage({})}><Link2 size={16}/></button>}
            {folders.map(([k,label])=><button key={k} type="button" className={k==='people'?'ym-people-toggle':''} data-chat-folder={k}
              aria-pressed={folder===k} onClick={()=>folderOf(k)}>{t(label)}
              {k==='unread'&&unread>0&&<sup>{unread>99?'99+':unread}</sup>}</button>)}
            {binder.data?.folders.map(f=><button key={f.id} type="button" data-chat-folder={f.id} aria-pressed={custom?.id===f.id}
              onClick={()=>folderOf(`folder:${f.id}`)}><bdi>{f.title}</bdi></button>)}
          </div>
          {custom&&<button type="button" className="ym-link yc-f-edit" onClick={()=>create(custom)}><Pencil size={14}/>
            {say('Змінити папку','Изменить папку','Edit folder','עריכת תיקייה')}</button>}
        </div>
        {!specialized&&folder!=='archived'&&(folder==='all'&&!filter||!!search&&needle(name+' '+t('assistName')+' Astra Dot').includes(search))&&icon}
        {!search&&!filter&&!specialized&&(folder==='all'||folder==='unread')&&<ServiceContact unreadOnly={folder==='unread'}/>}
        <State query={query}/>{action.feedback}
        {visible.map(row=><RemoteRow key={sourceKey(row)} row={row} active={!!current&&sourceKey(row)===sourceKey(current.row)} open={external} manage={()=>manage({from:row})}/>)}
        {!specialized&&rows.map(r=>{
          const to=r.to,group='room' in to
          const label=display(r),key=chatTarget(to)
          const note=outbox.get(to,r.draft)
          const other=forTarget(to)
          const latest=other?.at&&other.at>Date.parse(r.at??'1970-01-01')?new Date(other.at).toISOString():undefined
          const date=r.draft.at&&r.draft.at>(latest??r.at??'')?r.draft.at:latest??r.at
          const quote=note.text||note.file?.name||note.quote?.body||''
          // An unsent answer should not hide a new message from a colleague.
          // The draft remains intact in the composer and regains its preview on read.
          const incoming=!!r.at&&r.unread>0&&!r.mine
          const pin=t(r.pinned?'imUnsort':'imSort'),mute=t(r.muted?'imUnmute':'imSilence')
          return <div className="im-row" key={key} data-work-record data-work-record-label={label} data-current={active(r)} data-muted={r.muted}>
            <button className="im-contact" data-channel={group?to.room:undefined} data-peer={!group?to.peer:undefined}
              type="button" aria-pressed={active(r)} onClick={()=>choose(optionsFor(to))}>
              <Avatar row={r}/>
              <span className="im-glance">
                <span><b dir="auto">{label}</b>{other&&<Link2 size={14} aria-label={syncLabel()}/>}{r.muted&&<BellOff size={13} aria-label={t('imNotify')}/>}
                  <span className="im-timestamp">
                    {r.mine&&!group&&!quote&&<Receipt seen={!!r.read}/>}
                    {date&&<time dateTime={date}>{when(date)}</time>}</span>
                </span>
                <span>
                  {!incoming&&r.typing.length?<small className="im-live">{writing(r)}</small>:
                    !incoming&&quote?<small className="im-notice"><em>{t('savedText')} </em><bdi>{previewText(quote)}</bdi></small>:
                    other&&(latest||!r.at)?<small><bdi>{providerName(other)} · {other.preview||other.name}</bdi></small>:
                    <small>{r.at&&group&&r.sender&&<bdi>{r.mine?ui('Ви'):pretty(r.sender)} · </bdi>}
                      {r.attachment&&iconFor(r.attachment.type)+' '}<bdi>{previewText(r.preview||'')||r.attachment?.name||
                      (group?t('imEmpty'):t('threadPrivate'))}</bdi></small>}
                  {incoming&&quote&&<SquarePen size={14} className="im-kept-draft" role="img" aria-label={t('savedText')}/>}
                  {!!r.attention&&<AtSign className="im-called" size={15} aria-label={t('imCalled')}/>}
                  {r.unread?<Counts n={r.unread}/>:r.pinned?<Pin size={14} aria-label={t('imUnsort')}/>:null}
                </span>
              </span>
            </button>
            <WorkMenuButton record name={label} items={[
              available&&{label:syncLabel(),icon:Link2,run:()=>manage({to})},
              {label:pin,icon:r.pinned?PinOff:Pin,run:()=>change(r,'pin')},
              {label:mute,icon:r.muted?Bell:BellOff,run:()=>change(r,'mute')},
              {label:t(r.archived?'imRevive':'imArchive'),icon:r.archived?ArchiveRestore:Archive,run:()=>change(r,'archive')},
            ]}/>
          </div>
        })}
        {!search&&folder==='all'&&rows.length<5&&!!suggestions.length&&<section className="im-companions">
          <h3>{t('imPeople')}</h3>
          {suggestions.filter(r=>!rows.includes(r)).map(r=><button type="button" key={chatTarget(r.to)} onClick={()=>choose(optionsFor(r.to))}>
            <Avatar row={r}/><span dir="auto">{display(r)}</span>
          </button>)}
        </section>}
        {data?.more&&limit<400&&<button type="button" className="ym-link" onClick={()=>cap(n=>Math.min(400,n+100))}>{t('imMore')}</button>}
        {data&&!search&&!specialized&&!rows.length&&!visible.length&&<p className="ym-empty">{folder==='unread'?<><CheckCheck size={20}/>{t('imRead')}</>:t('imNone')}</p>}
        {data&&!custom&&folder!=='archived'&&(search||specialized)&&<SearchResults key={folder} q={search} initial={specialized?folder:'all'} rows={data.rows} jump={jump}/>}
      </>}
    </nav>
    {creating&&<NewChat key={creating===true?'create':creating.id} close={()=>{create(undefined);if(creating!==true)folderOf('all')}} open={startRoom}
      initial={creating===true?undefined:'folder'} folder={creating===true?undefined:creating}/>}
    {picker&&<LinkSources picker={picker} rooms={data?.rows??[]} sources={linked.error?undefined:linked.data} telegram={telegram} slack={slack}
      failure={linked.error} close={()=>manage(undefined)} add={p=>{setPending(picker.to);choose(p==='telegram'?{telegram:true}:{slack:true})}} open={external} load={linked.retry}/>}
    <section className="ym-chat-window" aria-label={t('messengerTitle')}>
      {!empty&&!panel&&<button type="button" className="ym-chat-back" data-return={!!from} aria-label={backLabel} title={backLabel}
        onClick={()=>from?choose(from.room,from.id):choose({list:true})}>
        <ArrowLeft size={20}/><span>{backLabel}</span></button>}
      {panel?<Suspense fallback={<p className="ym-loading">…</p>}>
        {connect.feedback}
        {panel==='telegram'?<TelegramPane key={current?sourceKey(current.row):'telegram'} home={backRemote}
          initial={current?.row.room} epoch={current?.row.epoch} showQuote={current?.quote}/>:
        <SlackPane key={current?sourceKey(current.row):'slack'} home={backRemote} initial={current?.row.room} epoch={current?.row.epoch}
          attach={telegram?async(r,stamp)=>{
            const present=sources.find(s=>s.provider==='slack'&&s.epoch===stamp&&s.room===r.id)
            const item=present??{room:r.id,epoch:stamp,name:r.name,version:0,provider:'slack',group:r.kind!=='direct'} as ChatSource
            if(!present||pending){
              if(!await connect.run(()=>linkSource(item,pending??null),'','saved'))return
            }
            if(pending){choose(optionsFor(pending));setPending(undefined)}else external(item)
          }:undefined}/>}
      </Suspense>:pilot?<JourneyView pane={pane??null}/>:source?<ConversationView key={source} sources={sources} external={external} link={available?to=>manage({to}):undefined} open={startRoom} source={source} start={anchored??(hit?.key===state?hit:undefined)}
        onPost={(to,id)=>{
          if(!desk.rooms.some(r=>r.id===to.room))return
          const previous=room?{room}:recipient?{recipient,revision,people:true}:thread?{thread,people:true}:undefined
          choose(to)
          if(previous)returnTo({key:chatLink(to),room:previous,id})
        }} rows={data?.rows??[]}
        onContact={(to,id)=>{
          const next=optionsFor(to)
          choose(next)
          if(room)returnTo({key:chatLink(next),room:{room},id})
        }}/>:
        <div className="ym-room-empty">
          {preview?<MessageCircle size={32}/>:<MessagesSquare size={32}/>}
          <h2>{t(preview?'orPickChat':'imQuick')}</h2>
          {preview?<p>{t('orPreviewChat')}</p>:<div className="im-suggestions">
            {suggestions.map(r=><button key={chatTarget(r.to)} onClick={()=>choose(optionsFor(r.to))}>
              <Avatar row={r}/><span dir="auto">{display(r)}</span><Counts n={r.unread}/></button>)}
            <button onClick={()=>folderOf('people')}><SquarePen size={17}/>{t('imNew')}</button>
          </div>}
        </div>}
    </section>
  </div>
}
