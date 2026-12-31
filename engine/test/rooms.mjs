import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {tenant} from './tenant.mjs'
export const id=randomUUID
export async function rooms(t,settings={}){
  const a=await tenant(t,{company:'Forma Studio · DEMO',strictHybrid:settings.strictHybrid===true},'127.0.0.1',settings.previous)
  const run=async(path,headers,body,status=200)=>{
    const res=await a.query(path,{headers,body})
    assert.equal(res.status,status,path+' '+body.action+' '+res.data?.code)
    return res
  }
  const signed=async(login,password)=>{
    const x=await run('/api/leadgen/auth/login',{},{login,password})
    const staff=(action,body={},status)=>run('/api/bos/clients'+(action==='upload'?'/upload':''),{cookie:x.cookie},{action,requestId:id(),...body},status).then(r=>r.data)
    return Object.assign(staff,{cookie:x.cookie})
  }
  const owner=await signed(a.input.email,a.input.password)
  const visit=(action,body={},status,cookie)=>run('/api/bos/visit',cookie?{cookie}:{},{action,...body},status)
  const guest=async res=>{
    const {cookie,data:{id:room}}=res
    assert.ok(cookie?.startsWith('__Host-bosclient-'))
    const call=(action,body={},status)=>run('/api/bos/client'+(action==='upload'?'/upload':''),{cookie},{action,room,requestId:id(),...body},status).then(r=>r.data)
    return Object.assign(call,{cookie,room})
  }
  const configure=async(change={})=>{
    const {settings:p}=await owner('list')
    return owner('configure',{revision:p.revision,headline:'Service',intro:'TEST · Welcome',enabled:true,trading:true,
      source:p.sources.find(s=>s.name==='Direct').id,...change})
  }
  const start=async(name='Ada · TEST')=>guest(await visit('visit',{requestId:id(),name,intro:'TEST · Can you help choose a time?',allow:true}))
  const member=async(role,name=role)=>{
    const password=id(),email=name.replace(/[^a-z]/ig,'')+'@example.test',headers={cookie:owner.cookie}
    const p=a.db.prepare('SELECT id FROM lg_projects LIMIT 1').get()
    const res=await a.query('/api/leadgen/access/members',{headers,body:{email,name:'TEST '+name,appRole:role,
      projectIds:['manager','sales_head','buying_head','affiliate','desk_supervisor'].includes(role)?[p.id]:[]}})
    assert.equal(res.status,201,res.data?.code)
    const user=res.data.member
    const set=await a.query('/api/leadgen/access/members/'+user.id+'/password',{headers,method:'PUT',body:{login:email,password}})
    assert.equal(set.status,200,set.data?.code)
    const m=await signed(email,password)
    return Object.assign(m,{credentials:{email,password},uid:a.db.prepare("SELECT user_id FROM lg_members WHERE id=?").get(user.id).user_id,member:user.id})
  }
  return {a,owner,configure,start,guest,visit,member}
}
