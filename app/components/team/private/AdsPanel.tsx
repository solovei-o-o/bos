import {useEffect,useRef,useState} from 'react'
import {Cloud,ExternalLink,Maximize2,Minimize2,PanelsTopLeft,Square} from 'lucide-react'
import {adsProfiles,cloudDisplay} from '../../../lib/adspower'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {record} from '../../work-activity'

// The account list is provider-only. Mount just the Cloud display after a
// deliberate paste/drop. Never send its URL to Dot, storage or telemetry.
export default function AdsPanel({wide,widen}:{wide:boolean;widen:(on:boolean)=>void}){
  const w=words(useI18n().locale)
  const video=useRef<HTMLVideoElement>(null)
  const [state,set]=useState<'ready'|'pending'|'live'|'error'>('ready')
  const generation=useRef(0)
  const supported=!!navigator.mediaDevices?.getDisplayMedia && typeof MediaStreamTrack!=='undefined' &&
    'displaySurface' in navigator.mediaDevices.getSupportedConstraints()
  function release(node=video.current){
    generation.current++
    if(node){
      const stream=node.srcObject as MediaStream|null
      node.srcObject=null
      stream?.getTracks().forEach(t=>t.stop())
    }
  }
  function stop(){
    release()
    set('ready')
    widen(false)
  }
  useEffect(()=>{
    // Save the element for cleanup even after React detaches its ref.
    const node=video.current
    window.addEventListener('pagehide',stop)
    return ()=>{
      window.removeEventListener('pagehide',stop)
      release(node)
    }
  },[])
  async function showTab(){
    const node=video.current
    if(!node||state==='pending'||state==='live')return
    const id=++generation.current
    set('pending')
    try{
      const options={video:{displaySurface:'browser',frameRate:{ideal:12,max:20}},audio:false,
        selfBrowserSurface:'exclude',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude'} as DisplayMediaStreamOptions
      const stream=await navigator.mediaDevices.getDisplayMedia(options)
      const [track]=stream.getVideoTracks()
      if(id!==generation.current||!track||track.getSettings().displaySurface!=='browser'||stream.getTracks().length!==1){
        stream.getTracks().forEach(t=>t.stop())
        if(id===generation.current)set('error')
        return
      }
      track.addEventListener('ended',()=>{if(id===generation.current)stop()},{once:true})
      node.srcObject=stream
      await node.play()
      if(id===generation.current)set('live')
    }catch(e){
      if(id!==generation.current)return
      release()
      set(e instanceof DOMException&&e.name==='AbortError'?'ready':'error')
    }
  }
  const display=useRef<HTMLIFrameElement>(null)
  const [cloud,connected]=useState(false),[invalid,reject]=useState(false)
  const preview=state==='live'
  function disconnect(){
    display.current?.removeAttribute('src')
    connected(false)
    widen(false)
  }
  useEffect(()=>{
    const node=display.current
    window.addEventListener('pagehide',disconnect)
    return ()=>{window.removeEventListener('pagehide',disconnect);node?.removeAttribute('src')}
  },[])
  function attach(raw:string){
    if(cloud||preview||state==='pending')return
    const source=cloudDisplay(raw.trim())
    if(!source||!display.current){reject(true);return}
    reject(false)
    set('ready')
    display.current.src=source
    connected(true)
    widen(true)
    display.current.focus()
  }
  const live=cloud||preview
  return <section className="bo-ads" data-live={live}>
    <div className="bo-shelf">
      <a href={adsProfiles} rel="noopener noreferrer" target="_blank" data-open-outside onClick={()=>record('adspower.open')}>
        {w('Профілі AdsPower','Профили AdsPower','AdsPower profiles','פרופילי AdsPower')} <ExternalLink/></a>
      {live&&<><button type="button" onClick={()=>widen(!wide)} aria-pressed={wide}>
        {wide?<Minimize2/>:<Maximize2/>}{w('Розмір панелі','Размер панели','Panel size','גודל החלונית')}</button>
        <button type="button" data-tab-stop onClick={cloud?disconnect:stop}><Square/>{w('Від’єднати екран','Отключить экран','Disconnect display','ניתוק התצוגה')}</button></>}
    </div>
    {!live&&<div className="bo-cloud">
      <h3><Cloud/>Cloud Browser</h3>
      <p>{w('У профілі вибери ⋯ → Open in the cloud. Перетягни сюди адресу нового вікна або встав її нижче. Не надсилай її в чат.',
        'В профиле выбери ⋯ → Open in the cloud. Перетащи сюда адрес нового окна или вставь его ниже. Не отправляй его в чат.',
        'Choose ⋯ → Open in the cloud on a profile. Drag or paste the display address below. Never share this private link in chat.',
        'בחרו בפרופיל ⋯ ← Open in the cloud. גררו או הדביקו למטה את כתובת התצוגה. אין לשתף את הקישור בצ׳אט.')}</p>
      <input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-label="AdsPower Cloud Browser" data-cloud-drop
        value="" onChange={()=>{}} disabled={state==='pending'} aria-invalid={invalid}
        placeholder={w('Встав адресу Cloud Browser','Вставь адрес Cloud Browser','Paste Cloud Browser address','הדבקת כתובת Cloud Browser')}
        onPaste={e=>{e.preventDefault();e.stopPropagation();attach(e.clipboardData.getData('text/plain'))}}
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();attach(e.dataTransfer.getData('text/plain')||e.dataTransfer.getData('text/uri-list'))}}/>
      {invalid&&<p role="alert">{w('Потрібна адреса активного вікна cloud.adspower.com.','Нужен адрес активного окна cloud.adspower.com.',
        'Use the active display address from cloud.adspower.com.','נדרשת כתובת תצוגה פעילה של cloud.adspower.com.')}</p>}
      {supported&&<button type="button" data-tab-view disabled={state==='pending'} onClick={showTab}><PanelsTopLeft/>
          {w('Лише перегляд вкладки','Только просмотр вкладки','Tab preview only','תצוגה בלבד')}</button>}
    </div>}
    <iframe title="AdsPower Cloud Browser" hidden={!cloud} ref={display} referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock"
      allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; payment 'none'"/>
    {supported&&<video muted playsInline disablePictureInPicture hidden={!preview} ref={video} aria-label="AdsPower"/>}
    {state==='error'&&<p role="alert">{w('Вибери лише вкладку AdsPower.','Выбери только вкладку AdsPower.',
      'Choose only the AdsPower tab.','יש לבחור רק בלשונית AdsPower.')}</p>}
    <p className="bo-charge">{w('Cloud Browser витрачає кредити. Щоб завершити сеанс, закрий профіль у списку AdsPower. Закриття вікна не зупиняє оплату.',
      'Cloud Browser расходует кредиты. Заверши сеанс, закрыв профиль в списке AdsPower. Закрытие окна не останавливает оплату.',
      'Cloud Browser uses credits. Close the profile in the AdsPower list to end the session. Closing the window alone does not stop billing.',
      'השימוש ב־Cloud Browser כרוך בחיוב. יש לסגור את הפרופיל ברשימת AdsPower. סגירת החלון בלבד אינה עוצרת את החיוב.')}</p>
  </section>
}
