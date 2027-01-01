import {instrument,type Model} from '../../../app/components/team/space/orbit/projector'
import {pier} from '../../../app/components/team/space/orbit/bay'
import type {Stage} from '../../../app/components/team/space/stage'
import {mixer,type Sound} from '../../../app/components/team/space/orbit/acoustics'
import {levelFor,spectra,paint as enamel} from '../../../app/lib/astra'
import {colours} from '../../../app/components/team/space/layout'
import {practice} from './practice.mjs'
import {story} from './story.mjs'

type Tool='apps'|'stats'|'thread'|'suit'
type Frame={seat:number;current:number;completed:boolean;areas:number[]}
type Controls={read:()=>Frame;pause:()=>void;seek:(index:number)=>void;visit:(i:number)=>void;
  span:()=>void;stage:()=>Stage|undefined;resume:()=>void}
const lang=document.documentElement.lang as keyof typeof practice
const s=practice[lang],book=story[lang],a=s.actions
const root=document.querySelector<HTMLElement>('main')!
const byId=(id:string)=>document.getElementById(id)!
const tools:Tool[]=['apps','stats','thread','suit']
const colors=['#89bcff','#9bffd5','#ffc382']
const point=(index:number)=>String(index+1).padStart(2,'0')
const make=(parent:HTMLElement,label:string,act:()=>void)=>{
  const item=document.createElement('button')
  item.type='button';item.textContent=label
  item.addEventListener('click',act);parent.appendChild(item)
  return item
}
const label=(parent:HTMLElement,value:string,cls?:string)=>{
  const item=document.createElement('span')
  item.textContent=value
  if(cls)item.className=cls
  parent.appendChild(item)
  return item
}
type Ink=typeof spectra[number]
let color:Ink='violet'
export function costume(score:boolean){return {skin:'lynx' as const,color,level:levelFor(score?10:0).level,xp:score?10:0,badge:score?2:null}}
export function sampleBars(seat:number,frame:number,complete:boolean){
  if(seat===3||seat===4)return [72,16,5]
  if(complete)return [0,0,1]
  return frame===0?[1,0,0]:[0,1,0]
}
export function normalized(values:number[]){
  const max=Math.max(...values,1)
  return values.map(n=>n/max)
}

export function rehearsal(c:Controls){
  const windowEl=byId('practice'),panel=byId('field'),controls=byId('controls')
  const angle=byId('angle'),sound=byId('sound')
  const host=root.querySelector<HTMLElement>('.view')!
  const pads=[...host.querySelectorAll<HTMLButtonElement>('[data-console-pad]')]
  let focus:HTMLElement|undefined,mode:Tool|undefined,free:(()=>void)|undefined
  let audio:AudioContext|undefined,bank:ReturnType<typeof mixer>|undefined,enabled=false
  const play=(name:Sound)=>{
    if(!enabled||document.hidden)return
    try{bank?.play(name)}catch{bank?.quiet()}
  }
  async function toggleAudio(){
    if(enabled){
      enabled=false;bank?.quiet();sound.setAttribute('aria-pressed','false');return
    }
    try{
      audio??=new AudioContext()
      await audio.resume()
      bank??=mixer(audio,48)
      sound.setAttribute('aria-pressed','true')
      enabled=true;play('link')
    }catch{sound.setAttribute('aria-label',s.silent);sound.title=s.silent;sound.setAttribute('aria-pressed','false')}
  }
  function close(restore=true){
    if(!mode)return
    const old=mode
    mode=undefined;delete root.dataset.utility
    free?.();free=undefined
    windowEl.hidden=true;windowEl.removeAttribute('data-strip')
    byId('bay').replaceChildren()
    panel.replaceChildren();controls.replaceChildren()
    host.inert=false
    byId(old).setAttribute('aria-pressed','false')
    if(restore){
      const target=focus?.isConnected&&focus.getClientRects().length?focus:byId(old)
      target.focus({preventScroll:true})
      play('snap')
    }
    focus=undefined
  }
  function paint(wide:boolean,choice:boolean){
    for(const pad of pads)pad.hidden=!wide
    byId('span').setAttribute('aria-pressed',String(wide))
    root.toggleAttribute('data-wide',wide)
    root.toggleAttribute('data-choice',choice)
  }
  function gallery(stage:Stage,frame:Frame,signal:AbortSignal){
    const deck=byId('bay')
    const list=frame.seat===3||frame.seat===4?[1,3,4,5,6]:[0,1,2,5,6]
    const ids=['overview','plan','chat','traffic','leads','docs','profile']
    const cues=[0,1,5,2,3,4]
    // Keep targets large enough for an entire app name in a split pane.
    if(innerWidth<545){
      list.splice(3,1)
      list.splice(frame.seat===3||frame.seat===4?0:2,1)
    }
    const items=list.map((k,i)=>{
      const b=make(deck,s.labels[k],()=>{if(k===6)open('suit');else c.seek(cues[k])})
      b.dataset.application=ids[k]
      const select=()=>{
        bay.focus(i)
        items.forEach((v,n)=>v.toggleAttribute('data-hot',i===n))
        stage.exhibit?.(bay.view)
      }
      b.addEventListener('pointerenter',select,{signal})
      b.addEventListener('focus',select,{signal})
      return b
    })
    const bay=pier(frame.seat,list.map(k=>ids[k]),items,colours[frame.seat])
    stage.exhibit?.(bay.view)
    free=()=>{stage.exhibit?.();bay.dispose()}
    let i=0
    const view=()=>{
      bay.view.lens=(['front','orbit','above'] as const)[i]
      stage.exhibit?.(bay.view)
      angle.title=s.angles[i]+' · V'
    }
    angle.addEventListener('click',()=>{i=(i+1)%3;view();play('lift')},{signal})
    view()
    label(controls,s.instruction)
  }
  function thread(frame:Frame){
    const sequence=frame.areas.map((seat,i)=>({seat,i}))
    const same=sequence.filter(t=>frame.seat===t.seat&&t.i<=frame.current)
    const tab=(all:boolean)=>{
      windowEl.toggleAttribute('data-strip',!!same.length&&!all)
      panel.replaceChildren()
      const entries=all?sequence:same.slice().reverse()
      for(const {i} of entries){
        const b=make(panel,'',()=>c.seek(i));b.dataset.jump=String(i)
        const rank=label(b,point(i),'number')
        rank.dir='ltr'
        const text=label(b,'')
        label(text,book.chapters[i][0],'name')
        label(text,book.chapters[i][1],'detail')
        b.setAttribute('aria-current',String(i===frame.current))
      }
      toggle.textContent=all?s.activity:s.all
      toggle.disabled=!same.length
      panel.scrollTop=0
    }
    const toggle=make(controls,'',()=>{showAll=!showAll;tab(showAll);play('snap')})
    let showAll=!same.length
    tab(showAll);label(controls,s.note)
  }
  function screen(stage:Stage,frame:Frame,signal:AbortSignal){
    const actor=mode==='suit'
    const chart=frame.seat===3||frame.seat===4
    const values=sampleBars(frame.seat,frame.current,frame.completed)
    const names=chart?s.kpi:s.jobs
    const index=values.findIndex(n=>n>0)
    const model:Model=actor?{kind:'portrait',ratios:[],focus:-1,lens:'orbit',colors:[],look:{...costume(frame.completed),wave:0}}
      :{kind:'columns',colors,ratios:normalized(values),lens:'orbit',focus:index}
    const view=instrument(model)
    const markers:HTMLButtonElement[]=[]
    const redraw=()=>stage.project(view.draw)
    const buttons:HTMLButtonElement[]=[]
    const select=(i:number)=>{
      model.focus=i;play('glass')
      for(const arr of [buttons,markers])arr.forEach((p,k)=>p.setAttribute('aria-pressed',String(k===i)))
      redraw()
    }
    if(actor){
      const look=model.look!
      markers.push(make(panel,a[9],()=>{look.wave++;play('link');redraw()}))
      markers[0].className='wave'
      label(panel,a[10]+' '+look.level+' · '+(frame.completed?10:0)+' XP','level')
      for(const [i,tone] of spectra.entries()){
        const b=make(controls,'',()=>{
          color=tone;look.color=color
          buttons.forEach((v,j)=>v.setAttribute('aria-pressed',String(i===j)))
          play('snap');redraw()
        })
        b.dataset.tint=tone
        b.style.setProperty('--color',enamel[tone][1])
        b.setAttribute('aria-label',s.colors[i]);b.title=s.colors[i]
        b.setAttribute('aria-pressed',String(tone===color))
        buttons.push(b)
      }
      label(controls,s.wave)
    }else{
      for(const [i,v] of values.entries()){
        const b=make(controls,names[i]+' · '+v,()=>select(i))
        b.style.setProperty('--color',colors[i])
        b.dataset.series=String(i)
        buttons.push(b)
        const pin=make(panel,String(v),()=>select(i))
        pin.dataset.pin=String(i)
        pin.style.setProperty('--color',colors[i])
        pin.setAttribute('aria-label',names[i]+' · '+v)
        markers.push(pin)
      }
      select(index)
    }
    const measure=()=>{
      const b=panel.getBoundingClientRect()
      view.set({x:Math.round(b.x),y:Math.round(b.y),width:Math.round(b.width),height:Math.round(b.height)},markers)
      redraw()
    }
    const ro=new ResizeObserver(measure);ro.observe(panel);measure()
    let x=0,y=0,ox=0,oy=0,dx=0,dy=0,origin=-1,hasMoved=false
    panel.addEventListener('pointerdown',e=>{
      if(e.button||!e.isPrimary||(e.target as Element).closest('button'))return
      x=e.clientX;y=e.clientY;origin=e.pointerId
      ox=dx;oy=dy;hasMoved=false;panel.setPointerCapture(origin)
    },{signal})
    panel.addEventListener('pointermove',e=>{
      if(e.pointerId===origin){
        if(!hasMoved&&Math.hypot(x-e.clientX,y-e.clientY)<4)return
        hasMoved=true
        dx=ox+(x-e.clientX)*(actor?6:1.9)/panel.clientWidth
        dy=Math.max(-.49,Math.min(.62,oy+(e.clientY-y)*1.6/panel.clientHeight))
        view.rotate(dx,dy);redraw()
      }else if(!reduced()&&actor)view.glance?.(e.clientX,e.clientY)
    },{signal})
    panel.addEventListener('pointerleave',()=>view.glance?.(),{signal})
    panel.addEventListener('pointerup',e=>{
      if(e.pointerId!==origin)return
      origin=-1
      if(!hasMoved)view.pick(e.clientX,e.clientY)?.click()
    },{signal})
    panel.addEventListener('pointercancel',()=>{origin=-1},{signal})
    angle.title=s.angles[1]+' · V'
    angle.addEventListener('click',()=>{
      dx=dy=0;view.rotate(0,0)
      model.lens=model.lens==='front'?'orbit':model.lens==='orbit'?'above':'front'
      angle.title=s.angles[model.lens==='front'?0:model.lens==='orbit'?1:2]+' · V'
      angle.dataset.lens=model.lens
      play('lift');redraw()
    },{signal})
    free=()=>{ro.disconnect();stage.project();view.dispose()}
  }
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const reduced=()=>motion.matches
  function open(tool:Tool){
    const stage=c.stage()
    if(!stage)return
    if(mode===tool){close();return}
    const back=focus
    close(false);c.pause()
    let frame=c.read()
    if(tool==='apps'){
      if(!frame.seat||frame.seat===5)c.visit(1)
      else if(root.hasAttribute('data-follow'))c.visit(frame.seat)
      frame=c.read()
    }
    focus=back??(document.activeElement?.matches('button')?document.activeElement as HTMLElement:byId(tool))
    play('glass')
    mode=tool;root.dataset.utility=mode
    windowEl.hidden=false
    host.inert=true
    angle.hidden=tool==='thread'
    byId(tool).setAttribute('aria-pressed','true')
    byId('sample-title').textContent=tool==='stats'?a[1]+' · '+(frame.seat===3||frame.seat===4?book.rooms[3]:book.rooms[1]):
      tool==='suit'?a[4]:tool==='thread'?a[2]+' · '+book.rooms[frame.seat]:a[0]
    const controller=new AbortController()
    const {signal}=controller
    if(tool==='apps')gallery(stage,frame,signal)
    else if(tool==='thread')thread(frame)
    else screen(stage,frame,signal)
    const release=free
    free=()=>{controller.abort();release?.();if(tool==='suit')c.resume()}
    byId('dismiss').focus({preventScroll:true})
  }
  function shortcut(code:string){
    if(code==='KeyM'){void toggleAudio();return true}
    if(code==='Escape'&&mode){close();return true}
    if(code==='KeyV'){
      if(mode==='thread')return false
      if(mode)angle.click()
      else{play('lift');c.span()}
      return true
    }
    const i=['KeyG','KeyD','KeyT','KeyL'].indexOf(code)
    if(i===-1)return false
    open(tools[i]);return true
  }
  function init(){
    sound.setAttribute('aria-pressed','false')
    sound.addEventListener('click',()=>void toggleAudio())
    byId('dismiss').addEventListener('click',()=>close())
    byId('span').addEventListener('click',()=>shortcut('KeyV'))
    for(const b of pads)b.addEventListener('click',()=>open(tools[Number(b.dataset.consolePad)-3]))
    for(const t of tools)byId(t).addEventListener('click',()=>open(t))
    document.addEventListener('visibilitychange',()=>{if(document.hidden)bank?.quiet()})
    window.addEventListener('pagehide',e=>{
      bank?.quiet()
      if(!e.persisted){close(false);void audio?.close()}
    })
  }
  return {init,paint,open,close,shortcut,play}
}
