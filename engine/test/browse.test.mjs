import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {publicPages} from '../dist/runtime/review-sites.mjs'
import {applicationPolicy} from '../dist/runtime/http.mjs'
const home='bos://academy/start',other='bos://academy/chart'
async function fixture(t){
  const base=await rooms(t)
  await base.configure()
  const guest=await base.start(),room=guest.room
  const bind=(actor,tab=id())=>(op,body={},status)=>actor('browse',{op,room,tab,visible:true,...body},status)
  const s=bind(base.owner),c=bind(guest)
  return {...base,guest,room,bind,c,s}
}
test('Approved HTTPS references never widen script, media or connection scope',()=>{
  for(const dest of ['http://example.com','https://example.com/path#token','https://localhost','https://10.0.0.1',
    'https://example.local','https://a.b/','https://user:code@example.com/','https://ep.example.com:8443/a',
    'https://example.com/?session=1','https://example.com/..','https://example.com/%2e%2e',
    'https://example.com/a\\b',"https://example.com/; script-src *","data:,x"]){
      assert.equal(publicPages(dest),null,dest)
  }
  const pages='https://academy.example.com/guide,https://example.com/one'
  assert.equal(publicPages(pages).length,2)
  const policy=applicationPolicy({BOS_CUSTOM_URLS:pages})
  assert.equal(policy.split(';').filter(h=>h.includes('example.com')).length,1)
  assert.ok(policy.includes('frame-src')&&policy.includes(' https://academy.example.com/guide'))
  assert.ok(!applicationPolicy({}).includes('example.com'))
})
test('Private window → consent → one control holder → transient highlight → stop → explicit saved resume',async t=>{
  const {c,s,owner,bind,guest,room,a}=await fixture(t)
  await c('start',{url:home},403)
  await s('start',{url:'https://unknown.example.org/link'},422)
  const x=await s('start',{url:home})
  const get=async actor=>(await actor('view')).session
  assert.ok(!(await get(c)))
  const go=(who,op,y,params={},status)=>who(op,{id:y.id,revision:y.revision,...params},status)
  const selected=await go(s,'new',x,{url:other})
  assert.deepEqual((await get(s)).tabs,[home,other])
  const mark=await go(s,'bookmark',selected)
  const sent=await go(s,'invite',mark)
  assert.equal((await guest('state')).browse.window.phase,'invited')
  assert.equal((await c('view')).offer.url,other)
  await go(c,'join',sent,{url:other,consent:false},403)
  await go(c,'join',sent,{url:home,consent:true},403)
  await go(s,'back',sent,{},409)
  const connected=await go(c,'join',sent,{url:other,consent:true})
  assert.deepEqual((await get(c)).tabs,[home,other])
  await go(c,'select',connected,{index:0},403)
  await go(bind(owner),'select',connected,{index:0},403)
  const moving=await go(s,'pass',connected)
  await go(s,'accept',moving,{consent:true},403)
  await go(s,'forward',moving,{},409)
  const granted=await go(c,'accept',moving,{consent:true})
  assert.equal((await get(s)).controller,'client')
  await go(s,'select',granted,{index:0},403)
  const previous=await get(c)
  const today=await go(c,'open',granted,{url:home})
  assert.equal((await get(s)).url,home)
  await go(s,'mark',today,{surface:previous.surface,points:[[231,502]]},409)
  const surface=(await get(s)).surface
  await go(s,'mark',today,{surface,points:[[9000,500]]},422)
  const point=await go(s,'mark',today,{surface,points:[[231,502]]})
  assert.deepEqual((await get(c)).mark.points,[[231,502]])
  const back=await go(c,'back',point)
  assert.ok(!(await get(c)).mark)
  assert.equal((await get(s)).url,other)
  const handed=await go(c,'pass',back)
  const returned=await go(s,'accept',handed,{consent:true})
  await go(s,'select',connected,{index:0},409)
  await go(s,'save',returned)
  const view=await get(c)
  await go(c,'stop',view)
  assert.equal((await guest('state')).browse.window,undefined)
  const restored=await s('restore')
  assert.notEqual(restored.id,x.id)
  assert.deepEqual((await get(s)).tabs,[home,other])
  assert.deepEqual((await get(s)).bookmarks,[other])
  assert.ok(!(await get(c)))
  // Check every stored field. A coordinate can also occur by chance in a UUID or timestamp.
  const staffId='seat/'+a.db.prepare("SELECT owner_user_id FROM lg_password_credentials WHERE member_id='owner'").get().owner_user_id
  const visitor='guest/'+room
  const expected=[
    [staffId,'start'],[staffId,'new'],[staffId,'bookmark'],[staffId,'invite'],
    [visitor,'join'],[staffId,'pass'],[visitor,'accept'],[visitor,'open'],[visitor,'back'],
    [visitor,'pass'],[staffId,'accept'],[staffId,'save'],[visitor,'stop'],[staffId,'restore'],
  ]
  const audit=a.db.prepare('SELECT * FROM bos_view_log ORDER BY seq').all()
  assert.equal(audit.length,expected.length)
  for(const [i,row] of audit.entries()){
    const [who,kind]=expected[i]
    assert.deepEqual({...row},{seq:i+1,room,session:kind==='restore'?restored.id:x.id,who,kind,
      created:new Date(row.created).toISOString()})
  }
})
test('No session crosses room, reassignment or device recovery. A client can decline a guide',async t=>{
  const {c,s,member,start,owner,room,guest}=await fixture(t)
  const second=await start('Lin · TEST')
  const x=await s('start',{url:home})
  const invite=await s('invite',x)
  await second('browse',{...invite,op:'join',url:home,consent:true,tab:id()},409)
  await c('decline',invite)
  assert.ok(!(await c('view')).session)
  const view=(await s('view')).session
  const retry=await s('invite',{id:x.id,revision:view.revision})
  await c('join',{...retry,consent:true,url:home})
  await guest('recovery')
  assert.equal((await s('view')).session,undefined)
  const first=await member('manager','Oak')
  const next=await s('start',{url:other})
  await owner('assign',{room,manager:first.uid,leadRevision:1})
  await s('save',next,409)
  await first('browse',{room,op:'start',tab:id(),url:home})
  const moved=await member('manager','Lin')
  await owner('assign',{room,manager:moved.uid,leadRevision:2})
  await first('browse',{room,op:'view',tab:id()},404)
  assert.ok(!(await moved('browse',{room,op:'view',tab:id()})).session)
})
