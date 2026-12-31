'use client'
import {useContext,useEffect,useEffectEvent,useState} from 'react'
import {stops,type Stop} from '../../lib/orbit'
import {resolvePage} from '../../lib/team-navigation'
import {visibleTool} from '../../lib/orbit-tools'
import {WorkspacePages} from './panel'
import {ui} from '../i18n/interface'
import {arenaPath,talkPath,taskPath,useAstra} from './companion'
import {useFeedback} from './feedback'
import {useGuide} from './guide-context'
import {t} from './astra-text'
import {filterToggle,itinerary,landing,onForm,routeKey,type Landing,type Trip} from './orbit-route'
import type {NavigationHelp} from './orbit-actions'

type Open=(href:string)=>true|undefined
type Destination={trip:Trip;aim:Landing;host:HTMLDialogElement|null}
const links:Partial<Record<Stop,string>>={arena:arenaPath,talk:talkPath,chat:'/crm?view=chat&mode=choose',overview:'/crm',tree:talkPath+'&pane=tree'}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
export function useTravel(url:URL,open:Open,reveal:()=>void){
  const pages=useContext(WorkspacePages)
  const {guide:g}=useGuide()
  const {query:{data}}=useAstra()
  const {notify,cue,device}=useFeedback()
  const [trip,go]=useState<Trip>()
  const [arrived,arrive]=useState<Destination>()
  const active=arrived&&arrived.trip===trip?arrived:undefined
  const abort=()=>{go(undefined);arrive(undefined)}
  function start(request:NavigationHelp,index?:number){
    if(!stops.includes(request.stop))return
    const tour=index??(request.stop==='tour'?0:undefined)
    let stop=tour!==undefined?itinerary[tour]:request.stop
    let job,report=false
    if(request.form){
      const dialog=document.querySelector<HTMLDialogElement>('dialog.ym-modal[open]')
      if(!dialog||!onForm(dialog,{...request,page:location.href,step:0}))return
      if(stop==='next'){
        const id=dialog.querySelector<HTMLElement>('[data-orbit-form=next]')?.dataset.orbitId
        if(!id)return
        job={id,day:g?.day??''}
        report=!!g?.choices.find(item=>item.id===id)?.report
      }
    }else if(stop==='next'){
      const live=g?.state.stage==='live'
      const next=live?g.next:g?.choices.find(item=>item.id===data?.next[0]?.id)
      if(live&&(g.signal==='stale'||g.signal==='blocked'||!next)||next?.protected)stop='overview'
      else{
        job=next??(!live?data?.next[0]:undefined)
        if(!job)stop='overview'
        else report=!!next?.report
      }
    }
    if(request.target){
      job={id:request.target.closest('dialog')?.querySelector<HTMLElement>('[data-orbit-form=next]')?.dataset.orbitId??'',day:g?.day??''}
      stop='next'
    }
    const section=stop==='tools'?(request.tool?visibleTool(request.tool,pages):pages.find(x=>x.id===request.section)):undefined
    if(stop==='tools'&&!section){
      notify(t('orMissing'),'error')
      return
    }
    const href=job?taskPath(job):section?.href??links[stop]??'/crm?view='+stop
    if(!request.target&&!request.local){
      if(new URL(href,location.origin).href!==location.href&&!open(href))return
    }else if(request.target&&!request.target.closest('dialog.ym-modal[open]'))return
    reveal()
    go({...request,stop,section:section?.id??(request.local?request.section:undefined),sectionTitle:section?ui(section.name):undefined,index:tour,page:location.href,step:0,form:!!request.form||stop==='next',job:job?.id,report})
    cue('tap')
  }
  const request=useEffectEvent((e:Event)=>start((e as CustomEvent<NavigationHelp>).detail))
  useEffect(()=>{
    function accept(e:Event){request(e)}
    window.addEventListener('astra:show',accept)
    return ()=>window.removeEventListener('astra:show',accept)
  },[])
  // The local native panel can resume a read-only hint for the already
  // open section. An injected value cannot select a different destination.
  useEffect(()=>{
    if(!data||!['127.0.0.1','192.0.2.131'].includes(location.hostname))return
    const frame=requestAnimationFrame(()=>{
      try{
        const section=sessionStorage.getItem('astra.panel.help')
        if(!section)return
        sessionStorage.removeItem('astra.panel.help')
        const page=resolvePage(pages,new URL(location.href))
        if(section!==page?.id)return
        go({stop:'tools',section,sectionTitle:ui(page.name),page:location.href,step:0})
      }catch{/* Guidance remains available from the companion menu. */}
    })
    return ()=>cancelAnimationFrame(frame)
  },[data,pages])
  useEffect(()=>{
    if(!active?.trip.result)return
    const timer=window.setTimeout(()=>{go(undefined);arrive(undefined)},8500)
    return ()=>clearTimeout(timer)
  },[active?.trip])
  function fail(){notify(t('orNoTarget'),'error');abort()}
  const changed=useEffectEvent(fail)
  useEffect(()=>{
    if(!trip)return
    let frame=0,seen:Landing|undefined,dialog:HTMLDialogElement|null=null
    const timeout=window.setTimeout(()=>{if(!seen)changed()},6500)
    const schedule=()=>{
      if(!frame)frame=requestAnimationFrame(inspect)
    }
    function inspect(){
      frame=0
      if(!trip)return
      // A buyer panel can add its authorized source after loading. Keep a
      // read-only marker during that redirect, but never carry a form to a
      // new location or follow navigation to a different section.
      if(trip.page!==location.href&&(trip.stop!=='tools'||trip.form||
        resolvePage(pages,new URL(location.href))?.id!==trip.section)){abort();return}
      const modal=document.querySelector<HTMLDialogElement>('dialog.ym-modal[open]')
      if(modal&&!trip.form){
        if(onForm(modal,trip))go({...trip,form:true,index:undefined,step:0})
        else abort()
        return
      }
      if(dialog&&dialog!==modal){abort();return}
      if(modal&&trip.form){
        // A deep-linked task renders a temporary loading dialog before
        // the permission-checked task editor arrives.
        if(!dialog&&trip.stop==='next'&&modal.querySelector('.ym-loading'))return
        if(!onForm(modal,trip)){abort();return}
        dialog=modal
      }
      const next=landing(trip,modal)
      if(!next){
        if(seen&&!seen.element.isConnected)abort()
        return
      }
      if(next.element===seen?.element&&seen?.tip===next.tip)return
      seen?.element.removeAttribute('data-or-spot')
      seen=next
      const el=next.element
      el.setAttribute('data-or-spot','')
      if(!trip.target){
        const rect=el.getBoundingClientRect(),a=modal?.getBoundingClientRect()
        const endBuffer=trip.stop==='talk'?72:100
        if(rect.top<(a?.top??0)+75||rect.bottom>(a?.bottom??innerHeight)-endBuffer||
          rect.left<0||rect.right>innerWidth)
          el.scrollIntoView({block:trip.stop==='talk'?'nearest':'center',inline:'center',behavior:device.motion&&!reduced()?'smooth':'instant'})
      }
      arrive({trip,aim:next,host:modal})
    }
    const observer=new MutationObserver(schedule)
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','disabled','hidden','aria-expanded']})
    const change=(e:Event)=>{
      if(trip.stop!=='next'||!dialog?.contains(e.target as Node))return
      if((e.target as Element).matches('select[name=status],input[type=checkbox],textarea[name=progress]'))
        go({...trip,target:undefined,step:0})
    }
    // Once a person starts work, don't keep a floating, mobile-sized
    // guide over their funnel or the approval dialog.
    const editing=(e:Event)=>{
      if(trip.section==='studio'&&(e.target as Element)?.closest?.('[data-bf=studio]'))abort()
    }
    document.addEventListener('pointerdown',editing,true)
    document.addEventListener('input',editing,true)
    document.addEventListener('change',change)
    window.addEventListener('resize',schedule)
    schedule()
    return ()=>{
      cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      observer.disconnect()
      document.removeEventListener('pointerdown',editing,true)
      document.removeEventListener('input',editing,true)
      document.removeEventListener('change',change)
      window.removeEventListener('resize',schedule)
      seen?.element.removeAttribute('data-or-spot')
    }
  },[trip,url,device.motion,pages])
  function advance(){
    if(!active||!trip)return
    const {aim,host}=active
    if(aim.advance==='tour')return start(trip,(trip.index??0)+1)
    if(aim.advance==='field'){
      const updated={...trip,step:trip.step+1}
      const next=landing(updated,host)
      if(!next)return fail()
      if(next.tip!=='orConfirm')next.element.querySelector<HTMLElement>('input,select,textarea')?.focus({preventScroll:true})
      cue('tap');go(updated)
      return
    }
    if(aim.advance==='reveal'){
      // Never toggle back to closed if the user already opened it.
      const button=aim.element
      if(!(button instanceof HTMLButtonElement)||button.form||button.disabled||
        !button.isConnected||trip.page!==location.href)return fail()
      if(button.matches(filterToggle))button.click()
      return
    }
    // Only these inert form openers can be invoked. A highlighted
    // value, submit, approval or messaging control can never be clicked here.
    if(aim.advance==='create'){
      const element=aim.element
      const key=routeKey(trip)
      if(!['plan','finance','calendar','mail','wallets'].includes(key)||!element.isConnected||
        !(element instanceof HTMLButtonElement)||element.form||element.disabled||
        element.dataset.orbit!==key||trip.page!==location.href)return fail()
      element.click()
      return
    }
    abort()
  }
  return {start,abort,advance,active,trip}
}
