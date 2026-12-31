import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {Safe} from '../../dist/runtime/secure.mjs'
import {encode,decode} from '../../dist/runtime/cluster/recovery.mjs'
import {box} from '../../dist/runtime/cluster/network.mjs'
import {namespace,plan,credentials,maintenance,validate} from '../../dist/runtime/cluster/kube.mjs'
const key=()=>randomBytes(32).toString('hex')
const o={version:1,namespace:'bos-test',origin:'https://test.example.org',tenant:randomUUID(),
  image:'registry.example.org/product/bos@sha256:'+key(),pin:key(),workers:3}
test('Kubernetes · immutable images, private services, namespaced deny-by-default, no role token',()=>{
  const items=plan(o)
  assert.equal(namespace(o).metadata.labels['pod-security.kubernetes.io/enforce'],'restricted')
  assert.ok(items.every(r=>r.metadata.namespace===o.namespace))
  for(const kind of ['Ingress','Secret','ClusterRole','ServiceAccount','Job','ClusterRoleBinding'])
    assert.ok(!items.some(r=>r.kind===kind))
  assert.equal(items.filter(x=>x.kind==='Service'&&x.spec.type==='ClusterIP').length,5)
  const policy=items.find(r=>r.metadata.name==='bos-default-deny')
  assert.deepEqual(policy.spec,{podSelector:{matchLabels:{}},policyTypes:['Ingress','Egress']})
  const pods=items.filter(x=>x.spec?.template)
  assert.equal(pods.length,4)
  for(const row of [...pods.map(x=>x.spec.template),maintenance(o)]){
    assert.equal(row.spec.automountServiceAccountToken,false)
    assert.equal(row.spec.securityContext.runAsNonRoot,true)
    for(const c of [...row.spec.initContainers??[],...row.spec.containers]){
      assert.match(c.image,/@sha256:[0-9a-f]{64}$/)
      assert.equal(c.securityContext.readOnlyRootFilesystem,true)
      assert.equal(c.securityContext.allowPrivilegeEscalation,false)
      assert.deepEqual(c.securityContext.capabilities.drop,['ALL'])
    }
  }
  assert.equal(pods.find(x=>x.metadata.name==='bos-office').spec.replicas,1)
  assert.equal(pods.find(x=>x.metadata.name==='bos-worker').spec.replicas,3)
  for(const r of pods.filter(x=>x.kind==='StatefulSet'))assert.equal(r.spec.persistentVolumeClaimRetentionPolicy.whenDeleted,'Retain')
  for(const e of [{image:'bos:latest'},{namespace:'default'},{namespace:'kube-system'},
    {origin:'https://127.0.0.1'},{origin:o.origin+'/a'},{workers:0},{workers:50},{pin:'bad'}])assert.throws(()=>validate({...o,...e}))
})
test('Kubernetes · worker can never read the office, admin, backup, web TLS or PostgreSQL API keys',()=>{
  const keys=Object.fromEntries('master pgApi pgRunner redisApi redisRunner jobs storage admin key cert pgKey pgCert redisKey redisCert archive ca'.split(' ').map(k=>[k,key()]))
  const first={company:'Test',email:'qa@example.test',password:key()}
  const secrets=credentials(o,keys,first)
  const secret=name=>secrets.find(x=>x.metadata.name===name).data
  assert.ok(secrets.every(r=>r.immutable&&r.metadata.namespace===o.namespace))
  assert.equal(credentials(o,keys).length,secrets.length-1)
  const worker=plan(o).find(x=>x.metadata.name==='bos-worker')
  assert.deepEqual(worker.spec.template.spec.volumes.map(x=>x.secret?.secretName).filter(Boolean),['bos-runner'])
  assert.deepEqual(Object.keys(secret('bos-runner')).sort(),['ca.crt','jobs','postgres','redis','tenant'])
  assert.notEqual(secret('bos-api').postgres,secret('bos-runner').postgres)
  assert.notEqual(secret('bos-api').redis,secret('bos-runner').redis)
  assert.ok(!JSON.stringify(plan(o)).includes(first.password))
  const acl=Buffer.from(secret('bos-redis').acl,'base64').toString()
  assert.ok(acl.includes('default off')&&!acl.includes(keys.redisApi)&&!acl.includes(keys.redisRunner))
  assert.match(acl,/runner .* -@all \+ping \+blpop/)
})
test('Cluster · store, purpose, revision and company isolation',()=>{
  const root=randomBytes(32)
  const a=box(Buffer.from(root),'tenant/api')
  const b=box(Buffer.from(root),'tenant/jobs')
  const value={label:'SYNTHETIC TEST',unit:79},item=a.seal('record/1',value)
  assert.deepEqual(a.open('record/1',item),value)
  assert.throws(()=>a.open('record/2',item))
  assert.throws(()=>b.open('record/1',item))
  item[30]^=1
  assert.throws(()=>a.open('record/1',item))
  a.close();b.close()
})
test('Cluster · streamed database backup is ordered, complete and authenticated',async()=>{
  const key=new Safe(randomBytes(32),o.tenant,'recovery')
  const stream=async s=>Buffer.concat(await Array.fromAsync(s))
  const raw=randomBytes(700000)
  const enc=await stream(encode([raw.subarray(0,200),raw.subarray(200)],key))
  assert.deepEqual(await stream(decode([enc.subarray(0,3),enc.subarray(3)],key)),raw)
  for(const v of [enc.subarray(0,-1),enc.subarray(0,enc.readUInt32BE()+4),Buffer.concat([enc,enc])])
    await assert.rejects(stream(decode([v],key)))
  enc[110]^=1
  await assert.rejects(stream(decode([enc],key)))
  key.close()
})

test('Kubernetes · staged TLS changes rotate every client and server mount, preserve data keys and reject stale profiles',async()=>{
  const {installed}=await import('../../dist/runtime/cluster/control.mjs')
  const {tlsNames,keyName}=await import('../../dist/runtime/cluster/kube.mjs')
  const edition={...o,certId:key().slice(0,16)}
  for(const certId of ['bad','0'.repeat(15),'0'.repeat(17),[edition.certId],null])
    assert.throws(()=>plan({...o,certId}))
  const keys=Object.fromEntries('master pgApi pgRunner redisApi redisRunner jobs storage admin key cert pgKey pgCert redisKey redisCert archive ca'.split(' ').map(k=>[k,key()]))
  const newer={...keys,ca:key(),pgCert:key(),pgKey:key(),redisCert:key(),redisKey:key()}
  const next=credentials(edition,newer,undefined,true)
  const prior=credentials(o,keys)
  const m=plan(edition).flatMap(x=>x.spec?.template?.spec?.volumes?.filter(r=>r.secret&&!r.secret.optional).map(r=>r.secret.secretName)??[])
  assert.deepEqual(m.sort(),tlsNames.map(n=>keyName(edition,n)).sort())
  assert(next.every(i=>i.immutable&&(m.includes(i.metadata.name)||i.metadata.name==='bos-recovery')))
  assert(!prior.some(i=>m.includes(i.metadata.name)))
  assert(!JSON.stringify(plan(edition)).includes(newer.ca))
  const config=(all,tag,kind)=>all.find(s=>s.metadata.name===keyName(tag,'bos-'+kind)).data
  const old=config(prior,o,'api'),rotated=config(next,edition,'api')
  assert.notEqual(old['ca.crt'],rotated['ca.crt'])
  for(const value of ['tenant','storage','jobs','postgres','redis'])assert.equal(old[value],rotated[value])
  const fake={checkOffice(){},lookup(name){return keyName(edition,name.split('/').pop())}}
  installed(fake,edition)
  assert.throws(()=>installed(fake,o),/current office/)
  const mid={...fake,lookup(name){return name==='statefulset/bos-office'?'bos-office':keyName(edition,'bos-pg')}}
  assert.throws(()=>installed(mid,o),/pending certificate/)
  installed(mid,o,edition)
})

test('Kubernetes · restore can use a dedicated registry through stdin without copying unrelated credentials',async t=>{
  const {pullCredential}=await import('../../dist/runtime/cluster/control.mjs')
  const {join}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const {mkdtempSync,writeFileSync,rmSync,chmodSync}=await import('node:fs')
  const root=mkdtempSync(join(tmpdir(),'bos-registry-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const file=join(root,'config.json')
  const options={...o,pullSecret:'registry-read'}
  const auth=Buffer.from('synthetic:password').toString('base64')
  writeFileSync(file,JSON.stringify({auths:{'registry.example.org':{auth},'other.example.test':{auth:'excluded'}},credsStore:'ignored'}),{mode:0o600})
  assert.equal(pullCredential(o,file),null)
  assert.equal(pullCredential(options,''),null)
  const result=pullCredential(options,file)
  assert.equal(result.immutable,true)
  assert.equal(result.metadata.name,options.pullSecret)
  assert.equal(result.metadata.namespace,options.namespace)
  const config=JSON.parse(Buffer.from(result.data['.dockerconfigjson'],'base64'))
  assert.deepEqual(config,{auths:{'registry.example.org':{auth}}})
  assert.throws(()=>pullCredential({...options,image:'another.example.test/product/app@sha256:'+key()},file))
  assert.throws(()=>validate({...options,pullSecret:'bos-recovery'}))
  chmodSync(file,0o644)
  assert.throws(()=>pullCredential(options,file))
  const list=plan(options)
  assert.ok(!JSON.stringify(list).includes(auth))
  for(const item of list.filter(x=>x.spec?.template?.spec)){
    const role=item.metadata.name
    assert.deepEqual(item.spec.template.spec.imagePullSecrets,['bos-pg','bos-redis'].includes(role)?undefined:[{name:'registry-read'}])
  }
})
