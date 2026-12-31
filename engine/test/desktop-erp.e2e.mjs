import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap} from './service-browser.mjs'

test('ERP · visual funnel from rehearsal to a real case and independent journal review in two profiles',{timeout:100000},async t=>{
  const {a,staff:p,client:q,issues,member}=await fixture(t,{config:false})
  const ready=()=>p.waitForTimeout(335)

  const click=(s,r=p)=>r.getByRole('button',{name:s,exact:typeof s==='string'}).first().click({timeout:5500})
  const open=async(v='processStudio')=>{
 await p.goto(a.origin+'/crm?view='+v)
 await p.locator('[data-bos="'+v.split('&')[0]+'"]').waitFor({timeout:6320})
 await ready()
}
  const ep=p.locator('[data-bos=processStudio]'),sheet=p.locator('.ep-sheet[open]')


  await open()
  await ep.getByLabel('Назва схеми').fill('TEST · Воронка')
  await ep.getByLabel('Назва кроку').fill('Візити на сайт')
  await ep.getByRole('button',{name:'Зберегти',exact:true}).click()
  await ep.getByRole('button',{name:'Версії',exact:true}).waitFor()
  const block=ep.locator('.ep-block-face').first()
  await block.press('Shift+ArrowUp')
  await click('Скасувати зміну',ep)
  await ep.getByLabel('Назва схеми').fill('Залучення · DEMO')
  await click('Симуляція',ep)
  await click('Запустити симуляцію',ep)
  await ready()

  await ep.getByRole('button',{name:'Опублікувати',exact:true}).waitFor()
  assert.match(await ep.innerText(),/81/)
  assert.equal(a.db.prepare('select count(*) n from bos_erp_runs').get().n,0)
  await p.waitForTimeout(1620)
  await snap(p,'studio-funnel')
  await click('Нотатки',ep)
  await ep.locator('.ep-controls textarea').fill('DEMO · перевірено перед публікацією')
  await click('Додати нотатку',ep)
  await ep.getByText('DEMO · перевірено перед публікацією',{exact:true}).waitFor({timeout:5600})
  await click('Версії',ep)
  await ep.locator('.ep-controls').getByText(/v2/).first().waitFor({timeout:4500})
  await click('Опублікувати',ep)
  await sheet.locator('button.primary').click({timeout:5500})
  await click('Почати процес',ep)
  const erp=p.locator('[data-bos=erp]')
  await erp.getByLabel('Назва справи').fill('TEST · Формування заявок')
  await erp.getByLabel('Кількість входів').fill('1000')
  await click('Запустити',erp)
  await ready()

  for (const n of [1000,460,253,81]){
    await erp.getByLabel(/Фактична кількість/).fill(String(n),{timeout:4200})
    await erp.getByLabel('Результат кроку').fill('TEST '+n)
    await click('Завершити крок',erp)
    await erp.getByText('TEST '+n,{exact:true}).first().waitFor({timeout:3800})
  }
  await ready()

  assert.match(await erp.locator('.ep-comparison').innerText(),/8[,.]1/)
  assert.equal(a.db.prepare('select state from bos_erp_runs').get().state,'completed')
  await snap(p,'erp-case')

  await click('Довідники',erp)
  await click('Створити структуру',erp)
  for(const [key,name] of Object.entries({entity:'Forma TEST',unit:'Operations',cost:'Production',profit:'Media'})){
    await sheet.locator('input[name="'+key+'"]').fill(name)
  }
  await sheet.locator('button[type=submit]').click()
  await sheet.waitFor({state:'hidden',timeout:3300})
  await erp.getByText('Forma TEST').first().waitFor({timeout:3400})

  await snap(p,'erp-directory')

  await click('Головна книга',erp)
  await click('Нова проводка',erp)
  await sheet.getByLabel('Номер документа').fill('EXP-339')
  await sheet.locator('select').first().selectOption({index:1})
  await sheet.getByLabel('Дебет 1').fill('49.21')
  await sheet.getByLabel('Кредит 2').fill('49.20')
  await sheet.getByLabel('Підстава').fill('TEST · Нарахування')
  const submit=sheet.locator('button[type=submit]')
  assert.equal(await submit.isDisabled(),true)
  await sheet.getByLabel('Кредит 2').fill('49.21')
  await submit.click()
  await sheet.waitFor({state:'hidden',timeout:4000})
  await click(/Загальний журнал/,erp)
  await erp.getByText('EXP-339').first().waitFor({timeout:3800})


  await erp.getByText('EXP-339').first().click()
  assert.equal(await sheet.getByText('Погодити й провести').count(),0)
  await p.keyboard.press('Escape')
  const emp=await member('finance','Claire')
  await q.goto(a.origin+'/crm')
  await q.locator('input[name=login]').fill(emp.credentials.email)
  await q.locator('input[name=password]').fill(emp.credentials.password)
  await q.locator('.sign-in-submit').click()
  await q.locator('input[name=password]').waitFor({state:'hidden',timeout:6500})
  await q.goto(a.origin+'/crm?view=erp&area=ledger')
  const other=q.locator('[data-bos=erp]')
  await other.waitFor({timeout:5600})
  await click('Нова проводка',other)
  const d=q.locator('.ep-sheet[open]')
  await d.getByLabel('Номер документа').fill('EXP-223')
  await d.locator('select').first().selectOption({index:1})
  await d.getByLabel('Дебет 1').fill('450')
  await d.getByLabel('Кредит 2').fill('450')
  await d.getByLabel('Підстава').fill('DEMO · Забезпечення')
  await d.locator('button[type=submit]').click()
  await d.waitFor({state:'hidden',timeout:4310})
  await p.goto(a.origin+'/crm?view=erp&area=ledger')
  await erp.waitFor({timeout:5700})
  await click(/Загальний журнал/,erp)
  await erp.getByText('EXP-223').first().click({timeout:5300})
  await sheet.getByLabel('Підстава рішення').fill('TEST · Звірено')
  await click('Погодити й провести',sheet)
  await sheet.waitFor({state:'hidden',timeout:3610})
  await click(/Обороти/,erp)
  await p.waitForTimeout(330)
  assert.match(await erp.innerText(),/450[,.]00/)

  await snap(p,'erp-ledger')
  assert.deepEqual(issues,[])
})

test('Enterprise panels · the product, pilot and tabs stay separate in a split window and RTL',{timeout:66000},async t=>{
  const {a,staff:p,member,issues}=await fixture(t,{config:false})
  await member('worker','Amy')
  await member('manager','Max')
  for(const [view,marker,language] of [['agentHub','agents','en'],['accessMap','access-map','he'],
      ['processStudio','processStudio','ru'],['erp','erp','uk']]){
    await p.evaluate(k=>localStorage.setItem('leadgen.locale.v1',k),language)
    await p.goto(a.origin+'/crm?view='+view)
    const panel=p.locator('[data-bos="'+marker+'"]')
    await panel.waitFor({timeout:11000})
    await p.locator('.ym-top .or-ledger-seat').waitFor({timeout:5200})
    await p.evaluate(()=>document.fonts.ready.then(()=>{}))
    for(const width of [1366,1280,1200,1080,961,795,393,320]){
      await p.setViewportSize({width,height:890})
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
      const dimensions=await panel.evaluate(el=>{
        const top=document.querySelector('.ym-top')
        const nodes=[...top.querySelectorAll(':scope>span>*, :scope>:not(span)')]
        const text=document.createRange()
        text.selectNodeContents(top.querySelector('.ya-create span'))
        const lines=new Set([...text.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top)))
        const placed=nodes.filter(n=>n.getBoundingClientRect().width>0)
        const rect=placed.map(n=>n.getBoundingClientRect()).sort((a,b)=>a.left-b.left)
        return {
          direction:el.dir,wrappedCreate:lines.size>1,
          labelOverflow:placed.some(n=>n.matches('[data-bos=suite], [data-bos=phone-suite]')&&n.scrollWidth-n.clientWidth>2),
          overlap:rect.some((r,i)=>r.left< -2||r.right>innerWidth+2||!!i&&rect[i-1].right>r.left+2),
          panelOverflow:el.scrollWidth-el.clientWidth>2||document.documentElement.scrollWidth>innerWidth+2,
          hiddenTabs:[...el.querySelectorAll('.ah-head .ep-tabs, .ia-header .ia-tabs, .ep-nav nav')].some(n=>n.scrollWidth-n.clientWidth>2)
        }
      })
      assert.deepEqual(dimensions,{direction:language==='he'?'rtl':'ltr',wrappedCreate:false,labelOverflow:false,overlap:false,panelOverflow:false,hiddenTabs:false},
        view+' '+width+' '+JSON.stringify(dimensions))
    }
  }
  assert.deepEqual(issues,[])
})
