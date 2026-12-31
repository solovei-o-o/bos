import {dayOffset,validDate} from '../../../../lib/utc-day.ts'
import {fingerprint,weight,queryOf,type Query} from '../../../../lib/discovery.ts'
import type {Task,Channel} from '../cloud'
import type {Board} from '../orbit/board-data'
import {winWindow} from './win-intent.ts'
import type {Scope} from './route'

const dates=['overdue','yesterday','today','tomorrow','week']
const conditions=['self','planned','active','blocked','urgent','focus',...dates]
const taskTerms=new Set([...conditions,'task','plan','due','openwork','day','context'])
export const taskFilter=(q:Query)=>q.has(...conditions,'openwork','task','due')&&
  q.terms.every(t=>taskTerms.has(t)||/^\d+$/.test(t)&&validDate(q.input.match(/\d{4} \d\d \d\d/)?.[0]?.replaceAll(' ','-')??''))
export function queryTasks(q:Query,tasks:Task[],today:string,peer:(id?:string)=>string){
  const next=dayOffset(today,1),yesterday=dayOffset(today,-1),until=dayOffset(today,6)
  const date=q.input.match(/(?:^| )(\d{4}) (\d{2}) (\d{2})(?: |$)/)
  const wanted=date?.slice(1).join('-')
  const literal=wanted&&validDate(wanted)?wanted:undefined
  const rest=q.terms.filter(t=>!taskTerms.has(t)&&!literal?.split('-').includes(t))
  const filtering=q.has(...conditions)||!!literal
  if(!rest.length&&!filtering&&!q.has('task','plan','due'))return []
  const found:{score:number;task:Task}[]=[]
  for(const task of tasks){
    const due=task.due
    if(q.has('self')&&!task.assignedToMe||
       q.has('urgent')&&task.priority!=='urgent'||q.has('focus')&&task.priority!=='focus'||
       ['planned','active','blocked'].some(key=>q.has(key)&&task.status!==key)||
       q.has('overdue')&&(!due||due>=today||!validDate(due))||
       q.has('today')&&due!==today||q.has('tomorrow')&&due!==next||q.has('yesterday')&&due!==yesterday||
       q.has('week')&&(!due||due<today||due>until)||literal&&due!==literal)continue
    const name=task.assignedToMe?'':peer(task.person)
    const score=rest.length?weight(q,fingerprint(task.title),fingerprint([name,task.id,task.priority].join(' ')),rest):filtering?52:12
    if(!score)continue
    found.push({task,score:score+(task.assignedToMe?2:0)+(filtering?15:0)})
  }
  return found
}
// Match only the user's authorized activity filters. Do not select by an
// approximate name or remove unrelated words. A shared first name yields a
// separate option for each teammate, all with their full display names.
type Subject={value:string;label:string}
export function activityIntents(q:Query,team:boolean,people:Subject[]){
  const base={term:q,filter:q.has('dot','agent')?'agent':'',label:''}
  if(!q.has('activity','hour','minute'))return [base]
  if(q.has('self')){
    if(q.has('team','dot','agent')||q.terms.length<=1)return [base]
    return [{term:queryOf(q.terms.filter(t=>t!=='self').join(' ')),filter:team?'@owner':'',label:''}]
  }
  if(!team||q.has('dot','agent'))return [base]
  const matches=[]
  let length=0
  for(const person of people){
    const words=fingerprint(person.label).words
    if(!words.length)continue
    const name=words.join(' '),line=' '+q.input+' '
    const part=line.includes(' '+name+' ')?name:words.find(word=>word.length>=3&&!/^\d+$/.test(word)&&
      !['activity','hour','minute','day','team','last','dashboard'].includes(queryOf(word).terms[0])&&line.includes(' '+word+' '))
    if(!part||part.length<length)continue
    const term=queryOf(line.replace(' '+part+' ',' '))
    if(!term.has('activity','hour','minute'))continue
    if(part.length>length)matches.length=0
    length=part.length
    matches.push({term,filter:person.value,label:person.label})
  }
  return matches.length?matches:[base]
}

// Metric ordinals match useBoard. Only match the periods that exist in the
// source projection. A request for last month must never show this week as if
// it were a match.
const projections:Record<Exclude<Board,'wins'>,{keywords:string;metrics:string[][]}>={
  plan:{keywords:'plan task openwork',metrics:[['planned'],['active'],['blocked']]},
  dot:{keywords:'dot agent self',metrics:[['queue'],['review'],['answered'],['applied']]},
  activity:{keywords:'activity team',metrics:[['agent','dot'],['updates','зміни','изменения'],['navigation','переходи'],['checkins','відмітки']]},
  team:{keywords:'team chat self',metrics:[['contacts','контакти','контакты'],['unread'],['messages','повідомлення']]},
  links:{keywords:'links task',metrics:[['self'],['team'],['blocks','blocked'],['subtasks','підзавдання']]},
  traffic:{keywords:'traffic tracker conversion week 7 day',metrics:[['visit'],['leads'],['confirmed'],['sold']]},
  leads:{keywords:'leads crm funnel today yesterday comparison compare порівняй порівняння сегодня callback',metrics:[['leads','received'],['valid'],['confirmed'],['meeting'],['sold']]},
  finance:{keywords:'expenses finance',metrics:[['open'],['self'],['team']]},
  expenses:{keywords:'expenses',metrics:[['open'],['self'],['team']]},
  standards:{keywords:'standards',metrics:[['principle'],['process']]}
}
export const wantsCount=(q:Query)=>/(?:^| )(?:скільки|сколько|кількість|количество|how many|count|כמה)(?: |$)/u.test(q.input)
export function reportQuery(q:Query,boards:[Board,string][],allowed:Channel[],scope?:Scope){
  const where=scope?.board??scope?.room
  const filters=q.terms.filter(t=>t!=='context'&&t!=='dashboard'&&t!=='last')
  const askedForCount=wantsCount(q)
  const wantsActivity=q.has('activity')||q.has('minute','hour')
  const range=wantsActivity&&q.has('hour','minute','day')?
    q.has('minute')?15:q.has('day')||q.has('24')?1440:q.has('8')?480:60:undefined
  if(range){
    const number=q.terms.find(t=>/^\d+$/.test(t))
    if(number&&+(number)*(q.has('minute')?1:q.has('day')?1440:60)!==range)return []
  }
  const networks=['meta','google','tiktok','chatgpt'].filter(key=>q.has(key))
  const picked=allowed.find(key=>q.has(key))
  if(networks.length>1||networks.length&&!picked)return []
  const output:{board:Board;score:number;name:string;metric:number;explicit:boolean;network?:Channel;minutes?:15|60|480|1440}[]=[]
  const personal=winWindow(q,where==='wins')
  for(const [board,name] of boards){
    if(board==='wins'){
      if(personal!==undefined)return [{board,name,metric:personal,score:340,explicit:true}] satisfies typeof output
      continue
    }
    const settings=projections[board],near=where===board
    if(picked&&board!=='traffic')continue
    if((q.has('context')&&where&&!near)||(range||wantsActivity)&&board!=='activity')continue
    if(q.has('dot')&&!wantsActivity&&board!=='dot')continue
    if(q.has('traffic','tracker')&&!picked&&board!=='traffic')continue
    if(!q.has('traffic')&&!picked&&q.has('leads')&&board==='traffic'&&!near)continue
    if(q.has('self','team')&&!q.has('links','expenses','finance','task','dot')&&board==='links')continue
    if(q.has('team')&&!q.has('expenses','finance')&&['finance','expenses'].includes(board))continue
    if(board==='links'&&q.has('blocked')&&!q.has('links'))continue
    const channel=board==='traffic'?picked??(scope?.channel&&allowed.includes(scope.channel)?scope.channel:allowed[0]):undefined
    const metric=board==='team'&&q.has('chat')&&!/(?:чати|чатів|чаты|чатов|chats|שיחות)(?: |$)/u.test(q.input)?2:
      settings.metrics.findIndex(row=>row.some(k=>q.has(k)))
    const title=fingerprint([name,board].join(' '))
    const extra=fingerprint([settings.keywords,...settings.metrics.flat(),channel,range?'15 1 8 24 minute hour day':''].join(' '))
    const score=filters.length?weight(q,title,extra,filters):(near||!where&&board==='plan'?10:0)
    if(!score)continue
    const points=score+(askedForCount?78:0)+(q.has('task','openwork')&&board==='plan'?16:0)+(q.has('activity')&&board==='activity'?28:0)+(q.has('dashboard')?65:0)+(near?16:0)+(metric>=0?9:0)+(range?17:0)+(picked?42:0)+(q.has('unread','queue','principle','process','callback')?12:0)
    output.push({board,name,explicit:metric>=0,metric:metric<0?(board==='activity'?-1:near?Math.min(scope?.metric??0,settings.metrics.length-1):0):metric,score:points,network:channel,minutes:range})
  }
  return output
}
