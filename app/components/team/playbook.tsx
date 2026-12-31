import {useState} from 'react'
import {BookOpen,CalendarCheck,Check,ChevronRight,Copy,Gem,Search,Sparkles} from 'lucide-react'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {playbook,rulebookVersion} from '../../lib/operating-model.mjs'
import {serverSeat,showSidecar} from '../../lib/server-seat'
import './playbook.css'

export default function Playbook(){
  const {locale}=useI18n(),tr=words(locale)
  const rows=playbook(locale),[query,filter]=useState(''),[id,pick]=useState('sprint')
  const [copied,result]=useState<string>()
  const matches=rows.filter(r=>[r.title,r.summary,r.body,r.template].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const row=matches.find(r=>r.id===id)??matches[0]
  const draft=row&&[tr('Допоможи підготувати чернетку. Запитай про відсутні факти.','Помоги подготовить черновик. Спроси о недостающих фактах.','Prepare a draft. Ask about missing facts.','הכינו טיוטה ושאלו על מידע חסר.'),row.title,row.body,row.template].join('\n\n')
  async function copy(){
    try{await navigator.clipboard.writeText(row.title+'\n\n'+row.template.split(' · ').join('\n'));result(row.id)}
    catch{result('manual')}
  }
  return <section className="ym-card bp-book" aria-labelledby="bp-book-title">
    <header>
      <div><small>bOS · {rulebookVersion} Infinity</small><h2 id="bp-book-title">{tr('Як ми працюємо','Как мы работаем','How we work','איך אנחנו עובדים')}</h2></div>
      <label><Search size={16}/><input aria-label={tr('Пошук у стандартах','Поиск в стандартах','Search standards','חיפוש בנהלים')} type="search" value={query} onChange={e=>{filter(e.target.value);result(undefined)}} placeholder={tr('Знайти процес','Найти процесс','Find a process','חיפוש תהליך')}/></label>
    </header>
    {!row?<p role="status">{tr('Збігів немає','Совпадений нет','No matches','לא נמצאו התאמות')}</p>:
    <div className="bp-columns">
      <nav aria-labelledby="bp-book-title">{(['process','principle'] as const).map(kind=>{
        const filtered=matches.filter(r=>r.kind===kind)
        return filtered.length?<div key={kind}>
          <small>{kind==='process'?tr('Процеси','Процессы','Processes','תהליכים'):tr('Принципи','Принципы','Principles','עקרונות')}</small>
          {filtered.map(r=><button type="button" key={r.id} aria-pressed={r.id===row.id} onClick={()=>{pick(r.id);result(undefined)}}>{r.title}<ChevronRight size={14}/></button>)}
        </div>:null
      })}</nav>
      <article aria-live="polite">
        {row.id==='sprint'?<CalendarCheck/>:row.kind==='principle'?<Gem/>:<BookOpen/>}
        <h3>{row.title}</h3>
        <strong>{row.summary}</strong>
        <p>{row.body}</p>
        <aside><small>{tr('Шаблон','Шаблон','Template','תבנית')}</small>
          {copied==='manual'?<textarea readOnly onFocus={e=>e.target.select()} value={row.template.split(' · ').join('\n')}/>:<p>{row.template}</p>}
        </aside>
        <footer>
          {serverSeat&&<button type="button" className="ym-btn ym-primary" onClick={()=>showSidecar('dot',draft)}><Sparkles size={16}/>{tr('Чернетка з Dot','Черновик с Dot','Draft with Dot','טיוטה עם Dot')}</button>}
          <button type="button" className="ym-btn" onClick={copy}>{copied===row.id?<><Check size={16}/>{tr('Скопійовано','Скопировано','Copied','הועתק')}</>:<><Copy size={16}/>{tr('Копіювати шаблон','Копировать шаблон','Copy template','העתקת תבנית')}</>}</button>
        </footer>
      </article>
    </div>}
  </section>
}
