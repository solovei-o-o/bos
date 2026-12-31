// Public, versioned process contract. This file is used by the browser,
// simulations and the host. A definition contains data, never executable code.
export const cycles=['lead','purchase','books','people','project','forecast','funnel','custom'] as const
export type Cycle=typeof cycles[number]
export const duties=['work','design','master','hire','request','approve','receive','prepare','review','post','release','report'] as const
export type Duty=typeof duties[number]
export const restricted=['prepare','review','post','release','report'] as const
export const incompatible:readonly (readonly [Duty,Duty])[]=[
  ['request','approve'],['approve','receive'],['prepare','review'],['post','review'],['approve','release'],['review','release']
]
export function conflicts(permissions:readonly Duty[]){
  return incompatible.filter(([a,b])=>permissions.includes(a)&&permissions.includes(b))
}
// Built-in verbs have fixed authorization and effects, independent of labels
// or custom roles. A role on a step can narrow its eligible executors only.
export const handles={
  task:'work',evidence:'work',gate:'approve',branch:'work',stage:'work',stop:'work',
  qualify:'work',contract:'approve',invoice:'post',receipt:'post',
  requisition:'request',authorize:'approve',delivery:'receive',bill:'post',order:'prepare',verify:'review',pay:'release',
  journal:'prepare',check:'review',close:'prepare',report:'review',
  candidate:'hire',offer:'approve',employ:'hire',onboard:'hire',exit:'approve',retire:'hire',
  brief:'work',budget:'approve',deliver:'work',profit:'report',
  predict:'prepare',propose:'prepare',adopt:'review'
} as const satisfies Record<string,Duty>
export type Verb=keyof typeof handles
export const required:Record<Cycle,readonly Verb[]>={
  lead:['qualify','contract','invoice','receipt'],
  purchase:['requisition','authorize','delivery','bill','order','verify','pay'],
  books:['journal','check','close','report'],
  people:['candidate','offer','employ','onboard','exit','retire'],
  project:['brief','budget','deliver','profit'],
  forecast:['predict','propose','adopt'],
  funnel:['stage'],custom:[]
}
export const common:readonly Verb[]=['task','evidence','gate','branch','stop']
export const makerFor:Partial<Record<Verb,Verb>>={contract:'qualify',authorize:'requisition',delivery:'authorize',
  verify:'order',pay:'verify',check:'journal',report:'close',offer:'candidate',exit:'onboard',budget:'brief',adopt:'propose'}
export const approvals:readonly Verb[]=['gate','authorize','contract','verify','check','report','offer','exit','budget','adopt']
export const actions:readonly Verb[]=['invoice','receipt','bill','order','verify','pay','journal','check','close','report','employ','retire','adopt']
export type Step={
  id:string;op:Verb;title:string;role:string;note:string
  next:string;otherwise:string;threshold:number
  minutes:number;rate:number;x:number;y:number
}
export type Blueprint={schema:1;cycle:Cycle;title:string;summary:string;start:string;steps:Step[]}
export type TestInput={amount:number;volume:number;currency:string;decline:string;seats?:Record<string,string>}
export type Trace={step:string;op:Verb;duty:Duty;role:string;path:'next'|'otherwise'|'stop'|'conflict';minutes:number;before:number;after:number}
export type Trial={state:'completed'|'declined'|'stopped'|'conflict'|'invalid';trace:Trace[];minutes:number;volume:number;issues:Issue[]}
export type Issue={code:'empty'|'entry'|'missing'|'invalid_route'|'loop'|'disconnected'|'verb'|'sequence'|'no_exit'|'decision'|'role'|'access'|'sod';step?:string}
export const isChoice=(op:Verb)=>op==='branch'||approvals.includes(op)
export const moneyCycles:readonly Cycle[]=['lead','purchase','books','project','forecast']
export const stepId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,39}$/.test(v)&&!['constructor','prototype'].includes(v)
export const blankStep=(id:string,op:Verb,title:string,index=0):Step=>({
  id,op,title,role:'',note:'',next:'',otherwise:'',threshold:100000,
  minutes:op==='stop'||op==='branch'?0:15,rate:op==='stage'?6500:10000,x:56+(index%3)*298,y:60+Math.floor(index/3)*198
})
export function template(cycle:Cycle,title:string,label:(op:Verb,index:number)=>string):Blueprint{
  const ops:Verb[]=cycle==='custom'?['task','gate','evidence']:cycle==='funnel'?['stage','stage','stage','stage']:[...required[cycle]]
  const steps=ops.map((op,i)=>blankStep('s'+(i+1),op,label(op,i),i))
  for(const [i,s] of steps.entries()){
    if(steps[i+1])s.next=steps[i+1].id
    if(Math.floor(i/3)%2)s.x=56+(2-i%3)*298
    if(s.op==='stage')s.rate=[10000,4600,5500,3200][i]
  }
  return {schema:1,cycle,title,summary:'',start:steps[0].id,steps}
}
export const canAdd=(cycle:Cycle,op:Verb)=>common.includes(op)||(cycle==='funnel'&&op==='stage')
// Linear in |steps| * |milestones|. Each join must have a consistent
// history. Enumerating all paths here would grow exponentially.
export function inspect(def:Blueprint,roles?:ReadonlySet<string>):Issue[]{
  const errors:Issue[]=[]
  const fail=(code:Issue['code'],step?:string)=>{
    if(!errors.some(x=>x.code===code&&x.step===step))errors.push({code,step})
  }
  if(!def.steps.length)return [{code:'empty'}]
  const map=new Map(def.steps.map(s=>[s.id,s]))
  if(!map.has(def.start))fail('entry')
  const seen=new Set<string>(),open=new Set<string>()
  const mandatory=required[def.cycle]
  let success=false
  const visit=(id:string,progress:number)=>{
    const step=map.get(id)
    if(!step)return
    if(open.has(id)){fail('loop',id);return}
    const edge=id+'#'+progress
    if(seen.has(edge))return
    seen.add(edge);open.add(id)
    const {role,next,otherwise,op}=step
    if(role&&roles&&!roles.has(role))fail('role',id)
    if(!canAdd(def.cycle,op)&&!mandatory.includes(op))fail('verb',id)
    if(mandatory.includes(op)){
      if(def.cycle==='funnel')progress=1
      else if(mandatory[progress]!==op)fail('sequence',id)
      else progress++
    }
    if(op==='branch'&&(!next||!otherwise||next===otherwise))fail('decision',id)
    if(otherwise&&!isChoice(op)||op==='stop'&&next)fail('invalid_route',id)
    if(op==='gate'&&mandatory.slice(0,progress).some(o=>actions.includes(o)))fail('sequence',id)
    if(op==='stop'&&progress>0&&mandatory.slice(0,progress).some(o=>actions.includes(o)))fail('sequence',id)
    if(op!=='stop'&&!next){
      if(progress!==mandatory.length)fail('sequence',id)
      else success=true
    }
    if(next){
      if(!map.has(next))fail('missing',id)
      else visit(next,progress)
    }
    if(otherwise){
      // A declined approval always terminates. Only non-binding decisions
      // can route to another live step.
      if(!map.has(otherwise))fail('missing',id)
      else if(op!=='branch'&&map.get(otherwise)?.op!=='stop')fail('invalid_route',id)
      else visit(otherwise,progress)
    }
    open.delete(id)
  }
  visit(def.start,0)
  for(const s of def.steps)if(![...seen].some(k=>k.startsWith(s.id+'#')))fail('disconnected',s.id)
  if(!success)fail('no_exit')
  // Each protected operation maps to one journal link, one actor and
  // one case milestone, even on parallel decision paths.
  if(def.cycle!=='funnel')for(const v of mandatory)
    if(def.steps.filter(s=>s.op===v).length!==1)fail('sequence')
  return errors
}
export function outcome(step:Step,amount:number,decline:boolean){
  if(step.op==='stop')return 'stop'
  if(step.op==='branch')return amount>=step.threshold?'next':'otherwise'
  return decline&&approvals.includes(step.op)?'otherwise':'next'
}
export function reduced(volume:number,s:Step){
  return s.op==='stage'?Math.floor((volume*s.rate+5000)/10000):volume
}
export function simulate(def:Blueprint,input:TestInput,roles?:ReadonlySet<string>):Trial{
  const issues=inspect(def,roles)
  const result:Trial={state:issues.length?'invalid':'completed',trace:[],minutes:0,volume:input.volume,issues}
  if(issues.length)return result
  const nodes=new Map(def.steps.map(s=>[s.id,s]))
  const actors=new Map<Verb,string>()
  let previous='',cursor=def.start
  while(cursor){
    const s=nodes.get(cursor)!
    const duty=handles[s.op],seat=input.seats?.[s.id]||s.role||duty
    const maker=makerFor[s.op]
    const conflict=(maker&&actors.get(maker)===seat)||(s.op==='gate'&&seat===previous)
    const path=conflict?'conflict':outcome(s,input.amount,input.decline===cursor)
    const after=reduced(result.volume,s)
    result.trace.push({step:s.id,op:s.op,duty,role:seat,path,minutes:s.minutes,before:result.volume,after})
    result.minutes+=s.minutes
    result.volume=after
    if(conflict){result.state='conflict';result.issues.push({code:'sod',step:s.id});break}
    actors.set(s.op,seat)
    previous=seat
    if(path==='stop'){result.state='stopped';break}
    if(path==='otherwise'&&s.op!=='branch'){result.state='declined';break}
    cursor=path==='otherwise'?s.otherwise:s.next
  }
  return result
}
