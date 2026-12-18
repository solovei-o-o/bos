import {ukLabels} from './uk-labels.ts'

// Only static UI catalogs pass through here. Names, customer records, form
// values, messages and API responses are never machine translated.
export function ukText(key:string){
  return Object.hasOwn(ukLabels,key)?ukLabels[key]:key
}
export function ukCopy<T>(ru:T):T {
  if(typeof ru==='string')return ukText(ru) as T
  if(Array.isArray(ru))return ru.map(ukCopy) as T
  if(ru&&typeof ru==='object')return Object.fromEntries(Object.entries(ru).map(([k,v])=>[k,ukCopy(v)])) as T
  return ru
}
export function registerLanguages<T extends {ru:unknown}>(source:T):T&{uk:T['ru']}{
  return {...source,uk:ukCopy(source.ru)}
}
export function localized(text:readonly string[],locale:'en'|'ru'|'he'|'uk'){
  return locale==='uk'?ukText(text[1]):text[locale==='he'?2:locale==='ru'?1:0]
}
