// A file opened from disk has no account, network or history store. Reuse
// the web desk's vocabulary while ranking only headings in this manual.
import {fingerprint,queryOf,weight} from '../../../app/lib/discovery.ts'

const topics=[
  [/Від команди в треді до виконаного завдання/,'flow flow campaign створити процес робочі процеси список кроків чекліст процессы список шагов workflow checklist תהליך עבודה'],
  [/Процеси в кімнаті/,'3d процеси в кімнаті візуалізація робочого процесу комнаты room workflows'],
  [/Автопауза GPU/,'автоматична пауза зупинити таймаут простій запуск прокидається остановка простой autopause idle timeout השהיה אוטומטית'],
  [/Як встановити на BitLaunch|BitLaunch з окремим GPU/, 'BitLaunch Bit Launch автоматично новий сервер сайт встановлення встановити розгорнути оренда запустити свій сервер установка с сайта как развернуть one click install create private cloud from website התקנה מהאתר'],
  [/Де працює Qwen/, 'де працює Qwen Uncensored HauhauCS моделі 4B 9B 35B privacy конфіденційність память пам’ять RAM model requirements'],
  [/Як підключити Vast/, 'Vast AI Vastai Vast.ai GPU Qwen NVIDIA графічний процесор підключити скiльки коштує оплата ціна оренда стоимость hourly price how to connect שכירת שרת'],
  [/Якщо вкладка закрилася/, 'втратив вкладку посилання інсталяція відновити встановлення link restore installation капсула восстановить установку'],
  [/Що нового у bOS X/, 'що нового оновлення зміни реліз X обзор обновление что нового whats new changes release notes עדכון'],
  [/Увійти до команди/, 'запросити колегу працівника співробітника доступ учасника лише браузер приглашение сотрудника пригласить коллегу team member invitation invite employee join link web access створити інвайт запрошення ролі доступу кому дозволити доступ web team onboarding user account добавить пользователя дать права עובד חדש הזמנה הזמנת עובד לצוות קישור גישה'],
  [/Локальна модель для всіх/, 'офлайн налаштувати локальну модель агент ШІ без хмари ИИ локальную модель local AI model server offline ollama inference חיבור מודל מקומי'],
  [/З’єднати власного агента/, 'налаштувати підключити агента доступ конектор плагіни підʼєднати плагін мсп MCP Codex OpenClaw Hermes Qwen Code подключить настроить подключение how to connect configure setup pair agent חיבור סוכן'],
  [/Перший запуск без завантаження/, 'встановити розгорнути іншу в іншій компанії на іншому комп’ютері локально перенести офіс запустити з нуля сервер розгортання перший старт развернуть в другой компании запуск без сети new company server deployment first setup install from scratch без інтернету інтернет офлайн інсталяція установити установить без интернета офлайн install offline network air gap self hosted deployment without internet התקנה ללא אינטרנט'],
  [/Вебдоступ із локальної мережі/, 'веб доступ браузер команда офіс https сертифікат мережа домен сервер локальна мережа доступ из сети сертификат private network local team browser access https web lan'],
  [/Що вже зроблено/, 'мій мої виконані зробив скільки завершено завдань днів бали сьогодні учора тиждень прогрес мои результаты очки за неделю completed tasks today work progress week points xp היום שבוע'],
  [/Досвід і вигляд/, 'отримати мій рівні рівень відзнаки навички досвід нагороди міньйон здібності миньон прокачка уровень значки награды skills levels rewards badges achievements level up xp שלב רמה תג'],
  [/Незалежне відновлення/,'відновити офіс зробити бекап бекапи резервні копії резервну копію офісу відкат дані восстановить сделать бэкап резервную восстановление копии create backup restore recover database שחזור גיבוי'],
  [/Дашборд поруч/, 'графік звіт дашборд у 3D поруч із чатом график дашборды в треде dashboard in 3D thread chart beside דוחות לוח מחוונים'],
  [/Агенти в 3D/, 'покажи агентів у 3D керування агентами Hermes Qwen OpenClaw Codex dashboard assistants agent 3D room'],
  [/Rebuild on an offline/, 'код dev розробка локально ізольоване середовище продовжити розробку форк гіт без інтернету разработка код зависимости clone git offline dependencies development'],
  [/Пошук і прямі дії/, 'швидкий пошук клавіші контекст знайти перейти команди shortcuts keyboard search slash commands поиск команды клавиши חיפוש'],
  [/Праворуч у Codex/, 'панель справа праворуч в Кодекс тред вікно пространство справа окно Codex pane right view'],
  [/Огляд bOS|Завершена робота|Перевірка після публікації/, 'оновлення нове реліз поліпшили зміни обзор релиза что нового review changelog update release changes new features מה חדש'],
]
// Ignore leading question wrappers only. Product names, numbers and
// qualifiers after the question remain required, just as on the desk.
const findQuery=value=>queryOf(value.normalize('NFKC').trim().toLowerCase()
  .replace(/^(?:(?:підкажи|поясни|скажи|покажи|як|хочу|можна|мені|чи|де|дізнатись|дізнатися|про|будь ласка|подскажи|скажи|что|как|мне|узнать|можно|где|how|do|i|can|to|please|show|tell|me|about|איך|כיצד|איפה|אני|רוצה)[,?]?\s+)+/u,''))
const el=id=>document.getElementById(id)
const index=el('index'),q=el('q'),empty=el('empty'),language=el('lang')
const docs=[...document.querySelectorAll('article[data-key]')]
const map=new Map(docs.map(doc=>[doc.id,doc]))
const contents=[...index.children],rows=[]
// Bookmarks in downloaded 10.1 guides use ordinal anchors. Give new
// sections their own permanent names instead of renumbering older links.
const namedSections=new Map([
  ['workspace/Від команди в треді до виконаного завдання','flow'],
  ['orbit/Процеси в кімнаті','flow'],
  ['companion/Показати процес','flow'],
  ['agents/Work through a checklist','flow'],
  ['review/Робочі процеси у 10.2.0','changes-10-2'],
  ['review/Окреме встановлення у 10.4.0','changes-10-3'],
  ['agents/Installing optional applications and service connectors','packages'],
])
for(const doc of docs){
  const blocks=[]
  let original=0
  for(const node of doc.children){
    if(node.matches('h1,h2,h3,h4,h5'))blocks.push({node,text:[]})
    else if(blocks.length)blocks.at(-1).text.push(node.textContent)
  }
  for(const [i,{node,text}] of blocks.entries()){
    const title=node.textContent
    if(i)node.id=doc.id+(namedSections.get(doc.id+title)??++original)
    const hint=topics.find(([test])=>test.test(title))?.[1]??''
    const name=doc.dataset.title
    rows.push({id:i?node.id:doc.id,heading:fingerprint(title+' '+(i?'':name)),exact:fingerprint(title),
      tags:fingerprint(hint+' '+name),intent:fingerprint(hint),terms:fingerprint(title+' '+hint+' '+text.join(' '),18000),title,source:name,locale:doc.lang})
  }
}
let strings
const current=()=>map.get(location.hash.slice(1).split('/')[0]+'/')??docs[0]
const nav=()=>[...index.querySelectorAll('a')]
const setActive=()=>{
  const active=current()
  for(const a of nav()){
    if(a.hash===(q.value.trim()?location.hash:'#'+active.id))a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
}
function show(focus=false){
  const active=current()
  for(const d of docs)d.hidden=d!==active
  setActive()
  const at=el(location.hash.slice(1))
  const target=at&&active.contains(at)?at:active
  if(target===active)window.scrollTo(0,0)
  else target.scrollIntoView({block:'start'})
  if(focus){
    target.tabIndex=-1
    target.focus({preventScroll:true})
    if(innerWidth<815)target.scrollIntoView({block:'start'})
  }
  document.title=active.dataset.title+' · bOS'
}
function match(){
  const query=findQuery(q.value)
  empty.hidden=!q.value
  el('hotkey').hidden=!!q.value
  let hits=contents
  if(query.input){
    const typed=query.input.split(' ')
    hits=rows.map(row=>{
      const intent=weight(query,row.heading,row.tags)
      // Body text breaks ties. A multi-word or named query must still
      // match in a single section. Do not mix across unrelated chapters.
      const phrase=row.terms.text.includes(query.input)?15:0
      const direct=query.terms.length&&query.terms.every(t=>row.intent.concepts.has(t))
      // "Level" and "progress" share a concept. Literal variants
      // distinguish the reward cabinet from a personal chart.
      const literal=direct&&typed.every(t=>row.intent.words.includes(t))
      const score=row.exact.text===query.input?500:intent?90+intent+(literal?108:direct?45:0):query.terms.every(t=>row.terms.concepts.has(t))?20+phrase:0
      return {row,score}
    }).filter(hit=>hit.score).sort((a,b)=>b.score-a.score).map(({row})=>{
      const a=document.createElement('a'),b=document.createElement('bdi'),c=document.createElement('small')
      a.href='#'+row.id
      b.textContent=row.title
      b.lang=row.locale
      c.textContent=row.source
      c.dir='auto'
      a.className='hit'
      a.append(b,c)
      return a
    })
  }
  index.replaceChildren(...hits)
  index.scrollTop=0
  setActive()
  el('summary').textContent=hits.length?(query.input?strings[5]:strings[6])+' · '+hits.length:strings[3]
}
function locale(){
  strings=BOOK_WORDS[language.value]
  document.documentElement.lang=language.value
  document.documentElement.dir=language.value==='he'?'rtl':'ltr'
  document.querySelector('label[for=q]').textContent=strings[0]
  q.placeholder=strings[1]
  q.setAttribute('aria-label',strings[1])
  language.setAttribute('aria-label',strings[2])
  index.setAttribute('aria-label',strings[6])
  empty.setAttribute('aria-label',strings[4])
  el('back').textContent=strings[7]+' ↑'
  for(const badge of document.querySelectorAll('.by span'))badge.title=strings[8]
  match()
}
function start(){q.focus();q.select();el('manual').scrollIntoView()}
function clear(){q.value='';match();q.focus()}
const initial=navigator.language?.split('-')[0]
language.value=Object.hasOwn(BOOK_WORDS,initial)?initial:'uk'
el('hotkey').textContent=/Mac|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'
language.onchange=locale
q.oninput=match
empty.onclick=clear
el('back').onclick=e=>{e.preventDefault();start()}
addEventListener('keydown',e=>{
 if(e.isComposing||e.altKey||e.defaultPrevented)return
 if((e.ctrlKey||e.metaKey)&&(e.code==='KeyK'||e.key.toLowerCase()==='k')||e.key==='/'&&e.target!==q){
   e.preventDefault();start();return
 }
 const from=e.target===q
 if(!from&&!index.contains(e.target))return
 if(e.key==='Escape'){e.preventDefault();clear();return}
 if(e.key==='Enter'&&from){e.preventDefault();index.firstElementChild?.click();return}
 if(!['ArrowDown','ArrowUp'].includes(e.key))return
 e.preventDefault()
 const items=nav(),pos=items.indexOf(e.target),forward=e.key==='ArrowDown'
 const next=from&&!forward?items.at(-1):items[pos+(forward?1:-1)]
 if(next)next.focus()
 else q.focus()
})
index.addEventListener('click',e=>{
  if(e.target.closest('a')?.hash===location.hash){e.preventDefault();show(true)}
})
addEventListener('hashchange',()=>show(true))
document.querySelector('.finder').hidden=false
document.body.classList.add('ready')
locale()
show()
