import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {preview} from './preview.mjs'

async function bind(port){
  const server=createServer(socket=>socket.destroy())
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  return server
}

test('A busy second preview port releases the first listener and keeps the other process alive',async()=>{
  // Keep the first port outside the range normally used by an outgoing
  // browser or Worker connection while the asset bundle is being created.
  async function reserve(){
    for(let attempt=0;attempt<10;attempt++){
      const first=randomInt(18000,30000)
      try{
        await using probe=await bind(first)
        return await bind(first+1)
      }catch(error){if(error.code!=='EADDRINUSE')throw error}
    }
    throw Error('No adjacent preview ports available')
  }
  await using busy=await reserve()
  const port=busy.address().port-1
  await assert.rejects(preview({port}),{code:'EADDRINUSE',port:port+1})
  await using reopened=await bind(port)
  assert.equal(reopened.listening,true)
  assert.equal(busy.listening,true)
})

test('Overlapping preview exits close all role listeners only once',async()=>{
  const {urls,dispose}=await preview()
  const stopped=dispose()
  assert.equal(dispose(),stopped)
  await stopped
  for(const address of Object.values(urls)){
    await using reopened=await bind(Number(new URL(address).port))
    assert.equal(reopened.listening,true)
  }
})
