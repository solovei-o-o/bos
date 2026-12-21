'use client'
import {draftsAllowNavigation} from '../../draft-guard'
import {Fragment,useContext,useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {Link2,Archive,ArchiveRestore,ArrowDown,AtSign,Bell,BellOff,Bookmark,Info,LockKeyhole,Pin,PinOff,Search,Trash2,X,ChartNoAxesColumn,CalendarClock} from 'lucide-react'
import {kyivDay,type Room} from '../../../lib/team'
import {canPost,chatTarget,type ChatTarget,highlightLimit,type Conversation,type Timeline,type ChatLine,type Reaction} from '../../../lib/messenger'
import {ui} from '../../i18n/interface'
import {WorkMenuButton} from '../../work-menu/context'
import {WorkspacePages} from '../panel'
import {useFeedback} from '../feedback'
import {t} from '../astra-text'
import {useMessenger} from '../messenger-state'
import {Modal,openLink,send,State,useAction,useLoad} from '../tools'
import {Avatar,chats,display,direct,notifyInbox,previewText,roomPath,separator,useInboxRefresh,writing} from './common'
import {SpaceInfo,manageLabel,roomDetail,say} from './spaces'
import {SendLater,timeTitle} from './send-later'
import {NewPoll,pollName} from './poll'
import {Notice} from './notice'
import {Discussion} from './discussion'
import {Bubble} from './bubble'
import {Composer} from './composer'
import {ExternalBubble,useOutside,syncLabel,providerName,same,type OpenSource} from './sources'
import {sourceKey,type ChatSource} from '../../../lib/chat-sources'
import {SearchResults,type Filter} from './search'

type Props={sources:ChatSource[];link?:(to:ChatTarget)=>void;external:OpenSource;source:string;open:(to?:ChatTarget)=>void;start?:{id:string};rows:Conversation[];onPost:(to:{room:Room;at:string},id:string)=>void;onContact:(to:NonNullable<ChatLine['contact']>,id:string)=>void}
const sameDay=(a:string,b:string)=>kyivDay(new Date(a))===kyivDay(new Date(b))
type Position={id?:string;cursor?:string;placement?:'start'|'end'}

// Only move the message list. scrollIntoView also scrolls a card or the
// document behind the floating chat. A tall bubble must start on screen.
function showMessage(view:HTMLElement,line:HTMLElement,firstUnread=false){
  const rect=line.getBoundingClientRect()
  const space=view.clientHeight-rect.height
  const inset=firstUnread?48:Math.max(10,space/2)
  view.scrollTop+=rect.top-view.getBoundingClientRect().top-inset
}
function message(view:HTMLElement,id:string){
  return view.querySelector<HTMLElement>('[data-message="'+CSS.escape(id)+'"]')
}
const atEnd=(el:HTMLElement)=>el.scrollHeight-el.scrollTop-el.clientHeight<54

function visibleBottom(scroll:HTMLElement){
  const box=scroll.getBoundingClientRect()
  const point=document.elementFromPoint(box.left+box.width/2,Math.min(innerHeight-1,box.bottom-10))
  return document.hasFocus()&&!document.hidden&&!!scroll.isConnected&&scroll.clientHeight>0&&
    box.bottom<=innerHeight+1&&atEnd(scroll)&&!!point&&scroll.contains(point)
}

export function ConversationView({sources,link,external,source,start,rows,onContact,onPost,open}:Props){
  const {outbox,prepare,live}=useMessenger()
  const {cue,notify}=useFeedback()
  const editor=useContext(WorkspacePages).find(p=>p.id==='plan')
  const [position,move]=useState<Position>(()=>({id:start?.id}))
  const [earlier,origin]=useState(start)
  if(earlier!==start){origin(start);if(start)move({id:start.id})}
  const [filter,look]=useState<Filter>()
  const [text,search]=useState('')
  const [later,schedule]=useState(false)
  const [voting,vote]=useState(false)
  const [audience,inspect]=useState(false)
  const [announcement,confirm]=useState<ChatLine>()
  const [branch,discuss]=useState<string>()
  const [palette,pick]=useState<string>()
  const [editing,edit]=useState<ChatLine>(),[removing,remove]=useState<ChatLine>()
  const [hidden,hold]=useState(false)
  const {cursor,id:anchor}=position
  const path=chats+'?'+source+(cursor?'&'+cursor:anchor?'&around='+encodeURIComponent(anchor):'')
  const query=useLoad<Timeline>(path,live?16000:2300)
  useInboxRefresh(query.revalidate)
  const {data}=query
  const row=data?.row,lines=data?.lines??[],first=lines[0],last=lines.at(-1)
  const liveSources=sources.filter(r=>same(r.to,row?.to)&&!r.hidden)
  const outside=useOutside(liveSources,!cursor&&!anchor&&!query.error?row?.to:undefined)
  const extra=outside?.lines.filter(m=>!data?.older||m.at>=first?.at)??[]
  const lastExternal=extra.at(-1)?.id
  const latest=last?.id
  const action=useAction(()=>notifyInbox(true))
  const bottom=useRef(true),scroll=useRef<HTMLDivElement>(null),entry=useRef<HTMLTextAreaElement>(null)
  const read=useRef(''),arrived=useRef('')
  // Keep the marker at the entry point after receipts advance. Render it
  // before measuring the list, including on browsers without scroll anchoring.
  const [unread,showUnread]=useState<string>()
  if(unread===undefined&&data)showUnread(data.firstUnread??'')
  const current=useRef<Position|undefined>(undefined)
  // An explicit jump to the first unread can span several pages. Advance
  // a receipt only to the last line actually reached, never past a gap.
  const cleared=!filter&&!branch&&(!anchor||anchor===data?.firstUnread||anchor===unread)
  const allKey=row?chatTarget(row.to):''
  useEffect(()=>{
    if(row)outbox.absorb(row.to,row.draft)
  },[row,outbox])
  const jump=(id?:string)=>{
    const view=scroll.current
    const el=id&&view&&message(view,id)
    look(undefined);search('');pick(undefined)
    if(el&&view){
      showMessage(view,el)
      bottom.current=atEnd(view)
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)el.animate([{opacity:.42},{opacity:1}],{duration:580})
      return
    }
    bottom.current=!id;move(id?{id}:{placement:'end'})
  }
  useLayoutEffect(()=>{
    const el=scroll.current
    if(!el||!data)return
    const entering=current.current!==position
    if(entering){ // Snap to the requested message only on navigation.
      current.current=position
      const id=anchor??(position.placement?undefined:data.firstUnread)
      const target=id&&message(el,id)
      if(target)showMessage(el,target,id===data.firstUnread)
      else el.scrollTop=position.placement==='start'?0:el.scrollHeight
      bottom.current=atEnd(el)
    }else if(bottom.current&&latest!==arrived.current){
      // If several messages arrived together, show the first new one.
      // A sent reply and a user-requested jump still go to the very end.
      const index=data.lines.findIndex(line=>line.id===arrived.current)
      const firstNew=data.lines[index+1]
      const target=firstNew&&!data.lines.at(-1)?.mine&&message(el,firstNew.id)
      if(target)showMessage(el,target,true)
      else el.scrollTop=el.scrollHeight
      bottom.current=atEnd(el)
    }
    arrived.current=latest??''
  },[data,latest,anchor,position])
  useLayoutEffect(()=>{
    const el=scroll.current
    if(lastExternal&&el&&bottom.current&&!anchor&&!cursor)el.scrollTop=el.scrollHeight
  },[lastExternal,cursor,anchor])
  const see=useEffectEvent(()=>{
    const el=scroll.current
    if(!el||!row||!last||!cleared||!row.unread||!visibleBottom(el)||read.current===last.id)return
    if(data?.firstUnread&&!lines.some(l=>l.id===data.firstUnread))return
    read.current=last.id
    const request='room' in row.to?send(roomPath(row.to.room),{action:'read',seq:last.seq}):
      send(direct,{action:'read',kind:'chat',threadId:row.thread,throughId:last.id})
    void request.then(()=>notifyInbox()).catch(()=>{read.current=''})
  })
  useEffect(()=>{
    const el=scroll.current
    if(!el||!cleared||!row?.unread)return
    let timer=0
    const check=()=>{clearTimeout(timer);timer=window.setTimeout(see,220)}
    const observer=new IntersectionObserver(check)
    observer.observe(el)
    el.addEventListener('scroll',check)
    window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check)
    document.addEventListener('close',check,true)
    check()
    return ()=>{
      observer.disconnect();clearTimeout(timer)
      el.removeEventListener('scroll',check);window.removeEventListener('focus',check)
      document.removeEventListener('visibilitychange',check);document.removeEventListener('close',check,true)
    }
  },[cleared,latest,allKey,row?.unread,data?.firstUnread])
  useEffect(()=>{
    const el=scroll.current
    if(!el)return
    const resize=new ResizeObserver(()=>{
      if(bottom.current)el.scrollTop=el.scrollHeight
      hold(!bottom.current&&el.scrollHeight-el.scrollTop-el.clientHeight>el.clientHeight*.6)
    })
    resize.observe(el)
    for(const content of el.querySelectorAll<HTMLElement>('.im-file'))resize.observe(content)
    return ()=>resize.disconnect()
  },[latest,allKey])
  if(!data||!row)return <div className="im-state"><State query={query}/>
    {(anchor||cursor)&&<button type="button" className="ym-btn" onClick={()=>jump()}>{t('imLater')}</button>}</div>
  const active=row
  const group='room' in row.to?row.to.room:undefined
  const rooms=rows.flatMap(r=>'room' in r.to?[r.to.room]:[])
  const label=display(row)
  const present=rows.find(r=>chatTarget(r.to)===allKey)
  const typing=present?.typing.length?present:row
  const custom=row.space,posting=canPost(custom)
  const showAccess=!custom&&!!group&&!typing.typing.length
  const detail=typing.typing.length?writing(typing):custom?roomDetail(custom):group?group==='general'?ui('Уся команда Workspace bOS'):ui('Відділ і ролі з повним доступом'):t('threadPrivate')
  const mutate=(command:Record<string,unknown>)=>action.run(async()=>{
    await send(chats,{...command,to:active.to})
  })
  const focus=()=>{requestAnimationFrame(()=>entry.current?.focus({preventScroll:true}))}
  const reply=(line:ChatLine)=>{
    if(!posting)return
    pick(undefined);edit(undefined)
    outbox.update(active.to,active.draft,{quote:{id:line.id,body:line.body.slice(0,150)||line.file?.name||'',author:line.author}})
    cue('menu');focus()
  }
  const react=(m:ChatLine,icon:Reaction)=>{
    pick(undefined);cue('tap')
    void mutate({action:'react',id:m.id,icon:m.reactions.some(r=>r.me&&r.icon===icon)?null:icon})
  }
  const hide=()=>{look(undefined);search('')}
  const pin=t(row.pinned?'imUnsort':'imSort'),mute=t(row.muted?'imUnmute':'imSilence')
  const navigate=(path:string)=>{
    if(!editor)return false
    if(document.querySelector('dialog[open]:not(.ym-messenger-window),[aria-modal=true]')||
      !draftsAllowNavigation()){notify(t('imDeskHold'),'error');return}
    return openLink(path)
  }
  const go=(m:ChatLine)=>{
    if(editor&&m.body&&navigate(editor.href+'&create=task')){
      const [first,...rest]=m.body.trim().split(/\r?\n/u)
      prepare({id:'plan',title:first.slice(0,145),body:[first.slice(145),...rest].join('\n').trim().slice(0,1800)})
    }
  }
  const features=data.highlights??[]
  const unpin=(m:{id:string;revision:number})=>mutate({action:'highlight',id:m.id,revision:m.revision,enabled:false})
  const olderUnread=!!data.firstUnread&&!lines.some(l=>l.id===data.firstUnread) // Never skip an unseen page.
  const merged=[...lines.map((m,i)=>({at:m.at,m,i})),...extra.map(line=>({at:line.at,line}))].sort((a,b)=>a.at.localeCompare(b.at))
  return <section className={'ym-chat im-active'+(group?'':' ym-dm')} data-room={group}
    data-dialogue={group?'room':'private'} data-peer-chat={'peer' in row.to?row.to.peer:undefined}
    onKeyDown={e=>{
      if((e.target as Element).closest('dialog.ym-modal'))return
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();look('all')}
      if(e.key==='Escape'&&!e.defaultPrevented&&(filter||palette)){e.preventDefault();e.stopPropagation();hide();pick(undefined)}
    }}>
    <header className="im-heading" data-work-record data-work-record-label={label}>
      <Avatar row={row}/>
      <div className="im-heading-text">
        <h2><bdi>{label}</bdi>{row.muted&&<BellOff size={14} aria-label={t('imNotify')}/>}</h2>
        <small className={typing.typing.length?'im-live':''}>{group!=='general'&&!typing.typing.length&&<LockKeyhole size={11}/>}
          <bdi className={showAccess?'im-access-long':undefined}>{detail}</bdi>
          {showAccess&&<bdi className="im-access-short">{ui('Хто бачить чат?')}</bdi>}
        </small>
        {group&&<button className="im-room-info" type="button" aria-haspopup="dialog" title={ui('Хто бачить повідомлення')}
          aria-label={ui('Хто бачить повідомлення')+' · '+label} onClick={()=>{hide();pick(undefined);inspect(true)}}>
          <Info size={15}/></button>}
      </div>
      {!!liveSources.length&&<button className="ym-icon im-paired" type="button" title={liveSources.map(providerName).join(', ')}
        aria-label={syncLabel()} onClick={()=>link?.(row.to)}><Link2 size={16}/></button>}
      <div className="or-seat im-seat" aria-hidden/>
      <button type="button" className="ym-icon" title={t('imSearch')} aria-label={t('imSearch')}
        aria-pressed={!!filter} onClick={()=>{if(filter)hide();else look('all')}}><Search size={18}/></button>
      <WorkMenuButton record name={t('imChatActions')} items={[
        !!link&&{label:syncLabel(),icon:Link2,run:()=>link?.(row.to)},
        !!custom&&{label:manageLabel(),icon:Info,run:()=>inspect(true)},
        posting&&{label:timeTitle(),icon:CalendarClock,run:()=>schedule(true)},
        !!group&&posting&&{label:pollName(),icon:ChartNoAxesColumn,run:()=>vote(true)},
        {label:pin,icon:row.pinned?PinOff:Pin,run:()=>void mutate({action:'pin',enabled:!row.pinned})},
        {label:mute,icon:row.muted?Bell:BellOff,run:()=>void mutate({action:'mute',enabled:!row.muted})},
        !!group&&{label:t('imForMe'),icon:AtSign,run:()=>look('attention')},
        {label:t('imSaved'),icon:Bookmark,run:()=>look('saved')},
        {label:t(row.archived?'imRevive':'imArchive'),icon:row.archived?ArchiveRestore:Archive,
          run:()=>void mutate({action:'archive',enabled:!row.archived})},
      ]}/>
    </header>
    <div className="im-history">
      {custom&&custom.kind!=='channel'&&rows.some(r=>r.space?.parent===(custom.parent??custom.id))&&
        <div className="yc-topic-bar">
          {rows.filter(r=>r.space&&(r.space.id===(custom.parent??custom.id)||r.space.parent===(custom.parent??custom.id)))
            .sort((a,b)=>Number(!!a.space?.parent)-Number(!!b.space?.parent)||display(a).localeCompare(display(b)))
            .map(r=><button type="button" key={r.space!.id} aria-pressed={r.space!.id===custom.id} onClick={()=>open(r.to)}>
              {r.space?.parent?'# ':''}<bdi>{display(r)}</bdi></button>)}
        </div>}
      {!!features.length&&<Notice items={features} busy={action.busy} jump={jump} unpin={data.canHighlight?unpin:undefined}/>}
      <div ref={scroll} className="ym-thread" role="log" aria-live="polite" onScroll={e=>{
        const el=e.currentTarget
        bottom.current=atEnd(el)
        hold(!bottom.current&&el.scrollHeight-el.scrollTop-el.clientHeight>el.clientHeight*.6)
      }}>
        {query.error&&<State query={query}/>}
        {data.older&&<button type="button" className="im-older" onClick={()=>move({cursor:'before='+first.seq,placement:'end'})}>
          {t('olderChat')}</button>}
        {outside?.error&&<p className="ym-warning">{say('Зовнішній чат недоступний','Внешний чат недоступен','Linked chat unavailable','השיחה המקושרת אינה זמינה')}</p>}
        {!merged.length&&<p className="ym-empty">{t('imNudge')}</p>}
        {merged.map((entry,n)=>{
          const day=!n||!sameDay(entry.at,merged[n-1].at)
          if('line' in entry)return <Fragment key={sourceKey(entry.line.source)+entry.line.id}>
            {day&&<div className="im-date"><time dateTime={entry.at}>{separator(entry.at)}</time></div>}
            <ExternalBubble line={entry.line} open={external}/>
          </Fragment>
          const {m,i}=entry,prev=lines[i-1]
          const featured=features.some(p=>p.id===m.id)
          return <Fragment key={m.id}>
            {day&&<div className="im-date"><time dateTime={m.at}>{separator(m.at)}</time></div>}
            <Bubble row={row} m={m} follow={!day&&!!prev&&'m' in merged[n-1]&&prev.author===m.author&&prev.contact?.peer===m.contact?.peer&&prev.mine===m.mine&&Date.parse(m.at)-Date.parse(prev.at)<180000}
              highlight={m.id===anchor} unread={m.id===unread} answer={()=>reply(m)} jump={jump}
              palette={palette===m.id} toggle={()=>pick(palette===m.id?undefined:m.id)} react={icon=>react(m,icon)}
              edit={()=>{edit(m);focus()}} save={()=>void mutate({action:'save',id:m.id,enabled:!m.saved})}
              featured={featured} announce={data.canHighlight?()=>{if(featured)void unpin(m);else confirm(m)}:undefined}
              contact={onContact} post={onPost} allowed={rooms} discussion={()=>{pick(undefined);discuss(m.id)}} openTask={editor?navigate:undefined}
              erase={()=>remove(m)} task={editor?()=>go(m):undefined}/>
          </Fragment>
        })}
        {data.newer&&<button type="button" className="im-older" onClick={()=>move({cursor:'after='+last!.seq,placement:'start'})}>
          {ui('Новіші повідомлення')}</button>}
      </div>
      {olderUnread&&!anchor&&!cursor&&<button type="button" className="im-first" onClick={()=>jump(data.firstUnread)}>{t('imFresh')} · {row.unread}</button>}
      {(hidden||anchor||cursor)&&<button className="im-latest" type="button" title={t('imLater')} aria-label={t('imLater')}
        onClick={()=>{hold(false);jump()}}><ArrowDown size={18}/></button>}
      {filter&&<div className="im-search">
        <div className="im-tools">
          <input type="search" value={text} onChange={e=>search(e.target.value)} aria-label={t('imSearch')} maxLength={120}
            placeholder={t('imSearch')} autoFocus/>
          <button type="button" className="ym-icon" aria-label={t('imCancel')} onClick={hide}><X size={20}/></button>
        </div>
        <SearchResults key={filter} initial={filter} rows={[row]} q={text.trim()} to={row.to} jump={h=>jump(h.id)}/>
      </div>}
    </div>
    <div className="im-foot">
      {action.feedback}
      {!!liveSources.length&&<div className="im-route"><strong>bOS · <bdi>{label}</bdi></strong>
        {liveSources.map(r=><button type="button" key={sourceKey(r)} onClick={()=>external(r)} title={r.name}>
          <bdi>{providerName(r)} · {r.name}</bdi></button>)}</div>}
      {posting?<Composer key={editing?.id??allKey} field={entry} row={row} editing={editing} edit={m=>{edit(m);focus()}}
        audience={!custom&&audience?()=>inspect(false):undefined}
        last={lines.findLast(m=>m.editable&&!m.poll&&!!m.body)} blocked={!!query.error}
        sent={()=>{bottom.current=true;showUnread('');if(cursor||anchor)jump();hide()}}/>:
        <button type="button" className="yc-subscribe" onClick={()=>void mutate({action:'mute',enabled:!row.muted})}>
          {row.muted?<Bell size={17}/>:<BellOff size={17}/>}{row.muted?say('Увімкнути сповіщення','Включить уведомления','Turn on notifications','הפעלת התראות'):
            say('Вимкнути сповіщення','Выключить уведомления','Mute notifications','השתקת התראות')}</button>}
    </div>
    {custom&&audience&&<SpaceInfo room={custom.id} close={()=>inspect(false)} open={open}/>}
    {later&&posting&&<SendLater row={row} close={()=>schedule(false)}/>}
    {voting&&posting&&group&&<NewPoll room={group} close={()=>vote(false)}/>}
    {announcement&&data.canHighlight&&<Modal title={t('imAnnounce')} busy={action.busy} onClose={()=>confirm(undefined)}>
      <div className="ym-stack">
        <bdi>{label}</bdi>
        <p>{t(features.length>=highlightLimit?'imMaxHighlights':'imConfirmGroup')}</p>
        <p className="im-excerpt" dir="auto">{previewText(announcement.body)||announcement.file?.name}</p>
        {action.feedback}
        <div className="ym-between">
          <button type="button" className="ym-btn" disabled={action.busy} onClick={()=>confirm(undefined)}>{t('imCancel')}</button>
          {features.length<highlightLimit&&<button type="button" className="ym-btn ym-primary im-approve"
            disabled={action.busy} onClick={()=>void mutate({action:'highlight',enabled:true,id:announcement.id,
              revision:announcement.revision}).then(ok=>{if(ok)confirm(undefined)})}>
            <Pin size={16}/>{t('imAnnounce')}</button>}
        </div>
      </div>
    </Modal>}
    {branch&&<Discussion key={branch} id={branch} to={row.to} close={()=>discuss(undefined)} jump={jump} reply={reply}/>}
    {removing&&<Modal title={t('imRemove')} busy={action.busy} onClose={()=>remove(undefined)}>
      <div className="ym-stack">
        <p>{t('imRemoveHint')}</p><p className="im-excerpt" dir="auto">{removing.body||removing.file?.name}</p>
        {action.feedback}
        <div className="ym-between">
          <button type="button" className="ym-btn" disabled={action.busy} onClick={()=>remove(undefined)}>{t('imCancel')}</button>
          <button type="button" className="ym-btn im-danger" disabled={action.busy} onClick={()=>void mutate({action:'remove',
            id:removing.id,revision:removing.revision}).then(ok=>{if(ok){if(editing?.id===removing.id)edit(undefined);remove(undefined);if(anchor===removing.id)jump()}})}>
            <Trash2 size={16}/>{t('imRemove')}</button>
        </div>
      </div>
    </Modal>}
  </section>
}
