import {registerWorkspaceTools} from '../lib/work-tools.mjs'
// Only the authenticated, visible page can open a form. No submit tool exists.
const extra=[
 {name:'bos_open_view',description:'Navigate to a bOS panel in this tab. Does not approve, send or launch third-party sites.',inputSchema:{type:'object',additionalProperties:false,required:['view'],properties:{view:{type:'string',enum:['dot','chat','tasks','costs','space','team']}}}},
 {name:'bos_prepare',description:'Show an editable task, expense or team message on screen for the human. No publication or other state change.',inputSchema:{type:'object',additionalProperties:false,required:['type','title'],properties:{type:{type:'string',enum:['task','cost','message']},title:{type:'string',maxLength:155},due:{type:'string',format:'date'}}}}
]
export function expose(current,signal){
  const next=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  const read=()=>{
    const page=current.current
    if(!page?.visible||signal.aborted)throw Error('Unavailable')
    return page
  }
  registerWorkspaceTools({signal,activity:current.current.s.suite,current:()=>{
    const ui=current.current
    return {user:ui.s.me,active:ui.visible,seq:ui.s.seq,updated:async()=>{await ui.refresh(false,true);await next()}}
  },extras:[
    {...extra[0],title:'bOS · Open a section',run:async input=>{
      const ui=read()
      if(!extra[0].inputSchema.properties.view.enum.includes(input.view)||ui.modal||ui.busy)throw Error('Unavailable')
      ui.go(input.view)
      if(!['dot','team'].includes(input.view))return {navigationStarted:true,view:input.view}
      await next()
      if(read().route!==input.view)throw Error('Navigation incomplete')
      return {view:input.view}
    }},
    {...extra[1],title:'bOS · Prepare a draft',run:async input=>{
      const ui=read()
      if(!extra[1].inputSchema.properties.type.enum.includes(input.type)||typeof input.title!=='string'||!input.title.trim()||input.title.length>155||ui.modal||ui.busy)throw Error('Invalid draft or busy')
      const date=typeof input.due==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(input.due)?input.due:''
      if(input.due!==undefined&&!date)throw Error('Invalid date')
      const type=input.type==='message'?'share':input.type
      ui.show(type,{title:input.title,due:date})
      await next()
      if(read().modal?.type!==type)throw Error('Draft unavailable')
      return {draft:true,submitted:false}
    }}
  ]})
}
let ctx
export function chime(){
  try{
    if(!ctx)ctx=new AudioContext()
    if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
    const begin=ctx.currentTime
    for(const [time,hz] of [[0,622.25],[.074,932.32]]){
      const note=ctx.createOscillator(),a=ctx.createGain(),t=begin+time
      note.frequency.value=hz
      a.gain.setValueAtTime(.00001,t);a.gain.exponentialRampToValueAtTime(.038,t+.009)
      a.gain.exponentialRampToValueAtTime(.00001,t+.25)
      note.connect(a);a.connect(ctx.destination);note.start(t);note.stop(t+.26)
    }
  }catch{}
}
export function viewport(){
  const html=document.documentElement,v=window.visualViewport
  const update=()=>{
    const use=v&&v.width<=1000&&Math.abs(v.scale-1)<.03
    const key=!!(use&&document.activeElement?.matches('input,textarea,[contenteditable=true]')&&(Math.max(window.innerHeight,document.documentElement.clientHeight)-v.height>78||v.offsetTop>30))
    html.style.setProperty('--height',use?Math.floor(v.height)+'px':'100dvh')
    html.style.setProperty('--top',key?Math.max(0,Math.round(v.offsetTop))+'px':'0px')
    html.toggleAttribute('data-writing',key)
  }
  const c=new AbortController(),opts={signal:c.signal,passive:true}
  let timer,frame
  const raf=()=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(update)
    clearTimeout(timer)
    timer=setTimeout(update,360)
  }
  v?.addEventListener('resize',raf,opts);v?.addEventListener('scroll',raf,opts)
  window.addEventListener('resize',raf,opts);document.addEventListener('focusin',raf,opts);document.addEventListener('focusout',raf,opts)
  update()
  return ()=>{c.abort();clearTimeout(timer);cancelAnimationFrame(frame)}
}
