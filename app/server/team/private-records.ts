import type {Team,TeamEnv} from './access.ts'
import {seal,unpack} from './sealed.ts'
import {sha} from './session.ts'

// Never add keys to a serializable team / dashboard response. Weak references
// expire with a single request. Only versioned, public index fields stay in SQL.
const bindings=new WeakMap<object,Pick<TeamEnv,'ASTRA_DATA_KEY'>>()
export function bindRecords<T extends {actor:object}>(team:T,env:TeamEnv){
  bindings.set(team.actor,{ASTRA_DATA_KEY:env.ASTRA_DATA_KEY})
  return team
}
export const recordEnv=(t:{actor:object})=>bindings.get(t.actor)??{}
const key=(t:Team)=>[t.workspace,t.key,sha(JSON.stringify([t.workspace,t.key,t.actor.userId]))]
export type RecordKind='preferences'|'journal'|'journey'
export function savePrivate(t:Team,kind:RecordKind,revision:number,body:unknown,fields:Record<string,unknown>={}){
  return encodePrivate(recordEnv(t),key(t),kind,revision,body,fields)
}
export function encodePrivate(env:TeamEnv,pk:string[],kind:RecordKind,revision:number,body:unknown,fields:Record<string,unknown>={}){
  const meta=JSON.stringify(fields)
  const sealed=seal(env,['profile/v1',kind,...pk,String(revision),meta],JSON.stringify(body))
  return JSON.stringify({...fields,sealed})
}
export function decodePrivate<T>(env:TeamEnv,pk:string[],kind:RecordKind,revision:number,raw:string):T{
  const obj=JSON.parse(raw)
  if(!Object.hasOwn(obj,'sealed'))return obj as T // legacy rows migrate on write
  const {sealed,...fields}=obj
  return JSON.parse(unpack(env,['profile/v1',kind,...pk,String(revision),JSON.stringify(fields)],sealed)) as T
}
export function readPrivate<T>(t:Team,kind:RecordKind,revision:number,raw:string):T{
  return decodePrivate<T>(recordEnv(t),key(t),kind,revision,raw)
}
