import {connector} from '../../macOS/frontier-mcp.mjs'
export async function assistant(a,type='codex'){
  const frames=[]
  const local=await connector(type,async(url,init)=>{
    const u=new URL(url),body=JSON.parse(init.body)
    frames.push(body)
    const r=await a.query(u.pathname+u.search,{body})
    return Response.json(r.data,{status:r.status})
  })
  let seq=0
  const rpc=(method,params)=>local({jsonrpc:'2.0',method,params,id:++seq})
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'bOS Test',version:'1'}})
  const call=async(name,args={})=>{
    const r=await rpc('tools/call',{name,arguments:args})
    return r.error??JSON.parse(r.result.content[0].text)
  }
  const {code}=await call('bos_pair')
  return {code,call,frames,get:()=>call('bos_private_brief'),reply:(id,text)=>call('bos_return_draft',{id,text})}
}
