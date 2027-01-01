// The same pure function explains a policy in the editor and evaluates it on
// the server. It can only narrow an authenticated seat, never assign that seat.
export const layouts=['auto','classic','space','focus'] as const
export const signIns=['password','passkey','openai','google','apple','chatgpt'] as const
export const features=['tasks','people','leads','processes','registry','studio','ledger','agents'] as const
export const fields=['contacts','amounts','details','remoteAI'] as const
export const scopes=['mine','role'] as const
export const modes=['native','selected','blocked'] as const
export const targets=['all','role','group','member','device'] as const
export const positions=['admin','buying_head','tech','manager','sales_head','worker','affiliate_manager','affiliate','finance','supervisor',
  'shift_lead','desk_supervisor','founder_assistant','devops','project_manager'] as const
export type Layout=typeof layouts[number]
export type SignIn=typeof signIns[number]
export type Feature=typeof features[number]
export type Field=typeof fields[number]
export type Level=0|1|2
export type Target=typeof targets[number]
export type Rule={
  mode:typeof modes[number];front:Layout;methods:SignIn[];verified:boolean
  scope:typeof scopes[number];fields:Field[];rights:Record<Feature,Level>
}
export type Assignment={target:Target;id:string;rule:Rule}
export type AccessGroup={id:string;name:string;members:string[]}
export type User={id:string;role:string;name:string;unit:string;roles:{id:string;name:string}[]}
export type Device={id:string;member:string;name:string;code:string;status:'pending'|'approved'|'revoked';created:string;last:string}
export type Directory={users:User[];groups:AccessGroup[];rules:Assignment[];devices:Device[];active:Feature[]}
export type Restriction='disabled'|'method'|'device'|'conflict'|'revoked'|''
export type Effective=Rule&{requiresProof:boolean;conflict:boolean;blocked:Restriction;managed:boolean;via:{target:Target;id:string}[]}
export type BrowserSession={
  id:string;user:string;role:string;owner:boolean;device?:Device;method:SignIn;handle:string;expires:number
  policy:Effective;stamp:string;pending:number;deviceCode?:string
}
export const writable=(f:Feature)=>!['people','leads'].includes(f)
export const rights=(level:Level)=>Object.fromEntries(features.map(f=>[f,!writable(f)&&level===2?1:level])) as Rule['rights']
export const native=():Rule=>({mode:'native',front:'auto',methods:[...signIns],verified:false,fields:[...fields],scope:'role',rights:rights(2)})
export const selected=():Rule=>({...native(),mode:'selected',rights:{...rights(0),tasks:1,agents:1},scope:'mine',fields:[]})
export function sameTarget(a:Pick<Assignment,'target'|'id'>,b:Pick<Assignment,'target'|'id'>){
  return a.target===b.target&&a.id===b.id
}
function match(a:Assignment,user:User,groups:AccessGroup[],device:string){
  if(a.target==='device')return !!device&&a.id===device
  if(user.id==='@owner')return false
  if(a.target==='all')return true
  if(a.target==='role')return user.role===a.id
  if(a.target==='member')return user.id===a.id
  return groups.some(g=>g.id===a.id&&g.members.includes(user.id))
}
export function applies(data:Directory,user:User,device=''){
  return data.rules.filter(r=>match(r,user,data.groups,device))
    .sort((a,b)=>targets.indexOf(a.target)-targets.indexOf(b.target)||a.id.localeCompare(b.id))
}
export function restrictions(rule:Rule){
  return rule.mode!=='native'||rule.verified||rule.methods.length!==signIns.length
}
export function calculate(data:Directory,user:User,deviceId='',method?:SignIn):Effective{
  const owner=user.id==='@owner'
  const devices=data.devices.filter(d=>d.member===user.id)
  const device=devices.find(d=>d.id===deviceId)
  const rules=applies(data,user,device?.status==='approved'?device.id:'')
  const e=native()
  let rank=-1,conflict=false
  for(const {target,rule} of rules){
    // Layout preference is not an entitlement. The most specific binding
    // wins, but all applicable access restrictions are intersected.
    if(rule.front!=='auto'){
      const depth=targets.indexOf(target)
      if(rank===depth&&rule.front!==e.front){conflict=true;e.front='focus'}
      else if(rank!==depth){conflict=false;e.front=rule.front}
      rank=depth
    }
    if(owner)continue
    e.verified||=rule.verified
    e.methods=e.methods.filter(m=>rule.methods.includes(m))
    if(rule.mode==='blocked')e.mode='blocked'
    if(rule.mode!=='selected')continue
    if(e.mode!=='blocked')e.mode='selected'
    e.fields=e.fields.filter(f=>rule.fields.includes(f))
    if(rule.scope==='mine')e.scope='mine'
    for(const f of features)e.rights[f]=Math.min(e.rights[f],rule.rights[f]) as Level
  }
  // An unrecognized browser cannot step around a device-specific restriction
  // by clearing its storage. Revoked devices keep the proof requirement.
  const requiresProof=!owner&&(e.verified||data.rules.some(a=>a.target==='device'&&restrictions(a.rule)&&devices.some(d=>d.id===a.id)))
  const blocked:Restriction=owner?'':e.mode==='blocked'?'disabled':!e.methods.length?'conflict':
    method&&!e.methods.includes(method)?'method':device?.status==='revoked'?'revoked':
      requiresProof&&device?.status!=='approved'?'device':''
  const observer=['supervisor','shift_lead','desk_supervisor'].includes(user.role)
  const full=owner||['founder_assistant','devops'].includes(user.role)
  const finance=owner||user.role==='finance'
  if(observer)for(const f of features)e.rights[f]=0
  if(!finance)e.rights.ledger=0
  if(!full)e.rights.people=0
  if(!full&&!['admin','manager','sales_head'].includes(user.role))e.rights.leads=0
  if(!e.fields.includes('amounts')||!e.fields.includes('details')||e.scope==='mine')e.rights.ledger=0
  if(!e.fields.includes('details')||e.scope==='mine'){
    e.rights.registry=0
    e.rights.people=0
  }
  if(!e.fields.includes('amounts')||!e.fields.includes('details')){
    e.rights.studio=0
    e.rights.processes=Math.min(1,e.rights.processes) as Level
  }
  for(const f of features)if(!data.active.includes(f)||e.mode==='blocked')e.rights[f]=0
  if(e.mode==='blocked')e.fields=[]
  return {...e,requiresProof,conflict,blocked,managed:e.mode!=='native',via:rules.map(({target,id})=>({target,id}))}
}
