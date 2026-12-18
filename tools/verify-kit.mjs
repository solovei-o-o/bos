// Standalone verifier. Obtain this file (or its SHA-256) and the key
// fingerprint from a trusted channel, independently of the download.
// Does not extract archives, execute package code or use the network.
import {createHash,createPublicKey,verify} from 'node:crypto'
import {openSync,closeSync,readSync,readdirSync,readFileSync,lstatSync,fstatSync,realpathSync,constants} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

export function supported(version){
  if(!/^\d+\.\d+\.\d+$/.test(version))return false
  const [major,minor,patch]=version.split('.').map(Number)
  return major===24&&minor>=24||major===26&&(minor>15||minor===15&&patch>=1)||major>26
}
const own=fileURLToPath(import.meta.url)
const algorithm='ML-DSA-65'
const sections=['Company','Developer','Mac','Website']
const maxFiles=8192
const validPath=p=>typeof p==='string'&&p.length<2048&&!/[\\:\x00-\x1f\x7f]/.test(p)&&
  p.split('/').every(x=>x&&x!=='.'&&x!=='..')
const raw=b=>JSON.stringify(b)+'\n'
export const fingerprint=der=>createHash('sha256').update(der).digest('hex')
export const signedBytes=manifest=>Buffer.from('Workspace bOS / portable delivery v1\0'+raw(manifest),'utf8')

export function describe(path,name,expected){
  assert.ok(validPath(name))
  const st=lstatSync(path)
  assert.ok(st.isFile()&&st.nlink===1&&Number.isSafeInteger(st.size))
  if(expected)assert.equal(st.size,expected[1])
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const details=fstatSync(fd)
    assert.ok(details.isFile()&&details.dev===st.dev&&details.ino===st.ino&&details.nlink===1&&details.size===st.size)
    const sha=createHash('sha384')
    const bytes=Buffer.allocUnsafe(Math.min(st.size,512*1024))
    for(let remaining=st.size;remaining>0;){
      const n=readSync(fd,bytes,0,Math.min(remaining,bytes.length))
      assert.ok(n>0)
      sha.update(bytes.subarray(0,n))
      remaining-=n
    }
    const final=fstatSync(fd)
    assert.ok(final.size===st.size&&final.ctimeMs===st.ctimeMs)
    return [name,st.size,sha.digest('hex'),Boolean(st.mode&0o111)]
  }finally{closeSync(fd)}
}
export function tree(root,part='',expected){
  assert.ok(part===''||sections.includes(part))
  const found=[]
  let total=0
  function scan(dir,prefix){
    assert.ok(lstatSync(dir).isDirectory())
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      const name=prefix+entry.name
      assert.ok(++total<=maxFiles&&validPath(name))
      const path=join(dir,entry.name)
      assert.ok(entry.isFile()||entry.isDirectory())
      if(entry.isDirectory()){
        if(expected)assert.ok(expected.some(([p])=>p.startsWith(name+'/')))
        scan(path,name+'/')
      }else found.push({path,name})
    }
  }
  scan(root,part?part+'/':'')
  found.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
  if(expected)assert.deepEqual(found.map(x=>x.name),expected.map(x=>x[0]))
  return found.map(({path,name},i)=>describe(path,name,expected?.[i]))
}
function from64(s,size){
  assert.ok(typeof s==='string'&&s.length===4*Math.ceil(size/3))
  const data=Buffer.from(s,'base64')
  assert.ok(data.length===size&&data.toString('base64')===s)
  return data
}
function record(row){
  assert.ok(Array.isArray(row)&&row.length===4&&validPath(row[0])&&Number.isSafeInteger(row[1])&&row[1]>=0&&
    typeof row[2]==='string'&&/^[a-f0-9]{96}$/.test(row[2])&&typeof row[3]==='boolean')
}
export function verifyProof(path,pin){
  assert.ok(supported(process.versions.node))
  assert.ok(typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin))
  const info=lstatSync(path)
  assert.ok(info.isFile()&&info.nlink===1&&info.size>0&&info.size<=4*1024*1024)
  const text=readFileSync(path,'utf8')
  const {spki,manifest,signature}=JSON.parse(text)
  assert.equal(raw({algorithm,spki,manifest,signature}),text)
  const der=from64(spki,1974),sig=from64(signature,3309)
  assert.equal(fingerprint(der),pin)
  const key=createPublicKey({key:der,type:'spki',format:'der'})
  assert.ok(key.asymmetricKeyType==='ml-dsa-65'&&key.export({type:'spki',format:'der'}).equals(der))
  assert.ok(verify(null,signedBytes(manifest),key,sig))
  const {version,release,commit,files,archive}=manifest
  assert.ok(version===1&&typeof release==='string'&&/^\d+\.\d+\.\d+$/.test(release)&&
    typeof commit==='string'&&/^[a-f0-9]{40}$/.test(commit))
  assert.ok(Array.isArray(files)&&files.length>0&&files.length<=maxFiles)
  record(archive)
  assert.equal(archive[0],'bOS-'+release+'-local.tar.gz')
  let last=''
  for(const row of files){record(row);assert.ok(row[0]>last);last=row[0]}
  return manifest
}
export function verifyDelivery(pin,proof,mode,target,selector){
  const {release,commit,files,archive}=verifyProof(proof,pin)
  let count=1
  if(mode==='--archive'||mode==='--file'){
    assert.ok(mode==='--archive'?selector===undefined:validPath(selector))
    const row=mode==='--archive'?archive:files.find(([name])=>name===selector)
    assert.ok(row)
    // A standalone download may have different file permissions. Only
    // the bytes are attested here. Tree verification also checks +x.
    assert.deepEqual(describe(target,row[0],row).slice(0,3),row.slice(0,3))
  }else{
    assert.ok(mode==='--folder'&&(selector===undefined||sections.includes(selector)))
    const expected=selector?files.filter(([name])=>name.startsWith(selector+'/')):files
    assert.ok(expected.length)
    assert.deepEqual(tree(target,selector||'',expected),expected)
    count=expected.length
  }
  return {verified:true,algorithm,fingerprint:pin,release,commit,checked:count,scope:selector||mode.slice(2)}
}

if(process.argv[1]&&realpathSync(resolve(process.argv[1]))===own){
  try{
    const [p,pin,q,proof,mode,target,selector,...extra]=process.argv.slice(2)
    assert.ok(p==='--pin'&&q==='--proof'&&proof&&target&&extra.length===0)
    console.log(JSON.stringify(verifyDelivery(pin,proof,mode,target,selector)))
  }catch{
    console.error('bOS verification failed. Keep the delivery closed. Check the trusted pin, proof and files.')
    console.error('Usage: node verify-kit.mjs --pin SHA256 --proof PROOF (--archive TAR | --folder DIR [Company|Developer|Mac|Website] | --file FILE SIGNED_RELATIVE_NAME)')
    process.exitCode=1
  }
}
