import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {mkdir,writeFile} from 'node:fs/promises'

// Real names from the current role, including translations not visible in
// the selected UI. Choosing a suggestion must remain a separate action.
export async function checkAppNames({p,role}){
  const at=x=>p.locator(x)
  const locale=at('.wd-language select')
  const initial=await locale.inputValue()
  const guide={uk:v=>'Покажи '+v+' у 3D',en:v=>'Show '+v+' in 3D',ru:v=>'Покажи '+v+' в 3D',he:v=>'הצג את '+v+' בתלת ממד'}
  const labels=[]
  for(const [lang,prompt] of Object.entries(guide)){
    await locale.selectOption(lang)
    const list=at('.wd-application [data-item]')
    await list.first().waitFor()
    const rows=await list.evaluateAll(items=>items.map(el=>[el.dataset.item,el.querySelector('.wd-line bdi').textContent]))
    assert.ok(rows.length>5)
    for(const [id,title] of rows)labels.push({lang,id,title,line:prompt(title)})
  }
  const screen='en'
  const english=new Map(labels.filter(row=>row.lang===screen).map(v=>[v.id,v.title]))
  assert.equal(english.size*4,labels.length)
  await locale.selectOption(screen)
  const sent=[]
  const trace=req=>{if(req.method()==='POST'&&/\/(?:desk\/act|desk\/pin|connectors)$/.test(new URL(req.url()).pathname))sent.push(req.method())}
  p.on('request',trace)
  await at('[data-destination=search]').click()
  const box=at('.wd-query input:visible')
  for(const {lang,title,id,line} of labels){
    for(const term of [title,line]){
      await box.fill(term)
      const selected=at('.wd-hits [aria-selected=true]')
      assert.equal(await selected.getAttribute('data-item',{timeout:2600}),'app-'+id,role+' · '+lang+' · '+term)
      if(term===line)assert.equal(await at('[data-search-beside]').count(),0,JSON.stringify({role,lang,term,visible:await box.inputValue(),side:await at('[data-search-beside]').allTextContents()}))
    }
  }
  await box.fill('')
  await at('[data-destination=thread]').click()
  const field=at('.wd-thread textarea')
  for(const {lang,id,line} of labels){
    await field.fill(line)
    const hint=await p.evaluate(()=>[document.querySelector('[data-suggest-open]')?.dataset.suggestOpen,document.querySelector('[data-suggest-open] bdi')?.textContent])
    assert.deepEqual(hint,['guide',english.get(id)],JSON.stringify({role,lang,id,line,visible:await field.inputValue()}))
  }
  await field.fill('')
  p.off('request',trace)
  assert.deepEqual(sent,[])
  await locale.selectOption(initial)
  await at('[data-destination=apps]').click()
  await at('[data-item=profile]').waitFor()
  console.log(role,labels.length,'role-localized titles × search, guide and draft')
}

// The browser and Cloud editions use the same projections. Agent pairing,
// data fixtures and the authorized advertising channels vary by deployment.
export async function checkCatalog({p,issues,role,origin,hosted=false}){
  if(process.env.BOS_ALL_LENSES==='1')await p.emulateMedia({reducedMotion:'reduce'})
  const where=process.env.BOS_EVIDENCE
  if(where)await mkdir(where,{recursive:true})
  const snap=id=>where?p.screenshot({path:where+'/'+role+'-'+id+'.png',animations:'disabled'}):undefined
  const apps=p.locator('.wd-row')
  const rows=[],boards=[],failures=[]
  const report=async()=>{
    if(where)await writeFile(where+'/web-'+role+'.json',JSON.stringify({role,boards,rows,issues,failures},null,2))
  }
  const action=async(id,next)=>{
    try{await next()}
    catch(e){await snap('failure-'+id);await report();throw e}
  }
  p.setDefaultTimeout(7500)
  await action('directory',async()=>{
    await p.locator('[data-item="profile"]').waitFor()
    await snap('directory')
  })
  if(process.env.BOS_ALL_LENSES==='1')await action('directory-names',()=>checkAppNames({p,role}))
  const inventory=await apps.evaluateAll(nodes=>nodes.map(el=>el.dataset.item))
  assert.equal(new Set(inventory).size,inventory.length)
  assert.ok(inventory.includes('profile')&&inventory.includes('plan')&&!inventory.includes('space'))
  const testCases=process.env.BOS_SAMPLE?.split(' ')??inventory
  console.log(role,inventory.length,'apps')
  const base=p.url()
  for(const [index,id] of testCases.entries()){
    if(!inventory.includes(id))continue
    await action(id,async()=>{
      await p.locator('[data-item="'+id+'"]').click()
      await p.locator('[data-terminal-app],.orb-retry').first().waitFor({timeout:8000})
      await delay(Number(process.env.BOS_SETTLE||520))
      const info=await p.evaluate(()=>{
        const host=document.querySelector('[data-terminal-app]')
        const el=host?.querySelector('.ym-inner')||host
        const title=el?.innerText.trim()
        const hidden=Array.from(el?.querySelectorAll('[role=alert]')??[]).filter(n=>n.offsetWidth&&n.textContent?.trim())
        return {id:host?.dataset.page??'',width:host?.offsetWidth,
          appOverflow:host?host.scrollWidth-host.offsetWidth:0,x:el?el.scrollWidth-el.clientWidth:0,
          duplicate:document.querySelectorAll('.ym-sidebar,.ym-bottom,.bos-sidecar,.ym-main .cw-scene').length,
          blocked:!!document.querySelector('.orb-retry'),short:!title||title.length<5,
          heading:title?.split('\n').slice(0,4).join(' ').slice(0,100),alerts:hidden.map(n=>n.innerText.slice(0,160))}
      })
      // A clean tenant has no telephone provider. The shift review must
      // flag that absence instead of pretending there were zero calls.
      const missingDomain=hosted&&id==='zapier'&&info.alerts.length===1&&info.alerts[0]==='Адміністратор має налаштувати домен для приймання заявок у CRM.'
      const expectedEmpty=missingDomain||id==='shiftReview'&&info.alerts.length===1&&/^Немає даних Telnyx\..*Експорт призупинено\.$/.test(info.alerts[0])
      const bad=info.id!==id||info.appOverflow>2||info.x>2||info.duplicate||info.blocked||info.short||info.alerts.length&&!expectedEmpty
      if(bad){console.log('Review',id,JSON.stringify(info).slice(0,248));failures.push(id)}
      if(bad||process.env.BOS_ALL_SHOTS==='1')await snap(id)
      const lens=p.locator('[data-object-board]')
      const scene=await p.locator('[data-bench]').count()>0
      const board=scene&&await lens.count()?await lens.getAttribute('data-object-board'):undefined
      if(process.env.BOS_ALL_LENSES==='1'&&scene){
        assert.ok(board,'No chart bound to '+id)
        assert.ok(!['finance','expenses'].includes(board))
        // Reduced motion still has to support a direct click in 3D.
        await lens.click()
        const frame=p.locator('[data-instrument="'+board+'"]')
        await frame.locator('canvas[data-dock=ready]').waitFor()
        const marks=await frame.locator('[data-column]').all()
        assert.ok(marks.length>=2&&marks.length<=5)
        const rows=p.locator('.ob-metrics [data-value]')
        assert.equal(await rows.count(),marks.length)
        for(let i=0;i<marks.length;i++){
          const number=marks[i].locator('bdi')
          await number.waitFor({state:'visible'})
          const amt=await number.innerText()
          assert.ok(amt.length&&((await marks[i].getAttribute('aria-label'))??'').endsWith(' · '+amt))
          assert.equal(await rows.nth(i).locator('bdi').last().innerText(),amt)
          assert.ok(!/NaN|undefined|Infinity/.test(amt))
        }
        await rows.last().click()
        assert.equal(await marks.at(-1).getAttribute('aria-pressed'),'true')
        assert.equal(await p.locator('canvas[data-dock=ready]').count(),1)
        if(process.env.BOS_ALL_SHOTS==='1')await snap(id+'-metrics')
        await p.locator('[data-back-events]').click()
        await p.locator('.ob-camera canvas[data-dock=ready]').waitFor()
      }
      rows.push({expected:id,...info,scene,board})
      assert.equal(new URL(p.url()).origin,origin)
      if(index%9===5)await p.goBack()
      else await p.locator('[data-return-room]').first().click()
      await p.locator('[data-terminal]').waitFor({state:'detached'})
      await p.locator('[data-webdesk=apps]').waitFor()
      assert.equal(p.url(),base)
      await report()
    })
  }
  await p.locator('[data-destination=dashboards]').click()
  const keys=await p.locator('.wd-reports > .wd-filter button').evaluateAll(ns=>ns.map(n=>n.dataset.option))
  assert.ok(keys.length>=8&&keys[0]==='overview',keys)
  const reports=keys.slice(1)
  assert.ok(reports.includes('wins'))
  await action('overview',async()=>{
    await p.locator('[data-option=overview]').click()
    await p.locator('[data-overview]').waitFor()
    const lines=p.locator('[data-overview-row]')
    assert.deepEqual((await lines.evaluateAll(nodes=>nodes.map(n=>n.dataset.overviewRow))).sort(),[...reports].sort())
    const first=await lines.first().getAttribute('data-overview-row')
    assert.equal(first,role==='buyer'?'traffic':role==='finance'?'finance':'plan')
    for(const id of reports){
      const line=p.locator('[data-overview-row="'+id+'"]')
      await line.locator('[data-entry="0"]').waitFor()
      assert.equal(await line.locator('[data-project]').count(),1)
      assert.ok(await line.locator('[data-entry]').evaluateAll(nodes=>nodes.every(n=>{
        const text=n.querySelector('strong bdi').textContent
        return text.length&&!/NaN|undefined|Infinity/.test(text)&&(text!=='0'||n.querySelector('i i').style.width==='0%')
      })),id)
    }
    const parts=reports.includes('traffic')?!hosted&&role==='buyer'?[process.env.BOS_TEST_CHANNEL||'meta']:['meta','google','tiktok','chatgpt']:[]
    assert.deepEqual(await p.locator('[data-overview] option').evaluateAll(ns=>ns.map(n=>n.value)),parts)
    if(process.env.BOS_ALL_SHOTS==='1')await snap('overview')
  })
  for(const key of reports)await action('board-'+key,async()=>{
    await p.locator('.wd-reports > .wd-filter [data-option="'+key+'"]').click()
    const parts=key==='traffic'?!hosted&&role==='buyer'?[process.env.BOS_TEST_CHANNEL||'meta']:['meta','google','tiktok','chatgpt']:['']
    if(key==='traffic')assert.deepEqual(await p.locator('.wd-report [data-option]').evaluateAll(ns=>ns.map(n=>n.dataset.option)),parts)
    for(const part of parts){
      if(part)await p.locator('.wd-report [data-option="'+part+'"]').click()
      await p.locator('[data-drill="'+key+'"]').waitFor()
      const items=await p.locator('.wd-series').allTextContents()
      assert.ok(items.length>0&&items.every(s=>!/NaN|undefined|Infinity/.test(s)),items)
      for(let i=0;i<items.length;i++){
        const row=p.locator('.wd-series').nth(i)
        await row.click()
        assert.equal(await row.getAttribute('aria-pressed'),'true')
      }
      if(process.env.BOS_ALL_SHOTS==='1')await snap('board-'+key+part)
      const views=process.env.BOS_ALL_LENSES==='1'?await inspectChart(p,key,part,items.length):undefined
      boards.push({key,part,items,views})
      await report()
    }
  })
  console.log(role,rows.length,'opened',boards.length,'reports',issues.length,'errors',failures.length,'suspect')
  assert.deepEqual(issues,[])
  assert.deepEqual(failures,[])
}

export async function checkObjects(t,{p,base,issues,role}){
  const l=q=>p.locator(q)
  await l('[data-item=profile]').waitFor()
  const roomIds=await l('[data-room-link]').evaluateAll(nodes=>nodes.map(el=>el.dataset.roomLink))
  const expected=await l('.wd-app-list [data-item]').evaluateAll(nodes=>nodes.map(el=>el.dataset.item))
  await p.emulateMedia({reducedMotion:'reduce'})
  // Start at the smallest desktop bay and visit every shelf by keyboard.
  await p.setViewportSize({width:632,height:514})
  await p.goto(base+'&room=plan&panel=apps')
  await l('[data-bay]').waitFor()
  const rooms=await l('[data-suite]').evaluateAll(nodes=>nodes.map(n=>n.dataset.suite).filter(k=>!['all','pinned'].includes(k)))
  const seen=new Set(),problems=[]
  let samples=0
  const shots=process.env.BOS_EVIDENCE
  for(const room of rooms){
    const index=roomIds.indexOf(room)
    await l('[data-suite='+room+']').click()
    await l('[data-bay="'+index+'"]').waitFor()
    const gallery=l('.orb-gallery')
    const order=await l('[data-work-app]').first().getAttribute('data-work-app')
    for(let page=0;page<20;page++){
      const ids=await l('[data-work-app]').evaluateAll(nodes=>nodes.map(n=>n.dataset.workApp))
      if(!ids.length||page&&ids[0]===order)break
      for(const id of ids){
        assert.ok(!seen.has(id),'repeated '+id)
        seen.add(id)
        const b=l('[data-work-app="'+id+'"]')
        await b.focus()
        await l('[data-work-app="'+id+'"][data-pointing]').waitFor()
      }
      for(const [j,lens] of ['front','orbit','above'].entries()){
        if(j||page)await p.keyboard.press('v')
        await l('.orb-gallery[data-lens='+lens+']').waitFor()
        const fail=await gallery.evaluate(async el=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
          const labels=Array.from(el.querySelectorAll('[data-work-app]'))
          const bar=el.querySelector('footer').getBoundingClientRect()
          const failed=[]
          for(const b of labels){
            const label=b.getBoundingClientRect()
            const h=b.querySelector('[data-app-hit]').getBoundingClientRect()
            const at=r=>document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[data-work-app]')
            const id=b.dataset.workApp
            // CSS must not interpolate an older position against a new hit plane.
            // A snapshot two frames later can miss a one-frame collision.
            const css=getComputedStyle(b)
            if(css.transitionProperty.split(',').some(key=>['all','width','transform'].includes(key.trim()))&&
              css.transitionDuration.split(',').some(time=>parseFloat(time)>0))failed.push(id+' projection transition')
            if(at(label)!==b||at(h)!==b||h.height<22||h.width<24)failed.push(id+' hit')
            if(label.left<0||label.right>innerWidth||label.bottom>bar.top-1&&label.right>bar.left&&label.left<bar.right)failed.push(id+' bounds')
            if(b.scrollWidth>b.clientWidth+1&&label.right>innerWidth-1)failed.push(id+' width')
            if(labels.some(node=>node!==b&&node.getBoundingClientRect().right>label.left&&node.getBoundingClientRect().left<label.right))failed.push(id+' overlap')
          }
          return failed
        })
        samples+=ids.length
        if(fail.length){
          problems.push([room,page,lens,fail])
          if(shots&&problems.length<=3){
            await mkdir(shots,{recursive:true})
            await p.screenshot({path:shots+'/overlap-'+role+'-'+room+'-'+page+'-'+lens+'.png'})
          }
        }
      }
      if(!await l('[data-bay-next]').count())break
      await l('[data-bay-next]').click()
      await p.waitForFunction(prev=>document.querySelector('[data-work-app]')?.dataset.workApp!==prev,ids[0])
      await l('[data-bay] [data-work-app]').first().waitFor()
    }
  }
  t.diagnostic(role+' · '+seen.size+' apps, '+samples+' object and caption targets')
  assert.deepEqual([...seen].sort(),expected.sort())
  assert.deepEqual(problems,[])
  await l('[data-suite=plan]').click()
  await p.setViewportSize({width:935,height:793})
  const target=l('[data-work-app=calendar] [data-app-hit]')
  await target.hover()
  await l('[data-work-app=calendar][data-pointing]').waitFor()
  await target.click()
  await l('[data-terminal-app][data-page=calendar]').waitFor()
  assert.deepEqual(issues,[])
}

// The same selected metric, source, legend and clickable model must survive
// every camera. The activity roll can receive new events while it is open.
async function inspectChart(p,key,part,length){
  const table=p.locator('[data-report-table="'+key+'"]')
  const last=length-1
  await table.locator('[data-project]').click()
  const modal=p.locator('dialog[data-window=dashboard]')
  const expected='[data-report="'+key+'"]'+(part?'[data-source="'+part+'"]':'')
  await modal.locator(expected).waitFor()
  await modal.locator('[data-column="'+last+'"][aria-pressed=true]').waitFor()
  const read=async()=>modal.locator('[data-graphic=columns] [data-column="0"]').waitFor()
  await read()
  let selected=last
  const frames=[]
  for(const [i,lens] of ['orbit','above','front'].entries()){
    if(i)await p.keyboard.press('v')
    await modal.locator(expected+'[data-angle='+lens+']').waitFor()
    await read()
    const result=await modal.evaluate(async(el,count)=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const list=[...el.querySelectorAll('[data-column]')]
      const rect=el.querySelector('[data-graphic=columns]').getBoundingClientRect()
      const captions=[...el.querySelectorAll('[data-metric] bdi')]
      const reasons=[]
      let hits=0
      if(list.length!==count||list.length!==captions.length)reasons.push('missing metric')
      for(const [n,item] of list.entries()){
        const {x,y,width,height}=item.getBoundingClientRect()
        const pt=document.elementFromPoint(x+width/2,y+height/2)
        if(!item.contains(pt)||width<18||height<18)reasons.push([n,'hit',Math.round(x),Math.round(y),width,height,pt?.tagName])
        else hits++
        if(item.textContent!==captions[n]?.textContent)reasons.push('legend')
        if(x<rect.x-2||y<rect.y-2||x+width>rect.right+2||y+height>rect.bottom+2)reasons.push('clipped metric')
      }
      return {hits,reasons}
    },length)
    frames.push({lens,...result})
    assert.deepEqual(result.reasons,[],key+' '+lens+' '+JSON.stringify(result))
    selected=i%length
    await modal.locator('[data-column="'+selected+'"]').click()
    await modal.locator('[data-metric="'+selected+'"][aria-pressed=true]').waitFor()
  }
  await p.keyboard.press('Escape')
  await modal.waitFor({state:'hidden'})
  await table.locator('[data-metric="'+selected+'"][aria-pressed=true]').waitFor()
  return frames
}
