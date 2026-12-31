import {useEffect,useRef,useSyncExternalStore} from 'react'
import {releaseWindow} from '../lib/release-window'
import {words,type Language} from '../lib/journey'
import {CloudDownload} from 'lucide-react'
import {documentHasDrafts} from './draft-guard'

// An update must never reload a draft, interrupt a call or reload a child
// frame independently. Only a pristine tab returning from the background
// can upgrade itself. The explicit action always rechecks mutable state.
export function Upgrade({lang,available,blocked=false,embedded=false,manual=false}:{lang:Language;available?:string;blocked?:boolean;embedded?:boolean;manual?:boolean}){
  const reported=useSyncExternalStore(releaseWindow.listen,releaseWindow.get,()=> '')
  const update=available??reported
  const edited=useRef(false),reload=useRef(false)
  const w=words(lang)
  useEffect(()=>{
    function mark(){edited.current=true}
    document.addEventListener('input',mark,true)
    return ()=>document.removeEventListener('input',mark,true)
  },[])
  const guarded=()=>blocked||documentHasDrafts()||!!document.querySelector(
    'dialog[open],[aria-modal=true],iframe,video[src],audio[src],input[type=file],.b3[data-expanded],[data-call-active=true]')
  function apply(){
    if(!update||reload.current||embedded||guarded())return
    reload.current=true
    location.reload()
  }
  useEffect(()=>{
    if(!update||embedded||manual)return
    const resume=()=>{
      if(!document.hidden&&!edited.current&&!document.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus'))apply()
    }
    document.addEventListener('visibilitychange',resume)
    return ()=>document.removeEventListener('visibilitychange',resume)
  },[update,blocked,embedded,manual])
  if(!update||embedded)return null
  const text=w('Оновити bOS','Обновить bOS','Update bOS','עדכון bOS')
  const hint=w('Спершу збережи роботу й закрий відкритий редактор або панель.','Сначала сохрани работу и закрой редактор или панель.',
    'Save your work and close the editor or panel first.','יש לשמור את העבודה ולסגור את העורך או החלונית תחילה.')
  return <button type="button" className="ym-icon icon" data-bos-upgrade={update} title={text+' '+update}
    aria-label={text+' '+update} onClick={()=>{
      if(guarded()){window.alert(hint);return}
      if(!edited.current||window.confirm(w('Зміни збережено? Перезавантажити сторінку?','Изменения сохранены? Перезагрузить страницу?',
        'Are all changes saved? Reload the page?','האם השינויים נשמרו? לטעון מחדש?')))apply()
    }} style={{background:'#c5b7ff',color:'#151631',borderRadius:10,flexShrink:0}}>
    <CloudDownload size={17} aria-hidden="true"/>
  </button>
}
