import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync,symlinkSync,chmodSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {verifyDelivery,fingerprint} from '../../tools/verify-kit.mjs'

process.umask(0o077)
test('An independently pinned offline delivery authenticates each handoff before extraction or launch',t=>{
  const base=mkdtempSync(join(tmpdir(),'bos-handoff-')),folder=join(base,'kit')
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const tar=join(base,'bOS-6.5.0-local.tar.gz'),proof=join(base,'kit.proof.json')
  const files={
    'BUILD.json':JSON.stringify({channel:'local',version:'6.5.0',commit:'a'.repeat(40),macOS:{path:'Website/Mac.dmg'},
      website:'Website/index.html',server:{file:'Company/server.tar.gz'}}),
    'Developer/bOS.bundle':'TEST · history','Company/server.tar.gz':'TEST · server','Website/index.html':'TEST · offline',
    'Website/Mac.dmg':'TEST · DMG','Mac/Workspace bOS.app/Contents/MacOS/bOS':'TEST · app'
  }
  const lines=[]
  for(const [name,body] of Object.entries(files)){
    const p=join(folder,name)
    mkdirSync(dirname(p),{recursive:true})
    writeFileSync(p,body)
    lines.push(fingerprint(Buffer.from(body))+'  '+name)
  }
  const sums=Buffer.from(lines.join('\n')+'\n')
  writeFileSync(join(folder,'SHA256SUMS'),sums)
  writeFileSync(tar,'TEST · opaque file')
  const run=(tool,...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('../../tools/'+tool,import.meta.url)),...args],
    {cwd:base,encoding:'utf8'})
  const signer=hash=>run('attest.mjs',folder,tar,proof,hash)
  assert.notEqual(signer('0'.repeat(64)).status,0)
  const result=signer(fingerprint(sums))
  assert.equal(result.status,0,result.stderr)
  const pin=result.stdout.trim()
  const check=(...args)=>verifyDelivery(pin,proof,...args)
  const cli=(...args)=>run('verify-kit.mjs','--pin',pin,'--proof',proof,...args)
  assert.ok(JSON.parse(cli('--archive',tar).stdout).verified)
  assert.equal(check('--folder',folder).checked,7)
  for(const name of ['Developer','Company','Website','Mac']){
    assert.ok(check('--folder',join(folder,name),name).checked)
  }
  const disk=join(folder,'Website/Mac.dmg')
  assert.ok(check('--file',disk,'Website/Mac.dmg').verified)
  assert.throws(()=>check('--file',disk,'../Mac.dmg'))
  assert.throws(()=>check('--file',disk,'Company/server.tar.gz'))
  assert.throws(()=>check('--folder',join(folder,'Company'),'Developer'))
  assert.throws(()=>verifyDelivery('0'.repeat(64),proof,'--archive',tar))
  assert.throws(()=>verifyDelivery('',proof,'--archive',tar))
  const saved=readFileSync(proof)
  const changed=JSON.parse(saved.toString())
  changed.manifest.commit='b'.repeat(40)
  writeFileSync(proof,JSON.stringify(changed)+'\n')
  assert.throws(()=>check('--archive',tar))
  writeFileSync(proof,saved)
  writeFileSync(tar,'TEST · broken file')
  assert.notEqual(cli('--archive',tar).status,0)
  assert.throws(()=>check('--archive',tar))
  writeFileSync(disk,'TEST · BAD')
  assert.throws(()=>check('--folder',folder))
  assert.throws(()=>check('--folder',join(folder,'Website'),'Website'))
  assert.throws(()=>check('--file',disk,'Website/Mac.dmg'))
  const server=join(folder,'Company/server.tar.gz')
  const section=()=>check('--folder',join(folder,'Company'),'Company')
  assert.ok(section().verified)
  writeFileSync(join(folder,'Company/extra'),'TEST')
  assert.throws(section)
  rmSync(join(folder,'Company/extra'))
  if(process.platform!=='win32'){
    chmodSync(server,0o700)
    assert.throws(section)
    rmSync(server)
    symlinkSync(disk,server)
    assert.throws(section)
  }
})
