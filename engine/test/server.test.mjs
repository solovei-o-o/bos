import test from 'node:test'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
import {brotliDecompressSync} from 'node:zlib'
test('A live HTTPS installation accepts hybrid TLS, isolates cookies, protects company policy and retains in-app work after restart',async t=>{
  const a=await tenant(t,{strictHybrid:true}),q=a.query
  await assert.rejects(q('/crm',{group:'X25519:prime256v1'}))
  const shell=await q('/crm',{group:'X25519MLKEM768'})
  assert.equal(shell.status,200)
  assert.match(shell.h['content-security-policy'],/frame-ancestors 'none'/)
  assert.match(shell.raw.toString(),/integrity="sha384-/)
  const revision=shell.raw.toString().match(/src="(\/assets\/bos-main-[\w-]+\.js)"/)[1]
  const wrapped=await q(revision,{headers:{'Accept-Encoding':'br'}})
  assert.equal(wrapped.h['content-encoding'],'br')
  assert.equal((await q(revision,{headers:{'Accept-Encoding':'br','If-None-Match':wrapped.h.etag}})).status,304)
  const current=await q(revision,{headers:{'accept-encoding':'br;q=0.000, gzip'}})
  assert.equal(current.h['content-encoding'],undefined)
  assert.match(current.h['cache-control'],/immutable/)
  assert.ok(wrapped.raw.length<current.raw.length*.6)
  assert.deepEqual(brotliDecompressSync(wrapped.raw),current.raw)
  assert.equal((await q(revision+'.br')).status,404)
  assert.equal((await q('/runtime/web.json')).status,404)
  // Vite can resolve only the public assets that ship in the signed kit.
  const signInStyles=(await q('/signin.css')).raw.toString()
  for(const lang of ['en','uk','ru','he']){
    const file='/ym-auth/apple-'+lang+'.png'
    assert.ok(signInStyles.includes(file))
    const button=await q(file)
    assert.equal(button.status,200)
    assert.match(button.h['content-type'],/^image\/png/)
    assert.equal(button.raw.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  }
  assert.match((await q('/app.css?v=wrong')).h['cache-control'],/no-cache/)
  assert.ok(!shell.h['content-security-policy'].includes('walletconnect'))
  const login='/api/leadgen/auth/login'
  const body={login:a.input.email,password:a.input.password}
  assert.equal((await q(login,{body,headers:{origin:'https://elsewhere.test'}})).status,403)
  const spoof={'oai-authenticated-user-email':a.input.email,'oai-authenticated-user-id':a.db.prepare('SELECT subject FROM lg_owner_chatgpt_identity').get().subject}
  assert.equal((await q('/api/leadgen/session',{headers:spoof})).status,401)
  assert.equal((await q('/api/bos/company',{headers:spoof})).status,401)
  assert.equal((await q('/api/leadgen/session',{headers:{Host:'other.test'}})).status,421)
  const selector={'X-CRM-Tab':'a'.repeat(32)}
  const ok=await q(login,{body,headers:selector})
  assert.equal(ok.status,200,ok.data?.code)
  assert.match(ok.h['set-cookie'][0],/Secure; HttpOnly;/)
  assert.equal((await q('/api/leadgen/session',{headers:{cookie:ok.cookie}})).status,401)
  const member=(path,data)=>q('/api/'+path,{headers:{cookie:ok.cookie,...selector},body:data})
  for(const path of ['leadgen/session','team/desk','team/portrait','team/assistant?operation=work','team/finance','team/payables','team/treasury','team/calendar?from=2026-12-13&to=2026-12-24','team/messages','bos/company']){
    const r=await member(path)
    assert.equal(r.status,200,path+' '+r.data?.code)
    assert.match(r.h['cache-control'],/no-store/)
  }
  const company=await member('bos/company')
  assert.equal(company.data.company,a.input.company)
  const doc={...company.data,principles:'Synthetic • security',charter:'TEST handbook',policies:'TEST privacy'}
  assert.equal((await member('bos/company',doc)).status,200)
  assert.equal((await member('bos/company',doc)).status,409)
  const send={action:'send',id:crypto.randomUUID(),body:'TEST synthetic team message',reply:null}
  const chat=await member('team/messages',send)
  assert.equal(chat.status,200,chat.data?.code)
  const args={action:'preview',id:crypto.randomUUID(),nonce:crypto.randomUUID(),source:'tasks',prompt:'TEST work',lang:'uk'}
  const work=await member('team/assistant?operation=work',args)
  assert.equal(work.status,200,work.data?.code)
  await a.stop()
  await a.start()
  assert.equal((await member('bos/company')).data.policies,doc.policies)
  assert.equal((await member('team/messages')).data.messages[0].body,send.body)
  assert.equal((await member('leadgen/auth/logout',{})).status,200)
  assert.equal((await member('team/desk')).status,401)
})

test('An optional wallet connector permits only the pairing services in browser policy',async t=>{
  const a=await tenant(t,{connectors:{TEAM_REOWN_PROJECT_ID:'ab'.repeat(16)}})
  const s=await a.query('/crm')
  const csp=s.h['content-security-policy']
  assert.match(csp,/wss:\/\/relay\.walletconnect\.org/)
  assert.match(csp,/frame-src 'self' blob: https:\/\/verify\.walletconnect\.com/)
  assert.ok(!/[ *]https:\*|unsafe-eval|\*\./.test(csp))
  assert.ok(!s.raw.includes('ab'.repeat(16)))
})
