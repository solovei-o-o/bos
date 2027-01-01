import type {Task} from '../cloud'
import type {Instrument} from '../orbit/stations'
import {namedApp} from '../../catalog-names'
import {queryOf} from '../../../../lib/discovery'
import {localClients,type LocalClient} from './route'
import {clientName} from '../../../../lib/frontier'

export type ThreadTarget={label:string;kind:'app'|'guide'|'scene'|'agent'|'task'|'overview'|'search';open:()=>void}

// The signed page sorts personal entries first, by due date, urgency and id.
// Keep its ordering across the thread and empty search. Do not rank a hidden
// page of tasks or infer another user's work.
export function firstMine(tasks:Task[],except?:string){
  return tasks.find(job=>job.assignedToMe&&job.id!==except)
}
export function nextRequest(line:string){
  return line.length<=70&&/^(?:що (?:мені )?далі|(?:наступне|моє наступне) завдання|что (?:мне )?дальше|(?:моя )?следующая задача|(?:my )?next task|what s next|whats next|מה הלאה|המשימה הבאה שלי|המשימה הבאה)$/.test(queryOf(line).input)
}

// Positive, complete requests only. A pasted note mentioning the company
// or a report is still just text until the person chooses an action.
export function overviewRequest(line:string){
  return line.length<=90&&!/[\n\r:<>/@=\\]/.test(line)&&
    /^(?:(?:покажи|відкрий|дай|открой|show|open|give me|הצג|פתח) )?(?:(?:короткий |загальний |общий |краткий )?огляд(?: дня| роботи| компанії| простору| команди)?|обзор(?: дня| работы| компании| команды)?|що (?:у нас |в нас |зараз )?(?:відбувається|потребує уваги|на контролі|по компанії)|что (?:у нас |сейчас )?(?:происходит|требует внимания)|(?:a |the )?(?:workspace |team |daily |company )?(?:overview|briefing)|what needs (?:my )?attention|סקירה(?: יומית| כללית)?|מה דורש תשומת לב)$/.test(queryOf(line).input)
}
const verb=/^(?:(?:відкрий|відкрити|перейди (?:до|в|у)|открой|открыть|перейди (?:к|в)|open|go to|switch to|פתח|פתחי|עבור אל) +)(?:(?:app|the app|the|застосунок|приложение|את) +)?/u
const favorites=new Set(['aio','adspower','chat','mail','profile','calendar','docs'])
// A room visit and a launch have different permissions. Build both the
// suggestions and the selected destination from the signed-in directory.
export function shelfArea(name:string,apps:Instrument[]|null|undefined,near?:Instrument['area']){
  const q=queryOf(name)
  if(!q.has('app')||!apps?.length)return
  const rest=q.terms.filter(t=>!['app','room','context','self'].includes(t))
  if(rest.length>1)return
  const area=rest.length?(rest[0]==='task'?'plan':rest[0]):near
  return apps.find(a=>a.area===(area??'dot'))?.area??(!rest.length?apps[0].area:undefined)
}
export function lookupApp(name:string,apps:Instrument[]|null|undefined,explicit=true){
  if(!name||name.length<2)return
  const alias=explicit&&!name.includes(' ')?queryOf(name).terms[0]:undefined
  const visible=apps?.filter(({page})=>namedApp(page,name))
  if(visible?.length)return visible.length===1?visible[0]:undefined
  const allowed=apps?.filter(({page})=>page.id===name||page.id===alias&&favorites.has(page.id))
  if(allowed?.length===1)return allowed[0]
}
// Resolve from the same authorized catalogue in both the thread and search.
// A literal app title (e.g. Assistant settings) beats any general scene shortcut.
export function guideTarget(name:string,apps:Instrument[]|null|undefined,near?:Instrument['area']){
  const term=queryOf(name)
  const eligible=near&&term.has('context')?apps?.filter(a=>a.area===near):apps
  const exact=lookupApp(term.input,eligible)
  const area=exact?undefined:shelfArea(name,eligible,near)
  return {term,eligible,exact,area}
}

export function directTarget(line:string,apps:Instrument[]|null|undefined,translate:(s:string)=>string,
  launch:(id:string)=>void,choose:(key:LocalClient)=>void):ThreadTarget|undefined{
  if(!line||line.length>86||/[\n\r:<>/@=\\]/.test(line))return
  const q=queryOf(line)
  const name=q.input.replace(verb,'')
  if(!name||name.length<2)return
  const explicit=name!==q.input
  const agent=localClients.find(key=>[key,queryOf(clientName[key]).input].includes(name))
  if(agent)return {label:clientName[agent],kind:'agent',open:()=>choose(agent)}
  if(!explicit&&!favorites.has(name))return
  const match=lookupApp(name,apps,explicit)
  if(!match)return
  const {page}=match
  return {label:translate(page.name),kind:'app',open:()=>launch(page.id)}
}
