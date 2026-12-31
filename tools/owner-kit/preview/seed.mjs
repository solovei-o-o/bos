import {assistants} from './enterprise/agent-fixture.mjs'
import {acl} from './enterprise/access-fixture.mjs'
import {assert,graph,id,sample} from './enterprise/fixture.mjs'

export async function makeOffice(t,agent){
  const office=await assistants(t)
  const {a,owner,member,get,manage,rule,send,seed,put,add,perform,save,simulate,post}=office
  if(agent)a.current.agent=agent
  a.current.aiTransport=async()=>{throw new Error('Offline rehearsal')}
  const roster=(await add('Склад команди','people')).id
  const reporter=(await add('План дня','tasks',{skill:'plan'})).id
  const studio=(await add('Схеми процесів','studio',{skill:'review'})).id
  await add('Виконання процесів','processes')
  const amy=await member('worker','Amy')
  const c=await member('finance','Claire')
  await perform(owner,{agent:roster,text:'Зафіксуй склад команди на початку дня'})
  const l=await member('manager','Leo')
  const dev=await member('worker','Sam')
  const g=await manage({action:'group',id:null,name:'Команда продукту',members:[amy.member,dev.member]})
  await manage({action:'group',id:null,name:'Операції',members:[c.member,l.member,dev.member]})
  const level={...acl.selected(),front:'focus',rights:{...acl.rights(0),tasks:2,people:1,agents:2},fields:['details']}
  await rule('group',g.id,level)
  await rule('member',dev.member,{...level,front:'space'})
  await seed()
  const e=await graph.template('funnel','Перший запуск клієнта',(_,i)=>[
    'Стартова сторінка','Запит на зустріч','Зустріч із командою','Пробний офіс'][i])
  const rev=await save(e)
  assert.equal((await simulate(rev,sample)).state,'completed')
  await post('note',{id:rev.id,revision:rev.revision,text:'Тестові обсяги. Порівняй два сценарії з різною конверсією.'})
  const event=async b=>(await send(owner,'/api/core/planning',{...b,requestId:id()},201)).id
  const nodeId=await event({action:'create_node',parentId:'core',title:'Пробний офіс'})
  const today=new Date().toISOString().slice(0,10)
  for(const [assigneeId,title] of [[amy.member,'Перевірити підказки для нового працівника'],[amy.member,'Випробувати воронку на 1 000 звернень'],[dev.member,'Зібрати відгуки про запуск']]){
    await event({action:'create_entry',kind:'task',title,assigneeId,nodeId,
      startDate:today,endDate:today,body:'DEMO · лише тестові дані',card:{blockers:[]}})
  }
  const personal=(await add('Помічник проєкту','tasks',{member:amy.member,kind:'employee'})).id
  const assignment=(await put('assign',{agent:personal,text:'Перевір мої завдання на сьогодні. Скільки з них ще відкриті?'})).id
  await put('group',{members:[reporter,roster,studio]})
  await perform(owner,{agent:roster,text:'Звір склад команди після двох приєднань'})
  if(agent)await add('Core','core',{id:'core',kind:'core',provider:'local'})
  const ready=await get(owner)
  assert(ready.agents.some(n=>n.kind==='core'&&n.available))
  assert((await get(amy)).requests.some(r=>r.id===assignment))
  await rule('member',amy.member,{...level,verified:true})
  const pair=async code=>{
    const seat=(await office.map()).devices.filter(d=>d.member===amy.member&&d.status==='pending'&&d.name==='Studio Mac')
    assert.equal(seat.length,1)
    assert.match(code,/^[a-f0-9]{12}$/)
    await manage({action:'approve',id:seat[0].id,code,rule:{...acl.native(),front:'focus'}})
  }
  return {a,owner,worker:amy.credentials,rev:rev.id,assignment,pair}
}
