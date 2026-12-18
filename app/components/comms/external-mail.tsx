'use client';
import {localized} from '../i18n/uk.ts'
import {useCallback,useEffect,useRef,useState} from 'react';
import {Mail} from 'lucide-react';
import {api,jsonBody} from '../api';
import {localeFormat,useI18n} from '../i18n';
import type {SharedDraft} from '../../server/core-external-mail';
import type {GraphMessage} from '../../server/ms-shared-graph';
import './external-mail.css';

const path='/api/core/shared-mail';
const words={
  title:['Microsoft 365 shared mailbox','Общий ящик Microsoft 365','תיבה משותפת של Microsoft 365'],
  waiting:['Awaiting Microsoft 365 setup','Ожидает настройки Microsoft 365','ממתין להגדרת Microsoft 365'],
  delegated:['Delegate','Делегат','חשבון מורשה'],ready:['Ready to connect','Готово к подключению','מוכן לחיבור'],
  target:['Exchange Online shared address','Общий адрес Exchange Online','כתובת התיבה המשותפת ב־Exchange Online'],
  connect:['Connect with Microsoft','Подключить через Microsoft','חיבור באמצעות Microsoft'],setup:['Connection settings','Настройки подключения','הגדרות חיבור'],
  instructions:['Use the shared mailbox’s Entra sign-in address. Register a single-tenant Web app in Microsoft Entra. Give the delegate Full Access and Send As on the shared mailbox. Sign in with that delegate account.','Укажите адрес входа общего ящика в Entra. Зарегистрируйте Web-приложение одного тенанта в Microsoft Entra. Назначьте делегату Full Access и Send As для общего ящика. Войдите под учётной записью делегата.','יש להזין את כתובת הכניסה של התיבה המשותפת ב־Entra. יש לרשום יישום Web לדייר אחד ב־Microsoft Entra, להעניק לחשבון המורשה Full Access ו־Send As לתיבה המשותפת ולהתחבר באמצעותו.'],
  missing:['Remaining server settings','Требуется настроить на сервере','הגדרות שרת נדרשות'],perms:['Delegated Graph permissions','Делегированные разрешения Graph','הרשאות Graph מואצלות'],
  invalidReply:['Open the original message and check its reply address.','Откройте исходное письмо и проверьте адрес для ответа.','יש לפתוח את ההודעה המקורית ולבדוק את הכתובת לתשובה.'],
  redirect:['Web redirect URI','URI перенаправления Web','כתובת חזרה ליישום Web'],tenant:['Tenant ID','ID тенанта','מזהה הדייר'],client:['Application ID','ID приложения','מזהה היישום'],
  secret:['Application secret','Секрет приложения','סוד היישום'],key:['Token encryption key','Ключ шифрования токенов','מפתח הצפנת אסימונים'],origin:['Office HTTPS origin','HTTPS-адрес офиса','כתובת ה־HTTPS של המשרד'],
  leave:['Leave without saving the changes to this email?','Выйти без сохранения изменений в письме?','לצאת בלי לשמור את השינויים בהודעה?'],
  owner:['The owner can configure the mailbox.','Настроить ящик может овнер.','הבעלים יכול להגדיר את התיבה.'],
  adminDocs:['Microsoft setup guide','Инструкция Microsoft','מדריך Microsoft'],reconnect:['Reconnect delegate','Переподключить делегата','חיבור מחדש של החשבון המורשה'],
  disconnect:['Disconnect mailbox','Отключить ящик','ניתוק התיבה'],disconnectNote:['Disconnecting removes office access and closes this connection’s drafts.','Отключение закроет доступ офиса к ящику и черновикам этого подключения.','ניתוק יסגור את הגישה של המשרד לתיבה ולטיוטות של חיבור זה.'],
  confirmDisconnect:['Confirm disconnection','Подтвердить отключение','אישור ניתוק'],cancel:['Cancel','Отмена','ביטול'],inbox:['Inbox','Входящие','דואר נכנס'],sentitems:['Sent Items','Отправленные','דואר שנשלח'],
  drafts:['Office drafts & submissions','Черновики и отправка в офисе','טיוטות ושליחות במשרד'],new:['New email','Новое письмо','הודעה חדשה'],refresh:['Refresh','Обновить','רענון'],
  to:['To','Кому','אל'],subject:['Subject','Тема','נושא'],body:['Message','Текст письма','תוכן ההודעה'],save:['Save and review','Сохранить и проверить','שמירה ובדיקה'],
  send:['Confirm and send','Подтвердить и отправить','אישור ושליחה'],edit:['Edit','Редактировать','עריכה'],review:['Review email','Проверка письма','בדיקת ההודעה'],
  reply:['Reply','Ответить','תשובה'],close:['Close','Закрыть','סגירה'],check:['Check Sent Items','Сверить с отправленными','בדיקה בדואר שנשלח'],
  draft:['Draft','Черновик','טיוטה'],sending:['Submission in progress','Отправка выполняется','שליחה בתהליך'],
  accepted:['Accepted by Microsoft','Принято Microsoft','התקבל על ידי Microsoft'],confirmed:['Located in Sent Items','Найдено в отправленных','נמצא בדואר שנשלח'],
  uncertain:['Submission unconfirmed. Check Sent Items.','Отправка не подтверждена. Сверьте с отправленными.','השליחה טרם אומתה. יש לבדוק בדואר שנשלח.'],
  rejected:['Submission rejected. Review before retrying.','Не удалось отправить. Проверьте письмо перед повторной попыткой.','השליחה נדחתה. יש לבדוק לפני ניסיון נוסף.'],
  noMatch:['No matching copy in Sent Items yet.','Копия письма пока не найдена в отправленных.','טרם נמצא עותק תואם בדואר שנשלח.'],
  unknown:['Could not complete the request. Refresh and try again.','Не удалось выполнить запрос. Обновите данные и повторите.','הפעולה לא הושלמה. יש לרענן ולנסות שוב.'],
  changed:['The draft or connection changed. Refresh and review again.','Черновик или подключение изменились. Обновите данные и проверьте ещё раз.','הטיוטה או החיבור השתנו. יש לרענן ולבדוק שוב.'],
  permission:['Check the delegate’s Exchange permissions and consent in Entra.','Проверьте права делегата в Exchange и согласие в Entra.','יש לבדוק הרשאות ב־Exchange והסכמה ב־Entra.'],
  auth:['The owner must reconnect the Microsoft delegate.','Овнеру нужно переподключить делегата Microsoft.','על הבעלים לחבר מחדש את החשבון המורשה.'],
  distinct:['Sign in as a delegate with access to this shared address.','Войдите под учётной записью делегата с доступом к общему адресу.','יש להתחבר כחשבון מורשה עם גישה לכתובת המשותפת.'],
  oauth:['Microsoft authorization was not completed. Start a new connection.','Авторизация Microsoft не завершена. Начните подключение заново.','האישור מול Microsoft לא הושלם. יש להתחיל חיבור חדש.'],
  connected:['Mailbox connected','Ящик подключён','התיבה מחוברת'],loading:['Loading…','Загрузка…','בטעינה…'],empty:['This folder is empty.','В этой папке пусто.','התיקייה ריקה.'],
  noSubject:['(No subject)','(Без темы)','(ללא נושא)'],next:['Next page','Следующая страница','הדף הבא'],first:['First page','Первая страница','הדף הראשון'],
  truncated:['Showing the first part of this message.','Показана первая часть письма.','מוצג החלק הראשון של ההודעה.'],outlook:['Open in Outlook','Открыть в Outlook','פתיחה ב־Outlook'],
} as const;
type Word=keyof typeof words;
type Config={setup:{ready:boolean;missing:string[];redirectUri:string|null};canConfigure:boolean;connection:null|{mailbox:string;delegate:string;binding:string;connectedAt:string}};
type Folder='inbox'|'sentitems'|'drafts';
type List={items:(GraphMessage|SharedDraft)[];next:string|null};
type Editor={id:string;revision:number;to:string;subject:string;body:string;replyId?:string};
const emptyEditor=():Editor=>({id:crypto.randomUUID(),revision:0,to:'',subject:'',body:''});
const errorText=(code?:string):Word=>{
  if(code==='shared_mail_requires_delegate')return 'distinct';
  if(code==='shared_mail_permissions')return 'permission';
  if(code==='shared_mail_reply_recipient')return 'invalidReply';
  if(code==='shared_mail_setup_required')return 'waiting';
  if(code==='shared_mail_reconnect')return 'auth';
  if(code?.startsWith('shared_mail_oauth'))return 'oauth';
  if(code==='shared_mail_draft_changed'||code==='shared_mail_changed')return 'changed';
  return 'unknown';
};
const post=<T,>(data:unknown)=>api<T>(path,{method:'POST',...jsonBody(data)});
export function ExternalMailPanel(){
  const {locale}=useI18n();
  const t=(key:Word)=>localized(words[key],locale);
  const [config,setConfig]=useState<Config|null>(null),[address,setAddress]=useState(''),[disconnect,setDisconnect]=useState(false);
  const [folder,setFolder]=useState<Folder>('inbox'),[listed,setListed]=useState<{key:string;data:List}|null>(null),[cursor,setCursor]=useState<string|null>(null);
  const [msg,setMsg]=useState<GraphMessage|null>(null),[editor,setEditor]=useState<Editor|null>(null),[review,setReview]=useState<SharedDraft|null>(null);
  const [oauthResult]=useState(()=>typeof window==='undefined'?null:new URL(window.location.href).searchParams.get('mailResult'));
  const [notice,setNotice]=useState<Word|null>(()=>oauthResult==='connected'?'connected':oauthResult?errorText(oauthResult):null);
  const [failed,setFailed]=useState(!!oauthResult&&oauthResult!=='connected'),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
  const [dirty,setDirty]=useState(false),[verified,setVerified]=useState('');
  const leavePrompt=t('leave');
  const running=useRef(false),active=useRef(true),lastBinding=useRef<string|null>(null);
  const reload=useCallback(()=>setTick(v=>v+1),[]);
  const report=(e:unknown)=>{setFailed(true);setNotice(errorText((e as {code?:string})?.code));};
  useEffect(()=>{
    active.current=true;
    const url=new URL(window.location.href);
    if(url.searchParams.has('mailResult')){url.searchParams.delete('mailResult');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}
    return ()=>{active.current=false;};
  },[]);
  useEffect(()=>{
    const ac=new AbortController();
    const applyConfig=(next:Config|null)=>{
      const binding=next?.connection?.binding??null;
      if(lastBinding.current!==binding){
        lastBinding.current=binding;
        setEditor(null);setMsg(null);setReview(null);setCursor(null);setDirty(false);setVerified('');setListed(null);
      }
      setConfig(next);
    };
    api<Config>(path,{signal:ac.signal}).then(r=>{if(!ac.signal.aborted)applyConfig(r);}).catch(e=>{if(!ac.signal.aborted){applyConfig(null);report(e);}});
    return ()=>ac.abort();
  },[tick]);
  useEffect(()=>{
    if(!dirty)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const leaving=(event:MouseEvent)=>{
      const el=event.target instanceof Element?event.target.closest('a[href], .comms-folders button'):null;
      if(el&&!(el instanceof HTMLAnchorElement&&el.target==='_blank')&&!event.ctrlKey&&!event.metaKey&&!window.confirm(leavePrompt)){event.preventDefault();event.stopPropagation();}
    };
    window.addEventListener('beforeunload',unload);document.addEventListener('click',leaving,true);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',leaving,true);};
  },[dirty,leavePrompt]);
  const c=config?.connection,binding=c?.binding;
  const listKey=JSON.stringify([binding,folder,cursor,tick]);
  const list=listed?.key===listKey?listed.data:null;
  useEffect(()=>{
    if(!binding)return;
    const ac=new AbortController();
    const q=new URLSearchParams({binding,folder,...(cursor?{cursor}:{})});
    api<List>(path+'?'+q,{signal:ac.signal}).then(r=>{if(!ac.signal.aborted)setListed({key:listKey,data:r});}).catch(e=>{if(!ac.signal.aborted)report(e);});
    return ()=>ac.abort();
  },[binding,folder,cursor,listKey]);
  const reviewId=review?.id;
  const reviewKey=binding+'|'+reviewId+'|'+tick;
  useEffect(()=>{
    if(!reviewId||!binding)return;
    const ac=new AbortController();
    const q=new URLSearchParams({binding,draft:reviewId});
    api<{draft:SharedDraft}>(path+'?'+q,{signal:ac.signal}).then(r=>{
      if(!ac.signal.aborted){setReview(r.draft);setVerified(reviewKey);}
    }).catch(e=>{if(!ac.signal.aborted){setVerified('');report(e);}});
    return()=>ac.abort();
  },[binding,reviewId,reviewKey]);
  async function run(fn:()=>Promise<void>){
    if(running.current)return;running.current=true;setBusy(true);setNotice(null);setFailed(false);
    try{await fn();}catch(e){if(active.current){report(e);reload();}}
    finally{running.current=false;if(active.current)setBusy(false);}
  }
  const clear=()=>{setMsg(null);setEditor(null);setReview(null);setDirty(false);setVerified('');};
  const canLeave=()=>!dirty||window.confirm(leavePrompt);
  const choose=(f:Folder)=>{clear();setFolder(f);setCursor(null);};
  function connect(){
    if(!canLeave())return;
    void run(async()=>{const r=await post<{authorizeUrl:string}>({action:'connect',mailbox:c?.mailbox||address.trim()});const target=new URL(r.authorizeUrl);if(target.origin!=='https://login.microsoftonline.com')throw new Error('Invalid authorization URL');window.location.assign(target.href);});
  }
  function open(item:GraphMessage|SharedDraft){
    if(!c)return;clear();
    if('status' in item){setReview(item);return;}
    void run(async()=>{const result=await api<{message:GraphMessage}>(path+'?'+new URLSearchParams({binding:c.binding,message:item.id}));setMsg(result.message);});
  }
  function prepare(){
    if(!editor||!c||!editor.to.trim()||!editor.subject.trim()||!editor.body.trim())return;
    void run(async()=>{const r=await post<{draft:SharedDraft}>({action:'save_draft',binding:c.binding,...editor});choose('drafts');setReview(r.draft);reload();});
  }
  function submit(action:'send'|'check'){
    if(!review||!c||verified!==reviewKey)return;
    void run(async()=>{const r=await post<{draft:SharedDraft}>({action,id:review.id,binding:c.binding,...(action==='send'?{revision:review.revision,confirm:true}:{})});
      setReview(r.draft);if(action==='check'&&!r.draft.providerId)setNotice('noMatch');reload();});
  }
  return <section className="external-mail" aria-label={t('title')}><h2><Mail size={19}/>{t('title')}</h2><div className="external-mail-content">
    {notice&&<p role={failed?'alert':'status'}>{t(notice)}</p>}
    {!config&&<p>{!failed&&t('loading')} {failed&&<button type="button" onClick={reload}>{t('refresh')}</button>}</p>}
    {config&&!c&&<p><strong>{t(config.setup.ready?'ready':'waiting')}</strong>{!config.canConfigure&&' · '+t('owner')}</p>}
    {c&&<p><strong dir="ltr">{c.mailbox}</strong> · {t('delegated')} <bdi>{c.delegate}</bdi></p>}
    {config?.canConfigure&&<details open={!c||undefined}><summary>{t('setup')}</summary>
      <p>{t('instructions')}</p>
      <p>{t('perms')} · <bdi>User.Read, Mail.ReadWrite.Shared, Mail.Send.Shared, offline_access</bdi></p>
      {config.setup.redirectUri&&<p>{t('redirect')} <code dir="ltr">{config.setup.redirectUri}</code></p>}
      {!!config.setup.missing.length&&<p>{t('missing')} · {config.setup.missing.map(k=>t(k as Word)).join(', ')}</p>}
      <div className="external-mail-actions"><a target="_blank" rel="noreferrer" href="https://learn.microsoft.com/en-us/graph/outlook-share-messages-folders">{t('adminDocs')}</a></div>
      <form onSubmit={e=>{e.preventDefault();connect();}}>{!c&&<label>{t('target')}<input type="email" dir="ltr" required maxLength={254} value={address} onChange={e=>setAddress(e.target.value)}/></label>}
        <button type="submit" disabled={busy||!config.setup.ready}>{t(c?'reconnect':'connect')}</button></form>
      {c&&(!disconnect?<button type="button" disabled={busy} onClick={()=>setDisconnect(true)}>{t('disconnect')}</button>:<><p>{t('disconnectNote')}</p><div className="external-mail-actions">
        <button type="button" disabled={busy} onClick={()=>void run(async()=>{await post({action:'disconnect',binding:c.binding});clear();setDisconnect(false);setListed(null);setConfig({...config,connection:null});reload();})}>{t('confirmDisconnect')}</button>
        <button type="button" onClick={()=>setDisconnect(false)}>{t('cancel')}</button></div></>)}
    </details>}
    {c&&<>
      <div className="external-mail-actions">{(['inbox','sentitems','drafts'] as const).map(f=><button type="button" key={f} disabled={busy} aria-pressed={f===folder} onClick={()=>{if(canLeave())choose(f);}}>{t(f)}</button>)}
        <button type="button" disabled={busy} onClick={()=>{if(canLeave()){clear();setEditor(emptyEditor());}}}>{t('new')}</button>
        <button type="button" disabled={busy} onClick={()=>{setNotice(null);setFailed(false);reload();}}>{t('refresh')}</button></div>
      {editor?<form onSubmit={e=>{e.preventDefault();prepare();}}>
        <label>{t('to')}<input aria-label={t('to')} type="email" dir="ltr" disabled={busy} value={editor.to} required readOnly={!!editor.replyId} maxLength={254} onChange={e=>{setEditor({...editor,to:e.target.value});setDirty(true);}}/></label>
        <label>{t('subject')}<input aria-label={t('subject')} dir="auto" disabled={busy} value={editor.subject} required maxLength={240} onChange={e=>{setEditor({...editor,subject:e.target.value});setDirty(true);}}/></label>
        <label>{t('body')}<textarea aria-label={t('body')} rows={6} dir="auto" disabled={busy} value={editor.body} required maxLength={8000} onChange={e=>{setEditor({...editor,body:e.target.value});setDirty(true);}}/></label>
        <div className="external-mail-actions"><button type="submit" disabled={busy||!editor.subject.trim()||!editor.body.trim()||!editor.to.trim()}>{t('save')}</button><button type="button" disabled={busy} onClick={()=>{if(canLeave())clear();}}>{t('cancel')}</button></div>
      </form>:review?<article><h3>{t('review')}</h3><p>{t('to')} · <bdi>{review.to}</bdi></p><strong dir="auto">{review.subject}</strong><p className="external-mail-body" dir="auto">{review.body}</p>
        <p role="status">{t(review.providerId?'confirmed':review.status)}</p><div className="external-mail-actions">
          {review.status==='draft'&&<button type="button" disabled={busy||verified!==reviewKey} onClick={()=>submit('send')}>{t('send')}</button>}
          {(review.status==='draft'||review.status==='rejected')&&<button type="button" disabled={busy} onClick={()=>{setEditor({id:review.id,revision:review.revision,to:review.to,subject:review.subject,body:review.body,...(review.replyId?{replyId:review.replyId}:{})});setReview(null);}}>{t('edit')}</button>}
          {['sending','uncertain','accepted'].includes(review.status)&&!review.providerId&&<button type="button" disabled={busy||verified!==reviewKey} onClick={()=>submit('check')}>{t('check')}</button>}
          <button type="button" disabled={busy} onClick={clear}>{t('close')}</button>
        </div></article>:msg?<article><h3 dir="auto">{msg.subject||t('noSubject')}</h3><bdi>{msg.from}</bdi><p>{t('to')} · {msg.to.join(', ')}</p><p className="external-mail-body" dir="auto">{msg.body}</p>
          {msg.bodyTruncated&&<p>{t('truncated')}</p>}<div className="external-mail-actions">
            {folder==='inbox'&&(msg.replyTo?.[0]||msg.from)&&<button type="button" onClick={()=>{setEditor({...emptyEditor(),to:msg.replyTo?.[0]||msg.from,subject:(/^re:/i.test(msg.subject)?msg.subject:'Re: '+msg.subject).slice(0,240),replyId:msg.id});setMsg(null);}}>{t('reply')}</button>}
            {msg.webLink&&<a href={msg.webLink} target="_blank" rel="noreferrer">{t('outlook')}</a>}<button type="button" onClick={clear}>{t('close')}</button></div>
        </article>:<>
          {!list&&!failed&&<p>{t('loading')}</p>}{list&&!list.items.length&&<p>{t('empty')}</p>}
          <ul className="external-mail-history">{list?.items.map(item=><li key={item.id}><button type="button" disabled={busy} onClick={()=>open(item)}>
            <strong dir="auto">{item.subject||t('noSubject')}</strong><small>{'status' in item?item.to+' · '+t(item.providerId?'confirmed':item.status):(folder==='inbox'?item.from:item.to.join(', '))+' · '+(item.date?new Date(item.date).toLocaleDateString(localeFormat(locale)):'')}</small>
          </button></li>)}</ul>
          <div className="external-mail-actions">{cursor&&<button type="button" disabled={busy} onClick={()=>setCursor(null)}>{t('first')}</button>}{list?.next&&<button type="button" disabled={busy} onClick={()=>setCursor(list.next)}>{t('next')}</button>}</div>
        </>}
    </>}
  </div></section>;
}
