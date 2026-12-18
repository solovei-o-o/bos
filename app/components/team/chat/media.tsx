'use client'
import {useCallback,useEffect,useEffectEvent,useRef,useState} from 'react'
import {Download,FileText,ImageIcon,LoaderCircle,Mic,Pause,Play,Square,Trash2,X} from 'lucide-react'
import {maxFileBytes,audioClip,images,compactSize,types,type Attachment,type ChatTarget} from '../../../lib/messenger'
import {requestTab,tabHeader} from '../../../lib/tab-session'
import {t} from '../astra-text'
import {Modal,team} from '../tools'

export function acceptFile(raw:File){
  const normalized=raw.type.split(';')[0]||(/\.txt$/iu.test(raw.name)?'text/plain':/\.csv$/iu.test(raw.name)?'text/csv':'')
  if(!types.some(format=>format===normalized)||raw.size<1||raw.size>maxFileBytes||
    raw.name.length>140||raw.name.startsWith('.')||/[\\/<>:"|?*\p{Cc}\p{Cf}]/u.test(raw.name))throw Error(t('imInvalid'))
  return raw.type===normalized?raw:new File([raw],raw.name,{type:normalized})
}
export async function encodeFile(file:File){
  const body=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(Error(t('imMissing')))
    reader.onload=()=>resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
  return {type:file.type,name:file.name,data:body}
}
export function usePreview(file?:Blob){
  const [preview,show]=useState<{file:Blob;url:string}>()
  useEffect(()=>{
    if(!file)return
    const url=URL.createObjectURL(file)
    const frame=requestAnimationFrame(()=>show({file,url}))
    return ()=>{cancelAnimationFrame(frame);URL.revokeObjectURL(url)}
  },[file])
  return preview&&preview.file===file?preview.url:undefined
}
async function getFile(path:string,file:Attachment,signal:AbortSignal){
  const tab=await requestTab()
  const res=await fetch(path,{signal,cache:'no-store',redirect:'error',credentials:'same-origin',headers:tab?{[tabHeader]:tab}:{}})
  if(!res.ok||res.headers.get('content-type')!==file.type||file.size>maxFileBytes)throw Error(t('imMissing'))
  const blob=await res.blob()
  if(blob.size!==file.size)throw Error(t('imMissing'))
  return blob
}
function duration(s:number){
  const n=Number.isFinite(s)?Math.floor(s):0
  return String(Math.floor(n/60))+':'+String(n%60).padStart(2,'0')
}
export function AudioNote({url}:{url:string}){
  const ref=useRef<HTMLAudioElement>(null)
  const [playing,play]=useState(false),[at,seek]=useState(0),[max,limit]=useState(0)
  const [error,fail]=useState(false)
  const [rate,speed]=useState(1)
  const change=()=>{
    const next=rate===1?1.5:rate===1.5?2:1
    if(ref.current){ref.current.playbackRate=next;speed(next)}
  }
  return <div className="im-audio">
    <audio preload="metadata" src={url} ref={ref} onPlay={e=>{
      for(const other of document.querySelectorAll<HTMLAudioElement>('.im-audio audio')){
        if(other!==e.currentTarget&&!other.paused)other.pause()
      }
      e.currentTarget.playbackRate=rate
      fail(false);play(true)
    }} onPause={()=>play(false)}
      onTimeUpdate={e=>seek(e.currentTarget.currentTime)} onError={()=>fail(true)}
      onLoadedMetadata={e=>limit(e.currentTarget.duration)} onDurationChange={e=>limit(e.currentTarget.duration)}
      onEnded={()=>{play(false);seek(0)}}/>
    <button type="button" aria-label={t(playing?'imPause':'imPlay')} onClick={()=>{
      const el=ref.current
      if(el){if(playing)el.pause();else void el.play().catch(()=>fail(true))}
    }}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
    {error?<small>{t('imMissing')}</small>:<>
      <input type="range" min={0} max={Number.isFinite(max)?max:at} step={.1} value={at}
        aria-label={t('imVoice')} onChange={e=>{if(ref.current)ref.current.currentTime=Number(e.target.value)}}/>
      <time dir="ltr">{duration(playing||at||!Number.isFinite(max)?at:max)}</time>
      <button type="button" className="im-speed" dir="ltr" aria-label={t('imSpeed')+' '+rate+'×'} title={t('imSpeed')}
        onClick={change} data-fast={rate>1}>{rate}×</button>
    </>}
  </div>
}
export function Media({id,to,file}:{id:string;to:ChatTarget;file:Attachment}){
  const path=team+'chat-file?kind='+('room' in to?'room':'dm')+'&id='+encodeURIComponent(id)
  const image=images(file.type),audio=audioClip(file.type)
  const [blob,set]=useState<Blob>()
  const [busy,working]=useState(false),[error,fail]=useState(false),[open,view]=useState(false)
  const root=useRef<HTMLDivElement>(null),pending=useRef<AbortController|null>(null)
  const url=usePreview(blob)
  const {size,type,name}=file
  const documentOnly=!image&&!audio
  function save(){
    // The native shell opens a system save dialog and re-fetches the
    // attachment using its own session. Never pass a blob, filename, auth
    // token, remote URL or raw storage key to the host.
    if(sessionStorage.getItem('astra.panel.files')==='1'){
      const destination=new URL('/api/team/window/save',location.origin)
      destination.search=path.slice(path.indexOf('?'))
      location.assign(destination.href)
    }else if(url)download(url)
    else void load(true)
  }
  const download=useCallback((href:string)=>{
    const item=document.createElement('a')
    item.href=href;item.download=name
    document.body.appendChild(item)
    item.click();item.remove()
  },[name])
  const load=useCallback(async(shouldSave=false)=>{
    if(pending.current)return
    const controller=new AbortController()
    pending.current=controller;working(true);fail(false)
    try{
      const source=await getFile(path,{type,size,name:''},controller.signal)
      if(controller.signal.aborted)return
      if(shouldSave){
        const local=URL.createObjectURL(source)
        try{download(local)}
        finally{setTimeout(()=>URL.revokeObjectURL(local),30000)}
      }else set(source)
    }
    catch{if(!controller.signal.aborted)fail(true)}
    finally{if(pending.current===controller){working(false);pending.current=null}}
  },[path,type,size,download])
  useEffect(()=>{
    const el=root.current
    const watcher=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){
        watcher.disconnect();void load()
      }
    },{rootMargin:'80px'})
    if((image||audio)&&el)watcher.observe(el)
    return ()=>{watcher.disconnect();pending.current?.abort();pending.current=null}
  },[load,image,audio])
  const anchor=(url||documentOnly)&&<button type="button" disabled={busy} className="im-download" onClick={save}
    title={t('imDown')} aria-label={t('imDown')}>{busy?<LoaderCircle size={18}/>:<Download size={18}/>}</button>
  return <div ref={root} className="im-file" data-type={image?'photo':audio?'audio':'document'}>
    {url&&image?<button type="button" aria-label={t('imPhotoOpen')} onClick={()=>view(true)} className="im-image" style={{backgroundImage:'url("'+url+'")'}}/>:
      url&&audio?<AudioNote url={url}/>:
      documentOnly?null:<button type="button" className="im-download" disabled={busy||!!url} onClick={()=>void load()} aria-label={t('imLoad')}>
        {busy?<LoaderCircle size={20}/>:image?<ImageIcon size={20}/>:audio?<Mic size={20}/>:<FileText size={20}/>}
      </button>}
    {documentOnly&&anchor}
    {!url&&<div><bdi>{file.name}</bdi>
      <small>{error?t('imMissing'):compactSize(file.size)}</small></div>}
    {!documentOnly&&anchor}
    {open&&url&&<Modal title={file.name} onClose={()=>view(false)}>
      <div className="im-lightbox" role="img" aria-label={file.name} style={{backgroundImage:'url("'+url+'")'}}/>
      <button type="button" className="ym-link" onClick={save}><Download size={16}/>{t('imDown')}</button>
    </Modal>}
  </div>
}
export function Preview({file,remove}:{file:File;remove:()=>void}){
  const url=usePreview(file)
  return <div className="im-staged" title={t('imOnlyHere')}>
    {url&&images(file.type)?<span className="im-thumb" style={{backgroundImage:'url("'+url+'")'}}/>:<FileText size={18}/>}
    {url&&audioClip(file.type)?<AudioNote url={url}/>:<bdi>{file.name}</bdi>}
    <small>{compactSize(file.size)}</small>
    <button type="button" className="ym-icon" onClick={remove} aria-label={t('imRemoveFile')}><X size={17}/></button>
  </div>
}

// Recording starts only from an explicit press. Finish produces a local
// preview, never an upload. Leaving the view stops and discards capture.
export function VoiceRecorder({onFile,busy,record}:{onFile:(file?:File,warning?:string)=>void;busy:boolean;record:(on:boolean)=>void}){
  const active=useRef<{recorder:MediaRecorder;stream:MediaStream;discard:boolean}|undefined>(undefined)
  const [status,change]=useState<'waiting'|'recording'|'idle'>('idle'),[time,tick]=useState(0)
  const ticket=useRef(0)
  const available=typeof MediaRecorder!=='undefined'&&!!navigator.mediaDevices?.getUserMedia
  function finish(discard:boolean){
    const value=active.current
    if(value){
      value.discard=discard
      if(value.recorder.state!=='inactive')value.recorder.stop()
      value.stream.getTracks().forEach(track=>track.stop())
    }else if(discard){
      ticket.current++;change('idle');record(false)
    }
  }
  const end=useEffectEvent((discard:boolean)=>finish(discard))
  useEffect(()=>{
    const leave=()=>{if(document.hidden)end(true)}
    const cancel=()=>{ticket.current++}
    document.addEventListener('visibilitychange',leave)
    return ()=>{
      document.removeEventListener('visibilitychange',leave)
      cancel()
      const live=active.current
      if(live){
        live.discard=true
        if(live.recorder.state!=='inactive')live.recorder.stop()
        live.stream.getTracks().forEach(track=>track.stop())
      }
    }
  },[])
  useEffect(()=>{
    if(status!=='recording')return
    const timer=setInterval(()=>tick(n=>n+1),1000)
    const cap=setTimeout(()=>end(false),120000)
    return ()=>{clearInterval(timer);clearTimeout(cap)}
  },[status])
  async function start(){
    if(!available||status!=='idle'||busy)return
    const n=++ticket.current
    change('waiting');record(true)
    let stream:MediaStream|undefined
    try{
      const player=document.createElement('audio')
      const mimeType=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']
        .find(v=>MediaRecorder.isTypeSupported(v)&&player.canPlayType(v))
      if(!mimeType)throw Error()
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      if(n!==ticket.current||document.hidden){stream.getTracks().forEach(track=>track.stop());if(n===ticket.current)finish(true);return}
      const recorder=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:64000})
      const session={recorder,stream,discard:false}
      active.current=session
      const parts:Blob[]=[]
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
      recorder.onerror=()=>{if(n===ticket.current){onFile(undefined,t('imDenied'));finish(true)}}
      recorder.onstop=()=>{
        stream?.getTracks().forEach(track=>track.stop())
        if(n!==ticket.current)return
        active.current=undefined;change('idle');record(false)
        if(session.discard)return
        const type=mimeType.split(';')[0],ext=type==='audio/mp4'?'m4a':type.split('/')[1]
        try{onFile(acceptFile(new File(parts,'Astra-'+Date.now()+'.'+ext,{type})))}
        catch{onFile(undefined,t('imInvalid'))}
      }
      recorder.start();tick(0);change('recording')
    }catch{
      stream?.getTracks().forEach(track=>track.stop())
      if(n!==ticket.current)return
      active.current=undefined;change('idle');record(false);onFile(undefined,t('imDenied'))
    }
  }
  if(!available)return null
  if(status==='idle')return <button type="button" onClick={()=>void start()} aria-label={t('imRecord')} title={t('imRecord')} className="im-mic" disabled={busy}><Mic size={20}/></button>
  return <div className="im-record">
    <button type="button" onClick={()=>finish(true)} aria-label={t('imCancel')}><Trash2 size={19}/></button>
    {status==='waiting'?<LoaderCircle size={18}/>:<time dir="ltr">{duration(time)} / 2:00</time>}
    <button type="button" disabled={status==='waiting'} aria-label={t('imVoiceStop')} title={t('imVoiceStop')} onClick={()=>finish(false)}><Square size={17}/></button>
  </div>
}
