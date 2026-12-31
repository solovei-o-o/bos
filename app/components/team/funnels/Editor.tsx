import {useState} from 'react'
import {Check,ChevronDown,Minus,Plus,Sparkles,Undo2} from 'lucide-react'
import {languages} from '../../../lib/journey'
import {useThreadDraft} from '../messenger-state'
import {colours,compose,label,layouts,sample,type Copy,type Terms} from './model'

export default function Editor({w,form:f,dirty,edit}:{w:Terms;form:Copy;dirty:boolean;edit:(next:Copy)=>void}){
  const brief=useThreadDraft('studio-brief')
  const [changed,save]=useState<Copy>()
  const [recent,mark]=useState(false)
  const set=(part:Partial<Copy>)=>{edit({...f,...part});mark(false)}
  const apply=()=>{
    const next=compose(brief.text,f,dirty)
    if(JSON.stringify(next)===JSON.stringify(f)){mark(true);return}
    save(f);edit(next);mark(false)
  }
  const example=w('Кроки, заголовок «Заплануймо демонстрацію», питання «Який у вас план?»',
    'Шаги, заголовок «Назначим демо», вопрос «Что хотите обсудить?»',
    'Steps, headline “Plan a demo”, question “What would you like to discuss?”',
    'שלבים, כותרת «תיאום הדגמה», שאלה «על מה תרצו לדבר?»')
  return <>
    <section className="bfn-brief">
      <label><span><Sparkles size={15}/>{w('Бриф для асистента','Бриф для ассистента','Brief for the assistant','הנחיות לעוזר')}</span>
        <textarea data-studio-brief rows={3} maxLength={900} value={brief.text} dir="auto" autoComplete="off" placeholder={example}
          onChange={e=>{brief.set(e.target.value);mark(false)}}/></label>
      <div className="bfn-line">
        <button className="ym-btn ym-primary" type="button" data-bf="compose" disabled={!brief.text.trim()} onClick={apply}>
          <Sparkles size={15}/>{w('Розробити','Разработать','Generate draft','יצירת טיוטה')}</button>
        {changed&&<button type="button" className="ym-link" onClick={()=>{edit(changed);save(undefined);mark(false)}}>
          <Undo2 size={14}/>{w('Назад','Назад','Undo','ביטול')}</button>}
        {!brief.text&&<button type="button" className="ym-link" onClick={()=>brief.set(example)}>{w('Приклад','Пример','Example','דוגמה')}</button>}
        {!!brief.text&&<button type="button" className="ym-link" onClick={()=>{brief.sent();mark(false)}}>{w('Очистити','Очистить','Clear','ניקוי')}</button>}
      </div>
      <small aria-live="polite">{recent?w('Змін не знайшов. Спробуй приклад або поля нижче.','Не нашёл изменений. Попробуй пример или поля ниже.',
        'No changes detected. Try the example or use the fields below.','לא נמצאו שינויים. נסו דוגמה או ערכו את השדות.'):
        w('Локальні правила. Бриф залишається приватним.','Локальные правила. Бриф остаётся личным.',
          'Local rules. Your brief stays private.','כללים מקומיים. ההנחיות נשארות פרטיות.')}</small>
      <details><summary><ChevronDown size={13}/> {w('Що можна змінити','Что можно изменить','What you can change','מה ניתן לשנות')}</summary>
        <p>{w('Напиши формат, мову, колір. Точний текст вкажи в лапках після слів заголовок, опис, кнопка, запитання або варіанти. Наприклад, варіанти «Зараз | Пізніше».',
          'Напиши формат, язык, цвет. Возьми в кавычки текст после слов заголовок, описание, кнопка, вопрос или варианты. Например, варианты «Сейчас | Позже».',
          'Set the layout, language and colour. Use quotes after headline, copy, button, question or options. Try options “Now | Later”.',
          'אפשר לציין שפה, צבע ומבנה. כתבו במרכאות אחרי כותרת, תיאור, כפתור, שאלה או תשובות. למשל תשובות «עכשיו | אחר כך».')}</p>
      </details>
    </section>
    <div className="bfn-line bfn-switch">{layouts.map(k=><button key={k} type="button" aria-pressed={f.layout===k}
      data-bf={'layout-'+k} onClick={()=>{
        if(k===f.layout)return
        const preset=sample(f.lang,k)
        save(f)
        if(!dirty)edit(preset)
        else set({layout:k,prompt:preset.prompt,answers:preset.answers})
      }}>{label(w,k)}</button>)}</div>
    <div className="bfn-line bfn-split">
      <select aria-label={w('Мова форми','Язык формы','Form language','שפת הטופס')} data-bf="language" value={f.lang}
        onChange={e=>{const lang=languages.find(x=>x===e.target.value)
          if(lang){if(dirty)save(f);edit(sample(lang,f.layout));mark(false)}}}>
        {languages.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select>
      <div className="bfn-line bfn-colors">{Object.entries(colours).map(([tone,color])=>
        <button key={tone} aria-label={tone} type="button" aria-pressed={tone===f.tone} style={{color}} onClick={()=>set({tone})}>
          <i style={{background:color}}>{tone===f.tone&&<Check size={14}/>}</i></button>)}</div>
    </div>
    <label>{w('Заголовок','Заголовок','Headline','כותרת')}<input data-bf="title" value={f.title} required dir="auto"
      maxLength={92} onChange={e=>set({title:e.target.value})}/></label>
    <label>{w('Опис','Описание','Intro','תיאור')}<textarea rows={3} maxLength={440} required dir="auto"
      value={f.intro} data-bf="intro" onChange={e=>set({intro:e.target.value})}/></label>
    <label>{w('Запитання','Вопрос','Question','שאלה')}<input value={f.prompt} dir="auto" data-bf="prompt"
      required maxLength={92} onChange={e=>set({prompt:e.target.value})}/></label>
    {f.layout!=='note'&&<div className="bfn-answers">{f.answers.map((v,i)=><div key={i}>
      <label><span>{i+1}</span><input required maxLength={56} data-bf={'answer-'+i} value={v} dir="auto"
        onChange={e=>set({answers:f.answers.map((x,j)=>i===j?e.target.value:x)})}/></label>
      {f.answers.length>2&&<button aria-label={w('Прибрати','Удалить','Remove','הסרה')+' '+(i+1)} type="button" className="ym-link"
        onClick={()=>set({answers:f.answers.filter((_,j)=>i!==j)})}><Minus size={15}/></button>}</div>)}
      {f.answers.length<4&&<button type="button" className="ym-link" onClick={()=>set({answers:[...f.answers,'']})}>
        <Plus size={14}/>{w('Ще варіант','Ещё вариант','Add option','הוספת אפשרות')}</button>}
    </div>}
    <label>{w('Кнопка перевірки','Кнопка проверки','Review button','כפתור בדיקה')}<input value={f.cta} dir="auto"
      required data-bf="cta" maxLength={48} onChange={e=>set({cta:e.target.value})}/></label>
  </>
}
