'use client'
import {useEffect,useMemo,useState} from 'react'
import {api} from '../../api'
import {localeFormat,currentLocale} from '../../i18n/core'
import {words} from '../../../lib/journey'
import {compute} from '../../../lib/work-formula'
import {fromLocation} from '../../../lib/work-navigation'
import {kyivDay} from '../../../lib/team'
import {defaultSettings,dates,sorted,filterRows,type CardPatch,type Collection,type Layout,type Settings,type SavedView,type Library,type Task} from '../../../lib/work-views'
import {readError,refresh,send,team,uid,useAction,useLoad} from '../tools'
import type {Plan} from '../planner'
import {labels} from './terms'

export const libraryPath=team+'work-views',dataPath=team+'work-items',timePath=team+'work-time'
export type PlanProps={layout:'list'|'board';changeLayout:(v:'list'|'board')=>void}
export type NewTask=(initial?:{day?:string;card?:CardPatch;duplicate?:Task;parent?:Task;assignee?:string})=>void
export type Open=(task:Task)=>void
export type Patch={status?:string;card?:CardPatch;startDate?:string;endDate?:string;assigneeId?:string;sprintId?:string|null;progress?:string;title?:string}
export async function update(task:Task,patch:Patch){
  return send('/api/core/planning',{action:'update_task',requestId:uid(),id:task.id,revision:task.revision,status:task.status,progress:task.progress,...patch})
}
function ask(){
  const t=words(currentLocale())
  return window.confirm(t('Скинути незбережені налаштування подання?','Сбросить несохранённые настройки представления?',
    'Discard unsaved view changes?','לבטל שינויים שלא נשמרו בתצוגה?'))
}
function useRows(from:string,to:string){
  const path=dataPath+'?'+new URLSearchParams({from,to})
  const query=useLoad<Collection>(path,24000)
  const [tail,set]=useState<{base:Collection;items:Task[];error?:string}>()
  const head=query.data,{revalidate}=query
  useEffect(()=>{
    if(!head?.next)return
    const abort=new AbortController()
    const run=async()=>{
      let cursor:string|null=head.next
      const items=[...head.items]
      while(cursor){
        const part:Collection=await api<Collection>(path+'&after='+encodeURIComponent(cursor),{signal:abort.signal})
        if(abort.signal.aborted)return
        if(part.next&&part.next<=cursor)throw Error('Cursor')
        items.push(...part.items)
        cursor=part.next
      }
      if(!abort.signal.aborted){
        if(items.length!==head.total)revalidate()
        else set({base:head,items})
      }
    }
    void run().catch(error=>{if(!abort.signal.aborted)set({base:head,items:[],error:readError(error)})})
    return ()=>abort.abort()
  },[head,path,revalidate])
  const current=tail?.base===head?tail:undefined
  return {...query,data:head?.next?current?.items:head?.items,error:query.error??current?.error,total:head?.total}
}
export function useViews({layout,changeLayout}:PlanProps,anchor:string,pinned?:string){
  const query=useLoad<Library>(libraryPath,30000)
  const [source]=useState(()=>new URLSearchParams(location.search))
  const [direct,clearDirect]=useState(()=>pinned?undefined:fromLocation(source))
  const [target,select]=useState<string|undefined>(()=>pinned??(direct?'':source.get('saved')??undefined))
  const [draft,preview]=useState<{base:SavedView|null;settings:Settings}>()
  const [cache,stash]=useState<{data:Library;at:number}>()
  const library=query.error?undefined:cache&&(!query.at||cache.at>query.at)?cache.data:query.data
  const action=useAction()
  const selected=target??library?.selection.view??''
  const view=library?.views.find(v=>!v.archived&&v.id===selected)??null
  const current=draft?.base??view
  const defaults=useMemo(()=>defaultSettings(layout),[layout])
  const cfg=draft?.settings??direct??view?.options??defaults
  const range=dates(anchor,cfg)
  const change=(patch:Partial<Settings>)=>preview(prior=>({base:prior?prior.base:view,settings:{...(prior?.settings??cfg),...patch}}))
  function choose(id:string,skip=false){
    if(draft&&!skip&&!ask())return
    clearDirect(undefined);preview(undefined);select(id)
  }
  function switchLayout(kind:Layout){
    if(kind===cfg.layout)return
    if((kind==='list'||kind==='board')&&!view)changeLayout(kind)
    const group=kind==='board'&&cfg.group==='none'?'status':cfg.group
    change({layout:kind,group,lane:cfg.lane===group?'none':cfg.lane})
  }
  const mutate=async(body:object)=>{
    const data=await send<Library>(libraryPath,body)
    stash({data,at:Date.now()})
    return data
  }
  const selection=async(view:string|null,pinned:string[],data=library)=>{
    if(!data)return
    return mutate({action:'selection',view,pinned,revision:data.selection.revision})
  }
  const save=async(name:string,visibility:string,duplicate:boolean,home:boolean)=>{
    const id=duplicate||!current?uid():current.id
    const record={action:'view',id,name,visibility,revision:duplicate||!current?0:current.revision,options:cfg}
    return action.run(async()=>{
      const result=await mutate(record)
      choose(id,true)
      const pins=result.selection.pinned
      if(home)await selection(id,pins.includes(id)||pins.length>=20?pins:[...pins,id],result)
    },'','saved')
  }
  const edit=async(body:object)=>action.run(async()=>{await mutate(body)},'','saved')
  const pin=(id:string,home=false)=>{
    if(!library)return
    const {view,pinned}=library.selection
    return action.run(()=>selection(home?id===view?null:id:view,home?pinned:pinned.includes(id)?pinned.filter(t=>t!==id):[...pinned,id]),'','saved')
  }
  const status={...query,data:library}
  const missing=!!(library&&target&&!view)
  return {action,query:status,library,choose,view:current,missing,cfg,change,switchLayout,reset:()=>preview(undefined),dirty:!!draft,save,pin,edit,...range}
}
export type Controller=ReturnType<typeof useViews>
export type Workspace=ReturnType<typeof useWork>
export function useWork(controls:Controller,plan:Plan,sprint:string,open:Open,create:NewTask){
  const {cfg,library,from,to}=controls
  const data=useRows(from,to)
  const [search,find]=useState('')
  const [chosen,set]=useState<string[]>([])
  const [notice,note]=useState('')
  const [failed,fail]=useState<string[]>([])
  const [drag,dragging]=useState<Task|null>(null)
  const action=useAction()
  const today=kyivDay(),locale=localeFormat()
  const {items:all,fields}=useMemo(()=>compute((data.data??[]).filter(t=>!sprint||t.sprintId===sprint),
    library?.fields.filter(f=>!f.archived)??[],cfg.formulas,today),[data.data,sprint,library,cfg.formulas,today])
  const label=useMemo(()=>labels(plan,fields,all,locale),[plan,fields,all,locale])
  const rows=useMemo(()=>sorted(filterRows(all,cfg,plan.selfId,search,today),cfg.sort,locale,label,today),[all,cfg,plan.selfId,search,today,label,locale])
  const selected=rows.filter(t=>chosen.includes(t.id)&&!t.launchFollowup)
  const pick=(ids:string[])=>{set(ids);fail([]);note('')}
  const toggle=(id:string)=>pick(chosen.includes(id)?chosen.filter(v=>v!==id):[...chosen,id])
  const t=words(currentLocale())
  const apply=(task:Task,patch:Patch)=>{
    if(action.busy||task.launchFollowup)return
    if(patch.status==='done'&&task.waiting||task.goalId&&!task.progress&&['done','blocked'].includes(patch.status??'')){open(task);return}
    return action.run(()=>update(task,patch),'',patch.status==='done'?'done':'saved')
  }
  function bulk(change:(task:Task)=>Patch){
    return action.run(async()=>{
      const failures:string[]=[]
      let n=0
      for(const task of selected){
        const patch=change(task)
        try{
          if(task.waiting&&patch.status==='done')throw Error()
          await update(task,patch);n++
        }catch{failures.push(task.id)}
        note(t('Збережено','Сохранено','Saved','נשמרו')+' '+n+' / '+selected.length)
      }
      set(failures);fail(failures)
      if(failures.length)refresh()
    },'','saved')
  }
  function order(key:string,extra=false){
    const found=cfg.sort.find(x=>x.key===key)
    const next=extra?cfg.sort.filter(x=>x.key!==key):[]
    if(!found?.desc)next.push({key,desc:!!found})
    controls.change({sort:next.slice(-5)})
  }
  return {controls,plan,fields,all,rows,selected,search,find,pick,toggle,label,order,action,apply,bulk,failed,notice,
    open,create,drag,dragging,today,locale,t,data}
}
