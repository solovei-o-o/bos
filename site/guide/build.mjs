// Compile static public documentation. This builder never reads a deployment
// account or a working database. All raw downloads must already be signed.
import {dirname,join,resolve} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,existsSync,realpathSync,lstatSync} from 'node:fs'
import {fileSha256 as fingerprint} from '../../tools/file-digest.mjs'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'
import {audit} from '../../tools/catalog.mjs'
import {labels,names} from './strings.mjs'
import {docs,escape as esc,markdown} from './library.mjs'
const home=import.meta.dirname,repo=resolve(home,'../..')
const read=f=>readFileSync(f,'utf8')
const folder=d=>{mkdirSync(d,{recursive:true});assert.equal(d,realpathSync(d));return d}
const write=(name,s)=>{folder(dirname(name));if(existsSync(name))assert(lstatSync(name).isFile()&&lstatSync(name).nlink===1);writeFileSync(name,s)}
const prefix=lang=>lang==='uk'?'/':'/'+lang+'/'
const svg=(path,other='')=>`<svg aria-hidden="true" viewBox="0 0 24 24" ${other}><path d="${path}"/></svg>`
const arrow=svg('M4 12h16m-7-7 7 7-7 7','class="forward"'),down=svg('M12 3v12m-6-6 6 6 6-6M4 16v4h16v-4')
const logo=`<img src="/logo.svg" height="35" width="35" alt="">bOS`
export function layout(locale,key,title,origin,body,release){
  const t=labels[locale],base=prefix(locale),guide=base+'guide/'
  const options=Object.keys(labels).map(id=>`<option lang="${id}" value="${id}" ${id===locale?'selected':''}>${names[id]}</option>`).join('')
  return `<!doctype html><html lang="${locale}" dir="${locale==='he'?'rtl':'ltr'}"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#f6f7f5"><title>${esc(title)} · bOS ${esc(release?.version??'8.0.0')}</title>
  <link rel="canonical" href="${origin+guide+key}"><link rel="icon" href="/logo.svg">
  <link rel="stylesheet" href="/guide/guide.css"><script defer src="/guide/guide.js"></script></head>
  <body><div class="wrap"><header><a class="logo" dir="ltr" href="${base}">${logo}</a>
  <nav aria-label="${t.nav}"><a href="/demo/?lang=${locale}">${t.demo}</a>
  <label class="lang">${svg('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18')}${locale.toUpperCase()}<select aria-label="Language">${options}</select></label>
  <a class="cta" href="${base}${release?'cloud/':'install/'}">${t.setup}</a></nav></header>
  <main>${body}</main><footer><a class="logo" dir="ltr" href="${base}">${logo}</a><a href="${guide}">${t.guide}</a><a href="${guide}license/">Apache-2.0</a><a href="${guide}notice/">© 2026 Oleksandr Solovei</a></footer></div></body></html>`
}
const graph=`<svg viewBox="0 0 416 144" aria-hidden="true" class="chart" preserveAspectRatio="xMidYMid meet">
  <defs><linearGradient id="mint" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#75f7cb" stop-opacity=".24"/><stop offset="1" stop-color="#75f7cb" stop-opacity="0"/></linearGradient></defs>
  <path d="M5 22H411M5 58H411M5 94H411M5 130H411" stroke="white" stroke-opacity=".12" stroke-width="1"/>
  <path d="M5 24H86V29H295V18H320V79H411V106H5Z" fill="url(#mint)" stroke="none"/>
  <path d="M5 24H86V29H295V18H320V79H411" stroke="#92efd1" stroke-width="3"/>
  <path d="M201 29V126H295V79" stroke="#ffb29a" stroke-dasharray="5 7" stroke-width="2.5"/>
  <circle cx="201" cy="126" r="12" stroke="none" fill="#ffb29a" opacity=".18"/><circle cx="201" cy="126" r="5" fill="#ffb29a" stroke="none"/>
  <circle cx="320" cy="79" r="4" fill="#92efd1" stroke="none"/></svg>`
export function cover(id,origin,pin,bundle,sha,release){
  const t={...labels[id],...release?.labels},base=prefix(id),guide=base+'guide/',demo='/demo/?lang='+id
  const files=release?'/cloud/files/':'/download/'
  const request=release?.request??t.prompt(origin+files+bundle,sha)
  const branch='codex://new?prompt='+encodeURIComponent(request)
  const steps=[
    [t.test,t.trial,t.demo,demo],
    [t.local,t.checkout,t.fork,guide+(release?'agents/':'start/')],
    [t.server,t.live,'bOS Server',base+(release?'cloud/#local':'install/#server')]
  ].map(([title,info,cta,url],i)=>`<div><span class="step">0${i+1}</span><h3>${title}</h3><p>${info}</p><a href="${url}">${cta}${arrow}</a></div>`).join('')
  const list=(release?.catalog??docs).map(([key,,lang,name])=>`<li><a href="${guide+key}/"><span dir="auto" lang="${lang}">${esc(name)}</span><small dir="ltr">${lang.toUpperCase()}</small>${arrow}</a></li>`).join('')
  return layout(id,'',t.guide,origin,`<section class="hero">
    <div><p class="eyebrow"><bdi>${t.tag}</bdi></p><h1>${t.headline}</h1><p class="lead">${t.lead}</p>
    <div class="actions"><a class="cta" id="codex" href="${esc(branch)}">${t.open}${arrow}</a>
    <a class="cta secondary" id="bundle" download href="${files}${bundle}">${down}${t.code}</a></div>
    <p class="hint">${t.how}</p><details class="prompt"><summary>${t.show}</summary><p dir="auto" id="request">${esc(request)}</p>
    <button class="copy" data-ok="${t.copied}" data-fail="${t.select}">${t.copy}</button><p class="hint" role="status"></p></details></div>
    <aside class="forecast"><div class="group"><bdi dir="ltr">bOS Finance</bdi><span class="tiny">${t.synthetic}</span></div>
    <h3>${t.risk}</h3>${graph}<p class="key"><span>${t.baseline}</span><span>${t.moved}</span></p><div class="group"><bdi class="amount" dir="ltr">−$12,500</bdi>
    <a class="cta" id="finance" href="${demo}&amp;view=finance">${t.review}${arrow}</a></div></aside>
  </section><section class="panel path" aria-label="${t.steps}">${steps}</section>
  <section class="panel inside" id="library"><div><h2>${t.private}</h2><p>${t.intro}</p><a class="more" href="${base}${release?'cloud/':'install/'}">${t.setup}${arrow}</a>${release?.handbook?'<p>'+release.handbook+'</p>':''}</div><ul class="library">${list}</ul></section>
  <section class="panel inside" id="verify"><div><h2>${t.auth}</h2><p>${t.sha}</p></div><div class="downloads" dir="ltr">
    <div><a href="${files}${bundle}" download>${bundle}</a><code>SHA-256 · ${sha}</code></div>
    ${release?`<div><a href="${files}release-key.sha256" download>ML-DSA-65 · bOS Server</a><code>SPKI SHA-256 · ${pin}</code></div>
    <div><a href="${files}SHA256SUMS.txt" download>SHA256SUMS.txt</a><a href="${base}cloud/#local">${t.server} ${arrow}</a></div>`:`<div><a href="/download/catalog.json" download>ML-DSA-65 · catalog.json</a><code>SPKI SHA-256 · ${pin}</code></div>
    <div><a href="/download/SHA256SUMS.txt" download>SHA256SUMS.txt</a>
    <a href="/download/handbook/tools/catalog.mjs" download>tools/catalog.mjs</a></div>`}</div></section>`,release)
}

export function exportBooks(output){
  const base=realpathSync(output)
  assert(!base.startsWith(repo+'/app/')&&base!==repo)
  for(const file of [...docs.map(d=>d[1]),'tools/catalog.mjs','engine/instructions/check-receipt.mjs']){
    const to=join(base,'handbook',file)
    folder(dirname(to))
    write(to,read(join(repo,file)))
  }
}
export function guide(output,pin,origin){
  assert(new URL(origin).origin===origin&&origin.startsWith('https://'))
  const root=realpathSync(output),downloads=join(root,'download')
  audit(downloads,pin)
  const want=(f)=>join(downloads,'handbook',f)
  const bundle='bOS-8.0.0-source.bundle',sha=fingerprint(join(downloads,bundle))
  for(const [,name] of docs)assert.equal(read(want(name)),read(join(repo,name)))
  for(const id of Object.keys(labels)){
    const base=prefix(id),section=base+'guide/',t=labels[id],folder=join(root,section)
    write(join(folder,'index.html'),cover(id,origin,pin,bundle,sha))
    for(const [key,name,lang,title] of docs){
      const raw=read(want(name))
      const content=/\.md$/.test(name)?markdown(name,raw,section):'<h1>'+esc(title)+'</h1><pre dir="ltr">'+esc(raw)+'</pre>'
      const page=layout(id,key+'/',title,origin,`<article class="article">
        <div class="group"><a href="${section}#library">${t.back}</a>
        <a href="/download/handbook/${name}" download>${t.text} ↓</a></div>
        <div class="source" dir="ltr" lang="${lang}">${content}</div></article>`)
      write(join(folder,key,'index.html'),page)
    }
  }
  for(const file of ['guide.css','guide.js'])write(join(root,'guide',file),read(join(home,file)))
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  const [mode,where,pin,host,...extra]=process.argv.slice(2)
  assert(where&&!extra.length)
  if(mode==='books')exportBooks(where)
  else if(mode==='render')guide(where,pin,host)
  else throw Error('books DOWNLOAD_DIR or render WEB_DIR PIN https://public-origin.example')
}
