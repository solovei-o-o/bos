(()=>{
'use strict'
const q=(s,r=document)=>r.querySelector(s),all=(s,r=document)=>Array.from(r.querySelectorAll(s))
const panel=q('#learn'), field=q('#train'), language=q('#lang-choice'),peek=q('#peek'),shell=q('main'),poster=q('.view')
const small=matchMedia('(max-width:800px)')
const l=document.documentElement.lang,t=lessons[l],w=t.labels
const local=location.protocol==='file:'
const office=document.documentElement.dataset.office
const hosted=lang=>(lang==='uk'?'/':'/'+lang+'/')+'cloud/'
const readOnly=()=>shell.dataset.status==='fallback'
const complete=()=>office?'<a class="go" rel="noreferrer">'+w[6]+svg('out')+'</a>':
  local?'':'<a class="go" href="'+hosted(l)+'">'+t.home+svg('out')+'</a>'
const signs={
 logo:'<path d="M12 2l9.3 5.2v9.6L12 22l-9.3-5.2V7.2Z M3 7l9 5 9-5M12 12v10m-9-5 9-5 9 5M12 2v10"/>',
 crown:'<path d="M4 16.5 2 6l5.7 3.8L12 3l4.3 6.8L22 6l-2 10.5H4ZM5 20h14"/>',
 traffic:'<path d="M3 19V5m0 14h18M6 13l4-4 3 3 7-8M15 4h5v5M7 16v-1m5 1v-1m5 1v-4"/>',
 books:'<path d="M5 7h15v13H5a2 2 0 0 1-2-2V6a2 2 0 0 1 1.7-2L17 2.5V7M20 11h-5a2.5 2.5 0 0 0 0 5h5m-4.6-2.5h.2"/>',
 people:'<path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1m2-6a5.5 5.5 0 0 1 4.5 5.5m-6-16a4 4 0 0 1 0 7.5"/><circle cx="9" cy="7" r="4"/>',
 hide:'<path d="M5 6 19 18M5 18 19 6"/>',
 arr:'<path d="m9 6 6 6-6 6"/>',
 safe:'<path d="M12 2 3.5 5.5V11c0 5.5 4 9 8.5 11 4.5-2 8.5-5.5 8.5-11V5.5ZM8 12l3 3 5-6"/>',
 ok:'<path d="m5 12 4 4 10-10"/>',
 aim:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1V6M12 18v5M1 12h5m12 0h5"/>',
 guide:'<circle cx="12" cy="12" r="10"/><path d="m16 8-2.3 5.7L8 16l2.3-5.7Z"/>',
 out:'<path d="M9 5H4v15h15v-5M11 13 21 3m-7 0h7v7"/>'
}
const svg=(key,kind='glyph')=>'<svg class="'+kind+'" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">'+signs[key]+'</svg>'
const books=[
 ['crown','#b9acff',3,['stats','leads','lens','meets']],
 ['traffic','#82eac8',2,['stats','lens','leads','visits']],
 ['books','#ffb3da',4,['thread','policy','apps','plan']],
 ['people','#8ed8ff',5,['thread','author','next','review']]
]
const ids={
 stats:'#stats,[data-console-pad="4"]',lens:'#angle',leads:'[data-series="1"],[data-pin="1"]',visits:'[data-series="0"],[data-pin="0"]',meets:'[data-series="2"],[data-pin="2"]',
 thread:'#thread,[data-console-pad="5"]',author:'[data-jump="5"]',policy:'[data-jump="4"]',
 next:'#next',review:'#revise',apps:'#apps,[data-console-pad="3"]',plan:'[data-application="plan"]'
}
const mods={lens:'stats',leads:'stats',visits:'stats',meets:'stats',policy:'thread',author:'thread',plan:'apps'}
const arrows=svg('arr','arr')
let role=-1,n=0,staged=false,stepDone=false,ready=false
const current=()=>books[role]?.[3][n]
const cue=()=>current()==='review'?6:books[role]?.[2]
const op=()=>shell.dataset.utility||''
let markerFrame=0
function clear(){
  cancelAnimationFrame(markerFrame)
  markerFrame=0
  all('[data-teaching]',shell).forEach(b=>b.removeAttribute('data-teaching'))
}
const setFocus=el=>el?.focus({preventScroll:true})
function hide(v,move=true){
  if(readOnly())v=false
  panel.hidden=v;peek.hidden=!v;document.body.classList.toggle('compact',v)
  shell.inert=readOnly()||small.matches&&!v
  peek.setAttribute('aria-expanded',String(!v))
  if(move&&current())requestAnimationFrame(()=>{if(current())point(false)})
  if(move)setFocus(v?poster:q('#change')||language)
}
small.addEventListener('change',()=>{
 hide(panel.hidden,false)
 if(shell.inert&&!panel.contains(document.activeElement))setFocus(q('#hint')||q('h2',field)||language)
})
document.addEventListener('keydown',e=>{
 if(!shell.inert||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return
 if(e.key==='Escape'&&e.target!==language){e.preventDefault();hide(true)}
 e.stopPropagation()
})
q('#learn-brand').innerHTML=svg('logo')+'<bdi>bOS <b>Orbit</b></bdi>'
q('#hide').innerHTML=svg('hide');q('#hide').setAttribute('aria-label',w[11]);q('#hide').title=w[11]
q('#hide').onclick=()=>hide(true)
peek.innerHTML=svg('guide')+'<span>'+w[12]+'</span>'
peek.setAttribute('aria-label',w[12])
peek.setAttribute('aria-controls','learn')
peek.onclick=()=>hide(false)
function mini(){
 const id=current()
 const text=id?available()?t.actions[id][0]:w[2]:w[12]
 const caption=id?((n+1)+' / 4 · '+text):text
 peek.toggleAttribute('data-step',!!id)
 peek.querySelector('span').textContent=caption
 peek.title=id?t.actions[id][1]:w[12]
 peek.setAttribute('aria-label',id?w[12]+' · '+caption:w[12])
}
language.value=l;language.setAttribute('aria-label',w[10])
language.onchange=()=>{
 if(!['uk','en','ru','he'].includes(language.value))return
 if(!local)location.assign(hosted(language.value)+'first-day/')
 else{
   location.hash=language.value
   location.reload()
 }
}
panel.addEventListener('keydown',e=>{if(e.target===language||e.code==='Space'||small.matches)e.stopPropagation();if(e.key==='Escape'&&e.target!==language){hide(true);e.stopPropagation()}})
const identity=()=>'<button type="button" id="change">'+arrows+w[0]+'</button><div class="tag">'+svg(books[role][0])+t.roles[role]+'</div>'
function showFoot(s){
 q('#side-note').innerHTML=svg('safe')+'<p>'+s+'</p>'
}
function intro(reset=false){
  clear();n=0;role=-1;stepDone=false;hide(false,false)
  mini()
  if(reset&&ready){q('[data-cue="0"]').click();q('#reset').click()}
  panel.style.setProperty('--glow','#b9acff')
  field.innerHTML='<h1>'+t.title+'</h1><p>'+(readOnly()?w[13]:t.intro)+'</p><div class="roles" role="group" aria-label="'+t.choose+'">'+books.map(([mark],i)=>
   '<button class="role" data-role="'+i+'" type="button" '+(!ready&&!readOnly()?'disabled':'')+'><span class="sig">'+svg(mark)+'</span><b>'+t.roles[i]+'</b>'+arrows+'</button>').join('')+'</div>'
  showFoot(t.privacy)
  panel.scrollTop=0
  if(reset)setFocus(q('[data-role="0"]'))
}
function available(){
 return current()&&shell.dataset.step===String(cue()+1)&&op()===(mods[current()]||'')
}
function point(navigate){
 clear()
 if(!available()&&navigate){
   staged=true
   q('[data-cue="'+cue()+'"]').click()
   const mode=mods[current()]
   if(mode)q('#'+mode).click()
   staged=false
 }
 if(!available())return
 if(navigate&&q('#hint span')){q('#hint span').textContent=w[1];mini()}
 if(small.matches&&navigate)hide(true)
 const start=performance.now(),item=current()
 function aim(){
  markerFrame=0
  if(!available()||item!==current())return
  const list=all(ids[item],shell).filter(b=>{
    if(!b.getClientRects().length||b.closest('[inert]')||getComputedStyle(b).visibility==='hidden')return false
    const box=b.getBoundingClientRect()
    return b.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2))
  })
  const focus=list.find(b=>!b.hasAttribute('data-pin')&&!b.hasAttribute('data-console-pad'))||list[0]
  if(focus){
   focus.setAttribute('data-teaching','')
   if(navigate)setFocus(focus)
  }else if(performance.now()-start<2500){
   markerFrame=requestAnimationFrame(aim)
  }
 }
 aim()
}
window.addEventListener('resize',()=>{if(current())point(false)})
function begin(i){
 if((!ready&&!readOnly())||!books[i])return
 clear();role=i;n=0;stepDone=false
 panel.style.setProperty('--glow',books[i][1])
 if(readOnly()){
   // The accessible text alternative teaches the same decision without a GPU.
   field.innerHTML=identity()+'<h2 tabindex="-1">'+t.titles[role]+'</h2><p>'+t.cases[role]+'</p><button id="review-case">'+t.quizLabel+arrows+'</button>'
   showFoot(t.privacy)
   panel.scrollTop=0;setFocus(q('h2',field));return
 }
 staged=true;q('[data-cue="'+cue()+'"]').click();staged=false
 if(small.matches)hide(true)
 rerender()
 setFocus(poster)
}
function rerender(){
 clear()
 mini()
 const tasks=books[role][3]
 showFoot(w[16])
 if(stepDone){
   field.innerHTML=identity()+'<div class="won" aria-hidden="true">'+svg('ok')+'</div><h2 tabindex="-1">'+w[5]+'</h2><p>'+t.quiz[role][3]+'</p>'+
   complete()+'<p class="small">'+w[7]+'</p><button id="restart">'+w[8]+'</button>'
   if(office)q('a.go',field).href=office
   if(small.matches||panel.hidden)hide(false,false)
   setFocus(q('h2',field))
 }else if(n>=tasks.length){
   const [label,choices]=t.quiz[role]
   field.innerHTML=identity()+'<div class="tag question">'+w[3]+'</div><h2 tabindex="-1">'+label+'</h2><div class="answers">'+
    choices.map((name,i)=>'<button data-answer="'+i+'">'+name+'</button>').join('')+'</div><p role="status" id="again"></p>'
   if(small.matches||panel.hidden)hide(false,false)
   setFocus(q('h2',field))
 }else{
   field.innerHTML=identity()+'<h2>'+t.titles[role]+'</h2><ol class="route">'+tasks.map((id,i)=>
    '<li class="leg" '+(i===n?'aria-current="step"':i<n?'data-done':'')+'><b>'+(i<n?svg('ok'):i+1)+'</b><div><strong>'+t.actions[id][0]+'</strong>'+(i===n?'<p>'+t.actions[id][1]+'</p>':'')+'</div></li>').join('')+
    '</ol><div class="step-note"><button id="hint">'+svg('aim')+'<span>'+w[1]+'</span></button></div>'
   point(false)

   if(!small.matches&&field.contains(document.activeElement))setFocus(q('#hint'))
 }
 panel.scrollTop=0
}
field.addEventListener('click',e=>{
 const el=e.target.closest('button')
 if(!el)return
 if(el.dataset.role!=null)begin(Number(el.dataset.role))
 else if(el.id==='change')intro(true)
 else if(el.id==='review-case'&&readOnly()&&role>=0){n=4;rerender()}
 else if(el.id==='restart')begin(role)
 else if(el.id==='hint')point(true)
 else if(el.dataset.answer!=null&&role>=0&&n===4&&!stepDone){
   if(Number(el.dataset.answer)!==t.quiz[role][2]){
     el.setAttribute('data-retry','')
     q('#again').textContent=w[4]
   }else{
     stepDone=true;rerender()
   }
 }
})
function sync(via){
 if(!ready||staged||role<0||!current())return
 const id=current(),correctChapter=shell.dataset.step===String(cue()+1)
 let yes=false
 if(id==='stats'||id==='thread'||id==='apps')yes=correctChapter&&op()===id
 else if(['lens','leads','visits','meets'].includes(id))yes=correctChapter&&op()==='stats'&&!!via?.matches(ids[id])
 else if(id==='next')yes=shell.dataset.step==='7'&&!op()
 else if(id==='review')yes=via?.matches('#revise')&&shell.dataset.step==='5'
 else if(id==='plan')yes=via?.matches(ids[id])&&shell.dataset.step==='2'
 else yes=!!via?.matches(ids[id])&&correctChapter&&!op()
 if(yes){n++;rerender();return}
 clear()
 mini()
 if(available())point(false)
 if(q('#hint span'))q('#hint span').textContent=w[available()?1:2]
}
document.addEventListener('click',e=>{
 if(e.composedPath().includes(shell))sync(e.target.closest?.('button'))
})
window.addEventListener('keydown',e=>{if(!e.repeat&&!e.isComposing&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&['KeyT','KeyG','KeyD','ArrowRight','Escape','Home','KeyV'].includes(e.code))sync()})
const onReady=()=>{
 ready=shell.dataset.status==='ready'
 if(readOnly()){
   observer.disconnect()
   document.body.classList.add('reading')
   shell.inert=true
   q('#hide').hidden=true
   intro()
 }else if(ready)intro()
}
const observer=new MutationObserver(onReady)
observer.observe(shell,{attributes:true,attributeFilter:['data-status']})
intro();onReady()
})()
