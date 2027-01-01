// Build helper, never included in the standalone verifier. The signing
// key is fresh per build. Export the public key and its pin only.
import {readFileSync,writeFileSync} from 'node:fs'
import {join,basename} from 'node:path'
import {generateKeyPairSync,sign} from 'node:crypto'
import {fileSha256} from './file-digest.mjs'
import assert from 'node:assert/strict'
import {fingerprint,signedBytes,describe,tree,verifyDelivery,supported} from './verify-kit.mjs'

process.umask(0o077)
assert.ok(supported(process.versions.node))
const [folder,archive,output,rootHash,...extra]=process.argv.slice(2)
assert.ok(extra.length===0&&output&&archive&&folder&&/^[a-f0-9]{64}$/.test(rootHash))
const sums=readFileSync(join(folder,'SHA256SUMS'))
assert.equal(fingerprint(sums),rootHash)
const index=new Map()
for(const line of sums.toString('utf8').trimEnd().split('\n')){
  const [,digest,name]=/^([a-f0-9]{64})  (.+)$/.exec(line)||[]
  assert.ok(name&&!index.has(name)&&name!=='SHA256SUMS')
  index.set(name,digest)
}
const files=tree(folder)
assert.equal(files.length,index.size+1)
for(const [name] of files){
  if(name==='SHA256SUMS')continue
  assert.equal(fileSha256(join(folder,name)),index.get(name))
}
const meta=JSON.parse(readFileSync(join(folder,'BUILD.json'),'utf8'))
const release=meta.version,commit=meta.commit
assert.equal(meta.channel,'local')
assert.ok(['Developer/bOS.bundle',meta.server.file,meta.macOS.path,meta.website].every(name=>index.has(name)))
const manifest={version:1,release,commit,files,archive:describe(archive,basename(archive))}
const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
const der=publicKey.export({format:'der',type:'spki'}),pin=fingerprint(der)
const proof={algorithm:'ML-DSA-65',spki:der.toString('base64'),manifest,
  signature:sign(null,signedBytes(manifest),privateKey).toString('base64')}
writeFileSync(output,JSON.stringify(proof)+'\n',{flag:'wx',mode:0o600})
verifyDelivery(pin,output,'--archive',archive)
verifyDelivery(pin,output,'--folder',folder)
console.log(pin)
