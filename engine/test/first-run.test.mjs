import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {modelAddress} from '../agents/model-address.mjs'
import {guide} from '../first-run/build.mjs'
import {makePlan} from '../first-run/commands.mjs'
const pin='b'.repeat(64)
const local={runner:'node',scope:'local',action:'new'}
const team={runner:'portable',scope:'lan',link:'direct',action:'new',ip:'10.0.5.17',host:'hq.firm.test'}
const plan=d=>makePlan(d,pin,modelAddress)
test('Self-contained installer has a pinned script and stylesheet and cannot submit the form',()=>{
  const text=guide('10.0.0',pin)
  for(const [,part] of text.matchAll(/<(?:script|style)>([\s\S]+?)<\/(?:script|style)>/g)){
    const digest=createHash('sha256').update(part).digest('base64')
    assert.ok(text.includes("'sha256-"+digest+"'"))
  }
  assert.ok(text.includes("default-src 'none'")&&text.includes("form-action 'none'"))
  assert.doesNotMatch(text,/localStorage|sessionStorage|document\.cookie|\bfetch\(|src="https:/)
  assert.throws(()=>guide('10.0.0','c'))
})
test('Both forms of distribution produce the same guarded new office, restart and diagnostic steps',()=>{
  for(const deploy of [local,team,{...team,link:'proxy'}]){
    for(const action of ['new','start','check-web','doctor'])for(const runner of ['node','portable']){
      const {command,invalid}=plan({...deploy,runner,action})
      assert.deepEqual(invalid,[])
      assert.equal(spawnSync('bash',['-n'],{input:command}).status,0)
      const lan=deploy.scope==='lan'
      assert.equal(command.includes('/.bos-company"'),lan)
      assert.equal(command.includes('/.bos-local"'),!lan)
      assert.ok(command.includes('BOS_BIND='+(lan&&deploy.link==='direct'?'10.0.5.17':'127.0.0.1')))
      assert.ok(command.includes(runner==='node'?'node verify.mjs --pin':'bash ./bos verify'))
      assert.ok(command.endsWith(' '+(action==='new'?'start':action)+'\n)'))
      assert.equal(command.includes(' setup\n'),action==='new')
      assert.doesNotMatch(command,/sudo|curl|wget|rejectUnauthorized|\.bos-office/)
    }
  }
  assert.equal(plan({...local,action:'start',home:'.bos-office'}).display,'~/.bos-office')
  assert.equal(plan({...local,action:'doctor',home:'custom'}).display,'$BOS_HOME')
})
test('Shell interpolation is limited to accepted hostnames, RFC1918 addresses and literal model IDs',()=>{
  const wrong=[
    ...['example.org','office.example.com','0.0.0.0','token@company.test','office.host:443','office.h;echo','office.test/path','host.test\npwd','x.localhost','-name.test'].map(host=>({host})),
    ...['8.8.8.8','0.0.0.0','192.168.01.4','192.168.2.399','127.0.0.1','172.32.0.5','10.1.1.5; :'].map(ip=>({ip})),
    ...['a/b&&c','https://q','ops\nid','x$(date)','"\t','-e'].map(model=>({withModel:true,model,port:'8090'})),
    ...['8443','80','100000','2000;id'].map(port=>({withModel:true,link:'proxy',model:'office',port}))
  ]
  for(const data of wrong) assert.equal(plan({...team,...data}).command,undefined,JSON.stringify(data))
  assert.throws(()=>plan({...local,action:'start',home:'../../private'}))
  assert.throws(()=>plan({...local,runner:'wget'}))
  assert.equal(plan({...local,model:'small',withModel:true,port:'8864'}).invalid[0],'port')
  const good=plan({...team,privateCA:true,withModel:true,model:'qa/office+small:4a',port:'8910'})
  assert.match(good.command,/BOS_LOCAL_MODEL=qa\/office\+small:4a BOS_LOCAL_PORT=8910/)
  assert.match(good.command,/NODE_EXTRA_CA_CERTS=/)
})
test('Selected packages can only become filenames in the signed kit',()=>{
  const files=['Apps/bOS-chat.bos.json','Connectors/bOS-bookstack.bos.json']
  for(const base of [local,team]){
    const v=plan({...base,packages:files}).command
    const baseDir=(base===team?'workspace/':'')+'instructions/Packages/'
    assert.ok(v.includes(' setup --packages '+files.map(f=>baseDir+f).join(' ')+'\n'))
    assert.ok(!plan({...base,packages:files,action:'start'}).command.includes('--packages'))
    for(const bad of ['Apps/bOS-chat.bos.json\n','Apps/bOS-../a.bos.json','Apps/bOS-a b.bos.json','./test','pack.json',false]){
      assert.throws(()=>plan({...base,packages:[bad]}))
    }
  }
})
