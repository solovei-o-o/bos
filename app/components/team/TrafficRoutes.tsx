import {ReceiptReview,type Report} from './ReceiptReview'
import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ChevronLeft,ChevronRight,RefreshCw,Route,X} from 'lucide-react'
import {api,jsonBody} from '../api'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
type Partner={key:string;label:string;state:'held'|'not_sent'|'rejected';result?:string}
type Link={campaign:string;target:string;rev:string}
type Item={visit:string;target:string;campaign:string;received:number}
type Board={partners:Partner[];routes:Link[];rows:Item[];more:boolean;received:number}
type Contact={firstName:string;lastName:string;phone:string;email:string;country:string;language:string;subSourceId:string;comment?:string}
const send=<T,>(input:unknown)=>api<T>('/api/bos/routing',{method:'POST',...jsonBody(input)})
export function TrafficRoutes({company,id,admin}:{company:string;id:string;admin:boolean}){
  const {locale}=useI18n(),w=words(locale)
  const [visible,show]=useState(false)
  const manage=w('Маршрути заявок','Маршруты заявок','Lead routing','ניתוב פניות')
  return <div className="bo-hub"><bdi dir="ltr">AIO #{id} <ArrowRight size={14}/> {company}</bdi>
    <span>{w('Лише приймання. Передачу партнеру вимкнено.','Только приём. Передача партнёру отключена.','Inbox only. Partner delivery is off.','קליטה בלבד. העברה לשותפים כבויה.')}</span>
    {admin&&<button type="button" className="ym-btn" onClick={()=>show(true)}><Route size={16}/> {manage}</button>}
    {visible&&<Routes close={()=>show(false)} title={manage} company={company}/>}
  </div>
}
function Routes({close,title,company}:{close:()=>void;title:string;company:string}){
  const {locale}=useI18n(),w=words(locale)
  const dlg=useRef<HTMLDialogElement>(null)
  const [board,set]=useState<Board>(),[page,move]=useState(0),[tick,refresh]=useState(0)
  const [campaign,edit]=useState(''),[target,pick]=useState(''),[info,report]=useState(''),[busy,wait]=useState(false)
  const [contact,show]=useState<{lead:Contact;report?:Report}>(),[lead,select]=useState('')
  const retry=w('Оновити','Обновить','Refresh','רענון'),none=w('Без партнера','Без партнёра','Unassigned','ללא שותף')
  const failed=w('Не вдалося завантажити. Оновіть дані.','Не удалось загрузить. Обновите данные.','Could not load. Refresh the data.','טעינה נכשלה. נסו לרענן.')
  const lookup=(key:string)=>board?.partners.find(p=>p.key===key)?.label||none
  const inspect=(id:string)=>{edit(id);pick(board?.routes.find(x=>x.campaign===id)?.target||'');report('')}
  useEffect(()=>{const dialog=dlg.current!;dialog.showModal();return ()=>dialog.close()},[])
  useEffect(()=>{
    let stop=false
    wait(true);show(undefined);select('')
    send<Board>({action:'overview',page}).then(v=>{if(!stop)set(v)}).catch(()=>{if(!stop)report(failed)}).finally(()=>{if(!stop)wait(false)})
    return ()=>{stop=true}
  },[page,tick,failed])
  const assign=async()=>{
    if(!board||busy)return
    wait(true);report('')
    try{
      const rev=board.routes.find(x=>x.campaign===campaign)?.rev||''
      await send({action:'assign',campaign,rev,target})
      edit('');pick('')
      report(w('Збережено для нових заявок','Сохранено для новых заявок','Saved for new leads','נשמר עבור פניות חדשות'))
      refresh(v=>v+1)
    }catch{report(w('Перевірте ID та оновіть список перед зміною.','Проверьте ID и обновите список.','Check the ID and refresh before updating.','בדקו את המזהה ורעננו לפני השינוי.'))}
    finally{wait(false)}
  }
  const current=contact?.lead
  useEffect(()=>{
    if(!lead||!contact?.report)return
    let stop=false,running=false
    const refreshReport=async()=>{
      if(stop||running||document.hidden||busy)return
      running=true
      try{
        const r=await send<{lead:Contact;report?:Report}>({action:'lead',visit:lead,page})
        if(!stop)show(r)
      }catch{if(!stop){show(undefined);select('');report(failed)}}
      finally{running=false}
    }
    const timer=setInterval(refreshReport,300000)
    return ()=>{stop=true;clearInterval(timer)}
  },[lead,!!contact?.report,page,busy,failed])
  const reveal=async(visit:string)=>{
    show(undefined)
    if(lead===visit){select('');return}
    wait(true)
    try{const r=await send<{lead:Contact;report?:Report}>({action:'lead',visit,page});select(visit);show(r)}
    catch{report(failed)}finally{wait(false)}
  }
  return <dialog ref={dlg} onCancel={close} className="bo-hub-window" aria-label={title}>
    <div className="bo-hub-head"><strong>{title}</strong>
      <button type="button" className="ym-btn" disabled={busy} title={retry} aria-label={retry} onClick={()=>{report('');edit('');pick('');refresh(v=>v+1)}}><RefreshCw size={17}/></button>
      <button type="button" className="ym-btn" onClick={close} aria-label={w('Закрити','Закрыть','Close','סגירה')}><X size={18}/></button></div>
    <p>{w('AIO передає заявки в','AIO передает заявки в','AIO delivers leads to','הפניות מתקבלות דרך AIO ב־')} {company}.
      {' '}{w('Партнери вимкнені. Правило лише позначає нові заявки для перевірки.','Партнёры отключены. Правило только помечает новые заявки для проверки.','Partner delivery is off. Rules only label new leads for review.','ההעברה לשותפים כבויה. הכללים רק מסמנים פניות חדשות לבדיקה.')}</p>
    <p role="status">{info}</p>
    {board&&<>
      <strong>{w('Стан інтеграцій','Состояние интеграций','Integration status','מצב חיבורים')}</strong>
      {board.partners.map(p=><div key={p.key} className="bo-hub-line"><bdi>{p.label}</bdi>
        <span>{p.state==='held'?w('Очікує дозволу IP','Ждёт разрешения IP','IP approval pending','ממתין לאישור IP'):
          p.state==='rejected'?w('Помилка API','Ошибка API','API error','שגיאת API')+' · '+p.result:
          w('Не надсилали','Не отправляли','No delivery yet','טרם נשלח')}</span></div>)}
      <form className="bo-hub-form" onSubmit={e=>{e.preventDefault();void assign()}}>
        <label>{w('ID кампанії AIO','ID кампании AIO','AIO campaign ID','מזהה קמפיין AIO')}
          <input required dir="ltr" autoComplete="off" maxLength={36} value={campaign} onChange={e=>inspect(e.target.value.trim().toLowerCase())}/></label>
        <label>{w('Партнер','Партнёр','Partner','שותף')}
          <select value={target} onChange={e=>pick(e.target.value)}><option value="">{none}</option>
            <strong>{w('Стан інтеграцій','Состояние интеграций','Integration status','מצב חיבורים')}</strong>
      {board.partners.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <button className="ym-btn" type="submit" disabled={busy||!campaign||target===(board.routes.find(r=>r.campaign===campaign)?.target||'')}>{w('Зберегти','Сохранить','Save','שמירה')}</button>
      </form>
      {board.routes.filter(r=>r.target).map(r=><button type="button" key={r.campaign} className="bo-hub-line" onClick={()=>inspect(r.campaign)}>
        <bdi>{r.campaign}</bdi><span>{lookup(r.target)}</span></button>)}
      <div className="bo-hub-head"><strong>{w('Вхідні заявки','Входящие заявки','Received leads','פניות שהתקבלו')} · {board.received}</strong>
        <button className="ym-btn" aria-label={w('Назад','Назад','Previous','הקודם')} type="button" disabled={busy||!page} onClick={()=>move(page-1)}><ChevronLeft size={17}/></button>
        <button className="ym-btn" aria-label={w('Далі','Далее','Next','הבא')} type="button" disabled={busy||!board.more} onClick={()=>move(page+1)}><ChevronRight size={17}/></button></div>
      {board.rows.map(r=><div key={r.visit}>
        <button type="button" className="bo-hub-line" disabled={busy} aria-expanded={r.visit===lead} onClick={()=>void reveal(r.visit)}>
          <span>{new Date(r.received).toLocaleString(locale)} · <bdi>{r.campaign||'—'}</bdi></span><bdi>{lookup(r.target)}</bdi></button>
        {lead===r.visit&&current&&<>
          <ReceiptReview report={contact?.report} company={company} campaign={r.campaign} partner={lookup(r.target)} received={r.received} click={current.subSourceId}/>
          <p><bdi>{current.firstName} {current.lastName} · {current.country} · {current.phone} · {current.email} · {current.subSourceId}</bdi></p>
          {current.comment&&<p><strong>{w('Коментар','Комментарий','Comment','הערה')}</strong>
            <bdi dir="auto" style={{display:'block',whiteSpace:'pre-wrap'}}>{current.comment}</bdi></p>}
        </>}
      </div>)}
    </>}
  </dialog>
}
