import type {RefObject} from 'react'
import {guidedTerm,queryOf,type Query} from '../../../../lib/discovery'
import {visibleChannels,type Snapshot} from '../cloud'
import {threadOf} from '../orbit/conversations'
import type {Board,Log} from '../orbit/board-data'
import {winWindow} from './win-intent'
import {reportQuery,activityIntents} from './indices'
import type {Scope} from './route'

export type ThreadLink={
  insert:RefObject<null|((message:string)=>boolean)>
  hint:(line:string)=>{label:string;showing?:boolean;open:()=>void}|undefined
  close:()=>void
  showing:boolean
}

export function reports(q:Query,s:Snapshot,officeBoards:[Board,string][],scope:Scope|undefined,log:Log){
  const room=scope?.room??scope?.board
  // Carry a concrete granted traffic channel forward when a follow-up
  // comes from the same private thread. Never infer or switch a permission.
  const allowed=visibleChannels(s)
  let reportScope=scope
  if(room==='traffic'&&!scope?.channel){
    const previous=s.briefs.find(row=>{
      const at=threadOf(row)
      return at.room===room&&at.thread===scope?.thread
    })
    if(previous){
      const last=queryOf(threadOf(previous).text)
      const hints=allowed.filter(key=>last.has(key))
      if(hints.length===1)reportScope={...scope,channel:hints[0]}
    }
  }
  // “How much did I get done?” is a credit question, not an events filter.
  const actors=winWindow(q,scope?.board==='wins')===undefined?
    activityIntents(q,log.team,log.options):[{term:q,filter:'',label:''}]
  return actors.flatMap(actor=>
    reportQuery(actor.term,officeBoards,allowed,reportScope)
      .filter(p=>actor.term===q||p.board==='activity').map(proj=>({actor,proj})))
}

export function focusReport({actor,proj}:ReturnType<typeof reports>[number],log:Log){
  if(proj.board==='activity'){
    log.choose(actor.filter)
    if(proj.minutes)log.range(proj.minutes)
  }
  return {board:proj.board,metric:proj.metric,channel:proj.network}
}

export function wantsProjection(q:Query){
  return winWindow(q)!==undefined||q.has('dashboard','hour','minute','activity')||
    !q.has('agent','connector','mcp','thread','appearance','rewards','progress')
}

// A shortcut targets a single, granted chart. Unresolved names, partial
// questions and unsupported periods must stay in the composer for editing.
export function singleReport(line:string,s:Snapshot,boards:[Board,string][],scope:Scope,log:Log){
  if(line.length>128||line.includes('\n'))return
  const q=queryOf(guidedTerm(line)??line)
  if(!q.input||q.input.length<2||!wantsProjection(q))return
  const matches=reports(q,s,boards,scope,log).sort((a,b)=>b.proj.score-a.proj.score)
  if(!matches.length)return
  const [{proj,actor},second]=matches
  if(second&&second.proj.score===proj.score)return
  if(!proj.explicit&&!proj.network&&!q.has('task','plan','activity','hour','minute','dashboard','openwork','funnel','standards','team','traffic','leads','finance','expenses','links','dot'))return
  return {proj,actor}
}
