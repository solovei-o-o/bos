import {useLayoutEffect,useRef,type RefObject} from 'react'

// WebKit may dispatch input after a live update has rendered. A controlled
// value would then restore the preceding draft between the native edit and
// the input event. Let the browser own the edit, caret and composition.
// Only synchronize on mount or an actual change (clear, hint, another step).
export function useDraftField<T extends HTMLInputElement|HTMLTextAreaElement>(
  text:string,scope?:string,external?:RefObject<T|null>
){
  const local=useRef<T>(null)
  const field=external??local
  const applied=useRef<{node:T;text:string;scope?:string}|undefined>(undefined)
  useLayoutEffect(()=>{
    const node=field.current
    if(!node){applied.current=undefined;return}
    const previous=applied.current
    if(previous?.node===node&&previous.text===text&&previous.scope===scope)return
    if(node.value!==text)node.value=text
    applied.current={node,text,scope}
  })
  return field
}
