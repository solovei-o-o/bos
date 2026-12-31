// Optional, explicitly requested public release. The source exporter checks
// the clean worktree, file allowlist, credentials, licenses and media. It
// creates a new, single-commit repository with no history or private remote.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'

export function template(store){
  const folder=mkdtempSync(join(tmpdir(),'bos-public-'))
  const cwd=join(folder,'template')
  try{
    const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:'/var/empty',GIT_CONFIG_GLOBAL:'/dev/null',
      GIT_CONFIG_NOSYSTEM:'1',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0'}
    const source=JSON.parse(execFileSync(process.execPath,[resolve(import.meta.dirname,'../../tools/public.mjs'),cwd],{env,encoding:'utf8'}))
    const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','pack.threads=1',...args],{cwd,env,maxBuffer:25*1024*1024})
    assert.equal(git('rev-list','--all','--count').toString().trim(),'1')
    assert.equal(git('rev-parse','main').toString().trim(),source.commit)
    assert.equal(git('remote').length,0)
    const tree=git('rev-parse','main:').toString().trim()
    // Make a normal clone check out the template on a fresh machine, even
    // when the user's initial branch is called master.
    assert.equal(git('symbolic-ref','HEAD').toString().trim(),'refs/heads/main')
    const archive=git('bundle','create','-','refs/heads/main','HEAD')
    const file=store('.bundle',archive)
    return {tree,bytes:archive.length,file,sha:createHash('sha256').update(archive).digest('hex')}
  }finally{rmSync(folder,{recursive:true,force:true})}
}
