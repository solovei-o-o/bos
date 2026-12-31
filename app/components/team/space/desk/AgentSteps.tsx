import {useEffect,useRef,useState} from 'react'
import {CommandLine,ModelFields,useModelAddress} from './ModelFields'
import {ArrowUpRight,Check,Download,LoaderCircle} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {deskFetch} from '../../../../lib/desk-fetch'
import {useI18n} from '../../../i18n'
import type {LocalClient} from './route'

export function AgentSteps({client,cloud,kits,offline,toggle}:{client:LocalClient;cloud:boolean;kits?:boolean;offline:boolean;toggle:(value:boolean)=>void}){
  const w=words(useI18n().locale)
  const [status,set]=useState<'ready'|'busy'|'failed'|'download'>('ready')
  const request=useRef<AbortController|null>(null)
  useEffect(()=>()=>{request.current?.abort()},[])
  const address=useModelAddress(),{model,port,allowedModel,allowedPort}=address
  const local=client!=='codex'&&offline
  const line=local&&(!allowedModel||!allowedPort)?'':[
    kits?'node '+client+'/start.mjs':'node agents/run.mjs '+client,
    local?'local':'up',kits?'connection.json':'"$HOME/connection.json"',...(local?[model,port]:[])
  ].join(' ')
  async function get(){
    if(request.current)return
    const ac=new AbortController()
    request.current=ac
    set('busy')
    try{
      const data=await deskFetch('/api/bos/desk/kit',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({client}),signal:ac.signal})
      if(!data.ok||data.headers.get('content-type')!=='application/zip')throw Error()
      const blob=await data.blob()
      if(ac.signal.aborted)return
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='bOS-'+client+'.zip'
      document.body.appendChild(a)
      try{a.click();set('download')}
      finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
    }catch{if(!ac.signal.aborted)set('failed')}
    finally{request.current=null}
  }
  if(cloud)return <section className="wd-install">
    <p>{w('Цей агент підключається до локального сервера компанії. Для роботи в хмарному просторі відкрий ChatGPT нижче.',
      'Этот агент подключается к локальному серверу компании. Для облачного пространства открой ChatGPT ниже.',
      'This client connects to a self-hosted company workspace. Use ChatGPT below for this cloud workspace.',
      'לקוח זה מתחבר לשרת מקומי של החברה. לסביבת הענן השתמשו ב־ChatGPT למטה.')}</p>
    <a className="wd-button" href={'https://b10s.click/cloud/#kit-'+client} target="_blank" rel="noopener noreferrer">
      {w('Комплект агента','Комплект агента','Agent kit','ערכת הסוכן')}<ArrowUpRight/></a>
  </section>
  return <section className="wd-install">
    {kits?<><p>{w('Розпакуй комплект на комп’ютері з Node.js і програмою агента. У ньому вже є адреса цього офісу й адаптер MCP.',
      'Распакуй комплект на компьютере с Node.js и программой агента. В нём уже есть адрес офиса и адаптер MCP.',
      'Unzip on a computer with Node.js and the agent CLI. The kit includes this office address and the MCP adapter.',
      'חלצו במחשב עם Node.js וממשק שורת הפקודה של הסוכן. הערכה מכילה את כתובת המשרד ומתאם MCP.')}</p>
      <button type="button" className="wd-button" data-kit={client} onClick={get} disabled={status==='busy'}>
        {status==='busy'?<LoaderCircle className="cw-spin"/>:status==='download'?<Check/>:<Download/>}
        {w('Завантажити ZIP','Скачать ZIP','Download ZIP','הורדת ZIP')}
      </button>
      {status==='failed'&&<p role="alert">{w('Перевір вхід і повтори.','Проверь вход и повтори.','Check your sign-in and retry.','בדקו את הכניסה ונסו שוב.')}</p>}
      <p>{w('Після перевірки підпису запусти в теці з connection.json','После проверки подписи запусти в папке с connection.json',
        'Verify the signature, then run in the folder containing connection.json','לאחר אימות החתימה הפעילו בתיקייה עם connection.json')}</p>
    </>:<p>{w('Збережи connection.json від адміністратора в домашній теці. Виконай команду в перевіреній копії програми на комп’ютері з агентом.',
      'Сохрани connection.json от администратора в домашнюю папку. Выполни команду в проверенной копии на компьютере с агентом.',
      'Save connection.json from your administrator to your home directory. Run this in the verified software folder on the agent machine.',
      'שמרו את connection.json מהמנהל בתיקיית הבית. הפעילו בתיקיית התוכנה המאומתת במחשב הסוכן.')}</p>}
    {client!=='codex'&&<div className="wd-engine" data-local-engine>
      <label><input type="checkbox" checked={offline} onChange={e=>toggle(e.target.checked)}/>
        {w('Локальна модель на цьому ПК','Локальная модель на этом ПК','Local model on this computer','מודל מקומי במחשב זה')}</label>
      {local&&<>
        <p>{w('Лише зведення твоїх завдань. Потрібна запущена модель із підтримкою інструментів на 127.0.0.1. Вкажи її назву та порт. Ключі сюди не вводь.',
          'Только сводка твоих задач. Нужна запущенная модель с поддержкой инструментов на 127.0.0.1. Укажи её название и порт. Не вводи ключи.',
          'Your task totals only. Use a tool-capable model already running on 127.0.0.1. Enter its ID and port. Keep keys out of these fields.',
          'רק סיכום המשימות שלך. יש להפעיל מודל שתומך בכלים בכתובת 127.0.0.1. הזינו מזהה ופורט בלבד, ללא מפתחות.')}</p>
        <ModelFields address={address}/>
      </>}
    </div>}
    <CommandLine line={line}/>
    <p>{w('Попроси агента виконати bos_pair. Перевір код у своєму чаті й вибери потрібні дозволи нижче.',
      'Попроси агента выполнить bos_pair. Проверь код в своём чате и выбери нужные разрешения ниже.',
      'Ask the agent to call bos_pair. Verify the code in your private chat and choose permissions below.',
      'בקשו מהסוכן לקרוא ל־bos_pair. בדקו את הקוד בשיחה הפרטית ובחרו הרשאות בהמשך.')}</p>
  </section>
}
