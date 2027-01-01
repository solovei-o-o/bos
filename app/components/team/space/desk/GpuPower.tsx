import {useEffect,useRef,useState} from 'react'
import {Moon,Timer} from 'lucide-react'
import {deskFetch} from '../../../../lib/desk-fetch'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {ComputeState} from '../cloud'

type Props={route:string;minutes:number;state?:ComputeState;reload:()=>void}
const options=[2,5,10,15,30]
type Status='saving'|'ok'|'paused'|'busy'|'key'|'provider'|'limited'

export function GpuPower({route,minutes,state,reload}:Props){
  const w=words(useI18n().locale)
  const [picked,pick]=useState<number>()
  const [status,show]=useState<Status>()
  const [replace,rotate]=useState(false)
  const field=useRef<HTMLInputElement>(null)
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  const value=picked??minutes
  const secret=value>0&&(!minutes||replace||state==='gpuKey')
  const saving=status==='saving'
  const unit=w('хв','мин','min','דק׳')
  const labels={
    saving:w('Звіряю стан GPU…','Проверяю состояние GPU…','Checking GPU…','בודק את מצב המעבד…'),
    ok:w('Збережено','Сохранено','Saved','נשמר'),
    paused:w('Vast.ai підтвердив паузу','Vast.ai подтвердил паузу','Vast.ai confirmed the pause','Vast.ai אישר את ההשהיה'),
    busy:w('Дочекайся завершення запитів команди.','Дождись завершения запросов команды.','Wait for the team’s requests to finish.','יש להמתין לסיום הבקשות של הצוות.'),
    key:w('Перевір ключ, дозвіл керувати інстансом і його назву.','Проверь ключ, доступ к инстансу и его название.','Check the key, instance permission and label.','יש לבדוק את המפתח, ההרשאות ושם המופע.'),
    limited:w('Повтори за хвилину.','Повтори через минуту.','Try again in one minute.','אפשר לנסות שוב בעוד דקה.'),
    provider:w('Не підтверджено. Перевір стан і оплату у Vast.ai.','Не подтверждено. Проверь состояние и оплату в Vast.ai.','Unconfirmed. Check the instance and its billing at Vast.ai.','אין אישור. יש לבדוק את מצב המופע והחיוב ב־Vast.ai.')
  }
  async function send(pause:boolean){
    if(active.current)return
    if(!pause&&secret&&!field.current?.reportValidity())return
    const controller=active.current=new AbortController()
    const command=pause?{action:'pause',route}:{action:'configure',route,minutes:value,approve:true,
      ...(secret?{key:field.current!.value.trim()}:{})}
    if(field.current)field.current.value=''
    show('saving')
    try{
      const answer=await deskFetch('/api/bos/desk/gpu-control',{method:'POST',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]),headers:{'Content-Type':'application/json'},
        body:JSON.stringify(command)})
      if(answer.status===429)return show('limited')
      if(!answer.ok)throw Error()
      const data:unknown=await answer.json()
      if(!data||typeof data!=='object'||!('status' in data))throw Error()
      if(controller.signal.aborted)return
      if(data.status==='busy'||data.status==='key')return show(data.status)
      if(data.status!=='ok')throw Error()
      show(pause?'paused':'ok')
      if(!pause){pick(undefined);rotate(false)}
      reload()
    }catch{if(!controller.signal.aborted)show('provider')}
    finally{active.current=null}
  }
  return <section className="wd-power" data-gpu-power>
    <label><span><Timer aria-hidden/>{w('Автопауза GPU','Автопауза GPU','GPU auto-pause','השהיה אוטומטית')}</span>
      <select value={value} disabled={saving} onChange={e=>{pick(Number(e.target.value));show(undefined);rotate(false)}}>
        {options.map(m=><option key={m} value={m}>{m} {unit}</option>)}
        <option value={0}>{w('Вручну','Вручную','Manual','ידני')}</option>
      </select>
    </label>
    {value>0?<p>{w('Перший запит команди запускає платні обчислення. Пауза після останньої відповіді. Оплата диска триває.',
      'Первый запрос команды запускает платные вычисления. Пауза после последнего ответа. Диск оплачивается и дальше.',
      'The first team request starts paid compute. Idle time starts after the last reply. Disk charges continue.',
      'הבקשה הראשונה של הצוות מפעילה חישוב בתשלום. ההמתנה מתחילה אחרי התשובה האחרונה. החיוב על אחסון נמשך.')}</p>:
      <p>{minutes?w('Вимкнення видалить ключ із bOS. Якщо GPU працює, вона залишиться платною. За потреби спочатку постав її на паузу.',
        'Отключение удалит ключ из bOS. Работающая GPU останется платной. При необходимости сначала поставь её на паузу.',
        'This removes the key from bOS. A running GPU will keep accruing charges. Pause it first if needed.',
        'כיבוי ההגדרה ימחק את המפתח. מעבד פועל ימשיך לצבור חיובים. במידת הצורך השהו אותו קודם.'):
        w('Запуск і пауза у Vast.ai. Вибери час для автоматичного керування.','Запуск и пауза в Vast.ai. Выбери время для автоматического управления.',
          'Start and pause in Vast.ai. Choose an idle timeout to automate both.','הפעלה והשהיה דרך Vast.ai. בחרו זמן המתנה להפעלה אוטומטית.')}</p>}
    {secret&&<>
      <label className="wd-power-key">Vast.ai API
        <input ref={field} type="password" dir="ltr" autoComplete="off" disabled={saving} required minLength={16} maxLength={512}/>
      </label>
      <p>{w('Використай окремий ключ для керування інстансом. Збережу його зашифрованим на VPS компанії.',
        'Используй отдельный ключ для управления инстансом. Сохраню его зашифрованным на VPS компании.',
        'Use a separate key for instance control. It will be stored encrypted on your company VPS.',
        'השתמשו במפתח נפרד לניהול המופע. הוא יישמר מוצפן בשרת החברה.')}</p>
    </>}
    <div>
      {(value!==minutes||secret)&&<button type="button" className="wd-button" data-save-power disabled={saving} onClick={()=>void send(false)}>
        {!value?w('Вимкнути й видалити ключ','Отключить и удалить ключ','Disable and remove key','כיבוי ומחיקת המפתח'):
        !minutes?w('Дозволити автозапуск','Разрешить автозапуск','Allow automatic starts','אישור הפעלה אוטומטית'):
        w('Зберегти','Сохранить','Save','שמירה')}</button>}
      {minutes>0&&state!=='sleeping'&&<button type="button" className="wd-button" data-pause-now
        disabled={saving||state==='pausing'||state==='gpuKey'} onClick={()=>void send(true)}>
        <Moon aria-hidden/>{w('Пауза зараз','Пауза сейчас','Pause now','השהיה עכשיו')}</button>}
      {minutes>0&&value>0&&!secret&&<button type="button" className="wd-button" disabled={saving} onClick={()=>{rotate(true);show(undefined)}}>
        {w('Замінити ключ','Заменить ключ','Replace key','החלפת מפתח')}</button>}
    </div>
    {status&&<span role="status" data-power-result={status}>{labels[status]}</span>}
  </section>
}
