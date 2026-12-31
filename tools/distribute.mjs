// Local package builder. Run from a reviewed, clean main checkout on a build
// machine. The only deployable directory is worker/, never its parent.
import {strict as assert} from 'node:assert'
import {resolve,join,isAbsolute,dirname,basename} from 'node:path'
import {readFileSync,writeFileSync,realpathSync,existsSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileSha256 as sum} from './file-digest.mjs'
process.umask(0o077)
const repo=realpathSync(resolve(import.meta.dirname,'..'))
const [dest,origin,slug,name,flag,...extra]=process.argv.slice(2)
assert(dest&&origin&&slug&&name&&(!flag||flag==='--www')&&!extra.length,
  'bash tools/node-mac.sh node tools/distribute.mjs /new/path https://portal.example org/project worker-name [--www]')
assert(isAbsolute(dest)&&!existsSync(dest)&&join(realpathSync(dirname(dest)),basename(dest))===dest)
assert(!dest.startsWith(repo+'/')&&!repo.startsWith(dest+'/'))
assert(process.platform==='darwin'&&process.arch==='arm64'&&process.versions.node==='24.24.0')
assert(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin)&&new URL(origin).origin===origin)
assert(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(slug))
assert(/^[a-z][a-z0-9-]{1,48}$/.test(name))
const run=(binary,args,output=false)=>execFileSync(binary,args,{
  cwd:repo,encoding:'utf8',stdio:output?['ignore','pipe','inherit']:['ignore','inherit','inherit']
})?.trim()
const git=(...args)=>run('git',args,true)
const node=(...args)=>run(process.execPath,args)
assert.equal(git('rev-parse','--show-toplevel'),repo)
assert.equal(git('branch','--show-current'),'main')
const revision=git('rev-parse','HEAD')
const check=()=>{
  assert.equal(git('status','--porcelain','--untracked-files=all'),'','Review and commit the release first')
  assert.equal(git('rev-parse','HEAD'),revision,'Revision changed during the build')
}
check()
process.env.BOS_PUBLIC_REPOSITORY=slug
process.env.TMPDIR=run('/usr/bin/getconf',['DARWIN_USER_TEMP_DIR'],true)
assert(process.env.TMPDIR&&isAbsolute(process.env.TMPDIR))
const file=(...args)=>join(dest,...args)
const write=(f,v)=>writeFileSync(file(f),v,{flag:'wx',mode:0o600})
const output=file('bOS-8.0.0'),web=file('web'),worker=file('worker'),template=file('template'),bundle=file('public.bundle')
mkdirSync(dest,{mode:0o700})
node('tools/public.mjs',template)
git('-C',template,'bundle','create',bundle,'refs/heads/main','HEAD')
git('-C',template,'bundle','verify',bundle)
run('/bin/bash',['tools/start-mac.sh','check'])
// Reject unreviewed scene dependencies before building the disk image.
const {sceneBytes}=await import('../site/prepare.mjs')
await sceneBytes()
check()
node('tools/release.mjs',output)
node('site/rehearsal/build.mjs','--distribution')
const approved=sum(join(output,'SHA256SUMS'))
const result=JSON.parse(run(process.execPath,['site/launch/build.mjs',output,approved,bundle,sum(bundle),origin,web],true))
write('website-proof.json',JSON.stringify(result,null,2)+'\n')
node('site/edge/prepare.mjs',web,worker,result.pin,origin,name,...(flag?[flag]:[]))
node(join(worker,'verify.mjs'))
check()
const {mac,downloads,release}=JSON.parse(readFileSync(join(web,'download/manifest.json'),'utf8'))
const tag='v'+release+'-build.'+mac.build
const records=[
  ['Public Git tree',result.tree],
  ['Source bundle SHA-256',result.source],
  ['macOS DMG SHA-256',result.mac],
  ['Server archive SHA-256',downloads.server.sha256],
  ['Server key SHA-256',downloads.server.fingerprint],
  ['Catalog public key SHA-256',result.pin],
  ['SHA256SUMS.txt SHA-256',sum(join(web,'download/SHA256SUMS.txt'))]
]
assert(result.source===downloads.source.sha256&&result.mac===mac.sha256)
assert(records.every(([,value])=>/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(value)))
const notes=[
  'bOS '+release+' · '+mac.build+' · Mac developer preview',
  '',
  'Apple Silicon, macOS 14 or later. The disk image is ad hoc signed and has no Apple notarization. Keep Gatekeeper enabled. Use the reviewed source build or the browser demo if the image is blocked.',
  '',
  '[Start with Codex]('+origin+'/en/install/) · [Ukrainian]('+origin+'/install/) · [Live demo with sample records]('+origin+'/demo/?lang=en) · [Deployment guide]('+origin+'/en/guide/server/)',
  '',
  'Compare your file with the corresponding digest below. The public Git bundle is an independent snapshot with the same source tree. It contains no private development history.',
  '',
  ...records.map(([label,value])=>'- '+label+' · `'+value+'`'),
  ''
].join('\n')
write('public-release.md',notes)
write('private-checksums.txt',approved+'  bOS-8.0.0/SHA256SUMS\n'+sum(bundle)+'  public.bundle\n'+sum(file('worker/verify.mjs'))+'  worker/verify.mjs\n')
if(process.env.BOS_COMPANY_MANIFEST){
  assert(process.env.BOS_COMPANY_CHECKOUT,'Select the existing private Sites checkout')
  node('tools/company-release.mjs',process.env.BOS_COMPANY_MANIFEST,process.env.BOS_COMPANY_CHECKOUT,file('private-company'))
  check()
}
console.log('Local files verified. No DNS, account or hosting changes.',JSON.stringify({worker,tag,origin,slug}))
