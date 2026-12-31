// Exercise a signed installer revision in isolation, without a signing key,
// credentials, access to a service or changes to the release under test.
import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync as file,mkdirSync,writeFileSync as write,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {digest} from '../../../engine/runtime/care/channel.mjs'
import {publishedChannel} from '../sign-channel.mjs'

const [directory,release,...extra]=process.argv.slice(2)
assert.ok(directory&&release&&!extra.length&&!process.env.BOS_CHANNEL_SIGNING_FILE,
  'Pass the assembled installer and signed server directory in a shell without signing keys.')
const target=resolve(directory),folder=resolve(release)
const receipt=JSON.parse(file(join(target,'receipt.json')))
const {version,pin,source,archive}=receipt
assert.match(archive,/^[0-9a-f]{64}$/)
const bin=join(target,'public/bin'),server=file(join(bin,archive+'.tar.gz'))
const prior=file(join(target,'public/stable.json'))
assert.equal(digest(server),archive)
assert.deepEqual(publishedChannel(bin,server,folder,version,pin),prior)
assert.throws(()=>publishedChannel(bin,server,folder,version+'0',pin))
assert.throws(()=>publishedChannel(bin,server,folder,version,pin+'0'))
assert.throws(()=>publishedChannel(bin,server.subarray(1),folder,version,pin))
const dir=mkdtempSync(join(tmpdir(),'bos-channel-'))
try{
  mkdirSync(join(dir,'runtime'))
  write(join(dir,'runtime/schema.json'),'{}\n')
  assert.throws(()=>publishedChannel(bin,server,dir,version,pin))
  const path=join(dir,'public/bin')
  mkdirSync(path,{recursive:true})
  const altered=JSON.parse(prior)
  altered.entry.created-=1
  const other=Buffer.from(JSON.stringify(altered))
  write(join(dir,'public/stable.json'),other)
  write(join(dir,'receipt.json'),JSON.stringify(receipt))
  assert.throws(()=>publishedChannel(path,server,folder,version,pin))
  write(join(dir,'receipt.json'),JSON.stringify({assets:{'stable.json':digest(other)}}))
  assert.throws(()=>publishedChannel(path,server,folder,version,pin))
  console.log('Verified existing signed channel and six fail-closed cases.')
  if(source){
    assert.match(source.sha,/^[0-9a-f]{64}$/)
    assert.equal(source.file,'bin/'+source.sha+'.bundle')
    const bundle=join(bin,source.sha+'.bundle')
    assert.equal(digest(file(bundle)),source.sha)
    const env={PATH:process.env.PATH,HOME:dir,GIT_CONFIG_GLOBAL:'/dev/null',
      GIT_CONFIG_NOSYSTEM:'1',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0'}
    // A normal clone, without supplying --branch, should work on a new profile.
    const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','init.defaultBranch=master',
      ...args],{cwd:dir,env,encoding:'utf8'}).trim()
    git('clone','-q',bundle,'check')
    assert.equal(git('-C','check','branch','--show-current'),'main')
    assert.equal(git('-C','check','rev-parse','HEAD:'),source.tree)
    assert.equal(git('-C','check','rev-list','--all','--count'),'1')
    git('-C','check','fsck','--strict')
    console.log('Fresh profile checked out the reviewed template on main.')
  }
}finally{rmSync(dir,{force:true,recursive:true})}
