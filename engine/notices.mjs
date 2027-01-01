import {statSync,writeFileSync,copyFileSync,mkdirSync,readFileSync,existsSync,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
const base=import.meta.dirname
process.chdir(base)
const read=p=>readFileSync(p,'utf8')
const files=['.bundled-web','.server-sources'].flatMap(p=>read('node_modules/'+p).split('\n')).filter(p=>p.includes('/node_modules/')||p.startsWith('node_modules/'))
const roots=new Set([resolve('node_modules/better-sqlite3-multiple-ciphers')])
for(const f of files){
 const m=resolve(f).match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
 if(!m||!existsSync(m[1]+'/package.json')){throw Error('Could not attribute '+f)}
 roots.add(m[1])
}
const pkgs=[...roots].map(path=>{
 const p=JSON.parse(read(path+'/package.json'))
 const docs=readdirSync(path).filter(f=>/^(?:LICENSE|NOTICE|LICENCE|COPYING|copyright)(?:$|[^a-z])/i.test(f))
 return {path,name:p.name,version:p.version,license:p.license,docs}
}).sort((a,b)=>a.name.localeCompare(b.name))

const notices=new Map()
const at=(heading,...body)=>notices.set(heading,body.map(s=>s.trim()).join('\n\n'))
const copyright={
  'react-remove-scroll-bar':'Anton Korzunov',
  'uint8arrays':'Alex Potsides'
}
const template=read('../app/node_modules/react-remove-scroll/LICENSE').trim()
for(const p of pkgs){
  const name=p.name+' '+p.version
  const licenses=p.docs.sort().map(f=>join(p.path,f)).filter(f=>statSync(f).isFile()).map(read)
  // node-redis omits LICENSE from its scoped package (upstream
  // redis/node-redis@522bf7a9851651e877e932107106326587433756).
  if(!licenses.length&&name==='@redis/client 6.4.0')licenses.push(read('licenses/node-redis-6.4.0.txt'))
  if(!licenses.length&&['pg-types','pgpass'].includes(p.name)){
    const terms=read(join(p.path,'README.md')).match(/^Copyright \(c\)[\s\S]*?SOFTWARE\./mu)?.[0]
    if(terms?.includes('Permission is hereby granted'))licenses.push(terms)
  }
  if(!licenses.length&&p.name==='saxes')licenses.push(read('licenses/saxes.txt'))
  if(!licenses.length&&copyright[p.name]&&p.license==='MIT'){
    licenses.push(template.replace('2017 Anton Korzunov',copyright[p.name]))
  }
  if(!licenses.length)throw Error('Missing license for '+name)
  at(name,...licenses)
}
at('Compiled dependencies',read('dist/runtime/core.mjs.LEGAL.txt'))
const ical=pkgs.find(p=>p.name==='ical.js')
const target='dist/web/licenses/'
mkdirSync(target,{recursive:true})
// Preserve the unmodified, human-readable module sources (MPL 2.0) as
// inert, downloadable text instead of loading them into a browser.
const ics=join(ical.path,'lib')
const sources={}
for(const file of readdirSync(ics,{recursive:true}).sort()){
  if(!statSync(join(ics,file)).isFile())continue
  sources['lib/'+file]=read(join(ics,file))
}
if(!Object.keys(sources).length)throw Error('Missing calendar sources')
sources.LICENSE=read(join(ical.path,'LICENSE'))
writeFileSync(target+'ical-source.json',JSON.stringify(sources)+'\n')
for(const face of ['manrope','heebo']){
  const license=read('../site/launch/assets/'+face+'-license.txt')
  if(!license.includes('SIL Open Font License'))throw Error('Missing font license')
  at(face+' web font',license)
}
const preamble=['Workspace bOS '+workspaceVersion,'Portions © 2025 Reown, Inc. All Rights Reserved',
  'Original calendar library source and license (MPL 2.0): /licenses/ical-source.json',
  'https://github.com/kewisch/ical.js/tree/v'+ical.version,
  'The following third-party notices apply to the respective components included in this application.'].join('\n')
const output=preamble+'\n'+[...notices].map(([name,content])=>'\n'+'-'.repeat(64)+'\n'+name+'\n'+'-'.repeat(64)+'\n'+content+'\n').join('')
writeFileSync('dist/THIRD-PARTY-NOTICES.txt',output)
copyFileSync('dist/THIRD-PARTY-NOTICES.txt',target+'notices.txt')
console.log('Third-party components',notices.size-1)
