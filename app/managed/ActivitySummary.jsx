import {Activity,ArrowUpRight,RefreshCw,X,Play,Square} from 'lucide-react'
import {useDesk,IconButton} from './shared'
import {ActivitySelector,subjectTitle} from '../components/team/space/HistoryPages'
import {periods} from '../components/team/space/work-log'

// An ephemeral view of the existing log. No chat row, prompt, second
// subscription, storage or membership list is created by this command.
export function ActivitySummary(){
 const {s,t,l,w,summary,journal:log,showActivity,hideActivity,canPreview,go}=useDesk()
 if(!summary)return null
 const {live,period,scene,playing,jump,resume}=log
 const head=s.me.role==='owner'?t('Дії команди','Team activity','Действия команды','פעילות הצוות'):
   t('Мої дії','My activity','Мои действия','הפעילות שלי')
 const report=scene?.totals
 const names={plan:w('tasks'),traffic:t('Трафік','Traffic','Трафик','תנועה'),sales:t('Продажі','Sales','Продажи','מכירות'),
   workspace:t('Простір','Workspace','Пространство','מרחב'),finance:w('costs'),dot:'Dot'}
 const tones={plan:'#ffc899',traffic:'#92e8ca',sales:'#a1b7ff',workspace:'#85d9ff',finance:'#e9a6ec',dot:'#bea8ff'}
 const parts=report?Object.entries(report.places).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]):[]
 const when=report?new Date(report.at).toLocaleTimeString(l,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}):''
 return <section className="thread-pulse" aria-label={head} data-summary={report?.scope||'checking'}>
   <div className="pulse-heading"><Activity size={18}/><strong>{canPreview?subjectTitle(log,l,head):<ActivitySelector log={log} locale={l} label={head}/>}</strong><small>bOS · {playing?t('Повтор','Replay','Повтор','שידור חוזר'):w('live')}</small>
     <IconButton data-summary-close label={w('close')} onClick={hideActivity}><X size={15}/></IconButton>
   </div>
   <div className="pulse-interval">{periods.map(n=><button type="button" key={n}
     aria-pressed={n===period} data-summary-period={n} onClick={()=>showActivity(n)}>
     {n===15?t('15 хв','15m','15 мин','15 דק׳'):(n/60)+t(' год','h',' ч',' שע׳')}</button>)}
     {when&&<time dir="ltr">{when}</time>}</div>
   {!report?<div className="pulse-none" role="status">{live.unavailable?<button type="button" onClick={live.retry}>
     <RefreshCw size={15}/>{w('retry')}</button>:t('Звіряю журнал…','Checking activity…','Сверяю журнал…','בדיקת פעילות…')}</div>:
     <>
       <div className="pulse-facts">
         <div><b data-summary-total={report.total}>{report.total}</b><span>{t('Події','Events','События','אירועים')}</span></div>
         {report.scope==='team'&&<div><b>{report.participants}</b><span>{w('members')}</span></div>}
         <div><b>{report.kinds.committed}</b><span>{t('Зміни','Updates','Изменения','עדכונים')}</span></div>
         <div><b>{report.kinds.agent}</b><span>Dot</span></div>
       </div>
       {report.total?<><div className="pulse-stripe" aria-hidden>{parts.map(([k,n])=>
         <i key={k} style={{flex:n,background:tones[k]}}/>)}</div>
         <div className="pulse-parts">{parts.map(([k,n])=><span key={k} data-summary-area={k}>
           <i style={{background:tones[k]}}/>{names[k]}<b>{n}</b></span>)}</div></>:
         <p>{t('За цей час дій ще не було.','No activity in this period.','За это время событий не было.','אין פעילות בטווח זה.')}</p>}
       <div className="pulse-foot">
        {canPreview&&scene.recent.length>0&&<button type="button" data-summary-play
          onClick={()=>playing?resume():jump(scene.recent.length-1,true)}>
          {playing?<Square/>:<Play/>}{playing?w('live'):t('Повтор у 3D','3D replay','Повтор в 3D','צפייה בתלת ממד')}</button>}
        <button type="button" onClick={()=>go('activity')}>{w('timeline')}<ArrowUpRight/></button>
       </div>
     </>}
 </section>
}
