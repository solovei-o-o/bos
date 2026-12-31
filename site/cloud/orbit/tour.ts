// Public, non-persistent storyboard. This entry imports the production renderer,
// never the office controller, a user identity, a connector or a transport.
import {mount,type Stage} from '../../../app/components/team/space/stage'
import {orbit} from '../../../app/components/team/space/orbit/world'
import {colours,type Shape} from '../../../app/components/team/space/layout'
import type {Mission} from '../../../app/components/team/space/flight'
import {story} from './story.mjs'
import {costume,rehearsal,normalized,sampleBars} from './rehearsal'
import {practice} from './practice.mjs'
const task=practice[document.documentElement.lang as keyof typeof practice]

const s=story[document.documentElement.lang as keyof typeof story]
const el=(id:string)=>document.getElementById(id)!
const main=document.querySelector<HTMLElement>('main')!
const host=main.querySelector<HTMLElement>('.view')!
const buttons=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-seat]'))
const steps=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cue]'))
const shapes:Shape[]=['nucleus','tasks','team','traffic','sales','ledger','notes']
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const skies=['cosmos','aurora','dawn'] as const
const names:Mission['artifact'][]=['reply','task','message','chart','lead',undefined,'book']
const cues:[number,number,Mission['interaction'],string][]=[
  [0,3300,'thread','thinking'],[1,4100,'inspect','checking'],[3,4400,'report','acting'],
  [4,4000,'inspect','checking'],[6,4100,'inspect','checking'],[2,4700,'compose','acting'],
  [0,3900,'thread','waiting'],[2,4500,'confirmed','finished'],[0,4600,'thread','finished']
]
const actors=[Symbol(),Symbol()]
let stage:Stage|undefined,sky=0,current=0,playing=!reduced.matches,following=false,selected=0
let manual=false,start=0,elapsed=0,timer=0,ended=false,failed=false
let scene:Mission={focus:false,signals:[]}

let panorama=false,earned=false
const seat=()=>manual?selected:cues[current][0]
const tools=rehearsal({
  pause,read:()=>({seat:seat(),current,completed:earned,areas:cues.map(k=>k[0])}),
  span:()=>{
    const k=seat()||1
    inspect(k,!scene.wideRoom)
  },seek:i=>seek(i),visit:i=>inspect(i),stage:()=>stage,resume:()=>{
    scene={...scene,...costume(earned)}
    stage?.mission(following?{...scene,camera:undefined,detail:undefined}:scene)
  }
})
function paint(){
  if(!stage)return
  if(following)stage.chase(false)
  const visit=seat()
  const wide=innerWidth>=400&&!!visit&&(manual?panorama:current===1||current===3||current===5)
  tools.paint(wide,!manual&&current===6)
  const phase=manual?'ready':cues[current][3]
  const prompt=!manual&&cues[current][2]==='thread'
  const transfer=current===7&&!manual
  const team=current>=5||manual?2:current>1?3:2
  // The working world uses the same real-time interpolation for satellites.
  stage.crew(actors.map((live,lane)=>({
    slot:lane===0?team:2,color:colours[lane+1],active:true,highlight:transfer&&lane===1,
    route:{from:lane===0?team:2,lane,live},send:[]
  })))
  scene={
    ...costume(earned),signals:[0,earned?0:1,Number(transfer),0,0,0,0],
    wideRoom:wide,columns:visit===5?undefined:normalized(sampleBars(visit,current,earned)),
    beacons:[0,0,transfer?8:0,!manual&&current===2?3:0,0,0,0],
    focus:!manual&&current!==0&&current!==8,
    taskCount:earned?0:1,
    thread:prompt?phase as Mission['thread']:undefined,
    detail:manual||visit!==0?visit:undefined,
    camera:manual||visit!==0?'desk':undefined,
    interaction:manual?visit===5?undefined:'inspect':cues[current][2],
    artifact:prompt?undefined:names[visit],
    sky:skies[sky],pieces:visit===1?{seat:1,slot:0,list:['task']}:undefined
  }
  main.dataset.pulse=phase
  main.dataset.step=manual?'map':String(current+1)
  host.toggleAttribute('data-inside',manual||visit!==0)
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===visit)))
  stage.select(visit);stage.mission(scene)
  // Place the focus on the active object unless the visitor has taken the camera.
  if(!manual&&current===6)stage.chase(true)
  const [title,caption]=s.chapters[current]
  el('moment').textContent=manual?s.rooms[visit]:title
  el('ordinal').textContent=manual?s.idle:'0'+(current+1)+' / 09'
  const badge=earned?task.earned:aLevel()
  el('rank').textContent=badge
  el('rank').setAttribute('aria-label',badge+' · '+task.actions[4])
  el('rank').toggleAttribute('data-earned',earned)
  el('caption').textContent=manual?visit===5?s.unavailable:s.info:caption
  steps.forEach((b,i)=>b.setAttribute('aria-current',String(!manual&&i===current)))
  stage.fit()
}
function aLevel(){return task.actions[10]+' 1 · 0 / 10 XP'}
function transport(){
  const button=el('toggle')
  const label=s.controls[ended?0:playing?4:5]
  button.title=label
  button.setAttribute('aria-label',label)
  main.dataset.mode=ended?'ended':playing?'playing':'paused'
  el('next').toggleAttribute('disabled',current===cues.length-1&&!manual)
  el('back').toggleAttribute('disabled',current===0&&!manual)
}
function stop(){
  window.clearTimeout(timer)
  if(start>0)elapsed+=Math.max(0,performance.now()-start)
  start=0
}
function schedule(){
  stop()
  transport()
  if(!playing||document.hidden||failed)return
  start=performance.now()
  timer=window.setTimeout(()=>{
    if(current===cues.length-1){
      stop();playing=false;ended=true;transport()
    }else seek(current+1,true)
  },Math.max(0,cues[current][1]-elapsed))
}
function seek(n:number,play=false){
  stop();tools.close(false)
  current=Math.max(0,Math.min(cues.length-1,n))
  playing=play&&current!==6;manual=false;elapsed=0;ended=false
  earned=current===8
  if(current!==0)tools.play(earned?'rank':current===6?'glass':current===7?'stamp':current===5?'send':'lift')
  paint();schedule()
}
function pause(){
  if(!playing)return
  playing=false;schedule()
}
function toggle(){
  tools.close(false)
  if(ended)seek(0,true)
  else if(manual)seek(current,true)
  else if(current===6)seek(7,true)
  else{playing=!playing;schedule()}
}
function overview(){
  if(!stage)return
  tools.close(false)
  pause();stage.chase(false);manual=true;selected=0;panorama=false
  paint();stage.mission({...scene,camera:undefined,detail:undefined})
  stage.control('home');transport()
}
function inspect(i:number,wide=true){
  tools.close(false)
  pause();manual=true;selected=i;ended=false;panorama=wide
  tools.play('dock')
  stage?.chase(false)
  paint();transport()
}
function closeup(){
  tools.close(false)
  pause()
  if(!stage)return
  const active=!following
  if(active)stage.mission({...scene,camera:undefined,detail:undefined})
  stage.chase(active)
  if(!active)stage.mission(scene)
}
function camera(active:boolean){
  following=active
  main.toggleAttribute('data-follow',active)
  el('focus').setAttribute('aria-pressed',String(active))
}
function weather(){
  sky=(sky+1)%skies.length
  scene={...scene,sky:skies[sky]}
  stage?.mission(following?{...scene,camera:undefined,detail:undefined}:scene)
  el('sky').title=s.controls[2]+' · '+s.sky[sky]
  el('sky').setAttribute('aria-label',el('sky').title)
  el('sky').dataset.color=skies[sky]
}
function unavailable(){
  failed=true;stop();main.dataset.status='fallback'
}
function init(){
  tools.init()
  el('rank').addEventListener('click',()=>tools.open('suit'))
  el('approve').addEventListener('click',()=>seek(7,!reduced.matches))
  el('revise').addEventListener('click',()=>seek(4,!reduced.matches))
  let wasWide=innerWidth>=400
  window.addEventListener('resize',()=>{
    if((innerWidth>=400)===wasWide)return
    wasWide=innerWidth>=400
    if(!following)paint()
  })
  const settings=['sky','focus','reset','toggle','back','next']
  const actions=[weather,closeup,overview,toggle,()=>seek(current-1),()=>seek(current+1)]
  settings.forEach((id,i)=>el(id).addEventListener('click',actions[i]))
  buttons.forEach((b,i)=>{
    b.style.setProperty('--tone',colours[i])
    b.addEventListener('click',()=>inspect(i))
    b.addEventListener('contextmenu',e=>{e.preventDefault();inspect(i)})
  })
  steps.forEach((b,i)=>b.addEventListener('click',()=>seek(i)))
  camera(false)
  host.addEventListener('wheel',pause,{passive:true})
  host.addEventListener('pointerdown',pause)
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||e.repeat||e.isComposing)return
    if(tools.shortcut(e.code))e.preventDefault()
    else if(e.code==='KeyF')closeup()
    else if(e.key==='Home'||e.key==='Escape')overview()
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight')seek(current+(e.key==='ArrowLeft'?-1:1))
    else if(e.code==='Space'&&!(e.target instanceof Element&&e.target.closest('button,a')))toggle()
    else return
    e.preventDefault()
  })
  document.addEventListener('visibilitychange',schedule)
  reduced.addEventListener('change',()=>{if(reduced.matches)pause()})
  window.addEventListener('pagehide',e=>{
    stop()
    if(!e.persisted){stage?.release(true);stage=undefined}
  })
  window.addEventListener('pageshow',e=>{if(e.persisted)schedule()})
  stage=mount({
    host,scene:'campus',edition:orbit,shapes,focus:0,move:true,
    onChase:camera,pick:i=>inspect(i),talk:()=>tools.open('suit'),partner:()=>inspect(2),
    piece:()=>tools.open('stats'),menu:i=>inspect(i),broken:unavailable,
    ready:()=>{main.dataset.status='ready'}
  })
  if(!failed)seek(0,playing)
}
try{init()}catch{unavailable()}
