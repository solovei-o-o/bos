import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,lstatSync,realpathSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID,createHash} from 'node:crypto'
import {containsCredential} from '../core.mjs'
import {readSyntax,cssSyntax} from './syntax.mjs'
import {advance} from './news.mjs'

// A deliberately small working set. Only tracked, committed blobs from HEAD.
// No untracked files, paths from a prompt, hooks, login data, fixtures, .env,
// package scripts, or commands through a model. Add folders in reviewed code.
const team='app/components/team/'
export const catalogue=Object.freeze({
  chat:team+'space/intent.ts',
  agent:team+'agent-bar.tsx',
  layout:team+'agent-bar.css',
  space:team+'space/layout.ts',
  playback:team+'space/script.ts',
  liquidity:team+'ledger/Liquidity.tsx',
  payments:team+'ledger/Queue.tsx',
  reports:team+'ledger/Reports.tsx',
  core:team+'ledger/pulse.tsx',
  finance:'engine/runtime/finance/read.mjs',
  guide:'docs/DEVELOPMENT.md',
  provider:'app/lib/provider-profile.ts',
})
const ensure=(v,why='source')=>{if(!v)throw Error(why)}
const hash=value=>createHash('sha256').update(value).digest('hex')
const safeId=s=>/^[0-9a-f]{40}(?:[a-f0-9]{24})?$/.test(s)
const safeText=text=>typeof text==='string'&&!/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/u.test(text)&&!containsCredential(text)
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
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const syntax=(path,text)=>{
  if(path.endsWith('.md'))return 'text'
  if(path.endsWith('.css')){cssSyntax(text);return 'css'}
  readSyntax(text,{sourceType:'module',plugins:[...path.endsWith('.mjs')?[]:['typescript'],...path.endsWith('tsx')?['jsx']:[]]})
  return 'module'
}
export function review(snapshot,answer){
  ensure(snapshot.id!=='provider'&&shape(answer,['summary','edits'])&&Array.isArray(answer.edits)&&
    answer.edits.length>0&&answer.edits.length<=6&&safeText(answer.summary)&&answer.summary.trim()&&answer.summary.length<=400,'proposal')
  const edits=answer.edits.map(item=>{
    ensure(shape(item,['before','after'])&&safeText(item.before)&&safeText(item.after)&&item.before.trim()&&
      item.before!==item.after&&item.before.length<=2500&&item.after.length<=3500,'proposal')
    const index=snapshot.text.indexOf(item.before)
    ensure(index>=0&&index===snapshot.text.lastIndexOf(item.before),'ambiguous')
    return {...item,index}
  }).sort((a,b)=>a.index-b.index)
  let text='',cursor=0
  for(const {before,after,index} of edits){
    ensure(index>=cursor,'ambiguous')
    text+=snapshot.text.slice(cursor,index)+after
    cursor=index+before.length
  }
  text+=snapshot.text.slice(cursor)
  return checked(snapshot,answer.summary,edits,text)
}
export function revision(snapshot,news){
  ensure(snapshot.id==='provider')
  const text=advance(snapshot.text,news)
  return checked(snapshot,'Codex '+news.release,[{before:snapshot.text,after:text,index:0}],text)
}
function checked(snapshot,summary,edits,text){
  ensure(text!==snapshot.text&&text.trim()&&safeText(text)&&Buffer.byteLength(text)<=32000,'proposal')
  let parser
  try{parser=syntax(snapshot.path,text)}catch{throw Error('syntax')}
  // A clean parse is only a first gate. No proposed module is run or imported.
  const preview={summary,parser,edits:edits.map(({index,before,after})=>({line:snapshot.text.slice(0,index).split('\n').length,before,after}))}
  return {snapshot,text,receipt:hash(JSON.stringify([snapshot.receipt,text,preview])),preview}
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
