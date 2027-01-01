// Requires a preverified release and the official Node.js archive for this host.
// No network or interactive setup. The temporary kit is private and disposable.
import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {join,basename,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {inspect} from '../verify.mjs'

test('Bash kit authenticates the Node binary, version and release, and keeps machine state out', {timeout:90000},t=>{
  const {BOS_TEST_PIN:pin,BOS_TEST_DISTRIBUTION:base,BOS_OFFLINE_ARCHIVE:archive}=process.env
  assert.ok(base&&archive&&pin,'Set BOS_TEST_PIN, BOS_TEST_DISTRIBUTION and BOS_OFFLINE_ARCHIVE')
  const root=resolve(base),file=resolve(archive),version=inspect(pin,root).release
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'bOS тест офіс ')))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const home=join(dir,'company'),folder=join(dir,'offline'),old=join(dir,'old')
  mkdirSync(home,{mode:0o700})
  mkdirSync(old,{mode:0o700})
  writeFileSync(join(home,'private'),'TEST protected')
  writeFileSync(join(old,'prior'),'TEST keep')
  const command=(cmd,args,override={})=>{
    const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:dir,BOS_HOME:home,BOS_RELEASE_PIN:pin,...override}
    const result=spawnSync(cmd,args,{cwd:dir,env,encoding:'utf8',timeout:45000})
    assert.ifError(result.error)
    return result
  }
  const build=(name,out,options)=>command(process.execPath,[join(root,'launch.mjs'),'portable',name,out].filter(Boolean),options)
  const shell=(args,options)=>command('/bin/bash',[join(folder,'bos'),...args],{BOS_RELEASE_PIN:undefined,...options})
  const no=result=>{assert.equal(result.status,1);assert.doesNotMatch(result.stdout+result.stderr,/TEST protected/)}
  const yes=result=>{assert.equal(result.status,0,result.stderr);return result.stdout}
  const bad=join(dir,basename(file))
  writeFileSync(bad,'TEST changed')
  no(build(file))
  no(build(file,folder,{BOS_RELEASE_PIN:undefined}))
  no(build(file,folder,{BOS_RELEASE_PIN:'f'.repeat(64)}))
  no(build(bad,folder))
  no(build(file,old))
  assert.equal(readFileSync(join(old,'prior'),'utf8'),'TEST keep')
  symlinkSync(home,join(dir,'alias'),'dir')
  no(build(file,join(dir,'alias','new')))
  no(build(file,join(root,'new')))
  no(build(file,folder,{BOS_DATA_DIR:join(folder,'db')}))
  assert.equal(existsSync(join(home,'new')),false)
  assert.equal(existsSync(folder),false)
  assert.equal(JSON.parse(yes(build(file,folder))).release,version)
  assert.equal(existsSync(join(folder,'private')),false)
  assert.equal(statSync(folder).mode&0o077,0)
  const page=readFileSync(join(folder,'workspace','START.html'),'utf8')
  assert.match(page,/data-runner="node"/)
  assert.ok(page.includes(pin))
  assert.equal(readFileSync(join(folder,'START.html'),'utf8'),page.replace('data-runner="node"','data-runner="portable"'))
  assert.match(readFileSync(join(folder,'START.md'),'utf8'),/\(START\.html\)/)
  assert.ok(readFileSync(join(folder,'runtime/LICENSE'),'utf8').includes('Node.js'))
  assert.equal(JSON.parse(yes(shell(['verify']))).fingerprint,pin)
  no(shell(['verify'],{BOS_RELEASE_PIN:'e'.repeat(64)}))
  const state=join(folder,'secrets')
  const guard=shell(['init'],{BOS_HOME:state})
  no(guard)
  assert.match(guard.stderr,/outside the release/)
  assert.equal(existsSync(state),false)
  no(shell(['backup',join(folder,'secret')]))
  yes(shell(['agent','qwencode','test','https://office.example.org']))
  const body=join(folder,'workspace/instructions/portable.md')
  appendFileSync(body,'TEST changed')
  no(shell(['verify']))
  no(shell(['agent','qwencode','test','https://office.example.org']))
  appendFileSync(join(folder,'runtime/node'),'TEST changed')
  const refused=shell(['verify'])
  no(refused)
  assert.match(refused.stderr,/Node binary/)
  assert.equal(readFileSync(join(home,'private'),'utf8'),'TEST protected')
})
