// Release QA only. Gitea runs in its own empty home on loopback. The server
// client checks its host name against a temporary CA, with no external DNS.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync,spawn} from 'node:child_process'
import {writeFileSync as put,readFileSync as read,mkdirSync,rmSync,mkdtempSync} from 'node:fs'
import {once} from 'node:events'
import {request} from 'node:https'
import {createServer} from 'node:net'
import {randomBytes,createHash} from 'node:crypto'
import {tmpdir,userInfo} from 'node:os'
import {desktop} from './desktop-fixture.mjs'
import {publicGet} from '../dist/runtime/market/transport.mjs'
import {inspectService} from '../dist/runtime/market/services.mjs'
import {isAbsolute} from 'node:path'
const {BOS_EVIDENCE:out,BOS_TEST_GITEA:GT,BOS_TEST_GITEA_SHA256:expected}=process.env
test('Real Gitea · owner installs only the repository adapter, verifies a private repository and disconnects', {timeout:140000},async t=>{
  assert.ok(GT&&isAbsolute(GT)&&/^[a-f0-9]{64}$/.test(expected),'Set BOS_TEST_GITEA and BOS_TEST_GITEA_SHA256')
  assert.equal(createHash('sha256').update(read(GT)).digest('hex'),expected)
  const root=mkdtempSync(tmpdir()+'/bos-gitea-')
  const home=root+'/home'
  mkdirSync(home);mkdirSync(root+'/custom/conf',{recursive:true})
  const host='code.firm.example.org', ip='10.24.0.2', name='demoops'
  const server=createServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const {port}=server.address()
  await new Promise(resolve=>server.close(resolve))
  const config=root+'/custom/conf/app.ini'
  const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',USER:userInfo().username,HOME:home,LOGNAME:userInfo().username,GITEA_CUSTOM:root+'/custom',GITEA_WORK_DIR:root,GIT_CONFIG_GLOBAL:home+'/.gitconfig',GIT_CONFIG_NOSYSTEM:'1',LANG:'en_US.UTF-8'}
  const run=(...args)=>execFileSync(GT,['-w',root,'-c',config,...args],{env,cwd:root,timeout:30000,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  const rand=()=>randomBytes(42).toString('base64url')
  let service,stderr=''
  try{
    put(config,[
      'APP_NAME = Local bOS connector test','RUN_MODE = prod','RUN_USER = '+env.USER,
      '[database]','DB_TYPE = sqlite3','PATH = '+root+'/gitea.db',
      '[log]','MODE = console','LEVEL = Error',
      '[mailer]','ENABLED = false',
      '[server]','PROTOCOL = https','DOMAIN = '+host,'HTTP_ADDR = 127.0.0.1','HTTP_PORT = '+port,
      'ROOT_URL = https://'+host+':'+port+'/','DISABLE_SSH = true','START_SSH_SERVER = false',
      'APP_DATA_PATH = '+root+'/data','OFFLINE_MODE = true','CERT_FILE = '+root+'/server.crt','KEY_FILE = '+root+'/server.key',
      '[repository]','ROOT = '+root+'/repos','DISABLED_REPO_UNITS = repo.actions',
      '[actions]','ENABLED = false',
      '[picture]','DISABLE_GRAVATAR = true','ENABLE_FEDERATED_AVATAR = false',
      '[service]','DISABLE_REGISTRATION = true','REQUIRE_SIGNIN_VIEW = true','ENABLE_NOTIFY_MAIL = false',
      '[cron]','ENABLED = false','[security]','INSTALL_LOCK = true','SECRET_KEY = '+rand(),'INTERNAL_TOKEN = '+rand(),
      '[oauth2]','JWT_SECRET = '+rand(),''
    ].join('\n'),{mode:0o600})
    put(root+'/openssl.cnf','[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN='+host+'\n[ext]\nsubjectAltName=DNS:'+host+'\nkeyUsage=digitalSignature, keyCertSign\nbasicConstraints=critical, CA:TRUE\n')
    execFileSync('/usr/bin/openssl',['ecparam','-genkey','-name','prime256v1','-noout','-out','server.key'],{env,cwd:root,stdio:['ignore','pipe','pipe']})
    execFileSync('/usr/bin/openssl',['req','-new','-x509','-days','1','-config',root+'/openssl.cnf','-key','server.key','-out','server.crt'],{env,cwd:root,stdio:['ignore','pipe','pipe']})
    const ca=read(root+'/server.crt')
    console.log(run('--version'))
    run('migrate')
    run('admin','user','create','--username',name,'--email','qa@example.org','--random-password','--random-password-length','32','--must-change-password=false')
    const grant=(label,level)=>run('admin','user','generate-access-token','--username',name,'--token-name',label,'--scopes',level==='write'?'write:repository,write:user':level+':repository','--raw').split(/\s+/).pop()
    const seed=grant('fixture','write'), proof=grant('verification','read')
    assert.ok(seed.length>24&&proof.length>24&&seed!==proof)
    service=spawn(GT,['-w',root,'-c',config,'web'],{env,cwd:root,stdio:['ignore','pipe','pipe']})
    for(const io of [service.stdout,service.stderr])io.on('data',s=>{stderr+=s.toString().slice(-800)})
    const toLocal=opt=>({...opt,hostname:'127.0.0.1',port,servername:host,rejectUnauthorized:true,ca})
    function setup(method,path,data){
      const body=data?Buffer.from(JSON.stringify(data)):null
      return new Promise((ok,no)=>{
        const headers={host:host+':'+port,authorization:'token '+seed,...body?{'content-type':'application/json','content-length':body.length}:{}}
        const op=request(toLocal({method,path,headers,agent:false,signal:AbortSignal.timeout(6000)}),res=>{
          const bytes=[]
          res.on('data',b=>bytes.push(b))
          res.on('end',()=>{let doc
            try{doc=JSON.parse(Buffer.concat(bytes))}catch{}
            ok({code:res.statusCode,doc})
          })
        })
        op.on('error',no)
        op.end(body)
      })
    }
    const start=Date.now()
    for(;;){
      try{
        const res=await setup('GET','/api/v1/version')
        assert.equal(res.code,200);console.log('Version',res.doc.version)
        break
      }catch(err){
        if(!['ECONNREFUSED','ECONNRESET'].includes(err.code)||service.exitCode!==null||stderr.includes('Failed to start server')||Date.now()-start>20000)throw err
        await new Promise(ok=>setTimeout(ok,140))
      }
    }
    const repo=name+'/bos-synthetic', path='/api/v1/repos/'+repo
    const seeded=await setup('POST','/api/v1/user/repos',{name:'bos-synthetic',private:true,auto_init:true,description:'SYNTHETIC_OFFICE_PRIVATE'})
    assert.equal(seeded.code,201)
    assert.equal(seeded.doc.private,true)
    console.log('Private fixture seeded')
    const invalid=randomBytes(20).toString('hex')
    let denied
    const checkDenied=publicGet(()=>assert.fail(),(opt,done)=>{
      assert.equal(opt.hostname,ip)
      assert.equal(opt.path,path)
      assert.equal(opt.method,'GET')
      assert.equal(opt.servername,host)
      assert.equal(opt.rejectUnauthorized,true)
      assert.ok(opt.headers.authorization==='token '+invalid)
      return request(toLocal(opt),res=>{denied=res.statusCode;done(res)})
    },{host,ipv4:ip})
    assert.equal(await inspectService('gitea',{server:host,record:repo,accessKey:invalid},checkDenied),null)
    assert.ok([401,403,404].includes(denied))
    console.log('Private record unavailable without a valid token',denied)
    const {p,base,issues,a,owner}=await desktop(t,'owner','connectors',{width:1450,height:910})
    let reads=0
    const net=(opt,done)=>{
      assert.equal(opt.hostname,ip);assert.equal(opt.method,'GET');assert.equal(opt.servername,host);assert.equal(opt.path,path)
      assert.ok(opt.headers.authorization==='token '+proof)
      assert.equal(opt.rejectUnauthorized,true)
      reads++
      return request(toLocal(opt),done)
    }
    put(root+'/private.json',JSON.stringify({gitea:{host,ipv4:ip}}),{mode:0o600})
    a.current.inventory.loadPrivate(root+'/private.json')
    a.current.serviceFetch=publicGet(()=>assert.fail(),net,{host,ipv4:ip})
    const click=sel=>p.locator(sel).first().click()
    const wait=sel=>p.locator(sel).first().waitFor()
    const field=key=>p.locator('input[name='+key+']')
    const receipt=async()=>{
      const answer=await a.query('/api/bos/connectors',{headers:{cookie:owner.cookie}})
      assert.equal(answer.status,200)
      for(const value of [host,ip,proof,seed,repo,'SYNTHETIC_OFFICE_PRIVATE'])assert.ok(!answer.raw.includes(value))
      return answer.data.providers.find(q=>q.id==='gitea')
    }
    await click('[data-packages=connectors]')
    await click('[data-addon=gitea] [role=checkbox]')
    await click('[data-review]')
    await p.locator('.xpk-password input').fill(a.input.password)
    await click('[data-confirm]')
    await wait('form [data-scope=gitea]')
    assert.equal(reads,0)
    await field('server').fill(host)
    await field('record').fill(repo)
    await field('accessKey').fill(proof)
    const apply=async op=>{
      await field('proof').fill(a.input.password)
      await click('[data-bl='+op+']')
      await wait('.bl-success')
    }
    await apply('save')
    assert.equal(reads,1)
    const first=await receipt()
    assert.equal(first.checked.metric.value,new Date(seeded.doc.updated_at).toISOString())
    console.log('Verified first timestamp through the installed service',first.checked.metric.value)
    await click('[data-service=gitea]')
    await wait('[data-service-verified=gitea]')
    assert.equal(await field('accessKey').inputValue(),'')
    if(out)await p.screenshot({path:out+'/gitea-check.png'})
    const patch=await setup('POST',path+'/contents/check.txt',{content:Buffer.from('SYNTHETIC_OFFICE_PRIVATE_UPDATED').toString('base64'),message:'Synthetic automation test'})
    console.log('Second revision status',patch.code)
    assert.equal(patch.code,201)
    let changed
    for(let i=0;i<32;i++){
      changed=await setup('GET',path)
      assert.equal(changed.code,200)
      if(Date.parse(changed.doc.updated_at)>Date.parse(seeded.doc.updated_at))break
      await new Promise(resolve=>setTimeout(resolve,250))
    }
    console.log('Server recorded timestamp',changed.doc.updated_at)
    await apply('verify')
    assert.equal(reads,2)
    const next=await receipt()
    assert.equal(next.checked.metric.value,new Date(changed.doc.updated_at).toISOString())
    assert.notEqual(next.checked.metric.value,first.checked.metric.value)
    assert.deepEqual(next.checked.prior.metric,first.checked.metric)
    console.log('Verified changed and previous readings',next.checked.metric.value)
    await p.goto(base+'&desk=dashboards');await click('[data-option=overview]');await wait('[data-receipt=gitea]')
    assert.equal(reads,2)
    const stamps=p.locator('[data-receipt=gitea] time')
    assert.equal(await stamps.count(),2)
    for(const [index,date] of [next.checked.at,next.checked.prior.at].entries()){
      assert.equal(await stamps.nth(index).getAttribute('datetime'),date)
      assert.ok(await stamps.nth(index).isVisible())
    }
    assert.ok(!(await p.locator('body').innerText()).includes('SYNTHETIC_OFFICE_PRIVATE'))
    if(out)await p.screenshot({path:out+'/gitea-dashboard.png'})
    await click('[data-receipt=gitea]');await wait('[data-service-verified=gitea]')
    await click('[data-bl=toggle]');await apply('save')
    assert.equal((await receipt()).configured,false)
    assert.equal(reads,2)
    assert.deepEqual(issues,[])
    console.log('Two authenticated reads, no requests on load, removed.')
  }catch(err){
    // No headers, CLI output, passwords, home data or secret fields in test logs.
    const line=err.stack?.match(/market-gitea\.mjs:(\d+)/)?.[1]
    throw Error('Gitea QA incomplete at line '+(line||'?')+' · '+(err.code||err.name))
  }finally{
    if(service&&service.exitCode===null&&service.signalCode===null){service.kill('SIGTERM');await once(service,'exit')}
    rmSync(root,{recursive:true,force:true})
  }
})
