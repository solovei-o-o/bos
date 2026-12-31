import test from 'node:test'
import assert from 'node:assert/strict'
import {queryOf} from '../../app/lib/discovery.ts'
import {winWindow} from '../../app/components/team/space/desk/win-intent.ts'
import {resultsOf} from '../../app/components/team/space/orbit/personal.ts'
import {reportQuery} from '../../app/components/team/space/desk/indices.ts'

test('Personal windows respect meaning, duration and subject in all four office languages',()=>{
  const boards=['plan','activity','dot','wins','team','leads'].map(id=>[id,id])
  const prompts={
    0:[
      'скільки завдань я виконав сьогодні','сколько задач я выполнила сегодня','what did I get done today',
      'כמה משימות השלמתי היום','скільки XP за сьогодні','how much XP did I earn today',
      'Які мої результати сьогодні','скільки всього я виконав сьогодні','how many tasks did I do today',
      'скільки я сьогодні зробив','мої результати сьогодні'
    ],
    1:[
      'вчорашні результати мої','скільки я заробив учора XP','сколько задач я закрыл вчера',
      'скільки я вчора зробив','what did I finish yesterday','how many tasks did I complete yesterday?',
      'כמה XP הרווחתי אתמול'
    ],
    2:[
      'мої виконані задачі за 7 днів','how many tasks have I completed in the last 7 days',
      'what have I closed over the past week','сколько задач я выполнил за последние 7 дней',
      'мої результати за тиждень','скільки балів за тиждень','כמה השלמתי בשבוע האחרון',
      'כמה משימות השלמתי ב-7 הימים האחרונים','how many tasks did I finish over the last 7 days',
      'скільки завдань я виконав за тиждень','скільки задач виконано за 7 днів',
      'сколько задач я выполнил за неделю','мої результати за сім днів'
    ],
    3:[
      'скільки завдань я виконав','мої виконані завдання','скільки я зробив','покажи мої результати',
      'my completed tasks','скільки я заробив XP','мій XP за весь час','how many XP did I get',
      'how much XP have I earned?','скільки всього я виконав','how many tasks did I finish','my wins','my results',
      'мой XP за все время','мои результаты','התוצאות שלי','my XP','my tasks are done',
      'скільки балів за виконані завдання','скільки я зробив завдань','what have I done','що я виконав',
      'що я зробив за весь час','які мої результати','my total XP','за весь час скільки я заробив XP',
      'досвід за виконані завдання','скільки я зробив за весь час'
    ],
    no:[
      'що я зробив','скільки незавершених завдань','скільки завдань я не виконав','complete my tasks',
      'finish my task','my tasks are not done','скільки команді нараховано XP','скільки XP заробив Андрій',
      'team results','completed tasks from last month','скільки завдань я виконаю завтра',
      'скільки завдань я виконав за 10 днів','я зробив зміни в звіті','мої нагороди','мой уровень',
      'які мої задачі на сьогодні','my weekly plan','my tasks','my completed tasks yesterday and today','додай XP',
      'мої результати за минулий тиждень','мої результати за цей тиждень','скільки зроблено іншими',
      'my results weekly','за останні 5 днів','вчорашні результати Наталії','скільки задач ми виконали',
      'how long did I work today','my ongoing tasks','show me my profile',
      'скільки справ я виконав сьогодні і вчора','мій прогрес','what did I work on today','my activity last 24h',
      'скільки часу я витратив на виконані завдання','мій прогрес у роботі','мій баланс XP за 3 місяці',
      'скільки завдань я виконав за останню добу','мої результати за три дні','скільки XP треба на третій рівень',
      'я виконав завдання за березень','my XP in 7 weeks','скільки я заробив XP за тиждень і 2 дні',
      'мій XP минулого тижня','my xp this week','my XP last week','скільки я зробив за останні 5 днів',
      'how much XP did I get last year','how much xp does the team have','мої результати за позавчора',
      'complete my task','приховай мої результати','що я робив увечері'
    ]
  }
  for(const [key,examples] of Object.entries(prompts))for(const raw of examples){
    const q=queryOf(raw),expected=key==='no'?undefined:Number(key)
    assert.equal(winWindow(q),expected,raw)
    const result=reportQuery(q,boards,[])
    const credit=result.find(r=>r.board==='wins')
    assert.equal(credit?.metric,expected,raw)
    if(credit)assert.equal(result.length,1,raw)
    assert.ok(!reportQuery(q,boards.slice(0,3),[]).some(r=>r.board==='wins'))
  }
  for(const [query,n] of [['а сьогодні',0],['а вчора?',1],['last 7 days',2],['за весь час',3]]){
    const q=queryOf(query)
    assert.equal(winWindow(q),undefined)
    assert.equal(reportQuery(q,boards,[],{board:'wins'})[0]?.metric,n,query)
  }
})

test('A calendar is indivisible and uses day keys even across month and daylight saving boundaries',()=>{
  const days=[{done:1,xp:5},...Array(4).fill({done:0,xp:0}),{done:2,xp:30},{done:1,xp:10}]
  const p={week:{day:'2026-04-02',days},done:6,xp:65}
  const parsed=resultsOf(p)
  assert.deepEqual(parsed.days.map(d=>d.day),['2026-03-27','2026-03-28','2026-03-29','2026-03-30','2026-03-31','2026-04-01','2026-04-02'])
  assert.deepEqual(parsed.periods.map(({done,xp})=>[done,xp]),[[1,10],[2,30],[4,45],[6,65]])
  for(const week of [undefined,{},null,{day:p.week.day,days:days.slice(1)},{day:'2026-02-29',days},
    {day:p.week.day,days:[...days.slice(0,6),{done:0,xp:10}]},
    {day:p.week.day,days:[...days.slice(0,6),{done:4,xp:100}]}]){
    assert.equal(resultsOf({...p,week}),undefined)
  }
})
