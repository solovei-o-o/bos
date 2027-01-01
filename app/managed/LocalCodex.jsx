import {useEffect,useId,useRef,useState} from 'react'
import {Terminal,ChevronDown,Copy,Check,RefreshCw,Unlink,ArrowRight} from 'lucide-react'
import {useDesk} from './shared'
import {api} from './client.mjs'

// A workstation is optional. Its grant never replaces the ChatGPT account.
export function LocalCodex({server}){
  const command='codex mcp login '+server+' --oauth-client-registration dcr --scopes focus:read'
  const {t,visible}=useDesk(),id=useId()
  const [opened,toggle]=useState(false),[reader,view]=useState(null)
  const [busy,progress]=useState(false),[bad,failed]=useState(false),[copied,mark]=useState(false)
  const working=useRef(false),control=useRef(null)
  const pending=!!reader?.pending,active=!!reader?.connected
  const showing=opened&&visible
  async function check(op='codex-status'){
    if(working.current)return
    const c=new AbortController()
    control.current=c
    working.current=true;failed(false)
    if(op!=='codex-status')progress(true)
    try{
      const data=await api('bos/dot-live',{op},c.signal)
      if(typeof data.connected!=='boolean'||data.pending!=null&&(!Number.isSafeInteger(data.pending)||data.connected))throw Error()
      if(!c.signal.aborted)view(data)
    }catch{if(!c.signal.aborted){failed(true);view(null)}}finally{
      if(control.current===c){working.current=false;control.current=null;progress(false)}
    }
  }
  useEffect(()=>{
    if(!showing)return
    const refresh=()=>void check()
    refresh()
    window.addEventListener('focus',refresh)
    return ()=>{
      window.removeEventListener('focus',refresh)
      control.current?.abort()
      control.current=null;working.current=false;progress(false);mark(false)
    }
  },[showing])
  useEffect(()=>{
    if(!showing||!pending)return
    const timer=setInterval(()=>void check(),5000)
    return ()=>clearInterval(timer)
  },[showing,pending])
  useEffect(()=>{
    if(!copied)return
    const timer=setTimeout(()=>mark(false),2400)
    return ()=>clearTimeout(timer)
  },[copied])
  const cmd=useRef(null)
  async function copy(){
    try{await navigator.clipboard.writeText(command);mark(true)}
    catch{
      const selected=getSelection()
      if(cmd.current&&selected){const range=document.createRange();range.selectNodeContents(cmd.current);selected.removeAllRanges();selected.addRange(range)}
    }
  }
  const clock=pending?new Date(reader.pending).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'}):''
  const state=active?t('Підключено','Connected','Подключено','מחובר'):pending?t('Очікую на вхід','Awaiting sign-in','Ожидаю вход','ממתין לכניסה'):
    t('За бажанням','Optional','По желанию','אופציונלי')
  return <section className="setup-plan setup-codex">
    <button type="button" className="setup-disclose" aria-expanded={opened} aria-controls={id} onClick={()=>toggle(!opened)}>
      <Terminal size={16}/>{t('Codex на комп’ютері','Codex on desktop','Codex на компьютере','Codex במחשב')}<b>{state}</b><ChevronDown size={16}/>
    </button>
    <div id={id} hidden={!opened} data-pair={bad?'error':active?'connected':pending?'pending':reader?'ready':'loading'}>
      <p>{t('Після встановлення пакета Codex можна підключити один комп’ютер власника. Тільки підсумки та час дій команди. Доступ до ChatGPT залишається окремим.',
        'Once the Codex package is installed, you can link one owner device. Counts and activity times only. Your ChatGPT connection stays separate.',
        'После установки пакета Codex можно подключить один компьютер владельца. Только сводки и время действий команды. Подключение ChatGPT остаётся отдельным.',
        'לאחר התקנת החבילה ניתן לחבר מחשב אחד של הבעלים. סיכומים וזמני פעילות בלבד. החיבור ל־ChatGPT נשאר נפרד.')}</p>
      <div role="status">
        {bad?t('Не вдалося перевірити підключення.','Could not check the connection.','Не удалось проверить подключение.','בדיקת החיבור נכשלה.'):
          active?t('Підключено для читання. Можна від’єднати в будь-який момент.','Connected for reading. Disconnect at any time.',
            'Подключено для чтения. Можно отключить в любое время.','מחובר לקריאה בלבד. ניתן לנתק בכל עת.'):
          pending?<>{t('Виконай у Терміналі й підтвердь у bOS до','Run in Terminal and confirm in bOS by','Запусти в Терминале и подтверди в bOS до','הריצו במסוף ואשרו ב־bOS עד')} <time>{clock}</time></>:
          !reader?t('Перевіряю…','Checking…','Проверяю…','בבדיקה…'):null}
      </div>
      {pending&&<div className="device-command" dir="ltr">
        <code ref={cmd}>{command}</code>
        <button type="button" aria-label={t('Копіювати команду','Copy command','Копировать команду','העתקת הפקודה')} onClick={copy}>
          {copied?<Check size={17}/>:<Copy size={17}/>}
        </button>
      </div>}
      <div className="chips">
        {reader&&(active||pending?<button type="button" data-device-close disabled={busy} onClick={()=>check('codex-close')}>
          <Unlink/>{active?t('Від’єднати Codex','Disconnect Codex','Отключить Codex','ניתוק Codex'):t('Скасувати вхід','Cancel sign-in','Отменить вход','ביטול הכניסה')}</button>:
          <button type="button" data-device-open disabled={busy} onClick={()=>check('codex-open')}>
          <ArrowRight/>{t('Дозволити один вхід · 10 хв','Allow one sign-in · 10 min','Разрешить один вход · 10 мин','אישור כניסה אחת · עשר דקות')}</button>)}
        {(bad||active||pending)&&<button type="button" data-device-refresh disabled={busy} onClick={()=>check()}>
          <RefreshCw/>{t('Перевірити','Check','Проверить','בדיקה')}</button>}
      </div>
    </div>
  </section>
}
