import {setTimeout as delay} from 'node:timers/promises'
import {identityOffice} from './access-fixture.mjs'
import {assert,id} from './fixture.mjs'

export async function assistants(t){
  const lease=await identityOffice(t),{a,send,owner}=lease
  const get=(p=owner,q='home',want=200)=>send(p,'agents?view='+q,null,want)
  const act=(p,action,data={},want=200)=>send(p,'agents',{action,requestId:id(),...data},want)
  const put=async(action,data={},want=200,p=owner)=>act(p,action,{revision:(await get(p)).revision,...data},want)
  const add=(name,module,values={},want,p)=>put('install',{id:null,name,module,skill:'brief',provider:'metrics',member:'',
    kind:'module',days:7,...values},want,p)
  const status=(p,job,want)=>get(p,'run&id='+job,want)
  const inspect=async(p,job,state='ready')=>{
    for(let n=0;n<75;n++){
      const row=await status(p,job)
      if(!['queued','running'].includes(row.state)){
        assert.equal(row.state,state,row.error+' '+row.steps.map(s=>s.phase))
        return row
      }
      await delay(20)
    }
    throw Error('Job stalled')
  }
  const input=(b={})=>({agent:'core',children:[],text:'TEST pending work',lang:'uk',paid:false,flow:null,version:0,...b})
  const run=(p,row={},status=200)=>put('run',input(row),status,p)
  const perform=async(p,row={},state)=>inspect(p,(await run(p,row)).id,state)
  const browse=(p,kind,token,status=200)=>send(p,'agents',{action:'models',kind,token,id:null},status)
  const attach=(b={},want)=>put('provider',{kind:'openrouter',id:null,token:'sk-or-v1-'+id().replaceAll('-',''),model:'qwen/test',
    name:'DEMO service',limit:5,...b},want)
  a.current.aiTransport=async()=>{throw Error('Network disabled for tests')}
  return {...lease,get,act,put,add,status,inspect,input,run,perform,browse,attach}
}
