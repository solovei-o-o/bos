const action=document.querySelector('#copy'), message=document.querySelector('.prompt output'), input=document.querySelector('#prompt')
action.hidden=false
action.addEventListener('click',async()=>{
  message.textContent=''
  try{
    await navigator.clipboard.writeText(input.value)
    message.textContent=action.dataset.success
  }catch{
    input.focus()
    input.select()
    message.textContent=action.dataset.fallback
  }
})

const play=document.querySelector('.play')
const video=document.querySelector('video')
play.hidden=false
play.addEventListener('click',async()=>{
  try{
    if(video.ended)video.currentTime=0
    await video.play()
    video.focus()
  }catch{video.focus()}
})
video.addEventListener('playing',()=>{play.hidden=true})
video.addEventListener('pause',()=>{play.hidden=false})
video.addEventListener('ended',()=>{play.hidden=false})

const kits=document.querySelector('[data-kits]')
if(kits){
  const menu=kits.querySelector('.kit-menu'),tabs=[...menu.querySelectorAll('a')],panes=[...kits.querySelectorAll('.kit-item')]
  const links=[...document.querySelectorAll('header [hreflang]')]
  const narrow=matchMedia('(max-width:760px)')
  const direction=document.documentElement.dir==='rtl'?-1:1
  // A window can be dragged between widths before WebKit delivers its
  // media change notification. Read the tab row's actual layout on input.
  const orient=()=>{
    const row=getComputedStyle(menu).display==='flex'
    menu.setAttribute('aria-orientation',row?'horizontal':'vertical')
    return row
  }
  menu.setAttribute('role','tablist')
  orient()
  narrow.addEventListener('change',orient)
  function show(index,focus){
    tabs.forEach((tab,i)=>{
      const active=i===index
      tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1
      panes[i].hidden=!active
    })
    links.forEach(l=>{l.hash=location.hash==='#local'||location.hash.startsWith('#kit-')?'#'+panes[index].id:''})
    if(focus)tabs[index].focus({preventScroll:true})
    if(orient())menu.scrollLeft=tabs[index].offsetLeft-menu.clientWidth/2+tabs[index].clientWidth/2
  }
  function select(index){
    history.replaceState(history.state,'','#'+panes[index].id)
    show(index,true)
  }
  const route=()=>{
    const index=panes.findIndex(el=>location.hash==='#'+el.id)
    if(index>=0||location.hash==='#local'){
      show(Math.max(index,0),false)
      kits.scrollIntoView({block:'start'})
    }else if(!menu.querySelector('[aria-selected=true]'))show(0,false)
    else links.forEach(l=>{l.hash=''})
  }
  tabs.forEach((tab,index)=>{
    const pane=panes[index]
    tab.setAttribute('role','tab');tab.setAttribute('aria-controls',pane.id)
    pane.setAttribute('role','tabpanel')
    tab.addEventListener('click',e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();select(index)})
    tab.addEventListener('keydown',e=>{
      const row=orient()
      const delta=e.key==='ArrowRight'?direction:e.key==='ArrowLeft'?-direction:
        !row&&e.key==='ArrowDown'?1:!row&&e.key==='ArrowUp'?-1:0
      if(e.key==='Home'||e.key==='End'||delta||e.key===' '){
        e.preventDefault()
        select(e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+delta+tabs.length)%tabs.length)
      }
    })
  })
  route()
  addEventListener('hashchange',route)
  kits.querySelectorAll('.clip').forEach(button=>{
    button.hidden=false
    const box=document.getElementById(button.getAttribute('aria-controls')),out=button.nextElementSibling
    button.addEventListener('click',async()=>{
      out.textContent=''
      try{await navigator.clipboard.writeText(box.value);out.textContent=button.dataset.success}
      catch{box.focus();box.select();out.textContent=button.dataset.fallback}
    })
  })
}
