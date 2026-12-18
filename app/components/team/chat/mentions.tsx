'use client'
import {useId,useRef,useState,type KeyboardEvent,type RefObject} from 'react'
import {AtSign,LoaderCircle,X} from 'lucide-react'
import {mentionLimit,startingName,type Mention,type MentionChoice} from '../../../lib/mentions'
import type {Room} from '../../../lib/team'
import {ui} from '../../i18n/interface'
import {t} from '../astra-text'
import {Modal,State,useLoad} from '../tools'
import {chats} from './common'

const inRoom=(room:Room)=>chats+'?room='+room+'&people=1'
const matches=(person:MentionChoice,query:string)=>[person.handle,person.label].some(key=>
  key.normalize('NFKC').toLowerCase().includes(query.normalize('NFKC').toLowerCase()))

type Picker={room?:Room;field:RefObject<HTMLTextAreaElement|null>;value:string;names?:Mention[];disabled:boolean
  replace:(value:string,names:Mention[])=>void;warn:(warning:string)=>void}

export function useMentions({room,field,value,names=[],disabled,replace,warn}:Picker){
  const id=useId()
  const list=useRef<HTMLDivElement>(null)
  const [caret,move]=useState<number>()
  const [focus,select]=useState(0)
  const word=room&&!disabled&&caret!==undefined?startingName(value,caret):undefined
  const roster=useLoad<{people:MentionChoice[]}>(room&&word?inRoom(room):null)
  const options=word?roster.data?.people.filter(person=>matches(person,word.query))??[]:[]
  const selected=Math.min(focus,Math.max(0,options.length-1))
  function scan(el:HTMLTextAreaElement){
    move(el.selectionStart===el.selectionEnd?el.selectionStart:undefined)
    select(0)
  }
  const close=()=>move(undefined)
  const add=({handle,ref}:MentionChoice,append=false)=>{
    const el=field.current
    const range=append?{start:value.length,caret:value.length}:word
    if(!range||!el||disabled||el.value!==value)return
    const filtered=names.filter(n=>n.ref!==ref)
    if(filtered.some(n=>n.handle===handle)){warn(t('imTagGone'));close();return}
    if(filtered.length>=mentionLimit){warn(t('imTagMax'));close();return}
    const before=append&&/\S$/u.test(value)?' ':''
    const token=before+'@'+handle+(/^[\s.,;:!?…)]/u.test(value.slice(range.caret))?'':' ')
    const text=value.slice(0,range.start)+token+value.slice(range.caret)
    if(text.length>el.maxLength){warn(ui('Скоротіть текст, щоб додати згадку.'));close();return}
    replace(text,[...filtered,{handle,ref}])
    close()
    const next=range.start+token.length
    if(!append)el.focus({preventScroll:true})
    requestAnimationFrame(()=>{
      if(!el.isConnected||el.value!==text)return
      if(append)el.focus({preventScroll:true})
      el.setSelectionRange(next,next)
    })
  }
  function key(e:KeyboardEvent<HTMLTextAreaElement>){
    if(!word||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)return false
    const k=e.key
    if(k==='Escape')close()
    else if((k==='ArrowDown'||k==='ArrowUp')&&options.length){
      const i=(selected+options.length+(k==='ArrowDown'?1:-1))%options.length
      select(i)
      list.current?.children.item(i)?.scrollIntoView({block:'nearest'})
    }else if((k==='Enter'||k==='Tab')&&options.length)add(options[selected])
    else if(k!=='Enter'||!!roster.data||!!roster.error)return false
    e.preventDefault();e.stopPropagation()
    return true
  }
  const shown=!!word&&(!roster.data||options.length>0||!!roster.error)
  return {close,scan,key,append:(person:MentionChoice)=>add(person,true),props:{
    'aria-autocomplete':'list' as const,'aria-controls':shown?id:undefined,
    'aria-activedescendant':shown&&options.length?id+'-'+selected:undefined,
  },panel:<>
    {shown&&<div className="im-pick-tag" role="listbox" ref={list} id={id} aria-label={t('imTag')}>
      {roster.error?<button type="button" onClick={roster.retry}>{ui('Повторити')}</button>:
        !roster.data?<span role="status"><LoaderCircle size={18}/></span>:
        options.map((person,i)=><button key={person.ref} type="button" role="option" id={id+'-'+i} aria-selected={i===selected}
          onMouseDown={e=>e.preventDefault()} onClick={()=>add(person)}>
          <Name person={person}/>
        </button>)}
    </div>}
    {!!names.length&&<div className="im-addresses">
      {names.map(n=><button type="button" key={n.ref} disabled={disabled} title={t('imTagOff')}
        aria-label={t('imTagOff')+' @'+n.handle}
        onClick={()=>{replace(value,names.filter(p=>p.ref!==n.ref));close();field.current?.focus({preventScroll:true})}}>
        <AtSign size={14}/><bdi>{n.handle}</bdi><X size={13}/></button>)}
    </div>}
  </>}
}

function Name({person}:{person:MentionChoice}){
  return <><i aria-hidden>{Array.from(person.handle)[0]?.toUpperCase()}</i><bdi>{person.label}</bdi><bdi dir="ltr">@{person.handle}</bdi></>
}

// A mention picker is intentionally not a membership list. It excludes the
// sender and anyone they may not address. Access is checked again on send.
export function RoomInfo({room,label,close,pick,disabled}:{
  room:Room;label:string;close:()=>void;pick:(person:MentionChoice)=>void;disabled:boolean
}){
  const [search,look]=useState('')
  const roster=useLoad<{people:MentionChoice[]}>(inRoom(room),16000)
  const query=search.trim().replace(/^@/,'')
  const people=roster.data?.people.filter(person=>matches(person,query))
  return <Modal title={ui('Хто бачить повідомлення')} onClose={close}>
    <div className="ym-stack im-audience">
      <div className="im-permission">
        <strong><bdi>{label}</bdi></strong>
        {room==='general'?<p>{ui('Повідомлення та файли бачить уся команда Workspace bOS.')}</p>:<>
          <p>{ui('Повідомлення та файли бачать учасники відділу й усі, хто має повний доступ до простору.')}</p>
          <p dir="ltr">Founder · Founder’s Assistant · DevOps</p>
        </>}
        <small>{ui('Особисту розмову бачать лише двоє співрозмовників.')}</small>
      </div>
      <strong>{ui('Додати згадку в чернетку')}</strong>
      <State query={roster}/>
      {!roster.error&&people&&<>
        <input type="search" dir="auto" value={search} onChange={e=>look(e.target.value)}
          placeholder={ui('Знайти колегу')} aria-label={ui('Знайти колегу')} maxLength={100}/>
        <div className="im-pick-tag">
          {people.map(person=><button key={person.ref} type="button" disabled={disabled}
            onClick={()=>{close();pick(person)}}><Name person={person}/></button>)}
          {!people.length&&<small role="status">{query?ui('Не знайшли колегу'):ui('Немає кого згадати')}</small>}
        </div>
      </>}
    </div>
  </Modal>
}
