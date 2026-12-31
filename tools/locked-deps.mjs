// An optional, transferable source-build cache. Never copy a developer's npm cache,
// npmrc, logs, binaries from node_modules, or any running office into the kit.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {constants,copyFileSync,createWriteStream,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,relative,resolve,sep} from 'node:path'
import {execFileSync} from 'node:child_process'
import {Readable,Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'

export const root = resolve(import.meta.dirname,'..')
const projects = ['app','engine']
const digest = (data, hash = 'sha256') => createHash(hash).update(data).digest('hex')
const limit = 96 * 1024 * 1024
const registry = /^https:\/\/registry\.npmjs\.org\/(?:@[a-zA-Z0-9._~-]+\/)?[\w.~+-]+\/-\/[\w.~+-]+\.tgz$/
const integrity = /^sha512-[A-Za-z0-9+/]{86}==$/
const platform = (list, targets) => !list || list.some(item => targets.includes(item))

export function dependencies(lock) {
  assert.equal(lock.lockfileVersion,3,'Expected a v3 npm lock')
  const files = new Map()
  for (const [name,dep] of Object.entries(lock.packages)) {
    if (!name || (dep.inBundle && !dep.resolved && !dep.link)) continue
    assert.match(name,/^node_modules\/(?:[\w.-]+\/node_modules\/|@[\w.-]+\/[\w.-]+\/node_modules\/)*(?:@[\w.-]+\/)?[\w.-]+$/)
    assert(!name.split('/').some(s=>s==='.'||s==='..') && !dep.link)
    assert.match(dep.resolved,registry)
    const url = new URL(dep.resolved)
    assert.equal(url.href,dep.resolved)
    assert.match(dep.integrity,integrity)
    const hash = Buffer.from(dep.integrity.slice(7),'base64').toString('hex')
    assert.equal('sha512-'+Buffer.from(hash,'hex').toString('base64'),dep.integrity)
    if (dep.optional && (!platform(dep.os,['linux','darwin']) || !platform(dep.cpu,['x64','arm64']))) continue
    files.set(hash,dep.resolved)
  }
  return files
}

function plan() {
  const sources = projects.map(name=>{
    const dir = join(root,name)
    const pkg = readFileSync(join(dir,'package.json'))
    const text = readFileSync(join(dir,'package-lock.json'))
    const lock = JSON.parse(text)
    return {name,dir,pkg,lock,files:dependencies(lock),lockSha256:digest(text)}
  })
  const files = new Map(sources.flatMap(x=>[...x.files]))
  const manifest = JSON.stringify({
    format:'bos-dev-pack/1', targets:['darwin-arm64','darwin-x64','linux-arm64','linux-x64'],
    projects:sources.map(({name,lockSha256})=>({name,lockSha256})),
    digests:[...files.keys()].sort()
  },null,2)+'\n'
  return {sources,files,manifest}
}

async function download(dir,hash,url) {
  const dest = join(dir,hash+'.tgz')
  for (let attempt=0;;attempt++) {
    let count = 0
    const sha = createHash('sha512')
    const meter = new Transform({transform(chunk,_,next) {
      count+=chunk.length
      if (count>limit) return next(new Error('Archive too large'))
      sha.update(chunk)
      next(null,chunk)
    }})
    try {
      const response = await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error',credentials:'omit'})
      if (!response.ok) {
        await response.body?.cancel()
        throw Error('Registry returned HTTP '+response.status)
      }
      await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(dest,{flags:'wx',mode:0o600}))
    } catch (error) {
      if (error.code!=='EEXIST') rmSync(dest,{force:true})
      if (attempt>=2 || error.code==='EEXIST') throw error
      continue
    }
    assert.equal(sha.digest('hex'),hash,'Archive failed its pinned SHA-512 check')
    return
  }
}

function inspect(dir,expected) {
  const {files,manifest} = expected
  assert(lstatSync(dir).isDirectory(),'Supply a plain directory')
  const names = new Set(readdirSync(dir).filter(name=>name!=='.DS_Store'))
  assert(names.size===files.size+1 && names.has('index.json'),'Unexpected or missing kit files')
  const index = join(dir,'index.json')
  const st = lstatSync(index)
  assert(st.isFile() && st.size===Buffer.byteLength(manifest) && readFileSync(index,'utf8')===manifest,'Lockfiles do not match this kit')
  let bytes=0
  for (const hash of files.keys()) {
    const file = join(dir,hash+'.tgz')
    const attr = lstatSync(file)
    assert(attr.isFile() && attr.size<=limit && digest(readFileSync(file),'sha512')===hash,'Corrupt or substituted dependency '+hash.slice(0,12))
    bytes+=attr.size
  }
  return {files:files.size,bytes,indexSha256:digest(manifest)}
}

export function check(dir) {return inspect(dir,plan())}

export async function prepare(dir) {
  const expected = plan()
  const parent = realpathSync(dirname(dir))
  const branch = relative(root,parent)
  assert(branch==='..'||branch.startsWith('..'+sep),'Keep this directory outside the source checkout')
  assert(!existsSync(dir),'Choose a new directory')
  const tmp = mkdtempSync(join(parent,'.bos-prepare-'))
  let stopped
  try {
    const work = [...expected.files]
    await Promise.all(Array.from({length:6},async()=>{
      while (work.length&&!stopped) {
        const [hash,url] = work.pop()
        try {await download(tmp,hash,url)}
        catch (error) {stopped=error}
      }
    }))
    if (stopped) throw stopped
    writeFileSync(join(tmp,'index.json'),expected.manifest,{flag:'wx',mode:0o600})
    const result = inspect(tmp,expected)
    assert(!existsSync(dir),'Destination is now in use')
    renameSync(tmp,dir)
    return result
  } finally {rmSync(tmp,{recursive:true,force:true})}
}

function installInto(dir,project,work) {
  // Use temporary lockfiles with file URLs. The original signed inputs, including
  // integrity values, never change. An isolated npm profile starts with zero cache.
  const {pkg,lock,files} = project
  const pins=join(work,'pins')
  mkdirSync(pins)
  for(const hash of files.keys()) {
    const name=hash+'.tgz'
    copyFileSync(join(dir,name),join(pins,name),constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL)
  }
  for (const dep of Object.values(lock.packages)) {
    if (!dep.integrity) continue
    const hash = Buffer.from(dep.integrity.slice(7),'base64').toString('hex')
    if (files.has(hash)) dep.resolved = 'file:./pins/'+hash+'.tgz'
  }
  writeFileSync(join(work,'package.json'),pkg,{flag:'wx'})
  writeFileSync(join(work,'package-lock.json'),JSON.stringify(lock),{flag:'wx'})
  const home = join(work,'home')
  mkdirSync(home)
  execFileSync('npm',['ci','--offline','--ignore-scripts','--no-fund','--no-audit','--no-update-notifier','--loglevel=error'],{
    cwd:work,stdio:['ignore','ignore','inherit'],env:{PATH:process.env.PATH,HOME:home,LANG:'C',TMPDIR:home,npm_config_cache:join(home,'cache'),npm_config_userconfig:join(home,'npmrc'),npm_config_globalconfig:join(home,'globalrc')}
  })
}

export function install(dir,vendor) {
  const key=process.platform+'-'+process.arch
  assert(['darwin-arm64','darwin-x64','linux-arm64','linux-x64'].includes(key),'Unsupported developer platform')
  const expected = plan()
  const result = inspect(dir,expected)
  const projects = expected.sources.filter(p=>!vendor||p.name==='engine')
  const tasks = projects.map(project=>{
    const base=vendor||project.dir
    const dst=join(base,'node_modules')
    assert(!lstatSync(dst,{throwIfNoEntry:false}),'Use a fresh checkout. Existing node_modules will not be replaced.')
    return {base,dst,project}
  })
  const pending=[]
  try {
    for (const {base,dst,project} of tasks) {
      const work=mkdtempSync(join(base,'.bos-npm-'))
      pending.push({work,dst})
      installInto(dir,project,work)
    }
    for (const {work,dst} of pending) {
      assert(!lstatSync(dst,{throwIfNoEntry:false}),'Destination already in use')
      renameSync(join(work,'node_modules'),dst)
    }
    return result
  } finally {for(const {work} of pending) rmSync(work,{force:true,recursive:true})}
}
