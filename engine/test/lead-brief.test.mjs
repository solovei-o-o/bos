import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'
import {sampleIntake} from '../src/demo-intake.mjs'
import {leadBrief} from '../dist/runtime/lead-brief.mjs'

test('Lead counts compare independent 24-hour windows without disclosing contacts or cross-role totals',async t=>{
  const {a,member,owner}=await rooms(t)
  const seller=await member('manager','Sales')
  const path='/api/bos/core?lead-brief'
  const read=(who)=>a.query(path,{headers:{cookie:who.cookie}})
  assert.equal((await a.query(path)).status,401)
  assert.equal((await read(seller)).status,403)
  assert.equal((await read(await member('finance','Books'))).status,403)
  const workspace=a.db.prepare("SELECT workspace_id FROM lg_projects LIMIT 1").get().workspace_id
  const now=Date.now()-30000
  assert.throws(()=>sampleIntake(a.current.env,workspace,seller.member,now),/disposable/)
  assert.equal((await read(owner)).data.current.received,0)
  sampleIntake({BOS_LOCAL_REHEARSAL:true,DB:a.current.env.DB},workspace,seller.member,now)
  const report=await read(owner)
  assert.equal(report.status,200)
  assert.match(report.h['cache-control'],/no-store/)
  assert.doesNotMatch(report.raw.toString(),/Sample|DEMO|phone|email|address|member|workspace/i)
  assert.equal(leadBrief(a.db,'test-unused',now).current.received,0)
  const {current,previous,from,split,until}=leadBrief(a.db,workspace,now)
  assert.deepEqual(current,report.data.current)
  assert.equal(Date.parse(split)-Date.parse(from),86400000)
  assert.equal(Date.parse(until)-Date.parse(split),86400000)
  assert.deepEqual(current,{received:11,valid:11,new:1,noAnswer:3,callback:2,confirmed:3,contacting:1,other:1})
  assert.equal(previous.received,8)
  assert.equal(previous.confirmed,4)
  const db=a.db
  const {id}=db.prepare("SELECT id FROM lg_leads WHERE confirmation_status='new' LIMIT 1").get()
  const edit=changes=>{db.prepare("UPDATE lg_leads SET "+changes+" WHERE id=?").run(id);return leadBrief(db,workspace,now)}
  const date=stamp=>{db.prepare("UPDATE lg_leads SET created_at=? WHERE id=?").run(stamp,id);return leadBrief(db,workspace,now)}
  assert.equal(date(from).previous.received,9)
  assert.equal(date(until).current.received,10)
  assert.equal(date(split).current.received,11)
  assert.equal(edit("quality_status='invalid'").current.valid,10)
  assert.equal(edit("quality_status='valid',duplicate_of='earlier'").current.valid,10)
  assert.equal(edit("is_test=1").current.received,10)
  const plan=db.prepare('EXPLAIN QUERY PLAN SELECT count(*) FROM lg_leads WHERE workspace_id=? AND is_test=0 AND created_at>=? AND created_at<?').all(workspace,from,until)
  assert.match(plan.map(p=>p.detail).join(' '),/lg_growth_cohort/)
})
