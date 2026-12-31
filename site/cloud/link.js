// The immutable Mac demo owns six product choices. Web adds Orbit in front.
;(() => {
  const links=__PORTAL_LABELS__
  const one=selector=>document.querySelector(selector)
  const frame=one('.orbit-frame'),pick=one('.pick-orbit')
  const products=[...document.querySelectorAll('.subnav [data-product]')]
  const link=(selector,url,title)=>{
    const node=one(selector)
    if(!node)return
    node.href=url
    if(title)node.querySelector('span').textContent=title
  }
  function setup(){
    const row=links[document.documentElement.lang]
    if(!row||!frame||!one('.begin-here'))return
    const x=row.welcome,mode=one('[data-mode][aria-pressed=true]')?.dataset.mode
    const team=mode==='1',own=mode==='2'
    const lines=team?x.team:own?x.server:x.start
    one('.install-here').href=row.setup
    one('.begin-here').href=team?row.base+'cloud/first-day/':own?'/install/x/#own/'+document.documentElement.lang:row.setup
    one('.begin-here').textContent=team?x.join:own?x.own:x.launch
    const mac=one('.native-only')
    mac.hidden=own
    if(own)mac.open=false
    mac.querySelector('summary').textContent=x.mac
    one('.web-office figcaption').textContent=x.caption
    one('#instructions').querySelectorAll('li').forEach((el,i)=>{
      if(el.textContent!==lines[i])el.textContent=lines[i]
    })
  }
  function refresh(){
    const row=links[document.documentElement.lang]
    if(!row)return
    const base=row.base+'cloud/'
    link('.cloud-release',base,row.cloud)
    link('.local-entry',row.setup,row.local)
    if(!frame)return
    setup()
    one('.web-intro').textContent=row.intro
    one('meta[name=description]').content=row.intro
    one('.orbit-preview img').alt=row.description
    link('.orbit-entry',base+'orbit/',row.orbit)
    link('.orbit-preview',base+'orbit/')
    const active=frame.dataset.overview==='orbit'
    pick.setAttribute('aria-pressed',String(active))
    if(active){
      for(const b of products)b.setAttribute('aria-pressed','false')
      one('#module-name').textContent='bOS Orbit'
      one('#product-line').textContent='3D workspace'
      one('#module-detail').textContent=row.detail
      one('#finance-link').textContent=row.orbit
      one('#finance-link').href=base+'orbit/'
      one('#program').textContent='01'
    }else{
      const index=products.findIndex(b=>b.getAttribute('aria-pressed')==='true')
      one('#program').textContent=String(index+2).padStart(2,'0')
    }
  }
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  if(frame){
    const modeChanges=new MutationObserver(setup)
    for(const mode of document.querySelectorAll('[data-mode]'))modeChanges.observe(mode,{attributes:true,attributeFilter:['aria-pressed']})
    pick.addEventListener('click',()=>{frame.dataset.overview='orbit';refresh()})
    for(const button of products)button.addEventListener('click',()=>{
      frame.dataset.overview='classic'
      refresh()
    })
    const controls=[pick,...products]
    one('.subnav').addEventListener('keydown',e=>{
      const index=controls.indexOf(e.target)
      if(index<0||e.altKey||e.ctrlKey||e.metaKey)return
      const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key]
      if(!dir)return
      e.preventDefault()
      e.stopPropagation()
      const next=controls[(index+dir+controls.length)%controls.length]
      next.focus()
      next.click()
    },true)
  }
  refresh()
})()
