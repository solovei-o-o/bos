// Check the archive checksum from a trusted release channel before running
// any code from it. --pin authenticates the separate ML-DSA signing key.
import {verify,createPublicKey,createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {readFileSync,lstatSync,readdirSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const base=fileURLToPath(new URL('.',import.meta.url))
const hash=v=>createHash('sha384').update(v).digest('hex')
export function inventory(root){
  assert.ok(lstatSync(root).isDirectory())
  const records=[]
  for(const path of readdirSync(root,{recursive:true}).sort()){
    const file=join(root,path),s=lstatSync(file)
    assert.ok(!s.isSymbolicLink()&&!/[\u0000-\u001f]/.test(path))
    if(s.isDirectory())continue
    assert.ok(s.isFile()&&s.nlink===1&&s.size<64*1024*1024)
    if(path==='PROOF.json'||path==='.DS_Store'||path.endsWith('/.DS_Store'))continue
    const data=readFileSync(file)
    records.push([path,s.size,hash(data)])
  }
  return records
}
const ctx=Buffer.from('Workspace bOS / application distribution v1\0')
export function input(manifest){return Buffer.concat([ctx,Buffer.from(JSON.stringify(manifest))])}
// Begin standalone verification helpers
export const fingerprint=key=>createHash('sha256').update(key).digest('hex')
export function binary(value,size){
  assert.ok(typeof value==='string'&&value.length===4*Math.ceil(size/3))
  const bytes=Buffer.from(value,'base64')
  assert.ok(bytes.length===size&&bytes.toString('base64')===value)
  return bytes
}
export function supported(version){
  if(!/^\d+\.\d+\.\d+$/.test(version))return false
  const [major,minor,patch]=version.split('.').map(Number)
  return major===24&&minor>=24||major===26&&(minor>15||minor===15&&patch>=1)||major>26
}
// End standalone verification helpers
export function inspect(pin,root=base){
  return verifiedFiles(pin,root).status
}

// A redistributable kit must only copy entries covered by this proof.
// A second directory walk could accidentally include files added later.
export function verifiedFiles(pin,root=base){
  assert.ok(supported(process.versions.node))
  assert.ok(pin===undefined||typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin))
  const f=join(root,'PROOF.json')
  const info=lstatSync(f)
  assert.ok(info.isFile()&&info.nlink===1&&info.size<1024*1024)
  const text=readFileSync(f,'utf8')
  const {manifest,algorithm,spki,signature}=JSON.parse(text)
  assert.ok(text===JSON.stringify({algorithm,spki,manifest,signature})+'\n')
  assert.ok(algorithm==='ML-DSA-65'&&manifest.version===1&&manifest.name==='workspace-bos')
  const der=binary(spki,1974),sig=binary(signature,3309)
  const id=fingerprint(der)
  assert.ok(pin===undefined||pin===id)
  const key=createPublicKey({key:der,type:'spki',format:'der'})
  assert.ok(key.asymmetricKeyType==='ml-dsa-65'&&key.export({format:'der',type:'spki'}).equals(der))
  assert.ok(verify(null,input(manifest),key,sig))
  assert.deepEqual(inventory(root),manifest.files)
  const p=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
  assert.ok(p.name===manifest.name&&p.version===manifest.release)
  const status={release:p.version,algorithm,files:manifest.files.length,fingerprint:id,verifiedPin:!!pin}
  const entries=new Map(manifest.files.map(([name,size,digest])=>[name,{size,digest}]))
  function read(name){
    if(name==='PROOF.json')return Buffer.from(text)
    const expected=entries.get(name)
    assert.ok(expected)
    const path=join(root,name),info=lstatSync(path)
    assert.ok(info.isFile()&&info.nlink===1&&info.size===expected.size)
    const data=readFileSync(path)
    assert.equal(hash(data),expected.digest)
    return data
  }
  return {status,names:[...entries.keys(),'PROOF.json'],read}
}
if(process.argv[1]&&realpathSync(resolve(process.argv[1]))===fileURLToPath(import.meta.url)){
  try{
    const [mode,pin,...extra]=process.argv.slice(2)
    assert.ok(mode===undefined||mode==='--pin'&&/^[0-9a-f]{64}$/.test(pin)&&!extra.length)
    const status=inspect(pin??process.env.BOS_RELEASE_PIN)
    console.log(JSON.stringify(status))
    if(!status.verifiedPin)console.error('Integrity checked. Confirm this fingerprint with the release owner.')
  }catch{
    console.error('Release integrity, public key, Node version or signature check failed.')
    process.exitCode=1
  }
}
