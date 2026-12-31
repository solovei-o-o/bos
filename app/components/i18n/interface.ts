import {currentLocale,localeFormat,type Locale} from './core.ts'
import {astraLabels} from './astra-labels.ts'
import {feedbackLabels} from './feedback-labels.ts'
import {workflowLabels} from './workflow-labels.ts'
import {deskLabels} from './desk-labels.ts'
import {adsLabels} from './ads-labels.ts'

export function ui(source:string,...values:Array<string|number>){
  return label(currentLocale(),source,...values)
}
export function label(locale:Locale,source:string,...values:Array<string|number>){
  const match=/^(\s*)([\s\S]*?)(\s*)$/.exec(source)!
  const key=match[2]
  const translated=Object.hasOwn(deskLabels,key)?deskLabels[key][locale]:
    Object.hasOwn(adsLabels,key)?adsLabels[key][locale]:
    Object.hasOwn(workflowLabels,key)?workflowLabels[key][locale]:
    Object.hasOwn(astraLabels,key)?astraLabels[key][locale]:
    Object.hasOwn(feedbackLabels,key)?feedbackLabels[key][locale]:undefined
  return match[1]+(translated||key).replace(/\{(\d+)\}/g,(token,i)=>Number(i)<values.length?String(values[Number(i)]):token)+match[3]
}
export type Labels=Record<string,Partial<Record<Locale,string>>>

// Formatting must follow the user's language even when a panel is already
// loaded. Keep a formatter per locale for long time series and lead lists.
export function localizedNumber(options?:Intl.NumberFormatOptions){
  const cache=new Map<Locale,Intl.NumberFormat>()
  return {format(value:number|bigint){
    const locale=currentLocale()
    if(!cache.has(locale))cache.set(locale,new Intl.NumberFormat(localeFormat(locale),options))
    return cache.get(locale)!.format(value)
  }}
}
export function localizedDate(options?:Intl.DateTimeFormatOptions){
  const cache=new Map<Locale,Intl.DateTimeFormat>()
  function get(){
    const locale=currentLocale()
    if(!cache.has(locale))cache.set(locale,new Intl.DateTimeFormat(localeFormat(locale),options))
    return cache.get(locale)!
  }
  return {format:(value:Date|number)=>get().format(value),
    formatRange:(from:Date,to:Date)=>get().formatRange(from,to)}
}
