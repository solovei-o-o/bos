import {workerOrigin} from './worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {writeFileSync,mkdirSync,rmSync,mkdtempSync,realpathSync,symlinkSync} from 'node:fs'
import {connectCodex,initialProfile,verifyPackage} from './workspace-bootstrap.mjs'
import {workspaceKit} from '../engine/edge/workspace-plugin.mjs'
const project='appgprj_'+'a'.repeat(32)
const setup={company:'Test Studio',origin:'https://demo.example.test',sites:'https://demo.private.chatgpt.site',
  account:'a'.repeat(32),edge:workerOrigin('studio-test','box'),project}
const hosting={project_id:project}
test('Workspace install · accept only the selected site and dedicated hostname',()=>{
  const profile=initialProfile(setup,hosting)
  assert.equal(profile.dotLink,'first-owner')
  assert.equal(profile.worker,'studio-test')
  assert.ok(!profile.office)
  const {origin,...minimal}=setup
  const hosted=initialProfile(minimal,hosting)
  assert.equal(hosted.origin,setup.sites)
  assert.notEqual(hosted.origin,origin)
  for(const other of ['https://other.private.chatgpt.site',workerOrigin('office','any'),'',null])
    assert.throws(()=>initialProfile({...setup,origin:other},hosting))
  for(const incompatible of [{d1:'foreign'},{r2:'FILES'},{static:true},{capabilities:['unexpected']},{project_id:'appgprj_'+'f'.repeat(32)}])
    assert.throws(()=>initialProfile(setup,{...hosting,...incompatible}))
  for(const change of [{company:'Product\nInjected'},{origin:'https://example.test/a'},{edge:'https://other.invalid'},
    {sites:'https://demo.chatgpt.site.invalid'},{origin:'https://user@a.example.test'}])assert.throws(()=>initialProfile({...setup,...change},hosting))
})
function inLab(t){
  const files=workspaceKit(setup.company,setup.origin,setup.edge)
  const folder=realpathSync(mkdtempSync(join(tmpdir(),'bos-package-')))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  for(const [name,data] of Object.entries(files)){
    const path=join(folder,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,data)
  }
  return {...setup,folder}
}
test('Workspace install · no code from the archive runs, labels cannot change the approved endpoint',t=>{
  const c=inLab(t)
  const verify=()=>verifyPackage(c.folder,c.origin,c.edge)
  assert.equal(verify().launch.workspace,c.company)
  assert.throws(()=>verifyPackage(c.folder,'https://different.example',c.edge))
  assert.throws(()=>verifyPackage(c.folder,c.origin,workerOrigin('other','test')))
  const extra=join(c.folder,'plugins','unexpected.js')
  writeFileSync(extra,'throw Error("never reached")')
  assert.throws(verify,/Unexpected file/)
  rmSync(extra)
  symlinkSync(tmpdir(),extra)
  assert.throws(verify,/Unexpected file/)
  rmSync(extra)
  writeFileSync(join(c.folder,'.codex/config.toml'),'unexpected')
  assert.throws(verify,/match the verified release/)
})
test('Workspace install · preserve disabled plugins and other owners’ catalogs',t=>{
  const c=inLab(t)
  const {launch:p}=verifyPackage(c.folder,c.origin,c.edge)
  const id=p.name+'@'+p.market
  let root=c.folder
  const unsupported=[]
  const row={pluginId:id,enabled:false,installed:true,marketplaceName:p.market,version:p.version,
   source:{source:'local',path:join(c.folder,'plugins',p.name)},installPolicy:'INSTALLED_BY_DEFAULT',authPolicy:'ON_INSTALL'}
  const run=(...args)=>{
    if(args[0]==='marketplace'&&args[1]==='list')return {marketplaces:[{name:p.market,root}]}
    if(args[0]==='list')return {installed:[row]}
    unsupported.push(args)
  }
  assert.throws(()=>connectCodex(c,run),/policy/)
  row.enabled=true
  assert.equal(connectCodex(c,run).changed,false)
  root+='.foreign'
  assert.throws(()=>connectCodex(c,run),/catalog/)
  assert.equal(unsupported.length,0)
})
