'use client'
import {useDraftField} from '../../useDraftField'
import {keepComposerFocus} from '../visual-viewport'
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type FormEvent,type RefObject} from 'react'
import {Check,CloudCheck,FilePenLine,Link2,LoaderCircle,ListTodo,Paperclip,Reply,Send,Smile,X} from 'lucide-react'
import {mentionsIn,type Mention} from '../../../lib/mentions'
import {roomLabel} from '../../../lib/team'
import {RoomInfo,useMentions} from './mentions'
import {attachmentAccept,roomFromText,chatTarget,reactions,taskFromText,type ChatLine,type Conversation} from '../../../lib/messenger'
import {t} from '../astra-text'
import {ui} from '../../i18n/interface'
import {useMessenger} from '../messenger-state'
import {dateText,readError,send,team} from '../tools'
import {useFeedback} from '../feedback'
import {chats,direct,display,notifyInbox,pretty,previewText,roomPath,shareRecipient} from './common'
import {acceptFile,encodeFile,Preview,VoiceRecorder} from './media'

type Params={row:Conversation;field:RefObject<HTMLTextAreaElement|null>;editing?:ChatLine;last?:ChatLine;edit:(line?:ChatLine)=>void
  sent:()=>void;blocked?:boolean;audience?:()=>void}
const faces=[...reactions,'😀','🥹','😊','😂','😍','🫶','🥳','🫡','😎','🤩','😅','😮','🤝','🙌','💪','✍️','👌','✌️','💡','🚀','⭐','🎯','💜','❓','💯','☕','🎧','🔧','🛠️','📣']

function grow(el:HTMLTextAreaElement){
  el.style.height='0px'
  el.style.height=Math.min(Math.max(el.scrollHeight,42),Math.max(66,Math.min(innerHeight*.19,144)))+'px'
}

export function Composer({field,row,editing,last,edit,sent,blocked,audience}:Params){
  const {outbox}=useMessenger()
  const {to}=row,id=chatTarget(to),group='room' in to
  useSyncExternalStore(outbox.subscribe,outbox.snapshot,outbox.snapshot)
  const note=outbox.get(to,row.draft)
  const [emoji,palette]=useState(false),[recording,record]=useState(false)
  const [change,setEdit]=useState<{text:string;mentions?:Mention[]}>(),[busy,wait]=useState(false),[error,fail]=useState('')
  const upload=useRef<HTMLInputElement>(null)
  const lock=useRef(false)
  const {cue}=useFeedback()
  const raw=editing?change?.text??editing.body:note.text
  const original=editing?.mentions?.flatMap(n=>n.ref?[{handle:n.handle,ref:n.ref}]:[])
  const names=editing?(change?change.mentions:original):note.mentions
  const post=roomFromText(raw)
  const link=post?.link??taskFromText(raw)
  const suffix=link?(raw===link?'':'\n')+link:''
  const value=link?raw.slice(0,-suffix.length):raw
  useDraftField(value,JSON.stringify([id,editing?.id]),field)
  const disabled=!!blocked||busy||note.state==='sending'
  const attachment=editing?undefined:note.file
  const ready=!!(raw.trim()||attachment)&&(editing||note.state!=='unconfirmed')&&!disabled&&!recording&&!note.other&&(!editing||raw.trim()!==editing.body||JSON.stringify(names??[])!==JSON.stringify(original??[]))
  const tags=useMentions({room:group?to.room:undefined,field,value,names,disabled:disabled||recording||!!note.other||(emoji&&!audience),
    replace:(text,selected)=>update(text,false,selected),warn:fail})
  useEffect(()=>{
    const destination=JSON.parse(id)
    const to=destination[0]==='room'?{room:destination[1]}:{peer:destination[1],revision:destination[2]}
    return ()=>outbox.release(to)
  },[id,outbox])
  useLayoutEffect(()=>{
    const el=field.current
    if(!el)return
    grow(el)
  },[value,field])
  function update(input:string,removeTask=false,selected:Mention[]|undefined=names){
    fail('')
    const text=link&&!removeTask?[input,link].filter(Boolean).join('\n'):input
    const mentions=mentionsIn(text,selected)
    if(editing)setEdit({text,mentions})
    else outbox.update(to,row.draft,{text,mentions})
  }
  function insert(text:string){
    const el=field.current
    if(!el)return
    const i=el.selectionStart,j=el.selectionEnd
    if(value.length+text.length-(j-i)>el.maxLength)return
    update(value.slice(0,i)+text+value.slice(j))
    palette(false);el.focus({preventScroll:true})
    requestAnimationFrame(()=>el.setSelectionRange(i+text.length,i+text.length))
  }
  function stage(file?:File,warning=''){
    if(disabled||editing)return
    fail(warning);palette(false)
    if(warning)return
    try{outbox.update(to,row.draft,{file:file?acceptFile(file):undefined})}
    catch{fail(t('imInvalid')+' '+t('imSize'))}
  }
  async function submit(e:FormEvent){
    e.preventDefault()
    if(!ready||lock.current||field.current?.value!==value)return
    lock.current=true;tags.close();wait(true);fail('');palette(false)
    async function verifyLink(body:string){
      const source=roomFromText(body)
      if(!source||'room' in to)return
      const peer=await shareRecipient({room:source.room,id:source.at},to,AbortSignal.timeout(10000)).catch(()=>undefined)
      if(!peer)throw new Error(t('imShareUnavailable'))
    }
    try{
      if(editing){
        await verifyLink(raw.trim())
        await send(chats,{action:'edit',to,id:editing.id,revision:editing.revision,body:raw.trim(),mentions:names})
        edit();setEdit(undefined);cue('saved')
      }else{
        const ok=await outbox.deliver(to,row.draft,async n=>{
          const reply=n.quote?.id,body=n.text.trim()
          await verifyLink(body)
          if(n.file){
            return send(team+'chat-file',{id:n.nonce,to,body,mentions:n.mentions,reply:reply??null,version:n.version,...await encodeFile(n.file)})
          }else if('room' in to){
            return send(roomPath(to.room),{action:'send',id:n.nonce,body,mentions:n.mentions,reply:reply??null,draftVersion:n.version})
          }else{
            return send(direct,{action:'send',kind:'chat',recipientId:to.peer,recipientRevision:to.revision,
              requestId:n.nonce,threadId:row.thread,body,reply,draftVersion:n.version})
          }
        })
        if(ok){sent();cue('sent')}
      }
      notifyInbox()
    }catch(e){
      fail(names?.length&&(e as {status?:number})?.status===409?t('imTagGone'):ui(readError(e)));cue('error');notifyInbox()
    }finally{
      lock.current=false;wait(false)
      if(matchMedia('(pointer:fine)').matches)requestAnimationFrame(()=>field.current?.focus({preventScroll:true}))
    }
  }
  const cancel=()=>{
    if(editing){edit();setEdit(undefined)}
    else outbox.update(to,row.draft,{quote:undefined})
    field.current?.focus({preventScroll:true})
  }
  const quote=note.quote
  return <><form className="ym-compose im-writer" onPointerDown={keepComposerFocus} onSubmit={submit} data-recording={recording} data-ready={ready}
    onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}}
    onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();if(!recording)stage(e.dataTransfer.files[0])}}}>
    {error&&<div className="im-alert" role="alert">{error}<button type="button" aria-label={t('imCancel')} onClick={()=>fail('')}><X size={16}/></button></div>}
    {!error&&!editing&&note.state==='unconfirmed'&&<div className="im-alert" role="status">{ui('Надсилання не підтверджено')}
      <button type="button" disabled={busy} onClick={()=>outbox.retry(to)}>{ui('Перевірити надсилання')}</button></div>}
    {!error&&!editing&&note.state==='unsent'&&<div className="im-alert" role="status">{ui('Повідомлення не надіслано')}
      <button type="submit" disabled={!ready}>{ui('Повторити')}</button></div>}
    {!error&&note.state==='error'&&<div className="im-alert" role="status">{t('imNotSaved')}
      <button type="button" onClick={()=>outbox.retry(to)}>{ui('Повторити')}</button></div>}
    {note.other&&<div className="im-alert im-race" role="alert">
      <strong>{t('imConflict')}</strong><bdi>{note.other.text||note.other.quote?.body||t('imDraftEmpty')}</bdi>
      <button type="button" onClick={()=>outbox.choose(to,true)}>{t('imMine')}</button>
      <button type="button" onClick={()=>outbox.choose(to,false)}>{t('imTheir')}</button>
    </div>}
    {(editing||quote)&&<div className="ym-between im-preview">
      {editing?<FilePenLine size={18}/>:<Reply size={18}/>}
      <div><b dir="auto">{editing?t('imNowEdit'):pretty(quote!.author)}</b><small dir="auto">{previewText(editing?editing.body:quote?.body||t('imFiles'))}</small></div>
      <button className="ym-icon" type="button" disabled={disabled} aria-label={t(editing?'imCancel':'imReplyCancel')} onClick={cancel}><X size={17}/></button>
    </div>}
    {link&&<div className="ym-between im-preview im-task-note">
      {post?<Link2 size={18}/>:<ListTodo size={18}/>}
      <div><b>{post?ui(roomLabel(post.room)):t('imLinkTask')}</b><small>{post?t('imPostAttached'):dateText(link.slice(-10),true)}</small></div>
      <button className="ym-icon" type="button" disabled={disabled} aria-label={t(post?'imCancel':'imUnlinkTask')}
        onClick={()=>{update(value,true);field.current?.focus()}}><X size={17}/></button>
    </div>}
    {attachment&&<Preview file={attachment} remove={()=>stage()}/>}
    {emoji&&<div className="im-faces" role="group" aria-label={t('imSticker')}>
      {faces.map(icon=><button type="button" key={icon} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(icon)}>{icon}</button>)}
    </div>}
    {tags.panel}
    <div className="im-compose-row">
      {!editing&&<>
        <input hidden type="file" ref={upload} accept={attachmentAccept} aria-label={t('imAttach')}
          onChange={e=>{if(e.target.files?.length)stage(e.target.files[0]);e.target.value=''}}/>
        <button type="button" disabled={disabled||recording} title={t('imAttach')+' · '+t('imSize')} aria-label={t('imAttach')}
          onClick={()=>upload.current?.click()}><Paperclip size={20}/></button></>}
      <div className="im-input">
        <textarea dir="auto" ref={field} placeholder={ui('Написати в {0}',display(row))} aria-label={t('imWrite')}
          readOnly={disabled||recording} maxLength={(group?4000:8000)-(link?link.length+1:0)} rows={1}
          onPaste={e=>{if(e.clipboardData.files.length&&!editing&&!recording){e.preventDefault();stage(e.clipboardData.files[0])}}}
          {...tags.props}
          onChange={e=>{update(e.target.value);tags.scan(e.currentTarget)}}
          onClick={e=>tags.scan(e.currentTarget)}
          onBlur={e=>{if(!(e.relatedTarget as Element|null)?.closest?.('.im-pick-tag'))tags.close()}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing||tags.key(e))return
            if(e.key==='Escape'&&(emoji||quote||editing)){e.preventDefault();e.stopPropagation();if(emoji)palette(false);else cancel()}
            if(e.key==='ArrowUp'&&!raw&&!attachment&&!editing&&last&&!recording){e.preventDefault();edit(last)}
            if(e.key==='Enter'&&!e.shiftKey&&(e.ctrlKey||e.metaKey||matchMedia('(pointer:fine)').matches)){
              e.preventDefault();e.currentTarget.form?.requestSubmit()
            }
          }}/>
        {!editing&&raw&&note.state==='synced'&&!attachment&&<span className="im-sync" title={t('imSync')}><CloudCheck aria-label={t('imSync')} size={14}/></span>}
        <button type="button" disabled={disabled||recording} aria-label={t('imSticker')} aria-pressed={emoji} onClick={()=>palette(!emoji)}><Smile size={20}/></button>
      </div>
      {!editing&&!attachment&&!raw&&<VoiceRecorder busy={disabled} record={record} onFile={stage}/>}
      <button className="ym-btn ym-primary" type="submit" disabled={!ready} aria-label={t(busy?'imPending':editing?'imConfirm':'imSend')}>
        {busy?<LoaderCircle size={18}/>:editing?<Check size={20}/>:<Send size={19}/>}
      </button>
    </div>
  </form>
  {group&&audience&&<RoomInfo room={to.room} label={display(row)} close={audience}
    disabled={disabled||recording||!!note.other} pick={person=>{
      palette(false)
      tags.append(person)
    }}/>}
  </>
}
