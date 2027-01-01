import type {Session} from '../../leadgen/types'
import {routes,localClients,type Desktop,type DeskPage,type LocalClient} from './desk/route'
import {directory} from './desk/directory'
import {stationKey} from './orbit/conversations'
import type {AppAim,Instrument} from './orbit/stations'
import {boardChoices} from './orbit/board-data'
import {productFlows} from '../../../lib/product-flows'
import {productCatalog} from '../../../lib/product-suite'
import {words} from '../../../lib/journey'
import {useEffect,useRef} from 'react'
import {registerWorkspaceTools} from '../../../lib/work-tools.mjs'
import {visibleChannels,type Snapshot} from './cloud'
import type {Area} from './activity'
import type {ProjectionRequest} from './orbit/Dashboard'

type Screen='apps'|'thread'
type Framing='desk'|'panorama'
type View={workflow:(id:string)=>void;pointTo:(app:Instrument,lens:AppAim['lens'])=>void;beside?:(r:ProjectionRequest)=>void;snapshot?:Snapshot;session:Session;page?:Desktop;display:(v:Desktop)=>void;rendered:boolean;busy:boolean;here?:Area;active:boolean;ids:Area[];immersive:boolean;overlay?:string
  open:(i:number,show?:Screen,lens?:Framing)=>void;report:(view:ProjectionRequest)=>void;reload:()=>void}
export function useCloudTools(view:View){
  const viewRef=useRef(view)
  viewRef.current=view
  const user=view.snapshot?.user.id,role=view.snapshot?.user.role
  const visible=view.active,orbit=view.immersive,netKey=visibleChannels(view.snapshot).join(',')
  useEffect(()=>{
    if(!visible||!user||!role)return
    const c=new AbortController()
    const allowed=viewRef.current.ids
    const until=async(test:(v:View)=>boolean,attempts=80)=>{
      for(let i=0;i<attempts;i++){
        if(c.signal.aborted||!viewRef.current.active)return false
        if(test(viewRef.current))return true
        await new Promise(resolve=>setTimeout(resolve,50))
      }
      return false
    }
    const useful=(preserveComposer=false)=>{
      const v=viewRef.current
      if(v.busy||v.overlay&&v.overlay!=='dashboard'||document.querySelector('.cd-picker,[role=menu],.wd-invite-modal,dialog[open]:not([data-window=dashboard],.cw-lens:not(:modal))')||
        Array.from(document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(
          '.cw-lens input:not([type=checkbox]),.cw-lens textarea,.wd-shell textarea,.wd-shell input:not([type=checkbox]),.wd-shell input:checked'
        )).some(el=>el.getClientRects().length&&!(preserveComposer&&el.matches('.wd-thread textarea[data-room-ask]'))&&el.value.trim()))
        throw Error('Finish the open action first')
      return v
    }
    const areaSchema={type:'object',properties:{area:{type:'string',enum:allowed}},required:['area'],additionalProperties:false}
    const visit=async(area:Area,show?:Screen,lens?:Framing)=>{
      if(lens!==undefined&&(!orbit||!['panorama','desk'].includes(lens)))throw Error('Choose a supported camera')
      const i=allowed.indexOf(area),v=useful()
      if(i<0||v.ids[i]!==area)throw Error('Area not available')
      v.open(i,show,lens)
      if(!await until(t=>t.rendered&&!t.page&&t.here===area&&t.overlay===show&&(!lens||Boolean(document.querySelector('[data-panorama]'))===(lens==='panorama'))&&(!show||!!document.querySelector('dialog[data-window="'+show+'"][open]'))))
        throw Error('Area not ready')
      return {area,visible:true,...lens?{lens}:{}}
    }
    const options=boardChoices(viewRef.current.snapshot!,words('en')).map(([id])=>id)
    const angles=['front','orbit','above']
    const networks=visibleChannels(viewRef.current.snapshot),primary=networks[0]??'meta'
    const appList=()=>directory(viewRef.current.session,allowed,c.signal)
    const appSchema={type:'string',pattern:'^[a-zA-Z0-9_-]{1,60}$'}
    const validApp=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(id)
    const panelSchema={
      type:'object',additionalProperties:false,required:['panel'],
      properties:{panel:{type:'string',enum:[...routes]},area:{type:'string',enum:allowed},
        board:{type:'string',enum:['overview',...options]},client:{type:'string',enum:[...localClients]},
        app:appSchema,workflow:appSchema,...networks.length?{channel:{type:'string',enum:networks}}:{}}
    }
    type Panel={panel:DeskPage;area?:Area;board?:ProjectionRequest['board']|'overview';channel?:ProjectionRequest['channel'];app?:string;workflow?:string;client?:LocalClient}
    const openPanel=async({panel,area,board,client,app,channel,workflow}:Panel)=>{
      if(!routes.includes(panel)||area!==undefined&&(panel!=='thread'||!allowed.includes(area))||
        board!==undefined&&(panel!=='dashboards'||board!=='overview'&&!options.includes(board))||
        channel!==undefined&&(board!=='traffic'||!networks.includes(channel))||
        client!==undefined&&(panel!=='mcp'||!localClients.includes(client))||
        workflow!==undefined&&(panel!=='apps'||app!==undefined||!validApp(workflow))||
        app!==undefined&&(panel!=='apps'||!validApp(app)))throw Error('Choose a supported panel and scope')
      if(app&&!(await appList()).some(item=>item.page.id===app))throw Error('App unavailable')
      if(c.signal.aborted||document.hidden)throw Error('Workspace unavailable')
      if(workflow){
        const apps=await appList()
        if(c.signal.aborted||document.hidden||!productFlows('en',apps.map(a=>a.page.id)).some(f=>f.id===workflow))
          throw Error('Workflow unavailable')
        useful(true).workflow(workflow)
        const ok=await until(()=>!!document.querySelector<HTMLElement>('dialog[data-flow-panel][open] [data-selected-flow="'+workflow+'"]')?.getClientRects().length)
        if(!ok)throw Error('Workflow not visible')
        return {visible:true,panel,workflow,preview:true}
      }
      const next:Desktop={page:panel}
      if(panel==='thread')next.room=stationKey(area)
      if(board==='overview')next.overview=true
      else if(board)next.board=board
      if(channel)next.channel=channel
      if(client)next.client=client
      if(app)next.app=app
      useful().display(next)
      const visible=await until(v=>{
        const el=document.querySelector<HTMLElement>('.wd-root:not([hidden]) [data-webdesk]')
        if(v.overlay||v.page?.page!==panel||!el?.getClientRects().length||el.dataset.webdesk!==panel)return false
        if(board==='overview'&&!el.querySelector('[data-overview]'))return false
        if(board&&board!=='overview'&&el.querySelector<HTMLElement>('[data-report-table]')?.dataset.reportTable!==board)return false
        if(channel&&!el.querySelector('[data-option="'+channel+'"][aria-pressed=true]'))return false
        if(client&&!el.querySelector('[data-setup-agent="'+client+'"]'))return false
        if(panel==='thread'&&(v.page.room!==next.room||!el.querySelector('.wd-thread textarea')))return false
        if(panel==='connectors'&&!el.querySelector('.wd-find input'))return false
        if(panel==='search'&&!el.querySelector('.wd-query input'))return false
        if(app&&!el.querySelector('[data-item="'+app+'"]'))return false
        return true
      })
      if(!visible)throw Error('Panel not ready')
      return {visible:true,panel,...app?{app}:{},...board?{board}:{},...client?{client}:{},...area?{area}:{},...channel?{channel}:{}}
    }
    registerWorkspaceTools({signal:c.signal,networks,current:()=>{
      const v=viewRef.current
      return {active:v.active,seq:v.snapshot?.seq,user:v.snapshot?.user,updated:async(id:string)=>{
        v.reload()
        await until(t=>!!t.snapshot?.briefs.some(q=>q.id===id&&q.status==='answered'))
      }}
    },extras:[{
      name:'bos_web_catalog',title:'bOS · Available tools',verifySeat:true,
      description:'List the available bOS panel, dashboard, channel, room and app identifiers for this seat. No records, company configuration, URLs, credentials or conversations.',
      annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{},additionalProperties:false},
      run:async()=>{
        const apps=await appList()
        return {panels:[...routes],areas:allowed,boards:options,overview:true,channels:networks,clients:[...localClients],
          modules:productCatalog(apps.map(a=>a.page)).groups.map(m=>({name:m.name,apps:m.list.map(p=>p.id)})),
          workflows:productFlows('en',apps.map(a=>a.page.id)).map(f=>({id:f.id,steps:f.steps.map(s=>s.app)})),
          apps:apps.map(({page,area})=>({id:page.id,area}))}
      }
    },{
      name:'bos_open_panel',title:'bOS · Navigate the web desk',verifySeat:true,
      description:'Open one panel in this tab. Choose an area only with thread, board only with dashboards (overview for the next step and all visible reports), channel only with a traffic board, client only with mcp, or either app or workflow from bos_web_catalog with apps. A workflow shows a preview. The person selects and confirms actions. Never pairs, sends, edits or opens an external site.',
      inputSchema:panelSchema,run:openPanel
    },{
      name:'bos_open_workspace_area',title:'bOS · Open a 3D area',verifySeat:true,
      description:'Navigate this private 3D workspace to one of my visible areas. '+(orbit?'Use lens panorama for the whole room with thread, apps and dashboard stations, or desk for the work surface. ':'')+'Does not create, confirm, send, close a draft, or open any other site.',
      inputSchema:orbit?{...areaSchema,properties:{...areaSchema.properties,lens:{type:'string',enum:['desk','panorama']}}}:areaSchema,
      run:({area,lens}:{area:Area;lens?:Framing})=>visit(area,undefined,lens)
    },...orbit?[{
      name:'bos_show_dashboard',title:'bOS · Project a dashboard in 3D',verifySeat:true,
      description:'Display a dashboard in my signed-in 3D space. Set beside to true to keep the current desktop thread open, including its unsent draft. Pick a camera angle and, for traffic only, an ad channel. Acknowledges the view only. For actual report data use the matching authorized read tool.',
      inputSchema:{type:'object',properties:{board:{type:'string',enum:options},lens:{type:'string',enum:angles},beside:{type:'boolean'},
        ...networks.length?{channel:{type:'string',enum:networks}}:{}},required:['board'],additionalProperties:false},
      run:async({board,lens='orbit',channel,beside=false}:Partial<ProjectionRequest>&{beside?:boolean})=>{
        if(!board||!options.includes(board)||!angles.includes(lens)||channel!==undefined&&(board!=='traffic'||!networks.includes(channel)))throw Error('Select one of your available views')
        if(typeof beside!=='boolean')throw Error('Use a boolean for beside')
        if(beside){
          const seat=useful(true)
          if(!seat.beside)throw Error('Open a desktop thread first')
          seat.beside({board,lens,channel:channel??primary})
          if(!await until(v=>{
            const el=document.querySelector<HTMLElement>('.wd-root:not([hidden]) [data-thread-projection] [data-instrument]')
            return !!v.beside&&el?.dataset.instrument===board&&el.dataset.angle===lens&&
              (board!=='traffic'||el.dataset.network===(channel??primary))&&!!el.querySelector('canvas[data-dock=ready]')
          }))throw Error('Projection not ready')
          return {visible:true,beside:true,board,lens,...board==='traffic'?{channel:channel??primary}:{}}
        }
        useful().report({board,lens,channel:channel??primary})
        if(!await until(v=>{
          const el=document.querySelector<HTMLElement>('dialog[data-window=dashboard][open] [data-report]')
          return v.overlay==='dashboard'&&el?.dataset.report===board&&el.dataset.angle===lens&&
            (board!=='traffic'||el.dataset.source===(channel??primary))
        }))throw Error('Dashboard not ready')
        return {visible:true,board,lens,...board==='traffic'?{channel:channel??primary}:{}}
      }
    },{
      name:'bos_show_room_thread',title:'bOS · Show my private room thread',verifySeat:true,
      description:'Show the private conversation for an allowed room in bOS. No message is sent or returned. Does not open a new Codex thread.',
      inputSchema:areaSchema,run:({area}:{area:Area})=>visit(area,'thread')
    },{
      name:'bos_show_room_apps',title:'bOS · Show the apps for a room',verifySeat:true,
      description:'Show the shelf for an area. To guide me to one object, pass the matching app and area from bos_web_catalog, optionally a lens. The 3D pilot points to it, or a compact list highlights it. No launch, pin, data entry or submission. Closing a guided visit returns to my work.',
      inputSchema:{...areaSchema,properties:{...areaSchema.properties,app:appSchema,lens:{type:'string',enum:angles}}},
      run:async({area,app,lens}:{area:Area;app?:string;lens?:AppAim['lens']})=>{
        if(app===undefined&&lens===undefined)return visit(area,'apps')
        if(!allowed.includes(area)||!validApp(app)||lens!==undefined&&!angles.includes(lens))throw Error('Choose an app in this area')
        const before=useful(true)
        const entry=(await appList()).find(item=>item.area===area&&item.page.id===app)
        if(!entry||c.signal.aborted||document.hidden)throw Error('App unavailable')
        const here=useful(true)
        if(here.page!==before.page||here.overlay!==before.overlay||here.here!==before.here)throw Error('View changed')
        const angle=lens??'front'
        here.pointTo(entry,angle)
        let mode='shelf'
        const shown=await until(v=>{
          if(v.here!==area||v.overlay!=='apps')return false
          const button=document.querySelector<HTMLElement>('dialog[data-window=apps][open] [data-work-app="'+app+'"]')
          if(!button?.getClientRects().length)return false
          if(button.hasAttribute('data-guide')){mode='list';return true}
          return v.rendered&&button.closest<HTMLElement>('[data-bay]')?.dataset.lens===angle&&button.hasAttribute('data-pointing')
        },180)
        if(!shown)throw Error('App not in view')
        return {area,app,visible:true,mode,...mode==='shelf'?{lens:angle}:{}}
      }
    }]:[]]})
    return ()=>c.abort()
  },[user,role,visible,orbit,netKey])
}
