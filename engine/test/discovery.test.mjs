import test from 'node:test'
import assert from 'node:assert/strict'
import {threadMatches,speaking} from '../../app/components/team/space/desk/thread-matches.ts'
import {replyTask} from '../../app/components/team/space/desk/reply-task.ts'
import {appScore,appQuery,guidedTerm,queryOf,keywordMatch,serviceScore} from '../../app/lib/discovery.ts'
import {queryTasks,reportQuery} from '../../app/components/team/space/desk/indices.ts'

test('Search understands tasks without mixing assignees, dates, status or urgency',()=>{
  const tasks=[
    ['1','Project Amber',true,'2026-04-04','urgent','blocked'],
    ['2','Project Amber',false,'2026-04-04','urgent','blocked'],
    ['3','Other',true,'2026-04-05','normal','active'],
    ['4','Berlin',true,'2026-04-06','normal','planned'],
    ['5','QA 1201',true,'2026-04-07','focus','planned'],
    ['6','No date',true,'','normal','planned']
  ].map(([id,title,assignedToMe,due,priority,status])=>({id,title,due,assignedToMe,status,priority,person:assignedToMe?'me':'2'}))
  const pick=t=>queryTasks(queryOf(t),tasks,'2026-04-05',()=> 'Test Peer').map(item=>item.task.id)
  for(const s of ['мої прострочені','покажи мої термінові задачі Amber','my overdue tasks','задачі на вчора мої','мои просроченные задачи','המשימות שלי באיחור'])assert.deepEqual(pick(s),['1'],s)
  assert.deepEqual(pick('завтра'),['4'])
  assert.deepEqual(pick('мої задачі на сьогодні'),['3'])
  assert.deepEqual(pick('задачі на тиждень'),['3','4','5'])
  assert.deepEqual(pick('заблоковані завдання Peer'),['2'])
  assert.deepEqual(pick('2026-04-05'),['3'])
  assert.deepEqual(pick('QA 1202'),[])
  assert.deepEqual(pick('QA 1201'),['5'])
})
test('Search respects a board, its metrics, dates and granted networks',()=>{
  const names=['leads','plan','finance','standards','dot','activity','traffic','team'].map(n=>[n,n])
  const pick=(term,scope,channels=['meta','google'])=>reportQuery(queryOf(term),names,channels,scope).sort((a,b)=>b.score-a.score)[0]
  assert.equal(pick('Скільки було лідів учора?').board,'leads')
  assert.equal(pick('активність за останні 8 годин').minutes,480)
  assert.equal(pick('активність за 4 години'),undefined)
  assert.equal(pick('продажі Google').metric,3)
  assert.equal(pick('продажі Google').network,'google')
  assert.equal(pick('а скільки продажів?',{board:'traffic',channel:'google'}).network,'google')
  assert.equal(pick('а скільки продажів?',{board:'leads'}).board,'leads')
  assert.equal(pick('Google ads',undefined,['meta']),undefined)
  assert.equal(pick('Мои непрочитанные').board,'team')
  assert.equal(pick('черга Dot').board,'dot')
  assert.equal(pick('принципи роботи').board,'standards')
  assert.equal(pick('Google Ads, 2022'),undefined)
})
test('Search tolerates typing errors, layout mistakes and translation without confusing clients',()=>{
  assert.ok(keywordMatch('Hermes Agent connector','як підключити гермес'))
  assert.ok(keywordMatch('OpenClaw MCP','Open Claw'))
  assert.ok(keywordMatch('Qwen Code','квен код'))
  assert.ok(keywordMatch('AdsPower','фвызщцук'))
  assert.ok(keywordMatch('calendar Календар','каленадр'))
  assert.ok(appScore(queryOf('де виставити права на канали'),{id:'channels',name:'Channels',tags:''}))
  assert.equal(serviceScore(queryOf('підключи gmail'),'sharedMail','Microsoft Outlook'),0)
  assert.ok(serviceScore(queryOf('підключи gmail'),'google','Google Workspace'))
  assert.ok(!keywordMatch('report 1249','report 1239'))
})

import {taskIntent} from '../../app/components/team/space/desk/intent.ts'

test('Commands prefill only explicit personal tasks. Leave quoted titles, dates and unknown instructions intact.',()=>{
  const read=s=>taskIntent(s,'2028-02-28')
  for(const s of ['створи мені завдання на завтра терміново: QA тест','создай задачу на завтра, срочно QA тест','Add a task tomorrow urgent: QA тест','צור לי משימה למחר דחוף: QA тест','/task !! 2028-02-29 QA тест'])
    assert.deepEqual(read(s),{title:'QA тест',due:'2028-02-29',priority:'urgent'},s)
  assert.deepEqual(read('створи завдання на сьогодні важливе – Перевірити'),{title:'Перевірити',due:'2028-02-28',priority:'focus'})
  assert.deepEqual(read('/task 2028-02-30 QA'),{title:'2028-02-30 QA'})
  assert.deepEqual(read('/task today tomorrow QA'),{title:'today tomorrow QA'})
  assert.equal(read('/task: tomorrow and next week').title,'tomorrow and next week')
  assert.equal(read('/task «завтра»').due,undefined)
  assert.equal(read('/task').title,'')
  for(const s of ['my tasks','where is add task','нові завдання','коли створити задачу','постав задачу для Марії','create task for Emily','створи задачу @buyer','create tasks','створи задачуся','המשימות שלי'])
    assert.equal(read(s),undefined,s)
})

import {activityIntents,taskFilter} from '../../app/components/team/space/desk/indices.ts'

test('Spoken questions have an exact scope and distinguish messages, chats, activity and availability',()=>{
  const boards=['links','team','activity','dot','traffic','leads','plan'].map(n=>[n,n])
  const pick=t=>reportQuery(queryOf(t),boards,['google']).sort((a,b)=>b.score-a.score)[0]
  for(const s of ['хто на зв’язку','кто на связи','Who is online?','מי זמין'])assert.equal(queryOf(s).has('presence'),true,s)
  for(const s of ['Чим зайнята команда?','Чем занята команда','What is my team doing?','מה הצוות עושה']){
    assert.equal(pick(s).board,'activity',s)
    assert.equal(pick(s).metric,-1,s)
  }
  assert.equal(pick('непрочитані чати').metric,1)
  for(const s of ['скільки непрочитаних повідомлень','чи є нові повідомлення','do I have new messages?','Есть ли у меня новые сообщения?','הודעות חדשות'])
    assert.equal(pick(s).metric,2,s)
  assert.equal(pick('pending review').metric,1)
  assert.equal(pick('conversion rate Google').network,'google')
  assert.equal(pick('conversion rate Meta'),undefined)
  assert.equal(pick('How many tasks are open?').board,'plan')
  assert.ok(taskFilter(queryOf('Що гальмує мою роботу?')))
  assert.ok(!taskFilter(queryOf('Що гальмує мою роботу у Example 17?')))
  assert.equal(pick('Що нового від співробітників клієнта 6249?'),undefined)
})

test('Activity search never chooses an ungranted, fuzzy or ambiguous teammate',()=>{
  const people=[{value:'a',label:'Eva Stone'},{value:'b',label:'Eva Lake'}]
  const pick=(s,isTeam=true)=>activityIntents(queryOf(s),isTeam,people).map(i=>[i.filter,i.term.terms.join(' ')])
  assert.deepEqual(pick('Що робила Eva Stone за 8 годин?'),[['a','activity 8 hour']])
  assert.deepEqual(pick('Активність Eva').map(([key])=>key),['a','b'])
  assert.deepEqual(pick('Активність Eva',false),[['','activity eva']])
  assert.deepEqual(pick('Активність Ewa'),[['','activity ewa']])
  assert.deepEqual(pick('що я робив'),[['@owner','activity']])
  assert.deepEqual(pick('моя активність',false),[['','activity']])
  assert.deepEqual(pick('Чим зайнята команда'),[['','team activity']])
  assert.deepEqual(pick('Активність Dot за годину'),[['agent','activity dot hour']])
})

test('Only reviewed plain-text steps or a quote from this reply reach the private task preview',()=>{
  const text=[
    '## План','1. **Перевірити графік**','   - [x] Перевірено','~~~js','- exec()','~~~',
    '2) הוספת פגישה','(3) [ ] Повторити звірку','- Перевірити графік','* ☑️ Зроблено'
  ].join('\n')
  const steps=['Перевірити графік','הוספת פגישה','Повторити звірку']
  assert.deepEqual(replyTask(text),{title:steps[0],lines:steps,keep:true})
  assert.deepEqual(replyTask(text,'unrelated'),replyTask(text))
  assert.deepEqual(replyTask(text,'графік'),{title:'графік',lines:['графік',...steps],keep:true})
  assert.deepEqual(replyTask('23'),{title:'23',lines:undefined,keep:true})
  assert.equal(replyTask('~~~\n1. Script\n~~~\n- [x] Done').title,'')
  assert.equal(replyTask('First\r\nLast','Last').title,'Last')
  assert.equal(replyTask('1. '+('А'.repeat(220))).title.length,220)
})

test('Thread results use the same permission and branch filters as reading, including during an in-memory update',()=>{
  const branch='83b8a90d-44cf-4ba7-b83c-fdc2b2766eca'
  const response=(topic,seq,at)=>({text:'#bOS/'+topic+'\nQA · Чернетка Monday',answer:'🟣 '+('QA '.repeat(1300))+'Borealis043',status:'answered',at:seq,answered:at,seq})
  const main=response('plan',1,40)
  const older=response('plan\n#thread/'+branch,4,50)
  const extra=response('finance',7,70)
  const manual={...response('plan',6,80),via:'manual'}
  const hidden={...response('plan',9,115),status:'open'}
  const rows=[hidden,manual,extra,older,main]
  function find(line,scope={room:'plan'},role='buyer'){
    return threadMatches(queryOf(line),rows,role,scope,id=>id)
  }
  for(const s of ['остання відповідь у цьому треді','последний ответ в этой ветке','latest reply in this thread','תשובה אחרונה בשיחה הזאת']){
    assert.deepEqual(find(s).map(x=>x.anchor),[6])
    assert.deepEqual(find(s,{room:'plan',thread:branch}).map(x=>x.anchor),[4])
  }
  for(const s of ['що відповів Dot про Borealis043','что ответил агент про Borealis043','what did Dot say about Borealis043','מה ענה דוט על Borealis043']){
    const found=find(s)
    assert.deepEqual(found.map(x=>x.anchor),[4,1],s)
    const {from,to,source}=found[0].range
    assert.equal(source,'answer')
    assert.equal(older.answer.slice(from,to),'Borealis043')
    assert.equal(found[0].snippet.word,'Borealis043')
    assert.ok(found[0].snippet.before.length<40)
  }
  assert.equal(find('Borealis043').length,3)
  assert.equal(find('Borealis043',{},'owner').length,4)
  assert.equal(find('Borealis043',{},'buyer').length,3)
  assert.equal(find('Borealis043',{},'buyer').every(item=>item.room!=='finance'),true)
  assert.equal(find('Borealis044').length,0)
  assert.equal(find('що я питав про Borealis043').length,0)
  assert.equal(find('what did I ask about Monday')[0]?.range?.source,'prompt')
  assert.equal(find('що я питав про Monday')[0]?.snippet?.word,'Monday')
  assert.equal(find('що відповів Dot про Polaris090').length,0)
  main.answer='Polaris090'
  assert.equal(find('що відповів Dot про Polaris090')[0]?.anchor,1)
  assert.deepEqual(find('що відповів Dot про Borealis043').map(x=>x.anchor),[4])
  for(const s of ['how many replies','скільки відповідей Dot','кількість відповідей','що відповів Codex','dashboard answers']){
    assert.equal(speaking(queryOf(s)),undefined,s)
  }
})

test('Spatial directions are exact boundary phrases in four languages, never pasted commands or links',()=>{
  for(const [text,term] of [
    ['Покажи мені календар у 3D!', 'календар'],
    ['де знайти календар у кімнаті?', 'календар'],
    ['show me the app Calendar in the room','calendar'],
    ['  ３Ｄ  Calendar ','calendar'],
    ['Покажи мне календарь в 3д пространстве','календарь'],
    ['הצג את היומן בתלת ממד','היומן'],
    ['покажи активність за останні 8 годин у 3D','активність за останні 8 годин']
  ]){
    assert.equal(guidedTerm(text),term,text)
    assert.equal(appQuery(text).input,queryOf(term).input,text)
  }
  for(const text of ['Google Workspace','3D','my room inside a team','/apps calendar in 3D',
    'https://example.test/ in 3D','send test@example.test in 3D','"app" in 3D','3D a\nb',
    '3D '+('x'.repeat(118)),'3D mail＝token','«Покажи календар у 3D»','3d /report','calendar in 3D with my notes']){
    assert.equal(guidedTerm(text),undefined,text)
    assert.deepEqual(appQuery(text).terms,queryOf(text).terms,text)
  }
})
