import test from 'node:test'
import {AwardClock,earned} from '../../app/components/team/space/earned.ts'
import {arrivals} from '../../app/components/team/space/activity.ts'
import {arrivalWindow,presented,projectArrival} from '../../app/components/team/space/orbit/arrival-window.ts'
import assert from 'node:assert/strict'
import {readFileSync as text} from 'node:fs'
import {addBeat,receiptBeat,localBeat,nativeBeat,models} from '../../app/components/team/space/orbit/bench-events.ts'
import {inspect,observeActions,visualRequest,serviceRequest,identify} from '../../app/lib/scene-actions.ts'

test('No public activity for a private argument, an out-of-scope page or a late request',()=>{
  const results=[]
  const first=observeActions((...x)=>results.push(x))
  const send=visualRequest('/api/leadgen/leads/secret-value/comments?contact=hidden','POST')
  const second=observeActions((...x)=>results.push(x))
  first()
  send(true)
  serviceRequest('bookTime')(false)
  for(const name of ['hello','social-security','not on the list','__proto__','toString','poll','list'])
    assert.equal(serviceRequest(name),undefined)
  for(const route of ['/api/leadgen/leads','/api/leadgen/leads/hidden']){
    assert.equal(visualRequest(route,'GET'),undefined)
    assert.equal(visualRequest(route,'HEAD'),undefined)
  }
  for(const route of ['/api/core/finance','/api/bos/locker','/api/team/wallets','/api/admin/leadgen/buying/finance',
    '/api/team/auth/login','/api/leadgen/access/signins','/api/bos/protection','https://invalid.test/api/core/planning'])
    assert.equal(visualRequest(route,'POST'),undefined,route)
  visualRequest('/api/core/planning','POST')(true)
  inspect('person')
  second()
  inspect('gear')
  assert.deepEqual(results.map(x=>x.slice(0,2)),[['begin','person'],['begin','appointment'],['failure','appointment'],['begin','plan'],['answer','plan'],['inspect','person']])
})
test('Completion effects require an individual, authoritative receipt',()=>{
  const e={source:'server',mine:true,event:'task.done',label:'Private',time:4321,seq:7,at:4321}
  for(const patch of [{source:'declared'},{source:'demo'},{mine:false},{event:'finance.posted'},{event:'adhoc'}])
    assert.equal(receiptBeat({...e,...patch}),undefined)
  for(const event of ['agent.check','agent.received','agent.returned','agent.reply','task.started'])
    assert.notEqual(receiptBeat({...e,event}).cue,'commit')
  for(const phase of ['thinking','acting','checking','waiting','finished','stopped','error','idle'])
    assert.notEqual(nativeBeat(phase)?.cue,'commit')
  for(const step of ['begin','failure','inspect','answer'])assert.notEqual(localBeat(step,'plan').cue,'commit')
  const beat=receiptBeat(e)
  assert.equal(beat.cue,'commit')
  assert.ok(!JSON.stringify(beat).includes('Private'))
  let list=[]
  for(let i=0;i<50;i++)list=addBeat(list,beat)
  assert.equal(list.length,12)
  assert.equal(list[0].index,50)
})
test('Every recognized room application and effect has a physical model',()=>{
  const src=file=>text(new URL('../../app/'+file,import.meta.url),'utf8')
  const cases=[...src('components/team/space/orbit/miniatures.ts').split('export function miniature(').pop().matchAll(/case '([^']+)':/g)].map(m=>m[1])
  const pages=src('lib/team-navigation.ts')
  const known=[...pages.matchAll(/\b(add|core)\('[a-z]+','([\w-]+)'/g)].map(m=>(m[1]==='core'?'core-':'')+m[2])
  assert.ok(new Set(known).size>65)
  assert.deepEqual([...new Set([...known,...Object.values(models)])].filter(id=>id!=='space'&&!cases.includes(id)),[])
})

test('The app ledger pairs only the matching response under concurrent activity',()=>{
  let list=[]
  const stop=observeActions((type,prop,request)=>{list=addBeat(list,localBeat(type,prop,request))})
  const a=serviceRequest('track'),b=serviceRequest('track')
  const [second,first]=list
  assert.notEqual(first.request,second.request)
  assert.equal(typeof first.request,'symbol')
  assert.ok(!JSON.stringify(first).includes('request":'))
  a(false)
  a(true)
  assert.equal(list.length,2)
  assert.equal(list[0].kind,'failure')
  assert.equal(list[1].request,second.request)
  b(true)
  assert.deepEqual(list.map(i=>i.kind),['answer','failure'])
  stop()
})

test('The stage responds to selected work in chat, calendars and apps without animating polls or credentials',()=>{
  const results=[]
  const stop=observeActions((type,prop,id,hint)=>results.push(localBeat(type,prop,id,hint)))
  try{
    for(const action of ['list','seen','sync','active','draft','typing','read','preview','pair','rotate','saveSpend','topUp']){
      const hint=identify(action)
      assert.equal(hint,'background')
      for(const path of ['/api/team/messenger','/api/bos/mail','/api/team/telegram','/api/leadgen/buying'])
        assert.equal(visualRequest(path,'POST',hint),undefined)
    }
    for(const key of ['auth','secret','payments','wallet','budget','spend','telemetry','credentials'])
      assert.equal(visualRequest('/api/leadgen/manager-desk/'+key,'POST',identify('edit')),undefined)
    assert.equal(identify('toString'),undefined)
    assert.equal(identify('not a command'),undefined)
    for(const [path,name,object,motion] of [
      ['team/messenger','react','chat','react'],['team/poll','vote','chat','react'],
      ['team/calendar','create','calendar','add'],['team/hours','schedule','calendar','plan'],
      ['core/comms','send','chat','send'],['leadgen/leads/example-private-id/call','start','calls',undefined],
      ['bos/company','edit','docs','edit'],['leadgen/sales-routing','assign','integrations','move']
    ]){
      const respond=visualRequest('/api/'+path+'?query=PRIVATE','POST',identify(name))
      const cue=results.at(-1)
      assert.equal(cue.kind,'begin')
      assert.equal(cue.object,object)
      assert.equal(cue.motion,motion)
      respond(true)
      assert.equal(results.at(-1).request,cue.request)
      assert.equal(results.at(-1).kind,'answer')
      assert.notEqual(results.at(-1).cue,'commit')
    }
    assert.equal(results.length,16)
    assert.doesNotMatch(JSON.stringify(results),/private|\/api\//i)
  }finally{stop()}
})

test('Each active private branch keeps its own answer and only authorized targets can animate',()=>{
  const base={floor:{peers:[],mine:[]},plan:{expenses:[]},user:{role:'buyer',id:'qa'},briefs:[]}
  const thread=crypto.randomUUID()
  const reply=(id,text)=>({status:'answered',id:String(id),seq:id,text:'#bOS/'+text+'\nprivate-test',answer:'Invisible example',via:'cloud'})
  const complete={...base,briefs:[reply(4,'leads'),reply(3,'finance'),reply(2,'plan\n#thread/'+thread),reply(1,'plan')]}
  const all=arrivals([],base,complete)
  assert.deepEqual(all.map(a=>a.ref),['1','2'])
  assert.doesNotMatch(JSON.stringify(all),/Invisible example|private-test|leads|finance/)
  assert.equal(arrivals(all,complete,complete),all)
  const at={room:'plan',thread}
  const current=arrivalWindow(all,at,'plan',false)
  assert.equal(current.first.ref,'2')
  assert.equal(current.other.length,1)
  assert.equal(projectArrival(current.first,at).area,'plan')
  assert.equal(arrivalWindow(all,{room:'traffic'},'traffic',true).first,undefined)
  const after=presented(all,at)
  assert.equal(presented(after,at),after)
  assert.deepEqual(arrivalWindow(after,{room:'team'},'team',false).other,[{room:'plan',thread:undefined,anchor:1}])
  assert.deepEqual(arrivals(all,complete,base),[])
  assert.deepEqual(arrivals(all,complete,{...complete,user:{...base.user,id:'else'}}),[])
  const newer={...complete,briefs:[reply(5,'plan'),...complete.briefs]}
  const batch=arrivals(after,complete,newer,{event:'queued',ref:'5'})
  assert.equal(batch[0].ref,'5')
  assert.equal(arrivalWindow(batch,{room:'plan',anchor:1},'plan',false).first.ref,'1')
})

test('The pilot and the overlay celebrate the same increase, never a delayed first paint or a replay',()=>{
  const flight=new AwardClock()
  assert.equal(earned(undefined,10,true),null)
  assert.equal(earned(10,10,true),undefined)
  assert.equal(earned(10,30,false),null)
  assert.equal(earned(10,9,true),null)
  assert.equal(earned(10,NaN,true),null)
  assert.deepEqual(earned(0,10,true),{xp:10,level:2})
  assert.deepEqual(earned(10,16,true),{xp:6,level:undefined})
  assert.deepEqual(earned(20,65,true),{xp:45,level:4})
  flight.update(20,true,80)
  flight.tick(90,false)
  assert.equal(flight.age,Infinity)
  flight.update(30,true,110)
  flight.update(30,true,160)
  flight.tick(410,false)
  assert.equal(flight.age,.3)
  assert.equal(flight.rankUp,true)
  flight.stop()
  flight.update(30,true,420)
  flight.tick(510,false)
  assert.equal(flight.age,Infinity)
  flight.update(35,false,650)
  flight.update(35,true,930)
  flight.tick(950,false)
  assert.equal(flight.age,Infinity)
  flight.update(41,true,1000)
  flight.tick(1110,false)
  assert.equal(flight.age,.11)
  assert.equal(flight.rankUp,false)
  flight.tick(1234,true)
  flight.tick(1356,false)
  assert.equal(flight.age,Infinity)
  flight.update(60,true,2000)
  flight.tick(63000,false)
  assert.equal(flight.age,61,'Frames suspended for one minute cannot start an old effect')
  flight.update(42,true,63100)
  flight.tick(63100,false)
  assert.equal(flight.age,Infinity)
})

test('Enterprise receipts convey only an authorized activity, its object and time',()=>{
  const base={source:'server',mine:true,person:'Private',seq:7,at:4321,message:'test private text'}
  for(const [event,cue,object] of [
    ['agent.queued','hold','agentHub'],['agent.observe.processes','scan','erp'],
    ['agent.observe.studio','scan','processStudio'],['agent.synthesize','weave','agentHub'],
    ['agent.observe.tasks','scan','plan'],['agent.ready','answer','agentHub'],
    ['agent.assignment.review','offer','agentHub'],['agent.failed','error','agentHub']
  ]){
    assert.deepEqual(receiptBeat({...base,event}),{cue,object,event,source:'journal',time:4321,kind:'receipt'})
    for(const patch of [{mine:false},{source:'app'},{source:'demo'}])
      assert.equal(receiptBeat({...base,event,...patch}),undefined)
  }
  assert.equal(receiptBeat({...base,event:'agent.observe.ledger'}),undefined)
})
