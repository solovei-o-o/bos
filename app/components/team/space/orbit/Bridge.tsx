import {type CSSProperties,useEffect} from 'react'
import {GalleryHorizontalEnd,Volume2,VolumeX,ChevronsUp,type LucideIcon} from 'lucide-react'
import {levelFor} from '../../../../lib/astra'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {useRoomSound} from './feedback'
import './bridge.css'

export type Button={id:string;key:string;Icon:LucideIcon;label:string;open:()=>void}
export function Bridge({sound,xp,mastery,tools,inside,wide,setLens}:{sound:ReturnType<typeof useRoomSound>;xp:number;
  mastery:()=>void;tools:Button[];inside:boolean;wide:boolean;setLens:()=>void}){
  const w=words(useI18n().locale)
  const {level,goal}=levelFor(xp)
  const growth=w('Розвиток Dot','Развитие Dot','Dot progression','התקדמות Dot')
  const view=wide?w('До робочого столу','К рабочему столу','Focus on desk','מיקוד בשולחן'):w('Панорама кімнати','Панорама комнаты','Room panorama','מבט פנורמי')
  const sfx=sound.on?w('Вимкнути звук','Выключить звук','Mute','השתקה'):w('Увімкнути звук','Включить звук','Sound on','הפעלת צלילים')
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.repeat||e.isComposing)return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox],[role=combobox]')))return
      if(document.querySelector('dialog:modal,[role=menu],.cd-picker'))return
      const open=e.code==='KeyV'&&inside?setLens:e.code==='KeyL'?mastery:e.code==='KeyM'&&sound.available?sound.toggle:tools.find(x=>e.code==='Key'+x.key)?.open
      if(open){e.preventDefault();void open()}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  return <>
    <div className="orb-seal" dir="ltr">
      <button type="button" className="orb-level" aria-haspopup="dialog" aria-keyshortcuts="L"
        aria-label={growth+' · '+level+' · '+xp+' / '+goal+' XP'} onClick={mastery}>
        <b style={{'--ratio':(xp/goal*360)+'deg'} as CSSProperties}>{level}</b>
        <span><ChevronsUp/>{xp} XP</span><em>{growth} · L</em>
      </button>
      {inside&&<button type="button" aria-label={view} aria-keyshortcuts="V" aria-pressed={wide} data-orbit-lens onClick={setLens}>
        <GalleryHorizontalEnd/><em>{view} · V</em></button>}
      {sound.available&&<button type="button" aria-label={sfx} aria-keyshortcuts="M" aria-pressed={sound.on} data-orbit-mute
        onClick={()=>void sound.toggle()}>{sound.on?<Volume2/>:<VolumeX/>}<em>{sfx} · M</em></button>}
    </div>
    {!!tools.length&&<div className="orb-tools" dir="ltr">
      {tools.map(({id,key,label,Icon,open})=><button type="button" data-instrument={id} key={id}
        aria-label={label} aria-haspopup="dialog" aria-keyshortcuts={key} onClick={open}>
        <Icon aria-hidden/><em>{label} · {key}</em>
      </button>)}
    </div>}
  </>
}
