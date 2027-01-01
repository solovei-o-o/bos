import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './service-browser.mjs'

export async function desktop(t,role='owner',path='connectors',size={width:1536,height:1024},timezone,{sameBrowser=false}={}){
  const ctx=await fixture(t,{config:false,timezone})
  const {a,owner,staff,page}=ctx
  const p=role==='owner'?staff:await page(false,sameBrowser?staff.context():undefined)
  const cmd=async (body,claim=false)=>{
    const x=await a.query(claim?'/api/bos/crew-join':'/api/bos/crew',{headers:claim?{}:{cookie:owner.cookie},body})
    assert.equal(x.status,200,x.data?.code)
    return x.data
  }
  if(role!=='owner'){
    const track=role==='buyer'?(process.env.BOS_TEST_CHANNEL||'meta'):role
    const {project,source}=(await cmd()).options.find(o=>o.track===track)
    const login=role+'@example.test',password=randomUUID()
    const {id,link}=await cmd({action:'invite',login,track,name:'TEST '+role,project,source})
    const {code}=await cmd({action:'claim',login,password,token:new URL(link).hash.slice(1)},true)
    await cmd({action:'activate',code,id})
    await p.goto(a.origin+(sameBrowser?'/crm?staffLogin=1':'/crm'))
    await p.locator('input[name=login]').fill(login)
    await p.locator('input[name=password]').fill(password)
    await p.locator('.sign-in-submit').click()
    await p.locator('.ym[data-page]').waitFor()
  }
  await p.setViewportSize(size)
  const base=a.origin+'/crm?view=space&mode=cloud&scene=orbit'
  await p.goto(base+'&desk='+path)
  await p.locator('[data-webdesk="'+path+'"]').waitFor()
  return {...ctx,p,base}
}
