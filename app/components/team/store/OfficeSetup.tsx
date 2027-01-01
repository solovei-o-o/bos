'use client'
import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {LoaderCircle} from 'lucide-react'
import {api} from '../../api'
import {send} from '../../requests'
import {officeStyles} from '../../auth/office-styles'
import {changes,selection,type Installed} from '../../../lib/package-catalog.ts'
import {ConnectionEditor} from '../connections'
import {wakePins} from '../pin-updates'
import Picker from './Picker'
import {labels,type Notice} from './labels'
import './picker.css'

type Data={revision:string;installed:Installed;linked:string[]}
type Host={lang:string;exit:(changed:boolean)=>void;connectors:boolean;updated?:()=>void}
const path='/api/bos/packages'
export default function OfficeSetup({lang,connectors,exit,updated}:Host){
  const [version,load]=useState(0),[view,set]=useState<Data|null>()
  const [changed,done]=useState(false),[service,show]=useState('')
  const {word}=labels(lang)
  useEffect(()=>{
    const ac=new AbortController()
    Promise.all([api<Data>(path,{signal:ac.signal}),officeStyles(true)])
      .then(([next])=>{if(!ac.signal.aborted)set(next)},()=>{if(!ac.signal.aborted)set(null)})
    return ()=>ac.abort()
  },[version])
  const close=()=>exit(changed)
  const refresh=()=>{
    window.dispatchEvent(new Event('bos-refresh'))
    wakePins()
    updated?.()
  }
  function reload(){set(undefined);load(x=>x+1)}
  if(service)return createPortal(<div className="ym ya wd-styled"><ConnectionEditor initial={service}
    close={()=>{show('');refresh();reload()}} refresh={refresh}/></div>,document.body)
  if(!view)return createPortal(<div role="status" className="xpk-wait">
    {view===null?<><span>{word('failed')}</span><button type="button" onClick={reload}>{word('reload')}</button></>:<LoaderCircle/>}
    <button type="button" onClick={close}>{word('exit')}</button>
  </div>,document.body)
  const current=view
  async function save(next:Installed,password:string):Promise<Notice|void>{
    try{
      const data=await send<Data>(path,{password,revision:current.revision,packages:selection([],next.apps,next.connectors)})
      const diff=changes(current.installed,data.installed)
      const additions=data.installed.connectors.filter(id=>diff.added.includes(id))
      refresh()
      if(!additions.length)return exit(true)
      done(true);set(data)
      if(additions.length===1)show(additions[0])
    }catch(error){
      const reason=error as {code?:string;status?:number}
      if(reason.code==='confirmation_required')return 'auth'
      if(reason.code==='disconnect_first')return 'disconnect'
      return reason.status===409?'stale':'failed'
    }
  }
  return <Picker key={view.revision} mode="owner" initial={view.installed} initialPane={connectors||changed?'connectors':'modules'}
    linked={view.linked} manage={show} {...{lang,close,reload,save}}/>
}
