'use client'
import {keepComposerFocus} from './visual-viewport'
import {useEffect,useRef,useState,type RefObject,type ReactNode} from 'react'
import {ArrowUp,Mic,Plus,ShieldCheck,ShieldAlert,Square} from 'lucide-react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import './agent-bar.css'

type Recognition={
  processLocally:boolean;lang:string;continuous:boolean;interimResults:boolean
  onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null
  onerror:(()=>void)|null;onend:(()=>void)|null
  start:()=>void;stop:()=>void;abort:()=>void
}
type Voice={new():Recognition;available?:(args:{langs:string[];processLocally:true})=>Promise<string>}
type Props={
  field:RefObject<HTMLTextAreaElement|null>;value:string;set:(value:string)=>void;prompt:string
  more:()=>void;permission:()=>void;model:()=>void;title:string;mode?:string;open?:boolean
  remote:boolean;disabled?:boolean;working?:boolean;stop?:()=>void;submit:()=>void;warm?:()=>void
  hint?:ReactNode;test?:boolean
}
export function AgentBar(p:Props){
  const {locale}=useI18n(),w=words(locale)
  const [listening,active]=useState(false),[help,show]=useState(false)
  const recorder=useRef<Recognition|null>(null),token=useRef(0)
  const current=useRef(p)
  current.current=p
  useEffect(()=>{
    const cancel=()=>{token.current++;const r=recorder.current;recorder.current=null;r?.abort();active(false)}
    const hidden=()=>{if(document.hidden)cancel()}
    document.addEventListener('visibilitychange',hidden)
    return ()=>{document.removeEventListener('visibilitychange',hidden);cancel()}
  },[locale,p.disabled,p.working,p.remote])
  const tip=w('Скористайся диктуванням клавіатури. Аудіо в bOS не записується.',
    'Используй диктовку клавиатуры. Аудио в bOS не записывается.',
    'Use keyboard dictation. bOS does not record audio.',
    'אפשר להשתמש בהכתבה של המקלדת. bOS לא מקליט שמע.')
  async function dictate(){
    if(recorder.current){recorder.current.stop();return}
    p.field.current?.focus({preventScroll:true})
    const Speech=(window as unknown as {SpeechRecognition?:Voice}).SpeechRecognition
    const lang=({uk:'uk-UA',en:'en-US',ru:'ru-RU',he:'he-IL'})[locale]
    const turn=++token.current
    // No vendor transcription fallback. In demo the OS keyboard is the only
    // dictation option. A recording is never stored or submitted here.
    const offline=()=>{if(turn===token.current){active(false);recorder.current=null;show(true)}}
    if(!Speech?.available||p.test){offline();return}
    try{
      const state=await Speech.available({langs:[lang],processLocally:true})
      if(turn!==token.current)return
      if(state!=='available'){offline();return}
      const r=new Speech()
      if(!('processLocally' in r)){offline();return}
      r.processLocally=true;r.lang=lang;r.continuous=false;r.interimResults=false
      r.onresult=event=>{
        const text=event.results[0]?.[0]?.transcript?.trim()
        if(!text||turn!==token.current||current.current.working||current.current.disabled)return
        current.current.set([current.current.value.trimEnd(),text].filter(Boolean).join(' ').slice(0,900))
      }
      r.onerror=offline
      r.onend=()=>{if(turn===token.current){recorder.current=null;active(false)}}
      recorder.current=r;show(false);active(true);r.start()
    }catch{offline()}
  }
  const plus=w('Швидкі дії','Быстрые действия','Quick actions','פעולות מהירות')
  const trust=w('Доступ і приватність','Доступ и приватность','Access and privacy','גישה ופרטיות')
  const voice=listening?w('Зупинити диктування','Остановить диктовку','Stop dictation','עצירת הכתבה'):
    w('Диктувати','Диктовать','Dictate','הכתבה')
  const send=w('Надіслати','Отправить','Send','שליחה'),cancel=w('Зупинити','Остановить','Stop','עצירה')
  const canCancel=!!p.stop
  return <form className="ba-bar" onPointerDown={keepComposerFocus} data-ba="composer" onSubmit={e=>{
    e.preventDefault()
    if(!p.working&&!p.disabled&&!listening&&p.value.trim()){show(false);p.submit()}
  }}>
    {(help||listening||p.hint)&&<div className="ba-tip" role="status">{listening?w('Слухаю…','Слушаю…','Listening…','בהאזנה…'):help?tip:p.hint}</div>}
    <textarea name="message" rows={1} dir="auto" maxLength={900} autoComplete="off" ref={p.field} placeholder={p.prompt} aria-label={p.prompt}
      value={p.value} readOnly={p.working} onFocus={p.warm} onChange={e=>{show(false);p.set(e.currentTarget.value)}}
      onKeyDown={e=>{
        if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&(e.metaKey||e.ctrlKey||!matchMedia('(pointer:coarse)').matches)){
          e.preventDefault();e.currentTarget.form?.requestSubmit()
        }
      }}/>
    <div className="ba-controls">
      <button type="button" aria-label={plus} title={plus} data-ba="plus" aria-expanded={p.open} onClick={p.more}><Plus/></button>
      <button type="button" aria-label={trust} title={trust} data-ba="privacy" data-remote={p.remote} onClick={p.permission}>{p.remote?<ShieldAlert/>:<ShieldCheck/>}</button>
      <button type="button" title={p.title+' '+(p.mode??'')} data-ba="model" onClick={p.model}><bdi>{p.title}</bdi>{p.mode&&<span>{p.mode}</span>}</button>
      <button type="button" aria-pressed={listening} aria-label={voice} title={voice} data-ba="voice" disabled={p.working||p.disabled} onClick={()=>void dictate()}><Mic/></button>
      {canCancel?<button type="button" data-ba="stop" aria-label={cancel} title={cancel} onClick={p.stop}><Square fill="currentColor"/></button>:
        <button type="submit" disabled={p.disabled||p.working||listening||!p.value.trim()} data-ba="go" aria-label={send} title={send}><ArrowUp/></button>}
    </div>
  </form>
}
