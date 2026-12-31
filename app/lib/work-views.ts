import {dayOffset,kyivDay} from './team.ts'
import type {Score} from './workday.ts'

export const layouts=['list','table','board','calendar','gantt','workload','dashboard'] as const
export const priorities=['critical','high','normal','low'] as const
export const fieldTypes=['text','number','money','date','choice','check','url'] as const
export const builtins=['title','status','priority','owner','due','start','estimate','percent','points','tier','tags','node','sprint','goal','parent','blockers','tracked','created','updated'] as const
export const groups=['none','status','priority','owner','node','sprint','goal','tier','dueGroup','parent','tags'] as const
export const chartKinds=['score','bar','donut','line','progress','list'] as const
export const metrics=['count','done','late','blocked','estimate','tracked','points','progress'] as const
export const operators=['is','not','contains','missing','filled','gt','lt','gte','lte','next7','overdue','today','mine'] as const
export const sizes=['compact','regular','roomy'] as const
export const ranges=['week','month','quarter','year','custom'] as const
export const palettes=['iris','ocean','orchid','amber','mint','coral'] as const
export type Layout=typeof layouts[number]
export type Priority=typeof priorities[number]
export type Kind=typeof fieldTypes[number]
export type Field={id:string;name:string;kind:Kind;unit:string;choices:string[];revision:number;archived:boolean}
export type Value=string|number|boolean
export type Card={priority:Priority;minutes:number;tags:string[];parent:string|null;blockers:string[];fields:Record<string,Value>}
export type CardPatch=Partial<Omit<Card,'fields'>>&{fields?:Record<string,Value|null>}
export type Task=Score&Card&{computed?:Record<string,number>;kind:'task';body:string;progress:string;goalStage:string|null;id:string;nodeId:string;title:string;status:string;revision:number;startDate:string;endDate:string;
  assigneeId:string;assignee:string;sprintId:string|null;sprint:string;goalId:string|null;goalTitle:string|null;
  launchFollowup:number;created:string;updated:string;steps:number;doneSteps:number;tracked:number;waiting:boolean;restricted:boolean;
  related:{id:string;title:string;status:string;day:string}[]}
export type Filter={key:string;op:typeof operators[number];value:string}
export type Sort={key:string;desc:boolean}
export type Chart={id:string;kind:typeof chartKinds[number];label:string;metric:string;group:string;size:1|2|3;
  color:typeof palettes[number];rules:Filter[];calc:'sum'|'mean'|'max'|'min';goal:number}
export type Settings={formulas?:import('./work-formula.ts').Formula[];layout:Layout;group:string;lane:string;sort:Sort[];rules:Filter[];logic:'all'|'any';columns:string[];
  widths:Record<string,number>;density:typeof sizes[number];hideDone:boolean;showEmpty:boolean;wrap:boolean;
  range:typeof ranges[number];from:string;to:string;capacity:number;weekStart:0|1;zoom:'day'|'week'|'month';
  cards:Chart[];colors:Record<string,string>;folded:string[];rollup:'sum'|'mean'|'min'|'max'|'none';wip:number}
export type SavedView={id:string;name:string;visibility:string;options:Settings;revision:number;mine:boolean;archived:boolean}
export type Library={views:SavedView[];fields:Field[];selection:{view:string|null;pinned:string[];revision:number};
  full:boolean;department:string;manager:boolean;me:string}
export type Collection={items:Task[];next:string|null;total:number}
export const blankCard=():Card=>({priority:'normal',minutes:0,tags:[],parent:null,blockers:[],fields:{}})
export function newChart(kind:Chart['kind'],metric:string,group='status',size:Chart['size']=1,color:Chart['color']='iris',id=crypto.randomUUID() as string):Chart{
  return {id,kind,metric,group,size,color,label:'',rules:[],calc:'sum',goal:0}
}
export const defaultSettings=(layout:Layout='list'):Settings=>({
  layout,group:layout==='board'?'status':'none',lane:'none',sort:[{key:'due',desc:false},{key:'priority',desc:false}],
  columns:['title','status','owner','due','priority','estimate','percent'],widths:{},density:'regular',wrap:false,
  rules:[],logic:'all',hideDone:false,showEmpty:true,range:'month',from:'',to:'',capacity:8,weekStart:1,zoom:'day',
  colors:{},folded:[],rollup:'sum',wip:0,cards:[
    newChart('score','count','status',1,'iris','total'),newChart('progress','progress','status',1,'mint','progress'),
    newChart('score','late','status',1,'coral','overdue'),newChart('donut','count','status',1,'ocean','statuses'),
    newChart('bar','estimate','owner',2,'iris','estimates'),newChart('line','count','due',2,'orchid','due'),
    newChart('list','blocked','owner',1,'amber','waiting')
  ]
})
export const custom=(id:string)=>'f:'+id
export const customId=(key:string)=>key.startsWith('f:')?key.slice(2):''
export const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)
export const realDay=(value:string)=>{
  if(!/^(?:19|20|21)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value))return false
  const time=Date.parse(value+'T00:00:00Z')
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value
}
export function startOfWeek(day:string,weekStart=1){
  return dayOffset(day,-((new Date(day+'T12:00Z').getUTCDay()-weekStart+7)%7))
}
export function shiftMonths(d:string,months:number){
  const from=new Date(d+'T00:00:00Z')
  from.setUTCDate(1)
  from.setUTCMonth(from.getUTCMonth()+months)
  return from.toISOString().slice(0,10)
}
export function dates(anchor:string,config:Pick<Settings,'range'|'weekStart'|'from'|'to'>){
  const {range,from,to}=config
  if(range==='custom'&&realDay(from)&&realDay(to)&&days(from,to)>=0&&days(from,to)<=366)return {from,to}
  if(range==='week'){const f=startOfWeek(anchor,config.weekStart);return {from:f,to:dayOffset(f,6)}}
  const span=range==='quarter'?3:range==='year'?12:1
  const start=shiftMonths(anchor,-((Number(anchor.slice(5,7))-1)%span))
  return {from:start,to:dayOffset(shiftMonths(start,span),-1)}
}
export function adjacent(d:string,range:Settings['range'],direction:number){
  if(range==='week')return dayOffset(d,direction*7)
  return shiftMonths(d,direction*(range==='year'?12:range==='quarter'?3:1))
}
export function complete(row:Task){
  return row.status==='done'?100:row.steps?Math.round(row.doneSteps*100/row.steps):0
}
export function value(row:Task,key:string,today=kyivDay()):Value{
  if(key.startsWith('f:calc-'))return row.computed?.[customId(key)]??''
  if(key.startsWith('f:'))return row.fields[customId(key)]??''
  switch(key){
    case 'owner':return row.assigneeId
    case 'start':return row.startDate
    case 'due':return row.endDate
    case 'dueGroup':return row.status==='done'?'done':row.endDate<today?'late':row.endDate===today?'today':row.endDate<=dayOffset(today,7)?'soon':'later'
    case 'sprint':return row.sprintId??''
    case 'goal':return row.goalId??''
    case 'parent':return row.parent??''
    case 'blockers':return row.blockers.length
    case 'estimate':return row.minutes/60
    case 'tracked':return row.tracked/60
    case 'percent':return complete(row)
    case 'node':return row.nodeId
    case 'tags':return row.tags.join(', ')
    case 'created':case 'updated':return row[key].slice(0,10)
    case 'points':case 'title':case 'priority':case 'tier':case 'status':return row[key]
    default:return ''
  }
}
export function matches(row:Task,{key,op,value:target}:Filter,today:string,self:string){
  const current=value(row,key,today)
  const text=String(current).toLocaleLowerCase(),needle=target.trim().toLocaleLowerCase()
  if(op==='missing')return current===''
  if(op==='filled')return current!==''
  if(op==='mine')return row.assigneeId===self
  if(op==='overdue')return row.status!=='done'&&row.endDate<today
  if(op==='today')return current===today
  if(op==='next7')return text>=today&&text<=dayOffset(today,6)
  if(op==='contains')return text.includes(needle)
  const equal=key==='tags'?row.tags.some(t=>t.toLocaleLowerCase()===needle):text===needle
  if(op==='is'||op==='not')return op==='is'?equal:!equal
  if(current===''||needle==='')return false
  const date=realDay(text)&&realDay(needle),x=date?Date.parse(text):Number(current),y=date?Date.parse(needle):Number(needle)
  if(!Number.isFinite(x)||!Number.isFinite(y))return false
  return op==='gt'?x>y:op==='lt'?x<y:op==='lte'?x<=y:x>=y
}
export function filterRows(tasks:Task[],cfg:Pick<Settings,'rules'|'logic'|'hideDone'>,self:string,search='',today=kyivDay()){
  const query=search.trim().toLocaleLowerCase()
  return tasks.filter(row=>{
    if(cfg.hideDone&&row.status==='done')return false
    if(query&&![row.title,row.assignee,row.sprint,row.goalTitle,...row.tags,...Object.values(row.fields)].some(s=>String(s??'').toLocaleLowerCase().includes(query)))return false
    if(!cfg.rules.length)return true
    const test=(rule:Filter)=>matches(row,rule,today,self)
    return cfg.logic==='any'?cfg.rules.some(test):cfg.rules.every(test)
  })
}
export const ranks:Record<string,readonly string[]>={status:['planned','active','blocked','done'],priority:priorities,tier:['complex','standard','routine'],dueGroup:['late','today','soon','later','done']}
export function compare(x:Value,y:Value,key:string,collator:Intl.Collator){
  if(x===y)return 0
  if(x==='')return 1
  if(y==='')return -1
  const order=Object.hasOwn(ranks,key)?ranks[key]:null
  if(order)return order.indexOf(String(x))-order.indexOf(String(y))
  return typeof x==='number'&&typeof y==='number'?x-y:collator.compare(String(x),String(y))
}
export function sorted(tasks:Task[],rules:Sort[],locale:string,label?:(key:string,v:string)=>string,today=kyivDay()){
  const collator=new Intl.Collator(locale,{numeric:true,sensitivity:'base'})
  return tasks.slice().sort((a,b)=>{
    for(const {key,desc} of rules){
      const field=(row:Task)=>{
        const v=value(row,key,today)
        return typeof v==='string'&&v&&label&&['parent','sprint','goal','owner','node'].includes(key)?label(key,v):v
      }
      const x=field(a),y=field(b)
      const diff=compare(x,y,key,collator)
      if(diff)return x!==''&&y!==''&&desc?-diff:diff
    }
    return a.id.localeCompare(b.id)
  })
}
export function groupRows(tasks:Task[],key:string,empty:string[]=[],today=kyivDay()){
  const map=new Map<string,Task[]>(empty.map(k=>[k,[]]))
  for(const task of tasks){
    const group=key==='tags'&&task.tags.length?task.tags:[String(value(task,key,today))]
    for(const v of group){
      if(!map.has(v))map.set(v,[])
      map.get(v)!.push(task)
    }
  }
  return Array.from(map,([id,items])=>({id,items}))
}
export function metricRows(rows:Task[],metric:string,today=kyivDay()){
  if(metric==='late')return rows.filter(x=>x.status!=='done'&&x.endDate<today)
  if(metric==='blocked')return rows.filter(x=>x.status==='blocked'||x.waiting)
  if(metric==='done'||metric==='points')return rows.filter(x=>x.status==='done')
  if(metric.startsWith('f:'))return rows.filter(x=>typeof value(x,metric,today)==='number')
  return rows
}
export function aggregate(rows:Task[],metric:string,calc:Chart['calc']='sum',today=kyivDay()){
  if(!rows.length)return 0
  if(metric==='progress')return 100*rows.filter(t=>t.status==='done').length/rows.length
  if(['count','late','blocked','done'].includes(metric))return rows.length
  const nums=rows.map(r=>value(r,metric,today)).filter((v):v is number=>typeof v==='number')
  if(!nums.length)return 0
  if(calc==='min'||calc==='max')return nums.reduce((a,b)=>calc==='min'?Math.min(a,b):Math.max(a,b))
  return nums.reduce((a,v)=>a+v,0)/(calc==='mean'?nums.length:1)
}
export function workingDays(start:string,end:string){
  const list=[]
  for(let day=start;day<=end;day=dayOffset(day,1)){
    if(![0,6].includes(new Date(day+'T12:00Z').getUTCDay()))list.push(day)
  }
  return list
}
export function estimateIn(task:Task,from:string,to:string){
  if(task.endDate<from||task.startDate>to||!task.minutes)return 0
  const work=workingDays(task.startDate,task.endDate)
  if(!work.length)return task.startDate>=from&&task.startDate<=to?task.minutes/60:0
  return task.minutes*work.filter(d=>d>=from&&d<=to).length/(60*work.length)
}
