import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {content,base,locales} from './content.mjs'
import {escape as esc} from '../../guide/library.mjs'
import {processes} from './processes.mjs'
import {version} from '../kits.mjs'
import {planTypes,prefix} from '../../install/logic.mjs'
import {referenceVPS,cpuPlans} from '../../install/prices.mjs'
import {models,diskFor} from '../../../engine/runtime/x/catalog.mjs'
const require=createRequire(new URL('../../../app/package.json',import.meta.url))
const icons=require('lucide-react'),{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server')
const icon=(name,size=24)=>renderToStaticMarkup(createElement(icons[name],{size,strokeWidth:1.75,'aria-hidden':'true'}))
const labels={uk:'Українська',en:'English',ru:'Русский',he:'עברית'}
const paths={cloud:'Cloud',local:'LaptopMinimal',server:'Server'}
const file=(name)=>readFileSync(new URL(name,import.meta.url),'utf8')
const hashed=name=>{
 const data=file(name),id=createHash('sha256').update(data).digest('hex').slice(0,20)
 return {data,path:'/cloud/x-'+id+'.'+name.split('.').at(-1)}
}
const style=hashed('front.css'),script=hashed('front.js')
export const resources=[style,script]
const choose=(t,active)=>'<div class="places">'+Object.entries(paths).map(([p,s])=>
 '<a data-go="'+p+'" href="'+(active?'':'install/')+'#'+p+'"'+(active&&p==='cloud'?' aria-current="location"':'')+'>'+icon(s,42)+'<span>'+t[p]+'</span>'+(active?'':icon('ArrowUpRight',20))+'</a>').join('')+'</div>'
const demo=l=>'/demo/?lang='+l
function navigation(l,t,setup){
 const root=base(l)
 const links='<a href="'+root+'#products">'+t.nav+'</a><a data-open-catalog href="'+prefix+'#apps/'+l+'">'+t.catalog+'</a><a data-process-link hidden href="'+root+'#workflows">'+t.flows+'</a><a href="'+prefix+'#cost/'+l+'">'+t.prices+'</a><a href="'+root+'guide/">'+t.docs+'</a>'
 const langs=locales.map(lang=>'<a data-lang="'+lang+'" lang="'+lang+'" dir="auto" href="'+base(lang)+(setup?'install/':'')+'"'+(l===lang?' aria-current="page"':'')+'>'+labels[lang]+'</a>').join('')
 return '<a class="skip" href="#main">'+t.skip+'</a><header><a class="wordmark" dir="ltr" href="'+root+'" aria-label="bOS X"><b>bOS</b> <i>X</i></a>'+
 '<nav>'+links+'</nav><div class="right"><details class="lang"><summary aria-label="'+t.language+'">'+icon('Globe',21)+' '+(l==='uk'?'UA':l.toUpperCase())+' '+icon('ChevronDown',16)+'</summary><div>'+langs+'</div></details>'+
 (setup?'<a class="button mini" href="'+demo(l)+'">'+icon('Play',17)+t.demo+'</a>':'<a class="button mini" href="'+root+'install/">'+t.launch+icon('ArrowUpRight',18)+'</a>')+
 '<details class="mobile"><summary aria-label="'+t.menu+'">'+icon('Menu')+'</summary><div>'+links+'</div></details></div></header>'
}
const stamp=label=>'<p class="stamp"><i></i><bdi>bOS X</bdi><span>/</span>'+label+'</p>'
function home(l,t){
 const root=base(l)
 return '<main id="main"><section class="hero"><div>'+stamp(t.infra)+
 '<h1>'+t.top+'<br>'+t.bottom+' <em>'+t.ai+'</em></h1><p class="lede">'+t.product+'<br>'+t.storage+'</p>'+
 '<div class="actions"><a class="button primary" href="'+root+'install/">'+t.start+icon('ArrowRight')+'</a>'+
 '<a class="button" href="'+demo(l)+'">'+icon('Play')+t.demo+'</a></div></div>'+
 '<img fetchpriority="high" src="/cloud/office-x.webp" width="1024" height="1024" alt=""></section>'+
 '<section class="where"><h2>'+t.title+'</h2>'+choose(t,false)+'</section>'+
 '<section id="products"><a class="scene" id="tour" href="'+root+'cloud/orbit/" aria-label="'+t.orbit+'"><img loading="lazy" src="/cloud/preview.png" width="1600" height="1000" alt=""></a>'+
 '<div><h2>'+t.first+'</h2><p>'+t.action+'</p><div class="tours"><a href="'+root+'cloud/orbit/">'+icon('Box')+t.orbit+icon('ArrowUpRight')+'</a><a href="'+root+'cloud/first-day/">'+icon('UsersRound')+t.play+icon('ArrowUpRight')+'</a><a href="'+demo(l)+'&amp;view=finance">'+icon('Wallet')+t.finance+icon('ArrowUpRight')+'</a></div></div></section>'+processes(l,icon)+'</main>'
}
function picker(l,t){
 const config={cloud:['gpu','cpu','web'],local:['cpu'],server:['cpu','gpu','web']}
 const iconSet={cloud:'Orbit',local:'LaptopMinimal',server:'Server'}
 const pane=(where,mode)=>{
   const local=where==='local',own=where==='server',gpu=mode==='gpu',web=mode==='web'
   const variants=gpu?['35b','9b','4b']:web?['web']:own?['9b','4b','35b']:['9b','4b']
   const modelText=id=>id==='web'?t.onlyOffice:'Qwen '+id.toUpperCase()
   const buttons=variants.map((id,i)=>{
     const capacity=web?'4 GB RAM':gpu?models[id].vram+' GB VRAM':models[id].ram+' GB RAM'
     return '<button class="model" data-model="'+id+'" type="button" aria-pressed="'+(i===0)+'"><i></i><b>'+modelText(id)+'</b><span>'+icon(web?'Globe':'Cpu',19)+(web?'Web':mode.toUpperCase())+'</span><span>'+icon(gpu?'MemoryStick':'CircuitBoard',20)+'<bdi>'+capacity+'</bdi></span></button>'
   }).join('')
   const sidebar=variants.map((id,i)=>{
     const plan=planTypes[gpu?'vast':id]
     const route=(local?'local':own?'own':gpu?'cloud':'cpu')+'/'+l+'/'+(gpu?'gpu-':'')+id
     const price=(web?referenceVPS:cpuPlans[id])
     const facts=local?['Mac · Apple silicon','Ubuntu · x86-64 / ARM64',models[id].ram+' GB RAM · '+(models[id].size/1e9).toFixed(2)+' GB '+t.model]:
       [plan.cpu+' vCPU · '+plan.ram+' GB RAM',t.disk+' · '+plan.disk+' GB'+(gpu?' + Vast.ai · '+diskFor(id)+' GB':''),own?'Ubuntu 24.04 · TCP 80/443':gpu?'BitLaunch + Vast.ai':'BitLaunch']
     const cost=local?t.localCost:own?(gpu?t.ownGpu:t.command):gpu?'':'$'+price.monthly+' · '+t.limit
     return '<div class="spec" data-for="'+id+'" '+(i?'hidden':'')+'><h3>'+t.needs+'</h3><ul>'+facts.map(f=>'<li>'+icon('Check')+'<bdi>'+f+'</bdi></li>').join('')+'</ul>'+
       (cost?'<p>'+cost+'</p>':'')+(!own&&!local&&!gpu?'<small>'+price.asOf.slice(0,10)+' · '+t.estimate+'</small>':'')+
       (!own&&gpu?'<a class="estimate" href="'+prefix+'#cost/'+l+'/auto/'+id+'">'+t.calc+icon('ArrowUpRight',19)+'</a>':'')+
       '<a class="button primary" data-continue href="'+prefix+'#'+route+'">'+(own?t.receive:local?t.machine:t.next)+icon('ArrowRight')+'</a></div>'
   }).join('')
   const name=local?t.laptop:own?t.fresh:gpu?'BitLaunch + Vast.ai':'BitLaunch'
   return '<div class="pick" data-place="'+where+'" data-chip="'+mode+'"'+(where==='cloud'&&gpu?'':' hidden')+'><div>'+
    '<h2>'+icon(iconSet[where],36)+name+'</h2>'+
    (!local?'<div role="group" aria-label="'+t.compute+'" class="compute">'+config[where].map(key=>'<button type="button" data-choice="'+key+'" aria-pressed="'+(mode===key)+'">'+(key==='web'?t.noAI:key.toUpperCase())+'</button>').join('')+'</div>':'')+
    '<p class="description">'+(local?t.localInfo:(own?t.ownInfo+' ':'')+t[mode+'Info'])+'</p><div role="group" aria-label="'+t.model+'" class="models">'+buttons+'</div></div><aside aria-live="polite">'+sidebar+'</aside></div>'
 }
 return '<main class="setup" id="main">'+stamp(t.launchpad)+'<h1 id="new">'+t.title+'</h1><p class="lede">'+t.lead+'</p>'+
 '<a hidden class="resume" href="'+prefix+'#'+l+'">'+t.resume+' →</a>'+choose(t,true)+
 Object.entries(config).flatMap(([w,chips])=>chips.map(m=>pane(w,m))).join('')+
 '<noscript><a class="button" href="'+prefix+'#'+l+'">'+t.launch+'</a></noscript>'+
 '<details class="team" id="join"><summary>'+t.join+' <span>'+t.team+icon('ChevronDown',18)+'</span></summary><p>'+t.invite+' <a href="'+base(l)+'cloud/first-day/">'+t.play+' ↗</a></p></details></main>'
}
export function front(l,setup){
 const t=content(l),root=base(l),path=setup?'install/':''
 const title=setup?t.title:t.top+' '+t.bottom+' '+t.ai
 const urls=locales.map(k=>'<link rel="alternate" hreflang="'+k+'" href="https://b10s.click'+base(k)+path+'">').join('')
 return '<!doctype html>\n<html lang="'+l+'" dir="'+(l==='he'?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#050611">'+
 '<title>bOS X · '+esc(title)+'</title><meta name="description" content="'+esc(setup?t.lead:t.product+' '+t.storage)+'"><link rel="canonical" href="https://b10s.click'+root+path+'">'+urls+
 '<link rel="icon" href="/logo.svg"><link rel="stylesheet" href="'+style.path+'"><script defer src="'+script.path+'"></script></head>'+
 '<body><div class="page">'+navigation(l,t,setup)+(setup?picker(l,t):home(l,t))+
 '<footer><bdi>bOS X · '+version+'</bdi><a data-collection download href="/cloud/files/bOS-'+version+'-packages.zip">'+t.packages+' <bdi dir="ltr">ZIP ↓</bdi></a><a href="'+root+'guide/care/">'+t.care+'</a><a href="'+root+'cloud/#files">'+t.dev+'</a><a href="'+root+'guide/principles/">'+t.principles+'</a><a href="'+root+'cloud/mac/">'+t.old+'</a></footer></div></body></html>'
}
