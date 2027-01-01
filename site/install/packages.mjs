// Build-time inputs only. Break reviewed archives into small immutable
// assets. The site serves each as one native, resumable browser download.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,lstatSync} from 'node:fs'
import {fingerprint as hash} from '../../engine/verify.mjs'
import {validSHA} from './logic.mjs'

import {targets,starterName} from '../../tools/owner-kit/platforms.mjs'
export function starters(folder,pin,version,store){
  if(!folder)return []
  const list=JSON.parse(readFileSync(join(folder,'starters.json'),'utf8'))
  assert.equal(list.pin,pin)
  assert.equal(list.kitFormat,'portable-v1','Rebuild desktop downloads with normalized archive metadata')
  assert.equal(list.release,version)
  assert.deepEqual(list.packages.map(({host,model})=>({host,model})),targets)
  return list.packages.map(({host,model,file,bytes,sha})=>{
    assert.equal(file,starterName(host,model)+'.tar.gz')
    const source=join(folder,file)
    const stat=lstatSync(source)
    assert.ok(stat.isFile()&&stat.size===bytes&&bytes>0&&bytes<96*2**20)
    const archive=readFileSync(source)
    assert.equal(hash(archive),sha)
    const parts=[],chunk=12*2**20
    for(let i=0;i<bytes;i+=chunk){
      const piece=archive.subarray(i,i+chunk)
      parts.push({bytes:piece.byteLength,path:store('.part',piece)})
    }
    return {host,model,file,bytes,sha,parts}
  })
}
export function downloads(active,prior,pub){
  const all=Object.create(null)
  for(const item of [...Object.values(prior??{}),...active]){
    const {host,file,sha,bytes,parts}=item
    assert.ok(validSHA(sha)&&file===starterName(host,item.model??'4b')+'.tar.gz')
    assert.ok(Array.isArray(parts)&&parts.length>0&&parts.length<10)
    let size=0
    for(const part of parts){
      const match=part.path.match(/^bin\/([a-f0-9]{64})\.part$/)
      assert.ok(match)
      const content=readFileSync(join(pub,part.path))
      assert.equal(hash(content),match[1])
      assert.equal(content.byteLength,part.bytes)
      size+=content.byteLength
    }
    assert.equal(size,bytes)
    all[sha]=item
  }
  return all
}
