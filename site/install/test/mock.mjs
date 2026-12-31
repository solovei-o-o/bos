// Isolated HTTP contracts. No real account, payment, API token, DNS or cloud traffic.
import assert from 'node:assert/strict'
import {application} from '../service.mjs'
import {reserve} from '../guard.mjs'
import {issuer,prefix} from '../logic.mjs'
import {setTimeout as delay} from 'node:timers/promises'

export const secret='display-only-TEST-1!NotReal123456'
export const challenge='a'.repeat(64),token='local-fake-TOKEN-zero-authority'
export function synthetic(override={}){
  const events=[],orders=[],reservations=new Map()
  const state={keys:[],uid:'synthetic-account',price:48,available:true,mode:'normal',ip:'8.8.8.8',...override}
  const store={get:async k=>reservations.get(k),delete:async k=>reservations.delete(k),
    async put(obj){for(const [k,v] of Object.entries(obj))reservations.set(k,v)}}
  let serial=Promise.resolve()
  const ledger=(id,hash,op)=>{
    assert.match(id,/^[a-f0-9]{64}$/)
    serial=serial.then(()=>reserve(store,hash,op))
    return serial
  }
  const options=id=>({
    hostID:id,available:state.available,
    hostOptions:{userScript:id===0},image:[{name:'Ubuntu',minDiskSize:20,version:{id:'2204',description:'Ubuntu 22.04 LTS'},
      versions:[{id:'24-arm',description:'24.04 ARM'},{id:'2404',description:'Ubuntu 24.04 LTS',passwordUnsupported:false}]}],
    size:[{id:'regular',memoryMB:16384,cpuCount:4,diskGB:80,costPerMonth:state.price,costPerHr:70,bandwidthGB:1000},
      {id:'double',memoryMB:8192,cpuCount:2,diskGB:60,costPerMonth:24,costPerHr:34},
      {id:'small',memoryMB:4096,cpuCount:2,diskGB:40,costPerMonth:12,costPerHr:17},
      {id:'tiny',memoryMB:1024,cpuCount:1,diskGB:20,costPerMonth:4,costPerHr:6}],
    region:[{id:1,name:'Amsterdam',iso:'nl',subregion:{id:'ams1',unavailableSizes:['tiny']},subregions:[{id:'ams2',unavailableSizes:['regular','double','small']}]},
      {id:2,name:'Frankfurt',iso:'de',subregions:[{id:'fra1',unavailableSizes:[]}]}]})
  const call=async(url,opt)=>{
    assert.equal(new URL(url).origin,'https://app.bitlaunch.io')
    // Request policy is not available on the receiving HTTP server.
    if(!state.transport){
      assert.equal(opt.redirect,'manual')
      assert.equal(opt.cache,'no-store')
    }
    const key=opt.headers.Authorization
    if(key!=='Bearer '+token)return Response.json({message:'Not allowed',key},{status:401})
    const path=new URL(url).pathname.slice(4)
    assert.ok(!url.includes('?'))
    events.push(path)
    if(path==='/user')return Response.json({id:state.uid,email:'not-returned@example.test',balance:66666})
    if(path==='/ssh-keys')return Response.json({keys:state.keys})
    if(path.startsWith('/hosts-create-options/'))return Response.json(options(Number(path.at(-1))))
    assert.equal(path,'/servers')
    if(opt.method==='GET'){
      return Response.json([{id:'ignored-vps',name:'other-server',ipv4:'8.8.4.4'},
        ...orders.map(row=>({id:'example',name:row.name,ipv4:state.ip}))])
    }
    const {server}=JSON.parse(opt.body)
    if(state.mode==='rejected')return Response.json({unsafe:'upstream rejection trace',server},{status:422})
    await delay(15)
    orders.push(server)
    if(state.onRent)state.onRent(server)
    if(state.mode==='timeout')throw Error('response lost after billing')
    return Response.json({id:'synthetic',name:server.name,ipv4:'',password:secret})
  }
  const app=application({ledger,release:override.release??'e'.repeat(64),files:override.files??{},staticFile:override.staticFile,
    site:override.site,call,market:override.market??(async()=>({at:Date.now(),offers:[]}))})
  const send=async (action,data={},headers={})=>{
    const response=await app(new Request(issuer+prefix+'api/'+action,{method:'POST',
      headers:{'content-type':'application/json','x-bos-setup':'1',origin:issuer,...headers},body:JSON.stringify({token,...data})}))
    const body=await response.json()
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    assert.doesNotMatch(JSON.stringify(body),/other-server|synthetic-account|not-returned|zero-authority|display-only|upstream rejection/)
    return {status:response.status,...body}
  }
  return {state,events,orders,reservations,send,app,call}
}
