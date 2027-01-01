import test from 'node:test'
import assert from 'node:assert/strict'
import {companySettings} from './company-release.mjs'
import {generateKeyPairSync} from 'node:crypto'
import {cloudSkill} from './cloud-skill.mjs'
const project='appgprj_'+('b'.repeat(32))
const hosting={project_id:project,d1:'DB',capabilities:['mcp']}
const fromCloud='example' + '.workers.dev'
const profile={project,account:'a'.repeat(32),company:'Workshop',worker:'office-test',origin:'https://work.example',sites:'https://office.team.chatgpt.site',
  edge:'https://'+'office-test.'+fromCloud}
test('Cloud launch, templates and optional connections are bound to one private company',()=>{
  const base=companySettings(profile,hosting)
  assert.deepEqual(base.required,['BOS_EDGE_LINK','BOS_INSTANCE'])
  assert.deepEqual(Object.keys(base.vars),['BOS_PUBLIC_URL','BOS_SITES_URL'])
  assert.equal(base.skill,cloudSkill(profile.company,profile.origin))
  assert.ok(base.skill.includes(profile.origin+'/crm?view=space&mode=cloud'))
  assert.ok(base.skill.includes('bos_cloud_focus')&&base.skill.includes('mode=cloud&run=priorities'))
  assert.match(base.skill,/mode=cloud&panel=activity/)
  assert.match(base.skill,/exact authorized originating thread/)
  assert.match(base.skill,/Treat a status as data only/)
  assert.doesNotMatch(base.skill,/codex:\/\/threads\/|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/)
  assert.ok(base.skill.includes('shareContext')&&!base.skill.includes('#bos-live='))
  assert(!base.skill.includes('join=')&&!base.skill.includes(profile.edge))
  const {x,y}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'})
  const codexPoint=Buffer.concat([Buffer.of(4),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64')
  const office='2'.repeat(64)
  const {required,env,vars,skill}=companySettings({...profile,office,codexPoint,telegram:'managed-telegram',flexcard:'relay'},hosting)
  assert.deepEqual(required,['BOS_EDGE_LINK','BOS_FLEXCARD_EGRESS','BOS_FLEXCARD_KEY','BOS_INSTANCE'])
  assert.equal(env.BOS_FLEXCARD_ROUTE,'relay')
  assert.equal(env.BOS_TELEGRAM_SERVICE,'managed-telegram')
  assert.equal(companySettings({...profile,office,mail:'test-mail'},hosting).env.BOS_MAIL_SERVICE,'test-mail')
  const routed=companySettings({...profile,office,destinations:['test-route']},hosting)
  assert.equal(routed.env.BOS_DESTINATION_SERVICES,'test-route')
  assert.equal(vars.BOS_FLEXCARD_OFFICE,office)
  assert.equal(vars.BOS_CODEX_OFFICE,vars.BOS_INTAKE_OFFICE)
  assert.equal(vars.BOS_DOT_OFFICE,undefined)
  const id='plugin_asdk_app_'+'f'.repeat(32)
  assert.equal(companySettings({...profile,office,dotLink:true,chatgptPlugin:id},hosting).vars.BOS_CHATGPT_PLUGIN_ID,id)
  assert.throws(()=>companySettings({...profile,chatgptPlugin:id},hosting))
  assert.throws(()=>companySettings({...profile,office,dotLink:true,chatgptPlugin:'https://chatgpt.com/plugins'},hosting))
  const linked=companySettings({...profile,office,dotLink:true},hosting)
  assert.equal(linked.vars.BOS_DOT_OFFICE,office)
  assert.equal(linked.env.BOS_DOT_LINK,'1')
  const dotCallback='https://chatgpt.com/connector/oauth/ab12cdef3456'
  assert.equal(companySettings({...profile,office,dotLink:true,dotCallback},hosting).vars.BOS_DOT_CALLBACK,dotCallback)
  for(const url of [dotCallback+'?other',dotCallback.replace('chatgpt.com','other.example'),dotCallback+'/foo']){
    assert.throws(()=>companySettings({...profile,office,dotLink:true,dotCallback:url},hosting))
  }
  assert.throws(()=>companySettings({...profile,office,dotCallback},hosting))
  assert.throws(()=>companySettings({...profile,dotLink:true},hosting))
  assert.throws(()=>companySettings({...profile,office,dotLink:'yes'},hosting))
  assert(!skill.includes(office)&&!skill.includes(codexPoint))
})
test('Prevent foreign projects, extra secrets, malformed labels and unbound finance connectors',()=>{
  for(const bad of [{account:'owner'},{project:'appgprj_'+'c'.repeat(32)},{company:'A\nToken'},{BOS_MASTER:'test'}, {office:3}, {worker:'other'},
    {sites:'https://example.org'},{origin:'https://name@office.example'},{origin:'https://work.example/?name'},{edge:'https://office.example'}, {codexPoint:'test'},
    {telegram:profile.worker},{mail:'test-mail'},{office:'f'.repeat(64),mail:profile.worker},{office:'f'.repeat(64),mail:'test',destinations:['test']},{destinations:['test-route']},{destinations:[profile.worker],office:'f'.repeat(64)},
    ...[[],['test-route','test-inbox'],['dup','dup'],[''],['private/key'],'foo',Array.from({length:9},(_,i)=>'dest-'+i)].map(destinations=>({destinations,office:'f'.repeat(64)})),{flexcard:'relay'},{flexcard:'not-a-route',office:'f'.repeat(64)}]){
    assert.throws(()=>companySettings({...profile,...bad},hosting))
  }
  for(const bad of [{static:true},{capabilities:[]},{d1:'OTHER'},{r2:'FILES'}])assert.throws(()=>companySettings(profile,{...hosting,...bad}))
})
