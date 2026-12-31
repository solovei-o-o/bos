import {ui} from '../../../i18n/interface'
import {guidedTerm,queryOf} from '../../../../lib/discovery'
import {speaking} from './thread-matches'
import {words} from '../../../../lib/journey'
import type {Snapshot} from '../cloud'
import {resultsOf,winLabels} from '../orbit/personal'
import {boardChoices,channels,type Board,type Log} from '../orbit/board-data'
import type {Instrument,ShelfTarget} from '../orbit/stations'
import {sceneIntent,type Visit} from './scene-intent'
import {directTarget,lookupApp,guideTarget,overviewRequest,type ThreadTarget} from './direct'
import {focusReport,singleReport,type ThreadLink} from './reports'
import type {DeskPage,Desktop} from './route'

const commands:Record<string,DeskPage>={'/mcp':'mcp','/agents':'mcp','/apps':'apps','/reports':'dashboards','/dashboards':'dashboards',
  '/connectors':'connectors','/search':'search','/new':'thread'}

type Controls={
  active:Desktop
  open:(dest:Desktop)=>void
  apps?:Instrument[]|null
  scene?:Visit
  pointTo?:(app:ShelfTarget)=>void
  launch:(app:Instrument)=>void
  workflow:(query:string)=>void
  s:Snapshot
  log:Log
  w:ReturnType<typeof words>
}

// Both composers prefer navigation over sending a slash command as a prompt.
// Resolve against the visible catalogue on the active seat. Never accept a URL,
// a tool call, or a proposed route from the user's free text.
export function threadControls({active,open,apps,launch,pointTo,scene,s,log,w,workflow}:Controls){
  const search=(query:string)=>open({page:'search',query,origin:active})
  const overview=()=>open({page:'dashboards',overview:true,origin:active})
  function findApp(raw:string){
    if(raw.length>96||/[\r\n:<>/@=\\]/.test(raw))return
    return apps?.find(a=>a.page.id===raw)??lookupApp(queryOf(raw).input,apps)
  }
  function command(text:string){
    if(s.user.rooms&&!s.user.rooms.includes('plan')&&/^\/(plan|flows?)(\s|$)/i.test(text)){
      open({page:'apps',origin:active});return true
    }
    if(/^\/flows?(?:\s|$)/i.test(text)){
      workflow(text.replace(/^\/flows?\s*/i,'').trim().slice(0,70))
      return true
    }
    if(/^\/apps\s+/i.test(text)){
      const term=text.slice(5).trim()
      const app=findApp(term)
      if(!app)search(term)
      else if(pointTo)pointTo(app)
      else open({page:'apps',app:app.page.id,origin:active})
      return true
    }
    if(text==='/overview'){overview();return true}
    if(text==='/plan'){open({page:'dashboards',board:'plan',origin:active});return true}
    if(!Object.hasOwn(commands,text))return false
    const page=commands[text]
    if(page==='thread')open({page,room:active.room,thread:crypto.randomUUID()})
    else open({page,origin:active})
    return true
  }
  function jump(line:string):ThreadTarget|undefined{
    const name=guidedTerm(line)
    if(name){
      const {exact,area,term}=guideTarget(name,apps,active.room)
      if(exact&&pointTo)return {label:ui(exact.page.name),kind:'guide',open:()=>pointTo(exact)}
      if(area&&pointTo)return {label:w('Застосунки кімнати','Приложения комнаты','Room apps','יישומים בחדר'),kind:'guide',open:()=>pointTo({area})}
      const target=scene&&sceneIntent(term,w,true)
      if(target&&scene)return {kind:'scene',label:target.label,open:()=>scene(target.kind,target.client)}
    }
    if(line.length<=120&&!line.includes('\n')&&speaking(queryOf(line))){
      return {label:w('Знайти у своїх тредах','Найти в своих ветках','Search my threads','חיפוש בשרשורים שלי'),kind:'search',open:()=>search(line)}
    }
    if(overviewRequest(line)){
      return {label:w('Огляд роботи','Обзор работы','Workspace overview','סקירה כללית'),kind:'overview',open:overview}
    }
    return directTarget(line,apps,ui,id=>{
      const app=apps?.find(a=>a.page.id===id)
      if(app)launch(app)
    },client=>open({page:'mcp',client,origin:active}))
  }
  // With the GPU disabled or in a narrow window the same hint opens a full
  // report. The query stays in memory and is never part of a URL.
  const reportHint:ThreadLink['hint']=line=>{
    const report=resolvedReport(line,s,boardChoices(s,w),active,log,w)
    if(!report)return
    return {label:report.label,open:()=>open({page:'dashboards',...report.select(),origin:active})}
  }
  const hub=s.host&&apps?.find(a=>a.page.id==='agentHub')
  return {command,search,jump,reportHint,loadingApps:apps===undefined,agentHub:hub?()=>launch(hub):undefined}
}

export function resolvedReport(line:string,s:Snapshot,choices:[Board,string][],at:Desktop,log:Log,w:Controls['w']){
  if(!line){
    const preferred=choices.find(([id])=>id===(at.board??at.room??'dot'))??choices[0]
    if(!preferred)return
    return {label:preferred[1],showing:preferred[0]===at.board,
      select:()=>({board:preferred[0],metric:undefined,channel:undefined})}
  }
  const match=singleReport(line,s,choices,at,log)
  if(!match)return
  const {actor,proj}=match
  const credit=proj.board==='wins'?resultsOf(s.plan.progress)?.periods[proj.metric]:undefined
  const label=credit?[winLabels(w)[proj.metric],w('Виконано','Выполнено','Done','הושלמו')+' '+credit.done,credit.xp+' XP'].join(' · '):[proj.name,actor.label,proj.network&&channels[proj.network],
    proj.minutes&&(proj.minutes>=60?proj.minutes/60+' h':proj.minutes+' min')].filter(Boolean).join(' · ')
  const showing=proj.board===at.board&&(proj.metric==null||at.metric===proj.metric)
    &&(!proj.network||proj.network===at.channel)
    &&(proj.board!=='activity'||actor.filter===log.filter&&(!proj.minutes||proj.minutes===log.period))
  return {label,showing,select:()=>focusReport(match,log)}
}
