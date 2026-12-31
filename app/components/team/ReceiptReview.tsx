import {useState,useRef} from 'react'
import {FileSearch} from 'lucide-react'
import {reviewReceipt,type Review} from '../../lib/receipt-review'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'

export type Report={state:'matched'|'missing'|'ambiguous'|'unavailable';status?:string;checked?:number;from?:string;to?:string;archive?:Review}
export function ReceiptReview({company,partner,click,received,campaign,report}:{report?:Report;company:string;partner:string;click:string;received:number;campaign:string}){
  const {locale}=useI18n(),w=words(locale)
  const [local,set]=useState<Review>()
  const result=report?.archive??local
  const [failed,fail]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const selection=useRef(0)
  async function inspect(f:File){
    const id=++selection.current
    set(undefined);fail(false)
    try{
      if(f.size>65536)throw Error()
      const review=reviewReceipt(await f.text(),click,partner,campaign)
      if(id===selection.current)set(review)
    }catch{if(id===selection.current)fail(true)}
  }
  const reason=result?.reason
  const details=reason==='country'?w('Обмеження за країною','Ограничение по стране','Country restricted','הגבלת מדינה'):
    reason==='brand'?w('У кампанії немає бренду','В кампании нет бренда','No brand in campaign','אין מותג בקמפיין'):
    reason==='access'?w('Доступ відхилено','Доступ отклонён','Access denied','הגישה נדחתה'):null
  return <section className="bo-evidence" aria-live="polite">
    <header><bdi>AIO · {campaign||'—'}</bdi><span aria-hidden="true">→</span><bdi>{company}</bdi></header>
    <dl>
      <div><dt>{w('Приймання','Приём','Intake','קליטה')}</dt>
        <dd>{w('Прийнято','Принято','Received','נקלט')} · <bdi>{new Date(received).toLocaleTimeString(locale)}</bdi></dd></div>
      {(!report||result)&&<>
      <div><dt><bdi>{partner}</bdi> · {w('Квитанція','Квитанция','Receipt','אישור')}</dt>
        <dd>{result?<bdi dir="ltr">HTTP {result.http}{result.code?' · ret_code '+result.code:''}</bdi>:
          w('Квитанцію не додано','Квитанция не добавлена','No receipt attached','אין אישור מצורף')}</dd></div>
      <div><dt>{w('Реєстрація','Регистрация','Registration','רישום')}</dt>
        <dd data-outcome={result?.outcome}>{result?.outcome==='rejected'?w('Відхилено','Отклонено','Rejected','נדחה'):
          result?.outcome==='reported'?w('Є ID у файлі','Есть ID в файле','ID in file','קיים מזהה בקובץ'):
          w('Не підтверджено','Не подтверждено','Unconfirmed','לא אושר')}</dd></div>
      </>}
      {report&&!result&&<div><dt>{partner}</dt><dd>{w('Звіт за Click ID','Отчёт по Click ID','Click ID report','דוח לפי מזהה לחיצה')}</dd></div>}
    </dl>
    {details&&<p>{details}</p>}
    {report&&<div className="bo-report" data-state={report.state}>
      <strong>{report.state==='matched'?w('Збіг Click ID у звіті','Совпадение Click ID в отчёте','Click ID found in report','נמצא מזהה לחיצה בדוח'):
        report.state==='missing'?w('Збігів у звіті немає','В отчёте нет совпадений','No match in report','אין התאמה בדוח'):
        report.state==='ambiguous'?w('Дані суперечливі','Данные противоречивы','Conflicting records','נתונים סותרים'):
        w('Звіт недоступний','Отчёт недоступен','Report unavailable','הדוח לא זמין')}</strong>
      {report.state==='matched'&&<small>{w('Статус у Dr Tracker','Статус в Dr Tracker','Dr Tracker status','סטטוס ב־Dr Tracker')} · <bdi>{report.status||w('Не визначено','Не определён','Unknown','לא ידוע')}</bdi></small>}
      {report.checked&&<small>{w('Автозвірка','Автосверка','Auto-check','בדיקה אוטומטית')} · <bdi>{new Date(report.checked).toLocaleString(locale)}</bdi></small>}
      {report.from&&report.to&&<small>{w('Період звіту','Период отчёта','Report period','תקופת הדוח')} · <bdi dir="ltr">{report.from.slice(0,10)} – {report.to.slice(0,10)}</bdi></small>}
      {report.archive&&<small>{w('Відповідь API взято з архіву первинної спроби.','Ответ API взят из архива первой попытки.','The API receipt comes from the original attempt.','אישור ה־API מהניסיון המקורי.')}</small>}
    </div>}
    {!report&&/^Dr Tracker\s+\d+$/i.test(partner)&&<>
      <input hidden ref={file} type="file" accept=".txt,.json" onChange={e=>{
        const f=e.currentTarget.files?.[0];e.currentTarget.value=''
        if(f)void inspect(f)
      }}/>
      <button type="button" className="ym-btn" onClick={()=>file.current?.click()}><FileSearch size={16}/>
        {w('Звірити квитанцію','Сверить квитанцию','Check receipt','בדיקת אישור')}</button>
      <small>{w('TXT або JSON до 64 КБ. Файл залишається на пристрої.','TXT или JSON до 64 КБ. Файл остаётся на устройстве.','TXT or JSON up to 64 KB. The file stays on this device.','קובץ TXT או JSON עד 64 ק״ב. הקובץ נשאר במכשיר.')}</small>
      {failed&&<p role="alert">{w('Перевірте формат, розмір, кампанію та Click ID.','Проверьте формат, размер, кампанию и Click ID.','Check file format, size, campaign and Click ID.','בדקו פורמט, גודל, קמפיין ומזהה לחיצה.')}</p>}
      {result&&<small>{w('За даними файлу. Онлайн-підтвердження немає.','По данным файла. Онлайн-подтверждения нет.','From local file. Not verified online.','לפי הקובץ. לא אומת באינטרנט.')}</small>}
    </>}
  </section>
}
