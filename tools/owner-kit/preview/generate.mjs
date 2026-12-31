// Optional synthetic rehearsal. It lives alongside the company kit. The server
// tree stays untouched. Package sources come from git and the pinned npm archive.
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync as file,mkdirSync,lstatSync,existsSync,mkdtempSync,renameSync,rmSync,
  writeFileSync,readdirSync} from 'node:fs'
import {resolve,join,dirname,relative} from 'node:path'
import {verifiedFiles} from '../../../engine/verify.mjs'

const [input,deps,...extra]=process.argv.slice(2)
const pin=process.env.BOS_RELEASE_PIN
assert.ok(!extra.length&&input&&deps&&pin,'Set BOS_RELEASE_PIN, pass an unpacked local delivery and a locked dependency archive folder.')
process.umask(0o077)
const root=resolve(import.meta.dirname,'../../..'),drop=resolve(input),target=join(drop,'Preview')
assert(!existsSync(target))
const company=join(drop,'bOS-X/Company'),version=JSON.parse(file(join(root,'engine/package.json'))).version
const {status}=verifiedFiles(pin,join(company,'Server'))
assert(status.verifiedPin&&status.release===version)
assert.equal(JSON.parse(file(join(drop,'bOS-X/BUILD.json'))).server.pin,pin)
const text=path=>file(path,'utf8')
const hashed=(data,algo='sha256')=>createHash(algo).update(data).digest('hex')
const digest=path=>hashed(file(path))
const integrity=JSON.parse(text(join(root,'app/package-lock.json'))).packages['node_modules/playwright-core'].integrity
assert.match(integrity,/^sha512-[A-Za-z0-9+/]{86}==$/)
const checksum=Buffer.from(integrity.slice(7),'base64').toString('hex')
const archive=join(resolve(deps),checksum+'.tgz')
assert(lstatSync(archive).isFile()&&lstatSync(archive).size<=32*1024*1024)
const payload=file(archive)
assert.equal(hashed(payload,'sha512'),checksum)
const directory=mkdtempSync(join(drop,'.preview-'))
const src=name=>text(join(import.meta.dirname,name))
const put=(name,data,mode=0o600)=>{
  const path=join(directory,name)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,data,{flag:'wx',mode})
}
try{
  const cwd=join(directory,'vendor/playwright-core')
  mkdirSync(cwd,{recursive:true})
  const untar=(...args)=>execFileSync('tar',args,{cwd,input:payload,env:{PATH:'/usr/bin:/bin',COPYFILE_DISABLE:'1'},encoding:'utf8'})
  const entries=untar('-tzf','-').trim().split('\n')
  assert(entries.length>10&&entries.every(n=>/^package\/[A-Za-z0-9_/.@ -]+$/.test(n)&&!n.includes('..')))
  assert(untar('-tvzf','-').trim().split('\n').every(row=>row[0]==='-'))
  untar('-xzf','-','--strip-components','1')
  for(const name of ['LICENSE','NOTICE','ThirdPartyNotices.txt','index.mjs'])assert(lstatSync(join(cwd,name)).isFile())
  for(const name of ['rooms','tenant','enterprise/fixture','enterprise/access-fixture','enterprise/agent-fixture']){
    const code=text(join(root,'engine/test',name+'.mjs'))
    const prefix=name.includes('/')?'../../':'../'
    put('lab/'+name+'.mjs',code.replaceAll(prefix+'dist/runtime/',prefix+'../bOS-X/Company/Server/runtime/'))
  }
  put('lab/rehearse.mjs',src('rehearse.mjs').replace('@@PIN@@',pin).replace('@@VERSION@@',version))
  put('lab/seed.mjs',src('seed.mjs'))
  put('README.md',src('README.md'))
  const check=[]
  const visit=folder=>{
    for(const f of readdirSync(folder).sort()){
      const path=join(folder,f),info=lstatSync(path)
      if(info.isDirectory())visit(path)
      else{
        assert(info.isFile()&&info.nlink===1)
        check.push(digest(path)+'  '+relative(directory,path)+'\n')
      }
    }
  }
  visit(directory)
  put('SHA256SUMS',check.join(''))
  const hashes=['Runtimes/darwin-arm64/node','Server/verify.mjs'].map(f=>digest(join(company,f)))
  const original=text(join(company,'Open bOS.command'))
  for(const h of hashes)assert(original.includes(h))
  put('Try bOS.command',src('launch.sh').replace('@@ENGINE@@',hashes[0]).replace('@@VERIFY@@',hashes[1])
    .replace('@@INDEX@@',hashed(check.join(''))).replace('@@PIN@@',pin),0o700)
  renameSync(directory,target)
  console.log('Rehearsal',version,check.length,'files plus checks. Launch script SHA256',digest(join(target,'Try bOS.command')))
}finally{if(existsSync(directory))rmSync(directory,{recursive:true,force:true})}
