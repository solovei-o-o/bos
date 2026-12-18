import {tools} from '../../engine/managed/tools.mjs'
import {api} from './client.mjs'
// Only the authenticated, visible page can open a form. No submit tool exists.
const extra=[
 {name:'bos_open_view',description:'Navigate to a bOS panel in this tab. Does not approve, send or launch third-party sites.',inputSchema:{type:'object',additionalProperties:false,required:['view'],properties:{view:{type:'string',enum:['dot','chat','tasks','costs','space','team']}}}},
 {name:'bos_prepare',description:'Show an editable task, expense or team message on screen for the human. No publication or other state change.',inputSchema:{type:'object',additionalProperties:false,required:['type','title'],properties:{type:{type:'string',enum:['task','cost','message']},title:{type:'string',maxLength:155},due:{type:'string',format:'date'}}}}
]
export function expose(current,signal){
  const registry=document.modelContext
  if(!registry?.registerTool)return
  for(const tool of [...tools,...extra]){
    const execute=async input=>{
      if(signal.aborted)throw new Error('Session ended')
      const ui=current.current
      if(tool.name==='bos_open_view'){
        if(!extra[0].inputSchema.properties.view.enum.includes(input.view)||ui.modal||ui.busy)throw Error('Unavailable')
        ui.go(input.view)
        return {view:input.view}
      }
      if(tool.name==='bos_prepare'){
        if(!extra[1].inputSchema.properties.type.enum.includes(input.type)||typeof input.title!=='string'||!input.title.trim()||input.title.length>155||ui.modal||ui.busy)throw Error('Invalid draft or busy')
        const date=typeof input.due==='string'&&/^20\d\d-\d\d-\d\d$/.test(input.due)?input.due:''
        ui.show(input.type==='message'?'share':input.type,{title:input.title,due:date})
        return {draft:true,submitted:false}
      }
      const result=await api('tool',{name:tool.name,input:input||{}},signal)
      if(tool.name==='bos_dot_reply')await ui.refresh()
      return result
    }
    try{
      Promise.resolve(registry.registerTool({...tool,execute},{signal})).catch(()=>{})
    }catch{}
  }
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
