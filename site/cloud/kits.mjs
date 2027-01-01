// The registrar contains no executable package code. Only entries from
// the independent, reviewed release receipt can become public downloads.
import {kitCopy} from './kit-copy.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

import {workspaceVersion as version} from '../../app/lib/workspace-version.mjs'
export {version}
const titles={codex:'Codex',openclaw:'OpenClaw',hermes:'Hermes Agent',qwencode:'Qwen Code'}
const clients=Object.keys(titles)
const server='Workspace-bOS-'+version+'-server.tar.gz'
const files=[server,...clients.map(agent=>'bOS-'+version+'-'+agent+'.tar.gz')]
const extras=['server.sha256','agents.sha256','agents.json','release-key.sha256']
const digest=value=>createHash('sha256').update(value).digest('hex')
const sha=/^[a-f0-9]{64}$/

export function readKits(folder,pins,emit){
  assert(lstatSync(folder).isDirectory())
  assert.deepEqual(Object.keys(pins).sort(),[...files,...extras].sort())
  const catalog=new Map()
  for(const name of [...files,...extras]){
    const path=join(folder,name),s=lstatSync(path)
    assert(s.isFile()&&s.nlink===1&&s.size>0&&s.size<25*1024*1024,name)
    assert.match(pins[name],sha)
    const data=readFileSync(path)
    assert.equal(digest(data),pins[name],name)
    catalog.set(name,data)
  }
  const read=k=>catalog.get(k).toString('utf8')
  const pin=read(extras[3]).trim()
  assert.match(pin,sha)
  assert.equal(read(extras[0]),pins[server]+'  '+server+'\n')
  assert.equal(read(extras[1]),files.slice(1).map(f=>pins[f]+'  '+f+'\n').join(''))
  const items=clients.map((agent,i)=>{
    const file=files[i+1]
    return {agent,title:titles[agent],file,sha256:pins[file],bytes:catalog.get(file).length}
  })
  assert.deepEqual(JSON.parse(read('agents.json')),{version,files:items})
  const list=[{agent:'server',file:server,sha256:pins[server],bytes:catalog.get(server).length},...items]
  for(const [name,data] of catalog)emit(name,data)
  return {list,pin}
}

const esc=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const destination=file=>'/cloud/files/'+file
const origin='https://b10s.click'
const link=({file,bytes},text)=>'<a class="btn kit-download" href="'+destination(file)+'" download><span aria-hidden="true">↓</span>'+esc(text)+' <bdi dir="ltr">'+(bytes>=1000000?(bytes/1000000).toFixed(1)+' MB':Math.ceil(bytes/1000)+' KB')+'</bdi></a>'
const instructions=(lang,topic,title)=>'<a class="guide-link" href="'+(lang==='uk'?'/':'/'+lang+'/')+'guide/'+topic+'/">'+esc(title)+' <bdi dir="ltr">UK ↗</bdi></a>'
// The shell snippet operates offline on a downloaded archive from a trusted source.
// It creates a new folder. It only starts the tenant on localhost. No sudo, curl,
// eval, global package manager or consent on the user's behalf.
export function setupLines({file,agent,sha256},pin){
  assert(files.includes(file)&&[...clients,'server'].includes(agent))
  assert.match(sha256,sha)
  assert.match(pin,sha)
  const server=agent==='server',dir=server?'Workspace-bOS-'+version:file.slice(0,-7)
  const home=server?'bos-local-'+version:'bos-'+agent+'-'+version
  const verify="node -e 'const fs=require(\"node:fs\"),c=require(\"node:crypto\"); const data=fs.readFileSync(process.argv[1]); if(c.createHash(\"sha256\").update(data).digest(\"hex\")!==process.argv[2]) throw Error(\"SHA-256 mismatch\")' "
  return [
    '(',
    'set -eu',
    'umask 077',
    'export BOS_RELEASE_PIN='+pin,
    'archive='+file,
    verify+'"$archive" '+sha256,
    'dest="$HOME/'+home+'"',
    ...(server?['export BOS_HOME="$HOME/.bos-local"','if test -e "$BOS_HOME"; then echo "BOS_HOME already exists"; exit 1; fi']:
      ['office="$PWD/connection.json"','test -f "$office" || { echo "Missing connection.json"; exit 1; }']),
    'mkdir "$dest"',
    'tar -xzf "$archive" -C "$dest"',
    'cd "$dest/'+dir+'"',
    'node verify.mjs --pin "$BOS_RELEASE_PIN"',
    ...(server?['node launch.mjs up']:['node start.mjs test "$office"','node start.mjs up "$office"']),
    ')'
  ].join('\n')
}

export function againLines({agent,file},pin){
  const host=agent==='server'
  assert(files.includes(file)&&[...clients,'server'].includes(agent))
  assert.match(pin,sha)
  const home=host?'bos-local-'+version:'bos-'+agent+'-'+version
  const dir=host?'Workspace-bOS-'+version:file.slice(0,-7)
  return [
    '(',
    'set -eu',
    'umask 077',
    'export BOS_RELEASE_PIN='+pin,
    ...(host?['export BOS_HOME="$HOME/.bos-local"']:['office="$PWD/connection.json"']),
    'cd "$HOME/'+home+'/'+dir+'"',
    'node verify.mjs --pin "$BOS_RELEASE_PIN"',
    host?'node launch.mjs start':'node start.mjs start "$office"',
    ')'
  ].join('\n')
}

const glyph={
  server:'M4 3h16v7H4z M4 14h16v7H4z M7 6.5h2 M7 17.5h2',
  codex:'M3 4h18v16H3z M7 9l3 3-3 3 M13 15h4',
  openclaw:'M9 10Q2 12 4 3l3 4 3-2-1 5 M15 10Q22 12 20 3l-3 4-3-2 1 5 M8 10c-4 3 2 11 4 11s8-8 4-11M10 14h.3M14 14h.3M5 14l-2 1M19 14l2 1',
  hermes:'M3 21 17 7 M7 17l-1-5a4 4 0 0 1 1-3l5-5a5 5 0 0 1 8 7l-4 4h-3l1 2-2 1z',
  qwencode:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10',
}
const tabIcon=k=>'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyph[k]+'"/></svg>'
function snippet(id,title,content,t,dir){
  return '<details class="how"><summary>'+esc(title)+'</summary>'+
    '<textarea id="'+id+'" rows="6" readonly spellcheck="false" dir="'+dir+'" aria-label="'+esc(title)+'">'+esc(content)+'</textarea>'+
    '<div><button hidden class="clip" type="button" aria-controls="'+id+'" data-success="'+esc(t.ready)+'" data-fallback="'+esc(t.manual)+'">'+esc(t.copy)+'</button><output role="status"></output></div></details>'
}
function tool(entry,pin,t,lang){
  const {file,agent,sha256}=entry,isHost=agent==='server',id='kit-'+agent
  const prompt=t.prompt+'\n\n'+origin+destination(file)+'\nSHA-256 '+sha256+'\nML-DSA-65 · '+pin
  const content=isHost?t.hostIntro:t.clientIntro
  const path=isHost?'https://localhost:8864/work':''
  const extra=isHost?t.hostExtra:t.clientExtra
  return '<section class="kit-item" id="'+id+'" aria-labelledby="tab-'+agent+'">'+
    '<div class="kit-id"><h3>'+esc(isHost?t.hostTitle:entry.title)+'</h3>'+link(entry,t.get)+'</div>'+
    '<p class="platform">'+esc(t.node)+' &nbsp;·&nbsp; '+(isHost?'OpenSSL · '+esc(t.platform):esc(t.client)+' <bdi>'+esc(entry.title)+'</bdi>')+'</p>'+
    '<p>'+esc(content)+'</p>'+
    (isHost?'':'<p class="kit-privacy">'+esc(t.profile)+'</p>')+
    '<p class="kit-verify">'+esc(t.check)+'</p>'+
    '<details class="how kit-hash"><summary>'+esc(t.more)+'</summary><bdi dir="ltr">'+file+'</bdi><code dir="ltr">SHA-256 '+sha256+'</code>'+
      '<span>'+esc(t.pin)+'</span><code dir="ltr">ML-DSA-65 '+pin+'</code></details>'+
    (isHost?snippet('prep-'+agent,t.agentPrompt,prompt,t,lang==='he'?'rtl':'ltr'):'')+
    snippet('first-'+agent,t.first,setupLines(entry,pin),t,'ltr')+
    snippet('again-'+agent,t.again,againLines(entry,pin),t,'ltr')+
    (isHost?'<p>'+esc(t.visit)+' <bdi dir="ltr">'+path+'</bdi></p>':'')+
    '<p>'+esc(extra)+'</p></section>'
}
export function localSection(lang,kits,setup){
  const t=kitCopy[lang]
  const tabs=kits.list.map(({agent,title})=>{
    const host=agent==='server'
    return '<a id="tab-'+agent+'" href="#kit-'+agent+'" data-app="'+agent+'">'+tabIcon(agent)+
      '<span><b>'+esc(host?t.server:title)+'</b><small>'+esc(host?t.serverHint:t.clientHint)+'</small></span></a>'
  }).join('')
  return '<section id="local" data-kits>'+
    '<div class="owner-cloud"><div><strong dir="ltr">BitLaunch + Vast.ai</strong><p>'+esc(setup.welcome.start[0])+'</p></div>'+
    '<a class="btn" href="'+esc(setup.setup)+'">'+esc(setup.local)+' <bdi dir="ltr">↗</bdi></a></div>'+
    '<div class="heading"><div><strong>'+esc(t.tag)+'</strong><h2>'+esc(t.title)+'</h2></div><p>'+esc(t.intro)+'</p></div>'+
    '<div class="kit-layout"><div class="kit-menu" aria-label="'+esc(t.choose)+'">'+tabs+'</div><div class="kit-content">'+
    kits.list.map(entry=>tool(entry,kits.pin,t,lang)).join('')+'</div></div>'+
    '<div class="kit-notes"><small>'+esc(t.external)+'</small>'+
      instructions(lang,'local',t.readme)+instructions(lang,'workspace',t.daily)+
      '<a class="guide-link" href="'+destination('agents.json')+'"><bdi>agents.json ↗</bdi></a></div></section>'
}
export {kitCopy}
