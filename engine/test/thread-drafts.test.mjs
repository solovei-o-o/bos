import test from 'node:test'
import assert from 'node:assert/strict'
import {threadBuffer} from '../../app/components/team/space/orbit/thread-drafts.ts'

const my={id:'a',role:'owner'}
test('Short interruptions keep only a matching verified seat in the same office',()=>{
  let t=1000
  for(const [who,co,wait,resume] of [
    [my,'Acme',120_000,true],[my,'Acme',300_000,false],[my,'Acme',1_000_000,false],
    [my,'B',1,false],[{...my,id:'b'},'Acme',1,false],[{...my,role:'buyer'},'Acme',1,false]
  ]){
    const drafts=threadBuffer(()=>t)
    drafts.opened(my,'Acme')
    drafts.current.set('a','Unsent')
    drafts.current.selectTopic('team','open-fork')
    assert.equal(drafts.current.selectedTopic('plan'),undefined)
    drafts.disconnected(true)
    t+=wait-1
    drafts.disconnected(true)
    t++
    drafts.opened(who,co)
    assert.equal(drafts.current.get('a'),resume?'Unsent':undefined)
    assert.equal(drafts.current.selectedTopic('team'),resume?'open-fork':undefined)
    drafts.disconnected(false)
    drafts.opened(who,co)
    assert.equal(drafts.current.size,0)
    assert.equal(drafts.current.selectedTopic('team'),undefined)
    drafts.release()
  }
})
test('Keep the idempotency key for only the same uncertain packet within its thread',()=>{
  const drafts=threadBuffer()
  drafts.opened(my)
  const slot=drafts.current
  slot.set('a','Q')
  const first=slot.attempt('a','Q')
  assert.notEqual(slot.attempt('b','Q'),first)
  drafts.disconnected(true)
  drafts.opened(my)
  assert.equal(drafts.current.attempt('a','Q'),first)
  assert.notEqual(slot.attempt('a','Q + context'),first)
  slot.set('a','new question')
  assert.equal(slot.unresolved('a'),false)
  const second=slot.attempt('a','new packet')
  slot.delete('a')
  assert.notEqual(slot.attempt('a','new packet'),second)
  drafts.disconnected(false)
  assert.equal(slot.unresolved('a'),false)
  slot.set('c','late')
  assert.equal(drafts.current.size,0)
  drafts.release()
})

test('Only an unconfirmed task can reuse its operation after leaving a dialog',()=>{
  let t=200
  const buffer=threadBuffer(()=>t)
  buffer.opened(my,'Test')
  const writer=buffer.current
  const op=writer.confirmTask('same')
  assert.equal(writer.unsettled,true)
  const other=writer.confirmTask('other')
  assert.notEqual(other,op)
  buffer.disconnected(true)
  t+=15000
  buffer.opened(my,'Test')
  assert.equal(buffer.current.confirmTask('same'),op)
  buffer.current.receivedTask('same',other)
  assert.equal(buffer.current.pendingTask('same'),true)
  buffer.current.receivedTask('same',op)
  const another=buffer.current.confirmTask('same')
  assert.notEqual(another,op)
  buffer.current.receivedTask('same',op)
  assert.equal(buffer.current.pendingTask('same'),true)
  buffer.opened(my,'Different company')
  assert.equal(writer.unsettled,false)
  assert.equal(buffer.current.pendingTask('other'),false)
  assert.notEqual(buffer.current.confirmTask('same'),another)
  buffer.disconnected(true);t+=300001;buffer.opened(my,'Different company')
  assert.equal(buffer.current.unsettled,false)
  buffer.release()
})
