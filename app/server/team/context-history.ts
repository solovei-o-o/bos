import {z} from 'zod'
import {who} from './astra.ts'
import {notebook} from './expedition.ts'
import type {Team,TeamEnv} from './access.ts'

type Event='dialogue'|'work'|'forget'
export const canRecord=(env:TeamEnv)=>env.ASTRA_INTERNAL_REVIEW==='1'&&!!env.ASTRA_HISTORY
const state=z.object({revision:z.number().int().nonnegative(),chat:z.boolean(),fork:z.boolean()}).strict()

// The live application has no history service binding. Local review uses only
// the signed-in user's synthetic conversation, never private CORE, customer
// records, shared messages, personal check-in responses or server credentials.
export async function historyState(t:Team,env:TeamEnv,event?:Event,work?:{kind:string;revision:number}){
  if(!canRecord(env))return {on:false as const}
  try{
    const {revision,book}=await notebook(t)
    const epoch=book.clearedAt??''
    const kind=event==='forget'&&book.thread.length?'dialogue':event
    const body=kind?JSON.stringify({event:kind,epoch,revision,...kind!=='forget'?{
      messages:book.thread.map(({who,text,time})=>({who,text,time})),...work?{work:{kind:work.kind,revision:work.revision}}:{}
    }:{}}):undefined
    await t.validate()
    const r=await env.ASTRA_HISTORY!.fetch('https://history.invalid/context',{
      method:event?'POST':'GET',redirect:'manual',headers:{'x-astra-seat':who(t),'content-type':'application/json'},
      body,signal:AbortSignal.timeout(4500),
    })
    if(!r.ok)throw Error()
    const data=state.parse(await r.json())
    return {on:true as const,ready:true as const,...data}
  }catch{
    // Git is an optional local test mirror. Never retry a successful task in
    // the CRM just because the mirror is unavailable.
    return {on:true as const,ready:false as const}
  }
}
