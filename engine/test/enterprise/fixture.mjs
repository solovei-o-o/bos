import assert from 'node:assert/strict'
import {rooms,id} from '../rooms.mjs'
import {erpGraph as graph} from '../../dist/runtime/core.mjs'
export {assert,id,graph}
export const sample={amount:50000,volume:1000,decline:'',currency:'USD'}
export const spec=k=>graph.template(k,'TEST '+k,(op,i)=>'TEST '+op+' '+(i+1))
export async function office(t){
  const {a,owner,member}=await rooms(t)
  const call=async(p=owner,body=null,query='',status=200)=>{
    const res=await a.query('/api/bos/enterprise'+query,{body,headers:{cookie:p.cookie}})
    assert.equal(res.status,status,[body?.action,query,res.status,res.data?.code].join(' '))
    if(status===200)assert.equal(res.h['cache-control'],'private, no-store')
    return res.data
  }
  const get=(query='',p=owner,status)=>call(p,null,query,status)
  const post=(action,body={},p=owner,status)=>call(p,{action,requestId:id(),...body},'',status)
  const save=(body,p=owner,design=null,revision=0,status)=>post('save',{body,id:design,revision},p,status)
  const simulate=(d,input=sample,p=owner,status)=>post('simulate',{id:d.id,revision:d.revision,input},p,status)
  const release=async(body)=>{
    const d=await save(body)
    assert.equal((await simulate(d,body.cycle==='organization'?{}:sample)).state,'completed')
    return post('publish',{id:d.id,revision:d.revision})
  }
  const finance=async(p,params,status=200)=>{
    const res=await a.query('/api/bos/finance',{headers:{cookie:p.cookie},body:{day:new Date().toISOString().slice(0,10),currency:'USD',requestId:id(),ref:id(),...params}})
    assert.equal(res.status,status,params.action+' '+res.data?.code)
    return res.data
  }
  const card=async(kind,code,parent=null,anchor=null)=>{
    const row=await post('saveCard',{kind,id:null,revision:0,code,name:code+' · TEST',parent,anchor})
    return row.id
  }
  const seed=async()=>{
    await post('setup',{entity:'Studio Ltd · TEST',unit:'Sales · TEST',cost:'Expenses · TEST',profit:'Growth · TEST'})
    const rows=(await get()).records.cards
    return Object.fromEntries(rows.map(c=>[c.kind,c.id]))
  }
  return {a,owner,member,get,post,save,simulate,release,finance,card,seed}
}
