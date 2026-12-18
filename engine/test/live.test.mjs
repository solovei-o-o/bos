import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {open,configure as apply} from '../dist/runtime/instance.mjs'

test('Aid requires a separate opt-in, validates both tabs and pauses when the customer leaves',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure()
  const c=await start(),room=c.room
  const staff={room,tab:id(),channel:'guide'},guest={tab:id(),channel:'guide'}
  await c('requestLive',guest,403)
  const x=(await owner('requestLive',staff)).guide
  await owner('focus',{...staff,id:x.id,target:'documents'},403)
  await c('acceptLive',{...guest,id:x.id,consent:false,media:null},403)
  const call=await c('acceptLive',{...guest,id:x.id,consent:true,media:null})
  assert.equal(call.guide.phase,'live')
  await c('focus',{...guest,id:x.id,target:'documents'},403)
  await owner('focus',{...staff,id:x.id,target:'sign'},422)
  await owner('focus',{...staff,tab:id(),id:x.id,target:'messages'},403)
  await owner('focus',{...staff,id:x.id,target:'documents'})
  const visible={visible:true,surface:'portfolio',private:'TEST private field ignored'}
  assert.equal((await c('pulse',{...guest,...visible})).guide.focus.target,'documents')
  const view=await owner('pulse',{...staff,visible:true})
  assert.equal(view.guide.surface,'portfolio')
  assert.doesNotMatch(JSON.stringify(view),/private field/)
  assert.equal((await c('pulse',{...guest,visible:false})).guide,null)
  assert.equal((await owner('pulse',{...staff,visible:true})).guide,null)
  assert.doesNotMatch(JSON.stringify(a.db.prepare('SELECT * FROM bos_events').all()),/portfolio|private field/)
})
test('Account calls reject cross-room and unconsented signalling. Session termination clears offers',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure()
  const c=await start(),room=c.room,other=await start('Second user')
  const staff={room,tab:id(),channel:'call'},guest={tab:id(),channel:'call'}
  const request=await c('requestLive',{...guest,media:'audio'})
  assert.equal(request.transport,'local')
  const call=request.call.id
  assert.ok((await owner('list')).cases.some(r=>r.id===room&&r.ringing))
  await other('acceptLive',{tab:id(),channel:'call',id:call,media:'audio',consent:true},404)
  await owner('signal',{...staff,id:call,sdp:'untrusted'},403)
  await owner('acceptLive',{...staff,id:call,consent:true,media:'video'},403)
  await owner('acceptLive',{...staff,id:call,consent:true,media:'audio'})
  const state=await c('pulse',{...guest,visible:true})
  assert.equal(state.call.phase,'connecting')
  assert.deepEqual(state.call.rtc.iceServers,[])
  await c('signal',{...guest,id:call,type:'offer',sdp:'untrusted'},422)
  const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=fingerprint:sha-256 '+'AA:'.repeat(31)+'AA\r\na=ice-ufrag:localtest\r\na=ice-pwd:secret-field-test\r\n'
  await c('signal',{...guest,id:call,type:'offer',sdp:sdp+'m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'},422)
  await c('signal',{...guest,id:call,type:'offer',sdp})
  assert.equal((await owner('pulse',{...staff,visible:true})).call.sdp.sdp,sdp)
  assert.equal((await owner('pulse',{...staff,tab:id(),visible:true})).call.busy,true)
  await owner('signal',{...staff,id:call,sdp,type:'answer'})
  await owner('connected',{...staff,id:call})
  assert.equal((await c('connected',{...guest,id:call})).call.phase,'live')
  await owner('mute',{...staff,id:call,muted:true})
  assert.ok((await c('pulse',{...guest,visible:true})).call.peerMuted)
  await c('endLive',{...guest,id:call})
  assert.equal((await owner('pulse',{...staff,visible:true})).call,null)
  assert.doesNotMatch(JSON.stringify(a.db.prepare("SELECT * FROM bos_events").all()),/secret-field|localtest/)
  assert.equal((await owner('state',{room})).events.at(-1).body.reason,'ended')
})
test('When a TURN relay is provisioned only scoped temporary credentials reach an accepted call',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure()
  const c=await start(),room=c.room
  await a.stop()
  const secret=id()
  assert.throws(()=>apply(a.dir,a.root,{connectors:{BOS_TURN_URLS:'turns:relay.example.test:5349'}}))
  apply(a.dir,a.root,{connectors:{BOS_TURN_URLS:'turns:relay.example.test:5349',BOS_TURN_SECRET:secret}})
  await a.start()
  const q=await owner('requestLive',{room,tab:id(),channel:'call',media:'video'})
  assert.equal(q.call.rtc,undefined)
  const yes=await c('acceptLive',{tab:id(),channel:'call',id:q.call.id,media:'video',consent:true})
  assert.equal(yes.call.rtc.iceTransportPolicy,'relay')
  assert.equal(yes.call.rtc.iceServers.length,1)
  assert.ok(!JSON.stringify(yes).includes(secret))
})

test('Shared aid forwards only whitelisted positions on the visible surface. Private routes clear it immediately',async t=>{
  const {owner,configure,start}=await rooms(t)
  await configure()
  const client=await start(),room=client.room
  const staff={room,tab:id(),channel:'guide'},guest={tab:id(),channel:'guide'}
  const request=(await owner('requestLive',staff)).guide
  await client('acceptLive',{...guest,id:request.id,consent:true,media:null})
  const pose={...guest,visible:true,surface:'terminal'}
  const preview={narrow:true,blocks:[['watch',2,17,20,10],['documents',34,5,21,12]]}
  await client('pulse',{...pose,preview:{...preview,text:'TEST'}},422)
  await client('pulse',{...pose,preview:{...preview,blocks:[['sign',0,2,10,8]]}},422)
  await client('pulse',{...pose,preview})
  const guide=async()=>(await owner('pulse',{...staff,visible:true})).guide
  assert.deepEqual((await guide()).preview,preview)
  await owner('focus',{...staff,id:request.id,target:'terminal',anchor:'sign'},422)
  await owner('focus',{...staff,id:request.id,target:'terminal',anchor:'chart-type'},409)
  const hint=await owner('focus',{...staff,id:request.id,target:'terminal',anchor:'watch'})
  await client('pulse',{...pose,preview,followed:hint.guide.focus.id})
  assert.equal((await guide()).followed,hint.guide.focus.id)
  await client('pulse',{...pose,surface:'assistant',preview})
  const privateView=await guide()
  assert.equal(privateView.surface,undefined)
  assert.equal(privateView.preview,undefined)
  assert.equal(privateView.focus,undefined)
})
