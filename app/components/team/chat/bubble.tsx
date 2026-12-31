'use client'
import {useChatClock} from './clock'
import {useRef,type TouchEvent} from 'react'
import {namesIn,type MentionView} from '../../../lib/mentions'
import type {Room} from '../../../lib/team'
import {Forward,Link2,Bookmark,BookmarkMinus,Copy,FilePenLine,ListPlus,ListTodo,MessageCircle,MessagesSquare,Pin,PinOff,Reply,SmilePlus,Trash2} from 'lucide-react'
import {Poll} from './poll'
import {canManage,canPost,roomFromText,roomPathAt,reactions,taskFromText,type ChatLine,type Conversation,type Reaction} from '../../../lib/messenger'
import {ui} from '../../i18n/interface'
import {WorkMenuButton} from '../../work-menu/context'
import {t} from '../astra-text'
import {useCopyText} from '../feedback'
import {Media} from './media'
import {useMessenger} from '../messenger-state'
import {display,pretty,previewText,Receipt} from './common'

type Props={row:Conversation;m:ChatLine;follow:boolean;highlight:boolean;unread:boolean;palette:boolean
  react:(icon:Reaction)=>void;toggle:()=>void;answer:()=>void;jump:(id:string)=>void
  featured?:boolean;announce?:()=>void
  post:(to:{room:Room;at:string},id:string)=>void;allowed:Room[]
  contact?:(to:NonNullable<ChatLine['contact']>,id:string)=>void;discussion:()=>void;openTask?:(path:string)=>void
  edit:()=>void;save:()=>void;erase:()=>void;task?:()=>void}
const external=/https?:\/\/[^\s<>"\u202a-\u202e\u2066-\u2069]+/igu
function marked(text:string,names:MentionView[]|undefined,key:number){
  if(!names?.length)return text
  const parts=[]
  let at=0
  for(const id of namesIn(text)){
    const name=names.find(n=>n.handle===id.handle)
    if(!name)continue
    parts.push(text.slice(at,id.start),<bdi key={key+id.start} className="im-highlight" data-me={name.mine}>@{name.handle}</bdi>)
    at=id.end
  }
  return [...parts,text.slice(at)]
}
function Body({text,names}:{text:string;names?:MentionView[]}){
  if(!text)return null
  const nodes=[]
  let start=0
  for(const match of text.matchAll(external)){
    const href=match[0].replace(/[!…),.;?]+$/u,'')
    let url
    try{url=new URL(href)}catch{continue}
    if(url.username||url.password||!['http:','https:'].includes(url.protocol))continue
    nodes.push(marked(text.slice(start,match.index),names,start))
    nodes.push(<a key={match.index} dir="ltr" href={href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">{href}</a>)
    start=match.index+href.length
  }
  return <p dir="auto">{nodes}{marked(text.slice(start),names,start)}</p>
}

export function Bubble({row,m,post,allowed,highlight,unread,follow,react,answer,toggle,palette,jump,edit,save,erase,task,openTask,contact,discussion,featured,announce}:Props){
  const {stamp,clockText,zone}=useChatClock()
  const {compose}=useMessenger()
  const copy=useCopyText(),name=m.mine?ui('Ви'):pretty(m.author)
  const hold=useRef<{x:number;y:number}|undefined>(undefined)
  function grab(e:TouchEvent){
    const touch=e.touches[0]
    hold.current=touch&&e.touches.length===1&&!(e.target as HTMLElement).closest('button,a,input,audio')?{x:touch.clientX,y:touch.clientY}:undefined
  }
  function swipe(e:TouchEvent){
    const start=hold.current,end=e.changedTouches[0]
    hold.current=undefined
    if(!start||!end||Math.abs(end.clientY-start.y)>36)return
    const sign=e.currentTarget.closest('[dir=rtl]')?-1:1
    if(canPost(row.space)&&(start.x-end.clientX)*sign>66)answer()
  }
  const posting=canPost(row.space)
  const saved=t(m.saved?'imUnpin':'imPin')
  const author=pretty(m.author)
  const link=openTask&&taskFromText(m.body)
  const here='room' in row.to?roomPathAt(row.to.room,m.id):undefined
  function share(){
    if('room' in row.to&&here)compose({
      note:{name:display(row),text:here},post:{room:row.to.room,id:m.id,revision:m.revision}
    })
  }
  const shared=roomFromText(m.body)
  const suffix=link||shared?.link
  const write=m.contact&&contact?()=>contact(m.contact!,m.id):undefined
  const prompt=t('dsWrite')+' · '+author
  return <>
    {unread&&<div className="im-unread">{t('imFresh')}</div>}
    <article data-mine={m.mine} data-work-record data-work-record-label={name+' · '+stamp(m.at)}
      data-message={m.id} data-current={highlight} data-same={follow&&!unread} className="im-line" onTouchStart={grab} onTouchEnd={swipe}
      onTouchCancel={()=>{hold.current=undefined}}>
      <div className="ym-bubble" onDoubleClick={e=>{
        if(!(e.target as HTMLElement).closest('button,a,input')&&!window.getSelection()?.toString())react('❤️')
      }}>
        {!m.mine&&(!follow||unread)&&'room' in row.to&&(write?
          <button type="button" className="im-by" onClick={write} title={prompt} aria-label={prompt}><bdi>{author}</bdi></button>:
          <b className="im-by" dir="auto">{author}</b>)}
        {m.quote&&<blockquote>
          <button type="button" onClick={()=>jump(m.quote!.id)} title={t('imJump')}>
            <bdi>{m.quote.mine?ui('Ви'):pretty(m.quote.author)}</bdi><span dir="auto">{previewText(m.quote.body||t('imFiles'))}</span>
          </button>
        </blockquote>}
        {m.file&&<Media to={row.to} id={m.id} file={m.file}/>}
        <Body names={m.mentions} text={suffix?m.body.slice(0,-suffix.length).trimEnd():m.body}/>
        {m.poll&&'room' in row.to&&<Poll room={row.to.room} id={m.id} canClose={m.editable||!!announce} poll={m.poll}/>}
        {shared&&<button type="button" className="im-task im-post-link" disabled={!allowed.includes(shared.room)}
          onClick={()=>post({room:shared.room,at:shared.at},m.id)}>
          <Link2 size={16}/>{t(allowed.includes(shared.room)?'imSeePost':'imNoPost')}</button>}
        {link&&<button type="button" className="im-task" onClick={()=>openTask(link)}>
          <ListTodo size={16}/>{t('imOpenTask')}</button>}
        <div className="im-meta">
          {featured&&<Pin size={12} aria-label={t('imNotice')}/>}
          {m.saved&&<Bookmark fill="currentColor" size={12} aria-label={t('imSavedHere')}/>}
          {m.edited&&<span>{t('imEdited')}</span>}
          <time dateTime={m.at} title={stamp(m.at)+' · '+zone}>{clockText(m.at)}</time>
          {m.mine&&<Receipt seen={m.read}/>}
        </div>
        {!!m.reactions.length&&<div className="im-reactions">
          {m.reactions.map(({icon,n,me})=><button type="button" key={icon} aria-pressed={me} onClick={()=>react(icon)}>
            {icon} <span>{n}</span></button>)}
        </div>}
        {!!m.answers&&<button type="button" className="im-answers" onClick={discussion} title={t('imDiscussion')}>
          <MessagesSquare size={16}/>{t('imAnswers')}<b>{m.answers}</b></button>}
        {palette&&<div className="im-emoji" role="group" aria-label={t('imReact')}>
          {reactions.map(icon=><button key={icon} type="button" onClick={()=>react(icon)}
            aria-pressed={m.reactions.some(r=>r.me&&r.icon===icon)}>{icon}</button>)}
        </div>}
      </div>
      <div className="im-quick">
        {posting&&<button type="button" aria-label={t('imAnswer')+' · '+author} title={t('imAnswer')} onClick={answer}><Reply size={16}/></button>}
        <button type="button" aria-label={t('imReact')} title={t('imReact')} onClick={toggle} aria-pressed={palette}><SmilePlus size={16}/></button>
        <WorkMenuButton record name={name+' · '+clockText(m.at)} items={[
          posting&&{label:t('imAnswer'),icon:Reply,run:answer},
          {label:t('imReact'),icon:SmilePlus,run:toggle},
          {label:t('imDiscussion'),icon:MessagesSquare,run:discussion},
          !!write&&{label:prompt,icon:MessageCircle,run:write!},
          !!m.body&&{label:ui('Скопіювати повідомлення'),icon:Copy,run:()=>void copy(m.body)},
          !!here&&{label:t('imShare'),icon:Forward,run:share},
          !!here&&{label:t('imRoomLink'),icon:Link2,run:()=>void copy(here!)},
          {label:saved,icon:m.saved?BookmarkMinus:Bookmark,run:save},
          !!announce&&{label:t(featured?'imWithdraw':'imAnnounce'),icon:featured?PinOff:Pin,run:announce!},
          !!m.body&&!!task&&{label:t('imAsTask'),icon:ListPlus,run:task!},
          posting&&m.editable&&!m.poll&&{label:t('imEdit'),icon:FilePenLine,run:edit},
          (m.editable||canManage(row.space))&&{label:t('imRemove'),icon:Trash2,run:erase,destructive:true},
        ]}/>
      </div>
    </article>
  </>
}
