import type {Team,TeamEnv} from '../access.ts'
import {recordEnv} from '../private-records.ts'
import {seal,unpack,authenticate} from '../sealed.ts'
type Field='purpose'|'comment'|'requester'|'reviewer'|'reason'
const scope=(w:string,id:string,field:Field)=>['finance/request',w,id,field]
export const wrap=(env:TeamEnv,w:string,id:string,field:Field,v:string)=>seal(env,scope(w,id,field),v)
export const protect=(t:Team,id:string,field:Field,v:string)=>wrap(recordEnv(t),t.workspace,id,field,v)
export function reveal(t:{actor:object;workspace:string},id:string,field:Field,v:string){
  return v.startsWith('ym1.')?unpack(recordEnv(t),scope(t.workspace,id,field),v):v
}
export function readable<T extends {id:string;purpose:string;requester:string;reviewerName:string|null;comment:string|null}>(t:Team,r:T){
  return {...r,purpose:reveal(t,r.id,'purpose',r.purpose),requester:reveal(t,r.id,'requester',r.requester),
    reviewerName:r.reviewerName?reveal(t,r.id,'reviewer',r.reviewerName):null,
    comment:r.comment?reveal(t,r.id,'comment',r.comment):null}
}
export const sign=(t:Team,label:string,data:unknown)=>authenticate(recordEnv(t),['finance',t.workspace,label],JSON.stringify(data))
export const encrypt=(t:Team,name:string,keys:string[],data:unknown)=>seal(recordEnv(t),['finance',t.workspace,name,...keys],JSON.stringify(data))
export const decrypt=<T>(t:Team,name:string,keys:string[],value:string):T=>JSON.parse(unpack(recordEnv(t),['finance',t.workspace,name,...keys],value)) as T
export const normal=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu,'')
