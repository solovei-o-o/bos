import {useState,useSyncExternalStore} from 'react'

// Desktop, including the side-by-side browser in Codex. Both the scene and
// report use the exact same width. An expanded sidebar on a small laptop is
// a deliberate reading mode, and must not discard a projection or a draft.
function width(){
  if(!matchMedia('(min-width:820px) and (min-height:540px)').matches)return 'single'
  return matchMedia('(min-width:1060px)').matches?'wide':'compact'
}
function observe(check:()=>void){
  const breakpoints=['(min-width:820px) and (min-height:540px)','(min-width:1060px)'].map(q=>matchMedia(q))
  for(const query of breakpoints)query.addEventListener('change',check)
  return ()=>{for(const query of breakpoints)query.removeEventListener('change',check)}
}
export function useDeskLayout(thread:boolean){
  const viewport=useSyncExternalStore(observe,width,()=> 'single')
  const [sidebar,collapseWide]=useState(false)
  const [compact,collapseCompact]=useState(true)
  const side=thread&&viewport==='compact'
  return {canProject:viewport!=='single',canResume:viewport==='wide'||viewport==='compact'&&compact,
    mini:side?compact:sidebar,collapse:side?collapseCompact:collapseWide,
    wideThread:viewport==='wide'||side&&compact}
}
