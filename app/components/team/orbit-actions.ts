import type {Tool} from '../../lib/orbit-tools'
import type {Stop} from '../../lib/orbit'

export type GuidedForm='finance'|'calendar'|'plan'|'next'|'mail'|'wallets'
export type NavigationHelp={stop:Stop;form?:boolean;local?:boolean;section?:string;tool?:Tool;fromChat?:boolean;result?:'leads'|'adu'|'visits'|'brief'|'draft'|'review';target?:HTMLElement}
export function showMe(stop:Stop,options:Omit<NavigationHelp,'stop'>={}){
  window.dispatchEvent(new CustomEvent<NavigationHelp>('astra:show',{detail:{stop,...options}}))
}
export function helpInForm(key:GuidedForm){
  const extra=key==='mail'||key==='wallets'
  showMe(extra?'tools':key,{form:true,section:extra?key:undefined,local:true})
}
