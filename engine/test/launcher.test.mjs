import test from 'node:test'
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync,symlinkSync,statSync,chmodSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {clients,plan,target,registered,localQwen} from '../agents/run.mjs'

const origin='https://office.example.org'
const pin=Array(32).fill('FC').join(':')
const testdir=t=>{
  const dir=mkdtempSync(join(tmpdir(),'bOS cli тест '))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  return dir
}

test('Office addresses are exact and connection files contain no account secrets',t=>{
  const dir=testdir(t)
  const cfg={version:1,origin:'https://localhost:8864',pin}
  const file=join(dir,'connection.json')
  writeFileSync(file,JSON.stringify(cfg))
  assert.deepEqual(target(file),cfg)
  assert.deepEqual(target(origin),{version:1,origin,pin:'public'})
  for(const item of ['--help',origin+'/',origin+'/crm',origin+':8080',origin+'?debug',origin+'#token',
    'https://worker:pass@office.example.org','https://office.localhost',cfg.origin,'https://127.0.0.1','http://office.test'])
    assert.throws(()=>target(item))
  const link=join(dir,'redirect')
  symlinkSync(file,link)
  assert.throws(()=>target(link))
  for(const data of [{...cfg,token:'sensitive'},{...cfg,version:0},{...cfg,pin:'missing'},{...cfg,origin},{}]){
    writeFileSync(file,JSON.stringify(data))
    assert.throws(()=>target(file))
  }
  assert.throws(()=>plan('__proto__',cfg))
})

test('All client plans use stdio and can list the same tools locally with no office grant',()=>{
  let contract
  for(const id of Object.keys(clients)){
    const info=plan(id,target(origin))
    assert.deepEqual(info.args.slice(1),[id,origin,'public'])
    assert.equal(info.command,process.execPath)
    assert.ok(info.add.includes(info.command)&&info.add.includes(info.args[0]))
    const input=spawnSync(process.execPath,[join(import.meta.dirname,'../agents/run.mjs'),id,'test',origin],{
      env:{PATH:dirname(process.execPath)},timeout:8000,encoding:'utf8'
    })
    assert.equal(input.status,0,input.stderr)
    const result=JSON.parse(input.stdout)
    assert.ok(result.tools.includes('bos_pair')&&result.tools.includes('bos_my_day'))
    if(!contract)contract=result
    assert.deepEqual(result,contract)
  }
})

test('First start registers once, reuses only an exact profile, never imports service secrets and stops on tamper',t=>{
  const base=testdir(t)
  const bin=join(base,'bin'),profiles=join(base,'agents')
  mkdirSync(bin)
  const env={PATH:bin+':'+dirname(process.execPath),HOME:base,OPENAI_API_KEY:'synthetic',BOS_AGENT_HOME:profiles}
  const script=join(import.meta.dirname,'../agents/run.mjs')
  const call=(action,ok=true,changes={},site=origin)=>{
    const p=spawnSync(process.execPath,[script,'codex',action,site],{env:{...env,...changes},encoding:'utf8',timeout:8500})
    assert.equal(p.status,ok?0:1,p.stderr)
    assert.doesNotMatch(p.stdout+p.stderr,/synthetic/)
    return p.stdout
  }
  // Single stub mimics the official 'codex mcp get bos --json' registration shape.
  // Native probes for all four CLIs run separately on the release machine.
  writeFileSync(join(bin,'codex'),`#!/usr/bin/env node
const fs=require('node:fs'),args=process.argv.slice(2)
if(process.env.OPENAI_API_KEY||process.env.BOS_AGENT_HOME||process.cwd()!==process.env.HOME)process.exit(19)
const path=process.env.CODEX_HOME+'/config.toml'
if(args[1]==='add'){
  const pos=args.indexOf('--')+1
  fs.writeFileSync(path,JSON.stringify({name:'bos',enabled:true,transport:{command:args[pos],args:args.slice(pos+1)}}),{flag:'wx'})
}else if(args[1]==='get')console.log(fs.readFileSync(path,'utf8'))
else if(!args.length)fs.appendFileSync('starts','x')
else process.exit(6)
`,{mode:0o700})
  call('up',false,{BOS_HOME:base})
  call('install',false,{BOS_RECOVERY_FILE:base})
  assert.equal(existsSync(profiles),false)
  call('check',false)
  const result=JSON.parse(call('up'))
  assert.equal(result.authorization,'requires-human')
  assert.equal(statSync(result.profile).mode&0o077,0)
  assert.ok(existsSync(join(result.skill,'SKILL.md')))
  assert.equal(result.profile,JSON.parse(call('up')).profile)
  assert.equal(readFileSync(join(result.profile,'starts'),'utf8'),'xx')
  assert.equal(existsSync(join(base,'.codex')),false)
  assert.notEqual(result.profile,JSON.parse(call('install',true,{},'https://another.example.org')).profile)
  const config=join(result.profile,'.codex/config.toml')
  const before=readFileSync(config)
  writeFileSync(config,'existing')
  call('up',false)
  assert.equal(readFileSync(config,'utf8'),'existing')
  writeFileSync(config,before)
  chmodSync(result.profile,0o755)
  call('check',false)
  chmodSync(result.profile,0o700)
  const skill=join(result.skill,'SKILL.md')
  const rule=readFileSync(skill)
  writeFileSync(skill,'changed')
  call('start',false)
  writeFileSync(skill,rule)
  writeFileSync(join(result.profile,'frontier-mcp.mjs'),'throw Error()')
  call('start',false)
  assert.equal(readFileSync(join(result.profile,'starts'),'utf8'),'xx')
})

test('Native registrations preserve folded paths and require the exact command, ordered arguments and origin',()=>{
  const cfg={version:1,origin:'https://localhost:8864',pin}
  for(const id of ['hermes','qwencode','openclaw']){
    const profile=plan(id,cfg,'/home/QA офіс/агент/frontier-mcp.mjs')
    const entry={command:profile.command,args:profile.args}
    const record=t=>id==='hermes'?['mcp_servers:','  bos:','    command: '+t.command,'    args:',
      ...t.args.map(v=>'      - '+v.replace('/QA ','/QA\n        ')),'    enabled: true',
      ...('env' in t?['    env:','      TEST: 1']:[]),'','security:','  redact: true',''].join('\n'):
      JSON.stringify(id==='openclaw'?{mcp:{servers:{bos:t}}}:{mcpServers:{bos:t}})
    const check=t=>registered(id,record(t),profile)
    assert.equal(check(entry),true)
    assert.equal(check({...entry,command:entry.command+'-other'}),false)
    assert.equal(check({...entry,args:[...entry.args].reverse()}),false)
    assert.equal(check({...entry,args:[...entry.args,'other']}),false)
    assert.equal(check({...entry,env:{TEST:'1'}}),false)
    assert.equal(registered(id,record(entry).replace('8864','8865'),profile),false)
    if(id==='hermes'){
      const subset=record(entry).replace('    enabled: true','    enabled: true\n    tools:\n      include:\n        - bos_pair')
      assert.equal(registered(id,subset,profile),true)
      assert.equal(registered(id,record(entry)+record(entry),profile),false)
    }
  }
})

test('Qwen local profile pins loopback, exposes only the day tools and never shares the normal profile',t=>{
  for(const name of ['','-i','a/../b','a//b','https://outside.test','id x','secret=value','x\n','a'.repeat(119)])
    assert.throws(()=>localQwen(name,'8081',origin))
  for(const port of ['0','443','1023','65536','001234','80/path','http://test','8e03',8081])
    assert.throws(()=>localQwen('office',port,origin))
  assert.throws(()=>localQwen('office','8864','https://localhost:8864'))
  assert.equal(localQwen('org/office:1.0','1024',origin).endpoint,'http://127.0.0.1:1024/v1')
  const base=testdir(t)
  const bin=join(base,'bin'),profiles=join(base,'profiles')
  mkdirSync(bin)
  const env={PATH:bin+':'+dirname(process.execPath),HOME:base,BOS_AGENT_HOME:profiles,OPENAI_API_KEY:'synthetic',QWEN_API_KEY:'synthetic'}
  const script=join(import.meta.dirname,'../agents/run.mjs')
  const run=(verb,pass=true,options=['office-model','8081'])=>{
    const r=spawnSync(process.execPath,[script,'qwencode',verb,origin,...options],{env,encoding:'utf8',timeout:9000})
    assert.equal(r.status,pass?0:1,r.stderr)
    assert.doesNotMatch(r.stdout+r.stderr,/synthetic/)
    return pass?JSON.parse(r.stdout):null
  }
  writeFileSync(join(bin,'qwen'),`#!/usr/bin/env node
const fs=require('node:fs'),args=process.argv.slice(2)
if(process.env.OPENAI_API_KEY||process.env.QWEN_API_KEY||process.cwd()!==process.env.HOME)process.exit(6)
const f=process.env.QWEN_CODE_HOME+'/.qwen/settings.json'
if(args[1]==='add'){
  const pos=args.indexOf('bos')+1
  fs.writeFileSync(f,JSON.stringify({mcpServers:{bos:{command:args[pos],args:args.slice(pos+1)}}}),{flag:'wx'})
}else if(args[1]==='list'&&fs.existsSync(f))console.log('bos: Connected')
else if(args[0]==='--auth-type')fs.writeFileSync('called',JSON.stringify(args))
else process.exit(1)
`,{mode:0o700})
  run('local',false,['test'])
  run('local-check',false,['test','8080','--yolo'])
  assert.equal(existsSync(profiles),false)
  const local=run('local-check')
  const call=join(local.profile,'called')
  assert.equal(existsSync(call),false)
  const normal=run('install',true,[])
  assert.notEqual(normal.profile,local.profile)
  assert.equal(normal.tools.length,8)
  const file=join(local.profile,'.qwen','settings.json')
  const cfg=JSON.parse(readFileSync(file,'utf8'))
  assert.equal(statSync(file).mode&0o077,0)
  assert.deepEqual(cfg.mcpServers.bos.includeTools,['bos_pair','bos_my_day'])
  assert.equal(cfg.privacy.usageStatisticsEnabled,false)
  assert.equal(cfg.telemetry.enabled,false)
  assert.ok(cfg.permissions.deny.includes('run_shell_command'))
  assert.deepEqual(run('local'),local)
  const args=JSON.parse(readFileSync(call))
  assert.ok(args.includes('http://127.0.0.1:8081/v1'))
  assert.ok(!args.some(a=>['--yolo','--allowed-tools'].includes(a)))
  assert.equal(local.authorization,'requires-human')
  assert.notEqual(run('local-check',true,['test','8182']).profile,local.profile)
  for(const patch of [{hooks:{before:['x']}},{telemetry:{enabled:true}},{permissions:{allow:['run_shell_command']}},
    {mcpServers:{...cfg.mcpServers,other:{command:'x'}}}]){
    writeFileSync(file,JSON.stringify({...cfg,...patch}))
    run('local',false)
  }
  assert.deepEqual(run('check',true,[]),normal)
})

test('The local daily adapter enforces its two-tool limit before any network call even when the host ignores tool filters',async()=>{
  const {connector}=await import('../../macOS/frontier-mcp.mjs')
  for(const client of ['qwencode','hermes','openclaw']){
    let calls=0
    const respond=await connector(client,async()=>{calls++;throw Error('unexpected network')},'day')
    const send=(method,params={})=>respond({jsonrpc:'2.0',id:1,method,params})
    await send('initialize',{protocolVersion:'2025-11-25'})
    assert.deepEqual((await send('tools/list')).result.tools.map(t=>t.name),['bos_pair','bos_my_day'])
    const pair=JSON.parse((await send('tools/call',{name:'bos_pair'})).result.content[0].text)
    assert.equal(pair.where,'bOS → MCP → Work counts only')
    for(const name of ['bos_private_brief','bos_sales_summary','bos_traffic_summary','bos_request_review','bos_return_draft']){
      assert.equal((await send('tools/call',{name})).error.code,-32602)
    }
    assert.equal(calls,0)
    await assert.rejects(()=>connector(client,async()=>{},'bad'),/scope/)
  }
})

test('OpenClaw and Hermes use a local endpoint and their own two-tool namespace, then stop if the local profile changes',t=>{
  for(const client of ['openclaw','hermes']){
    const base=testdir(t)
    const bin=join(base,'bin'),profiles=join(base,'profiles')
    mkdirSync(bin)
    const script=join(import.meta.dirname,'../agents/run.mjs')
    const env={PATH:bin+':'+dirname(process.execPath),HOME:base,BOS_AGENT_HOME:profiles,OPENAI_API_KEY:'synthetic',ANTHROPIC_API_KEY:'synthetic'}
    const run=(action='local-check',ok=true,model='office-model',port='39543')=>{
      const s=spawnSync(process.execPath,[script,client,action,origin,model,port],{env,encoding:'utf8',timeout:8500})
      assert.equal(s.status,ok?0:1,s.stderr)
      assert.doesNotMatch(s.stdout+s.stderr,/synthetic/)
      return ok?JSON.parse(s.stdout):null
    }
    writeFileSync(join(bin,client),`#!/usr/bin/env node
const fs=require('node:fs'),args=process.argv.slice(2)
if(process.env.OPENAI_API_KEY||process.env.ANTHROPIC_API_KEY||process.cwd()!==process.env.HOME)process.exit(6)
if(args[1]==='doctor')console.log(JSON.stringify({servers:[{name:'bos',ok:true}]}))
else if(args[1]==='test')console.log('Connected (stdio) Tools discovered: 2')
else if(args[0]==='tui'||args[0]==='chat')fs.writeFileSync('called',JSON.stringify(args))
else process.exit(1)
`,{mode:0o700})
    run('local',false,'--provider')
    run('local',false,'http://external.example')
    run('local',false,'office','22')
    assert(!existsSync(profiles))
    const result=run()
    assert.deepEqual(result.tools,['bos_pair','bos_my_day'])
    assert.equal(result.endpoint,'http://127.0.0.1:39543/v1')
    const launched=join(result.profile,'called')
    assert(!existsSync(launched))
    const file=join(result.profile,client==='hermes'?'.hermes/config.yaml':'.openclaw/openclaw.json')
    const config=JSON.parse(readFileSync(file,'utf8'))
    const server=config.mcp_servers?.bos??config.mcp.servers.bos
    assert.deepEqual(server.args.slice(-1),['day'])
    assert.deepEqual((server.tools??server.toolFilter).include,result.tools)
    assert.deepEqual(run('local'),result)
    const args=JSON.parse(readFileSync(launched,'utf8'))
    if(client==='hermes'){
      assert.deepEqual(args,['chat','--model','office-model','--provider','custom','--toolsets','bos'])
      assert.equal(config.model.base_url,result.endpoint)
      assert.equal(config.memory.memory_enabled,false)
    }else{
      assert.deepEqual(args,['tui','--local'])
      assert.equal(config.models.providers.lab.baseUrl,result.endpoint)
      assert.deepEqual(config.tools.allow,['bos__bos_pair','bos__bos_my_day'])
    }
    assert.notEqual(run('local-check',true,'another-model').profile,result.profile)
    writeFileSync(file,JSON.stringify({...config,extra:'changed'}))
    run('local',false)
    server.args.pop()
    writeFileSync(file,JSON.stringify(config))
    run('local',false)
  }
})
