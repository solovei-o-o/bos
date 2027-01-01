import test from 'node:test'
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {collection} from '../package-files.mjs'
import {selection,resolveSelection,serviceIds,selectable} from '../../app/lib/package-catalog.ts'

const cwd=resolve(process.env.BOS_TEST_DISTRIBUTION||join(import.meta.dirname,'../dist'))
const cli=process.env.BOS_TEST_NODE||process.execPath
const {status}=await import(pathToFileURL(join(cwd,'runtime/instance.mjs')))
test('New office, CLI preview, local package directory, safe restart and same selection on disk',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bOS selection '))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const home=join(dir,'company')
  const env={PATH:'/usr/bin:/bin:/usr/local/bin',HOME:dir,BOS_HOME:home,...(process.env.BOS_TEST_PIN?{BOS_RELEASE_PIN:process.env.BOS_TEST_PIN}:{})}
  const run=(args,ok=true,input)=>{const a=spawnSync(cli,['launch.mjs',...args],{env,cwd,input,encoding:'utf8',timeout:30000})
    assert.ifError(a.error)
    assert.equal(a.status,ok?0:1,a.stderr.slice(0,175))
    return a.stdout.trim()
  }
  const rel='instructions/Packages/'
  const {files,rows}=collection()
  for(const [f,v] of Object.entries(files))assert.deepEqual(readFileSync(join(cwd,rel+f)),Buffer.from(v),f)
  assert.deepEqual(JSON.parse(run(['packages',...rows.map(([f])=>rel+f)])),selection([],selectable,serviceIds))
  const paths=['Apps/bOS-shiftReview','Apps/bOS-chat','Connectors/bOS-bookstack','Apps/bOS-chat'].map(p=>rel+p+'.bos.json')
  const projected=JSON.parse(run(['packages',...paths]))
  const expected=resolveSelection(selection([],['shiftReview','chat'],['bookstack']))
  assert.deepEqual(projected,selection([],expected.apps,expected.connectors))
  assert.ok(expected.apps.includes('leads'))
  const rogue=join(dir,'fake.bos.json'),alias=join(dir,'alias.bos.json')
  writeFileSync(rogue,JSON.stringify({...projected,server:'internal.invalid'}))
  symlinkSync(join(cwd,paths[0]),alias)
  for(const args of [[],[rogue],[alias],[rel+'CATALOG.tsv'],[...paths,rogue]]){
    assert.equal(run(['init','--packages',...args],false),'')
    assert.equal(existsSync(home),false)
  }
  const input=JSON.stringify({email:'tester@example.test',company:'TEST Small office',password:randomUUID()})
  assert.match(run(['init','--packages',...paths],true,input),/ready/)
  const master=readFileSync(join(home,'keys','master'))
  const onDisk=()=>status(join(home,'office'),master)
  assert.deepEqual(onDisk().packages,projected)
  assert.equal(onDisk().serviceBindings,undefined)
  run(['up','--packages',rel+'Presets/bOS-all.bos.json'],false)
  assert.deepEqual(onDisk().packages,projected)
  master.fill(0)
})
