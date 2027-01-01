import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {makeUI} from '../ui/build.mjs'
import {checkActivation} from '../build.mjs'

test('installer blocks stale activation JS or CSS even when the version and file inventory agree',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-activation-fixture-'))
  try{
    const files=await makeUI(dir,'claim')
    const sample=Object.fromEntries(Object.keys(files).map(name=>['runtime/x/setup/'+name,readFileSync(join(dir,name))]))
    const key='runtime/x/setup-assets.json'
    sample[key]=Buffer.from(JSON.stringify(files))
    const pkg={read:path=>sample[path]}
    await checkActivation(pkg)
    for(const name of ['main.js','x.css']){
      const path='runtime/x/setup/'+name,old=sample[path]
      sample[path]=Buffer.concat([old,Buffer.from(' ')])
      await assert.rejects(checkActivation(pkg),/differs from the signed server/)
      sample[path]=old
    }
    sample[key]=Buffer.from('{}')
    await assert.rejects(checkActivation(pkg),/Activation inventory changed/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})
