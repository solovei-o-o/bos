// Optional internet-connected build step. Download only checksummed
// license texts. No repository discovery or executable model code.
import {strict as assert} from 'node:assert'
import {join,resolve} from 'node:path'
import {mkdtempSync,mkdirSync,renameSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
const [path,...args]=process.argv.slice(2)
assert.ok(path&&!args.length,'Pass a new notices directory')
const out=resolve(path),here=import.meta.dirname
assert.ok(!existsSync(out))
const pinned=JSON.parse(readFileSync(join(here,'notices.json')))
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const list=readFileSync(join(here,'extra-notices'))
assert.equal(digest(list),pinned['extra-notices'])
const upstream='https://raw.githubusercontent.com/ggml-org/llama.cpp/7b923e60af99239b876f33c192b736623ab573cf/'
const qwen='https://huggingface.co/Qwen/Qwen3.5-4B/resolve/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE'
const files=[['Qwen4.LICENSE',qwen]]
for(const line of list.toString().trim().split('\n')){
  const [,file]=/^[a-f0-9]{40} ([a-z0-9._/-]+)$/i.exec(line)
  assert.ok(!file.includes('..')&&!file.startsWith('/'))
  files.push(['llama.cpp/'+file.replaceAll('/','-'),upstream+file])
}
assert.deepEqual([...files.map(row=>row[0]),'extra-notices'].sort(),Object.keys(pinned).sort())
process.umask(0o077)
const tmp=mkdtempSync(out+'-')
try{
  mkdirSync(join(tmp,'llama.cpp'))
  writeFileSync(join(tmp,'extra-notices'),list)
  for(const [name,url] of files){
    const res=await fetch(url,{signal:AbortSignal.timeout(30000)})
    assert.equal(res.status,200,name)
    assert.equal(new URL(res.url).protocol,'https:')
    const data=Buffer.from(await res.arrayBuffer())
    assert.equal(digest(data),pinned[name],name)
    writeFileSync(join(tmp,name),data,{flag:'wx'})
  }
  assert.ok(!existsSync(out))
  renameSync(tmp,out)
  console.log(Object.keys(pinned).length,'notice files verified')
}finally{rmSync(tmp,{force:true,recursive:true})}
