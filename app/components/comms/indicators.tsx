'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {Mail,MessagesSquare} from 'lucide-react';
import {api} from '../api';
import {useI18n} from '../i18n';
import {launchText} from '../corporate/launch-copy';

type Counts={chat:number;mail:number};
const State=createContext<Counts|null>(null);

export function CommsIndicators({children}:{children:ReactNode}){
  const [counts,setCounts]=useState<Counts|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    let seq=0;
    async function read(){
      if(document.visibilityState==='hidden')return;
      const turn=++seq;
      try{
        const value=await api<Counts>('/api/core/comms/unread',{signal:controller.signal});
        if(!controller.signal.aborted&&turn===seq)setCounts(value);
      }catch{if(!controller.signal.aborted&&turn===seq)setCounts(null);}
    }
    void read();
    const timer=window.setInterval(read,20000);
    document.addEventListener('visibilitychange',read);
    window.addEventListener('focus',read);
    window.addEventListener('office:comms-updated',read);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',read);window.removeEventListener('focus',read);window.removeEventListener('office:comms-updated',read);};
  },[]);
  return <State.Provider value={counts}>{children}</State.Provider>;
}
export const useCommsCounts=()=>useContext(State);
export function UnreadBadge({channel}:{channel:'chat'|'mail'}){
  const counts=useContext(State),{locale}=useI18n();
  const value=counts?.[channel];
  if(!value)return null;
  return <small className="office-unread" aria-label={launchText(locale,'unreadItems')+' '+value}>{value>99?'99+':value}</small>;
}
export function CommsLinks(){
  const {locale}=useI18n();
  const counts=useContext(State);
  const label=(channel:'chat'|'mail')=>launchText(locale,channel==='chat'?'messenger':'mail')+
    (counts?.[channel]?' · '+launchText(locale,'unreadItems')+' '+counts[channel]:'');
  return <nav className="comms-links" aria-label={launchText(locale,'communications')}>
    <a href={counts?.chat?"/crm?view=chat&mode=personal":"/crm?view=chat"} title={launchText(locale,'messenger')} aria-label={label('chat')}><MessagesSquare size={17}/><span>{launchText(locale,'messenger')}</span><UnreadBadge channel="chat"/></a>
    <a href={counts?.mail?"/crm?view=mail&mode=personal":"/crm?view=mail"} title={launchText(locale,'mail')} aria-label={label('mail')}><Mail size={17}/><span>{launchText(locale,'mail')}</span><UnreadBadge channel="mail"/></a>
  </nav>;
}
