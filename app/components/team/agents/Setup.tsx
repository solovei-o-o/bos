import {useEffect,useRef,useState} from 'react'
import {Check,CircleHelp,Database,KeyRound,LoaderCircle,Pause,Play,Plus,RefreshCw,Search,Settings2,ShieldCheck,Trash2} from 'lucide-react'
import {domain,external,findModels,hosted,isCloud,limits,memories,modelId,specialties,vendor,
  type Agent,type AgentKind,type Group,type Model,type Provider,type Remote,type Skill} from '../../../lib/agents/catalog'
import {Usage} from './Usage'
import {api,jsonBody} from '../../api'
import {role} from '../identity/labels'
import {Btn,Icon,Failure,Panel,ProviderIcon,route,useHub,type Editor} from './shared'
import {reason,service} from './labels'

function Controls({entry}:{entry:Agent|Provider}){
  const {l,open,busy}=useHub()
  if(entry.id==='core')return null
  const mark={id:entry.id,name:entry.name,enabled:entry.enabled,what:'skill' in entry?'agent' as const:'provider' as const}
  if(mark.what==='provider')return <>
    <Icon quiet title={entry.enabled?l.turnOff:l.turnOn} disabled={busy||!!('needsKey' in entry&&entry.needsKey)} onClick={()=>open({form:'switch',...mark})}>
      {entry.enabled?<Pause size={15}/>:<Play size={15}/>}</Icon>
    <Icon quiet title={l.remove} disabled={busy} onClick={()=>open({form:'remove',...mark})}><Trash2 size={16}/></Icon>
  </>
  return <div className="ep-row">
    <Btn quiet onClick={()=>open({form:'switch',...mark})} disabled={busy}>
      {entry.enabled?<Pause size={15}/>:<Play size={15}/>}{entry.enabled?l.turnOff:l.turnOn}</Btn>
    <Icon quiet title={l.remove} disabled={busy} onClick={()=>open({form:'remove',...mark})}><Trash2 size={16}/></Icon>
  </div>
}
function Save({update=false,disabled=false}:{update?:boolean;disabled?:boolean}){
  const {busy,l,close}=useHub()
  return <div className="ep-end">
    <Btn quiet disabled={busy} onClick={close}>{l.cancel}</Btn>
    <Btn primary type="submit" disabled={disabled||busy} data-agent-action="save">
      {busy?<LoaderCircle className="ep-spin" size={16}/>:<Check size={16}/>}{update?l.save:l.newAgent}</Btn>
  </div>
}
function AgentForm({node:a,personal}:{node?:Agent;personal?:boolean}){
  const {data,busy,t,l,person,change,select,close,notify}=useHub()
  const [name,title]=useState(a?.name??'')
  const [kind,pick]=useState<AgentKind>(a?.kind??(personal?'employee':'module'))
  const [who,assign]=useState(a?.member??'')
  const [area,connect]=useState<Group>(a?.module??data.areas[0]??'tasks')
  const [days,keep]=useState(a?.days??7),[skill,choose]=useState<Skill>(a?.skill??'brief')
  const [provider,use]=useState(a?.provider??'metrics')
  const [dirty,touched]=useState(false)
  const employees=data.people.filter(s=>s.modules.length||s.id===who)
  const personArea=employees.find(e=>e.id===who)
  const candidates=data.areas.filter(s=>kind!=='employee'||personArea?.modules.includes(s))
  const module=kind==='core'?'core':candidates.find(s=>s===area)??candidates[0]
  const profile=data.providers.find(p=>p.id===provider)
  const canEdit=(!a||a.link==='current'||a.link==='device')&&(kind!=='employee'||!!personArea)
  const allowed=(p:Provider)=>p.ready&&(kind!=='employee'||!!module&&module!=='core'&&!!personArea?.cloud.includes(module)||!external(p))
  const valid=!!(name.trim()&&canEdit&&module&&profile&&allowed(profile))
  return <Panel t={t} title={a?l.configure+' · '+a.name:l.newAgent} busy={busy} close={close} dirty={dirty}>
    <form className="ep-stack" onChange={()=>touched(true)} onSubmit={e=>{
      e.preventDefault()
      if(valid)void change({action:'install',id:a?.id??null,revision:data.revision,name:name.trim(),kind,member:kind==='employee'?who:'',
        module,provider,days,skill},r=>{notify(l.updated);select(a?.id??r.id)})
    }}>
      {kind!=='core'&&<div className="ep-two">
        <label>{t('Агент для','Агент для','Agent for','סוכן עבור')}
          <select value={kind} data-agent-field="kind" disabled={!!a} onChange={e=>pick(e.target.value as AgentKind)}>
            <option value="module">{l.kinds.module}</option><option value="employee">{l.kinds.employee}</option>
          </select>
        </label>
        {kind==='employee'&&<label>{l.kinds.employee}
          <select value={who} data-agent-field="employee" required disabled={!!a} onChange={e=>assign(e.target.value)}>
            <option value="" disabled>—</option>
            {employees.map(s=><option key={s.id} value={s.id}>
              {s.id===data.key?person(s.id):s.name} · {role(t,s.role)}</option>)}
          </select>
        </label>}
      </div>}
      {kind!=='core'&&<label>{l.kinds.module}
        <select value={a?.module??module??''} data-agent-field="module" disabled={!!a||!candidates.length} onChange={e=>connect(e.target.value as Group)}>
          {!candidates.length&&<option value="">—</option>}
          {(a?[a.module]:candidates).map(k=><option value={k} key={k}>{l.names[k]}</option>)}
        </select>
      </label>}
      <label>{l.title}
        <input required data-agent-field="name" autoComplete="off" maxLength={58} value={name} onChange={e=>title(e.target.value)}
          placeholder={t('Наприклад, Контроль термінів','Например, Контроль сроков','For example, Deadline review','לדוגמה, מעקב מועדים')}/>
      </label>
      <label>{l.model}
        <select value={provider} data-agent-field="provider" onChange={e=>use(e.target.value)}>
          {data.providers.map(p=><option value={p.id} key={p.id} disabled={!allowed(p)}>
            {service(t,p)}{allowed(p)?'':' · '+l.unavailable}</option>)}
        </select>
      </label>
      <div className="ep-two">
        <label>{l.skill}<select value={skill} onChange={e=>choose(e.target.value as Skill)}>
          {specialties.map(s=><option key={s} value={s}>{l.skills[s]}</option>)}
        </select></label>
        <label>{l.memory}<select value={days} data-agent-field="days" onChange={e=>keep(Number(e.target.value))}>
          {memories.map(s=><option value={s} key={s}>{s?s+' '+l.days:l.empty}</option>)}
        </select></label>
      </div>
      <small>{t('Після успішного запуску агент запам’ятовує до 60 наборів показників у межах доступу кожної людини.',
        'До 60 наблюдений для каждого человека в пределах его прав.',
        'After each successful run, up to 60 sets of counts are kept per person within their access scope.',
        'עד 60 תצפיות לכל אדם לפי הרשאותיו.')}</small>
      {kind==='employee'&&<div className="ep-hint">{t('Колега запускає агента у своєму профілі. Ви побачите лише відповідь, яку він вирішить надіслати.',
        'Коллега сам решает, чем поделиться.','Your teammate runs the agent in their account and chooses what to send you.',
        'חבר הצוות מפעיל את הסוכן ובוחר מה לשתף.')}</div>}
      {a&&days<a.days&&<p className="ep-notice">{t('Старші спостереження всіх користувачів цього агента буде видалено.',
        'Старые наблюдения будут удалены для всех.','Older observations will be deleted for all users of this agent.','תצפיות ישנות יימחקו לכל המשתמשים.')}</p>}
      <Failure/>
      <div className="ep-between">{a?<Controls entry={a}/>:<span/>}<Save disabled={!valid} update={!!a}/></div>
    </form>
  </Panel>
}
function ProviderForm({profile:p}:{profile?:Provider}){
  const {data,t,l,busy,change,close}=useHub()
  const [kind,pick]=useState<Remote>(p&&isCloud(p.kind)?p.kind:'openrouter')
  const [name,title]=useState(p?.name??vendor[kind])
  const [model,choose]=useState(p?.model??''),[quota,limit]=useState(String(p?.limit??20))
  const [models,list]=useState<Model[]>([]),[loading,load]=useState(false),[error,fail]=useState(''),[dirty,touched]=useState(false)
  const [listed,filter]=useState(false),[provided,keyValid]=useState(!!p&&!p.needsKey)
  const field=useRef<HTMLInputElement>(null),attempt=useRef<AbortController|null>(null)
  useEffect(()=>()=>attempt.current?.abort(),[])
  const token=()=>field.current?.value.trim()??''
  async function check(){
    const controller=attempt.current=new AbortController()
    fail('');load(true)
    try{
      const payload=await api<{models:Model[]}>(route,{method:'POST',...jsonBody({action:'models',kind,id:p?.id??null,token:kind==='openrouter'?'':token()}),
        cache:'no-store',signal:controller.signal})
      if(!controller.signal.aborted){list(payload.models);filter(false)}
    }catch(err){if(!controller.signal.aborted)fail(reason(t,err))}finally{if(!controller.signal.aborted)load(false)}
  }
  const matches=findModels(models,model,listed)
  const hasRoutes=typeof models[0]?.zdr==='number'
  const fixed=models.find(s=>s.id===model.trim())
  const dollars=(n:number)=>'$'+n.toLocaleString('en-US',{maximumFractionDigits:9})
  const rates=(m?:Model)=>m?.rates&&<small data-rate dir="auto">
    {t('За 1 млн токенів','За 1 млн токенов','Per 1M tokens','למיליון אסימונים')}
    <bdi dir="ltr"> · {dollars(m.rates.input)} ↑ · {dollars(m.rates.output)} ↓</bdi>
    {!!m.rates.request&&<> · {dollars(m.rates.request)} / {t('запит','запрос','request','בקשה')}</>}
  </small>
  const network=data.outbound.includes(kind)
  const valid=network&&provided&&name.trim()&&modelId(kind,model.trim())&&(!models.length||fixed&&(!listed||!!fixed.zdr))&&Number.isInteger(Number(quota))&&Number(quota)>=1&&Number(quota)<=limits.daily
  return <Panel t={t} title={p?l.configure+' · '+p.name:l.newProvider} close={close} busy={busy} dirty={dirty}>
    {p?.needsKey&&<div className="ep-hint">{t('Офіс відновлено з копії. Збережіть новий ключ, потім увімкніть модель.',
      'Офис восстановлен из копии. Сохраните новый ключ и включите модель.',
      'Restored office. Save a new key and then enable the model.',
      'סביבת העבודה שוחזרה. יש לשמור מפתח חדש ואז להפעיל את המודל.')}</div>}
    {!network&&<div className="ep-notice">{t('Цей провайдер вимкнено в мережевій політиці сервера.','Провайдер отключён политикой сервера.','The server network policy excludes this provider.','הספק לא זמין עקב מדיניות השרת.')}</div>}
    <form className="ep-stack ah-config" autoComplete="off" onChange={()=>touched(true)} onSubmit={e=>{
      e.preventDefault()
      if(valid)void change({action:'provider',id:p?.id??null,revision:data.revision,name:name.trim(),kind,
        model:model.trim(),limit:Number(quota),token:token()})
    }}>
      <label>{l.provider}<select disabled={!!p||loading||busy} data-agent-field="host" value={kind} onChange={e=>{
        const host=e.target.value as Remote
        title(vendor[host]);pick(host);list([]);choose('');fail('');filter(false);keyValid(false)
        if(field.current)field.current.value=''
      }}>{hosted.map(k=><option value={k} key={k}>{vendor[k]}</option>)}</select></label>
      <div className="ep-two">
        <label>{l.title}<input autoComplete="off" value={name} maxLength={66} required onChange={e=>title(e.target.value)}/></label>
        <label>{t('Викликів на день','Вызовов в день','Calls per day','קריאות ליום')}
          <input type="number" min="1" max={limits.daily} data-agent-field="cap" value={quota} onChange={e=>limit(e.target.value)} required/></label>
      </div>
      <label>{p&&!p.needsKey?t('Новий API-ключ для заміни','Новый API-ключ для замены','Replacement API key','מפתח API חלופי'):'API key'}
        <input key={kind} ref={field} type="password" dir="ltr" spellCheck={false} autoComplete="new-password" data-agent-field="token"
          minLength={18} maxLength={512} required={!p||p.needsKey}
          onInput={e=>keyValid(!e.currentTarget.value.trim()?!!p&&!p.needsKey:/^[A-Za-z0-9._~+-]{18,512}$/.test(e.currentTarget.value.trim()))} placeholder={p&&!p.needsKey?t('Порожньо — зберегти чинний','Пусто — оставить текущий','Leave blank to keep current key','ריק משאיר את המפתח הקיים'):t('Введіть ключ','Введите ключ','Enter the key','הזנת מפתח')+' · '+vendor[kind]}/>
      </label>
      <div className="ep-stack compact">
        <div className="ep-between"><strong>{l.model}</strong>
          <Btn data-agent-action="models" disabled={loading||busy||!network||kind!=='openrouter'&&!provided} onClick={check}>
            {loading?<LoaderCircle className="ep-spin" size={15}/>:<Search size={15}/>}
            {kind==='openrouter'&&!provided?t('Моделі без ключа','Модели без ключа','Browse without a key','ללא מפתח'):t('Завантажити моделі','Загрузить модели','Load models','טעינת מודלים')}
          </Btn>
        </div>
        <input aria-label={l.model} value={model} dir="ltr" spellCheck={false} autoComplete="off" required maxLength={150}
          placeholder={kind==='openrouter'?'provider/model':'Model ID'} onChange={e=>choose(e.target.value)} data-agent-field="model"/>
        {kind==='openrouter'&&models.length>0&&<small>{t(
          'Базова ціна в USD. Вхід ↑, вихід ↓. Залежить від маршруту й обсягу.',
          'Базовая цена в USD. Вход ↑, выход ↓. Зависит от маршрута и объёма.',
          'Base USD rates. Input ↑ and output ↓. Actual rates depend on routing and volume.',
          'תעריפי בסיס בדולר. קלט ↑ ופלט ↓. המחיר תלוי בנתיב ובכמות.')}</small>}
        {rates(fixed)}
        {hasRoutes&&<label className="ep-check ah-list-zdr"><input type="checkbox" checked={listed} data-agent-zdr
          onChange={e=>{filter(e.target.checked);if(e.target.checked&&fixed&&!fixed.zdr)choose('')}}/>
          {t('Лише моделі з переліку ZDR','Только модели из списка ZDR','Only models on the ZDR list','רק מודלים ברשימת ZDR')}</label>}
        {kind==='openrouter'&&models.length>0&&(!hasRoutes||fixed)&&<small data-agent-routing>
          {!hasRoutes?t('Перелік ZDR недоступний. Умови запиту не змінено.','Список ZDR недоступен. Политика запроса сохранена.',
            'ZDR list unavailable. The same routing restrictions still apply.','רשימת ZDR אינה זמינה. הגבלות הניתוב עדיין חלות.'):
          fixed?.zdr?t('Маршрути у списку ZDR','Маршруты в списке ZDR','Routes on the ZDR list','נתיבים ברשימת ZDR')+' · '+fixed.zdr:
            t('Моделі немає в переліку ZDR. Виклик може не пройти.','Модели нет в списке ZDR. Вызов может не пройти.',
              'No ZDR route listed. This call may not succeed.','לא מופיע נתיב ZDR. ייתכן שהקריאה תיכשל.')}
        </small>}
        {fixed&&kind==='openrouter'&&!fixed.rates&&<small>{t('Ціну уточнює провайдер','Цену уточняет провайдер','See provider for pricing','מחיר אצל הספק')}</small>}
        {models.length>0&&<small aria-live="polite">{matches.length} / {models.length} · {vendor[kind]}</small>}
        {models.length>0&&!matches.length&&<small>{t('Змініть запит або фільтр.','Измените запрос или фильтр.','Change your search or filter.','שנו את החיפוש או את המסנן.')}</small>}
        {matches.length>0&&!fixed&&<div className="ah-models">
          {matches.map(m=><button type="button" onClick={()=>{choose(m.id);touched(true)}} key={m.id}>
            <strong dir="auto">{m.name}</strong>{!!m.zdr&&<span className="ah-route" dir="ltr">ZDR · {m.zdr}</span>}{m.id!==m.name&&<small dir="ltr">{m.id}</small>}{rates(m)}
          </button>)}
        </div>}
        {error&&<div className="ep-notice" role="alert">{error}</div>}
      </div>
      <div className="ep-stack compact">
        <small><ShieldCheck size={14}/> {domain[kind]} · {t('Ключ перевіряємо без генерації й шифруємо на сервері. Спільний ліміт оновлюється о 00:00 UTC.',
          'Доступ проверяется без генерации. Ключ шифруется на сервере. Лимит общий до 00:00 UTC.',
          'Model access is checked without generating text. Keys are encrypted on the server. Workspace limits reset at 00:00 UTC.',
          'בדיקה ללא יצירה. המפתח מוצפן בשרת. מגבלות צוות מתאפסות ב־00:00 UTC.')}</small>
        {kind==='openrouter'&&<small>{t('Обов’язкові умови','Условия запроса','Required routing filters','מסנני ניתוב')} · ZDR · data_collection=deny</small>}
      </div>
      <Failure/>
      <Save disabled={!valid||loading} update/>
    </form>
  </Panel>
}
export function Providers(){
  const {data,l,t,open}=useHub()
  return <div className="ep-stack ah-providers">
    <Usage/>
    <div className="ep-between">
      <h3>{t('Доступно','Доступно','Available','זמינים')} · {data.providers.filter(v=>v.ready).length} / {data.providers.length}</h3>
      <small>{t('Сьогодні за UTC','Сегодня по UTC','Today in UTC','היום לפי UTC')}</small>
    </div>
    <div className="ah-list">{data.providers.map(p=><div key={p.id} className="ah-provider">
      <ProviderIcon kind={p.kind}/>
      <div className="ah-name"><strong dir="auto">{p.name}</strong>
        <small>{p.kind==='metrics'?l.counters:p.kind==='local'?p.ready?p.model:t('Модель не підключена','Нет модели','Model not connected','אין מודל מחובר'):
          vendor[p.kind]+' · '+p.model}</small>
        {p.kind==='openrouter'&&p.used>0&&<small data-usage-cost>{t('Кредити','Кредиты','Credits','קרדיטים')} ·
          <bdi dir="ltr"> {p.costNano===null?'—':(p.costNano/1e9).toLocaleString('en-US',{maximumFractionDigits:9})} · {p.priced}/{p.used}</bdi>
        </small>}</div>
      <span className="ep-tag" data-state={p.ready?'active':'paused'}>{p.needsKey?t('Потрібен ключ','Требуется ключ','Key required','נדרש מפתח'):p.ready?l.on:p.enabled?l.unavailable:l.off}</span>
      <span><b>{p.linked}</b><small>{l.metrics.agents}</small></span>
      <span><b>{p.used}{!!p.limit&&' / '+p.limit}</b><small>{l.calls}</small></span>
      <span><b>{p.reported?p.tokens.toLocaleString():'—'}</b><small>{l.tokens}{p.reported>0&&p.reported!==p.used&&' · '+p.reported+'/'+p.used}</small></span>
      {p.canEdit?<div className="ep-end">
        <Controls entry={p}/><Icon title={l.configure} onClick={()=>open({form:'provider',profile:p})}><Settings2 size={16}/></Icon>
      </div>:<small>{p.kind==='local'?(p.compute==='vast'?'Vast.ai':l.local):t('Вбудовано','Встроено','Built in','מובנה')}</small>}
    </div>)}</div>
    <p>{t('Призначте модель у налаштуваннях Core або окремого агента. Кожен крок із моделлю витрачає один виклик. Токени враховано лише для отриманих даних про використання.',
      'Назначьте модель в настройках агента. По одному вызову на шаг. Учтены только полученные данные о токенах.',
      'Assign a model under Core or any agent. Each model step counts as a call. Token totals include reported usage only.',
      'שייכו מודל בהגדרות הסוכן. כל שלב מודל נספר כקריאה. מוצגים אסימונים מדווחים בלבד.')}</p>
  </div>
}
export function Setup({editor:e}:{editor:Editor}){
  const {t,l,busy,close,data,change,notify,select}=useHub()
  if(e.form==='agent')return <AgentForm node={e.node} personal={e.personal}/>
  if(e.form==='provider')return <ProviderForm profile={e.profile}/>
  if(e.form!=='forget'&&e.form!=='switch'&&e.form!=='remove')return null
  const verb=e.form==='forget'?l.forget:e.form==='remove'?l.remove:e.enabled?l.turnOff:l.turnOn
  const name=e.form==='forget'?e.node?.name??t('Усі агенти','Все агенты','All agents','כל הסוכנים'):e.name
  return <Panel t={t} title={verb+' · '+name} close={close} busy={busy}>
    <div className="ep-stack">
      <p>{e.form==='forget'?t('Видалити ваші спостереження та пов’язані приватні запуски на всіх пристроях? Надіслані іншим звіти залишаться.',
        'Удалить ваши наблюдения и запуски? Отправленные отчёты останутся.','Delete your observations and related private runs on every browser? Shared reports will remain.','למחוק תצפיות והרצות פרטיות? הדוחות ששותפו יישארו.'):
        e.form==='remove'?t('Видалення вплине на всіх користувачів. Пам’ять видаленого агента буде очищено.',
          'Удаление затронет всех. Память агента будет очищена.','Removal affects everyone. Deleted agents lose their saved observations.','המחיקה משפיעה על כולם. התצפיות יימחקו.'):
          t('Зміна діятиме для всього офісу.','Для всего офиса.','This applies to the whole workspace.','השינוי לכל סביבת העבודה.')}</p>
      <Failure/>
      <div className="ep-end"><Btn quiet disabled={busy} onClick={close}>{l.cancel}</Btn>
        <Btn danger={e.form!=='switch'||e.enabled} disabled={busy} primary={e.form==='switch'&&!e.enabled}
          onClick={()=>change(e.form==='forget'?{action:'forget',agent:e.node?.id??'*'}:
            {action:e.form,what:e.what,id:e.id,revision:data.revision,...(e.form==='switch'?{enabled:!e.enabled}:{})},()=>{
              if(e.form==='remove'&&e.what==='agent')select('core')
              else close()
              notify(l.updated)
            })}>{verb}</Btn>
      </div>
    </div>
  </Panel>
}
