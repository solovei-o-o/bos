import {useState} from 'react'
import {ArrowUpRight,Check,Copy,LockKeyhole,Pause,Play,Send,Trash2,Undo2} from 'lucide-react'
import {Modal,openLink} from '../tools'
import type {Page,Terms} from './model'

export type Intent='submit'|'publish'|'return'|'withdraw'|'pause'|'resume'|'delete'
type Active={action:Intent;revision:number;version:number}
type Props={w:Terms;page:Page;review:boolean;busy:boolean;disabled:boolean;canPublish:boolean;
  update:(a:Intent,extra:Record<string,unknown>)=>Promise<boolean>;error:string}
export function Actions({w,page:p,review,busy,disabled,canPublish,update,error}:Props){
  const [active,toggle]=useState<Active>(),[note,setNote]=useState('')
  const submit=w('На погодження','На согласование','Send for review','שליחה לבדיקה')
  const publish=w('Опублікувати','Опубликовать','Publish','פרסום')
  const pause=w('Призупинити','Приостановить','Pause','השהיה')
  const resume=w('Відновити','Возобновить','Resume','חידוש')
  const back=w('На доопрацювання','На доработку','Request changes','בקשת שינויים')
  const withdraw=w('Відкликати','Отозвать','Withdraw','משיכה')
  const del=w('Видалити чернетку','Удалить черновик','Delete draft','מחיקת טיוטה')
  const titles={submit,return:back,publish,pause,resume,withdraw,delete:del}
  const action=active?.action,changed=active&&active.revision!==p.revision
  const show=(action:Intent)=>{toggle({action,revision:p.revision,version:p.version});setNote('')}
  const commit=async()=>{
    if(changed||!active||!action)return
    const extra=action==='publish'?{confirm:true,version:active.version}:action==='return'?{note:note.trim()}:
      ['resume','pause','delete'].includes(action)?{confirm:true}:{}
    if(await update(action,extra))toggle(undefined)
  }
  return <div className="bfn-line" data-studio-review>
    {review?<>{p.pending&&<>
      <button type="button" className="ym-btn ym-primary" disabled={busy||!canPublish} data-bf="publish" onClick={()=>show('publish')}><Check size={16}/>{publish}</button>
      <button type="button" className="ym-btn" disabled={busy} data-bf="return" onClick={()=>show('return')}><Undo2 size={15}/>{back}</button>
    </>}
      {p.url&&<button type="button" disabled={busy||p.paused&&!canPublish} className="ym-btn" data-bf={p.paused?'resume':'pause'}
        onClick={()=>show(p.paused?'resume':'pause')}>{p.paused?<Play size={15}/>:<Pause size={15}/>}{p.paused?resume:pause}</button>}
    </>:p.pending?<button type="button" className="ym-btn" disabled={busy} data-bf="withdraw" onClick={()=>show('withdraw')}>{withdraw}</button>:
      <>{p.live!==p.version&&<button type="button" disabled={busy||disabled} className="ym-btn ym-primary" data-bf="submit" onClick={()=>show('submit')}>
        <Send size={15}/>{submit}</button>}
        {!p.live&&<button type="button" disabled={busy||disabled} className="ym-link" title={del} aria-label={del} data-bf="delete" onClick={()=>show('delete')}><Trash2 size={16}/></button>}
      </>}
    {action&&<Modal title={titles[action]} busy={busy} onClose={()=>toggle(undefined)}>
      <div className="bfn-confirm ym-stack">
        <bdi>{p.name} · v{action==='resume'||action==='pause'?p.live:active.version}</bdi>
        {changed?<p role="alert">{w('Версія змінилась. Переглянь її ще раз.','Версия изменилась. Проверь ещё раз.','The version changed. Review it again.','הגרסה השתנתה. יש לבדוק שוב.')}</p>:<>
          {action==='submit'?<p>{w('Власник побачить назву, джерело та цей варіант сторінки з твоїм ім’ям. Бриф і решта чернеток залишаються приватними.',
            'Владелец увидит название, источник и этот вариант страницы с твоим именем. Бриф и черновики останутся личными.',
            'The owner will receive your name, campaign, source and this page version. Your brief and drafts stay private.',
            'הבעלים יראה את שמך, מקור התנועה והגרסה הזאת. הטיוטות וההנחיות יישארו פרטיות.')}</p>:
            action==='return'?<label>{w('Що змінити?','Что изменить?','What needs to change?','מה צריך לשנות?')}
              <input data-bf="note" value={note} maxLength={240} onChange={e=>setNote(e.target.value)} required/></label>:
            action==='delete'?<p>{w('Усі версії цієї чернетки буде видалено.','Все версии черновика будут удалены.','All versions of this draft will be deleted.','כל הגרסאות של הטיוטה יימחקו.')}</p>:
            action==='withdraw'?<p>{w('Ця пропозиція зникне з черги власника.','Предложение исчезнет из очереди владельца.','This proposal will leave the review queue.','ההצעה תוסר מתור הבדיקה.')}</p>:
            action==='pause'?<p>{w('Форма перестане приймати звернення. Рекламу на майданчику зупини окремо.',
              'Форма перестанет принимать заявки. Рекламу останови отдельно.','This page will stop taking inquiries. Pause any ads separately.','הטופס יפסיק לקבל פניות. יש להשהות פרסום בנפרד.')}</p>:
            <><p>{w('У цьому офісі сторінка стане доступна всім за посиланням. Звернення підуть у CRM. Перевір текст і джерело. Реклама не запускається.',
              'Страница станет доступна по ссылке в этом офисе. Заявки пойдут в CRM. Проверь текст и источник. Реклама не запускается.',
              'Anyone with this office link can use the page. Inquiries enter CRM. Verify the copy and source. No ads will run.',
              'העמוד יהיה זמין לכל מי שיכול לפתוח את קישור המשרד. הפניות יגיעו למערכת. יש לבדוק את התוכן והמקור. אין הפעלת פרסום.')}</p>
              <code dir="ltr">{location.origin}/visit</code>
              {p.paused&&action==='publish'&&<b>{w('Посилання залишиться на паузі.','Ссылка останется на паузе.','The link will remain paused.','הקישור יישאר בהשהיה.')}</b>}</>}
          {['submit','publish'].includes(action)&&<details open><summary><strong dir="auto">{p.form.title}</strong></summary>
            <p dir="auto">{p.form.intro}</p><p dir="auto">{p.form.prompt}</p><ul>{p.form.answers.map(x=><li key={x}>{x}</li>)}</ul>
            <p dir="auto">{p.form.cta}</p></details>}
          {error&&<small role="alert">{error}</small>}
          <button type="button" data-bf="confirm" className="ym-btn ym-primary" onClick={()=>void commit()}
            disabled={busy||action==='return'&&note.trim().length<2}>{titles[action]}</button>
        </>}
      </div>
    </Modal>}
  </div>
}
export function Results({w,page:p}:{w:Terms;page:Page}){
  const [copied,set]=useState(false)
  const url=p.url
  if(!url)return null
  const campaign=new URL(url).searchParams.get('cid')
  const path='/buyer?view=traffic&'+(p.channel?'channel='+p.channel:p.buyerId?'buyerId='+encodeURIComponent(p.buyerId):'personal=1')+'&campaignId='+campaign
  return <section className="bfn-live">
    <div className="bfn-line bfn-split"><b>v{p.live} · {p.paused?w('На паузі','На паузе','Paused','מושהה'):w('Опубліковано','Опубликовано','Published','פורסם')}</b>
      <button type="button" className="ym-link" onClick={()=>openLink(path)}>Tracker <ArrowUpRight size={14}/></button></div>
    <div className="bfn-link"><input readOnly value={url} aria-label="URL" data-bf="url" dir="ltr" onFocus={e=>e.target.select()}/>
      <button className="ym-btn" type="button" disabled={p.paused} title={w('Скопіювати','Скопировать','Copy','העתקה')}
        aria-label={w('Скопіювати','Скопировать','Copy','העתקה')} onClick={async e=>{
          const el=e.currentTarget.previousElementSibling as HTMLInputElement
          try{await navigator.clipboard.writeText(url);set(true)}catch{el.focus();el.select()}
        }}>{copied?<Check size={16}/>:<Copy size={16}/>}</button></div>
    <small className="bfn-line"><LockKeyhole size={12}/> {location.hostname==='127.0.0.1'||location.hostname==='localhost'?
      w('Локальний офіс. Посилання працює лише тут.','Локальный офис. Ссылка работает только здесь.','Local office. This link only works here.','משרד מקומי. הקישור פועל רק כאן.'):
      w('Доступ за посиланням','Доступ по ссылке','Anyone with the link','גישה בקישור')}</small>
    <div className="bfn-stats" data-bf="results"><span>v</span><span>{w('Відкриття','Открытия','Opens','פתיחות')}</span>
      <span>{w('Заявки','Заявки','Inquiries','פניות')}</span><span>CR</span>
      {p.results.map(row=><div key={row.version}><b>{row.version}</b><b>{row.visits}</b><b>{row.leads}</b>
        <b>{row.visits?(100*row.leads/row.visits).toFixed(1)+'%':'—'}</b></div>)}</div>
  </section>
}
