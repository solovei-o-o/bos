import type {Language,words} from '../../../lib/journey'
import type {Blueprint,Cycle,Duty,Verb,Trial,TestInput} from '../../../lib/enterprise/graph'
import type {Organization,OrganizationReport,Seat} from '../../../lib/enterprise/organization'
import {api} from '../../api'
export {currencies,parseMoney,decimal,printer,digits} from '../ledger/model'
export type T=ReturnType<typeof words>
export type Diagram=Blueprint|Organization
export type Kind=Diagram['cycle']
export type Drawing={id:string;title:string;kind:Kind;version:number;rev:number;mine:boolean;live:number|null;
  submitted:number|null;updated:string;count:number;liveTitle:string|null;canStart:boolean}
export type Sim=Trial|OrganizationReport&{state:'completed'|'conflict'}
export type Sample={at:string;id:number;current:boolean;input:TestInput|Record<string,never>;result:Sim}
export type Design={id:string;version:number;revision:number;live:number|null;submitted:number|null;mine:boolean;
  body:Diagram;versions:{version:number;at:string}[];notes:{version:number;kind:string;member:string;text:string;at:string}[];tests:Sample[]}
export const kinds=['legal','unit','cost','profit','project','party','service','employee'] as const
export type RecordKind=typeof kinds[number]
export const tree:Record<RecordKind,RecordKind[]>={legal:[],unit:['legal'],cost:['unit'],profit:['unit'],employee:['unit'],
  project:['cost','profit'],party:[],service:[]}
export type Card={id:string;kind:RecordKind;name:string;code:string;parent:string|null;anchor?:string|null;state:string;
  revision:number;updated:string;disconnected?:boolean}
export type Records={cards:Card[];count:number;page:number;limit:number}
export type Home={
  limits?:{registry:number;processes:number;studio:number;ledger:number};
  owner:boolean;member:string;duties:Duty[];assignedRoles:string[];canMaster:boolean;canDesign:boolean;canHire:boolean;
  finance:boolean;canReview:boolean;canPost:boolean;canReport:boolean;hasFinance:boolean;hasFunnels:boolean;
  studioInstalled:boolean;storage:'local'|'postgres';organization:string;roles:{id:string;title:string}[];seats:Seat[];
  coverage:{kind:RecordKind;n:number}[];records:Records;designs:Drawing[];revision:number;
  cluster?:{revision:number;cache:boolean;pending:number;completed:number}
}
export const filters=['due','active','paused','completed','ended','all'] as const
export type Filter=typeof filters[number]
export type Case={id:string;code:string;cycle:Cycle;subject:string;design:string;version:number;revision:number;state:string;
  owner:string;updated:string;created:string;canControl:boolean;canAct:boolean;block:string|null;
  next:{id:string;title:string;op:Verb;role:string;duty:Duty}|null}
export type Pipeline={totals:Record<Filter,number>;results:Case[];page:number}
export type Input={amount:number;currency:string;center?:string;party?:string;project?:string|null;service?:string;employee?:string;
  due?:string;cost?:number;month?:string;day?:string;lines?:Posting[];position?:string;volume?:number;growth?:number}
export type References={accounts:{id:string;currency:string;name:string}[];leads:{id:string;project:string;at:string}[];
  funnels:{id:string;name:string;live:number}[]}
export type Effect={event?:string;id?:string;received?:number;before?:number;after?:number;expected?:number;state?:string;
  cash?:number;profit?:number;revenue?:number;cost?:number;variance?:number;observations?:number;revision?:number}
export type Detail=Case&{spec:Blueprint;inputs:Input;results:Partial<Record<Verb,Effect>>;period:Period|null;
  steps:{revision:number;step:string;op:Verb|'run';decision:string;member:string;note:string;evidence:string;result:Effect;at:string}[]}
export type Period={month:string;status:string;revision:number;holds:{reason:string;n:number}[];blockedBy:string|null;canEndorse:boolean}
export type Posting={code:string;debit:number;credit:number}
export type Entry={day:string;id:string;ref:string;kind:string;member:string;code:string;delta:number;line:number;
  entity:string|null;center:string|null;project:string|null;run:string|null}
export type Journal={id:string;run:string|null;day:string;currency:string;ref:string;member:string;note:string;lines:Posting[];
  dimensions:{center:string;project:string|null};state:string;reverses:string|null;event:string|null;reviewer:string|null;
  reason:string;canWithdraw:boolean;canReview:boolean;mine:number}
export type Balances=Posting&{number:string;opening:number;closing:number;group:string}
export type Statement={from:string;to:string;currency:string;rows:Balances[];totals:Omit<Balances,'code'|'number'|'group'>;
  revenue:number;cost:number;profit:number;count:number;lines:Entry[];page:number;balanced:boolean}
export type Plan={id:string;center:string;revision:number;revenue:number;cost:number;actual:{revenue:number;cost:number};variance:number}
export type Ledger={period:Period;statement:Statement|null;journals:Journal[];plans:Plan[]}
export type Trend={base:number;observations:number;points:{month:string;revenue:number;cost:number;observed:boolean}[];revenue:number;cost:number}
export type Mutation={action:string;[key:string]:unknown}
export type Result={ok:true;id:string;seq?:number;revision?:number;state?:string;replayed?:true}
export type Page='activity'|'records'|'ledger'|'forecast'|'history'
export type Target={page:Page;run?:string;launch?:string;record?:RecordKind;filter?:Filter;center?:string;month?:string;
  currency?:string;account?:string;audit?:string;growth?:number;revenue?:number;cost?:number}
export const endpoint='/api/bos/enterprise'
export const route=(view:string,args:Record<string,string|number|null|undefined>={})=>{
  const query=new URLSearchParams({view})
  for(const [k,v] of Object.entries(args))if(v!=null&&v!=='')query.set(k,String(v))
  return endpoint+'?'+query
}
export const read=<D,>(url:string,signal?:AbortSignal)=>api<D>(url,{cache:'no-store',signal})
export const today=()=>new Date().toISOString().slice(0,10)
export const month=()=>today().slice(0,7)
export const titleFor=(a:Card)=>a.code+' · '+a.name
export const active=(h:Home,kind:RecordKind[])=>h.records.cards.filter(c=>kind.includes(c.kind)&&c.state==='active'&&!c.disconnected)
export const labelFor=(h:Home,id?:string|null)=>id?h.records.cards.find(c=>c.id===id)?.name??id.slice(0,8):'—'
export const numeric=(n:number,locale:Language)=>n.toLocaleString(locale)
export const clean=(text:string)=>text.replace(/\s+/gu,' ').trim()
export const codeSeed=()=>crypto.randomUUID().slice(0,8).toUpperCase()
export const newRef=(name:string)=>name.toUpperCase()+'-'+today().replaceAll('-','')+'-'+codeSeed()
