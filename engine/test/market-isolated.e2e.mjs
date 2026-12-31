// A complete office can hide undeclared dependencies. Boot each app with
// only its hosts, not the entire product. Never use an existing installation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {desktop} from './desktop-fixture.mjs'
import {resolveSelection,selection,selectable,foundations} from '../../app/lib/package-catalog.ts'

for(const role of ['owner','buyer','finance','assistant'])if(!process.env.BOS_ROLE||process.env.BOS_ROLE===role){
  test('One install at a time · '+role,{timeout:780000},async t=>{
    const {p,base,a,owner,issues,staff}=await desktop(t,role,'apps',{width:1452,height:932})
    const office=base+'&desk=apps'
    const dir=process.env.BOS_EVIDENCE
    if(dir)mkdirSync(dir,{recursive:true})
    if(p!==staff)await staff.goto('about:blank')
    const read=body=>a.query('/api/bos/packages',{headers:{cookie:owner.cookie},body})
    const list=()=>p.locator('.wd-application [data-item]').evaluateAll(nodes=>nodes.map(el=>el.dataset.item))
    await p.locator('[data-item=profile]').first().waitFor()
    const complete=await list()
    const chosen=process.env.BOS_SAMPLE?.split(' ')??selectable
    const reviewed=[],bad=[]
    let revision=(await read()).data.revision
    for(const id of complete.filter(k=>chosen.includes(k))){
      await p.goto('about:blank')
      const pack=selection([],[id])
      const scope=[...resolveSelection(pack).apps,...foundations]
      const wanted=complete.filter(key=>scope.includes(key)).sort()
      const answer=await read({revision,password:a.input.password,packages:pack})
      assert.equal(answer.status,200)
      revision=answer.data.revision
      const start=issues.length
      try{
        await p.goto(office)
        await p.locator('[data-item=profile]').first().waitFor({timeout:6200})
        const actual=(await list()).sort()
        assert.deepEqual(actual,wanted)
        await p.locator('[data-item="'+id+'"]').first().click()
        await p.locator('[data-terminal-app],.orb-retry').first().waitFor({timeout:5500})
        await delay(460)
        const state=await p.evaluate(()=>{
          const host=document.querySelector('[data-terminal-app]')
          const el=host?.querySelector('.ym-inner')||host
          const alerts=Array.from(el?.querySelectorAll('[role=alert]')??[]).filter(n=>n.offsetWidth&&n.textContent?.trim())
          return {id:host?.dataset.page??'',overflow:el?el.scrollWidth-el.clientWidth:0,
            blocked:!!document.querySelector('.orb-retry'),short:!el?.innerText.trim()||el?.innerText.trim().length<5,
            alerts:alerts.map(n=>n.innerText.slice(0,120))}
        })
        if(id==='shiftReview'&&/^Немає даних Telnyx\..*Експорт призупинено\.$/.test(state.alerts[0]))state.alerts.shift()
        if(id==='zapier'&&state.alerts[0]==='Адміністратор має налаштувати домен для приймання заявок у CRM.')state.alerts.shift()
        if(state.id!==id||state.overflow>2||state.short||state.blocked||state.alerts.length||issues.length>start)
          throw Error(JSON.stringify(state))
        reviewed.push({id,apps:actual})
      }catch(e){
        const info={id,reason:e.message.slice(0,240),issues:issues.slice(start)}
        bad.push(info)
        console.log('Review',JSON.stringify(info))
        if(dir)await p.screenshot({path:join(dir,role+'-'+id+'.png')})
      }
      if(dir)writeFileSync(join(dir,'isolated-'+role+'.json'),JSON.stringify({complete,reviewed,bad},null,2))
    }
    console.log(role,reviewed.length,'ready',bad.length,'failed')
    assert.deepEqual(bad,[])
    assert.deepEqual(issues,[])
    if(!process.env.BOS_SAMPLE)assert.ok(reviewed.length>0)
  })
}
