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
  assert.ok(base.skill.includes(profile.origin+'/crm?view=plan&companion=codex'))
  assert(!base.skill.includes('join=')&&!base.skill.includes(profile.edge))
  const {x,y}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'})
  const codexPoint=Buffer.concat([Buffer.of(4),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64')
  const office='2'.repeat(64)
  const {required,env,vars,skill}=companySettings({...profile,office,codexPoint,telegram:'managed-telegram',flexcard:'relay'},hosting)
  assert.deepEqual(required,['BOS_EDGE_LINK','BOS_FLEXCARD_EGRESS','BOS_FLEXCARD_KEY','BOS_INSTANCE'])
  assert.equal(env.BOS_FLEXCARD_ROUTE,'relay')
  assert.equal(env.BOS_TELEGRAM_SERVICE,'managed-telegram')
  assert.equal(vars.BOS_FLEXCARD_OFFICE,office)
  assert.equal(vars.BOS_CODEX_OFFICE,vars.BOS_INTAKE_OFFICE)
  assert(!skill.includes(office)&&!skill.includes(codexPoint))
})
test('Prevent foreign projects, extra secrets, malformed labels and unbound finance connectors',()=>{
  for(const bad of [{account:'owner'},{project:'appgprj_'+'c'.repeat(32)},{company:'A\nToken'},{BOS_MASTER:'test'}, {office:3}, {worker:'other'},
    {sites:'https://example.org'},{origin:'https://name@office.example'},{origin:'https://work.example/?name'},{edge:'https://office.example'}, {codexPoint:'test'},
    {telegram:profile.worker},{flexcard:'relay'},{flexcard:'not-a-route',office:'f'.repeat(64)}]){
    assert.throws(()=>companySettings({...profile,...bad},hosting))
  }
  for(const bad of [{static:true},{capabilities:[]},{d1:'OTHER'},{r2:'FILES'}])assert.throws(()=>companySettings(profile,{...hosting,...bad}))
})
