'use strict'
const all=q=>[...document.querySelectorAll(q)],one=q=>document.querySelector(q)
const choices=all('[data-choice]'),routes=all('[data-route]')
// Preserve the location for sharing without scrolling past the mode selector.
routes.forEach(panel=>panel.id='view-'+panel.dataset.route)
const gallery=one('[data-gallery]'),options=all('[data-shot]'),preview=one('[data-preview]'),caption=one('figcaption'),titleBase=caption.textContent
function previewStep(button){
 if(!button || button.hidden)return
 const {src,size,label}=button.dataset
 const wide=size==='wide'
 for(const el of options)el.setAttribute('aria-pressed',String(el===button))
 preview.classList.toggle('wide',wide)
 preview.width=wide?1272:984
 preview.height=wide?1164:1320
 preview.alt=titleBase+' · '+label
 preview.src=src
 caption.textContent=preview.alt
}
function previewRoute(key){
 gallery.hidden=key==='server'
 gallery.closest('.hero').classList.toggle('server',key==='server')
 for (const el of options)el.hidden=!el.dataset.routeFor.split(' ').includes(key)
 if(!gallery.hidden)previewStep(options.find(el=>!el.hidden))
}
for(const el of options)el.addEventListener('click',()=>previewStep(el))
function showRoute(key,scroll){
 if(!choices.some(e=>e.dataset.choice===key))key='new'
 if(scroll)window.dispatchEvent(new Event('bos-route'))
 routes.forEach(e=>e.hidden=e.dataset.route!==key)
 choices.forEach(e=>{if(e.dataset.choice===key)e.setAttribute('aria-current','page')
    else e.removeAttribute('aria-current')})
 previewRoute(key)
 if(scroll)window.scrollTo({top:0,behavior:'instant'})
}
choices.concat(one('[data-server]')).forEach(el=>el.addEventListener('click',e=>{
 if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
 e.preventDefault()
 if(location.hash!==el.hash)history.pushState(null,'',el.hash)
 showRoute(el.hash.slice(1),true)
 if(el.hasAttribute('data-server'))choices.at(-1).focus({preventScroll:true})
}))
showRoute(location.hash.slice(1),false)
window.addEventListener('hashchange',()=>showRoute(location.hash.slice(1),true))
window.addEventListener('pageshow',()=>showRoute(location.hash.slice(1),false))
one('select').onchange=e=>location.assign(e.target.value+(location.hash==='#new'?'':location.hash))
function check(){
 const count=all('.list input[type=checkbox]:checked').length
 one('progress').value=count
 one('output bdi').textContent=count+' / 4'
}
all('.list input[type=checkbox]').forEach(input=>input.onchange=check)
window.addEventListener('pageshow',check)
function copyText(copy,source){
 const title=copy.textContent
 let timer
 copy.onclick=async()=>{
  clearTimeout(timer)
  try{await navigator.clipboard.writeText(source.textContent);copy.textContent=copy.dataset.done}
  catch{const range=document.createRange();range.selectNodeContents(source);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);copy.textContent=copy.dataset.fallback}
  timer=setTimeout(()=>copy.textContent=title,2500)
 }
}
copyText(one('#copy'),one('#text'))
for(const panel of all('.handoff')){
 const link=panel.closest('.route').querySelector('.setup-chat')
 const text=panel.querySelector('pre')
 text.textContent=new URL(link.href).searchParams.get('prompt')
 copyText(panel.querySelector('.request-copy'),text)
}

// Verification never uploads a file. Invalidate an older result when the user
// selects another image or switches route while a digest is being calculated.
for(const input of all('.verify-input input')){
 const result=input.closest('.verify').querySelector('output')
 const state=status=>{
   result.dataset.status=status
   result.textContent=result.dataset[status]||''
 }
 let revision=0
 input.addEventListener('change',async()=>{
   const file=input.files?.[0],ticket=++revision
   if(!file){state('');return}
   if(file.size!==Number(input.dataset.length)){state('other');input.value='';return}
   state('checking')
   try{
     const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
     const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
     if(ticket===revision)state(digest===input.dataset.expected?'ok':'other')
   }catch{if(ticket===revision)state('error')}
   finally{if(ticket===revision)input.value=''}
 })
 const reset=()=>{revision++;input.value='';state('')}
 window.addEventListener('pagehide',reset)
 window.addEventListener('bos-route',reset)
}
for(const input of all('.list input[type=checkbox]')){
 input.addEventListener('change',()=>{
   if(!input.checked)return
   const li=input.closest('li')
   const order=all('.list li').indexOf(li)
   const visible=options.filter(el=>!el.hidden)
   const at=order===1?visible.find(b=>b.dataset.shot.includes('apps')):order===2?visible.find(b=>b.dataset.shot==='domain'):order===3?visible.find(b=>b.dataset.shot==='sync'):visible[0]
   if(at&&!gallery.hidden)previewStep(at)
 })
}
