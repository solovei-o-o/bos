'use client';
import {createContext,useCallback,useContext,useEffect,useMemo,useState,type ReactNode} from 'react';
import type {SymbioticAction} from '../../server/symbiotic-monitor';
import {api} from '../api';

type Assignments={items:SymbioticAction[]|null;error:boolean;refresh:()=>void};
const AssignmentsContext=createContext<Assignments>({items:null,error:false,refresh:()=>{}});
export const useDotAssignments=()=>useContext(AssignmentsContext);

const DotAccess=createContext(false);
export const useDotAccess=()=>useContext(DotAccess);
export function DotAssignmentsProvider({enabled,children}:{enabled:boolean;children:ReactNode}){
 return <DotAccess.Provider value={enabled}>{enabled?<LinkedAssignments>{children}</LinkedAssignments>:children}</DotAccess.Provider>
}
function LinkedAssignments({children}:{children:ReactNode}){
  const [items,setItems]=useState<SymbioticAction[]|null>(null),[error,setError]=useState(false),[revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  useEffect(()=>{
    const abort=new AbortController();let latest=0;
    const read=async()=>{
      if(document.visibilityState==='hidden')return;
      const request=++latest;
      try{
        const result=await api<{items:SymbioticAction[]}>('/api/core/symbiotic/mine',{signal:abort.signal});
        if(!abort.signal.aborted&&request===latest){setItems(result.items);setError(false);}
      }catch(cause){
        if(!abort.signal.aborted&&request===latest){
          const status=(cause as {status?:number}).status;
          if(status===401||status===403||status===404)setItems(null);
          setError(true);
        }
      }
    };
    void read();const timer=window.setInterval(read,60_000);
    document.addEventListener('visibilitychange',read);
    return ()=>{abort.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',read);};
  },[revision]);
  const state=useMemo(()=>({items,error,refresh}),[items,error,refresh]);
  return <AssignmentsContext.Provider value={state}>{children}</AssignmentsContext.Provider>;
}
