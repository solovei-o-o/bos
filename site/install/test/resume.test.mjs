import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {canActivate} from '../ui/session.mjs'

test('activation window matches the VPS for resume and direct handoff',()=>{
  const shell=readFileSync(new URL('../api/launch.sh',import.meta.url),'utf8')
  const ttl=[...shell.matchAll(/\$\(date \+%s\)\+(\d+)/g)].map(m=>Number(m[1])*1000)
  assert.deepEqual(ttl,[21600000,21600000])
  const start=Date.UTC(2026,1,1)
  assert.equal(canActivate(start,start+95*60000),true)
  assert.equal(canActivate(start,start+ttl[0]-1),true)
  assert.equal(canActivate(start,start+ttl[0]),false)
  for(const time of [null,NaN,0,undefined,'1',start+1,Infinity]){
    assert.equal(canActivate(time,start),false)
  }
})
