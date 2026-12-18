import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,lstatSync,realpathSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {catalogue} from './files.mjs'
import {hash,safeId,safeText,ensure} from './changes.mjs'
export {catalogue}
export {review,revision} from './changes.mjs'

export const ready=root=>{
  try{
    if(!root||!['darwin','linux'].includes(process.platform)||!existsSync('/usr/bin/git'))return false
    const here=resolve(root)
    if(realpathSync(here)!==here)return false
    return [here,join(here,'.git')].every(f=>{
      const s=lstatSync(f)
      return s.isDirectory()&&!s.isSymbolicLink()&&s.uid===process.getuid()&&!(s.mode&0o022)
    })
  }catch{return false}
}

function git(root,args,stdin='',index){
  ensure(ready(root))
  const env={PATH:'/usr/bin:/bin',LC_ALL:'C',HOME:'/var/empty',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_PAGER:'cat',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',
    GIT_AUTHOR_NAME:'bOS Review',GIT_AUTHOR_EMAIL:'review@bos.invalid',GIT_COMMITTER_NAME:'bOS Review',GIT_COMMITTER_EMAIL:'review@bos.invalid',
    ...index?{GIT_INDEX_FILE:index}:{}}
  return new Promise((ok,fail)=>{
    const child=spawn('/usr/bin/git',['--no-pager','--git-dir='+join(root,'.git'),'-c','core.hooksPath=/dev/null',
      '-c','core.fsmonitor=false','-c','commit.gpgSign=false','-c','core.untrackedCache=false','-c','gc.auto=0',
      '-c','maintenance.auto=false','-c','core.splitIndex=false',...args],{
      cwd:root,env,stdio:['pipe','pipe','ignore'],timeout:4500,killSignal:'SIGKILL',shell:false})
    const out=[]
    let n=0
    child.stdout.on('data',chunk=>{if((n+=chunk.length)>64000)child.kill('SIGKILL');else out.push(chunk)})
    child.stdin.on('error',()=>{})
    child.on('error',()=>fail(Error('source')))
    child.on('close',code=>{
      if(code!==0||n>64000)return fail(Error('source'))
      try{ok(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(out)))}catch{fail(Error('source'))}
    })
    child.stdin.end(stdin)
  })
}
const oid=async(...args)=>{const result=(await git(...args)).trim();ensure(safeId(result));return result}
export async function readFile(root,id){
  ensure(typeof id==='string'&&Object.hasOwn(catalogue,id))
  const path=catalogue[id],head=await oid(root,['rev-parse','--verify','HEAD^{commit}'])
  const info=await git(root,['ls-tree','-l',head,'--',path])
  const m=/^100644 blob ([a-f0-9]+)\s+(\d+)\t([-\w./]+)\n$/.exec(info)
  ensure(m&&safeId(m[1])&&m[3]===path&&Number(m[2])>0&&Number(m[2])<=28000)
  const text=await git(root,['cat-file','blob',m[1]])
  ensure(safeText(text)&&Buffer.byteLength(text)===Number(m[2]),'privacy')
  return {id,path,head,text,receipt:hash(head+'\n'+path+'\n'+text)}
}
export async function stage(root,change,receipt,authorize){
  const {snapshot,text}=change
  ensure(receipt===change.receipt&&receipt===hash(JSON.stringify([snapshot.receipt,text,change.preview])),'stale')
  const current=await readFile(root,snapshot.id)
  ensure(snapshot.receipt===current.receipt&&snapshot.path===current.path&&snapshot.head===current.head,'stale')
  const tmp=mkdtempSync(join(tmpdir(),'bos-review-'))
  const idx=join(tmp,'index')
  const ref='codex/bos-'+snapshot.id+'-'+randomUUID().slice(0,12)
  try{
    await git(root,['read-tree',current.head],'',idx)
    const sha=await oid(root,['hash-object','-t','blob','-w','--stdin'],text,idx)
    await git(root,['update-index','--add','--cacheinfo','100644,'+sha+','+current.path],'',idx)
    const tree=await oid(root,['write-tree'],'',idx)
    const commit=await oid(root,['commit-tree',tree,'-p',current.head], 'bOS: review '+snapshot.id+' in isolation\n',idx)
    ensure((await git(root,['diff-tree','--no-renames','-r','--name-only','--no-commit-id',current.head,commit])).trim()===current.path)
    ensure(await git(root,['cat-file','blob',commit+':'+current.path])===text)
    await authorize()
    // One ref transaction. The current checkout and its real index are untouched.
    await git(root,['update-ref','--stdin'],'verify HEAD '+current.head+'\ncreate refs/heads/'+ref+' '+commit+'\n',idx)
    return {ref,commit}
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
