export function bind({phrases,languages,links,pin,records},modelAddress,makePlan){
  const element=id=>document.getElementById(id)
  const html=document.documentElement
  const portable=html.dataset.runner==='portable'
  const value=id=>element(id).value
  const selected=id=>document.querySelector('input[name="'+id+'"]:checked').value
  const text=(id,content)=>{element(id).textContent=content}
  const show=(id,ok)=>{element(id).hidden=!ok}
  const word=key=>phrases[key][languages.indexOf(value('lang'))]
  const valid=key=>languages.includes(key)
  const loc=navigator.language?.toLowerCase().split('-')[0]
  element('lang').value=valid(loc)?loc:'uk'
  element('guide').href=(portable?'workspace/':'')+'instructions/local-company.md'
  element('crew').href=(portable?'workspace/':'')+'instructions/desktop.md'
  const extras=new Set()
  const starter=element('starter'),pick=element('extra'),container=element('chosen')
  const presets=records.filter(([key])=>key.startsWith('Presets/'))
  const code=file=>file.split('/bOS-')[1].split('.')[0]
  const label=row=>row[1+languages.indexOf(value('lang'))]
  const packages=()=>{
    const preset=presets.find(([file])=>code(file)===starter.value)
    return [...(preset&&starter.value!=='all'?[preset[0]]:[]),...extras]
  }
  function options(){
    const profile=starter.value||'all'
    starter.replaceChildren(...presets.map(([file])=>new Option(word('pack_'+code(file)),code(file))))
    starter.value=profile
    pick.replaceChildren(new Option(word('addOne'),''))
    for(const category of ['Modules','Apps','Workflows','Connectors']){
      const group=document.createElement('optgroup')
      group.label=word(category)
      for(const row of records){
        if(row[0].startsWith(category+'/')&&!extras.has(row[0]))group.append(new Option(label(row),row[0]))
      }
      if(group.children.length)pick.append(group)
    }
    container.replaceChildren()
    for(const file of extras){
      const row=records.find(entry=>entry[0]===file)
      const remove=document.createElement('button')
      remove.type='button'
      remove.textContent=label(row)+' ×'
      remove.setAttribute('aria-label',word('removeOne')+' '+label(row))
      remove.onclick=()=>{extras.delete(file);options();update();pick.focus()}
      container.append(remove)
    }
  }
  function language(){
    options()
    html.lang=value('lang')
    html.dir=html.lang==='he'?'rtl':'ltr'
    document.title='bOS · '+word('title')
    document.querySelectorAll('[data-t]').forEach(n=>{n.textContent=word(n.dataset.t)})
    text('runner',portable?word('bundled'):word('needs')+' 24.24.0+ / 26.15.1+')
  }
  let revision=0,origin='',timer
  const expand=yes=>{
    show('snippet',yes)
    element('review').setAttribute('aria-expanded',String(yes))
  }
  function update(){
    ++revision
    clearTimeout(timer)
    element('copied').classList.remove('confirmed')
    text('copied','')
    const scope=selected('scope'),action=value('action'),agent=selected('mode')==='agent'
    const team=scope==='lan',first=action==='new',run=first||action==='start',doctor=action==='doctor'
    const withModel=element('inference').checked&&run
    show('packageSetup',first)
    const plan=makePlan({scope,action,packages:packages(),runner:html.dataset.runner,home:value('home'),link:value('link'),
      privateCA:element('ca').checked,host:value('host'),ip:value('ip'),withModel,model:value('model'),port:value('port')},pin,modelAddress)
    const ready=!plan.invalid.length
    origin=plan.origin||''
    html.dataset.scope=scope
    html.dataset.action=action
    text('target',plan.display)
    show('home',!first)
    show('target',first)
    if(first)element('home').value=team?'.bos-company':'.bos-local'
    text('storage',word(first?'noData':'oldData'))
    show('company',team)
    show('teamTip',team)
    show('chain',element('ca').checked)
    show('directMode',value('link')==='direct')
    text('network',word(value('link')+'Tip'))
    show('modelSetup',withModel)
    show('withModel',run)
    for(const id of ['host','ip','model','port']){
      const bad=plan.invalid.includes(id)
      element(id).setAttribute('aria-invalid',String(bad))
      show(id+'Error',bad&&value(id)!=='')
    }
    text('shell',word(agent?'transfer':'command'))
    text('copyLabel',word(agent?'forAgent':'copy'))
    textForReview()
    function textForReview(){
      let prefix=agent?word('agentIntro'):''
      if(portable)prefix=prefix.replace('instructions/','workspace/instructions/').replace('DEPLOY-WITH-AGENT.md','workspace/DEPLOY-WITH-AGENT.md')
      element('command').value=ready?(agent?prefix+'\n\n':'')+plan.command:''
    }
    show('private',agent)
    show('terminalActions',ready)
    element('copy').disabled=!ready
    show('note',!ready)
    text('runTip',word(first?'firstTip':run?'restartTip':doctor?'doctorTip':'checkTip'))
    text('follow',word(team?'webAccess':'sameDevice'))
    show('follow',!doctor)
    show('probe',withModel)
    show('flags',!run)
    text('flags',doctor?'integrity=true · security.ok=true':'ready=true · work=302 · app=200 · codeMatches=true · anonymousCompany=401')
    text('url',origin?origin+'/work':'')
    show('office',ready&&!doctor)
  }
  element('review').onclick=()=>expand(element('snippet').hidden)
  element('copy').onclick=async()=>{
    const now=revision,content=value('command')
    if(!content)return
    try{
      await navigator.clipboard.writeText(content)
      if(now!==revision)return
      element('copied').classList.add('confirmed')
      text('copyLabel',word('copied'))
      text('copied',word('copied'))
      timer=setTimeout(()=>{if(now===revision){
        text('copyLabel',word(selected('mode')==='agent'?'forAgent':'copy'))
        text('copied','')
      }},2400)
    }catch{
      if(now!==revision)return
      element('copied').classList.remove('confirmed')
      expand(true)
      element('command').focus()
      element('command').select()
      text('copied',word('select'))
    }
  }
  for(const id of ['open','connectors']){
    element(id).onclick=()=>{if(origin&&!element('office').hidden)window.open(origin+(id==='open'?'/work':links.connectors),'_blank','noopener,noreferrer')}
  }
  document.addEventListener('input',event=>{
    if(event.target.id==='lang')language()
    if(event.target===pick&&pick.value&&records.some(row=>row[0]===pick.value)){
      if(starter.value==='all'&&!pick.value.startsWith('Connectors/'))starter.value='base'
      extras.add(pick.value)
      options()
    }
    if(event.target===starter&&starter.value==='all'){
      for(const file of extras)if(!file.startsWith('Connectors/'))extras.delete(file)
      options()
    }
    if(event.target.name==='scope')element('home').value=selected('scope')==='lan'?'.bos-company':'.bos-local'
    update()
  })
  window.addEventListener('pageshow',()=>{language();update()})
  language()
  update()
}
