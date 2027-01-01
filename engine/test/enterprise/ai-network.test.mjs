import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {execFileSync} from 'node:child_process'
import {createServer,request} from 'node:https'
import {connect} from 'node:net'
import {plan} from '../../dist/runtime/cluster/kube.mjs'
import {publicIp,enabled,endpoints,transport,relay} from '../../dist/runtime/cluster/models.mjs'
const config={version:1,namespace:'bos-test',origin:'https://test.example.org',tenant:crypto.randomUUID(),
  image:'registry.example.org/product/bos@sha256:'+'1'.repeat(64),pin:'a'.repeat(64),workers:3}
test('Kubernetes · model traffic requires explicit selection and a separate secretless service',()=>{
  assert.equal(plan(config).filter(x=>x.metadata.name==='bos-models').length,0)
  assert.deepEqual(enabled({}),[])
  for(const providers of [['https://example.test'],['openai','openai'],'anthropic',null])assert.throws(()=>plan({...config,providers}))
  const manifest=plan({...config,providers:['openrouter']})
  const get=(kind,name='bos-models')=>manifest.find(i=>i.kind===kind&&i.metadata.name===name).spec
  const pod=get('Deployment').template.spec
  assert.ok(pod.volumes.every(x=>x.emptyDir))
  assert.equal(pod.automountServiceAccountToken,false)
  assert.equal(pod.containers[0].securityContext.readOnlyRootFilesystem,true)
  assert.equal(pod.containers[0].env.find(e=>e.name==='BOS_CLUSTER_MODELS').value,'openrouter')
  assert.deepEqual(get('Service').ports,[{name:'openrouter',port:10443,targetPort:10443}])
  const policies=get('NetworkPolicy')
  assert.equal(policies.ingress[0].from[0].podSelector.matchLabels['app.kubernetes.io/component'],'office')
  assert.ok(policies.egress[1].to[0].ipBlock.except.includes('169.254.0.0/16'))
  for(const name of ['office','worker']){
    const rules=get('NetworkPolicy','bos-client-'+name)
    assert.equal(JSON.stringify(rules).includes('10443'),name==='office')
    assert.ok(!JSON.stringify(rules).includes('ipBlock'))
  }
  for(const ip of ['0.0.0.0','192.0.2.48','100.100.4.10','192.168.10.31','10.0.10.1','::1','localhost','169.254.169.254','127.25.0.2'])
    assert.equal(publicIp(ip),false)
  assert.equal(publicIp('1.1.1.1'),true)
  assert.equal(enabled({BOS_CLUSTER_MODELS:'openrouter,openai'}).length,2)
})
test('Cluster · HTTPS terminates at the selected model, with vendor validation and no redirects',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-airgap-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const host='model.example.test'
  const file=path=>join(dir,path)
  const make=args=>execFileSync('openssl',args,{cwd:dir,stdio:['ignore','pipe','pipe']})
  writeFileSync(file('test.cnf'),'[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN='+host+'\n[ext]\nsubjectAltName=DNS:'+host+'\nkeyUsage=digitalSignature, keyCertSign\nbasicConstraints=critical, CA:TRUE\n')
  make(['ecparam','-genkey','-name','prime256v1','-noout','-out','key'])
  make(['req','-new','-x509','-days','1','-config','test.cnf','-key','key','-out','cert'])
  const cert=readFileSync(file('cert')),key=readFileSync(file('key'))
  const heard=[]
  async function listen(server){
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    return server.address().port
  }
  const port=await listen(createServer({cert,key},(req,res)=>{
    heard.push([req.headers.host,req.socket.servername,req.url])
    if(req.url.endsWith('/key'))res.writeHead(302,{Location:'https://other.example.test/'})
    else res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':'ignored=1'})
    res.end(JSON.stringify({data:[]}))
  }))
  const fixture={...endpoints(['openrouter'])[0],host}
  const tunnel=await listen(relay(fixture,async name=>{
    assert.equal(name,host+'.')
    return [{address:'127.0.0.1'},{address:'1.1.1.1'}]
  },options=>{
    assert.equal(options.host,'1.1.1.1')
    assert.equal(options.port,443)
    // Only the local test fixture can be reached.
    return connect(port,'127.0.0.1')
  }))
  const via=(options,fn)=>{
    assert.equal(options.hostname,'bos-models')
    assert.equal(options.port,10443)
    return request({...options,hostname:'127.0.0.1',port:tunnel,ca:cert},fn)
  }
  const send=transport([fixture],via)
  const options={signal:AbortSignal.timeout(6000),method:'GET',headers:{}}
  const origin='https://'+host
  const ok=await send(origin+'/api/v1/models',options)
  assert.equal(ok.headers.get('set-cookie'),null)
  assert.deepEqual(await ok.json(),{data:[]})
  assert.deepEqual(await (await send(origin+'/api/v1/endpoints/zdr',options)).json(),{data:[]})
  const redirect=await send(origin+'/api/v1/key',options)
  assert.equal(redirect.status,302)
  assert.equal(redirect.headers.get('location'),null)
  await redirect.body.cancel()
  await assert.rejects(transport([{...fixture,host:'wrong.example.test'}],via)('https://wrong.example.test/api/v1/models',options),
    e=>e.code==='ERR_TLS_CERT_ALTNAME_INVALID')
  for(const url of ['https://other.example.test','https://qa@'+host+'/api/v1/key',origin+'/admin',origin+'/api/v1/key?extra=true'])
    await assert.rejects(send(url,options),/Unknown provider route/)
  assert.deepEqual(heard,[[host,host,'/api/v1/models'],[host,host,'/api/v1/endpoints/zdr'],[host,host,'/api/v1/key']])
})
