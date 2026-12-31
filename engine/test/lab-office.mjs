import {mkdtempSync,mkdirSync,rmSync,writeFileSync,realpathSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {catalogue} from '../dist/runtime/lab/source.mjs'
import {policyText} from '../dist/runtime/lab/news.mjs'

export const demoText='export const greeting="Good morning"\n'
export const answer={summary:'Change the test greeting',edits:[{before:'Good morning',after:'Welcome to the demo'}]}
export function sample(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'bos-sample-')))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:3,retryDelay:75}))
  const edit=(file,text)=>{
    const path=join(root,catalogue[file])
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,text)
  }
  const git=(...args)=>execFileSync('/usr/bin/git',['-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args],{cwd:root,env:{PATH:'/usr/bin:/bin',HOME:'/var/empty',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'},encoding:'utf8'}).trim()
  git('init','--quiet','-b','main')
  // The disposable fixture must not spawn background maintenance that can
  // recreate .git/objects/info during teardown on macOS.
  git('config','maintenance.auto','false')
  git('config','gc.auto','0')
  git('config','user.name','Test')
  git('config','user.email','test@example.test')
  edit('chat',demoText)
  edit('layout','.button {color: blue}\n')
  edit('agent','export const title=<span>Demo</span>\n')
  edit('provider',policyText({release:'0.178.0'}))
  git('add','.')
  git('commit','-qm','TEST')
  return {root,git,edit}
}
export const xml=(title,url)=>'<?xml version="1.0"?><rss><channel><item><title>'+title+'</title><link>'+url+'</link><pubDate>'+new Date().toUTCString()+'</pubDate></item></channel></rss>'
export const changelog='https://learn.chatgpt.com/docs/changelog/#codex'
export const feed=async(url,opts)=>{
  if(opts.credentials!=='omit'||opts.redirect!=='error'||opts.body||Object.hasOwn(opts.headers,'authorization'))throw Error('Unexpected request')
  return new Response(url.includes('npmjs.')?JSON.stringify({name:'@openai/codex',version:'0.179.0'}):
    url.includes('learn.chatgpt.com')?xml('Codex CLI Release: 0.179.0',changelog):xml('Security in model tools','https://openai.com/index/secure'))
}
export const stub=async({phase})=>{phase('writing','test-codex');return answer}
