
import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'

const form={lang:'uk',layout:'choice',tone:'sky',title:'TEST · Потрібен проєкт?',intro:'TEST · Опис.',
  prompt:'На якому ви етапі?',answers:['Планую','Будую'],cta:'Перевірити заявку'}
const studio='/api/bos/studio',track='/api/leadgen/buying/'
async function office(t){
  const people=await rooms(t)
  const {a,member,owner}=people,{db}=a
  const ask=async(who,url,body,status=200,method)=>{
    const res=await a.query(url,{body,headers:{cookie:who.cookie},method})
    assert.equal(res.status,status,[url,body?.action,res.data?.code,res.status].join(' '))
    return res.data
  }
  const read=(who,body,status,query='?channel=meta')=>ask(who,studio+query,body,status)
  const review=(body,status)=>read(owner,body,status,'?review')
  const traffic=()=>ask(owner,track+'campaign-performance?channel=meta&days=7')
  const dir=await ask(owner,track+'campaigns?channel=meta')
  const sourceId=dir.sources[0].id
  const start=(values={})=>({action:'save',requestId:id(),sourceId,name:'TEST · North',medium:'paid_social',form,...values})
  const worker=async(name)=>{
    const x=await member('affiliate',name)
    const p=db.prepare('SELECT id,workspace_id w FROM lg_projects LIMIT 1').get()
    db.prepare('UPDATE lg_members SET project_ids_json=? WHERE id=?').run(JSON.stringify([p.id]),x.member)
    db.prepare('INSERT INTO lg_buyer_channel_members VALUES(?,?,?)').run(p.w,'meta',x.member)
    return x
  }
  return {...people,db,read,review,traffic,ask,start,worker}
}
const at=(p,action,extra={})=>({action,id:p.id,revision:p.revision,requestId:id(),...extra})
const approve=p=>at(p,'publish',{confirm:true,version:p.version})
const make=async({owner,read,start,review,configure})=>{
  await configure()
  const {pages:[p]}=await read(owner,start())
  await read(owner,at(p,'submit'))
  const {pages:[page]}=await review()
  return (await review(approve(page))).pages[0]
}

test('Funnel drafts stay private. The member, granted source, exact version and explicit owner review are all required',async t=>{
  const {a,owner,member,db,read,review,start,worker,configure}=await office(t)
  const author=await worker('North'),other=await worker('South'),finance=await member('finance','Fin')
  assert.equal((await a.query(studio+'?channel=meta')).status,401)
  await read(finance,null,403)
  await read(author,null,403,'?review')
  await read(author,null,403,'?channel=google')
  await read(author,start({sourceId:id()}),403)
  for(const change of [{answers:['same','same']},{title:'<b>'},{lang:'zz'},{layout:'code'},{html:'TEST'}])
    await read(author,start({form:{...form,...change}}),422)
  const create=start({form:{...form,title:'TEST · author only'}})
  const {pages:[p]}=await read(author,create)
  assert.equal(p.version,1)
  assert.equal((await read(author,create)).pages.length,1)
  assert.deepEqual((await read(other)).pages,[])
  assert.deepEqual((await read(owner)).pages,[])
  assert.deepEqual((await review()).pages,[])
  await read(other,at(p,'submit'),404)
  const change=at(p,'save',{form})
  const {pages:[updated]}=await read(author,change)
  assert.equal(updated.version,2)
  assert.equal(updated.versions.length,2)
  await read(author,at(p,'submit'),409)
  const {pages:[waiting]}=await read(author,at(updated,'submit'))
  assert.equal(waiting.pending,true)
  assert.equal(waiting.url,null)
  const inbox=await review()
  assert.equal(inbox.pages.length,1)
  assert.deepEqual(inbox.pages[0].form,form)
  assert.ok(!JSON.stringify(inbox).includes('author only'))
  await read(author,at(waiting,'save',{form}),409)
  await read(author,approve(waiting),403)
  await review(approve(waiting),409)
  const note='TEST revise CTA'
  await review(at(waiting,'return',{note}))
  const {pages:[adjust]}=await read(author)
  assert.equal(adjust.note,note)
  await review(approve(waiting),404)
  await configure()
  await read(author,at(adjust,'submit'))
  const {pages:[again]}=await review()
  await review({...approve(again),confirm:false},422)
  await review({...approve(again),version:1},409)
  await read(author,at(again,'withdraw'))
  await review(approve(again),404)
  assert.deepEqual((await review()).pages,[])
  db.prepare('DELETE FROM lg_buyer_channel_members WHERE member_id=?').run(author.member)
  await read(author,null,403)
  await read(author,at(again,'submit'),403)
  assert.equal(db.prepare('SELECT count(*) n FROM bos_link_targets').get().n,0)
})
test('Approved version goes to the company visitor flow and Tracker without overwriting drafts, double counting or bypassing consent',async t=>{
  const o=await office(t)
  const {owner,visit,guest,review,ask,traffic,read,configure,a,db}=o
  const live=await make(o)
  const url=new URL(live.url),cid=url.searchParams.get('cid')
  assert.equal(url.origin,a.origin)
  assert.equal(url.pathname,'/visit')
  assert.equal(url.searchParams.get('utm_source'),'meta')
  assert.equal(url.searchParams.get('utm_medium'),'paid_social')
  assert.ok(!url.href.includes('North'))
  assert.equal((await traffic()).campaigns[0].visits,0)
  const who=id(),hello=()=>visit('welcome',{cid,requestId:who})
  const {data:publicPage}=await hello()
  assert.deepEqual(publicPage.form,form)
  assert.equal(publicPage.version,1)
  assert.ok(!JSON.stringify(publicPage).includes('North'))
  await hello()
  assert.equal((await traffic()).campaigns[0].visits,1)
  const signup={requestId:who,name:'Demo Visitor',intro:'TEST · Need support',allow:true,cid,version:1,answer:1}
  await visit('visit',{...signup,allow:false},422)
  await visit('visit',{...signup,version:undefined},409)
  await visit('visit',{...signup,answer:5},422)
  await visit('visit',{...signup,requestId:id()},409)
  const guestRoom=await guest(await visit('visit',signup))
  const opened=await guestRoom('state')
  assert.ok(JSON.stringify(opened).includes('Будую'))
  await visit('visit',signup,409)
  const lead=db.prepare('SELECT * FROM lg_leads').get()
  assert.equal(lead.campaign,cid)
  assert.equal(lead.consent_allowed,0)
  assert.equal(lead.source_id,live.sourceId)
  const stats=(await traffic()).campaigns[0]
  assert.equal(stats.visits,1)
  assert.equal(stats.submitted,1)
  const report=(await review()).pages[0]
  assert.deepEqual(report.results,[{version:1,visits:1,leads:1}])
  const {pages:[draft]}=await read(owner,at(live,'save',{form:{...form,title:'TEST · Later'}}))
  const next=id()
  assert.equal((await visit('welcome',{cid,requestId:next})).data.form.title,form.title)
  assert.ok(!JSON.stringify(await review()).includes('Later'))
  const {pages:[proposed]}=await read(owner,at(draft,'submit'))
  const {pages:[published]}=await review(approve(proposed))
  assert.equal(published.url,live.url)
  await visit('visit',{...signup,requestId:next},409)
  assert.equal((await visit('welcome',{cid,requestId:id()})).data.form.title,'TEST · Later')
  const noStart=await review(at(published,'pause',{confirm:true}))
  assert.equal(noStart.pages[0].paused,true)
  const stopped=await visit('welcome',{cid,requestId:id()})
  assert.equal(stopped.data.unavailable,true)
  assert.ok(!stopped.data.form)
  const campaigns=track+'campaigns?channel=meta'
  const row=(await ask(owner,campaigns)).campaigns[0]
  assert.ok(row.archivedAt)
  await ask(owner,campaigns,{id:cid,revision:row.revision,archived:false},409,'PATCH')
  await review(at(noStart.pages[0],'resume',{confirm:true}))
  assert.equal((await hello()).data.version,2)
  await configure({enabled:false,source:null})
  assert.equal((await hello()).data.enabled,false)
  assert.ok((await guestRoom('state')).case.id)
  assert.equal(db.prepare('SELECT count(*) n FROM lg_leads').get().n,1)
})

test('A revoked channel stops pending approvals. A shared source can reuse only the live copy, including after role changes',async t=>{
  const o=await office(t)
  const {worker,configure,read,db,review,visit,start}=o
  const buyer=await worker('Atelier'),peer=await worker('Coast')
  await configure()
  const save=async()=> (await read(buyer,start())).pages[0]
  const submit=async p=>(await read(buyer,at(p,'submit'))).pages.find(x=>x.id===p.id)
  const pending=await submit(await save())
  const grant=db.prepare('SELECT * FROM lg_buyer_channel_members WHERE member_id=?').get(buyer.member)
  db.prepare('DELETE FROM lg_buyer_channel_members WHERE member_id=?').run(buyer.member)
  await review(approve(pending),409)
  db.prepare('INSERT INTO lg_buyer_channel_members VALUES(?,?,?)').run(grant.workspace_id,grant.channel_id,grant.member_id)
  const first=(await review(approve(pending))).pages[0]
  const cid=new URL(first.url).searchParams.get('cid')
  assert.deepEqual((await read(peer)).shared[0].form,form)
  const p=(await read(buyer,at(first,'save',{form:{...form,title:'TEST · private second'}}))).pages[0]
  assert.equal(p.version,2)
  assert.ok(!JSON.stringify((await read(peer))).includes('private second'))
  await read(peer,at(p,'delete',{confirm:true}),404)
  await read(buyer,at(p,'delete',{confirm:true}),409)
  const body={cid,requestId:id()}
  assert.equal((await visit('welcome',body)).data.version,1)
  const {pages:[second]}=await review(approve(await submit(p)))
  assert.equal(second.url,first.url)
  assert.equal((await read(peer)).shared[0].form.title,p.form.title)
  db.prepare('UPDATE lg_sources SET active=0 WHERE id=?').run(first.sourceId)
  assert.deepEqual((await read(buyer)).pages,[])
  assert.deepEqual((await read(peer)).shared,[])
  assert.equal((await visit('welcome',body)).data.unavailable,true)
  await visit('visit',{...body,version:1,name:'Example',allow:true,intro:'TEST',answer:0},404)
  const stop=(await review(at(second,'pause',{confirm:true}))).pages[0]
  assert.ok(stop.paused)
  await review(at(stop,'resume',{confirm:true}),404)
  db.prepare('UPDATE lg_sources SET active=1 WHERE id=?').run(first.sourceId)
  assert.deepEqual((await read(peer)).shared,[])
  await review(at(stop,'resume',{confirm:true}))
  const draft=await save()
  await read(buyer,at(draft,'delete',{confirm:true}))
  assert.equal(db.prepare('SELECT count(*) n FROM bos_funnel_versions WHERE page=?').get(draft.id).n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM lg_leads').get().n,0)
})
