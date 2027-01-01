import {createContext,useContext,useMemo,type ReactNode} from 'react'
import {timelineStamp,type Language} from '../../../lib/journey'
import {dayOffset} from '../../../lib/utc-day'
import {useI18n} from '../../i18n'
import {localeFormat} from '../../i18n/core'
import {t} from '../astra-text'

// Message timestamps are instants. Inside an Orbit app use the device zone,
// just like the adjacent 3D timeline. Company dates and scheduled work keep
// their own explicit business zone. The classic messenger stays on Kyiv.
function build(locale:string,device:boolean){
  const timeZone=device?undefined:'Europe/Kyiv'
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  const hour=new Intl.DateTimeFormat(locale,{timeZone,hour:'2-digit',minute:'2-digit',...(device?{hourCycle:'h23' as const}:{})})
  const short=new Intl.DateTimeFormat(locale,{timeZone,day:'numeric',month:'short'})
  const long=new Intl.DateTimeFormat(locale,{timeZone,day:'numeric',month:'short',year:'numeric'})
  const clockText=(at:string)=>hour.format(new Date(at))
  const stamp=(at:string)=>short.format(new Date(at))+' · '+clockText(at)
  const when=(at:string)=>day.format(new Date(at))===day.format(Date.now())?clockText(at):short.format(new Date(at))
  const sameDay=(a:string,b:string)=>day.format(new Date(a))===day.format(new Date(b))
  const separator=(at:string)=>{
    const then=day.format(new Date(at)),today=day.format(Date.now())
    return then===today?t('imNow'):then===dayOffset(today,-1)?t('imYesterday'):long.format(new Date(at))
  }
  return {clockText,stamp,when,separator,sameDay,zone:hour.resolvedOptions().timeZone}
}
const Context=createContext<ReturnType<typeof build>|null>(null)
export function MessengerClock({device,children}:{device:boolean;children:ReactNode}){
  const {locale}=useI18n()
  const value=useMemo(()=>build(localeFormat(locale),device),[device,locale])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useWorkspaceStamp(locale:Language){
  // Match the adjacent classic header or the device clock in an Orbit panel.
  return timelineStamp(locale,useContext(Context)?.zone)
}
export function useChatClock(){
  const local=useContext(Context)
  const {locale}=useI18n()
  return useMemo(()=>local??build(localeFormat(locale),false),[local,locale])
}
