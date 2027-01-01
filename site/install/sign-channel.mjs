import {strict as assert} from 'node:assert'
import {createPrivateKey,createPublicKey,sign} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {digest,message,validateChannel,layout} from '../../engine/runtime/care/channel.mjs'

// A wizard-only reissue must preserve the stable manifest byte for byte.
// The signed authority, ledger and complete archive identity must all agree.
export function publishedChannel(previous,archive,release,version,releasePin){
  assert.ok(previous&&!process.env.BOS_CHANNEL_SIGNING_FILE,'Choose a previous release instead of signing a new one')
  const file=resolve(previous,'../stable.json')
  const info=lstatSync(file)
  assert.ok(info.isFile()&&info.size>0&&info.size<=16384,'Expected an existing stable release')
  const data=readFileSync(file)
  const receipt=JSON.parse(readFileSync(resolve(previous,'../../receipt.json'),'utf8'))
  assert.equal(receipt.assets['stable.json'],digest(data))
  const entry=validateChannel(JSON.parse(data))
  assert.equal(entry.version,version)
  assert.equal(entry.sha256,digest(archive))
  assert.equal(entry.bytes,archive.length)
  assert.equal(entry.releasePin,releasePin)
  assert.equal(entry.schema,layout(release))
  return data
}

export function signedChannel(archive,release,version,releasePin){
  const path=resolve(process.env.BOS_CHANNEL_SIGNING_FILE)
  const info=lstatSync(path)
  if(!info.isFile()||info.nlink!==1||(info.mode&0o077)||info.size>32768)throw Error('Private signing key required')
  const bytes=readFileSync(path)
  try{
    const key=createPrivateKey({key:bytes,type:'pkcs8',format:'der'})
    const spki=createPublicKey(key).export({format:'der',type:'spki'}).toString('base64')
    const entry={channel:'stable',version,created:Date.now(),sha256:digest(archive),bytes:archive.length,releasePin,schema:layout(release)}
    const envelope={spki,entry,signature:sign(null,message(entry),key).toString('base64')}
    validateChannel(envelope)
    return JSON.stringify(envelope)+'\n'
  }finally{bytes.fill(0)}
}
