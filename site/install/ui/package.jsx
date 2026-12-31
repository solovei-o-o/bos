import {useEffect,useState} from 'react'
import {CopyText} from './frame.jsx'
import {catalogHref,catalogRoute} from './links.mjs'
import {Boxes} from 'lucide-react'
import Picker,{Counts} from '../../../app/components/team/store/Picker'
import {labels} from '../../../app/components/team/store/labels'
import {resolveSelection,full,selection} from '../../../app/lib/package-catalog.ts'

export const packagesFor=value=>value?selection([],value.apps,value.connectors):undefined
export function PickOffice({lang,t,initial,value,select,internal=false,disabled=false}){
  const [visible,open]=useState(!!initial)
  const {word}=labels(lang)
  const [route,go]=useState(internal?null:initial)
  useEffect(()=>{
    if(!internal){
      const onHash=e=>{
        const next=catalogRoute(new URL(e.newURL).hash)
        if(!next)return
        history.replaceState(null,'',location.pathname+'#'+next.lang)
        // Never replace a draft in a visible picker from a browser event.
        if(!visible){go(next);open(true)}
      }
      window.addEventListener('hashchange',onHash)
      return ()=>window.removeEventListener('hashchange',onHash)
    }
  },[internal,visible])
  const close=()=>{open(false);go(null)}
  function link(items){
    const value=location.origin+location.pathname+catalogHref(lang,items)
    return <div data-share-choice className="xpk-share"><CopyText t={t} label={word('share')} value={value}/>
      <small>{word('shareHint')}</small></div>
  }
  const chosen=value??(internal?resolveSelection(full()):undefined)
  return <>
    <button className={'xpk-button '+(internal?'xpk-install':'xpk-public')} type="button" onClick={()=>open(true)}
      disabled={disabled} data-office aria-haspopup="dialog">
      <Boxes/>{internal||value?word('title'):word('browse')}
      {chosen&&<Counts value={chosen} lang={lang}/>}
    </button>
    {visible&&<Picker {...{lang,close}} initial={chosen} flowId={route?.flow}
      proposed={route?.proposed} invalidLink={route?.invalid} link={internal?undefined:link} mode={internal?'activation':'public'}
      save={async target=>{select(target);close()}}/>}
  </>
}
