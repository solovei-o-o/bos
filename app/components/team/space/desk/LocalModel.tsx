import {useEffect,useRef,useState} from 'react'
import {BrainCircuit,Check,LoaderCircle,Radio,X} from 'lucide-react'
import {deskFetch} from '../../../../lib/desk-fetch'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {computeState,processorName} from '../orbit/model-run'
import type {Snapshot} from '../cloud'
import {GpuPower} from './GpuPower'
import {CommandLine,ModelFields,useModelAddress} from './ModelFields'

type CheckState='sleeping'|'pending'|'ready'|'busy'|'unconfigured'|'unavailable'|'limited'|'failed'

export function LocalModel({host,exit,reload}:{host:NonNullable<Snapshot['host']>;exit:()=>void;reload:()=>void}){
  const w=words(useI18n().locale)
  const {processor,model:configured,compute}=host
  const remote=processor?.type==='vast'
  const address=useModelAddress(),{allowedModel,model,allowedPort,port}=address
  const modal=useRef<HTMLDialogElement>(null)
  const request=useRef<AbortController|null>(null)
  const [state,show]=useState<CheckState>()
  const pending=state==='pending'
  const probeIsCurrent=!remote||!['sleeping','ready'].includes(state??'')||state===compute
  useEffect(()=>{
    const dialog=modal.current!
    dialog.showModal()
    return ()=>{dialog.close();request.current?.abort()}
  },[])
  const check=async()=>{
    if(request.current)return
    const ac=request.current=new AbortController()
    show('pending')
    try{
      const answer=await deskFetch('/api/bos/desk/check-model',{method:'POST',signal:ac.signal,body:'{}',headers:{'Content-Type':'application/json'}})
      if(answer.status===429)return show('limited')
      if(!answer.ok)throw Error()
      const data:unknown=await answer.json()
      if(!data||typeof data!=='object'||!('status'in data))throw Error()
      const {status}=data
      if(status!=='sleeping'&&status!=='ready'&&status!=='busy'&&status!=='unconfigured'&&status!=='unavailable')throw Error()
      if(!ac.signal.aborted){
        show(status)
        if(configured===(status==='unconfigured'))reload()
      }
    }catch{if(!ac.signal.aborted)show('failed')}
    finally{request.current=null}
  }
  const status={
    sleeping:w('GPU на паузі. Перевірка не запускає обчислень.','GPU на паузе. Проверка не запускает вычисления.','GPU paused. Checking does not start compute.','המעבד בהשהיה. הבדיקה אינה מפעילה חישוב.'),
    ready:w('Модель відповіла','Модель ответила','The model replied','המודל השיב'),
    busy:w('Спочатку виконаємо запити команди. Повтори згодом.','Сначала выполним запросы команды. Повтори позже.',
      'Team requests take priority. Try again shortly.','בקשות הצוות קודמות. נסו שוב בקרוב.'),
    unavailable:processor?w('Перевір стан моделі на сервері.','Проверь состояние модели на сервере.','Check model status on the server.','יש לבדוק את מצב המודל בשרת.'):w('Відповідь не отримано. Перевір на сервері ID, порт і ключ.','Нет ответа. Проверь ID, порт и ключ на сервере.',
      'No valid reply. Check the ID, port and key on the server.','אין תשובה תקינה. יש לבדוק מזהה, פורט ומפתח בשרת.'),
    unconfigured:w('Після налаштування перезапусти bOS.','После настройки перезапусти bOS.',
      'Restart bOS after configuring the model.','לאחר ההגדרה יש להפעיל מחדש את bOS.'),
    limited:w('Повтори за хвилину.','Повтори через минуту.','Try again in one minute.','אפשר לנסות שוב בעוד דקה.'),
    failed:w('Перевір з’єднання з bOS і спробуй ще раз.','Проверь соединение с bOS и повтори.',
      'Check your connection to bOS and try again.','יש לבדוק את החיבור ל־bOS ולנסות שוב.'),
    pending:w('Чекаю на відповідь…','Жду ответа…','Waiting for a reply…','בהמתנה לתשובה…')
  }
  const how=w('Як налаштувати','Как настроить','Setup instructions','הוראות הגדרה')
  const close=w('Закрити','Закрыть','Close','סגירה')
  return <dialog className="wd-action-sheet wd-local-model" data-model-sheet ref={modal}
    aria-labelledby="wd-model-title" onCancel={e=>{e.preventDefault();exit()}}>
    <header>
      <BrainCircuit/><h2 id="wd-model-title">{w('ШІ для тредів','ИИ для тредов','AI for threads','בינה מלאכותית לשיחות')}</h2>
      <button type="button" className="wd-icon" onClick={exit} aria-label={close}><X/></button>
    </header>
    {processor?<div data-compute-status={compute??'ready'}>
      <strong dir="auto">{processorName(processor,w)}</strong>
      <p role="status">{computeState(compute,w)||w('На зв’язку','На связи','Connected','מחובר')}</p>
      <p>{remote?w('Перед кожним надсиланням на орендований GPU Vast.ai автор перевіряє запит. Чернетки залишаються в офісі.',
        'Автор подтверждает каждый запрос на арендованный GPU Vast.ai. Черновики остаются в офисе.',
        'The sender reviews each request to the rented Vast.ai GPU. Drafts stay in the office.',
        'השולח מאשר כל בקשה למעבד המושכר של Vast.ai. הטיוטות נשארות במשרד.'):
        w('Запити обробляє Qwen на сервері офісу. Зовнішні ключі для моделі не потрібні.',
          'Запросы обрабатывает Qwen на сервере офиса. Внешние ключи для модели не нужны.',
          'Qwen processes requests on the office server. No external model key is needed.',
          'המודל Qwen פועל בשרת המשרד ללא צורך במפתח חיצוני.')}</p>
      {remote&&host.route&&host.idleMinutes!==undefined?<GpuPower key={host.route} route={host.route} state={compute} minutes={host.idleMinutes} reload={reload}/>:remote&&<p>{w('Перевір стан і оплату GPU в кабінеті Vast.ai.','Проверь состояние и оплату GPU в кабинете Vast.ai.',
        'Check the GPU and its billing in the Vast.ai console.','אפשר לבדוק את סטטוס המעבד והחיוב ב־Vast.ai.')}</p>}
    </div>:<>
    <p>{w('Працівники пишуть у браузері. Запити обробляє модель на сервері компанії.',
      'Сотрудники пишут в браузере. Запросы обрабатывает модель на сервере компании.',
      'Staff use a browser. The model runs on the company server.','הצוות עובד בדפדפן. המודל פועל בשרת החברה.')}</p>
    <details open={!configured} className="wd-model-info">
      <summary>{how}</summary>
      <p>{w('Запусти сумісний з OpenAI сервер моделі на тому ж комп’ютері, що й bOS.',
        'Запусти совместимый с OpenAI сервер модели на компьютере с bOS.',
        'Run an OpenAI-compatible inference service on the bOS host.',
        'יש להפעיל שירות הסקה תואם OpenAI במחשב של bOS.')}</p>
      <code dir="ltr">127.0.0.1:{allowedPort?port:'…'}/v1/chat/completions</code>
      <div className="wd-engine"><ModelFields address={address}/></div>
      <p>{w('Додай ці змінні до служби bOS і перезапусти її. Зміни у формі лишаються в цій вкладці.',
        'Добавь переменные в службу bOS и перезапусти её. Изменения в форме остаются в этой вкладке.',
        'Add these variables to the bOS service and restart it. The form only builds the instructions in this tab.',
        'הוסיפו את המשתנים לשירות bOS והפעילו אותו מחדש. הטופס יוצר הוראות בלשונית זו בלבד.')}</p>
      <CommandLine line={allowedPort&&allowedModel?'export BOS_LOCAL_PORT='+port+'\nexport BOS_LOCAL_MODEL='+model:''}/>
      <p>{w('Якщо потрібен ключ, вкажи шлях до файлу на сервері.','Если нужен ключ, укажи путь к файлу на сервере.',
        'If a key is required, set the path to its server file.','אם דרוש מפתח יש להגדיר את נתיב הקובץ בשרת.')}
        {' '}<code dir="ltr">BOS_LOCAL_KEY_FILE · 0600</code></p>
    </details></>}
    <div className="wd-model-check">
      <p>{host.idleMinutes&&compute!=='ready'?w('Перевірка не вмикає GPU.','Проверка не включает GPU.','A check will not start the GPU.','בדיקה אינה מפעילה את המעבד.'):w('Перевірка надсилає лише тестову фразу без даних компанії. Використовує поточні налаштування сервера.',
        'Проверка отправляет только тестовую фразу без данных компании. Использует текущие настройки сервера.',
        'The check sends only a test phrase using the current server settings. No company data is included.',
        'הבדיקה שולחת משפט בדיקה בלבד לפי ההגדרות הנוכחיות של השרת, ללא נתוני חברה.')}</p>
      <button type="button" className="wd-button" data-probe-model onClick={check} disabled={pending}>
        {pending?<LoaderCircle className="cw-spin"/>:<Radio/>}{w('Перевірити відповідь','Проверить ответ','Check response','בדיקת תגובה')}
      </button>
      {state&&probeIsCurrent&&
        <span role="status" data-probe-result={state}>{state==='ready'&&<Check/>}{status[state]}</span>}
    </div>
  </dialog>
}
