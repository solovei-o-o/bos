import edition from '../../package.json' with {type:'json'}

// Browser code is identical online and in an exported, self-contained copy.
// It cannot make requests or submit data. The full table is rendered by the server.
export const schemaBrowser=String.raw`
(()=>{
const $=s=>document.querySelector(s)
const $$=s=>[...document.querySelectorAll(s)]
const search=$('#find'),total=$('#count'),empty=$('#empty')
function refresh(){
 const q=search.value.trim().toLowerCase()
 let tables=0,cols=0
 for(const card of $$('article')){
  const full=card.id.includes(q)
  let visible=0
  for(const col of card.querySelectorAll('[data-field]')){
   const show=full||col.textContent.toLowerCase().includes(q)
   col.hidden=!show
   if(show)visible++
  }
  card.hidden=visible===0
  if(visible>0)tables++
  cols+=visible
 }
 for(const group of $$('section')){
  const count=group.querySelectorAll('article:not([hidden])').length
  group.hidden=!count
  const link=$('[href="#'+group.id+'"]')
  if(link){link.hidden=!count;link.querySelector('small').textContent=count}
 }
 empty.hidden=!!tables
 total.textContent=tables+' / '+cols
}
search.addEventListener('input',refresh)
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&search.value){search.value='';refresh()}
 if(e.key==='/'&&document.activeElement!==search&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();search.focus()}
})
for(const btn of $$('[data-mode]'))btn.addEventListener('click',()=>{
 document.body.dataset.style=btn.dataset.mode
 for(const b of $$('[data-mode]'))b.setAttribute('aria-pressed',String(btn===b))
})
function highlight(){
 const el=document.getElementById(location.hash.slice(1))
 const target=el?.closest('section')?.id||'journal'
 for(const link of $$('nav a'))link.setAttribute('aria-current',String(link.hash==='#'+target))
}
for(const a of $$('a.ref'))a.addEventListener('click',()=>{search.value='';refresh()})
window.addEventListener('hashchange',highlight)
highlight()
$('#download').onclick=()=>{
 const lines=[['table','position','column','type','primary_key_order','not_null','foreign_key']]
 for(const f of $$('article:not([hidden]) [data-field]:not([hidden])')){
   lines.push([f.closest('article').id,f.dataset.pos,f.dataset.field,f.dataset.type,f.dataset.pk,f.dataset.nn,f.dataset.ref])
 }
 const text=lines.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
 const url=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8;'}))
 const link=document.createElement('a')
 link.href=url;link.download='bOS-Finance-${edition.version}-columns.csv';document.body.append(link)
 link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)
}
refresh()
})()`
const style=`
:root{color-scheme:light;--ink:#172135;--sub:#59677f;--line:#dbe1e9;--blue:#2448ad;--mint:#07735b;--bg:#f5f7fa;font:15px system-ui,-apple-system,sans-serif;color:var(--ink);background:var(--bg)}
*{box-sizing:border-box}
[hidden]{display:none!important}
button,input,a{font:inherit;color:inherit}button,a{cursor:pointer}
a{text-decoration:none}a:hover{text-decoration:underline}
:focus-visible{outline:3px solid #7d9eff;outline-offset:2px}
body{margin:0}
header{display:flex;align-items:center;gap:14px;background:#141d31;color:white;padding:0 3%;height:62px}
header b{font-size:21px;letter-spacing:-.6px}header span{color:#c7d2ed;letter-spacing:.2px}
header aside{margin-inline-start:auto;display:flex;gap:14px;align-items:center;font-size:13px}
header .logo{width:32px;height:32px;border-radius:10px;background:#b3f2d3;display:grid;place-items:center;color:#112536}
main{display:grid;grid-template-columns:225px minmax(0,1fr);gap:32px;max-width:1770px;margin:auto;padding:28px 3% 90px}
nav{position:sticky;top:24px;height:max-content;display:grid;gap:4px}
nav span{font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:660;color:var(--sub);padding:7px 10px}
nav a{display:flex;align-items:center;justify-content:space-between;gap:4px;font-weight:530;line-height:1.3;padding:11px;border-radius:8px;font-size:14px}
nav a[aria-current=true]{background:#dee8ff;color:var(--blue)}
nav a:hover{background:#e7edf7;text-decoration:none}
nav small{font:12px ui-monospace,monospace}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(25px,3vw,35px);line-height:1.17;letter-spacing:-.035em}
p{font-size:14px;color:var(--sub);line-height:1.55;margin:8px 0}
nav p{margin:17px 10px;font-size:12.5px}
.bar{display:flex;align-items:center;gap:10px;position:sticky;top:0;background:#f5f7faf7;z-index:2;padding:13px 0}
label{display:flex;align-items:center;gap:9px;flex:1;min-width:140px;border:1px solid #ccd4e0;background:white;border-radius:9px;min-height:42px;padding:0 12px;color:var(--sub)}
label:focus-within{outline:2px solid #426ce5}
input{width:100%;min-width:0;outline:none!important;color:var(--ink);border:none}
output{font:12px ui-monospace,monospace;white-space:nowrap;direction:ltr}
button{border:1px solid var(--line);border-radius:8px;background:white;min-height:42px;font-size:14px;font-weight:570;padding:8px 14px}
button:hover{background:#e3eaf6}
.pick{display:flex;border:1px solid var(--line);padding:3px;border-radius:9px;background:#e7ebf2}
.pick button{min-height:33px;border:0;border-radius:6px;background:none;color:var(--sub)}
.pick [aria-pressed=true]{background:white;box-shadow:0 1px 3px #1721351a;color:var(--blue)}
h2{font-size:20px;font-weight:665;margin:24px 0 14px;letter-spacing:-.4px}
section,article,[data-field]{scroll-margin-top:82px}
article{background:white;border:1px solid var(--line);border-radius:12px;margin-bottom:18px;overflow:hidden}
article:target{border-color:#6995fd}
article h3{display:flex;align-items:center;gap:10px;padding:16px 18px;font:600 16px ui-monospace,SFMono-Regular,monospace;color:#243d79}
h3 small{font:12px ui-monospace,monospace;padding:3px 6px;border-radius:5px;color:var(--sub);background:#edf1f8}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(206px,100%),1fr));gap:1px;background:var(--line);border-top:1px solid var(--line)}
[data-field]{background:white;padding:13px 16px;overflow-wrap:anywhere;display:flex;flex-direction:column;gap:6px}
[data-field]:hover{background:#f3f7ff}
[data-field]:target{box-shadow:inset 0 0 0 2px #3c72e4}
code{font:600 14px ui-monospace,SFMono-Regular,monospace}
em{font:12px ui-monospace,monospace;color:var(--sub)}
i{font:11px ui-monospace,monospace;color:var(--mint);margin-inline-start:6px;background:#d9f4e9;border-radius:5px;padding:2px 5px}
[data-pk]:not([data-pk="0"]){background:#f0fcf8;color:#075f50}
.ref{font:12px ui-monospace,monospace;color:var(--blue)}
[data-style=list] .grid{grid-template-columns:1fr}
[data-style=list] [data-field]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr);align-items:center}
[data-style=list] [data-field]:nth-child(even){background:#f8fafc}
@media(max-width:1000px){main{display:block;padding:16px 3% 56px}nav{display:flex;position:static;flex-wrap:wrap;margin-bottom:20px}nav a{gap:10px;background:#e7ebf3;padding:8px 10px}nav p,nav span{display:none}}
@media(max-width:650px){header{gap:9px;height:56px}header aside span{display:none}nav a{font-size:13px}main{padding:14px 12px 42px}.bar{flex-wrap:wrap;gap:5px;padding:8px 0}label{flex-basis:100%}input{font-size:16px}.pick{margin-inline-end:auto}article h3{font-size:14px;padding:13px 10px;overflow-wrap:anywhere}h2{font-size:19px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}[data-field]{padding:11px 9px}code{font-size:13px}section,article,[data-field]{scroll-margin-top:112px}[data-style=list] [data-field]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}[data-style=list] .ref{grid-column:span 2}}
@media print{.bar,header,nav{display:none}main{display:block;padding:0}article{break-inside:avoid}}
`
export function schemaPage(groups,lang,offline){
  if(!['uk','en','he','ru'].includes(lang))lang='uk'
  const text=(uk,en,ru,he)=>({uk,en,ru,he})[lang]
  const tables=groups.flatMap(g=>g.tables)
  const names=new Set(tables.map(t=>t.name))
  const fields=tables.flatMap(t=>t.columns)
  const count=fields.length,refs=fields.reduce((sum,f)=>sum+f.references.length,0)
  const title=text('Схема таблиць','Database schema','Схема таблиц','מבנה הטבלאות')
  const back=offline?edition.version:'<a href="/crm?view=finance&amp;show=ledger">'+text('До фінансів','Finance','К финансам','חזרה לכספים')+' ↗</a>'
  const label=text('Таблиця або колонка','Find a table or column','Таблица или столбец','חיפוש טבלה או עמודה')
  const ref=target=>{
    const table=target.split('.')[0]
    return names.has(table)?'<a class="ref" href="#'+target+'">↗ '+target+'</a>':'<span class="ref">↗ '+target+'</span>'
  }
  return `<!doctype html><html lang="${lang}" dir="${lang==='he'?'rtl':'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>bOS Finance · ${title}</title>
  <style>${style}</style></head>
  <body data-style="grid"><header><div class="logo"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M2 8h16M8 8v9"/></svg></div><b dir="ltr">bOS</b><span>Finance</span><aside><span>SQLite · ${offline?text('Локальна копія','Local copy','Локальная копия','עותק מקומי'):edition.version}</span>${back}</aside></header>
  <main><nav><span>${text('Розділи','Sections','Разделы','קטגוריות')}</span>${groups.map(g=>`<a href="#${g.id}">${g.labels[lang]}<small>${g.tables.length}</small></a>`).join('')}
  <p>${text('PK — позиція в первинному ключі. Стрілка вказує на пов’язану колонку, якщо зв’язок заданий у SQLite.','PK is the primary key position. Arrows identify declared foreign keys.','PK — позиция в первичном ключе. Стрелки обозначают внешние ключи.','PK הוא המיקום במפתח הראשי. החצים מסמנים מפתחות זרים.')}<br><br>${text('Без фінансових записів і персональних даних.','No financial records or personal data.','Без финансовых записей и персональных данных.','ללא רשומות כספיות או נתונים אישיים.')}</p></nav>
  <div><h1>${title}</h1><p>${tables.length} ${text('таблиць','tables','таблиц','טבלאות')} · ${count} ${text('колонки','columns','столбцов','עמודות')} · ${refs} ${text('зовнішніх ключів','foreign keys','внешних ключей','מפתחות זרים')}</p>
  <div class="bar"><label><svg viewBox="0 0 20 20" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="8" cy="8" r="6"/><path d="m12.5 12.5 5 5"/></svg><input type="search" id="find" autocomplete="off" placeholder="${label}" aria-label="${label}"><output id="count">${tables.length} / ${count}</output></label>
  <div class="pick"><button type="button" data-mode="grid" aria-pressed="true">${text('Сітка','Grid','Сетка','רשת')}</button><button type="button" data-mode="list" aria-pressed="false">${text('Список','List','Список','רשימה')}</button></div>
  <button type="button" id="download">↓ CSV</button></div>
  <p id="empty" hidden>${text('Збігів немає','No results','Нет совпадений','אין תוצאות')}</p>
  ${groups.map(g=>`<section id="${g.id}"><h2>${g.labels[lang]}</h2>${g.tables.map(t=>`<article dir="ltr" id="${t.name}"><h3><a href="#${t.name}">${t.name}</a><small>${t.columns.length}</small></h3>
  <div class="grid">${t.columns.map(c=>`<div id="${t.name}.${c.name}" data-field="${c.name}" data-type="${c.type}" data-pos="${c.pos}" data-pk="${c.primary}" data-nn="${Number(c.required)}" data-ref="${c.references.join(' ')}"><code>${c.name}${c.primary?'<i>PK '+c.primary+'</i>':''}</code><em>${c.type}${c.required?' · NOT NULL':''}</em>${c.references.map(ref).join('')}</div>`).join('')}</div></article>`).join('')}</section>`).join('')}
  </div></main>${offline?'<script>'+schemaBrowser+'</script>':'<script src="/api/bos/finance/schema.js"></script>'}</body></html>`
}
