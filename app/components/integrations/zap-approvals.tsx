'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowUpRight,RefreshCw} from 'lucide-react';
import {useI18n} from '../i18n';
import {jsonBody} from '../api';
import type {Api} from '../leadgen/types';
import {zapEditor,type ZapReview} from '../../lib/buyer-zapier';

const url='/api/admin/leadgen/zapier-forms';
const labels={
  uk:{title:'Нові форми Facebook',hint:'Перевірте баєра, напрям і джерело перед запуском. Погоджені раніше форми Meta збережуть свій маршрут.',
    empty:'Нових форм для перевірки немає.',approve:'Дозволити приймання заявок',pause:'Призупинити',paused:'Призупинено',approved:'Погоджено',pending:'На перевірці',test:'Тест отримано',noTest:'Ще немає тесту',
    refresh:'Оновити форми',key:'Спочатку увімкніть ключ джерела.',error:'Перевірте статус погодження й ключ джерела. Оновіть дані та повторіть.',questions:'Запитання'},
  en:{title:'New Facebook forms',hint:'Confirm the buyer, desk and source before enabling live leads. Existing approved Meta forms keep their original route.',
    empty:'No new forms to review.',approve:'Approve live leads',pause:'Pause',paused:'Paused',approved:'Approved',pending:'Pending',test:'Test received',noTest:'No test yet',
    refresh:'Refresh forms',key:'Enable this source key first.',error:'Check the current approval and source key. Refresh before retrying.',questions:'Questions'},
  ru:{title:'Новые формы Facebook',hint:'Перед включением проверьте баера, деск и источник. Ранее согласованные формы Meta сохраняют свой маршрут.',
    empty:'Новых форм нет.',approve:'Разрешить приём лидов',pause:'На паузу',paused:'Пауза',approved:'Разрешено',pending:'На проверке',test:'Тест получен',noTest:'Тестов ещё нет',
    refresh:'Обновить формы',key:'Сначала включите ключ источника.',error:'Проверьте статус и ключ источника. Обновите список перед повтором.',questions:'Вопросы'},
  he:{title:'טפסים חדשים מפייסבוק',hint:'לפני הפעלת לידים בדקו את הקניין, המחלקה והמקור. הניתוב של טפסים שכבר אושרו לא ישתנה.',
    empty:'אין טפסים חדשים.',approve:'אישור קבלת לידים',pause:'השהיה',paused:'מושהה',approved:'מאושר',pending:'ממתין',test:'הבדיקה התקבלה',noTest:'עדיין אין בדיקה',
    refresh:'רענון הטפסים',key:'הפעילו את מפתח המקור תחילה.',error:'בדקו את סטטוס האישור ואת מפתח המקור ורעננו לפני ניסיון חוזר.',questions:'שאלות'},
};
export function ZapApprovals({apiClient}:{apiClient:Api}){
  const copy=labels[useI18n().locale];
  const [rows,update]=useState<ZapReview[]>();
  const [error,setError]=useState(false),[busy,setBusy]=useState(false);
  const control=useRef<AbortController|null>(null);
  const load=useCallback(async (row?:ZapReview)=>{
    const ctrl=new AbortController();
    control.current?.abort();control.current=ctrl;
    setError(false);setBusy(true);
    try{
      if(row)await apiClient(url,{method:'POST',...jsonBody({id:row.id,revision:row.revision,
        action:row.approval==='approved'?'pause':'approve'}),signal:ctrl.signal});
      const result=await apiClient<{items:ZapReview[]}>(url,{signal:ctrl.signal});
      if(!ctrl.signal.aborted)update(result.items);
    }catch{if(!ctrl.signal.aborted){setError(true);update(undefined)}}
    finally{if(!ctrl.signal.aborted)setBusy(false)}
  },[apiClient]);
  useEffect(()=>{
    let current=true;
    queueMicrotask(()=>{if(current)void load()});
    return ()=>{current=false;control.current?.abort()};
  },[load]);
  return <section className="ig-panel" aria-label="Zapier">
    <div className="lg-section-title"><h2>{copy.title}</h2>
      <button className="lr-secondary" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/>{copy.refresh}</button></div>
    <p className="lg-help">{copy.hint}</p>
    {error&&<p role="alert">{copy.error}</p>}
    {rows?.length===0&&<p role="status">{copy.empty}</p>}
    {rows?.map(r=>{
      const enable=r.approval!=='approved';
      const action=enable?copy.approve:copy.pause;
      return <article className="ig-panel" key={r.id}>
        <div className="lg-section-title"><h3><bdi>{r.title}</bdi></h3>
          <strong>{r.approval==='paused'?copy.paused:enable?copy.pending:copy.approved}</strong></div>
        <p><bdi>{r.member}</bdi> → <bdi>{r.project}</bdi> · <bdi>{r.source}</bdi></p>
        <p className="lg-help">Form ID <bdi>{r.formId}</bdi> · {copy.questions} {r.settings.questions.length}
          {r.settings.zip?' · ZIP':''} · {r.receivedAt?copy.test:copy.noTest}</p>
        {!r.active&&<p role="status">{copy.key}</p>}
        <div className="ig-actions"><a className="lr-secondary" href={zapEditor(r.zapId)} target="_blank" rel="noopener noreferrer">Zap {r.zapId}<ArrowUpRight size={14}/></a>
          <button className={enable?'lr-primary':'lr-secondary'} disabled={busy||enable&&!r.active}
            onClick={()=>{if(window.confirm(action+'?\n'+r.member+' → '+r.project+' · '+r.source+'\nForm ID '+r.formId))void load(r)}}>
            {action}</button></div>
      </article>;
    })}
  </section>;
}
