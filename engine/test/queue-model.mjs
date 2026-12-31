import {createServer} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {localWorker,modelSettings} from '../dist/runtime/local-model.mjs'
import assert from 'node:assert/strict'

// Hold real HTTP connections until the test permits a reply. This deliberately
// models an inference host that continues to work after the user stops a turn.
export async function testModel(t,office){
  const received=[]
  const api=createServer(async(req,res)=>{
    let b=''
    for await(const buf of req)b+=buf
    const text=JSON.parse(b).messages.at(-1).content
    received.push({text,res})
  })
  await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve))
  const worker=localWorker(modelSettings({BOS_LOCAL_PORT:String(api.address().port),BOS_LOCAL_MODEL:'test'}))
  office.current.agent=worker
  t.after(()=>{worker.stop();api.closeAllConnections();api.close()})
  function reply(text,content='Synthetic answer to '+text){
    const row=received.find(e=>e.text===text)
    assert.ok(row)
    row.res.writeHead(200,{'Content-Type':'application/json'})
    row.res.end(JSON.stringify({choices:[{message:{role:'assistant',content}}]}))
  }
  async function reached(n){
    for(let i=0;i<200&&received.length<n;i++)await delay(20)
    assert.equal(received.length,n)
    return received.map(m=>m.text)
  }
  return {received,reply,reached}
}
