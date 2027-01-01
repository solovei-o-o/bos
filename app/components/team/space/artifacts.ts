import type {Art,Parts} from './kit'
import type {Group} from 'three'

// One tool at a time, in the pilot's hands. Only the kind reaches Three.js.
export type Artifact='task'|'message'|'cost'|'chart'|'lead'|'book'|'queue'|'reply'|'calendar'
export type Interaction='inspect'|'fetch'|'report'|'compose'|'review'|'submit'|'confirmed'|'arrived'|'queued'|'error'|'thread'|'verified'
const white='#e5efff',dark='#151c42',mint='#5cffd4',gold='#ffd082'
function page(p:Parts){
  p.soft([0,0,0],[.8,.66,.085],white)
  for(const y of [.14,0,-.14])p.box([.02,y,.054],[.49,.045,.02],dark)
}
function tick(p:Parts){
  p.rod([-.21,0,.1],[-.06,-.13,.1],.045,mint,'lamp')
  p.rod([-.06,-.13,.1],[.22,.15,.1],.045,mint,'lamp')
}
export const icons:Record<Artifact,(p:Parts)=>void>={
  task:p=>{
    p.soft([0,0,0],[.67,.76,.1],dark);p.soft([0,.36,.065],[.32,.11,.08],gold)
    for(const y of [-.16,0,.16]){
      p.dot([-.2,y,.066],.038,gold,'lamp')
      p.box([.07,y,.059],[.3,.04,.021],white,'lamp')
    }
  },
  reply:p=>{p.soft([0,0,0],[.88,.53,.105],dark);p.box([-.24,-.26,0],[.16,.16,.07],dark,'matte',[0,0,.7])
    for(const x of [-.18,0,.18])p.dot([x,0,.079],.05,mint,'lamp')},
  message:p=>{
    p.soft([0,0,0],[.88,.53,.07],gold,'lamp')
    for(const x of [-.38,.38])p.rod([x,.2,.05],[0,-.06,.05],.031,dark)
  },
  book:p=>{page(p);p.box([-.32,0,.05],[.064,.65,.06],'#9572ff')},
  calendar:p=>{
    p.soft([0,0,0],[.8,.66,.085],white)
    p.soft([0,.239,.045],[.8,.17,.069],'#fe899b')
    for(let i=0;i<6;i++)p.box([-.237+.237*(i%3),.032-.194*Math.floor(i/3),.055],[.107,.084,.028],i===2?'#ee717f':dark)
  },
  cost:p=>{
    p.disk([0,0,0],.348,.11,gold,'metal',[Math.PI/2,0,0])
    for(const side of [-1,1]){
      p.ring([0,0,.06*side],.262,.025,white,'lamp',[0,0,0])
      p.box([0,0,.07*side],[.20,.2,.03],dark,'matte',[0,0,.785])
    }
  },
  chart:p=>{
    p.soft([0,0,0],[.84,.62,.08],dark)
    for(let i=0;i<3;i++)p.box([-.23+.23*i,-.135+.07*i,.054],[.13,.16+.14*i,.035],mint,'lamp')
  },
  lead:p=>{
    p.soft([0,0,0],[.89,.57,.084],white)
    p.dot([-.19,.092,.057],.09,dark)
    p.soft([-.19,-.108,.06],[.24,.14,.026],dark)
    for(const y of [-.06,.06])p.box([.145,y,.05],[.27,.044,.02],dark)
  },
  queue:p=>{
    for(let j=2;j>=0;j--)p.soft([j*.08,j*.11,-j*.07],[.76,.44,.06],j===0?dark:j===1?'#8f88ff':white)
    for(const x of [-.19,0,.19])p.dot([x,0,.05],.046,gold,'lamp')
  }
}
export function equipment(art:Art,body:Group){
  const models=Object.entries(icons).map(([key,draw])=>[key,art.group(draw,body,true)] as const)
  const receipt=art.group(p=>{p.soft([0,0,0],[.74,.61,.09],dark);tick(p)},body,true)
  return (key:Artifact|undefined,verified:boolean)=>{
    for(const [name,obj] of models)obj.visible=name===key&&!verified
    receipt.visible=verified
  }
}
