import {label} from '../i18n/interface'
import {appScore,queryOf,type Query} from '../../lib/discovery'
import type {Page} from '../../lib/team-navigation'

// This index contains static app labels only. Page objects come from the
// current authorised catalogue. Never cache navigation rights across seats.
const names=new WeakMap<Page,{source:string;all:Set<string>}>()
export function namedApp(page:Page,input:string){
  if(!input)return false
  let row=names.get(page)
  if(!row||row.source!==page.name){
    const labels=['uk','en','ru','he'] as const
    row={source:page.name,all:new Set(labels.map(locale=>queryOf(label(locale,page.name)).input))}
    names.set(page,row)
  }
  return row.all.has(input)
}
export function rankApp(q:Query,page:Page,room:string|undefined,translated:string){
  return namedApp(page,q.input)?400:appScore(q,page,room,translated)
}
