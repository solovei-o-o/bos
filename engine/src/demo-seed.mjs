import {randomUUID} from 'node:crypto'
import {sampleIntake} from './demo-intake.mjs'
import {demoFinance} from './demo-finance.mjs'
const newId=randomUUID
export const copy={
  uk:['Марта','Привіт! Хочу зрозуміти, як працює навчальний рахунок. Покажете на прикладі?',
    'Звісно. Покажу на графіку, як змінюється результат із комісією. Усі суми тут навчальні.',
    'Вартість операції','Порівняйте дві симуляції з різною комісією. Запишіть спостереження й надішліть мені результат.',
    'План навчальної сесії','1. Відкрити навчальний рахунок.\n2. Порівняти результат з комісією та без неї.\n3. Обговорити висновок із консультантом.\n\nНавчальний приклад. Усі імена та суми вигадані.',
    'Звірити котирування симулятора','Зібрати звіт по вправах','Перевірити матеріали для клієнта','Переглянути результат Марти'],
  en:['Marta','Hi! Can you walk me through the practice account?',
    'Of course. Let’s see how fees change the result on the chart. All funds here are simulated.',
    'Transaction costs','Compare two runs with different fees. Add a note and send me the result.',
    'Practice session','1. Open the practice account.\n2. Compare performance with and without fees.\n3. Review your observation with the adviser.\n\nSynthetic exercise. All names and figures are fictional.',
    'Check practice quotes','Prepare the exercise report','Review the customer material','Review Marta’s result'],
  ru:['Марта','Здравствуйте! Покажете, как работает учебный счёт?',
    'Конечно. Посмотрим на графике, как комиссия меняет результат. Все суммы учебные.',
    'Стоимость операции','Сравните две симуляции с разной комиссией. Запишите наблюдение и отправьте мне результат.',
    'План учебной сессии','1. Открыть учебный счёт.\n2. Сравнить результаты с комиссией и без неё.\n3. Обсудить вывод с консультантом.\n\nУчебный пример. Все имена и суммы вымышлены.',
    'Проверить котировки симулятора','Собрать отчёт по упражнениям','Проверить материалы для клиента','Проверить результат Марты'],
  he:['מרתה','שלום, אפשר לראות איך עובד חשבון התרגול?',
    'כמובן. נבדוק בגרף איך עמלה משפיעה על התוצאה. כל הסכומים הם לתרגול.',
    'עלות עסקה','השוו בין שתי הדמיות עם עמלות שונות. הוסיפו הערה ושלחו לי את התוצאה.',
    'תכנית תרגול','1. פתיחת חשבון תרגול.\n2. השוואת תוצאות עם ובלי עמלה.\n3. דיון במסקנות עם הנציג.\n\nתרגיל לדוגמה. כל השמות והסכומים בדויים.',
    'בדיקת נתוני ההדמיה','הכנת דוח תרגול','בדיקת מסמכים ללקוח','סקירת התוצאה של מרתה'],
}
const cookie=s=>s.split(';',1)[0]

export async function seed(store,account,lang,request,{handleSiteApi,append,check,credentials}){
  const {env,c}=store,db=env.DB.handle
  const [name,intro,greeting,exercise,body,document,content,quotes,report,material,review]=copy[lang]
  const api=async(jar,path,fields,method='POST')=>{
    const incoming=new Request(c.origin+'/api/'+path,{method,headers:{'Content-Type':'application/json',origin:c.origin,
      'cf-connecting-ip':'127.0.0.1',...(jar?{cookie:cookie(jar)}:{})},body:JSON.stringify(fields)})
    const res=await (path.startsWith('bos/')?request(incoming):handleSiteApi(incoming,env))
    if(!res.ok)throw Error(path+' '+res.status+' '+(fields.action||''))
    return {body:await res.json(),jar:res.headers.getSetCookie?.()[0]??res.headers.get('set-cookie')}
  }
  const login=credentials?.login??(async(user,password)=>(await api(null,'leadgen/auth/login',{login:user,password})).jar)
  const employee=await login(account.email,account.password)
  const staff=async(action,fields={})=>(await api(employee,'bos/clients',{requestId:newId(),action,...fields})).body
  const {settings:s}=await staff('list')
  await staff('configure',{revision:s.revision,enabled:true,trading:true,
    source:s.sources.find(v=>v.name==='Direct').id,headline:'Money Station · DEMO',intro:''})
  const start=await api(null,'bos/visit',{action:'visit',name:name+' · DEMO',intro,allow:true,requestId:newId()})
  const room=start.body.id,customer=start.jar
  await staff('message',{room,text:greeting})
  const draft=await staff('draft',{room,title:document+' · DEMO',body:content,revision:0})
  await staff('issue',{room,replace:null,confirm:true,...draft})
  await staff('care',{room,op:'exercise',title:exercise,text:body,ttl:14400,symbol:'NVDA'})
  const add=credentials?.add??(async(key,name,role)=>{
    const email=key+'@company.example',password=newId()
    const member=(await api(employee,'leadgen/access/members',{name,email,appRole:role,projectIds:['manager','buying_head'].includes(role)?[db.prepare('SELECT id FROM lg_projects LIMIT 1').get().id]:[]})).body.member
    await api(employee,'leadgen/access/members/'+member.id+'/password',{login:email,password},'PUT')
    const jar=await login(email,password)
    return {id:member.id,jar}
  })
  const tech=await add('alex','Alex','tech'),ledger=await add('mia','Mia','finance'),staffer=await add('lev','Lev','tech')
  const seller=await add('nina','Nina','manager'),buyer=await add('kai','Kai','buying_head')
  const seat=({id},appRole)=>({membershipId:id,appRole,...db.prepare(
    'SELECT user_id userId, workspace_id workspaceId FROM lg_members WHERE id=?').get(id)})
  // The sample buyer has access to the demo Meta channel only.
  db.prepare("INSERT INTO lg_buyer_channel_members(workspace_id,channel_id,member_id) SELECT workspace_id,'meta',id FROM lg_members WHERE id=?").run(buyer.id)
  await demoFinance({api,db,employee,ledger,buyer,newId})
  const nina=seat(seller,'manager'),kai=seat(buyer,'buying_head')
  sampleIntake(env,nina.workspaceId,seller.id)
  const trail=[
    [nina,'work.open'],[nina,'crm.open'],[nina,'customer.open'],[kai,'work.open'],
    [kai,'tracker.open'],[kai,'tracker.copied'],[nina,'customer.reply'],[kai,'aio.campaigns'],
    [nina,'customer.point'],[kai,'adspower.open'],[kai,'adspower.active'],[kai,'ads.meta'],
    [nina,'customer.document'],[nina,'task.done'],
  ]
  const now=Date.now()
  for(const [i,[actor,event]]of trail.entries())append(db,actor,event,'demo',now-(trail.length-i)*15000)
  const day=new Date().toISOString().slice(0,10)
  const task=async(title,assigneeId,blockers=[])=>{
    const item=await api(employee,'core/planning',{action:'create_entry',kind:'task',requestId:newId(),nodeId:'core',
      title:title+' · DEMO',assigneeId,startDate:day,endDate:day,card:{blockers}})
    return item.body.id
  }
  const chart=await task(quotes,tech.id)
  await task(report,ledger.id,[chart])
  await task(material,staffer.id)
  const presence=async()=>{
    for(const [person,signal] of [[ledger,'talk'],[staffer,'free'],[seller,'focus'],[buyer,'focus']])await api(person.jar,'team/spatial',{beacon:signal})
  }
  await presence()
  // The colleague can set a different signal. Do not overwrite it on a timer.
  await api(tech.jar,'team/spatial',{beacon:'focus'})
  const colleague=tech.jar
  for(const value of [employee,colleague])check(/^__Host-leadgen_session=[a-f0-9]{64}; /.test(value))
  check(/^__Host-bosclient-[a-f0-9]{16}=[A-Za-z0-9_-]{43}; /.test(customer))
  let assignment,id
  const progress=()=>({
    coViewed:!!db.prepare("SELECT 1 FROM bos_view_log WHERE room=? AND kind='join'").get(room),
    exercise:db.prepare("SELECT state FROM bos_care_requests WHERE room=? AND kind='exercise' ORDER BY created DESC LIMIT 1").get(room)?.state??'open',
    signed:!!db.prepare("SELECT 1 FROM bos_documents_issued WHERE room=? AND receipt IS NOT NULL").get(room),
    assigned:!!id,done:!!id&&db.prepare("SELECT status FROM lg_core_plan_entries WHERE id=?").get(id)?.status==='done',
  })
  return {identity:{employee,colleague,customer,room,buyer:buyer.jar,finance:ledger.jar},presence,progress,assign:()=>assignment??=task(review,'@owner').then(x=>id=x)}
}
