// Sign a prepared public download directory. The private key only exists
// for this process. Verify with a trusted copy of this file and a separate pin.
import {generateKeyPairSync,sign,verify,createPublicKey,createHash} from 'node:crypto'
import {readFileSync,readdirSync,lstatSync,writeFileSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'

const file='catalog.json'
const fingerprint=der=>createHash('sha256').update(der).digest('hex')
const signed=manifest=>Buffer.from('bOS / public downloads v1\0'+JSON.stringify(manifest))
function path(name){
  assert(typeof name==='string'&&name.length<=190&&/^[A-Za-z0-9][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9][A-Za-z0-9_+.-]*)*$/.test(name))
  assert(!name.includes('..')&&name!==file)
  return name
}
function checked(base,name,max){
  const source=join(base,name)
  assert.equal(realpathSync(source),source)
  const s=lstatSync(source)
  assert(s.isFile()&&s.nlink===1&&s.size<=max)
  return readFileSync(source)
}
function row(base,name){
  const data=checked(base,path(name),25*1024*1024)
  return {name,bytes:data.byteLength,sha384:createHash('sha384').update(data).digest('hex')}
}
function list(base){
  const rows=[]
  function walk(folder){
    for(const item of readdirSync(join(base,folder),{withFileTypes:true})){
      const name=folder+item.name
      if(name===file)continue
      path(name)
      if(item.isDirectory())walk(name+'/')
      else{assert(item.isFile());rows.push(row(base,name))}
    }
  }
  walk('')
  assert(rows.length>0&&rows.length<=1000)
  return rows.sort((a,b)=>a.name<b.name?-1:1)
}
export function issue(directory){
  const base=realpathSync(directory)
  const files=list(base)
  const {privateKey,publicKey}=generateKeyPairSync('ml-dsa-65')
  const key=publicKey.export({format:'der',type:'spki'})
  const manifest={version:1,algorithm:'ML-DSA-65',files}
  const proof={spki:key.toString('base64'),manifest,signature:sign(null,signed(manifest),privateKey).toString('base64')}
  writeFileSync(join(base,file),JSON.stringify(proof)+'\n',{flag:'wx'})
  return audit(base,fingerprint(key))
}
export function audit(directory,pin,name){
  const base=realpathSync(directory)
  assert(typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin))
  const text=checked(base,file,512*1024).toString()
  const {spki,manifest,signature}=JSON.parse(text)
  assert.equal(text,JSON.stringify({spki,manifest,signature})+'\n')
  assert.equal(manifest.version,1)
  assert.equal(manifest.algorithm,'ML-DSA-65')
  const binary=(s,n)=>{
    const bytes=Buffer.from(s,'base64')
    assert.equal(bytes.length,n)
    assert.equal(bytes.toString('base64'),s)
    return bytes
  }
  const der=binary(spki,1974)
  assert.equal(fingerprint(der),pin)
  const pub=createPublicKey({key:der,type:'spki',format:'der'})
  assert.equal(pub.asymmetricKeyType,'ml-dsa-65')
  assert(pub.export({format:'der',type:'spki'}).equals(der))
  assert(verify(null,signed(manifest),pub,binary(signature,3309)))
  const files=manifest.files
  assert(Array.isArray(files)&&files.length>0&&files.length<=1000)
  for(const [i,r] of files.entries()){
    path(r.name)
    assert(i===0||files[i-1].name<r.name)
  }
  if(name!==undefined)assert.deepEqual(row(base,name),files.find(r=>r.name===name))
  else assert.deepEqual(list(base),files)
  return {pin,algorithm:manifest.algorithm,files:name===undefined?files.length:1,verified:name??'directory'}
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [action,dir,pin,name,...extra]=process.argv.slice(2)
    assert(!extra.length&&dir&&['issue','verify'].includes(action))
    assert(action==='verify'||pin===undefined)
    console.log(JSON.stringify(action==='issue'?issue(resolve(dir)):audit(resolve(dir),pin,name)))
  }catch{console.error('Check failed. Use a trusted Node.js 24.24+ and tools/catalog.mjs verify DIRECTORY TRUSTED_PIN [FILE].');process.exitCode=1}
}
