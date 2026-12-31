import {useEffect,useId,useState} from 'react'
import {Boxes,ChevronDown,Download,ExternalLink,CheckCircle2,RefreshCw,PlugZap,ShieldCheck,Radio,Search,SlidersHorizontal} from 'lucide-react'
import {zipSync,strToU8} from 'fflate'
import {useDesk} from './shared'
import {LocalCodex} from './LocalCodex'
import {api} from './client.mjs'
import {workspaceVersion} from '../lib/workspace-version.mjs'
import {useDotChannel} from '../lib/dot-channel.ts'
import {connectionSettings} from '../lib/chatgpt-workspace.mjs'
import {installPlan} from '../lib/openai-catalog.mjs'
const admin='https://admin.openai.com'
const endpoint='bos/workspace-config'
const integrity=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',strToU8(text))),n=>n.toString(16).padStart(2,'0')).join('')

// Accept only the fixed template, matched to this origin. There are no
// executables, hooks, local account credentials or hidden installer scripts.
export async function buildPackage(data,client='codex'){
  if(!['codex','chatgpt'].includes(client))throw Error('client')
  if(data?.version!==workspaceVersion||!data.files)throw Error('version')
  const files=data.files
  const launch=JSON.parse(files['workspace/launch.json'])
  if(!/^bos-cloud-[a-f0-9]{12}$/.test(launch.name)||launch.version!==workspaceVersion||
    launch.dot!==location.origin+'/crm?view=dot'||launch.launch!==location.origin+'/crm?view=space&mode=cloud')throw Error('origin')
  const plugin='plugins/'+launch.name+'/'
  const keys=['workspace/launch.json','workspace/openai-plugins.json','README.md','.codex/config.toml','.agents/plugins/marketplace.json',
    ...['plugin.json','mcp.json','skills/bos-setup/SKILL.md','skills/bos-workspace/SKILL.md'].map(s=>plugin+s)].sort()
  if(Object.keys(files).length!==keys.length+1||keys.some(k=>typeof files[k]!=='string'||files[k].length>50000))throw Error('unexpected')
  const receipt=await Promise.all(keys.map(async k=>await integrity(files[k])+'  '+k+'\n'))
  if(receipt.join('')!==files.SHA256SUMS)throw Error('changed')
  const manifest=JSON.parse(files[plugin+'plugin.json'])
  const mcp=JSON.parse(files[plugin+'mcp.json'])
  const server=mcp.mcpServers?.[launch.name]
  if(!server||Object.keys(mcp.mcpServers).length!==1||manifest.version!==workspaceVersion||manifest.name!==launch.name||manifest.homepage!==location.origin||
    manifest.extensions?.['com.openai']?.onboardingSkill!=='./skills/bos-setup/SKILL.md'||
    !/^https:\/\/[a-z][a-z0-9-]{2,57}\.[a-z0-9-]+\.workers\.dev$/.test(launch.issuer)||
    server?.url!==launch.issuer+'/mcp'||server.type!=='streamable-http'||Object.keys(mcp.mcpServers).length!==1||
    Object.keys(server).length!==2||'hooks' in manifest||'hooks' in manifest.extensions['com.openai'])throw Error('package')
  // ChatGPT uploads need root manifests. A Codex project also gets the
  // private marketplace and an independently verifiable installation plan.
  const native=client==='chatgpt'
  const docs=Object.fromEntries(native?keys.filter(k=>k.startsWith(plugin)).map(k=>[k.slice(plugin.length),strToU8(files[k])]):
    [...keys,'SHA256SUMS'].map(path=>[path,strToU8(files[path])]))
  const bytes=zipSync(docs,{level:6})
  return {blob:new Blob([bytes],{type:'application/zip'}),name:launch.name+'-'+workspaceVersion+(native?'-chatgpt':'')+'.zip'}
}
export function InstallWorkspace(){
  const {s,t,visible}=useDesk()
  const [status,seen]=useState(),[failed,failure]=useState(false),[busy,set]=useState(false)
  const [opened,toggle]=useState(false),[revision,reload]=useState(0)
  const [delivery,prepared]=useState(null)
  const live=useDotChannel(visible&&opened&&status?.dot,s.me.id,s.briefs)
  const owner=s.me.role==='owner'
  useEffect(()=>{
    if(!visible)return
    const c=new AbortController()
    failure(false)
    api(endpoint,{op:'status'},c.signal).then(result=>{
      if(!result.signed||owner!==result.owner||result.origin!==location.origin)throw Error('scope')
      if(!c.signal.aborted)seen(result)
    }).catch(()=>{if(!c.signal.aborted){failure(true);seen(null)}})
    return ()=>c.abort()
  },[visible,revision,owner])
  async function download(client){
    if(!status?.dot||busy||!owner)return
    set(client);failure(false);prepared(null)
    try{
      const data=await api(endpoint,{op:'kit'})
      const {blob,name}=await buildPackage(data,client)
      const link=document.createElement('a'),href=URL.createObjectURL(blob)
      link.href=href;link.download=name
      document.body.append(link);link.click();link.remove()
      setTimeout(()=>URL.revokeObjectURL(href),30000)
      prepared({client,name})
    }catch{failure(true)}finally{set(false)}
  }
  const dot=live.result
  const granted=!!dot?.assist,paired=!!dot?.linked
  const connect=t('Підключити ChatGPT','Connect ChatGPT','Подключить ChatGPT','חיבור ChatGPT')
  const manage=t('Підключення','Connections','Подключения','חיבורים')
  const check=t('Перевірити','Check again','Проверить','בדיקה')
  const yes=t('Готово','Ready','Готово','מוכן')
  const no=t('Налаштувати','Set up','Настроить','הגדרה')
  const unavailable=t('Зв’язок втрачено','Connection lost','Связь потеряна','הקשר אבד')
  const wait=t('Перевіряю…','Checking…','Проверяю…','בבדיקה…')
  const idle=live.status==='offline'?unavailable:status?.dot?wait:'—'
  const state=status?.dot?t('Сервер готовий','Server ready','Сервер готов','השרת מוכן'):failed?unavailable:status?no:wait
  const permission=t('Дозвіл на відповіді','Reply permission','Разрешение на ответы','אישור מענה')
  const dots=t('Сповіщення Dot','Dot notifications','Уведомления Dot','התראות Dot')
  const steps=[
    [Boxes,'bOS Cloud 3D',!!status?.dot,status?.dot?yes:state],
    [PlugZap,'ChatGPT',paired,dot?(paired?yes:no):idle],
    [ShieldCheck,permission,granted,dot?(granted?yes:paired?t('Лише статус','Status only','Только статус','מצב בלבד'):no):idle],
    [Radio,dots,!!dot?.subscriptions,dot?.subscriptions??idle]
  ]
  const next=paired?granted?manage:t('Оновити доступ','Update access','Обновить доступ','עדכון גישה'):connect
  const guidance=!status?.dot?owner?t('Підключи сервер компанії, щоб увімкнути Dot.','Link the company server to enable Dot.','Подключи сервер компании для работы Dot.','חברו את שרת החברה כדי להפעיל את Dot.'):
    t('Попроси власника під’єднати сервер.','Ask the owner to link the server.','Попроси владельца подключить сервер.','בקשו מבעלי הסביבה לחבר את השרת.'):
    !dot?idle:!paired?t('Відкрий плагін компанії та підключи свій акаунт.','Open the company plugin and connect your account.','Открой плагин компании и подключи свой аккаунт.','פתחו את התוסף של החברה וחברו את החשבון שלכם.'):
    !granted?t('Для відповідей відкрий меню підключеного акаунта, вибери Reconnect і підтвердь dot:assist.','For replies, choose Reconnect in the account menu and approve dot:assist.','Для ответов выбери Reconnect в меню аккаунта и подтверди dot:assist.','לתשובות בחרו Reconnect בתפריט החשבון ואשרו dot:assist.'):
    !dot.subscriptions?t('Відповіді на запит доступні. Для сповіщень вибери в Dot подію bos.dot.queued.','Replies are available on request. For notifications choose the bos.dot.queued event in Dot.','Ответы доступны по запросу. Для уведомлений выбери событие bos.dot.queued в Dot.','ניתן לקבל תשובות לפי בקשה. להתראות בחרו את האירוע bos.dot.queued ב־Dot.'):
    t('Dot отримує стан і час черги. Для відповідей на вибрані запити тримай вкладку відкритою.','Dot receives queue status and time. Keep this tab open for replies to selected questions.','Dot получает статус и время очереди. Для ответов на выбранные вопросы оставь вкладку открытой.','Dot מקבל את מצב התור והשעה. לתשובות על שאלות שנבחרו השאירו את הכרטיסייה פתוחה.')
  return <details className="workspace-setup" data-install={status?.mode||'initial'} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary><span className="setup-mark"><Boxes size={20}/></span><span className="grow">
      <b>ChatGPT Workspace</b><small>{manage} · Cloud {status?.version||workspaceVersion}</small>
    </span><span className="mode-label">{status?.dot&&<CheckCircle2 size={15}/>} {state}</span><ChevronDown size={16}/></summary>
    {opened&&<div className="setup-body">
      <dl>
        {steps.map(([Icon,label,ok,detail])=><div key={label} data-ready={ok}>
          <dt><Icon aria-hidden="true"/>{label}</dt><dd>{detail}</dd>
        </div>)}
      </dl>
      <section className="setup-next">
        <p role="status">{guidance}</p>
        <div className="chips">
          {status?.dot&&<a data-settings className={granted?'':'highlight'} href={connectionSettings(dot?.plugin)} target="_blank" rel="noopener noreferrer">{next}<ExternalLink/></a>}
          {granted&&<a href="https://chatgpt.com/dots" target="_blank" rel="noopener noreferrer">{dots}<ExternalLink/></a>}
          <button type="button" aria-label={check} disabled={!!busy}
            onClick={()=>{reload(n=>n+1);live.refresh()}}><RefreshCw/>{check}</button>
        </div>
      </section>
      {owner&&status?.vendor&&<div className="setup-owner">
        <div className="setup-heading">
          <strong>{t('Для власника','Owner setup','Для владельца','הגדרת הבעלים')}</strong>
          <a href={admin} target="_blank" rel="noopener noreferrer">Admin Console<ExternalLink size={14}/></a>
        </div>
        {status.dot&&<>
          <p>{t('Завантаж пакет у Plugins в Admin Console. Якщо плагін уже існує, онови його. Кожен підключає власний акаунт.',
           'Upload the package in Admin Console → Plugins. Update the existing plugin when one is already present. Each person connects their own account.',
           'Загрузи пакет в Plugins в Admin Console. Если плагин уже есть, обнови его. Каждый подключает свой аккаунт.',
           'העלו את החבילה באזור התוספים של Admin Console. אם התוסף קיים, עדכנו אותו. כל חבר צוות מחבר חשבון משלו.')}</p>
          <div className="chips">
            <button type="button" data-native-kit onClick={()=>download('chatgpt')} disabled={!!busy} aria-busy={busy==='chatgpt'}><Download/>ChatGPT · ZIP</button>
            <button type="button" data-kit onClick={()=>download('codex')} disabled={!!busy} aria-busy={busy==='codex'}><Download/>Codex · ZIP</button>
          </div>
          {delivery&&<small className="setup-file" role="status"><CheckCircle2 size={15}/>{t('Пакет перевірено','Package verified','Пакет проверен','החבילה נבדקה')} · {delivery.client==='codex'?'Codex':'ChatGPT'} {workspaceVersion}</small>}
        </>}
        <PluginPlan info={status.vendor}/>
        {status.dot&&paired&&/^bos-cloud-[a-f0-9]{12}$/.test(status.server)&&<LocalCodex key={s.me.id} server={status.server}/>}
      </div>}
      {failed&&<p role="alert">{t('Не можу перевірити налаштування або пакет. Спробуй ще раз.','Unable to verify settings or package. Please retry.',
        'Не удаётся проверить настройки или пакет. Попробуй ещё раз.','לא ניתן לאמת את ההגדרות או את החבילה. נסו שוב.')}</p>}
    </div>}
  </details>
}

function PluginPlan({info}){
  const {t}=useDesk()
  const [expanded,toggle]=useState(false),[query,filter]=useState('')
  const id=useId()
  const plan=installPlan()
  if(info.developer!==plan.developer||info.observed!==plan.observed||info.candidates!==plan.standard.length||
    JSON.stringify([info.setup,info.review])!==JSON.stringify([plan.prerequisites,plan.availability]))return null
  const groups=[
    ['standard',t('Для встановлення','Installation list','Для установки','רשימת התקנה')],
    ['prerequisites',t('Потрібні дані сервера','Server details needed','Нужны данные сервера','דרושים פרטי שרת')],
    ['availability',t('Перевірити доступність','Check availability','Проверить доступность','בדיקת זמינות')]
  ]
  const match=s=>s.toLowerCase().includes(query.trim().toLowerCase())
  const n=groups.reduce((sum,[k])=>sum+plan[k].filter(match).length,0)
  const label=t('План підключення OpenAI','OpenAI installation plan','План подключения OpenAI','תוכנית התקנת OpenAI')
  const find=t('Пошук плагінів','Find plugins','Найти плагины','חיפוש תוספים')
  return <section className="setup-plan">
    <button className="setup-disclose" type="button" aria-controls={id} aria-expanded={expanded} onClick={()=>toggle(!expanded)}>
      <SlidersHorizontal/>{label}<b dir="ltr">{info.candidates} / {info.candidates+info.setup.length+info.review.length}</b><ChevronDown/>
    </button>
    <div id={id} hidden={!expanded}>
      <p>{t('Каталог у пакеті станом на','Package catalogue as of','Каталог в пакете по состоянию на','קטלוג בחבילה נכון ליום')} <time dir="ltr">{plan.observed}</time>. {t('Фактичні підключення звір в Admin Console.','Check live connections in Admin Console.','Фактические подключения проверь в Admin Console.','בדקו חיבורים פעילים ב־Admin Console.')}</p>
      <label><Search size={16}/><input aria-label={find} placeholder={find} autoComplete="off" type="search"
        spellCheck={false} value={query} onChange={e=>filter(e.target.value)} maxLength={70}/><bdi>{n}</bdi></label>
      {expanded&&<div className="setup-results" tabIndex={0} role="region" aria-label={label}>{groups.map(([k,heading])=>{
        const results=plan[k].filter(match)
        return results.length?<div key={k} data-pack={k}>
          <b>{heading} · {results.length}</b>
          <ul>{results.map(name=><li key={name}>{name}</li>)}</ul>
        </div>:null})}
        {!n&&<p>{t('Збігів немає','No matches','Нет совпадений','לא נמצאו התאמות')}</p>}
      </div>}
    </div>
  </section>
}
