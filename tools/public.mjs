// Export a source snapshot as a new, unrelated local Git repository. Never
// include the existing object store, credentials or a running installation.
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync,realpathSync,readdirSync,lstatSync,renameSync,rmSync,mkdtempSync} from 'node:fs'
import {join,resolve,isAbsolute,dirname,relative,basename} from 'node:path'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
process.umask(0o077)
const repo=realpathSync(resolve(import.meta.dirname,'..'))
const [output,...rest]=process.argv.slice(2)
assert.ok(output&&isAbsolute(output)&&!rest.length&&!existsSync(output),'node tools/public.mjs /new/bos')
const dest=join(realpathSync(dirname(output)),basename(output))
assert.ok(!existsSync(dest)&&!dest.startsWith(repo+'/')&&!repo.startsWith(dest+'/'))
const clean={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:'/var/empty',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
  GIT_AUTHOR_NAME:'bOS contributors',GIT_AUTHOR_EMAIL:'source@bos.invalid',GIT_COMMITTER_NAME:'bOS contributors',GIT_COMMITTER_EMAIL:'source@bos.invalid'}
const run=(cwd,...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgSign=false','-c','core.fsmonitor=false',
  '-c','maintenance.auto=false','-c','gc.auto=0','-c','pack.threads=1',...args],
  {env:clean,cwd,encoding:'utf8',maxBuffer:1024*1024*16}).trim()
const head=run(repo,'rev-parse','--verify','HEAD')
// A one-commit template is exported for the installer, documentation and
// offline handoff. Give all copies the same UTC release day. Avoid automatic
// background repacking as the temporary repository is checked and renamed.
const day=Math.floor(Number(run(repo,'show','-s','--format=%ct',head))/86400)*86400
assert(Number.isSafeInteger(day)&&day>0)
clean.GIT_AUTHOR_DATE=clean.GIT_COMMITTER_DATE='@'+day+' +0000'
assert.equal(run(repo,'status','--porcelain','--untracked-files=all'),'','Commit the reviewed work first')
const allowed=/^(?:\.agents\/skills\/bos-launch\/(?:SKILL\.md|agents\/openai\.yaml)$|\.codex\/hooks\.json$|app\/|docs\/|engine\/|macOS\/|plugins\/|site\/|tools\/|(?:\.gitignore|AGENTS\.md|QWEN\.md|HERMES\.md|INSTALL-WITH-CHATGPT\.md|README\.md|LICENSE|NOTICE)$)/
const blocked=/(?:^|\/)(?:\.env[^/]*|\.git|\.cache|node_modules|data-dir|\.wrangler|\.dev\.vars.*|dist|built|out|build|backup|logs|coverage)(?:\/|$)|\.(?:pem|p8|p12|mobileprovision|dmg|app|tar|zip|gz|sqlite.*|db.*|key|lock|log|map|bin|bundle|age)$/i
const scan=[
  // A local conversation identifier or a signed-in plugin is not a distributable fixture.
  /\b01[a-f0-9]{6}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\b/i,
  /\bplugin_asdk_app_[a-f0-9]{32}\b/i,
  /#bos-live=[0-9a-f]{32}\b/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\bappgprj_[0-9a-f]{24,}\b/,
  /-----BEGIN [^-]{0,30}PRIVATE KEY-----(?:\s|\\[nr])*[a-zA-Z0-9+/=]{12,}/,
  /(?:^|[^a-zA-Z0-9])(?:gh[pousr]_[A-Za-z0-9]{22,}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{26,}|xox[bpars]-[\w-]{30,}|ya29\.[\w.-]{25,}|AKIA[A-Z0-9]{16}|\d{7,14}:[\w-]{33,45})(?:$|[^a-zA-Z0-9])/,
  /\b(?:postgres(?:ql)?|mongodb|redis|mysql):\/\/[^\s/'"]+:[^\s/'"]+@/i,
  /(?:[a-z]:\\Users\\[^\\]+\\AppData|\/Users\/[^\s/]+\/(?:Documents|Library|Downloads)|\/private\/var\/folders\/\w\w\/\w{8})/i,
  /(?:https?:\/\/[^/\s]+\.workers\.dev|(?:account_id|zone_id|api_token)\s*[:=]\s*["'][a-f0-9]{32,}["'])/i
]
const files=run(repo,'ls-tree','-r','--full-tree',head).split('\n')
const tree=files.map(row=>{
  const m=/^100(644|755) blob [a-f0-9]+\t([A-Za-z0-9+_.@/ -]+)$/.exec(row)
  assert.ok(m&&allowed.test(m[2])&&(!blocked.test(m[2])||m[2]==='engine/edge/relay/Cargo.lock')&&!m[2].includes('..'),'Review file '+row.slice(-110))
  return m[2]
})
const temp=mkdtempSync(join(dirname(dest),'.bos-clean-'))
try{
  const target=join(temp,'bos')
  mkdirSync(target)
  const archive=join(temp,'src.tar')
  run(repo,'archive','-o',archive,head)
  execFileSync('tar',['-xf',archive,'-C',target],{env:clean})
  const actual=readdirSync(target,{recursive:true}).filter(p=>{
    const s=lstatSync(join(target,p))
    assert.ok(!s.isSymbolicLink()&&(s.isDirectory()||s.isFile()&&s.nlink===1))
    return s.isFile()
  })
  assert.deepEqual(actual.sort(),tree.sort())
  // The only permitted project hook is the reviewed, local phase-only display.
  for(const [name,sha] of Object.entries({
    '.codex/hooks.json':'0f922388d783a00c7df57687ef1c80188359a112bb38f076ee266b010fe8b518',
    'tools/codex-phase.py':'af6988060ee85dc3aee8c3284edd07ec24d747b1af6251ee0a96c69d97d0df1c'
  }))assert.equal(createHash('sha256').update(readFileSync(join(target,name))).digest('hex'),sha,'Review Codex indicator '+name)
  const fonts=new Map([
    ['site/launch/assets/manrope-cyrillic-wght-normal.woff2','447c49583b1b735cc6f566151db1d24354cec41076c55dd98455cfbde9e806c1'],
    ['site/launch/assets/manrope-latin-wght-normal.woff2','8c2def024c1bf31aacf3624ae3c4d701269b4ec3dc765c04830839f0d36b2d9e'],
    ['site/launch/assets/heebo-hebrew-wght-normal.woff2','f1f7cfaef59431c7b391df81fb05520273303840bbe917213a2ab9f41b839675']
  ])
  for(const name of actual){
    const bytes=readFileSync(join(target,name))
    if(fonts.has(name)){
      assert.equal(bytes.subarray(0,4).toString(),'wOF2')
      assert.equal(createHash('sha256').update(bytes).digest('hex'),fonts.get(name))
      assert(readFileSync(join(target,name.split('-')[0]+'-license.txt'),'utf8').includes('SIL Open Font License'))
      continue
    }
    if(/\.(?:png|webp)$/.test(name)){
      assert.ok(bytes.length<3_500_000&&(/\.png$/.test(name)?bytes.readUInt32BE()===0x89504e47:bytes.subarray(8,12).toString()==='WEBP'))
      assert.ok(!bytes.includes('Exif\0')&&!bytes.includes('GPSLatitude')&&!bytes.includes('http://ns.adobe.com/xap'),'Review metadata '+name)
      continue
    }
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    assert.ok(!text.includes('\x00')&&scan.every(rule=>!rule.test(text)),'Review text '+name)
  }
  assert.equal(createHash('sha256').update(readFileSync(join(target,'LICENSE'))).digest('hex'),'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30')
  run(target,'init','-q','-b','main')
  run(target,'add','--force','--',...actual)
  run(target,'commit','-qm','bOS • standalone public template under Apache-2.0')
  assert.equal(run(target,'rev-list','--all','--count'),'1')
  assert.equal(run(target,'remote'),'')
  assert.equal(run(target,'status','--porcelain'),'')
  assert.equal(run(target,'rev-parse','HEAD^{tree}'),run(repo,'rev-parse',head+'^{tree}'))
  run(target,'fsck','--full')
  assert.equal(run(repo,'rev-parse','HEAD'),head)
  const commit=run(target,'rev-parse','HEAD')
  const tgz=join(temp,'bos-source.tar.gz')
  run(target,'archive','--format=tar.gz','--prefix=bOS/','-o',tgz,'HEAD')
  const out=dest+'-source.tar.gz'
  assert.ok(!existsSync(out)&&!existsSync(out+'.sha256')&&!existsSync(dest))
  const sha256=createHash('sha256').update(readFileSync(tgz)).digest('hex')
  writeFileSync(out+'.sha256',sha256+'  '+basename(out)+'\n',{flag:'wx'})
  renameSync(tgz,out)
  renameSync(target,dest)
  console.log(JSON.stringify({files:actual.length,commit,sha256,archive:basename(out)}))
}finally{rmSync(temp,{recursive:true,force:true})}
